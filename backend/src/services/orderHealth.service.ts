// backend/src/services/orderHealth.service.ts
//
// هل تُقبل الطلبات فعلاً؟
//
// حين تمتلئ القاعدة أو تبلغ سقف الاستعلامات تبقى **القراءة** سليمة: الصفحات
// تفتح و`SELECT 1` ينجح والمراقب أخضر، بينما يفشل كل طلبٍ جديد. فالمقياس
// الوحيد الصادق هو الطلبات نفسها.
//
// في الذاكرة لا في القاعدة عمداً: ما يراقب امتلاء القاعدة لا يكتب فيها.

import prisma from './prisma';
import emailService from './emailService';
import { sendMessage } from './telegram.service';

/** ثلاثة إخفاقاتٍ متتالية بلا نجاحٍ بينها: عطلٌ لا حالةٌ عابرة */
const FAILURES_TO_ALERT = 3;
/** بعدها يُنسى الإخفاق: متجرٌ هادئ لا يبقى «معطّلاً» لغياب طلبٍ جديد */
const MEMORY_MS = 30 * 60 * 1000;
const ALERT_EVERY_MS = 60 * 60 * 1000;

let consecutive = 0;
let lastFailureAt = 0;
let lastAlertAt = 0;

/** إلى المشرفين: بريدٌ وتيليجرام. كلاهما قراءةٌ من القاعدة لا كتابة */
export const alertAdmins = async (subject: string, body: string): Promise<void> => {
  await emailService.sendAdminAlert(subject, body);
  try {
    const admins = await prisma.user.findMany({
      where: { role: 'super_admin', isActive: true, telegramChatId: { not: null } },
      select: { telegramChatId: true }
    });
    for (const { telegramChatId } of admins) {
      if (telegramChatId) await sendMessage(telegramChatId, { text: `⚠️ ${subject}\n\n${body}` });
    }
  } catch (error) {
    console.error('تعذّر تنبيه المشرفين عبر تيليجرام:', error);
  }
};

export const recordOrderSuccess = (): void => {
  consecutive = 0;
};

export const recordOrderFailure = (
  error: any,
  now = Date.now(),
  alert: (subject: string, body: string) => Promise<void> = alertAdmins
): void => {
  if (now - lastFailureAt > MEMORY_MS) consecutive = 0;
  consecutive += 1;
  lastFailureAt = now;
  if (consecutive < FAILURES_TO_ALERT || now - lastAlertAt < ALERT_EVERY_MS) return;
  lastAlertAt = now;
  // الرمز وحده: رسالة Prisma تحمل بيانات الطلب، ومنها اسم الزبون وهاتفه
  const code = String(error?.code || error?.name || 'غير معروف');
  void alert(
    'الطلبات الجديدة تفشل',
    `فشل ${consecutive} طلبات متتالية ولم ينجح أي طلب بينها.\n\nالرمز: ${code}\n` +
      'أول ما يُفحص: حجم قاعدة البيانات، وسقف الاستعلامات في الساعة.'
  ).catch((failure) => console.error('تعذّر إرسال تنبيه فشل الطلبات:', failure));
};

export const isAcceptingOrders = (now = Date.now()): boolean =>
  consecutive < FAILURES_TO_ALERT || now - lastFailureAt > MEMORY_MS;

// ==================== سعة القاعدة ====================

/**
 * سعة خطة القاعدة بالميغابايت: ٥ في JawsDB المجانية وبعدها تُسحب صلاحية
 * الإضافة، و٥ غيغابايت في TiDB المجانية.
 * عند ترقية الخطة يُضبط `DB_STORAGE_LIMIT_MB` بسعتها الجديدة.
 */
export const storageLimitMb = (): number => Number(process.env.DB_STORAGE_LIMIT_MB) || (process.env.DB_USE_TIDB === '1' ? 5 * 1024 : 5);

export const getStorageUsage = async (): Promise<{ usedMb: number; limitMb: number; percent: number }> => {
  const rows = await prisma.$queryRaw<Array<{ bytes: any }>>`
    SELECT SUM(data_length + index_length) AS bytes
    FROM information_schema.tables WHERE table_schema = DATABASE()`;
  const usedMb = Number(rows[0]?.bytes || 0) / 1024 / 1024;
  const limitMb = storageLimitMb();
  return { usedMb: Math.round(usedMb * 100) / 100, limitMb, percent: Math.round((usedMb / limitMb) * 100) };
};

/** يومياً من المجدول: التنبيه قبل الامتلاء لا بعده */
export const warnIfStorageLow = async (): Promise<void> => {
  const { usedMb, limitMb, percent } = await getStorageUsage();
  if (percent < 85) return;
  await alertAdmins(
    `قاعدة البيانات ممتلئة بنسبة ${percent}%`,
    `المستعمل ${usedMb} من ${limitMb} ميغابايت. عند بلوغ السعة تتوقف الطلبات والتسجيلات الجديدة.`
  );
};
