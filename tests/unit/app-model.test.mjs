import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DATA } from "../../assets/lp/app/data.js";
import { visibleRows, relativeTime, reportFigures, heatAlpha, barRatio, searchSections, filterApps, selectionAfterDelete, capBand } from "../../assets/lp/app/model.js";
import { menuItems } from "../../assets/lp/app/menu.js";
import { hudText } from "../../assets/lp/app/hud.js";
import { FEATURE_DATA } from "../../assets/lp/features/data.js";

const contentPath = join(homedir(), "Project-local/2026/ClipDex/tools/demo/content.json");
const content = JSON.parse(readFileSync(contentPath, "utf8"));

test("履歴の先頭は灰の色見本 #6B7280 (実機の #3366FF を差し替え) で、件数は content.json の clips + 素材 A の画像 3 枚", () => {
  const rows = visibleRows(DATA.ja, { tab: "history" });
  assert.equal(rows[0].title, "#6B7280");
  assert.equal(rows.length, content.clips.length + 3);
});

test("履歴の相対時刻は素材 A の表示と同じ (たった今 / 9 分前 ×3 / 20 分前 / 41 分前)", () => {
  const rows = visibleRows(DATA.ja, { tab: "history" });
  assert.deepEqual(rows.slice(0, 6).map((r) => r.meta), ["たった今", "9 分前", "9 分前", "9 分前", "20 分前", "41 分前"]);
});

test("英語の相対時刻は単数形を使い分ける", () => {
  const now = DATA.en.now;
  const at = (sec) => new Date(Date.parse(now) - sec * 1000).toISOString();
  assert.equal(relativeTime(at(30), now, DATA.en.ui), "Just now");
  assert.equal(relativeTime(at(90), now, DATA.en.ui), "1 min ago");
  assert.equal(relativeTime(at(20 * 60 + 30), now, DATA.en.ui), "20 min ago");
  assert.equal(relativeTime(at(2 * 3600), now, DATA.en.ui), "2 hr ago");
});

test("すべて + ありがとう で、登録の「受領連絡」が一致箇所つきで出る", () => {
  const rows = visibleRows(DATA.ja, { tab: "all", query: "ありがとう" });
  const hit = rows.find((r) => r.title === "受領連絡");
  assert.ok(hit, "受領連絡が出ていない");
  assert.equal(hit.hitField, "sub");
  const [start, end] = hit.hit[0];
  assert.equal(hit.sub.slice(start, end), "ありがとう");
  assert.ok(rows.every((r) => r.kind === "snippet"));
});

test("日付の token「今日」は、now と同じ日の行だけを残す (1 件以上・全件が今日)", () => {
  const yesterday = new Date(Date.parse(DATA.ja.now) - 86400 * 1000).toISOString();
  const data = { ...DATA.ja, clips: [...DATA.ja.clips, { app: "com.apple.Safari", text: "昨日のコピー", at: yesterday }] };
  const all = visibleRows(data, { tab: "history" });
  const rows = visibleRows(data, { tab: "history", tokens: [{ axis: "date", value: "today" }] });
  assert.ok(rows.length >= 1);
  assert.equal(rows.length, all.length - 1);
  assert.ok(rows.every((r) => r.title !== "昨日のコピー"));
});

test("実演の途中でコピーした分 (added) は履歴の先頭に足される", () => {
  const rows = visibleRows(DATA.ja, { tab: "history", added: [{ app: "com.apple.Safari", text: "X" }] });
  assert.equal(rows[0].title, "X");
  assert.equal(rows[0].meta, "たった今");
  assert.equal(rows[0].app, "com.apple.Safari");
});

test("週次の内訳は素材 F と同じ 4 アプリ・同じ並び・同じ数と % (分母は内訳の合計)", () => {
  const f = reportFigures(DATA.ja, "week");
  assert.deepEqual(f.byApp.map((a) => [a.name, a.count, a.percent]), [
    ["Xcode", 100, "36%"], ["Safari", 73, "26%"], ["Chrome", 58, "21%"], ["Notes", 49, "18%"],
  ]);
  assert.equal(f.copies, 307);
  assert.equal(f.chars, 15972);
  assert.equal(f.range, "2026-12-02–2026-12-08");
});

