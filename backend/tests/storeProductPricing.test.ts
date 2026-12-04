import assert from 'node:assert/strict';
import { setImmediate as waitForImmediate } from 'node:timers/promises';
import test from 'node:test';
import prisma from '../src/services/prisma';
import { getProduct, updateProduct } from '../src/controllers/storeController';
import { hasValidOptionPriceDeltas, normalizeOptions, validateSelection } from '../src/services/productOptions.service';

test('product color options retain palette metadata and legacy labels', () => {
  const options = normalizeOptions([
    {
      name: 'اللون',
      nameEn: 'Color',
      type: 'single',
      required: false,
      values: [
        { label: 'زيتي', labelEn: 'Olive', hex: '#8a9a5b', colorId: 'color-1', priceDelta: 5 },
        { label: 'كحلي', priceDelta: 0 }
      ]
    }
  ]);

  assert.equal(options[0].nameEn, 'Color');
  assert.deepEqual(options[0].values, [
    { label: 'زيتي', priceDelta: 5, image: null, labelEn: 'Olive', hex: '#8A9A5B', colorId: 'color-1' },
    { label: 'كحلي', priceDelta: 0, image: null }
  ]);
});

test('option price deltas preserve negative and decimal numbers through selection pricing', () => {
  const options = normalizeOptions([
    {
      name: 'الموديل',
      type: 'single',
      required: true,
      values: [
        { label: 'ب ماغ عدد 1', priceDelta: 0 },
        { label: 'ب ماغ عدد 2', priceDelta: 50.5 },
        { label: 'أصغر', priceDelta: -20.25 }
      ]
    }
  ]);

  assert.deepEqual(options[0].values.map((value) => value.priceDelta), [0, 50.5, -20.25]);
  assert.equal(validateSelection(options, [{ name: 'الموديل', value: 'ب ماغ عدد 2', priceDelta: 999 }]).priceDelta, 50.5);
  assert.equal(validateSelection(options, [{ name: 'الموديل', value: 'أصغر' }]).priceDelta, -20.25);
  assert.equal(validateSelection(options, undefined).priceDelta, 0);
  const porcelainOptions = normalizeOptions([{
    name: 'الموديل',
    type: 'single',
    required: true,
    values: [
      { label: 'ب ماغ عدد 1', priceDelta: 0 },
      { label: 'ب ماغ عدد 2', priceDelta: 50 }
    ]
  }]);
  assert.equal(3100 + validateSelection(porcelainOptions, [{ name: 'الموديل', value: 'ب ماغ عدد 1' }]).priceDelta, 3100);
  assert.equal(3100 + validateSelection(porcelainOptions, [{ name: 'الموديل', value: 'ب ماغ عدد 2' }]).priceDelta, 3150);
  assert.equal(hasValidOptionPriceDeltas([{ values: [{ priceDelta: Infinity }] }]), false);
  assert.equal(hasValidOptionPriceDeltas([{ values: [{ priceDelta: '12.5' }] }]), false);
  assert.equal(hasValidOptionPriceDeltas([{ values: [{ priceDelta: '' }] }]), true);
});

test('PATCH persists priceDelta and a subsequent GET returns it', async () => {
  const db = prisma as any;
  const methods = {
    productFindFirst: db.product.findFirst,
    productFindUnique: db.product.findUnique,
    productUpdate: db.product.update,
    storeFindUnique: db.store.findUnique,
    extendedSettingFindUnique: db.extendedPlatformSetting.findUnique,
    platformSettingFindUnique: db.platformSetting.findUnique
  };
  const existing = { id: 'product-1', storeId: 'store-1', price: 2500, originalPrice: null, stock: 0 };
  let savedProduct: any = null;

  db.product.findFirst = async () => savedProduct || existing;
  db.product.findUnique = async () => ({ ...existing, stock: 0 });
  db.product.update = async ({ data }: { data: Record<string, unknown> }) => {
    savedProduct = { ...existing, ...data };
    return savedProduct;
  };
  db.store.findUnique = async () => ({
    id: 'store-1',
    pricingCurrency: 'SYP',
    usdRateSource: 'platform',
    customUsdRate: null,
    customUsdRateUpdatedAt: null,
    priceRoundingStep: 0
  });
  db.extendedPlatformSetting.findUnique = async () => null;
  db.platformSetting.findUnique = async () => null;

  try {
    let response: any;
    const req = {
      params: { id: 'product-1' },
      query: {},
      body: {
        price: 3100,
        originalPrice: 2850,
        options: [{
          name: 'الموديل',
          type: 'single',
          required: true,
          values: [
            { label: 'ب ماغ عدد 1', priceDelta: 0 },
            { label: 'ب ماغ عدد 2', priceDelta: 50.5 }
          ]
        }]
      },
      user: { id: 'owner-1', role: 'owner', storeId: 'store-1' }
    };
    const res = {
      status() { return this; },
      json(body: unknown) { response = body; return this; }
    };

    await updateProduct(req as any, res as any);
    await waitForImmediate();

    assert.equal(response.success, true);
    assert.equal(response.data.price, 3100);
    assert.equal(response.data.originalPrice, 2850);
    assert.deepEqual(response.data.options[0].values.map((value: any) => value.priceDelta), [0, 50.5]);

    await getProduct(req as any, res as any);
    assert.equal(response.success, true);
    assert.deepEqual(response.data.options[0].values.map((value: any) => value.priceDelta), [0, 50.5]);
  } finally {
    db.product.findFirst = methods.productFindFirst;
    db.product.findUnique = methods.productFindUnique;
    db.product.update = methods.productUpdate;
    db.store.findUnique = methods.storeFindUnique;
    db.extendedPlatformSetting.findUnique = methods.extendedSettingFindUnique;
    db.platformSetting.findUnique = methods.platformSettingFindUnique;
  }
});
