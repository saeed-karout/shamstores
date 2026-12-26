// frontend/src/pages/legal/AboutPage.tsx
//
// «من نحن» — صفحة ثقة، فكل ما فيها يجب أن يكون صحيحاً.
//
// ⚠️ كانت تعرض «500+ مطعم ومتجر» و«10K+ طلب شهرياً» و«99% رضا» و«دعم
// 24/7» — أرقامٌ لا مصدر لها، وتناقض صفحة التواصل (الأحد–الخميس). تاجرٌ
// يكتشف رقماً مختلقاً واحداً لا يصدّق بعده شيئاً. الآن حقائق يمكن التحقّق
// منها من المنصّة نفسها: العملة، العمولة، المحافظات، التصدير.

import React from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  IoArrowBack, IoDownload, IoWallet, IoCash, IoLanguage, IoChatbubbles, IoShieldCheckmark,
  IoRestaurant, IoStorefront
} from 'react-icons/io5';
import SiteShell, { PageHero, SiteCta } from '@/components/marketing/SiteShell';

const FACTS = [
  { value: 'بالليرة', label: 'الأسعار والاشتراك والدفع بالليرة السورية' },
  { value: '0٪', label: 'عمولة من المنصّة على مبيعاتك' },
  { value: '14', label: 'محافظة تحدّد لكلٍّ منها سعر شحنك' },
  { value: 'دقائق', label: 'من التسجيل إلى رابط متجرٍ يعمل' }
];

const PRINCIPLES = [
  { icon: IoWallet, title: 'المال يصلك مباشرة', desc: 'الزبون يدفع نقداً عند الاستلام أو يحوّل إلى محفظة شام كاش الخاصة بك. لا يمرّ شيءٌ من مبيعاتك عبرنا.' },
  { icon: IoCash, title: 'أسعار واضحة', desc: 'خطة مجانية دائمة، وخطط مدفوعة بسعرٍ شهريّ معلن بالليرة. وتستطيع شراء ميزة واحدة دون تغيير خطتك.' },
  { icon: IoDownload, title: 'بياناتك ملكك', desc: 'منتجاتك وطلباتك وزبائنك تُصدَّر بملفّات CSV متى شئت، بلا رسوم خروج ولا احتجاز.' },
  { icon: IoLanguage, title: 'عربيّ من الأساس', desc: 'اللوحة عربية بالكامل، وواجهة متجرك بالعربية والإنجليزية لزبائنك داخل سوريا وخارجها.' },
  { icon: IoChatbubbles, title: 'دعم بلغتك', desc: 'فريق الدعم يتحدّث العربية ويعرف السوق المحلي، عبر واتساب والبريد.' },
  { icon: IoShieldCheckmark, title: 'الأمان أولاً', desc: 'كل الاتصال عبر HTTPS، وكلمات المرور مخزّنة مشفّرة، وكل موظف يرى ما تسمح له به فقط.' }
];

const AboutPage: React.FC = () => (
  <SiteShell>
    <Helmet>
      <title>من نحن — شام ستورز</title>
      <meta
        name="description"
        content="شام ستورز منصة سورية لإنشاء المتاجر الإلكترونية والقوائم الرقمية للمطاعم: أسعار بالليرة، دفع عبر شام كاش أو نقداً، وبلا عمولة على المبيعات."
      />
    </Helmet>

    <PageHero
      eyebrow="من نحن"
      title={<>نبني أدوات البيع أونلاين <em>للسوق السوري</em></>}
      lead="شام ستورز منصّة يُنشئ بها صاحب المتجر أو المطعم واجهة بيعٍ على الإنترنت خلال دقائق — ويديرها من لوحة واحدة، بالليرة، وبالطرق التي يدفع بها زبونه فعلاً."
    />

    <section className="sp-section is-white">
      <div className="ss-container sp-split">
        <div className="sp-prose">
          <span className="sp-kicker">لماذا بدأنا</span>
          <h2 className="sp-h2" style={{ margin: '8px 0 18px' }}>أدوات عالمية لا تناسب واقعنا</h2>
          <p>
            المنصّات العالمية تفترض بطاقات ائتمان وبوّابات دفع وأسعاراً بالدولار وشحناً عبر شركاتٍ لا تعمل هنا.
            والتاجر السوري يبيع بالليرة، ويقبض نقداً أو عبر شام كاش، ويشحن بين المحافظات بطريقته.
          </p>
          <p>
            بنينا شام ستورز من هذا الواقع: متجر أو منيو برابطٍ باسمك، طلبات تصلك لحظياً، كاشير لمحلّك من المخزون نفسه،
            وتسويقٌ يعيد زبونك — دون أن تحتاج مبرمجاً أو بطاقة ائتمان.
          </p>
        </div>
        <div className="sp-facts">
          {FACTS.map((f) => (
            <div key={f.label} className="sp-fact">
              <b>{f.value}</b>
              <span>{f.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>

    <section className="sp-section">
      <div className="ss-container">
        <div className="sp-head is-center">
          <span className="sp-kicker">ما نلتزم به</span>
          <h2 className="sp-h2">ستّة مبادئ تحكم كل ما نبنيه</h2>
        </div>
        <div className="sp-grid">
          {PRINCIPLES.map((p) => (
            <div key={p.title} className="sp-card">
              <span className="sp-icon"><p.icon /></span>
              <h3>{p.title}</h3>
              <p>{p.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>

    <section className="sp-section is-white">
      <div className="ss-container">
        <div className="sp-head is-center">
          <span className="sp-kicker">لمن المنصّة</span>
          <h2 className="sp-h2">مطعم أو متجر — منصّة واحدة</h2>
        </div>
        <div className="sp-grid-2">
          <div className="sp-card">
            <span className="sp-icon"><IoRestaurant /></span>
            <h3>للمطاعم والمقاهي</h3>
            <p>قائمة رقمية بالصور ورموز QR للطاولات، طلبات داخل المطعم وتوصيل واستلام، حجز الطاولات، ومقاسات وإضافات لكل صنف — يطلب الزبون من هاتفه بلا تطبيق.</p>
          </div>
          <div className="sp-card">
            <span className="sp-icon"><IoStorefront /></span>
            <h3>للمتاجر</h3>
            <p>متجر إلكتروني بقوالب جاهزة، مخزون وأصناف بخيارات، شحن بين المحافظات، كوبونات وولاء، وكاشير للمحلّ من المخزون نفسه.</p>
          </div>
        </div>
        <div style={{ textAlign: 'center', marginTop: 24 }}>
          <Link to="/platform" className="ss-btn ss-btn-ghost">شاهد كل الميزات <IoArrowBack /></Link>
        </div>
      </div>
    </section>

    <SiteCta />
  </SiteShell>
);

export default AboutPage;
