// 브라우저에서만 쓰는 비용 계산과 문구. 금액 단위는 만원.

const m = (amount, ratePct) => (amount * ratePct) / 100 / 12;

// 이사할 때: 회사 대출 → 현금 → SGI 순서로 보증금을 채운다.
export function fundingCost(deposit, cfg) {
  let left = deposit;
  const company = Math.min(left, cfg.companyLimit); left -= company;
  const cash = Math.min(left, cfg.cash); left -= cash;
  return m(company, cfg.companyRate) + m(cash, cfg.cashRate) + m(left, cfg.sgiRate);
}

// 지금 집: 회사 대출 없이 현금 → SGI.
export function baselineNow(cfg) {
  const cash = Math.min(cfg.deposit, cfg.cash);
  return cfg.rent + m(cash, cfg.cashRate) + m(cfg.deposit - cash, cfg.sgiRate) + cfg.maint;
}

export function baselineMoved(cfg) {
  return cfg.rent + fundingCost(cfg.deposit, cfg) + cfg.maint;
}

export function maintFor(complex, area, cfg) {
  if (complex && complex.maint_per_m2) return (complex.maint_per_m2 * area) / 10000;
  return (cfg.maint / cfg.area) * area;
}

export function monthlyCost(deal, complex, cfg) {
  if (deal.deposit > cfg.maxDeposit) return null;
  return deal.rent + fundingCost(deal.deposit, cfg) + maintFor(complex, deal.area, cfg);
}

export function savings(deal, complex, cfg) {
  const c = monthlyCost(deal, complex, cfg);
  return c == null ? null : baselineNow(cfg) - c;
}

export function cheapEvenWithoutLoan(deal, complex, cfg) {
  const c = monthlyCost(deal, complex, cfg);
  if (c == null) return false;
  const b = baselineMoved(cfg);
  return c < b || (Math.abs(c - b) <= cfg.similar && deal.area > cfg.area);
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null;
};

export function monthsBack(today, n) {
  const [y, mo] = today.slice(0, 7).split('-').map(Number);
  const t = y * 12 + (mo - 1) - n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

// 최근 6개월 신규 계약, 선택 면적 구간만.
export function recentDeals(deals, cid, band, today) {
  const from = monthsBack(today, 6);
  return deals.filter((d) => d.cid === cid && d.band === band && d.kind === 'new' && d.ym >= from);
}

export function complexSummary(deals, complex, cfg, band, today, cid) {
  const recent = recentDeals(deals, cid, band, today);
  const sv = recent.map((d) => savings(d, complex, cfg)).filter((v) => v != null);
  return { median: median(sv), count: recent.length, overBudget: recent.length > 0 && sv.length === 0 };
}

export function shade(saving) {
  if (saving == null) return 'none';
  if (saving >= 50) return 'g3';
  if (saving >= 20) return 'g2';
  if (saving >= 5) return 'g1';
  if (saving > -5) return 'gray';
  return 'orange';
}

export const won = (v) => `${v >= 0 ? '−' : '+'}${Math.round(Math.abs(v))}만`;

// summaries: [{cid, median}], complexes: {cid: {name}}
export function headline(summaries, complexes) {
  const best = summaries.filter((s) => s.median != null && s.median > 0).sort((a, b) => b.median - a.median)[0];
  if (!best) return '지금 집보다 싼 곳이 아직 없어요';
  return `지금 집보다 매달 최대 ${Math.round(best.median)}만 원 아낄 수 있어요. 가장 좋은 곳: ${complexes[best.cid].name}`;
}

export function money(manwon) {
  if (manwon >= 10000) {
    const eok = manwon / 10000;
    return `${Number.isInteger(eok) ? eok : eok.toFixed(1).replace(/\.0$/, '')}억`;
  }
  return `${manwon.toLocaleString('ko-KR')}만`;
}

const b64u = {
  enc: (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))),
};

export const CFG_KEYS = ['deposit', 'rent', 'maint', 'area', 'cash', 'sgiRate', 'companyLimit', 'companyRate',
  'cashRate', 'maxDeposit', 'similar'];

export function parseSetupHash(hash) {
  const mm = /#cfg=([A-Za-z0-9_-]+)/.exec(hash || '');
  if (!mm) return null;
  try {
    const o = JSON.parse(b64u.dec(mm[1]));
    return CFG_KEYS.every((k) => typeof o[k] === 'number' && Number.isFinite(o[k])) ? o : null;
  } catch {
    return null;
  }
}

export function makeSetupLink(cfg, baseUrl) {
  const o = Object.fromEntries(CFG_KEYS.map((k) => [k, cfg[k]]));
  return `${baseUrl.split('#')[0]}#cfg=${b64u.enc(JSON.stringify(o))}`;
}
