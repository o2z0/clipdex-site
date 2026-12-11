import { test } from "node:test";
import assert from "node:assert/strict";
import { travelTime, bendFor, makeRoute, minJerk, TRAVEL } from "../../../assets/lp/puppet/route.js";
import { compile, sample, crossed, stateAfter, markTime, remap, graphemes, keyTimes, kindOf, PRESS, span, progress } from "../../../assets/lp/puppet/script.js";
import { createPuppet } from "../../../assets/lp/puppet/puppet.js";

const near = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, msg ?? `${a} ≉ ${b}`);

// ---- 偽の DOM と時計 ------------------------------------------------------------

let ORDER = 0;
function fakeEl(doc, rect = { x: 0, y: 0, w: 0, h: 0 }) {
  const attrs = new Map();
  const styleProps = {};
  const el = {
    order: ORDER++,
    rect: { ...rect },
    children: [],
    parentNode: null,
    isConnected: true,
    clientWidth: rect.w, clientLeft: 0, clientTop: 0, scrollLeft: 0, scrollTop: 0,
    ownerDocument: doc,
    innerHTML: "",
    className: "",
    hiddenDisplay: false,
    style: Object.assign(styleProps, { setProperty(k, v) { styleProps[k] = v; } }),
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(c) { if (c.parentNode) c.remove(); c.parentNode = el; el.children.push(c); return c; },
    insertBefore(c, ref) { if (c.parentNode) c.remove(); c.parentNode = el; const i = ref ? el.children.indexOf(ref) : -1; if (i < 0) el.children.push(c); else el.children.splice(i, 0, c); return c; },
    get nextSibling() { const p = el.parentNode; if (!p) return null; return p.children[p.children.indexOf(el) + 1] ?? null; },
    remove() { if (el.parentNode) { el.parentNode.children = el.parentNode.children.filter((x) => x !== el); el.parentNode = null; } },
    querySelector(sel) { return doc.selectors.get(sel) ?? null; },
    getBoundingClientRect() {
      if (el.hiddenDisplay) return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
      const r = el.rect;
      return { left: r.x, top: r.y, width: r.w, height: r.h, right: r.x + r.w, bottom: r.y + r.h };
    },
    getClientRects() { return el.hiddenDisplay ? [] : [1]; },
    compareDocumentPosition(other) { return other.order > el.order ? 4 : 2; },
  };
  return el;
}
function fakeDoc() {
  const listeners = new Map();
  const doc = {
    selectors: new Map(),
    visibilityState: "visible",
    createElement() { return fakeEl(doc); },
    addEventListener(t, f) { (listeners.get(t) ?? listeners.set(t, new Set()).get(t)).add(f); },
    removeEventListener(t, f) { listeners.get(t)?.delete(f); },
    fire(t) { [...(listeners.get(t) ?? [])].forEach((f) => f()); },
    count(t) { return listeners.get(t)?.size ?? 0; },
    defaultView: { getComputedStyle: () => ({ position: "relative" }) },
  };
  return doc;
}
function fakeEnv({ reduced = false } = {}) {
  const doc = fakeDoc();
  let id = 0;
  const frames = new Map();
  let stamp = 0;
  const ios = [];
  const ros = [];
  const mq = { matches: reduced, fns: new Set(), addEventListener(_, f) { this.fns.add(f); }, removeEventListener(_, f) { this.fns.delete(f); } };
  class IO {
    constructor(fn, opts) { this.fn = fn; this.opts = opts; this.targets = new Set(); ios.push(this); }
    observe(t) { this.targets.add(t); }
    unobserve(t) { this.targets.delete(t); }
    disconnect() { this.targets.clear(); this.dead = true; }
    emit(entries) { this.fn(entries); }
  }
  class RO {
    constructor(fn) { this.fn = fn; ros.push(this); }
    observe() {} disconnect() { this.dead = true; }
  }
  const env = {
    document: doc,
    raf: (f) => { frames.set(++id, f); return id; },
    caf: (i) => { frames.delete(i); },
    matchMedia: () => mq,
    IntersectionObserver: IO,
    ResizeObserver: RO,
    view: { innerWidth: 1000, innerHeight: 800 },
  };
  const tick = (ms = 16) => {
    stamp += ms;
    const list = [...frames.values()];
    frames.clear();
    list.forEach((f) => f(stamp));
  };
  const run = (seconds, ms = 16) => { for (let i = 0; i < Math.ceil((seconds * 1000) / ms); i++) tick(ms); };
  const setReduced = (v) => { mq.matches = v; [...mq.fns].forEach((f) => f()); };
  return { env, doc, tick, run, pending: () => frames.size, ios, ros, setReduced };
}
const seeIO = (h, visible = true, ratio = 1) => h.ios.forEach((io) => io.emit([{ isIntersecting: visible, intersectionRatio: visible ? ratio : 0, target: [...io.targets][0] }]));

// ---- route ---------------------------------------------------------------

test("travelTime: 近すぎれば 0、距離で単調に増え、上限で止まる、的が大きいほど短い", () => {
  assert.equal(travelTime(1, 28), 0);
  const a = travelTime(100, 28), b = travelTime(400, 28), c = travelTime(1e7, 28);
  assert.ok(a > 0 && a < b && b <= c);
  assert.equal(c, TRAVEL.max);
  assert.ok(travelTime(400, 120) < b);
  near(travelTime(400, NaN), b, 1e-12);
  near(travelTime(400, 0), travelTime(400, 1), 1e-12);
  near(a, 0.16 + 0.11 * Math.log2(1 + 100 / 28), 1e-12);
});

test("bendFor: 距離に比例して上限で止まる、side で向き", () => {
  near(bendFor(100, 1), 14);
  near(bendFor(100, -1), -14);
  near(bendFor(10000, 1), 56);
  assert.equal(bendFor(0, 1), 0);
});

test("makeRoute: 端点・膨らみの最大は bend・bend 0 は弦の上", () => {
  const r = makeRoute([0, 0], [200, 0], { bend: 30 });
  assert.deepEqual(r.at(0), [0, 0]);
  assert.deepEqual(r.at(1), [200, 0]);
  let maxY = 0;
  for (let i = 0; i <= 200; i++) maxY = Math.max(maxY, Math.abs(r.at(i / 200)[1]));
  near(maxY, 30, 0.6);
  // 進む向き (+x) の左（y が +）へ膨らむ
  assert.ok(r.at(0.5)[1] > 0);
  const s = makeRoute([10, 10], [110, 110], { bend: 0 });
  for (let i = 0; i <= 10; i++) { const [x, y] = s.at(i / 10); near(x, y, 1e-9); }
});

