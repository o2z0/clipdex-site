// ClipDex の統合窓。mount で骨組みを作り、update(view) で中身を描き直す。時計は持たない。
import { DATA } from "./data.js";
import { visibleRows, searchSections, filterApps, capBand } from "./model.js";
import { reportHeader, reportBody, setReportPeriod } from "./report.js";
import { mountArchive } from "./archive.js";
import { mountMenu } from "./menu.js";
import { mountHud } from "./hud.js";

const ICONS = new URL("./icons/", import.meta.url);
export const icon = (name) => new URL(`${name}.png`, ICONS).href;
// 窓まわりのアイコンは地ごと切り出してあるので、ライトでは -light の版に差し替える (tools/app/cut-icons.sh)
const CHROME = /^(traffic|sidebar-toggle|logo|nav-|search|filter|plus|clock)/;
export const themed = (name, theme) => (theme === "light" && CHROME.test(name) ? `${name}-light` : name);

// 和文の連なり。Chrome はヒラギノのかなにカーニングをかけるが、AppKit の .HiraKakuInterface はかけない
// (すべて @13pt: Chrome 35.05 / CoreText 36.01、font-kerning: none で 36.00。2026-12-11 実測)。
// 英字 (SF) のカーニングは残したいので、和文の連なりだけを span.cdx-ja に分ける。
const JA = /[\u25A0-\u25FF\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]+/g;          // ◯ (U+25EF) などの図形も和文の書体で描く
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

