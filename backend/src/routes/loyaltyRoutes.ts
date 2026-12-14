// backend/src/routes/loyaltyRoutes.ts — بطاقة الأختام (controllers/loyaltyController.ts)
import { Router } from 'express';
import { authenticate, authorize, authorizeOwner, requireStaffPermission } from '../middleware/auth';
import { getLoyaltySettings, updateLoyaltySettings, getLoyaltyCustomers } from '../controllers/loyaltyController';

const router = Router();
router.use(authenticate);
router.use(authorize(['owner', 'staff', 'super_admin']));

router.get('/settings', getLoyaltySettings);
router.put('/settings', authorizeOwner, updateLoyaltySettings);
router.get('/customers', requireStaffPermission('viewOrders'), getLoyaltyCustomers);

export default router;
