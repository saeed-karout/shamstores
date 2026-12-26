// backend/src/controllers/deliveryController.ts

import { withDeadlockRetry } from '../services/orderPlacement.service';
import { Response } from 'express';
import { AuthRequest } from '../types';
import prisma from '../services/prisma';
import { changeOrderStatus, respondStockConflict } from '../services/orderStatus.service';
import { emitOrderRealtimeEvent } from '../realtime/socket';
import { pushToUser } from '../services/driverPush.service';
import { recordFromDriver as recordCodFromDriver } from '../services/cod.service';
import { calculateDeliveryDistance, getPlatformMaxPickupDistance } from '../services/platformDelivery.service';
import {
  announceDriverStatus,
  describeConnection,
  listLiveDrivers,
  parseCoordinates,
  recordDriverLocation
} from '../services/driverTracking.service';
import { readDriverContacts } from '../services/driverContacts.service';

// ==================== دوال مساعدة ====================

const getRestaurantId = async (req: AuthRequest): Promise<string | null> => {
  if (req.user?.role === 'super_admin') {
    const targetRestaurantId = req.query.restaurantId as string || req.body.restaurantId;
    if (targetRestaurantId) return targetRestaurantId;
    const restaurants = await prisma.restaurant.findMany({ take: 1 });
    return restaurants.length > 0 ? restaurants[0].id : null;
  }
  return req.user?.restaurantId || null;
};

const getStoreId = async (req: AuthRequest): Promise<string | null> => {
  if (req.user?.role === 'super_admin') {
    const targetStoreId = req.query.storeId as string || req.body.storeId;
    if (targetStoreId) return targetStoreId;
    const stores = await prisma.store.findMany({ take: 1 });
    return stores.length > 0 ? stores[0].id : null;
  }
  return req.user?.storeId || null;
};

/**
 * ⚠️ قيد النشاط لغير السائق — ثغرة أُغلقت هنا.
 *
 * كان المالك يمرّ في `updateDeliveryStatus` و`completeOrder` **بلا أي قيد**:
 * `where = { id: orderId }` وحده (القيد يُضاف للسائق فقط). فأي مالك يستطيع
 * وضع طلب أي نشاط في أي حالة — `delivered` أو `cancelled` — أو إكماله،
 * فتُحتسب آثار جانبية حقيقية: تسوية النقد مع المندوب، واستحقاق عمولة
 * المسوّق، وإشعار الزبون.
 *
 * يُرجع كائن الشرط المركّب، أو `null` لمالكٍ بلا نشاط مرتبط (يُرفض).
 * والسوبر أدمن يمرّ بلا قيد — هو من يدير المنصّة.
 */
const ownerBusinessScope = (req: AuthRequest): Record<string, string> | null => {
  if (req.user?.role === 'super_admin') return {};
  if (req.user?.restaurantId) return { restaurantId: req.user.restaurantId };
  if (req.user?.storeId) return { storeId: req.user.storeId };
  return null;
};

function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function deg2rad(deg: number): number {
  return deg * (Math.PI / 180);
}

// ==================== Firebase Notifications ====================

/**
 * غلافٌ للتوافق مع مواضع النداء القائمة.
 *
 * المنطق انتقل إلى `driverPush.service` ليكون موضعاً واحداً يمسح الرموز
 * الميّتة ويعرف معرّف القناة الصحيح — كان هذا الملفّ يرسل `sound: 'default'`
 * وقناةً لا ينشئها التطبيق، فيُسقط أندرويد الإشعار بصمت.
 */
export const sendNotificationToDriver = async (
  driverId: string,
  title: string,
  body: string,
  type: 'new_order' | 'order_status' | 'alert',
  orderId?: string
): Promise<void> => {
  await pushToUser(driverId, { title, body, type, orderId }, orderId ? { orderId } : undefined);
};

// ==================== قبول الطلب ====================

/** «غير متصل» يعني لا يقبل طلباً، مهما كان ما يعرضه التطبيق الذي بيده */
const rejectOffline = (res: Response): void => {
  res.status(403).json({
    success: false,
    code: 'DRIVER_OFFLINE',
    error: 'أنت غير متصل. ابدأ نوبتك أولاً ثم اقبل الطلب'
  });
};

export const acceptOrder = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const driverId = req.user?.id;

    const activeOrder = await prisma.order.findFirst({
      where: {
        assignedDriverId: driverId,
        status: 'delivering'
      }
    });

    // إعادةُ قبولٍ نجح وضاع ردُّه في الشبكة: الطلب له فعلاً، فيُردّ نجاح
    if (activeOrder?.id === orderId) {
      res.json({
        success: true,
        message: 'الطلب لك بالفعل',
        data: { status: 'delivering', alreadyAccepted: true }
      });
      return;
    }

    if (activeOrder) {
      res.status(400).json({
        success: false,
        error: 'لديك طلب قيد التوصيل حالياً. لا يمكنك قبول طلب آخر'
      });
      return;
    }

    // نشاط السائق — لا يقبل طلب متجر لا يعمل عنده
    const me = await prisma.user.findUnique({
      where: { id: driverId },
      select: { restaurantId: true, storeId: true, isOnline: true, lastLocationLat: true, lastLocationLng: true }
    });

    if (!me?.isOnline) {
      rejectOffline(res);
      return;
    }

    const businessScope: any = me?.restaurantId
      ? { restaurantId: me.restaurantId }
      : me?.storeId
      ? { storeId: me.storeId }
      : {};
    const isPlatformDriver = !me?.restaurantId && !me?.storeId;

    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        status: 'ready',
        // إمّا معيَّن له، وإمّا حرٌّ في بركة نشاطه
        OR: isPlatformDriver
          ? [{ assignedDriverId: driverId }, { assignedDriverId: null, deliveryProvider: 'platform' }]
          : [{ assignedDriverId: driverId }, { assignedDriverId: null, ...businessScope, deliveryProvider: 'business' }]
      }
    });

    if (!order) {
      // قد يكون نداءٌ متزامن للسائق نفسه سبق هذا بلحظة ففاز بالطلب
      const mine = await prisma.order.count({
        where: { id: orderId, assignedDriverId: driverId, status: 'delivering' }
      });
      if (mine > 0) {
        res.json({
          success: true,
          message: 'الطلب لك بالفعل',
          data: { status: 'delivering', alreadyAccepted: true }
        });
        return;
      }
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود أو غير متاح'
      });
      return;
    }

    // **المطالبة ذرّية**: `updateMany` بشرطٍ في `where` يجعل قاعدة البيانات
    // هي من يفصل حين يضغط سائقان في اللحظة نفسها. فحصٌ ثم كتابة كان يترك
    // نافذةً يفوز فيها الاثنان، ويذهب أحدهما إلى طلبٍ ليس له.
    //
    // وصفُّ السائق يُقفل أولاً: طلبان مختلفان يقبلهما السائق نفسه معاً كانا
    // يمرّان كلاهما من فحص «طلب نشط» أعلاه قبل أن يُكتب أيٌّ منهما.
    const claimed = await withDeadlockRetry(() =>
      prisma.$transaction(async (tx: any) => {
        // والحضور يُفصل تحت القفل نفسه: من أنهى نوبته في هذه اللحظة لا يخرج بطلب
        const present = await tx.user.updateMany({
          where: { id: driverId, isActive: true, isOnline: true },
          data: { updatedAt: new Date() }
        });
        if (present.count === 0) return { count: 0, busy: false, offline: true };
        const busy = await tx.order.count({
          where: { assignedDriverId: driverId, status: 'delivering' }
        });
        if (busy > 0) return { count: 0, busy: true, offline: false };
        const result = await tx.order.updateMany({
          where: {
            id: orderId,
            status: 'ready',
            OR: [{ assignedDriverId: driverId }, { assignedDriverId: null }]
          },
          data: {
            assignedDriverId: driverId,
            status: 'delivering',
            driverAcceptedAt: new Date()
          }
        });
        return { count: result.count, busy: false, offline: false };
      }, { isolationLevel: 'ReadCommitted' })
    );

    if (claimed.offline) {
      rejectOffline(res);
      return;
    }

    if (claimed.busy) {
      const mine = await prisma.order.count({
        where: { id: orderId, assignedDriverId: driverId, status: 'delivering' }
      });
      if (mine > 0) {
        res.json({
          success: true,
          message: 'الطلب لك بالفعل',
          data: { status: 'delivering', alreadyAccepted: true }
        });
        return;
      }
      res.status(400).json({
        success: false,
        error: 'لديك طلب قيد التوصيل حالياً. لا يمكنك قبول طلب آخر'
      });
      return;
    }

    if (claimed.count === 0) {
      res.status(409).json({
        success: false,
        error: 'سبقك سائق آخر إلى هذا الطلب'
      });
      return;
    }

    try {
      emitOrderRealtimeEvent({
        event: 'order.status.updated',
        title: 'تم قبول الطلب',
        message: `تم قبول الطلب ${order.orderNumber} من قبل المندوب`,
        actorId: driverId || null,
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          isPaid: order.isPaid || false,
          status: 'delivering',
          total: Number(order.total),
          orderType: order.orderType,
          restaurantId: order.restaurantId || null,
          storeId: order.storeId || null,
          createdBy: order.createdBy || null,
          assignedDriverId: driverId || null,
          deliveryProvider: order.deliveryProvider || null
        },
        extraData: { previousStatus: 'ready' }
      });
    } catch (err) {
      console.error('Error emitting realtime event:', err);
    }

    res.json({
      success: true,
      message: 'تم قبول الطلب بنجاح',
      data: { status: 'delivering' }
    });
  } catch (error) {
    console.error('Error accepting order:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في قبول الطلب'
    });
  }
};

