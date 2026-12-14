// 入口と FEATURES の 2 つの実演を、同時に進ませない。
// 番 (進めてよい demo) は 1 つ。決め方は 2 つ:
//   - 見え方: 要素ごとに IntersectionObserver で見張り、画面で見えている広さ (intersectionRect の幅 × 高さ、CSS px) が
//     一番大きいものが先頭。要素の 15% 未満しか見えていないものは先頭になれない。広さが並んだら今の番のまま。
//     番が移るのは、先頭が前と替わったときだけ (同じ先頭の知らせが続いても番は動かさない)
//   - 利用者の操作: claim(name) でその demo がすぐ番になる。次に見え方の先頭が替わるまで番のまま。
//     ただし claim した demo が 15% 未満しか見えなくなったら claim は終わり、見え方の規則に戻る
//     (claim したものが画面の外へ出たのに、見えている方が止まったまま、を作らない)
// 番でない demo が進んでいたら pause() して「排他で止めた」印を付け、番が戻ってきたら印のあるものだけ play() する。
// 印の無い止まり方 (利用者が止めた・入口の傾きで止めた・まだ作っていない) は、番が来ても動かさない。
// 先頭になれるものが無い (どれも 15% 未満・まだ知らせが無い) 間は今の番のまま、番が居なければ先に join した方
// → 1 つしか居なければ常にそれが番 (入口だけのページの振る舞いは変わらない)。
// demo は { el, playing, pause(), play() } (demo/player.js の createDemo が渡す)。

const THRESHOLD = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
const MIN_RATIO = 0.15;   // 先頭になれる、要素のうち見えている割合の下限

export function createExclusive({ IntersectionObserver: IO = globalThis.IntersectionObserver ?? null } = {}) {
  const members = [];   // { name, demo, el, ratio, area, held }。並びは join した順
  let current = null;   // 今の番
  let leader = null;    // 最後に見え方で決めた先頭 (claim の間は、これが替わったときだけ番を移す)
  let claimed = null;   // claim で番になった demo (15% 未満になるか、先頭が替わるまで)
  let checking = false, again = false;

  const io = IO ? new IO((entries) => {
    for (const e of entries) {
      const m = members.find((x) => x.el === e.target);
      if (!m) continue;
      const r = e.intersectionRect;
      m.ratio = Number(e.intersectionRatio) || 0;
      m.area = r ? Math.max(0, Number(r.width) || 0) * Math.max(0, Number(r.height) || 0) : 0;
      if (m === claimed && m.ratio < MIN_RATIO) claimed = null;   // claim したものが見えなくなった
    }
    check();
  }, { threshold: THRESHOLD }) : null;

  /** 見え方の先頭。15% 以上見えているものの中で広さが一番大きいもの。並んだら今の番 → 前の先頭 → 先に join した方 */
  function rank() {
    const able = members.filter((m) => m.ratio >= MIN_RATIO);
    if (!able.length) return null;
    let best = able.includes(current) ? current : able.includes(leader) ? leader : able[0];
    for (const m of able) if (m.area > best.area) best = m;
    return best;
  }

  /** 番を決め直す。claim の間は先頭が替わったときだけ移す (同じ見え方の知らせで取り返さない)。claim が無ければ先頭が番 */
  function decide() {
    const top = rank();
    if (top && top !== leader) { leader = top; current = top; claimed = null; }
    else if (top && !claimed) current = top;
    if (!members.includes(current)) current = top ?? members[0] ?? null;
  }

  /** 番に合わせる: 番でないものを止めてから番のものを動かす (2 つが同時に進む瞬間を作らない) */
  function check() {
    if (checking) { again = true; return; }
    checking = true;
    try {
      do {
        again = false;
        decide();
        for (const m of members) {
          if (m === current || !m.demo.playing) continue;
          m.held = true;
          m.demo.pause();
        }
        if (current?.held) { current.held = false; current.demo.play(); }
      } while (again);
    } finally {
      checking = false;
    }
  }

  return {
    /** 見張りに入れる。返り値で外す (外した demo には以後何も呼ばない) */
    join(name, demo, el = demo.el) {
      const m = { name, demo, el, ratio: 0, area: 0, held: false };
      members.push(m);
      if (el) io?.observe(el);
      check();
      return () => {
        const i = members.indexOf(m);
        if (i < 0) return;
        members.splice(i, 1);
        if (el && !members.some((x) => x.el === el)) io?.unobserve(el);
        if (current === m) current = null;
        if (leader === m) leader = null;
        if (claimed === m) claimed = null;
        check();
      };
    },
    /** その demo が今の番か */
    turn(name) {
      const w = members.includes(current) ? current : rank() ?? members[0];
      return !w || w.name === name;
    },
    /** 利用者がその demo を操作した (再生・章・つまみ): すぐ番にする。ほかは排他の印つきで止め、自分に印があれば動かす */
    claim(name) {
      const m = members.find((x) => x.name === name);
      if (!m) return;
      current = claimed = m;
      check();
    },
    /** demo が自分で動き出したときに呼ぶ。番でなければ止め直す (印を付けるので、番が来たら動く) */
    check,
  };
}
