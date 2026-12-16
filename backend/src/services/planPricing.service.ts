// backend/src/services/planPricing.service.ts
//
// تسعير الاشتراكات.
//
// **`Plan.price` بالدولار وحدة حساب، لا سعراً يُحصَّل بالدولار.**
//
// السبب: الليرة تنزلق، والاشتراك التزام شهري متكرر. لو خزّنّا السعر بالليرة
// لتآكل الإيراد بين شهر وآخر بلا أن ينتبه أحد، ولاضطررت إلى تعديل كل خطة
// يدوياً مع كل تحرّك. تخزينه بالدولار يجعل القيمة ثابتة، والعرض بالليرة
// يجري عند القراءة بسعر الصرف الموحّد الذي يضبطه السوبر أدمن.
//
// التاجر يرى سعراً بالليرة ويدفع بالليرة. الدولار لا يظهر له إطلاقاً ما لم
// يختر عرض واجهته به.

import { getUsdRate } from './currency.service';

/** العملة التي تُقاس بها أسعار الخطط داخلياً */
export const PLAN_PRICE_CURRENCY = 'USD';

export interface PlanPriceView {
  /** القيمة المخزّنة — دولار */
  amountUsd: number;
  /** ما يُعرض للتاجر — ليرة سورية، أو null إن لم يُضبط سعر صرف */
  amountSyp: number | null;
  /** سعر الصرف المستخدم في هذا الحساب، للشفافية */
  usdRate: number | null;
  /** خطة مجانية — لا تحتاج سعر صرف لعرضها */
  isFree: boolean;
}

/**
 * خطوة التقريب حسب حجم المبلغ — من الأكبر إلى الأصغر.
 *
 * كل حدٍّ مضاعفٌ لخطوته وللخطوة التي تحته، فلا ينعكس ترتيب الأسعار عند
 * الانتقال بين شريحتين، ولا يتجاوز فرق التقريب ٢٫٥٪ من ألف ليرة فما فوق.
 */
const SYP_ROUNDING_STEPS: ReadonlyArray<{ from: number; step: number }> = [
  { from: 100_000, step: 5_000 },
  { from: 10_000, step: 500 },
  { from: 1_000, step: 50 },
  { from: 100, step: 10 },
  { from: 0, step: 1 }
];

/**
 * تقريب سعر الاشتراك إلى رقم يقوله التاجر بلا تردّد.
 *
 * «١٬٤٤٣ ل.س» رقم يوحي بآلة حاسبة لا بسعر. والخطوة تتبع حجم المبلغ لا
 * قيمةً ثابتة: خطوة الألف كانت تناسب الليرة القديمة، وبعد حذف الصفرين
 * صارت تمحو إضافة الدولارين (٣٢٠ ل.س) إلى صفر.
 *
 * **سعرٌ مدفوع لا يصير صفراً أبداً** مهما صغر المبلغ أو سعر الصرف.
 */
export const roundSypPrice = (amount: number): number => {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const { step } = SYP_ROUNDING_STEPS.find((tier) => amount >= tier.from)!;
  return Math.max(step, Math.round(amount / step) * step);
};

/** يحوّل سعر خطة واحدة إلى ما يُعرض للتاجر. */
export const buildPlanPrice = (priceUsd: number, usdRate: number | null): PlanPriceView => {
  const amountUsd = Number.isFinite(priceUsd) ? priceUsd : 0;

  if (amountUsd <= 0) {
    return { amountUsd: 0, amountSyp: 0, usdRate, isFree: true };
  }

  return {
    amountUsd,
    // بلا سعر صرف لا نخترع رقماً بالليرة — الواجهة تعرض «تواصل معنا» بدله
    amountSyp: usdRate ? roundSypPrice(amountUsd * usdRate) : null,
    usdRate,
    isFree: false
  };
};

/** يُلحق عرض السعر بقائمة خطط قادمة من قاعدة البيانات. */
export const withDisplayPrices = async <T extends { price: number }>(
  plans: T[]
): Promise<Array<T & { pricing: PlanPriceView }>> => {
  const usdRate = await getUsdRate();
  return plans.map((plan) => ({ ...plan, pricing: buildPlanPrice(plan.price, usdRate) }));
};

