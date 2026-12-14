// FEATURES の偽デスクトップに足した部品の、DOM に依らない計算 (時刻 t の純関数の部品)。
// 窓の描画は desktop.js、ここは「どの欄に何が入るか」だけ決める。

// フォーム (欄は 3 つ) の見え方。Paste Stack の貼り先: ⌘V を押した数 (pasted) だけ上の欄から古い順に埋まり、
// フォーカスは次に貼る欄。3 つ貼り終えたらフォーカスなし。積んだ件数が足りなくても欄は常に 3 つ
export const FORM_FIELDS = 3;
export function formView(items, pasted) {
  const values = Array.from({ length: FORM_FIELDS }, (_, i) => (i < pasted ? (items[i] ?? "") : ""));
  return { values, focus: pasted < FORM_FIELDS ? pasted : null };
}
