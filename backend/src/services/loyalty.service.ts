// backend/src/services/loyalty.service.ts
//
// بطاقة الأختام: «كل N طلبات مكتملة، خصمٌ على التالي».
//
// **لا جدول نقاط.** الأختام تُعدّ من الطلبات نفسها: كل طلبٍ مكتمل (مُسلَّم أو
// مُقدَّم) برقم الزبون ختم، وكل طلبٍ استُبدلت فيه المكافأة يستهلك N منها.
// ولذلك:
//   - الطلب الملغى أو المُرتجَع لا يُحتسب، بلا خطّافٍ في كل مسارٍ يلغي.
//   - طلب المكافأة إن أُلغي يُرجِع أختامه تلقائياً — لم يعد يُعدّ «مستهلِكاً».
//   - لا حاجة لربط كل موضعٍ يجعل الطلب «مُسلَّماً» (وهي ستة في الشيفرة).
//
// **الهوية رقم الهاتف** — هو ما يكتبه الزبون في كل طلب، مسجّلاً أو ضيفاً.
// انتحال رقم غيره يعطي مكافأةً على طلبٍ لن يُكتمل إلا بتسليمٍ حقيقي، فالخطر
// خصمٌ واحد لا أكثر.

import prisma from './prisma';
import { normalizePhone } from '../controllers/customerCsvController';

export type BusinessType = 'store' | 'restaurant';

export interface LoyaltySettings {
  enabled: boolean;
  /** عدد الطلبات المكتملة لكسب مكافأة */
  ordersRequired: number;
  rewardType: 'percent' | 'fixed';
  /** نسبة (١–١٠٠) أو مبلغ بعملة النشاط */
  rewardValue: number;
  /** أقلّ قيمة طلبٍ تُحتسب ختماً — صفر = كل طلب */
  minOrder: number;
}

export const DEFAULT_LOYALTY: LoyaltySettings = {
  enabled: false,
  ordersRequired: 10,
  rewardType: 'percent',
  rewardValue: 10,
  minOrder: 0
};

const COMPLETED = ['delivered', 'served'] as const;

export const readLoyaltySettings = (raw: unknown): LoyaltySettings => {
  let value: any = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      value = null;
    }
  }
  if (!value || typeof value !== 'object') return { ...DEFAULT_LOYALTY };
  const num = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  return {
    enabled: value.enabled === true,
    ordersRequired: Math.round(num(value.ordersRequired, DEFAULT_LOYALTY.ordersRequired)),
    rewardType: value.rewardType === 'fixed' ? 'fixed' : 'percent',
    rewardValue: num(value.rewardValue, DEFAULT_LOYALTY.rewardValue),
    minOrder: Math.max(0, num(value.minOrder, 0))
  };
};

/** يتحقّق من إعدادٍ مُرسَل من التاجر — يُرجع الخطأ بالعربية أو الإعداد النظيف */
export const sanitizeLoyaltySettings = (
  input: any
): { ok: true; data: LoyaltySettings } | { ok: false; error: string } => {
  const s = readLoyaltySettings(input);
  if (!Number.isInteger(s.ordersRequired) || s.ordersRequired < 2 || s.ordersRequired > 50) {
    return { ok: false, error: 'عدد الطلبات المطلوبة للمكافأة بين 2 و50' };
  }
  if (s.rewardType === 'percent' && (s.rewardValue < 1 || s.rewardValue > 100)) {
    return { ok: false, error: 'نسبة الخصم بين 1 و100' };
  }
  if (s.rewardType === 'fixed' && !(s.rewardValue > 0)) {
    return { ok: false, error: 'مبلغ المكافأة يجب أن يكون أكبر من صفر' };
  }
  return { ok: true, data: { ...s, rewardValue: Math.round(s.rewardValue * 100) / 100 } };
};

/** ما يراه الزائر من البرنامج — بلا شيءٍ عن زبونٍ بعينه */
export const publicLoyalty = (raw: unknown) => {
  const s = readLoyaltySettings(raw);
  if (!s.enabled) return null;
  return { ordersRequired: s.ordersRequired, rewardType: s.rewardType, rewardValue: s.rewardValue, minOrder: s.minOrder };
};

/**
 * أشكال الرقم الواحد كما قد تكون حُفظت في الطلبات القديمة.
 * الطلبات تحفظ ما كتبه الزبون؛ فـ`0982…` و`+963982…` زبونٌ واحد.
 */
