// frontend/src/components/settings/ProductOptionsEditor.tsx
//
// محرّر خيارات المنتج للتاجر: لون، مقاس، إضافات…
//
// بلا هذه الشاشة تبقى الخيارات ميزةً في قاعدة البيانات لا يستطيع أحد
// إدخالها — والزبون يطلب قميصاً بلا مقاس فيتصل به التاجر ليسأل.
//
// نوعان لا أكثر: **اختيار واحد** (مقاس، لون) و**عدة اختيارات** (إضافات).
// كل تعقيد فوق ذلك — شروط، مخزون لكل تركيبة، صور لكل لون — يضاعف شاشة
// الإدخال ويؤجّل أبسط حالة: تاجر يريد ثلاثة مقاسات.

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getImageUrl } from '@/utils/imageHelpers';
import api from '@/services/api';
import toast from 'react-hot-toast';
import {
  IoAddOutline,
  IoTrashOutline,
  IoCloseOutline,
  IoOptionsOutline,
  IoImageOutline
} from 'react-icons/io5';

export interface OptionValue {
  label: string;
  labelEn?: string;
  hex?: string;
  colorId?: string;
  priceDelta: number;
  /** صورة تمثّل القيمة — تُختار من صور المنتج نفسها */
  image?: string | null;
}

export interface OptionGroup {
  name: string;
  nameEn?: string;
  type: 'single' | 'multi';
  required: boolean;
  values: OptionValue[];
}

interface Palette {
  card: string;
  surf: string;
  accent: string;
  bg: string;
  text: string;
  muted: string;
  border: string;
  red: string;
}

interface Props {
  value: OptionGroup[];
  onChange: (groups: OptionGroup[]) => void;
  colors: Palette;
  storeId?: string;
  currencyLabel?: string;
  /**
   * صور المنتج المرفوعة — تُربط بها قيم اللون.
   *
   * الربط بصور المنتج لا برفع صور منفصلة: التاجر رفعها أصلاً، وصورة
   * ثانية للّون نفسه تعني نسختين قد تتباعدان.
   */
  productImages?: string[];
}

interface PaletteColor {
  id: string;
  nameAr: string;
  nameEn: string;
  hex: string;
}

/** يطابق حدّ الخادم — قائمة أطول لا تُقرأ على شاشة هاتف */
const MAX_GROUPS = 6;
const MAX_VALUES = 30;

/** اقتراحات تُوفّر على التاجر كتابة الشائع */
const PRESETS: Array<{ name: string; values: string[] }> = [
  { name: 'المقاس', values: ['S', 'M', 'L', 'XL'] },
  { name: 'اللون', values: [] }
];

const isColorOption = (name: string): boolean => /^(اللون|الألوان|لون|colors?|colours?)$/i.test(name.trim());

