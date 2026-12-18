import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equiv, quantile, quarterOf, shortName, stats, sumForecast, toDeals } from './focus.js';

// 가상의 값만 쓴다
const CFG = { deposit: 40000, rent: 100, maint: 20, area: 59.97, cash: 10000, sgiRate: 4.0, companyLimit: 20000,
  companyRate: 2.0, cashRate: 3.0, maxDeposit: 45000, similar: 5 };
const row = (ym, deposit, rent = 0, k = 0, floor = 7, rr = 0, area = 59.9) => ['3', ym, 1, floor, area, deposit, rent, k, rr, 0];

test('equiv converts rent at the given rate', () => {
  assert.equal(equiv({ deposit: 10000, rent: 100 }, 4.8), 35000);
});

test('quantile interpolates', () => {
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(quantile([], 0.5), null);
});

test('quarterOf', () => {
  assert.equal(quarterOf('2026-03'), '2026Q1');
  assert.equal(quarterOf('2026-12'), '2026Q4');
});

test('shortName trims only the long prefix', () => {
  assert.equal(shortName('서초네이처힐3단지'), '네이처힐 3단지');
  assert.equal(shortName('서초힐스'), '서초힐스');
  assert.equal(shortName('호반써밋서초파크'), '호반 서초파크');
  assert.equal(shortName('서초호반써밋'), '서초호반써밋');
});

test('stats: recent window, year-ago change, renewals and floors', () => {
  const deals = toDeals([
    row('2026-10', 40000), row('2026-11', 44000), row('2026-08', 42000, 0, 0, 20), // 최근 6개월 새 계약 3건
    row('2025-08', 38000), row('2025-10', 40000), // 12~18개월 전
    row('2026-09', 39000, 0, 1, 7, 1), row('2026-05', 39000, 0, 1, 7, 0), // 갱신 2건, 청구권 1건
    row('2026-10', 30000, 0, 0, 7, 0, 84.9), // 다른 면적
  ]);
  const s = stats(deals, '59', '2026-12-17', CFG, 4.8);
  assert.equal(s.count, 3);
  assert.equal(s.median, 42000);
  assert.equal(Math.round(s.change * 1000), 77); // 1년 전 중간값 39000 → 42000
  assert.equal(s.renewCount, 2);
  assert.equal(s.rrShare, 0.5);
  assert.deepEqual(s.floors.map((f) => f.n), [0, 4, 1]);
  assert.ok(s.saving != null);
  assert.equal(s.cost.n, 3);
  assert.ok(s.cost.lo <= s.cost.mid && s.cost.mid <= s.cost.hi);
});

test('sumForecast adds complexes and ignores missing', () => {
  const fc = { months: ['2027-01', '2027-02'], complex: { 1: { 59: [1, 0.5] }, 2: { 59: [0.25, 0] }, 3: { 84: [9, 9] } } };
  assert.deepEqual(sumForecast(fc, ['1', '2', '3', '4'], '59'), [1.3, 0.5]);
});
