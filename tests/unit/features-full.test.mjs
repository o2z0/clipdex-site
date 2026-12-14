// FEATURES のフル版の台本 (9 章)。的は全部 track なので resolve は何も測らない (features-mas.test.mjs と同じ組み方)。
import { test } from "node:test";
import assert from "node:assert/strict";
import { compile, sample, markTime, span } from "../../assets/lp/puppet/script.js";
import { chapterIndexAt } from "../../assets/lp/demo/player.js";
import { FEATURE_TARGET } from "../../assets/lp/features/script-mas.js";
import { FEATURES_FULL, stepsFull, viewAtFeaturesFull } from "../../assets/lp/features/script-full.js";
import { STAGE_TEXT, fieldsFor } from "../../assets/lp/hero/desktop.js";
import { DATA } from "../../assets/lp/app/data.js";
import { visibleRows, searchSections } from "../../assets/lp/app/model.js";

const resolve = () => null;

function setup(lang = "ja") {
  const plan = compile(stepsFull(lang), { resolve, from: [640, 640], guess: () => [640, 360] });
  const api = { span: (name) => span(plan, name), markTime: (id) => markTime(plan, id) };
  const data = { lang, text: STAGE_TEXT[lang], now: DATA[lang].now };
  const at = (t) => viewAtFeaturesFull(sample(plan, t), api, data);
  const mark = (id) => markTime(plan, id);
  const sp = (name) => {
    const r = api.span(name);
    assert.ok(Array.isArray(r), `台本に区間が無い: ${name}`);
    return r;
  };
  const value = (key) => fieldsFor(STAGE_TEXT[lang], "full").find((f) => f.key === key).value;
  return { plan, api, data, at, mark, sp, value, D: DATA[lang] };
}

const IDS = ["autopaste", "registered", "drag", "search", "picker", "collect", "stack", "report", "archive"];

test("章は 9 つ、この順で、コピーしながら積む は 選んだ順に貼る の前", () => {
  assert.deepEqual(FEATURES_FULL.chapters.map((c) => c.at), IDS);
  assert.deepEqual(FEATURES_FULL.chapters.map((c) => c.info), IDS.map((id) => `feat-${id}`));
  assert.ok(IDS.indexOf("collect") < IDS.indexOf("stack"));
  for (const c of FEATURES_FULL.chapters) {
    assert.ok(c.label.ja && c.label.en, `ラベルが無い: ${c.at}`);
    assert.doesNotMatch(c.label.en, /[぀-ヿ一-鿿]/);
  }
  const { mark } = setup();
  const times = IDS.map(mark);
  for (let i = 1; i < times.length; i++) assert.ok(times[i - 1] < times[i], `順が違う: ${times}`);
  assert.equal(times[0], 0);
  assert.ok(mark("still") > times[0] && mark("still") < times[1], "still は 1 章目の中");
});

test("台本の的は全部 FEATURE_TARGET の中のセレクタ", () => {
  const known = new Set(Object.values(FEATURE_TARGET));
  for (const lang of ["ja", "en"]) {
    for (const s of stepsFull(lang)) {
      for (const k of ["move", "click", "drag"]) if (typeof s[k] === "string") assert.ok(known.has(s[k]), `表に無い的: ${s[k]}`);
    }
  }
});

test("autopaste: 2 行を選んで ↵ だけで本文が変わる (⌘V は押さない)", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark, data, value } = setup(lang);
    const [enterA, enterB] = sp("key-autopaste");
    assert.equal(at(enterA - 0.01).editor.text, data.text.draft);
    const done = at(enterB);
    assert.equal(done.editor.text, data.text.draft + value("name") + "\n" + value("change"));
    assert.equal(done.front, "editor");
    for (let t = 0; t < mark("registered"); t += 0.05) assert.notEqual(at(t).keys, "⌘V", `t=${t}`);
  }
});

test("registered: フル版でも保存 → 削除 → ⌘Z の流れ (メニューの文言は版で menu.js が変える)", () => {
  const { at, sp } = setup();
  assert.equal(at(sp("r-save")[1] + 0.01).main.addedSnippets.length, 1);
  const del = at(sp("key-delete")[1]);
  assert.equal(del.main.removed.length, 1);
  assert.equal(del.main.hud, null);
  const undo = at(sp("key-undo")[1]);
  assert.equal(undo.main.removed.length, 0);
  assert.equal(undo.main.hud, "undo-delete");
});

test("drag: テキスト → エディタ、画像 (chart.png) → Finder の両方", () => {
  for (const lang of ["ja", "en"]) {
    const { at, mark, data, value } = setup(lang);
    const end = at(mark("search") - 0.01);
    assert.equal(end.editor.text, data.text.draft + value("change"));
    assert.deepEqual(end.finder.files.map((f) => f.name), ["chart.png"]);
  }
});

test("search: フル版も 2 節 → Slack + 今日 で履歴 1 件", () => {
  for (const lang of ["ja", "en"]) {
    const { at, mark, D } = setup(lang);
    const end = at(mark("picker") - 0.01);
    const s = searchSections(D, end.main);
    assert.deepEqual([s.history.length, s.saved.length], [1, 0]);
  }
});

test("picker: 定型文のタブで 2 を押すと、そのまま貼られる", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark, data, D } = setup(lang);
    const second = visibleRows(D, { tab: "g0" })[1].sub;
    const [numA, numB] = sp("key-num-picker");
    assert.equal(at(numA + 0.05).keys, "2");
    assert.equal(at(numA - 0.01).editor.text, data.text.draft);
    assert.equal(at(numB).editor.text, data.text.draft + second);
    assert.equal(at(numB).front, "editor");
    for (let t = mark("picker"); t < mark("collect"); t += 0.05) assert.notEqual(at(t).keys, "⌘V", `t=${t}`);
  }
});

