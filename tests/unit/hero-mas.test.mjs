// App Store 版の入口の実演の台本 (DOM は使わない。行き先の矩形は表で偽装する)
import { test } from "node:test";
import assert from "node:assert/strict";
import { compile, sample, markTime, span } from "../../assets/lp/puppet/script.js";
import { SCRIPT_MAS, TARGET, viewAtMas, stepsFor, QUERY } from "../../assets/lp/hero/script-mas.js";
import { STAGE_TEXT } from "../../assets/lp/hero/desktop.js";
import { DATA } from "../../assets/lp/app/data.js";
import { visibleRows } from "../../assets/lp/app/model.js";

// space (1280×720) の矩形。値は偽デスクトップの置き場の近似
const RECTS = {
  [TARGET.name]: { x: 95, y: 246, w: 122, h: 22 },
  [TARGET.change]: { x: 95, y: 318, w: 375, h: 22 },
  [TARGET.caret]: { x: 694, y: 133, w: 2, h: 17 },
  [TARGET.pickRow]: { x: 820, y: 141, w: 220, h: 69 },
  [TARGET.search]: { x: 420, y: 106, w: 700, h: 26 },
  [TARGET.report]: { x: 150, y: 212, w: 140, h: 26 },
};
const resolve = (target) => {
  const r = RECTS[target];
  if (!r) throw new Error(`表に無い行き先: ${target}`);
  return r;
};

function setup(lang = "ja") {
  const plan = compile(stepsFor(lang), { resolve, from: [640, 600] });
  const api = { span: (name) => span(plan, name) };
  const data = { lang, text: STAGE_TEXT[lang], now: DATA[lang].now };
  const at = (t) => viewAtMas(sample(plan, t), api, data);
  return { plan, api, data, at };
}

test("場面の合図が copy < summon < paste < search < still < report の順", () => {
  const { plan } = setup();
  const order = ["copy", "summon", "paste", "search", "still", "report"].map((m) => markTime(plan, m));
  for (const t of order) assert.ok(Number.isFinite(t), `引けない合図がある: ${order}`);
  for (let i = 1; i < order.length; i++) assert.ok(order[i - 1] < order[i], `順が違う: ${order}`);
  assert.deepEqual(SCRIPT_MAS.chapters.map((c) => c.at), ["copy", "summon", "paste", "search", "report"]);
});

test("copy の終わり: 履歴の先頭がブラウザでコピーした文字列で、アプリは Safari", () => {
  const { plan, at, data } = setup();
  const view = at(markTime(plan, "summon") - 0.01);
  const rows = visibleRows(DATA.ja, { tab: "history", added: view.main.added });
  const change = data.text.fields.find((f) => f.key === "change").value;
  const name = data.text.fields.find((f) => f.key === "name").value;
  assert.equal(rows[0].title, change);
  assert.equal(rows[0].app, "com.apple.Safari");
  assert.equal(rows[1].title, name);
  assert.equal(view.front, "browser");
});

test("copy の前半: 1 つ目の ⌘C の前は履歴に足されていない", () => {
  const { api, at } = setup();
  const [a] = api.span("key-copy-name");
  assert.equal(at(a - 0.01).main.added.length, 0);
  assert.equal(at(a + 0.2).main.added.length, 1);
});

test("summon: ⇧⌘V のあとピッカーが前に出て、履歴に今のコピーが並ぶ", () => {
  const { api, at } = setup();
  const [, b] = api.span("key-summon");
  const view = at(b);
  assert.equal(view.front, "picker");
  assert.equal(view.picker.added.length, 2);
  assert.equal(view.keys, null);
  const [a] = api.span("key-summon");
  assert.equal(at(a + 0.1).keys, "⇧⌘V");
});

test("paste: ↵ の直後はエディタに戻るだけで本文は変わらない。⌘V を押して初めて貼られる", () => {
  const { api, at, data } = setup();
  const change = data.text.fields.find((f) => f.key === "change").value;
  const [enterA, enterB] = api.span("key-enter");
  const afterEnter = at(enterA + 0.2);
  assert.equal(afterEnter.front, "editor");
  assert.equal(afterEnter.editor.text, data.text.draft);
  assert.equal(at(enterB + 0.3).editor.text, data.text.draft, "↵ から ⌘V までの間も本文はそのまま");

  const [pasteA, pasteB] = api.span("key-paste");
  const pressing = at(pasteA + 0.05);
  assert.equal(pressing.keys, "⌘V");
  assert.equal(pressing.editor.text, data.text.draft);
  assert.equal(at(pasteB).editor.text, data.text.draft + change);
});

test("search: 統合窓が正面に寄り、検索の語が打たれる", () => {
  const { plan, at } = setup();
  const view = at(markTime(plan, "still"));
  assert.equal(view.front, "main");
  assert.equal(view.mainZoom, 1);
  assert.equal(view.main.page, "clipboard");
  assert.equal(view.main.query, QUERY.ja);
  assert.equal(setup("en").at(markTime(setup("en").plan, "still")).main.query, QUERY.en);
});

test("report: レポートの項目を押したらレポートのページ", () => {
  const { plan, at } = setup();
  assert.equal(at(markTime(plan, "report")).main.page, "clipboard");
  assert.equal(at(plan.duration).main.page, "report");
});

test("どの t でも Paste Stack は出ない (App Store 版)", () => {
  const { plan, at } = setup();
  for (let t = 0; t <= plan.duration; t += 0.05) assert.equal(at(t).stack, null, `t=${t}`);
});

test("区間が引けないとき (台本を組む前) は最初の場面", () => {
  const data = { lang: "ja", text: STAGE_TEXT.ja, now: DATA.ja.now };
  const view = viewAtMas({ t: 0, typed: {}, scene: null }, null, data);
  assert.equal(view.front, "browser");
  assert.equal(view.main.added.length, 0);
  assert.equal(view.picker, null);
  assert.equal(view.mainZoom, 0);
});
