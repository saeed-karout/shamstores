// backend/src/controllers/storeController.ts

import { orderStatusLabel } from '../utils/orderStatus';
import { Request, Response } from 'express';
import { AuthRequest } from '../types';
import { UserService } from '../services/user.service';
import { describeConnection } from '../services/driverTracking.service';
import prisma from '../services/prisma';
import { changeOrderStatus, respondStockConflict } from '../services/orderStatus.service';
import { auditChanges } from '../services/audit.service';
import { damascusDayStart, getPeriodOrderStats, isStatsPeriod, periodStart } from '../services/orderStats.service';
import { emitOrderRealtimeEvent } from '../realtime/socket';
import { notifyDriversOfOrder } from '../services/driverPush.service';
import { syncReferralStatus } from '../services/affiliate.service';
import { buildImageUpdate, getPublicImages } from '../services/media.service';
import { validatePaymentSettings } from '../services/payment.service';
import { validateLanguageUpdate } from '../services/language.service';
import { validateCurrencyUpdate, resolveCurrencySettings } from '../services/currency.service';
import bcrypt from 'bcrypt';
import r2ImagesService from '../services/r2ImagesService';
import slugify from '../utils/slugify';
import { sanitizeTrackingSettings, publicTracking } from '../services/tracking.service';
import { defaultBusinessSeoSettings, sanitizeSeoSettings, resolveBusinessSeo } from '../services/seo.service';
import { toPublicProduct } from '../services/publicProduct.service';
import { publicCheckoutOptions, applyDepositInput } from '../services/checkoutExtras.service';
import { releaseStockAlerts } from '../services/stockAlert.service';
import { applyUsdPriceInput } from '../services/usdPricing.service';

/** تاريخ التوفّر المتوقّع — نصٌّ فارغ يمسحه، وتاريخٌ غير صالح يُتجاهل */
const parseAvailableAt = (value: unknown): Date | null => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
};
import { shouldShowPlatformBadge } from '../services/branding.service';
import { Prisma } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import { buildBranchSummary, getLinkedBranches } from '../services/businessBranch.service';
import env from '../config/env';
import { renameStorefront } from '../services/storefrontIdentity.service';
import { hasValidOptionPriceDeltas, normalizeOptions } from '../services/productOptions.service';
import { sanitizeDesign } from '../config/storefrontDesign';
import { sanitizeStaffPermissions } from '../config/staffPermissions';
import { getPublicPaymentOptions } from '../services/payment.service';
import { readWholesaleInput } from '../services/wholesale.service';
import { resolveLanguageSettings } from '../services/language.service';
import { sanitizeTags, resolveParent, categoryWithChildren, TaxonomyError } from '../services/catalogTaxonomy.service';

// ==================== دوال مساعدة ====================

const deleteLegacyLocalImage = (imagePath?: string): void => {
  if (!imagePath || /^https?:\/\//i.test(imagePath)) return;
  const cleanPath = imagePath.replace(/^\/+|\/+$/g, '').replace(/^uploads[\\\/]/, '');
  const fullPath = path.join(process.cwd(), 'uploads', cleanPath);
  if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
};

const generateUniqueStoreSlug = async (baseSlug: string, excludeId?: string): Promise<string> => {
  let slug = baseSlug
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  let counter = 1;
  let uniqueSlug = slug;

  while (true) {
    const where: any = {
      OR: [
        { slug: uniqueSlug },
        { subdomain: uniqueSlug },
      ]
    };

    if (excludeId) {
      where.id = { not: excludeId };
    }

    const existing = await prisma.store.findFirst({ where });
    if (!existing) break;

    uniqueSlug = `${slug}-${counter++}`;
  }

  return uniqueSlug;
};

const getStoreId = async (req: AuthRequest): Promise<string | null> => {
  try {
    const storeIdFromParams = req.params.storeId;
    if (storeIdFromParams) {
      if (req.user?.role === 'super_admin') return storeIdFromParams;
      if (req.user?.storeId === storeIdFromParams) return storeIdFromParams;
      if (req.user?.role === 'staff' && req.user?.storeId === storeIdFromParams) return storeIdFromParams;
      if (req.user?.role === 'owner' && req.user?.id) {
        const ownedStore = await prisma.store.findFirst({
          where: { id: storeIdFromParams, userId: req.user.id },
          select: { id: true }
        });
        if (ownedStore) return ownedStore.id;
      }
    }
    if (req.user?.role === 'super_admin') {
      const targetStoreId = req.query.storeId as string || req.body.storeId;
      if (targetStoreId) return targetStoreId;
      const stores = await prisma.store.findMany({ take: 1 });
      return stores.length > 0 ? stores[0].id : null;
    }
    if (req.user?.role === 'owner' && req.user?.id) {
      const targetStoreId = req.query.storeId as string || req.body.storeId;
      if (targetStoreId && targetStoreId !== req.user.storeId) {
        const ownedStore = await prisma.store.findFirst({
          where: { id: targetStoreId, userId: req.user.id },
          select: { id: true }
        });
        if (ownedStore) return ownedStore.id;
      }
    }
    return req.user?.storeId || null;
  } catch (error) {
    console.error('Error in getStoreId:', error);
    return null;
  }
};

// ==================== رفع الصور باستخدام R2 ====================

export const uploadStoreLogo = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    console.log('📸 Upload store logo request received');

    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ success: false, error: 'لم يتم رفع أي ملف' });
      return;
    }

    const store = await prisma.store.findUnique({ where: { id: storeId } });
    if (!store) {
      res.status(404).json({ success: false, error: 'المتجر غير موجود' });
      return;
    }

    // الترتيب مقصود: رفعٌ ثمّ حفظٌ ثمّ حذف القديم — راجع deleteReplacedImage
    const uploadedImage = await r2ImagesService.uploadImage(req.file, {
      entity: 'stores',
      entityId: store.id,
      subType: 'logo'
    });

    await prisma.store.update({
      where: { id: store.id },
      data: { logo: uploadedImage.url }
    });

    await r2ImagesService
      .deleteReplacedImage(store.logo, `stores/${store.id}/`)
      .catch((deleteError) => console.error('Failed to delete old store logo from R2:', deleteError));

    res.json({
      success: true,
      message: 'تم رفع الشعار بنجاح',
      data: { logoUrl: uploadedImage.url, imageId: uploadedImage.id }
    });
  } catch (error) {
    console.error('Error uploading store logo:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في رفع الشعار' });
  }
};

export const uploadStoreCover = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    console.log('📸 Upload store cover request received');

    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ success: false, error: 'لم يتم رفع أي ملف' });
      return;
    }

    const store = await prisma.store.findUnique({ where: { id: storeId } });
    if (!store) {
      res.status(404).json({ success: false, error: 'المتجر غير موجود' });
      return;
    }

    const uploadedImage = await r2ImagesService.uploadImage(req.file, {
      entity: 'stores',
      entityId: store.id,
      subType: 'cover'
    });

    await prisma.store.update({
      where: { id: store.id },
      data: { coverImage: uploadedImage.url }
    });

    await r2ImagesService
      .deleteReplacedImage(store.coverImage, `stores/${store.id}/`)
      .catch((deleteError) => console.error('Failed to delete old store cover from R2:', deleteError));

    res.json({
      success: true,
      message: 'تم رفع صورة الغلاف بنجاح',
      data: { coverUrl: uploadedImage.url, imageId: uploadedImage.id }
    });
  } catch (error) {
    console.error('Error uploading store cover:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في رفع صورة الغلاف' });
  }
};

export const removeStoreLogo = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    const store = await prisma.store.findUnique({ where: { id: storeId } });
    if (!store) {
      res.status(404).json({ success: false, error: 'المتجر غير موجود' });
      return;
    }

    if (store.logo) {
      await r2ImagesService.deleteImageByUrl(store.logo);
    }

    await prisma.store.update({
      where: { id: store.id },
      data: { logo: null }
    });

    res.json({ success: true, message: 'تم إزالة الشعار بنجاح' });
  } catch (error) {
    console.error('Error removing store logo:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إزالة الشعار' });
  }
};

export const removeStoreCover = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    const store = await prisma.store.findUnique({ where: { id: storeId } });
    if (!store) {
      res.status(404).json({ success: false, error: 'المتجر غير موجود' });
      return;
    }

    if (store.coverImage) {
      await r2ImagesService.deleteImageByUrl(store.coverImage);
    }

    await prisma.store.update({
      where: { id: store.id },
      data: { coverImage: null }
    });

    res.json({ success: true, message: 'تم إزالة صورة الغلاف بنجاح' });
  } catch (error) {
    console.error('Error removing store cover:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إزالة صورة الغلاف' });
  }
};

// ==================== ملف المتجر ====================

export const getProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const store = await prisma.store.findUnique({ 
      where: { id: storeId },
      include: { plan: true }
    });
    if (!store) {
      res.status(404).json({ success: false, error: 'المتجر غير موجود' });
      return;
    }
    const linkedBranches = await getLinkedBranches('store', store.userId, store.id);
    res.json({
      success: true,
      data: {
        ...store,
        linkedBranches,
        // صفحة الإعدادات تقرأ من هنا لا من `/store/settings` — وغيابه كان
        // يجعلها تقول «لم تضبط الإدارة سعر الصرف» وهو مضبوط، فيُخفى
        // الدولار عن تاجرٍ يحقّ له تفعيله
        currencySettings: await resolveCurrencySettings(store),
        ...buildBranchSummary(store)
      }
    });
  } catch (error) {
    console.error('Error getting store profile:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب بيانات المتجر' });
  }
};

// ==================== دوال الفروع ====================

// جلب جميع منتجات الفروع المرتبطة
export const getAllBranchesProducts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    const store = await prisma.store.findUnique({ where: { id: storeId } });
    if (!store) {
      res.status(404).json({ success: false, error: 'المتجر غير موجود' });
      return;
    }

    const linkedStores = await prisma.store.findMany({
      where: { userId: store.userId, id: { not: storeId } }
    });

    const allProducts: any[] = [];

    const currentProducts = await prisma.product.findMany({
      where: { storeId, isAvailable: true }
    });
    allProducts.push(...currentProducts.map(p => ({ ...p, branchName: store.name, branchId: store.id })));

    for (const branch of linkedStores) {
      const products = await prisma.product.findMany({
        where: { storeId: branch.id, isAvailable: true }
      });
      allProducts.push(...products.map(p => ({ ...p, branchName: branch.name, branchId: branch.id })));
    }

    res.json({ success: true, products: allProducts });
  } catch (error) {
    console.error('Error fetching all branches products:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب المنتجات' });
  }
};

