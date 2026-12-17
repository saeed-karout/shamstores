import assert from 'node:assert/strict';
import test from 'node:test';
import {
  placeOrder,
  totalsBy,
  webIdempotencyKey,
  OrderStockConflictError,
  CouponExhaustedError,
  PlacementLine
} from '../src/services/orderPlacement.service';

/**
 * قاعدة بيانات في الذاكرة بما يكفي لـ`placeOrder`: الـ transaction يعمل على
 * نسخة ولا يُثبَّت إلا إن انتهى بلا خطأ — كما يفعل MySQL، فيُختبر التراجع.
 */
const makeDb = (seed: { products?: any[]; menuItems?: any[]; coupons?: any[] } = {}) => {
  let state = {
    orders: [] as any[],
    orderItems: [] as any[],
    keys: [] as any[],
    products: (seed.products || []).map((p) => ({ ...p })),
    menuItems: (seed.menuItems || []).map((m) => ({ ...m })),
    coupons: (seed.coupons || []).map((c) => ({ ...c }))
  };
  let seq = 0;

  const matches = (row: any, where: any): boolean =>
    Object.entries(where).every(([field, cond]: [string, any]) => {
      if (cond && typeof cond === 'object') {
        if ('gte' in cond) return row[field] !== null && row[field] !== undefined && row[field] >= cond.gte;
        if ('lt' in cond) return row[field] < cond.lt;
      }
      return row[field] === cond;
    });

  const apply = (row: any, data: any) => {
    for (const [field, change] of Object.entries<any>(data)) {
      if (change && typeof change === 'object' && 'decrement' in change) row[field] -= change.decrement;
      else if (change && typeof change === 'object' && 'increment' in change) row[field] += change.increment;
      else row[field] = change;
    }
  };

  const clientFor = (s: typeof state) => ({
    order: {
      create: async ({ data }: any) => {
        const row = { id: `o${++seq}`, ...data };
        s.orders.push(row);
        return row;
      },
      findUnique: async ({ where }: any) => s.orders.find((o) => o.id === where.id) || null
    },
    orderItem: {
      createMany: async ({ data }: any) => {
        s.orderItems.push(...data);
        return { count: data.length };
      }
    },
    posSaleKey: {
      create: async ({ data }: any) => {
        if (s.keys.some((k) => k.key === data.key)) throw Object.assign(new Error('dup'), { code: 'P2002' });
        s.keys.push(data);
        return data;
      },
      findUnique: async ({ where }: any) => s.keys.find((k) => k.key === where.key) || null
    },
    product: {
      updateMany: async ({ where, data }: any) => {
        const rows = s.products.filter((r) => matches(r, where));
        rows.forEach((r) => apply(r, data));
        return { count: rows.length };
      }
    },
    menuItem: {
      updateMany: async ({ where, data }: any) => {
        const rows = s.menuItems.filter((r) => matches(r, where));
        rows.forEach((r) => apply(r, data));
        return { count: rows.length };
      },
      findFirst: async ({ where }: any) => s.menuItems.find((r) => matches(r, where)) || null
    },
    coupon: {
      updateMany: async ({ where, data }: any) => {
        const rows = s.coupons.filter((r) => matches(r, where));
        rows.forEach((r) => apply(r, data));
        return { count: rows.length };
      }
    }
  });

  // الـ transactions تُنفَّذ واحداً بعد الآخر، كما يفرض قفل الصفّ في MySQL
  // على طلبين يخصمان من المنتج نفسه
  let queue: Promise<unknown> = Promise.resolve();
  const db: any = {
    ...clientFor(state),
    $transaction: (fn: (tx: any) => Promise<any>) => {
      const run = queue.then(async () => {
        const draft = structuredClone(state);
        const result = await fn(clientFor(draft));
        state = draft;
        Object.assign(db, clientFor(state));
        return result;
      });
      queue = run.catch(() => undefined);
      return run;
    }
  };
  return { db, read: () => state };
};

const line = (over: Partial<PlacementLine>): PlacementLine => ({
  menuItemId: null,
  productId: null,
  quantity: 1,
  price: 100,
  cost: null,
  priceUsd: null,
  size: null,
  addons: null,
  selectedOptions: null,
  notes: null,
  ...over
});

const order = { storeId: 's1', restaurantId: null, total: 100 };

test('two simultaneous orders for the last unit: exactly one succeeds, stock never goes negative', async () => {
  const { db, read } = makeDb({ products: [{ id: 'p1', stock: 1 }] });
  const attempt = () => placeOrder({ orderData: order, lines: [line({ productId: 'p1', name: 'ساعة' })] }, db);

  const results = await Promise.allSettled([attempt(), attempt()]);
  const ok = results.filter((r) => r.status === 'fulfilled');
  const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

  assert.equal(ok.length, 1);
  assert.equal(failed.length, 1);
  assert.ok(failed[0].reason instanceof OrderStockConflictError);
  assert.match(failed[0].reason.message, /ساعة/);
  assert.equal(read().products[0].stock, 0);
  assert.equal(read().orders.length, 1);
});

