// backend/src/services/wholesale.service.ts
//
// سعر الجملة: سعرٌ أقلّ للقطعة حين يطلب الزبون كميةً كبيرة من المنتج نفسه.
//
// **شريحةٌ واحدة بالكمية، بلا حسابات تجّار:** «١٢ قطعة فأكثر بـ٤٥٠٠ للقطعة».
// هذا ما يفعله تاجر الجملة في سوريا فعلاً — يسعّر بالكرتونة والدزينة، ولا
// يطلب من زبونه تسجيلاً قبل أن يرى السعر.
//
// **يُحسب على الخادم وحده.** الواجهة تعرض السعر، لكن ما يُحفظ في الطلب هو
// ما يحسبه `wholesaleRatio` هنا — وإلا غيّر زائرٌ الكمية في أدوات المطوّر
// وأبقى السعر المخفّض.

export interface WholesaleFields {
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
}

/** أقلّ كمية تُعدّ جملة — قطعتان. «قطعة واحدة بسعر الجملة» خصمٌ لا جملة */
const MIN_QTY = 2;
const MAX_QTY = 100000;

/**
 * يقرأ الحقلين من جسم الطلب.
 *
 * `undefined` = الطلب لم يمسّهما (تعديلٌ للسعر وحده لا يمحو الجملة).
 * فراغٌ أو `null` في أيٍّ منهما = إلغاء الجملة، فلا يبقى نصفُ إعداد.
 */
export const readWholesaleInput = (
  body: any
): { ok: true; data: WholesaleFields | undefined } | { ok: false; error: string } => {
  const rawPrice = body?.wholesalePrice;
  const rawQty = body?.wholesaleMinQty;
  if (rawPrice === undefined && rawQty === undefined) return { ok: true, data: undefined };

  const empty = (v: unknown) => v === null || v === undefined || v === '';
  if (empty(rawPrice) || empty(rawQty)) {
    return { ok: true, data: { wholesalePrice: null, wholesaleMinQty: null } };
  }

  const price = Number(rawPrice);
  const qty = Number(rawQty);
  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, error: 'سعر الجملة يجب أن يكون رقماً أكبر من صفر' };
  }
  if (!Number.isInteger(qty) || qty < MIN_QTY || qty > MAX_QTY) {
    return { ok: false, error: `أقلّ كمية للجملة يجب أن تكون عدداً صحيحاً من ${MIN_QTY} فأكثر` };
  }
  // بعملة السعر الذي يكتبه التاجر: الدولار إن سعّر به المنتج، وإلا الليرة
  const regular = Number(body?.priceUsd) > 0 ? Number(body.priceUsd) : Number(body?.price);
  if (Number.isFinite(regular) && regular > 0 && price >= regular) {
    return { ok: false, error: 'سعر الجملة يجب أن يكون أقلّ من السعر العادي' };
  }
  return { ok: true, data: { wholesalePrice: Math.round(price * 100) / 100, wholesaleMinQty: qty } };
};

/**
 * سعر الجملة مكتوبٌ بعملة السعر الأساسي للمنتج — الدولار إن كان له
 * `priceUsd`، وإلا الليرة.
 *
 * نسبة سعر الجملة إلى السعر العادي لهذا السطر — ١ إن لم تنطبق.
 *
 * **نسبةٌ لا سعر:** المنتج قد يُسعَّر بالدولار ويُعرض بالليرة، ومحرّك
 * التسعير (`createOrderPricer`) هو من يحسم السعر الفعلي للسطر. فنطبّق النسبة
 * على ما أخرجه، بالعملتين، بدل أن نستبدله برقمٍ قد يكون بعملةٍ أخرى.
 *
 * سعر جملةٍ صار أعلى من العادي (خفّض التاجر سعره بعد ضبط الجملة) يُهمَل:
 * الجملة لا ترفع السعر على من اشترى أكثر.
 */
export const wholesaleRatio = (
  product: { price?: unknown; priceUsd?: unknown; wholesalePrice?: unknown; wholesaleMinQty?: unknown },
  quantity: number
): number => {
  // سعر الجملة مكتوبٌ بعملة المنتج: منتجٌ مسعَّر بالدولار جملتُه بالدولار
  const regular = Number(product.priceUsd) > 0 ? Number(product.priceUsd) : Number(product.price);
  const wholesale = Number(product.wholesalePrice);
  const minQty = Number(product.wholesaleMinQty);
  if (!Number.isFinite(regular) || regular <= 0) return 1;
  if (!Number.isFinite(wholesale) || wholesale <= 0 || wholesale >= regular) return 1;
  if (!Number.isInteger(minQty) || minQty < MIN_QTY || quantity < minQty) return 1;
  return wholesale / regular;
};
