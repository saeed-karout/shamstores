// frontend/src/components/storefront/ProductGridCard.tsx
//
// بطاقة منتج في شبكة المتجر — بثلاثة نماذج يختارها التاجر.
//
// لماذا شبكة لا قائمة كواجهة المطعم: الزبون في المطعم يعرف ما يريد تقريباً
// ويقرأ الأسماء بحثاً عن صنف؛ وفي المتجر **يتصفّح بعينه**. القائمة الأفقية
// تعطي الصورة ثُمن المساحة، وهي أهمّ ما في المنتج. الشبكة تعطيها الصدارة.
//
// عمودان على الجوال لا واحد ولا ثلاثة: عمود واحد يُخفي المقارنة بين
// منتجين (والمقارنة هي فعل التسوّق نفسه)، وثلاثة تُصغّر الصورة حتى تصير
// بلا فائدة على شاشة ٣٧٥ بكسل.
//
// **النماذج الثلاثة اختلافُ هيكل لا اختلاف قياس:**
//   • `standard` — صورة مربّعة ثمّ نصّ تحتها. الأوضح للأسماء الطويلة.
//   • `overlay`  — النصّ فوق الصورة بتدرّج. أجمل للصور القوية، وأخطر على
//                  النصّ الطويل؛ ولذلك يُقصّ إلى سطرٍ واحد فيه.
//   • `compact`  — صورة بنسبة ٤:٣ ونصّ مضغوط، لعرض منتجاتٍ أكثر في الشاشة.
//
// أمّا الاستدارات والظلال والحشوات فمن رموز `sd` — يبدّلها التاجر من
// لوحته فتتبدّل هنا بلا سطرٍ يُكتب.

import React from 'react';
import { IoHeart, IoHeartOutline, IoAddOutline, IoBagHandleOutline } from 'react-icons/io5';
import { sf } from '@/utils/storefrontTheme';
import { sd } from '@/utils/storefrontDesign';
import { useDesign } from '@/utils/storefrontDesignContext';
import { getImageUrl, sizedImage, cardSrcSet } from '@/utils/imageHelpers';
import { formatPrice } from '@/utils/currency';
import type { CurrencyInput } from '@/utils/currency';
import { getVisualBadges } from '@/utils/catalogBadges';
import QuantityStepper from './QuantityStepper';
import OldSypHint from './OldSypHint';
import { useT } from '@/i18n/storefront';

export interface StorefrontProduct {
  id: string;
  name: string;
  description?: string;
  price: number;
  originalPrice?: number | null;
  image?: string;
  images?: string[] | string | null;
  stock?: number | null;
  trackStock?: boolean | null;
  isPopular?: boolean | null;
  ordersCount?: number | null;
  createdAt?: string;
  badges?: any;
  /** يحسبه الخادم — المتجر يتتبّع مخزونه دائماً، والمطعم لما يختاره */
  soldOut?: boolean | null;
  /** «قريباً»: يُعرض بلا زرّ شراء — وفي صفحته «أعلمني حين يتوفّر» */
  comingSoon?: boolean | null;
  availableAt?: string | null;
  options?: unknown;
}

interface Props {
  product: StorefrontProduct;
  currency?: CurrencyInput;
  quantityInCart?: number;
  onAdd: (product: StorefrontProduct) => void;
  onQuantityChange: (product: StorefrontProduct, next: number) => void;
  onOpen?: (product: StorefrontProduct) => void;
  /**
   * رابط صفحة المنتج.
   *
   * **لماذا رابطٌ حقيقيّ لا `onClick` وحده:** زاحف جوجل يتبع `<a href>` ولا
   * يضغط `div`. فكانت صفحات المنتجات موجودة في التطبيق وغير مفهرسة —
   * ونبّه تقرير Lighthouse: «لا يمكن الزحف إلى الروابط».
   *
   * ويكسب الزبون معه ما يتوقّعه من أي متجر: فتحٌ في لسانٍ جديد، ونسخُ
   * الرابط، وزرُّ الرجوع.
   */
  href?: string;
  isFavorite?: boolean;
  onToggleFavorite?: (product: StorefrontProduct) => void;
}

