#!/usr/bin/env bash
# 窓の部品が LP のページの CSS に引きずられていないかの検査。
# 同じ場面を「部品の CSS だけ」と「LP の tokens.css + lp.css も読んだ」で撮り、差分の最大値と平均を出す。
# 合格 = どの場面も YMAX 2 以下 (文字の縁の 1 階調のゆらぎは許す。漏れは 80 以上の差になる)。   bash tools/shots/lp-leak.sh [出力先]
set -euo pipefail
cd "$(dirname "$0")/../.."
out="${1:-$(mktemp -d)}"
ids="A,B,C,D,E,F,A-en,B-en,C-en,D-en,E-en,F-en,desk,desk-en,hero-mas,hero-mas-en"
node tools/shots/render.mjs --mode bare --only "$ids" --out "$out/plain" >/dev/null
node tools/shots/render.mjs --mode bare --only "$ids" --out "$out/lp" --lp >/dev/null
fail=0
for id in ${ids//,/ }; do
  stats=$(ffmpeg -v info -i "$out/plain/$id.png" -i "$out/lp/$id.png" \
    -lavfi "[0][1]blend=all_mode=difference,format=gray,signalstats,metadata=print" -f null - 2>&1 |
    grep -oE "YMAX=[0-9.]+|YAVG=[0-9.]+" | tr '\n' ' ')
  echo "$id $stats"
  max=$(printf '%s' "$stats" | grep -oE "YMAX=[0-9.]+" | cut -d= -f2)
  awk -v m="$max" 'BEGIN { exit !(m <= 2) }' || fail=1
done
echo "画像: $out"
exit $fail
