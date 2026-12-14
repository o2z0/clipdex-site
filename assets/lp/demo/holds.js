// 実演を止めている理由。理由は 3 つを区別する: 利用者 ("user") / 呼び出し側の都合 (入口の傾き "tilt" など) / 排他 ("exclusive")。
// 理由が全部外れたときだけ動かす。DOM を使わない (時計は { playing, pause(), play() } なら何でもよい)。
//   - hold(reason): 進んでいれば止めて理由を覚える。止まっていても、別の理由で止めている最中なら理由を重ねる
//     (理由なしで止まっているもの = まだ作っていない・終わったもの、には付けない)
//   - release(reason): 理由を外す。残りが無くなったら続きから動かす
//   - userPaused() / userPlayed(): 利用者が止めた / 動かした。動かしたときは利用者の理由だけを外す (傾き・排他は残す)
//   - busy: hold / release が自分で時計を止める・動かす最中 (時間軸の知らせを利用者の操作と取り違えないため)

export const USER = "user";

export function createHolds(clock) {
  const reasons = new Set();
  let busy = false;
  const run = (f) => { busy = true; try { f(); } finally { busy = false; } };

  return {
    hold(reason) {
      if (clock.playing) { reasons.add(reason); run(() => clock.pause()); }
      else if (reasons.size) reasons.add(reason);
    },
    release(reason) {
      if (!reasons.delete(reason) || reasons.size) return;
      run(() => clock.play());
    },
    userPaused() { reasons.add(USER); },
    userPlayed() { reasons.delete(USER); },
    has(reason) { return reasons.has(reason); },
    /** 進んでいるか、利用者以外の理由で止めているだけか (排他はこれを「進むはずのもの」として数える) */
    get wanting() { return !!clock.playing || [...reasons].some((r) => r !== USER); },
    /** 何かの理由で止めているか */
    get any() { return reasons.size > 0; },
    get busy() { return busy; },
    clear() { reasons.clear(); },
  };
}
