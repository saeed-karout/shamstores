// backend/src/routes/affiliateRoutes.ts
//
// المسوّقون بالعمولة. `affiliate` إضافة مدفوعة، والحارس على مسارات التاجر
// وحدها — تتبّع الزيارة عامّ لأن الزائر ليس مسجّلاً ولا يملك خطة.

import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { authenticate, authorizeOwner } from '../middleware/auth';
import { checkPlanFeature } from '../middleware/checkPlan';
import {
  listAffiliates,
  createAffiliate,
  updateAffiliate,
  getReferrals,
  markPaid,
  trackVisit
} from '../controllers/affiliateController';

const router = Router();

/**
 * ⚠️ كان هذا المسار عامّاً **بلا أي حدّ معدّل**: يحقّ لأي أحد أن يزيد عدّاد
 * نقرات أي مسوّق برمزه بعدد لا نهائي بنداءات متتابعة. والعدّاد يُعرض للمسوّق
 * كدليل جهد، فرقمٌ منفوخ يضلّله ويضلّل قرار التاجر في استمرار البرنامج.
 * الحدّ لكل IP + رمز: نداء واحد كل بضع ثوانٍ يكفي زيارةً حقيقية.
 */
const affiliateTrackLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toLowerCase() : '';
    return `${ipKeyGenerator(req.ip || '')}:${code}`;
  },
  handler: (_req, res) => {
    res.status(429).json({ success: false, error: 'طلبات كثيرة. حاول بعد قليل.' });
  }
});

/** قبل `authenticate` — ترتيب express يعني أن حارساً فوقه سيمنع الزائر */
router.post('/track', affiliateTrackLimiter, trackVisit);

router.use(authenticate);
// للمالك وحده — شاشةٌ لا تُفتح للموظّف في الواجهة، فلا يُترك بابها في الخادم
router.use(authorizeOwner);
router.use(checkPlanFeature('affiliate'));

router.get('/', listAffiliates);
router.post('/', createAffiliate);
router.patch('/:id', updateAffiliate);
router.get('/:id/referrals', getReferrals);
router.post('/:id/pay', markPaid);

export default router;
