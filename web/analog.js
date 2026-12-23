/* Analogue faces. The dial is the background; the watch turns the hands and fills in
   the live values. The pivot is always mid-screen, the only place tested so far. */
const CX = 120, CY = 142;
const SHAPES = { round: 'Round', edge: 'Full screen' };
const MARKS = { batons: 'Batons', dots: 'Dots', arabic: 'Numbers', roman: 'Roman', railway: 'Railway', quarters: 'Quarters', none: 'None' };
const HANDS = { dauphine: 'Dauphine', baton: 'Baton', sword: 'Sword', leaf: 'Leaf', skeleton: 'Skeleton', slim: 'Slim' };
const FRAMES = { none: 'Open', window: 'Window', ring: 'Subdial' };
const SLOTS = { top: 'Top', left: 'Left', right: 'Right', bottom: 'Bottom' };
/* what a slot can hold, and the watch elements it uses (each can be used once) */
const DATA = { none: ['Nothing', []], date: ['Date', [8]], day: ['Day and date', [13, 8]], steps: ['Steps', [14]], heart: ['Heart rate', [15]], battery: ['Battery', [24]], time: ['Digital time', [9, 10]], text: ['Your text', ['text']] };
const clash = (a, b) => DATA[a][1].some(t => DATA[b][1].includes(t));

/* Dial textures that take the dial colour. They work behind digits too. */
const DIALS = ['sunray', 'guilloche', 'linen', 'brushed', 'enamel', 'sector'];
const shade = (c, k = .6) => { const g = c.createRadialGradient(CX, CY, 30, CX, CY, 175); g.addColorStop(0, '#0000'); g.addColorStop(1, `rgba(0,0,0,${k})`); c.fillStyle = g; c.fillRect(0, 0, W, H); };
Object.assign(ART, {
  sunray: ['Sunray', (c, d) => { const g = c.createConicGradient(.5, CX, CY); for (let i = 0; i <= 4; i++) { g.addColorStop(i / 4, tone(d.dial, .1)); if (i < 4) g.addColorStop((i + .5) / 4, tone(d.dial, -.42)); } c.fillStyle = g; c.fillRect(0, 0, W, H); shade(c, .62); }],
  guilloche: ['Guilloche', (c, d) => { c.fillStyle = d.dial; c.fillRect(0, 0, W, H); c.strokeStyle = tone(d.dial, -.34); c.lineWidth = 1.2; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; c.beginPath(); c.arc(CX + Math.cos(a) * 62, CY + Math.sin(a) * 62, 62, 0, 7); c.stroke(); } shade(c, .5); }],
  linen: ['Linen', (c, d) => { c.fillStyle = d.dial; c.fillRect(0, 0, W, H); c.fillStyle = tone(d.dial, -.16); for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1); c.fillStyle = tone(d.dial, .09); for (let x = 6; x < W; x += 12) c.fillRect(x, 0, 1, H); shade(c, .45); }],
  brushed: ['Brushed', (c, d) => { const r = rng(7); for (let y = 0; y < H; y++) { c.fillStyle = tone(d.dial, (r() - .5) * .16); c.fillRect(0, y, W, 1); } shade(c, .35); }],
  enamel: ['Enamel', (c, d) => { c.fillStyle = d.dial; c.fillRect(0, 0, W, H); shade(c, .16); }],
  sector: ['Sector', (c, d) => { c.fillStyle = d.dial; c.fillRect(0, 0, W, H); c.fillStyle = tone(d.dial, -.13); c.beginPath(); c.arc(CX, CY, 84, 0, 7); c.fill(); c.fillStyle = tone(d.dial, .1); c.beginPath(); c.arc(CX, CY, 58, 0, 7); c.fill(); c.strokeStyle = tone(d.dial, -.4); c.lineWidth = 1; [58, 84].forEach(r => { c.beginPath(); c.arc(CX, CY, r, 0, 7); c.stroke(); }); }],
});
const light = hex => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 > 128; };
const polar = (deg, r) => [CX + r * Math.sin(deg * Math.PI / 180), CY - r * Math.cos(deg * Math.PI / 180)];
const rim = (d, deg) => { if (d.shape !== 'edge') return 111; const s = Math.abs(Math.sin(deg * Math.PI / 180)), k = Math.abs(Math.cos(deg * Math.PI / 180)); return Math.min(113 / (s || 1e-9), 135 / (k || 1e-9), 153); };
const spoke = (c, deg, a, b, w, col, cap = 'butt') => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = cap; line(c, ...polar(deg, a), ...polar(deg, b)); c.lineCap = 'butt'; };

