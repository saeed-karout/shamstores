// backend/src/controllers/platformEffectsController.ts
//
// المؤثّرات البصرية للمنصّة كلها — اليوم ثلج الشتاء وحده.
//
// **قرارُ صاحب المنصّة لا التاجر ولا الزائر:** القراءة عامّة لأن الزائر بلا
// حساب، والكتابة خلف `authorize(['super_admin'])` في المسارات.

import { Request, Response } from 'express';
import { AuthRequest } from '../types';
import prisma from '../services/prisma';
import { LONG_TTL_MS, createDataCache } from '../utils/dataCache';

const KEY_SNOW = 'snow_enabled';

/** يُقرأ مع كل زيارةٍ لواجهةٍ عامّة ونادراً ما يتبدّل: يُحفظ حتى تُكتب قيمةٌ جديدة */
const snowCache = createDataCache<boolean>({ ttlMs: LONG_TTL_MS });

const readSnow = (): Promise<boolean> =>
  snowCache('snow', async () => {
    const row = await prisma.extendedPlatformSetting.findUnique({
      where: { keyName: KEY_SNOW },
      select: { value: true }
    });
    // لم يُضبط بعد = مفعّل
    return row ? row.value === 'true' : true;
  });

/** GET /api/platform-settings/effects — عامّ */
export const getPlatformEffects = async (_req: Request, res: Response): Promise<void> => {
  try {
    res.json({ success: true, data: { snow: await readSnow() } });
  } catch (error) {
    console.error('Error reading platform effects:', error);
    res.status(500).json({ success: false, error: 'تعذّر قراءة المؤثّرات' });
  }
};

/** PUT /api/platform-settings/effects { snow: boolean } — السوبر أدمن وحده */
export const updatePlatformEffects = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const snow = req.body?.snow;
    if (typeof snow !== 'boolean') {
      res.status(400).json({ success: false, error: 'القيمة يجب أن تكون تشغيلاً أو إيقافاً' });
      return;
    }
    await prisma.extendedPlatformSetting.upsert({
      where: { keyName: KEY_SNOW },
      update: { value: String(snow), updatedBy: req.user?.id },
      create: {
        keyName: KEY_SNOW,
        value: String(snow),
        type: 'boolean',
        settingGroup: 'general',
        description: 'ثلج الشتاء على الصفحة الرئيسية وواجهات المتاجر والمطاعم',
        isPublic: true,
        createdBy: req.user?.id,
        updatedBy: req.user?.id
      }
    });
    res.json({ success: true, message: snow ? 'فُعّل الثلج' : 'أُوقف الثلج', data: { snow } });
  } catch (error) {
    console.error('Error updating platform effects:', error);
    res.status(500).json({ success: false, error: 'تعذّر حفظ الإعداد' });
  }
};
