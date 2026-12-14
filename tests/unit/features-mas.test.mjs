// FEATURES の App Store 版の台本 (6 章)。DOM は使わない: 的は全部 track (描くときに測り直す) なので、
// 組み立て時は台本の guess の点で秒を決める (resolve は何も測らない)。
import { test } from "node:test";
import assert from "node:assert/strict";
import { compile, sample, markTime, span } from "../../assets/lp/puppet/script.js";
import { chapterIndexAt } from "../../assets/lp/demo/player.js";
import { FEATURE_TARGET, FEATURES_MAS, stepsMas, viewAtFeaturesMas } from "../../assets/lp/features/script-mas.js";
import { STAGE_TEXT } from "../../assets/lp/hero/desktop.js";
import { QUERY } from "../../assets/lp/hero/script-mas.js";
import { DATA } from "../../assets/lp/app/data.js";
import { visibleRows, searchSections } from "../../assets/lp/app/model.js";
import { hudText } from "../../assets/lp/app/hud.js";

const resolve = () => null;   // 全部 track。測れない = guess の点

function setup(lang = "ja", { has13 = false } = {}) {
  const plan = compile(stepsMas(lang, { has13 }), { resolve, from: [640, 640], guess: () => [640, 360] });
  const api = { span: (name) => span(plan, name), markTime: (id) => markTime(plan, id) };
  const data = { lang, text: STAGE_TEXT[lang], now: DATA[lang].now };
  const at = (t) => viewAtFeaturesMas(sample(plan, t), api, data, { has13 });
  const mark = (id) => markTime(plan, id);
  const sp = (name) => {
    const r = api.span(name);
    assert.ok(Array.isArray(r), `台本に区間が無い: ${name}`);
    return r;
  };
  const value = (key) => STAGE_TEXT[lang].fields.find((f) => f.key === key).value;
  return { plan, api, data, at, mark, sp, value, D: DATA[lang] };
}

const IDS = ["history", "registered", "drag", "search", "picker", "report"];

test("章は 6 つ、history → registered → drag → search → picker → report の順で、時刻も同じ順", () => {
  assert.deepEqual(FEATURES_MAS.chapters.map((c) => c.at), IDS);
  assert.deepEqual(FEATURES_MAS.chapters.map((c) => c.info), IDS.map((id) => `feat-${id}`));
  for (const c of FEATURES_MAS.chapters) {
    assert.ok(c.label.ja && c.label.en, `ラベルが無い: ${c.at}`);
    assert.doesNotMatch(c.label.en, /[぀-ヿ一-鿿]/, `英語のラベルに和文: ${c.label.en}`);
  }
  for (const has13 of [false, true]) {
    const { mark } = setup("ja", { has13 });
    const times = IDS.map(mark);
    for (const t of times) assert.ok(Number.isFinite(t), `引けない章: ${times}`);
    for (let i = 1; i < times.length; i++) assert.ok(times[i - 1] < times[i], `順が違う: ${times}`);
    assert.equal(times[0], 0, "1 章目は 0 秒から");
    // reduced 用の still は 1 章目の途中 (章の判定には影響しない)
    const still = mark("still");
    assert.ok(still > times[0] && still < times[1], `still が 1 章目の中に無い: ${still}`);
  }
});

test("台本の的は全部 FEATURE_TARGET の中のセレクタ (probe が実在を確かめる表)", () => {
  const known = new Set(Object.values(FEATURE_TARGET));
  for (const has13 of [false, true]) {
    for (const lang of ["ja", "en"]) {
      for (const s of stepsMas(lang, { has13 })) {
        for (const k of ["move", "click", "drag"]) {
          if (typeof s[k] === "string") assert.ok(known.has(s[k]), `表に無い的: ${s[k]}`);
        }
      }
    }
  }
});

test("App Store 版 (1.3 の公開前): どの時刻でも Paste Stack・ペースト記録・番号キー・Finder が出ない", () => {
  for (const lang of ["ja", "en"]) {
    const { plan, at } = setup(lang);
    for (let t = 0; t <= plan.duration; t += 0.05) {
      const v = at(t);
      assert.equal(v.stack, null, `t=${t} stack`);
      assert.notEqual(v.main.page, "archive", `t=${t} archive`);
      assert.doesNotMatch(v.keys ?? "", /^[1-9]$/, `t=${t} 番号キー`);
      assert.equal(v.finder, null, `t=${t} finder`);
      assert.ok(!v.drag || v.drag.kind === "text", `t=${t} 画像のドラッグ`);
    }
  }
});

