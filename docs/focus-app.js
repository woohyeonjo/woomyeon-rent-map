// 정해 둔 단지만 보는 화면. 폰 브라우저가 예전 파일을 쓰지 않도록 ?v= 를 하위 파일에도 붙인다.
const V = new URL(import.meta.url).search;
const {
  CFG_KEYS, FIELDS, baselineNow, cheapEvenWithoutLoan, makeSetupLink, money, naverUrl, parseSetupHash, savings, shade, validCfg, won,
} = await import(`./cost.js${V}`);
const { axis, bars, costChart, fmt1, heat, mapView, range, scatter, spark, trendChart, ymLabel } = await import(`./charts.js${V}`);
const { shortName, stats, sumForecast, toDeals } = await import(`./focus.js${V}`);

const $ = (id) => document.getElementById(id);
const STORE = 'wrm.cfg';
const BANDS = [['59', '59㎡(25평)'], ['74', '74㎡(30평)'], ['84', '84㎡(34평)'], ['90+', '90㎡↑']];
// 지역 지도 화면과 설정을 같이 쓰므로, 위치가 없으면 우면동으로 채운다
const PLACE = { lat: 37.4650, lng: 127.0228, radius: 3, place: '우면동' };

let cfg = null;
let D = null; // {focus, deals, byCi, forecast, meta, rate, ll}
let band = '59';
let mode = 'cost';
let month = -1; // 매물 지도에서 고른 달 (-1이면 가장 많은 달)

