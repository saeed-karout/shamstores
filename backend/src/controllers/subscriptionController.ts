// backend/src/controllers/subscriptionController.ts
import { Response } from 'express';
import { AuthRequest } from '../types';
import prisma from '../services/prisma';
import { cancelSubscription as cancelSubscriptionService } from '../services/subscriptionCancel.service';
import { getOrderQuota } from '../services/orderQuota.service';
import {
  listPendingPayments,
  lookupByReference,
  getCollectionSummary,
  listRecentCollections
} from '../services/subscriptionReconciliation.service';

// دالة مساعدة للحصول على businessId (مطعم أو متجر)
const getBusinessId = async (req: AuthRequest): Promise<{ type: 'restaurant' | 'store', id: string } | null> => {
  if (req.user?.role === 'super_admin') {
    const targetRestaurantId = req.query.restaurantId as string;
    if (targetRestaurantId) return { type: 'restaurant', id: targetRestaurantId };
    
    const targetStoreId = req.query.storeId as string;
    if (targetStoreId) return { type: 'store', id: targetStoreId };
    
    const restaurants = await prisma.restaurant.findMany({ take: 1 });
    if (restaurants.length > 0) return { type: 'restaurant', id: restaurants[0].id };
    
    const stores = await prisma.store.findMany({ take: 1 });
    if (stores.length > 0) return { type: 'store', id: stores[0].id };
    
    return null;
  }
  
  if (req.user?.restaurantId) return { type: 'restaurant', id: req.user.restaurantId };
  if (req.user?.storeId) return { type: 'store', id: req.user.storeId };
  
  return null;
};

// حساب الخصم حسب عدد الشهور
const calculateDiscount = (months: number, customDiscount?: number): number => {
  if (customDiscount !== undefined) return customDiscount;
  if (months >= 12) return 15; // خصم 15% للسنة كاملة
  if (months >= 6) return 10;  // خصم 10% لـ 6 شهور
  if (months >= 3) return 5;   // خصم 5% لـ 3 شهور
  return 0;
};

// ==================== إنشاء اشتراك جديد ====================

