import assert from 'node:assert/strict';
import test from 'node:test';
import { customerShamCashReceiptMessage } from './whatsapp.ts';

test('Sham Cash receipt message includes the order, amount, and an attachment prompt', () => {
  const message = customerShamCashReceiptMessage(
    {
      orderNumber: 'ORD-123',
      items: [{ name: 'Coffee', quantity: 2 }],
      total: 25000,
      depositAmount: 5000
    },
    'SYP'
  );

  assert.match(message, /طلباً رقم #ORD-123/);
  assert.match(message, /طريقة الدفع: شام كاش/);
  assert.match(message, /المبلغ المطلوب: 5,000 ل\.س/);
  assert.match(message, /إيصال التحويل أو الفاتورة/);
});

test('Sham Cash receipt message requests the full order amount when there is no deposit', () => {
  const message = customerShamCashReceiptMessage(
    { orderNumber: 'ORD-456', items: [], total: 12000 },
    'SYP'
  );

  assert.match(message, /المبلغ المطلوب: 12,000 ل\.س/);
});
