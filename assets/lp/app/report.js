// レポートのページ (週次)。統合窓のカードの中身を差し替える。寸法は 12-08 の素材 F を測った値 (窓の座標、pt)。
// 出どころの Swift: ReportView.swift / ReportSummaryCards.swift / AppBreakdownList.swift / BreakdownBarRow.swift /
// HeatmapView.swift (ClipDex HEAD de4b36fc)。
import { reportFigures, heatAlpha, barRatio } from "./model.js";
import { text } from "./main-window.js";

function el(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label != null) node.append(text(String(label)));
  return node;
}

const PERIODS = ["Today", "Weekly", "Last 4 Weeks", "This Month", "This Year"];
const WEEKDAYS = { ja: ["月", "火", "水", "木", "金", "土", "日"], en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] };

// 上の帯 (期間のチップと書き出しボタン)。カードの中、区切り線の上
export function reportHeader(ui, iconUrl) {
  const head = el("div", "cdx-report-head");
  const chips = el("div", "cdx-report-periods");
  for (const key of PERIODS) {
    // ラベルは span に包む。flex の中に裸で置くと、和文の span の間の空白が別の flex item になって消える
    const c = el("div", "cdx-chip");
    c.append(el("span", "", ui[key]));
    c.setAttribute("aria-selected", String(key === "Weekly"));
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

export function reportBody(data, lang) {
  const ui = data.ui;
  const f = reportFigures(data, "week");
  const body = el("div", "cdx-report");

  body.append(el("div", "cdx-report-title", ui["Weekly Report"]), el("div", "cdx-report-range", `${f.range} ${ui["(Last 7 Days)"]}`));

  const counters = el("div", "cdx-report-counters");
  for (const [label, value] of [[ui["Copies"], f.copies], [ui["Characters"], f.chars]]) {
    const c = el("div", "cdx-report-counter");
    c.append(el("div", "cdx-report-counter-label", label), el("div", "cdx-report-counter-value", value.toLocaleString("en-US")));
    counters.append(c);
  }

  const apps = el("section", "cdx-report-apps");
  apps.append(el("div", "cdx-report-h", ui["Current Period Copies by App"]));
  f.byApp.forEach((a, i) => {
    const row = el("div", "cdx-report-bar-row");
    const track = el("div", "cdx-report-track");
    const fill = el("div", "cdx-report-fill", a.percent);
    fill.style.width = `${(barRatio(a.ratio * 100) * 100).toFixed(4)}%`;
    if (i > 0) fill.dataset.rank = "rest";
    track.append(fill);
    row.append(el("div", "cdx-report-app", a.name), track, el("div", "cdx-report-count", a.count));
    apps.append(row);
  });

  const heat = el("section", "cdx-report-heat");
  heat.append(el("div", "cdx-report-h", ui["Hourly Heatmap (Copy)"]));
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

  body.append(counters, apps, heat);
  return body;
}
