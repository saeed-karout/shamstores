// backend/src/schedulers/dueWork.ts
//
// هل للمهمّة المجدولة عملٌ الآن؟ يُجاب من الذاكرة، فلا توقظ دورةٌ فارغة القاعدة.
//
// الموعد التالي يُحفظ حتى تُكتب بيانات (اشتراكٌ جديد، تجديد، تفعيل رسالة)،
// فتُبطله الكتابة ويُقرأ من جديد. وإن فشلت القراءة تعمل المهمّة كالمعتاد.

import prisma from '../services/prisma';
import { LONG_TTL_MS, createDataCache } from '../utils/dataCache';
import { parseSettings } from '../services/automation.service';

const DAY_MS = 24 * 60 * 60 * 1000;

export const createDueCheck = (nextAt: () => Promise<number | null>) => {
  const cache = createDataCache<number | null>({ ttlMs: LONG_TTL_MS });
  return async (now = Date.now()): Promise<boolean> => {
    try {
      const at = await cache('next', nextAt);
      return at !== null && at <= now;
    } catch {
      return true;
    }
  };
};

/** أقرب اشتراكٍ نشط ينتهي */
export const expiryDue = createDueCheck(async () => {
  const next = await prisma.subscription.findFirst({
    where: { status: 'active' },
    orderBy: { endDate: 'asc' },
    select: { endDate: true }
  });
  return next ? next.endDate.getTime() : null;
});

export const REMINDER_DAYS = 3;

/** أقرب اشتراكٍ لم يُذكَّر صاحبه بعد، قبل انتهائه بأيام التذكير */
export const reminderDue = createDueCheck(async () => {
  const next = await prisma.subscription.findFirst({
    where: { status: 'active', reminderSent: false },
    orderBy: { endDate: 'asc' },
    select: { endDate: true }
  });
  return next ? next.endDate.getTime() - REMINDER_DAYS * DAY_MS : null;
});

/** نشاطٌ واحد على الأقلّ فعّل رسالةً تلقائية: عندها تعمل الدورة كل ساعة */
export const automationsDue = createDueCheck(async () => {
  const select = { automations: true } as const;
  const rows = [
    ...(await prisma.restaurant.findMany({ select })),
    ...(await prisma.store.findMany({ select }))
  ];
  const enabled = rows.some((row) => {
    const settings = parseSettings(row.automations);
    return settings.lapsed.enabled || settings.abandonedCart.enabled;
  });
  return enabled ? 0 : null;
});
