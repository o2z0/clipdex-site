// フル版の入口の実演の台本と、t 秒目の画面 (viewAtFull)。見せるのは フル版にしか無い 3 つ:
//   1. 選ぶだけで貼る (自動ペースト: ↵ でそのまま直前のアプリに貼られる。⌘V は押さない)
//   2. Paste Stack (複数選んで ⇧↵ → パネルに積まれ、貼り先で ⌘V を押すたびに 1 件ずつ)
//   3. ペースト記録 (貼ったものの記録を検索する)
// 積む順は「コピーした順」(履歴の表示は新しい順なので反転、PasteStackSelection.swift:6-11)。
import { progress } from "../puppet/script.js";
import { fieldsFor } from "./desktop.js";

export const TARGET_FULL = {
  name: '[data-demo="browser-name"]',
  change: '[data-demo="browser-change"]',
  date: '[data-demo="browser-date"]',
  os: '[data-demo="browser-os"]',
  caret: '[data-demo="caret"]',
  pickRow0: '[data-demo="picker"] .cdx-rows > :nth-child(1)',
  pickRow2: '[data-demo="picker"] .cdx-rows > :nth-child(3)',
  archiveNav: '[data-demo="main"] [data-demo="nav-archive"]',
  archiveSearch: '[data-demo="main"] [data-demo="archive-search"]',
  archiveRow: '[data-demo="main"] [data-demo="archive-row-0"]',
};
const T = TARGET_FULL;

// ペースト記録で探す語 (貼った「変更点」に当たる)
export const QUERY_FULL = { ja: "タグ", en: "tags" };

// コピーの一手: 欄をなぞって ⌘C
const copy = (key) => [
  { move: T[key], at: [0, 0.5] },
  { drag: T[key], at: [1, 0.5], as: `sel-${key}` },
  { wait: 0.2 },
  { wait: 0.6, as: `key-copy-${key}` },
];

// 秒は素案 (Masa が動くものを見て決める)
const steps = [
  { mark: "autopaste" },
  ...copy("name"),
  { wait: 0.3 },
  { click: T.caret, at: [0.5, 0.5], track: true, guess: [700, 160], as: "focus-editor" },   // track: 本文が増えるとキャレットが動く
  { wait: 0.3 },
  { wait: 0.8, as: "key-summon" },
  { wait: 0.3 },
  { click: T.pickRow0, at: [0.45, 0.45], as: "pick" },
  { wait: 0.25 },
  { wait: 0.7, as: "key-enter" },
  { wait: 1.2 },

  { mark: "stack" },
  ...copy("change"),
  ...copy("date"),
  ...copy("os"),
  { wait: 0.3 },
  { click: T.caret, at: [0.5, 0.5], track: true, guess: [700, 160], as: "focus-editor2" },
  { wait: 0.3 },
  { wait: 0.8, as: "key-summon2" },
  { wait: 0.3 },
  { click: T.pickRow0, at: [0.45, 0.45], as: "pick-a" },
  { wait: 0.2 },
  { click: T.pickRow2, at: [0.45, 0.45], as: "pick-b" },
  { wait: 0.3 },
  { wait: 0.8, as: "key-stack" },
  { wait: 0.6 },
  { wait: 0.6, as: "key-paste1" },
  { wait: 0.5 },
  { wait: 0.6, as: "key-paste2" },
  { wait: 0.3 },
  { mark: "still" },
  { wait: 0.4 },
  { wait: 0.6, as: "key-paste3" },
  { wait: 0.8 },
  { wait: 0.6, as: "key-esc" },
  { wait: 0.5 },

  { mark: "archive" },
  { wait: 0.9, as: "zoom" },
  { click: T.archiveNav, at: [0.5, 0.5], track: true, guess: [200, 190], as: "archive-click" },
  { wait: 0.4 },
  { click: T.archiveSearch, at: [0.3, 0.5], track: true, guess: [420, 120], as: "archive-focus" },
  { type: QUERY_FULL.ja, into: "archive", cps: 6 },
  { wait: 0.5 },
  { click: T.archiveRow, at: [0.4, 0.5], track: true, guess: [420, 260], as: "record-click" },
  { wait: 3.0 },
];

export const SCRIPT_FULL = {
  steps,
  chapters: [
    { label: { ja: "選ぶだけで貼る", en: "Pick & paste" }, at: "autopaste" },
    { label: { ja: "Paste Stack", en: "Paste Stack" }, at: "stack" },
    { label: { ja: "ペースト記録", en: "Paste records" }, at: "archive" },
  ],
};

export function stepsFullFor(lang) {
  return steps.map((s) => (s.into === "archive" ? { ...s, type: QUERY_FULL[lang] } : s));
}

const KEY = {
  "key-copy-name": "⌘C", "key-copy-change": "⌘C", "key-copy-date": "⌘C", "key-copy-os": "⌘C",
  "key-summon": "⇧⌘V", "key-summon2": "⇧⌘V", "key-enter": "↵", "pick-b": "⇧",
  "key-stack": "⇧↵", "key-paste1": "⌘V", "key-paste2": "⌘V", "key-paste3": "⌘V", "key-esc": "esc",
};