const eok = (v) => money(Math.round(v / 100) * 100);
const pct = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(1)}%`;
const bandLabel = () => BANDS.find(([b]) => b === band)[1];
const nameOf = (ci) => D.focus.complexes[ci][0];
// 지도용 아주 짧은 이름
const tiny = (n) => n.replace(/^서초네이처힐(\d)단지$/, '$1단지').replace('호반써밋서초파크뷰', '파크뷰')
  .replace('호반써밋서초파크', '서초파크').replace('서초호반써밋', '호반써밋');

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
  const [focus, forecast, meta, complexes] = await Promise.all(['focus', 'forecast', 'meta', 'complexes'].map(get));
  const deals = toDeals(focus.deals);
  const byCi = {};
  for (const d of deals) (byCi[d.cid] ||= []).push(d);
  const ll = Object.fromEntries(Object.keys(focus.complexes).map((ci) => [ci, complexes[ci].slice(2, 4)]));
  return { focus, deals, byCi, forecast, meta, rate: focus.rate, ll };
}

// 지켜보는 단지는 고정 (config/focus.yaml의 default)
const targets = () => D.focus.default;

function render() {
  const today = D.meta.updated;
  const ts = targets();
  const S = Object.fromEntries(ts.map((ci) => [ci, stats(D.byCi[ci] || [], band, today, cfg, D.rate)]));
  const all = stats(ts.flatMap((ci) => D.byCi[ci] || []), band, today, null, D.rate);
  const fc = sumForecast(D.forecast, ts, band);
  const peak = fc.some((v) => v > 0) ? fc.indexOf(Math.max(...fc)) : -1;
  if (month < 0 || month >= fc.length) month = peak;

  const best = ts.filter((ci) => S[ci].saving != null).sort((a, b) => S[b].saving - S[a].saving)[0];
  $('headline').innerHTML = best && S[best].saving > 0
    ? `${bandLabel()} 기준, 지금 집보다 매달 <b>최대 ${Math.round(S[best].saving)}만 원</b> 아낄 수 있어요`
    : `${bandLabel()}은 지금 집보다 싼 곳이 아직 없어요`;
  $('updated').textContent = `우면동 ${ts.length}개 단지 · 매주 월요일 갱신 · 마지막 ${today}`;

  const fresh = ts.flatMap((ci) => (D.byCi[ci] || []).filter((d) => d.isNew && d.band === band));
  $('newLine').hidden = fresh.length === 0;
  $('newLine').textContent = `이번 주 새로 올라온 계약 ${fresh.length}건 ▸`;
  $('newLine').onclick = () => openList('이번 주 새로 올라온 계약', bandLabel(), fresh);

  // 요약 세 칸 = 지도 바꾸는 버튼
  $('tFc').textContent = peak < 0 ? '정보 없음' : ymLabel(D.forecast.months[peak]);
  $('tFc2').textContent = peak < 0 ? '' : `약 ${fmt1(fc[peak])}건`;
  $('tTr').textContent = all.change == null ? '—' : pct(all.change);
  $('tTr2').textContent = all.median == null ? '' : `전세 환산 ${eok(all.median)}`;
  $('tCost').textContent = best && S[best].saving > 0 ? `${Math.round(S[best].saving)}만/월` : '없음';
  $('tCost2').textContent = best ? shortName(nameOf(best)) : '';
  document.querySelectorAll('#tiles .tile').forEach((b) => { b.classList.toggle('on', b.dataset.mode === mode); });
  document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.dataset.panel !== mode; });

  renderBands();
  renderMap(ts, S, fc);
  if (mode === 'fc') renderForecast(ts, fc, peak);
  if (mode === 'tr') renderTrend(ts, S, all);
  if (mode === 'cost') renderCost(ts, S);
}

function renderBands() {
  $('bands').innerHTML = '';
  for (const [b, label] of BANDS) {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.className = b === band ? 'on' : '';
    btn.onclick = () => { band = b; month = -1; render(); };
    $('bands').appendChild(btn);
  }
}

const SHADE = { g3: '#1b7f4b', g2: '#3fa36b', g1: '#9fd0b3', gray: '#c9cec9', orange: '#e8893a' };
const NONE = { fill: '#fff', stroke: '#c9cec9' };

function renderMap(ts, S, fc) {
  const base = (ci) => ({ ci, label: tiny(nameOf(ci)), lat: D.ll[ci][0], lng: D.ll[ci][1],
    group: /네이처힐/.test(nameOf(ci)) ? '네이처힐' : null, r: 15 });
  let pts, title, legend;
  if (mode === 'cost') {
    title = '💰 지금 집보다 매달 얼마나 아낄까';
    pts = ts.map((ci) => {
      const s = S[ci], p = base(ci);
      if (s.overBudget) return { ...p, ...NONE, text: '초과' };
      if (s.saving == null) return { ...p, ...NONE, text: '' };
      const c = shade(s.saving);
      return { ...p, fill: SHADE[c], text: `${s.saving >= 0 ? '−' : '+'}${Math.round(Math.abs(s.saving))}`, textOn: c === 'g3' || c === 'g2' };
    });
    legend = sw(SHADE.g3, '50만↑ 아껴요') + sw(SHADE.g2, '20만↑') + sw(SHADE.g1, '조금') + sw(SHADE.gray, '비슷')
      + sw(SHADE.orange, '더 들어요') + sw('#fff', '계약 없음·보증금 초과', '#c9cec9') + '<br>원 안 숫자: 매달 만 원';
  } else if (mode === 'tr') {
    title = '📈 1년 전보다 전월세가 얼마나 올랐나';
    const col = (x) => (x >= 0.1 ? '#c4641c' : x >= 0.03 ? '#f0b080' : x > -0.03 ? '#c9cec9' : '#3fa36b');
    pts = ts.map((ci) => {
      const s = S[ci], p = base(ci);
      if (s.change == null) return { ...p, ...NONE, text: '' };
      return { ...p, fill: col(s.change), text: `${s.change > 0 ? '+' : ''}${Math.round(s.change * 100)}%`, textOn: s.change >= 0.1 };
    });
    legend = sw('#c4641c', '10%↑ 올랐어요') + sw('#f0b080', '3~10%') + sw('#c9cec9', '그대로') + sw('#3fa36b', '내렸어요')
      + sw('#fff', '비교 자료 없음', '#c9cec9');
  } else {
    const m = D.forecast.months[month];
    title = `📅 ${ymLabel(m)}에 만기가 돌아오는 집`;
    const vals = ts.map((ci) => D.forecast.complex[ci]?.[band]?.[month] || 0);
    const max = Math.max(1, ...ts.flatMap((ci) => D.forecast.complex[ci]?.[band] || [0]));
    pts = ts.map((ci, i) => {
      const v = vals[i], p = base(ci);
      if (!v) return { ...p, r: 7, ...NONE, text: '' };
      return { ...p, r: 8 + 9 * Math.sqrt(v / max), fill: '#1b7f4b', text: fmt1(v), textOn: true };
    });
    legend = `원이 클수록 그달 매물이 많이 나와요 (숫자: 예상 건수). 아래 막대에서 달을 고르세요. 고른 단지 합계 ${fmt1(fc[month])}건`;
  }
  $('mapTitle').textContent = title;
  $('mapView').innerHTML = mapView(pts);
  $('mapLegend').innerHTML = legend;
}

const sw = (c, label, stroke = c) => `<span class="sw2"><i style="background:${c};border-color:${stroke}"></i>${label}</span>`;

function renderForecast(ts, fc, peak) {
  const months = D.forecast.months;
  const total = fc.reduce((a, b) => a + b, 0);
  if (peak < 0) {
    $('fcText').textContent = '이 면적은 앞으로 1년 만기 정보가 부족해요';
    $('fcChart').innerHTML = '';
    $('fcHeat').innerHTML = '';
    return;
  }
  const avg = total / fc.length;
  $('fcText').innerHTML = `<span class="muted small">${range(months)} · 고른 단지 합계</span><br><b>${ymLabel(months[peak])}</b>에 가장 많이 나올 것 같아요. `
    + `약 <b>${fmt1(fc[peak])}건</b>으로, 월평균 ${fmt1(avg)}건의 ${(fc[peak] / avg).toFixed(1)}배예요.`;
  $('fcChart').innerHTML = `<div class="pick">${bars(fc, null, axis(months), avg, month)}</div>`;
  // 막대 누르면 그달로
  const svg = $('fcChart').querySelector('svg');
  svg.onclick = (e) => {
    const r = svg.getBoundingClientRect();
    month = Math.min(fc.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * fc.length)));
    render();
    $('mapView').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const rows = ts.map((ci) => ({ ci, label: shortName(nameOf(ci)), values: D.forecast.complex[ci]?.[band] || Array(months.length).fill(0) }))
    .sort((a, b) => b.values.reduce((x, y) => x + y, 0) - a.values.reduce((x, y) => x + y, 0));
  $('fcHeat').innerHTML = heat(rows, months);
}

function renderTrend(ts, S, all) {
  const qs = all.quarters.filter((q) => q.n >= 3);
  $('trText').innerHTML = all.median == null ? '최근 6개월 새 계약이 없어요'
    : `${bandLabel()} 새 계약을 전세로 치면 중간값 <b>${eok(all.median)}</b>`
      + (all.change == null ? '' : `, 1년 전보다 <b>${pct(all.change)}</b>`)
      + (all.rentShare != null ? `<br><span class="muted small">새 계약 중 월세 낀 계약 ${Math.round(all.rentShare * 100)}%</span>` : '');
  $('trChart').innerHTML = trendChart(qs, eok);
  $('rate').textContent = D.rate;
  const rows = ts.map((ci) => ({ ci, s: S[ci] })).sort((a, b) => (b.s.change ?? -9) - (a.s.change ?? -9));
  $('trList').innerHTML = rows.map(({ ci, s }) => {
    const q = s.quarters.filter((x) => x.n >= 2).slice(-8).map((x) => x.median);
    const chip = s.change == null ? '<span class="chip">—</span>'
      : `<span class="chip ${s.change >= 0.03 ? 'up' : s.change <= -0.03 ? 'down' : ''}">${s.change > 0 ? '▲' : s.change < 0 ? '▼' : ''} ${pct(s.change)}</span>`;
    return `<li data-ci="${ci}"><span class="nm">${shortName(nameOf(ci))}</span>${spark(q)}`
      + `<span class="mv">${s.median == null ? '<small class="muted">계약 없음</small>' : eok(s.median)}</span>${chip}</li>`;
  }).join('');
}

function renderCost(ts, S) {
  const home = baselineNow(cfg);
  const rows = ts.map((ci) => {
    const s = S[ci];
    return { ci, label: shortName(nameOf(ci)), lo: s.cost.lo, mid: s.cost.mid, hi: s.cost.hi,
      note: s.overBudget ? '보증금 초과' : s.count ? '' : '최근 계약 없음' };
  }).sort((a, b) => (a.mid ?? 1e9) - (b.mid ?? 1e9));
  const cheaper = rows.filter((r) => r.mid != null && r.mid < home).length;
  $('costText').innerHTML = `지금 집은 매달 약 <b>${Math.round(home)}만 원</b>. ${bandLabel()} 기준으로 <b>${cheaper}곳</b>이 더 싸요.`;
  $('costChart').innerHTML = costChart(rows, home);
}
// ── 단지 자세히 ──

function dealRow(d) {
  const sv = savings(d, {}, cfg);
  const tags = (d.isNew ? '<span class="tag new">새로</span>' : '')
    + (d.kind === 'new' && cfg.companyLimit > 0 && cheapEvenWithoutLoan(d, {}, cfg) ? '<span class="tag real">이사 효과 빼고도 싼 집</span>' : '')
    + (d.kind === 'renew' && d.rr ? '<span class="tag">갱신청구권</span>' : '');
  const svTxt = d.kind === 'renew' ? '<span class="renew">갱신 계약</span>'
    : d.kind === 'unknown' ? '<span class="renew">신규·갱신 모름</span>'
      : sv == null ? '<span class="renew">보증금 초과</span>'
        : `<span class="sv ${sv >= 0 ? 'plus' : 'minus'}">매달 ${won(sv)}</span>`;
  const rent = d.rent ? `월 ${d.rent}` : '전세';
  return `<li><div class="l1"><span>${d.ym.slice(2, 4)}년 ${Number(d.ym.slice(5))}월 ${d.day}일 · ${d.floor}층 · ${d.area}㎡</span>${svTxt}</div>`
    + `<div>${tags}보증금 ${money(d.deposit)} / ${rent}</div></li>`;
}

function openList(title, sub, deals, body = '', naver = null) {
  $('sheetTitle').textContent = title;
  $('sheetSub').textContent = sub;
  $('sheetNaver').hidden = !naver;
  if (naver) $('sheetNaver').href = naver;
  $('sheetBody').innerHTML = body;
  const sorted = [...deals].sort((a, b) => (b.ym + String(b.day).padStart(2, '0')).localeCompare(a.ym + String(a.day).padStart(2, '0')));
  $('sheetList').innerHTML = sorted.map(dealRow).join('') || '<li class="muted">계약이 없어요</li>';
  $('sheet').hidden = false;
  $('sheet').scrollTop = 0;
}

function openComplex(ci) {
  const s = stats(D.byCi[ci] || [], band, D.meta.updated, cfg, D.rate);
  let h = '';
  h += s.count
    ? `<p>최근 6개월 새 계약 <b>${s.count}건</b>, 전세로 치면 중간값 <b>${eok(s.median)}</b>`
      + (s.count >= 4 ? ` (가운데 절반 ${eok(s.p25)}~${eok(s.p75)})` : '')
      + (s.change != null ? `, 1년 전보다 <b>${pct(s.change)}</b>` : '')
      + (s.saving != null ? `. 지금 집보다 매달 <b>${won(s.saving)}</b>` : '') + '.</p>'
    : '<p class="muted">이 면적은 최근 6개월 새 계약이 없어요.</p>';

  h += '<h3 class="sub">시세 흐름 (전세 환산)</h3>'
    + scatter(s.points, s.quarters, eok)
    + '<p class="muted small">점 하나가 새 계약 하나, 검은 선은 분기 중간값이에요.</p>';

  const fc = D.forecast.complex[ci]?.[band];
  h += `<h3 class="sub">이 단지에서 매물이 나올 달</h3>`;
  if (fc && fc.some((v) => v > 0)) {
    const total = fc.reduce((a, b) => a + b, 0);
    const peak = fc.indexOf(Math.max(...fc));
    h += `<p class="small">앞으로 12개월 약 ${fmt1(total)}건, 가장 많은 달은 <b>${ymLabel(D.forecast.months[peak])}</b>(${fmt1(fc[peak])}건)이에요.</p>`
      + bars(fc, null, axis(D.forecast.months), total / fc.length);
  } else {
    h += '<p class="muted small">앞으로 12개월 안에 만기가 돌아오는 계약 정보가 없어요.</p>';
  }

  if (s.floors.some((f) => f.n)) {
    h += '<h3 class="sub">층별 (최근 2년 새 계약)</h3><table class="floors">'
      + s.floors.map((f) => `<tr><td>${f.label}</td><td>${f.n ? eok(f.median) : '—'}</td><td class="muted">${f.n}건</td></tr>`).join('')
      + '</table>';
  }

  h += '<h3 class="sub">갱신 계약 (최근 1년)</h3>'
    + (s.renewCount
      ? `<p class="small">${s.renewCount}건 중 계약갱신청구권을 쓴 계약 ${Math.round(s.rrShare * 100)}%. 청구권은 한 번만 쓸 수 있어서, 쓴 집은 다음 만기에 이사 나올 가능성이 커요.</p>`
      : '<p class="muted small">갱신 계약이 없어요.</p>');

  const x = nameOf(ci);
  openList(shortName(x), `${D.focus.complexes[ci][1]} · ${bandLabel()}`, s.recentAll, h, naverUrl(x));
}

// ── 설정 ──

function openSettings() {
  const cur = cfg || {};
  $('cfgFields').innerHTML = FIELDS.map(([title, items]) => `<h3>${title}</h3>` + items.map(([k, label, hint, def]) =>
    `<label><span>${label}<small>${hint}</small></span><input name="${k}" type="number" step="any" inputmode="decimal" value="${cur[k] ?? def}" required></label>`).join('')).join('');
  $('copied').hidden = true;
  $('cfgError').textContent = '';
  $('settings').showModal();
}

function readForm() {
  const f = new FormData($('cfgForm'));
  const o = { ...PLACE, ...(cfg || {}) };
  for (const [, items] of FIELDS) for (const [k] of items) o[k] = f.get(k) === '' ? NaN : Number(f.get(k));
  if (!CFG_KEYS.every((k) => Number.isFinite(o[k]))) { $('cfgError').textContent = '빈 칸을 채워 주세요'; return null; }
  $('cfgError').textContent = '';
  return o;
}

async function start() {
  $('openSettings').onclick = openSettings;
  $('openSettings2').onclick = openSettings;
  document.querySelectorAll('#tiles .tile').forEach((b) => {
    b.onclick = () => { mode = b.dataset.mode; render(); };
  });
  // 지도·표·목록에서 단지를 누르면 자세히
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-ci]');
    if (g && g.dataset.ci && !e.target.closest('#sheet')) openComplex(g.dataset.ci);
  });
  $('sheet').onclick = (e) => { if (e.target === $('sheet') || e.target.dataset.close != null) $('sheet').hidden = true; };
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
    cfg = o;
    show();
  };

  D = await loadData();
  cfg = loadCfg();
  if (cfg && cfg.area) band = (BANDS.find(([b]) => b === bandFor(cfg.area)) || BANDS[0])[0];
  if (!cfg) {
    $('nocfg').hidden = false;
    openSettings();
    return;
  }
  show();
}

const bandFor = (a) => (a <= 65 ? '59' : a < 80 ? '74' : a <= 90 ? '84' : '90+');

function show() {
  $('nocfg').hidden = true;
  $('main').hidden = false;
  render();
}

start();
