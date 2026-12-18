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
import { idFromParam, productParam, encodedProductParam } from '../frontend/src/utils/productSlug.js';

const APP_DOMAIN = 'shamstores.com';

const decodeParam = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export const productSeoHandler = (kind) =>
  async function onRequestGet(context) {
    const { request, params, next, waitUntil, env } = context;
    try {
      const slug = String(params.slug || '').trim();
      const param = String(params.productId || params.itemId || '').trim();
      // `كاميرا-فورية-cm…` أو المعرّف وحده (الروابط القديمة) — انظر productSlug.js
      const id = idFromParam(param);
      if (!slug || !id || slug.includes('.')) return tag(await next(), 'reserved');

      const url = new URL(request.url);
      const { data, missing } = await lookupSeo(slug, waitUntil, env, id);

      // الرابط القانونيّ يحمل اسم المنتج. رابطٌ بالمعرّف وحده (المفهرس قبل
      // الأسماء) أو باسمٍ قديم بعد تعديله يُحوَّل إليه تحويلاً دائماً.
      const product = data && data.product;
      const wanted = product ? productParam(product.id, product.name) : null;
      const segment = product ? encodedProductParam(product.id, product.name) : encodeURIComponent(id);
      const renamed = Boolean(wanted) && idFromParam(param) === product.id && decodeParam(param) !== wanted;

      // المنتج له مسارٌ على نطاق المتجر (`/product/:id`) فهناك أصله، والتحويل
      // دائم كما في `[slug].js`. **الوجبة لا:** صفحتها المستقلّة لا توجد إلا
      // هنا على مسار المنصّة (انظر SouqPage.tsx)، فتبقى هذه أصلها.
      const canonicalOrigin = data && kind === 'product' ? canonicalOriginOf(data) : null;
      const canonicalUrl = canonicalOrigin ? `${canonicalOrigin}/product/${segment}` : null;
      if (canonicalUrl && url.hostname === APP_DOMAIN && canonicalOrigin !== url.origin) {
        return permanentRedirect(`${canonicalUrl}${url.search}`);
      }
      if (renamed && !canonicalUrl) {
        return permanentRedirect(`${url.origin}/${encodeURIComponent(slug)}/${kind}/${segment}${url.search}`);
      }

      const response = await next();
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) return response;
      // لا متجر بهذا الاسم أصلاً — المنتج المفقود في متجرٍ موجود يبقى أدناه
      if (missing) return notFound(response);
      if (!data) return tag(response, 'nodata');
      // منتجٌ غير موجود أو موقوف: تبقى وسوم المتجر — أفضل من وسوم المنصّة
      const pageUrl = canonicalUrl || `${url.origin}/${encodeURIComponent(slug)}/${kind}/${segment}`;
      return injectSeo(tag(response, data.product ? `hit-${kind}` : 'hit-store'), data, pageUrl, url.origin);
    } catch (error) {
      console.error('Product SEO rewrite failed:', error);
      return tag(await next(), `error:${String(error).slice(0, 60)}`);
    }
  };