const ProductOptionsEditor: React.FC<Props> = ({
  value,
  onChange,
  colors: C,
  storeId,
  currencyLabel = 'ل.س',
  productImages = []
}) => {
  const [newValue, setNewValue] = useState<Record<number, string>>({});
  const [paletteColors, setPaletteColors] = useState<PaletteColor[]>([]);
  const [selectedColorIds, setSelectedColorIds] = useState<Record<number, string>>({});
  const [priceDeltaDrafts, setPriceDeltaDrafts] = useState<Record<string, string>>({});
  // أي قيمة يُختار لها صورة الآن — «فهرس المجموعة:فهرس القيمة»
  const [picking, setPicking] = useState<string | null>(null);

  const groups = Array.isArray(value) ? value : [];

  useEffect(() => {
    let active = true;
    api.get<PaletteColor[]>('/colors', storeId ? { storeId } : undefined)
      .then((colors) => {
        if (active) setPaletteColors(Array.isArray(colors) ? colors : []);
      })
      .catch((error) => {
        console.error('Error loading store color palette:', error);
        if (active) toast.error('تعذّر تحميل ألوان المتجر');
      });
    return () => { active = false; };
  }, [storeId]);

  const update = (index: number, patch: Partial<OptionGroup>) => {
    onChange(groups.map((group, i) => (i === index ? { ...group, ...patch } : group)));
  };

  const addGroup = (preset?: { name: string; values: string[] }) => {
    if (groups.length >= MAX_GROUPS) return;
    onChange([
      ...groups,
      {
        name: preset?.name || '',
        type: 'single',
        required: true,
        values: (preset?.values || []).map((label) => ({ label, priceDelta: 0 }))
      }
    ]);
  };

  const addValue = (index: number) => {
    const label = (newValue[index] || '').trim();
    const group = groups[index];
    if (group && isColorOption(group.name)) return;
    if (!label || !group || group.values.length >= MAX_VALUES) return;
    // التكرار يجعل اختيار الزبون غامضاً عند وصول الطلب
    if (group.values.some((v) => v.label === label)) {
      setNewValue({ ...newValue, [index]: '' });
      return;
    }
    update(index, { values: [...group.values, { label, priceDelta: 0 }] });
    setNewValue({ ...newValue, [index]: '' });
  };

  const addPaletteColor = (index: number) => {
    const group = groups[index];
    const color = paletteColors.find((item) => item.id === selectedColorIds[index]);
    if (!group || !color || group.values.length >= MAX_VALUES) return;
    if (group.values.some((item) => item.colorId === color.id || item.label === color.nameAr)) {
      toast.error('هذا اللون مضاف بالفعل؛ يمكنك ربط الاسم القديم من القائمة بجانبه');
      return;
    }
    update(index, {
      values: [
        ...group.values,
        { label: color.nameAr, labelEn: color.nameEn, hex: color.hex, colorId: color.id, priceDelta: 0 }
      ]
    });
    setSelectedColorIds((current) => ({ ...current, [index]: '' }));
  };

  const replacePaletteColor = (groupIndex: number, valueIndex: number, colorId: string) => {
    const color = paletteColors.find((item) => item.id === colorId);
    if (!color) return;
    const group = groups[groupIndex];
    if (group.values.some((item, index) =>
      index !== valueIndex && (item.colorId === color.id || item.label === color.nameAr)
    )) {
      toast.error('هذا اللون مضاف بالفعل');
      return;
    }
    update(groupIndex, {
      values: group.values.map((item, index) =>
        index === valueIndex
          ? { ...item, label: color.nameAr, labelEn: color.nameEn, hex: color.hex, colorId: color.id }
          : item
      )
    });
  };

  return (
    <div>
      <label style={{ display: 'block', color: C.muted, fontSize: 13, marginBottom: 6 }}>
        خيارات المنتج
      </label>
      <p style={{ color: C.muted, fontSize: 11.5, margin: '0 0 12px', lineHeight: 1.85 }}>
        ما يختاره الزبون قبل الطلب. بلا خيارات يُضاف المنتج إلى السلة مباشرةً.
        {productImages.length > 0
          ? ' واربط صورة بكل لون — «أزرق» كلمة، والأزرق درجات.'
          : ' ارفع صور المنتج أولاً لتتمكّن من ربط صورة بكل لون.'}
      </p>

      {groups.map((group, index) => (
        <div
          key={index}
          style={{
            background: C.surf,
            border: `1px solid ${C.border}`,
            borderRadius: 12,
            padding: 14,
            marginBottom: 10
          }}
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
            <input
              value={group.name}
              onChange={(e) => update(index, { name: e.target.value })}
              placeholder="اسم المجموعة (اللون، المقاس…)"
              maxLength={40}
              style={{
                flex: '1 1 160px',
                minWidth: 0,
                minHeight: 40,
                padding: '0 12px',
                borderRadius: 9,
                border: `1px solid ${C.border}`,
                background: C.card,
                color: C.text,
                fontSize: 13.5,
                fontFamily: 'inherit'
              }}
            />

            <select
              value={group.type}
              onChange={(e) => update(index, { type: e.target.value as 'single' | 'multi' })}
              style={{
                minHeight: 40,
                padding: '0 10px',
                borderRadius: 9,
                border: `1px solid ${C.border}`,
                background: C.card,
                color: C.text,
                fontSize: 13,
                fontFamily: 'inherit'
              }}
            >
              <option value="single">اختيار واحد</option>
              <option value="multi">عدة اختيارات</option>
            </select>

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: C.muted, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={group.required}
                onChange={(e) => update(index, { required: e.target.checked })}
                style={{ width: 15, height: 15, accentColor: C.accent }}
              />
              مطلوب
            </label>

            <button
              type="button"
              onClick={() => onChange(groups.filter((_, i) => i !== index))}
              aria-label={`حذف مجموعة ${group.name || index + 1}`}
              style={{
                width: 36,
                height: 36,
                borderRadius: 9,
                border: 'none',
                background: 'rgba(var(--c-red), 0.12)',
                color: C.red,
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center'
              }}
            >
              <IoTrashOutline size={16} />
            </button>
          </div>

          {/* القيم */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 9 }}>
            {group.values.map((item, valueIndex) => (
              <div
                key={`${item.colorId || item.label}-${valueIndex}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                  background: C.card,
                  border: `1px solid ${C.border}`,
                  borderRadius: 9,
                  padding: '5px 9px',
                  fontSize: 12.5,
                  color: C.text
                }}
              >
                {productImages.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPicking(picking === `${index}:${valueIndex}` ? null : `${index}:${valueIndex}`)
                    }
                    aria-label={`صورة ${item.label}`}
                    title="اربط صورة بهذه القيمة"
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 6,
                      overflow: 'hidden',
                      border: `1px dashed ${item.image ? 'transparent' : C.border}`,
                      background: C.surf,
                      padding: 0,
                      cursor: 'pointer',
                      display: 'grid',
                      placeItems: 'center',
                      color: C.muted,
                      flexShrink: 0
                    }}
                  >
                    {item.image ? (
                      <img src={getImageUrl(item.image)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <IoImageOutline size={13} />
                    )}
                  </button>
                )}
                {isColorOption(group.name) ? (
                  <>
                    {item.hex && (
                      <span aria-hidden="true" style={{ width: 15, height: 15, borderRadius: '50%', flexShrink: 0, background: item.hex, border: `1px solid ${C.border}` }} />
                    )}
                    <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.4 }}>
                      <strong>{item.label}</strong>
                      {item.labelEn && <small style={{ color: C.muted }}>{item.labelEn}</small>}
                    </span>
                    {paletteColors.length > 0 && (
                      <select
                        aria-label={`تغيير اللون ${item.label} من لوحة الألوان`}
                        value={paletteColors.some((color) => color.id === item.colorId) ? item.colorId : ''}
                        onChange={(event) => replacePaletteColor(index, valueIndex, event.target.value)}
                        style={{
                          minHeight: 30,
                          maxWidth: 180,
                          border: `1px solid ${C.border}`,
                          borderRadius: 7,
                          padding: '0 6px',
                          background: C.surf,
                          color: C.text,
                          fontFamily: 'inherit',
                          fontSize: 11
                        }}
                      >
                        <option value="">{item.colorId ? 'اختر لوناً بديلاً' : `لون قديم: ${item.label}`}</option>
                        {paletteColors.map((color) => (
                          <option key={color.id} value={color.id}>{color.nameAr} · {color.nameEn}</option>
                        ))}
                      </select>
                    )}
                  </>
                ) : item.label}
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, color: C.muted, fontSize: 10.5 }}>
                  فرق السعر
                  <input
                    type="text"
                    inputMode="decimal"
                    value={priceDeltaDrafts[`${index}:${valueIndex}`] ?? String(item.priceDelta ?? 0)}
                    onFocus={(e) => {
                      e.currentTarget.select();
                      setPriceDeltaDrafts((drafts) => ({
                        ...drafts,
                        [`${index}:${valueIndex}`]: String(item.priceDelta ?? 0)
                      }));
                    }}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setPriceDeltaDrafts((drafts) => ({ ...drafts, [`${index}:${valueIndex}`]: raw }));
                    }}
                    onBlur={() => {
                      const key = `${index}:${valueIndex}`;
                      const raw = priceDeltaDrafts[key] ?? String(item.priceDelta ?? 0);
                      const priceDelta = raw.trim() === '' ? 0 : Number(raw);
                      if (Number.isFinite(priceDelta)) {
                        update(index, {
                          values: group.values.map((v, i) => i === valueIndex ? { ...v, priceDelta } : v)
                        });
                      }
                      setPriceDeltaDrafts((drafts) => {
                        const next = { ...drafts };
                        delete next[key];
                        return next;
                      });
                    }}
                    aria-label={`فرق السعر لـ ${item.label}`}
                    title={`فرق السعر بالـ${currencyLabel}`}
                    style={{
                      width: 72,
                      minHeight: 30,
                      padding: '0 6px',
                      borderRadius: 6,
                      border: `1px solid ${C.border}`,
                      background: C.surf,
                      color: C.text,
                      fontSize: 11.5,
                      fontFamily: 'inherit',
                      textAlign: 'center'
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    update(index, { values: group.values.filter((_, i) => i !== valueIndex) })
                  }
                  aria-label={`حذف ${item.label}`}
                  className="btn-inline"
                  style={{ background: 'none', border: 'none', color: C.muted, cursor: 'pointer', padding: 0, display: 'flex' }}
                >
                  <IoCloseOutline size={15} />
                </button>
              </div>
            ))}
          </div>

          {/* اختيار الصورة — يظهر عند الطلب فقط كي لا يزدحم الصفّ */}
          {picking?.startsWith(`${index}:`) && productImages.length > 0 && (
            <div
              style={{
                display: 'flex',
                gap: 7,
                flexWrap: 'wrap',
                padding: 10,
                marginBottom: 9,
                borderRadius: 10,
                background: C.card,
                border: `1px solid ${C.border}`
              }}
            >
              <span style={{ width: '100%', color: C.muted, fontSize: 11.5, marginBottom: 2 }}>
                اختر صورة لـ «{group.values[Number(picking.split(':')[1])]?.label}»
              </span>

              {productImages.map((image) => {
                const valueIndex = Number(picking.split(':')[1]);
                const active = group.values[valueIndex]?.image === image;
                return (
                  <button
                    key={image}
                    type="button"
                    onClick={() => {
                      update(index, {
                        values: group.values.map((v, i) =>
                          i === valueIndex ? { ...v, image: active ? null : image } : v
                        )
                      });
                      setPicking(null);
                    }}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 9,
                      overflow: 'hidden',
                      padding: 0,
                      cursor: 'pointer',
                      border: `2px solid ${active ? C.accent : C.border}`,
                      background: C.surf
                    }}
                  >
                    <img src={getImageUrl(image)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </button>
                );
              })}
            </div>
          )}

          {isColorOption(group.name) ? (
            paletteColors.length > 0 ? (
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                <select
                  aria-label="اختر لوناً من لوحة الألوان"
                  value={selectedColorIds[index] || ''}
                  onChange={(event) => setSelectedColorIds((current) => ({ ...current, [index]: event.target.value }))}
                  style={{
                    flex: 1,
                    minHeight: 38,
                    padding: '0 11px',
                    borderRadius: 9,
                    border: `1px solid ${C.border}`,
                    background: C.card,
                    color: C.text,
                    fontSize: 13,
                    fontFamily: 'inherit'
                  }}
                >
                  <option value="">اختر لوناً محفوظاً</option>
                  {paletteColors.map((color) => (
                    <option key={color.id} value={color.id}>{color.nameAr} · {color.nameEn} ({color.hex})</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => addPaletteColor(index)}
                  disabled={!selectedColorIds[index]}
                  style={{
                    minHeight: 38,
                    padding: '0 14px',
                    borderRadius: 9,
                    border: 'none',
                    background: C.accent,
                    color: C.bg,
                    fontWeight: 700,
                    fontSize: 12.5,
                    fontFamily: 'inherit',
                    cursor: selectedColorIds[index] ? 'pointer' : 'not-allowed',
                    opacity: selectedColorIds[index] ? 1 : 0.6
                  }}
                >
                  إضافة اللون
                </button>
              </div>
            ) : (
              <p style={{ color: C.muted, fontSize: 12, margin: '8px 0 0' }}>
                لا توجد ألوان محفوظة.{' '}
                <Link to="/store/settings/colors" style={{ color: C.accent, fontWeight: 700 }}>
                  أضف ألواناً من إعدادات المتجر
                </Link>
              </p>
            )
          ) : (
            <div style={{ display: 'flex', gap: 7 }}>
              <input
                value={newValue[index] || ''}
                onChange={(e) => setNewValue({ ...newValue, [index]: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addValue(index);
                  }
                }}
                placeholder="أضف قيمة ثم Enter"
                maxLength={40}
                style={{
                  flex: 1,
                  minHeight: 38,
                  padding: '0 11px',
                  borderRadius: 9,
                  border: `1px solid ${C.border}`,
                  background: C.card,
                  color: C.text,
                  fontSize: 13,
                  fontFamily: 'inherit'
                }}
              />
              <button
                type="button"
                onClick={() => addValue(index)}
                style={{
                  minHeight: 38,
                  padding: '0 14px',
                  borderRadius: 9,
                  border: 'none',
                  background: C.accent,
                  color: C.bg,
                  fontWeight: 700,
                  fontSize: 12.5,
                  fontFamily: 'inherit',
                  cursor: 'pointer'
                }}
              >
                إضافة
              </button>
            </div>
          )}
        </div>
      ))}

      {groups.length < MAX_GROUPS && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => addGroup()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 40,
              padding: '0 14px',
              borderRadius: 10,
              border: `1px dashed ${C.border}`,
              background: 'transparent',
              color: C.muted,
              fontSize: 13,
              fontWeight: 600,
              fontFamily: 'inherit',
              cursor: 'pointer'
            }}
          >
            <IoAddOutline size={16} /> مجموعة خيارات
          </button>

          {PRESETS.filter((preset) => !groups.some((g) => g.name === preset.name)).map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => addGroup(preset)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                minHeight: 40,
                padding: '0 13px',
                borderRadius: 10,
                border: `1px solid ${C.border}`,
                background: C.surf,
                color: C.accent,
                fontSize: 12.5,
                fontWeight: 700,
                fontFamily: 'inherit',
                cursor: 'pointer'
              }}
            >
              <IoOptionsOutline size={15} /> {preset.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ProductOptionsEditor;
