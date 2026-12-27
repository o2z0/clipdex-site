import { openPage, sleep, deadline } from "./kit.mjs";
import { riseState } from "../../assets/lp/rise.js";
import { TARGET } from "../../assets/lp/hero/script-mas.js";
import { TARGET_FULL } from "../../assets/lp/hero/script-full.js";
import { FEATURES_MAS, FEATURE_TARGET, FULL_ONLY_TARGETS } from "../../assets/lp/features/script-mas.js";
import { FEATURES_FULL } from "../../assets/lp/features/script-full.js";
import { FEATURES_HEADINGS } from "./frozen-headings.mjs";
// 4 ページの全項目で 482 秒 (2026-12-11、入口の実演の検査を足したあと) → 733 秒 (2026-12-15、FEATURES の検査を足したあと)。
// 15 分では 8 割を超えるので 20 分に
deadline(20 * 60 * 1000, "probe");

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

// 入口の窓の行の番号バッジ: どのページも 1 個以上 (App Store 版は 1.3 から)
async function heroBadges(base, path) {
  return visit(base, path, {}, async (page) => {
    const failures = [];
    await riseToEnd(page);
    const n = await page.ev(`document.querySelectorAll('.hero-stage .cdx-badge').length`);
    if (n < 1) failures.push(`番号バッジ ${n} 個 (1 以上のはず)`);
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

// 時間軸 (入口・FEATURES) の再生ボタンの中心が帯の中心の高さにある。ボタンだけ 28px に縮めて 8px 上にずれていた (Masa 2026-12-15)。
// 時間軸は見えてから組まれるので、入口を起き上がり切らせ、FEATURES まで送ってから測る
async function railAlign(base, path) {
  const failures = [];
  for (const width of [1280, 375]) {
    const rails = await visit(base, path, { width, height: 900 }, async (page) => {
      await riseToEnd(page);
      await showFeatures(page);
      return page.ev(`[...document.querySelectorAll('.puppet-timeline')].map((rail) => {
        const mid = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
        // 狭い幅の FEATURES は章のラベルを番号だけにする (名前が「1…」に潰れていた, Masa 2026-12-15)。番号が省略されないこと
        const cut = [...rail.querySelectorAll('.puppet-timeline__label')].filter((l) => l.scrollWidth > l.clientWidth).length;
        return { rail: rail.classList[0], gap: mid(rail.querySelector('.puppet-timeline__toggle')) - mid(rail.querySelector('.puppet-timeline__bar')), cut };
      })`);
    });
    if (rails.length !== 2 || rails.some((r) => Math.abs(r.gap) > 1)) failures.push(`${width}px ${JSON.stringify(rails)}`);
    if (width === 375 && rails.some((r) => r.rail === "features__rail" && r.cut)) failures.push(`${width}px FEATURES の章ラベルが省略されている ${JSON.stringify(rails)}`);
  }
  return failures.join("; ");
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

// 説明の欄の読み上げ (M5): 全部の章の説明が読み上げの木にある (見えているのは今の章だけ)。章が替わったことを読むのは
// 利用者が章・つまみ・再生で替えたときだけ: 見えない読み上げ用の欄 (.features__announce、aria-live="polite") にその章の説明を書く。
// 自動で章が替わるときは書かない。重ねた説明の束 (.features__info) 自体は aria-live を持たない (二重に読まない)
const LIVE = `(() => { const a = document.querySelector('.features__announce');
  return { info: document.querySelector('.features__info').getAttribute('aria-live'), live: a?.getAttribute('aria-live') ?? null,
    text: a ? a.textContent.replace(/\\s+/g, ' ').trim() : null }; })()`;
const panelText = (id) => `document.getElementById(${JSON.stringify(id)}).innerText.replace(/\\s+/g, ' ').trim()`;
async function featuresLive(base, path) {
  const chapters = featureChapters(path);
  return visit(base, path, { width: 1440, height: 900 }, async (page) => {
    const failures = [];
    await showFeatures(page);
    // 全部の章の見出しが読み上げの木にある (無視されていない)。今の章以外は透明なだけ
    await page.send("Accessibility.enable");
    const ax = await page.send("Accessibility.getFullAXTree");
    const names = new Set((ax.result?.nodes ?? []).filter((n) => !n.ignored && n.role?.value === "heading").map((n) => n.name?.value));
    const headings = await page.ev(`[...document.querySelectorAll('.features__info .features__name')].map((h) => h.textContent.trim())`);
    const missing = headings.filter((h) => !names.has(h));
    if (headings.length !== chapters.length || missing.length) failures.push(`読み上げの木に無い章の見出し ${JSON.stringify(missing)} (全 ${headings.length})`);
    const look = await page.ev(`[...document.querySelectorAll('.features__info .pill-body')].map((el) => ({ id: el.id, active: el.classList.contains('is-active'), opacity: getComputedStyle(el).opacity, visibility: getComputedStyle(el).visibility, hidden: el.closest('[aria-hidden="true"]') !== null }))`);
    for (const l of look) {
      if (l.visibility !== "visible" || l.hidden) failures.push(`説明 ${l.id} が読み上げの木から外れている ${JSON.stringify(l)}`);
      if (l.active !== (l.opacity === "1")) failures.push(`説明 ${l.id} の見え方 ${JSON.stringify(l)} (今の章だけ見える)`);
    }
    const boot = await page.ev(`({ live: ${LIVE}, state: ${FEATURES_STATE} })`);
    if (boot.live.info !== null || boot.live.live !== "polite" || boot.live.text !== "") failures.push(`読み込み直後 (自動): ${JSON.stringify(boot.live)} 期待 束に aria-live なし / 読み上げ欄 polite・空`);
    // 章のラベル (利用者) → 読み上げ欄にその章の説明
    await page.ev(`document.querySelectorAll('.features__rail .puppet-timeline__label')[2].click()`);
    await sleep(150);
    const byLabel = await page.ev(`({ live: ${LIVE}, state: ${FEATURES_STATE}, want: ${panelText(chapters[2].info)} })`);
    if (byLabel.state.info[0] !== chapters[2].info || byLabel.live.text !== byLabel.want) failures.push(`章のラベル: ${JSON.stringify({ info: byLabel.state.info, text: byLabel.live.text })} 期待 ${chapters[2].info} の説明`);
    const start2 = byLabel.state.time;
    // つまみで 3 章目の頭の 1.5 秒前へ → 再生 (どちらも利用者)。そのあと時間で 3 章目に入る = 自動 → 読み上げ欄は替えない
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
    const byScrub = await page.ev(`({ live: ${LIVE}, state: ${FEATURES_STATE}, want: ${panelText(chapters[1].info)} })`);
    if (byScrub.state.info[0] !== chapters[1].info || byScrub.live.text !== byScrub.want) failures.push(`つまみ: ${JSON.stringify({ info: byScrub.state.info, text: byScrub.live.text })} 期待 ${chapters[1].info} の説明`);
    const t0 = Date.now();
    let auto = null;
    while (Date.now() - t0 < 3000) {
      const s = await page.ev(`({ live: ${LIVE}, state: ${FEATURES_STATE} })`);
      if (s.state.info[0] === chapters[2].info) { auto = s; break; }
      await sleep(50);
    }
    if (!auto) failures.push(`3 秒以内に自動で ${chapters[2].info} に入らない`);
    else if (auto.live.text !== byScrub.live.text) failures.push(`自動の章替わりで読み上げ欄が替わった ${JSON.stringify(auto.live.text)}`);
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

// ---- FEATURES の実演の検査 (Task 7) ----
const F_RAIL = `document.querySelector('.features__rail')`;
const F_SCRUB = `${F_RAIL}.querySelector('.puppet-timeline__scrub')`;
const F_TIME = `Number(${F_SCRUB}.value)`;
const H_TIME = `Number(document.querySelector('[data-hero-timeline] .puppet-timeline__scrub').value)`;
const JAPANESE = /[぀-ヿ一-鿿]/;

// FEATURES の実演を止めて (利用者が止めたのと同じ) つまみ経由で時刻 x へ。x を丸めるのは range の step
const FEATURES_SEEK = (x) => `(async () => {
  const toggle = ${F_RAIL}.querySelector('.puppet-timeline__toggle');
  if (/一時停止|Pause/.test(toggle.getAttribute('aria-label'))) toggle.click();
  const scrub = ${F_SCRUB};
  scrub.value = String(${x});
  scrub.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 150));
  return true;
})()`;

// 的の中心とカーソルの先 (矢印の画像の左上から ARROW_HOT = [3, 2])。FEATURES の実演の中だけを見る
const CURSOR_TIP = `(() => { const r = document.querySelector('.features-stage .puppet-cursor').getBoundingClientRect(); return [r.left + 3, r.top + 2]; })()`;
const targetCenter = (selectorExpr) => `(() => {
  const el = document.querySelector('.features-stage ' + ${selectorExpr});
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return b.width > 0 && getComputedStyle(el).visibility !== 'hidden' ? [b.x + b.width / 2, b.y + b.height / 2] : null;
})()`;

const featureTargets = (path) => Object.entries(FEATURE_TARGET).filter(([key]) => !(STORE_PAGES.has(path) && FULL_ONLY_TARGETS.includes(key)));

// 節を画面に入れると再生が進む / 台本の的が全部 .features-stage の中にある / 章のラベル / キーボード (入口の hero と同じ形)
async function features(base, path) {
  const chapters = featureChapters(path);
  return visit(base, path, { width: 1440, height: 900 }, async (page) => {
    const failures = [];
    await showFeatures(page);
    const booted = await page.ev(FEATURES_STATE);
    if (!(booted.max > 5) || await page.ev(`${F_RAIL}.querySelectorAll('.puppet-timeline__band').length`) !== chapters.length) failures.push(`boot ${JSON.stringify(booted)}`);
    // 台本の的が全部 DOM にある (無いと track の的は黙って仮の点 guess に向かう)。.features-stage の中を探す (入口の窓にあるものを拾わない)
    const missing = await page.ev(`(() => ${JSON.stringify(featureTargets(path).map(([, s]) => s))}.filter((sel) => !document.querySelector('.features-stage ' + sel)))()`);
    if (missing.length) failures.push(`台本の的が .features-stage に無い ${missing.join(" / ")}`);
    await sleep(600);
    const later = await page.ev(FEATURES_STATE);
    if (!(later.time > booted.time + 0.3)) failures.push(`再生が進まない ${booted.time} → ${later.time}`);

    // 章のラベル: 押すとその章の説明が出て、場面 (desk の data-scene) がその章のものになる
    const scenes = [];
    for (let i = 0; i < chapters.length; i++) {
      await page.ev(`document.querySelectorAll('.features__rail .puppet-timeline__label')[${i}].click()`);
      await sleep(250);
      const s = await page.ev(`({ state: ${FEATURES_STATE}, scene: document.querySelector('.features-stage [data-scene]')?.dataset.scene ?? null })`);
      if (s.state.info.length !== 1 || s.state.info[0] !== chapters[i].info || s.state.shown[0] !== "visible") failures.push(`章 ${i + 1} の説明 ${JSON.stringify(s.state.info)} 期待 ${chapters[i].info}`);
      scenes.push(s.scene);
    }
    if (new Set(scenes).size < Math.min(chapters.length, 4)) failures.push(`章を押しても場面が変わらない ${JSON.stringify(scenes)}`);

    // キーボード: 最後のラベルから Tab でつまみへ、End / Home / ← で時刻が動く。止めるのは利用者の止め (再生ボタン)
    await page.ev(`${F_RAIL}.querySelector('.puppet-timeline__toggle').click()`);
    await page.ev(`[...document.querySelectorAll('.features__rail .puppet-timeline__label')].at(-1).focus()`);
    await pressKey(page, "Tab");
    const focus = await page.ev(`document.activeElement?.className ?? ''`);
    if (!focus.includes("puppet-timeline__scrub")) failures.push(`Tab でつまみに来ない focus=${focus}`);
    await pressKey(page, "End");
    await sleep(150);
    const end = await page.ev(FEATURES_STATE);
    if (Math.abs(end.time - end.max) > 1e-6 || end.info[0] !== chapters.at(-1).info) failures.push(`End → ${JSON.stringify(end)}`);
    await pressKey(page, "ArrowLeft");
    await sleep(150);
    const left = await page.ev(FEATURES_STATE);
    if (!(left.time < end.time)) failures.push(`← で戻らない ${end.time} → ${left.time}`);
    await pressKey(page, "Home");
    await sleep(150);
    const home = await page.ev(FEATURES_STATE);
    if (home.time !== 0 || home.info[0] !== chapters[0].info) failures.push(`Home → ${JSON.stringify(home)}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// 入口と FEATURES は同時に進まない: 入口の終わりから FEATURES の頭までを 10 か所に止め、各位置の 1 秒で 2 つのつまみの値を読む。
// 両方が 0.2 秒以上進んだ位置が 0 (Review Focus 1)。もう 1 つ: 入口を利用者が止める → FEATURES が番を取る → 戻っても入口は止めたまま
async function featuresExclusive(base, path) {
  const failures = [];
  await visit(base, path, { width: 1440, height: 900 }, async (page) => {
    await riseToEnd(page);
    const start = await page.ev(`scrollY`);
    const end = await page.ev(`document.querySelector('[data-features]').getBoundingClientRect().top + scrollY`);
    const advanced = { hero: 0, features: 0 };
    for (let i = 0; i < 10; i++) {
      const y = Math.round(start + (end - start) * i / 9);
      await page.scrollTo(y, { io: false });
      await sleep(i === 0 ? 100 : 450);   // 最初の位置は入口がまだ動いている間に測る (入口は最後で止まる)
      const v = await page.ev(`(async () => {
        const read = () => ({ hero: ${H_TIME}, features: ${F_TIME} });
        const a = read();
        await new Promise((r) => setTimeout(r, 1000));
        const b = read();
        return { hero: b.hero - a.hero, features: b.features - a.features };
      })()`);
      if (v.hero >= 0.2) advanced.hero++;
      if (v.features >= 0.2) advanced.features++;
      if (v.hero >= 0.2 && v.features >= 0.2) failures.push(`位置 ${i + 1}/10 (y=${y}) で両方進んだ 入口 +${v.hero.toFixed(2)} FEATURES +${v.features.toFixed(2)}`);
    }
    // 検査が空振りでない: どちらも「自分の番」では進む
    if (advanced.hero < 1) failures.push("どの位置でも入口が進まない (検査が空振り)");
    if (advanced.features < 1) failures.push("どの位置でも FEATURES が進まない (検査が空振り)");
    if (page.errors.length) failures.push(errorsOf(page));
  });
  await visit(base, path, { width: 1440, height: 900 }, async (page) => {
    await riseToEnd(page);
    const start = await page.ev(`scrollY`);
    await page.ev(`document.querySelector('[data-hero-timeline] .puppet-timeline__toggle').click()`);   // 利用者が入口を止める
    await sleep(300);
    const paused = await page.ev(`({ t: ${H_TIME}, label: document.querySelector('[data-hero-timeline] .puppet-timeline__toggle').getAttribute('aria-label') })`);
    await sleep(500);
    if (!/再生|Play/.test(paused.label) || Math.abs(await page.ev(H_TIME) - paused.t) > 0.01) failures.push(`入口を止められない ${JSON.stringify(paused)}`);
    await showFeatures(page);   // FEATURES が番を取る
    await sleep(500);
    const f0 = await page.ev(F_TIME); await sleep(700); const f1 = await page.ev(F_TIME);
    if (!(f1 > f0 + 0.3)) failures.push(`入口を止めても FEATURES が進まない ${f0} → ${f1} (検査が空振り)`);
    await page.scrollTo(start, { io: false });   // 入口へ戻る (入口が一番広く見える)
    await sleep(1500);
    const h0 = await page.ev(`({ t: ${H_TIME}, label: document.querySelector('[data-hero-timeline] .puppet-timeline__toggle').getAttribute('aria-label') })`);
    await sleep(1000);
    const h1 = await page.ev(H_TIME);
    if (Math.abs(h1 - paused.t) > 0.01 || Math.abs(h1 - h0.t) > 0.01 || !/再生|Play/.test(h0.label)) failures.push(`利用者が止めた入口が戻ったら動いた ${paused.t} → ${h0.t} → ${h1} (${h0.label})`);
    if (page.errors.length) failures.push(errorsOf(page));
  });
  // 止まった入口は番を譲る (M2): 入口が最後まで行った / 利用者が止めた → FEATURES が一部 (15% 以上) 見えていれば、
  // 入口の方が広く見えていても FEATURES が進む
  // "ends-here" は両方が見えている位置で入口を最後まで流す (止まった瞬間に番を譲る。スクロールの知らせを待たない)
  for (const how of ["ended", "paused", "ends-here"]) {
    await visit(base, path, { width: 1440, height: 900 }, async (page) => {
      await riseToEnd(page);
      const toggle = `document.querySelector('[data-hero-timeline] .puppet-timeline__toggle')`;
      if (how === "ends-here") {
        // 先に下の位置へ (下の pos と同じ計算)。入口は広いので番のまま
        await page.scrollTo(await page.ev(`(() => { const r = document.querySelector('.features-stage').getBoundingClientRect();
          return Math.round(r.top + scrollY + 0.2 * r.height - innerHeight); })()`), { io: false });
        await sleep(400);
      }
      if (how !== "paused") {
        // 入口のつまみで終わりの 0.5 秒前へ (止めてから) → 再生 → 最後で止まる
        await page.ev(`(async () => {
          const rail = document.querySelector('[data-hero-timeline]');
          const scrub = rail.querySelector('.puppet-timeline__scrub');
          if (/一時停止|Pause/.test(${toggle}.getAttribute('aria-label'))) ${toggle}.click();
          scrub.value = String(Number(scrub.max) - 0.5);
          scrub.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise((r) => setTimeout(r, 150));
          ${toggle}.click();
          return true;
        })()`);
        await sleep(1500);
        const label = await page.ev(`${toggle}.getAttribute('aria-label')`);
        if (!/もう一度|Replay/.test(label)) failures.push(`${how}: 入口が最後まで行かない (${label})`);
      } else {
        await page.ev(`${toggle}.click()`);
        await sleep(300);
      }
      // FEATURES の見えている割合が 20〜50% で、入口の方が広く見えている位置
      const pos = await page.ev(`(() => {
        const area = (el, y) => { const r = el.getBoundingClientRect(), top = r.top + scrollY;
          const h = Math.max(0, Math.min(top + r.height, y + innerHeight) - Math.max(top, y));
          const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
          return { area: h * w, ratio: r.height ? h / r.height : 0 }; };
        const hero = document.querySelector('.hero-stage'), feat = document.querySelector('.features-stage');
        const r = feat.getBoundingClientRect(), top = r.top + scrollY;
        for (const f of [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5]) {
          const y = Math.round(top + f * r.height - innerHeight);
          const h = area(hero, y), F = area(feat, y);
          if (F.ratio >= 0.15 && h.area > F.area) return { y, hero: Math.round(h.area), features: Math.round(F.area), ratio: F.ratio };
        }
        return null;
      })()`);
      if (!pos) { failures.push(`${how}: 入口の方が広く FEATURES が 20〜50% 見える位置が無い (検査が空振り)`); return; }
      if (how === "ends-here") {
        if (Math.abs(pos.y - await page.ev(`scrollY`)) > 1) failures.push(`${how}: 位置がずれた ${JSON.stringify(pos)} scrollY=${await page.ev(`scrollY`)}`);
      } else {
        await page.scrollTo(pos.y, { io: false });
        await sleep(600);
      }
      const f0 = await page.ev(F_TIME); await sleep(1000); const f1 = await page.ev(F_TIME);
      if (!(f1 > f0 + 0.3)) failures.push(`${how}: 入口が止まっていて FEATURES が一部見えているのに進まない ${f0} → ${f1} ${JSON.stringify(pos)}`);
      const h = await page.ev(`({ label: ${toggle}.getAttribute('aria-label'), t: ${H_TIME} })`);
      if (/一時停止|Pause/.test(h.label)) failures.push(`${how}: 止まった入口が動いた ${JSON.stringify(h)}`);
      if (page.errors.length) failures.push(errorsOf(page));
    });
  }
  return failures.join("; ");
}

// 画面の外では止まり、戻したら止めた値から続く
async function featuresOffscreen(base, path) {
  return visit(base, path, { width: 1440, height: 900 }, async (page) => {
    const failures = [];
    await showFeatures(page);
    await sleep(500);
    const a = await page.ev(F_TIME); await sleep(600); const b = await page.ev(F_TIME);
    if (!(b > a + 0.3)) failures.push(`外へ出す前に動いていない ${a} → ${b}`);
    // 画面の外 (FEATURES の下の終わり) へ
    await page.scrollTo(await page.ev(`document.documentElement.scrollHeight`), { io: false });
    await sleep(400);
    const c = await page.ev(F_TIME); await sleep(2000); const d = await page.ev(F_TIME);
    if (Math.abs(d - c) > 0.05) failures.push(`画面の外で進んだ ${c} → ${d} (2 秒)`);
    await showFeatures(page);
    await sleep(100);
    const e = await page.ev(F_TIME);
    if (Math.abs(e - d) > 0.5) failures.push(`戻した直後に飛んだ ${d} → ${e}`);
    await sleep(1000);
    const f = await page.ev(F_TIME);
    if (!(f > d + 0.3)) failures.push(`戻しても止めた値から進まない ${d} → ${f}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// 英語のページ: 全章の頭へ順に飛び、1 秒後の実演の見えている文字に日本語が無い (Review Focus 4)。
// 隠れている部品 (Finder・フォーム・ドラッグの影) も含めて、実演の中の全部の文字も別に見る
async function featuresLang(base, path) {
  if (path !== "/en/" && path !== "/en/full/") return "";
  const chapters = featureChapters(path);
  return visit(base, path, { width: 1440, height: 900 }, async (page) => {
    const failures = [];
    await showFeatures(page);
    for (let i = 0; i < chapters.length; i++) {
      await page.ev(`document.querySelectorAll('.features__rail .puppet-timeline__label')[${i}].click()`);
      await sleep(1000);
      const text = await page.ev(`document.querySelector('.features-stage').innerText`);
      if (!text.trim()) failures.push(`章 ${i + 1} の実演に文字が無い (検査が空振り)`);
      const ja = text.match(JAPANESE);
      if (ja) failures.push(`章 ${i + 1} (${chapters[i].info}) の実演に日本語 ${JSON.stringify(text.slice(Math.max(0, ja.index - 12), ja.index + 12))}`);
    }
    const all = await page.ev(`document.querySelector('.features-stage').textContent + ' ' + document.querySelector('.features-stage').getAttribute('aria-label')`);
    const ja = all.match(JAPANESE);
    if (ja) failures.push(`実演の中 (隠れた部品・読み上げを含む) に日本語 ${JSON.stringify(all.slice(Math.max(0, ja.index - 12), ja.index + 12))}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// App Store 版 (/ と /en/): 全章を 0.5 秒刻みで seek し、どの時点でもフル版だけのもの (Paste Stack のパネル・ペースト記録) が出ない。
// 1.3 からあるもの (見えている Finder・番号バッジ) は 1 回以上出る
async function featuresEdition(base, path) {
  if (!STORE_PAGES.has(path)) return "";
  return visit(base, path, { width: 1440, height: 900 }, async (page) => {
    const failures = [];
    await showFeatures(page);
    const max = Number(await page.ev(`Number(${F_SCRUB}.max)`));
    const times = [];
    for (let t = 0; t <= max + 1e-6; t += 0.5) times.push(Number(Math.min(t, max).toFixed(3)));
    const seen = { rows: 0, scenes: new Set() };
    const appeared = {};   // 版に依るもの → 最初の時刻と出た回数
    for (let i = 0; i < times.length; i += 20) {
      const part = times.slice(i, i + 20);
      const result = await page.ev(`(async () => {
        const out = [];
        for (const x of ${JSON.stringify(part)}) {
          await ${FEATURES_SEEK("x")};
          const stage = document.querySelector('.features-stage');
          const finder = stage.querySelector('[data-demo="finder"]');
          out.push({ x, stack: stage.querySelectorAll('.desk-stack').length, archive: stage.querySelectorAll('[data-demo="nav-archive"]').length,
            finder: !!finder && getComputedStyle(finder).visibility !== 'hidden',
            badges: stage.querySelectorAll('.cdx-badge').length,
            scene: stage.querySelector('[data-scene]')?.dataset.scene ?? null,
            rows: stage.querySelectorAll('[data-demo^="row-"]').length });
        }
        return out;
      })()`);
      for (const r of result) {
        if (r.scene) seen.scenes.add(r.scene);
        seen.rows += r.rows;
        for (const [what, found] of [["Paste Stack のパネル", r.stack], ["ペースト記録", r.archive], ["見えている Finder", r.finder], ["番号バッジ", r.badges]]) {
          if (found) { appeared[what] ??= { first: r.x, n: 0 }; appeared[what].n++; }
        }
      }
    }
    // 検査が空振りでない: 全章を通っていて、一覧の行が実際に描かれている
    const since13 = ["見えている Finder", "番号バッジ"];
    for (const [what, { first, n }] of Object.entries(appeared)) if (!since13.includes(what)) failures.push(`${what}が出ている (t=${first} から ${n} 回)`);
    for (const what of since13) if (!appeared[what]) failures.push(`${what}が 1 回も出ない (1.3 の機能)`);
    if (seen.scenes.size < featureChapters(path).length || seen.rows < 10) failures.push(`seek が全章を通っていない scenes=${[...seen.scenes]} rows=${seen.rows}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// FEATURES の再生中 4 秒の rAF の刻み (入口の frames と同じ基準)。ほかに 50ms 超えの長い仕事 (long task) が 0
async function featuresFrames(base, path) {
  let traceStream = null;
  const page = await openPage({
    width: 1440,
    height: 900,
    initScript: FRAME_TIMES,
    onEvent(event) { if (event.method === "Tracing.tracingComplete") traceStream = event.params.stream; },
  });
  try {
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false, screenWidth: 1440, screenHeight: 900 });
    await page.send("Page.navigate", { url: new URL(path, base).href });
    await sleep(150);
    await page.idle();
    await showFeatures(page);
    await sleep(800);
    await page.send("Tracing.start", { categories: "devtools.timeline", transferMode: "ReturnAsStream" });
    const t0 = await page.ev(F_TIME);
    await page.ev("window.__rafTimes = []");
    await sleep(4000);
    const rafTimes = await page.ev("window.__rafTimes");
    const stats = frameStats(rafTimes);
    if (process.env.PROBE_VERBOSE) console.log(`featuresFrames ${path} 25ms 超えの刻み (番号, ms): ${rafTimes.slice(1).map((time, i) => [i, time - rafTimes[i]]).filter(([, ms]) => ms > 25).map(([i, ms]) => `${i}/${rafTimes.length - 1} ${ms.toFixed(1)}`).join(", ")}`);
    const t1 = await page.ev(F_TIME);
    await page.send("Tracing.end");
    for (let i = 0; i < 100 && !traceStream; i++) await sleep(50);
    if (!traceStream) throw new Error("trace 完了イベントが届かない");
    const events = await traceEvents(page, traceStream);
    const longTasks = events.filter((event) => /^(RunTask|Task)$/.test(event.name) && event.dur > 50000).length;
    console.log(`METRIC featuresFrames ${path} frames=${stats.frames} p95=${stats.p95.toFixed(2)}ms over25=${stats.over25} longTasks=${longTasks} time=${t0.toFixed(2)}→${t1.toFixed(2)}`);
    const failures = [];
    if (!(t1 > t0 + 3)) failures.push(`4 秒の間に再生が進んでいない ${t0} → ${t1} (検査が空振り)`);
    if (stats.frames < 100) failures.push(`frames=${stats.frames}`);
    if (stats.p95 > 17.0) failures.push(`p95=${stats.p95.toFixed(2)}ms`);
    // 25ms 超えは 0 (入口の frames より厳しい)。以前は 1 周目の 3.49 秒目に 1 回出ていた = 「↵」を初めて組むときの
    // フォントの代替探し (約 38ms)。desktop.js が組んだ時点でキーの字を隠れた所で組んでおくので、再生中には起きない
    if (stats.over25 > 0) failures.push(`over25=${stats.over25}`);
    if (longTasks > 0) failures.push(`longTasks=${longTasks}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  } finally {
    page.close();
  }
}

// FEATURES の見出しは凍結した値 (frozen-headings.mjs、main から写したもの) と同じ (text-freeze.mjs の凍結の対象に FEATURES の見出しは入っていない)
async function featuresHeading(base, path) {
  const expected = FEATURES_HEADINGS[path];
  if (!expected) throw new Error(`FEATURES の凍結した見出しが未定義: ${path}`);
  return visit(base, path, {}, async (page) => {
    const heading = await page.ev(`(() => {
      const h = document.querySelector('[data-features]').closest('section').querySelector('h2');
      return h ? h.textContent.replace(/\\s+/g, ' ').trim() : null;
    })()`);
    return heading === expected ? "" : `FEATURES の見出し ${JSON.stringify(heading)} が凍結した ${JSON.stringify(expected)} と違う`;
  });
}

// prefers-reduced-motion: FEATURES は自分では 1 フレームも進めず、止めた場面を出す。章のラベルを押すと、その章の止めた場面になって
// そこで止まる (spec「時間軸で章を選ぶと、その章の止めた場面になる」。最後の章を押しても 1 章目へ回らない)。再生ボタンは利用者の再生なので進む
async function featuresReduced(base, path) {
  const chapters = featureChapters(path);
  return visit(base, path, { reduced: true, initScript: RAF_COUNT }, async (page) => {
    const failures = [];
    await page.run(`await until(() => document.readyState === 'complete', 3000, 'load'); return true;`);
    await showFeatures(page);
    await sleep(300);
    const STILL = `({ state: ${FEATURES_STATE}, scene: document.querySelector('.features-stage [data-scene]')?.dataset.scene ?? null,
      toggle: ${F_RAIL}.querySelector('.puppet-timeline__toggle')?.getAttribute('aria-label') ?? '',
      band: [...${F_RAIL}.querySelectorAll('.puppet-timeline__band')].findIndex((b) => b.classList.contains('is-current')),
      ends: [...${F_RAIL}.querySelectorAll('.puppet-timeline__band')].map((b) => Number(b.style.flexGrow)).map((g, i, a) => a.slice(0, i + 1).reduce((x, y) => x + y, 0)),
      step: Number(${F_SCRUB}.step),
      cursor: getComputedStyle(document.querySelector('.features-stage .puppet-cursor')).transform, count: window.__rafCount() })`;
    const before = await page.ev(STILL);
    await sleep(2500);
    const after = await page.ev(STILL);
    if (after.count !== before.count) failures.push(`rAF=${after.count - before.count}/2.5s`);
    if (after.state.time !== before.state.time || after.cursor !== before.cursor) failures.push(`自分で進んでいる ${JSON.stringify({ before: before.state.time, after: after.state.time })}`);
    if (/一時停止|Pause/.test(after.toggle)) failures.push(`reduced なのに再生している ${after.toggle}`);
    if (!after.scene || !after.state.info.length) failures.push(`静止画が出ていない ${JSON.stringify(after)}`);
    // 章のラベル: 押すとその章の説明と止めた場面になり、そこから 1 フレームも進まない (最後の章も 1 章目へ回らない)
    const seen = [after.scene];
    for (const i of [2, 1, chapters.length - 1, 0]) {
      await page.ev(`document.querySelectorAll('.features__rail .puppet-timeline__label')[${i}].click()`);
      await sleep(300);
      const s = await page.ev(STILL);
      await sleep(2000);
      const later = await page.ev(STILL);
      if (s.state.info[0] !== chapters[i].info || s.band !== i) failures.push(`章 ${i + 1}: 説明 ${JSON.stringify(s.state.info)} 帯 ${s.band} 期待 ${chapters[i].info} / ${i}`);
      if (/一時停止|Pause/.test(s.toggle)) failures.push(`章 ${i + 1} を押したら再生している ${s.toggle}`);
      if (later.state.time !== s.state.time || later.count !== s.count || later.band !== i || later.state.info[0] !== chapters[i].info) {
        failures.push(`章 ${i + 1} を押したあと止まらない ${JSON.stringify({ t: [s.state.time, later.state.time], rAF: later.count - s.count, band: later.band, info: later.state.info })}`);
      }
      // 止めた場面: 1 章目は still の合図、ほかは章の終わり (結果が出ている所)。つまみの値は刻み (step) に丸まる
      if (i > 0 && Math.abs(s.state.time - s.ends[i]) > s.step + 1e-6) failures.push(`章 ${i + 1} の止めた場面が章の終わりでない t=${s.state.time} 終わり=${s.ends[i]}`);
      seen.push(s.scene);
    }
    if (new Set(seen).size < 3) failures.push(`章を押しても絵が変わらない ${JSON.stringify(seen)}`);
    // 1 章目を押したら読み込んだときと同じ止めた絵 (still) に戻る
    const back = await page.ev(STILL);
    if (back.state.time !== after.state.time) failures.push(`1 章目の止めた場面が読み込み時と違う ${after.state.time} → ${back.state.time}`);
    // 再生ボタンは利用者の再生: 進む。止めておく
    await page.ev(`${F_RAIL}.querySelector('.puppet-timeline__toggle').click()`);
    const t0 = await page.ev(F_TIME); await sleep(800);
    if (!(await page.ev(F_TIME) > t0 + 0.3)) failures.push("再生ボタンを押しても進まない");
    // 再生しても最後で止まる (reduced は回り続けない): 終わりの 0.5 秒前から流して 1.5 秒
    await page.ev(FEATURES_SEEK(`Number(${F_SCRUB}.max) - 0.5`));
    await page.ev(`${F_RAIL}.querySelector('.puppet-timeline__toggle').click()`);
    await sleep(1500);
    const end = await page.ev(STILL);
    if (end.state.time < end.state.max - end.step - 1e-6 || !/もう一度再生|Replay/.test(end.toggle)) failures.push(`reduced で最後まで流したら 1 章目へ回った ${JSON.stringify({ t: end.state.time, max: end.state.max, toggle: end.toggle })}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// 実演の部品は FEATURES の中だけ: Finder・フォーム・ドラッグの影は入口の窓に無く、FEATURES に 1 つずつある
async function featuresScope(base, path) {
  return visit(base, path, { width: 1440, height: 900 }, async (page) => {
    const failures = [];
    // 読み込みの時点 (FEATURES は 1 画面より下) では FEATURES をまだ組まない (M3: 読み込みのタスクに乗せない)
    const early = await page.ev(`({ stage: !!document.querySelector('.features-stage'), top: document.querySelector('[data-features]').getBoundingClientRect().top / innerHeight })`);
    if (early.top > 2 && early.stage) failures.push(`FEATURES が画面の ${early.top.toFixed(1)} 画面下にあるのに読み込みで組んでいる`);
    if (early.top <= 2) failures.push(`FEATURES が近すぎて、組むのを遅らせたかどうか見られない (top=${early.top.toFixed(2)} 画面。検査が空振り)`);
    await showFeatures(page);
    const s = await page.ev(`(() => {
      const sel = '[data-demo="finder"], [data-demo="form"], .desk-finder, .desk-form, .desk-ghost';
      const count = (root) => root.querySelectorAll(sel).length;
      return { hero: count(document.querySelector('.hero-stage') ?? document.createElement('div')), heroStage: !!document.querySelector('.hero-stage'),
        features: count(document.querySelector('.features-stage')), all: document.querySelectorAll(sel).length,
        outside: [...document.querySelectorAll(sel)].filter((el) => !el.closest('[data-features]')).length,
        each: ['[data-demo="finder"]', '[data-demo="form"]', '.desk-ghost'].map((q) => document.querySelectorAll('.features-stage ' + q).length) };
    })()`);
    if (!s.heroStage) failures.push("入口の窓 (.hero-stage) が無い");
    if (s.hero) failures.push(`入口の窓に FEATURES だけの部品が ${s.hero} 個`);
    if (s.outside) failures.push(`FEATURES の外に部品が ${s.outside} 個`);
    if (s.each.some((n) => n !== 1)) failures.push(`FEATURES の部品が 1 つずつでない (Finder・フォーム・影) ${JSON.stringify(s.each)}`);
    // JS が動くときは FEATURES の静止画 (JS なしの代わり) を取りに行かない (M3)。FEATURES とページの下まで見てから数える
    await page.scrollTo(await page.ev(`document.documentElement.scrollHeight`), { io: false });
    await sleep(500);
    await page.idle();
    const posters = page.requests.filter((r) => /features-poster/.test(r.url)).map((r) => r.url.replace(/^.*\/assets\//, ""));
    if (posters.length) failures.push(`JS が動くのに FEATURES の静止画を読んだ ${posters.join(" / ")}`);
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  });
}

// 止めている間に幅を 1440 → 900 → 1440 と変えても、カーソルは今の的の中心に付いている (4px 以内、Review Focus 5)
// 狭い幅 (375) の FEATURES は画面の幅いっぱい・3:2 で、統合窓が正面の章だけ窓に寄る (Masa 2026-12-15)。
// 全部の時刻を 0.25 秒刻みに送り、(1) カーソル (の先) が枠の外に出ない (2) 寄った章で統合窓が枠に収まる
// (3) カーソルの先を desk の座標 (1280 × 720) に直した点が、広い幅 (1440、寄らない) の同じ時刻と一致する。
// 寄るのは stage 自身の transform で、puppet が測るときに吸収する前提 (puppet.js の measureCss)。吸収できていなければ (3) で落ちる
async function featuresNarrow(base, path) {
  const failures = [];
  const runs = {};
  for (const [width, height] of [[375, 812], [1440, 900]]) {
    runs[width] = await visit(base, path, { width, height }, async (page) => {
      await showFeatures(page);
      return page.ev(`(async () => {
        const rail = document.querySelector('.features__rail');
        const toggle = rail.querySelector('.puppet-timeline__toggle');
        if (/一時停止|Pause/.test(toggle.getAttribute('aria-label'))) toggle.click();
        const scrub = rail.querySelector('.puppet-timeline__scrub');
        const frame = document.querySelector('.features__demo');
        const stage = document.querySelector('.features-stage');
        const desk = stage.querySelector('.desk');
        const main = stage.querySelector('.desk-main');
        const cursor = stage.querySelector('.puppet-cursor');
        const inside = (b, f) => b.left >= f.left - 1 && b.right <= f.right + 1 && b.top >= f.top - 1 && b.bottom <= f.bottom + 1;
        const out = { cams: {}, cursorOut: [], mainOut: [], points: {} };
        for (let i = 0; i * 0.25 <= Number(scrub.max); i++) {
          const t = i * 0.25;
          scrub.value = t; scrub.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise((res) => setTimeout(res, 15));
          const f = frame.getBoundingClientRect();
          const cam = stage.dataset.cam;
          out.cams[cam] = (out.cams[cam] ?? 0) + 1;
          if (cam === 'main' && innerWidth < 768 && !inside(main.getBoundingClientRect(), f)) out.mainOut.push(t);
          if (cursor.dataset.visible !== 'true') continue;
          const s = stage.getBoundingClientRect().width / stage.offsetWidth;
          const c = cursor.getBoundingClientRect();
          const tip = [c.left + 3 * s, c.top + 2 * s];   // ARROW_HOT (puppet.js)
          if (tip[0] < f.left - 1 || tip[0] > f.right + 1 || tip[1] < f.top - 1 || tip[1] > f.bottom + 1) out.cursorOut.push(t);
          const d = desk.getBoundingClientRect(), k = d.width / 1280;
          out.points[i] = [(tip[0] - d.left) / k, (tip[1] - d.top) / k];
        }
        return out;
      })()`);
    });
  }
  const narrow = runs[375], wide = runs[1440];
  if (!(narrow.cams.main > 0 && narrow.cams.wide > 0)) failures.push(`375px 寄る章と引く章の両方が無い ${JSON.stringify(narrow.cams)}`);
  for (const [w, r] of Object.entries(runs)) {
    if (r.cursorOut.length) failures.push(`${w}px カーソルが枠の外 t=${r.cursorOut.slice(0, 8).join(",")}`);
    if (r.mainOut.length) failures.push(`${w}px 寄った章で統合窓が枠からはみ出す t=${r.mainOut.slice(0, 8).join(",")}`);
  }
  // 375 の 1 px は desk の約 2.7 px (0.293 × 1.25 で割る)。丸めを見込んで 6 px まで
  const off = Object.keys(wide.points).filter((i) => narrow.points[i])
    .map((i) => [i * 0.25, Math.hypot(narrow.points[i][0] - wide.points[i][0], narrow.points[i][1] - wide.points[i][1])])
    .filter(([, dist]) => dist > 6);
  if (Object.keys(wide.points).length < 20) failures.push(`カーソルの点が少ない ${Object.keys(wide.points).length}`);
  if (off.length) failures.push(`375px のカーソルが 1440px と違う所を指す ${JSON.stringify(off.slice(0, 6).map(([t, d]) => [t, Math.round(d)]))}`);
  return failures.join("; ");
}

async function featuresResize(base, path) {
  const selectors = featureTargets(path).map(([, s]) => s);
  const page = await openPage({ url: new URL(path, base).href, width: 1440, height: 900 });
  try {
    await page.idle();
    const failures = [];
    await showFeatures(page);
    const max = Number(await page.ev(`Number(${F_SCRUB}.max)`));
    // カーソルが的の真上にいる時刻を探す (止めた状態で、的の中心との距離が 1.5px 以内)
    let found = null;
    for (let t = 0.5; t < max && !found; t += 0.5) {
      await page.ev(FEATURES_SEEK(t));
      await sleep(100);
      const hit = await page.ev(`(() => {
        const tip = ${CURSOR_TIP};
        for (const sel of ${JSON.stringify(selectors)}) {
          const c = ${targetCenter("sel")};
          if (c && Math.hypot(c[0] - tip[0], c[1] - tip[1]) < 1.5) return { sel, tip };
        }
        return null;
      })()`);
      if (hit) found = { t, ...hit };
    }
    if (!found) return "カーソルが的の上にいる時刻が無い";
    const gap = () => page.ev(`(() => {
      const tip = ${CURSOR_TIP};
      const c = ${targetCenter(JSON.stringify(found.sel))};
      return c ? { gap: Math.hypot(c[0] - tip[0], c[1] - tip[1]), tip, center: c } : null;
    })()`);
    for (const width of [900, 1440]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false, screenWidth: width, screenHeight: 900 });
      await sleep(500);
      await showFeatures(page);
      await sleep(400);
      const g = await gap();
      if (!g) failures.push(`${width}px 的が見つからない ${found.sel}`);
      else {
        if (g.gap > 4) failures.push(`${width}px カーソルと的 (${found.sel}) が ${g.gap.toFixed(1)}px ずれた ${JSON.stringify(g)}`);
        // 空振りでない: 900 では的の中心が実際に動いている (カーソルが元の px のままでも合ってしまう検査にしない)
        if (width === 900 && Math.abs(g.center[0] - found.tip[0]) < 20) failures.push(`幅を変えても的が動かない (検査が空振り) ${JSON.stringify({ before: found.tip, after: g.center })}`);
      }
    }
    if (page.errors.length) failures.push(errorsOf(page));
    return failures.join("; ");
  } finally { page.close(); }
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

// 読み込みの main.js のタスクが long task (50ms 超え) にならない (M3)。読み込みから trace を取り、v8.evaluateModule (main.js)
// を含む RunTask の長さを 3 回見る。かつての原因は 2 つ: キーの字 (↵) の代替フォント探し 38ms を入口の desk を組む同じタスクで
// 強制していた (desktop.js が次のタスクへ回す) / 画面の外の FEATURES を読み込みで組んでいた約 10ms (main.js が近づいてから組む)。
// パーサーの最初のレイアウトのタスク (40〜65ms) は cc00387 にもあるので数えない (METRIC にだけ出す)
async function loadTask(base, path) {
  const failures = [], seen = [];
  for (let run = 0; run < 3; run++) {
    let stream = null;
    const page = await openPage({ width: 1440, height: 900, onEvent(event) { if (event.method === "Tracing.tracingComplete") stream = event.params.stream; } });
    try {
      await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false, screenWidth: 1440, screenHeight: 900 });
      await page.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,v8.execute", transferMode: "ReturnAsStream" });
      await page.send("Page.navigate", { url: new URL(path, base).href });
      await sleep(150);
      await page.idle();
      await sleep(1000);
      await page.send("Tracing.end");
      for (let i = 0; i < 100 && !stream; i++) await sleep(50);
      if (!stream) throw new Error("trace 完了イベントが届かない");
      const events = await traceEvents(page, stream);
      const tasks = events.filter((e) => e.name === "RunTask" && e.dur > 20000);
      const isMain = (t) => events.some((e) => e.name === "v8.evaluateModule" && /\/assets\/lp\/main\.js/.test(e.args?.data?.url ?? "") && e.pid === t.pid && e.tid === t.tid && e.ts >= t.ts && e.ts <= t.ts + t.dur);
      const main = tasks.find(isMain);
      if (!main) { failures.push(`${run + 1} 回目: main.js のタスクが trace に無い (検査が空振り)`); continue; }
      const ms = main.dur / 1000;
      seen.push(`main=${ms.toFixed(1)} others=[${tasks.filter((t) => t !== main && t.dur > 50000).map((t) => (t.dur / 1000).toFixed(1)).join(",")}]`);
      if (ms > 50) failures.push(`${run + 1} 回目: main.js のタスク ${ms.toFixed(1)}ms`);
      if (page.errors.length) failures.push(errorsOf(page));
    } finally {
      page.close();
    }
  }
  console.log(`METRIC loadTask ${path} ${seen.join(" | ")}`);
  return failures.join("; ");
}

const checks = { boot, widths, fit, reduced, idle, "reload-mid": reloadMid, nojs, resize, hero, "hero-back": heroBack, "hero-hidden": heroHidden, "hero-badges": heroBadges, "hero-seek": heroSeek, "hero-rail": heroRail, "rail-align": railAlign, "store-facts": storeFacts, nudge, "nudge-rail": nudgeRail, frames, features, featuresLoop, "features-live": featuresLive, featuresExclusive, featuresOffscreen, featuresLang, featuresEdition, featuresFrames, featuresHeading, featuresReduced, featuresScope, featuresResize, featuresNarrow, loadTask };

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
