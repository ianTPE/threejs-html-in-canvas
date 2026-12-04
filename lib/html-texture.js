// Render a live HTML element into a three.js texture with html-in-canvas
// (https://github.com/WICG/html-in-canvas), and make it clickable on a 3D plane.
//
//   const screen = createHTMLTexture(renderer, element);
//   material.map = screen.texture;
//   // after each renderer.render(scene, camera):
//   screen.updateHitTest(mesh, camera);
//
// The element becomes a `drawable` child of the renderer's canvas. Whenever its
// rendering changes (text, styles, :hover, animations) the browser fires a
// `paint` event and we copy the new snapshot into the texture.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js";

export const htmlInCanvasSupported =
  typeof HTMLCanvasElement !== "undefined" &&
  "requestPaint" in HTMLCanvasElement.prototype &&
  typeof WebGL2RenderingContext !== "undefined" &&
  "texElementSubImage2D" in WebGL2RenderingContext.prototype;

// Options:
//   mipmaps    regenerate mipmaps after each upload (sharper at a distance/angle)
//   anisotropy texture anisotropy (e.g. renderer.capabilities.getMaxAnisotropy())
export function createHTMLTexture(renderer, element, { mipmaps = false, anisotropy = 1 } = {}) {
  if (!htmlInCanvasSupported) return unsupportedFallback(element);

  const canvas = renderer.domElement;
  const gl = renderer.getContext();
  canvas.setAttribute("content", "drawable");
  element.setAttribute("drawable", "");
  canvas.appendChild(element);
  // Clicks land on the real element, so a camera drag that starts on the plane
  // would also select its text, highlighted in the texture. Form fields keep
  // their own selection.
  if (!document.getElementById("html-texture-style")) {
    const style = document.createElement("style");
    style.id = "html-texture-style";
    style.textContent =
      "canvas > [drawable] { user-select: none; -webkit-user-select: none; }" +
      "canvas > [drawable] :is(input, textarea, select, [contenteditable]) { user-select: text; -webkit-user-select: text; }";
    document.head.append(style);
  }

  // CSS size: used to map element pixels onto the plane for hit testing.
  // Not offsetWidth/offsetHeight: they round, and a box 83.4px tall makes an
  // 84px snapshot that wouldn't fit an 83px texture.
  const { width, height } = element.getBoundingClientRect();

  // The snapshot is rasterized at the canvas's backing-store scale (CSS size ×
  // renderer pixel ratio, e.g. 2× on a Retina screen), rounded up per axis.
  // The texture has to be at least that big or texElementSubImage2D fails.
  // getElementImageDefaultSize() reports that size, but as fractions: round
  // up, since a truncated size fails the same way. It throws until the element
  // has been painted once, so the first allocation (and browsers without it)
  // work the size out from the canvas scale; upload() runs in the paint event
  // and corrects it there.
  function snapshotSize() {
    try {
      const size = canvas.getElementImageDefaultSize(element);
      return [Math.ceil(size.width), Math.ceil(size.height)];
    } catch {
      // Not painted yet, or no such method.
    }
    const sx = canvas.clientWidth ? canvas.width / canvas.clientWidth : renderer.getPixelRatio();
    const sy = canvas.clientHeight ? canvas.height / canvas.clientHeight : renderer.getPixelRatio();
    return [Math.ceil(width * sx), Math.ceil(height * sy)];
  }

  // The page owns the WebGLTexture and hands it to three.js as an
  // ExternalTexture (public three.js API, here r187), so nothing
  // here depends on three.js's private texture bookkeeping.
  const texture = new THREE.ExternalTexture();
  texture.colorSpace = THREE.SRGBColorSpace; // SRGB8_ALPHA8 below: sampling decodes it
  const anisotropyExt = gl.getExtension("EXT_texture_filter_anisotropic");
  let glTexture = null;
  let size = [0, 0];

  // Bind through three.js's state tracker so its cached bindings stay right.
  const bind = (t) => renderer.state.bindTexture(gl.TEXTURE_2D, t);

  // (Re)allocate when the snapshot size changes, e.g. the window moves to a
  // screen with another pixel ratio. Same Texture object, so materials keep it.
  function allocate() {
    const [w, h] = snapshotSize();
    if (size[0] === w && size[1] === h) return;
    const old = glTexture;
    glTexture = gl.createTexture();
    bind(glTexture);
    const levels = mipmaps ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.SRGB8_ALPHA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisotropyExt && anisotropy > 1) {
      gl.texParameterf(gl.TEXTURE_2D, anisotropyExt.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
    }
    // three.js reads sourceTexture each time it binds an ExternalTexture.
    texture.sourceTexture = glTexture;
    texture.image = { width: w, height: h };
    if (old) gl.deleteTexture(old);
    size = [w, h];
  }
  allocate();

  function upload() {
    allocate();
    bind(glTexture);
    // Through three.js's state too: it caches these flags, and a raw
    // gl.pixelStorei would leave its cache wrong for its own uploads (a
    // CanvasTexture elsewhere in the scene would come out upside down).
    renderer.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); // DOM rows go top-down, GL rows bottom-up
    renderer.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element);
    if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
  }

  canvas.addEventListener("paint", (event) => {
    if (event.changedElements.includes(element)) upload();
  });
  canvas.requestPaint();

  // Map element pixels -> canvas CSS pixels through the plane's world matrix and
  // the camera, so the browser hit-tests clicks/hover on the real DOM.
  const local = new THREE.Matrix4();
  const toCss = new THREE.Matrix4();
  const m = new THREE.Matrix4();

  function updateHitTest(mesh, camera) {
    const { width: pw, height: ph } = mesh.geometry.parameters;
    // element (x, y) px -> plane local (x, y): centered, y up
    local.set(
      pw / width, 0, 0, -pw / 2,
      0, -ph / height, 0, ph / 2,
      0, 0, 1, 0,
      0, 0, 0, 1
    );
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    // clip space -> canvas CSS px (perspective divide happens in DOMMatrix)
    toCss.set(
      cw / 2, 0, 0, cw / 2,
      0, -ch / 2, 0, ch / 2,
      0, 0, 1, 0,
      0, 0, 0, 1
    );
    m.multiplyMatrices(toCss, camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse)
      .multiply(mesh.matrixWorld)
      .multiply(local);
    // Drop clip-space z so the DOM transform stays a plane-to-plane projection.
    const e = m.elements;
    e[2] = e[6] = e[10] = e[14] = 0;
    e[10] = 1;
    // Hide it from hit testing when we see the back of the plane.
    const facing = mesh.getWorldDirection(new THREE.Vector3())
      .dot(camera.position.clone().sub(mesh.getWorldPosition(new THREE.Vector3()))) > 0;
    // Hidden counts up the tree: a scene may hide the group the mesh is in.
    let shown = true;
    for (let o = mesh; o; o = o.parent) if (!o.visible) shown = false;
    element.inert = !facing || !shown;
    canvas.updateElementGeometry(element, {
      canvasTransform: DOMMatrix.fromFloat64Array(Float64Array.from(e)),
    });
  }

  return { texture, element, upload, updateHitTest };
}

