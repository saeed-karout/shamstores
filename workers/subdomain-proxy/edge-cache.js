// workers/subdomain-proxy/edge-cache.js
//
// نسخةٌ قصيرة العمر من بيانات الواجهة العامّة قرب الزبون.
//
// **لماذا:** الخادم يردّ في أقلّ من مئة ملّي ثانية لكنه في أمريكا، فيصل الردّ
// إلى دمشق بعد قرابة ثانية. ونسخةٌ على أقرب حافّة تصل في عُشرها.
//
// **والقِدَم محدود ومُعلَن:** حتى FRESH_MS يُعدّ الردّ حديثاً. وبعدها يُرسَل
// القديم فوراً مع `X-Edge-Cache: STALE` ويُجلب الجديد خلفه — والواجهة ترى
// العلامة فتسأل ثانيةً بعد لحظة وتُحدّث ما على الشاشة. فالتاجر الذي عدّل
// سعراً يراه، والطلب نفسه يُسعَّر على الخادم دائماً.
//
// **وقائمةُ سماحٍ لا قائمة منع:** مسارٌ لم يُذكر هنا لا يُخزَّن أبداً. وأيّ
// طلبٍ يحمل هويّةً (Authorization) يمرّ إلى الخادم كما كان. والكوكي ليست هويّةً
// هنا: الخادم لا يقرؤها أبداً، وإنما يزرعها بكسل التاجر في متصفّح زبونه.

const FRESH_MS = 15_000;
const KEEP_SECONDS = 300;

/** ما هو عامٌّ فعلاً ولا أثر جانبيّاً لقراءته */
const CACHEABLE = [
  // المتجر أو المطعم كاملاً — كلمةٌ واحدة بعد /public، عدا ما يتبع الزائر
  /^\/api\/public\/(?!resolve-host$|brand$|events$|contact-messages$)[^/]+$/,
  /^\/api\/public\/[^/]+\/pwa-status$/,
  /^\/api\/public\/(?:resolve-host|brand)$/,
  /^\/api\/store\/public\/[^/]+$/,
  /^\/api\/store\/public\/[^/]+\/(?:product|related-products)\/[^/]+$/,
  /^\/api\/shipping\/public\/[^/]+$/,
  /^\/api\/advertisements\/public$/,
  /^\/api\/marketing\/public$/,
  /^\/api\/platform-settings\/(?:effects|public)$/
];

/** معاملات الرابط المعروفة لكل مسار — غيرها يعني طلباً لا نعرفه فيمرّ */
const KNOWN_PARAMS = new Set(['host', 'businessType', 'businessId', 'limit']);
const HOST_BOUND = /^\/api\/public\/(?:resolve-host|brand)$/;

export const isCacheable = (request, url) => {
  if (request.method !== 'GET') return false;
  if (request.headers.has('authorization')) return false;
  // الأصل المختلف يحتاج ترويسات CORS بحسبه — لا تُخلط نسخته بغيرها
  if (request.headers.has('origin') || request.headers.has('range')) return false;
  if (!CACHEABLE.some((pattern) => pattern.test(url.pathname))) return false;
  for (const name of url.searchParams.keys()) if (!KNOWN_PARAMS.has(name)) return false;
  // بلا `host` صريح يُجيب الخادم بحسب ترويسة المضيف — وهي ليست في المفتاح
  if (HOST_BOUND.test(url.pathname) && !url.searchParams.get('host')) return false;
  return true;
};

/** مفتاحٌ واحد مهما كان نطاق الزبون: الحمولة نفسها للمتجر على كل نطاقاته */
const cacheKey = (url, appDomain) => {
  const params = new URLSearchParams([...url.searchParams].sort());
  const query = params.toString();
  return new Request(`https://${appDomain}${url.pathname}${query ? `?${query}` : ''}`, { method: 'GET' });
};

const STRIPPED = [
  'content-encoding', 'content-length', 'set-cookie', 'transfer-encoding', 'connection', 'vary', 'etag',
  'ratelimit', 'ratelimit-policy', 'retry-after'
];

/** نسخةٌ نظيفة: بلا كوكي ولا عدّاد معدّلٍ يخصّ زائراً بعينه */
const buildEntry = (body, upstream, now) => {
  const headers = new Headers(upstream.headers);
  STRIPPED.forEach((name) => headers.delete(name));
  [...headers.keys()].filter((name) => name.startsWith('access-control-')).forEach((name) => headers.delete(name));
  const original = upstream.headers.get('cache-control');
  if (original) headers.set('x-edge-origin-cc', original);
  headers.set('cache-control', `public, max-age=${KEEP_SECONDS}`);
  headers.set('x-edge-stored', String(now));
  return new Response(body, { status: 200, headers });
};

const present = (entry, state) => {
  const headers = new Headers(entry.headers);
  // المتصفّح لا يحتفظ بنسخةٍ ثانية فوق نسخة الحافّة — إلا ما أذن به الخادم
  headers.set('cache-control', headers.get('x-edge-origin-cc') || 'no-cache');
  headers.delete('x-edge-origin-cc');
  headers.delete('x-edge-stored');
  headers.delete('age');
  headers.set('x-edge-cache', state);
  return new Response(entry.body, { status: 200, headers });
};

/**
 * @param fetchOrigin ينفّذ الطلب على الخادم ويُعيد ردّه
 */
export const withEdgeCache = async (request, url, { appDomain, ctx, fetchOrigin, cache, now = Date.now }) => {
  const key = cacheKey(url, appDomain);
  const waitUntil = (promise) => ctx?.waitUntil?.(promise.catch((error) => console.error('Edge cache failed:', error)));

  const refresh = async () => {
    const upstream = await fetchOrigin();
    const isJson = (upstream.headers.get('content-type') || '').includes('application/json');
    if (upstream.status === 200 && isJson) {
      const body = await upstream.arrayBuffer();
      const entry = buildEntry(body, upstream, now());
      return { response: present(entry.clone(), 'MISS'), store: cache.put(key, entry) };
    }
    // متجرٌ أُوقف أو منتجٌ حُذف أو صيانة: لا تبقى النسخة القديمة تُخدَم
    const gone = [404, 410, 503].includes(upstream.status);
    return { response: upstream, store: gone ? cache.delete(key) : Promise.resolve() };
  };

  let hit = null;
  try {
    hit = await cache.match(key);
  } catch (error) {
    console.error('Edge cache read failed:', error);
  }

  if (hit) {
    const age = now() - Number(hit.headers.get('x-edge-stored') || 0);
    if (age < FRESH_MS) return present(hit, 'HIT');
    waitUntil(refresh().then(({ store }) => store));
    return present(hit, 'STALE');
  }

  const { response, store } = await refresh();
  waitUntil(Promise.resolve(store));
  return response;
};
