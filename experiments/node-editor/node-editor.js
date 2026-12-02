// A node editor on a 2D canvas. Every node is a real HTML element drawn with
// html-in-canvas (ctx.drawElementImage), so its text boxes, sliders, menus and
// links are the browser's own: typing, IME, selection, copy and paste, Tab and
// focus rings all just work. Wires, the grid and the view live on the canvas.
//
// The workflow is a mock of a text-to-image pipeline. "Run" walks the graph
// for real (order, missing inputs, caching) but only pretends to sample: the
// picture is a made-up landscape painted from the prompt and the seed.

export const supported =
  typeof CanvasRenderingContext2D !== "undefined" &&
  "drawElementImage" in CanvasRenderingContext2D.prototype &&
  "requestPaint" in HTMLCanvasElement.prototype;

// ---- Port types: each has a colour, and only like connects to like ----
const TYPES = {
  MODEL: "#b69cf0",
  ENCODER: "#f2d15c",
  DECODER: "#ef8f8f",
  CONDITIONING: "#ffa463",
  LATENT: "#f08ac0",
  IMAGE: "#6cb6f5",
};

const MODELS = ["lumen-xl-1.0", "pastel-mix-v2", "inkwash-3"];

// ---- Node kinds ----
// inputs/outputs: [name, TYPE]. widgets: [name, kind, default, options].
const KINDS = {
  loader: {
    title: "Load Model", hue: "#6b5ca8", width: 250,
    outputs: [["model", "MODEL"], ["text encoder", "ENCODER"], ["decoder", "DECODER"]],
    widgets: [["model", "select", MODELS[0], { options: MODELS }]],
    ms: 700,
  },
  prompt: {
    title: "Prompt", hue: "#8a6a2e", width: 290,
    inputs: [["text encoder", "ENCODER"]],
    outputs: [["conditioning", "CONDITIONING"]],
    widgets: [["text", "textarea", ""]],
    ms: 250,
  },
  latent: {
    title: "Empty Image", hue: "#8a3f6a", width: 230,
    outputs: [["latent", "LATENT"]],
    widgets: [["width", "number", 768, { min: 256, max: 2048, step: 64 }], ["height", "number", 512, { min: 256, max: 2048, step: 64 }]],
    ms: 100,
  },
  sampler: {
    title: "Sampler", hue: "#2f6a5a", width: 280,
    inputs: [["model", "MODEL"], ["positive", "CONDITIONING"], ["negative", "CONDITIONING"], ["latent", "LATENT"]],
    outputs: [["latent", "LATENT"]],
    widgets: [
      ["seed", "seed", 1234],
      ["steps", "range", 20, { min: 1, max: 50, step: 1 }],
      ["guidance", "range", 6.5, { min: 1, max: 15, step: 0.5 }],
      ["method", "select", "euler", { options: ["euler", "euler ancestral", "dpm++ 2m", "ddim"] }],
    ],
    result: true,
  },
  decode: {
    title: "Decode", hue: "#8a3f3f", width: 220,
    inputs: [["latent", "LATENT"], ["decoder", "DECODER"]],
    outputs: [["image", "IMAGE"]],
    ms: 400,
  },
  upscale: {
    title: "Upscale", hue: "#2f5a8a", width: 220,
    inputs: [["image", "IMAGE"]],
    outputs: [["image", "IMAGE"]],
    widgets: [["factor", "select", "2×", { options: ["1.5×", "2×", "3×"] }]],
    ms: 500,
  },
  preview: {
    title: "Preview", hue: "#2f5a8a", width: 300,
    inputs: [["image", "IMAGE"]],
    result: true, output: true, ms: 150,
  },
  save: {
    title: "Save Image", hue: "#2f5a8a", width: 260,
    inputs: [["image", "IMAGE"]],
    widgets: [["file name", "text", "landscape"]],
    result: true, output: true, ms: 300,
  },
  note: {
    title: "Note", hue: "#4a4d55", width: 260,
    widgets: [["text", "textarea", ""]],
  },
};

const NOTE =
  "Every node here is HTML drawn into a canvas. Type in the boxes, drag the sliders, " +
  "select some text and copy it: it's all the browser's own controls.\n\n" +
  "Drag from a coloured dot to another of the same colour to connect, then press Run.";

const DEFAULT = {
  nodes: [
    { id: 1, kind: "loader", x: 40, y: 140 },
    { id: 2, kind: "prompt", x: 360, y: 20, values: { text: "a quiet lake at sunset, mountains, soft light" } },
    { id: 3, kind: "prompt", x: 360, y: 250, values: { text: "blurry, noise" } },
    { id: 4, kind: "latent", x: 360, y: 470 },
    { id: 5, kind: "sampler", x: 720, y: 110 },
    { id: 6, kind: "decode", x: 1070, y: 110 },
    { id: 7, kind: "preview", x: 1360, y: 20 },
    { id: 8, kind: "upscale", x: 1360, y: 400 },
    { id: 9, kind: "save", x: 1640, y: 400 },
    { id: 10, kind: "note", x: 40, y: 400, values: { text: NOTE } },
  ],
  links: [
    [1, 0, 5, 0], [1, 1, 2, 0], [1, 1, 3, 0], [2, 0, 5, 1], [3, 0, 5, 2],
    [4, 0, 5, 3], [5, 0, 6, 0], [1, 2, 6, 1], [6, 0, 7, 0], [6, 0, 8, 0], [8, 0, 9, 0],
  ],
};
const STORE = "node-editor-workflow-v2";

