"""Step 1: does this pipeline return the published numbers for Sampson, 2019-2023?

Also re-runs each year with the HRRR wind vectors turned from the model grid to true north, and with
the rotation done in true distance instead of degrees.
"""
import json
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill.config import DATA, YEARS
from landfill.load import mean_wind, near
from landfill.oversample import Scene
from landfill.sites import LAT, LON

# Balasus et al. (2025), Figure 1: estimate, 95 % interval, days, wind (m/s)
PUBLISHED = {2019: (26, 23, 29, 124, 3.3), 2020: (28, 27, 29, 113, 3.5), 2021: (34, 29, 39, 123, 3.7),
             2022: (29, 25, 33, 126, 3.4), 2023: (33, 29, 36, 119, 3.2)}
VARIANTS = {"published": (False, 1.0), "true_north": (True, 1.0),
            "true_north_distance": (True, float(np.cos(np.radians(LAT[0]))))}

def tilt(s):
    """Direction (deg) from the source to the enhancement-weighted centre of the downwind plume."""
    f = s.enhancement()
    dx, dy = (s.glo - s.lon0) * np.cos(np.radians(s.lat0)), s.gla - s.lat0
    q = (dx > 0.03) & (dx < 0.25) & (np.abs(dy) < 0.15) & np.isfinite(f)
    w = np.clip(f[q], 0, None)
    return float(np.degrees(np.arctan2((w * dy[q]).sum(), (w * dx[q]).sum())))

def job(a):
    year, name = a
    north, stretch = VARIANTS[name]
    obs = near(0, year)
    u, v = mean_wind(0, obs["time"], true_north=north)
    s = Scene(obs, u, v, LAT[0], LON[0], stretch)
    lo, hi = s.published_interval()
    return dict(year=year, variant=name, estimate=s.flux(), lo=lo, hi=hi, days=s.n_days,
                wind=float(s.wind()), soundings=len(s.speed), tilt_deg=tilt(s),
                transects=s.transects(s.obs["xch4"]).tolist())

if __name__ == "__main__":
    with Pool(15) as p:
        rows = p.map(job, [(y, n) for n in VARIANTS for y in YEARS], chunksize=1)
    for r in rows:
        e, lo, hi, d, w = PUBLISHED[r["year"]]
        print(f"{r['variant']:20s} {r['year']}  {r['estimate']:5.1f} [{r['lo']:.1f}-{r['hi']:.1f}] {r['days']} d {r['wind']:.2f} m/s"
              f" tilt {r['tilt_deg']:6.1f} | published {e} [{lo}-{hi}] {d} d {w}")
    (DATA / "reproduction.json").write_text(json.dumps(
        dict(published={str(k): v for k, v in PUBLISHED.items()}, runs=rows), indent=1))
