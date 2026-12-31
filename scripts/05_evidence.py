"""Step 3: is 8.4 or 37.8 Gg/yr better supported in 2021, and how close can two rates get?

Two ways of reading the same averaged map are judged side by side:
  box    the published cross-sectional flux estimate
  shape  a least-squares fit of the whole map with the simulated plume, a level and two slopes
"""
import csv
import json
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill.config import CACHE, DATA, GHGRP_ID
from landfill.evidence import consistent_range, correct_fraction, moments, ratio
from landfill.sites import LAT, LON

ISOLATION_KM, ISOLATION_GG = 30.0, 1.0      # Sampson itself passes this rule
LOW, HIGH = 8.3999, 37.80212                # Gg, EPA GHGRP 2021, Equations HH-8 and HH-6
READINGS = {"box": ("a", "g_hrrr", "full"), "shape": ("ta", "tg_hrrr", "full_shape")}


def isolated(site, km=ISOLATION_KM, gg=ISOLATION_GG):
    for f in csv.DictReader(open(DATA / "ghgrp_methane_facilities_2021.csv")):
        if int(f["ghgrp_id"]) == GHGRP_ID or float(f["ch4_gg"]) < gg:
            continue
        dy = (float(f["lat"]) - LAT[site]) * 111.2
        dx = (float(f["lon"]) - LON[site]) * 111.2 * np.cos(np.radians(LAT[site]))
        if np.hypot(dx, dy) < km:
            return False
    return True


def summary(rows, full, x, extra=0.0):
    sites = [r["site"] for r in rows]
    df = len(set(sites)) - 1
    m0, s0 = moments(full, rates, 0)
    return dict(sites=df + 1, experiments=len(rows), observed=x, offset=m0, spread=s0,
                at_low=moments(full, rates, LOW), at_high=moments(full, rates, HIGH),
                reach_observed_at_low=int(sum(np.interp(LOW, rates, f) >= x for f in full)),
                ratio=ratio(x, full, rates, LOW, HIGH, df, extra),
                correct=correct_fraction(full, rates, LOW, HIGH, sites),
                consistent=consistent_range(x, full, rates, df))


def spread_parts(rows, key):
    """Year-to-year and persistent parts of the spread, from sites with all five years."""
    by = {}
    for r in rows:
        by.setdefault(r["site"], []).append(r[key])
    M = np.array([v for v in by.values() if len(v) == 5])
    w = M.var(1, ddof=1).mean()
    return dict(yearly=w ** .5, persistent=max(M.mean(1).var(ddof=1) - w / 5, 0) ** .5)


d = json.loads((CACHE / "recovery.json").read_text())
rates = d["rates"]
ok = [r for r in d["rows"] if r["ok"]]
sampson = {r["year"]: r for r in ok if r["site"] == 0}
others = [r for r in ok if r["site"]]
base = [r for r in others if isolated(r["site"])]
out = {}
for name, (a, g, key) in READINGS.items():
    x = sampson[2021][a]
    get = lambda rows: [r[key] for r in rows]
    y21 = [r for r in base if r["year"] == 2021]
    far = [r for r in others if isolated(r["site"], 35)]
    cases = {
        "Main analysis": summary(base, get(base), x),
        "2021 scenes only": summary(y21, get(y21), x),
        "Every comparison site, no isolation rule": summary(others, get(others), x),
        "Isolation rule at 35 km": summary(far, get(far), x),
        "Plume simulated with the retrieval's own winds": summary(base, [[r[a] + q * r[g] for q in rates] for r in base], x),
        "10 % systematic wind-speed error added": summary(base, get(base), x, 0.10),
        "20 % systematic wind-speed error added": summary(base, get(base), x, 0.20),
    }
    if name == "box":
        cases["Other inventory sources subtracted"] = summary(base, get(base), x - sampson[2021]["inv_a"])
    full, sites = get(base), [r["site"] for r in base]
    df = len(set(sites)) - 1
    c = np.sqrt(LOW * HIGH)
    closing = []
    for f in np.linspace(0, .95, 20):       # both rates move toward their geometric mean
        lo, hi = c * (LOW / c) ** (1 - f), c * (HIGH / c) ** (1 - f)
        closing.append((lo, hi, ratio(x, full, rates, lo, hi, df), correct_fraction(full, rates, lo, hi, sites)))
    out[name] = dict(cases=cases, parts=spread_parts(base, a), closing=closing)
    print("==", name, out[name]["parts"])
    for k, s in cases.items():
        print(f"{k:48s} n={s['sites']:2d}/{s['experiments']:3d} obs {s['observed']:.1f} spread {s['spread']:.1f} "
              f"@low {s['at_low'][0]:.1f}+-{s['at_low'][1]:.1f} @high {s['at_high'][0]:.1f}+-{s['at_high'][1]:.1f} "
              f"LR {s['ratio']:.1f} correct {s['correct']:.2f} reach {s['reach_observed_at_low']} consistent {s['consistent'][0]:.0f}-{s['consistent'][1]:.0f}")
    print("  closing:", " ".join(f"{a:.1f}/{b:.1f}:{l:.1f}({p:.2f})" for a, b, l, p in closing[::2]))
    v = np.array([f[0] for f in full]); z = (v - v.mean()) / v.std(ddof=1)
    print("  z range %.1f..%.1f" % (z.min(), z.max()), "Sampson by year", [round(sampson[y][a], 1) for y in sampson])

keep = ("site", "year", "lat", "lon", "days", "a", "ta", "full", "full_shape")
json.dump(dict(low=LOW, high=HIGH, isolation=[ISOLATION_KM, ISOLATION_GG], rates=rates, era5_scale=d["era5_scale"],
               readings=out, sampson=sampson, base=[{k: r[k] for k in keep} for r in base]),
          open(DATA / "evidence.json", "w"), indent=1, default=float)