export function el(tag, className, attrs = {}) {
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

// ByteCountFormatter (.file = 1000 進、KB / MB / GB) の見え方 (SnippetRow.swift:180-188)
export function formatBytes(bytes) {
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  if (bytes < 1e9) return `${+(bytes / 1e6).toFixed(1)} MB`;
  return `${+(bytes / 1e9).toFixed(2)} GB`;
}

// xcstrings の書式 (%lld / %1$lld) を順に埋める
export function format(str, ...args) {
  let i = 0;
  return str.replace(/%(?:(\d+)\$)?lld/g, (_, n) => String(args[n ? Number(n) - 1 : i++]));
}

// 登録したものの行 (SnippetRow.swift)。ヘッダーは題だけ (アイコンと時刻は無い)、本文の右は番号バッジ分 40 空ける
export function snippetCard(row, index, { badge = true, selected = false, hover = false } = {}) {
  const card = el("div", "cdx-clip cdx-snippet", { "data-demo": `row-${index}`, "aria-selected": String(selected) });
  if (hover) card.dataset.hover = "";
  const head = el("div", "cdx-clip-head");
  head.append(el("span", "cdx-snippet-title", { text: row.title }));
  const body = el("div", "cdx-clip-body");
  if (row.image) {
    const a = row.image;
    const square = el("div", "cdx-square");
    square.append(img("cdx-thumb", a.thumb.replace(/\.png$/, "")));
    const col = el("div");
    col.append(
      el("div", "cdx-square-title", { text: a.title }),
      el("div", "cdx-square-sub", { text: `${a.w} \u00d7 ${a.h}` }),
      el("div", "cdx-square-detail", { text: `${formatBytes(a.bytes)} \u00b7 ${a.type}` }),
    );
    square.append(col);
    body.append(square);
  } else {
    body.append(withHits(el("div", `cdx-clip-text${badge ? " cdx-snippet-text" : ""}`), row.sub, row.hitField === "sub" ? row.hit : []));
  }
  card.append(head, body);
  if (badge && index < 9) card.append(el("div", "cdx-badge", { text: String(index + 1) }));
  return card;
}

export function clipCard(row, index, { badge = true, selected = false, hover = false } = {}) {
  const card = el("div", "cdx-clip", { "data-demo": `row-${index}`, "aria-selected": String(selected) });
  if (hover) card.dataset.hover = "";
  const head = el("div", "cdx-clip-head");
  head.append(img("cdx-clip-app", `app-${row.app}`), el("span", "cdx-clip-name", { text: row.appName }), el("span", "cdx-clip-time", { text: row.meta }));
  card.append(head, clipBody(row));
  if (badge && index < 9) card.append(el("div", "cdx-badge", { text: String(index + 1) }));
  return card;
}

// edition: "full" はサイドバーにペースト記録 (クリップボード → ペースト記録 → レポート、MainPage.swift:12) とそのページを足す
// badges: 行の番号バッジ (1〜9) を出すか。既定は出す (スクショは 1.3 の絵)。ページの入口は版の定数で決めて渡す
// tier: "free" | "pro"。上限の帯の上限が変わる (Free テキスト 10 / 素材 5、Pro 300 / 300)。入口は Free、FEATURES は Pro
//   (実機の Free はレポートを直近 7 日に絞るので、期間で数字が変わる FEATURES のレポートは Pro の絵。レポートの集計は tier に依らない)
// daily: レポートの集計を差し替える (FEATURES は古い日付を足した features/data.js の FEATURE_DAILY を渡す)。省略時は app/data.js
//
// update(view) の欄 (無い欄は入口と同じ絵):
//   page / tab / query / caret / tokens / popover / added / selected … 入口の欄
//   addedSnippets: [{ group, text, app }] 履歴から登録した行 (古い順)。全体とそのグループの先頭に出る (model.js snippetList)
//   removed: [key] 削除して消えている登録。key は DATA[lang].snippets の添字。選択の移り先は model.js selectionAfterDelete
//   menu: { row, items?, open, hover, at? } | null 右クリックのメニュー (menu.js)
//   hud: "undo-delete" | null ⌘Z で取り消したときの HUD (hud.js)
//   period: "today" | "week" | "last4" | "month" | "year" レポートの期間 (既定 "week")
export function mountMainWindow(parent, { lang = "ja", theme = "dark", edition = "mas", badges = true, tier = "free", daily = null } = {}) {
  const data = daily ? { ...DATA[lang], daily } : DATA[lang];
  const ui = data.ui;
  const root = el("div", "cdx", { "data-theme": theme, lang });

  const pic = (className, name) => img(className, themed(name, theme));
  root.append(pic("cdx-abs cdx-traffic", "traffic"), pic("cdx-abs cdx-sidebar-toggle", "sidebar-toggle"), pic("cdx-abs cdx-logo", "logo"));
  const nav = (row, iconName, label) => {
    const item = el("div", "cdx-abs cdx-nav", { "data-row": row, "data-demo": `nav-${iconName.replace(/^nav-/, "")}` });
    if (row !== "settings") item.append(el("div", "cdx-nav-fill"));
    item.append(pic("cdx-nav-icon", iconName), el("span", "cdx-nav-label", { text: label }));
    return item;
  };
  const navClipboard = nav("0", "nav-clipboard", ui["Clipboard"]);
  const full = edition === "full";
  const navArchive = full ? nav("1", "nav-archive", ui["Paste Records"]) : null;
  const navReport = nav(full ? "2" : "1", "nav-report", ui["Reports"]);
  root.append(navClipboard, ...(navArchive ? [navArchive] : []), navReport, el("div", "cdx-abs cdx-side-rule"), nav("settings", "nav-settings", ui["Settings"]));

  const card = el("div", "cdx-abs cdx-card");
  const search = el("div", "cdx-search", { "data-demo": "search" });
  const searchText = el("div", "cdx-search-text", { "data-placeholder": ui["Search"] });
  const tokenBox = el("div", "cdx-token-box");
  const filterIcon = pic("cdx-search-filter", "filter");
  const searchLine = el("div", "cdx-search-line");                         // token と入力の文字を左から並べる (TokenSearchField の HStack)
  searchLine.append(tokenBox, searchText);
  search.append(pic("cdx-search-icon", "search"), searchLine, pic("cdx-search-clear", "clear"), filterIcon);
  const tabs = el("div", "cdx-tabs");
  const list = el("div", "cdx-list");
  const rows = el("div", "cdx-rows");
  list.append(rows);
  // 上限の帯 (CapStatusFooter.swift)。履歴タブ以外で出る。数と上限・警告色は model.js の capBand (tier で上限が変わる)
  const cap = el("div", "cdx-cap");
  const capItem = ({ key, n, limit, warn }) => {
    const c = el("span", "", { text: format(ui[key], n, limit) });
    if (warn) c.dataset.warn = "";                                           // 残り 2 件以下は警告色 (CapStatusLine.swift:123-127)
    return c;
  };
  // 件数は登録・削除で変わるので update で描き直す (変わったときだけ)
  let shownCap = null;
  function renderCap(view) {
    const [textItem, mediaItem] = capBand(data, view, tier);
    const key = `${textItem.n}/${mediaItem.n}`;
    if (key === shownCap) return;
    shownCap = key;
    cap.replaceChildren(capItem(textItem), el("span", "", { text: "\u00b7" }), capItem(mediaItem));
  }
  renderCap({});
  const fab = el("div", "cdx-fab", { "data-demo": "fab" });                  // 右下の＋ (ClipPageView.swift:505-523)
  const reportHead = reportHeader(ui, icon);
  let report = reportBody(data, lang, { edition });
  let shownPeriod = "week";
  card.append(search, tabs, el("div", "cdx-band-rule"), list, cap, fab, reportHead, report);
  const archive = full ? mountArchive(card, data, lang) : null;
  const hud = mountHud(card, ui);
  const popover = el("div", "cdx-pop", { "data-demo": "filter-popover" });
  let shownPopKey = null;
  root.append(popover);
  root.append(card);
  const menu = mountMenu(root, { ui, groups: data.groups, edition });
  parent.append(root);

  // 検索窓の token (TokenSearchField.swift:66-102)。日付の「今日」だけ使う
  function tokenChip(t) {
    const chip = el("div", "cdx-token", { "data-demo": `token-${t.axis}` });
    const label = t.axis === "date" ? ui["Today"] : t.axis === "app" ? data.apps[t.value] : data.groups.find((g) => g.id === t.value)?.name;
    chip.append(pic("cdx-token-icon", "tok-cal"), el("span", "cdx-token-label", { text: label }), pic("cdx-token-x", "tok-x"));
    return chip;
  }

  // フィルタの一覧 (SearchFilterPopover.swift)。アプリ・グループ・日付の 3 節、3 列
  function filterSections(view) {
    const on = (axis, value) => (view.tokens ?? []).some((t) => t.axis === axis && t.value === value);
    const chip = (iconName, width, label, selected, demo) => {
      const c = el("div", "cdx-pop-chip", { "aria-selected": String(selected), "data-demo": demo });
      const i = pic("", iconName);
      i.style.width = `${width}px`;
      c.append(i, el("span", "", { text: label }));
      return c;
    };
    const section = (title, chips) => {
      const sec = el("div", "cdx-pop-sec");
      const grid = el("div", "cdx-pop-grid");
      grid.append(...chips);
      sec.append(el("div", "cdx-pop-label", { text: title }), grid);
      return sec;
    };
    const fa = filterApps(data);
    const apps = fa.apps.map((a) => chip(`chip-app-${a.bundle}`, 14, a.name, on("app", a.bundle), `filter-app-${a.bundle}`));
    if (fa.more) apps.push(chip("chip-more", 14, ui["Show More"], false, "filter-more"));
    const groups = data.groups.map((g) => chip("chip-folder", 17, g.name, on("group", g.id), `filter-group-${g.id}`));
    groups.push(chip("chip-tray", 17, ui["Ungrouped"], on("group", null), "filter-group-none"));
    const dates = [["today", "Today"], ["yesterday", "Yesterday"], ["thisWeek", "This Week"], ["lastWeek", "Last Week"], ["last30", "Last 30 Days"]]
      .map(([value, key]) => chip(on("date", value) ? "chip-cal-on" : "chip-cal", 15, ui[key], on("date", value), `filter-date-${value}`));
    return [el("div", "cdx-pop-arrow"), section(ui["Apps"], apps), section(ui["Groups"], groups), section(ui["Date"], dates)];
  }

  function renderTabs(view) {
    tabs.replaceChildren();
    const chip = (id, label, withIcon) => {
      const c = el("div", "cdx-chip", { "aria-selected": String(view.tab === id), "data-demo": `tab-${id}` });
      if (withIcon) c.append(pic("cdx-chip-icon", view.tab === id ? "clock" : "clock-off"));
      c.append(el("span", "", { text: label }));                            // flex の中で空白が消えないように包む (report.js も同じ)
      return c;
    };
    tabs.append(chip("history", ui["History"], true), el("div", "cdx-tab-divider"), chip("all", ui["All"]));
    for (const g of data.groups) tabs.append(chip(g.id, g.name));
    tabs.append(pic("cdx-tab-plus", "plus"));
  }

  function update(view) {
    const NAV_ICON = { clipboard: ["nav-clipboard", "nav-clipboard-off"], report: ["nav-report-on", "nav-report"], archive: ["nav-archive-on", "nav-archive"] };
    for (const [item, page] of [[navClipboard, "clipboard"], [navArchive, "archive"], [navReport, "report"]]) {
      if (!item) continue;
      const on = view.page === page;
      if (on) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
      item.querySelector(".cdx-nav-fill").hidden = !on;
      // アイコンは下地ごと切り出してあるので、選択の有無で差し替える
      const base = NAV_ICON[page][on ? 0 : 1];
      item.querySelector(".cdx-nav-icon").src = icon(themed(base, theme));
    }
    root.dataset.page = view.page;
    if (archive) archive.update(view);
    const tokens = view.tokens ?? [];
    const searching = view.page === "clipboard" && Boolean(view.query || tokens.length);
    root.dataset.searching = String(searching);
    searchText.replaceChildren(text(view.query ?? ""));
    if (view.caret) searchText.append(el("span", "cdx-caret"));
    tokenBox.replaceChildren(...tokens.map((t) => tokenChip(t)));
    filterIcon.src = icon(themed(tokens.length ? "filter-on" : "filter", theme));
    filterIcon.style.right = tokens.length ? "12px" : "";                     // filter-on は 2pt 左から切り出してある
    // フィルタの一覧が開いている間は窓が key でなくなり、信号は灰色になる (素材 D)
    root.querySelector(".cdx-traffic").src = icon(themed(view.popover ? "traffic-inactive" : "traffic", theme));
    renderTabs(view);
    if (searching) {
      // 横断検索: タブに関係なく 履歴 と 登録したもの の 2 節 (CrossSearchTable.swift)。番号バッジは無い
      const s = searchSections(data, view);
      const out = [];
      for (const [key, list, card] of [["Clipboard History (%lld)", s.history, clipCard], ["Saved Items (%lld)", s.saved, snippetCard]]) {
        if (!list.length) continue;
        out.push(el("div", "cdx-section-head", { text: format(ui[key], list.length) }));
        const base = key.startsWith("Clipboard") ? 0 : s.history.length;   // 選択は 2 節を通した行の番号
        list.forEach((row, i) => out.push(card(row, i, { badge: false, selected: (view.selected ?? []).includes(base + i) })));
      }
      rows.replaceChildren(...out);
      menu.update(view, "text");
    } else {
      const list = visibleRows(data, view);
      // 見えている行だけ描く (リストの高さ 707 − 上 20 を 120 で割って切り上げ = 6)
      const sel = (i) => ({ badge: badges, selected: (view.selected ?? []).includes(i) });
      rows.replaceChildren(...list.slice(0, 6).map((row, i) => (row.kind === "snippet" ? snippetCard(row, i, sel(i)) : clipCard(row, i, sel(i)))));
      menu.update(view, list[view.menu?.row ?? 0]?.image ? "image" : "text");
    }
    renderCap(view);
    hud.update(view);
    const period = view.period ?? "week";
    if (period !== shownPeriod) {
      shownPeriod = period;
      const next = reportBody(data, lang, { period, edition });
      report.replaceWith(next);
      report = next;
      setReportPeriod(reportHead, period);
    }
    // 一覧は閉じていても中身を作っておき visibility で隠す (台本の的「今日」を測れるように)。作り直すのは token が変わったときだけ
    popover.style.visibility = view.popover ? "" : "hidden";
    const popKey = JSON.stringify(view.tokens ?? []);
    if (popKey !== shownPopKey) { shownPopKey = popKey; popover.replaceChildren(...filterSections(view)); }
    root.dataset.saved = String(view.page === "clipboard" && view.tab !== "history");
    root.dataset.scene = `${view.page}:${view.tab}`;
  }

  return { el: root, update };
}
