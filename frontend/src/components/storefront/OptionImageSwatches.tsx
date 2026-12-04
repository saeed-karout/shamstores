// frontend/src/components/storefront/OptionImageSwatches.tsx
//
// عيّنات الخيارات المصوّرة على صفحة المنتج نفسها — لا في لوح الإضافة وحده.
//
// **لماذا هنا أيضاً:** كان الزبون لا يرى أن للقميص ثلاثة ألوان إلا بعد أن
// يضغط «أضف إلى السلة» فيُفتح اللوح — والقرار يُتّخذ قبل ذلك، أمام الصورة.
// والعيّنة تقلب المعرض إلى صورة لونها، والاختيار يُحمَل إلى اللوح فلا
// يختار الزبون مرّتين.
//
// الألوان والمقاسات المفردة تُعرض هنا كي تظهر الاختيارات قبل فتح السلة.

import { IoCheckmark } from 'react-icons/io5';
import { getImageUrl, sizedImage } from '@/utils/imageHelpers';
import type { OptionGroup } from './ProductOptionsSheet';
import { localized } from '@/utils/localized';
import type { LangCode } from '@/hooks/useStorefrontLanguage';

interface Props {
  groups: OptionGroup[];
  /** الصورة الظاهرة في المعرض — القيمة المطابقة لها تُعلَّم مختارة */
  shownImage?: string;
  /** ما ضغطه الزبون صراحةً — يبقى مختاراً ولو قلّب المعرض إلى صورة عامة */
  picks: Record<string, string>;
  onPick: (group: string, label: string, image?: string | null) => void;
  colors: { text: string; muted: string; accent: string; border: string; surf: string };
  t: (text: string) => string;
  locale?: LangCode;
}

/** الألوان والمقاسات المفردة، إضافةً إلى أي مجموعة خيارات لها صور */
export const inlineOptionGroups = (groups: OptionGroup[]): OptionGroup[] =>
  groups.filter(
    (group) =>
      group.type === 'single' &&
      (group.values.some((value) => value.image) || /color|لون|size|مقاس/i.test(group.name))
  );

/** القيمة المختارة في مجموعة: ما يطابق الصورة الظاهرة، وإلا ما ضغطه الزبون */
export const activeSwatch = (group: OptionGroup, shownImage: string | undefined, picks: Record<string, string>) =>
  group.values.find((value) => value.image && value.image === shownImage)?.label ?? picks[group.name];

const OptionImageSwatches: React.FC<Props> = ({ groups, shownImage, picks, onPick, colors: C, t, locale = 'ar' }) => {
  const visible = inlineOptionGroups(groups);
  if (visible.length === 0) return null;

  return (
    <div style={{ marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {visible.map((group) => {
        const active = activeSwatch(group, shownImage, picks);
        const isColorGroup = /color|لون/i.test(group.name);
        const isSizeGroup = /size|مقاس/i.test(group.name);
        const activeValue = group.values.find((value) => value.label === active);
        return (
          <div key={group.name} role="radiogroup" aria-label={localized(locale, group.name, group.nameEn)}>
            <div style={{ fontSize: 14, color: C.muted, marginBottom: 8 }}>
              {localized(locale, group.name, group.nameEn)}:{' '}
              <strong style={{ color: C.text, fontWeight: 700 }}>
                {activeValue ? localized(locale, activeValue.label, activeValue.labelEn) : t('اختر')}
              </strong>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {group.values.map((value) => {
                const picked = active === value.label;
                return (
                  <div
                    key={value.label}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={picked}
                      title={localized(locale, value.label, value.labelEn)}
                      onClick={() => onPick(group.name, value.label, value.image)}
                      style={{
                        position: 'relative',
                        width: value.image || isColorGroup ? 58 : 'auto',
                        height: value.image || isColorGroup ? 58 : 40,
                        minWidth: 58,
                        padding: value.image || isColorGroup ? 0 : '0 14px',
                        borderRadius: isColorGroup ? '50%' : 12,
                        overflow: 'hidden',
                        cursor: 'pointer',
                        border: `2px solid ${picked ? C.accent : C.border}`,
                        background: value.image ? C.surf : value.hex || C.surf,
                        color: picked ? C.accent : C.text,
                        fontFamily: 'inherit',
                        fontSize: 13,
                        fontWeight: picked ? 700 : 500,
                        transition: 'border-color 0.2s'
                      }}
                    >
                      {value.image ? (
                        <img
                          src={getImageUrl(sizedImage(value.image, 'sm'))}
                          alt={localized(locale, value.label, value.labelEn)}
                          loading="lazy"
                          onError={(event) => {
                            const fallback = getImageUrl(sizedImage(value.image || '', 'md'));
                            if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
                            else event.currentTarget.style.visibility = 'hidden';
                          }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : !value.hex || !isColorGroup ? (
                        <span style={{ display: 'grid', placeItems: 'center', width: '100%', height: '100%', padding: isColorGroup ? 4 : 0 }}>
                          {isColorGroup ? localized(locale, value.label, value.labelEn).slice(0, 3) : localized(locale, value.label, value.labelEn)}
                        </span>
                      ) : null}
                      {picked && value.image && (
                        <span
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            insetInlineEnd: 3,
                            bottom: 3,
                            width: 18,
                            height: 18,
                            borderRadius: '50%',
                            background: C.accent,
                            color: '#fff',
                            display: 'grid',
                            placeItems: 'center'
                          }}
                        >
                          <IoCheckmark size={12} />
                        </span>
                      )}
                    </button>
                    {(isColorGroup || isSizeGroup) && (
                      <span style={{ display: 'flex', justifyContent: 'center', gap: 4, color: C.muted, fontSize: 11 }}>
                        {isColorGroup ? localized(locale, value.label, value.labelEn) : null}
                        {value.priceDelta !== 0 && (
                          <strong style={{ color: C.text }}>
                            {value.priceDelta > 0 ? '+' : ''}{value.priceDelta}
                          </strong>
                        )}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default OptionImageSwatches;