test('a failed stock deduction rolls back the order and its items', async () => {
  const { db, read } = makeDb({ products: [{ id: 'p1', stock: 5 }, { id: 'p2', stock: 0 }] });
  await assert.rejects(
    placeOrder({ orderData: order, lines: [line({ productId: 'p1' }), line({ productId: 'p2' })] }, db),
    OrderStockConflictError
  );
  assert.equal(read().orders.length, 0);
  assert.equal(read().orderItems.length, 0);
  assert.equal(read().products[0].stock, 5, 'the first product must not stay deducted');
});

test('two lines of the same product are checked against stock together', async () => {
  const { db, read } = makeDb({ products: [{ id: 'p1', stock: 3 }] });
  await assert.rejects(
    placeOrder({ orderData: order, lines: [line({ productId: 'p1', quantity: 2, size: 'M' }), line({ productId: 'p1', quantity: 2, size: 'L' })] }, db),
    OrderStockConflictError
  );
  assert.equal(read().products[0].stock, 3);
  assert.deepEqual([...totalsBy([line({ productId: 'a', quantity: 2 }), line({ productId: 'a', quantity: 1 })], 'productId')].map(([id, t]) => [id, t.quantity]), [['a', 3]]);
});

test('untracked restaurant items are neither deducted nor refused; tracked ones are', async () => {
  const { db, read } = makeDb({
    menuItems: [
      { id: 'm1', trackStock: false, stock: 0 },
      { id: 'm2', trackStock: true, stock: 1 }
    ]
  });
  const r = { storeId: null, restaurantId: 'r1' };
  await placeOrder({ orderData: r, lines: [line({ menuItemId: 'm1', quantity: 4 }), line({ menuItemId: 'm2' })] }, db);
  assert.equal(read().menuItems[0].stock, 0);
  assert.equal(read().menuItems[1].stock, 0);
  await assert.rejects(placeOrder({ orderData: r, lines: [line({ menuItemId: 'm2' })] }, db), OrderStockConflictError);
});

test('a coupon cannot be used beyond its limit, and the order is rolled back', async () => {
  const { db, read } = makeDb({ products: [{ id: 'p1', stock: 10 }], coupons: [{ id: 'c1', usageCount: 0 }] });
  const coupon = { id: 'c1', usageLimit: 1 };
  const attempt = () => placeOrder({ orderData: order, lines: [line({ productId: 'p1' })], coupon }, db);

  const results = await Promise.allSettled([attempt(), attempt()]);
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
  const failed = results.find((x) => x.status === 'rejected') as PromiseRejectedResult;
  assert.ok(failed.reason instanceof CouponExhaustedError);
  assert.equal(read().coupons[0].usageCount, 1);
  assert.equal(read().products[0].stock, 9, 'the rejected order must not keep its stock deduction');
});

test('a coupon without a limit (0 or null) is always counted', async () => {
  const { db, read } = makeDb({ coupons: [{ id: 'c1', usageCount: 7 }] });
  await placeOrder({ orderData: order, lines: [], coupon: { id: 'c1', usageLimit: 0 } }, db);
  assert.equal(read().coupons[0].usageCount, 8);
});

test('retrying with the same key returns the first order instead of creating another', async () => {
  const { db, read } = makeDb({ products: [{ id: 'p1', stock: 5 }] });
  const key = webIdempotencyKey('3f1c9a7e-2b4d-4c11-9e0a-7d2f5b8c1a90');
  const first = await placeOrder({ orderData: order, lines: [line({ productId: 'p1' })], idempotencyKey: key }, db);
  const second = await placeOrder({ orderData: order, lines: [line({ productId: 'p1' })], idempotencyKey: key }, db);

  assert.equal(first.replayed, false);
  assert.equal(second.replayed, true);
  assert.equal(second.order.id, first.order.id);
  assert.equal(read().orders.length, 1);
  assert.equal(read().products[0].stock, 4, 'the retry must not deduct stock again');
});

test('a key used by another business is not returned to this one', async () => {
  const { db } = makeDb({ products: [{ id: 'p1', stock: 5 }] });
  const key = webIdempotencyKey('shared-key-123');
  await placeOrder({ orderData: { storeId: 'other', restaurantId: null }, lines: [], idempotencyKey: key }, db);
  await assert.rejects(placeOrder({ orderData: order, lines: [], idempotencyKey: key }, db));
});

test('only well-formed keys are accepted, and web keys never collide with POS keys', () => {
  assert.equal(webIdempotencyKey('abc'), null);
  assert.equal(webIdempotencyKey('has spaces in it'), null);
  assert.equal(webIdempotencyKey(42), null);
  assert.equal(webIdempotencyKey('a'.repeat(61)), null);
  assert.equal(webIdempotencyKey('valid_key-01'), 'w_valid_key-01');
});
