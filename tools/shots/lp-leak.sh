#!/usr/bin/env bash
# 窓の部品が LP のページの CSS に引きずられていないかの検査。
# 同じ場面を「部品の CSS だけ」と「LP の tokens.css + lp.css も読んだ」で撮り、差分の最大値と平均を出す。
# 合格 = どの場面も YMAX 2 以下 (文字の縁の 1 階調のゆらぎは許す。漏れは 80 以上の差になる)。   bash tools/shots/lp-leak.sh [出力先]
# 「部品の CSS だけ」は 2 回撮る。拡大・縮小した窓の縁は撮るたびにラスタライズが揺れる (フル版の最後の場面で
# 同じ条件どうしでも YMAX 12、2026-12-11 実測) ので、2 回の差 (= ぶれの幅) までは許し、近いほうの回と比べる。
set -euo pipefail
cd "$(dirname "$0")/../.."
out="${1:-$(mktemp -d)}"
ids="${LEAK_IDS:-A,B,C,D,E,F,A-en,B-en,C-en,D-en,E-en,F-en,desk,desk-en,hero-mas,hero-mas-en,hero-full,hero-full-en,hero-full-pick,hero-full-end,hero-full-end-en,hero-mas-filter,hero-mas-filter-en,features-mas-ja,features-mas-en,features-full-ja,features-full-en}"
node tools/shots/render.mjs --mode bare --only "$ids" --out "$out/plain" >/dev/null
node tools/shots/render.mjs --mode bare --only "$ids" --out "$out/plain2" >/dev/null
node tools/shots/render.mjs --mode bare --only "$ids" --out "$out/lp" --lp >/dev/null
ymax() {
  ffmpeg -v info -i "$1" -i "$2" -lavfi "[0][1]blend=all_mode=difference,format=gray,signalstats,metadata=print" -f null - 2>&1 |
    grep -oE "YMAX=[0-9.]+" | cut -d= -f2
}
fail=0
for id in ${ids//,/ }; do
  a=$(ymax "$out/plain/$id.png" "$out/lp/$id.png")
  b=$(ymax "$out/plain2/$id.png" "$out/lp/$id.png")
  noise=$(ymax "$out/plain/$id.png" "$out/plain2/$id.png")
  echo "$id YMAX=$(awk -v a="$a" -v b="$b" 'BEGIN { print (a < b ? a : b) }') ぶれ=$noise"
  awk -v a="$a" -v b="$b" -v n="$noise" 'BEGIN { m = a < b ? a : b; t = n > 2 ? n : 2; exit !(m <= t) }' || fail=1
done
echo "画像: $out"
exit $fail
