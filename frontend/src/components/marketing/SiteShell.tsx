// frontend/src/components/marketing/SiteShell.tsx
//
// رأس وتذييل الصفحات العامّة خارج الرئيسية (كل الميزات، من نحن، الأسئلة،
// تواصل). كانت كلٌّ منها بثيمٍ داكن مختلف وزرّ «العودة» بلا تنقّل — فيبدو
// الموقع مجموعة صفحاتٍ متفرّقة لا منصّةً واحدة. الآن رأسٌ فاتح واحد بنفس
// لغة الصفحة الرئيسية، وتذييلٌ بالروابط نفسها.

import React, { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { IoMenu, IoClose, IoArrowBack, IoGrid } from 'react-icons/io5';
import SocialLinks from './SocialLinks';
import solutions from '@/content/solutions.json';
import { hasPublishedGuides } from '@/content/guides/links.js';
import '@/styles/brand.css';
import '@/styles/site.css';
import '@/styles/dark-site.css';
import { BrandLogo } from '@/components/marketing/Brand';
import { useAuth } from '@/hooks/useAuth';

const LINKS = [
  { to: '/platform', label: 'المميزات' },
  { to: '/pricing', label: 'الأسعار' },
  { to: '/souq', label: 'السوق' },
  { to: '/faq', label: 'الأسئلة' },
  { to: '/about', label: 'من نحن' },
  { to: '/contact', label: 'تواصل' }
];

// نفس منطق الرئيسية: الزبون المسجّل لا لوحة له، فيرى «ابدأ مجاناً»
const dashboardFor = (role?: string) =>
  role === 'super_admin' ? '/admin'
    : role === 'owner' || role === 'staff' ? '/dashboard'
      : role === 'delivery_driver' ? '/driver/dashboard'
        : null;

export const SiteHeader: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { isAuthenticated, user } = useAuth() as any;
  const dash = isAuthenticated ? dashboardFor(user?.role) : null;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const cta = dash ? (
    <Link to={dash} className="ss-btn ss-btn-primary ss-btn-sm"><IoGrid /> لوحتي</Link>
  ) : (
    <Link to="/register" className="ss-btn ss-btn-primary ss-btn-sm">ابدأ مجاناً</Link>
  );

  return (
    <header className={`sp-top ${scrolled || open ? 'is-scrolled' : ''}`}>
      <nav className="ss-container sp-nav" aria-label="التنقّل الرئيسي">
        <Link to="/" aria-label="شام ستورز — الرئيسية" className="sp-logo">
          <BrandLogo tone="light" size="md" />
        </Link>
        <div className="sp-links">
          {LINKS.map((l) =>
            l.to.includes('#') ? (
              <Link key={l.to} to={l.to} className="sp-link">{l.label}</Link>
            ) : (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => `sp-link ${isActive ? 'is-active' : ''}`}>
                {l.label}
              </NavLink>
            )
          )}
        </div>
        <div className="sp-actions">
          {!dash && <Link to="/login" className="sp-link">دخول التجّار</Link>}
          {cta}
        </div>
        <button
          type="button"
          className="sp-toggle"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'إغلاق القائمة' : 'فتح القائمة'}
        >
          {open ? <IoClose size={22} /> : <IoMenu size={22} />}
        </button>
      </nav>
      {open && (
        <div className="sp-drawer">
          {LINKS.map((l) => (
            <Link key={l.to} to={l.to} className="sp-link" onClick={() => setOpen(false)}>{l.label}</Link>
          ))}
          <div className="sp-drawer-actions">
            {dash ? (
              <Link to={dash} className="ss-btn ss-btn-primary"><IoGrid /> لوحتي</Link>
            ) : (
              <>
                <Link to="/register" className="ss-btn ss-btn-primary">ابدأ مجاناً <IoArrowBack /></Link>
                <Link to="/login" className="ss-btn sp-btn-onDark">دخول التجّار</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

export const SiteFooter: React.FC = () => (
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
            <li><Link to="/platform">كل الميزات</Link></li>
            <li><Link to="/#templates">متاجر تجريبية</Link></li>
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
);

/** رأس الصفحة: شارة وعنوان وفقرة، وما يُمرَّر تحتها (أزرار أو روابط سريعة) */
export const PageHero: React.FC<{ eyebrow: string; title: React.ReactNode; lead?: React.ReactNode; children?: React.ReactNode }> = ({
  eyebrow,
  title,
  lead,
  children
}) => (
  <section className="sp-hero">
    <div className="sp-hero-bg" aria-hidden="true" />
    <div className="ss-container sp-hero-inner">
      <span className="sp-pill"><i aria-hidden="true" /> {eyebrow}</span>
      <h1 className="sp-h1">{title}</h1>
      {lead && <p className="sp-lead">{lead}</p>}
      {children}
    </div>
  </section>
);

/** دعوة ختامية موحّدة: «ابدأ مجاناً» مع رابط ثانٍ */
export const SiteCta: React.FC<{ title?: string; lead?: string }> = ({
  title = 'افتح متجرك اليوم — مجاناً',
  lead = 'سجّل في دقائق، أضف منتجاتك أو قائمتك، وشارك رابطك. بلا بطاقة ائتمان وبلا عمولة على مبيعاتك.'
}) => (
  <section className="sp-cta">
    <div className="ss-container">
      <div className="sp-cta-card">
        <h2>{title}</h2>
        <p>{lead}</p>
        <div className="sp-cta-actions">
          <Link to="/register" className="ss-btn ss-btn-primary">ابدأ مجاناً <IoArrowBack /></Link>
          <Link to="/contact" className="ss-btn sp-btn-onDark">تحدّث معنا</Link>
        </div>
      </div>
    </div>
  </section>
);

const SiteShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="ss ss-dark sp" dir="rtl">
    <SiteHeader />
    <main id="main">{children}</main>
    <SiteFooter />
  </div>
);

export default SiteShell;