export const createSubscription = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const {
      planId,
      planName,
      months,
      price,
      discount,
      paymentMethod,
      paymentReference,
      notes,
      businessType, // 'restaurant' أو 'store'
      businessId    // اختياري للسوبر أدمن
    } = req.body;

    // ============================================================
    // ⚠️ ثغرة أُغلقت هنا: من يحدّد النشاط؟
    //
    // كان `businessType`/`businessId` يُقرآن من **جسم الطلب** بلا فحص ملكية،
    // فكان أي مالك يمرّر معرّف **نشاط غيره** فيغيّر خطته (ترقيةً أو تخفيضاً)،
    // أو يمرّر معرّف نشاطه هو فيرقّي نفسه. والمفتاح كان في السطر نفسه:
    // `authorizeOwner` تسمح للمالك، والجسم يحدّد الضحية.
    //
    // الآن: غير السوبر أدمن يُشتقّ نشاطه من **رمزه** حصراً ولا يُقرأ له أي
    // معرّف من الطلب. والسوبر أدمن وحده يمرّر معرّفاً صريحاً — لأنه هو من
    // يفعّل اشتراكاً بعد تحصيل فعلي.
    // ============================================================
    let targetBusinessType: 'restaurant' | 'store' | undefined;
    let targetBusinessId: string | undefined;

    if (req.user?.role === 'super_admin') {
      const rawType = businessType === 'restaurant' || businessType === 'store' ? businessType : undefined;
      const rawId = typeof businessId === 'string' && businessId.trim() ? businessId.trim() : undefined;
      if (rawType && rawId) {
        targetBusinessType = rawType;
        targetBusinessId = rawId;
      }
    }

    if (!targetBusinessType || !targetBusinessId) {
      const business = await getBusinessId(req);
      if (business) {
        targetBusinessType = business.type;
        targetBusinessId = business.id;
      }
    }

    if (!targetBusinessType || !targetBusinessId) {
      res.status(400).json({
        success: false,
        error: 'معرف النشاط التجاري غير موجود'
      });
      return;
    }

    // التحقق من وجود النشاط التجاري
    if (targetBusinessType === 'restaurant') {
      const restaurant = await prisma.restaurant.findUnique({
        where: { id: targetBusinessId }
      });
      if (!restaurant) {
        res.status(404).json({ success: false, error: 'المطعم غير موجود' });
        return;
      }
    } else {
      const store = await prisma.store.findUnique({
        where: { id: targetBusinessId }
      });
      if (!store) {
        res.status(404).json({ success: false, error: 'المتجر غير موجود' });
        return;
      }
    }

    // ============================================================
    // ⚠️ ثغرة أُغلقت هنا: السعر والحصّة سلطة الخادم لا العميل.
    //
    // كان `price` و`months` و`discount` تُقرأ من الجسم كما هي، فيكفي
    // `price: 0` لأخذ أعلى خطة، و`months: 120` لعشر سنوات. السعر الآن
    // يُقرأ من جدول `Plan`، ويُتحقّق من الخطة (موجودة ونشطة)، ويُقيَّد عدد
    // الشهور بسقف، والخصم بين 0 و100.
    // ============================================================
    const planRow = typeof planId === 'string' && planId.trim()
      ? await prisma.plan.findUnique({ where: { id: planId.trim() } })
      : null;

    if (!planRow) {
      res.status(400).json({ success: false, error: 'الخطة المطلوبة غير موجودة' });
      return;
    }
    if (!planRow.isActive) {
      res.status(400).json({ success: false, error: 'هذه الخطة غير متاحة للاشتراك' });
      return;
    }

    const rawMonths = Number(months);
    if (!Number.isInteger(rawMonths) || rawMonths < 1) {
      res.status(400).json({ success: false, error: 'عدد الشهور غير صالح' });
      return;
    }
    /** سقفٌ يمنع «اشتراك عشر سنوات» بنداءٍ واحد — حتى من مشرف */
    const MAX_MONTHS = 36;
    const billingMonths = Math.min(rawMonths, MAX_MONTHS);

    /** السعر من قاعدة البيانات لا من الطلب */
    const monthlyPrice = Number(planRow.price) || 0;

    const customDiscount =
      discount === undefined || discount === null
        ? undefined
        : Math.min(Math.max(Number(discount) || 0, 0), 100);
    const finalDiscount = calculateDiscount(billingMonths, customDiscount);
    const totalBeforeDiscount = monthlyPrice * billingMonths;
    const discountAmount = (totalBeforeDiscount * finalDiscount) / 100;
    const totalPaid = Math.max(0, totalBeforeDiscount - discountAmount);

    const startDate = new Date();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + billingMonths);

    // إنشاء الاشتراك
    const subscription = await prisma.subscription.create({
      data: {
        businessType: targetBusinessType,
        businessId: targetBusinessId,
        planId: planRow.id,
        planName: planRow.name,
        months: billingMonths,
        price: monthlyPrice,
        discount: finalDiscount,
        totalPaid,
        startDate,
        endDate,
        status: 'active',
        paymentMethod,
        paymentReference: paymentReference || null,
        notes: notes || null,
        reminderSent: false,
        reminderSentAt: null
      }
    });

    // تحديث خطة النشاط التجاري
    if (targetBusinessType === 'restaurant') {
      await prisma.restaurant.update({
        where: { id: targetBusinessId },
        data: {
          planId: planRow.id,
          subscriptionStart: startDate,
          subscriptionEnd: endDate
        }
      });
    } else {
      await prisma.store.update({
        where: { id: targetBusinessId },
        data: {
          planId: planRow.id,
          subscriptionStart: startDate,
          subscriptionEnd: endDate
        }
      });
    }

    res.status(201).json({
      success: true,
      message: 'تم إنشاء الاشتراك بنجاح',
      data: subscription
    });
  } catch (error) {
    console.error('Error creating subscription:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في إنشاء الاشتراك' 
    });
  }
};

// ==================== جلب اشتراكات النشاط التجاري ====================

export const getSubscriptions = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const business = await getBusinessId(req);
    
    if (!business) {
      res.status(400).json({ 
        success: false,
        error: 'معرف النشاط التجاري غير موجود' 
      });
      return;
    }

    const subscriptions = await prisma.subscription.findMany({
      where: {
        businessType: business.type,
        businessId: business.id
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json({
      success: true,
      data: subscriptions
    });
  } catch (error) {
    console.error('Error fetching subscriptions:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في جلب الاشتراكات' 
    });
  }
};

// ==================== جلب الاشتراك الحالي ====================

export const getCurrentSubscription = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const business = await getBusinessId(req);
    
    if (!business) {
      res.status(400).json({ 
        success: false,
        error: 'معرف النشاط التجاري غير موجود' 
      });
      return;
    }

    const subscription = await prisma.subscription.findFirst({
      where: {
        businessType: business.type,
        businessId: business.id,
        status: 'active'
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json({
      success: true,
      data: subscription
    });
  } catch (error) {
    console.error('Error fetching current subscription:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في جلب الاشتراك الحالي' 
    });
  }
};

