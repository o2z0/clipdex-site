// 窓に出す行を、デモの中身と画面の状態から決める純関数。DOM も時計も持たない。

// 相対時刻 (ClipDex/Store/RelativeTimeFormatter.swift と同じ切り方: 60 秒未満 = たった今、分・時は切り捨て)。
export function relativeTime(at, now, ui) {
  const elapsed = (Date.parse(now) - Date.parse(at)) / 1000;
  if (elapsed < 60) return ui["Just now"];
  const minutes = Math.floor(elapsed / 60);
  if (minutes < 60) return plural(ui, "%lld min ago", minutes);
  const hours = Math.floor(elapsed / 3600);
  if (hours < 24) return plural(ui, "%lld hr ago", hours);
  if (dayIndex(at, now) === dayIndex(now, now) - 1) return ui["Yesterday"];
  const [, m, d] = localParts(at, now);
  return ui["Yesterday"] === "昨日" ? `${m}月${d}日` : `${MONTHS[m - 1]} ${d}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function plural(ui, key, n) {
  const one = ui[`${key}#one`];
  return (n === 1 && one ? one : ui[key]).replace("%lld", String(n));
}

// now の文字列に書かれた時差 (+09:00) を、その場の「暦」とみなす。
function offsetMinutes(now) {
  const m = /([+-])(\d\d):(\d\d)$/.exec(now);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

function localParts(at, now) {
  const d = new Date(Date.parse(at) + offsetMinutes(now) * 60000);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}

function dayIndex(at, now) {
  return Math.floor((Date.parse(at) + offsetMinutes(now) * 60000) / 86400000);
}

function hits(text, query) {
  if (!query || !text) return [];
  const hay = text.toLowerCase();
  const needle = query.toLowerCase();
  const out = [];
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + needle.length)) {
    out.push([i, i + needle.length]);
  }
  return out;
}

function passesTokens(row, tokens, now) {
  for (const t of tokens) {
    if (t.axis === "date" && t.value === "today" && dayIndex(row.at, now) !== dayIndex(now, now)) return false;
    if (t.axis === "app" && row.app !== t.value) return false;
    if (t.axis === "group" && row.group !== t.value) return false;
  }
  return true;
}

function clipRow(clip, data, now) {
  const row = {
    kind: "clip",
    app: clip.app,
    appName: data.apps?.[clip.app] ?? clip.app,
    meta: relativeTime(clip.at ?? now, now, data.ui),
    at: clip.at ?? now,
  };
  if (clip.image) {
    return { ...row, title: clip.image.name, sub: `${clip.image.w}×${clip.image.h}`, image: clip.image };
  }
  return { ...row, title: clip.text, sub: "" };
}

function snippetRow(snippet, data, now) {
  const row = { kind: "snippet", key: snippet.key, title: snippet.title, group: snippet.group, at: snippet.at ?? now, meta: "" };
  if (snippet.image) return { ...row, sub: "", image: snippet.image };
  return { ...row, sub: snippet.body };
}

// 履歴から登録したときの題 = 本文の最初の空でない行、40 字まで、前後の空白を落とす (SnippetPromotion.swift:5-50)。
// 題が空なら本文の先頭 40 字 (AppCoordinator.swift:1169)
export function promotionTitle(body) {
  for (const line of body.split("\n")) {
    const t = [...line.replace(/^[\t\p{Zs}]+/u, "")].slice(0, 40).join("").replace(/[\t\p{Zs}]+$/u, ""); // CharacterSet.whitespaces = タブ + Zs
    if (t) return t;
  }
  return [...body].slice(0, 40).join("");
}

// 登録したものの並び。履歴から登録した行 (addedSnippets、古い順) は全体の先頭に入る = order が最小
// (AppCoordinator.swift:1130-1132,1171-1174)。後から足したものほど上。削除した行 (removed = DATA[lang].snippets の添字) は抜く
export function snippetList(data, { addedSnippets = [], removed = [] } = {}) {
  const added = addedSnippets.map((a, i) => ({ kind: "text", key: `added-${i}`, group: a.group ?? null, title: promotionTitle(a.text), body: a.text, app: a.app }));
  const gone = new Set(removed);
  return [...added.reverse(), ...data.snippets.map((s, i) => ({ ...s, key: i })).filter((s) => !gone.has(s.key))];
}

// 上限の帯 (CapStatusFooter.swift / CapStatusLine.swift) の 2 項目。件数はタブに関係なく全体。
// 上限: Free = テキスト 10 / 素材 5、Pro = どちらも 300 (SnippetLimit.swift:6-7,31-36)。
// 残り 2 件以下は警告色 (CapStatusLine.swift:15,123-127)。tier の既定は Free (入口)、FEATURES は Pro
export const CAP_LIMITS = { free: { text: 10, media: 5 }, pro: { text: 300, media: 300 } };
export function capBand(data, view = {}, tier = "free") {
  const list = snippetList(data, view);
  const text = list.filter((x) => !x.image).length;
  const limits = CAP_LIMITS[tier] ?? CAP_LIMITS.free;
  const item = (key, n, limit) => ({ key, n, limit, warn: limit - n <= 2 });
  return [item("Text %lld / %lld", text, limits.text), item("Media %lld / %lld", list.length - text, limits.media)];
}

