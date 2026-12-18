// frontend/src/pages/legal/FaqPage.tsx
//
// الأسئلة الشائعة. القسم الأوّل من `content/platform.json` — الأسئلة نفسها
// التي تراها الرئيسية وتصل الزواحف عبر `functions/_platformSeo.js` — فلا
// يُجيب الموقع عن السؤال الواحد جوابين.
//
// ⚠️ صُحّح جوابان كانا يناقضان الواقع:
// - «الدعم متاح 24 ساعة» وصفحة التواصل تقول الأحد–الخميس.
// - «لن يتم محاسبتك بعد انتهاء الفترة» — لا محاسبة تلقائية أصلاً: الاشتراك
//   يُدفع تحويلاً ويعود النشاط إلى المجانية حين تنتهي مدّته.
//
// الأجوبة في `<details>`: تُفتح بلا JavaScript، ويقرؤها محرّك البحث كاملة.

import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import type { IconType } from 'react-icons';
import {
  IoChevronDown, IoSparkles, IoPerson, IoCard, IoGlobe, IoLockClosed, IoChatbubbles, IoArrowBack
} from 'react-icons/io5';
import SiteShell, { PageHero, SiteCta } from '@/components/marketing/SiteShell';
import platform from '@/content/platform.json';
import faq from '@/content/faq.json';

interface Group {
  id: string;
  title: string;
  icon: IconType;
  items: { q: string; a: string }[];
}

const ICONS: Record<string, IconType> = {
  account: IoPerson,
  plans: IoCard,
  domain: IoGlobe,
  security: IoLockClosed,
  support: IoChatbubbles
};

// بقيّة الأقسام في `content/faq.json` — يقرؤها `functions/_platformSeo.js`
// أيضاً، فيرى الزاحف الأسئلة نفسها التي يراها الزائر.
const faqGroups = (): Omit<Group, 'icon'>[] => [
  { id: 'general', title: 'أسئلة عامة', items: platform.faqs },
  ...faq.groups.map((g) =>
    g.id === 'plans' && platform.launch?.faq ? { ...g, items: [platform.launch.faq, ...g.items] } : g
  )
];

const GROUPS: Group[] = faqGroups().map((g) => ({ ...g, icon: ICONS[g.id] || IoSparkles }));

const FaqPage: React.FC = () => (
  <SiteShell>
    <Helmet>
      <title>{faq.title}</title>
      <meta name="description" content={faq.description} />
    </Helmet>

    <PageHero
      eyebrow="قبل أن تبدأ"
      title={<>الأسئلة الشائعة عن <em>شام ستورز</em></>}
      lead="لم تجد جوابك؟ راسلنا وسنردّ عليك بالعربية."
    >
      <div className="sp-hero-actions">
        <Link to="/contact" className="ss-btn ss-btn-ghost">تواصل معنا <IoArrowBack /></Link>
      </div>
    </PageHero>

    <section className="sp-section" style={{ paddingTop: 24 }}>
      <div className="ss-container sp-faq-layout">
        <nav className="sp-faq-nav" aria-label="أقسام الأسئلة">
          {GROUPS.map((g) => (
            <a key={g.id} href={`#${g.id}`}><g.icon aria-hidden /> {g.title}</a>
          ))}
        </nav>
        <div>
          {GROUPS.map((g) => (
            <section key={g.id} id={g.id} className="sp-faq-group" aria-labelledby={`faq-${g.id}`}>
              <h2 id={`faq-${g.id}`}><g.icon aria-hidden /> {g.title}</h2>
              {g.items.map((item, i) => (
                <details key={item.q} className="sp-qa" open={g.id === 'general' && i === 0}>
                  <summary>{item.q}<IoChevronDown aria-hidden /></summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </section>
          ))}
        </div>
      </div>
    </section>

    <SiteCta />
  </SiteShell>
);

export default FaqPage;
