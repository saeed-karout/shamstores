// backend/src/controllers/pwaController.ts
//
// تطبيق مثبَّت **باسم المتجر وهويته** لا باسم المنصّة.
//
// **لماذا بيانٌ لكل متجر:** الزبون يثبّت متجرَ خالد لا منصّةً يسمع بها أوّل
// مرّة. وأيقونةٌ باسم «شام ستورز» على شاشته تعني أنه لن يجدها حين يبحث عن
// المتجر، ولن يعرف أيّها إن ثبّت متجرين.
//
// **وهي ميزةٌ تُشترى:** لذلك الاستحقاق يُفحص هنا في الخادم لا في الواجهة —
// بيانٌ يُخدَم بلا فحصٍ يعني ميزةً مدفوعة تعمل مجاناً لمن يعرف رابطها.

import { Request, Response } from 'express';
import sharp from 'sharp';
import { createHash } from 'crypto';
import prisma from '../services/prisma';
import { LONG_TTL_MS, createDataCache } from '../utils/dataCache';
import { createHandleGate } from '../utils/businessHandles';
import { BusinessType } from '../services/entitlement.service';
import {
  getPwaPromptMessage,
  hasActivePwaAssignment,
  hasPaidPwaPlan
} from '../services/pwaEntitlement.service';
import { resolveBusinessSeo } from '../services/seo.service';
import { governorateName, isGovernorate } from '../config/syria';

export const PWA_FEATURE = 'pwa';

/**
 * بصمة ما تُرسم منه الأيقونة: الشعار والاسم (لبديل الحرف) والألوان.
 *
 * رابط الأيقونة ثابت (`pwa-icon/192.png`) ويُخزَّن يوماً في المتصفّح وعلى
 * Cloudflare — فتغيير الشعار لم يكن يصل إلى أيقونة التطبيق المثبَّت. الإصدار
 * في الرابط يجعله رابطاً جديداً حين يتغيّر ما رُسمت منه، ويُبقيه هو نفسه
 * (فيبقى مخزَّناً) ما لم يتغيّر.
 */
const iconVersion = (business: Business): string =>
  createHash('sha1')
    .update([business.logo || '', business.name, business.primaryColor, business.backgroundColor].join('|'))
    .digest('hex')
    .slice(0, 10);

interface Business {
  id: string;
  type: BusinessType;
  name: string;
  slug: string;
  logo: string | null;
  primaryColor: string;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  cardColor: string;
  mutedColor: string;
  pwaShortName: string | null;
  pwaPromptMessage: string | null;
  subdomain: string | null;
  customDomain: string | null;
}

/** بلا شرط التفعيل: الموقوف يُترك لكل مسارٍ يردّ عليه بطريقته */
const isKnownHandle = createHandleGate(async () => {
  const select = { slug: true, subdomain: true } as const;
  return [
    ...(await prisma.restaurant.findMany({ select })),
    ...(await prisma.store.findMany({ select }))
  ];
});

/**
 * يجد النشاط بالمعرّف اللفظي.
 *
 * المطاعم أوّلاً ثمّ المتاجر — والـ`slug` فريدٌ في كلٍّ منهما على حدة، فقد
 * يتصادمان نظرياً. الترتيب ثابتٌ هنا وفي بقيّة المنصّة فلا يختلف الجواب
 * باختلاف المسار.
 */
const findBusiness = async (slug: string): Promise<Business | null> => {
  if (!(await isKnownHandle(slug))) return null;

  const select = {
    id: true,
    name: true,
    slug: true,
    logo: true,
    primaryColor: true,
    backgroundColor: true,
    accentColor: true,
    textColor: true,
    cardColor: true,
    mutedColor: true,
    pwaShortName: true,
    pwaPromptMessage: true,
    subdomain: true,
    customDomain: true
  } as const;

  const restaurant = await prisma.restaurant.findUnique({ where: { slug }, select });
  if (restaurant) return { ...restaurant, type: 'restaurant' };

  const store = await prisma.store.findUnique({ where: { slug }, select });
  if (store) return { ...store, type: 'store' };

  return null;
};

