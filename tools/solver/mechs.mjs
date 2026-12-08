/**
 * 各关机关的状态模型，给 mech.mjs 穷举。spec 里用 mech: '<名字>' 引用。
 *
 * 规则：模型的数据必须从游戏源码的纯逻辑模块 import（第一关：src/game/puzzles/logic.ts），
 * 不要在这里抄一份——抄的会和游戏走岔。第二关、第三关旧版和砍掉的原第四关是在这条规则之前写的，
 * 常量是照源码抄的，旁边注明了出处。第二关、第三关重做版从 G2 起改成 import（level2/logic.ts、level3/logic.ts）。
 *
 * 每个模型标一个 family（机关的结构类型），跨关检查用它判断「是不是又一个同类机关」（novelty.mjs）：
 *   wheels 若干个循环拨轮（转轮锁、钥齿、转环、刻度环）   placement 把零件摆到位置上（齿轮上桩）
 *   tile-rotation 转片接通路径（龟甲）   calibration 照读数逐个校准（螺柱调平）
 *   scrub 沿一根轴来回拨（时辰轴）   slider 两头的推拉（纸签）
 *   fluid 连通器：几只壶之间倒水、水面齐平（第三关平水）
 *   clutch 离合：两个读数，有的动作一起带、有的只带一个，要先后错开（第三关天梯对时）
 *   permutation 几块可以两两互换位置的板，换到满足一条规则为止（第二关洛书）
 * 新的结构类型就起一个新名字，在表尾追加一行（各关 session 都可以加）。
 */
import { fits, GEAR_START, KEY_TARGET, LOCK_RINGS, PEGS, RING_START, solveTrain, TILES, trace } from '../../src/game/puzzles/logic.ts';
import { wheels } from './mech.mjs';

// ------------------------------------------------------------------ 第一关
const lock = {
  ...wheels(
    'l1.lock',
    LOCK_RINGS.map((r) => r.chars.length),
    LOCK_RINGS.map((r) => r.start),
    LOCK_RINGS.map((r) => r.target),
  ),
  family: 'wheels',
};

const PEG_IDS = Object.keys(PEGS);
const gears = {
  name: 'l1.gears',
  family: 'placement',
  start: { ...GEAR_START },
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
    // 铜板右下角的「复」钮：三枚轮子退回开局，小齿轮落回手里（right.ts）。没有它，轮系有 3 个死局。
    // 只做「取下小齿轮」也能消掉死局，但乱拨碰对会升到 17.5%（过了 deduce 的 15% 线），复原是 7.8%
    if (s.L !== GEAR_START.L || s.M !== GEAR_START.M || s.S !== null) out.push(['复', { ...GEAR_START }]);
    return out;
  },
  goal: (s) => solveTrain(s).reaches,
};

