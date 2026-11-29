// Render a live HTML element into a three.js texture with Chrome's html-in-canvas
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
import * as THREE from "https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.module.min.js";

export const htmlInCanvasSupported =
  typeof HTMLCanvasElement !== "undefined" &&
  "requestPaint" in HTMLCanvasElement.prototype &&
  typeof WebGL2RenderingContext !== "undefined" &&
  "texElementSubImage2D" in WebGL2RenderingContext.prototype;

// Options:
//   mipmaps    regenerate mipmaps after each upload (sharper at a distance/angle)
//   anisotropy texture anisotropy (e.g. renderer.capabilities.getMaxAnisotropy())
export function createHTMLTexture(renderer, element, { mipmaps = false, anisotropy = 1 } = {}) {
  const canvas = renderer.domElement;
  const gl = renderer.getContext();
  canvas.setAttribute("content", "drawable");
  element.setAttribute("drawable", "");
  canvas.appendChild(element);

  const width = element.offsetWidth;
  const height = element.offsetHeight;

  // Allocate GPU storage through three.js so it owns the WebGLTexture.
  const texture = new THREE.DataTexture(new Uint8Array(width * height * 4), width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = mipmaps;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  renderer.initTexture(texture);

  function upload() {
    const glTexture = renderer.properties.get(texture).__webglTexture;
    renderer.state.bindTexture(gl.TEXTURE_2D, glTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); // DOM rows go top-down, GL rows bottom-up
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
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
    element.inert = !facing || !mesh.visible;
    canvas.updateElementGeometry(element, {
      canvasTransform: DOMMatrix.fromFloat64Array(Float64Array.from(e)),
    });
  }

  return { texture, element, upload, updateHitTest };
}