export const phoneVariants = (raw: string): string[] => {
  const local = normalizePhone(String(raw || ''));
  if (!local) return [];
  const intl = local.slice(1);
  return Array.from(new Set([local, `963${intl}`, `+963${intl}`, `00963${intl}`, String(raw).trim()]));
};

const businessWhere = (type: BusinessType, id: string) => (type === 'store' ? { storeId: id } : { restaurantId: id });

export interface LoyaltyStatus {
  /** الأختام المتاحة الآن (بعد خصم ما استُهلك) */
  stamps: number;
  ordersRequired: number;
  rewardReady: boolean;
}

/** أختام هذا الرقم لدى هذا النشاط — محسوبةٌ من الطلبات */
export const loyaltyStatus = async (
  type: BusinessType,
  businessId: string,
  phone: string,
  settings: LoyaltySettings
): Promise<LoyaltyStatus | null> => {
  const variants = phoneVariants(phone);
  if (!settings.enabled || variants.length === 0) return null;
  const base = { ...businessWhere(type, businessId), customerPhone: { in: variants } };

  const [earned, redeemed] = await Promise.all([
    prisma.order.count({
      where: {
        ...base,
        status: { in: [...COMPLETED] as any },
        returnedAt: null,
        // طلب المكافأة نفسه لا يُختم — وإلا كسب الزبون ختماً من خصمه
        OR: [{ loyaltyDiscount: null }, { loyaltyDiscount: 0 }],
        ...(settings.minOrder > 0 ? { subtotal: { gte: settings.minOrder } } : {})
      }
    }),
    prisma.order.count({
      where: { ...base, loyaltyDiscount: { gt: 0 }, status: { not: 'cancelled' as any } }
    })
  ]);

  const stamps = Math.max(0, earned - redeemed * settings.ordersRequired);
  return { stamps, ordersRequired: settings.ordersRequired, rewardReady: stamps >= settings.ordersRequired };
};

/** قيمة المكافأة على مبلغٍ بعد الكوبون — لا تتجاوزه */
export const rewardAmount = (settings: LoyaltySettings, amount: number): number => {
  if (!(amount > 0)) return 0;
  const raw = settings.rewardType === 'percent' ? (amount * settings.rewardValue) / 100 : settings.rewardValue;
  return Math.round(Math.min(Math.max(raw, 0), amount) * 100) / 100;
};

export const loadLoyaltySettings = async (type: BusinessType, id: string): Promise<LoyaltySettings> => {
  const row =
    type === 'store'
      ? await prisma.store.findUnique({ where: { id }, select: { loyaltySettings: true } })
      : await prisma.restaurant.findUnique({ where: { id }, select: { loyaltySettings: true } });
  return readLoyaltySettings(row?.loyaltySettings);
};

/**
 * أبرز الزبائن في البرنامج — للوحة التاجر.
 * تجميعٌ على الطلبات المكتملة؛ ثمّ تُحسب الأختام لكلٍّ بالقاعدة نفسها.
 */
export const topLoyaltyCustomers = async (type: BusinessType, businessId: string, settings: LoyaltySettings) => {
  const groups = await prisma.order.groupBy({
    by: ['customerPhone'],
    where: {
      ...businessWhere(type, businessId),
      customerPhone: { not: null },
      status: { in: [...COMPLETED] as any },
      returnedAt: null
    },
    _count: { _all: true },
    _max: { createdAt: true },
    orderBy: { _count: { customerPhone: 'desc' } },
    take: 30
  });

  // الأرقام بأشكالها المختلفة زبونٌ واحد — تُدمج قبل الحساب
  const seen = new Set<string>();
  const result: Array<{ phone: string; completedOrders: number; stamps: number; rewardReady: boolean; lastOrderAt: Date | null }> = [];
  for (const g of groups) {
    const local = normalizePhone(String(g.customerPhone || ''));
    if (!local || seen.has(local)) continue;
    seen.add(local);
    const status = await loyaltyStatus(type, businessId, local, settings);
    result.push({
      phone: local,
      completedOrders: g._count._all,
      stamps: status?.stamps ?? 0,
      rewardReady: status?.rewardReady ?? false,
      lastOrderAt: g._max.createdAt ?? null
    });
  }
  return result;
};
