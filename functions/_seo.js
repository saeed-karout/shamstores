// functions/_seo.js
//
// منطقٌ مشترك بين مسار `/:slug` ومسار الجذر على النطاقات المخصّصة.
//
// الملفّ يبدأ بشرطةٍ سفلية فلا يُعامَل مساراً — Pages يستثني ما يبدأ بها من
// التوجيه، ويبقى قابلاً للاستيراد.

/**
 * أصل الواجهة البرمجية — **الخادم مباشرةً لا عبر نطاقنا**.
 *
 * نداءُ `/api/...` من داخل وظيفةٍ على Pages لا يمرّ بقاعدة الوكيل التي
 * تحوّل `/api` إلى Heroku: كلاودفلير لا تُعيد إدخال الطلبات الفرعية في
 * قواعد النطاق نفسه منعاً للحلقات. فيصل الطلب إلى أصول Pages ويلتقطه
 * `_redirects` فيُرجع `index.html` — ويفشل تحليل JSON على أوّل محرف.
 */
import { encodedProductParam } from '../frontend/src/utils/productSlug.js';

export const API_ORIGIN = 'https://shamstores-5fa37cec9e6e.herokuapp.com';

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** يقصّ الوصف إلى ما تعرضه نتيجة البحث — الأطول يُقطع بثلاث نقاط عندهم */
export const clamp = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).trim()}…`;
};

const cachedJson = async (url, waitUntil, timeoutMs = 2500) => {
  const cache = caches.default;
  const key = new Request(url, { method: 'GET' });

  let response = await cache.match(key);
  if (!response) {
    response = await fetch(url, {
      cf: { cacheTtl: 300, cacheEverything: true },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (response.ok && waitUntil) waitUntil(cache.put(key, response.clone()));
  }
  if (!response.ok) return null;
  return response.json();
};

/**
 * بيانات المتجر، ومعها **هل الخادم متأكّدٌ أنه غير موجود**.
 *
 * `missing` لا يكون `true` إلا حين يردّ الخادم ردّاً سليماً يقول
 * `found: false`. فشلُ الشبكة أو مهلةٌ أو خطأ ٥xx يعطي `missing: false`:
 * لا نعرف — فتُخدم الصفحة كما هي. متجرٌ حقيقيّ يُعلَن «غير موجود» لعطلٍ
 * عابر أسوأ بكثير من رابطٍ ميّت يُخدم بحالة ٢٠٠.
 */
export const lookupSeo = async (slug, waitUntil, env, productId) => {
  const base = (env && env.API_ORIGIN) || API_ORIGIN;
  // صفحة منتج: عنوانها وصورتها وسعرها من المنتج نفسه لا من المتجر
  const query = productId ? `?product=${encodeURIComponent(productId)}` : '';
  const body = await cachedJson(
    `${base}/api/public/${encodeURIComponent(slug)}/seo${query}`,
    waitUntil
  );
  if (body?.data?.found) return { data: body.data, missing: false };
  return { data: null, missing: body?.success === true && body?.data?.found === false };
};

export const fetchSeo = async (slug, waitUntil, env, productId) =>
  (await lookupSeo(slug, waitUntil, env, productId)).data;

/**
 * صفحة «غير موجود» بحالة ٤٠٤ حقيقية.
 *
 * كان كل رابطٍ ميّت (`/لا-يوجد`) يُرجع ٢٠٠ مع `index, follow` وعنوان
 * المنصّة — «soft 404» في Search Console، وكلّ واحدٍ منها نسخةٌ مكرّرة من
 * الصفحة الرئيسية. الجسم نفسه `index.html`: التطبيق يعرض للزائر صفحته،
 * والزاحف يأخذ الحالة و`noindex`.
 */
export const notFound = (response) => {
  const out = new Response(response.body, {
    status: 404,
    statusText: 'Not Found',
    headers: response.headers
  });
  out.headers.set('x-sham-seo', 'not-found');
  out.headers.set('cache-control', 'no-store');
  out.headers.delete('etag');
  out.headers.delete('last-modified');
  return new HTMLRewriter()
    .on('title', { element: (e) => e.setInnerContent('الصفحة غير موجودة — شام ستورز') })
    .on('meta[name="robots"]', { element: (e) => e.setAttribute('content', 'noindex, follow') })
    .transform(out);
};

/**
 * أصل المتجر القانونيّ كما يحسمه الخادم في `seo.canonical`: نطاقه الموثَّق،
 * وإلا نطاقه الفرعيّ. مصدرٌ واحد للحافّة والواجهة (StorefrontSeo.tsx) وخريطة
 * الموقع، كي لا تقول كلّ نسخةٍ من الصفحة «أنا الأصل».
 *
 * `null` حين لا يرسله الخادم أو لا يصلح رابطاً — فيبقى السلوك القديم.
 */
export const canonicalOriginOf = (data) => {
  try {
    const url = new URL(data?.seo?.canonical);
    if (url.protocol !== 'https:' || !/^[a-z0-9.-]+$/i.test(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
};

/**
 * تحويلٌ دائم إلى الرابط القانونيّ. الاستعلام يُحفظ (`?ref=souq` و`?add=`
 * يحملان مصدر الزيارة والإضافة إلى السلّة).
 */
export const permanentRedirect = (location) =>
  new Response(null, {
    status: 301,
    headers: { location, 'cache-control': 'public, max-age=3600', 'x-sham-seo': 'redirect' }
  });

/**
 * صفحاتٌ تعمل للزائر ولا مكان لها في نتائج البحث: حسابٌ وسلّةٌ ومفضّلة
 * واستعادة كلمة مرور. لا وسوم خاصّة لها، فكانت تصل الزاحف بعنوان الصفحة
 * الرئيسية و`index, follow` — نسخاً منها يزحفها ثم يرفض فهرستها.
 *
 * `/login` و`/register` خارجها عمداً: التاجر يبحث عنهما بالاسم.
 */
const PRIVATE_PAGE =
  /^\/(?:forgot-password|profile|maintenance|cart|favorites|user\/(?:login|register)|delivery\/login|[^/]+\/(?:cart|favorites))\/?$/;
export const isPrivatePage = (pathname) => PRIVATE_PAGE.test(pathname);

/** بالترويسة لا بالوسم: الأشدّ من الاثنين هو ما يأخذ به جوجل. وغير HTML يبقى كما هو */
export const noindexPage = (response) => {
  if (!(response.headers.get('content-type') || '').includes('text/html')) return response;
  const out = new Response(response.body, response);
  out.headers.set('x-robots-tag', 'noindex, follow');
  return out;
};

/** صورة بمسارٍ مطلق — الرابط النسبيّ لا يُحلّ حين تُشارَك الصفحة خارج الموقع */
const absolute = (url, origin) => {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const path = String(url).replace(/^\/+/, '');
  const base = /^uploads\//i.test(path) ? API_ORIGIN : origin;
  return `${base}/${path}`;
};

/** بيانات المنتج المنظَّمة — السعر والتوفّر والتقييم الحقيقيّ إن وُجد */
export const buildProductJsonLd = (data, pageUrl) => {
  const product = data.product;
  const currency = data.currency === 'USD' ? 'USD' : 'SYP';
  const origin = new URL(pageUrl).origin;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    url: pageUrl,
    ...(product.description ? { description: clamp(product.description, 300) } : {}),
    ...(product.image ? { image: absolute(product.image, origin) } : {}),
    ...(product.sku ? { sku: product.sku } : {}),
    brand: { '@type': 'Brand', name: data.name },
    ...(product.price > 0
      ? {
          offers: {
            '@type': 'Offer',
            url: pageUrl,
            price: product.price,
            priceCurrency: currency,
            availability: product.inStock === false ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock'
          }
        }
      : {}),
    ...(product.ratingAvg && product.ratingCount
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(Number(product.ratingAvg).toFixed(1)),
            reviewCount: product.ratingCount
          }
        }
      : {})
  };
};

/** يحوّل مضيفاً مخصّصاً إلى معرّف نشاط — يستعمل منفذ المنصّة نفسه */
export const resolveHost = async (host, waitUntil, env) => {
  const base = (env && env.API_ORIGIN) || API_ORIGIN;
  const body = await cachedJson(
    `${base}/api/public/resolve-host?host=${encodeURIComponent(host)}`,
    waitUntil
  );
  return body?.data?.slug || null;
};

/**
 * اسم الموقع الذي يعرضه جوجل فوق الرابط.
 *
 * بلا `WebSite` كان يعرض «shamstores.com» فوق نتيجة كل متجر. وجوجل يقرؤه من
 * **جذر المضيف وحده**: لذلك لا يُكتب في `shamstores.com/<slug>` — ذاك نطاق
 * المنصّة، واسمُ متجرٍ فيه يزاحم اسمها.
 *
 * والمضيف اسمٌ بديل: يختاره جوجل إن لم يثق بالاسم الأوّل، فيبقى باسم المتجر
 * لا باسم المنصّة.
 */
export const buildWebSiteJsonLd = (data, pageUrl) => {
  const url = new URL(pageUrl);
  if (url.pathname !== '/' || !data.name) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: data.name,
    alternateName: url.hostname,
    url: `${url.origin}/`
  };
};

/**
 * بيانات منظَّمة بصيغة schema.org.
 *
 * **هذه ما يجعل جوجل يعرض السعر والصورة في النتيجة** لا مجرّد رابط. وهي
 * الطريقة المشروعة لإخبار المحرّك بما في الصفحة — بديلاً عن حشو أسماء
 * المنتجات في نصٍّ مخفيّ، وهو ما يُعاقَب عليه.
 */
/**
 * مسار التنقّل لصفحة منتج: المتجر ثم المنتج. يظهر في نتيجة البحث «اسم
 * المتجر › المنتج» بدل الرابط الخام. جذر المتجر من رابطه القانونيّ (نطاقه
 * الفرعيّ أو الخاصّ) لا من رابط الصفحة: صفحة الوجبة على نطاق المنصّة.
 */
export const buildProductBreadcrumb = (data, pageUrl) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: data.name, item: `${canonicalOriginOf(data) || new URL(pageUrl).origin}/` },
    { '@type': 'ListItem', position: 2, name: data.product.name, item: pageUrl }
  ]
});

/**
 * رابط منتجٍ من قائمة المتجر — ليجد الزاحف طريقه من صفحة المتجر إلى كل
 * منتج دون انتظار الجافاسكربت. المنتج على نطاق المتجر، والصنف على مسار
 * المنصّة وحده (انظر _productSeo.js). خادمٌ قديم لا يُرسل `id` أو `slug`
 * فلا رابط، والقائمة تبقى نصّاً كما كانت.
 */
export const listedProductUrl = (data, product, pageUrl) => {
  if (!product || !product.id) return null;
  const segment = encodedProductParam(product.id, product.name);
  if (data.type === 'restaurant') {
    return data.slug ? `https://shamstores.com/${encodeURIComponent(data.slug)}/item/${segment}` : null;
  }
  return `${canonicalOriginOf(data) || new URL(pageUrl).origin}/product/${segment}`;
};

