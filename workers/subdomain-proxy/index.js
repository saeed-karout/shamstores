// workers/subdomain-proxy/index.js
//
// يوجّه نطاقات المنصة إلى الواجهة، ويمرّر الـ API إلى Heroku حتى تصبح الواجهة
// والـ API على أصل واحد من منظور المتصفح — فلا CORS ولا preflight ولا رابط
// مطلق مدفون في حزمة الواجهة.
//
// النشر:  npx wrangler deploy --cwd workers/subdomain-proxy

import { lookupSeo, resolveHost, injectSeo, tag, canonicalOriginOf, listedProductUrl, permanentRedirect, notFound, isPrivatePage, noindexPage } from '../../functions/_seo.js';
import { isPlatformPage, isLlmsPath, withPlatformSeo, serveLlms } from '../../functions/_platformSeo.js';
import { isCacheable, withEdgeCache } from './edge-cache.js';
import { idFromParam, productParam, encodedProductParam } from '../../frontend/src/utils/productSlug.js';

const decodeParam = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const APP_DOMAIN = 'shamstores.com';
const CDN_HOST = `cdn.${APP_DOMAIN}`;
const API_HOST = 'shamstores-5fa37cec9e6e.herokuapp.com';

/** يعيد إرسال نفس الطلب إلى مضيف آخر مع الحفاظ على الطريقة والترويسات والجسم. */
const proxyTo = (request, hostname) => {
  const upstream = new URL(request.url);
  upstream.hostname = hostname;
  upstream.protocol = 'https:';
  upstream.port = '';
  // تمرير الطلب كاملاً — يشمل ترقية WebSocket التي يحتاجها Socket.IO
  return fetch(new Request(upstream.toString(), request));
};

/** نطاقات فرعية للمنصّة نفسها — ليست متاجر */
const PLATFORM_LABELS = new Set(['www', 'api', 'cdn', 'admin', 'app', 'mail', 'static']);

/**
 * صفحات الواجهة التي تستحقّ وسوم المتجر: الجذر، ومنتجٌ، ووجبة، وطاولة.
 * المجموعة الأولى أو الثانية معرّف المنتج/الوجبة إن وُجد.
 */
const STOREFRONT_PATH = /^\/(?:$|product\/([^/]+)\/?$|item\/([^/]+)\/?$|table\/[^/]+\/?$)/;

/**
 * يحقن هوية المتجر في HTML نطاقه الفرعي أو المخصّص.
 *
 * **لماذا هنا لا في وظائف Pages:** الطلب إلى `store.shamstores.com/` يصل
 * Pages بمسار `/` ومضيف المنصّة — فلا تعرف الوظيفة أيّ متجرٍ هو، وتخرج
 * صفحته بعنوان المنصّة وأيقونتها. كان تبويب متجر «ديزني» يحمل اسمه (بعد
 * التحميل) وأيقونة شام ستورز، ومعاينة رابطه في واتساب عنوان المنصّة.
 * الـ Worker وحده يرى المضيف الأصلي.
 *
 * **والفشل مفتوح:** أي خطأ يُعيد الصفحة كما وصلت. صفحةٌ بلا وسوم أفضل من
 * صفحةٍ لا تُخدَم.
 */
/**
 * أيقونة المتجر على نطاقه هو: `/favicon.ico` و`/favicon-48.png` و
 * `/apple-touch-icon.png`.
 *
 * **لماذا على نطاق المتجر:** جوجل يقرأ أيقونة النتيجة من صفحة المتجر
 * الرئيسية ويجلبها بزاحفه، و`/api/` يردّ بترويسة noindex. وحين يفشل
 * يرجع إلى `/favicon.ico` — وكان يردّ صفحة HTML فيضع أيقونة المنصّة.
 */
const FAVICON_PATH = /^\/(?:favicon\.ico|favicon-(48|96|144|192)\.png|apple-touch-icon(?:-precomposed)?\.png)$/;

