// 台本で動く偽カーソル: 時計（rAF 1 本）・描画・画面外 / タブ裏 / reduced-motion・リサイズの測り直し。
import { compile, sample, stateAfter, markTime, remap, span, rectPoint } from "./script.js";

export const ARROW_SVG =
  '<svg viewBox="0 0 22 24" width="22" height="24" aria-hidden="true" focusable="false">' +
  '<path d="M3 2 L19 11 L11.5 12.8 L8 20 Z" fill="currentColor" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
export const ARROW_HOT = [3, 2];

/** 既定のカーソルの要素（位置は外側、押したときの縮みは内側の svg に当てる）。 */
export function makeArrow(doc = document) {
  const el = doc.createElement("div");
  el.className = "puppet-cursor";
  el.innerHTML = ARROW_SVG;
  return el;
}

const globalEnv = () => ({
  raf: (f) => globalThis.requestAnimationFrame(f),
  caf: (id) => globalThis.cancelAnimationFrame(id),
  matchMedia: globalThis.matchMedia ? (q) => globalThis.matchMedia(q) : null,
  IntersectionObserver: globalThis.IntersectionObserver ?? null,
  ResizeObserver: globalThis.ResizeObserver ?? null,
  document: globalThis.document ?? null,
});

const MAX_DT = 0.1;     // s。1 フレームで進める上限（重い 1 フレームで場面を飛ばさない）
const MAX_WRAPS = 4;    // 1 フレームで回るループの上限（超えた分は周期で畳む）

/** events のうち時刻が t より後の最初の番号。 */
const firstAfter = (events, t) => {
  let lo = 0, hi = events.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (events[mid].t <= t) lo = mid + 1; else hi = mid; }
  return lo;
};

/**
 * @param stage 座標の基準の要素（カーソルはこの中に absolute で置く）
 * @param o 設計書「契約」・README の通り
 */