// تحديث إعداد عرض جميع المنتجات
export const updateShowAllBranchesProducts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    const { showAllBranchesProducts } = req.body;
    
    const updatedStore = await prisma.store.update({
      where: { id: storeId },
      data: { showAllBranchesProducts: showAllBranchesProducts === true }
    });

    res.json({ success: true, data: { showAllBranchesProducts: updatedStore.showAllBranchesProducts } });
  } catch (error) {
    console.error('Error updating show all branches products:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث الإعداد' });
  }
};

// إنشاء فرع جديد
export const createStoreBranch = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parentStoreId = await getStoreId(req);
    if (!parentStoreId) {
      res.status(400).json({ success: false, error: 'معرف المتجر الرئيسي غير موجود' });
      return;
    }

    const parentStore = await prisma.store.findUnique({ where: { id: parentStoreId } });
    if (!parentStore) {
      res.status(404).json({ success: false, error: 'المتجر الرئيسي غير موجود' });
      return;
    }

    const { name, email, password, phone } = req.body;
    
    if (!name || !name.trim()) {
      res.status(400).json({ success: false, error: 'اسم الفرع مطلوب' });
      return;
    }

    if (!email || !email.trim()) {
      res.status(400).json({ success: false, error: 'البريد الإلكتروني مطلوب' });
      return;
    }

    if (!password || !password.trim()) {
      res.status(400).json({ success: false, error: 'كلمة المرور مطلوبة' });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({ success: false, error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
      return;
    }

    const existingUser = await UserService.findByEmail(email.trim());
    if (existingUser) {
      res.status(400).json({ success: false, error: 'البريد الإلكتروني مستخدم بالفعل' });
      return;
    }

    const currentStore = await prisma.store.findUnique({
      where: { id: parentStoreId },
      include: { plan: true }
    });

    if (!currentStore) {
      res.status(404).json({ success: false, error: 'المتجر الرئيسي غير موجود' });
      return;
    }

    const ownerUserId = currentStore.userId;
    if (!ownerUserId) {
      res.status(400).json({ success: false, error: 'لا يمكن تحديد مالك المتجر' });
      return;
    }

    const currentPlanLimit = currentStore.plan?.maxStores ?? 1;
    const currentBranchesCount = await prisma.store.count({ where: { userId: ownerUserId } });

    if (currentBranchesCount >= currentPlanLimit) {
      res.status(403).json({
        success: false,
        error: `الخطة الحالية تسمح بإنشاء ${currentPlanLimit} فرع فقط. يرجى الترقية لإضافة فرع جديد`,
        requiresUpgrade: true,
        limitType: 'maxStores',
        current: currentBranchesCount,
        limit: currentPlanLimit
      });
      return;
    }

    const baseSlug = slugify(name);
    const slug = await generateUniqueStoreSlug(baseSlug);
    const subdomain = await generateUniqueStoreSlug(baseSlug);
    const hashedPassword = await bcrypt.hash(password, 10);

    const branchUser = await prisma.user.create({
      data: {
        name: name.trim(),
        email: email.trim(),
        password: hashedPassword,
        phone: phone || null,
        role: 'owner',
        isEmailVerified: true,
      }
    });

    const branchStore = await prisma.store.create({
      data: {
        name: name.trim(),
        slug,
        subdomain,
        email: email.trim(),
        phone: phone || null,
        userId: branchUser.id,
        planId: currentStore.planId,
        description: currentStore.description,
        logo: currentStore.logo,
        coverImage: currentStore.coverImage,
        allProductsImage: currentStore.allProductsImage,
        seoSettings: defaultBusinessSeoSettings({
          name: name.trim(),
          description: currentStore.description,
          logo: currentStore.logo,
          coverImage: currentStore.coverImage
        }),
        primaryColor: currentStore.primaryColor,
        secondaryColor: currentStore.secondaryColor,
        backgroundColor: currentStore.backgroundColor,
        textColor: currentStore.textColor,
        cardColor: currentStore.cardColor,
        surfaceColor: currentStore.surfaceColor,
        mutedColor: currentStore.mutedColor,
        accentColor: currentStore.accentColor,
        fontFamily: currentStore.fontFamily,
        isActive: true
      }
    });

    await prisma.user.update({
      where: { id: branchUser.id },
      data: { storeId: branchStore.id }
    });

    res.status(201).json({
      success: true,
      message: 'تم إنشاء الفرع بنجاح',
      data: branchStore
    });
  } catch (error) {
    if (error instanceof Error && (error as any)?.code === 'P2002') {
      res.status(409).json({
        success: false,
        error: 'لا يمكن إنشاء فرع جديد قبل إزالة قيد التفرد من قاعدة البيانات',
      });
      return;
    }
    console.error('Error creating store branch:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إنشاء الفرع' });
  }
};

export const updateProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const { 
      name, email, phone, address, description, 
      primaryColor, secondaryColor, 
      backgroundColor, cardColor, surfaceColor,
      textColor, mutedColor, accentColor, fontFamily,
      latitude, longitude, timezone, currency, language,
      whatsapp, instagram, facebook, tiktok,
      deliverySettings, paymentSettings, notificationSettings, enabledLanguages,
      enabledCurrencies, pwaShortName, pwaPromptMessage, openingHours, nameEn, descriptionEn, storefrontDesign, seoSettings, trackingSettings,
      allProductsImage, isActive
    } = req.body;
    
    console.log('🎨 Updating store colors:', {
      primaryColor, secondaryColor,
      backgroundColor, cardColor, surfaceColor,
      textColor, mutedColor, accentColor,
      fontFamily
    });
    
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (phone !== undefined) updateData.phone = phone;
    if (address !== undefined) updateData.address = address;
    if (description !== undefined) updateData.description = description;
    if (descriptionEn !== undefined) updateData.descriptionEn = descriptionEn || null;
    if (allProductsImage !== undefined) {
      updateData.allProductsImage = String(allProductsImage || '').trim().slice(0, 191) || null;
    }
    
    if (primaryColor !== undefined) updateData.primaryColor = primaryColor;
    if (secondaryColor !== undefined) updateData.secondaryColor = secondaryColor;
    if (backgroundColor !== undefined) updateData.backgroundColor = backgroundColor;
    if (cardColor !== undefined) updateData.cardColor = cardColor;
    if (surfaceColor !== undefined) updateData.surfaceColor = surfaceColor;
    if (textColor !== undefined) updateData.textColor = textColor;
    if (mutedColor !== undefined) updateData.mutedColor = mutedColor;
    if (accentColor !== undefined) updateData.accentColor = accentColor;
    // شكل الواجهة يمرّ بمنقٍّ لا مباشرةً: العمود JSON، وما لا يُفحص يُحفظ
    if (storefrontDesign !== undefined) updateData.storefrontDesign = sanitizeDesign(storefrontDesign);
    // الاسم والوصف بالإنجليزية — الفراغ يُخزَّن `null` لا نصّاً فارغاً،
    // فيرتدّ العرض إلى العربية بدل أن يُظهر سطراً خالياً
    if (nameEn !== undefined) updateData.nameEn = String(nameEn || '').trim() || null;
    if (descriptionEn !== undefined) {
      updateData.descriptionEn = String(descriptionEn || '').trim() || null;
    }
    // الاسم القصير: الفراغ يعني «عُد إلى الاسم الكامل» لا نصّاً فارغاً —
    // وإلا ظهرت الأيقونة بلا اسم على شاشة الزبون
    if (pwaShortName !== undefined) {
      const trimmed = String(pwaShortName || '').trim().slice(0, 24);
      updateData.pwaShortName = trimmed || null;
    }
    if (pwaPromptMessage !== undefined) {
      updateData.pwaPromptMessage = String(pwaPromptMessage || '').trim().slice(0, 280) || null;
    }
    if (openingHours !== undefined) updateData.openingHours = openingHours;
    // إعدادات البحث تمرّ بمنقٍّ: تُحقن في `<head>` كل صفحةٍ من الواجهة
    if (seoSettings !== undefined) updateData.seoSettings = sanitizeSeoSettings(seoSettings) ?? Prisma.DbNull;
    // معرّفات البكسل تُفحص بصيغتها — معرّفٌ ناقص يُرفض برسالةٍ لا يُحفظ صامتاً
    if (trackingSettings !== undefined) {
      const tracking = sanitizeTrackingSettings(trackingSettings);
      if ('error' in tracking) {
        res.status(400).json({ success: false, error: tracking.error });
        return;
      }
      updateData.trackingSettings = tracking.value ?? Prisma.DbNull;
    }
    if (fontFamily !== undefined) updateData.fontFamily = fontFamily;
    
    if (latitude !== undefined) updateData.latitude = latitude ? parseFloat(latitude) : null;
    if (longitude !== undefined) updateData.longitude = longitude ? parseFloat(longitude) : null;
    if (timezone !== undefined) updateData.timezone = timezone;
    // الأسعار تُخزَّن بالليرة؛ هذا الحقل عملة **العرض** لا التخزين.
    //
    // التاجر يختار ما يُعرض: الليرة وحدها، أو الدولار وحده، أو الاثنين
    // ويترك الزبون يبدّل — وهي الحاجة الفعلية في سوقٍ يتعامل الناس فيه
    // بالعملتين معاً.
    if (currency !== undefined || enabledCurrencies !== undefined) {
      const currentCurrencies = await prisma.store.findUnique({
        where: { id: storeId },
        select: { enabledCurrencies: true }
      });
      const currencyResult = await validateCurrencyUpdate({
        defaultCurrency: currency,
        enabledCurrencies: enabledCurrencies ?? currentCurrencies?.enabledCurrencies
      });
      if (!currencyResult.ok) {
        res.status(400).json({
          success: false,
          error: currencyResult.error,
          needsExchangeRate: currencyResult.needsExchangeRate === true
        });
        return;
      }
      updateData.currency = currencyResult.defaultCurrency;
      updateData.enabledCurrencies = currencyResult.enabledCurrencies;
    }
    if (language !== undefined || enabledLanguages !== undefined) {
      const existingStore = await prisma.store.findUnique({
        where: { id: storeId },
        select: { enabledLanguages: true }
      });
      const languageResult = await validateLanguageUpdate(storeId, 'store', {
        defaultLanguage: language,
        enabledLanguages: enabledLanguages ?? existingStore?.enabledLanguages
      });
      if (!languageResult.ok) {
        res.status(languageResult.requiresUpgrade ? 403 : 400).json({
          success: false,
          error: languageResult.error,
          requiresUpgrade: languageResult.requiresUpgrade === true
        });
        return;
      }
      updateData.language = languageResult.defaultLanguage;
      updateData.enabledLanguages = languageResult.enabledLanguages;
    }
    if (whatsapp !== undefined) updateData.whatsapp = whatsapp;
    if (instagram !== undefined) updateData.instagram = instagram;
    if (facebook !== undefined) updateData.facebook = facebook;
    if (tiktok !== undefined) updateData.tiktok = tiktok;
    if (deliverySettings !== undefined) updateData.deliverySettings = deliverySettings;
    if (paymentSettings !== undefined) {
      const paymentResult = validatePaymentSettings(paymentSettings);
      if (!paymentResult.ok) {
        res.status(400).json({ success: false, error: paymentResult.error });
        return;
      }
      updateData.paymentSettings = paymentResult.value;
    }
    if (notificationSettings !== undefined) updateData.notificationSettings = notificationSettings;
    if (isActive !== undefined && req.user?.role === 'super_admin') updateData.isActive = isActive;

    // اسم الواجهة يُغيَّر بمسار خاص لا ضمن حقول التحديث العامة: يحتاج
    // تحقّقاً وفحص تفرّد وإبطال ذاكرة النطاقات. قبوله هنا وتمريره إلى
    // prisma.update مباشرةً كان سيتجاوز ذلك كله.
    //
    // وتجاهله بصمت — وهو ما كان يحدث — أسوأ: التاجر يرسل slug جديداً
    // ويصله «تم التحديث بنجاح» ومعه الاسم القديم.
    const handleInput = req.body?.slug ?? req.body?.subdomain;
    if (handleInput !== undefined) {
      const renamed = await renameStorefront('store', storeId, handleInput);
      if (!renamed.ok) {
        res.status(renamed.status || 400).json({ success: false, error: renamed.error });
        return;
      }
    }

    const currentStore = await prisma.store.findUnique({
      where: { id: storeId },
      // `paymentSettings` لسجلّ التدقيق: رقم المحفظة يُبدَّل من هنا أيضاً
      select: { name: true, phone: true, address: true, description: true, slug: true, paymentSettings: true }
    });
    const setupName = String(updateData.name ?? currentStore?.name ?? '').trim();
    const setupPhone = String(updateData.phone ?? currentStore?.phone ?? '').trim();
    const setupAddress = String(updateData.address ?? currentStore?.address ?? '').trim();
    const setupDescription = String(updateData.description ?? currentStore?.description ?? '').trim();
    const setupSlug = String(handleInput ?? currentStore?.slug ?? '').trim();
    updateData.setupCompleted = Boolean(setupName && setupPhone && setupAddress && setupDescription && setupSlug);

    const updatedStore = await prisma.store.update({ 
      where: { id: storeId }, 
      data: updateData,
      include: { plan: true }
    });
    auditChanges(req, { businessType: 'store', businessId: storeId, action: 'payment_settings.update', entityType: 'store', entityId: storeId }, currentStore, updatedStore, ['paymentSettings']);

    const linkedBranches = await getLinkedBranches('store', updatedStore.userId, updatedStore.id);
    
    console.log('✅ Store updated with colors:', {
      primaryColor: updatedStore.primaryColor,
      backgroundColor: updatedStore.backgroundColor,
      cardColor: updatedStore.cardColor
    });
    
    res.json({ success: true, message: 'تم تحديث المتجر بنجاح', data: { ...updatedStore, linkedBranches, ...buildBranchSummary(updatedStore) } });
  } catch (error) {
    console.error('Error updating store profile:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث المتجر' });
  }
};

