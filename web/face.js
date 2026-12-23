/* Draws a face design. The images made here are exactly what is sent to the watch,
   so the preview and the watch show the same pixels. */
const W = 240, H = 284;
const FONTS = { 'Avenir Next': 'Avenir', 'Helvetica Neue': 'Helvetica', Futura: 'Futura', 'DIN Alternate': 'DIN', Didot: 'Didot', Georgia: 'Georgia', Menlo: 'Mono' };
const DIG = [...'0123456789'], DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const TINTS = { None: null, Teal: '#0fb5a0', Ruby: '#d0264a', Lilac: '#9a7bea', Amber: '#e0972a', Mono: '#808080' };
const PLACES = { center: 'Centre', stack: 'Stacked', top: 'Top line', bottom: 'Bottom', duo: 'Two rows' };

const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
function fill(c, a, b, ang = 90) {
  const r = ang * Math.PI / 180, x = Math.cos(r) * W / 2, y = Math.sin(r) * H / 2;
  const g = c.createLinearGradient(W / 2 - x, H / 2 - y, W / 2 + x, H / 2 + y);
  g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, W, H);
}
const poly = (c, pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(p => c.lineTo(...p)); c.closePath(); c.fill(); };
const line = (c, x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
function ridge(c, y, amp, col, seed, step = 30) {
  const r = rng(seed), p = [[0, H]];
  for (let x = 0; x <= W + step; x += step) p.push([x, y - r() * amp]);
  p.push([W + step, H]); poly(c, p, col);
}
function swell(c, y, amp, len, ph, col) {
  c.fillStyle = col; c.beginPath(); c.moveTo(0, H);
  for (let x = 0; x <= W; x += 2) c.lineTo(x, y + Math.sin(x / len + ph) * amp);
  c.lineTo(W, H); c.fill();
}

/* Original artwork, drawn in code. */
const ART = {
  tealfade: ['Teal fade', c => fill(c, '#0d5a56', '#020606')],
  ink: ['Ink', c => fill(c, '#000000', '#000000')],
  graphite: ['Graphite', c => fill(c, '#30363c', '#0b0d0f', 60)],
  dusk: ['Dusk', c => { fill(c, '#1b2150', '#b0506a'); }],
  ember: ['Ember', c => fill(c, '#120505', '#8c2b16')],
  moss: ['Moss', c => fill(c, '#41583a', '#0a120c', 70)],
  rings: ['Rings', c => { fill(c, '#04100f', '#04100f'); c.lineWidth = 2; for (let r = 24; r < 230; r += 17) { c.strokeStyle = `rgba(66,196,178,${Math.max(.07, .62 - r / 330)})`; c.beginPath(); c.arc(W / 2, H + 6, r, 0, 7); c.stroke(); } }],
  facets: ['Facets', c => { const r = rng(11), s = 48; for (let y = -s; y < H; y += s) for (let x = -s; x < W + s; x += s) { const o = (y / s) % 2 ? s / 2 : 0; const q = k => `hsl(${188 + r() * 22} 42% ${k + r() * 13}%)`; poly(c, [[x + o, y], [x + s + o, y], [x + s / 2 + o, y + s]], q(9)); poly(c, [[x + s + o, y], [x + s * 1.5 + o, y + s], [x + s / 2 + o, y + s]], q(14)); } }],
  stripes: ['Stripes', c => { fill(c, '#12151b', '#12151b'); ['#e2b04a', '#cf6a3d', '#7d3c4f', '#2f4a63'].forEach((k, i) => poly(c, [[W - 44 + i * 30, 0], [W - 18 + i * 30, 0], [W - 178 + i * 30, H], [W - 204 + i * 30, H]], k)); }],
  bauhaus: ['Shapes', c => { fill(c, '#ece4d4', '#ece4d4'); c.fillStyle = '#1f5f6b'; c.beginPath(); c.arc(W, H, 122, 0, 7); c.fill(); c.fillStyle = '#d9573a'; c.beginPath(); c.arc(W - 62, H - 74, 34, 0, 7); c.fill(); poly(c, [[0, H], [0, H - 92], [92, H]], '#e3aa38'); }],
  peaks: ['Peaks', c => { fill(c, '#e7a07a', '#3c4a70'); c.fillStyle = '#fbe3bd'; c.beginPath(); c.arc(166, 142, 24, 0, 7); c.fill(); ridge(c, 190, 66, '#56608a', 5, 34); ridge(c, 226, 58, '#333f66', 9, 27); ridge(c, 262, 44, '#171f3a', 21, 22); }],
  dunes: ['Dunes', c => { fill(c, '#1d2b45', '#8d5a4c'); [['#a8643f', 172, 15, 47, 0], ['#814630', 204, 17, 39, 2], ['#552c25', 236, 13, 52, 4], ['#2b1719', 262, 9, 34, 1]].forEach(([k, y, a, l, p]) => swell(c, y, a, l, p, k)); }],
  tide: ['Tide', c => { fill(c, '#04161c', '#0a3f47'); ['#0b4f57', '#0f6a6d', '#17898456', '#04161c'].forEach((k, i) => swell(c, 176 + i * 28, 11, 31 + i * 6, i * 1.7, k)); }],
  moon: ['Moonrise', c => { fill(c, '#05070f', '#1b2740'); const r = rng(77); for (let i = 0; i < 46; i++) { c.fillStyle = `rgba(255,255,255,${.2 + r() * .6})`; c.fillRect(r() * W | 0, r() * 190 | 0, 1.6, 1.6); } c.fillStyle = '#e6e2d3'; c.beginPath(); c.arc(66, 214, 34, 0, 7); c.fill(); c.fillStyle = '#cbc6b4'; [[56, 206, 7], [76, 222, 5], [70, 200, 4]].forEach(a => { c.beginPath(); c.arc(...a, 0, 7); c.fill(); }); ridge(c, 272, 26, '#04060b', 4, 24); }],
  leaves: ['Leaves', c => { fill(c, '#07150f', '#0f2a1d'); const r = rng(31); for (let i = 0; i < 17; i++) { c.save(); c.translate(r() * W, H * .56 + r() * H * .48); c.rotate(r() * 6); c.fillStyle = `hsl(${140 + r() * 24} 38% ${15 + r() * 19}%)`; c.beginPath(); c.moveTo(0, -36); c.quadraticCurveTo(21, 0, 0, 36); c.quadraticCurveTo(-21, 0, 0, -36); c.fill(); c.restore(); } }],
  dots: ['Dot grid', c => { fill(c, '#070a0d', '#070a0d'); for (let y = 10; y < H; y += 13) for (let x = 10; x < W; x += 13) { const d = Math.hypot(x - 190, y - 236) / 190; c.fillStyle = `rgba(72,176,232,${Math.max(.08, .9 - d)})`; c.beginPath(); c.arc(x, y, 2.1, 0, 7); c.fill(); } }],
  circuit: ['Circuit', c => { fill(c, '#04110f', '#082420'); const r = rng(19); c.strokeStyle = '#1b7a69'; c.lineWidth = 2; for (let i = 0; i < 17; i++) { let x = Math.round(r() * 15) * 16, y = 164 + Math.round(r() * 7) * 16; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 3; k++) { r() > .5 ? x += (r() > .5 ? 32 : -32) : y += 32; c.lineTo(x, y); } c.stroke(); c.fillStyle = '#39c7ab'; c.beginPath(); c.arc(x, y, 3.4, 0, 7); c.fill(); } }],
  horizon: ['Horizon', c => { fill(c, '#0b0620', '#0b0620'); c.strokeStyle = '#7a4bd8'; c.lineWidth = 1.5; for (let i = -9; i <= 9; i++) line(c, W / 2 + i * 9, 186, W / 2 + i * 56, H); for (let y = 186, s = 5; y < H; y += s, s *= 1.38) line(c, 0, y, W, y); const g = c.createLinearGradient(0, 118, 0, 186); g.addColorStop(0, '#f2a14e'); g.addColorStop(1, '#d43f86'); c.fillStyle = g; c.beginPath(); c.arc(W / 2, 186, 54, Math.PI, 0); c.fill(); }],
};
const BLANK = { art: 'tealfade', image: null, zoom: 1, px: .5, py: .5, tint: 'None', strength: 50, dim: 0, blur: 0, place: 'center', font: 'Avenir Next', weight: 600, size: 74, color: '#ffffff', accent: '#5fd6c4', text: '', date: true, ampm: false, seconds: 'off', steps: false, heart: false, battery: false,
  kind: 'digital', dial: '#0f6a66', shape: 'round', marks: 'batons', hands: 'dauphine', sweep: true, frame: 'none', top: 'none', left: 'none', right: 'none', bottom: 'none' };
