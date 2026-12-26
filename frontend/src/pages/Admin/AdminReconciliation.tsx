// frontend/src/pages/Admin/AdminReconciliation.tsx
//
// ============================================================
// دفتر مطابقة التحصيل — شاشة المشرف.
//
// **المشكلة التي تحلّها:** المشرف يفتح محفظته فيرى حوالاتٍ واصلة بأسماء لا
// تطابق أسماء الحسابات، ومعه في اللوحة طابور طلبات ترقية. وبلا شاشةٍ تربط
// الاثنين يبقى الربط بالذاكرة — وهو ما يفشل فيه التحصيل اليدوي فعلاً، لا
// اليدويّة نفسها.
//
// **وهي للعرض فقط:** لا زرّ تفعيل هنا عن قصد. التفعيل يبقى في شاشة
// «طلبات الترقية» وحدها (`approveUpgrade` في الخادم)، فلا يوجد مسارٌ ثانٍ
// يُخالف الأول أو يتجاوزه. هذه الشاشة تجهّز للمشرف ما يحتاجه ليقرّر:
//   • ما يجب أن يصل (طابور معلّق بمبالغه ومراجعه وأعماره)
//   • ما وصل فعلاً (اشتراكات مسجَّلة بمبالغها وطرق دفعها)
//   • وربط الاثنين بالمرجع المكتوب في ملاحظة الحوالة
// ============================================================

import React, { useCallback, useEffect, useState } from 'react';
import api from '../../services/api';
import Loader from '../../components/common/Loader';
import toast from 'react-hot-toast';
import { formatPrice } from '../../utils/currency';
import {
  IoRefresh,
  IoSearch,
  IoCopyOutline,
  IoCheckmarkCircle,
  IoAlertCircleOutline,
  IoTime,
  IoCashOutline,
  IoReceiptOutline,
  IoHourglassOutline
} from 'react-icons/io5';

const C = {
  bg: '#F4F7F4',
  card: '#FFFFFF',
  surf: '#F1F5F2',
  accent: '#084835',
  text: '#10231B',
  muted: '#5F736A',
  border: 'rgba(8,72,53,0.15)',
  red: '#D64545',
  blue: '#2563EB',
  yellow: '#B7791F',
  green: '#15803D'
};

interface ReconciliationBusiness {
  type: string | null;
  id: string | null;
  name: string | null;
}

interface PendingPayment {
  requestId: string;
  reference: string | null;
  business: ReconciliationBusiness;
  contactName: string | null;
  contactPhone: string | null;
  requestedPlanName: string | null;
  months: number | null;
  amountRequested: number | null;
  paymentClaimedAt: string | null;
  requestedAt: string;
  ageDays: number;
}

interface CollectionRow {
  subscriptionId: string;
  reference: string | null;
  business: ReconciliationBusiness;
  planName: string;
  months: number;
  totalPaid: number;
  paymentMethod: string;
  status: string;
  endDate: string;
  createdAt: string;
}

interface Summary {
  windowDays: number;
  collected: {
    count: number;
    totalPaid: number;
    totalMonths: number;
    byMethod: Array<{ method: string; count: number; totalPaid: number }>;
  };
  pending: { count: number; totalRequested: number; claimedCount: number };
  recorded: { withAmount: number; withoutAmount: number };
}

/**
 * يقرأ النمط نفسه المستعمل في بقيّة صفحات الأدمن
 * (`response?.data?.data || response?.data || response`) — فعميل الـAPI هنا
 * يختلف عن `services/api/client.ts` في شكل ما يُعيد، وهذا الاحتياط يغطّي
 * الحالتين بلا أن نعتمد على أيّهما.
 */
const unwrap = (response: any) => response?.data?.data || response?.data || response;

