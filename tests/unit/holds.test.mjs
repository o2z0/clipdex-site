// 実演の止めた理由 (demo/holds.js)。利用者 ("user") / 入口の傾き ("tilt") / 排他 ("exclusive") を区別し、
// 理由が全部外れたときだけ動かす。DOM は使わない。時計は { playing, pause, play } の偽物
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHolds } from "../../assets/lp/demo/holds.js";

function fakeClock(playing = true) {
  const calls = { pause: 0, play: 0 };
  const clock = {
    playing, calls, busyAt: [],
    pause() { calls.pause++; clock.playing = false; clock.busyAt.push(holds?.busy); },
    play() { calls.play++; clock.playing = true; clock.busyAt.push(holds?.busy); },
  };
  let holds = null;
  clock.attach = (h) => { holds = h; return h; };
  return clock;
}

test("傾きで止め、傾きを外すと続きから動く (利用者が止めていなければ)", () => {
  const clock = fakeClock();
  const h = clock.attach(createHolds(clock));
  h.hold("tilt");
  assert.equal(clock.playing, false);
  h.release("tilt");
  assert.equal(clock.calls.play, 1);
  assert.equal(clock.playing, true);
});

test("傾きで止めている間に利用者が止めたら、傾きを外しても動かない", () => {
  const clock = fakeClock();
  const h = clock.attach(createHolds(clock));
  h.hold("tilt");
  h.userPaused();
  h.release("tilt");
  assert.equal(clock.calls.play, 0);
  assert.equal(clock.playing, false);
});

test("利用者が止めたあとに傾いても、傾きを外して動かない (止まったものに傾きの理由が重なるだけ)", () => {
  const clock = fakeClock(false);
  const h = clock.attach(createHolds(clock));
  h.userPaused();
  h.hold("tilt");
  assert.equal(h.has("tilt"), true);
  h.release("tilt");
  assert.equal(clock.calls.play, 0);
});

test("排他で止め、利用者が止めたら、排他を外しても動かない", () => {
  const clock = fakeClock();
  const h = clock.attach(createHolds(clock));
  h.hold("exclusive");
  h.userPaused();
  h.release("exclusive");
  assert.equal(clock.calls.play, 0);
  assert.equal(clock.playing, false);
});

test("利用者の再生は利用者の理由だけを外し、傾き・排他は残す", () => {
  const clock = fakeClock();
  const h = clock.attach(createHolds(clock));
  h.hold("tilt");
  h.hold("exclusive");
  h.userPaused();
  h.userPlayed();
  assert.equal(h.has("user"), false);
  assert.equal(h.any, true);
  assert.equal(h.has("tilt"), true);
  assert.equal(h.has("exclusive"), true);
  h.release("tilt");
  assert.equal(clock.calls.play, 0, "排他が残っているのに動いた");
  h.release("exclusive");
  assert.equal(clock.calls.play, 1);
});

test("理由なしで止まっているもの (まだ作っていない・終わった) には、傾きの理由を付けない", () => {
  const clock = fakeClock(false);
  const h = clock.attach(createHolds(clock));
  h.hold("tilt");
  assert.equal(h.has("tilt"), false);
  h.release("tilt");
  assert.equal(clock.calls.play, 0);
});

test("wanting: 利用者以外の理由で止めている間は「進むはずのもの」(排他に数える)", () => {
  const clock = fakeClock();
  const h = clock.attach(createHolds(clock));
  assert.equal(h.wanting, true);       // 動いている
  h.hold("tilt");
  assert.equal(h.wanting, true);       // 傾きで止めているだけ
  h.userPaused();
  h.release("tilt");
  assert.equal(h.wanting, false);      // 利用者が止めた
});

test("自分で止める・動かす最中は busy (時間軸の知らせを利用者の操作と取り違えない)", () => {
  const clock = fakeClock();
  const h = clock.attach(createHolds(clock));
  h.hold("tilt");
  h.release("tilt");
  assert.deepEqual(clock.busyAt, [true, true]);
  assert.equal(h.busy, false);
});
