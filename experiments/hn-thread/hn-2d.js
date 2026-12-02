// A Hacker News thread on a pannable 2D canvas: every comment is a live HTML
// card drawn with html-in-canvas (ctx.drawElementImage), laid out as a tree
// that grows to the right, like a node editor. Replies sit next to the comment
// they answer, so a parent and its replies are read side by side.

const STYLE = `
.hn2d { position: fixed; inset: 0; z-index: 2147483000; background: #17181a; color: #d8d6cf; font: 13px/1.4 Verdana, Geneva, sans-serif; overflow: hidden; }
.hn2d > canvas { display: block; width: 100vw; height: 100vh; cursor: grab; touch-action: none; }
.hn2d > canvas.panning { cursor: grabbing; }
/* Touch: the page handles every drag and pinch itself, cards and their scrolling text included. */
.hn2d > canvas * { touch-action: none; }
.hn2d-bar { position: fixed; left: 16px; top: 14px; z-index: 1; display: flex; gap: 8px; align-items: center; }
.hn2d-bar button, .hn2d-bar a {
  all: unset; cursor: pointer; padding: 6px 11px; border-radius: 8px; font-size: 12.5px;
  background: #26282c; color: #e8e6df; border: 1px solid #3a3d43;
}
.hn2d-bar button:hover, .hn2d-bar a:hover { border-color: #ff6600; }
.hn2d-bar :is(button, a, input):focus-visible { outline: 2px solid #ff6600; outline-offset: 2px; }
.hn2d-bar input {
  all: unset; box-sizing: border-box; width: 220px; padding: 6px 11px; border-radius: 8px; font-size: 12.5px;
  background: #1f2023; color: #e8e6df; border: 1px solid #3a3d43;
}
.hn2d-bar input::placeholder { color: #77756e; }
.hn2d-zoom { min-width: 44px; text-align: center; }
.hn2d-status { font-size: 12px; color: #8d8b84; min-width: 60px; }
.hn2d-hud { position: fixed; left: 10px; bottom: 10px; padding: 5px 10px; border-radius: 8px; background: #17181ae6; font-size: 11.5px; color: #8d8b84; pointer-events: none; }
.hn2d-hud[hidden] { display: none; }
.hn2d.graph-on .hn2d-card, .hn2d.graph-on .hn2d-card * { user-select: none; cursor: pointer; }
.hn2d-levels { position: fixed; left: 16px; top: 56px; z-index: 1; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; max-width: calc(100vw - 32px); }
.hn2d-levels[hidden] { display: none; }
.hn2d-levels button {
  all: unset; cursor: pointer; padding: 4px 10px; border-radius: 7px; font-size: 12px;
  background: #26282c; color: #e8e6df; border: 1px solid #3a3d43;
}
.hn2d-levels button:hover { border-color: #ff6600; }
.hn2d-levels button:focus-visible { outline: 2px solid #ff6600; outline-offset: 2px; }
.hn2d-levels button[aria-pressed="true"] { background: #ff6600; border-color: #ff6600; color: #fff; }
.hn2d-levels button small { color: #8d8b84; margin-left: 4px; }
.hn2d-levels button[aria-pressed="true"] small { color: #ffe1cc; }
.hn2d-levels .step[hidden], .hn2d-levels .at[hidden] { display: none; }
.hn2d-levels .at { font-size: 12px; color: #8d8b84; min-width: 52px; text-align: center; }
.hn2d-graph[aria-pressed="true"] { border-color: #ff6600 !important; color: #ffb380 !important; }
.hn2d-hud b { color: #c9c7c0; font-weight: 600; }

.hn2d-card {
  box-sizing: border-box; width: 380px; max-height: 300px; display: flex; flex-direction: column;
  background: #f6f6ef; color: #222; border: 2px solid #e2dfd2; border-left: 5px solid var(--hue);
  border-radius: 10px; font: 13px/1.45 Verdana, Geneva, sans-serif; overflow: hidden; cursor: pointer;
}
.hn2d-card:hover { border-color: #f0a46e; border-left-color: var(--hue); }
.hn2d-card.branch { border-color: #e9b58e; border-left-color: var(--hue); }
.hn2d-card.selected { border-color: #ff6600; border-left-color: #ff6600; background: #fffdf6; }
.hn2d-card header { display: flex; gap: 8px; align-items: center; padding: 6px 10px 2px 12px; font-size: 11.5px; color: #828282; white-space: nowrap; }
.hn2d-card header b { color: #444; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.hn2d-card header b.op { color: #ff6600; }
.hn2d-card .fold {
  all: unset; margin-left: auto; padding: 1px 8px; border-radius: 6px; cursor: pointer;
  color: #6b6a64; background: #ebe9de; font-size: 11px;
}
.hn2d-card .fold:hover { background: #ffd9bd; color: #222; }
.hn2d-card .fold:focus-visible { outline: 2px solid #ff6600; }
.hn2d-card .fold[aria-expanded="false"] { background: #ff6600; color: #fff; }
.hn2d-card { user-select: none; }
.hn2d-card :is(.text, h1, .meta) { user-select: text; }
.hn2d-card .text { padding: 0 12px 10px; overflow-y: auto; overflow-wrap: anywhere; cursor: text; }
.hn2d-card .text p { margin: 6px 0 0; }
.hn2d-card .text pre { margin: 6px 0 0; white-space: pre-wrap; font-size: 12px; }
.hn2d-card .text code { font: 12px ui-monospace, Menlo, monospace; }
.hn2d-card .text a { color: #3b5b9a; }
.hn2d-card .text .tr, .hn2d-card h1 .tr { color: #7d7362; }
.hn2d-card.gone .text { color: #999; font-style: italic; }
.hn2d-card.story { width: 440px; border-left-color: #ff6600; }
.hn2d-card.story h1 { margin: 0; padding: 10px 14px 4px; font-size: 18px; line-height: 1.3; color: #111; }
.hn2d-card.story h1 a { color: inherit; text-decoration: none; }
.hn2d-card.story .meta { padding: 0 14px 10px; font-size: 11.5px; color: #828282; }
.hn2d-card.story .text { padding: 0 14px 12px; }
.hn2d-card .rot {
  display: flex; align-items: center; gap: 6px; padding: 5px 10px 6px; border-bottom: 1px solid #e2dfd2;
  background: #efeee6; font-size: 11.5px; color: #6b6a64;
}
.hn2d-card .rot span { flex: 1; text-align: center; font-variant-numeric: tabular-nums; }
.hn2d-card .rot button { all: unset; padding: 2px 10px; border-radius: 6px; cursor: pointer; background: #e2dfd2; color: #333; }
.hn2d-card .rot button:hover { background: #ffd9bd; }
.hn2d-card .rot button:focus-visible { outline: 2px solid #ff6600; }
/* Translations (spans with class "tr") follow the language switch. In 中文 a
   text or title that has one shows only that; font-size 0 hides the bare
   English around it. Anything with no translation keeps its English. */
.hn2d[data-lang="en"] .hn2d-card .tr { display: none; }
.hn2d[data-lang="zh"] .hn2d-card :is(.text, h1):has(.tr) { font-size: 0; }
.hn2d[data-lang="zh"] .hn2d-card .text .tr { font-size: 13px; }
.hn2d[data-lang="zh"] .hn2d-card h1 .tr { font-size: 18px; }
.hn2d[data-lang="zh"] .hn2d-card .tr { color: inherit; }
.hn2d-lang { position: fixed; right: 16px; top: 14px; z-index: 1; display: flex; border: 1px solid #3a3d43; border-radius: 8px; overflow: hidden; }
.hn2d-lang[hidden] { display: none; }
.hn2d-lang button { all: unset; cursor: pointer; padding: 6px 11px; font-size: 12.5px; background: #26282c; color: #9b998f; }
.hn2d-lang button:hover { color: #e8e6df; }
.hn2d-lang button:focus-visible { outline: 2px solid #ff6600; outline-offset: -2px; }
.hn2d-lang button[aria-pressed="true"] { background: #ff6600; color: #fff; }
/* Phones: the toolbar wraps into two rows, buttons on top and search below
   with the language switch beside it, so nothing overlaps or runs off screen. */
@media (max-width: 760px) {
  .hn2d-bar { left: 12px; right: 12px; top: 12px; flex-wrap: wrap; gap: 6px; }
  .hn2d-bar button { padding: 6px 10px; }
  .hn2d-bar input { width: calc(100vw - 24px - 96px); }
  .hn2d-status { flex-basis: 100%; min-width: 0; }
  .hn2d-status:empty { display: none; }
  .hn2d-lang { right: 12px; top: 50px; }
  .hn2d-levels { left: 12px; top: 92px; max-width: calc(100vw - 24px); }
}
::highlight(hn2d-hit) { background: #ffe08a; color: #111; }
::highlight(hn2d-current) { background: #ff9a4d; color: #111; }
`;

