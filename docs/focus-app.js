// 정해 둔 단지만 보는 화면. 폰 브라우저가 예전 파일을 쓰지 않도록 ?v= 를 하위 파일에도 붙인다.
const V = new URL(import.meta.url).search;
const {
  CFG_KEYS, FIELDS, cheapEvenWithoutLoan, makeSetupLink, money, naverUrl, parseSetupHash, savings, shade, validCfg, won,
} = await import(`./cost.js${V}`);
const { axis, bars, fmt1, line, rangeBars, range, scatter, ymLabel } = await import(`./charts.js${V}`);
const { homeEquiv, shortName, stats, sumForecast, toDeals } = await import(`./focus.js${V}`);

const $ = (id) => document.getElementById(id);
const STORE = 'wrm.cfg';
const BANDS = [['59', '59㎡(25평)'], ['74', '74㎡(30평)'], ['84', '84㎡(34평)'], ['90+', '90㎡↑']];
// 지역 지도 화면과 설정을 같이 쓰므로, 위치가 없으면 우면동으로 채운다
const PLACE = { lat: 37.4650, lng: 127.0228, radius: 3, place: '우면동' };

let cfg = null;
let D = null; // {focus, deals, byCi, forecast, meta, rate}
let band = '59';

const eok = (v) => money(Math.round(v / 100) * 100);
const pct = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(1)}%`;
const bandLabel = () => BANDS.find(([b]) => b === band)[1];
const nameOf = (ci) => D.focus.complexes[ci][0];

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
  const [focus, forecast, meta] = await Promise.all(['focus', 'forecast', 'meta'].map(get));
  const deals = toDeals(focus.deals);
  const byCi = {};
  for (const d of deals) (byCi[d.cid] ||= []).push(d);
  return { focus, deals, byCi, forecast, meta, rate: focus.rate };
}

// 고른 단지(ci 문자열). 설정엔 이름으로 저장 → 주간 갱신으로 번호가 바뀌어도 유지
function targets() {
  const names = cfg.targets || D.focus.default.map(nameOf);
  return Object.keys(D.focus.complexes).filter((ci) => names.includes(nameOf(ci)));
}

function render() {
  const today = D.meta.updated;
  const ts = targets();
  const rows = ts.map((ci) => ({ ci, s: stats(D.byCi[ci] || [], band, today, cfg, D.rate) }));
  // 아끼는 순 → 보증금 초과 → 최근 계약 없음
  const key = (s) => s.saving ?? (s.count ? -1e6 - s.median / 1e6 : -1e9);
  rows.sort((a, b) => key(b.s) - key(a.s));

  const best = rows.find((r) => r.s.saving != null && r.s.saving > 0);
  $('headline').innerHTML = best
    ? `지금 집보다 매달 <b>최대 ${Math.round(best.s.saving)}만 원</b> 아낄 수 있어요. 가장 좋은 곳: ${shortName(nameOf(best.ci))}`
    : `${bandLabel()}은 지금 집보다 싼 곳이 아직 없어요`;
  $('updated').textContent = `고른 단지 ${ts.length}곳 · 매주 월요일 갱신 · 마지막 ${today}`;

  const fresh = ts.flatMap((ci) => (D.byCi[ci] || []).filter((d) => d.isNew && d.band === band));
  $('newLine').hidden = fresh.length === 0;
  $('newLine').textContent = `이번 주 새로 올라온 계약 ${fresh.length}건 ▸`;
  $('newLine').onclick = () => openList('이번 주 새로 올라온 계약', bandLabel(), fresh);

  renderBands();
  renderList(rows);
  $('rangeChart').innerHTML = rangeBars(rows.map(({ ci, s }) => ({
    label: shortName(nameOf(ci)), lo: s.p25, mid: s.median, hi: s.p75,
  })), homeEquiv(cfg, D.rate), eok);
  renderForecast(ts);
  renderTrend(ts);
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

const next3 = (ci) => (D.forecast.complex[ci]?.[band] || []).slice(0, 3).reduce((a, b) => a + b, 0);

function renderList(rows) {
  $('list').innerHTML = '';
  for (const { ci, s } of rows) {
    const li = document.createElement('li');
    const info = s.count
      ? `전세로 치면 ${eok(s.median)}${s.change != null ? ` · 1년 전보다 ${pct(s.change)}` : ''} · 6개월 ${s.count}건`
      : '이 면적 최근 6개월 새 계약 없음';
    const n3 = next3(ci);
    const sv = s.overBudget ? '<span class="badge none">보증금 초과</span>'
      : s.saving == null ? '<span class="badge none">—</span>'
        : `<span class="badge ${shade(s.saving)}">매달 ${won(s.saving)}</span>`;
    li.innerHTML = `<span class="nm">${shortName(nameOf(ci))}<small>${info}</small>`
      + `<small>다음 3달 만기 예상 ${n3 ? `${fmt1(n3)}건` : '없음'}</small></span>${sv}`;
    li.onclick = () => openComplex(ci);
    $('list').appendChild(li);
  }
}

function renderForecast(ts) {
  const fc = sumForecast(D.forecast, ts, band);
  const months = D.forecast.months;
  const total = fc.reduce((a, b) => a + b, 0);
  if (!total) {
    $('fcText').textContent = '고른 단지의 이 면적은 앞으로 1년 만기 정보가 부족해요';
    $('fcChart').innerHTML = '';
    return;
  }
  const avg = total / fc.length;
  const peak = fc.indexOf(Math.max(...fc));
  $('fcText').innerHTML = `<span class="muted small">${range(months)}</span><br><b>${ymLabel(months[peak])}</b>에 가장 많이 나올 것 같아요. `
    + `약 <b>${fmt1(fc[peak])}건</b>으로, 1년 월평균 ${fmt1(avg)}건의 ${(fc[peak] / avg).toFixed(1)}배예요.`;
  $('fcChart').innerHTML = bars(fc, null, axis(months), avg)
    + '<p class="muted small">막대 위 숫자: 그달 예상 건수 · 점선: 1년 월평균</p>';
}

function renderTrend(ts) {
  const s = stats(ts.flatMap((ci) => D.byCi[ci] || []), band, D.meta.updated, null, D.rate);
  const qs = s.quarters.filter((q) => q.n >= 3);
  $('trText').textContent = s.median == null ? '최근 6개월 새 계약이 없어요'
    : `${bandLabel()} 새 계약을 전세로 치면 중간값 약 ${eok(s.median)}`
      + (s.change == null ? '' : `, 1년 전보다 ${Math.abs(s.change) < 0.005 ? '거의 그대로예요' : `${pct(s.change)}`}`)
      + (s.rentShare != null ? ` · 월세 낀 계약 ${Math.round(s.rentShare * 100)}%` : '');
  $('trChart').innerHTML = line(qs, 'median', eok)
    + '<p class="muted small">분기마다 새 계약 중간값을 이었어요 (3건 미만 분기는 뺐어요).</p>';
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
  const chosen = new Set(cur.targets || D.focus.default.map(nameOf));
  const names = [...new Set(Object.keys(D.focus.complexes).map(nameOf))].sort();
  $('targets').innerHTML = names.map((n) =>
    `<label class="chk"><input type="checkbox" name="t" value="${n}" ${chosen.has(n) ? 'checked' : ''}>${shortName(n)}</label>`).join('');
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
  o.targets = f.getAll('t');
  if (!o.targets.length) { $('cfgError').textContent = '단지를 하나 이상 골라 주세요'; return null; }
  if (!CFG_KEYS.every((k) => Number.isFinite(o[k]))) { $('cfgError').textContent = '빈 칸을 채워 주세요'; return null; }
  $('cfgError').textContent = '';
  return o;
}

async function start() {
  $('openSettings').onclick = openSettings;
  $('openSettings2').onclick = openSettings;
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
