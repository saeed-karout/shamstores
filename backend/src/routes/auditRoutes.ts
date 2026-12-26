// backend/src/routes/auditRoutes.ts
//
// قراءة سجلّ التدقيق (services/audit.service.ts).
// المالك يرى سجلّ نشاطه وحده؛ المشرف يرى الكل ويصفّي بالنشاط.
// الموظفون لا يرونه: السجلّ يكشف من منهم غيّر ماذا.

import { Router, Response } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { AuthRequest } from '../types';
import prisma from '../services/prisma';

const router = Router();

router.get('/', authenticate, authorize(['owner', 'super_admin']), async (req: AuthRequest, res: Response) => {
  try {
    const isAdmin = req.user?.role === 'super_admin';
    const ownBusiness = req.user?.storeId || req.user?.restaurantId || null;
    const businessId = isAdmin
      ? (typeof req.query.businessId === 'string' && req.query.businessId) || undefined
      : ownBusiness;
    if (!isAdmin && !businessId) {
      res.status(400).json({ success: false, error: 'لا يوجد نشاط مرتبط بحسابك' });
      return;
    }

    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));
    const before = typeof req.query.before === 'string' ? new Date(req.query.before) : null;
    const where: any = {};
    if (businessId) where.businessId = businessId;
    if (typeof req.query.action === 'string' && req.query.action) where.action = req.query.action.slice(0, 64);
    if (typeof req.query.entityId === 'string' && req.query.entityId) where.entityId = req.query.entityId.slice(0, 64);
    if (before && !Number.isNaN(before.getTime())) where.createdAt = { lt: before };

    const rows = await prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit });
    res.json({
      success: true,
      data: {
        items: rows,
        // للصفحة التالية: `?before=<createdAt آخر سطر>`
        next: rows.length === limit ? rows[rows.length - 1].createdAt : null
      }
    });
  } catch (error) {
    console.error('audit list failed:', error);
    res.status(500).json({ success: false, error: 'تعذّر جلب سجلّ التدقيق' });
  }
});

export default router;
