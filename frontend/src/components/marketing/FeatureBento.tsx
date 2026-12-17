// frontend/src/components/marketing/FeatureBento.tsx
//
// «أدوات تاجرٍ محترف، بلا تعقيد» — شبكة بنتو في ثلاث مجموعات (البيع، الإدارة،
// النموّ). البطاقات العريضة تحمل لقطةً حقيقية من متاجر العرض ولوحتها،
// والأيقونات من Phosphor (ثنائية اللون) بدل مربّعات التدرّج العامّة.
//
// المحتوى صادق: كل ميزة هنا موجودة في اللوحة اليوم، وما يتبع خطةً أعلى أو
// إضافةً مدفوعة مُعلَّم — والتفصيل الكامل لكل خطة في جدول المقارنة بالأسعار.

import React from 'react';
import { Link } from 'react-router-dom';
import {
  PiQrCodeDuotone, PiBellRingingDuotone, PiPackageDuotone, PiMopedDuotone, PiUsersThreeDuotone,
  PiTicketDuotone, PiMegaphoneDuotone, PiBarcodeDuotone, PiHandshakeDuotone, PiChartLineUpDuotone,
  PiGlobeHemisphereEastDuotone, PiTranslateDuotone
} from 'react-icons/pi';
import type { IconType } from 'react-icons';

type Visual = 'orders' | 'pos' | 'stock' | 'domain' | 'coupon' | 'analytics';

interface Tile {
  icon: IconType;
  title: string;
  desc: string;
  tag?: string;
  wide?: boolean;
  visual?: Visual;
}

interface Group {
  key: 'sell' | 'manage' | 'grow';
  num: string;
  title: string;
  lead: string;
  tiles: Tile[];
}

const GROUPS: Group[] = [
  {
    key: 'sell',
    num: '01',
    title: 'البيع',
    lead: 'من أوّل مسحٍ للرمز حتى باب الزبون — وفي محلّك أيضاً.',
    tiles: [
      {
        icon: PiBellRingingDuotone,
        title: 'طلبات حيّة',
        desc: 'كلّ طلب يصل لحظياً مع تنبيه صوتيّ وإشعار متصفّح ورسالة تيليغرام، وزبونك يتابع حالته حتى التسليم.',
        wide: true,
        visual: 'orders'
      },
      {
        icon: PiQrCodeDuotone,
        title: 'قائمة رقمية ورموز QR',
        desc: 'رمز لكل طاولة، والطلب يصل مطبخك برقمها. تعديل الأسعار فوريّ بلا إعادة طباعة.'
      },
      {
        icon: PiMopedDuotone,
        title: 'توصيل وشحن',
        desc: 'سائقوك بتتبّعٍ مباشر، وأجرة شحن لكل محافظة من المحافظات الأربع عشرة.'
      },
      {
        icon: PiBarcodeDuotone,
        title: 'كاشير POS',
        desc: 'بِع من المحلّ بمسح الباركود بكاميرا الهاتف، وإيصال قابل للطباعة، وملخّص الوردية — والمخزون ينقص تلقائياً.',
        tag: 'خطط مختارة أو إضافة',
        wide: true,
        visual: 'pos'
      }
    ]
  },
  {
    key: 'manage',
    num: '02',
    title: 'الإدارة',
    lead: 'منتجاتك وزبائنك وواجهتك — مرتّبة وتحت يدك.',
    tiles: [
      {
        icon: PiPackageDuotone,
        title: 'منتجات ومخزون',
        desc: 'تصنيفات فرعية، وسوم، خيارات مقاس ولون، صور متعددة، وتنبيه قبل نفاد الكمية.',
        wide: true,
        visual: 'stock'
      },
      {
        icon: PiUsersThreeDuotone,
        title: 'زبائنك في مكان واحد',
        desc: 'من يعود ومن انقطع، وسجلّ طلبات كلّ زبون، وتصدير بملفّ CSV.'
      },
      {
        icon: PiTranslateDuotone,
        title: 'عربي وإنجليزي، ليرة ودولار',
        desc: 'واجهة بلغتين، والأسعار بالدولار بسعر صرف موحّد على المنصّة.',
        tag: 'اللغتان: خطة أو إضافة'
      },
      {
        icon: PiGlobeHemisphereEastDuotone,
        title: 'نطاقك الخاص',
        desc: 'رابط فرعيّ مجانيّ فوراً، أو اربط نطاقك بسجلّ CNAME واحد مع شهادة SSL تلقائية.',
        tag: 'النطاق الخاص: خطة أو إضافة',
        wide: true,
        visual: 'domain'
      }
    ]
  },
  {
    key: 'grow',
    num: '03',
    title: 'النموّ',
    lead: 'أدوات تعيد الزبون، وتجلب زبوناً جديداً، وتقول لك ما ينجح.',
    tiles: [
      {
        icon: PiTicketDuotone,
        title: 'كوبونات وعروض',
        desc: 'خصم بنسبة أو مبلغ، بحدّ أدنى وتاريخ انتهاء وعدد استخدامات — وأقسام عروض تبرز ما تريد بيعه.',
        tag: 'الخطط المدفوعة أو إضافة',
        wide: true,
        visual: 'coupon'
      },
      {
        icon: PiMegaphoneDuotone,
        title: 'حملات ورسائل تلقائية',
        desc: 'تذكير بالسلّة المتروكة، ورسالة لمن انقطع — لمن وافق فقط.'
      },
      {
        icon: PiHandshakeDuotone,
        title: 'مسوّقون بالعمولة',
        desc: 'رابط لكل مسوّق، وعمولة تُحسب تلقائياً ولا تُستحقّ إلا باكتمال الطلب.',
        tag: 'خطط مختارة أو إضافة'
      },
      {
        icon: PiChartLineUpDuotone,
        title: 'تحليلات ومالية',
        desc: 'رحلة الزائر حتى الطلب، ومصادر الزيارات، والربح الفعليّ لكل طلب.',
        tag: 'التحليلات: خطة أو إضافة',
        wide: true,
        visual: 'analytics'
      }
    ]
  }
];

