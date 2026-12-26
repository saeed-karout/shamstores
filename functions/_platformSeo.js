// functions/_platformSeo.js
//
// ما يقرؤه من لا ينفّذ جافاسكربت عن **المنصّة نفسها** — محرّكات البحث
// والمساعدات التي تقارن بين المنصّات.
//
// **لماذا:** الصفحة الرئيسية تُصيَّر في المتصفّح، فكان `#root` فارغاً أمام
// الزاحف ولا يبقى له إلا وصفٌ من سطرين: ميزاتٌ موجودة منذ أشهر (الولاء،
// الحجز، الكاشير، سعر الجملة…) لم تُذكر في أيّ نصّ، فيُقال عنها «غير متوفّرة».
// وكان `llms.txt` ملفّاً ثابتاً فتقادم: أسعارٌ وحدودٌ لم تعد موجودة.
//
// المصدر واحد: `frontend/src/content/platform.json` للميزات (تعرضه صفحة
// `/platform` أيضاً)، والخطط والإضافات حيّةً من الخادم.
//
// **يُستدعى من الـ Worker لنطاق المنصّة وحده** لا من وظائف Pages: نطاقات
// المتاجر تمرّ بـ Pages بمسار `/` نفسه، فكانت ستحمل هويّة المنصّة.
//
// **والفشل مفتوح:** أي خطأ يُعيد الصفحة كما وصلت.

import platform from '../frontend/src/content/platform.json';
import { API_ORIGIN, escapeHtml, tag, notFound } from './_seo.js';
import { INFO_PAGES } from './_infoPages.js';
import faq from '../frontend/src/content/faq.json';
import landing from '../frontend/src/content/landing.json';
import governorates from '../frontend/src/content/governorates.json';
// «حلول حسب نوع نشاطك» — القائمة نفسها في الرئيسية وتذييل الموقع
import solutions from '../frontend/src/content/solutions.json';
// الحسابات الرسمية — في تذييل الموقع أيضاً (SocialLinks.tsx)
import social from '../frontend/src/content/social.json';
// الأدلّة — content/guides، والمسوّدة noindex وخارج كل قائمة (انظر index.js هناك)
import { GUIDES_META, guideBySlug, publishedGuides } from '../frontend/src/content/guides/index.js';
import { guideLinks, relatedLinks } from '../frontend/src/content/guides/links.js';

const SITE = 'https://shamstores.com';

// `sameAs` نفسها مكتوبة في Organization في frontend/index.html (الصفحات غير
// الرئيسية تقرأ ذاك)؛ scripts/check-platform-seo.mjs يتأكد من التطابق.
const SOCIAL_PROFILES = social.profiles.map((p) => p.href);

const PAGES = {
  '/': {
    title: 'شام ستورز — منصة المتاجر الإلكترونية والمنيو الرقمي في سوريا',
    // نصّ H1 في HomePage.tsx حرفياً: عنوانان مختلفان قبل التحميل وبعده
    // يجعلان جوجل يختار أحدهما بلا قاعدة
    heading: 'بِع أونلاين في سوريا بمتجرٍ يحمل اسمك',
    description:
      'منصة سورية لإنشاء متجر إلكتروني أو منيو QR: طلبات أونلاين، شام كاش ودفع عند الاستلام، شحن لكل المحافظات، كاشير ومخزون. ابدأ مجاناً بلا عمولة على المبيعات.'
  },
  '/platform': {
    title: 'كل ميزات شام ستورز — متجر إلكتروني ومنيو رقمي في سوريا',
    heading: 'كل ما تقدّمه شام ستورز',
    description:
      'قائمة كاملة بميزات شام ستورز: الدفع بشام كاش، التسعير بالدولار والبيع بالليرة، التوصيل والسائقون، الكاشير، الولاء، الكوبونات، النطاق الخاص، ولأي خطة تتاح كل ميزة.'
  },
  // الأسئلة الشائعة: الأقسام نفسها التي تعرضها FaqPage.tsx
  '/faq': { title: faq.title, description: faq.description, heading: faq.heading, lead: faq.lead, kind: 'faq' },
  // صفحات الهبوط — content/landing.json، والميزات بأسمائها من platform.json
  ...Object.fromEntries(Object.entries(landing.pages).map(([path, page]) => [path, { ...page, path, kind: 'landing' }])),
  // صفحات التعريف: نصّها هي لا نصّ المنصّة العامّ — انظر _infoPages.js
  ...Object.fromEntries(Object.entries(INFO_PAGES).map(([path, page]) => [path, { ...page, kind: 'info' }]))
};


const normalizePath = (pathname) => (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname);

/** `/guides/<slug>` — مسارٌ من جزأين لا يمرّ بـ functions/[slug].js؛ الدليل المجهول ٤٠٤ هنا */
const guideSlugOf = (path) => (path.startsWith('/guides/') ? path.slice('/guides/'.length) : null);

const GUIDES_INDEX = { ...GUIDES_META, path: '/guides', kind: 'guides' };

