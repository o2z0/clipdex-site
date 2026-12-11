// スクショの場面の表。render.mjs (Node) と shot.html (ブラウザ) の両方が読む。純データ。
// size は CSS px (DPR 2 で撮るので画像は 2 倍)。capture は照合に使う実機の素材
// (~/Downloads/_ScreenShot/Clipdex/1.3/<lang>/)。
export const SHOTS = {
  A: {
    mode: "bare", lang: "ja", theme: "dark", size: [1280, 860], capture: "A-history-dark.png",
    part: "main", view: { page: "clipboard", tab: "history", query: "", tokens: [], added: [], pasted: [], selected: [], popover: false },
  },
  B: {
    mode: "bare", lang: "ja", theme: "dark", size: [1280, 860], capture: "B-all-dark.png",
    part: "main", view: { page: "clipboard", tab: "all", query: "", tokens: [], added: [], pasted: [], selected: [], popover: false },
  },
  C: {
    mode: "bare", lang: "ja", theme: "light", size: [1280, 860], capture: "C-teikei-light.png",
    part: "main", view: { page: "clipboard", tab: "g0", query: "", tokens: [], added: [], pasted: [], selected: [], popover: false },
  },
  // D は token「今日」+「ありがとう」の横断検索に、フィルタの一覧が重なった版。窓の外 (x 1280〜1425) は透明
  D: {
    mode: "bare", lang: "ja", theme: "dark", size: [1425, 860], capture: "D-search-popover-dark.png",
    part: "main", view: { page: "clipboard", tab: "all", query: "ありがとう", tokens: [{ axis: "date", value: "today" }], added: [], pasted: [], selected: [], popover: true },
  },
  F: {
    mode: "bare", lang: "ja", theme: "dark", size: [1280, 860], capture: "F-report-dark.png",
    part: "main", view: { page: "report", tab: "history", query: "", tokens: [], added: [], pasted: [], selected: [], popover: false },
  },
};
