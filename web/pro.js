/* Pro faces: fixed, detailed layouts. All artwork is drawn here, and every number
   shown is a real one from the watch. Nothing painted on looks like live data. */
const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
function rr(c, x, y, w, h, r, f, s, lw = 2) { c.beginPath(); c.roundRect(x, y, w, h, r); if (f) { c.fillStyle = f; c.fill(); } if (s) { c.strokeStyle = s; c.lineWidth = lw; c.stroke(); } }
const grad = (c, x, y, x2, y2, ...s) => { const g = c.createLinearGradient(x, y, x2, y2); s.forEach((k, i) => g.addColorStop(i / (s.length - 1), k)); return g; };
const pack = (w, h, fn, n = 10) => ({ w, h, imgs: [...Array(n)].map((_, i) => { const k = cv(w, h); fn(k.getContext('2d'), i); return k; }) });
/* LCD digits with the unlit segments faintly visible */
function lcd(w, h, t, on, ghost = .09, glow = 0, pad = 3) {
  return pack(w, h, (c, n) => {
    const L = pad, R = w - pad, T = pad, B = h - pad, M = h / 2, g = 1.2, q = t / 2;
    const hz = y => [[L + q + g, y], [L + t + g, y - q], [R - t - g, y - q], [R - q - g, y], [R - t - g, y + q], [L + t + g, y + q]];
    const vt = (x, a, b) => [[x, a + q + g], [x + q, a + t + g], [x + q, b - t - g], [x, b - q - g], [x - q, b - t - g], [x - q, a + t + g]];
    const s = { a: hz(T + q), g: hz(M), d: hz(B - q), f: vt(L + q, T, M + q), b: vt(R - q, T, M + q), e: vt(L + q, M - q, B), c: vt(R - q, M - q, B) };
    for (const k in s) { const lit = SEG[n].includes(k); if (!lit && !ghost) continue; c.globalAlpha = lit ? 1 : ghost; c.shadowColor = on; c.shadowBlur = lit ? glow : 0; poly(c, s[k], on); }
  });
}
/* 5x7 lamp digits */
const LAMP = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71122', '75757', '75717'];
const lamp = (p, on, off) => pack(p * 4, p * 5, (c, n) => { for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) { const lit = +LAMP[n][y] >> (2 - x) & 1; c.fillStyle = lit ? on : off; c.beginPath(); c.arc(x * p + p / 2, y * p + p / 2, p * .4, 0, 7); c.fill(); } });
const tone = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0'); return '#' + f(n >> 16) + f(n >> 8 & 255) + f(n & 255); };
/* digits filled top to bottom with a gradient, optional glow */
function rich(font, stops, o = {}) {
  const g = glyphs(o.list || DIG, font, '#fff', o.align), m = o.glow || 0, w = g.w + m * 2, h = g.h + m * 2;
  return { w, h, up: g.up + m, imgs: g.imgs.map(s => { const f = cv(w, h), a = f.getContext('2d'); a.drawImage(s, m, m); a.globalCompositeOperation = 'source-in'; a.fillStyle = grad(a, 0, m, 0, h - m, ...stops); a.fillRect(0, 0, w, h); const k = cv(w, h), c = k.getContext('2d'); if (m) { c.shadowColor = o.halo || stops[0]; c.shadowBlur = m * 1.6; } c.drawImage(f, 0, 0); return k; }) };
}
const say = (c, t, x, y, font, col, sp = 1, al = 'left') => { c.font = font; c.letterSpacing = sp + 'px'; c.fillStyle = col; c.textAlign = al; c.fillText(t, x, y); c.textAlign = 'left'; c.letterSpacing = '0px'; };
const DINF = '"DIN Alternate", sans-serif', MONO = 'Menlo, monospace', AV = '"Avenir Next", sans-serif';
const dotsAt = (c, x, y1, y2, s, col, r = 1) => { c.fillStyle = col; [y1, y2].forEach(y => { c.beginPath(); c.roundRect(x, y, s, s, r); c.fill(); }); };
const PRO = {
  fieldlcd(c, d) {
    fill(c, '#23272a', '#0d0f10'); rr(c, 8, 8, 224, 268, 34, null, '#3d4447', 2);
    [[30, 24], [210, 24], [30, 260], [210, 260]].forEach(([x, y]) => { c.fillStyle = '#4c5458'; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); c.strokeStyle = '#1a1d1f'; c.lineWidth = 2; line(c, x - 3, y - 3, x + 3, y + 3); });
    say(c, d.text || 'FIELD', 121, 34, `700 17px ${DINF}`, d.accent, 4, 'center');
    const p = grad(c, 0, 50, 0, 236, '#c5cba9', '#a9b18c'), ink = '#1b2016';
    rr(c, 18, 48, 98, 62, 10, p); rr(c, 124, 48, 98, 62, 10, p); rr(c, 18, 118, 204, 108, 12, p);
    say(c, 'DAY', 28, 62, `700 10px ${DINF}`, ink, 1); say(c, 'DATE', 134, 62, `700 10px ${DINF}`, ink, 1); say(c, 'SEC', 178, 138, `700 10px ${DINF}`, ink, 1);
    rr(c, 26, 200, 142, 4, 2, ink); stepIcon(c, 56, 248, 15, d.accent); heartIcon(c, 142, 249, 14, d.accent); const v = glyphs(DIG, `700 19px ${DINF}`, '#dfe5e2');
    const t = lcd(32, 66, 7, ink), s = lcd(18, 34, 4, ink); dotsAt(c, 91, 149, 171, 6, ink);
    return [[9, t, 24, 128], [10, t, 101, 128], [11, s, 176, 160], [13, glyphs(DAYS, `700 34px ${DINF}`, ink), 33, 68], [8, lcd(28, 38, 5, ink), 146, 68], [14, v, 95, 248 - v.h / 2], [15, v, 172, 248 - v.h / 2]];
  },
  neon(c, d) {
    c.fillStyle = '#07021a'; c.fillRect(0, 0, W, H); c.lineWidth = 1; c.strokeStyle = '#2c1754'; for (let y = 0, r = 0; y < H + 20; y += 21, r++) for (let x = r % 2 * 12; x < W + 24; x += 24) { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(x + 13 * Math.sin(i * Math.PI / 3), y + 13 * Math.cos(i * Math.PI / 3)); c.closePath(); c.stroke(); }
    const box = (x, y, w, h, k) => { c.save(); c.shadowColor = k; c.shadowBlur = 9; rr(c, x, y, w, h, 16, '#07021a', k, 2.5); c.restore(); };
    box(20, 22, 132, 112, d.color); box(88, 150, 132, 112, d.accent);
    say(c, d.text || '', 20, 252, `600 14px ${AV}`, d.color, 2);
    const f = `700 78px ${DINF}`, a = rich(f, [tone(d.color, .7), d.color], { glow: 2 }), b = rich(f, [tone(d.accent, .7), d.accent], { glow: 2 }), sm = `700 22px ${DINF}`;
    return [[9, a, 86 - a.w, 78 - a.h / 2], [10, b, 154 - b.w, 206 - b.h / 2], [13, glyphs(DAYS, sm, d.color), 168, 52], [8, glyphs(DIG, `700 30px ${DINF}`, '#ffffff'), 172, 82], [11, glyphs(DIG, `700 34px ${DINF}`, d.accent), 30, 186], [24, cells(46, 20, d.color, d.color), 169, 116]];
  },
  carbon(c, d) {
    c.fillStyle = '#0c0d0e'; c.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) { c.fillStyle = (x + y) / 8 % 2 ? '#1b1d20' : '#121416'; c.fillRect(x, y, 7, 7); }
    poly(c, [[0, 0], [240, 0], [240, 44], [168, 44], [148, 64], [0, 64]], '#090a0b'); poly(c, [[0, 284], [240, 284], [240, 214], [94, 214], [74, 234], [0, 234]], '#090a0b');
    c.strokeStyle = d.accent; c.lineWidth = 3; c.beginPath(); [[0, 64], [148, 64], [168, 44], [240, 44]].forEach(p => c.lineTo(...p)); c.stroke(); c.beginPath(); [[0, 234], [74, 234], [94, 214], [240, 214]].forEach(p => c.lineTo(...p)); c.stroke();
    say(c, d.text || 'CARBON', 224, 72, `700 12px ${DINF}`, '#8a9196', 3, 'right'); say(c, 'SEC', 106, 236, `700 11px ${DINF}`, '#8a9196', 2);
    rr(c, 12, 84, 216, 112, 14, '#050606'); const t = lcd(46, 88, 10, d.color, .08, 0); dotsAt(c, 116, 118, 152, 9, d.accent, 2);
    const k = pack(56, 16, (q, n) => { for (let i = 0; i < 9; i++) poly(q, [[i * 6 + 3, 0], [i * 6 + 6, 0], [i * 6 + 3, 16], [i * 6, 16]], i < n ? d.accent : '#34383b'); });
    return [[9, t, 20, 96], [10, t, 129, 96], [11, k, 106, 246], [13, glyphs(DAYS, `700 30px ${DINF}`, '#fff', 'left'), 18, 20], [8, glyphs(DIG, `700 34px ${DINF}`, d.accent), 28, 244], [24, cells(48, 20, '#8a9196', d.accent), 176, 13]];
  },
  flip(c, d) {
    fill(c, '#3a2a20', '#140d09'); const card = (x, y, w, h, r) => { rr(c, x, y + 4, w, h, r, '#0008'); rr(c, x, y, w, h, r, grad(c, 0, y, 0, y + h, '#2f3236', '#24272a')); c.fillStyle = '#1b1d20'; c.beginPath(); c.roundRect(x, y + h / 2, w, h / 2, [0, 0, r, r]); c.fill(); };
    card(12, 74, 104, 118, 14); card(124, 74, 104, 118, 14); card(12, 210, 104, 46, 10); card(124, 210, 50, 46, 10); card(180, 210, 48, 46, 10);
    say(c, d.text || '', 16, 48, `600 16px ${AV}`, d.accent, 2);
    const cut = (g, k) => { g.imgs.forEach(i => { const q = i.getContext('2d'); q.globalCompositeOperation = 'source-atop'; q.fillStyle = '#0005'; q.fillRect(0, k, i.width, 2); }); return g; };
    const t = cut(rich(`700 78px ${DINF}`, ['#ffffff', d.color]), 28), m = glyphs(DIG, `700 28px ${DINF}`, d.accent), s = glyphs(DIG, `700 26px ${DINF}`, '#e9e4da'), w = glyphs(DAYS, `700 28px ${DINF}`, '#e9e4da');
    return [[9, t, 64 - t.w, 133 - t.h / 2], [10, t, 176 - t.w, 133 - t.h / 2], [13, w, 64 - w.w / 2, 233 - w.h / 2], [8, m, 149 - m.w, 233 - m.h / 2], [11, s, 204 - s.w, 233 - s.h / 2], [24, cells(48, 21, '#a89c8c', d.accent), 178, 32]];
  },
  lamps(c, d) {
    c.fillStyle = '#080705'; c.fillRect(0, 0, W, H); const off = '#211c14'; c.fillStyle = off; for (let y = 6; y < H; y += 12) for (let x = 6; x < W; x += 12) { c.beginPath(); c.arc(x, y, 4.8, 0, 7); c.fill(); }
    c.fillStyle = '#080705'; c.fillRect(0, 228, W, 56); c.fillRect(0, 0, W, 36); say(c, d.text || '', 121, 26, `700 16px ${MONO}`, d.accent, 3, 'center');
    const t = lamp(12, d.color, off), b = lamp(12, d.accent, off), f = `700 22px ${MONO}`;
    return [[9, t, 72, 48], [10, b, 72, 132], [13, glyphs(DAYS, f, d.color), 20, 240], [8, glyphs(DIG, f, d.color), 92, 240], [11, glyphs(DIG, f, d.accent), 186, 240]];
  },
  cockpit(c, d) {
    fill(c, '#101a26', '#05080c'); c.save(); c.translate(120, 142);
    for (let i = 0; i < 60; i++) { const a = i * Math.PI / 30, k = i % 5 === 0, s = 1 / Math.max(Math.abs(Math.sin(a)) / 112, Math.abs(Math.cos(a)) / 134); const r = Math.min(s, 146); c.strokeStyle = k ? d.accent : '#4b5d70'; c.lineWidth = k ? 4 : 2; line(c, Math.sin(a) * r, -Math.cos(a) * r, Math.sin(a) * (r - (k ? 15 : 8)), -Math.cos(a) * (r - (k ? 15 : 8))); }
    c.restore(); c.save(); c.shadowColor = '#000'; c.shadowBlur = 16; rr(c, 34, 88, 172, 88, 18, grad(c, 0, 88, 0, 176, '#1c2a3a', '#0b121b'), '#5c7086', 1.5); c.restore();
    rr(c, 62, 46, 116, 34, 17, '#0b121b', '#33465a', 1.5); rr(c, 84, 186, 72, 46, 14, '#0b121b', d.accent, 2);
    if (d.text) say(c, d.text, 121, 250, `600 13px ${AV}`, '#9fb2c6', 3, 'center');
    stepIcon(c, 57, 195, 14, d.accent); heartIcon(c, 184, 196, 14, '#ff5a6a'); const v = glyphs(DIG, `700 17px ${DINF}`, '#ffffff');
    const t = rich(`700 64px ${DINF}`, ['#ffffff', d.color]), w = glyphs(DAYS, `700 19px ${DINF}`, '#c9d6e3'), m = glyphs(DIG, `700 20px ${DINF}`, d.accent), s = glyphs(DIG, `700 34px ${DINF}`, '#ffffff'); dotsAt(c, 116, 118, 140, 8, d.accent, 4);
    return [[9, t, 110 - t.w * 2, 132 - t.h / 2], [10, t, 130, 132 - t.h / 2], [13, w, 78, 63 - w.h / 2], [8, m, 164 - m.w * 2, 63 - m.h / 2], [11, s, 120 - s.w, 209 - s.h / 2], [14, v, 57, 208], [15, v, 184, 208]];
  },
  chrome(c, d) {
    c.fillStyle = grad(c, 0, 0, 240, 284, '#2a2e35', '#0d0f13', '#23272e', '#08090b'); c.fillRect(0, 0, W, H);
    for (let i = 0; i < 5; i++) { c.strokeStyle = grad(c, 0, 0, 240, 0, '#ffffff05', i === 2 ? d.accent : '#8d98a6', '#ffffff05'); c.lineWidth = i === 2 ? 3 : 1.5; c.beginPath(); c.moveTo(0, 176 + i * 9); c.bezierCurveTo(80, 116 + i * 14, 160, 246 - i * 8, 240, 166 + i * 11); c.stroke(); }
    const steel = ['#ffffff', '#c2ccd8', '#5e6b7b', '#e9eff6'], t = rich(`700 92px ${DINF}`, steel), m = rich(`700 66px ${DINF}`, [tone(d.accent, .8), d.accent, tone(d.accent, -.45), tone(d.accent, .5)]), s = `600 18px ${AV}`;
    if (d.text) say(c, d.text, 222, 264, `600 15px ${AV}`, '#cfd8e2', 3, 'right');
    const w = glyphs(DAYS, s, '#cfd8e2', 'left', 1);
    return [[9, t, 18, 26], [10, m, 222 - m.w * 2, 100], [13, w, 150, 34], [8, glyphs(DIG, `700 26px ${DINF}`, d.accent), 150, 58], [11, glyphs(DIG, `700 28px ${DINF}`, '#cfd8e2'), 20, 240]];
  },
  spectrum(c, d) {
    c.fillStyle = '#060809'; c.fillRect(0, 0, W, H); const k = ['#12a884', '#c43d74', '#4a6fe0'];
    k.forEach((q, i) => { const y = 146 + i * 42, r = 228 - i * 26; poly(c, [[26, y], [r, y], [r - 14, y + 35], [12, y + 35]], grad(c, 14, 0, r, 0, q, tone(q, -.7))); });
    stepIcon(c, 44, 163, 20, '#ffffff'); heartIcon(c, 44, 205, 19, '#ffffff'); poly(c, [[48, 236], [36, 249], [43, 249], [40, 259], [52, 245], [45, 245]], '#ffffff'); const v = glyphs(DIG, `700 27px ${DINF}`, '#ffffff');
    rr(c, 12, 18, 216, 84, 20, '#0e1315', '#2a3639', 2); c.save(); c.shadowColor = k[0]; c.shadowBlur = 12; rr(c, 12, 18, 216, 84, 20, null, k[0], 2); c.restore();
    const t = lcd(42, 62, 7, d.color, .07); dotsAt(c, 117, 47, 66, 7, d.accent, 2); if (d.text) say(c, d.text, 224, 270, `700 13px ${AV}`, d.color, 2, 'right');
    const f = `700 21px ${AV}`; return [[9, t, 26, 29], [10, t, 130, 29], [13, glyphs(DAYS, f, d.color, 'left', 1), 20, 112], [8, glyphs(DIG, f, d.accent), 86, 112], [11, glyphs(DIG, f, d.color), 190, 112], [14, v, 108, 164 - v.h / 2], [15, v, 108, 206 - v.h / 2], [24, cells(62, 23, '#ffffff', '#ffffff'), 77, 236]];
  },
  vitals(c, d) {
    fill(c, '#0b0f12', '#050708'); rr(c, 12, 52, 216, 102, 22, '#141a1e'); rr(c, 12, 162, 134, 108, 22, grad(c, 12, 162, 146, 270, tone(d.accent, -.62), tone(d.accent, -.8))); rr(c, 154, 162, 74, 108, 22, grad(c, 154, 162, 228, 270, '#5a1a26', '#2a0c12'));
    stepIcon(c, 38, 186, 24, d.accent); say(c, d.text || 'STEPS', 58, 191, `700 13px ${DINF}`, tone(d.accent, .45), 2); heartIcon(c, 191, 185, 20, '#ff5a6a');
    const t = rich(`700 84px ${DINF}`, ['#ffffff', d.color]), w = glyphs(DAYS, `700 22px ${DINF}`, '#ffffff', 'left', 1), m = glyphs(DIG, `700 22px ${DINF}`, d.accent), s = glyphs(DIG, `700 40px ${DINF}`, '#ffffff'), h = glyphs(DIG, `700 34px ${DINF}`, '#ffffff'); dotsAt(c, 116, 86, 112, 8, d.accent, 4);
    return [[9, t, 111 - t.w * 2, 103 - t.h / 2], [10, t, 129, 103 - t.h / 2], [13, w, 28, 20], [8, m, 34 + w.w, 20], [24, cells(50, 22, '#8d9aa2', d.accent), 162, 19], [14, s, 79, 212], [15, h, 191, 215]];
  },
  orbit(c, d) {
    c.fillStyle = '#04060c'; c.fillRect(0, 0, W, H); const r = rng(41); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(255,255,255,${.25 + r() * .5})`; c.fillRect(r() * W | 0, r() * H | 0, 2, 2); }
    const g = c.createRadialGradient(120, 164, 8, 120, 164, 70); g.addColorStop(0, tone(d.accent, -.5)); g.addColorStop(1, '#070a14'); c.save(); c.shadowColor = d.accent; c.shadowBlur = 16; c.fillStyle = g; c.beginPath(); c.arc(120, 164, 66, 0, 7); c.fill(); c.strokeStyle = d.accent; c.lineWidth = 3; c.stroke(); c.restore();
    c.strokeStyle = tone(d.accent, -.35); c.lineWidth = 2; c.save(); c.translate(120, 164); c.rotate(-.42); c.beginPath(); c.ellipse(0, 0, 112, 30, 0, -.25, Math.PI + .25); c.stroke(); c.restore();
    heartIcon(c, 120, 126, 20, '#ffffff'); stepIcon(c, 52, 238, 18, d.accent); if (d.text) say(c, d.text, 121, 216, `700 12px ${AV}`, '#ffffff', 2, 'center');
    const t = rich(`700 62px ${DINF}`, ['#ffffff', d.color]), s = glyphs(DIG, `700 22px ${DINF}`, '#ffffff'), h = rich(`700 54px ${DINF}`, ['#ffffff', tone(d.accent, .6)]); dotsAt(c, 117, 38, 58, 7, d.accent, 4);
    return [[9, t, 112 - t.w * 2, 50 - t.h / 2], [10, t, 128, 50 - t.h / 2], [15, h, 120, 168 - h.h / 2], [14, s, 62, 250], [8, glyphs(DIG, `700 22px ${DINF}`, d.accent), 120 - s.w, 250], [24, cells(46, 20, '#9fb0c8', d.accent), 156, 250]];
  },
  track(c, d) {
    c.fillStyle = tone(d.accent, -.42); c.fillRect(0, 0, W, H); for (let i = 0; i < 7; i++) { c.strokeStyle = i % 2 ? '#ffffff' : tone(d.accent, .55); c.lineWidth = 2.5; c.beginPath(); c.arc(-40, 330, 150 + i * 36, 0, 7); c.stroke(); }
    rr(c, 0, 0, 240, 112, [0, 0, 34, 34], '#0a0b0c'); rr(c, 20, 146, 200, 74, 18, '#0a0b0c', d.color, 3); rr(c, 20, 230, 96, 38, 14, '#0a0b0c'); rr(c, 126, 230, 94, 38, 14, '#0a0b0c');
    stepIcon(c, 42, 162, 18, d.accent); say(c, d.text || 'STEPS', 56, 166, `700 11px ${DINF}`, '#c8ced2', 2); heartIcon(c, 40, 249, 18, '#ff5a6a');
    const t = rich(`700 80px ${DINF}`, [d.color, d.color]), s = glyphs(DIG, `700 50px ${DINF}`, d.accent), h = glyphs(DIG, `700 24px ${DINF}`, '#ffffff'), w = glyphs(DAYS, `700 20px ${DINF}`, '#ffffff', 'left', 1), m = glyphs(DIG, `700 20px ${DINF}`, '#ffffff'); dotsAt(c, 116, 42, 68, 8, d.accent, 2);
    return [[9, t, 111 - t.w * 2, 58 - t.h / 2], [10, t, 129, 58 - t.h / 2], [13, w, 24, 122], [8, m, 32 + w.w, 122], [14, s, 120, 173], [15, h, 80, 249 - h.h / 2], [24, cells(54, 20, '#c8ced2', d.accent), 146, 239]];
  },
};
const pro = (id, name, key, color, accent, text = '') => face('pro-' + id, name, 'Live data', { pro: key, color, accent, text, seconds: 'digits' });
const PROS = [
  pro('vitals', 'Vitals', 'vitals', '#c9d8de', '#35d0ba'), pro('orbit', 'Orbit', 'orbit', '#b9c8ff', '#6f8cff'), pro('track', 'Track Day', 'track', '#ffffff', '#ff7a3c'),
  pro('field', 'Field Unit', 'fieldlcd', '#1b2016', '#f0a63c'), pro('neon', 'Neon Hex', 'neon', '#31e6ff', '#ff4fb8'), pro('carbon', 'Carbon Run', 'carbon', '#ffffff', '#ff6a2b'), pro('spectrum', 'Spectrum', 'spectrum', '#ffffff', '#19d3a2'),
  pro('cockpit', 'Cockpit', 'cockpit', '#a9c4e0', '#ffb02e'), pro('flip', 'Flip Board', 'flip', '#e6dccb', '#f0b35a'), pro('chrome', 'Liquid Steel', 'chrome', '#ffffff', '#37c9b2'), pro('lamps', 'Lamp Wall', 'lamps', '#ffb347', '#ff6a3d'),
];
function composePro(d) {
  const bg = cv(W, H), c = bg.getContext('2d'), list = PRO[d.pro](c, d);
  if (TINTS[d.tint]) { c.save(); c.globalCompositeOperation = 'color'; c.globalAlpha = d.strength / 100; c.fillStyle = TINTS[d.tint]; c.fillRect(0, 0, W, H); c.restore(); }
  if (d.dim) { c.fillStyle = `rgba(0,0,0,${d.dim / 100})`; c.fillRect(0, 0, W, H); }
  return { bg, els: list.map(([type, g, x, y]) => ({ type, x: Math.round(x), y: Math.round(y), imgs: g.imgs, w: g.w, h: g.h })) };
}
