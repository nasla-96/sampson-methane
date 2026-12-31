// Map drawing and the running average of the wind-turned soundings.
export const N = 61, RES = 0.01, HALF = 0.305;
const stops = [[-1, 20, 112, 108], [-.5, 127, 184, 179], [0, 243, 242, 238], [.5, 183, 127, 198], [1, 95, 26, 120]];
export function colour(t) {
  t = Math.max(-1, Math.min(1, t));
  let i = 1; while (t > stops[i][0]) i++;
  const a = stops[i - 1], b = stops[i], f = (t - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map(k => a[k] + f * (b[k] - a[k]));
}
const small = document.createElement('canvas'); small.width = small.height = N;
// field: N x N values, rows from south to north
export function drawField(cv, field, range, box = false) {
  const c = small.getContext('2d'), im = c.createImageData(N, N);
  for (let r = 0; r < N; r++) for (let k = 0; k < N; k++) {
    const v = field[r * N + k], o = 4 * ((N - 1 - r) * N + k);
    const [R, G, B] = v == null || Number.isNaN(v) ? [225, 225, 228] : colour(v / range);
    im.data[o] = R; im.data[o + 1] = G; im.data[o + 2] = B; im.data[o + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  const g = cv.getContext('2d'), W = cv.width;
  g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, W, W);
  marker(g, W);
  if (box) { g.strokeStyle = '#15171a'; g.setLineDash([6, 5]); g.lineWidth = 1.5; const s = W / .61; g.strokeRect(W / 2, W / 2 - .1 * s, .1 * s, .2 * s); g.setLineDash([]); }
}
export function marker(g, W) {
  g.beginPath(); g.arc(W / 2, W / 2, W * .009, 0, 7); g.fillStyle = '#15171a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
}
export function scaleBar(g, W, latitude = 34.983) {
  const px = 10 / (111.2 * Math.cos(latitude * Math.PI / 180)) / .61 * W, y = W * .955, x = W * .95 - px;
  g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x - 10, y - 30, px + 20, 42);
  g.fillStyle = '#15171a'; g.fillRect(x, y, px, 3); g.font = `${W * .03}px "IBM Plex Sans",sans-serif`; g.textAlign = 'center'; g.fillText('10 km', x + px / 2, y - 7);
}
const inside = (q, x, y) => { let s = 0; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, c = (q[2 * j] - q[2 * i]) * (y - q[2 * i + 1]) - (q[2 * j + 1] - q[2 * i + 1]) * (x - q[2 * i]); if (c === 0) continue; if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } return true; };
// Average weight of a sounding in a cell = covered share of the cell / sounding area (degrees)
export class Average {
  constructor(d) {
    this.d = d; this.n = d.day.length; this.cells = [];
    const off = [-.375, -.125, .125, .375];      // each cell is tested at 4 x 4 points
    // the grid is centred on the landfill position rounded to 0.01 degrees
    const gx = 0.004, gy = -0.003;
    for (let i = 0; i < this.n; i++) {
      const q = d.quad.slice(8 * i, 8 * i + 8).map(v => v / 1e4), c = Math.cos(d.angle[i]), s = Math.sin(d.angle[i]), r = [];
      let area = 0; for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; area += q[2 * k] * q[2 * j + 1] - q[2 * j] * q[2 * k + 1]; }
      for (let k = 0; k < 4; k++) r.push((q[2 * k] * c - q[2 * k + 1] * s - gx) / RES + 30, (q[2 * k] * s + q[2 * k + 1] * c - gy) / RES + 30);
      const xs = r.filter((_, k) => k % 2 === 0), ys = r.filter((_, k) => k % 2);
      const out = [], x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(N - 1, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(N - 1, Math.ceil(Math.max(...ys)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        let hit = 0; for (const a of off) for (const b of off) hit += inside(r, x + a, y + b);
        if (hit) out.push(y * N + x, hit / 16 / Math.abs(area / 2));
      }
      this.cells.push(out);
    }
    this.sum = new Float64Array(N * N); this.w = new Float64Array(N * N); this.upto = 0;
  }
  // average of all soundings through day k, minus the mean outside the flux box
  through(k) {
    if (this.upto && this.d.day[this.upto - 1] > k) { this.sum.fill(0); this.w.fill(0); this.upto = 0; }
    while (this.upto < this.n && this.d.day[this.upto] <= k) {
      const c = this.cells[this.upto], v = this.d.xch4[this.upto];
      for (let i = 0; i < c.length; i += 2) { this.sum[c[i]] += c[i + 1] * v; this.w[c[i]] += c[i + 1]; }
      this.upto++;
    }
    const f = Array.from(this.sum, (s, i) => this.w[i] ? s / this.w[i] : null);
    let b = 0, n = 0;
    f.forEach((v, i) => { const x = i % N - 30, y = Math.floor(i / N) - 30; if (v != null && !(x >= 0 && x < 10 && Math.abs(y) < 10)) { b += v; n++; } });
    return f.map(v => v == null ? null : v - b / n);
  }
}
