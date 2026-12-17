// backend/src/routes/couponRoutes.ts
import { Router } from 'express';
import {
  getCoupons,
  getCoupon,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  validateCoupon
} from '../controllers/couponController';
import { authenticate, authorizeOwner, authorizeStaff } from '../middleware/auth';
import { checkPlanFeature } from '../middleware/checkPlan';

const router = Router();

/**
 * @route   GET /api/coupons/validate/:code
 * @desc    التحقق من كوبون في سلّة الزبون — عامّ
 * @access  Public
 *
 * ⚠️ كان مسجَّلاً **بعد** `authenticate` و`checkPlanFeature('coupons')`،
 * فكانت خطة **الزائر** هي التي تُفحص: الزبون المسجَّل لا خطة له، فكان كل
 * كوبونٍ يردّ «لا تملك هذه الميزة» في كل متجر ومطعم. النشاط يُحدَّد من
 * الـslug أو المضيف داخل المتحكّم، والردّ مقتطَع فلا يكشف بيانات الكوبون.
 */
router.get('/validate/:code', validateCoupon);

// بقيّة المسارات لإدارة الكوبونات — للتاجر وفريقه
router.use(authenticate);
router.use(checkPlanFeature('coupons'));

/**
 * @route   GET /api/coupons
 * @desc    الحصول على جميع الكوبونات
 * @access  Private (Owner/Staff)
 */
router.get('/', authorizeStaff, getCoupons);

/**
 * @route   GET /api/coupons/:id
 * @desc    الحصول على كوبون محدد
 * @access  Private (Owner/Staff)
 */
router.get('/:id', authorizeStaff, getCoupon);


/**
 * @route   POST /api/coupons
 * @desc    إنشاء كوبون جديد
 * @access  Private (Owner)
 */
router.post('/', authorizeOwner, createCoupon);

/**
 * @route   PUT /api/coupons/:id
 * @desc    تحديث كوبون
 * @access  Private (Owner)
 */
router.put('/:id', authorizeOwner, updateCoupon);

/**
 * @route   DELETE /api/coupons/:id
 * @desc    حذف كوبون
 * @access  Private (Owner)
 */
router.delete('/:id', authorizeOwner, deleteCoupon);

export default router;