test("App Store 版: ↵ (と 1.3 の番号キー) は本文を変えない。本文が変わるのは ⌘V の後だけ", () => {
  for (const has13 of [false, true]) {
    const { plan, at, sp } = setup("ja", { has13 });
    const names = Object.keys(plan.spans);
    const enters = names.filter((n) => n.startsWith("key-enter"));
    const pastes = names.filter((n) => n.startsWith("key-paste"));
    assert.deepEqual(enters.sort(), ["key-enter-history", "key-enter-picker"], `has13=${has13}`);
    assert.deepEqual(pastes.sort(), ["key-paste-history", "key-paste-picker"], `has13=${has13}`);
    for (const n of enters) {
      const [a, b] = sp(n);
      assert.equal(at(b + 0.05).editor.text, at(a - 0.01).editor.text, `${n} の直後に本文が変わった (has13=${has13})`);
      assert.equal(at(b + 0.05).front, "editor", `${n} の直後は直前のアプリ (エディタ) が前`);
    }
    for (const n of pastes) {
      const [a, b] = sp(n);
      assert.notEqual(at(b).editor.text, at(a - 0.01).editor.text, `${n} の直後に本文が変わらない (has13=${has13})`);
    }
  }
});

test("history: 古い行 → 新しい行の順に ⌘クリック → ⌘ を離して ↵ → ⌘V で「新しい行 + 改行 + 古い行」", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark, data, value } = setup(lang);
    const v0 = at(0);
    assert.equal(v0.front, "main");
    assert.equal(v0.mainZoom, 1);
    assert.deepEqual(v0.main.selected, []);
    const rows = visibleRows(DATA[lang], { tab: "history", added: v0.main.added });
    assert.equal(rows[0].title, value("name"), "新しい行 = 製品名");
    assert.equal(rows[1].title, value("change"), "古い行 = 変更点");

    const [, oldB] = sp("h-pick-old");
    const [, newB] = sp("h-pick-new");
    assert.ok(oldB < newB, "古い行を先に選ぶ");
    assert.deepEqual(at(oldB).main.selected, [1]);
    assert.deepEqual([...at(newB).main.selected].sort(), [0, 1]);
    assert.equal(at(oldB - 0.05).keys, "⌘", "⌘ を押しながら");
    const [enterA] = sp("key-enter-history");
    assert.notEqual(at(enterA - 0.01).keys, "⌘", "↵ の前に ⌘ を離している");
    assert.equal(at(enterA + 0.1).keys, "↵");

    const end = at(mark("registered") - 0.01);
    assert.equal(end.editor.text, data.text.draft + value("name") + "\n" + value("change"));
    assert.equal(end.front, "editor");
    assert.equal(end.second, "main", "統合窓はエディタのすぐ後ろ");
  }
});

