// backend/src/services/orderPlacement.service.ts
//
// كتابة الطلب الإلكتروني في قاعدة البيانات — كلّها أو لا شيء.
//
// ## لماذا هذا الملف
//
// كان `createOrder` يقرأ المخزون، ثم ينشئ الطلب، ثم يخصم المخزون بلا شرط،
// كلٌّ في استعلامٍ مستقل. فطلبان متزامنان على آخر قطعة يمرّان معاً بفحص
// القراءة، ويُخصم المخزون مرتين فيصير سالباً، ويستلم التاجر طلبين لقطعة
// واحدة. وإن سقط استعلامٌ في المنتصف بقي طلبٌ بلا أصناف أو أصنافٌ بلا خصم.
//
// هنا يحدث كل شيء داخل transaction واحد، والخصم **مشروط** بأن يكفي الرصيد
// (`stock >= الكمية`). فإن لم يكفِ في لحظة الكتابة نفسها رُمي
// `OrderStockConflictError` وتراجع كل ما كُتب قبله. وفحص القراءة في
// المتحكّم يبقى لرسالةٍ مبكّرة واضحة، لكنه لم يعد الحارس.
//
// وحدّ استخدام الكوبون كذلك: الزيادة مشروطة بألّا يتجاوز الحدّ.
//
// ## مفتاح منع التكرار
//
// زبونٌ يضغط «اطلب» والشبكة ضعيفة فلا يصله الردّ، فيضغط ثانية — طلبان. مع
// `idempotencyKey` يُسجَّل المفتاح في جدول `pos_sale_keys` (المفتاح فيه
// أساسي وفريد) داخل الـ transaction نفسه، فالمحاولة الثانية تصطدم به
// وتعيد الطلب الأول بدل إنشاء غيره. وتُسبق مفاتيح الويب بـ`w_` حتى لا
// تلتقي بمفاتيح الكاشير.

import prisma from './prisma';

/** رمز مفتاح منع التكرار المقبول من الواجهة — كمفاتيح الكاشير */
export const WEB_IDEMPOTENCY_RE = /^[A-Za-z0-9_-]{8,60}$/;

export const webIdempotencyKey = (raw: unknown): string | null => {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return WEB_IDEMPOTENCY_RE.test(value) ? `w_${value}` : null;
};

/**
 * مصدر الطلب الإلكتروني — لا يُقبل حرّاً: `pos` من زبونٍ يُخرج طلبه من حصّة
 * الطلبات الشهرية (orderQuota.service يستثني الكاشير). المقبول: `souq` حين وصل الزبون من السوق (تقرؤه لوحة التاجر
 * وإحصاء السوق)، و`mobile` لتطبيق، وإلا نوع النشاط.
 */
export const resolveWebOrderSource = (raw: unknown, businessType: 'store' | 'restaurant'): string =>
  raw === 'souq' || raw === 'mobile' ? raw : businessType;

export interface PlacementLine {
  menuItemId: string | null;
  productId: string | null;
  quantity: number;
  price: number;
  cost: number | null;
  priceUsd: number | null;
  size: string | null;
  addons: any;
  selectedOptions: any;
  notes: string | null;
  /** للرسالة فقط — لا يُكتب */
  name?: string;
}

export interface PlacementCoupon {
  id: string;
  /** صفر أو null = بلا حدّ، كما في فحص المتحكّم */
  usageLimit: number | null;
}

export class OrderStockConflictError extends Error {
  constructor(public readonly itemName: string | null) {
    super(itemName ? `نفدت الكمية المطلوبة من ${itemName}` : 'نفدت الكمية المطلوبة من أحد الأصناف');
    this.name = 'OrderStockConflictError';
  }
}

export class CouponExhaustedError extends Error {
  constructor() {
    super('تم استنفاذ عدد استخدامات الكوبون');
    this.name = 'CouponExhaustedError';
  }
}

/**
 * يجمع كميات الصنف الواحد: منتجٌ بمقاسين في سطرين يُخصم مرةً بمجموعهما،
 * وإلا مرّ كل سطرٍ وحده بشرط الرصيد وتجاوزا معاً ما في المخزن.
 */
export const totalsBy = (lines: PlacementLine[], key: 'productId' | 'menuItemId') => {
  const totals = new Map<string, { quantity: number; name: string | null }>();
  for (const line of lines) {
    const id = line[key];
    if (!id) continue;
    const prev = totals.get(id);
    totals.set(id, { quantity: (prev?.quantity || 0) + line.quantity, name: prev?.name ?? line.name ?? null });
  }
  return totals;
};

const isUniqueViolation = (error: any) => error?.code === 'P2002';

