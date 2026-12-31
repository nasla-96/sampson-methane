// Figures used by both pages: the two landfill drawings, the map of places and the trial maps.
import { drawField } from './maps.js?v=bff54e67e4';
const $ = id => document.getElementById(id), INK = '#15171a', PLUM = '#7b3f98';
const fmt = (x, d = 1) => x.toFixed(d).replace('-', '−'), g = x => x / 1000;

// Two cross-sections; every column is drawn to the same scale
function cut(B, G, ox, e, color, title, text, tag) {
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

export function drawCuts(E) {
  const B = E.rebuilt;
  const ce = E.ghgrp[2021].collection_efficiency * 100;
  $('cuts').innerHTML = cut(B, B.generation_hh8, B.ox8, B.hh8, '#0072b2', 'Start from the wells: 8.4 Gg', `Equation HH-8 starts from the gas the wells collected and assumes this is ${ce.toFixed(0)}% of all the methane made. This is the number the landfill reported.`, 'lo')
    + cut(B, B.generation_hh6, B.ox6, B.hh6, '#d55e00', 'Start from the waste: 37.8 Gg', 'Equation HH-6 calculates methane from the decay of the buried waste, then subtracts what the wells collected.', 'hi');
  $('whyText').textContent = `The widths of the columns show the amounts. Both equations would give the same amount of methane made if the wells collected ${(B.efficiency_if_hh1_is_right * 100).toFixed(0)}% rather than ${ce.toFixed(0)}%. The oxidized amounts are not in the tables I used. I found them by matching both reported results.`;
}

// Real data + simulated plume = trial, for the place in state.site
export function trial(M, state) {
  const s = M.sites.find(q => q.site === state.site), box = state.reading === 'box', pl = q => s.plume.map(v => v == null ? null : q * v), su = q => s.back.map((v, i) => v == null || s.plume[i] == null ? null : v + q * s.plume[i]);
  for (const [k, q] of [['A', state.a], ['B', state.b]]) { drawField($('bg' + k), s.back, 6); drawField($('pl' + k), pl(q), 6); drawField($('su' + k), su(q), 6, box); $('l' + k).textContent = `Plume, ${fmt(q)} Gg`; }
  drawField($('real'), M.real, 6, box);
}

function placeMap(E, M, ST, state) {
  const L = [-82.8, 32.2, -75.2, 38.2], c = Math.cos(35 * Math.PI / 180), W = 380, k = W / ((L[2] - L[0]) * c), H = (L[3] - L[1]) * k, x = lo => (lo - L[0]) * c * k, y = la => (L[3] - la) * k, uniq = [...new Map(E.where.map(w => [w[0], w])).values()];
  const land = ST.map(([, p]) => { let d = ''; for (let i = 0; i < p.length; i += 2) d += `${i ? 'L' : 'M'}${x(p[i]).toFixed(1)} ${y(p[i + 1]).toFixed(1)}`; return `<path d="${d}Z" fill="#f1efe9" stroke="#c3c0b6"/>`; }).join('');
  const has = new Set(M.sites.map(s => s.site));
  $('map').innerHTML = `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" role="group" aria-label="Map of the 18 places"><rect width="${W}" height="${H}" fill="#e4edf2"/>${land}<g font-size="11" fill="#7d7a70" font-family="IBM Plex Sans,sans-serif"><text x="${x(-81)}" y="${y(35.75)}">North Carolina</text><text x="${x(-81.4)}" y="${y(33.72)}">South Carolina</text><text x="${x(-78.3)}" y="${y(37.5)}">Virginia</text></g>${uniq.map(w => { const on = w[0] === state.site, ok = has.has(w[0]), r = .3 * k; return `<g class="${ok ? 'pt' : ''}" ${ok ? `data-s="${w[0]}" tabindex="0" role="button" aria-label="Place at ${w[2]} north, ${-w[3]} west"` : ''}><rect x="${x(w[3]) - r * c}" y="${y(w[2]) - r}" width="${2 * r * c}" height="${2 * r}" rx="3" fill="${on ? PLUM : '#b48ac4'}" fill-opacity="${on ? .9 : ok ? .45 : .15}" stroke="${on ? INK : PLUM}" stroke-width="${on ? 2 : 1}"/></g>`; }).join('')}<circle cx="${x(-78.464)}" cy="${y(34.983)}" r="6" fill="${INK}" stroke="#fff" stroke-width="2"/><text x="${x(-78.464) + 9}" y="${y(34.983) - 5}" font-size="12.5" font-weight="600" fill="${INK}" stroke="#fff" stroke-width="3" paint-order="stroke" font-family="IBM Plex Sans,sans-serif">Sampson</text></svg>`;
}
// Draws the map; a click or the Enter key selects a place and calls changed()
export function places(E, M, ST, state, changed) {
  const el = $('map'), draw = () => placeMap(E, M, ST, state);
  const pick = e => { const p = e.target.closest('[data-s]'); if (p) { state.site = +p.dataset.s; draw(); changed(); } };
  el.onclick = pick;
  el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const s = e.target.dataset.s; pick(e); el.querySelector(`[data-s="${s}"]`)?.focus(); } };
  draw();
}
