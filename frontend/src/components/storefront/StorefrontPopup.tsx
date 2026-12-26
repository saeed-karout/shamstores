// frontend/src/components/storefront/StorefrontPopup.tsx
//
// نافذة العرض التي يراها الزبون حين يفتح المتجر: صورة وعنوان، وكوبونٌ إن
// ربطه التاجر بها، وزرّان — «طبّق» و«تخطٍّ».
//
// **لا تُزعج.** تظهر بعد مهلةٍ يحدّدها التاجر (ثلاث ثوانٍ افتراضياً) لا لحظة
// التحميل، ومرّةً بحسب اختياره: كل زيارة، أو مرّةً في اليوم، أو مرّةً واحدة.
// والذاكرة في المتصفّح نفسه — لا حساب ولا خادم.
//
// **الكوبون من الخادم لا من التاجر.** الخادم يُخفي النافذة إن انتهى كوبونها
// أو عُطّل، ويرفق نوع الخصم وقيمته — فلا يُوعد الزبون بخصمٍ لا يُطبَّق.

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IoClose, IoTicketOutline, IoCopyOutline, IoCheckmark } from 'react-icons/io5';
import toast from 'react-hot-toast';
import { readThenRefresh } from '@/services/storefrontData';
import { getImageUrl } from '@/utils/imageHelpers';
import { formatPrice, CurrencyInput } from '@/utils/currency';
import { sf } from '@/utils/storefrontTheme';
import { sd } from '@/utils/storefrontDesign';
import { useT } from '@/i18n/storefront';

export interface PopupCoupon {
  code: string;
  discountType: string;
  discountValue: number;
  minOrderAmount?: number | null;
  endDate?: string | null;
}

interface PopupSection {
  id: string;
  sectionType: string;
  isActive: boolean;
  sortOrder: number;
  title?: string | null;
  titleEn?: string | null;
  description?: string | null;
  descriptionEn?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
  couponCode?: string | null;
  ctaLabel?: string | null;
  ctaLabelEn?: string | null;
  showEvery?: 'visit' | 'day' | 'once' | null;
  delaySeconds?: number | null;
  coupon?: PopupCoupon;
  updatedAt?: string;
}

interface Props {
  businessId?: string;
  businessType: 'store' | 'restaurant';
  currency?: CurrencyInput;
  /** يضع الكود في سلّة الزبون. غيابه يعني أن الزرّ ينسخ الكود فقط */
  onApplyCoupon?: (code: string) => void;
}

const DAY = 24 * 60 * 60 * 1000;
// المفتاح يحمل تاريخ آخر تعديل: نافذةٌ عدّلها التاجر تُعرض من جديد
const seenKey = (p: PopupSection) => `sf-popup:${p.id}:${p.updatedAt || ''}`;

const shouldShow = (p: PopupSection): boolean => {
  try {
    const every = p.showEvery || 'visit';
    if (every === 'visit') return !sessionStorage.getItem(seenKey(p));
    const at = Number(localStorage.getItem(seenKey(p)) || 0);
    if (!at) return true;
    return every === 'day' ? Date.now() - at > DAY : false;
  } catch {
    return true;
  }
};

const markSeen = (p: PopupSection) => {
  try {
    if ((p.showEvery || 'visit') === 'visit') sessionStorage.setItem(seenKey(p), '1');
    else localStorage.setItem(seenKey(p), String(Date.now()));
  } catch {
    /* وضع التصفّح الخاص: تظهر مرّة في كل فتح، لا ضرر */
  }
};

export const couponLabel = (c: PopupCoupon, currency?: CurrencyInput, lang: 'ar' | 'en' = 'ar') =>
  c.discountType === 'percentage'
    ? lang === 'en'
      ? `${c.discountValue}% off`
      : `خصم ${c.discountValue}%`
    : lang === 'en'
      ? `${formatPrice(c.discountValue, currency)} off`
      : `خصم ${formatPrice(c.discountValue, currency)}`;

