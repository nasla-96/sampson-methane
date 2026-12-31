"""Step 2: the controlled recovery experiment.

At every comparison site and year: take the real soundings, add a simulated landfill plume carried by
one wind record, run the published estimator with the other. The estimator is linear, so
    recovered(Q) = a + g Q
where a is what it returns with no landfill and g is how much of a known emission it recovers.
Usage: 04_recovery.py [years...]
"""
import json
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill import inventory
from landfill.config import CACHE, YEARS
from landfill.load import mean_wind, near, site_wind
from landfill.oversample import Scene
from landfill.plume import response
from landfill.sites import LAT, LON

def era5_scale():
    """One factor that puts ERA5 100 m winds on the HRRR layer-mean speed (harmonic means, Sampson)."""
    obs = near(0, 2021)
    a, b = (np.hypot(*mean_wind(0, obs["time"], name=n)) for n in ("hrrr", "era5"))
    return float((1 / b).mean() / (1 / a).mean())

def job(a):
    site, year = a
    obs = near(site, year)
    out = dict(site=site, year=year, lat=LAT[site], lon=LON[site])
    if len(obs["time"]) < 300:
        return {**out, "ok": False, "why": "too few soundings"}
    u, v = mean_wind(site, obs["time"], true_north=False)       # as published
    s = Scene(obs, u, v, LAT[site], LON[site])
    d = s.dense()
    out.update(days=s.n_days, soundings=len(s.speed), wind=float(s.wind()),
               cover=float(d.mean()), cover_box=float(d[s.box].mean()))
    if out["cover"] < 0.97 or out["cover_box"] < 1:
        return {**out, "ok": False, "why": "coast or sparse coverage"}
    out["ok"] = True
    out["a"] = float(s.flux())
    out["map_sd"] = float(np.nanstd(s.enhancement()))
    resp = {}
    for name, scale in (("hrrr", 1.0), ("era5", SCALE)):
        t, uu, vv = site_wind(site, name)
        resp[name] = response(obs, LAT[site], LON[site], t, uu * scale, vv * scale)
        out[f"g_{name}"] = float(s.flux(resp[name][s.keep]))
        out[f"tg_{name}"] = float(s.template_fit(resp[name][s.keep], resp["hrrr"][s.keep]))
    out["ta"] = float(s.template_fit(s.obs["xch4"], resp["hrrr"][s.keep]))
    # the 3-sigma filter is the one step that is not linear, so the whole retrieval is rerun
    # with the plume in the data at each rate
    w = Scene(obs, u, v, LAT[site], LON[site], clip=False)
    both = [w.refit(q * np.nan_to_num(resp["era5"]), np.nan_to_num(resp["hrrr"])) for q in RATES]
    out["full"], out["full_shape"] = ([float(b[i]) for b in both] for i in (0, 1))
    # what the inventory's other sources (manure, livestock, wastewater, gas; no landfills) would look like here
    la, lo, q = inventory.sources_near(LAT[site], LON[site])
    t, uu, vv = site_wind(site, "hrrr")
    out["inv_total"] = float(q.sum())
    out["inv_a"] = float(s.flux(response(s.obs, LAT[site], LON[site], t, uu, vv, la, lo, q)))
    return out

RATES = [0, 4, 8.4, 12, 16, 20, 24, 28, 32, 37.8, 44, 50, 60]
SCALE = era5_scale()
if __name__ == "__main__":
    years = [int(y) for y in sys.argv[1:]] or YEARS
    jobs = [(s, y) for y in years for s in range(len(LAT))]
    with Pool(96) as p:
        rows = p.map(job, jobs, chunksize=1)
    (CACHE / "recovery.json").write_text(json.dumps(dict(era5_scale=SCALE, rates=RATES, rows=rows)))
    ok = [r for r in rows if r["ok"]]
    print(f"era5 scale {SCALE:.3f}; {len(ok)} usable site-years of {len(rows)}")
    for y in years:
        r = [x for x in ok if x["year"] == y and x["site"]]
        q = lambda c: np.array([x[c] for x in r])
        print(y, len(r), "sites  a: mean %.1f sd %.1f" % (q("a").mean(), q("a").std(ddof=1)),
              " g hrrr %.2f+-%.2f era5 %.2f+-%.2f" % (q("g_hrrr").mean(), q("g_hrrr").std(), q("g_era5").mean(), q("g_era5").std()),
              " max |full-linear| %.2f" % np.abs(np.array([x["full"][9] for x in r]) - q("a") - 37.8 * q("g_era5")).max())
        for x in ok:
            if x["year"] == y and x["site"] == 0: print("   Sampson", {k: round(v, 2) for k, v in x.items() if isinstance(v, float) and k not in ('lat', 'lon')})
