// FEATURES の節: 実演 (16:9) → 章の時間軸 → 今の章の説明、を上から並べる。再生は demo/player.js に任せる。
// 入口と違い、窓は傾かないので最初から作り、最後の章のあと 1 章目に戻って回り続ける (loop)。
// 画面の外・タブ裏で止まるのは puppet の既定、入口と同時に進まないのは exclusive (main.js が 1 つ作って両方に渡す)。
// 説明 (pill-body) は HTML に書いてあり、ここでは今の章のものに is-active を付けるだけ (ほかの章は透明なだけで、読み上げでは全部読める)。
// 版の機能に依る行 (data-needs) は HTML で hidden にしておき、その機能がある版でだけ出す (demo/edition.js の定数 1 つで決まる)
import { createDemo, chapterIndexAt } from "../demo/player.js";
import { MAS_HAS_1_3, editionFeatures, badgeFor } from "../demo/edition.js";
import { DATA } from "../app/data.js";
import { mountDesktop, STAGE_TEXT } from "../hero/desktop.js";
import { FEATURE_DAILY } from "./data.js";
import { FEATURES_MAS, stepsMas, viewAtFeaturesMas } from "./script-mas.js";
import { FEATURES_FULL, stepsFull, viewAtFeaturesFull } from "./script-full.js";

// 実演の読み上げ (role="img" の aria-label)。章の名前はこの間に順に入る
const LABEL = {
  mas: {
    ja: { head: "ClipDex の機能の実演。", sep: "、", tail: " の順に繰り返す。" },
    en: { head: "ClipDex feature demo, looping through: ", sep: ", ", tail: "." },
  },
  full: {
    ja: { head: "ClipDex FULL の機能の実演。", sep: "、", tail: " の順に繰り返す。" },
    en: { head: "ClipDex FULL feature demo, looping through: ", sep: ", ", tail: "." },
  },
};

const kindOf = (edition) => (edition === "full" ? "full" : "mas");

/**
 * 版と言語の台本。edition は "full" 以外 (html の "store" を含む) を App Store 版として扱う。
 * @returns {{ kind: "mas" | "full", chapters: { label, at, info }[], script: { steps, chapters, viewAt } }}
 */
export function featuresConfig(edition, lang, { has13 = MAS_HAS_1_3 } = {}) {
  const kind = kindOf(edition);
  if (kind === "full") {
    const chapters = FEATURES_FULL.chapters;
    return { kind, chapters, script: { steps: stepsFull(lang), chapters, viewAt: viewAtFeaturesFull } };
  }
  const chapters = FEATURES_MAS.chapters;
  return {
    kind, chapters,
    script: { steps: stepsMas(lang, { has13 }), chapters, viewAt: (state, api, data) => viewAtFeaturesMas(state, api, data, { has13 }) },
  };
}

/** 実演の読み上げ 1 文 (章の名前を順に言う) */
export function demoLabel(edition, lang, chapters) {
  const t = LABEL[kindOf(edition)][lang === "en" ? "en" : "ja"];
  return t.head + chapters.map((c) => c.label[lang]).join(t.sep) + t.tail;
}

/** 説明の欄: 章ごとに出すかどうか。範囲の外 (まだ章が決まっていない等) は 1 章目 */
export function infoState(chapters, index) {
  const at = index >= 0 && index < chapters.length ? index : 0;
  return chapters.map((c, i) => ({ id: c.info, active: i === at }));
}

/** data-needs="<機能>" の行を出すか。editionFeatures に無い名前は出さない */
export function needsMet(name, features) {
  return Object.hasOwn(features, name) && features[name] === true;
}

// 利用者の操作 (章のラベル・つまみ・再生ボタン) からこの時間 (ms) の間に章が替わったら、その章の説明を読み上げる。
// それ以外 (自動で進んで替わった) は読まない。章を押すと同じ処理の中で替わり、再生は次のフレームで替わるので 1 秒未満で足りる
export const USER_ANNOUNCE_MS = 600;

