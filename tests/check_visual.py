"""Check the visual page (docs/visual) in a headless browser. Usage: python tests/check_visual.py [screenshot folder] [url]"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[1]
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
url = sys.argv[2] if len(sys.argv) > 2 else f"http://127.0.0.1:{srv.server_port}/docs/visual/index.html"
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport=dict(width=1280, height=900)); err = []
    pg.on("pageerror", lambda e: err.append(str(e))); pg.on("console", lambda m: (m.type == "error" or "3D view" in m.text) and err.append(m.text))
    pg.on("response", lambda r: r.status >= 400 and err.append(f"{r.status} {r.url}"))
    pg.goto(url); pg.wait_for_selector("body[data-ready]", timeout=20000); pg.wait_for_selector("body[data-scene]", timeout=30000)
    pg.evaluate("window.__pass.hold(2.1)"); pg.wait_for_timeout(1500)
    if shots: pg.screenshot(path=shots / "v_top.png"); pg.locator(".duo").screenshot(path=shots / "v_scan.png")
    pg.evaluate("window.__pass.hold(5)"); pg.wait_for_timeout(1200)
    if shots: pg.locator("#passStage").screenshot(path=shots / "v_pass.png")
    h = pg.inner_text("#hud"); pg.click("#next"); assert pg.inner_text("#hud") != h
    pg.evaluate("window.scrollTo(0, 1500)"); pg.wait_for_timeout(200)
    if shots:
        pg.add_style_tag(content=".topbar{position:static!important}")
        for s in ("see", "why", "test", "found", "code"): pg.locator(f"#{s}").screenshot(path=shots / f"v_{s}.png")
    assert pg.inner_text("#vword") == "37.8 Gg fits better" and "7.0 times" in pg.inner_text("#vtext")
    pg.click("#close"); pg.wait_for_function("document.getElementById('vword').textContent==='Too close to tell'", timeout=25000)
    assert (pg.inner_text("#oa"), pg.inner_text("#ob")) == ("13.1 Gg/yr", "27.7 Gg/yr")
    pg.click("#reset"); pg.click("input[value=shape]"); assert "more than 100 times" in pg.inner_text("#vtext")
    pg.locator("#map .pt").nth(3).click(); assert pg.locator("#chart circle[stroke]").count() in range(2, 12)
    pg.click("#play"); pg.wait_for_timeout(600); assert "of 123" in pg.inner_text("#t3"); pg.click("#play")
    for w in (390, 800):
        pg.set_viewport_size(dict(width=w, height=844)); pg.wait_for_timeout(250)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), w
    pg.set_viewport_size(dict(width=390, height=844)); pg.wait_for_timeout(300)
    if shots: pg.evaluate("scrollTo(0,0)"); pg.wait_for_timeout(700); pg.screenshot(path=shots / "v_m.png", full_page=True)
    b.close()
assert not err, err
print("visual page checks pass")
