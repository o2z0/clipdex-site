// FEATURES の節 (assets/lp/features/features.js) の DOM を使わない部分と、4 ページの HTML の説明の並び。
// 実演の章 (台本) と、HTML に書いた説明 (pill-body) の並び・名前が揃っていることを確かめる
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { featuresConfig, demoLabel, infoState, needsMet, createLiveGate, USER_ANNOUNCE_MS, chapterStillTime, STILL_TAIL, cameraOf } from "../../assets/lp/features/features.js";
import { editionFeatures } from "../../assets/lp/demo/edition.js";

const MAS_IDS = ["history", "registered", "drag", "search", "picker", "report"];
const FULL_IDS = ["autopaste", "registered", "drag", "search", "picker", "collect", "stack", "report", "archive"];
const PAGES = [
  { file: "index.html", edition: "mas", lang: "ja" },
  { file: "en/index.html", edition: "mas", lang: "en" },
  { file: "full/index.html", edition: "full", lang: "ja" },
  { file: "en/full/index.html", edition: "full", lang: "en" },
];
const JAPANESE = /[぀-ヿ㐀-鿿]/;

test("版ごとの章: App Store 版 6 章、フル版 9 章 (集めて積む → 順に貼る)", () => {
  for (const lang of ["ja", "en"]) {
    assert.deepEqual(featuresConfig("mas", lang).chapters.map((c) => c.at), MAS_IDS);
    assert.deepEqual(featuresConfig("full", lang).chapters.map((c) => c.at), FULL_IDS);
  }
  // html の data-edition は "store"。full 以外は App Store 版
  assert.deepEqual(featuresConfig("store", "ja").chapters.map((c) => c.at), MAS_IDS);
});

test("章ごとの説明の id は feat-<章>", () => {
  assert.deepEqual(featuresConfig("full", "ja").chapters.map((c) => c.info), FULL_IDS.map((id) => `feat-${id}`));
});

test("台本は版と 1.3 の有無で組む (App Store 版の 1.3 前は画像 → Finder の手が無い)", () => {
  const before = featuresConfig("mas", "ja", { has13: false }).script.steps;
  const after = featuresConfig("mas", "ja", { has13: true }).script.steps;
  const finder = (steps) => JSON.stringify(steps).includes("finder");
  assert.equal(finder(before), false);
  assert.equal(finder(after), true);
  assert.equal(finder(featuresConfig("full", "en").script.steps), true);
});

test("実演の読み上げ: 版・言語ごとに 1 文で、章の名前を順に全部言う", () => {
  for (const edition of ["mas", "full"]) {
    for (const lang of ["ja", "en"]) {
      const { chapters } = featuresConfig(edition, lang);
      const label = demoLabel(edition, lang, chapters);
      let from = 0;
      for (const c of chapters) {
        const at = label.indexOf(c.label[lang], from);
        assert.ok(at >= from, `${edition}/${lang}: 「${c.label[lang]}」が順に出ない: ${label}`);
        from = at + c.label[lang].length;
      }
      if (lang === "en") assert.ok(!JAPANESE.test(label), label);
      assert.equal(label.includes("FULL"), edition === "full");
    }
  }
});

test("説明の欄: 今の章だけ出す。範囲の外は 1 章目", () => {
  const { chapters } = featuresConfig("mas", "ja");
  assert.deepEqual(infoState(chapters, 2), chapters.map((c, i) => ({ id: c.info, active: i === 2 })));
  assert.deepEqual(infoState(chapters, 99).filter((s) => s.active).map((s) => s.id), ["feat-history"]);
  assert.deepEqual(infoState(chapters, -1).filter((s) => s.active).map((s) => s.id), ["feat-history"]);
});

test("版の機能に依る説明の行 (data-needs): 1.3 前の App Store 版では出さない", () => {
  const mas = editionFeatures("mas", { has13: false });
  const mas13 = editionFeatures("mas", { has13: true });
  const full = editionFeatures("full");
  assert.equal(needsMet("fileDrag", mas), false);
  assert.equal(needsMet("numberKeys", mas), false);
  assert.equal(needsMet("fileDrag", mas13), true);
  assert.equal(needsMet("numberKeys", full), true);
  assert.equal(needsMet("nosuch", full), false);   // 綴りの間違いは出さない側に倒す
});

// ---- 4 ページの HTML ----
function infoOf(file) {
  const html = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  const start = html.indexOf('<div class="features__info"');
  assert.ok(start >= 0, `${file}: .features__info が無い`);
  const body = html.slice(start, html.indexOf("</section>", start));
  const panels = [...body.matchAll(/<div class="pill-body" id="([^"]+)">([\s\S]*?)<\/ul>\s*<\/div>/g)]
    .map(([, id, inner]) => ({
      id,
      name: inner.match(/<h3 class="features__name">([^<]*)<\/h3>/)?.[1] ?? null,
      inner,
      needs: [...inner.matchAll(/<li ([^>]*)data-needs="([^"]+)"([^>]*)>/g)].map((m) => ({ name: m[2], hidden: /\bhidden\b/.test(m[1] + m[3]) })),
    }));
  return { html, body, panels };
}

