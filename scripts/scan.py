"""Scan ccore/ThreeJS-3D-Scenes-v2 for scenes that draw text with 2D canvas.

Usage: .venv/bin/python scripts/scan.py   (expects the dataset's data/{train,validation}-*.parquet)
Writes data/scan.parquet with one row per scene and feature flags.
"""
import re
import duckdb

con = duckdb.connect()
rows = con.sql(
    """
    select id, title, domain, level, voxel,
           regexp_matches(filename, 'validation') as is_val,
           messages[-1].content as answer
    from read_parquet(['data/train-*.parquet', 'data/validation-*.parquet'], filename=true)
    """
).fetchall()

HTML_BLOCK = re.compile(r"```html\s*\n(.*?)```", re.S)

def count(pat, s):
    return len(re.findall(pat, s))

out = []
for id_, title, domain, level, voxel, is_val, answer in rows:
    m = HTML_BLOCK.search(answer)
    html = m.group(1) if m else answer
    feats = dict(
        filltext=count(r"\.(?:fill|stroke)Text\s*\(", html),
        canvas_texture=count(r"new\s+THREE\.CanvasTexture\s*\(", html),
        sprite_material=count(r"new\s+THREE\.SpriteMaterial\s*\(", html),
        sprite=count(r"new\s+THREE\.Sprite\s*\(", html),
        css_renderer=count(r"CSS[23]DRenderer", html),
        text_geometry=count(r"TextGeometry|FontLoader", html),
        # textures applied as `map:` on a regular mesh material (surface text candidates)
        mesh_map=count(
            r"new\s+THREE\.Mesh(?:Basic|Standard|Lambert|Phong|Physical)Material\s*\(\s*\{[^}]*\bmap\s*:",
            html,
        ),
        needs_update=count(r"needsUpdate\s*=\s*true", html),
    )
    out.append((id_, title, domain, level, voxel, is_val, len(html), html, *feats.values()))

feat_cols = ", ".join(f"{k} integer" for k in feats)
con.execute(
    "create table t (id varchar, title varchar, domain varchar, level integer, voxel boolean,"
    f" is_val boolean, html_len integer, html varchar, {feat_cols})"
)
con.executemany(f"insert into t values ({', '.join('?' * len(out[0]))})", out)
con.execute("copy t to 'data/scan.parquet' (format parquet)")

print(con.sql(
    """
    select count(*) total,
           count(*) filter (filltext>0 or text_geometry>0 or css_renderer>0) any_3d_text,
           count(*) filter (filltext>0) filltext,
           count(*) filter (filltext>0 and canvas_texture>0) filltext_ct,
           count(*) filter (filltext>0 and sprite>0) filltext_sprite,
           count(*) filter (css_renderer>0) css,
           count(*) filter (text_geometry>0) textgeo,
           count(*) filter (filltext>0 and canvas_texture>0 and mesh_map>0) surface_candidates
    from t
    """
))
