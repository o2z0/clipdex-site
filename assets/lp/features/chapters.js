// FEATURES の章の部品。App Store 版 (script-mas.js) とフル版 (script-full.js) が組み合わせて使う。
// 1 章 = { id, label, steps(lang, opts), view(ctx, v) }。
//   steps: その章の台本 (先頭は { mark: id })。as の名前は台本全体で 1 つだけ (puppet は最初の 1 つしか引かない)
//   view:  章の初めの絵 v (initialView) を、時刻 ctx.t までに章の中で起きたことで書き換える。
// 章は前の章の状態を引き継がない: 章の初めの絵はいつも同じ。章の中の出来事は、その章の区間 (as) しか見ない。
// 的は全部 track: true (描くときに測り直す)。統合窓の位置が章で変わり、メニュー・フィルタの一覧・Finder など
// 組み立て時 (1 章目の絵) には見えないものも的になるため。guess は組み立て時の秒を決めるだけの近似の点。
import { DATA } from "../app/data.js";
import { visibleRows, selectionAfterDelete } from "../app/model.js";
import { LAYOUT, STAGE_TEXT, fieldsFor } from "../hero/desktop.js";
import { QUERY } from "../hero/script-mas.js";
import { formView } from "../hero/features-desk.js";
import { after, within, pressed, arrived, dropped, dragging, dragProgress } from "../demo/timing.js";
import { chapterIndexAt } from "../demo/player.js";

// ---------------------------------------------------------------- 的
const M = (s) => `[data-demo="main"] ${s}`;
const SLACK = "com.tinyspeck.slackmacgap";
export const FEATURE_TARGET = {
  row0: M('[data-demo="row-0"]'),
  row1: M('[data-demo="row-1"]'),
  row2: M('[data-demo="row-2"]'),
  row3: M('[data-demo="row-3"]'),
  row4: M('[data-demo="row-4"]'),
  row5: M('[data-demo="row-5"]'),
  tabAll: M('[data-demo="tab-all"]'),
  tabG0: M('[data-demo="tab-g0"]'),
  tabG1: M('[data-demo="tab-g1"]'),
  tabG2: M('[data-demo="tab-g2"]'),
  menuSave: M('[data-demo="menu-save"]'),
  menuGroupG0: M('[data-demo="menu-group-g0"]'),
  search: M('[data-demo="search"]'),
  filter: M(".cdx-search-filter"),
  filterSlack: M(`[data-demo="filter-app-${SLACK}"]`),
  filterToday: M('[data-demo="filter-date-today"]'),
  navReport: M('[data-demo="nav-report"]'),
  periodWeek: M('[data-demo="period-Weekly"]'),
  periodYear: M('[data-demo="period-This Year"]'),
  editorBody: '[data-demo="editor-body"]',
  caret: '[data-demo="caret"]',
  finderDrop: '[data-demo="finder-drop"]',
  pickRow1: '[data-demo="picker"] .cdx-rows > :nth-child(2)',
  pickRow2: '[data-demo="picker"] .cdx-rows > :nth-child(3)',
  name: '[data-demo="browser-name"]',
  change: '[data-demo="browser-change"]',
  date: '[data-demo="browser-date"]',
  form0: '[data-demo="form-0"]',
  form1: '[data-demo="form-1"]',
  form2: '[data-demo="form-2"]',
  // ここから下はフル版だけ (統合窓にペースト記録がある)
  navArchive: M('[data-demo="nav-archive"]'),
  archiveSearch: M('[data-demo="archive-search"]'),
  archiveRow0: M('[data-demo="archive-row-0"]'),
};
/** フル版のページにしか無い的 (probe はこれを App Store 版で探さない) */
export const FULL_ONLY_TARGETS = ["navArchive", "archiveSearch", "archiveRow0"];
const T = FEATURE_TARGET;
const ROW = [T.row0, T.row1, T.row2, T.row3, T.row4, T.row5];