const STYLE = `
.ne { position: fixed; inset: 0; background: #141519; color: #d9dbe0; font: 13px/1.4 system-ui, sans-serif; overflow: hidden; }
.ne > canvas { display: block; width: 100vw; height: 100vh; touch-action: none; cursor: default; }
.ne > canvas.panning { cursor: grabbing; }
/* Touch: the page handles drags and pinches itself; text boxes still scroll with one finger. */
.ne > canvas * { touch-action: none; }
.ne > canvas textarea { touch-action: pan-x pan-y; }
.ne-bar { position: fixed; left: 14px; top: 12px; z-index: 1; display: flex; gap: 8px; align-items: center; }
.ne-bar button { all: unset; cursor: pointer; padding: 6px 12px; border-radius: 8px; font-size: 12.5px; background: #24262b; color: #e6e7ea; border: 1px solid #383b42; }
.ne-bar button:hover { border-color: #7aa7ff; }
.ne-bar button:focus-visible { outline: 2px solid #7aa7ff; outline-offset: 2px; }
.ne-bar .run { background: #2f6fdf; border-color: #2f6fdf; color: #fff; font-weight: 600; padding: 6px 16px; }
.ne-bar .run:hover { background: #3d7cf0; }
.ne-bar .run.stop { background: #b0413e; border-color: #b0413e; }
.ne-zoom { min-width: 42px; text-align: center; }
.ne-bar .d3[aria-pressed="true"] { border-color: #7aa7ff; color: #a9c6ff; }
.ne-status { font-size: 12.5px; color: #9a9ea8; margin-left: 4px; }
.ne-status.bad { color: #ff9b8f; }
.ne-hud { position: fixed; left: 12px; bottom: 10px; padding: 5px 10px; border-radius: 8px; background: #141519e6; font-size: 11.5px; color: #8c909a; pointer-events: none; }
.ne-hud b { color: #c6c9d0; font-weight: 600; }
/* Phones: the toolbar wraps instead of running off screen. */
.ne-bar button { white-space: nowrap; }
@media (max-width: 760px) {
  /* One row of buttons that swipes sideways; the status gets its own line below. */
  .ne-bar { left: 0; right: 0; top: 6px; gap: 6px; padding: 4px 10px; overflow-x: auto; scrollbar-width: none; overscroll-behavior-x: contain; }
  .ne-bar::-webkit-scrollbar { display: none; }
  .ne-bar button { flex: none; padding: 6px 10px; }
  .ne-status { position: fixed; left: 12px; right: 12px; top: 52px; margin: 0; }
  .ne-status:empty { display: none; }
  .ne-hud { display: none; }
}

.ne-menu { position: fixed; z-index: 2; width: 240px; padding: 6px; border-radius: 10px; background: #23252a; border: 1px solid #3a3d44; box-shadow: 0 10px 30px #0008; }
.ne-menu[hidden] { display: none; }
.ne-menu input { all: unset; box-sizing: border-box; width: 100%; padding: 6px 9px; border-radius: 7px; background: #17181c; border: 1px solid #3a3d44; font-size: 13px; }
.ne-menu ul { list-style: none; margin: 6px 0 0; padding: 0; max-height: 260px; overflow: auto; }
.ne-menu li { padding: 5px 9px; border-radius: 6px; cursor: pointer; display: flex; justify-content: space-between; gap: 8px; }
.ne-menu li small { color: #8c909a; }
.ne-menu li.on, .ne-menu li:hover { background: #2f6fdf; color: #fff; }
.ne-menu li.on small, .ne-menu li:hover small { color: #dbe6ff; }

.ne-node {
  position: relative; box-sizing: border-box; background: #26282d; color: #d9dbe0;
  border: 1.5px solid #3a3d44; border-radius: 10px; overflow: hidden; font: 12.5px/1.4 system-ui, sans-serif;
}
.ne-node.selected { border-color: #e9edf5; }
.ne-node.running { border-color: #5fd38d; box-shadow: 0 0 0 2px #5fd38d55; }
.ne-node.error { border-color: #ff6b5e; }
.ne-node header { display: flex; align-items: center; gap: 8px; padding: 6px 10px; background: var(--hue); color: #fff; font-weight: 600; cursor: move; user-select: none; }
.ne-node header .state { margin-left: auto; font-weight: 400; font-size: 11px; color: #ffffffc0; font-variant-numeric: tabular-nums; }
.ne-node .bar { height: 3px; background: #0003; }
.ne-node .bar i { display: block; height: 100%; width: calc(var(--p, 0) * 100%); background: #5fd38d; }
.ne-node .ports { display: flex; justify-content: space-between; gap: 10px; padding: 6px 0 2px; user-select: none; }
.ne-node .ports > div { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.ne-node .port { display: flex; align-items: center; gap: 7px; padding: 1px 8px; color: #b9bcc4; font-size: 12px; cursor: crosshair; white-space: nowrap; }
.ne-node .port.out { justify-content: flex-end; }
.ne-node .port:hover { color: #fff; }
.ne-node .dot { width: 10px; height: 10px; flex: none; border-radius: 50%; box-sizing: border-box; border: 2px solid var(--t); background: #26282d; }
.ne-node .port.linked .dot { background: var(--t); }
.ne[data-drag] .ne-node .port.match .dot { box-shadow: 0 0 0 3px #fff8; }
.ne[data-drag] .ne-node .port:not(.match) { opacity: 0.35; }
.ne-node .widgets { display: flex; flex-direction: column; gap: 6px; padding: 6px 10px 10px; }
.ne-node label { display: grid; grid-template-columns: 74px 1fr; align-items: center; gap: 8px; color: #a5a9b2; font-size: 12px; }
.ne-node label.tall { grid-template-columns: 1fr; }
.ne-node label.tall > span { display: none; }
.ne-node :is(input[type=text], input[type=number], select, textarea) {
  box-sizing: border-box; width: 100%; min-width: 0; padding: 4px 7px; border-radius: 6px; font: inherit; font-size: 12.5px;
  background: #1b1c20; color: #e6e7ea; border: 1px solid #3a3d44;
}
.ne-node textarea { resize: none; height: 78px; line-height: 1.45; }
.ne-node.note textarea { height: 150px; background: #2d2f35; border-color: transparent; color: #c9ccd3; }
.ne-node :is(input, select, textarea, button, a):focus-visible { outline: 2px solid #7aa7ff; outline-offset: 0; }
.ne-node .row { display: flex; gap: 6px; align-items: center; min-width: 0; }
.ne-node .row button { all: unset; cursor: pointer; padding: 3px 7px; border-radius: 6px; background: #33363c; color: #e6e7ea; font-size: 12px; }
.ne-node .row button:hover { background: #41454d; }
.ne-node input[type=range] { flex: 1; min-width: 0; accent-color: #5fa0ff; }
.ne-node output { min-width: 30px; text-align: right; color: #e6e7ea; font-variant-numeric: tabular-nums; }
.ne-node .result { padding: 0 10px 10px; display: flex; flex-direction: column; gap: 5px; }
.ne-node .result:empty { display: none; }
.ne-node .result img { display: block; width: 100%; border-radius: 6px; background: #1b1c20; }
.ne-node .result .cap { display: flex; justify-content: space-between; gap: 8px; color: #9a9ea8; font-size: 11.5px; }
.ne-node .result a { color: #8ab4ff; }
.ne-node .msg { padding: 0 10px 8px; color: #ff9b8f; font-size: 11.5px; }
.ne-node .msg:empty { display: none; }
`;