export const buildJsonLd = (data, pageUrl) => {
  const seo = data.seo || {};
  const currency = data.currency === 'USD' ? 'USD' : 'SYP';

  // **المكان يجعل المتجر نشاطاً محلّياً.** بعنوانٍ أو مدينة يصير `Store`
  // (من LocalBusiness) فيدخل في نتائج «… في دمشق»؛ وبلا مكانٍ يبقى
  // `OnlineStore` — لا نخترع عنواناً لم يكتبه التاجر.
  const hasPlace = !!(data.address || data.city);
  const business = {
    '@context': 'https://schema.org',
    '@type': data.type === 'restaurant' ? 'Restaurant' : hasPlace ? 'Store' : 'OnlineStore',
    name: data.name,
    url: pageUrl,
    ...(seo.description || data.description
      ? { description: clamp(seo.description || data.description, 300) }
      : {}),
    ...(seo.image || data.cover || data.logo
      ? { image: absolute(seo.image || data.cover || data.logo, new URL(pageUrl).origin) }
      : {}),
    ...(data.logo ? { logo: absolute(data.logo, new URL(pageUrl).origin) } : {}),
    ...(data.phone ? { telephone: data.phone } : {}),
    ...(hasPlace
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(data.address ? { streetAddress: clamp(data.address, 200) } : {}),
            ...(data.city ? { addressLocality: data.city } : {}),
            addressCountry: 'SY'
          }
        }
      : {}),
    ...(data.geo && Number.isFinite(data.geo.latitude) && Number.isFinite(data.geo.longitude)
      ? { geo: { '@type': 'GeoCoordinates', latitude: data.geo.latitude, longitude: data.geo.longitude } }
      : {}),
    currenciesAccepted: currency
  };

  const items = (data.products || []).filter((p) => p?.name);
  const website = buildWebSiteJsonLd(data, pageUrl);
  const entities = website ? [website, business] : [business];
  if (items.length === 0) return entities;

  return [
    ...entities,
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: data.name,
      numberOfItems: items.length,
      itemListElement: items.map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Product',
          name: product.name,
          ...(listedProductUrl(data, product, pageUrl) ? { url: listedProductUrl(data, product, pageUrl) } : {}),
          ...(product.image ? { image: absolute(product.image, new URL(pageUrl).origin) } : {}),
          offers: {
            '@type': 'Offer',
            price: product.price,
            priceCurrency: currency,
            availability: 'https://schema.org/InStock'
          }
        }
      }))
    }
  ];
};

