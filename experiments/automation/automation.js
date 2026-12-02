// An automation workflow editor on a 2D canvas, in the style of tools that
// pass items of data from node to node. Every node is real HTML drawn with
// html-in-canvas (ctx.drawElementImage): its settings are the browser's own
// inputs and menus, and after a run its output is a real table you can select
// and copy from, whose column names drag straight into another node's
// expression field.
//
// Everything is made up and nothing leaves the page: the "form submissions"
// are fictional, and sending a message or an email only pretends.
//
// The board (view, wires, 3D layers, menus) started as a copy of
// ../node-editor/node-editor.js.

export const supported =
  typeof CanvasRenderingContext2D !== "undefined" &&
  "drawElementImage" in CanvasRenderingContext2D.prototype &&
  "requestPaint" in HTMLCanvasElement.prototype;

// One kind of wire: a list of items. Any output can feed any input.
const TYPES = { MAIN: "#a3a8b3" };
const IN = [["", "MAIN"]], OUT = [["", "MAIN"]];
const OPS = ["equals", "not equals", "contains", "does not contain", "is empty", "is not empty"];

const ICONS = {
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  filter: '<path d="M4 5h16l-6 7v6l-4 2v-8z"/>',
  if: '<path d="M4 12h6l4-6h6M10 12l4 6h6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  sheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/>',
};

// params: [name, kind, default, options]. Kinds: text, select, range, expr
// (one line with {{ }} and a live preview), exprarea (the same, taller),
// textarea.
const KINDS = {
  form: {
    title: "Form submitted", sub: "Trigger", icon: "form", hue: "#e8622c", width: 250, trigger: true,
    outputs: OUT,
    params: [["form", "text", "Contact us"], ["submissions", "range", 8, { min: 1, max: 8, step: 1 }]],
  },
  filter: {
    title: "Filter", sub: "Keep matching items", icon: "filter", hue: "#5b6ee1", width: 260,
    inputs: IN, outputs: [["kept", "MAIN"]],
    params: [["value", "expr", "{{ $json.message }}"], ["operator", "select", "does not contain", { options: OPS }], ["compare to", "text", "free money"]],
  },
  if: {
    title: "IF", sub: "Split true / false", icon: "if", hue: "#3d9a62", width: 260,
    inputs: IN, outputs: [["true", "MAIN"], ["false", "MAIN"]],
    params: [["value", "expr", "{{ $json.plan }}"], ["operator", "select", "equals", { options: OPS }], ["compare to", "text", "Business"]],
  },
  set: {
    title: "Edit fields", sub: "Add a field to each item", icon: "edit", hue: "#7b61c9", width: 270,
    inputs: IN, outputs: OUT,
    params: [["field", "text", "summary"], ["value", "exprarea", "{{ $json.name }} ({{ $json.plan }}): {{ $json.message }}"]],
  },
  message: {
    title: "Send message", sub: "Post to a chat channel", icon: "chat", hue: "#2a8fb3", width: 270,
    inputs: IN, outputs: OUT,
    params: [["channel", "text", "#sales"], ["text", "exprarea", "New lead: {{ $json.summary }}"]],
  },
  sheet: {
    title: "Append to sheet", sub: "Add a row per item", icon: "sheet", hue: "#2f9e5b", width: 260,
    inputs: IN, outputs: OUT,
    params: [["sheet", "text", "Leads"], ["columns", "text", "name, email, plan"]],
  },
  email: {
    title: "Send email", sub: "One per item", icon: "mail", hue: "#cf4a3f", width: 270,
    inputs: IN, outputs: OUT,
    params: [["to", "expr", "{{ $json.email }}"], ["subject", "expr", "Thanks for writing, {{ $json.name }}"]],
  },
  note: {
    title: "Note", icon: "note", hue: "#c9a227", width: 260, note: true,
    params: [["text", "textarea", ""]],
  },
};

const NOTE =
  "Every box here is HTML drawn into a canvas. Press Run, then open a node's Output: it's a real " +
  "table, so you can select and copy from it.\n\nDrag a column name from a table into an " +
  "expression field (the ones with a preview) in another node.";

// Made-up contact form submissions. The addresses use example.com/.net/.org,
// which are reserved for examples.
const SUBMISSIONS = [
  { name: "Ada Moreno", email: "ada@example.com", plan: "Business", message: "We'd like a demo for a team of 40." },
  { name: "Bo Lindqvist", email: "bo@example.net", plan: "Free", message: "Is there a student discount?" },
  { name: "Chen Wei", email: "chen@example.org", plan: "Business", message: "We need SSO and audit logs before we sign." },
  { name: "Dana Okafor", email: "dana@example.com", plan: "Pro", message: "Can I switch plans in the middle of a month?" },
  { name: "Win Big Now", email: "promo@example.net", plan: "Free", message: "FREE MONEY!!! Click here now" },
  { name: "Eli Novak", email: "eli@example.org", plan: "Pro", message: "The export button does nothing in Safari." },
  { name: "Fatima Rahal", email: "fatima@example.com", plan: "Business", message: "Can you invoice us in euros?" },
  { name: "Best Deals", email: "deals@example.net", plan: "Free", message: "free money and cheap watches" },
];

const DEFAULT = {
  nodes: [
    { id: 1, kind: "form", x: 40, y: 170 },
    { id: 2, kind: "filter", x: 350, y: 170 },
    { id: 3, kind: "if", x: 670, y: 170 },
    { id: 4, kind: "set", x: 1140, y: 30 },
    { id: 5, kind: "message", x: 1470, y: 30 },
    { id: 6, kind: "sheet", x: 1140, y: 360 },
    { id: 7, kind: "email", x: 350, y: 520 },
    { id: 8, kind: "note", x: 40, y: 420, values: { text: NOTE } },
  ],
  links: [[1, 0, 2, 0], [2, 0, 3, 0], [3, 0, 4, 0], [4, 0, 5, 0], [3, 1, 6, 0], [2, 0, 7, 0]],
};
const STORE = "automation-workflow-v1";