// ==================== تأكيد الدفع ====================

/** طرق الدفع كما في تعداد Prisma */
const PAYMENT_METHODS = ['cash', 'card', 'online', 'sham_cash'];

export const confirmPayment = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const driverId = req.user?.id;

    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        assignedDriverId: driverId,
        status: 'delivering'
      }
    });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود'
      });
      return;
    }

    // التعليق الذي كان هنا يقول إن `isPaid` غير موجود في المخطّط — وهو
    // موجود ومستعمل في كل شاشات المنصّة. فكان السائق يقبض المبلغ نقداً
    // ويبقى الطلب «غير مدفوع» عند التاجر إلى الأبد، ويُحتسب كذلك في القسم
    // المالي. تحصيلٌ لا يُسجَّل أسوأ من تحصيل لا يقع.
    const collectedAt = new Date();
    const method = typeof req.body?.paymentMethod === 'string' ? req.body.paymentMethod : null;

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        paymentCollectedAt: collectedAt,
        isPaid: true,
        ...(method && PAYMENT_METHODS.includes(method) ? { paymentMethod: method as any } : {})
      }
    });

    // ما قبضه السائق يدخل تسوية التحصيل تلقائياً — `amountCollected`
    // اختياريّ، وبدونه يُعتبر إجمالي الطلب. فشلُه لا يُفشل تأكيد الدفع:
    // التاجر يستطيع تسجيله من لوحته، أمّا سائقٌ عالقٌ عند الباب فلا.
    if (req.user?.role === 'delivery_driver' && driverId) {
      try {
        await recordCodFromDriver(orderId, driverId, req.body?.amountCollected, req.body?.collectionNote);
      } catch (err) {
        console.error('تعذّر تسجيل التحصيل في التسوية:', err);
      }
    }

    try {
      emitOrderRealtimeEvent({
        event: 'order.payment.collected',
        title: 'تم تحصيل المبلغ',
        message: `حصّل المندوب مبلغ الطلب ${updated.orderNumber}`,
        actorId: driverId || null,
        order: {
          id: updated.id,
          orderNumber: updated.orderNumber,
          status: updated.status,
          isPaid: true,
          total: Number(updated.total),
          orderType: updated.orderType,
          restaurantId: updated.restaurantId,
          storeId: updated.storeId,
          createdBy: updated.createdBy,
          assignedDriverId: updated.assignedDriverId,
          deliveryProvider: updated.deliveryProvider || null
        }
      });
    } catch (err) {
      console.error('Error emitting payment event:', err);
    }

    res.json({
      success: true,
      message: 'تم تأكيد الدفع',
      data: { paymentCollectedAt: collectedAt, isPaid: true }
    });
  } catch (error) {
    console.error('Error confirming payment:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تأكيد الدفع'
    });
  }
};

// ==================== حساب سعر التوصيل ====================

export const calculateDeliveryFee = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { businessId, businessType, customerLat, customerLng } = req.body;

    let business;
    if (businessType === 'restaurant') {
      business = await prisma.restaurant.findUnique({ where: { id: businessId } });
    } else {
      business = await prisma.store.findUnique({ where: { id: businessId } });
    }

    if (!business) {
      res.status(404).json({ success: false, error: 'النشاط التجاري غير موجود' });
      return;
    }

    const deliverySettings = (business as any).deliverySettings || {
      baseFee: 5,
      feePerKm: 2,
      minDistance: 1,
      maxDistance: 20,
      freeDeliveryAbove: 100
    };

    const distance = calculateDistance(
      business.latitude || 33.5138,
      business.longitude || 36.2765,
      customerLat,
      customerLng
    );

    let deliveryFee = deliverySettings.baseFee;

    if (distance > deliverySettings.minDistance) {
      deliveryFee += (distance - deliverySettings.minDistance) * deliverySettings.feePerKm;
    }

    if (deliveryFee > deliverySettings.maxDistance * deliverySettings.feePerKm) {
      deliveryFee = deliverySettings.maxDistance * deliverySettings.feePerKm;
    }

    res.json({
      success: true,
      data: {
        distance: Math.round(distance * 100) / 100,
        deliveryFee: Math.round(deliveryFee),
        currency: 'ر.س'
      }
    });
  } catch (error) {
    console.error('Error calculating delivery fee:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في حساب سعر التوصيل' });
  }
};

// ==================== تقييم الطلب ====================

