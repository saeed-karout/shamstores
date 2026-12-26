import assert from 'node:assert/strict';
import test from 'node:test';
import { customerShamCashReceiptMessage, toWaNumber, waLink } from './whatsapp.ts';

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

test('WhatsApp numbers are always international', () => {
  for (const raw of ['0935801842', '+963 935 801 842', '00963935801842', '935801842', '963935801842', '+963 0935801842', 'https://wa.me/963935801842']) {
    assert.equal(toWaNumber(raw), '963935801842', raw);
  }
  assert.equal(toWaNumber('+49 151 23456789'), '4915123456789');
  assert.equal(toWaNumber('+974 3312 3456'), '97433123456');
  for (const empty of ['', '   ', null, undefined, '-']) assert.equal(toWaNumber(empty), null);
  assert.equal(waLink('0935801842', 'مرحباً'), `https://wa.me/963935801842?text=${encodeURIComponent('مرحباً')}`);
});