const storeIdentifier = async (hostname, waitUntil, env) => {
  const identifier = hostname.endsWith(`.${APP_DOMAIN}`)
    ? hostname.slice(0, -(APP_DOMAIN.length + 1))
    : await resolveHost(hostname, waitUntil, env);
  if (!identifier || identifier.includes('.') || PLATFORM_LABELS.has(identifier)) return null;
  return identifier;
};

const serveStoreFavicon = async (request, hostname, match, ctx, env) => {
  const waitUntil = ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : undefined;
  const identifier = await storeIdentifier(hostname, waitUntil, env);
  if (!identifier) return null;
  const size = match[1] || (request.url.includes('apple-touch-icon') ? '180' : '48');
  const { search } = new URL(request.url);
  const upstream = `https://${API_HOST}/api/public/${encodeURIComponent(identifier)}/favicon/${size}.png${search}`;
  // تُخزَّن على الحافّة: توليدها يمرّ بقاعدة البيانات وsharp، ولا يتغيّر
  // إلا برفع شعارٍ جديد — وذاك يغيّر `?v=` فيأتي برابطٍ آخر
  const response = await fetch(upstream, { cf: { cacheEverything: true, cacheTtl: search ? 31536000 : 86400 } });
  return response.ok ? response : null;
};

const withStorefrontSeo = async (request, response, hostname, ctx, env) => {
  try {
    if (request.method !== 'GET') return response;
    const url = new URL(request.url);
    const match = url.pathname.match(STOREFRONT_PATH);
    // ما عدا الواجهة ومنتجاتها على نطاق المتجر: سلّةٌ وحسابٌ ودخول — لا تُفهرس
    if (!match) return noindexPage(response);
    if (!(response.headers.get('content-type') || '').includes('text/html')) return response;

    const waitUntil = ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : undefined;
    const identifier = await storeIdentifier(hostname, waitUntil, env);
    if (!identifier) return response;

    const param = match[1] || match[2] || null;
    // `كاميرا-فورية-cm…` أو المعرّف وحده (الروابط القديمة) — انظر productSlug.js
    const productId = param ? idFromParam(param) : null;
    const isItem = Boolean(match[2]);
    const { data, missing } = await lookupSeo(identifier, waitUntil, env, productId);
    // نطاقٌ فرعيّ لا متجر وراءه (`xyz.shamstores.com`) كان يُخدم بحالة ٢٠٠
    if (missing) return notFound(response);
    if (!data) return tag(response, 'nodata');

    // متجرٌ له نطاقٌ موثَّق: نطاقه الفرعيّ نسخةٌ ثانية منه، فيُحوَّل إليه.
    // على النطاقات الفرعيّة وحدها — نطاقٌ مخصّص لم يُوثَّق بعد لا يُحوَّل عن
    // صاحبه وهو في منتصف ربطه. والوجبة لا مسار لها على النطاق المخصّص.
    const canonicalOrigin = canonicalOriginOf(data);
    const moveHost = Boolean(
      canonicalOrigin &&
      !isItem &&
      canonicalOrigin !== url.origin &&
      hostname.endsWith(`.${APP_DOMAIN}`)
    );

    // **للوجبة عنوانٌ واحد: مسار المنصّة** — هو ما في الخريطة وفي روابط
    // القائمة، ولا صفحة لها هنا أصلاً (الواجهة تعيد الزائر إلى القائمة).
    // كان هذا العنوان يعلن نفسه أصلاً ثانياً ففهرس جوجل النسختين.
    const itemUrl = isItem && data.product ? listedProductUrl(data, data.product, url.href) : null;
    if (itemUrl && hostname.endsWith(`.${APP_DOMAIN}`)) {
      return permanentRedirect(`${itemUrl}${url.search}`);
    }

    // رابط المنتج القانونيّ يحمل اسمه. المعرّف وحده (الروابط المفهرسة قبل
    // الأسماء) أو اسمٌ قديم بعد تعديله يُحوَّلان إليه تحويلاً دائماً.
    const product = data.product;
    let canonicalPath = url.pathname;
    if (product && param && idFromParam(param) === product.id) {
      const wanted = productParam(product.id, product.name);
      if (decodeParam(param) !== wanted) {
        canonicalPath = `/${isItem ? 'item' : 'product'}/${encodedProductParam(product.id, product.name)}`;
      }
    }

    if (moveHost || canonicalPath !== url.pathname) {
      return permanentRedirect(`${moveHost ? canonicalOrigin : url.origin}${canonicalPath}${url.search}`);
    }

    // الوسم المعياريّ من أصل المتجر لا من مضيف الطلب. ورابط الطاولة (ما
    // يطبعه رمز QR) هو قائمة المتجر نفسها — أصله جذر المتجر.
    const origin = canonicalOrigin || url.origin;
    // ووجبةٌ حُذفت تعرض القائمة، فأصلها جذر المتجر كذلك.
    const path = isItem || url.pathname.startsWith('/table/') ? '/' : url.pathname;
    const pageUrl = itemUrl || `${origin}${path}`;
    return injectSeo(tag(response, productId ? 'hit-product' : 'hit'), data, pageUrl, url.origin, {
      storeHost: true,
      // وضع توفير البيانات يطلب نسخةً أصغر من الغلاف — فلا تحميل مسبق للأصل
      preloadCover: !productId && request.headers.get('save-data') !== 'on'
    });
  } catch (error) {
    console.error('Storefront SEO failed:', error);
    return response;
  }
};