// ==================== المنتجات ====================

export const getProducts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    // بترتيب التاجر ثمّ بالأحدث.
    //
    // **الثاني ليس زخرفة:** المنتجات التي لم تُرتَّب بعد كلّها
    // `sortOrder = 0`، فالفرز بالأوّل وحده يعطيها ترتيباً تُقرّره القاعدة
    // ويتبدّل بين نداءَين. والأحدثُ فاصلاً يُبقي القائمة كما اعتادها
    // التاجر حتى يسحب أوّل منتج.
    //
    // وكان الفرز بالتاريخ وحده — أي أن السحب لم يكن له أثرٌ يُرى هنا حتى
    // لو حُفظ، لأن الشاشة تُعيد رسم القائمة بترتيبٍ آخر.
    const products = await prisma.product.findMany({
      where: { storeId },
      include: { category: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
    res.json({ success: true, data: products });
  } catch (error) {
    console.error('Error getting products:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب المنتجات' });
  }
};

export const getProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const product = await prisma.product.findFirst({ 
      where: { id, storeId },
      include: { category: true }
    });
    if (!product) {
      res.status(404).json({ success: false, error: 'المنتج غير موجود' });
      return;
    }
    res.json({ success: true, data: product });
  } catch (error) {
    console.error('Error getting product:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب المنتج' });
  }
};

/**
 * هل هذا خطأ تعارضٍ على رمز المنتج؟
 *
 * التفرّد صار `@@unique([storeId, sku])` — أي داخل المتجر وحده. فالتعارض
 * الآن يعني أن **للتاجر نفسه** منتجاً بهذا الرمز، وهو خطأٌ يستطيع إصلاحه
 * لأنه يرى الطرفين. لكن السكوت عنه بـ«حدث خطأ» ٥٠٠ كان يتركه يجرّب ويعيد
 * بلا أن يعرف السبب.
 */
const isSkuConflict = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: string }).code === 'P2002' &&
  JSON.stringify((error as { meta?: unknown }).meta ?? '').includes('sku');

export const createProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const { name, nameEn, sku, description, descriptionEn, price, cost, stock, imageUrl, categoryId, isAvailable, unit, originalPrice, isPopular, tags, comingSoon, availableAt } = req.body;
    
    if (!name) {
      res.status(400).json({ success: false, error: 'اسم المنتج مطلوب' });
      return;
    }
    if (!sku) {
      res.status(400).json({ success: false, error: 'SKU مطلوب' });
      return;
    }
    if (!price || price <= 0) {
      res.status(400).json({ success: false, error: 'سعر المنتج مطلوب ويجب أن يكون أكبر من 0' });
      return;
    }
    if (!hasValidOptionPriceDeltas(req.body?.options)) {
      res.status(400).json({ success: false, error: 'فرق سعر الخيارات يجب أن يكون رقماً محدوداً' });
      return;
    }
    
    // متجرٌ يسعّر بالدولار: `price` يُحسب على الخادم من `priceUsd`
    const usdPricing: Record<string, any> = {};
    const usdCheck = await applyUsdPriceInput('store', storeId, req.body, usdPricing);
    if (usdCheck.error) {
      res.status(400).json({ success: false, error: usdCheck.error });
      return;
    }

    // سعر الجملة: شريحة كمية واحدة — services/wholesale.service.ts
    const wholesale = readWholesaleInput(req.body);
    if (wholesale.ok === false) {
      res.status(400).json({ success: false, error: wholesale.error });
      return;
    }

    // العربون: نسبة أو مبلغ لكل قطعة — يُتحقَّق منه هنا ويُحسب عند الطلب
    const deposit: Record<string, any> = {};
    const depositError = applyDepositInput(req.body, deposit);
    if (depositError) {
      res.status(400).json({ success: false, error: depositError });
      return;
    }

    const product = await prisma.product.create({
      data: {
        ...deposit,
        comingSoon: comingSoon === true,
        availableAt: parseAvailableAt(availableAt),
        storeId,
        name,
        nameEn: nameEn || null,
        sku,
        description: description || null,
        descriptionEn: descriptionEn || null,
        seoTitle: String(req.body?.seoTitle || '').trim().slice(0, 90) || null,
        price: parseFloat(price),
        cost: cost ? parseFloat(cost) : null,
        stock: stock || 0,
        imageUrl: imageUrl || null,
        categoryId: categoryId || null,
        isAvailable: isAvailable !== false,
        unit: unit || 'piece',
        reservedStock: 0,
        minStockLevel: 5,
        // احفظ القيمة كما أدخلها التاجر؛ صلاحية عرض الخصم تُحسم عند العرض،
        // ولا نمسح قيمةً تشخيصية لمجرد أنها أقل من السعر الحالي.
        originalPrice:
          originalPrice === null || originalPrice === undefined || originalPrice === ''
            ? null
            : Number.isFinite(Number(originalPrice))
              ? Number(originalPrice)
              : null,
        isPopular: isPopular === true,
        // الوسوم تُنقّى: تُطبَّع وتُزال تكراراتها ويُحدّ عددها
        tags: sanitizeTags(tags),
        // الخيارات تُطبَّع عند الحفظ لا عند القراءة: شكل فاسد في قاعدة
        // البيانات يظهر لاحقاً في واجهة الزبون لا في شاشة التاجر
        options: normalizeOptions(req.body?.options) as any,
        // الصور تمرّ بالتطبيع دائماً، فلا يتباعد الغلاف عن المصفوفة
        ...(buildImageUpdate(req.body, 'imageUrl') || {}),
        ...usdPricing,
        ...(wholesale.data || {})
      },
      include: { category: true }
    });
    
    res.status(201).json({ success: true, message: 'تم إنشاء المنتج بنجاح', data: product });
  } catch (error) {
    if (isSkuConflict(error)) {
      res.status(409).json({
        success: false,
        error: 'لديك منتج آخر بنفس رمز المنتج (SKU). لكل منتج رمزٌ واحد داخل متجرك.'
      });
      return;
    }
    console.error('Error creating product:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إنشاء المنتج' });
  }
};

