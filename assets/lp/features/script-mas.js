// FEATURES の App Store 版の台本 (6 章) と t 秒目の画面。章の部品は chapters.js。
// App Store 版のページは公開中の版にある機能だけ (demo/edition.js)。1.3 (番号キー・画像を Finder へ) は has13 のときだけ足す。
// 貼り方は「選ぶ → ↵ でコピーして直前のアプリへ戻る → ⌘V は自分で押す」(AutoPasteDecision.swift:27-31)。
// 自動ペースト・Paste Stack・ペースト記録は出さない
import { MAS_HAS_1_3, editionFeatures } from "../demo/edition.js";
import { composeScript, history, registered, drag, search, picker, report } from "./chapters.js";

export { FEATURE_TARGET, FULL_ONLY_TARGETS } from "./chapters.js";

const CHAPTERS = [history, registered, drag, search, picker, report];

// 1.3 の前と後の 2 通り (毎フレーム組み直さないよう、作ったものを使い回す)
const built = new Map();
function scriptFor(has13) {
  const key = !!has13;
  if (!built.has(key)) {
    const f = editionFeatures("mas", { has13: key });
    built.set(key, composeScript(CHAPTERS, { files: f.fileDrag, numberKeys: f.numberKeys, autoPaste: f.autoPaste }));
  }
  return built.get(key);
}

/** 章の表: { label: { ja, en }, at (合図の名前), info (説明の pill-body の id) } */
export const FEATURES_MAS = { chapters: scriptFor(false).chapters };

export function stepsMas(lang, { has13 = MAS_HAS_1_3 } = {}) {
  return scriptFor(has13).steps(lang);
}

export function viewAtFeaturesMas(state, api, data, { has13 = MAS_HAS_1_3 } = {}) {
  return scriptFor(has13).viewAt(state, api, data);
}
