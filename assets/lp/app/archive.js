// ペースト記録のページ (フル版だけ)。寸法と色はコード (de4b36fc) から写し、実機との照合はしない
// (spec「精度を課す範囲」)。並びは ArchiveSearchView.swift:22-44:
//   検索窓 → フィルタの帯 (期間・種類 / アプリ) → 罫線 → 一覧 | 詳細 (幅 360) → 罫線 → 下の帯 (高さ 42)
import { el, text, icon, format } from "./main-window.js";

// 一覧のアプリのアイコン (16pt)。クリップのカードの地で切ったもの → 無ければチップの地のもの → 無ければ出さない (ArchiveResultRow.swift: nil なら省く)
const ROW_ICON = new Set(["com.apple.Safari", "com.apple.dt.Xcode", "com.apple.finder", "com.apple.mail", "com.figma.Desktop", "com.tinyspeck.slackmacgap"]);
const CHIP_ICON = new Set(["com.apple.Notes", "com.apple.Safari", "com.apple.dt.Xcode", "com.apple.finder", "com.apple.mail", "com.figma.Desktop", "com.microsoft.VSCode", "com.tinyspeck.slackmacgap", "notion.id"]);
const TEXTEDIT = "com.apple.TextEdit";

// 偽デスクトップのエディタ (TextEdit の代わり、ロゴは出さない) は書類の線画のタイル
function docTile(size) {
  const t = el("span", "cdx-arch-doc", { "aria-hidden": "true" });
  t.style.width = t.style.height = `${size}px`;
  t.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2.5h6.5L15 6v11.5H5z"/><path d="M11.5 2.5V6H15"/></svg>';
  return t;
}
function appIcon(app, size, place) {
  if (app === TEXTEDIT) return docTile(size);
  const name = place === "chip" ? (CHIP_ICON.has(app) ? `chip-app-${app}` : null) : (ROW_ICON.has(app) ? `app-${app}` : CHIP_ICON.has(app) ? `chip-app-${app}` : null);
  if (!name) return null;
  const i = el("img", "", { src: icon(name), alt: "", draggable: "false" });
  i.style.width = i.style.height = `${size}px`;
  return i;
}

