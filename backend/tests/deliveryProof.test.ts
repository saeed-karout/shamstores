import assert from 'node:assert/strict';
import test from 'node:test';
import prisma from '../src/services/prisma';
import { uploadDeliveryProof } from '../src/controllers/deliveryController';

const URL_1 = 'https://img.test/1.jpg';
const URL_2 = 'https://img.test/2.jpg';

/** طلبٌ واحد في الذاكرة، والاستعلام يحترم السائق والحالة كما تفعل القاعدة */
const send = async (row: any, imageUrl: string, driverId = 'd1') => {
  (prisma.order as any).findFirst = async ({ where }: any) =>
    where.assignedDriverId === row.assignedDriverId && where.status.in.includes(row.status) ? row : null;
  (prisma.order as any).update = async ({ data }: any) => Object.assign(row, data);
  let status = 200;
  const res: any = { status: (code: number) => { status = code; return res; }, json: () => res };
  await uploadDeliveryProof(
    { params: { orderId: 'o' }, user: { id: driverId }, body: { proofType: 'photo', imageUrl } } as any,
    res
  );
  return status;
};

const order = (status: string) => ({ id: 'o', status, assignedDriverId: 'd1', deliveryProofImage: null as string | null });

test('الصورة تلحق التسليم على شبكةٍ ضعيفة', async () => {
  const row = order('delivered');
  assert.equal(await send(row, URL_1), 200);
  assert.equal(row.deliveryProofImage, URL_1);
});

test('بعد التسليم لا يُستبدل الإثبات، والإعادة تلقى نجاحاً', async () => {
  const row = { ...order('delivered'), deliveryProofImage: URL_1 };
  assert.equal(await send(row, URL_2), 200);
  assert.equal(row.deliveryProofImage, URL_1);
});

test('قبل التسليم يُعيد السائق التقاطها', async () => {
  const row = { ...order('delivering'), deliveryProofImage: URL_1 };
  assert.equal(await send(row, URL_2), 200);
  assert.equal(row.deliveryProofImage, URL_2);
});

test('لا إثبات لطلبٍ ملغى ولا لسائقٍ آخر', async () => {
  assert.equal(await send(order('cancelled'), URL_1), 404);
  assert.equal(await send(order('delivered'), URL_1, 'd2'), 404);
});
