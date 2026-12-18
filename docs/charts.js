// 막대·선·점 그래프 (SVG 문자열). 두 화면이 같이 쓴다.
export const qLabel = (q) => `${q.slice(2, 4)}년 ${q[5]}분기`;

export const fmt1 = (v) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10);

export function bars(values, extra, labels, avg, peak = -1) {
  const W = 320, H = 90, TOP = 12, n = values.length, bw = W / n;
  const tot = values.map((v, i) => v + (extra?.[i] ?? 0));
  const max = Math.max(...tot, avg ?? 0, 0.0001);
  const y = (v) => TOP + H - (v / max) * H;
  const twoLine = labels.some((l) => typeof l === 'object');
  let s = `<svg viewBox="0 0 ${W} ${TOP + H + (twoLine ? 28 : 16)}" width="100%">`;
  values.forEach((v, i) => {
    const h1 = (v / max) * H, h2 = ((extra?.[i] ?? 0) / max) * H;
    s += `<rect x="${i * bw + 3}" y="${TOP + H - h1}" width="${bw - 6}" height="${h1}" rx="2" fill="${peak < 0 ? '#3fa36b' : i === peak ? '#1b7f4b' : '#a9d6bb'}"/>`;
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

export const mLabel = (m) => `${Number(m.slice(5))}월`;
export const ymLabel = (m) => `${m.slice(2, 4)}년 ${Number(m.slice(5))}월`;
// 막대 축: 첫 달과 1월에만 연도를 붙인다 → "1월 / 27년"
export const axis = (months) => months.map((m, i) => ({ m: mLabel(m), y: i === 0 || m.endsWith('-01') ? `${m.slice(2, 4)}년` : '' }));
export const range = (months) => `${ymLabel(months[0])} ~ ${ymLabel(months.at(-1))}`;

export function line(rows, key, fmt) {
  const W = 320, H = 90;
  if (rows.length < 2) return '<p class="muted small">자료가 부족해요</p>';
  const vs = rows.map((r) => r[key]);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const pts = rows.map((r, i) => `${(i / (rows.length - 1)) * W},${H - ((r[key] - lo) / span) * (H - 10) - 5}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H + 16}" width="100%"><polyline points="${pts}" fill="none" stroke="#1b7f4b" stroke-width="2"/>`
    + `<text x="0" y="${H + 12}">${qLabel(rows[0].q)}</text><text x="${W}" y="${H + 12}" text-anchor="end">${qLabel(rows.at(-1).q)}</text>`
    + `<text x="${W}" y="10" text-anchor="end">${fmt(hi)}</text><text x="${W}" y="${H}" text-anchor="end">${fmt(lo)}</text></svg>`;
}

// 단지별 가격대: rows [{label, lo, mid, hi, cls}] (만원). home: 지금 집(전세 환산) 세로 점선
export function rangeBars(rows, home, fmt) {
  const W = 320, LW = 96, RH = 22, TOP = 14;
  const vals = rows.flatMap((r) => [r.lo, r.hi]).concat(home ?? []).filter((v) => v != null);
  if (!vals.length) return '<p class="muted small">자료가 부족해요</p>';
  const min = Math.min(...vals) * 0.97, max = Math.max(...vals) * 1.03, span = max - min || 1;
  const x = (v) => LW + ((v - min) / span) * (W - LW - 6);
  const H = TOP + rows.length * RH + 4;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="range">`;
  rows.forEach((r, i) => {
    const y = TOP + i * RH + RH / 2;
    s += `<text x="0" y="${y + 4}" class="lbl">${r.label}</text>`;
    if (r.mid == null) { s += `<text x="${LW}" y="${y + 4}" class="none">최근 계약 없음</text>`; return; }
    s += `<line x1="${x(r.lo)}" x2="${x(r.hi)}" y1="${y}" y2="${y}" stroke="#9fd0b3" stroke-width="8" stroke-linecap="round"/>`;
    s += `<circle cx="${x(r.mid)}" cy="${y}" r="4.5" class="${r.cls || ''}" fill="#1b7f4b"/>`;
  });
  if (home != null) {
    s += `<line x1="${x(home)}" x2="${x(home)}" y1="${TOP - 4}" y2="${H}" stroke="#e8893a" stroke-dasharray="3 3"/>`
      + `<text x="${x(home)}" y="10" text-anchor="middle" class="home">지금 집 ${fmt(home)}</text>`;
  }
  return s + '</svg>';
}

// 시세 점그래프: points [{ym, v}], quarters [{q, median}] → 2021년부터 새 계약 하나하나 + 분기 중간값 선
export function scatter(points, quarters, fmt) {
  if (!points.length) return '<p class="muted small">이 면적 새 계약이 없어요</p>';
  const W = 320, H = 120, TOP = 8, LB = 16;
  const t = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5)) - 1;
  const tq = (q) => Number(q.slice(0, 4)) * 12 + (Number(q[5]) - 1) * 3 + 1;
  const xs = points.map((p) => t(p.ym));
  const t0 = Math.min(...xs), t1 = Math.max(...xs, t0 + 1);
  const vs = points.map((p) => p.v);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const X = (v) => ((v - t0) / (t1 - t0)) * (W - 8) + 4;
  const Y = (v) => TOP + H - ((v - lo) / span) * H;
  let s = `<svg viewBox="0 0 ${W} ${TOP + H + LB}" width="100%">`;
  for (let y = Math.ceil(t0 / 12); y * 12 <= t1; y++) {
    s += `<line x1="${X(y * 12)}" x2="${X(y * 12)}" y1="${TOP}" y2="${TOP + H}" stroke="#e3e6e3"/>`
      + `<text x="${X(y * 12) + 2}" y="${TOP + H + 12}">${String(y).slice(2)}년</text>`;
  }
  points.forEach((p) => { s += `<circle cx="${X(t(p.ym))}" cy="${Y(p.v)}" r="2.2" fill="#3fa36b" fill-opacity="0.45"/>`; });
  const qs = quarters.filter((q) => q.n >= 2);
  if (qs.length > 1) {
    s += `<polyline points="${qs.map((q) => `${X(tq(q.q))},${Y(q.median)}`).join(' ')}" fill="none" stroke="#1d2320" stroke-width="1.8"/>`;
  }
  s += `<text x="${W}" y="${TOP + 8}" text-anchor="end" class="val">${fmt(hi)}</text>`
    + `<text x="${W}" y="${TOP + H - 2}" text-anchor="end" class="val">${fmt(lo)}</text>`;
  return s + '</svg>';
}

// 작은 추세선 (분기 중간값)
export function spark(values, w = 70, h = 22) {
  const v = values.filter((x) => x != null);
  if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * (w - 4) + 2},${h - 2 - ((x - lo) / span) * (h - 4)}`).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="spark"><polyline points="${pts}" fill="none" stroke="#1b7f4b" stroke-width="1.6"/></svg>`;
}

// 단지 × 달 표: rows [{label, values[12]}], months ['YYYY-MM'] → 진할수록 많이 나옴
export function heat(rows, months) {
  const W = 320, LW = 92, RH = 20, TOP = 26, cw = (W - LW) / months.length;
  const max = Math.max(0.5, ...rows.flatMap((r) => r.values));
  let s = `<svg viewBox="0 0 ${W} ${TOP + rows.length * RH + 2}" width="100%" class="heat">`;
  months.forEach((m, i) => {
    const x = LW + i * cw + cw / 2;
    s += `<text x="${x}" y="11" text-anchor="middle">${Number(m.slice(5))}</text>`;
    if (i === 0 || m.endsWith('-01')) s += `<text x="${LW + i * cw + 1}" y="23" class="yr">${m.slice(2, 4)}년</text>`;
  });
  rows.forEach((r, j) => {
    const y = TOP + j * RH;
    s += `<g data-ci="${r.ci ?? ''}" class="hit"><rect x="0" y="${y}" width="${W}" height="${RH}" fill="transparent"/><text x="0" y="${y + 14}" class="lbl">${r.label}</text>`;
    r.values.forEach((v, i) => {
      const a = v > 0 ? 0.12 + 0.88 * (v / max) : 0;
      s += `<rect x="${LW + i * cw + 1}" y="${y + 1}" width="${cw - 2}" height="${RH - 2}" rx="3" fill="${v > 0 ? `rgba(27,127,75,${a.toFixed(2)})` : '#f1f3f1'}"/>`;
      if (v >= 0.5) s += `<text x="${LW + i * cw + cw / 2}" y="${y + 14}" text-anchor="middle" class="${a > 0.55 ? 'on' : ''}">${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10}</text>`;
    });
    s += '</g>';
  });
  return s + '</svg>';
}

// 총주거비 비교: rows [{ci, label, lo, mid, hi}] (만원/월). home: 지금 집 월 주거비. 왼쪽일수록 싸다.
export function costChart(rows, home) {
  const W = 320, LW = 92, RH = 30, TOP = 30;
  const vals = rows.flatMap((r) => [r.lo, r.hi]).concat(home).filter((v) => v != null);
  const min = Math.min(...vals) - 10, max = Math.max(...vals) + 10, span = max - min || 1;
  const x = (v) => LW + ((v - min) / span) * (W - LW - 8);
  const H = TOP + rows.length * RH + 6;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="cost">`;
  s += `<rect x="${LW}" y="${TOP - 6}" width="${x(home) - LW}" height="${H - TOP + 6}" fill="#eef7f1"/>`;
  s += `<text x="${LW + 2}" y="${TOP - 10}" class="cheap">◀ 지금보다 싸요</text>`;
  s += `<text x="${W - 2}" y="${TOP - 10}" text-anchor="end" class="dear">더 들어요 ▶</text>`;
  rows.forEach((r, i) => {
    const y = TOP + i * RH + RH / 2;
    s += `<g data-ci="${r.ci}" class="hit"><rect x="0" y="${y - RH / 2}" width="${W}" height="${RH}" fill="transparent"/>`;
    s += `<text x="0" y="${y + 4}" class="lbl">${r.label}</text>`;
    if (r.mid == null) {
      s += `<text x="${LW + 4}" y="${y + 4}" class="none">${r.note || '최근 계약 없음'}</text></g>`;
      return;
    }
    const good = r.mid <= home;
    if (r.hi > r.lo) s += `<line x1="${x(r.lo)}" x2="${x(r.hi)}" y1="${y}" y2="${y}" stroke="${good ? '#9fd0b3' : '#f3c6a3'}" stroke-width="8" stroke-linecap="round"/>`;
    s += `<circle cx="${x(r.mid)}" cy="${y}" r="6" fill="${good ? '#1b7f4b' : '#d0701f'}" stroke="#fff" stroke-width="2"/>`;
    const lx = x(r.mid), right = lx < W - 60;
    s += `<text x="${right ? lx + 10 : lx - 10}" y="${y - 7}" text-anchor="${right ? 'start' : 'end'}" class="v">${Math.round(r.mid)}만</text></g>`;
  });
  s += `<line x1="${x(home)}" x2="${x(home)}" y1="${TOP - 6}" y2="${H}" stroke="#1d2320" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  s += `<text x="${x(home)}" y="${H - 1}" text-anchor="middle" class="home">지금 집 ${Math.round(home)}만</text>`;
  return s + '</svg>';
}

// 시세 추세: rows [{q, median}] → 면적 채운 선, 연도 눈금, 처음·끝 값 표시
export function trendChart(rows, fmt) {
  if (rows.length < 2) return '<p class="muted small">자료가 부족해요</p>';
  const W = 320, H = 130, TOP = 18, B = 16, L = 4, R = 44;
  const tq = (q) => Number(q.slice(0, 4)) * 4 + Number(q[5]) - 1;
  const t0 = tq(rows[0].q), t1 = tq(rows.at(-1).q);
  const vs = rows.map((r) => r.median);
  const lo = Math.min(...vs) * 0.95, hi = Math.max(...vs) * 1.03;
  const X = (q) => L + ((tq(q) - t0) / (t1 - t0 || 1)) * (W - L - R);
  const Y = (v) => TOP + (1 - (v - lo) / (hi - lo || 1)) * (H - TOP);
  const pts = rows.map((r) => `${X(r.q)},${Y(r.median)}`);
  let s = `<svg viewBox="0 0 ${W} ${H + B}" width="100%" class="trend">`;
  for (let y = Math.ceil(t0 / 4); y * 4 <= t1; y++) {
    const xx = L + ((y * 4 - t0) / (t1 - t0)) * (W - L - R);
    s += `<line x1="${xx}" x2="${xx}" y1="${TOP}" y2="${H}" stroke="#e3e6e3"/><text x="${xx + 2}" y="${H + 12}">${String(y).slice(2)}년</text>`;
  }
  s += `<polygon points="${X(rows[0].q)},${H} ${pts.join(' ')} ${X(rows.at(-1).q)},${H}" fill="#1b7f4b" fill-opacity="0.12"/>`;
  s += `<polyline points="${pts.join(' ')}" fill="none" stroke="#1b7f4b" stroke-width="2" stroke-linejoin="round"/>`;
  const last = rows.at(-1), mx = rows.reduce((a, b) => (b.median < a.median ? b : a));
  s += `<circle cx="${X(last.q)}" cy="${Y(last.median)}" r="4" fill="#1b7f4b"/>`
    + `<text x="${X(last.q) + 6}" y="${Y(last.median) + 4}" class="v">${fmt(last.median)}</text>`
    + `<text x="${X(mx.q) + 7}" y="${Y(mx.median) + 3}" class="lowv">최저 ${fmt(mx.median)}</text>`;
  return s + '</svg>';
}
// 단순화한 지도: 단지를 실제 위치(위경도)대로 놓는다.
// pts [{ci, label, lat, lng, r, fill, stroke, text, textOn, group}] → 같은 group은 옅은 영역으로 묶는다
export function mapView(pts, { W = 340, pad = 40 } = {}) {
  const k = Math.cos((pts[0].lat * Math.PI) / 180);
  const xs = pts.map((p) => p.lng * k), ys = pts.map((p) => p.lat);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sc = (W - pad * 2) / (x1 - x0 || 1e-6);
  const H = Math.round((y1 - y0) * sc + pad * 2);
  const P = (p) => [pad + (p.lng * k - x0) * sc, pad + (y1 - p.lat) * sc];
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" class="mapv">`;
  s += `<rect width="${W}" height="${H}" rx="12" fill="#f4f6f3"/>`;
  // 묶음 영역 (볼록 껍질 + 굵은 둥근 테두리로 여유)
  const groups = {};
  pts.forEach((p) => { if (p.group) (groups[p.group] ||= []).push(P(p)); });
  for (const [name, g] of Object.entries(groups)) {
    const h = hull(g);
    const cx = g.reduce((a, q) => a + q[0], 0) / g.length, top = Math.min(...g.map((q) => q[1]));
    s += `<polygon points="${h.map((q) => q.join(',')).join(' ')}" fill="#e2efe6" stroke="#e2efe6" stroke-width="52" stroke-linejoin="round"/>`
      + `<text x="${cx}" y="${top - 30}" text-anchor="middle" class="grp">${name}</text>`.replace(`y="${top - 30}"`, `y="${Math.max(13, top - 24)}"`);
  }
  // 축척 200m, 북쪽
  const m200 = (200 / 111320) * sc;
  s += `<g class="scale"><line x1="${W - 14 - m200}" x2="${W - 14}" y1="${H - 12}" y2="${H - 12}" stroke="#6b736e" stroke-width="2"/>`
    + `<text x="${W - 14 - m200 / 2}" y="${H - 16}" text-anchor="middle">200m</text></g>`
    + `<text x="14" y="20" class="north">▲ 북</text>`;
  pts.forEach((p) => {
    const [x, y] = P(p);
    s += `<g data-ci="${p.ci}" class="hit"><circle cx="${x}" cy="${y}" r="${Math.max(p.r, 18)}" fill="transparent"/>`
      + `<circle cx="${x}" cy="${y}" r="${p.r}" fill="${p.fill}" stroke="${p.stroke || '#fff'}" stroke-width="2"/>`
      + (p.text ? `<text x="${x}" y="${y + 4}" text-anchor="middle" class="bv${p.textOn ? ' on' : ''}">${p.text}</text>` : '')
      + '</g>';
  });
  // 이름은 원들 위에 흰 테두리로 얹어 가려지지 않게
  pts.forEach((p) => {
    const [x, y] = P(p);
    s += `<text x="${x}" y="${y + p.r + 11}" text-anchor="middle" class="bl" data-ci="${p.ci}">${p.label}</text>`;
  });
  return s + '</svg>';
}

function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo.at(-2), lo.at(-1), q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cross(up.at(-2), up.at(-1), q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
