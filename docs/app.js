import { KAKAO_JS_KEY } from './config.js';
import {
  CFG_KEYS, cheapEvenWithoutLoan, complexSummary, headline, makeSetupLink, money, parseSetupHash, recentDeals,
  savings, shade, won,
} from './cost.js';

const $ = (id) => document.getElementById(id);
const STORE = 'wrm.cfg';
const BANDS = [['59', '59㎡(25평)'], ['74', '74㎡(30평)'], ['84', '84㎡(34평)'], ['90+', '90㎡↑']];
const LABELS = {
  deposit: '지금 집 보증금', rent: '지금 집 월세', maint: '지금 집 관리비', area: '지금 집 전용면적(㎡)',
  cash: '보증금에 넣을 현금', sgiRate: 'SGI 대출 금리(%)', companyLimit: '회사 대출 한도', companyRate: '회사 대출 금리(%)',
  cashRate: '현금 예금 금리(%)', maxDeposit: '보증금 최대', similar: '"비슷하다" 범위',
};

let cfg = null;
let D = null; // {deals, complexes, meta, forecast, trend}
let band = '59';
let map = null;
let overlays = [];

function loadCfg() {
  const fromHash = parseSetupHash(location.hash);
  if (fromHash) {
    localStorage.setItem(STORE, JSON.stringify(fromHash));
    history.replaceState(null, '', location.pathname + location.search);
  }
  try {
    const c = JSON.parse(localStorage.getItem(STORE));
    return c && CFG_KEYS.every((k) => Number.isFinite(c[k])) ? c : null;
  } catch { return null; }
}

async function loadData() {
  const get = (n) => fetch(`data/${n}.json`, { cache: 'no-cache' }).then((r) => r.json());
  const [deals, complexes, meta, forecast, trend] = await Promise.all(
    ['deals', 'complexes', 'meta', 'forecast', 'trend'].map(get));
  return { deals, complexes, meta, forecast, trend };
}

