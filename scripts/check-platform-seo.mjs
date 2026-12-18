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
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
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

globalThis.fetch = async (url) => {
  if (String(url).endsWith('/api/plans')) return new Response(JSON.stringify({ data: PLANS }), { headers: { 'content-type': 'application/json' } });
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
const { withPlatformSeo } = await import(pathToFileURL(out).href);
rmSync(dir, { recursive: true, force: true });

const INDEX = readFileSync(join(ROOT, 'frontend/index.html'), 'utf8');
const render = async (path) => {
  const res = await withPlatformSeo(new Request(`https://shamstores.com${path}`), new RealResponse(INDEX, { headers: { 'content-type': 'text/html' } }), {});
  return { status: res.status, html: await res.text(), seo: res.headers.get('x-sham-seo') };
};

// ---------- الفحوص ----------

const landing = JSON.parse(readFileSync(join(ROOT, 'frontend/src/content/landing.json'), 'utf8'));
const CASES = [
  { path: '/online-store-syria', phrase: 'متجر إلكتروني في سوريا', minWords: 1200, faq: true, landing: true },
  { path: '/menu-qr', phrase: 'منيو إلكتروني QR', minWords: 1200, faq: true, landing: true },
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
  const { status, html, seo } = await render(c.path);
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
  if (c.path !== '/') check(types.includes('BreadcrumbList'), 'BreadcrumbList');
  if (c.faq) check(types.includes('FAQPage'), 'FAQPage');
  if (c.landing) {
    const page = landing.pages[c.path];
    check(title.length >= 50 && title.length <= 60, `title length ${title.length}`);
    const desc = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/) || [])[1] || '';
    check(desc.length >= 140 && desc.length <= 160, `description length ${desc.length}`);
    check(h1s[0]?.includes(c.phrase), `H1 has «${c.phrase}»`);
    const n = words(text(root));
    check(n >= c.minWords, `words in injected text ${n} (min ${c.minWords})`);
    check((root.match(/href="\/souq\/[a-z-]+"/g) || []).length >= 14, 'links to the 14 governorates');
    check(/الأساسية|النموّ: 9\$ شهرياً/.test(root) && root.includes('الأعمال: 25$ شهرياً'), 'live plans listed');
    check(/<table[\s\S]*<th scope="row"/.test(root), 'comparison table');
    check(root.includes('lang="en"'), 'English section');
    check(page.faqs.length >= 10 && page.faqs.length <= 12, `${page.faqs.length} FAQs`);
    check(page.related.every((r) => root.includes(`href="${r.href}"`)), 'related links');
  }
}
for (const [title, paths] of titles) check(paths.length === 1, `title unique: ${title.slice(0, 40)}… ${paths.join(', ')}`);

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
