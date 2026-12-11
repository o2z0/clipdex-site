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
px() { awk -v v="$1" 'BEGIN { printf "%d", v * 2 + 0.5 }'; }   # pt (小数可) → 2x の px (四捨五入)
cut() { local name="$1" file="$3"; local s; s="$(srgb "$file")"
  sips -c "$(px "$7")" "$(px "$6")" --cropOffset "$(px "$5")" "$(px "$4")" "$s" --out "$dest/$name.png" >/dev/null; }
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
# 素材 F: レポートのページのナビ (選択が入れ替わる) と書き出しボタン 3 つ (macOS 標準のボタン、PDF は Free で無効)
cut nav-clipboard-off window ja/F-report-dark.png 20 110 24 30
cut nav-report-on     selected ja/F-report-dark.png 20 148 24 30
cut report-export     card   ja/F-report-dark.png 960 60 144 29
# 素材 B: 登録した写真 (サムネは枠と角丸ごと)
cut asset-202600220022 clip ja/B-all-dark.png 276 200 64 64
cut asset-home-0220    clip ja/B-all-dark.png 276 320 64 64
cut asset-car-002      clip ja/B-all-dark.png 276 440 64 64
# 素材 B: 選んでいないチップの時計 (カードの地)
cut clock-off          card   ja/B-all-dark.png 272 110 16 16
# 素材 C (ライト): 窓まわりのアイコンはライトの地ごと切り直す (名前の末尾 -light、main-window.js の CHROME)
cut traffic-light        window   ja/C-teikei-light.png 12 12 72 22
cut sidebar-toggle-light window   ja/C-teikei-light.png 90 8 30 30
cut logo-light           window   ja/C-teikei-light.png 16 48 160 30
cut nav-clipboard-light  selected ja/C-teikei-light.png 20 110 24 30
cut nav-report-light     window   ja/C-teikei-light.png 20 148 24 30
cut nav-settings-light   window   ja/C-teikei-light.png 20 816 24 30
cut search-light         card     ja/C-teikei-light.png 272 70 16 16
cut filter-light         card     ja/C-teikei-light.png 1226 70 16 16
cut plus-light           card     ja/C-teikei-light.png 662 110 16 16
cut clock-off-light      card     ja/C-teikei-light.png 272 110 16 16
# 素材 D: 横断検索。検索窓の token (地 = 白α0.08 の箱)・消去ボタン・token があるときの明るいフィルタ (カードの地)
D=ja/D-search-popover-dark.png
cut traffic-inactive   window $D 12 12 72 22
cut tok-cal            token  $D 304 70 12 16
cut tok-x              token  $D 345 70 16 16
cut clear              card   $D 1202 70 16 16
cut filter-on          card   $D 1224 70 16 16
cut app-com.tinyspeck.slackmacgap clip $D 276 168 14 14
cut app-com.apple.mail clip en/D-search-popover-dark.png 276 168 14 14
# フィルタの一覧のチップ (地 #282828、選択中の「今日」は白α0.08)。列は x=1064 / 1178.67 / 1293.33、行のピッチ 28、
# アイコンはチップの左 8・上 4 から。幅 = 文字の始まり − 4 − 左 8 (記号ごとに違う: … 14 / folder・tray 17 / calendar 15)
cut chip-app-com.figma.Desktop       chip $D 1072 132 14 14
cut chip-app-com.apple.Safari        chip $D 1072 160 14 14
cut chip-app-com.microsoft.VSCode    chip $D 1072 188 14 14
cut chip-app-com.apple.finder        chip $D 1186.67 132 14 14
cut chip-app-com.tinyspeck.slackmacgap chip $D 1186.67 160 14 14
cut chip-app-notion.id               chip $D 1186.67 188 14 14
cut chip-app-com.apple.dt.Xcode      chip $D 1301.33 132 14 14
cut chip-app-com.apple.Notes         chip $D 1301.33 160 14 14
cut chip-app-com.apple.mail          chip $D 1301.33 188 14 14
cut chip-more          chip   $D 1072 216 14 14
cut chip-folder        chip   $D 1072 270 17 14
cut chip-tray          chip   $D 1072 298 17 14
cut chip-cal-on        chipon $D 1072 352 15 14
cut chip-cal           chip   $D 1072 380 15 14
# 素材 E: ピッカーの閉じるボタン (地 #181818) と、プレビューの写真 (aspect fit の実際の外形 x 112〜294)
cut picker-close       card   ja/E-picker-dark.png 16 16 14 14
cut preview-car-002    photo  ja/E-picker-dark.png 112 46 182 274

python3 "$(dirname "$0")/strip-png.py" "$dest"/*.png
ls "$dest" | wc -l

# フル版の入口の実演: ペースト記録のナビ (1.3 の素材には無いので、10-09 のフル版 LP の撮影から切る)。
# この 2 枚は窓の上端が 1.3 の素材より 6pt 下 (タイトル帯の差、nav-clipboard-off との差分の最小で実測) なので y に +6。
# 1.3 の座標では ペースト記録 = 2 行目 (y=146)、レポートは 3 行目 (y=184) に下がる (MainPage.swift:12 visibleCases)
site="$(cd "$(dirname "$0")/../.." && pwd)/assets"
srgb_site() { local f="$tmp/site_$1"; [ -f "$f" ] || sips --matchTo "/System/Library/ColorSync/Profiles/sRGB Profile.icc" "$site/$1" --out "$f" >/dev/null; echo "$f"; }
cut_site() { local s; s="$(srgb_site "$3")"
  sips -c "$(px "$7")" "$(px "$6")" --cropOffset "$(px "$5")" "$(px "$4")" "$s" --out "$dest/$1.png" >/dev/null; }
cut_site nav-archive    window   full-report-paste.png 20 154 24 30
cut_site nav-archive-on selected full-archive.png      20 154 24 30