test("ヒートマップは月曜始まり 7×24、最大は土曜 15 時の 10、段は 比×3 の切り捨てで [0.30, 0.62, 0.95]、0 は 0.06", () => {
  const f = reportFigures(DATA.ja, "week");
  assert.equal(f.heat.length, 7);
  assert.ok(f.heat.every((row) => row.length === 24));
  assert.equal(f.heatMax, 10);
  assert.equal(f.heat[5][15], 10);
  assert.equal(heatAlpha(0, 10), 0.06);
  assert.equal(heatAlpha(3, 10), 0.30);
  assert.equal(heatAlpha(4, 10), 0.62);
  assert.equal(heatAlpha(7, 10), 0.95);
  assert.equal(heatAlpha(10, 10), 0.95);
});

test("バーの幅は 8 + p×0.92 % の写像", () => {
  assert.equal(barRatio(0), 0.08);
  assert.equal(barRatio(100), 1);
  assert.ok(Math.abs(barRatio(35.714) - 0.4086) < 0.001);
});

test("横断検索 (ありがとう + 今日) は素材 D と同じ 2 節: 履歴 1 件 (FTS の snippet で 26 字 + ...) と登録 2 件", () => {
  const s = searchSections(DATA.ja, { query: "ありがとう", tokens: [{ axis: "date", value: "today" }] });
  assert.deepEqual(s.history.map((r) => r.title), ["レビューありがとうございます。指摘の 2 点、直して..."]);
  assert.deepEqual(s.history[0].hit, [[4, 9]]);
  assert.deepEqual(s.saved.map((r) => r.title), ["お礼", "受領連絡"]);
  assert.equal(s.saved[0].hitField, "sub");
});

test("フィルタの一覧のアプリは最後のコピーの新しい順に 9 個、10 個目からは「もっと見る」", () => {
  const a = filterApps(DATA.ja);
  assert.deepEqual(a.apps.map((x) => x.name), ["Figma", "Finder", "Xcode", "Safari", "Slack", "メモ", "Visual Studio Code", "Notion", "メール"]);
  assert.equal(a.more, true);
});

test("英語の履歴は素材 en/A の並び (Figma / Xcode / 画像 3 枚は 39 分前 / Safari)", () => {
  const rows = visibleRows(DATA.en, { tab: "history" });
  assert.deepEqual(rows.slice(0, 6).map((r) => [r.appName, r.meta]), [
    ["Figma", "Just now"], ["Xcode", "20 min ago"], ["Finder", "39 min ago"], ["Finder", "39 min ago"], ["Finder", "39 min ago"], ["Safari", "41 min ago"],
  ]);
});

// ---------------------------------------------------------------- FEATURES の部品 (Task 3)

// 期間の範囲は Swift の式 (ReportPageView.swift / AppCoordinator.swift:2641-2720) から手で出した日付。基準日は 2026-12-08
const RANGES = {
  today: ["2026-12-08", "2026-12-08"],
  week: ["2026-12-02", "2026-12-08"],     // 今日を含む 7 日
  last4: ["2026-11-11", "2026-12-08"],    // 今日を含む 28 日
  month: ["2026-12-01", "2026-12-31"],    // 暦月 (dateInterval(of: .month))、末日まで
  year: ["2026-01-01", "2026-12-31"],     // 暦年
};

function independentSums(daily, [from, to]) {
  const days = daily.filter((d) => d.date >= from && d.date <= to);
  let copies = 0, chars = 0, pastes = 0, pasteChars = 0, heat = 0, heatPaste = 0, apps = 0;
  for (const d of days) {
    copies += d.copy; pastes += d.paste; pasteChars += d.pasteCharsTotal;
    for (const a of Object.values(d.apps)) { chars += a.copyChars; apps += a.copyCount; }
    for (const n of Object.values(d.hourlyCopy)) heat += n;
    for (const n of Object.values(d.hourlyPaste)) heatPaste += n;
  }
  return { days: days.length, copies, chars, pastes, pasteChars, heat, heatPaste, apps };
}
const sumHeat = (h) => h.flat().reduce((a, b) => a + b, 0);

