"""Soundings near a site with the three-hour mean HRRR wind attached."""
import functools
import numpy as np
from .config import CACHE, HALF_WIDTH
from .hrrr import grid_to_earth_angle
from .oversample import intersects_domain
from .sites import LAT, LON


@functools.lru_cache(1)
def region():
    z = np.load(CACHE / "tropomi_region.npz")
    return {k: z[k] for k in z.files}


@functools.lru_cache(4)
def winds(name):
    z = np.load(CACHE / f"wind_{name}.npz")
    return z["time"], z["u"].astype(float), z["v"].astype(float)


def to_earth(u, v, lon):
    a = grid_to_earth_angle(lon)
    return u * np.cos(a) + v * np.sin(a), -u * np.sin(a) + v * np.cos(a)


def site_wind(site, name="hrrr", true_north=True):
    t, u, v = winds(name)
    u, v = u[:, site], v[:, site]
    if name == "hrrr" and true_north:
        u, v = to_earth(u, v, LON[site])
    return t, u, v


def near(site, year):
    """Soundings of one year within reach of the site's domain after any rotation."""
    r = region()
    lat0, lon0 = LAT[site], LON[site]
    t0 = np.datetime64(f"{year}-01-01", "s").astype(int)
    t1 = np.datetime64(f"{year + 1}-01-01", "s").astype(int)
    m = 2 * HALF_WIDTH
    k = ((r["time"] >= t0) & (r["time"] < t1) & (np.abs(r["lat"] - lat0) < 1.2) &
         (np.abs(r["lon"] - lon0) < 1.2) & np.isfinite(r["xch4"]))
    k[k] = intersects_domain(r["lat_b"][k], r["lon_b"][k], lat0, lon0, margin=m)
    return {c: a[k] for c, a in r.items()}


def mean_wind(site, time, hours=3, name="hrrr", true_north=True):
    """Mean wind of the overpass hour and the hours before it, for each sounding."""
    t, u, v = site_wind(site, name, true_north)
    h = time // 3600
    pos = {int(a): i for i, a in enumerate(t)}
    uh, inv = np.unique(h, return_inverse=True)
    out = np.full((2, len(uh)), np.nan)
    for i, a in enumerate(uh):
        idx = [pos[a - k] for k in range(hours) if a - k in pos]
        if len(idx) == hours:
            out[:, i] = u[idx].mean(), v[idx].mean()
    return out[0][inv], out[1][inv]
