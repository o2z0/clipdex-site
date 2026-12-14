// App Store の構成画像 (1440×900 CSS px → DPR 2 で 2880×1800)。構図は v1.1 の原本
// (~/Downloads/_keep/Clipdex/clipdex_app_v2.ai、Illustrator) を PDF として読んだ実測値。座標はすべて CSS px。
import { SHOTS } from "./shots.js";
import { mountMainWindow } from "../../assets/lp/app/main-window.js";
import { mountPicker } from "../../assets/lp/app/picker.js";

const svgNS = "http://www.w3.org/2000/svg";

// 地: 上 #333 → 下 #1A1A1A。.ai の ShadingType 2 (C0 0.102 / C1 0.2 / N 2.27) を 21 段に開いたもの
function backdrop() {
  const stops = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20, v = Math.round((0.102 + (1 - t) ** 2.27 * 0.098) * 255);
    stops.push(`rgb(${v} ${v} ${v}) ${t * 100}%`);
  }
  return `linear-gradient(to bottom, ${stops.join(", ")})`;
}

// ロゴの原本 (assets/logo.svg の中の 2 つの svg = マークとロゴタイプ) を、インクの外形が box に収まるように置く
async function logoParts() {
  const text = await (await fetch("../../assets/logo.svg")).text();
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const [mark, type] = doc.querySelectorAll("svg > svg");
  return { mark, type };
}
function placeVector(stage, src, [x0, y0, x1, y1]) {
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", src.getAttribute("viewBox"));
  svg.innerHTML = src.innerHTML;
  svg.setAttribute("fill", "#fff");
  svg.style.cssText = "position:absolute;left:0;top:0;width:100px;height:100px;overflow:visible";
  stage.append(svg);
  // getBBox はパスのインクの外形 (viewBox の単位)。それを [x0,y0]-[x1,y1] に合わせる
  const b = svg.getBBox(), sx = (x1 - x0) / b.width, sy = (y1 - y0) / b.height;
  const vb = svg.viewBox.baseVal;
  svg.style.width = `${vb.width * sx}px`;
  svg.style.height = `${vb.height * sy}px`;
  svg.style.left = `${x0 - (b.x - vb.x) * sx}px`;
  svg.style.top = `${y0 - (b.y - vb.y) * sy}px`;
}

// 文字: 中央 cx、ベースライン baseline。width があれば送りの合計をそれに合わせる (.ai の字詰めの総量)
function placeText(stage, { text, className, cx, baseline, width }) {
  const el = document.createElement("div");
  el.className = `cmp-text ${className}`;
  for (const ch of text) {
    const s = document.createElement("span");
    s.textContent = ch;
    if (ch === "、") s.className = "cmp-comma";   // 「、」の送りは 0.68em に詰めてある (.ai)
    el.append(s);
  }
  const strut = document.createElement("span");
  strut.className = "cmp-strut";                     // 幅も高さも 0 の inline-block。下端 = ベースライン
  el.append(strut);
  stage.append(el);
  if (width) {
    const spans = [...el.children].filter((s) => s !== strut && s.className !== "cmp-comma");
    const natural = el.getBoundingClientRect().width;
    const ls = (width - natural) / spans.length;
    for (const s of spans) s.style.letterSpacing = `${ls}px`;
  }
  const r = el.getBoundingClientRect();
  el.style.left = `${cx - r.width / 2}px`;
  el.style.top = `${baseline - strut.getBoundingClientRect().bottom}px`;
}

function placeWindow(stage, { shot: id, x, y, scale }) {
  const shot = SHOTS[id];
  const wrap = document.createElement("div");
  wrap.className = "cmp-win";
  wrap.dataset.theme = shot.theme;
  wrap.dataset.part = shot.part;
  wrap.style.cssText = `left:${x}px;top:${y}px;transform:scale(${scale})`;
  const shadow = document.createElement("div");
  shadow.className = "cmp-shadow";
  wrap.append(shadow);
  const mount = shot.part === "picker" ? mountPicker : mountMainWindow;
  mount(wrap, { lang: shot.lang, theme: shot.theme, badges: true }).update(shot.view);
  const edge = document.createElement("div");
  edge.className = "cmp-edge";
  wrap.append(edge);
  stage.append(wrap);
}

export async function compose(stage, shot) {
  stage.classList.add("cmp");
  stage.style.background = backdrop();
  const en = shot.lang === "en";
  const { mark, type } = await logoParts();
  await document.fonts.load(`40px ${en ? "CapEN" : "CapJA"}`);
  await document.fonts.load("21px CapLabel");
  for (const w of shot.windows) placeWindow(stage, { ...w, shot: en ? `${w.shot}-en` : w.shot });
  const cap = shot.caption[shot.lang];
  if (shot.hero) {
    // ヒーロー: 左半分の中央 (x 360) にキャプションとロゴ
    // v1.1 の配置から 15 下げ、キャプション〜ロゴの塊の中心を窓の中心と同じ y 440 に (Masa 2026-12-11)
    placeText(stage, { text: cap.text, className: en ? "cmp-cap-en cmp-hero" : "cmp-cap-ja cmp-hero", cx: 360, baseline: 400.6, width: cap.width });
    placeVector(stage, mark, [210, 468, 264.5, 511.5]);
    placeVector(stage, type, [283, 468, 510.5, 511]);
  } else {
    placeText(stage, { text: shot.label, className: "cmp-label", cx: 720, baseline: 83.7 });
    placeVector(stage, mark, [711, 107.5, 728.5, 120.5]);
    placeText(stage, { text: cap.text, className: en ? "cmp-cap-en" : "cmp-cap-ja", cx: 720, baseline: en ? 178.8 : 181.8, width: cap.width });
  }
}
