// backend/src/routes/customerRoutes.ts
//
// زبائن النشاط وتقييمات منتجاته — يقرأها التاجر وموظّفوه.
//
// النشاط يُشتقّ من الرمز في كل دالّة، فلا حاجة لتمريره ولا سبيل لتزويره.

import { Router } from 'express';
import { authenticate, authorizeOwner, requireStaffPermission } from '../middleware/auth';
import { getCustomers, getCustomerOrders,
  exportCustomers
} from '../controllers/customerController';
import { getStoreReviews, setReviewVisibility } from '../controllers/productReviewController';
import { importCustomers, customerTemplate } from '../controllers/customerCsvController';

const router = Router();

router.use(authenticate);
// موظّف الطلبات يحتاج اسم الزبون وطلباته؛ أمّا تصدير القائمة كلّها واستيرادها
// فللمالك: ملفّ الزبائن أثمن ما في المتجر، وخروجه بنقرة موظّفٍ لا رجعة فيه
router.use(requireStaffPermission('viewOrders'));

router.get('/', getCustomers);

/** `key` بصيغة `user:<id>` أو `guest:<هاتف>` — نفس ما تعيده القائمة */
// قبل `/:key/orders`
router.get('/export', authorizeOwner, exportCustomers);
router.get('/template', authorizeOwner, customerTemplate);
router.post('/import', authorizeOwner, importCustomers);
router.get('/:key/orders', getCustomerOrders);

// ==================== إشراف التقييمات ====================
router.get('/reviews/all', getStoreReviews);
router.patch('/reviews/:reviewId/visibility', authorizeOwner, setReviewVisibility);

export default router;
