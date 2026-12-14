// backend/src/controllers/reservationController.ts
//
// حجز الطاولات — الواجهة العامّة تنشئ، ولوحة المطعم تؤكّد وتعتذر وتضبط الشروط.
// الحساب في services/reservation.service.ts.

import { Request, Response } from 'express';
import { AuthRequest } from '../types';
import prisma from '../services/prisma';
import { getBusinessId } from '../middleware/auth';
import {
  createPublicReservation,
  readReservationSettings,
  RESERVATION_STATUSES
} from '../services/reservation.service';

const restaurantOf = (req: AuthRequest): string | null => {
  const own = getBusinessId(req);
  return own.type === 'restaurant' && own.id ? (own.id as string) : null;
};

export const createReservation = async (req: Request, res: Response): Promise<void> => {
  try {
    const result: any = await createPublicReservation(req.body);
    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.status(201).json({
      success: true,
      message: 'وصل طلب الحجز — سيتواصل معك المطعم للتأكيد',
      data: { id: result.reservation.id, status: result.reservation.status, reservedAt: result.reservation.reservedAt }
    });
  } catch (error) {
    console.error('createReservation:', error);
    res.status(500).json({ success: false, error: 'تعذّر إرسال طلب الحجز' });
  }
};

export const getReservationSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = restaurantOf(req);
    if (!id) {
      res.status(403).json({ success: false, error: 'الحجز متاح للمطاعم فقط' });
      return;
    }
    const row = await prisma.restaurant.findUnique({ where: { id }, select: { reservationSettings: true } });
    res.json({ success: true, data: readReservationSettings(row?.reservationSettings) });
  } catch (error) {
    console.error('getReservationSettings:', error);
    res.status(500).json({ success: false, error: 'تعذّر جلب الإعدادات' });
  }
};

export const updateReservationSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = restaurantOf(req);
    if (!id) {
      res.status(403).json({ success: false, error: 'الحجز متاح للمطاعم فقط' });
      return;
    }
    const settings = readReservationSettings(req.body);
    await prisma.restaurant.update({ where: { id }, data: { reservationSettings: settings as any } });
    res.json({ success: true, data: settings });
  } catch (error) {
    console.error('updateReservationSettings:', error);
    res.status(500).json({ success: false, error: 'تعذّر حفظ الإعدادات' });
  }
};

/** القادمة أولاً؛ و`?scope=past` للسابقة */
export const listReservations = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = restaurantOf(req);
    if (!id) {
      res.status(403).json({ success: false, error: 'الحجز متاح للمطاعم فقط' });
      return;
    }
    const past = req.query.scope === 'past';
    // «القادمة» تشمل ما بدأ قبل ثلاث ساعات — الضيف ربما ما زال على الطاولة
    const pivot = new Date(Date.now() - 3 * 3600_000);
    const rows = await prisma.reservation.findMany({
      where: { restaurantId: id, reservedAt: past ? { lt: pivot } : { gte: pivot } },
      orderBy: { reservedAt: past ? 'desc' : 'asc' },
      take: 200
    });
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('listReservations:', error);
    res.status(500).json({ success: false, error: 'تعذّر جلب الحجوزات' });
  }
};

export const updateReservation = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = restaurantOf(req);
    if (!id) {
      res.status(403).json({ success: false, error: 'الحجز متاح للمطاعم فقط' });
      return;
    }
    const data: any = {};
    if (req.body?.status !== undefined) {
      if (!(RESERVATION_STATUSES as readonly string[]).includes(req.body.status)) {
        res.status(400).json({ success: false, error: 'حالة غير صحيحة' });
        return;
      }
      data.status = req.body.status;
    }
    if (req.body?.tableId !== undefined) {
      if (req.body.tableId === null || req.body.tableId === '') data.tableId = null;
      else {
        // طاولة هذا المطعم لا غيره
        const table = await prisma.table.findFirst({ where: { id: String(req.body.tableId), restaurantId: id }, select: { id: true } });
        if (!table) {
          res.status(400).json({ success: false, error: 'الطاولة غير موجودة' });
          return;
        }
        data.tableId = table.id;
      }
    }
    if (req.body?.merchantNote !== undefined) {
      data.merchantNote = String(req.body.merchantNote || '').trim().slice(0, 500) || null;
    }
    const updated = await prisma.reservation.updateMany({ where: { id: req.params.id, restaurantId: id }, data });
    if (updated.count === 0) {
      res.status(404).json({ success: false, error: 'الحجز غير موجود' });
      return;
    }
    const row = await prisma.reservation.findUnique({ where: { id: req.params.id } });
    res.json({ success: true, data: row });
  } catch (error) {
    console.error('updateReservation:', error);
    res.status(500).json({ success: false, error: 'تعذّر تحديث الحجز' });
  }
};
