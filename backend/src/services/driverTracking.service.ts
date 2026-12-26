// backend/src/services/driverTracking.service.ts
//
// أين السائق الآن، وهل هو متصل فعلاً، وماذا يحمل.
//
// `isOnline` في القاعدة نيّةٌ لا حقيقة: يضغطه السائق ثم تنفد بطاريته أو يغلق
// النظام تطبيقه، فيبقى «متصلاً» أياماً. فالحالة هنا تُحسب من آخر أثرٍ حقيقي
// له: اتصالٌ فوريّ قائم، أو نداءٌ وصل، أو موقعٌ أُرسل.
//
// والموقع الحيّ ومساره في الذاكرة: نقطةٌ كل ١٥ ثانية لكل سائق كتابةٌ في
// القاعدة لا يقرأها أحد بعد دقيقة، والحصّة محدودة. القاعدة تأخذ نقطةً في
// الدقيقة، وهي ما يبقى بعد إعادة تشغيل الخادم.

import prisma from './prisma';
import { calculateDeliveryDistance } from './platformDelivery.service';
import {
  ADMIN_ROOM,
  emitDriverEvent,
  getManagersRoom,
  isDriverSocketConnected
} from '../realtime/socket';

/** التطبيق يرسل موقعه مرّةً في الدقيقة على الأقل، فثلاثٌ صامتة انقطاع */
export const LOST_AFTER_MS = 3 * 60_000;
const PERSIST_EVERY_MS = 60_000;
/** توقّفٌ أقصر من هذا إشارةُ مرور أو انتظار مصعد */
const STOPPED_AFTER_MS = 5 * 60_000;
const STOPPED_RADIUS_KM = 0.04;
const TRAIL_STEP_KM = 0.015;
const TRAIL_MAX = 240;
const FORGET_AFTER_MS = 12 * 60 * 60_000;

export type DriverConnectionState = 'online' | 'lost' | 'offline';

interface TrailPoint {
  lat: number;
  lng: number;
  at: number;
}

interface LiveEntry {
  seenAt: number;
  point?: TrailPoint;
  trail: TrailPoint[];
  /** آخر مكانٍ استقرّ فيه، ومنذ متى */
  anchor?: TrailPoint;
  persistedAt: number;
  /** محلّات الرحلة الحالية لسائق المنصّة — تراه ما دام يحمل طلبها */
  tripRooms: string[];
}

const live = new Map<string, LiveEntry>();

const entryOf = (driverId: string): LiveEntry => {
  let entry = live.get(driverId);
  if (!entry) {
    entry = { seenAt: 0, trail: [], persistedAt: 0, tripRooms: [] };
    live.set(driverId, entry);
  }
  return entry;
};

const forgetStale = (now: number): void => {
  for (const [id, entry] of live) {
    if (now - entry.seenAt > FORGET_AFTER_MS) live.delete(id);
  }
};

/** أي نداءٍ من التطبيق دليل حياة، ولو توقّف الموقع */
export const markDriverSeen = (driverId: string): void => {
  entryOf(driverId).seenAt = Date.now();
};

interface DriverPresence {
  id: string;
  isActive: boolean;
  isOnline: boolean;
  lastLocationLat?: number | null;
  lastLocationLng?: number | null;
  lastLocationUpdate?: Date | null;
}

export interface DriverConnection {
  state: DriverConnectionState;
  /** آخر أثرٍ منه — `null` إن لم نره قط */
  lastSeenAt: string | null;
  location: { lat: number; lng: number; at: string | null } | null;
  /** متصلٌ لكن موقعه لا يصل: أغلق خدمة الموقع أو سحب إذنها */
  locationStale: boolean;
  stoppedSince: string | null;
}

const iso = (ms: number | null | undefined): string | null => (ms ? new Date(ms).toISOString() : null);

