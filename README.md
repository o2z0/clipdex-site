# clipdex-site

macOS アプリ **ClipDex** のプライバシーポリシーとサポートページ。

- https://clipdex.o2z0.com/privacy
- https://clipdex.o2z0.com/support

App Store Connect に登録済みの URL なので、**パスを変えない**こと。
アプリ本体のリポジトリは別 (private)。

## 更新の規則

- 既存 LP (`/`) とフル版 LP (`/full/` `/en/full/`) の**共通節の文言を変えるときは、両方を同じ commit で直す**。画像・動画は `assets/` の 1 系統を両方から参照する (OH-25 sub5 spec §5.1)

## 出どころ

機能の舞台の型は websketch で読み解いたプロダクトビューアから着想、コードと数値は自作。

## 検証

`python3 -m http.server 8765` で配信し、別のターミナルで検査する。

```sh
node --test "tests/unit/*.test.mjs" "tests/unit/puppet/*.test.mjs"
node tests/cdp/probe.mjs http://127.0.0.1:8765 --pages / /en/ /full/ /en/full/
bash tools/originality.sh
```

probe の検査名 (入口): boot / widths / fit / reduced / idle / reload-mid / nojs / resize / hero / hero-back / hero-hidden / hero-badges / hero-seek / hero-rail / rail-align / store-facts / nudge / nudge-rail / frames。FEATURES: features / featuresExclusive / featuresOffscreen / featuresLang / featuresEdition / featuresFrames / featuresHeading / featuresReduced / featuresScope / featuresResize / featuresNarrow / featuresLoop / features-live。読み込み: loadTask (main.js のタスクが 50ms 以内)。`--only <名前>` で 1 つだけ流せる。

### 検証の記録 (2026-11-12、redesign ブランチ)

- unit 17 pass / originality 0 件 / text-freeze 3 ページ OK (`/` 6 節・facts 17、`/full/` `/en/full/` 6 節・facts 26)
- probe 3 ページ全項目 OK (boot / widths / fit / reduced / idle / reload-mid / nojs / keyboard / rapid / resize / stable / zoom / frames / video / store-facts)
- frames (headless Chrome 1440×900 DPR 2): 壁あり p95 16.7〜16.8ms・25ms 超え 0・long task 0、壁なし p95 16.7〜16.8ms (= rAF の刻みのぶれ幅に収まる)。壁のカード 49 枚・要素 約 500
- check-links 58 URL OK、GA のタグは 21 ページとも main と同じ並び
- 文書ページ 18 枚 × 1280 / 900 / 375 で横あふれ 0 (support / renew の Turnstile エラーはローカル配信のドメインによるもの)

## 入口の実演 (2026-12-11〜)

入口の窓は動画ではなく、HTML で組んだ偽のデスクトップ (ブラウザ・エディタ・ClipDex の窓) を台本で動かしている。下に章の時間軸 (再生ボタン + 章の帯 + つまみ) が付く。JS なしのときは静止画 (`assets/hero-poster*.jpg` / `assets/full-hero-poster*.jpg`) が出る。

| 場所 | 中身 |
|---|---|
| `assets/lp/hero/script-mas.js` | App Store 版 (`/` `/en/`) の台本: コピー → ピッカー → 貼る → 検索 → レポート (5 章) |
| `assets/lp/hero/script-full.js` | ClipDex FULL (`/full/` `/en/full/`) の台本: 選ぶだけで貼る → Paste Stack → ペースト記録 (3 章) |
| `assets/lp/hero/desktop.js` | 偽のデスクトップ (窓の配置 `LAYOUT`、ブラウザに写す文言 `STAGE_TEXT`) |
| `assets/lp/hero/hero.js` | 組み立て (puppet の時計 1 本 + 時間軸)。版は `<html data-edition>` で決まる |
| `assets/lp/app/` | ClipDex の窓の部品 (メイン・ピッカー・Paste Stack・ペースト記録・レポート)。寸法はアプリのコードから写した |
| `assets/lp/puppet/` | 台本でカーソルを動かす部品と時間軸 (websketch の `parts/puppet-cursor` の写し) |

