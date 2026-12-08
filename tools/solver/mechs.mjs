/**
 * 各关机关的状态模型，给 mech.mjs 穷举。spec 里用 mech: '<名字>' 引用。
 *
 * 规则：模型的数据必须从游戏源码的纯逻辑模块 import（第一关：src/game/puzzles/logic.ts），
 * 不要在这里抄一份——抄的会和游戏走岔。第二、三关和砍掉的原第四关是在这条规则之前写的，
 * 常量是照源码抄的，旁边注明了出处；重做第三关时改成 import。
 */
import { fits, KEY_TARGET, LOCK_RINGS, PEGS, RING_START, solveTrain, TILES, trace } from '../../src/game/puzzles/logic.ts';
import { wheels } from './mech.mjs';

// ------------------------------------------------------------------ 第一关
const lock = wheels(
  'l1.lock',
  LOCK_RINGS.map((r) => r.chars.length),
  LOCK_RINGS.map((r) => r.start),
  LOCK_RINGS.map((r) => r.target),
);

const PEG_IDS = Object.keys(PEGS);
const gears = {
  name: 'l1.gears',
  start: { L: 'B', M: 'E', S: null }, // right.ts：state.get('gears', { L: 'B', M: 'E', S: null })
  key: (s) => `${s.L}${s.M}${s.S}`,
  decode: (k) => ({ L: k[0], M: k[1], S: k.slice(2) === 'null' ? null : k[2] }),
  moves: (s) => {
    const out = [];
    for (const g of ['L', 'M', 'S']) {
      for (const p of PEG_IDS) {
        if (s[g] === p) continue;
        if (!fits(g, p, s)) continue;
        out.push([`${g}→${p}`, { ...s, [g]: p }]);
      }
    }
    return out;
  },
  goal: (s) => solveTrain(s).reaches,
};

const shell = {
  name: 'l1.shell',
  start: TILES.map((t) => t.start),
  key: (s) => s.join(''),
  decode: (k) => [...k].map(Number),
  moves: (s) =>
    s.map((v, i) => {
      const t = s.slice();
      t[i] = (v + 1) % 6;
      return [`${i}`, t];
    }),
  goal: (s) => trace(s).done,
};

// 钥齿：每点一下长一档，四档循环（inventory.ts）
const key = wheels('l1.key', [4, 4, 4, 4], [0, 0, 0, 0], KEY_TARGET, false);
// 天盘三环：每格 30°，三环都回 0
const rings = wheels('l1.rings', [12, 12, 12], RING_START, [0, 0, 0]);

// ------------------------------------------------------------------ 第二关
// level2.ts：SCREW_START = [5,2,2,4]，HMAX = 6，isLevel = h0===h2 && h1===h3；每根螺柱只管自己
const screws = {
  name: 'l2.screws',
  start: [5, 2, 2, 4],
  moves: (s) => {
    const out = [];
    s.forEach((v, i) => {
      for (const d of [1, -1]) {
        if (v + d < 0 || v + d > 6) continue;
        const t = s.slice();
        t[i] = v + d;
        out.push([`${i}${d > 0 ? '+' : '-'}`, t]);
      }
    });
    return out;
  },
  goal: (s) => s[0] === s[2] && s[1] === s[3],
};
// 定时：节气环 24 格、时辰环 12 格，开局 霜降(20)·巳(5)，目标 冬至(0)·子(0)
const clock2 = wheels('l2.clock', [24, 12], [20, 5], [0, 0]);

// ------------------------------------------------------------------ 第三关（待重做）
// 时辰轴：酉…卯 共 7 站（clepsydra.ts HOURS），水轮画圈一格走半个时辰 → 13 档；
// 拿中截要停在「亥」(档 4)
const hour3 = {
  name: 'l3.hour',
  start: 0,
  moves: (s) => [
    ...(s < 12 ? [['+', s + 1]] : []),
    ...(s > 0 ? [['-', s - 1]] : []),
  ],
  goal: (s) => s === 4,
};

// ------------------------------------------------------------------ 原第四关（已砍，留作反例）
// 天轮四格：日 霞 月 星
const dial4 = wheels('cut4.dial', [4], [0], [2]);
const tab4 = wheels('cut4.tab', [2], [1], [0], false);

export const MECHS = { lock, gears, shell, key, rings, screws, clock2, hour3, dial4, tab4 };
