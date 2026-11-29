"""Extract candidate scenes and screenshot the original ("Before") versions.

Usage: .venv/bin/python scripts/shoot_before.py
Needs data/scan.parquet (from scan.py) and system Google Chrome.
Outputs:
  data/scenes/before/<id>.html     original scene HTML
  screenshots/before/<id>.jpg      1280x720 screenshot after WAIT_MS
  screenshots/before/textures/<id>/NN.png  canvases drawn with fillText (3D text textures)
  screenshots/before/results.json  console errors, page errors, textures per scene
"""
import asyncio
import base64
import json
from pathlib import Path

import duckdb
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
SCENES = ROOT / "data/scenes/before"
SHOTS = ROOT / "screenshots/before"
TEXTURES = SHOTS / "textures"
WAIT_MS = 3000
WAIT_OVERRIDE = {"scene-expansion-0554": 8000}  # loading overlay fades slowly
CONCURRENCY = 4
MAX_TEXTURES = 12

# Remember every canvas that fillText/strokeText draws on.
CAPTURE_JS = """
(() => {
  const seen = (window.__textCanvases = new Set());
  const P = CanvasRenderingContext2D.prototype;
  for (const fn of ['fillText', 'strokeText']) {
    const orig = P[fn];
    P[fn] = function (...a) { seen.add(this.canvas); return orig.apply(this, a); };
  }
})();
"""
# Dump off-DOM text canvases (3D textures), skipping DOM-attached HUD canvases and duplicates.
DUMP_JS = f"""
() => {{
  const out = [], dupes = new Set();
  for (const c of window.__textCanvases || []) {{
    if (c.isConnected || !c.width || !c.height) continue;
    const url = c.toDataURL('image/png');
    if (dupes.has(url)) continue;
    dupes.add(url); out.push([url, c.width, c.height]);
    if (out.length >= {MAX_TEXTURES}) break;
  }}
  return out;
}}
"""
DOMAINS = (
    "shops_street_life",
    "electricity_magnetism",
    "mathematics_probability_data",
    "accessibility_public_services",
)

CANDIDATES_SQL = f"""
select id, title, domain, filltext, canvas_texture, sprite, mesh_map, needs_update, html
from '{ROOT / "data/scan.parquet"}'
where domain in {DOMAINS} and filltext > 0 and canvas_texture > 0 and mesh_map > 0
order by domain, filltext desc
"""


async def shoot(browser, row, sem, results):
    id_, title, domain, *_, html = row
    path = SCENES / f"{id_}.html"
    path.write_text(html, encoding="utf-8")
    errors = []
    textures = []
    async with sem:
        page = await browser.new_page(viewport={"width": 1280, "height": 720})
        await page.add_init_script(CAPTURE_JS)
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        try:
            await page.goto(path.as_uri(), wait_until="load", timeout=30000)
            await page.wait_for_timeout(WAIT_OVERRIDE.get(id_, WAIT_MS))
            await page.screenshot(path=SHOTS / f"{id_}.jpg", type="jpeg", quality=82)
            urls = await page.evaluate(DUMP_JS)
            tex_dir = TEXTURES / id_
            tex_dir.mkdir(parents=True, exist_ok=True)
            for i, (url, w, h) in enumerate(urls):
                name = f"{i:02d}.png"
                (tex_dir / name).write_bytes(base64.b64decode(url.split(",", 1)[1]))
                textures.append(dict(file=name, w=w, h=h))
            ok = True
        except Exception as e:  # noqa: BLE001
            errors.append(f"harness: {e}")
            ok = False
        await page.close()
    results[id_] = dict(title=title, domain=domain, ok=ok, errors=errors[:10], textures=textures)
    print(f"{'OK ' if ok and not errors else 'ERR'} {id_} {title} {errors[:1]}")


async def main():
    SCENES.mkdir(parents=True, exist_ok=True)
    SHOTS.mkdir(parents=True, exist_ok=True)
    rows = duckdb.sql(CANDIDATES_SQL).fetchall()
    results = {}
    sem = asyncio.Semaphore(CONCURRENCY)
    async with async_playwright() as p:
        browser = await p.chromium.launch(
            channel="chrome",
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
        )
        await asyncio.gather(*(shoot(browser, r, sem, results) for r in rows))
        await browser.close()
    meta = {r[0]: dict(filltext=r[3], canvas_texture=r[4], sprite=r[5], mesh_map=r[6], needs_update=r[7]) for r in rows}
    for k in results:
        results[k].update(meta[k])
    ordered = {r[0]: results[r[0]] for r in rows}
    (SHOTS / "results.json").write_text(json.dumps(ordered, ensure_ascii=False, indent=1))
    bad = [k for k, v in ordered.items() if not v["ok"] or v["errors"]]
    print(f"\n{len(rows)} scenes, {len(bad)} with errors")


asyncio.run(main())
