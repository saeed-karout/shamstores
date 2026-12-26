// backend/src/services/orderStatus.service.ts
//
// تغيير حالة الطلب — ومعه المخزون.
//
// الطلب يخصم الكمية لحظة إنشائه (orderPlacement.service والكاشير)، فإلغاؤه
// يجب أن يعيدها، وإلا بقي المنتج «نافداً» وهو على الرفّ. وإعادة طلبٍ ملغى
// إلى العمل تخصمها من جديد، وتُرفض إن بيعت القطع لغيره في الأثناء.
//
// كل مسارٍ يغيّر `status` يمرّ من هنا: لوحة المتجر والمطعم والتوصيل والإدارة.

import type { Order } from '@prisma/client';
import prisma from './prisma';
import { OrderStockConflictError, withDeadlockRetry } from './orderPlacement.service';
import { releaseStockAlerts } from './stockAlert.service';

const CANCELLED = 'cancelled';

/** ما بقي عند الزبون من كل صنف: ما أُرجع في الكاشير عاد إلى الرفّ قبلاً */
const outstandingLines = async (tx: any, orderId: string) => {
  const items = await tx.orderItem.findMany({
    where: { orderId },
    select: {
      id: true,
      quantity: true,
      productId: true,
      menuItemId: true,
      product: { select: { name: true } },
      menuItem: { select: { name: true } }
    }
  });
  const returned = items.length
    ? await tx.posReturnItem.findMany({
        where: { orderItemId: { in: items.map((item: any) => item.id) } },
        select: { orderItemId: true, quantity: true }
      })
    : [];

  const totals = new Map<string, { kind: 'product' | 'menuItem'; id: string; quantity: number; name: string | null }>();
  for (const item of items) {
    const id = item.productId || item.menuItemId;
    if (!id) continue;
    const back = returned
      .filter((row: any) => row.orderItemId === item.id)
      .reduce((sum: number, row: any) => sum + row.quantity, 0);
    const quantity = item.quantity - back;
    if (quantity <= 0) continue;
    const kind = item.productId ? 'product' : 'menuItem';
    const previous = totals.get(id);
    totals.set(id, {
      kind,
      id,
      quantity: (previous?.quantity || 0) + quantity,
      name: item.product?.name || item.menuItem?.name || null
    });
  }
  // الترتيب نفسه الذي يخصم به إنشاء الطلب، فلا يتقابل قفلان. والمنتجات أولاً
  return [...totals.values()].sort((a, b) =>
    a.kind !== b.kind ? (a.kind === 'product' ? -1 : 1) : a.id < b.id ? -1 : 1
  );
};

/**
 * يكتب `data` (وفيها `status`) على الطلب ويضبط المخزون في معاملةٍ واحدة.
 *
 * @throws OrderStockConflictError إن أُعيد طلبٌ ملغى ولم تعد كميته متوفرة
 */
export const changeOrderStatus = async (orderId: string, data: Record<string, any>, db: any = prisma): Promise<Order> => {
  const restocked: string[] = [];

  const updated = await withDeadlockRetry<Order>(() =>
    db.$transaction(async (tx: any) => {
      restocked.length = 0;
      // القفل أولاً ثم القراءة: ضغطتا «إلغاء» معاً تنتظر ثانيتُهما الأولى
      // فتجد الطلب ملغى، ولا يعود المخزون مرّتين
      const before = await tx.order.update({ where: { id: orderId }, data: { updatedAt: new Date() } });
      const cancelling = before.status !== CANCELLED && data.status === CANCELLED;
      const reviving = before.status === CANCELLED && data.status !== CANCELLED;

      if (cancelling || reviving) {
        for (const line of await outstandingLines(tx, orderId)) {
          const table = line.kind === 'product' ? tx.product : tx.menuItem;
          // صنف مطعمٍ لا يُتتبَّع رصيده لا يُخصم ولا يُعاد
          const scope = line.kind === 'product' ? { id: line.id } : { id: line.id, trackStock: true };

          if (cancelling) {
            const result = await table.updateMany({
              where: scope,
              data: { stock: { increment: line.quantity } }
            });
            if (line.kind === 'product' && result.count > 0) restocked.push(line.id);
          } else {
            const result = await table.updateMany({
              where: { ...scope, stock: { gte: line.quantity } },
              data: { stock: { decrement: line.quantity } }
            });
            if (result.count === 0 && (await table.findFirst({ where: scope, select: { id: true } }))) {
              throw new OrderStockConflictError(line.name);
            }
          }

          if (line.kind === 'product') {
            await tx.inventoryMovement.create({
              data: {
                productId: line.id,
                quantity: cancelling ? line.quantity : -line.quantity,
                type: cancelling ? 'return' : 'stock_out',
                reason: `${cancelling ? 'إلغاء' : 'إعادة تفعيل'} الطلب ${before.orderNumber}`.slice(0, 190),
                referenceId: orderId,
                referenceType: 'order'
              }
            });
          }
        }
      }

      return tx.order.update({ where: { id: orderId }, data });
    })
  );

  // من طلب «أعلمني حين يتوفّر» يُبلَّغ بعد ثبوت الكتابة لا قبله
  for (const id of restocked) releaseStockAlerts(id).catch(() => undefined);
  return updated;
};

/** يردّ 409 برسالةٍ مفهومة إن كان الخطأ نفاد كمية، وإلا يترك الخطأ لصاحبه */
export const respondStockConflict = (res: any, error: unknown): boolean => {
  if (!(error instanceof OrderStockConflictError)) return false;
  res.status(409).json({ success: false, error: `لا يمكن إعادة الطلب الملغى: ${error.message}` });
  return true;
};