/**
 * نطاق التطبيق داخل الموقع.
 *
 * **يُسأل: هل هذا نطاق المتجر نفسه؟ — لا: هل هو نطاق المنصّة؟**
 *
 * كان السؤال معكوساً، يقارن `req.hostname` بـ`APP_DOMAIN`. والطلب يمرّ عبر
 * Cloudflare إلى Heroku فتصل الترويسة باسمٍ غير اسم النطاق العامّ،
 * فيُحسَب كل طلبٍ «نطاقاً خاصّاً» ويخرج البيان بـ`scope: "/"` و
 * `start_url: "/"` — أي أن زبوناً يثبّت «Disney Store» يفتح **صفحة
 * المنصّة الرئيسية**. عطلٌ صامت: البيان صحيح البنية، والأيقونة صحيحة،
 * والتطبيق يفتح المكان الخطأ.
 *
 * والسؤال الجديد لا يحتاج معرفة نطاق المنصّة أصلاً: يقارن المضيف بنطاق
 * **هذا المتجر** المخزَّن في سجلّه. فإن طابقه فهو بيته وله الجذر، وإلا
 * فهو ضيفٌ على نطاقٍ مشترك وله `/<slug>`.
 */
const hostOf = (req: Request): string =>
  String(req.headers['x-forwarded-host'] || req.hostname || '')
    .split(',')[0]
    .trim()
    .toLowerCase();

const isOwnDomain = (req: Request, business: Business): boolean => {
  const host = hostOf(req);
  if (!host) return false;

  const custom = (business.customDomain || '').toLowerCase().replace(/^www\./, '');
  if (custom && (host === custom || host === `www.${custom}`)) return true;

  // النطاق الفرعي: `<subdomain>.shamstores.com` بيتُ المتجر أيضاً
  const sub = (business.subdomain || '').toLowerCase();
  if (sub && host.split('.')[0] === sub) return true;

  return false;
};

const scopeFor = (req: Request, business: Business): { scope: string; start: string } => {
  if (isOwnDomain(req, business)) return { scope: '/', start: '/' };
  return { scope: `/${business.slug}`, start: `/${business.slug}` };
};

const hexOrDefault = (value: string | null | undefined, fallback: string): string =>
  /^#[0-9a-fA-F]{6}$/.test(value || '') ? (value as string) : fallback;

/**
 * Plan-provided PWA access requires a paid plan. Explicit feature assignments
 * remain valid for businesses that purchased the add-on while on a free plan.
 */
const hasPwaEntitlement = async (business: Business): Promise<boolean> => {
  const now = new Date();
  const assignments = await prisma.businessFeature.findMany({
    where: {
      businessId: business.id,
      businessType: business.type,
      isEnabled: true,
      OR: [{ expiresAt: null }, { expiresAt: { gte: now } }]
    },
    select: { featureCode: true, isEnabled: true, expiresAt: true }
  });
  if (hasActivePwaAssignment(assignments, now)) return true;

  const record = business.type === 'restaurant'
    ? await prisma.restaurant.findUnique({ where: { id: business.id }, select: { plan: true } })
    : await prisma.store.findUnique({ where: { id: business.id }, select: { plan: true } });
  return hasPaidPwaPlan(record?.plan);
};

// ==================== البيان ====================