export const updateProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const product = await prisma.product.findFirst({ where: { id, storeId } });
    if (!product) {
      res.status(404).json({ success: false, error: 'المنتج غير موجود' });
      return;
    }
    if (req.body?.options !== undefined && !hasValidOptionPriceDeltas(req.body.options)) {
      res.status(400).json({ success: false, error: 'فرق سعر الخيارات يجب أن يكون رقماً محدوداً' });
      return;
    }
    
    const { name, nameEn, sku, description, descriptionEn, price, cost, stock, imageUrl, categoryId, isAvailable, unit, originalPrice, isPopular, tags, comingSoon, availableAt } = req.body;
    
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (nameEn !== undefined) updateData.nameEn = nameEn;
    if (sku !== undefined) updateData.sku = sku;
    if (description !== undefined) updateData.description = description;
    // الوصف الإنجليزي كان يُرسَل من النموذج ويُهمَل هنا — فيضيع بعد أوّل تعديل
    if (descriptionEn !== undefined) updateData.descriptionEn = descriptionEn || null;
    if (req.body?.seoTitle !== undefined) updateData.seoTitle = String(req.body.seoTitle || '').trim().slice(0, 90) || null;
    if (price !== undefined) updateData.price = parseFloat(price);
    if (cost !== undefined) updateData.cost = cost ? parseFloat(cost) : null;
    if (stock !== undefined) updateData.stock = stock;
    if (imageUrl !== undefined) updateData.imageUrl = imageUrl;
    // «بدون فئة» يصل نصّاً فارغاً — والفارغ مفتاحٌ أجنبيّ لا وجود له فيرتدّ الحفظ ٥٠٠
    if (categoryId !== undefined) updateData.categoryId = categoryId || null;
    if (isAvailable !== undefined) updateData.isAvailable = isAvailable;
    if (unit !== undefined) updateData.unit = unit;
    if (tags !== undefined) updateData.tags = sanitizeTags(tags);
    // «قريباً»: يُعرض ولا يُطلب — وموعده اختياريّ، والفراغ يمسحه
    if (comingSoon !== undefined) updateData.comingSoon = comingSoon === true;
    if (availableAt !== undefined) updateData.availableAt = parseAvailableAt(availableAt);
    

    // null يعني أن الطلب لم يمسّ الصور — لا نمحو صوراً قائمة لأن التاجر
    // عدّل السعر وحده.
    if (originalPrice !== undefined) {
      const before =
        originalPrice === null || originalPrice === ''
          ? null
          : Number(originalPrice);
      updateData.originalPrice = before !== null && Number.isFinite(before) ? before : null;
    }
    if (isPopular !== undefined) updateData.isPopular = isPopular === true;
    if (req.body?.options !== undefined) updateData.options = normalizeOptions(req.body.options) as any;
    const depositError = applyDepositInput(req.body, updateData);
    if (depositError) {
      res.status(400).json({ success: false, error: depositError });
      return;
    }
    const wholesaleUpdate = readWholesaleInput(req.body);
    if (wholesaleUpdate.ok === false) {
      res.status(400).json({ success: false, error: wholesaleUpdate.error });
      return;
    }
    if (wholesaleUpdate.data) Object.assign(updateData, wholesaleUpdate.data);

    const imageUpdate = buildImageUpdate(req.body, 'imageUrl');
    if (imageUpdate) Object.assign(updateData, imageUpdate);

    // بعد حقول الليرة عمداً: في وضع الدولار يكتب السعر المحسوب فوق المُرسَل
    const usdCheck = await applyUsdPriceInput('store', product.storeId, req.body, updateData);
    if (usdCheck.error) {
      res.status(400).json({ success: false, error: usdCheck.error });
      return;
    }

    const updatedProduct = await prisma.product.update({ 
      where: { id }, 
      data: updateData,
      include: { category: true }
    });
    auditChanges(req, { businessType: 'store', businessId: storeId, action: 'product.update', entityType: 'product', entityId: id }, product, updatedProduct, ['price', 'originalPrice', 'cost', 'priceUsd', 'originalPriceUsd', 'wholesalePrice', 'isAvailable']);
    
    // عاد المنتج (كميّةٌ جديدة أو انتهى «قريباً»)؟ يُبلَّغ من ينتظره — بلا
    // انتظار: الإشعار والبريد لا يؤخّران حفظ التاجر
    releaseStockAlerts(id).catch(() => undefined);

    res.json({ success: true, message: 'تم تحديث المنتج بنجاح', data: updatedProduct });
  } catch (error) {
    if (isSkuConflict(error)) {
      res.status(409).json({
        success: false,
        error: 'لديك منتج آخر بنفس رمز المنتج (SKU). لكل منتج رمزٌ واحد داخل متجرك.'
      });
      return;
    }
    console.error('Error updating product:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث المنتج' });
  }
};

export const deleteProduct = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const product = await prisma.product.findFirst({ where: { id, storeId } });
    if (!product) {
      res.status(404).json({ success: false, error: 'المنتج غير موجود' });
      return;
    }
    
    await prisma.product.delete({ where: { id } });
    
    res.json({ success: true, message: 'تم حذف المنتج بنجاح' });
  } catch (error) {
    console.error('Error deleting product:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في حذف المنتج' });
  }
};

// ==================== الفئات ====================

export const getCategories = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const categories = await prisma.category.findMany({ 
      where: { storeId, isActive: true }, 
      include: { products: { take: 5 } },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] 
    });
    res.json({ success: true, data: categories });
  } catch (error) {
    console.error('Error getting categories:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الفئات' });
  }
};

export const getCategory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const category = await prisma.category.findFirst({ 
      where: { id, storeId },
      include: { products: true }
    });
    if (!category) {
      res.status(404).json({ success: false, error: 'الفئة غير موجودة' });
      return;
    }
    res.json({ success: true, data: category });
  } catch (error) {
    console.error('Error getting category:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الفئة' });
  }
};

/**
 * ترتيب المنتجات أو التصنيفات بالسحب.
 *
 * **الرقم يُشتقّ من الموضع ولا يُرسَل:** لو أرسلت الواجهة `sortOrder` لكل
 * عنصر لاختلفت الأرقام بين متصفّحَين يسحبان معاً، وظهر عنصران في نفس
 * الموضع. أمّا قائمة المعرّفات فتصف الترتيب النهائيّ وحده، والخادم يرقّمها.
 *
 * **وكل معرّفٍ يُتحقَّق أنه لهذا المتجر:** بلا ذلك يستطيع تاجرٌ أن يرسل
 * معرّف منتجٍ لمتجرٍ آخر فيُعاد ترتيبه عنده.
 *
 * **والكتابة في معاملةٍ واحدة:** ترتيبٌ نصفه محفوظ أسوأ من ترتيبٍ لم يُحفظ.
 */
const reorderRows = async (
  req: AuthRequest,
  res: Response,
  table: 'product' | 'category',
  field: 'sortOrder' | 'position'
): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    const ids: unknown = req.body?.ids;
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string')) {
      res.status(400).json({ success: false, error: 'أرسل قائمة المعرّفات بالترتيب المطلوب' });
      return;
    }

    // حدٌّ أعلى: قائمةٌ بمئة ألف معرّف تعني مئة ألف كتابة في معاملةٍ واحدة
    if (ids.length > 2000) {
      res.status(400).json({ success: false, error: 'القائمة أطول من أن تُرتَّب دفعةً واحدة' });
      return;
    }

    const delegate: any = table === 'product' ? prisma.product : prisma.category;
    const owned = await delegate.findMany({
      where: { id: { in: ids as string[] }, storeId },
      select: { id: true }
    });

    if (owned.length !== ids.length) {
      res.status(403).json({ success: false, error: 'بعض العناصر ليست في متجرك' });
      return;
    }

    await prisma.$transaction(
      (ids as string[]).map((id, index) =>
        delegate.update({ where: { id }, data: { [field]: index } })
      )
    );

    res.json({ success: true, message: 'حُفظ الترتيب', data: { count: ids.length } });
  } catch (error) {
    console.error(`reorder ${table} failed:`, error);
    res.status(500).json({ success: false, error: 'تعذّر حفظ الترتيب' });
  }
};

export const reorderProducts = (req: AuthRequest, res: Response): Promise<void> =>
  reorderRows(req, res, 'product', 'sortOrder');

export const reorderCategories = (req: AuthRequest, res: Response): Promise<void> =>
  reorderRows(req, res, 'category', 'position');

export const createCategory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const { name, nameEn, description, descriptionEn, image, position, parentId } = req.body;
    if (!name) {
      res.status(400).json({ success: false, error: 'اسم الفئة مطلوب' });
      return;
    }
    
    const category = await prisma.category.create({
      data: {
        storeId,
        name,
        nameEn: nameEn || null,
        description: description || null,
        descriptionEn: descriptionEn || null,
        image: image || null,
        position: position || 0,
        // الأب يمرّ بالتحقّق: نفس النشاط، ومستويان لا ثلاثة
        parentId: await resolveParent({ parentId: parentId || null, storeId }),
        isActive: true
      }
    });
    
    res.status(201).json({ success: true, message: 'تم إنشاء الفئة بنجاح', data: category });
  } catch (error) {
    // خطأ الشجرة سببٌ يفهمه التاجر لا عطلٌ في الخادم
    if (error instanceof TaxonomyError) {
      res.status(400).json({ success: false, error: error.message });
      return;
    }
    console.error('Error creating category:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إنشاء الفئة' });
  }
};

export const updateCategory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const category = await prisma.category.findFirst({ where: { id, storeId } });
    if (!category) {
      res.status(404).json({ success: false, error: 'الفئة غير موجودة' });
      return;
    }
    
    const { name, nameEn, description, descriptionEn, image, position, isActive, parentId } = req.body;
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (nameEn !== undefined) updateData.nameEn = nameEn || null;
    if (description !== undefined) updateData.description = description || null;
    if (descriptionEn !== undefined) updateData.descriptionEn = descriptionEn || null;
    if (image !== undefined) updateData.image = image || null;
    if (position !== undefined) updateData.position = position;
    if (isActive !== undefined) updateData.isActive = isActive;
    if (parentId !== undefined) {
      updateData.parentId = await resolveParent({
        categoryId: id,
        parentId: parentId || null,
        storeId
      });
    }
    
    const updatedCategory = await prisma.category.update({ where: { id }, data: updateData });
    
    res.json({ success: true, message: 'تم تحديث الفئة بنجاح', data: updatedCategory });
  } catch (error) {
    // خطأ الشجرة سببٌ يفهمه التاجر لا عطلٌ في الخادم
    if (error instanceof TaxonomyError) {
      res.status(400).json({ success: false, error: error.message });
      return;
    }
    console.error('Error updating category:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث الفئة' });
  }
};

export const deleteCategory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const category = await prisma.category.findFirst({ where: { id, storeId } });
    if (!category) {
      res.status(404).json({ success: false, error: 'الفئة غير موجودة' });
      return;
    }
    
    const productsCount = await prisma.product.count({ where: { categoryId: id, storeId } });
    if (productsCount > 0) {
      res.status(400).json({ success: false, error: `لا يمكن حذف الفئة لأنها تحتوي على ${productsCount} منتج` });
      return;
    }
    
    await prisma.category.delete({ where: { id } });
    
    res.json({ success: true, message: 'تم حذف الفئة بنجاح' });
  } catch (error) {
    console.error('Error deleting category:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في حذف الفئة' });
  }
};

// ==================== المخزون ====================

