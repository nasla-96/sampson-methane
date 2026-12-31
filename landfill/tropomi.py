"""Read the blended TROPOMI+GOSAT orbits that pass over the region and remove striping.

Destriping follows download-blended.py of Balasus et al. (after Borsdorff et al. 2024): the row-wise
background is a running median across the swath, the stripe pattern a running median of the
residual along the orbit. Window ends reproduce their slices exactly. It needs +-100 scanlines, so
it is applied to the part of each orbit within that reach of the region.
"""
import io
import re
import warnings
import numpy as np
import xarray as xr
from .config import REGION, TROPOMI_BUCKET
from .net import get

WS_ROW, WS_COL = 7, 100
N_ROWS, N_COLS = 4174, 215


def list_month(month):
    keys, token = [], ""
    xml = get(f"{TROPOMI_BUCKET}/?list-type=2&prefix=data/{month}/").decode()
    keys += re.findall(r"<Key>([^<]+\.nc)</Key>", xml)
    assert "<IsTruncated>false" in xml, "listing is longer than one page"
    return keys


def daytime_over_region(key):
    """Orbits whose start time allows a ~13:30 local overpass at 78 W."""
    hhmm = int(re.search(r"____\d{8}T(\d{4})", key).group(1))
    return 1500 <= hhmm <= 1930


def orbit_number(key):
    return int(re.search(r"_(\d{5})_", key).group(1))


def destripe(row, col, x, need):
    """Destriped values at soundings where `need`; row/col are along/across-track indices."""
    r0 = max(0, row[need].min() - WS_COL)
    r1 = min(N_ROWS, row[need].max() + WS_COL + 1)
    keep = (row >= r0) & (row < r1)
    grid = np.full((r1 - r0, N_COLS), np.nan)
    grid[row[keep] - r0, col[keep]] = x[keep]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        bg = np.full_like(grid, np.nan)
        for i in range(N_COLS):
            if i < WS_ROW:
                s = slice(0, i + WS_ROW)
            elif N_COLS - i < WS_ROW:
                s = slice(i - WS_ROW, N_COLS - 1)
            else:
                s = slice(i - WS_ROW, i + WS_ROW)
            bg[:, i] = np.nanmedian(grid[:, s], axis=1)
        res = grid - bg
        stripes = np.full_like(grid, np.nan)
        for j in np.unique(row[need]):
            if j < WS_COL:
                a, b = 0, j + WS_COL
            elif N_ROWS - j < WS_COL:
                a, b = j - WS_COL, N_ROWS - 1
            else:
                a, b = j - WS_COL, j + WS_COL
            stripes[j - r0] = np.nanmedian(res[a - r0:b - r0], axis=0)
    clean = grid - stripes
    return clean[row[need] - r0, col[need]]


def read_orbit(key, swath):
    """Soundings of one orbit over the region. swath(orbit) -> (across, along, lat, lon)."""
    ds = xr.open_dataset(io.BytesIO(get(f"{TROPOMI_BUCKET}/{key}")), engine="h5netcdf")
    lat, lon = ds["latitude"].values, ds["longitude"].values
    need = ((lat > REGION["lat"][0]) & (lat < REGION["lat"][1]) &
            (lon > REGION["lon"][0]) & (lon < REGION["lon"][1]))
    if not need.any():
        return None
    across, along, la, lo = swath(orbit_number(key))
    assert np.array_equal(la, lat) and np.array_equal(lo, lon), "swath index does not match orbit"
    x = destripe(along.astype(int), across.astype(int),
                 ds["methane_mixing_ratio_blended"].values.astype(float), need)
    sc = ds["surface_classification"].values.astype("uint8") & 0x03
    water = (sc == 1) | (sc == 3) | ((sc == 2) & (ds["chi_square_SWIR"].values > 20000))
    ok = need & ~water
    t = np.array([s.rstrip("Z") for s in ds["time_utc"].values[ok].astype(str)], dtype="datetime64[s]")
    return dict(
        lat=lat[ok], lon=lon[ok], time=t, xch4=x[ok[need]],
        xch4_striped=ds["methane_mixing_ratio_blended"].values[ok],
        lat_b=ds["latitude_bounds"].values[ok], lon_b=ds["longitude_bounds"].values[ok],
        dry_air=ds["dry_air_subcolumns"].values[ok].sum(axis=1),
        albedo=ds["surface_albedo_SWIR"].values[ok],
        precision=ds["methane_mixing_ratio_precision"].values[ok],
        orbit=np.full(ok.sum(), orbit_number(key), "int32"))
