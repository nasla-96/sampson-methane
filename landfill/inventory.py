"""Gridded EPA inventory (Maasakkers et al. 2023, express extension 2020, 0.1 degree), landfills left out."""
import functools
import numpy as np
import xarray as xr
from .config import CACHE

SECONDS = 366 * 86400


@functools.lru_cache(1)
def field():
    """Methane from everything except landfills, Gg/yr per cell; and the manure part of it."""
    d = xr.open_dataset(CACHE / "gridded_ghgi_2020.nc")
    area = d["grid_cell_area"].values[0]
    names = [v for v in d.data_vars if v.startswith("emi_ch4") and "Landfills" not in v]
    unit = d[names[0]].attrs["units"].replace(" ", "")
    assert "molec" in unit and "cm" in unit, unit
    assert d["grid_cell_area"].attrs["units"] in ("cm2", "cm^2"), d["grid_cell_area"].attrs
    k = SECONDS / 6.02214076e23 * 16.04 * 1e-9          # molecules -> Gg
    g = {v: np.nan_to_num(d[v].values[0]) * area * k for v in names}
    return d["lat"].values, d["lon"].values, sum(g.values()), g[next(v for v in names if "Manure" in v)]


def sources_near(lat0, lon0, reach=0.7, manure_only=False):
    la, lo, tot, manure = field()
    f = manure if manure_only else tot
    i, j = np.flatnonzero(np.abs(la - lat0) < reach), np.flatnonzero(np.abs(lo - lon0) < reach)
    LO, LA = np.meshgrid(lo[j], la[i])
    q = f[np.ix_(i, j)].ravel()
    return LA.ravel()[q > 0], LO.ravel()[q > 0], q[q > 0]
