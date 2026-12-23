const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), n0 = v => Math.round(v).toLocaleString('en-IN');
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const I = { home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', fit: 'M3 13h4l2-7 4 13 3-9 1 3h4', cup: 'M8 4h8v6a4 4 0 01-8 0zM8 6H4v2a4 4 0 004 4M16 6h4v2a4 4 0 01-4 4M12 14v4M8 20h8', face: 'M8 6h8a2 2 0 012 2v8a2 2 0 01-2 2H8a2 2 0 01-2-2V8a2 2 0 012-2zM9 6l1-4h4l1 4M9 18l1 4h4l1-4M12 10v2l2 1', dev: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', heart: 'M12 20S4 15 4 9a4 4 0 018-1 4 4 0 018 1c0 6-8 11-8 11z', bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13' };
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n]}"/></svg>`;
const TABS = { home: ['Home', 'home'], fitness: ['Fitness', 'fit'], challenges: ['Challenges', 'cup'], faces: ['Watchfaces', 'face'], device: ['Device', 'dev'] };
let S = { connected: false, status: 'Starting', today: new Date().toLocaleDateString('en-CA') }, HIST = {}, SAVED = [], tab = 'home', day = null, cat = 'All', flow = 3, ed = null, dirty = false, setDirty = false, lastSync, sig = '';
let fav = store.get('fav', []), goal = store.get('goal', 8000);