test("makeRoute: 弧長の進みが最小躍度に沿う（曲がり目で速さが折れない）", () => {
  const r = makeRoute([0, 0], [300, 0], { bend: 50 });
  const N = 400;
  const pts = Array.from({ length: N + 1 }, (_, i) => r.at(i / N));
  const cum = [0];
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[N];
  for (let i = 0; i <= N; i += 20) near(cum[i] / L, minJerk(i / N), 0.01, `p=${i / N}`);
});

test("makeRoute: 同じ点は動かない", () => {
  const r = makeRoute([5, 5], [5, 5], { bend: 20 });
  assert.equal(r.length, 0);
  assert.deepEqual(r.at(0.5), [5, 5]);
});

// ---- script ---------------------------------------------------------------

test("kindOf: 種類が無い・2 つは例外", () => {
  assert.throws(() => kindOf({}), /ちょうど 1 つ/);
  assert.throws(() => kindOf({ move: [0, 0], click: true }), /ちょうど 1 つ/);
  assert.equal(kindOf({ drag: [0, 0], from: [1, 1] }), "drag");
});

test("compile: 始めの位置は最初の行き先（最初の移動は 0 秒）、移動の秒は travelTime", () => {
  const p = compile([{ move: [100, 100] }, { move: [400, 100] }]);
  assert.equal(p.segments[0].t1 - p.segments[0].t0, 0);
  near(p.segments[1].t1 - p.segments[1].t0, travelTime(300, undefined));
  near(p.duration, travelTime(300, undefined));
  const q = compile([{ move: [100, 100] }], { from: [0, 0] });
  assert.ok(q.duration > 0);
});

test("compile: 明示の time が勝つ（距離 0 でもその秒数その場に）", () => {
  const p = compile([{ move: [10, 10] }, { move: [10, 10], time: 0.5 }]);
  near(p.duration, 0.5);
  const s = sample(p, 0.25);
  assert.deepEqual([s.x, s.y], [10, 10]);
});

test("compile: 曲げは移動ごとに交互、seed で反転", () => {
  const p = compile([{ move: [0, 0] }, { move: [200, 0] }, { move: [0, 0] }], {});
  const b = p.segments.filter((s) => s.route).map((s) => Math.sign(s.route.bend));
  assert.deepEqual(b, [1, -1]);
  const q = compile([{ move: [0, 0] }, { move: [200, 0] }, { move: [0, 0] }], { seed: 1 });
  assert.deepEqual(q.segments.filter((s) => s.route).map((s) => Math.sign(s.route.bend)), [-1, 1]);
});

test("click: 押す区間で pressed、離すのは release の頭", () => {
  const p = compile([{ move: [0, 0] }, { click: [100, 0] }]);
  const press = p.segments.find((s) => s.kind === "press");
  const rel = p.segments.find((s) => s.kind === "release");
  near(press.t1 - press.t0, PRESS.down);
  near(rel.t0, press.t1);
  assert.equal(sample(p, press.t0).pressed, true);
  assert.equal(sample(p, (press.t0 + press.t1) / 2).pressed, true);
  assert.equal(sample(p, rel.t0).pressed, false);
  const ev = crossed(p, -Infinity, p.duration).map((e) => e.type);
  assert.deepEqual(ev, ["press", "release"]);
});

test("drag: from へ移ってから押し、まっすぐ動かして離す。drag の中は押したまま", () => {
  const p = compile([{ drag: [300, 200], from: [100, 200] }], { from: [0, 0] });
  const kinds = p.segments.map((s) => s.kind);
  assert.deepEqual(kinds, ["move", "press", "drag", "release"]);
  const d = p.segments[2];
  near(d.t1 - d.t0, travelTime(200, undefined) * PRESS.dragScale);
  for (let i = 1; i < 10; i++) {
    const s = sample(p, d.t0 + ((d.t1 - d.t0) * i) / 10);
    near(s.y, 200, 1e-9);
    assert.equal(s.pressed, true);
    assert.equal(s.phase, "drag");
    near(s.k, i / 10, 1e-9);
  }
});

test("graphemes: 家族の絵文字・結合文字は 1 つ", () => {
  assert.equal(graphemes("👨‍👩‍👧a").length, 2);
  assert.equal(graphemes("é").length, 1);
  assert.equal(graphemes("").length, 0);
});

test("keyTimes: 最初は lead ちょうど、句読点の後は長い、同じ入力で同じ時刻、block で揺らぎが変わる", () => {
  const chars = graphemes("ab, cd");
  const a = keyTimes(chars, {}, 3), b = keyTimes(chars, {}, 3), c = keyTimes(chars, {}, 4);
  near(a[0], 0.15);
  assert.deepEqual([...a], [...b]);
  assert.notDeepEqual([...a], [...c]);
  for (let i = 1; i < a.length; i++) assert.ok(a[i] > a[i - 1]);
  const gapAfterComma = a[3] - a[2];   // "," の次の " "（空白 × 句読点の後）
  const gapPlain = a[1] - a[0];
  assert.ok(gapAfterComma > gapPlain);
});

test("type: 打った文字が単調に増える・同じ into は続けて足す・clear で置き換え・空文字は 0 秒", () => {
  const p = compile([
    { move: [0, 0] },
    { type: "Hi", into: "t" },
    { type: "!", into: "t" },
    { type: "", into: "u" },
    { wait: 0.3 },
    { type: "new", into: "t", clear: true },
  ]);
  let prev = -1;
  const seen = [];
  for (let i = 0; i <= 200; i++) {
    const s = sample(p, (p.duration * i) / 200);
    seen.push(s.typed.t ?? "");
  }
  assert.ok(seen.includes("H") && seen.includes("Hi") && seen.includes("Hi!"));
  const hiPart = seen.slice(0, seen.indexOf("Hi!") + 1);
  for (const x of hiPart) { assert.ok(x.length >= prev); prev = x.length; }
  assert.equal(sample(p, p.duration).typed.t, "new");
  assert.equal(sample(p, p.duration).typed.u, "");
  assert.equal(p.segments.find((s) => s.key === "u").t1 - p.segments.find((s) => s.key === "u").t0, 0);
});

test("mark: scene は通った最後の mark、同じ時刻の並びは全部済んだ状態", () => {
  const p = compile([{ mark: "a" }, { click: [0, 0] }, { mark: "b" }, { hide: true }, { wait: 1 }]);
  const s0 = sample(p, 0);
  assert.equal(s0.scene, "a");
  assert.equal(s0.pressed, true);
  const tb = markTime(p, "b");
  const sb = sample(p, tb);
  assert.equal(sb.scene, "b");
  assert.equal(sb.visible, false);
  assert.ok(Number.isNaN(markTime(p, "zz")));
});

