import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getPwaPromptMessage,
  hasActivePwaAssignment,
  hasPaidPwaPlan
} from '../src/services/pwaEntitlement.service';

test('paid plans with PWA enabled are eligible, but free plans are not', () => {
  assert.equal(hasPaidPwaPlan({ price: 19, features: ['pwa'] }), true);
  assert.equal(hasPaidPwaPlan({ price: 0, features: ['pwa'] }), false);
  assert.equal(hasPaidPwaPlan({ price: 19, features: ['analytics'] }), false);
});

test('eligible PWA status preserves custom text and leaves default copy to the client', () => {
  const paidPlanEnabled = hasPaidPwaPlan({ price: 19, features: ['pwa'] });
  assert.equal(getPwaPromptMessage(paidPlanEnabled, 'Install our app'), 'Install our app');
  assert.equal(getPwaPromptMessage(paidPlanEnabled, null), null);

  const freePlanEnabled = hasPaidPwaPlan({ price: 0, features: ['pwa'] });
  assert.equal(freePlanEnabled, false);
  assert.equal(getPwaPromptMessage(freePlanEnabled, 'Install our app'), null);
});

test('only enabled, unexpired PWA assignments grant the add-on entitlement', () => {
  const now = new Date('2026-12-08T12:00:00.000Z');

  assert.equal(
    hasActivePwaAssignment([{ featureCode: 'hasPWA', isEnabled: true, expiresAt: null }], now),
    true
  );
  assert.equal(
    hasActivePwaAssignment([{ featureCode: 'pwa', isEnabled: true, expiresAt: '2026-12-09T12:00:00.000Z' }], now),
    true
  );
  assert.equal(
    hasActivePwaAssignment([{ featureCode: 'pwa', isEnabled: true, expiresAt: '2026-12-07T12:00:00.000Z' }], now),
    false
  );
  assert.equal(
    hasActivePwaAssignment([{ featureCode: 'pwa', isEnabled: false, expiresAt: null }], now),
    false
  );
  assert.equal(hasActivePwaAssignment([], now), false);
});