// Without html-in-canvas the scene still runs: the HTML stays out of view, the
// plane gets a flat grey placeholder (fully transparent where the material is
// transparent, e.g. sprite labels), and a notice points to the screenshots.
function unsupportedFallback(element) {
  element.style.setProperty("display", "none", "important"); // beats scene CSS like display:grid
  const texture = new THREE.DataTexture(new Uint8Array([200, 204, 208, 0]), 1, 1);
  texture.needsUpdate = true;
  if (!document.getElementById("html-in-canvas-notice")) {
    const notice = document.createElement("div");
    notice.id = "html-in-canvas-notice";
    notice.setAttribute("role", "status");
    notice.innerHTML =
      'This scene needs <b>html-in-canvas</b> (Chrome 158+ or the latest Edge), so its HTML screens are blank here. ' +
      '<a href="../../index.html">See the screenshots</a> or open <a href="before.html">the original</a>.';
    notice.style.cssText =
      "position:fixed;z-index:2147483647;left:50%;top:12px;transform:translateX(-50%);" +
      "max-width:min(640px,calc(100vw - 24px));padding:10px 16px;border-radius:10px;" +
      "background:#16263a;color:#fff;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 24px #0004";
    for (const a of notice.querySelectorAll("a")) a.style.color = "#8fe3d6";
    document.body.append(notice);
  }
  return { texture, element, upload() {}, updateHitTest() {} };
}