export function createPuppet(stage, o = {}) {
  const env = { ...globalEnv(), ...(o.env || {}) };
  const doc = env.document ?? stage.ownerDocument;
  const manual = o.clock === "manual";
  const loop = o.loop !== false;
  const space = o.space && Number.isFinite(o.space.width) && o.space.width > 0 ? { width: o.space.width } : null;
  const reducedAt = o.reduced ?? "end";
  const threshold = o.offscreen === null ? null : Number.isFinite(o.offscreen) ? o.offscreen : 0.15;
  const cb = (name, ...args) => { const f = o[name]; if (typeof f === "function") f(...args); };

  // ---- 測る（DOM を触る前に最初の台本を組む: 組めずに例外で抜けても何も残さない） ----
  const scale = () => (space ? (stage.clientWidth || 0) / space.width || 1 : 1);
  const measureCss = o.measure || ((el) => {
    const r = el.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    if (r.width === 0 && r.height === 0 && el.getClientRects && el.getClientRects().length === 0) return null;   // display: none
    // 祖先の transform の拡大縮小 f は、画面上の矩形 ÷ stage の自分の幅で出して、ここで吸収する (傾き = 3D は吸収しない)
    const f = s.width / (stage.offsetWidth || stage.clientWidth || s.width) || 1;
    return {
      x: (r.left - s.left - (stage.clientLeft || 0) * f) / f + (stage.scrollLeft || 0),
      y: (r.top - s.top - (stage.clientTop || 0) * f) / f + (stage.scrollTop || 0),
      w: r.width / f, h: r.height / f,
    };
  });
  const resolve = (target) => {
    const el = typeof target === "string" ? stage.querySelector(target) : target;
    if (!el || typeof el.getBoundingClientRect !== "function") return null;
    const r = measureCss(el, stage);
    if (!r) return null;
    const k = scale();
    return { x: r.x / k, y: r.y / k, w: r.w / k, h: r.h / k };
  };
  // 組み立て時に測れない track の行き先の仮の点: stage の中央（space の座標）
  const center = () => { const k = scale(); return [(stage.clientWidth || 0) / 2 / k, (stage.clientHeight || 0) / 2 / k]; };
  const build = (steps, from, visible) => compile(steps, {
    from, visible, resolve, seed: o.seed ?? 0, travel: o.travel, curve: o.curve, keys: o.keys,
    track: o.track === true, guess: center,
  });
  const fail = (err) => { if (typeof o.onError === "function") o.onError(err); else throw err; };

  let script = o.script || [];
  let buildFrom = o.from;   // 測り直しで使う始めの位置（省略なら最初の行き先を測り直す）
  let plan;
  try { plan = build(script, buildFrom, o.visible); }
  catch (err) {
    if (typeof o.onError !== "function") throw err;
    plan = compile([], { from: [0, 0], visible: false });
    o.onError(err);
  }

  // ---- カーソルの要素 ----
  const ownCursor = !o.cursor;
  const cursor = o.cursor || makeArrow(doc);
  const hot = Array.isArray(o.hot) ? o.hot : ownCursor ? ARROW_HOT : [0, 0];
  const saved = ownCursor ? null : {
    style: cursor.getAttribute("style"),
    aria: cursor.getAttribute("aria-hidden"),
    pressed: cursor.getAttribute("data-pressed"),
    visible: cursor.getAttribute("data-visible"),
    parent: cursor.parentNode,
    next: cursor.nextSibling,
  };
  cursor.setAttribute("aria-hidden", "true");
  const cs = cursor.style;
  cs.position = "absolute"; cs.left = "0px"; cs.top = "0px";
  cs.pointerEvents = "none"; cs.willChange = "transform";
  cs.setProperty("--puppet-hot-x", `${hot[0]}px`);
  cs.setProperty("--puppet-hot-y", `${hot[1]}px`);
  if (cursor.parentNode !== stage) stage.appendChild(cursor);   // 座標は stage が原点なので stage の中へ移す（destroy で元の親へ）

  let stagePos = null;
  if (o.positionStage !== false && doc?.defaultView?.getComputedStyle && doc.defaultView.getComputedStyle(stage).position === "static") {
    stagePos = stage.style.position;
    stage.style.position = "relative";
  }

  // ---- 状態 ----
  let t = 0;
  let next = 0;            // 次に配る合図の番号（plan.events の）
  let ended = false;
  let wantPlay = o.autoplay !== false;
  let rate = Number.isFinite(o.rate) && o.rate > 0 ? o.rate : 1;
  let reducedOn = false;
  let inView = true;
  let docShown = true;
  let rafId = 0;
  let lastStamp = null;
  let gen = 0;             // 命令（seek / pause / setScript / refresh / destroy、終わりからの play）ごとに増える。配送の途中で変われば中断
  let dead = false;
  const subs = new Set();  // subscribe の購読者
  let notifying = false, renotify = false, drawing = false, redrawAgain = false, notifyLater = false;
  // track の行き先: 最後に測れた点（同じ連続再生の中の欠測だけを埋める。seek・ループの継ぎ目・組み直し・reduced の切替で捨てる）
  const seen = new Map();
  const last = { tf: "", pressed: "", visible: "" };
  let state = null;

  const reducedTime = () => {
    if (reducedAt === "start") return 0;
    if (reducedAt === "end") return plan.duration;
    const m = markTime(plan, reducedAt);
    return Number.isFinite(m) ? m : plan.duration;
  };

  /** track の行き先をいまの DOM で測る（space の座標）。測れなければ最後に測れた点、それも無ければ null。 */
  const locate = (a) => {
    const el = a.target;
    const gone = typeof el === "object" && el !== null && el.isConnected === false;   // 文書から外れた要素は測らない（measure が矩形を返しても）
    const r = gone ? null : resolve(el);
    const p = r ? rectPoint(r, a.at) : null;
    if (p && Number.isFinite(p[0]) && Number.isFinite(p[1])) { seen.set(a.index, p); return p; }
    return seen.get(a.index) ?? null;
  };
  const how = () => (plan.anchors.length ? { locate } : undefined);

  /**
   * 購読者へ知らせる。知らせている最中の知らせは、いまの周を打ち切って頭からやり直す（同じ状態を二重に渡さない・再帰しない）。
   * やり直しは 4 周まで。超えたら最後の状態で全員に 1 回ずつ（その周の中の命令ではもうやり直さない）。
   * 描いている最中の知らせは、描き終わってから（新しい time と古い絵を渡さない）。
   */
  function notify() {
    if (dead) return;
    if (drawing) { notifyLater = true; return; }
    notifyLater = false;
    if (notifying) { renotify = true; return; }
    notifying = true;
    try {
      let round = 0;
      do {
        renotify = false;
        const last = round === 4;
        for (const fn of [...subs]) {
          if (dead) return;
          if (!subs.has(fn)) continue;
          fn(api);
          if (renotify && !last) break;
        }
        if (last) break;
        round++;
      } while (renotify);
    } finally { notifying = false; renotify = false; }
  }

  /**
   * 描く（onFrame まで）。知らせは呼ぶ側。描いている最中に命令（onFrame の中の seek など）で描き直しが要れば、
   * いまの描画を終えてから描き直す（入れ子にしない）。4 回で収まらなければ、最後はコールバック（beforeFrame・onFrame）を
   * 呼ばずにカーソルと state だけを描く（time と state と絵を揃えて終える）。
   */
  function draw() {
    if (dead) return;
    if (drawing) { redrawAgain = true; return; }
    drawing = true;
    try {
      for (let i = 0; i < 4; i++) {
        redrawAgain = false;
        paint();
        if (dead || !redrawAgain) break;
      }
      if (!dead && redrawAgain) { redrawAgain = false; paint({ quiet: true }); }
    } finally { drawing = false; redrawAgain = false; }
  }
  /** draw の最中に溜めた知らせを出す（finish の途中で命令が来て抜けるとき）。 */
  const flushLater = () => { if (notifyLater) notify(); };
  function render() { draw(); notify(); }

  function paint({ quiet = false } = {}) {
    const time = reducedOn ? reducedTime() : t;
    if (plan.anchors.length && !quiet) cb("beforeFrame", time, api);   // 時刻だけで決まる層（的を動かすスクロールなど）を、測る前に合わせる
    if (dead || redrawAgain) return;                          // beforeFrame の中の命令: 古い時刻では描かず、新しい時刻で描き直す
    state = sample(plan, time, how());
    const k = scale();
    const tf = `translate3d(${(state.x * k - hot[0]).toFixed(2)}px, ${(state.y * k - hot[1]).toFixed(2)}px, 0)`;
    if (tf !== last.tf) { cs.transform = tf; last.tf = tf; }
    const p = state.pressed ? "true" : "false";
    if (p !== last.pressed) { cursor.setAttribute("data-pressed", p); last.pressed = p; }
    const v = state.visible ? "true" : "false";
    if (v !== last.visible) { cursor.setAttribute("data-visible", v); last.visible = v; }
    if (!quiet) cb("onFrame", state, api);
  }

  const running = () => !dead && !manual && wantPlay && !reducedOn && inView && docShown && plan.duration > 0 && !ended;
  function schedule() {
    if (rafId || !running()) return;
    rafId = env.raf(frame);
  }
  function unschedule() {
    if (rafId) env.caf(rafId);
    rafId = 0;
    lastStamp = null;
  }
  function frame(stamp) {
    rafId = 0;
    if (!running()) { lastStamp = null; return; }
    const dt = lastStamp == null ? 0 : Math.min(MAX_DT, Math.max(0, (stamp - lastStamp) / 1000));
    lastStamp = stamp;
    step(dt * rate);
    schedule();
  }

  /** 時刻 upTo までの合図を配る（次の番号から順に）。途中で命令が来たら false。 */
  function deliverTo(upTo) {
    const g = gen;
    const ev = plan.events;
    while (next < ev.length && ev[next].t <= upTo) {
      const e = ev[next++];
      t = e.t;
      if (plan.anchors.length) { cb("beforeFrame", t, api); if (dead || gen !== g) return false; }
      state = stateAfter(plan, e, how());   // コールバックの中の setScript は、この状態の位置から動き出す
      if (e.type === "mark") cb("onMark", e.id, state, api);
      else if (e.type === "press") cb("onPress", state, api);
      else if (e.type === "release") cb("onRelease", state, api);
      if (dead || gen !== g) return false;
    }
    return true;
  }

  /** 終わりへ着いた: 終点を描く → onEnd → 購読者へ 1 回。途中で命令が来たら（play で頭から等）そこで止める。 */
  function finish(g) {
    ended = true;
    unschedule();
    draw();
    if (dead || gen !== g) { flushLater(); return; }
    cb("onEnd", api);
    if (dead || gen !== g) { flushLater(); return; }
    notify();
  }

  function step(d) {
    if (dead || ended) return;
    const g = gen;
    const D = plan.duration;
    if (D <= 0) {
      // 長さ 0: 合図を配って終わる（loop でも回さない）。auto の時計は回らないので、manual の advance からだけ来る
      if (!deliverTo(0)) return;
      if (!loop) finish(g); else render();
      return;
    }
    let remaining = Math.max(0, d);
    let wraps = 0;
    if (!deliverTo(t)) return;            // 頭（時刻 0）や、止めた時刻に残っていた同時刻の合図
    while (remaining > 0) {
      const from = t;
      const to = from + remaining;
      if (to < D || !loop) {
        const end = Math.min(to, D);
        if (!deliverTo(end)) return;
        t = end;
        remaining = 0;
        if (end >= D) { finish(g); return; }
      } else {
        if (!deliverTo(D)) return;
        remaining -= D - from;            // 配る前の時刻から数える（配ると t は合図の時刻になる）
        t = D;
        cb("onLoop", api);
        if (dead || gen !== g) return;
        t = 0; next = 0;
        seen.clear();
        if (!deliverTo(0)) return;
        if (++wraps >= MAX_WRAPS) remaining %= D;
      }
    }
    render();
  }

  /** 時刻を置き直す（合図は配らない。その時刻までの合図は済んだ扱い）。 */
  function place(time, { fresh = false } = {}) {
    seen.clear();
    t = Math.min(Math.max(0, time), plan.duration);
    next = fresh ? 0 : firstAfter(plan.events, t);
    ended = !fresh && !loop && plan.duration > 0 && t >= plan.duration;
    lastStamp = null;
  }

  // ---- 外の出来事 ----
  const cleanups = [];
  if (!manual) {
    if (env.matchMedia) {
      const mq = env.matchMedia("(prefers-reduced-motion: reduce)");
      const onMq = () => {
        const v = !!mq.matches;
        if (v === reducedOn) return;
        reducedOn = v;
        seen.clear();
        if (reducedOn) unschedule();
        render();
        schedule();
      };
      reducedOn = !!mq.matches;
      if (mq.addEventListener) { mq.addEventListener("change", onMq); cleanups.push(() => mq.removeEventListener("change", onMq)); }
    }
    if (threshold !== null && env.IntersectionObserver) {
      inView = false;
      const io = new env.IntersectionObserver((entries) => {
        const e = entries[entries.length - 1];
        const v = !!e.isIntersecting && e.intersectionRatio >= threshold;
        if (v === inView) return;
        inView = v;
        if (!inView) unschedule(); else schedule();
      }, { threshold: [0, threshold] });
      io.observe(stage);
      cleanups.push(() => io.disconnect());
    }
    if (doc) {
      const onVis = () => {
        docShown = doc.visibilityState !== "hidden";
        if (!docShown) unschedule(); else schedule();
      };
      docShown = doc.visibilityState !== "hidden";
      doc.addEventListener("visibilitychange", onVis);
      cleanups.push(() => doc.removeEventListener("visibilitychange", onVis));
    }
  }
  if (env.ResizeObserver && o.observeResize !== false) {
    let width = stage.clientWidth;
    const ro = new env.ResizeObserver(() => {
      if (stage.clientWidth === width) return;
      width = stage.clientWidth;
      if (!api.refresh()) render();   // 測り直せなくても、前の台本を新しい縮尺で描く
    });
    ro.observe(stage);
    cleanups.push(() => ro.disconnect());
  }

  /** 組み直し。組んでいる間に別の命令が来たら（行き先の関数・measure からの再入）捨てる。 */
  function rebuild(steps, from, visible) {
    const g = gen;
    let p;
    try { p = build(steps, from, visible); }
    catch (err) { if (!dead) fail(err); return null; }
    return dead || gen !== g ? null : p;
  }

  // ---- API ----
  const api = {
    get time() { return t; },
    get duration() { return plan.duration; },
    get state() { return state; },
    get plan() { return plan; },
    get playing() { return wantPlay && !ended; },
    get ended() { return ended; },
    get rate() { return rate; },
    set rate(v) { if (Number.isFinite(v) && v > 0) rate = v; },
    get element() { return cursor; },
    play() {
      if (dead) return;
      if (wantPlay && !ended) return;   // もう再生している（知らせない）
      wantPlay = true;
      lastStamp = null;
      if (ended) {
        gen++;                            // 終わりの処理（onEnd・知らせ）の途中なら、そこで止める
        place(0, { fresh: true });
        render();                         // 時計が回らない（画面外など）ときも 0 の絵と知らせ
      } else notify();
      schedule();
    },
    pause() {
      if (dead || !wantPlay) return;      // もう止めている（知らせない）
      wantPlay = false;
      gen++;
      unschedule();
      render();
    },
    /** 秒か場面の名前へ。合図は出さない。場面が無ければ false。 */
    seek(to) {
      if (dead) return false;
      const time = typeof to === "string" ? markTime(plan, to) : Number(to);
      if (!Number.isFinite(time)) return false;
      gen++;
      place(time);
      if (ended) unschedule();
      render();
      schedule();
      return true;
    },
    restart() {
      if (dead) return;
      gen++;
      wantPlay = true;
      place(0, { fresh: true });
      render();
      schedule();
    },
    /** 台本を差し替えて頭から。from を省くと、いまの位置から動き出す。測れなければ前の台本のまま（onError）。 */
    setScript(steps, { from } = {}) {
      if (dead) return false;
      const cur = state ? [state.x, state.y] : undefined;
      const start = from === undefined ? cur : from;
      const p = rebuild(steps, start, state ? state.visible : o.visible);
      if (!p) return false;
      script = steps; plan = p; buildFrom = start;
      gen++;
      place(0, { fresh: true });
      render();
      schedule();
      return true;
    },
    /** 行き先を測り直す。同じ操作の同じ進みから続く（秒は伸び縮みする）。 */
    refresh() {
      if (dead) return false;
      const p = rebuild(script, buildFrom, plan.initial.visible);
      if (!p) return false;
      const nt = remap(plan, p, t);
      const wasEnded = ended;
      plan = p;
      gen++;
      place(nt);
      if (wasEnded && !loop) ended = t >= plan.duration;
      render();
      schedule();
      return true;
    },
    /** 時刻を変えずに描き直す（track の行き先を測り直す）。onFrame の中からは何もしない。 */
    redraw() { if (!dead && !drawing) render(); },
    /** いまの台本の場面の時刻（無ければ NaN）。 */
    markTime(name) { return markTime(plan, name); },
    /** いまの台本の区間 [始, 終]（as の名前 → 場面の名前。無ければ null）。 */
    span(name) { return span(plan, name); },
    /** 描いたあと・再生 / 停止・終わりのたびに fn(api)。返り値で外す。 */
    subscribe(fn) {
      if (dead || typeof fn !== "function") return () => {};
      subs.add(fn);
      return () => { subs.delete(fn); };
    },
    /** 外の時計で進める（clock: "manual" のときだけ）。 */
    advance(dt) {
      if (dead || !manual || !wantPlay) return;
      const d = Number(dt);
      step(Number.isFinite(d) ? Math.max(0, d) * rate : 0);
    },
    destroy() {
      if (dead) return;
      dead = true;
      gen++;
      subs.clear();
      seen.clear();
      unschedule();
      cleanups.splice(0).forEach((f) => f());
      if (ownCursor) cursor.remove();
      else {
        const put = (k, v) => (v == null ? cursor.removeAttribute(k) : cursor.setAttribute(k, v));
        put("style", saved.style); put("aria-hidden", saved.aria);
        put("data-pressed", saved.pressed); put("data-visible", saved.visible);
        if (saved.parent !== stage) {
          if (saved.parent) saved.parent.insertBefore(cursor, saved.next && saved.next.parentNode === saved.parent ? saved.next : null);
          else cursor.remove();
        }
      }
      if (stagePos !== null) stage.style.position = stagePos;
    },
  };

  render();
  schedule();
  return api;
}
