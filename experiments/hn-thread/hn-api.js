// Load a live Hacker News thread from the public APIs into the same tree that
// hn-parse.js builds from a saved page, so the viewer can show either.
//
//   const thread = await fetchThread("https://news.ycombinator.com/item?id=8863");
//
// The whole tree (text, authors, times) comes from the Algolia HN API in one
// request. Algolia lists replies oldest first, so the order HN shows them in
// is taken from the official HN API (Firebase), whose `kids` are ranked: one
// request for the story, plus one for each comment with two or more replies.
// Nothing is stored; the comments are only read in the visitor's browser.

import { clean } from "./hn-parse.js";

const ALGOLIA = "https://hn.algolia.com/api/v1/items/";
const FIREBASE = "https://hacker-news.firebaseio.com/v0/item/";

// "8863", "item?id=8863" or a full news.ycombinator.com URL -> 8863
export function itemId(input) {
  const s = String(input ?? "").trim();
  const m = s.match(/[?&]id=(\d+)/) || s.match(/^(\d+)$/);
  return m ? Number(m[1]) : null;
}

async function json(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

// HN-style relative time: "3 hours ago", "on Apr 4, 2007".
function age(seconds) {
  const s = Date.now() / 1000 - seconds;
  for (const [unit, n] of [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]]) {
    const v = Math.floor(s / n);
    if (v >= 1) return `${v} ${unit}${v > 1 ? "s" : ""} ago`;
  }
  return "just now";
}

// Algolia's text is HN's comment markup (paragraphs, links, <i>, <pre><code>).
function markup(html) {
  if (!html) return null;
  return clean(new DOMParser().parseFromString(`<div>${html}</div>`, "text/html").body.firstChild);
}

// Run fn over items with at most `limit` requests in flight.
async function pool(items, limit, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

export async function fetchThread(input, onProgress = () => {}) {
  const id = itemId(input);
  if (!id) throw new Error("That doesn't look like a Hacker News item link or id.");

  onProgress("Loading the thread…");
  const root = await json(ALGOLIA + id);
  if (root.type !== "story" && root.type !== "poll" && root.type !== "job") {
    throw new Error(`Item ${id} is a ${root.type}, not a story. Open the story it belongs to.`);
  }

  // Ranked reply order from the official API, for every item with 2+ replies.
  const order = new Map();
  const needsOrder = [];
  (function collect(n) {
    if ((n.children?.length ?? 0) >= 2) needsOrder.push(n.id);
    n.children?.forEach(collect);
  })(root);
  let done = 0;
  await pool(needsOrder, 16, async (itemIdToRank) => {
    try {
      const item = await json(`${FIREBASE}${itemIdToRank}.json`);
      order.set(itemIdToRank, new Map((item?.kids ?? []).map((k, i) => [k, i])));
    } catch {
      // Keep Algolia's order (oldest first) for this one.
    }
    onProgress(`Ordering replies… ${++done} / ${needsOrder.length}`);
  });
  const ranked = (n) => {
    const rank = order.get(n.id);
    const kids = (n.children ?? []).filter((c) => c.type === "comment");
    return rank ? kids.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)) : kids;
  };

  const story = {
    id: String(root.id),
    title: document.createTextNode(root.title ?? ""),
    url: root.url ?? `https://news.ycombinator.com/item?id=${root.id}`,
    site: root.url ? new URL(root.url).hostname.replace(/^www\./, "") : "",
    score: root.points != null ? `${root.points} points` : "",
    by: root.author ?? "",
    age: age(root.created_at_i),
    text: markup(root.text),
  };

  // Flatten in thread (pre-)order, like the rows of an HN page.
  const comments = [];
  (function walk(n, parent, depth) {
    for (const k of ranked(n)) {
      const c = {
        id: String(k.id),
        depth,
        by: k.author ?? "[deleted]",
        age: age(k.created_at_i),
        text: markup(k.text), // deleted or flagged comments have no text
        parent,
        children: [],
      };
      parent?.children.push(c);
      comments.push(c);
      walk(k, c, depth + 1);
    }
  })(root, null, 0);

  return { story, comments, top: comments.filter((c) => !c.parent) };
}
