// backend/src/controllers/uploadController.ts

import { Response } from 'express';
import { AuthRequest } from '../types';
import fs from 'fs';
import path from 'path';
import r2ImagesService from '../services/r2ImagesService';
import r2Service from '../services/r2Service';
import prisma from '../services/prisma';
import { cleanupTempFile } from '../middleware/upload';

type ImageSubType = 'logo' | 'cover' | 'avatar' | 'icon' | 'gallery' | 'menu' | 'product' | 'receipt';

const normalizeBusinessType = (req: AuthRequest): string => {
  if (req.user?.restaurantId) return 'restaurant';
  if (req.user?.storeId) return 'store';
  return 'unknown';
};

const resolveBusinessId = (req: AuthRequest, rawId?: string): string | null => {
  const directId = rawId?.trim();
  if (directId) return directId;
  return req.user?.restaurantId || req.user?.storeId || null;
};

const getValidSubType = (subType: string): ImageSubType => {
  const validSubTypes: ImageSubType[] = ['logo', 'cover', 'avatar', 'icon', 'gallery', 'menu', 'product', 'receipt'];
  if (validSubTypes.includes(subType as ImageSubType)) {
    return subType as ImageSubType;
  }
  return 'gallery'; // القيمة الافتراضية
};

const getValidEntity = (type: string): any => {
  const validEntities = ['restaurants', 'stores', 'menu-items', 'products', 'drivers', 'categories', 'users', 'advertisements', 'orders'];
  if (validEntities.includes(type)) {
    return type;
  }
  return 'misc';
};

const saveImageRecord = async (
  req: AuthRequest,
  file: Express.Multer.File,
  imageUrl: string,
  provider: string,
  type: string,
  subType: string,
  explicitBusinessId?: string,
  storageImageId?: string
): Promise<void> => {
  await prisma.image.create({
    data: {
      userId: req.user?.id || null,
      businessType: normalizeBusinessType(req),
      businessId: resolveBusinessId(req, explicitBusinessId) || null,
      uploadType: type,
      subType: subType,
      provider: provider as any,
      imageUrl: imageUrl,
      cloudflareImageId: storageImageId || null,
      originalName: file.originalname || null,
      mimeType: file.mimetype || null,
      sizeBytes: file.size || null
    }
  });
};

/**
 * رفع صورة واحدة إلى R2
 */
export const uploadImage = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  let tempFilePath: string | null = null;
  
  try {
    if (!req.file) {
      res.status(400).json({ 
        success: false,
        error: 'لم يتم رفع أي ملف' 
      });
      return;
    }
    
    tempFilePath = req.file.path;
    const { type = 'misc', id, subType = 'gallery' } = req.body;

    // ⚠️ معرّفٌ من الطلب يجب أن يخصّ المستدعي — انظر entityBelongsToCaller
    if (id && !(await entityBelongsToCaller(req, getValidEntity(String(type)), String(id)))) {
      cleanupTempFile(tempFilePath);
      res.status(403).json({ success: false, error: 'لا تملك صلاحية الرفع لهذا الكيان' });
      return;
    }
    
    console.log('📸 Uploading image to R2:', { type, id, subType, filename: req.file.originalname });
    
    // ✅ رفع إلى R2 مع تحويل الأنواع إلى القيم الصحيحة
    const uploadedImage = await r2ImagesService.uploadImage(req.file, {
      entity: getValidEntity(String(type)),
      entityId: id ? String(id) : req.user?.id || 'unknown',
      subType: getValidSubType(String(subType))
    });

    console.log('✅ Image uploaded to R2:', uploadedImage.id);

    // حفظ السجل في قاعدة البيانات
    await saveImageRecord(
      req,
      req.file,
      uploadedImage.url,
      'r2',
      String(type || 'general'),
      String(subType || 'images'),
      id ? String(id) : undefined,
      uploadedImage.id
    );

    // تنظيف الملف المؤقت
    if (tempFilePath) {
      cleanupTempFile(tempFilePath);
    }

    res.json({
      success: true,
      data: {
        imageUrl: uploadedImage.url,
        imageId: uploadedImage.id,
        fullUrl: uploadedImage.url
      },
      message: 'تم رفع الصورة بنجاح'
    });
  } catch (error) {
    console.error('❌ Error uploading image:', error);
    
    // تنظيف الملف المؤقت في حالة الخطأ
    if (tempFilePath) {
      cleanupTempFile(tempFilePath);
    }
    
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في رفع الصورة. يرجى المحاولة مرة أخرى.' 
    });
  }
};

