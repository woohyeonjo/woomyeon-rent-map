import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  baselineMoved, baselineNow, complexSummary, fundingCost, headline, maintFor, makeSetupLink, money,
  monthlyCost, parseSetupHash, shade, cheapEvenWithoutLoan, distKm, regionForecast, regionTrend, shiftQuarter, naverUrl,
} from './cost.js';

// 테스트용 가상 값(실제 가계 정보 아님)
const CFG = { deposit: 40000, rent: 100, maint: 20, area: 59.97, cash: 10000, sgiRate: 4.0,
  companyLimit: 20000, companyRate: 2.0, cashRate: 3.0, maxDeposit: 45000, similar: 5,
  lat: 37.0, lng: 127.0, radius: 3, place: '가상 주소' };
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

test('setup link without place still valid', () => {
  const { place, ...rest } = CFG;
  assert.deepEqual(parseSetupHash(new URL(makeSetupLink(rest, 'https://x/')).hash), rest);
});

test('distance', () => {
  near(distKm([37.5663, 126.9779], [37.4979, 127.0276]), 8.8, 0.3);
});

const CX = [['가', '동', 37.0, 127.0], ['나', '동', 37.0, 127.1]]; // 두 번째는 약 8.9km 떨어짐

test('region forecast sums only complexes inside radius and computes average', () => {
  const months = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
  const fc = { months, complex: { 0: { 59: [0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6] }, 1: { 59: Array(12).fill(100) } },
    move_in: [{ lat: 37.0, lng: 127.0, month: '2027-02', units: 10, band_share: { 59: 0.5 } }] };
  const r = regionForecast(fc, CX, [37.0, 127.0], 3, '59');
  assert.equal(r.expiry[1], 6);
  assert.equal(r.moveIn[1], 5);
  assert.equal(r.peak, 1);
  near(r.avg, 17 / 12, 0.001);
  assert.equal(regionForecast(fc, CX, [37.0, 127.0], 3, '84').peak, -1);
});

test('region trend merges histograms into a median and 2-quarter change', () => {
  const tr = { bucket: 1000, quarters: ['2026Q1', '2026Q2', '2026Q3'],
    areas: { a: { 59: [[3, 1, 40, 1, 50, 1, 90, 1], 0, [1, 0, 60, 1]] }, far: { 59: [[1, 1, 1, 1], [1, 1, 1, 1], [1, 1, 1, 1]] } },
    centers: { a: [37.0, 127.0, '가동'], far: [37.0, 127.1, '나동'] } };
  const r = regionTrend(tr, [37.0, 127.0], 3, '59');
  assert.deepEqual(r.rows.map((x) => x.q), ['2026Q1', '2026Q3']);
  assert.equal(r.rows[0].median, 50500); // 4억·5억·9억 → 가운데 5억 구간
  near(r.rows[0].share, 1 / 3, 1e-9);
  near(r.change, 60500 / 50500 - 1, 1e-9);
  assert.deepEqual(r.umds, ['가동']);
});
test('quarter shift', () => {
  assert.equal(shiftQuarter('2026Q1', -2), '2025Q3');
});

test('naver url strips parentheses', () => {
  assert.equal(naverUrl('새티스(402-10)'), `https://m.land.naver.com/search/result/${encodeURIComponent('새티스')}`);
});
test('minDeals is optional but must be a positive integer', () => {
  assert.deepEqual(parseSetupHash(new URL(makeSetupLink({ ...CFG, minDeals: 5 }, 'https://x/')).hash).minDeals, 5);
  assert.equal(parseSetupHash(new URL(makeSetupLink(CFG, 'https://x/')).hash).minDeals, undefined);
  const bad = makeSetupLink(CFG, 'https://x/').split('#cfg=')[1];
  const o = JSON.parse(Buffer.from(bad.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
  o.minDeals = 0;
  const enc = Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(parseSetupHash(`#cfg=${enc}`), null);
});

test('FIELDS covers every money key', async () => {
  const { FIELDS, CFG_KEYS } = await import('./cost.js');
  const keys = FIELDS.flatMap(([, items]) => items.map(([k]) => k));
  assert.deepEqual(CFG_KEYS.filter((k) => !['lat', 'lng', 'radius'].includes(k)).sort(), keys.sort());
});