/**
 * نقرةٌ تفتح النافذة السريعة — إلا حين يقصد الزبون لساناً جديداً.
 *
 * `preventDefault` بلا شرطٍ يكسر Ctrl+نقر والنقر الأوسط، وهما ما يفعله من
 * يقارن منتجين. فالمفاتيح تُفحص أوّلاً ويُترك المتصفّح يتصرّف.
 */
const openInPlace = (event: React.MouseEvent, handler?: () => void): void => {
  // الاسم داخل بطاقةٍ قابلة للنقر: بلا هذا تصل النقرة إلى الاثنين فتُفتح الصفحة
  // مرّتين، ويعيد «رجوع» المنتجَ نفسه بدل المتجر
  event.stopPropagation();
  if (!handler) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (event.button !== 0) return;
  event.preventDefault();
  handler();
};

// شاراتٌ بيضاء زجاجية فوق الصورة — تُقرأ على أيّ صورةٍ فاتحة أو داكنة؛
// والحسم وحده أحمر صريح لأنه أوّل ما يبحث عنه المتسوّق
const BADGE_TONE: Record<string, { bg: string; color: string }> = {
  discount: { bg: '#E5484D', color: '#fff' },
  trending: { bg: 'rgba(255,255,255,0.92)', color: '#B45309' },
  new: { bg: 'rgba(255,255,255,0.92)', color: '#0C7A55' }
};

/**
 * هل نفد المنتج؟
 *
 * النفاد يُعرض ولا يُخفى: منتج يختفي فجأة يجعل الزبون يظنّ الخطأ في عينه.
 *
 * الخادم يحسم الجواب في `soldOut`. وحين يغيب (حمولةٌ من منفذٍ قديم) يُشتقّ
 * بحذر: `trackStock` صريحٌ للمطعم، ومنتج المتجر بلا الحقل متتبَّعٌ دائماً
 * فرقمُه حجّة. أمّا صنفٌ بلا `trackStock` ولا رقم فمتوفّر — `null` يعني
 * «لا يُتتبَّع» لا «صفر».
 */
export const isSoldOut = (product: StorefrontProduct): boolean => {
  if (product.comingSoon) return false;
  if (typeof product.soldOut === 'boolean') return product.soldOut;
  if (product.trackStock === false) return false;
  if (product.trackStock === true) return (product.stock ?? 0) <= 0;
  return typeof product.stock === 'number' && product.stock <= 0;
};

/** أول صورة صالحة: المنتجات الجديدة تحفظ مصفوفة، والقديمة حقلاً مفرداً */
const coverImage = (product: StorefrontProduct): string | null => {
  const { images, image } = product;
  if (Array.isArray(images) && images.length > 0) return images[0];
  if (typeof images === 'string' && images.trim()) {
    try {
      const parsed = JSON.parse(images);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed[0];
    } catch {
      return images;
    }
  }
  // `imageUrl` آخرُ ملجأ: منتجٌ بصورةٍ في هذا الحقل وحده كان يظهر بلا صورة
  return image || (product as { imageUrl?: string | null }).imageUrl || null;
};