test("crossed: (t0, t1] の台本の順、-Infinity で時刻 0 も、合図ごとの直後の状態", () => {
  const p = compile([{ mark: "a" }, { click: [0, 0] }, { mark: "b" }, { wait: 1 }]);
  assert.deepEqual(crossed(p, 0, p.duration).map((e) => e.type), ["release", "mark"]);
  const all = crossed(p, -Infinity, p.duration);
  assert.deepEqual(all.map((e) => e.type + (e.id ?? "")), ["marka", "press", "release", "markb"]);
  const afterA = stateAfter(p, all[0]);
  assert.equal(afterA.scene, "a");
  assert.equal(afterA.pressed, false);
  const afterPress = stateAfter(p, all[1]);
  assert.equal(afterPress.pressed, true);
  assert.deepEqual(crossed(p, 1, 1), []);
});

test("resolve: 要素の矩形の at の点・Fitts の幅は短い辺・測れない行き先は例外", () => {
  const rects = { a: { x: 100, y: 50, w: 200, h: 40 } };
  const resolve = (k) => rects[k] ?? null;
  const p = compile([{ move: [0, 0] }, { move: "a", at: [0, 1] }], { resolve });
  assert.deepEqual(p.segments[1].to, [100, 90]);
  near(p.segments[1].t1 - p.segments[1].t0, travelTime(Math.hypot(100, 90), 40));
  assert.throws(() => compile([{ move: "zz" }], { resolve }), /測れない/);
  assert.throws(() => compile([{ move: "a" }]), /resolve が要る/);
});

test("show / hide: show の行き先へ瞬間移動、始めの visible", () => {
  const p = compile([{ hide: true }, { show: [300, 300] }, { move: [400, 300] }], { from: [0, 0], visible: false });
  assert.equal(sample(p, 0).x, 300);
  assert.equal(sample(p, 0).visible, true);
  const e = crossed(p, -Infinity, 0).map((x) => x.type);
  assert.deepEqual(e, ["hide", "show"]);
});

test("remap: 測り直しで距離が変わっても、同じ操作の同じ進みから", () => {
  const r = { a: { x: 100, y: 0, w: 20, h: 20 } };
  const resolve = (k) => r[k];
  const steps = [{ move: [0, 0] }, { mark: "s" }, { move: "a" }, { click: true }];
  const p1 = compile(steps, { resolve });
  const mv1 = p1.segments.find((s) => s.kind === "move" && s.route);
  const t = mv1.t0 + (mv1.t1 - mv1.t0) * 0.4;
  r.a = { x: 600, y: 0, w: 20, h: 20 };
  const p2 = compile(steps, { resolve });
  const mv2 = p2.segments.find((s) => s.kind === "move" && s.route);
  const t2 = remap(p1, p2, t);
  near((t2 - mv2.t0) / (mv2.t1 - mv2.t0), 0.4, 1e-9);
  assert.equal(sample(p2, t2).scene, "s");
});

test("sample: t は範囲に収める、空の台本", () => {
  const p = compile([{ move: [0, 0] }, { move: [100, 0] }]);
  assert.deepEqual([sample(p, -5).x, sample(p, 99).x], [0, 100]);
  const e = compile([]);
  assert.equal(e.duration, 0);
  assert.equal(sample(e, 1).phase, "idle");
});

// ---- puppet ---------------------------------------------------------------

function stage(h, w = 640) {
  const s = fakeEl(h.doc, { x: 0, y: 0, w, h: 400 });
  return s;
}

test("puppet: 描画（hot・space の拡大率）、属性、pointer-events なし", () => {
  const h = fakeEnv();
  const st = stage(h, 1280);
  const p = createPuppet(st, { env: h.env, script: [{ move: [100, 50] }], space: { width: 640 }, hot: [3, 2] });
  const c = p.element;
  assert.equal(c.style.transform, "translate3d(197.00px, 98.00px, 0)");
  assert.equal(c.getAttribute("aria-hidden"), "true");
  assert.equal(c.style.pointerEvents, "none");
  assert.equal(c.getAttribute("data-pressed"), "false");
  assert.equal(c.getAttribute("data-visible"), "true");
  assert.equal(c.parentNode, st);
  p.destroy();
  assert.equal(c.parentNode, null);
});

test("puppet: 要素の行き先は stage からの相対を space へ戻して測る", () => {
  const h = fakeEnv();
  const st = stage(h, 1280);
  st.rect.x = 50; st.rect.y = 20;
  const btn = fakeEl(h.doc, { x: 50 + 400, y: 20 + 100, w: 80, h: 40 });
  h.doc.selectors.set("#b", btn);
  const p = createPuppet(st, { env: h.env, script: [{ move: [0, 0] }, { move: "#b" }], space: { width: 640 } });
  const seg = p.plan.segments[1];
  assert.deepEqual(seg.to, [220, 60]);
  p.destroy();
});

test("stage が transform で拡大されていても space の座標で測る", () => {
  // 祖先の scale(1.25) で stage が拡大されている。枠線 1px、縮尺は等倍でない 0.5 (320 / 640) — 等倍だと「2 回割る」誤りが見逃される
  const h = fakeEnv();
  const st = stage(h);
  Object.assign(st, { offsetWidth: 322, clientWidth: 320, clientLeft: 1 });
  st.rect = { x: 100, y: 0, w: 402.5, h: 400 };
  const btn = fakeEl(h.doc, { x: 350, y: 125, w: 80, h: 40 });
  h.doc.selectors.set("#b", btn);
  const p = createPuppet(st, { env: h.env, script: [{ move: [0, 0] }, { move: "#b" }], space: { width: 640 } });
  const seg = p.plan.segments[1];
  // 行き先は要素の中央: x = (350 − 100 − 1 × 1.25) / (1.25 × 0.5) + 80 / 0.625 / 2 = 398 + 64
  assert.deepEqual(seg.to, [398 + 64, 200 + 32]);
  p.destroy();
});

test("puppet: 時刻 0 の合図から順に、seek では呼ばない", () => {
  const h = fakeEnv();
  const log = [];
  const p = createPuppet(stage(h), {
    env: h.env, offscreen: null,
    script: [{ mark: "a" }, { click: [0, 0] }, { mark: "b" }, { wait: 0.5 }],
    onMark: (id) => log.push(id), onPress: () => log.push("press"), onRelease: () => log.push("release"),
  });
  h.run(0.6);
  assert.deepEqual(log.slice(0, 4), ["a", "press", "release", "b"]);
  const n = log.length;
  p.pause();
  assert.equal(p.seek("b"), true);
  assert.equal(log.length, n);
  assert.equal(p.seek("nope"), false);
  p.destroy();
});