// ==================== حالة الخطة للتاجر ====================

/**
 * كل ما يحتاج التاجر معرفته عن خطته في نداء واحد: ما يملكه، وكم استهلك،
 * ومتى تُغلق.
 *
 * كانت هذه المعلومة موزّعة ولا تُعرض: الحصّة رقم في جدول الخطط لا يقرأه
 * أحد، وتاريخ الانتهاء لا يظهر في الواجهة إطلاقاً. فيكتشف التاجر انتهاء
 * اشتراكه حين تُغلق ميزاته فجأةً.
 */
export const getPlanStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const business = await getBusinessId(req);
    if (!business) {
      res.status(400).json({ success: false, error: 'معرف النشاط التجاري غير موجود' });
      return;
    }

    const [plan, quota, subscription] = await Promise.all([
      business.type === 'restaurant'
        ? prisma.restaurant.findUnique({ where: { id: business.id }, select: { plan: true } }).then((r) => r?.plan || null)
        : prisma.store.findUnique({ where: { id: business.id }, select: { plan: true } }).then((r) => r?.plan || null),
      getOrderQuota(business.id, business.type as 'restaurant' | 'store'),
      prisma.subscription.findFirst({
        where: { businessType: business.type, businessId: business.id, status: 'active' },
        orderBy: { endDate: 'desc' }
      })
    ]);

    // الأيام المتبقية تُحسب من نهاية اليوم لا من اللحظة: اشتراك ينتهي بعد
    // ساعتين ليس «صفر يوم» في ذهن التاجر، بل «اليوم».
    let daysRemaining: number | null = null;
    if (subscription?.endDate) {
      const ms = subscription.endDate.getTime() - Date.now();
      daysRemaining = Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
    }

    res.json({
      success: true,
      data: {
        plan: plan
          ? {
              id: plan.id,
              name: plan.name,
              price: plan.price,
              maxMenuItems: plan.maxMenuItems,
              maxProducts: plan.maxProducts,
              hasOnlineOrders: plan.hasOnlineOrders
            }
          : null,
        orders: quota,
        subscription: subscription
          ? {
              id: subscription.id,
              planName: subscription.planName,
              startDate: subscription.startDate,
              endDate: subscription.endDate,
              status: subscription.status,
              daysRemaining,
              // عتبة التنبيه هنا لا في الواجهة: قاعدة واحدة يقرأها المجدول
              // وشاشة التاجر معاً، فلا تختلف الرسالة عن الإشعار
              expiringSoon: daysRemaining !== null && daysRemaining <= 7
            }
          : null
      }
    });
  } catch (error) {
    console.error('Error fetching plan status:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب حالة الخطة' });
  }
};

// ==================== إلغاء اشتراك ====================

/** إلغاء المالك — مقصور على اشتراكات نشاطه */
export const cancelSubscription = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const business = await getBusinessId(req);
    if (!business) {
      res.status(400).json({ success: false, error: 'معرف النشاط التجاري غير موجود' });
      return;
    }

    const result = await cancelSubscriptionService(req.params.id, {
      actorLabel: `المالك (${req.user?.email || req.user?.id})`,
      reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      restrictToBusiness: { type: business.type, id: business.id }
    });

    if (!result.ok) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }

    res.json({ success: true, message: 'تم إلغاء الاشتراك', data: result });
  } catch (error) {
    console.error('Error cancelling subscription:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إلغاء الاشتراك' });
  }
};

/**
 * إلغاء السوبر أدمن — لأي اشتراك بلا قيد نشاط.
 *
 * لم يكن موجوداً إطلاقاً: قبول ترقية خاطئ لا رجعة عنه، ولا سبيل لتصحيح
 * اشتراك أُنشئ بالخطأ أو لم يُدفع.
 */
export const adminCancelSubscription = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    // السبب إلزامي للمشرف لا للمالك: إلغاء اشتراك شخص آخر يجب أن يُعلَّل،
      // والتاجر يرى السبب في إشعاره.
    if (!reason) {
      res.status(400).json({ success: false, error: 'اذكر سبب الإلغاء — يظهر للتاجر في إشعاره.' });
      return;
    }

    const result = await cancelSubscriptionService(req.params.id, {
      actorLabel: `مشرف (${req.user?.email || req.user?.id})`,
      reason
    });

    if (!result.ok) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }

    console.warn(
      `⚠️ اشتراك ${result.subscriptionId} أُلغي بواسطة ${req.user?.email} — السبب: ${reason}`
    );

    res.json({ success: true, message: 'تم إلغاء الاشتراك وإبلاغ التاجر', data: result });
  } catch (error) {
    console.error('Error admin-cancelling subscription:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إلغاء الاشتراك' });
  }
};

