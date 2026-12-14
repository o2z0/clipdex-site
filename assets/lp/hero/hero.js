// 入口の実演を figure.window に組む: 再生は demo/player.js (偽デスクトップ + puppet + 章の時間軸) に任せる。
// 窓が傾いている間は puppet を作らない (傾きは測りで吸収できない):
// それまでは最初の場面を止めて描いておき、setRisen(true) で作る。
import { createDemo } from "../demo/player.js";
import { DATA } from "../app/data.js";
import { mountDesktop, STAGE_TEXT } from "./desktop.js";
import { SCRIPT_MAS, stepsFor, viewAtMas, mainZoomAt } from "./script-mas.js";
import { SCRIPT_FULL, stepsFullFor, viewAtFull, mainZoomAtFull } from "./script-full.js";

export const TIMELINE_HEIGHT = 60;   // 時間軸 (帯 + ラベル、実測 46) + 窓との間 14 (rise.js が窓の大きさから引く。hero.css と同じ値)

const LABEL = {
  mas: {
    ja: "ClipDex の実演。ブラウザで 2 か所をコピーし、エディタで ⇧⌘V を押してピッカーから選び、⌘V で貼る。続けて検索とレポート。",
    en: "ClipDex demo: copy two passages in a browser, press ⇧⌘V in an editor, pick one, and paste it with ⌘V. Then search and the report.",
  },
  full: {
    ja: "ClipDex FULL の実演。ピッカーで選んで ↵ を押すだけで貼り付く。3 か所をコピーして ⇧↵ で Paste Stack に積み、⌘V のたびに 1 件ずつ貼る。最後にペースト記録を検索する。",
    en: "ClipDex FULL demo: pick an item and press Return to paste it. Copy three passages, stack them with Shift-Return, and paste one per ⌘V. Then search the paste records.",
  },
};
const SCRIPTS = {
  mas: (lang) => ({ steps: stepsFor(lang), chapters: SCRIPT_MAS.chapters, viewAt: viewAtMas, zoomAt: mainZoomAt, first: "copy" }),
  full: (lang) => ({ steps: stepsFullFor(lang), chapters: SCRIPT_FULL.chapters, viewAt: viewAtFull, zoomAt: mainZoomAtFull, first: "autopaste" }),
};

export function createHero(figure, { lang = "ja", edition = "mas", reduced = false, exclusive = null } = {}) {
  const host = figure.querySelector("[data-hero]");
  if (!host) throw new Error("hero: [data-hero] が無い");
  const data = { lang, text: STAGE_TEXT[lang], now: DATA[lang].now };
  const kind = edition === "full" ? "full" : "mas";
  const script = SCRIPTS[kind](lang);

  // 時間軸は figure の外 (直後)。位置と幅は rise.js が起き上がった窓に合わせる
  const rail = document.createElement("div");
  rail.className = "hero-timeline";
  rail.dataset.heroTimeline = "";
  figure.after(rail);

  const demo = createDemo(host, {
    script,
    mountDesk: (stage) => mountDesktop(stage, { lang, edition: kind }),
    data, lang, rail,
    label: LABEL[kind][lang],
    loop: false,
    reduced,
    autostart: false,
    observeResize: false,
    stageClass: "hero-stage",
    name: "hero",
    onFrame: (state) => { figure.dataset.scene = state.scene ?? script.first; },
    exclusive,
  });

  if (reduced) demo.start();

  return {
    get puppet() { return demo.puppet; },
    // 窓の傾きが 0 になった / 傾き始めた。0 のときだけ作る・組み直す。傾いている間は止める
    // (時間軸は隠れて止められないし、傾きは測りで吸収できないので track の的がずれる。Astra 2026-12-11)。
    // 傾きで止めたものだけ起き上がったら続きから (利用者が止めたもの・排他で止めたものは動かさない)
    setRisen(on) {
      if (!on) { demo.pause("tilt"); return; }
      if (!demo.puppet) demo.start();
      else {
        demo.refresh();
        demo.play("tilt");
      }
    },
    destroy() {
      demo.destroy();
      rail.remove();
      delete figure.dataset.scene;
    },
  };
}
