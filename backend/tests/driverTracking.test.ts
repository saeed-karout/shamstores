import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import prisma from '../src/services/prisma';
import {
  LOST_AFTER_MS,
  describeConnection,
  parseCoordinates,
  recordDriverLocation,
  resetDriverTracking
} from '../src/services/driverTracking.service';

const MIN = 60_000;
const T0 = Date.UTC(2026, 0, 1, 10);
let writes: any[] = [];

beforeEach(() => {
  resetDriverTracking();
  writes = [];
  (prisma.user as any).update = async (args: any) => writes.push(args.data);
});

const driver = (extra = {}) => ({ id: 'd1', isActive: true, isOnline: true, storeId: 's1', ...extra });
const at = (lat: number, lng: number, now: number) => recordDriverLocation(driver(), { lat, lng }, now);

test('«متصل» بلا أثرٍ حديث انقطاعٌ لا اتصال', async () => {
  await at(33.5, 36.27, T0);
  assert.equal(describeConnection(driver(), T0 + LOST_AFTER_MS).state, 'online');
  const lost = describeConnection(driver(), T0 + LOST_AFTER_MS + 1);
  assert.equal(lost.state, 'lost');
  assert.equal(lost.lastSeenAt, new Date(T0).toISOString());
  assert.deepEqual([lost.location?.lat, lost.location?.lng], [33.5, 36.27], 'آخر موقعٍ معروف يبقى ظاهراً');
});

test('من لم يُرَ قط، ومن أنهى نوبته، ومن عُطّل حسابه', () => {
  assert.deepEqual(
    [describeConnection(driver(), T0).state, describeConnection(driver(), T0).lastSeenAt],
    ['lost', null]
  );
  const fresh = { lastLocationLat: 1, lastLocationLng: 1, lastLocationUpdate: new Date(T0) };
  assert.equal(describeConnection(driver({ ...fresh, isOnline: false }), T0).state, 'offline');
  assert.equal(describeConnection(driver({ ...fresh, isActive: false }), T0).state, 'offline');
  assert.equal(describeConnection(driver(fresh), T0 + MIN).state, 'online', 'بعد إعادة تشغيل الخادم تكفي القاعدة');
});

test('القاعدة تُكتب مرّةً في الدقيقة، والموقع الحيّ أحدث منها', async () => {
  for (let i = 0; i < 9; i += 1) await at(33.5 + i * 0.001, 36.27, T0 + i * 15_000);
  assert.equal(writes.length, 3);
  const saved = { lastLocationLat: 33.5, lastLocationLng: 36.27, lastLocationUpdate: new Date(T0) };
  assert.equal(describeConnection(driver(saved), T0 + 2 * MIN).location?.lat, 33.508);
});

test('فشل الكتابة يُعاد في النداء التالي', async () => {
  (prisma.user as any).update = async () => { throw new Error('db'); };
  await assert.rejects(at(33.5, 36.27, T0));
  (prisma.user as any).update = async (args: any) => writes.push(args.data);
  await at(33.5, 36.27, T0 + 1000);
  assert.equal(writes.length, 1);
});

test('الواقف خمس دقائق يُذكر منذ متى، والحركة تُلغيه', async () => {
  for (let i = 0; i <= 6; i += 1) await at(33.5 + (i % 2) * 0.0001, 36.27, T0 + i * MIN);
  assert.equal(describeConnection(driver(), T0 + 6 * MIN).stoppedSince, new Date(T0).toISOString());
  await at(33.51, 36.27, T0 + 7 * MIN);
  assert.equal(describeConnection(driver(), T0 + 7 * MIN).stoppedSince, null);
});

test('إحداثيات غير صالحة تُرفض', () => {
  assert.equal(parseCoordinates(undefined, 36), null);
  assert.equal(parseCoordinates('abc', 36), null);
  assert.equal(parseCoordinates(91, 36), null);
  assert.equal(parseCoordinates(NaN, 36), null);
  assert.deepEqual(parseCoordinates('33.5', 36), { lat: 33.5, lng: 36 });
});
