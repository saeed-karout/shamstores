// frontend/src/components/storefront/ProductOptionsSheet.tsx
//
// اختيار خيارات المنتج قبل الإضافة إلى السلة: لون، مقاس، إضافات…
//
// بلا هذه الخطوة يطلب الزبون قميصاً بلا مقاس ولا لون، فيتصل به التاجر
// ليسأل — وهو ما تُفترض المنصة أن تُغنيه عنه. والاتصال يُلغي نصف الطلبات.
//
// السعر المعروض هنا **تقدير للزبون**؛ الخادم يعيد حسابه من خياراته
// المخزَّنة. فرق سعر مكتوب في المتصفح قابل للتزوير.

import { useEffect, useMemo, useState } from 'react';
import { IoCheckmark } from 'react-icons/io5';
import BottomSheet from './BottomSheet';
import QuantityStepper from './QuantityStepper';
import { sf } from '@/utils/storefrontTheme';
import { sd } from '@/utils/storefrontDesign';
import { formatPrice } from '@/utils/currency';
import type { CurrencyInput } from '@/utils/currency';
import { useT } from '@/i18n/storefront';
import { localized } from '@/utils/localized';
import type { LangCode } from '@/hooks/useStorefrontLanguage';
import type { SelectedCartOption } from '@/services/types';

export interface OptionValue {
  label: string;
  labelEn?: string;
  hex?: string;
  colorId?: string;
  priceDelta: number;
  /** صورة القيمة — تُعرض بدل الاسم المجرّد حين تتوفّر */
  image?: string | null;
}

export interface OptionGroup {
  name: string;
  nameEn?: string;
  type: 'single' | 'multi';
  required: boolean;
  values: OptionValue[];
}

export type OptionSelection = Record<string, string | string[]>;

export interface OptionsResult {
  selection: OptionSelection;
  selectedOptions: SelectedCartOption[];
  quantity: number;
  /** تقدير سعر الوحدة بعد الخيارات — للعرض في السلة */
  unitPrice: number;
}

interface Props {
  open: boolean;
  name: string;
  basePrice: number;
  options: OptionGroup[];
  currency?: CurrencyInput;
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (result: OptionsResult) => void;
  /** تُستدعى حين يختار الزبون قيمة لها صورة — لتتبعها الصورة المعروضة */
  onPreviewImage?: (image: string) => void;
  /**
   * اختيارٌ سبق على الصفحة (لونٌ ضُغطت عيّنته فوق الصورة) — يبدأ به اللوح
   * كي لا يختار الزبون اللون مرّتين. يُقرأ عند الفتح فقط.
   */
  initialSelection?: OptionSelection;
  locale?: LangCode;
  originalPrice?: number;
  onSelectionChange?: (selection: OptionSelection) => void;
}

