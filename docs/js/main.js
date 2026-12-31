import { predict, moments, ratio, correct } from './evidence.js';
import { drawField, scaleBar, marker, colour, Average, N } from './maps.js';

const $ = id => document.getElementById(id);
const load = f => fetch(f).then(r => { if (!r.ok) throw Error(f); return r.json(); });
const fmt = (x, d = 1) => x.toFixed(d).replace('-', '−');
// On github.io the repository is known from the address; elsewhere links point at the files beside docs/.
const host = location.hostname.match(/^(.+)\.github\.io$/), repo = host && `https://github.com/${host[1]}/${location.pathname.split('/')[1]}`;
const code = p => repo ? (p ? `${repo}/blob/main/${p}` : repo) : `../${p || 'README.md'}`;
const link = p => `<a href="${code(p)}">${p}</a>`;
document.querySelectorAll('[data-repo]').forEach(a => { a.href = code(a.dataset.repo); });

const [E, M, S] = await Promise.all(['data/evidence.json', 'data/maps.json', 'data/soundings.json'].map(load));

/* ---------------------------------------------------- the observations, day by day */
const aerial = new Image(); aerial.src = 'img/region.jpg'; await aerial.decode().catch(() => {});
const average = new Average(S), last = S.date.length - 1, dayRange = $('dayRange');
window.__avg = average;                                        // used by tests/check_page.py
const starts = []; S.day.forEach((d, i) => { if (starts[d] === undefined) starts[d] = i; });
function drawDay(k) {
  const cv = $('day'), g = cv.getContext('2d'), W = cv.width, px = W / .61;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, W); g.globalAlpha = .55; if (aerial.naturalWidth) g.drawImage(aerial, 0, 0, W, W); g.globalAlpha = 1;
  const a = starts[k], b = starts[k + 1] ?? S.day.length, v = S.xch4.slice(a, b), med = [...v].sort((p, q) => p - q)[v.length >> 1];
  for (let i = a; i < b; i++) {
    g.beginPath(); for (let c = 0; c < 4; c++) g.lineTo(W / 2 + S.quad[8 * i + 2 * c] / 1e4 * px, W / 2 - S.quad[8 * i + 2 * c + 1] / 1e4 * px); g.closePath();
    g.fillStyle = `rgba(${colour((S.xch4[i] - med) / 30).map(Math.round)},.78)`; g.fill(); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1; g.stroke();
  }
  marker(g, W);
  const u = S.u[k], w = S.v[k], s = Math.hypot(u, w), L = W * .035 * Math.min(s, 8), x = W * .13, y = W * .88, dx = u / s, dy = -w / s;
  g.fillStyle = 'rgba(255,255,255,.88)'; g.beginPath(); g.arc(x, y, W * .1, 0, 7); g.fill();
  g.strokeStyle = g.fillStyle = '#15171a'; g.lineWidth = 3; const l = Math.max(W * .06, Math.min(L, W * .15)) / 2;
  g.beginPath(); g.moveTo(x - dx * l, y - dy * l - 8); g.lineTo(x + dx * l, y + dy * l - 8); g.stroke();
  const h = Math.atan2(dy, dx), tx = x + dx * (l + 5), ty = y + dy * (l + 5) - 8; g.beginPath(); g.moveTo(tx, ty); for (const t of [2.6, -2.6]) g.lineTo(tx + 14 * Math.cos(h + t), ty + 14 * Math.sin(h + t)); g.fill();
  g.font = `${W * .027}px "IBM Plex Sans",sans-serif`; g.textAlign = 'center'; g.fillText(`${s.toFixed(1)} m/s`, x, y + W * .078);
  scaleBar(g, W);
  $('dayTag').textContent = `${new Date(S.date[k] + 'T00:00Z').toLocaleDateString('en-US', { day: 'numeric', month: 'long', timeZone: 'UTC' })}, ${S.utc[k]} UTC · ${b - a} measurements`;
}
function showDay(k) {
  dayRange.value = k; drawDay(k);
  const cv = $('avg'); drawField(cv, average.through(k), 6); scaleBar(cv.getContext('2d'), cv.width);
  $('avgTag').textContent = k === last ? `All ${last + 1} days` : `${k + 1} of ${last + 1} days`;
}
dayRange.max = last;
let timer = null;
const stop = () => { clearInterval(timer); timer = null; $('play').textContent = 'Replay 2021'; };
$('play').onclick = () => {
  if (timer) return stop();
  let k = +dayRange.value >= last ? 0 : +dayRange.value; $('play').textContent = 'Pause';
  timer = setInterval(() => { showDay(k); if (k++ >= last) stop(); }, 90);
};
dayRange.oninput = () => { stop(); showDay(+dayRange.value); };
showDay(last);
// open on the day with the most soundings; the slider then follows the calendar
const size = k => (starts[k + 1] ?? S.day.length) - starts[k];
drawDay(S.date.reduce((m, _, k) => size(k) > size(m) ? k : m, 0));