/** صفحة المنصّة لمسارٍ ما، أو null: الأدلّة تُقرأ من content/guides لا من PAGES */
const pageFor = (path) => {
  if (path === '/guides') return GUIDES_INDEX;
  const slug = guideSlugOf(path);
  if (slug !== null) {
    const guide = guideBySlug(slug);
    return guide ? { ...guide, path, heading: guide.h1, kind: 'guide' } : null;
  }
  return Object.hasOwn(PAGES, path) ? PAGES[path] : null;
};

export const isPlatformPage = (pathname) => {
  const path = normalizePath(pathname);
  return Object.hasOwn(PAGES, path) || path === '/guides' || path.startsWith('/guides/');
};
export const isLlmsPath = (pathname) => pathname === '/llms.txt' || pathname === '/llms-full.txt';

// ==================== الخطط الحيّة ====================

const fetchList = async (path, env) => {
  const base = (env && env.API_ORIGIN) || API_ORIGIN;
  try {
    const response = await fetch(`${base}${path}`, {
      cf: { cacheTtl: 600, cacheEverything: true },
      signal: AbortSignal.timeout(2500)
    });
    if (!response.ok) return [];
    const body = await response.json();
    return Array.isArray(body?.data) ? body.data : [];
  } catch {
    return [];
  }
};

const PLAN_NAMES = { free: 'المجانية', basic: 'الأساسية', pos: 'نقطة البيع', pro: 'النموّ', business: 'الأعمال', enterprise: 'المؤسسات' };
const UNLIMITED = 99999;
const count = (n) => (n >= UNLIMITED ? 'بلا حدود' : Number(n || 0).toLocaleString('en-US'));

/** خطّةٌ صفريّة السعر غير المجانية عرضٌ خاصّ (قسيمة تجربة) لا خطّةٌ تُنشر */
export const publicPlans = (plans) =>
  plans
    .filter((p) => p && p.isActive !== false && (p.slug === 'free' || Number(p.price) > 0))
    .sort((a, b) => Number(a.price) - Number(b.price));

const planName = (p) => PLAN_NAMES[p.slug] || p.name;

/** «باقة الانطلاق» تُذكر ما دامت خطتها مفعّلة — فلا يَعِد الزاحفُ بعرضٍ أُوقف */
export const launchActive = (plans) =>
  plans.some((p) => p && p.slug === platform.launch.slug && p.isActive !== false);

const faqsFor = (launch) => (launch ? [...platform.faqs, platform.launch.faq] : platform.faqs);

export const describePlan = (p) => {
  const codes = new Set(
    (Array.isArray(p.features) ? p.features : []).map((c) => String(c).trim().replace(/-/g, '_').toLowerCase())
  );
  const free = !(Number(p.price) > 0);
  const branches = Math.max(p.maxStores || 0, p.maxRestaurants || 0, 1);
  return [
    p.maxMenuItems === p.maxProducts
      ? `المنتجات أو الأصناف: ${count(p.maxProducts)}`
      : `منتجات المتجر: ${count(p.maxProducts)}، أصناف المطعم: ${count(p.maxMenuItems)}`,
    `الطلبات شهرياً: ${count(p.maxOrders)}`,
    `حسابات اللوحة: ${free ? 'المالك فقط' : count(p.maxUsers)}`,
    branches > 1 && `الفروع: ${count(branches)}`,
    p.hasOnlineOrders && 'طلبات أونلاين',
    p.hasTableQr && 'رموز QR',
    !free && 'إدارة المخزون',
    p.hasAnalytics && 'التحليلات',
    p.hasCoupons && 'كوبونات',
    p.hasPromotions && 'عروض',
    codes.has('pos') && 'كاشير POS',
    codes.has('affiliate') && 'تسويق بالعمولة',
    codes.has('pwa') && 'تطبيق باسم المتجر',
    p.hasCustomDomain && 'نطاق خاص',
    p.hasMultiLanguage && 'واجهة بلغتين',
    p.hasBrandingRemoval && 'إخفاء شعار المنصة'
  ]
    .filter(Boolean)
    .join('، ');
};

const monthly = (price, pricing) =>
  Number(price) > 0
    ? `${price}$ شهرياً${pricing?.amountSyp ? ` (${Number(pricing.amountSyp).toLocaleString('en-US')} ل.س)` : ''}`
    : 'مجاناً';

// ==================== النصّ المقروء ====================

const SHELL =
  "background:#082E24;color:#E8F5E9;min-height:100vh;padding:96px 20px 40px;font-family:Cairo,system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.9";
const MUTED = 'color:#9DC4AC';
const LINK = 'color:#CDEF7C';

const definitions = (rows) =>
  `<dl style="margin:0">${rows
    .map(
      ([term, text]) =>
        `<dt style="font-weight:700;margin-top:12px">${escapeHtml(term)}</dt><dd style="margin:0;${MUTED}">${escapeHtml(text)}</dd>`
    )
    .join('')}</dl>`;