function loadKakao() {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_JS_KEY}&autoload=false`;
    s.onload = () => window.kakao.maps.load(res);
    s.onerror = rej;
    document.head.appendChild(s);
  });
}

const summaries = () => Object.keys(D.complexes).map((cid) => ({
  cid, ...complexSummary(D.deals, D.complexes[cid], cfg, band, D.meta.updated, cid),
})).filter((s) => s.count > 0);

const bikeMin = (km) => Math.max(1, Math.ceil(km / 0.25));
const ymLabel = (ym) => `${ym.slice(2, 4)}년 ${Number(ym.slice(5))}월`;

function render() {
  const sums = summaries();
  $('headline').innerHTML = headline(sums, D.complexes)
    .replace(/(최대 \d+만 원)/, '<b>$1</b>');
  $('updated').textContent = D.meta.sample ? '⚠ 예시 데이터예요. 실제 거래가 아니에요.' : `매주 월요일 갱신 · 마지막 갱신 ${D.meta.updated}`;

  const newIds = new Set(D.meta.new_ids);
  const newGood = D.deals.filter((d) => newIds.has(d.id) && d.kind === 'new' && (savings(d, D.complexes[d.cid], cfg) ?? -1) > 0);
  $('newLine').hidden = newGood.length === 0;
  $('newLine').textContent = `이번 주 새로 올라온 아끼는 집 ${newGood.length}건 ▸`;
  $('newLine').onclick = () => openSheet('이번 주 새로 올라온 아끼는 집', '', newGood);

  renderBands();
  renderMap(sums);
  renderTop3(sums);
  renderForecast();
  renderTrend();
}

function renderBands() {
  const has = new Set(D.deals.map((d) => d.band));
  $('bands').innerHTML = '';
  for (const [b, label] of BANDS) {
    if (!has.has(b)) continue;
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.className = b === band ? 'on' : '';
    btn.onclick = () => { band = b; render(); };
    $('bands').appendChild(btn);
  }
}

function renderMap(sums) {
  const k = window.kakao?.maps;
  if (!k) { $('map').textContent = '지도를 불러오지 못했어요.'; return; }
  const [lat, lng] = D.meta.campus;
  if (!map) {
    map = new k.Map($('map'), { center: new k.LatLng(lat, lng), level: 6 });
    for (const [r, c] of [[D.meta.walk_km, '#1b7f4b'], [D.meta.radius_km, '#6b736e']]) {
      new k.Circle({ center: new k.LatLng(lat, lng), radius: r * 1000, strokeWeight: 1.5, strokeColor: c,
        strokeOpacity: 0.7, strokeStyle: 'dash', fillOpacity: 0 }).setMap(map);
    }
    const cm = document.createElement('div');
    cm.className = 'campus'; cm.textContent = '회사';
    new k.CustomOverlay({ position: new k.LatLng(lat, lng), content: cm, yAnchor: 1.2 }).setMap(map);
  }
  overlays.forEach((o) => o.setMap(null));
  overlays = sums.map((s) => {
    const c = D.complexes[s.cid];
    const el = document.createElement('div');
    const sh = s.overBudget ? 'none' : shade(s.median);
    el.className = `dot ${sh}`;
    el.textContent = s.overBudget ? '보증금 초과' : won(s.median);
    el.onclick = () => openComplex(s.cid);
    const o = new k.CustomOverlay({ position: new k.LatLng(c.lat, c.lng), content: el, zIndex: Math.round(s.median ?? -999) + 1000 });
    o.setMap(map);
    return o;
  });
}

function renderTop3(sums) {
  const top = sums.filter((s) => s.median != null && s.median > 0).sort((a, b) => b.median - a.median).slice(0, 3);
  $('top3').innerHTML = top.length ? '' : '<li class="muted">아직 지금 집보다 싼 곳이 없어요</li>';
  top.forEach((s, i) => {
    const c = D.complexes[s.cid];
    const li = document.createElement('li');
    li.innerHTML = `<span class="rank">${i + 1}</span><span class="nm">${c.name}<small>${c.umd} · 자전거 약 ${bikeMin(c.dist_km)}분 · 최근 ${s.count}건</small></span><span class="sv">매달 ${won(s.median)}</span>`;
    li.onclick = () => {
      map?.panTo(new window.kakao.maps.LatLng(c.lat, c.lng));
      openComplex(s.cid);
    };
    $('top3').appendChild(li);
  });
}

function bars(values, extra, labels) {
  const W = 320, H = 90, n = values.length, bw = W / n;
  const tot = values.map((v, i) => v + (extra?.[i] ?? 0));
  const max = Math.max(...tot, 0.0001);
  let s = `<svg viewBox="0 0 ${W} ${H + 16}" width="100%">`;
  values.forEach((v, i) => {
    const h1 = (v / max) * H, h2 = ((extra?.[i] ?? 0) / max) * H;
    s += `<rect x="${i * bw + 3}" y="${H - h1}" width="${bw - 6}" height="${h1}" rx="2" fill="#3fa36b"/>`;
    if (h2) s += `<rect x="${i * bw + 3}" y="${H - h1 - h2}" width="${bw - 6}" height="${h2}" rx="2" fill="#e8893a"/>`;
    s += `<text x="${i * bw + bw / 2}" y="${H + 12}" text-anchor="middle">${labels[i]}</text>`;
  });
  return s + '</svg>';
}

function renderForecast() {
  const f = D.forecast, b = f.bands[band], p = f.peak[band];
  $('fcText').textContent = p
    ? `${Number(p.month.slice(5))}월에 집이 가장 많이 나올 것 같아요 (평소의 ${p.ratio}배)`
    : '앞으로 1년 동안 만기 정보가 부족해요';
  const hasMoveIn = b.move_in.some((x) => x > 0);
  $('fcChart').innerHTML = bars(b.expiry, hasMoveIn ? b.move_in : null, f.months.map((m) => `${Number(m.slice(5))}월`))
    + (hasMoveIn ? '<p class="muted small">초록: 계약 만기 · 주황: 새 아파트 입주</p>' : '');
}

function line(rows, key, fmt) {
  const W = 320, H = 90;
  if (rows.length < 2) return '<p class="muted small">자료가 부족해요</p>';
  const vs = rows.map((r) => r[key]);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const pts = rows.map((r, i) => `${(i / (rows.length - 1)) * W},${H - ((r[key] - lo) / span) * (H - 10) - 5}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H + 16}" width="100%"><polyline points="${pts}" fill="none" stroke="#1b7f4b" stroke-width="2"/>`
    + `<text x="0" y="${H + 12}">${ymLabel(rows[0].ym)}</text><text x="${W}" y="${H + 12}" text-anchor="end">${ymLabel(rows.at(-1).ym)}</text>`
    + `<text x="${W}" y="10" text-anchor="end">${fmt(hi)}</text><text x="${W}" y="${H}" text-anchor="end">${fmt(lo)}</text></svg>`;
}

function renderTrend() {
  const rows = D.trend.bands[band] || [];
  const ch = D.trend.summary[band]?.change_6m;
  const label = BANDS.find(([b]) => b === band)[1];
  $('trText').textContent = ch == null ? '아직 비교할 자료가 부족해요'
    : Math.abs(ch) < 0.005 ? `최근 6개월 ${label} 전세값은 거의 그대로예요`
      : `최근 6개월 ${label} 전세값이 ${(Math.abs(ch) * 100).toFixed(1)}% ${ch > 0 ? '올랐어요' : '내렸어요'}`;
  $('trChart').innerHTML = line(rows, 'equiv', money);
  $('trShare').innerHTML = line(rows, 'rent_share', (v) => `${Math.round(v * 100)}%`);
}

