import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  baselineMoved, baselineNow, complexSummary, fundingCost, headline, maintFor, makeSetupLink, money,
  monthlyCost, parseSetupHash, shade, cheapEvenWithoutLoan,
} from './cost.js';

// 테스트용 가상 값(실제 가계 정보 아님)
const CFG = { deposit: 40000, rent: 100, maint: 20, area: 59.97, cash: 10000, sgiRate: 4.0,
  companyLimit: 20000, companyRate: 2.0, cashRate: 3.0, maxDeposit: 45000, similar: 5 };
const near = (a, b, e = 0.1) => assert.ok(Math.abs(a - b) < e, `${a} ≉ ${b}`);

test('baselines', () => {
  near(baselineNow(CFG), 245.0);
  near(baselineMoved(CFG), 211.667, 0.01);
});

test('funding tiers', () => {
  near(fundingCost(20000, CFG), 33.333, 0.01);
  near(fundingCost(30000, CFG), 58.333, 0.01);
});

test('over budget → null', () => {
  assert.equal(monthlyCost({ deposit: 45001, rent: 0, area: 59.9 }, {}, CFG), null);
});

test('maintenance fallback uses current home per m2', () => {
  near(maintFor({ maint_per_m2: null }, 84, CFG), (20 / 59.97) * 84, 0.01);
  near(maintFor({ maint_per_m2: 4000 }, 84, CFG), 33.6, 0.01);
});

test('shade thresholds', () => {
  assert.deepEqual([60, 30, 10, 0, -10, null].map(shade), ['g3', 'g2', 'g1', 'gray', 'orange', 'none']);
});

const D = (o) => ({ cid: 'a', band: '59', kind: 'new', ym: '2026-11', deposit: 40000, rent: 100, area: 59.97, ...o });

test('renew deals ignored in summary', () => {
  const s = complexSummary([D({ kind: 'renew' })], {}, CFG, '59', '2026-12-21', 'a');
  assert.equal(s.median, null);
  assert.equal(s.count, 0);
});

test('summary median and over budget', () => {
  const s = complexSummary([D({}), D({ deposit: 60000 })], {}, CFG, '59', '2026-12-21', 'a');
  near(s.median, 245.0 - 211.667, 0.01);
  const o = complexSummary([D({ deposit: 60000 })], {}, CFG, '59', '2026-12-21', 'a');
  assert.equal(o.overBudget, true);
  const old = complexSummary([D({ ym: '2026-01' })], {}, CFG, '59', '2026-12-21', 'a');
  assert.equal(old.count, 0);
});

test('cheap even without loan', () => {
  assert.equal(cheapEvenWithoutLoan(D({ rent: 80 }), {}, CFG), true);
  assert.equal(cheapEvenWithoutLoan(D({}), {}, CFG), false);
  assert.equal(cheapEvenWithoutLoan(D({ area: 84 }), { maint_per_m2: 2500 }, CFG), true);
});

test('headline wording', () => {
  const cx = { a: { name: '서초힐스' } };
  assert.equal(headline([{ cid: 'a', median: 48.2 }], cx), '지금 집보다 매달 최대 48만 원 아낄 수 있어요. 가장 좋은 곳: 서초힐스');
  assert.equal(headline([{ cid: 'a', median: -3 }], cx), '지금 집보다 싼 곳이 아직 없어요');
});

test('setup link round-trip', () => {
  assert.deepEqual(parseSetupHash(new URL(makeSetupLink(CFG, 'https://x/')).hash), CFG);
});

test('broken hash → null', () => {
  assert.equal(parseSetupHash('#cfg=@@@'), null);
  assert.equal(parseSetupHash('#cfg=e30'), null); // {} 필드 없음
  assert.equal(parseSetupHash(''), null);
});

test('money format', () => {
  assert.equal(money(40000), '4억');
  assert.equal(money(45000), '4.5억');
  assert.equal(money(8000), '8,000만');
});
