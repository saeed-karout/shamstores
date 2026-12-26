// functions/[slug].js
//
// حقن هوية المتجر في HTML على حافّة Cloudflare — قبل أن يصل إلى الزائر.
//
// **المشكلة التي يحلّها، مقيسةً لا مقدَّرة:** التطبيق يُصيَّر في المتصفّح،
// وزاحف جوجل لا ينفّذ الجافاسكربت. فطلبُ `/disneystore` بهوية Googlebot كان
// يُرجع ٦٣ محرفاً من النصّ المرئيّ، كلّها عنوان المنصّة العامّ — أي أن كل
// متاجر المنصّة صفحةٌ واحدة مكرّرة في نظر جوجل.
//
// **ولماذا هذا لا Next.js:** التصيير على الخادم يعني إعادة كتابة التطبيق
// وخادم Node يُدار ويُكلَّف. وهذا الملفّ يعدّل HTML أثناء مروره بـ
// `HTMLRewriter` — بلا تصيير، وبلا خادم، وبلا لمس التطبيق.
//
// **وليس تمويهاً (cloaking):** الحقن واحدٌ للجميع، لا يقرأ `User-Agent`
// ولا يبدّل المحتوى للزاحف. ونفس المنتجات تظهر في التطبيق بعد تحميله.
//
// **والفشل مفتوح دائماً:** أي خطأ يُعيد الصفحة كما هي بلا حقن. صفحةٌ بلا
// وسوم أفضل من صفحةٍ لا تُخدَم.

import { lookupSeo, injectSeo, tag, canonicalOriginOf, permanentRedirect, notFound } from './_seo.js';

const APP_DOMAIN = 'shamstores.com';

/**
 * مسارات التطبيق التي ليست متاجر.
 *
 * `[slug]` يعترض **كل** مسارٍ من جزءٍ واحد — بما فيها `/login` و
 * `/dashboard`. وبلا هذه القائمة كان كل فتحٍ للوحة يُطلق نداءً إلى الخادم
 * بلا فائدة.
 */
const RESERVED = new Set([
  'about', 'admin', 'analytics', 'contact', 'coupons', 'dashboard', 'delivery',
  'drivers', 'faq', 'features', 'finance', 'login', 'maintenance', 'marketing',
  'menu', 'orders', 'plans', 'privacy', 'profile', 'qr-codes', 'register',
  'settings', 'staff', 'tables', 'terms', 'favorites', 'my-orders', 'cart',
  'checkout', 'search', 'store', 'restaurant', 'api', 'assets', 'icons', 'platform',
  // صفحاتٌ أخرى من جزءٍ واحد في App.tsx — الآن وقد صار «ليس متجراً» يعني
  // ٤٠٤، يجب ألّا تفوت القائمةَ صفحةٌ حقيقية
  'forgot-password', 'help', 'reservations', 'verification', 'souq',
  // صفحات الهبوط — frontend/src/content/landing.json
  'menu-qr', 'online-store-syria', 'pricing', 'restaurant-online-ordering', 'cafe-menu',
  'clothing-store', 'electronics-store', 'beauty-store', 'pharmacy-online', 'grocery-online',
  // قسم الأدلّة — frontend/src/content/guides (و/guides/<slug> من جزأين لا يمرّ من هنا)
  'guides'
]);

export async function onRequestGet(context) {
  const { request, params, next, waitUntil, env } = context;

  try {
    const slug = String(params.slug || '').trim();

    // الملفّات لها امتداد، والمسارات المحجوزة ليست متاجر
    if (!slug || slug.includes('.') || RESERVED.has(slug.toLowerCase())) {
      return tag(await next(), 'reserved');
    }

    const url = new URL(request.url);
    const { data, missing } = await lookupSeo(slug, waitUntil, env);

    // **نسخةٌ واحدة لكل متجر.** `shamstores.com/<slug>` كان يُخدم بنفس محتوى
    // نطاق المتجر الفرعيّ ويُعلن نفسه أصلاً — فرأى جوجل نسختين واختار
    // بنفسه («نسخة طبق الأصل، اختار Google صفحة أساسية غير اختيار
    // المستخدم» في Search Console). الأصل هو ما يحسمه الخادم: النطاق
    // الموثَّق ثمّ الفرعيّ، وهو ما في خريطة الموقع وما يربط إليه السوق.
    //
    // على نطاق الإنتاج وحده: معاينات `*.pages.dev` تبقى قابلةً للاختبار.
    const canonicalOrigin = data ? canonicalOriginOf(data) : null;
    if (canonicalOrigin && url.hostname === APP_DOMAIN && canonicalOrigin !== url.origin) {
      return permanentRedirect(`${canonicalOrigin}/${url.search}`);
    }

    const response = await next();
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return response;
    // الخادم متأكّدٌ أن لا متجر بهذا الاسم: ٤٠٤ لا نسخةٌ من الصفحة الرئيسية
    if (missing) return notFound(response);
    if (!data) return tag(response, 'nodata');

    const pageUrl = canonicalOrigin ? `${canonicalOrigin}/` : `${url.origin}/${slug}`;
    return injectSeo(tag(response, 'hit'), data, pageUrl, url.origin);
  } catch (error) {
    // لا تُسقط الصفحة لأجل وسم: الزائر أهمّ من الزاحف
    console.error('SEO rewrite failed:', error);
    return tag(await next(), `error:${String(error).slice(0, 60)}`);
  }
}
