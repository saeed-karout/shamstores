// functions/_productSeo.js
//
// حقن وسوم صفحة منتجٍ أو وجبة على حافّة Cloudflare — المنطق المشترك بين
// `/:slug/product/:id` و`/:slug/item/:id`.
//
// **لماذا صفحة المنتج بعينها:** الرابط الذي يشاركه التاجر في واتساب
// وإنستغرام هو رابط المنتج لا المتجر. وبلا حقنٍ كانت معاينته عنوان المنصّة
// العامّ وصورتها — لا اسم القطعة ولا صورتها ولا سعرها. والزاحف كذلك: يرى
// كل صفحات المنتجات نسخةً واحدة من الصفحة الرئيسية.
//
// والفشل مفتوحٌ كما في `[slug].js`: أي خطأ يُعيد الصفحة كما هي.

import { lookupSeo, injectSeo, tag, canonicalOriginOf, permanentRedirect, notFound } from './_seo.js';

const APP_DOMAIN = 'shamstores.com';

export const productSeoHandler = (kind) =>
  async function onRequestGet(context) {
    const { request, params, next, waitUntil, env } = context;
    try {
      const slug = String(params.slug || '').trim();
      const id = String(params.productId || params.itemId || '').trim();
      if (!slug || !id || slug.includes('.')) return tag(await next(), 'reserved');

      const url = new URL(request.url);
      const { data, missing } = await lookupSeo(slug, waitUntil, env, id);

      // المنتج له مسارٌ على نطاق المتجر (`/product/:id`) فهناك أصله، والتحويل
      // دائم كما في `[slug].js`. **الوجبة لا:** صفحتها المستقلّة لا توجد إلا
      // هنا على مسار المنصّة (انظر SouqPage.tsx)، فتبقى هذه أصلها.
      const canonicalOrigin = data && kind === 'product' ? canonicalOriginOf(data) : null;
      const canonicalUrl = canonicalOrigin ? `${canonicalOrigin}/product/${encodeURIComponent(id)}` : null;
      if (canonicalUrl && url.hostname === APP_DOMAIN && canonicalOrigin !== url.origin) {
        return permanentRedirect(`${canonicalUrl}${url.search}`);
      }

      const response = await next();
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) return response;
      // لا متجر بهذا الاسم أصلاً — المنتج المفقود في متجرٍ موجود يبقى أدناه
      if (missing) return notFound(response);
      if (!data) return tag(response, 'nodata');
      // منتجٌ غير موجود أو موقوف: تبقى وسوم المتجر — أفضل من وسوم المنصّة
      const pageUrl = canonicalUrl || `${url.origin}${url.pathname}`;
      return injectSeo(tag(response, data.product ? `hit-${kind}` : 'hit-store'), data, pageUrl, url.origin);
    } catch (error) {
      console.error('Product SEO rewrite failed:', error);
      return tag(await next(), `error:${String(error).slice(0, 60)}`);
    }
  };
