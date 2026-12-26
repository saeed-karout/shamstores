import assert from 'node:assert/strict';
import test from 'node:test';
import { createHandleGate } from '../src/utils/businessHandles';
import { createDueCheck } from '../src/schedulers/dueWork';
import { noteWrite } from '../src/utils/dataCache';

test('الاسم المجهول يُرفض من الذاكرة، والمتجر الجديد يظهر فوراً', async () => {
  const rows = [{ slug: 'Aura', subdomain: 'aura-shop' }, { slug: 'café', subdomain: null }];
  let loads = 0;
  const known = createHandleGate(async () => { loads += 1; return rows; });
  for (const name of ['webmail', 'ftp', 'wp-json', '.env', '']) assert.equal(await known(name), false, name);
  for (const name of ['aura', 'AURA', 'aura-shop', 'cafe']) assert.equal(await known(name), true, name);
  // ما ليس لاتينياً يُترك للقاعدة: مقارنتها أدقّ من مقارنتنا
  assert.equal(await known('متجر'), true);
  assert.equal(loads, 1);

  rows.push({ slug: 'webmail', subdomain: null });
  noteWrite('Store', 'create');
  assert.equal(await known('webmail'), true);
  assert.equal(loads, 2);
});

test('فشل القراءة يصل إلى المسار ولا يُحفظ «غير موجود»', async () => {
  let fail = true;
  const known = createHandleGate(async () => {
    if (fail) throw new Error('db');
    return [{ slug: 'aura', subdomain: null }];
  });
  await assert.rejects(known('aura'));
  fail = false;
  assert.equal(await known('aura'), true);
});

test('المهمّة تنتظر موعدها بلا قراءة، وتعمل حين يحين أو تتغيّر البيانات أو تفشل القراءة', async () => {
  let at: number | null = 1000;
  let loads = 0;
  const due = createDueCheck(async () => { loads += 1; return at; });
  assert.equal(await due(500), false);
  assert.equal(await due(999), false);
  assert.equal(await due(1000), true);
  assert.equal(loads, 1);
  at = null;
  noteWrite('Subscription', 'update');
  assert.equal(await due(5000), false);
  assert.equal(loads, 2);
  assert.equal(await createDueCheck(async () => { throw new Error('db'); })(0), true);
});
