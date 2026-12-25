// frontend/src/components/admin/SnowEffectCard.tsx
//
// مفتاح ثلج الشتاء للمنصّة كلها. بطاقةٌ مستقلّة لا حقلاً في القائمة: تُحفظ
// لحظة الضغط، وزرّ «حفظ الإعدادات» العامّ يعيد كتابة كل حقلٍ بقيمته القديمة.

import React, { useEffect, useState } from 'react';
import { IoSnowOutline } from 'react-icons/io5';
import toast from 'react-hot-toast';
import api from '@/services/api';

interface Palette {
  card: string; surf: string; accent: string;
  text: string; muted: string; border: string; red: string;
}

const SnowEffectCard: React.FC<{ colors: Palette }> = ({ colors: C }) => {
  /** `null`: لم تُعرف الحالة بعد — مفتاحٌ يعرض حالةً مخمَّنة يُضغط خطأً */
  const [snow, setSnow] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setFailed(false);
    try {
      const data: any = await api.get('/platform-settings/effects');
      if (typeof data?.snow !== 'boolean') throw new Error('unexpected response');
      setSnow(data.snow);
    } catch {
      setFailed(true);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggle = async () => {
    if (snow === null || saving) return;
    const next = !snow;
    setSaving(true);
    try {
      await api.put('/platform-settings/effects', { snow: next });
      setSnow(next);
      toast.success(next ? 'فُعّل الثلج على المنصة' : 'أُوقف الثلج عن المنصة كلها');
    } catch (error: any) {
      toast.error(error?.response?.data?.error || 'تعذّر حفظ الإعداد');
    } finally {
      setSaving(false);
    }
  };

  const disabled = snow === null || saving;

  return (
    <div
      style={{
        background: C.card, border: `1px solid ${C.border}`, borderRadius: 16,
        padding: 22, marginBottom: 20, display: 'flex', gap: 16, alignItems: 'center'
      }}
    >
      <IoSnowOutline size={24} style={{ color: C.accent, flexShrink: 0 }} aria-hidden="true" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2 id="snow-effect-title" style={{ color: C.text, fontSize: 17, fontWeight: 700, margin: '0 0 5px' }}>
          ثلج الشتاء
        </h2>
        <p style={{ color: C.muted, fontSize: 12.5, margin: 0, lineHeight: 1.85 }}>
          يتساقط على الصفحة الرئيسية وعلى واجهات كل المتاجر والمطاعم، من كانون الأول إلى شباط.
          التحكّم به لك وحدك، ويراه الزوّار خلال دقيقة عند فتح الصفحة.
        </p>
        <p role="status" style={{ color: failed ? C.red : C.text, fontSize: 13, fontWeight: 700, margin: '8px 0 0' }}>
          {failed ? (
            <>
              تعذّرت قراءة الحالة.{' '}
              <button
                type="button"
                onClick={load}
                style={{ background: 'none', border: 'none', padding: 0, color: C.accent, font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
              >
                إعادة المحاولة
              </button>
            </>
          ) : snow === null ? 'جارٍ القراءة…' : snow ? 'مفعّل' : 'متوقّف'}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={!!snow}
        aria-labelledby="snow-effect-title"
        onClick={toggle}
        disabled={disabled}
        style={{
          position: 'relative', width: 60, height: 32, flexShrink: 0, borderRadius: 999,
          border: `1px solid ${snow ? C.accent : C.border}`, background: snow ? C.accent : C.surf,
          cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1, transition: 'background 0.2s'
        }}
      >
        <span
          style={{
            position: 'absolute', top: 3, left: snow ? 31 : 3, width: 24, height: 24, borderRadius: '50%',
            background: 'rgb(var(--c-card))', boxShadow: '0 1px 4px rgba(var(--c-shadow), 0.35)', transition: 'left 0.2s'
          }}
        />
      </button>
    </div>
  );
};

export default SnowEffectCard;
