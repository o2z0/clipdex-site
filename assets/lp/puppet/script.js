// 台本 → 時間割（plan）→ t 秒目の状態。DOM も時計も持たない純関数。
import { travelTime, bendFor, makeRoute } from "./route.js";

export const PRESS = Object.freeze({ down: 0.12, up: 0.1, dragScale: 1.25 });
export const KEYS = Object.freeze({
  cps: 20,          // 1 秒あたりの文字
  lead: 0.15,       // s。type の始まりから最初の 1 文字まで
  space: 0.55,      // 空白の係数
  pause: 3.2,       // 直前が句読点のときの係数
  repeat: 0.8,      // 同じ文字の連続の係数
  jitter: 0.22,     // ± の揺らぎ（hash で決まる）
});
const PUNCT = /[.,!?;:、。！？・…]/u;

// ---- 小物 ----------------------------------------------------------------

/** 2 つの整数から 0..1。乱数の状態を持たない（同じ入力で同じ値）。 */
export function unit(a, b = 0) {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

let segmenter = null;
/** 書記素に分ける。Intl.Segmenter が無い環境ではコードポイント（ZWJ の絵文字・結合文字は割れる）。 */
export function graphemes(text) {
  const s = String(text ?? "");
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(s), (g) => g.segment);
  }
  return Array.from(s);
}

/**
 * 打鍵の時刻。times[i] は「i 文字目が出る時刻」（type の始まりから秒、昇順）。
 * 最初の文字は lead ちょうど。以降は 1/cps に係数（空白・句読点の後・同じ文字の連続・揺らぎ）を掛けて足す。
 * block は台本の中の type ごとの番号（揺らぎが type ごとに同じ並びにならないように）。
 */
export function keyTimes(chars, options = {}, block = 0) {
  const o = { ...KEYS };
  for (const k of Object.keys(KEYS)) {
    const v = options[k];
    if (Number.isFinite(v) && v >= 0 && (k !== "cps" || v > 0)) o[k] = v;   // 有限で負でない値だけ（時刻の列が有限・単調であるように）
  }
  const base = 1 / Math.max(0.1, o.cps);
  const times = new Float64Array(chars.length);
  let t = Math.max(0, o.lead);
  for (let i = 0; i < chars.length; i++) {
    if (i > 0) {
      const c = chars[i], prev = chars[i - 1];
      let f = 1;
      if (/^\s+$/u.test(c)) f *= o.space;
      if (PUNCT.test(prev)) f *= o.pause;
      if (prev === c) f *= o.repeat;
      f *= 1 + (unit(block, i) * 2 - 1) * Math.min(0.95, o.jitter);
      t += base * f;
    }
    times[i] = t;
  }
  return times;
}

/** 長さ（秒）: 有限で負でない値だけ。それ以外は fallback。 */
const secs = (v, fallback) => (Number.isFinite(v) && v >= 0 ? v : fallback);
/** 名前を何でも受け付ける（__proto__ も）入れ物。 */
const bag = (src) => Object.assign(Object.create(null), src);

