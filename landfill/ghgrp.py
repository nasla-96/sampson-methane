"""The two emission estimates in Sampson's own EPA report, rebuilt from its reported inputs."""
import json
from .config import DATA


def report(year=2021):
    return json.loads((DATA / "ghgrp_sampson.json").read_text())[str(year)]


def rebuild(r):
    """Tonnes CH4. Oxidation fractions are the ones the reported results imply (Table HH-4 values)."""
    G, R = r["modeled_generation_hh1"], r["recovered_hh4"]
    ox6, ox8 = 0.10, 0.25
    G8 = r["hh7"] / (1 - 0.10)                       # generation implied by recovery / collection efficiency
    leak = r["hh6"] - (G - R) * (1 - ox6)            # recovered but not destroyed
    return dict(generation_hh6=G, generation_hh8=G8, recovered=R, leak=leak, ox6=ox6, ox8=ox8,
                collected_time=R / r["collection_efficiency"] / G8,
                hh6=(G - R) * (1 - ox6) + leak, hh8=(G8 - R) * (1 - ox8) + leak,
                efficiency_if_hh1_is_right=r["collection_efficiency"] * G8 / G)
