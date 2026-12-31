"""Terrain, aerial images, hourly winds and state outlines for the visual page (docs/visual)."""
import io
import json
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
import shapefile
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill.config import ROOT, SITE_LAT, SITE_LON
from landfill.load import site_wind
from landfill.net import get

IMG = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export"
DEM = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
STATES = "https://www2.census.gov/geo/tiger/GENZ2021/shp/cb_2021_us_state_20m.zip"
OUT = ROOT / "docs"
# centre and half size (degrees lon, lat): the landfill, and the area of the satellite maps
VIEWS = {"site": (-78.4602, 34.9812, 0.0137, 0.01122), "area": (SITE_LON, SITE_LAT, 0.305, 0.305)}
SIZE = {"site": (1400, 161), "area": (1800, 121)}

def bbox(v):
    lo, la, a, b = VIEWS[v]
    return f"{lo - a},{la - b},{lo + a},{la + b}"

def image(v):
    n = SIZE[v][0]
    raw = get(f"{IMG}?bbox={bbox(v)}&bboxSR=4326&imageSR=4326&size={n},{n}&format=jpg&f=image", timeout=90)
    Image.open(io.BytesIO(raw)).convert("RGB").save(OUT / "img" / f"{v}3d.jpg", quality=78)

def terrain(v):
    n = SIZE[v][1]
    raw = get(f"{DEM}?bbox={bbox(v)}&bboxSR=4326&imageSR=4326&size={n},{n}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image", timeout=90)
    z = np.array(Image.open(io.BytesIO(raw)), float)          # north to south, metres
    assert z.shape == (n, n) and z.min() > -20 and z.max() < 400, (z.shape, z.min(), z.max())
    return dict(n=n, z=np.round(z, 1).ravel().tolist())

def outlines():
    z = zipfile.ZipFile(io.BytesIO(get(STATES)))
    part = {e: io.BytesIO(z.read(next(f for f in z.namelist() if f.endswith(e)))) for e in (".shp", ".dbf", ".shx")}
    out = []
    for r in shapefile.Reader(shp=part[".shp"], dbf=part[".dbf"], shx=part[".shx"]).shapeRecords():
        if r.record["STUSPS"] not in ("NC", "SC", "VA", "GA", "TN", "KY", "WV", "MD"): continue
        p = r.shape.points; ends = list(r.shape.parts) + [len(p)]
        out += [[r.record["STUSPS"], [round(c, 3) for q in p[a:b] for c in q]] for a, b in zip(ends[:-1], ends[1:])]
    return out

if __name__ == "__main__":
    with ThreadPoolExecutor(6) as ex:
        ims = [ex.submit(image, v) for v in VIEWS]
        dem = {v: ex.submit(terrain, v) for v in VIEWS}
        st = ex.submit(outlines)
        [f.result() for f in ims]
        dem = {k: f.result() for k, f in dem.items()}
        st = st.result()
    d = json.loads((OUT / "data/soundings.json").read_text())
    t, u, v = site_wind(0)
    pos = {int(a): i for i, a in enumerate(t)}
    hourly = []                                              # overpass hour first, then back in time
    for date, utc in zip(d["date"], d["utc"]):
        h = int(np.datetime64(f"{date}T{utc}", "h").astype("int64"))
        hourly.append([round(float(a[pos[h - k]]), 2) for k in range(6) for a in (u, v)])
    (OUT / "data/scene.json").write_text(json.dumps(dict(
        views={k: VIEWS[k] for k in VIEWS}, terrain=dem, hourly=hourly), separators=(",", ":")))
    (OUT / "data/states.json").write_text(json.dumps(st, separators=(",", ":")))
    z = np.array(dem["site"]["z"]); print("landfill terrain", z.min(), np.median(z), z.max(), "area", min(dem["area"]["z"]), max(dem["area"]["z"]))
    print({f: (OUT / f).stat().st_size for f in ("data/scene.json", "data/states.json", "img/site3d.jpg", "img/area3d.jpg")})
