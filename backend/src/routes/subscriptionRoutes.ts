// backend/src/routes/subscriptionRoutes.ts
import { Router } from 'express';
import { authenticate, authorizeOwner, authorizeAdmin } from '../middleware/auth';
import {
  createSubscription,
  getSubscriptions,
  getCurrentSubscription,
  getPlanStatus,
  cancelSubscription,
  getExpiringSubscriptions,
  sendRenewalReminders,
  checkExpiredSubscriptions,
  getAllSubscriptions,
  adminCancelSubscription,
  getReconciliation,
  lookupReconciliationReference
} from '../controllers/subscriptionController';

const router = Router();

// ==================== مسارات المالك ====================

/**
 * @route   GET /api/subscriptions
 * @desc    جلب جميع اشتراكات النشاط التجاري
 * @access  Private (Owner)
 */
router.get('/', authenticate, authorizeOwner, getSubscriptions);

/**
 * @route   GET /api/subscriptions/current
 * @desc    جلب الاشتراك الحالي النشط
 * @access  Private (Owner)
 */
router.get('/current', authenticate, authorizeOwner, getCurrentSubscription);

// حالة الخطة الكاملة: الحصّة المستهلكة وتاريخ الإغلاق في نداء واحد
router.get('/plan-status', authenticate, authorizeOwner, getPlanStatus);

/**
 * @route   POST /api/subscriptions
 * @desc    إنشاء اشتراك جديد وتفعيل خطة
 * @access  Private (Super Admin)
 *
 * ⚠️ كانت `authorizeOwner` — أي أن **أي مالك نشاط** يستطيع تفعيل خطة لنفسه.
 * وكان المتحكّم يقرأ `planId` و`price` و`months` من جسم الطلب، فيكفي
 * `{ planId: '<أعلى خطة>', price: 0, months: 120 }` لأخذ المؤسسات بعشر
 * سنوات بلا دفع. تفعيلُ خطةٍ التزامٌ مالي، فلا يفعّله إلا من يملك المنصّة.
 * مسار التاجر مشروعه هو `POST /api/admin/upgrade-request` ثم موافقة المشرف.
 */
router.post('/', authenticate, authorizeAdmin, createSubscription);

/**
 * @route   POST /api/subscriptions/:id/cancel
 * @desc    إلغاء اشتراك
 * @access  Private (Owner)
 */
router.post('/:id/cancel', authenticate, authorizeOwner, cancelSubscription);

/**
 * @route   GET /api/subscriptions/admin/all
 * @desc    جلب جميع الاشتراكات (للسوبر أدمن)
 * @access  Private (Super Admin)
 */
router.get('/admin/all', authenticate, authorizeAdmin, getAllSubscriptions);

// إلغاء أي اشتراك — للسوبر أدمن وحده، ويتطلّب سبباً
router.post('/admin/:id/cancel', authenticate, authorizeAdmin, adminCancelSubscription);

/**
 * @route   GET /api/subscriptions/admin/expiring
 * @desc    جلب الاشتراكات التي ستنتهي قريباً
 * @access  Private (Super Admin)
 */
router.get('/admin/expiring', authenticate, authorizeAdmin, getExpiringSubscriptions);

/**
 * @route   POST /api/subscriptions/admin/send-reminders
 * @desc    إرسال تذكيرات التجديد
 * @access  Private (Super Admin)
 */
router.post('/admin/send-reminders', authenticate, authorizeAdmin, sendRenewalReminders);

/**
 * @route   POST /api/subscriptions/admin/check-expired
 * @desc    التحقق من الاشتراكات المنتهية
 * @access  Private (Super Admin)
 */
router.post('/admin/check-expired', authenticate, authorizeAdmin, checkExpiredSubscriptions);

// ============================================================
// دفتر مطابقة التحصيل — للمشرف وحده، وللقراءة فقط.
//
// راجع services/subscriptionReconciliation.service.ts: الغرض أن يطابق المشرف
// ما وصل إلى محفظته بما في السجلّ، **بالمرجع** لا بالذاكرة. ولا تفعيل هنا.
// ============================================================
router.get('/admin/reconciliation', authenticate, authorizeAdmin, getReconciliation);
router.get('/admin/reconciliation/lookup', authenticate, authorizeAdmin, lookupReconciliationReference);

export default router;