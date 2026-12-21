// frontend/src/pages/HomePage.tsx
//
// الموقع التسويقي — استقطاب التجّار. بهوية شام ستورز: الأخضر #084835،
// البنفسجي #C07CDF، وليمونيّ علامة S، بخطّي Cairo وInter.
//
// قاعدة المحتوى: لا شهادات عملاء ولا أرقام إنجاز مخترعة. الشاشات لقطاتٌ من
// متاجر العرض المنشورة ولوحتها، والأسعار و«باقة الانطلاق» تُقرأ حيّةً من
// الخادم — عرضٌ يوقفه المشرف يختفي من الصفحة دون تعديلها.
//
// التصميم هادئ عمداً: بطلٌ واحد داكن يعرض اللوحة الحقيقية مستقيمةً، ثم أقسامٌ
// فاتحة بإيقاعٍ واحد. الثقة تأتي من المنتج الظاهر لا من المؤثّرات.

import SnowLayer from '@/components/effects/snow/SnowLayer';
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  IoMenu, IoClose, IoArrowBack, IoCheckmarkCircle, IoShieldCheckmark,
  IoRestaurant, IoStorefront, IoArrowUp, IoWallet, IoChatbubbles, IoAdd, IoGrid, IoLogOut,
  IoOpenOutline, IoCube, IoGift, IoNotifications, IoGlobe, IoQrCode, IoLogoWhatsapp, IoPaperPlane, IoPhonePortrait, IoCash
} from 'react-icons/io5';
import type { IconType } from 'react-icons';
import { useAuth } from '@/hooks/useAuth';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import SocialLinks from '@/components/marketing/SocialLinks';
import solutions from '@/content/solutions.json';
import { hasPublishedGuides } from '@/content/guides/links.js';
import '@/styles/brand.css';
import '@/styles/home.css';
import '@/styles/dark-site.css';
import { BrandLogo, BrandMark } from '@/components/marketing/Brand';
import { PhoneShot, DeskImage } from '@/components/marketing/Shots';
import platform from '@/content/platform.json';
import FeatureBento from '@/components/marketing/FeatureBento';
import PricingSection, { type PublicPlan } from '@/components/marketing/PricingSection';
import { isLaunchPlan, launchPerks } from '@/utils/launchOffer';

// ===== ظهورٌ تدريجيّ عند التمرير =====
const useReveal = () => {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.ss-reveal:not(.is-in)'));
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((n) => n.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  });
};

// ===== المحتوى =====

const NAV = [
  { id: 'solutions', label: 'الحلول' },
  { id: 'templates', label: 'متاجر تجريبية' },
  { id: 'features', label: 'المميزات' },
  { id: 'pricing', label: 'الأسعار' },
  { id: 'faq', label: 'الأسئلة' }
];

/** شاشات لوحة متجر العرض «تك زون» — اللقطات في `public/images/showcase` */
const SCREENS = [
  { key: 'dashboard', label: 'الرئيسية', path: 'dashboard', text: 'مبيعات اليوم، والطلبات التي تنتظر تأكيدك، وما قارب على النفاد.' },
  { key: 'orders', label: 'الطلبات', path: 'store/orders', text: 'غيّر الحالة بضغطة، واطبع الفاتورة والبوليصة، وأرسل رابط التتبّع على واتساب.' },
  { key: 'pos', label: 'الكاشير', path: 'store/pos', text: 'بِع في محلّك من المخزون نفسه الذي يبيع منه متجرك.' },
  { key: 'customers', label: 'الزبائن', path: 'store/customers', text: 'من يعود، ومن انقطع، وكم أنفق كلّ واحد.' }
];

const FACTS: Array<{ icon: IconType; title: string; desc: string }> = [
  { icon: IoWallet, title: 'الدفع يصلك مباشرة', desc: 'شام كاش إلى محفظتك أو نقداً عند الاستلام، بلا عمولة على مبيعاتك' },
  { icon: IoCube, title: 'شحن بين المحافظات', desc: 'أجرة توصيل لكل محافظة، وتتبّع يراه الزبون من رابط واحد' },
  { icon: IoChatbubbles, title: 'عربيّ من الأساس', desc: 'الواجهة واللوحة والدعم بالعربية، والأسعار بالليرة' },
  { icon: IoShieldCheckmark, title: 'بياناتك ملكك', desc: 'صدّر منتجاتك وزبائنك متى شئت، بلا احتجاز' }
];

