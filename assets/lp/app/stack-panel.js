// Paste Stack のパネル (フル版だけ)。260×240 の浮かぶ窓 (PasteStackPanel.swift:9)。
// 寸法と色はコード (de4b36fc) から写し、実機との照合はしない (spec「精度を課す範囲」: 実機素材が無い)。
//   見出し: 「Paste Stack」+ 残りの件数 (PasteStackPanelView.swift:21-38)
//   一覧: 貼ったものは消え、残りに 1 から番号。次に貼るものだけ明るく地を敷く (:44-90)
//   下の帯: 状態の行 + 順序の反転 (:95-114)
import { DATA } from "./data.js";
import { el, text } from "./main-window.js";

export function mountStackPanel(parent, { lang = "ja", theme = "dark" } = {}) {
  const ui = DATA[lang].ui;
  const root = el("div", "cdx cdx-stack", { "data-theme": theme, lang });
  const head = el("div", "cdx-stack-head");
  const count = el("span", "cdx-stack-count");
  head.append(el("span", "cdx-stack-title", { text: ui["Paste Stack"] }), count);
  const list = el("div", "cdx-stack-list");
  const status = el("span", "cdx-stack-status");
  const reverse = el("span", "cdx-stack-reverse", { title: ui["Reverse order"] });
  reverse.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5"/></svg>';   // arrow.up.arrow.down の近似 (自作の線画)
  const foot = el("div", "cdx-stack-foot");
  foot.append(status, reverse);
  // 閉じるボタンだけ (titled + closable の NSPanel、見出しの左 46 = 16 + 14 + 16 がその分。DesignTokens.swift:49)。
  // パネルは nonactivating で key にならないので灰色
  root.append(el("div", "cdx-stack-close"), head, el("div", "cdx-stack-rule"), list, el("div", "cdx-stack-rule"), foot);
  parent.append(root);

  // view = { items: string[], next: number, collecting?: boolean }
  function update(view) {
    const rest = view.items.slice(view.next);
    const lines = stackLines(ui, view);
    count.textContent = String(rest.length);
    list.replaceChildren();
    if (!rest.length) {
      list.append(el("div", "cdx-stack-empty", { text: lines.empty }));
    } else {
      rest.forEach((item, i) => {
        const row = el("div", "cdx-stack-row", { "data-next": String(i === 0) });
        row.append(el("span", "cdx-stack-no", { text: String(i + 1) }), el("span", "cdx-stack-text", { text: item }));
        list.append(row);
      });
    }
    status.replaceChildren();
    if (lines.status) status.append(text(lines.status));
    root.dataset.scene = `stack:${view.next}/${view.items.length}`;
  }

  return { el: root, update };
}

// 空の一覧の文言と下の状態の行 (DOM に依らない。view.collecting = 集めて積む)。
//   選んで積む: 1 件でも貼ったら「次: … · 残り N」、貼り終えたら「すべて貼り付けました」(PasteStackController.swift:236-253)
//   集めて積む: 積んだ時点で先頭が pasteboard に載るので貼る前から「次: …」、尽きたら完了にせず「コピーすると積まれます」
//   (PasteStackPanelView.swift:49-51、PasteStackController.swift:89-99,183,214)
export function stackLines(ui, view) {
  const rest = view.items.slice(view.next);
  const waiting = ui["Copy items to add them"];
  const nextLine = () => ui["Next: %@ · %lld left"].replace("%@", rest[0]).replace("%lld", String(rest.length));
  if (view.collecting) {
    return rest.length ? { empty: null, status: nextLine() } : { empty: waiting, status: waiting };
  }
  const done = ui["All items pasted"];
  return {
    empty: rest.length ? null : done,
    status: view.next > 0 ? (rest.length ? nextLine() : done) : null,
  };
}
