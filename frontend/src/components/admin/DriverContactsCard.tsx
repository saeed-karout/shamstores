// frontend/src/components/admin/DriverContactsCard.tsx
//
// أرقام الدعم التي يراها السائق حين يضغط SOS في تطبيقه. الترتيب هنا هو
// الترتيب عنده: من يُتّصل به أولاً يُكتب أولاً. رقم محلّه وأرقام الشرطة
// والإسعاف والإطفاء تُضاف بعدها تلقائياً.

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { IoAdd, IoArrowUp, IoCallOutline, IoTrashOutline } from 'react-icons/io5';
import api from '@/services/api';

interface Palette {
  card: string; surf: string; accent: string;
  text: string; muted: string; border: string; red: string;
}

interface Contact {
  label: string;
  phone: string;
  whatsapp: string;
  hint: string;
}

interface Saved {
  contacts: Array<Omit<Contact, 'whatsapp'> & { whatsapp: string | null }>;
  max: number;
}

const EMPTY: Contact = { label: '', phone: '', whatsapp: '', hint: '' };

const FIELDS: Array<{ key: keyof Contact; label: string; placeholder: string; tel?: boolean; max: number }> = [
  { key: 'label', label: 'الاسم', placeholder: 'دعم السائقين', max: 60 },
  { key: 'phone', label: 'رقم الاتصال', placeholder: '0933111222', tel: true, max: 24 },
  { key: 'whatsapp', label: 'واتساب (اختياري)', placeholder: '963933111222', tel: true, max: 24 },
  { key: 'hint', label: 'متى يتّصل به (اختياري)', placeholder: 'مشكلة مع زبون أو طلب', max: 80 }
];

const DriverContactsCard: React.FC<{ colors: Palette }> = ({ colors: C }) => {
  /** `null`: لم تصل بعد — الحفظ قبل وصولها يمحو أرقاماً لم يرها المدير */
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [max, setMax] = useState(10);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const apply = (data: Saved) => {
    setContacts(data.contacts.map((c) => ({ ...c, whatsapp: c.whatsapp || '' })));
    setMax(data.max);
  };

  const load = async () => {
    setFailed(false);
    try {
      apply(await api.get<Saved>('/platform-settings/driver-contacts'));
    } catch {
      setFailed(true);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    if (!contacts || saving) return;
    setSaving(true);
    try {
      apply(await api.put<Saved>('/platform-settings/driver-contacts', {
        // صفٌّ أُضيف ولم يُكتب فيه شيء ليس خطأً
        contacts: contacts.filter((c) => Object.values(c).some((v) => v.trim()))
      }));
      toast.success('حُفظت أرقام الدعم. يراها السائقون عند فتح SOS');
    } catch {
      /* رسالة الخادم يعرضها العميل */
    } finally {
      setSaving(false);
    }
  };

  const set = (i: number, key: keyof Contact, value: string) =>
    setContacts((list) => list && list.map((c, j) => (j === i ? { ...c, [key]: value } : c)));

  const moveUp = (i: number) =>
    setContacts((list) => {
      if (!list) return list;
      const next = [...list];
      [next[i - 1], next[i]] = [next[i], next[i - 1]];
      return next;
    });

  const iconButton: React.CSSProperties = {
    display: 'grid', placeItems: 'center', width: 40, height: 40, background: 'none',
    border: `1px solid ${C.border}`, borderRadius: 10, cursor: 'pointer'
  };

  return (
    <section
      style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 20, marginBottom: 24, display: 'grid', gap: 14 }}
      aria-busy={contacts === null && !failed}
    >
      <div>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: C.text, display: 'flex', alignItems: 'center', gap: 8 }}>
          <IoCallOutline color={C.red} size={22} /> أرقام SOS للسائقين
        </h2>
        <p style={{ margin: '4px 0 0', color: C.muted, fontSize: 13, lineHeight: 1.8 }}>
          تظهر للسائق بهذا الترتيب حين يضغط SOS في التطبيق. رقم محلّه وأرقام الشرطة والإسعاف والإطفاء تُضاف بعدها
          تلقائياً.
        </p>
      </div>

      {failed && (
        <div style={{ color: C.text, fontSize: 14 }}>
          تعذّر تحميل الأرقام.{' '}
          <button type="button" onClick={load} style={{ background: 'none', border: 0, color: C.accent, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
            أعد المحاولة
          </button>
        </div>
      )}

      {contacts?.length === 0 && (
        <p style={{ margin: 0, color: C.muted, fontSize: 13 }}>لا أرقام بعد. أضف رقماً ليجد السائق من يساعده.</p>
      )}

      {contacts?.map((contact, i) => (
        <div
          key={i}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, alignItems: 'end', background: C.surf, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12 }}
        >
          {FIELDS.map((f) => (
            <label key={f.key} style={{ display: 'grid', gap: 4, minWidth: 0 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: C.muted }}>{f.label}</span>
              <input
                value={contact[f.key]}
                onChange={(e) => set(i, f.key, e.target.value)}
                placeholder={f.placeholder}
                maxLength={f.max}
                dir={f.tel ? 'ltr' : undefined}
                inputMode={f.tel ? 'tel' : undefined}
                style={{ width: '100%', minHeight: 40, padding: '8px 12px', borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontFamily: 'inherit', fontSize: 14 }}
              />
            </label>
          ))}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => moveUp(i)} disabled={i === 0} aria-label={`ارفع الرقم ${i + 1}`} style={{ ...iconButton, color: C.text, opacity: i === 0 ? 0.35 : 1 }}>
              <IoArrowUp size={18} />
            </button>
            <button type="button" onClick={() => setContacts(contacts.filter((_, j) => j !== i))} aria-label={`احذف الرقم ${i + 1}`} style={{ ...iconButton, color: C.red }}>
              <IoTrashOutline size={18} />
            </button>
          </div>
        </div>
      ))}

      {contacts && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            onClick={() => setContacts([...contacts, EMPTY])}
            disabled={contacts.length >= max}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: C.surf, border: `1px dashed ${C.border}`, borderRadius: 10, padding: '10px 14px', color: C.accent, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            <IoAdd size={18} /> أضف رقماً
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            style={{ background: C.accent, color: 'rgb(var(--c-on-accent))', border: 0, borderRadius: 10, padding: '10px 20px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', opacity: saving ? 0.7 : 1 }}
          >
            {saving ? 'جارٍ الحفظ…' : 'احفظ الأرقام'}
          </button>
        </div>
      )}
    </section>
  );
};

export default DriverContactsCard;
