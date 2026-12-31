"""Every constant used in more than one place, with where it comes from."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CACHE = ROOT / "cache"          # large intermediates, not committed

# Sampson County Disposal, GHGRP facility 1004118. The coordinates are those used by
# Balasus et al. (2025), config.json in github.com/nicholasbalasus/united_states_landfill_methane
SITE_LAT, SITE_LON = 34.983, -78.464
GHGRP_ID = 1004118
YEARS = (2019, 2020, 2021, 2022, 2023)

# Region that is extracted: wide enough to hold landfill-free comparison sites
REGION = dict(lat=(32.0, 38.0), lon=(-82.0, -75.4))

# Published method (Balasus et al. 2025, Materials and Methods, and their scripts)
HALF_WIDTH = 0.30               # half width of the oversampled domain, degrees
RES = 0.01                      # grid spacing, degrees
CSF_LENGTH = 0.10               # downwind length of the flux box, degrees
CSF_HALF = 0.10                 # crosswind half width of the flux box, degrees
MIN_LAYERS = 40                 # minimum satellite layers per grid cell
WIND_RANGE = (1.0, 10.0)        # accepted wind speed, m/s
SIGMA_CLIP = 3.0
M_CH4 = 16.04e-3                # kg/mol
HOURS_PER_YEAR = 24 * 365

TROPOMI_BUCKET = "https://blended-tropomi-gosat-methane.s3.us-west-2.amazonaws.com"
HRRR_BUCKET = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com"
ERA5_ZARR = "https://storage.googleapis.com/gcp-public-data-arco-era5/ar/full_37-1h-0p25deg-chunk-1.zarr-v3"
