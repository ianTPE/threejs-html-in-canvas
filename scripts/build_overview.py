"""Build screenshots/index.html: a picker grid of the Before screenshots.

Usage: .venv/bin/python scripts/build_overview.py   (after shoot_before.py)
Open screenshots/index.html in a browser; checked picks persist in localStorage
and are listed at the bottom for copy-paste.
"""
import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
results = json.loads((SHOTS / "before/results.json").read_text())

DOMAIN_LABEL = {
    "shops_street_life": "街景招牌 · shops_street_life",
    "accessibility_public_services": "公共設施面板 · accessibility_public_services",
    "electricity_magnetism": "電路／儀表 · electricity_magnetism",
    "mathematics_probability_data": "數學／統計 · mathematics_probability_data",
}

sections = []
for dom, label in DOMAIN_LABEL.items():
    cards = []
    items = [(k, v) for k, v in results.items() if v["domain"] == dom]
    for id_, v in items:
        short = id_.removeprefix("scene-expansion-")
        err = (
            f'<span class="err" title="{html.escape(" | ".join(v["errors"]))}">console error</span>'
            if v["errors"] or not v["ok"] else ""
        )
        tex = "".join(
            f'<a href="before/textures/{id_}/{t["file"]}" target="_blank" title="{t["w"]}×{t["h"]}">'
            f'<img src="before/textures/{id_}/{t["file"]}" loading="lazy" alt=""></a>'
            for t in v.get("textures", [])
        ) or '<span class="none">沒擷取到文字貼圖</span>'
        cards.append(f"""
<label class="card" data-id="{id_}">
  <a href="before/{id_}.jpg" target="_blank"><img src="before/{id_}.jpg" loading="lazy" alt=""></a>
  <div class="meta">
    <input type="checkbox" value="{id_}">
    <div>
      <div class="t"><b>{short}</b> {html.escape(v["title"])}</div>
      <div class="m">fillText {v["filltext"]} · CanvasTexture {v["canvas_texture"]} · mesh map {v["mesh_map"]} · sprite {v["sprite"]} · needsUpdate {v["needs_update"]} {err}
        · <a href="../data/scenes/before/{id_}.html" target="_blank">開啟場景</a></div>
    </div>
  </div>
  <div class="tex">{tex}</div>
</label>""")
    sections.append(f'<section><h2>{label} <small>{len(items)} 筆</small></h2><div class="grid">{"".join(cards)}</div></section>')

page = f"""<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Before 總覽：fillText + CanvasTexture 表面文字候選</title>
<style>
  :root {{ color-scheme: light dark; --bg:#f6f5f2; --fg:#1d1d1b; --muted:#6b6a66; --card:#fff; --line:#e2e0da; --accent:#1f6f5c; --err:#b3261e; }}
  @media (prefers-color-scheme: dark) {{ :root {{ --bg:#161615; --fg:#ecebe7; --muted:#9b9a95; --card:#222220; --line:#34332f; --accent:#6cc4a8; --err:#f28b82; }} }}
  * {{ box-sizing: border-box; }}
  body {{ margin:0; font: 14px/1.45 system-ui, sans-serif; background:var(--bg); color:var(--fg); }}
  header {{ padding:24px 28px 8px; max-width:1600px; margin:auto; }}
  h1 {{ font-size:20px; margin:0 0 4px; }}
  header p {{ margin:0; color:var(--muted); }}
  main {{ max-width:1600px; margin:auto; padding:0 28px 140px; }}
  h2 {{ font-size:16px; margin:28px 0 12px; }} h2 small {{ color:var(--muted); font-weight:400; }}
  .grid {{ display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:14px; }}
  .card {{ display:block; background:var(--card); border:1px solid var(--line); border-radius:10px; overflow:hidden; cursor:pointer; }}
  .card:has(input:checked) {{ outline:3px solid var(--accent); outline-offset:-1px; }}
  .card img {{ display:block; width:100%; aspect-ratio:16/9; object-fit:cover; }}
  .meta {{ display:flex; gap:8px; padding:8px 10px 10px; align-items:flex-start; }}
  .meta input {{ margin-top:3px; accent-color:var(--accent); width:16px; height:16px; }}
  .t {{ font-size:13px; }} .m {{ font-size:11.5px; color:var(--muted); margin-top:2px; }}
  .m a {{ color:var(--accent); }}
  .err {{ color:var(--err); font-weight:600; }}
  .tex {{ display:flex; flex-wrap:wrap; gap:6px; padding:0 10px 10px; align-items:flex-start; }}
  .tex img {{ display:block; height:72px; max-width:100%; width:auto; object-fit:contain; border:1px solid var(--line); border-radius:4px;
             background: repeating-conic-gradient(#8883 0 25%, transparent 0 50%) 0 0 / 12px 12px; }}
  .none {{ font-size:11.5px; color:var(--muted); }}
  footer {{ position:fixed; inset:auto 0 0 0; background:var(--card); border-top:1px solid var(--line); padding:10px 28px; display:flex; gap:12px; align-items:center; }}
  footer textarea {{ flex:1; height:46px; font:12px ui-monospace,monospace; background:var(--bg); color:var(--fg); border:1px solid var(--line); border-radius:6px; padding:6px; }}
  footer button {{ font:inherit; padding:8px 14px; border-radius:6px; border:1px solid var(--line); background:var(--bg); color:var(--fg); cursor:pointer; }}
</style></head><body>
<header>
  <h1>Before 總覽：fillText + CanvasTexture 貼在 3D 表面的候選（{len(results)} 筆）</h1>
  <p>原版截圖 1280×720，載入後 3 秒。點圖看大圖，「開啟場景」看可互動原版。卡片下方是場景裡用 fillText 畫的 3D 文字貼圖原檔（點開看原尺寸）。勾選想改寫的場景，底下會列出 ID。</p>
</header>
<main>{"".join(sections)}</main>
<footer><b id="n">0</b> 筆已選 <textarea id="out" readonly></textarea><button id="copy">複製</button><button id="clear">清除</button></footer>
<script>
  const KEY = 'before-picks';
  const boxes = [...document.querySelectorAll('.card input')];
  const saved = new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
  boxes.forEach(b => b.checked = saved.has(b.value));
  const sync = () => {{
    const ids = boxes.filter(b => b.checked).map(b => b.value);
    localStorage.setItem(KEY, JSON.stringify(ids));
    document.getElementById('n').textContent = ids.length;
    document.getElementById('out').value = ids.join(' ');
  }};
  boxes.forEach(b => b.addEventListener('change', sync));
  document.getElementById('copy').onclick = () => navigator.clipboard.writeText(document.getElementById('out').value);
  document.getElementById('clear').onclick = () => {{ boxes.forEach(b => b.checked = false); sync(); }};
  sync();
</script>
</body></html>"""
(SHOTS / "index.html").write_text(page, encoding="utf-8")
print("wrote", SHOTS / "index.html")
