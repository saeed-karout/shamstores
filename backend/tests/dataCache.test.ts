import assert from 'node:assert/strict';
import test from 'node:test';
import { createDataCache, noteTransaction, noteWrite } from '../src/utils/dataCache';

const counter = () => {
  let loads = 0;
  return { load: async () => { loads += 1; return loads; }, get loads() { return loads; } };
};

test('المحفوظ يُعاد بلا قراءة حتى تُكتب بيانات تخصّه', async () => {
  const cache = createDataCache<number>({ ttlMs: 60_000, max: 10 });
  const c = counter();
  await Promise.all([cache('a', c.load), cache('a', c.load), cache('a', c.load)]);
  assert.equal(c.loads, 1);
  for (const model of ['StorefrontEvent', 'Notification', 'Order']) noteWrite(model, 'createMany');
  noteWrite('User', 'update');
  await cache('a', c.load);
  assert.equal(c.loads, 1);
  // متجرٌ أو منتج أو خطّة أو إعداد — وكل جدولٍ جديد لا نعرفه بعد
  for (const [i, model] of ['Store', 'Product', 'Plan', 'ExtendedPlatformSetting', 'NewTable', undefined].entries()) {
    noteWrite(model, 'update');
    assert.equal(await cache('a', c.load), i + 2);
  }
});

test('كتابةٌ أثناء القراءة لا تُبقي القديم، وفشل القراءة لا يُحفظ', async () => {
  const cache = createDataCache<string>({ ttlMs: 60_000 });
  await cache('a', async () => { noteWrite('Store', 'update'); return 'old'; });
  assert.equal(await cache('a', async () => 'new'), 'new');
  await assert.rejects(cache('b', async () => { throw new Error('db'); }));
  assert.equal(await cache('b', async () => 'ok'), 'ok');
});

test('من قرأ قبل إتمام المعاملة لا يبقى على القديم بعدها', async () => {
  const cache = createDataCache<string>({ ttlMs: 60_000 });
  await noteTransaction(async () => {
    noteWrite('Product', 'updateMany');
    await cache('a', async () => 'before commit');
  });
  assert.equal(await cache('a', async () => 'after commit'), 'after commit');
});

test('المهلة القصوى والحدّ الأعلى للعدد', async () => {
  const cache = createDataCache<number>({ ttlMs: 20, max: 2 });
  const c = counter();
  await cache('a', c.load);
  await new Promise((resolve) => setTimeout(resolve, 40));
  await cache('a', c.load);
  assert.equal(c.loads, 2);
  await cache('b', c.load);
  await cache('c', c.load);
  await cache('a', c.load);
  assert.equal(c.loads, 5);
});
