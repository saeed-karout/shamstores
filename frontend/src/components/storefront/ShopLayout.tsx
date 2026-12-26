// frontend/src/components/storefront/ShopLayout.tsx
//
// هيكل واجهة **المتجر** — مختلف عمداً عن هيكل واجهة المطعم، ومتجاوب من
// الجوال إلى اللابتوب.
//
// القائمة الرقمية والمتجر منتجان مختلفان، ومن يفتح الاثنين يجب أن يرى
// الفرق قبل أن يقرأ كلمة. الاختلاف ليس زخرفة: كل شكل يخدم سلوكاً مختلفاً.
//
//   • المطعم: غلاف كبير وبطاقة هوية عائمة تحته. الزبون جالس على طاولة
//     ويريد أن يطمئن أنه في المكان الصحيح ثم يقرأ الأسماء.
//
//   • المتجر: شريط علوي **دائم** فيه البحث والحساب والمفضلة والسلة، ثم
//     بانر، ثم الأقسام. المتسوّق يبحث ويقفز بين الأقسام مراراً، ويعود
//     إلى ما أعجبه — فإخفاء أيٍّ من هذه خلف تمرير يكلّفه حركة كل مرة.
//
// والتجاوب هنا **تصاعدي**: ما يظهر على الجوال هو الحدّ الأدنى، وتُضاف
// على اللابتوب عناصر لا تتّسع للجوال — حقل بحث كامل، وشريط أقسام نصّي،
// وأسماء مع الأيقونات. لا العكس: تصميم لابتوب يُقلَّص ينتهي بأزرار
// متلاصقة لا تُنقر بإبهام.

import React, { useEffect, useState } from 'react';
import {
  IoSearchOutline,
  IoBagHandleOutline,
  IoHeartOutline,
  IoPersonOutline,
  IoCallOutline,
  IoLogoWhatsapp,
  IoLocationOutline,
  IoArrowUp
} from 'react-icons/io5';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { sf, sfBrandGradient, sfBrandPattern } from '@/utils/storefrontTheme';
import { getImageUrl, sizedImage } from '@/utils/imageHelpers';
import { sd } from '@/utils/storefrontDesign';
import { useDesign } from '@/utils/storefrontDesignContext';
import { useT } from '@/i18n/storefront';
import { IconAction, ScrollTopButton, useScrolledPast } from './ShopShellParts';
import BoutiqueShell from './shells/BoutiqueShell';
import ShowcaseShell from './shells/ShowcaseShell';
import LandingShell from './shells/LandingShell';
import { StorefrontNetworkBar, SaveDataFooterToggle } from './NetworkBar';
import { useStorefrontSaveData } from '@/utils/saveData';
import VerifiedBadge from './VerifiedBadge';
import BusinessStatusIndicators from './BusinessStatusIndicators';
import type { BusinessStatusInput } from '@/utils/businessStatus';
import { toWaNumber } from '../../utils/whatsapp';

export interface ShopCategoryTile {
  id: string;
  name: string;
  image?: string | null;
  count?: number;
}

export interface ShopBranchLink {
  id: string;
  name: string;
  url?: string;
  isCurrent?: boolean;
}

export interface ShopLayoutProps {
  name: string;
  openingHours?: BusinessStatusInput['openingHours'];
  deliverySettings?: BusinessStatusInput['deliverySettings'];
  timezone?: string | null;
  /** «تاجر موثّق» — تحقّقت المنصّة من هويته. الشارة بجانب الاسم الكبير لا
   *  في سطر الرأس الضيّق: هناك يقصّها «…» مع الأسماء الطويلة */
  verified?: boolean;
  description?: string;
  logo?: string;
  coverImage?: string;
  phone?: string;
  whatsapp?: string;
  address?: string;

  /** فروع التاجر — إخفاؤها يقطع الطريق بين فرعين لنفس المتجر */
  branches?: ShopBranchLink[];

  categories?: ShopCategoryTile[];
  activeCategory?: string;
  onCategorySelect?: (id: string) => void;

  cartCount?: number;
  onCartClick?: () => void;

  favoritesCount?: number;
  onFavoritesClick?: () => void;

  onAccountClick?: () => void;
  accountLabel?: string;

