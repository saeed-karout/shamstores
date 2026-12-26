// backend/src/controllers/publicController.ts

import { Request, Response } from 'express';
import { AuthRequest } from '../types';
import prisma from '../services/prisma';
import { SINGLE_TTL_MS, createDataCache } from '../utils/dataCache';
import { buildBranchSummary, getLinkedBranches } from '../services/businessBranch.service';
import { getPublicPaymentOptions } from '../services/payment.service';
import { getPublicImages } from '../services/media.service';
import { resolveLanguageSettings } from '../services/language.service';
import { getCurrencyContext, resolveCurrencySettings } from '../services/currency.service';
import { shouldShowPlatformBadge } from '../services/branding.service';
import { parseOptions } from '../services/productOptions.service';
import { resolveBusinessSeo } from '../services/seo.service';
import { publicTracking } from '../services/tracking.service';
import { notifyAdmins } from '../services/notification.service';
import { withDisplayPrices } from '../services/planPricing.service';
import { toPublicProduct } from '../services/publicProduct.service';
import { publicCheckoutOptions } from '../services/checkoutExtras.service';
import { publicLoyalty } from '../services/loyalty.service';
import { publicReservations } from '../services/reservation.service';
import {
  normalizeDomain,
  resolveBusinessByCustomDomain,
  extractSubdomainFromHost
} from '../services/domain.service';

/**
 * «نفد» محسوبٌ على الخادم لا في كل واجهة.
 *
 * الصنف المتتبَّع مخزونه وصل صفراً — والقاعدة (`null` = لا يُتتبَّع) سهلة
 * الخطأ: واجهةٌ تقرأ `stock === 0` وحده تُظهر كل وجبةٍ غير متتبَّعة نافدة.
 */
const withSoldOut = <T extends { trackStock?: boolean | null; stock?: number | null }>(item: T) => ({
  ...item,
  soldOut: item.trackStock === true && (item.stock ?? 0) <= 0
});

// ==================== جلب بيانات المطعم/المتجر (باستخدام slug) ====================

