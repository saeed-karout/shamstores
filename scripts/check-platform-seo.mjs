// scripts/check-platform-seo.mjs
//
// يفحص ما يراه الزاحف بلا جافاسكربت في صفحات المنصّة: يمرّر index.html عبر
// withPlatformSeo (functions/_platformSeo.js) ويتحقّق من الحالة والعنوان
// وH1 والرابط القانوني وعدد الكلمات والبيانات المنظّمة.
//
// بلا شبكة: HTMLRewriter بديلٌ بسيط يكفي المحدِّدات المستعملة هناك، و/api/plans
// خططٌ ثابتة هنا. التشغيل من جذر المستودع:
//   node scripts/check-platform-seo.mjs

import { build } from '../frontend/node_modules/esbuild/lib/main.js';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- بيئة الحافّة ----------

const PLANS = [
  { slug: 'free', name: 'Free', price: 0, isActive: true, maxProducts: 50, maxMenuItems: 50, maxOrders: 100, maxUsers: 1, hasOnlineOrders: true, hasTableQr: true, features: [] },
  { slug: 'trial-coupon', name: 'Trial', price: 0, isActive: true, features: [] },
  { slug: 'pro', name: 'Pro', price: 9, isActive: true, maxProducts: 500, maxMenuItems: 500, maxOrders: 1000, maxUsers: 3, hasOnlineOrders: true, hasTableQr: true, hasCoupons: true, features: ['pos'] },
  { slug: 'business', name: 'Business', price: 25, isActive: true, maxProducts: 99999, maxMenuItems: 99999, maxOrders: 99999, maxUsers: 10, hasOnlineOrders: true, hasTableQr: true, hasCustomDomain: true, features: ['pos', 'pwa'] }
];

// متاجر وهمية لقسمٍ واحد؛ الأقسام الأخرى فارغة فيغيب قسمها من الصفحة
const SOUQ = { fashion: [{ id: 'b1', name: 'متجر تجربة للأزياء', url: 'https://fashion-test.shamstores.com/', governorateName: 'حلب' }] };
let launchOn = true;
const json = (data) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });

globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  if (u.pathname === '/api/plans') return json({ data: launchOn ? PLANS : PLANS.filter((p) => p.slug !== 'trial-coupon') });
  if (u.pathname === '/api/souq/businesses') return json({ success: true, data: { items: SOUQ[u.searchParams.get('cat')] || [] } });
  if (String(url).endsWith('/api/public/addons')) return new Response(JSON.stringify({ data: [] }), { headers: { 'content-type': 'application/json' } });
  return new Response('not found', { status: 404 });
};

const attrRe = (sel) => {
  const m = sel.match(/^(\w+)\[(\w+)="([^"]+)"\]$/);
  return m && new RegExp(`<${m[1]}\\b[^>]*\\b${m[2]}="${m[3].replace(/[+]/g, '\\+')}"[^>]*>`, 'g');
};

