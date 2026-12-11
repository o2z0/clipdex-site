// App Store 版の入口の実演の台本と、t 秒目の画面 (viewAtMas)。
// App Store 版の貼り方は「選ぶ → コピーして直前のアプリに戻る → ⌘V は自分で押す」
// (ClipDex の AutoPasteDecision.swift:28 の copyAndReturn)。自動ペースト・Paste Stack・ペースト記録は出さない。
import { progress } from "../puppet/script.js";

// カーソルの行き先 (stage = 偽デスクトップの中から引くセレクタ)
export const TARGET = {
  name: '[data-demo="browser-name"]',
  change: '[data-demo="browser-change"]',
  caret: '[data-demo="caret"]',
  pickRow: '[data-demo="picker"] .cdx-rows > :first-child',
  search: '[data-demo="main"] [data-demo="search"]',
  report: '[data-demo="main"] [data-demo="nav-report"]',
  filter: '[data-demo="main"] .cdx-search-filter',
  today: '[data-demo="main"] [data-demo="filter-date-today"]',
};

// 検索の語 (デモデータの登録「受領連絡」などに当たる。スクショの D と同じ語)
export const QUERY = { ja: "ありがとう", en: "thanks" };

// 秒は素案 (Masa が動くものを見て決める)。as は台本の外の層 (キー・選択・窓の寄り) の区間
const steps = [
  { mark: "copy" },
  { move: TARGET.name, at: [0, 0.5] },
  { drag: TARGET.name, at: [1, 0.5], as: "sel-name" },
  { wait: 0.25 },
  { wait: 0.75, as: "key-copy-name" },
  { move: TARGET.change, at: [0, 0.5] },
  { drag: TARGET.change, at: [1, 0.5], as: "sel-change" },
  { wait: 0.25 },
  { wait: 0.75, as: "key-copy-change" },
  { wait: 0.6 },

  { mark: "summon" },
  { click: TARGET.caret, at: [0.5, 0.5], as: "focus-editor" },
  { wait: 0.35 },
  { wait: 0.8, as: "key-summon" },
  { wait: 0.4 },

  { mark: "paste" },
  { click: TARGET.pickRow, at: [0.45, 0.45], as: "pick" },
  { wait: 0.3 },
  { wait: 0.7, as: "key-enter" },
  { wait: 0.7 },
  { wait: 0.75, as: "key-paste" },
  { wait: 1.4 },

  { mark: "search" },
  { wait: 0.9, as: "zoom" },
  { click: TARGET.search, at: [0.3, 0.5], track: true, guess: [420, 120] },
  { type: QUERY.ja, into: "search", cps: 8 },
  { wait: 0.6 },
  // フィルタの一覧から「今日」を選んで token で絞り込む (素材 D と同じ。一覧は隠れているので track で開いてから測る)
  { click: TARGET.filter, at: [0.5, 0.5], track: true, guess: [1100, 114], as: "filter-open" },
  { wait: 0.5 },
  { click: TARGET.today, at: [0.5, 0.5], track: true, guess: [800, 430], as: "filter-today" },
  { wait: 0.4, as: "filter-close" },
  { wait: 0.6 },
  { mark: "still" },
  { wait: 1.6 },

  { mark: "report" },
  { click: TARGET.report, at: [0.5, 0.5], track: true, guess: [200, 160], as: "report-click" },
  { wait: 3.2 },
];

export const SCRIPT_MAS = {
  steps,
  chapters: [
    { label: { ja: "コピー", en: "Copy" }, at: "copy" },
    { label: { ja: "呼び出す", en: "Summon" }, at: "summon" },
    { label: { ja: "貼る", en: "Paste" }, at: "paste" },
    { label: { ja: "探す", en: "Search" }, at: "search" },
    { label: { ja: "レポート", en: "Report" }, at: "report" },
  ],
};

// 言語ごとの台本 (検索の語だけが違う)
export function stepsFor(lang) {
  return steps.map((s) => (s.into === "search" ? { ...s, type: QUERY[lang] } : s));
}