// 相対時刻 (RelativeTimeFormatter.swift)
function relative(ui, at, now) {
  const sec = Math.max(0, (Date.parse(now) - Date.parse(at)) / 1000);
  if (sec < 60) return ui["Just now"];
  if (sec < 3600) return format(ui["%lld min ago"], Math.floor(sec / 60));
  if (sec < 86400) return format(ui["%lld hr ago"], Math.floor(sec / 3600));
  if (sec < 172800) return ui["Yesterday"];
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// 一致した所を太字 + 地 (ArchiveResultRow.swift: clipdexSearchHighlight)
function highlighted(str, query) {
  const node = el("div", "cdx-arch-snippet");
  if (!query) { node.append(text(str)); return node; }
  const lower = str.toLowerCase(), q = query.toLowerCase();
  let at = 0;
  for (let i = lower.indexOf(q); i !== -1; i = lower.indexOf(q, i + q.length)) {
    if (i > at) node.append(text(str.slice(at, i)));
    node.append(el("mark", "", { text: str.slice(i, i + q.length) }));
    at = i + q.length;
  }
  if (at < str.length) node.append(text(str.slice(at)));
  return node;
}

const TYPE_KEY = { code: "Code", number: "Number", natural: "Natural Language" };   // URL は訳さない (ArchiveFilterBar.swift)

export function mountArchive(card, data, lang) {
  const ui = data.ui;
  const root = el("div", "cdx-archive");
  const search = el("div", "cdx-arch-search", { "data-demo": "archive-search" });
  const glass = el("img", "cdx-arch-glass", { src: icon("search"), alt: "", draggable: "false" });
  const query = el("div", "cdx-arch-query", { "data-placeholder": ui["Search"] });
  const clear = el("img", "cdx-arch-clear", { src: icon("clear"), alt: "", draggable: "false" });
  search.append(glass, query, clear);

  const filters = el("div", "cdx-arch-filters");
  const row1 = el("div", "cdx-arch-chips");
  const chip = (label, selected) => el("div", "cdx-chip", { "aria-selected": String(selected), text: label });
  row1.append(chip(ui["All Time"], true), chip(ui["Today"], false), chip(ui["This Week"], false), chip(ui["This Month"], false),
    el("div", "cdx-tab-divider"), chip(ui["Code"], false), chip("URL", false), chip(ui["Number"], false), chip(ui["Natural Language"], false));
  const row2 = el("div", "cdx-arch-chips cdx-arch-apps");
  filters.append(row1, row2);

  const list = el("div", "cdx-arch-list");
  const detail = el("div", "cdx-arch-detail");
  const foot = el("div", "cdx-arch-foot");
  const total = el("span");
  foot.append(el("span", "", { text: ui["Recording"] }), total);
  root.append(search, filters, el("div", "cdx-arch-rule cdx-arch-rule--top"), list, el("div", "cdx-arch-vrule"), detail,
    el("div", "cdx-arch-rule cdx-arch-rule--bottom"), foot);
  card.append(root);

  const appName = (app) => (app === TEXTEDIT ? (lang === "ja" ? "テキストエディット" : "TextEdit") : data.apps[app] ?? app);
  const stamp = (at) => new Date(at).toLocaleString(lang === "ja" ? "ja-JP" : "en-US", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit",
  });

  // view = 統合窓の view (pasted: 今の台本で貼ったもの、新しい順 / query / selected)
  function update(view) {
    const records = [...(view.pasted ?? []).map((p) => ({ ...p, type: "natural" })), ...data.pastes];
    const q = (view.query ?? "").trim();
    const hits = q ? records.filter((r) => r.text.toLowerCase().includes(q.toLowerCase())) : records;

    query.replaceChildren(text(view.query ?? ""));
    if (view.archiveFocus) query.append(el("span", "cdx-caret"));
    search.dataset.focus = String(Boolean(view.archiveFocus));
    clear.hidden = !q;

    // アプリのチップ: 記録にあるアプリを件数の多い順、数は今の一致件数 (0 は薄く。ArchiveFilterBar.swift)
    const totals = new Map();
    for (const r of records) totals.set(r.app, (totals.get(r.app) ?? 0) + 1);
    const apps = [...totals.keys()].sort((a, b) => totals.get(b) - totals.get(a)).slice(0, 9);
    row2.replaceChildren(...apps.map((app) => {
      const n = hits.filter((r) => r.app === app).length;
      const c = el("div", "cdx-chip cdx-arch-app", { "aria-selected": "false" });
      if (!n) c.dataset.zero = "";
      const i = appIcon(app, 14, "chip");
      if (i) c.append(i);
      c.append(el("span", "cdx-arch-app-name", { text: appName(app) }), el("span", "cdx-arch-app-count", { text: String(n) }));
      return c;
    }));

    // 一覧 (見えている分だけ)
    list.replaceChildren(...hits.slice(0, 7).map((r, i) => {
      const row = el("div", "cdx-clip cdx-arch-row", { "data-demo": `archive-row-${i}`, "aria-selected": String((view.selected ?? []).includes(i)) });
      const meta = el("div", "cdx-arch-meta");
      const ic = appIcon(r.app, 16, "row");
      if (ic) meta.append(ic);
      meta.append(el("span", "", { text: `${appName(r.app)} · ${relative(ui, r.at, data.now)}` }));
      row.append(meta, highlighted(r.text, q));
      return row;
    }));

    // 詳細 (ArchiveDetailPanel.swift)
    const sel = (view.selected ?? [])[0];
    const r = sel === undefined ? null : hits[sel];
    detail.replaceChildren();
    if (!r) {
      detail.append(el("div", "cdx-arch-none", { text: ui["Select a Result to View Details"] }));
    } else {
      const head = el("div", "cdx-arch-dhead");
      const name = el("div", "cdx-arch-dname");
      const ic = appIcon(r.app, 16, "row");
      if (ic) name.append(ic);
      name.append(el("span", "", { text: appName(r.app) }));
      const chars = [...r.text].length;
      head.append(name, el("div", "cdx-arch-dmeta", { text: [stamp(r.at), (r.type === "url" ? "URL" : ui[TYPE_KEY[r.type]]), format(ui["%lld characters"], chars)].join(" · ") }));
      const body = el("div", "cdx-arch-dbody", { text: r.text });
      const buttons = el("div", "cdx-arch-dfoot");
      buttons.append(el("span", "cdx-arch-btn cdx-arch-btn--danger", { text: ui["Delete"] }), el("span", "cdx-arch-btn", { text: ui["Copy Text"] }));
      detail.append(head, el("div", "cdx-arch-rule"), body, buttons);
    }
    total.replaceChildren(text(format(ui["All %lld Items"], records.length)));
  }

  return { el: root, update };
}