const demoUrl = (slug: string) => `https://${slug}.shamstores.com/`;

// متاجر العرض في البطل: مطعم ومقهى وأزياء وإلكترونيات وتجميل — صورٌ حقيقية
const HERO_DEMOS = platform.demos.map((d) => ({ ...d, host: `${d.slug}.shamstores.com` }));

const LAUNCH_STEPS = [
  { title: 'سجّل نشاطك مجاناً', desc: 'مطعماً أو متجراً، بلا بطاقة ائتمان. رابطك جاهز فوراً.' },
  { title: 'اطلب باقة الانطلاق', desc: 'من صفحة «الخطط» في لوحتك، بضغطة واحدة وبلا أي تحويل.' },
  { title: 'نفعّلها لك شهراً كاملاً', desc: 'بعد مراجعة الطلب تُفتح لك كل ميزات خطة الأعمال.' }
];

// ===== الصفحة =====

/** ما يستقرّ عليه ثلج الشتاء (يفعّله المشرف): نافذة اللوحة والبطاقات وأزرار البطل */
const SNOW_SURFACES = '.hp-window, .ss-card, .hp-hero .ss-btn, .hp-ph-main';

const HomePage: React.FC = () => {
  const { isAuthenticated, user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const [screen, setScreen] = useState(SCREENS[0]);
  // متجر العرض في الهاتف الأوسط — يتبدّل وحده حتى يختار الزائر واحداً
  const [demoIdx, setDemoIdx] = useState(0);
  const [demoPinned, setDemoPinned] = useState(false);
  useEffect(() => {
    if (demoPinned || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setDemoIdx((i) => (i + 1) % HERO_DEMOS.length), 4500);
    return () => window.clearInterval(id);
  }, [demoPinned]);
  const demo = HERO_DEMOS[demoIdx];
  const demoPrev = HERO_DEMOS[(demoIdx + HERO_DEMOS.length - 1) % HERO_DEMOS.length];
  const demoNext = HERO_DEMOS[(demoIdx + 1) % HERO_DEMOS.length];
  const { plans, failed: plansFailed } = usePublicPlans();

  useReveal();

  // «باقة الانطلاق» عرضٌ مستقلّ؛ الأسعار تعرض الخطط الدائمة وحدها
  const launchPlan = useMemo(() => plans?.find(isLaunchPlan) || null, [plans]);
  const pricedPlans = useMemo(() => (plans ? plans.filter((p) => !isLaunchPlan(p)) : null), [plans]);
  const perks = useMemo(() => (launchPlan ? launchPerks(launchPlan) : []), [launchPlan]);
  const faqs = launchPlan ? [platform.launch.faq, ...platform.faqs] : platform.faqs;

  const dashboardPath =
    user?.role === 'super_admin' ? '/admin'
      : user?.role === 'owner' || user?.role === 'staff' ? '/dashboard'
        : user?.role === 'delivery_driver' ? '/driver/dashboard'
          : null;

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
      setShowTop(window.scrollY > 900);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // روابط مثل /#pricing من الصفحات الأخرى: الأقسام قد تُرسم بعد وصول
  // الخطط، فيُنتظر العنصر قليلاً بدل أن يفشل التمرير بصمت
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++tries > 30) {
        window.clearInterval(timer);
        el?.scrollIntoView({ block: 'start' });
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  const go = (id: string) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const ctaFor = (cls: string) =>
    isAuthenticated && dashboardPath ? (
      <Link to={dashboardPath} className={`ss-btn ${cls}`}>الذهاب إلى لوحتي <IoArrowBack /></Link>
    ) : (
      <Link to="/register" className={`ss-btn ${cls}`}>ابدأ مجاناً <IoArrowBack /></Link>
    );
  const startCta = ctaFor('ss-btn-primary');

  return (
    <div className="ss ss-dark hp" dir="rtl">
      <Helmet>
        <title>شام ستورز | متجرك الإلكتروني ومنيو مطعمك في سوريا</title>
        <meta
          name="description"
          content="أنشئ متجراً إلكترونياً أو قائمة طعام رقمية خلال دقائق: طلبات أونلاين، رموز QR، شحن بين المحافظات، دفع نقداً أو عبر شام كاش، وأسعار بالليرة السورية. ابدأ مجاناً."
        />
      </Helmet>

      {/* ===== الرأس: شريط العرض والتنقّل ===== */}
      <div className={`hp-top ${scrolled || menuOpen ? 'is-scrolled' : ''}`}>
        {launchPlan && (
          <button type="button" className="hp-announce" onClick={() => go('launch')}>
            <span className="hp-announce-tag">جديد</span>
            <span className="hp-announce-text">
              {platform.launch.name}: {platform.launch.headline} للأنشطة الجديدة
            </span>
            <span className="hp-announce-more">التفاصيل <IoArrowBack /></span>
          </button>
        )}
        <nav className="ss-nav hp-nav" aria-label="التنقّل الرئيسي">
          <div className="ss-container ss-nav-inner">
            <Link to="/" aria-label="شام ستورز — الرئيسية" style={{ textDecoration: 'none' }}>
              <BrandLogo tone="light" size="md" />
            </Link>
            <div className="ss-nav-links">
              {NAV.map((n) => (
                <button key={n.id} className="ss-nav-link" onClick={() => go(n.id)}>{n.label}</button>
              ))}
              <Link to="/souq" className="ss-nav-link">السوق</Link>
            </div>
            <div className="ss-nav-actions">
              {isAuthenticated ? (
                <>
                  {dashboardPath && (
                    <Link to={dashboardPath} className="ss-btn ss-btn-primary ss-btn-sm"><IoGrid /> لوحة التحكم</Link>
                  )}
                  <button className="ss-nav-link" onClick={() => logout()} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    <IoLogOut /> خروج
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" className="ss-nav-link">دخول التجّار</Link>
                  <Link to="/register" className="ss-btn ss-btn-primary ss-btn-sm">ابدأ مجاناً</Link>
                </>
              )}
            </div>
            <button
              className="ss-nav-toggle"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            >
              {menuOpen ? <IoClose size={22} /> : <IoMenu size={22} />}
            </button>
          </div>
        </nav>
        {menuOpen && (
          <div className="ss-drawer hp-drawer">
            {NAV.map((n) => (
              <button key={n.id} className="ss-nav-link" onClick={() => go(n.id)}>{n.label}</button>
            ))}
            <Link to="/souq" className="ss-nav-link">السوق</Link>
            <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
              {isAuthenticated ? (
                <>
                  {dashboardPath && <Link to={dashboardPath} className="ss-btn ss-btn-primary"><IoGrid /> لوحة التحكم</Link>}
                  <button className="ss-btn ss-btn-ghost" onClick={() => logout()}>
                    <IoLogOut /> تسجيل الخروج
                  </button>
                </>
              ) : (
                <>
                  <Link to="/register" className="ss-btn ss-btn-primary">ابدأ مجاناً</Link>
                  <Link to="/login" className="ss-btn ss-btn-ghost">دخول التجّار</Link>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <SnowLayer surfaces={SNOW_SURFACES} texts=".hp-hero .ss-h1" maxDepth={24} />

      <main id="main">
        {/* ===== البطل: الرسالة وهواتفٌ تعرض متاجرنا الحقيقية ===== */}
        <header className={`hp-hero ${launchPlan ? 'has-announce' : ''}`}>
          <div className="hp-hero-bg" aria-hidden="true" />
          <BrandMark className="hp-hero-mark" color="#cdef7c" size={560} />
          <div className="ss-container hp-hero-grid">
            <div className="hp-hero-copy">
              <span className="hp-pill"><i aria-hidden="true" /> منصة سورية للمتاجر والمطاعم</span>
              <h1 className="ss-h1">
                بِع أونلاين في سوريا
                <span className="hp-h1-accent">بمتجرٍ يحمل اسمك</span>
              </h1>
              <p className="ss-lead">
                متجر إلكتروني أو قائمة طعام رقمية جاهزة خلال دقائق. طلبات تصلك لحظياً، دفعٌ نقداً أو عبر
                شام كاش، وشحن بين المحافظات — بالعربي، بالليرة السورية، ولمحلّك أنت.
              </p>
              <div className="ss-hero-actions">
                {ctaFor('ss-btn-primary')}
                <a className="ss-btn ss-btn-ghost" href={demoUrl(demo.slug)} target="_blank" rel="noopener">
                  افتح متجراً تجريبياً <IoOpenOutline />
                </a>
              </div>
              <ul className="hp-hero-checks">
                {['بلا بطاقة ائتمان', 'بلا عمولة على مبيعاتك', 'أسعار بالليرة السورية'].map((t) => (
                  <li key={t}><IoCheckmarkCircle aria-hidden /> {t}</li>
                ))}
              </ul>
            </div>

            <div className="hp-phones-stage">
              <div className="hp-ph hp-ph-side is-end" aria-hidden="true">
                <PhoneShot key={`p-${demoPrev.slug}`} shot={demoPrev.image} alt="" width={210} />
              </div>
              <div className="hp-ph hp-ph-side is-start" aria-hidden="true">
                <PhoneShot key={`n-${demoNext.slug}`} shot={demoNext.image} alt="" width={210} />
              </div>
              <a className="hp-ph hp-ph-main" href={demoUrl(demo.slug)} target="_blank" rel="noopener" aria-label={`افتح ${demo.name} التجريبي`}>
                <PhoneShot key={demo.slug} shot={demo.image} alt={`${demo.kind} «${demo.name}» على الهاتف`} width={262} eager />
              </a>

              <div className="hp-chip hp-chip-url" aria-hidden="true">
                <IoGlobe /> <span className="latin">{demo.host}</span>
              </div>
              <div className="hp-chip hp-chip-order" aria-hidden="true">
                <span className="hp-chip-icon"><IoNotifications /></span>
                <span >
                  <b >طلب جديد</b>
                  <small>3 أصناف · 1,220 ل.س</small>
                </span>
              </div>
              <div className="hp-chip hp-chip-pay" aria-hidden="true">
                <IoCheckmarkCircle /> دُفع عبر شام كاش
              </div>
            </div>

            <div className="hp-demo-picker" role="group" aria-label="متاجر تجريبية على المنصّة">
              <span>متاجر تعمل الآن على شام ستورز:</span>
              {HERO_DEMOS.map((d, i) => (
                <button
                  key={d.slug}
                  type="button"
                  aria-pressed={i === demoIdx}
                  onClick={() => { setDemoIdx(i); setDemoPinned(true); }}
                >
                  {d.name} <small>{d.kind}</small>
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* ===== لوحة التحكّم الحقيقية ===== */}
        <section className="hp-dash" aria-labelledby="dash-title">
          <div className="ss-container">
            <div className="ss-section-head">
              <span className="ss-eyebrow">لوحة التاجر</span>
              <h2 id="dash-title" className="ss-h2">لوحة واحدة تدير كل شيء</h2>
              <p className="ss-lead">الطلبات والكاشير والزبائن والمبيعات — على الحاسوب وعلى هاتفك.</p>
            </div>
            <div className="hp-product">
              <div className="ss-tabs hp-tabs" role="tablist" aria-label="شاشات لوحة التاجر">
                {SCREENS.map((sc) => (
                  <button key={sc.key} role="tab" className="ss-tab" aria-selected={screen.key === sc.key} onClick={() => setScreen(sc)}>
                    {sc.label}
                  </button>
                ))}
              </div>
              <div className="hp-stage" role="tabpanel" aria-label={screen.label}>
                <div className="hp-window">
                  <div className="hp-window-bar" aria-hidden="true">
                    <span className="hp-dots"><i /><i /><i /></span>
                    <span className="hp-url latin">shamstores.com/{screen.path}</span>
                  </div>
                  <DeskImage
                    key={screen.key}
                    shot={screen.key}
                    alt={`شاشة ${screen.label} في لوحة تحكّم شام ستورز`}
                    sizes="(max-width: 1160px) 100vw, 1080px"
                  />
                </div>
                <div className="hp-stage-phone">
                  <PhoneShot key={screen.key} shot={`phone-shop-${screen.key}`} alt={`شاشة ${screen.label} على الهاتف`} width={220} />
                </div>
              </div>
              <p className="hp-caption">
                {screen.text} <span>لقطات من لوحة متجر العرض «تك زون» — الشاشات نفسها التي ستعمل عليها.</span>
              </p>
            </div>

            <div className="hp-works-inner">
              <span className="hp-works-title">يعمل مع ما يستعمله زبائنك</span>
              <ul>
                {[
                  { icon: IoWallet, label: 'شام كاش' },
                  { icon: IoCash, label: 'الدفع عند الاستلام' },
                  { icon: IoLogoWhatsapp, label: 'واتساب' },
                  { icon: IoPaperPlane, label: 'إشعارات تيليغرام' },
                  { icon: IoQrCode, label: 'رموز QR للطاولات' },
                  { icon: IoPhonePortrait, label: 'تطبيق على الهاتف' }
                ].map((w) => (
                  <li key={w.label}><w.icon aria-hidden /> {w.label}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ===== حقائق السوق المحلي ===== */}
        <section className="hp-facts" aria-label="لماذا شام ستورز">
          <div className="ss-container hp-facts-grid">
            {FACTS.map((f) => (
              <div key={f.title} className="hp-fact">
                <span className="hp-fact-icon"><f.icon size={20} /></span>
                <div>
                  <strong>{f.title}</strong>
                  <span>{f.desc}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ===== الحلول ===== */}
        <section id="solutions" className="ss-section hp-section">
          <div className="ss-container">
            <div className="ss-section-head ss-reveal">
              <span className="ss-eyebrow">حلّ لكلّ نشاط</span>
              <h2 className="ss-h2">مطعم أو متجر — منصة واحدة</h2>
              <p className="ss-lead">اختر نوع نشاطك عند التسجيل، وتتكيّف اللوحة والواجهة معه تلقائياً.</p>
            </div>
            <div className="hp-solutions">
              {[
                {
                  icon: IoRestaurant,
                  title: 'قائمة رقمية للمطاعم',
                  sub: 'للمطاعم والمقاهي ومحلات الوجبات',
                  items: ['قائمة بالصور والأسعار تُحدَّث فوراً', 'رمز QR لكل طاولة والطلب برقمها', 'استلام وتوصيل وطلب داخل المطعم', 'مقاسات وإضافات لكل صنف', 'طلب بلا تسجيل دخول للزبون'],
                  shot: 'bayt-alsham-menu',
                  alt: 'قائمة الفطور في مطعم «بيت الشام»',
                  cta: 'ابدأ قائمتك'
                },
                {
                  icon: IoStorefront,
                  title: 'متجر إلكتروني متكامل',
                  sub: 'للملابس والإلكترونيات والمنزل وغيرها',
                  items: ['أربعة قوالب وألوانك الخاصة', 'مخزون وخيارات مقاس ولون', 'شحن بين المحافظات بأجرة لكل محافظة', 'تقييمات من مشترين موثّقين', 'استيراد وتصدير المنتجات بملفّ CSV'],
                  shot: 'techzone-products',
                  alt: 'منتجات متجر «تك زون»',
                  cta: 'ابدأ متجرك'
                }
              ].map((s, idx) => (
                <article key={s.title} className="ss-card hp-solution ss-reveal" style={{ transitionDelay: `${idx * 80}ms` }}>
                  <div className="hp-solution-copy">
                    <span className={`ss-icon-tile ${idx ? 'is-purple' : ''}`}><s.icon size={24} /></span>
                    <div>
                      <h3 className="ss-h3">{s.title}</h3>
                      <p className="hp-muted">{s.sub}</p>
                    </div>
                    <ul className="hp-list">
                      {s.items.map((i) => (
                        <li key={i}><IoCheckmarkCircle aria-hidden /> {i}</li>
                      ))}
                    </ul>
                    <Link to="/register" className="ss-btn ss-btn-forest">
                      {s.cta} <IoArrowBack />
                    </Link>
                  </div>
                  <div className={`hp-solution-art ${idx ? 'is-purple' : ''}`}>
                    <PhoneShot shot={s.shot} alt={s.alt} width={210} />
                  </div>
                </article>
              ))}
            </div>

            {/* حلول حسب نوع النشاط — لكلّ منها صفحتها (content/solutions.json) */}
            <div className="ss-kinds ss-reveal">
              <h3 className="ss-h3">حلول حسب نوع نشاطك</h3>
              <ul>
                {solutions.map((s) => (
                  <li key={s.href}>
                    <Link to={s.href}>
                      <strong>{s.label}</strong>
                      <span>{s.blurb}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ===== متاجر العرض ===== */}
        <section id="templates" className="ss-section hp-section hp-white">
          <div className="ss-container">
            <div className="ss-section-head ss-reveal">
              <span className="ss-eyebrow">جرّبها بنفسك</span>
              <h2 className="ss-h2">متاجر تجريبية تفتحها الآن</h2>
              <p className="ss-lead">خمسة أنشطة مبنيّة على المنصة بقوالب وألوان مختلفة. افتح أيّها وتصفّحه كما يفعل زبونك.</p>
            </div>
            <div className="ss-gallery">
              {platform.demos.map((d) => (
                <figure key={d.slug} className="ss-gallery-item">
                  <a href={demoUrl(d.slug)} target="_blank" rel="noopener" tabIndex={-1} aria-hidden="true">
                    <PhoneShot shot={d.image} alt="" width={206} />
                  </a>
                  <figcaption>
                    <strong>{d.name}</strong>
                    <span>{d.kind}، {d.template}</span>
                    <a className="ss-demo-link" href={demoUrl(d.slug)} target="_blank" rel="noopener" aria-label={`افتح متجر ${d.name} التجريبي`}>
                      افتح المتجر <IoOpenOutline />
                    </a>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* ===== المميزات ===== */}
        <FeatureBento />

        {/* ===== من الطلب إلى باب الزبون ===== */}
        <section className="ss-section hp-section hp-white">
          <div className="ss-container">
            <div className="hp-split">
              <div className="ss-reveal hp-split-copy">
                <span className="ss-eyebrow">الطلبات والتوصيل</span>
                <h2 className="ss-h2">من الطلب إلى باب الزبون</h2>
                <p className="ss-lead">تصلك الطلبات على هاتفك، ويرى الزبون أين وصل طلبه من رابط واحد.</p>
                <ul className="hp-list is-lg">
                  <li><IoCheckmarkCircle aria-hidden /> تنبيه صوتيّ وإشعار متصفّح ورسالة تيليغرام مع كل طلب</li>
                  <li><IoCheckmarkCircle aria-hidden /> موظّفون بصلاحيات تحدّدها أنت لكل شاشة</li>
                  <li><IoCheckmarkCircle aria-hidden /> تتبّع مباشر للزبون من التحضير حتى التسليم</li>
                  <li><IoCheckmarkCircle aria-hidden /> تحليلات الزيارات: من أين يأتي زبائنك وأين يتوقّفون</li>
                </ul>
              </div>
              <div className="ss-reveal hp-phones">
                <PhoneShot shot="phone-orders" alt="طلبات مطعم «بيت الشام» على هاتف التاجر" width={226} />
                <PhoneShot shot="phone-tracking" alt="صفحة تتبّع الطلب كما يراها الزبون" width={226} />
              </div>
            </div>
          </div>
        </section>

        {/* ===== باقة الانطلاق ===== */}
        {launchPlan && (
          <section id="launch" className="ss-section hp-section" aria-labelledby="launch-title">
            <div className="ss-container">
              <div className="hp-launch ss-reveal">
                <div className="hp-launch-main">
                  <span className="hp-launch-tag"><IoGift aria-hidden /> عرض للأنشطة الجديدة</span>
                  <h2 id="launch-title" className="ss-h2">{platform.launch.name}</h2>
                  <p className="hp-launch-headline">{platform.launch.headline} — مجاناً</p>
                  <p className="hp-launch-lead">
                    جرّب نشاطك بكامل أدواته قبل أن تدفع ليرة واحدة. بلا تحويل وبلا بطاقة، وبعد الشهر يعود نشاطك إلى
                    الخطة المجانية تلقائياً وتبقى منتجاتك وطلباتك كما هي.
                  </p>
                  <ul className="hp-launch-perks">
                    {perks.map((t) => (
                      <li key={t}><IoCheckmarkCircle aria-hidden /> {t}</li>
                    ))}
                  </ul>
                  <div className="ss-hero-actions">
                    {isAuthenticated && dashboardPath ? (
                      <Link to="/plans" className="ss-btn ss-btn-primary">اطلبها من صفحة الخطط <IoArrowBack /></Link>
                    ) : (
                      <Link to="/register" className="ss-btn ss-btn-primary">ابدأ تجربتك المجانية <IoArrowBack /></Link>
                    )}
                  </div>
                  <p className="hp-launch-note">تُمنح مرّةً واحدة لكل نشاط على الخطة المجانية.</p>
                </div>
                <ol className="hp-launch-steps" aria-label="كيف تحصل على باقة الانطلاق">
                  {LAUNCH_STEPS.map((s, i) => (
                    <li key={s.title}>
                      <span className="hp-step-num">{i + 1}</span>
                      <div>
                        <strong>{s.title}</strong>
                        <span>{s.desc}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </section>
        )}

        {/* ===== الأسعار ===== */}
        <PricingSection plans={pricedPlans} failed={plansFailed} />

        {/* ===== الأسئلة ===== */}
        <section id="faq" className="ss-section hp-section hp-white">
          <div className="ss-container">
            <div className="ss-section-head ss-reveal">
              <span className="ss-eyebrow">قبل أن تبدأ</span>
              <h2 className="ss-h2">أسئلة يطرحها كل تاجر</h2>
            </div>
            <div className="ss-faq">
              {faqs.map((f) => (
                <details key={f.q} className="ss-reveal">
                  <summary>
                    {f.q}
                    <IoAdd size={22} />
                  </summary>
                  <div>{f.a}</div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ===== الدعوة الختامية ===== */}
        <section className="ss-section hp-section hp-white" style={{ paddingTop: 0 }}>
          <div className="ss-container">
            <div className="ss-cta hp-cta ss-reveal">
              <BrandMark color="#cdef7c" size={40} />
              <h2 className="ss-h2">افتح متجرك اليوم</h2>
              <p className="ss-lead" style={{ maxWidth: 560 }}>
                {launchPlan
                  ? 'سجّل مجاناً، واطلب باقة الانطلاق لتجرّب كل الميزات شهراً كاملاً قبل أن تقرّر.'
                  : 'ابدأ بخطة مجانية تستقبل طلبات حقيقية. بلا بطاقة ائتمان وبلا التزام.'}
              </p>
              <div className="ss-hero-actions" style={{ justifyContent: 'center' }}>
                {startCta}
                {!isAuthenticated && <Link to="/contact" className="ss-btn ss-btn-ghost">تحدّث معنا</Link>}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ===== التذييل ===== */}
      <footer className="ss-footer">
        <div className="ss-container">
          <div className="ss-footer-grid">
            <div className="ss-footer-brand">
              <BrandLogo tone="light" />
              <p style={{ maxWidth: 360, lineHeight: 1.9 }}>منصة متكاملة للتجارة الإلكترونية والمطاعم — صُمّمت للسوق السوري.</p>
              <SocialLinks />
            </div>
            <div>
              <h4>المنتج</h4>
              <ul>
                <li><button onClick={() => go('solutions')}>الحلول</button></li>
                <li><Link to="/platform">كل الميزات</Link></li>
                <li><button onClick={() => go('templates')}>متاجر تجريبية</button></li>
                <li><Link to="/pricing">الأسعار</Link></li>
                <li><Link to="/souq">سوق شام ستورز</Link></li>
                <li><Link to="/menu-qr">منيو QR للمطاعم</Link></li>
                <li><Link to="/online-store-syria">متجر إلكتروني في سوريا</Link></li>
              </ul>
            </div>
            <div>
              <h4>حلول</h4>
              <ul>
                {solutions.map((s) => (
                  <li key={s.href}><Link to={s.href}>{s.label}</Link></li>
                ))}
              </ul>
            </div>
            <div>
              <h4>الدعم</h4>
              <ul>
                <li><Link to="/contact">تواصل معنا</Link></li>
                <li><Link to="/faq">الأسئلة الشائعة</Link></li>
                {hasPublishedGuides && <li><Link to="/guides">الأدلة</Link></li>}
                <li><Link to="/about">من نحن</Link></li>
              </ul>
            </div>
            <div>
              <h4>القانوني</h4>
              <ul>
                <li><Link to="/terms">شروط الاستخدام</Link></li>
                <li><Link to="/privacy">سياسة الخصوصية</Link></li>
              </ul>
            </div>
          </div>
          <div className="ss-footer-bottom">
            <span>© {new Date().getFullYear()} شام ستورز. جميع الحقوق محفوظة.</span>
            <span className="latin">Sham Stores</span>
          </div>
        </div>
      </footer>

      {showTop && (
        <button className="ss-to-top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="العودة إلى أعلى الصفحة">
          <IoArrowUp size={22} />
        </button>
      )}
    </div>
  );
};

export default HomePage;