export const getStoreManifest = async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || '').trim();
    const business = await findBusiness(slug);

    if (!business) {
      res.status(404).json({ success: false, error: 'النشاط غير موجود' });
      return;
    }

    // **٤٠٤ لا بيانٌ افتراضيّ:** غياب البيان يعني أن المتصفّح لا يعرض
    // «تثبيت» أصلاً. أمّا خدمةُ بيانٍ باسم المنصّة لمن لم يشترِ فتعني
    // أيقونةً باسمنا على شاشة زبونه — وهو أسوأ من غياب الميزة.
    const entitled = await hasPwaEntitlement(business);
    if (!entitled) {
      res.status(404).json({ success: false, error: 'الميزة غير مفعّلة لهذا النشاط' });
      return;
    }

    const { scope, start } = scopeFor(req, business);
    const theme = hexOrDefault(business.primaryColor, '#0D4A3A');
    const background = hexOrDefault(business.backgroundColor, '#082E24');
    const base = `/api/public/${encodeURIComponent(business.slug)}/pwa-icon`;

    const manifest = {
      // `id` ثابتٌ ومستقلّ عن `start_url`: تغييرُ الأخير لاحقاً كان
      // سيجعل المتصفّح يعدّ التطبيق تطبيقاً جديداً فيفقد الزبون تثبيته
      id: `/${business.slug}?pwa`,
      name: business.name,
      // ما كتبه التاجر إن كتب — والقطع الآليّ آخرَ حلّ لا أوّله
      short_name: (business.pwaShortName || business.name).slice(0, 24),
      description: `اطلب من ${business.name} وتابع طلبك.`,
      lang: 'ar',
      dir: 'rtl',
      start_url: `${start}?source=pwa`,
      scope,
      display: 'standalone',
      orientation: 'portrait',
      background_color: background,
      theme_color: theme,
      icons: (() => {
        const v = `?v=${iconVersion(business)}`;
        return [
          { src: `${base}/192.png${v}`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `${base}/512.png${v}`, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: `${base}/maskable-192.png${v}`, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: `${base}/maskable-512.png${v}`, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ];
      })()
    };

    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    // ساعةٌ لا سنة: التاجر يغيّر شعاره أو اسمه، وبيانٌ مخزَّن طويلاً يترك
    // التطبيق المثبَّت على هوية قديمة بلا سبيلٍ لتصحيحها
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(manifest);
  } catch (error) {
    console.error('getStoreManifest failed:', error);
    res.status(500).json({ success: false, error: 'تعذّر توليد البيان' });
  }
};

// ==================== الأيقونات ====================