/** بديلٌ لـ HTMLRewriter يكفي ما تستعمله _platformSeo.js: العنوان والوسوم والرأس و#root */
globalThis.HTMLRewriter = class {
  constructor() { this.handlers = []; }
  on(selector, handler) { this.handlers.push([selector, handler]); return this; }
  async transformText(html) {
    for (const [sel, { element }] of this.handlers) {
      if (sel === 'head') {
        let extra = '';
        element({ append: (h) => { extra += h; } });
        html = html.replace('</head>', `${extra}</head>`);
      } else if (sel === 'title' || sel === '#root' || sel === 'script[type="application/ld+json"]') {
        const re = sel === 'title' ? /(<title>)[\s\S]*?(<\/title>)/ : sel === '#root' ? /(<div id="root">)[\s\S]*?(<\/div>)/ : /(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/;
        let inner = null;
        element({ setInnerContent: (h, o) => { inner = o?.html ? h : h.replace(/</g, '&lt;'); } });
        if (inner !== null) html = html.replace(re, (_, a, b) => `${a}${inner}${b}`);
      } else {
        const re = attrRe(sel);
        if (!re) throw new Error(`selector not supported: ${sel}`);
        html = html.replace(re, (tag) => {
          let out = tag;
          element({ setAttribute: (k, v) => { out = out.replace(new RegExp(`${k}="[^"]*"`), `${k}="${String(v).replace(/"/g, '&quot;')}"`); } });
          return out;
        });
      }
    }
    return html;
  }
  transform(response) {
    const headers = new Headers(response.headers);
    return new Response(response.text().then((t) => this.transformText(t)).then((t) => t), { status: response.status, headers });
  }
};

// Response لا يقبل Promise جسماً: نحلّه قبل الإنشاء
const RealResponse = globalThis.Response;
globalThis.Response = class extends RealResponse {
  constructor(body, init) {
    if (body && typeof body.then === 'function') {
      super(null, init);
      this._pending = body;
    } else super(body, init);
  }
  async text() { return this._pending ? this._pending : super.text(); }
};

// ---------- الحزمة ----------

const dir = mkdtempSync(join(tmpdir(), 'platform-seo-'));
const out = join(dir, 'platform.mjs');
await build({ entryPoints: [join(ROOT, 'functions/_platformSeo.js')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'error' });
const { withPlatformSeo, isPlatformPage } = await import(pathToFileURL(out).href);
const guidesOut = join(dir, 'guides.mjs');
await build({ entryPoints: [join(ROOT, 'frontend/src/content/guides/index.js')], bundle: true, format: 'esm', platform: 'neutral', outfile: guidesOut, logLevel: 'error' });
const { GUIDES, publishedGuides } = await import(pathToFileURL(guidesOut).href);
const linksOut = join(dir, 'links.mjs');
await build({ entryPoints: [join(ROOT, 'frontend/src/content/guides/links.js')], bundle: true, format: 'esm', platform: 'neutral', outfile: linksOut, logLevel: 'error' });
const { relatedLinks } = await import(pathToFileURL(linksOut).href);
const slugOut = join(dir, 'slug.mjs');
await build({ entryPoints: [join(ROOT, 'functions/[slug].js')], bundle: true, format: 'esm', platform: 'neutral', outfile: slugOut, logLevel: 'error' });
const slugFn = await import(pathToFileURL(slugOut).href);
rmSync(dir, { recursive: true, force: true });

const INDEX = readFileSync(join(ROOT, 'frontend/index.html'), 'utf8');
const render = async (path) => {
  const res = await withPlatformSeo(new Request(`https://shamstores.com${path}`), new RealResponse(INDEX, { headers: { 'content-type': 'text/html' } }), {});
  return { status: res.status, html: await res.text(), seo: res.headers.get('x-sham-seo'), res };
};

// ---------- الفحوص ----------

const social = JSON.parse(readFileSync(join(ROOT, 'frontend/src/content/social.json'), 'utf8'));
const landing = JSON.parse(readFileSync(join(ROOT, 'frontend/src/content/landing.json'), 'utf8'));
// العبارة التي يجب أن يحملها H1، والحدّ الأدنى لكلمات النصّ المحقون
const TARGETS = {
  '/online-store-syria': ['متجر إلكتروني في سوريا', 1200],
  '/menu-qr': ['منيو إلكتروني QR', 1200],
  '/pricing': ['أسعار', 800],
  '/restaurant-online-ordering': ['طلبات مطعمك أونلاين', 1000],
  '/cafe-menu': ['منيو إلكتروني', 800],
  '/clothing-store': ['متجر ملابس أونلاين', 800],
  '/electronics-store': ['متجر إلكترونيات أونلاين', 800],
  '/beauty-store': ['متجر تجميل وعطور أونلاين', 800],
  '/pharmacy-online': ['متجر أونلاين لصيدليتك', 600],
  '/grocery-online': ['بقالتك أونلاين', 800]
};
// الأدلّة: العبارة في H1، والحدّ الأدنى لكلمات النصّ المحقون (1,200 في الخطة)
const GUIDE_TARGETS = {
  'how-to-create-online-store-syria': 'متجراً إلكترونياً في سوريا',
  'online-payment-syria': 'طرق الدفع للمتجر الإلكتروني في سوريا',
  'how-to-make-qr-menu': 'منيو QR',
  'usd-pricing-syp-sales': 'التسعير بالدولار والبيع بالليرة',
  'delivery-fees-syria': 'أجرة التوصيل',
  'whatsapp-vs-online-store': 'واتساب أم متجر إلكتروني'
};
const CASES = [
  ...GUIDES.map((g) => {
    if (!GUIDE_TARGETS[g.slug]) throw new Error(`no target phrase for guide ${g.slug}`);
    return { path: `/guides/${g.slug}`, phrase: GUIDE_TARGETS[g.slug], minWords: 1200, faq: true, guide: g };
  }),
  ...Object.keys(landing.pages).map((path) => {
    if (!TARGETS[path]) throw new Error(`no target phrase for ${path}`);
    return { path, phrase: TARGETS[path][0], minWords: TARGETS[path][1], faq: true, landing: true };
  }),
  { path: '/faq', faq: true },
  { path: '/about' },
  { path: '/' }
];

let failed = 0;
const check = (ok, label) => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok ' : '  FAIL'} ${label}`);
};
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');
const words = (s) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

const titles = new Map();
for (const c of CASES) {
  const { status, html, seo, res } = await render(c.path);
  c.res = res;
  console.log(`\n${c.path}`);
  check(status === 200 && seo === 'platform', `status ${status}, x-sham-seo ${seo}`);
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  titles.set(title, [...(titles.get(title) || []), c.path]);
  const root = (html.match(/<div id="root">([\s\S]*?)<\/div>\s*(?:<script|<\/body>|<noscript)/) || [])[1] || html.split('<div id="root">')[1] || '';
  const h1s = [...root.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1]);
  check(h1s.length === 1, `one H1 (${h1s.length})`);
  const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  check(canonical === `https://shamstores.com${c.path === '/' ? '/' : c.path}`, `canonical ${canonical}`);
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let types = [];
  try {
    types = ld.flatMap((j) => JSON.parse(j)['@graph'] || []).flatMap((n) => [n['@type'], n.breadcrumb?.['@type']]).filter(Boolean);
    check(true, 'JSON-LD parses');
  } catch (e) {
    check(false, `JSON-LD parses: ${e.message}`);
  }
  const org = ld.flatMap((j) => JSON.parse(j)['@graph'] || []).find((n) => n['@type'] === 'Organization');
  check(
    JSON.stringify(org?.sameAs) === JSON.stringify(social.profiles.map((p) => p.href)) && org?.contactPoint?.telephone === social.whatsapp.phone,
    'Organization has the official profiles and phone'
  );
  if (c.path !== '/') check(types.includes('BreadcrumbList'), 'BreadcrumbList');
  if (c.faq) check(types.includes('FAQPage'), 'FAQPage');
  if (c.guide) {
    const g = c.guide;
    check(types.includes('Article'), 'Article');
    check(title.length >= 50 && title.length <= 60, `title length ${title.length}`);
    const desc = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/) || [])[1] || '';
    check(desc.length >= 140 && desc.length <= 160, `description length ${desc.length}`);
    check(h1s[0]?.includes(c.phrase), `H1 has «${c.phrase}»`);
    const n = words(text(root));
    check(n >= c.minWords && n <= 2200, `words in injected text ${n} (${c.minWords}–2,000 plus navigation)`);
    const robots = (html.match(/<meta\s+name="robots"\s+content="([^"]*)"/) || [])[1] || '';
    const header = c.res.headers.get('x-robots-tag') || '';
    if (g.draft) check(robots.startsWith('noindex') && header.startsWith('noindex'), `draft is noindex (meta «${robots}», header «${header}»)`);
    else check(!robots.startsWith('noindex') && !header, 'published guide is indexable');
    check(root.includes(`href="${g.landing}"`), `links its landing page ${g.landing}`);
    check(relatedLinks(g).every((r) => root.includes(`href="${r.href}"`)), `${relatedLinks(g).length} related links`);
    const known = (href) => landing.pages[href] || GUIDES.some((x) => `/guides/${x.slug}` === href) || isPlatformPage(href);
    check(g.related.every((r) => known(r.href)), 'every related link is a real page');
    check(g.related.some((r) => r.href.startsWith('/guides/') && r.href !== c.path), 'links another guide');
    check(g.faqs.length >= 4 && g.faqs.length <= 8, `${g.faqs.length} FAQs`);
    check(!/\[للمراجعة\]/.test(root), 'no visible review markers');
  }
  if (c.landing) {
    const page = landing.pages[c.path];
    check(title.length >= 50 && title.length <= 60, `title length ${title.length}`);
    const desc = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/) || [])[1] || '';
    check(desc.length >= 140 && desc.length <= 160, `description length ${desc.length}`);
    check(h1s[0]?.includes(c.phrase), `H1 has «${c.phrase}»`);
    const n = words(text(root));
    check(n >= c.minWords, `words in injected text ${n} (min ${c.minWords})`);
    const has = (key) => page.sections.some((s) => s[key]);
    if (has('governorates')) check((root.match(/href="\/souq\/[a-z-]+"/g) || []).length >= 14, 'links to the 14 governorates');
    if (has('plans')) check(root.includes('النموّ: 9$ شهرياً') && root.includes('الأعمال: 25$ شهرياً'), 'live plans listed');
    if (has('table')) check(/<table[\s\S]*<th scope="row"/.test(root), 'comparison table');
    if (page.english) check(root.includes('lang="en"'), 'English section');
    check(page.faqs.length >= 4 && page.faqs.length <= 12, `${page.faqs.length} FAQs`);
    check(page.related.length >= 3 && page.related.every((r) => root.includes(`href="${r.href}"`)), `${page.related.length} related links`);
    const others = page.related.filter((r) => landing.pages[r.href] && r.href !== c.path);
    check(others.length >= 3, `links ${others.length} other landing pages`);
    check(page.guides?.length === 2 && page.guides.every((s) => GUIDES.some((g) => g.slug === s)), 'names two real guides');
    check(
      page.guides.every((s) => root.includes(`href="/guides/${s}"`) === publishedGuides.some((g) => g.slug === s)),
      'links its guides once published, never a draft'
    );
    if (page.souq) {
      const shown = root.includes(page.souq.title);
      check(shown === !!SOUQ[page.souq.cat], `souq stores ${shown ? 'shown' : 'hidden'} for ${page.souq.cat}`);
    }
    if (has('launch')) check(root.includes('باقة الانطلاق'), 'launch offer shown while active');
  }
}
// العرض الموقوف لا يُذكر
launchOn = false;
{
  console.log('\n/pricing with the launch offer stopped');
  const { html } = await render('/pricing');
  const root = html.split('<div id="root">')[1] || '';
  check(!root.includes('باقة الانطلاق'), 'launch offer hidden');
  launchOn = true;
}

