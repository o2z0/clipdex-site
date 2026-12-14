// 入口の実演の舞台 = 偽デスクトップ。ブラウザ・エディタ・ClipDex の統合窓・ピッカー・押したキーを 1280×720 の空間に並べる。
// mount で骨組みを作り、update(view) で描き直すだけ。時計は持たない (t 秒目の view は台本の viewAt が決める)。
// 出ていない部品も DOM には置いたまま visibility: hidden で隠す (display: none だと puppet が測れない)。
import { el, text, mountMainWindow, icon } from "../app/main-window.js";
import { mountPicker } from "../app/picker.js";
import { mountStackPanel } from "../app/stack-panel.js";
import { badgeFor } from "../demo/edition.js";

export const SPACE = { width: 1280, height: 720 };   // figure.window の 16:9

// 舞台の文言。ブラウザのページは架空の製品の告知 (以前の入口の動画 full-hero.mp4 と同じ趣向)。
// コピーするのは name と change の 2 か所 → ClipDex の履歴の先頭に Safari のアイコンで積まれる
export const STAGE_TEXT = {
  ja: {
    url: "notes.example/releases",
    title: "リリースノート",
    sub: "架空の製品の告知ページ",
    fields: [
      { key: "name", label: "製品名", value: "Sample Notes 3.2" },
      { key: "change", label: "変更点", value: "検索が速くなり、タグで絞り込めるようになりました。" },
      { key: "date", label: "公開日", value: "2026 年 12 月 8 日" },
    ],
    // フル版だけ 4 つ目の欄 (Paste Stack で 3 件を積むため。fieldsFor)
    extra: { key: "os", label: "対応 OS", value: "macOS 14 以降" },
    doc: "お知らせ.txt",
    edited: "編集済み",
    draft: "今週のお知らせ\n\n",
    // FEATURES の舞台 (xcstrings に無い macOS の Finder と、架空のページの語)。Finder は「画像を渡す」先
    finder: { title: "ダウンロード", sub: "項目なし" },
    // Paste Stack の貼り先 = 架空の「メモを追加」ページ。欄は 3 つ (タイトル / メモ / 参考 URL)
    form: {
      url: "notes.example/new",
      title: "メモを追加",
      fields: [{ label: "タイトル" }, { label: "メモ" }, { label: "参考 URL" }],
      submit: "追加",
    },
  },
  en: {
    url: "notes.example/releases",
    title: "Release Notes",
    sub: "A made-up product page",
    fields: [
      { key: "name", label: "Product", value: "Sample Notes 3.2" },
      { key: "change", label: "What's new", value: "Search is faster, and you can filter by tags." },
      { key: "date", label: "Released", value: "December 8, 2026" },
    ],
    extra: { key: "os", label: "Requires", value: "macOS 14 or later" },
    doc: "Announcement.txt",
    edited: "Edited",
    draft: "This week's news\n\n",
    finder: { title: "Downloads", sub: "No items" },
    form: {
      url: "notes.example/new",
      title: "Add Note",
      fields: [{ label: "Title" }, { label: "Note" }, { label: "Reference URL" }],
      submit: "Add",
    },
  },
};

// ブラウザに並べる欄。フル版は 4 つ目 (対応 OS) を足す
export function fieldsFor(text, edition = "mas") {
  return edition === "full" ? [...text.fields, text.extra] : text.fields;
}

// 置き場 (space の px)。ClipDex の窓は実寸 (1280×860 / 380×520) を scale で縮めて置く。
// main は zoom 0 = 右下の脇役、1 = 中央に大きく (検索・レポートの場面)。間は線形に補う
export const LAYOUT = {
  browser: { x: 40, y: 44, w: 600, h: 400 },
  browserFullH: 480,                            // フル版は欄が 4 つなので縦に伸ばす
  editor: { x: 676, y: 44, w: 564, h: 330 },
  mainSide: { x: 588, y: 262, scale: 0.5 },
  mainFront: { x: 141, y: 24, scale: 0.78 },   // 998×671 を中央に (下端 695)
  picker: { x: 812, y: 104, scale: 0.62 },
  // Paste Stack のパネル (フル版)。実物はカーソルの左下 (右上の角 = カーソル − 8、PasteStackPanel.swift:63-68)。
  // ⇧↵ を押すときのカーソル (ピッカーの 3 行目) の左下に固定で置く。縮尺はピッカーと同じ
  stack: { x: 700, y: 300, scale: 0.62 },
  // FEATURES だけの部品 (features: true)。Finder は左下 (画像のドロップ先。脇の統合窓 x 588〜 と重ならない)、
  // フォームはブラウザと同じ場所 (Paste Stack の貼り先)
  finder: { x: 40, y: 440, w: 520, h: 250 },
  form: { x: 40, y: 44, w: 600, h: 480 },
};