export const rateOrder = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const { stars, rating, comment } = req.body;
    const driverId = req.user?.id;
    const userRole = req.user?.role;
    const isOwner = userRole === 'owner' || userRole === 'super_admin';

    const finalRating = stars || rating;

    if (!finalRating || finalRating < 1 || finalRating > 5) {
      res.status(400).json({
        success: false,
        error: 'يرجى إدخال تقييم بين 1 و 5 نجوم'
      });
      return;
    }

    const whereCondition: any = {
      id: orderId,
      status: 'delivered'
    };

    // كلٌّ في طلباته: المالك في نشاطه، والمندوب فيما وصّله، والزبون فيما طلبه.
    // كان الزبون يُطابَق كأنه المندوب فيعود تقييمه «غير موجود» دائماً.
    if (isOwner) {
      const scope = ownerBusinessScope(req);
      if (!scope) {
        res.status(403).json({ success: false, error: 'لا يوجد نشاط مرتبط بحسابك' });
        return;
      }
      Object.assign(whereCondition, scope);
    } else if (userRole === 'delivery_driver') {
      whereCondition.assignedDriverId = driverId;
    } else {
      whereCondition.createdBy = driverId;
    }

    const order = await prisma.order.findFirst({
      where: whereCondition
    });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود أو لم يتم تسليمه بعد'
      });
      return;
    }

    await prisma.order.update({
      where: { id: orderId },
      data: {
        rating: finalRating,
        ratingComment: comment || null,
        ratedAt: new Date()
      }
    });

    res.json({
      success: true,
      message: 'شكراً لتقييمك',
      data: {
        orderId: order.id,
        rating: finalRating,
        comment: comment || null
      }
    });
  } catch (error) {
    console.error('Error rating order:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في إرسال التقييم'
    });
  }
};

// ==================== تعيين مندوب توصيل ====================

export const assignDeliveryDriver = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const businessId = await getRestaurantId(req) || await getStoreId(req);

    if (!businessId) {
      res.status(400).json({
        success: false,
        error: 'معرف النشاط التجاري غير موجود'
      });
      return;
    }

    const { orderId } = req.params;
    const { driverId, estimatedMinutes = 30 } = req.body;

    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        OR: [
          { restaurantId: businessId },
          { storeId: businessId }
        ],
        orderType: 'delivery'
      }
    });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود أو ليس طلب توصيل'
      });
      return;
    }

    const driver = await prisma.user.findFirst({
      where: {
        id: String(driverId || ''),
        role: 'delivery_driver',
        // مندوب هذا النشاط أو مندوب المنصّة — لا مندوب نشاطٍ آخر
        OR: [
          { restaurantId: businessId },
          { storeId: businessId },
          { restaurantId: null, storeId: null }
        ]
      }
    });

    if (!driver) {
      res.status(404).json({
        success: false,
        error: 'مندوب التوصيل غير موجود'
      });
      return;
    }

    if (!driver.isActive || !driver.isOnline) {
      res.status(403).json({
        success: false,
        error: 'المندوب غير متاح حالياً'
      });
      return;
    }

    await changeOrderStatus(orderId, {
      assignedDriverId: driverId,
      estimatedDeliveryTime: estimatedMinutes,
      status: 'ready'
    });

    await sendNotificationToDriver(
      driverId,
      'طلب جديد',
      `طلب جديد #${order.orderNumber} جاهز للتوصيل`,
      'new_order',
      order.id
    );

    try {
      emitOrderRealtimeEvent({
        event: 'order.assigned',
        title: 'تم تعيين مندوب',
        message: `تم تعيين المندوب ${driver.name} للطلب ${order.orderNumber}`,
        actorId: req.user?.id || null,
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          isPaid: order.isPaid || false,
          status: order.status,
          total: Number(order.total),
          orderType: order.orderType,
          restaurantId: order.restaurantId || null,
          storeId: order.storeId || null,
          createdBy: order.createdBy || null,
          assignedDriverId: driverId || null,
          deliveryProvider: order.deliveryProvider || null
        }
      });
    } catch (err) {
      console.error('Error emitting realtime event:', err);
    }

    res.json({
      success: true,
      message: 'تم تعيين مندوب التوصيل بنجاح',
      data: {
        orderId: order.id,
        driverId,
        driverName: driver.name,
        estimatedDeliveryTime: estimatedMinutes
      }
    });
  } catch (error) {
    if (respondStockConflict(res, error)) return;
    console.error('Error assigning driver:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تعيين مندوب التوصيل'
    });
  }
};

// ==================== تحديث موقع المندوب ====================

/**
 * تسجيل رمز الإشعارات.
 *
 * **لماذا مسارٌ مستقلّ:** الرمز كان يُرسَل ضمّاً مع تبديل الحضور وحده. لكنه
 * يتغيّر بأوقات لا علاقة لها بالحضور — إعادة تثبيت، مسح بيانات التطبيق،
 * تدوير دوري من Firebase — فيبقى عندنا رمزٌ ميّت ويصمت الإشعار بلا أن
 * يلاحظ أحد. الآن يسجّله التطبيق عند كل إقلاع وعند كل تدوير.
 *
 * وإبطالُه عند الخروج مقصود: هاتفٌ سلّمه السائق لغيره لا يجوز أن تصله
 * إشعارات طلبات.
 */
export const registerFcmToken = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, error: 'غير مصرح' });
      return;
    }

    const raw = req.body?.fcmToken;
    const token = typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;

    // رمزٌ فارغ يعني تسجيل خروج — نُبطله بدل أن نرفض الطلب
    await prisma.user.update({
      where: { id: userId },
      data: { fcmToken: token }
    });

    res.json({
      success: true,
      message: token ? 'تم تسجيل رمز الإشعارات' : 'تم إلغاء رمز الإشعارات',
      data: { registered: Boolean(token) }
    });
  } catch (error) {
    console.error('Error registering FCM token:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تسجيل رمز الإشعارات' });
  }
};

export const updateDriverLocation = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;
    const { lat, lng } = req.body;

    if (!driverId) {
      res.status(401).json({ success: false, error: 'غير مصرح' });
      return;
    }

    const point = parseCoordinates(lat, lng);
    if (!point) {
      res.status(400).json({ success: false, error: 'الإحداثيات مطلوبة' });
      return;
    }

    await recordDriverLocation(req.user!, point);

    res.json({
      success: true,
      message: 'تم تحديث الموقع بنجاح'
    });
  } catch (error) {
    console.error('Error updating driver location:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث الموقع' });
  }
};

// ==================== لوحة متابعة السائقين ====================

export const getLiveDrivers = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const isAdmin = req.user?.role === 'super_admin';
    const restaurantId = req.user?.restaurantId;
    const storeId = req.user?.storeId;
    if (!isAdmin && !restaurantId && !storeId) {
      res.status(400).json({ success: false, error: 'معرف النشاط التجاري غير موجود' });
      return;
    }

    const drivers = await listLiveDrivers(isAdmin ? null : { restaurantId, storeId });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: { serverTime: new Date().toISOString(), drivers } });
  } catch (error) {
    console.error('Error getting live drivers:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب مواقع السائقين' });
  }
};

// ==================== الحصول على موقع المندوب ====================