// مسارٌ من جزءٍ واحد يمرّ بـ functions/[slug].js أيضاً: المحجوز يُمرَّر، لا ٤٠٤
console.log('\nfunctions/[slug].js');
for (const path of [...Object.keys(landing.pages), '/guides']) {
  const slug = path.slice(1);
  let passed = false;
  const res = await slugFn.onRequestGet({
    request: new Request(`https://shamstores.com${path}`),
    params: { slug },
    env: {},
    waitUntil: () => {},
    next: async () => {
      passed = true;
      return new RealResponse(INDEX, { headers: { 'content-type': 'text/html' } });
    }
  });
  check(passed && res.status === 200 && res.headers.get('x-sham-seo') === 'reserved', `${path} reserved, not 404`);
}

// الفهرس: لا مسوّدة فيه، وهو noindex ما دام لا دليل منشوراً
{
  console.log('\n/guides');
  const { status, html, seo, res } = await render('/guides');
  check(status === 200 && seo === 'platform', `status ${status}, x-sham-seo ${seo}`);
  const root = html.split('<div id="root">')[1] || '';
  check((root.match(/<h1[^>]*>/g) || []).length === 1, 'one H1');
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  check(title.length >= 50 && title.length <= 60, `title length ${title.length}`);
  titles.set(title, [...(titles.get(title) || []), '/guides']);
  const desc = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/) || [])[1] || '';
  check(desc.length >= 140 && desc.length <= 160, `description length ${desc.length}`);
  check((html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] === 'https://shamstores.com/guides', 'canonical');
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  check(ld.some((j) => (j['@graph'] || []).some((n) => n['@type'] === 'CollectionPage' && n.breadcrumb?.['@type'] === 'BreadcrumbList')), 'CollectionPage + BreadcrumbList');
  for (const g of GUIDES) {
    const listed = root.includes(`href="/guides/${g.slug}"`);
    check(listed === !g.draft, `${g.slug} ${g.draft ? 'draft not listed' : 'listed'}`);
  }
  const robots = (html.match(/<meta\s+name="robots"\s+content="([^"]*)"/) || [])[1] || '';
  const indexable = publishedGuides.length > 0;
  check(robots.startsWith('noindex') === !indexable && !!res.headers.get('x-robots-tag') === !indexable, `index ${indexable ? 'indexable' : 'noindex while empty'}`);
  const nav = (html.match(/href="\/guides"/g) || []).length;
  check(indexable || nav <= 1, 'NAV hides «الأدلة» until a guide is published');
}

