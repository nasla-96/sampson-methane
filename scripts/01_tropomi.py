"""Extract destriped soundings over the region for every year. Needs only the network."""
import json
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill import pickle_index, tropomi
from landfill.config import CACHE, YEARS

def job(args):
    key, i0, i1 = args
    (o1, _), (o2, _), _ = BLOCKS
    def swath(_):
        r = pickle_index.read
        # blocks hold one row per column, in the DataFrame's column order
        if i0 is None:
            raise LookupError("orbit is not in the swath index")
        return (r(o1, "<i2", i0, i1), r(o1, "<i2", N + i0, N + i1),
                r(o2, "<f4", i0, i1), r(o2, "<f4", N + i0, N + i1))
    try:
        return key, tropomi.read_orbit(key, swath)
    except Exception as e:
        return key, repr(e)

if __name__ == "__main__":
    BLOCKS, _ = pickle_index.layout()
    N = BLOCKS[2][1] // 4
    table = CACHE / "orbit_spans.json"
    if not table.exists():
        orbit = pickle_index.read(BLOCKS[2][0], "<i4", 0, N)
        edges = np.flatnonzero(np.diff(orbit)) + 1
        starts, stops = np.r_[0, edges], np.r_[edges, N]
        spans = {int(orbit[a]): (int(a), int(b)) for a, b in zip(starts, stops)}
        assert len(spans) == len(starts), "orbits are not contiguous"
        CACHE.mkdir(exist_ok=True)
        table.write_text(json.dumps(spans))
    span = {int(k): v for k, v in json.loads(table.read_text()).items()}
    months = [f"{y}-{m:02d}" for y in YEARS for m in range(1, 13)]
    with Pool(12) as p:
        keys = [k for ks in p.map(tropomi.list_month, months) for k in ks if tropomi.daytime_over_region(k)]
    print(len(keys), "candidate orbits", flush=True)
    jobs = [(k, *span.get(tropomi.orbit_number(k), (None, None))) for k in keys]
    out, bad = [], []
    with Pool(96) as p:
        for key, r in p.imap_unordered(job, jobs, chunksize=4):
            if isinstance(r, str): bad.append((key, r))
            elif r is not None and len(r["lat"]): out.append((key, r))
    print(len(out), "orbits over the region;", len(bad), "failed", bad[:3], flush=True)
    # orbits absent from the swath index cannot be destriped; anything else is an error
    assert all("LookupError" in r for _, r in bad), [b for b in bad if "LookupError" not in b[1]][:3]
    (CACHE / "tropomi_skipped.txt").write_text("\n".join(k for k, _ in bad) + "\n")
    out.sort(key=lambda t: tropomi.orbit_number(t[0]))
    CACHE.mkdir(exist_ok=True)
    cols = {c: np.concatenate([r[c] for _, r in out]) for c in out[0][1]}
    cols["time"] = cols["time"].astype("int64")
    np.savez_compressed(CACHE / "tropomi_region.npz", **cols)
    (CACHE / "tropomi_files.txt").write_text("\n".join(k for k, _ in out) + "\n")
    print(len(cols["lat"]), "soundings")
