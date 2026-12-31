"""Sampson and the lattice of candidate comparison sites around it."""
import numpy as np
from .config import SITE_LAT, SITE_LON

STEP = 0.5
_off = [(i * STEP, j * STEP) for i in range(-4, 5) for j in range(-5, 5)]
OFFSETS = [(0.0, 0.0)] + [o for o in _off if o != (0.0, 0.0)]
LAT = np.array([SITE_LAT + a for a, _ in OFFSETS])
LON = np.array([SITE_LON + b for _, b in OFFSETS])   # index 0 is Sampson