test("puppet: ループの継ぎ目は 終わりまで → onLoop → 0 の合図、1 フレームの回数に上限", () => {
  const h = fakeEnv();
  const log = [];
  const p = createPuppet(stage(h), {
    env: h.env, offscreen: null,
    script: [{ mark: "s" }, { wait: 0.05 }, { mark: "e" }, { wait: 0.05 }],
    onMark: (id) => log.push(id), onLoop: () => log.push("loop"),
  });
  h.tick(16); // 初めのフレーム（dt 0）
  h.run(0.1);
  const i = log.indexOf("loop");
  assert.ok(i > 0);
  assert.equal(log[i - 1], "e");
  assert.equal(log[i + 1], "s");
  log.length = 0;
  p.rate = 50;                 // 1 フレーム 0.1 s × 50 = 5 s = 50 周ぶん → 4 周で畳む
  h.tick(100);
  assert.equal(log.filter((x) => x === "loop").length, 4);
  assert.ok(p.time >= 0 && p.time < p.duration);
  p.rate = -1; p.rate = NaN;
  assert.equal(p.rate, 50);
  p.destroy();
});

test("puppet: loop: false は onEnd 1 回で rAF も止まる。play で頭から", () => {
  const h = fakeEnv();
  let ends = 0;
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, loop: false, script: [{ move: [0, 0] }, { wait: 0.2 }], onEnd: () => ends++ });
  h.run(0.5);
  assert.equal(ends, 1);
  assert.equal(h.pending(), 0);
  assert.equal(p.playing, false);
  p.play();
  assert.equal(p.time, 0);
  h.run(0.5);
  assert.equal(ends, 2);
  p.destroy();
});

test("puppet: 画面外とタブ裏では rAF を予約しない、戻った最初のフレームは dt 0", () => {
  const h = fakeEnv();
  const p = createPuppet(stage(h), { env: h.env, script: [{ move: [0, 0] }, { wait: 10 }] });
  assert.equal(h.pending(), 0, "IO の知らせの前は止まっている");
  seeIO(h, true);
  h.run(0.5);
  const t1 = p.time;
  assert.ok(t1 > 0.3);
  seeIO(h, false);
  h.tick(16);
  assert.equal(h.pending(), 0);
  seeIO(h, true, 0.05);              // threshold 0.15 に満たない
  assert.equal(h.pending(), 0);
  seeIO(h, true, 0.5);
  h.tick(5000);                      // 戻った最初のフレーム（隠れていた時間は数えない）
  near(p.time, t1, 1e-9);
  h.doc.visibilityState = "hidden"; h.doc.fire("visibilitychange");
  assert.equal(h.pending(), 0);
  h.doc.visibilityState = "visible"; h.doc.fire("visibilitychange");
  assert.equal(h.pending(), 1);
  p.destroy();
  assert.equal(h.doc.count("visibilitychange"), 0);
});

test("puppet: 1 フレームの dt は 0.1 s で頭打ち", () => {
  const h = fakeEnv();
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, script: [{ move: [0, 0] }, { wait: 10 }] });
  h.tick(16);
  h.tick(2000);
  near(p.time, 0.1, 1e-9);
  p.destroy();
});

test("puppet: reduced は再生位置を変えず reduced の時刻で静止、外すと続きから", () => {
  const h = fakeEnv({ reduced: true });
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, script: [{ move: [0, 0] }, { move: [300, 0] }, { mark: "m" }, { move: [0, 0] }] });
  assert.equal(h.pending(), 0);
  assert.equal(p.state.x, 0);           // end = 最後の位置
  assert.equal(p.state.scene, "m");
  assert.equal(p.time, 0);
  h.setReduced(false);
  assert.equal(h.pending(), 1);
  h.run(0.2);
  assert.ok(p.time > 0);
  p.destroy();
  const h2 = fakeEnv({ reduced: true });
  const q = createPuppet(stage(h2), { env: h2.env, reduced: "m", script: [{ move: [0, 0] }, { move: [300, 0] }, { mark: "m" }, { move: [0, 0] }] });
  assert.equal(q.state.x, 300);
  q.destroy();
});

test("puppet: コールバックの中の destroy・seek でそのフレームの残りを配らない", () => {
  const h = fakeEnv();
  const log = [];
  let p = createPuppet(stage(h), {
    env: h.env, offscreen: null,
    script: [{ mark: "a" }, { mark: "b" }, { wait: 1 }],
    onMark: (id) => { log.push(id); if (id === "a") p.destroy(); },
    onFrame: () => log.push("frame"),
  });
  log.length = 0;
  h.tick(16);
  assert.deepEqual(log, ["a"]);
  assert.equal(h.pending(), 0);

  const log2 = [];
  const q = createPuppet(stage(h), {
    env: h.env, offscreen: null,
    script: [{ mark: "a" }, { mark: "b" }, { wait: 1 }, { mark: "c" }],
    onMark: (id) => { log2.push(id); if (id === "a") q.seek(0.5); },
  });
  h.tick(16);
  assert.deepEqual(log2, ["a"]);
  near(q.time, 0.5);
  h.tick(16); h.tick(16);
  assert.deepEqual(log2, ["a"]);   // seek の後は 0 の合図を出し直さない
  q.destroy();
});

test("puppet: refresh は同じ操作の同じ進み、setScript が測れなければ前の台本のまま", () => {
  const h = fakeEnv();
  const st = stage(h);
  const tgt = fakeEl(h.doc, { x: 100, y: 0, w: 20, h: 20 });
  h.doc.selectors.set("#t", tgt);
  const errs = [];
  const p = createPuppet(st, { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: "#t" }, { wait: 1 }], onError: (e) => errs.push(e) });
  const mv = p.plan.segments[1];
  p.seek(mv.t0 + (mv.t1 - mv.t0) * 0.5);
  tgt.rect.x = 700;
  p.refresh();
  const mv2 = p.plan.segments[1];
  near((p.time - mv2.t0) / (mv2.t1 - mv2.t0), 0.5, 1e-9);
  const before = p.plan;
  assert.equal(p.setScript([{ move: "#missing" }]), false);
  assert.equal(p.plan, before);
  assert.equal(errs.length, 1);
  tgt.hiddenDisplay = true;
  assert.equal(p.refresh(), false);
  assert.equal(errs.length, 2);
  p.destroy();
});

test("puppet: setScript はいまの位置から動き出す", () => {
  const h = fakeEnv();
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [50, 60] }] });
  p.setScript([{ move: [300, 60] }]);
  assert.deepEqual(p.plan.start, [50, 60]);
  assert.ok(p.duration > 0);
  p.destroy();
});