// ---------------------------------------------------------------- guess の点 (秒を決めるだけ)
const lerp = (a, b, k) => a + (b - a) * k;
// 統合窓の中の点 (窓の座標) → space の点。zoom 0 = 脇、1 = 正面 (desktop.js の LAYOUT)
function inMain(zoom, wx, wy) {
  const a = LAYOUT.mainSide, b = LAYOUT.mainFront;
  const s = lerp(a.scale, b.scale, zoom);
  return [Math.round(lerp(a.x, b.x, zoom) + wx * s), Math.round(lerp(a.y, b.y, zoom) + wy * s)];
}
const rowPt = (zoom, i, fx = 0.45) => inMain(zoom, 264 + 988 * fx, 164 + 120 * i + 56);   // 一覧の左上 (264, 164)、ピッチ 120、高さ 112
const TAB_X = { all: 412, g0: 486, g1: 556, g2: 650 };
const finderPt = () => [LAYOUT.finder.x + LAYOUT.finder.w / 2, LAYOUT.finder.y + LAYOUT.finder.h / 2];
const formPt = (i) => [LAYOUT.form.x + 200, LAYOUT.form.y + 190 + 66 * i];

// 的に行く一手 (track は全部 true)
const go = (kind, key, at, guess, extra = {}) => ({ [kind]: T[key], at, track: true, guess, ...extra });

// ---------------------------------------------------------------- 章の初めの絵
// main は統合窓の update(view) の欄 (main-window.js)。章ごとに必要なところだけ書き換える
function initialView(id) {
  return {
    scene: id,
    front: "main",
    second: null,           // 前の窓のすぐ後ろの窓 (desktop.js。↵ でエディタへ戻ったあとも統合窓を 2 番目に残す)
    browser: { selection: null },
    editor: { text: "", caret: false },
    keys: null,
    mainZoom: 1,
    main: {
      page: "clipboard",
      tab: "history",
      query: "",
      caret: false,
      tokens: [],
      added: [],
      pasted: [],
      selected: [],
      popover: false,
      period: "today",      // レポートは今日から (ReportPageView.swift:8)
      archiveFocus: false,
      addedSnippets: [],
      removed: [],
      menu: null,
      hud: null,
    },
    picker: null,
    stack: null,
    finder: null,
    drag: null,
    form: null,
  };
}

// 押しているキー: 章の表 { 区間の名前: 文言 } のうち、t が中にある区間の文言
function keysAt(ctx, table) {
  let out = null;
  for (const [name, label] of Object.entries(table)) if (within(ctx.t, ctx.span(name))) out = label;
  return out;
}

const fieldValue = (lang, key) => fieldsFor(STAGE_TEXT[lang], "full").find((f) => f.key === key).value;
const safari = (text, now) => ({ app: "com.apple.Safari", text, at: now });
// HUD を出している長さ (AppCoordinator.swift:116 hudDisplayDuration)。キーを押してから 0.15 秒後に出る (after と同じ)
const HUD_SECONDS = 2.2;
// HUD を出している間か: 区間 r の頭 + 0.15 秒から HUD_SECONDS の間
const hudShown = (t, r) => !!r && t >= r[0] + 0.15 && t < r[0] + 0.15 + HUD_SECONDS;

// ---------------------------------------------------------------- 1. 履歴 / 選ぶだけで貼り付け
// 統合窓を正面に、履歴の 2 行を 古い → 新しい の順に ⌘クリック → ⌘ を離して ↵。
// 連結は選んだ順に依らず表示順 = 新しい順 (SelectionJoin.swift:3-12)。
// App Store 版: ↵ = コピーして直前のアプリ (エディタ) へ戻るだけ → ⌘V で貼る (AutoPasteDecision.swift:27-31。
// ⌘ を押したままの ↵ は「コピーだけ」になるので、⌘ は離してから押す)。フル版: ↵ でそのまま貼られる
function selectTwo(prefix, zoom) {
  return [
    { wait: 0.5 },
    go("move", "row1", [0.45, 0.5], rowPt(zoom, 1)),
    { wait: 0.2, as: `${prefix}-cmd` },                                   // ⌘ を押す
    go("click", "row1", [0.45, 0.5], rowPt(zoom, 1), { as: `${prefix}-pick-old` }),
    { wait: 0.3 },
    go("click", "row0", [0.45, 0.5], rowPt(zoom, 0), { as: `${prefix}-pick-new` }),
    { wait: 0.35 },                                                        // ⌘ を離す
    { mark: "still" },                                                     // reduced の止めた絵 (2 行を選んだところ)
    { wait: 0.9 },
  ];
}