export const getBusinessBySlug = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
     const rawIdentifier = req.params.identifier;
    
    // ✅ قائمة المسارات التي يجب تجاهلها وتمريرها إلى React Router
    const legalPaths = ['terms', 'privacy', 'about', 'faq', 'contact', 'favicon.ico'];
    
    if (legalPaths.includes(rawIdentifier)) {
      // ✅ بدلاً من 404، أعد 200 مع flag يخبر React Router بالتعامل مع الصفحة
      res.status(200).json({ 
        success: false, 
        isLegalPage: true,
        error: 'هذه صفحة قانونية، يرجى التعامل معها عبر React Router' 
      });
      return;
    }
    // إذا كان المعرّف نطاقاً كاملاً (زائر قادم من دومين مخصص) نحوّله إلى slug
    let identifier = rawIdentifier;
    if (rawIdentifier.includes('.')) {
      const byDomain = await resolveBusinessByCustomDomain(rawIdentifier);
      if (byDomain) {
        identifier = byDomain.slug;
      } else {
        const sub = extractSubdomainFromHost(rawIdentifier);
        if (sub) identifier = sub;
      }
    }

    // البحث في المطاعم أولاً (بـ slug أو subdomain أو دومين مخصص موثّق)
    const restaurant = await prisma.restaurant.findFirst({
      where: {
        OR: [
          { slug: identifier },
          { subdomain: identifier }
        ],
        isActive: true
      },
      include: {
        plan: true
      }
    });
    
    if (restaurant) {
      const [categories, menuItems] = await Promise.all([
        prisma.category.findMany({
          where: { restaurantId: restaurant.id, isActive: true },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
        }),
        prisma.menuItem.findMany({
          // **المتتبَّع النافد يُعرض «نفد» ولا يُخفى.**
          //
          // كان يُستبعَد كالمخفيّ، فيبحث الزبون عن طبقه المعتاد ولا يجده —
          // ويظنّ المطعم أزاله. عرضُه باهتاً بشارة «Sold out» يقول الحقيقة:
          // موجود وسيعود. والطلب يُرفض على الخادم (`orderController`)، فلا
          // يُخصم رصيدٌ إلى ما دون الصفر.
          //
          // `isAvailable` يبقى قرار التاجر: ما أطفأه بيده يختفي كما كان.
          where: { restaurantId: restaurant.id, isAvailable: true },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
        })
      ]);
      
      // بالتوازي لا واحداً بعد الآخر: سبعة استعلاماتٍ صغيرة لا يعتمد أحدها على
      // الآخر، وانتظارُها بالتتابع كان يجمع أزمنتها كلّها على زائر الصفحة
      const [
        linkedBranches,
        checkoutOptions,
        languageSettings,
        currencyContext,
        currencySettings,
        showPlatformBadge,
        tracking
      ] = await Promise.all([
        getLinkedBranches('restaurant', restaurant.userId, restaurant.id),
        publicCheckoutOptions(restaurant.id, 'restaurant', (restaurant as any).checkoutSettings),
        resolveLanguageSettings(restaurant, 'restaurant'),
        getCurrencyContext(restaurant.currency),
        resolveCurrencySettings(restaurant),
        shouldShowPlatformBadge(restaurant.id, 'restaurant'),
        publicTracking(restaurant.id, 'restaurant', restaurant.trackingSettings)
      ]);

      res.json({
        success: true,
        data: {
          id: restaurant.id,
          name: restaurant.name,
          // الاسم والوصف بالإنجليزية — تقرؤهما الواجهة عند تبديل
          // اللغة. الحمولة مبنيّة حقلاً حقلاً، فعمودٌ جديد يبقى
          // محجوباً حتى يُضاف هنا صراحةً.
          nameEn: restaurant.nameEn,
          descriptionEn: restaurant.descriptionEn,
          slug: restaurant.slug,
          subdomain: restaurant.subdomain,
          customDomain: restaurant.customDomainVerified ? restaurant.customDomain : null,
          type: 'restaurant',
          logo: restaurant.logo,
          coverImage: restaurant.coverImage,
          description: restaurant.description,
          address: restaurant.address,
          phone: restaurant.phone,
          whatsapp: restaurant.whatsapp,
          email: restaurant.email,
          instagram: restaurant.instagram,
          facebook: restaurant.facebook,
          tiktok: restaurant.tiktok,
          latitude: restaurant.latitude,
          longitude: restaurant.longitude,
          // ✅ جميع ألوان المطعم
          primaryColor: restaurant.primaryColor,
          secondaryColor: restaurant.secondaryColor,
          backgroundColor: restaurant.backgroundColor,
          cardColor: restaurant.cardColor,
          surfaceColor: restaurant.surfaceColor,
          textColor: restaurant.textColor,
          mutedColor: restaurant.mutedColor,
          accentColor: restaurant.accentColor,
          fontFamily: restaurant.fontFamily,
          storefrontDesign: restaurant.storefrontDesign,
          // ✅ إعدادات إضافية
          deliverySettings: restaurant.deliverySettings,
          openingHours: restaurant.openingHours,
          timezone: restaurant.timezone,
          currency: restaurant.currency,
          language: restaurant.language,
          // طرق الدفع المفعّلة فقط، وبلا رقم المحفظة ما لم تكن مُفعّلة
          paymentOptions: getPublicPaymentOptions(restaurant.paymentSettings),
          // خطوة واتساب والمعاينة والهدايا والعربون — المدفوع منها لمن يملك استحقاقه
          checkoutOptions,
          // بطاقة الأختام — شروطها فقط، بلا شيءٍ عن زبون
          loyalty: publicLoyalty((restaurant as any).loyaltySettings),
          // حجز الطاولات — الشروط فقط
          reservations: publicReservations((restaurant as any).reservationSettings),
          languageSettings,
          currencyContext,
          // عملات العرض المفعّلة وسعر الصرف — بها تبدّل الواجهة بلا نداء
          // لكل سعر، وبها تعرف هل تُظهر زرّ التبديل أصلاً
          currencySettings,
          isActive: restaurant.isActive,
          createdAt: restaurant.createdAt,
          updatedAt: restaurant.updatedAt,
          plan: restaurant.plan,
          // الشارة يحسمها الخادم: الواجهة لا ترى الميزات المشتراة مفردةً
          showPlatformBadge,
          // «تاجر موثّق» — منطقيّ فقط: تاريخ التوثيق وتفاصيله لا تخصّ الزائر
          verified: !!restaurant.verifiedAt,
          // العنوان والوصف وأيقونة التبويب لهذا المطعم — لا لشام ستورز
          seo: resolveBusinessSeo(restaurant, 'restaurant'),
          // البكسل لمن يستحقّه وحده — `null` يعني لا حقن
          tracking,
          branchLabel: buildBranchSummary(restaurant).linkLabel,
          branchLinkType: buildBranchSummary(restaurant).linkType,
          linkedBranches,
          categories,
          menuItems: menuItems.map(withSoldOut)
        }
      });
      return;
    }
    
    // البحث في المتاجر
    const store = await prisma.store.findFirst({
      where: {
        OR: [
          { slug: identifier },
          { subdomain: identifier }
        ],
        isActive: true
      },
      include: {
        plan: true
      }
    });
    
    if (store) {
      const [categories, products] = await Promise.all([
        prisma.category.findMany({
          where: { storeId: store.id, isActive: true },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
        }),
        prisma.product.findMany({
          where: { storeId: store.id, isAvailable: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
        })
      ]);
      
      // بالتوازي لا واحداً بعد الآخر: سبعة استعلاماتٍ صغيرة لا يعتمد أحدها على
      // الآخر، وانتظارُها بالتتابع كان يجمع أزمنتها كلّها على زائر الصفحة
      const [
        linkedBranches,
        checkoutOptions,
        languageSettings,
        currencyContext,
        currencySettings,
        showPlatformBadge,
        tracking
      ] = await Promise.all([
        getLinkedBranches('store', store.userId, store.id),
        publicCheckoutOptions(store.id, 'store', (store as any).checkoutSettings, products.some((p: any) => !!p.depositType)),
        resolveLanguageSettings(store, 'store'),
        getCurrencyContext(store.currency),
        resolveCurrencySettings(store),
        shouldShowPlatformBadge(store.id, 'store'),
        publicTracking(store.id, 'store', store.trackingSettings)
      ]);

      res.json({
        success: true,
        data: {
          id: store.id,
          name: store.name,
          // الاسم والوصف بالإنجليزية — تقرؤهما الواجهة عند تبديل
          // اللغة. الحمولة مبنيّة حقلاً حقلاً، فعمودٌ جديد يبقى
          // محجوباً حتى يُضاف هنا صراحةً.
          nameEn: store.nameEn,
          descriptionEn: store.descriptionEn,
          slug: store.slug,
          subdomain: store.subdomain,
          customDomain: store.customDomainVerified ? store.customDomain : null,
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
          // ✅ جميع ألوان المتجر
          primaryColor: store.primaryColor,
          secondaryColor: store.secondaryColor,
          backgroundColor: store.backgroundColor,
          cardColor: store.cardColor,
          surfaceColor: store.surfaceColor,
          textColor: store.textColor,
          mutedColor: store.mutedColor,
          accentColor: store.accentColor,
          fontFamily: store.fontFamily,
          storefrontDesign: store.storefrontDesign,
          // ✅ إعدادات إضافية
          deliverySettings: store.deliverySettings,
          openingHours: store.openingHours,
          // كان يُرسل paymentSettings خاماً: رقم المحفظة والملاحظات الداخلية
          // لأي زائر، حتى وطريقة الدفع مطفأة. هذه البنية تكشف المسموح فقط.
          paymentOptions: getPublicPaymentOptions(store.paymentSettings),
          // خطوة واتساب والمعاينة والهدايا والعربون — المدفوع منها لمن يملك استحقاقه
          checkoutOptions,
          loyalty: publicLoyalty((store as any).loyaltySettings),
          timezone: store.timezone,
          currency: store.currency,
          language: store.language,
          languageSettings,
          currencyContext,
          currencySettings,
          isActive: store.isActive,
          createdAt: store.createdAt,
          updatedAt: store.updatedAt,
          plan: store.plan,
          showPlatformBadge,
          verified: !!store.verifiedAt,
          seo: resolveBusinessSeo(store, 'store'),
          tracking,
          branchLabel: buildBranchSummary(store).linkLabel,
          branchLinkType: buildBranchSummary(store).linkType,
          linkedBranches,
          categories,
          products: products.map(toPublicProduct)
        }
      });
      return;
    }
    res.status(404).json({ success: false, error: 'النشاط التجاري غير موجود' });
  } catch (error) {
    console.error('Error getting business:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب البيانات' });
  }
};