// ==================== جلب الاشتراكات المنتهية قريباً (للسوبر أدمن) ====================

export const getExpiringSubscriptions = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (req.user?.role !== 'super_admin') {
      res.status(403).json({ 
        success: false,
        error: 'غير مصرح' 
      });
      return;
    }

    const threeDaysFromNow = new Date();
    threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

    const expiringSubscriptions = await prisma.subscription.findMany({
      where: {
        status: 'active',
        endDate: {
          lte: threeDaysFromNow,
          gt: new Date()
        }
      },
      orderBy: { endDate: 'asc' }
    });

    // جلب أسماء المطاعم/المتاجر لكل اشتراك
    const subscriptionsWithBusiness = await Promise.all(expiringSubscriptions.map(async (sub) => {
      if (sub.businessType === 'restaurant') {
        const restaurant = await prisma.restaurant.findUnique({
          where: { id: sub.businessId },
          select: { name: true, phone: true, email: true }
        });
        return { ...sub, business: restaurant };
      } else {
        const store = await prisma.store.findUnique({
          where: { id: sub.businessId },
          select: { name: true, phone: true, email: true }
        });
        return { ...sub, business: store };
      }
    }));

    res.json({
      success: true,
      data: subscriptionsWithBusiness
    });
  } catch (error) {
    console.error('Error fetching expiring subscriptions:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في جلب الاشتراكات المنتهية' 
    });
  }
};

// ==================== إرسال تذكيرات التجديد (للسوبر أدمن) ====================

export const sendRenewalReminders = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (req.user?.role !== 'super_admin') {
      res.status(403).json({ 
        success: false,
        error: 'غير مصرح' 
      });
      return;
    }

    const twoDaysFromNow = new Date();
    twoDaysFromNow.setDate(twoDaysFromNow.getDate() + 2);

    const subscriptionsToRemind = await prisma.subscription.findMany({
      where: {
        status: 'active',
        reminderSent: false,
        endDate: {
          lte: twoDaysFromNow,
          gt: new Date()
        }
      }
    });

    let sentCount = 0;
    const reminders = [];

    for (const sub of subscriptionsToRemind) {
      let phoneNumber = null;
      let businessName = '';

      if (sub.businessType === 'restaurant') {
        const restaurant = await prisma.restaurant.findUnique({
          where: { id: sub.businessId },
          select: { name: true, phone: true }
        });
        phoneNumber = restaurant?.phone;
        businessName = restaurant?.name || '';
      } else {
        const store = await prisma.store.findUnique({
          where: { id: sub.businessId },
          select: { name: true, phone: true }
        });
        phoneNumber = store?.phone;
        businessName = store?.name || '';
      }

      if (phoneNumber) {
        // TODO: تفعيل إرسال رسائل واتساب أو SMS
        // console.log(`Sending reminder to ${businessName} at ${phoneNumber}: اشتراك ${sub.planName} سينتهي في ${sub.endDate}`);
        
        await prisma.subscription.update({
          where: { id: sub.id },
          data: { 
            reminderSent: true,
            reminderSentAt: new Date()
          }
        });
        
        sentCount++;
        reminders.push({
          businessName,
          phone: phoneNumber,
          planName: sub.planName,
          endDate: sub.endDate
        });
      }
    }

    res.json({
      success: true,
      message: `تم إرسال ${sentCount} تذكير`,
      data: { sentCount, reminders }
    });
  } catch (error) {
    console.error('Error sending reminders:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في إرسال التذكيرات' 
    });
  }
};

// ==================== التحقق من الاشتراكات المنتهية (للسوبر أدمن) ====================

// backend/src/controllers/subscriptionController.ts