export const getInventoryStats = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const products = await prisma.product.findMany({ where: { storeId } });
    
    const lowStockThreshold = 10;
    const lowStock = products.filter(p => p.stock <= lowStockThreshold && p.stock > 0).length;
    const outOfStock = products.filter(p => p.stock === 0).length;
    const totalStock = products.reduce((sum, p) => sum + (p.stock || 0), 0);
    const totalValue = products.reduce((sum, p) => sum + ((Number(p.price) || 0) * (p.stock || 0)), 0);
    
    res.json({
      success: true,
      data: {
        totalProducts: products.length,
        lowStock,
        outOfStock,
        totalStock,
        totalValue,
        lowStockThreshold
      }
    });
  } catch (error) {
    console.error('Error getting inventory stats:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب إحصائيات المخزون' });
  }
};

export const updateInventory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { productId } = req.params;
    const { quantity, type = 'set', reason } = req.body;
    
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    if (quantity === undefined || quantity < 0) {
      res.status(400).json({ success: false, error: 'الكمية مطلوبة ويجب أن تكون أكبر من أو تساوي 0' });
      return;
    }
    
    const product = await prisma.product.findFirst({ where: { id: productId, storeId } });
    if (!product) {
      res.status(404).json({ success: false, error: 'المنتج غير موجود' });
      return;
    }
    
    let oldStock = product.stock;
    let newStock = oldStock;
    switch (type) {
      case 'add': newStock = oldStock + quantity; break;
      case 'subtract': newStock = Math.max(0, oldStock - quantity); break;
      case 'set': newStock = quantity; break;
      default: newStock = quantity;
    }
    
    const updatedProduct = await prisma.product.update({ 
      where: { id: productId }, 
      data: { stock: newStock, isAvailable: newStock > 0 } 
    });
    
    if (newStock !== oldStock) {
      await prisma.inventoryMovement.create({
        data: {
          productId: productId,
          quantity: newStock - oldStock,
          type: 'adjustment',
          reason: reason || `تعديل المخزون من ${oldStock} إلى ${newStock}`,
          referenceType: 'adjustment'
        }
      });
    }
    
    res.json({ 
      success: true, 
      message: 'تم تحديث المخزون بنجاح', 
      data: { productId, oldStock, newStock, difference: newStock - oldStock } 
    });
  } catch (error) {
    console.error('Error updating inventory:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث المخزون' });
  }
};

// ==================== طلبات المتجر ====================

export const getStoreOrders = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const { status, limit = 50, page = 1 } = req.query;
    const offset = (Number(page) - 1) * Number(limit);
    
    const where: any = { storeId };
    if (status && status !== 'all') where.status = status;
    
    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        // ⚠️ كان `take: 5` على العناصر: طلبٌ بثمانية أصناف يصل بخمسة،
        // فيقرأ التاجر عدداً خاطئاً ويجهّز طلباً ناقصاً. لا حدّ هنا —
        // الحدّ على الطلبات لا على أصناف الطلب الواحد.
        include: {
          items: { include: { product: { select: { name: true, imageUrl: true } } } },
          // الاسم والهاتف لا السجلّ كلّه: فيه كلمة مرور الزبون المشفّرة ورموز أجهزته
          creator: { select: { id: true, name: true, phone: true } }
        },
        orderBy: { createdAt: 'desc' },
        take: Number(limit),
        skip: offset
      }),
      prisma.order.count({ where })
    ]);

    // العلاقة اسمها `items` في المخطط، والواجهة تقرأ `orderItems` — وهو
    // الاسم الذي تستعمله بقية المسارات. الاسمان معاً حتى لا ينكسر أيّهما.
    const shaped = orders.map((order) => ({ ...order, orderItems: order.items }));

    res.json({ 
      success: true, 
      data: shaped,
      pagination: { page: Number(page), limit: Number(limit), total, pages: Math.ceil(total / Number(limit)) }
    });
  } catch (error) {
    console.error('Error getting store orders:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الطلبات' });
  }
};

export const getStoreOrderStats = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    if (isStatsPeriod(req.query.period)) {
      res.json({ success: true, data: await getPeriodOrderStats({ storeId }, req.query.period) });
      return;
    }

    // بلا فترة: مجاميع العمر كلّه (لوحة التوصيل)
    const today = damascusDayStart();
    const weekAgo = damascusDayStart(7);
    
    const [totalOrders, todayOrders, pendingOrders, preparingOrders, weeklyOrders] = await Promise.all([
      prisma.order.count({ where: { storeId } }),
      prisma.order.count({ where: { storeId, createdAt: { gte: today } } }),
      prisma.order.count({ where: { storeId, status: 'pending' } }),
      prisma.order.count({ where: { storeId, status: 'preparing' } }),
      prisma.order.count({ where: { storeId, createdAt: { gte: weekAgo } } })
    ]);
    
    const totalSalesAgg = await prisma.order.aggregate({
      where: { storeId, status: 'delivered' },
      _sum: { total: true }
    });
    
    const todaySalesAgg = await prisma.order.aggregate({
      where: { storeId, createdAt: { gte: today }, status: 'delivered' },
      _sum: { total: true }
    });
    
    res.json({
      success: true,
      data: {
        totalOrders: totalOrders || 0,
        todayOrders: todayOrders || 0,
        pendingOrders: pendingOrders || 0,
        preparingOrders: preparingOrders || 0,
        weeklyOrders: weeklyOrders || 0,
        totalSales: (totalSalesAgg._sum.total as number) || 0,
        todaySales: (todaySalesAgg._sum.total as number) || 0
      }
    });
  } catch (error) {
    console.error('Error getting store order stats:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب إحصائيات الطلبات' });
  }
};

export const getStoreOrderById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const order = await prisma.order.findFirst({
      where: { id, storeId },
      include: {
        items: { include: { product: { select: { name: true, imageUrl: true } } } },
        creator: { select: { id: true, name: true, phone: true } },
        driver: { select: { id: true, name: true, phone: true, avatarUrl: true } }
      }
    });
    if (!order) {
      res.status(404).json({ success: false, error: 'الطلب غير موجود' });
      return;
    }
    // العلاقة في المخطّط اسمها `items` والواجهة كلّها تقرأ `orderItems`
    res.json({ success: true, data: { ...order, orderItems: order.items } });
  } catch (error) {
    console.error('Error getting order:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الطلب' });
  }
};

/** حالات الطلب كما في تعداد Prisma — قيمة خارجها تُرفض قبل الكتابة */
const ORDER_STATUSES = ['pending', 'preparing', 'ready', 'delivering', 'delivered', 'served', 'cancelled'];

export const updateStoreOrderStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    const { status } = req.body;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const order = await prisma.order.findFirst({ where: { id, storeId } });
    if (!order) {
      res.status(404).json({ success: false, error: 'الطلب غير موجود' });
      return;
    }
    if (!ORDER_STATUSES.includes(status)) {
      res.status(400).json({ success: false, error: 'حالة الطلب غير معروفة' });
      return;
    }

    const previousStatus = order.status;

    const updatedOrder = await changeOrderStatus(id, { status });

    // نقلُ الطلب إلى `ready` هو اللحظة التي يصير فيها للسائق شأنٌ به —
    // وكانت تمرّ بلا إشعار. والسوكِت وحده لا يكفي: هاتفٌ مقفل لا سوكِت له.
    if (previousStatus !== status) {
      void notifyDriversOfOrder(updatedOrder);
      void syncReferralStatus(updatedOrder.id, updatedOrder.status);
    }

    // **البثّ اللحظي.**
    //
    // لم يكن في هذا الملفّ بثٌّ واحد. فيغيّر تاجر المتجر حالة الطلب ولا يعلم
    // بها أحد: الزبون ينظر إلى «قيد الانتظار» بينما خرج طلبه فيتّصل ليسأل،
    // والسائق لا يعرف أن الطلب صار جاهزاً للاستلام، ولوحة التاجر نفسها على
    // جهاز آخر تبقى على القديم. والخادم يملك القناة ويستعملها في مسار
    // المطاعم — وهذا الملفّ وحده كان صامتاً.
    try {
      emitOrderRealtimeEvent({
        event: 'order.status.updated',
        title: 'تحديث حالة الطلب',
        message: `الطلب ${updatedOrder.orderNumber}: ${orderStatusLabel(status)}`,
        actorId: req.user?.id || null,
        order: {
          id: updatedOrder.id,
          orderNumber: updatedOrder.orderNumber,
          status: updatedOrder.status,
          isPaid: Boolean(updatedOrder.isPaid),
          total: Number(updatedOrder.total),
          orderType: updatedOrder.orderType,
          restaurantId: updatedOrder.restaurantId,
          storeId: updatedOrder.storeId,
          createdBy: updatedOrder.createdBy,
          assignedDriverId: updatedOrder.assignedDriverId
        },
        extraData: { previousStatus }
      });
    } catch (err) {
      // البثّ ليس شرطاً لنجاح التحديث — الحالة حُفظت فعلاً
      console.error('تعذّر بثّ تحديث حالة الطلب:', err);
    }
    res.json({ success: true, data: updatedOrder });
  } catch (error) {
    if (respondStockConflict(res, error)) return;
    console.error('Error updating order status:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث حالة الطلب' });
  }
};

export const getTopProducts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    
    const period = req.query.period;
    const soldItems: Prisma.OrderItemWhereInput = {
      product: { storeId },
      order: {
        status: { not: 'cancelled' },
        ...(isStatsPeriod(period) ? { createdAt: { gte: periodStart(period) } } : {})
      }
    };
    const orderItems = await prisma.orderItem.groupBy({
      by: ['productId'],
      where: soldItems,
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: Math.min(Math.max(Number(req.query.limit) || 5, 1), 20)
    });
    
    const productIds = orderItems.filter(item => item.productId).map(item => item.productId!);
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, storeId },
      include: { category: true }
    });
    // السعر للوحدة، فالمجموع يُضرب بالكمية — ولا تفعله `_sum`
    const lines = await prisma.orderItem.findMany({
      where: { ...soldItems, productId: { in: productIds } },
      select: { productId: true, quantity: true, price: true }
    });
    const revenue = new Map<string, number>();
    lines.forEach(line =>
      revenue.set(line.productId!, (revenue.get(line.productId!) || 0) + line.quantity * line.price)
    );

    const topProducts = products.map(product => {
      const totalSold = orderItems.find(item => item.productId === product.id)?._sum.quantity || 0;
      // `count` و`total` هما ما تقرؤه صفحة الإحصائيات
      return { ...product, totalSold, count: totalSold, total: revenue.get(product.id) || 0 };
    }).sort((a, b) => b.totalSold - a.totalSold);
    
    res.json({ success: true, data: topProducts });
  } catch (error) {
    console.error('Error getting top products:', error);
    res.json({ success: true, data: [] });
  }
};