test("puppet: 長さ 0 の台本は rAF を回さない", () => {
  const h = fakeEnv();
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, script: [{ mark: "only" }] });
  assert.equal(h.pending(), 0);
  assert.equal(p.state.scene, "only");
  p.destroy();
});

test("puppet: 渡したカーソルの属性は destroy で戻す", () => {
  const h = fakeEnv();
  const st = stage(h);
  const c = fakeEl(h.doc);
  st.appendChild(c);
  c.setAttribute("style", "color: red");
  const p = createPuppet(st, { env: h.env, cursor: c, script: [{ move: [10, 10] }] });
  assert.equal(c.getAttribute("aria-hidden"), "true");
  p.destroy();
  assert.equal(c.getAttribute("style"), "color: red");
  assert.equal(c.getAttribute("aria-hidden"), null);
  assert.equal(c.getAttribute("data-pressed"), null);
  assert.equal(c.parentNode, st);
});

// ---- 最終レビューで足したもの ----------------------------------------------------

test("puppet: ループの継ぎ目の端に合図があっても、進んだ分だけ折り返す", () => {
  const h = fakeEnv();
  const p = createPuppet(stage(h), { env: h.env, clock: "manual", script: [{ move: [0, 0] }, { wait: 1 }, { mark: "e" }] });
  p.seek(0.8);
  p.advance(0.3);
  near(p.time, 0.1, 1e-9);
  p.seek(0.8);
  p.advance(0.2 + 1 * 5);   // 5 周 + 0.2 → 4 周で畳んだあとも位相は同じ
  near(p.time, 0, 1e-9);
  const q = createPuppet(stage(h), { env: h.env, clock: "manual", script: [{ move: [0, 0] }, { wait: 1 }] });
  q.seek(0.8); q.advance(0.3);
  near(q.time, 0.1, 1e-9);
  p.destroy(); q.destroy();
});

test("puppet: コールバックの中で止めると、同じ時刻の残りの合図は再開したときに配る", () => {
  const h = fakeEnv();
  const log = [];
  const p = createPuppet(stage(h), {
    env: h.env, clock: "manual",
    script: [{ move: [0, 0] }, { wait: 0.2 }, { mark: "a" }, { mark: "b" }, { wait: 0.2 }],
    onMark: (id) => { log.push(id); if (id === "a") p.pause(); },
  });
  p.advance(0.3);
  assert.deepEqual(log, ["a"]);
  near(p.time, 0.2, 1e-9);
  p.play();
  p.advance(0.01);
  assert.deepEqual(log, ["a", "b"]);
  p.destroy();
});

test("puppet: loop: false の onEnd は終点を描いたあと", () => {
  const h = fakeEnv();
  let atEnd = null;
  const p = createPuppet(stage(h), { env: h.env, clock: "manual", loop: false, script: [{ move: [0, 0] }, { move: [200, 0] }], onEnd: (api) => { atEnd = [api.state.x, api.state.y, api.element.style.transform]; } });
  p.advance(5);
  assert.deepEqual(atEnd.slice(0, 2), [200, 0]);
  assert.equal(atEnd[2], "translate3d(197.00px, -2.00px, 0)");
  p.destroy();
});

test("puppet: 最初の台本が組めずに例外なら、DOM に何も残さない", () => {
  const h = fakeEnv();
  const st = stage(h);
  h.doc.defaultView.getComputedStyle = () => ({ position: "static" });
  assert.throws(() => createPuppet(st, { env: h.env, script: [{ move: "#nope" }] }), /測れない/);
  assert.equal(st.children.length, 0);
  assert.equal(st.style.position, undefined);
  const errs = [];
  const p = createPuppet(st, { env: h.env, script: [{ move: "#nope" }], onError: (e) => errs.push(e) });
  assert.equal(errs.length, 1);
  assert.equal(st.style.position, "relative");
  p.destroy();
  assert.equal(st.children.length, 0);
});

test("puppet: 別の親にあるカーソルは stage へ移し、destroy で元の親へ戻す", () => {
  const h = fakeEnv();
  const st = stage(h);
  const home = fakeEl(h.doc);
  const c = fakeEl(h.doc), after = fakeEl(h.doc);
  home.appendChild(c); home.appendChild(after);
  const p = createPuppet(st, { env: h.env, cursor: c, script: [{ move: [10, 10] }] });
  assert.equal(c.parentNode, st);
  p.destroy();
  assert.equal(c.parentNode, home);
  assert.ok(home.children.length === 2 && home.children[0] === c && home.children[1] === after);
});

test("puppet: advance は manual のときだけ、非有限の dt は 0", () => {
  const h = fakeEnv();
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { wait: 2 }] });
  p.advance(1);
  assert.equal(p.time, 0);
  const q = createPuppet(stage(h), { env: h.env, clock: "manual", script: [{ move: [0, 0] }, { wait: 2 }] });
  q.advance(Infinity); q.advance(NaN);
  assert.equal(q.time, 0);
  p.destroy(); q.destroy();
});

test("puppet: seek で loop: false の終わりへ着いたら rAF を残さない", () => {
  const h = fakeEnv();
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, loop: false, script: [{ move: [0, 0] }, { wait: 2 }] });
  assert.equal(h.pending(), 1);
  p.seek(2);
  assert.equal(h.pending(), 0);
  p.destroy();
});

test("compile: from を省いたとき、最初の行き先の関数は 1 回だけ（from: null で）呼ぶ", () => {
  const calls = [];
  const p = compile([{ move: (c) => { calls.push(c.from); return [50, 60]; } }, { move: [100, 60] }]);
  assert.deepEqual(calls, [null]);
  assert.deepEqual(p.start, [50, 60]);
  assert.equal(p.segments[0].t1, 0);
});

test("compile: 非有限・負の長さと係数は既定に、時刻の列は有限で単調", () => {
  const p = compile([{ move: [0, 0] }, { wait: Infinity }, { click: true, down: -1, up: NaN }, { drag: [100, 0], scale: -3 }, { type: "abc", cps: Infinity }],
    { keys: { space: Infinity, jitter: -1, lead: NaN } });
  assert.ok(Number.isFinite(p.duration));
  let prev = 0;
  for (const s of p.segments) { assert.ok(s.t0 >= prev && s.t1 >= s.t0 && Number.isFinite(s.t1)); prev = s.t0; }
  const ty = p.segments.find((s) => s.kind === "type");
  for (let i = 1; i < ty.times.length; i++) assert.ok(ty.times[i] > ty.times[i - 1]);
});

test("type: into は何でも名前にできる（__proto__ も）", () => {
  const p = compile([{ move: [0, 0] }, { type: "x", into: "__proto__" }, { type: "y", into: "toString" }]);
  const s = sample(p, p.duration);
  assert.equal(s.typed["__proto__"], "x");
  assert.equal(s.typed.toString, "y");
});

