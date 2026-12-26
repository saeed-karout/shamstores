// backend/src/services/souqStats.service.ts
//
// لوحة السوق للمشرف: هل يجلب السوق طلبات؟ ومتى يحين بناء السلة متعددة
// المتاجر؟
//
// خطة السوق (docs/audit/2026-12-17-marketplace-readiness-audit.md، القسم 3)
// تؤجّل السلة متعددة المتاجر إلى أن يتحقق شرطان:
//   ١. نحو مئة طلب شهرياً منسوبة إلى السوق.
//   ٢. زبائن يطلبون فعلاً من نشاطين في اليوم نفسه.
// هذه اللوحة تقيس الشرطين، فيُعرف موعد المرحلة بالأرقام لا بالتخمين.
//
// **الطلبات المعتبرة:** طلبات الويب غير الملغاة. طلبات الكاشير (`pos`) ليست
// زبائن أونلاين فلا تدخل. والمتاجر التجريبية (`demo-*`) ومتجر الاختبار
// الداخلي (`test`) تُستبعد افتراضياً:
// طلبات الاختبار عليها تُضخّم كل رقم.

import prisma from './prisma';

/** عتبة الشرط الأول — تُعرض في اللوحة كنسبة تقدّم */
export const MULTI_CART_MONTHLY_TARGET = 100;

const DAY_MS = 86_400_000;
const WEEKS = 12;

export interface StatsOrderRow {
  total: number;
  orderSource: string;
  createdAt: Date;
  customerPhone: string | null;
  businessId: string;
  businessType: 'store' | 'restaurant';
  businessName: string;
  businessSlug: string;
  currency: string;
}

export interface SouqStats {
  windowDays: number;
  includeDemo: boolean;
  totals: {
    souqOrders: number;
    webOrders: number;
    /** نسبة طلبات السوق من طلبات الويب — 0..1 */
    souqShare: number;
    /** مبيعات السوق لكل عملة — المتاجر لا تبيع كلّها بالليرة */
    souqSales: Record<string, number>;
  };
  /** الشرطان — على آخر ثلاثين يوماً دائماً، أيّاً كانت النافذة */
  threshold: {
    souqOrders30d: number;
    target: number;
    /** زبائن (برقم الهاتف) طلبوا من نشاطين أو أكثر في يوم واحد */
    multiBusinessDays30d: number;
    met: boolean;
  };
  /** آخر ١٢ أسبوعاً، الأقدم أولاً */
  weekly: Array<{ weekStart: string; souqOrders: number; webOrders: number }>;
  businesses: Array<{
    id: string;
    type: 'store' | 'restaurant';
    name: string;
    slug: string;
    currency: string;
    souqOrders: number;
    souqSales: number;
    webOrders: number;
  }>;
  /** أيام الزبائن متعددي الأنشطة في النافذة — بلا رقم الهاتف كاملاً */
  multiBusinessDays: Array<{ day: string; phoneTail: string; businesses: string[]; viaSouq: boolean }>;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** الهاتف مطبّعاً للمقارنة: أرقام فقط، آخر تسعة (يُسقط 00963 و+963 و0) */
const phoneKey = (phone: string | null): string | null => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : null;
};

/** بداية الأسبوع (السبت) بتوقيت UTC — أسبوع العمل في سوريا يبدأ السبت */
const weekStartOf = (d: Date): Date => {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const offset = (day.getUTCDay() + 1) % 7; // السبت = 0
  return new Date(day.getTime() - offset * DAY_MS);
};

const countMultiBusinessDays = (rows: StatsOrderRow[]) => {
  const groups = new Map<string, { day: string; phone: string; slugs: Set<string>; souq: boolean }>();
  for (const row of rows) {
    const phone = phoneKey(row.customerPhone);
    if (!phone) continue;
    const day = dayKey(row.createdAt);
    const key = `${phone}|${day}`;
    const g = groups.get(key) || { day, phone, slugs: new Set<string>(), souq: false };
    g.slugs.add(row.businessSlug);
    if (row.orderSource === 'souq') g.souq = true;
    groups.set(key, g);
  }
  return [...groups.values()].filter((g) => g.slugs.size > 1);
};

/**
 * يجمع الإحصاءات من صفوف الطلبات — دالّة نقيّة تُختبر بلا قاعدة بيانات.
 * `rows` تغطّي أطول المدّتين: النافذة، والأسابيع الاثنا عشر، والثلاثون يوماً.
 */
