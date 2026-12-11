// 章の時間軸: 再生ボタン + 章ごとの帯（幅 = 長さ・塗り = 進み）+ 帯に重ねた透明のつまみ。
// 時計は puppet の API をそのまま渡せる形。自前の rAF は持たず、時計の知らせ（subscribe）のときだけ描く。
//
// 時計の形: { time, duration, playing, ended, seek(t), play(), pause(), subscribe(fn) => off, markTime?(name) }
//   時刻は全部秒。markTime は章の at に名前を書くときだけ要る。

export const NOTCHES = 200;   // つまみの既定の刻みの数（長さに依らず、端から端まで同じ数で届く）

const ICONS = {
  play: "M7.5 4.8v14.4a.6.6 0 0 0 .9.5l11.2-7.2a.6.6 0 0 0 0-1L8.4 4.3a.6.6 0 0 0-.9.5z",
  pause: "M7 5.5h3.2v13H7zM13.8 5.5H17v13h-3.2z",
  replay: "M12 4.5a7.5 7.5 0 1 1-7.3 9.2h2.1A5.5 5.5 0 1 0 12 6.5v2.8L7.6 5.5 12 1.7z",
};
const TEXTS = { play: "再生", pause: "止める", replay: "もう一度", scrub: "再生位置" };

// ---- 純関数 ----------------------------------------------------------------

/**
 * 章の表を帯にする。at は秒か場面の名前。0 以上・前の章より大きい・duration 未満を外れた章と、引けない名前は落とす。
 * 帯 i は [start, end)。最初の帯の start は 0（頭の空白は 1 本目に入れる）、最後の end は duration。
 * 章が 1 つも残らなければ帯 1 本（label null）。duration が 0 以下なら帯なし。
 */
export function resolveChapters(chapters, { duration, markTime } = {}) {
  if (!(duration > 0) || !Number.isFinite(duration)) return [];
  const kept = [];
  (Array.isArray(chapters) ? chapters : []).forEach((c, index) => {
    if (!c) return;
    const t = typeof c.at === "string" ? (typeof markTime === "function" ? markTime(c.at) : NaN) : typeof c.at === "number" ? c.at : NaN;
    if (!Number.isFinite(t) || t < 0 || t >= duration) return;
    if (kept.length && !(t > kept[kept.length - 1].t)) return;
    kept.push({ label: c.label == null ? null : String(c.label), t, index });
  });
  if (!kept.length) return [{ label: null, start: 0, end: duration, index: -1 }];
  return kept.map((c, i) => ({ label: c.label, start: i === 0 ? 0 : c.t, end: kept[i + 1]?.t ?? duration, index: c.index }));
}

/** 帯の塗り 0..1。 */
export function bandProgress(band, t) {
  const len = band.end - band.start;
  return len > 0 ? Math.min(1, Math.max(0, (t - band.start) / len)) : t >= band.start ? 1 : 0;
}

/** いまの帯（start ≤ t の最後）。帯が無ければ −1。 */
export function currentBand(bands, t) {
  let cur = bands.length ? 0 : -1;
  for (let i = 1; i < bands.length; i++) if (t >= bands[i].start) cur = i;
  return cur;
}

/** 再生ボタンの状態。 */
export function buttonState({ playing, ended }) {
  return playing ? "pause" : ended ? "replay" : "play";
}

/** つまみの刻み: duration を整数個に割る値（端に必ず届く）。step を書けばそれに近い約数、無ければ NOTCHES 個。 */
export function scrubStep(duration, step) {
  if (!(duration > 0) || !Number.isFinite(duration)) return 1;
  const n = Number.isFinite(step) && step > 0 ? Math.max(1, Math.round(duration / step)) : NOTCHES;
  return duration / n;
}

/**
 * (LP で追加、持ち込み元には無い) range に書く step と max の文字列。ブラウザは range の値を 10 進で step に丸めるので、
 * duration / n をそのまま書くと n × step が max をわずかに超え、End が最後の 1 刻み手前で止まる (ClipDex の LP のフル版で実測)。
 * step を 1µs 単位に切り上げ、max = step × n を 10 進で書く (max は duration より最大 n µs 長い。seek は duration で止まる)。
 */
export function scrubRange(duration, step) {
  const s = scrubStep(duration, step);
  if (!(duration > 0) || !Number.isFinite(duration)) return { step: String(s), max: String(Math.max(0, duration || 0)) };
  const n = Math.max(1, Math.round(duration / s));
  let micro = Math.max(1, Math.ceil(s * 1e6 - 1e-6));    // 浮動小数の誤差で 1 つ上がらないよう少し引いて切り上げる
  while ((micro * n) / 1e6 < duration) micro++;            // 引いたぶん尺に届かなければ 1µs ずつ足す (max >= duration を保つ)
  return { step: String(micro / 1e6), max: String((micro * n) / 1e6) };
}

// ---- DOM ------------------------------------------------------------------

/**
 * @param root 時間軸を描く要素（中身は作成時に退避して、destroy で戻す）
 * @param o.clock    時計（上の形）
 * @param o.chapters [{ label, at }]
 * @param o.step     つまみの刻みの目安（秒）
 * @param o.texts    { play, pause, replay, scrub }（ボタンとつまみの aria-label）
 */
