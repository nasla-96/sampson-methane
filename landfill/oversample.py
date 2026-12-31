"""Wind rotation, tessellation oversampling and the cross-sectional flux estimate.

This follows Balasus et al. (2025) step by step, including the choices that matter in detail:
rotation is done in longitude/latitude degrees, and the 3-sigma filter comes before the wind filter.
The averaging weights are kept as a sparse matrix W (grid cells x soundings), so anything measured
by the same soundings (a simulated plume, for example) can be averaged and quantified identically.
"""
import numpy as np
import shapely
from scipy import sparse
from .config import (CSF_HALF, CSF_LENGTH, HALF_WIDTH, HOURS_PER_YEAR, M_CH4, MIN_LAYERS, RES,
                     SIGMA_CLIP, WIND_RANGE)

R_EARTH = 6371008.8


def grid(lat0, lon0):
    """Cell centres of the 61 x 61 grid, centred on the source rounded to 0.01 degrees."""
    n = int(round(2 * HALF_WIDTH / RES)) + 1
    la = np.linspace(round(lat0, 2) - HALF_WIDTH, round(lat0, 2) + HALF_WIDTH, n)
    lo = np.linspace(round(lon0, 2) - HALF_WIDTH, round(lon0, 2) + HALF_WIDTH, n)
    LO, LA = np.meshgrid(lo, la)
    return LA.ravel(), LO.ravel()


def rotate(lon, lat, lon0, lat0, angle, stretch=1.0):
    """Rotate about the source. stretch=cos(lat) rotates in true distance rather than in degrees."""
    x, y = (lon - lon0) * stretch, lat - lat0
    c, s = np.cos(angle), np.sin(angle)
    return lon0 + (x * c - y * s) / stretch, lat0 + x * s + y * c


def weights(lat_b, lon_b, angle, lat0, lon0, stretch=1.0):
    """Rotated footprints averaged onto the grid. Returns W (weights) and L (layers)."""
    gla, glo = grid(lat0, lon0)
    area = np.abs(shapely.area(shapely.polygons(np.stack([lon_b, lat_b], -1))))
    rx, ry = rotate(lon_b, lat_b, lon0, lat0, angle[:, None], stretch)
    poly = shapely.polygons(np.stack([rx, ry], -1))
    h = RES / 2
    cells = shapely.box(glo - h, gla - h, glo + h, gla + h)
    tree = shapely.STRtree(poly)
    ci, si = tree.query(cells, predicate="intersects")
    part = shapely.area(shapely.intersection(cells[ci], poly[si]))
    shape = (len(cells), len(poly))
    # area ratios in degrees equal those in metres to better than 0.5 % within the domain
    W = sparse.csr_matrix((part / area[si], (ci, si)), shape)
    L = sparse.csr_matrix((part / RES ** 2, (ci, si)), shape)
    return W, L


def intersects_domain(lat_b, lon_b, lat0, lon0, angle=None, margin=0.0, stretch=1.0):
    h = HALF_WIDTH + RES / 2 + margin
    c = (round(lon0, 2), round(lat0, 2))
    if angle is not None:
        lon_b, lat_b = rotate(lon_b, lat_b, lon0, lat0, angle[:, None], stretch)
    return shapely.intersects(shapely.polygons(np.stack([lon_b, lat_b], -1)),
                              shapely.box(c[0] - h, c[1] - h, c[0] + h, c[1] + h))