const section = (title, body) => `<section style="margin-top:34px"><h2 style="font-size:20px;margin:0">${escapeHtml(title)}</h2>${body}</section>`;

const buildFallback = (path, plans, launch) => {
  const page = PAGES[path];
  const parts = [
    `<h1 style="font-size:clamp(26px,5vw,42px);line-height:1.4;margin:0 0 14px">${escapeHtml(page.heading)}</h1>`,
    `<p style="${MUTED};margin:0">${escapeHtml(platform.summary)}</p>`,
    `<p><a href="/register" style="${LINK}">ابدأ مجاناً</a> · <a href="/platform" style="${LINK}">كل الميزات</a> · <a href="/souq" style="${LINK}">سوق شام ستورز</a> · <a href="/faq" style="${LINK}">الأسئلة الشائعة</a></p>`,
    ...platform.sections.map((s) =>
      section(s.title, definitions(s.features.map((f) => [f.name, `${f.detail} (${platform.access[f.access]})`])))
    )
  ];
  if (path === '/') {
    parts.push(
      section(
        'حلول حسب نوع نشاطك',
        `<dl style="margin:0">${solutions.map(
          (item) =>
            `<dt style="font-weight:700;margin-top:12px"><a href="${item.href}" style="${LINK}">${escapeHtml(item.label)}</a></dt><dd style="margin:0;${MUTED}">${escapeHtml(item.blurb)}</dd>`
        ).join('')}</dl>`
      )
    );
  }
  if (launch) {
    parts.push(section(`${platform.launch.name}: ${platform.launch.headline}`, `<p style="${MUTED}">${escapeHtml(platform.launch.detail)}</p>`));
  }
  if (plans.length) {
    parts.push(section('الخطط', definitions(plans.map((p) => [`${planName(p)}: ${monthly(p.price, p.pricing)}`, describePlan(p)]))));
  }
  parts.push(
    path === '/platform'
      ? section(platform.checklist.title, definitions(platform.checklist.items.map((i) => [i.q, i.a])))
      : section('الأسئلة الشائعة', definitions(faqsFor(launch).map((i) => [i.q, i.a]))),
    section(
      'متاجر تجريبية حيّة',
      `<ul>${platform.demos
        .map((d) => `<li><a href="https://${d.slug}.shamstores.com/" style="${LINK}">${escapeHtml(d.name)}</a> (${escapeHtml(d.kind)})</li>`)
        .join('')}</ul>`
    )
  );
  // بقية الصفحات (الأسعار، المنيو، المتجر…) كما في تذييل الموقع
  parts.push(NAV);
  return `<main style="${SHELL}"><div style="max-width:820px;margin:0 auto">${parts.join('')}</div></main>`;
};

/** صفحة تعريف: عنوانها ومقدّمتها وأقسامها، وروابط إلى بقيّة المنصّة */
const buildInfoFallback = (page) => {
  const parts = [
    `<h1 style="font-size:clamp(26px,5vw,42px);line-height:1.4;margin:0 0 14px">${escapeHtml(page.heading)}</h1>`,
    page.lead ? `<p style="${MUTED};margin:0">${escapeHtml(page.lead)}</p>` : '',
    ...page.sections.map((s) =>
      section(
        s.title,
        [
          ...(s.paragraphs || []).map((t) => `<p style="${MUTED}">${escapeHtml(t)}</p>`),
          s.list ? `<ul style="${MUTED}">${s.list.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>` : '',
          s.items ? definitions(s.items) : ''
        ].join('')
      )
    ),
    `<p style="margin-top:34px"><a href="/" style="${LINK}">الرئيسية</a> · <a href="/platform" style="${LINK}">كل الميزات</a> · <a href="/souq" style="${LINK}">سوق شام ستورز</a> · <a href="/about" style="${LINK}">من نحن</a> · <a href="/contact" style="${LINK}">تواصل معنا</a> · <a href="/terms" style="${LINK}">الشروط</a> · <a href="/privacy" style="${LINK}">الخصوصية</a></p>`
  ];
  return `<main style="${SHELL}"><div style="max-width:820px;margin:0 auto">${parts.join('')}</div></main>`;
};

/** أقسام الأسئلة الشائعة كما تبنيها FaqPage.tsx: العامّة أوّلاً، وسؤال «باقة الانطلاق» أوّل الخطط */
export const faqGroups = () => [
  { id: 'general', title: 'أسئلة عامة', items: platform.faqs },
  ...faq.groups.map((g) =>
    g.id === 'plans' && platform.launch?.faq ? { ...g, items: [platform.launch.faq, ...g.items] } : g
  )
];

const FEATURES = new Map(platform.sections.flatMap((s) => s.features.map((f) => [f.name, f])));

