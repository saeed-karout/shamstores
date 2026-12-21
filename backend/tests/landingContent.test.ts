import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { GOVERNORATES } from '../src/config/syria';
import { RESERVED_PATHS, isReservedSubdomain } from '../src/services/domain.service';
import { STATIC_PAGES, GUIDE_PAGES } from '../src/services/sitemap.service';

const content = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, '../../frontend/src/content', name), 'utf8'));

// صفحات الهبوط تربط كل محافظة بـ /souq/<المحافظة> من نسخةٍ في الواجهة؛
// محافظةٌ تُضاف أو يتغيّر رمزها هنا وحدها كانت ستُنتج رابطاً ميتاً هناك
test('landing governorates match the backend list', () => {
  const list = content('governorates.json');
  assert.deepEqual(
    list.map((g: { code: string; name: string }) => [g.code, g.name]),
    GOVERNORATES.map((g) => [g.code, g.name])
  );
});

test('landing page names cannot be taken by a business', () => {
  for (const path of Object.keys(content('landing.json').pages)) {
    const name = path.replace(/^\//, '');
    assert.ok(RESERVED_PATHS.has(name), `${name} missing from RESERVED_PATHS`);
    assert.ok(isReservedSubdomain(name), `${name} missing from RESERVED_SUBDOMAINS`);
  }
});

test('every landing page is in the sitemap, with its updated date', () => {
  const inSitemap = new Map(STATIC_PAGES.map((p) => [p.path, p.updated]));
  for (const [path, page] of Object.entries<any>(content('landing.json').pages)) {
    assert.ok(inSitemap.has(path), `${path} missing from STATIC_PAGES`);
    assert.equal(inSitemap.get(path), page.updated, `${path}: updated differs from landing.json`);
  }
});

test('sitemap dates are real dates, never in the future', () => {
  for (const { path, updated } of STATIC_PAGES) {
    if (path === '/souq') continue;
    assert.match(updated || '', /^\d{4}-\d{2}-\d{2}$/, `${path}: updated`);
    assert.ok(new Date(updated!).getTime() <= Date.now(), `${path}: updated is in the future`);
  }
});

// ==================== الأدلّة ====================

const guideFiles = () =>
  readdirSync(join(__dirname, '../../frontend/src/content/guides'))
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .map((f) => ({ file: f.replace(/\.json$/, ''), ...content(`guides/${f}`) }));

test('guides section name cannot be taken by a business', () => {
  assert.ok(RESERVED_PATHS.has('guides'), 'guides missing from RESERVED_PATHS');
  assert.ok(isReservedSubdomain('guides'), 'guides missing from RESERVED_SUBDOMAINS');
});

// المسوّدة noindex على الحافّة: في الخريطة كانت ستُرسل الزاحف إلى صفحةٍ تقول له «لا تفهرسني»
test('sitemap lists exactly the published guides, with their updated date', () => {
  const published = guideFiles()
    .filter((g) => !g.draft && !g.placeholder)
    .map((g) => [g.slug, g.updated])
    .sort();
  assert.deepEqual(GUIDE_PAGES.map((g) => [g.slug, g.updated]).sort(), published);
});

// روابط الأدلّة في التذييل وصفحات الهبوط تُقرأ من _links.json لا من نصوص الأدلة
test('guide links match the guide files', () => {
  const files = guideFiles()
    .filter((g) => !g.placeholder)
    .map((g) => ({ slug: g.slug, h1: g.h1, draft: g.draft }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
  const links = [...content('guides/_links.json')].sort((a, b) => a.slug.localeCompare(b.slug));
  assert.deepEqual(links, files);
});

test('guide files have a slug matching their name and the required fields', () => {
  for (const g of guideFiles()) {
    assert.equal(g.slug, g.file, `${g.file}.json: slug must match the file name`);
    if (g.placeholder) {
      assert.equal(g.draft, true, `${g.slug}: a placeholder stays a draft`);
      continue;
    }
    for (const key of ['title', 'description', 'h1', 'date', 'updated', 'lead', 'landing']) assert.ok(g[key], `${g.slug}: ${key}`);
    assert.match(g.updated, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Array.isArray(g.sections) && g.sections.length > 0, `${g.slug}: sections`);
    assert.ok(Array.isArray(g.faqs) && g.faqs.length > 0, `${g.slug}: faqs`);
  }
});