/**
 * رفع عدة صور إلى R2
 */
export const uploadMultipleImages = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  const tempFiles: string[] = [];
  
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ 
        success: false,
        error: 'لم يتم رفع أي ملفات' 
      });
      return;
    }

    const uploadedImages: any[] = [];
    const { type = 'misc', id, subType = 'gallery' } = req.body;
    files.forEach((file) => tempFiles.push(file.path));

    if (id && !(await entityBelongsToCaller(req, getValidEntity(String(type)), String(id)))) {
      tempFiles.forEach((file) => cleanupTempFile(file));
      res.status(403).json({ success: false, error: 'لا تملك صلاحية الرفع لهذا الكيان' });
      return;
    }

    for (const file of files) {
      
      // ✅ رفع إلى R2
      const uploadedImage = await r2ImagesService.uploadImage(file, {
        entity: getValidEntity(String(type)),
        entityId: id ? String(id) : req.user?.id || 'unknown',
        subType: getValidSubType(String(subType))
      });

      await saveImageRecord(
        req,
        file,
        uploadedImage.url,
        'r2',
        String(type || 'general'),
        String(subType || 'images'),
        id ? String(id) : undefined,
        uploadedImage.id
      );

      uploadedImages.push({
        url: uploadedImage.url,
        id: uploadedImage.id
      });
    }

    // تنظيف الملفات المؤقتة
    tempFiles.forEach(file => cleanupTempFile(file));

    res.json({
      success: true,
      data: {
        images: uploadedImages
      },
      message: `تم رفع ${uploadedImages.length} صورة بنجاح`
    });
  } catch (error) {
    console.error('❌ Error uploading multiple images:', error);
    
    // تنظيف الملفات المؤقتة في حالة الخطأ
    tempFiles.forEach(file => cleanupTempFile(file));
    
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في رفع الصور. يرجى المحاولة مرة أخرى.' 
    });
  }
};

/**
 * هل يحقّ لهذا المستدعي التصرّف بهذا الكائن في R2؟
 *
 * **لماذا ثلاث طبقات:** أي واحدة وحدها تُخترَق.
 *  1. السوبر أدمن يمرّ — هو من يدير وسائط المنصّة.
 *  2. سجلّ `Image` في قاعدة البيانات هو المرجع إن وُجد: يُطابَق
 *     `businessId` بنشاط المستدعي، أو `userId` بمعرّفه.
 *  3. وإن لم يوجد سجلّ (صور رُفعت قبل وجود الجدول، أو رفع فشل بعد وضع
 *     الكائن)، يُقرأ **مسار المفتاح** نفسه. الاصطلاح في
 *     `r2Service.buildMediaKey` هو `entity/entityId/...`، فيجب أن يكون
 *     الجزء الثاني هو معرّف نشاط المستدعي أو معرّفه الشخصي.
 *
 * وبلا هذا: أي حساب مسجَّل — بدور `user` حتى — يمسح صور وفيديو **كل**
 * التجّار، والوسائط في R2 لا تشملها النسخة الاحتياطية اليومية (التي تنسخ
 * صفوف قاعدة البيانات وحدها). فالحذف كان غير قابل للاستعادة.
 */
const canManageMediaKey = async (req: AuthRequest, key: string): Promise<boolean> => {
  if (req.user?.role === 'super_admin') return true;

  const myBusinessId = req.user?.restaurantId || req.user?.storeId || null;
  const myUserId = req.user?.id || null;

  const record = await prisma.image.findFirst({
    where: { OR: [{ cloudflareImageId: key }, { imageUrl: { endsWith: key } }] },
    select: { businessId: true, userId: true }
  });

  if (record) {
    if (myBusinessId && record.businessId === myBusinessId) return true;
    if (myUserId && record.userId === myUserId) return true;
    return false;
  }

  const [entity, entityId] = key.split('/');
  if (!entity || !entityId) return false;
  if (myBusinessId && entityId === myBusinessId) return true;
  if (myUserId && entityId === myUserId) return true;
  return false;
};