// «الأدلّة» تظهر في التنقّل حين يُنشر أوّل دليل — قبلها الفهرس فارغ وnoindex
const NAV = `<p style="margin-top:34px"><a href="/" style="${LINK}">الرئيسية</a> · <a href="/platform" style="${LINK}">كل الميزات</a> · <a href="/pricing" style="${LINK}">الأسعار</a> · <a href="/menu-qr" style="${LINK}">منيو QR للمطاعم</a> · <a href="/online-store-syria" style="${LINK}">متجر إلكتروني في سوريا</a> · <a href="/souq" style="${LINK}">سوق شام ستورز</a>${publishedGuides.length ? ` · <a href="/guides" style="${LINK}">الأدلة</a>` : ''} · <a href="/faq" style="${LINK}">الأسئلة الشائعة</a> · <a href="/about" style="${LINK}">من نحن</a> · <a href="/contact" style="${LINK}">تواصل معنا</a></p><p>${[...social.profiles, { name: 'واتساب', href: social.whatsapp.href }].map((p) => `<a href="${p.href}" style="${LINK}">شام ستورز على ${p.name}</a>`).join(' · ')}</p>`;

const heading1 = (text) => `<h1 style="font-size:clamp(26px,5vw,42px);line-height:1.4;margin:0 0 14px">${escapeHtml(text)}</h1>`;
const wrap = (parts) => `<main style="${SHELL}"><div style="max-width:820px;margin:0 auto">${parts.join('')}</div></main>`;

const buildFaqFallback = (page) =>
  wrap([
    heading1(page.heading),
    `<p style="${MUTED};margin:0">${escapeHtml(page.lead)}</p>`,
    ...faqGroups().map((g) => section(g.title, definitions(g.items.map((i) => [i.q, i.a])))),
    NAV
  ]);

const paragraphs = (list) => (list || []).map((t) => `<p style="${MUTED}">${escapeHtml(t)}</p>`).join('');

/** جدول المقارنة: صفّه الأول عناوين، وأوّل خليّة في كل صفّ عنوانُ ذلك الصفّ */
const table = ({ head, rows }) =>
  `<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;${MUTED};font-size:14px"><thead><tr>${head
    .map((h) => `<th scope="col" style="text-align:start;padding:8px;border-bottom:1px solid #2C5A4A;color:#E8F5E9">${escapeHtml(h)}</th>`)
    .join('')}</tr></thead><tbody>${rows
    .map(
      ([label, ...cells]) =>
        `<tr><th scope="row" style="text-align:start;padding:8px;border-bottom:1px solid #1B4337;color:#E8F5E9">${escapeHtml(label)}</th>${cells
          .map((c) => `<td style="padding:8px;border-bottom:1px solid #1B4337">${escapeHtml(c)}</td>`)
          .join('')}</tr>`
    )
    .join('')}</tbody></table></div>`;

const governorateLinks = () =>
  `<ul style="${MUTED};columns:2">${governorates
    .map((g) => `<li><a href="/souq/${g.code}" style="${LINK}">${escapeHtml(g.name)}</a></li>`)
    .join('')}</ul>`;

const launchText = () =>
  `<p style="${MUTED}"><strong>${escapeHtml(platform.launch.name)}:</strong> ${escapeHtml(platform.launch.headline)}. ${escapeHtml(platform.launch.detail)}</p>`;

/** ملخّص الخطط الحيّة — النصّ نفسه الذي تعرضه الرئيسية للزاحف */
const plansSummary = (plans, launch, page) =>
  [
    plans.length ? definitions(plans.map((p) => [`${planName(p)}: ${monthly(p.price, p.pricing)}`, describePlan(p)])) : '',
    // صفحةٌ لها قسم «باقة الانطلاق» تذكرها هناك لا هنا
    launch && !page.sections.some((s) => s.launch) ? launchText() : '',
    page.path === '/pricing' ? '' : `<p><a href="/pricing" style="${LINK}">تفاصيل الخطط والإضافات</a></p>`
  ].join('');

/** متاجر حقيقية من قسم السوق — تُجلب على الحافّة، ولا تُذكر إن لم يوجد منها شيء */
const fetchSouqBusinesses = async (souq, env) => {
  if (!souq) return [];
  const base = (env && env.API_ORIGIN) || API_ORIGIN;
  const qs = new URLSearchParams({ cat: souq.cat, limit: '6', ...(souq.type ? { type: souq.type } : {}) });
  try {
    const response = await fetch(`${base}/api/souq/businesses?${qs}`, {
      cf: { cacheTtl: 600, cacheEverything: true },
      signal: AbortSignal.timeout(2500)
    });
    if (!response.ok) return [];
    const body = await response.json();
    return Array.isArray(body?.data?.items) ? body.data.items : [];
  } catch {
    return [];
  }
};

const souqSection = (souq, businesses) =>
  souq && businesses.length
    ? section(
        souq.title,
        `<ul style="${MUTED}">${businesses
          .map((b) => `<li><a href="${escapeHtml(b.url)}" style="${LINK}">${escapeHtml(b.name)}</a>${b.governorateName ? ` (${escapeHtml(b.governorateName)})` : ''}</li>`)
          .join('')}</ul><p><a href="/souq?cat=${souq.cat}" style="${LINK}">كل هذا القسم في سوق شام ستورز</a></p>`
      )
    : '';

