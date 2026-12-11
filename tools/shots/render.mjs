#!/usr/bin/env node
// スクショのページを headless Chrome で撮る。DPR 2、sRGB。bare は背景を透明にして窓だけ。
//
//   node tools/shots/render.mjs --mode bare --only A,B --out <dir>
//   node tools/shots/render.mjs --mode compose --lang ja --out <dir>
//
// サイトのルートを自前の小さな http サーバーで配る (ES modules は file:// で読めないため)。
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { openPage, sleep } from "../../tests/cdp/kit.mjs";
import { SHOTS } from "./shots.js";

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = normalize(join(here, "../.."));
const arg = (name, fallback = null) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const mode = arg("mode", "bare");
const lang = arg("lang");
const only = arg("only")?.split(",");
const outDir = arg("out");
const lp = process.argv.includes("--lp");   // LP のページの CSS も読んで撮る (部品への漏れの検査)
if (!outDir) { console.error("--out <dir> が要る"); process.exit(2); }

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json" };
// スクショだけで使うシステムの書体 (Chrome は隠しの system font を引けない)。配るのはこの手元のサーバーだけ
const SYSFONTS = { "SFNSMono.ttf": "/System/Library/Fonts/SFNSMono.ttf" };
const server = createServer(async (req, res) => {
  const sys = /^\/__sysfont\/(.+)$/.exec(new URL(req.url, "http://x").pathname);
  if (sys) {
    const file = SYSFONTS[sys[1]];
    if (!file) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": "font/ttf" }).end(await readFile(file));
    return;
  }
  const path = normalize(join(siteRoot, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!path.startsWith(siteRoot)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(path);
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "cache-control": "no-store" }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const ids = Object.keys(SHOTS).filter((id) => SHOTS[id].mode === mode && (!only || only.includes(id)) && (!lang || SHOTS[id].lang === lang));
if (!ids.length) { console.error(`撮るものが無い (mode=${mode} only=${only} lang=${lang})`); process.exit(2); }
await mkdir(outDir, { recursive: true });

const page = await openPage({ width: 1440, height: 900, chromeArgs: ["--force-color-profile=srgb", "--font-render-hinting=none"] });
let failed = false;
try {
  for (const id of ids) {
    const shot = SHOTS[id];
    const [w, h] = shot.size;
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: false });
    await page.send("Emulation.setDefaultBackgroundColorOverride", mode === "bare" ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
    await page.send("Page.navigate", { url: `${base}/tools/shots/shot.html?shot=${encodeURIComponent(id)}&mode=${mode}${lp ? "&lp=1" : ""}` });
    let ready = null;
    for (let i = 0; i < 200 && !ready; i++) {
      await sleep(50);
      ready = await page.ev("window.__ready ? JSON.stringify(window.__ready) : null").catch(() => null);
    }
    if (!ready) throw new Error(`${id}: window.__ready が来ない`);
    const state = JSON.parse(ready);
    if (state.error) throw new Error(`${id}: ${state.error}`);
    if (mode === "compose") {
      // 書体の確認: 別名 + monospace と monospace だけの幅が同じなら、その書体は入っていない (document.fonts.check は当てにならない)
      const missing = JSON.parse(await page.ev(`(() => { const c = document.createElement("canvas").getContext("2d"); const w = (f) => { c.font = f; return c.measureText("ClipDex クリップボード 0123").width; };
        return JSON.stringify([["CapJA", "ToppanBunkyuMidashiGothicStdN-ExtraBold"], ["CapEN", "Avenir-Medium"], ["CapLabel", "Avenir-Black"]].filter(([a]) => w("40px " + a + ", monospace") === w("40px monospace")).map(([, ps]) => ps)); })()`));
      if (missing.length) throw new Error(`書体が無い: ${missing.join(", ")} (文久見出しゴシックは Font Book の「すべてのフォント」からダウンロードする)`);
    }
    const shotRes = await page.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
    if (shotRes.error) throw new Error(`${id}: ${shotRes.error.message}`);
    const file = join(outDir, `${shot.file ?? id}.png`);
    await writeFile(file, Buffer.from(shotRes.result.data, "base64"));
    console.log(`撮った: ${file} (${w * 2}×${h * 2})`);
  }
  if (page.errors.length) { console.error("ページのエラー:\n" + page.errors.join("\n")); failed = true; }
} catch (e) {
  console.error(e.message); failed = true;
} finally {
  page.close(); server.close();
}
process.exit(failed ? 1 : 0);
