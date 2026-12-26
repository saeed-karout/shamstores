// backend/src/services/subscriptionReconciliation.service.ts
//
// ============================================================
// دفتر مطابقة التحصيل — الوجه الناقص من مسار التحصيل المحلي.
//
// **المشكلة التي يحلّها:** توليد مرجع التحويل (`SS-XXXXXXXX`) وحده لا يكفي.
// المشرف يفتح محفظته فيرى حوالاتٍ واصلة بأسماء لا تطابق أسماء الحسابات،
// ومعه في اللوحة طابورُ طلبات ترقية. وبلا دفترٍ يربط الاثنين يبقى الربط
// بالذاكرة — **وهو ما يفشل فيه التحصيل اليدوي فعلاً، لا اليدويّة نفسها**.
//
// **ولذلك هذا الملف للقراءة فقط:** لا يغيّر حالة ولا يفعّل اشتراكاً. يجهّز
// للمشرف ما يحتاجه ليقرّر، ويترك القرار لـ`adminController.approveUpgrade`
// — فلا يوجد مسارٌ ثانٍ لتفعيل الخطط يُخالف الأول أو يتجاوزه.
//
// **ولا يتّخذ أي رصيدٍ في محفظة مصدرَ حقيقة:** شام كاش سقطت كاملةً في
// ٨ آذار ٢٠٢٦ وتجمّد حسابات. المصدر هو صفوف `Subscription` هنا.
// ============================================================

import prisma from './prisma';

export interface ReconciliationBusiness {
  type: 'restaurant' | 'store' | null;
  id: string | null;
  name: string | null;
}

export interface PendingPayment {
  requestId: string;
  reference: string | null;
  business: ReconciliationBusiness;
  /** اسم صاحب الحساب وهاتفه — للتأكّد من هوية المُحوِّل */
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  currentPlanId: string;
  requestedPlanName: string | null;
  months: number | null;
  amountRequested: number | null;
  /** متى أعلن التاجر أنه حوّل — يفصل «بانتظار الدفع» عن «بانتظار المراجعة» */
  paymentClaimedAt: Date | null;
  requestedAt: Date;
  /** كم يوماً وهو معلّق — للمشرف ليعرف ما تأخّر */
  ageDays: number;
}

export interface CollectionSummary {
  windowDays: number;
  collected: {
    count: number;
    totalPaid: number;
    totalMonths: number;
    byMethod: Array<{ method: string; count: number; totalPaid: number }>;
  };
  pending: {
    count: number;
    totalRequested: number;
    /** معلّق أعلن صاحبه أنه حوّل — هذه أولوية مراجعة */
    claimedCount: number;
  };
  /** اشتراكات بلا مبلغ مسجَّل — أثر الصفوف القديمة قبل إصلاح التسجيل */
  recorded: {
    withAmount: number;
    withoutAmount: number;
  };
}

/** يحوّل مرجعاً إلى صيغته القياسية للمقارنة: `ss-ab12cd34` */
export const normalizeReference = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^SS/, '');

const daysAgo = (days: number): Date => {
  const d = new Date();
  d.setDate(d.getDate() - Math.max(1, Math.floor(days)));
  return d;
};

/**
 * يحلّ أسماء الأنشطة والمستخدمين لمجموعة طلبات.
 *
 * بلا علاقات في المخطّط (`UpgradeRequest` يحمل معرّفات نصّية فقط)، فالاستعلام
 * الثاني هو الطريق — ونداءان ثابتان مهما كان عدد الطلبات، لا نداء لكل صفٍّ.
 */
const resolveNames = async (
  requests: Array<{ restaurantId: string | null; storeId: string | null; userId: string }>
): Promise<{
  businesses: Map<string, ReconciliationBusiness>;
  users: Map<string, { name: string | null; phone: string | null; email: string | null }>;
}> => {
  const restaurantIds = Array.from(new Set(requests.map((r) => r.restaurantId).filter(Boolean))) as string[];
  const storeIds = Array.from(new Set(requests.map((r) => r.storeId).filter(Boolean))) as string[];
  const userIds = Array.from(new Set(requests.map((r) => r.userId).filter(Boolean)));

  const [restaurants, stores, users] = await Promise.all([
    restaurantIds.length
      ? prisma.restaurant.findMany({ where: { id: { in: restaurantIds } }, select: { id: true, name: true } })
      : Promise.resolve([] as Array<{ id: string; name: string }>),
    storeIds.length
      ? prisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, name: true } })
      : Promise.resolve([] as Array<{ id: string; name: string }>),
    userIds.length
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, phone: true, email: true }
        })
      : Promise.resolve([] as Array<{ id: string; name: string; phone: string | null; email: string | null }>)
  ]);

  const businesses = new Map<string, ReconciliationBusiness>();
  restaurants.forEach((r) => businesses.set(r.id, { type: 'restaurant', id: r.id, name: r.name }));
  stores.forEach((s) => businesses.set(s.id, { type: 'store', id: s.id, name: s.name }));

  const userMap = new Map<string, { name: string | null; phone: string | null; email: string | null }>();
  users.forEach((u) => userMap.set(u.id, { name: u.name, phone: u.phone, email: u.email }));

  return { businesses, users: userMap };
};