/** الحالة الحقيقية من صفّ السائق وما نعرفه عنه الآن. بلا استعلام. */
export const describeConnection = (driver: DriverPresence, now = Date.now()): DriverConnection => {
  const entry = live.get(driver.id);
  const savedAt = driver.lastLocationUpdate?.getTime() ?? 0;
  const fresher = entry?.point && entry.point.at >= savedAt ? entry.point : null;
  const locationAt = fresher?.at ?? savedAt;
  const connected = isDriverSocketConnected(driver.id);
  const seenAt = connected ? now : Math.max(entry?.seenAt ?? 0, savedAt);

  const state: DriverConnectionState =
    !driver.isActive || !driver.isOnline ? 'offline' : now - seenAt <= LOST_AFTER_MS ? 'online' : 'lost';

  const lat = fresher?.lat ?? driver.lastLocationLat;
  const lng = fresher?.lng ?? driver.lastLocationLng;
  const locationStale = state === 'online' && now - locationAt > LOST_AFTER_MS;
  const anchoredAt = entry?.anchor?.at;

  return {
    state,
    lastSeenAt: iso(seenAt),
    location: lat != null && lng != null ? { lat, lng, at: iso(locationAt) } : null,
    locationStale,
    stoppedSince:
      state === 'online' && !locationStale && anchoredAt && now - anchoredAt >= STOPPED_AFTER_MS
        ? iso(anchoredAt)
        : null
  };
};

const validCoordinate = (value: unknown, limit: number): number | null => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
};

export const parseCoordinates = (lat: unknown, lng: unknown): { lat: number; lng: number } | null => {
  const a = validCoordinate(lat, 90);
  const b = validCoordinate(lng, 180);
  return a === null || b === null ? null : { lat: a, lng: b };
};

interface LocationSource {
  id: string;
  isOnline?: boolean;
  restaurantId?: string | null;
  storeId?: string | null;
}

export const recordDriverLocation = async (
  driver: LocationSource,
  point: { lat: number; lng: number },
  now = Date.now()
): Promise<void> => {
  const entry = entryOf(driver.id);
  const current: TrailPoint = { ...point, at: now };
  entry.seenAt = now;
  entry.point = current;

  const far = (from: TrailPoint | undefined, km: number): boolean =>
    !from || calculateDeliveryDistance(from.lat, from.lng, point.lat, point.lng) >= km;
  if (far(entry.anchor, STOPPED_RADIUS_KM)) entry.anchor = current;
  if (far(entry.trail[entry.trail.length - 1], TRAIL_STEP_KM)) {
    entry.trail.push(current);
    if (entry.trail.length > TRAIL_MAX) entry.trail.shift();
  }

  const persist = now - entry.persistedAt >= PERSIST_EVERY_MS;
  if (persist) {
    const previous = entry.persistedAt;
    entry.persistedAt = now;
    forgetStale(now);
    try {
      await prisma.user.update({
        where: { id: driver.id },
        data: { lastLocationLat: point.lat, lastLocationLng: point.lng, lastLocationUpdate: new Date(now) }
      });
    } catch (error) {
      entry.persistedAt = previous;
      throw error;
    }
  }

  if (!driver.isOnline) return;

  const ownRoom = getManagersRoom(driver);
  if (!ownRoom && persist) {
    const trips = await prisma.order.findMany({
      where: { assignedDriverId: driver.id, status: 'delivering' },
      select: { restaurantId: true, storeId: true }
    });
    entry.tripRooms = trips.map(getManagersRoom).filter((room): room is string => Boolean(room));
  }

  emitDriverEvent([ADMIN_ROOM, ...(ownRoom ? [ownRoom] : entry.tripRooms)], 'location', {
    driverId: driver.id,
    lat: point.lat,
    lng: point.lng,
    at: iso(now),
    stoppedSince:
      entry.anchor && now - entry.anchor.at >= STOPPED_AFTER_MS ? iso(entry.anchor.at) : null
  });
};

/** اتصل أو أنهى نوبته: من يتابعه يعرف الآن لا بعد دقيقة */
export const announceDriverStatus = (driver: LocationSource): void => {
  markDriverSeen(driver.id);
  const ownRoom = getManagersRoom(driver);
  const rooms = ownRoom ? [ownRoom] : live.get(driver.id)?.tripRooms ?? [];
  emitDriverEvent([ADMIN_ROOM, ...rooms], 'status', { driverId: driver.id });
};

// ==================== لوحة المتابعة ====================

export type TripStage = 'assigned' | 'to_pickup' | 'to_customer';

const stageOf = (order: { status: string; driverReachedAt: Date | null }): TripStage =>
  order.status !== 'delivering' ? 'assigned' : order.driverReachedAt ? 'to_customer' : 'to_pickup';

