"""Build screenshots/broken/index.html: a Before overview of the scenes
find_broken_text.py flagged, worst first, with problems outlined on each texture.

Usage: .venv/bin/python scripts/build_overview.py   (after find_broken_text.py)
Red = cut off at the canvas edge, magenta = overlapping strings, orange = squashed by maxWidth.
"""
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "screenshots/broken"
results = json.loads((OUT / "results.json").read_text())


def score(v):
    # weight by how bad each problem is, so one badly cut label beats many 5% overhangs
    s = 0
    for c in v["canvases"]:
        for p in c["probs"]:
            if p["kind"] == "overflow":
                s += min(p["amount"], 100) / 20
            elif p["kind"] == "overlap":
                s += min(p["amount"], 100) / 25
            else:
                s += (100 - p["amount"]) / 15
    return s


flagged = sorted(((k, v) for k, v in results.items() if v["canvases"]), key=lambda kv: -score(kv[1]))
cards = []
for id_, v in flagged:
    short = id_.removeprefix("scene-expansion-")
    probs = "".join(
        f'<li class="{p["kind"]}"><b>{p["kind"]}</b> {p["amount"]}% · {html.escape(p["s"])}</li>'
        for c in v["canvases"] for p in c["probs"]
    )
    tex = "".join(
        f'<a href="{c["file"]}" target="_blank"><img src="{c["file"]}" loading="lazy" alt="" title="{c["w"]}×{c["h"]}"></a>'
        for c in v["canvases"]
    )
    cards.append(f"""
<label class="card">
  <div class="head"><input type="checkbox" value="{id_}"><b>{short}</b> {html.escape(v["title"])}
    <span class="m">{v["domain"]} · score {score(v):.1f} · <a href="../../data/scenes/all/{id_}.html" target="_blank">open</a></span></div>
  <div class="row"><a href="{id_}.jpg" target="_blank"><img class="shot" src="{id_}.jpg" loading="lazy" alt=""></a>
    <div class="tex">{tex}</div></div>
  <ul>{probs}</ul>
</label>""")

page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Broken canvas text candidates</title>
<style>
  :root {{ color-scheme: light dark; --bg: light-dark(#f6f5f2,#161615); --fg: light-dark(#1d1d1b,#ecebe7);
          --muted: light-dark(#6b6a66,#9b9a95); --card: light-dark(#fff,#222220); --line: light-dark(#e2e0da,#34332f); }}
  body {{ margin:0; padding:20px 24px; font:14px/1.45 system-ui,sans-serif; background:var(--bg); color:var(--fg); }}
  .card {{ display:block; background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px; margin:0 0 14px; }}
  .card:has(input:checked) {{ outline:3px solid #1f6f5c; }}
  .m {{ color:var(--muted); margin-left:8px; }}
  .row {{ display:flex; gap:10px; margin-top:8px; align-items:flex-start; }}
  .shot {{ width:420px; border-radius:6px; }}
  .tex {{ display:flex; flex-wrap:wrap; gap:8px; flex:1; }}
  .tex img {{ max-height:220px; max-width:100%; background:#888; border-radius:4px; }}
  ul {{ margin:8px 0 0; padding-left:18px; color:var(--muted); }}
  li.overflow b {{ color:#e02020; }} li.overlap b {{ color:#c000a8; }} li.squeeze b {{ color:#d08000; }}
  #picked {{ position:sticky; bottom:0; background:var(--card); border:1px solid var(--line); padding:8px 12px; border-radius:8px; }}
</style></head><body>
<h1>Broken canvas text: {len(flagged)} of {len(results)} scenes flagged</h1>
<p class="m">Red = cut off at the canvas edge · magenta = strings overlap · orange = squashed by maxWidth (percent = remaining width).
Sorted by a rough severity score. Tick the ones that look broken.</p>
{"".join(cards)}
<div id="picked">Picked: <code id="list"></code></div>
<script>
  const KEY = "broken-picks", box = document.getElementById("list");
  const saved = new Set(JSON.parse(localStorage.getItem(KEY) || "[]"));
  const show = () => box.textContent = [...saved].join(" ");
  for (const cb of document.querySelectorAll("input[type=checkbox]")) {{
    cb.checked = saved.has(cb.value);
    cb.addEventListener("change", () => {{ cb.checked ? saved.add(cb.value) : saved.delete(cb.value);
      localStorage.setItem(KEY, JSON.stringify([...saved])); show(); }});
  }}
  show();
</script></body></html>
"""
(OUT / "index.html").write_text(page, encoding="utf-8")
print(f"{len(flagged)} flagged -> {OUT / 'index.html'}")