export const createContactMessage = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (!name || !email || !message) {
      res.status(400).json({ success: false, error: 'الاسم والبريد والرسالة مطلوبة' });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      res.status(400).json({ success: false, error: 'البريد الإلكتروني غير صالح' });
      return;
    }

    const contactMessage = await prisma.contactMessage.create({
      data: {
        name: name.slice(0, 120),
        email: email.slice(0, 160),
        phone: phone ? phone.slice(0, 30) : null,
        subject: (subject || 'رسالة تواصل جديدة').slice(0, 200),
        message: message.slice(0, 4000),
        status: 'new'
      }
    });

    // **الأدمن يُنبَّه فوراً.** كانت الرسالة تُحفظ في صندوقٍ لا يفتحه أحد
    // ما لم يتذكّره — وطلب الانضمام من شارة المنصّة تاجرٌ محتمل يبرد مع كل
    // ساعة انتظار. والفشل هنا لا يُسقط الإرسال: الرسالة محفوظة على أي حال.
    notifyAdmins({
      type: 'contact_message',
      event: 'contact_message.created',
      title: subject.includes('انضمام') ? 'طلب انضمام جديد' : 'رسالة تواصل جديدة',
      message: `${name}${phone ? ` · ${phone}` : ''} — ${subject || message.slice(0, 80)}`,
      link: '/admin/contact-messages',
      entityId: contactMessage.id
    }).catch(() => undefined);

    // لا يُعاد السجلّ كاملاً: معرّفه وحده يكفي من أرسل
    res.status(201).json({
      success: true,
      message: 'تم إرسال رسالتك بنجاح',
      data: { id: contactMessage.id }
    });
  } catch (error) {
    console.error('Error creating contact message:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في إرسال الرسالة' });
  }
};

