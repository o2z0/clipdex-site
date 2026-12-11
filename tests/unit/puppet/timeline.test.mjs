import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveChapters, bandProgress, currentBand, buttonState, scrubStep, createTimeline, NOTCHES } from "../../../assets/lp/puppet/timeline.js";

// ---- 純関数 ----------------------------------------------------------------

test("resolveChapters: 秒と名前、最初の帯は 0 から、最後は duration まで", () => {
  const marks = { a: 1, b: 4 };
  const bands = resolveChapters([{ label: "A", at: "a" }, { label: "B", at: "b" }, { label: "C", at: 7 }], { duration: 10, markTime: (n) => marks[n] ?? NaN });
  assert.deepEqual(bands.map((b) => [b.label, b.start, b.end, b.index]), [["A", 0, 4, 0], ["B", 4, 7, 1], ["C", 7, 10, 2]]);
});

test("resolveChapters: 引けない名前・負・duration 以上・重なり・逆順は落とす。全部落ちたら帯 1 本、duration 0 は帯なし", () => {
  const bands = resolveChapters([
    { label: "x", at: "missing" }, { label: "neg", at: -1 }, { label: "A", at: 2 }, { label: "dup", at: 2 }, { label: "back", at: 1 }, { label: "end", at: 10 }, { label: "B", at: 5 },
  ], { duration: 10, markTime: () => NaN });
  assert.deepEqual(bands.map((b) => b.label), ["A", "B"]);
  assert.deepEqual(resolveChapters([{ label: "x", at: 20 }], { duration: 10 }), [{ label: null, start: 0, end: 10, index: -1 }]);
  assert.deepEqual(resolveChapters([{ label: "a", at: 0 }], { duration: 0 }), []);
  assert.deepEqual(resolveChapters([{ label: "a", at: "n" }], { duration: 3 }).map((b) => b.label), [null], "markTime が無ければ名前は引けない");
});

test("bandProgress・currentBand・buttonState", () => {
  const bands = [{ start: 0, end: 4 }, { start: 4, end: 10 }];
  assert.equal(bandProgress(bands[0], 2), 0.5);
  assert.equal(bandProgress(bands[1], 2), 0);
  assert.equal(bandProgress(bands[0], 9), 1);
  assert.equal(currentBand(bands, 0), 0);
  assert.equal(currentBand(bands, 4), 1);
  assert.equal(currentBand(bands, 99), 1);
  assert.equal(currentBand([], 1), -1);
  assert.equal(buttonState({ playing: true, ended: false }), "pause");
  assert.equal(buttonState({ playing: false, ended: true }), "replay");
  assert.equal(buttonState({ playing: false, ended: false }), "play");
});

test("scrubStep: duration を整数個に割る（端に届く）、step は近い約数へ", () => {
  near(scrubStep(30), 30 / NOTCHES);
  near(scrubStep(1, 0.3), 1 / 3);
  near(scrubStep(10, 0.05), 0.05);
  near(scrubStep(0.01, 5), 0.01);
  assert.equal(scrubStep(0), 1);
});

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

// ---- 偽の DOM ----------------------------------------------------------------

