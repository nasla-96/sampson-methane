// Two live 3D views: the landfill itself, and the satellite passing over the area.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js?v=bff54e67e4';
import { colour } from '../js/maps.js?v=bff54e67e4';

const $ = id => document.getElementById(id), D = '../data/', KM_LAT = 111.2;
const [G, S] = await Promise.all(['scene.json', 'soundings.json'].map(f => fetch(D + f + new URL(import.meta.url).search).then(r => r.json())));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tex = u => new Promise((ok, no) => new THREE.TextureLoader().load(u, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; ok(t); }, undefined, no));
const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.45, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

function stage(canvas, fov) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(fov, 1, .05, 400), controls = new OrbitControls(camera, canvas);
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true; controls.minPolarAngle = .35; controls.maxPolarAngle = 1.45;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b3a6, 2.1)); const sun = new THREE.DirectionalLight(0xfff3dd, 2.2); sun.position.set(-3, 4, 2.5); scene.add(sun);
  const o = { renderer, scene, camera, controls, visible: true, tick: null };
  const size = () => { const w = canvas.parentElement.clientWidth, h = canvas.parentElement.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; o.onsize?.(camera.aspect); camera.updateProjectionMatrix(); };
  new ResizeObserver(size).observe(canvas.parentElement); o.size = size;
  new IntersectionObserver(e => { o.visible = e[0].isIntersecting; }).observe(canvas);
  let last = 0;
  renderer.setAnimationLoop(t => { if (!o.visible) { last = t; return; } const dt = Math.min(.05, (t - last) / 1000); last = t; o.tick?.(dt); controls.update(); renderer.render(scene, camera); });
  return o;
}
// ground with the elevation z (m) over w x h km; up = scale from metres to km
function ground(T, w, h, up, map) {
  const g = new THREE.PlaneGeometry(w, h, T.n - 1, T.n - 1); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, base = Math.min(...T.z);
  for (let i = 0; i < p.count; i++) p.setY(i, (T.z[i] - base) * up);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 1 }));
}
function sides(mesh, n, depth, color) {
  const p = mesh.geometry.attributes.position, v = [];
  const edge = [...Array(n).keys()], loops = [edge, edge.map(i => i * n + n - 1), edge.map(i => n * n - 1 - i), edge.map(i => (n - 1 - i) * n)];
  for (const l of loops) for (let k = 0; k < n - 1; k++) {
    const a = l[k], b = l[k + 1], A = [p.getX(a), p.getY(a), p.getZ(a)], B = [p.getX(b), p.getY(b), p.getZ(b)], a2 = [A[0], -depth, A[2]], b2 = [B[0], -depth, B[2]];
    v.push(...A, ...a2, ...B, ...B, ...a2, ...b2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide }));
}
function cloud(n, size) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ size, map: dot, vertexColors: true, transparent: true, depthWrite: false })); m.frustumCulled = false; return m;
}
const normal = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());

/* ------------------------------------------------ the landfill */
async function hill() {
  const V = G.views.site, T = G.terrain.site, w = 2 * V[2] * KM_LAT * Math.cos(V[1] * Math.PI / 180), h = 2 * V[3] * KM_LAT, up = 3 / 1000;
  const s = stage($('hill'), 32), m = ground(T, w, h, up, await tex('../img/site3d.jpg')); s.scene.add(m, sides(m, T.n, .14, 0x8a6b4c));
  s.controls.target.set(0, .05, 0); s.onsize = a => { const d = 6.1 * Math.max(1, 1.08 / a); s.camera.position.set(.42 * d, .55 * d, .72 * d); }; s.size(); s.onsize = null;
  s.controls.autoRotate = !still; s.controls.autoRotateSpeed = .9;
  // gas leaves from the raised ground of the landfill
  const p = m.geometry.attributes.position, med = [...T.z].sort((a, b) => a - b)[T.z.length >> 1], src = [];
  for (let i = 0; i < p.count; i++) if (T.z[i] > med + 9 && Math.abs(p.getX(i)) < 1 && Math.abs(p.getZ(i)) < .7) src.push(i);
  const N = 700, c = cloud(N, .17), P = c.geometry.attributes.position, C = c.geometry.attributes.color, q = [];
  for (let k = 0; k < N; k++) q.push({ i: src[Math.random() * src.length | 0], a: Math.random(), dx: normal() * .05, dz: normal() * .05 });
  s.scene.add(c);
  s.tick = dt => {
    q.forEach((o, k) => { if (!still) o.a += dt * .16; if (o.a > 1) { o.a = 0; o.i = src[Math.random() * src.length | 0]; }
      const a = o.a; P.setXYZ(k, p.getX(o.i) + a * (.35 * a + o.dx), p.getY(o.i) + .015 + .5 * a, p.getZ(o.i) - a * (.12 * a + o.dz)); C.setXYZW(k, .5, .13, .72, .62 * Math.min(1, a * 6) * (1 - a)); });
    P.needsUpdate = C.needsUpdate = true;
  };
}

