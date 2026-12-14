// 入口と FEATURES の 2 つの実演の排他 (demo/exclusive.js)、章の判定 (demo/player.js)、版の機能 (demo/edition.js)。
// DOM は使わない。IntersectionObserver は偽物を差し込み、見えている割合を手で送る
import { test } from "node:test";
import assert from "node:assert/strict";
import { createExclusive } from "../../assets/lp/demo/exclusive.js";
import { chapterIndexAt } from "../../assets/lp/demo/player.js";
import { editionFeatures, MAS_HAS_1_3 } from "../../assets/lp/demo/edition.js";

// 偽の IntersectionObserver: 要素ごとに callback を覚え、see(el, ratio) で割合を送る
function fakeIO() {
  const watching = new Map();   // el → callback
  let options = null;
  class IO {
    constructor(cb, opts) { this.cb = cb; options = opts; }
    observe(el) { watching.set(el, this.cb); }
    unobserve(el) { watching.delete(el); }
    disconnect() { for (const [el, cb] of watching) if (cb === this.cb) watching.delete(el); }
  }
  const see = (el, ratio) => watching.get(el)?.([{ target: el, intersectionRatio: ratio, isIntersecting: ratio > 0 }]);
  return { IO, see, watching, get options() { return options; } };
}

// 偽の demo: pause / play の呼ばれた回数を数え、playing を持つ
function fakeDemo(name, playing = true) {
  const el = { name };
  const calls = { pause: 0, play: 0 };
  const demo = {
    el,
    calls,
    playing,
    pause() { calls.pause++; demo.playing = false; },
    play() { calls.play++; demo.playing = true; },
  };
  return demo;
}

function setup() {
  const io = fakeIO();
  const ex = createExclusive({ IntersectionObserver: io.IO });
  const a = fakeDemo("hero");
  const b = fakeDemo("features");
  const leaveA = ex.join("hero", a);
  const leaveB = ex.join("features", b);
  return { io, ex, a, b, leaveA, leaveB };
}

