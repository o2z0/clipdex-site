import { reducedMotion } from "./loop.js";
import { createRise } from "./rise.js";
import { createFullNudge } from "./nudge.js";
import { createWall } from "./wall.js";
import { CARDS } from "./wall-cards.js";
import { createHero, TIMELINE_HEIGHT } from "./hero/hero.js";
import { createExclusive } from "./demo/exclusive.js";
import { createFeatures } from "./features/features.js";

document.documentElement.classList.add("js");

let wall = null;
let rise = null;
let hero = null;
let features = null;
let featuresNear = null;   // FEATURES を組む前の見張り (節が 1 画面手前まで来たら組む)
let nudgeHandle = null;
// 入口と FEATURES の実演を同時に進ませない (見えている割合が一番大きい方だけ進む)。reduced の切替で作り直しても同じものを使う
let exclusive = null;

// どこか 1 つでも初期化に失敗したら、作ったものを外して JS なしの組み方 (検証済み) に戻す。
// html.js のまま残すと、入口と FEATURES の静止画 (JS なしの代わり) が隠れたままになる。
// FEATURES の静止画は <noscript data-fallback> の中 (JS が動くときは読まない)。JS が動くと noscript の中身は
// ただの文字なので、ここで要素にして出す (中身はこのサイトの HTML)
function fallBackToStatic(error) {
  try { featuresNear?.disconnect(); wall?.destroy(); rise?.destroy(); hero?.destroy(); features?.destroy(); nudgeHandle?.destroy(); } catch {}
  try {
    for (const ns of document.querySelectorAll("noscript[data-fallback]")) {
      if (!ns.nextElementSibling?.matches(".features__fallback")) ns.insertAdjacentHTML("afterend", ns.textContent);
    }
  } catch {}
  document.documentElement.classList.remove("js");
  console.warn("ClipDex LP: 動きの初期化に失敗したので静的な表示にしました", error);
}

try {
  exclusive = createExclusive();
  for (const frame of document.querySelectorAll(".cmp-frame")) {
    const scroller = frame.querySelector(".cmp-scroll");
    const table = scroller?.querySelector("table");
    if (!scroller) continue;
    const syncOverflow = () => frame.classList.toggle("has-overflow", scroller.scrollWidth > scroller.clientWidth + 1);
    const observer = new ResizeObserver(syncOverflow);
    observer.observe(scroller);
    if (table) observer.observe(table);
    syncOverflow();
  }

  const entry = document.querySelector("[data-rise]");
  const wallEl = entry?.querySelector("[data-wall]");
  const noWall = new URLSearchParams(location.search).has("nowall");
  if (noWall) document.documentElement.classList.add("no-wall");

  // Safari は muted の自動再生でも、読み込みや表示の都合で止まったままになることがある。
  // 再生できる状態になったとき・画面に入ったときにもう一度 play() する (止まっている間だけ)
  const autoplayWatch = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting && !reducedMotion.matches) resume(entry.target);
  });
  const resume = (video) => { if (video.paused && !reducedMotion.matches) video.play().catch(() => {}); };
  const startAutoplay = (video) => {
    resume(video);
    if (!video.dataset.autoplayWatched) {
      video.dataset.autoplayWatched = "1";
      video.addEventListener("canplay", () => resume(video));
      autoplayWatch.observe(video);
    }
  };

  const syncVideos = (reduced) => {
    for (const video of document.querySelectorAll("video")) {
      if (reduced) {
        video.pause();
        try { video.currentTime = 0; } catch {}
        video.addEventListener("loadedmetadata", () => {
          if (reducedMotion.matches) { video.pause(); video.currentTime = 0; }
        }, { once: true });
      } else if (video.autoplay) {
        startAutoplay(video);
      }
    }
  };

  const lang = document.documentElement.lang.startsWith("en") ? "en" : "ja";
  const edition = document.documentElement.dataset.edition === "full" ? "full" : "mas";
  const start = (reduced) => {
    try {
      wall?.destroy();
      rise?.destroy();
      hero?.destroy();
      hero = null;
      featuresNear?.disconnect();
      featuresNear = null;
      features?.destroy();
      features = null;
      if (entry && wallEl) {
        if (!noWall) wall = createWall(wallEl, { cards: CARDS[wallEl.dataset.wallLang] ?? CARDS.ja, reduced });
        // 入口の実演 (figure の中に [data-hero] があるページだけ)。傾きが 0 のときだけ puppet を作る
        const figure = entry.querySelector("[data-window]");
        if (figure?.querySelector("[data-hero]")) {
          hero = createHero(figure, { lang, edition, reduced, exclusive });
        }
        rise = createRise(entry, {
          reduced,
          below: hero ? TIMELINE_HEIGHT : 0,
          onProgress: hero ? (_, { tilted }) => hero.setRisen(!tilted) : null,
        });
      }
      // FEATURES の実演 (最後の章のあと 1 章目に戻って回り続ける)。入口と同じ exclusive に入れ、同時には進ませない。
      // 組むのは節が 1 画面手前まで来てから: 節はページの 1.4〜3k px 下にあり、読み込みの main.js のタスクに
      // 組む分 (約 10ms) を乗せない (M3)。IntersectionObserver が無ければすぐ組む
      const featuresEl = document.querySelector("[data-features]")?.closest("section");
      const mountFeatures = () => { features ??= createFeatures(featuresEl, { lang, edition, reduced, exclusive }); };
      if (featuresEl && typeof IntersectionObserver !== "function") mountFeatures();
      else if (featuresEl) {
        featuresNear = new IntersectionObserver((entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          featuresNear?.disconnect();
          featuresNear = null;
          try { mountFeatures(); } catch (error) { fallBackToStatic(error); }
        }, { rootMargin: "100% 0px" });
        featuresNear.observe(featuresEl);
      }
      syncVideos(reduced);
    } catch (error) {
      fallBackToStatic(error);
    }
  };

  start(reducedMotion.matches);
  reducedMotion.on(start);
  const nudge = document.getElementById("full-nudge");
  if (nudge) nudgeHandle = createFullNudge(nudge);
} catch (error) {
  fallBackToStatic(error);
}
