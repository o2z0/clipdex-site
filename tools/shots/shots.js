// スクショの場面の表。render.mjs (Node) と shot.html (ブラウザ) の両方が読む。純データ。
// size は CSS px (DPR 2 で撮るので画像は 2 倍)。capture は照合に使う実機の素材
// (~/Downloads/_ScreenShot/Clipdex/1.3/<lang>/)。
export const SHOTS = {
  A: {
    mode: "bare", lang: "ja", theme: "dark", size: [1280, 860], capture: "A-history-dark.png",
    part: "main", view: { page: "clipboard", tab: "history", query: "", tokens: [], added: [], pasted: [], selected: [], popover: false },
  },
};
