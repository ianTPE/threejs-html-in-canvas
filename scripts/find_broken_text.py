"""Find scenes whose canvas-drawn 3D text is visibly broken.

Runs every scene that uses fillText + CanvasTexture, records each fillText /
strokeText call on off-DOM canvases (texture canvases), and flags:
  overflow  text whose box runs past the canvas edge (gets cut off)
  overlap   two different strings whose boxes overlap
  squeeze   text squashed by maxWidth to < 75% of its natural width

Usage: .venv/bin/python scripts/find_broken_text.py [limit]
Needs data/scan.parquet (from scan.py) and system Google Chrome.
Outputs screenshots/broken/: <id>.jpg, <id>-NN.png (textures with problems
outlined in red) and results.json. build_overview.py turns it into a page.
"""
import asyncio
import base64
import json
import sys
from pathlib import Path

import duckdb
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
SCENES = ROOT / "data/scenes/all"
OUT = ROOT / "screenshots/broken"
WAIT_MS = 2500
CONCURRENCY = 6

# Record text boxes in canvas pixels. A clear/fill covering the whole canvas
# starts a new "frame" so redraws don't count as overlaps.
CAPTURE_JS = r"""
(() => {
  const log = (window.__textLog = new Map());
  const P = CanvasRenderingContext2D.prototype;
  const entry = (c) => {
    let e = log.get(c);
    if (!e || e.w !== c.width || e.h !== c.height) {
      e = { w: c.width, h: c.height, items: [] };
      log.set(c, e);
    }
    return e;
  };
  const coversAll = (ctx, x, y, w, h) => {
    const t = ctx.getTransform(), c = ctx.canvas;
    const x0 = t.a * x + t.e, y0 = t.d * y + t.f;
    const x1 = t.a * (x + w) + t.e, y1 = t.d * (y + h) + t.f;
    return Math.min(x0, x1) <= 1 && Math.min(y0, y1) <= 1 &&
      Math.max(x0, x1) >= c.width - 1 && Math.max(y0, y1) >= c.height - 1;
  };
  for (const fn of ['clearRect', 'fillRect']) {
    const orig = P[fn];
    P[fn] = function (x, y, w, h) {
      if (coversAll(this, x, y, w, h)) entry(this.canvas).items = [];
      return orig.apply(this, arguments);
    };
  }
  for (const fn of ['fillText', 'strokeText']) {
    const orig = P[fn];
    P[fn] = function (text, x, y, maxWidth) {
      try {
        const s = String(text);
        if (s.trim()) {
          const m = this.measureText(s);
          let l = -m.actualBoundingBoxLeft, r = m.actualBoundingBoxRight;
          let squeeze = 1;
          if (maxWidth !== undefined && m.width > maxWidth && maxWidth > 0) {
            squeeze = maxWidth / m.width; l *= squeeze; r *= squeeze;
          }
          const t = this.getTransform();
          const pts = [[x + l, y - m.actualBoundingBoxAscent], [x + r, y - m.actualBoundingBoxAscent],
                       [x + l, y + m.actualBoundingBoxDescent], [x + r, y + m.actualBoundingBoxDescent]]
            .map(([px, py]) => [t.a * px + t.c * py + t.e, t.b * px + t.d * py + t.f]);
          const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
          entry(this.canvas).items.push({
            s, font: this.font, squeeze,
            x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys),
          });
        }
      } catch (e) {}
      return orig.apply(this, arguments);
    };
  }
})();
"""