const AdminReconciliation: React.FC = () => {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [pending, setPending] = useState<PendingPayment[]>([]);
  const [recent, setRecent] = useState<CollectionRow[]>([]);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [reference, setReference] = useState('');
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [looking, setLooking] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const response: any = await api.get('/subscriptions/admin/reconciliation', { days, limit: 100 });
      const data = unwrap(response) || {};
      setSummary(data.summary || null);
      setPending(Array.isArray(data.pending) ? data.pending : []);
      setRecent(Array.isArray(data.recent) ? data.recent : []);
    } catch (error) {
      console.error('Error fetching reconciliation:', error);
      toast.error('تعذّر تحميل دفتر المطابقة');
      setSummary(null);
      setPending([]);
      setRecent([]);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const runLookup = async () => {
    const value = reference.trim();
    if (!value) {
      toast.error('الصق المرجع المكتوب في ملاحظة الحوالة');
      return;
    }
    setLooking(true);
    setLookupResult(null);
    try {
      const response: any = await api.get('/subscriptions/admin/reconciliation/lookup', { reference: value });
      setLookupResult(unwrap(response));
    } catch (error: any) {
      const message = error?.response?.data?.error || 'لا طلب ولا اشتراك بهذا المرجع';
      toast.error(message);
      setLookupResult({ notFound: true, message });
    } finally {
      setLooking(false);
    }
  };

  const copyReference = async (value: string | null) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success('نُسخ المرجع');
    } catch {
      toast.error('تعذّر النسخ — انسخه يدوياً');
    }
  };

  const cardStyle: React.CSSProperties = {
    background: C.card,
    border: `1px solid ${C.border}`,
    borderRadius: 14,
    padding: 18
  };

  const thStyle: React.CSSProperties = {
    textAlign: 'right',
    padding: '10px 12px',
    fontSize: 12,
    color: C.muted,
    fontWeight: 600,
    whiteSpace: 'nowrap'
  };

  const tdStyle: React.CSSProperties = {
    padding: '12px',
    fontSize: 13,
    color: C.text,
    borderTop: `1px solid ${C.border}`,
    verticalAlign: 'middle'
  };

  const StatCard: React.FC<{ title: string; value: string; note?: string; tone?: string; icon: React.ElementType }> = ({
    title,
    value,
    note,
    tone = C.accent,
    icon: Icon
  }) => (
    <div style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted, fontSize: 12, marginBottom: 8 }}>
        <Icon size={16} style={{ color: tone }} />
        {title}
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, color: tone }}>{value}</div>
      {note && <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>{note}</div>}
    </div>
  );

  return (
    <div style={{ background: C.bg, minHeight: '100vh', padding: '28px 24px', fontFamily: 'Cairo, sans-serif' }} dir="rtl">
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        {/* الرأس */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 22, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: C.text }}>دفتر مطابقة التحصيل</h1>
            <p style={{ margin: '6px 0 0', color: C.muted, fontSize: 13, maxWidth: 640, lineHeight: 1.8 }}>
              طابِق الحوالات الواصلة إلى المحفظة بما في السجلّ — <b>بالمرجع</b> لا بالذاكرة.
              التفعيل يتم من شاشة «طلبات الترقية»، وهذه الشاشة للعرض فقط.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              style={{
                padding: '10px 14px', borderRadius: 10, border: `1px solid ${C.border}`,
                background: C.card, color: C.text, fontSize: 13, fontFamily: 'inherit'
              }}
            >
              <option value={7}>آخر ٧ أيام</option>
              <option value={30}>آخر ٣٠ يوماً</option>
              <option value={90}>آخر ٩٠ يوماً</option>
              <option value={365}>آخر سنة</option>
            </select>
            <button
              onClick={fetchAll}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px', borderRadius: 10,
                border: 'none', background: C.accent, color: '#fff', fontSize: 13, fontWeight: 700,
                cursor: 'pointer', fontFamily: 'inherit'
              }}
            >
              <IoRefresh size={16} /> تحديث
            </button>
          </div>
        </div>

        {loading ? (
          <Loader />
        ) : (
          <>
            {/* الخلاصة */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 22 }}>
              <StatCard
                title={`المُحصَّل (آخر ${summary?.windowDays ?? days} يوماً)`}
                value={formatPrice(summary?.collected?.totalPaid ?? 0, 'SYP')}
                note={`${summary?.collected?.count ?? 0} اشتراكاً · ${summary?.collected?.totalMonths ?? 0} شهراً`}
                icon={IoCashOutline}
              />
              <StatCard
                title="معلّق بانتظار التحصيل"
                value={String(summary?.pending?.count ?? 0)}
                note={`المطلوب ${formatPrice(summary?.pending?.totalRequested ?? 0, 'SYP')}`}
                tone={C.yellow}
                icon={IoHourglassOutline}
              />
              <StatCard
                title="أعلن أنه حوّل"
                value={String(summary?.pending?.claimedCount ?? 0)}
                note="أولوية مراجعة: المال قد يكون وصل وينتظر تفعيلاً"
                tone={C.blue}
                icon={IoAlertCircleOutline}
              />
              <StatCard
                title="صفوف بلا مبلغ مسجَّل"
                value={String(summary?.recorded?.withoutAmount ?? 0)}
                note="اشتراكات سُجّلت قبل إصلاح التسجيل (totalPaid = 0) — راجعها يدوياً"
                tone={(summary?.recorded?.withoutAmount ?? 0) > 0 ? C.red : C.green}
                icon={IoReceiptOutline}
              />
            </div>

            {/* توزيع طرق الدفع */}
            {!!summary?.collected?.byMethod?.length && (
              <div style={{ ...cardStyle, marginBottom: 22 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 12 }}>التحصيل حسب طريقة الدفع</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {summary.collected.byMethod.map((m) => (
                    <div key={m.method} style={{ background: C.surf, borderRadius: 10, padding: '10px 14px', minWidth: 150 }}>
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>{m.method}</div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: C.accent }}>{formatPrice(m.totalPaid, 'SYP')}</div>
                      <div style={{ fontSize: 11, color: C.muted }}>{m.count} اشتراكاً</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* البحث بالمرجع */}
            <div style={{ ...cardStyle, marginBottom: 22 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: C.text, marginBottom: 6 }}>ابحث بالمرجع</div>
              <p style={{ margin: '0 0 14px', fontSize: 12, color: C.muted, lineHeight: 1.8 }}>
                افتح كشف محفظتك، وانسخ المرجع المكتوب في ملاحظة الحوالة (يبدأ بـ <b>SS-</b>)، والصقه هنا.
                المقارنة تتجاهل حالة الأحرف والشرطات، فتاجرٌ كتبه بيده بأي شكل يجده.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && runLookup()}
                  placeholder="SS-XXXXXXXX"
                  style={{
                    flex: '1 1 260px', padding: '11px 14px', borderRadius: 10,
                    border: `1px solid ${C.border}`, background: C.surf, color: C.text,
                    fontSize: 14, fontFamily: 'inherit', outline: 'none', direction: 'ltr'
                  }}
                />
                <button
                  onClick={runLookup}
                  disabled={looking}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, padding: '11px 20px', borderRadius: 10,
                    border: 'none', background: C.accent, color: '#fff', fontSize: 13, fontWeight: 700,
                    cursor: looking ? 'wait' : 'pointer', fontFamily: 'inherit', opacity: looking ? 0.7 : 1
                  }}
                >
                  <IoSearch size={16} /> {looking ? 'يبحث…' : 'ابحث'}
                </button>
              </div>

              {lookupResult && !lookupResult.notFound && (
                <div style={{ marginTop: 16, background: C.surf, borderRadius: 12, padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.green, fontWeight: 700, fontSize: 14, marginBottom: 10 }}>
                    <IoCheckmarkCircle size={18} /> وُجد
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, fontSize: 13 }}>
                    <div>
                      <div style={{ color: C.muted, fontSize: 11 }}>النشاط</div>
                      <div style={{ fontWeight: 700 }}>{lookupResult.business?.name || '—'}</div>
                    </div>
                    <div>
                      <div style={{ color: C.muted, fontSize: 11 }}>الخطة المطلوبة</div>
                      <div style={{ fontWeight: 700 }}>{lookupResult.requestedPlanName || lookupResult.planName || '—'}</div>
                    </div>
                    <div>
                      <div style={{ color: C.muted, fontSize: 11 }}>المدّة</div>
                      <div style={{ fontWeight: 700 }}>{lookupResult.months ?? 1} شهراً</div>
                    </div>
                    <div>
                      <div style={{ color: C.muted, fontSize: 11 }}>المطلوب</div>
                      <div style={{ fontWeight: 700, color: C.accent }}>
                        {formatPrice(lookupResult.amountRequested ?? lookupResult.totalPaid ?? 0, 'SYP')}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: C.muted, fontSize: 11 }}>الحالة</div>
                      <div style={{ fontWeight: 700 }}>{lookupResult.status || '—'}</div>
                    </div>
                  </div>
                  <p style={{ margin: '12px 0 0', fontSize: 12, color: C.muted, lineHeight: 1.8 }}>
                    للتفعيل: افتح <b>طلبات الترقية</b> ووافق على الطلب، مع تمرير المبلغ المقبوض فعلاً والمرجع.
                  </p>
                </div>
              )}

              {lookupResult?.notFound && (
                <div style={{ marginTop: 16, background: 'rgba(214,69,69,0.08)', borderRadius: 12, padding: 14, fontSize: 13, color: C.red }}>
                  {lookupResult.message}
                </div>
              )}
            </div>

            {/* طابور الانتظار */}
            <div style={{ ...cardStyle, marginBottom: 22, padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '16px 18px', borderBottom: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>طابور الانتظار ({pending.length})</div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>
                  مرتَّبٌ بـ«أعلن أنه حوّل» أوّلاً — فالمال قد يكون وصل وينتظر تفعيلاً.
                </div>
              </div>
              {pending.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: C.muted, fontSize: 13 }}>لا طلبات معلّقة</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>المرجع</th>
                        <th style={thStyle}>النشاط</th>
                        <th style={thStyle}>التواصل</th>
                        <th style={thStyle}>الخطة</th>
                        <th style={thStyle}>المدّة</th>
                        <th style={thStyle}>المطلوب</th>
                        <th style={thStyle}>العمر</th>
                        <th style={thStyle}>الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pending.map((p) => (
                        <tr key={p.requestId}>
                          <td style={{ ...tdStyle, direction: 'ltr', fontFamily: 'monospace', fontSize: 12 }}>
                            <span
                              onClick={() => copyReference(p.reference)}
                              title="انسخ"
                              style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, color: C.accent }}
                            >
                              {p.reference || '—'} {p.reference && <IoCopyOutline size={13} />}
                            </span>
                          </td>
                          <td style={tdStyle}>{p.business?.name || '—'}</td>
                          <td style={tdStyle}>
                            {p.contactName || '—'}
                            {p.contactPhone ? <div style={{ color: C.muted, fontSize: 11 }}><bdi>{p.contactPhone}</bdi></div> : null}
                          </td>
                          <td style={tdStyle}>{p.requestedPlanName || '—'}</td>
                          <td style={tdStyle}>{p.months ?? 1}</td>
                          <td style={{ ...tdStyle, fontWeight: 700, color: C.accent }}>
                            {formatPrice(p.amountRequested ?? 0, 'SYP')}
                          </td>
                          <td style={{ ...tdStyle, color: p.ageDays > 7 ? C.red : C.muted }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <IoTime size={13} /> {p.ageDays} يوم
                            </span>
                          </td>
                          <td style={tdStyle}>
                            {p.paymentClaimedAt ? (
                              <span style={{ background: 'rgba(37,99,235,0.12)', color: C.blue, borderRadius: 8, padding: '4px 9px', fontSize: 11, fontWeight: 700 }}>
                                أعلن أنه حوّل
                              </span>
                            ) : (
                              <span style={{ background: C.surf, color: C.muted, borderRadius: 8, padding: '4px 9px', fontSize: 11 }}>
                                بانتظار الدفع
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* آخر التحصيلات */}
            <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '16px 18px', borderBottom: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>آخر التحصيلات ({recent.length})</div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>اشتراكات مسجَّلة في النافذة الزمنية — طابِقها بحوالات المحفظة.</div>
              </div>
              {recent.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: C.muted, fontSize: 13 }}>لا تحصيلات في هذه النافذة</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>المرجع</th>
                        <th style={thStyle}>النشاط</th>
                        <th style={thStyle}>الخطة</th>
                        <th style={thStyle}>المدّة</th>
                        <th style={thStyle}>المقبوض</th>
                        <th style={thStyle}>الطريقة</th>
                        <th style={thStyle}>ينتهي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((r) => (
                        <tr key={r.subscriptionId}>
                          <td style={{ ...tdStyle, direction: 'ltr', fontFamily: 'monospace', fontSize: 12 }}>
                            {r.reference || <span style={{ color: C.red }}>بلا مرجع</span>}
                          </td>
                          <td style={tdStyle}>{r.business?.name || '—'}</td>
                          <td style={tdStyle}>{r.planName}</td>
                          <td style={tdStyle}>{r.months}</td>
                          <td style={{ ...tdStyle, fontWeight: 700, color: r.totalPaid > 0 ? C.accent : C.red }}>
                            {formatPrice(r.totalPaid, 'SYP')}
                          </td>
                          <td style={tdStyle}>{r.paymentMethod}</td>
                          <td style={{ ...tdStyle, color: C.muted, fontSize: 12 }}>
                            {r.endDate ? new Date(r.endDate).toLocaleDateString('ar-SY-u-nu-latn') : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AdminReconciliation;
