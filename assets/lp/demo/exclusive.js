// 入口と FEATURES の 2 つの実演を、同時に進ませない。
// 各 demo の「見えている割合」を要素ごとに見張り、割合が一番大きい 1 つだけを進めてよい demo (番) にする。
// 番でない demo が進んでいたら pause() して「排他で止めた」印を付け、番が戻ってきたら印のあるものだけ play() する。
// 印の無い止まり方 (利用者が止めた・入口の傾きで止めた・まだ作っていない) は、番が来ても動かさない。
// 1 つしか居なければ、割合に関わらずそれが番 (入口だけのページの振る舞いは変わらない)。
// demo は { el, playing, pause(), play() } (demo/player.js の createDemo が渡す)。

const THRESHOLD = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];

export function createExclusive({ IntersectionObserver: IO = globalThis.IntersectionObserver ?? null } = {}) {
  const members = [];   // { name, demo, el, ratio, held }。並びは join した順 (割合が並んだら先の方)
  let current = null;   // 今の番
  let checking = false, again = false;

  const io = IO ? new IO((entries) => {
    for (const e of entries) {
      const m = members.find((x) => x.el === e.target);
      if (m) m.ratio = Number(e.intersectionRatio) || 0;
    }
    check();
  }, { threshold: THRESHOLD }) : null;

  /** 割合が一番大きいもの。並んだら今の番のまま (境目で行ったり来たりしない)、今の番が居なければ先に join した方 */
  function winner() {
    if (!members.length) return null;
    let best = members.includes(current) ? current : members[0];
    for (const m of members) if (m.ratio > best.ratio) best = m;
    return best;
  }

  /** 番を決め直し、番でないものを止めてから番のものを動かす (2 つが同時に進む瞬間を作らない) */
  function check() {
    if (checking) { again = true; return; }
    checking = true;
    try {
      do {
        again = false;
        current = winner();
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
      const m = { name, demo, el, ratio: 0, held: false };
      members.push(m);
      if (el) io?.observe(el);
      check();
      return () => {
        const i = members.indexOf(m);
        if (i < 0) return;
        members.splice(i, 1);
        if (el && !members.some((x) => x.el === el)) io?.unobserve(el);
        if (current === m) current = null;
        check();
      };
    },
    /** その demo が今進めてよいか */
    turn(name) {
      const w = winner();
      return !w || w.name === name;
    },
    /** demo が自分で (利用者の再生などで) 動き出したときに呼ぶ。番でなければ止め直す (印を付けるので、番が来たら動く) */
    check,
  };
}