function dealRow(d) {
  const c = D.complexes[d.cid];
  const sv = savings(d, c, cfg);
  const isNew = D.meta.new_ids.includes(d.id);
  const tags = (isNew ? '<span class="tag new">새로</span>' : '')
    + (d.kind === 'new' && cheapEvenWithoutLoan(d, c, cfg) ? '<span class="tag real">이사 효과 빼고도 싼 집</span>' : '');
  const svTxt = d.kind !== 'new' ? '<span class="renew">갱신 계약</span>'
    : sv == null ? '<span class="renew">보증금 초과</span>'
      : `<span class="sv ${sv >= 0 ? 'plus' : 'minus'}">매달 ${won(sv)}</span>`;
  const rent = d.rent ? `월 ${d.rent}` : '전세';
  return `<li><div class="l1"><span>${ymLabel(d.ym)} · ${d.floor}층 · ${d.area}㎡</span>${svTxt}</div>`
    + `<div>${tags}보증금 ${money(d.deposit)} / ${rent}</div></li>`;
}

function openSheet(title, sub, deals, fcHtml = '') {
  const sorted = [...deals].sort((a, b) => (savings(b, D.complexes[b.cid], cfg) ?? -1e9) - (savings(a, D.complexes[a.cid], cfg) ?? -1e9));
  $('sheetTitle').textContent = title;
  $('sheetSub').textContent = sub;
  $('sheetList').innerHTML = sorted.map(dealRow).join('') || '<li class="muted">계약이 없어요</li>';
  $('sheetFc').innerHTML = fcHtml;
  $('sheet').hidden = false;
}

function openComplex(cid) {
  const c = D.complexes[cid];
  const label = BANDS.find(([b]) => b === band)[1];
  const recent = recentDeals(D.deals, cid, band, D.meta.updated);
  const fc = D.forecast.complex[cid]?.[band];
  const fcHtml = fc && fc.some((x) => x > 0)
    ? `<h2>이 단지에서 집이 나올 달</h2>${bars(fc, null, D.forecast.months.map((m) => `${Number(m.slice(5))}월`))}` : '';
  openSheet(c.name, `${c.umd} · ${label} · 자전거 약 ${bikeMin(c.dist_km)}분 · 최근 6개월 새 계약 ${recent.length}건`, recent, fcHtml);
}

function openSettings() {
  const cur = cfg || {};
  $('cfgFields').innerHTML = CFG_KEYS.map((k) =>
    `<label>${LABELS[k]}<input name="${k}" type="number" step="any" inputmode="decimal" value="${cur[k] ?? ''}" required></label>`).join('');
  $('copied').hidden = true;
  $('settings').showModal();
}

function readForm() {
  const f = new FormData($('cfgForm'));
  const o = Object.fromEntries(CFG_KEYS.map((k) => [k, Number(f.get(k))]));
  return CFG_KEYS.every((k) => Number.isFinite(o[k]) && f.get(k) !== '') ? o : null;
}

async function start() {
  $('openSettings').onclick = openSettings;
  $('openSettings2').onclick = openSettings;
  $('sheet').onclick = (e) => { if (e.target === $('sheet') || e.target.dataset.close != null) $('sheet').hidden = true; };
  $('trToggle').onclick = () => { $('trMore').hidden = !$('trMore').hidden; };
  $('copyLink').onclick = async () => {
    const o = readForm();
    if (!o) return;
    const link = makeSetupLink(o, location.href);
    try { await navigator.clipboard.writeText(link); } catch { prompt('이 링크를 복사하세요', link); }
    $('copied').hidden = false;
  };
  $('cfgForm').onsubmit = () => {
    const o = readForm();
    if (!o) return;
    localStorage.setItem(STORE, JSON.stringify(o));
    cfg = o;
    show();
  };

  cfg = loadCfg();
  if (!cfg) { $('nocfg').hidden = false; return; }
  await show();
}

async function show() {
  $('nocfg').hidden = true;
  $('main').hidden = false;
  if (!D) {
    const [data] = await Promise.all([loadData(), loadKakao().catch(() => null)]);
    D = data;
    if (!D.deals.some((d) => d.band === band)) band = BANDS.map(([b]) => b).find((b) => D.deals.some((d) => d.band === b)) || '59';
  }
  render();
}

start();