// ==================== جلب بيانات الطاولة (باستخدام ID فقط) ====================

export const getTableById = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { tableId } = req.params;
    
    const table = await prisma.table.findFirst({
      where: { id: tableId, isActive: true }
    });
    
    if (!table) {
      res.status(404).json({ success: false, error: 'الطاولة غير موجودة' });
      return;
    }
    
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: table.restaurantId }
    });
    
    if (!restaurant) {
      res.status(404).json({ success: false, error: 'المطعم غير موجود' });
      return;
    }
    
    const categories = await prisma.category.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
    });
    
    const menuItems = await prisma.menuItem.findMany({
      // النافد يُعرض «نفد» — انظر التعليق في getBusinessBySlug
      where: { restaurantId: restaurant.id, isAvailable: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
    });
    
    res.json({
      success: true,
      data: {
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          // الاسم والوصف بالإنجليزية — تقرؤهما الواجهة عند تبديل
          // اللغة. الحمولة مبنيّة حقلاً حقلاً، فعمودٌ جديد يبقى
          // محجوباً حتى يُضاف هنا صراحةً.
          nameEn: restaurant.nameEn,
          descriptionEn: restaurant.descriptionEn,
          slug: restaurant.slug,
          logo: restaurant.logo,
          verified: !!restaurant.verifiedAt,
          primaryColor: restaurant.primaryColor,
          secondaryColor: restaurant.secondaryColor,
          backgroundColor: restaurant.backgroundColor,
          cardColor: restaurant.cardColor,
          surfaceColor: restaurant.surfaceColor,
          textColor: restaurant.textColor,
          mutedColor: restaurant.mutedColor,
          accentColor: restaurant.accentColor,
          fontFamily: restaurant.fontFamily,
          storefrontDesign: restaurant.storefrontDesign
        },
        table: {
          id: table.id,
          name: table.name,
          seats: table.seats,
          qrCode: table.qrCode
        },
        categories,
        menuItems: menuItems.map(withSoldOut)
      }
    });
  } catch (error) {
    console.error('Error getting table:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب بيانات الطاولة' });
  }
};

// ==================== جلب بيانات المنتج (باستخدام ID فقط) ====================