export const aggregateSouqStats = (
  rows: StatsOrderRow[],
  opts: { now: Date; windowDays: number; includeDemo: boolean }
): SouqStats => {
  const { now, windowDays, includeDemo } = opts;
  const since = new Date(now.getTime() - windowDays * DAY_MS);
  const since30 = new Date(now.getTime() - 30 * DAY_MS);
  const inWindow = rows.filter((r) => r.createdAt >= since && r.createdAt <= now);
  const in30 = rows.filter((r) => r.createdAt >= since30 && r.createdAt <= now);

  const souqSales: Record<string, number> = {};
  const perBusiness = new Map<string, SouqStats['businesses'][number]>();
  let souqOrders = 0;
  for (const r of inWindow) {
    const b =
      perBusiness.get(r.businessId) ||
      { id: r.businessId, type: r.businessType, name: r.businessName, slug: r.businessSlug, currency: r.currency, souqOrders: 0, souqSales: 0, webOrders: 0 };
    b.webOrders += 1;
    if (r.orderSource === 'souq') {
      souqOrders += 1;
      b.souqOrders += 1;
      b.souqSales += r.total || 0;
      souqSales[r.currency] = (souqSales[r.currency] || 0) + (r.total || 0);
    }
    perBusiness.set(r.businessId, b);
  }

  const firstWeek = weekStartOf(new Date(now.getTime() - (WEEKS - 1) * 7 * DAY_MS));
  const weekly = Array.from({ length: WEEKS }, (_, i) => ({
    weekStart: dayKey(new Date(firstWeek.getTime() + i * 7 * DAY_MS)),
    souqOrders: 0,
    webOrders: 0
  }));
  for (const r of rows) {
    const index = Math.floor((weekStartOf(r.createdAt).getTime() - firstWeek.getTime()) / (7 * DAY_MS));
    if (index < 0 || index >= WEEKS || r.createdAt > now) continue;
    weekly[index].webOrders += 1;
    if (r.orderSource === 'souq') weekly[index].souqOrders += 1;
  }

  const souqOrders30d = in30.filter((r) => r.orderSource === 'souq').length;
  const multi30 = countMultiBusinessDays(in30).length;

  return {
    windowDays,
    includeDemo,
    totals: {
      souqOrders,
      webOrders: inWindow.length,
      souqShare: inWindow.length ? souqOrders / inWindow.length : 0,
      souqSales
    },
    threshold: {
      souqOrders30d,
      target: MULTI_CART_MONTHLY_TARGET,
      multiBusinessDays30d: multi30,
      met: souqOrders30d >= MULTI_CART_MONTHLY_TARGET && multi30 > 0
    },
    weekly,
    businesses: [...perBusiness.values()].sort(
      (a, b) => b.souqOrders - a.souqOrders || b.webOrders - a.webOrders || a.name.localeCompare(b.name)
    ),
    multiBusinessDays: countMultiBusinessDays(inWindow)
      .sort((a, b) => b.day.localeCompare(a.day))
      .slice(0, 50)
      .map((g) => ({ day: g.day, phoneTail: g.phone.slice(-3), businesses: [...g.slugs].sort(), viaSouq: g.souq }))
  };
};

/** متاجر لا تُحتسب افتراضياً: التجريبية (`demo-*`) ومتجر الاختبار الداخلي */
const INTERNAL_SLUGS = new Set(['test']);

export const isDemoSlug = (slug: string) => slug.startsWith('demo-') || INTERNAL_SLUGS.has(slug);

/** استعلامٌ واحد: سقف قاعدة الإنتاج عشرة اتصالات */
export const loadSouqStats = async (opts: { windowDays: number; includeDemo: boolean; now?: Date }): Promise<SouqStats> => {
  const now = opts.now || new Date();
  const span = Math.max(opts.windowDays, WEEKS * 7 + 7, 30);
  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: new Date(now.getTime() - span * DAY_MS) },
      status: { not: 'cancelled' },
      orderSource: { not: 'pos' }
    },
    select: {
      total: true,
      orderSource: true,
      createdAt: true,
      customerPhone: true,
      storeId: true,
      restaurantId: true,
      store: { select: { name: true, slug: true, currency: true } },
      restaurant: { select: { name: true, slug: true, currency: true } }
    },
    take: 50_000
  });

  const rows: StatsOrderRow[] = [];
  for (const o of orders) {
    const business = o.store || o.restaurant;
    const businessId = o.storeId || o.restaurantId;
    if (!business || !businessId) continue;
    if (!opts.includeDemo && isDemoSlug(business.slug)) continue;
    rows.push({
      total: Number(o.total) || 0,
      orderSource: o.orderSource,
      createdAt: o.createdAt,
      customerPhone: o.customerPhone,
      businessId,
      businessType: o.storeId ? 'store' : 'restaurant',
      businessName: business.name,
      businessSlug: business.slug,
      currency: business.currency || 'SYP'
    });
  }
  return aggregateSouqStats(rows, { now, windowDays: opts.windowDays, includeDemo: opts.includeDemo });
};