/* ---------------------------------------------------- the test */
const sites = E.where.map(w => w[0]), df = new Set(sites).size - 1;
// open on the 2021 background whose no-landfill estimate is closest to the average of all trials
const zero = E.readings.box.full.map(f => f[0]), mean0 = moments(zero)[0];
const offset = s => Math.abs(zero[E.where.findIndex(w => w[0] === s.site && w[1] === 2021)] - mean0);
M.sites.sort((p, q) => offset(p) - offset(q));
const state = { a: E.low, b: E.high, reading: 'box', bg: 0 };
const X = [-35, 85]; let VB = 760; const sx = v => (v - X[0]) / (X[1] - X[0]) * VB;
const TIE = 3;
function dots(v, y0, dir, cls) {                                // dot plot: 2 Gg bins, stacked away from the axis
  const seen = {}, d = Math.min(9.4, VB / 60);
  return v.map((x, i) => { const b = Math.round(x / 2), n = seen[b] = (seen[b] || 0) + 1; return `<circle data-i="${i}" data-c="${cls}" cx="${sx(b * 2).toFixed(1)}" cy="${y0 + dir * (n - .5) * d}" r="${(d * .46).toFixed(1)}" fill="var(--${cls})"/>`; }).join('');
}
function chart() {
  VB = Math.max(300, Math.min(760, $('chart').clientWidth));
  const R = E.readings[state.reading], A = predict(R.full, E.rates, state.a), B = predict(R.full, E.rates, state.b), H = 290, yA = 122, yB = 246, x = R.observed;
  const [ma, sa] = moments(A), [mb, sb] = moments(B);
  const whisk = (m, s, y, c) => `<line x1="${sx(m - s)}" x2="${sx(m + s)}" y1="${y}" y2="${y}" stroke="var(--${c})" stroke-width="2"/><line x1="${sx(m)}" x2="${sx(m)}" y1="${y - 5}" y2="${y + 5}" stroke="var(--${c})" stroke-width="2"/>`;
  let ticks = ''; for (let t = -20; t <= 80; t += 20) ticks += `<line x1="${sx(t)}" x2="${sx(t)}" y1="26" y2="${H - 32}" stroke="#ececef"/><text x="${sx(t)}" y="${H - 16}" text-anchor="middle">${fmt(t, 0)}</text>`;
  $('chart').innerHTML = `<svg viewBox="0 -2 ${VB} ${H + 4}" role="img" aria-label="Retrieved values of ${A.length} trials at each rate, with the value observed at Sampson in 2021">${ticks}
    <text x="0" y="40" class="ink">Trials at A, ${fmt(state.a)} Gg</text><text x="0" y="164" class="ink">Trials at B, ${fmt(state.b)} Gg</text>
    ${dots(A, yA, -1, 'lo')}${dots(B, yB, -1, 'hi')}${whisk(ma, sa, yA + 8, 'lo')}${whisk(mb, sb, yB + 8, 'hi')}
    <line x1="${sx(x)}" x2="${sx(x)}" y1="18" y2="${H - 32}" stroke="#15171a" stroke-width="2"/><text x="${VB < 480 ? VB : sx(x) + 7}" y="12" text-anchor="${VB < 480 ? 'end' : 'start'}" class="ink">Real value at Sampson: ${fmt(x)}</text>
    <text x="${VB}" y="${H}" text-anchor="end">Estimated rate (Gg/yr)</text></svg>`;
}
function verdict() {
  const R = E.readings[state.reading], { a, b } = state, l = ratio(R.observed, R.full, E.rates, a, b, df), odds = Math.max(l, 1 / l), w = l >= 1 ? b : a;
  const pc = Math.abs(a - b) < .05 ? .5 : correct(R.full, E.rates, a, b, sites), shown = odds > 100 ? 'more than 100 times' : `${odds < 10 ? odds.toFixed(1) : odds.toFixed(0)} times`;
  const cr = R.cases['Main analysis'].consistent, pub0 = E.reproduction.published[2021];
  $('vword').textContent = odds < TIE ? 'Too close to tell' : `${fmt(w)} Gg fits better`;
  $('vtext').textContent = (odds < TIE ? `One rate is only ${shown} more likely than the other. I count anything below 3 as a tie.`
    : `The 2021 data are ${shown} more likely with ${fmt(w)} Gg than with ${fmt(w === a ? b : a)} Gg. On its own, this estimate fits any rate from ${fmt(cr[0], 0)} Gg up to ${E.rates.at(-1)} Gg, the largest I simulated, so the actual rate is still uncertain.`)
    + (state.reading === 'shape' ? ' This method is exploratory: it fits a plume similar to the ones I added in the trials, and I added it after I saw the flux box result.' : '');
  $('stats').innerHTML = `<div><b>${fmt(R.observed)} Gg/yr</b><span>my estimate for 2021${state.reading === 'box' ? `. The published one is ${pub0[0]}, with a 95% interval of ${pub0[1]}–${pub0[2]}` : ' with this method'}</span></div><div><b>${fmt(R.cases['Main analysis'].spread)} Gg/yr</b><span>spread (1 sd) of the estimates at the test places with no plume added. This is a different error from the published interval</span></div><div><b>${Math.round(pc * 100)}%</b><span>of the trials pick the correct rate. Guessing would give 50%</span></div>`;
  return odds;
}
function sims() {
  const s = M.sites[state.bg], mix = q => s.back.map((v, i) => v == null || s.plume[i] == null ? null : v + q * s.plume[i]), box = state.reading === 'box';
  drawField($('simA'), mix(state.a), 6, box); drawField($('simB'), mix(state.b), 6, box); drawField($('simR'), M.real, 6, box);
  $('tagA').textContent = `${fmt(state.a)} Gg`; $('tagB').textContent = `${fmt(state.b)} Gg`;
  $('bgText').textContent = `The simulated plumes are added to real 2021 data from ${s.lat.toFixed(2)}° N, ${(-s.lon).toFixed(2)}° W (${state.bg + 1} of ${M.sites.length}). Colors in all three maps go from −6 to +6 ppb.`;
}
function update() {
  $('ra').value = state.a; $('rb').value = state.b; $('oa').textContent = `${fmt(state.a)} Gg/yr`; $('ob').textContent = `${fmt(state.b)} Gg/yr`;
  chart(); sims(); return verdict();
}
window.__state = state; window.__update = update;
let closing = null;
const halt = () => { cancelAnimationFrame(closing); closing = null; };
$('ra').oninput = e => { halt(); state.a = +e.target.value; update(); };
$('rb').oninput = e => { halt(); state.b = +e.target.value; update(); };
$('reset').onclick = () => { halt(); state.a = E.low; state.b = E.high; update(); };
document.querySelectorAll('[name=reading]').forEach(r => { r.onchange = () => { halt(); state.reading = r.value; update(); }; });
$('shuffle').onclick = () => { state.bg = (state.bg + 1) % M.sites.length; sims(); };
$('close').onclick = () => {                                    // both rates move toward their geometric mean
  halt();
  const c = Math.sqrt(state.a * state.b) || (state.a + state.b) / 2, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const step = () => { state.a += (state.a < c ? 1 : -1) * Math.abs(c - state.a) * .012; state.b += (state.b < c ? 1 : -1) * Math.abs(c - state.b) * .012; };
  if (still) { let n = 0; while (update() >= TIE && n++ < 600) step(); return; }
  const run = () => { if (update() < TIE) return halt(); step(); closing = requestAnimationFrame(run); };
  closing = requestAnimationFrame(run);
};
addEventListener('resize', chart);
let tip = null;
$('chart').addEventListener('pointerover', e => {
  tip?.remove(); tip = null; const i = e.target.dataset?.i; if (i === undefined) return;
  const [, y, la, lo] = E.where[i], v = predict([E.readings[state.reading].full[i]], E.rates, e.target.dataset.c === 'lo' ? state.a : state.b)[0], p = $('chart').getBoundingClientRect(), q = e.target.getBoundingClientRect();
  tip = Object.assign(document.createElement('div'), { className: 'tip', textContent: `${la.toFixed(2)}° N, ${(-lo).toFixed(2)}° W in ${y}: estimate ${fmt(v)} Gg` });
  tip.style.left = `${Math.max(120, Math.min(p.width - 120, q.left - p.left + 5))}px`; tip.style.top = `${q.top - p.top}px`; $('chart').append(tip);
});
$('chart').addEventListener('pointerleave', () => { tip?.remove(); tip = null; });
update();

