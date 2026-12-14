// frontend/src/pages/Restaurant/ReservationsPage.tsx
//
// حجوزات الطاولات: الزبون يطلب موعداً من واجهة المطعم، والمطعم يؤكّد أو يعتذر
// هنا ثمّ يراسله على واتساب برسالةٍ جاهزة. الحجز طلبٌ لا وعد — لا قفل تلقائي.
// الخادم: /api/reservations (backend/src/controllers/reservationController.ts).

import React, { useCallback, useEffect, useState } from 'react';
import { IoCalendarOutline, IoLogoWhatsapp, IoSave, IoCheckmark, IoClose, IoPeople } from 'react-icons/io5';
import toast from 'react-hot-toast';
import api from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { useRestaurant } from '@/hooks/useRestaurant';

const C = {
  bg: '#F4F7F4', card: '#FFFFFF', surf: '#F1F5F2', accent: '#084835', text: '#10231B',
  muted: '#5F736A', border: 'rgba(8,72,53,0.15)', red: '#D64545', yellow: '#B45309', blue: '#2563EB'
};

interface Settings { enabled: boolean; maxPartySize: number; minNoticeHours: number; maxDaysAhead: number; note: string }
interface Reservation {
  id: string; customerName: string; customerPhone: string; partySize: number; reservedAt: string;
  notes: string | null; status: string; tableId: string | null; merchantNote: string | null;
}

const STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: 'بانتظار الرد', color: C.yellow },
  confirmed: { label: 'مؤكَّد', color: C.accent },
  declined: { label: 'معتذَر', color: C.red },
  cancelled: { label: 'ملغى', color: C.muted },
  seated: { label: 'حضر', color: C.blue },
  no_show: { label: 'لم يحضر', color: C.red }
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('ar-SY', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

/** واتساب بصيغة دولية — الأرقام محفوظة محلياً «09…» */
const waLink = (phone: string, text: string) => {
  const digits = phone.replace(/\D/g, '');
  const intl = digits.startsWith('0') ? `963${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
};

const ReservationsPage: React.FC = () => {
  const { isOwner: ownerFlag, isSuperAdmin } = useAuth() as any;
  const isOwner = !!ownerFlag || !!isSuperAdmin;
  const { restaurant } = useRestaurant() as any;
  const restaurantName: string = restaurant?.name || '';
  const [settings, setSettings] = useState<Settings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<Reservation[]>([]);
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await api.get(`/reservations${scope === 'past' ? '?scope=past' : ''}`);
      const list = res?.data ?? res;
      setRows(Array.isArray(list) ? list : []);
    } catch {
      toast.error('تعذّر جلب الحجوزات');
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get('/reservations/settings').then((r: any) => setSettings(r?.data ?? r)).catch(() => undefined);
  }, []);

  const patchSettings = (p: Partial<Settings>) => {
    setDirty(true);
    setSettings((s) => ({ ...(s as Settings), ...p }));
  };

  const saveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const r: any = await api.put('/reservations/settings', settings);
      setSettings(r?.data ?? r);
      setDirty(false);
      toast.success('تم حفظ إعدادات الحجز');
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'تعذّر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (r: Reservation, status: string) => {
    try {
      await api.patch(`/reservations/${r.id}`, { status });
      setRows((list) => list.map((x) => (x.id === r.id ? { ...x, status } : x)));
      toast.success(STATUS[status]?.label || 'تم');
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'تعذّر التحديث');
    }
  };

  const message = (r: Reservation) => {
    const who = restaurantName ? `من ${restaurantName}` : '';
    if (r.status === 'declined') {
      return `مرحباً ${r.customerName}، نعتذر ${who} — لا تتوفّر طاولة لـ${r.partySize} أشخاص في ${fmt(r.reservedAt)}. يسعدنا اقتراح موعدٍ آخر.`;
    }
    return `مرحباً ${r.customerName}، تأكّد حجزك ${who} لـ${r.partySize} أشخاص يوم ${fmt(r.reservedAt)}. بانتظارك!`;
  };

  const card: React.CSSProperties = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 18 };
  const input: React.CSSProperties = {
    width: '100%', minHeight: 40, padding: '0 10px', borderRadius: 10, border: `1px solid ${C.border}`,
    background: C.surf, color: C.text, fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box'
  };
  const label: React.CSSProperties = { display: 'block', color: C.muted, fontSize: 12.5, fontWeight: 600, marginBottom: 6 };
  const btn = (bg: string, fg = '#fff'): React.CSSProperties => ({
    display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 12px', borderRadius: 10,
    border: 'none', background: bg, color: fg, fontWeight: 700, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer',
    textDecoration: 'none'
  });

  return (
    <div dir="rtl" style={{ display: 'grid', gap: 16, maxWidth: 860 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <IoCalendarOutline size={24} style={{ color: C.accent }} />
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.text }}>حجوزات الطاولات</h1>
      </div>

      {settings && isOwner && (
        <div style={card}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={settings.enabled} onChange={(e) => patchSettings({ enabled: e.target.checked })}
              style={{ width: 18, height: 18, accentColor: C.accent }} />
            <span style={{ fontWeight: 700, color: C.text }}>استقبال طلبات الحجز من واجهة المطعم</span>
          </label>
          <div style={{ color: C.muted, fontSize: 12.5, lineHeight: 1.8, marginTop: 4 }}>
            يظهر زرّ «احجز طاولة» في قائمتك العامّة. يصلك إشعار بكل طلب، فتؤكّد أو تعتذر ثمّ تراسل الزبون على واتساب.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginTop: 12 }}>
            <div>
              <label style={label} htmlFor="r-max">أكبر عدد أشخاص</label>
              <input id="r-max" type="number" min={1} max={200} style={input} value={settings.maxPartySize}
                onChange={(e) => patchSettings({ maxPartySize: Number(e.target.value) })} />
            </div>
            <div>
              <label style={label} htmlFor="r-notice">أقل مهلة (ساعات)</label>
              <input id="r-notice" type="number" min={0} max={168} style={input} value={settings.minNoticeHours}
                onChange={(e) => patchSettings({ minNoticeHours: Number(e.target.value) })} />
            </div>
            <div>
              <label style={label} htmlFor="r-days">أبعد موعد (أيام)</label>
              <input id="r-days" type="number" min={1} max={365} style={input} value={settings.maxDaysAhead}
                onChange={(e) => patchSettings({ maxDaysAhead: Number(e.target.value) })} />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <label style={label} htmlFor="r-note">ملاحظة للزبون (اختياري)</label>
            <input id="r-note" style={input} maxLength={500} value={settings.note} placeholder="مثال: نحتفظ بالطاولة 15 دقيقة بعد الموعد"
              onChange={(e) => patchSettings({ note: e.target.value })} />
          </div>
          <button type="button" onClick={saveSettings} disabled={!dirty || saving}
            style={{ ...btn(C.accent), marginTop: 14, opacity: !dirty || saving ? 0.6 : 1, cursor: !dirty || saving ? 'not-allowed' : 'pointer' }}>
            <IoSave size={15} /> {saving ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}
          </button>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        {(['upcoming', 'past'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setScope(s)}
            style={btn(scope === s ? C.accent : C.surf, scope === s ? '#fff' : C.text)}>
            {s === 'upcoming' ? 'القادمة' : 'السابقة'}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ ...card, color: C.muted }}>جارٍ التحميل…</div>
      ) : rows.length === 0 ? (
        <div style={{ ...card, color: C.muted, textAlign: 'center' }}>
          {scope === 'upcoming' ? 'لا حجوزات قادمة.' : 'لا حجوزات سابقة.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {rows.map((r) => {
            const st = STATUS[r.status] || { label: r.status, color: C.muted };
            return (
              <div key={r.id} style={card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontWeight: 800, color: C.text, fontSize: 15 }}>{r.customerName}</div>
                    <div style={{ color: C.muted, fontSize: 13, marginTop: 2 }}>
                      {fmt(r.reservedAt)} · <IoPeople style={{ verticalAlign: 'middle' }} /> {r.partySize} ·{' '}
                      <span dir="ltr">{r.customerPhone}</span>
                    </div>
                    {r.notes && <div style={{ color: C.text, fontSize: 13, marginTop: 6 }}>«{r.notes}»</div>}
                  </div>
                  <span style={{ alignSelf: 'flex-start', fontSize: 12, fontWeight: 800, color: st.color, border: `1px solid ${st.color}`, borderRadius: 999, padding: '2px 10px' }}>
                    {st.label}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                  {r.status === 'pending' && (
                    <>
                      <button type="button" style={btn(C.accent)} onClick={() => setStatus(r, 'confirmed')}><IoCheckmark /> تأكيد</button>
                      <button type="button" style={btn(C.surf, C.red)} onClick={() => setStatus(r, 'declined')}><IoClose /> اعتذار</button>
                    </>
                  )}
                  {r.status === 'confirmed' && (
                    <>
                      <button type="button" style={btn(C.blue)} onClick={() => setStatus(r, 'seated')}>حضر</button>
                      <button type="button" style={btn(C.surf, C.red)} onClick={() => setStatus(r, 'no_show')}>لم يحضر</button>
                      <button type="button" style={btn(C.surf, C.muted)} onClick={() => setStatus(r, 'cancelled')}>إلغاء</button>
                    </>
                  )}
                  {(r.status === 'confirmed' || r.status === 'declined') && (
                    <a href={waLink(r.customerPhone, message(r))} target="_blank" rel="noopener noreferrer" style={btn('#25D366')}>
                      <IoLogoWhatsapp /> راسل الزبون
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ReservationsPage;