test("collect: ⌥⇧⌘C で集める表示 → ブラウザで 3 か所 ⌘C → パネルに 1 → 2 → 3 件 (コピーした順)", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark, value } = setup(lang);
    assert.equal(at(mark("collect")).stack, null);
    const [, startB] = sp("key-collect");
    const started = at(startB);
    assert.deepEqual(started.stack, { items: [], next: 0, collecting: true });
    assert.equal(started.keys, null);
    assert.equal(at(startB - 0.1).keys, "⌥⇧⌘C");
    const keys = ["name", "change", "date"];
    keys.forEach((key, i) => {
      const [a, b] = sp(`c-copy-${key}`);
      assert.equal(at(a - 0.01).stack.items.length, i, `${key} の前`);
      assert.equal(at(b).stack.items.length, i + 1, `${key} の後`);
      assert.equal(at(a + 0.05).keys, "⌘C");
    });
    const end = at(mark("stack") - 0.01);
    assert.deepEqual(end.stack.items, keys.map(value));
    assert.equal(end.stack.collecting, true);
    assert.equal(end.front, "browser");
  }
});

test("stack: 履歴で 3 行 → ⇧↵ → パネルにコピーした順 → フォームで ⌘V のたびに 1 件、残り 2 → 1 → 0", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark, D } = setup(lang);
    const head = at(mark("stack"));
    assert.equal(head.stack, null, "集める章のパネルを引き継がない");
    assert.deepEqual(head.form.values, ["", "", ""]);
    const rows = visibleRows(D, { tab: "history", added: head.main.added });
    assert.deepEqual(at(sp("st-pick-b")[1]).main.selected, [0, 1, 2]);
    assert.equal(at(sp("st-pick-b")[0] + 0.05).keys, "⇧");
    const [, stackB] = sp("key-stack");
    const stacked = at(stackB);
    const copyOrder = rows.slice(0, 3).map((r) => r.title).reverse();
    assert.deepEqual(stacked.stack.items, copyOrder, "積む順 = コピーした順 (古いものから)");
    assert.equal(stacked.stack.next, 0);
    assert.equal(stacked.front, "form");
    for (let i = 1; i <= 3; i++) {
      const [a, b] = sp(`st-paste-${i}`);
      const before = at(a - 0.01), after = at(b);
      assert.equal(after.stack.items.length - after.stack.next, 3 - i, `残り ${3 - i}`);
      assert.equal(after.form.values[i - 1], copyOrder[i - 1], `${i} 件目の欄`);
      assert.equal(before.form.values[i - 1], "", `${i} 件目は ⌘V の前は空`);
      assert.equal(at(a + 0.05).keys, "⌘V");
    }
  }
});

test("report: フル版も 今日 → 週次 → 今年", () => {
  const { at, sp } = setup();
  assert.equal(at(sp("rp-nav")[1]).main.period, "today");
  assert.equal(at(sp("rp-week")[1]).main.period, "week");
  assert.equal(at(sp("rp-year")[1]).main.period, "year");
});

test("archive: ペースト記録へ → 語で検索 → 1 件目を選ぶ", () => {
  for (const lang of ["ja", "en"]) {
    const { plan, at, sp, D } = setup(lang);
    assert.equal(at(sp("a-nav")[1]).main.page, "archive");
    const end = at(plan.duration);
    assert.equal(end.main.page, "archive");
    assert.ok(end.main.query.length > 0);
    const hits = D.pastes.filter((p) => p.text.toLowerCase().includes(end.main.query.toLowerCase()));
    assert.ok(hits.length >= 2, `${lang}: 記録の一致が ${hits.length} 件`);
    assert.deepEqual(end.main.selected, [0]);
  }
});

test("各章の頭は、その章の初めの絵", () => {
  const { at, mark, data } = setup();
  for (const id of IDS) {
    const v = at(mark(id));
    assert.equal(v.scene, id);
    assert.equal(v.editor.text, data.text.draft, `${id}: 本文`);
    assert.deepEqual(v.main.addedSnippets, [], `${id}: 登録`);
    assert.equal(v.stack, null, `${id}: パネル`);
    assert.equal(v.keys, null, `${id}: キー`);
  }
});

test("純関数: 同じ t の絵は、進める順・逆順・別の章を挟んでも同じ", () => {
  const { plan, at, mark } = setup("ja");
  const times = [];
  for (let t = 0; t <= plan.duration; t += 0.41) times.push(t);
  const forward = times.map(at);
  assert.deepEqual(times.slice().reverse().map(at).reverse(), forward);
  assert.deepEqual(times.map((t) => { at(mark("stack") + 2); at(mark("collect") + 1); return at(t); }), forward);
});

test("ループ: 終わりはペースト記録、0 秒で 1 章目の初めの絵に戻る", () => {
  const { plan, at, api, data } = setup();
  assert.equal(chapterIndexAt(plan.duration, FEATURES_FULL.chapters, api.markTime), IDS.length - 1);
  const zero = at(0);
  assert.equal(zero.scene, "autopaste");
  assert.equal(zero.main.page, "clipboard");
  assert.deepEqual(viewAtFeaturesFull({ t: 0, typed: {}, scene: null }, null, data), zero);
});

test("フル版は ↵ でそのまま貼られる (自動ペースト): 「Copied (⌘V to paste)」の HUD はどの時刻にも出ない", () => {
  for (const lang of ["ja", "en"]) {
    const { at, plan } = setup(lang);
    for (let t = 0; t <= plan.duration; t += 0.05) assert.notEqual(at(t).main.hud, "copied-return", `${lang} t=${t.toFixed(2)}`);
  }
});
