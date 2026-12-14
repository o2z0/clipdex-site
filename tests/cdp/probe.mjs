import { openPage, sleep, deadline } from "./kit.mjs";
import { riseState } from "../../assets/lp/rise.js";
import { TARGET } from "../../assets/lp/hero/script-mas.js";
import { TARGET_FULL } from "../../assets/lp/hero/script-full.js";
import { FEATURES_MAS } from "../../assets/lp/features/script-mas.js";
import { FEATURES_FULL } from "../../assets/lp/features/script-full.js";
// 4 ページの全項目で 482 秒 (2026-12-11、入口の実演の検査を足したあと)。既定の 10 分では 8 割を超えるので 15 分に
deadline(15 * 60 * 1000, "probe");

const usage = "Usage: node tests/cdp/probe.mjs <base-url> [--only <name>] [--pages / /full/ …]";
const expectedEdition = new Map([
  ["/", "store"],
  ["/en/", "store"],
  ["/full/", "full"],
  ["/en/full/", "full"],
]);
const STORE_PAGES = new Set(["/", "/en/"]);
const RAF_COUNT = `(() => {
  let count = 0;
  const original = requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => original((time) => { count++; callback(time); });
  window.__rafCount = () => count;
})();`;
const FRAME_TIMES = `(() => {
  window.__rafTimes = [];
  const original = requestAnimationFrame.bind(window);
  let last = -1;
  window.requestAnimationFrame = (callback) => original((time) => {
    if (time !== last) { window.__rafTimes.push(time); last = time; }
    callback(time);
  });
})();`;

async function visit(base, path, options, inspect) {
  const page = await openPage({ url: new URL(path, base).href, ...options });
  try {
    await page.idle();
    return await inspect(page);
  } finally {
    page.close();
  }
}

const errorsOf = (page) => page.errors.length ? `console error ${page.errors.length}: ${page.errors.join(" | ")}` : "";

function parseArgs(args) {
  const [base, ...rest] = args;
  if (!base) throw new Error(usage);
  let only = null;
  let pages = null;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--only") {
      only = rest[++i];
      if (!only || only.startsWith("--")) throw new Error("--only に検査名が必要");
    } else if (arg === "--pages") {
      pages = [];
      while (rest[i + 1] && !rest[i + 1].startsWith("--")) pages.push(rest[++i]);
      if (!pages.length) throw new Error("--pages にパスが必要");
    } else {
      throw new Error(`不明な引数: ${arg}`);
    }
  }
  return { base: new URL(base), only, pages: pages ?? ["/"] };
}

async function boot(base, path) {
  const expected = expectedEdition.get(path);
  if (!expected) throw new Error(`edition の期待値が未定義: ${path}`);
  const page = await openPage({ url: new URL(path, base).href });
  try {
    await page.idle();
    const edition = await page.ev("document.documentElement.dataset.edition");
    const reasons = [];
    if (page.errors.length) reasons.push(`console error ${page.errors.length}: ${page.errors.join(" | ")}`);
    if (edition !== expected) reasons.push(`edition=${JSON.stringify(edition)} expected=${expected}`);
    return reasons.join("; ");
  } finally {
    page.close();
  }
}

async function widths(base, path) {
  const failures = [];
  for (const width of [1280, 900, 375]) {
    const result = await visit(base, path, { width, height: 900 }, async (page) => ({
      overflow: await page.ev("document.documentElement.scrollWidth - document.documentElement.clientWidth"),
      header: width === 375 ? await page.ev(`(() => {
        const row = document.querySelector('header .navrow');
        const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, mid: r.top + r.height / 2, height: r.height }; };
        return { row: box(row), items: [row.querySelector('.brand'), ...row.querySelectorAll('.navlinks > :not(.navlink--wide):not(.nav-sep)')].map(box), wideHidden: [...row.querySelectorAll('.navlink--wide')].every((el) => el.getBoundingClientRect().height === 0) };
      })()`) : null,
      errors: errorsOf(page),
    }));
    if (result.overflow !== 0) failures.push(`${width}px overflow=${result.overflow}`);
    if (result.header) {
      const { row, items, wideHidden } = result.header;
      // 狭幅では「価格」「購入」(.navlink--wide) を出さない (縦に折れるのを避ける、Masa 2026-11-12)。それ以外は全部 1 行に見えていること
      if (!wideHidden) failures.push(`${width}px 価格・購入が狭幅で出ている`);
      if (items.some((item) => item.height > 40 || Math.abs(item.mid - row.mid) > 3 || item.left < row.left - 1 || item.right > row.right + 1)) failures.push(`${width}px header=${JSON.stringify(result.header)}`);
    }
    if (result.errors) failures.push(`${width}px ${result.errors}`);
  }
  return failures.join("; ");
}

async function fit(base, path) {
  const failures = [];
  for (const [width, height] of [[1280, 800], [1440, 900], [900, 800]]) {
    const result = await visit(base, path, { width, height }, async (page) => {
      const end = await page.ev(`(() => {
        const entry = document.querySelector('[data-rise]');
        return entry.getBoundingClientRect().top + scrollY + entry.offsetHeight - innerHeight;
      })()`);
      await page.scrollTo(end, { io: false });
      await sleep(100);
      return {
        state: await page.ev(`(() => {
          const el = document.querySelector('[data-window]');
          const rect = el.getBoundingClientRect();
          const header = document.querySelector('header').getBoundingClientRect().height;
          const style = getComputedStyle(el);
          return { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom,
            width: rect.width, height: rect.height, header,
            progress: Number(document.querySelector('[data-rise]').dataset.riseProgress),
            border: style.borderTopColor, shadow: style.boxShadow,
            rail: document.querySelector('[data-hero-timeline]')?.getBoundingClientRect().bottom ?? null };
        })()`),
        errors: errorsOf(page),
      };
    });
    const s = result.state;
    const tolerance = 1;
    if (s.progress < 0.99 || s.x < -tolerance || s.right > width + tolerance ||
        s.y < s.header - tolerance || s.bottom > height + tolerance ||
        s.width > width * 0.94 + tolerance || s.height > height - s.header - 32 + tolerance) {
      failures.push(`${width}x${height} 窓=${JSON.stringify(s)}`);
    }
    if (s.rail !== null && (s.rail > height + tolerance || s.rail < s.bottom)) failures.push(`${width}x${height} 時間軸が窓の下に収まらない bottom=${s.rail}`);
    if (result.errors) failures.push(`${width}x${height} ${result.errors}`);
  }
  return failures.join("; ");
}

