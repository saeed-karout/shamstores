import { Response } from 'express';
import prisma from '../services/prisma';
import { AuthRequest } from '../types';

const HEX_COLOR = /^#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/;

const getStoreId = async (req: AuthRequest): Promise<string | null> => {
  if (req.user?.role === 'super_admin') {
    const requested = req.query.storeId ?? req.body?.storeId;
    return typeof requested === 'string' && requested.trim() ? requested.trim() : null;
  }
  if (req.user?.role !== 'owner' || !req.user.id) return null;

  const requested = req.query.storeId ?? req.body?.storeId;
  if (typeof requested === 'string' && requested.trim()) {
    const ownedStore = await prisma.store.findFirst({
      where: { id: requested.trim(), userId: req.user.id },
      select: { id: true }
    });
    return ownedStore?.id ?? null;
  }
  return req.user.storeId ?? null;
};

const normalizeName = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const duplicateNamePair = async (
  storeId: string,
  nameAr: string,
  nameEn: string,
  excludingId?: string
): Promise<boolean> => {
  const colors = await prisma.color.findMany({
    where: { storeId, ...(excludingId ? { id: { not: excludingId } } : {}) },
    select: { nameAr: true, nameEn: true }
  });
  const ar = nameAr.toLocaleLowerCase();
  const en = nameEn.toLocaleLowerCase();
  return colors.some(
    (color) => color.nameAr.toLocaleLowerCase() === ar && color.nameEn.toLocaleLowerCase() === en
  );
};

export const getColors = async (req: AuthRequest, res: Response): Promise<void> => {
  const storeId = await getStoreId(req);
  if (!storeId) {
    res.status(400).json({ success: false, message: 'معرف المتجر غير موجود' });
    return;
  }
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const colors = await prisma.color.findMany({
      where: { storeId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }]
    });
    res.json({ success: true, message: 'تم جلب الألوان', data: colors });
  } catch (error) {
    console.error('Error fetching store colors:', error);
    res.status(500).json({ success: false, message: 'تعذّر جلب الألوان' });
  }
};

export const createColor = async (req: AuthRequest, res: Response): Promise<void> => {
  const storeId = await getStoreId(req);
  if (!storeId) {
    res.status(400).json({ success: false, message: 'معرف المتجر غير موجود' });
    return;
  }
  const nameAr = normalizeName(req.body?.nameAr);
  const nameEn = normalizeName(req.body?.nameEn);
  const hex = typeof req.body?.hex === 'string' ? req.body.hex.trim() : '';
  const sortOrder = req.body?.sortOrder === undefined ? 0 : Number(req.body.sortOrder);
  if (!nameAr || !nameEn) {
    res.status(400).json({ success: false, message: 'الاسمان العربي والإنجليزي مطلوبان' });
    return;
  }
  if (nameAr.length > 100 || nameEn.length > 100) {
    res.status(400).json({ success: false, message: 'يجب ألا يتجاوز كل اسم 100 حرف' });
    return;
  }
  if (!HEX_COLOR.test(hex)) {
    res.status(400).json({ success: false, message: 'صيغة اللون غير صحيحة؛ استخدم #RGB أو #RRGGBB' });
    return;
  }
  if (!Number.isInteger(sortOrder) || sortOrder < 0) {
    res.status(400).json({ success: false, message: 'ترتيب اللون يجب أن يكون رقماً صحيحاً غير سالب' });
    return;
  }
  if (req.body?.isActive !== undefined && typeof req.body.isActive !== 'boolean') {
    res.status(400).json({ success: false, message: 'حالة اللون غير صحيحة' });
    return;
  }
  try {
    if (await duplicateNamePair(storeId, nameAr, nameEn)) {
      res.status(409).json({ success: false, message: 'هذا الاسم العربي والإنجليزي مستخدم بالفعل' });
      return;
    }
    const color = await prisma.color.create({
      data: {
        storeId,
        nameAr,
        nameEn,
        hex: hex.toUpperCase(),
        sortOrder,
        isActive: req.body?.isActive !== false
      }
    });
    res.status(201).json({ success: true, message: 'تمت إضافة اللون', data: color });
  } catch (error) {
    console.error('Error creating store color:', error);
    res.status(500).json({ success: false, message: 'تعذّر إضافة اللون' });
  }
};

export const updateColor = async (req: AuthRequest, res: Response): Promise<void> => {
  const storeId = await getStoreId(req);
  if (!storeId) {
    res.status(400).json({ success: false, message: 'معرف المتجر غير موجود' });
    return;
  }
  try {
    const existing = await prisma.color.findFirst({ where: { id: req.params.id, storeId } });
    if (!existing) {
      res.status(404).json({ success: false, message: 'اللون غير موجود' });
      return;
    }
    const nameAr = req.body?.nameAr === undefined ? existing.nameAr : normalizeName(req.body.nameAr);
    const nameEn = req.body?.nameEn === undefined ? existing.nameEn : normalizeName(req.body.nameEn);
    const hex = req.body?.hex === undefined ? existing.hex : String(req.body.hex).trim();
    const sortOrder = req.body?.sortOrder === undefined ? existing.sortOrder : Number(req.body.sortOrder);
    if (!nameAr || !nameEn) {
      res.status(400).json({ success: false, message: 'الاسمان العربي والإنجليزي مطلوبان' });
      return;
    }
    if (nameAr.length > 100 || nameEn.length > 100) {
      res.status(400).json({ success: false, message: 'يجب ألا يتجاوز كل اسم 100 حرف' });
      return;
    }
    if (!HEX_COLOR.test(hex)) {
      res.status(400).json({ success: false, message: 'صيغة اللون غير صحيحة؛ استخدم #RGB أو #RRGGBB' });
      return;
    }
    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      res.status(400).json({ success: false, message: 'ترتيب اللون يجب أن يكون رقماً صحيحاً غير سالب' });
      return;
    }
    if (await duplicateNamePair(storeId, nameAr, nameEn, existing.id)) {
      res.status(409).json({ success: false, message: 'هذا الاسم العربي والإنجليزي مستخدم بالفعل' });
      return;
    }
    if (req.body?.isActive !== undefined && typeof req.body.isActive !== 'boolean') {
      res.status(400).json({ success: false, message: 'حالة اللون غير صحيحة' });
      return;
    }
    const color = await prisma.color.update({
      where: { id: existing.id },
      data: {
        nameAr,
        nameEn,
        hex: hex.toUpperCase(),
        sortOrder,
        ...(req.body?.isActive === undefined ? {} : { isActive: req.body.isActive })
      }
    });
    res.json({ success: true, message: 'تم تحديث اللون', data: color });
  } catch (error) {
    console.error('Error updating store color:', error);
    res.status(500).json({ success: false, message: 'تعذّر تحديث اللون' });
  }
};

export const deleteColor = async (req: AuthRequest, res: Response): Promise<void> => {
  const storeId = await getStoreId(req);
  if (!storeId) {
    res.status(400).json({ success: false, message: 'معرف المتجر غير موجود' });
    return;
  }
  try {
    const existing = await prisma.color.findFirst({ where: { id: req.params.id, storeId } });
    if (!existing) {
      res.status(404).json({ success: false, message: 'اللون غير موجود' });
      return;
    }
    const color = await prisma.color.update({
      where: { id: existing.id },
      data: { isActive: false }
    });
    res.json({ success: true, message: 'تم إيقاف اللون؛ تبقى خيارات المنتجات السابقة كما هي', data: color });
  } catch (error) {
    console.error('Error deleting store color:', error);
    res.status(500).json({ success: false, message: 'تعذّر إيقاف اللون' });
  }
};
