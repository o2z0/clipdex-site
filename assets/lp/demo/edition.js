// 版ごとに実演で見せてよい機能。App Store 版のページは公開中の版にある機能だけを出す。
// MAS_HAS_1_3 = 1.3 の機能 (番号バッジ・番号キー・画像を Finder へ元の名前で渡す) を App Store 版のページの入口と FEATURES に出す。
// App Store での 1.3 の公開 (2026-12-27) に合わせて true にした。App Store のスクショ (tools/shots/) はこの定数に従わない
export const MAS_HAS_1_3 = true;

/** @returns {{ badges: boolean, numberKeys: boolean, fileDrag: boolean, autoPaste: boolean, stack: boolean, archive: boolean }} */
export function editionFeatures(edition, { has13 = MAS_HAS_1_3 } = {}) {
  if (edition === "full") return { badges: true, numberKeys: true, fileDrag: true, autoPaste: true, stack: true, archive: true };
  const v13 = !!has13;
  // 自動ペースト・Paste Stack・ペースト記録は App Store 版には無い (ClipDex DistributionPolicy)
  return { badges: v13, numberKeys: v13, fileDrag: v13, autoPaste: false, stack: false, archive: false };
}

/** 行の番号バッジ (1〜9) を出すか。App Store 版は 1.3 から出す */
export function badgeFor(edition, { has13 = MAS_HAS_1_3 } = {}) {
  return editionFeatures(edition, { has13 }).badges;
}