test("FEATURES のデータは境目の前後に 1 日ずつある (7 日目・28 日目・月初・年初)", () => {
  const dates = new Set(FEATURE_DATA.ja.daily.map((d) => d.date));
  for (const d of ["2026-12-02", "2026-12-01", "2026-11-11", "2026-11-10", "2026-12-01", "2026-11-30", "2026-01-01", "2025-12-31"]) {
    assert.ok(dates.has(d), `${d} が無い`);
  }
});

for (const [period, range] of Object.entries(RANGES)) {
  test(`レポート ${period}: 回数・文字数・内訳・ヒートマップが範囲 ${range.join("〜")} の日の合計と一致`, () => {
    const want = independentSums(FEATURE_DATA.ja.daily, range);
    assert.ok(want.days > 0);
    const f = reportFigures(FEATURE_DATA.ja, period);
    assert.equal(f.copies, want.copies);
    assert.equal(f.chars, want.chars);
    assert.equal(f.pastes, want.pastes);
    assert.equal(f.pasteChars, want.pasteChars);
    assert.equal(f.byApp.reduce((n, a) => n + a.count, 0), want.apps);
    assert.equal(f.range, range[0] === range[1] ? range[0] : `${range[0]}–${range[1]}`);
    if (period === "today") {
      assert.equal(f.heat, undefined);
    } else {
      assert.equal(sumHeat(f.heat), want.heat);
      assert.equal(sumHeat(reportFigures(FEATURE_DATA.ja, period, { axis: "paste" }).heat), want.heatPaste);
    }
  });
}

test("レポートの期間で数字が変わる (今日 < 週次 < 直近 4 週 < 今年、今月は週次より多い)", () => {
  const c = (p) => reportFigures(FEATURE_DATA.ja, p).copies;
  assert.ok(c("today") < c("week") && c("week") < c("last4") && c("last4") < c("year"));
  assert.ok(c("month") > c("week"));
});

test("今年の内訳は 6 アプリ = 上位 5 + その他 (ui の訳)。同数は bundleId の昇順", () => {
  const f = reportFigures(FEATURE_DATA.ja, "year");
  assert.equal(f.byApp.length, 6);
  assert.equal(f.byApp[5].bundle, null);
  assert.equal(f.byApp[5].name, "その他");
  assert.equal(reportFigures(FEATURE_DATA.en, "year").byApp[5].name, "Other");
});

test("種類の内訳はコード → URL → 数値 → 自然文の順を同数の決め手に、多い順 (TypeBreakdownSlice.swift)", () => {
  const f = reportFigures(FEATURE_DATA.ja, "week");
  const want = independentSums(FEATURE_DATA.ja.daily, RANGES.week);
  assert.deepEqual(f.byType.map((t) => t.key), ["natural", "code", "url", "number"]);
  assert.equal(f.byType.reduce((n, t) => n + t.count, 0), FEATURE_DATA.ja.daily
    .filter((d) => d.date >= RANGES.week[0] && d.date <= RANGES.week[1])
    .reduce((n, d) => n + Object.values(d.types).reduce((a, b) => a + b, 0), 0));
  assert.ok(want.pastes > 0);
});

test("入口のデータ (app/data.js) の週次は今のまま (FEATURES の日を足しても入口の数字は動かない)", () => {
  const f = reportFigures(DATA.ja, "week");
  assert.equal(f.copies, 307);
  assert.equal(FEATURE_DATA.ja.daily.length > DATA.ja.daily.length, true);
});

test("履歴から登録した行 (addedSnippets) は、そのグループの先頭とすべての先頭に出る", () => {
  const added = [{ group: "g0", text: "X", app: "com.apple.Safari" }];
  assert.equal(visibleRows(DATA.ja, { tab: "g0", addedSnippets: added })[0].sub, "X");
  assert.equal(visibleRows(DATA.ja, { tab: "all", addedSnippets: added })[0].sub, "X");
  assert.ok(visibleRows(DATA.ja, { tab: "g1", addedSnippets: added }).every((r) => r.sub !== "X"));
});

test("登録の題は本文の最初の空でない行 (SnippetPromotion.swift、40 字まで)", () => {
  const rows = visibleRows(DATA.ja, { tab: "g0", addedSnippets: [{ group: "g0", text: "\n  一行目  \n二行目" }] });
  assert.equal(rows[0].title, "一行目");
});

