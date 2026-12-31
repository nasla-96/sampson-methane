"""Put one version stamp on every script, style and data link of the pages, so a browser never mixes old and new files.

Run after any change in docs/. `python scripts/08_stamp.py --check` only reports whether the stamp is current.
"""
import hashlib, re, sys
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1] / "docs"
TEXT = [DOCS / f for f in ("index.html", "visual/index.html", "visual/app.js", "visual/scene3d.js", "js/main.js", "js/figures.js")]
FILES = sorted(p for p in DOCS.rglob("*") if p.suffix in (".html", ".js", ".css", ".json"))
# local .js and .css links in quotes; data files take the stamp of the script that loads them
LINK = re.compile(r"""(?<=["'])((?!https?:|docs/)[\w./-]+\.(?:js|css))(?:\?v=\w+)?(?=["'])""")

plain = {p: re.sub(r"\?v=\w+", "", p.read_text()) for p in FILES}
stamp = hashlib.sha256("".join(plain[p] for p in FILES).encode()).hexdigest()[:10]
new = {p: LINK.sub(rf"\1?v={stamp}", plain[p]) for p in TEXT}
if "--check" in sys.argv:
    sys.exit(any(p.read_text() != t for p, t in new.items()) and "stamp is out of date: run python scripts/08_stamp.py")
for p, t in new.items():
    p.write_text(t)
print("stamp", stamp)
