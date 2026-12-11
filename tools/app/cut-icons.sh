#!/bin/bash
# 実機の素材から、SF Symbols のアイコン・アプリのアイコン・サムネを 2x で切り出す (plan: 素材から 2x で切り出し)。
#   bash tools/app/cut-icons.sh
# 座標は pt (窓の左上原点、素材 = 2x の窓キャプチャ)。sRGB に移した写しから切る。下地ごと切るので、
# 同じ下地の上に置く前提 (面の名前を表の 2 列目に書く)。
set -euo pipefail
src="${SHOTS_SRC:-$HOME/Downloads/_ScreenShot/Clipdex/1.3}"
dest="$(cd "$(dirname "$0")/../.." && pwd)/assets/lp/app/icons"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir -p "$dest"
srgb() { local f="$tmp/$(echo "$1" | tr / _)"; [ -f "$f" ] || sips --matchTo "/System/Library/ColorSync/Profiles/sRGB Profile.icc" "$src/$1" --out "$f" >/dev/null; echo "$f"; }
# 名前 下地 素材 x y w h (pt)
cut() { local name="$1" file="$3" x="$4" y="$5" w="$6" h="$7"; local s; s="$(srgb "$file")"
  sips -c $((h*2)) $((w*2)) --cropOffset $((y*2)) $((x*2)) "$s" --out "$dest/$name.png" >/dev/null; }
# 窓の地 (#1F1F1F)
cut traffic        window   ja/A-history-dark.png 12 12 72 22
cut sidebar-toggle window   ja/A-history-dark.png 90 8 30 30
cut logo           window   ja/A-history-dark.png 16 48 160 30
cut nav-report     window   ja/A-history-dark.png 20 148 24 30
cut nav-settings   window   ja/A-history-dark.png 20 816 24 30
# 選択中のナビの塗り (白α0.08)
cut nav-clipboard  selected ja/A-history-dark.png 20 110 24 30
# カードの地 (#181818)
cut search         card     ja/A-history-dark.png 272 70 16 16
cut filter         card     ja/A-history-dark.png 1226 70 16 16
cut plus           card     ja/A-history-dark.png 662 110 16 16
cut clock          chip     ja/A-history-dark.png 272 110 16 16
# クリップのカードの地 (白α0.035)
cut app-com.figma.Desktop  clip ja/A-history-dark.png 276 177 14 14
cut app-com.apple.finder   clip ja/A-history-dark.png 276 297 14 14
cut app-com.apple.dt.Xcode clip ja/A-history-dark.png 276 657 14 14
cut app-com.apple.Safari   clip ja/A-history-dark.png 276 777 14 14
cut thumb-logo         clip ja/A-history-dark.png 276 320 64 64
cut thumb-chart        clip ja/A-history-dark.png 276 440 64 64
cut thumb-note         clip ja/A-history-dark.png 276 560 64 64
cut link               tile ja/A-history-dark.png 296 820 24 24

python3 "$(dirname "$0")/strip-png.py" "$dest"/*.png
ls "$dest" | wc -l