export const html2dSupported =
  typeof CanvasRenderingContext2D !== "undefined" &&
  "drawElementImage" in CanvasRenderingContext2D.prototype &&
  "requestPaint" in HTMLCanvasElement.prototype;

const GAP_X = 70, GAP_Y = 14, MARGIN = 40;
// Where the first row of cards sits: lower on phones, where the toolbar wraps into two rows.
const topY = () => (matchMedia("(max-width: 760px)").matches ? 100 : 70);
const MIN_S = 0.03, MAX_S = 2;

export function mountThread(thread) {
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);
  const root = document.createElement("div");
  root.className = "hn2d";
  root.innerHTML = `
    <div class="hn2d-bar">
      <button type="button" class="hn2d-home" title="Back to the story at 100% (Home)">Home</button>
      <button type="button" class="hn2d-top" title="Back up to the first row, staying in the same columns (t)">Top</button>
      <button type="button" class="hn2d-graph" aria-pressed="false" title="Find your way in a 3D graph of the thread; Top brings the lit line back to the first row (g)">Graph</button>
      <button type="button" class="hn2d-out" title="Zoom out (−)">−</button>
      <button type="button" class="hn2d-zoom" title="Zoom to 100%: cards at their real size (1)">100%</button>
      <button type="button" class="hn2d-in" title="Zoom in (+)">+</button>
      <input type="search" class="hn2d-search" placeholder="Search comments  ( / )" aria-label="Search comments">
      <span class="hn2d-status" aria-live="polite"></span>
    </div>
    <div class="hn2d-hud"><b>Scroll</b> to move · <b>Shift+scroll</b> sideways · <b>Ctrl+scroll</b> or pinch to zoom · <b>drag the background</b> to pan ·
      <b>click a comment</b> to light its branch · <b>▲ Up</b> / <b>▼ Down</b> on a card, or <b>] [</b>, to slide its siblings · <b>↓ ↑</b> next / previous · <b>→ ←</b> next / previous top-level · <b>Top</b> back to the first row · <b>Home</b> back to the story · <b>Esc</b> to clear</div>
    <div class="hn2d-lang" hidden role="group" aria-label="Language of the comments">
      <button type="button" data-lang="en" aria-pressed="true">EN</button><button type="button" data-lang="zh" aria-pressed="false" lang="zh-Hant">中文</button>
    </div>
    <div class="hn2d-levels" hidden role="group" aria-label="Light up a level"></div>
    <div class="hn2d-hud hn2d-hud3d" hidden><b>Drag</b> to turn · <b>scroll</b> to zoom · <b>click a comment</b> to light its branch and go to it · <b>Story</b> or <b>1st</b> above to light it, then <b>◀ ▶</b> or <b>↓ ↑</b> to visit them one by one ·
      <b>Top</b> back to 2D with the lit line in the first row · <b>Graph</b> back to 2D as it was · <b>Home</b> whole graph · <b>Esc</b> to clear</div>`;
  const canvas = document.createElement("canvas");
  root.prepend(canvas);
  document.body.append(root);
  const $ = (s) => root.querySelector(s);
  const status = $(".hn2d-status"), zoomLabel = $(".hn2d-zoom"), searchInput = $(".hn2d-search");

  if (!html2dSupported) {
    status.textContent = "";
    const msg = document.createElement("p");
    msg.style.cssText = "position:fixed;left:16px;top:60px;max-width:560px;color:#d8d6cf";
    msg.textContent = "This page needs html-in-canvas (Chrome 158+ or the latest Edge).";
    root.append(msg);
    return { root };
  }

  // ---- Nodes: 0 is the story, then the comments in thread (pre-)order ----
  const { story, comments } = thread;
  const index = new Map(comments.map((c, k) => [c, k + 1]));
  const nodes = [{ i: 0, depth: -1, up: null, kids: thread.top.map((c) => index.get(c)) }];
  comments.forEach((c, k) => nodes.push({ i: k + 1, c, depth: c.depth, up: c.parent ? index.get(c.parent) : 0, kids: c.children.map((x) => index.get(x)) }));
  const replies = nodes.map(() => 0);
  for (let i = nodes.length - 1; i > 0; i--) replies[nodes[i].up] += replies[i] + 1;
  const topLevelOf = (i) => { while (i && nodes[i].up) i = nodes[i].up; return i; };

  // ---- Cards: real DOM, children of the canvas ----
  canvas.setAttribute("content", "drawable");
  const hue = (d) => `hsl(${24 + (d + 1) * 32} 80% 55%)`;
  for (const n of nodes) {
    const el = (n.el = document.createElement("article"));
    el.className = "hn2d-card";
    el.setAttribute("drawable", "");
    el.style.setProperty("--hue", hue(n.depth));
    if (n.i === 0) {
      el.classList.add("story");
      const h1 = document.createElement("h1"), a = document.createElement("a");
      a.append(story.title.cloneNode(true));
      if (story.url) Object.assign(a, { href: story.url, target: "_blank", rel: "noopener noreferrer" });
      h1.append(a);
      const meta = document.createElement("div");
      meta.className = "meta";
      meta.textContent = [story.score, story.by && `by ${story.by}`, story.age, story.site, `${comments.length} comments`].filter(Boolean).join(" · ");
      el.append(h1, meta);
      if (story.text) { const t = document.createElement("div"); t.className = "text"; t.append(story.text.cloneNode(true)); el.append(t); }
    } else {
      const head = document.createElement("header");
      const by = document.createElement("b");
      by.textContent = n.c.by;
      if (n.c.by === story.by) by.className = "op";
      const age = document.createElement("span");
      age.textContent = n.c.age;
      head.append(by, age);
      if (replies[n.i]) {
        const fold = (n.fold = document.createElement("button"));
        fold.type = "button";
        fold.className = "fold";
        fold.setAttribute("aria-expanded", "true");
        fold.addEventListener("click", (e) => { e.stopPropagation(); toggle(n.i); });
        head.append(fold);
      }
      const t = document.createElement("div");
      t.className = "text";
      if (n.c.text) t.append(n.c.text.cloneNode(true));
      else { t.textContent = "[deleted]"; el.classList.add("gone"); }
      el.append(head, t);
      // Rotate this comment's siblings up or down by one, so the next one
      // (with all its replies) moves into this place.
      const sibs = nodes[n.up].kids;
      if (sibs.length > 1) {
        const rot = document.createElement("div");
        rot.className = "rot";
        const prev = document.createElement("button"), next = document.createElement("button"), at = document.createElement("span");
        prev.type = next.type = "button";
        // Named for which way the cards move, arrows included.
        next.textContent = "▲ Up";
        prev.textContent = "▼ Down";
        next.title = "Slide up: the next comment comes in from below ( ] )";
        prev.title = "Slide down: the previous comment comes in from above ( [ )";
        at.textContent = `${sibs.indexOf(n.i) + 1} / ${sibs.length}${n.depth === 0 ? " top-level" : ""}`;
        prev.addEventListener("click", (e) => { e.stopPropagation(); rotate(n.i, -1); });
        next.addEventListener("click", (e) => { e.stopPropagation(); rotate(n.i, 1); });
        rot.append(prev, at, next); // Down on the left, Up on the right
        // At the top of the card: after a turn the card's top stays put but
        // its height changes, so buttons here don't move from under the pointer.
        el.prepend(rot);
      }
    }
    canvas.append(el);
    // Cards don't start a pan, so their text can be selected.
    el.addEventListener("pointerdown", (e) => {
      // In the graph a drag on a card turns the graph, and on a touch screen
      // it moves the board (see the canvas handler); a tap still selects it.
      if (graph || e.pointerType === "touch") return;
      e.stopPropagation();
      if (e.button !== 0) return;
      selectingIn = el;
      addEventListener("pointerup", () => { selectingIn = null; }, { once: true });
    });
    el.addEventListener("click", (e) => {
      if (e.target.closest("a, button") || String(getSelection())) return;
      select(n.i, { fly: graph || view.s < 0.6 }); // zoomed out or in the graph: go to it
    });
    // Scroll a long comment before moving the canvas, until it reaches its end.
    el.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.shiftKey) return;
      const t = el.querySelector(".text");
      if (t && (e.deltaY < 0 ? t.scrollTop > 0 : t.scrollTop + t.clientHeight < t.scrollHeight - 1)) e.stopPropagation();
    });
  }
  // Keep a text selection inside the card it started in. The cards sit next
  // to each other in the DOM, so a selection dragged past a card's edge would
  // otherwise run on through card after card, in DOM order, not screen order.
  let selectingIn = null, pointerY = 0;
  addEventListener("pointermove", (e) => { pointerY = e.clientY; });
  document.addEventListener("selectionchange", () => {
    const sel = getSelection();
    if (!selectingIn || !sel.focusNode || selectingIn.contains(sel.focusNode)) return;
    const box = [...selectingIn.querySelectorAll(".text, h1, .meta")];
    if (!box.length) return;
    const r = selectingIn.getBoundingClientRect(); // drawn on screen, not the layout box
    if (pointerY > r.top + r.height / 2) {
      const last = box[box.length - 1];
      sel.extend(last, last.childNodes.length);
    } else sel.extend(box[0], 0);
  });
  const setFoldLabel = (n) => {
    if (!n.fold) return;
    const r = replies[n.i];
    n.fold.textContent = `${n.collapsed ? "▸" : "▾"} ${r} ${r === 1 ? "reply" : "replies"}`;
    n.fold.setAttribute("aria-expanded", String(!n.collapsed));
  };
  nodes.forEach(setFoldLabel);

  // ---- Layout: depth goes right, siblings stack down ----
  // A card's top lines up with its first reply; a subtree takes the height of
  // the card or of its replies, whichever is taller.
  const colX = (d) => (d < 0 ? 0 : nodes[0].w + GAP_X + d * (380 + GAP_X));
  let contentH = 0, contentW = 0;
  // Siblings in their on-screen order: rotated by `turn` places.
  const turn = new Map(); // parent → how far its replies are rotated
  const ordered = (p) => {
    const kids = nodes[p].kids, t = turn.get(p) ?? 0;
    return t ? kids.slice(t).concat(kids.slice(0, t)) : kids;
  };
  function layout() {
    for (const n of nodes) n.hidden = false;
    (function hide(i, h) { for (const k of nodes[i].kids) { nodes[k].hidden = h; hide(k, h || nodes[k].collapsed); } })(0, false);
    contentW = 0;
    const place = (i, y) => {
      const n = nodes[i];
      n.tx = colX(n.depth);
      n.ty = y;
      contentW = Math.max(contentW, n.tx + n.w);
      let below = y + n.h + GAP_Y;
      if (!n.collapsed && n.kids.length) {
        let cy = y;
        for (const k of ordered(i)) cy = place(k, cy);
        below = Math.max(below, cy);
      }
      return below;
    };
    contentH = place(0, 0);
    for (const n of nodes) n.el.inert = n.hidden;
  }
  function measure() {
    for (const n of nodes) {
      // offsetWidth/Height are fine here: they only place cards, they don't size a texture.
      n.w = n.el.offsetWidth;
      n.h = n.el.offsetHeight;
    }
  }

  // ---- View: canvas CSS px = view.x/y + world px × view.s ----
  const view = { x: MARGIN, y: topY(), s: 1 };
  let dpr = 1;
  const ctx = canvas.getContext("2d");
  function resize() {
    dpr = devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    invalidate();
  }

  let paintQueued = false;
  function invalidate() {
    if (paintQueued) return;
    paintQueued = true;
    canvas.requestPaint();
  }
  canvas.addEventListener("paint", () => { paintQueued = false; draw(); });

  let selected = null, branch = new Set();
  function draw() {
    if (trans) drawTrans();
    else if (graph) drawGraph();
    else draw2D();
  }
  function draw2D() {
    const { x: vx, y: vy, s } = view;
    ctx.reset();
    ctx.fillStyle = "#17181a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Dot grid, so a pan over an empty stretch still looks like movement.
    const step = 40 * s;
    if (step >= 10) {
      ctx.fillStyle = "#26282c";
      const r = Math.max(0.8, 1.2 * Math.min(1, s));
      for (let x = ((vx % step) + step) % step; x < innerWidth; x += step)
        for (let y = ((vy % step) + step) % step; y < innerHeight; y += step) ctx.fillRect(x - r / 2, y - r / 2, r, r);
    }

    const onScreen = (n) => {
      const x = vx + n.x * s, y = vy + n.y * s;
      return x < innerWidth && y < innerHeight && x + n.w * s > 0 && y + n.h * s > 0;
    };
    const dim = (i) => selected !== null && !branch.has(i);

    // Edges: parent's right edge → reply's left edge.
    ctx.lineWidth = Math.max(1, 1.6 * s);
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? "#ff6600" : "#3d4046";
      ctx.beginPath();
      for (const n of nodes) {
        if (n.i === 0 || n.hidden) continue;
        const p = nodes[n.up];
        if ((selected !== null && branch.has(n.i) && branch.has(p.i)) !== Boolean(pass)) continue;
        const x0 = vx + (p.x + p.w) * s, y0 = vy + (p.y + 18) * s;
        const x1 = vx + n.x * s, y1 = vy + (n.y + 18) * s;
        if (Math.max(x0, x1) < 0 || Math.min(x0, x1) > innerWidth || Math.max(y0, y1) < 0 || Math.min(y0, y1) > innerHeight) continue;
        const mx = (x0 + x1) / 2;
        ctx.moveTo(x0, y0);
        ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
      }
      ctx.stroke();
    }

    // Cards. The size is passed explicitly: without it drawElementImage draws
    // the element at its size in canvas pixels (CSS px × DPR), which the
    // context's DPR scale would then double. drawElementImage also sets the
    // card's hit-test geometry; cards that aren't drawn get theirs here, so a
    // stale box can't catch clicks. The last update wins a hit test, so dimmed
    // cards go first and the selected one last.
    const order = nodes.filter((n) => !n.hidden).sort((a, b) => dim(b.i) - dim(a.i) || (a.i === selected) - (b.i === selected));
    for (const n of order) {
      const ox = vx + n.x * s, oy = vy + n.y * s;
      if (onScreen(n)) {
        ctx.globalAlpha = dim(n.i) ? 0.28 : 1;
        ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
        ctx.drawElementImage(n.el, 0, 0, n.w, n.h);
      } else {
        canvas.updateElementGeometry(n.el, { canvasTransform: new DOMMatrix([s, 0, 0, s, ox, oy]) });
      }
    }
    ctx.globalAlpha = 1;
    zoomLabel.textContent = `${Math.round(s * 100)}%`;
  }

  // ---- Animation: card positions after a fold, and the view ----
  let anim = null, viewAnim = null;
  const easeOut = (t) => 1 - Math.pow(1 - Math.min(1, t), 3);
  const easeInOut = (t) => (t = Math.min(1, t), t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  // Optional stops on a card's way, both off screen: n.ex, where it slides out
  // to (then it jumps), and n.en, where it slides back in from. With both, the
  // first half of the move goes out and the second half comes in.
  function animateTo(ms = 260, ease = easeOut) {
    for (const n of nodes) { n.fx = n.x ?? n.tx; n.fy = n.y ?? n.ty; n.ex = n.en = undefined; }
    anim = { t0: performance.now(), ms, ease };
    tick();
  }
  function flyView(to, ms = 450) {
    viewAnim = { from: withCenter({ ...view }), to, t0: performance.now(), ms };
    tick();
  }
  let ticking = false;
  function tick() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function frame(now) {
      const ease = (t) => 1 - Math.pow(1 - Math.min(1, t), 3);
      if (anim) {
        const t = (now - anim.t0) / anim.ms, k = anim.ease(t);
        for (const n of nodes) {
          n.x = n.fx + (n.tx - n.fx) * k;
          if (n.ex !== undefined && n.en !== undefined) n.y = k < 0.5 ? n.fy + (n.ex - n.fy) * k * 2 : n.en + (n.ty - n.en) * (k - 0.5) * 2;
          else n.y = n.fy + ((n.ex ?? n.ty) - n.fy) * k;
        }
        if (t >= 1) { for (const n of nodes) { n.y = n.ty; n.ex = n.en = undefined; } anim = null; }
      }
      if (viewAnim) {
        const { from, to } = viewAnim, k = ease((now - viewAnim.t0) / viewAnim.ms);
        // Zoom in log space so it doesn't rush at one end.
        view.s = Math.exp(Math.log(from.s) + (Math.log(to.s) - Math.log(from.s)) * k);
        // Keep the interpolated world point under the interpolated screen point.
        const wx = (from.cx - from.x) / from.s + ((to.cx - to.x) / to.s - (from.cx - from.x) / from.s) * k;
        const wy = (from.cy - from.y) / from.s + ((to.cy - to.y) / to.s - (from.cy - from.y) / from.s) * k;
        view.x = from.cx - wx * view.s;
        view.y = from.cy - wy * view.s;
        if (k >= 1) { Object.assign(view, { x: to.x, y: to.y, s: to.s }); viewAnim = null; }
      }
      invalidate();
      if (anim || viewAnim) requestAnimationFrame(frame);
      else ticking = false;
    });
  }
  // A view target, with the screen point to interpolate around (the centre).
  const target = (x, y, s) => ({ x, y, s, cx: innerWidth / 2, cy: innerHeight / 2 });
  const withCenter = (v) => ({ ...v, cx: innerWidth / 2, cy: innerHeight / 2 });

  function zoomAt(px, py, s) {
    s = Math.min(MAX_S, Math.max(MIN_S, s));
    view.x = px - ((px - view.x) / view.s) * s;
    view.y = py - ((py - view.y) / view.s) * s;
    view.s = s;
    invalidate();
  }
  // Zoom around a card, not the screen centre: after Fit the thread is a thin
  // strip and the centre is empty, so zooming there would land on nothing.
  // The anchor is the selected card, or else the card nearest the centre; it
  // keeps its place on screen, pulled in from the edges.
  function zoomButton(s) {
    viewAnim = null;
    s = Math.min(MAX_S, Math.max(MIN_S, s));
    let a = selected !== null && !nodes[selected].hidden ? nodes[selected] : null;
    if (!a) {
      const wx = (innerWidth / 2 - view.x) / view.s, wy = (innerHeight / 2 - view.y) / view.s;
      let best = Infinity;
      for (const n of nodes) {
        if (n.hidden) continue;
        const dx = Math.max(n.x - wx, 0, wx - n.x - n.w), dy = Math.max(n.y - wy, 0, wy - n.y - n.h);
        const d = dx * dx + dy * dy;
        if (d < best) { best = d; a = n; }
      }
    }
    let px = Math.min(Math.max(view.x + a.x * view.s, MARGIN), Math.max(MARGIN, innerWidth - a.w * s - MARGIN));
    let py = Math.min(Math.max(view.y + a.y * view.s, topY()), Math.max(topY(), innerHeight * 0.6));
    // A big jump in (e.g. from Fit to 100%): frame the card like a click does,
    // centred near the top, instead of where its dot happened to be.
    if (s / view.s > 2) { px = innerWidth / 2 - (a.w * s) / 2; py = 90; }
    flyView(target(px - a.x * s, py - a.y * s, s), 300);
  }
  // Back to the first row without leaving the columns you're in: only the
  // vertical position changes, so a deep reply column stays on screen.
  // With a card selected, first turn every level on its line so the line is
  // the first row: its top-level comment first, then its reply first, and so
  // on down to the card. The cards slide there while the view goes up.
  function top() {
    if (selected === null || selected === 0) { flyView(target(view.x, topY(), view.s), 500); return; }
    viewAnim = null;
    rearrange(() => {
      for (let j = selected; nodes[j].up !== null; j = nodes[j].up) {
        const kids = nodes[nodes[j].up].kids;
        turn.set(nodes[j].up, kids.indexOf(j));
      }
    }, { vy: topY() });
  }
  function home() { flyView(target(MARGIN, topY(), 1), 500); }

  // ---- Selection ----
  function branchOf(i) {
    const set = new Set([i]);
    for (let j = nodes[i].up; j !== null; j = nodes[j].up) set.add(j);
    (function down(j) { for (const k of nodes[j].kids) { set.add(k); down(k); } })(i);
    return set;
  }
  function select(i, { fly = true } = {}) {
    if (level !== null) setLevel(null, { quiet: true });
    for (const n of nodes) n.el.classList.remove("branch", "selected");
    selected = i;
    branch = i === null ? new Set() : branchOf(i);
    if (i === null) { status.textContent = ""; invalidate(); return; }
    for (const j of branch) nodes[j].el.classList.add("branch");
    const n = nodes[i];
    n.el.classList.add("selected");
    // Open any folded ancestor, so the comment is on the canvas.
    let opened = false;
    for (let j = n.up; j !== null; j = nodes[j].up) if (nodes[j].collapsed) { nodes[j].collapsed = false; setFoldLabel(nodes[j]); opened = true; }
    if (opened) { layout(); animateTo(); }
    const t = n.el.querySelector(".text");
    if (fly && t) t.scrollTop = 0;
    status.textContent = i === 0 ? "Story" : `${n.c.by} · depth ${n.depth + 1}${replies[i] ? ` · ${replies[i]} below` : ""}`;
    if (fly) flyToNode(n);
    invalidate();
  }
  // Put the comment in the middle column, a quarter of the way down, so its
  // parent is on the left and its replies on the right.
  function flyToNode(n) {
    if (graph) return camFocus(n);
    const s = view.s < 0.6 ? 1 : view.s;
    const x = n.tx ?? n.x, y = n.ty ?? n.y;
    const to = target(innerWidth / 2 - (x + n.w / 2) * s, Math.min(innerHeight * 0.25, 90) - y * s, s);
    flyView(to);
  }

  function toggle(i) {
    const n = nodes[i];
    n.collapsed = !n.collapsed;
    setFoldLabel(n);
    if (selected !== null && n.collapsed && branch.has(selected) && selected !== i && !ancestorOf(selected, i)) select(i, { fly: false });
    layout();
    animateTo();
  }
  // Rotate a comment's siblings by one: each moves up (Next) or down
  // (Previous) one place, the end one wrapping round, so the card after this
  // one takes its place. The view stays put; the cards slide.
  //
  // It doesn't select anything: you may only be skimming, so nothing dims.
  function rotate(i, dir) {
    if (graph || trans) return;
    const p = nodes[i].up, kids = nodes[p].kids;
    const before = ordered(p);
    const wrapped = dir > 0 ? before[0] : before[before.length - 1]; // goes round the end
    const wrap = new Map();
    (function all(j) { wrap.set(j, dir > 0 ? "up" : "down"); for (const c of nodes[j].kids) all(c); })(wrapped);
    rearrange(() => turn.set(p, ((turn.get(p) ?? 0) + dir + kids.length) % kids.length), { wrap });
  }

  // Change the order (mutate), lay out again and slide every card from where
  // it is on screen to its new place, optionally with a new view.y. Each card
  // on its own: on screen before and after, it just slides; leaving the
  // screen, it slides out past the edge it's heading for; arriving, it slides
  // in from the edge it comes from. Cards that go round the end of their
  // column (wrap: "up" for Up, "down" for Down) leave the way the column
  // moves and come back from the other side. Off screen at both ends: a jump.
  function rearrange(mutate, { vy = view.y, wrap = new Map() } = {}) {
    viewAnim = null; // the screen mapping below needs a still view
    const s = view.s, H = innerHeight;
    const was = new Map(nodes.map((n) => [n.i, view.y + (n.y ?? n.ty) * s])); // screen y before
    mutate();
    layout();
    view.y = vy;
    animateTo(900, easeInOut);
    const world = (y) => (y - vy) / s;
    for (const g of nodes) {
      if (g.hidden) continue;
      const h = g.h * s, from = was.get(g.i), to = vy + g.ty * s;
      const fromOn = from + h > 0 && from < H, toOn = to + h > 0 && to < H;
      const w = wrap.get(g.i);
      const outTo = (down) => world(down ? H + 20 : -h - 20);
      g.fy = world(from);
      if (!fromOn && !toOn) g.fy = g.ty;
      else if (fromOn && toOn) { if (w) { g.ex = outTo(w === "down"); g.en = outTo(w === "up"); } }
      else if (fromOn) g.ex = outTo(w ? w === "down" : to > from);
      else g.fy = outTo(w ? w === "up" : from > H);
    }
  }
  const ancestorOf = (a, b) => { for (let j = b; j !== null; j = nodes[j].up) if (j === a) return true; return false; };

  // ---- Language: English, or the translations a bilingual translator added ----
  let lang = "en";
  const shown = (t) => {
    if (t.parentElement.closest(".tr")) return lang === "zh";
    const box = t.parentElement.closest(".text, h1");
    return lang === "en" || !box?.querySelector(".tr");
  };
  const langBar = $(".hn2d-lang");
  function setLang(l) {
    lang = l;
    root.dataset.lang = l;
    for (const b of langBar.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.lang === l));
    try { localStorage.setItem("hn2d-lang", l); } catch {}
    measure();
    if (!graph && !trans) { layout(); animateTo(); }
    if (searchInput.value.trim()) runSearch();
    invalidate();
  }
  for (const b of langBar.querySelectorAll("button")) b.addEventListener("click", () => lang !== b.dataset.lang && setLang(b.dataset.lang));

  // ---- Search: real DOM text, marked inside the cards with the Highlight API ----
  let hits = [], hitAt = -1;
  function runSearch() {
    const q = searchInput.value.trim().toLowerCase();
    hits = [];
    hitAt = -1;
    if (q.length >= 2) {
      for (const n of nodes) {
        const walker = document.createTreeWalker(n.el, NodeFilter.SHOW_TEXT);
        for (let t; (t = walker.nextNode()); ) {
          if (!shown(t)) continue; // the other language
          const s = t.data.toLowerCase();
          for (let k = s.indexOf(q); k >= 0; k = s.indexOf(q, k + q.length)) {
            const r = new Range();
            r.setStart(t, k);
            r.setEnd(t, k + q.length);
            hits.push({ i: n.i, r });
          }
        }
      }
    }
    paintHits();
    status.textContent = q.length < 2 ? "" : hits.length ? `${hits.length} matches` : "No matches";
  }
  function paintHits() {
    CSS.highlights.set("hn2d-hit", new Highlight(...hits.map((h) => h.r)));
    CSS.highlights.set("hn2d-current", new Highlight(...(hitAt >= 0 ? [hits[hitAt].r] : [])));
  }
  function nextHit(dir) {
    if (!hits.length) return;
    hitAt = (hitAt + dir + hits.length) % hits.length;
    const h = hits[hitAt];
    select(h.i);
    // Scroll the match into view inside a long comment.
    const t = nodes[h.i].el.querySelector(".text");
    if (t && t.contains(h.r.startContainer)) {
      const top = h.r.startContainer.parentElement.offsetTop - t.offsetTop;
      t.scrollTop = Math.max(0, top - 40);
    }
    paintHits();
    status.textContent = `${hitAt + 1} / ${hits.length}`;
  }
  searchInput.addEventListener("input", runSearch);
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); nextHit(e.shiftKey ? -1 : 1); }
    if (e.key === "Escape") { searchInput.value = ""; runSearch(); searchInput.blur(); select(null); }
  });


  // ---- Graph: the whole thread as a 3D force graph, drawn on this canvas ----
  // For finding your way, not for reading: replies are pulled towards what
  // they answer, every card faces you, and nearer ones are bigger. Click one
  // to light its branch and go to it; Top brings that line back to the first
  // row of the 2D view, to read. Same DOM cards, so search and clicks work.
  const GS = 0.5; // a card's size in graph units per CSS px
  const FOV_TAN = Math.tan((25 * Math.PI) / 180);
  let graph = false, trans = null, sim = null, gpos = null, camAnim = null, looping = false;
  const cam = { yaw: 0.6, pitch: -0.3, dist: 3000, tx: 0, ty: 0, tz: 0 };
  let homeDist = 3000;
  const focal = () => innerHeight / 2 / FOV_TAN;

  async function buildSim() {
    const { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide } = await import("https://cdn.jsdelivr.net/npm/d3-force-3d@3/+esm");
    // Start from the 2D layout, so the graph grows out of what you saw.
    gpos = nodes.map((n) => ({ i: n.i, x: (n.tx + n.w / 2 - 600) * GS * 0.3, y: (n.ty + n.h / 2) * GS * 0.05, z: (Math.random() - 0.5) * 200 }));
    Object.assign(gpos[0], { fx: 0, fy: 0, fz: 0 }); // the story sits in the middle
    const links = nodes.filter((n) => n.up !== null).map((n) => ({ source: n.up, target: n.i }));
    sim = forceSimulation(gpos, 3)
      .force("link", forceLink(links).id((d) => d.i).distance((l) => (l.source.i === 0 ? 420 : 230)).strength(0.7))
      .force("charge", forceManyBody().strength(-520))
      .force("collide", forceCollide(105))
      .force("center", forceCenter())
      .stop();
    for (let k = 0; k < 220; k++) sim.tick();
    let r = 0;
    for (const g of gpos) r = Math.max(r, Math.hypot(g.x, g.y, g.z));
    homeDist = cam.dist = (r / FOV_TAN) * 0.95;
  }

  // Screen position and scale of a graph point.
  function project(g) {
    const vx = g.x - cam.tx, vy = g.y - cam.ty, vz = g.z - cam.tz;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x1 = vx * cy - vz * sy, z1 = vx * sy + vz * cy;
    const y2 = vy * cp - z1 * sp, z2 = vy * sp + z1 * cp;
    const depth = z2 + cam.dist, f = focal() / depth;
    return { x: innerWidth / 2 + x1 * f, y: innerHeight / 2 + y2 * f, f, depth };
  }
  // A card's box on screen: in the graph, or in the 2D view.
  function graphRect(n) {
    const p = project(gpos[n.i]), sc = p.f * GS;
    const r = { x: p.x - (n.w * sc) / 2, y: p.y - (n.h * sc) / 2, sc, depth: p.depth };
    r.vis = p.depth > 40 && sc > 0.015 && r.x < innerWidth && r.y < innerHeight && r.x + n.w * sc > 0 && r.y + n.h * sc > 0;
    return r;
  }
  function rect2D(n) {
    const { x: vx, y: vy, s } = view;
    const r = { x: vx + n.x * s, y: vy + n.y * s, sc: s, depth: 0 };
    r.vis = !n.hidden && r.x < innerWidth && r.y < innerHeight && r.x + n.w * s > 0 && r.y + n.h * s > 0;
    return r;
  }
  const fog = (depth) => Math.min(1, Math.max(0.3, 1.35 - depth / (cam.dist * 2)));
  // With a level lit, the story stays lit too, as the landmark everything hangs off.
  const dimmed = (i) => (selected !== null || level !== null) && !branch.has(i) && !(level !== null && i === 0);
  const parkHit = (n) => canvas.updateElementGeometry(n.el, { canvasTransform: new DOMMatrix([0.001, 0, 0, 0.001, -1e5, -1e5]) });
  function drawCard(n, r, alpha) {
    ctx.globalAlpha = alpha;
    ctx.setTransform(dpr * r.sc, 0, 0, dpr * r.sc, dpr * r.x, dpr * r.y);
    ctx.drawElementImage(n.el, 0, 0, n.w, n.h);
  }
  function clear() {
    ctx.reset();
    ctx.fillStyle = "#17181a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawGraph() {
    clear();
    const P = gpos.map(project);
    // Links, centre to centre; the lit branch in orange.
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? "#ff6600" : "#4a4d55";
      ctx.lineWidth = pass ? 2 : 1;
      ctx.beginPath();
      for (const n of nodes) {
        if (n.up === null) continue;
        const a = P[n.up], b = P[n.i];
        if (a.depth < 40 || b.depth < 40) continue;
        if ((selected !== null && branch.has(n.i) && branch.has(n.up)) !== Boolean(pass)) continue;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    // Far to near, so a nearer card is drawn on top and wins a click; the lit
    // branch after the rest, so nothing covers it. Cards between you and the
    // selected one aren't drawn at all.
    const rs = nodes.map(graphRect);
    const near = selected !== null ? rs[selected].depth * 0.75 : 0;
    const order = nodes.map((n) => n.i).sort((a, b) => dimmed(b) - dimmed(a) || (a === selected) - (b === selected) || rs[b].depth - rs[a].depth);
    for (const i of order) {
      const n = nodes[i], r = rs[i];
      // Lit level-mates of the one you're on step back a little.
      const a = dimmed(i) ? 0.12 : level !== null && selected !== null && i !== selected ? 0.6 : 1;
      if (r.vis && !(i !== selected && r.depth < near)) {
        drawCard(n, r, i === selected ? 1 : fog(r.depth) * a);
        if (dimmed(i)) parkHit(n); // seen, but clicks and drags go through it
      } else parkHit(n);
    }
    ctx.globalAlpha = 1;
    // How big cards at the middle of the screen are, as in 2D.
    zoomLabel.textContent = `${Math.round(((focal() * GS) / cam.dist) * 100)}%`;
  }

  // Between the modes: every card slides from its box in one to its box in
  // the other, fading in or out where it's only on screen in one of them.
  function drawTrans() {
    const k = easeInOut((performance.now() - trans.t0) / trans.ms);
    clear();
    const to = trans.toGraph ? graphRect : rect2D;
    const rs = nodes.map((n) => [trans.from[n.i], to(n)]);
    const order = nodes.map((n) => n.i).sort((a, b) => (rs[b][1].depth || rs[b][0].depth) - (rs[a][1].depth || rs[a][0].depth));
    for (const i of order) {
      const n = nodes[i], [a, b] = rs[i];
      if (!a.vis && !b.vis) { parkHit(n); continue; }
      const A = a.vis ? a : b, B = b.vis ? b : a;
      const r = { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, sc: A.sc + (B.sc - A.sc) * k };
      const alpha = (a.vis ? 1 : k) * (b.vis ? 1 : 1 - k) * (dimmed(i) ? 0.25 : 1);
      drawCard(n, r, Math.max(0.05, alpha));
    }
    ctx.globalAlpha = 1;
  }

  function loop() {
    if (looping) return;
    looping = true;
    requestAnimationFrame(function frame(now) {
      if (graph && sim && sim.alpha() > sim.alphaMin()) sim.tick();
      if (camAnim) {
        const k = easeInOut((now - camAnim.t0) / camAnim.ms);
        for (const key of ["tx", "ty", "tz", "dist", "yaw", "pitch"]) if (key in camAnim.to) cam[key] = camAnim.from[key] + (camAnim.to[key] - camAnim.from[key]) * k;
        if (k >= 1) camAnim = null;
      }
      if (trans && now - trans.t0 >= trans.ms) { trans = null; if (!graph) layout(); }
      invalidate();
      if (trans || camAnim || (graph && sim && sim.alpha() > sim.alphaMin())) requestAnimationFrame(frame);
      else looping = false;
    });
  }
  function camFocus(n, dist) {
    const g = gpos[n.i];
    // Close enough to read the card at about its real size.
    const near = (focal() * GS) / 0.95;
    camAnim = { from: { ...cam }, to: { tx: g.x, ty: g.y, tz: g.z, dist: dist ?? Math.min(cam.dist, near) }, t0: performance.now(), ms: 800 };
    loop();
  }
  // Keep looking at the story and turn the whole graph until card n faces
  // you, in front of the story and just below it so the story stays in view,
  // close enough to read.
  function orbitTo(n) {
    const g = gpos[n.i], s0 = gpos[0];
    const vx = g.x - s0.x, vy = g.y - s0.y, vz = g.z - s0.z;
    const h = Math.hypot(vx, vz), L = Math.hypot(vx, vy, vz) || 1;
    const yaw = Math.atan2(-vx, -vz), basePitch = Math.atan2(-vy, h);
    const dist = L + focal() * GS;
    // Tip it a little so the card sits under the story on screen.
    // The card ends up about full size, the story further back and smaller.
    const want = innerHeight / 2 + (nodes[0].h / 2) * ((focal() * GS) / dist) + n.h / 2 + 16;
    const saved = { ...cam };
    Object.assign(cam, { tx: s0.x, ty: s0.y, tz: s0.z, yaw, dist });
    let lo = -0.6, hi = 0.6, pitch = basePitch;
    const yAt = (d) => { cam.pitch = basePitch + d; return project(g).y; };
    const up = yAt(0.1) > yAt(0); // which way tipping moves the card down
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if ((yAt(m) < want) === up) lo = m; else hi = m; }
    pitch = basePitch + (lo + hi) / 2;
    Object.assign(cam, saved);
    // Turn the short way round.
    const wrap = (a, b) => b + ((((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    camAnim = { from: { ...cam }, to: { tx: s0.x, ty: s0.y, tz: s0.z, dist, yaw: wrap(yaw, cam.yaw), pitch: wrap(pitch, cam.pitch) }, t0: performance.now(), ms: 900 };
    loop();
  }
  // Aim at the middle of some cards and back off just enough, from the
  // current angle, to have them on screen (below the toolbars).
  // A few far-flung ones would keep the rest small, so it frames the 90%
  // nearest the middle; ◀ ▶ still visit the others.
  function fitCards(all, center) {
    const mid = (l) => {
      const c = { x: 0, y: 0, z: 0 };
      for (const i of l) { c.x += gpos[i].x / l.length; c.y += gpos[i].y / l.length; c.z += gpos[i].z / l.length; }
      return c;
    };
    const c0 = center ?? mid(all), far = (i) => Math.hypot(gpos[i].x - c0.x, gpos[i].y - c0.y, gpos[i].z - c0.z);
    const list = [...all].sort((a, b) => far(a) - far(b)).slice(0, Math.ceil(all.length * 0.9));
    const c = center ?? mid(list);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const F = focal(), halfW = innerWidth / 2 - 50, halfH = innerHeight / 2 - 120;
    let dist = 300;
    for (const i of list) {
      const g = gpos[i], vx = g.x - c.x, vy = g.y - c.y, vz = g.z - c.z;
      const x1 = vx * cy - vz * sy, z1 = vx * sy + vz * cy;
      const y2 = vy * cp - z1 * sp, z2 = vy * sp + z1 * cp;
      const hw = (nodes[i].w * GS) / 2, hh = (nodes[i].h * GS) / 2;
      dist = Math.max(dist, ((Math.abs(x1) + hw) * F) / halfW - z2, ((Math.abs(y2) + hh) * F) / halfH - z2);
    }
    camAnim = { from: { ...cam }, to: { tx: c.x, ty: c.y, tz: c.z, dist }, t0: performance.now(), ms: 800 };
    loop();
  }
  function graphHome() {
    camAnim = { from: { ...cam }, to: { tx: 0, ty: 0, tz: 0, dist: homeDist }, t0: performance.now(), ms: 700 };
    loop();
  }
  const snapshot = (fn) => Object.fromEntries(nodes.map((n) => [n.i, fn(n)]));

  async function enterGraph() {
    if (graph || trans) return;
    const btn = $(".hn2d-graph");
    btn.disabled = true;
    if (!sim) { status.textContent = "Building the graph…"; await buildSim(); status.textContent = ""; }
    btn.disabled = false;
    anim = viewAnim = null;
    for (const n of nodes) { n.x = n.tx; n.y = n.ty; }
    const from = snapshot(rect2D);
    graph = true;
    for (const n of nodes) n.el.inert = false; // the graph shows folded replies too
    if (selected !== null) { const g = gpos[selected]; Object.assign(cam, { tx: g.x, ty: g.y, tz: g.z, dist: Math.min(homeDist, (focal() * GS) / 0.95) }); }
    else Object.assign(cam, { tx: 0, ty: 0, tz: 0, dist: homeDist });
    trans = { from, toGraph: true, t0: performance.now(), ms: 900 };
    setGraphUI(true);
    loop();
  }
  // Back to 2D: as it was, or (Top) with the lit line turned to the first row
  // and in view.
  function exitGraph(lineToTop) {
    if (!graph || trans) return;
    if (level !== null) {
      if (selected !== null) select(selected, { fly: false });
      else setLevel(null);
    }
    camAnim = null;
    const from = snapshot(graphRect);
    graph = false;
    if (lineToTop && selected > 0) {
      for (let j = selected; nodes[j].up !== null; j = nodes[j].up) turn.set(nodes[j].up, nodes[nodes[j].up].kids.indexOf(j));
      for (let j = nodes[selected].up; j !== null; j = nodes[j].up) if (nodes[j].collapsed) { nodes[j].collapsed = false; setFoldLabel(nodes[j]); }
      layout();
      for (const n of nodes) { n.x = n.tx; n.y = n.ty; }
      const n = nodes[selected], s = view.s;
      view.y = topY();
      const x = view.x + n.tx * s;
      if (x < MARGIN || x + n.w * s > innerWidth - MARGIN) view.x = Math.min(MARGIN, innerWidth * 0.62 - (n.tx + n.w / 2) * s);
    } else {
      layout();
      for (const n of nodes) { n.x = n.tx; n.y = n.ty; }
    }
    for (const n of nodes) n.el.inert = true; // until the slide ends and layout() sets them
    trans = { from, toGraph: false, t0: performance.now(), ms: 900 };
    setGraphUI(false);
    loop();
  }
  function setGraphUI(on) {
    $(".hn2d-graph").setAttribute("aria-pressed", String(on));
    root.querySelector(".hn2d-hud:not(.hn2d-hud3d)").hidden = on;
    $(".hn2d-hud3d").hidden = !on;
    levelsBar.hidden = !on;
    root.classList.toggle("graph-on", on);
  }


  // ---- Levels (graph only): light every comment at one depth, then visit
  // them one by one. Clicking a card goes back to lighting its branch. ----
  let level = null; // depth lit (-1 is the story), or null
  const levelsBar = $(".hn2d-levels");
  // Only the story and the 1st level: deeper levels are read along their branch.
  const depths = [-1, 0];
  const ord = (d) => (d === 1 ? "st" : d === 2 ? "nd" : d === 3 ? "rd" : "th");
  for (const d of depths) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.depth = d;
    b.setAttribute("aria-pressed", "false");
    const count = nodes.filter((n) => n.depth === d).length;
    b.innerHTML = d < 0 ? "Story" : `${d + 1}${ord(d + 1)}<small>${count}</small>`;
    b.title = d < 0 ? "Light the story" : `Light all ${count} level-${d + 1} comments`;
    b.addEventListener("click", () => setLevel(level === d ? null : d));
    levelsBar.append(b);
  }
  const stepPrev = document.createElement("button"), stepNext = document.createElement("button"), stepAt = document.createElement("span");
  stepPrev.type = stepNext.type = "button";
  stepPrev.className = stepNext.className = "step";
  stepAt.className = "at";
  stepPrev.textContent = "◀";
  stepNext.textContent = "▶";
  stepPrev.title = "Previous one at this level (↑)";
  stepNext.title = "Next one at this level (↓)";
  stepPrev.addEventListener("click", () => stepLevel(-1));
  stepNext.addEventListener("click", () => stepLevel(1));
  levelsBar.append(stepPrev, stepAt, stepNext);
  const levelList = () => nodes.filter((n) => n.depth === level).map((n) => n.i);

  function setLevel(d, { quiet = false } = {}) {
    level = d;
    for (const b of levelsBar.querySelectorAll("[data-depth]")) b.setAttribute("aria-pressed", String(Number(b.dataset.depth) === d));
    stepPrev.hidden = stepNext.hidden = stepAt.hidden = d === null;
    if (quiet) return; // select() takes over from here
    for (const n of nodes) n.el.classList.remove("branch", "selected");
    selected = null;
    branch = new Set(d === null ? [] : levelList());
    for (const i of branch) nodes[i].el.classList.add("branch");
    stepAt.textContent = d === null ? "" : `– / ${branch.size}`;
    status.textContent = "";
    // The story is one card: go straight to it, close enough to read.
    if (d === -1 && graph) stepLevel(1);
    // 1st-level comments hang off the story, so turn around the story then.
    else if (d !== null && graph) fitCards(levelList(), d === 0 ? { ...gpos[0] } : undefined);
    invalidate();
  }
  // The next lit one, in thread order; the rest of the level stays lit.
  function stepLevel(dir) {
    if (level === null) return;
    const list = levelList();
    const at = list.indexOf(selected);
    const i = list[at < 0 ? (dir > 0 ? 0 : list.length - 1) : (at + dir + list.length) % list.length];
    for (const n of nodes) n.el.classList.remove("selected");
    selected = i;
    nodes[i].el.classList.add("selected");
    const t = nodes[i].el.querySelector(".text");
    if (t) t.scrollTop = 0;
    stepAt.textContent = `${list.indexOf(i) + 1} / ${list.length}`;
    status.textContent = i === 0 ? "Story" : `${nodes[i].c.by}${replies[i] ? ` · ${replies[i]} below` : ""}`;
    if (level === 0) orbitTo(nodes[i]);
    else camFocus(nodes[i]);
    invalidate();
  }

  // ---- Input ----
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    viewAnim = null;
    if (trans) return;
    if (graph) {
      camAnim = null;
      cam.dist = Math.min(homeDist * 2.5, Math.max(120, cam.dist * Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015))));
      invalidate();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      zoomAt(e.clientX, e.clientY, view.s * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025)));
    } else {
      const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      view.x -= dx * k;
      view.y -= dy * k;
      invalidate();
    }
  }, { passive: false });

  let pan = null;
  // A press on a card only reaches here in the graph. It isn't captured until
  // the pointer moves, so a plain click still goes to the card.
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const onCard = e.target !== canvas;
    viewAnim = null;
    pan = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, yaw: cam.yaw, pitch: cam.pitch, moved: false, onCard };
    // A finger on a long comment scrolls it first, like the wheel does.
    if (e.pointerType === "touch" && !graph) pan.text = e.target.closest?.(".text");
    if (onCard) return;
    e.preventDefault(); // no text selection from a background drag
    getSelection().removeAllRanges();
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("panning");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pan || e.pointerId !== pan.id) return;
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
    if (!pan.moved && Math.hypot(dx, dy) > 4) {
      pan.moved = true;
      if (pan.onCard) { canvas.setPointerCapture(e.pointerId); canvas.classList.add("panning"); getSelection().removeAllRanges(); }
    }
    if (pan.onCard && !pan.moved) return;
    if (graph && camAnim && "yaw" in camAnim.to) camAnim = null; // your hand wins over a turn in progress
    if (trans) return;
    if (graph) {
      // No limit on tipping: the graph has no up, and the cards always face
      // you. Each move adds to the last one, so there is nothing to undo when
      // you change direction. Upside down, left and right swap, so a sideways
      // drag still turns the graph the way the hand goes.
      const mx = e.clientX - (pan.lx ?? pan.x), my = e.clientY - (pan.ly ?? pan.y);
      pan.lx = e.clientX; pan.ly = e.clientY;
      cam.yaw += mx * 0.005 * (Math.cos(cam.pitch) < 0 ? -1 : 1);
      cam.pitch -= my * 0.005;
      invalidate();
      return;
    }
    if (pan.text) {
      const my = e.clientY - (pan.ty ?? pan.y), t = pan.text, before = t.scrollTop;
      pan.ty = e.clientY;
      t.scrollTop -= my / view.s;
      // What the text took doesn't move the board.
      pan.vy -= ((before - t.scrollTop) * view.s) || 0;
    }
    view.x = pan.vx + dx;
    view.y = pan.vy + dy;
    invalidate();
  });
  const endPan = (e) => {
    if (!pan || e.pointerId !== pan.id) return;
    // A click on the background clears, except while a level is lit in the
    // graph: dimmed cards count as background there, and one stray click
    // shouldn't throw the level away (Esc or its button does that).
    if (!pan.moved && !pan.onCard && e.type === "pointerup" && !(graph && level !== null)) select(null);
    pan = null;
    canvas.classList.remove("panning");
  };
  canvas.addEventListener("pointerup", endPan);
  canvas.addEventListener("pointercancel", endPan);

  // Two fingers: pinch to zoom around the point between them, and move them
  // to pan; in the graph, pinch moves the camera in and out and moving them
  // slides the graph. Watched on the way down (capture), so it works over
  // cards too and the one-finger pan above stands aside while two are down.
  const touches = new Map();
  let pinch = null;
  const two = () => { const [a, b] = [...touches.values()]; return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  root.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size !== 2) return;
    e.stopPropagation();
    e.preventDefault();
    if (pan) { try { canvas.releasePointerCapture(pan.id); } catch {} pan = null; canvas.classList.remove("panning"); }
    getSelection().removeAllRanges();
    viewAnim = null;
    camAnim = null;
    const t = two();
    pinch = { ...t, s: view.s, wx: (t.x - view.x) / view.s, wy: (t.y - view.y) / view.s, dist: cam.dist };
  }, true);
  root.addEventListener("pointermove", (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pinch || touches.size < 2) return;
    e.stopPropagation();
    if (trans) return;
    const t = two(), k = t.d / pinch.d;
    if (graph) {
      cam.dist = Math.min(homeDist * 2.5, Math.max(120, pinch.dist / k));
      // Both fingers moving together slide the graph along the screen.
      const mx = t.x - (pinch.lx ?? pinch.x), my = t.y - (pinch.ly ?? pinch.y);
      pinch.lx = t.x; pinch.ly = t.y;
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      const f = focal() / cam.dist;
      cam.tx -= (cy * mx - sy * sp * my) / f;
      cam.ty -= (cp * my) / f;
      cam.tz -= (-sy * mx - cy * sp * my) / f;
    } else {
      // The board point that was between the fingers stays between them.
      view.s = Math.min(MAX_S, Math.max(MIN_S, pinch.s * k));
      view.x = t.x - pinch.wx * view.s;
      view.y = t.y - pinch.wy * view.s;
    }
    invalidate();
  }, true);
  const lift = (e) => {
    if (!touches.delete(e.pointerId)) return;
    if (pinch && touches.size < 2) {
      pinch = null;
      // The finger left behind doesn't carry on as a pan, nor count as a tap.
      e.stopPropagation();
    }
  };
  root.addEventListener("pointerup", lift, true);
  root.addEventListener("pointercancel", lift, true);
  // A drag that starts on a link (or picture) in a card would become the
  // browser's own drag of that link and take the pointer away mid-turn.
  root.addEventListener("dragstart", (e) => { if (graph) e.preventDefault(); });

  // Thread order as it is on screen, rotations included.
  const visibleOrder = () => {
    const out = [];
    (function walk(i) { out.push(i); if (!nodes[i].collapsed) for (const k of ordered(i)) walk(k); })(0);
    return out;
  };
  addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
    const order = visibleOrder();
    const cur = selected ?? -1;
    const at = order.indexOf(cur);
    if (e.key === "g") { graph ? exitGraph(false) : enterGraph(); return; }
    if (graph && (e.key === "Home" || e.key === "h")) { e.preventDefault(); graphHome(); return; }
    if (graph && (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "1")) { graphZoom(e.key === "-" ? 1.3 : e.key === "1" ? 0 : 1 / 1.3); return; }
    if ((e.key === "]" || e.key === "[") && selected > 0) { rotate(selected, e.key === "]" ? 1 : -1); return; }
    if (graph && level !== null && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); stepLevel(e.key === "ArrowDown" ? 1 : -1); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const k = e.key === "ArrowDown" ? Math.min(order.length - 1, at + 1) : Math.max(0, at - 1);
      select(order[k]);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const tops = ordered(0); // as on screen
      const t = cur > 0 ? topLevelOf(cur) : null;
      const ti = t === null ? -1 : tops.indexOf(t);
      if (e.key === "ArrowRight") select(tops[Math.min(tops.length - 1, ti + 1)]);
      else select(cur > 0 && cur !== t ? t : tops[Math.max(0, ti - 1)]);
    } else if (e.key === "Escape") select(null);
    else if (e.key === "/") { e.preventDefault(); searchInput.focus(); searchInput.select(); }
    else if (e.key === "Home" || e.key === "h") { e.preventDefault(); home(); }
    else if (e.key === "t") graph ? exitGraph(true) : top();
    else if (e.key === "1") zoomButton(1);
    else if (e.key === "+" || e.key === "=") zoomButton(view.s * 1.25);
    else if (e.key === "-") zoomButton(view.s / 1.25);
  });
  // In the graph the zoom buttons move the camera; 100% goes to reading distance.
  function graphZoom(f) {
    const full = focal() * GS; // 100%: cards at the middle at their real size
    camAnim = { from: { ...cam }, to: { ...cam, dist: f ? Math.min(homeDist * 2.5, Math.max(120, cam.dist * f)) : full }, t0: performance.now(), ms: 300 };
    loop();
  }
  $(".hn2d-graph").addEventListener("click", () => (graph ? exitGraph(false) : enterGraph()));
  $(".hn2d-home").addEventListener("click", () => (graph ? graphHome() : home()));
  $(".hn2d-top").addEventListener("click", () => (graph ? exitGraph(true) : top()));
  $(".hn2d-in").addEventListener("click", () => (graph ? graphZoom(1 / 1.3) : zoomButton(view.s * 1.25)));
  $(".hn2d-out").addEventListener("click", () => (graph ? graphZoom(1.3) : zoomButton(view.s / 1.25)));
  $(".hn2d-zoom").addEventListener("click", () => (graph ? graphZoom(0) : zoomButton(1)));
  addEventListener("resize", resize);

  // ---- Start ----
  langBar.hidden = !root.querySelector(".hn2d-card .tr");
  lang = (() => { try { return localStorage.getItem("hn2d-lang"); } catch { return null; } })() === "zh" ? "zh" : "en";
  root.dataset.lang = lang;
  for (const b of langBar.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  measure();
  layout();
  for (const n of nodes) { n.x = n.tx; n.y = n.ty; }
  resize();
  // Fonts can change card heights after the first layout.
  document.fonts?.ready.then(() => { measure(); layout(); animateTo(); });

  return { root };
}