function scale(c, d) {
  const col = d.color, faint = col + '8c', fam = `"${d.font}", sans-serif`;
  if (d.marks === 'none') return;
  if (d.marks === 'railway') for (let i = 0; i < 60; i++) { const a = i * 6, b = (i + 1) * 6; c.strokeStyle = col; c.lineWidth = 1.2; line(c, ...polar(a, rim(d, a)), ...polar(b, rim(d, b))); line(c, ...polar(a, rim(d, a) - 7), ...polar(b, rim(d, b) - 7)); }
  for (let i = 0; i < 60; i++) {
    const a = i * 6, r = rim(d, a), n = i / 5;
    if (i % 5) { if (d.marks !== 'quarters') spoke(c, a, r - (d.marks === 'railway' ? 7 : 5), r, 1.5, faint); continue; }
    if (d.marks === 'batons') { if (n) spoke(c, a, r - (n % 3 ? 19 : 23), r, n % 3 ? 4.5 : 6.5, col); else [-5, 5].forEach(o => { c.fillStyle = col; c.fillRect(CX + o - 2.5, CY - r, 5, 23); }); }
    if (d.marks === 'dots') { if (n % 3) { c.fillStyle = col; c.beginPath(); c.arc(...polar(a, r - 11), 6.5, 0, 7); c.fill(); } else if (n) spoke(c, a, r - 24, r - 2, 10, col, 'butt'); else { const y = CY - r; poly(c, [[CX - 11, y + 2], [CX + 11, y + 2], [CX, y + 24]], col); } }
    if (d.marks === 'quarters') spoke(c, a, r - (n % 3 ? 10 : 25), r, n % 3 ? 2 : 4, n % 3 ? faint : col);
    if (d.marks === 'railway') spoke(c, a, r - (n % 3 ? 15 : 22), r - 7, n % 3 ? 3.5 : 5.5, col);
    if (d.marks === 'arabic' || d.marks === 'roman') {
      spoke(c, a, r - 5, r, 3, col);
      const [x, y] = polar(a, r - 19), t = d.marks === 'arabic' ? String(n || 12) : ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'][n];
      c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${d.marks === 'roman' ? 600 : d.weight} ${d.marks === 'roman' ? 17 : 21}px ${fam}`;
      if (d.marks === 'roman') { c.save(); c.translate(x, y); c.rotate((a > 90 && a < 270 ? a + 180 : a) * Math.PI / 180); c.fillText(t, 0, 1); c.restore(); } else c.fillText(t, x, y + 1);
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    }
  }
}

/* One hand pointing to 12, with its pivot `tail` pixels above the bottom edge. */
function hand(style, w, up, tail, col, hub) {
  const h = up + tail, k = cv(w, h), c = k.getContext('2d'), m = w / 2, edge = tone(col, light(col) ? -.3 : .3), big = up < 80;
  const tip = up - 2, t = tail - 4; c.save(); c.translate(m, up);
  if (style === 'second') { poly(c, [[-.7, -tip], [.7, -tip], [1.2, 0], [2.2, t], [-2.2, t], [-1.2, 0]], col); }
  if (style === 'dauphine') { const b = big ? 6 : 5; poly(c, [[0, -tip], [-b, -12], [-2.5, t], [0, t]], col); poly(c, [[0, -tip], [b, -12], [2.5, t], [0, t]], edge); }
  if (style === 'baton') { const b = big ? 3.8 : 3; rr(c, -b, -tip, b * 2, tip + t, 2, col); rr(c, -1, -tip + 5, 2, tip * .55, 1, edge); }
  if (style === 'sword') { const b = big ? 6 : 5; poly(c, [[0, -tip], [b, -tip + 15], [2.2, -6], [2.2, t], [-2.2, t], [-2.2, -6], [-b, -tip + 15]], col); poly(c, [[0, -tip], [b, -tip + 15], [2.2, -6], [0, -6]], edge); }
  if (style === 'leaf') { const b = big ? 7 : 6; c.fillStyle = col; c.beginPath(); c.moveTo(0, -tip); c.quadraticCurveTo(b * 1.7, -tip * .42, 1.5, 0); c.lineTo(2, t); c.lineTo(-2, t); c.lineTo(-1.5, 0); c.quadraticCurveTo(-b * 1.7, -tip * .42, 0, -tip); c.fill(); }
  if (style === 'skeleton') { const b = big ? 4.6 : 3.8; rr(c, -b, -tip, b * 2, tip + t, 3, null, col, 2); rr(c, -b, -tip, b * 2, tip * .3, 3, col); }
  if (style === 'slim') rr(c, -1.6, -tip, 3.2, tip + t, 1.6, col);
  c.fillStyle = col; c.beginPath(); c.arc(0, 0, hub, 0, 7); c.fill();
  if (style === 'second' || style === 'skeleton') { c.fillStyle = '#0b0d0e'; c.beginPath(); c.arc(0, 0, 1.6, 0, 7); c.fill(); }
  c.restore(); return { w, h, bottom: tail, left: m, imgs: [k] };
}
/* battery as five arcs of a ring: 0, 20 ... 100 % */
const arcs = (s, on, off) => pack(s, s, (c, n) => { c.lineWidth = 4; for (let i = 0; i < 5; i++) { const a = (-90 + i * 72 + 5) * Math.PI / 180; c.strokeStyle = i < n ? n === 1 ? '#ff6068' : on : off; c.beginPath(); c.arc(s / 2, s / 2, s / 2 - 3, a, a + 62 * Math.PI / 180); c.stroke(); } }, 6);

function composeAnalog(d) {
  const bg = background(d), c = bg.getContext('2d'), els = [], used = new Set(), fam = `"${d.font}", sans-serif`;
  const add = (type, g, x, y) => els.push({ type, x: Math.round(x), y: Math.round(y), imgs: g.imgs, w: g.w, h: g.h, bottom: g.bottom, left: g.left });
  if (d.shape !== 'edge') {
    c.fillStyle = '#050708'; c.beginPath(); c.rect(0, 0, W, H); c.moveTo(CX + 117, CY); c.arc(CX, CY, 117, 0, Math.PI * 2); c.closePath(); c.fill('evenodd');
    c.strokeStyle = tone(light(d.color) ? d.color : d.dial, -.18); c.lineWidth = 2.5; c.beginPath(); c.arc(CX, CY, 116.5, 0, 7); c.stroke();
  }
  scale(c, d);
  const lit = light(d.color), pad = lit ? '#070b0de6' : '#fffdf6e6', rule = d.color + '80', off = d.shape === 'edge' ? 66 : 52;
  const big = d.frame === 'ring' ? 53 : 56, up = d.frame === 'ring' ? 0 : 3;
  const spots = { top: [CX, CY - off], bottom: [CX, CY + off], left: [CX - big, CY], right: [CX + big, CY] };
  for (const [s, [x, y]] of Object.entries(spots)) {
    const what = DATA[d[s]] ? d[s] : 'none'; if (what === 'none' || DATA[what][1].some(t => used.has(t))) continue; DATA[what][1].forEach(t => used.add(t));
    const side = s === 'left' || s === 'right';
    if (what === 'text') { if (!d.text) continue; let z = side ? 15 : 19; do c.font = `600 ${z--}px ${fam}`; while (c.measureText(d.text).width > (side ? 54 : 92) && z > 7); say(c, d.text, x + .5, y + z * .38, c.font, d.color, 1, 'center'); continue; }
    const ring = d.frame === 'ring', box = d.frame === 'window', R = 26.5;
    if (ring) { c.fillStyle = pad; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill(); if (what !== 'battery') { c.strokeStyle = rule; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, R, 0, 7); c.stroke(); } }
    const plate = (w, h) => box && rr(c, x - w / 2, y - h / 2, w, h, 5, pad, rule, 1.2);
    const num = z => glyphs(DIG, `600 ${z}px ${fam}`, d.color);
    if (what === 'date') { const g = num(17 + up); plate(g.w * 2 + 10, g.h + 8); add(8, g, x - g.w, y - g.h / 2); }
    if (what === 'day') {
      const w = glyphs(DAYS, `600 ${box ? 13 : 12 + up}px ${fam}`, d.accent), g = num(box ? 17 : 16 + up);
      if (box) { const t = w.w + g.w * 2 + 3; plate(t + 10, g.h + 8); add(13, w, x - t / 2, y - w.h / 2); add(8, g, x - t / 2 + w.w + 3, y - g.h / 2); }
      else { add(13, w, x - w.w / 2, y - w.h - 1); add(8, g, x - g.w, y + 2); }
    }
    if (what === 'steps' || what === 'heart') {
      let z = 16 + up, g; do g = num(z--); while (what === 'steps' && g.w * 5 > (up ? 58 : 48)); plate(what === 'steps' ? 62 : 46, 44);
      (what === 'steps' ? stepIcon : heartIcon)(c, x, y - 9, (what === 'steps' ? 14 : 13) + up, d.accent); add(what === 'steps' ? 14 : 15, g, x, y + 2);
    }
    if (what === 'battery') { if (ring) { add(24, arcs(56, d.accent, d.color + '38'), x - 28, y - 28); poly(c, [[x + 3, y - 12], [x - 7, y + 2], [x - 1, y + 2], [x - 3, y + 12], [x + 7, y - 2], [x + 1, y - 2]], d.color); } else { plate(48, 28); add(24, cells(38, 18, d.color, d.accent), x - 19, y - 9); } }
    if (what === 'time') { let z = ring ? 15 : 17, g; const q = 6; do g = num(z--); while (ring && g.w * 4 + q > 45); plate(g.w * 4 + q + 10, g.h + 8); add(9, g, x - q / 2 - g.w * 2, y - g.h / 2); add(10, g, x + q / 2, y - g.h / 2); dotsAt(c, x - 1, y - 5, y + 3, 2.5, d.color); }
  }
  const st = HANDS[d.hands] ? d.hands : 'dauphine';
  add(3, hand(st, 16, 64, 16, d.color, 7), CX, CY); add(4, hand(st, 14, 96, 18, d.color, 6), CX, CY);
  if (d.sweep) add(5, hand('second', 12, 104, 28, d.accent, 4.5), CX, CY);
  return { bg, els };
}

/* ---------- the library ---------- */
const analog = (id, name, o) => face(id, name, 'Analog', { kind: 'analog', font: 'Avenir Next', ...o });
const digital = (id, name, o) => face(id, name, 'Digital', o);
const P = id => PROS.find(f => f.id === 'pro-' + id);
const READY = [
  analog('loop-classic', 'Loop Classic', { art: 'sunray', dial: '#137a74', color: '#f4f0e4', accent: '#ff8040', font: 'Georgia', text: 'LOOP', top: 'text', right: 'date', frame: 'window' }),
  analog('three-register', 'Three Register', { art: 'sunray', dial: '#3b444c', marks: 'batons', hands: 'baton', color: '#f2f4f5', accent: '#ff7a3c', font: 'DIN Alternate', left: 'steps', right: 'heart', bottom: 'battery', frame: 'ring' }),
  P('vitals'),
  analog('field-officer', 'Field Officer', { art: 'linen', dial: '#48523a', marks: 'arabic', hands: 'sword', color: '#f0ead2', accent: '#f0a63c', font: 'DIN Alternate', weight: 700, right: 'none', bottom: 'day' }),
  analog('salon', 'Salon', { art: 'enamel', dial: '#f3ecdc', marks: 'roman', hands: 'leaf', color: '#1d2836', accent: '#2f62b8', font: 'Didot', bottom: 'date' }),
  P('orbit'),
  analog('deep-forty', 'Deep Forty', { art: 'sunray', dial: '#17489a', marks: 'dots', hands: 'sword', color: '#e9f6ef', accent: '#ffb02e', font: 'DIN Alternate', bottom: 'date', frame: 'window' }),
  analog('full-frame', 'Full Frame', { art: 'enamel', dial: '#0c0f11', shape: 'edge', marks: 'batons', hands: 'baton', color: '#eef3f3', accent: '#37c9b2', font: 'DIN Alternate', top: 'day', left: 'steps', right: 'heart', bottom: 'battery' }),
  analog('sector', 'Sector', { art: 'sector', dial: '#c9ced1', marks: 'railway', hands: 'dauphine', color: '#1b2a4a', accent: '#c23b2c', font: 'Futura', weight: 500 }),
  analog('soiree', 'Soirée', { art: 'guilloche', dial: '#6d1c2c', marks: 'quarters', hands: 'slim', color: '#ecc795', accent: '#ecc795', sweep: false }),
  analog('night-sky', 'Night Sky', { art: 'moon', dial: '#1b2740', shape: 'edge', marks: 'quarters', hands: 'leaf', color: '#e9e4d2', accent: '#9fb8ff', font: 'Georgia', top: 'day' }),
  analog('both-ways', 'Both Ways', { art: 'brushed', dial: '#2f3438', shape: 'edge', marks: 'railway', hands: 'skeleton', color: '#f2f2ee', accent: '#f5c33b', font: 'DIN Alternate', top: 'battery', bottom: 'time', frame: 'window' }),
  P('track'), P('field'), P('spectrum'), P('cockpit'), P('carbon'), P('neon'), P('flip'),
  digital('teal-classic', 'Teal Classic', { seconds: 'ticks', steps: true, heart: true, battery: true }),
  digital('quiet', 'Quiet', { art: 'ink', weight: 400, accent: '#8d979c', size: 70 }),
  digital('graphite-duo', 'Graphite Duo', { art: 'graphite', place: 'duo', font: 'DIN Alternate', size: 84, accent: '#e2b04a', steps: true }),
  digital('racer', 'Racing Stripe', { art: 'stripes', place: 'stack', font: 'DIN Alternate', accent: '#e2b04a', size: 80, battery: true }),
  digital('dune', 'Dune', { art: 'dunes', place: 'top', font: 'Didot', weight: 400, size: 70, accent: '#f1c9a5' }),
  digital('low-tide', 'Low Tide', { art: 'tide', place: 'top', size: 66, weight: 500, steps: true, heart: true }),
  digital('atelier', 'Atelier', { art: 'bauhaus', place: 'top', font: 'Futura', weight: 500, color: '#1d2326', accent: '#a63c24', size: 58 }),
  digital('facet', 'Facet', { art: 'facets', font: 'DIN Alternate', size: 78, accent: '#9fd3dc', seconds: 'digits', battery: true }),
  { ...P('chrome'), cat: 'Digital' },
];
/* Designs from the first library, kept so nothing is lost */
const EARLIER = [
  ['ember-line', 'Ember', { art: 'ember', place: 'stack', font: 'Futura', weight: 500, accent: '#f39a6b', size: 80 }], ['ripple', 'Ripple', { art: 'rings', place: 'top', size: 58, ampm: true }],
  ['first-light', 'First Light', { art: 'peaks', place: 'top', size: 58, accent: '#fff0d8' }], ['moonrise', 'Moonrise', { art: 'moon', place: 'top', font: 'Georgia', weight: 400, size: 62, accent: '#c9c3ae' }],
  ['understory', 'Understory', { art: 'leaves', place: 'top', size: 58, accent: '#a5d3a9' }], ['signal', 'Signal', { art: 'dots', place: 'stack', font: 'Menlo', weight: 700, size: 70, accent: '#6cc0ee', seconds: 'digits' }],
  ['board', 'Board', { art: 'circuit', place: 'top', font: 'Menlo', weight: 700, size: 50, ampm: true }], ['night-drive', 'Night Drive', { art: 'horizon', place: 'top', font: 'DIN Alternate', size: 62, accent: '#f2a14e' }],
].map(([id, name, o]) => face(id, name, 'Earlier', o)).concat({ ...P('lamps'), cat: 'Earlier' });
const FEATURED = ['loop-classic', 'pro-vitals', 'three-register', 'full-frame', 'pro-spectrum', 'salon', 'deep-forty', 'pro-orbit', 'both-ways'].map(id => READY.find(f => f.id === id));
/* dial, hands or time, highlight, background */
const MIXES = [['#137a74', '#f4f0e4', '#ff8040', 'sunray'], ['#3b444c', '#f2f4f5', '#ff7a3c', 'brushed'], ['#17489a', '#e9f6ef', '#ffb02e', 'sunray'], ['#6d1c2c', '#ecc795', '#ecc795', 'guilloche'], ['#48523a', '#f0ead2', '#f0a63c', 'linen'], ['#f3ecdc', '#1d2836', '#2f62b8', 'enamel'], ['#c9ced1', '#1b2a4a', '#c23b2c', 'sector'], ['#0c0f11', '#eef3f3', '#37c9b2', 'enamel'], ['#4a2a63', '#f3e9ff', '#ffcf5a', 'sunray'], ['#7b4a22', '#fff1dc', '#ffc766', 'sunray'], ['#1c5a3c', '#f1ecd6', '#e8c15a', 'guilloche']];
function shuffle(d) {
  const any = o => { const a = Array.isArray(o) ? o : Object.keys(o); return a[Math.random() * a.length | 0]; }, m = any(MIXES), o = { dial: m[0], color: m[1], accent: m[2], tint: 'None', dim: 0 };
  if (!d.image) o.art = m[3];
  if (d.kind !== 'analog') return Object.assign(d, o, { place: any(PLACES), font: any(FONTS), size: 58 + 4 * (Math.random() * 9 | 0), seconds: any(['off', 'digits', 'ticks']), steps: Math.random() > .4, heart: Math.random() > .5, battery: Math.random() > .4 });
  const bag = ['date', 'steps', 'heart', 'battery', 'none', 'none'].sort(() => Math.random() - .5); Object.keys(SLOTS).forEach(s => o[s] = bag.pop());
  return Object.assign(d, o, { shape: any(SHAPES), marks: any(Object.keys(MARKS).slice(0, 6)), hands: any(HANDS), frame: any(FRAMES), font: any(['Avenir Next', 'DIN Alternate', 'Futura', 'Georgia']), sweep: Math.random() > .15 });
}