export const getDriverLocation = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { driverId } = req.params;
    const businessId = await getRestaurantId(req) || await getStoreId(req);

    if (!businessId && req.user?.role !== 'super_admin') {
      res.status(403).json({
        success: false,
        error: 'غير مصرح'
      });
      return;
    }

    // ⚠️ ثغرة أُغلقت هنا: كان `businessId` يُحسب ثم **لا يُستعمل في الاستعلام
    // إطلاقاً** — فكان أي مالك يتتبّع موقع أي مندوب في المنصّة بتمرير معرّفه.
    // الآن المندوب يجب أن يكون تابعاً لنشاط المستدعي: إمّا بانتماء سجلّ
    // المستخدم نفسه، أو عبر صفّ `Driver` المرتبط بمتجر النشاط.
    // `any` مقصود: أنواع مرشّحات Prisma صارمة على أشكال العلاقات، والاتحاد
    // الناتج عن التفريع أعلاه قد لا يُطابقها في إعداد `strict: false` —
    // والشرط نفسه صحيح ومُتحقَّق منه منطقياً. لا تُزل التحويل بلا تشغيل tsc.
    const driverScope: any =
      req.user?.role === 'super_admin'
        ? {}
        : {
            OR: [
              { storeId: businessId },
              { restaurantId: businessId },
              { drivers: { some: { storeId: businessId } } }
            ]
          };

    const driver = await prisma.user.findFirst({
      where: {
        id: driverId,
        role: 'delivery_driver',
        ...driverScope
      },
      select: {
        id: true,
        name: true,
        isActive: true,
        isOnline: true,
        lastLocationLat: true,
        lastLocationLng: true,
        lastLocationUpdate: true
      }
    });

    if (!driver) {
      res.status(404).json({
        success: false,
        error: 'مندوب التوصيل غير موجود'
      });
      return;
    }

    const { state, location } = describeConnection(driver);
    res.json({
      success: true,
      data: {
        driverId: driver.id,
        name: driver.name,
        state,
        lat: location?.lat ?? null,
        lng: location?.lng ?? null,
        lastUpdate: location?.at ?? null
      }
    });
  } catch (error) {
    console.error('Error getting driver location:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب موقع المندوب'
    });
  }
};

// ==================== الحصول على موقع السائق الحالي ====================

export const getMyDriverLocation = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;

    if (!driverId) {
      res.status(401).json({ success: false, error: 'غير مصرح' });
      return;
    }

    const driver = await prisma.user.findFirst({
      where: {
        id: driverId,
        role: 'delivery_driver'
      },
      select: {
        id: true,
        name: true,
        lastLocationLat: true,
        lastLocationLng: true,
        lastLocationUpdate: true
      }
    });

    if (!driver) {
      res.status(404).json({
        success: false,
        error: 'مندوب التوصيل غير موجود'
      });
      return;
    }

    res.json({
      success: true,
      data: {
        driverId: driver.id,
        name: driver.name,
        lat: driver.lastLocationLat,
        lng: driver.lastLocationLng,
        lastUpdate: driver.lastLocationUpdate
      }
    });
  } catch (error) {
    console.error('Error getting current driver location:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب موقع المندوب'
    });
  }
};

// ==================== حالة تواجد المندوب ====================

export const getDriverAvailability = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;

    if (!driverId) {
      res.status(401).json({ success: false, error: 'غير مصرح' });
      return;
    }

    const driver = await prisma.user.findFirst({
      where: {
        id: driverId,
        role: 'delivery_driver'
      },
      select: {
        id: true,
        name: true,
        isActive: true,
        isOnline: true,
        fcmToken: true,
        lastLogin: true,
        lastLocationUpdate: true
      }
    });

    if (!driver) {
      res.status(404).json({ success: false, error: 'مندوب التوصيل غير موجود' });
      return;
    }

    res.json({
      success: true,
      data: {
        driverId: driver.id,
        name: driver.name,
        isActive: driver.isActive,
        isOnline: driver.isOnline,
        hasFcmToken: !!driver.fcmToken,
        lastLogin: driver.lastLogin,
        lastLocationUpdate: driver.lastLocationUpdate
      }
    });
  } catch (error) {
    console.error('Error getting driver availability:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب حالة التواجد'
    });
  }
};

export const updateDriverAvailability = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;

    if (!driverId) {
      res.status(401).json({ success: false, error: 'غير مصرح' });
      return;
    }

    const { isOnline, fcmToken } = req.body;
    const nextOnline = typeof isOnline === 'boolean' ? isOnline : undefined;

    if (nextOnline === undefined) {
      res.status(400).json({ success: false, error: 'يجب إرسال isOnline كقيمة منطقية' });
      return;
    }

    const driver = await prisma.user.findFirst({
      where: {
        id: driverId,
        role: 'delivery_driver'
      }
    });

    if (!driver) {
      res.status(404).json({ success: false, error: 'مندوب التوصيل غير موجود' });
      return;
    }

    if (!driver.isActive && nextOnline) {
      res.status(403).json({ success: false, error: 'الحساب غير مفعل' });
      return;
    }

    const updateData: any = { isOnline: nextOnline };
    if (fcmToken) updateData.fcmToken = fcmToken;

    await prisma.user.update({
      where: { id: driverId },
      data: updateData
    });
    announceDriverStatus({ id: driver.id, restaurantId: driver.restaurantId, storeId: driver.storeId });

    res.json({
      success: true,
      message: nextOnline ? 'تم تفعيل وضع الأونلاين' : 'تم إيقاف وضع الأونلاين',
      data: {
        driverId: driver.id,
        isActive: driver.isActive,
        isOnline: nextOnline,
        hasFcmToken: !!fcmToken || !!driver.fcmToken
      }
    });
  } catch (error) {
    console.error('Error updating driver availability:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تحديث حالة التواجد'
    });
  }
};

// ==================== تحديث حالة طلب التوصيل ====================

export const updateDeliveryStatus = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const { status } = req.body;
    const userRole = req.user?.role;
    const isOwner = userRole === 'owner' || userRole === 'super_admin';

    // السائق لا يكتب حالةً حرّة: كان يستطيع التسليم بلا تحصيل وإحياء طلبٍ
    // ملغى. انتقالاه الوحيدان يمرّان من مساريهما وشروطهما.
    if (userRole === 'delivery_driver') {
      if (status === 'delivering') return acceptOrder(req, res);
      if (status === 'delivered') return completeOrder(req, res);
      res.status(403).json({ success: false, error: 'لا يمكنك نقل الطلب إلى هذه الحالة' });
      return;
    }

    const where: any = { id: orderId };
    const scope = ownerBusinessScope(req);
    if (scope === null) {
      res.status(403).json({ success: false, error: 'لا يوجد مطعم أو متجر مرتبط بحسابك' });
      return;
    }
    Object.assign(where, scope);

    const order = await prisma.order.findFirst({ where });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود'
      });
      return;
    }

    const updateData: any = { status };
    if (status === 'delivered') {
      updateData.actualDeliveryTime = Math.floor(new Date().getTime() / 60000); // minutes since epoch
    }

    await changeOrderStatus(orderId, updateData);

    if (order.createdBy && status === 'delivered') {
      const user = await prisma.user.findUnique({ where: { id: order.createdBy } });
      if (user?.fcmToken) {
        await sendNotificationToDriver(
          user.id,
          'تم توصيل طلبك',
          `تم توصيل طلبك #${order.orderNumber} بنجاح`,
          'order_status',
          order.id
        );
      }
    }

    try {
      emitOrderRealtimeEvent({
        event: 'order.status.updated',
        title: 'تحديث حالة التوصيل',
        message: `تم تحديث حالة التوصيل للطلب ${order.orderNumber} إلى ${status}`,
        actorId: req.user?.id || null,
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          status: status,
          total: Number(order.total),
          isPaid: order.isPaid || false,
          orderType: order.orderType,
          restaurantId: order.restaurantId || null,
          storeId: order.storeId || null,
          createdBy: order.createdBy || null,
          assignedDriverId: order.assignedDriverId || null,
          deliveryProvider: order.deliveryProvider || null
        }
      });
    } catch (err) {
      console.error('Error emitting realtime event:', err);
    }

    res.json({
      success: true,
      message: 'تم تحديث حالة الطلب بنجاح',
      data: { status }
    });
  } catch (error) {
    if (respondStockConflict(res, error)) return;
    console.error('Error updating delivery status:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تحديث حالة الطلب'
    });
  }
};

