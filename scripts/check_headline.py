"""Recompute the 2021 satellite estimate from the soundings committed in data/. No downloads, a few seconds."""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill.config import DATA, SITE_LAT, SITE_LON
from landfill.oversample import Scene

z = np.load(DATA / "sampson_2021.npz")
obs = {k: z[k] for k in z.files if k not in ("u", "v")}
s = Scene(obs, z["u"].astype(float), z["v"].astype(float), SITE_LAT, SITE_LON)
lo, hi = s.published_interval()
print(f"2021: {s.flux():.1f} [{lo:.1f}-{hi:.1f}] Gg/yr, {s.n_days} days, wind {s.wind():.1f} m/s")
print("Balasus et al. (2025), Figure 1: 34 [29-39] Gg/yr, 123 days, wind 3.7 m/s")