/**
 * حذف صورة من R2
 */
export const deleteImage = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { imageUrl, imageId } = req.body;

    // المفتاح يُستخرج من الرابط العام — يعمل مع النطاق المخصص ومع r2.dev معاً،
    // ويشمل الفيديو لأن كليهما كائن واحد في نفس الحاوية.
    const idToDelete = imageId || (imageUrl ? r2Service.keyFromUrl(imageUrl) : null);

    // ⚠️ ثغرة أُغلقت هنا: كان هذا المسار يُنفّذ الحذف بلا أي فحص ملكية،
    // وحارسه `authenticate` وحده في الموجّه — أي **أي دور، بما فيه `user`**.
    // ومعرّف الكائن يأتي من جسم الطلب، وروابط الوسائط عامّة، فيكفي حسابٌ
    // مسجَّل واحد لمسح صور وفيديو كل تجّار المنصّة.
    if (idToDelete && !(await canManageMediaKey(req, String(idToDelete)))) {
      res.status(403).json({
        success: false,
        error: 'لا تملك صلاحية حذف هذا الملف'
      });
      return;
    }

    if (idToDelete) {
      // ✅ حذف من R2
      await r2Service.deleteObject(idToDelete);
      
      // حذف السجل من قاعدة البيانات
      await prisma.image.deleteMany({
        where: { cloudflareImageId: idToDelete }
      });
      
      console.log('✅ Image deleted from R2:', idToDelete);
    }

    res.json({
      success: true,
      message: 'تم حذف الصورة بنجاح'
    });
  } catch (error) {
    console.error('❌ Error deleting image:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في حذف الصورة' 
    });
  }
};

/**
 * جلب صور النشاط التجاري
 */
