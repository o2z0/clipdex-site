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
  // E はピッカー (すべて) に car-002 のプレビューが重なった版。ja は car-002 が選択中、en はホバー中 (素材の状態の差)
  E: {
    mode: "bare", lang: "ja", theme: "dark", size: [380, 520], capture: "E-picker-dark.png",
    part: "picker", view: { tab: "all", selected: [2], preview: "car-002" },
  },
  F: {
    mode: "bare", lang: "ja", theme: "dark", size: [1280, 860], capture: "F-report-dark.png",
    part: "main", view: { page: "report", tab: "history", query: "", tokens: [], added: [], pasted: [], selected: [], popover: false },
  },
};

// 英語の場面 = 同じ場面を en で。素材は en/ (C だけ名前が違う)、検索語は thanks
const EN_CAPTURE = { C: "C-templates-light.png" };
SHOTS["E-en"] = { ...SHOTS.E, lang: "en", view: { tab: "all", hover: 2, preview: "car-002" } };
for (const id of ["A", "B", "C", "D", "F"]) {
  const s = SHOTS[id];
  SHOTS[`${id}-en`] = { ...s, lang: "en", capture: EN_CAPTURE[id] ?? s.capture, view: { ...s.view, ...(id === "D" ? { query: "thanks", caret: true, selected: [0] } : {}) } };
}