export function createTimeline(root, { clock, chapters = [], step, texts = {} } = {}) {
  if (!clock || typeof clock.subscribe !== "function") throw new TypeError("puppet-timeline: clock に subscribe が要る");
  const doc = root.ownerDocument;
  const say = { ...TEXTS, ...texts };
  const kept = [...root.childNodes];
  const hadClass = root.classList.contains("puppet-timeline");
  root.replaceChildren();
  root.classList.add("puppet-timeline");

  const make = (tag, part, parent) => {
    const e = doc.createElement(tag);
    if (part) e.className = `puppet-timeline__${part}`;
    if (parent) parent.appendChild(e);
    return e;
  };
  const ns = "http://www.w3.org/2000/svg";
  const toggle = make("button", "toggle", root);
  toggle.type = "button";
  const icon = doc.createElementNS(ns, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("focusable", "false");
  const glyph = doc.createElementNS(ns, "path");
  icon.appendChild(glyph);
  toggle.appendChild(icon);

  const rail = make("div", "rail", root);
  const strip = make("div", "bands", rail);
  const scrub = make("input", "scrub", rail);
  scrub.type = "range";
  scrub.min = "0";
  scrub.setAttribute("aria-label", say.scrub);

  let dead = false;
  let grabbing = false;
  let bands = [];
  let rows = [];          // 帯ごとの DOM と前に書いた値
  let shape = "";         // 帯の作りの鍵（変わったら作り直す）
  let shownButton = "";
  let shownStep = NaN;

  const offs = [];        // 作成時のリスナー（destroy で外す）
  let bandOffs = [];      // 帯のラベルのリスナー（帯を作り直すたびに外す）
  const on = (el, type, fn, list = offs) => {
    const h = (e) => { if (!dead) fn(e); };
    el.addEventListener(type, h);
    list.push(() => el.removeEventListener(type, h));
  };
  on(toggle, "click", () => (clock.playing ? clock.pause() : clock.play()));
  on(scrub, "pointerdown", () => { grabbing = true; clock.pause(); });
  // 離した: 掴んでいる間に保留した range の設定（max・step・disabled）と値を、いまの尺に合わせる
  const release = () => { if (!grabbing) return; grabbing = false; update(); };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "change", "blur"]) on(scrub, type, release);
  on(scrub, "input", () => {
    const d = Number(clock.duration) || 0;
    clock.seek(Math.min(Math.max(0, Number(scrub.value) || 0), d));
  });

  function layout() {
    bandOffs.splice(0).forEach((f) => f());
    strip.replaceChildren();
    rows = bands.map((b, i) => {
      const band = make("div", "band", strip);
      band.style.flexGrow = String(b.end - b.start);
      const bar = make("div", "bar", band);
      const fill = make("div", "fill", bar);
      let label = null;
      if (b.label != null) {
        label = make("button", "label", band);
        label.type = "button";
        const num = make("span", "num", label);
        num.textContent = String(i + 1);
        label.appendChild(doc.createTextNode(b.label));
        on(label, "click", () => { clock.seek(b.start); clock.play(); }, bandOffs);
      }
      return { band, fill, label, width: "", current: null };
    });
  }

  /** range の設定。掴んでいる間は書かない（max や step を変えるとブラウザが値を丸め、disabled で離した知らせを失う）。 */
  let rangeFor = NaN;
  function rangeSetup(duration) {
    toggle.disabled = !(duration > 0);
    if (grabbing || duration === rangeFor) return;
    rangeFor = duration;
    const range = scrubRange(duration, step);
    scrub.max = range.max;
    shownStep = Number(range.step);
    scrub.step = range.step;
    scrub.disabled = !(duration > 0);
  }

  function update() {
    if (dead) return;
    const duration = Number(clock.duration) || 0;
    const t = Math.min(Math.max(0, Number(clock.time) || 0), Math.max(0, duration));
    // 章の時刻は台本の組み直しで変わる（duration が同じでも）。毎回引いて、作りが変わったときだけ描き直す
    const next = resolveChapters(chapters, { duration, markTime: clock.markTime ? (n) => clock.markTime(n) : null });
    const key = JSON.stringify([duration, next.map((b) => [b.start, b.end, b.label, b.index])]);   // ラベルの null と "null" を分ける
    if (key !== shape) { shape = key; bands = next; layout(); }
    rangeSetup(duration);

    const mode = buttonState({ playing: !!clock.playing, ended: !!clock.ended });
    if (mode !== shownButton) {
      shownButton = mode;
      toggle.setAttribute("aria-label", say[mode]);
      toggle.dataset.mode = mode;
      glyph.setAttribute("d", ICONS[mode]);
    }
    const cur = currentBand(bands, t);
    rows.forEach((r, i) => {
      const w = `${(bandProgress(bands[i], t) * 100).toFixed(3)}%`;
      if (w !== r.width) { r.width = w; r.fill.style.width = w; }
      const isCur = i === cur;
      if (isCur !== r.current) {
        r.current = isCur;
        r.band.classList.toggle("is-current", isCur);
        if (r.label) { if (isCur) r.label.setAttribute("aria-current", "step"); else r.label.removeAttribute("aria-current"); }
      }
    });
    // 掴んでいる間は書かない（指の下の値を動かさない）。離したら合わせる
    if (!grabbing && Math.abs(Number(scrub.value) - t) > shownStep / 2) scrub.value = String(t);
  }

  const off = clock.subscribe(update);
  update();

  return {
    get chapters() { return bands.map((b) => ({ ...b })); },
    update,
    destroy() {
      if (dead) return;
      dead = true;
      off?.();
      offs.splice(0).forEach((f) => f());
      bandOffs.splice(0).forEach((f) => f());
      root.replaceChildren(...kept);
      if (!hadClass) root.classList.remove("puppet-timeline");
    },
  };
}