const face = (id, name, cat, o) => ({ ...BLANK, id, name, cat, ...o });

/* Every string on an equal-sized canvas, as the watch needs. */
function glyphs(list, font, color, align = 'center', spacing = 0) {
  const m = cv(1, 1).getContext('2d'); m.font = font; m.letterSpacing = spacing + 'px';
  const b = list.map(t => m.measureText(t));
  const up = Math.ceil(Math.max(...b.map(x => x.actualBoundingBoxAscent))) + 1, dn = Math.ceil(Math.max(0, ...b.map(x => x.actualBoundingBoxDescent))) + 1;
  const w = Math.ceil(Math.max(...b.map(x => Math.max(x.width, x.actualBoundingBoxRight + 1)))) + 2, h = up + dn;
  const imgs = list.map((t, i) => {
    const k = cv(w, h), c = k.getContext('2d'); c.font = font; c.letterSpacing = spacing + 'px'; c.fillStyle = color;
    c.fillText(t, align === 'right' ? w - 1 - b[i].width : align === 'left' ? 1 : (w - b[i].width) / 2, up); return k;
  });
  return { w, h, up, imgs };
}
function ticks(color) {
  const imgs = DIG.map((_, n) => { const k = cv(42, 10), c = k.getContext('2d'); for (let i = 0; i < 9; i++) { c.fillStyle = color; c.globalAlpha = i < n ? 1 : .25; c.fillRect(i * 4 + 1, 0, 2, 10); } return k; });
  return { w: 42, h: 10, imgs };
}
const pics = new Map();
function picture(src) {
  if (!pics.has(src)) { const i = new Image(); i.src = src; pics.set(src, i); i.decode().then(() => dispatchEvent(new Event('picture')), () => { }); }
  const i = pics.get(src); return i.complete && i.naturalWidth ? i : null;
}
function background(d) {
  const k = cv(W, H), c = k.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  const im = d.image && picture(d.image);
  if (d.image) {
    if (im) {
      const s = Math.max(W / im.naturalWidth, H / im.naturalHeight) * d.zoom, w = im.naturalWidth * s, h = im.naturalHeight * s;
      c.filter = d.blur ? `blur(${d.blur}px)` : 'none'; c.drawImage(im, (W - w) * d.px, (H - h) * d.py, w, h); c.filter = 'none';
    }
  } else (ART[d.art] || ART.tealfade)[1](c, d);
  if (TINTS[d.tint]) { c.save(); c.globalCompositeOperation = 'color'; c.globalAlpha = d.strength / 100; c.fillStyle = TINTS[d.tint]; c.fillRect(0, 0, W, H); c.restore(); }
  if (d.dim) { c.fillStyle = `rgba(0,0,0,${d.dim / 100})`; c.fillRect(0, 0, W, H); }
  return k;
}
/* Live values: icons are part of the background, numbers and battery are drawn by the watch.
   Steps and heart rate are centred on x, because the watch shows 1 to 5 digits. */
