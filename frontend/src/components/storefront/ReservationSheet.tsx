// frontend/src/components/storefront/ReservationSheet.tsx
//
// «احجز طاولة» في واجهة المطعم: لافتةٌ تفتح نموذجاً قصيراً. الحجز طلبٌ يؤكّده
// المطعم من لوحته ثمّ يراسل الزبون — لذا رسالة النجاح «وصل طلبك»، لا «تمّ الحجز».
// الخادم: POST /api/reservations/public (services/reservation.service.ts).

import React, { useMemo, useState } from 'react';
import { IoCalendarOutline } from 'react-icons/io5';
import toast from 'react-hot-toast';
import api from '@/services/api';
import BottomSheet from './BottomSheet';
import { sf } from '@/utils/storefrontTheme';
import { sd } from '@/utils/storefrontDesign';
import { useT } from '@/i18n/storefront';

export interface ReservationProgram {
  maxPartySize: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  note: string;
}

export const readReservations = (business: any): ReservationProgram | null => {
  const r = business?.reservations;
  return r && Number(r.maxPartySize) >= 1 ? r : null;
};

/** `YYYY-MM-DDTHH:mm` بالتوقيت المحلي — صيغة `datetime-local` */
const localInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const ReservationSheet: React.FC<{ restaurantId: string; program: ReservationProgram }> = ({ restaurantId, program }) => {
  const { lang } = useT();
  const en = lang === 'en';
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ customerName: '', customerPhone: '', partySize: 2, reservedAt: '', notes: '' });

  const { min, max } = useMemo(() => {
    const now = Date.now();
    return {
      min: localInput(new Date(now + program.minNoticeHours * 3600_000)),
      max: localInput(new Date(now + program.maxDaysAhead * 86400_000))
    };
  }, [program.minNoticeHours, program.maxDaysAhead, open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.reservedAt) {
      toast.error(en ? 'Pick a date and time' : 'اختر التاريخ والوقت');
      return;
    }
    setSending(true);
    try {
      await api.post('/reservations/public', {
        restaurantId,
        ...form,
        // الوقت المحلي للزبون إلى لحظةٍ مطلقة — الخادم يخزّن UTC
        reservedAt: new Date(form.reservedAt).toISOString()
      });
      setSent(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || (en ? 'Could not send the request' : 'تعذّر إرسال طلب الحجز'));
    } finally {
      setSending(false);
    }
  };

  const input: React.CSSProperties = {
    width: '100%', minHeight: 44, background: sf.card, border: `1px solid ${sf.border}`, borderRadius: sd.rButton,
    padding: '10px 12px', color: sf.text, fontSize: 15, fontFamily: 'inherit', boxSizing: 'border-box'
  };
  const label: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 700, color: sf.text, marginBottom: 6 };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSent(false);
          setOpen(true);
        }}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start', background: sf.accentSoft,
          border: `1px solid ${sf.border}`, borderRadius: sd.rCard, padding: '12px 14px', color: sf.text,
          fontFamily: 'inherit', cursor: 'pointer', margin: '12px 0'
        }}
      >
        <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: sd.rButton, background: sf.accent, color: sf.onAccent, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <IoCalendarOutline size={21} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 800 }}>{en ? 'Book a table' : 'احجز طاولة'}</span>
          <span style={{ display: 'block', fontSize: 12, color: sf.muted, lineHeight: 1.7 }}>
            {en ? 'Pick a time — the restaurant will confirm with you.' : 'اختر الموعد وعدد الأشخاص — ويؤكّد لك المطعم.'}
          </span>
        </span>
      </button>

      <BottomSheet open={open} onClose={() => setOpen(false)} title={en ? 'Book a table' : 'احجز طاولة'}>
        {sent ? (
          <div style={{ padding: '8px 4px 16px', textAlign: 'center', color: sf.text }}>
            <div style={{ fontSize: 36 }}>✅</div>
            <div style={{ fontWeight: 800, fontSize: 16, marginTop: 8 }}>
              {en ? 'Request sent' : 'وصل طلب الحجز'}
            </div>
            <div style={{ color: sf.muted, fontSize: 13.5, marginTop: 6, lineHeight: 1.8 }}>
              {en
                ? 'The restaurant will contact you on WhatsApp or by phone to confirm.'
                : 'سيتواصل معك المطعم على واتساب أو بالهاتف لتأكيد الحجز.'}
            </div>
          </div>
        ) : (
          <form onSubmit={submit} style={{ display: 'grid', gap: 12, padding: '4px 2px 12px' }}>
            {program.note && (
              <div style={{ fontSize: 13, color: sf.muted, background: sf.surface, borderRadius: sd.rButton, padding: '8px 10px' }}>
                {program.note}
              </div>
            )}
            <div>
              <label style={label} htmlFor="rs-name">{en ? 'Name' : 'الاسم'}</label>
              <input id="rs-name" required minLength={2} maxLength={100} style={input} value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })} autoComplete="name" />
            </div>
            <div>
              <label style={label} htmlFor="rs-phone">{en ? 'Phone' : 'رقم الهاتف'}</label>
              <input id="rs-phone" required type="tel" dir="ltr" inputMode="tel" placeholder="09xxxxxxxx" style={input}
                value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} autoComplete="tel" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
              <div>
                <label style={label} htmlFor="rs-size">{en ? 'Guests' : 'الأشخاص'}</label>
                <input id="rs-size" required type="number" min={1} max={program.maxPartySize} style={input} value={form.partySize}
                  onChange={(e) => setForm({ ...form, partySize: Number(e.target.value) })} />
              </div>
              <div>
                <label style={label} htmlFor="rs-when">{en ? 'Date & time' : 'التاريخ والوقت'}</label>
                <input id="rs-when" required type="datetime-local" min={min} max={max} style={input} value={form.reservedAt}
                  onChange={(e) => setForm({ ...form, reservedAt: e.target.value })} />
              </div>
            </div>
            <div>
              <label style={label} htmlFor="rs-notes">{en ? 'Notes (optional)' : 'ملاحظات (اختياري)'}</label>
              <input id="rs-notes" maxLength={500} style={input} value={form.notes}
                placeholder={en ? 'Birthday, outdoor seating…' : 'عيد ميلاد، جلسة خارجية…'}
                onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <button type="submit" disabled={sending}
              style={{
                minHeight: 48, borderRadius: sd.rButton, border: 'none', background: sf.accent, color: sf.onAccent,
                fontWeight: 800, fontSize: 15, fontFamily: 'inherit', cursor: sending ? 'wait' : 'pointer', opacity: sending ? 0.7 : 1
              }}>
              {sending ? (en ? 'Sending…' : 'جارٍ الإرسال…') : en ? 'Send booking request' : 'أرسل طلب الحجز'}
            </button>
          </form>
        )}
      </BottomSheet>
    </>
  );
};

export default ReservationSheet;