function fakeDoc() {
  const doc = {
    createElement: (tag) => node(doc, tag),
    createElementNS: (_, tag) => node(doc, tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: text, parentNode: null }),
  };
  return doc;
}
function node(doc, tag) {
  const attrs = new Map();
  const classes = new Set();
  const listeners = new Map();
  const writes = { style: 0 };
  const style = new Proxy({}, { set(o, k, v) { o[k] = v; writes.style++; return true; } });
  const el = {
    tagName: tag.toUpperCase(), ownerDocument: doc, parentNode: null, childNodes: [], style, dataset: {}, writes,
    type: "", min: "", max: "", step: "", disabled: false, textContent: "",
    _value: "0",
    get value() { return el._value; },
    set value(v) { writes.value = (writes.value ?? 0) + 1; el._value = String(v); },
    get className() { return [...classes].join(" "); },
    set className(v) { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
    classList: {
      add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
      toggle: (c, on) => { if (on ?? !classes.has(c)) classes.add(c); else classes.delete(c); },
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    removeAttribute: (k) => attrs.delete(k),
    appendChild(c) { c.parentNode = el; el.childNodes.push(c); return c; },
    replaceChildren(...cs) { el.childNodes.forEach((c) => { c.parentNode = null; }); el.childNodes = []; cs.forEach((c) => el.appendChild(c)); },
    addEventListener: (t, f) => (listeners.get(t) ?? listeners.set(t, new Set()).get(t)).add(f),
    removeEventListener: (t, f) => listeners.get(t)?.delete(f),
    fire: (t) => [...(listeners.get(t) ?? [])].forEach((f) => f({ type: t })),
    listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
    find(cls) { const out = []; const walk = (n) => { (n.childNodes || []).forEach((c) => { if (c.classList?.contains(cls)) out.push(c); walk(c); }); }; walk(el); return out; },
  };
  return el;
}

/** puppet と同じ形の時計（手で動かす）。 */
function fakeClock({ duration = 10, marks = {} } = {}) {
  const subs = new Set();
  const c = {
    time: 0, duration, playing: false, ended: false, marks, log: [],
    seek(t) { c.log.push(["seek", t]); c.time = Math.min(Math.max(0, t), c.duration); c.tell(); },
    play() { c.log.push(["play"]); c.playing = true; c.ended = false; c.tell(); },
    pause() { c.log.push(["pause"]); c.playing = false; c.tell(); },
    markTime: (n) => c.marks[n] ?? NaN,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    tell() { [...subs].forEach((f) => f(c)); },
    get subs() { return subs.size; },
  };
  return c;
}

const setup = (opts = {}) => {
  const doc = fakeDoc();
  const root = node(doc, "div");
  const kept = node(doc, "p");
  root.appendChild(kept);
  const clock = fakeClock(opts);
  const tl = createTimeline(root, { clock, chapters: opts.chapters ?? [{ label: "A", at: "a" }, { label: "B", at: "b" }], step: opts.step });
  const q = (cls) => root.find(`puppet-timeline__${cls}`);
  return { doc, root, kept, clock, tl, q };
};

test("createTimeline: 帯は長さの flex-grow、塗りと current は時計の知らせで、ボタンは 3 状態", () => {
  const { root, clock, q } = setup({ marks: { a: 0, b: 4 } });
  assert.ok(root.classList.contains("puppet-timeline"));
  const bands = q("band");
  assert.deepEqual(bands.map((b) => b.style.flexGrow), ["4", "6"]);
  clock.time = 2; clock.tell();
  assert.deepEqual(q("fill").map((f) => f.style.width), ["50.000%", "0.000%"]);
  assert.ok(bands[0].classList.contains("is-current"));
  assert.equal(q("label")[0].getAttribute("aria-current"), "step");
  clock.time = 5; clock.tell();
  assert.ok(bands[1].classList.contains("is-current"));
  assert.equal(q("label")[0].getAttribute("aria-current"), null);
  const toggle = q("toggle")[0];
  assert.equal(toggle.dataset.mode, "play");
  clock.playing = true; clock.tell();
  assert.equal(toggle.dataset.mode, "pause");
  clock.playing = false; clock.ended = true; clock.tell();
  assert.equal(toggle.dataset.mode, "replay");
  assert.equal(toggle.getAttribute("aria-label"), "もう一度");
});

test("createTimeline: 変わったところだけ書く（同じ知らせで style を書かない）", () => {
  const { clock, q } = setup({ marks: { a: 0, b: 4 } });
  clock.time = 1; clock.tell();
  const fills = q("fill");
  const n = fills.map((f) => f.writes.style);
  clock.tell();
  assert.deepEqual(fills.map((f) => f.writes.style), n);
});

test("createTimeline: ラベルで帯の始めへ seek して play、ボタンで再生 / 停止", () => {
  const { clock, q } = setup({ marks: { a: 1, b: 4 } });
  q("label")[1].fire("click");
  assert.deepEqual(clock.log.slice(-2), [["seek", 4], ["play"]]);
  q("label")[0].fire("click");
  assert.deepEqual(clock.log.slice(-2), [["seek", 0], ["play"]], "最初の帯の始めは 0");
  q("toggle")[0].fire("click");
  assert.deepEqual(clock.log.at(-1), ["pause"]);
  q("toggle")[0].fire("click");
  assert.deepEqual(clock.log.at(-1), ["play"]);
});

test("createTimeline: つまみは pointerdown で pause・input で seek、掴んでいる間は値を書かず、離したら合わせる", () => {
  const { clock, q } = setup({ marks: { a: 0, b: 4 } });
  const scrub = q("scrub")[0];
  near(Number(scrub.step), 10 / NOTCHES);
  assert.equal(scrub.max, "10");
  clock.playing = true;
  scrub.fire("pointerdown");
  assert.deepEqual(clock.log.at(-1), ["pause"]);
  scrub._value = "6";
  scrub.fire("input");
  assert.deepEqual(clock.log.at(-1), ["seek", 6]);
  const w = scrub.writes.value ?? 0;
  clock.time = 2; clock.tell();   // 掴んでいる間に時計が別の値を言っても書かない
  assert.equal(scrub.writes.value ?? 0, w);
  scrub.fire("pointerup");
  assert.equal(scrub.value, "2");
});

test("createTimeline: 章の時刻が変われば（duration が同じでも）帯を作り直す", () => {
  const { clock, q, tl } = setup({ marks: { a: 0, b: 1 } });
  assert.deepEqual(q("band").map((b) => b.style.flexGrow), ["1", "9"]);
  clock.marks.b = 3; clock.tell();
  assert.deepEqual(q("band").map((b) => b.style.flexGrow), ["3", "7"]);
  clock.duration = 20; clock.tell();
  assert.deepEqual(q("band").map((b) => b.style.flexGrow), ["3", "17"]);
  assert.equal(q("scrub")[0].max, "20");
  assert.deepEqual(tl.chapters.map((c) => c.start), [0, 3]);
});

test("createTimeline: duration 0 はボタンとつまみを disabled、帯なし", () => {
  const { q } = setup({ duration: 0 });
  assert.equal(q("band").length, 0);
  assert.equal(q("toggle")[0].disabled, true);
  assert.equal(q("scrub")[0].disabled, true);
});

test("createTimeline: destroy で購読・リスナーを外し、元の中身と class に戻す。そのあとの押下は何もしない", () => {
  const { root, kept, clock, tl, q } = setup({ marks: { a: 0, b: 4 } });
  const toggle = q("toggle")[0];
  const scrub = q("scrub")[0];
  tl.destroy();
  assert.equal(clock.subs, 0);
  assert.equal(toggle.listenerCount(), 0);
  assert.equal(scrub.listenerCount(), 0);
  assert.deepEqual(root.childNodes, [kept]);
  assert.equal(root.classList.contains("puppet-timeline"), false);
  tl.destroy();
});

test("createTimeline: 時計に subscribe が無ければ例外", () => {
  const doc = fakeDoc();
  assert.throws(() => createTimeline(node(doc, "div"), { clock: {} }), /subscribe/);
});

test("createTimeline: 掴んだまま尺が変わっても range の設定は離すまで変えない。離したら新しい尺へ、input の seek は尺に収める", () => {
  const { clock, q } = setup({ marks: { a: 0, b: 4 } });
  const scrub = q("scrub")[0];
  scrub.fire("pointerdown");
  clock.duration = 3; clock.marks.b = 1; clock.tell();
  assert.equal(scrub.max, "10");
  assert.equal(q("band").length, 2, "帯は作り直してよい");
  scrub._value = "8";
  scrub.fire("input");
  assert.deepEqual(clock.log.at(-1), ["seek", 3]);
  clock.duration = 0; clock.tell();
  assert.equal(scrub.disabled, false, "掴んでいる間は disabled にしない");
  clock.duration = 3; clock.tell();
  scrub.fire("lostpointercapture");
  assert.equal(scrub.max, "3");
  near(Number(scrub.step), 3 / NOTCHES);
});

test("createTimeline: 帯を作り直したら古いラベルのリスナーは外れる", () => {
  const { clock, q } = setup({ marks: { a: 0, b: 4 } });
  const old = q("label")[1];
  clock.marks.b = 6; clock.tell();
  assert.equal(old.listenerCount(), 0);
  const n = clock.log.length;
  old.fire("click");
  assert.equal(clock.log.length, n);
});

test("resolveChapters: at は数か文字列だけ（null・false・数の文字列でない値は落とす）。ラベルの null と \"null\" は別の作り", () => {
  const bands = resolveChapters([{ label: "n", at: null }, { label: "f", at: false }, { label: "A", at: 2 }], { duration: 5 });
  assert.deepEqual(bands.map((b) => b.label), ["A"]);
  const { clock, q, tl } = setup({ chapters: [{ label: null, at: 0 }], marks: {} });
  assert.equal(q("label").length, 0);
  tl.destroy();
});

// (LP で追加) つまみの max は step のちょうど整数倍の 10 進で書く。ブラウザは range の値を 10 進で step に丸めるので、
// duration / n をそのまま書くと n × step が max をわずかに超え、End が最後の 1 刻み手前で止まる (フル版の入口で実測: 33.86 / 34.03)
test("scrubRange: max は step の整数倍 (10 進で割り切れる) で、duration 以上", async () => {
  const { scrubRange } = await import("../../../assets/lp/puppet/timeline.js");
  const micro = (s) => { const [i, f = ""] = s.split("."); return BigInt(i + f.padEnd(6, "0").slice(0, 6)); };
  for (const d of [34.030002115593675, 33.94995848520853, 22.16, 10, 10.0000000001, 1 / 3, 0.01, 0.0000004]) {
    const r = scrubRange(d);
    assert.ok(!/e/.test(r.max + r.step), `指数表記 ${JSON.stringify(r)}`);
    assert.ok((r.step.split(".")[1] ?? "").length <= 6 && (r.max.split(".")[1] ?? "").length <= 6, JSON.stringify(r));
    assert.equal(micro(r.max) % micro(r.step), 0n, `d=${d} ${JSON.stringify(r)}`);
    assert.ok(Number(r.max) >= d && Number(r.max) - d < 1e-3, `d=${d} ${JSON.stringify(r)}`);
  }
  assert.deepEqual(scrubRange(10), { step: "0.05", max: "10" });
});