test("remap: 測り直しで移動が 0 秒になっても、その操作の頭へ写す", () => {
  const r = { a: { x: 300, y: 0, w: 20, h: 20 } };
  const steps = [{ move: [0, 0] }, { move: "a" }, { mark: "m" }, { wait: 1 }];
  const p1 = compile(steps, { resolve: (k) => r[k] });
  const mv = p1.segments[1];
  const t = (mv.t0 + mv.t1) / 2;
  r.a = { x: -10, y: -10, w: 20, h: 20 };   // 中心が (0, 0) = 始めの位置
  const p2 = compile(steps, { resolve: (k) => r[k] });
  assert.equal(p2.segments[1].t1 - p2.segments[1].t0, 0);
  near(remap(p1, p2, t), p2.segments[1].t0, 1e-12);
});

// ---- 拡張: span・track・subscribe（2026-12-11） -----------------------------------

test("span: as の区間（最初の phase〜最後の phase）、無ければ場面（次の mark まで）、無い名前は null", () => {
  const plan = compile([
    { mark: "a" }, { wait: 1, as: "pause" }, { click: [100, 0], time: 0.5, as: "press" }, { mark: "b" }, { mark: "c" }, { wait: 2 },
  ], { from: [0, 0] });
  assert.deepEqual(span(plan, "pause"), [0, 1]);
  const s = span(plan, "press");
  near(s[0], 1); near(s[1], 1 + 0.5 + PRESS.down + PRESS.up);
  assert.deepEqual(span(plan, "a"), [0, s[1]]);
  assert.deepEqual(span(plan, "b"), [s[1], s[1]]);   // 同じ時刻に並ぶ次の mark まで = 長さ 0
  assert.deepEqual(span(plan, "c"), [s[1], plan.duration]);
  assert.equal(span(plan, "nope"), null);
  assert.equal(markTime(compile([{ mark: "x" }, { wait: 1, as: "x" }]), "x"), 0);   // markTime は mark だけ
  assert.throws(() => compile([{ wait: 1, as: 3 }]), /as は文字列/);
  const dup = compile([{ wait: 1, as: "w" }, { wait: 2, as: "w" }]);
  assert.deepEqual(span(dup, "w"), [0, 1]);
});

test("progress: 区間の中の進み、長さ 0 は始めから 1、null は 0", () => {
  assert.equal(progress(1.5, [1, 2]), 0.5);
  assert.equal(progress(0, [1, 2]), 0);
  assert.equal(progress(3, [1, 2]), 1);
  assert.equal(progress(1, [1, 1]), 1);
  assert.equal(progress(0.9, [1, 1]), 0);
  assert.equal(progress(5, null), 0);
});

/** 測り直しを試す compile: resolve は rects の今の値を返す。 */
function trackPlan(rects, steps, extra = {}) {
  const resolve = (t) => rects[t] ?? null;
  const plan = compile(steps, { resolve, ...extra });
  const locate = (a) => { const r = rects[a.target]; return r ? [r.x + r.w * (a.at?.[0] ?? 0.5), r.y + r.h * (a.at?.[1] ?? 0.5)] : null; };
  return { plan, locate };
}

test("track: locate なしは組み立て時の点、locate で端点が差し替わり秒は変わらない", () => {
  const rects = { a: { x: 100, y: 100, w: 20, h: 20 } };
  const { plan, locate } = trackPlan(rects, [{ move: [0, 0] }, { move: "a", track: true }, { wait: 1 }]);
  const dur = plan.duration;
  const end = sample(plan, dur, { locate });
  assert.deepEqual([end.x, end.y], [110, 110]);
  rects.a.y = 300;
  assert.deepEqual([sample(plan, dur).x, sample(plan, dur).y], [110, 110]);
  const live = sample(plan, dur, { locate });
  assert.deepEqual([live.x, live.y], [110, 310]);
  assert.equal(plan.duration, dur);
  const mv = plan.segments[1];
  const mid = sample(plan, (mv.t0 + mv.t1) / 2, { locate });
  assert.ok(mid.y > 100 && mid.y < 310, `途中は新しい端点の間（${mid.y}）`);
});

test("track: 出発点だけが track でも、次の段の始めが付いていく（片端ずつ）", () => {
  const rects = { a: { x: 100, y: 0, w: 0, h: 0 } };
  const { plan, locate } = trackPlan(rects, [{ move: "a", track: true }, { move: [300, 0], time: 1 }], { from: [0, 0] });
  rects.a.x = 200;
  const seg = plan.segments[1];
  const s0 = sample(plan, seg.t0 + 1e-9, { locate });
  near(s0.x, 200, 0.5);
  const s1 = sample(plan, seg.t1, { locate });
  assert.equal(s1.x, 300);
});

test("track: 止まっている段（押す・打つ）も測り直した点に居る、track でない段は追わない", () => {
  const rects = { a: { x: 50, y: 50, w: 0, h: 0 }, b: { x: 80, y: 80, w: 0, h: 0 } };
  const { plan, locate } = trackPlan(rects, [{ click: "a", track: true }, { type: "hi" }, { move: "b" }], { from: [0, 0] });
  rects.a.y = 150; rects.b.y = 180;
  const press = plan.segments.find((s) => s.kind === "press");
  assert.equal(sample(plan, press.t0, { locate }).y, 150);
  const typ = plan.segments.find((s) => s.kind === "type");
  assert.equal(sample(plan, typ.t1, { locate }).y, 150);
  assert.equal(sample(plan, plan.duration, { locate }).y, 80);
});

test("track: 全体の track・ステップの track: false が勝つ・座標と関数は追わない", () => {
  const rects = { a: { x: 10, y: 0, w: 0, h: 0 }, b: { x: 20, y: 0, w: 0, h: 0 } };
  const { plan } = trackPlan(rects, [{ move: "a" }, { move: "b", track: false }, { move: [5, 5] }, { move: () => [7, 7] }], { track: true });
  assert.equal(plan.anchors.length, 1);
  assert.equal(plan.anchors[0].target, "a");
  assert.throws(() => compile([{ move: "a", track: 1 }], { resolve: () => [0, 0] }), /track は true か false/);
});

test("track: 組み立て時に測れない行き先は guess（ステップ）→ opts.guess → 例外にしない。track でなければ例外", () => {
  const rects = {};
  const g1 = trackPlan(rects, [{ move: "late", track: true, guess: [40, 30] }], { from: [0, 0] }).plan;
  assert.deepEqual(g1.segments[0].to, [40, 30]);
  const g2 = trackPlan(rects, [{ move: "late", track: true }], { from: [0, 0], guess: () => [320, 200] }).plan;
  assert.deepEqual(g2.segments[0].to, [320, 200]);
  assert.throws(() => trackPlan(rects, [{ move: "late" }], { from: [0, 0] }), /測れない/);
});

