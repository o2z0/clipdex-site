// 2 点の間の移動: かかる時間（Fitts の法則）と経路（2 次ベジエを弧長で、最小躍度の速さで進む）。DOM なし。

export const TRAVEL = Object.freeze({
  a: 0.16,      // s。動き出しにかかる分
  b: 0.11,      // s/bit。難しさ 1 bit あたり
  width: 28,    // px。的の幅（点に向かうときの既定）
  max: 1.1,     // s。上限
  still: 2,     // px。これより近ければ 0 秒（動かない）
});

export const CURVE = Object.freeze({
  bendMax: 56,     // px。弦からいちばん離れる量の上限
  bendRatio: 0.14, // 距離に対する膨らみ
  samples: 32,     // 弧長の表の刻み
});

/** 最小躍度の進み（0..1 → 0..1）。始めと終わりで速さも加速度も 0。 */
export const minJerk = (u) => {
  const v = u <= 0 ? 0 : u >= 1 ? 1 : u;
  return v * v * v * (10 + v * (-15 + 6 * v));
};

const finite = (v, fallback) => (Number.isFinite(v) ? v : fallback);

/** 距離 D（px）と的の幅 W（px）から移動の秒数。T = a + b · log2(1 + D / W) を max で頭打ち。 */
export function travelTime(distance, width, options = {}) {
  const o = { ...TRAVEL, ...options };
  const d = Math.max(0, finite(distance, 0));
  if (d < o.still) return 0;
  const w = Math.max(1, finite(width, o.width));
  const t = o.a + o.b * Math.log2(1 + d / w);
  return Math.min(Math.max(0, o.max), Math.max(0, t));
}

/** 膨らみの量（符号つき px）。side は +1 / −1（進む向きの左 / 右）。 */
export function bendFor(distance, side = 1, options = {}) {
  const o = { ...CURVE, ...options };
  const d = Math.max(0, finite(distance, 0));
  return Math.min(Math.max(0, o.bendMax), d * Math.max(0, o.bendRatio)) * (side < 0 ? -1 : 1);
}

/**
 * from → to の経路。bend は弦の中点から法線方向へ制御点をずらす量（px、0 でまっすぐ）。
 * at(p) の p は時間の進み 0..1。ease(p) を弧長の割合として曲線の上を進む（曲がり目で速さが折れない）。
 */
export function makeRoute(from, to, { bend = 0, ease = minJerk, samples = CURVE.samples } = {}) {
  const ax = from[0], ay = from[1], bx = to[0], by = to[1];
  const dx = bx - ax, dy = by - ay;
  const chord = Math.hypot(dx, dy);
  const nx = chord > 0 ? -dy / chord : 0;
  const ny = chord > 0 ? dx / chord : 0;
  const b = chord > 0 ? bend : 0;
  const cx = ax + dx / 2 + nx * b * 2;   // 2 次ベジエは制御点の半分しか膨らまないので 2 倍
  const cy = ay + dy / 2 + ny * b * 2;
  const point = (u) => {
    const v = 1 - u;
    return [v * v * ax + 2 * v * u * cx + u * u * bx, v * v * ay + 2 * v * u * cy + u * u * by];
  };

  // 弧長の表（u を等分した点までの累積の長さ）
  const n = Math.max(2, samples | 0);
  const lens = new Float64Array(n + 1);
  let [px, py] = point(0);
  for (let i = 1; i <= n; i++) {
    const [qx, qy] = point(i / n);
    lens[i] = lens[i - 1] + Math.hypot(qx - px, qy - py);
    px = qx; py = qy;
  }
  const length = lens[n];

  const uAtLength = (s) => {
    if (length <= 0) return s > 0 ? 1 : 0;
    if (s <= 0) return 0;
    if (s >= length) return 1;
    let lo = 0, hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (lens[mid] < s) lo = mid; else hi = mid;
    }
    const span = lens[hi] - lens[lo];
    const f = span > 0 ? (s - lens[lo]) / span : 0;
    return (lo + f) / n;
  };

  const at = (p) => {
    if (!(p > 0)) return [ax, ay];
    if (p >= 1) return [bx, by];
    return point(uAtLength(ease(p) * length));
  };

  return { from: [ax, ay], to: [bx, by], bend: b, length, chord, at };
}
