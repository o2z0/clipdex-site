// 行の番号バッジを出すかどうか (demo/edition.js の badgeFor)。App Store 版のページは 1.3 の公開まで出さない
import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeFor } from "../../assets/lp/demo/edition.js";

test("App Store 版は 1.3 の公開まで出さない", () => {
  assert.equal(badgeFor("mas", { has13: false }), false);
  assert.equal(badgeFor("mas", { has13: true }), true);
  assert.equal(badgeFor("mas"), false);   // 既定は MAS_HAS_1_3 (false)
});

test("フル版は常に出す", () => {
  assert.equal(badgeFor("full"), true);
  assert.equal(badgeFor("full", { has13: false }), true);
});