  /**
   * عنصر يُعرض في الرأس قبل أيقونات الحساب — مبدّل العملة اليوم.
   *
   * منفذٌ لا خاصّية مخصّصة: الرأس ملك الصفحة، وحقنُ كل إضافة جديدة كخاصّية
   * مستقلّة يجعل توقيع المكوّن يتضخّم بلا داعٍ.
   */
  headerExtra?: React.ReactNode;

  /** البحث: نص الحقل يُدار من الصفحة كي يبقى مصدر واحد للحقيقة */
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  onSearchOpen?: () => void;

  /**
   * صفوفٌ معنونة لصفحة البداية — يعرضها هيكل «صفحة أقسام» وحده.
   *
   * **لماذا تمرّ عبر الهيكل ولا تُرسم في الصفحة:** الصفحة تعرف المنتجات
   * والهيكل يعرف كيف تُرتَّب. ولو رسمتها الصفحة لاحتاجت أن تعرف أي قالبٍ
   * مختار — وهو بالضبط ما يُفترض أن يخفيه الهيكل عنها.
   *
   * وتُترك فارغة عند البحث أو اختيار قسم: الزبون حينها يريد قائمةً كاملة
   * لا صفحة عرضٍ منسّقة.
   */
  homeSections?: Array<{
    key: string;
    title: string;
    items: any[];
    onViewAll?: () => void;
  }>;

  /** كيف تُرسم بطاقة المنتج — الصفحة تملك المعالجات فتبقى عندها */
  renderProduct?: (product: any) => React.ReactNode;

  children: React.ReactNode;
  statusIndicators?: React.ReactNode;
  footer?: React.ReactNode;
}