const place = (name: string | null, address: string | null, lat: number | null, lng: number | null) => ({
  name,
  address,
  lat,
  lng
});

/**
 * `null` = المنصّة كلّها. ولنشاطٍ بعينه: سائقوه، ومعهم سائق المنصّة ما دام
 * يحمل طلباً له — ولا يُرى خارج ذلك.
 */
export const listLiveDrivers = async (business: { restaurantId?: string; storeId?: string } | null) => {
  const scope = business
    ? business.restaurantId
      ? { restaurantId: business.restaurantId }
      : { storeId: business.storeId }
    : {};
  const businessSelect = { select: { name: true, address: true, latitude: true, longitude: true } };

  const orders = await prisma.order.findMany({
    where: {
      ...scope,
      orderType: 'delivery',
      assignedDriverId: { not: null },
      status: { in: ['pending', 'preparing', 'ready', 'delivering'] }
    },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      assignedDriverId: true,
      total: true,
      isPaid: true,
      paymentMethod: true,
      customerName: true,
      customerPhone: true,
      deliveryAddress: true,
      deliveryLat: true,
      deliveryLng: true,
      estimatedDeliveryTime: true,
      driverAcceptedAt: true,
      driverReachedAt: true,
      restaurant: businessSelect,
      store: businessSelect
    },
    orderBy: { createdAt: 'asc' }
  });

  const carriers = Array.from(new Set(orders.map((o) => o.assignedDriverId as string)));
  const drivers = await prisma.user.findMany({
    where: {
      role: 'delivery_driver',
      ...(business ? { OR: [scope, { id: { in: carriers } }] } : {})
    },
    select: {
      id: true,
      name: true,
      phone: true,
      isActive: true,
      isOnline: true,
      restaurantId: true,
      storeId: true,
      lastLocationLat: true,
      lastLocationLng: true,
      lastLocationUpdate: true,
      restaurant: { select: { name: true } }
    },
    orderBy: { name: 'asc' }
  });

  // المتجر بلا علاقةٍ مباشرة من المستخدم بالاسم نفسه، فيُقرأ لمن يعرض المنصّة كلّها
  const storeIds = business ? [] : Array.from(new Set(drivers.map((d) => d.storeId).filter((id): id is string => !!id)));
  const stores = storeIds.length
    ? await prisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, name: true } })
    : [];
  const storeNames = new Map(stores.map((s) => [s.id, s.name]));

  const now = Date.now();
  return drivers.map((driver) => {
    const trips = orders
      .filter((o) => o.assignedDriverId === driver.id)
      .sort((a, b) => Number(b.status === 'delivering') - Number(a.status === 'delivering'))
      .map((o) => {
        const from = o.restaurant || o.store;
        return {
          id: o.id,
          orderNumber: o.orderNumber,
          stage: stageOf(o),
          total: Number(o.total),
          isPaid: o.isPaid,
          paymentMethod: o.paymentMethod,
          acceptedAt: o.driverAcceptedAt,
          pickedUpAt: o.driverReachedAt,
          estimatedMinutes: o.estimatedDeliveryTime,
          customerPhone: o.customerPhone,
          pickup: place(from?.name ?? null, from?.address ?? null, from?.latitude ?? null, from?.longitude ?? null),
          dropoff: place(o.customerName, o.deliveryAddress, o.deliveryLat, o.deliveryLng)
        };
      });

    // المسار مسار الرحلة وحدها: أين كان السائق قبلها ليس من شأن اللوحة
    const current = trips.find((t) => t.stage !== 'assigned');
    const since = current?.acceptedAt?.getTime();
    const trail = since
      ? (live.get(driver.id)?.trail ?? []).filter((p) => p.at >= since).map((p) => [p.lat, p.lng] as [number, number])
      : [];

    const isPlatform = !driver.restaurantId && !driver.storeId;
    return {
      id: driver.id,
      name: driver.name,
      phone: driver.phone,
      isActive: driver.isActive,
      isPlatform,
      businessName: business || isPlatform ? null : driver.restaurant?.name ?? storeNames.get(driver.storeId || '') ?? null,
      ...describeConnection(driver, now),
      trips,
      trail
    };
  });
};

/** للاختبارات وحدها */
export const resetDriverTracking = (): void => live.clear();
