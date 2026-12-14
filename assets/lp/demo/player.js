// 実演 1 つ分の再生部品: 偽デスクトップ (desk) + puppet (時計 1 本) + 章の時間軸。入口と FEATURES が共有する。
// 画面は全部 viewAt(state) から描く。autostart: false なら start() まで puppet を作らない
// (入口: 窓が傾いている間は作らない。それまでは最初の場面を止めて描いておく)。
// 止めた理由は 3 つを区別する: 利用者が止めた (理由なし) / 呼び出し側の都合 (入口の傾き "tilt" など) / 排他 ("exclusive")。
// 理由つきで止めたものは、その理由が全部外れたときだけ動かす。利用者が止めたものは勝手に動かさない。
import { createPuppet } from "../puppet/puppet.js";
import { createTimeline } from "../puppet/timeline.js";
import { sample } from "../puppet/script.js";

const SPACE_WIDTH = 1280;   // 偽デスクトップの space の幅 (hero/desktop.js の SPACE.width と同じ)

const TEXTS = {
  ja: { play: "再生", pause: "一時停止", replay: "もう一度再生", scrub: "実演の位置" },
  en: { play: "Play", pause: "Pause", replay: "Replay", scrub: "Demo position" },
};

/**
 * 時刻 t がどの章か。章の開始時刻 (markTime(at)) が t 以下の最後の章。引けない章 (null・NaN) は飛ばす。
 * state.scene ではなく時刻から出す (mark: "still" が state.scene を上書きするため)。どの章より前なら引けた最初の章、無ければ 0
 */
export function chapterIndexAt(t, chapters, markTime) {
  let found = -1, first = -1;
  chapters.forEach((c, i) => {
    const at = markTime(c.at);
    if (at == null || !Number.isFinite(at)) return;
    if (first < 0) first = i;
    if (at <= t) found = i;
  });
  return found >= 0 ? found : Math.max(first, 0);
}

