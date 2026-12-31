# Testing two methane estimates for one landfill

For 2021, the Sampson County landfill in North Carolina reported 8.4 Gg of methane to the EPA. A second equation in the same report gives 37.8 Gg. I used one year of TROPOMI satellite data to test which number fits better.

**Result.** The analysis gives 34.2 Gg for 2021, which matches the published 34 Gg. Then I added simulated plumes to real satellite data at 18 other places, to test how well the method can tell the two numbers apart. It picked the correct one in 75% of the trials. For Sampson, the satellite result was about seven times more likely under the higher estimate. Even so, both EPA estimates were compatible with the result given the variability I saw across comparison sites.

**[Open the page](https://nasla-96.github.io/sampson-methane/)**, or see the [visual walkthrough](https://nasla-96.github.io/sampson-methane/visual/) with 3D views, maps and charts:

[![The visual walkthrough, with a 3D view of the landfill and a satellite pass](docs/img/preview.png)](https://nasla-96.github.io/sampson-methane/visual/)

To view them on your computer, run `python -m http.server` and open `/docs/` or `/docs/visual/`.

## What is repeated and what is new

The satellite method is from [Balasus et al. (2025)](https://doi.org/10.1088/1748-9326/ada2b1). I wrote the code from their paper and [published scripts](https://github.com/nicholasbalasus/united_states_landfill_methane). It matches their Sampson estimates, intervals and day counts for all five years (2021: 34.2 [29.1–39.0] Gg, published 34 [29–39]). [Nesser et al. (2024)](https://doi.org/10.5194/acp-24-5069-2024) found 25 (23–29) Gg for 2019 with a different method.

The new part is a test with known answers. I added simulated plumes to real satellite data at 18 places with no reported source above 1 Gg/yr within 30 km. For 2019 to 2023, this gives 85 trials. I then estimated the rate in each trial.

| | Flux box (published) | Plume shape (exploratory) |
|---|---|---|
| Spread with no plume added (1 sd) | 12.7 Gg | 6.7 Gg |
| Between places / year to year | 10.9 / 6.9 Gg | 4.7 / 5.0 Gg |
| Trials that pick the correct rate, 8.4 or 37.8 | 75% | 92% |
| Likelihood ratio, 37.8 over 8.4 Gg | 7 | > 100 |
| Rates that fit the 2021 estimate on its own (95%) | 8 to over 60 Gg | 26 to over 60 Gg |

## Check it

    pip install -r requirements.txt
    python scripts/check_headline.py     # the 2021 estimate, from soundings in data/
    pytest                               # physics, reproduction, evidence
    python tests/check_page.py           # short page against Python (needs: playwright install chromium)
    python tests/check_visual.py         # visual page

## Rebuild from the archives

Everything is public and needs no account. Scripts read only the byte ranges they need and keep intermediates in `cache/`.

| Script | Does |
|---|---|
| `00_inventory.py` | EPA facility reports, gridded inventory |
| `01_tropomi.py` | Destriped blended TROPOMI+GOSAT soundings, 32–38° N, 82–75.4° W, 2019–2023 |
| `02_winds.py hrrr`, `02_winds.py era5` | Hourly winds at Sampson and the comparison sites |
| `03_reproduce.py` | Comparison with the published estimates |
| `04_recovery.py` | The recovery experiment |
| `05_evidence.py` | Likelihood ratios, matched share, sensitivity |
| `06_site_data.py` | Files both pages read |
| `07_scene_data.py` | Elevation, aerial images, hourly winds and state outlines for the visual page |
| `08_stamp.py` | Version stamp on the page files; run it after any change in `docs/` |

The scripts were run on a 192-core machine and use up to 96 processes; lower the `Pool` sizes on a smaller one. `02_winds.py hrrr` transfers a few hundred GB in total.

## Main choices

- **Winds.** The simulated plumes use ERA5 winds at 100 m, with speeds multiplied by 1.19 to match the HRRR mean. The estimates use HRRR winds.
- **Wind direction.** HRRR stores winds relative to its own grid, which is turned 11.9° from true north at Sampson. The analysis matches the published numbers when I use the winds as stored, so I kept them that way. With true north, the 2021 estimate changes from 34.2 to 32.6 Gg, and no year changes by more than 1.6 Gg (`data/reproduction.json`). The simulated plumes always use true north.
- **Plume shape.** This method is exploratory. It fits a simulated plume similar to the ones added in the trials, so it may look better here than it would with real landfill plumes. I added it after I saw the flux box results, and I have only used it on this landfill.
- **Range of rates.** The largest simulated plume was 60 Gg. Extending the fitted lines beyond that gives upper limits of 96 Gg (flux box) and 77 Gg (plume shape), but I did not test rates that high.
- **Number of places.** Errors at one place are similar every year, so I count 18 independent places, not 85.

## Data

Blended TROPOMI+GOSAT ([Balasus et al. 2023](https://doi.org/10.5194/amt-16-3787-2023); contains modified Copernicus Sentinel-5P data), NOAA HRRR, ERA5 via ARCO-ERA5 (Copernicus Climate Change Service), EPA GHGRP, gridded EPA inventory ([Maasakkers et al. 2023](https://doi.org/10.1021/acs.est.3c05138)), USGS National Map imagery and elevation, US Census state outlines. The 3D views use [three.js](https://threejs.org) (MIT license).
