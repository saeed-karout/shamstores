// frontend/src/components/marketing/PlatformShowcase.tsx
//
// لوحة التاجر كما هي: لقطاتٌ من حساب متجر العرض «تك زون». الشاشات نفسها
// يراها من يسجّل اليوم — لا رسمٌ يشبهها.

import React, { useState } from 'react';
import { BrandMark } from './Brand';
import { DeskImage, PhoneShot } from './Shots';

const SCREENS = [
  { key: 'dashboard', label: 'الرئيسية', path: 'dashboard', text: 'مبيعات اليوم، والطلبات التي تنتظر تأكيدك، وما قارب على النفاد.' },
  { key: 'orders', label: 'الطلبات', path: 'store/orders', text: 'غيّر الحالة بضغطة، واطبع الفاتورة والبوليصة، وأرسل رابط التتبّع على واتساب.' },
  { key: 'pos', label: 'الكاشير', path: 'store/pos', text: 'بِع في محلّك من المخزون نفسه الذي يبيع منه متجرك.' },
  { key: 'customers', label: 'الزبائن', path: 'store/customers', text: 'من يعود، ومن انقطع، وكم أنفق كلّ واحد.' }
];

const PlatformShowcase: React.FC = () => {
  const [active, setActive] = useState(SCREENS[0]);

  return (
    <section className="ss-section ss-dark ss-pf" aria-labelledby="pf-title">
      <div className="ss-container">
        <div className="ss-pf-head ss-reveal">
          <h2 id="pf-title" className="ss-h2">هذه لوحتك من أول يوم</h2>
          <p className="ss-lead">
            لقطات من لوحة «تك زون»، أحد متاجرنا التجريبية. الأرقام تجريبية، والشاشات هي نفسها التي ستعمل عليها.
          </p>
          <div className="ss-tabs" role="tablist" aria-label="شاشات لوحة التاجر">
            {SCREENS.map((s) => (
              <button key={s.key} role="tab" className="ss-tab" aria-selected={active.key === s.key} onClick={() => setActive(s)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ss-pf-stage ss-reveal" role="tabpanel" aria-label={active.label}>
          <div className="ss-pf-window">
            <div className="ss-pf-chrome" aria-hidden="true">
              <span className="ss-pf-dots"><i /><i /><i /></span>
              <span className="ss-pf-url latin">shamstores.com/{active.path}</span>
            </div>
            <DeskImage
              key={active.key}
              shot={active.key}
              alt={`شاشة ${active.label} في لوحة تحكّم شام ستورز`}
              sizes="(max-width: 1160px) 100vw, 1120px"
            />
          </div>
          <div className="ss-pf-phone">
            <PhoneShot key={active.key} shot={`phone-shop-${active.key}`} alt={`شاشة ${active.label} على الهاتف`} width={280} />
          </div>
          <p className="ss-pf-caption">{active.text}</p>
        </div>

        <div className="ss-pf-sign ss-reveal">
          <div className="ss-pf-word">
            <BrandMark size={34} color="#cdef7c" />
            <span className="latin">SHAM STORES</span>
          </div>
          <div className="ss-pf-motto">
            <b>أنت ركّز على تجارتك</b>
            <span>وشام ستورز يرتّب لك التجربة الرقمية</span>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PlatformShowcase;