/**
 * طابور الانتظار: طلبات الترقية المعلّقة وما يجب أن يصل مقابلها.
 *
 * مرتَّبة بـ**«أعلن أنه حوّل» أوّلاً**: هذه أولوية مراجعة، لأن المال قد
 * وصل فعلاً وينتظر تفعيلاً — والتأخير هنا يعني تاجراً دفع ولم تُفتح له
 * ميزاته، وهو أسرع طريق إلى فقدانه.
 */
export const listPendingPayments = async (limit = 100): Promise<PendingPayment[]> => {
  const requests = await prisma.upgradeRequest.findMany({
    where: { status: 'pending' },
    orderBy: [{ paymentClaimedAt: 'desc' }, { requestedAt: 'asc' }],
    take: Math.min(Math.max(1, limit), 500)
  });

  if (requests.length === 0) return [];

  const { businesses, users } = await resolveNames(requests as any);

  const planIds = Array.from(new Set(requests.map((r) => r.requestedPlanId)));
  const plans = planIds.length
    ? await prisma.plan.findMany({ where: { id: { in: planIds } }, select: { id: true, name: true } })
    : [];
  const planNames = new Map(plans.map((p) => [p.id, p.name]));

  const now = Date.now();

  return requests.map((r) => {
    const businessId = r.restaurantId || r.storeId || null;
    const contact = users.get(r.userId) || null;

    return {
      requestId: r.id,
      reference: r.paymentReference ?? null,
      business: (businessId && businesses.get(businessId)) || { type: null, id: null, name: null },
      contactName: contact?.name ?? null,
      contactPhone: contact?.phone ?? null,
      contactEmail: contact?.email ?? null,
      currentPlanId: r.currentPlanId,
      requestedPlanName: planNames.get(r.requestedPlanId) ?? null,
      months: r.months ?? null,
      amountRequested: r.amountRequested ?? null,
      paymentClaimedAt: r.paymentClaimedAt ?? null,
      requestedAt: r.requestedAt,
      ageDays: Math.max(0, Math.floor((now - new Date(r.requestedAt).getTime()) / 86_400_000))
    };
  });
};

/**
 * يبحث عن طلبٍ (أو اشتراكٍ سابق) بمرجع التحويل.
 *
 * **هذا هو ما يجعل المطابقة ممكنة عملياً:** المشرف يفتح كشف محفظته، ينسخ
 * المرجع المكتوب في ملاحظة الحوالة، ويلصقه هنا — فيعرف فوراً أيّ نشاط
 * وأيّ مبلغ. وبلا هذا يبقى يقلّب الطابور بالعين.
 *
 * والمقارنة تُطبَّع (حالة الأحرف، والشرطات، وبادئة `SS`) لأن التاجر يكتب
 * المرجع بيده في تطبيق محفظته: `ss-ab12cd34` و`SS AB12CD34` و`ab12cd34`
 * كلها يجب أن تجد الطلب نفسه.
 */
export const lookupByReference = async (rawReference: unknown) => {
  const normalized = normalizeReference(rawReference);
  if (!normalized) {
    return { found: false as const, reason: 'المرجع فارغ' };
  }

  const pending = await prisma.upgradeRequest.findMany({
    where: { paymentReference: { not: null } },
    orderBy: { requestedAt: 'desc' },
    take: 500
  });

  const match = pending.find((r) => normalizeReference(r.paymentReference) === normalized);
  if (match) {
    const { businesses, users } = await resolveNames([match as any]);
    const businessId = match.restaurantId || match.storeId || null;
    const plan = await prisma.plan.findUnique({
      where: { id: match.requestedPlanId },
      select: { name: true }
    });

    return {
      found: true as const,
      kind: 'upgrade_request' as const,
      status: match.status,
      requestId: match.id,
      reference: match.paymentReference,
      business: (businessId && businesses.get(businessId)) || { type: null, id: null, name: null },
      contact: users.get(match.userId) || null,
      requestedPlanName: plan?.name ?? null,
      months: match.months ?? null,
      amountRequested: match.amountRequested ?? null,
      paidAmount: match.paidAmount ?? null,
      paymentClaimedAt: match.paymentClaimedAt ?? null,
      requestedAt: match.requestedAt
    };
  }

  // ربما مرجع اشتراك قديم أُنشئ قبل إصلاح التسجيل
  const subscriptions = await prisma.subscription.findMany({
    where: { paymentReference: { not: null } },
    orderBy: { createdAt: 'desc' },
    take: 500
  });
  const legacy = subscriptions.find((s) => normalizeReference(s.paymentReference) === normalized);

  if (legacy) {
    return {
      found: true as const,
      kind: 'subscription' as const,
      status: legacy.status,
      subscriptionId: legacy.id,
      reference: legacy.paymentReference,
      businessType: legacy.businessType,
      businessId: legacy.businessId,
      planName: legacy.planName,
      months: legacy.months,
      totalPaid: legacy.totalPaid,
      paymentMethod: legacy.paymentMethod,
      startDate: legacy.startDate,
      endDate: legacy.endDate
    };
  }

  return { found: false as const, reason: 'لا طلب ولا اشتراك بهذا المرجع' };
};

