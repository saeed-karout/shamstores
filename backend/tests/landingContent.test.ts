import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GOVERNORATES } from '../src/config/syria';
import { RESERVED_PATHS, isReservedSubdomain } from '../src/services/domain.service';
import { STATIC_PAGES } from '../src/services/sitemap.service';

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

test('every landing page is in the sitemap', () => {
  const inSitemap = new Set(STATIC_PAGES.map((p) => p.path));
  for (const path of Object.keys(content('landing.json').pages)) {
    assert.ok(inSitemap.has(path), `${path} missing from STATIC_PAGES`);
  }
});
