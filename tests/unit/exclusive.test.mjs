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
  // 既定は同じ大きさの要素 (幅 100 × 高さ 100) の ratio 分が見えている。広さを別に渡せる
  const see = (el, ratio, w = ratio * 100, h = 100) => watching.get(el)?.([{
    target: el, intersectionRatio: ratio, isIntersecting: ratio > 0,
    intersectionRect: { width: w, height: ratio > 0 ? h : 0 },
  }]);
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

test("割合 0.6 / 0.3 (同じ大きさ) → 0.3 の方だけ pause が 1 回呼ばれる", () => {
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

// ---- R3: 番は「画面で見えている広さ」で決める。要素の 15% 未満しか見えていなければ番を取れない ----

test("割合でなく見えている広さで比べる: A 0.9 (100×100) と B 0.3 (900×300) → B が番", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.9, 100, 100);
  io.see(b.el, 0.3, 900, 300);
  assert.equal(ex.turn("features"), true);
  assert.equal(a.calls.pause, 1);
  assert.equal(a.playing, false);
  assert.equal(b.playing, true);   // A の知らせだけの間は止まり (B はまだ 0)、B の知らせで印つきで動く
  assert.equal(b.calls.play, 1);
});

test("広さが並んだら今の番のまま", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.5, 200, 100);
  io.see(b.el, 0.5, 200, 100);
  assert.equal(ex.turn("hero"), true);
  assert.equal(b.calls.pause, 1);
  // B が番になったあとで並んでも B のまま
  io.see(b.el, 0.6, 300, 100);
  assert.equal(ex.turn("features"), true);
  io.see(a.el, 0.7, 300, 100);
  assert.equal(ex.turn("features"), true);
  assert.equal(b.calls.play, 1);
  assert.equal(a.calls.pause, 1);
});

test("要素の 15% 未満しか見えていなければ、広くても番を取れない", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.2, 100, 100);
  io.see(b.el, 0.1, 2000, 2000);
  assert.equal(ex.turn("hero"), true);
  assert.equal(b.calls.pause, 1);
  io.see(b.el, 0.15, 2000, 2000);   // 15% ちょうどから番を取れる
  assert.equal(ex.turn("features"), true);
});

test("どちらも 15% 未満なら今の番のまま (入口だけのページで割合 0 でも止めない)", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.5);
  io.see(b.el, 0.3);
  io.see(b.el, 0.1);
  io.see(a.el, 0.05);          // どちらも 15% 未満 → 先頭なし → a のまま
  assert.equal(ex.turn("hero"), true);
  assert.equal(a.calls.pause, 0);
});

// ---- R4: 利用者が操作した demo はすぐ番になり、見えている広さの先頭が次に替わるまで番のまま ----

test("番でない方の claim → 番だった方は排他の印つきで止まり、claim した方が動く", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);          // b は排他で止まっている (印つき)
  ex.claim("features");
  assert.equal(ex.turn("features"), true);
  assert.equal(a.calls.pause, 1);
  assert.equal(a.playing, false);
  assert.equal(b.calls.play, 1);
  assert.equal(b.playing, true);
});

test("claim のあと、同じ見え方の知らせが来ても番を取り返さない (先頭が替わらない限り)", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  ex.claim("features");
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  io.see(a.el, 0.75);          // 数字は変わっても、先頭は a のまま
  ex.check();
  assert.equal(ex.turn("features"), true);
  assert.deepEqual(a.calls, { pause: 1, play: 0 });
  assert.deepEqual(b.calls, { pause: 1, play: 1 });
});

test("claim のあと、見えている広さの先頭が替われば番が移る", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  ex.claim("features");
  io.see(b.el, 0.9);           // 先頭が b に替わる (番は b のまま)
  assert.equal(ex.turn("features"), true);
  io.see(b.el, 0.2);           // 先頭が a に替わる → a に番が戻る (印つきなので動く)
  assert.equal(ex.turn("hero"), true);
  assert.equal(a.calls.play, 1);
  assert.equal(a.playing, true);
  assert.equal(b.playing, false);
});

test("3 つ: claim した番は、別の demo が先頭になったら移る", () => {
  const io = fakeIO();
  const ex = createExclusive({ IntersectionObserver: io.IO });
  const a = fakeDemo("a"), b = fakeDemo("b"), c = fakeDemo("c");
  ex.join("a", a); ex.join("b", b); ex.join("c", c);
  io.see(a.el, 0.6); io.see(b.el, 0.3); io.see(c.el, 0.2);
  ex.claim("b");
  assert.equal(ex.turn("b"), true);
  io.see(c.el, 0.9);
  assert.equal(ex.turn("c"), true);
  assert.equal(c.playing, true);
  assert.equal(b.playing, false);
  assert.equal(a.playing, false);
});

test("claim した側が利用者に止められていた (印なし) なら、番は移るが勝手には動かさない", () => {
  const io = fakeIO();
  const ex = createExclusive({ IntersectionObserver: io.IO });
  const a = fakeDemo("hero");
  const b = fakeDemo("features", false);   // 利用者が止めていた (つまみを掴んだ等。排他の印は無い)
  ex.join("hero", a); ex.join("features", b);
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  ex.claim("features");
  assert.equal(ex.turn("features"), true);
  assert.equal(a.calls.pause, 1, "番を失った方は止まる");
  assert.equal(b.calls.play, 0, "利用者が止めたものを動かした");
});

// ---- I1: claim した demo が 15% 未満しか見えなくなったら claim は終わり、見えている広さの規則に戻る ----

test("claim した B が 15% 未満になったら、A に番が戻る (印つきで止まっていた A は動く)", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  ex.claim("features");
  assert.equal(b.playing, true);
  assert.equal(a.playing, false);
  io.see(b.el, 0.1);           // B が画面から外れていく (先頭はずっと A のまま)
  assert.equal(ex.turn("hero"), true);
  assert.equal(a.calls.play, 1);
  assert.equal(a.playing, true);
  assert.equal(b.playing, false);
});

test("claim した B が 15% 未満になっても、利用者が止めていた A は動かさない (番だけ戻る)", () => {
  const io = fakeIO();
  const ex = createExclusive({ IntersectionObserver: io.IO });
  const a = fakeDemo("hero");
  const b = fakeDemo("features");
  ex.join("hero", a); ex.join("features", b);
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);           // b は排他で止まる (印つき)
  a.playing = false;           // a は利用者が止めた (印なし)
  ex.claim("features");
  assert.equal(b.playing, true);
  io.see(b.el, 0.1);
  assert.equal(ex.turn("hero"), true);
  assert.equal(a.calls.play, 0, "利用者が止めたものを動かした");
  assert.equal(b.playing, false, "番を失った B は止まる");
});

test("claim した B は 15% 以上見えている間は、同じ先頭の知らせでは番を失わない", () => {
  const { io, ex, a, b } = setup();
  io.see(a.el, 0.6);
  io.see(b.el, 0.3);
  ex.claim("features");
  io.see(b.el, 0.15);
  io.see(a.el, 0.7);
  assert.equal(ex.turn("features"), true);
});
