import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DATA } from "../../assets/lp/app/data.js";
import { visibleRows, relativeTime } from "../../assets/lp/app/model.js";

const contentPath = join(homedir(), "Project-local/2026/ClipDex/tools/demo/content.json");
const content = JSON.parse(readFileSync(contentPath, "utf8"));

test("履歴の先頭は #3366FF で、件数は content.json の clips + 素材 A の画像 3 枚", () => {
  const rows = visibleRows(DATA.ja, { tab: "history" });
  assert.equal(rows[0].title, "#3366FF");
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
