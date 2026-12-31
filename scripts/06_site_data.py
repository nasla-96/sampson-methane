"""Write the files the page reads (docs/data) and the small committed input (data/sampson_2021.npz)."""
import json
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill import ghgrp
from landfill.config import DATA, ROOT
from landfill.load import mean_wind, near, site_wind, to_earth
from landfill.oversample import Scene
from landfill.plume import response
from landfill.sites import LAT, LON

OUT = ROOT / "docs" / "data"
E = json.loads((DATA / "evidence.json").read_text())
R = json.loads((DATA / "reproduction.json").read_text())
r2 = lambda a, n=2: [None if not np.isfinite(x) else round(float(x), n) for x in np.ravel(a)]

def scene(site):
    obs = near(site, 2021)
    u, v = mean_wind(site, obs["time"], true_north=False)
    s = Scene(obs, u, v, LAT[site], LON[site])
    t, uu, vv = site_wind(site, "era5")
    k = response(s.obs, LAT[site], LON[site], t, uu * E["era5_scale"], vv * E["era5_scale"])
    return s, obs, u, v, k

def maps(site):
    s, *_, k = scene(site)
    return dict(site=site, lat=round(float(LAT[site]), 2), lon=round(float(LON[site]), 2),
                back=r2(s.enhancement()), plume=r2(s.enhancement(k), 4))

if __name__ == "__main__":
    s, obs, u, v, k = scene(0)
    np.savez_compressed(DATA / "sampson_2021.npz", u=u.astype("f4"), v=v.astype("f4"),
                        **{c: obs[c] for c in ("lat", "lon", "time", "xch4", "lat_b", "lon_b", "dry_air", "orbit")})
    o = np.argsort(s.obs["time"], kind="stable")
    days, di = np.unique(s.day[o], return_inverse=True)
    ue, ve = to_earth(s.u[o], s.v[o], LON[0])
    first = np.array([np.flatnonzero(di == i)[0] for i in range(len(days))])
    quad = lambda b, c: np.round((b[o] - c) * 1e4).astype(int)
    q = np.stack([quad(s.obs["lon_b"].astype(float), LON[0]), quad(s.obs["lat_b"].astype(float), LAT[0])], -1).reshape(-1, 8)
    json.dump(dict(date=[str(np.datetime64(int(d), "D")) for d in days], utc=[str(np.datetime64(int(s.obs["time"][o][i]), "s"))[11:16] for i in first],
                   u=r2(ue[first]), v=r2(ve[first]), day=di.tolist(), quad=q.ravel().tolist(),
                   angle=r2(s.angle[o], 4), xch4=r2(s.obs["xch4"][o], 1), wind=float(s.wind())),
              open(OUT / "soundings.json", "w"), separators=(",", ":"))
    ids = sorted({r["site"] for r in E["base"] if r["year"] == 2021})
    with Pool(18) as p:
        m = p.map(maps, ids)
    json.dump(dict(real=r2(s.enhancement()), sampson_plume=r2(s.enhancement(k), 4), sites=m), open(OUT / "maps.json", "w"), separators=(",", ":"))
    years = json.loads((DATA / "ghgrp_sampson.json").read_text())
    readings = {n: {**{c: E["readings"][n][c] for c in ("cases", "parts", "closing")},
                    "full": [[round(x, 2) for x in r[key]] for r in E["base"]],
                    "observed": E["sampson"]["2021"][a]} for n, a, key in (("box", "a", "full"), ("shape", "ta", "full_shape"))}
    json.dump(dict(low=E["low"], high=E["high"], rates=E["rates"], readings=readings,
                   where=[[r["site"], r["year"], round(r["lat"], 2), round(r["lon"], 2)] for r in E["base"]],
                   gains={y: [E["sampson"][y]["g_hrrr"], E["sampson"][y]["g_era5"]] for y in E["sampson"]},
                   inventory_signal=E["sampson"]["2021"]["inv_a"], reproduction=R,
                   ghgrp=years, rebuilt=ghgrp.rebuild(years["2021"])), open(OUT / "evidence.json", "w"), separators=(",", ":"))
    print(len(di), "soundings", len(days), "days;", len(ids), "comparison sites", {f.name: f.stat().st_size for f in OUT.iterdir()})
