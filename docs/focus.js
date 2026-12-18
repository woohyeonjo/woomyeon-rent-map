// 정해 둔 단지들만 깊게 보는 화면의 계산. 금액 단위는 만원. 브라우저 밖(node 테스트)에서도 돈다.
import { monthlyCost, monthsBack, savings } from './cost.js';

export const bandOf = (a) => (a < 55 ? null : a <= 65 ? '59' : a < 80 ? '74' : a <= 90 ? '84' : '90+');
const KIND = ['new', 'renew', 'unknown'];

// focus.json의 배열 행 → 객체
export function toDeals(rows) {
  return rows.map(([cid, ym, day, floor, area, deposit, rent, k, rr, isNew]) => ({
    cid: String(cid), ym, day, floor, area, deposit, rent, kind: KIND[k], rr: !!rr, isNew: !!isNew, band: bandOf(area),
  }));
}

// 월세를 전세로 치면 얼마인지: 보증금 + 월세×12 ÷ 전환율
export const equiv = (d, rate) => Math.round(d.deposit + (d.rent * 12 * 100) / rate);

export function quantile(xs, p) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

export const quarterOf = (ym) => `${ym.slice(0, 4)}Q${Math.floor((Number(ym.slice(5)) - 1) / 3) + 1}`;

const FLOORS = [['1~5층', 1, 5], ['6~15층', 6, 15], ['16층 이상', 16, 999]];

// 한 단지(또는 여러 단지)의 한 면적대 통계. deals: toDeals 결과(그 단지 것만), today: 'YYYY-MM-DD'
export function stats(deals, band, today, cfg, rate) {
  const mine = deals.filter((d) => d.band === band);
  const fresh = mine.filter((d) => d.kind === 'new');
  const within = (from, to) => fresh.filter((d) => d.ym >= from && (!to || d.ym < to));
  const recent = within(monthsBack(today, 6));
  const yearAgo = within(monthsBack(today, 18), monthsBack(today, 12));
  const eq = recent.map((d) => equiv(d, rate));
  const median = quantile(eq, 0.5);
  const ago = quantile(yearAgo.map((d) => equiv(d, rate)), 0.5);
  const sv = cfg ? recent.map((d) => savings(d, {}, cfg)).filter((v) => v != null) : [];
  const cost = cfg ? recent.map((d) => monthlyCost(d, {}, cfg)).filter((v) => v != null) : [];

  const renew = mine.filter((d) => d.kind === 'renew' && d.ym >= monthsBack(today, 12));
  const byQ = new Map();
  for (const d of fresh) (byQ.get(quarterOf(d.ym)) || byQ.set(quarterOf(d.ym), []).get(quarterOf(d.ym))).push(equiv(d, rate));
  const quarters = [...byQ.keys()].sort().map((q) => ({ q, median: quantile(byQ.get(q), 0.5), n: byQ.get(q).length }));
  const two = within(monthsBack(today, 24));
  const floors = FLOORS.map(([label, lo, hi]) => {
    const v = two.filter((d) => d.floor >= lo && d.floor <= hi).map((d) => equiv(d, rate));
    return { label, n: v.length, median: quantile(v, 0.5) };
  });

  return {
    count: recent.length,
    median,
    p25: quantile(eq, 0.25),
    p75: quantile(eq, 0.75),
    change: median != null && ago ? (median - ago) / ago : null,
    saving: quantile(sv, 0.5),
    cost: { lo: quantile(cost, 0.25), mid: quantile(cost, 0.5), hi: quantile(cost, 0.75), n: cost.length },
    overBudget: recent.length > 0 && cfg != null && sv.length === 0,
    rentShare: recent.length ? recent.filter((d) => d.rent > 0).length / recent.length : null,
    renewCount: renew.length,
    rrShare: renew.length ? renew.filter((d) => d.rr).length / renew.length : null,
    quarters,
    floors,
    points: fresh.map((d) => ({ ym: d.ym, v: equiv(d, rate) })),
    recentAll: mine.filter((d) => d.ym >= monthsBack(today, 12)),
  };
}

// forecast.json의 단지별 12개월 값을 더한다. cids: 문자열 배열
export function sumForecast(forecast, cids, band) {
  const out = Array(forecast.months.length).fill(0);
  for (const c of cids) (forecast.complex[c]?.[band] || []).forEach((v, i) => { out[i] += v; });
  return out.map((v) => Math.round(v * 10) / 10);
}

// 화면용 짧은 이름: "서초네이처힐3단지" → "네이처힐 3단지"
export const shortName = (n) => n.replace(/^서초네이처힐/, '네이처힐').replace(/(\D)(\d+)단지$/, '$1 $2단지')
  .replace(/^호반써밋서초파크뷰$/, '호반 파크뷰').replace(/^호반써밋서초파크$/, '호반 서초파크');

// 지금 집을 전세로 치면
export const homeEquiv = (cfg, rate) => equiv({ deposit: cfg.deposit, rent: cfg.rent }, rate);
