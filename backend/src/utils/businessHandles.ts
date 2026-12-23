// backend/src/utils/businessHandles.ts
//
// أسماء المتاجر والمطاعم الموجودة، في الذاكرة.
//
// برامج الفحص تجرّب `webmail` و`ftp` و`wp-json` أسماءَ متاجر طوال اليوم، وكل
// اسمٍ منها كان يوقظ القاعدة خمس دقائق ليُقال «غير موجود». فيُسأل هنا أوّلاً.
// والمتجر الجديد يظهر فوراً: كل كتابةٍ على المحتوى تُبطل القائمة (dataCache).

import { LONG_TTL_MS, createDataCache } from './dataCache';

interface HandleRow {
  slug: string | null;
  subdomain: string | null;
}

/** القاعدة تقارن بلا فرقٍ بين حالة الأحرف ولا علامات التشكيل */
const normalize = (value: string): string =>
  value.trim().normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export const createHandleGate = (load: () => Promise<HandleRow[]>) => {
  const cache = createDataCache<Set<string>>({ ttlMs: LONG_TTL_MS });

  /** `false` تعني يقيناً أن لا نشاط بهذا الاسم؛ وما لا نجزم به يُترك للقاعدة */
  return async (handle: string): Promise<boolean> => {
    if (!handle) return false;
    if (/[^\x20-\x7e]/.test(handle)) return true;
    const known = await cache('handles', async () => {
      const names = new Set<string>();
      for (const row of await load()) {
        if (row.slug) names.add(normalize(row.slug));
        if (row.subdomain) names.add(normalize(row.subdomain));
      }
      return names;
    });
    return known.has(normalize(handle));
  };
};