export const getProductById = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { productId } = req.params;
    
    // البحث بلا شرط التوفّر: «غير موجود» و«غير متاح» حالتان مختلفتان،
    // ودمجهما يقول لزبون فتح رابطاً صحيحاً إن الرابط خطأ — فيظنّ العطل
    // في نفسه ويغادر بدل أن ينتظر عودة المنتج أو يسأل عنه.
    const product = await prisma.product.findUnique({ where: { id: productId } });

    if (!product) {
      res.status(404).json({ success: false, error: 'المنتج غير موجود' });
      return;
    }

    if (!product.isAvailable) {
      res.status(410).json({
        success: false,
        error: 'هذا المنتج غير متاح حالياً',
        unavailable: true,
        productName: product.name
      });
      return;
    }
    
    const store = await prisma.store.findUnique({
      where: { id: product.storeId }
    });
    
    if (!store) {
      res.status(404).json({ success: false, error: 'المتجر غير موجود' });
      return;
    }
    
    const category = product.categoryId ? await prisma.category.findUnique({
      where: { id: product.categoryId }
    }) : null;
    
    res.json({
      success: true,
      data: {
        store: {
          id: store.id,
          name: store.name,
          // الاسم والوصف بالإنجليزية — تقرؤهما الواجهة عند تبديل
          // اللغة. الحمولة مبنيّة حقلاً حقلاً، فعمودٌ جديد يبقى
          // محجوباً حتى يُضاف هنا صراحةً.
          nameEn: store.nameEn,
          descriptionEn: store.descriptionEn,
          slug: store.slug,
          logo: store.logo,
          verified: !!store.verifiedAt,
          primaryColor: store.primaryColor,
          secondaryColor: store.secondaryColor,
          backgroundColor: store.backgroundColor,
          cardColor: store.cardColor,
          surfaceColor: store.surfaceColor,
          textColor: store.textColor,
          mutedColor: store.mutedColor,
          accentColor: store.accentColor,
          fontFamily: store.fontFamily,
          storefrontDesign: store.storefrontDesign,
          deliverySettings: store.deliverySettings,
          openingHours: store.openingHours,
          timezone: store.timezone
        },
        product: {
          id: product.id,
          name: product.name,
          sku: product.sku,
          description: product.description,
          price: product.price,
          stock: product.stock,
          // ملاحظة: `cost` لا يخرج هنا إطلاقاً — هامش ربح التاجر ليس
          // معلومة عامة.
          nameEn: product.nameEn,
          unit: product.unit,
          imageUrl: product.imageUrl,
          // مصفوفة مضمونة: المنتجات القديمة بصورة مفردة تعود بها هنا
          images: getPublicImages(product, 'imageUrl'),
          // الخيارات مطبَّعة: صفحة المنتج تبني منها نموذج الاختيار
          options: parseOptions((product as any).options),
          isAvailable: product.isAvailable,
          // إشارة توفّر جاهزة للعرض بدل أن تعيد الواجهة اشتقاقها
          inStock: product.isAvailable && product.stock > 0,
          category: category ? {
            id: category.id,
            name: category.name,
            nameEn: category.nameEn,
            image: category.image
          } : null,
          currency: store.currency,
          currencyContext: await getCurrencyContext(store.currency),
          currencySettings: await resolveCurrencySettings(store)
        }
      }
    });
  } catch (error) {
    console.error('Error getting product:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب بيانات المنتج' });
  }
};

// ==================== جلب طبق محدد (باستخدام ID) ====================

export const getMenuItemById = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { itemId } = req.params;
    
    const menuItem = await prisma.menuItem.findFirst({
      where: { id: itemId, isAvailable: true }
    });
    
    if (!menuItem) {
      res.status(404).json({ success: false, error: 'العنصر غير موجود' });
      return;
    }
    
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: menuItem.restaurantId }
    });
    
    if (!restaurant) {
      res.status(404).json({ success: false, error: 'المطعم غير موجود' });
      return;
    }
    
    const category = menuItem.categoryId ? await prisma.category.findUnique({
      where: { id: menuItem.categoryId }
    }) : null;
    
    res.json({
      success: true,
      data: {
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          // الاسم والوصف بالإنجليزية — تقرؤهما الواجهة عند تبديل
          // اللغة. الحمولة مبنيّة حقلاً حقلاً، فعمودٌ جديد يبقى
          // محجوباً حتى يُضاف هنا صراحةً.
          nameEn: restaurant.nameEn,
          descriptionEn: restaurant.descriptionEn,
          slug: restaurant.slug,
          logo: restaurant.logo,
          verified: !!restaurant.verifiedAt,
          primaryColor: restaurant.primaryColor,
          secondaryColor: restaurant.secondaryColor,
          backgroundColor: restaurant.backgroundColor,
          cardColor: restaurant.cardColor,
          surfaceColor: restaurant.surfaceColor,
          textColor: restaurant.textColor,
          mutedColor: restaurant.mutedColor,
          accentColor: restaurant.accentColor,
          fontFamily: restaurant.fontFamily,
          storefrontDesign: restaurant.storefrontDesign
        },
        menuItem: {
          id: menuItem.id,
          name: menuItem.name,
          description: menuItem.description,
          price: menuItem.price,
          image: menuItem.image,
          isAvailable: menuItem.isAvailable,
          category: category?.name || null
        }
      }
    });
  } catch (error) {
    console.error('Error getting menu item:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب بيانات العنصر' });
  }
};

