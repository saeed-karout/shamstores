// frontend/src/components/settings/LoyaltySettings.tsx
//
// بطاقة الأختام: «كل N طلبات مكتملة = خصم على التالي». تحت تبويب «الدفع».
// الأختام تُعدّ على الخادم من الطلبات المكتملة برقم الزبون — لا شيء يُدار هنا
// غير الشروط. يحفظ نفسه بنفسه: `PUT /api/loyalty/settings`.

import React, { useEffect, useState } from 'react';
import { IoRibbonOutline, IoSave } from 'react-icons/io5';
import toast from 'react-hot-toast';
import api from '@/services/api';

interface Settings {
  enabled: boolean;
  ordersRequired: number;
  rewardType: 'percent' | 'fixed';
  rewardValue: number;
  minOrder: number;
}

interface Customer {
  phone: string;
  completedOrders: number;
  stamps: number;
  rewardReady: boolean;
}

interface Palette {
  card: string; surf: string; accent: string; text: string; muted: string; border: string;
}

const DEFAULTS: Settings = { enabled: false, ordersRequired: 10, rewardType: 'percent', rewardValue: 10, minOrder: 0 };

const LoyaltySettings: React.FC<{ colors: Palette; canEdit?: boolean }> = ({ colors: C, canEdit = true }) => {
  const [form, setForm] = useState<Settings>(DEFAULTS);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([api.get('/loyalty/settings'), api.get('/loyalty/customers').catch(() => null)])
      .then(([s, c]: any[]) => {
        if (!alive) return;
        setForm({ ...DEFAULTS, ...((s?.data ?? s) || {}) });
        const list = c?.data ?? c;
        setCustomers(Array.isArray(list) ? list : []);
      })
      .catch(() => undefined)
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const update = (patch: Partial<Settings>) => {
    setDirty(true);
    setForm((f) => ({ ...f, ...patch }));
  };

  const error =
    form.ordersRequired < 2 || form.ordersRequired > 50
      ? 'عدد الطلبات بين 2 و50'
      : form.rewardType === 'percent' && (form.rewardValue < 1 || form.rewardValue > 100)
        ? 'النسبة بين 1 و100'
        : !(form.rewardValue > 0)
          ? 'حدّد قيمة المكافأة'
          : '';

  const save = async () => {
    if (!canEdit || error) return;
    setSaving(true);
    try {
      await api.put('/loyalty/settings', form);
      toast.success('تم حفظ بطاقة الأختام');
      setDirty(false);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'تعذّر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const card: React.CSSProperties = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20 };
  const input: React.CSSProperties = {
    width: '100%', minHeight: 42, padding: '0 12px', borderRadius: 10, border: `1px solid ${C.border}`,
    background: C.surf, color: C.text, fontSize: 14, fontFamily: 'inherit'
  };
  const label: React.CSSProperties = { display: 'block', color: C.muted, fontSize: 12.5, fontWeight: 600, marginBottom: 6 };

  if (loading) return <div style={{ ...card, color: C.muted, fontSize: 13, maxWidth: 640, marginTop: 16 }}>جارٍ تحميل بطاقة الأختام…</div>;

  const ready = customers.filter((c) => c.stamps > 0).slice(0, 10);

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 640, marginTop: 16 }}>
      <h3 style={{ margin: '8px 0 0', color: C.text, fontSize: 16, fontWeight: 800 }}>بطاقة الأختام (برنامج الولاء)</h3>
      <div style={card}>
        <div style={{ display: 'flex', gap: 12 }}>
          <IoRibbonOutline size={22} style={{ color: C.accent, flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: canEdit ? 'pointer' : 'default' }}>
              <input
                type="checkbox"
                checked={form.enabled}
                disabled={!canEdit}
                onChange={(e) => update({ enabled: e.target.checked })}
                style={{ width: 18, height: 18, accentColor: C.accent }}
              />
              <span style={{ color: C.text, fontWeight: 700, fontSize: 14.5 }}>تفعيل بطاقة الأختام</span>
            </label>
            <div style={{ color: C.muted, fontSize: 12.5, lineHeight: 1.8, marginTop: 4 }}>
              كل طلبٍ يُسلَّم للزبون يُحتسب ختماً على رقم هاتفه. حين يكمل العدد يُطبَّق الخصم تلقائياً على طلبه
              التالي — بلا كود ولا تسجيل. الطلب الملغى لا يُحتسب، وإن أُلغي طلب المكافأة عادت أختامه.
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginTop: 14 }}>
              <div>
                <label style={label} htmlFor="loy-n">عدد الطلبات للمكافأة</label>
                <input id="loy-n" type="number" min={2} max={50} style={input} disabled={!canEdit}
                  value={form.ordersRequired} onChange={(e) => update({ ordersRequired: Number(e.target.value) })} />
              </div>
              <div>
                <label style={label} htmlFor="loy-type">نوع المكافأة</label>
                <select id="loy-type" style={input} disabled={!canEdit} value={form.rewardType}
                  onChange={(e) => update({ rewardType: e.target.value === 'fixed' ? 'fixed' : 'percent' })}>
                  <option value="percent">نسبة خصم %</option>
                  <option value="fixed">مبلغ ثابت</option>
                </select>
              </div>
              <div>
                <label style={label} htmlFor="loy-v">{form.rewardType === 'percent' ? 'النسبة %' : 'المبلغ (بعملة متجرك)'}</label>
                <input id="loy-v" type="number" min={0} step="any" style={input} disabled={!canEdit}
                  value={form.rewardValue} onChange={(e) => update({ rewardValue: Number(e.target.value) })} />
              </div>
              <div>
                <label style={label} htmlFor="loy-min">أقل قيمة طلب تُحتسب</label>
                <input id="loy-min" type="number" min={0} step="any" style={input} disabled={!canEdit}
                  value={form.minOrder} onChange={(e) => update({ minOrder: Math.max(0, Number(e.target.value)) })} />
              </div>
            </div>
            {error && <div style={{ color: 'rgb(var(--c-red-dk))', fontSize: 12, marginTop: 8 }}>{error}</div>}
            <div style={{ color: C.muted, fontSize: 12, marginTop: 8 }}>
              يرى الزبائن في واجهتك: «اطلب {form.ordersRequired} مرات واحصل على{' '}
              {form.rewardType === 'percent' ? `خصم ${form.rewardValue}%` : `خصم ${form.rewardValue}`} على طلبك التالي».
            </div>
          </div>
        </div>
      </div>

      {ready.length > 0 && (
        <div style={card}>
          <div style={{ color: C.text, fontWeight: 700, fontSize: 14, marginBottom: 10 }}>أوفى زبائنك</div>
          <div style={{ display: 'grid', gap: 6 }}>
            {ready.map((c) => (
              <div key={c.phone} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: C.text }}>
                <span dir="ltr">{c.phone}</span>
                <span style={{ color: c.rewardReady ? C.accent : C.muted, fontWeight: c.rewardReady ? 800 : 500 }}>
                  {c.rewardReady ? 'مكافأته جاهزة' : `${c.stamps} / ${form.ordersRequired}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {canEdit && (
        <button
          type="button"
          onClick={save}
          disabled={saving || !!error || !dirty}
          style={{
            justifySelf: 'start', display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 20px',
            borderRadius: 10, border: 'none', background: C.accent, color: 'rgb(var(--c-on-accent))', fontWeight: 800, fontSize: 14,
            fontFamily: 'inherit', cursor: saving || error || !dirty ? 'not-allowed' : 'pointer',
            opacity: saving || error || !dirty ? 0.6 : 1
          }}
        >
          <IoSave size={16} /> {saving ? 'جارٍ الحفظ…' : 'حفظ بطاقة الأختام'}
        </button>
      )}
    </div>
  );
};

export default LoyaltySettings;