/** 章替わりを読み上げるか。user() = 利用者が時間軸を操作した、live() = いま章が替わったら "polite" (読む) / "off" (読まない) */
export function createLiveGate({ now = () => performance.now(), windowMs = USER_ANNOUNCE_MS } = {}) {
  let until = -Infinity;
  return {
    user() { until = now() + windowMs; },
    live() { return now() <= until ? "polite" : "off"; },
  };
}

// reduced で章を押したときの止めた場面: still の無い章は、終わりのこの秒数だけ前 (次の章の頭の絵にならないように)
export const STILL_TAIL = 0.05;

/**
 * reduced のとき、章 index の止めた場面の時刻 (spec「時間軸で章を選ぶと、その章の止めた場面になる」)。
 * 章の中に still の合図があればそこ (1 章目 = 読み込んだときの止めた絵と同じ)。無ければ章の終わりの少し前
 * (その章でしたことの結果が出ている所)。章の頭より前にはしない。範囲の外の番号は 1 章目
 */
export function chapterStillTime(index, chapters, markTime, duration, { still = "still" } = {}) {
  const i = index >= 0 && index < chapters.length ? index : 0;
  const start = markTime(chapters[i].at);
  let end = duration;
  for (let j = i + 1; j < chapters.length; j++) {
    const t = markTime(chapters[j].at);
    if (Number.isFinite(t) && t > start) { end = t; break; }
  }
  const s = markTime(still);
  if (Number.isFinite(s) && s >= start && s < end) return s;
  return Math.max(start, end - STILL_TAIL);
}

/** カメラの向き: 統合窓が正面 (mainZoom 1) なら "main"、脇 (0) なら "wide"。既定は desktop.js の update と同じ */
export function cameraOf(view) {
  return (view.mainZoom ?? (view.front === "main" ? 1 : 0)) >= 0.5 ? "main" : "wide";
}

// 狭い幅 (features.css) では、統合窓が正面の章だけ窓に寄る。寄り方は CSS が stage[data-cam] で決める (広い幅では何もしない)。
// 向きは絵を描くたび (puppet が的を測る前の beforeFrame も含む) に書く: 章の境目で窓の置き場と同時に切り替わる。
// stage 自身の transform は puppet が測るときに吸収する (puppet.js の measureCss の f) ので、カーソルの的はずれない
function withCamera(stage, desk) {
  const update = desk.update;
  return { ...desk, update(view) { update.call(desk, view); stage.dataset.cam = cameraOf(view); } };
}

/**
 * @param section FEATURES の section。中身: div.features__demo[data-features] (> .features__host = 実演を組む所、
 *   noscript > img.features__fallback = JS なしの静止画) / .features__rail (時間軸) / .features__info (説明)
 * @returns {{ demo, destroy() }}
 */
