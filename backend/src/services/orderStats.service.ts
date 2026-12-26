// src/services/orderStats.service.ts
//
// إحصاءات الطلبات لفترة — مصدرٌ واحد للمتاجر والمطاعم.
//
// كان لكلٍّ حسابه: المتاجر تتجاهل الفترة المطلوبة فتعرض بطاقة «مبيعات اليوم»
// مجموع العمر كلّه، والمطاعم لا تُرسل عدد المعلّق فلا ينبَّه صاحبها أبداً.

import prisma from './prisma';

export type StatsPeriod = 'today' | 'week' | 'month';

/** أيام الفترة شاملةً اليوم — مطابقةٌ لعناوين الواجهة «آخر 7 أيام» و«آخر 30 يوماً» */
const PERIOD_DAYS: Record<StatsPeriod, number> = { today: 1, week: 7, month: 30 };

/**
 * يوم التاجر يبدأ بتوقيت دمشق لا بتوقيت الخادم (UTC): وإلا حُسبت مبيعات
 * ما بين منتصف الليل والثالثة فجراً على اليوم السابق. سوريا ثابتة على +3
 * بلا توقيتٍ صيفيّ منذ 2022.
 */
const DAMASCUS_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` بتوقيت دمشق */
export const damascusDay = (date: Date): string =>
  new Date(date.getTime() + DAMASCUS_OFFSET_MS).toISOString().slice(0, 10);

/** منتصف ليل دمشق قبل `daysBack` يوماً */
export const damascusDayStart = (daysBack = 0, now: Date = new Date()): Date =>
  new Date(Date.parse(`${damascusDay(now)}T00:00:00.000Z`) - DAMASCUS_OFFSET_MS - daysBack * DAY_MS);

export const isStatsPeriod = (value: unknown): value is StatsPeriod =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(PERIOD_DAYS, value);

export const periodStart = (period: StatsPeriod, now: Date = new Date()): Date =>
  damascusDayStart(PERIOD_DAYS[period] - 1, now);

interface OrderPoint {
  total: number;
  createdAt: Date;
}

/** المجاميع والسلسلة اليومية — أيام الفترة كلّها كي لا يصل الرسم بين يومين متباعدين */
export const summarizeOrders = (orders: OrderPoint[], period: StatsPeriod, now: Date = new Date()) => {
  const days = new Map<string, { orders: number; sales: number }>();
  for (let back = PERIOD_DAYS[period] - 1; back >= 0; back -= 1) {
    days.set(damascusDay(new Date(now.getTime() - back * DAY_MS)), { orders: 0, sales: 0 });
  }

  let totalSales = 0;
  orders.forEach((order) => {
    const total = Number(order.total) || 0;
    totalSales += total;
    const day = days.get(damascusDay(order.createdAt));
    if (!day) return;
    day.orders += 1;
    day.sales += total;
  });

  return {
    totalOrders: orders.length,
    totalSales,
    averageOrder: orders.length ? totalSales / orders.length : 0,
    // فارغةٌ بلا طلبات: الواجهة تعرض «لا توجد بيانات» بدل خطٍّ على الصفر
    dailyStats: orders.length ? [...days].map(([date, stats]) => ({ date, ...stats })) : []
  };
};

type BusinessScope = { storeId: string } | { restaurantId: string };

/** الملغى خارج الحساب. والمعلّق يُعدّ كلّه لا ما ورد في الفترة: طلب أمس ما زال ينتظر */
export const getPeriodOrderStats = async (scope: BusinessScope, period: StatsPeriod) => {
  const now = new Date();
  const [orders, open] = await Promise.all([
    prisma.order.findMany({
      where: { ...scope, createdAt: { gte: periodStart(period, now) }, status: { not: 'cancelled' } },
      select: { total: true, createdAt: true }
    }),
    prisma.order.groupBy({
      by: ['status'],
      where: { ...scope, status: { in: ['pending', 'preparing'] } },
      _count: { _all: true }
    })
  ]);
  const countOf = (status: string) => open.find((row) => row.status === status)?._count._all || 0;

  return {
    period,
    ...summarizeOrders(orders, period, now),
    pendingOrders: countOf('pending'),
    preparingOrders: countOf('preparing')
  };
};

/** أكثر أصناف المطعم طلباً في الفترة، بمبيعات كلٍّ منها (السعر للوحدة × الكمية) */
export const getTopMenuItems = async (restaurantId: string, period: StatsPeriod, limit = 5) => {
  const lines = await prisma.orderItem.findMany({
    where: {
      menuItemId: { not: null },
      order: { restaurantId, status: { not: 'cancelled' }, createdAt: { gte: periodStart(period) } }
    },
    select: { quantity: true, price: true, menuItem: { select: { id: true, name: true } } }
  });

  const totals = new Map<string, { name: string; count: number; total: number }>();
  lines.forEach(({ menuItem, quantity, price }) => {
    if (!menuItem) return;
    const row = totals.get(menuItem.id) || { name: menuItem.name, count: 0, total: 0 };
    row.count += quantity;
    row.total += quantity * price;
    totals.set(menuItem.id, row);
  });
  return [...totals.values()].sort((a, b) => b.count - a.count).slice(0, limit);
};