async function reduced(base, path) {
  return visit(base, path, { reduced: true, initScript: RAF_COUNT }, async (page) => {
    // load のあと rise.js が 1 回だけ測り直す (rAF 1 回)。idle の直後だとこれが 3 秒の窓に入ることがあるので、
    // load と、その 1 フレームが済んでから数え始める (FEATURES を足して load が遅れ、/en/ で 10 回に 4 回入った。2026-12-14)
    await page.run(`await until(() => document.readyState === 'complete', 3000, 'load'); return true;`);
    await sleep(100);
    const before = await page.ev(`({
      wall: document.querySelector('.wall__track')?.style.transform ?? '',
      count: window.__rafCount(),
    })`);
    await sleep(3000);
    const after = await page.ev(`(() => {
      const windowEl = document.querySelector('[data-window]');
      return {
        wall: document.querySelector('.wall__track')?.style.transform ?? '',
        tilt: parseFloat(windowEl?.style.getPropertyValue('--entry-tilt')),
        transform: windowEl ? getComputedStyle(windowEl).transform : '',
        videos: [...document.querySelectorAll('video')].map(v => ({ paused: v.paused, time: v.currentTime })),
        headings: [...document.querySelectorAll('section h1, section h2')].map(h => ({ text: h.textContent.trim().slice(0, 30), height: h.getBoundingClientRect().height, opacity: getComputedStyle(h).opacity })),
        count: window.__rafCount(),
        hero: windowEl?.querySelector('[data-hero]') ? { scene: windowEl.dataset.scene ?? null, rail: document.querySelector('[data-hero-timeline]')?.classList.contains('is-shown') ?? false } : null,
      };
    })()`);
    const failures = [];
    if (before.wall !== after.wall) failures.push("壁の transform が変化");
    if (after.tilt !== 0 || after.transform !== "none") failures.push(`窓が静止しない tilt=${after.tilt} transform=${after.transform}`);
    if (after.videos.some((v) => !v.paused || v.time !== 0)) failures.push(`video=${JSON.stringify(after.videos)}`);
    if (after.count !== before.count) failures.push(`rAF=${after.count - before.count}/3s`);
    if (after.hero && (after.hero.scene !== "still" || !after.hero.rail)) failures.push(`実演が止めた場面でない ${JSON.stringify(after.hero)}`);
    if (after.headings.some((h) => h.height <= 0 || h.opacity !== "1")) failures.push(`見出し=${JSON.stringify(after.headings.filter((h) => h.height <= 0 || h.opacity !== "1"))}`);
    if (after.hero) {
      // 時間軸は見える所までスクロールすれば押せる (sticky の外に出て押せなかった, Astra 2026-12-11)。
      // 自分では動かず、章を押せばその章の絵になり、押したあとは動く (利用者が選んだ再生)
      const ui = await page.ev(`(async () => {
        const rail = document.querySelector('[data-hero-timeline]');
        rail.scrollIntoView({ block: 'center' });
        await new Promise((r) => setTimeout(r, 200));
        const hit = (el) => { const b = el.getBoundingClientRect(); const h = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return h === el || el.contains(h); };
        const toggle = rail.querySelector('.puppet-timeline__toggle');
        const labels = [...rail.querySelectorAll('.puppet-timeline__label')];
        const scrub = rail.querySelector('.puppet-timeline__scrub');
        const res = { toggle: hit(toggle), label: hit(labels[1]), playing: toggle.getAttribute('aria-label') };
        labels[1].click();
        await new Promise((r) => setTimeout(r, 300));
        res.scene = document.querySelector('[data-window]').dataset.scene;
        const t1 = Number(scrub.value);
        await new Promise((r) => setTimeout(r, 1000));
        res.advanced = Number(scrub.value) - t1;
        toggle.click();
        return res;
      })()`);
      const expectScene = STORE_PAGES.has(path) ? "summon" : "stack";
      if (!ui.toggle || !ui.label) failures.push(`時間軸が押せない ${JSON.stringify(ui)}`);
      if (/一時停止|Pause/.test(ui.playing)) failures.push(`reduced なのに再生している ${JSON.stringify(ui)}`);
      if (ui.scene !== expectScene || !(ui.advanced > 0.5)) failures.push(`章を押しても絵が変わらない・動かない ${JSON.stringify(ui)} (期待 ${expectScene})`);
    }
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

async function idle(base, path) {
  return visit(base, path, { initScript: RAF_COUNT }, async (page) => {
    const failures = [];
    // 入口と FEATURES の 2 つの実演がどちらも画面の外 (FEATURES の節の下端より 100px 下) で測る
    const end = await page.ev("(() => { const s = document.querySelector('[data-features]').closest('section'); return s.getBoundingClientRect().bottom + scrollY + 100; })()");
    await page.scrollTo(end);
    const offscreen = await page.ev("window.__rafCount()");
    await sleep(1000);
    const offscreenAfter = await page.ev("window.__rafCount()");
    if (offscreenAfter !== offscreen) failures.push(`画面外 rAF=${offscreenAfter - offscreen}`);

    await page.scrollTo(0);
    await sleep(100);
    await page.ev(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__probeHidden || false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__probeHidden ? 'hidden' : 'visible' }); window.__probeHidden = true; document.dispatchEvent(new Event('visibilitychange'));`);
    const hidden = await page.ev("window.__rafCount()");
    await sleep(1000);
    const hiddenAfter = await page.ev("window.__rafCount()");
    if (hiddenAfter !== hidden) failures.push(`hidden rAF=${hiddenAfter - hidden}`);
    await page.ev(`window.__probeHidden = false; document.dispatchEvent(new Event('visibilitychange'));`);
    const visible = await page.ev("window.__rafCount()");
    await sleep(1000);
    const visibleAfter = await page.ev("window.__rafCount()");
    if (visibleAfter <= visible) failures.push("visible で rAF が再開しない");
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

async function reloadMid(base, path) {
  const failures = [];
  const url = new URL(path, base);
  const page = await openPage({ url: url.href });
  let hashes;
  try {
    await page.idle();
    hashes = await page.ev(`(() => {
      const ids = new Set([...document.querySelectorAll('section[id]')].map(el => el.id));
      for (const a of document.querySelectorAll('a[href^="#"]')) {
        const id = decodeURIComponent(a.getAttribute('href').slice(1));
        if (id && id !== 'top' && document.getElementById(id)) ids.add(id);
      }
      return [...ids];
    })()`);
    // 入口はヘッダーの下から始まるので、文書の先頭ではなく入口の先頭から測った、起き上がりの 60% の位置へ。
    // 起き上がりに使う距離は sticky 1 枚分で、PC は節の残りが止まる区間 (rise.js の travel、Masa 2026-12-14)
    const target = await page.ev(`(() => {
      const entry = document.querySelector('[data-rise]'), s = entry.querySelector('.entry__sticky');
      const top = entry.getBoundingClientRect().top + scrollY;
      const stickyTop = parseFloat(getComputedStyle(s).top) || 0;
      const rise = Math.min(entry.offsetHeight - s.offsetHeight - stickyTop, s.offsetHeight + stickyTop);
      return top + rise * 0.6;
    })()`);
    await page.scrollTo(target, { io: false });
    await sleep(100);
    await page.send("Page.reload", { ignoreCache: true });
    await sleep(150);
    await page.idle();
    await page.run(`await until(() => {
      const p = Number(document.querySelector('[data-rise]')?.dataset.riseProgress);
      return p > 0.55 && p < 0.65;
    }, 3000, 'reload 中間位置'); return true;`);
    const mid = await page.ev(`(() => ({
      progress: Number(document.querySelector('[data-rise]').dataset.riseProgress),
      tilt: parseFloat(document.querySelector('[data-window]').style.getPropertyValue('--entry-tilt')),
    }))()`);
    const expected = riseState(0.6).tilt;
    if (Math.abs(mid.progress - 0.6) > 0.05) failures.push(`reload progress=${mid.progress}`);
    if (Math.abs(mid.tilt - expected) > 1) failures.push(`reload tilt=${mid.tilt} expected=${expected.toFixed(2)}`);
    if (page.errors.length) failures.push(errorsOf(page));
  } finally {
    page.close();
  }
  for (const id of hashes) {
    const hashUrl = new URL(url);
    hashUrl.hash = id;
    const result = await visit(base, hashUrl.pathname + hashUrl.hash, {}, async (hashPage) => ({
      ready: await hashPage.run(`await until(() => {
        const target = document.getElementById(${JSON.stringify(id)});
        const rect = target?.getBoundingClientRect();
        return !!rect && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight &&
          Number(document.querySelector('[data-rise]')?.dataset.riseProgress) >= 0.99;
      }, 4000, 'hash 着地'); return true;`),
      state: await hashPage.ev(`(() => {
        const target = document.getElementById(${JSON.stringify(id)});
        const rect = target?.getBoundingClientRect();
        return { height: rect?.height ?? 0, inView: !!rect && rect.bottom > 0 && rect.top < innerHeight,
          progress: Number(document.querySelector('[data-rise]').dataset.riseProgress),
          tilt: parseFloat(document.querySelector('[data-window]').style.getPropertyValue('--entry-tilt')) };
      })()`),
      errors: errorsOf(hashPage),
    }));
    if (!result.state.inView || result.state.height <= 0) failures.push(`#${id} 着地先が不可視`);
    if (result.state.progress < 0.99 || Math.abs(result.state.tilt) > 1) failures.push(`#${id} 入口が終端でない ${JSON.stringify(result.state)}`);
    if (result.errors) failures.push(`#${id} ${result.errors}`);
  }
  return failures.join("; ");
}

async function nojs(base, path) {
  const page = await openPage();
  try {
    await page.send("Emulation.setScriptExecutionDisabled", { value: true });
    await page.send("Page.navigate", { url: new URL(path, base).href });
    await sleep(150);
    await page.idle();
    const state = await page.ev(`(() => {
      const h = document.querySelector('.entry h1');
      const lede = document.querySelector('.entry .lede');
      const image = document.querySelector('.window__fallback');
      return { js: document.documentElement.classList.contains('js'),
        h: h?.getBoundingClientRect().height ?? 0,
        lede: lede?.getBoundingClientRect().height ?? 0,
        image: !!image && image.complete && image.naturalWidth > 0 && image.getBoundingClientRect().height > 0 && getComputedStyle(image).display !== 'none' };
    })()`);
    const failures = [];
    if (state.js || state.h <= 0 || state.lede <= 0 || !state.image) failures.push(JSON.stringify(state));
    // FEATURES: 全部の章の説明が見出しつきで縦に並び、実演の代わりの静止画が読めている
    const count = featureChapters(path).length;
    const bodies = await page.ev(`[...document.querySelectorAll('.features__info .pill-body')].map(el => ({ height: el.getBoundingClientRect().height, name: el.querySelector('.features__name')?.getBoundingClientRect().height ?? 0 }))`);
    if (bodies.length !== count || bodies.some((b) => b.height <= 0 || b.name <= 0)) failures.push(`説明文=${JSON.stringify(bodies)} expected=${count}`);
    await page.ev(`document.querySelector('.features__fallback').scrollIntoView({ block: 'center', behavior: 'instant' })`);
    await sleep(100);
    await page.idle();
    const still = await page.ev(`(() => {
      const img = document.querySelector('.features__fallback');
      return { complete: img.complete, width: img.naturalWidth, height: img.getBoundingClientRect().height,
        rail: document.querySelector('.features__rail').getBoundingClientRect().height };
    })()`);
    if (!still.complete || still.width <= 0 || still.height <= 0) failures.push(`静止画=${JSON.stringify(still)}`);
    if (still.rail !== 0) failures.push(`JS なしで時間軸の場所が残っている ${still.rail}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  } finally {
    page.close();
  }
}

// 幅を変える: 横あふれ 0、実演と時間軸が節の中に収まる (FEATURES 版の詳しい検査は Task 7)
async function resize(base, path) {
  const page = await openPage({ url: new URL(path, base).href, width: 1280, height: 800 });
  try {
    await page.idle();
    await showFeatures(page);
    const failures = [];
    for (const width of [1280, 900, 375]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: width < 768, screenWidth: width, screenHeight: 800 });
      await sleep(250);
      const state = await page.ev(`(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right }; };
        const section = document.querySelector('[data-features]').closest('section');
        return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          section: box(section), demo: box(document.querySelector('[data-features]')), rail: box(document.querySelector('.features__rail')) };
      })()`);
      const inside = (r) => r.left >= state.section.left - 1 && r.right <= state.section.right + 1;
      if (state.overflow !== 0 || !inside(state.demo) || !inside(state.rail)) failures.push(`${width}px ${JSON.stringify(state)}`);
    }
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  } finally { page.close(); }
}

async function storeFacts(base, path) {
  if (!STORE_PAGES.has(path)) return "";
  return visit(base, path, {}, async (page) => {
    const text = await page.ev("document.querySelector('.entry').textContent + document.querySelector('.stage').textContent");
    const forbidden = ["自動ペースト", "Paste Stack", "ペースト記録", "アクセシビリティ", "貼り付けます", "Auto-paste", "Paste Records", "Accessibility", "it’s pasted", "it's pasted"];
    const found = forbidden.filter((word) => text.includes(word));
    return found.length ? `App Store 版に ${found.join(" / ")} が混入` : errorsOf(page);
  });
}

// トップだけ: 浮かぶ「フル版」案内が、入口では出ず・入口を過ぎると出て・帯 / 最後の CTA で引っ込み・× で閉じたら出ない
async function nudge(base, path) {
  if (!STORE_PAGES.has(path)) return "";
  return visit(base, path, {}, async (page) => {
    const failures = [];
    const at = async (label, expr, want) => {
      const y = await page.ev(expr);
      await page.scrollTo(y, { io: false });
      await sleep(600);
      const on = await page.ev("document.getElementById('full-nudge').classList.contains('is-on')");
      if (on !== want) failures.push(`${label} is-on=${on} 期待=${want}`);
    };
    await at("入口", "0", false);
    await at("プライバシー", "document.getElementById('privacy').getBoundingClientRect().top + scrollY + 300", true);
    await at("帯", "document.getElementById('full-band').getBoundingClientRect().top + scrollY - 200", false);
    await at("最後の CTA", "document.getElementById('download').getBoundingClientRect().top + scrollY - 200", false);
    await at("プライバシー (戻り)", "document.getElementById('privacy').getBoundingClientRect().top + scrollY + 300", true);
    await page.ev("document.querySelector('#full-nudge button').click()");
    await sleep(300);
    if (await page.ev("document.getElementById('full-nudge').classList.contains('is-on')")) failures.push("× のあとも出ている");
    const errors = errorsOf(page);
    if (errors) failures.push(errors);
    return failures.join("; ");
  });
}

function frameStats(times) {
  const intervals = times.slice(1).map((time, index) => time - times[index]).sort((a, b) => a - b);
  return {
    frames: times.length,
    p95: intervals.length ? intervals[Math.ceil(intervals.length * 0.95) - 1] : Infinity,
    over25: intervals.filter((ms) => ms > 25).length,
  };
}

async function traceEvents(page, stream) {
  let data = "";
  for (;;) {
    const reply = await page.send("IO.read", { handle: stream, size: 1024 * 1024 });
    if (reply.error) throw new Error(`trace read: ${reply.error.message}`);
    const part = reply.result;
    data += part.base64Encoded ? Buffer.from(part.data, "base64").toString("utf8") : part.data;
    if (part.eof) break;
  }
  await page.send("IO.close", { handle: stream });
  return JSON.parse(data).traceEvents ?? [];
}

// 入口の実演 ([data-hero] のあるページだけ)。傾いている間は puppet を作らないので、先に入口を起き上がりきるまでスクロールしてから測る
async function riseToEnd(page) {
  const end = await page.ev(`(() => {
    const entry = document.querySelector('[data-rise]');
    return entry.getBoundingClientRect().top + scrollY + entry.offsetHeight - innerHeight;
  })()`);
  await page.scrollTo(end, { io: false });
  await page.run(`await until(() => document.querySelector('[data-hero-timeline]')?.classList.contains('is-shown') &&
    !document.querySelector('[data-hero-timeline] .puppet-timeline__toggle')?.disabled, 3000, '時間軸'); return true;`);
}

async function pressKey(page, name) {
  const keys = {
    Tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
    Home: { key: "Home", code: "Home", windowsVirtualKeyCode: 36 },
    End: { key: "End", code: "End", windowsVirtualKeyCode: 35 },
    ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 },
  };
  const key = keys[name];
  const down = await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...key });
  const up = await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  if (down.error || up.error) throw new Error(`key ${name}: ${down.error?.message ?? up.error?.message}`);
}

const HERO_STATE = `(() => {
  const fig = document.querySelector('[data-window]');
  const scrub = document.querySelector('[data-hero-timeline] .puppet-timeline__scrub');
  const cursor = fig.querySelector('.hero-stage > :last-child');
  return { scene: fig.dataset.scene ?? null, time: Number(scrub?.value), max: Number(scrub?.max),
    cursor: cursor ? getComputedStyle(cursor).transform : null,
    focus: document.activeElement?.className ?? '',
    bands: document.querySelectorAll('[data-hero-timeline] .puppet-timeline__band').length,
    stack: !!fig.querySelector('[data-demo="stack"]'),
    toggle: document.querySelector('[data-hero-timeline] .puppet-timeline__toggle')?.getAttribute('aria-label') };
})()`;

// 版ごとの実演: 章の数、ラベルを押したときの場面 [章の番号, 場面]、最後の場面、台本の的
const HERO = {
  mas: { bands: 5, labels: [[2, "paste"], [3, "search"], [0, "copy"]], end: "report", targets: TARGET, stack: false },
  full: { bands: 3, labels: [[1, "stack"], [2, "archive"], [0, "autopaste"]], end: "archive", targets: TARGET_FULL, stack: true },
};

// 実演を止めて、つまみ経由で時刻 x へ (range が step に丸めた値で seek する = 同じ x なら毎回同じ時刻)
const HERO_SEEK = (x) => `(async () => {
  const toggle = document.querySelector('[data-hero-timeline] .puppet-timeline__toggle');
  const scrub = document.querySelector('[data-hero-timeline] .puppet-timeline__scrub');
  if (/一時停止|Pause/.test(toggle.getAttribute('aria-label'))) toggle.click();
  scrub.value = String(${x});
  scrub.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 300));
  return true;
})()`;

// 戻る: 途中の場面で止めて別ページへ行き、戻った直後の絵 (場面とカーソル) が正しい。
// 正解は別のページで同じ時刻へ 2 回 seek した絵 (2 回目は DOM が揃った状態で測るので、古い DOM の影響を受けない)。
// bfcache で戻れば止めた時刻のまま正解と同じ。読み直しなら、戻った直後の時刻で同じように引いた正解と同じ
const PAUSE_NOW = `(async () => {
  const toggle = document.querySelector('[data-hero-timeline] .puppet-timeline__toggle');
  if (/一時停止|Pause/.test(toggle.getAttribute('aria-label'))) toggle.click();
  await new Promise((r) => setTimeout(r, 200));
  return true;
})()`;
async function heroTruth(base, path, x) {
  return visit(base, path, {}, async (page) => {
    await riseToEnd(page);
    await page.ev(HERO_SEEK(x));
    await page.ev(HERO_SEEK(x));
    return page.ev(HERO_STATE);
  });
}
async function heroBack(base, path) {
  const failures = [];
  const url = new URL(path, base);
  const page = await openPage({ url: url.href,
    initScript: `addEventListener('pageshow', (e) => { window.__probePersisted = e.persisted; });` });
  let before, after, persisted;
  try {
    await page.idle();
    await riseToEnd(page);
    const max = await page.ev(`Number(document.querySelector('[data-hero-timeline] .puppet-timeline__scrub').max)`);
    await page.ev(HERO_SEEK(max * 0.55));
    before = await page.ev(HERO_STATE);
    await page.send("Page.navigate", { url: new URL("/privacy/", base).href });
    await sleep(800);
    await page.idle();
    await page.ev(`history.back()`);
    await sleep(800);
    await page.idle();
    persisted = await page.ev(`window.__probePersisted === true`);
    if (process.env.PROBE_VERBOSE) console.log(`hero-back ${path}: ${persisted ? "bfcache" : "読み直し"}`);
    if (!persisted) { await riseToEnd(page); await page.ev(PAUSE_NOW); }
    after = await page.ev(HERO_STATE);   // 戻った直後 (seek し直さない)
    if (page.errors.length) failures.push(errorsOf(page));
  } finally {
    page.close();
  }
  if (persisted && Math.abs(after.time - before.time) > 1e-6) failures.push(`bfcache で時刻が変わった ${before.time}→${after.time}`);
  const truth = await heroTruth(base, path, after.time);
  if (after.scene !== truth.scene || after.cursor !== truth.cursor) {
    failures.push(`戻った直後の絵 (${persisted ? "bfcache" : "読み直し"}) ${JSON.stringify({ after, truth })}`);
  }
  return failures.join("; ");
}

// 飛ばしても同じ絵: 後ろから・飛び飛びに seek した 1 回目の絵 (場面とカーソル) が、同じ時刻へもう一度 seek した絵と同じ。
// 1 回目は前の時刻の DOM が残った状態で行き先を測るので、絵を描く前に測ると古い位置を指したまま止まる (Astra 2026-12-11 の指摘)
async function heroSeek(base, path) {
  return visit(base, path, {}, async (page) => {
    const failures = [];
    await riseToEnd(page);
    const max = await page.ev(`Number(document.querySelector('[data-hero-timeline] .puppet-timeline__scrub').max)`);
    const times = [];
    for (let t = max; t >= 0; t -= 0.5) times.push(Number(t.toFixed(3)));   // 後ろから
    for (let i = 0; i < 12; i++) times.push(Number(((i * 7.3) % max).toFixed(3)));   // 飛び飛び
    const bad = [];
    for (const t of times) {
      await page.ev(HERO_SEEK(t));
      const first = await page.ev(HERO_STATE);
      await page.ev(HERO_SEEK(t));
      const again = await page.ev(HERO_STATE);
      if (first.scene !== again.scene || first.cursor !== again.cursor) bad.push(`t=${t} ${first.cursor} → ${again.cursor}`);
    }
    if (bad.length) failures.push(`seek の 1 回目の絵が違う ${bad.length} 件: ${bad.slice(0, 4).join(" / ")}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// 時間軸と再生の条件が揃う: 動いているなら時間軸が出ている。デスクトップで少し上へ戻る (窓が傾く) と止まって時間軸が隠れ、
