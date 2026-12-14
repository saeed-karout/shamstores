// backend/src/services/reservation.service.ts
//
// حجز الطاولات: الزبون يطلب موعداً من واجهة المطعم، والمطعم يؤكّد أو يعتذر من
// لوحته ثمّ يراسله على واتساب. **الحجز طلبٌ لا وعد** — لا شيء يُقفل تلقائياً،
// فالمطعم وحده يعرف زحمة ليلته. لذلك لا حساب سعةٍ هنا ولا تعارض طاولات.

import prisma from './prisma';
import { normalizePhone } from '../controllers/customerCsvController';
import { notifyUser } from './notification.service';

export interface ReservationSettings {
  enabled: boolean;
  /** أكبر عدد أشخاص يُقبل من الواجهة — الأكبر يتصل بالمطعم */
  maxPartySize: number;
  /** أقلّ مهلة بالساعات بين الطلب والموعد */
  minNoticeHours: number;
  /** أبعد موعد بالأيام */
  maxDaysAhead: number;
  /** ملاحظة تظهر للزبون فوق النموذج */
  note: string;
}

export const DEFAULT_RESERVATIONS: ReservationSettings = {
  enabled: false,
  maxPartySize: 12,
  minNoticeHours: 2,
  maxDaysAhead: 30,
  note: ''
};

export const RESERVATION_STATUSES = ['pending', 'confirmed', 'declined', 'cancelled', 'seated', 'no_show'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

const int = (v: unknown, fallback: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};

export const readReservationSettings = (raw: unknown): ReservationSettings => {
  let value: any = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      value = null;
    }
  }
  if (!value || typeof value !== 'object') return { ...DEFAULT_RESERVATIONS };
  return {
    enabled: value.enabled === true,
    maxPartySize: int(value.maxPartySize, DEFAULT_RESERVATIONS.maxPartySize, 1, 200),
    minNoticeHours: int(value.minNoticeHours, DEFAULT_RESERVATIONS.minNoticeHours, 0, 168),
    maxDaysAhead: int(value.maxDaysAhead, DEFAULT_RESERVATIONS.maxDaysAhead, 1, 365),
    note: typeof value.note === 'string' ? value.note.trim().slice(0, 500) : ''
  };
};

export const publicReservations = (raw: unknown) => {
  const s = readReservationSettings(raw);
  if (!s.enabled) return null;
  return { maxPartySize: s.maxPartySize, minNoticeHours: s.minNoticeHours, maxDaysAhead: s.maxDaysAhead, note: s.note };
};

type CreateResult = { ok: true; reservation: any } | { ok: false; status: number; error: string };

/** حجزٌ جديد من الواجهة — يتحقّق من كل شيء، ثمّ يُشعر أصحاب المطعم */
export const createPublicReservation = async (body: any): Promise<CreateResult> => {
  const restaurantId = typeof body?.restaurantId === 'string' ? body.restaurantId : '';
  if (!restaurantId) return { ok: false, status: 400, error: 'المطعم غير محدد' };

  const restaurant = await prisma.restaurant.findFirst({
    where: { id: restaurantId, isActive: true },
    select: { id: true, name: true, userId: true, reservationSettings: true }
  });
  if (!restaurant) return { ok: false, status: 404, error: 'المطعم غير موجود' };

  const settings = readReservationSettings(restaurant.reservationSettings);
  if (!settings.enabled) return { ok: false, status: 400, error: 'الحجز غير متاح في هذا المطعم' };

  const customerName = String(body?.customerName || '').trim().slice(0, 100);
  if (customerName.length < 2) return { ok: false, status: 400, error: 'اكتب اسمك' };

  const customerPhone = normalizePhone(String(body?.customerPhone || ''));
  if (!customerPhone) return { ok: false, status: 400, error: 'رقم الهاتف غير صحيح' };

  const partySize = Math.round(Number(body?.partySize));
  if (!Number.isFinite(partySize) || partySize < 1) return { ok: false, status: 400, error: 'حدّد عدد الأشخاص' };
  if (partySize > settings.maxPartySize) {
    return { ok: false, status: 400, error: `للمجموعات الأكبر من ${settings.maxPartySize} اتصل بالمطعم مباشرة` };
  }

  const reservedAt = new Date(String(body?.reservedAt || ''));
  if (Number.isNaN(reservedAt.getTime())) return { ok: false, status: 400, error: 'حدّد التاريخ والوقت' };
  const now = Date.now();
  if (reservedAt.getTime() < now + settings.minNoticeHours * 3600_000) {
    return {
      ok: false,
      status: 400,
      error: settings.minNoticeHours > 0 ? `الحجز قبل ${settings.minNoticeHours} ساعة على الأقل` : 'اختر موعداً قادماً'
    };
  }
  if (reservedAt.getTime() > now + settings.maxDaysAhead * 86400_000) {
    return { ok: false, status: 400, error: `الحجز متاح حتى ${settings.maxDaysAhead} يوماً قادمة` };
  }

  // حجزٌ معلّق واحد للرقم في اليوم نفسه — يمنع تكرار الضغط وإغراق اللوحة
  const dayStart = new Date(reservedAt);
  dayStart.setUTCHours(0, 0, 0, 0);
  const duplicate = await prisma.reservation.findFirst({
    where: {
      restaurantId,
      customerPhone,
      status: { in: ['pending', 'confirmed'] },
      reservedAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 86400_000) }
    },
    select: { id: true }
  });
  if (duplicate) return { ok: false, status: 409, error: 'لديك حجزٌ لهذا اليوم — سيتواصل معك المطعم' };

  const notes = String(body?.notes || '').trim().slice(0, 500) || null;

  const reservation = await prisma.reservation.create({
    data: { restaurantId, customerName, customerPhone, partySize, reservedAt, notes }
  });

  // إشعار المالك ومن يملك المطعم — فشل الإشعار لا يُسقط الحجز
  const owners = await prisma.user
    .findMany({ where: { restaurantId, role: 'owner' as any }, select: { id: true } })
    .catch(() => [] as Array<{ id: string }>);
  const ids = new Set<string>([...(restaurant.userId ? [restaurant.userId] : []), ...owners.map((o) => o.id)]);
  const when = reservedAt.toLocaleString('ar-SY', { timeZone: 'Asia/Damascus', dateStyle: 'medium', timeStyle: 'short' });
  await Promise.all(
    Array.from(ids).map((id) =>
      notifyUser(id, {
        type: 'reservation',
        event: 'reservation_created',
        title: 'طلب حجز طاولة جديد',
        message: `${customerName} — ${partySize} أشخاص — ${when}`,
        link: '/restaurant/reservations',
        entityId: reservation.id
      })
    )
  );

  return { ok: true, reservation };
};