export const getBusinessImages = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const businessType = normalizeBusinessType(req);
    const businessId = resolveBusinessId(req);
    
    if (!businessId) {
      res.status(400).json({ 
        success: false,
        error: 'معرف النشاط التجاري غير موجود' 
      });
      return;
    }

    const images = await prisma.image.findMany({
      where: {
        businessType,
        businessId
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json({
      success: true,
      data: images
    });
  } catch (error) {
    console.error('Error fetching business images:', error);
    res.status(500).json({ 
      success: false,
      error: 'حدث خطأ في جلب الصور' 
    });
  }
};
// ==================== الفيديو ====================

/**
 * تسجيل سجل وسائط دون ملف multer (يُستخدم بعد الرفع المباشر إلى R2).
 */
/**
 * هل يخصّ الكيانُ المستدعي؟
 *
 * `id` في جسم طلب الفيديو يصير **مقطعاً في مسار التخزين**
 * (`entity/entityId/...`) — فتمريره بمعرّف متجر آخر يكتب ملفات في مجلّد
 * مستأجرٍ غيره، ويُرصّ محتوى غريباً في واجهته إن كانت تقرأ المجلّد.
 *
 * ولذلك: الكيانات التجارية تُطابَق بمعرّف نشاط المستدعي حصراً، والمنتج
 * والصنف يُتحقَّق من ملكيتهما فعلاً في قاعدة البيانات، والمستخدم بمعرّفه.
 * وما عداها (`misc` مثلاً) يمرّ — فلا يُعرض في واجهة أحد.
 */
const entityBelongsToCaller = async (
  req: AuthRequest,
  entity: string,
  entityId: string
): Promise<boolean> => {
  if (req.user?.role === 'super_admin') return true;

  const myBusinessId = req.user?.restaurantId || req.user?.storeId || null;
  const myUserId = req.user?.id || null;

  // مجلّده هو، في أيّ قسمٍ كان: معرض المنتج يُرفع قبل أن يُحفظ المنتج فلا
  // معرّف له بعد، فترسل اللوحة معرّف المتجر نفسه مع `products`
  if (myBusinessId && entityId === myBusinessId) return true;
  if (myUserId && entityId === myUserId) return true;

  // وفروعه: المالك يبدّل الفرع في اللوحة وحسابه مرتبطٌ بواحدٍ منها
  if (req.user?.role === 'owner' && myUserId) {
    const where = { id: entityId, userId: myUserId };
    const select = { id: true } as const;
    const branch =
      (await prisma.store.findFirst({ where, select })) ||
      (await prisma.restaurant.findFirst({ where, select }));
    if (branch) return true;
  }

  if (entity === 'restaurants' || entity === 'stores' || entity === 'users') return false;

  if (entity === 'products') {
    if (!myBusinessId) return false;
    const found = await prisma.product.findFirst({
      where: { id: entityId, storeId: myBusinessId },
      select: { id: true }
    });
    return !!found;
  }

  if (entity === 'menu-items') {
    if (!myBusinessId) return false;
    const found = await prisma.menuItem.findFirst({
      where: { id: entityId, restaurantId: myBusinessId },
      select: { id: true }
    });
    return !!found;
  }

  return true;
};

/** الأقسام التي تُثبَت ملكيتها من قاعدة البيانات — ما عداها لا يكفي مساره دليلاً */
const OWNABLE_ENTITIES = new Set(['restaurants', 'stores', 'products', 'menu-items', 'users']);

const saveMediaRecord = async (
  req: AuthRequest,
  params: {
    url: string;
    key: string;
    type: string;
    subType: string;
    originalName?: string;
    mimeType?: string;
    sizeBytes?: number;
    businessId?: string;
  }
): Promise<void> => {
  await prisma.image.create({
    data: {
      userId: req.user?.id || null,
      businessType: normalizeBusinessType(req),
      businessId: resolveBusinessId(req, params.businessId) || null,
      uploadType: params.type,
      subType: params.subType,
      provider: 'r2' as any,
      imageUrl: params.url,
      cloudflareImageId: params.key,
      originalName: params.originalName || null,
      mimeType: params.mimeType || null,
      sizeBytes: params.sizeBytes ?? null
    }
  });
};

/**
 * الخطوة 1 للفيديو: توليد رابط PUT موقّع يرفع عبره المتصفح الملف مباشرة إلى R2.
 * الملف لا يمر بالسيرفر إطلاقاً — لا مهلة H12 ولا ضغط على الدينو.
 */
export const createVideoUploadUrl = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (!r2Service.isR2Configured()) {
      res.status(503).json({
        success: false,
        error: 'تخزين الوسائط غير مهيأ. راجع متغيرات R2 في إعدادات الخادم.'
      });
      return;
    }

    const { type = 'misc', id, subType = 'video', fileName, contentType, size } = req.body;

    const validationError = r2Service.validateVideo(
      String(contentType || ''),
      size === undefined ? undefined : Number(size)
    );
    if (validationError) {
      res.status(400).json({ success: false, error: validationError });
      return;
    }

    const entity = getValidEntity(String(type));
    const entityId = id ? String(id) : resolveBusinessId(req) || req.user?.id || 'unknown';

    // ⚠️ معرّفٌ من الطلب يجب أن يخصّ المستدعي — انظر entityBelongsToCaller
    if (id && !(await entityBelongsToCaller(req, entity, entityId))) {
      res.status(403).json({
        success: false,
        error: 'لا تملك صلاحية الرفع لهذا الكيان'
      });
      return;
    }

    const key = r2Service.buildMediaKey({
      entity,
      entityId,
      subType: String(subType),
      kind: 'video',
      originalName: String(fileName || 'video'),
      ext: r2Service.ALLOWED_VIDEO_TYPES[String(contentType)]
    });

    const presigned = await r2Service.createPresignedUpload({
      key,
      contentType: String(contentType)
    });

    res.json({ success: true, data: presigned });
  } catch (error) {
    console.error('❌ Error creating video upload URL:', error);
    res.status(500).json({ success: false, error: 'تعذّر تجهيز رابط الرفع. حاول مرة أخرى.' });
  }
};

/**
 * الخطوة 2 للفيديو: تأكيد الرفع.
 * نتحقق من الكائن فعلياً في R2 (وجوده ونوعه وحجمه) قبل تسجيله — لا نثق بما يرسله العميل.
 * أي كائن يتجاوز الحد يُحذف فوراً بدل أن يبقى يستهلك تخزيناً بلا سجل.
 */