// ==================== إعدادات المتجر ====================

export const getStoreSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const store = await prisma.store.findUnique({ where: { id: storeId } });
    res.json({
      success: true,
      data: store && {
        ...store,
        // سعر الصرف عام للمنصّة ولا يملكه التاجر — بدونه لا تعرف صفحة
        // الإعدادات لماذا الدولار غير متاح، فتعرض خياراً يفشل عند الحفظ
        currencySettings: await resolveCurrencySettings(store)
      }
    });
  } catch (error) {
    console.error('Error getting store settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الإعدادات' });
  }
};

export const updateSubdomain = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    // ⚠️ كان يكتب `subdomain` وحده ويترك `slug` على قيمته القديمة، فيبقى
    // الرابط القديم عاملاً (البحث العام يطابق أيّهما) ويظنّ التاجر أن
    // تغييره لم يُحفظ. الخدمة تكتب العمودين معاً.
    const result = await renameStorefront('store', storeId, req.body?.subdomain);

    if (!result.ok) {
      res.status(result.status || 400).json({ success: false, error: result.error });
      return;
    }

    res.json({
      success: true,
      message: 'تم تحديث اسم المتجر بنجاح',
      data: {
        slug: result.slug,
        subdomain: result.subdomain,
        url: `https://${result.subdomain}.${env.APP_DOMAIN}`
      }
    });
  } catch (error) {
    console.error('Error updating subdomain:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث الـ subdomain' });
  }
};

// ==================== إعدادات المتجر المتقدمة ====================

export const updateGeneralSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const { name, email, phone, address, description, timezone, currency, enabledCurrencies, language, enabledLanguages } = req.body;
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (phone !== undefined) updateData.phone = phone;
    if (address !== undefined) updateData.address = address;
    if (description !== undefined) updateData.description = description;
    if (timezone !== undefined) updateData.timezone = timezone;
    // الأسعار تُخزَّن بالليرة؛ هذا الحقل عملة **العرض** لا التخزين.
    //
    // التاجر يختار ما يُعرض: الليرة وحدها، أو الدولار وحده، أو الاثنين
    // ويترك الزبون يبدّل — وهي الحاجة الفعلية في سوقٍ يتعامل الناس فيه
    // بالعملتين معاً.
    if (currency !== undefined || enabledCurrencies !== undefined) {
      const currentCurrencies = await prisma.store.findUnique({
        where: { id: storeId },
        select: { enabledCurrencies: true }
      });
      const currencyResult = await validateCurrencyUpdate({
        defaultCurrency: currency,
        enabledCurrencies: enabledCurrencies ?? currentCurrencies?.enabledCurrencies
      });
      if (!currencyResult.ok) {
        res.status(400).json({
          success: false,
          error: currencyResult.error,
          needsExchangeRate: currencyResult.needsExchangeRate === true
        });
        return;
      }
      updateData.currency = currencyResult.defaultCurrency;
      updateData.enabledCurrencies = currencyResult.enabledCurrencies;
    }
    if (language !== undefined || enabledLanguages !== undefined) {
      const existingStore = await prisma.store.findUnique({
        where: { id: storeId },
        select: { enabledLanguages: true }
      });
      const languageResult = await validateLanguageUpdate(storeId, 'store', {
        defaultLanguage: language,
        enabledLanguages: enabledLanguages ?? existingStore?.enabledLanguages
      });
      if (!languageResult.ok) {
        res.status(languageResult.requiresUpgrade ? 403 : 400).json({
          success: false,
          error: languageResult.error,
          requiresUpgrade: languageResult.requiresUpgrade === true
        });
        return;
      }
      updateData.language = languageResult.defaultLanguage;
      updateData.enabledLanguages = languageResult.enabledLanguages;
    }
    const updatedStore = await prisma.store.update({ where: { id: storeId }, data: updateData });
    res.json({ success: true, message: 'تم تحديث الإعدادات العامة', data: updatedStore });
  } catch (error) {
    console.error('Error updating general settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث الإعدادات العامة' });
  }
};

export const updateDesignSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const { primaryColor, secondaryColor, backgroundColor, textColor, fontFamily } = req.body;
    const updateData: any = {};
    if (primaryColor !== undefined) updateData.primaryColor = primaryColor;
    if (secondaryColor !== undefined) updateData.secondaryColor = secondaryColor;
    if (backgroundColor !== undefined) updateData.backgroundColor = backgroundColor;
    if (textColor !== undefined) updateData.textColor = textColor;
    if (fontFamily !== undefined) updateData.fontFamily = fontFamily;
    const updatedStore = await prisma.store.update({ where: { id: storeId }, data: updateData });
    res.json({ success: true, message: 'تم تحديث إعدادات التصميم', data: updatedStore });
  } catch (error) {
    console.error('Error updating design settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث إعدادات التصميم' });
  }
};

export const updateDeliverySettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const deliverySettings = req.body;
    const updatedStore = await prisma.store.update({
      where: { id: storeId },
      data: { deliverySettings: deliverySettings as any }
    });
    res.json({ success: true, message: 'تم تحديث إعدادات التوصيل', data: updatedStore.deliverySettings });
  } catch (error) {
    console.error('Error updating delivery settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث إعدادات التوصيل' });
  }
};

export const updateSocialSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const { whatsapp, instagram, facebook, tiktok } = req.body;
    const updateData: any = {};
    if (whatsapp !== undefined) updateData.whatsapp = whatsapp;
    if (instagram !== undefined) updateData.instagram = instagram;
    if (facebook !== undefined) updateData.facebook = facebook;
    if (tiktok !== undefined) updateData.tiktok = tiktok;
    const updatedStore = await prisma.store.update({ where: { id: storeId }, data: updateData });
    res.json({ success: true, message: 'تم تحديث إعدادات التواصل الاجتماعي', data: updatedStore });
  } catch (error) {
    console.error('Error updating social settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث إعدادات التواصل' });
  }
};

export const updatePaymentSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    // بالتحقّق نفسه الذي يمرّ به `PUT /store/profile`. كان يخزّن الجسم كما
    // وصل، فيقبل `{ paymentSettings: {...} }` مغلَّفاً مرّتين أو محفظةً
    // مفعّلة بلا رقم — ثم تقرأ الواجهة العامّة «نقداً فقط» والتاجر يرى «حُفظ».
    const body = req.body || {};
    const result = validatePaymentSettings(body.paymentSettings !== undefined ? body.paymentSettings : body);
    if (!result.ok) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }
    const before = await prisma.store.findUnique({ where: { id: storeId }, select: { paymentSettings: true } });
    const updatedStore = await prisma.store.update({
      where: { id: storeId },
      data: { paymentSettings: result.value as any }
    });
    auditChanges(req, { businessType: 'store', businessId: storeId, action: 'payment_settings.update', entityType: 'store', entityId: storeId }, before, updatedStore, ['paymentSettings']);
    res.json({ success: true, message: 'تم تحديث إعدادات الدفع', data: updatedStore.paymentSettings });
  } catch (error) {
    console.error('Error updating payment settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث إعدادات الدفع' });
  }
};

export const updateNotificationSettings = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const notificationSettings = req.body;
    const updatedStore = await prisma.store.update({
      where: { id: storeId },
      data: { notificationSettings: notificationSettings as any }
    });
    res.json({ success: true, message: 'تم تحديث إعدادات الإشعارات', data: updatedStore.notificationSettings });
  } catch (error) {
    console.error('Error updating notification settings:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث إعدادات الإشعارات' });
  }
};

// ==================== إعدادات الدومين ====================

// ==================== النطاق المخصص ====================
// ملاحظة: هذه الدوال كانت تعلّم أي دومين كـ "موثّق" دون أي فحص DNS إطلاقاً،
// ما كان يسمح لأي تاجر بالمطالبة بنطاق لا يملكه. صارت الآن تفوّض المنطق
// إلى customDomainController الذي يجري تحققاً حقيقياً من سجلات DNS.

export {
  getDnsSettings,
  verifyCustomDomain,
  removeCustomDomain
} from './customDomainController';

// ==================== دوال السائقين والموظفين والكوبونات ====================

/**
 * سائقو المتجر.
 *
 * **العلّة:** كان يقرأ جدول `Driver` وحده، والربط من لوحة الإدارة يكتب
 * `User.storeId` ولا يُنشئ صفّ `Driver` أصلاً. فيربط المسؤول سائقاً بالمتجر،
 * ويراه في لوحته مرتبطاً، ولا يظهر عند التاجر إطلاقاً — قائمة فارغة بلا
 * سبب ظاهر، وسائقٌ لا يمكن تعيينه لأي طلب.
 *
 * المصدر الصحيح هو `User`: هو ما يُنشئه التسجيل، وما يربطه المسؤول، وما
 * يسجّل به السائق دخوله. وصفّ `Driver` ملفٌّ إضافي (مركبة، تقييم، أرباح)
 * يُضمّ إن وُجد ولا يُشترط.
 */
export const getStoreDrivers = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }

    const users = await prisma.user.findMany({
      where: { storeId, role: 'delivery_driver' },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
        isOnline: true,
        avatarUrl: true,
        driverRating: true,
        driverRatingCount: true,
        lastLocationLat: true,
        lastLocationLng: true,
        lastLocationUpdate: true,
        createdAt: true,
        drivers: {
          where: { storeId },
          take: 1,
          select: {
            id: true,
            vehicleType: true,
            vehiclePlate: true,
            totalDeliveries: true,
            totalEarnings: true,
            rating: true,
            isOnline: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    // الشكل يبقى كما كانت الواجهة تقرأه (`user` بداخله) حتى لا تنكسر
    const drivers = users.map((user) => {
      const profile = user.drivers[0] || null;
      return {
        id: user.id,
        userId: user.id,
        storeId,
        vehicleType: profile?.vehicleType ?? null,
        vehiclePlate: profile?.vehiclePlate ?? null,
        totalDeliveries: profile?.totalDeliveries ?? 0,
        totalEarnings: profile?.totalEarnings ?? 0,
        rating: profile?.rating ?? user.driverRating ?? 0,
        isActive: user.isActive,
        isOnline: user.isOnline,
        connection: describeConnection(user),
        lastLocationLat: user.lastLocationLat,
        lastLocationLng: user.lastLocationLng,
        lastLocationUpdate: user.lastLocationUpdate,
        createdAt: user.createdAt,
        /** هل له ملفّ سائق كامل — بلاغه يفسّر غياب بيانات المركبة */
        hasProfile: Boolean(profile),
        user: { name: user.name, email: user.email, phone: user.phone }
      };
    });

    res.json({ success: true, data: drivers });
  } catch (error) {
    console.error('Error getting store drivers:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب السائقين' });
  }
};

export const createStoreDriver = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const { name, email, phone, password, vehicleType, vehiclePlate } = req.body;
    if (!name || !email || !password) {
      res.status(400).json({ success: false, error: 'الاسم والبريد الإلكتروني وكلمة المرور مطلوبة' });
      return;
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        name, email, password: hashedPassword, phone, role: 'delivery_driver', storeId, isActive: true
      }
    });
    const driver = await prisma.driver.create({
      data: {
        userId: user.id, storeId, vehicleType, vehiclePlate, isActive: true, isOnline: false, totalDeliveries: 0, rating: 5.0, totalEarnings: 0
      }
    });
    res.status(201).json({ success: true, message: 'تم إنشاء السائق بنجاح', data: driver });
  } catch (error) {
    console.error('Error creating store driver:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إنشاء السائق' });
  }
};

