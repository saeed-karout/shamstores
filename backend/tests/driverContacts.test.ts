import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_DRIVER_CONTACTS, parseDriverContacts } from '../src/services/driverContacts.service';

const one = (row: Record<string, unknown>) => parseDriverContacts([row]);

test('numbers are stored in a form a phone can dial', () => {
  const { contacts, error } = one({ label: '  دعم   السائقين ', phone: '٠٩٣٣ ١١١-٢٢٢', whatsapp: '0933111222', hint: 'على مدار الساعة' });
  assert.equal(error, undefined);
  assert.deepEqual(contacts, [
    { label: 'دعم السائقين', phone: '0933111222', whatsapp: '963933111222', hint: 'على مدار الساعة' }
  ]);
  assert.equal(one({ label: 'دعم', phone: '+963 933 111 222' }).contacts[0].phone, '+963933111222');
  assert.equal(one({ label: 'طوارئ', phone: '112' }).contacts[0].phone, '112');
  assert.equal(one({ label: 'دعم', phone: '112', whatsapp: '00963933111222' }).contacts[0].whatsapp, '963933111222');
});

test('one bad row rejects the whole list and names the row', () => {
  for (const row of [
    { label: '', phone: '112' },
    { label: 'دعم', phone: '' },
    { label: 'دعم', phone: 'tel:112' },
    { label: 'دعم', phone: '12' },
    { label: 'دعم', phone: '0933111222', whatsapp: '112' }
  ]) {
    const { contacts, error } = parseDriverContacts([{ label: 'سليم', phone: '112' }, row]);
    assert.deepEqual(contacts, []);
    assert.match(error ?? '', /الرقم 2/);
  }
});

test('an empty list clears the numbers; a non-list or an oversized one is refused', () => {
  assert.deepEqual(parseDriverContacts([]), { contacts: [] });
  assert.ok(parseDriverContacts(undefined).error);
  assert.ok(parseDriverContacts('112').error);
  assert.ok(parseDriverContacts([null]).error);
  assert.ok(parseDriverContacts(Array(MAX_DRIVER_CONTACTS + 1).fill({ label: 'دعم', phone: '112' })).error);
});
