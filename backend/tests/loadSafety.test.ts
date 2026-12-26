import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import prisma from '../src/services/prisma';
import { withStableOrder } from '../src/utils/stableOrder';
import { createIdleDisconnect } from '../src/utils/idleDisconnect';
import { recordEvents, flushEvents } from '../src/services/storefrontEvents.service';
import { isAcceptingOrders, recordOrderFailure, recordOrderSuccess } from '../src/services/orderHealth.service';
import { generalLimiter, publicOrderAddressLimiter, publicOrderLimiter } from '../src/middleware/security';

const event = (sessionId: string, type = 'view_store') => ({ type, sessionId });

test('أحداث زوّارٍ كثيرين تُكتب دفعةً واحدة، والمكرّر مرّة', async () => {
  const writes: any[][] = [];
  const table = prisma.storefrontEvent as any;
  const original = table.createMany;
  table.createMany = async ({ data }: any) => { writes.push(data); return { count: data.length }; };
  try {
    const scope = { businessType: 'store', businessId: 'shop1' } as any;
    for (let i = 0; i < 50; i += 1) await recordEvents(scope, [event(`s${i}`)]);
    assert.equal(await recordEvents(scope, [event('s1')]), 0);
    assert.equal(writes.length, 0);
    await flushEvents();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].length, 50);
    assert.ok(writes[0].every((row) => row.createdAt instanceof Date));

    // قاعدةٌ ترفض الكتابة لا تُسقط أحداً
    table.createMany = async () => { throw new Error('denied'); };
    await recordEvents(scope, [event('late')]);
    await flushEvents();
  } finally {
    table.createMany = original;
  }
});

test('ثلاثة إخفاقاتٍ متتالية تنبّه مرّةً واحدة، والنجاح يصفّر', () => {
  const alerts: string[] = [];
  const alert = async (_subject: string, body: string) => { alerts.push(body); };
  const t = 10_000_000;
  const failure = { code: 'P2010', message: 'هاتف الزبون 0999' };
  recordOrderFailure(failure, t, alert);
  recordOrderFailure(failure, t + 1, alert);
  recordOrderSuccess();
  recordOrderFailure(failure, t + 2, alert);
  recordOrderFailure(failure, t + 3, alert);
  assert.equal(isAcceptingOrders(t + 3), true);
  recordOrderFailure(failure, t + 4, alert);
  recordOrderFailure(failure, t + 5, alert);
  assert.equal(isAcceptingOrders(t + 5), false);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /P2010/);
  assert.doesNotMatch(alerts[0], /0999/);
  assert.equal(isAcceptingOrders(t + 31 * 60 * 1000), true);
  recordOrderSuccess();
});

test('حدود الطلبات: شبكةٌ مشتركة لا تُحظر، والزبون الواحد يُحدّ', async () => {
  const app = express();
  app.set('trust proxy', 'loopback');
  app.use(express.json());
  app.get('/read', generalLimiter, (_req, res) => { res.sendStatus(200); });
  app.post('/orders', publicOrderAddressLimiter, publicOrderLimiter, (_req, res) => { res.sendStatus(201); });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const order = async (ip: string, customerPhone: string) => (await fetch(`${base}/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ customerPhone })
  })).status;
  const count = async (n: number, run: (i: number) => Promise<number>, status: number) => {
    let hits = 0;
    for (let i = 0; i < n; i += 1) if ((await run(i)) === status) hits += 1;
    return hits;
  };
  try {
    assert.equal(await count(60, (i) => order('5.1.1.1', `09${i}`), 201), 60);
    assert.equal(await count(25, () => order('5.1.1.2', '0999'), 201), 20);
    assert.equal(await count(110, (i) => order('5.1.1.3', `08${i}`), 201), 100);
    const read = async (ip: string) => (await fetch(`${base}/read`, { headers: { 'x-forwarded-for': ip } })).status;
    assert.equal(await count(910, () => read('5.1.1.4'), 200), 900);
    assert.equal(await count(910, () => read('2a06:98c0:3600::103'), 200), 910);
  } finally {
    server.close();
  }
});

test('الترتيب ثابت: المعرّف فاصلٌ أخير في القوائم المباشرة والمتداخلة', () => {
  const args = {
    where: { slug: 'x' },
    include: { categories: true, products: { orderBy: { createdAt: 'desc' }, include: { category: true } }, plan: true }
  };
  const before = JSON.stringify(args);
  const result = withStableOrder('Store', args, false);
  assert.equal(JSON.stringify(args), before);
  assert.equal(result.orderBy, undefined);
  assert.deepEqual(result.include.categories, { orderBy: [{ id: 'asc' }] });
  assert.deepEqual(result.include.products.orderBy, [{ createdAt: 'desc' }, { id: 'asc' }]);
  assert.equal(result.include.products.include.category, true);
  assert.equal(result.include.plan, true);
  assert.deepEqual(withStableOrder('Product', { orderBy: { id: 'desc' } }, true).orderBy, [{ id: 'desc' }]);
  assert.equal(withStableOrder('Notification', { distinct: ['entityId'] }, true).orderBy, undefined);
  assert.deepEqual(withStableOrder('Feature', undefined, true).orderBy, [{ code: 'asc' }]);
});

test('الاتصالات الخاملة تُغلق، ولا تُغلق وفي الطريق استعلام', async () => {
  let closed = 0;
  const track = createIdleDisconnect({ idleMs: 40, disconnect: async () => { closed += 1; } });
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  await Promise.all([track(() => wait(5)), track(() => wait(120))]);
  assert.equal(closed, 0);
  await wait(90);
  assert.equal(closed, 1);
  await assert.rejects(track(async () => { throw new Error('x'); }));
  await wait(90);
  assert.equal(closed, 2);
});