test("track: 測り直しで両端が動かなければ組み立て時の経路、片端が動けば作り直す（同じ曲げ）", () => {
  const rects = { a: { x: 400, y: 0, w: 0, h: 0 } };
  const { plan, locate } = trackPlan(rects, [{ move: "a", track: true }], { from: [0, 0] });
  const seg = plan.segments[0];
  const tm = (seg.t0 + seg.t1) / 2;
  const fixed = sample(plan, tm);
  const same = sample(plan, tm, { locate });
  assert.deepEqual([same.x, same.y], [fixed.x, fixed.y]);
  rects.a.x = 420;
  const moved = sample(plan, tm, { locate });
  assert.ok(moved.x > fixed.x, "到着点が右へ動けば途中も右へ");
  near(Math.abs(moved.y), Math.abs(fixed.y), 3, "曲げの量はほぼ同じ");
});

test("puppet track: 描くたびに測り直し、測れないときは最後に測れた点、seek で捨てる", () => {
  const h = fakeEnv();
  const st = stage(h);
  const el = fakeEl(h.doc, { x: 100, y: 100, w: 0, h: 0 });
  h.doc.selectors.set("#a", el);
  const p = createPuppet(st, { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: "#a", track: true }, { wait: 1 }] });
  p.seek(p.duration);
  assert.deepEqual([p.state.x, p.state.y], [100, 100]);
  el.rect.y = 250;
  p.redraw();
  assert.equal(p.state.y, 250);
  el.hiddenDisplay = true;
  p.redraw();
  assert.equal(p.state.y, 250, "測れなければ最後に測れた点");
  p.seek(p.duration);
  assert.equal(p.state.y, 100, "seek で捨てる → 組み立て時の点");
  p.destroy();
});

test("puppet track: 合図のコールバックの state も測り直した点", () => {
  const h = fakeEnv();
  const el = fakeEl(h.doc, { x: 100, y: 100, w: 0, h: 0 });
  h.doc.selectors.set("#a", el);
  let at = null;
  const p = createPuppet(stage(h), {
    env: h.env, offscreen: null, script: [{ move: [0, 0] }, { click: "#a", track: true }, { wait: 1 }],
    onPress: (s) => { at = [s.x, s.y]; },
  });
  el.rect.x = 140;
  h.run(2);
  assert.deepEqual(at, [140, 100]);
  p.destroy();
});

test("puppet subscribe: 描いたあと（onFrame の後）・play / pause で知らせ、外せる・destroy で全部外れる", () => {
  const h = fakeEnv();
  const log = [];
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: [300, 0] }], onFrame: () => log.push("frame") });
  const off = p.subscribe(() => log.push("sub"));
  p.seek(0.1);
  assert.deepEqual(log.slice(-2), ["frame", "sub"]);
  log.length = 0;
  p.play();
  assert.deepEqual(log, ["sub"], "時計が回る前でも play で知らせる");
  p.play();
  assert.deepEqual(log, ["sub"], "同じ状態への play は知らせない");
  p.pause(); p.pause();
  assert.equal(log.filter((x) => x === "sub").length, 2);
  off();
  log.length = 0;
  p.seek(0.2);
  assert.deepEqual(log, ["frame"]);
  p.subscribe(() => log.push("sub2"));
  p.destroy();
  p.seek(0.3);
  assert.deepEqual(log, ["frame"]);
});

test("puppet subscribe: 知らせの中の命令は周を打ち切って頭から（同じ状態を二重に渡さない・再帰しない）", () => {
  const h = fakeEnv();
  const got = [];
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { wait: 2 }] });
  let once = true;
  p.subscribe((api) => { if (once) { once = false; api.seek(0.5); } });
  p.subscribe((api) => got.push(api.time));
  p.subscribe((api) => api.pause());   // 無条件の pause でも再帰しない
  p.seek(1);
  assert.deepEqual(got, [0.5]);
  p.destroy();
});

test("puppet: 終わりの順は 描く → onEnd → 知らせ 1 回。描く中の play（Replay）で古い onEnd は呼ばない", () => {
  const h = fakeEnv();
  const log = [];
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, loop: false, script: [{ move: [0, 0] }, { wait: 0.2 }], onEnd: () => log.push("end"), onFrame: (s, api) => { if (api.ended) log.push("frame-end"); } });
  p.subscribe((api) => { if (api.ended) log.push("sub-end"); });
  h.run(0.4);
  assert.deepEqual(log, ["frame-end", "end", "sub-end"]);
  assert.equal(p.ended, true);
  assert.equal(h.pending(), 0);

  log.length = 0;
  let replayed = false;
  const q = createPuppet(stage(h), { env: h.env, offscreen: null, loop: false, script: [{ move: [0, 0] }, { wait: 0.2 }], onEnd: () => log.push("end"),
    onFrame: (s, api) => { if (api.ended && !replayed) { replayed = true; api.play(); } } });
  h.run(0.4);
  assert.equal(log.includes("end"), false);
  assert.equal(q.ended, false);
  assert.ok(h.pending() > 0, "頭から回っている");
  q.destroy(); p.destroy();
});

test("puppet: 終わったあと画面外でも play で 0 の絵と知らせ、redraw は onFrame の中では何もしない", () => {
  const h = fakeEnv();
  let n = 0;
  const p = createPuppet(stage(h), { env: h.env, loop: false, autoplay: false, script: [{ move: [0, 0] }, { move: [200, 0], time: 0.5 }],
    onFrame: (s, api) => { n++; api.redraw(); } });
  p.seek(p.duration);
  assert.equal(p.ended, true);
  assert.equal(p.state.x, 200);
  let told = 0;
  p.subscribe(() => told++);
  p.play();   // IO は外（inView false）
  assert.equal(p.time, 0);
  assert.equal(p.state.x, 0);
  assert.equal(told, 1);
  assert.ok(n < 10, "redraw の再入で回り続けない");
  p.destroy();
});

test("puppet: markTime と span はいまの台本から（refresh で伸び縮み）", () => {
  const h = fakeEnv();
  const el = fakeEl(h.doc, { x: 100, y: 0, w: 10, h: 10 });
  h.doc.selectors.set("#a", el);
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: "#a" }, { mark: "there" }, { wait: 1, as: "rest" }] });
  const t1 = p.markTime("there");
  el.rect.x = 600;
  p.refresh();
  assert.ok(p.markTime("there") > t1);
  assert.deepEqual(p.span("rest"), [p.markTime("there"), p.markTime("there") + 1]);
  assert.equal(p.span("nope"), null);
  p.destroy();
});