const shell = {
  name: 'l1.shell',
  family: 'tile-rotation',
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
const key = { ...wheels('l1.key', [4, 4, 4, 4], [0, 0, 0, 0], KEY_TARGET, false), family: 'wheels' };
// 天盘三环：每格 30°，三环都回 0
const rings = { ...wheels('l1.rings', [12, 12, 12], RING_START, [0, 0, 0]), family: 'wheels' };

// ------------------------------------------------------------------ 第二关
// 数据从 src/game/level2/logic.ts 来（新旧版同一套螺柱）：每根螺柱只管自己
const screws = {
  name: 'l2.screws',
  family: 'calibration',
  start: SCREW_START,
  moves: (s) => {
    const out = [];
    s.forEach((v, i) => {
      for (const d of [1, -1]) {
        if (v + d < 0 || v + d > SCREW_MAX) continue;
        const t = s.slice();
        t[i] = v + d;
        out.push([`${i}${d > 0 ? '+' : '-'}`, t]);
      }
    });
    return out;
  },
  goal: isLevel,
};
// 定时：节气环 24 格、时辰环 12 格，开局 霜降(20)·巳(5)，目标 冬至(0)·子(0)
const clock2 = { ...wheels('l2.clock', [24, 12], [20, 5], [0, 0]), family: 'wheels' };

// ------------------------------------------------------------------ 第三关（重做：水运仪象台小样）
// 数据和走法从 src/game/level3/logic.ts import（G2）；设计见 docs/levels/L3/DESIGN.md「机关清单」。
// 漏刻两轮、水运第一版（第三轮）的 spec 存档在 docs/levels/L3/reviews/，跑不了。
import {
  DATE_START, DATE_TARGET, drainStar, GUA_START, GUA_TARGET, POT_PAIRS, POT_START, potsSolved,
  releaseOne, siphon, SYNC_START, syncSolved, toggleLadder, toggleWeight,
} from '../../src/game/level3/logic.ts';

/**
 * 平水：日、月、星三壶（壶底 6 / 3 / 0，容量 6 / 5 / 4，开局 3 / 5 / 4），渴乌挂任意两壶，水从水面高的流向低的；
 * 星壶能整壶泄掉，「复原」回开局。星壶水面停在准线（2 格）才算平。
 */
const fluid3 = {
  name: 'l3.fluid',
  family: 'fluid',
  start: POT_START.slice(),
  key: (s) => s.join(','),
  decode: (k) => k.split(',').map(Number),
  moves: (s) => {
    const out = [];
    for (const [i, j] of POT_PAIRS) {
      const t = siphon(s, i, j);
      if (t) out.push([`渴乌${i}${j}`, t]);
    }
    const d = drainStar(s);
    if (d) out.push(['泄星壶', d]);
    if (s.join() !== POT_START.join()) out.push(['复原', POT_START.slice()]);
    return out;
  },
  goal: potsSolved,
};

/**
 * 天梯对时：[首斗差几斗, 机轮差几辰, 天梯, 枢权]，开局 [7, 3, 0, 0]。放一斗：挂权走一斗、不挂冲两斗；天梯挂着机轮跟着走。
 * 天梯挂着时两轮差值不变、摘着时机轮不动：只靠一种挂法一直放永远对不齐（7 ≢ 3 mod 12）。spec 里标 sweep（操作）。
 */
const sync3 = {
  name: 'l3.sync',
  family: 'clutch',
  start: SYNC_START.slice(),
  key: (s) => s.join(','),
  decode: (k) => k.split(',').map(Number),
  moves: (s) => [
    ['放一斗', releaseOne(s)],
    [s[2] ? '摘天梯' : '挂天梯', toggleLadder(s)],
    [s[3] ? '摘权' : '挂权', toggleWeight(s)],
  ],
  goal: syncSolved,
};

/** 天池闸：上下两只卦轮（先天次序，只刻卦名），开局上离下坎（未济），目标上坤下震（地雷复）；按闸钮才验 */
const gua3 = { ...wheels('l3.gua', [8, 8], GUA_START.slice(), GUA_TARGET.slice()), family: 'wheels' };

/** 时牌：日柱 60、时干 10，开局甲子·甲，目标丁亥（癸酉朔 + 14）·庚；分盘反馈 */
const date3 = { ...wheels('l3.date', [60, 10], DATE_START.slice(), DATE_TARGET.slice()), family: 'wheels' };

// ------------------------------------------------------------------ 第三关旧版（spec-old.mjs 用）
// 时辰轴：酉…卯 共 7 站（clepsydra.ts HOURS），水轮画圈一格走半个时辰 → 13 档；
// 拿中截要停在「亥」(档 4)
const hour3 = {
  name: 'l3.hour',
  family: 'scrub',
  start: 0,
  moves: (s) => [
    ...(s < 12 ? [['+', s + 1]] : []),
    ...(s > 0 ? [['-', s - 1]] : []),
  ],
  goal: (s) => s === 4,
};

// ------------------------------------------------------------------ 原第四关（已砍，留作反例）
// 天轮四格：日 霞 月 星
const dial4 = { ...wheels('cut4.dial', [4], [0], [2]), family: 'wheels' };
const tab4 = { ...wheels('cut4.tab', [2], [1], [0], false), family: 'slider' };

export const MECHS = { lock, gears, shell, key, rings, screws, clock2, fluid3, sync3, gua3, date3, hour3, dial4, tab4 };

// ------------------------------------------------------------------ 第二关重做（只追加在这里）
// 数据从 src/game/level2/logic.ts import（G2）；import 声明会提升，写在这一节里不影响上面的 screws。
// 设计见 docs/levels/L2/DESIGN.md「机关清单」。

/**
 * 洛书：高几上一面式盘的圆天盘，九块铜牌刻点数（一至九），嵌在浅槽里，提起一块放进另一格就两块换位。
 * 天盘沿刻「纵横十五」——横、竖、两斜都要合十五，屉才开、天盘才松开可转（第五轮：天盘松开后是定时用的算具，不再有第二道锁）。
 * 开局一二三 / 四五六 / 七八九，中宫不铆死；合十五的摆法有 8 种，都认。
 */
import { CLOCK_START, CLOCK_TARGET, isLevel, LUOSHU_START, luoshuSolved, SCREW_MAX, SCREW_START, swapTiles } from '../../src/game/level2/logic.ts';
const luoshu2 = {
  name: 'l2.luoshu', family: 'permutation', start: LUOSHU_START,
  key: (s) => s.join(''),
  moves: (s) => { const out = []; for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) out.push([`换${i}${j}`, swapTiles(s, i, j)]); return out; },
  goal: luoshuSolved,
};
Object.assign(MECHS, { luoshu2 });

// 第二关第五轮 · 方案 G：定时两环改刻十二律（月）和十二辰（时），各 12 格。目标 黄钟·子（= 冬至·夜半，交接契约不变）。
// 开局不停在黄钟、也不停在子（H15）。原来的 clock2（24 节气 × 12）留在上面没删：spec-old 还用它。
const clockLv2 = { ...wheels('l2.clockLv', [12, 12], CLOCK_START, CLOCK_TARGET), family: 'wheels' };
Object.assign(MECHS, { clockLv2 });
