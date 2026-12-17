// frontend/src/pages/PlatformPage.tsx
//
// «كل ميزات المنصة» — صفحةٌ واحدة تقول ما تقدّمه شام ستورز ولمن يتاح.
//
// **لماذا صفحة مستقلّة:** من يقارن بين المنصّات — إنساناً أو محرّك بحثٍ أو
// مساعداً ذكيّاً — يحتاج قائمةً مكتوبة لها رابط. كانت ميزاتٌ كثيرة (الولاء،
// الحجز، سعر الجملة…) لا تُذكر خارج لوحة التاجر، فيُظنّ أنها غير موجودة.
//
// المحتوى من `content/platform.json`، وهو نفسه ما يصل الزواحف عبر
// `functions/_platformSeo.js`. لا يُكتب هنا ما لا تفتحه اللوحة فعلاً.

import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { IoArrowBack } from 'react-icons/io5';
import '@/styles/brand.css';
import { BrandLogo } from '@/components/marketing/Brand';
import platform from '@/content/platform.json';

const access = platform.access as Record<string, string>;

const PlatformPage: React.FC = () => (
  <div className="ss" dir="rtl">
    <Helmet>
      <title>كل ميزات شام ستورز — متجر إلكتروني ومنيو رقمي في سوريا</title>
    </Helmet>

    <nav className="ss-nav is-scrolled" aria-label="التنقّل الرئيسي">
      <div className="ss-container ss-nav-inner">
        <Link to="/" aria-label="شام ستورز — الرئيسية" style={{ textDecoration: 'none' }}>
          <BrandLogo tone="light" size="md" />
        </Link>
        <Link to="/register" className="ss-btn ss-btn-primary ss-btn-sm">ابدأ مجاناً</Link>
      </div>
    </nav>

    <main id="main">
      <header className="ss-section" style={{ paddingTop: 140, paddingBottom: 24 }}>
        <div className="ss-container" style={{ display: 'grid', gap: 18 }}>
          <h1 className="ss-h2">كل ما تقدّمه شام ستورز</h1>
          <p className="ss-lead" style={{ maxWidth: 760 }}>{platform.summary}</p>
          <div className="ss-hero-actions">
            <Link to="/register" className="ss-btn ss-btn-forest">أنشئ متجرك <IoArrowBack /></Link>
            <Link to="/#pricing" className="ss-btn ss-btn-ghost">الأسعار</Link>
          </div>
        </div>
      </header>

      <div className="ss-container">
        {platform.sections.map((s) => (
          <section key={s.id} id={s.id} className="ss-feat-group" aria-labelledby={`feat-${s.id}`}>
            <h2 id={`feat-${s.id}`} className="ss-h3">{s.title}</h2>
            <dl className="ss-feat-list">
              {s.features.map((f) => (
                <div key={f.name}>
                  <dt>{f.name}</dt>
                  <dd>
                    {f.detail}
                    <small>{access[f.access]}</small>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}

        <section className="ss-feat-group" aria-labelledby="feat-checklist">
          <h2 id="feat-checklist" className="ss-h3">{platform.checklist.title}</h2>
          <p style={{ color: 'var(--ss-muted)', lineHeight: 1.9 }}>{platform.checklist.lead}</p>
          <dl className="ss-feat-list">
            {platform.checklist.items.map((i) => (
              <div key={i.q}>
                <dt>{i.q}</dt>
                <dd>{i.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="ss-feat-group" aria-labelledby="feat-demos" style={{ paddingBottom: 80 }}>
          <h2 id="feat-demos" className="ss-h3">جرّب متجراً جاهزاً</h2>
          <p style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 26px' }}>
            {platform.demos.map((d) => (
              <a key={d.slug} className="ss-demo-link" href={`https://${d.slug}.shamstores.com/`} target="_blank" rel="noopener">
                {d.name} ({d.kind})
              </a>
            ))}
          </p>
        </section>
      </div>
    </main>

    <footer className="ss-footer">
      <div className="ss-container ss-footer-bottom">
        <span>© {new Date().getFullYear()} شام ستورز. جميع الحقوق محفوظة.</span>
        <Link to="/contact">تواصل معنا</Link>
      </div>
    </footer>
  </div>
);

export default PlatformPage;