const STYLE = `
.ne { position: fixed; inset: 0; background: #f2f2f4; color: #2b2d33; font: 13px/1.4 system-ui, sans-serif; overflow: hidden; }
.ne > canvas { display: block; width: 100vw; height: 100vh; touch-action: none; cursor: default; }
.ne > canvas.panning { cursor: grabbing; }
/* Touch: the page handles drags and pinches itself; tables and text boxes still scroll with one finger. */
.ne > canvas * { touch-action: none; }
.ne > canvas :is(.scroll, textarea) { touch-action: pan-x pan-y; }
.ne-bar { position: fixed; left: 14px; top: 12px; z-index: 1; display: flex; gap: 8px; align-items: center; }
.ne-bar button { all: unset; cursor: pointer; padding: 6px 12px; border-radius: 8px; font-size: 12.5px; background: #fff; color: #2b2d33; border: 1px solid #d4d5da; }
.ne-bar button:hover { border-color: #e8622c; }
.ne-bar button:focus-visible { outline: 2px solid #e8622c; outline-offset: 2px; }
.ne-bar .run { background: #e8622c; border-color: #e8622c; color: #fff; font-weight: 600; padding: 6px 16px; }
.ne-bar .run:hover { background: #f0733f; }
.ne-bar .d3[aria-pressed="true"] { border-color: #e8622c; color: #c44c1b; }
.ne-zoom { min-width: 42px; text-align: center; }
.ne-status { font-size: 12.5px; color: #6c707a; margin-left: 4px; }
.ne-status.bad { color: #c23a2f; }
.ne-hud { position: fixed; left: 12px; bottom: 10px; padding: 5px 10px; border-radius: 8px; background: #f2f2f4e6; font-size: 11.5px; color: #747883; pointer-events: none; }
.ne-hud b { color: #3a3d45; font-weight: 600; }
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

.ne-menu { position: fixed; z-index: 2; width: 250px; padding: 6px; border-radius: 10px; background: #fff; border: 1px solid #d4d5da; box-shadow: 0 10px 30px #0002; }
.ne-menu[hidden] { display: none; }
.ne-menu input { all: unset; box-sizing: border-box; width: 100%; padding: 6px 9px; border-radius: 7px; background: #f5f5f7; border: 1px solid #d4d5da; font-size: 13px; }
.ne-menu ul { list-style: none; margin: 6px 0 0; padding: 0; max-height: 280px; overflow: auto; }
.ne-menu li { padding: 5px 9px; border-radius: 6px; cursor: pointer; display: flex; justify-content: space-between; gap: 8px; }
.ne-menu li small { color: #8b8f98; }
.ne-menu li.on, .ne-menu li:hover { background: #e8622c; color: #fff; }
.ne-menu li.on small, .ne-menu li:hover small { color: #ffe3d6; }

.ne-node {
  position: relative; box-sizing: border-box; background: #fff; color: #2b2d33;
  border: 1.5px solid #d4d5da; border-radius: 12px; overflow: hidden; font: 12.5px/1.4 system-ui, sans-serif;
}
.ne-node.selected { border-color: #e8622c; }
.ne-node.running { border-color: #3d9a62; }
.ne-node.error { border-color: #d0453c; }
.ne-node.idle { opacity: 0.55; }
.ne-node header { display: flex; align-items: center; gap: 10px; padding: 10px 12px 6px; cursor: move; user-select: none; }
.ne-node .icon { width: 30px; height: 30px; flex: none; border-radius: 8px; background: var(--hue); display: grid; place-items: center; }
.ne-node .icon svg { width: 18px; height: 18px; fill: none; stroke: #fff; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.ne-node .t { min-width: 0; display: flex; flex-direction: column; }
.ne-node .t b { font-size: 13px; }
.ne-node .t small { color: #8b8f98; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ne-node .state { margin-left: auto; align-self: flex-start; font-size: 11px; color: #8b8f98; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ne-node .state.ok { color: #2f8a55; font-weight: 600; }
.ne-node .state.bad { color: #c23a2f; font-weight: 600; }
.ne-node .ports { display: flex; justify-content: space-between; gap: 10px; padding: 2px 0 6px; user-select: none; }
.ne-node .ports > div { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.ne-node .port { display: flex; align-items: center; gap: 6px; padding: 1px 7px; color: #6c707a; font-size: 11.5px; cursor: crosshair; white-space: nowrap; min-height: 14px; }
.ne-node .port.out { justify-content: flex-end; }
.ne-node .port:hover { color: #2b2d33; }
.ne-node .dot { width: 11px; height: 11px; flex: none; border-radius: 50%; box-sizing: border-box; border: 2px solid #9aa0ab; background: #fff; }
.ne-node .port.linked .dot { background: #9aa0ab; }
.ne-node .port[data-label="true"] .dot { border-color: #3d9a62; }
.ne-node .port[data-label="true"].linked .dot { background: #3d9a62; }
.ne-node .port[data-label="false"] .dot { border-color: #c9772f; }
.ne-node .port[data-label="false"].linked .dot { background: #c9772f; }
.ne[data-drag] .ne-node .port.match .dot { box-shadow: 0 0 0 3px #e8622c55; }
.ne[data-drag] .ne-node .port:not(.match) { opacity: 0.35; }

.ne-node details { border-top: 1px solid #ececef; }
.ne-node summary { padding: 6px 12px; cursor: pointer; color: #5a5e68; font-size: 11.5px; font-weight: 600; user-select: none; list-style: none; display: flex; gap: 6px; align-items: center; }
.ne-node summary::-webkit-details-marker { display: none; }
.ne-node summary::before { content: "▸"; color: #9aa0ab; }
.ne-node details[open] > summary::before { content: "▾"; }
.ne-node summary .count { margin-left: auto; font-weight: 400; color: #8b8f98; }
.ne-node .params { display: flex; flex-direction: column; gap: 7px; padding: 2px 12px 12px; }
.ne-node label { display: flex; flex-direction: column; gap: 3px; color: #6c707a; font-size: 11.5px; }
.ne-node :is(input[type=text], select, textarea) {
  box-sizing: border-box; width: 100%; min-width: 0; padding: 5px 8px; border-radius: 7px; font: inherit; font-size: 12.5px;
  background: #f7f7f9; color: #2b2d33; border: 1px solid #d9dade;
}
.ne-node textarea { resize: none; height: 58px; line-height: 1.4; }
.ne-node [data-expr] { font: 12px/1.4 ui-monospace, Menlo, monospace; background: #f8f5ff; border-color: #d6c9f3; color: #3f2f7a; }
.ne[data-field] .ne-node [data-expr] { outline: 2px dashed #7b61c9; outline-offset: 1px; }
.ne-node .preview { font-size: 11px; color: #6c707a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ne-node .preview b { color: #2f8a55; font-weight: 600; }
.ne-node .preview.bad b { color: #c23a2f; }
.ne-node :is(input, select, textarea, button, a, summary):focus-visible { outline: 2px solid #e8622c; outline-offset: 0; }
.ne-node .row { display: flex; gap: 8px; align-items: center; }
.ne-node input[type=range] { flex: 1; min-width: 0; accent-color: #e8622c; }
.ne-node output { min-width: 18px; text-align: right; color: #2b2d33; font-variant-numeric: tabular-nums; }
.ne-node .msg { padding: 0 12px 8px; color: #c23a2f; font-size: 11.5px; }
.ne-node .msg:empty { display: none; }

.ne-node:has(.output[open]) { width: 400px !important; }
.ne-node .outs { padding: 0 12px 12px; display: flex; flex-direction: column; gap: 8px; }
.ne-node .outs h4 { margin: 0; font-size: 11px; color: #6c707a; font-weight: 600; }
.ne-node .scroll { max-height: 210px; overflow: auto; border: 1px solid #ececef; border-radius: 8px; }
.ne-node table { border-collapse: collapse; font-size: 11.5px; min-width: 100%; }
.ne-node th { position: sticky; top: 0; background: #f7f7f9; text-align: left; padding: 5px 6px; border-bottom: 1px solid #ececef; white-space: nowrap; }
.ne-node th span { display: inline-block; padding: 1px 7px; border-radius: 10px; background: #efeafc; color: #5b45ad; font-weight: 600; cursor: grab; user-select: none; }
.ne-node th span:hover { background: #e0d6fa; }
.ne-node td { padding: 4px 6px; border-bottom: 1px solid #f2f2f4; max-width: 170px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: top; }
.ne-node tr:last-child td { border-bottom: 0; }
.ne-node .none { color: #8b8f98; font-size: 11.5px; }

.ne-node.note { background: #fff8d6; border-color: #eedc8f; }
.ne-node.note textarea { height: 178px; background: transparent; border-color: transparent; color: #5a4a12; }
`;

