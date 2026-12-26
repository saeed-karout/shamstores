// frontend/src/utils/coupons.ts
//
// شكل الكوبون كما يعيده الخادم، ونموذجُ تحريره، وحالتُه — لصفحتَي المتجر والمطعم.
//
// كانت كلّ صفحة تقرأ `usedCount` و`minOrder` والخادم يعيد `usageCount`
// و`minOrderAmount`، وتفترض أن لكل كوبون تاريخَ انتهاءٍ وحدَّ استخدام —
// وكلاهما اختياريّ: `null` يعني «بلا انتهاء» و«بلا حدّ».

import { format } from 'date-fns';

export interface CouponRecord {
  id: string;
  code: string;
  description?: string | null;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderAmount?: number | null;
  usageLimit?: number | null;
  usageCount: number;
  startDate: string;
  endDate?: string | null;
  isActive: boolean;
  isStoreOnly?: boolean;
  isRestaurantOnly?: boolean;
}

export type CouponStatus = 'active' | 'upcoming' | 'expired' | 'exhausted' | 'disabled';

/** الترتيب نفسه الذي يرفض به الخادم الكوبون عند الطلب */
export const couponStatus = (c: CouponRecord, now = new Date()): CouponStatus => {
  if (c.isActive === false) return 'disabled';
  if (now < new Date(c.startDate)) return 'upcoming';
  if (c.endDate && now > new Date(c.endDate)) return 'expired';
  if (c.usageLimit && c.usageCount >= c.usageLimit) return 'exhausted';
  return 'active';
};

export const COUPON_STATUS_LABELS: Record<CouponStatus, string> = {
  active: 'نشط',
  upcoming: 'قادم',
  expired: 'منتهي',
  exhausted: 'مستنفذ',
  disabled: 'متوقف'
};

export const couponDate = (value: string) => format(new Date(value), 'dd/MM/yyyy');

const toDateInput = (value?: string | null) => (value ? format(new Date(value), 'yyyy-MM-dd') : '');
const toNumberInput = (value?: number | null) => (value ? String(value) : '');

export const couponToForm = (c: CouponRecord) => ({
  code: c.code,
  description: c.description || '',
  discountType: c.discountType,
  discountValue: String(c.discountValue),
  minOrder: toNumberInput(c.minOrderAmount),
  usageLimit: toNumberInput(c.usageLimit),
  startDate: toDateInput(c.startDate),
  endDate: toDateInput(c.endDate)
});

export interface CouponFormValues {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: string;
  minOrder: string;
  usageLimit: string;
  startDate: string;
  endDate: string;
}

/**
 * ما يُرسل للحفظ.
 *
 * - حدّ الاستخدام الفارغ `null` (بلا حدّ) — كان يُرسل 1 فيموت الكوبون بعد أوّل طلب.
 * - يوم الانتهاء محسوبٌ كلّه: نهايته بتوقيت التاجر لا بدايته.
 * - تاريخ البدء الفارغ لا يُرسل: «الآن» عند الإنشاء، وبلا تغيير عند التعديل.
 */
export const couponPayload = (f: CouponFormValues) => ({
  code: f.code.trim(),
  discountType: f.discountType,
  discountValue: parseFloat(f.discountValue),
  minOrderAmount: parseFloat(f.minOrder) || 0,
  usageLimit: parseInt(f.usageLimit, 10) || null,
  startDate: f.startDate ? new Date(`${f.startDate}T00:00:00`).toISOString() : undefined,
  endDate: f.endDate ? new Date(`${f.endDate}T23:59:59`).toISOString() : null
});