export function createFeatures(section, { lang = "ja", edition = "mas", reduced = false, exclusive = null, has13 = MAS_HAS_1_3 } = {}) {
  const host = section.querySelector("[data-features] .features__host");   // 静止画は host の外 (createDemo が host の中身を入れ替える)
  const rail = section.querySelector(".features__rail");
  const info = section.querySelector(".features__info");
  if (!host || !rail || !info) throw new Error("features: [data-features] .features__host / .features__rail / .features__info が無い");
  const { kind, chapters, script } = featuresConfig(edition, lang, { has13 });
  const features = editionFeatures(kind, { has13 });
  const data = { lang, text: STAGE_TEXT[lang], now: DATA[lang].now };

  // 版の機能に依る行。HTML は公開中の App Store 版 (1.1) に合わせて hidden にしてあり、出す版でだけ外す (destroy で戻す)
  const needs = [...info.querySelectorAll("[data-needs]")].map((el) => ({ el, hidden: el.hidden }));
  for (const n of needs) n.el.hidden = !needsMet(n.el.dataset.needs, features);

  const panels = new Map([...info.querySelectorAll(".pill-body")].map((el) => [el.id, el]));
  // 読み上げ: 全部の章の説明は重ねた束 (info) のまま読める (今の章以外は透明なだけ)。章が替わったことは、
  // 利用者が時間軸を操作した直後に替わったときだけ、見えない欄 (announce、aria-live="polite") にその章の説明を書いて読む。
  // 自動で章が替わるたびに読むとうるさいので、そのときは書かない。束の aria-live は外す (二重に読まない。destroy で戻す)
  const liveWas = info.getAttribute("aria-live");
  info.removeAttribute("aria-live");
  const announce = document.createElement("p");
  announce.className = "visually-hidden features__announce";
  announce.setAttribute("aria-live", "polite");
  info.after(announce);
  const gate = createLiveGate();
  const onUser = (e) => { if (e.target instanceof Element && e.target.closest("button, input")) gate.user(); };
  const USER_EVENTS = ["click", "pointerdown", "input"];
  for (const type of USER_EVENTS) rail.addEventListener(type, onUser, true);   // 捕捉: 時間軸が飛ぶ・再生する処理より先
  const showInfo = (index) => {
    let current = null;
    for (const { id, active } of infoState(chapters, index)) {
      panels.get(id)?.classList.toggle("is-active", active);
      if (active) current = panels.get(id);
    }
    // innerText: 版で出さない行 (data-needs の hidden) を読まない
    if (current && gate.live() === "polite") announce.textContent = current.innerText.replace(/\s+/g, " ").trim();
  };
  // 章の知らせは puppet の最初のフレームで来る。それまでも最初の絵 (1 章目) と同じ説明を出しておく (読まない)
  showInfo(0);

  // createDemo は desk を組んだ直後 (同じタスクの中、最初の描画の前) に 1 章目の絵で update する。
  // Finder・フォーム・ドラッグの影は組んだ時点では素のまま見える作りなので、この順でないと一瞬出る
  const demo = createDemo(host, {
    script,
    mountDesk: (stage) => withCamera(stage, mountDesktop(stage, { lang, edition: kind, badges: badgeFor(kind, { has13 }), tier: "pro", features: true, daily: FEATURE_DAILY })),
    data, lang, rail,
    label: demoLabel(kind, lang, chapters),
    loop: !reduced,   // reduced: 再生ボタンで流しても最後で止まる (入口と同じ)。回り続けない
    reduced,
    autostart: true,
    observeResize: true,
    stageClass: "features-stage",
    name: "features",
    onChapter: showInfo,
    exclusive,
  });

  // reduced: 章のラベルを押したら、その章の止めた場面で止める (時間軸は「頭へ飛んで再生」するので、同じ click の泡立ちで止め直す。
  // 次のフレームより前なので 1 フレームも進まない)。止めたのは利用者の操作なので、排他が番を戻しても動かない
  const onReducedChapter = (e) => {
    const puppet = demo.puppet;
    if (!puppet || !(e.target instanceof Element) || !e.target.closest(".puppet-timeline__label")) return;
    const mark = (at) => puppet.markTime(at);
    const i = chapterIndexAt(puppet.time, script.chapters, mark);
    puppet.pause();
    puppet.seek(chapterStillTime(i, script.chapters, mark, puppet.duration));
  };
  if (reduced) rail.addEventListener("click", onReducedChapter);

  return {
    get demo() { return demo; },
    destroy() {
      rail.removeEventListener("click", onReducedChapter);
      demo.destroy();
      for (const type of USER_EVENTS) rail.removeEventListener(type, onUser, true);
      announce.remove();
      if (liveWas === null) info.removeAttribute("aria-live"); else info.setAttribute("aria-live", liveWas);
      for (const el of panels.values()) el.classList.remove("is-active");
      for (const n of needs) n.el.hidden = n.hidden;
    },
  };
}
