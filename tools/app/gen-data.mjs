#!/usr/bin/env node
// ClipDex のデモの中身と UI の文言から assets/lp/app/data.js を作る。
//
//   node tools/app/gen-data.mjs ~/Project-local/2026/ClipDex
//
// 入力 (どれも ClipDex リポジトリ):
//   tools/demo/content.json / content-en.json  … 履歴・登録・集計・ペースト記録の中身 (seed.py が投入するもの)
//   ClipDex/Localizable.xcstrings              … UI の文言 (下の UI_KEYS に列挙したものだけ引く)
//
// 素材 (12-08 の実機キャプチャ ~/Downloads/_ScreenShot/Clipdex/1.3/) にあって content.json に無いものは
// このファイルの表に書く。どれも「素材の表示を写したもの」で、出どころを各表に書いてある。
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2];
if (!root) {
  console.error("使い方: node tools/app/gen-data.mjs <ClipDex リポジトリのパス>");
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../../assets/lp/app/data.js");

// 基準の日時 = 素材の撮影日 (spec: 2026-12-08 の実機素材)。相対時刻と「今日」はここから決まる。
const NOW = "2026-12-08T15:00:00+09:00";
const nowMs = Date.parse(NOW);
const ago = (sec) => new Date(nowMs - sec * 1000).toISOString();

// UI の文言のキー。カタログに無いキーは例外で止める (黙って英語のキーを出さない)。
const UI_KEYS = [
  "Clipboard", "Reports", "Settings", "Search", "History", "All",
  "Just now", "%lld min ago", "%lld hr ago", "Yesterday",
  // レポート
  "Today", "Weekly", "Last 4 Weeks", "This Month", "This Year", "Weekly Report", "(Last 7 Days)",
  "Copies", "Characters", "Current Period Copies by App", "Hourly Heatmap (Copy)", "Low", "High",
  // 登録したもの・横断検索・フィルタの一覧
  "Text %lld / %lld", "Media %lld / %lld", "Clipboard History (%lld)", "Saved Items (%lld)",
  "Apps", "Groups", "Date", "Ungrouped", "Show More", "This Week", "Last Week", "Last 30 Days",
  // ⇧⌘V のピッカー (キーヒントは App Store 版の文言、プレビューの題の行)
  "Copy & Switch Back", "Close", "Copy", "Image",
  // フル版の入口の実演: ピッカーのキーヒント (PickerKeyHintFooter.swift、↵ は ReuseActionCopy.action のフル版側)
  "Paste", "Delete", "Tabs",
  // Paste Stack のパネル (PasteStackPanelView.swift / PasteStackCopy.swift)
  "Paste Stack", "Reverse order", "All items pasted", "Next: %@ · %lld left",
  // 集めて積むの待ち表示 (PasteStackCopy.collectingEmpty、PasteStackPanelView.swift:51)
  "Copy items to add them",
  // ペースト記録のページ (MainPage.swift / ArchiveFilterBar.swift / ArchiveDetailPanel.swift / RecordingStatus.swift)
  "Paste Records", "All Time", "Code", "Number", "Natural Language", "All %lld Items", "%lld characters", "Copy Text", "Recording",
  "Select a Result to View Details",
  // FEATURES の実演: 右クリックのメニュー (ClipHistoryTable.swift:548-572、逆側の書式は既定 = 書式つきのときの文言)
  "Copy & Switch Back as Plain Text", "Paste as Plain Text", "Save to Saved Items",
  // ⌘Z の取り消しの HUD (AppCoordinator.swift:1561-1565 の "Undo: \(label)"、label は "Delete")
  "Undo: %@",
  // App Store 版の ↵ (コピーして戻る) の HUD (AppCoordinator.swift finishReuse の .copyAndReturn、CopyFeedbackCopy.reuseDegradedMessage)
  "Copied (⌘V to paste)",
  // レポートの期間 (ReportPageView.swift:54-119) とフル版の集計 (ReportView.swift:59-73,117-127)、内訳の「その他」
  "Today’s Report", "Last 4 Weeks Report", "This Month’s Report", "This Year’s Report", "(Today)", "(Last 28 Days)",
  "Pastes", "Current Period Pastes by Type", "Hourly Heatmap (Paste)", "Other",
];

// アプリの表示名 (システムが返す名前なので xcstrings には無い)。素材 D のアプリの token から写す。
const APP_NAMES = {
  ja: {
    "com.figma.Desktop": "Figma", "com.apple.finder": "Finder", "com.apple.dt.Xcode": "Xcode",
    "com.apple.Safari": "Safari", "com.tinyspeck.slackmacgap": "Slack", "com.apple.Notes": "メモ",
    "com.microsoft.VSCode": "Visual Studio Code", "notion.id": "Notion", "com.apple.mail": "メール",
    "com.google.Chrome": "Google Chrome", "com.apple.TextEdit": "テキストエディット",
  },
  en: {
    "com.figma.Desktop": "Figma", "com.apple.finder": "Finder", "com.apple.dt.Xcode": "Xcode",
    "com.apple.Safari": "Safari", "com.tinyspeck.slackmacgap": "Slack", "com.apple.Notes": "Notes",
    "com.microsoft.VSCode": "Visual Studio Code", "notion.id": "Notion", "com.apple.mail": "Mail",
    "com.google.Chrome": "Google Chrome", "com.apple.TextEdit": "TextEdit",
  },
};

// 素材 A: #3366FF の下に Finder の画像 3 枚 (Masa が Finder で ⌘C してアプリに捕捉させたもの。
// seed.py は画像を作らない)。表示は ja「9 分前」/ en「39 minutes ago」(撮った回が違う)。画像の実体は ClipDex の tools/demo/assets/*.svg。
const HISTORY_IMAGES = [
  { name: "logo.png", w: 1200, h: 1200, thumb: "thumb-logo.png" },
  { name: "chart.png", w: 1200, h: 1200, thumb: "thumb-chart.png" },
  { name: "note.png", w: 1200, h: 1200, thumb: "thumb-note.png" },
];
const HISTORY_IMAGES_AGO = { ja: 9 * 60 + 30, en: 39 * 60 + 30 };

// 素材 A の相対時刻。seed.py は 20 分刻み (i * 1200 秒) で積むが、撮影までの経過で表示が 1 分ずれた行がある。
// 写っている行は素材どおりの分にし、写っていない行は 20 分刻みのまま (+30 秒 = 表示は切り捨てなので i*20 分)。
const AGO_MIN_FROM_CAPTURE = { 0: 0, 1: 20, 2: 41 };

// 素材 B: 登録したもの (すべて) の先頭の写真 3 枚 (Masa が Finder から D&D で登録。seed.py は温存するだけ)。
// bytes は ByteCountFormatter (1000 進) で素材の表示 (7.2 MB など) になる値。
const SNIPPET_ASSETS = [
  { title: "202600220022", w: 5162, h: 5028, bytes: 7_200_000, type: "image/png", thumb: "asset-202600220022.png" },
  { title: "home-0220", w: 2987, h: 4512, bytes: 1_300_000, type: "image/png", thumb: "asset-home-0220.png" },
  { title: "car-002", w: 1940, h: 2926, bytes: 1_800_000, type: "image/png", thumb: "asset-car-002.png" },
];

// 英語のペースト記録の本文。content-en.json の pastes は和文のまま (ClipDex の撮影はペースト記録を写さない) なので、
// 英語のページでは英文に差し替える。訳は content-en.json の clips / snippets にある同じ内容の英文から取る。
// 対応する英文が無いものだけ起こした (「起こした」と書いた行)。
const EN_PASTE_TEXT = {
  "明日の定例は 14:00 からに変更になりました。会議室は変わりません。": "Tomorrow's standup moves to 2:00 PM. Same room.",   // clips[3]
  "レビューありがとうございます。指摘の 2 点、直しておきました。": "Thanks for the review. Fixed both points — please take another look.", // clips[12]
  "お世話になっております。先日いただいた件、来週中にお返事いたします。": "Thanks for reaching out. I'll get back to you on this by the end of next week.", // clips[8]
  "資料を確かに受け取りました。ありがとうございます。": "Got the files — thank you.",                                 // snippets「Received」
  "取材メモ: 導入の決め手は「設定を触らずに済むこと」だった。既定値の設計が効いている。":
    "Interview note: the deciding factor was \"no settings to touch.\" Good defaults are doing the work.",         // clips[4]
  "Q3 の目標: 既存機能の完成度を上げる。新規機能は 1 つに絞る。": "Q3 goal: polish what we have. Ship exactly one new feature.", // clips[7]
  "リリース前の残タスク: 審査ノートの更新、スクリーンショット差し替え、告知文の下書き。":
    "Before release: update the review notes, replace the screenshots, draft the announcement.",                    // 起こした
  "クリップボード マネージャー macOS 比較": "clipboard manager macOS comparison",                                // clips[17]
};

function uiStrings(catalog, lang) {
  const ui = {};
  for (const key of UI_KEYS) {
    const entry = catalog.strings[key];
    if (!entry) throw new Error(`Localizable.xcstrings にキーが無い: ${JSON.stringify(key)}`);
    const loc = entry.localizations?.[lang];
    if (lang === catalog.sourceLanguage && !loc) { ui[key] = key; continue; }
    if (!loc) throw new Error(`${lang} の訳が無い: ${JSON.stringify(key)}`);
    const plural = loc.variations?.plural;
    if (plural) {
      ui[key] = plural.other.stringUnit.value;
      if (plural.one) ui[`${key}#one`] = plural.one.stringUnit.value;
    } else {
      ui[key] = loc.stringUnit.value;
    }
  }
  return ui;
}

// 実機のデモデータから差し替える文字列。先頭の色見本が青だと目立つので灰にする (Masa 2026-12-11)
const TEXT_OVERRIDE = { "#3366FF": "#6B7280" };

function build(content, catalog, lang) {
  const clips = [];
  content.clips.forEach((c, i) => {
    const min = AGO_MIN_FROM_CAPTURE[i] ?? i * 20;
    clips.push({ app: c.bundle, text: TEXT_OVERRIDE[c.text] ?? c.text, at: ago(min * 60 + (min === 0 ? 0 : 30)) });
  });
  // 画像は時刻の位置に差し込む (新しい順。同時刻は差し込む側が後ろ)
  const images = HISTORY_IMAGES.map((img) => ({ app: "com.apple.finder", image: img, at: ago(HISTORY_IMAGES_AGO[lang]) }));
  const at = clips.findIndex((c) => Date.parse(c.at) < Date.parse(images[0].at));
  clips.splice(at === -1 ? clips.length : at, 0, ...images);
  const groups = content.snippet_groups.map((g, i) => ({ id: `g${i}`, name: g.name }));
  const gid = Object.fromEntries(groups.map((g) => [g.name, g.id]));
  // 並び = 素材 B (すべて): 写真 3 枚が先頭、続いてテキストが content の順。
  const snippets = [
    ...SNIPPET_ASSETS.map((a, i) => ({ kind: "image", group: null, title: a.title, image: a, at: ago(60 * (i + 1)) })),
    ...content.snippets.map((s, i) => ({ kind: "text", group: gid[s.group], title: s.title, body: s.body, at: ago(i * 3600 + 600) })),
  ];
  // 集計 = ClipDex の tools/demo/seed.py の seed_daily と同じ式で展開する (レポートの数がそのまま素材 F になる)
  const daily = [];
  const seed = content.daily_seed;
  const offsetMs = 9 * 3600 * 1000; // NOW の時差 (+09:00) の暦で日付を切る
  for (let i = 0; i < seed.days; i++) {
    const date = new Date(nowMs - i * 86400000 + offsetMs).toISOString().slice(0, 10);
    const copy = seed.copy_per_day[i], paste = seed.paste_per_day[i], peak = seed.peak_hours[i];
    const chars = paste * 63;
    const hourlyCopy = {}, hourlyPaste = {};
    for (let h = 9; h < 23; h++) {
      const w = Math.max(1, 6 - Math.abs(h - peak));
      hourlyCopy[String(h).padStart(2, "0")] = Math.max(1, Math.floor((copy * w) / 40));
      hourlyPaste[String(h).padStart(2, "0")] = Math.max(1, Math.floor((paste * w) / 40));
    }
    const app = (div) => ({ copyCount: Math.floor(copy / div), copyChars: Math.floor(chars / div) });
    daily.push({
      date, copy, paste, hourlyCopy,
      apps: { "com.apple.dt.Xcode": app(3), "com.apple.Safari": app(4), "com.google.Chrome": app(5), "com.apple.Notes": app(6) },
      // フル版のレポート (ペーストの回数・文字数・種類の内訳・PASTE 軸のヒートマップ) が読む分。seed.py の seed_daily と同じ式
      pasteCharsTotal: chars, hourlyPaste,
      types: { code: Math.floor(paste / 3), url: Math.floor(paste / 6), number: Math.floor(paste / 8), natural: Math.floor(paste / 2) },
    });
  }
  const pastes = content.pastes.map((p, i) => ({
    app: p.bundle, type: p.type, text: (lang === "en" && EN_PASTE_TEXT[p.text]) || p.text, at: ago(i * 2820 + Math.floor(i / 6) * 86400),
  }));
  if (lang === "en") {
    const left = pastes.filter((p) => /[\u3040-\u30ff\u3400-\u9fff]/.test(p.text));
    if (left.length) throw new Error(`英語のペースト記録に和文が残っている: ${JSON.stringify(left.map((p) => p.text))}`);
  }
  return { now: NOW, clips, groups, snippets, daily, pastes, apps: APP_NAMES[lang], ui: uiStrings(catalog, lang) };
}

// 入力は ClipDex の HEAD から読む。working tree の Localizable.xcstrings には Xcode のビルドが出す差分が
// 乗っていることが多い (いつもの、Masa が restore で片付ける) ので、それを拾わない。
const read = (p) => JSON.parse(execFileSync("git", ["-C", root, "show", `HEAD:${p}`], { encoding: "utf8", maxBuffer: 64 << 20 }));
const catalog = read("ClipDex/Localizable.xcstrings");
const data = {
  ja: build(read("tools/demo/content.json"), catalog, "ja"),
  en: build(read("tools/demo/content-en.json"), catalog, "en"),
};
const banner = "// 生成物。手で直さない。node tools/app/gen-data.mjs <ClipDex> で作り直す。\n";
writeFileSync(out, `${banner}export const DATA = ${JSON.stringify(data, null, 2)};\n`);
console.log(`書いた: ${out} (ja clips ${data.ja.clips.length} / snippets ${data.ja.snippets.length})`);