test("registered: 右クリック → 登録したものに保存 → 定型文 → タブ → ⌫ で削除 (HUD なし) → ⌘Z で戻る (HUD)", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark, D } = setup(lang);
    const head = at(mark("registered"));
    assert.deepEqual(head.main.addedSnippets, [], "前の章を引き継がない");
    assert.equal(head.main.menu, null);

    const [, rclickB] = sp("r-rclick");
    assert.equal(at(rclickB).main.menu.row, 0, "右クリックでメニュー");
    const [, saveB] = sp("r-to-save");
    assert.equal(at(saveB + 0.3).main.menu.open, true, "保存のサブメニューが開く");
    const [, groupB] = sp("r-to-group");
    assert.equal(at(groupB + 0.01).main.menu.hover, "group-g0");

    const [, savedB] = sp("r-save");
    const saved = at(savedB + 0.01);
    assert.equal(saved.main.menu, null, "選んだらメニューが閉じる");
    assert.equal(saved.main.addedSnippets.length, 1);
    assert.equal(saved.main.addedSnippets[0].group, "g0");

    const [, g0B] = sp("r-tab-g0");
    const g0 = at(g0B);
    assert.equal(g0.main.tab, "g0");
    const g0rows = visibleRows(D, { tab: "g0", addedSnippets: g0.main.addedSnippets });
    assert.equal(g0rows[0].sub, saved.main.addedSnippets[0].text, "定型文の先頭に今の行");
    for (const [name, tab] of [["r-tab-g1", "g1"], ["r-tab-g2", "g2"], ["r-tab-all", "all"]]) {
      assert.equal(at(sp(name)[1]).main.tab, tab);
    }
    const all = visibleRows(D, { tab: "all", addedSnippets: saved.main.addedSnippets });
    assert.ok(all.slice(0, 6).some((r) => r.image), "すべてのタブに画像の素材が見える");

    const [, selB] = sp("r-select");
    const selected = at(selB).main.selected;
    assert.equal(selected.length, 1);
    const target = all[selected[0]];

    const [, delB] = sp("key-delete");
    const del = at(delB);
    assert.equal(del.main.removed.length, 1, "削除の直後は 1 件消える");
    assert.equal(del.main.removed[0], target.key);
    assert.equal(del.main.hud, null, "削除は HUD を出さない");
    const rest = visibleRows(D, { tab: "all", addedSnippets: del.main.addedSnippets, removed: del.main.removed });
    assert.equal(rest.length, all.length - 1);
    assert.equal(rest[del.main.selected[0]].key, all[selected[0] + 1].key, "選択は隣 (次の行) へ");

    const [, undoB] = sp("key-undo");
    const undo = at(undoB);
    assert.equal(undo.main.removed.length, 0, "⌘Z で戻る");
    assert.equal(undo.main.hud, "undo-delete");
    assert.equal(all[undo.main.selected[0]].key, all[selected[0] + 1].key, "選択は移った先の行のまま");
    assert.equal(at(undoB - 0.3).keys, "⌘Z");
  }
});

test("drag: 履歴のテキストの行をエディタへドラッグすると本文に入る (1.3 の前は画像 → Finder は無い)", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark, data, value, plan } = setup(lang);
    const head = at(mark("drag"));
    assert.equal(head.mainZoom, 0, "統合窓は脇 (エディタが見える)");
    assert.equal(head.editor.text, data.text.draft, "前の章の本文を引き継がない");
    const r = sp("d-text");
    const mid = at((r[0] + r[1]) / 2);
    assert.equal(mid.drag?.kind, "text");
    assert.equal(mid.drag.label, value("change"));
    assert.equal(mid.editor.text, data.text.draft, "運んでいる間は本文はそのまま");
    const dropped = at(r[1] + 0.01);
    assert.equal(dropped.drag, null);
    assert.equal(dropped.editor.text, data.text.draft + value("change"));
    assert.equal(plan.spans["d-image"], undefined, "画像のドラッグは台本に無い");
  }
});

test("drag (1.3 の公開後): 続けて chart.png の行を Finder へ → chart.png が置かれる", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark } = setup(lang, { has13: true });
    const head = at(mark("drag"));
    assert.deepEqual(head.finder.files, [], "Finder は空から");
    const r = sp("d-image");
    const mid = at((r[0] + r[1]) / 2);
    assert.equal(mid.drag?.kind, "image");
    assert.equal(mid.drag.label, "chart.png");
    const end = at(mark("search") - 0.01);
    assert.deepEqual(end.finder.files.map((f) => f.name), ["chart.png"]);
    assert.equal(end.finder.highlight, "chart.png");
    assert.equal(at(mark("search")).finder, null, "次の章では Finder を出さない");
  }
});

const SLACK = "com.tinyspeck.slackmacgap";
const EXPECT = {
  ja: { before: [1, 2], text: "レビューありがとうございます。指摘の 2 点、直して再度お願いします。" },
  en: { before: [2, 1], text: "Thanks for the review. Fixed both points — please take another look." },
};