// 下まで戻ると続きから動く。狭い幅 (傾けない) は最初から時間軸が出ている (Astra 2026-12-11)
async function heroRail(base, path) {
  const failures = [];
  const T = `Number(document.querySelector('[data-hero-timeline] .puppet-timeline__scrub').value)`;
  const RAIL = `document.querySelector('[data-hero-timeline]').classList.contains('is-shown')`;
  await visit(base, path, {}, async (page) => {
    await riseToEnd(page);
    await sleep(600);
    const a = await page.ev(T); await sleep(500); const b = await page.ev(T);
    if (!(b > a)) failures.push(`起き上がっても動かない ${a}→${b}`);
    // PC は起き上がった後に止まる区間がある (Masa 2026-12-14): 起き上がりに使う距離は sticky 1 枚分 (rise.js の travel)、
    // 節はそれより画面 1 枚分ほど長い。区間の入口で起き上がり切り、終わりの手前でも窓が画面に貼り付いている
    // (riseToEnd は節の 1px の境界線の分だけ区間の外に出るので、終わりは 2px 手前で測る)
    const hold = await page.ev(`(() => {
      const e = document.querySelector('[data-rise]'), s = e.querySelector('.entry__sticky');
      const top = parseFloat(getComputedStyle(s).top) || 0;
      const pinned = e.offsetHeight - s.offsetHeight - top;
      return { pinned, rise: Math.min(pinned, s.offsetHeight + top), top, start: e.getBoundingClientRect().top + scrollY };
    })()`);
    if (!(hold.pinned - hold.rise > hold.rise * 0.8)) failures.push(`止まる区間が短い pinned=${hold.pinned} rise=${hold.rise}`);
    const HELD = `({ p: Number(document.querySelector('[data-rise]').dataset.riseProgress),
      risen: document.querySelector('[data-window]').classList.contains('is-risen'),
      stickyTop: document.querySelector('.entry__sticky').getBoundingClientRect().top })`;
    for (const [name, y] of [["入口", hold.start + hold.rise], ["終わり", hold.start + hold.pinned - 2]]) {
      await page.scrollTo(y, { io: false });
      await sleep(300);
      const h = await page.ev(HELD);
      if (h.p !== 1 || !h.risen || Math.abs(h.stickyTop - hold.top) > 1) failures.push(`止まる区間の${name}で起き上がったまま貼り付いていない ${JSON.stringify(h)}`);
    }
    const up = hold.start + hold.rise * 0.7;
    await page.scrollTo(up, { io: false });
    await sleep(400);
    const c = await page.ev(T); await sleep(1000); const d = await page.ev(T);
    const railUp = await page.ev(RAIL);
    if (d !== c) failures.push(`傾いたのに動いている ${c}→${d}`);
    if (railUp) failures.push("傾いたのに時間軸が出ている");
    await riseToEnd(page);
    await sleep(400);
    const e = await page.ev(T); await sleep(800); const f = await page.ev(T);
    if (!(f > e) || Math.abs(e - d) > 0.6) failures.push(`起き上がり直して続きから動かない ${d}→${e}→${f}`);
    if (page.errors.length) failures.push(errorsOf(page));
  });
  await visit(base, path, { width: 390, height: 844 }, async (page) => {
    const top = await page.ev(`(() => { const e = document.querySelector('[data-window]'); return e.getBoundingClientRect().top + scrollY - 200; })()`);
    await page.scrollTo(top, { io: false });
    await sleep(1500);
    const a = await page.ev(T); await sleep(700); const b = await page.ev(T);
    const rail = await page.ev(RAIL);
    if (b > a && !rail) failures.push(`狭い幅: 動いているのに時間軸が隠れている ${a}→${b}`);
    if (!(b > a)) failures.push(`狭い幅: 窓が見えているのに動かない ${a}→${b}`);
    if (page.errors.length) failures.push(errorsOf(page));
  });
  return failures.join("; ");
}

