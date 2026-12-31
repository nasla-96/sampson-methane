"""Download the inputs that are not satellite or wind data: EPA facility reports and the gridded inventory."""
import csv
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from landfill.config import CACHE, DATA, GHGRP_ID
from landfill.net import get

EPA = "https://data.epa.gov/efservice"
CACHE.mkdir(exist_ok=True)
q = lambda t: json.loads(get(f"{EPA}/{t}/JSON", timeout=120))
gas = {r["reporting_year"]: r for r in q(f"hh_gas_collection_system_detls/facility_id/{GHGRP_ID}")}
info = {r["reporting_year"]: r for r in q(f"hh_landfill_info/facility_id/{GHGRP_ID}")}
tot = {r["reporting_year"]: r for r in q(f"hh_subpart_level_information/facility_id/{GHGRP_ID}") if r["ghg_name"] == "METHANE"}
out = {y: dict(reported=float(tot[y]["ghg_quantity"]), hh6=float(gas[y]["equation_hh6_result"]),
               hh8=float(gas[y]["equation_hh8_result"]), hh7=float(gas[y]["equation_hh7_result"]),
               recovered_hh4=float(gas[y]["annual_qty_recoverd_ch4_eq_hh4"]),
               collection_efficiency=float(gas[y]["est_gas_collection_efficiency"]),
               modeled_generation_hh1=float(info[y]["annual_modeled_ch4_generation"]),
               wells=int(gas[y]["number_of_wells"])) for y in range(2019, 2024)}
(DATA / "ghgrp_sampson.json").write_text(json.dumps(out, indent=1))

ch4 = {}
for r in q("pub_facts_subp_ghg_emission/gas_id/2/year/2021"):
    ch4[r["facility_id"]] = ch4.get(r["facility_id"], 0) + (r["co2e_emission"] or 0) / 25 / 1000   # GWP 25
rows = [(r["facility_id"], r["facility_name"], s, r["latitude"], r["longitude"], round(ch4.get(r["facility_id"], 0), 2))
        for s in ("NC", "SC", "VA", "GA") for r in q(f"pub_dim_facility/state/{s}/year/2021") if r["latitude"]]
with open(DATA / "ghgrp_methane_facilities_2021.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["ghgrp_id", "name", "state", "lat", "lon", "ch4_gg"])
    w.writerows(sorted((r for r in rows if r[5] > 0.5), key=lambda r: -r[5]))

grid = CACHE / "gridded_ghgi_2020.nc"
if not grid.exists():
    grid.write_bytes(get("https://zenodo.org/api/records/8367082/files/Express_Extension_Gridded_GHGI_Methane_v2_2020.nc/content"))
print({y: (r["hh8"], r["hh6"]) for y, r in out.items()})
