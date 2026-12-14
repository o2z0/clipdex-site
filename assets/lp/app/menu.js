// 履歴の行の右クリックのメニュー (ClipHistoryTable.swift:548-572 の menu(for:))。メニュー自体は macOS の部品で
// アプリのコードに見た目の値が無いので、実機 (macOS 26 のダーク) の見た目に寄せる (1px の照合はしない、spec「制約」)。
// 項目の並び (どれも ClipHistoryTable.swift:556-571):
//   取り出し (ReuseActionCopy.action: App Store 版「コピーして元のアプリへ」/ フル版「貼り付け」)
//   → テキストの行だけ、既定の逆側の書式 (pasteInverseTitle。既定の設定 pasteFormatRich = true (Models.swift:44) なので
//     「書式なし」側 = ReuseActionCopy.actionPlain、ClipHistoryListView.swift:41-43 / canPasteInverseRow :656-660)
//   → コピー → 登録したものに保存 (サブメニュー: 未分類 + グループ名、:582-595) → 区切り → 削除
// フル版で 2 行以上選んでいるときの「順番に貼り付け (N 件)」(:560) は出さない (FEATURES は 1 行で開く)。
import { el } from "./main-window.js";

/**
 * @param {Record<string, string>} ui
 * @param {{ edition?: "mas" | "full", kind?: "text" | "image" }} opts
 * @returns {{ id: string, label?: string, submenu?: boolean }[]}
 */
export function menuItems(ui, { edition = "mas", kind = "text" } = {}) {
  const full = edition === "full";
  const items = [{ id: "paste", label: ui[full ? "Paste" : "Copy & Switch Back"] }];
  if (kind === "text") items.push({ id: "inverse", label: ui[full ? "Paste as Plain Text" : "Copy & Switch Back as Plain Text"] });
  items.push(
    { id: "copy", label: ui["Copy"] },
    { id: "save", label: ui["Save to Saved Items"], submenu: true },
    { id: "sep" },
    { id: "delete", label: ui["Delete"] },
  );
  return items;
}

const CHEVRON = '<svg viewBox="0 0 8 12" width="8" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 1.5 6.5 6 2 10.5"/></svg>';

// 窓 (.cdx) の中に置く。view.menu = { row, items?, open, hover, at? } | null
//   row: 右クリックした行 (見えている一覧の添字)。行の種類 (kind) は呼び出し側が行から決めて渡す
//   items: 出す項目の id の並び (省略時は menuItems のとおり全部)
//   open: 「登録したものに保存」のサブメニューが開いているか
//   hover: 明るくする項目の id ("paste" / "inverse" / "copy" / "save" / "delete" / "group-none" / "group-<グループの id>")
//   at: メニューの左上 = 右クリックした点 (窓の座標)。省略時は行の [0.35, 0.5] の点
// 閉じている間も中身は作っておき visibility で隠す (台本の的を開く前から測れるように)。
export function mountMenu(root, { ui, groups, edition }) {
  const menu = el("div", "cdx-menu", { "data-demo": "menu" });
  root.append(menu);
  let shownKey = null;

  function build(kind, ids) {
    const list = menuItems(ui, { edition, kind }).filter((i) => !ids || ids.includes(i.id));
    const nodes = list.map((item) => {
      if (item.id === "sep") return el("div", "cdx-menu-sep");
      const node = el("div", "cdx-menu-item", { "data-demo": `menu-${item.id}`, "data-id": item.id });
      node.append(el("span", "cdx-menu-label", { text: item.label }));
      if (item.submenu) {
        const chev = el("span", "cdx-menu-chevron");
        chev.innerHTML = CHEVRON;
        const sub = el("div", "cdx-menu cdx-submenu", { "data-demo": "menu-submenu" });
        const subItem = (id, label) => {
          const s = el("div", "cdx-menu-item", { "data-demo": `menu-group-${id}`, "data-id": `group-${id}` });
          s.append(el("span", "cdx-menu-label", { text: label }));
          return s;
        };
        sub.append(subItem("none", ui["Ungrouped"]), ...groups.map((g) => subItem(g.id, g.name)));
        node.append(chev, sub);
      }
      return node;
    });
    menu.replaceChildren(...nodes);
  }

  // kind: 右クリックした行の種類 ("text" | "image")
  function update(view, kind = "text") {
    const m = view.menu ?? null;
    const row = m?.row ?? 0;
    const [x, y] = m?.at ?? [264 + 988 * 0.35, 164 + 120 * row + 56];   // 一覧の左上 (264, 164)、行のピッチ 120、行の高さ 112
    const key = JSON.stringify([kind, m?.items ?? null]);
    if (key !== shownKey) { shownKey = key; build(kind, m?.items); }
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.style.visibility = m ? "" : "hidden";
    const hover = m?.hover ?? null;
    for (const item of menu.querySelectorAll(".cdx-menu-item")) {
      const id = item.dataset.id;
      // サブメニューを開いている間は親の項目も明るいまま (macOS の振る舞い)
      if (id === hover || (id === "save" && m?.open)) item.dataset.hover = "";
      else delete item.dataset.hover;
    }
    const sub = menu.querySelector(".cdx-submenu");
    if (sub) sub.style.visibility = m && m.open ? "" : "hidden";
  }

  return { el: menu, update };
}