// ==================== إحصائيات التوصيل ====================

/**
 * إحصائيات التوصيل.
 *
 * السائق يسأل نفس المسار الذي يسأله التاجر — هكذا يوثّقه تطبيق التوصيل.
 * والمسار كان مقصوراً على المالك، فيرتدّ 403 على السائق: شاشة إحصائياته في
 * التطبيق فارغة أبداً بلا سبب ظاهر. فيُحوَّل السائق إلى أرقامه هو.
 */
export const getDeliveryStats = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (req.user?.role === 'delivery_driver') {
      return getDriverEarnings(req, res);
    }

    const businessId = await getRestaurantId(req) || await getStoreId(req);

    if (!businessId) {
      res.status(400).json({
        success: false,
        error: 'معرف النشاط التجاري غير موجود'
      });
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const whereBusiness: any = { orderType: 'delivery' };
    if (req.user?.restaurantId) {
      whereBusiness.restaurantId = businessId;
    } else if (req.user?.storeId) {
      whereBusiness.storeId = businessId;
    }

    const todayOrders = await prisma.order.count({
      where: {
        ...whereBusiness,
        createdAt: { gte: today }
      }
    });

    const activeOrders = await prisma.order.findMany({
      where: {
        ...whereBusiness,
        status: { in: ['ready', 'delivering'] }
      }
    });

    const drivers = await prisma.user.findMany({
      where: {
        OR: [
          { restaurantId: businessId },
          { storeId: businessId }
        ],
        role: 'delivery_driver',
        isActive: true
      },
      select: {
        id: true,
        name: true,
        lastLocationLat: true,
        lastLocationLng: true,
        lastLocationUpdate: true,
        isOnline: true
      }
    });

    const deliveredOrders = await prisma.order.findMany({
      where: {
        ...whereBusiness,
        status: 'delivered'
      },
      select: {
        createdAt: true,
        actualDeliveryTime: true
      }
    });

    const validDeliveredOrders = deliveredOrders.filter(order => order.actualDeliveryTime !== null);

    let avgDeliveryTime = 0;
    if (validDeliveredOrders.length > 0) {
      const totalMinutes = validDeliveredOrders.reduce((sum, order) => {
        const deliveryMinutes = order.actualDeliveryTime || 0;
        const orderMinutes = Math.floor(new Date(order.createdAt).getTime() / 60000);
        const minutes = deliveryMinutes - orderMinutes;
        return sum + (minutes > 0 ? minutes : 0);
      }, 0);
      avgDeliveryTime = totalMinutes / validDeliveredOrders.length;
    }

    res.json({
      success: true,
      data: {
        todayOrders,
        activeOrders: activeOrders.length,
        driversCount: drivers.length,
        avgDeliveryTime: Math.round(avgDeliveryTime),
        totalDelivered: validDeliveredOrders.length,
        onlineDrivers: drivers.filter(d => describeConnection({ ...d, isActive: true }).state === 'online').length
      }
    });
  } catch (error) {
    console.error('Error getting delivery stats:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب الإحصائيات'
    });
  }
};

// ==================== تأكيد وصول المندوب ====================

export const driverReachedRestaurant = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const driverId = req.user?.id;

    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        assignedDriverId: driverId,
        status: 'delivering'
      }
    });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود'
      });
      return;
    }

    // التطبيق يعيد النداء حين يضيع ردّه: الوقت الأول هو وقت الاستلام
    if (!order.driverReachedAt) {
      await prisma.order.update({
        where: { id: orderId },
        data: { driverReachedAt: new Date() }
      });
      announceDriverStatus(req.user!);
    }

    res.json({
      success: true,
      message: 'تم تأكيد الوصول إلى المطعم'
    });
  } catch (error) {
    console.error('Error updating driver reach:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في تأكيد الوصول'
    });
  }
};

// ==================== جلب طلبات التوصيل ====================

export const getDeliveryOrders = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const businessId = await getRestaurantId(req) || await getStoreId(req);

    if (!businessId) {
      res.status(400).json({
        success: false,
        error: 'معرف النشاط التجاري غير موجود'
      });
      return;
    }

    const { status } = req.query;

    const where: any = { orderType: 'delivery' };

    if (req.user?.restaurantId) {
      where.restaurantId = businessId;
    } else if (req.user?.storeId) {
      where.storeId = businessId;
    }

    if (status) {
      where.status = status as string;
    }

    const orders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    });

    res.json({ success: true, data: orders });
  } catch (error) {
    console.error('Error fetching delivery orders:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب طلبات التوصيل'
    });
  }
};

// ==================== طلبات مندوب التوصيل ====================

/**
 * يسطّح الطلب لتطبيق السائق.
 *
 * التطبيق يقرأ `restaurantName` و`restaurantLat` مهما كان مصدر الطلب مطعماً
 * أو متجراً — لأن السائق لا يفرّق: كلاهما «محلّ يستلم منه». فنملأ الحقول من
 * أيّهما وُجد بدل أن نطلب من التطبيق أن يعرف الفرق.
 *
 * و`orderItems` لا `items`: هو الاسم الذي تقرأه كل واجهات المنصّة.
 */
const shapeDriverOrder = (order: any) => {
  const business = order.restaurant || order.store || null;
  return {
    ...order,
    orderItems: order.items || [],
    businessType: order.restaurantId ? 'restaurant' : 'store',
    restaurantName: business?.name ?? null,
    restaurantAddress: business?.address ?? null,
    restaurantPhone: business?.phone ?? null,
    restaurantLat: business?.latitude ?? null,
    restaurantLng: business?.longitude ?? null,
    // صورة صاحب الطلب: وجهٌ يبحث عنه السائق عند الباب. تُقرأ من الحساب الذي
    // أنشأ الطلب — والطلبات كضيف بلا حساب، فتبقى فارغة والتطبيق يرسم الحرف
    // الأول بدلها.
    customerAvatar: order.creator?.avatarUrl ?? null
  };
};