test("puppet track: beforeFrame で時刻の層を合わせてから測る（seek しても古い位置にならない）", () => {
  const h = fakeEnv();
  const el = fakeEl(h.doc, { x: 100, y: 0, w: 0, h: 0 });
  h.doc.selectors.set("#a", el);
  const seenT = [];
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false,
    script: [{ move: [0, 0] }, { move: "#a", track: true, time: 1 }, { wait: 1 }],
    beforeFrame: (t) => { seenT.push(t); el.rect.y = t * 100; } });
  p.seek(2);
  assert.equal(p.state.y, 200);
  assert.equal(seenT.at(-1), 2);
  const q = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }], beforeFrame: () => { throw new Error("呼ばない"); } });
  q.destroy(); p.destroy();
});

test("puppet: onFrame の中の seek は、その描画のあとに新しい時刻で描き直す（入れ子にしない）", () => {
  const h = fakeEnv();
  let once = true, depth = 0, maxDepth = 0;
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: [200, 0], time: 1 }],
    onFrame: (s, api) => { depth++; maxDepth = Math.max(maxDepth, depth); if (once && s.t > 0) { once = false; api.seek(1); } depth--; } });
  p.seek(0.5);
  assert.equal(p.state.t, 1);
  assert.equal(p.state.x, 200);
  assert.equal(maxDepth, 1);
  p.destroy();
});

test("puppet: onFrame の中の seek の知らせは描き終わってから 1 回（新しい time と古い state を渡さない）", () => {
  const h = fakeEnv();
  let once = true;
  const log = [];
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: [200, 0], time: 1 }],
    onFrame: (s, api) => { if (once && s.t === 0.5) { once = false; api.seek(1); } } });
  p.subscribe((api) => log.push([api.time, api.state.t]));
  p.seek(0.5);
  assert.deepEqual(log, [[1, 1]]);
  p.destroy();
});

test("puppet: beforeFrame の中の seek は古い時刻で onFrame を呼ばない", () => {
  const h = fakeEnv();
  const el = fakeEl(h.doc, { x: 100, y: 0, w: 0, h: 0 });
  h.doc.selectors.set("#a", el);
  let once = true;
  const frames = [], log = [];
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: "#a", track: true, time: 1 }],
    beforeFrame: (t, api) => { if (once && t === 0.5) { once = false; api.seek(1); } },
    onFrame: (s) => frames.push(s.t) });
  p.subscribe((api) => log.push([api.time, api.state.t]));
  frames.length = 0;
  p.seek(0.5);
  assert.deepEqual(frames, [1]);
  assert.deepEqual(log, [[1, 1]]);
  p.destroy();
});

test("puppet: onFrame が描くたびに seek しても、最後はコールバックなしで time と state を揃えて終わる", () => {
  const h = fakeEnv();
  let n = 0;
  const log = [];
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: [200, 0], time: 1 }] });
  const q = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: [200, 0], time: 1 }],
    onFrame: (s, api) => { n++; api.seek((n % 10) / 10); } });
  q.subscribe((api) => log.push([api.time, api.state.t]));
  n = 0;
  q.seek(0.95);
  assert.equal(q.state.t, q.time);
  assert.ok(n <= 5, `onFrame は 4 回まで（${n}）`);
  assert.equal(log.length, 1);
  assert.equal(log[0][0], log[0][1]);
  p.destroy(); q.destroy();
});

test("puppet: 終わりの描画の中の Replay は、0 の state・絵と知らせを揃える", () => {
  const h = fakeEnv();
  let replayed = false;
  const log = [];
  const q = createPuppet(stage(h), { env: h.env, offscreen: null, loop: false, script: [{ move: [0, 0] }, { move: [100, 0], time: 0.2 }],
    onFrame: (s, api) => { if (api.ended && !replayed) { replayed = true; api.play(); } } });
  q.subscribe((api) => log.push([api.time, api.state.t, api.ended]));
  h.run(0.3);
  const first = log.find((x) => x[0] === 0);
  assert.deepEqual(first, [0, 0, false]);
  assert.ok(!log.some((x) => x[2] === true), "終わりの知らせは出ない");
  q.destroy();
});

test("track: 関数の行き先は要素を返しても追わない・外れた要素と非有限の測りは最後に測れた点", () => {
  const rects = { a: { x: 10, y: 0, w: 0, h: 0 } };
  const plan = compile([{ move: () => "a", track: true }], { resolve: (t) => rects[t] ?? null, from: [0, 0] });
  assert.equal(plan.anchors.length, 0);
  const h = fakeEnv();
  const el = fakeEl(h.doc, { x: 100, y: 0, w: 0, h: 0 });
  let bad = false;
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { move: el, track: true }],
    measure: (e) => (bad ? { x: NaN, y: 0, w: 0, h: 0 } : { x: e.rect.x, y: e.rect.y, w: 0, h: 0 }) });
  p.seek(p.duration);
  el.rect.x = 150; p.redraw();
  assert.equal(p.state.x, 150);
  el.isConnected = false; el.rect.x = 999; p.redraw();
  assert.equal(p.state.x, 150, "外れた要素は測らない");
  el.isConnected = true; bad = true; p.redraw();
  assert.equal(p.state.x, 150, "非有限は欠測");
  p.destroy();
});

test("track: 同じ測った値なら、前に描いた値に依らず同じ位置", () => {
  const rects = { a: { x: 400, y: 0, w: 0, h: 0 } };
  const mk = () => trackPlan(rects, [{ move: "a", track: true }], { from: [0, 0] });
  const A = mk(), B = mk();
  const tm = (A.plan.segments[0].t0 + A.plan.segments[0].t1) / 2;
  rects.a.x = 410.0; sample(A.plan, tm, { locate: A.locate });
  rects.a.x = 410.4;
  const a = sample(A.plan, tm, { locate: A.locate });
  const b = sample(B.plan, tm, { locate: B.locate });
  assert.deepEqual([a.x, a.y], [b.x, b.y]);
});

test("puppet subscribe: 先頭が毎回命令しても、4 周の後は最後の状態で全員に届く", () => {
  const h = fakeEnv();
  const got = [];
  let n = 0;
  const p = createPuppet(stage(h), { env: h.env, offscreen: null, autoplay: false, script: [{ move: [0, 0] }, { wait: 2 }] });
  p.subscribe((api) => { n++; api.seek(n / 10); });
  p.subscribe((api) => got.push(api.time));
  p.seek(1);
  assert.equal(got.length, 1);
  assert.equal(got[0], p.time);
  p.destroy();
});
