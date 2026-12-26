// frontend/src/utils/imageHelpers.ts

import { isSaveDataActive } from './saveData';

export interface ImageOptions {
  width?: number;
  height?: number;
  quality?: number;
  format?: 'webp' | 'avif' | 'jpeg' | 'png';
  fit?: 'scale-down' | 'contain' | 'cover' | 'crop' | 'pad';
}

// ✅ استخدم المتغير البيئي بدلاً من الرابط الثابت
const R2_PUBLIC_URL = import.meta.env.VITE_R2_PUBLIC_URL || 'https://pub-0f129677a5514faaad5ee813ca483811.r2.dev';
const CLOUDFLARE_DELIVERY_URL = 'https://imagedelivery.net/AS_DZ3xmdS7tL6SgO2AGxA';
const DEFAULT_VARIANT = 'public';

const R2_DEV_MARKER = '.r2.dev/';

/**
 * أي رابط r2.dev قديم (أو من حاوية سابقة) يُحوَّل إلى الرابط العام الحالي.
 * المفتاح داخل الحاوية لا يتغيّر، فالتحويل آمن ويجعل الانتقال إلى نطاق مخصص
 * بلا أي تعديل على الروابط المخزّنة في قاعدة البيانات.
 */
const normalizeR2Url = (url: string): string => {
  const markerIndex = url.indexOf(R2_DEV_MARKER);
  if (markerIndex === -1) return url;
  return `${R2_PUBLIC_URL}/${url.slice(markerIndex + R2_DEV_MARKER.length)}`;
};

// ==================== نسخ الصور ====================
//
// الخادم يرفع ثلاث نسخ بنفس المسار ولاحقات مختلفة (راجع
// backend/services/imageVariants.service.ts). المخزَّن في قاعدة البيانات
// هو المتوسطة، وهذه الدالة تشتقّ الصغيرة أو الكبيرة من اسمها.
//
// الاشتقاق مشروط بمطابقة النمط: الروابط القديمة — وهي أكثر ما في القاعدة —
// لا تحمل اللاحقة فتُعاد كما هي. بلا هذا الشرط كنا سنطلب نسخة لا وجود لها
// فتظهر بطاقات بلا صور.

export type ImageSize = 'sm' | 'md' | 'orig';

const VARIANT_RE = /__v_(sm|md|orig)\.webp$/;

/** هل هذا الرابط من الصور المولَّدة بنسخ؟ */
export const hasVariants = (url?: string | null): boolean => !!url && VARIANT_RE.test(url);

/**
 * يبدّل مقاس الصورة إن كانت مولَّدة، وإلا يُعيد الرابط كما هو.
 *
 * تُستعمل مع getImageUrl: `getImageUrl(sizedImage(src, 'sm'))`.
 */
export const sizedImage = (url?: string | null, size: ImageSize = 'md'): string => {
  if (!url) return '';
  // صور Unsplash (حسابات العرض ومتاجر نسخت روابطها) تُطلب بالعرض الذي تُعرض
  // به: رابطٌ بعرض 2000 في بطاقةٍ عرضها 200 كان أثقل ما في صفحة المتجر
  if (url.startsWith(UNSPLASH) && size !== 'orig') return unsplashAt(url, size === 'sm' ? 400 : 900);
  if (!VARIANT_RE.test(url)) return url;
  return url.replace(VARIANT_RE, `__v_${size}.webp`);
};

const UNSPLASH = 'https://images.unsplash.com/';

/** صورة Unsplash بعرضٍ محدّد وجودةٍ للشاشة وصيغةٍ يختارها المتصفّح */
const unsplashAt = (url: string, width: number): string => {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('w', String(width));
    parsed.searchParams.set('q', '70');
    parsed.searchParams.set('auto', 'format');
    return parsed.toString();
  } catch {
    return url;
  }
};

/**
 * `srcset` لصورة بطاقة: نسختا الخادم (400 و900) أو عروض Unsplash.
 * الهاتف بشاشةٍ كثيفة يأخذ الأوضح، والحاسوب بشبكةٍ صغيرة يأخذ الأخفّ.
 * `undefined` لرابطٍ لا نعرف له مقاسات — فيبقى `src` وحده.
 */
export const cardSrcSet = (url?: string | null): string | undefined => {
  if (!url || isSaveDataActive()) return undefined;
  if (VARIANT_RE.test(url)) {
    return `${getImageUrl(sizedImage(url, 'sm'))} 400w, ${getImageUrl(sizedImage(url, 'md'))} 900w`;
  }
  if (url.startsWith(UNSPLASH)) {
    return [320, 480, 800].map((w) => `${unsplashAt(url, w)} ${w}w`).join(', ');
  }
  return undefined;
};

/**
 * أصغر نسخةٍ مقبولة لوضع توفير البيانات.
 *
 * صورنا المولَّدة لها نسخةٌ صغيرة جاهزة. وصور Unsplash (حسابات العرض
 * ومتاجر نسخت روابطها) تقبل العرض والجودة في الرابط نفسه — فنطلبها بعرض
 * 400 وجودة أقلّ بدل ما كُتب في الرابط. وغير ذلك يبقى كما هو: رابطٌ لا
 * نعرف كيف نصغّره لا نخمّن له مقاساً فيُكسر.
 */
const saveDataVariant = (url: string): string => {
  if (VARIANT_RE.test(url)) return sizedImage(url, 'sm');
  if (url.startsWith('https://images.unsplash.com/')) {
    try {
      const parsed = new URL(url);
      const width = Number(parsed.searchParams.get('w')) || Infinity;
      parsed.searchParams.set('w', String(Math.min(width, 400)));
      parsed.searchParams.set('q', '55');
      return parsed.toString();
    } catch {
      return url;
    }
  }
  return url;
};