function selectTwoView(ctx, v, prefix) {
  const { t } = ctx;
  // 2 回コピーしたあと (古い順に added)。表示は新しい順なので 0 行目 = 製品名、1 行目 = 変更点
  v.main.added = [safari(fieldValue(ctx.lang, "change"), ctx.now), safari(fieldValue(ctx.lang, "name"), ctx.now)];
  const sel = [];
  if (pressed(t, ctx.span(`${prefix}-pick-old`))) sel.push(1);
  if (pressed(t, ctx.span(`${prefix}-pick-new`))) sel.push(0);
  v.main.selected = sel;
  const cmd = ctx.span(`${prefix}-cmd`), last = ctx.span(`${prefix}-pick-new`);
  if (cmd && last && t >= cmd[0] && t < last[1]) v.keys = "⌘";
  // 連結 = 表示順 (新しい順) に改行でつなぐ
  const rows = visibleRows(ctx.D, { tab: "history", added: v.main.added });
  return [...sel].sort((a, b) => a - b).map((i) => rows[i].title).join("\n");
}

export const history = {
  id: "history",
  label: { ja: "履歴", en: "History" },
  steps: () => [
    { mark: "history" },
    ...selectTwo("h", 1),
    { wait: 0.6, as: "key-enter-history" },
    { wait: 0.6 },
    { wait: 0.6, as: "key-paste-history" },
    { wait: 1.6 },
  ],
  view(ctx, v) {
    const joined = selectTwoView(ctx, v, "h");
    const back = after(ctx.t, ctx.span("key-enter-history"), 0.15);
    if (back) { v.front = "editor"; v.second = "main"; }
    // ↵ = コピーして戻るだけなので、アプリは「Copied (⌘V to paste)」の HUD を出す (hud.js)
    if (hudShown(ctx.t, ctx.span("key-enter-history"))) v.main.hud = "copied-return";
    if (after(ctx.t, ctx.span("key-paste-history"), 0.15)) v.editor.text += joined;
    v.keys = keysAt(ctx, { "key-enter-history": "↵", "key-paste-history": "⌘V" }) ?? v.keys;
  },
};

export const autopaste = {
  id: "autopaste",
  label: { ja: "選ぶだけで貼り付け", en: "Paste by picking" },
  steps: () => [
    { mark: "autopaste" },
    ...selectTwo("ap", 1),
    { wait: 0.6, as: "key-autopaste" },
    { wait: 2.0 },
  ],
  view(ctx, v) {
    const joined = selectTwoView(ctx, v, "ap");
    if (after(ctx.t, ctx.span("key-autopaste"), 0.15)) {
      v.front = "editor"; v.second = "main";
      v.editor.text += joined;
    }
    v.keys = keysAt(ctx, { "key-autopaste": "↵" }) ?? v.keys;
  },
};

// ---------------------------------------------------------------- 2. 登録したもの
// 履歴の行 (メールからのコピー) を右クリック → 登録したものに保存 › 定型文 → タブ 定型文 (先頭に今の行、
// AppCoordinator.swift:1151-1175) → コード → 住所・連絡先 → すべて (画像・動画の素材) → 行を選んで ⌫
// (HUD なし、選択は隣へ = RowSelectionSuccessor) → ⌘Z (戻る + 「元に戻す: 削除」の HUD 2.2 秒、AppCoordinator.swift:116,1561-1565)。
// 選択は ID で持つので、戻したあとも移った先の行のまま (ClipPageView.swift:14,842-849)
const SAVED_FROM = 11;              // DATA[lang].clips[11] = メールの文 (定型文に向く)。一覧の外の行なので、コピーし直して先頭に出す
const DELETE_ROW = 3;               // すべてのタブで消す行 (画像の素材 car-002)