export const getStoreCoupons = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const coupons = await prisma.coupon.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' } });
    res.json({ success: true, data: coupons });
  } catch (error) {
    console.error('Error getting store coupons:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الكوبونات' });
  }
};

export const createStoreCoupon = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const { code, discountType, discountValue, minOrderAmount, startDate, endDate, usageLimit } = req.body;
    if (!code || !discountType || !discountValue) {
      res.status(400).json({ success: false, error: 'رمز الكوبون ونوع الخصم وقيمته مطلوبة' });
      return;
    }
    const coupon = await prisma.coupon.create({
      data: {
        storeId, code: code.toUpperCase(), discountType, discountValue: parseFloat(discountValue), minOrderAmount: minOrderAmount ? parseFloat(minOrderAmount) : null, startDate: startDate ? new Date(startDate) : new Date(), endDate: endDate ? new Date(endDate) : null, usageLimit: usageLimit || null, isActive: true
      }
    });
    res.status(201).json({ success: true, message: 'تم إنشاء الكوبون بنجاح', data: coupon });
  } catch (error) {
    console.error('Error creating store coupon:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إنشاء الكوبون' });
  }
};

export const updateStoreCoupon = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const coupon = await prisma.coupon.findFirst({ where: { id, storeId } });
    if (!coupon) {
      res.status(404).json({ success: false, error: 'الكوبون غير موجود' });
      return;
    }
    const { code, discountType, discountValue, minOrderAmount, startDate, endDate, usageLimit, isActive } = req.body;
    const updateData: any = {};
    if (code !== undefined) updateData.code = code.toUpperCase();
    if (discountType !== undefined) updateData.discountType = discountType;
    if (discountValue !== undefined) updateData.discountValue = parseFloat(discountValue);
    if (minOrderAmount !== undefined) updateData.minOrderAmount = minOrderAmount ? parseFloat(minOrderAmount) : null;
    if (startDate !== undefined) updateData.startDate = startDate ? new Date(startDate) : null;
    if (endDate !== undefined) updateData.endDate = endDate ? new Date(endDate) : null;
    if (usageLimit !== undefined) updateData.usageLimit = usageLimit || null;
    if (isActive !== undefined) updateData.isActive = isActive;
    const updatedCoupon = await prisma.coupon.update({ where: { id }, data: updateData });
    res.json({ success: true, message: 'تم تحديث الكوبون بنجاح', data: updatedCoupon });
  } catch (error) {
    console.error('Error updating store coupon:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث الكوبون' });
  }
};

export const deleteStoreCoupon = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    const { id } = req.params;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const coupon = await prisma.coupon.findFirst({ where: { id, storeId } });
    if (!coupon) {
      res.status(404).json({ success: false, error: 'الكوبون غير موجود' });
      return;
    }
    await prisma.coupon.delete({ where: { id } });
    res.json({ success: true, message: 'تم حذف الكوبون بنجاح' });
  } catch (error) {
    console.error('Error deleting store coupon:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في حذف الكوبون' });
  }
};

export const getStoreStaff = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const staff = await prisma.user.findMany({
      where: { storeId, role: 'staff' },
      select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, permissions: true, createdAt: true }
    });
    res.json({ success: true, data: staff });
  } catch (error) {
    console.error('Error getting store staff:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الموظفين' });
  }
};

// شاشة موظّفي المتجر ترسل `POST /store/staff` منذ كُتبت، ولم يكن له مسار:
// فكان «إضافة موظّف» يفشل دائماً ولم يكن لأيّ متجرٍ موظّفٌ إلا عبر الأدمن.
export const addStoreStaff = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const { name, email, password, phone, permissions } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!name || !cleanEmail || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ success: false, error: 'الاسم والبريد وكلمة مرور من ٦ أحرف على الأقل مطلوبة' });
      return;
    }
    const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingUser) {
      res.status(400).json({ success: false, error: 'البريد الإلكتروني موجود بالفعل' });
      return;
    }
    const staff = await prisma.user.create({
      data: {
        name: String(name).trim(),
        email: cleanEmail,
        password: await bcrypt.hash(password, 12),
        phone: phone || null,
        role: 'staff',
        storeId,
        isActive: true,
        isEmailVerified: true,
        permissions: sanitizeStaffPermissions(permissions)
      },
      select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, permissions: true, createdAt: true }
    });
    res.status(201).json({ success: true, message: 'تم إضافة الموظف بنجاح', data: staff });
  } catch (error) {
    console.error('Error creating store staff:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إضافة الموظف' });
  }
};

export const getStoreStaffDetails = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    // المسار يسمّيه `:staffId`؛ قراءةُ `id` كانت تعطي undefined، وبريزما تُسقط
    // الشرطَ غير المعرَّف فيطابق **أوّلَ** موظّفٍ في المتجر لا المقصود.
    const id = req.params.staffId || req.params.id;
    if (!id) {
      res.status(400).json({ success: false, error: 'معرف الموظف مطلوب' });
      return;
    }
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const staff = await prisma.user.findFirst({
      where: { id, storeId, role: 'staff' },
      select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, permissions: true, createdAt: true }
    });
    if (!staff) {
      res.status(404).json({ success: false, error: 'الموظف غير موجود' });
      return;
    }
    res.json({ success: true, data: staff });
  } catch (error) {
    console.error('Error getting store staff details:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب بيانات الموظف' });
  }
};

export const updateStoreStaff = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    // المسار يسمّيه `:staffId`؛ قراءةُ `id` كانت تعطي undefined، وبريزما تُسقط
    // الشرطَ غير المعرَّف فيطابق **أوّلَ** موظّفٍ في المتجر لا المقصود.
    const id = req.params.staffId || req.params.id;
    if (!id) {
      res.status(400).json({ success: false, error: 'معرف الموظف مطلوب' });
      return;
    }
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const staff = await prisma.user.findFirst({ where: { id, storeId, role: 'staff' } });
    if (!staff) {
      res.status(404).json({ success: false, error: 'الموظف غير موجود' });
      return;
    }
    const { name, email, phone, permissions } = req.body;
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (phone !== undefined) updateData.phone = phone;
    if (permissions !== undefined) updateData.permissions = sanitizeStaffPermissions(permissions);
    // اختيارٌ صريح: الردّ بالسجلّ كاملاً كان يُرسل تجزئة كلمة المرور للمتصفّح.
    const updatedStaff = await prisma.user.update({
      where: { id },
      data: updateData,
      select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, permissions: true, createdAt: true }
    });
    res.json({ success: true, message: 'تم تحديث بيانات الموظف', data: updatedStaff });
  } catch (error) {
    console.error('Error updating store staff:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث الموظف' });
  }
};

export const toggleStoreStaffStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    // المسار يسمّيه `:staffId`؛ قراءةُ `id` كانت تعطي undefined، وبريزما تُسقط
    // الشرطَ غير المعرَّف فيطابق **أوّلَ** موظّفٍ في المتجر لا المقصود.
    const id = req.params.staffId || req.params.id;
    if (!id) {
      res.status(400).json({ success: false, error: 'معرف الموظف مطلوب' });
      return;
    }
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const staff = await prisma.user.findFirst({ where: { id, storeId, role: 'staff' } });
    if (!staff) {
      res.status(404).json({ success: false, error: 'الموظف غير موجود' });
      return;
    }
    const updatedStaff = await prisma.user.update({ where: { id }, data: { isActive: !staff.isActive } });
    res.json({ success: true, message: `تم ${updatedStaff.isActive ? 'تفعيل' : 'تعطيل'} الموظف بنجاح` });
  } catch (error) {
    console.error('Error toggling store staff status:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تغيير حالة الموظف' });
  }
};

export const deleteStoreStaff = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    // المسار يسمّيه `:staffId`؛ قراءةُ `id` كانت تعطي undefined، وبريزما تُسقط
    // الشرطَ غير المعرَّف فيطابق **أوّلَ** موظّفٍ في المتجر لا المقصود.
    const id = req.params.staffId || req.params.id;
    if (!id) {
      res.status(400).json({ success: false, error: 'معرف الموظف مطلوب' });
      return;
    }
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const staff = await prisma.user.findFirst({ where: { id, storeId, role: 'staff' } });
    if (!staff) {
      res.status(404).json({ success: false, error: 'الموظف غير موجود' });
      return;
    }
    await prisma.user.delete({ where: { id } });
    res.json({ success: true, message: 'تم حذف الموظف بنجاح' });
  } catch (error) {
    console.error('Error deleting store staff:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في حذف الموظف' });
  }
};

export const updateStoreStaffPermissions = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    // المسار يسمّيه `:staffId`؛ قراءةُ `id` كانت تعطي undefined، وبريزما تُسقط
    // الشرطَ غير المعرَّف فيطابق **أوّلَ** موظّفٍ في المتجر لا المقصود.
    const id = req.params.staffId || req.params.id;
    if (!id) {
      res.status(400).json({ success: false, error: 'معرف الموظف مطلوب' });
      return;
    }
    const { permissions } = req.body;
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const staff = await prisma.user.findFirst({ where: { id, storeId, role: 'staff' } });
    if (!staff) {
      res.status(404).json({ success: false, error: 'الموظف غير موجود' });
      return;
    }
    const updatedStaff = await prisma.user.update({
      where: { id },
      data: { permissions: sanitizeStaffPermissions(permissions) },
      select: { permissions: true }
    });
    res.json({ success: true, message: 'تم تحديث صلاحيات الموظف', data: updatedStaff.permissions });
  } catch (error) {
    console.error('Error updating staff permissions:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديث الصلاحيات' });
  }
};