export const getDriverOrders = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;

    if (!driverId) {
      res.status(401).json({
        success: false,
        error: 'غير مصرح'
      });
      return;
    }

    // نشاط السائق — به نعرف أي طلبات غير معيَّنة يحقّ له رؤيتها
    const me = await prisma.user.findUnique({
      where: { id: driverId },
      select: { restaurantId: true, storeId: true, isOnline: true, lastLocationLat: true, lastLocationLng: true }
    });

    // خارج النوبة لا تُعرض عليه طلبات. رحلته الجارية وحدها تبقى: البضاعة في
    // يده، وإخفاؤها يقطعه عن الزبون. و`waiting` عددُ ما عُيّن له وينتظره.
    const isOnline = me?.isOnline === true;
    const waiting = isOnline
      ? 0
      : await prisma.order.count({
          where: { assignedDriverId: driverId, status: { in: ['pending', 'preparing', 'ready'] } }
        });

    const businessScope: any = me?.restaurantId
      ? { restaurantId: me.restaurantId }
      : me?.storeId
      ? { storeId: me.storeId }
      : null;

    const orders = await prisma.order.findMany({
      where: !isOnline ? { assignedDriverId: driverId, status: 'delivering' } : {
        OR: [
          {
            assignedDriverId: driverId,
            // `preparing` كانت ساقطة، والتعيين التلقائي يضع الطلب فيها
            // تحديداً — فالطلب يُعيَّن للسائق ولا يظهر عنده حتى ينقله
            // التاجر إلى `ready`. أي أن التعيين التلقائي كان بلا أثر مرئي.
            //
            // و`pending` معها: طلبٌ عُيّن للسائق ولم يؤكّده التاجر بعد. عرضه
            // يمنع سؤال «أين طلبي؟» — يراه السائق ويقرأ سبب انتظاره بدل أن
            // يظنّ التطبيق لم يستلمه.
            status: { in: ['pending', 'preparing', 'ready', 'delivering'] }
          },
          // الطلبات الجاهزة بلا سائق: بركةٌ يراها سائقو النشاط ويسبق
          // إليها أوّلهم. بدونها يبقى الطلب الذي أُنشئ ولا سائق متصل
          // معلّقاً إلى الأبد — لا يراه أحد ولا يعيّنه أحد.
          ...(businessScope
            ? [{
                ...businessScope,
                assignedDriverId: null,
                orderType: 'delivery' as const,
                status: 'ready' as const,
                deliveryProvider: 'business' as const
              }]
            : [{
                // سائقو المنصة لا يملكون نشاطاً مرتبطاً، لذلك كان هذا
                // الفرع غائباً تماماً عن قائمتهم رغم وصول إشعار الطلب.
                assignedDriverId: null,
                orderType: 'delivery' as const,
                status: 'ready' as const,
                deliveryProvider: 'platform' as const
              }])
        ]
      },
      orderBy: { estimatedDeliveryTime: 'asc' },
      // كان الردّ صفوفاً عارية: لا أصناف، ولا اسم المحلّ، ولا إحداثياته.
      // فيصل السائق إلى شاشة تقول «طلب #123» ولا تقول من أين يستلمه ولا ما
      // يحمله — وهما أوّل ما يحتاجه قبل أن يتحرّك.
      include: {
        items: {
          include: {
            menuItem: { select: { name: true } },
            product: { select: { name: true } }
          }
        },
        restaurant: { select: { name: true, address: true, phone: true, latitude: true, longitude: true } },
        store: { select: { name: true, address: true, phone: true, latitude: true, longitude: true } },
        creator: { select: { name: true, avatarUrl: true, phone: true } }
      }
    });
    const platformDistanceLimit = businessScope ? 0 : await getPlatformMaxPickupDistance();

    const visibleOrders = businessScope || orders.length === 0
      ? orders
      : (() => {
          const maxDistance = platformDistanceLimit;
          return orders.filter((order) => {
            if (order.assignedDriverId || order.deliveryProvider !== 'platform') return true;
            const business = order.restaurant || order.store;
            if (!business?.latitude || !business?.longitude) return true;
            if (me?.lastLocationLat == null || me.lastLocationLng == null) return false;
            return calculateDeliveryDistance(
              me.lastLocationLat,
              me.lastLocationLng,
              business.latitude,
              business.longitude
            ) <= maxDistance;
          });
        })();

    res.json({
      success: true,
      data: visibleOrders.map((order) => ({
        ...shapeDriverOrder(order),
        /** طلبٌ من البركة: لم يُعيَّن بعد، ويقبله السائق فيصير له */
        isAvailable: order.assignedDriverId === null
      })),
      meta: { isOnline, waiting }
    });
  } catch (error) {
    console.error('Error fetching driver orders:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب الطلبات'
    });
  }
};

// ==================== إكمال الطلب ====================

export const completeOrder = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const driverId = req.user?.id;
    const userRole = req.user?.role;
    const isOwner = userRole === 'owner' || userRole === 'super_admin';

    // `delivered` مقبولة أيضاً: الشبكة تنقطع فيعيد السائق المحاولة، وطلبٌ
    // أُكمل فعلاً يجب أن يردّ نجاحاً لا 404. والعملية بلا أثر جانبي عند
    // التكرار.
    const where: any = {
      id: orderId,
      status: { in: ['delivering', 'delivered'] }
    };

    if (req.user?.role === 'delivery_driver') {
      // السائق مقصورٌ على ما أُسنِد إليه
      where.assignedDriverId = driverId;
    } else {
      const scope = ownerBusinessScope(req);
      if (scope === null) {
        res.status(403).json({ success: false, error: 'لا يوجد مطعم أو متجر مرتبط بحسابك' });
        return;
      }
      Object.assign(where, scope);
    }

    const order = await prisma.order.findFirst({ where });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود أو ليس قيد التوصيل'
      });
      return;
    }

    if (order.status === 'delivered') {
      res.json({
        success: true,
        message: 'الطلب مُكتمل بالفعل',
        data: { status: 'delivered', alreadyCompleted: true }
      });
      return;
    }

    // النقد وشام كاش يُحصَّلان يداً بيد عند الباب؛ غيرهما مدفوع مسبقاً.
    // و`isPaid` يُقبل كإثبات أيضاً: التاجر قد يكون سجّل القبض من لوحته.
    const collectedOnDelivery = order.paymentMethod === 'cash' || order.paymentMethod === 'sham_cash';
    const hasPayment = order.paymentCollectedAt !== null || order.isPaid === true;

    if (!hasPayment && collectedOnDelivery) {
      res.status(400).json({
        success: false,
        error: 'سجّل استلام المبلغ أولاً ثم أكمل الطلب'
      });
      return;
    }

    // الشرط في الكتابة نفسها: ضغطاتٌ متزامنة تفوز واحدةٌ منها فقط، فلا يصل
    // الزبون إشعارُ التسليم مرّاتٍ، ولا يُسلَّم طلبٌ أُلغي بين القراءة والكتابة
    const finished = await prisma.order.updateMany({
      where: { ...where, status: 'delivering' },
      data: {
        status: 'delivered',
        actualDeliveryTime: Math.floor(new Date().getTime() / 60000)
      }
    });
    if (finished.count === 0) {
      const now = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
      if (now?.status === 'delivered') {
        res.json({
          success: true,
          message: 'الطلب مُكتمل بالفعل',
          data: { status: 'delivered', alreadyCompleted: true }
        });
        return;
      }
      res.status(409).json({ success: false, error: 'تغيّرت حالة الطلب — حدّث القائمة' });
      return;
    }

    if (order.createdBy) {
      const user = await prisma.user.findUnique({ where: { id: order.createdBy } });
      if (user?.fcmToken) {
        await sendNotificationToDriver(
          user.id,
          'تم توصيل طلبك',
          `تم توصيل طلبك #${order.orderNumber} بنجاح`,
          'order_status',
          order.id
        );
      }
    }

    try {
      emitOrderRealtimeEvent({
        event: 'order.completed',
        title: 'تم إكمال الطلب',
        message: `تم إكمال الطلب ${order.orderNumber} بنجاح`,
        actorId: req.user?.id || null,
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          isPaid: order.isPaid || false,
          status: 'delivered',
          total: Number(order.total),
          orderType: order.orderType,
          restaurantId: order.restaurantId || null,
          storeId: order.storeId || null,
          createdBy: order.createdBy || null,
          assignedDriverId: order.assignedDriverId || null,
          deliveryProvider: order.deliveryProvider || null
        }
      });
    } catch (err) {
      console.error('Error emitting realtime event:', err);
    }

    res.json({
      success: true,
      message: 'تم إكمال الطلب بنجاح',
      data: {
        status: 'delivered',
        isPaid: order.isPaid || false,
        actualDeliveryTime: order.actualDeliveryTime
      }
    });
  } catch (error) {
    if (respondStockConflict(res, error)) return;
    console.error('Error completing order:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في إكمال الطلب'
    });
  }
};

