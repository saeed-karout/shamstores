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
//
// **التصميم:** كل ميزة بطاقة، وعلى كل بطاقة شارةٌ ملوّنة بمن تُتاح له
// (كل الخطط / المدفوعة / من «النموّ» / إضافة) — فيعرف القارئ بنظرة ما
// يحصل عليه مجاناً، بدل سطرٍ رماديّ صغير تحت كل فقرة.

import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import type { IconType } from 'react-icons';
import {
  IoArrowBack, IoWallet, IoReceipt, IoRestaurant, IoCube, IoCar, IoMegaphone, IoGlobe, IoStatsChart,
  IoCheckmarkCircle, IoOpenOutline
} from 'react-icons/io5';
import SiteShell, { PageHero, SiteCta } from '@/components/marketing/SiteShell';
import platform from '@/content/platform.json';

const access = platform.access as Record<string, string>;

const SECTION_ICONS: Record<string, IconType> = {
  payment: IoWallet,
  orders: IoReceipt,
  restaurants: IoRestaurant,
  stores: IoCube,
  delivery: IoCar,
  marketing: IoMegaphone,
  identity: IoGlobe,
  management: IoStatsChart
};

const ACCESS_ORDER = ['all', 'pro', 'paid', 'addon'];
const ACCESS_DOT: Record<string, string> = { all: '#2f9474', pro: '#1d4fbf', paid: '#7d3fa0', addon: '#a45a05' };

const total = platform.sections.reduce((n, s) => n + s.features.length, 0);

const PlatformPage: React.FC = () => (
  <SiteShell>
    <Helmet>
      <title>كل ميزات شام ستورز — متجر إلكتروني ومنيو رقمي في سوريا</title>
      <meta name="description" content={platform.summary} />
    </Helmet>

    <PageHero
      eyebrow={`${total} ميزة في ${platform.sections.length} أقسام`}
      title={<>كل ما تقدّمه <em>شام ستورز</em></>}
      lead={platform.summary}
    >
      <div className="sp-hero-actions">
        <Link to="/register" className="ss-btn ss-btn-forest">أنشئ متجرك مجاناً <IoArrowBack /></Link>
        <Link to="/#pricing" className="ss-btn ss-btn-ghost">قارن الخطط</Link>
      </div>
      <nav className="sp-chips" aria-label="أقسام الميزات">
        {platform.sections.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="sp-chip">{s.title}</a>
        ))}
      </nav>
    </PageHero>

    <div className="ss-container">
      <div className="sp-legend" aria-label="دليل الشارات" style={{ padding: '8px 0 24px' }}>
        {ACCESS_ORDER.map((k) => (
          <span key={k}><i className="sp-dot" style={{ background: ACCESS_DOT[k] }} /> {access[k]}</span>
        ))}
      </div>

      {platform.sections.map((s) => {
        const Icon = SECTION_ICONS[s.id] || IoCheckmarkCircle;
        return (
          <section key={s.id} id={s.id} className="sp-feat-section" aria-labelledby={`feat-${s.id}`}>
            <div className="sp-feat-head">
              <span className="sp-icon"><Icon /></span>
              <div>
                <h2 id={`feat-${s.id}`}>{s.title}</h2>
                <span>{s.features.length} ميزات</span>
              </div>
            </div>
            <div className="sp-grid">
              {s.features.map((f) => (
                <article key={f.name} className="sp-card sp-feat">
                  <h3>{f.name}</h3>
                  <p>{f.detail}</p>
                  <span className={`sp-badge is-${f.access}`}>{access[f.access]}</span>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>

    <section className="sp-section is-white" aria-labelledby="feat-checklist">
      <div className="ss-container">
        <div className="sp-head">
          <span className="sp-kicker">قبل أن تختار</span>
          <h2 id="feat-checklist" className="sp-h2">{platform.checklist.title}</h2>
          <p>{platform.checklist.lead}</p>
        </div>
        <div className="sp-checklist">
          {platform.checklist.items.map((i) => (
            <div key={i.q} className="sp-check">
              <IoCheckmarkCircle aria-hidden />
              <div>
                <strong>{i.q}</strong>
                <span>{i.a}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>

    <section className="sp-section" aria-labelledby="feat-demos">
      <div className="ss-container">
        <div className="sp-head is-center">
          <span className="sp-kicker">جرّبها بنفسك</span>
          <h2 id="feat-demos" className="sp-h2">متاجر تجريبية تعمل الآن</h2>
          <p>افتح أيّها وتصفّحه كما يفعل زبونك — كلّها مبنيّة على المنصّة نفسها.</p>
        </div>
        <div className="sp-demos">
          {platform.demos.map((d) => (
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

export default PlatformPage;