const productColorValues = (raw: unknown): Array<{ label: string; labelEn?: string; hex?: string }> => {
  let groups = raw;
  if (typeof groups === 'string') {
    try {
      groups = JSON.parse(groups);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(groups)) return [];
  const colorGroup = groups.find((group) => group && /color|لون/i.test(String(group.name || '')));
  return Array.isArray(colorGroup?.values)
    ? colorGroup.values.filter((value: any) => typeof value?.label === 'string')
    : [];
};

/**
 * شارة «Sold out» — بالإنجليزية في الواجهتين عمداً.
 *
 * كلمةٌ واحدة يعرفها المتسوّق من كل متجرٍ عالميّ، وتُقرأ في لمحة كعلامةٍ لا
 * كجملة. وتحتها نصٌّ مخفيّ بلغة الواجهة لقارئات الشاشة.
 */
export const SoldOutTag: React.FC<{
  placement?: 'top' | 'bottom' | 'center';
  label?: string;
  /** `lg` لصفحة المنتج حيث الصورة بعرض العمود */
  size?: 'sm' | 'lg';
  /** `soon` = «Coming soon» بنفسجيّة لمنتجٍ لم يُطرح بعد */
  variant?: 'sold' | 'soon';
}> = ({ placement = 'bottom', label, size = 'sm', variant = 'sold' }) => (
  <span
    lang="en"
    dir="ltr"
    style={{
      position: 'absolute',
      zIndex: 2,
      // الوسط بإحداثياتٍ مادّية: `insetInlineStart` مع `translate` ينقلب
      // اتجاهه بين العربية والإنجليزية فتنزاح الشارة عن الوسط في إحداهما
      ...(placement === 'center' ? { left: '50%', transform: 'translate(-50%, -50%)' } : { insetInlineStart: 8 }),
      ...(placement === 'top' ? { top: 8 } : placement === 'bottom' ? { bottom: 8 } : { top: '50%' }),
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      padding: size === 'lg' ? '9px 18px 9px 15px' : '5px 10px 5px 9px',
      borderRadius: 999,
      background: variant === 'soon' ? 'rgba(91, 33, 182, 0.88)' : 'rgba(17, 20, 18, 0.78)',
      color: '#fff',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: size === 'lg' ? 13.5 : 10.5,
      fontWeight: 800,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      boxShadow: '0 4px 14px rgba(0,0,0,0.18)',
      backdropFilter: 'blur(6px)',
      WebkitBackdropFilter: 'blur(6px)',
      pointerEvents: 'none',
      whiteSpace: 'nowrap'
    }}
  >
    <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 999, background: variant === 'soon' ? '#CDEF7C' : '#FF6B6B' }} />
    {variant === 'soon' ? 'Coming soon' : 'Sold out'}
    {label && <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{label}</span>}
  </span>
);

