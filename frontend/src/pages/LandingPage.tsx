// frontend/src/pages/LandingPage.tsx
//
// صفحات الهبوط للكلمات التي يبحث بها التجّار: «منيو QR»، «متجر إلكتروني
// في سوريا». كان من يبحث بها يصل إلى الرئيسية في أحسن الأحوال، ولا صفحة
// تجيب عن سؤاله مباشرة.
//
// المحتوى من `content/landing.json`، والميزات تُذكر بأسمائها فيُقرأ وصفها
// ولمن تتاح من `content/platform.json` — فلا تَعِد الصفحة بما لا تفتحه
// اللوحة. والنصّ نفسه يصل الزواحف عبر `functions/_platformSeo.js`.

import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { IoArrowBack, IoChevronDown, IoOpenOutline } from 'react-icons/io5';
import SiteShell, { PageHero, SiteCta } from '@/components/marketing/SiteShell';
import platform from '@/content/platform.json';
import landing from '@/content/landing.json';
import NotFoundPage from './NotFoundPage';

interface Section {
  title: string;
  paragraphs?: string[];
  steps?: string[];
  features?: string[];
}

interface Landing {
  title: string;
  description: string;
  eyebrow: string;
  heading: string;
  lead: string;
  sections: Section[];
  faqs: { q: string; a: string }[];
  demos: string[];
  related?: string;
}

const pages = landing.pages as Record<string, Landing>;
const access = platform.access as Record<string, string>;
const features = new Map(platform.sections.flatMap((s) => s.features.map((f) => [f.name, f] as const)));

const LandingPage: React.FC = () => {
  const { pathname } = useLocation();
  const page = pages[pathname.replace(/\/+$/, '') || '/'];
  if (!page) return <NotFoundPage />;
  const related = page.related ? pages[page.related] : null;

  return (
    <SiteShell>
      <Helmet>
        <title>{page.title}</title>
        <meta name="description" content={page.description} />
      </Helmet>

      <PageHero eyebrow={page.eyebrow} title={page.heading} lead={page.lead}>
        <div className="sp-hero-actions">
          <Link to="/register" className="ss-btn ss-btn-forest">ابدأ مجاناً <IoArrowBack /></Link>
          <Link to="/platform" className="ss-btn ss-btn-ghost">كل الميزات</Link>
        </div>
      </PageHero>

      <div className="ss-container">
        {page.sections.map((s, i) => (
          <section key={s.title} className="sp-feat-section" aria-labelledby={`landing-${i}`}>
            <div className="sp-feat-head">
              <h2 id={`landing-${i}`}>{s.title}</h2>
            </div>
            {s.paragraphs?.map((t) => <p key={t} className="sp-note" style={{ fontSize: 16, marginBottom: 16 }}>{t}</p>)}
            {s.steps && (
              <ol className="sp-checklist" style={{ paddingInlineStart: 22 }}>
                {s.steps.map((t) => <li key={t} className="sp-check" style={{ display: 'list-item' }}>{t}</li>)}
              </ol>
            )}
            {s.features && (
              <div className="sp-grid">
                {s.features.map((name) => {
                  const f = features.get(name);
                  if (!f) return null;
                  return (
                    <article key={name} className="sp-card sp-feat">
                      <h3>{f.name}</h3>
                      <p>{f.detail}</p>
                      <span className={`sp-badge is-${f.access}`}>{access[f.access]}</span>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>

      <section className="sp-section is-white" aria-labelledby="landing-faq">
        <div className="ss-container">
          <div className="sp-head">
            <h2 id="landing-faq" className="sp-h2">أسئلة شائعة</h2>
          </div>
          {page.faqs.map((item, i) => (
            <details key={item.q} className="sp-qa" open={i === 0}>
              <summary>{item.q}<IoChevronDown aria-hidden /></summary>
              <p>{item.a}</p>
            </details>
          ))}
          <p className="sp-note" style={{ marginTop: 16 }}>
            المزيد في <Link to="/faq">الأسئلة الشائعة</Link>
            {related && <> · <Link to={page.related!}>{related.heading}</Link></>}
            {' · '}<Link to="/souq">المتاجر حسب المحافظة في سوق شام ستورز</Link>
          </p>
        </div>
      </section>

      <section className="sp-section" aria-labelledby="landing-demos">
        <div className="ss-container">
          <div className="sp-head is-center">
            <h2 id="landing-demos" className="sp-h2">جرّب متجراً تجريبياً</h2>
          </div>
          <div className="sp-demos">
            {platform.demos.filter((d) => page.demos.includes(d.slug)).map((d) => (
              <a key={d.slug} className="sp-demo" href={`https://${d.slug}.shamstores.com/`} target="_blank" rel="noopener">
                <span>
                  <strong>{d.name}</strong>
                  <small>{d.kind} · {d.template}</small>
                </span>
                <IoOpenOutline aria-hidden />
              </a>
            ))}
          </div>
        </div>
      </section>

      <SiteCta />
    </SiteShell>
  );
};

export default LandingPage;
