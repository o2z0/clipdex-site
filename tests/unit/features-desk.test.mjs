// FEATURES の偽デスクトップに足した部品 (DOM を使わない部分: 文言表・配置・純関数)。DOM の要る検査は probe で
import { test } from "node:test";
import assert from "node:assert/strict";
import { STAGE_TEXT, LAYOUT, SPACE, KEY_GLYPHS } from "../../assets/lp/hero/desktop.js";
import { readFileSync } from "node:fs";
import { lerpPoint, formView, collectedCount } from "../../assets/lp/hero/features-desk.js";
import { stackLines } from "../../assets/lp/app/stack-panel.js";
import { DATA } from "../../assets/lp/app/data.js";

const JA = /[぀-ヿ㐀-鿿]/;

test("新しい舞台の語に、英語の側へ日本語が混ざらない", () => {
  const en = STAGE_TEXT.en;
  const strings = [en.finder.title, en.finder.sub, en.form.url, en.form.title, en.form.submit, ...en.form.fields.map((f) => f.label)];
  for (const s of strings) assert.ok(s && !JA.test(s), `英語に日本語: ${s}`);
  for (const s of [STAGE_TEXT.ja.finder.title, STAGE_TEXT.ja.form.title]) assert.ok(JA.test(s), `日本語側が日本語でない: ${s}`);
  assert.equal(STAGE_TEXT.ja.form.fields.length, 3);
  assert.equal(STAGE_TEXT.en.form.fields.length, 3);
});

test("Finder とフォームの置き場が 1280×720 に収まる", () => {
  for (const key of ["finder", "form"]) {
    const b = LAYOUT[key];
    assert.ok(b.x >= 0 && b.y >= 0, `${key} が負`);
    assert.ok(b.x + b.w <= SPACE.width && b.y + b.h <= SPACE.height, `${key} がはみ出す`);
  }
});

test("lerpPoint: 端点と中間、範囲外は端に止める", () => {
  assert.deepEqual(lerpPoint({ x: 0, y: 100 }, { x: 200, y: 0 }, 0), { x: 0, y: 100 });
  assert.deepEqual(lerpPoint({ x: 0, y: 100 }, { x: 200, y: 0 }, 0.5), { x: 100, y: 50 });
  assert.deepEqual(lerpPoint({ x: 0, y: 100 }, { x: 200, y: 0 }, 1), { x: 200, y: 0 });
  assert.deepEqual(lerpPoint({ x: 0, y: 0 }, { x: 10, y: 10 }, 2), { x: 10, y: 10 });
  assert.deepEqual(lerpPoint({ x: 0, y: 0 }, { x: 10, y: 10 }, -1), { x: 0, y: 0 });
});

test("formView: 貼った件数の分だけ上の欄から埋まり、次の欄にフォーカス", () => {
  const items = ["a", "b", "c"];
  assert.deepEqual(formView(items, 0), { values: ["", "", ""], focus: 0 });
  assert.deepEqual(formView(items, 1), { values: ["a", "", ""], focus: 1 });
  assert.deepEqual(formView(items, 3), { values: ["a", "b", "c"], focus: null });
  assert.deepEqual(formView(items, 9), { values: ["a", "b", "c"], focus: null });
  assert.deepEqual(formView(["a"], 1), { values: ["a", "", ""], focus: 1 });   // 積んだ分が足りなくても欄は 3 つ
});

test("collectedCount: 時刻までにコピーされた件数", () => {
  const times = [1, 2.5, 4];
  assert.equal(collectedCount(times, 0.9), 0);
  assert.equal(collectedCount(times, 1), 1);
  assert.equal(collectedCount(times, 3), 2);
  assert.equal(collectedCount(times, 99), 3);
});

test("stackLines: 集める最中は空でも「コピーすると積まれます」、選んで積んだ空は「すべて貼り付けました」", () => {
  for (const lang of ["ja", "en"]) {
    const ui = DATA[lang].ui;
    const collecting = stackLines(ui, { items: [], next: 0, collecting: true });
    assert.equal(collecting.empty, ui["Copy items to add them"]);
    assert.equal(collecting.status, ui["Copy items to add them"]);
    const done = stackLines(ui, { items: ["x"], next: 1, collecting: false });
    assert.equal(done.empty, ui["All items pasted"]);
    assert.equal(done.status, ui["All items pasted"]);
    // 集めている最中で 1 件以上あれば、まだ貼っていなくても「次: …」(積んだ時点で先頭が pasteboard に載る)
    const some = stackLines(ui, { items: ["x", "y"], next: 0, collecting: true });
    assert.equal(some.empty, null);
    assert.equal(some.status, ui["Next: %@ · %lld left"].replace("%@", "x").replace("%lld", "2"));
    // 選んで積む: 貼る前は状態の行なし (これまでどおり)
    assert.equal(stackLines(ui, { items: ["x", "y"], next: 0, collecting: false }).status, null);
  }
});

// キーキャップに出す字のうち英数字以外は、組んだ時点で一度組んでおく (desktop.js の KEY_GLYPHS)。
// 「↵」のように system-ui に無い字は初めて組むときだけ約 38ms かかり、再生中だとコマが落ちる (2026-12-15)。
// 台本の表に字を足したら KEY_GLYPHS にも足す
test("KEY_GLYPHS は台本のキーキャップに出る英数字以外の字を全部含む", () => {
  const src = (f) => readFileSync(new URL(`../../assets/lp/${f}`, import.meta.url), "utf8");
  const blocks = [
    ...[...src("features/chapters.js").matchAll(/keysAt\(ctx, \{([\s\S]*?)\}\)/g)].map((m) => m[1]),
    ...[...src("features/chapters.js").matchAll(/v\.keys = ("[^"]*")/g)].map((m) => m[1]),
    ...["hero/script-mas.js", "hero/script-full.js"].map((f) => src(f).match(/const KEY = \{([\s\S]*?)\};/)[1]),
  ];
  assert.ok(blocks.length >= 8, `表が見つからない (${blocks.length})`);
  const used = new Set();
  for (const b of blocks) for (const [, value] of b.matchAll(/:\s*"([^"]*)"/g)) for (const ch of value) if (ch.charCodeAt(0) > 127) used.add(ch);
  for (const b of blocks) for (const [, value] of b.matchAll(/^"([^"]*)"$/g)) for (const ch of value) if (ch.charCodeAt(0) > 127) used.add(ch);
  assert.ok(used.has("↵"), "↵ を拾えていない (抽出が壊れている)");
  const missing = [...used].filter((ch) => !KEY_GLYPHS.includes(ch));
  assert.deepEqual(missing, [], `KEY_GLYPHS に無い字: ${missing.join(" ")}`);
});