const SAMPLE = { steps: 6482, heart: 72, battery: 80 };
function heartIcon(c, x, y, s, col) { c.fillStyle = col; c.beginPath(); c.moveTo(x, y + s * .5); c.bezierCurveTo(x - s * .95, y - s * .1, x - s * .45, y - s * .75, x, y - s * .25); c.bezierCurveTo(x + s * .45, y - s * .75, x + s * .95, y - s * .1, x, y + s * .5); c.fill(); }
function stepIcon(c, x, y, s, col) { c.fillStyle = col;[[-.27, .1], [.27, -.14]].forEach(([a, b]) => { c.beginPath(); c.ellipse(x + a * s, y + (b - .12) * s, s * .19, s * .27, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(x + a * s, y + (b + .33) * s, s * .15, s * .13, 0, 0, 7); c.fill(); }); }
/* six pictures: 0, 20, 40, 60, 80 and 100 % */
function cells(w, h, line, on) {
  const cell = (w - 12) / 5;
  return { w, h, imgs: [...Array(6)].map((_, n) => { const k = cv(w, h), c = k.getContext('2d'); c.strokeStyle = c.fillStyle = line; c.lineWidth = 2; c.beginPath(); c.roundRect(1, 1, w - 6, h - 2, 4); c.stroke(); c.fillRect(w - 4, h * .3, 3, h * .4); c.fillStyle = n === 1 ? '#ff6068' : on; for (let i = 0; i < n; i++) c.fillRect(Math.round(4 + i * cell), 4, Math.round(cell - 2), h - 8); return k; }) };
}
/* Design -> background plus the moving elements with their positions. */
function compose(d) {
  if (d.pro) return composePro(d);
  if (d.kind === 'analog') return composeAnalog(d);
  const bg = background(d), c = bg.getContext('2d'), fam = `"${d.font}", sans-serif`, els = [];
  const small = `600 17px ${fam}`, M = 16, row = d.place !== 'stack' && d.place !== 'duo';
  const wd = glyphs(DAYS, small, d.accent, d.place === 'stack' ? 'left' : 'right', 1), dt = glyphs(DIG, small, d.accent), ap = glyphs(['AM', 'PM'], small, d.accent, 'left', 1);
  const sec = d.seconds === 'ticks' ? ticks(d.accent) : d.seconds === 'digits' ? glyphs(DIG, `500 22px ${fam}`, d.accent) : null;
  const info = d.date || d.ampm, infoW = (d.date ? wd.w + 5 + dt.w * 2 : 0) + (d.date && d.ampm ? 8 : 0) + (d.ampm ? ap.w : 0);
  const live = [d.steps && 66, d.heart && 46, d.battery && 42].filter(Boolean), num = live.length ? glyphs(DIG, `600 18px ${fam}`, d.accent) : null, liveH = num ? 20 + num.h : 0, liveW = live.reduce((a, b) => a + b, 0) + 12 * (live.length - 1);
  let size = Math.min(d.size, 104) + 2, t, colon, tw, th;
  do {
    size -= 2; const f = `${d.weight} ${size}px ${fam}`;
    t = glyphs(DIG, f, d.color); c.font = f; colon = row ? Math.ceil(c.measureText(':').width) : 0;
    tw = t.w * (row ? 4 : 2) + colon; th = row ? t.h : t.h * 2 + 8;
  } while (size > 24 && (tw > W - 2 * M || th + (info ? wd.h + 14 : 0) + (sec ? sec.h + 14 : 0) + (num ? liveH + 14 : 0) + (d.text ? 34 : 0) > H - 34 || t.w > 110 || t.h > 113));
  const add = (type, g, x, y) => els.push({ type, x: Math.round(x), y: Math.round(y), imgs: g.imgs, w: g.w, h: g.h });
  const time = (x, y) => {
    x = Math.round(x); y = Math.round(y); add(9, t, x, y);
    if (row) { c.fillStyle = d.color; c.font = `${d.weight} ${size}px ${fam}`; c.fillText(':', x + t.w * 2, y + t.up - size * .04); add(10, t, x + t.w * 2 + colon, y); }
    else add(10, t, x, y + t.h + 8);
  };
  const infoAt = (x, y) => { if (d.date) { add(13, wd, x, y); add(8, dt, x + wd.w + 5, y); x += wd.w + 5 + dt.w * 2 + 8; } if (d.ampm) add(12, ap, x, y); };
  const secAt = (x, y) => sec && add(11, sec, x, y);
  const liveAt = (x, y) => {
    if (d.steps) { stepIcon(c, x + 33, y + 8, 17, d.accent); add(14, num, x + 33, y + 20); x += 78; }
    if (d.heart) { heartIcon(c, x + 23, y + 8, 14, d.accent); add(15, num, x + 23, y + 20); x += 58; }
    if (d.battery) add(24, cells(42, 20, d.accent, d.accent), x, y + (liveH - 20) / 2);
  };
  const word = (y, align = 'center') => {
    if (!d.text) return; c.fillStyle = d.accent; c.letterSpacing = '4px'; let s = 17;
    do c.font = `600 ${s--}px ${fam}`; while (c.measureText(d.text).width > W - 2 * M && s > 8);
    const w = c.measureText(d.text).width - 4; c.fillText(d.text, align === 'left' ? M : (W - w) / 2, y); c.letterSpacing = '0px';
  };
  const mid = w => (W - w) / 2, secW = sec ? (d.seconds === 'ticks' ? 80 : sec.w * 2) : 0;
  if (d.place === 'center' || d.place === 'duo') {
    let y = (H - (d.text ? 28 : 0) - ((info ? wd.h + 14 : 0) + th + (sec ? 14 + sec.h : 0) + (num ? 14 + liveH : 0))) / 2;
    if (info) { infoAt(mid(infoW), y); y += wd.h + 14; }
    time(mid(tw), y); y += th + 14; secAt(mid(secW), y); if (num) liveAt(mid(liveW), y + (sec ? sec.h + 14 : 0)); word(H - 30);
  } else if (d.place === 'stack') {
    time(M, 18); let y = 18 + th + 12; if (info) { infoAt(M, y); y += wd.h + 12; } secAt(M, y); if (num) liveAt(M, y + (sec ? sec.h + 12 : 0)); word(H - 18, 'left');
  } else if (d.place === 'top') {
    time(mid(tw), 22); let y = 22 + th + 12; if (info) { infoAt(mid(infoW), y); y += wd.h + 12; } secAt(mid(secW), y); if (num) liveAt(mid(liveW), y + (sec ? sec.h + 12 : 0)); word(H - 24);
  } else {
    let y = H - 20; if (num) { y -= liveH; liveAt(mid(liveW), y); y -= 12; } if (info) { y -= wd.h; infoAt(mid(infoW), y); y -= 12; } y -= th; time(mid(tw), y); if (sec) secAt(mid(secW), y - 14 - sec.h); word(38);
  }
  return { bg, els };
}
function draw(d, when, parts = compose(d)) {
  const k = cv(W, H), c = k.getContext('2d'); c.drawImage(parts.bg, 0, 0);
  const two = (e, n) => { c.drawImage(e.imgs[n / 10 | 0], e.x, e.y); c.drawImage(e.imgs[n % 10], e.x + e.w, e.y); };
  const long = (e, n) => { const s = String(n), x = e.x - Math.floor(s.length * e.w / 2); [...s].forEach((q, i) => c.drawImage(e.imgs[+q], x + i * e.w, e.y)); };
  const turn = (e, deg) => { c.save(); c.translate(e.x, e.y); c.rotate(deg * Math.PI / 180); c.drawImage(e.imgs[0], -e.left, e.bottom - e.h); c.restore(); };
  const h = when.getHours(), m = when.getMinutes(), s = when.getSeconds();
  for (const e of parts.els) ({
    3: () => turn(e, h % 12 * 30 + m / 2), 4: () => turn(e, m * 6 + s / 10), 5: () => turn(e, s * 6),
    14: () => long(e, SAMPLE.steps), 15: () => long(e, SAMPLE.heart), 24: () => c.drawImage(e.imgs[Math.round(SAMPLE.battery / 20)], e.x, e.y),
    9: () => two(e, when.getHours() % 12 || 12), 10: () => two(e, when.getMinutes()), 11: () => two(e, when.getSeconds()), 8: () => two(e, when.getDate()),
    13: () => c.drawImage(e.imgs[when.getDay()], e.x, e.y), 12: () => c.drawImage(e.imgs[when.getHours() > 11 ? 1 : 0], e.x, e.y)
  })[e.type]();
  return k;
}
function payload(d) {
  const p = compose(d), url = k => k.toDataURL('image/png');
  return { name: d.name, preview: url(draw(d, new Date(2026, 0, 7, 10, 9, 36), p)), elements: [{ type: 2, x: 0, y: 0, images: [url(p.bg)] }, ...p.els.map(e => ({ type: e.type, x: e.x, y: e.y, bottom: e.bottom, left: e.left, images: e.imgs.map(url) }))] };
}
