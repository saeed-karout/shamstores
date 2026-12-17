// backend/src/services/launchOffer.service.ts
//
// «باقة الانطلاق»: شهرٌ مجاني بكل ميزات خطة الأعمال، مرّةً واحدة لكل نشاط.
//
// هي خطةٌ عادية في جدول الخطط (`trial-coupon`، سعرها صفر) يطلبها التاجر
// ويوافق المشرف، ثم تنتهي كأيّ اشتراك فيعود النشاط إلى المجانية. ما يميّزها
// قاعدتان تُفرضان هنا لا في الواجهة:
//   - المدّة شهرٌ واحد مهما أرسل الطلب — كان التاجر يختار حتى سنة مجاناً؛
//   - لا تُطلب مرّتين لنفس النشاط، ولا لنشاطٍ على خطة مدفوعة.

export const LAUNCH_PLAN_SLUG = 'trial-coupon';
export const LAUNCH_MONTHS = 1;

export const isLaunchPlan = (plan?: { slug?: string | null; name?: string | null } | null): boolean =>
  !!plan && (plan.slug === LAUNCH_PLAN_SLUG || plan.name === 'Trial Coupon');

export default { LAUNCH_PLAN_SLUG, LAUNCH_MONTHS, isLaunchPlan };