// ==================== الاشتراك المدفوع مقدّماً ====================
//
// **لماذا هنا لا في المتحكّم:** الحسم على المدّة يُحسب في موضعين — حين يطلب
// التاجر (فتُعرض عليه الأرقام)، وحين يوافق المشرف (فيُسجَّل ما قُبض فعلاً).
// وحسابان في موضعين يفترقان بصمت، فيدفع التاجر مبلغاً ويُسجَّل آخر.

/**
 * نسبة الحسم حسب المدّة المدفوعة مقدّماً.
 *
 * المدّة الطويلة تفيد الطرفين: التاجر يدفع أقلّ، والمنصّة تحصّل نقداً مرّةً
 * واحدة بدل شهرية — وهو الفرق بين نموذج يعمل ونموذج يتعطّل على التحصيل
 * اليدوي في سوقٍ نقدي. وهذه هي النسب التي تعرضها الواجهة للتاجر.
 */
export const MULTI_MONTH_DISCOUNTS: ReadonlyArray<{ months: number; percent: number }> = [
  { months: 12, percent: 15 },
  { months: 6, percent: 10 },
  { months: 3, percent: 5 }
];

export const multiMonthDiscountPct = (months: number): number => {
  const safe = Math.floor(Number(months) || 0);
  const match = MULTI_MONTH_DISCOUNTS.find((tier) => safe >= tier.months);
  return match ? match.percent : 0;
};

export interface PlanQuote {
  months: number;
  discountPct: number;
  /** سعر الشهر بالليرة */
  unitSyp: number | null;
  /** المجموع قبل الحسم */
  grossSyp: number | null;
  discountSyp: number | null;
  /** المطلوب تحويله */
  dueSyp: number | null;
  /** بلا سعر صرف مضبوط لا نخترع رقماً — يُعرض «تواصل معنا» */
  needsExchangeRate: boolean;
}

/**
 * يقدّر ما على التاجر دفعه لمدّة معيّنة.
 *
 * الأسعار بالدولار (راجع أعلى الملف) والدفع بالليرة، فبلا سعر صرف مضبوط
 * لا يُخترع رقم — ويُعلَن `needsExchangeRate` لتقول الواجهة السبب.
 */
export const quotePlanForMonths = (
  priceUsd: number,
  months: number,
  usdRate: number | null
): PlanQuote => {
  const safeMonths = Math.max(1, Math.min(Math.floor(Number(months) || 1), 36));
  const discountPct = multiMonthDiscountPct(safeMonths);

  if (!usdRate || !Number.isFinite(usdRate) || usdRate <= 0) {
    return {
      months: safeMonths,
      discountPct,
      unitSyp: null,
      grossSyp: null,
      discountSyp: null,
      dueSyp: null,
      needsExchangeRate: true
    };
  }

  const unitSyp = roundSypPrice((Number(priceUsd) || 0) * usdRate);
  const grossSyp = unitSyp * safeMonths;
  const discountSyp = Math.round((grossSyp * discountPct) / 100);
  const dueSyp = Math.max(0, grossSyp - discountSyp);

  return { months: safeMonths, discountPct, unitSyp, grossSyp, discountSyp, dueSyp, needsExchangeRate: false };
};

/**
 * مرجع تحويل فريد يُعرض على التاجر ليكتبه في ملاحظة الحوالة.
 *
 * **هذا ما يجعل المطابقة ممكنة.** عشرات التحويلات تصل إلى محفظةٍ واحدة
 * بلا كود، فلا يُعرف أيّها لأيّ تاجر — وهو ما يجعل التحصيل اليدوي يفشل لا
 * لأنه يدوي بل لأنه غير قابل للمطابقة. المرجع مشتقّ من معرّف الطلب نفسه،
 * فهو ثابت لا يتغيّر بإعادة القراءة، وفريد بلا عدّاد ولا جدول إضافي.
 */
export const paymentReferenceFor = (requestId: string): string =>
  `SS-${String(requestId).replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`;

export default {
  PLAN_PRICE_CURRENCY,
  roundSypPrice,
  buildPlanPrice,
  withDisplayPrices,
  MULTI_MONTH_DISCOUNTS,
  multiMonthDiscountPct,
  quotePlanForMonths,
  paymentReferenceFor
};