const after = (t, range, lag = 0) => Array.isArray(range) && t >= range[0] + lag;
const within = (t, range) => Array.isArray(range) && t >= range[0] && t < range[1];
const pressed = (t, range) => Array.isArray(range) && t >= range[1] - 0.22;
function dragProgress(t, range) {
  if (!Array.isArray(range)) return 0;
  return progress(t, [range[0] + 0.12, range[1] - 0.1]);
}

export function mainZoomAtFull(t, api) {
  return progress(t, api?.span("zoom") ?? null);
}

export function viewAtFull(state, api, data) {
  const t = state.t ?? 0;
  const span = (name) => api?.span(name) ?? null;
  const fields = fieldsFor(data.text, "full");
  const value = Object.fromEntries(fields.map((f) => [f.key, f.value]));
  const TEXTEDIT = "com.apple.TextEdit";

  // コピー: ⌘C の瞬間に Safari から履歴へ
  const added = [];
  for (const key of ["name", "change", "date", "os"]) {
    if (after(t, span(`key-copy-${key}`), 0.15)) added.push({ app: "com.apple.Safari", text: value[key], at: data.now });   // コピーした順 (visibleRows が新しい順に並べ直す)
  }
  let selection = null;
  for (const key of ["name", "change", "date", "os"]) {
    const r = span(`sel-${key}`);
    if (after(t, r)) selection = { field: key, to: Math.round(dragProgress(t, r) * value[key].length) };
  }

  // 貼ったもの (新しい順) とエディタの本文
  const pasted = [];
  let editorText = data.text.draft;
  const paste = (text) => {
    editorText += editorText === data.text.draft ? text : `\n${text}`;
    pasted.unshift({ app: TEXTEDIT, text, at: data.now });
  };
  const autopasted = after(t, span("key-enter"), 0.15);
  if (autopasted) paste(value.name);

  // Paste Stack: ⇧↵ で 3 件 (コピーした順)。⌘V のたびに next が進む。esc で閉じる
  const stackItems = [value.change, value.date, value.os];
  let stack = null;
  if (after(t, span("key-stack"), 0.15) && !after(t, span("key-esc"), 0.15)) {
    let next = 0;
    for (let i = 1; i <= 3; i++) if (after(t, span(`key-paste${i}`), 0.15)) next = i;
    stack = { items: stackItems, next, collecting: false };
  }
  for (let i = 1; i <= 3; i++) if (after(t, span(`key-paste${i}`), 0.15)) paste(stackItems[i - 1]);

  // 前に出ている窓 (起きた順に上書き)
  const summon1 = after(t, span("key-summon"), 0.15) && !autopasted;
  const stacked = after(t, span("key-stack"), 0.15);
  const summon2 = after(t, span("key-summon2"), 0.15) && !stacked;
  let front = "browser";
  if (pressed(t, span("focus-editor"))) front = "editor";
  if (summon1) front = "picker";
  if (autopasted) front = "editor";
  if (after(t, span("sel-change"))) front = "browser";          // ブラウザで次の欄をなぞり始めた
  if (pressed(t, span("focus-editor2"))) front = "editor";
  if (summon2) front = "picker";
  if (stacked) front = "editor";                                   // ⇧↵ でピッカーが閉じ、直前のアプリへ
  const zoom = mainZoomAtFull(t, api);
  if (zoom > 0) front = "main";

  let keys = null;
  for (const [name, label] of Object.entries(KEY)) if (within(t, span(name))) keys = label;

  // ピッカー: 1 回目は 1 行、2 回目はクリック + ⇧クリックで 3 行
  let picker = null;
  if (front === "picker") {
    let selected = [];
    if (summon1 && pressed(t, span("pick"))) selected = [0];
    if (summon2 && pressed(t, span("pick-a"))) selected = [0];
    if (summon2 && pressed(t, span("pick-b"))) selected = [0, 1, 2];
    picker = { tab: "history", added, selected, hover: 0, edition: "full" };
  }

  const archiveOn = pressed(t, span("archive-click"));
  const main = {
    page: archiveOn ? "archive" : "clipboard",
    tab: "history",
    query: archiveOn ? (state.typed?.archive ?? "") : "",
    tokens: [],
    added,
    pasted,
    selected: archiveOn && pressed(t, span("record-click")) ? [0] : [],
    archiveFocus: archiveOn && pressed(t, span("archive-focus")) && !pressed(t, span("record-click")),
    popover: false,
    period: "week",
  };

  return {
    scene: state.scene ?? "autopaste",
    front,
    browser: { selection },
    editor: { text: editorText, caret: front === "editor" || front === "picker" },
    keys,
    mainZoom: zoom,
    main,
    picker,
    stack,
  };
}