/** يجلب الشعار من مخزنه — بمهلةٍ قصيرة فلا يعلّق الطلب على مخزنٍ بطيء */
const fetchLogo = async (url: string): Promise<Buffer | null> => {
  try {
    const absolute = /^https?:\/\//i.test(url)
      ? url
      : `${process.env.R2_PUBLIC_URL || ''}/${url.replace(/^\/+/, '')}`;
    if (!/^https?:\/\//i.test(absolute)) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(absolute, { signal: controller.signal });
    clearTimeout(timer);

    if (!response.ok) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length > 0 ? buffer : null;
  } catch (error) {
    console.warn('fetchLogo failed:', error instanceof Error ? error.message : error);
    return null;
  }
};

/**
 * أيقونةٌ من الحرف الأوّل — حين لا شعار للمتجر.
 *
 * **البديل ليس «بلا أيقونة»:** المتصفّح يشترط أيقونةً ٥١٢ ليعرض التثبيت
 * أصلاً. فمتجرٌ لم يرفع شعاراً كان سيشتري الميزة ولا يجدها تعمل، بلا أن
 * يُقال له لماذا.
 */
const letterIcon = (name: string, size: number, bg: string, fg: string): Buffer => {
  const letter = (Array.from(name.trim())[0] || '؟')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <rect width="${size}" height="${size}" fill="${bg}"/>
    <text x="50%" y="50%" dy=".35em" text-anchor="middle"
      font-family="system-ui, -apple-system, 'Segoe UI', sans-serif"
      font-size="${Math.round(size * 0.5)}" font-weight="700" fill="${fg}">${letter}</text>
  </svg>`;
  return Buffer.from(svg);
};

export const getStoreIcon = async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || '').trim();
    const file = String(req.params.file || '');

    const match = /^(maskable-)?(192|512)\.png$/.exec(file);
    if (!match) {
      res.status(404).json({ success: false, error: 'أيقونة غير معروفة' });
      return;
    }
    const maskable = Boolean(match[1]);
    const size = Number(match[2]);

    const business = await findBusiness(slug);
    if (!business) {
      res.status(404).json({ success: false, error: 'النشاط غير موجود' });
      return;
    }

    const entitled = await hasPwaEntitlement(business);
    if (!entitled) {
      res.status(404).json({ success: false, error: 'الميزة غير مفعّلة' });
      return;
    }

    const bg = hexOrDefault(business.primaryColor, '#0D4A3A');
    const logo = business.logo ? await fetchLogo(business.logo) : null;

    let png: Buffer;

    if (logo) {
      // **المقنَّعة تُصغَّر إلى ٦٠٪ داخل خلفية مصمتة:** أندرويد يقتطعها
      // دائرةً أو معيّناً، وشعارٌ يملأ المربّع تُقصّ أطرافه. والعادية
      // تُحاط بخلفيةٍ أيضاً لأن شعاراً شفّافاً يختفي على خلفية داكنة.
      const inner = maskable ? Math.round(size * 0.6) : Math.round(size * 0.78);

      const resized = await sharp(logo, { density: 400 })
        .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();

      png = await sharp({
        create: { width: size, height: size, channels: 4, background: bg }
      })
        .composite([{ input: resized, gravity: 'center' }])
        .png()
        .toBuffer();
    } else {
      // **بديل الحرف يُرسَم بمقاسه النهائي مباشرةً — بلا تصغيرٍ ثانٍ.**
      //
      // تمريره في مسار الشعار كان يُصغّره مرّتين: حجم خطٍّ نصفُ اللوحة، ثمّ
      // تصغيرٌ إلى ٧٨٪ — فيخرج الحرف بثلث الأيقونة تقريباً، تائهاً في
      // مربّعٍ فارغ. وهو أصلاً يحمل خلفيته وحوافه الصحيحة.
      png = await sharp(letterIcon(business.name, size, bg, '#FFFFFF'), { density: 400 })
        .png()
        .toBuffer();
    }

    res.setHeader('Content-Type', 'image/png');
    // رابطٌ مُصدَر يتغيّر بتغيّر الشعار، فيُخزَّن سنة. والرابط العاري (بيانٌ
    // قديم مخزَّن لم يحمل الإصدار بعد) يبقى يوماً كما كان
    res.setHeader(
      'Cache-Control',
      req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=86400'
    );
    res.send(png);
  } catch (error) {
    console.error('getStoreIcon failed:', error);
    res.status(500).json({ success: false, error: 'تعذّر توليد الأيقونة' });
  }
};

/**
 * أيقونة المتجر في نتائج البحث والتبويب — لكل متجر، بلا شرط باقة.
 *
 * **لماذا لا يكفي رابط الشعار على الـCDN:** جوجل يطلب أيقونةً مربّعة،
 * وشعارات التجّار كثيراً ما تكون مستطيلة؛ ويرجع إلى `/favicon.ico` على
 * النطاق نفسه، وكان يردّ صفحة HTML. فكان يعرض أيقونة المنصّة لكل متجر.
 *
 * الحافّة تخدمها على `/favicon.ico` و`/favicon-48.png` … من نطاق المتجر
 * نفسه، لأن ردود `/api/` تحمل ترويسة noindex (انظر الـ Worker).
 */
export const getStoreFavicon = async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || '').trim();
    const match = /^(48|96|144|180|192)\.png$/.exec(String(req.params.file || ''));
    if (!slug || !match) {
      res.status(404).json({ success: false, error: 'أيقونة غير معروفة' });
      return;
    }
    const size = Number(match[1]);

    if (!(await isKnownHandle(slug))) {
      res.status(404).json({ success: false, error: 'النشاط غير موجود' });
      return;
    }

    const select = {
      name: true,
      slug: true,
      logo: true,
      primaryColor: true,
      seoSettings: true,
      isActive: true
    } as const;
    const where = { OR: [{ slug }, { subdomain: slug }] };
    const business =
      (await prisma.restaurant.findFirst({ where, select })) || (await prisma.store.findFirst({ where, select }));
    if (!business || business.isActive === false) {
      res.status(404).json({ success: false, error: 'النشاط غير موجود' });
      return;
    }

    const source = resolveBusinessSeo(business as any, 'store').favicon;
    const bg = hexOrDefault(business.primaryColor, '#0D4A3A');
    const image = source ? await fetchLogo(source) : null;

    let png: Buffer;
    if (image) {
      // أيقونة آبل (١٨٠) تُعرض على خلفيةٍ مصمتة دائماً، فنملؤها نحن بلون
      // المتجر. والبقية شفّافة: جوجل والمتصفّح يضعانها على خلفيتهما
      const apple = size === 180;
      const inner = apple ? Math.round(size * 0.78) : size;
      const resized = await sharp(image, { density: 400 })
        .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      png = await sharp({
        create: {
          width: size,
          height: size,
          channels: 4,
          background: apple ? bg : { r: 0, g: 0, b: 0, alpha: 0 }
        }
      })
        .composite([{ input: resized, gravity: 'center' }])
        .png()
        .toBuffer();
    } else {
      png = await sharp(letterIcon(business.name, size, bg, '#FFFFFF'), { density: 400 }).png().toBuffer();
    }

    res.setHeader('Content-Type', 'image/png');
    // الرابط المُصدَر (`?v=`) يتغيّر مع الشعار فيُخزَّن سنة؛ و`/favicon.ico`
    // العاري يطلبه الزاحف بلا إصدار، فيُخزَّن يوماً ليلحق بأيّ شعارٍ جديد
    res.setHeader('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=86400');
    res.send(png);
  } catch (error) {
    console.error('getStoreFavicon failed:', error);
    res.status(500).json({ success: false, error: 'تعذّر توليد الأيقونة' });
  }
};

/**
 * هل لهذا النشاط تطبيقٌ خاصّ؟ — تقرؤها الواجهة لتقرّر عرض دعوة التثبيت.
 *
 * منفذٌ منفصل عن البيان لأن الواجهة تحتاج الجواب **قبل** أن تحقن الوسم،
 * ولأن ٤٠٤ على البيان يظهر خطأً في وحدة تحكّم المتصفّح لكل متجرٍ لم يشترِ.
 */
export const getPwaStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const business = await findBusiness(String(req.params.slug || '').trim());
    if (!business) {
      res.json({ success: true, data: { enabled: false } });
      return;
    }

    const enabled = await hasPwaEntitlement(business);
    // الهوية تُرسل مع الحالة: نافذة التثبيت تُرسم بألوان المتجر لا
    // بألوان المنصّة، وطلبٌ ثانٍ لجلبها كان سيؤخّر ظهورها
    res.json({
      success: true,
      data: {
        enabled,
        name: enabled ? business.name : null,
        shortName: enabled ? business.pwaShortName || null : null,
        message: getPwaPromptMessage(enabled, business.pwaPromptMessage),
        themeColor: enabled ? hexOrDefault(business.primaryColor, '#0D4A3A') : null,
        iconVersion: enabled ? iconVersion(business) : null,
        theme: enabled
          ? {
              primary: hexOrDefault(business.primaryColor, '#0D4A3A'),
              background: hexOrDefault(business.backgroundColor, '#082E24'),
              accent: hexOrDefault(business.accentColor, '#C8E235'),
              text: hexOrDefault(business.textColor, '#E8F5E9'),
              card: hexOrDefault(business.cardColor, '#112E23'),
              muted: hexOrDefault(business.mutedColor, '#9DC4AC')
            }
          : null
      }
    });
  } catch (error) {
    console.error('getPwaStatus failed:', error);
    res.status(500).json({ success: false, error: 'تعذّر تحميل حالة تطبيق المتجر' });
  }
};

// ==================== بيانات محرّكات البحث ====================

/**
 * ملخّصٌ خفيف لحقن وسوم الصفحة على حافّة Cloudflare.
 *
 * **لماذا منفذٌ مستقلّ عن `/public/:slug`:** ذاك يردّ كل شيء — الفئات
 * والأصناف والإعدادات وساعات العمل — ويُنادى هنا **قبل** أن يُخدَم HTML
 * لكل زائر. فكل كيلوبايتٍ زائد تأخيرٌ في أوّل بايت، لا تأخيرٌ بعد التحميل.
 *
 * **ولا يُشترط شراء ميزة:** ظهورُ متجر التاجر في جوجل ليس إضافةً تُباع بل
 * سببُ وجود المنصّة. وهو أيضاً ما تفعله المنصّات المنافسة بلا مقابل.
 */
const seoCache = createDataCache<Record<string, unknown>>({ ttlMs: LONG_TTL_MS, max: 1000 });

const buildSeoSummary = async (slug: string, productId: string): Promise<Record<string, unknown>> => {

  const select = {
    id: true,
    name: true,
    slug: true,
    description: true,
    logo: true,
    coverImage: true,
    currency: true,
    isActive: true,
    backgroundColor: true,
    textColor: true,
    mutedColor: true,
    accentColor: true,
    subdomain: true,
    customDomain: true,
    customDomainVerified: true,
    seoSettings: true,
    // للعنوان المشتقّ («… في دمشق») وللبيانات المنظّمة: عنوانٌ وهاتف
    // وموقع يجعل جوجل يعرف المتجر نشاطاً محلّياً في مدينة، لا موقعاً مجهولاً
    souqCategory: true,
    souqGovernorate: true,
    phone: true,
    address: true,
    latitude: true,
    longitude: true
  } as const;

  // بالمعرّف أو النطاق الفرعي: الحافّة على `name.shamstores.com` لا تعرف
  // إلا الجزء الأوّل من المضيف، وقد يختلف عن `slug` في حساباتٍ قديمة
  const where = { OR: [{ slug }, { subdomain: slug }] };
  const restaurant = await prisma.restaurant.findFirst({ where, select });
  const store = restaurant ? null : await prisma.store.findFirst({ where, select });
  const business = restaurant || store;
  const type: BusinessType = restaurant ? 'restaurant' : 'store';

  // النشاط الموقوف لا يُفهرَس: صفحةٌ تظهر في جوجل ثمّ تُفتح فتقول «غير
  // موجود» تضرّ ترتيب النطاق كلّه لا صفحتها وحدها
  if (!business || business.isActive === false) {
    return { found: false };
  }

  // اثنا عشر صنفاً: ما يكفي ليفهم المحرّك ما يبيعه المتجر، ولا يُثقل
  // الاستجابة التي تسبق كل صفحة
  const items = restaurant
    ? await prisma.menuItem.findMany({
        where: { restaurantId: business.id, isAvailable: true },
        select: { id: true, name: true, nameEn: true, price: true, image: true },
        orderBy: [{ isPopular: 'desc' }, { position: 'asc' }],
        take: 12
      })
    : await prisma.product.findMany({
        where: { storeId: business.id, isAvailable: true },
        select: { id: true, name: true, nameEn: true, price: true, imageUrl: true },
        orderBy: [{ isPopular: 'desc' }, { createdAt: 'desc' }],
        take: 12
      });

  // ما ضبطه التاجر من إعدادات البحث، وإلا المشتقّ — المصدر نفسه الذي
  // تكتب منه الواجهة وسومها بعد التحميل، فلا يرى جوجل عنواناً وواتساب آخر
  const seo = resolveBusinessSeo(business as any, type);

  // صفحة منتجٍ بعينه: عنوانها وصورتها وسعرها لا عنوان المتجر
  let product: Record<string, unknown> | null = null;
  if (productId) {
    if (restaurant) {
      const row = await prisma.menuItem.findFirst({
        where: { id: productId, restaurantId: business.id, isAvailable: true },
        select: { id: true, name: true, description: true, price: true, image: true, trackStock: true, stock: true }
      });
      if (row) {
        product = {
          id: row.id,
          name: row.name,
          description: row.description || null,
          price: Number(row.price) || 0,
          image: row.image || null,
          inStock: !(row.trackStock && (row.stock ?? 0) <= 0)
        };
      }
    } else {
      const row = await prisma.product.findFirst({
        where: { id: productId, storeId: business.id, isAvailable: true },
        select: {
          id: true,
          name: true,
          description: true,
          seoTitle: true,
          price: true,
          imageUrl: true,
          stock: true,
          sku: true,
          ratingAvg: true,
          ratingCount: true
        }
      });
      if (row) {
        product = {
          id: row.id,
          name: row.name,
          description: row.description || null,
          seoTitle: row.seoTitle || null,
          price: Number(row.price) || 0,
          image: row.imageUrl || null,
          sku: row.sku,
          inStock: row.stock > 0,
          ratingAvg: row.ratingCount > 0 ? row.ratingAvg : null,
          ratingCount: row.ratingCount
        };
      }
    }
  }

  return {
    found: true,
    type,
    seo,
    product,
    name: business.name,
    description: business.description || null,
    logo: business.logo || null,
    cover: business.coverImage || null,
    currency: business.currency || 'SYP',
    phone: business.phone?.trim() || null,
    address: business.address?.trim() || null,
    city: isGovernorate(business.souqGovernorate) ? governorateName(business.souqGovernorate) : null,
    geo:
      typeof business.latitude === 'number' && typeof business.longitude === 'number'
        ? { latitude: business.latitude, longitude: business.longitude }
        : null,
    // ألوان المتجر: النصّ المحقون يُرسَم بها فلا تبدو ومضته عطلاً
    // قبل أن يستبدله التطبيق
    theme: {
      background: hexOrDefault((business as any).backgroundColor, '#082E24'),
      text: hexOrDefault((business as any).textColor, '#E8F5E9'),
      muted: hexOrDefault((business as any).mutedColor, '#9DC4AC'),
      accent: hexOrDefault((business as any).accentColor, '#C8E235')
    },
    // `id` و`slug` لروابط المنتجات في النصّ المحقون (انظر listedProductUrl
    // في functions/_seo.js)
    slug: business.slug,
    products: items.map((row: any) => ({
      id: row.id,
      name: row.name,
      nameEn: row.nameEn || null,
      price: Number(row.price) || 0,
      image: row.image || row.imageUrl || null
    }))
  };
};

export const getSeoSummary = async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = String(req.params.slug || '').trim();
    const productId = typeof req.query.product === 'string' ? req.query.product.trim() : '';
    const data = (await isKnownHandle(slug))
      ? await seoCache(JSON.stringify([slug, productId]), () => buildSeoSummary(slug, productId))
      : { found: false };
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ success: true, data });
  } catch (error) {
    console.error('getSeoSummary failed:', error);
    // خطأٌ لا «غير موجود»: الحافّة صارت تُرجع ٤٠٤ حين يقول الخادم
    // `found: false`، فعطلٌ عابرٌ في قاعدة البيانات كان سيُعلن متجراً حقيقياً
    // غير موجود. بحالة ٥٠٣ تتخطّى الحافّة الحقن وتخدم الصفحة كما هي، ولا
    // تخزّن الردّ.
    res.set('Cache-Control', 'no-store');
    res.status(503).json({ success: false, error: 'seo summary unavailable' });
  }
};

export default { getStoreManifest, getStoreIcon, getPwaStatus, getSeoSummary };
