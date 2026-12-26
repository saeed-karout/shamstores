import assert from 'node:assert/strict';
import test from 'node:test';
import { dropPrivateFields } from '../src/config/privateFields';

test('account secrets never reach a JSON response, at any depth', () => {
  const body = {
    data: [
      {
        id: 'o1',
        creator: {
          name: 'زبون',
          password: '$2b$10$abcdefghijklmnopqrstuv',
          fcmToken: 't',
          telegramLinkCode: 'c',
          telegramChatId: '1'
        }
      }
    ],
    errors: { password: 'كلمة المرور قصيرة' },
    hasFcmToken: true
  };
  assert.deepEqual(JSON.parse(JSON.stringify(body, dropPrivateFields)), {
    data: [{ id: 'o1', creator: { name: 'زبون' } }],
    errors: { password: 'كلمة المرور قصيرة' },
    hasFcmToken: true
  });
});