/**
 * نصٌّ مقروء داخل `#root` — لمن لا ينفّذ الجافاسكربت.
 *
 * `createRoot().render()` يستبدل محتوى الحاوية عند أوّل رسم، فيعيش النصّ
 * للزاحف ويختفي للزائر بلا سطرٍ إضافيّ منّا.
 */
export const buildFallbackHtml = (data, pageUrl) => {
  const theme = data.theme || {};
  const bg = theme.background || '#082E24';
  const fg = theme.text || '#E8F5E9';
  const muted = theme.muted || '#9DC4AC';
  const accent = theme.accent || '#C8E235';
  const currency = data.currency === 'USD' ? '$' : 'ل.س';

  const items = (data.products || []).filter((p) => p?.name);
  const list = items
    .map((product) => {
      const price = Number(product.price) || 0;
      const href = listedProductUrl(data, product, pageUrl);
      return (
        `<li style="padding:10px 0;border-bottom:1px solid ${accent}22">` +
        (href
          ? `<a href="${escapeHtml(href)}" style="color:${fg}">${escapeHtml(product.name)}</a>`
          : `<span style="color:${fg}">${escapeHtml(product.name)}</span>`) +
        (price > 0
          ? ` <span style="color:${accent}">${price.toLocaleString('en-US')} ${currency}</span>`
          : '') +
        `</li>`
      );
    })
    .join('');

  return (
    `<div style="background:${bg};color:${fg};min-height:100vh;padding:28px 18px;` +
    `font-family:system-ui,-apple-system,'Segoe UI',sans-serif">` +
    `<div style="max-width:640px;margin:0 auto">` +
    `<h1 style="font-size:22px;margin:0 0 10px">${escapeHtml(data.name)}</h1>` +
    ((data.seo && data.seo.description) || data.description
      ? `<p style="color:${muted};line-height:1.9;margin:0 0 18px">${escapeHtml(clamp((data.seo && data.seo.description) || data.description, 300))}</p>`
      : '') +
    (items.length
      ? `<h2 style="font-size:16px;margin:22px 0 8px">${data.type === 'restaurant' ? 'من القائمة' : 'من المنتجات'}</h2>` +
        `<ul style="list-style:none;padding:0;margin:0">${list}</ul>`
      : '') +
    `<p style="color:${muted};margin:22px 0 0;font-size:13px">` +
    `<a href="${escapeHtml(pageUrl)}" style="color:${accent}">${escapeHtml(data.name)}</a>` +
    ` — جارٍ تحميل المتجر…</p>` +
    `</div></div>`
  );
};

