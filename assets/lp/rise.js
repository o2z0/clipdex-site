export function riseState(progress) {
  const p = Math.min(1, Math.max(0, progress));
  const eased = p * p * (3 - 2 * p);
  return {
    tilt: 21 * (1 - eased),
    scale: 0.78 + 0.46 * eased,
    wallFade: eased,
  };
}

// reserve = 上下に空ける高さの合計 (既定 32 = 上下 16)。入口の実演の時間軸があるときは、その高さを足して渡す
export function fitScale(size, area, reserve = 32) {
  return Math.min(area.width * 0.94 / size.width, (area.height - reserve) / size.height);
}

// below = 窓の直下に置く時間軸の高さ (間を含む)。窓と時間軸の塊を縦の中央に置き、時間軸は起き上がった窓の幅と下端に合わせる。
// onProgress(progress, { tilted }) は進みが変わるたびに (入口の実演が「傾きが 0 か」を知るため)
export function createRise(section, { reduced = false, below = 0, onProgress = null } = {}) {
  const windowEl = section.querySelector("[data-window]");
  const wallEl = section.querySelector("[data-wall]");
  const sticky = section.querySelector(".entry__sticky");
  const introEl = section.querySelector(".entry__intro");
  const railEl = below > 0 ? section.querySelector("[data-hero-timeline]") : null;
  let frame = null;
  let destroyed = false;
  let geo = null;
  let lastProgress = -1;

  // 大きさはスクロールでは変わらないので、読むのは最初と resize のときだけ (毎フレーム読むとレイアウトの確定を強制する)。
  // 進み具合の分母は sticky の高さから取る: iPhone ではスクロール中にバーが出入りして innerHeight が動く
  const measure = () => {
    const area = { width: sticky.clientWidth, height: sticky.clientHeight };
    const size = { width: windowEl.offsetWidth, height: windowEl.offsetHeight };
    // sticky が効いている距離のうち、起き上がりに使うのは sticky 1 枚分 (= 画面 1 枚分) まで。
    // 節が高ければ残りは「起き上がったまま止まる区間」になり、実演が画面に残る (Masa 2026-12-14、PC は節を 300vh に)
    const top = parseFloat(getComputedStyle(sticky).top) || 0;
    const pinned = section.offsetHeight - sticky.offsetHeight - top;
    geo = {
      travel: Math.max(1, Math.min(pinned, sticky.offsetHeight + top)),
      fit: fitScale(size, area, 32 + below),
      targetShift: area.height / 2 - below / 2 - (windowEl.offsetTop + size.height / 2),
      size,
      left: windowEl.offsetLeft,
      narrow: innerWidth <= 767,
    };
    lastProgress = -1;
  };
  const apply = () => {
    frame = null;
    if (destroyed) return;
    if (!geo) measure();
    const progress = Math.min(1, Math.max(0, -section.getBoundingClientRect().top / geo.travel));
    if (progress === lastProgress) return;
    lastProgress = progress;
    const state = reduced ? { tilt: 0, scale: 1, wallFade: 0 } : riseState(progress);
    const eased = (state.scale - 0.78) / 0.46;
    const scale = reduced ? 1 : 0.78 + (geo.fit - 0.78) * eased;
    windowEl.style.setProperty("--entry-tilt", `${reduced || geo.narrow ? 0 : state.tilt}deg`);
    windowEl.style.setProperty("--entry-scale", scale);
    windowEl.style.setProperty("--entry-shift", `${reduced ? 0 : geo.targetShift * eased}px`);
    // section に変数を書くと配下 (壁のカード約 500 要素) のスタイルを毎フレーム計算し直すので、当の要素に直接書く
    if (introEl) introEl.style.opacity = reduced ? 1 : Math.max(0, 1 - progress * 2);
    wallEl.style.opacity = 1 - state.wallFade;
    windowEl.classList.toggle("is-risen", progress === 1);
    if (railEl) {
      // 時間軸は起き上がった窓の幅で、窓の下端の直下 (傾いている間は隠す)。reduced は流れのまま窓の下。
      // 狭い幅は傾けないので最初から出す (実演は傾いていなければ動くので、操作も出しておく。Astra 2026-12-11)
      const shown = reduced || geo.narrow || progress === 1;
      railEl.classList.toggle("is-shown", shown);
      // 時間軸は窓と同じ親の中の絶対配置 (流れに場所を取らない)。窓の中心から幅と下端を出す
      const shift = reduced ? 0 : geo.targetShift * eased;
      const width = geo.size.width * scale;
      const bottom = windowEl.offsetTop + geo.size.height / 2 + shift + geo.size.height * scale / 2;
      railEl.style.width = `${width}px`;
      railEl.style.transform = `translate(${geo.left + (geo.size.width - width) / 2}px, ${bottom}px)`;
    }
    onProgress?.(progress, { tilted: !(reduced || geo.narrow) && progress < 1 });
    section.dataset.riseProgress = String(Math.round(progress * 1000) / 1000);
  };
  const schedule = () => {
    if (!destroyed && frame === null) frame = requestAnimationFrame(apply);
  };
  const remeasure = () => { geo = null; schedule(); };
  apply();
  // reduced でも大きさが変われば測り直す (時間軸の幅と位置は窓から出すので)。スクロールには付いていかない
  addEventListener("resize", remeasure);
  addEventListener("pageshow", remeasure);
  addEventListener("load", remeasure, { once: true });
  if (!reduced) {
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("hashchange", schedule);
  }

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      removeEventListener("scroll", schedule);
      removeEventListener("resize", remeasure);
      removeEventListener("hashchange", schedule);
      removeEventListener("pageshow", remeasure);
      removeEventListener("load", remeasure);
    },
  };
}