/* ---------------------------------------------------- why two estimates */
const B = E.rebuilt, g = x => x / 1000, full = B.generation_hh6, width = x => `width:${100 * x / full}%`;
const eq = (title, text, G, ox, e, cls, name) => { const o = (G - B.recovered) * ox; return `<div class="eq"><h3>${title}</h3><p>${text}</p><div class="bar" role="img" aria-label="${fmt(g(G))} Gg made, ${fmt(g(B.recovered))} collected, ${fmt(g(o))} oxidized, ${fmt(g(e))} emitted"><i class="rec" style="${width(B.recovered)}"></i><i style="${width(o)}"></i><i class="${cls}" style="${width(e)}"></i></div><div class="parts"><span><i class="rec"></i>Collected <b>${fmt(g(B.recovered))}</b></span><span><i></i>Oxidized in the soil cover <b>${fmt(g(o))}</b></span><span><i class="${cls}"></i>${name} <b>${fmt(g(e))} Gg</b></span></div></div>`; };
$('budget').innerHTML = eq(`${fmt(g(full))} Gg made, based on the waste`, 'Equation HH-6 calculates methane from the decay of the buried waste, then subtracts what the wells collected.', full, B.ox6, B.hh6, 'hi', 'Emitted')
  + eq(`${fmt(g(B.generation_hh8))} Gg made, based on the wells`, `Equation HH-8 starts from the gas the wells collected and assumes this is ${(E.ghgrp[2021].collection_efficiency * 100).toFixed(0)}% of all the methane made.`, B.generation_hh8, B.ox8, B.hh8, 'lo', 'Emitted, and reported');