const ProductGridCard: React.FC<Props> = ({
  product,
  currency = 'SYP',
  quantityInCart = 0,
  onAdd,
  onQuantityChange,
  onOpen,
  href,
  isFavorite,
  onToggleFavorite
}) => {
  const { t } = useT();
  const { card: variant } = useDesign();
  const outOfStock = isSoldOut(product);
  const comingSoon = product.comingSoon === true;
  // شارة الحسم على منتجٍ نافد وعدٌ لا يُصرف — تُترك الشارة الوحيدة المفيدة
  const badges = outOfStock ? [] : getVisualBadges(product).slice(0, 2);
  const cover = coverImage(product);
  const colorValues = productColorValues(product.options);
  // النسخة الصغيرة تكفي بطاقةً عرضها مئتا بكسل — الكبيرة تُنزَّل بلا أن
  // يظهر منها شيء إضافي
  const src = cover ? getImageUrl(sizedImage(cover, 'sm')) : null;

  const hasDiscount = badges.some((b) => b.key === 'discount');
  const original = Number(product.originalPrice || 0);

  const isOverlay = variant === 'overlay';
  const isCompact = variant === 'compact';

  // نسبة الصورة: مربّع للقياسي وللغطاء، و٤:٣ للمضغوط ليدخل صفٌّ أطول
  const aspect = isCompact ? '75%' : '100%';

  const title = (
    <a
      href={href || undefined}
      onClick={(e) => openInPlace(e, onOpen ? () => onOpen(product) : undefined)}
      style={{ color: 'inherit', textDecoration: 'none', cursor: onOpen || href ? 'pointer' : 'default' }}
    >
      {product.name}
    </a>
  );

  const price = (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          color: isOverlay ? '#fff' : sf.accent,
          fontWeight: 900,
          fontSize: isCompact ? 13.5 : 15,
          whiteSpace: 'nowrap',
          fontVariantNumeric: 'tabular-nums'
        }}
      >
        {formatPrice(product.price, currency)}
      </div>
      {hasDiscount && original > product.price && (
        <div
          style={{
            color: isOverlay ? 'rgba(255,255,255,0.72)' : sf.muted,
            fontSize: 11.5,
            textDecoration: 'line-through',
            fontVariantNumeric: 'tabular-nums'
          }}
        >
          {formatPrice(original, currency)}
        </div>
      )}
      {/* بعد المشطوب لا بينه وبين السعر: السعران الحاليّ والسابق يُقرآن معاً */}
      <OldSypHint amount={product.price} currency={currency} color={isOverlay ? 'rgba(255,255,255,0.72)' : undefined} />
    </div>
  );

  const addControl = outOfStock || comingSoon ? null : quantityInCart > 0 ? (
    <QuantityStepper
      value={quantityInCart}
      onChange={(next) => onQuantityChange(product, next)}
      size="sm"
      removeAtMin
      ariaLabel={`كمية ${product.name}`}
    />
  ) : (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onAdd(product);
      }}
      aria-label={`أضف ${product.name} إلى السلة`}
      style={{
        width: 38,
        height: 38,
        minWidth: 38,
        // الاستدارة من رمز الأزرار: القالب «الجريء» يجعلها دائرة كاملة
        // والقالب «البسيط» مربّعاً مستدير الأركان قليلاً
        borderRadius: sd.rButton,
        border: 'none',
        background: sf.accent,
        color: sf.onAccent,
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        flexShrink: 0,
        boxShadow: isOverlay ? sd.shadowPop : `0 6px 14px ${sf.shadow}`
      }}
    >
      <IoAddOutline size={20} />
    </button>
  );

  return (
    <article
      className="sf-lift"
      style={{
        background: isOverlay ? sf.surface : sf.card,
        border: `${sd.borderW} solid ${sf.border}`,
        borderRadius: sd.rCard,
        boxShadow: sd.shadowCard,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative'
      }}
    >
      {/* الصورة */}
      <div
        role={onOpen ? 'button' : undefined}
        tabIndex={onOpen ? 0 : undefined}
        onClick={() => onOpen?.(product)}
        onKeyDown={(e) => {
          if (onOpen && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpen(product);
          }
        }}
        style={{
          // نسبةٌ ثابتة لا ارتفاع تابع للصورة.
          //
          // صور التجّار مختلفة الأبعاد، وبلا قالب موحّد تتفاوت ارتفاعات
          // البطاقات فتتكسّر الشبكة. و`padding-top` لا `aspect-ratio`
          // وحدها: المتصفحات القديمة تتجاهل الأخيرة فينهار الصندوق إلى
          // ارتفاع الصورة الطبيعي — وهو بالضبط ما نتجنّبه.
          position: 'relative',
          width: '100%',
          paddingTop: isOverlay ? '128%' : aspect,
          height: 0,
          overflow: 'hidden',
          // الصورة تأخذ استدارتها الخاصّة في النموذج القياسي والمضغوط،
          // وفي نموذج الغطاء تملأ البطاقة فترث استدارتها منها
          borderRadius: isOverlay ? 0 : `calc(${sd.rCard} - ${sd.borderW}) calc(${sd.rCard} - ${sd.borderW}) 0 0`,
          background: sf.surface,
          cursor: onOpen ? 'pointer' : 'default'
        }}
      >
        {src ? (
          <img
            src={src}
            srcSet={cardSrcSet(cover)}
            sizes="(max-width: 640px) 50vw, 300px"
            alt={product.name}
            loading="lazy"
            decoding="async"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
              // النافد بألوانٍ مطفأة لا بحجابٍ أسود: الزبون يرى المنتج
              // فيعرف ما فاته، ويفهم من الإطفاء أنه غير متاح الآن
              filter: outOfStock ? 'saturate(50%)' : undefined
            }}
          />
        ) : (
          // بلا صورة: لون المتجر الخفيف وأيقونة حقيبة — مربّعٌ رماديّ بأيقونة
          // «صورة مكسورة» كان يقول للزبون إن شيئاً تعطّل
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              color: sf.accent,
              background: `radial-gradient(120% 90% at 30% 15%, ${sf.card}, transparent 60%), ${sf.accentSoft}`
            }}
          >
            <IoBagHandleOutline size={40} style={{ opacity: 0.5 }} />
          </div>
        )}

        {/* الشارات */}
        <div
          style={{
            position: 'absolute',
            top: 8,
            insetInlineStart: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            alignItems: 'flex-start'
          }}
        >
          {badges.map((badge) => {
            const tone = BADGE_TONE[badge.tone] || BADGE_TONE.new;
            return (
              <span
                key={badge.key}
                style={{
                  background: tone.bg,
                  color: tone.color,
                  borderRadius: sd.rChip,
                  padding: '3px 9px',
                  fontSize: 11,
                  fontWeight: 800,
                  boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
                  backdropFilter: 'blur(6px)'
                }}
              >
                {t(badge.label)}
              </span>
            );
          })}
        </div>

        {onToggleFavorite && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(product);
            }}
            aria-label={isFavorite ? `إزالة ${product.name} من المفضلة` : `إضافة ${product.name} إلى المفضلة`}
            aria-pressed={!!isFavorite}
            style={{
              position: 'absolute',
              top: 8,
              insetInlineEnd: 8,
              width: 34,
              height: 34,
              // القلب يبقى دائرةً في كل القوالب: زرٌّ أيقونيّ مربّع في
              // زاوية صورة يقرأ كأنه جزءٌ منها لا عنصر تحكّم
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.92)',
              color: isFavorite ? '#E5484D' : '#1F2A24',
              boxShadow: '0 2px 10px rgba(0,0,0,0.14)',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              backdropFilter: 'blur(4px)'
            }}
          >
            {isFavorite ? <IoHeart size={16} /> : <IoHeartOutline size={16} />}
          </button>
        )}

        {outOfStock && <SoldOutTag placement={isOverlay ? 'top' : 'bottom'} />}
        {comingSoon && <SoldOutTag placement={isOverlay ? 'top' : 'bottom'} variant="soon" label={t('قريباً')} />}

        {/* نموذج الغطاء: النصّ داخل الصورة على تدرّج.
            التدرّج ليس زينة — نصٌّ أبيض على صورةٍ فاتحة لا يُقرأ، وهو
            يضمن التباين أيّاً كانت صورة التاجر. */}
        {isOverlay && (
          <div
            style={{
              position: 'absolute',
              insetInline: 0,
              bottom: 0,
              padding: `26px ${sd.padCard} ${sd.padCard}`,
              background: 'linear-gradient(to top, rgba(0,0,0,0.86) 0%, rgba(0,0,0,0.55) 52%, transparent 100%)',
              display: 'flex',
              flexDirection: 'column',
              gap: 7
            }}
          >
            <h3
              style={{
                color: '#fff',
                fontSize: 13.5,
                fontWeight: 700,
                margin: 0,
                lineHeight: 1.5,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden'
              }}
              title={product.name}
            >
              {title}
            </h3>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
              {price}
              <div
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
              >
                {addControl}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* النصّ تحت الصورة — للنموذجين الآخرين */}
      {!isOverlay && (
        <div
          style={{
            padding: `calc(${sd.padCard} - 2px) ${sd.padCard} ${sd.padCard}`,
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            gap: 6
          }}
        >
          {/* **العنوان رابطٌ حقيقيّ لا الصورة.** زرّ المفضّلة داخل كتلة
              الصورة، وتعشيق `button` في `a` غير صالح ويكسر قارئات الشاشة.
              ورابطٌ واحد في البطاقة يكفي الزاحف. */}
          <h3
            style={{
              color: sf.text,
              fontSize: isCompact ? 13 : 14,
              fontWeight: 700,
              margin: 0,
              lineHeight: 1.55,
              // سطران بالضبط: سطر واحد يبتر أسماء المنتجات الطويلة الشائعة،
              // وبلا حدّ تتفاوت ارتفاعات البطاقات
              display: '-webkit-box',
              WebkitLineClamp: isCompact ? 1 : 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden'
            }}
            title={product.name}
          >
            {title}
          </h3>

          {colorValues.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              {colorValues.slice(0, 4).map((value, index) => (
                <span
                  key={`${value.label}-${index}`}
                  title={value.labelEn ? `${value.label} · ${value.labelEn}` : value.label}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: sf.muted, fontSize: 10.5 }}
                >
                  {value.hex && (
                    <span
                      aria-hidden="true"
                      style={{ width: 12, height: 12, borderRadius: '50%', flexShrink: 0, background: value.hex, border: `1px solid ${sf.border}` }}
                    />
                  )}
                  {value.label}
                </span>
              ))}
              {colorValues.length > 4 && <span style={{ color: sf.muted, fontSize: 10.5 }}>+{colorValues.length - 4}</span>}
            </div>
          )}

          <div
            style={{
              marginTop: 'auto',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: 8
            }}
          >
            {price}
            <div
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
            >
              {addControl}
            </div>
          </div>
        </div>
      )}
    </article>
  );
};

export default ProductGridCard;