// ==================== جلب فئات المطعم ====================

export const getCategoriesBySlug = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { slug } = req.params;
    
    const restaurant = await prisma.restaurant.findUnique({
      where: { slug }
    });
    
    if (!restaurant) {
      res.status(404).json({ success: false, error: 'المطعم غير موجود' });
      return;
    }
    
    const categories = await prisma.category.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
    });
    
    res.json({
      success: true,
      data: categories
    });
  } catch (error) {
    console.error('Error getting categories:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الفئات' });
  }
};

// ==================== جلب أطباق المطعم ====================

export const getMenuItemsBySlug = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { slug } = req.params;
    
    const restaurant = await prisma.restaurant.findUnique({
      where: { slug }
    });
    
    if (!restaurant) {
      res.status(404).json({ success: false, error: 'المطعم غير موجود' });
      return;
    }
    
    const menuItems = await prisma.menuItem.findMany({
      where: { restaurantId: restaurant.id, isAvailable: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }]
    });
    
    res.json({
      success: true,
      data: menuItems
    });
  } catch (error) {
    console.error('Error getting menu items:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب الأطباق' });
  }
};

// ==================== جلب منتجات المتجر ====================

export const getProductsBySlug = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { slug } = req.params;
    
    const store = await prisma.store.findUnique({
      where: { slug }
    });
    
    if (!store) {
      res.status(404).json({ success: false, error: 'المتجر غير موجود' });
      return;
    }
    
    const products = await prisma.product.findMany({
      where: { storeId: store.id, isAvailable: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }]
    });
    
    res.json({
      success: true,
      data: products.map(toPublicProduct)
    });
  } catch (error) {
    console.error('Error getting products:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب المنتجات' });
  }
};

// ==================== جلب طبق محدد (باستخدام ShareToken) ====================

export const getMenuItemByShareToken = async (
  req: AuthRequest,
  res: Response
): Promise<void> => {
  try {
    const { shareToken } = req.params;
    
    const menuItem = await prisma.menuItem.findFirst({
      where: { 
        id: shareToken,
        isAvailable: true 
      }
    });
    
    if (!menuItem) {
      res.status(404).json({ success: false, error: 'العنصر غير موجود' });
      return;
    }
    
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: menuItem.restaurantId }
    });
    
    if (!restaurant) {
      res.status(404).json({ success: false, error: 'المطعم غير موجود' });
      return;
    }
    
    const category = menuItem.categoryId ? await prisma.category.findUnique({
      where: { id: menuItem.categoryId }
    }) : null;
    
    res.json({
      success: true,
      data: {
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          // الاسم والوصف بالإنجليزية — تقرؤهما الواجهة عند تبديل
          // اللغة. الحمولة مبنيّة حقلاً حقلاً، فعمودٌ جديد يبقى
          // محجوباً حتى يُضاف هنا صراحةً.
          nameEn: restaurant.nameEn,
          descriptionEn: restaurant.descriptionEn,
          slug: restaurant.slug,
          logo: restaurant.logo,
          verified: !!restaurant.verifiedAt,
          primaryColor: restaurant.primaryColor,
          secondaryColor: restaurant.secondaryColor,
          backgroundColor: restaurant.backgroundColor,
          cardColor: restaurant.cardColor,
          surfaceColor: restaurant.surfaceColor,
          textColor: restaurant.textColor,
          mutedColor: restaurant.mutedColor,
          accentColor: restaurant.accentColor,
          fontFamily: restaurant.fontFamily,
          storefrontDesign: restaurant.storefrontDesign
        },
        menuItem: {
          id: menuItem.id,
          name: menuItem.name,
          description: menuItem.description,
          price: menuItem.price,
          image: menuItem.image,
          isAvailable: menuItem.isAvailable,
          category: category?.name || null
        }
      }
    });
  } catch (error) {
    console.error('Error getting menu item by token:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب بيانات العنصر' });
  }
};

// ==================== حل النطاق المخصص إلى معرّف نشاط تجاري ====================

