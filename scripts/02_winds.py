"""Winds at Sampson and the comparison sites for every hour the analysis needs.

HRRR: the overpass hour and the five before it. The retrieval uses three, the plume model all six.
ERA5: 100 m wind for the same hours, used as an independent wind. Hours already on disk are kept.
Usage: 02_winds.py hrrr|era5
"""
import json
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill import hrrr
from landfill.config import CACHE, ERA5_ZARR
from landfill.net import get
from landfill.sites import LAT, LON

H = np.timedelta64(1, "h")

def hours():
    t = np.load(CACHE / "tropomi_region.npz")["time"].astype("datetime64[s]").astype("datetime64[h]")
    out = set()
    for h in np.unique(t):
        out |= {h - k * H for k in range(6)}
    return np.array(sorted(out))

CELLS = hrrr.cells_within(LAT, LON)
def job_hrrr(h):
    r = hrrr.layer_wind(h, CELLS)
    return (np.full(len(LAT), np.nan),) * 2 if r is None else r

def job_era5(h):
    from numcodecs import Blosc
    k = int((h - np.datetime64("1900-01-01T00")) / H)
    fi, fj = (90 - LAT) / 0.25, (LON % 360) / 0.25
    i, j = np.floor(fi).astype(int), np.floor(fj).astype(int)
    a, b = fi - i, fj - j
    out = []
    for v in ("100m_u_component_of_wind", "100m_v_component_of_wind"):
        z = np.frombuffer(Blosc().decode(get(f"{ERA5_ZARR}/{v}/{k}.0.0")), "<f4").reshape(721, 1440)
        out.append((1-a)*(1-b)*z[i, j] + a*(1-b)*z[i+1, j] + (1-a)*b*z[i, j+1] + a*b*z[i+1, j+1])
    return out

if __name__ == "__main__":
    which = sys.argv[1]
    path = CACHE / f"wind_{which}.npz"
    hs, have = hours(), {}
    if path.exists():
        z = np.load(path)
        have = {int(t): (u, v) for t, u, v in zip(z["time"], z["u"], z["v"])}
    todo = [h for h in hs if int(h.astype("int64")) not in have]
    print(which, len(hs), "hours,", len(todo), "to read", flush=True)
    with Pool(96 if which == "hrrr" else 32) as p:
        for h, r in zip(todo, p.map(job_hrrr if which == "hrrr" else job_era5, todo, chunksize=4)):
            have[int(h.astype("int64"))] = r
    t = np.array(sorted(have))
    u, v = (np.array([have[k][i] for k in t], "float32") for i in (0, 1))
    print("missing hours:", int(np.isnan(u[:, 0]).sum()))
    np.savez_compressed(path, time=t, u=u, v=v)