// 窓はブラウザ・エディタ風 (ツールバー・アドレス欄・書類名。線画は自作でロゴは出さない)。無名の窓の案は Masa の確認で外した (2026-12-11)
// badges: 行の番号バッジ。既定は版の定数に従う (App Store 版は 1.3 の公開まで出さない)。スクショは true を渡して常に 1.3 の絵にする
// tier: 統合窓の上限の帯の tier ("free" | "pro")。入口は Free、FEATURES は Pro を渡す (main-window.js の mountMainWindow)
// features: FEATURES の舞台。Finder・フォーム・ドラッグの影を DOM に足す。入口 (既定 false) は DOM が 1 つも増えない
// daily: 統合窓のレポートの集計 (FEATURES は features/data.js の FEATURE_DAILY を渡す。省略時は app/data.js)
export function mountDesktop(root, { lang = "ja", edition = "mas", badges = badgeFor(edition), tier = "free", features = false, daily = null } = {}) {
  const t = STAGE_TEXT[lang];
  const desk = el("div", "desk", { "data-edition": edition, lang });
  desk.style.width = `${SPACE.width}px`;
  desk.style.height = `${SPACE.height}px`;

  const place = (node, box) => {
    node.style.left = `${box.x}px`;
    node.style.top = `${box.y}px`;
    if (box.w) node.style.width = `${box.w}px`;
    if (box.h) node.style.height = `${box.h}px`;
  };
  const lights = () => {
    const l = el("div", "desk-lights");
    l.append(el("i"), el("i"), el("i"));
    return l;
  };

  // ブラウザ
  const browser = el("div", "desk-win desk-browser", { "data-demo": "browser" });
  place(browser, edition === "full" ? { ...LAYOUT.browser, h: LAYOUT.browserFullH } : LAYOUT.browser);
  const bbar = el("div", "desk-bar");
  bbar.append(lights(), svg("sidebar"), el("span", "desk-gap"), svg("back"), svg("forward"));
  const addr = el("div", "desk-addr");
  addr.append(svg("lock"), el("span", "", { text: t.url }));
  bbar.append(addr, svg("share"), svg("plus"), svg("tabs"));
  const page = el("div", "desk-page");
  page.append(el("div", "desk-page-title", { text: t.title }), el("div", "desk-page-sub", { text: t.sub }));   // h1 / p にしない (入口の .entry h1 などのスタイルを受けない)
  const card = el("div", "desk-card");
  const values = {};
  for (const f of fieldsFor(t, edition)) {
    const row = el("div", "desk-field");
    const value = el("div", "desk-field-value", { "data-demo": `browser-${f.key}` });
    values[f.key] = { node: value, str: f.value };
    row.append(el("div", "desk-field-label", { text: f.label }), value);
    card.append(row);
  }
  page.append(card);
  browser.append(bbar, page);

  // エディタ
  const editor = el("div", "desk-win desk-editor", { "data-demo": "editor" });
  place(editor, LAYOUT.editor);
  const ebar = el("div", "desk-bar desk-bar--slim");
  const name = el("div", "desk-doc");
  name.append(svg("doc"), el("span", "desk-doc-name", { text: t.doc }), el("span", "desk-doc-edited", { text: ` — ${t.edited}` }));
  ebar.append(lights(), name);
  const body = el("div", "desk-editor-body", { "data-demo": "editor-body" });
  editor.append(ebar, body);

  // ClipDex
  const mainHost = el("div", "desk-app desk-main", { "data-demo": "main" });
  const main = mountMainWindow(mainHost, { lang, theme: "dark", edition, badges, tier, daily });
  const pickerHost = el("div", "desk-app desk-picker", { "data-demo": "picker" });
  place(pickerHost, LAYOUT.picker);
  pickerHost.style.transform = `scale(${LAYOUT.picker.scale})`;
  const picker = mountPicker(pickerHost, { lang, theme: "dark", edition, badges });
  picker.update({ tab: "history", selected: [] });   // 隠れている間も行を置いておく (puppet が組み立て時に行を測る)

  // Paste Stack のパネル (フル版だけ)
  let stackHost = null, stack = null;
  if (edition === "full") {
    stackHost = el("div", "desk-app desk-stack", { "data-demo": "stack" });
    place(stackHost, LAYOUT.stack);
    stackHost.style.transform = `scale(${LAYOUT.stack.scale})`;
    stack = mountStackPanel(stackHost, { lang, theme: "dark" });
  }

  // FEATURES の部品 (features: true のときだけ)
  const extra = features ? mountFeatureParts(t, place, lights) : null;

  // 押したキー (画面の下中央にキーキャップ)
  const keys = el("div", "desk-keys", { "aria-hidden": "true" });
  // キーの字を組んだ直後に一度組んでおく (見えない)。「↵」は system-ui に無く、初めて組むときだけフォントの代替探しに
  // 約 38ms かかり、再生中だと 1 周目のそのコマが落ちていた (FEATURES の 3.49 秒目。2026-12-15 実測)。2 回目からは 0.1ms。
  // 組むのは次のタスク: 同じタスクで組むと、読み込みの main.js のタスクに 38ms がそのまま乗って long task になる (M3)
  const warm = el("span", "desk-warm", { "aria-hidden": "true", text: KEY_GLYPHS });
  setTimeout(() => { desk.append(warm); warm.getBoundingClientRect(); }, 0);

  desk.append(browser, editor, mainHost, pickerHost, ...(stackHost ? [stackHost] : []), ...(extra ? extra.nodes : []), keys);
  root.append(desk);

  // 統合窓の置き場だけを合わせる (puppet の beforeFrame から: 中の的を測る前に窓の位置を t に合わせる)
  function setMainZoom(zoom) {
    const z = clamp01(zoom);
    const a = LAYOUT.mainSide, b = LAYOUT.mainFront;
    mainHost.style.left = `${lerp(a.x, b.x, z)}px`;
    mainHost.style.top = `${lerp(a.y, b.y, z)}px`;
    mainHost.style.transform = `scale(${lerp(a.scale, b.scale, z)})`;
  }

  function update(view) {
    const front = view.front ?? "browser";
    // 重なり: 前に出ているものが一番上。残りは直前に前だった順 (macOS の窓の重なり)。統合窓は寄るまで一度も
    // 押されないので一番奥。ブラウザが前のときはエディタが次、それ以外 (エディタ・ピッカー・統合窓) はエディタが
    // ブラウザより上 (どの台本もエディタから呼び出す)。以前は統合窓が常にブラウザより上で、エディタを押すと
    // 押していない統合窓までブラウザの上に出ていた (2026-12-11 の絵の確認)。ピッカーとキーは常に最前
    // view.second (FEATURES): 前の窓のすぐ後ろの窓 (統合窓で ↵ を押してエディタへ戻ったあとも、統合窓をブラウザより上に残す)。
    // フォーム (FEATURES) はブラウザと同じ場所の別の窓: 前でなくてもブラウザより上 (前の窓より下)
    const base = front === "browser" ? { browser: 3, editor: 2, main: 1 } : { editor: 3, browser: 2, main: 1 };
    base.form = 4;
    const wins = [["browser", browser], ["editor", editor], ["main", mainHost]];
    if (extra) wins.push(["form", extra.form]);
    for (const [name, node] of wins) {
      node.style.zIndex = name === front ? 10 : name === view.second ? 9 : base[name];
      node.dataset.key = String(name === front || (front === "picker" && name === "editor"));
    }

    // ブラウザの選択 (field の先頭から to 文字まで)。選択中の文字は青い地
    const sel = view.browser?.selection;
    for (const [key, { node, str }] of Object.entries(values)) {
      node.replaceChildren();
      if (sel?.field === key && sel.to > 0) {
        const to = Math.min(sel.to, str.length);
        node.append(el("span", "desk-selection", { text: str.slice(0, to) }));
        if (to < str.length) node.append(text(str.slice(to)));
      } else {
        node.append(text(str));
      }
    }

    // エディタの本文 + キャレット
    const ed = view.editor ?? { text: t.draft, caret: true };
    body.replaceChildren(text(ed.text));
    const caret = el("span", "desk-caret", { "data-demo": "caret" });
    caret.style.visibility = ed.caret ? "visible" : "hidden";   // 場所は取ったまま (puppet の行き先)
    body.append(caret);

    // 統合窓: zoom で脇 → 正面を補う
    setMainZoom(view.mainZoom ?? (front === "main" ? 1 : 0));
    mainHost.style.visibility = view.main ? "visible" : "hidden";
    if (view.main) main.update(view.main);

    // ピッカー
    pickerHost.style.visibility = view.picker ? "visible" : "hidden";
    if (view.picker) picker.update(view.picker);

    // Paste Stack (App Store 版は部品ごと無い)
    if (stackHost) {
      stackHost.style.visibility = view.stack ? "visible" : "hidden";
      if (view.stack) stack.update(view.stack);
    }

    // Finder・フォーム・ドラッグの影 (FEATURES)
    if (extra) extra.update(view);

    // キー
    keys.replaceChildren();
    keys.style.visibility = view.keys ? "visible" : "hidden";
    for (const k of splitKeys(view.keys ?? "")) keys.append(el("span", "desk-key", { text: k }));

    desk.dataset.front = front;
    desk.dataset.scene = view.scene ?? front;
  }

  return {
    el: desk,
    parts: { browser, editor, main: mainHost, picker: pickerHost, stack: stackHost, finder: extra?.finder ?? null, form: extra?.form ?? null, ghost: extra?.ghost ?? null },
    update,
    setMainZoom,
  };
}