export const registered = {
  id: "registered",
  label: { ja: "登録したもの", en: "Saved Items" },
  steps: () => [
    { mark: "registered" },
    { wait: 0.4 },
    go("click", "row0", [0.35, 0.5], rowPt(1, 0, 0.35), { as: "r-rclick" }),   // 右クリック (メニューの左上 = 押した点、menu.js)
    { wait: 0.3 },
    go("move", "menuSave", [0.4, 0.5], inMain(1, 680, 305), { as: "r-to-save" }),
    { wait: 0.4 },
    go("move", "menuGroupG0", [0.4, 0.5], inMain(1, 930, 330), { as: "r-to-group" }),
    go("click", "menuGroupG0", [0.4, 0.5], inMain(1, 930, 330), { as: "r-save" }),
    { wait: 0.5 },
    go("click", "tabG0", [0.5, 0.5], inMain(1, TAB_X.g0, 118), { as: "r-tab-g0" }),
    { wait: 0.9 },
    go("click", "tabG1", [0.5, 0.5], inMain(1, TAB_X.g1, 118), { as: "r-tab-g1" }),
    { wait: 0.45 },
    go("click", "tabG2", [0.5, 0.5], inMain(1, TAB_X.g2, 118), { as: "r-tab-g2" }),
    { wait: 0.45 },
    go("click", "tabAll", [0.5, 0.5], inMain(1, TAB_X.all, 118), { as: "r-tab-all" }),
    { wait: 0.8 },
    go("click", `row${DELETE_ROW}`, [0.45, 0.5], rowPt(1, DELETE_ROW), { as: "r-select" }),
    { wait: 0.4 },
    { wait: 0.6, as: "key-delete" },
    { wait: 0.8 },
    { wait: 0.6, as: "key-undo" },
    { wait: 1.6 },
  ],
  view(ctx, v) {
    const { t, span } = ctx;
    const clip = ctx.D.clips[SAVED_FROM];
    v.main.added = [{ app: clip.app, text: clip.text, at: ctx.now }];
    const saved = arrived(t, span("r-save"));
    if (saved) v.main.addedSnippets = [{ group: "g0", text: clip.text, app: clip.app }];

    // メニュー: 右クリックで開き、グループを選んで離したら閉じる
    if (pressed(t, span("r-rclick")) && !saved) {
      let hover = null;
      if (arrived(t, span("r-to-save"))) hover = "save";
      if (arrived(t, span("r-to-group"))) hover = "group-g0";
      const toSave = span("r-to-save");
      v.main.menu = { row: 0, open: Array.isArray(toSave) && t >= toSave[1] + 0.15, hover };   // サブメニューは少し遅れて開く
    }

    for (const [name, tab] of [["r-tab-g0", "g0"], ["r-tab-g1", "g1"], ["r-tab-g2", "g2"], ["r-tab-all", "all"]]) {
      if (pressed(t, span(name))) v.main.tab = tab;
    }

    // 削除と取り消し
    if (pressed(t, span("r-select"))) {
      const rows = visibleRows(ctx.D, { tab: "all", addedSnippets: v.main.addedSnippets });
      const target = rows[DELETE_ROW];
      v.main.selected = [DELETE_ROW];
      const deleted = after(t, span("key-delete"), 0.15);
      const undone = after(t, span("key-undo"), 0.15);
      if (deleted) {
        const next = selectionAfterDelete(rows.length, [DELETE_ROW]);
        const rest = rows.filter((r) => r.key !== target.key);
        const nextKey = rest[next].key;
        v.main.removed = [target.key];
        v.main.selected = [next];
        if (undone) {
          v.main.removed = [];
          v.main.selected = [rows.findIndex((r) => r.key === nextKey)];
          if (hudShown(t, span("key-undo"))) v.main.hud = "undo-delete";
        }
      }
    }
    v.keys = keysAt(ctx, { "key-delete": "⌫", "key-undo": "⌘Z" });
  },
};

