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
  const row = { kind: "snippet", title: snippet.title, group: snippet.group, at: snippet.at ?? now, meta: "" };
  if (snippet.image) return { ...row, sub: "", image: snippet.image };
  return { ...row, sub: snippet.body };
}

// tab: "history" | "all" | グループの id。query は部分一致 (大小文字を区別しない)。
export function visibleRows(data, { tab = "history", query = "", tokens = [], added = [], now = data.now } = {}) {
  let rows;
  if (tab === "history") {
    rows = [...added.slice().reverse(), ...data.clips].map((c) => clipRow(c, data, now));
  } else {
    const list = tab === "all" ? data.snippets : data.snippets.filter((s) => s.group === tab);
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