// FEATURES の部品。Finder (画像のドロップ先・実物は macOS の窓なので目で寄せたダーク)、
// 「メモを追加」のフォーム (Paste Stack の貼り先)、ドラッグ中の行の影。update(view) の finder / form / drag を描く
//   view.finder: { files: [{ name, thumb }], highlight } | null  — highlight = 選択色にするファイル名
//   view.form:   { values: [s, s, s], focus: 0 | 1 | 2 | null } | null
//   view.drag:   { kind: "text" | "image", label, thumb?, x, y } | null  — x, y は space の px (カーソル位置)
function mountFeatureParts(t, place, lights) {
  const thumbSrc = (thumb) => icon(thumb.replace(/\.png$/, ""));

  // Finder: タイトルバー + 中身。中身全体が置き場の的 (finder-drop)
  const finder = el("div", "desk-win desk-finder", { "data-demo": "finder" });
  place(finder, LAYOUT.finder);
  const fbar = el("div", "desk-bar desk-bar--slim");
  const ftitle = el("div", "desk-doc");
  ftitle.append(svg("folder"), el("span", "desk-doc-name", { text: t.finder.title }));
  fbar.append(lights(), ftitle);
  const drop = el("div", "desk-finder-body", { "data-demo": "finder-drop" });
  finder.append(fbar, drop);

  // フォーム: ブラウザの窓の作りに寄せる。欄 3 つが貼り先 (form-0〜2)
  const form = el("div", "desk-win desk-form", { "data-demo": "form" });
  place(form, LAYOUT.form);
  const bbar = el("div", "desk-bar");
  const addr = el("div", "desk-addr");
  addr.append(svg("lock"), el("span", "", { text: t.form.url }));
  bbar.append(lights(), svg("sidebar"), el("span", "desk-gap"), svg("back"), svg("forward"), addr, svg("share"), svg("plus"), svg("tabs"));
  const fpage = el("div", "desk-page");
  fpage.append(el("div", "desk-page-title", { text: t.form.title }));
  const fcard = el("div", "desk-card");
  const inputs = t.form.fields.map((f, i) => {
    const row = el("div", "desk-field");
    const input = el("div", "desk-input", { "data-demo": `form-${i}` });
    row.append(el("div", "desk-field-label", { text: f.label }), input);
    fcard.append(row);
    return input;
  });
  fpage.append(fcard, el("div", "desk-submit", { text: t.form.submit }));
  form.append(bbar, fpage);

  // ドラッグの影: 画像 = サムネ、テキスト = 行の文字の札。カーソルの右下に添える
  const ghost = el("div", "desk-ghost", { "aria-hidden": "true" });
  const ghostImg = el("img", "desk-ghost-thumb", { alt: "", draggable: "false" });
  const ghostLabel = el("span", "desk-ghost-label");
  ghost.append(ghostImg, ghostLabel);

  // 同じ見た目のときは描き直さない (update は毎フレーム呼ばれる)
  let finderSig = "", formSig = "";
  function update(view) {
    const f = view.finder;
    finder.style.visibility = f ? "visible" : "hidden";
    const fsig = JSON.stringify(f);
    if (f && fsig !== finderSig) {
      drop.replaceChildren();
      if (!f.files.length) drop.append(el("div", "desk-finder-empty", { text: t.finder.sub }));
      for (const file of f.files) {
        const item = el("div", "desk-finder-file", { "data-selected": String(file.name === f.highlight) });
        item.append(el("img", "desk-finder-thumb", { src: thumbSrc(file.thumb), alt: "", draggable: "false" }), el("span", "desk-finder-name", { text: file.name }));
        drop.append(item);
      }
    }
    finderSig = fsig;

    const fm = view.form;
    form.style.visibility = fm ? "visible" : "hidden";
    const msig = JSON.stringify(fm);
    if (fm && msig !== formSig) {
      inputs.forEach((input, i) => {
        input.dataset.focus = String(fm.focus === i);
        input.replaceChildren(text(fm.values[i] ?? ""));
      });
    }
    formSig = msig;

    const d = view.drag;
    ghost.style.visibility = d ? "visible" : "hidden";
    if (d) {
      ghost.dataset.kind = d.kind;
      ghost.style.transform = `translate(${d.x + 10}px, ${d.y + 10}px)`;
      if (d.kind === "image" && d.thumb) ghostImg.src = thumbSrc(d.thumb);
      ghostLabel.textContent = d.kind === "text" ? d.label : "";
    }
  }
  return { nodes: [finder, form, ghost], finder, form, ghost, update };
}

