// レポートのページ。統合窓のカードの中身を差し替える。寸法は 12-08 の素材 F (週次) を測った値 (窓の座標、pt)。
// 出どころの Swift: ReportView.swift / ReportPageView.swift / AppBreakdownList.swift / TypeBreakdownList.swift /
// BreakdownBarRow.swift / HeatmapView.swift (ClipDex HEAD de4b36fc)。
// 期間 (period) は model.js の PERIODS。週次以外とフル版の並びは素材が無く、コードの並び (VStack spacing 24) から組む。
import { reportFigures, heatAlpha, barRatio } from "./model.js";
import { text } from "./main-window.js";

function el(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label != null) node.append(text(String(label)));
  return node;
}

// 期間のチップの文言 (ReportPageView.swift:25-33)。台本の的 [data-demo="period-<文言のキー>"] もこれ
export const PERIOD_KEYS = { today: "Today", week: "Weekly", last4: "Last 4 Weeks", month: "This Month", year: "This Year" };
const CHIP_KEYS = Object.values(PERIOD_KEYS);
// 見出しと範囲の添え書き (ReportPageView.swift:54-62,106-119)。今月・今年は暦の書式 (yMMMM / y) を括弧で包む
const TITLE_KEYS = { today: "Today’s Report", week: "Weekly Report", last4: "Last 4 Weeks Report", month: "This Month’s Report", year: "This Year’s Report" };
function periodLabel(ui, lang, period, startDate) {
  if (period === "today") return ui["(Today)"];
  if (period === "week") return ui["(Last 7 Days)"];
  if (period === "last4") return ui["(Last 28 Days)"];
  const date = new Date(`${startDate}T00:00:00Z`);
  const opts = period === "month" ? { year: "numeric", month: "long", timeZone: "UTC" } : { year: "numeric", timeZone: "UTC" };
  return `(${new Intl.DateTimeFormat(lang === "ja" ? "ja-JP" : "en-US", opts).format(date)})`;
}
const WEEKDAYS = { ja: ["月", "火", "水", "木", "金", "土", "日"], en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] };

// 上の帯 (期間のチップと書き出しボタン)。カードの中、区切り線の上
export function reportHeader(ui, iconUrl) {
  const head = el("div", "cdx-report-head");
  const chips = el("div", "cdx-report-periods");
  for (const key of CHIP_KEYS) {
    // ラベルは span に包む。flex の中に裸で置くと、和文の span の間の空白が別の flex item になって消える
    const c = el("div", "cdx-chip");
    c.append(el("span", "", ui[key]));
    c.setAttribute("aria-selected", String(key === "Weekly"));   // 選択は setReportPeriod で描き直す
    c.dataset.demo = `period-${key}`;
    chips.append(c);
  }
  const exp = document.createElement("img");
  exp.className = "cdx-report-export";
  exp.src = iconUrl("report-export");
  exp.alt = "";
  head.append(chips, exp);
  return head;
}

// 期間のチップの選択だけを描き直す
export function setReportPeriod(head, period) {
  for (const c of head.querySelectorAll(".cdx-chip")) c.setAttribute("aria-selected", String(c.dataset.demo === `period-${PERIOD_KEYS[period]}`));
}

// 内訳の箱の高さ = 見出しの帯 40 + 行 26 × n + 間 6 × (n − 1) + 下 16 (週次の 4 行で 178 = 素材 F)
const listHeight = (n) => 40 + n * 26 + Math.max(0, n - 1) * 6 + 16;

