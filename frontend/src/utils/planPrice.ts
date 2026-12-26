// frontend/src/utils/planPrice.ts
//
// سعر الخطة كما يراه التاجر.
//
// `plan.price` بالدولار **وحدةَ حساب** (`backend/src/services/planPricing.service.ts`)،
// والخادم يرفق `pricing.amountSyp` محسوباً بسعر الصرف الموحّد. كانت صفحات
// الخطط تعرض الرقم الدولاريّ ملصقاً به «ر.س» — عملةٌ خاطئة ورقمٌ خاطئ معاً.

import { formatPrice } from './currency';

interface PricedPlan {
  price: number;
  pricing?: { amountUsd?: number; amountSyp?: number | null } | null;
}

/**
 * نصّ السعر بالليرة لمبلغٍ دولاريّ من هذه الخطة (سعر شهرٍ أو مجموع أشهر).
 * بلا سعر صرفٍ مضبوط يُعرض بالدولار صراحةً بدل رقمٍ مخترَع.
 *
 * لا تقريب إلى خطوةٍ هنا: سعر الشهر وصل مقرّباً من الخادم، وهو يحسب المجموع
 * بضربه في عدد الأشهر. تقريبٌ ثانٍ يعرض مبلغاً غير الذي يُسجَّل على التاجر.
 */
export const planPriceText = (plan: PricedPlan, usd: number = plan.price): string => {
  if (!usd || usd <= 0) return 'مجاناً';
  const p = plan.pricing;
  if (p?.amountSyp && p.amountUsd) return formatPrice(Math.round((usd * p.amountSyp) / p.amountUsd));
  return `$${Math.round(usd * 100) / 100}`;
};

/**
 * الإجمالي المطلوب بعد حسم المدّة — نفس حساب `quotePlanForMonths` في الخادم،
 * فما يراه التاجر قبل الإرسال هو ما يُسجَّل في طلبه.
 */
export const planDueText = (plan: PricedPlan, months: number, discountPct: number): string => {
  const syp = plan.pricing?.amountSyp;
  if (syp) {
    const gross = syp * months;
    return formatPrice(gross - Math.round((gross * discountPct) / 100));
  }
  return planPriceText(plan, plan.price * months * (1 - discountPct / 100));
};
