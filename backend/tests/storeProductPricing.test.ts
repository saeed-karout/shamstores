import assert from 'node:assert/strict';
import { setImmediate as waitForImmediate } from 'node:timers/promises';
import test from 'node:test';
import prisma from '../src/services/prisma';
import { updateProduct } from '../src/controllers/storeController';
import { normalizeOptions } from '../src/services/productOptions.service';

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

test('PATCH stores the submitted price and originalPrice', async () => {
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

  db.product.findFirst = async () => existing;
  db.product.findUnique = async () => ({ ...existing, stock: 0 });
  db.product.update = async ({ data }: { data: Record<string, unknown> }) => ({ ...existing, ...data });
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
      body: { price: 3100, originalPrice: 2850 },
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
  } finally {
    db.product.findFirst = methods.productFindFirst;
    db.product.findUnique = methods.productFindUnique;
    db.product.update = methods.productUpdate;
    db.store.findUnique = methods.storeFindUnique;
    db.extendedPlatformSetting.findUnique = methods.extendedSettingFindUnique;
    db.platformSetting.findUnique = methods.platformSettingFindUnique;
  }
});
