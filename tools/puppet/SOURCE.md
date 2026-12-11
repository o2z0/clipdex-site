# puppet-cursor (websketch から持ち込み)

- コピー元: `~/Project-local/2026/websketch/parts/puppet-cursor/` (websketch の commit `802c6e2e`)
- 持ち込んだもの: puppet.js / route.js / script.js / timeline.js / puppet-cursor.css / puppet-timeline.css (crew.js とデモは使わないので外した)
- 置き場: `assets/lp/puppet/` (この SOURCE.md は公開の素材の検査 tools/originality.sh に掛からない tools/ に置く)
- テスト: `tests/unit/puppet/` (import の先だけ書き換え、crew の節は削除)
- **ここで直さない。** 直すときは websketch 側で直してテストを通し、もう一度コピーして上の commit を書き換える (2 か所で別々に育てない)
- 使い方は websketch の `parts/puppet-cursor/README.md`

## 例外: LP 側で直したもの (websketch へ戻すまで)

- `timeline.js` の `scrubRange` (2026-12-11、clipdex-site `c858f2f`): つまみの step と max を 10 進で割り切れる形にした。直す前は、尺によって End が最後の 1 刻み手前で止まっていた (フル版の入口の尺 33.95 秒で発覚)。続けて、切り上げの手前の微調整で max が尺を下回る端 (10.0000000001 秒) も直した (Astra 2026-12-11)。テストは `tests/unit/puppet/timeline.test.mjs` の末尾
- 上の「ここで直さない」に反する。websketch では当時、別の作業 (two-tone) が進行中だったので触らず、websketch へ戻す作業を別タスクにした。websketch に同じ直しが入ったら、もう一度コピーしてこの節を消す
