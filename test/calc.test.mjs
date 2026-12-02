import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCapTable, POOL, SAFE } from '../js/calc.js';

const near = (a, b, tol = 0.0001) => assert.ok(Math.abs(a - b) <= tol, `expected ${b}, got ${a}`);
const last = (r) => r.stages[r.stages.length - 1];

test('spec: post-money SAFE of 500,000 at a 5,000,000 cap is 10% just before the round', () => {
  // 9,000,000 founder shares. SAFE = 0.1 of the cap table: 9,000,000 x 0.1 / 0.9 = 1,000,000 shares.
  const r = runCapTable({ founders: [{ name: 'Priya Raman', shares: 9000000 }], events: [{ type: 'safe', name: 'SAFE', amount: 500000, valuation: 5000000 }] });
  near(r.stages[1].pct[SAFE], 0.1);
  near(r.stages[1].pct['Priya Raman'], 0.9);
  assert.equal(r.stages[1].total, 10000000);
});

test('option pool at 10% of fully diluted: 7,500,000 founder shares need 833,333 pool shares', () => {
  // 7,500,000 x 0.1 / 0.9 = 833,333.3, rounded to whole shares.
  const r = runCapTable({ founders: [{ name: 'A', shares: 4000000 }, { name: 'B', shares: 3500000 }], poolPct: 10 });
  assert.equal(r.stages[0].shares[POOL], 833333);
  near(r.stages[0].pct[POOL], 0.1);
  assert.equal(r.stages[0].total, 8333333);
});

test('priced round, no pool top-up: 8,000,000 shares at 20M pre, 5M in, price 2.50 and 20% to new money', () => {
  // Price = 20,000,000 / 8,000,000 = 2.50. New shares = 5,000,000 / 2.50 = 2,000,000. Post-money 25M.
  const r = runCapTable({ founders: [{ name: 'A', shares: 8000000 }], events: [{ type: 'priced', name: 'Seed', amount: 5000000, valuation: 20000000, pool: 0 }] });
  near(r.price, 2.5);
  near(last(r).pct['Seed investors'], 0.2);
  near(r.postMoney, 25000000, 1);
});

test('pool top-up sits in the pre-money: 10% pool after a 5M raise at 20M pre', () => {
  // k = 25/20 = 1.25. Pool target after the round is 0.1 x 1.25 = 0.125 of pre-money shares.
  // Top-up U = (0.125 x 8,000,000 - 0) / (1 - 0.125) = 1,142,857. Pre-money shares = 9,142,857.
  // Price = 20,000,000 / 9,142,857 = 2.1875 (exactly 2.1875 with the unrounded shares).
  const r = runCapTable({ founders: [{ name: 'A', shares: 8000000 }], events: [{ type: 'priced', name: 'Series A', amount: 5000000, valuation: 20000000, pool: 10 }] });
  near(r.price, 2.1875, 0.00001);
  near(last(r).pct[POOL], 0.1, 0.0001);
  // Series A = 2,285,714 shares of 11,428,571 total, which is 20% of post-money (5M of 25M).
  near(last(r).pct['Series A investors'], 0.2);
});

test('SAFE converts at the priced round: 1/12 of 8.18M shares pre-round, 20% to Series A', () => {
  // SAFE shares = 7,500,000 x (1/12) / (11/12) = 681,818. Pre-round total 8,181,818.
  // Price = 24,000,000 / 8,181,818 = 2.9333. Series A = 6,000,000 / 2.9333 = 2,045,455 shares (20%).
  const r = runCapTable({
    founders: [{ name: 'A', shares: 7500000 }],
    events: [
      { type: 'safe', name: 'SAFE', amount: 750000, valuation: 9000000 },
      { type: 'priced', name: 'Series A', amount: 6000000, valuation: 24000000, pool: 0 },
    ],
  });
  near(r.stages[1].pct[SAFE], 1 / 12, 0.0001);
  near(r.price, 2.9333333, 0.0001);
  // Pre-round total is 80% of the post-round total (24M of 30M), so SAFE is 1/12 x 0.8 = 1/15.
  near(last(r).pct[SAFE], 1 / 15, 0.0001);
  near(last(r).pct['Series A investors'], 0.2, 0.0001);
  near(r.postMoney, 30000000, 10);
});

test('dilution per founder: 8,000,000 shares go from 100% to 80% after a 5M raise at 20M pre', () => {
  const r = runCapTable({ founders: [{ name: 'Daniel Okafor', shares: 8000000 }], events: [{ type: 'priced', name: 'Seed', amount: 5000000, valuation: 20000000 }] });
  const d = r.dilution[0];
  assert.equal(d.name, 'Daniel Okafor');
  near(d.start, 1);
  near(d.end, 0.8);
  near(d.lost, 0.2);
});

test('no founders and no events: zeros, no NaN, no price', () => {
  const r = runCapTable({});
  assert.equal(r.stages.length, 1);
  assert.equal(r.stages[0].total, 0);
  assert.equal(r.price, null);
  assert.equal(r.postMoney, null);
  assert.ok(!Number.isNaN(r.founderEnd));
});
