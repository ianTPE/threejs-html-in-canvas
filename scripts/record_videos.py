"""Record the showcase videos (0478 kiosk, 0959 scrolling board, 0439 captions) to MP4.

Drives the After scenes in system Chrome with the GPU enabled, captures frames
through the CDP screencast, resamples them to 30 fps and encodes H.264 with
imageio-ffmpeg. A poster JPEG (last frame) is written next to each video.

Needs the local server from the repo root: python3 -m http.server 8478
Usage: .venv/bin/python scripts/record_videos.py [out_dir=showcase/video] [0478] [0959] [0439]
(default: 0478 and 0959, the ones used on the showcase page)
0478 is captured at DPR 2 and encoded at 1920x1080, so the screen text stays sharp.
"""
import base64, io, sys, time
import imageio_ffmpeg
from PIL import Image
from playwright.sync_api import sync_playwright

FPS = 30
# ANGLE on Vulkan: with the default GL backend, headless Chrome on this machine
# (Linux, GTX 1060) handed the screencast half-drawn frames on most 0959 takes.
LAUNCH_ARGS = ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=vulkan"]
HEADLESS = True

# Headless capture has no OS cursor: draw one, with a ripple on each press.
CURSOR = r"""
addEventListener("DOMContentLoaded", () => {
  const c = document.createElement("div");
  c.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M3 2l18 11-8 1.6L9.4 22z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  c.style.cssText = "position:fixed;left:-50px;top:-50px;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 2px 3px #0006)";
  document.documentElement.append(c);
  addEventListener("pointermove", (e) => { c.style.left = e.clientX - 3 + "px"; c.style.top = e.clientY - 2 + "px"; }, true);
  addEventListener("pointerdown", (e) => {
    const r = document.createElement("div");
    r.style.cssText = `position:fixed;left:${e.clientX - 18}px;top:${e.clientY - 18}px;width:36px;height:36px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px #0004;z-index:2147483646;pointer-events:none;transition:transform .45s ease-out,opacity .45s ease-out`;
    document.documentElement.append(r);
    requestAnimationFrame(() => { r.style.transform = "scale(1.8)"; r.style.opacity = "0"; });
    setTimeout(() => r.remove(), 600);
  }, true);
});
"""

def green_share(data):
    """Share of island-green pixels in a screencast frame (160x90 thumbnail)."""
    im = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB").resize((160, 90))
    return sum(g > r + 12 and g > b + 5 for r, g, b in im.get_flattened_data()) / (160 * 90)

def flashes(frames, measure=green_share):
    """Half-drawn frames: headless Chrome on the GPU sometimes hands the screencast
    a frame with meshes missing (0959's islands, also in the original scene), mostly
    on a zoom step. Such a frame scores well below the frames on both sides (looking
    up to two frames away); normal camera motion changes the score gradually.
    """
    v = [measure(d) for _, d in frames]
    bad = []
    for i in range(1, len(v) - 1):
        before = max(v[max(0, i - 2):i])
        after = max(v[i + 1:i + 3])
        ref = min(before, after)
        if v[i] < 0.85 * ref and ref - v[i] > 0.003:
            bad.append(i)
    return bad

def record(url, script, out, size=(1280, 720), css=None, settle=2500, tries=5, check=False, dpr=1, out_size=None):
    out_size = out_size or size
    for n in range(1, tries + 1):
        frames, t0, t1 = capture(url, script, size, css, settle, dpr)
        bad = flashes(frames) if check else []
        print(out, "take", n, "flash frames:", bad)
        if not bad: break
    else:
        print(out, "no clean take, keeping the last one")
    encode(frames, t0, t1, out, out_size)

def capture(url, script, size, css, settle, dpr=1):
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", args=LAUNCH_ARGS, headless=HEADLESS)
        pg = b.new_page(viewport={"width": size[0], "height": size[1]}, device_scale_factor=dpr)
        pg.add_init_script(CURSOR)
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(url); pg.wait_for_timeout(settle)
        if css: pg.add_style_tag(content=css); pg.wait_for_timeout(200)
        cdp = pg.context.new_cdp_session(pg)
        frames = []
        def on_frame(ev):
            frames.append((time.monotonic(), ev["data"]))
            cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]})
        cdp.on("Page.screencastFrame", on_frame)
        cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92,
                  "maxWidth": size[0] * dpr, "maxHeight": size[1] * dpr, "everyNthFrame": 1})
        t0 = time.monotonic()
        script(pg)
        t1 = time.monotonic()
        cdp.send("Page.stopScreencast")
        b.close()
    print("errors:", errs, "raw frames:", len(frames), "dur %.1fs" % (t1 - t0))
    return frames, t0, t1

def encode(frames, t0, t1, out, size):
    # Resample to constant FPS: at each tick show the latest frame received.
    n = int((t1 - t0) * FPS)
    w = imageio_ffmpeg.write_frames(out, size, fps=FPS, codec="libx264", pix_fmt_out="yuv420p",
                                    output_params=["-crf", "23", "-preset", "slow", "-movflags", "+faststart"], macro_block_size=8)
    w.send(None)
    j, last = 0, None
    for i in range(n):
        t = t0 + i / FPS
        while j < len(frames) and frames[j][0] <= t: j += 1
        if j:
            if last is None or last[0] != j:
                img = Image.open(io.BytesIO(base64.b64decode(frames[j - 1][1]))).convert("RGB")
                if img.size != size: img = img.resize(size, Image.LANCZOS)
                last = (j, img.tobytes())
            w.send(last[1])
    w.close()
    # Poster: last frame
    poster = Image.open(io.BytesIO(base64.b64decode(frames[-1][1]))).convert("RGB")
    if poster.size != size: poster = poster.resize(size, Image.LANCZOS)
    poster.save(out.replace(".mp4", "-poster.jpg"), quality=85)

