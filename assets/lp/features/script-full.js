// FEATURES のフル版の台本 (9 章) と t 秒目の画面。章の部品は chapters.js。
// App Store 版の 6 章を土台に、1 章目を自動ペースト (↵ でそのまま貼られる) に替え、
// コピーしながら積む → 選んだ順に貼る (Paste Stack) → ペースト記録 を足す。集めて積むは順に貼るの前 (Masa 2026-12-14)
import { editionFeatures } from "../demo/edition.js";
import { composeScript, autopaste, registered, drag, search, picker, collect, stack, report, archive } from "./chapters.js";

const f = editionFeatures("full");
const SCRIPT = composeScript(
  [autopaste, registered, drag, search, picker, collect, stack, report, archive],
  { files: f.fileDrag, numberKeys: f.numberKeys, autoPaste: f.autoPaste },
);

export const FEATURES_FULL = { chapters: SCRIPT.chapters };

export function stepsFull(lang) {
  return SCRIPT.steps(lang);
}

export function viewAtFeaturesFull(state, api, data) {
  return SCRIPT.viewAt(state, api, data);
}
