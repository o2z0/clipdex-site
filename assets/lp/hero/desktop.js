// 入口の実演の舞台 = 偽デスクトップ。ブラウザ・エディタ・ClipDex の統合窓・ピッカー・押したキーを 1280×720 の空間に並べる。
// mount で骨組みを作り、update(view) で描き直すだけ。時計は持たない (t 秒目の view は台本の viewAt が決める)。
// 出ていない部品も DOM には置いたまま visibility: hidden で隠す (display: none だと puppet が測れない)。
import { el, text, mountMainWindow } from "../app/main-window.js";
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
};

// 窓はブラウザ・エディタ風 (ツールバー・アドレス欄・書類名。線画は自作でロゴは出さない)。無名の窓の案は Masa の確認で外した (2026-12-11)
// badges: 行の番号バッジ。既定は版の定数に従う (App Store 版は 1.3 の公開まで出さない)。スクショは true を渡して常に 1.3 の絵にする
// tier: 統合窓の上限の帯の tier ("free" | "pro")。入口は Free、FEATURES は Pro を渡す (main-window.js の mountMainWindow)
export function mountDesktop(root, { lang = "ja", edition = "mas", badges = badgeFor(edition), tier = "free" } = {}) {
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
  const main = mountMainWindow(mainHost, { lang, theme: "dark", edition, badges, tier });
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

  // 押したキー (画面の下中央にキーキャップ)
  const keys = el("div", "desk-keys", { "aria-hidden": "true" });

  desk.append(browser, editor, mainHost, pickerHost, ...(stackHost ? [stackHost] : []), keys);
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
    const base = front === "browser" ? { browser: 3, editor: 2, main: 1 } : { editor: 3, browser: 2, main: 1 };
    for (const [name, node] of [["browser", browser], ["editor", editor], ["main", mainHost]]) {
      node.style.zIndex = name === front ? 10 : base[name];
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

    // キー
    keys.replaceChildren();
    keys.style.visibility = view.keys ? "visible" : "hidden";
    for (const k of splitKeys(view.keys ?? "")) keys.append(el("span", "desk-key", { text: k }));

    desk.dataset.front = front;
    desk.dataset.scene = view.scene ?? front;
  }

  return { el: desk, parts: { browser, editor, main: mainHost, picker: pickerHost, stack: stackHost }, update, setMainZoom };
}

// "⇧⌘V" → ["⇧", "⌘", "V"]。"Enter" のような語はそのまま 1 つ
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
};
function svg(name) {
  const span = el("span", `desk-icon desk-icon--${name}`, { "aria-hidden": "true" });
  span.innerHTML = `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
  return span;
}