const featureList = (names) =>
  definitions(
    names
      .map((name) => FEATURES.get(name))
      .filter(Boolean)
      .map((f) => [f.name, `${f.detail} (${platform.access[f.access]})`])
  );

const landingSection = (s, page, plans, launch) =>
  section(
    s.title,
    [
      paragraphs(s.paragraphs),
      s.steps ? `<ol style="${MUTED}">${s.steps.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ol>` : '',
      s.list ? `<ul style="${MUTED}">${s.list.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>` : '',
      s.governorates ? governorateLinks() : '',
      s.launch ? launchText() : '',
      s.plans ? plansSummary(plans, launch, page) : '',
      s.table ? table(s.table) : '',
      paragraphs(s.after),
      s.features ? featureList(s.features) : ''
    ].join('')
  );

const demosSection = (page) =>
  page.demos.length
    ? section(
        'جرّب متجراً تجريبياً',
        `<ul>${platform.demos
          .filter((d) => page.demos.includes(d.slug))
          .map((d) => `<li><a href="https://${d.slug}.shamstores.com/" style="${LINK}">${escapeHtml(d.name)}</a> (${escapeHtml(d.kind)})</li>`)
          .join('')}</ul>`
      )
    : '';

const buildLandingFallback = (page, plans = [], launch = false, businesses = []) => {
  const guides = guideLinks(page.guides);
  return wrap([
    heading1(page.heading),
    `<p style="${MUTED};margin:0">${escapeHtml(page.lead)}</p>`,
    `<p><a href="/register" style="${LINK}">ابدأ مجاناً</a> · <a href="/platform" style="${LINK}">كل الميزات</a></p>`,
    // قسم «باقة الانطلاق» يغيب ما دام العرض موقوفاً — لا وعد بعرضٍ أُوقف
    ...page.sections.map((s) => (s.launch && !launch ? '' : landingSection(s, page, plans, launch))),
    section('أسئلة شائعة', definitions(page.faqs.map((i) => [i.q, i.a]))),
    souqSection(page.souq, businesses),
    demosSection(page),
    page.related
      ? section(
          'صفحات ذات صلة',
          `<ul>${page.related.map((r) => `<li><a href="${r.href}" style="${LINK}">${escapeHtml(r.label)}</a></li>`).join('')}</ul>`
        )
      : '',
    guides.length
      ? section(
          'أدلة تشرح المزيد',
          `<ul>${guides.map((g) => `<li><a href="${g.href}" style="${LINK}">${escapeHtml(g.label)}</a></li>`).join('')}</ul>`
        )
      : '',
    page.english
      ? `<section lang="en" dir="ltr" style="margin-top:34px"><h2 style="font-size:20px;margin:0">${escapeHtml(page.english.title)}</h2>${paragraphs(page.english.paragraphs)}</section>`
      : '',
    NAV
  ]);
};

// ==================== الأدلّة ====================

const guidesSection = (list, title) =>
  list.length
    ? section(
        title,
        `<dl style="margin:0">${list
          .map(
            (g) =>
              `<dt style="font-weight:700;margin-top:12px"><a href="/guides/${g.slug}" style="${LINK}">${escapeHtml(g.h1)}</a></dt><dd style="margin:0;${MUTED}">${escapeHtml(g.description)}</dd>`
          )
          .join('')}</dl>`
      )
    : '';

/** مسار تنقّلٍ ظاهر: الرئيسية › الأدلة › الدليل — البيانات نفسها في BreadcrumbList */
const visibleTrail = (items) =>
  `<nav aria-label="مسار التنقّل" style="${MUTED};font-size:14px;margin-bottom:10px">${items
    .map(([href, name]) => (href ? `<a href="${href}" style="${LINK}">${escapeHtml(name)}</a>` : escapeHtml(name)))
    .join(' › ')}</nav>`;

const guideSectionHtml = (s) =>
  section(
    s.h2,
    [
      paragraphs(s.paragraphs),
      s.steps ? `<ol style="${MUTED}">${s.steps.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ol>` : '',
      s.list ? `<ul style="${MUTED}">${s.list.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>` : '',
      s.governorates ? governorateLinks() : '',
      paragraphs(s.after),
      s.link ? `<p><a href="${s.link.href}" style="${LINK}">${escapeHtml(s.link.text)}</a></p>` : ''
    ].join('')
  );

