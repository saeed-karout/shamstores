import type { ConnectionState, DriverConnection } from '@/hooks/useLiveDrivers';

export const CONNECTION: Record<ConnectionState, { label: string; color: string; pin: string }> = {
  online: { label: 'متصل', color: 'rgb(var(--c-green))', pin: '#15803d' },
  lost: { label: 'انقطع الاتصال', color: 'rgb(var(--c-orange))', pin: '#c2410c' },
  offline: { label: 'غير متصل', color: 'rgb(var(--c-muted))', pin: '#64748b' }
};

/** «٣ دقائق» بصيغة العدد العربي الصحيحة */
const count = (n: number, one: string, two: string, few: string, many: string): string =>
  n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;

export const duration = (ms: number): string => {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return 'أقل من دقيقة';
  if (minutes < 60) return count(minutes, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return count(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
  return count(Math.floor(hours / 24), 'يوم', 'يومين', 'أيام', 'يوماً');
};

export const since = (iso: string | null | undefined, now: number): string | null => {
  if (!iso) return null;
  const ms = now - new Date(iso).getTime();
  return ms < 60_000 ? 'قبل لحظات' : `منذ ${duration(ms)}`;
};

/** سطرٌ واحد يشرح الحالة لمن يقرأها */
export const connectionNote = (driver: DriverConnection, now: number): string => {
  const seen = since(driver.lastSeenAt, now);
  if (driver.state === 'offline') return seen ? `آخر ظهور ${seen}` : 'لم يتصل بعد';
  if (driver.state === 'lost') return seen ? `آخر إشارة ${seen}` : 'لم تصل منه أي إشارة';
  if (!driver.location) return 'لم يصل موقعه بعد';
  if (driver.locationStale) return `موقعه متوقف ${since(driver.location.at, now) ?? ''}`.trim();
  if (driver.stoppedSince) return `واقف في مكانه ${since(driver.stoppedSince, now)}`;
  return `آخر موقع ${since(driver.location.at, now)}`;
};

export const formatKm = (km: number): string =>
  km < 1 ? `${Math.max(10, Math.round((km * 1000) / 10) * 10)} م` : `${km.toFixed(1)} كم`;