// ==================== الحصول على طلب مع موقع التوصيل ====================

export const getOrderWithLocation = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;

    // ⚠️ ثغرة أُغلقت هنا: كان الاستعلام بمعرّف الطلب وحده، فيعدّد أي مالك
    // (أو أي سائق) المعرّفات فيقرأ **اسم الزبون وهاتفه وعنوانه وإحداثياته**
    // لطلبات نشاطٍ لا يخصّه. والردّ كان يُعيد كائن الطلب كاملاً.
    const where: any = { id: orderId, orderType: 'delivery' };

    if (req.user?.role === 'delivery_driver') {
      where.assignedDriverId = req.user.id;
    } else {
      const scope = ownerBusinessScope(req);
      if (scope === null) {
        res.status(403).json({ success: false, error: 'لا يوجد مطعم أو متجر مرتبط بحسابك' });
        return;
      }
      Object.assign(where, scope);
    }

    const order = await prisma.order.findFirst({ where });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود'
      });
      return;
    }

    res.json({ success: true, data: order });
  } catch (error) {
    console.error('Error getting order with location:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب بيانات الطلب'
    });
  }
};

// ==================== إثبات التسليم ====================

export const uploadDeliveryProof = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const driverId = req.user?.id;
    const { proofType, signatureData, imageUrl } = req.body;

    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        assignedDriverId: driverId,
        // بعد التسليم أيضاً: على شبكةٍ ضعيفة يصل التسليم أولاً وتلحقه الصورة
        status: { in: ['delivering', 'delivered'] }
      }
    });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود أو غير قيد التوصيل'
      });
      return;
    }

    // إثباتٌ وصل لا يُستبدل بعد التسليم. وإعادة إرسالٍ ضاع ردّها تلقى نجاحاً
    if (order.status === 'delivered' && (order.deliveryProofImage || order.deliveryProofSignature)) {
      res.json({
        success: true,
        message: 'إثبات التسليم محفوظ بالفعل',
        data: { proofType: order.deliveryProofType, takenAt: order.proofTakenAt }
      });
      return;
    }

    const updateData: any = {
      deliveryProofType: proofType,
      proofTakenAt: new Date()
    };

    if (proofType === 'signature' && signatureData) {
      updateData.deliveryProofSignature = signatureData;
    } else if (proofType === 'photo' && imageUrl) {
      updateData.deliveryProofImage = imageUrl;
    }

    await prisma.order.update({
      where: { id: orderId },
      data: updateData
    });

    res.json({
      success: true,
      message: 'تم حفظ إثبات التسليم بنجاح',
      data: {
        proofType,
        takenAt: updateData.proofTakenAt
      }
    });
  } catch (error) {
    console.error('Error uploading delivery proof:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في رفع إثبات التسليم'
    });
  }
};

export const getDeliveryProof = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { orderId } = req.params;
    const userRole = req.user?.role;

    if (userRole !== 'owner' && userRole !== 'super_admin') {
      res.status(403).json({
        success: false,
        error: 'غير مصرح لك بعرض إثبات التسليم'
      });
      return;
    }

    // ⚠️ ثغرة أُغلقت هنا: فُحص الدور ولم يُفحص **النشاط**، فيقرأ أي مالك
    // إثبات تسليم (صورة وتوقيع) — وفيه اسم المستلم وتوقيعه — لطلب أي نشاط.
    const scope = ownerBusinessScope(req);
    if (scope === null) {
      res.status(403).json({ success: false, error: 'لا يوجد مطعم أو متجر مرتبط بحسابك' });
      return;
    }

    const order = await prisma.order.findFirst({
      where: { id: orderId, ...scope },
      select: {
        id: true,
        orderNumber: true,
        deliveryProofImage: true,
        deliveryProofSignature: true,
        deliveryProofType: true,
        proofTakenAt: true,
        status: true,
        actualDeliveryTime: true
      }
    });

    if (!order) {
      res.status(404).json({
        success: false,
        error: 'الطلب غير موجود'
      });
      return;
    }

    res.json({
      success: true,
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        hasProof: !!(order.deliveryProofImage || order.deliveryProofSignature),
        proofType: order.deliveryProofType,
        proofImage: order.deliveryProofImage,
        proofSignature: order.deliveryProofSignature,
        takenAt: order.proofTakenAt,
        status: order.status,
        deliveredAt: order.actualDeliveryTime
      }
    });
  } catch (error) {
    console.error('Error getting delivery proof:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب إثبات التسليم'
    });
  }
};

// ==================== أرباح المندوب ====================

export const getDriverEarnings = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;
    const { period = 'week' } = req.query;

    if (!driverId) {
      res.status(401).json({
        success: false,
        error: 'غير مصرح'
      });
      return;
    }

    let startDate: Date;
    const now = new Date();

    switch (period) {
      case 'today':
        startDate = new Date();
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'week':
        startDate = new Date();
        startDate.setDate(startDate.getDate() - 7);
        break;
      case 'month':
        startDate = new Date();
        startDate.setMonth(startDate.getMonth() - 1);
        break;
      default:
        startDate = new Date();
        startDate.setDate(startDate.getDate() - 7);
    }

    const completedOrders = await prisma.order.findMany({
      where: {
        assignedDriverId: driverId,
        status: 'delivered',
        createdAt: { gte: startDate }
      },
      select: {
        id: true,
        orderNumber: true,
        deliveryFee: true,
        createdAt: true
      }
    });

    const totalDeliveries = completedOrders.length;
    const totalEarnings = completedOrders.reduce((sum, order) =>
      sum + (order.deliveryFee || 0), 0);
    const averageEarnings = totalDeliveries > 0
      ? totalEarnings / totalDeliveries
      : 0;

    // أرقام اليوم مستقلّة عن المدى المطلوب: شاشة السائق تعرض «اليوم» دائماً
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayDeliveries = completedOrders.filter((o) => o.createdAt >= todayStart);
    const todayEarnings = todayDeliveries.reduce((sum, o) => sum + (o.deliveryFee || 0), 0);

    const [pendingCount, driver] = await Promise.all([
      prisma.order.count({
        where: { assignedDriverId: driverId, status: { in: ['ready', 'delivering'] } }
      }),
      prisma.user.findUnique({
        where: { id: driverId },
        select: { isOnline: true, driverRating: true }
      })
    ]);

    res.json({
      success: true,
      data: {
        period,
        // الحقول المسطّحة يقرأها تطبيق السائق مباشرةً. كانت كلّها داخل
        // `summary` بأسماء أخرى، فتُقرأ أصفاراً — شاشة إحصائيات لا تتحرّك
        // أبداً تبدو تطبيقاً معطّلاً لا خادماً يردّ بشكل مختلف.
        todayOrders: todayDeliveries.length,
        activeOrders: pendingCount,
        completedOrders: totalDeliveries,
        todayEarnings,
        totalEarnings,
        rating: driver?.driverRating ?? 0,
        isOnline: driver?.isOnline ?? false,
        summary: {
          totalDeliveries,
          totalEarnings,
          averageEarnings,
          startDate,
          endDate: now
        },
        recentDeliveries: completedOrders.slice(0, 10)
      }
    });
  } catch (error) {
    console.error('Error getting driver earnings:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب أرباح المندوب'
    });
  }
};

