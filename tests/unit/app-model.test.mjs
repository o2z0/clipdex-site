import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DATA } from "../../assets/lp/app/data.js";
import { visibleRows, relativeTime, reportFigures, heatAlpha, barRatio, searchSections, filterApps } from "../../assets/lp/app/model.js";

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