test("割合 0.6 / 0.3 → 0.3 の方だけ pause が 1 回呼ばれる", () => {
  const { io, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  assert.equal(a.calls.pause, 0);
  assert.equal(b.calls.pause, 1);
  assert.equal(a.playing, true);
  assert.equal(b.playing, false);
});

test("割合が 0.2 / 0.7 に入れ替わる → 止めていた方が play、もう一方が pause", () => {
  const { io, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  io.see(a.el, 0.2);
  io.see(b.el, 0.7);
  assert.equal(b.calls.play, 1);
  assert.equal(a.calls.pause, 1);
  assert.equal(b.playing, true);
  assert.equal(a.playing, false);
  // 進んでいるのは常に 1 つ以下 (途中で 2 つ同時にならない)
});

test("入れ替わる途中でも 2 つが同時に進む瞬間が無い (止めてから動かす)", () => {
  const io = fakeIO();
  const ex = createExclusive({ IntersectionObserver: io.IO });
  const log = [];
  const mk = (name) => {
    const d = { el: { name }, playing: true,
      pause() { d.playing = false; log.push([name, "pause", both()]); },
      play() { d.playing = true; log.push([name, "play", both()]); } };
    return d;
  };
  const a = mk("hero"), b = mk("features");
  const both = () => a.playing && b.playing;
  ex.join("hero", a); ex.join("features", b);
  io.see(a.el, 0.6); io.see(b.el, 0.3);
  io.see(b.el, 0.9);
  assert.ok(log.length >= 3, JSON.stringify(log));
  for (const [, , simultaneous] of log) assert.equal(simultaneous, false, JSON.stringify(log));
});

test("利用者が止めた方 (排他の印なし) は、順番が来ても play されない", () => {
  const { io, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);       // b は排他で止まる
  b.playing = false;        // (既に止まっている)
  a.playing = false;        // a は利用者が止めた (pause を経ずに playing が false)
  io.see(a.el, 0.1);       // b に順番
  assert.equal(b.calls.play, 1);
  io.see(a.el, 0.95);      // a に順番が戻る
  assert.equal(a.calls.play, 0, "利用者が止めたものを動かした");
  assert.equal(b.calls.pause, 2, "順番を失った b は排他で止まる");
});

test("leave() した方には以後何も呼ばれない", () => {
  const { io, a, b, leaveB } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  const before = { ...b.calls };
  leaveB();
  io.see(b.el, 0.9);
  io.see(a.el, 0.0);
  assert.deepEqual(b.calls, before);
  assert.equal(io.watching.has(b.el), false, "leave したのに見張り続けている");
  // 1 つだけになれば、割合が 0 でもその 1 つが進んでよい
  assert.equal(a.calls.pause, 0);
});

test("1 つしか居なければ、割合に関わらず止めない (入口だけのページの振る舞いは変わらない)", () => {
  const io = fakeIO();
  const ex = createExclusive({ IntersectionObserver: io.IO });
  const a = fakeDemo("hero");
  ex.join("hero", a);
  io.see(a.el, 0);
  io.see(a.el, 0.3);
  io.see(a.el, 0);
  assert.deepEqual(a.calls, { pause: 0, play: 0 });
  assert.equal(ex.turn("hero"), true);
});

test("turn(name): 割合が一番大きいものだけ true。check() で動き出したものを止め直す", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  assert.equal(ex.turn("hero"), true);
  assert.equal(ex.turn("features"), false);
  b.playing = true;         // 利用者が b を再生した (または b が自分で動き出した)
  ex.check();
  assert.equal(b.playing, false);
  assert.equal(b.calls.pause, 2);
  io.see(b.el, 0.8);        // 順番が来たら、止め直した b は排他の印つきなので動く
  assert.equal(b.calls.play, 1);
});

test("閾値は 0 から 1 まで 0.15 刻み (+1)", () => {
  const { io } = setup();
  assert.deepEqual(io.options.threshold, [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1]);
});

test("chapterIndexAt: 時刻と章の開始時刻から今の章を出す", () => {
  const marks = (name) => ({ a: 0, b: 4 })[name];
  assert.equal(chapterIndexAt(5, [{ at: "a" }, { at: "b" }], marks), 1);
  assert.equal(chapterIndexAt(3, [{ at: "a" }, { at: "b" }], marks), 0);
  assert.equal(chapterIndexAt(4, [{ at: "a" }, { at: "b" }], marks), 1);
  // 引けない章 (null / NaN) は飛ばす
  const holes = (name) => ({ a: 0, b: null, c: 6, d: NaN })[name];
  const ch = [{ at: "a" }, { at: "b" }, { at: "c" }, { at: "d" }];
  assert.equal(chapterIndexAt(5, ch, holes), 0);
  assert.equal(chapterIndexAt(7, ch, holes), 2);
  assert.equal(chapterIndexAt(99, ch, holes), 2);
});

test("editionFeatures: full は全部、mas は 1.3 の 3 つだけ has13 に従う", () => {
  assert.equal(MAS_HAS_1_3, false);
  assert.equal(editionFeatures("mas", { has13: false }).badges, false);
  assert.equal(editionFeatures("mas", { has13: true }).fileDrag, true);
  assert.equal(editionFeatures("full").autoPaste, true);
  assert.deepEqual(editionFeatures("full"), { badges: true, numberKeys: true, fileDrag: true, autoPaste: true, stack: true, archive: true });
  assert.deepEqual(editionFeatures("mas", { has13: true }), { badges: true, numberKeys: true, fileDrag: true, autoPaste: false, stack: false, archive: false });
  assert.deepEqual(editionFeatures("mas"), { badges: false, numberKeys: false, fileDrag: false, autoPaste: false, stack: false, archive: false });
});