export const completeVideoUpload = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { key, type = 'misc', id, subType = 'video', originalName } = req.body;

    if (!key || typeof key !== 'string') {
      res.status(400).json({ success: false, error: 'مفتاح الملف مفقود' });
      return;
    }

    // ⚠️ قبل أي قراءةٍ أو حذف: الملفّ المرفوض يُمسح أدناه، ومفتاحٌ من الطلب
    // بلا هذا الفحص يعني أن أيّ حسابٍ يمسح صورة أيّ تاجرٍ بتمرير مفتاحها
    const [keyEntity, keyEntityId] = key.split('/');
    const owned =
      (await canManageMediaKey(req, key)) ||
      // فيديو منتجٍ رُفع للتوّ: مجلّده معرّف المنتج ولا سجلّ له بعد
      (OWNABLE_ENTITIES.has(keyEntity) &&
        !!keyEntityId &&
        !(await prisma.image.findFirst({ where: { cloudflareImageId: key }, select: { id: true } })) &&
        (await entityBelongsToCaller(req, keyEntity, keyEntityId)));
    if (!owned) {
      res.status(403).json({ success: false, error: 'لا تملك صلاحية هذا الملف' });
      return;
    }

    const head = await r2Service.headObject(key);
    if (!head) {
      res.status(404).json({ success: false, error: 'لم يتم العثور على الملف المرفوع' });
      return;
    }

    const validationError = r2Service.validateVideo(head.contentType, head.size);
    if (validationError) {
      await r2Service.deleteObject(key);
      res.status(400).json({ success: false, error: validationError });
      return;
    }

    const url = r2Service.publicUrlForKey(key);

    await saveMediaRecord(req, {
      url,
      key,
      type: String(type),
      subType: String(subType),
      originalName: originalName ? String(originalName) : undefined,
      mimeType: head.contentType,
      sizeBytes: head.size,
      businessId: id ? String(id) : undefined
    });

    res.json({
      success: true,
      data: { videoUrl: url, url, key, sizeBytes: head.size, mimeType: head.contentType },
      message: 'تم رفع الفيديو بنجاح'
    });
  } catch (error) {
    console.error('❌ Error completing video upload:', error);
    res.status(500).json({ success: false, error: 'تعذّر تأكيد رفع الفيديو' });
  }
};

/**
 * مسار احتياطي: رفع فيديو صغير عبر السيرفر.
 * يُستخدم فقط إن تعذّر الرفع المباشر (مثلاً CORS غير مضبوط على الحاوية بعد).
 */
export const uploadVideoDirect = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    if (!r2Service.isR2Configured()) {
      res.status(503).json({
        success: false,
        error: 'تخزين الوسائط غير مهيأ. راجع متغيرات R2 في إعدادات الخادم.'
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({ success: false, error: 'لم يتم رفع أي ملف' });
      return;
    }

    const { type = 'misc', id, subType = 'video' } = req.body;

    const validationError = r2Service.validateVideo(req.file.mimetype, req.file.size);
    if (validationError) {
      res.status(400).json({ success: false, error: validationError });
      return;
    }

    const entity = getValidEntity(String(type));
    const entityId = id ? String(id) : resolveBusinessId(req) || req.user?.id || 'unknown';

    // ⚠️ معرّفٌ من الطلب يجب أن يخصّ المستدعي — انظر entityBelongsToCaller
    if (id && !(await entityBelongsToCaller(req, entity, entityId))) {
      res.status(403).json({
        success: false,
        error: 'لا تملك صلاحية الرفع لهذا الكيان'
      });
      return;
    }

    const key = r2Service.buildMediaKey({
      entity,
      entityId,
      subType: String(subType),
      kind: 'video',
      originalName: req.file.originalname,
      ext: r2Service.ALLOWED_VIDEO_TYPES[req.file.mimetype]
    });

    const url = await r2Service.putObject({
      key,
      body: req.file.buffer,
      contentType: req.file.mimetype
    });

    await saveMediaRecord(req, {
      url,
      key,
      type: String(type),
      subType: String(subType),
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      businessId: id ? String(id) : undefined
    });

    res.json({
      success: true,
      data: { videoUrl: url, url, key },
      message: 'تم رفع الفيديو بنجاح'
    });
  } catch (error) {
    console.error('❌ Error uploading video:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في رفع الفيديو' });
  }
};
