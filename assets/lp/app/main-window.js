// ClipDex の統合窓。mount で骨組みを作り、update(view) で中身を描き直す。時計は持たない。
import { DATA } from "./data.js";
import { visibleRows } from "./model.js";

const ICONS = new URL("./icons/", import.meta.url);
const icon = (name) => new URL(`${name}.png`, ICONS).href;

// 和文の連なり。Chrome はヒラギノのかなにカーニングをかけるが、AppKit の .HiraKakuInterface はかけない
// (すべて @13pt: Chrome 35.05 / CoreText 36.01、font-kerning: none で 36.00。2026-12-11 実測)。
// 英字 (SF) のカーニングは残したいので、和文の連なりだけを span.cdx-ja に分ける。
const JA = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]+/g;
export function text(str) {
  const frag = document.createDocumentFragment();
  let at = 0;
  for (const m of str.matchAll(JA)) {
    if (m.index > at) frag.append(str.slice(at, m.index));
    const span = document.createElement("span");
    span.className = "cdx-ja";
    span.textContent = m[0];
    frag.append(span);
    at = m.index + m[0].length;
  }
  if (at < str.length) frag.append(str.slice(at));
  return frag;
}

function el(tag, className, attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") node.append(text(v));
    else node.setAttribute(k, v);
  }
  return node;
}

function img(className, name) {
  return el("img", className, { src: icon(name), alt: "", draggable: "false" });
}

// 色見本になる文字列 (ColorSwatch.swift:21-46 の #hex と rgb()/hsl() の形だけ。# 無しの hex は Figma 由来のときだけ)
const SWATCH = /^(#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgba?|hsla?)\([^)]*\))$/i;
function swatchColor(text, app) {
  const t = text.trim().replace(/;$/, "").replace(/^["'](.*)["']$/, "$1");
  if (t.length > 64 || t.includes("\n")) return null;
  if (SWATCH.test(t)) return t;
  if (/^[0-9a-f]{6}$/i.test(t) && app === "com.figma.Desktop") return `#${t}`;
  return null;
}

// 文字列を一致箇所で <mark> に分ける
function withHits(node, str, ranges = []) {
  let at = 0;
  for (const [s, e] of ranges) {
    if (s > at) node.append(text(str.slice(at, s)));
    node.append(el("mark", "", { text: str.slice(s, e) }));
    at = e;
  }
  if (at < str.length) node.append(text(str.slice(at)));
  return node;
}

function clipBody(row) {
  const body = el("div", "cdx-clip-body");
  if (row.image) {
    const square = el("div", "cdx-square");
    square.append(img("cdx-thumb", row.image.thumb.replace(/\.png$/, "")));
    const col = el("div");
    col.append(el("div", "cdx-square-title", { text: row.title }), el("div", "cdx-square-sub", { text: row.sub }));
    square.append(col);
    body.append(square);
    return body;
  }
  const color = swatchColor(row.title, row.app);
  if (color) {
    const sw = el("div", "cdx-swatch", { text: row.title.trim() });
    sw.style.background = `linear-gradient(${color}, ${color}), var(--cdx-card)`;
    sw.style.color = "#fff";
    body.append(sw);
    return body;
  }
  const url = /^https?:\/\/([^/\s]+)(\/\S*)?$/.exec(row.title.trim());
  if (url) {
    const square = el("div", "cdx-square");
    const tile = el("div", "cdx-tile");
    tile.append(img("", "link"));
    const col = el("div");
    col.append(el("div", "cdx-square-title", { text: url[1] }));
    if (url[2] && url[2] !== "/") col.append(el("div", "cdx-square-sub", { text: url[2] }));
    square.append(tile, col);
    body.append(square);
    return body;
  }
  body.append(withHits(el("div", "cdx-clip-text"), row.title, row.hitField === "title" ? row.hit : []));
  return body;
}

function clipCard(row, index) {
  const card = el("div", "cdx-clip", { "data-demo": `row-${index}` });
  const head = el("div", "cdx-clip-head");
  head.append(img("cdx-clip-app", `app-${row.app}`), el("span", "cdx-clip-name", { text: row.appName }), el("span", "cdx-clip-time", { text: row.meta }));
  card.append(head, clipBody(row));
  if (index < 9) card.append(el("div", "cdx-badge", { text: String(index + 1) }));
  return card;
}

export function mountMainWindow(parent, { lang = "ja", theme = "dark" } = {}) {
  const data = DATA[lang];
  const ui = data.ui;
  const root = el("div", "cdx", { "data-theme": theme, lang });

  root.append(img("cdx-abs cdx-traffic", "traffic"), img("cdx-abs cdx-sidebar-toggle", "sidebar-toggle"), img("cdx-abs cdx-logo", "logo"));
  const nav = (row, iconName, label) => {
    const item = el("div", "cdx-abs cdx-nav", { "data-row": row, "data-demo": `nav-${row}` });
    if (row !== "settings") item.append(el("div", "cdx-nav-fill"));
    item.append(img("cdx-nav-icon", iconName), el("span", "cdx-nav-label", { text: label }));
    return item;
  };
  const navClipboard = nav("0", "nav-clipboard", ui["Clipboard"]);
  const navReport = nav("1", "nav-report", ui["Reports"]);
  root.append(navClipboard, navReport, el("div", "cdx-abs cdx-side-rule"), nav("settings", "nav-settings", ui["Settings"]));

  const card = el("div", "cdx-abs cdx-card");
  const search = el("div", "cdx-search", { "data-demo": "search" });
  const searchText = el("div", "cdx-search-text", { "data-placeholder": ui["Search"] });
  search.append(img("cdx-search-icon", "search"), searchText, img("cdx-search-filter", "filter"));
  const tabs = el("div", "cdx-tabs");
  const list = el("div", "cdx-list");
  const rows = el("div", "cdx-rows");
  list.append(rows);
  card.append(search, tabs, el("div", "cdx-band-rule"), list);
  root.append(card);
  parent.append(root);

  function renderTabs(view) {
    tabs.replaceChildren();
    const chip = (id, label, withIcon) => {
      const c = el("div", "cdx-chip", { "aria-selected": String(view.tab === id), "data-demo": `tab-${id}` });
      if (withIcon) c.append(img("cdx-chip-icon", "clock"));
      c.append(text(label));
      return c;
    };
    tabs.append(chip("history", ui["History"], true), el("div", "cdx-tab-divider"), chip("all", ui["All"]));
    for (const g of data.groups) tabs.append(chip(g.id, g.name));
    tabs.append(img("cdx-tab-plus", "plus"));
  }

  function update(view) {
    for (const [item, page] of [[navClipboard, "clipboard"], [navReport, "report"]]) {
      if (view.page === page) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
      item.querySelector(".cdx-nav-fill").hidden = view.page !== page;
    }
    searchText.replaceChildren(text(view.query ?? ""));
    renderTabs(view);
    const list = visibleRows(data, view);
    // 見えている行だけ描く (リストの高さ 707 − 上 20 を 120 で割って切り上げ = 6)
    rows.replaceChildren(...list.slice(0, 6).map((row, i) => clipCard(row, i)));
    root.dataset.scene = `${view.page}:${view.tab}`;
  }

  return { el: root, update };
}