test("search: 語で履歴と登録の 2 節 → アプリ (Slack) と「今日」を重ねると履歴の 1 節・1 件に絞られる", () => {
  for (const lang of ["ja", "en"]) {
    const { at, sp, mark, D } = setup(lang);
    const head = at(mark("search"));
    assert.equal(head.main.query, "", "前の章の語を引き継がない");
    const [appA] = sp("s-app");
    const typed = at(appA - 0.01);
    assert.equal(typed.main.query, QUERY[lang]);
    assert.equal(typed.main.popover, true, "フィルタの一覧が開いている");
    const s0 = searchSections(D, typed.main);
    assert.deepEqual([s0.history.length, s0.saved.length], EXPECT[lang].before, `${lang}: 2 節の件数`);

    const end = at(mark("picker") - 0.01);
    assert.deepEqual(end.main.tokens, [{ axis: "app", value: SLACK }, { axis: "date", value: "today" }]);
    assert.equal(end.main.popover, false, "esc で一覧を閉じた");
    const s1 = searchSections(D, end.main);
    assert.equal(s1.saved.length, 0, "アプリの条件で登録の節は消える");
    assert.equal(s1.history.length, 1);
    const rows = visibleRows(D, { tab: "history", query: end.main.query, tokens: end.main.tokens });
    assert.deepEqual(rows.map((r) => r.title), [EXPECT[lang].text]);
    assert.equal(rows[0].app, SLACK);
  }
});

test("picker: ⇧⌘V → すべて → 画像のプレビュー → 定型文 → 2 番目を取り出して ⌘V (1.3 の前は選んで ↵、後は 2)", () => {
  for (const has13 of [false, true]) {
    for (const lang of ["ja", "en"]) {
      const { plan, at, sp, mark, data, D } = setup(lang, { has13 });
      const head = at(mark("picker"));
      assert.equal(head.picker, null);
      assert.equal(head.editor.text, data.text.draft);
      const [, summonB] = sp("key-summon-picker");
      assert.equal(at(summonB).front, "picker");
      assert.equal(at(summonB).picker.tab, "history");
      assert.equal(at(sp("key-tab-all")[1]).picker.tab, "all");
      const [, hoverB] = sp("p-hover");
      const preview = at(hoverB + 0.6);
      assert.equal(preview.picker.preview, "car-002", "画像の行でプレビュー");
      assert.equal(preview.picker.hover, 2);
      assert.equal(at(sp("key-tab-g0")[1]).picker.tab, "g0");
      assert.equal(at(sp("key-tab-g0")[1]).picker.preview, null);

      const second = visibleRows(D, { tab: "g0" })[1].sub;
      const end = at(mark("report") - 0.01);
      assert.ok(end.editor.text.endsWith(second), `has13=${has13} ${lang}: 本文が定型文の 2 番目で終わらない`);
      assert.equal(end.editor.text, data.text.draft + second);

      let sawTwo = false;
      for (let t = mark("picker"); t < mark("report"); t += 0.05) if (at(t).keys === "2") sawTwo = true;
      assert.equal(sawTwo, has13, `has13=${has13}: 番号キー 2 の区間`);
      if (!has13) assert.deepEqual(at(sp("p-pick")[1]).picker.selected, [1]);
      assert.ok(plan.duration > 0);
    }
  }
});

test("report: レポートへ → 今日 → 週次 → 今年", () => {
  const { at, sp, mark, plan } = setup();
  assert.equal(at(mark("report")).main.page, "clipboard");
  const [, navB] = sp("rp-nav");
  assert.equal(at(navB).main.page, "report");
  assert.equal(at(navB).main.period, "today", "レポートは今日から (ReportPageView の既定)");
  assert.equal(at(sp("rp-week")[1]).main.period, "week");
  assert.equal(at(sp("rp-year")[1]).main.period, "year");
  assert.equal(at(plan.duration).main.period, "year");
  assert.equal(at(plan.duration).mainZoom, 1);
});

test("各章の頭は、その章の初めの絵 (前の章の状態を引き継がない)", () => {
  const { at, mark, data } = setup("ja", { has13: true });
  for (const id of IDS) {
    const v = at(mark(id));
    assert.equal(v.scene, id);
    assert.equal(v.editor.text, data.text.draft, `${id}: 本文`);
    assert.deepEqual(v.main.addedSnippets, [], `${id}: 登録`);
    assert.deepEqual(v.main.removed, [], `${id}: 削除`);
    assert.deepEqual(v.main.tokens, [], `${id}: token`);
    assert.equal(v.main.hud, null, `${id}: HUD`);
    assert.equal(v.keys, null, `${id}: キー`);
    assert.equal(v.drag, null, `${id}: ドラッグ`);
  }
});

