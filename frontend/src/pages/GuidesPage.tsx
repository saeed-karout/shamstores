// frontend/src/pages/GuidesPage.tsx
//
// قسم الأدلّة: الفهرس على /guides والدليل على /guides/:slug.
//
// المحتوى من `content/guides/<slug>.json` عبر `content/guides/index.js`، والنصّ
// نفسه يصل الزواحف كاملاً عبر `functions/_platformSeo.js` — مصدرٌ واحد، فلا
// يرى الزاحف غير ما يراه الزائر.
//
// **المسوّدة (draft: true)** تُفتح برابطها للمراجعة، لكنها noindex ولا تظهر
// في الفهرس. والفهرس نفسه noindex ما دام لا دليل منشوراً فيه.

import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { IoArrowBack, IoChevronDown } from 'react-icons/io5';
import SiteShell, { PageHero, SiteCta } from '@/components/marketing/SiteShell';
import governorates from '@/content/governorates.json';
import { GUIDES_META, guideBySlug, publishedGuides } from '@/content/guides/index.js';
import { relatedLinks } from '@/content/guides/links.js';
import NotFoundPage from './NotFoundPage';

interface GuideSection {
  h2: string;
  paragraphs?: string[];
  steps?: string[];
  list?: string[];
  after?: string[];
  /** روابط المحافظات الأربع عشرة إلى /souq/<المحافظة> */
  governorates?: boolean;
  link?: { href: string; text: string };
}

export interface Guide {
  slug: string;
  title: string;
  description: string;
  h1: string;
  date: string;
  updated: string;
  draft: boolean;
  landing: string;
  lead: string;
  sections: GuideSection[];
  faqs: { q: string; a: string }[];
  related: { href: string; label: string }[];
}

const Trail: React.FC<{ items: Array<[string | null, string]> }> = ({ items }) => (
  <nav aria-label="مسار التنقّل" className="gd-trail">
    {items.map(([to, name], i) => (
      <React.Fragment key={name}>
        {i > 0 && <span aria-hidden="true"> › </span>}
        {to ? <Link to={to}>{name}</Link> : <span aria-current="page">{name}</span>}
      </React.Fragment>
    ))}
  </nav>
);

/** بطاقات الأدلّة المنشورة في الفهرس */
const GuideCards: React.FC<{ guides: Guide[] }> = ({ guides }) => (
  <ul className="gd-cards">
    {guides.map((g) => (
      <li key={g.slug}>
        <Link to={`/guides/${g.slug}`}>
          <strong>{g.h1}</strong>
          <span>{g.description}</span>
        </Link>
      </li>
    ))}
  </ul>
);

const GuidesIndex: React.FC = () => {
  const guides = publishedGuides as Guide[];
  return (
    <SiteShell>
      <Helmet>
        <title>{GUIDES_META.title}</title>
        <meta name="description" content={GUIDES_META.description} />
        {!guides.length && <meta name="robots" content="noindex, follow" />}
      </Helmet>
      <PageHero eyebrow={GUIDES_META.eyebrow} title={GUIDES_META.heading} lead={GUIDES_META.lead} />
      <section className="sp-section" aria-label="كل الأدلة">
        <div className="ss-container">
          {guides.length ? <GuideCards guides={guides} /> : <p className="lp-p">{GUIDES_META.empty}</p>}
          <p className="sp-note" style={{ marginTop: 18 }}>
            المزيد في <Link to="/faq">الأسئلة الشائعة</Link>
          </p>
        </div>
      </section>
      <SiteCta />
    </SiteShell>
  );
};

const GuideArticle: React.FC<{ guide: Guide }> = ({ guide }) => (
  <SiteShell>
    <Helmet>
      <title>{guide.title}</title>
      <meta name="description" content={guide.description} />
      {guide.draft && <meta name="robots" content="noindex, follow" />}
    </Helmet>

    <PageHero eyebrow="دليل" title={guide.h1}>
      <div className="gd-meta">
        <Trail items={[['/', 'شام ستورز'], ['/guides', 'الأدلة'], [null, guide.h1]]} />
        <span>آخر تحديث: <time dateTime={guide.updated}>{guide.updated}</time></span>
      </div>
    </PageHero>

    <article className="ss-container gd-article">
      <p className="lp-p gd-lead">{guide.lead}</p>
      {guide.sections.map((s, i) => (
        <section key={s.h2} className="sp-feat-section" aria-labelledby={`guide-${i}`}>
          <div className="sp-feat-head">
            <h2 id={`guide-${i}`}>{s.h2}</h2>
          </div>
          {s.paragraphs?.map((t) => <p key={t} className="lp-p">{t}</p>)}
          {s.steps && <ol className="lp-list">{s.steps.map((t) => <li key={t}>{t}</li>)}</ol>}
          {s.list && <ul className="lp-list">{s.list.map((t) => <li key={t}>{t}</li>)}</ul>}
          {s.governorates && (
            <ul className="lp-govs">
              {governorates.map((g) => (
                <li key={g.code}><Link to={`/souq/${g.code}`}>{g.name}</Link></li>
              ))}
            </ul>
          )}
          {s.after?.map((t) => <p key={t} className="lp-p">{t}</p>)}
          {s.link && (
            <p className="lp-p">
              <Link to={s.link.href} className="gd-cta">{s.link.text} <IoArrowBack aria-hidden /></Link>
            </p>
          )}
        </section>
      ))}
    </article>

    <section className="sp-section is-white" aria-labelledby="guide-faq">
      <div className="ss-container">
        <div className="sp-head">
          <h2 id="guide-faq" className="sp-h2">أسئلة شائعة</h2>
        </div>
        {guide.faqs.map((item, i) => (
          <details key={item.q} className="sp-qa" open={i === 0}>
            <summary>{item.q}<IoChevronDown aria-hidden /></summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </section>

    <section className="sp-section" aria-labelledby="guide-related">
      <div className="ss-container">
        <h2 id="guide-related" className="sp-h2">اقرأ أيضاً</h2>
        <ul className="lp-related">
          {relatedLinks(guide).map((r) => (
            <li key={r.href}><Link to={r.href}>{r.label} <IoArrowBack aria-hidden /></Link></li>
          ))}
        </ul>
      </div>
    </section>

    <SiteCta />
  </SiteShell>
);

const GuidesPage: React.FC = () => {
  const { slug } = useParams<{ slug?: string }>();
  if (slug === undefined) return <GuidesIndex />;
  const guide = guideBySlug(slug) as Guide | null;
  return guide ? <GuideArticle guide={guide} /> : <NotFoundPage />;
};

export default GuidesPage;
