// FEATURES の実演だけが使うデモデータ。入口とスクショのデータ (app/data.js) に、レポートの期間で数字が変わるよう
// 古い日付の集計 (daily) を足す。app/data.js 自体は変えない (入口と App Store のスクショの数字を動かさない)。
//
// 足す日は決まった値 (乱数なし)。境目の前後に 1 日ずつ置く (基準日 2026-12-08):
//   直近 7 日 = 12-02〜 → 12-01 は外 / 直近 28 日 = 11-11〜 → 11-11 は内・11-10 は外
//   今月 = 12-01〜 → 12-01 は内・11-30 は外 / 今年 = 2026-01-01〜 → 01-01 は内・2025-12-31 は外
// 1 日の中身は ClipDex の tools/demo/seed.py の seed_daily と同じ式 (gen-data.mjs の daily と同じ) で展開する。
// 古い日は VS Code とテキストエディットも使っていたことにして、今年の内訳が週次と変わるようにする。
import { DATA } from "../app/data.js";

// [日付, コピー, ペースト, 山の時刻]
const OLDER = [
  ["2026-12-01", 46, 40, 13],
  ["2026-11-30", 29, 24, 20],
  ["2026-11-20", 53, 47, 11],
  ["2026-11-11", 61, 52, 15],
  ["2026-11-10", 35, 30, 10],
  ["2026-10-15", 57, 49, 14],
  ["2026-08-03", 44, 38, 16],
  ["2026-05-12", 39, 33, 9],
  ["2026-02-20", 50, 43, 17],
  ["2026-01-01", 12, 9, 21],
  ["2025-12-31", 18, 14, 22],
];

// アプリの割り方 (seed.py は copy_n // 3 など)。11 月より前は VS Code とテキストエディットが入る
const RECENT_APPS = { "com.apple.dt.Xcode": 3, "com.apple.Safari": 4, "com.google.Chrome": 5, "com.apple.Notes": 6 };
const OLD_APPS = { "com.microsoft.VSCode": 2, "com.apple.dt.Xcode": 4, "com.apple.Safari": 5, "com.apple.Notes": 6, "com.apple.TextEdit": 8 };

function day([date, copy, paste, peak]) {
  const chars = paste * 63;
  const hourlyCopy = {}, hourlyPaste = {};
  for (let h = 9; h < 23; h++) {
    const w = Math.max(1, 6 - Math.abs(h - peak));
    hourlyCopy[String(h).padStart(2, "0")] = Math.max(1, Math.floor((copy * w) / 40));
    hourlyPaste[String(h).padStart(2, "0")] = Math.max(1, Math.floor((paste * w) / 40));
  }
  const split = date >= "2026-11-01" ? RECENT_APPS : OLD_APPS;
  const apps = Object.fromEntries(Object.entries(split).map(([bundle, div]) => [bundle, { copyCount: Math.floor(copy / div), copyChars: Math.floor(chars / div) }]));
  const types = { code: Math.floor(paste / 3), url: Math.floor(paste / 6), number: Math.floor(paste / 8), natural: Math.floor(paste / 2) };
  return { date, copy, paste, hourlyCopy, apps, pasteCharsTotal: chars, hourlyPaste, types };
}

export const FEATURE_DAILY = [...DATA.ja.daily, ...OLDER.map(day)];

export const FEATURE_DATA = {
  ja: { ...DATA.ja, daily: FEATURE_DAILY },
  en: { ...DATA.en, daily: FEATURE_DAILY },
};