// ==================== الدوال العامة (Public Routes) ====================

export const getPublicStore = async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    
    const store = await prisma.store.findFirst({
      where: { 
        OR: [{ slug }, { subdomain: slug }], 
        isActive: true 
      },
      include: {
        categories: {
          where: { isActive: true },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          include: {
            products: {
              where: { isAvailable: true },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
              take: 50
            }
          }
        },
        products: {
          where: { isAvailable: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
          take: 100
        },
        plan: true
      }
    });
    
    if (!store) {
      return res.status(404).json({ success: false, error: 'المتجر غير موجود' });
    }

    const [checkoutOptions, languageSettings, currencySettings, showPlatformBadge, tracking] = await Promise.all([
      publicCheckoutOptions(store.id, 'store', (store as any).checkoutSettings, store.products.some((p: any) => !!p.depositType)),
      resolveLanguageSettings(store, 'store'),
      resolveCurrencySettings(store),
      shouldShowPlatformBadge(store.id, 'store'),
      publicTracking(store.id, 'store', store.trackingSettings)
    ]);

    res.json({ 
      success: true, 
      data: {
        id: store.id,
        name: store.name,
        slug: store.slug,
        subdomain: store.subdomain,
        type: 'store',
        logo: store.logo,
        coverImage: store.coverImage,
        allProductsImage: store.allProductsImage,
        description: store.description,
        address: store.address,
        phone: store.phone,
        email: store.email,
        whatsapp: store.whatsapp,
        instagram: store.instagram,
        facebook: store.facebook,
        tiktok: store.tiktok,
        latitude: store.latitude,
        longitude: store.longitude,
        primaryColor: store.primaryColor,
        secondaryColor: store.secondaryColor,
        backgroundColor: store.backgroundColor,
        cardColor: store.cardColor,
        surfaceColor: store.surfaceColor,
        textColor: store.textColor,
        mutedColor: store.mutedColor,
        accentColor: store.accentColor,
        fontFamily: store.fontFamily,
        deliverySettings: store.deliverySettings,
        openingHours: store.openingHours,
        // **لا `paymentSettings` خامّاً.** كان يُرسل كما هو لأي زائر: رقم
        // المحفظة والملاحظات الداخلية، وحتى لطريقة دفعٍ مطفأة. هذه البنية
        // تكشف المسموح فقط — والمتحكّم العامّ يفعل ذلك منذ حين، وبقي هذا
        // المسار (وهو ما تستعمله صفحة المنتج) على الحال القديمة.
        paymentOptions: getPublicPaymentOptions(store.paymentSettings),
        // خطوة واتساب والمعاينة والهدايا والعربون — المدفوع منها لمن يملك استحقاقه
        checkoutOptions,
        timezone: store.timezone,
        currency: store.currency,
        language: store.language,
        // إعدادات اللغة وشكل الواجهة — كانتا تغيبان عن هذا المسار وحده،
        // فتُعرض صفحة المنتج بالعربية دائماً وبالقالب الافتراضي دائماً
        // مهما اختار التاجر والزبون
        languageSettings,
        // عملات العرض وسعر الصرف — صفحة المنتج تعرض السعر بالعملة التي
        // اختارها الزبون في واجهة المتجر، لا بالليرة حكماً
        currencySettings,
        storefrontDesign: store.storefrontDesign,
        nameEn: store.nameEn,
        descriptionEn: store.descriptionEn,
        isActive: store.isActive,
        createdAt: store.createdAt,
        updatedAt: store.updatedAt,
        categories: store.categories.map((c) => ({ ...c, products: c.products.map(toPublicProduct) })),
        products: store.products.map(toPublicProduct),
        plan: store.plan,
        // صفحة المنتج تكتب عنوانها ووصفها وأيقونة تبويبها من هنا
        seo: resolveBusinessSeo(store, 'store'),
        showPlatformBadge,
        // «تاجر موثّق» — صفحة المنتج تقرأ المتجر من هنا لا من /public
        verified: !!store.verifiedAt,
        tracking
      }
    });
  } catch (error) {
    console.error('Error getting public store:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب بيانات المتجر' });
  }
};

export const getPublicProduct = async (req: Request, res: Response) => {
  try {
    const { slug, productId } = req.params;
    const store = await prisma.store.findFirst({
      where: { OR: [{ slug }, { subdomain: slug }], isActive: true },
      select: { id: true }
    });
    if (!store) return res.status(404).json({ success: false, error: 'المتجر غير موجود' });
    // بلا شرط التوفّر في الاستعلام: «غير موجود» و«غير متاح» حالتان
    // مختلفتان، ودمجهما يقول لزبون فتح رابطاً صحيحاً إن الرابط خطأ.
    const product = await prisma.product.findFirst({
      where: { id: productId, storeId: store.id },
      include: { category: true }
    });
    if (!product) return res.status(404).json({ success: false, error: 'المنتج غير موجود' });

    if (!product.isAvailable) {
      return res.status(410).json({
        success: false,
        error: 'هذا المنتج غير متاح حالياً',
        unavailable: true,
        productName: product.name
      });
    }

    res.json({ success: true, data: toPublicProduct(product) });
  } catch (error) {
    console.error('Error getting public product:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب المنتج' });
  }
};

export const getPublicProducts = async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    const store = await prisma.store.findFirst({ where: { OR: [{ slug }, { subdomain: slug }], isActive: true } });
    if (!store) return res.status(404).json({ success: false, error: 'المتجر غير موجود' });
    const products = await prisma.product.findMany({ 
      where: { storeId: store.id, isAvailable: true },
      include: { category: true },
      take: 100,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
    res.json({ success: true, data: products.map(toPublicProduct) });
  } catch (error) {
    console.error('Error getting public products:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب المنتجات' });
  }
};

export const getPublicCategories = async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    const store = await prisma.store.findFirst({ where: { OR: [{ slug }, { subdomain: slug }], isActive: true } });
    if (!store) return res.status(404).json({ success: false, error: 'المتجر غير موجود' });
    const categories = await prisma.category.findMany({ 
      where: { storeId: store.id, isActive: true },
      include: { products: { where: { isAvailable: true }, take: 10 } },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
    });
    res.json({
      success: true,
      data: categories.map((c) => ({ ...c, products: c.products.map(toPublicProduct) }))
    });
  } catch (error) {
    console.error('Error getting public categories:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الفئات' });
  }
};

export const getPublicRelatedProducts = async (req: Request, res: Response) => {
  try {
    const { slug, productId } = req.params;
    const store = await prisma.store.findFirst({
      where: { OR: [{ slug }, { subdomain: slug }], isActive: true },
      select: { id: true }
    });
    if (!store) return res.status(404).json({ success: false, error: 'المتجر غير موجود' });
    const currentProduct = await prisma.product.findFirst({ where: { id: productId, storeId: store.id } });
    const relatedProducts = await prisma.product.findMany({
      where: { 
        storeId: store.id, 
        id: { not: productId }, 
        isAvailable: true,
        ...(currentProduct?.categoryId && { categoryId: currentProduct.categoryId })
      },
      take: 4,
      orderBy: { createdAt: 'desc' }
    });
    res.json({ success: true, data: relatedProducts.map(toPublicProduct) });
  } catch (error) {
    console.error('Error getting related products:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب المنتجات المشابهة' });
  }
};

// تصدير جميع الدوال
export default {
  getPublicStore,
  getPublicProduct,
  getPublicProducts,
  getPublicCategories,
  getPublicRelatedProducts,
  getProfile,
  updateProfile,
  uploadStoreLogo,
  uploadStoreCover,
  removeStoreLogo,
  removeStoreCover,
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  getInventoryStats,
  updateInventory,
  getCategories,
  getCategory,
  createCategory,
  updateCategory,
  deleteCategory,
  getStoreOrders,
  getStoreOrderStats,
  getStoreOrderById,
  updateStoreOrderStatus,
  getTopProducts,
  getStoreSettings,
  updateSubdomain,
  updateGeneralSettings,
  updateDesignSettings,
  updateDeliverySettings,
  updateSocialSettings,
  updatePaymentSettings,
  updateNotificationSettings,
  getStoreDrivers,
  createStoreDriver,
  getStoreCoupons,
  createStoreCoupon,
  updateStoreCoupon,
  deleteStoreCoupon,
  getStoreStaff,
  getStoreStaffDetails,
  updateStoreStaff,
  toggleStoreStaffStatus,
  deleteStoreStaff,
  updateStoreStaffPermissions,
  getAllBranchesProducts,
  updateShowAllBranchesProducts,
  createStoreBranch,
};

// ==================== «أعلمني حين يتوفّر» — لوحة التاجر ====================

/**
 * من ينتظر أيّ منتج — مجمّعون بالمنتج، المعلّقون أوّلاً.
 *
 * التاجر يرى هنا الطلب الحقيقي قبل أن يعيد التوريد: عشرون ينتظرون قطعةً
 * نفدت إشارةٌ أوضح من أيّ تقرير مبيعات. ومن ترك هاتفه وحده يظهر برقمه كي
 * يتواصل معه التاجر بنفسه — لا قناة رسائل لدينا لإبلاغه آلياً.
 */
export const getStockAlerts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const storeId = await getStoreId(req);
    if (!storeId) {
      res.status(400).json({ success: false, error: 'معرف المتجر غير موجود' });
      return;
    }
    const alerts = await prisma.stockAlert.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 1000,
      include: { product: { select: { id: true, name: true, imageUrl: true, stock: true, comingSoon: true } } }
    });

    const byProduct = new Map<string, any>();
    for (const alert of alerts) {
      const entry =
        byProduct.get(alert.productId) ||
        { product: alert.product, pending: 0, notified: 0, contacts: [] as any[] };
      if (alert.notifiedAt) entry.notified += 1;
      else entry.pending += 1;
      entry.contacts.push({
        id: alert.id,
        name: alert.name,
        email: alert.email,
        phone: alert.phone,
        registered: !!alert.userId,
        notifiedAt: alert.notifiedAt,
        createdAt: alert.createdAt
      });
      byProduct.set(alert.productId, entry);
    }

    const summary = [...byProduct.values()].sort((a, b) => b.pending - a.pending);
    res.json({
      success: true,
      data: {
        products: summary,
        counts: Object.fromEntries(summary.map((e) => [e.product.id, e.pending]))
      }
    });
  } catch (error) {
    console.error('Error getting stock alerts:', error);
    res.status(500).json({ success: false, error: 'تعذّر جلب طلبات الإشعار' });
  }
};