class Scene:
    """One site and year: the soundings kept, their weights and the flux estimator."""

    def __init__(self, obs, u, v, lat0, lon0, stretch=1.0, clip=True):
        """obs: dict of sounding arrays near the site; u, v: wind (m/s) for each sounding."""
        self.lat0, self.lon0, self.stretch = lat0, lon0, stretch
        speed = np.hypot(u, v)
        angle = -np.arctan2(v, u)
        k = np.isfinite(speed)
        k[k] &= intersects_domain(obs["lat_b"][k], obs["lon_b"][k], lat0, lon0, angle[k], stretch=stretch)
        x = obs["xch4"]
        self.input_x, self.hit = x, np.flatnonzero(k)
        if clip and k.sum() > 1:                                      # order of filters as published
            m, s = x[k].mean(), x[k].std(ddof=1)
            k &= np.abs(x - m) < SIGMA_CLIP * s
        k &= (speed > WIND_RANGE[0]) & (speed < WIND_RANGE[1])
        self.keep = np.flatnonzero(k)
        self.obs = {c: a[k] for c, a in obs.items()}
        self.u, self.v, self.speed, self.angle = u[k], v[k], speed[k], angle[k]
        self.day = self.obs["time"] // 86400
        self.W, self.L = weights(self.obs["lat_b"], self.obs["lon_b"], self.angle, lat0, lon0, stretch)
        self.gla, self.glo = grid(lat0, lon0)
        dlon = self.glo + 0.005 - lon0
        dlat = np.abs(self.gla - lat0)
        self.box = (dlon > 0) & (dlon < CSF_LENGTH) & (dlat < CSF_HALF)
        self.height = R_EARTH * np.radians(RES)

    @property
    def n_days(self):
        return len(np.unique(self.day))

    def average(self, x, count=None):
        """Oversampled field; count holds how often each sounding is used (bootstrap)."""
        w = np.ones(len(self.speed)) if count is None else count
        den = self.W @ w
        with np.errstate(invalid="ignore", divide="ignore"):
            return (self.W @ (w * x)) / den

    def wind(self, count=None):
        w = np.ones(len(self.speed)) if count is None else count
        return w.sum() / (w / self.speed).sum()

    def dense(self, count=None):
        w = np.ones(len(self.speed)) if count is None else count
        return self.L @ w >= MIN_LAYERS

    def transects(self, x, count=None, air=None):
        """Emission rate (Gg/yr) at each downwind distance, from soundings x (ppb)."""
        f = self.average(x, count)
        ok = self.dense(count) & np.isfinite(f)
        air = self.average(self.obs["dry_air"], count) if air is None else air
        bg = f[ok & ~self.box].mean()
        q = ok & self.box
        mass = (f[q] - bg) * 1e-9 * air[q] * M_CH4 * self.height
        cols, inv = np.unique(np.round(self.glo[q], 4), return_inverse=True)
        return np.bincount(inv, mass) * self.wind(count) * 3600 * HOURS_PER_YEAR * 1e-6

    def flux(self, x=None, count=None):
        return self.transects(self.obs["xch4"] if x is None else x, count).mean()

    def enhancement(self, x=None):
        f = self.average(self.obs["xch4"] if x is None else x)
        ok = self.dense() & np.isfinite(f)
        f = f - f[ok & ~self.box].mean()
        f[~ok] = np.nan
        return f

    def refit(self, extra, template):
        """Flux and shape fit after adding `extra` (ppb, one value per input sounding), with the outlier filter redone.
        Needs a Scene made with clip=False; the geometry is reused."""
        x = self.input_x + extra
        m, s = x[self.hit].mean(), x[self.hit].std(ddof=1)
        x = x[self.keep]
        c = (np.abs(x - m) < SIGMA_CLIP * s).astype(float)
        return self.flux(x, count=c), self.template_fit(x, template[self.keep], count=c)

    def template_fit(self, x, k, count=None):
        """Rate from fitting the whole averaged map with the simulated plume, a level and two slopes."""
        f, t = self.average(x, count), self.average(k, count)
        ok = self.dense(count) & np.isfinite(f)
        A = np.c_[t, np.ones(len(t)), self.glo - self.lon0, self.gla - self.lat0][ok]
        return np.linalg.lstsq(A, f[ok], rcond=None)[0][0]

    def published_interval(self, n=10000, seed=0):
        """Their 95 % interval: resample background cells, winds and transects."""
        rng = np.random.default_rng(seed)
        f = self.average(self.obs["xch4"]); ok = self.dense() & np.isfinite(f)
        air = self.average(self.obs["dry_air"])
        q = ok & self.box
        _, inv = np.unique(np.round(self.glo[q], 4), return_inverse=True)
        k = air[q] * 1e-9 * M_CH4 * self.height
        a, b = np.bincount(inv, k * f[q]), np.bincount(inv, k)
        bgv, s, nt = f[ok & ~self.box], 1 / self.speed, len(a)
        # means of thousands of resampled values: drawn from their normal limit
        bg = rng.normal(bgv.mean(), bgv.std() / np.sqrt(len(bgv)), (n, nt))
        U = 1 / rng.normal(s.mean(), s.std() / np.sqrt(len(s)), (n, nt))
        e = (a - b * bg) * U * 3600 * HOURS_PER_YEAR * 1e-6
        e = np.take_along_axis(e, rng.integers(0, nt, (n, nt)), 1).mean(1)
        return np.percentile(e, [2.5, 97.5])
