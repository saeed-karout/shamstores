import assert from 'node:assert/strict';
import test from 'node:test';
import { refineCards, isSouqSort, SouqProductCard } from '../src/services/souq.service';
import { resolveWebOrderSource } from '../src/services/orderPlacement.service';

const card = (id: string, price: number, over: Partial<SouqProductCard> = {}): SouqProductCard =>
  ({ id, kind: 'product', name: id, nameEn: null, price, originalPrice: null, image: null, soldOut: false, comingSoon: false, ratingAvg: 0, ratingCount: 0, business: {} as any, ...over });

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
