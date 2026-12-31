import { predict, moments, ratio, correct } from '../js/evidence.js';
import { drawField, marker, colour, Average, scaleBar } from '../js/maps.js';
const $ = id => document.getElementById(id), D = '../data/';
const fmt = (x, d = 1) => x.toFixed(d).replace('-', '−'), g = x => x / 1000;
const host = location.hostname.match(/^(.+)\.github\.io$/), repo = host && `https://github.com/${host[1]}/${location.pathname.split('/')[1]}`;
document.querySelectorAll('[data-repo]').forEach(a => { const p = a.dataset.repo; a.href = repo ? (p ? `${repo}/blob/main/${p}` : repo) : `../../${p || 'README.md'}`; });
const [E, M, S, ST] = await Promise.all(['evidence', 'maps', 'soundings', 'states'].map(f => fetch(`${D}${f}.json`).then(r => r.json())));
const INK = '#15171a', GREY = '#767c85', PLUM = '#7b3f98';
const say = (cv, t) => { cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', t); };

/* ---------------------------------------- 1. from single days to a plume */
const avg = new Average(S), last = S.date.length - 1, starts = []; S.day.forEach((d, i) => { starts[d] ??= i; });
const end = k => starts[k + 1] ?? S.day.length;
function tiles(cv, k, turn) {
  const c = cv.getContext('2d'), W = cv.width, px = W / .61, v = S.xch4.slice(starts[k], end(k)), med = [...v].sort((a, b) => a - b)[v.length >> 1];
  c.fillStyle = '#eceae4'; c.fillRect(0, 0, W, W);
  for (let i = starts[k]; i < end(k); i++) {
    const a = turn ? S.angle[i] : 0, co = Math.cos(a), si = Math.sin(a); c.beginPath();
    for (let q = 0; q < 4; q++) { const x = S.quad[8 * i + 2 * q] / 1e4, y = S.quad[8 * i + 2 * q + 1] / 1e4; c.lineTo(W / 2 + (x * co - y * si) * px, W / 2 - (x * si + y * co) * px); }
    c.closePath(); c.fillStyle = `rgb(${colour((S.xch4[i] - med) / 30).map(Math.round)})`; c.fill(); c.strokeStyle = 'rgba(255,255,255,.8)'; c.stroke();
  }
  marker(c, W);
  const h = turn ? 0 : Math.atan2(-S.v[k], S.u[k]), x = W * .13, y = W * .87, l = W * .055; c.fillStyle = 'rgba(255,255,255,.92)'; c.beginPath(); c.arc(x, y, W * .095, 0, 7); c.fill();
  c.save(); c.translate(x, y); c.rotate(h); c.strokeStyle = c.fillStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(-l, 0); c.lineTo(l * .6, 0); c.stroke(); c.beginPath(); c.moveTo(l * 1.15, 0); c.lineTo(l * .4, -9); c.lineTo(l * .4, 9); c.fill(); c.restore();
}
function profile(f) {                                          // mean over the ten columns of the flux box, across the wind
  const p = []; for (let r = 5; r <= 55; r++) { let s = 0, n = 0; for (let x = 30; x < 40; x++) { const v = f[r * 61 + x]; if (v != null) { s += v; n++; } } p.push(n ? s / n : 0); }
  const W = 240, H = 240, x = v => 60 + Math.max(-4, Math.min(9, v)) * 18, y = i => H - 22 - i * (H - 40) / 50;
  let d = `M${x(0)} ${y(0)}`; p.forEach((v, i) => { d += `L${x(v).toFixed(1)} ${y(i).toFixed(1)}`; }); d += `L${x(0)} ${y(50)}Z`;
  $('c4').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Average methane across the plume, inside the box" style="display:block;width:100%"><rect x="1" y="${y(35)}" width="${W - 2}" height="${y(15) - y(35)}" fill="#f3eef6" stroke="${INK}" stroke-dasharray="5 4"/><path d="${d}" fill="${PLUM}" fill-opacity=".75"/><path d="M${x(0)} 12V${H - 18}" stroke="${GREY}"/><g font-size="13" fill="#5b6169" font-family="IBM Plex Sans,sans-serif"><text x="${x(0)}" y="${H - 3}" text-anchor="middle">0</text><text x="${x(6)}" y="${H - 3}" text-anchor="middle">+6 ppb</text><text x="${W - 8}" y="${y(35) + 16}" text-anchor="end">box</text></g></svg>`;
}
function show(k, day = k) {
  tiles($('c1'), day, false); tiles($('c2'), day, true); const f = avg.through(k), c = $('c3'); drawField(c, f, 6, true); scaleBar(c.getContext('2d'), c.width); profile(f);
  say($('c1'), 'Satellite measurements on one day'); say($('c2'), 'The same day turned to the wind'); say(c, 'Average map'); $('dayRange').value = k;
  $('t1').textContent = `${new Date(S.date[day] + 'T00:00Z').toLocaleDateString('en-US', { day: 'numeric', month: 'long', timeZone: 'UTC' })}. The arrow shows the wind.`;
  $('t3').textContent = k === last ? 'All 123 days. The plume is in purple.' : `First ${k + 1} of 123 days.`;
  $('t4').textContent = k === last ? `Methane across the plume, inside the box. With the wind speed this gives ${fmt(E.readings.box.observed)} Gg/yr.` : 'Methane across the plume, inside the box.';
}
$('dayRange').max = last; let timer = null; const stop = () => { clearInterval(timer); timer = null; $('play').textContent = 'Play 2021'; };
$('play').onclick = () => { if (timer) return stop(); let k = +$('dayRange').value >= last ? 0 : +$('dayRange').value; $('play').textContent = 'Pause'; timer = setInterval(() => { show(k); if (k++ >= last) stop(); }, 100); };
$('dayRange').oninput = e => { stop(); show(+e.target.value); };
show(last, S.date.reduce((m, _, k) => end(k) - starts[k] > end(m) - starts[m] ? k : m, 0));

/* ---------------------------------------- 2. two cross-sections; every ribbon is drawn to the same scale */
const B = E.rebuilt;
function cut(G, ox, e, color, title, text, tag) {
  const o = (G - B.recovered) * ox, k = 2.5, cx = 270, y0 = 238, w = v => g(v) * k, tot = w(G), x0 = cx - tot / 2, xr = x0 + w(B.recovered), xo = xr + w(o), top = 118;
  const flow = (x, wd, h, c) => { let s = ''; for (let i = 7; i < wd - 2; i += 13) s += `<path class="fl" d="M${x + i} ${y0 - 8}V${h}" stroke="#fff" stroke-opacity=".75" stroke-width="2.4" fill="none"/>`; return `<rect x="${x}" y="${h}" width="${Math.max(1, wd - 2)}" height="${y0 - h}" fill="${c}"/>${s}`; };
  const skin = x => { const u = x <= 270 ? x : 540 - x; let lo = 0, hi = 1, t = .5; for (let i = 0; i < 20; i++) { t = (lo + hi) / 2; const X = (1 - t) ** 3 * 34 + 3 * (1 - t) ** 2 * t * 110 + 3 * (1 - t) * t * t * 150 + t ** 3 * 270; if (X < u) lo = t; else hi = t; } return (1 - t) ** 3 * 238 + 3 * (1 - t) ** 2 * t * 226 + 3 * (1 - t) * t * t * 150 + t ** 3 * 146; };
  let trash = ''; for (let i = 0; i < 170; i++) { const a = (i * 97) % 380, b = (i * 53) % 76, x = 82 + a, y = 172 + b; if (y > skin(x) + 12) trash += `<rect x="${x}" y="${y}" width="${5 + i % 9}" height="${4 + i % 5}" rx="1" transform="rotate(${i * 31 % 90} ${x} ${y})" fill="${['#8c7a63', '#a08d73', '#6f6253', '#b09f86'][i % 4]}"/>`; }
  return `<article class="cut"><svg viewBox="0 0 540 330" role="img" aria-label="${title}: ${fmt(g(B.recovered))} Gg collected, ${fmt(g(o))} oxidized, ${fmt(g(e))} emitted">
  <defs><linearGradient id="s${tag}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dce9f1"/><stop offset="1" stop-color="#f6f9fa"/></linearGradient></defs>
  <rect width="540" height="262" fill="url(#s${tag})"/><path d="M0 238H540V330H0Z" fill="#b99b78"/><path d="M34 238C110 226 150 150 270 146S430 226 506 238L470 262H70Z" fill="#94816a"/>${trash}
  <path d="M34 238C110 226 150 150 270 146S430 226 506 238" fill="none" stroke="#7a9a55" stroke-width="9"/><path d="M70 262H470" stroke="#2b2f3a" stroke-width="3"/>
  ${flow(x0, w(B.recovered), 168, '#4d535c')}${flow(xr, w(o), 144, '#9aa0a8')}${flow(xo, w(e), 62, color)}
  <path d="M${xo - 9} 62L${xo + w(e) / 2 - 1} ${62 - 10 - w(e) * .28}L${xo + w(e) + 7} 62Z" fill="${color}"/>
  <path d="M${x0 + w(B.recovered) / 2} 170V128H62V96" fill="none" stroke="#4d535c" stroke-width="7" stroke-linejoin="round"/><path d="M50 96h24l-4-26h-16z" fill="#4d535c"/><path d="M62 38c9 12 11 18 8 26-2 5-14 5-16 0-3-8 2-12 8-26z" fill="#e8912d"/>
  <rect x="${x0}" y="238" width="${tot - 2}" height="14" fill="#2b2f3a"/><g font-size="14" fill="${INK}"><text x="${cx}" y="283" text-anchor="middle" font-size="17" font-weight="600">${fmt(g(G))} Gg made</text>
  <text x="84" y="84"><tspan font-weight="600">${fmt(g(B.recovered))} Gg</tspan> collected</text><text x="${Math.min(520, xo + w(e) + 14)}" y="72" text-anchor="start"><tspan font-weight="600" font-size="19">${fmt(g(e))} Gg</tspan></text><text x="${Math.min(520, xo + w(e) + 14)}" y="91">emitted</text>
  <text x="${cx}" y="306" text-anchor="middle" fill="#3f3425">${fmt(g(o))} Gg oxidized in the soil cover</text></g></svg><div><h3><i class="sw ${tag}"></i>${title}</h3><p>${text}</p></div></article>`;
}
const ce = E.ghgrp[2021].collection_efficiency * 100;
$('cuts').innerHTML = cut(B.generation_hh8, B.ox8, B.hh8, '#0072b2', 'Start from the wells: 8.4 Gg', `Equation HH-8 starts from the gas the wells collected and assumes this is ${ce.toFixed(0)}% of all the methane made. This is the number the landfill reported.`, 'lo')
  + cut(B.generation_hh6, B.ox6, B.hh6, '#d55e00', 'Start from the waste: 37.8 Gg', 'Equation HH-6 calculates methane from the decay of the buried waste, then subtracts what the wells collected.', 'hi');
$('whyText').textContent = `The widths of the columns show the amounts. Both equations would give the same amount of methane made if the wells collected ${(B.efficiency_if_hh1_is_right * 100).toFixed(0)}% rather than ${ce.toFixed(0)}%. The oxidized amounts are not in the tables I used. I found them by matching both reported results.`;

/* ---------------------------------------- 3. compare */
const sites = E.where.map(w => w[0]), df = new Set(sites).size - 1, TIE = 3, zero = E.readings.box.full.map(f => f[0]), m0 = moments(zero)[0];
const off = s => Math.abs(zero[E.where.findIndex(w => w[0] === s.site && w[1] === 2021)] - m0);
const state = { a: E.low, b: E.high, reading: 'box', site: [...M.sites].sort((p, q) => off(p) - off(q))[0].site };
let VB = 760; const X = [-35, 85], sx = v => (v - X[0]) / (X[1] - X[0]) * VB;
function dots(v, y0, cls) { const seen = {}, d = Math.min(9.4, VB / 60); return v.map((x, i) => { const b = Math.round(x / 2), n = seen[b] = (seen[b] || 0) + 1, me = sites[i] === state.site; return `<circle data-i="${i}" data-c="${cls}" cx="${sx(b * 2).toFixed(1)}" cy="${(y0 - (n - .5) * d).toFixed(1)}" r="${(d * .46).toFixed(1)}" fill="var(--${cls})" ${me ? `stroke="${INK}" stroke-width="2"` : ''}/>`; }).join(''); }
function chart() {
  VB = Math.max(300, Math.min(760, $('chart').clientWidth)); const R = E.readings[state.reading], A = predict(R.full, E.rates, state.a), Bv = predict(R.full, E.rates, state.b), H = 280, x = R.observed, n = VB < 480;
  let t = ''; for (let v = -20; v <= 80; v += 20) t += `<line x1="${sx(v)}" x2="${sx(v)}" y1="26" y2="${H - 32}" stroke="#ececef"/><text x="${sx(v)}" y="${H - 16}" text-anchor="middle">${fmt(v, 0)}</text>`;
  $('chart').innerHTML = `<svg viewBox="0 -2 ${VB} ${H + 4}" role="img" aria-label="Estimates from ${A.length} trials at each rate, and the real value">${t}<text x="0" y="40" class="ink">Trials at A</text><text x="0" y="160" class="ink">Trials at B</text>${dots(A, 122, 'lo')}${dots(Bv, 242, 'hi')}<line x1="${sx(x)}" x2="${sx(x)}" y1="18" y2="${H - 32}" stroke="${INK}" stroke-width="2"/><text x="${n ? VB : sx(x) + 7}" y="12" text-anchor="${n ? 'end' : 'start'}" class="ink">Real value at Sampson: ${fmt(x)}</text><text x="${VB}" y="${H}" text-anchor="end">Estimated rate (Gg/yr)</text></svg>`;
}
function gauge(l) {                                            // odds on a log scale, centred on "equal"
  const W = Math.max(300, Math.min(760, $('gauge').clientWidth)), s = v => W / 2 + Math.max(-2, Math.min(2, Math.log10(v))) / 2 * (W / 2 - 12), flip = state.a > state.b, col = ['var(--lo)', 'var(--hi)'];
  const tick = [100, 10, 3, 3, 10, 100].map((v, i) => { const x = s(i < 3 ? 1 / v : v); return `<text x="${x}" y="42" text-anchor="middle">${v === 100 ? '100+' : v}</text>`; }).join('');
  $('gauge').innerHTML = `<svg viewBox="0 0 ${W} 46" role="img" aria-label="Likelihood ratio scale"><rect x="12" y="14" width="${s(1 / 3) - 13}" height="12" rx="4" fill="${col[0]}" opacity=".3"/><rect x="${s(1 / 3) + 1}" y="14" width="${s(3) - s(1 / 3) - 2}" height="12" fill="#dedfe3"/><rect x="${s(3) + 1}" y="14" width="${W - 13 - s(3)}" height="12" rx="4" fill="${col[1]}" opacity=".3"/>${tick}<text x="${W / 2}" y="42" text-anchor="middle">tie</text><text x="12" y="8">A more likely</text><text x="${W - 12}" y="8" text-anchor="end">B more likely</text><circle cx="${s(l)}" cy="20" r="9" fill="${INK}" stroke="#fff" stroke-width="2"/></svg>`;
}
function verdict() {
  const R = E.readings[state.reading], { a, b } = state, l = ratio(R.observed, R.full, E.rates, a, b, df), odds = Math.max(l, 1 / l), w = l >= 1 ? b : a, pc = Math.abs(a - b) < .05 ? .5 : correct(R.full, E.rates, a, b, sites), t = odds > 100 ? 'more than 100 times' : `${fmt(odds, odds < 10 ? 1 : 0)} times`;
  const cr = R.cases['Main analysis'].consistent, pub0 = E.reproduction.published[2021];
  $('vword').textContent = odds < TIE ? 'Too close to tell' : `${fmt(w)} Gg fits better`;
  $('vtext').textContent = (odds < TIE ? `One rate is only ${t} more likely than the other. I count anything below 3 as a tie.` : `The 2021 data are ${t} more likely with ${fmt(w)} Gg than with ${fmt(w === state.a ? state.b : state.a)} Gg. On its own, this estimate fits any rate from ${fmt(cr[0], 0)} Gg up to ${E.rates.at(-1)} Gg, the largest I simulated, so the actual rate is still uncertain.`) + (state.reading === 'shape' ? ' This method is exploratory: it fits a plume similar to the ones I added in the trials, and I added it after I saw the flux box result.' : '');
  $('stats').innerHTML = `<div><b>${fmt(R.observed)} Gg/yr</b><span>my estimate for 2021${state.reading === 'box' ? `. The published one is ${pub0[0]}, with a 95% interval of ${pub0[1]}–${pub0[2]}` : ' with this method'}</span></div><div><b>${fmt(R.cases['Main analysis'].spread)} Gg/yr</b><span>spread (1 sd) of the estimates at the test places with no plume added. This is a different error from the published interval</span></div><div><b>${Math.round(pc * 100)}%</b><span>of the trials pick the correct rate. Guessing would give 50%</span></div>`;
  gauge(l); return odds;
}
function trial() {
  const s = M.sites.find(q => q.site === state.site), box = state.reading === 'box', pl = q => s.plume.map(v => v == null ? null : q * v), su = q => s.back.map((v, i) => v == null || s.plume[i] == null ? null : v + q * s.plume[i]);
  for (const [k, q] of [['A', state.a], ['B', state.b]]) { drawField($('bg' + k), s.back, 6); drawField($('pl' + k), pl(q), 6); drawField($('su' + k), su(q), 6, box); $('l' + k).textContent = `Plume, ${fmt(q)} Gg`; }
  drawField($('real'), M.real, 6, box);
}
function placeMap() {
  const L = [-82.8, 32.2, -75.2, 38.2], c = Math.cos(35 * Math.PI / 180), W = 380, k = W / ((L[2] - L[0]) * c), H = (L[3] - L[1]) * k, x = lo => (lo - L[0]) * c * k, y = la => (L[3] - la) * k, uniq = [...new Map(E.where.map(w => [w[0], w])).values()];
  const land = ST.map(([, p]) => { let d = ''; for (let i = 0; i < p.length; i += 2) d += `${i ? 'L' : 'M'}${x(p[i]).toFixed(1)} ${y(p[i + 1]).toFixed(1)}`; return `<path d="${d}Z" fill="#f1efe9" stroke="#c3c0b6"/>`; }).join('');
  const has = new Set(M.sites.map(s => s.site));
  $('map').innerHTML = `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" role="group" aria-label="Map of the 18 places"><rect width="${W}" height="${H}" fill="#e4edf2"/>${land}<g font-size="11" fill="#7d7a70" font-family="IBM Plex Sans,sans-serif"><text x="${x(-81)}" y="${y(35.75)}">North Carolina</text><text x="${x(-81.4)}" y="${y(33.72)}">South Carolina</text><text x="${x(-78.3)}" y="${y(37.5)}">Virginia</text></g>${uniq.map(w => { const on = w[0] === state.site, ok = has.has(w[0]), r = .3 * k; return `<g class="${ok ? 'pt' : ''}" ${ok ? `data-s="${w[0]}" tabindex="0" role="button" aria-label="Place at ${w[2]} north, ${-w[3]} west"` : ''}><rect x="${x(w[3]) - r * c}" y="${y(w[2]) - r}" width="${2 * r * c}" height="${2 * r}" rx="3" fill="${on ? PLUM : '#b48ac4'}" fill-opacity="${on ? .9 : ok ? .45 : .15}" stroke="${on ? INK : PLUM}" stroke-width="${on ? 2 : 1}"/></g>`; }).join('')}<circle cx="${x(-78.464)}" cy="${y(34.983)}" r="6" fill="${INK}" stroke="#fff" stroke-width="2"/><text x="${x(-78.464) + 9}" y="${y(34.983) - 5}" font-size="12.5" font-weight="600" fill="${INK}" stroke="#fff" stroke-width="3" paint-order="stroke" font-family="IBM Plex Sans,sans-serif">Sampson</text></svg>`;
}
$('map').onclick = e => { const p = e.target.closest('[data-s]'); if (p) { state.site = +p.dataset.s; placeMap(); chart(); trial(); } };
$('map').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const s = e.target.dataset.s; $('map').onclick(e); $('map').querySelector(`[data-s="${s}"]`)?.focus(); } };
function update() { $('ra').value = state.a; $('rb').value = state.b; $('oa').textContent = `${fmt(state.a)} Gg/yr`; $('ob').textContent = `${fmt(state.b)} Gg/yr`; chart(); trial(); return verdict(); }
let raf = null; const halt = () => { cancelAnimationFrame(raf); raf = null; };
$('ra').oninput = e => { halt(); state.a = +e.target.value; update(); }; $('rb').oninput = e => { halt(); state.b = +e.target.value; update(); };
$('reset').onclick = () => { halt(); state.a = E.low; state.b = E.high; update(); };
document.querySelectorAll('[name=reading]').forEach(r => { r.onchange = () => { halt(); state.reading = r.value; update(); }; });
$('close').onclick = () => {
  halt(); const c = Math.sqrt(state.a * state.b) || (state.a + state.b) / 2, step = () => { state.a += (c - state.a) * .012; state.b += (c - state.b) * .012; };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { let n = 0; while (update() >= TIE && n++ < 600) step(); return; }
  const run = () => { if (update() < TIE) return halt(); step(); raf = requestAnimationFrame(run); }; raf = requestAnimationFrame(run);
};
let tip = null; const hide = () => { tip?.remove(); tip = null; };
$('chart').addEventListener('pointerover', e => { hide(); const i = e.target.dataset?.i; if (i === undefined) return; const [, y, la, lo] = E.where[i], v = predict([E.readings[state.reading].full[i]], E.rates, e.target.dataset.c === 'lo' ? state.a : state.b)[0], p = $('chart').getBoundingClientRect(), q = e.target.getBoundingClientRect(); tip = Object.assign(document.createElement('div'), { className: 'tip', textContent: `${la.toFixed(2)}° N, ${(-lo).toFixed(2)}° W in ${y}: estimate ${fmt(v)} Gg` }); tip.style.left = `${Math.max(120, Math.min(p.width - 120, q.left - p.left + 5))}px`; tip.style.top = `${q.top - p.top}px`; $('chart').append(tip); });
$('chart').addEventListener('pointerleave', hide); addEventListener('resize', () => { chart(); verdict(); });
placeMap(); update();

