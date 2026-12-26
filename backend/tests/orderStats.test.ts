import assert from 'node:assert/strict';
import test from 'node:test';
import { damascusDay, periodStart, summarizeOrders } from '../src/services/orderStats.service';

// 16 كانون الأول 01:30 بتوقيت دمشق = 15 كانون الأول 22:30 UTC
const now = new Date('2026-12-15T22:30:00.000Z');

test('today starts at midnight in Damascus, not at UTC midnight', () => {
  assert.equal(damascusDay(now), '2026-12-16');
  assert.equal(periodStart('today', now).toISOString(), '2026-12-15T21:00:00.000Z');
});

test('week and month cover 7 and 30 calendar days including today', () => {
  assert.equal(damascusDay(periodStart('week', now)), '2026-12-10');
  assert.equal(damascusDay(periodStart('month', now)), '2026-11-17');
});

test('daily series groups by Damascus day and fills empty days in order', () => {
  const stats = summarizeOrders(
    [
      { total: 100, createdAt: new Date('2026-12-15T21:05:00.000Z') },
      { total: 50, createdAt: new Date('2026-12-15T20:55:00.000Z') },
      { total: 30, createdAt: new Date('2026-12-09T21:00:00.000Z') }
    ],
    'week',
    now
  );
  assert.equal(stats.totalOrders, 3);
  assert.equal(stats.totalSales, 180);
  assert.equal(stats.averageOrder, 60);
  assert.deepEqual(stats.dailyStats.map((day) => day.sales), [30, 0, 0, 0, 0, 50, 100]);
  assert.equal(stats.dailyStats[0].date, '2026-12-10');
});

test('no orders yields zeros and an empty series', () => {
  assert.deepEqual(summarizeOrders([], 'today', now), { totalOrders: 0, totalSales: 0, averageOrder: 0, dailyStats: [] });
});