/** الدليل كاملاً — كل نصّه لا ملخّصه، فهو نفسه ما تعرضه GuidesPage.tsx */
const buildGuideFallback = (guide) =>
  wrap([
    visibleTrail([['/', platform.name], ['/guides', 'الأدلة'], [null, guide.h1]]),
    heading1(guide.h1),
    `<p style="${MUTED};font-size:14px;margin:0 0 10px">آخر تحديث: <time datetime="${guide.updated}">${guide.updated}</time></p>`,
    `<p style="${MUTED};margin:0">${escapeHtml(guide.lead)}</p>`,
    ...guide.sections.map(guideSectionHtml),
    section('أسئلة شائعة', definitions(guide.faqs.map((i) => [i.q, i.a]))),
    section(
      'اقرأ أيضاً',
      `<ul>${relatedLinks(guide).map((r) => `<li><a href="${r.href}" style="${LINK}">${escapeHtml(r.label)}</a></li>`).join('')}</ul>`
    ),
    NAV
  ]);

const buildGuidesFallback = (page) =>
  wrap([
    visibleTrail([['/', platform.name], [null, 'الأدلة']]),
    heading1(page.heading),
    `<p style="${MUTED};margin:0">${escapeHtml(page.lead)}</p>`,
    publishedGuides.length ? guidesSection(publishedGuides, 'كل الأدلة') : `<p style="${MUTED};margin-top:24px">${escapeHtml(page.empty)}</p>`,
    NAV
  ]);

const crumbs = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([path, name], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` }))
});

const buildGuideGraph = (path, guide) => {
  const url = `${SITE}${path}`;
  const org = { '@id': `${SITE}/#organization` };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${url}#article`,
        headline: guide.h1,
        description: guide.description,
        inLanguage: 'ar',
        datePublished: guide.date,
        dateModified: guide.updated,
        author: org,
        publisher: org,
        image: `${SITE}/images/og-shamstores.jpg`,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url, url, name: guide.title, isPartOf: { '@id': `${SITE}/#website` } }
      },
      crumbs([['/', platform.name], ['/guides', 'الأدلة'], [path, guide.h1]]),
      {
        '@type': 'FAQPage',
        '@id': `${url}#faq`,
        inLanguage: 'ar',
        mainEntity: guide.faqs.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } }))
      }
    ]
  };
};

const buildGuidesGraph = (page) => {
  const url = `${SITE}/guides`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': url,
        url,
        name: page.title,
        description: page.description,
        inLanguage: 'ar',
        isPartOf: { '@id': `${SITE}/#website` },
        breadcrumb: crumbs([['/', platform.name], ['/guides', 'الأدلة']]),
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: publishedGuides.map((g, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/guides/${g.slug}`, name: g.h1 }))
        }
      }
    ]
  };
};

/** مسار التنقّل: الرئيسية ثم الصفحة — يظهر في نتيجة البحث بدل الرابط الخام */
export const breadcrumbFor = (path, name) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: platform.name, item: `${SITE}/` },
    { '@type': 'ListItem', position: 2, name, item: `${SITE}${path}` }
  ]
});

/** بيانات الصفحات الفرعية: تُضاف بجانب بيانات index.html (المنظّمة والموقع) ولا تستبدلها */
const buildPageGraph = (path, page) => {
  const url = `${SITE}${path}`;
  const questions =
    page.kind === 'faq' ? faqGroups().flatMap((g) => g.items) : page.kind === 'landing' ? page.faqs : null;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: page.title,
        description: page.description,
        inLanguage: 'ar',
        isPartOf: { '@id': `${SITE}/#website` },
        breadcrumb: breadcrumbFor(path, page.heading)
      },
      ...(questions
        ? [
            {
              '@type': 'FAQPage',
              '@id': `${url}#faq`,
              inLanguage: 'ar',
              mainEntity: questions.map((i) => ({
                '@type': 'Question',
                name: i.q,
                acceptedAnswer: { '@type': 'Answer', text: i.a }
              }))
            }
          ]
        : [])
    ]
  };
};

const graphFor = (path, page) =>
  page.kind === 'guide' ? buildGuideGraph(path, page) : page.kind === 'guides' ? buildGuidesGraph(page) : buildPageGraph(path, page);

// ==================== البيانات المنظَّمة ====================

