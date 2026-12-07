import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePaymentSettings } from '../src/services/payment.service';

test('accepts 32-character Sham Cash hex codes and normalizes their case', () => {
  const result = validatePaymentSettings({
    shamCash: {
      enabled: true,
      accountNumber: '7988e090ea7e4ed22635b7970c63da3e'
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.value?.shamCash.accountNumber, '7988e090ea7e4ed22635b7970c63da3e');

  const upperCaseResult = validatePaymentSettings({
    shamCash: { enabled: true, accountNumber: '7988E090EA7E4ED22635B7970C63DA3E' }
  });
  assert.equal(upperCaseResult.ok, true);
});

test('retains existing numeric wallet validation and rejects malformed hash codes', () => {
  assert.equal(
    validatePaymentSettings({ shamCash: { enabled: true, accountNumber: '0912345678' } }).ok,
    true
  );
  assert.equal(
    validatePaymentSettings({ shamCash: { enabled: true, accountNumber: '7988e090ea7e4ed22635b7970c63da3' } }).ok,
    false
  );
});