/* ---------------------------------------- 4. results */
const box = E.readings.box, shape = E.readings.shape, P = E.reproduction.published, runs = E.reproduction.runs.filter(r => r.variant === 'published');
$('answer').textContent = 'The published method picks the correct rate in 75% of the trials. For Sampson, the satellite result was about seven times more likely under the higher estimate. Even so, both EPA estimates were compatible with the result given the variability I saw across comparison sites.';
{ // five years
  const W = 480, H = 270, x = i => 70 + i * 82, y = v => 236 - v * 4.7; let s = ''; for (const v of [0, 10, 20, 30, 40]) s += `<line x1="30" x2="430" y1="${y(v)}" y2="${y(v)}" stroke="#ececef"/><text x="24" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  const line = (k, c) => `<path d="${runs.map((r, i) => `${i ? 'L' : 'M'}${x(i)} ${y(g(E.ghgrp[r.year][k]))}`).join('')}" fill="none" stroke="${c}" stroke-width="2"/>${runs.map((r, i) => `<circle cx="${x(i)}" cy="${y(g(E.ghgrp[r.year][k]))}" r="4" fill="${c}"/>`).join('')}`;
  s += line('hh8', 'var(--lo)') + line('hh6', 'var(--hi)');
  runs.forEach((r, i) => { const p = P[r.year], a = x(i) - 6, b = x(i) + 6; s += `<g><title>${r.year}: mine ${fmt(r.estimate)} [${fmt(r.lo)}–${fmt(r.hi)}], published ${p[0]} [${p[1]}–${p[2]}] Gg, ${r.days} days</title><line x1="${a}" x2="${a}" y1="${y(p[1])}" y2="${y(p[2])}" stroke="${GREY}" stroke-width="2"/><circle cx="${a}" cy="${y(p[0])}" r="5" fill="#fff" stroke="${GREY}" stroke-width="2"/><line x1="${b}" x2="${b}" y1="${y(r.lo)}" y2="${y(r.hi)}" stroke="${INK}" stroke-width="2"/><circle cx="${b}" cy="${y(r.estimate)}" r="5" fill="${INK}"/></g><text x="${x(i)}" y="256" text-anchor="middle">${r.year}</text>`; });
  $('years').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Published and repeated estimates with the two EPA estimates, 2019 to 2023"><text x="0" y="12">Gg/yr</text>${s}<text x="${x(4) + 14}" y="${y(38.45) - 2}" class="ink">Waste</text><text x="${x(4) + 14}" y="${y(6.6) + 4}" class="ink">Wells</text></svg>`;
  $('yearsCap').textContent = 'Black: my satellite estimates. Open circles: published. Bars show 95% intervals. Orange and blue: the two EPA equations.';
}
{ // trials with no plume
  const row = (R, y0, c) => { const seen = {}; return R.full.map(f => { const b = Math.round(f[0] / 2), n = seen[b] = (seen[b] || 0) + 1; return `<circle cx="${240 + b * 2 * 6.4}" cy="${y0 - (n - .5) * 7.6}" r="3.6" fill="${c}"/>`; }).join(''); }, bar = (R, y, c) => { const s = R.cases['Main analysis'].spread, m = R.cases['Main analysis'].offset; return `<line x1="${240 + (m - s) * 6.4}" x2="${240 + (m + s) * 6.4}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`; };
  let t = ''; for (const v of [-30, -20, -10, 0, 10, 20, 30]) t += `<line x1="${240 + v * 6.4}" x2="${240 + v * 6.4}" y1="14" y2="244" stroke="${v ? '#ececef' : GREY}"/><text x="${240 + v * 6.4}" y="260" text-anchor="middle">${fmt(v, 0)}</text>`;
  $('zero').innerHTML = `<svg viewBox="0 0 480 270" role="img" aria-label="Estimates of 85 trials with no plume added, for both methods">${t}<text x="0" y="26" class="ink">Flux box</text><text x="0" y="146" class="ink">Plume shape</text>${row(box, 108, GREY)}${bar(box, 116, GREY)}${row(shape, 228, PLUM)}${bar(shape, 236, PLUM)}</svg>`;
  $('zeroCap').textContent = `The true value is zero, so any other value is error (Gg/yr). The bars show ±${fmt(box.cases['Main analysis'].spread)} and ±${fmt(shape.cases['Main analysis'].spread)} Gg. For the flux box, about ${fmt(box.parts.persistent, 0)} Gg of this stays with the same place over the years. The published interval does not include an error that affects the whole map.`;
}
{ // what goes in and what comes out
  const rs = E.rates.filter(q => q <= 44), line = R => { const m = rs.map((_, i) => { const [a, s] = moments(R.full.map(f => f[i])); return [a - R.cases['Main analysis'].offset, s]; }); return m; }, a = line(box), b = line(shape), x = v => 40 + v * 9.4, y = v => 236 - v * 4.8;
  const path = (m, c) => `<path d="${m.map((p, i) => `${i ? 'L' : 'M'}${x(rs[i])} ${y(p[0])}`).join('')}" fill="none" stroke="${c}" stroke-width="3"/>`; let t = ''; for (const v of [0, 10, 20, 30, 40]) t += `<line x1="40" x2="${x(44)}" y1="${y(v)}" y2="${y(v)}" stroke="#ececef"/><text x="34" y="${y(v) + 4}" text-anchor="end">${v}</text><text x="${x(v)}" y="254" text-anchor="middle">${v}</text>`;
  const at = rs.indexOf(37.8), pc = m => Math.round(100 * m[at][0] / 37.8);
  $('gain').innerHTML = `<svg viewBox="0 0 480 270" role="img" aria-label="Average estimate against the true rate">${t}<path d="M${x(0)} ${y(0)}L${x(44)} ${y(44)}" stroke="${INK}" stroke-dasharray="5 5"/><text x="${x(33)}" y="${y(36)}" text-anchor="end" class="ink">All of it</text>${path(a, GREY)}${path(b, PLUM)}<text x="${x(44)}" y="${y(7)}" text-anchor="end" class="ink">Both methods: about ${Math.min(pc(a), pc(b))}–${Math.max(pc(a), pc(b))}% at 37.8 Gg</text><text x="${x(44)}" y="269" text-anchor="end">True rate (Gg/yr)</text><text x="0" y="12">Average estimate (Gg/yr)</text></svg>`;
  $('gainCap').textContent = `Average of the 85 trials. Both methods find less methane than was added. One reason is that the plume was made with a different wind record. For the flux box, part of the plume also lies outside the box.`;
}
{ // odds under other choices
  const names = { 'Main analysis': 'Main result', '2021 scenes only': '2021 trials only', 'Every comparison site, no isolation rule': 'All 48 places', 'Isolation rule at 35 km': 'No source within 35 km', "Plume simulated with the retrieval's own winds": 'Same winds for both', '10 % systematic wind-speed error added': '10% wind speed error', '20 % systematic wind-speed error added': '20% wind speed error', 'Other inventory sources subtracted': 'Subtract other sources' };
  const x = v => 170 + Math.min(2, Math.log10(v)) / 2 * 270; let s = ''; for (const v of [1, 3, 10, 30, 100]) s += `<line x1="${x(v)}" x2="${x(v)}" y1="8" y2="244" stroke="#ececef"/><text x="${x(v)}" y="260" text-anchor="middle">${v}:1</text>`;
  Object.keys(names).forEach((k, i) => { const y = 22 + i * 29, a = box.cases[k].ratio, b = shape.cases[k]?.ratio; s += `<text x="160" y="${y + 4}" text-anchor="end" class="ink">${names[k]}</text><line x1="${x(1)}" x2="${b ? x(100) : x(a)}" y1="${y}" y2="${y}" stroke="#dedfe3"/><circle cx="${x(a)}" cy="${y}" r="5.5" fill="${GREY}"><title>${fmt(a)} to 1</title></circle>${b ? `<path d="M${x(100) - 6} ${y - 6}L${x(100) + 7} ${y}L${x(100) - 6} ${y + 6}Z" fill="${PLUM}"><title>more than 100 to 1</title></path>` : ''}`; if (b && b < 100) throw Error('odds chart assumes plume-shape odds above 100'); });
  $('odds').innerHTML = `<svg viewBox="0 0 480 270" role="img" aria-label="Likelihood ratio for 37.8 over 8.4 Gg under other choices">${s}</svg>`;
}
const cs = shape.cases['Main analysis'].consistent, cb = box.cases['Main analysis'].consistent;
$('limits').innerHTML = [`This test compares two rates. It does not give a new emission estimate. On its own, the flux box estimate fits any rate from ${fmt(cb[0], 0)} to ${fmt(cb[1], 0)} Gg (95%), so even 8.4 Gg is just inside. The largest plume I simulated was ${E.rates.at(-1)} Gg, so the upper end is extrapolated. The plume shape fits ${fmt(cs[0], 0)} to ${fmt(cs[1], 0)} Gg.`,
  `The plume shape method is exploratory. It fits a simulated plume similar to the ones I added in the trials, so it may look better here than it would with real landfill plumes. I also added it after I saw the flux box results, and I have only used it on this landfill.`,
  `The EPA inventory has about 35 Gg/yr of methane from manure in this area. It is spread out, so all the other sources together add only ${fmt(E.inventory_signal)} Gg to the flux box in my simulation. This assumes the inventory has them in the right places.`,
  'The simulated plume uses one wind for the whole map and a constant emission rate. It assumes the satellite sees methane equally well at all heights.',
  'The 85 trials come from only 18 places, and the errors at each place are similar every year. So I count 18 independent places, not 85.'].map(t => `<li>${t}</li>`).join('');
document.body.dataset.ready = '1';