for (const page of PAGES) {
  test(`${page.file}: 説明は章の順に並び、名前は時間軸のラベルと同じ`, () => {
    const { chapters } = featuresConfig(page.edition, page.lang);
    const { panels } = infoOf(page.file);
    assert.deepEqual(panels.map((p) => p.id), chapters.map((c) => c.info));
    assert.deepEqual(panels.map((p) => p.name), chapters.map((c) => c.label[page.lang]));
  });

  test(`${page.file}: ドラッグの行は 1 章目から抜けて drag の章にある`, () => {
    const { panels } = infoOf(page.file);
    const line = page.lang === "ja" ? "他のアプリへドラッグしてそのまま渡せる" : "Drag items straight into other apps";
    const has = (id) => panels.find((p) => p.id === id).inner.includes(`<li>${line}</li>`);
    assert.equal(has(page.edition === "full" ? "feat-autopaste" : "feat-history"), false);
    assert.equal(has("feat-drag"), true);
  });

  test(`${page.file}: 版の機能に依る行は App Store 版では hidden (1.3 の公開まで)、フル版では出す`, () => {
    const { panels } = infoOf(page.file);
    const needs = panels.flatMap((p) => p.needs);
    assert.ok(needs.length >= 2, "画像 → Finder と番号キーの行がある");
    const keys = Object.keys(editionFeatures("full"));
    for (const n of needs) {
      assert.ok(keys.includes(n.name), `未知の data-needs: ${n.name}`);
      assert.equal(n.hidden, page.edition === "mas", `${n.name} の hidden`);
    }
  });
}

// 説明の欄の読み上げ: 自動で章が替わったときは読まない ("off")。利用者の操作 (章・つまみ・再生) の直後だけ読む ("polite")
test("createLiveGate: 操作が無ければ off、操作の直後だけ polite、時間が過ぎれば off に戻る", () => {
  let now = 1000;
  const gate = createLiveGate({ now: () => now });
  assert.equal(gate.live(), "off");
  gate.user();
  assert.equal(gate.live(), "polite");
  now += USER_ANNOUNCE_MS;
  assert.equal(gate.live(), "polite");
  now += 1;
  assert.equal(gate.live(), "off");
  gate.user();
  now += 10;
  assert.equal(gate.live(), "polite");
});

test("createLiveGate: 窓の長さは 1 秒未満 (自動の章替わりを利用者の操作と取り違えない)", () => {
  assert.ok(USER_ANNOUNCE_MS > 0 && USER_ANNOUNCE_MS < 1000, String(USER_ANNOUNCE_MS));
});

// reduced で章のラベルを押したときの止めた場面 (spec「時間軸で章を選ぶと、その章の止めた場面になる」)
const STILL_CHAPTERS = [{ at: "a" }, { at: "b" }, { at: "c" }];
const marks = { a: 0, still: 2, b: 5, c: 9 };
const markOf = (name) => marks[name] ?? NaN;

test("chapterStillTime: 章の中に still の合図があればそこ (1 章目 = 読み込んだときの止めた絵と同じ)", () => {
  assert.equal(chapterStillTime(0, STILL_CHAPTERS, markOf, 12), 2);
});

test("chapterStillTime: still の無い章は、章の終わりの少し前 (その章でしたことの結果)。最後の章は尺の終わりの少し前", () => {
  assert.ok(STILL_TAIL > 0 && STILL_TAIL < 0.2);
  assert.equal(chapterStillTime(1, STILL_CHAPTERS, markOf, 12), 9 - STILL_TAIL);
  assert.equal(chapterStillTime(2, STILL_CHAPTERS, markOf, 12), 12 - STILL_TAIL);
});

test("chapterStillTime: 章の頭より前にはならない。範囲の外の番号は 1 章目", () => {
  assert.equal(chapterStillTime(0, [{ at: "a" }, { at: "b" }], (n) => ({ a: 0, b: 0.02 })[n] ?? NaN, 12), 0);
  assert.equal(chapterStillTime(-1, STILL_CHAPTERS, markOf, 12), 2);
  assert.equal(chapterStillTime(7, STILL_CHAPTERS, markOf, 12), 2);
});

test("chapterStillTime: 実際の台本で、止めた場面はどの章でもその章の中", () => {
  for (const edition of ["mas", "full"]) {
    for (const lang of ["ja", "en"]) {
      const { chapters } = featuresConfig(edition, lang);
      // 章の頭を 10 秒刻みの仮の時刻に置く (still は 1 章目の 3 秒目)
      const m = Object.fromEntries(chapters.map((c, i) => [c.at, i * 10]));
      m.still = 3;
      const mark = (n) => m[n] ?? NaN;
      chapters.forEach((_, i) => {
        const t = chapterStillTime(i, chapters, mark, chapters.length * 10);
        assert.ok(t >= i * 10 && t < (i + 1) * 10, `${edition}/${lang} 章 ${i}: ${t}`);
      });
    }
  }
});

test("cameraOf: 統合窓が正面なら main、脇なら wide (mainZoom が無ければ前の窓で決める)", () => {
  assert.equal(cameraOf({ mainZoom: 1 }), "main");
  assert.equal(cameraOf({ mainZoom: 0 }), "wide");
  assert.equal(cameraOf({ mainZoom: 0, front: "main" }), "wide");   // mainZoom が先
  assert.equal(cameraOf({ front: "main" }), "main");
  assert.equal(cameraOf({ front: "editor" }), "wide");
  assert.equal(cameraOf({}), "wide");
});