// ---------------------------------------------------------------- 3. ドラッグで渡す
// 統合窓は脇 (エディタと Finder が見える)。履歴の 0 行目 (ブラウザでコピーした変更点) をエディタへ → 本文に入る。
// 画像 → Finder (OH-28、1.3 から App Store 版にも) は files: true のときだけ: chart.png の行を Finder の窓へ → 元の名前で置かれる
export const drag = {
  id: "drag",
  label: { ja: "ドラッグで渡す", en: "Drag & drop" },
  steps: (lang, { files = false } = {}) => {
    const chart = chartRow(lang);
    return [
      { mark: "drag" },
      { wait: 0.5 },
      go("move", "row0", [0.4, 0.5], rowPt(0, 0, 0.4)),
      go("drag", "editorBody", [0.45, 0.35], [930, 170], { as: "d-text" }),
      { wait: 0.9 },
      ...(files ? [
        go("move", `row${chart}`, [0.3, 0.5], rowPt(0, chart, 0.3)),
        go("drag", "finderDrop", [0.5, 0.5], finderPt(), { as: "d-image" }),
        { wait: 1.3 },
      ] : [{ wait: 1.2 }]),
    ];
  },
  view(ctx, v, { files = false } = {}) {
    const { t, span } = ctx;
    v.mainZoom = 0;
    v.main.added = dragAdded(ctx.lang, ctx.now);
    const rows = visibleRows(ctx.D, { tab: "history", added: v.main.added });
    if (files) v.finder = { files: [], highlight: null };

    const text = span("d-text");
    if (after(t, text, 0.12)) v.main.selected = [0];
    if (dragging(t, text)) v.drag = { kind: "text", label: rows[0].title, x: ctx.x, y: ctx.y };
    if (dropped(t, text)) v.editor.text += rows[0].title;

    const image = span("d-image");
    if (files && image) {
      const i = chartRow(ctx.lang);
      const img = rows[i].image;
      if (after(t, image, 0.12)) v.main.selected = [i];
      if (dragging(t, image)) v.drag = { kind: "image", label: img.name, thumb: img.thumb, x: ctx.x, y: ctx.y };
      if (dropped(t, image)) v.finder = { files: [{ name: img.name, thumb: img.thumb }], highlight: img.name };
    }
  },
};
const dragAdded = (lang, now) => [safari(fieldValue(lang, "change"), now)];
// chart.png の行の番号 (データの並びが日英で違う: ja は 3 行目、en は 4 行目)
function chartRow(lang) {
  const rows = visibleRows(DATA[lang], { tab: "history", added: dragAdded(lang, DATA[lang].now) });
  const i = rows.findIndex((r) => r.image?.name === "chart.png");
  if (i < 0 || i >= ROW.length) throw new Error(`chart.png の行が見える範囲に無い (${lang}: ${i})`);
  return i;
}

// ---------------------------------------------------------------- 4. 横断検索
// 語 (入口と同じ語) → 履歴と登録の 2 節 → フィルタの一覧でアプリ (Slack: 語に一致する履歴が日英とも Slack にある) と
// 日付「今日」を重ねる → esc で一覧を閉じる。アプリの条件は登録に当たらないので登録の節が消える (SearchToken.swift:82-85)。
// 一覧はチップを押しても閉じない (SearchFilterPopover の onToggle は token を変えるだけ、ClipPageView.swift:409-417)
export const search = {
  id: "search",
  label: { ja: "横断検索", en: "Search everything" },
  steps: (lang) => [
    { mark: "search" },
    { wait: 0.4 },
    go("click", "search", [0.3, 0.5], inMain(1, 560, 78), { as: "s-focus" }),
    { type: QUERY[lang], into: "features-search", cps: 8 },
    { wait: 0.7 },
    go("click", "filter", [0.5, 0.5], inMain(1, 1234, 78), { as: "s-filter" }),
    { wait: 0.45 },
    go("click", "filterSlack", [0.5, 0.5], inMain(1, 1232, 160), { as: "s-app" }),
    { wait: 0.45 },
    go("click", "filterToday", [0.5, 0.5], inMain(1, 1110, 330), { as: "s-today" }),
    { wait: 0.4 },
    { wait: 0.5, as: "key-esc-filter" },
    { wait: 1.5 },
  ],
  view(ctx, v) {
    const { t, span } = ctx;
    const focus = pressed(t, span("s-focus"));
    v.main.query = focus ? (ctx.typed["features-search"] ?? "") : "";
    const closed = after(t, span("key-esc-filter"), 0.15);
    v.main.popover = pressed(t, span("s-filter")) && !closed;
    v.main.caret = focus && !v.main.popover;
    if (pressed(t, span("s-app"))) v.main.tokens.push({ axis: "app", value: SLACK });
    if (pressed(t, span("s-today"))) v.main.tokens.push({ axis: "date", value: "today" });
    v.keys = keysAt(ctx, { "key-esc-filter": "esc" });
  },
};

