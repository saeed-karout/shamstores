// frontend/src/components/marketing/Shots.tsx
//
// إطارات أجهزة حولها **لقطاتٌ حقيقية** من المنصّة: متاجر العرض المنشورة
// ولوحة تحكّمها. كانت الشاشات مرسومةً بالشيفرة فبدت تصوّراً لا منتجاً —
// والتاجر يريد أن يرى ما سيحصل عليه.
//
// الصور في `public/images/showcase`: الجوال ٣٧٥×٧٩٠، والحاسوب ١٢٨٠×٨٠٠.

import React from 'react';

const BASE = '/images/showcase';

interface PhoneShotProps {
  /** اسم الملفّ بلا امتداد */
  shot: string;
  alt: string;
  width?: number;
  className?: string;
  style?: React.CSSProperties;
  /** صورةٌ في أوّل الصفحة — تُحمَّل فوراً */
  eager?: boolean;
}

export const PhoneShot: React.FC<PhoneShotProps> = ({ shot, alt, width = 250, className = '', style, eager }) => (
  <div
    className={`ss-phone ${width < 230 ? 'ss-phone-sm' : ''} ${className}`}
    style={{ width, aspectRatio: 'auto', padding: width >= 230 ? 8 : 6, ...style }}
  >
    <div className="ss-phone-screen" style={{ height: 'auto' }}>
      <img
        src={`${BASE}/${shot}.webp`}
        alt={alt}
        width={560}
        height={1180}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className="ss-shot"
      />
    </div>
  </div>
);

interface DeskImageProps {
  shot: string;
  alt: string;
  sizes?: string;
}

/** لقطة حاسوب بمقاسين — الجوال لا يحمّل نسخة الشاشة الكبيرة */
export const DeskImage: React.FC<DeskImageProps> = ({ shot, alt, sizes = '(max-width: 900px) 100vw, 860px' }) => (
  <img
    src={`${BASE}/desk-${shot}-1600.webp`}
    srcSet={`${BASE}/desk-${shot}-800.webp 800w, ${BASE}/desk-${shot}-1600.webp 1600w`}
    sizes={sizes}
    alt={alt}
    width={1600}
    height={1000}
    loading="lazy"
    decoding="async"
    className="ss-shot"
  />
);

export const LaptopShot: React.FC<DeskImageProps & { maxWidth?: number }> = ({ maxWidth, ...image }) => (
  <div className="ss-laptop" style={{ maxWidth }}>
    <div className="ss-laptop-lid">
      <div className="ss-laptop-screen" style={{ aspectRatio: 'auto' }}>
        <DeskImage {...image} />
      </div>
    </div>
    <div className="ss-laptop-base" />
  </div>
);

/** عرض الإطار يتبع عرض الحاوية — للأجهزة داخل تخطيطٍ مرن. */
export const useElementWidth = <T extends HTMLElement>(fallback: number) => {
  const ref = React.useRef<T | null>(null);
  const [width, setWidth] = React.useState(fallback);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
};