const sortedTotals = (lines: PlacementLine[], key: 'productId' | 'menuItemId') =>
  [...totalsBy(lines, key)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

/**
 * قفلٌ ميّت أو تعارض كتابة (`P2034`) تحت ضغطٍ شديد: يُعاد الـ transaction
 * مرّةً واحدة. لا أكثر — قاعدة الإنتاج تقبل عشرة اتصالات فقط، وتكرار
 * المحاولات يزيد الاختناق بدل أن يحلّه.
 */
export const withDeadlockRetry = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (error: any) {
    if (error?.code !== 'P2034') throw error;
    return run();
  }
};

/**
 * الطلب الذي سُجّل سابقاً بالمفتاح نفسه، إن كان لهذا النشاط.
 * مفتاحٌ يخصّ نشاطاً آخر يُعامل كأنه غير موجود لا كتصادم: لا نكشف وجوده.
 */
export const findOrderByIdempotencyKey = async (
  key: string,
  business: { storeId?: string | null; restaurantId?: string | null },
  db: any = prisma
) => {
  const row = await db.posSaleKey.findUnique({ where: { key }, select: { orderId: true } });
  if (!row) return null;
  const order = await db.order.findUnique({ where: { id: row.orderId } });
  if (!order) return null;
  const sameBusiness = business.storeId
    ? order.storeId === business.storeId
    : order.restaurantId === business.restaurantId;
  return sameBusiness ? order : null;
};

export interface PlaceOrderInput {
  orderData: any;
  lines: PlacementLine[];
  coupon?: PlacementCoupon | null;
  idempotencyKey?: string | null;
}

export interface PlaceOrderResult {
  order: any;
  /** true = المفتاح سبق استعماله، والطلب المعاد هو الأول لا جديد */
  replayed: boolean;
}

export const placeOrder = async (input: PlaceOrderInput, db: any = prisma): Promise<PlaceOrderResult> => {
  const { orderData, lines, coupon, idempotencyKey } = input;

  try {
    const order = await withDeadlockRetry(() => db.$transaction(async (tx: any) => {
      // ⚠️ الخصم **قبل** إنشاء الطلب وأصنافه، لا بعدهما. إدراج سطرٍ في
      // `OrderItem` يأخذ قفلاً مشتركاً على صفّ المنتج (المفتاح الأجنبي)،
      // فطلبان متزامنان يمسك كلٌّ منهما القفل المشترك ثم يطلب الحصري للخصم
      // — قفلٌ ميّت، ويسقط الاثنان بخطأ 500 بدل أن يُقبل أحدهما. والقسيمة
      // كذلك مع `Order.couponCode`. بالخصم أوّلاً ينتظر الثاني الأول، ثم
      // يجد الرصيد صفراً فيُرفض برسالةٍ واضحة.
      //
      // والمعرّفات مرتّبة: طلبٌ فيه (أ، ب) وآخر فيه (ب، أ) يقفلان بالترتيب نفسه.
      for (const [id, { quantity, name }] of sortedTotals(lines, 'productId')) {
        const updated = await tx.product.updateMany({
          where: { id, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } }
        });
        if (updated.count === 0) throw new OrderStockConflictError(name);
      }

      // أصناف المطاعم: غير المتتبَّع (`trackStock = false`) لا يُخصم ولا يُرفض
      for (const [id, { quantity, name }] of sortedTotals(lines, 'menuItemId')) {
        const updated = await tx.menuItem.updateMany({
          where: { id, trackStock: true, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } }
        });
        if (updated.count === 0) {
          const tracked = await tx.menuItem.findFirst({ where: { id, trackStock: true }, select: { id: true } });
          if (tracked) throw new OrderStockConflictError(name);
        }
      }

      if (coupon) {
        const limited = !!coupon.usageLimit && coupon.usageLimit > 0;
        const updated = await tx.coupon.updateMany({
          where: limited ? { id: coupon.id, usageCount: { lt: coupon.usageLimit } } : { id: coupon.id },
          data: { usageCount: { increment: 1 } }
        });
        if (updated.count === 0) throw new CouponExhaustedError();
      }

      const created = await tx.order.create({ data: orderData });

      if (idempotencyKey) {
        // المفتاح المستعمل يُسقط الـ transaction كلّه، فيتراجع الخصم أعلاه
        await tx.posSaleKey.create({ data: { key: idempotencyKey, orderId: created.id } });
      }

      await tx.orderItem.createMany({
        data: lines.map(({ name: _name, ...line }) => ({ ...line, orderId: created.id }))
      });

      return created;
    }));
    return { order, replayed: false };
  } catch (error) {
    // تصادم المفتاح: محاولةٌ سابقة سُجّلت — نعيدها
    if (idempotencyKey && isUniqueViolation(error)) {
      const prior = await findOrderByIdempotencyKey(
        idempotencyKey,
        { storeId: orderData.storeId, restaurantId: orderData.restaurantId },
        db
      );
      if (prior) return { order: prior, replayed: true };
    }
    throw error;
  }
};

export default { placeOrder, findOrderByIdempotencyKey, webIdempotencyKey, totalsBy };
