// backend/src/controllers/loyaltyController.ts
//
// إعداد بطاقة الأختام وقائمة أوفى الزبائن — الحساب في services/loyalty.service.ts.

import { Response } from 'express';
import { AuthRequest } from '../types';
import prisma from '../services/prisma';
import { getBusinessId } from '../middleware/auth';
import {
  readLoyaltySettings,
  sanitizeLoyaltySettings,
  topLoyaltyCustomers
} from '../services/loyalty.service';

const business = (req: AuthRequest) => {
  const own = getBusinessId(req);
  return own.type && own.id ? { type: own.type as 'store' | 'restaurant', id: own.id as string } : null;
};

export const getLoyaltySettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const biz = business(req);
    if (!biz) {
      res.status(403).json({ success: false, error: 'لا يوجد نشاط مرتبط بالحساب' });
      return;
    }
    const row: any =
      biz.type === 'store'
        ? await prisma.store.findUnique({ where: { id: biz.id }, select: { loyaltySettings: true } })
        : await prisma.restaurant.findUnique({ where: { id: biz.id }, select: { loyaltySettings: true } });
    res.json({ success: true, data: readLoyaltySettings(row?.loyaltySettings) });
  } catch (error) {
    console.error('getLoyaltySettings:', error);
    res.status(500).json({ success: false, error: 'تعذّر جلب إعدادات الولاء' });
  }
};

export const updateLoyaltySettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const biz = business(req);
    if (!biz) {
      res.status(403).json({ success: false, error: 'لا يوجد نشاط مرتبط بالحساب' });
      return;
    }
    const parsed = sanitizeLoyaltySettings(req.body);
    if (!parsed.ok) {
      res.status(400).json({ success: false, error: (parsed as { error: string }).error });
      return;
    }
    const data = { loyaltySettings: (parsed as { data: any }).data };
    if (biz.type === 'store') await prisma.store.update({ where: { id: biz.id }, data });
    else await prisma.restaurant.update({ where: { id: biz.id }, data });
    res.json({ success: true, data: (parsed as { data: any }).data });
  } catch (error) {
    console.error('updateLoyaltySettings:', error);
    res.status(500).json({ success: false, error: 'تعذّر حفظ إعدادات الولاء' });
  }
};

export const getLoyaltyCustomers = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const biz = business(req);
    if (!biz) {
      res.status(403).json({ success: false, error: 'لا يوجد نشاط مرتبط بالحساب' });
      return;
    }
    const row: any =
      biz.type === 'store'
        ? await prisma.store.findUnique({ where: { id: biz.id }, select: { loyaltySettings: true } })
        : await prisma.restaurant.findUnique({ where: { id: biz.id }, select: { loyaltySettings: true } });
    const settings = readLoyaltySettings(row?.loyaltySettings);
    // تُعرض القائمة ولو البرنامج مطفأ — ليرى التاجر من سيستفيد قبل أن يشغّله
    const customers = await topLoyaltyCustomers(biz.type, biz.id, { ...settings, enabled: true });
    res.json({ success: true, data: customers });
  } catch (error) {
    console.error('getLoyaltyCustomers:', error);
    res.status(500).json({ success: false, error: 'تعذّر جلب الزبائن' });
  }
};