// ==================== سجل طلبات المندوب ====================

export const getDriverOrderHistory = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;
    const { page = 1, limit = 20, status } = req.query;
    const offset = (Number(page) - 1) * Number(limit);

    if (!driverId) {
      res.status(401).json({
        success: false,
        error: 'غير مصرح'
      });
      return;
    }

    const where: any = {
      assignedDriverId: driverId
    };

    // سجلّ السائق = ما انتهى. وكان الافتراض `delivered` وحدها، فتسقط
    // `served` (طلبات المطاعم) و`cancelled` — أي أن السجلّ يخفي عن السائق
    // نصف ما فعله، ولا يبقى له أثرٌ لطلبٍ أُلغي بعد أن تحرّك إليه.
    if (!status) {
      where.status = { in: ['delivered', 'served', 'cancelled'] };
    } else if (status === 'all') {
      where.status = { not: 'pending' };
    } else {
      where.status = { in: String(status).split(',').map((s) => s.trim()).filter(Boolean) };
    }

    const [orders, count] = await Promise.all([
      prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: Number(limit),
        skip: offset,
        // نفس تسطيح شاشة الطلبات: سجلٌّ بلا اسم المحلّ ولا الأصناف لا يقول
        // للسائق ماذا وصّل، وهو كل غرض السجلّ
        include: {
          items: {
            include: {
              menuItem: { select: { name: true } },
              product: { select: { name: true } }
            }
          },
          restaurant: { select: { name: true, address: true, phone: true, latitude: true, longitude: true } },
          store: { select: { name: true, address: true, phone: true, latitude: true, longitude: true } },
          creator: { select: { name: true, avatarUrl: true, phone: true } }
        }
      }),
      prisma.order.count({ where })
    ]);

    res.json({
      success: true,
      data: {
        orders: orders.map(shapeDriverOrder),
        pagination: {
          total: count,
          page: Number(page),
          limit: Number(limit),
          pages: Math.ceil(count / Number(limit))
        }
      }
    });
  } catch (error) {
    console.error('Error getting driver order history:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب سجل الطلبات'
    });
  }
};

// ==================== التواصل مع الدعم ====================

export const getSupportContact = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;

    if (!driverId) {
      res.status(401).json({
        success: false,
        error: 'غير مصرح'
      });
      return;
    }

    // **جهات الاتصال للطوارئ.**
    //
    // كانت الأرقام ثوابت سعودية في الشيفرة (`+966 123456789`) وبريداً
    // (`support@digitalmenu.com`) لا يملكه أحد. سائقٌ في ورطة يضغط الزرّ
    // فيتّصل برقمٍ لا وجود له — وهو أسوأ من زرٍّ غير موجود، لأنه يَعِد.
    //
    // والأهمّ: أقرب من يساعد السائق هو **المحلّ الذي يعمل عنده**، وكان
    // غائباً عن القائمة كلّياً.
    const [supportContacts, platformSettings, me] = await Promise.all([
      readDriverContacts(),
      prisma.platformSetting.findFirst(),
      prisma.user.findUnique({
        where: { id: driverId },
        select: { restaurantId: true, storeId: true }
      })
    ]);

    let business: { name: string; phone: string | null; whatsapp: string | null } | null = null;

    if (me?.restaurantId) {
      const restaurant = await prisma.restaurant.findUnique({
        where: { id: me.restaurantId },
        select: { name: true, phone: true, whatsapp: true }
      });
      if (restaurant) business = restaurant;
    } else if (me?.storeId) {
      const store = await prisma.store.findUnique({
        where: { id: me.storeId },
        select: { name: true, phone: true, whatsapp: true }
      });
      if (store) business = store;
    }

    // أرقام الدعم التي يحدّدها مدير المنصّة من لوحته — أوّل ما يراه السائق
    const contacts: Array<Record<string, unknown>> = supportContacts.map((contact, index) => ({
      key: `support_${index + 1}`,
      ...contact,
      priority: 0
    }));

    if (business?.phone) {
      contacts.push({
        key: 'business',
        label: business.name || 'المحلّ',
        hint: 'المكان الذي تستلم منه',
        phone: business.phone,
        whatsapp: business.whatsapp || null,
        priority: 1
      });
    }

    // الرقم القديم يبقى ما لم يُدخل المدير أرقاماً
    if (supportContacts.length === 0 && platformSettings?.contactPhone) {
      contacts.push({
        key: 'platform',
        label: 'دعم شام ستورز',
        hint: 'مشكلة في التطبيق أو الحساب',
        phone: platformSettings.contactPhone,
        whatsapp: platformSettings.contactWhatsapp || null,
        priority: 2
      });
    }

    // أرقام الطوارئ السورية — لا تأتي من قاعدة بيانات ولا تتغيّر
    contacts.push(
      { key: 'police', label: 'الشرطة', hint: 'حادث أو اعتداء', phone: '112', priority: 3 },
      { key: 'ambulance', label: 'الإسعاف', hint: 'إصابة', phone: '110', priority: 3 },
      { key: 'fire', label: 'الإطفاء', hint: 'حريق', phone: '113', priority: 3 }
    );

    res.json({
      success: true,
      data: {
        contacts,
        // تبقى للتوافق مع أي نسخة قديمة من التطبيق
        phone: business?.phone || supportContacts[0]?.phone || platformSettings?.contactPhone || null,
        whatsapp: business?.whatsapp || supportContacts[0]?.whatsapp || platformSettings?.contactWhatsapp || null,
        email: platformSettings?.contactEmail || null,
        businessName: business?.name || null
      }
    });
  } catch (error) {
    console.error('Error getting support contact:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب معلومات الدعم'
    });
  }
};

export const createSupportTicket = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;
    const { subject, message, orderId } = req.body;

    if (!driverId) {
      res.status(401).json({
        success: false,
        error: 'غير مصرح'
      });
      return;
    }

    if (!subject || !message) {
      res.status(400).json({
        success: false,
        error: 'الموضوع والرسالة مطلوبان'
      });
      return;
    }

    const ticket = await prisma.ticket.create({
      data: {
        userId: driverId,
        subject,
        description: message,
        status: 'open',
        priority: 'medium'
      }
    });

    res.status(201).json({
      success: true,
      message: 'تم إنشاء تذكرة الدعم بنجاح',
      data: ticket
    });
  } catch (error) {
    console.error('Error creating support ticket:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في إنشاء تذكرة الدعم'
    });
  }
};

export const getDriverTickets = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const driverId = req.user?.id;

    if (!driverId) {
      res.status(401).json({
        success: false,
        error: 'غير مصرح'
      });
      return;
    }

    const tickets = await prisma.ticket.findMany({
      where: {
        userId: driverId
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json({
      success: true,
      data: tickets
    });
  } catch (error) {
    console.error('Error getting driver tickets:', error);
    res.status(500).json({
      success: false,
      error: 'حدث خطأ في جلب تذاكر الدعم'
    });
  }
};