async function api(path, body) {
  const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j;
}
let tt; const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('show'), 3500); };
const attempt = async (btn, fn, ok) => { btn && (btn.disabled = true); try { await fn(); ok && toast(ok); return true; } catch (e) { toast(e.message === 'Failed to fetch' ? 'Loop Studio is not running on this Mac' : e.message); } finally { btn && (btn.disabled = false); } };
function ask(title, text, yes, no = 'Cancel') {
  const d = $('#dlg'); d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="btn" value="">${esc(no)}</button><button class="btn go" value="y">${esc(yes)}</button></div></form>`;
  d.returnValue = ''; d.showModal(); return new Promise(r => d.addEventListener('close', () => r(d.returnValue === 'y'), { once: true }));
}

/* ---------- data ---------- */
const sum = a => (a || []).reduce((x, y) => x + y, 0), days = () => Object.keys(HIST).sort(), shift = (d, k) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + k); return x.toLocaleDateString('en-CA'); };
const stepsOn = d => { const h = HIST[d]?.daily ? sum(HIST[d].daily.steps) : null; return d === S.today && S.live?.steps != null ? Math.max(S.live.steps, h || 0) : h; };
const label = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(d + 'T12:00').toLocaleDateString('en-GB', o);
const clock = m => `${String(m / 60 | 0).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`, hrs = m => `${m / 60 | 0} h ${m % 60} min`;
const at = t => new Date(t * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
/* samples cover the day evenly; trust the watch's interval only when it fits in 24 hours */
const every = (v, e) => e > 0 && v.length * e <= 1440 ? e : 1440 / Math.max(1, v.length);
const hourly = (v, e) => { const o = Array(24).fill(0), s = every(v, e); v.forEach((x, i) => o[Math.min(23, i * s / 60 | 0)] += x); return o; };
const points = (r, lo, hi) => r ? r.values.map((v, i) => [i * every(r.values, r.every), v]).filter(p => p[1] >= lo && p[1] <= hi) : [];

/* readings taken by hand on the watch are stored apart from the automatic ones */
const merged = (h, k, lo, hi) => [...points(h[k], lo, hi), ...(h[k + '_spot'] || []).filter(p => p.v >= lo && p.v <= hi).map(p => { const t = new Date(p.t * 1000); return [t.getHours() * 60 + t.getMinutes(), p.v]; })].sort((a, b) => a[0] - b[0]);

/* ---------- charts ---------- */
const nice = m => { const p = 10 ** Math.floor(Math.log10(m || 1)), f = m / p; return [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].find(k => f <= k) * p; };
const table = (a, b, rows) => `<details><summary>Show as table</summary><div class="scroll"><table><tr><th>${a}</th><th>${b}</th></tr>${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table></div></details>`;
function bars(rows, color, unit, o = {}) {
  const W0 = o.wide && innerWidth > 760 ? 980 : 480, w = W0 - (o.goal ? 68 : 0), h = 190, L = 44, B = 24, T = 14, top = nice(Math.max(...rows.map(r => r.v || 0), o.goal || 0, 4)), y = v => T + (h - T - B) * (1 - v / top), s = (w - L) / rows.length, bw = Math.min(24, s - 2);
  const g = [0, .5, 1].map(k => `<line class="grid" x1="${L}" x2="${w}" y1="${y(top * k)}" y2="${y(top * k)}"/><text x="${L - 8}" y="${y(top * k) + 4}" text-anchor="end">${n0(top * k)}</text>`).join('');
  const m = rows.map((r, i) => { const x = L + s * i + (s - bw) / 2, yy = y(r.v || 0), hh = y(0) - yy, q = Math.min(4, hh, bw / 2); return `<g class="bar" ${r.v == null ? '' : `data-tip="${esc(r.tip || r.k)}: ${n0(r.v)} ${unit}"`}>${r.v ? `<path class="mark" fill="${color}" d="M${x} ${y(0)}V${yy + q}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}V${y(0)}z"/>` : ''}<rect class="hit" x="${L + s * i}" y="${T}" width="${s}" height="${h - T - B}"/></g>${r.show ? `<text x="${x + bw / 2}" y="${h - 6}" text-anchor="middle">${esc(r.k)}</text>` : ''}`; }).join('');
  const gl = o.goal ? `<line class="goal" x1="${L}" x2="${w}" y1="${y(o.goal)}" y2="${y(o.goal)}"/><text x="${W0}" y="${y(o.goal) + 4}" text-anchor="end">Goal ${n0(o.goal)}</text>` : '';
  return `<div class="chart"><svg viewBox="0 0 ${W0} ${h}" role="img" aria-label="${esc(o.label)}">${g}${m}${gl}</svg></div>` + table(o.col || 'Time', unit, rows.map(r => [r.tip || r.k, r.v == null ? 'No data' : n0(r.v)]));
}
function lineChart(pts, color, unit, name) {
  const w = 480, h = 190, L = 44, B = 24, T = 12, vs = pts.map(p => p[1]), lo = Math.floor((Math.min(...vs) - 4) / 10) * 10, hi = Math.min(unit === '%' ? 100 : 1e9, Math.ceil((Math.max(...vs) + 4) / 10) * 10);
  const x = t => L + (w - L - 6) * t / 1440, y = v => T + (h - T - B) * (1 - (v - lo) / (hi - lo || 1)), gap = Math.max(30, ...[1440 / pts.length * 1.5].filter(g => g < 120));
  const g = [lo, (lo + hi) / 2, hi].map(v => `<line class="grid" x1="${L}" x2="${w}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('') + [0, 6, 12, 18, 24].map(t => `<text x="${x(t * 60)}" y="${h - 6}" text-anchor="${t === 24 ? 'end' : 'middle'}">${clock(t * 60)}</text>`).join('');
  const d = pts.map((p, i) => `${i && p[0] - pts[i - 1][0] <= gap ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(''), e = pts.at(-1);
  return `<div class="chart line" data-unit="${unit}" data-pts='${JSON.stringify(pts.map(p => [+x(p[0]).toFixed(1), +y(p[1]).toFixed(1), clock(p[0]), p[1]]))}'><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(name)}">${g}<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><line class="cross grid" y1="${T}" y2="${h - B}" hidden/><circle class="dot" r="4.5" cx="${x(e[0])}" cy="${y(e[1])}" fill="${color}" stroke="var(--card)" stroke-width="2"/><rect class="hit" x="${L}" y="0" width="${w - L}" height="${h}"/></svg></div>` + table('Time', unit, pts.map(p => [clock(p[0]), p[1]]));
}
const STAGE = ['Awake', 'Light', 'Deep', 'REM'], LANE = [0, 2, 3, 1];
function sleepChart(s) {
  const w = 480, h = 168, L = 52, t0 = s.start || s.stages[0].t, end = s.end || s.stages.at(-1).t + s.stages.at(-1).min * 60, x = t => L + (w - L) * Math.min(1, Math.max(0, (t - t0) / (end - t0 || 1)));
  const lab = STAGE.map((n, i) => `<text x="${L - 8}" y="${LANE[i] * 34 + 25}" text-anchor="end">${n}</text><line class="grid" x1="${L}" x2="${w}" y1="${LANE[i] * 34 + 36.5}" y2="${LANE[i] * 34 + 36.5}"/>`).join('');
  return `<div class="chart"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Sleep stages through the night">${lab}${s.stages.filter(p => STAGE[p.type]).map(p => `<g class="bar" data-tip="${STAGE[p.type]} ${at(p.t)}, ${p.min} min"><rect class="mark" x="${x(p.t)}" y="${LANE[p.type] * 34 + 10}" width="${Math.max(2, x(p.t + p.min * 60) - x(p.t) - 1)}" height="20" rx="4" fill="var(--sleep)"/></g>`).join('')}<text x="${L}" y="${h - 6}">${at(t0)}</text><text x="${w}" y="${h - 6}" text-anchor="end">${at(end)}</text></svg></div>` + table('Stage', 'min', [['Deep', s.deep], ['Light', s.light], ['REM', s.rem], ['Awake', s.awake]]);
}
const tip = $('#tip'), showTip = (t, x, y) => { tip.textContent = t; tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.min(innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + 'px'; tip.style.top = Math.max(8, y - r.height - 14) + 'px'; };
document.addEventListener('pointermove', e => {
  const b = e.target.closest?.('[data-tip]'), l = e.target.closest?.('.line'); $$('.cross').forEach(c => c.setAttribute('hidden', ''));
  if (b) return showTip(b.dataset.tip, e.clientX, e.clientY);
  if (l && e.target.closest('svg')) {
    const s = $('svg', l), r = s.getBoundingClientRect(), k = 480 / r.width, px = (e.clientX - r.left) * k, p = JSON.parse(l.dataset.pts).reduce((a, c) => Math.abs(c[0] - px) < Math.abs(a[0] - px) ? c : a), c = $('.cross', l), d = $('.dot', l);
    c.removeAttribute('hidden'); c.setAttribute('x1', p[0]); c.setAttribute('x2', p[0]); d.setAttribute('cx', p[0]); d.setAttribute('cy', p[1]); return showTip(`${p[2]}: ${p[3]} ${l.dataset.unit}`, r.left + p[0] / k, r.top + p[1] / k);
  }
  tip.hidden = true;
});

/* ---------- pages ---------- */
const connectHelp = () => S.connected ? '' : `<div class="help"><h2>Connect your watch</h2><ol class="dim"><li>Force stop the NoiseFit app on your phone. The watch talks to one device at a time.</li><li>Wake the watch and keep it near this Mac.</li><li>If it is not found in a minute, restart the watch once.</li></ol></div>`;
const lastOf = k => { for (const d of days().reverse()) if (HIST[d][k]) return [d, HIST[d][k]]; return [null, null]; };
function home() {
  const L = S.live || {}, st = stepsOn(S.today), hd = HIST[S.today] || {}, [sd, sl] = lastOf('sleep'), night = sl?.at(-1), hp = merged(hd, 'heart', 30, 220), op = merged(hd, 'spo2', 70, 100), sp = merged(hd, 'stress', 1, 100);
  const tile = (n, c, v, u, note) => `<div class="card tile"><span class="key" style="--c:var(--${c})"><i></i>${n}</span><b>${v ?? '–'} ${v != null && u ? `<small>${u}</small>` : ''}</b><small>${v == null ? 'No reading yet' : note || ''}</small></div>`;
  const live = L.heart > 0 ? L.heart : null, pick = (a, p) => a > 0 ? a : p.at(-1)?.[1];
  return `<div class="head"><h1>Today</h1><span class="dim">${label(S.today, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>${connectHelp()}
  <div class="today"><div class="card hero"><span class="key" style="--c:var(--steps)"><i></i>Steps</span><div><b>${st == null ? '–' : n0(st)}</b><p class="dim" style="margin-top:8px">${st == null ? 'Steps appear here after the first sync' : st >= goal ? `Goal of ${n0(goal)} reached` : `${n0(goal - st)} to go to ${n0(goal)}`}</p></div><div class="meter" role="img" aria-label="Steps towards goal"><i style="width:${Math.min(100, (st || 0) / goal * 100)}%"></i></div></div>
  <div class="tiles">${tile('Heart rate', 'heart', live ?? hp.at(-1)?.[1], 'bpm', live ? 'Live' : hp.length ? 'At ' + clock(hp.at(-1)[0]) : '')}${tile('Blood oxygen', 'spo2', pick(L.spo2, op), '%', 'Latest reading')}${tile('Stress', 'stress', pick(L.stress, sp), '', 'Latest reading, 1 to 100')}${tile('Sleep', 'sleep', night && hrs(night.minutes), '', night && label(sd))}</div></div>
  <section><div class="head"><h2>Last 7 days</h2><button class="btn" data-go="fitness">Open fitness</button></div><div class="card">${week()}</div></section>
  <section><div class="make"><div><h2>Make a watch face</h2><p class="dim">Your photo or a background, your text, on your watch.</p></div><button class="btn go" data-new>Create watch face</button></div></section>`;
}
function week() {
  const r = [...Array(7)].map((_, i) => shift(S.today, i - 6)).map(d => ({ k: label(d, { weekday: 'short' }), tip: label(d), v: stepsOn(d), show: 1 }));
  return r.some(x => x.v != null) ? bars(r, 'var(--steps)', 'steps', { goal, wide: 1, label: 'Steps in the last 7 days', col: 'Day' }) : `<p class="empty">No steps have been read from the watch yet.</p>`;
}
function fitness() {
  day ??= days().includes(S.today) ? S.today : days().at(-1) || S.today; const h = HIST[day] || {}, none = t => `<p class="empty">${t}</p>`;
  const card = (n, c, big, body) => `<article class="card"><span class="key" style="--c:var(--${c})"><i></i>${n}</span>${big ? `<h2 style="margin-top:8px;font-size:24px">${big}</h2>` : ''}${body}</article>`;
  const hh = h.daily && hourly(h.daily.steps, h.daily.steps_every), hp = merged(h, 'heart', 30, 220), op = merged(h, 'spo2', 70, 100), sp = merged(h, 'stress', 1, 100), avg = p => Math.round(sum(p.map(x => x[1])) / p.length), rng = p => `${Math.min(...p.map(x => x[1]))} to ${Math.max(...p.map(x => x[1]))}`;
  return `<div class="head"><h1>Fitness</h1><div class="row"><button class="round" data-day="-1" aria-label="Previous day">${ic('back')}</button><strong style="min-width:110px;text-align:center">${day === S.today ? 'Today' : label(day)}</strong><button class="round" data-day="1" aria-label="Next day" ${day >= S.today ? 'disabled' : ''}>${ic('next')}</button></div></div>${connectHelp()}
  <div class="charts">${card('Steps', 'steps', h.daily && `${n0(stepsOn(day))} steps`, hh ? bars(hh.map((v, i) => ({ k: String(i), tip: clock(i * 60), v, show: i % 6 === 0 })), 'var(--steps)', 'steps', { label: 'Steps per hour' }) + `<p class="small dim" style="margin-top:10px">${n0(sum(h.daily.distance))} m walked, ${n0(sum(h.daily.calories))} kcal</p>` : none('No steps stored for this day.'))}
  ${card('Heart rate', 'heart', hp.length && `${avg(hp)} bpm average`, hp.length ? lineChart(hp, 'var(--heart)', 'bpm', 'Heart rate through the day') + `<p class="small dim" style="margin-top:10px">${rng(hp)} bpm${h.heart.rest ? `, resting ${h.heart.rest}` : ''}</p>` : none('No heart rate stored for this day. Automatic measuring is under Device.'))}
  ${card('Blood oxygen', 'spo2', op.length && `${avg(op)}% average`, op.length ? lineChart(op, 'var(--spo2)', '%', 'Blood oxygen through the day') : none('No blood oxygen stored for this day.'))}
  ${card('Stress', 'stress', sp.length && `${avg(sp)} average`, sp.length ? lineChart(sp, 'var(--stress)', 'of 100', 'Stress through the day') : none('No stress readings stored for this day.'))}
  ${h.sleep?.length ? h.sleep.map(s => card(s.night ? 'Night sleep' : 'Nap', 'sleep', hrs(s.minutes) + (s.score ? `, score ${s.score}` : ''), s.stages.length ? sleepChart(s) : none('The watch did not store sleep stages.'))).join('') : card('Sleep', 'sleep', '', none('No sleep stored for this day. Wear the watch overnight.'))}</div>
  <p class="small dim" style="margin-top:18px">Readings from a wrist watch are for general wellness, not for medical decisions.</p>`;
}
function challenges() {
  const ds = days().filter(d => stepsOn(d) != null), wk = [...Array(7)].map((_, i) => shift(S.today, i - 6)), tot = sum(wk.map(d => stepsOn(d) || 0)), best = ds.reduce((a, d) => stepsOn(d) > (a ? stepsOn(a) : 0) ? d : a, null);
  let run = 0; for (let d = (stepsOn(S.today) || 0) >= goal ? S.today : shift(S.today, -1); (stepsOn(d) || 0) >= goal; d = shift(d, -1)) run++;
  const c = (t, v, max, note) => `<article class="card set"><div class="row between"><h2>${t}</h2><strong>${n0(v)} / ${n0(max)}</strong></div><div class="meter"><i style="width:${Math.min(100, v / max * 100)}%"></i></div><p class="dim small">${note}</p></article>`;
  return `<div class="head"><h1>Challenges</h1></div><div class="card row between"><label class="row" for="goal"><h2>Daily step goal</h2></label><div class="row"><input type="number" id="goal" min="1000" max="50000" step="500" value="${goal}" style="width:120px"><button class="btn" data-goal>Save goal</button></div></div>
  <div class="cols" style="margin-top:14px">${c('Today', stepsOn(S.today) || 0, goal, 'Reach your daily goal.')}${c('Week total', tot, goal * 7, 'Seven days of your goal, counted over the last 7 days.')}${c('Five-day streak', Math.min(run, 5), 5, run ? `You are on a ${run}-day run.` : 'Reach the goal five days in a row.')}${c('10,000 day', Math.min(10000, best ? stepsOn(best) : 0), 10000, best ? `Best so far: ${n0(stepsOn(best))} on ${label(best)}.` : 'Your best day will show here.')}</div>
  <p class="small dim" style="margin-top:18px">Challenges use only the days stored on this Mac. Your goal is kept here and is not sent to the watch.</p>`;
}
const all = () => [...SAVED, ...READY, ...EARLIER], find = id => all().find(f => f.id === id);
const pic = (f, tag = 'button', x = '') => `<${tag} class="watch" ${x} data-face="${esc(f.id)}" aria-label="${esc(f.name)}"></${tag}>`;
function faces() {
  const cats = ['All', 'Analog', 'Live data', 'Digital', 'Favourites', 'Earlier'], list = cat === 'Favourites' ? [...READY, ...EARLIER].filter(f => fav.includes(f.id)) : cat === 'Earlier' ? EARLIER : READY.filter(f => cat === 'All' || f.cat === cat);
  return `<div class="head"><h1>Watchfaces</h1></div><div class="flow" id="flow">${FEATURED.map((f, i) => pic(f, 'button', `data-i="${i}"`)).join('')}</div><div class="under"><button class="round" data-flow="-1" aria-label="Previous face">${ic('back')}</button><h2 id="fname"></h2><button class="round" data-flow="1" aria-label="Next face">${ic('next')}</button></div>
  <div class="make"><div><h2>Create your own watch face</h2><p class="dim">Hands or digits, any dial or photo, with your steps, heart rate and battery.</p></div><div class="row"><button class="btn go" data-new="analog">Analog</button><button class="btn go" data-new="digital">Digital</button><button class="btn" data-new="photo">From a photo</button></div></div>
  <section><div class="head"><h2>Your collection</h2></div>${SAVED.length ? `<div class="grid" style="margin-top:0">${SAVED.map(f => `<div class="item">${pic(f)}<div class="row"><b>${esc(f.name)}</b><button class="ico" data-del="${esc(f.id)}" aria-label="Delete ${esc(f.name)}">${ic('bin')}</button></div></div>`).join('')}</div>` : `<p class="dim">Faces you save in the editor stay here.</p>`}</section>
  <section><div class="head"><h2>Ready faces</h2></div><div class="chips">${cats.map(c => `<button class="chip" data-cat="${c}" aria-pressed="${c === cat}">${c}</button>`).join('')}</div><div class="grid">${list.map(f => `<div class="item">${pic(f)}<div class="row"><b>${esc(f.name)}</b><button class="ico" data-fav="${f.id}" aria-pressed="${fav.includes(f.id)}" aria-label="Favourite ${esc(f.name)}">${ic('heart')}</button></div></div>`).join('')}</div>${list.length ? '' : '<p class="dim">Tap a heart to keep a face here.</p>'}</section>`;
}
const SHOWN = new Date(2026, 0, 7, 10, 9, 36);
const paint = () => $$('[data-face]').forEach(e => { const f = find(e.dataset.face); if (f) e.replaceChildren(draw(f, SHOWN)); });
function spin() {
  $$('#flow .watch').forEach((e, i) => { const k = i - flow, a = Math.abs(k); e.style.transform = `translateX(${k * 104}px) translateZ(${-a * 130}px) rotateY(${Math.max(-1, Math.min(1, k)) * -38}deg)`; e.style.zIndex = 20 - a; e.style.opacity = a > 3 ? 0 : 1; e.tabIndex = k ? -1 : 0; });
  const t = $('#fname'); if (t) t.textContent = FEATURED[flow].name;
}
const RNAME = { sedentary: ['Move', 'Reminds you to get up'], drink: ['Drink water', 'Reminds you to have a glass'], wash: ['Wash hands', 'Reminds you through the day'] };
const sw = (n, on, l) => `<input type="checkbox" class="sw" name="${n}" ${on ? 'checked' : ''} aria-label="${l}">`;
function alarmRow(a) { return `<div class="set" data-alarm data-label="${a.label || 0}"><div class="row between"><input type="time" name="time" value="${a.time}" aria-label="Alarm time">${sw('on', a.on, 'Alarm on')}</div><input type="text" name="name" maxlength="20" placeholder="Name" value="${esc(a.name)}" aria-label="Alarm name"><div class="row between"><div class="days" role="group" aria-label="Repeat on">${[...'MTWTFSS'].map((d, i) => `<button type="button" data-bit="${i}" aria-pressed="${!!(a.days >> i & 1)}" aria-label="${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]}">${d}</button>`).join('')}</div><button type="button" class="ico" data-rm aria-label="Remove alarm">${ic('bin')}</button></div></div>`; }
let picks = null;
function panelCard() {
  const p = S.panel || { options: [], on_watch: [] }, off = S.connected ? '' : 'disabled', on = picks || p.on_watch.filter(x => p.options.includes(x)), mine = p.on_watch.some(x => p.options.includes(x));
  return `<div class="card set"><h2>Computer panel</h2><p class="dim">Your own buttons on the watch, up to 5. They take the place of its quick replies, and your normal replies are kept on this Mac.</p><div class="chips" style="flex-wrap:wrap" role="group" aria-label="Panel buttons">${p.options.map(o => `<button class="chip" ${on.includes(o) ? '' : 'style="background:var(--raise)"'} data-panel="${esc(o)}" aria-pressed="${on.includes(o)}">${esc(o)}</button>`).join('')}</div><div class="row"><button class="btn" data-panelsave ${off}>Save buttons</button><button class="btn go" data-panelshow="call" ${off}>Show on the watch</button></div><label class="row between"><span>Open again after each choice</span><input type="checkbox" class="sw" id="again" ${p.again ? 'checked' : ''}></label><div class="row between"><span class="dim">${p.last ? `Last chosen: ${esc(p.last)}` : 'Nothing chosen yet'}</span>${mine ? `<button class="btn" data-panelback ${off}>Restore my replies</button>` : ''}</div></div>`;
}
const TOUCH = { count: 'Only count touches', play: 'Play or pause', slide: 'Next slide', screenshot: 'Take a screenshot', shortcut: 'Run a shortcut' }; let CUTS = null;
function touchCard() {
  const t = S.touch || {}, off = S.connected ? '' : 'disabled';
  return `<div class="card set"><h2>Touch remote</h2><p class="dim">Opens the photo screen on the watch. Every touch there runs one action on this Mac.</p><label class="row between"><span>A touch will</span><select id="touch">${Object.entries(TOUCH).map(([k, n]) => `<option value="${k}" ${k === t.action ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${t.action === 'shortcut' || CUTS ? `<label class="row between"><span>Shortcut</span><select id="cut"><option value="">Choose</option>${(CUTS || [t.shortcut]).map(c => `<option ${c === t.shortcut ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}<div class="row between"><button class="btn ${t.open ? '' : 'go'}" data-touch="${t.open ? '' : 1}" ${off}>${t.open ? 'Close on the watch' : 'Open on the watch'}</button><span class="dim">${t.count ? `${t.count} touches` : 'No touches yet'}</span></div>${t.error ? `<p style="color:var(--bad)">${esc(t.error)}</p>` : ''}</div>`;
}
const LOGSAY = { idle: 'Saves the log the watch keeps about itself. It stays on this Mac.', reading: 'Reading the log…', done: 'Saved', partial: 'Saved, but the watch stopped before the end', empty: 'The watch says its log is empty.', silent: 'The watch did not send a log.', failed: 'The log could not be read' };
function activityCard() {
  const a = S.activity || [];
  return `<div class="card set"><div><h2>Live activity</h2><p class="dim small">What the watch reports, as it happens.</p></div>${a.length ? `<ul class="feed">${a.slice(0, 10).map(x => `<li><time class="dim">${new Date(x.at * 1000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</time><span>${esc(x.text)}</span></li>`).join('')}</ul>` : '<p class="dim">Nothing yet. Tap a button on the watch or start a sync.</p>'}</div>`;
}
function aboutCard() {
  const i = S.info || {}, d = S.devlog || { stage: 'idle' }, rows = [['Model', i.model], ['Firmware', i.firmware], ['Equipment number', i.equipment]].filter(r => r[1]);
  return `<div class="card set"><h2>About the watch</h2>${rows.length ? `<dl class="facts">${rows.map(([k, v]) => `<div><dt class="dim">${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '<p class="dim">Shows up when the watch is connected.</p>'}<p class="dim small" role="status">${LOGSAY[d.stage]}${d.bytes ? `, ${n0(d.bytes)} bytes` : ''}${d.file ? ` in data/device_logs/${esc(d.file)}` : ''}${d.error ? `: ${esc(d.error)}` : ''}</p><button class="btn" data-devlog ${S.connected && d.stage !== 'reading' ? '' : 'disabled'}>Save watch log</button></div>`;
}
function device() {
  const b = S.battery, wait = `<p class="dim">${S.connected ? 'Reading from the watch…' : 'Shows up when the watch is connected.'}</p>`;
  return `<div class="head"><h1>Device</h1></div>${connectHelp()}<div class="cols"><div class="card set"><div class="row between"><div><h2>ColorFit Loop</h2><p class="dim">${esc(S.status)}${S.info?.firmware ? `, firmware ${esc(S.info.firmware)}` : ''}</p></div><b style="font-size:28px">${b ? b.level + '%' : ''}</b></div><p class="dim small">${S.synced_at ? 'Last sync ' + at(S.synced_at) : 'Not synced yet'}</p><div class="row"><button class="btn go" data-sync ${S.connected && !S.syncing ? '' : 'disabled'}>${S.syncing ? 'Syncing…' : 'Sync now'}</button><button class="btn" data-clock ${S.connected ? '' : 'disabled'}>Set time from Mac</button></div></div>
  <div class="card set"><h2>Mac remote</h2><p class="dim">Open Music on the watch to play, pause and skip on this Mac. The + and − buttons change volume. Start Find Phone on the watch to switch them to brightness and back.</p></div>
  ${activityCard()}
  ${aboutCard()}
  ${panelCard()}
  ${touchCard()}
  <form class="card set" data-form="heart"><h2>Heart rate</h2>${S.heart ? `<label class="row between"><span>Measure automatically</span>${sw('on', S.heart.on, 'Measure automatically')}</label><label class="row between"><span>High heart rate alert</span>${sw('warn', S.heart.warn, 'High heart rate alert')}</label><label class="row between"><span>Alert above (bpm)</span><input type="number" name="limit" min="100" max="200" value="${S.heart.limit || 150}" style="width:100px"></label><button class="btn">Save heart rate</button>` : wait}</form>
  <div class="card"><h2 style="margin-bottom:18px">Reminders</h2>${Object.keys(RNAME).some(k => S.reminders?.[k]) ? Object.entries(RNAME).filter(([k]) => S.reminders[k]).map(([k, [t, s]]) => { const r = S.reminders[k]; return `<form class="set" data-form="${k}"><div class="row between"><div><strong>${t}</strong><p class="dim small">${s}</p></div>${sw('on', r.on, t + ' reminder')}</div><div class="times"><input type="time" name="start" value="${r.start}" aria-label="From"><span class="dim">to</span><input type="time" name="end" value="${r.end}" aria-label="Until"></div><div class="row between"><select name="every" aria-label="How often">${[...new Set([30, 60, 90, 120, r.every])].sort((a, c) => a - c).map(m => `<option value="${m}" ${m === r.every ? 'selected' : ''}>Every ${m} min</option>`).join('')}</select><button class="btn">Save</button></div></form>`; }).join('') : wait}</div>
  <div class="card"><h2 style="margin-bottom:18px">Alarms</h2>${S.alarms ? `<div class="list" id="alarms">${S.alarms.map(alarmRow).join('')}</div>${S.alarms.length ? '' : '<p class="dim" id="noalarm">No alarms on the watch.</p>'}<div class="row" style="margin-top:20px"><button class="btn" data-addalarm>Add alarm</button><button class="btn go" data-savealarms>Save alarms</button></div>` : wait}</div></div>`;
}

/* ---------- editor ---------- */
let part = 'Background', timer;
const range = (n, k, a, b, s = 1, u = '') => `<label class="field"><span class="row between">${n}<output class="dim">${ed[k]}${u}</output></span><input type="range" data-k="${k}" data-u="${u}" min="${a}" max="${b}" step="${s}" value="${ed[k]}"></label>`;
const choice = (n, k, o) => `<fieldset><legend>${n}</legend><div class="chips" role="radiogroup" aria-label="${n}" style="flex-wrap:wrap">${Object.entries(o).map(([v, l]) => `<button type="button" class="chip" role="radio" data-pick="${k}" data-v="${v}" aria-checked="${String(ed[k]) === v}">${l}</button>`).join('')}</div></fieldset>`;
const colour = (k, l) => `<label class="row"><input type="color" data-k="${k}" value="${ed[k]}">${l}</label>`;
const flip = (k, l) => `<label class="row between"><span>${l}</span><input type="checkbox" class="sw" data-k="${k}" ${ed[k] ? 'checked' : ''}></label>`;
const words = (n = 10) => `<label class="field"><span>Your text</span><input type="text" data-k="text" maxlength="${n}" value="${esc(ed.text)}" placeholder="LOOP"></label>`;
/* options shown as small pictures of this very face */
const looks = (n, k, o) => `<fieldset><legend>${n}</legend><div class="arts" role="radiogroup" aria-label="${n}">${Object.entries(o).map(([v, l]) => `<button type="button" role="radio" data-pick="${k}" data-v="${v}" data-look aria-checked="${String(ed[k]) === v}">${l}</button>`).join('')}</div></fieldset>`;
const EXAMPLE = '<p class="dim small">Numbers in the preview are examples. The watch shows your own.</p>';
const partsOf = d => d.pro ? ['Colours', 'Filters'] : d.kind === 'analog' ? ['Dial', 'Hands', 'Data', 'Background', 'Filters'] : ['Time', 'Data', 'Background', 'Filters'];
const PANELS = {
  Background: () => `<div class="field"><span>Your photo</span><div class="row"><label class="btn" tabindex="0">${ed.image ? 'Change photo' : 'Upload a photo'}<input type="file" accept="image/*" id="file" hidden></label>${ed.image ? '<button class="btn" data-noimg>Remove photo</button>' : ''}</div><p class="dim small">${ed.image ? 'Drag the photo on the watch to place it.' : 'It stays on this Mac. Simple pictures look sharpest on the watch.'}</p></div>${ed.image ? range('Zoom', 'zoom', 1, 3, .05) + range('Blur', 'blur', 0, 12) : ''}<div class="field"><span>Dials</span>${!ed.image && DIALS.includes(ed.art) ? colour('dial', 'Dial colour') : ''}<div class="arts" role="radiogroup" aria-label="Dials">${DIALS.map(artBtn).join('')}</div></div><div class="field"><span>Pictures</span><div class="arts" role="radiogroup" aria-label="Pictures">${Object.keys(ART).filter(k => !DIALS.includes(k)).map(artBtn).join('')}</div></div>`,
  Filters: () => `<div class="arts" role="radiogroup" aria-label="Filter">${Object.keys(TINTS).map(t => `<button role="radio" data-tint="${t}" aria-checked="${ed.tint === t}">${t}</button>`).join('')}</div>${ed.tint === 'None' ? '' : range('Intensity', 'strength', 0, 100, 1, '%')}${range('Darken', 'dim', 0, 80, 1, '%')}`,
  Colours: () => `<div class="row" style="gap:24px">${ed.pro === 'fieldlcd' ? '' : colour('color', 'Main colour')}${colour('accent', 'Highlight colour')}</div>${words()}<p class="dim small">This face has a fixed layout.</p>${EXAMPLE}`,
  Dial: () => `<div class="row" style="gap:24px">${!ed.image && DIALS.includes(ed.art) ? colour('dial', 'Dial') : ''}${colour('color', 'Hands and markers')}${colour('accent', 'Highlight')}</div>${looks('Shape', 'shape', SHAPES)}${looks('Markers', 'marks', MARKS)}${ed.marks === 'arabic' || ed.marks === 'roman' ? choice('Font', 'font', FONTS) : ''}`,
  Hands: () => `${looks('Style', 'hands', HANDS)}${flip('sweep', 'Second hand')}`,
  Data: () => ed.kind === 'analog' ? `<div class="slots">${Object.entries(SLOTS).map(([s, l]) => `<label class="field"><span>${l}</span><select data-k="${s}">${Object.entries(DATA).map(([k, [n]]) => `<option value="${k}" ${ed[s] === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`).join('')}</div>${Object.keys(SLOTS).some(s => ed[s] === 'text') ? words() : ''}${looks('Frame', 'frame', FRAMES)}${choice('Font', 'font', FONTS)}${EXAMPLE}`
    : `${flip('date', 'Day and date')}${flip('steps', 'Steps')}${flip('heart', 'Heart rate')}${flip('battery', 'Battery')}${flip('ampm', 'AM / PM')}${choice('Seconds', 'seconds', { off: 'Off', digits: 'Digits', ticks: 'Tick bars' })}${words(16)}${EXAMPLE}`,
  Time: () => `<div class="row" style="gap:24px">${colour('color', 'Time')}${colour('accent', 'Details')}</div>${looks('Placement', 'place', PLACES)}${choice('Font', 'font', FONTS)}${choice('Weight', 'weight', { 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold' })}${range('Time size', 'size', 36, 104, 2)}`,
};
const artBtn = k => `<button role="radio" data-art="${k}" aria-checked="${!ed.image && ed.art === k}">${ART[k][0]}</button>`;
function editor() {
  return `<div class="head"><div class="row"><button class="round" data-back aria-label="Back to watchfaces">${ic('back')}</button><h1>Studio</h1></div>${ed.pro ? '' : `<div class="seg" role="radiogroup" aria-label="Kind of face">${[['analog', 'Analog'], ['digital', 'Digital']].map(([v, l]) => `<button role="radio" data-pick="kind" data-v="${v}" aria-checked="${ed.kind === v}">${l}</button>`).join('')}</div>`}</div><div class="editor"><div class="stage ${ed.image ? 'pan' : ''}"><div class="watch" id="big"></div><input type="text" data-k="name" maxlength="40" value="${esc(ed.name)}" aria-label="Face name" style="text-align:center;width:256px"><div class="acts"><button class="btn go" data-load>Load to watch</button><button class="btn" data-save>Save</button><button class="btn" data-undo ${past.length ? '' : 'disabled'}>Undo</button>${ed.pro ? '' : '<button class="btn" data-shuffle>Surprise me</button>'}</div></div><div style="min-width:0"><div class="chips" role="tablist">${partsOf(ed).map(p => `<button class="chip" role="tab" data-part="${p}" aria-selected="${p === part}">${p}</button>`).join('')}</div><div class="panel">${PANELS[part]()}</div></div></div>`;
}
/* undo: one step per change, a dragged slider counts once */
let past = [], now = null, stamp = 0;
function track() {
  const j = JSON.stringify(ed); if (now === null || j === now) { now = j; return; }
  if (Date.now() - stamp > 600) { past.push(now); if (past.length > 40) past.shift(); }
  stamp = Date.now(); now = j; const b = $('[data-undo]'); if (b) b.disabled = false;
}
let parts; const big = () => { const b = $('#big'); if (b && ed) b.replaceChildren(draw(ed, new Date(), parts)); }, redo = () => { track(); parts = compose(ed); big(); };
function thumbs() {
  $$('[data-art]').forEach(b => { const k = cv(120, 142); k.getContext('2d').drawImage(background({ ...BLANK, dial: ed.dial, art: b.dataset.art }), 0, 0, 120, 142); b.prepend(k); });
  $$('[data-look]').forEach(b => { const k = cv(120, 142); k.getContext('2d').drawImage(draw({ ...ed, [b.dataset.pick]: b.dataset.v }, SHOWN), 0, 0, 120, 142); b.prepend(k); });
  $$('[data-tint]').forEach(b => { const k = cv(120, 142); k.getContext('2d').drawImage(background({ ...ed, tint: b.dataset.tint, strength: ed.strength || 50 }), 0, 0, 120, 142); b.prepend(k); });
}
function open(f, saved) { ed = { ...BLANK, ...structuredClone(f), id: saved ? f.id : 'f' + Date.now().toString(36), name: f.name || 'My face' }; part = partsOf(ed)[0]; past = []; now = null; dirty = false; tab = 'faces'; render(true); }
async function save() { await api('faces/save', ed); SAVED = await api('faces'); dirty = false; }
async function leave() { if (ed && dirty && !await ask('Leave the editor?', 'Changes you have not saved will be lost.', 'Leave', 'Keep editing')) return false; if (setDirty && tab === 'device' && !await ask('Leave this page?', 'Settings you have not saved will be lost.', 'Leave', 'Stay')) return false; ed = null; dirty = setDirty = false; return true; }
async function load(btn) {
  let info, p; if (!await attempt(btn, async () => { p = payload(ed); info = await api('face/check', p); })) return;
  const min = Math.max(1, Math.round(info.bytes / 275 / 60)); const less = info.colors ? ` To fit, the background is reduced to ${info.colors} colours; more blur keeps it smoother.` : '';
  if (!S.connected) return ask('The watch is not connected', `This face is ready (${n0(info.bytes / 1024)} KB). Save it and load it once the watch shows as connected.${less}`, 'OK', 'Close');
  if (await ask(`Load “${ed.name}”?`, `${n0(info.bytes / 1024)} KB, from a few seconds up to about ${min} minutes, depending on the connection. Keep the watch near the Mac. The screen may stay blank until it is done.${less}`, 'Load to watch')) await attempt(btn, async () => { await save(); await api('face/install', p); poll(); });
}

/* ---------- shell ---------- */
function render(scroll) {
  $('.tabs').innerHTML = Object.entries(TABS).map(([k, [n, i]]) => `<button data-go="${k}" ${k === tab ? 'aria-current="page"' : ''}>${ic(i)}${n}</button>`).join('');
  $('#page').innerHTML = ed ? editor() : { home, fitness, challenges, faces, device }[tab](); document.title = `${ed ? 'Studio' : TABS[tab][0]} · Loop Studio`;
  if (ed) { redo(); thumbs(); } else if (tab === 'faces') { paint(); spin(); }
  if (scroll) scrollTo(0, 0); sig = signature();
}
const signature = () => JSON.stringify(tab === 'faces' ? 0 : [S.connected, S.live, S.battery, S.synced_at, S.syncing, S.status, tab === 'device' && [S.reminders, S.alarms, S.heart, S.touch, S.panel, S.activity, S.devlog, S.info], S.today]);
let seen;
async function poll() {
  try { S = await api('state'); } catch { S = { ...S, connected: false, status: 'Studio is not running' }; }
  if (S.synced_at !== lastSync) { lastSync = S.synced_at; HIST = await api('history').catch(() => HIST); sig = ''; }
  const l = $('#link'); l.className = 'link' + (S.connected ? ' on' : ''); $('span', l).textContent = S.connected ? (S.syncing ? 'Syncing' : 'Connected') + (S.battery ? `, ${S.battery.level}%` : '') : S.status;
  const j = S.job, box = $('#job'), run = j && ['waiting', 'sending'].includes(j.stage), key = j && j.name + j.stage;
  if (run) { box.hidden = false; box.innerHTML = `<div class="row between"><strong>Loading ${esc(j.name)}</strong><span>${j.pct}%</span></div><div class="meter"><i style="width:${j.pct}%"></i></div>`; }
  else { box.hidden = true; if (j && seen && seen !== key) toast(j.stage === 'done' ? `${j.name} was sent to the watch` : j.error || 'The watch did not accept the face'); }
  seen = key;
  const busy = ed || (tab === 'device' && (setDirty || $('#page').contains(document.activeElement) && document.activeElement.matches('input,select'))) || document.activeElement?.id === 'goal' || $('#page details[open]');
  if (!busy && sig !== signature()) render();
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (b.id === 'link') { if (await leave()) { tab = 'device'; render(true); } }
  else if (d.go) { if (await leave()) { tab = d.go; day = null; render(true); } }
  else if (d.new) { open({ ...BLANK, name: 'My face', ...(d.new === 'analog' ? { kind: 'analog', art: 'sunray', color: '#f4f0e4', accent: '#ff8040', right: 'date', frame: 'window' } : {}) }); if (d.new === 'photo') { part = 'Background'; render(true); } }
  else if (d.i && +d.i !== flow) { flow = +d.i; spin(); }
  else if (d.face) open(find(d.face), SAVED.some(f => f.id === d.face));
  else if (d.flow) { flow = Math.max(0, Math.min(FEATURED.length - 1, flow + +d.flow)); spin(); }
  else if (d.cat) { cat = d.cat; const y = scrollY; render(); scrollTo(0, y); }
  else if (d.fav) { fav = fav.includes(d.fav) ? fav.filter(x => x !== d.fav) : [...fav, d.fav]; store.set('fav', fav); const y = scrollY; render(); scrollTo(0, y); }
  else if (d.del) { if (await ask('Delete this face?', 'It is removed from your collection on this Mac, not from the watch.', 'Delete')) await attempt(b, async () => { await api('faces/delete', { id: d.del }); SAVED = await api('faces'); render(); }); }
  else if (d.day) { day = shift(day, +d.day); render(); }
  else if ('goal' in d) { const v = +$('#goal').value; if (v >= 1000 && v <= 50000) { goal = v; store.set('goal', v); render(); toast('Goal saved'); } else toast('Choose a goal from 1,000 to 50,000'); }
  else if ('sync' in d) { await attempt(b, () => api('sync', {})); poll(); }
  else if (d.panel) { const cur = picks || (S.panel.on_watch || []).filter(x => S.panel.options.includes(x)); picks = cur.includes(d.panel) ? cur.filter(x => x !== d.panel) : [...cur, d.panel]; if (picks.length > 5) { picks.pop(); toast('Choose up to 5 buttons'); } const y = scrollY; render(); scrollTo(0, y); }
  else if ('panelsave' in d) { if (await attempt(b, () => api('panel', { buttons: picks || S.panel.on_watch }), 'Buttons saved on the watch')) { picks = null; poll(); } }
  else if (d.panelshow) attempt(b, () => api('panel', { show: d.panelshow }));
  else if ('panelback' in d) { if (await attempt(b, () => api('panel', { restore: true }), 'Your replies are back')) { picks = null; poll(); } }
  else if ('touch' in d) { await attempt(b, () => api('touch', { open: !!d.touch })); poll(); }
  else if ('devlog' in d) { await attempt(b, () => api('devlog', {})); poll(); }
  else if ('clock' in d) attempt(b, () => api('clock', {}), 'Time sent to the watch');
  else if ('back' in d) { if (await leave()) render(true); }
  else if (d.part) { part = d.part; render(); }
  else if (d.art || d.tint || d.pick || 'noimg' in d) { dirty = true; if (d.art) ed.art = d.art, ed.image = null; else if (d.tint) ed.tint = d.tint; else if (d.pick) ed[d.pick] = d.pick === 'weight' ? +d.v : d.v; else ed.image = null; if (!partsOf(ed).includes(part)) part = partsOf(ed)[0]; stamp = 0; const y = scrollY; render(); scrollTo(0, y); }
  else if ('undo' in d) { if (past.length) { ed = JSON.parse(past.pop()); now = JSON.stringify(ed); dirty = true; if (!partsOf(ed).includes(part)) part = partsOf(ed)[0]; const y = scrollY; render(); scrollTo(0, y); } }
  else if ('shuffle' in d) { shuffle(ed); dirty = true; stamp = 0; const y = scrollY; render(); scrollTo(0, y); }
  else if ('save' in d) attempt(b, save, 'Saved to your collection');
  else if ('load' in d) load(b);
  else if (d.bit) { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); setDirty = true; }
  else if ('rm' in d) { b.closest('[data-alarm]').remove(); setDirty = true; }
  else if ('addalarm' in d) { if ($$('[data-alarm]').length >= S.alarm_max) return toast(`The watch holds ${S.alarm_max} alarms`); $('#noalarm')?.remove(); $('#alarms').insertAdjacentHTML('beforeend', alarmRow({ time: '07:00', days: 31, on: true, name: '' })); setDirty = true; }
  else if ('savealarms' in d) { const alarms = $$('[data-alarm]').map(a => ({ time: $('[name=time]', a).value, on: $('[name=on]', a).checked, name: $('[name=name]', a).value, label: +a.dataset.label, days: sum($$('[data-bit]', a).map(x => x.getAttribute('aria-pressed') === 'true' ? 1 << x.dataset.bit : 0)) })); if (await attempt(b, () => api('alarms', { alarms }), 'Alarms saved')) { setDirty = false; await poll(); render(); } }
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); const n = f.dataset.form, v = k => f.elements[k]?.value, on = f.elements.on.checked;
  if (await attempt($('.btn', f), () => n === 'heart' ? api('heart', { on, warn: f.elements.warn.checked, limit: v('limit') }) : api('reminder', { name: n, on, start: v('start'), end: v('end'), every: v('every') }), 'Saved on the watch')) { setDirty = false; poll(); }
});
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset.k; if (tab === 'device' && !ed && !['touch', 'cut', 'again'].includes(t.id)) setDirty = true; if (!ed || !k) return;
  if (SLOTS[k]) { Object.keys(SLOTS).forEach(q => { if (q !== k && clash(ed[q], t.value)) ed[q] = 'none'; }); ed[k] = t.value; dirty = true; stamp = 0; const y = scrollY; render(); scrollTo(0, y); return $(`select[data-k=${k}]`).focus(); }
  ed[k] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value; dirty = true; const o = t.closest('label')?.querySelector('output'); if (o) o.textContent = ed[k] + (t.dataset.u || '');
  clearTimeout(timer); timer = setTimeout(redo, 30);
});
document.addEventListener('change', async e => {
  if (e.target.id === 'again') { e.target.blur(); await attempt(null, () => api('panel', { again: e.target.checked })); return poll(); }
  if (e.target.id === 'touch' || e.target.id === 'cut') {
    const action = $('#touch').value, shortcut = $('#cut')?.value || ''; e.target.blur(); setDirty = false;
    if (action === 'shortcut') { if (!CUTS) CUTS = await api('shortcuts').catch(() => []); if (!shortcut) { S.touch.action = action; return render(); } } else CUTS = null;
    await attempt(null, () => api('touch', { action, shortcut }), 'Touch action saved'); return poll();
  }
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  await attempt(null, async () => { let im; try { im = await createImageBitmap(e.target.files[0]); } catch { throw new Error('This file is not a picture the browser can open'); } const s = Math.min(1, Math.max(480 / im.width, 568 / im.height)), k = cv(Math.round(im.width * s), Math.round(im.height * s)); k.getContext('2d').drawImage(im, 0, 0, k.width, k.height); Object.assign(ed, { image: k.toDataURL('image/jpeg', .9), zoom: 1, px: .5, py: .5, blur: 0 }); dirty = true; render(); });
});
let drag; const px = v => Math.max(0, Math.min(1, v));
document.addEventListener('pointerdown', e => { if (ed?.image && e.target.closest('#big')) { drag = [e.clientX, e.clientY, ed.px, ed.py]; e.preventDefault(); } else if (e.target.closest('#flow')) drag = [e.clientX]; });
document.addEventListener('pointermove', e => { if (drag?.length === 4 && ed) { ed.px = px(drag[2] - (e.clientX - drag[0]) / 200); ed.py = px(drag[3] - (e.clientY - drag[1]) / 200); dirty = true; redo(); } });
document.addEventListener('pointerup', e => { if (drag?.length === 1 && Math.abs(e.clientX - drag[0]) > 40) { flow = Math.max(0, Math.min(FEATURED.length - 1, flow + (e.clientX < drag[0] ? 1 : -1))); spin(); } drag = null; });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('label.btn')) $('input', e.target).click(); });
addEventListener('picture', () => { if (ed) { redo(); if (['Filters', 'Dial', 'Hands', 'Data'].includes(part)) render(); } else if (tab === 'faces') paint(); });
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
setInterval(big, 1000); setInterval(() => document.hidden || poll(), 2000);
(async () => { SAVED = await api('faces').catch(() => []); render(); poll(); })();
