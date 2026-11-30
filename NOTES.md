# Notes from porting eight Three.js scenes to html-in-canvas

These are the things that took more than one try while I replaced `fillText` +
`CanvasTexture` text in eight AI-generated Three.js scenes with Chrome's
[html-in-canvas](https://github.com/WICG/html-in-canvas). Tested in Chrome
158 with three.js r160. The helper that came out of it is
[`lib/html-texture.js`](lib/html-texture.js), 147 lines including the fallback.

## Why bother: what the scan found

[`scripts/scan.py`](scripts/scan.py) over the 3,445 scenes in
[ccore/ThreeJS-3D-Scenes-v2](https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes-v2):

| Text technique | Scenes |
|---|---:|
| `ctx.fillText` (any use) | 1,668 (48.4%) |
| …with a `CanvasTexture` | 1,615 |
| …on a `Sprite` | 1,135 |
| `CSS2DRenderer` / `CSS3DRenderer` | 11 |
| `TextGeometry` | 0 |

When a model has to put text on a 3D surface, it almost always draws the text
by hand on a 2D canvas. That is where it does worst. The first scenes I picked
had fake grey bars in place of an article (0515), Unicode approximations of
fractions (1635), a summary table with wrong labels (1835), and a "live
caption" that never changed (0439). Every one of these is easy to write in
HTML. Writing it with `fillText` means placing every line by hand.

Placing by hand also goes wrong in plain ways.
[`scripts/find_broken_text.py`](scripts/find_broken_text.py) runs every
`fillText` + `CanvasTexture` scene, records where each string actually lands
on its texture, and flags text cut off at the edge, strings that overlap, and
text squashed by `maxWidth`. It flagged 109 of 1,615 scenes. Some flags are false
positives, mostly animated canvases redrawn without a full clear. Most of the
top-ranked ones I looked at were real. Three of them are ported here:

- **0881:** a helper sets `ctx.textAlign = "center"` and never resets it, so
  every later label meant to be left-aligned is centred on its x instead and
  lands on its neighbours. Canvas state leaks between draw calls. CSS boxes don't.
- **1986:** the subtitle is drawn at a fixed x=258, no matter how wide the
  title before it is, and a label is wider than its pill. In a flex row the subtitle just
  follows the title, and the label wraps.
- **0959:** three island cards are placed 132px apart from y=154 on a 450px
  canvas, so the third is drawn below the board. In HTML the column scrolls (§4).

The showcase page shows 0881, 1986, 0959, 1635, 1835, 0515 and 0478. 0439 is still in
`scenes/` as a worked example (§6), but its before/after difference turned out to
be mostly my redesign, not something `fillText` couldn't do. 1835 has some of
that too, and the showcase says so. It stays because it is the one HTML table.

## The basic pipeline

```js
canvas.setAttribute("content", "drawable");   // renderer.domElement
element.setAttribute("drawable", "");
canvas.appendChild(element);

canvas.addEventListener("paint", (e) => {
  if (e.changedElements.includes(element)) upload();
});
canvas.requestPaint();                          // first snapshot
```

The browser keeps laying out and painting the element. Whenever its rendering
changes (text, a class, `:hover`, a CSS transition), you get a `paint` event
and copy the snapshot into a texture. Nothing is uploaded on frames where the
HTML didn't change.

## 1. Let three.js own the texture, then upload into it yourself

three.js has no texture type for this, so I allocate a `DataTexture` of the
element's size, have three create the GL texture, and then write into that GL
texture myself:

```js
const texture = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h);
texture.colorSpace = THREE.SRGBColorSpace;
renderer.initTexture(texture);

function upload() {
  const glTex = renderer.properties.get(texture).__webglTexture;  // private, r160
  renderer.state.bindTexture(gl.TEXTURE_2D, glTex);                // keep three's cache in sync
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);                    // DOM is top-down
  gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
}
```

Things to watch for:

- **Flip Y.** Without `UNPACK_FLIP_Y_WEBGL` the HTML shows up upside down.
  Reset the flag afterwards, because three doesn't expect it to be left on.
- **Bind through `renderer.state`.** three caches texture bindings. Binding
  through its state object keeps that cache correct. A raw `gl.bindTexture`
  bypasses it.
- **Mipmaps are your job.** three generates them only when it uploads a texture
  itself. Most boards are seen at an angle or from a distance, and without
  mipmaps small text there aliases. Call `generateMipmap` after
  every upload, and set `anisotropy` like the original `CanvasTexture` had.
- **sRGB.** Set `colorSpace = SRGBColorSpace` or the HTML colours come out washed out.
  If the original material used `toneMapped: false` for its text texture, keep it.
- **Size the texture for the pixel ratio.** The snapshot is rasterized at the
  canvas's backing-store scale, not at CSS size. With `renderer.setPixelRatio(2)`
  (any Retina screen) a 1000px-wide element arrives as a 2000px snapshot, and
  `texElementSubImage2D` into a 1000px texture fails with `GL_INVALID_VALUE`.
  Nothing shows. I measured the size as `ceil(cssSize × canvas.width / canvas.clientWidth)`
  per axis. My first version allocated CSS size, so every texture was blank at DPR 2,
  and I only caught it when a 2× screenshot came out empty. The helper now checks the size before each
  upload and reallocates when it changes.
- `__webglTexture` is a private property. It works in r160. I'd expect a
  proper API eventually.

## 2. The element still lives in the page, and the page's CSS applies to it

The `drawable` element is a real child of the canvas, so every selector in the
document can match it. This bit me twice:

- **Class collisions.** Scene 0515's HUD already had `.story { position: fixed }`.
  My newspaper body also used `.story`, so the article was pulled out of the
  paper and the texture came out garbled. Renaming it to `.np-body`
  fixed it. Prefix the classes inside the texture (`ks-`, `sb-`, `cs-`…), or
  check the scene's stylesheet before choosing names.
- **Id specificity.** In 0478 I wrote `#kioskScreen button { font: inherit; color: inherit }`
  as a reset. Its id specificity beat the `.ks-*` class rules for the buttons' fonts and colours. Wrapping the scope in `:where(#kioskScreen) button` drops the
  specificity to zero, so the component rules win again.

It also works in your favour. The texture gets the page's fonts, CSS
variables and `:hover` without extra code.

## 3. Positioning, measuring and sizing the element

- **Children of the canvas are laid out as `position: static`.** Don't try to
  place the element with `position`/`top`/`left`. Its placement on screen
  comes from the canvas transform (see hit testing below).
- **`getBoundingClientRect()` returns the transformed box.** Once hit-test
  geometry is set, the rect is the projected quad on screen, not the layout box.
  To measure the element, use `offsetWidth`/`offsetHeight`/`offsetLeft`. That
  same property is handy in automated tests: the rect's centre is where to click.
- **Size the element to the plane's aspect ratio.** The texture is exactly the
  element's CSS size. Scene 0515 drew an 800×1050 canvas onto a 0.82×0.72
  plane, so the original newspaper was squashed. With HTML, pick a width
  and set `height = width × plane height / plane width`, and the layout comes
  out right.
- Texture resolution is the element's CSS size times the renderer's pixel ratio
  (see §1). To make text sharper at a ratio of 1, make the element larger and scale the
  fonts up with it (the boards here are 1000–1680px wide).

## 4. Making buttons on a tilted plane clickable

`canvas.updateElementGeometry(element, { canvasTransform })` tells the browser
where the element is on screen, and from then on hover, focus and clicks are
hit-tested on the real DOM. A full projective `DOMMatrix` works, so the 3D
projection can be passed straight in:

```js
// element px -> plane local -> world -> clip -> canvas CSS px
m.multiplyMatrices(toCss, camera.projectionMatrix)
  .multiply(camera.matrixWorldInverse).multiply(mesh.matrixWorld).multiply(local);
// Drop the output z row (column-major indices): DOM wants plane -> plane.
const e = m.elements;
e[2] = e[6] = e[14] = 0; e[10] = 1;
canvas.updateElementGeometry(element, {
  canvasTransform: DOMMatrix.fromFloat64Array(Float64Array.from(e)),
});
```

`local` maps element pixels to the plane's local units (centred, y up), and
`toCss` maps clip space to canvas CSS pixels. The perspective divide happens
inside `DOMMatrix`, because w is kept.

Then:

- Call it **after every render** while the camera moves. It's cheap.
- **Back faces.** When the camera is behind the plane, the projection is
  mirrored but still valid, so clicks would land on buttons you can't see.
  I set `element.inert = true` when the plane faces away or is hidden.
- **Events now bubble through the canvas.** A click on an HTML button inside the
  canvas is also a `pointerdown` on the canvas, and the scene's orbit control
  starts a drag on it. One guard fixes this:
  `if (event.target !== renderer.domElement) return;`
- Once the screen had real `<button>`s, I could delete scene 0478's raycaster
  picking and its table of hand-measured hit rectangles. The port removed
  646 lines and added 390.

### Text fields work too

0478's confirmation step has a passenger-name `<input>` on the 3D screen.
Clicking it on the tilted plane focuses it, and the caret, selection, Backspace,
`:focus` styles, `pattern` validation and `:user-invalid` all behave as they do
in a normal page. Things to watch for:

- **Key events bubble through the canvas too.** The scene had keyboard shortcuts
  on the canvas (1–4 pick a destination, Enter continues). The input is inside
  the canvas, so without a guard typing "2" into the name would also switch the
  destination. Skip keys whose target is an input:
  `if (event.target.closest?.("input")) return;`
- **The caret costs uploads.** While the field has focus, each caret blink
  repaints the element. I measured 6 uploads of the whole 1024×640 texture in 3 idle
  seconds. Unfocused and idle: 0.
- **`pattern` is compiled with the `v` flag**, so a hyphen inside a character
  class must be written `\-`. My first attempt also sat in a JS template literal, which
  turned `\-` into `-`. The pattern was then invalid, the browser silently ignored it,
  and every name passed. Check `input.checkValidity()` with a bad value.

### Scrolling works too

0959's island list is an `overflow-y: auto` element on the 3D board, and the
mouse wheel over the board scrolls it. Each scroll repaints and uploads.
Things to watch for:

- **The scene's wheel-to-zoom eats it.** Like `pointerdown`, a wheel over the
  element bubbles to the canvas, and a zoom handler that calls
  `preventDefault()` cancels the scroll. In a small test with a scrollable plane,
  three wheel ticks scrolled 600px with no zoom handler, 0px with an unguarded one,
  and 600px with the guard: `if (event.target !== renderer.domElement) return;`
  Wheel events off the board still zoom.
- **Drawing on top of the scrolled content.** The dashed lines that join the
  source card to each island card are an SVG redrawn on `scroll`, from
  `offsetTop - scrollTop`. Not `getBoundingClientRect`: on a drawable element that
  returns the projected box (§3).
- **Hidden groups.** The scene can hide the whole board group with a button.
  The helper used to check only `mesh.visible`. The board mesh itself stays
  visible when its group is hidden, so the hidden board would still have taken clicks
  and wheel events. The helper now walks up the parents, and the board is `inert` while hidden.

## 5. MathML inside a texture

Scene 1635 replaces `B(d) ≈ B₀ / [1 + (d/s)²]` with real fractions. Chrome
typesets MathML into the texture like any other content, with one trap:
**`math { display: block }` breaks it.** The children stack vertically,
because `block` replaces the `math` inner display type. Use
`display: block math` or `display: inline math`. Small details matter as well:
`form="prefix"` on a leading minus and `minsize` on stretchy parentheses.

## 6. Updating the texture by changing the DOM

Because uploads follow `paint` events, a dynamic texture needs nothing more
than DOM edits:

- 1835: the board fades the rows the current view isn't showing with one attribute
  (`board.dataset.mode = mode`) and a CSS rule.
- 0439: caption words are `<span>`s whose `hidden` follows the timeline, and a
  `data-size` attribute changes `font-size`. The line wrapping updates
  automatically. In the original, the line breaks were hard-coded in two `fillText` calls.

CSS transitions on the element (1835 fades rows over 400ms) also repaint while
they run, so the texture animates with them. Expect one upload per repainted
frame during that time.

## 7. Browsers without html-in-canvas

Detect support:

```js
"requestPaint" in HTMLCanvasElement.prototype &&
"texElementSubImage2D" in WebGL2RenderingContext.prototype
```

When it's missing, the helper returns a 1×1 placeholder instead of throwing,
so the scene still runs. It also shows a notice that links to the screenshots.
Two details:

- The scene's CSS (`#kioskScreen { display: grid }`) overrides the `hidden`
  attribute, so the fallback has to use `style.setProperty("display", "none", "important")`.
  Otherwise the HTML meant for the texture appears in the page.
- Make the placeholder transparent (alpha 0). Sprite labels then disappear
  instead of turning into grey blocks, and opaque planes still show a neutral grey.

## 8. Limits I ran into

- **The scene's camera decides whether anyone can read the result.** 0515
  clamps the orbit radius at 6.2, so the newspaper is at most about 170px wide
  on screen. The real article is there, but in the scene it reads about as well
  as the fake bars. The showcase compares the textures directly for that scene
  and says so.
- Sprites rendered with `depthTest: false` (1835's labels) are drawn over
  everything, including the board behind them. That's a choice the original
  scene made, not something html-in-canvas changes.
- I only tested Chrome 158 on Linux, with SwiftShader and with a GTX 1060.
  I haven't measured upload cost on large or constantly animating elements.

## Reproducing

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
# download the dataset's train-*/validation-*.parquet files into data/, then:
.venv/bin/python scripts/scan.py              # prints the counts above
python3 -m http.server 8478                   # then open http://127.0.0.1:8478/
```

The "before" page of each scene is the original file, unmodified. Each
"after" page differs from it only in the texture code and the changes listed
on the showcase page.