class SetContent {
  constructor(value) {
    this.value = value;
  }
  element(element) {
    element.setAttribute('content', this.value);
  }
}

class SetText {
  constructor(value) {
    this.value = value;
  }
  element(element) {
    element.setInnerContent(this.value);
  }
}

/**
 * يحقن هوية المتجر في صفحةٍ جاهزة.
 *
 * `pageUrl` يُمرَّر ولا يُشتقّ: على النطاق المخصّص هو جذر ذلك النطاق، وعلى
 * نطاق المنصّة هو `/<slug>`. وخلطهما هو بالضبط ما جعل `canonical` يشير إلى
 * صفحتنا الرئيسية من متجرٍ على نطاقه الخاصّ — أي أن جوجل يُسقط نطاق
 * التاجر من الفهرس ويَنسب صفحته إلينا.
 */
export const injectSeo = (response, data, pageUrl, originForFallbackIcon, options = {}) => {
  // ما ضبطه التاجر من «الإعدادات ← محرّكات البحث»، يحسمه الخادم في `seo`.
  // الحقول القديمة (`name`، `description`) احتياطٌ لخادمٍ لم يُحدَّث بعد.
  const seo = data.seo || {};
  const product = data.product || null;

  const businessTitle =
    seo.title ||
    `${data.name} — ${data.type === 'restaurant' ? 'قائمة الطعام والطلب أونلاين' : 'تسوّق أونلاين'}`;
  const productTitle = product?.seoTitle || `${product?.name || ''} | ${data.name}`;
  const title = product ? productTitle : businessTitle;

  const businessDescription =
    seo.description ||
    (data.description
      ? clamp(data.description, 155)
      : clamp(
          `اطلب من ${data.name} أونلاين${
            data.products?.length ? `: ${data.products.slice(0, 4).map((p) => p.name).join('، ')}` : ''
          }`,
          155
        ));
  const description = product
    ? clamp(product.description || `${product.name} من ${data.name} — اطلبه أونلاين.`, 160)
    : clamp(businessDescription, 160);

  const image =
    absolute(product?.image, originForFallbackIcon) ||
    absolute(seo.image, originForFallbackIcon) ||
    absolute(data.cover, originForFallbackIcon) ||
    absolute(data.logo, originForFallbackIcon) ||
    `${originForFallbackIcon}/icons/icon-512.png`;

  // أيقونة التبويب: ما اختاره التاجر، وإلا شعاره — لا شعار المنصّة.
  //
  // **على نطاق المتجر نفسه** (`options.storeHost`) تُخدم من `/favicon-96.png`
  // هناك: مربّعة دائماً وبحجمٍ من مضاعفات ٤٨ كما يشترط جوجل، ومن النطاق
  // نفسه الذي يزحفه. رابط الـCDN المباشر كان شعاراً مستطيلاً أحياناً، فيتجاهله
  // جوجل ويعرض أيقونة المنصّة. والإصدار يتبع الشعار فيتغيّر الرابط برفع آخر.
  const storeIcons = Boolean(options.storeHost && seo.faviconVersion);
  const iconQuery = storeIcons ? `?v=${encodeURIComponent(seo.faviconVersion)}` : '';
  const favicon = storeIcons
    ? `/favicon-96.png${iconQuery}`
    : absolute(seo.favicon || data.logo, originForFallbackIcon);
  const robots = seo.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1';
  const keywords = Array.isArray(seo.keywords) && seo.keywords.length ? seo.keywords.join('، ') : null;

  // لا ترميز HTML داخل وسم script — يُفسد JSON. والخطر الوحيد وسمُ إغلاقٍ
  // داخل اسم منتج، وترميز «أصغر من» بيونيكود يمنعه
  const ld = product
    ? [buildProductJsonLd(data, pageUrl), buildProductBreadcrumb(data, pageUrl)]
    : buildJsonLd(data, pageUrl);
  const jsonLd = JSON.stringify(ld).replace(/</g, '\\u003c');

  // صورة الغلاف هي أكبر ما في أعلى واجهة المتجر (أكبر رسمٍ في الصفحة عند
  // Lighthouse). التطبيق لا يطلبها إلا بعد تحميل الحزمة وجلب المتجر — والحافّة
  // تعرف رابطها من الآن. **الرابط كما سيطلبه المتصفّح حرفياً:** getImageUrl
  // يعيد الرابط المطلق كما هو، ويغيّر روابط r2.dev وimagedelivery — وتلك لا
  // تُحمَّل مسبقاً، فتحميلٌ مسبقٌ لرابطٍ آخر صورةٌ مرّتين.
  const coverPreload =
    options.preloadCover &&
    !product &&
    typeof data.cover === 'string' &&
    /^https:\/\//.test(data.cover) &&
    !/\.r2\.dev|imagedelivery\.net/.test(data.cover)
      ? data.cover
      : null;

  let rewriter = new HTMLRewriter()
    .on('title', new SetText(title))
    .on('meta[name="description"]', new SetContent(description))
    .on('meta[name="robots"]', new SetContent(robots))
    .on('meta[property="og:title"]', new SetContent(title))
    .on('meta[property="og:description"]', new SetContent(description))
    .on('meta[property="og:image"]', new SetContent(image))
    .on('meta[property="og:site_name"]', new SetContent(data.name))
    .on('meta[property="og:type"]', new SetContent(product ? 'product' : 'website'))
    .on('meta[name="apple-mobile-web-app-title"]', new SetContent(data.name))
    .on('meta[name="twitter:title"]', new SetContent(title))
    .on('meta[name="twitter:description"]', new SetContent(description))
    .on('meta[name="twitter:image"]', new SetContent(image))
    .on('script[type="application/ld+json"]', {
      element(element) {
        // index.html describes Sham Stores; storefronts must expose only their own entity.
        element.remove();
      }
    });

  // كلمات المنصّة المفتاحية لا تخصّ متجراً — تُستبدل بكلماته أو تُحذف
  rewriter = rewriter.on('meta[name="keywords"]', {
    element(element) {
      if (keywords) element.setAttribute('content', keywords);
      else element.remove();
    }
  });

  if (favicon) {
    // محدّدان منفصلان: HTMLRewriter لا يقبل قائمةً مفصولة بفاصلة
    const setIcon = {
      element(element) {
        element.setAttribute('href', favicon);
        // نوع `image/svg+xml` لشعار المنصّة — وشعار التاجر صورةٌ نقطية
        element.removeAttribute('type');
        if (storeIcons) {
          element.setAttribute('type', 'image/png');
          element.setAttribute('sizes', '96x96');
        }
      }
    };
    rewriter = rewriter.on('link[rel="icon"]', setIcon).on('link[rel="shortcut icon"]', setIcon);
  }

  // أيقونة آبل كانت تبقى أيقونة المنصّة في كل متجر — وجوجل يقرؤها أيضاً
  // ضمن مرشّحي أيقونة النتيجة، فيختارها أحياناً بدل شعار المتجر
  if (storeIcons) {
    rewriter = rewriter.on('link[rel="apple-touch-icon"]', {
      element(element) {
        element.setAttribute('href', `/apple-touch-icon.png${iconQuery}`);
      }
    });
  }

  return rewriter
    .on('head', {
      element(element) {
        // **تُضاف ولا تُستبدَل.** الوسمان الثابتان أُزيلا من `index.html`
        // لأنهما كانا يشيران إلى الصفحة الرئيسية في كل صفحة. ولو بقي
        // الحقن استبدالاً لما وجد ما يستبدله — فتخرج صفحة المتجر بلا
        // وسمٍ معياريّ إطلاقاً.
        const safeUrl = escapeHtml(pageUrl);
        element.append(
          (coverPreload ? `<link rel="preload" as="image" href="${escapeHtml(coverPreload)}" fetchpriority="high">` : '') +
          `<link rel="canonical" href="${safeUrl}">` +
            `<meta property="og:url" content="${safeUrl}">` +
            `<meta name="twitter:url" content="${safeUrl}">` +
            (product && product.price > 0
              ? `<meta property="product:price:amount" content="${escapeHtml(product.price)}">` +
                `<meta property="product:price:currency" content="${data.currency === 'USD' ? 'USD' : 'SYP'}">`
              : '') +
            `<script type="application/ld+json">${jsonLd}</script>`,
          { html: true }
        );
      }
    })
    .on('#root', {
      element(element) {
        // صفحة المنتج: نصٌّ عن المنتج لا قائمة المتجر
        element.setInnerContent(
          product ? buildProductFallbackHtml(data, pageUrl) : buildFallbackHtml(data, pageUrl),
          { html: true }
        );
      }
    })
    .transform(response);
};

