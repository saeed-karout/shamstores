import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateSouqStats, StatsOrderRow, isDemoSlug } from '../src/services/souqStats.service';

const now = new Date('2026-12-17T12:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
const row = (over: Partial<StatsOrderRow>): StatsOrderRow => ({
  total: 100, orderSource: 'store', createdAt: daysAgo(1), customerPhone: null,
  businessId: 'a', businessType: 'store', businessName: 'A', businessSlug: 'a', currency: 'SYP', ...over
});

test('souq orders, share and sales are counted inside the window only', () => {
  const s = aggregateSouqStats(
    [
      row({ orderSource: 'souq', total: 500 }),
      row({ orderSource: 'souq', total: 250, businessId: 'b', businessSlug: 'b', businessName: 'B' }),
      row({}),
      row({ orderSource: 'souq', createdAt: daysAgo(40) })
    ],
    { now, windowDays: 30, includeDemo: false }
  );
  assert.equal(s.totals.souqOrders, 2);
  assert.equal(s.totals.webOrders, 3);
  assert.equal(Math.round(s.totals.souqShare * 100), 67);
  assert.deepEqual(s.totals.souqSales, { SYP: 750 });
  assert.equal(s.businesses[0].id, 'a');
  assert.equal(s.businesses[0].souqSales, 500);
});

test('a customer ordering from two businesses on one day is found across phone formats', () => {
  const s = aggregateSouqStats(
    [
      row({ customerPhone: '0933 123 456', businessSlug: 'a' }),
      row({ customerPhone: '+963933123456', businessId: 'b', businessSlug: 'b', orderSource: 'souq' }),
      row({ customerPhone: '0933123456', businessSlug: 'a', createdAt: daysAgo(3) }),
      row({ customerPhone: '0944000000', businessSlug: 'a' }),
      row({ customerPhone: '0944000000', businessSlug: 'a' })
    ],
    { now, windowDays: 30, includeDemo: false }
  );
  assert.equal(s.threshold.multiBusinessDays30d, 1);
  assert.deepEqual(s.multiBusinessDays.map((m) => [m.businesses, m.viaSouq, m.phoneTail]), [[['a', 'b'], true, '456']]);
  assert.equal(s.threshold.met, false, 'one multi-store day is not enough without the order volume');
});

test('the threshold is met only with enough souq orders and a multi-business day', () => {
  const many = Array.from({ length: 100 }, () => row({ orderSource: 'souq' }));
  const multi = [row({ customerPhone: '0933123456' }), row({ customerPhone: '0933123456', businessId: 'b', businessSlug: 'b' })];
  assert.equal(aggregateSouqStats(many, { now, windowDays: 7, includeDemo: false }).threshold.met, false);
  assert.equal(aggregateSouqStats([...many, ...multi], { now, windowDays: 7, includeDemo: false }).threshold.met, true);
});

test('weekly series has twelve Saturday-started weeks ending with the current one', () => {
  const s = aggregateSouqStats([row({ orderSource: 'souq', createdAt: daysAgo(0) }), row({ createdAt: daysAgo(70) })], {
    now, windowDays: 30, includeDemo: false
  });
  assert.equal(s.weekly.length, 12);
  assert.ok(s.weekly.every((w) => new Date(w.weekStart + 'T00:00:00Z').getUTCDay() === 6));
  assert.deepEqual(s.weekly[11], { weekStart: '2026-12-12', souqOrders: 1, webOrders: 1 });
  assert.equal(s.weekly.reduce((sum, w) => sum + w.webOrders, 0), 2);
});

test('demo stores are recognised by their slug', () => {
  assert.equal(isDemoSlug('demo-techzone'), true);
  assert.equal(isDemoSlug('test'), true);
  assert.equal(isDemoSlug('testing-shop'), false);
  assert.equal(isDemoSlug('disneystore'), false);
});
