import assert from 'node:assert/strict';
import test from 'node:test';
import { variantsOf, tokenize } from '../src/controllers/searchController';
import { diffFields } from '../src/services/audit.service';

test('synonyms: a customer writing «موبايل» also searches «هاتف» and «جوال»', () => {
  const v = variantsOf('موبايل');
  assert.equal(v[0], 'موبايل');
  assert.ok(v.includes('هاتف'));
  assert.ok(v.includes('جوال'));
});

test('synonym lookup tolerates hamza and taa marbuta spelling', () => {
  assert.ok(variantsOf('أريكة').includes('كنبة'));
  assert.ok(variantsOf('ساعه').includes('watch'));
});

test('the definite article is stripped when enough of the word remains', () => {
  assert.ok(variantsOf('الساعة').includes('ساعة'));
  assert.ok(variantsOf('بالعسل').includes('عسل'));
  assert.ok(variantsOf('بالعسل').includes('honey'), 'synonyms apply to the stripped form too');
  assert.deepEqual(variantsOf('الف'), ['الف'], 'too short to strip');
});

test('words with no synonyms stay as typed, and variants are capped', () => {
  assert.deepEqual(variantsOf('زعتر'), ['زعتر']);
  assert.ok(variantsOf('موبايل').length <= 8);
  assert.deepEqual(tokenize('  موبايل   سامسونج '), ['موبايل', 'سامسونج']);
});

test('audit diff keeps only fields that actually changed', () => {
  assert.equal(diffFields({ price: 100, cost: 50 }, { price: 100, cost: 50 }, ['price', 'cost']), null);
  assert.deepEqual(diffFields({ price: 100, cost: 50 }, { price: 120, cost: 50 }, ['price', 'cost']), { price: { from: 100, to: 120 } });
});

test('audit diff treats equal JSON and null/undefined as unchanged', () => {
  const settings = { shamCash: { enabled: true, wallet: '123' } };
  assert.equal(diffFields({ paymentSettings: settings }, { paymentSettings: JSON.parse(JSON.stringify(settings)) }, ['paymentSettings']), null);
  assert.equal(diffFields({ originalPrice: null }, { originalPrice: undefined }, ['originalPrice']), null);
  const changed = diffFields({ paymentSettings: settings }, { paymentSettings: { shamCash: { enabled: true, wallet: '999' } } }, ['paymentSettings']);
  assert.deepEqual((changed!.paymentSettings.to as any).shamCash.wallet, '999');
});
