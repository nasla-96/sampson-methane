import numpy as np
import pytest
from landfill import hrrr, plume, tropomi
from landfill.config import HALF_WIDTH, M_CH4
from landfill.oversample import R_EARTH, Scene, rotate

LAT0, LON0 = 34.98, -78.46


def pixels(size, half, air=3.57e5, time=200 * 86400 + 18 * 3600, shift=(0, 0)):
    """A tiling of square soundings (degrees) around the site."""
    c = np.arange(-half, half + size / 2, size)
    x, y = [a.ravel() for a in np.meshgrid(c + shift[0], c + shift[1])]
    h = size / 2
    lon_b = LON0 + x[:, None] + np.array([-h, h, h, -h])
    lat_b = LAT0 + y[:, None] + np.array([-h, -h, h, h])
    n = len(x)
    return dict(lat=LAT0 + y, lon=LON0 + x, lat_b=lat_b, lon_b=lon_b, dry_air=np.full(n, air),
                time=np.full(n, time), xch4=np.zeros(n))


def wind(u, v, time=200 * 86400 + 18 * 3600):
    t = np.arange(time // 3600 - 8, time // 3600 + 3)
    return t, np.full(len(t), float(u)), np.full(len(t), float(v))


@pytest.mark.parametrize("u,v", [(4, 0), (-3, 2), (0, -5)])
def test_plume_conserves_mass(u, v):
    """The simulated columns, summed over the ground, hold exactly what was emitted."""
    o = pixels(0.04, 1.6)
    k = plume.response(o, LAT0, LON0, *wind(u, v))
    m = np.radians(0.04) * R_EARTH
    kg = (k * 1e-9 * o["dry_air"] * M_CH4).sum() * m * m * np.cos(np.radians(LAT0))
    assert kg == pytest.approx(plume.KG_S_PER_GG * plume.HOURS * 3600, rel=0.01)


def test_flux_through_a_line_is_the_emission_rate():
    o = pixels(0.01, 0.35)
    k = plume.response(o, LAT0, LON0, *wind(4, 0))
    line = np.abs(o["lon"] - LON0 - 0.15) < 0.004
    kg_m = (k[line] * 1e-9 * o["dry_air"][line] * M_CH4).sum() * np.radians(0.01) * R_EARTH
    assert kg_m * 4 / plume.KG_S_PER_GG == pytest.approx(1, rel=0.02)


def test_plume_goes_where_the_wind_blows():
    o = pixels(0.02, 0.3)
    k = plume.response(o, LAT0, LON0, *wind(0, 4))
    assert (k * (o["lat"] - LAT0)).sum() > 0 and abs((k * (o["lon"] - LON0)).sum()) < 1e-9


def test_rotation_turns_any_wind_to_the_east():
    for u, v in [(3, 1), (-2, 5), (0, -4)]:
        x, y = rotate(LON0 + u, LAT0 + v, LON0, LAT0, -np.arctan2(v, u))
        assert x - LON0 == pytest.approx(np.hypot(u, v)) and y == pytest.approx(LAT0)


def test_estimator_with_ideal_sampling_recovers_the_rate():
    """Tiny footprints and a steady wind still return less than was emitted, for two known reasons:
    the plume continues past the flux box into the background area (about 20 x 20 cells of plume over
    3500 background cells, 11 %), and the first transects cross a plume that is only forming."""
    n = 45                                            # days, to pass the 40-layer rule
    base = pixels(0.02, 0.75)
    k = plume.response(base, LAT0, LON0, *wind(4, 0))
    o = {c: np.concatenate([a] * n) for c, a in base.items()}
    o["time"] = np.concatenate([base["time"] + d * 86400 for d in range(n)])
    o["xch4"] = 30 * np.tile(k, n)
    m = len(o["time"])
    s = Scene(o, np.full(m, 4.0), np.zeros(m), LAT0, LON0, clip=False)
    gain = s.transects(s.obs["xch4"]) / 30
    background_loss = 20 * 20 / (61 * 61 - 200)
    assert gain[3:].mean() == pytest.approx(1 - background_loss, abs=0.02)
    assert 0.78 < gain.mean() < 0.88


def test_hrrr_projection_matches_the_grid_file():
    x, y = hrrr.grid_xy(21.138123, 237.280472)
    assert abs(x) < 1e-6 and abs(y) < 1e-6
    assert len(hrrr.cells_within([34.983], [-78.464])[0]) == 8


def test_destriping_removes_a_stripe_and_keeps_a_plume():
    rng = np.random.default_rng(0)
    row, col = [a.ravel() for a in np.meshgrid(np.arange(1000, 1260), np.arange(215), indexing="ij")]
    x = 1850 + rng.normal(0, 1, len(row))
    x[col == 90] += 12
    spot = (np.abs(row - 1130) < 2) & (np.abs(col - 120) < 2)
    x[spot] += 40
    need = (row > 1110) & (row < 1150)
    y = tropomi.destripe(row, col, x, need)
    assert abs(y[col[need] == 90].mean() - 1850) < 1
    assert y[spot[need]].mean() - 1850 > 38