export function mountEditor() {
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);
  const root = document.createElement("div");
  root.className = "ne";
  root.innerHTML = `
    <div class="ne-bar">
      <button type="button" class="run" title="Run the workflow (Ctrl+Enter)">Run</button>
      <button type="button" class="add" title="Add a node (or double-click empty space)">Add node</button>
      <button type="button" class="fit" title="Fit every node on screen (Home)">Fit</button>
      <button type="button" class="d3" aria-pressed="false" title="Tilt into 3D: each step of the pipeline on its own layer (3)">3D</button>
      <button type="button" class="out" title="Zoom out">−</button>
      <button type="button" class="ne-zoom" title="Zoom to 100%">100%</button>
      <button type="button" class="in" title="Zoom in">+</button>
      <button type="button" class="reset" title="Put back the example workflow">Reset</button>
      <span class="ne-status" aria-live="polite"></span>
    </div>
    <div class="ne-menu" hidden><input type="search" placeholder="Add a node…" aria-label="Find a node to add"><ul role="listbox"></ul></div>
    <div class="ne-hud"><b>Drag</b> empty space to pan · <b>scroll</b> to zoom · drag a node by its <b>title</b> ·
      drag from a <b>dot</b> to a dot of the same colour to connect · drag a plugged <b>input</b> away to unplug ·
      <b>double-click</b> empty space to add a node · <b>Delete</b> removes the selected node · <b>Ctrl+Enter</b> runs ·
      in <b>3D</b>, drag to turn around the node nearest the pointer, <b>Shift</b>- or right-drag to pan, <b>Fit</b> for the starting angle</div>`;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("content", "drawable");
  root.prepend(canvas);
  document.body.append(root);
  const $ = (s) => root.querySelector(s);
  const status = $(".ne-status"), runBtn = $(".run"), zoomLabel = $(".ne-zoom");
  const ctx = canvas.getContext("2d");

  // ---- Model ----
  let nodes = new Map(); // id → node
  let links = []; // { from: [id, slot], to: [id, slot] }
  let order = []; // draw order, last on top
  let nextId = 1, selected = null;

  function say(text, bad = false) { status.textContent = text; status.classList.toggle("bad", bad); }

  function makeNode({ id, kind, x, y, values = {} }) {
    const K = KINDS[kind];
    const n = { id: id ?? nextId, kind, K, x, y, values: {}, w: K.width, h: 100, ports: { in: [], out: [] } };
    nextId = Math.max(nextId, n.id + 1);
    const el = (n.el = document.createElement("section"));
    el.className = `ne-node ${kind}`;
    el.setAttribute("drawable", "");
    el.style.width = `${K.width}px`;
    el.style.setProperty("--hue", K.hue);
    el.dataset.id = n.id;
    el.innerHTML = `<header><span class="title"></span><span class="state"></span></header><div class="bar"><i></i></div>`;
    el.querySelector(".title").textContent = K.title;

    if (K.inputs || K.outputs) {
      const ports = document.createElement("div");
      ports.className = "ports";
      for (const dir of ["in", "out"]) {
        const col = document.createElement("div");
        (dir === "in" ? K.inputs : K.outputs)?.forEach(([name, type], slot) => {
          const p = document.createElement("div");
          p.className = `port ${dir}`;
          Object.assign(p.dataset, { slot, type });
          p.style.setProperty("--t", TYPES[type]);
          p.title = `${name} (${type.toLowerCase()})`;
          const dot = document.createElement("i"), label = document.createElement("span");
          dot.className = "dot";
          label.textContent = name;
          if (dir === "in") p.append(dot, label); else p.append(label, dot);
          col.append(p);
          n.ports[dir].push({ el: p, dot, type, name, x: 0, y: 0 });
        });
        ports.append(col);
      }
      el.append(ports);
    }

    if (K.widgets) {
      const box = document.createElement("div");
      box.className = "widgets";
      for (const [name, type, def, opt = {}] of K.widgets) {
        const v = values[name] ?? (kind === "note" && name === "text" ? NOTE : def);
        n.values[name] = v;
        const label = document.createElement("label");
        label.innerHTML = "<span></span>";
        label.firstChild.textContent = name;
        let control;
        if (type === "select") {
          control = document.createElement("select");
          for (const o of opt.options) control.append(new Option(o, o, false, o === v));
        } else if (type === "textarea") {
          control = document.createElement("textarea");
          control.value = v;
          control.spellcheck = false;
          label.classList.add("tall");
          if (kind === "prompt") control.placeholder = "Describe the picture…";
        } else if (type === "range") {
          control = document.createElement("div");
          control.className = "row";
          const r = Object.assign(document.createElement("input"), { type: "range", min: opt.min, max: opt.max, step: opt.step, value: v });
          const out = document.createElement("output");
          out.textContent = v;
          r.addEventListener("input", () => { out.textContent = r.value; });
          control.append(r, out);
        } else if (type === "seed") {
          control = document.createElement("div");
          control.className = "row";
          const num = Object.assign(document.createElement("input"), { type: "number", min: 0, max: 999999, value: v });
          const dice = Object.assign(document.createElement("button"), { type: "button", textContent: "🎲", title: "Random seed" });
          dice.addEventListener("click", () => { num.value = Math.floor(Math.random() * 1e6); num.dispatchEvent(new Event("input", { bubbles: true })); });
          control.append(num, dice);
        } else {
          control = Object.assign(document.createElement("input"), { type, value: v, ...opt });
        }
        label.append(control);
        const field = control.matches("input, select, textarea") ? control : control.querySelector("input");
        field.addEventListener("input", () => {
          n.values[name] = type === "number" || type === "range" || type === "seed" ? Number(field.value) : field.value;
          save();
        });
        field.addEventListener("change", () => field.dispatchEvent(new Event("input")));
        box.append(label);
      }
      el.append(box);
    }
    const msg = document.createElement("div");
    msg.className = "msg";
    el.append(msg);
    if (K.result) {
      const res = document.createElement("div");
      res.className = "result";
      el.append(res);
    }
    canvas.append(el);
    resizer.observe(el);
    nodes.set(n.id, n);
    order.push(n);
    return n;
  }

  function removeNode(n) {
    links = links.filter((l) => l.from[0] !== n.id && l.to[0] !== n.id);
    nodes.delete(n.id);
    order = order.filter((m) => m !== n);
    resizer.unobserve(n.el);
    n.el.remove();
    if (selected === n) selected = null;
    cache.delete(n.id);
    markLinked();
    save();
    invalidate();
  }

  function connect(from, to) {
    const a = nodes.get(from[0]).ports.out[from[1]], b = nodes.get(to[0]).ports.in[to[1]];
    if (!a || !b || a.type !== b.type || from[0] === to[0]) return false;
    if (reaches(to[0], from[0])) { say("That would make a loop.", true); return false; }
    links = links.filter((l) => !(l.to[0] === to[0] && l.to[1] === to[1])); // an input takes one wire
    links.push({ from, to });
    markLinked();
    save();
    return true;
  }
  // Is there a path from node a to node b?
  function reaches(a, b) {
    const seen = new Set(), stack = [a];
    while (stack.length) {
      const x = stack.pop();
      if (x === b) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      for (const l of links) if (l.from[0] === x) stack.push(l.to[0]);
    }
    return false;
  }
  function markLinked() {
    if (typeof stages === "function") stages();
    for (const n of nodes.values()) for (const dir of ["in", "out"]) for (const p of n.ports[dir]) p.el.classList.remove("linked");
    for (const l of links) {
      nodes.get(l.from[0]).ports.out[l.from[1]].el.classList.add("linked");
      nodes.get(l.to[0]).ports.in[l.to[1]].el.classList.add("linked");
    }
  }

  // ---- Sizes and dot positions, kept fresh as nodes change size ----
  const resizer = new ResizeObserver((entries) => {
    for (const e of entries) measure(nodes.get(Number(e.target.dataset.id)));
    invalidate();
  });
  function measure(n) {
    if (!n) return;
    n.w = n.el.offsetWidth;
    n.h = n.el.offsetHeight;
    for (const dir of ["in", "out"])
      for (const p of n.ports[dir]) {
        let x = p.dot.offsetWidth / 2, y = p.dot.offsetHeight / 2;
        for (let e = p.dot; e && e !== n.el; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
        p.x = x;
        p.y = y;
      }
  }

  // ---- Saving: positions, values and wires, in this browser only ----
  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const data = {
        nodes: order.map((n) => ({ id: n.id, kind: n.kind, x: Math.round(n.x), y: Math.round(n.y), values: n.values })),
        links: links.map((l) => [...l.from, ...l.to]),
      };
      try { localStorage.setItem(STORE, JSON.stringify(data)); } catch {}
    }, 300);
  }
  function load(data) {
    for (const n of [...nodes.values()]) { resizer.unobserve(n.el); n.el.remove(); }
    nodes = new Map(); links = []; order = []; nextId = 1; selected = null; cache.clear();
    for (const d of data.nodes) if (KINDS[d.kind]) makeNode(d);
    for (const [a, i, b, j] of data.links) if (nodes.has(a) && nodes.has(b)) connect([a, i], [b, j]);
    markLinked();
    for (const n of nodes.values()) measure(n);
  }

  // ---- View: screen px = view.x/y + world px × view.s ----
  const view = { x: 0, y: 0, s: 1 };
  let dpr = 1;
  const toScreen = (x, y) => [view.x + x * view.s, view.y + y * view.s];
  const toWorld = (x, y) => [(x - view.x) / view.s, (y - view.y) / view.s];
  function resize() {
    dpr = devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    invalidate();
  }
  let queued = false;
  function invalidate() {
    if (queued) return;
    queued = true;
    canvas.requestPaint();
  }
  canvas.addEventListener("paint", () => { queued = false; draw(); });

  function zoomAt(f, sx, sy) {
    if (persp) {
      if (camAnim) return;
      dollyTo(1 / f, pivotAt(sx, sy));
      return invalidate();
    }
    const s = Math.min(2, Math.max(0.2, view.s * f));
    view.x = sx - ((sx - view.x) * s) / view.s;
    view.y = sy - ((sy - view.y) * s) / view.s;
    view.s = s;
    invalidate();
  }
  function fit() {
    if (persp) {
      if (camAnim) return;
      // Back to the starting angle (the short way round) with everything in view.
      const b = bounds(), yaw = YAW0 + Math.round((cam.yaw - YAW0) / (2 * Math.PI)) * 2 * Math.PI;
      return animateCam({ tx: b.cx, ty: b.cy, tz: (b.k * LAYER) / 2, yaw, pitch: PITCH0, dist: fitDist(b, yaw, PITCH0) }, 700);
    }
    if (!nodes.size) { Object.assign(view, { x: 40, y: 70, s: 1 }); return invalidate(); }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes.values()) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h); }
    const top = 64, bottom = 44, pad = 30;
    const s = Math.min(1, (innerWidth - 2 * pad) / (x1 - x0), (innerHeight - top - bottom - 2 * pad) / (y1 - y0));
    view.s = Math.max(0.2, s);
    view.x = (innerWidth - (x1 - x0) * view.s) / 2 - x0 * view.s;
    view.y = top + pad + (innerHeight - top - bottom - 2 * pad - (y1 - y0) * view.s) / 2 - y0 * view.s;
    invalidate();
  }

  // ---- 3D: the same board in perspective, each step of the pipeline on its
  // own layer further back. With yaw, pitch and layer spacing at 0 and the
  // camera at focal / view.s, the projection is exactly the 2D view, so the
  // switch is one smooth camera move. Nodes stay facing the camera (only
  // scaled, never skewed), so their controls keep working in 3D.
  const FOV_TAN = Math.tan((25 * Math.PI) / 180), LAYER = 280;
  const focal = () => innerHeight / 2 / FOV_TAN;
  let d3 = false, persp = false, camAnim = null, drawOrder = [];
  const cam = { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 0, dist: 1000, zk: 0 };
  const stageOf = new Map(); // id → step number: the longest chain of nodes feeding it
  function stages() {
    stageOf.clear();
    const st = (id, seen = new Set()) => {
      if (stageOf.has(id)) return stageOf.get(id);
      if (seen.has(id)) return 0;
      seen.add(id);
      let k = 0;
      for (const l of links) if (l.to[0] === id) k = Math.max(k, st(l.from[0], seen) + 1);
      stageOf.set(id, k);
      return k;
    };
    for (const id of nodes.keys()) st(id);
    // A node with no wires at all, like a Note, isn't a step: it floats in
    // front of the first layer, on no plate, so it never hides behind one.
    for (const id of nodes.keys()) if (!links.some((l) => l.from[0] === id || l.to[0] === id)) stageOf.set(id, -1);
  }
  const zOf = (n) => (stageOf.get(n.id) ?? 0) * LAYER * cam.zk;
  const camAxes = () => {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    return { cy, sy, cp, sp, right: [cy, 0, -sy], down: [-sy * sp, cp, -cy * sp], fwd: [sy * cp, sp, cy * cp] };
  };
  const YAW0 = -0.45, PITCH0 = -0.22, PITCH_MAX = 1.35;
  // The camera sits at target − forward × dist.
  const camPos = (A = camAxes()) => [cam.tx - A.fwd[0] * cam.dist, cam.ty - A.fwd[1] * cam.dist, cam.tz - A.fwd[2] * cam.dist];
  function placeCam(C, A = camAxes()) { cam.tx = C[0] + A.fwd[0] * cam.dist; cam.ty = C[1] + A.fwd[1] * cam.dist; cam.tz = C[2] + A.fwd[2] * cam.dist; }
  // The 3D middle of the node nearest a screen point: what you're pointing at.
  function pivotAt(mx, my) {
    let best = null, bestD = Infinity;
    for (const n of nodes.values()) {
      const r = rectFor(n);
      if (!r.vis) continue;
      const d = Math.hypot(r.x + (n.w * r.s) / 2 - mx, r.y + (n.h * r.s) / 2 - my);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best ? [best.x + best.w / 2, best.y + best.h / 2, zOf(best)] : [cam.tx, cam.ty, cam.tz];
  }
  // Turn the camera around point P, like a turntable: sideways without limit,
  // up and down short of upside down, so it can always be turned back.
  function orbitBy(dyaw, dpitch, P) {
    const A = camAxes(), C = camPos(A);
    const v = [C[0] - P[0], C[1] - P[1], C[2] - P[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const a = dot(v, A.right), b = dot(v, A.down), c = dot(v, A.fwd);
    cam.yaw += dyaw;
    cam.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, cam.pitch + dpitch));
    const B = camAxes();
    placeCam([0, 1, 2].map((k) => P[k] + a * B.right[k] + b * B.down[k] + c * B.fwd[k]), B);
  }
  // Move the camera toward (or away from) point P.
  function dollyTo(k, P) {
    const nd = Math.min(30000, Math.max(250, cam.dist * k));
    k = nd / cam.dist;
    const A = camAxes(), C = camPos(A);
    cam.dist = nd;
    placeCam([0, 1, 2].map((i) => P[i] + (C[i] - P[i]) * k), A);
  }
  function project(x, y, z) {
    const { cy, sy, cp, sp } = camAxes();
    const vx = x - cam.tx, vy = y - cam.ty, vz = z - cam.tz;
    const x1 = vx * cy - vz * sy, z1 = vx * sy + vz * cy;
    const y2 = vy * cp - z1 * sp, z2 = vy * sp + z1 * cp;
    const depth = z2 + cam.dist, f = focal() / depth;
    return { x: innerWidth / 2 + x1 * f, y: innerHeight / 2 + y2 * f, f, depth };
  }
  // A node's box on screen, in either mode.
  function rectFor(n) {
    if (!persp) return { x: view.x + n.x * view.s, y: view.y + n.y * view.s, s: view.s, depth: 0, vis: true };
    const p = project(n.x + n.w / 2, n.y + n.h / 2, zOf(n));
    return { x: p.x - (n.w * p.f) / 2, y: p.y - (n.h * p.f) / 2, s: p.f, depth: p.depth, vis: p.depth > 60 };
  }
  function bounds() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, k = 0;
    for (const n of nodes.values()) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h); k = Math.max(k, stageOf.get(n.id) ?? 0); }
    return nodes.size ? { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k } : { x0: 0, y0: 0, x1: 0, y1: 0, cx: 0, cy: 0, k: 0 };
  }
  function animateCam(to, ms, done) {
    camAnim = { from: { ...cam }, to, t0: performance.now(), ms, done };
    (function frame(now) {
      if (!camAnim) return;
      const t = Math.min(1, (now - camAnim.t0) / camAnim.ms), k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      for (const key in camAnim.to) cam[key] = camAnim.from[key] + (camAnim.to[key] - camAnim.from[key]) * k;
      invalidate();
      if (t < 1) requestAnimationFrame(frame);
      else { const d = camAnim.done; camAnim = null; d?.(); }
    })(performance.now());
  }
  // How far back to stand to see the whole board from the current angle.
  function fitDist(b, yaw = cam.yaw, pitch = cam.pitch) {
    const saved = { ...cam };
    Object.assign(cam, { yaw, pitch, dist: 0, tx: b.cx, ty: b.cy, tz: (b.k * LAYER) / 2, zk: 1 });
    const { cy, sy, cp, sp } = camAxes(), F = focal(), halfW = innerWidth / 2 - 40, halfH = innerHeight / 2 - 80;
    let dist = 300;
    for (const n of nodes.values()) {
      const vx = n.x + n.w / 2 - cam.tx, vy = n.y + n.h / 2 - cam.ty, vz = zOf(n) - cam.tz;
      const x1 = vx * cy - vz * sy, z1 = vx * sy + vz * cy, y2 = vy * cp - z1 * sp, z2 = vy * sp + z1 * cp;
      dist = Math.max(dist, ((Math.abs(x1) + n.w / 2) * F) / halfW - z2, ((Math.abs(y2) + n.h / 2) * F) / halfH - z2);
    }
    Object.assign(cam, saved);
    return dist;
  }
  function enter3D() {
    if (d3 || camAnim) return;
    d3 = persp = true;
    stages();
    Object.assign(cam, { tx: (innerWidth / 2 - view.x) / view.s, ty: (innerHeight / 2 - view.y) / view.s, tz: 0, yaw: 0, pitch: 0, dist: focal() / view.s, zk: 0 });
    const b = bounds(), yaw = YAW0, pitch = PITCH0;
    animateCam({ tx: b.cx, ty: b.cy, tz: (b.k * LAYER) / 2, yaw, pitch, zk: 1, dist: fitDist(b, yaw, pitch) }, 1100);
    d3Btn.setAttribute("aria-pressed", "true");
  }
  function exit3D() {
    if (!d3 || camAnim) return;
    const turn = (a) => Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
    animateCam({ yaw: turn(cam.yaw), pitch: turn(cam.pitch), zk: 0, tz: 0 }, 900, () => {
      d3 = persp = false;
      view.s = Math.min(2, Math.max(0.2, focal() / cam.dist));
      view.x = innerWidth / 2 - cam.tx * view.s;
      view.y = innerHeight / 2 - cam.ty * view.s;
      invalidate();
    });
    d3Btn.setAttribute("aria-pressed", "false");
  }

  // ---- Drawing ----
  const portAt = (n, dir, slot) => { const p = n.ports[dir][slot], r = rectFor(n); return [r.x + p.x * r.s, r.y + p.y * r.s]; };
  function wire(x0, y0, x1, y1) {
    const d = Math.max(40 * view.s, Math.abs(x1 - x0) * 0.5);
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(x0 + d, y0, x1 - d, y1, x1, y1);
  }
  function draw() {
    const s = view.s;
    ctx.reset();
    ctx.fillStyle = "#141519";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Grid: fine lines, every fifth a little brighter.
    const step = 24 * s;
    if (!persp && step >= 8) {
      ctx.lineWidth = 1;
      for (const major of [false, true]) {
        const st = major ? step * 5 : step;
        ctx.strokeStyle = major ? "#22242a" : "#1a1b20";
        ctx.beginPath();
        for (let x = ((view.x % st) + st) % st; x < innerWidth; x += st) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, innerHeight); }
        for (let y = ((view.y % st) + st) % st; y < innerHeight; y += st) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(innerWidth, Math.round(y) + 0.5); }
        ctx.stroke();
      }
    }

    // In 3D, a faint plate behind each step of the pipeline, with its number.
    if (persp && cam.zk > 0.05) {
      const groups = new Map();
      for (const n of nodes.values()) { const k = stageOf.get(n.id) ?? 0; if (k < 0) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
      const plates = [...groups].map(([k, ns]) => {
        const pad = 24, z = k * LAYER * cam.zk;
        const x0 = Math.min(...ns.map((n) => n.x)) - pad, x1 = Math.max(...ns.map((n) => n.x + n.w)) + pad;
        const y0 = Math.min(...ns.map((n) => n.y)) - pad - 22, y1 = Math.max(...ns.map((n) => n.y + n.h)) + pad;
        const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => project(x, y, z));
        return { k, pts, depth: project((x0 + x1) / 2, (y0 + y1) / 2, z).depth };
      }).sort((a, b) => b.depth - a.depth);
      for (const { k, pts } of plates) {
        if (pts.some((q) => q.depth < 60)) continue;
        ctx.globalAlpha = cam.zk;
        ctx.beginPath();
        pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.closePath();
        ctx.fillStyle = "#ffffff07";
        ctx.fill();
        ctx.strokeStyle = "#ffffff1c";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#8c909a";
        ctx.font = `${Math.max(9, 13 * pts[0].f)}px system-ui, sans-serif`;
        ctx.fillText(`step ${k + 1}`, pts[0].x + 8 * pts[0].f, pts[0].y + 16 * pts[0].f);
      }
      ctx.globalAlpha = 1;
    }

    // Wires, under the nodes. The ones feeding the running node march.
    ctx.lineCap = "round";
    for (const l of links) {
      const a = nodes.get(l.from[0]), b = nodes.get(l.to[0]);
      if (dragWire && dragWire.unplugged === l) continue;
      const [x0, y0] = portAt(a, "out", l.from[1]), [x1, y1] = portAt(b, "in", l.to[1]);
      const hot = running && b.el.classList.contains("running");
      ctx.strokeStyle = TYPES[a.ports.out[l.from[1]].type];
      ctx.globalAlpha = selected && selected !== a && selected !== b ? 0.45 : 0.95;
      const ws = persp ? (rectFor(a).s + rectFor(b).s) / 2 : s;
      ctx.lineWidth = Math.max(1.5, 3 * ws);
      ctx.setLineDash(hot ? [10 * ws, 8 * ws] : []);
      ctx.lineDashOffset = hot ? -performance.now() / 30 : 0;
      ctx.beginPath();
      wire(x0, y0, x1, y1);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Nodes, back to front. The size is passed explicitly so DPR isn't
    // applied twice; drawing also sets each node's hit-test box, and the last
    // one set wins, so the top node gets the click. Nodes off screen get a box
    // anyway, so a stale one can't catch clicks.
    // In 3D they go far to near instead, so the nearer one is on top.
    const rects = new Map(order.map((n) => [n, rectFor(n)]));
    drawOrder = persp ? [...order].sort((a, b) => rects.get(b).depth - rects.get(a).depth) : order;
    for (const n of drawOrder) {
      const r = rects.get(n), rs = r.s;
      if (r.vis && r.x < innerWidth && r.y < innerHeight && r.x + n.w * rs > 0 && r.y + n.h * rs > 0) {
        ctx.setTransform(dpr * rs, 0, 0, dpr * rs, dpr * r.x, dpr * r.y);
        ctx.drawElementImage(n.el, 0, 0, n.w, n.h);
      } else if (r.vis) {
        canvas.updateElementGeometry(n.el, { canvasTransform: new DOMMatrix([rs, 0, 0, rs, r.x, r.y]) });
      } else {
        canvas.updateElementGeometry(n.el, { canvasTransform: new DOMMatrix([0.001, 0, 0, 0.001, -1e5, -1e5]) });
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // While turning, a ring marks the point it turns around.
    if (drag?.kind === "orbit" && drag.moved) {
      const q = project(...drag.pivot);
      if (q.depth > 60) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, 7, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffffcc";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(q.x, q.y, 2, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
      }
    }

    // The wire being dragged, on top of everything.
    if (dragWire) {
      const n = nodes.get(dragWire.id);
      const [px, py] = portAt(n, dragWire.dir, dragWire.slot);
      const [tx, ty] = dragWire.snap ? portAt(nodes.get(dragWire.snap.id), dragWire.snap.dir, dragWire.snap.slot) : [dragWire.mx, dragWire.my];
      ctx.strokeStyle = TYPES[dragWire.type];
      ctx.lineWidth = Math.max(1.5, 3 * (persp ? rectFor(n).s : s));
      ctx.beginPath();
      if (dragWire.dir === "out") wire(px, py, tx, ty); else wire(tx, ty, px, py);
      ctx.stroke();
      if (dragWire.snap) {
        ctx.beginPath();
        ctx.arc(tx, ty, 9 * Math.max(0.6, s), 0, Math.PI * 2);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    zoomLabel.textContent = `${Math.round((persp ? focal() / cam.dist : s) * 100)}%`;
  }

  // ---- Selecting ----
  function select(n) {
    if (selected) selected.el.classList.remove("selected");
    selected = n;
    if (n) {
      n.el.classList.add("selected");
      order = order.filter((m) => m !== n).concat(n); // to the top
    }
    invalidate();
  }

  // ---- Pointer: pan, move nodes, drag wires ----
  let drag = null, dragWire = null;
  const nodeOf = (el) => nodes.get(Number(el?.closest(".ne-node")?.dataset.id));

  // The nearest dot of the right kind and type to a screen point, within reach.
  function snapFor(dw, mx, my, reach = 22) {
    const want = dw.dir === "out" ? "in" : "out";
    let best = null, bestD = reach;
    for (const n of nodes.values()) {
      if (n.id === dw.id) continue;
      n.ports[want].forEach((p, slot) => {
        if (p.type !== dw.type) return;
        const [x, y] = portAt(n, want, slot), d = Math.hypot(x - mx, y - my);
        if (d < bestD) { bestD = d; best = { id: n.id, dir: want, slot }; }
      });
    }
    return best;
  }
  // The top node under a screen point, from our own boxes.
  function nodeUnder(mx, my) {
    for (let k = drawOrder.length - 1; k >= 0; k--) {
      const n = drawOrder[k], r = rectFor(n);
      if (r.vis && mx >= r.x && mx <= r.x + n.w * r.s && my >= r.y && my <= r.y + n.h * r.s) return n;
    }
    return null;
  }
  function startWire(n, dir, slot, e) {
    const p = n.ports[dir][slot];
    dragWire = { id: n.id, dir, slot, type: p.type, mx: e.clientX, my: e.clientY, snap: null };
    root.dataset.drag = p.type;
    const want = dir === "out" ? "in" : "out";
    for (const m of nodes.values()) for (const q of m.ports[want]) q.el.classList.toggle("match", q.type === p.type && m !== n);
  }
  function endWire() {
    for (const m of nodes.values()) for (const dir of ["in", "out"]) for (const q of m.ports[dir]) q.el.classList.remove("match");
    delete root.dataset.drag;
    dragWire = null;
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.button !== 1 && !(e.button === 2 && persp)) return;
    closeMenu();
    const t = e.target;
    const n = t === canvas ? null : nodeOf(t);
    if (!n || e.button !== 0) {
      // Background (or middle button anywhere): pan.
      e.preventDefault();
      document.activeElement?.blur?.();
      drag = { kind: persp ? (e.shiftKey || e.button !== 0 ? "pan3" : "orbit") : "pan", id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, vx: view.x, vy: view.y, moved: false };
      if (drag.kind === "orbit") { if (camAnim) camAnim = null; drag.pivot = pivotAt(e.clientX, e.clientY); }
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add("panning");
      return;
    }
    select(n);
    const port = t.closest(".port");
    if (port) {
      e.preventDefault();
      const dir = port.classList.contains("in") ? "in" : "out", slot = Number(port.dataset.slot);
      const plugged = dir === "in" && links.find((l) => l.to[0] === n.id && l.to[1] === slot);
      if (plugged) {
        // Unplug: carry the wire's free end away from the input.
        links = links.filter((l) => l !== plugged);
        markLinked();
        startWire(nodes.get(plugged.from[0]), "out", plugged.from[1], e);
        dragWire.unplugged = plugged;
      } else startWire(n, dir, slot, e);
      drag = { kind: "wire", id: e.pointerId };
      canvas.setPointerCapture(e.pointerId);
      invalidate();
      return;
    }
    if (t.closest("input, textarea, select, button, a, output")) return; // the control's own behaviour
    e.preventDefault(); // no text selection while moving a node
    drag = { kind: "move", id: e.pointerId, n, x: e.clientX, y: e.clientY, nx: n.x, ny: n.y, s: rectFor(n).s };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 3) drag.moved = true;
    const mx = e.clientX - drag.lx, my = e.clientY - drag.ly;
    drag.lx = e.clientX; drag.ly = e.clientY;
    if (drag.kind === "pan") {
      view.x = drag.vx + dx;
      view.y = drag.vy + dy;
    } else if (drag.kind === "orbit") {
      orbitBy(mx * 0.005, -my * 0.005, drag.pivot);
    } else if (drag.kind === "pan3") {
      if (camAnim) camAnim = null;
      const { right, down } = camAxes(), f = focal() / cam.dist;
      cam.tx -= (right[0] * mx + down[0] * my) / f;
      cam.ty -= (right[1] * mx + down[1] * my) / f;
      cam.tz -= (right[2] * mx + down[2] * my) / f;
    } else if (drag.kind === "move") {
      if (persp) {
        // Along the screen: the camera's right and down, flattened onto the board.
        const { right, down } = camAxes();
        drag.n.x = drag.nx + (right[0] * dx + down[0] * dy) / drag.s;
        drag.n.y = drag.ny + (right[1] * dx + down[1] * dy) / drag.s;
      } else {
        drag.n.x = drag.nx + dx / view.s;
        drag.n.y = drag.ny + dy / view.s;
      }
    } else if (drag.kind === "wire") {
      dragWire.mx = e.clientX;
      dragWire.my = e.clientY;
      dragWire.snap = snapFor(dragWire, e.clientX, e.clientY);
    }
    invalidate();
  });

  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    canvas.classList.remove("panning");
    if ((d.kind === "pan" || d.kind === "orbit" || d.kind === "pan3") && !d.moved && e.type === "pointerup") select(null);
    if (d.kind === "move") save();
    if (d.kind === "wire") {
      const dw = dragWire;
      let target = dw.snap;
      // Dropped on a node but not on a dot: take its first free matching dot.
      const over = e.type === "pointerup" && !target ? nodeUnder(e.clientX, e.clientY) : null;
      if (over && over.id !== dw.id) {
        const want = dw.dir === "out" ? "in" : "out";
        const slots = over.ports[want].map((p, k) => k).filter((k) => over.ports[want][k].type === dw.type);
        const free = slots.find((k) => !links.some((l) => (want === "in" ? l.to : l.from)[0] === over.id && (want === "in" ? l.to : l.from)[1] === k));
        const k = want === "in" ? free ?? slots[0] : slots[0];
        if (k !== undefined) target = { id: over.id, dir: want, slot: k };
      }
      endWire();
      if (target) {
        const out = dw.dir === "out" ? [dw.id, dw.slot] : [target.id, target.slot];
        const inp = dw.dir === "out" ? [target.id, target.slot] : [dw.id, dw.slot];
        if (connect(out, inp)) say("");
      } else if (e.type === "pointerup" && !over) {
        // Dropped on empty space: offer the nodes that could take this wire.
        openMenu(e.clientX, e.clientY, { id: dw.id, dir: dw.dir, slot: dw.slot, type: dw.type });
      }
      save();
    }
    invalidate();
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  // Two fingers: pinch to zoom around the point between them (in 3D, the
  // camera moves in and out), and move them to pan. Watched on the way
  // down, so it works over nodes too; whatever one finger had started (a pan,
  // a node move, a wire) is dropped when the second one lands.
  const touches = new Map();
  let pinch = null;
  const two = () => { const [a, b] = [...touches.values()]; return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  root.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size !== 2) return;
    e.stopPropagation();
    e.preventDefault();
    if (drag) {
      // A wire half-way: don't connect it anywhere new; one just pulled off an
      // input goes back where it was.
      if (dragWire) { const u = dragWire.unplugged; dragWire.snap = u ? { id: u.to[0], dir: "in", slot: u.to[1] } : null; }
      try { canvas.releasePointerCapture(drag.id); } catch {}
      endDrag({ pointerId: drag.id, type: "pointercancel", clientX: 0, clientY: 0 });
    }
    document.activeElement?.blur?.();
    closeMenu();
    pinch = two();
  }, true);
  root.addEventListener("pointermove", (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pinch || touches.size < 2) return;
    e.stopPropagation();
    const t = two();
    const mx = t.x - pinch.x, my = t.y - pinch.y;
    if (!persp) { view.x += mx; view.y += my; }
    else if (!camAnim) {
      // 3D: the board slides with the fingers, along the screen (like Shift-drag).
      const { right, down } = camAxes(), f = focal() / cam.dist;
      cam.tx -= (right[0] * mx + down[0] * my) / f;
      cam.ty -= (right[1] * mx + down[1] * my) / f;
      cam.tz -= (right[2] * mx + down[2] * my) / f;
    }
    zoomAt(t.d / pinch.d, t.x, t.y);
    pinch = t;
  }, true);
  const lift = (e) => {
    if (!touches.delete(e.pointerId)) return;
    if (pinch && touches.size < 2) { pinch = null; e.stopPropagation(); }
  };
  root.addEventListener("pointerup", lift, true);
  root.addEventListener("pointercancel", lift, true);
  // A drag that starts on an image or link in a node would become the
  // browser's own drag and take the pointer away.
  root.addEventListener("dragstart", (e) => { if (e.target.closest?.(".ne-node")) e.preventDefault(); });

  canvas.addEventListener("wheel", (e) => {
    const box = e.target.closest?.("textarea, select");
    if (box && box.scrollHeight > box.clientHeight && !e.ctrlKey) return; // let a long prompt scroll
    e.preventDefault();
    zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
  }, { passive: false });
  canvas.addEventListener("contextmenu", (e) => { if (persp) e.preventDefault(); });

  canvas.addEventListener("dblclick", (e) => { if (e.target === canvas) openMenu(e.clientX, e.clientY); });

  // ---- Add-node menu (ordinary DOM, outside the canvas) ----
  const menu = $(".ne-menu"), menuInput = menu.querySelector("input"), menuList = menu.querySelector("ul");
  let menuAt = null, menuPick = 0;
  function menuItems() {
    const q = menuInput.value.trim().toLowerCase();
    return Object.entries(KINDS).filter(([kind, K]) => {
      if (q && !K.title.toLowerCase().includes(q)) return false;
      if (!menuAt.wire) return true;
      const want = menuAt.wire.dir === "out" ? K.inputs : K.outputs;
      return want?.some(([, t]) => t === menuAt.wire.type);
    });
  }
  function renderMenu() {
    const items = menuItems();
    menuPick = Math.min(menuPick, Math.max(0, items.length - 1));
    menuList.replaceChildren(...items.map(([kind, K], k) => {
      const li = document.createElement("li");
      li.innerHTML = "<span></span><small></small>";
      li.firstChild.textContent = K.title;
      li.lastChild.textContent = (K.outputs ?? []).map(([, t]) => t.toLowerCase()).join(", ") || (K.output ? "output" : "");
      li.classList.toggle("on", k === menuPick);
      li.addEventListener("pointerdown", (e) => { e.preventDefault(); addFromMenu(kind); });
      return li;
    }));
  }
  function openMenu(x, y, wire = null) {
    menuAt = { x, y, wire };
    menu.hidden = false;
    menu.style.left = `${Math.min(x, innerWidth - 250)}px`;
    menu.style.top = `${Math.min(y, innerHeight - 320)}px`;
    menuInput.value = "";
    menuPick = 0;
    renderMenu();
    menuInput.focus();
  }
  function closeMenu() { menu.hidden = true; menuAt = null; }
  function addFromMenu(kind) {
    const at = menuAt;
    closeMenu();
    const [wx, wy] = persp ? [cam.tx, cam.ty] : toWorld(at.x, at.y);
    const n = makeNode({ kind, x: wx - (at.wire?.dir === "in" ? KINDS[kind].width : 0), y: wy - 16 });
    measure(n);
    if (at.wire) {
      const w = at.wire, want = w.dir === "out" ? "in" : "out";
      const k = n.ports[want].findIndex((p) => p.type === w.type);
      if (k >= 0) w.dir === "out" ? connect([w.id, w.slot], [n.id, k]) : connect([n.id, k], [w.id, w.slot]);
    }
    select(n);
    save();
  }
  menuInput.addEventListener("input", () => { menuPick = 0; renderMenu(); });
  menuInput.addEventListener("keydown", (e) => {
    const items = menuItems();
    if (e.key === "ArrowDown") { menuPick = Math.min(items.length - 1, menuPick + 1); renderMenu(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { menuPick = Math.max(0, menuPick - 1); renderMenu(); e.preventDefault(); }
    else if (e.key === "Enter" && items[menuPick]) addFromMenu(items[menuPick][0]);
    else if (e.key === "Escape") closeMenu();
  });
  menuInput.addEventListener("blur", () => setTimeout(() => { if (!menu.contains(document.activeElement)) closeMenu(); }, 0));

  // ---- Keys ----
  addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); return; }
    if (e.target.closest?.("input, textarea, select")) return;
    if ((e.key === "Delete" || e.key === "Backspace") && selected && !running) { removeNode(selected); e.preventDefault(); }
    else if (e.key === "Home") fit();
    else if (e.key === "3") d3 ? exit3D() : enter3D();
    else if (e.key === "Escape") select(null);
  });

  // ---- Running: real graph walking, pretend sampling ----
  let running = false, stopAsked = false;
  const cache = new Map(); // id → { key, out }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function setState(n, text, p = null) {
    n.el.querySelector(".state").textContent = text;
    if (p !== null) n.el.style.setProperty("--p", p);
  }
  function setMsg(n, text) { n.el.querySelector(".msg").textContent = text; n.el.classList.toggle("error", !!text); }

  async function run() {
    if (running) { stopAsked = true; return; }
    for (const n of nodes.values()) { setMsg(n, ""); setState(n, "", 0); n.el.classList.remove("running"); }
    const outs = [...nodes.values()].filter((n) => n.K.output);
    if (!outs.length) return say("Add a Preview or Save Image node to run.", true);
    // Everything the outputs depend on, inputs first.
    const need = [], seen = new Set();
    const visit = (n) => {
      if (seen.has(n.id)) return;
      seen.add(n.id);
      for (const l of links) if (l.to[0] === n.id) visit(nodes.get(l.from[0]));
      need.push(n);
    };
    outs.forEach(visit);
    const missing = [];
    for (const n of need)
      (n.K.inputs ?? []).forEach(([name], slot) => {
        if (!links.some((l) => l.to[0] === n.id && l.to[1] === slot)) missing.push([n, name]);
      });
    if (missing.length) {
      for (const [n, name] of missing) setMsg(n, `“${name}” isn't connected.`);
      return say(`${missing[0][0].K.title}: “${missing[0][1]}” isn't connected.`, true);
    }

    running = true; stopAsked = false;
    runBtn.textContent = "Stop";
    runBtn.classList.add("stop");
    const t0 = performance.now();
    (function tick() { if (running) { invalidate(); requestAnimationFrame(tick); } })();
    let did = 0;
    try {
      const keys = new Map();
      for (const n of need) {
        const ins = (n.K.inputs ?? []).map((_, slot) => {
          const l = links.find((l) => l.to[0] === n.id && l.to[1] === slot);
          return { from: l.from, value: cache.get(l.from[0]).out[l.from[1]] };
        });
        const key = JSON.stringify([n.kind, n.values, ins.map((i) => [keys.get(i.from[0]), i.from[1]])]);
        keys.set(n.id, key);
        if (cache.get(n.id)?.key === key) { setState(n, "cached", 1); continue; }
        if (stopAsked) throw new Error("stopped");
        n.el.classList.add("running");
        say(`Running ${n.K.title}…`);
        const s0 = performance.now();
        const out = await exec(n, ins.map((i) => i.value));
        n.el.classList.remove("running");
        setState(n, `${((performance.now() - s0) / 1000).toFixed(1)} s`, 1);
        cache.set(n.id, { key, out });
        did++;
      }
      say(did ? `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s.` : "Nothing changed since the last run.");
    } catch (err) {
      if (err.message !== "stopped") throw err;
      for (const n of nodes.values()) n.el.classList.remove("running");
      say("Stopped.");
    } finally {
      running = false;
      runBtn.textContent = "Run";
      runBtn.classList.remove("stop");
      invalidate();
    }
  }

  let saved = 0;
  async function exec(n, ins) {
    const v = n.values;
    const step = async (ms) => { await wait(ms); if (stopAsked) throw new Error("stopped"); };
    switch (n.kind) {
      case "loader":
        for (let k = 1; k <= 10; k++) { await step(n.K.ms / 10); setState(n, `loading ${k * 10}%`, k / 10); }
        return [{ model: v.model }, { model: v.model }, { model: v.model }];
      case "prompt":
        await step(n.K.ms);
        return [{ text: v.text, model: ins[0].model }];
      case "latent":
        await step(n.K.ms);
        return [{ w: v.width, h: v.height }];
      case "sampler": {
        const p = { model: ins[0].model, pos: ins[1].text, neg: ins[2].text, w: ins[3].w, h: ins[3].h, seed: v.seed, steps: v.steps, cfg: v.guidance, method: v.method };
        for (let k = 1; k <= v.steps; k++) {
          await step(40 + 900 / v.steps);
          setState(n, `step ${k} / ${v.steps}`, k / v.steps);
          if (k === v.steps || k % Math.max(1, Math.round(v.steps / 10)) === 0) showResult(n, p, 1, k / v.steps, 120);
        }
        return [{ p }];
      }
      case "decode":
        await step(n.K.ms);
        return [{ p: ins[0].p, scale: 1 }];
      case "upscale":
        await step(n.K.ms);
        return [{ p: ins[0].p, scale: ins[0].scale * parseFloat(v.factor) }];
      case "preview":
        await step(n.K.ms);
        showResult(n, ins[0].p, ins[0].scale, 1, 280);
        return [];
      case "save": {
        await step(n.K.ms);
        const name = `${(v["file name"] || "image").replace(/[^\w.-]+/g, "_")}_${String(++saved).padStart(5, "0")}.png`;
        showResult(n, ins[0].p, ins[0].scale, 1, 240, name);
        return [];
      }
    }
    return [];
  }

  // A picture in a node's result area, with its size; Save adds a real link.
  function showResult(n, p, scale, progress, maxW, file) {
    const res = n.el.querySelector(".result");
    const W = Math.round(p.w * scale), H = Math.round(p.h * scale);
    const img = res.querySelector("img") ?? document.createElement("img");
    img.alt = `Made-up landscape for “${p.pos}”`;
    img.src = paint(p, maxW, Math.round((maxW * p.h) / p.w), progress).toDataURL("image/jpeg", 0.85);
    const cap = document.createElement("div");
    cap.className = "cap";
    cap.innerHTML = "<span></span><span></span>";
    cap.firstChild.textContent = progress < 1 ? "sampling…" : `${W} × ${H}`;
    cap.lastChild.textContent = `seed ${p.seed}`;
    const kids = [img, cap];
    if (file) {
      const a = document.createElement("a");
      a.textContent = `Download ${file}`;
      a.download = file;
      a.href = paint(p, Math.min(W, 2048), Math.round((Math.min(W, 2048) * p.h) / p.w), 1).toDataURL("image/png");
      kids.push(a);
    }
    res.replaceChildren(...kids);
  }

  // ---- The pretend picture: a landscape from the prompt's words and the seed ----
  function paint(p, w, h, progress = 1) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    const words = (p.pos || "").toLowerCase();
    const has = (...k) => k.some((x) => words.includes(x));
    let seed = (p.seed >>> 0) ^ [...words].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

    let sky = ["#5fa8f0", "#d9efff"], land = ["#4f7d5a", "#2b4a37"], sun = "#fff6d0", stars = false;
    if (has("sunset", "dusk", "evening", "golden")) { sky = ["#3a2470", "#ff9a62"]; land = ["#6a3c5a", "#2a1a33"]; sun = "#ffd08a"; }
    if (has("night", "moon", "stars")) { sky = ["#070b1f", "#24346b"]; land = ["#1c2440", "#0b0f20"]; sun = "#e8ecff"; stars = true; }
    if (has("snow", "winter", "ice")) { land = ["#e7eef8", "#9fb2cc"]; }
    if (has("desert", "dune", "sand")) { land = ["#e0b072", "#a8703c"]; }
    if (has("forest", "green", "spring")) { land = ["#3f8a4a", "#1d4a2a"]; }
    const water = has("lake", "sea", "ocean", "river", "water");

    const sk = g.createLinearGradient(0, 0, 0, h);
    sk.addColorStop(0, sky[0]); sk.addColorStop(1, sky[1]);
    g.fillStyle = sk; g.fillRect(0, 0, w, h);
    if (stars) for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.7})`; g.fillRect(rnd() * w, rnd() * h * 0.6, 1.2, 1.2); }
    const sx = w * (0.2 + rnd() * 0.6), sy = h * (0.18 + rnd() * 0.2), sr = h * 0.08;
    const glow = g.createRadialGradient(sx, sy, 0, sx, sy, sr * 5);
    glow.addColorStop(0, sun + "aa"); glow.addColorStop(1, sun + "00");
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    g.fillStyle = sun; g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.fill();

    // Ridges, far to near, each a little darker and lower.
    const layers = 4, horizon = water ? 0.66 : 0.8;
    const mix = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return `rgb(${ch(16)},${ch(8)},${ch(0)})`; };
    for (let L = 0; L < layers; L++) {
      const t = L / (layers - 1);
      const base = h * (0.42 + t * (horizon - 0.42));
      const amp = h * (0.16 - t * 0.08), f1 = 1 + rnd() * 3, f2 = 4 + rnd() * 6, ph1 = rnd() * 6, ph2 = rnd() * 6;
      g.fillStyle = mix(mix(land[0], sky[1], 0.65 * (1 - t)), land[1], t);
      g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 2) {
        const u = x / w;
        g.lineTo(x, base - amp * (0.6 * Math.sin(u * f1 * Math.PI + ph1) + 0.4 * Math.sin(u * f2 * Math.PI + ph2) * 0.5 + 0.5));
      }
      g.lineTo(w, h); g.closePath(); g.fill();
    }
    if (water) {
      const y0 = h * horizon;
      const wg = g.createLinearGradient(0, y0, 0, h);
      wg.addColorStop(0, sky[1]); wg.addColorStop(1, sky[0]);
      g.fillStyle = wg; g.fillRect(0, y0, w, h - y0);
      g.globalAlpha = 0.5; g.fillStyle = sun;
      for (let k = 0; k < 18; k++) { const yy = y0 + (k / 18) * (h - y0); const ww = (1 - k / 22) * sr * 2.4 * (0.6 + rnd() * 0.6); g.fillRect(sx - ww / 2, yy, ww, 1.4); }
      g.globalAlpha = 1;
    }

    // Style from the model, strength from the guidance.
    const look = p.model === "inkwash-3" ? "grayscale(1) sepia(0.25) contrast(1.15)" : p.model === "pastel-mix-v2" ? "saturate(0.7) brightness(1.12)" : "none";
    const sat = Math.max(0.4, Math.min(1.6, 0.55 + p.cfg / 10));
    const out = document.createElement("canvas");
    out.width = w; out.height = h;
    const o = out.getContext("2d");
    const blur = (1 - progress) * 10 + (p.method === "ddim" ? 0.6 : 0);
    o.filter = `${look === "none" ? "" : look} saturate(${sat}) blur(${blur.toFixed(2)}px)`.trim();
    o.drawImage(c, 0, 0);
    o.filter = "none";
    // Leftover noise: lots while sampling, a little with few steps, less with a "noise" negative.
    const grain = (1 - progress) ** 1.4 * 0.9 + Math.max(0, (12 - p.steps) / 12) * 0.25 * (/(noise|grain)/.test(p.neg) ? 0.4 : 1);
    if (grain > 0.01) {
      const d = o.getImageData(0, 0, w, h), a = d.data;
      for (let k = 0; k < a.length; k += 4) {
        const nz = (rnd() - 0.5) * 255 * grain;
        a[k] += nz; a[k + 1] += nz * (p.method.includes("ancestral") ? 0.6 : 1); a[k + 2] += nz;
      }
      o.putImageData(d, 0, 0);
    }
    return out;
  }

  // ---- Buttons ----
  runBtn.addEventListener("click", run);
  $(".add").addEventListener("click", () => openMenu(innerWidth / 2 - 120, innerHeight / 2 - 120));
  $(".fit").addEventListener("click", fit);
  const d3Btn = $(".d3");
  d3Btn.addEventListener("click", () => (d3 ? exit3D() : enter3D()));
  $(".in").addEventListener("click", () => zoomAt(1.2, innerWidth / 2, innerHeight / 2));
  $(".out").addEventListener("click", () => zoomAt(1 / 1.2, innerWidth / 2, innerHeight / 2));
  $(".ne-zoom").addEventListener("click", () => zoomAt(1 / view.s, innerWidth / 2, innerHeight / 2));
  $(".reset").addEventListener("click", () => {
    if (running || persp) return;
    load(DEFAULT);
    save();
    say("Back to the example workflow.");
    requestAnimationFrame(fit);
  });

  // ---- Start ----
  addEventListener("resize", resize);
  let data = DEFAULT;
  try { const s = JSON.parse(localStorage.getItem(STORE)); if (s?.nodes?.length) data = s; } catch {}
  load(data);
  resize();
  requestAnimationFrame(fit);
  say("Press Run to make a picture.");
}
