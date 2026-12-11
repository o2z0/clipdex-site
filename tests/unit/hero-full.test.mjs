// フル版の入口の実演の台本 (DOM は使わない。行き先の矩形は表で偽装する)
// フル版で見せるのは 自動ペースト・Paste Stack・ペースト記録 の 3 つ (spec「台本」)。
import { test } from "node:test";
import assert from "node:assert/strict";
import { compile, sample, markTime, span } from "../../assets/lp/puppet/script.js";
import { SCRIPT_FULL, TARGET_FULL as T, viewAtFull, stepsFullFor, QUERY_FULL } from "../../assets/lp/hero/script-full.js";
import { STAGE_TEXT, fieldsFor } from "../../assets/lp/hero/desktop.js";
import { DATA } from "../../assets/lp/app/data.js";

const RECTS = {
  [T.name]: { x: 95, y: 226, w: 122, h: 22 },
  [T.change]: { x: 95, y: 286, w: 375, h: 22 },
  [T.date]: { x: 95, y: 346, w: 140, h: 22 },
  [T.os]: { x: 95, y: 406, w: 110, h: 22 },
  [T.caret]: { x: 694, y: 133, w: 2, h: 17 },
  [T.pickRow0]: { x: 820, y: 141, w: 220, h: 69 },
  [T.pickRow2]: { x: 820, y: 291, w: 220, h: 69 },
  [T.archiveNav]: { x: 150, y: 190, w: 140, h: 26 },
  [T.archiveSearch]: { x: 420, y: 106, w: 700, h: 26 },
  [T.archiveRow]: { x: 420, y: 230, w: 480, h: 72 },
};
const resolve = (target) => {
  const r = RECTS[target];
  if (!r) throw new Error(`表に無い行き先: ${target}`);
  return r;
};

function setup(lang = "ja") {
  const plan = compile(stepsFullFor(lang), { resolve, from: [640, 600] });
  const api = { span: (name) => span(plan, name) };
  const data = { lang, text: STAGE_TEXT[lang], now: DATA[lang].now };
  const at = (t) => viewAtFull(sample(plan, t), api, data);
  const value = (key) => fieldsFor(STAGE_TEXT[lang], "full").find((f) => f.key === key).value;
  return { plan, api, data, at, value };
}

test("場面の合図が autopaste < stack < still < archive の順、章は 3 つ", () => {
  const { plan } = setup();
  const order = ["autopaste", "stack", "still", "archive"].map((m) => markTime(plan, m));
  for (const t of order) assert.ok(Number.isFinite(t), `引けない合図がある: ${order}`);
  for (let i = 1; i < order.length; i++) assert.ok(order[i - 1] < order[i], `順が違う: ${order}`);
  assert.deepEqual(SCRIPT_FULL.chapters.map((c) => c.at), ["autopaste", "stack", "archive"]);
});

test("フル版のブラウザは 4 つの欄 (App Store 版は 3 つのまま)", () => {
  assert.deepEqual(fieldsFor(STAGE_TEXT.ja, "full").map((f) => f.key), ["name", "change", "date", "os"]);
  assert.deepEqual(fieldsFor(STAGE_TEXT.ja, "mas").map((f) => f.key), ["name", "change", "date"]);
});

test("autopaste: ピッカーで選んで ↵ を押すと、そのまま貼られる (⌘V は一度も出ない)", () => {
  const { plan, api, at, data, value } = setup();
  const [enterA, enterB] = api.span("key-enter");
  assert.equal(at(enterA - 0.01).editor.text, data.text.draft);
  assert.equal(at(enterA - 0.01).front, "picker");
  const after = at(enterA + 0.2);
  assert.equal(after.front, "editor");
  assert.equal(after.picker, null);
  assert.equal(after.editor.text, data.text.draft + value("name"));
  assert.equal(at(enterB).keys, null);
  for (let t = markTime(plan, "autopaste"); t < markTime(plan, "stack"); t += 0.05) {
    assert.notEqual(at(t).keys, "⌘V", `t=${t}`);
  }
});

test("stack: ⇧↵ までパネルは出ず、⇧↵ のあと 3 件がコピーした順に積まれる", () => {
  const { api, at, value } = setup();
  const [a] = api.span("key-stack");
  assert.equal(at(a - 0.01).stack, null);
  assert.equal(at(a + 0.05).keys, "⇧↵");
  const view = at(a + 0.2);
  assert.deepEqual(view.stack, { items: [value("change"), value("date"), value("os")], next: 0, collecting: false });
  assert.equal(view.front, "editor");
  assert.equal(view.picker, null);
});