// 削除のあとに選ぶ行 (削除後の一覧の添字)。消えた行の直後で残る行、無ければ最後に残る行、全部消えたら null
// (RowSelectionSuccessor.swift:9-17、ClipPageView.swift:842-849)
export function selectionAfterDelete(count, deleting) {
  const del = new Set(deleting.filter((i) => i >= 0 && i < count));
  if (!del.size) return null;
  const last = Math.max(...del);
  const surviving = [...Array(count).keys()].filter((i) => !del.has(i));
  if (!surviving.length) return null;
  const target = surviving.find((i) => i > last) ?? surviving[surviving.length - 1];
  return surviving.indexOf(target);
}

// tab: "history" | "all" | グループの id。query は部分一致 (大小文字を区別しない)。
export function visibleRows(data, { tab = "history", query = "", tokens = [], added = [], addedSnippets = [], removed = [], now = data.now } = {}) {
  let rows;
  if (tab === "history") {
    rows = [...added.slice().reverse(), ...data.clips].map((c) => clipRow(c, data, now));
  } else {
    const all = snippetList(data, { addedSnippets, removed });
    const list = tab === "all" ? all : all.filter((s) => s.group === tab);
    rows = list.map((s) => snippetRow(s, data, now));
  }
  rows = rows.filter((r) => passesTokens(r, tokens, now));
  if (!query) return rows;
  const out = [];
  for (const r of rows) {
    const inTitle = hits(r.title, query);
    const inSub = hits(r.sub, query);
    if (inSub.length && r.kind === "snippet") out.push({ ...r, hit: inSub, hitField: "sub" });
    else if (inTitle.length) out.push({ ...r, hit: inTitle, hitField: "title" });
    else if (inSub.length) out.push({ ...r, hit: inSub, hitField: "sub" });
  }
  return out;
}

// ---------------------------------------------------------------- レポート
// 期間 (ReportPageView.swift:16-119 / AppCoordinator.swift:2641-2720、範囲は PeriodReportAggregator.swift:18-88):
//   today = 今日 1 日 / week = 今日を含む 7 日 / last4 = 今日を含む 28 日 / month = 暦月 / year = 暦年。
//   今月と今年は暦の区切りの末日まで数える (範囲の表示も末日まで)。日付は基準日 now の時差の暦で切る。
// 内訳はコピー回数の多い順 → 同数は bundleId の昇順、上位 5 + その他 (AppBreakdownSlice.swift:14-57)。
// % の分母は内訳に並ぶアプリの合計 (AppBreakdownList.swift:31)。文字数は App Store 版 = コピーの文字数、
// フル版 = ペーストの文字数 (ReportView.swift:117-127) なので両方返す。ヒートマップは今日だけ無い (ReportPageView.swift:80-95)、
// axis は App Store 版 = "copy"、フル版 = "paste"。
export const PERIODS = ["today", "week", "last4", "month", "year"];

const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
export function periodRange(now, period) {
  const local = Date.parse(now) + offsetMinutes(now) * 60000;           // now の暦の 0 時起点で数える
  const today = ymd(local);
  const back = (n) => ymd(local - n * 86400000);
  const [y, m] = today.split("-").map(Number);
  switch (period) {
    case "today": return [today, today];
    case "week": return [back(6), today];
    case "last4": return [back(27), today];
    case "month": return [`${today.slice(0, 7)}-01`, ymd(Date.UTC(y, m, 0))];   // 翌月 0 日 = 今月の末日
    case "year": return [`${y}-01-01`, `${y}-12-31`];
    default: throw new Error(`期間が不明: ${period}`);
  }
}

// 種類の内訳: 0 件は出さない、多い順、同数はコード → URL → 数値 → 自然文 (TypeBreakdownSlice.swift:12-40)
const TYPE_ORDER = [["code", "Code"], ["url", null], ["number", "Number"], ["natural", "Natural Language"]];

