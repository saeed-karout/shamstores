import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPlanPrice, quotePlanForMonths, roundSypPrice } from '../src/services/planPricing.service';

const NEW_LIRA_RATE = 160;
const OLD_LIRA_RATE = 13_000;

test('new-lira prices keep their value instead of collapsing to 0 or 1,000', () => {
  const expected: Array<[usd: number, syp: number]> = [
    [2, 320],
    [3, 480],
    [4, 640],
    [5, 800],
    [9, 1_450],
    [25, 4_000]
  ];
  for (const [usd, syp] of expected) {
    assert.equal(buildPlanPrice(usd, NEW_LIRA_RATE).amountSyp, syp, `$${usd}`);
  }
});

test('old-lira prices still round to amounts that read as a price', () => {
  assert.equal(buildPlanPrice(2, OLD_LIRA_RATE).amountSyp, 26_000);
  assert.equal(buildPlanPrice(9, OLD_LIRA_RATE).amountSyp, 115_000);
  assert.equal(buildPlanPrice(25, OLD_LIRA_RATE).amountSyp, 325_000);
});

test('the rounding step grows with the amount', () => {
  assert.equal(roundSypPrice(47.4), 47);
  assert.equal(roundSypPrice(324), 320);
  assert.equal(roundSypPrice(996), 1_000);
  assert.equal(roundSypPrice(1_024), 1_000);
  assert.equal(roundSypPrice(1_026), 1_050);
  assert.equal(roundSypPrice(12_260), 12_500);
  assert.equal(roundSypPrice(127_438), 125_000);
});

test('a paid price never becomes 0 at any accepted exchange rate', () => {
  for (const rate of [1, 10, 100, NEW_LIRA_RATE, OLD_LIRA_RATE, 1_000_000]) {
    for (const usd of [0.01, 0.1, 0.5, 1, 2, 3, 9, 25]) {
      const price = buildPlanPrice(usd, rate);
      assert.ok(price.amountSyp! > 0, `$${usd} at ${rate}`);
      assert.equal(price.isFree, false);
      for (const months of [1, 3, 6, 12]) {
        assert.ok(quotePlanForMonths(usd, months, rate).dueSyp! > 0, `$${usd} × ${months} at ${rate}`);
      }
    }
  }
});

test('rounding never reorders prices and stays within 2.5% from 1,000 up', () => {
  let previous = 0;
  for (let amount = 1; amount <= 250_000; amount += 1) {
    const rounded = roundSypPrice(amount);
    assert.ok(rounded >= previous, `order broken at ${amount}`);
    if (amount >= 1_000) {
      assert.ok(Math.abs(rounded - amount) / amount <= 0.025, `too far at ${amount}`);
    }
    previous = rounded;
  }
});

test('only free or invalid amounts are 0, and a missing rate gives no amount', () => {
  for (const amount of [0, -5, NaN, Infinity]) assert.equal(roundSypPrice(amount), 0);
  assert.deepEqual(buildPlanPrice(0, NEW_LIRA_RATE), {
    amountUsd: 0,
    amountSyp: 0,
    usdRate: NEW_LIRA_RATE,
    isFree: true
  });
  assert.equal(buildPlanPrice(9, null).amountSyp, null);
  assert.equal(quotePlanForMonths(9, 3, null).needsExchangeRate, true);
});

test('a multi-month quote is the displayed monthly price times months, minus the discount', () => {
  const quote = quotePlanForMonths(9, 12, NEW_LIRA_RATE);
  assert.equal(quote.unitSyp, buildPlanPrice(9, NEW_LIRA_RATE).amountSyp);
  assert.equal(quote.grossSyp, 17_400);
  assert.equal(quote.discountSyp, 2_610);
  assert.equal(quote.dueSyp, 14_790);
});