test("stack: ピッカーでは 3 行が選ばれている (クリック + ⇧クリック)", () => {
  const { api, at } = setup();
  const [, b] = api.span("pick-b");
  assert.deepEqual(at(b).picker.selected, [0, 1, 2]);
  const [, a] = api.span("pick-a");
  assert.deepEqual(at(a).picker.selected, [0]);
});

test("stack: ⌘V のたびに next が 1 進み、エディタに 1 件ずつ増える", () => {
  const { api, at, data, value } = setup();
  const items = [value("change"), value("date"), value("os")];
  let text = data.text.draft + value("name");
  for (let i = 1; i <= 3; i++) {
    const [a, b] = api.span(`key-paste${i}`);
    const pressing = at(a + 0.05);
    assert.equal(pressing.keys, "⌘V");
    assert.equal(pressing.stack.next, i - 1);
    assert.equal(pressing.editor.text, text);
    text += `\n${items[i - 1]}`;
    assert.equal(at(b).stack.next, i);
    assert.equal(at(b).editor.text, text);
  }
});

test("stack: 3 件貼り終えたあと esc でパネルが閉じる", () => {
  const { api, at } = setup();
  const [a, b] = api.span("key-esc");
  assert.equal(at(a - 0.01).stack.next, 3);
  assert.equal(at(a + 0.05).keys, "esc");
  assert.equal(at(b).stack, null);
});

test("still (動きを減らす人の止めた場面) は Paste Stack の途中", () => {
  const { plan, at } = setup();
  const view = at(markTime(plan, "still"));
  assert.ok(view.stack, "パネルが出ている");
  assert.ok(view.stack.next > 0 && view.stack.next < 3, `next=${view.stack.next}`);
});

test("archive: ペースト記録のページに、貼った 4 件が新しい順に並び、検索の語が打たれる", () => {
  const { plan, at, value } = setup();
  assert.equal(at(markTime(plan, "archive")).main.page, "clipboard");
  const end = at(plan.duration);
  assert.equal(end.front, "main");
  assert.equal(end.main.page, "archive");
  assert.deepEqual(end.main.pasted.map((p) => p.text), [value("os"), value("date"), value("change"), value("name")]);
  assert.ok(end.main.pasted.every((p) => p.app === "com.apple.TextEdit"));
  assert.equal(end.main.query, QUERY_FULL.ja);
  assert.ok(value("change").includes(QUERY_FULL.ja), "検索の語は貼った変更点に当たる");
  assert.deepEqual(end.main.selected, [0]);
  const en = setup("en");
  assert.equal(en.at(en.plan.duration).main.query, QUERY_FULL.en);
  assert.ok(en.value("change").includes(QUERY_FULL.en));
});

test("貼ったものは貼った時点からペースト記録に入る", () => {
  const { api, at } = setup();
  const [a] = api.span("key-enter");
  assert.equal(at(a - 0.01).main.pasted.length, 0);
  assert.equal(at(a + 0.2).main.pasted.length, 1);
  const [, b] = api.span("key-paste2");
  assert.equal(at(b).main.pasted.length, 3);
});

test("区間が引けないとき (台本を組む前) は最初の場面", () => {
  const data = { lang: "ja", text: STAGE_TEXT.ja, now: DATA.ja.now };
  const view = viewAtFull({ t: 0, typed: {}, scene: null }, null, data);
  assert.equal(view.front, "browser");
  assert.equal(view.main.added.length, 0);
  assert.equal(view.picker, null);
  assert.equal(view.stack, null);
  assert.equal(view.mainZoom, 0);
});

test("履歴の先頭は最後にコピーしたもの (ピッカーの 1 行目 = 対応 OS、3 行目 = 変更点)", async () => {
  const { visibleRows } = await import("../../assets/lp/app/model.js");
  const { api, at, value } = setup();
  const view = at(api.span("pick-a")[0]);
  const rows = visibleRows(DATA.ja, { tab: "history", added: view.picker.added });
  assert.deepEqual(rows.slice(0, 4).map((r) => r.title), [value("os"), value("date"), value("change"), value("name")]);
  assert.equal(rows[0].app, "com.apple.Safari");
});

test("エディタのキャレットへのクリックは track (本文が増えるとキャレットが動く。組み立て時の位置だと 2 回目が古い位置を押す)", () => {
  for (const lang of ["ja", "en"]) {
    const clicks = stepsFullFor(lang).filter((s) => s.click === T.caret);
    assert.equal(clicks.length, 2);
    for (const c of clicks) assert.equal(c.track, true, `${lang} ${c.as}`);
  }
});