/**
 * GET /api/public/resolve-host?host=mystore.com
 *
 * تستخدمه الواجهة عندما يصل زائر عبر نطاق مخصص: لا يوجد slug في الرابط
 * ولا subdomain يمكن استخراجه، فنسأل الخادم عن النشاط التجاري لهذا المضيف.
 * يقرأ بيانات عامة فقط ولا يكشف أي نشاط غير موثّق أو غير نشط.
 */
// ==================== هوية الواجهة من المضيف ====================

/**
 * هوية التاجر لصفحات لا تعرض بضاعة — الدخول والتسجيل والحساب.
 *
 * زبونٌ فتح `mystore.com` ثم ضغط «تسجيل الدخول» كان يجد اسم المنصّة وشعارها
 * فجأة: يظنّ أنه غادر متجر من يثق به إلى موقع لا يعرفه، ويتردّد في كتابة
 * رقمه. الصفحة يجب أن تلبس هوية النطاق الذي فُتحت منه.
 *
 * وهي مستقلّة عن `/public/:identifier` عمداً: تلك تُرجع الأصناف والمنتجات
 * كلّها — حِمل لا معنى له خلف نموذج فيه حقلان.
 */
export const getHostBrand = async (req: Request, res: Response): Promise<void> => {
  try {
    const queryHost = typeof req.query.host === 'string' ? req.query.host : '';
    const headerHost = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
    const host = normalizeDomain(queryHost || headerHost);

    if (!host) {
      res.status(400).json({ success: false, error: 'المضيف غير محدد' });
      return;
    }

    const SELECT = {
      id: true,
      name: true,
      slug: true,
      subdomain: true,
      logo: true,
      primaryColor: true,
      secondaryColor: true,
      backgroundColor: true,
      cardColor: true,
      surfaceColor: true,
      textColor: true,
      mutedColor: true,
      accentColor: true,
      storefrontDesign: true,
      fontFamily: true,
      isActive: true
    } as const;

    // النطاق المخصّص أولاً — هو الحالة التي لا يحمل فيها المضيف أي معرّف
    const byCustomDomain = await resolveBusinessByCustomDomain(host);

    let type: 'restaurant' | 'store' | null = byCustomDomain ? byCustomDomain.type : null;
    let record: any = null;

    if (byCustomDomain) {
      record =
        byCustomDomain.type === 'restaurant'
          ? await prisma.restaurant.findUnique({ where: { id: byCustomDomain.id }, select: SELECT })
          : await prisma.store.findUnique({ where: { id: byCustomDomain.id }, select: SELECT });
    } else {
      const identifier = extractSubdomainFromHost(host);
      if (identifier) {
        record = await prisma.store.findFirst({
          where: { OR: [{ subdomain: identifier }, { slug: identifier }], isActive: true },
          select: SELECT
        });
        type = record ? 'store' : null;

        if (!record) {
          record = await prisma.restaurant.findFirst({
            where: { OR: [{ subdomain: identifier }, { slug: identifier }], isActive: true },
            select: SELECT
          });
          type = record ? 'restaurant' : null;
        }
      }
    }

    if (!record) {
      // النطاق الرئيسي ليس خطأً: الواجهة تفهم `null` على أنه «هوية المنصّة»
      res.json({ success: true, data: null });
      return;
    }

    res.json({ success: true, data: { ...record, type } });
  } catch (error) {
    console.error('خطأ في جلب هوية المضيف:', error);
    // الفشل لا يمنع تسجيل الدخول — تُعرض هوية المنصّة
    res.json({ success: true, data: null });
  }
};

export const resolveHost = async (req: Request, res: Response): Promise<void> => {
  try {
    const queryHost = typeof req.query.host === 'string' ? req.query.host : '';
    const headerHost = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
    const host = normalizeDomain(queryHost || headerHost);

    if (!host) {
      res.status(400).json({ success: false, error: 'المضيف غير محدد' });
      return;
    }

    const business = await resolveBusinessByCustomDomain(host);
    if (business) {
      res.json({
        success: true,
        data: {
          identifier: business.slug,
          slug: business.slug,
          subdomain: business.subdomain,
          type: business.type,
          source: 'custom_domain'
        }
      });
      return;
    }

    const subdomain = extractSubdomainFromHost(host);
    if (subdomain) {
      res.json({
        success: true,
        data: { identifier: subdomain, slug: null, subdomain, type: null, source: 'subdomain' }
      });
      return;
    }

    res.status(404).json({ success: false, error: 'لا يوجد نشاط تجاري مرتبط بهذا النطاق' });
  } catch (error) {
    console.error('Error resolving host:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تحديد النطاق' });
  }
};


