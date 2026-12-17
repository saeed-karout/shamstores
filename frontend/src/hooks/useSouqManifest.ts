// frontend/src/hooks/useSouqManifest.ts
//
// يجعل صفحات السوق تُثبَّت تطبيقاً مستقلاً: «سوق شام ستورز» بأيقونته
// المعكوسة الألوان، يفتح على `/souq` لا على الصفحة الرئيسية للمنصّة.
//
// بالأسلوب نفسه في hooks/useStoreManifest.ts: المتصفّح يقرأ أوّل
// `<link rel="manifest">` فقط، فبيان المنصّة يُعطَّل مؤقّتاً (بتغيير `rel` لا
// بحذفه) ويُعاد حين يغادر الزائر السوق. وiOS لا يقرأ البيان للاسم والأيقونة،
// فتُحقن وسومه أيضاً.

import { useEffect } from 'react';

const MARK = 'data-sham-souq-pwa';

const SOUQ_NAME = 'سوق شام';
const SOUQ_THEME = '#084835';

export const useSouqManifest = (): void => {
  useEffect(() => {
    const disabled: Array<[HTMLLinkElement, string]> = [];
    document.querySelectorAll<HTMLLinkElement>('link[rel="manifest"], link[rel="apple-touch-icon"]').forEach((el) => {
      disabled.push([el, el.rel]);
      el.setAttribute('rel', `${el.rel}-disabled`);
    });

    const add = (attrs: Record<string, string>) => {
      const link = document.createElement('link');
      Object.entries(attrs).forEach(([k, v]) => link.setAttribute(k, v));
      link.setAttribute(MARK, '');
      document.head.appendChild(link);
    };
    add({ rel: 'manifest', href: '/souq.webmanifest' });
    add({ rel: 'apple-touch-icon', sizes: '180x180', href: '/icons/souq-icon-180.png' });
    add({ rel: 'apple-touch-icon', sizes: '512x512', href: '/icons/souq-icon-512.png' });

    // يُعدَّل الوسم الموجود لا يُضاف ثانٍ: المتصفّح يقرأ الأوّل فقط
    const previous: Array<[HTMLMetaElement, string | null]> = [];
    const setMeta = (name: string, content: string) => {
      let meta = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
      if (meta) {
        previous.push([meta, meta.getAttribute('content')]);
      } else {
        meta = document.createElement('meta');
        meta.setAttribute('name', name);
        meta.setAttribute(MARK, '');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', content);
    };
    setMeta('apple-mobile-web-app-title', SOUQ_NAME);
    setMeta('theme-color', SOUQ_THEME);

    return () => {
      document.querySelectorAll(`[${MARK}]`).forEach((el) => el.remove());
      previous.forEach(([el, content]) => el.setAttribute('content', content || ''));
      disabled.forEach(([el, rel]) => el.setAttribute('rel', rel));
    };
  }, []);
};

export default useSouqManifest;