def center(pg, sel):
    r = pg.locator(sel).first.evaluate("e => { const b = e.getBoundingClientRect(); return [b.x + b.width/2, b.y + b.height/2]; }")
    return r

def glide(pg, sel, steps=25):
    x, y = center(pg, sel); pg.mouse.move(x, y, steps=steps); return x, y

def s0478(pg):
    # Open with a slow orbit so the glare slides across the glass over the screen.
    pg.mouse.move(150, 600); pg.wait_for_timeout(400); pg.mouse.down()
    pg.mouse.move(260, 600, steps=60); pg.mouse.up(); pg.wait_for_timeout(300)
    pg.mouse.down(); pg.mouse.move(150, 600, steps=60); pg.mouse.up(); pg.wait_for_timeout(300)
    pg.mouse.move(700, 600)
    pg.wait_for_timeout(700)
    pg.mouse.wheel(0, -120)
    pg.wait_for_timeout(1000)
    glide(pg, '#kioskScreen [data-action="destination"][data-index="2"]'); pg.wait_for_timeout(500)
    glide(pg, '#kioskScreen [data-action="destination"][data-index="1"]'); pg.wait_for_timeout(600)
    pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(1100)
    glide(pg, '#kioskScreen [data-action="continue"]'); pg.wait_for_timeout(400)
    pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(900)
    # Zoom in to read the field, then click into the <input> on the 3D screen and type.
    pg.mouse.wheel(0, -120)
    pg.wait_for_timeout(1100)
    x, y = glide(pg, '#ksName'); pg.wait_for_timeout(300)
    pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(300)
    pg.mouse.move(x + 40, y + 150, steps=12); pg.wait_for_timeout(250)  # keep the cursor off the text
    pg.keyboard.type("Ada Lovelase", delay=120); pg.wait_for_timeout(450)
    for _ in range(2): pg.keyboard.press("Backspace"); pg.wait_for_timeout(160)
    pg.keyboard.type("ce", delay=120); pg.wait_for_timeout(900)
    # Orbit: the field and buttons stay live from another angle.
    pg.mouse.move(150, 600, steps=12); pg.mouse.down()
    pg.mouse.move(190, 590, steps=35); pg.mouse.up(); pg.wait_for_timeout(1000)
    glide(pg, '#kioskScreen [data-action="confirm"]'); pg.wait_for_timeout(500)
    pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(300)
    # Zoom back out so the whole ticket shows as it leaves the slot.
    for _ in range(3): pg.mouse.wheel(0, 120); pg.wait_for_timeout(90)
    pg.wait_for_timeout(4500)

def s0439(pg):
    pg.wait_for_timeout(1200)
    pg.keyboard.press("3"); pg.wait_for_timeout(2300)
    pg.click("#play"); pg.wait_for_timeout(4800)
    pg.click('.caption-size button[data-size="l"]'); pg.wait_for_timeout(2600)
    pg.click('.caption-size button[data-size="s"]'); pg.wait_for_timeout(2000)
    pg.click('.caption-size button[data-size="m"]'); pg.wait_for_timeout(1500)

def s0959(pg):
    # Zoom in away from the board, then right-drag to pan the board to the centre.
    pg.mouse.move(640, 600); pg.wait_for_timeout(400)
    for _ in range(8): pg.mouse.wheel(0, -120); pg.wait_for_timeout(70)
    pg.mouse.move(640, 100); pg.mouse.down(button="right")
    pg.mouse.move(340, 700, steps=40); pg.mouse.up(button="right"); pg.wait_for_timeout(900)
    # Scroll the island list on the 3D board with the wheel, down and back up.
    glide(pg, "#divergenceBoard .dv-islands", steps=30); pg.wait_for_timeout(500)
    for _ in range(10): pg.mouse.wheel(0, 12); pg.wait_for_timeout(70)
    pg.wait_for_timeout(1400)
    for _ in range(10): pg.mouse.wheel(0, -12); pg.wait_for_timeout(70)
    pg.wait_for_timeout(900)
    for _ in range(10): pg.mouse.wheel(0, 12); pg.wait_for_timeout(70)
    pg.wait_for_timeout(1800)

if __name__ == "__main__":
    args = sys.argv[1:]
    out = args.pop(0) if args and not args[0].isdigit() else "showcase/video"
    which = args or ["0478", "0959"]  # 0439 is no longer on the showcase; pass it explicitly
    if "0478" in which:
        record("http://127.0.0.1:8478/scenes/0478/after.html", s0478, f"{out}/0478-after.mp4",
               dpr=2, out_size=(1920, 1080))
    if "0959" in which:
        record("http://127.0.0.1:8478/scenes/0959/after.html", s0959, f"{out}/0959-after.mp4",
               css="#masthead, #reading, #legend, #world-labels { visibility: hidden }", check=True)
    if "0439" in which:
        record("http://127.0.0.1:8478/scenes/0439/after.html", s0439, f"{out}/0439-after.mp4",
               css=".control-panel{visibility:hidden}")