test("章の判定は時刻から (still の合図が scene を上書きしても 1 章目のまま)", () => {
  const { at, mark, api } = setup();
  const t = mark("still") + 0.01;
  assert.equal(sample(setup().plan, t).scene, "still");
  assert.equal(at(t).scene, "history");
  assert.equal(chapterIndexAt(t, FEATURES_MAS.chapters, api.markTime), 0);
  // scene が別の章を指していても、絵は時刻の章 (state.scene は見ない)
  const plan = setup().plan;
  const data = { lang: "ja", text: STAGE_TEXT.ja, now: DATA.ja.now };
  const lie = { ...sample(plan, mark("search") + 1), scene: "report" };
  assert.equal(viewAtFeaturesMas(lie, api, data, { has13: false }).scene, "search");
});

test("純関数: 同じ t の絵は、0 から進めても、終わりから逆に飛んでも、別の章を挟んでも同じ", () => {
  for (const has13 of [false, true]) {
    const { plan, at, mark } = setup("en", { has13 });
    const times = [];
    for (let t = 0; t <= plan.duration; t += 0.37) times.push(t);
    const forward = times.map(at);
    const backward = times.slice().reverse().map(at).reverse();
    assert.deepEqual(backward, forward);
    const jumps = times.map((t) => { at(mark("report") + 1); at(mark("registered") + 2); return at(t); });
    assert.deepEqual(jumps, forward);
  }
});

test("ループ: 終わりは最後の章、0 秒に戻ると 1 章目の初めの絵 (台本を組む前の絵とも同じ)", () => {
  const { plan, at, api, data } = setup();
  const last = FEATURES_MAS.chapters.length - 1;
  assert.equal(chapterIndexAt(plan.duration, FEATURES_MAS.chapters, api.markTime), last);
  assert.equal(at(plan.duration).main.page, "report");
  const zero = at(0);
  assert.equal(zero.scene, "history");
  assert.equal(zero.main.page, "clipboard");
  assert.equal(zero.editor.text, data.text.draft);
  assert.deepEqual(viewAtFeaturesMas({ t: 0, typed: {}, scene: null }, null, data), zero);
});

// M4: App Store 版の ↵ (と 1.3 の番号キー) は「コピーして直前のアプリへ戻る」だけ (AutoPasteDecision .copyAndReturn)。
// アプリはそのとき「Copied (⌘V to paste)」の HUD を 2.2 秒出す (AppCoordinator.swift finishReuse、CopyFeedbackCopy.reuseDegradedMessage、
// hudDisplayDuration)。HUD は統合窓のカードの下 (ClipPageView.swift の overlay(alignment: .bottom)) に出る
test("App Store 版: ↵ (1.3 の後は 2) を押した 0.15 秒後から 2.2 秒、統合窓に「Copied (⌘V to paste)」の HUD", () => {
  for (const has13 of [false, true]) {
    for (const lang of ["ja", "en"]) {
      const { at, sp } = setup(lang, { has13 });
      for (const key of ["key-enter-history", "key-enter-picker"]) {
        const [t0] = sp(key);
        assert.equal(at(t0 + 0.1).main.hud, null, `${lang}/${has13}/${key}: 押す前`);
        assert.equal(at(t0 + 0.2).main.hud, "copied-return", `${lang}/${has13}/${key}: 押した後`);
        assert.equal(at(t0 + 0.15 + 2.15).main.hud, "copied-return", `${lang}/${has13}/${key}: 2.2 秒の終わり際`);
        assert.equal(at(t0 + 0.15 + 2.25).main.hud, null, `${lang}/${has13}/${key}: 2.2 秒の後`);
      }
    }
  }
});

test("HUD の文言はアプリの訳そのまま (Localizable.xcstrings の Copied (⌘V to paste))", () => {
  assert.equal(hudText(DATA.ja.ui, "copied-return"), "コピーしました (⌘V で貼り付けてください)");
  assert.equal(hudText(DATA.en.ui, "copied-return"), "Copied (⌘V to paste)");
});
