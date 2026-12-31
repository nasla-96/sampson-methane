"""HRRR winds averaged over the lowest 100 hPa, as in Balasus et al. (pressure weighted, F00 analysis).

Only the GRIB messages that are needed are read, by byte range, and only grid cells within 5 km of
a list of points are kept.
"""
import numpy as np
import eccodes as ec
from .config import HRRR_BUCKET
from .net import get

RAD = 6371229.0
_LEVELS = range(1, 21)


def grid_xy(lat, lon):
    """HRRR Lambert conformal grid indices (float) of points."""
    p0 = np.radians(38.5)
    n = np.sin(p0)
    F = np.cos(p0) * np.tan(np.pi / 4 + p0 / 2) ** n / n
    def proj(la, lo):
        rho = RAD * F / np.tan(np.pi / 4 + np.radians(la) / 2) ** n
        th = n * np.radians((np.asarray(lo) % 360) - 262.5)
        return rho * np.sin(th), -rho * np.cos(th)
    x0, y0 = proj(21.138123, 237.280472)
    x, y = proj(np.asarray(lat, float), np.asarray(lon, float))
    return (x - x0) / 3000.0, (y - y0) / 3000.0


def cells_within(lat, lon, radius_km=5.0):
    """Flat indices of the HRRR cells within radius of each point."""
    fx, fy = grid_xy(lat, lon)
    out = []
    for x, y in zip(np.atleast_1d(fx), np.atleast_1d(fy)):
        i, j = np.meshgrid(np.arange(int(x) - 3, int(x) + 5), np.arange(int(y) - 3, int(y) + 5))
        near = np.hypot(i - x, j - y) * 3.0 < radius_km
        out.append((j[near] * 1799 + i[near]).astype(int))
    return out


def _decode(buf, cells):
    h = ec.codes_new_from_message(buf)
    try:
        v = ec.codes_get_values(h)
        return np.stack([v[c].mean() for c in cells]), [v[c] for c in cells]
    finally:
        ec.codes_release(h)


def layer_wind(when, cells):
    """(u, v) relative to the grid at one hour for each point, or None if the analysis is missing."""
    t = when.astype("datetime64[s]").item()
    url = f"{HRRR_BUCKET}/hrrr.{t:%Y%m%d}/conus/hrrr.t{t:%H}z.wrfnatf00.grib2"
    idx = get(url + ".idx")
    if idx is None:
        return None
    lines = idx.decode().splitlines()
    off = [int(l.split(":")[1]) for l in lines]
    where = {":".join(l.split(":")[3:5]): k for k, l in enumerate(lines)}
    def msg(name):
        k = where[name]
        return _decode(get(url, off[k], off[k + 1]), cells)[1]
    ps = msg("PRES:surface")
    num_u = [np.zeros(len(c)) for c in cells]
    num_v = [np.zeros(len(c)) for c in cells]
    den = [np.zeros(len(c)) for c in cells]
    for lev in _LEVELS:
        p = msg(f"PRES:{lev} hybrid level")
        inside = [a > (b - 10000.0) for a, b in zip(p, ps)]
        if not any(m.any() for m in inside):
            break
        u, v = msg(f"UGRD:{lev} hybrid level"), msg(f"VGRD:{lev} hybrid level")
        for q in range(len(cells)):
            w = p[q] * inside[q]
            num_u[q] += w * u[q]; num_v[q] += w * v[q]; den[q] += w
    else:
        raise RuntimeError("100 hPa layer is deeper than the levels read")
    return (np.array([(a / d).mean() for a, d in zip(num_u, den)]),
            np.array([(a / d).mean() for a, d in zip(num_v, den)]))


def grid_to_earth_angle(lon):
    """Angle (rad) between HRRR grid north and true north. Balasus et al. use grid-relative winds."""
    return np.sin(np.radians(38.5)) * np.radians((np.asarray(lon) % 360) - 262.5)
