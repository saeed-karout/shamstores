// backend/src/utils/dataCache.ts
//
// ذاكرة لما تطلبه الزواحف باستمرار ونادراً ما يتغيّر: بيانات محرّكات البحث
// وخريطة الموقع ودليل السوق والباقات ووضع الصيانة.
//
// القاعدة تحاسب على وقت يقظتها، والزواحف وحدها كانت تبقيها مستيقظة ثلاثة
// أرباع الليل. فيُردّ من الذاكرة ما لم يُكتب شيءٌ يمسّ المحتوى: `services/prisma`
// يُبلغ هنا بكل كتابة، فتعديل التاجر يظهر في الطلب التالي لا بعد مهلة.
//
// والمهلة القصوى للاحتياط وحده: كتابةٌ من خارج هذا الخادم (سكربت) لا تُرى قبلها.

const HOUR = 60 * 60 * 1000;
export const LONG_TTL_MS = 24 * HOUR;
export const SINGLE_TTL_MS = 6 * HOUR;

/** ما يُكتب كثيراً ولا يظهر في صفحةٍ عامّة. كل ما عداه يُبطل الذاكرة */
const UNRELATED = new Set([
  'StorefrontEvent', 'Notification', 'AuditLog', 'DeviceToken', 'EmailVerificationCode', 'AiUsage',
  'AbandonedCart', 'AutomationSend', 'CustomerContact', 'CustomerSubscription', 'StockAlert',
  'InventoryMovement', 'PosSaleKey', 'OrderItem', 'OrderInstallment', 'DriverLocationHistory',
  'DriverShift', 'DriverDelivery', 'DriverEarning', 'CodCollection', 'CodHandover', 'Reservation',
  'Ticket', 'ContactMessage', 'AffiliateReferral', 'PosReturn', 'PosReturnItem'
]);

let content = 0;
let orders = 0;

export const contentVersion = (): number => content;
/** دليل السوق يرتّب بالطلبات الأخيرة وتقييماتها أيضاً */
export const directoryVersion = (): string => `${content}:${orders}`;

export const noteWrite = (model: string | undefined, operation: string): void => {
  if (model === 'Order') orders += 1;
  else if (model && UNRELATED.has(model)) return;
  // تعديل المستخدم دخولٌ وإشعارات؛ أما حذفه فقد يحذف متجره معه
  else if (model === 'User' && !operation.startsWith('delete')) return;
  else content += 1;
};

/**
 * معاملةٌ كتبت لا تُرى كتابتها قبل إتمامها: من قرأ في الأثناء حفظ القديم
 * برقمٍ جديد، فيُرفع الرقم ثانيةً بعد الإتمام.
 */
export const noteTransaction = async <T>(run: () => Promise<T>): Promise<T> => {
  const before = directoryVersion();
  try {
    return await run();
  } finally {
    if (directoryVersion() !== before) {
      content += 1;
      orders += 1;
    }
  }
};

interface CacheOptions {
  ttlMs: number;
  /** روابط عشوائية من برامج الفحص لا تملأ الذاكرة */
  max?: number;
}

export const createDataCache = <T>({ ttlMs, max = 1 }: CacheOptions) => {
  const entries = new Map<string, { at: number; version: number; value: Promise<T> }>();

  return (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = entries.get(key);
    if (hit && hit.version === content && Date.now() - hit.at < ttlMs) return hit.value;

    // الرقم قبل القراءة: كتابةٌ تقع أثناءها تجعل المحفوظ قديماً فوراً
    const entry = { at: Date.now(), version: content, value: load() };
    entries.delete(key);
    entries.set(key, entry);
    if (entries.size > max) entries.delete(entries.keys().next().value as string);
    // الفشل لا يُحفظ
    entry.value.catch(() => {
      if (entries.get(key) === entry) entries.delete(key);
    });
    return entry.value;
  };
};
