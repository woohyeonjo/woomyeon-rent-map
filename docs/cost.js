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

// 설정 화면 항목: [키, 이름, 설명, 기본값]
export const FIELDS = [
  ['지금 집', [
    ['deposit', '보증금', '만원', ''],
    ['rent', '월세', '만원, 전세면 0', ''],
    ['maint', '관리비', '만원/월', ''],
    ['area', '전용면적', '㎡', ''],
  ]],
  ['돈 사정', [
    ['cash', '보증금에 넣을 수 있는 현금', '만원', ''],
    ['cashRate', '그 현금을 예금하면 받을 금리', '%', 2.5],
    ['sgiRate', '전세대출 금리', '%, 모자란 보증금을 빌릴 때', 4.0],
    ['companyLimit', '이사할 때 새로 받을 수 있는 저리 대출 한도', '만원, 회사·정책대출, 없으면 0', 0],
    ['companyRate', '그 저리 대출 금리', '%', 0],
    ['maxDeposit', '감당할 수 있는 보증금 최대', '만원', ''],
    ['similar', '"비슷하다"로 볼 차이', '만원/월', 5],
  ]],
];

export const CFG_KEYS = ['deposit', 'rent', 'maint', 'area', 'cash', 'sgiRate', 'companyLimit', 'companyRate',
  'cashRate', 'maxDeposit', 'similar', 'lat', 'lng', 'radius'];

const validCfg = (o) => !!o && CFG_KEYS.every((k) => typeof o[k] === 'number' && Number.isFinite(o[k]))
  && (o.place === undefined || typeof o.place === 'string')
  && (o.minDeals === undefined || (Number.isInteger(o.minDeals) && o.minDeals >= 1))
  && (o.targets === undefined || (Array.isArray(o.targets) && o.targets.every((x) => typeof x === 'string')));
export const DEFAULT_MIN_DEALS = 3;
export { validCfg };

export function parseSetupHash(hash) {
  const mm = /#cfg=([A-Za-z0-9_-]+)/.exec(hash || '');
  if (!mm) return null;
  try {
    const o = JSON.parse(b64u.dec(mm[1]));
    return validCfg(o) ? o : null;
  } catch {
    return null;
  }
}

export function makeSetupLink(cfg, baseUrl) {
  const o = Object.fromEntries(CFG_KEYS.map((k) => [k, cfg[k]]));
  if (cfg.place) o.place = cfg.place;
  if (cfg.minDeals) o.minDeals = cfg.minDeals;
  if (cfg.targets) o.targets = cfg.targets;
  return `${baseUrl.split('#')[0]}#cfg=${b64u.enc(JSON.stringify(o))}`;
}

// ── 지역(중심점+반경) 계산 ──

export function distKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2
    + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// forecast: {months, complex: {ci: {band: [12]}}, move_in: [{lat,lng,month,units,band_share}]}
// complexes: [[name, umd, lat, lng], ...]
export function regionForecast(forecast, complexes, center, radius, band) {
  const n = forecast.months.length;
  const expiry = Array(n).fill(0);
  const moveIn = Array(n).fill(0);
  for (const [ci, bands] of Object.entries(forecast.complex)) {
    const c = complexes[Number(ci)];
    if (!c || !bands[band] || distKm(center, [c[2], c[3]]) > radius) continue;
    bands[band].forEach((v, i) => { expiry[i] += v; });
  }
  for (const m of forecast.move_in || []) {
    const i = forecast.months.indexOf(m.month);
    if (i < 0 || distKm(center, [m.lat, m.lng]) > radius) continue;
    moveIn[i] += m.units * ((m.band_share || {})[band] || 0);
  }
  const total = expiry.map((v, i) => v + moveIn[i]);
  const avg = total.reduce((a, b) => a + b, 0) / n;
  const peak = avg > 0 ? total.indexOf(Math.max(...total)) : -1;
  return { months: forecast.months, expiry, moveIn, total, avg, peak };
}

// trend: {bucket, quarters, areas: {key: {band: [[n, nRent, b1, c1, b2, c2, ...] | 0]}}, centers: {key: [lat,lng,umd]}}
// 반경 안 동들의 구간별 건수를 합쳐 중위값(구간 가운데 값)을 낸다.
export function regionTrend(trend, center, radius, band) {
  const keys = Object.keys(trend.centers).filter((k) => distKm(center, trend.centers[k]) <= radius);
  const bucket = trend.bucket || 1000;
  const rows = trend.quarters.map((q, i) => {
    let n = 0, nr = 0;
    const hist = new Map();
    for (const k of keys) {
      const c = trend.areas[k]?.[band]?.[i];
      if (!c) continue;
      n += c[0]; nr += c[1];
      for (let j = 2; j < c.length; j += 2) hist.set(c[j], (hist.get(c[j]) || 0) + c[j + 1]);
    }
    if (!n) return null;
    let acc = 0, med = null;
    for (const b of [...hist.keys()].sort((a, z) => a - z)) {
      acc += hist.get(b);
      if (acc >= n / 2) { med = (b + 0.5) * bucket; break; }
    }
    return { q, n, median: med, share: nr / n };
  }).filter(Boolean);
  const last = rows.at(-1);
  const prev = last && rows.find((r) => r.q === shiftQuarter(last.q, -2));
  return { rows, umds: keys.map((k) => trend.centers[k][2]), change: prev ? (last.median - prev.median) / prev.median : null };
}
export function shiftQuarter(q, n) {
  const t = Number(q.slice(0, 4)) * 4 + Number(q[5]) - 1 + n;
  return `${Math.floor(t / 4)}Q${(t % 4) + 1}`;
}

// 네이버 부동산 모바일 검색. "새티스(402-10)" 같은 괄호는 뺀다.
export function naverUrl(name) {
  const q = name.replace(/\(.*?\)/g, '').trim();
  return `https://m.land.naver.com/search/result/${encodeURIComponent(q)}`;
}