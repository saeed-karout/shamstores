// frontend/src/pages/LandingPage.tsx
//
// صفحات الهبوط للكلمات التي يبحث بها التجّار: «منيو QR»، «متجر إلكتروني
// في سوريا». كان من يبحث بها يصل إلى الرئيسية في أحسن الأحوال، ولا صفحة
// تجيب عن سؤاله مباشرة.
//
// المحتوى من `content/landing.json`، والميزات تُذكر بأسمائها فيُقرأ وصفها
// ولمن تتاح من `content/platform.json` — فلا تَعِد الصفحة بما لا تفتحه
// اللوحة. والنصّ نفسه يصل الزواحف عبر `functions/_platformSeo.js`.

import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { IoArrowBack, IoChevronDown, IoOpenOutline } from 'react-icons/io5';
import SiteShell, { PageHero, SiteCta } from '@/components/marketing/SiteShell';
import platform from '@/content/platform.json';
import landing from '@/content/landing.json';
import governorates from '@/content/governorates.json';
import { guideLinks } from '@/content/guides/links.js';
import PricingSection from '@/components/marketing/PricingSection';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import { isLaunchPlan } from '@/utils/launchOffer';
import api from '@/services/api';
import NotFoundPage from './NotFoundPage';

interface Section {
  title: string;
  paragraphs?: string[];
  steps?: string[];
  list?: string[];
  features?: string[];
  /** روابط المحافظات الأربع عشرة إلى /souq/<المحافظة> */
  governorates?: boolean;
  /** الخطط الحيّة من /api/plans — لا سعر مكتوب في المحتوى */
  plans?: boolean;
  table?: { head: string[]; rows: string[][] };
  /** فقرات بعد الجدول */
  after?: string[];
  /** «باقة الانطلاق» من platform.json — يغيب القسم كلّه ما دام العرض موقوفاً */
  launch?: boolean;
}

interface SouqBusiness {
  id: string;
  name: string;
  url: string;
  logo?: string | null;
  governorateName?: string | null;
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
  related?: { href: string; label: string }[];
  /** أسماء أدلّة من content/guides — يظهر المنشور منها تحت «أدلة تشرح المزيد» */
  guides?: string[];
  english?: { title: string; paragraphs: string[] };
  /** متاجر حقيقية من قسمٍ في السوق — يجلبها الزاحف على الحافّة بالطلب نفسه */
  souq?: { cat: string; type?: string; title: string };
}