// ---------------------------------------------------------------- 5. ⇧⌘V (ピッカー)
// エディタで ⇧⌘V → → で すべて → 画像の行 (car-002) にカーソルを置いてプレビュー → → で 定型文 → 2 番目を取り出す。
// 番号キー (OH-37、QuickPickKey.swift: 2 = 2 番目を単独で取り出す = ↵ と同じ) は numberKeys: true のときだけ。
// 無いときは 2 番目をクリックして ↵。App Store 版はどちらも「コピーして戻る」だけ → ⌘V。フル版はそのまま貼られる
const PICK = 1;   // 定型文の 2 番目
export const picker = {
  id: "picker",
  label: { ja: "⇧⌘V", en: "⇧⌘V" },   // ja / en ともキーだけ (Masa 2026-12-15)
  steps: (lang, { numberKeys = false, autoPaste = false } = {}) => [
    { mark: "picker" },
    { wait: 0.4 },
    go("click", "caret", [0.5, 0.5], [700, 140], { as: "p-focus" }),
    { wait: 0.3 },
    { wait: 0.7, as: "key-summon-picker" },
    { wait: 0.5 },
    { wait: 0.5, as: "key-tab-all" },
    { wait: 0.3 },
    go("move", "pickRow2", [0.45, 0.5], [920, 325], { as: "p-hover" }),
    { wait: 1.3 },
    { wait: 0.5, as: "key-tab-g0" },
    { wait: 0.5 },
    ...(numberKeys
      ? [{ wait: 0.6, as: autoPaste ? "key-num-picker" : "key-enter-picker" }]
      : [
        go("click", "pickRow1", [0.45, 0.5], [920, 250], { as: "p-pick" }),
        { wait: 0.3 },
        { wait: 0.6, as: autoPaste ? "key-return-picker" : "key-enter-picker" },
      ]),
    ...(autoPaste ? [] : [{ wait: 0.6 }, { wait: 0.6, as: "key-paste-picker" }]),
    { wait: 1.3 },
  ],
  view(ctx, v, { numberKeys = false, autoPaste = false } = {}) {
    const { t, span } = ctx;
    v.mainZoom = 0;
    const pick = numberKeys
      ? (autoPaste ? "key-num-picker" : "key-enter-picker")
      : (autoPaste ? "key-return-picker" : "key-enter-picker");
    const focused = pressed(t, span("p-focus"));
    const summoned = after(t, span("key-summon-picker"), 0.15);
    const returned = after(t, span(pick), 0.15);
    if (focused) v.front = "editor";
    if (summoned && !returned) {
      let tab = "history";
      if (after(t, span("key-tab-all"), 0.15)) tab = "all";
      if (after(t, span("key-tab-g0"), 0.15)) tab = "g0";
      const hovering = arrived(t, span("p-hover"));
      let hover = hovering ? 2 : null;
      if (pressed(t, span("p-pick"))) hover = PICK;
      const hoverEnd = span("p-hover")?.[1] ?? Infinity;
      const preview = tab === "all" && hovering && t >= hoverEnd + 0.4 ? imageTitle(ctx.D, 2) : null;
      let selected = [];
      if (pressed(t, span("p-pick")) || after(t, span(pick))) selected = [PICK];
      v.picker = { tab, added: [], selected, hover, preview };
      v.front = "picker";
    }
    const second = visibleRows(ctx.D, { tab: "g0" })[PICK].sub;
    if (autoPaste ? returned : after(t, span("key-paste-picker"), 0.15)) v.editor.text += second;
    // App Store 版: ↵ (1.3 の後は番号キー) はコピーして戻るだけ → 統合窓に「Copied (⌘V to paste)」の HUD (hud.js)
    if (!autoPaste && hudShown(t, span(pick))) v.main.hud = "copied-return";
    v.keys = keysAt(ctx, {
      "key-summon-picker": "⇧⌘V", "key-tab-all": "→", "key-tab-g0": "→",
      [pick]: numberKeys ? String(PICK + 1) : "↵", "key-paste-picker": "⌘V",
    });
  },
};
function imageTitle(D, row) {
  return visibleRows(D, { tab: "all" })[row].image?.title ?? null;
}

