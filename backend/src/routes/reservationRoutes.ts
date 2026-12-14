// backend/src/routes/reservationRoutes.ts — حجز الطاولات (controllers/reservationController.ts)
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, authorize, authorizeOwner, requireStaffPermission } from '../middleware/auth';
import {
  createReservation,
  getReservationSettings,
  updateReservationSettings,
  listReservations,
  updateReservation
} from '../controllers/reservationController';

const router = Router();

/** عامّ بلا مصادقة — خمسة طلبات في عشر دقائق تكفي إنساناً وتوقف الإغراق */
const publicLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: false,
  legacyHeaders: false,
  message: { success: false, error: 'طلبات كثيرة — حاول بعد دقائق' }
});
router.post('/public', publicLimiter, createReservation);

router.use(authenticate);
router.use(authorize(['owner', 'staff', 'super_admin']));

router.get('/settings', getReservationSettings);
router.put('/settings', authorizeOwner, updateReservationSettings);
router.get('/', requireStaffPermission('viewOrders'), listReservations);
router.patch('/:id', requireStaffPermission('updateOrderStatus'), updateReservation);

export default router;
