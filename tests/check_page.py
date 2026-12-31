"""Drive the page in a headless browser: it must agree with Python, and the interaction must work.
Usage: python tests/check_page.py [folder for screenshots]"""
import functools, http.server, json, sys, threading
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from landfill.evidence import correct_fraction, ratio
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_port}/docs/index.html"
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
E = json.loads((ROOT / "data/evidence.json").read_text())
sites = [r["site"] for r in E["base"]]; df = len(set(sites)) - 1
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport=dict(width=1280, height=860))
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
    pg.goto(url); pg.wait_for_selector("body[data-ready]", timeout=20000)
    f = np.array(pg.evaluate("window.__avg.through(122)"), float); real = np.array(json.loads((ROOT / "docs/data/maps.json").read_text())["real"], float)
    d = np.abs(f - real); print("browser average vs Python: max %.2f ppb, mean %.3f ppb" % (np.nanmax(d), np.nanmean(d))); assert np.nanmean(d) < .05
    for name, key, a_ in (("box", "full", "a"), ("shape", "full_shape", "ta")):
        full = [r[key] for r in E["base"]]; x = E["sampson"]["2021"][a_]
        for a, c in ((E["low"], E["high"]), (15, 30), (40, 20)):
            js = pg.evaluate("""async ([n,a,b]) => { const m = await import('./js/evidence.js'), E = await (await fetch('data/evidence.json')).json(), R = E.readings[n], s = E.where.map(w => w[0]);
              return [m.ratio(R.observed, R.full, E.rates, a, b, new Set(s).size-1), m.correct(R.full, E.rates, a, b, s)]; }""", [name, a, c])
            py = ratio(x, full, E["rates"], a, c, df), correct_fraction(full, E["rates"], a, c, sites)
            print(name, a, c, "js %.3f %.3f py %.3f %.3f" % (*js, *py)); assert abs(np.log(js[0] / py[0])) < .02 and abs(js[1] - py[1]) < .02
    pg.wait_for_timeout(300)
    if shots: pg.screenshot(path=shots / "top.png"); pg.screenshot(path=shots / "full.png", full_page=True)
    print("start :", pg.inner_text("#vword"), "|", pg.inner_text("#vtext"))
    pg.click("#close"); pg.wait_for_function("document.getElementById('vword').textContent==='Too close to tell'", timeout=15000)
    print("closed:", pg.inner_text("#oa"), pg.inner_text("#ob"), pg.inner_text("#vtext"))
    if shots:
        pg.click("#reset"); pg.add_style_tag(content=".topbar{position:static!important}")
        for s in ("why", "trace"): pg.locator(f"#{s}").screenshot(path=shots / f"{s}.png")
        pg.locator("#test").screenshot(path=shots / "test.png")
    pg.click("#reset"); pg.click("input[value=shape]"); print("shape :", pg.inner_text("#vword"), "|", pg.inner_text("#vtext"))
    pg.locator("circle").nth(20).hover(); assert pg.locator(".tip").count() == 1
    pg.locator("#map .pt").nth(3).click(); assert pg.locator("#chart circle[stroke]").count() in range(2, 12); pg.click("#play"); pg.wait_for_timeout(700); assert "of 123" in pg.inner_text("#avgTag"); pg.click("#play")
    if shots: pg.locator("#top .hero").screenshot(path=shots / "play.png")
    for w in (390, 768):
        pg.set_viewport_size(dict(width=w, height=844)); pg.wait_for_timeout(150)
        print(w, "px: overflow", pg.evaluate("document.documentElement.scrollWidth - innerWidth"))
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if shots: pg.locator("#test").screenshot(path=shots / f"m{w}.png")
    b.close()
assert not errors, errors
print("page checks pass")