/** يقرأ الخيارات بأي شكل وصلت به — مصفوفة أو نص JSON */
export const parseProductOptions = (raw: unknown): OptionGroup[] => {
  let value = raw;
  if (typeof value === 'string' && value.trim()) {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter((group: any) => group && typeof group.name === 'string' && Array.isArray(group.values) && group.values.length > 0)
    .map((group: any) => ({
      ...group,
      values: group.values.map((option: any) => {
        const priceDelta = Number(option?.priceDelta ?? 0);
        return { ...option, priceDelta: Number.isFinite(priceDelta) ? priceDelta : 0 };
      })
    }));
};

export const hasOptions = (raw: unknown): boolean => parseProductOptions(raw).length > 0;

const ProductOptionsSheet: React.FC<Props> = ({
  open,
  name,
  basePrice,
  options,
  currency = 'SYP',
  submitting,
  onClose,
  onConfirm,
  onPreviewImage,
  initialSelection,
  locale = 'ar',
  originalPrice,
  onSelectionChange
}) => {
  const { t } = useT();
  const [selection, setSelection] = useState<OptionSelection>({});
  const [quantity, setQuantity] = useState(1);

  // فتح جديد = اختيار جديد. الإبقاء على اختيار منتج سابق يُنتج طلباً خاطئاً
  useEffect(() => {
    if (!open) return;
    const initial: OptionSelection = {};
    options.forEach((group) => {
      // المجموعة المفردة المطلوبة تبدأ بأول قيمة: لا معنى لإجبار الزبون
      // على اختيار «المقاس الوحيد المتاح»
      if (group.type === 'single' && group.required && group.values.length > 0) {
        initial[group.name] = group.values[0].label;
      }
      // ما اختاره الزبون على الصفحة يغلب القيمة الأولى — إن كان قيمةً صالحة
      const preset = initialSelection?.[group.name];
      if (typeof preset === 'string' && group.values.some((v) => v.label === preset)) {
        initial[group.name] = group.type === 'multi' ? [preset] : preset;
      } else if (group.type === 'multi' && Array.isArray(preset)) {
        initial[group.name] = preset.filter((label) => group.values.some((value) => value.label === label));
      }
    });
    setSelection(initial);
    onSelectionChange?.(initial);
    setQuantity(1);
    // initialSelection خارج التبعيات عمداً: يتبدّل مع كل لونٍ يُختار داخل
    // اللوح (المعرض يلحق اللون)، ولو أعاد التهيئة لمسح المقاس الذي اختاره
    // الزبون قبل ثانية
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options, onSelectionChange]);

  useEffect(() => {
    onSelectionChange?.(selection);
  }, [selection, onSelectionChange]);

  const priceDelta = useMemo(() => {
    let delta = 0;
    options.forEach((group) => {
      const picked = selection[group.name];
      const labels = Array.isArray(picked) ? picked : picked ? [picked] : [];
      labels.forEach((label) => {
        const value = group.values.find((v) => v.label === label);
        if (value) delta += Number.isFinite(value.priceDelta) ? value.priceDelta : 0;
      });
    });
    return delta;
  }, [selection, options]);

  const missing = options.find((group) => {
    if (!group.required) return false;
    const picked = selection[group.name];
    return Array.isArray(picked) ? picked.length === 0 : !picked;
  });

  const unitPrice = basePrice + priceDelta;
  const selectedOptions: SelectedCartOption[] = useMemo(() => {
    const selected: SelectedCartOption[] = [];
    options.forEach((group) => {
      const picked = selection[group.name];
      const labels = Array.isArray(picked) ? picked : picked ? [picked] : [];
      labels.forEach((label) => {
        const value = group.values.find((candidate) => candidate.label === label);
        if (value) {
          selected.push({
            name: group.name,
            ...(group.nameEn ? { nameEn: group.nameEn } : {}),
            value: value.label,
            ...(value.labelEn ? { valueEn: value.labelEn } : {}),
            priceDelta: value.priceDelta,
            ...(value.colorId ? { colorId: value.colorId } : {}),
            ...(value.hex ? { hex: value.hex } : {})
          });
        }
      });
    });
    return selected;
  }, [options, selection]);
  const originalUnitPrice = originalPrice ? originalPrice + priceDelta : undefined;
  const discountPercent =
    originalUnitPrice && originalUnitPrice > unitPrice
      ? Math.round(((originalUnitPrice - unitPrice) / originalUnitPrice) * 100)
      : 0;

  const toggle = (group: OptionGroup, label: string) => {
    // الصورة تتبع الاختيار فوراً: زبون يضغط «أزرق» ويرى الأحمر أمامه
    // يفقد الثقة بالصفحة كلها
    const value = group.values.find((v) => v.label === label);
    if (value?.image) onPreviewImage?.(value.image);

    setSelection((prev) => {
      if (group.type === 'single') {
        // إعادة اختيار نفس القيمة في مجموعة اختيارية تعني إلغاءها
        if (prev[group.name] === label && !group.required) {
          const next = { ...prev };
          delete next[group.name];
          return next;
        }
        return { ...prev, [group.name]: label };
      }

      const current = Array.isArray(prev[group.name]) ? (prev[group.name] as string[]) : [];
      const next = current.includes(label)
        ? current.filter((value) => value !== label)
        : [...current, label];
      return { ...prev, [group.name]: next };
    });
  };

  const isPicked = (group: OptionGroup, label: string): boolean => {
    const picked = selection[group.name];
    return Array.isArray(picked) ? picked.includes(label) : picked === label;
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={name}>
      <div style={{ paddingBottom: 12 }}>
        {options.map((group) => (
          <section key={group.name} style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 9 }}>
              <h3 style={{ color: sf.text, fontSize: 14, fontWeight: 800, margin: 0 }}>
                {localized(locale, group.name, group.nameEn)}
              </h3>
              <span style={{ color: group.required ? '#FF6B6B' : sf.muted, fontSize: 11.5 }}>
                {group.required ? t('مطلوب') : t('اختياري')}
                {group.type === 'multi' ? ` · ${t('يمكن اختيار أكثر من واحد')}` : ''}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {group.values.map((value) => {
                const picked = isPicked(group, value.label);

                // قيمة لها صورة تُعرض عيّنةً مصوّرة: «أزرق» كلمة، والأزرق
                // درجات — والاسم وحده يُنتج طلباً يُرجَع
                if (value.image || value.hex) {
                  return (
                    <button
                      key={value.label}
                      type="button"
                      onClick={() => toggle(group, value.label)}
                      aria-pressed={picked}
                      title={localized(locale, value.label, value.labelEn)}
                      style={{
                        width: 72,
                        padding: 0,
                        border: 'none',
                        background: 'none',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 5
                      }}
                    >
                      <span
                        style={{
                          position: 'relative',
                          width: 64,
                          height: 64,
                          borderRadius: value.hex && !value.image ? '50%' : sd.rButton,
                          overflow: 'hidden',
                          border: `2px solid ${picked ? sf.accent : sf.border}`,
                          background: value.image ? sf.surface : value.hex,
                          display: 'block'
                        }}
                      >
                        {value.image && (
                          <img
                            src={value.image}
                            alt=""
                            loading="lazy"
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                        )}
                        {picked && (
                          <span
                            style={{
                              position: 'absolute',
                              insetInlineEnd: 3,
                              bottom: 3,
                              width: 20,
                              height: 20,
                              borderRadius: '50%',
                              background: sf.accent,
                              color: sf.onAccent,
                              display: 'grid',
                              placeItems: 'center'
                            }}
                          >
                            <IoCheckmark size={13} />
                          </span>
                        )}
                      </span>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: picked ? 800 : 600,
                          color: picked ? sf.accent : sf.muted,
                          textAlign: 'center',
                          lineHeight: 1.4
                        }}
                      >
                        {localized(locale, value.label, value.labelEn)}
                        {value.priceDelta !== 0 && (
                          <span style={{ display: 'block', color: sf.muted, fontSize: 10.5, fontWeight: 600 }}>
                            {value.priceDelta > 0 ? '+' : ''}{formatPrice(value.priceDelta, currency)}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                }

                return (
                  <button
                    key={value.label}
                    type="button"
                    onClick={() => toggle(group, value.label)}
                    aria-pressed={picked}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '9px 14px',
                      minHeight: 42,
                      borderRadius: sd.rCard,
                      border: `2px solid ${picked ? sf.accent : sf.border}`,
                      background: picked ? 'rgba(200,226,53,0.12)' : sf.card,
                      color: picked ? sf.accent : sf.text,
                      fontSize: 13,
                      fontWeight: picked ? 800 : 600,
                      fontFamily: 'inherit',
                      cursor: 'pointer'
                    }}
                  >
                    {picked && <IoCheckmark size={15} />}
                    {value.hex && (
                      <span aria-hidden="true" style={{ width: 15, height: 15, borderRadius: '50%', flexShrink: 0, background: value.hex, border: `1px solid ${sf.border}` }} />
                    )}
                    {localized(locale, value.label, value.labelEn)}
                    {value.priceDelta !== 0 && (
                      <span style={{ color: sf.muted, fontSize: 11.5, fontWeight: 600 }}>
                        {value.priceDelta > 0 ? '+' : ''}{formatPrice(value.priceDelta, currency)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        <section
          aria-live="polite"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            padding: '12px 0',
            borderTop: `1px solid ${sf.border}`,
            color: sf.muted,
            fontSize: 12
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <span>{t('السعر الأساسي')}</span>
            <span>{formatPrice(basePrice, currency)}</span>
          </div>
          {selectedOptions.map((option) => {
            const group = options.find((candidate) => candidate.name === option.name);
            const value = group?.values.find((candidate) => candidate.label === option.value);
            return (
              <div key={`${option.name}:${option.value}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span>{localized(locale, option.name, group?.nameEn)}: {localized(locale, option.value, value?.labelEn)}</span>
                <span>{option.priceDelta > 0 ? '+' : ''}{formatPrice(option.priceDelta, currency)}</span>
              </div>
            );
          })}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 4, color: sf.text, fontSize: 15, fontWeight: 800 }}>
            <span>{t('السعر النهائي')}</span>
            <span>
              {formatPrice(unitPrice, currency)}
              {discountPercent > 0 && originalUnitPrice !== undefined && (
                <>
                  <s style={{ color: sf.muted, fontSize: 11, marginInlineStart: 8, fontWeight: 500 }}>{formatPrice(originalUnitPrice, currency)}</s>
                  <small style={{ color: sf.accent, fontSize: 11, marginInlineStart: 6 }}>{discountPercent}%</small>
                </>
              )}
            </span>
          </div>
        </section>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingTop: 14,
            borderTop: `1px solid ${sf.border}`
          }}
        >
          <span style={{ color: sf.muted, fontSize: 13, fontWeight: 700 }}>{t('الكمية')}</span>
          <QuantityStepper value={quantity} onChange={setQuantity} min={1} max={99} ariaLabel={t('الكمية')} />
        </div>

        <button
          type="button"
          onClick={() => onConfirm({ selection, selectedOptions, quantity, unitPrice })}
          disabled={!!missing || submitting}
          style={{
            width: '100%',
            marginTop: 14,
            minHeight: 50,
            borderRadius: sd.rButton,
            border: 'none',
            background: missing ? sf.surface : sf.accent,
            color: missing ? sf.muted : sf.onAccent,
            fontWeight: 800,
            fontSize: 14.5,
            fontFamily: 'inherit',
            cursor: missing ? 'not-allowed' : 'pointer'
          }}
        >
          {missing
            ? `${t('اختر')} «${localized(locale, missing.name, missing.nameEn)}»`
            : `${t('أضف إلى السلة')} — ${formatPrice(unitPrice * quantity, currency)}`}
        </button>
      </div>
    </BottomSheet>
  );
};

export default ProductOptionsSheet;
