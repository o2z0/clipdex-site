// 窓の下の中央に一瞬出る通知 (ActionHUD.swift)。FEATURES では ⌘Z で削除を取り消したときだけ出す:
// 削除そのものは HUD を出さない (deleteSnippets は showHUD を呼ばない、AppCoordinator.swift:1295-1305)。
// 取り消しの文言は "Undo: \(label)"、label は削除のコマンド名 "Delete" (AppCoordinator.swift:1561-1565、
// Localizable.xcstrings の "Undo: %@")。表示の長さ (2.2 秒、AppCoordinator.swift:116) は台本が決める。
import { el, text } from "./main-window.js";

const MESSAGES = { "undo-delete": (ui) => ui["Undo: %@"].replace("%@", ui["Delete"]) };

/** @returns {string | null} */
export function hudText(ui, hud) {
  return hud ? MESSAGES[hud](ui) : null;
}

// カードの中に置く (ClipPageView.swift:370-375 の overlay(alignment: .bottom))。view.hud = "undo-delete" | null
export function mountHud(card, ui) {
  const hud = el("div", "cdx-hud", { "data-demo": "hud" });
  card.append(hud);
  let shown = null;
  function update(view) {
    const msg = view.page === "clipboard" ? hudText(ui, view.hud ?? null) : null;
    if (msg !== shown) { shown = msg; hud.replaceChildren(text(msg ?? "")); }
    hud.hidden = !msg;
  }
  return { el: hud, update };
}
