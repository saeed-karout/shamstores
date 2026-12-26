// frontend/src/hooks/useLiveDrivers.ts
//
// السائقون الآن: القائمة من الخادم، والحركة من الاتصال الفوري بينهما.
// السؤال الدوريّ يصحّح ما لا حدث له — السائق الذي ينقطع لا يخبرنا بانقطاعه.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';
import { DriverLocationEvent, useSocket } from './useSocket';

export type ConnectionState = 'online' | 'lost' | 'offline';
export type TripStage = 'assigned' | 'to_pickup' | 'to_customer';

export interface DriverConnection {
  state: ConnectionState;
  lastSeenAt: string | null;
  location: { lat: number; lng: number; at: string | null } | null;
  locationStale: boolean;
  stoppedSince: string | null;
}

export interface TripPlace {
  name: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
}

export interface DriverTrip {
  id: string;
  orderNumber: string;
  stage: TripStage;
  total: number;
  isPaid: boolean;
  paymentMethod: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  estimatedMinutes: number | null;
  customerPhone: string | null;
  pickup: TripPlace;
  dropoff: TripPlace;
}

export interface LiveDriver extends DriverConnection {
  id: string;
  name: string;
  phone: string | null;
  isActive: boolean;
  isPlatform: boolean;
  businessName: string | null;
  trips: DriverTrip[];
  trail: [number, number][];
}

const POLL_MS = 60_000;
const POLL_WITHOUT_SOCKET_MS = 30_000;
const TICK_MS = 15_000;

/** الرحلة الجارية — لا طلبٌ عُيّن له ولم يقبله بعد */
export const activeTrip = (driver: LiveDriver): DriverTrip | undefined =>
  driver.trips.find((trip) => trip.stage !== 'assigned');

const applyLocation = (driver: LiveDriver, event: DriverLocationEvent): LiveDriver => {
  const last = driver.trail[driver.trail.length - 1];
  const moved = !last || last[0] !== event.lat || last[1] !== event.lng;
  return {
    ...driver,
    state: driver.isActive ? 'online' : driver.state,
    lastSeenAt: event.at,
    location: { lat: event.lat, lng: event.lng, at: event.at },
    locationStale: false,
    stoppedSince: event.stoppedSince,
    trail: moved && activeTrip(driver) ? [...driver.trail, [event.lat, event.lng] as [number, number]].slice(-300) : driver.trail
  };
};

export const useLiveDrivers = () => {
  const [drivers, setDrivers] = useState<LiveDriver[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  // المدد («منذ ٣ دقائق») تُحسب بساعة الخادم: ساعة الجهاز قد تتقدّم دقائق
  const [clock, setClock] = useState(() => Date.now());
  const skew = useRef(0);
  const lastRun = useRef(0);
  const request = useRef(0);
  const debounce = useRef<number>();

  const refresh = useCallback(async () => {
    lastRun.current = Date.now();
    const id = ++request.current;
    try {
      const data = await api.get<{ serverTime: string; drivers: LiveDriver[] }>('/delivery/drivers/live');
      if (id !== request.current) return;
      skew.current = new Date(data.serverTime).getTime() - Date.now();
      setClock(Date.now() + skew.current);
      setDrivers(Array.isArray(data.drivers) ? data.drivers : []);
      setUpdatedAt(Date.now());
      setFailed(false);
    } catch {
      if (id === request.current) setFailed(true);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  const refreshSoon = useCallback(() => {
    window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => void refresh(), 600);
  }, [refresh]);

  const { socket } = useSocket({
    token: localStorage.getItem('token'),
    onOrderUpdated: refreshSoon,
    onDriverStatus: refreshSoon,
    onDriverLocation: (event: DriverLocationEvent) =>
      setDrivers((list) => list.map((d) => (d.id === event.driverId ? applyLocation(d, event) : d)))
  });

  useEffect(() => {
    void refresh();
    const tick = () => {
      setClock(Date.now() + skew.current);
      if (document.hidden) return;
      const every = socket.current?.connected ? POLL_MS : POLL_WITHOUT_SOCKET_MS;
      if (Date.now() - lastRun.current >= every) void refresh();
    };
    const timer = window.setInterval(tick, TICK_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(debounce.current);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refresh, socket]);

  const byId = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  return { drivers, byId, loading, failed, updatedAt, now: clock, refresh };
};

export type LiveDrivers = ReturnType<typeof useLiveDrivers>;