$('whyText').textContent = `Landfills can report either result. Both equations would give the same amount of methane made if the wells collected ${(B.efficiency_if_hh1_is_right * 100).toFixed(0)}% rather than ${(E.ghgrp[2021].collection_efficiency * 100).toFixed(0)}%. The oxidized shares, ${B.ox6 * 100}% and ${B.ox8 * 100}%, are not in the tables I used. I found them by matching both reported results.`;

/* ---------------------------------------------------- reproduction, findings, limits, trace */
const P = E.reproduction.published, runs = E.reproduction.runs.filter(r => r.variant === 'published'), box = E.readings.box, shape = E.readings.shape;
$('repro').innerHTML = `<div class="scroll"><table class="data"><tr><th>Year</th><th class="num">Published (Gg)</th><th class="num">My result</th><th class="num">Days</th><th class="num">EPA, two equations</th></tr>${runs.map(r => { const p = P[r.year], h = E.ghgrp[r.year]; return `<tr><td>${r.year}</td><td class="num">${p[0]} [${p[1]}–${p[2]}]</td><td class="num">${fmt(r.estimate)} [${fmt(r.lo)}–${fmt(r.hi)}]</td><td class="num">${p[3]} / ${r.days}</td><td class="num">${fmt(g(h.hh8))} / ${fmt(g(h.hh6))}</td></tr>`; }).join('')}</table></div><p class="note" style="text-align:left;margin-top:10px">Brackets show 95% intervals, calculated as in the paper. Days: published / mine.</p>`;
const gains = E.gains[2021], tie = r => { let a = E.low, b = E.high; const c = Math.sqrt(a * b); while (ratio(r.observed, r.full, E.rates, a, b, df) >= TIE) { a += (c - a) * .012; b -= (b - c) * .012; } return `${fmt(a, 0)} and ${fmt(b, 0)}`; };
$('found').innerHTML = [
  `<b>The flux box gives a value even where there is no landfill.</b> This error is about ±${fmt(box.parts.persistent, 0)} Gg between places and stays similar over the years. It also changes by about ±${fmt(box.parts.yearly, 0)} Gg from year to year. The published interval does not include an error that affects the whole map.`,
  `<b>The flux box finds about three quarters of the methane.</b> With the 2021 data at Sampson, it finds ${Math.round(gains[1] * 100)}–${Math.round(gains[0] * 100)}% of a known plume, depending on the wind data. One reason is that part of the plume lies outside the box, in the area used as background.`,
  `<b>The plume shape gives a smaller error in these trials, but it is exploratory.</b> The spread drops from ${fmt(box.cases['Main analysis'].spread)} to ${fmt(shape.cases['Main analysis'].spread)} Gg. The two rates become a tie at about ${tie(shape)} Gg, instead of ${tie(box)} Gg.`].map(t => `<li>${t}</li>`).join('');