const isPoint = (v) => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
/** 矩形 {x, y, w, h} の中の比率 at（既定は中央）の点。 */
export function rectPoint(r, at) {
  const [fx, fy] = at ?? [0.5, 0.5];
  return [r.x + Math.max(0, r.w || 0) * fx, r.y + Math.max(0, r.h || 0) * fy];
}
/** arr は key 昇順。key(arr[i]) <= t の最後の i（無ければ −1）。 */
function lastAtOrBefore(arr, t, key = (x) => x) {
  let lo = 0, hi = arr.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (key(arr[mid]) <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

const KINDS = ["move", "click", "drag", "type", "wait", "mark", "show", "hide"];
export function kindOf(step) {
  if (!step || typeof step !== "object") throw new TypeError("puppet-cursor: ステップはオブジェクト");
  const found = KINDS.filter((k) => k in step);
  if (found.length !== 1) {
    throw new TypeError(`puppet-cursor: ステップの種類はちょうど 1 つ（${found.join(", ") || "なし"}）: ${JSON.stringify(step)}`);
  }
  return found[0];
}

// ---- compile ---------------------------------------------------------------

/**
 * 台本を時間割にする。行き先はここで 1 回だけ測る（測れない行き先は例外）。
 * @param steps 台本（配列）
 * @param opts.from     始めの位置 [x, y]（省略で最初の行き先 = 最初の移動は 0 秒）
 * @param opts.resolve  (target, step) => {x, y, w, h} | [x, y]。配列でない行き先を space の座標で返す
 * @param opts.travel   travelTime の上書き   opts.curve  bendFor の上書き   opts.keys  打鍵の上書き
 * @param opts.seed     曲げの向きの並び（偶奇）と打鍵の揺らぎ
 * @param opts.visible  始めに見えているか（既定 true）
 * @param opts.track    true なら要素・セレクタの行き先を全部「描くときに測り直す」印にする（ステップの track が勝つ）
 * @param opts.guess    (step) => [x, y]。組み立て時に測れない track の行き先の仮の点（ステップの guess が勝つ）
 */
export function compile(steps, opts = {}) {
  if (!Array.isArray(steps)) throw new TypeError("puppet-cursor: 台本は配列");
  const { resolve = null, travel = {}, curve = {}, keys = {}, seed = 0 } = opts;
  const segments = [];
  const anchors = [];      // 行き先ごとの記録（描くときに測り直す track の行き先はここから引く）
  const spans = bag();     // as の名前 → [始, 終]（最初の 1 つ）
  const events = [];
  const marks = [];
  let t = 0;
  let pos = null;
  let moves = 0;
  let blocks = 0;
  let visible = opts.visible !== false;
  let scene = null;
  const typed = bag();

  const placeRaw = (target, at, step) => {
    const given = step.track ?? opts.track ?? false;
    if (given !== true && given !== false) throw new TypeError("puppet-cursor: track は true か false");
    const fromFn = typeof target === "function";
    if (fromFn) target = target({ from: pos ? [...pos] : null, step });
    if (isPoint(target)) return { point: [target[0], target[1]], width: undefined, anchor: -1 };
    if (!resolve) throw new TypeError("puppet-cursor: 座標でない行き先には resolve が要る");
    const tracked = given && !fromFn;   // 関数の行き先は組み立て時に 1 回だけ（返したものが要素でも追わない）
    const r = resolve(target, step);
    let point, width;
    if (isPoint(r)) point = [r[0], r[1]];
    else if (r && Number.isFinite(r.x) && Number.isFinite(r.y)) {
      const w = Math.max(0, r.w || 0), h = Math.max(0, r.h || 0);
      const small = Math.min(w, h);
      point = rectPoint(r, at); width = small > 0 ? small : undefined;
    } else if (tracked) {
      // 描くときに測り直すので、いまは仮の点で秒を決める（あとから出る窓の項目など）
      const g = isPoint(step.guess) ? step.guess : typeof opts.guess === "function" ? opts.guess(step) : null;
      point = isPoint(g) ? [g[0], g[1]] : [0, 0];
    } else {
      throw new Error(`puppet-cursor: 行き先を測れない（${typeof target === "string" ? target : "要素"}）`);
    }
    if (!tracked) return { point, width, anchor: -1 };
    anchors.push({ index: anchors.length, target, at: at ?? null, step: steps.indexOf(step), point: [...point] });
    return { point, width, anchor: anchors.length - 1 };
  };

  // 行き先は 1 つにつき 1 回だけ評価する（from を省いたときの最初の行き先を、始めの位置と最初の移動で使い回す）
  const placed = new Map();
  const place = (target, at, step, key) => {
    if (key && placed.has(key)) return placed.get(key);
    const r = placeRaw(target, at, step);
    if (key) placed.set(key, r);
    return r;
  };

  const snapshot = () => ({ visible, scene, typed: bag(typed) });
  const push = (seg) => {
    seg.index = segments.length;
    seg.before = snapshot();
    segments.push(seg);
    if (seg.kind === "mark" || seg.kind === "press" || seg.kind === "release" || seg.kind === "show" || seg.kind === "hide") {
      events.push({ type: seg.kind, id: seg.id, t: seg.t0, step: seg.step, seg: seg.index });
    }
    t = seg.t1;
    return seg;
  };

  const firstTarget = () => {
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const k = kindOf(s);
      if (k === "drag" && s.from != null) return [s.from, s.fromAt, s, `${i}:from`];
      if ((k === "move" || k === "click" || k === "drag") && s[k] != null && s[k] !== true) return [s[k], s.at, s, `${i}:to`];
      if (k === "show" && s.show != null && s.show !== true) return [s.show, s.at, s, `${i}:to`];
    }
    return null;
  };

  let here = -1;   // いまの位置が track の行き先なら、その番号（描くときに測り直す）
  if (isPoint(opts.from)) pos = [opts.from[0], opts.from[1]];
  else {
    const f = firstTarget();   // 行き先の関数は from: null で呼ばれる
    if (f) { const r = place(f[0], f[1], f[2], f[3]); pos = r.point; here = r.anchor; }
    else pos = [0, 0];
  }
  const start = [...pos];
  const startAnchor = here;

  const moveTo = (target, at, step, index, { time, bend, straight = false, scale = 1, key } = {}) => {
    const { point, width, anchor } = place(target, at, step, key);
    const d = Math.hypot(point[0] - pos[0], point[1] - pos[1]);
    // 明示の time が勝つ（距離 0 でも、その秒数だけその場にいる）
    const dur = Number.isFinite(time) ? Math.max(0, time) : travelTime(d, width, travel) * (Number.isFinite(scale) && scale > 0 ? scale : 1);
    let b = 0;
    if (!straight && d > 0) {
      const side = (moves + (seed | 0)) % 2 === 0 ? 1 : -1;
      b = Number.isFinite(bend) ? bend : bendFor(d, side, curve);
      moves++;
    }
    const from = [...pos];
    const fromAnchor = here;
    pos = point; here = anchor;
    const kind = straight ? "drag" : "move";
    const route = dur > 0 && d > 0 ? makeRoute(from, point, { bend: b }) : null;
    return push({ kind, t0: t, t1: t + dur, step: index, from, to: [...point], route, bend: b, fromAnchor, toAnchor: anchor });
  };

  const still = (kind, dur, index, extra = {}) =>
    push({ kind, t0: t, t1: t + secs(Number(dur), 0), step: index, from: [...pos], to: [...pos], route: null, bend: 0, fromAnchor: here, toAnchor: here, ...extra });

  steps.forEach((step, index) => {
    const kind = kindOf(step);
    if ("as" in step && typeof step.as !== "string") throw new TypeError(`puppet-cursor: as は文字列: ${JSON.stringify(step)}`);
    const first = segments.length;
    switch (kind) {
      case "move":
        moveTo(step.move, step.at, step, index, { time: step.time, bend: step.bend, key: `${index}:to` });
        break;
      case "click":
        if (step.click != null && step.click !== true) moveTo(step.click, step.at, step, index, { time: step.time, bend: step.bend, key: `${index}:to` });
        still("press", secs(step.down, PRESS.down), index);
        still("release", secs(step.up, PRESS.up), index);
        break;
      case "drag":
        if (step.from != null) moveTo(step.from, step.fromAt, step, index, { bend: step.bend, key: `${index}:from` });
        still("press", secs(step.down, PRESS.down), index);
        moveTo(step.drag, step.at, step, index, { time: step.time, straight: true, scale: step.scale ?? PRESS.dragScale, key: `${index}:to` });
        still("release", secs(step.up, PRESS.up), index);
        break;
      case "type": {
        const key = String(step.into ?? "text");
        const chars = graphemes(step.type);
        const cps = Number.isFinite(step.cps) ? { cps: step.cps } : {};
        const times = keyTimes(chars, { ...keys, ...cps }, (seed | 0) * 7919 + blocks++);
        const base = step.clear || !(key in typed) ? "" : typed[key];   // typed は null-proto（"__proto__" も名前にできる）
        still("type", chars.length ? times[chars.length - 1] : 0, index, { key, chars, times, base });
        typed[key] = base + chars.join("");
        break;
      }
      case "wait":
        still("wait", secs(Number(step.wait), 0), index);
        break;
      case "mark":
        still("mark", 0, index, { id: step.mark });
        marks.push({ id: step.mark, t });
        scene = step.mark;
        break;
      case "show":
        if (step.show != null && step.show !== true) { const r = place(step.show, step.at, step, `${index}:to`); pos = r.point; here = r.anchor; }
        still("show", 0, index);
        visible = true;
        break;
      case "hide":
        still("hide", 0, index);
        visible = false;
        break;
    }
    if (typeof step.as === "string" && !(step.as in spans)) spans[step.as] = [segments[first].t0, segments[segments.length - 1].t1];
  });

  return {
    duration: t, segments, events, marks, spans, anchors, start, startAnchor, end: [...pos],
    initial: { visible: opts.visible !== false },
  };
}

// ---- sample ----------------------------------------------------------------

// 測り直した端点で作り直した経路の使い回し（segment ごとに 1 つ。plan は変えない）。
// 端点は NUDGE の格子に丸めてから作る: 同じ測った値なら、前に何を描いたかに依らず同じ位置になる
const liveRoutes = new WeakMap();
const NUDGE = 0.5;   // space の座標。これ未満のずれは組み立て時の経路のまま
const moved = (a, b) => Math.abs(a[0] - b[0]) >= NUDGE || Math.abs(a[1] - b[1]) >= NUDGE;
const snap = (p) => [Math.round(p[0] / NUDGE) * NUDGE, Math.round(p[1] / NUDGE) * NUDGE];

/** track の行き先なら locate の点（無ければ組み立て時の点）。 */
function endpoint(plan, i, fallback, locate) {
  if (!locate || i < 0) return fallback;
  const p = locate(plan.anchors[i]);
  return isPoint(p) ? [p[0], p[1]] : fallback;
}

/** segment の k の位置。track の端点が動いていれば、同じ k・同じ曲げで経路を作り直す。 */
function positionIn(plan, seg, k, locate) {
  const live = locate && (seg.fromAnchor >= 0 || seg.toAnchor >= 0);
  const a = live ? endpoint(plan, seg.fromAnchor, seg.from, locate) : seg.from;
  const b = live ? endpoint(plan, seg.toAnchor, seg.to, locate) : seg.to;
  if (k >= 1 || (seg.kind !== "move" && seg.kind !== "drag") || seg.t1 <= seg.t0) return b;
  if (!live || (!moved(a, seg.from) && !moved(b, seg.to))) return seg.route ? seg.route.at(k) : b;
  const sa = snap(a), sb = snap(b);
  const key = `${sa[0]},${sa[1]},${sb[0]},${sb[1]}`;
  let memo = liveRoutes.get(seg);
  if (!memo || memo.key !== key) {
    memo = { key, route: makeRoute(sa, sb, { bend: seg.bend }) };
    liveRoutes.set(seg, memo);
  }
  return memo.route.at(k);
}

function stateIn(plan, seg, time, locate) {
  if (!seg) {
    const [x, y] = endpoint(plan, plan.startAnchor ?? -1, plan.start, locate);
    return { t: time, x, y, pressed: false, visible: plan.initial.visible, scene: null, step: -1, phase: "idle", k: 0, typed: {} };
  }
  const span = seg.t1 - seg.t0;
  const k = span > 0 ? Math.min(1, Math.max(0, (time - seg.t0) / span)) : 1;
  const [x, y] = positionIn(plan, seg, k, locate);
  const st = seg.before;
  let { visible, scene } = st;
  const typed = bag(st.typed);
  let pressed = false;
  switch (seg.kind) {
    case "press": case "drag": pressed = true; break;
    case "mark": scene = seg.id; break;
    case "show": visible = true; break;
    case "hide": visible = false; break;
    case "type": {
      // 終わりちょうどは全部（t0 + 和 − t0 が浮動小数で和に戻らないことがある）
      const n = time >= seg.t1 ? seg.chars.length : lastAtOrBefore(seg.times, time - seg.t0) + 1;
      typed[seg.key] = seg.base + seg.chars.slice(0, n).join("");
      break;
    }
  }
  return { t: time, x, y, pressed, visible, scene, step: seg.step, phase: seg.kind, k, typed };
}

/**
 * t 秒目の状態（t は [0, duration] に収める）。同じ時刻に並ぶ操作は全部済んだあとの状態。
 * k はいまの phase（segment）の中の進み。step は台本の番号。
 * opts.locate(anchor) => [x, y] | null: track の行き先をいまの DOM で測った点（null なら組み立て時の点）。
 *   秒は組み立て時のまま、形（経路の端点）だけが変わる。
 */
export function sample(plan, t, { locate = null } = {}) {
  const time = Math.min(Math.max(0, Number(t) || 0), plan.duration);
  const i = lastAtOrBefore(plan.segments, time, (s) => s.t0);
  return stateIn(plan, plan.segments[i], time, locate);
}

// ---- 合図 ------------------------------------------------------------------

/**
 * t0 < 時刻 ≤ t1 の合図（mark / press / release / show / hide）を台本の順に。
 * 始めの時刻 0 の合図も含めたいときは t0 に -Infinity を渡す。
 */
export function crossed(plan, t0, t1) {
  if (!(t1 > t0)) return [];
  const out = [];
  for (const e of plan.events) {
    if (e.t > t1) break;
    if (e.t > t0) out.push(e);
  }
  return out;
}

/** 合図の直後の状態（同じ時刻に並ぶ後ろの合図はまだ）。 */
export function stateAfter(plan, event, { locate = null } = {}) {
  return stateIn(plan, plan.segments[event.seg], event.t, locate);
}

/** 名前の場面の時刻（同じ名前が複数あれば最初。無ければ NaN）。 */
export function markTime(plan, id) {
  const m = plan.marks.find((x) => x.id === id);
  return m ? m.t : NaN;
}

/**
 * 名前の区間 [始, 終]。as の名前が先（同じ名前は最初）、無ければ場面（mark の時刻〜次の mark、最後は duration まで）。
 * 無ければ null。
 */
export function span(plan, name) {
  if (typeof name !== "string") return null;
  if (plan.spans && name in plan.spans) return [...plan.spans[name]];
  const i = plan.marks.findIndex((m) => m.id === name);
  if (i < 0) return null;
  return [plan.marks[i].t, plan.marks[i + 1]?.t ?? plan.duration];
}

/** t の区間の中の進み 0..1。長さ 0 の区間は t >= 始 で 1。区間が無ければ 0。 */
export function progress(t, range) {
  if (!range) return 0;
  const [a, b] = range;
  if (!(b > a)) return t >= a ? 1 : 0;
  return Math.min(1, Math.max(0, (t - a) / (b - a)));
}

/**
 * 組み直した plan で「同じ segment の同じ進み」の時刻。台本が同じなら segment の数と並びは測った値に依らないので、
 * 距離が変わって秒が伸び縮みしても、いまの操作の途中から続く（場面を戻ったり飛ばしたりしない）。
 */
export function remap(oldPlan, newPlan, t) {
  if (oldPlan.segments.length !== newPlan.segments.length) return Math.min(Math.max(0, t), newPlan.duration);
  const i = lastAtOrBefore(oldPlan.segments, t, (s) => s.t0);
  if (i < 0) return 0;
  const a = oldPlan.segments[i], b = newPlan.segments[i];
  const span = a.t1 - a.t0;
  const k = span > 0 ? Math.min(1, Math.max(0, (t - a.t0) / span)) : 1;
  return b.t0 + k * (b.t1 - b.t0);
}