/**
 * خلاصة التحصيل في نافذة زمنية — للمشرف ليطابق ما في المحفظة بما في السجلّ.
 *
 * **ولماذا `withoutAmount` مهمّ:** كل اشتراكٍ سُجّل قبل هذا الإصلاح كان
 * `totalPaid = 0`. فمجموع `totalPaid` وحده يعطي صورة ناقصة تُوهم بأن الإيراد
 * أقلّ مما هو؛ وهذا العدّاد يقول للمشرف كم صفّاً لا يحمل مبلغاً ليراجعه يدوياً.
 */
export const getCollectionSummary = async (windowDays = 30): Promise<CollectionSummary> => {
  const days = Math.min(Math.max(1, Math.floor(windowDays)), 365);
  const since = daysAgo(days);

  const [grouped, pendingCount, claimedCount, pendingAmount, withAmount, withoutAmount] = await Promise.all([
    (prisma.subscription.groupBy as any)({
      by: ['paymentMethod'],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
      _sum: { totalPaid: true, months: true }
    }),
    prisma.upgradeRequest.count({ where: { status: 'pending' } }),
    prisma.upgradeRequest.count({ where: { status: 'pending', paymentClaimedAt: { not: null } } }),
    prisma.upgradeRequest.aggregate({
      where: { status: 'pending' },
      _sum: { amountRequested: true }
    }),
    prisma.subscription.count({ where: { createdAt: { gte: since }, totalPaid: { gt: 0 } } }),
    prisma.subscription.count({ where: { createdAt: { gte: since }, totalPaid: { lte: 0 } } })
  ]);

  const byMethod = (grouped as any[]).map((row) => ({
    method: String(row.paymentMethod || 'غير محدّدة'),
    count: Number(row?._count?._all ?? 0),
    totalPaid: Number(row?._sum?.totalPaid ?? 0)
  }));

  return {
    windowDays: days,
    collected: {
      count: byMethod.reduce((sum, m) => sum + m.count, 0),
      totalPaid: byMethod.reduce((sum, m) => sum + m.totalPaid, 0),
      totalMonths: (grouped as any[]).reduce((sum, row) => sum + Number(row?._sum?.months ?? 0), 0),
      byMethod: byMethod.sort((a, b) => b.totalPaid - a.totalPaid)
    },
    pending: {
      count: pendingCount,
      totalRequested: Number(pendingAmount?._sum?.amountRequested ?? 0),
      claimedCount
    },
    recorded: { withAmount, withoutAmount }
  };
};

/** آخر الاشتراكات المسجَّلة — لمطابقتها بالحوالات الواصلة */
export const listRecentCollections = async (windowDays = 30, limit = 100) => {
  const rows = await prisma.subscription.findMany({
    where: { createdAt: { gte: daysAgo(windowDays) } },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(1, limit), 500)
  });

  const { businesses } = await resolveNames(
    rows.map((r) => ({
      restaurantId: r.businessType === 'restaurant' ? r.businessId : null,
      storeId: r.businessType === 'store' ? r.businessId : null,
      userId: ''
    }))
  );

  return rows.map((r) => ({
    subscriptionId: r.id,
    reference: r.paymentReference ?? null,
    business: businesses.get(r.businessId) || { type: r.businessType, id: r.businessId, name: null },
    planName: r.planName,
    months: r.months,
    totalPaid: r.totalPaid,
    paymentMethod: r.paymentMethod,
    status: r.status,
    startDate: r.startDate,
    endDate: r.endDate,
    createdAt: r.createdAt
  }));
};

export default {
  normalizeReference,
  listPendingPayments,
  lookupByReference,
  getCollectionSummary,
  listRecentCollections
};