const o = x => x > 100 ? '> 100' : fmt(x);
const plain = {
  'Main analysis': 'Main result', '2021 scenes only': 'Use trials from 2021 only',
  'Every comparison site, no isolation rule': 'Use all 48 places, even near other sources',
  'Isolation rule at 35 km': 'No large source within 35 km instead of 30 km',
  "Plume simulated with the retrieval's own winds": 'Use the same winds for the plume and the estimate',
  '10 % systematic wind-speed error added': 'Add a 10% error in wind speed', '20 % systematic wind-speed error added': 'Add a 20% error in wind speed',
  'Other inventory sources subtracted': 'Subtract the other methane sources in the inventory' };
$('sens').innerHTML = `<div class="scroll"><table class="data"><tr><th>Choice</th><th class="num">Flux box</th><th class="num">Plume shape</th></tr>${Object.keys(box.cases).map(k => `<tr><td>${plain[k] ?? k}</td><td class="num">${o(box.cases[k].ratio)}</td><td class="num">${shape.cases[k] ? o(shape.cases[k].ratio) : 'not run'}</td></tr>`).join('')}</table></div>`;
const cons = shape.cases['Main analysis'].consistent, cb = box.cases['Main analysis'].consistent;
$('caveats').innerHTML = [
  `This test compares two rates. It does not give a new emission estimate. On its own, the flux box estimate fits any rate from ${fmt(cb[0], 0)} to ${fmt(cb[1], 0)} Gg (95%), so even 8.4 Gg is just inside. The largest plume I simulated was ${E.rates.at(-1)} Gg, so the upper end is extrapolated. The plume shape fits ${fmt(cons[0], 0)} to ${fmt(cons[1], 0)} Gg.`,
  `The plume shape method is exploratory. It fits a simulated plume similar to the ones I added in the trials, so it may look better here than it would with real landfill plumes. I also added it after I saw the flux box results, and I have only used it on this landfill.`,
  `The EPA inventory has about 35 Gg/yr of methane from manure in this area. It is spread out, so all the other sources together add only ${fmt(E.inventory_signal)} Gg to the flux box in my simulation. This assumes the inventory has them in the right places.`,
  `The simulated plume uses one wind for the whole map and a constant emission rate. It assumes the satellite sees methane equally well at all heights. I scaled the ERA5 wind speeds to match HRRR on average, so the trials do not include an error shared by both. The wind speed rows above test this.`,
  `The 85 trials come from only 18 places, and the errors at each place are similar every year. So I count 18 independent places, not 85.`].map(t => `<li>${t}</li>`).join('');
$('traceT').innerHTML = '<tr><th>Number</th><th>Comes from</th><th>Code</th><th>Stored in</th></tr>' + [
  ['8.4 and 37.8 Gg', 'EPA GHGRP facility 1004118, 2021, Equations HH-8 and HH-6', ['scripts/00_inventory.py', 'landfill/ghgrp.py'], 'data/ghgrp_sampson.json'],
  [`${fmt(box.observed)} Gg, 123 days`, 'TROPOMI+GOSAT satellite data and HRRR winds', ['scripts/01_tropomi.py', 'scripts/02_winds.py', 'landfill/oversample.py'], 'data/sampson_2021.npz'],
  ['Five-year comparison', 'The same method, compared with Figure 1 of Balasus et al.', ['scripts/03_reproduce.py'], 'data/reproduction.json'],
  ['The 85 trials', 'Simulated plumes added to real satellite data', ['landfill/plume.py', 'scripts/04_recovery.py'], 'data/evidence.json'],
  ['Likelihood ratios, correct trials and limits', 'Student t fitted to the trials', ['landfill/evidence.py', 'scripts/05_evidence.py', 'docs/js/evidence.js'], 'data/evidence.json'],
].map(([a, b, c, d]) => `<tr><td>${a}</td><td>${b}</td><td>${c.map(link).join('<br>')}</td><td>${link(d)}</td></tr>`).join('');
document.body.dataset.ready = '1';
