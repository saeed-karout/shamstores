// frontend/src/services/storefrontData.ts
//
// ذاكرة واجهة الزبون: ما جُلب مرّةً يُعرض فوراً، ثم يُحدَّث من خلفه.
//
// **لماذا:** الخادم يردّ في أقلّ من مئة ملّي ثانية لكنه في قارّة أخرى، فكلّ
// نداءٍ يكلّف قرابة ثانية أيّاً كان حجمه. وكان فتح منتجٍ ثلاثة نداءاتٍ
// **متتابعة**، والعودة منه إعادةَ تحميلٍ للمتجر كلّه — لبياناتٍ كانت على
// الشاشة قبل لحظة.
//
// **ولا يُعرض قديمٌ على أنه جديد:** ما تجاوز عمره `freshFor` يُعاد جلبه في
// الخلفية ويُستبدل على الشاشة إن تغيّر. والسعر والمخزون يحسمهما الخادم عند
// الطلب على كل حال.

import { useLayoutEffect, useState } from 'react';
import api from '@/services/api';
import { getCurrentHost, getCurrentSubdomain, isCustomDomain } from '@/utils/subdomain';

interface Entry {
  data: any;
  /** نصّ الحمولة — به نعرف هل تغيّر شيءٌ فعلاً قبل إعادة الرسم */
  raw: string;
  at: number;
}

interface Fetched extends Entry {
  /** نسخة الحافّة قديمة وتُجدَّد الآن — نسأل مرّةً ثانية بعد قليل */
  stale: boolean;
}

const MAX_ENTRIES = 80;
const DEFAULT_FRESH_MS = 15_000;
const STALE_RETRY_MS = 1_800;

const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<Fetched>>();

const remember = (url: string, entry: Entry) => {
  memory.delete(url);
  memory.set(url, entry);
  // الأقدم أوّلاً — تصفّح مئة منتج لا يملأ ذاكرة هاتفٍ ضعيف
  if (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value as string);
};

export const businessUrl = (identifier: string) => `/public/${encodeURIComponent(identifier)}`;

/** المتجر نفسه يُطلب باسمه اللفظي أو بنطاقه الفرعي — مدخلٌ واحد للاثنين */
const rememberAliases = (url: string, entry: Entry) => {
  const { data } = entry;
  if (!data?.id || !data.slug || !/^\/public\/[^/?]+$/.test(url)) return;
  [data.slug, data.subdomain].filter(Boolean).forEach((name: string) => {
    const alias = businessUrl(name);
    if (alias !== url) remember(alias, entry);
  });
};

/**
 * نداءٌ بدأ من `index.html` قبل وصول الحزمة — يُستعمل مرّة.
 *
 * على نطاق التاجر يُعرف المتجر من المضيف، فلا معنى لانتظار تحميل التطبيق
 * كلّه قبل طلب بياناته: يسيران معاً.
 */
const takeEarlyFetch = (url: string): Promise<Fetched> | null => {
  const early = (window as any).__storefrontBoot as { url: string; promise: Promise<Response | null> } | undefined;
  if (!early || early.url !== url) return null;
  delete (window as any).__storefrontBoot;
  return early.promise.then(async (response) => {
    if (!response?.ok) throw new Error('early fetch failed');
    const body = await response.json();
    if (!body?.data) throw new Error('early fetch empty');
    return toFetched(body.data, response.headers.get('x-edge-cache'));
  });
};

const toFetched = (data: any, edge: unknown): Fetched => ({
  data,
  raw: JSON.stringify(data ?? null),
  at: Date.now(),
  stale: edge === 'STALE'
});

const request = (url: string): Promise<Fetched> =>
  api.client.get(url).then((response) => toFetched(response.data?.data, response.headers?.['x-edge-cache']));

const fetchFresh = (url: string): Promise<Fetched> => {
  const pending = inflight.get(url);
  if (pending) return pending;

  const early = takeEarlyFetch(url);
  const promise = (early ? early.catch(() => request(url)) : request(url))
    .then((entry) => {
      remember(url, entry);
      rememberAliases(url, entry);
      return entry;
    })
    .catch((error) => {
      // متجرٌ أُوقف أو منتجٌ حُذف: لا تبقى نسخته القديمة تُعرض
      const status = error?.response?.status;
      if (status === 404 || status === 410) memory.delete(url);
      throw error;
    })
    .finally(() => inflight.delete(url));

  inflight.set(url, promise);
  return promise;
};

/** ما في الذاكرة الآن — بلا شبكة */
export const peek = <T = any>(url: string): T | undefined => memory.get(url)?.data;

interface ReadOptions {
  /** عمرٌ لا يُعاد الجلب قبله */
  freshFor?: number;
  onData: (data: any) => void;
  onError?: (error: any, hadCached: boolean) => void;
}

/**
 * يسلّم المحفوظ **فوراً وبالتزامن** إن وُجد، ثم يجلب الجديد إن لزم ويسلّمه
 * إن اختلف. يُعيد دالّة إلغاء.
 */
export const readThenRefresh = (url: string, { freshFor = DEFAULT_FRESH_MS, onData, onError }: ReadOptions) => {
  let cancelled = false;
  let timer: number | undefined;
  const cached = memory.get(url);
  let shown = cached?.raw;

  if (cached) onData(cached.data);

  const refresh = (retriesLeft: number) => {
    fetchFresh(url)
      .then((entry) => {
        if (cancelled) return;
        if (entry.raw !== shown) {
          shown = entry.raw;
          onData(entry.data);
        }
        if (entry.stale && retriesLeft > 0) {
          timer = window.setTimeout(() => refresh(retriesLeft - 1), STALE_RETRY_MS);
        }
      })
      .catch((error) => {
        if (!cancelled) onError?.(error, shown !== undefined);
      });
  };

  if (!cached || Date.now() - cached.at >= freshFor) refresh(2);

  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
};

