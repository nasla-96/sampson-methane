// The arithmetic of landfill/evidence.py, so the page computes its answers instead of looking them up.
export const interp = (x, xs, ys) => {
  let i = 1; while (i < xs.length - 1 && x > xs[i]) i++;
  const f = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return ys[i - 1] + f * (ys[i] - ys[i - 1]);
};
export const predict = (full, rates, q) => full.map(f => interp(q, rates, f));
export function moments(v) {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return [m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1))];
}
// Student t log density without the constant, which cancels in every ratio taken here
export const logLike = (x, [m, s], df) => -(df + 1) / 2 * Math.log1p(((x - m) / s) ** 2 / df) - Math.log(s);
export function ratio(x, full, rates, a, b, df) {
  return Math.exp(logLike(x, moments(predict(full, rates, b)), df) - logLike(x, moments(predict(full, rates, a)), df));
}
// Share of trials assigned to the right rate, each judged with all other sites
export function correct(full, rates, a, b, sites) {
  const A = predict(full, rates, a), B = predict(full, rates, b), all = [...new Set(sites)];
  let hit = 0;
  for (const s of all) {
    const pa = moments(A.filter((_, i) => sites[i] !== s)), pb = moments(B.filter((_, i) => sites[i] !== s)), df = all.length - 2;
    sites.forEach((t, i) => {
      if (t !== s) return;
      hit += logLike(A[i], pa, df) > logLike(A[i], pb, df);
      hit += logLike(B[i], pb, df) > logLike(B[i], pa, df);
    });
  }
  return hit / (2 * full.length);
}
