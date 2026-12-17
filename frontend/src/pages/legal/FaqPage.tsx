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

interface Group {
  id: string;
  title: string;
  icon: IconType;
  items: { q: string; a: string }[];
}

const GROUPS: Group[] = [
  { id: 'general', title: 'أسئلة عامة', icon: IoSparkles, items: platform.faqs },
  {
    id: 'account',
    title: 'الحساب والتسجيل',
    icon: IoPerson,
    items: [
      {
        q: 'كيف أنشئ حساباً جديداً؟',
        a: 'اضغط «ابدأ مجاناً»، واختر نوع نشاطك (مطعم أو متجر)، ثم أدخل اسمك وبريدك ورقم هاتفك وكلمة المرور. يصبح رابط متجرك جاهزاً فور التسجيل.'
      },
      {
        q: 'هل التسجيل مجاني؟',
        a: 'نعم. تبدأ بالخطة المجانية بلا بطاقة ائتمان وبلا مدّة محدّدة، وتترقّى حين تحتاج.'
      },
      {
        q: 'نسيت كلمة المرور، ماذا أفعل؟',
        a: 'من صفحة تسجيل الدخول اضغط «نسيت كلمة المرور» واتبع التعليمات لتعيين كلمة جديدة.'
      }
    ]
  },
  {
    id: 'plans',
    title: 'الخطط والاشتراكات',
    icon: IoCard,
    items: [
      ...(platform.launch?.faq ? [platform.launch.faq] : []),
      {
        q: 'ما الخطط المتاحة؟',
        a: 'خطة مجانية وخطط مدفوعة تختلف بالحدود والميزات. الأسعار الحالية والمقارنة الكاملة في قسم «الأسعار» على الصفحة الرئيسية، وتستطيع شراء ميزات كثيرة منفردة دون تغيير خطتك.'
      },
      {
        q: 'كيف أرقّي خطتي؟',
        a: 'من لوحة التحكم ← «الخطط»: اختر الخطة والمدّة وأرسل الطلب. تراجعه الإدارة وتفعّل الخطة بعد إتمام الدفع.'
      },
      {
        q: 'هل يتجدّد الاشتراك تلقائياً؟',
        a: 'لا. لا نحفظ بطاقة ولا نقتطع شيئاً تلقائياً. حين تنتهي مدّة اشتراكك يعود نشاطك إلى الخطة المجانية، وتبقى منتجاتك وطلباتك وزبائنك كما هي.'
      }
    ]
  },
  {
    id: 'domain',
    title: 'الرابط والنطاق',
    icon: IoGlobe,
    items: [
      {
        q: 'ما الرابط الفرعي؟',
        a: 'رابطٌ مثل name.shamstores.com تحصل عليه مجاناً مع أي خطة، وتختار الاسم بنفسك.'
      },
      {
        q: 'كيف أربط نطاقي الخاص؟',
        a: 'النطاق الخاص متاح في الخطط التي تشمله، أو كإضافة منفردة على أي خطة. تربطه من إعدادات المتجر ← النطاق، وتصدر شهادة الأمان تلقائياً.'
      }
    ]
  },
  {
    id: 'security',
    title: 'الأمان والخصوصية',
    icon: IoLockClosed,
    items: [
      {
        q: 'هل بياناتي آمنة؟',
        a: 'كل الاتصال بالمنصّة عبر HTTPS، وكلمات المرور لا تُخزَّن كما هي بل مشفّرة. وبيانات كل نشاط منفصلة عن غيره.'
      },
      {
        q: 'من يرى بيانات متجري؟',
        a: 'أنت، ومن تضيفه من موظفين بالصلاحيات التي تحدّدها أنت لكل شاشة.'
      }
    ]
  },
  {
    id: 'support',
    title: 'الدعم',
    icon: IoChatbubbles,
    items: [
      {
        q: 'كيف أتواصل مع الدعم؟',
        a: 'عبر واتساب أو البريد الإلكتروني أو نموذج صفحة «تواصل معنا». ومن داخل لوحتك زرّ «الدعم عبر واتساب» في كل صفحة.'
      },
      {
        q: 'ما أوقات الدعم؟',
        a: 'من الأحد إلى الخميس، من التاسعة صباحاً حتى الخامسة مساءً بتوقيت دمشق. والرسائل خارج هذه الأوقات يُردّ عليها في أوّل يوم عمل.'
      }
    ]
  }
];

const FaqPage: React.FC = () => (
  <SiteShell>
    <Helmet>
      <title>الأسئلة الشائعة — شام ستورز</title>
      <meta name="description" content="أجوبة عن الأسعار والدفع عبر شام كاش، الخطط، النطاق الخاص، الأمان، والدعم في شام ستورز." />
    </Helmet>

    <PageHero
      eyebrow="الأسئلة الشائعة"
      title={<>كل ما تسأله <em>قبل أن تبدأ</em></>}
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