// دليلٌ لا وجود له: ٤٠٤ لا نسخةٌ من الصفحة الرئيسية
for (const path of ['/guides/nope', '/guides/online-store-license-syria', '/guides/how-to-make-qr-menu/extra']) {
  const { status, html, seo } = await render(path);
  check(status === 404 && seo === 'not-found' && /noindex/.test(html), `${path} → 404 (${status}, ${seo})`);
}

// كل ملفّ دليلٍ في المجلّد مُدرَجٌ في index.js، إلا الملفّ الفارغ الذي ينتظر مختصاً
{
  const files = readdirSync(join(ROOT, 'frontend/src/content/guides')).filter((f) => f.endsWith('.json') && !f.startsWith('_'));
  for (const f of files) {
    const g = JSON.parse(readFileSync(join(ROOT, 'frontend/src/content/guides', f), 'utf8'));
    const listed = GUIDES.some((x) => x.slug === g.slug);
    check(g.placeholder ? !listed && g.draft === true : listed, `${f} ${g.placeholder ? 'placeholder, not served' : 'in index.js'}`);
  }
}

const solutions = JSON.parse(readFileSync(join(ROOT, 'frontend/src/content/solutions.json'), 'utf8'));
check(solutions.every((s) => landing.pages[s.href]), 'every solution link has a page');
const home = (await render('/')).html;
check(Object.keys(landing.pages).every((p) => home.includes(`href="${p}"`)), 'home links every landing page');
check(home.includes('href="/guides"') === publishedGuides.length > 0, 'home links /guides once a guide is published');

for (const [title, paths] of titles) check(paths.length === 1, `title unique: ${title.slice(0, 40)}… ${paths.join(', ')}`);

// جوجل يرسم الصفحة بالـ API: حظره يجعل كل متجرٍ «لا يمكن الوصول إلى المتجر»
const robotsTxt = readFileSync(join(ROOT, 'frontend/public/robots.txt'), 'utf8');
check(!/^Disallow:\s*\/(api|assets)/m.test(robotsTxt), 'robots.txt lets crawlers fetch the API and assets');

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
