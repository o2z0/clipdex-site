// 台本の区間 (as の名前で引く [始, 終]) と時刻 t の関係を読む小物。入口と FEATURES の台本が共有する。
// 区間が引けない (台本を組む前 = range が null) ときは、どれも「まだ」を返す。
import { progress, PRESS } from "../puppet/script.js";

/** 区間の始め (+ lag) を過ぎたか */
export const after = (t, range, lag = 0) => Array.isArray(range) && t >= range[0] + lag;

/** 区間の中か ([始, 終)) */
export const within = (t, range) => Array.isArray(range) && t >= range[0] && t < range[1];

/** click の区間で、押した瞬間 (区間の終わりの 0.22 秒前 = down + up) を過ぎたか */
export const pressed = (t, range) => Array.isArray(range) && t >= range[1] - (PRESS.down + PRESS.up);

/** move の区間で、行き先に着いたか (区間の終わり) */
export const arrived = (t, range) => Array.isArray(range) && t >= range[1];

/** drag の区間で、離した瞬間 (区間の終わりの up 秒前) を過ぎたか */
export const dropped = (t, range) => Array.isArray(range) && t >= range[1] - PRESS.up;

/** drag の区間 [始, 終] のうち、押す (down) と離す (up) を除いた動きの進み 0..1 */
export function dragProgress(t, range) {
  if (!Array.isArray(range)) return 0;
  return progress(t, [range[0] + PRESS.down, range[1] - PRESS.up]);
}

/** drag の区間で、押してから離すまでの間 (掴んだものを運んでいる間) か */
export const dragging = (t, range) => Array.isArray(range) && t >= range[0] + PRESS.down && t < range[1] - PRESS.up;