export function createDemo(host, {
  script,            // { steps, chapters: [{ label: { ja, en }, at }], viewAt, zoomAt?, first }
  mountDesk,         // (stage) => desk  (desk = { el, update(view), setMainZoom?(z) })
  data, lang = "ja", label = "", rail,
  loop = false, reduced = false,
  autostart = true,
  observeResize = false,
  stageClass = "hero-stage",
  name = stageClass,   // 排他の中での名前
  onChapter,         // (index) => void
  onFrame,           // (state, api) => void。描いた後に呼ぶ (入口は figure.dataset.scene を書く)
  exclusive,         // exclusive.js の登録口。無ければ排他しない
} = {}) {
  const stage = document.createElement("div");
  stage.className = stageClass;
  stage.setAttribute("role", "img");
  stage.setAttribute("aria-label", label);
  host.replaceChildren(stage);
  const desk = mountDesk(stage);
  const zoomAt = (t, api) => script.zoomAt?.(t, api) ?? 0;

  // desk は 1280×720 の space のまま描き、stage の幅に合わせて縮める (space の座標は幅に依らない)
  const fit = () => { desk.el.style.transform = `scale(${(stage.clientWidth || SPACE_WIDTH) / SPACE_WIDTH})`; };
  fit();
  let stale = false;
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { fit(); stale = true; }) : null;
  ro?.observe(stage);

  // puppet を作るまでの止めた絵 (区間が引けない = 最初の場面)
  desk.update(script.viewAt({ t: 0, typed: {}, scene: null }, null, data));

  let puppet = null;
  let timeline = null;
  let unwatch = null;
  let chapter = -1;
  let wasPlaying = false;
  let resuming = false;       // 理由が外れて自分で play() している最中 (利用者の再生と区別する)
  const holds = new Set();    // 止めている理由 (空 = 理由なし。止まっていれば利用者が止めた)

  function hold(reason) {
    if (!puppet) return;
    if (puppet.playing) { holds.add(reason); puppet.pause(); }
    else if (holds.size) holds.add(reason);   // 別の理由で止めている間に重なった理由も覚える (利用者が止めたものには付けない)
  }
  function release(reason) {
    if (!holds.delete(reason) || holds.size || !puppet) return;
    resuming = true;
    try { puppet.play(); } finally { resuming = false; }
  }

  // 再生 / 停止のたびに呼ばれる。止まっていたものが動き出したら、利用者の再生なら理由を捨て、排他に番を確かめさせる。
  // 時間軸を操作している最中 (gesture) は確かめない: 操作の終わりに claim で番を取る (先に確かめると一度止め直してしまう)
  function watch(api) {
    const playing = !!api.playing;
    if (playing && !wasPlaying) {
      if (!resuming) holds.clear();
      if (exclusive && !gesture) queueMicrotask(() => exclusive.check());   // 次のフレームより前 (puppet の知らせの外で止め直す)
    }
    wasPlaying = playing;
  }

  // 利用者の操作 (再生ボタン・章のラベル・つまみ) を時間軸の要素の出来事で拾う (puppet/timeline.js は直さない)。
  // 捕捉で「操作中」の印を付け、時間軸の処理 (再生・飛ぶ・止める) が済んだ泡立ちで claim して番を取る。
  // つまみは掴んだ時点で時間軸が止める = 利用者が止めたのと同じなので、理由を捨てる (claim しても勝手には動かない)
  let gesture = false;
  const USER_EVENTS = ["click", "pointerdown", "input"];
  // ボタン (再生・章) は click だけ。pointerdown で claim すると、印つきで止まっていたものが動き出してから click の
  // 「再生中なら止める」に当たってしまう。つまみ (range) は掴んだ・動かした・押した、のどれでも
  const isControl = (e) => {
    if (!(e.target instanceof Element) || !rail.contains(e.target)) return false;
    if (e.target.closest("input")) return true;
    return e.type === "click" && !!e.target.closest("button");
  };
  const onCapture = (e) => {
    if (!isControl(e)) return;
    gesture = true;
    if (e.target.closest("input")) holds.clear();
    setTimeout(() => { if (gesture) { gesture = false; exclusive?.check(); } });   // 泡立ちが来なかったときの保険
  };
  const onBubble = (e) => {
    if (!gesture || !isControl(e)) return;
    gesture = false;
    exclusive?.claim(name);
  };
  function listenRail(on) {
    if (!exclusive || !rail) return;
    for (const type of USER_EVENTS) {
      rail[on ? "addEventListener" : "removeEventListener"](type, onCapture, true);
      rail[on ? "addEventListener" : "removeEventListener"](type, onBubble);
    }
  }

  function start() {
    if (puppet) return;
    puppet = createPuppet(stage, {
      script: script.steps,
      space: { width: SPACE_WIDTH },
      from: [640, 640],
      loop,
      autoplay: !reduced,
      observeResize,
      // reduced: 自分では動かず still の場面で止めておき、再生ボタンや章を押したときだけ動く。puppet 自身の
      // reduced-motion の扱い (どの時刻を指しても still を描く) は切る。切らないと章やつまみを動かしても絵が変わらない
      ...(reduced ? { env: { matchMedia: undefined } } : {}),
      reduced: "still",
      // 的を測る前に、その時刻の絵を描いておく。描かずに測ると、seek で飛んだとき前の時刻の DOM で測り
      // (検索欄がまだレポートの下に隠れている等)、カーソルが古い位置を指したまま止まる。onFrame でもう一度描く (同じ絵)
      beforeFrame: (t, api) => {
        desk.setMainZoom?.(zoomAt(t, api));
        desk.update(script.viewAt(sample(api.plan, t), api, data));
      },
      onFrame: (state, api) => {
        desk.update(script.viewAt(state, api, data));
        onFrame?.(state, api);
        if (onChapter) {
          const i = chapterIndexAt(api.time, script.chapters, (at) => api.markTime(at));
          if (i !== chapter) { chapter = i; onChapter(i); }
        }
      },
      onError: (err) => console.warn("ClipDex LP: 実演の台本を組めない", err),
    });
    if (reduced) puppet.seek("still");
    timeline = createTimeline(rail, {
      clock: puppet,
      chapters: script.chapters.map((c) => ({ label: c.label[lang], at: c.at })),
      texts: TEXTS[lang],
    });
    listenRail(true);
    stale = false;
    wasPlaying = puppet.playing;
    unwatch = puppet.subscribe(watch);
    exclusive?.check();   // 番でなければ、動き出す前 (最初のフレームの前) に止める
  }

  // 排他に渡す顔。理由つきで止めている間も「進むはずのもの」として数える (番を失えば排他の印も重ねて付く)
  const leave = exclusive?.join(name, {
    el: stage,
    get playing() { return !!puppet && (puppet.playing || holds.size > 0); },
    pause() { hold("exclusive"); },
    play() { release("exclusive"); },
  }) ?? null;

  if (autostart) start();

  return {
    get puppet() { return puppet; },
    start,
    /** 幅が変わっていたら的を測り直す (同じ操作の同じ進みから続く) */
    refresh() {
      if (puppet && stale) { stale = false; puppet.refresh(); }
    },
    /** reason つき: その理由で止める (理由が全部外れたら動く)。reason なし: 利用者が止めたのと同じ */
    pause(reason) {
      if (!puppet) return;
      if (reason) hold(reason);
      else { holds.clear(); puppet.pause(); }
    },
    /** reason つき: その理由を外す。reason なし: 利用者の再生と同じ (番でなければ排他が止め直す) */
    play(reason) {
      if (!puppet) return;
      if (reason) release(reason);
      else puppet.play();
    },
    get playing() { return !!puppet?.playing; },
    destroy() {
      leave?.();
      listenRail(false);
      unwatch?.();
      ro?.disconnect();
      timeline?.destroy();
      puppet?.destroy();
      host.replaceChildren();
      holds.clear();
      puppet = timeline = unwatch = null;
    },
  };
}