# Analyse the last frame of each off-DOM canvas; return problems and an
# annotated PNG for canvases that have any.
ANALYSE_JS = r"""
() => {
  const out = [], seen = new Set();
  for (const [c, e] of window.__textLog || []) {
    if (c.isConnected || !c.width || !c.height) continue;
    // dedupe identical draws (stroke + fill, repeated frames)
    const items = [], keys = new Set();
    for (const it of e.items) {
      const k = [it.s, Math.round(it.x0), Math.round(it.y0)].join('|');
      if (!keys.has(k)) { keys.add(k); items.push(it); }
    }
    const probs = [];
    const area = (a) => Math.max(0, a.x1 - a.x0) * Math.max(0, a.y1 - a.y0);
    for (const it of items) {
      const h = it.y1 - it.y0, w = it.x1 - it.x0;
      const cutX = Math.max(0, -it.x0) + Math.max(0, it.x1 - c.width);
      const cutY = Math.max(0, -it.y0) + Math.max(0, it.y1 - c.height);
      // ignore tiny overhang from glyph side bearings
      if (cutX > Math.max(4, h * 0.25) || cutY > Math.max(4, h * 0.25))
        probs.push({ kind: 'overflow', s: it.s, box: it, amount: Math.round(Math.max(cutX / w, cutY / h) * 100) });
      if (it.squeeze < 0.75)
        probs.push({ kind: 'squeeze', s: it.s, box: it, amount: Math.round(it.squeeze * 100) });
    }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.s === b.s) continue; // drop shadows, outlines
      const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ix <= 0 || iy <= 0) continue;
      const frac = (ix * iy) / Math.min(area(a), area(b));
      if (frac > 0.2) probs.push({ kind: 'overlap', s: a.s + ' ⟷ ' + b.s, box: a, box2: b, amount: Math.round(frac * 100) });
    }
    if (!probs.length) continue;
    const url0 = c.toDataURL('image/png');
    if (seen.has(url0)) continue;
    seen.add(url0);
    // annotate a copy, with a margin so overflow boxes are visible
    const pad = Math.round(Math.max(c.width, c.height) * 0.08);
    const a = document.createElement('canvas');
    a.width = c.width + 2 * pad; a.height = c.height + 2 * pad;
    const g = a.getContext('2d');
    g.fillStyle = '#888'; g.fillRect(0, 0, a.width, a.height);
    g.drawImage(c, pad, pad);
    g.lineWidth = Math.max(2, c.width / 400);
    for (const p of probs) for (const b of [p.box, p.box2].filter(Boolean)) {
      g.strokeStyle = { overflow: '#ff2020', overlap: '#ff00d0', squeeze: '#ffa000' }[p.kind];
      g.strokeRect(b.x0 + pad, b.y0 + pad, b.x1 - b.x0, b.y1 - b.y0);
    }
    out.push({
      w: c.width, h: c.height, png: a.toDataURL('image/png'),
      probs: probs.map(({ kind, s, amount }) => ({ kind, s: s.slice(0, 120), amount })),
    });
  }
  return out;
}
"""

SQL = f"""
select id, title, domain, html from '{ROOT / "data/scan.parquet"}'
where filltext > 0 and canvas_texture > 0 order by id
"""


async def run(browser, row, sem, results):
    id_, title, domain, html = row
    path = SCENES / f"{id_}.html"
    path.write_text(html, encoding="utf-8")
    rec = dict(title=title, domain=domain, ok=False, canvases=[])
    async with sem:
        page = await browser.new_page(viewport={"width": 1280, "height": 720})
        await page.add_init_script(CAPTURE_JS)
        try:
            await page.goto(path.as_uri(), wait_until="load", timeout=30000)
            await page.wait_for_timeout(WAIT_MS)
            found = await page.evaluate(ANALYSE_JS)
            if found:
                await page.screenshot(path=OUT / f"{id_}.jpg", type="jpeg", quality=80)
            for i, cv in enumerate(found):
                name = f"{id_}-{i:02d}.png"
                (OUT / name).write_bytes(base64.b64decode(cv.pop("png").split(",", 1)[1]))
                rec["canvases"].append(dict(file=name, **cv))
            rec["ok"] = True
        except Exception as e:  # noqa: BLE001
            rec["error"] = str(e)[:200]
        await page.close()
    results[id_] = rec
    n = sum(len(c["probs"]) for c in rec["canvases"])
    if n or not rec["ok"]:
        print(f"{n:3d} {id_} {title} {rec.get('error', '')}", flush=True)


async def main():
    SCENES.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    rows = duckdb.sql(SQL).fetchall()
    if len(sys.argv) > 1:
        rows = rows[: int(sys.argv[1])]
    results = {}
    sem = asyncio.Semaphore(CONCURRENCY)
    async with async_playwright() as p:
        browser = await p.chromium.launch(
            channel="chrome",
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
        )
        await asyncio.gather(*(run(browser, r, sem, results) for r in rows))
        await browser.close()
    (OUT / "results.json").write_text(json.dumps(results, ensure_ascii=False, indent=1))
    flagged = [k for k, v in results.items() if v["canvases"]]
    failed = [k for k, v in results.items() if not v["ok"]]
    print(f"\n{len(rows)} scenes, {len(flagged)} flagged, {len(failed)} failed to load")


asyncio.run(main())
