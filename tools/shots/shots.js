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

// 入口の実演の偽デスクトップ。1280×720 の space。中身は shot.html の deskView が組む
// (ブラウザで 2 か所コピー → エディタで ⇧⌘V → ピッカーが出た瞬間)
SHOTS.desk = { mode: "bare", lang: "ja", size: [1280, 720], part: "desk", edition: "mas" };
SHOTS["desk-en"] = { ...SHOTS.desk, lang: "en" };
// JS なしのときの入口の静止画 (assets/hero-poster*.jpg の元)。実演を reduced の場面 (still) で止めた絵
SHOTS["hero-mas"] = { mode: "bare", lang: "ja", size: [1280, 720], part: "hero", edition: "mas" };
SHOTS["hero-mas-en"] = { ...SHOTS["hero-mas"], lang: "en" };
SHOTS["hero-mas-filter"] = { ...SHOTS["hero-mas"], seek: { before: "still", by: 0.9 } };   // 確認用: 「今日」を押した直後 (一覧が開いている)
SHOTS["hero-mas-filter-en"] = { ...SHOTS["hero-mas-filter"], lang: "en" };
// フル版の入口 (still = Paste Stack の途中)。確認用に 選ぶだけで貼った直後 (at 秒) と最後 (ペースト記録) も
SHOTS["hero-full"] = { ...SHOTS["hero-mas"], edition: "full" };
SHOTS["hero-full-en"] = { ...SHOTS["hero-full"], lang: "en" };
SHOTS["hero-full-pick"] = { ...SHOTS["hero-full"], seek: { before: "stack", by: 0.6 } };
SHOTS["hero-full-end"] = { ...SHOTS["hero-full"], seek: "end" };
SHOTS["hero-full-end-en"] = { ...SHOTS["hero-full-end"], lang: "en" };

// JS なしの FEATURES の静止画 (assets/features-poster*.jpg / full-features-poster*.jpg の元)。各版の 1 章目の最初のフレーム。
// ページの版に従う (App Store 版は MAS_HAS_1_3 の今の値 = 公開中の 1.1 の絵)。App Store のスクショ (上の A〜F) は常に 1.3
SHOTS["features-mas-ja"] = { mode: "bare", lang: "ja", size: [1280, 720], part: "features", edition: "mas" };
SHOTS["features-mas-en"] = { ...SHOTS["features-mas-ja"], lang: "en" };
SHOTS["features-full-ja"] = { ...SHOTS["features-mas-ja"], edition: "full" };
SHOTS["features-full-en"] = { ...SHOTS["features-full-ja"], lang: "en" };

// 英語の場面 = 同じ場面を en で。素材は en/ (C だけ名前が違う)、検索語は thanks
const EN_CAPTURE = { C: "C-templates-light.png" };
SHOTS["E-en"] = { ...SHOTS.E, lang: "en", view: { tab: "all", hover: 2, preview: "car-002" } };
for (const id of ["A", "B", "C", "D", "F"]) {
  const s = SHOTS[id];
  SHOTS[`${id}-en`] = { ...s, lang: "en", capture: EN_CAPTURE[id] ?? s.capture, view: { ...s.view, ...(id === "D" ? { query: "thanks", caret: true, selected: [0] } : {}) } };
}

// App Store の構成画像 (2880×1800)。構図・キャプションは v1.1 と同じ (1.3 の runbook L3)。
// 窓の位置は v1.1 の .ai の配置から。scale は v1.1 と同じ (窓の中の文字が v1.1 と同じ大きさになる。Masa 2026-12-11)。
// 1.3 の窓は 1280pt と v1.1 (1040pt) より広いので、そのぶん右と下がキャンバスの端で切れる
// width はキャプションの送りの合計 (.ai の字詰め込み、CSS px)。windows の shot は bare の場面 (en は -en を自動で引く)
const COMPOSE = {
  "01-hero": {
    hero: true,
    caption: { ja: { text: "ちょうどいいクリップボード", width: 467.8 }, en: { text: "Clipboard, just right.", width: 388.85 } },
    windows: [{ shot: "A", x: 720.6, y: 66.7, scale: 0.8681 }],   // 窓と文字の塊の中心を y 440 (まん中より少し上) に揃える (Masa 2026-12-11)
  },
  "02-history": {
    label: "COPY & PASTE",
    caption: { ja: { text: "コピーしたものを、あとから探してすぐ貼れる", width: 856.25 }, en: { text: "Find what you copied. Paste it again in a second.", width: 916.2 } },
    windows: [{ shot: "A", x: 80, y: 250, scale: 1 }],
  },
  "03-registered": {
    label: "STOCK",
    caption: { ja: { text: "よく使う文章や画像・動画を、グループごとに整理", width: 933.85 }, en: { text: "Keep your go-to text, images, and videos — sorted into groups.", width: 1198.15 } },
    windows: [{ shot: "B", x: -53.65, y: 250.7, scale: 0.9549 }, { shot: "C", x: 507.65, y: 409.95, scale: 0.9549 }],
  },
  "04-search": {
    label: "SEARCH",
    caption: { ja: { text: "履歴と登録したものを、横断して検索", width: 706.7 }, en: { text: "Search history and saved items, all at once.", width: 808.85 } },
    windows: [{ shot: "D", x: 7.5, y: 250, scale: 1 }],                 // 窓 + 一覧の張り出しで 1425 幅、中央に
  },
  "05-picker": {
    label: "QUICK",
    caption: { ja: { text: "ショートカットキーで呼び出して、すぐに貼れる", width: 860.1 }, en: { text: "Summon it with a shortcut. Paste right away.", width: 833.95 } },
    windows: [{ shot: "B", x: 142.35, y: 335.2, scale: 0.9549 }, { shot: "E", x: 950, y: 250.7, scale: 0.7949 }], // ピッカーは v1.1 と中心の x を揃える
  },
  "06-report": {
    label: "REPORT",
    caption: { ja: { text: "コピーの傾向を、期間ごとに確認できる", width: 746.4 }, en: { text: "See your copy habits, period by period.", width: 738.6 } },
    windows: [{ shot: "F", x: 80, y: 250, scale: 1 }],
  },
};
for (const [name, c] of Object.entries(COMPOSE)) {
  for (const lang of ["ja", "en"]) {
    SHOTS[lang === "ja" ? name : `${name}-en`] = { ...c, mode: "compose", lang, size: [1440, 900], file: name };
  }
}