const KEY = { "key-copy-name": "⌘C", "key-copy-change": "⌘C", "key-summon": "⇧⌘V", "key-enter": "↵", "key-paste": "⌘V" };

// 区間の始めを過ぎたか (区間が引けないとき = 台本が組まれる前は「まだ」)
const after = (t, range, lag = 0) => Array.isArray(range) && t >= range[0] + lag;
const within = (t, range) => Array.isArray(range) && t >= range[0] && t < range[1];
// click の区間で、押した瞬間 (区間の終わりの 0.22 秒前 = down + up) を過ぎたか
const pressed = (t, range) => Array.isArray(range) && t >= range[1] - 0.22;

// drag の区間 [始, 終] のうち、押す (0.12) と離す (0.1) を除いた動きの進み
function dragProgress(t, range) {
  if (!Array.isArray(range)) return 0;
  return progress(t, [range[0] + 0.12, range[1] - 0.1]);
}

// 検索・レポートの場面で統合窓を脇から正面へ寄せる度合い (beforeFrame でも使う: 測る前に窓の位置を合わせる)
export function mainZoomAt(t, api) {
  return progress(t, api?.span("zoom") ?? null);
}

// t 秒目の画面。state = puppet の state、api.span(name) で区間、data = { lang, text, now }
export function viewAtMas(state, api, data) {
  const t = state.t ?? 0;
  const span = (name) => api?.span(name) ?? null;
  const fields = Object.fromEntries(data.text.fields.map((f) => [f.key, f.value]));

  // コピー: ⌘C を押した瞬間 (キーの区間の始め + 0.15) に Safari から履歴の先頭へ
  const added = [];
  for (const key of ["name", "change"]) {
    if (after(t, span(`key-copy-${key}`), 0.15)) added.push({ app: "com.apple.Safari", text: fields[key], at: data.now });
  }

  // ブラウザの選択: 後の欄の drag が始まったらそちらへ移る
  let selection = null;
  for (const key of ["name", "change"]) {
    const r = span(`sel-${key}`);
    if (after(t, r)) selection = { field: key, to: Math.round(dragProgress(t, r) * fields[key].length) };
  }

  // 前に出ている窓
  const summoned = after(t, span("key-summon"), 0.15);
  const returned = after(t, span("key-enter"), 0.15);
  let front = "browser";
  if (pressed(t, span("focus-editor"))) front = "editor";
  if (summoned && !returned) front = "picker";
  const zoom = mainZoomAt(t, api);
  if (zoom > 0) front = "main";

  // 貼る: ↵ で直前のアプリ (エディタ) に戻るだけ。本文が変わるのは自分で ⌘V を押してから
  const pasted = after(t, span("key-paste"), 0.15);
  const editorText = data.text.draft + (pasted ? fields.change : "");

  // 押したキー
  let keys = null;
  for (const [name, label] of Object.entries(KEY)) if (within(t, span(name))) keys = label;

  // 統合窓
  const query = state.typed?.search ?? "";
  const reportOn = pressed(t, span("report-click"));
  const main = {
    page: reportOn ? "report" : "clipboard",
    tab: "history",
    query: reportOn ? "" : query,
    tokens: !reportOn && pressed(t, span("filter-today")) ? [{ axis: "date", value: "today" }] : [],
    added,
    pasted: [],
    selected: [],
    popover: !reportOn && pressed(t, span("filter-open")) && !after(t, span("filter-close"), 0.35),   // 今日を押して少ししたら閉じる
    period: "week",
  };

  const picker = front === "picker"
    ? { tab: "history", added, selected: pressed(t, span("pick")) ? [0] : [], hover: 0 }
    : null;

  return {
    scene: state.scene ?? "copy",
    front,
    browser: { selection },
    editor: { text: editorText, caret: front === "editor" || front === "picker" },
    keys,
    mainZoom: zoom,
    main,
    picker,
    stack: null,
  };
}