/**
 * الحصول على رابط صورة محسن (للاستخدام في upload.service)
 */
export const getOptimizedImageUrl = (url: string, options?: ImageOptions): string => {
  return getImageUrl(url, options);
};

/**
 * الحصول على رابط الصورة (يدعم R2 والروابط المحلية)
 */
export const getImageUrl = (url: string, options?: ImageOptions): string => {
  // التحقق من وجود URL
  if (!url) return '';

  // وضع توفير البيانات: النسخة الصغيرة (400 بكسل) لكل صورةٍ تقبل التصغير —
  // هنا لا في كل مكوّن، فلا يفلت بانرٌ أو غلافٌ نسي أحدٌ تصغيره
  if (isSaveDataActive()) url = saveDataVariant(url);

  console.log('🖼️ getImageUrl input:', url);
  
  // ✅ رابط من R2 — يُوحَّد على الرابط العام المضبوط حالياً
  if (url.includes('.r2.dev')) {
    return normalizeR2Url(url);
  }
  
  // ✅ إذا كان الرابط من Cloudflare Images
  if (url.includes('imagedelivery.net')) {
    return getOptimizedCloudflareUrl(url, options);
  }
  
  // ✅ إذا كان الرابط مطلقاً (http/https)
  if (url.startsWith('http://') || url.startsWith('https://')) {
    console.log('✅ Absolute URL detected:', url);
    return url;
  }
  
  // ✅ الروابط المحلية (خلال التطوير) - صورة جديدة لم تُرفع بعد
  if (url.startsWith('/uploads/')) {
    const configuredApi = import.meta.env.VITE_API_URL as string | undefined;
    const baseUrl = configuredApi
      ? configuredApi.replace(/\/api\/?$/, '')
      : typeof window !== 'undefined' && window.location.hostname !== 'localhost'
      ? window.location.origin
      : 'http://localhost:5000';
    const fullUrl = `${baseUrl}${url}`;
    console.log('🔄 Local URL converted:', fullUrl);
    return fullUrl;
  }
  
  // Uploads may be saved as an R2 object key rather than a full URL.
  // Recognize every supported storage root (not only restaurant images).
  if (
    !url.startsWith('http') &&
    /^\/?(restaurants|stores|menu-items|products|drivers|categories|users|advertisements|orders|misc)\//.test(url)
  ) {
    const fullUrl = `${R2_PUBLIC_URL}/${url.replace(/^\/+/, '')}`;
    return fullUrl;
  }
  
  console.log('⚠️ Unknown URL format:', url);
  return url;
};

/**
 * تحسين روابط Cloudflare Images
 */
const getOptimizedCloudflareUrl = (url: string, options?: ImageOptions): string => {
  if (!options || (!options.width && !options.quality && !options.format)) {
    return url;
  }
  
  // استخراج ID الصورة
  const match = url.match(/imagedelivery\.net\/[^/]+\/([^/?]+)/);
  if (!match) return url;
  
  const imageId = match[1];
  
  let optimizedUrl = `${CLOUDFLARE_DELIVERY_URL}/${imageId}`;
  
  const params: string[] = [];
  if (options.width) params.push(`w=${options.width}`);
  if (options.height) params.push(`h=${options.height}`);
  if (options.quality) params.push(`q=${options.quality}`);
  if (options.format) params.push(`f=${options.format}`);
  if (options.fit) params.push(`fit=${options.fit}`);
  
  if (params.length > 0) {
    optimizedUrl += `/${params.join(',')}`;
  } else {
    optimizedUrl += `/${DEFAULT_VARIANT}`;
  }
  
  return optimizedUrl;
};

/**
 * صورة مصغرة
 */
export const getThumbnailUrl = (url: string): string => {
  return getImageUrl(url);
};

/**
 * صورة متوسطة
 */
export const getMediumImageUrl = (url: string): string => {
  return getImageUrl(url);
};

/**
 * صورة كبيرة
 */
export const getLargeImageUrl = (url: string): string => {
  return getImageUrl(url);
};

/**
 * صورة WebP محسنة
 */
export const getWebpImageUrl = (url: string, width?: number): string => {
  return getImageUrl(url, { width, format: 'webp', quality: 85 });
};

/**
 * التحقق مما إذا كان الرابط من R2
 */
export const isR2Image = (url: string): boolean => {
  return url?.includes('.r2.dev') || false;
};

/**
 * التحقق مما إذا كان الرابط من Cloudflare Images
 */
export const isCloudflareImage = (url: string): boolean => {
  return url?.includes('imagedelivery.net') || false;
};

/**
 * استخراج ID الصورة من URL (Cloudflare Images)
 */
export const extractImageId = (url: string): string | null => {
  if (!url) return null;
  const match = url.match(/imagedelivery\.net\/[^/]+\/([^/?]+)/);
  return match ? match[1] : null;
};

/**
 * إصلاح روابط R2 القديمة (للاستخدام في حال وجود بيانات قديمة)
 */
export const fixR2Url = (url: string): string => {
  if (!url) return '';
  return normalizeR2Url(url);
};

/**
 * يميّز روابط الفيديو عن الصور (كلاهما يُخزَّن في نفس حاوية R2)
 */
export const isVideoUrl = (url: string): boolean => /\.(mp4|webm|mov)(\?|$)/i.test(url || '');

/**
 * رابط وسائط عام: الفيديو يُعاد كما هو (لا تحويلات صور عليه)،
 * والصورة تمر بمنطق getImageUrl المعتاد.
 */
export const getMediaUrl = (url: string, options?: ImageOptions): string =>
  isVideoUrl(url) ? url || '' : getImageUrl(url, options);
