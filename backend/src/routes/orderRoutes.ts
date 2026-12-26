import { Router } from 'express';
import {
  getOrders,
  getOrder,
  createOrder,
  updateOrderStatus,
  updatePaymentStatus,
  getTodayOrders,
  getOrderStats,
  getTopItems,
  getMyOrders,
  getDeliveryOrdersForRestaurant,
  getDeliveryOrdersForDriver,
  assignDeliveryDriver,
  updateDeliveryOrderStatus
} from '../controllers/orderController';
import { authenticate, authorizeOwner, authorize, requireStaffPermission } from '../middleware/auth';
import { checkPlanFeature } from '../middleware/checkPlan';
import { rateOrder, updateDeliveryStatus } from '../controllers/deliveryController';
import { getReviewableItems, submitReview, getReviewableByLink, submitReviewByLink } from '../controllers/productReviewController';
import rateLimit from 'express-rate-limit';
import { exportOrders } from '../controllers/orderCsvController';
import { getPublicOrderTracking } from '../controllers/checkoutController';

const router = Router();

// ==================== المسارات العامة ====================

/**
 * @route   POST /api/orders
 * @desc    إنشاء طلب جديد (من الزبون)
 * @access  Public
 */
router.post('/', createOrder);

/**
 * @route   GET /api/orders/:orderId/track
 * @desc    صفحة تتبّع الطلب العامّة (`/track/:orderId`) — كانت تنادي هذا المسار
 *          ولم يكن موجوداً. المعرّف الطويل هو المفتاح؛ راجع checkoutController
 * @access  Public
 */
router.get('/:orderId/track', getPublicOrderTracking);

// تقييم الضيف من صفحة التتبّع — حامل الرابط هو المشتري (productReviewController)
const linkReviewLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: false,
  legacyHeaders: false,
  message: { success: false, error: 'محاولات كثيرة — انتظر قليلاً' }
});
router.get('/:orderId/track/reviewable', getReviewableByLink);
router.post('/:orderId/track/reviewable/:productId', linkReviewLimiter, submitReviewByLink);

// ==================== المسارات الخاصة ====================

/**
 * @route   GET /api/orders/my-orders
 * @desc    الحصول على طلبات المستخدم الحالي
 * @access  Private
 */
router.get('/my-orders', authenticate, getMyOrders);

/**
 * @route   GET /api/orders
 * @desc    الحصول على جميع الطلبات
 * @access  Private (Owner/Staff)
 */
router.get('/', authenticate, checkPlanFeature('online_orders'), requireStaffPermission('viewOrders'), getOrders);

/**
 * @route   GET /api/orders/today
 * @desc    الحصول على طلبات اليوم
 * @access  Private (Owner/Staff)
 */
/**
 * تصدير الطلبات.
 *
 * **قبل `/:id`** لأن إكسبريس يطابق بترتيب التعريف — ولولا ذلك لالتُقطت
 * كلمة «export» معرّفَ طلب.
 *
 * **وبنفس حرّاس `GET /`:** هذا الملفّ يحرس كل مسارٍ على حدة لا بـ
 * `router.use`، فسطرٌ بلا `authenticate` يصير مساراً عامّاً. رُصد فعلاً:
 * ردّ ٤٠٠ بلا رمزٍ إطلاقاً — أي أنه بلغ المعالج، ولم يسرّب شيئاً لأن شرط
 * «لا معرّف نشاط» أوقفه، وهو حظٌّ لا تصميم.
 */
router.get(
  '/export',
  authenticate,
  checkPlanFeature('online_orders'),
  requireStaffPermission('viewOrders'),
  exportOrders
);
router.get('/today', authenticate, checkPlanFeature('online_orders'), requireStaffPermission('viewOrders'), getTodayOrders);

/**
 * @route   GET /api/orders/stats
 * @desc    الحصول على إحصائيات الطلبات
 * @access  Private (Owner)
 */
router.get('/stats', authenticate, checkPlanFeature('online_orders'), authorizeOwner, getOrderStats);

// قبل `/:id` وإلا عُومل «top-items» معرّفَ طلب
router.get('/top-items', authenticate, checkPlanFeature('online_orders'), authorizeOwner, getTopItems);

/**
 * @route   GET /api/orders/:id
 * @desc    الحصول على طلب محدد
 * @access  Private (Owner/Staff)
 */
router.get('/:id', authenticate, checkPlanFeature('online_orders'), requireStaffPermission('viewOrders'), getOrder);

/**
 * @route   PATCH /api/orders/:id/status
 * @desc    تحديث حالة الطلب
 * @access  Private (Owner/Staff)
 */
router.patch('/:id/status', authenticate, checkPlanFeature('online_orders'), requireStaffPermission('updateOrderStatus'), updateOrderStatus);

/**
 * @route   PATCH /api/orders/:id/payment
 * @desc    تحديث حالة الدفع
 * @access  Private (Owner/Staff)
 */
router.patch('/:id/payment', authenticate, checkPlanFeature('online_orders'), requireStaffPermission('updateOrderStatus'), updatePaymentStatus);

// ==================== مسارات التوصيل الجديدة ====================

/**
 * @route   GET /api/orders/restaurant/delivery
 * @desc    جلب طلبات التوصيل للمطعم
 * @access  Private (Owner/Staff)
 */
router.get(
  '/restaurant/delivery',
  authenticate,
  checkPlanFeature('online_orders'),
  requireStaffPermission('viewOrders'),
  getDeliveryOrdersForRestaurant
);

/**
 * @route   GET /api/orders/driver/orders
 * @desc    جلب طلبات التوصيل لمندوب معين
 * @access  Private (Delivery Driver)
 */
router.get(
  '/driver/orders',
  authenticate,
  authorize(['delivery_driver']),
  getDeliveryOrdersForDriver
);

/**
 * @route   POST /api/orders/:orderId/assign-driver
 * @desc    تعيين مندوب توصيل للطلب
 * @access  Private (Owner/Super Admin)
 */
router.post(
  '/:orderId/assign-driver',
  authenticate,
  checkPlanFeature('online_orders'),
  authorize(['owner', 'super_admin']),
  assignDeliveryDriver
);

/**
 * @route   PATCH /api/orders/delivery/:orderId/status
 * @desc    تحديث حالة طلب التوصيل (للمندوب)
 * @access  Private (Delivery Driver/Owner/Super Admin)
 */
router.patch(
  '/delivery/:orderId/status',
  authenticate,
  authorize(['delivery_driver', 'owner', 'super_admin']),
  // السائق يمرّ من القبول والإكمال وشروطهما: كان هذا الباب يتجاوز الحضور
  // و«طلبٌ واحد في كل مرّة» والتحصيل قبل التسليم
  (req: any, res) => req.user?.role === 'delivery_driver'
    ? updateDeliveryStatus(req, res)
    : updateDeliveryOrderStatus(req, res)
);


router.post('/:orderId/rate', authenticate, rateOrder);

// ==================== تقييم المنتجات ====================
//
// منفصلٌ عن تقييم الطلب عمداً: ذاك يقول «كانت التجربة جيدة»، وهذا يقول أي
// صنفٍ استحقّها — وهو ما يقرؤه من يفكّر بالشراء.

/** ما اشتراه الزبون في هذا الطلب ولم يقيّمه بعد */
router.get('/:orderId/reviewable', authenticate, getReviewableItems);

router.post('/:orderId/reviewable/:productId', authenticate, submitReview);

export default router;
