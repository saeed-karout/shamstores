import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { IoAdd, IoArrowDown, IoArrowUp, IoColorPalette, IoCreateOutline, IoTrashOutline } from 'react-icons/io5';
import toast from 'react-hot-toast';
import api from '@/services/api';
import Loader from '@/components/common/Loader';

interface StoreColor {
  id: string;
  nameAr: string;
  nameEn: string;
  hex: string;
  sortOrder: number;
  isActive: boolean;
}

interface ColorForm {
  nameAr: string;
  nameEn: string;
  hex: string;
  sortOrder: number;
  isActive: boolean;
}

const EMPTY_FORM: ColorForm = { nameAr: '', nameEn: '', hex: '#8A9A5B', sortOrder: 0, isActive: true };
const HEX_COLOR = /^#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/;

const StoreColorSettingsPage: React.FC = () => {
  const [colors, setColors] = useState<StoreColor[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<StoreColor | null>(null);
  const [form, setForm] = useState<ColorForm>(EMPTY_FORM);
  const [modalOpen, setModalOpen] = useState(false);

  const loadColors = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.get<StoreColor[]>('/colors', { includeInactive: true });
      setColors(Array.isArray(result) ? result : []);
    } catch (loadError) {
      console.error('Error loading store colors:', loadError);
      setError('تعذّر تحميل لوحة الألوان. حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadColors(); }, [loadColors]);

  const startCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, sortOrder: colors.length });
    setModalOpen(true);
  };

  const startEdit = (color: StoreColor) => {
    setEditing(color);
    setForm({
      nameAr: color.nameAr,
      nameEn: color.nameEn,
      hex: color.hex,
      sortOrder: color.sortOrder,
      isActive: color.isActive
    });
    setModalOpen(true);
  };

  const saveColor = async (event: React.FormEvent) => {
    event.preventDefault();
    const nameAr = form.nameAr.trim();
    const nameEn = form.nameEn.trim();
    const hex = form.hex.trim();
    if (!nameAr || !nameEn) {
      toast.error('الاسمان العربي والإنجليزي مطلوبان');
      return;
    }
    if (!HEX_COLOR.test(hex)) {
      toast.error('أدخل رمز لون صحيحاً بصيغة #RGB أو #RRGGBB');
      return;
    }
    if (!Number.isInteger(form.sortOrder) || form.sortOrder < 0) {
      toast.error('ترتيب اللون يجب أن يكون رقماً صحيحاً غير سالب');
      return;
    }

    setSaving(true);
    try {
      const payload = { ...form, nameAr, nameEn, hex: hex.toUpperCase() };
      if (editing) await api.patch(`/colors/${editing.id}`, payload);
      else await api.post('/colors', payload);
      toast.success(editing ? 'تم تحديث اللون' : 'تمت إضافة اللون');
      setModalOpen(false);
      await loadColors();
    } catch (saveError: any) {
      console.error('Error saving store color:', saveError);
      toast.error(saveError?.response?.data?.message || 'تعذّر حفظ اللون');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (color: StoreColor) => {
    try {
      await api.patch(`/colors/${color.id}`, { isActive: !color.isActive });
      toast.success(color.isActive ? 'تم إيقاف اللون' : 'تم تفعيل اللون');
      await loadColors();
    } catch (toggleError: any) {
      console.error('Error changing color status:', toggleError);
      toast.error(toggleError?.response?.data?.message || 'تعذّر تحديث حالة اللون');
    }
  };

  const deleteColor = async (color: StoreColor) => {
    if (!window.confirm(`هل تريد إيقاف اللون «${color.nameAr}»؟ سيبقى محفوظاً في المنتجات السابقة.`)) return;
    try {
      await api.delete(`/colors/${color.id}`);
      toast.success('تم إيقاف اللون');
      await loadColors();
    } catch (deleteError: any) {
      console.error('Error deleting store color:', deleteError);
      toast.error(deleteError?.response?.data?.message || 'تعذّر إيقاف اللون');
    }
  };

  const moveColor = async (color: StoreColor, direction: -1 | 1) => {
    const sorted = [...colors].sort((a, b) => a.sortOrder - b.sortOrder || a.nameAr.localeCompare(b.nameAr));
    const index = sorted.findIndex((item) => item.id === color.id);
    const other = sorted[index + direction];
    if (!other) return;
    try {
      await Promise.all([
        api.patch(`/colors/${color.id}`, { sortOrder: other.sortOrder }),
        api.patch(`/colors/${other.id}`, { sortOrder: color.sortOrder })
      ]);
      await loadColors();
    } catch (moveError: any) {
      console.error('Error reordering store colors:', moveError);
      toast.error(moveError?.response?.data?.message || 'تعذّر تغيير ترتيب الألوان');
    }
  };

  const pageStyle: React.CSSProperties = {
    maxWidth: 1120,
    margin: '0 auto',
    padding: '24px 18px 48px',
    direction: 'rtl',
    color: 'rgb(var(--c-text))',
    fontFamily: 'Cairo, sans-serif'
  };
  const cardStyle: React.CSSProperties = {
    background: 'rgb(var(--c-card))',
    border: '1px solid rgba(var(--c-accent), 0.15)',
    borderRadius: 16,
    boxShadow: '0 8px 26px rgba(var(--c-accent), 0.05)'
  };

  if (loading && colors.length === 0) return <Loader fullScreen variant="page" />;

  return (
    <div style={pageStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, color: 'rgb(var(--c-accent))', marginBottom: 6 }}>
            <IoColorPalette size={22} />
            <span style={{ fontSize: 12, fontWeight: 700 }}>إعدادات المتجر</span>
          </div>
          <h1 style={{ margin: 0, fontSize: 25, fontWeight: 800 }}>لوحة الألوان</h1>
          <p style={{ color: 'rgb(var(--c-muted))', margin: '7px 0 0', fontSize: 13 }}>
            احفظ أسماء الألوان مرة واحدة، ثم اخترها عند إنشاء المنتجات أو تعديلها.
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 42, border: 0, borderRadius: 10, padding: '0 16px', background: 'rgb(var(--c-accent))', color: 'rgb(var(--c-on-accent))', fontFamily: 'inherit', fontWeight: 700, cursor: 'pointer' }}
        >
          <IoAdd size={18} /> إضافة لون
        </button>
      </div>

      <div style={{ ...cardStyle, padding: 18 }}>
        {error ? (
          <div role="alert" style={{ textAlign: 'center', padding: 30 }}>
            <p style={{ color: 'rgb(var(--c-red-dk))', marginTop: 0 }}>{error}</p>
            <button type="button" onClick={() => void loadColors()} style={{ border: 0, borderRadius: 8, padding: '9px 16px', background: 'rgb(var(--c-accent))', color: 'rgb(var(--c-on-accent))', fontFamily: 'inherit', cursor: 'pointer' }}>إعادة المحاولة</button>
          </div>
        ) : colors.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '38px 16px' }}>
            <span style={{ width: 58, height: 58, display: 'grid', placeItems: 'center', borderRadius: '50%', margin: '0 auto 12px', background: 'rgb(var(--c-prim))', color: 'rgb(var(--c-accent))' }}>
              <IoColorPalette size={26} />
            </span>
            <h2 style={{ margin: '0 0 7px', fontSize: 17 }}>لم تضف ألواناً بعد</h2>
            <p style={{ color: 'rgb(var(--c-muted))', fontSize: 13, margin: '0 0 16px' }}>أنشئ لوحة ألوان متاحة لإعادة استخدامها في منتجات متجرك.</p>
            <button type="button" onClick={startCreate} style={{ border: 0, borderRadius: 9, padding: '10px 15px', background: 'rgb(var(--c-accent))', color: 'rgb(var(--c-on-accent))', fontFamily: 'inherit', fontWeight: 700, cursor: 'pointer' }}>أضف أول لون</button>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680, textAlign: 'right' }}>
              <thead>
                <tr style={{ color: 'rgb(var(--c-muted))', fontSize: 12, borderBottom: '1px solid rgba(var(--c-accent), 0.15)' }}>
                  <th style={{ padding: '11px 8px' }}>اللون</th>
                  <th style={{ padding: '11px 8px' }}>الاسم العربي</th>
                  <th style={{ padding: '11px 8px' }}>English</th>
                  <th style={{ padding: '11px 8px' }}>الرمز</th>
                  <th style={{ padding: '11px 8px' }}>الحالة</th>
                  <th style={{ padding: '11px 8px' }}>الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {colors.map((color, index) => (
                  <tr key={color.id} style={{ borderBottom: index === colors.length - 1 ? 0 : '1px solid rgb(var(--c-surf))', opacity: color.isActive ? 1 : 0.62 }}>
                    <td style={{ padding: '12px 8px' }}>
                      <span title={color.hex} style={{ display: 'block', width: 27, height: 27, borderRadius: 8, background: color.hex, border: '1px solid rgba(0,0,0,0.12)' }} />
                    </td>
                    <td style={{ padding: '12px 8px', fontWeight: 700 }}>{color.nameAr}</td>
                    <td style={{ padding: '12px 8px', color: 'rgb(var(--c-muted))' }}>{color.nameEn}</td>
                    <td style={{ padding: '12px 8px', direction: 'ltr', textAlign: 'right', fontFamily: 'monospace' }}>{color.hex}</td>
                    <td style={{ padding: '12px 8px' }}>
                      <button type="button" onClick={() => void toggleActive(color)} style={{ border: 0, borderRadius: 20, padding: '5px 10px', background: color.isActive ? '#E6F4EA' : '#F1F3F2', color: color.isActive ? '#16703C' : '#69746D', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>
                        {color.isActive ? 'نشط' : 'متوقف'}
                      </button>
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                        <button type="button" onClick={() => void moveColor(color, -1)} disabled={index === 0} aria-label={`رفع ${color.nameAr}`} style={{ border: '1px solid #E1E9E3', borderRadius: 7, padding: 6, background: 'rgb(var(--c-card))', color: 'rgb(var(--c-accent))', cursor: index === 0 ? 'not-allowed' : 'pointer', opacity: index === 0 ? 0.4 : 1 }}><IoArrowUp /></button>
                        <button type="button" onClick={() => void moveColor(color, 1)} disabled={index === colors.length - 1} aria-label={`خفض ${color.nameAr}`} style={{ border: '1px solid #E1E9E3', borderRadius: 7, padding: 6, background: 'rgb(var(--c-card))', color: 'rgb(var(--c-accent))', cursor: index === colors.length - 1 ? 'not-allowed' : 'pointer', opacity: index === colors.length - 1 ? 0.4 : 1 }}><IoArrowDown /></button>
                        <button type="button" onClick={() => startEdit(color)} aria-label={`تعديل ${color.nameAr}`} style={{ border: '1px solid #E1E9E3', borderRadius: 7, padding: 6, background: 'rgb(var(--c-card))', color: 'rgb(var(--c-accent))', cursor: 'pointer' }}><IoCreateOutline /></button>
                        <button type="button" onClick={() => void deleteColor(color)} aria-label={`إيقاف ${color.nameAr}`} style={{ border: '1px solid #F0D8D6', borderRadius: 7, padding: 6, background: 'rgb(var(--c-card))', color: 'rgb(var(--c-red-dk))', cursor: 'pointer' }}><IoTrashOutline /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p style={{ margin: '14px 2px', color: 'rgb(var(--c-muted))', fontSize: 12 }}>
        <Link to="/store/settings" style={{ display: 'inline-block', padding: '11px 0', color: 'rgb(var(--c-accent))', fontWeight: 700, textDecoration: 'none' }}>العودة إلى إعدادات المتجر</Link>
      </p>

      {modalOpen && (
        <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(12,28,21,0.52)' }}>
          <form onSubmit={saveColor} role="dialog" aria-modal="true" aria-labelledby="color-form-title" style={{ ...cardStyle, width: 'min(100%, 480px)', padding: 22, boxSizing: 'border-box' }}>
            <h2 id="color-form-title" style={{ margin: '0 0 18px', fontSize: 19 }}>{editing ? 'تعديل اللون' : 'إضافة لون'}</h2>
            <label style={{ display: 'block', marginBottom: 13, color: 'rgb(var(--c-muted))', fontSize: 12 }}>الاسم العربي
              <input autoFocus required maxLength={60} value={form.nameAr} onChange={(event) => setForm({ ...form, nameAr: event.target.value })} style={fieldStyle} />
            </label>
            <label style={{ display: 'block', marginBottom: 13, color: 'rgb(var(--c-muted))', fontSize: 12 }}>الاسم الإنجليزي
              <input required maxLength={60} value={form.nameEn} onChange={(event) => setForm({ ...form, nameEn: event.target.value })} dir="ltr" style={{ ...fieldStyle, textAlign: 'left' }} />
            </label>
            <label style={{ display: 'block', marginBottom: 6, color: 'rgb(var(--c-muted))', fontSize: 12 }}>رمز اللون
              <div style={{ display: 'flex', gap: 9, alignItems: 'center', marginTop: 6 }}>
                <input type="color" value={HEX_COLOR.test(form.hex) ? form.hex : '#8A9A5B'} onChange={(event) => setForm({ ...form, hex: event.target.value.toUpperCase() })} aria-label="اختر اللون" style={{ width: 48, height: 42, padding: 3, border: '1px solid #D8E3DB', borderRadius: 8, background: '#fff', cursor: 'pointer' }} />
                <input value={form.hex} onChange={(event) => setForm({ ...form, hex: event.target.value })} dir="ltr" placeholder="#8A9A5B" style={{ ...fieldStyle, marginTop: 0, textAlign: 'left', fontFamily: 'monospace' }} />
                <span aria-label="معاينة اللون" style={{ width: 35, height: 35, flexShrink: 0, borderRadius: '50%', background: HEX_COLOR.test(form.hex) ? form.hex : '#fff', border: '1px solid #D8E3DB' }} />
              </div>
            </label>
            {!HEX_COLOR.test(form.hex) && <small style={{ color: '#B42318' }}>أدخل رمزاً بصيغة #RGB أو #RRGGBB</small>}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 14 }}>
              <label style={{ color: 'rgb(var(--c-muted))', fontSize: 12 }}>ترتيب العرض
                <input type="number" min={0} step={1} value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: Number(event.target.value) })} style={fieldStyle} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 22, color: 'rgb(var(--c-text))', fontSize: 13 }}>
                <input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} />
                اللون نشط
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-start', gap: 8, marginTop: 22 }}>
              <button type="submit" disabled={saving} style={{ minHeight: 40, border: 0, borderRadius: 9, padding: '0 17px', background: 'rgb(var(--c-accent))', color: 'rgb(var(--c-on-accent))', fontFamily: 'inherit', fontWeight: 700, cursor: saving ? 'wait' : 'pointer', opacity: saving ? 0.7 : 1 }}>{saving ? 'جارٍ الحفظ…' : 'حفظ اللون'}</button>
              <button type="button" disabled={saving} onClick={() => setModalOpen(false)} style={{ minHeight: 40, border: '1px solid rgb(var(--c-surf-l))', borderRadius: 9, padding: '0 16px', background: 'rgb(var(--c-card))', color: 'rgb(var(--c-text))', fontFamily: 'inherit', cursor: 'pointer' }}>إلغاء</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

const fieldStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  minHeight: 40,
  boxSizing: 'border-box',
  marginTop: 6,
  padding: '0 11px',
  border: '1px solid rgb(var(--c-surf-l))',
  borderRadius: 8,
  background: 'rgb(var(--c-bg))',
  color: 'rgb(var(--c-text))',
  fontFamily: 'inherit',
  fontSize: 14,
  outlineColor: 'rgb(var(--c-accent))'
};

export default StoreColorSettingsPage;