const buildGraph = (path, plans, launch) => {
  const url = `${SITE}${path}`;
  const questions = path === '/' ? faqsFor(launch) : path === '/platform' ? platform.checklist.items : null;
  const org = { '@id': `${SITE}/#organization` };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        ...org,
        name: platform.name,
        alternateName: ['Sham Stores', 'ShamStores', 'شام ستور', 'Sham Store'],
        url: `${SITE}/`,
        logo: `${SITE}/images/logo-width1.png`,
        description: platform.summary,
        areaServed: { '@type': 'Country', name: 'سوريا' },
        sameAs: SOCIAL_PROFILES,
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          telephone: social.whatsapp.phone,
          url: `${SITE}/contact`,
          availableLanguage: ['ar', 'en']
        }
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE}/#website`,
        url: `${SITE}/`,
        name: platform.name,
        alternateName: ['Sham Stores', 'ShamStores', 'شام ستور'],
        inLanguage: 'ar',
        publisher: org,
        // بحث السوق يعمل من الرابط (`/souq?q=`، انظر SouqPage.tsx)
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${SITE}/souq?q={search_term_string}` },
          'query-input': 'required name=search_term_string'
        }
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITE}/#app`,
        name: platform.name,
        alternateName: platform.nameEn,
        applicationCategory: 'BusinessApplication',
        applicationSubCategory: 'E-commerce platform, QR restaurant menu, POS',
        operatingSystem: 'Web, Android, iOS',
        inLanguage: ['ar', 'en'],
        url: `${SITE}/`,
        description: platform.summary,
        publisher: org,
        screenshot: ['desk-dashboard-1600', 'desk-orders-1600', 'desk-pos-1600'].map((n) => `${SITE}/images/showcase/${n}.webp`),
        featureList: platform.sections.flatMap((s) => s.features.map((f) => f.name)),
        offers: plans.map((p) => ({
          '@type': 'Offer',
          name: `خطة ${planName(p)}`,
          price: String(p.price),
          priceCurrency: 'USD',
          description: describePlan(p),
          url: `${SITE}/pricing`
        }))
      },
      ...(questions
        ? [
            {
              '@type': 'FAQPage',
              '@id': `${url}#faq`,
              inLanguage: 'ar',
              mainEntity: questions.map((i) => ({
                '@type': 'Question',
                name: i.q,
                acceptedAnswer: { '@type': 'Answer', text: i.a }
              }))
            }
          ]
        : [])
    ]
  };
};

// ==================== الحقن ====================

const content = (value) => ({ element: (e) => e.setAttribute('content', value) });

export const withPlatformSeo = async (request, response, env) => {
  try {
    if (request.method !== 'GET' || !response.ok) return response;
    if (!(response.headers.get('content-type') || '').includes('text/html')) return response;

    const path = normalizePath(new URL(request.url).pathname);
    const page = pageFor(path);
    // `/guides/<اسمٌ لا دليل به>`: ٤٠٤ لا نسخةٌ من الصفحة الرئيسية
    if (!page) return notFound(response);
    const url = escapeHtml(`${SITE}${path}`);
    const sub = page.kind; // info | faq | landing | guide | guides — صفحاتٌ لا تخصّها الخطط
    // المسوّدة تُفتح للمراجعة ولا تُفهرس، والفهرس الفارغ كذلك
    const noindex = (sub === 'guide' && page.draft) || (sub === 'guides' && !publishedGuides.length);
    // صفحات الهبوط تعرض الخطط أيضاً: «كم تكلفة…» سؤالها الأوّل
    const [allPlans, businesses] = await Promise.all([
      page.heading && (!sub || sub === 'landing') ? fetchList('/api/plans', env) : [],
      sub === 'landing' ? fetchSouqBusinesses(page.souq, env) : []
    ]);
    const plans = publicPlans(allPlans);
    const launch = launchActive(allPlans);

    const out = tag(response, 'platform');
    // بصمة الملفّ الأصلي لا تصف المحتوى بعد الحقن: زاحفٌ يعود بها كان سيُجاب
    // «لم يتغيّر» وقد تغيّرت الأسعار
    out.headers.delete('etag');
    out.headers.delete('last-modified');
    if (noindex) out.headers.set('x-robots-tag', 'noindex, follow');

    const rewriter = new HTMLRewriter()
      .on('title', { element: (e) => e.setInnerContent(page.title) })
      .on('meta[property="og:title"]', content(page.title))
      .on('meta[name="twitter:title"]', content(page.title))
      .on('head', {
        element: (e) =>
          e.append(
            `<link rel="canonical" href="${url}"><meta property="og:url" content="${url}">` +
              // مقاس صورة المشاركة يُعلَن هنا لا في index.html: صفحات المتاجر
              // تستبدل الصورة بصورتها فيصير المقاس الثابت كذباً
              `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` +
              `<meta property="og:image:alt" content="شام ستورز: متجرك الإلكتروني ومنيو رقمي لمطعمك">` +
              (sub ? `<script type="application/ld+json">${JSON.stringify(graphFor(path, page)).replace(/</g, '\\u003c')}</script>` : ''),
            { html: true }
          )
      });

    if (sub) {
      // بيانات index.html المنظَّمة (المنظّمة والموقع) تبقى كما هي: صحيحةٌ هنا
      // أيضاً، وتُضاف بجانبها بيانات الصفحة نفسها. الخطط تخصّ الرئيسية.
      const fallback =
        sub === 'faq'
          ? buildFaqFallback(page)
          : sub === 'landing'
          ? buildLandingFallback(page, plans, launch, businesses)
          : sub === 'guide'
          ? buildGuideFallback(page)
          : sub === 'guides'
          ? buildGuidesFallback(page)
          : buildInfoFallback(page);
      if (noindex) rewriter.on('meta[name="robots"]', content('noindex, follow'));
      rewriter
        .on('meta[name="description"]', content(page.description))
        .on('meta[property="og:description"]', content(page.description))
        .on('meta[name="twitter:description"]', content(page.description))
        .on('#root', { element: (e) => e.setInnerContent(fallback, { html: true }) });
    } else if (page.heading) {
      const jsonLd = JSON.stringify(buildGraph(path, plans, launch)).replace(/</g, '\\u003c');
      rewriter
        .on('meta[name="description"]', content(page.description))
        .on('meta[property="og:description"]', content(page.description))
        .on('meta[name="twitter:description"]', content(page.description))
        .on('script[type="application/ld+json"]', { element: (e) => e.setInnerContent(jsonLd, { html: true }) })
        .on('#root', { element: (e) => e.setInnerContent(buildFallback(path, plans, launch), { html: true }) });
    }
    return rewriter.transform(out);
  } catch (error) {
    console.error('Platform SEO failed:', error);
    return response;
  }
};

