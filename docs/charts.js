// 막대·선·점 그래프 (SVG 문자열). 두 화면이 같이 쓴다.
export const qLabel = (q) => `${q.slice(2, 4)}년 ${q[5]}분기`;

export const fmt1 = (v) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10);

export function bars(values, extra, labels, avg) {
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
