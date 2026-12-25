// frontend/src/pages/Admin/AdminSouq.tsx
//
// لوحة السوق للمشرف: ما يجلبه السوق من طلبات، ولمن، ومتى يحين بناء السلة
// متعددة المتاجر.
//
// خطة السوق تؤجّل تلك السلة إلى أن يتحقق شرطان (مئة طلب سوق شهرياً، وزبائن
// يطلبون من نشاطين في يوم واحد). البطاقة الأولى تقيسهما مباشرةً، فيُعرف
// الموعد بالأرقام. الحساب كلّه في الخادم (services/souqStats.service.ts).

import React, { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import Loader from '../../components/common/Loader';
import { formatPrice } from '../../utils/currency';
import { IoRefresh, IoCheckmarkCircle, IoHourglassOutline, IoOpenOutline } from 'react-icons/io5';

const C = {
  card: 'rgb(var(--c-card))',
  surf: 'rgb(var(--c-surf))',
  accent: 'rgb(var(--c-accent))',
  soft: '#9DC4AC',
  text: 'rgb(var(--c-text))',
  muted: 'rgb(var(--c-muted))',
  border: 'rgba(var(--c-accent), 0.15)',
  green: 'rgb(var(--c-green))',
  yellow: 'rgb(var(--c-yellow))'
};

interface SouqStats {
  windowDays: number;
  includeDemo: boolean;
  totals: { souqOrders: number; webOrders: number; souqShare: number; souqSales: Record<string, number> };
  threshold: { souqOrders30d: number; target: number; multiBusinessDays30d: number; met: boolean };
  weekly: Array<{ weekStart: string; souqOrders: number; webOrders: number }>;
  businesses: Array<{
    id: string; type: 'store' | 'restaurant'; name: string; slug: string; currency: string;
    souqOrders: number; souqSales: number; webOrders: number;
  }>;
  multiBusinessDays: Array<{ day: string; phoneTail: string; businesses: string[]; viaSouq: boolean }>;
}

const n = (v: number) => v.toLocaleString('ar-SY-u-nu-latn');
const shortDate = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('ar-SY-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const card: React.CSSProperties = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20, marginBottom: 16 };
const h2: React.CSSProperties = { color: C.text, fontSize: 16, fontWeight: 700, margin: '0 0 12px' };

const Tile: React.FC<{ label: string; value: string; hint?: string }> = ({ label, value, hint }) => (
  <div style={{ background: C.surf, borderRadius: 12, padding: '12px 16px', minWidth: 150, flex: '1 1 150px' }}>
    <div style={{ color: C.muted, fontSize: 12.5 }}>{label}</div>
    <div style={{ color: C.text, fontSize: 22, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    {hint && <div style={{ color: C.muted, fontSize: 12 }}>{hint}</div>}
  </div>
);

const Meter: React.FC<{ value: number; max: number }> = ({ value, max }) => (
  <div style={{ height: 8, background: C.surf, borderRadius: 4, overflow: 'hidden' }} role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
    <div style={{ width: `${Math.min(100, (value / max) * 100)}%`, height: '100%', background: C.accent, borderRadius: 4 }} />
  </div>
);

const AdminSouq: React.FC = () => {
  const [days, setDays] = useState(30);
  const [includeDemo, setIncludeDemo] = useState(false);
  const [data, setData] = useState<SouqStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [showAllMulti, setShowAllMulti] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api.get<SouqStats>('/souq/admin/stats', { days, demo: includeDemo ? '1' : undefined });
      setData(d);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [days, includeDemo]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <Loader />;
  if (failed && !data) {
    return <div style={{ ...card, color: C.muted }}>تعذّر تحميل إحصاءات السوق. <button onClick={load}>أعد المحاولة</button></div>;
  }
  if (!data) return null;

  const t = data.threshold;
  const weekMax = Math.max(1, ...data.weekly.map((w) => w.webOrders));
  const sales = Object.entries(data.totals.souqSales);

  return (
    <div className="ss-page" style={{ maxWidth: 1100 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <div role="group" aria-label="المدة" style={{ display: 'inline-flex', gap: 6 }}>
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              aria-pressed={days === d}
              style={{
                padding: '8px 14px', borderRadius: 10, fontFamily: 'inherit', fontWeight: 700, cursor: 'pointer',
                border: `1px solid ${days === d ? C.accent : C.border}`,
                background: days === d ? C.accent : C.card, color: days === d ? 'rgb(var(--c-card))' : C.text
              }}
            >
              آخر {n(d)} يوماً
            </button>
          ))}
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: C.text, fontSize: 13.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} style={{ accentColor: C.accent }} />
          احسب المتاجر التجريبية
        </label>
        <button
          onClick={load}
          disabled={loading}
          style={{ marginInlineStart: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontFamily: 'inherit', cursor: 'pointer' }}
        >
          <IoRefresh /> {loading ? 'جارٍ التحديث…' : 'تحديث'}
        </button>
      </div>

      {/* الشرطان قبل أيّ رقمٍ آخر — هما سبب وجود الصفحة */}
      <div style={card}>
        <h2 style={{ ...h2, display: 'flex', alignItems: 'center', gap: 8 }}>
          {t.met ? <IoCheckmarkCircle style={{ color: C.green }} /> : <IoHourglassOutline style={{ color: C.yellow }} />}
          {t.met ? 'تحقّق شرط السلة متعددة المتاجر' : 'السلة متعددة المتاجر: الشرط لم يتحقق بعد'}
        </h2>
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: C.text, fontSize: 13.5, marginBottom: 6 }}>
              <span>طلبات من السوق · آخر 30 يوماً</span>
              <strong>{n(t.souqOrders30d)} / {n(t.target)}</strong>
            </div>
            <Meter value={t.souqOrders30d} max={t.target} />
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: C.text, fontSize: 13.5, marginBottom: 6 }}>
              <span>زبائن طلبوا من نشاطين في يوم واحد · آخر 30 يوماً</span>
              <strong>{n(t.multiBusinessDays30d)}</strong>
            </div>
            <div style={{ color: C.muted, fontSize: 12.5 }}>يكفي أن يظهر هذا مرّةً مع بلوغ العدد المطلوب.</div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <Tile label={`طلبات من السوق · ${n(data.windowDays)} يوماً`} value={n(data.totals.souqOrders)} />
        <Tile label="كل طلبات الويب" value={n(data.totals.webOrders)} hint="بلا الكاشير والملغاة" />
        <Tile label="حصة السوق منها" value={`${Math.round(data.totals.souqShare * 100).toLocaleString('ar-SY-u-nu-latn')}٪`} />
        <Tile
          label="مبيعات السوق"
          value={sales.length ? sales.map(([cur, v]) => formatPrice(v, cur)).join(' + ') : '—'}
        />
      </div>

      <div style={card}>
        <h2 style={h2}>آخر 12 أسبوعاً</h2>
        <div style={{ display: 'flex', gap: 14, fontSize: 12, color: C.muted, marginBottom: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: C.accent }} />من السوق</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: C.soft }} />بقية طلبات الويب</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 160, direction: 'ltr' }} role="img" aria-label="طلبات الويب أسبوعياً، وحصة السوق منها">
          {data.weekly.map((w) => {
            const rest = w.webOrders - w.souqOrders;
            return (
              <div key={w.weekStart} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}
                title={`أسبوع ${shortDate(w.weekStart)}: ${n(w.souqOrders)} من السوق من أصل ${n(w.webOrders)}`}>
                <span style={{ fontSize: 11, color: C.muted }}>{w.webOrders ? n(w.webOrders) : ''}</span>
                <div style={{ width: '100%', maxWidth: 24, display: 'flex', flexDirection: 'column', gap: w.souqOrders && rest ? 2 : 0 }}>
                  {rest > 0 && <div style={{ height: (rest / weekMax) * 120, background: C.soft, borderRadius: w.souqOrders ? '4px 4px 0 0' : '4px 4px 0 0' }} />}
                  {w.souqOrders > 0 && <div style={{ height: (w.souqOrders / weekMax) * 120, background: C.accent, borderRadius: rest ? 0 : '4px 4px 0 0' }} />}
                </div>
                <div style={{ height: 1, width: '100%', background: C.border }} />
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 6, direction: 'ltr', marginTop: 4 }}>
          {data.weekly.map((w, i) => (
            <span key={w.weekStart} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: C.muted }}>
              {i % 2 === 0 ? shortDate(w.weekStart) : ''}
            </span>
          ))}
        </div>
      </div>

      <div style={card}>
        <h2 style={h2}>حسب النشاط · آخر {n(data.windowDays)} يوماً</h2>
        {data.businesses.length === 0 ? (
          <p style={{ color: C.muted, margin: 0 }}>لا طلبات ويب في هذه المدة.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
              <thead>
                <tr style={{ color: C.muted, textAlign: 'start' }}>
                  <th style={{ textAlign: 'start', padding: '8px 6px' }}>النشاط</th>
                  <th style={{ textAlign: 'start', padding: '8px 6px' }}>طلبات من السوق</th>
                  <th style={{ textAlign: 'start', padding: '8px 6px' }}>مبيعاتها</th>
                  <th style={{ textAlign: 'start', padding: '8px 6px' }}>كل طلبات الويب</th>
                  <th style={{ textAlign: 'start', padding: '8px 6px' }}>الحصة</th>
                </tr>
              </thead>
              <tbody>
                {data.businesses.map((b) => (
                  <tr key={b.id} style={{ borderTop: `1px solid ${C.border}`, color: C.text }}>
                    <td style={{ padding: '8px 6px' }}>
                      <a href={`/admin/${b.type === 'store' ? 'stores' : 'restaurants'}/${b.id}`} style={{ color: C.accent, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {b.name} <IoOpenOutline aria-hidden />
                      </a>
                      <div style={{ color: C.muted, fontSize: 12 }}>{b.type === 'store' ? 'متجر' : 'مطعم'} · {b.slug}</div>
                    </td>
                    <td style={{ padding: '8px 6px', fontWeight: 700 }}>{n(b.souqOrders)}</td>
                    <td style={{ padding: '8px 6px' }}>{b.souqSales ? formatPrice(b.souqSales, b.currency) : '—'}</td>
                    <td style={{ padding: '8px 6px' }}>{n(b.webOrders)}</td>
                    <td style={{ padding: '8px 6px' }}>{b.webOrders ? `${Math.round((b.souqOrders / b.webOrders) * 100).toLocaleString('ar-SY-u-nu-latn')}٪` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={card}>
        <h2 style={h2}>زبائن طلبوا من أكثر من نشاط في يوم واحد</h2>
        {data.multiBusinessDays.length === 0 ? (
          <p style={{ color: C.muted, margin: 0 }}>لم يحدث في آخر {n(data.windowDays)} يوماً.</p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
            {(showAllMulti ? data.multiBusinessDays : data.multiBusinessDays.slice(0, 10)).map((m) => (
              <li key={`${m.day}-${m.phoneTail}-${m.businesses.join()}`} style={{ color: C.text, fontSize: 13.5 }}>
                {shortDate(m.day)} · هاتف ينتهي بـ {m.phoneTail} · {m.businesses.join('، ')}
                {m.viaSouq && <span style={{ color: C.green, fontWeight: 700 }}> · عبر السوق</span>}
              </li>
            ))}
          </ul>
        )}
        {data.multiBusinessDays.length > 10 && (
          <button
            onClick={() => setShowAllMulti((v) => !v)}
            style={{ marginTop: 10, padding: '6px 12px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontFamily: 'inherit', cursor: 'pointer' }}
          >
            {showAllMulti ? 'عرض أقل' : `عرض الكل (${n(data.multiBusinessDays.length)})`}
          </button>
        )}
      </div>
    </div>
  );
};

export default AdminSouq;