/** متاجر القسم في السوق — لا شيء يُعرض إن كان القسم فارغاً */
const useSouqBusinesses = (souq?: Landing['souq']) => {
  const [items, setItems] = useState<SouqBusiness[]>([]);
  useEffect(() => {
    if (!souq) return;
    let cancelled = false;
    api
      .get<any>('/souq/businesses', { cat: souq.cat, type: souq.type, limit: 6 })
      .then((data: any) => !cancelled && setItems(Array.isArray(data?.items) ? data.items : []))
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [souq?.cat, souq?.type]);
  return items;
};

const pages = landing.pages as Record<string, Landing>;
const access = platform.access as Record<string, string>;
const features = new Map(platform.sections.flatMap((s) => s.features.map((f) => [f.name, f] as const)));

const LandingPage: React.FC = () => {
  const { pathname } = useLocation();
  const page = pages[pathname.replace(/\/+$/, '') || '/'];
  const { plans, failed } = usePublicPlans();
  const priced = useMemo(() => (plans ? plans.filter((p) => !isLaunchPlan(p)) : null), [plans]);
  const launch = useMemo(() => !!plans?.some(isLaunchPlan), [plans]);
  const businesses = useSouqBusinesses(page?.souq);
  if (!page) return <NotFoundPage />;
  const guides = guideLinks(page.guides);
  const hasLaunchSection = page.sections.some((s) => s.launch);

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

      {page.sections.map((s, i) => (s.launch && !launch ? null : (
        <React.Fragment key={s.title}>
          <div className="ss-container">
            <section className="sp-feat-section" aria-labelledby={`landing-${i}`}>
              <div className="sp-feat-head">
                <h2 id={`landing-${i}`}>{s.title}</h2>
              </div>
              {s.paragraphs?.map((t) => <p key={t} className="lp-p">{t}</p>)}
              {s.steps && (
                <ol className="sp-checklist" style={{ paddingInlineStart: 22 }}>
                  {s.steps.map((t) => <li key={t} className="sp-check" style={{ display: 'list-item' }}>{t}</li>)}
                </ol>
              )}
              {s.list && <ul className="lp-list">{s.list.map((t) => <li key={t}>{t}</li>)}</ul>}
              {s.governorates && (
                <ul className="lp-govs">
                  {governorates.map((g) => (
                    <li key={g.code}><Link to={`/souq/${g.code}`}>{g.name}</Link></li>
                  ))}
                </ul>
              )}
              {(s.launch || (s.plans && launch && !hasLaunchSection)) && (
                <p className="lp-p">
                  <strong>{platform.launch.name}:</strong> {platform.launch.headline}. {platform.launch.detail}
                </p>
              )}
              {s.table && (
                <div className="lp-table-wrap">
                  <table className="lp-table">
                    <thead>
                      <tr>{s.table.head.map((h, j) => <th key={j} scope="col">{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {s.table.rows.map(([label, ...cells]) => (
                        <tr key={label}>
                          <th scope="row">{label}</th>
                          {cells.map((c, j) => <td key={j} data-label={s.table!.head[j + 1]}>{c}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {s.after?.map((t) => <p key={t} className="lp-p">{t}</p>)}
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
          </div>
          {/* البطاقات نفسها التي في الرئيسية؛ تظهر هنا بلا انتظار التمرير */}
          {s.plans && (
            <div className="lp-plans">
              <PricingSection plans={priced} failed={failed} />
            </div>
          )}
        </React.Fragment>
      )))}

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
          </p>
        </div>
      </section>

      {page.souq && businesses.length > 0 && (
        <section className="sp-section" aria-labelledby="landing-souq">
          <div className="ss-container">
            <div className="sp-head is-center">
              <h2 id="landing-souq" className="sp-h2">{page.souq.title}</h2>
            </div>
            <div className="sp-demos">
              {businesses.map((b) => (
                <a key={b.id} className="sp-demo" href={b.url} target="_blank" rel="noopener">
                  <span>
                    <strong>{b.name}</strong>
                    {b.governorateName && <small>{b.governorateName}</small>}
                  </span>
                  <IoOpenOutline aria-hidden />
                </a>
              ))}
            </div>
            <p className="sp-note" style={{ marginTop: 16, textAlign: 'center' }}>
              <Link to={`/souq?cat=${page.souq.cat}`}>كل هذا القسم في سوق شام ستورز</Link>
            </p>
          </div>
        </section>
      )}

      {page.demos.length > 0 && (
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
      )}

      {page.related && (
        <section className="sp-section is-white" aria-labelledby="landing-related">
          <div className="ss-container">
            <h2 id="landing-related" className="sp-h2">صفحات ذات صلة</h2>
            <ul className="lp-related">
              {page.related.map((r) => (
                <li key={r.href}><Link to={r.href}>{r.label} <IoArrowBack aria-hidden /></Link></li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {guides.length > 0 && (
        <section className="sp-section" aria-labelledby="landing-guides">
          <div className="ss-container">
            <h2 id="landing-guides" className="sp-h2">أدلة تشرح المزيد</h2>
            <ul className="lp-related">
              {guides.map((g) => (
                <li key={g.href}><Link to={g.href}>{g.label} <IoArrowBack aria-hidden /></Link></li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {page.english && (
        <section className="sp-section" lang="en" dir="ltr" aria-labelledby="landing-en">
          <div className="ss-container">
            <h2 id="landing-en" className="sp-h2">{page.english.title}</h2>
            {page.english.paragraphs.map((t) => <p key={t} className="lp-p">{t}</p>)}
          </div>
        </section>
      )}

      <SiteCta />
    </SiteShell>
  );
};

export default LandingPage;