// "⇧⌘V" → ["⇧", "⌘", "V"]。"Enter" のような語はそのまま 1 つ
// 台本がキーキャップに出す字 (features/chapters.js の keysAt の表・hero の KEY)。英字は system-ui にあるので要らない
export const KEY_GLYPHS = "⌘⇧⌥⌫↵→";

export function splitKeys(str) {
  if (!str) return [];
  if (/^[A-Za-z]{2,}$/.test(str)) return [str];
  return [...str];
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ツールバーの小さな線画 (自作。1.5 の線、currentColor)
const PATHS = {
  sidebar: '<rect x="2.5" y="3.5" width="15" height="13" rx="2.5"/><path d="M8 3.5v13"/>',
  back: '<path d="M12.5 4.5 7 10l5.5 5.5"/>',
  forward: '<path d="M7.5 4.5 13 10l-5.5 5.5"/>',
  lock: '<rect x="5" y="9" width="10" height="7.5" rx="1.5"/><path d="M7 9V7a3 3 0 0 1 6 0v2"/>',
  share: '<path d="M10 2.5v10M6.5 6 10 2.5 13.5 6"/><path d="M6.5 9H5v8.5h10V9h-1.5"/>',
  plus: '<path d="M10 4v12M4 10h12"/>',
  tabs: '<rect x="2.5" y="6" width="11" height="11" rx="2"/><path d="M6.5 6V4.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H13.5"/>',
  doc: '<path d="M5 2.5h6.5L15 6v11.5H5z"/><path d="M11.5 2.5V6H15"/>',
  folder: '<path d="M2.5 5.5a1.5 1.5 0 0 1 1.5-1.5h3.5l1.5 2h6a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z"/>',
};
function svg(name) {
  const span = el("span", `desk-icon desk-icon--${name}`, { "aria-hidden": "true" });
  span.innerHTML = `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
  return span;
}