// ===== لقطات حقيقية من متاجر العرض ولوحتها =====

const SHOTS: Record<Visual, { src: string; w: number; h: number; alt: string }> = {
  orders: { src: 'crop-orders', w: 780, h: 900, alt: 'قائمة الطلبات في لوحة التاجر' },
  pos: { src: 'crop-pos', w: 900, h: 657, alt: 'سلّة الكاشير مع المنتجات' },
  stock: { src: 'crop-stock', w: 900, h: 354, alt: 'جدول المخزون مع تنبيه الكمية المنخفضة' },
  domain: { src: 'desk-yasmin-boutique-800', w: 800, h: 500, alt: 'متجر «بوتيك ياسمين» على رابطه' },
  coupon: { src: 'crop-offers', w: 750, h: 580, alt: 'قسم الحسومات في متجر «لمسة»' },
  analytics: { src: 'crop-chart', w: 900, h: 600, alt: 'رسم المبيعات لآخر سبعة أيام' }
};

const VisualView: React.FC<{ kind: Visual }> = ({ kind }) => {
  const s = SHOTS[kind];
  return (
    <div className="ss-bn-vis">
      {kind === 'domain' && <span className="ss-bn-url latin">demo-yasmin-boutique.shamstores.com</span>}
      <img src={`/images/showcase/${s.src}.webp`} alt={s.alt} width={s.w} height={s.h} loading="lazy" decoding="async" />
    </div>
  );
};

// ضوءٌ خفيف يتبع المؤشّر على البطاقة — متغيّران فقط، بلا إعادة رسم React
const onTileMove = (e: React.PointerEvent<HTMLElement>) => {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - r.left}px`);
  el.style.setProperty('--my', `${e.clientY - r.top}px`);
};

const FeatureBento: React.FC = () => (
  <section id="features" className="ss-section ss-bn" aria-labelledby="features-title">
    <div className="ss-container">
      <div className="ss-section-head ss-reveal">
        <span className="ss-eyebrow">كل ما تحتاجه</span>
        <h2 id="features-title" className="ss-h2">أدوات تاجرٍ محترف، بلا تعقيد</h2>
        <p className="ss-lead">
          كلّ ميزة هنا موجودة في لوحتك اليوم. ما يتبع خطةً أعلى أو إضافةً مدفوعة مُعلَّمٌ بوضوح،
          والتفصيل الكامل في جدول الأسعار.
        </p>
        <Link to="/platform" className="ss-btn ss-btn-ghost">كل ميزات المنصة</Link>
      </div>

      <div className="ss-bn-groups">
        {GROUPS.map((g) => (
          <div key={g.key} className={`ss-bn-group is-${g.key}`} aria-labelledby={`bn-${g.key}`}>
            <header className="ss-bn-ghead ss-reveal">
              <span className="ss-bn-num latin">{g.num}</span>
              <h3 id={`bn-${g.key}`}>{g.title}</h3>
              <p>{g.lead}</p>
            </header>
            <div className="ss-bn-grid">
              {g.tiles.map((t, i) => (
                <article
                  key={t.title}
                  className={`ss-bn-tile ss-reveal ${t.wide ? 'is-wide' : ''}`}
                  style={{ ['--d' as any]: `${i * 90}ms` }}
                  onPointerMove={onTileMove}
                >
                  <div className="ss-bn-copy">
                    <div className="ss-bn-top">
                      <span className="ss-bn-icon"><t.icon /></span>
                      {t.tag && <span className="ss-bn-tag">{t.tag}</span>}
                    </div>
                    <h4>{t.title}</h4>
                    <p>{t.desc}</p>
                  </div>
                  {t.visual && <VisualView kind={t.visual} />}
                </article>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  </section>
);

export default FeatureBento;