test("削除した登録 (removed) は出ない。key は DATA[lang].snippets の添字", () => {
  const key = DATA.ja.snippets.findIndex((s) => s.title === "お礼");
  const rows = visibleRows(DATA.ja, { tab: "all", removed: [key] });
  assert.ok(rows.every((r) => r.title !== "お礼"));
  assert.equal(rows.length, DATA.ja.snippets.length - 1);
  assert.equal(visibleRows(DATA.ja, { tab: "all" }).find((r) => r.title === "お礼").key, key);
});

test("削除のあとの選択は、消えた行の直後で残る行。無ければ最後に残る行 (RowSelectionSuccessor.swift)", () => {
  assert.equal(selectionAfterDelete(5, [1]), 1);
  assert.equal(selectionAfterDelete(5, [4]), 3);
  assert.equal(selectionAfterDelete(5, [1, 2]), 1);
  assert.equal(selectionAfterDelete(1, [0]), null);
});

test("英語のペースト記録に和文が無い", () => {
  for (const p of DATA.en.pastes) assert.doesNotMatch(p.text, /[぀-ヿ一-鿿]/, p.text);
});

test("右クリックのメニュー: App Store 版のテキスト行 = 取り出し → 逆側の書式 → コピー → 登録 → 区切り → 削除", () => {
  const items = menuItems(DATA.ja.ui, { edition: "mas", kind: "text" });
  assert.deepEqual(items.map((i) => i.id), ["paste", "inverse", "copy", "save", "sep", "delete"]);
  assert.deepEqual(items.map((i) => i.label).filter(Boolean),
    ["コピーして元のアプリへ", "プレーンテキストでコピーして元のアプリへ", "コピー", "登録したものに保存", "削除"]);
});

test("右クリックのメニュー: フル版は「貼り付け」、画像の行は逆側の書式が無い、英語", () => {
  assert.equal(menuItems(DATA.ja.ui, { edition: "full", kind: "text" })[0].label, "貼り付け");
  assert.equal(menuItems(DATA.ja.ui, { edition: "full", kind: "text" })[1].label, "書式なしで貼り付け");
  assert.deepEqual(menuItems(DATA.en.ui, { edition: "mas", kind: "image" }).map((i) => i.id), ["paste", "copy", "save", "sep", "delete"]);
  assert.equal(menuItems(DATA.en.ui, { edition: "mas", kind: "image" })[0].label, "Copy & Switch Back");
});

test("取り消しの HUD は「元に戻す: 削除」/ 「Undo: Delete」", () => {
  assert.equal(hudText(DATA.ja.ui, "undo-delete"), "元に戻す: 削除");
  assert.equal(hudText(DATA.en.ui, "undo-delete"), "Undo: Delete");
  assert.equal(hudText(DATA.en.ui, null), null);
});

test("上限の帯: Free はテキスト 10 / 素材 5、Pro はどちらも 300 (SnippetLimit.swift:6-7,31-36)。残り 2 件以下は警告", () => {
  const free = capBand(DATA.ja, {}, "free");
  assert.deepEqual(free.map((c) => [c.key, c.n, c.limit, c.warn]), [["Text %lld / %lld", 7, 10, false], ["Media %lld / %lld", 3, 5, true]]);
  const pro = capBand(DATA.ja, {}, "pro");
  assert.deepEqual(pro.map((c) => [c.key, c.n, c.limit, c.warn]), [["Text %lld / %lld", 7, 300, false], ["Media %lld / %lld", 3, 300, false]]);
  // 登録 1 件でテキスト 8 = Free は残り 2 で警告、Pro は警告なし。削除 1 件で 6
  const added = { addedSnippets: [{ group: "g0", text: "X" }] };
  assert.deepEqual(capBand(DATA.ja, added, "free").map((c) => [c.n, c.warn]), [[8, true], [3, true]]);
  assert.deepEqual(capBand(DATA.ja, added, "pro").map((c) => [c.n, c.warn]), [[8, false], [3, false]]);
  assert.equal(capBand(DATA.ja, { removed: [3] }, "pro")[0].n, 6);
  assert.equal(capBand(DATA.ja, {}, undefined)[0].limit, 10);   // 既定は Free (入口)
});
