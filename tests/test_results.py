"""The committed numbers still follow from the committed code and data."""
import json
import subprocess
import sys
import numpy as np
import pytest
from landfill import ghgrp
from landfill.config import DATA, SITE_LAT, SITE_LON
from landfill.evidence import ratio
from landfill.oversample import Scene


def test_epa_equations_rebuild_the_two_estimates():
    r = ghgrp.report()
    b = ghgrp.rebuild(r)
    assert b["hh8"] == pytest.approx(r["hh8"], abs=0.5)
    assert r["reported"] == r["hh8"] == 8399.9 and r["hh6"] == 37802.12


def test_2021_estimate_matches_the_paper():
    z = np.load(DATA / "sampson_2021.npz")
    s = Scene({k: z[k] for k in z.files if k not in "uv"}, z["u"].astype(float), z["v"].astype(float), SITE_LAT, SITE_LON)
    lo, hi = s.published_interval()
    assert (round(s.flux()), round(lo), round(hi), s.n_days) == (34, 29, 39, 123)


def test_every_year_matches_the_paper():
    R = json.loads((DATA / "reproduction.json").read_text())
    for r in R["runs"]:
        if r["variant"] == "published":
            e, lo, hi, d, w = R["published"][str(r["year"])]
            assert r["days"] == d and abs(r["estimate"] - e) < 0.6 and abs(r["lo"] - lo) < 1 and abs(r["hi"] - hi) < 1


def test_evidence_ratio():
    E = json.loads((DATA / "evidence.json").read_text())
    full = [r["full"] for r in E["base"]]
    df = len({r["site"] for r in E["base"]}) - 1
    x = E["sampson"]["2021"]["a"]
    assert ratio(x, full, E["rates"], E["low"], E["high"], df) == pytest.approx(E["readings"]["box"]["cases"]["Main analysis"]["ratio"])
    assert ratio(x, full, E["rates"], 20, 20, df) == pytest.approx(1)


def test_text_matches_the_results():
    c = json.loads((DATA / "evidence.json").read_text())["readings"]["box"]["cases"]["Main analysis"]
    lo, hi = c["consistent"]
    assert round(c["ratio"]) == 7 and lo < 8.4 < 37.8 < hi
    for f in ("README.md", "docs/index.html", "docs/visual/app.js"):
        t = (DATA.parent / f).read_text()
        for s in (f"in {c['correct']:.0%} of the trials", "about seven times more likely", "both EPA estimates were compatible"):
            assert s in t, (f, s)


def test_page_files_carry_the_current_version_stamp():
    r = subprocess.run([sys.executable, str(DATA.parent / "scripts/08_stamp.py"), "--check"], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
