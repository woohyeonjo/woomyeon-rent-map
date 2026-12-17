// 폰 브라우저가 예전 파일을 쓰지 않도록, index.html이 붙인 ?v= 를 하위 파일에도 붙여 불러온다.
const V = new URL(import.meta.url).search;
const { KAKAO_JS_KEY } = await import(`./config.js${V}`);
const {
  CFG_KEYS, cheapEvenWithoutLoan, complexSummary, distKm, makeSetupLink, money, naverUrl, parseSetupHash,
  recentDeals, regionForecast, regionTrend, savings, shade, validCfg, won, DEFAULT_MIN_DEALS,
} = await import(`./cost.js${V}`);

const $ = (id) => document.getElementById(id);
const STORE = 'wrm.cfg';
const BANDS = [['59', '59㎡(25평)'], ['74', '74㎡(30평)'], ['84', '84㎡(34평)'], ['90+', '90㎡↑']];
const KIND = ['new', 'renew', 'unknown'];
const WALK_KM = 1;

// 설정 화면 항목: [키, 이름, 설명, 기본값]
const FIELDS = [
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

let cfg = null;
let D = null; // {deals, byCi, complexes, meta, forecast, trend}
let band = '59';
let map = null;
let shapes = [];
let overlays = [];

const loadCfg = () => {
  const fromHash = parseSetupHash(location.hash);
  if (fromHash) {
    localStorage.setItem(STORE, JSON.stringify(fromHash));
    history.replaceState(null, '', location.pathname + location.search);
  }
  try {
    const c = JSON.parse(localStorage.getItem(STORE));
    return validCfg(c) ? c : null;
  } catch { return null; }
};

async function loadData() {
  const get = (n) => fetch(`data/${n}.json`, { cache: 'no-cache' }).then((r) => r.json());
  const [rows, complexes, meta, forecast, trend] = await Promise.all(
    ['deals', 'complexes', 'meta', 'forecast', 'trend'].map(get));
  const bandOf = (a) => (a < 55 ? null : a <= 65 ? '59' : a < 80 ? '74' : a <= 90 ? '84' : '90+');
  const deals = rows.map(([cid, ym, day, floor, area, deposit, rent, k, isNew], i) => ({
    id: i, cid, ym, day, floor, area, deposit, rent, kind: KIND[k], isNew: !!isNew, band: bandOf(area),
  }));
  const byCi = {};
  for (const d of deals) (byCi[d.cid] ||= []).push(d);
  return { deals, byCi, complexes, meta, forecast, trend };
}

function loadKakao() {
  return new Promise((res, rej) => {
    if (window.kakao?.maps?.services) { res(); return; }
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_JS_KEY}&autoload=false&libraries=services`;
    s.onload = () => window.kakao.maps.load(res);
    s.onerror = rej;
    document.head.appendChild(s);
  });
}

const center = () => [cfg.lat, cfg.lng];
const cx = (ci) => ({ name: D.complexes[ci][0], umd: D.complexes[ci][1], lat: D.complexes[ci][2], lng: D.complexes[ci][3] });
const distOf = (ci) => distKm(center(), [D.complexes[ci][2], D.complexes[ci][3]]);
const bikeMin = (km) => Math.max(1, Math.ceil(km / 0.25));
const qLabel = (q) => `${q.slice(2, 4)}년 ${q[5]}분기`;
const bandLabel = () => BANDS.find(([b]) => b === band)[1];
const placeName = () => cfg.place || '기준 위치';

const minDeals = () => cfg.minDeals || DEFAULT_MIN_DEALS;
let hiddenCount = 0;

function summaries() {
  const out = [];
  hiddenCount = 0;
  for (const ci of Object.keys(D.byCi)) {
    if (distOf(ci) > cfg.radius) continue;
    const s = complexSummary(D.byCi[ci], {}, cfg, band, D.meta.updated, Number(ci));
    if (s.count >= minDeals()) out.push({ cid: Number(ci), ...s });
    else if (s.count > 0) hiddenCount += 1;
  }
  return out;
}

function render() {
  const sums = summaries();
  const best = sums.filter((s) => s.median != null && s.median > 0).sort((a, b) => b.median - a.median)[0];
  const anyNear = Object.keys(D.byCi).some((ci) => distOf(ci) <= cfg.radius);
  $('headline').innerHTML = !anyNear
    ? `이 주변은 아직 자료가 없어요. 지금은 ${D.meta.coverage.map((c) => c.split(' ').at(-1)).join('·')}만 있어요.`
    : best
      ? `지금 집보다 매달 <b>최대 ${Math.round(best.median)}만 원</b> 아낄 수 있어요. 가장 좋은 곳: ${cx(best.cid).name}`
      : '지금 집보다 싼 곳이 아직 없어요';
  $('updated').textContent = `${placeName()} 기준 ${cfg.radius}km · 매주 월요일 갱신 · 마지막 ${D.meta.updated}`;

  const newGood = D.deals.filter((d) => d.isNew && d.kind === 'new' && distOf(d.cid) <= cfg.radius
    && (savings(d, {}, cfg) ?? -1) > 0);
  $('newLine').hidden = newGood.length === 0;
  $('newLine').textContent = `이번 주 새로 올라온 아끼는 집 ${newGood.length}건 ▸`;
  $('newLine').onclick = () => openSheet('이번 주 새로 올라온 아끼는 집', '', newGood);

  $('hiddenNote').textContent = hiddenCount
    ? `최근 6개월 새 계약이 ${minDeals()}건 미만인 단지 ${hiddenCount}곳은 숨겼어요 (⚙에서 바꿀 수 있어요)` : '';
  renderBands();
  renderMap(sums);
  renderTop3(sums);
  renderForecast();
  renderTrend();
}

function renderBands() {
  $('bands').innerHTML = '';
  for (const [b, label] of BANDS) {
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
  const c = new k.LatLng(cfg.lat, cfg.lng);
  if (!map) map = new k.Map($('map'), { center: c, level: cfg.radius > 3 ? 7 : 6 });
  shapes.forEach((s) => s.setMap(null));
  shapes = [];
  const rings = cfg.radius > WALK_KM ? [[WALK_KM, '#1b7f4b'], [cfg.radius, '#6b736e']] : [[cfg.radius, '#6b736e']];
  for (const [r, color] of rings) {
    shapes.push(new k.Circle({ center: c, radius: r * 1000, strokeWeight: 1.5, strokeColor: color,
      strokeOpacity: 0.7, strokeStyle: 'dash', fillOpacity: 0 }));
  }
  const cm = document.createElement('div');
  cm.className = 'campus';
  cm.textContent = placeName().length > 10 ? '기준' : placeName();
  shapes.push(new k.CustomOverlay({ position: c, content: cm, yAnchor: 1.2 }));
  shapes.forEach((s) => s.setMap(map));

  overlays.forEach((o) => o.setMap(null));
  overlays = sums.map((s) => {
    const x = cx(s.cid);
    const el = document.createElement('div');
    el.className = `dot ${s.overBudget ? 'none' : shade(s.median)}`;
    el.textContent = s.overBudget ? '보증금 초과' : won(s.median);
    el.onclick = () => openComplex(s.cid);
    const o = new k.CustomOverlay({ position: new k.LatLng(x.lat, x.lng), content: el,
      zIndex: Math.round(s.median ?? -999) + 1000 });
    o.setMap(map);
    return o;
  });
}

function renderTop3(sums) {
  const top = sums.filter((s) => s.median != null && s.median > 0).sort((a, b) => b.median - a.median).slice(0, 3);
  $('top3').innerHTML = top.length ? '' : '<li class="muted">아직 지금 집보다 싼 곳이 없어요</li>';
  top.forEach((s, i) => {
    const x = cx(s.cid);
    const li = document.createElement('li');
    li.innerHTML = `<span class="rank">${i + 1}</span><span class="nm">${x.name}<small>${x.umd} · 자전거 약 ${bikeMin(distOf(s.cid))}분 · 최근 ${s.count}건</small></span><span class="sv">매달 ${won(s.median)}</span>`;
    li.onclick = () => {
      map?.panTo(new window.kakao.maps.LatLng(x.lat, x.lng));
      openComplex(s.cid);
    };
    $('top3').appendChild(li);
  });
}

const fmt1 = (v) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10);

function bars(values, extra, labels, avg) {
  const W = 320, H = 90, TOP = 12, n = values.length, bw = W / n;
  const tot = values.map((v, i) => v + (extra?.[i] ?? 0));
  const max = Math.max(...tot, avg ?? 0, 0.0001);
  const y = (v) => TOP + H - (v / max) * H;
  const twoLine = labels.some((l) => typeof l === 'object');
  let s = `<svg viewBox="0 0 ${W} ${TOP + H + (twoLine ? 28 : 16)}" width="100%">`;
  values.forEach((v, i) => {
    const h1 = (v / max) * H, h2 = ((extra?.[i] ?? 0) / max) * H;
    s += `<rect x="${i * bw + 3}" y="${TOP + H - h1}" width="${bw - 6}" height="${h1}" rx="2" fill="#3fa36b"/>`;
    if (h2) s += `<rect x="${i * bw + 3}" y="${TOP + H - h1 - h2}" width="${bw - 6}" height="${h2}" rx="2" fill="#e8893a"/>`;
    if (tot[i] > 0) s += `<text x="${i * bw + bw / 2}" y="${y(tot[i]) - 2}" text-anchor="middle" class="val">${fmt1(tot[i])}</text>`;
    const l = labels[i];
    s += `<text x="${i * bw + bw / 2}" y="${TOP + H + 12}" text-anchor="middle">${typeof l === 'object' ? l.m : l}</text>`;
    if (typeof l === 'object' && l.y) {
      s += `<text x="${i * bw + 2}" y="${TOP + H + 25}" text-anchor="start" class="yr">${l.y}</text>`;
      if (i > 0) s += `<line x1="${i * bw}" x2="${i * bw}" y1="${TOP}" y2="${TOP + H + 26}" stroke="#c9cec9" stroke-width="1"/>`;
    }
  });
  if (avg) {
    s += `<line x1="0" x2="${W}" y1="${y(avg)}" y2="${y(avg)}" stroke="#1d2320" stroke-dasharray="4 3" stroke-width="1"/>`;
  }
  return s + '</svg>';
}

const mLabel = (m) => `${Number(m.slice(5))}월`;
const ymLabel = (m) => `${m.slice(2, 4)}년 ${Number(m.slice(5))}월`;
// 막대 축: 첫 달과 1월에만 연도를 붙인다 → "1월 / 27년"
const axis = (months) => months.map((m, i) => ({ m: mLabel(m), y: i === 0 || m.endsWith('-01') ? `${m.slice(2, 4)}년` : '' }));
const range = (months) => `${ymLabel(months[0])} ~ ${ymLabel(months.at(-1))}`;

function renderForecast() {
  const r = regionForecast(D.forecast, D.complexes, center(), cfg.radius, band);
  if (r.peak < 0) {
    $('fcText').textContent = '이 반경·면적에서는 앞으로 1년 만기 정보가 부족해요';
    $('fcChart').innerHTML = '';
    return;
  }
  $('fcText').innerHTML = `<span class="muted small">${range(r.months)}</span><br><b>${ymLabel(r.months[r.peak])}</b>에 가장 많이 나올 것 같아요. `
    + `약 <b>${fmt1(r.total[r.peak])}건</b>으로, 1년 월평균 ${fmt1(r.avg)}건의 ${(r.total[r.peak] / r.avg).toFixed(1)}배예요.`;
  const hasMoveIn = r.moveIn.some((x) => x > 0);
  $('fcChart').innerHTML = bars(r.expiry, hasMoveIn ? r.moveIn : null, axis(r.months), r.avg)
    + `<p class="muted small">막대 위 숫자: 그달 예상 건수 · 점선: 1년 월평균${hasMoveIn ? ' · 주황: 새 아파트 입주' : ''}</p>`;
}

function line(rows, key, fmt) {
  const W = 320, H = 90;
  if (rows.length < 2) return '<p class="muted small">자료가 부족해요</p>';
  const vs = rows.map((r) => r[key]);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const pts = rows.map((r, i) => `${(i / (rows.length - 1)) * W},${H - ((r[key] - lo) / span) * (H - 10) - 5}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H + 16}" width="100%"><polyline points="${pts}" fill="none" stroke="#1b7f4b" stroke-width="2"/>`
    + `<text x="0" y="${H + 12}">${qLabel(rows[0].q)}</text><text x="${W}" y="${H + 12}" text-anchor="end">${qLabel(rows.at(-1).q)}</text>`
    + `<text x="${W}" y="10" text-anchor="end">${fmt(hi)}</text><text x="${W}" y="${H}" text-anchor="end">${fmt(lo)}</text></svg>`;
}

function renderTrend() {
  const t = regionTrend(D.trend, center(), cfg.radius, band);
  const ch = t.change;
  const last = t.rows.at(-1);
  $('trText').textContent = ch == null ? '아직 비교할 자료가 부족해요'
    : `${bandLabel()} 전세값 중간값 약 ${money(Math.round(last.median / 1000) * 1000)}, 6개월 전보다 `
      + (Math.abs(ch) < 0.005 ? '거의 그대로예요' : `${(Math.abs(ch) * 100).toFixed(1)}% ${ch > 0 ? '올랐어요' : '내렸어요'}`);
  $('trChart').innerHTML = line(t.rows, 'median', (v) => money(Math.round(v / 1000) * 1000));
  $('trShare').innerHTML = line(t.rows, 'share', (v) => `${Math.round(v * 100)}%`);
  $('trArea').textContent = t.umds.length ? `포함한 동: ${t.umds.join(', ')}` : '';
}

function dealRow(d) {
  const sv = savings(d, {}, cfg);
  const tags = (d.isNew ? '<span class="tag new">새로</span>' : '')
    + (d.kind === 'new' && cfg.companyLimit > 0 && cheapEvenWithoutLoan(d, {}, cfg)
      ? '<span class="tag real">이사 효과 빼고도 싼 집</span>' : '');
  const svTxt = d.kind !== 'new' ? '<span class="renew">갱신 계약</span>'
    : sv == null ? '<span class="renew">보증금 초과</span>'
      : `<span class="sv ${sv >= 0 ? 'plus' : 'minus'}">매달 ${won(sv)}</span>`;
  const rent = d.rent ? `월 ${d.rent}` : '전세';
  return `<li><div class="l1"><span>${d.ym.slice(2, 4)}년 ${Number(d.ym.slice(5))}월 · ${d.floor}층 · ${d.area}㎡</span>${svTxt}</div>`
    + `<div>${tags}보증금 ${money(d.deposit)} / ${rent}</div></li>`;
}

function openSheet(title, sub, deals, extraHtml = '', naver = null) {
  const sorted = [...deals].sort((a, b) => (savings(b, {}, cfg) ?? -1e9) - (savings(a, {}, cfg) ?? -1e9));
  $('sheetTitle').textContent = title;
  $('sheetSub').textContent = sub;
  $('sheetNaver').hidden = !naver;
  if (naver) $('sheetNaver').href = naver;
  $('sheetList').innerHTML = sorted.map(dealRow).join('') || '<li class="muted">계약이 없어요</li>';
  $('sheetFc').innerHTML = extraHtml;
  $('sheet').hidden = false;
}

function openComplex(ci) {
  const x = cx(ci);
  const recent = recentDeals(D.byCi[ci] || [], ci, band, D.meta.updated);
  const fc = D.forecast.complex[ci]?.[band];
  let fcHtml = `<h3 class="sub">이 단지에서 매물이 나올 달 (${bandLabel()})</h3>`;
  if (fc && fc.some((v) => v > 0)) {
    const total = fc.reduce((a, b) => a + b, 0);
    const peak = fc.indexOf(Math.max(...fc));
    fcHtml += `<p class="small">앞으로 12개월 약 ${fmt1(total)}건, 가장 많은 달은 <b>${ymLabel(D.forecast.months[peak])}</b>(${fmt1(fc[peak])}건)이에요.</p>`
      + bars(fc, null, axis(D.forecast.months), total / fc.length)
      + '<p class="muted small">막대 위 숫자: 예상 건수 · 점선: 월평균</p>';
  } else {
    fcHtml += '<p class="muted small">앞으로 12개월 안에 만기가 돌아오는 계약 정보가 없어요. 계약서에 기간이 적히지 않은 거래가 많거나, 이 면적 거래가 적은 단지예요.</p>';
  }
  openSheet(x.name, `${x.umd} · ${bandLabel()} · 자전거 약 ${bikeMin(distOf(ci))}분 · 최근 6개월 새 계약 ${recent.length}건`,
    recent, fcHtml, naverUrl(x.name));
}

// ── 설정 ──

let picked = null; // {lat, lng, place}

function openSettings() {
  const cur = cfg || {};
  picked = cfg ? { lat: cfg.lat, lng: cfg.lng, place: cfg.place || '' } : null;
  $('cfgFields').innerHTML = FIELDS.map(([title, items]) => `<h3>${title}</h3>` + items.map(([k, label, hint, def]) =>
    `<label><span>${label}<small>${hint}</small></span><input name="${k}" type="number" step="any" inputmode="decimal" value="${cur[k] ?? def}" required></label>`).join('')).join('');
  $('placeInput').value = cur.place || '';
  $('placeResult').textContent = picked ? `✓ ${picked.place || '선택됨'}` : '';
  $('radius').value = String(cur.radius ?? 3);
  $('minDeals').value = String(cur.minDeals ?? DEFAULT_MIN_DEALS);
  $('copied').hidden = true;
  $('cfgError').textContent = '';
  $('settings').showModal();
}

async function searchPlace() {
  const q = $('placeInput').value.trim();
  if (!q) return;
  $('placeResult').textContent = '찾는 중…';
  try { await loadKakao(); } catch { $('placeResult').textContent = '지도 서비스를 불러오지 못했어요'; return; }
  const s = window.kakao.maps.services;
  const done = (lat, lng, label) => {
    picked = { lat: Number(lat), lng: Number(lng), place: label };
    $('placeResult').textContent = `✓ ${label}`;
  };
  new s.Geocoder().addressSearch(q, (res, st) => {
    if (st === s.Status.OK && res.length) { done(res[0].y, res[0].x, q); return; }
    new s.Places().keywordSearch(q, (res2, st2) => {
      if (st2 === s.Status.OK && res2.length) done(res2[0].y, res2[0].x, res2[0].place_name);
      else { picked = null; $('placeResult').textContent = '찾지 못했어요. 도로명 주소로 넣어 보세요'; }
    });
  });
}

function readForm() {
  const f = new FormData($('cfgForm'));
  const o = {};
  for (const [, items] of FIELDS) for (const [k] of items) o[k] = f.get(k) === '' ? NaN : Number(f.get(k));
  o.radius = Number($('radius').value);
  o.minDeals = Number($('minDeals').value);
  if (!picked) { $('cfgError').textContent = '기준 위치를 먼저 찾아 주세요'; return null; }
  Object.assign(o, picked);
  if (!CFG_KEYS.every((k) => Number.isFinite(o[k]))) { $('cfgError').textContent = '빈 칸을 채워 주세요'; return null; }
  $('cfgError').textContent = '';
  return o;
}

async function start() {
  $('openSettings').onclick = openSettings;
  $('openSettings2').onclick = openSettings;
  $('placeSearch').onclick = searchPlace;
  $('placeInput').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); searchPlace(); } };
  $('sheet').onclick = (e) => { if (e.target === $('sheet') || e.target.dataset.close != null) $('sheet').hidden = true; };
  $('trToggle').onclick = () => { $('trMore').hidden = !$('trMore').hidden; };
  $('copyLink').onclick = async () => {
    const o = readForm();
    if (!o) return;
    const link = makeSetupLink(o, location.href);
    try { await navigator.clipboard.writeText(link); } catch { prompt('이 링크를 복사하세요', link); }
    $('copied').hidden = false;
  };
  $('cfgForm').onsubmit = (e) => {
    const o = readForm();
    if (!o) { e.preventDefault(); return; }
    localStorage.setItem(STORE, JSON.stringify(o));
    const moved = !cfg || cfg.lat !== o.lat || cfg.lng !== o.lng;
    cfg = o;
    if (moved && map) map.setCenter(new window.kakao.maps.LatLng(o.lat, o.lng));
    show();
  };

  cfg = loadCfg();
  if (!cfg) {
    $('nocfg').hidden = false;
    loadKakao().catch(() => null);
    openSettings();
    return;
  }
  await show();
}

async function show() {
  $('nocfg').hidden = true;
  $('main').hidden = false;
  if (!D) {
    const [data] = await Promise.all([loadData(), loadKakao().catch(() => null)]);
    D = data;
  }
  render();
}

start();