/* ------------------------------------------------ the overpass (1 unit = 10 km) */
async function overpass() {
  const V = G.views.area, T = G.terrain.area, U = 10, cx = Math.cos(V[1] * Math.PI / 180) * KM_LAT / U, cy = KM_LAT / U, w = 2 * V[2] * cx, h = 2 * V[3] * cy;
  const s = stage($('pass'), 34), m = ground(T, w, h, .004, await tex('../img/area3d.jpg')); s.scene.add(m, sides(m, T.n, .16, 0x8a6b4c));
  s.controls.target.set(0, .8, 0); s.onsize = a => { const d = 13.6 * Math.max(1, 1.3 / a); s.camera.position.set(-.38 * d, .5 * d, .78 * d); }; s.size(); s.onsize = null;
  const pin = new THREE.Mesh(new THREE.ConeGeometry(.09, .34, 20), new THREE.MeshStandardMaterial({ color: 0x15171a })); pin.rotation.x = Math.PI; pin.position.set(0, .42, 0); s.scene.add(pin);
  const DECK = 1.55, SKY = 3.1, start = [], count = S.date.map(() => 0); S.day.forEach((d, i) => { start[d] ??= i; count[d]++; });
  const days = S.date.map((_, i) => i).filter(i => count[i] >= 60);     // passes that cover most of the area
  let at = days.indexOf(days.reduce((a, b) => count[b] > count[a] ? b : a)), clock = still ? 9 : 0, paused = still, tiles = null, order = [], track = null;
  // Sentinel-5P crosses northward in daylight, a little west of north
  const head = -11 * Math.PI / 180, along = (x, z) => x * Math.sin(head) - z * Math.cos(head), reach = 4.3;
  const sat = new THREE.Group(), metal = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: .4 }), cell = new THREE.MeshStandardMaterial({ color: 0x24457a, roughness: .35 });
  sat.add(new THREE.Mesh(new THREE.BoxGeometry(.22, .26, .34), metal)); const wing = new THREE.Mesh(new THREE.BoxGeometry(.95, .02, .26), cell); wing.position.x = -.62; sat.add(wing); sat.scale.setScalar(1.25); sat.rotation.y = -head; s.scene.add(sat);
  const beam = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .34, side: THREE.DoubleSide, depthWrite: false })); beam.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); beam.frustumCulled = false; s.scene.add(beam);
  const N = 1500, plume = cloud(N, .3), P = plume.geometry.attributes.position, C = plume.geometry.attributes.color, q = [...Array(N)].map(() => ({ a: Math.random(), y: normal(), h: Math.random() })); s.scene.add(plume);
  function load() {
    const d = days[at], a = start[d], n = count[d], med = S.xch4.slice(a, a + n).sort((x, y) => x - y)[n >> 1], pos = [], col = []; order = [];
    for (let i = a; i < a + n; i++) {
      const X = [], Z = []; for (let c = 0; c < 4; c++) { X.push(S.quad[8 * i + 2 * c] / 1e4 * cx); Z.push(-S.quad[8 * i + 2 * c + 1] / 1e4 * cy); }
      const mx = (X[0] + X[1] + X[2] + X[3]) / 4, mz = (Z[0] + Z[1] + Z[2] + Z[3]) / 4; if (Math.abs(mx) > w / 2 || Math.abs(mz) > h / 2) continue;
      for (const c of [0, 1, 2, 0, 2, 3]) pos.push(mx + (X[c] - mx) * .95, DECK, mz + (Z[c] - mz) * .95);
      const k = new THREE.Color(...colour((S.xch4[i] - med) / 30).map(v => v / 255)).convertSRGBToLinear(); for (let c = 0; c < 6; c++) col.push(k.r, k.g, k.b, 0); order.push(along(mx, mz));
    }
    if (tiles) { s.scene.remove(tiles); tiles.geometry.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    tiles = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false })); tiles.renderOrder = 3; s.scene.add(tiles);
    // where air that left the landfill up to six hours earlier has got to, 5-minute steps
    const H = G.hourly[d], mins = +S.utc[d].slice(3), wind = back => { const f = Math.max(0, Math.min(4.999, (back - mins) / 60)), i = f | 0, r = f - i; return [H[2 * i] * (1 - r) + H[2 * i + 2] * r, H[2 * i + 1] * (1 - r) + H[2 * i + 3] * r]; };
    let x = 0, y = 0, L = 0; track = [[0, 0, 0, 1, 0]]; for (let b = 2.5; b < 360; b += 5) { const [u, v] = wind(b), sp = Math.hypot(u, v); x += u * .3; y += v * .3; L += sp * .3; track.push([x / U, y / U, L, u / sp, v / sp]); }
    const date = new Date(S.date[d] + 'T00:00Z'), [u, v] = [S.u[d], S.v[d]], from = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360) / 45) % 8];
    $('hud').textContent = `${date.toLocaleDateString('en-US', { day: 'numeric', month: 'long', timeZone: 'UTC' })} · ${S.utc[d]} UTC\nwind from ${from}, ${Math.hypot(u, v).toFixed(1)} m/s`;
    const f = (date - Date.UTC(2021, 0, 1)) / 864e5 / 365, yy = f => 24 - 17 * Math.sin(Math.PI * f); let arc = ''; for (let i = 0; i <= 30; i++) arc += `${i ? 'L' : 'M'}${5 + 140 * i / 30} ${yy(i / 30)}`;
    $('year').innerHTML = `<path d="M5 26H145" stroke="#fff"/><path d="${arc}" fill="none" stroke="#fff" stroke-width="1.6"/><circle cx="${5 + 140 * f}" cy="${yy(f)}" r="5" fill="#7b3f98" stroke="#fff" stroke-width="1.5"/>`;
  }
  load();
  s.tick = dt => {
    if (!paused) clock += dt; if (clock > 7.5) { clock = 0; at = (at + 1) % days.length; load(); }
    const y = -reach - 1 + (2 * reach + 2) * Math.min(1, clock / 3.2), X = y * Math.sin(head), Z = -y * Math.cos(head), on = $('showTiles').checked;
    sat.position.set(X, SKY, Z); sat.visible = beam.visible = clock < 3.2 && on; tiles.visible = on;
    const bw = 3.1, bx = Math.cos(head) * bw, bz = Math.sin(head) * bw; beam.geometry.attributes.position.array.set([X, SKY - .15, Z, X - bx, DECK, Z - bz, X + bx, DECK, Z + bz]); beam.geometry.attributes.position.needsUpdate = true; beam.material.opacity = Math.abs(y) < reach ? .34 : 0;
    const c = tiles.geometry.attributes.color, gone = clock > 7 ? (7.5 - clock) * 2 : 1; order.forEach((o, i) => { const a = Math.max(0, Math.min(1, (y - o) * 2.4)) * .74 * gone; for (let k = 0; k < 6; k++) c.setW(6 * i + k, a); }); c.needsUpdate = true;
    plume.visible = $('showPlume').checked;
    q.forEach((o, k) => {
      if (!paused) o.a = (o.a + dt * .035) % 1; const f = o.a * (track.length - 1.001), i = f | 0, r = f - i, A = track[i], B = track[i + 1], L = (A[2] + (B[2] - A[2]) * r) * 1000;
      const sg = Math.sqrt(300 ** 2 + (.11 * L / Math.sqrt(1 + 1e-4 * L)) ** 2) / 1e4, x = A[0] + (B[0] - A[0]) * r - B[4] * o.y * sg, z = -(A[1] + (B[1] - A[1]) * r + B[3] * o.y * sg);
      P.setXYZ(k, x, .2 + .75 * o.h * Math.min(1, o.a * 6), z); const inside = Math.abs(x) < w / 2 && Math.abs(z) < h / 2; C.setXYZW(k, .72, .22, .95, inside ? .5 * (1 - o.a) ** .7 : 0);
    });
    P.needsUpdate = C.needsUpdate = true;
  };
  $('pause').textContent = paused ? 'Play' : 'Pause';
  $('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Play' : 'Pause'; };
  $('next').onclick = () => { at = (at + 1) % days.length; clock = still || paused ? 5 : 0; load(); };
  window.__pass = { hold: t => { paused = true; clock = t; } };          // used by tests/check_visual.py
}
const poster = (id, src) => e => { console.warn('3D view not available:', e.message); const i = new Image(); i.src = src; i.alt = 'Still picture of this view'; $(id).replaceWith(i); if (id === 'pass') document.querySelector('.ctl').remove(); };
await Promise.all([hill().catch(poster('hill', '../img/landfill.jpg')), overpass().catch(poster('pass', '../img/pass_still.jpg'))]);
document.body.dataset.scene = '1';