/** نصٌّ مقروء عن منتجٍ واحد — لمن لا ينفّذ الجافاسكربت */
const buildProductFallbackHtml = (data, pageUrl) => {
  const theme = data.theme || {};
  const bg = theme.background || '#082E24';
  const fg = theme.text || '#E8F5E9';
  const muted = theme.muted || '#9DC4AC';
  const accent = theme.accent || '#C8E235';
  const product = data.product;
  const currency = data.currency === 'USD' ? '$' : 'ل.س';
  const price = Number(product.price) || 0;
  // صفحة المنتج كانت نهاية طريق للزاحف: لا رابط إلى المتجر ولا إلى بقيّة
  // منتجاته، فلا يصلها ولا يخرج منها إلا بالخريطة
  const storeUrl = canonicalOriginOf(data);
  const others = (data.products || [])
    .filter((p) => p?.name && p.id !== product.id)
    .slice(0, 8)
    .map((p) => ({ name: p.name, href: listedProductUrl(data, p, pageUrl) }))
    .filter((p) => p.href)
    .map(
      (p) =>
        `<li style="padding:8px 0"><a href="${escapeHtml(p.href)}" style="color:${fg}">${escapeHtml(p.name)}</a></li>`
    )
    .join('');
  return (
    `<div style="background:${bg};color:${fg};min-height:100vh;padding:28px 18px;` +
    `font-family:system-ui,-apple-system,'Segoe UI',sans-serif">` +
    `<div style="max-width:640px;margin:0 auto">` +
    `<p style="color:${muted};margin:0 0 6px;font-size:13px">` +
    (storeUrl
      ? `<a href="${escapeHtml(storeUrl)}/" style="color:${muted}">${escapeHtml(data.name)}</a>`
      : escapeHtml(data.name)) +
    `</p>` +
    `<h1 style="font-size:22px;margin:0 0 10px">${escapeHtml(product.name)}</h1>` +
    (price > 0
      ? `<p style="color:${accent};font-size:18px;font-weight:700;margin:0 0 12px">${price.toLocaleString('en-US')} ${currency}</p>`
      : '') +
    (product.description
      ? `<p style="color:${muted};line-height:1.9;margin:0 0 18px">${escapeHtml(clamp(product.description, 400))}</p>`
      : '') +
    (others
      ? `<h2 style="font-size:16px;margin:22px 0 8px">من ${escapeHtml(data.name)} أيضاً</h2>` +
        `<ul style="list-style:none;padding:0;margin:0">${others}</ul>`
      : '') +
    `<p style="color:${muted};margin:22px 0 0;font-size:13px">` +
    `<a href="${escapeHtml(pageUrl)}" style="color:${accent}">${escapeHtml(product.name)}</a> — جارٍ التحميل…</p>` +
    `</div></div>`
  );
};

/** ترويسة تشخيصية — تميّز «لم تُستدعَ» عن «استُدعيت وتخطّت» */
export const tag = (response, state) => {
  const out = new Response(response.body, response);
  out.headers.set('x-sham-seo', state);
  return out;
};
