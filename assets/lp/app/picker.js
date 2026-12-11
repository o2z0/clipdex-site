// ⇧⌘V のピッカー (ClipHistoryScene.swift)。380×520、地は不透明の #181818 (material はやめた)。
// 寸法は 12-08 の素材 E の実測と HEAD のコード。カードは統合窓と同じ ClipCardMetrics で、左右の余白だけ 12。
import { DATA } from "./data.js";
import { visibleRows } from "./model.js";
import { el, text, icon, themed, snippetCard, clipCard, formatBytes } from "./main-window.js";

export function mountPicker(parent, { lang = "ja", theme = "dark" } = {}) {
  const data = DATA[lang];
  const ui = data.ui;
  const root = el("div", "cdx cdx-picker", { "data-theme": theme, lang });
  const pic = (className, name) => {
    const i = el("img", className, { alt: "", draggable: "false" });
    i.src = icon(themed(name, theme));
    return i;
  };

  const tabs = el("div", "cdx-picker-tabs");
  const list = el("div", "cdx-picker-list");
  const rows = el("div", "cdx-rows");
  list.append(rows);
  const footer = el("div", "cdx-picker-footer");
  // キーヒント (PickerKeyHintFooter.swift)。380 幅に収まるのは前の 3 つ (⌫ と ←→ は幅で落ちる)
  for (const [key, label] of [["↵", ui["Copy & Switch Back"]], ["esc", ui["Close"]], ["⌘C", ui["Copy"]]]) {
    const hint = el("div", "cdx-hint");
    hint.append(el("span", "cdx-keycap", { text: key }), el("span", "cdx-hint-label", { text: label }));
    footer.append(hint);
  }
  const preview = el("div", "cdx-preview", { "data-demo": "preview" });
  root.append(pic("cdx-picker-close", "picker-close"), tabs, el("div", "cdx-picker-rule"), list, footer, preview, el("div", "cdx-picker-border"));
  parent.append(root);

  function update(view) {
    tabs.replaceChildren();
    const chip = (id, label, withIcon) => {
      const c = el("div", "cdx-chip", { "aria-selected": String(view.tab === id) });
      if (withIcon) c.append(pic("cdx-chip-icon", view.tab === id ? "clock" : "clock-off"));
      c.append(el("span", "", { text: label }));
      return c;
    };
    tabs.append(chip("history", ui["History"], true), el("div", "cdx-tab-divider"), chip("all", ui["All"]));
    for (const g of data.groups) tabs.append(chip(g.id, g.name));
    tabs.append(pic("cdx-tab-plus", "plus"));

    const opts = (i) => ({ selected: (view.selected ?? []).includes(i), hover: view.hover === i });
    const list = visibleRows(data, { tab: view.tab, added: view.added ?? [] });
    rows.replaceChildren(...list.slice(0, 4).map((row, i) => (row.kind === "snippet" ? snippetCard(row, i, opts(i)) : clipCard(row, i, opts(i)))));

    // プレビュー (HoverPreviewCard.swift)。題の行は「名前 · 種類 · 寸法 · 容量」を " · " でつなぐ
    preview.hidden = !view.preview;
    if (view.preview) {
      const a = data.snippets.find((x) => x.image?.title === view.preview).image;
      const frame = el("div", "cdx-preview-frame");
      frame.append(pic("", `preview-${a.title}`));
      preview.replaceChildren(el("div", "cdx-preview-title", { text: [a.title, ui["Image"], `${a.w} × ${a.h}`, formatBytes(a.bytes)].join(" · ") }), frame);
    }
    root.dataset.scene = `picker:${view.tab}`;
  }

  return { el: root, update };
}