// ==================== كتالوج الإضافات العامّ ====================

/**
 * الإضافات المدفوعة بأسعارها — لصفحة الأسعار العامّة.
 *
 * كان الكتالوج خلف تسجيل الدخول وحده، فيرى الزائر «كإضافة» في جدول المقارنة
 * ولا يعرف بكم. المنافس يعرض إضافاته بأسعارها تحت الخطط، والتاجر الذي
 * يقارن يريد الرقم قبل أن يسجّل. السعر بالدولار وحدة حساب، والليرة بسعر
 * الصرف الموحّد — نفس `withDisplayPrices` التي تسعّر الخطط.
 */
const loadPublicAddons = async () =>
  withDisplayPrices(
    await prisma.feature.findMany({
      where: { isActive: true, isCore: false, price: { gt: 0 } },
      select: { code: true, name: true, nameEn: true, description: true, group: true, price: true, isOneTime: true },
      orderBy: [{ group: 'asc' }, { price: 'asc' }]
    })
  );
const addonsCache = createDataCache<Awaited<ReturnType<typeof loadPublicAddons>>>({ ttlMs: SINGLE_TTL_MS });

export const getPublicAddons = async (_req: Request, res: Response): Promise<void> => {
  try {
    const addons = await addonsCache('active', loadPublicAddons);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ success: true, data: addons });
  } catch (error) {
    console.error('خطأ في جلب الإضافات:', error);
    res.status(500).json({ success: false, error: 'تعذّر جلب الإضافات' });
  }
};


// ==================== «أعلمني حين يتوفّر» ====================

/**
 * يسجّل طلب إشعارٍ لمنتجٍ نافد أو قادم.
 *
 * بلا حساب: بريدٌ أو هاتف يكفي — مطالبة الزائر بإنشاء حسابٍ ليعرف موعد عودة
 * منتجٍ تجعله يغادر. والمسجَّل يُعرَف من رمزه فلا يُسأل شيئاً.
 *
 * **ومرّةً لكل جهة:** طلبٌ ثانٍ من البريد نفسه لا يُكرَّر — ويُردّ بنجاح،
 * فمن ضغط مرّتين لا يرى خطأً.
 */
export const requestStockAlert = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { productId } = req.params;
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160) || null;
    const phone = String(req.body?.phone || '').replace(/[^\d+]/g, '').slice(0, 20) || null;
    const name = String(req.body?.name || '').replace(/<[^>]*>/g, '').trim().slice(0, 80) || null;
    const userId = req.user?.id || null;

    if (!userId && !email && !phone) {
      res.status(400).json({ success: false, error: 'اكتب بريدك أو رقم هاتفك لنُعلمك' });
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      res.status(400).json({ success: false, error: 'البريد الإلكتروني غير صالح' });
      return;
    }
    if (phone && phone.replace(/\D/g, '').length < 7) {
      res.status(400).json({ success: false, error: 'رقم الهاتف غير صالح' });
      return;
    }

    const product = await prisma.product.findFirst({
      where: { id: productId, isAvailable: true, store: { isActive: true } },
      select: { id: true, storeId: true, stock: true, comingSoon: true }
    });
    if (!product) {
      res.status(404).json({ success: false, error: 'المنتج غير موجود' });
      return;
    }
    if (!product.comingSoon && product.stock > 0) {
      res.status(400).json({ success: false, error: 'المنتج متوفّر الآن — يمكنك طلبه مباشرةً' });
      return;
    }

    const contact = [
      ...(userId ? [{ userId }] : []),
      ...(email ? [{ email }] : []),
      ...(phone ? [{ phone }] : [])
    ];
    const existing = await prisma.stockAlert.findFirst({
      where: { productId, notifiedAt: null, OR: contact }
    });
    if (!existing) {
      await prisma.stockAlert.create({
        data: { productId, storeId: product.storeId, userId, email, phone, name }
      });
    }

    const waiting = await prisma.stockAlert.count({ where: { productId, notifiedAt: null } });
    res.status(existing ? 200 : 201).json({ success: true, data: { waiting } });
  } catch (error) {
    console.error('خطأ في طلب الإشعار:', error);
    res.status(500).json({ success: false, error: 'تعذّر تسجيل طلبك الآن' });
  }
};