export function mountEditor() {
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);
  const root = document.createElement("div");
  root.className = "ne";
  root.innerHTML = `
    <div class="ne-bar">
      <button type="button" class="run" title="Run the workflow (Ctrl+Enter)">Run workflow</button>
      <button type="button" class="add" title="Add a node (or double-click empty space)">Add node</button>
      <button type="button" class="fit" title="Fit every node on screen (Home)">Fit</button>
      <button type="button" class="d3" aria-pressed="false" title="Tilt into 3D: each step of the workflow on its own layer (3)">3D</button>
      <button type="button" class="out" title="Zoom out">−</button>
      <button type="button" class="ne-zoom" title="Zoom to 100%">100%</button>
      <button type="button" class="in" title="Zoom in">+</button>
      <button type="button" class="reset" title="Put back the example workflow">Reset</button>
      <span class="ne-status" aria-live="polite"></span>
    </div>
    <div class="ne-menu" hidden><input type="search" placeholder="Add a node…" aria-label="Find a node to add"><ul role="listbox"></ul></div>
    <div class="ne-hud"><b>Drag</b> empty space to pan · <b>scroll</b> to zoom · drag a node by its <b>title</b> ·
      drag from a <b>dot</b> to another to connect · drag a plugged <b>input</b> away to unplug ·
      after a run, open <b>Output</b> and drag a <b>column name</b> into an expression field ·
      <b>double-click</b> empty space to add a node · <b>Delete</b> removes the selected node · <b>Ctrl+Enter</b> runs ·
      in <b>3D</b>, drag to turn, <b>Shift</b>- or right-drag to pan, <b>Fit</b> for the starting angle</div>`;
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
    const n = { id: id ?? nextId, kind, K, x, y, values: {}, w: K.width, h: 100, ports: { in: [], out: [] }, exprs: [] };
    nextId = Math.max(nextId, n.id + 1);
    const el = (n.el = document.createElement("section"));
    el.className = `ne-node ${kind}`;
    el.setAttribute("drawable", "");
    el.style.width = `${K.width}px`;
    el.style.setProperty("--hue", K.hue);
    el.dataset.id = n.id;
    el.innerHTML = `<header><span class="icon"><svg viewBox="0 0 24 24">${ICONS[K.icon]}</svg></span>
      <span class="t"><b></b><small></small></span><span class="state"></span></header>`;
    el.querySelector(".t b").textContent = K.title;
    el.querySelector(".t small").textContent = K.sub ?? "";

    if (K.inputs || K.outputs) {
      const ports = document.createElement("div");
      ports.className = "ports";
      for (const dir of ["in", "out"]) {
        const col = document.createElement("div");
        (dir === "in" ? K.inputs : K.outputs)?.forEach(([name, type], slot) => {
          const p = document.createElement("div");
          p.className = `port ${dir}`;
          Object.assign(p.dataset, { slot, type, label: name });
          p.title = dir === "in" ? "Input: drag here from another node's output" : `Output${name ? ` “${name}”` : ""}: drag to another node`;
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

    // Settings: the browser's own inputs. A note shows its text straight away.
    const box = document.createElement("div");
    box.className = "params";
    for (const [name, type, def, opt = {}] of K.params) {
      const v = values[name] ?? def;
      n.values[name] = v;
      const label = document.createElement("label");
      if (!K.note) label.append(name);
      let field, control;
      if (type === "select") {
        control = field = document.createElement("select");
        for (const o of opt.options) field.append(new Option(o, o, false, o === v));
      } else if (type === "range") {
        control = document.createElement("div");
        control.className = "row";
        field = Object.assign(document.createElement("input"), { type: "range", min: opt.min, max: opt.max, step: opt.step, value: v });
        const out = document.createElement("output");
        out.textContent = v;
        field.addEventListener("input", () => { out.textContent = field.value; });
        control.append(field, out);
      } else if (type === "textarea" || type === "exprarea") {
        control = field = document.createElement("textarea");
        field.value = v;
        field.spellcheck = false;
      } else {
        control = field = Object.assign(document.createElement("input"), { type: "text", value: v, spellcheck: false });
      }
      label.append(control);
      if (type === "expr" || type === "exprarea") {
        field.dataset.expr = name;
        const pv = document.createElement("div");
        pv.className = "preview";
        label.append(pv);
        n.exprs.push({ name, field, pv });
      }
      field.addEventListener("input", () => {
        n.values[name] = type === "range" ? Number(field.value) : field.value;
        refreshPreviews(n);
        save();
      });
      field.addEventListener("change", () => field.dispatchEvent(new Event("input")));
      box.append(label);
    }
    if (K.note) el.append(box);
    else {
      const set = document.createElement("details");
      set.className = "settings";
      set.innerHTML = "<summary>Settings</summary>";
      set.append(box);
      el.append(set);
    }
    const msg = document.createElement("div");
    msg.className = "msg";
    el.append(msg);
    if (!K.note) {
      const out = document.createElement("details");
      out.className = "output";
      out.hidden = true;
      out.innerHTML = '<summary>Output <span class="count"></span></summary><div class="outs"></div>';
      el.append(out);
    }
    canvas.append(el);
    resizer.observe(el);
    nodes.set(n.id, n);
    order.push(n);
    refreshPreviews(n);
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
  // In 3D, whatever comes after an IF's "true" output rises and whatever
  // comes after "false" sinks, so the two branches sit apart. Offsets add up
  // through nested IFs; 2D (cam.zk = 0) is untouched.
  const BRANCH = 230;
  const branchOf = new Map(); // id → { dy, name }
  function branches() {
    branchOf.clear();
    const br = (id, seen = new Set()) => {
      if (branchOf.has(id)) return branchOf.get(id);
      if (seen.has(id)) return { dy: 0, name: "" };
      seen.add(id);
      const ins = links.filter((l) => l.to[0] === id).map((l) => {
        const up = br(l.from[0], seen), label = nodes.get(l.from[0]).ports.out[l.from[1]]?.name;
        const d = label === "true" ? -BRANCH : label === "false" ? BRANCH : 0;
        return { dy: up.dy + d, name: d ? (up.name ? `${up.name} › ${label}` : label) : up.name };
      });
      // Fed from more than one branch: sit between them.
      const b = !ins.length ? { dy: 0, name: "" } : ins.every((x) => x.name === ins[0].name) ? ins[0] : { dy: ins.reduce((a, x) => a + x.dy, 0) / ins.length, name: "" };
      branchOf.set(id, b);
      return b;
    };
    for (const id of nodes.keys()) br(id);
  }
  const yOf = (n) => n.y + (branchOf.get(n.id)?.dy ?? 0) * cam.zk;
  function stages() {
    branches();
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
    return best ? [best.x + best.w / 2, yOf(best) + best.h / 2, zOf(best)] : [cam.tx, cam.ty, cam.tz];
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
    const p = project(n.x + n.w / 2, yOf(n) + n.h / 2, zOf(n));
    return { x: p.x - (n.w * p.f) / 2, y: p.y - (n.h * p.f) / 2, s: p.f, depth: p.depth, vis: p.depth > 60 };
  }
  function bounds() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, k = 0;
    for (const n of nodes.values()) { const y = n.y + (branchOf.get(n.id)?.dy ?? 0); x0 = Math.min(x0, n.x); y0 = Math.min(y0, y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, y + n.h); k = Math.max(k, stageOf.get(n.id) ?? 0); }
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
      const vx = n.x + n.w / 2 - cam.tx, vy = yOf(n) + n.h / 2 - cam.ty, vz = zOf(n) - cam.tz;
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
    ctx.fillStyle = "#f2f2f4";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Grid: fine lines, every fifth a little brighter.
    const step = 24 * s;
    if (!persp && step >= 8) {
      ctx.lineWidth = 1;
      for (const major of [false, true]) {
        const st = major ? step * 5 : step;
        ctx.strokeStyle = major ? "#dcdde2" : "#e8e8ec";
        ctx.beginPath();
        for (let x = ((view.x % st) + st) % st; x < innerWidth; x += st) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, innerHeight); }
        for (let y = ((view.y % st) + st) % st; y < innerHeight; y += st) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(innerWidth, Math.round(y) + 0.5); }
        ctx.stroke();
      }
    }

    // In 3D, a faint plate behind each step of the workflow, with its number.
    if (persp && cam.zk > 0.05) {
      const groups = new Map();
      for (const n of nodes.values()) {
        const k = stageOf.get(n.id) ?? 0, name = branchOf.get(n.id)?.name ?? "";
        if (k < 0) continue;
        const key = `${k}|${name}`;
        if (!groups.has(key)) groups.set(key, { k, name, ns: [] });
        groups.get(key).ns.push(n);
      }
      const plates = [...groups.values()].map(({ k, name, ns }) => {
        const pad = 24, z = k * LAYER * cam.zk;
        const x0 = Math.min(...ns.map((n) => n.x)) - pad, x1 = Math.max(...ns.map((n) => n.x + n.w)) + pad;
        const y0 = Math.min(...ns.map(yOf)) - pad - 30, y1 = Math.max(...ns.map((n) => yOf(n) + n.h)) + pad;
        const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => project(x, y, z));
        return { k, name, pts, depth: project((x0 + x1) / 2, (y0 + y1) / 2, z).depth };
      }).sort((a, b) => b.depth - a.depth);
      for (const { k, name, pts } of plates) {
        if (pts.some((q) => q.depth < 60)) continue;
        ctx.globalAlpha = cam.zk;
        ctx.beginPath();
        pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.closePath();
        const tint = name.endsWith("false") ? "201,119,47" : name.endsWith("true") ? "61,154,98" : "0,0,0";
        ctx.fillStyle = `rgba(${tint},${name ? 0.07 : 0.04})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${tint},${name ? 0.3 : 0.14})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#7d818b";
        ctx.font = `${Math.max(9, 13 * pts[0].f)}px system-ui, sans-serif`;
        ctx.fillText(name ? `step ${k + 1} · ${name}` : `step ${k + 1}`, pts[0].x + 8 * pts[0].f, pts[0].y + 16 * pts[0].f);
      }
      ctx.globalAlpha = 1;
    }

    // Wires, under the nodes, coloured by what went through them on the last run.
    ctx.lineCap = "round";
    for (const l of links) {
      const a = nodes.get(l.from[0]), b = nodes.get(l.to[0]);
      if (dragWire && dragWire.unplugged === l) continue;
      const [x0, y0] = portAt(a, "out", l.from[1]), [x1, y1] = portAt(b, "in", l.to[1]);
      ctx.strokeStyle = wireColor(l);
      ctx.globalAlpha = selected && selected !== a && selected !== b ? 0.45 : 0.95;
      const ws = persp ? (rectFor(a).s + rectFor(b).s) / 2 : s;
      ctx.lineWidth = Math.max(1.5, 3 * ws);
      ctx.beginPath();
      wire(x0, y0, x1, y1);
      ctx.stroke();
      ctx.globalAlpha = 1;
      drawFlow(l, x0, y0, x1, y1, ws);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    drawColumns();
    drawItems();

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
        ctx.strokeStyle = "#2b2d33cc";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(q.x, q.y, 2, 0, Math.PI * 2);
        ctx.fillStyle = "#2b2d33";
        ctx.fill();
      }
    }

    // Item counts (on top of the columns in 3D), over the nodes so none hides behind one.
    for (const a of lids) pill(...a);
    lids = [];

    // A column name being dragged to an expression field.
    if (drag?.kind === "field") {
      ctx.font = "600 12px system-ui, sans-serif";
      const w = ctx.measureText(drag.text).width + 16;
      ctx.fillStyle = "#5b45ad";
      ctx.beginPath();
      ctx.roundRect(drag.mx + 10, drag.my + 8, w, 22, 11);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(drag.text, drag.mx + 18, drag.my + 23);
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
        ctx.strokeStyle = "#e8622c";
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
    const chip = t.closest("th[data-key]");
    if (chip) {
      e.preventDefault();
      drag = { kind: "field", id: e.pointerId, text: fieldRef(chip.dataset.key), x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, mx: e.clientX, my: e.clientY };
      root.dataset.field = "";
      canvas.setPointerCapture(e.pointerId);
      invalidate();
      return;
    }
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
    if (t.closest("input, textarea, select, button, a, output, summary, td, .outs, .preview, .msg")) return; // their own behaviour: typing, toggling, selecting text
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
    } else if (drag.kind === "field") {
      drag.mx = e.clientX;
      drag.my = e.clientY;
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
    if (d.kind === "field") { if (e.type === "pointerup") dropField(d, e); else delete root.dataset.field; }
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
    const box = e.target.closest?.("textarea, select, .scroll");
    if (box && (box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth) && !e.ctrlKey) return; // let a long text or a table scroll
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
      li.lastChild.textContent = K.sub ?? "";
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

  // ---- Expressions: {{ $json.field }} looked up in an item, nothing evaluated ----
  // Supports $json.a, $json["a b"], nested .b, and .toUpperCase() /
  // .toLowerCase() / .trim() / .length at the end. Anything else is an error.
  function lookup(src, item) {
    let s = src.trim(), v;
    if (!s.startsWith("$json")) throw new Error(`“${src.trim()}” isn't $json.something`);
    s = s.slice(5);
    v = item;
    while (s) {
      let m;
      if ((m = s.match(/^\.(toUpperCase|toLowerCase|trim)\(\)/))) v = String(v ?? "")[m[1]]();
      else if ((m = s.match(/^\.length\b/))) v = String(v ?? "").length;
      else if ((m = s.match(/^\.([A-Za-z_$][\w$]*)/)) || (m = s.match(/^\[\s*["']([^"']+)["']\s*\]/))) {
        if (v == null || typeof v !== "object" || !(m[1] in v)) throw new Error(`no field “${m[1]}”`);
        v = v[m[1]];
      } else throw new Error(`can't read “${s}”`);
      s = s.slice(m[0].length);
    }
    return v;
  }
  function evalExpr(str, item) {
    return String(str ?? "").replace(/\{\{([^}]*)\}\}/g, (_, e) => {
      const v = lookup(e, item);
      return v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    });
  }
  const fieldRef = (key) => (/^[A-Za-z_$][\w$]*$/.test(key) ? `{{ $json.${key} }}` : `{{ $json["${key}"] }}`);

  // Under every expression field: what it gives for the first item that came in
  // on the last run, updated as you type.
  function refreshPreviews(n) {
    const item = n.lastIn?.[0]?.[0];
    for (const { name, pv } of n.exprs) {
      pv.classList.remove("bad");
      pv.textContent = "";
      if (!item) { pv.textContent = "Run once to preview with real items"; continue; }
      try {
        pv.append("→ ", Object.assign(document.createElement("b"), { textContent: evalExpr(n.values[name], item) || "(empty)" }));
      } catch (err) {
        pv.classList.add("bad");
        pv.append("⚠ ", Object.assign(document.createElement("b"), { textContent: err.message }));
      }
    }
  }

  const test = (a, op, b) => {
    const x = String(a ?? "").trim().toLowerCase(), y = String(b ?? "").trim().toLowerCase();
    switch (op) {
      case "equals": return x === y;
      case "not equals": return x !== y;
      case "contains": return x.includes(y);
      case "does not contain": return !x.includes(y);
      case "is empty": return x === "";
      case "is not empty": return x !== "";
    }
    return false;
  };

  // ---- Running: items flow from the trigger down every wire ----
  let running = false;
  const cache = new Map(); // kept for the board code; every run starts fresh
  const outData = new Map(); // id → [items per output]
  let runningId = null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function setState(n, text, cls = "") {
    const s = n.el.querySelector(".state");
    s.textContent = text;
    s.className = `state ${cls}`;
  }
  function setMsg(n, text) { n.el.querySelector(".msg").textContent = text; n.el.classList.toggle("error", !!text); }

  function exec(n, ins) {
    const v = n.values, items = ins[0] ?? [];
    switch (n.kind) {
      case "form":
        return [SUBMISSIONS.slice(0, v.submissions).map((s, k) => ({ ...s, submitted_at: `2026-12-02 0${9 + Math.floor(k / 3)}:${String(7 + k * 6).padStart(2, "0")}` }))];
      case "filter":
        return [items.filter((i) => test(evalExpr(v.value, i), v.operator, v["compare to"]))];
      case "if": {
        const t = [], f = [];
        for (const i of items) (test(evalExpr(v.value, i), v.operator, v["compare to"]) ? t : f).push(i);
        return [t, f];
      }
      case "set":
        return [items.map((i) => ({ ...i, [v.field.trim() || "field"]: evalExpr(v.value, i) }))];
      case "message":
        return [items.map((i) => ({ channel: v.channel, text: evalExpr(v.text, i), status: "sent (pretend)" }))];
      case "sheet": {
        const cols = v.columns.split(",").map((c) => c.trim()).filter(Boolean);
        return [items.map((i, k) => ({ sheet: v.sheet, row: k + 2, ...Object.fromEntries(cols.map((c) => [c, i[c] ?? ""])) }))];
      }
      case "email":
        return [items.map((i) => ({ to: evalExpr(v.to, i), subject: evalExpr(v.subject, i), status: "queued (pretend)" }))];
    }
    return [];
  }

  async function run() {
    if (running) return;
    const triggers = [...nodes.values()].filter((n) => n.K.trigger);
    if (!triggers.length) return say("Add a Form submitted node to start the workflow.", true);
    running = true;
    runBtn.disabled = true;
    outData.clear();
    // Everything downstream of a trigger, each node after the ones feeding it.
    const down = new Set(), stack = triggers.map((n) => n.id);
    while (stack.length) { const id = stack.pop(); if (down.has(id)) continue; down.add(id); for (const l of links) if (l.from[0] === id) stack.push(l.to[0]); }
    const need = [], seen = new Set();
    const visit = (id) => {
      if (seen.has(id)) return;
      seen.add(id);
      for (const l of links) if (l.to[0] === id && down.has(l.from[0])) visit(l.from[0]);
      need.push(nodes.get(id));
    };
    [...down].forEach(visit);
    for (const n of nodes.values()) {
      setMsg(n, "");
      n.el.classList.toggle("idle", !down.has(n.id) && !n.K.note);
      setState(n, down.has(n.id) ? "waiting" : n.K.note ? "" : "not connected");
    }
    const t0 = performance.now();
    parts.length = 0;
    (function tick() { if (running || parts.length) { invalidate(); requestAnimationFrame(tick); } })();
    let total = 0, failed = null;
    for (const n of need) {
      const ins = (n.K.inputs ?? []).map((_, slot) => {
        const l = links.find((l) => l.to[0] === n.id && l.to[1] === slot);
        return l && outData.get(l.from[0])?.[l.from[1]] ? outData.get(l.from[0])[l.from[1]] : [];
      });
      if (!n.K.trigger && ins.every((a) => !a.length)) {
        outData.set(n.id, (n.K.outputs ?? []).map(() => []));
        setState(n, "no items");
        continue;
      }
      runningId = n.id;
      n.el.classList.add("running");
      say(`Running ${n.K.title}…`);
      await wait(n.K.trigger ? 350 : 260);
      n.el.classList.remove("running");
      runningId = null;
      let outs;
      try { outs = exec(n, ins); } catch (err) {
        setMsg(n, `Couldn't run: ${err.message}`);
        setState(n, "error", "bad");
        failed = n;
        break;
      }
      outData.set(n.id, outs);
      n.lastIn = ins;
      total++;
      setState(n, outs.length > 1 ? outs.map((o, k) => `${n.K.outputs[k][0]} ${o.length}`).join(" · ") : `✓ ${outs[0]?.length ?? 0} item${outs[0]?.length === 1 ? "" : "s"}`, "ok");
      showOutput(n, outs);
      refreshPreviews(n);
      if (emit(n, ins, outs)) await wait(FLY + 150);
    }
    running = false;
    runBtn.disabled = false;
    if (failed) say(`${failed.K.title} stopped the run: ${failed.el.querySelector(".msg").textContent}`, true);
    else say(`Ran ${total} node${total === 1 ? "" : "s"} in ${((performance.now() - t0) / 1000).toFixed(1)} s. Open a node's Output to see its items.`);
    invalidate();
  }

  // A node's output: one real table per output, column names drag into expressions.
  function showOutput(n, outs) {
    const det = n.el.querySelector(".output");
    det.hidden = false;
    det.querySelector(".count").textContent = outs.map((o) => o.length).join(" / ") + (outs.length === 1 && outs[0].length === 1 ? " item" : " items");
    const box = det.querySelector(".outs");
    box.replaceChildren(...outs.flatMap((items, k) => {
      const parts = [];
      if (outs.length > 1) parts.push(Object.assign(document.createElement("h4"), { textContent: `${n.K.outputs[k][0]} · ${items.length}` }));
      if (!items.length) { parts.push(Object.assign(document.createElement("div"), { className: "none", textContent: "No items" })); return parts; }
      const keys = [...new Set(items.flatMap((i) => Object.keys(i)))];
      const table = document.createElement("table"), head = table.createTHead().insertRow(), body = table.createTBody();
      for (const key of keys) {
        const th = document.createElement("th");
        th.dataset.key = key;
        th.innerHTML = "<span></span>";
        th.firstChild.textContent = key;
        th.title = `Drag into an expression field: ${fieldRef(key)}`;
        head.append(th);
      }
      for (const i of items.slice(0, 20)) {
        const tr = body.insertRow();
        for (const key of keys) { const td = tr.insertCell(); td.textContent = i[key] ?? ""; td.title = String(i[key] ?? ""); }
      }
      const wrap = document.createElement("div");
      wrap.className = "scroll";
      wrap.append(table);
      parts.push(wrap);
      return parts;
    }));
  }

  // Drop a dragged column name into the expression field under the pointer.
  function dropField(d, e) {
    delete root.dataset.field;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-expr]");
    if (!el) return say("Drop a column name on an expression field (the purple ones with a preview).", true);
    const s = document.activeElement === el ? el.selectionStart : el.value.length, t = document.activeElement === el ? el.selectionEnd : el.value.length;
    const gap = s > 0 && !/\s$/.test(el.value.slice(0, s)) ? " " : "";
    el.setRangeText(gap + d.text, s, t, "end");
    el.focus();
    el.dispatchEvent(new Event("input", { bubbles: true }));
    say(`Added ${d.text}.`);
  }

  // ---- On the wires: item counts after a run, items moving during one ----
  const bez = (x0, y0, x1, y1, t) => {
    const d = Math.max(40 * view.s, Math.abs(x1 - x0) * 0.5), u = 1 - t;
    const ax = x0 + d, bx = x1 - d;
    return [u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x1, u * u * u * y0 + 3 * u * u * t * y0 + 3 * u * t * t * y1 + t * t * t * y1];
  };
  const countOn = (l) => outData.get(l.from[0])?.[l.from[1]]?.length;
  function wireColor(l) {
    const c = countOn(l);
    if (c === undefined) return TYPES.MAIN;
    const label = nodes.get(l.from[0]).ports.out[l.from[1]].name;
    return !c ? "#c8cbd2" : label === "false" ? "#c9772f" : "#3d9a62";
  }
  // Items leaving a node right after it runs: one marker per item (up to 8
  // a wire), small cubes in 3D. Items a node let go of (a Filter's rejects)
  // fall away below it and fade.
  const FLY = 750, parts = [];
  const flying = (l) => parts.some((p) => p.l === l);
  function emit(n, ins, outs) {
    const now = performance.now();
    let any = false;
    outs.forEach((items, slot) => {
      for (const l of links) {
        if (l.from[0] !== n.id || l.from[1] !== slot || !items.length) continue;
        const k = Math.min(items.length, 8);
        for (let j = 0; j < k; j++) parts.push({ l, t0: now + (j * FLY * 0.45) / k, ms: FLY * 0.55 });
        any = true;
      }
    });
    const lost = (ins[0]?.length ?? 0) - outs.reduce((a, o) => a + o.length, 0);
    if (n.kind === "filter" && lost > 0) {
      for (let j = 0; j < Math.min(lost, 8); j++) parts.push({ n, t0: now + j * 120, ms: 1100, dx: (j - (lost - 1) / 2) * 26 });
      any = true;
    }
    return any;
  }
  // A world point (board x, y and layer depth z) on screen.
  const worldAt = (x, y, z) => (persp ? project(x, y, z) : { x: view.x + x * view.s, y: view.y + y * view.s, f: view.s, depth: 1 });
  function cube(x, y, r, color, alpha) {
    ctx.globalAlpha = alpha;
    if (!persp) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    const o = r * 0.55;
    ctx.fillStyle = color;
    ctx.fillRect(x - r, y - r + o, 2 * r - o, 2 * r - o); // front
    ctx.beginPath(); // top, lighter
    ctx.moveTo(x - r, y - r + o); ctx.lineTo(x - r + o, y - r); ctx.lineTo(x + r, y - r); ctx.lineTo(x + r - o, y - r + o); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = "#ffffff70";
    ctx.fill();
    ctx.beginPath(); // side, darker
    ctx.moveTo(x + r - o, y - r + o); ctx.lineTo(x + r, y - r); ctx.lineTo(x + r, y + r - o); ctx.lineTo(x + r - o, y + r); ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = "#00000038";
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  function drawItems() {
    const now = performance.now();
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], t = (now - p.t0) / p.ms;
      if (t >= 1) { parts.splice(i, 1); continue; }
      if (t < 0) continue;
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      if (p.l) {
        const a = nodes.get(p.l.from[0]), b = nodes.get(p.l.to[0]);
        if (!a || !b) { parts.splice(i, 1); continue; }
        const [x0, y0] = portAt(a, "out", p.l.from[1]), [x1, y1] = portAt(b, "in", p.l.to[1]);
        const [x, y] = bez(x0, y0, x1, y1, e), ws = persp ? (rectFor(a).s + rectFor(b).s) / 2 : view.s;
        cube(x, y, Math.max(4, (persp ? 9 : 6) * ws), wireColor(p.l), 1);
      } else {
        // A rejected item: drops from under the node, turning grey.
        const n = p.n;
        if (!nodes.has(n.id)) { parts.splice(i, 1); continue; }
        const q = worldAt(n.x + n.w / 2 + p.dx, yOf(n) + n.h + 20 + 320 * t * t, zOf(n));
        if (persp && q.depth < 60) continue;
        cube(q.x, q.y, Math.max(4, (persp ? 9 : 6) * q.f), "#c23a2f", 1 - t);
      }
    }
  }
  // After a run, each wire's item count: a pill in 2D; in 3D a column standing
  // on the wire's middle, as tall as the count, with the pill on top. Columns
  // grow when their items arrive (and as the board tilts into 3D).
  const PER_ITEM = 30, COL = 13;
  const colH = new Map(); // link → shown height, eased toward the count
  let cols = [], lids = [];
  function drawFlow(l, x0, y0, x1, y1, ws) {
    const c = countOn(l);
    if (c === undefined || flying(l)) { colH.delete(l); return; }
    const [x, y] = bez(x0, y0, x1, y1, 0.5);
    cols.push({ l, c, x, y, ws });
  }
  function pill(l, c, x, y, ws) {
    const text = `${c} item${c === 1 ? "" : "s"}`;
    const f = Math.max(9, 11.5 * Math.min(1.2, ws));
    ctx.font = `600 ${f}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width + f;
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = wireColor(l);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - f * 0.85, w, f * 1.7, f * 0.85);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c ? "#2b2d33" : "#8b8f98";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }
  function drawColumns() {
    const list = cols;
    cols = [];
    if (!persp || cam.zk < 0.02) { for (const k of list) lids.push([k.l, k.c, k.x, k.y, k.ws]); return; }
    let easing = false;
    for (const k of list) {
      // The wire's middle in the world, and its offset from the drawn curve's middle.
      const a = nodes.get(k.l.from[0]), b = nodes.get(k.l.to[0]);
      const pa = a.ports.out[k.l.from[1]], pb = b.ports.in[k.l.to[1]];
      const m = [(a.x + pa.x + b.x + pb.x) / 2, (yOf(a) + pa.y + yOf(b) + pb.y) / 2, (zOf(a) + zOf(b)) / 2];
      const target = k.c * PER_ITEM * cam.zk, h0 = colH.get(k.l) ?? 0, h = Math.abs(target - h0) < 0.5 ? target : h0 + (target - h0) * 0.12;
      if (h !== target) easing = true;
      colH.set(k.l, h);
      const c0 = project(...m);
      const off = [k.x - c0.x, k.y - c0.y];
      k.depth = c0.depth;
      const P = (dx, dy, dz) => { const q = project(m[0] + dx, m[1] + dy, m[2] + dz); return { x: q.x + off[0], y: q.y + off[1], depth: q.depth }; };
      k.h = h;
      k.P = P;
    }
    list.sort((p, q) => q.depth - p.depth);
    for (const k of list) {
      if (k.depth < 60) continue;
      if (!k.c || k.h < 1) { lids.push([k.l, k.c, k.x, k.y, k.ws]); continue; }
      const { P, h } = k, color = wireColor(k.l), r = COL;
      const bottom = [[-r, 0, -r], [r, 0, -r], [r, 0, r], [-r, 0, r]].map(([x, , z]) => P(x, 0, z));
      const top = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]) => P(x, -h, z));
      // Side faces, far ones first, then the lid.
      const faces = [0, 1, 2, 3].map((i) => {
        const j = (i + 1) % 4, pts = [bottom[i], bottom[j], top[j], top[i]];
        return { pts, depth: pts.reduce((a, p) => a + p.depth, 0) / 4, shade: i % 2 ? 0.16 : 0.32 };
      }).sort((p, q) => q.depth - p.depth);
      const poly = (pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); };
      for (const f of faces) {
        poly(f.pts);
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = color;
        ctx.fill();
        ctx.fillStyle = `rgba(0,0,0,${f.shade})`;
        ctx.fill();
      }
      poly(top);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fill();
      ctx.globalAlpha = 1;
      const lid = P(0, -h, 0);
      lids.push([k.l, k.c, lid.x, lid.y - 16 * k.ws, k.ws]); // drawn over the nodes

    }
    if (easing) requestAnimationFrame(invalidate);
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
    outData.clear();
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
  say("Press Run workflow to send the sample form submissions through.");
}