// ---------------------------------------------------------------- 6. レポート
// レポートへ (今日から、ReportPageView.swift:8) → 週次 → 今年。数字は features/data.js の集計 (features.js が渡す)
export const report = {
  id: "report",
  label: { ja: "レポート", en: "Reports" },
  steps: () => [
    { mark: "report" },
    { wait: 0.4 },
    go("click", "navReport", [0.5, 0.5], inMain(1, 110, 163), { as: "rp-nav" }),
    { wait: 1.2 },
    go("click", "periodWeek", [0.5, 0.5], inMain(1, 530, 74), { as: "rp-week" }),
    { wait: 1.4 },
    go("click", "periodYear", [0.5, 0.5], inMain(1, 820, 74), { as: "rp-year" }),
    { wait: 2.0 },
  ],
  view(ctx, v) {
    const { t, span } = ctx;
    if (pressed(t, span("rp-nav"))) v.main.page = "report";
    if (pressed(t, span("rp-week"))) v.main.period = "week";
    if (pressed(t, span("rp-year"))) v.main.period = "year";
  },
};

// ---------------------------------------------------------------- 7. コピーしながら積む (フル版)
// ⌥⇧⌘C で集め始める → 空のパネル (「コピーすると積まれます」) → ブラウザで 3 か所 ⌘C → コピーした順に積まれる
// (PasteStackController.swift:89-99,183,214。集めている間は貼る前から「次: …」、stack-panel.js stackLines)
const COLLECT = ["name", "change", "date"];
const FIELD_Y = { name: 237, change: 297, date: 357 };   // guess: フル版のブラウザの欄 (hero-full.test.mjs の表と同じ近似)
const copyStep = (key) => [
  go("move", key, [0, 0.5], [100, FIELD_Y[key]]),
  go("drag", key, [1, 0.5], [300, FIELD_Y[key]], { as: `c-sel-${key}` }),
  { wait: 0.2 },
  { wait: 0.55, as: `c-copy-${key}` },
];
export const collect = {
  id: "collect",
  label: { ja: "コピーしながら積む", en: "Stack as you copy" },
  steps: () => [
    { mark: "collect" },
    { wait: 0.5 },
    { wait: 0.8, as: "key-collect" },
    { wait: 0.5 },
    ...COLLECT.flatMap(copyStep),
    { wait: 1.3 },
  ],
  view(ctx, v) {
    const { t, span } = ctx;
    v.front = "browser";
    v.mainZoom = 0;
    const value = (key) => fieldValue(ctx.lang, key);
    for (const key of COLLECT) {
      const r = span(`c-sel-${key}`);
      if (after(t, r)) v.browser.selection = { field: key, to: Math.round(dragProgress(t, r) * value(key).length) };
    }
    const copied = COLLECT.filter((key) => after(t, span(`c-copy-${key}`), 0.15)).map(value);
    v.main.added = copied.map((text) => safari(text, ctx.now));
    if (after(t, span("key-collect"), 0.15)) v.stack = { items: copied, next: 0, collecting: true };
    v.keys = keysAt(ctx, { "key-collect": "⌥⇧⌘C", ...Object.fromEntries(COLLECT.map((k) => [`c-copy-${k}`, "⌘C"])) });
  },
};

