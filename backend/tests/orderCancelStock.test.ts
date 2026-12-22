import assert from 'node:assert/strict';
import test from 'node:test';
import { changeOrderStatus } from '../src/services/orderStatus.service';
import { OrderStockConflictError } from '../src/services/orderPlacement.service';

/** قاعدة في الذاكرة: المعاملة على نسخةٍ لا تُثبَّت إلا إن انتهت بلا خطأ */
const makeDb = (seed: any) => {
  let state = structuredClone({ returns: [], movements: [], menuItems: [], products: [], ...seed });
  const table = (rows: any[]) => ({
    findFirst: async ({ where }: any) => rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null,
    updateMany: async ({ where, data }: any) => {
      const { stock, ...exact } = where;
      const hit = rows.filter(
        (r) => Object.entries(exact).every(([k, v]) => r[k] === v) && (!stock || r.stock >= stock.gte)
      );
      hit.forEach((r) => { r.stock += (data.stock.increment || 0) - (data.stock.decrement || 0); });
      return { count: hit.length };
    }
  });
  const client = (s: any) => ({
    order: {
      update: async ({ where, data }: any) => ({ ...Object.assign(s.orders.find((o: any) => o.id === where.id), data) })
    },
    orderItem: { findMany: async ({ where }: any) => s.items.filter((i: any) => i.orderId === where.orderId) },
    posReturnItem: {
      findMany: async ({ where }: any) => s.returns.filter((r: any) => where.orderItemId.in.includes(r.orderItemId))
    },
    product: table(s.products),
    menuItem: table(s.menuItems),
    inventoryMovement: { create: async ({ data }: any) => { s.movements.push(data); } }
  });
  return {
    get state() { return state; },
    $transaction: async (run: any) => {
      const draft = structuredClone(state);
      const result = await run(client(draft));
      state = draft;
      return result;
    }
  } as any;
};

const store = (status = 'pending', stock = 0) => makeDb({
  orders: [{ id: 'o1', orderNumber: 'ORD-1', status }],
  items: [
    { id: 'i1', orderId: 'o1', productId: 'p1', quantity: 2 },
    { id: 'i2', orderId: 'o1', productId: 'p1', quantity: 1 }
  ],
  products: [{ id: 'p1', stock }]
});

test('إلغاء الطلب يعيد كميته مرّةً واحدة مهما تكرّر الضغط', async () => {
  const db = store();
  const updated = await changeOrderStatus('o1', { status: 'cancelled' }, db);
  assert.equal(updated.status, 'cancelled');
  assert.equal(db.state.products[0].stock, 3);
  await changeOrderStatus('o1', { status: 'cancelled' }, db);
  assert.equal(db.state.products[0].stock, 3);
  assert.equal(db.state.movements.length, 1);
});

test('تغيير الحالة بلا إلغاء لا يمسّ المخزون', async () => {
  const db = store('pending', 5);
  for (const status of ['preparing', 'ready', 'delivering', 'delivered']) await changeOrderStatus('o1', { status }, db);
  assert.equal(db.state.products[0].stock, 5);
});

test('إعادة طلبٍ ملغى تخصم من جديد، وتُرفض كاملةً إن بيعت الكمية', async () => {
  const enough = store('cancelled', 4);
  await changeOrderStatus('o1', { status: 'preparing' }, enough);
  assert.equal(enough.state.products[0].stock, 1);

  const short = store('cancelled', 2);
  await assert.rejects(changeOrderStatus('o1', { status: 'preparing' }, short), OrderStockConflictError);
  assert.equal(short.state.orders[0].status, 'cancelled');
  assert.equal(short.state.products[0].stock, 2);
});

test('ما أُرجع في الكاشير لا يعود مرّتين، وصنفٌ بلا تتبّع لا يُمسّ', async () => {
  const db = makeDb({
    orders: [{ id: 'o1', orderNumber: 'ORD-1', status: 'served' }],
    items: [
      { id: 'i1', orderId: 'o1', menuItemId: 'm1', quantity: 3 },
      { id: 'i2', orderId: 'o1', menuItemId: 'm2', quantity: 1 }
    ],
    returns: [{ orderItemId: 'i1', quantity: 1 }],
    menuItems: [{ id: 'm1', trackStock: true, stock: 5 }, { id: 'm2', trackStock: false, stock: null }]
  });
  await changeOrderStatus('o1', { status: 'cancelled' }, db);
  assert.equal(db.state.menuItems[0].stock, 7);
  assert.equal(db.state.menuItems[1].stock, null);
});