/** المحفوظ إن لم يتجاوز عمره، وإلا الشبكة — لما يُقرأ مرّةً ولا يُرسم من الذاكرة */
export const readOnce = async <T = any>(url: string, freshFor: number): Promise<T> => {
  const cached = memory.get(url);
  if (cached && Date.now() - cached.at < freshFor) return cached.data;
  return (await fetchFresh(url)).data;
};

// ==================== المنتج من قائمة المتجر ====================

export const productUrl = (slug: string, productId: string) =>
  `/store/public/${encodeURIComponent(slug)}/product/${encodeURIComponent(productId)}`;

export const relatedUrl = (slug: string, productId: string) =>
  `/store/public/${encodeURIComponent(slug)}/related-products/${encodeURIComponent(productId)}?limit=4`;

/**
 * المنتج كما وصل مع المتجر — الاسم والسعر والصور والخيارات كلّها فيه، فتُرسم
 * الصفحة من أوّل لحظة ويأتي ردّها الخاصّ بعدها.
 */
export const peekProduct = (slug: string, productId: string): any | undefined => {
  const exact = peek(productUrl(slug, productId));
  if (exact) return exact;
  const business = peek(businessUrl(slug));
  const product = business?.products?.find((item: any) => item.id === productId);
  if (!product) return undefined;
  const category = business.categories?.find((item: any) => item.id === product.categoryId) || null;
  return { ...product, category };
};

// ==================== أيّ متجرٍ نحن فيه؟ ====================

const HOST_KEY = 'sf-host-identifier';

const readHostIdentifier = (): string | null => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(HOST_KEY) || 'null');
    return saved?.host === getCurrentHost() ? saved.identifier : null;
  } catch {
    return null;
  }
};

const writeHostIdentifier = (identifier: string | null) => {
  try {
    if (identifier) sessionStorage.setItem(HOST_KEY, JSON.stringify({ host: getCurrentHost(), identifier }));
    else sessionStorage.removeItem(HOST_KEY);
  } catch {
    // تصفّح خاصّ — يُسأل الخادم في كل تحميل كما كان
  }
};

/** نطاقٌ مخصّص لا يحمل اسم المتجر — يُسأل الخادم مرّةً في الجلسة لا مع كل صفحة */
const resolveHostIdentifier = async (): Promise<string | null> => {
  const payload: any = await api.get('/public/resolve-host', { host: getCurrentHost() });
  const identifier = payload?.identifier || payload?.slug || payload?.data?.identifier || null;
  writeHostIdentifier(identifier);
  return identifier;
};

export interface StorefrontBusinessState {
  business: any | null;
  loading: boolean;
  error: any | null;
}

/**
 * بيانات النشاط من المسار أو النطاق الفرعي أو النطاق المخصّص.
 *
 * `useLayoutEffect` لا `useEffect`: المحفوظ يُسلَّم بالتزامن، فيُرسم قبل أن
 * يرى الزبون هيكل الانتظار ولو لإطارٍ واحد.
 */
export const useStorefrontBusiness = (slug?: string): StorefrontBusinessState => {
  const direct = slug || getCurrentSubdomain() || (isCustomDomain() ? readHostIdentifier() : null);
  const [state, setState] = useState<StorefrontBusinessState>(() => {
    const business = direct ? peek(businessUrl(direct)) : undefined;
    return { business: business || null, loading: !business, error: null };
  });

  useLayoutEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;

    const read = (identifier: string) => {
      stop = readThenRefresh(businessUrl(identifier), {
        onData: (business) =>
          setState(
            business?.id
              ? { business, loading: false, error: null }
              : { business: null, loading: false, error: new Error('تعذر تحميل بيانات المتجر') }
          ),
        onError: (error, hadCached) => {
          const status = error?.response?.status;
          if (status === 404) writeHostIdentifier(null);
          // انقطاعٌ عابر والمتجر معروض: يبقى كما هو
          if (hadCached && status !== 404) return;
          setState({ business: null, loading: false, error });
        }
      });
    };

    if (direct) {
      if (!peek(businessUrl(direct))) setState({ business: null, loading: true, error: null });
      read(direct);
    } else if (isCustomDomain()) {
      setState({ business: null, loading: true, error: null });
      resolveHostIdentifier()
        .then((identifier) => {
          if (cancelled) return;
          if (identifier) read(identifier);
          else setState({ business: null, loading: false, error: new Error('لا يوجد معرف للنشاط التجاري') });
        })
        .catch((error) => {
          if (!cancelled) setState({ business: null, loading: false, error });
        });
    } else {
      setState({ business: null, loading: false, error: new Error('لا يوجد معرف للنشاط التجاري') });
    }

    return () => {
      cancelled = true;
      stop?.();
    };
    // `direct` يتبدّل حين يُحفظ معرّف النطاق المخصّص — ولا يلزم الجلب من جديد
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  return state;
};

// ==================== تجهيز الصفحة التالية ====================

let warmed = false;

/** شيفرة صفحتي المنتج والسلّة تُجلب والمتصفّح فارغ — فلا تُنتظر عند النقر */
export const warmStorefrontPages = () => {
  if (warmed) return;
  warmed = true;
  const load = () => {
    import('@/pages/PublicProduct').catch(() => undefined);
    import('@/pages/PublicShoppingPage').catch(() => undefined);
  };
  const idle = (window as any).requestIdleCallback as ((cb: () => void, o?: { timeout: number }) => void) | undefined;
  if (idle) idle(load, { timeout: 4_000 });
  else window.setTimeout(load, 1_500);
};
