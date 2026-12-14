// FEATURES の偽デスクトップに足した部品の、DOM に依らない計算 (時刻 t の純関数の部品)。
// 窓の描画は desktop.js、ここは「どの座標か・どの欄に何が入るか・何件集まったか」だけ決める。

// a → b を p (0〜1、範囲外は端に止める) で結ぶ点。ドラッグの影が行から落とし先へ動くときの位置
export function lerpPoint(a, b, p) {
  const k = Math.max(0, Math.min(1, p));
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

// フォーム (欄は 3 つ) の見え方。Paste Stack の貼り先: ⌘V を押した数 (pasted) だけ上の欄から古い順に埋まり、
// フォーカスは次に貼る欄。3 つ貼り終えたらフォーカスなし。積んだ件数が足りなくても欄は常に 3 つ
export const FORM_FIELDS = 3;
export function formView(items, pasted) {
  const values = Array.from({ length: FORM_FIELDS }, (_, i) => (i < pasted ? (items[i] ?? "") : ""));
  return { values, focus: pasted < FORM_FIELDS ? pasted : null };
}

// 集めて積むの途中で、時刻 t までにコピーされた件数 (copyTimes は昇順の秒)
export function collectedCount(copyTimes, t) {
  return copyTimes.filter((at) => at <= t).length;
}