export function reportFigures(data, period = "week", { axis = "copy" } = {}) {
  const [from, to] = periodRange(data.now, period);
  const days = data.daily.filter((d) => d.date >= from && d.date <= to);
  const counts = new Map();
  const types = new Map();
  let copies = 0, chars = 0, pastes = 0, pasteChars = 0;
  const heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const d of days) {
    copies += d.copy;
    pastes += d.paste ?? 0;
    pasteChars += d.pasteCharsTotal ?? 0;
    for (const [bundle, a] of Object.entries(d.apps)) {
      counts.set(bundle, (counts.get(bundle) ?? 0) + a.copyCount);
      chars += a.copyChars;
    }
    for (const [k, n] of Object.entries(d.types ?? {})) types.set(k, (types.get(k) ?? 0) + n);
    const weekday = (new Date(`${d.date}T00:00:00Z`).getUTCDay() + 6) % 7; // 月曜 = 0 (HeatmapAggregator.swift:7-20)
    for (const [h, n] of Object.entries((axis === "paste" ? d.hourlyPaste : d.hourlyCopy) ?? {})) heat[weekday][Number(h)] += n;
  }
  const sorted = [...counts].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const top = sorted.slice(0, 5).map(([bundle, count]) => ({ bundle, count }));
  const rest = sorted.slice(5).reduce((n, [, c]) => n + c, 0);
  if (rest) top.push({ bundle: null, count: rest });
  const share = (list) => {
    const total = list.reduce((n, a) => n + a.count, 0);
    return list.map((a) => {
      const p = (a.count / total) * 100;
      return { ...a, ratio: p / 100, percent: p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%` };
    });
  };
  const byApp = share(top).map((a) => ({
    ...a,
    name: a.bundle ? a.bundle.slice(a.bundle.lastIndexOf(".") + 1) : (data.ui?.["Other"] ?? "Other"), // bundleId の最後の . の後ろ (AppBreakdownSlice.swift:60-65)
  }));
  const byType = share(TYPE_ORDER
    .map(([key, label], order) => ({ key, name: label ? (data.ui?.[label] ?? label) : "URL", count: types.get(key) ?? 0, order }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count || a.order - b.order))
    .map(({ order, ...t }) => t);
  const out = { byApp, byType, copies, chars, pastes, pasteChars, range: from === to ? from : `${from}–${to}` };
  if (period !== "today") Object.assign(out, { heat, heatMax: Math.max(...heat.flat()) });
  return out;
}

// 段 = min(2, ⌊count / max × 3⌋) で [0.30, 0.62, 0.95]、0 は 0.06 (HeatmapAggregator.swift:43-54)
export function heatAlpha(count, max) {
  if (!count || !max) return 0.06;
  return [0.30, 0.62, 0.95][Math.min(2, Math.floor((count / max) * 3))];
}

// バーの幅 = 枠 × (8 + p × 0.92)% (BreakdownBarRow.swift:7-11)
export function barRatio(percent) {
  return (8 + percent * 0.92) / 100;
}

// ---------------------------------------------------------------- 横断検索 (CrossSearchTable.swift)
// 履歴の本文は FTS5 の snippet() で切る (ClipHistoryStore.swift:1214、前後 24 トークン)。trigram は 1 字ごとに
// トークンが出るので 24 トークン = 26 字。切った端に ASCII の "..." を付ける。窓は一致が収まる位置に寄せる
// (実際の snippet() の窓選びの近似。一致が先頭 26 字に入る素材 D の例は先頭から)。
const SNIPPET_CHARS = 26;
function ftsSnippet(text, ranges) {
  if (text.length <= SNIPPET_CHARS || !ranges.length) return { text, ranges };
  const [s, e] = ranges[0];
  const start = e <= SNIPPET_CHARS ? 0 : Math.max(0, Math.min(text.length - SNIPPET_CHARS, s - Math.floor((SNIPPET_CHARS - (e - s)) / 2)));
  const end = start + SNIPPET_CHARS;
  const pre = start > 0 ? "..." : "";
  const out = pre + text.slice(start, end) + (end < text.length ? "..." : "");
  const shifted = ranges
    .filter(([a, b]) => a >= start && b <= end)
    .map(([a, b]) => [a - start + pre.length, b - start + pre.length]);
  return { text: out, ranges: shifted };
}

// タブに関係なく 履歴 と 登録したもの の 2 節を返す (異軸 AND / 同軸 OR は token が 1 つの範囲のみ)
export function searchSections(data, { query = "", tokens = [], added = [], addedSnippets = [], removed = [], now = data.now } = {}) {
  const history = visibleRows(data, { tab: "history", query, tokens, added, now }).map((r) => {
    if (r.hitField !== "title") return r;
    const cut = ftsSnippet(r.title, r.hit);
    return { ...r, title: cut.text, hit: cut.ranges };
  });
  const saved = visibleRows(data, { tab: "all", query, tokens, addedSnippets, removed, now });
  return { history, saved };
}

// フィルタの一覧のアプリ = 履歴の各アプリの最後のコピーの新しい順 (同時刻は bundleId の昇順)、9 個まで
// (ClipHistoryStore.swift:1389-1393、SearchFilterPopover.swift:22,49,72)
export function filterApps(data) {
  const last = new Map();
  for (const c of data.clips) {
    const t = Date.parse(c.at);
    if (!last.has(c.app) || last.get(c.app) < t) last.set(c.app, t);
  }
  const sorted = [...last].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return { apps: sorted.slice(0, 9).map(([bundle]) => ({ bundle, name: data.apps?.[bundle] ?? bundle })), more: sorted.length > 9 };
}