- FEATURES の節 (`assets/lp/features/`) も同じ部品の実演で、章の時間軸つき・最後の章のあと 1 章目に戻って回り続ける (`createFeatures`)。App Store 版 6 章 (`script-mas.js`) / フル版 9 章 (`script-full.js`)。版の機能の差は `assets/lp/demo/edition.js` の `MAS_HAS_1_3` 1 つで決まる (1.3 の公開に合わせて 2026-12-27 に `true`)。JS なしのときは各版の 1 章目の静止画 (`assets/features-poster*.jpg` / `assets/full-features-poster*.jpg`)
- 画面は時刻の純関数 (`viewAt(state)`)。台本を直したら `tests/unit/hero-*.test.mjs` が「その時刻に何が見えているか」を確かめる
- 台本の的 (`TARGET` / `TARGET_FULL`) が DOM に無いと、カーソルは黙って仮の点に向かう。probe の `hero` が全部の的の実在を確かめる
- 窓の部品が LP のページの CSS に引きずられていないかは `bash tools/shots/lp-leak.sh` (どの場面も YMAX 2 以下で合格)
- アプリの中身 (履歴・登録・集計・ペースト記録) と UI の文言は ClipDex から生成する: `node tools/app/gen-data.mjs ~/Project-local/2026/ClipDex` → `assets/lp/app/data.js`。新しい文言を使うときは `UI_KEYS` に足す
- アイコンは実機のスクショから切る: `bash tools/app/cut-icons.sh` (素材の場所と座標は中に書いてある)

### スクショ (App Store) と静止画の撮り方

同じ部品を止めた絵から撮る。場面の一覧は `tools/shots/shots.js`。

```sh
node tools/shots/render.mjs --mode compose --lang ja --out <dir>      # App Store のスクショ (en も同様)
node tools/shots/render.mjs --mode bare --only hero-mas,hero-full --out <dir>   # 入口の静止画の元
node tools/shots/render.mjs --mode bare --only features-mas-ja,features-mas-en,features-full-ja,features-full-en --out <dir>   # FEATURES の静止画の元
```

App Store のスクショは、そのあと ClipDex 側で `swift tools/shots/flatten-srgb.swift <in> <out> …` → `./tools/shots/verify.sh <out>`。入口と FEATURES の静止画は 2560×1440 を 1920×1080 の JPEG (品質 82) に縮める (FEATURES は各版の 1 章目の最初のフレーム。ページの版に従うので、`MAS_HAS_1_3` を変えたら App Store 版の 2 枚を撮り直す)。書体 (文久見出しゴシック・Avenir) が無いと render.mjs が止まる。

**アプリの UI が変わったら照合をやり直す**: 実機の窓のスクショと HTML から撮った絵を `bash tools/shots/compare.sh <素材.png> <html.png>` で重ね、境界のずれを見る。部品の寸法はアプリのコードの数字を写しているだけで、アプリ側が変わっても自動では追いかけない。

### puppet を websketch から取り直すとき

`assets/lp/puppet/` は websketch の `parts/puppet-cursor/` の `puppet.js` `route.js` `script.js` `timeline.js` `puppet-cursor.css` `puppet-timeline.css` の写し (どの commit から写したかと直し方の規則は `tools/puppet/SOURCE.md`)。**`timeline.js` だけ LP で直した** (`scrubRange`: つまみの step と max を 10 進で割り切れる形にし、End が最後の 1 刻み手前で止まらないように)。取り直すときは websketch 側に同じ直しが入っているかを先に見て、入っていなければ `scrubRange` を残す。テスト `tests/unit/puppet/` も一緒に写し、`node --test "tests/unit/puppet/*.test.mjs"` と probe の `hero` `hero-seek` `hero-rail` `hero-back` `hero-hidden` `reduced` を流す。

### リンク検査

4 ページの `href` / `src` (`/` 始まりと相対) が手元の配信で全部 200 を返すことを確かめる。`python3 -m http.server 8765` を立てたまま:

```sh
for p in / /en/ /full/ /en/full/; do
  curl -s "http://127.0.0.1:8765$p" | grep -oE '(href|src)="/[^"#?]*' | cut -d'"' -f2 | sort -u |
    while read u; do printf '%s %s\n' "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:8765$u")" "$u"; done
done | grep -v '^200' || echo 全部 200
```
