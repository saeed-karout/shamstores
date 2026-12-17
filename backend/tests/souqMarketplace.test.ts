import assert from 'node:assert/strict';
import test from 'node:test';
import { refineCards, isSouqSort, productFacets, SouqProductCard } from '../src/services/souq.service';
import { guessSouqCategory, productSouqCategory } from '../src/config/souq';
import { resolveWebOrderSource } from '../src/services/orderPlacement.service';

const card = (id: string, price: number, over: Partial<SouqProductCard> = {}): SouqProductCard =>
  ({ id, kind: 'product', name: id, nameEn: null, price, originalPrice: null, image: null, soldOut: false, comingSoon: false, ratingAvg: 0, ratingCount: 0, category: 'other', business: {} as any, ...over });

const items = [card('a', 300), card('b', 100, { soldOut: true }), card('c', 200), card('d', 100, { comingSoon: true }), card('e', 200)];

test('relevance order is kept when no refinement is asked', () => {
  assert.deepEqual(refineCards(items).map((c) => c.id), ['a', 'b', 'c', 'd', 'e']);
});

test('in-stock hides sold-out and coming-soon items', () => {
  assert.deepEqual(refineCards(items, { inStock: true }).map((c) => c.id), ['a', 'c', 'e']);
});

test('price sorting is stable: equal prices keep their relevance order', () => {
  assert.deepEqual(refineCards(items, { sort: 'price_asc' }).map((c) => c.id), ['b', 'd', 'c', 'e', 'a']);
  assert.deepEqual(refineCards(items, { sort: 'price_desc', inStock: true }).map((c) => c.id), ['a', 'c', 'e']);
  assert.deepEqual(items.map((c) => c.id), ['a', 'b', 'c', 'd', 'e'], 'the cached list must not be mutated');
});

test('only known sort values are accepted', () => {
  assert.equal(isSouqSort('price_asc'), true);
  assert.equal(isSouqSort('price; DROP'), false);
  assert.equal(isSouqSort(undefined), false);
});

test('a public order cannot claim to be a POS sale', () => {
  assert.equal(resolveWebOrderSource('pos', 'store'), 'store');
  assert.equal(resolveWebOrderSource(undefined, 'restaurant'), 'restaurant');
  assert.equal(resolveWebOrderSource('souq', 'store'), 'souq');
  assert.equal(resolveWebOrderSource('mobile', 'restaurant'), 'mobile');
  assert.equal(resolveWebOrderSource({ x: 1 }, 'store'), 'store');
});

test('category names merchants actually use map to the right souq category', () => {
  const expected: Record<string, string> = {
    'أدوات مطبخ': 'home', 'زينة رمضانية': 'home', 'اغطية طاولات': 'home', 'أدوات منزلية': 'home',
    'ألبسة': 'fashion', 'فساتين سهرة': 'fashion', 'مانطو شتوي ': 'fashion', 'رجالي': 'fashion', 'أحذية': 'fashion',
    'ألبسة أطفال': 'kids',
    'هواتف': 'electronics', 'حواسيب': 'electronics', 'صوتيات': 'electronics', 'ساعات ذكية': 'electronics',
    'شاشات وكاميرات': 'electronics',
    'عسل طبيعي': 'grocery', 'زهورات وأعشاب': 'grocery', 'بهارات وتوابل': 'grocery',
    'طواق': 'gifts', 'سلاسل فضة': 'gifts',
    'عطور': 'beauty', 'مكياج': 'beauty', 'عناية بالبشرة': 'beauty'
  };
  for (const [name, code] of Object.entries(expected)) assert.equal(guessSouqCategory(name), code, name);
  assert.equal(guessSouqCategory('خلطات خاصة'), null);
  assert.equal(guessSouqCategory(''), null);
});

test('the merchant choice wins over the guess, and the business category is the fallback', () => {
  assert.equal(productSouqCategory({ name: 'هواتف', souqCategory: 'gifts' }, 'other'), 'gifts');
  assert.equal(productSouqCategory({ name: 'هواتف', souqCategory: null }, 'other'), 'electronics');
  assert.equal(productSouqCategory({ name: 'خلطات خاصة', souqCategory: null }, 'grocery'), 'grocery');
  assert.equal(productSouqCategory({ name: 'x', souqCategory: 'not-a-code' }, 'home'), 'home');
  assert.equal(productSouqCategory(null, 'fashion'), 'fashion');
});

test('category filter and facets work on the product, not its store', () => {
  const mixed = [card('pan', 10, { category: 'home' }), card('dress', 20, { category: 'fashion' }), card('pot', 30, { category: 'home' })];
  assert.deepEqual(refineCards(mixed, { category: 'home' }).map((c) => c.id), ['pan', 'pot']);
  assert.deepEqual(productFacets(mixed), { home: 2, fashion: 1 });
});