// ---------------------------------------------------------------- 8. 順番に貼る (フル版の Paste Stack)
// 履歴で 3 行 (クリック + ⇧クリック) → ⇧↵ → パネルにコピーした順 (古いものから、PasteStackSelection.swift:6-17) で積まれ、
// 直前のアプリ (「メモを追加」のフォーム。ブラウザと同じ場所に出す) へ → 欄を押して ⌘V のたびに 1 件ずつ
const stackCopies = (lang, now) => [
  safari(fieldValue(lang, "name"), now),
  safari(fieldValue(lang, "change"), now),
  safari(`https://${STAGE_TEXT[lang].url}`, now),   // アドレス欄からコピーしたページの URL
];
export const stack = {
  id: "stack",
  label: { ja: "順番に貼る", en: "Paste in order" },   // アプリの「順番に貼り付け」/ "Paste in Order"。選んだ順ではない (履歴はコピーした順、登録したものは並び順)
  steps: () => [
    { mark: "stack" },
    { wait: 0.5 },
    go("click", "row0", [0.45, 0.5], rowPt(0, 0), { as: "st-pick-a" }),
    { wait: 0.25 },
    go("click", "row2", [0.45, 0.5], rowPt(0, 2), { as: "st-pick-b" }),   // ⇧クリック
    { wait: 0.3 },
    { wait: 0.8, as: "key-stack" },
    { wait: 0.5 },
    ...[0, 1, 2].flatMap((i) => [
      go("click", `form${i}`, [0.3, 0.5], formPt(i), { as: `st-field-${i}` }),
      { wait: 0.2 },
      { wait: 0.55, as: `st-paste-${i + 1}` },
      { wait: 0.3 },
    ]),
    { wait: 1.2 },
  ],
  view(ctx, v) {
    const { t, span } = ctx;
    v.mainZoom = 0;
    v.main.added = stackCopies(ctx.lang, ctx.now);
    if (pressed(t, span("st-pick-a"))) v.main.selected = [0];
    if (pressed(t, span("st-pick-b"))) v.main.selected = [0, 1, 2];
    const rows = visibleRows(ctx.D, { tab: "history", added: v.main.added });
    const items = [0, 1, 2].map((i) => rows[i].title).reverse();   // 表示は新しい順 → 積むのはコピーした順
    let focus = null;
    for (let i = 0; i < 3; i++) if (pressed(t, span(`st-field-${i}`))) focus = i;
    let pasted = 0;
    for (let i = 1; i <= 3; i++) if (after(t, span(`st-paste-${i}`), 0.15)) pasted = i;
    const form = formView(after(t, span("key-stack"), 0.15) ? items : [], pasted);
    v.form = { values: form.values, focus };
    if (after(t, span("key-stack"), 0.15)) {
      v.stack = { items, next: pasted, collecting: false };
      v.front = "form";
      v.main.selected = [];
    }
    v.keys = keysAt(ctx, {
      "st-pick-b": "⇧", "key-stack": "⇧↵",
      ...Object.fromEntries([1, 2, 3].map((i) => [`st-paste-${i}`, "⌘V"])),
    });
  },
};

// ---------------------------------------------------------------- 9. ペースト記録 (フル版)
// ペースト記録へ → 検索欄に語 (入口と同じ語: 記録の中に日英とも 2 件ある) → 1 件目を選ぶと右に詳細
export const archive = {
  id: "archive",
  label: { ja: "ペースト記録", en: "Paste Records" },
  steps: (lang) => [
    { mark: "archive" },
    { wait: 0.4 },
    go("click", "navArchive", [0.5, 0.5], inMain(1, 110, 163), { as: "a-nav" }),
    { wait: 0.4 },
    go("click", "archiveSearch", [0.3, 0.5], inMain(1, 560, 78), { as: "a-focus" }),
    { type: QUERY[lang], into: "features-archive", cps: 7 },
    { wait: 0.6 },
    go("click", "archiveRow0", [0.4, 0.5], inMain(1, 520, 245), { as: "a-row" }),
    { wait: 2.6 },
  ],
  view(ctx, v) {
    const { t, span } = ctx;
    const on = pressed(t, span("a-nav"));
    if (!on) return;
    v.main.page = "archive";
    const focus = pressed(t, span("a-focus"));
    v.main.query = focus ? (ctx.typed["features-archive"] ?? "") : "";
    const picked = pressed(t, span("a-row"));
    v.main.archiveFocus = focus && !picked;
    v.main.selected = picked ? [0] : [];
  },
};

// ---------------------------------------------------------------- 章を並べて台本と viewAt を作る
/**
 * @param chapters 章の部品の並び
 * @param opts 章に渡す版の機能 (files / numberKeys / autoPaste)
 * @returns {{ chapters, steps(lang), viewAt(state, api, data) }}
 */
export function composeScript(chapters, opts) {
  const table = chapters.map((c) => ({ label: c.label, at: c.id, info: `feat-${c.id}` }));
  return {
    chapters: table,
    steps: (lang) => chapters.flatMap((c) => c.steps(lang, opts)),
    viewAt(state, api, data) {
      const t = state.t ?? 0;
      const i = api ? chapterIndexAt(t, table, (at) => api.markTime?.(at)) : 0;
      const chapter = chapters[i];
      const lang = data.lang ?? "ja";
      const ctx = {
        t, lang,
        span: (name) => api?.span(name) ?? null,
        typed: state.typed ?? {},
        x: state.x ?? 0, y: state.y ?? 0,
        D: DATA[lang],
        now: data.now ?? DATA[lang].now,
      };
      const v = initialView(chapter.id);
      v.editor.text = data.text.draft;
      chapter.view(ctx, v, opts);
      v.editor.caret = v.front === "editor" || v.front === "picker";
      return v;
    },
  };
}