// 棒の内訳 (AppBreakdownList / TypeBreakdownList は同じ形、BreakdownBarRow で 1 位だけ濃い)
function breakdown(title, slices) {
  const box = el("div", "cdx-report-apps");
  box.append(el("div", "cdx-report-h", title));
  slices.forEach((a, i) => {
    const row = el("div", "cdx-report-bar-row");
    const track = el("div", "cdx-report-track");
    const fill = el("div", "cdx-report-fill", a.percent);
    fill.style.width = `${(barRatio(a.ratio * 100) * 100).toFixed(4)}%`;
    if (i > 0) fill.dataset.rank = "rest";
    track.append(fill);
    row.append(el("div", "cdx-report-app", a.name), track, el("div", "cdx-report-count", a.count));
    box.append(row);
  });
  return box;
}

// period: "today" | "week" | "last4" | "month" | "year" (既定は週次 = 入口とスクショの絵)。
// edition: "full" は ペースト記録のある版の並び = 回数 3 枚 (コピー・ペースト・文字数 = ペーストの文字数)、
// 種類の内訳、PASTE 軸のヒートマップ (ReportView.swift:59-73,117-127、ReportPageView.swift:80-93)
export function reportBody(data, lang, { period = "week", edition = "mas" } = {}) {
  const ui = data.ui;
  const full = edition === "full";
  const f = reportFigures(data, period, { axis: full ? "paste" : "copy" });
  const body = el("div", "cdx-report");
  body.dataset.period = period;

  const start = f.range.slice(0, 10);
  body.append(el("div", "cdx-report-title", ui[TITLE_KEYS[period]]), el("div", "cdx-report-range", `${f.range} ${periodLabel(ui, lang, period, start)}`));

  const counters = el("div", "cdx-report-counters");
  const values = full
    ? [[ui["Copies"], f.copies], [ui["Pastes"], f.pastes], [ui["Characters"], f.pasteChars]]
    : [[ui["Copies"], f.copies], [ui["Characters"], f.chars]];
  for (const [label, value] of values) {
    const c = el("div", "cdx-report-counter");
    c.append(el("div", "cdx-report-counter-label", label), el("div", "cdx-report-counter-value", value.toLocaleString("en-US")));
    counters.append(c);
  }

  // 縦の並び: 回数 (top 80、高さ 68) → 間 24 → 内訳 → 間 24 → (フル版) 種類 → 間 24 → ヒートマップ (VStack spacing 24)
  const blocks = [counters];
  let top = 80 + 68 + 24;
  const place = (node, height) => {
    node.style.top = `${top}px`;
    node.style.height = `${height}px`;
    top += height + 24;
    blocks.push(node);
  };
  place(breakdown(ui["Current Period Copies by App"], f.byApp), listHeight(f.byApp.length));
  if (full) place(breakdown(ui["Current Period Pastes by Type"], f.byType), listHeight(f.byType.length));
  if (!f.heat) { body.append(...blocks); return body; }   // 今日はヒートマップなし

  const heat = el("div", "cdx-report-heat");
  heat.append(el("div", "cdx-report-h", ui[full ? "Hourly Heatmap (Paste)" : "Hourly Heatmap (Copy)"]));
  const grid = el("div", "cdx-heat-grid");
  f.heat.forEach((hours, d) => {
    grid.append(el("div", "cdx-heat-day", WEEKDAYS[lang][d]));
    for (const n of hours) {
      const cell = el("div", "cdx-heat-cell");
      cell.style.setProperty("--a", heatAlpha(n, f.heatMax));
      grid.append(cell);
    }
  });
  const hours = el("div", "cdx-heat-hours");
  for (let h = 0; h < 24; h += 3) {
    const t = el("span", "", h);
    t.style.left = `${h * 25 + 10}px`;
    hours.append(t);
  }
  const legend = el("div", "cdx-heat-legend");
  legend.append(el("span", "", ui["Low"]));
  for (const a of [0.06, 0.30, 0.62, 0.95]) {
    const s = el("i", "cdx-heat-cell");
    s.style.setProperty("--a", a);
    legend.append(s);
  }
  legend.append(el("span", "", ui["High"]));
  heat.append(grid, hours, legend);
  place(heat, 255);

  body.append(...blocks);
  return body;
}
