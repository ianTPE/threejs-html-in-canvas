// Read a Hacker News item page (the live page, or a saved copy parsed with
// DOMParser) into a plain tree: the story and its comments in thread order.
//
//   const thread = parseThread(document);
//   thread.story     { id, title, url, site, score, by, age, text }
//   thread.comments  [{ id, depth, by, age, text, parent, children }]  (HN order)
//   thread.top       the top-level comments
//
// `title` and `text` are DocumentFragments of cleaned markup: only plain
// formatting tags and http(s) links survive, every other attribute is dropped.
// Translations added by a bilingual translator extension are kept and marked
// with class "tr", so a card can show both.

const KEEP = new Set(["P", "A", "I", "EM", "B", "STRONG", "CODE", "PRE", "BR", "U"]);

export function clean(src) {
  const out = document.createDocumentFragment();
  for (const n of src.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) { out.append(n.data); continue; }
    if (n.nodeType !== Node.ELEMENT_NODE || n.matches(".reply, script, style")) continue;
    const inner = clean(n);
    let el = null;
    if (n.tagName === "SPAN" && /translated-(block|inline)-content/.test(n.className)) {
      el = document.createElement("span");
      el.className = /block/.test(n.className) ? "tr block" : "tr";
    } else if (KEEP.has(n.tagName)) {
      el = document.createElement(n.tagName);
      if (n.tagName === "A") {
        const href = n.getAttribute("href") || "";
        if (/^https?:/i.test(href)) {
          el.href = href;
          el.target = "_blank";
          el.rel = "noopener noreferrer";
        }
      }
    }
    if (el) { el.append(inner); out.append(el); } else out.append(inner); // unknown tags: keep their content
  }
  return out;
}

const text = (el) => el?.textContent.trim() ?? "";

export function parseThread(doc = document) {
  const fat = doc.querySelector(".fatitem");
  const sub = fat?.querySelector(".athing");
  const link = fat?.querySelector(".titleline > a");
  const story = {
    id: sub?.id ?? "",
    title: link ? clean(link) : clean(fat?.querySelector(".titleline") ?? doc.createElement("span")),
    url: link?.href ?? "",
    site: text(fat?.querySelector(".sitestr")),
    score: text(fat?.querySelector(".score")),
    by: text(fat?.querySelector(".subline a[href*='user?id=']")),
    age: text(fat?.querySelector(".subline .age")),
    text: fat?.querySelector(".toptext") ? clean(fat.querySelector(".toptext")) : null,
  };

  const comments = [];
  const stack = [];
  for (const row of doc.querySelectorAll("tr.athing.comtr")) {
    const depth = Number(row.querySelector("td.ind")?.getAttribute("indent") ?? 0);
    const body = row.querySelector(".commtext");
    stack.length = depth;
    const parent = depth > 0 ? stack[depth - 1] ?? null : null;
    const c = {
      id: row.id,
      depth,
      by: text(row.querySelector(".comhead a[href*='user?id=']")) || "[deleted]",
      age: text(row.querySelector(".comhead .age")),
      text: body ? clean(body) : null, // deleted or flagged comments have no text
      parent,
      children: [],
    };
    parent?.children.push(c);
    stack[depth] = c;
    comments.push(c);
  }
  return { story, comments, top: comments.filter((c) => !c.parent) };
}