// タブ裏: 再生中に隠して 2 秒待っても時刻が進まず、戻すと続きから再生する (隠れていた分を一気に飛ばさない)
async function heroHidden(base, path) {
  return visit(base, path, {}, async (page) => {
    const failures = [];
    await riseToEnd(page);
    await sleep(500);
    const time = () => page.ev(`Number(document.querySelector('[data-hero-timeline] .puppet-timeline__scrub').value)`);
    // 隠す前に動いていること (止まったまま始まる回帰でも「隠している間は進まない」は通ってしまう)
    const t0 = await time(); await sleep(600); const t0b = await time();
    if (!(t0b > t0 + 0.3)) failures.push(`隠す前に動いていない ${t0}→${t0b}`);
    await page.ev(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__probeHidden || false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__probeHidden ? 'hidden' : 'visible' }); window.__probeHidden = true; document.dispatchEvent(new Event('visibilitychange'));`);
    await sleep(100);
    const t1 = await time();
    await sleep(2000);
    const t2 = await time();
    if (Math.abs(t2 - t1) > 0.05) failures.push(`タブ裏で時刻が進んだ ${t1.toFixed(3)} → ${t2.toFixed(3)}`);
    await page.ev(`window.__probeHidden = false; document.dispatchEvent(new Event('visibilitychange'));`);
    await sleep(1000);
    const t3 = await time();
    if (!(t3 > t2 + 0.3) || t3 - t2 > 1.6) failures.push(`戻したあと ${t2.toFixed(3)} → ${t3.toFixed(3)} (1 秒待ち)`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// 入口の窓の行の番号バッジ: App Store 版のページは 1.3 の公開まで 0 個、フル版は 1 個以上 (同じ部品がスクショでは出す)
async function heroBadges(base, path) {
  return visit(base, path, {}, async (page) => {
    const failures = [];
    await riseToEnd(page);
    const n = await page.ev(`document.querySelectorAll('.hero-stage .cdx-badge').length`);
    if (STORE_PAGES.has(path) ? n !== 0 : n < 1) failures.push(`番号バッジ ${n} 個 (${STORE_PAGES.has(path) ? "App Store 版は 0" : "フル版は 1 以上"})`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

async function hero(base, path) {
  const expect = HERO[STORE_PAGES.has(path) ? "mas" : "full"];
  const failures = [];
  await visit(base, path, {}, async (page) => {
    await riseToEnd(page);
    const booted = await page.ev(HERO_STATE);
    if (booted.bands !== expect.bands || !(booted.max > 5) || !booted.scene || booted.stack !== expect.stack) failures.push(`boot ${JSON.stringify(booted)}`);
    // 台本の的が全部 DOM にある (無いと track の的は黙って仮の点 guess に向かう)
    const missing = await page.ev(`(() => ${JSON.stringify(Object.values(expect.targets))}.filter((sel) => !document.querySelector('.hero-stage ' + sel)))()`);
    if (missing.length) failures.push(`台本の的が無い ${missing.join(" / ")}`);
    await sleep(600);
    const later = await page.ev(HERO_STATE);
    if (!(later.time > booted.time)) failures.push(`再生が進まない ${booted.time} → ${later.time}`);

    // 章のラベル: 押すとその場面
    for (const [index, scene] of expect.labels) {
      await page.ev(`document.querySelectorAll('[data-hero-timeline] .puppet-timeline__label')[${index}].click()`);
      const state = await page.ev(HERO_STATE);
      if (state.scene !== scene) failures.push(`章 ${index + 1} → ${state.scene} expected=${scene}`);
    }

    // キーボード: 最後のラベルから Tab でつまみへ、End / Home / ← で場面とカーソルが動く
    await page.ev(`document.querySelector('[data-hero-timeline] .puppet-timeline__toggle').click()`);   // 止める
    await page.ev(`[...document.querySelectorAll('[data-hero-timeline] .puppet-timeline__label')].at(-1).focus()`);
    await pressKey(page, "Tab");
    const focused = await page.ev(HERO_STATE);
    if (!focused.focus.includes("puppet-timeline__scrub")) failures.push(`Tab でつまみに来ない focus=${focused.focus}`);
    await pressKey(page, "End");
    const end = await page.ev(HERO_STATE);
    if (end.scene !== expect.end || Math.abs(end.time - end.max) > 1e-6) failures.push(`End → ${JSON.stringify(end)}`);
    await pressKey(page, "ArrowLeft");
    const left = await page.ev(HERO_STATE);
    if (!(left.time < end.time)) failures.push(`← で戻らない ${end.time} → ${left.time}`);
    await pressKey(page, "Home");
    const home = await page.ev(HERO_STATE);
    if (home.time !== 0 || home.cursor === end.cursor) failures.push(`Home → ${JSON.stringify(home)}`);
    if (page.errors.length) failures.push(errorsOf(page));
  });
  return failures.join("; ");
}

// ---- FEATURES の実演 (assets/lp/features/features.js) ----
const featureChapters = (path) => (STORE_PAGES.has(path) ? FEATURES_MAS : FEATURES_FULL).chapters;

// FEATURES の実演を画面の真ん中へ (入口は画面の外)
async function showFeatures(page) {
  const y = await page.ev(`(() => {
    const el = document.querySelector('[data-features]');
    const r = el.getBoundingClientRect();
    return r.top + scrollY - Math.max(0, (innerHeight - r.height) / 2);
  })()`);
  await page.scrollTo(y, { io: false });
  await sleep(300);
}

const FEATURES_STATE = `(() => {
  const rail = document.querySelector('.features__rail');
  const scrub = rail?.querySelector('.puppet-timeline__scrub');
  const active = [...document.querySelectorAll('.features__info .pill-body.is-active')];
  return { time: Number(scrub?.value), max: Number(scrub?.max),
    info: active.map((el) => el.id),
    shown: active.map((el) => getComputedStyle(el).visibility),
    toggle: rail?.querySelector('.puppet-timeline__toggle')?.getAttribute('aria-label') ?? null };
})()`;

// 説明の欄の読み上げ: 自動で章が替わるときは aria-live="off" (読まない)、利用者が章・つまみ・再生で替えたときは "polite"
const LIVE = `document.querySelector('.features__info').getAttribute('aria-live')`;
async function featuresLive(base, path) {
  const chapters = featureChapters(path);
  return visit(base, path, { width: 1440, height: 900 }, async (page) => {
    const failures = [];
    await showFeatures(page);
    const boot = await page.ev(`({ live: ${LIVE}, state: ${FEATURES_STATE} })`);
    if (boot.live !== "off") failures.push(`読み込み直後 (自動) の aria-live=${boot.live} 期待=off`);
    // 章のラベル (利用者) → polite
    await page.ev(`document.querySelectorAll('.features__rail .puppet-timeline__label')[2].click()`);
    await sleep(150);
    const byLabel = await page.ev(`({ live: ${LIVE}, state: ${FEATURES_STATE} })`);
    if (byLabel.state.info[0] !== chapters[2].info || byLabel.live !== "polite") failures.push(`章のラベル: ${JSON.stringify(byLabel)} 期待 ${chapters[2].info} / polite`);
    const start2 = byLabel.state.time;
    // つまみで 3 章目の頭の 1.5 秒前へ → 再生 (どちらも利用者)。そのあと時間で 3 章目に入る = 自動 → off
    await page.ev(`(async () => {
      const rail = document.querySelector('.features__rail');
      const toggle = rail.querySelector('.puppet-timeline__toggle');
      const scrub = rail.querySelector('.puppet-timeline__scrub');
      if (/一時停止|Pause/.test(toggle.getAttribute('aria-label'))) toggle.click();
      scrub.value = String(${start2} - 1.5);
      scrub.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 100));
      toggle.click();
      return true;
    })()`);
    await sleep(150);
    const byScrub = await page.ev(`({ live: ${LIVE}, state: ${FEATURES_STATE} })`);
    if (byScrub.state.info[0] !== chapters[1].info || byScrub.live !== "polite") failures.push(`つまみ: ${JSON.stringify(byScrub)} 期待 ${chapters[1].info} / polite`);
    const t0 = Date.now();
    let auto = null;
    while (Date.now() - t0 < 3000) {
      const s = await page.ev(`({ live: ${LIVE}, state: ${FEATURES_STATE} })`);
      if (s.state.info[0] === chapters[2].info) { auto = s; break; }
      await sleep(50);
    }
    if (!auto) failures.push(`3 秒以内に自動で ${chapters[2].info} に入らない`);
    else if (auto.live !== "off") failures.push(`自動の章替わりで aria-live=${auto.live} 期待=off`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// 浮かぶ案内 (nudge.js) が FEATURES の時間軸に重ならない: 時間軸が画面下を通る間は引っ込む (PC と 375 幅)
async function nudgeRail(base, path) {
  if (!STORE_PAGES.has(path)) return "";
  const failures = [];
  for (const [width, height] of [[1440, 900], [375, 812]]) {
    const result = await visit(base, path, { width, height }, async (page) => {
      const local = [];
      const railTop = await page.ev(`document.querySelector('.features__rail').getBoundingClientRect().top + scrollY`);
      const railH = await page.ev(`document.querySelector('.features__rail').getBoundingClientRect().height`);
      // 時間軸の下端を画面の下端から 0〜160px の所に置いていく (案内の高さ + 下の余白はおよそ 70px)
      // -60 = 時間軸がまだ画面の下の外。PC ではここで案内が出ている (= この検査が空振りでない) ことも見る。
      // 375 幅では時間軸が画面下に来る頃はまだ入口の判定 (入口の下端が画面の 40% より上) を過ぎていないので、元から出ない
      for (const above of [-60, 0, 20, 40, 60, 80, 100, 130, 160]) {
        await page.scrollTo(Math.max(0, railTop + railH - height + above), { io: false });
        await sleep(700);   // 案内の出入りの transition (.55s) が済むまで
        const s = await page.ev(`(() => {
          const n = document.getElementById('full-nudge'), r = document.querySelector('.features__rail').getBoundingClientRect();
          const b = n.getBoundingClientRect(), on = n.classList.contains('is-on') && getComputedStyle(n).visibility === 'visible';
          const hit = r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
          return { on, hit, rail: [Math.round(r.top), Math.round(r.bottom)], nudge: [Math.round(b.top), Math.round(b.bottom)] };
        })()`);
        if (s.on && s.hit) local.push(`${width}px 下から ${above}: 重なる ${JSON.stringify(s)}`);
        if (above === -60 && width >= 768 && !s.on) local.push(`${width}px 時間軸が画面の外でも案内が出ていない (検査が空振り) ${JSON.stringify(s)}`);
      }
      if (page.errors.length) local.push(errorsOf(page));
      return local.join("; ");
    });
    if (result) failures.push(result);
  }
  return failures.join("; ");
}

// 最後の章から 1 章目へ: 止まらずに戻り、説明の欄も 1 章目に戻る (Review Focus 2)
async function featuresLoop(base, path) {
  const chapters = featureChapters(path);
  const first = chapters[0].info, last = chapters.at(-1).info;
  return visit(base, path, { width: 1440, height: 900 }, async (page) => {
    const failures = [];
    await showFeatures(page);
    const booted = await page.ev(FEATURES_STATE);
    if (!(booted.max > 5)) return `時間軸が無い ${JSON.stringify(booted)}`;
    // 最後の章のラベル = その章の頭で再生
    await page.ev(`[...document.querySelectorAll('.features__rail .puppet-timeline__label')].at(-1).click()`);
    await sleep(300);
    const atLast = await page.ev(FEATURES_STATE);
    if (atLast.info.length !== 1 || atLast.info[0] !== last || atLast.shown[0] !== "visible") failures.push(`最後の章の説明が出ない ${JSON.stringify(atLast)} (期待 ${last})`);
    // つまみで終わりの 0.3 秒前へ (止めてから動かす) → 再生ボタン
    await page.ev(`(async () => {
      const rail = document.querySelector('.features__rail');
      const toggle = rail.querySelector('.puppet-timeline__toggle');
      const scrub = rail.querySelector('.puppet-timeline__scrub');
      if (/一時停止|Pause/.test(toggle.getAttribute('aria-label'))) toggle.click();
      scrub.value = String(Number(scrub.max) - 0.3);
      scrub.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 200));
      toggle.click();
      return true;
    })()`);
    const t0 = Date.now();
    let wrapped = null;
    while (Date.now() - t0 < 1200) {
      const s = await page.ev(FEATURES_STATE);
      if (s.time < 1.5 && s.info[0] === first) { wrapped = s; break; }
      await sleep(50);
    }
    if (!wrapped) failures.push(`1.2 秒以内に 1 章目へ戻らない ${JSON.stringify(await page.ev(FEATURES_STATE))} (期待 ${first})`);
    else {
      if (wrapped.info.length !== 1 || wrapped.shown[0] !== "visible") failures.push(`1 章目の説明が出ない ${JSON.stringify(wrapped)}`);
      await sleep(500);
      const later = await page.ev(FEATURES_STATE);
      if (!(later.time > wrapped.time)) failures.push(`戻ったあと止まっている ${wrapped.time} → ${later.time}`);
    }
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

async function measureFrames(base, path, withoutWall) {
  let traceStream = null;
  const url = new URL(path, base);
  if (withoutWall) url.searchParams.set("nowall", "");
  const page = await openPage({
    width: 1440,
    height: 900,
    initScript: FRAME_TIMES,
    onEvent(event) { if (event.method === "Tracing.tracingComplete") traceStream = event.params.stream; },
  });
  try {
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false, screenWidth: 1440, screenHeight: 900 });
    await page.send("Page.navigate", { url: url.href });
    await sleep(150);
    await page.idle();
    const entry = await page.ev(`(() => {
      const root = document.querySelector('[data-rise]');
      return { travel: root.offsetHeight - innerHeight,
        wallElements: document.querySelectorAll('.wall *').length,
        cards: document.querySelectorAll('.wall__set:first-child .wall__card').length };
    })()`);
    await page.send("Tracing.start", { categories: "devtools.timeline", transferMode: "ReturnAsStream" });
    await page.ev("window.__rafTimes = []");
    await page.run(`await new Promise((resolve) => {
      const travel = document.querySelector('[data-rise]').offsetHeight - innerHeight;
      const start = performance.now();
      const advance = (time) => {
        const p = Math.min(1, (time - start) / 3000);
        window.scrollTo({ top: travel * p, behavior: 'instant' });
        if (p < 1) requestAnimationFrame(advance); else resolve();
      };
      requestAnimationFrame(advance);
    }); return true;`);
    const scroll = frameStats(await page.ev("window.__rafTimes"));
    await page.scrollTo(0);
    await sleep(100);
    await page.ev("window.__rafTimes = []");
    await sleep(4000);
    const wall = frameStats(await page.ev("window.__rafTimes"));
    await page.send("Tracing.end");
    for (let i = 0; i < 100 && !traceStream; i++) await sleep(50);
    if (!traceStream) throw new Error("trace 完了イベントが届かない");
    const events = await traceEvents(page, traceStream);
    const longTasks = events.filter((event) => /^(RunTask|Task)$/.test(event.name) && event.dur > 50000).length;
    return { scroll, wall, longTasks, wallElements: entry.wallElements, cards: entry.cards, errors: errorsOf(page) };
  } finally {
    page.close();
  }
}

async function frames(base, path) {
  const measured = await measureFrames(base, path, false);
  const comparison = await measureFrames(base, path, true);
  for (const [label, result] of [["wall", measured], ["nowall", comparison]]) {
    console.log(`METRIC frames ${path} ${label} scroll=${result.scroll.frames} p95=${result.scroll.p95.toFixed(2)}ms over25=${result.scroll.over25} wall=${result.wall.frames} p95=${result.wall.p95.toFixed(2)}ms over25=${result.wall.over25} longTasks=${result.longTasks} elements=${result.wallElements} cards=${result.cards}`);
  }
  const failures = [];
  for (const [label, segment] of [["scroll", measured.scroll], ["wall", measured.wall]]) {
    if (segment.frames < 10) failures.push(`${label} frames=${segment.frames}`);
    // 60Hz の 1 フレームは rAF の刻みで 16.7〜16.8ms に揺れる (壁なしでも 16.8 が出る) ので、その揺れ分を許す
    if (segment.p95 > 17.0) failures.push(`${label} p95=${segment.p95.toFixed(2)}ms`);
    if (segment.over25 > 3) failures.push(`${label} over25=${segment.over25}`);
  }
  if (measured.longTasks > 0) failures.push(`longTasks=${measured.longTasks}`);
  if (measured.errors) failures.push(measured.errors);
  if (comparison.errors) failures.push(`nowall ${comparison.errors}`);
  return failures.join("; ");
}

const checks = { boot, widths, fit, reduced, idle, "reload-mid": reloadMid, nojs, resize, hero, "hero-back": heroBack, "hero-hidden": heroHidden, "hero-badges": heroBadges, "hero-seek": heroSeek, "hero-rail": heroRail, "store-facts": storeFacts, nudge, "nudge-rail": nudgeRail, frames, featuresLoop, "features-live": featuresLive };

async function main() {
  const { base, only, pages } = parseArgs(process.argv.slice(2));
  if (only && !checks[only]) throw new Error(`不明な検査: ${only}`);
  let failures = 0;
  for (const [name, check] of Object.entries(checks)) {
    if (only && name !== only) continue;
    for (const path of pages) {
      try {
        const reason = await check(base, path);
        if (reason) { console.log(`NG ${name} ${path} ${reason}`); failures++; }
        else console.log(`OK ${name} ${path}`);
      } catch (error) {
        console.log(`NG ${name} ${path} ${error.message}`);
        failures++;
      }
    }
  }
  if (failures) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`NG probe ${error.message}`);
  process.exitCode = 1;
});