/**
 * ردود الـ API تُجلب ولا تُفهرس.
 *
 * كان `/api/` محظوراً في robots.txt، فلا يستطيع جوجل جلب بيانات المتجر وهو
 * يرسم الصفحة: يرى «لا يمكن الوصول إلى المتجر» بدل المنتجات، ويضع نصّ الخطأ
 * في نتيجة البحث. فالمنع هنا بالترويسة: تمنع ظهور JSON في النتائج ولا تمنع
 * الرسم. ردّ ترقية WebSocket (101) لا يُعاد بناؤه.
 */
const noindexApi = (response, pathname) => {
  if (!pathname.startsWith('/api') || response.status === 101) return response;
  const out = new Response(response.body, response);
  out.headers.set('x-robots-tag', 'noindex');
  return out;
};

const route = async (request, env, ctx) => {
  const url = new URL(request.url);
  const { hostname, pathname } = url;

  // نطاق الوسائط مربوط بـ R2 مباشرة — لا يمرّ من هنا إطلاقاً
  if (hostname === CDN_HOST) {
    return fetch(request);
  }

  // 1) الـ API و Socket.IO وفحوص الصحة → Heroku. قبل أي قاعدة أخرى.
  //
  //    /health لا يقلّ أهمية عن /api هنا: بدونه تذهب نقطة المراقبة إلى
  //    الواجهة الثابتة فتُرجع index.html بحالة 200 — فيرى المنبّه أخضر
  //    دائماً حتى لو سقط الخادم بالكامل. مراقبة تكذب أسوأ من غيابها.
  //    و/sitemap.xml كذلك: تُبنى من قاعدة البيانات لأن واجهات التجّار
  //    تتغيّر يومياً. الزواحف تطلبها من جذر النطاق ولا تبحث عنها في
  //    مكان آخر، فلو تُركت للواجهة الثابتة لأعادت index.html بحالة 200
  //    وقرأها الزاحف خريطةً فاسدة.
  if (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/socket.io/') ||
    pathname === '/health' ||
    pathname.startsWith('/health/') ||
    pathname === '/sitemap.xml'
  ) {
    // القراءات العامّة وحدها تُخدَم من الحافّة — القائمة في edge-cache.js
    if (isCacheable(request, url)) {
      const cached = await withEdgeCache(request, url, {
        appDomain: APP_DOMAIN,
        ctx,
        cache: caches.default,
        fetchOrigin: () => proxyTo(request, API_HOST)
      });
      return noindexApi(cached, pathname);
    }
    return noindexApi(await proxyTo(request, API_HOST), pathname);
  }

  // 2) النطاق الرئيسي و www: كل ما تبقّى إلى الأصل كما هو.
  //
  //    لا نعيد كتابة أي مسار هنا — أي طلب فرعي إلى shamstores.com من داخل
  //    Worker يخدم shamstores.com نفسه هو طلب إلى الذات، ومصدر حلقات.
  //
  //    www نسخةٌ ثانية من الموقع كلّه: تحويلٌ دائم إلى الجذر للتصفّح.
  //    الـ API فوقه يبقى يعمل على www كي لا ينقطع زائرٌ فاتحٌ لصفحةٍ قديمة.
  if (hostname === `www.${APP_DOMAIN}` && (request.method === 'GET' || request.method === 'HEAD')) {
    url.hostname = APP_DOMAIN;
    return permanentRedirect(url.toString());
  }
  if (hostname === APP_DOMAIN || hostname === `www.${APP_DOMAIN}`) {
    if (request.method === 'GET' && isLlmsPath(pathname)) {
      const llms = await serveLlms(env);
      if (llms) return llms;
      // الملفّ الثابت موجودٌ باسم llms.txt وحده
      return fetch(`https://${APP_DOMAIN}/llms.txt`);
    }
    // صفحات المنصّة نفسها: نصٌّ مقروء وبياناتٌ منظَّمة لمن لا ينفّذ جافاسكربت
    if (isPlatformPage(pathname)) {
      return withPlatformSeo(request, await fetch(request), env);
    }
    if (isPrivatePage(pathname)) return noindexPage(await fetch(request));
    return fetch(request);
  }

  // 3) نطاق فرعي لتاجر أو نطاق مخصص → نفس المسار من النطاق الرئيسي.
  //    يشمل /assets/ فتُخدم نسخة واحدة مخزّنة مؤقتاً بدل نسخة لكل نطاق.
  //
  //    المسار يُمرَّر كما هو ولا يُسبَق باسم النطاق الفرعي: عنوان المتصفح لا
  //    يتغيّر بإعادة الكتابة، فـ React Router لا يرى البادئة أصلاً. الواجهة
  //    تتعرّف على المتجر من المضيف عبر getCurrentSubdomain() في
  //    components/PublicRouter.tsx. وهذا يصحّ للنطاقات المخصصة أيضاً، حيث
  //    أول جزء من mystore.com ليس معرّف المتجر.
  const favicon = request.method === 'GET' && pathname.match(FAVICON_PATH);
  if (favicon) {
    try {
      const icon = await serveStoreFavicon(request, hostname, favicon, ctx, env);
      if (icon) return icon;
    } catch (error) {
      console.error('Store favicon failed:', error);
    }
  }

  const response = await proxyTo(request, APP_DOMAIN);
  return withStorefrontSeo(request, response, hostname, ctx, env);
};

/**
 * ملفّ بناءٍ غير موجود يردّه Pages بـ`index.html` وحالة 200 — وترويسة الملفّات
 * «خزّنه سنةً ولا تراجعه». فمن زار في ثواني النشر، قبل أن يصل الملفّ الجديد
 * إلى حافّته، خزّن متصفّحه HTML مكان الشيفرة وبقيت صفحته بيضاء إلى النشر التالي.
 *
 * والحافّة نفسها قد تخزّن ذلك الردّ، فيُسأل Pages مرّةً برابطٍ لا نسخة له
 * عندها. وإن لم يكن الملفّ هناك فعلاً: 404 بلا تخزين، والمحاولة التالية تجده.
 */
const isHtml = (response) => (response.headers.get('content-type') || '').includes('text/html');

const repairAsset = async (response, url) => {
  if (!url.pathname.startsWith('/assets/') || !isHtml(response)) return response;
  const retry = await fetch(`https://${APP_DOMAIN}${url.pathname}?retry=${Date.now()}`);
  if (retry.ok && !isHtml(retry)) return retry;
  return new Response('Not found', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }
  });
};

export default {
  async fetch(request, env, ctx) {
    return repairAsset(await route(request, env, ctx), new URL(request.url));
  }
};
