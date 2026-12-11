#!/bin/bash
# 実機の素材と HTML から撮った画像を重ねて比べる。
#   bash tools/shots/compare.sh <素材.png> <html.png> [出力 dir]
# ① 素材を sRGB に変換した写し (素材そのものは書き換えない) ② ffmpeg の difference で差分画像
# ③ ClipDex の tools/ui/diff.sh で、帯ごとに境界の Δpt (BANDS_<名前> の環境変数で帯を足せる)
set -uo pipefail
clipdex="${CLIPDEX:-$HOME/Project-local/2026/ClipDex}"
ref="$1"; html="$2"; out="${3:-$(dirname "$html")/compare}"
mkdir -p "$out"
name="$(basename "$html" .png)"
srgb="$out/$name-ref-srgb.png"
# 素材は Display P3。角丸の外が透明なので flatten-srgb.swift (不透明が前提) は使えない。sips で色だけ sRGB に移す
sips --matchTo "/System/Library/ColorSync/Profiles/sRGB Profile.icc" "$ref" --out "$srgb" >/dev/null || exit 1
rw=$(sips -g pixelWidth "$srgb" | awk '/pixelWidth/{print $2}'); rh=$(sips -g pixelHeight "$srgb" | awk '/pixelHeight/{print $2}')
hw=$(sips -g pixelWidth "$html" | awk '/pixelWidth/{print $2}'); hh=$(sips -g pixelHeight "$html" | awk '/pixelHeight/{print $2}')
[ "$rw" = "$hw" ] && [ "$rh" = "$hh" ] || { echo "寸法が違う: 素材 ${rw}x${rh} / html ${hw}x${hh}"; exit 1; }
ffmpeg -loglevel error -y -i "$srgb" -i "$html" -filter_complex "[0:v]format=rgba[a];[1:v]format=rgba[b];[a][b]blend=all_mode=difference,format=rgb24" "$out/$name-diff.png" || exit 1
# 差分の平均 (0〜255)。文字のにじみ以外が合っていれば小さい
ffmpeg -loglevel error -i "$out/$name-diff.png" -vf "format=gray,signalstats,metadata=print:key=lavfi.signalstats.YAVG" -f null - 2>&1 | awk -F= '/YAVG/{printf "差分の平均輝度 %.2f / 255\n", $2}'
echo "差分画像: $out/$name-diff.png"
# 帯 (pt ではなく px で渡す。2x)。既定 = 窓の左の帯 (サイドバー) と本文の列の縦の走査・検索窓の高さの横の走査
bands=("${BANDS[@]:-}")
if [ -z "${BANDS:-}" ]; then
  bands=("--x 700,1400,2000 --range 0:420" "--x 900,1600,2200 --range 380:1720" "--y 200,600,1000 --range 0:2560" "--y 400,560,700 --range 400:2560")
fi
for b in "${bands[@]}"; do
  echo "### 帯: $b"
  # shellcheck disable=SC2086
  "$clipdex/tools/ui/diff.sh" "$srgb" "$html" $b --scale 2 | sed -n '/=== Δ/,$p'
done
