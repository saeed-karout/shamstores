// frontend/src/utils/launchOffer.ts
//
// «باقة الانطلاق»: شهرٌ مجاني بكل ميزات خطة الأعمال، مرّةً لكل نشاط.
// خطةٌ في جدول الخطط سعرها صفر؛ تُعرض عرضاً مستقلاً لا عموداً بين الخطط
// المدفوعة — والخادم (`launchOffer.service.ts`) يفرض المدّة والمرّة الواحدة.

export const LAUNCH_PLAN_SLUG = 'trial-coupon';
export const LAUNCH_MONTHS = 1;

export const isLaunchPlan = (plan?: { slug?: string | null; name?: string | null } | null): boolean =>
  !!plan && (plan.slug === LAUNCH_PLAN_SLUG || plan.name === 'Trial Coupon');

/** ما تفتحه الباقة، من أعلام الخطة نفسها — فلا يَعِد النصّ بما لا تشمله */
export const launchPerks = (plan: Record<string, any>): string[] => {
  const codes: string[] = Array.isArray(plan.features) ? plan.features : [];
  const perks: Array<[boolean, string]> = [
    [plan.maxProducts >= 999999 || plan.maxMenuItems >= 999999, 'منتجات وأصناف بلا حدود'],
    [!!plan.maxOrders, `${Number(plan.maxOrders).toLocaleString('en-US')} طلب في الشهر`],
    [codes.includes('pos'), 'كاشير لمحلّك من المخزون نفسه'],
    [!!plan.hasCustomDomain, 'نطاقك الخاص بدل الرابط الفرعي'],
    [codes.includes('pwa'), 'تطبيق باسم متجرك على هاتف الزبون'],
    [!!plan.hasCoupons && !!plan.hasPromotions, 'كوبونات وعروض وأقسام تسويقية'],
    [codes.includes('affiliate'), 'مسوّقون بالعمولة'],
    [!!plan.hasAnalytics, 'تحليلات الزيارات والمبيعات'],
    [!!plan.hasMultiLanguage, 'واجهة بالعربية والإنجليزية'],
    [!!plan.hasBrandingRemoval, 'بلا شعار المنصّة على متجرك']
  ];
  return perks.filter(([on]) => on).map(([, t]) => t);
};