const StorefrontPopup: React.FC<Props> = ({ businessId, businessType, currency, onApplyCoupon }) => {
  const { t, lang } = useT();
  const [popup, setPopup] = useState<PopupSection | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const chosen = useRef(false);

  useEffect(() => {
    if (!businessId) return;
    // الطلب نفسه الذي تقرؤه أقسام التسويق — من الذاكرة لا طلبٌ ثانٍ
    return readThenRefresh(`/marketing/public?businessType=${businessType}&businessId=${businessId}`, {
      freshFor: 60_000,
      onData: (data: any) => {
        if (chosen.current) return;
        const next = ((data?.sections || []) as PopupSection[])
          .filter((s) => s.sectionType === 'popup' && s.isActive)
          .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
          .find(shouldShow);
        if (next) {
          chosen.current = true;
          setPopup(next);
        }
      },
      onError: () => {}
    });
  }, [businessId, businessType]);

  useEffect(() => {
    if (!popup) return;
    const delay = Math.min(Math.max(popup.delaySeconds ?? 3, 0), 60) * 1000;
    const id = window.setTimeout(() => {
      setOpen(true);
      markSeen(popup);
    }, delay);
    return () => window.clearTimeout(id);
  }, [popup]);

  useEffect(() => {
    if (!open) return;
    primaryRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!popup || !open) return null;

  const pick = (ar?: string | null, en?: string | null) => (lang === 'en' && en) || ar || en || '';
  const title = pick(popup.title, popup.titleEn);
  const description = pick(popup.description, popup.descriptionEn);
  const coupon = popup.coupon;
  const link = popup.linkUrl || '';

  const copyCode = async () => {
    if (!coupon) return;
    try {
      await navigator.clipboard.writeText(coupon.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* متصفّحٌ يمنع النسخ: الكود ظاهرٌ على الشاشة */
    }
  };

  const cta =
    pick(popup.ctaLabel, popup.ctaLabelEn) ||
    (coupon ? (onApplyCoupon ? t('طبّق الخصم') : t('انسخ الكود')) : link ? t('تسوّق الآن') : t('حسناً'));

  const act = async () => {
    if (coupon) {
      if (onApplyCoupon) onApplyCoupon(coupon.code);
      else {
        await copyCode();
        toast.success(t('نُسخ الكود — الصقه عند الطلب'));
      }
    }
    setOpen(false);
    if (link) {
      if (link.startsWith('/') || link.startsWith('#')) window.location.assign(link);
      else window.open(link, '_blank', 'noopener,noreferrer');
    }
  };

  const image = popup.imageUrl ? getImageUrl(popup.imageUrl) : '';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || t('عرض خاص')}
      dir={lang === 'en' ? 'ltr' : 'rtl'}
      onClick={() => setOpen(false)}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1450, // فوق شريط تثبيت التطبيق (1400) وتحت نافذته الكاملة (1500)
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
        background: 'rgba(0,0,0,0.55)',
        backdropFilter: 'blur(3px)',
        fontFamily: sf.font,
        animation: 'sfPopFade .22s ease-out'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 400,
          maxHeight: 'calc(100vh - 36px)',
          overflowY: 'auto',
          background: sf.card,
          color: sf.text,
          borderRadius: sd.rSheet,
          border: `${sd.borderW} solid ${sf.border}`,
          boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
          animation: 'sfPopIn .28s cubic-bezier(.2,.9,.3,1.2)'
        }}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={t('إغلاق')}
          style={{
            position: 'absolute',
            top: 10,
            insetInlineEnd: 10,
            zIndex: 1,
            width: 34,
            height: 34,
            borderRadius: 999,
            border: 'none',
            display: 'grid',
            placeItems: 'center',
            background: image ? 'rgba(0,0,0,0.45)' : sf.surface,
            color: image ? '#fff' : sf.text,
            cursor: 'pointer'
          }}
        >
          <IoClose size={19} />
        </button>

        {image && (
          <img
            src={image}
            alt=""
            style={{ display: 'block', width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', background: sf.surface }}
          />
        )}

        <div style={{ padding: '20px 20px 18px', textAlign: 'center' }}>
          {coupon && (
            <span
              style={{
                display: 'inline-block',
                marginBottom: 10,
                padding: '4px 12px',
                borderRadius: 999,
                background: sf.accentSoft,
                color: sf.accent,
                fontSize: 13,
                fontWeight: 800
              }}
            >
              {couponLabel(coupon, currency, lang)}
            </span>
          )}
          {title && <h2 style={{ margin: '0 0 6px', fontSize: 21, fontWeight: 800, lineHeight: 1.35 }}>{title}</h2>}
          {description && (
            <p style={{ margin: 0, color: sf.muted, fontSize: 14.5, lineHeight: 1.75, whiteSpace: 'pre-line' }}>{description}</p>
          )}

          {coupon && (
            <button
              type="button"
              onClick={copyCode}
              title={t('نسخ')}
              style={{
                marginTop: 14,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '11px 14px',
                borderRadius: sd.rInput,
                border: `1.5px dashed ${sf.accent}`,
                background: sf.surface,
                color: sf.text,
                fontFamily: 'inherit',
                cursor: 'pointer'
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <IoTicketOutline size={18} style={{ color: sf.accent }} />
                <b dir="ltr" style={{ fontSize: 17, letterSpacing: 1.5 }}>{coupon.code}</b>
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: sf.muted, fontSize: 12.5 }}>
                {copied ? <IoCheckmark size={15} /> : <IoCopyOutline size={15} />}
                {copied ? t('تم النسخ') : t('نسخ')}
              </span>
            </button>
          )}
          {coupon?.minOrderAmount ? (
            <p style={{ margin: '8px 0 0', color: sf.muted, fontSize: 12.5 }}>
              {t('على الطلبات من')} {formatPrice(coupon.minOrderAmount, currency)}
            </p>
          ) : null}

          <button
            ref={primaryRef}
            type="button"
            onClick={act}
            style={{
              marginTop: 16,
              width: '100%',
              minHeight: 48,
              borderRadius: sd.rButton,
              border: 'none',
              background: sf.accent,
              color: sf.onAccent,
              fontSize: 16,
              fontWeight: 800,
              fontFamily: 'inherit',
              cursor: 'pointer'
            }}
          >
            {cta}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            style={{
              marginTop: 6,
              width: '100%',
              minHeight: 40,
              border: 'none',
              background: 'transparent',
              color: sf.muted,
              fontSize: 14,
              fontFamily: 'inherit',
              cursor: 'pointer'
            }}
          >
            {t('تخطٍّ')}
          </button>
        </div>
      </div>
      <style>{`
        @keyframes sfPopFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes sfPopIn { from { opacity: 0; transform: translateY(14px) scale(.96) } to { opacity: 1; transform: none } }
        @media (prefers-reduced-motion: reduce) { [role="dialog"], [role="dialog"] > div { animation: none !important } }
      `}</style>
    </div>,
    document.body
  );
};

export default StorefrontPopup;
