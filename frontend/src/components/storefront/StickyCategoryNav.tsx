// frontend/src/components/storefront/StickyCategoryNav.tsx
// شريط فئات ملتصق مع تتبّع القسم المرئي (scroll-spy) بدل الفلترة.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sf } from '@/utils/storefrontTheme';
import { sd } from '@/utils/storefrontDesign';
import { useT } from '@/i18n/storefront';
import { getImageUrl, sizedImage } from '@/utils/imageHelpers';

export interface CategoryNavItem {
  id: string;
  name: string;
  image?: string | null;
  count?: number;
}

export interface StickyCategoryNavProps {
  categories: CategoryNavItem[];
  /** المعرّف النشط عند التحكم من الخارج (وضع الفلترة) */
  activeId?: string | null;
  onSelect?: (id: string) => void;
  /** تفعيل تتبّع التمرير والانتقال السلس إلى الأقسام */
  scrollSpy?: boolean;
  /** بادئة معرّفات الأقسام في الصفحة */
  sectionIdPrefix?: string;
  /** ارتفاع الرأس الملتصق فوق الشريط */
  offsetTop?: number;
  /** إظهار خيار "الكل" */
  showAll?: boolean;
  allLabel?: string;
}

const StickyCategoryNav: React.FC<StickyCategoryNavProps> = ({
  categories,
  activeId,
  onSelect,
  scrollSpy = true,
  sectionIdPrefix = 'cat-',
  offsetTop = 0,
  showAll = true,
  allLabel = 'الكل'
}) => {
  const { t } = useT();
  const [spyActive, setSpyActive] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isProgrammaticScroll = useRef(false);

  const items = useMemo(
    () => (showAll ? [{ id: '__all__', name: t(allLabel) }, ...categories] : categories),
    [categories, showAll, allLabel, t]
  );

  const current = activeId ?? spyActive ?? (showAll ? '__all__' : categories[0]?.id ?? null);

  // ---------- تتبّع القسم المرئي ----------
  useEffect(() => {
    if (!scrollSpy || categories.length === 0) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const sections = categories
      .map((c) => document.getElementById(`${sectionIdPrefix}${c.id}`))
      .filter((el): el is HTMLElement => !!el);

    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (isProgrammaticScroll.current) return;

        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible[0]) {
          setSpyActive(visible[0].target.id.replace(sectionIdPrefix, ''));
        }
      },
      {
        // نعتبر القسم نشطاً عندما يعبر الثلث العلوي من الشاشة
        rootMargin: `-${offsetTop + 90}px 0px -60% 0px`,
        threshold: 0
      }
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [categories, scrollSpy, sectionIdPrefix, offsetTop]);

  // ---------- إبقاء العنصر النشط داخل مجال الرؤية ----------
  useEffect(() => {
    if (!current || !listRef.current) return;
    const button = listRef.current.querySelector<HTMLElement>(`[data-cat="${current}"]`);
    if (!button) return;

    // scrollIntoView قد يحرّك الصفحة العمودية كلها. المطلوب هنا تحريك شريط
    // الأقسام الأفقي فقط حتى لا تقفز قائمة المنتجات أثناء التمرير.
    const list = listRef.current;
    const targetLeft = button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2;
    list.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [current]);

  const handleClick = (id: string) => {
    onSelect?.(id);

    if (!scrollSpy) return;

    if (id === '__all__') {
      isProgrammaticScroll.current = true;
      setSpyActive(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.setTimeout(() => {
        isProgrammaticScroll.current = false;
      }, 650);
      return;
    }

    const target = document.getElementById(`${sectionIdPrefix}${id}`);
    if (!target) return;

    isProgrammaticScroll.current = true;
    setSpyActive(id);

    const top = target.getBoundingClientRect().top + window.scrollY - offsetTop - 66;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });

    window.setTimeout(() => {
      isProgrammaticScroll.current = false;
    }, 650);
  };

  if (items.length === 0) return null;

  return (
    <nav
      aria-label={t('أقسام القائمة')}
      style={{
        position: 'sticky',
        top: offsetTop,
        zIndex: 40,
        // زجاجيّ فوق المحتوى حين يلتصق — لونٌ صلب كان يقطع الصفحة بشريطٍ ثقيل
        background: sf.overlay,
        backdropFilter: 'saturate(170%) blur(16px)',
        WebkitBackdropFilter: 'saturate(170%) blur(16px)',
        // يمتد بعرض الحاوية كاملاً (حشوتها ١٦)
        marginInline: -16,
        paddingInline: 16
      }}
    >
      <style>{'.sf-cat-scroll::-webkit-scrollbar{display:none}'}</style>
      <div
        ref={listRef}
        className="sf-cat-scroll"
        style={{
          display: 'flex',
          gap: 8,
          overflowX: 'auto',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          padding: '12px 0',
          WebkitOverflowScrolling: 'touch'
        }}
      >
        {items.map((item) => {
          const isActive = current === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-cat={item.id}
              onClick={() => handleClick(item.id)}
              aria-current={isActive ? 'true' : undefined}
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                minHeight: 40,
                padding: '0 18px',
                borderRadius: sd.rChip,
                border: `1px solid ${isActive ? 'transparent' : sf.border}`,
                background: isActive ? sf.accent : sf.card,
                color: isActive ? sf.onAccent : sf.text,
                boxShadow: isActive ? `0 6px 16px ${sf.shadow}` : 'none',
                fontSize: 13.5,
                fontWeight: isActive ? 800 : 700,
                fontFamily: 'inherit',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'background .18s ease, color .18s ease'
              }}
            >
              {item.image && (
                <img
                  src={getImageUrl(sizedImage(item.image, 'sm'))}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  style={{ width: 22, height: 22, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                />
              )}
              {item.name}
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    opacity: isActive ? 0.75 : 0.6
                  }}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default StickyCategoryNav;