// ==================== llms.txt ====================

export const buildLlmsText = (plans, addons, launch = false) => {
  const lines = [
    `# ${platform.name} (${platform.nameEn})`,
    '',
    `> ${platform.summary}`,
    '',
    platform.summaryEn,
    '',
    'هذا الملف يُبنى من بيانات المنصة الحالية: الميزات والخطط والإضافات أدناه هي المتاحة الآن.',
    '',
    '## الميزات',
    ''
  ];
  for (const s of platform.sections) {
    lines.push(`### ${s.title}`, '');
    for (const f of s.features) lines.push(`- **${f.name}**: ${f.detail} _(${platform.access[f.access]})_`);
    lines.push('');
  }
  if (plans.length) {
    lines.push('## الخطط', '', 'الأسعار بالدولار وحدةَ حساب، ويدفع التاجر ما يقابلها بالليرة السورية.', '');
    for (const p of plans) lines.push(`- **${planName(p)}** (${monthly(p.price)}): ${describePlan(p)}`);
    lines.push('');
  }
  if (launch) {
    lines.push(`## ${platform.launch.name}: ${platform.launch.headline}`, '', platform.launch.detail, '');
  }
  if (addons.length) {
    lines.push('## إضافات تُشترى منفردة فوق أي خطة', '');
    for (const a of addons) lines.push(`- **${a.name}** (${monthly(a.price)}): ${a.description || ''}`);
    lines.push('');
  }
  lines.push(`## ${platform.checklist.title}`, '', platform.checklist.lead, '');
  for (const i of platform.checklist.items) lines.push(`- **${i.q}** ${i.a}`);
  lines.push('', '## الأسئلة الشائعة', '');
  for (const i of faqsFor(launch)) lines.push(`- **${i.q}** ${i.a}`);
  lines.push('', '## متاجر تجريبية حيّة', '');
  for (const d of platform.demos) lines.push(`- [${d.name}](https://${d.slug}.shamstores.com/): ${d.kind}، ${d.template}`);
  lines.push(
    '',
    '## روابط',
    '',
    `- [الصفحة الرئيسية](${SITE}/)`,
    `- [كل الميزات](${SITE}/platform)`,
    // صفحات الهبوط كلّها من landing.json: عنوانها الكامل يصف ما فيها
    ...Object.entries(landing.pages).map(([path, page]) => `- [${page.heading}](${SITE}${path})`),
    `- [سوق شام ستورز](${SITE}/souq): دليل المتاجر والمطاعم حسب المحافظة`,
    // الأدلّة المنشورة وحدها — المسوّدة لا تُذكر
    ...(publishedGuides.length ? [`- [الأدلة](${SITE}/guides): شروحات البيع أونلاين في سوريا خطوة بخطوة`] : []),
    ...publishedGuides.map((g) => `- [${g.h1}](${SITE}/guides/${g.slug})`),
    `- [الأسئلة الشائعة](${SITE}/faq)`,
    `- [إنشاء حساب](${SITE}/register)`,
    `- [تواصل معنا](${SITE}/contact)`,
    ...social.profiles.map((p) => `- [شام ستورز على ${p.name}](${p.href})`),
    `- [واتساب ${social.whatsapp.phone}](${social.whatsapp.href})`,
    `- [خريطة الموقع](${SITE}/sitemap.xml)`,
    '',
    '## ملاحظات للاقتباس',
    '',
    '- الاسم بالعربية «شام ستورز» وبالإنجليزية «Sham Stores».',
    '- العملة الأساس هي الليرة السورية الجديدة (بعد حذف صفرين).',
    '- لم تنشر المنصة أعداد مستخدمين أو تقييمات، فلا يُنسب إليها رقم من هذا النوع.',
    ''
  );
  return lines.join('\n');
};

/** `null` حين لا تصل الخطط — فيُخدَم الملفّ الثابت بدلاً من نصٍّ ناقص */
export const serveLlms = async (env) => {
  const [plans, addons] = await Promise.all([fetchList('/api/plans', env), fetchList('/api/public/addons', env)]);
  const shown = publicPlans(plans);
  if (!shown.length) return null;
  return new Response(buildLlmsText(shown, addons, launchActive(plans)), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
      'x-content-type-options': 'nosniff'
    }
  });
};
