// frontend/src/components/effects/snow/preference.ts
//
// متى يهطل الثلج؟ حين يفعّله صاحب المنصّة، وفي الشتاء وحده.
//
// **القرار لصاحب المنصّة حصراً** من «إعدادات المنصة»: لا مفتاح للتاجر ولا
// للزائر. ويبقى ما يطلبه الجهاز نفسه محترَماً: تقليل الحركة والشبكة الضعيفة.
//
// **الموسم تلقائي** (كانون الأول – شباط). و`?snow=1` يُظهره للمعاينة خارج
// موسمه — ولا يتجاوز إيقاف صاحب المنصّة.

import { getApiBaseUrl } from '@/services/api';
import { isSlowNetwork } from '@/utils/saveData';

const WINTER_MONTHS = [11, 0, 1];

/** هل الثلج ممكنٌ على هذا الجهاز الآن؟ — بلا سؤال الخادم */
export const snowAvailable = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  if (isSlowNetwork()) return false;
  if (new URLSearchParams(window.location.search).get('snow') === '1') return true;
  return WINTER_MONTHS.includes(new Date().getMonth());
};

/**
 * هل فعّله صاحب المنصّة؟
 *
 * تعذّر الجواب يعني لا: ظهورُ ثلجٍ أوقفه صاحب المنصّة أسوأ من غيابه مرّة.
 * و`fetch` لا `api`: زينةٌ لا يجوز أن تمرّ بمعترضات الجلسة ورسائل الخطأ.
 */
export const snowEnabledByPlatform = async (): Promise<boolean> => {
  try {
    const res = await fetch(`${getApiBaseUrl()}/platform-settings/effects`);
    if (!res.ok) return false;
    const body = await res.json();
    return body?.data?.snow === true;
  } catch {
    return false;
  }
};
