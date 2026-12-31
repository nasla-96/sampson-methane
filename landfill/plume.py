"""Forward model: the methane column a landfill would add to each TROPOMI sounding.

A steady source releases one Gaussian puff a minute. Puffs drift with hourly winds (linear in time
between hours) for up to six hours and spread with travel distance. The column enhancement is averaged
over the true footprint of every sounding, at the minute it was measured. The result is linear in
the emission rate, so one run at 1 Gg/yr serves every rate.
"""
import numpy as np
from numba import njit
from .config import HOURS_PER_YEAR, M_CH4
from .oversample import R_EARTH

DT = 60.0                 # s between puffs
HOURS = 6.0               # length of plume history
SOURCE_SIGMA = 300.0      # m; the landfill's waste footprint is 0.87 km2 (GHGRP 2021)
SUB = 10                  # footprint is sampled SUB x SUB
KG_S_PER_GG = 1e6 / (HOURS_PER_YEAR * 3600)


def spread(distance):
    """Briggs rural, stability class C (m)."""
    return np.sqrt(SOURCE_SIGMA ** 2 + (0.11 * distance / np.sqrt(1 + 1e-4 * distance)) ** 2)


def _subpoints():
    s = (np.arange(SUB) + 0.5) / SUB
    a, b = [q.ravel() for q in np.meshgrid(s, s)]
    return np.stack([(1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b])


_BIL = _subpoints()


@njit(cache=True, fastmath=True)
def _sum_puffs(px, py, first, cx, cy, sig, sx, sy, q):
    """Footprint-mean column of all puffs from all sources (offsets sx, sy; rates q)."""
    out = np.zeros(px.shape[0])
    for i in range(px.shape[0]):
        k = first[i]
        total = 0.0
        for j in range(len(sx)):
            mx, my = px[i].mean() - sx[j], py[i].mean() - sy[j]
            for n in range(cx.shape[1]):
                s2 = sig[k, n] ** 2
                far = 9000.0 + 5 * sig[k, n]                 # half a footprint plus five sigma
                if abs(mx - cx[k, n]) > far or abs(my - cy[k, n]) > far:
                    continue
                c = 0.0
                for p in range(px.shape[1]):
                    dx, dy = px[i, p] - sx[j] - cx[k, n], py[i, p] - sy[j] - cy[k, n]
                    r2 = (dx * dx + dy * dy) / s2
                    if r2 < 25:
                        c += np.exp(-0.5 * r2)
                total += q[j] * c / (2 * np.pi * s2 * px.shape[1])
        out[i] = total * DT
    return out


def response(obs, lat0, lon0, t_wind, u, v, lat_src=None, lon_src=None, rate=None):
    """ppb per Gg/yr for each sounding. u, v: hourly wind toward east and north at (lat0, lon0).

    lat_src, lon_src, rate: optional arrays of other sources (Gg/yr) carried by the same wind.
    """
    lat_src = np.atleast_1d(np.asarray(lat0 if lat_src is None else lat_src, float))
    lon_src = np.atleast_1d(np.asarray(lon0 if lon_src is None else lon_src, float))
    rate = np.ones(len(lat_src)) if rate is None else np.asarray(rate, float)
    my = np.radians(1) * R_EARTH
    mx = my * np.cos(np.radians(lat0))
    px = ((obs["lon_b"].astype(float) - lon0) * mx) @ _BIL
    py = ((obs["lat_b"].astype(float) - lat0) * my) @ _BIL
    tw = t_wind * 3600.0
    ages = np.arange(0, HOURS * 3600, DT) + DT / 2
    uniq, first = np.unique(obs["time"] // 60, return_inverse=True)
    cx, cy, sig = (np.empty((len(uniq), len(ages))) for _ in range(3))
    for k, m in enumerate(uniq):
        t = m * 60.0 + 30.0 - ages
        i = max(np.searchsorted(tw, t[-1]) - 1, 0)
        w = slice(i, i + int(HOURS) + 3)
        ut, vt = np.interp(t, tw[w], u[w]), np.interp(t, tw[w], v[w])
        # a puff of age n has moved with every wind since its release
        cx[k], cy[k] = np.cumsum(ut) * DT, np.cumsum(vt) * DT
        sig[k] = spread(np.cumsum(np.hypot(ut, vt)) * DT)
    out = _sum_puffs(px, py, first, cx, cy, sig, (lon_src - lon0) * mx, (lat_src - lat0) * my, rate)
    return out * KG_S_PER_GG / M_CH4 / obs["dry_air"] * 1e9