// تحديث دالة checkExpiredSubscriptions
export const checkExpiredSubscriptions = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (req.user?.role !== 'super_admin') {
      res.status(403).json({ 
        success: false,
        error: 'غير مصرح' 
      });
      return;
    }

    const now = new Date();

    // جلب الاشتراكات النشطة التي انتهت
    const expiredSubscriptions = await prisma.subscription.findMany({
      where: {
        status: 'active',
        endDate: { lt: now }
      }
    });

    let expiredCount = 0;
    const freePlanId = '11111111-1111-1111-1111-111111111111';

    for (const sub of expiredSubscriptions) {
      // تحديث حالة الاشتراك
      await prisma.subscription.update({
        where: { id: sub.id },
        data: { status: 'expired' }
      });
      
      // تحديث خطة النشاط التجاري إلى المجانية
      if (sub.businessType === 'restaurant') {
        await prisma.restaurant.update({
          where: { id: sub.businessId },
          data: { 
            planId: freePlanId,
            subscriptionEnd: null
          }
        });
      } else {
        await prisma.store.update({
          where: { id: sub.businessId },
          data: { 
            planId: freePlanId,
            subscriptionEnd: null
          }
        });
      }
      
      expiredCount++;
    }

    // ✅ تحديث حالة الاشتراكات في قاعدة البيانات
    // يمكننا أيضاً تحديث الاشتراكات التي انتهت ولكن حالتها expired بالفعل

    res.json({
      success: true,
      message: `تم إنهاء ${expiredCount} اشتراك منتهي`,
      data: { expiredCount }
    });
  } catch (error) {
    console.error('Error checking expired subscriptions:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في التحقق من الاشتراكات' 
    });
  }
};


// backend/src/controllers/subscriptionController.ts

// أضف هذه الدالة للحصول على جميع الاشتراكات (للسوبر أدمن)
export const getAllSubscriptions = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (req.user?.role !== 'super_admin') {
      res.status(403).json({ 
        success: false,
        error: 'غير مصرح' 
      });
      return;
    }

    // جلب جميع الاشتراكات
    const subscriptions = await prisma.subscription.findMany({
      orderBy: { createdAt: 'desc' }
    });

    // جلب أسماء المطاعم/المتاجر لكل اشتراك
    const subscriptionsWithBusiness = await Promise.all(subscriptions.map(async (sub) => {
      if (sub.businessType === 'restaurant') {
        const restaurant = await prisma.restaurant.findUnique({
          where: { id: sub.businessId },
          select: { name: true, phone: true, email: true, isActive: true }
        });
        return { ...sub, business: restaurant };
      } else {
        const store = await prisma.store.findUnique({
          where: { id: sub.businessId },
          select: { name: true, phone: true, email: true, isActive: true }
        });
        return { ...sub, business: store };
      }
    }));

    res.json({
      success: true,
      data: subscriptionsWithBusiness
    });
  } catch (error) {
    console.error('Error getting all subscriptions:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في جلب الاشتراكات' 
    });
  }
};

// ============================================================
// دفتر مطابقة التحصيل — للمشرف وحده، **للقراءة فقط**.
//
// لا تفعيل ولا تغيير حالة هنا: التفعيل يبقى في
// `adminController.approveUpgrade` وحده، فلا يوجد مسارٌ ثانٍ يُخالف الأول
// أو يتجاوزه. هذه النقاط تجهّز للمشرف ما يحتاجه ليقرّر:
//   • ما يجب أن يصل (طابور معلّق بمبالغه ومراجعه)
//   • ما وصل فعلاً (اشتراكات مسجَّلة بمبالغها وطرق دفعها)
//   • وربط الاثنين بالمرجع المكتوب في ملاحظة الحوالة
// ============================================================

const clampInt = (value: unknown, fallback: number, max: number): number => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), max);
};

/** GET /api/subscriptions/admin/reconciliation — الصورة الكاملة */
export const getReconciliation = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const windowDays = clampInt(req.query.days, 30, 365);

    const [summary, pending, recent] = await Promise.all([
      getCollectionSummary(windowDays),
      listPendingPayments(clampInt(req.query.limit, 100, 500)),
      listRecentCollections(windowDays, clampInt(req.query.limit, 100, 500))
    ]);

    res.json({
      success: true,
      data: {
        summary,
        pending,
        recent,
        /** يذكّر المشرف أن المرجع هو ما يجعل المطابقة ممكنة */
        note:
          'المطابقة تجري بالمرجع المكتوب في ملاحظة الحوالة. ' +
          'والتفعيل يتم من مسار الموافقة على طلب الترقية، لا من هنا.'
      }
    });
  } catch (error) {
    console.error('Error building reconciliation view:', error);
    res.status(500).json({ success: false, error: 'تعذّر تجهيز دفتر المطابقة' });
  }
};

/** GET /api/subscriptions/admin/reconciliation/lookup?reference=SS-XXXXXXXX */
export const lookupReconciliationReference = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const result = await lookupByReference(req.query.reference ?? req.body?.reference);

    if (!result.found) {
      res.status(404).json({ success: false, error: result.reason });
      return;
    }

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('Error looking up reference:', error);
    res.status(500).json({ success: false, error: 'تعذّر البحث بالمرجع' });
  }
};