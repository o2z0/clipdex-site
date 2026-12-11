// 入口の実演を figure.window に組む: 偽デスクトップ + puppet (時計 1 本) + 章の時間軸。
// 画面は全部 viewAt(state) から描く。窓が傾いている間は puppet を作らない (傾きは測りで吸収できない):
// それまでは最初の場面を止めて描いておき、setRisen(true) で作る。
import { createPuppet } from "../puppet/puppet.js";
import { createTimeline } from "../puppet/timeline.js";
import { DATA } from "../app/data.js";
import { mountDesktop, SPACE, STAGE_TEXT } from "./desktop.js";
import { SCRIPT_MAS, stepsFor, viewAtMas, mainZoomAt } from "./script-mas.js";

export const TIMELINE_HEIGHT = 60;   // 時間軸 (帯 + ラベル、実測 46) + 窓との間 14 (rise.js が窓の大きさから引く。hero.css と同じ値)

const TEXTS = {
  ja: { play: "再生", pause: "一時停止", replay: "もう一度再生", scrub: "実演の位置" },
  en: { play: "Play", pause: "Pause", replay: "Replay", scrub: "Demo position" },
};
const LABEL = {
  ja: "ClipDex の実演。ブラウザで 2 か所をコピーし、エディタで ⇧⌘V を押してピッカーから選び、⌘V で貼る。続けて検索とレポート。",
  en: "ClipDex demo: copy two passages in a browser, press ⇧⌘V in an editor, pick one, and paste it with ⌘V. Then search and the report.",
};

export function createHero(figure, { lang = "ja", edition = "mas", reduced = false } = {}) {
  const host = figure.querySelector("[data-hero]");
  if (!host) throw new Error("hero: [data-hero] が無い");
  const data = { lang, text: STAGE_TEXT[lang], now: DATA[lang].now };
  const script = { steps: stepsFor(lang), chapters: SCRIPT_MAS.chapters, viewAt: viewAtMas, zoomAt: mainZoomAt };

  const stage = document.createElement("div");
  stage.className = "hero-stage";
  stage.setAttribute("role", "img");
  stage.setAttribute("aria-label", LABEL[lang]);
  host.replaceChildren(stage);
  const desk = mountDesktop(stage, { lang, edition });

  // desk は 1280×720 の space のまま描き、stage の幅に合わせて縮める (space の座標は幅に依らない)
  const fit = () => { desk.el.style.transform = `scale(${(stage.clientWidth || SPACE.width) / SPACE.width})`; };
  fit();
  let stale = false;
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { fit(); stale = true; }) : null;
  ro?.observe(stage);

  // puppet を作るまでの止めた絵 (区間が引けない = 最初の場面)
  desk.update(script.viewAt({ t: 0, typed: {}, scene: null }, null, data));

  // 時間軸は figure の外 (直後)。位置と幅は rise.js が起き上がった窓に合わせる
  const rail = document.createElement("div");
  rail.className = "hero-timeline";
  rail.dataset.heroTimeline = "";
  figure.after(rail);

  let puppet = null;
  let timeline = null;

  function start() {
    if (puppet) return;
    puppet = createPuppet(stage, {
      script: script.steps,
      space: { width: SPACE.width },
      from: [640, 640],
      loop: false,
      autoplay: !reduced,
      observeResize: false,
      reduced: "still",
      beforeFrame: (t, api) => desk.setMainZoom(script.zoomAt(t, api)),
      onFrame: (state, api) => {
        desk.update(script.viewAt(state, api, data));
        figure.dataset.scene = state.scene ?? "copy";
      },
      onError: (err) => console.warn("ClipDex LP: 実演の台本を組めない", err),
    });
    if (reduced) puppet.seek("still");
    timeline = createTimeline(rail, {
      clock: puppet,
      chapters: script.chapters.map((c) => ({ label: c.label[lang], at: c.at })),
      texts: TEXTS[lang],
    });
    stale = false;
  }

  if (reduced) start();

  return {
    get puppet() { return puppet; },
    // 窓の傾きが 0 になった / 傾き始めた。0 のときだけ作る・組み直す
    setRisen(on) {
      if (!on) return;
      if (!puppet) start();
      else if (stale) { stale = false; puppet.refresh(); }
    },
    destroy() {
      ro?.disconnect();
      timeline?.destroy();
      puppet?.destroy();
      rail.remove();
      host.replaceChildren();
      delete figure.dataset.scene;
      puppet = timeline = null;
    },
  };
}