const ClassicShell: React.FC<ShopLayoutProps> = ({
  name,
  verified = false,
  description,
  logo,
  coverImage,
  phone,
  whatsapp,
  address,
  branches = [],
  categories = [],
  activeCategory,
  onCategorySelect,
  cartCount = 0,
  onCartClick,
  favoritesCount = 0,
  onFavoritesClick,
  onAccountClick,
  accountLabel = 'حسابي',
  headerExtra,
  searchValue = '',
  onSearchChange,
  onSearchOpen,
  children,
  statusIndicators,
  footer
}) => {
  const { t } = useT();
  // الخطّاف المشترك بدل نسخةٍ محلّية: النسخة هنا كانت تخنق بـrAF، وهو
  // موقوفٌ في صفحةٍ محجوبة فتبقى رايته مرفوعة ويُهمَل كل تمريرٍ بعدها
  const showScrollTop = useScrolledPast(700);

  const contacts = [
    phone ? { key: 'phone', icon: <IoCallOutline size={14} />, label: 'اتصال', href: `tel:${phone}` } : null,
    toWaNumber(whatsapp)
      ? {
          key: 'whatsapp',
          icon: <IoLogoWhatsapp size={14} />,
          label: 'واتساب',
          href: `https://wa.me/${toWaNumber(whatsapp)}`
        }
      : null
  ].filter(Boolean) as Array<{ key: string; icon: React.ReactNode; label: string; href: string }>;

  /**
   * نموذج الشريط — ثلاثة أشكال لسلوكٍ واحد.
   *
   * الالتصاق بأعلى الشاشة (`sticky`) لا يتغيّر في أيٍّ منها: زرّ السلّة
   * والبحث يجب أن يبقيا في المتناول مهما نزل الزبون. المتغيّر شكله فقط.
   */
  const { nav } = useDesign();
  const floating = nav === 'floating';
  const minimalNav = nav === 'minimal';

  return (
    <div style={{ background: sf.bg, minHeight: '100vh', fontFamily: sf.font, color: sf.text }} dir="rtl">
      {/* ===== شريط علوي دائم ===== */}
      <header
        style={{
          position: 'sticky',
          top: floating ? 10 : 0,
          zIndex: 40,
          // «عائم» يبتعد عن الحافّة ويحمل ظلّاً؛ و«بسيط» يتخلّى عن الحدّ
          // ويكتفي بالتمويه؛ و«صلب» هو الشريط الملتصق المعتاد
          // زجاجيّ: المحتوى يمرّ خلفه بلونٍ مطفأ بدل أن يقطعه شريطٌ صلب
          background: sf.overlay,
          borderBottom: minimalNav || floating ? 'none' : `${sd.borderW} solid ${sf.border}`,
          borderRadius: floating ? sd.rCard : 0,
          boxShadow: floating ? sd.shadowPop : 'none',
          margin: floating ? '10px 10px 0' : 0,
          border: floating ? `${sd.borderW} solid ${sf.border}` : undefined,
          backdropFilter: 'saturate(170%) blur(18px)',
          WebkitBackdropFilter: 'saturate(170%) blur(18px)'
        }}
      >
        <div
          className="shop-shell"
          style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 60, paddingBlock: 8 }}
        >
          {logo ? (
            <img
              src={getImageUrl(sizedImage(logo, 'sm'))}
              alt=""
              width={36}
              height={36}
              style={{ borderRadius: sd.rImage, objectFit: 'cover', flexShrink: 0, background: sf.surface }}
            />
          ) : (
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: sd.rImage,
                background: sf.accent,
                color: sf.onAccent,
                display: 'grid',
                placeItems: 'center',
                fontWeight: 900,
                flexShrink: 0
              }}
            >
              {name?.[0] || 'م'}
            </div>
          )}

        
          {/* حقل بحث كامل — لابتوب. الكتابة مباشرةً بلا لوح وسيط. */}
          <div className="shop-search-full" style={{ flex: 1, minWidth: 0, position: 'relative' }}>
            <IoSearchOutline
              size={17}
              style={{
                position: 'absolute',
                insetInlineStart: 14,
                top: '50%',
                transform: 'translateY(-50%)',
                color: sf.muted,
                pointerEvents: 'none'
              }}
            />
            <input
              value={searchValue}
              onChange={(e) => onSearchChange?.(e.target.value)}
              placeholder={t('ابحث في المنتجات…')}
              aria-label={t('ابحث في المنتجات')}
              style={{
                width: '100%',
                minHeight: 42,
                padding: '0 40px',
                borderRadius: 999,
                border: `1px solid ${sf.border}`,
                background: sf.surface,
                color: sf.text,
                fontSize: 13.5,
                fontFamily: 'inherit',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* اسم المتجر يملأ الصفّ الأوّل على الجوال — حيث لا حقل بحث */}
          <div
            className="shop-only-narrow"
            style={{
              flex: 1,
              minWidth: 0,
              color: sf.text,
              fontSize: 14.5,
              fontWeight: 800,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {name}
          </div>

          {/* الحساب · المفضلة · السلة */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
            {/* اللغة والعملة زرٌّ واحد في مجموعة الأيقونات — في كل مقاس وكل
                قالب، فيجده الزبون حيث يجد السلّة */}
            {headerExtra}
            <IconAction icon={<IoPersonOutline size={19} />} label={accountLabel} onClick={onAccountClick} />
            <IconAction
              icon={<IoHeartOutline size={19} />}
              label={t('المفضلة')}
              badge={favoritesCount}
              onClick={onFavoritesClick}
            />
            <IconAction
              icon={<IoBagHandleOutline size={19} />}
              label={t('السلة')}
              badge={cartCount}
              onClick={onCartClick}
              emphasis
            />
          </div>
        </div>

        {/* ===== صفٌّ ثانٍ — جوال فقط =====
            حقل البحث لا يدخل الصفّ الأوّل على ٣٧٥ بكسل مع الشعار والأزرار،
            فيأخذ صفّاً كاملاً بعرضٍ حقيقيّ بدل ست وعشرين بكسل. */}
        <div
          className="shop-shell shop-header-row2"
          style={{ alignItems: 'center', gap: 8, paddingBottom: 9 }}
        >
          <button
            type="button"
            onClick={onSearchOpen}
            style={{
              display: 'flex',
              flex: 1,
              minWidth: 0,
              minHeight: 38,
              alignItems: 'center',
              gap: 7,
              padding: '0 12px',
              borderRadius: 999,
              border: `1px solid ${sf.border}`,
              background: sf.surface,
              color: sf.muted,
              fontSize: 12.5,
              fontFamily: 'inherit',
              cursor: 'pointer',
              textAlign: 'start',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis'
            }}
          >
            <IoSearchOutline size={16} style={{ flexShrink: 0 }} />
            {searchValue || t('ابحث في المنتجات…')}
          </button>
        </div>

        {/* شريط الأقسام النصّي — لابتوب فقط */}
        {categories.length > 0 && (
          <nav
            className="shop-navbar"
            aria-label={t('أقسام المتجر')}
            style={{ borderTop: `1px solid ${sf.border}` }}
          >
            <div
              className="shop-shell no-scrollbar"
              style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBlock: 4 }}
            >
              {categories.map((category) => {
                const active = activeCategory === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => onCategorySelect?.(category.id)}
                    aria-current={active ? 'true' : undefined}
                    style={{
                      flex: '0 0 auto',
                      padding: '9px 14px',
                      background: 'none',
                      border: 'none',
                      borderBottom: `2px solid ${active ? sf.accent : 'transparent'}`,
                      color: active ? sf.accent : sf.muted,
                      fontSize: 13,
                      fontWeight: active ? 800 : 600,
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {category.image && (
                      <img
                        src={getImageUrl(sizedImage(category.image, 'sm'))}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover', verticalAlign: 'middle', marginInlineEnd: 6 }}
                      />
                    )}
                    {category.name}
                    {typeof category.count === 'number' && (
                      <span style={{ color: sf.muted, fontWeight: 500, marginInlineStart: 5, fontSize: 11.5 }}>
                        {category.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* ===== البانر ===== */}
      {/* ملء العرض على الجوال، ومحتوًى مستدير على اللابتوب — الحشوة تُدار
          بالفئة لا بنمط ثابت، وإلا بقي البانر ملتصقاً بالحافتين هناك */}
      <div className="shop-shell shop-banner-wrap">
        <div
          className="shop-banner"
          style={{
            background: coverImage ? sf.surface : sfBrandGradient
          }}
        >
          {coverImage ? (
            <img
              src={getImageUrl(coverImage)}
              alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <div aria-hidden="true" style={sfBrandPattern as React.CSSProperties} />
          )}

          {/* حجاب متدرّج: النص فوق صورة تاجر مجهولة الألوان يحتاج أرضية */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: coverImage
                ? 'linear-gradient(to top, rgba(0,0,0,0.82) 4%, rgba(0,0,0,0.42) 48%, rgba(0,0,0,0.08) 100%)'
                : 'linear-gradient(to top, rgba(0,0,0,0.3) 0%, transparent 60%)'
            }}
          />

          <div style={{ position: 'absolute', insetInline: 0, bottom: 0, padding: 'clamp(16px, 3vw, 32px)' }}>
            <h1 style={{ margin: 0, fontSize: 'clamp(22px, 3.6vw, 38px)', fontWeight: 900, letterSpacing: '-0.01em', color: '#fff', textShadow: '0 2px 16px rgba(0,0,0,0.3)' }}>
              {name}
              {verified && <VerifiedBadge size={22} ring businessName={name} />}
            </h1>
            {description && (
              <p
                style={{
                  margin: '5px 0 0',
                  fontSize: 'clamp(12px, 1.4vw, 14px)',
                  color: 'rgba(255,255,255,0.87)',
                  lineHeight: 1.75,
                  maxWidth: 640,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden'
                }}
              >
                {description}
              </p>
            )}

            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 10 }}>
              {contacts.map((contact) => (
                <a
                  key={contact.key}
                  href={contact.href}
                  target={contact.key === 'whatsapp' ? '_blank' : undefined}
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 12px',
                    minHeight: 32,
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.16)',
                    border: '1px solid rgba(255,255,255,0.24)',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: 'none',
                    backdropFilter: 'blur(6px)'
                  }}
                >
                  {contact.icon}
                  {t(contact.label)}
                </a>
              ))}
              {address && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 12px',
                    minHeight: 32,
                    borderRadius: 999,
                    background: 'rgba(0,0,0,0.34)',
                    color: 'rgba(255,255,255,0.9)',
                    fontSize: 12,
                    maxWidth: 280,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  <IoLocationOutline size={13} style={{ flexShrink: 0 }} />
                  {address}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* الفروع */}
      {branches.length > 1 && (
        <div
          className="shop-shell no-scrollbar"
          style={{ display: 'flex', gap: 7, overflowX: 'auto', paddingTop: 12 }}
        >
          {branches.map((branch) => (
            <a
              key={branch.id}
              href={branch.url || '#'}
              aria-current={branch.isCurrent ? 'page' : undefined}
              style={{
                flex: '0 0 auto',
                padding: '6px 13px',
                minHeight: 32,
                display: 'inline-flex',
                alignItems: 'center',
                borderRadius: 999,
                border: `1px solid ${branch.isCurrent ? sf.accent : sf.border}`,
                background: branch.isCurrent ? sf.accent : sf.card,
                color: branch.isCurrent ? sf.onAccent : sf.muted,
                fontSize: 12,
                fontWeight: 700,
                textDecoration: 'none',
                whiteSpace: 'nowrap'
              }}
            >
              {branch.name}
            </a>
          ))}
        </div>
      )}

      {/* بلاطات الأقسام — جوال ولوح، تُستبدل بالشريط النصّي على اللابتوب */}
      {categories.length > 0 && (
        <nav
          className="shop-shell shop-tiles no-scrollbar"
          aria-label={t('أقسام المتجر')}
          style={{ gap: 12, overflowX: 'auto', paddingTop: 16, paddingBottom: 4 }}
        >
          {categories.map((category) => {
            const active = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => onCategorySelect?.(category.id)}
                aria-pressed={active}
                style={{
                  flex: '0 0 auto',
                  width: 74,
                  border: 'none',
                  background: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6
                }}
              >
                {/* دوائر كتطبيقات التسوّق: الصورة إن وُجدت، وإلا الحرف الأوّل
                    على لون المتجر الخفيف — لا مربّعاً فارغاً بحدٍّ رماديّ */}
                <span
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 999,
                    background: active ? sf.accent : sf.accentSoft,
                    boxShadow: active ? `0 0 0 3px ${sf.bg}, 0 0 0 5px ${sf.accent}` : 'none',
                    display: 'grid',
                    placeItems: 'center',
                    overflow: 'hidden',
                    color: active ? sf.onAccent : sf.accent,
                    fontWeight: 900,
                    fontSize: 22,
                    transition: 'box-shadow .2s ease, background .2s ease'
                  }}
                >
                  {category.image ? (
                    <img
                      src={getImageUrl(sizedImage(category.image, 'sm'))}
                      alt=""
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    category.name?.[0] || '•'
                  )}
                </span>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: active ? 800 : 600,
                    color: active ? sf.text : sf.muted,
                    textAlign: 'center',
                    lineHeight: 1.4,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden'
                  }}
                >
                  {category.name}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      <main className="shop-shell" style={{ paddingBlock: '10px 110px' }}>
        {statusIndicators}
        {children}
      </main>

      {footer}

      <ScrollTopButton show={showScrollTop} />
    </div>
  );
};

/**
 * الموزّع — يختار الهيكل الذي ضبطه التاجر.
 *
 * **غلافٌ رقيق لا شرط داخل الهيكل:** الهياكل الثلاثة تستدعي خطّافات
 * (`useState` للتمرير)، ورميُ `return` مبكّر داخل مكوّنٍ واحد بينها كان
 * يخالف ترتيب الخطّافات ويُسقط الصفحة عند تبديل القالب.
 *
 * والقالب المجهول يقع على الكلاسيكي: متجرٌ ضُبط بقيمةٍ من إصدارٍ لاحق لا
 * يُعرض فارغاً.
 */
const ShopLayout: React.FC<ShopLayoutProps> = (props) => {
  const { shell } = useDesign();
  // هنا لا في كل هيكل: الأربعة يرثون الشريط ووضع التوفير من مكانٍ واحد،
  // وتبدّل الوضع يعيد رسم الهيكل فتتبدّل صور الغلاف والشعار فوراً
  const saveData = useStorefrontSaveData();
  const Shell =
    shell === 'boutique' ? BoutiqueShell
      : shell === 'showcase' ? ShowcaseShell
      : shell === 'landing' ? LandingShell
      : ClassicShell;

  return (
    <>
      <StorefrontNetworkBar saveData={saveData} />
      {/* حركات framer-motion لا تمرّ بقاعدة CSS التي تُطفئ البقيّة */}
      <MotionConfig reducedMotion={saveData ? 'always' : 'never'}>
        <Shell
          {...props}
          statusIndicators={
            <div style={{ marginBottom: 14 }}>
              <BusinessStatusIndicators
                openingHours={props.openingHours}
                deliverySettings={props.deliverySettings}
                timezone={props.timezone}
                compact
              />
            </div>
          }
        />
      </MotionConfig>
      <SaveDataFooterToggle saveData={saveData} />
    </>
  );
};

export default ShopLayout;
