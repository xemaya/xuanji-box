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
 *   interlock 联锁：几根互相穿插的杆，交叉处得有一根是缺口才滑得过去，要先给别的杆让路（第三关水闸）
 *   permutation 几块可以两两互换位置的板，换到满足一条规则为止（第二关洛书）
 *   vehicle 一辆车在格点上走：进退、原地折、弧行，车身扫过的地方要空着（第四关《指南》入台，连续碰撞）
 *   shift 流水：只能动源头；一拍全身同时往下挪一节，下家取上家刚才的样子，离源头远的要先送（第七关流注）
 *   relay 光路接力：几面镜子摆上镜座、转朝向，把一束光一路折到靶上；靶看的是光里带的花正不正、大小对不对（第五关镜案）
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
    // 铜板右下角的复位钮：三枚轮子退回开局，小齿轮落回手里（right.ts）。没有它，轮系有 3 个死局。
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
// 数据和走法从 src/game/level3/logic.ts import；设计见 docs/levels/L3/DESIGN.md「2026-12-22 全在机器上」。
// 2026-12-21 以前那一版（卦轮、卦牌、时牌）的 spec 存成 spec-old-2026-12-21.mjs，它的机关模型已删，跑不了。
import {
  BAR_NAME, barRange, BARS_START, drainStar, gateOpen, POT_NAME, POT_PAIRS, POT_START, potsSolved,
  releaseOne, siphon, SYNC_START, syncSolved, toggleLadder,
} from '../../src/game/level3/logic.ts';

/**
 * 水闸：两根横杆、两根竖杆互相穿插，各有三档；交叉处必须有一根是缺口，否则滑不过去。
 * 一步 = 一根杆滑到够得着的某一档。金头的竖杆抬到顶就开闸。
 */
const gate3 = {
  name: 'l3.gate',
  family: 'interlock',
  start: BARS_START.slice(),
  key: (s) => s.join(','),
  decode: (k) => k.split(',').map(Number),
  moves: (s) =>
    s.flatMap((at, i) => {
      const { lo, hi } = barRange(s, i);
      const out = [];
      for (let to = lo; to <= hi; to++) if (to !== at) out.push([`${BAR_NAME[i]}→${to}`, s.map((v, k) => (k === i ? to : v))]);
      return out;
    }),
  goal: gateOpen,
};

/**
 * 平水：日、月、星三壶（壶底 6 / 3 / 0，容量 6 / 5 / 4，开局 0 / 5 / 0），渴乌挂任意两壶，水从水面高的流向低的；
 * 星壶能整壶放掉，摇轮回开局。星壶水面停在红线（2 格）才算对。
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
      if (t) out.push([`${POT_NAME[i]}接${POT_NAME[j]}`, t]);
    }
    const d = drainStar(s);
    if (d) out.push(['放星壶', d]);
    if (s.join() !== POT_START.join()) out.push(['从头来', POT_START.slice()]);
    return out;
  },
  goal: potsSolved,
};

/**
 * 对时：[红斗差几格, 画轮差几格, 链子]，开局 [7, 3, 0]。走一格：水轮走一斗，链子挂着画轮跟着走一幅。
 * 链子挂着时两轮差值不变、摘着时画轮不动：一种挂法一直按住永远对不齐（7 ≢ 3 mod 12）。spec 里标 sweep（操作）。
 * 这里一步 = 走一格；玩家按住是连着走的，手上的次数见 docs/levels/L3/logic.check.mjs。
 */
const sync3 = {
  name: 'l3.sync',
  family: 'clutch',
  start: SYNC_START.slice(),
  key: (s) => s.join(','),
  decode: (k) => k.split(',').map(Number),
  moves: (s) => [
    ['走一格', releaseOne(s)],
    [s[2] ? '摘链' : '挂链', toggleLadder(s)],
  ],
  goal: syncSolved,
};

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

export const MECHS = { lock, gears, shell, key, rings, screws, clock2, gate3, fluid3, sync3, hour3, dial4, tab4 };

// ------------------------------------------------------------------ 第二关重做（只追加在这里）
// 数据从 src/game/level2/logic.ts import（G2）；import 声明会提升，写在这一节里不影响上面的 screws。
// 设计见 docs/levels/L2/DESIGN.md「机关清单」。

/**
 * 洛书：高几上一面式盘的圆天盘，九块铜牌刻点数（一至九），嵌在浅槽里，提起一块放进另一格就两块换位。
 * 天盘沿刻「纵横十五」——横、竖、两斜都要合十五，屉才开。
 * 开局一二三 / 四五六 / 七八九，中宫不铆死；合十五的摆法有 8 种，都认。
 */
import { isLevel, lightThrough, LUOSHU_START, luoshuSolved, RING_N, RING_START as MOON_START, SCREW_MAX, SCREW_START, swapTiles, turnRings } from '../../src/game/level2/logic.ts';
const luoshu2 = {
  name: 'l2.luoshu', family: 'permutation', start: LUOSHU_START,
  key: (s) => s.join(''),
  moves: (s) => { const out = []; for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) out.push([`换${i}${j}`, swapTiles(s, i, j)]); return out; },
  goal: luoshuSolved,
};
Object.assign(MECHS, { luoshu2 });

/**
 * 月光穿环（2026-12-22）：三道环各缺一口，只有外环推得动，拨齿顶着挡条才带得动里面那道。
 * 一步 = 一笔（往一个方向推到停手）。状态只看外环朝哪儿、两道环各落后多少，转过几圈不算。
 */
const moon2 = {
  name: 'l2.moon', family: 'interlock', start: MOON_START,
  key: (s) => [((s[0] % RING_N) + RING_N) % RING_N, s[1] - s[0], s[2] - s[1]].join(','),
  moves: (s) => { const out = []; for (let d = 1; d <= 32; d++) for (const g of [1, -1]) out.push([`${g > 0 ? '逆' : '顺'}${d}`, turnRings(s, g * d)]); return out; },
  goal: (s) => lightThrough(s) === 3,
};
Object.assign(MECHS, { moon2 });

// ------------------------------------------------------------------ 第四关《司南》（2026-12-21 重做，模型在 src/game/level4/logic.ts）
/**
 * 让木人不回头：三根轴（中间两根、木人的）、四只齿轮（12、24、36、36）。车转 1 度，木人在屋里偏 1 ± 24 / 木人轴齿数 度；要 0。
 * 走法：取下一只；从手里、备件槽、工具架或别的轴上装一只（轴上原来那只换到手里）。
 * 25 种装法（两只 36 齿一样、中间两根轴先后不论），2 种对。旧版的入台模型（dock4）随旧设计一起删了，见 git 历史 ee06ef7。
 */
import { act as l4Act, GEARS as L4_GEARS, slotsOf as l4Slots, START as L4_START, steady as l4Steady } from '../../src/game/level4/logic.ts';
{
  const start = l4Act(L4_START, { do: 'pull' }).s;
  const chi4 = {
    name: 'l4.chi',
    family: 'gears',
    start,
    key: (s) => L4_GEARS.map((g) => (typeof s.gear[g] === 'number' ? s.gear[g] : '-')).join(''),
    moves: (s) => {
      const out = [];
      for (const gear of L4_GEARS) {
        const r = l4Act(s, { do: 'take', gear });
        if (!r.why && typeof s.gear[gear] === 'number') out.push([`取${gear}`, r.s]);
        for (const slot of [0, 1, 2]) {
          const p = l4Act(s, { do: 'put', gear, slot });
          if (!p.why) out.push([`装${gear}→${slot}`, p.s]);
        }
      }
      return out;
    },
    goal: (s) => l4Steady(l4Slots(s)),
  };
  Object.assign(MECHS, { chi4 });
}

// ------------------------------------------------------------------ 第四关《地动》（已砍，2026-12-09 G1 不通过；留作后面的灵感，见 docs/levels/cut-L4-didong/）
// 施关复位（原创机构，史书只说「中有都柱，傍行八道，施关发机」「一龙发机而七首不动」）：
// 都柱是悬垂摆，卡在吐丸那一道（这里是 1，东北）；锁环落着时八道都卡死。推回卡住它的滑块，它冲过正中落进对面那道、又吐一丸；
// 对面插了挡销就停在正中、靠在挡销上，这时拔挡销又落进去——要先插定柱销。定柱销只在锁环落着时拔。挡销两根。
{
  const FIRED = 1;
  const cl = (s) => ({ ...s, out: [...s.out], pin: [...s.pin], ball: [...s.ball] });
  const fall = (t, j) => { t.p = j; t.lean = null; if (!t.out.includes(j)) t.out.push(j); t.ball = t.ball.filter((x) => x !== j); };
  const reset4 = {
    name: 'dizhen.reset',
    family: 'interlock',
    start: { p: FIRED, lean: null, ring: 'down', out: [FIRED], pin: [], ball: [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => i !== FIRED), k: false },
    key: (s) => JSON.stringify([s.p, s.lean, s.ring, [...s.out].sort(), [...s.pin].sort(), [...s.ball].sort(), s.k]),
    moves: (s) => {
      const o = [];
      if (s.ring === 'down') { const t = cl(s); t.ring = 'up'; o.push(['提锁环', t]); }
      if (s.ring === 'up' && s.out.length === 0) { const t = cl(s); t.ring = 'down'; o.push(['放锁环', t]); }
      if (s.ring === 'up') {
        for (const i of s.out) {
          const t = cl(s); t.out = t.out.filter((x) => x !== i);
          if (t.p === i) { const j = (i + 4) % 8; if (t.pin.includes(j)) { t.p = 'c'; t.lean = j; } else fall(t, j); }
          o.push([`推回${i}`, t]);
        }
        for (let i = 0; i < 8; i++) {
          if (!s.pin.includes(i) && s.pin.length < 2 && !s.out.includes(i) && s.p !== i) { const t = cl(s); t.pin.push(i); o.push([`插挡${i}`, t]); }
          if (s.pin.includes(i)) { const t = cl(s); t.pin = t.pin.filter((x) => x !== i); if (t.lean === i && !t.k) fall(t, i); o.push([`拔挡${i}`, t]); }
        }
      }
      if (s.p === 'c' && !s.k) { const t = cl(s); t.k = true; t.lean = null; o.push(['插定柱', t]); }
      if (s.k && s.ring === 'down') { const t = cl(s); t.k = false; o.push(['拔定柱', t]); }
      if (s.ring === 'down') for (let i = 0; i < 8; i++) if (!s.ball.includes(i) && !s.out.includes(i)) { const t = cl(s); t.ball.push(i); o.push([`装丸${i}`, t]); }
      return o;
    },
    goal: (s) => s.ball.length === 8 && s.out.length === 0 && s.ring === 'down' && s.p === 'c' && !s.k && s.pin.length === 0,
  };
  Object.assign(MECHS, { reset4 });
}

// 承盘九州图（示意图，钉子摆过位置；G1 2026-12-09，已砍）。
// 书斋在图心（汴）。每枚郡钉记 [郡名, 方位（度，北 0、顺时针）, 离图心几方（每方百里）, 入宿度]。宿度照《晋书·天文志·州郡躔次》。
// 东北一线 14 枚由近到远大致照真地理的先后，但远近摆过：急脚递二日（八方）只落平原，马递二日（六方）落清河、步递二日（四方）落东平，都是别的分野组。
// 答案放在扇面中段（不是最远那几枚，免得「很远、沿海」凭感觉收窄），宿度不是某宿第一度（免得「每宿第一度」成了焦点）。
// 候簿的旧记录：北·一日·急脚递·赵郡（四方）、西·一日·马递·河南（三方）、东南·一日·步递·陈留（二方）、南·二日·马递·汝南（六方）。
export const L4_MAP = [
  ['东郡', 47, 2, '角1'], ['济阴', 52, 3, '氐2'], ['东平', 41, 4, '角6'], ['济北', 49, 5, '亢5'], ['清河', 45, 6, '昴9'],
  ['济南', 53, 7, '危1'], ['平原', 44, 8, '危11'], ['渤海', 44, 9, '箕1'], ['齐国', 50, 10, '虚6'], ['乐安', 43, 11, '危4'],
  ['东莱', 46, 12, '危9'], ['北海', 54, 13, '虚9'], ['右北平', 37, 14, '尾7'], ['辽西', 42, 15, '尾10'],
  // 别的方向（示意，只放候簿要用的几处和少量陪衬）
  ['赵郡', 2, 4, '毕8'], ['钜鹿', 14, 6, '昴3'], ['魏郡', 6, 2.5, '昴1'], ['河南', 268, 3, '星3'], ['河东', 284, 6, '张1'], ['弘农', 274, 8, '柳1'],
  ['陈留', 128, 2, '亢5'], ['沛', 118, 5, '房4'], ['梁', 100, 3, '房5'], ['东海', 92, 8, '奎1'], ['琅邪', 72, 10, '奎6'],
  ['汝南', 182, 6, '房2'], ['南阳', 214, 5, '翼6'], ['颍川', 226, 2.5, '房1'], ['南郡', 200, 11, '翼10'], ['上党', 318, 4, '鬼2'], ['太原', 334, 7, '井29'],
];

// ------------------------------------------------------------------ 第七关《流注》（G2 起从 src/game/level7/logic.ts import）
/**
 * 流注：只能动头；按一下护心镜，铜人吸一口气，全身同时往下传一节。
 * 姿态 [头, 左臂, 右臂, 扇, 气]，前四位 0 低 1 平 2 高；气 = 气走到第几节（开局 0，每一息多走一节，三息以后全通）。
 * 开局、舞姿、一息怎么传都在 logic.ts；这里只把它包成求解器的机关模型。
 */
import { moves as l7Moves, POSE_START as L7_POSE_START, sung as l7Sung } from '../../src/game/level7/logic.ts';
const liu7 = { name: 'l7.liu', family: 'shift', start: [...L7_POSE_START], key: (s) => s.join(''), moves: (s) => l7Moves(s), goal: (s) => l7Sung(s) };
Object.assign(MECHS, { liu7 });

// ------------------------------------------------------------------ 第五关《昭明》（透光镜；G2 起从 src/game/level5/logic.ts import）
/**
 * 南窗下的镜案、两个靶（屏门、合璧）、光怎么走、走法，都在 src/game/level5/logic.ts：求解器算的就是玩家玩的那一份。
 * 这里只按老名字转出去（docs/levels/L5/sketch-g1.mjs 和 G1 复核的脚本用这几个名字），再挂两个模型。
 */
import { BI as L5_BI_T, DESK as L5_DESK_T, done as l5DoneT, filled as l5FilledT, MEN as L5_MEN_T, moves as l5MovesT, trace as l5TraceT } from '../../src/game/level5/logic.ts';
export const L5_DESK = L5_DESK_T;
export const L5_MEN = L5_MEN_T;
export const L5_BI = L5_BI_T;
export const l5Trace = (mirrors, st, desk = L5_DESK_T) => l5TraceT(mirrors, st, desk);
export const l5Filled = l5FilledT;
export const l5Done = l5DoneT;
export const l5Moves = (target, st) => l5MovesT(target, st);
const l5Model = (t) => ({
  name: t.name,
  family: 'relay',
  start: t.start.map((e) => [...e]),
  key: (s) => JSON.stringify(s),
  moves: (s) => l5MovesT(t, s).map(([m, n]) => [m, n.map((e) => [...e])]),
  goal: (s) => l5DoneT(t, s),
});
const men5 = l5Model(L5_MEN_T);
const bi5 = l5Model(L5_BI_T);
import { FOCUS_MAX, FOCUS_START, adjustFocus, focused } from '../../src/game/level5/logic.ts';
const focus5 = {
  // 一枚玉钮、七档（2026-12-22 小改以前是三枚滑钮、343 个位置）。拖一下或点一道刻痕就到，不能把一次转动算作连续几步。
  name: 'l5.focus', family: 'slide', start: FOCUS_START, key: s => String(s),
  moves: s => Array.from({ length: FOCUS_MAX + 1 }, (_, j) => j).filter(j => j !== s).map(j => [`转到${j}`, adjustFocus(j)]),
  goal: focused,
};
Object.assign(MECHS, { men5, bi5, focus5 });

// ------------------------------------------------------------------ 第八关《尘封》（终章；G2 2026-12-10 起从 src/game/level8/logic.ts import）
/**
 * 以镜照之：透光镜放在哪个托上、铜人心在不在、铜人面朝哪（八方），然后让小样放水走一夜。左臂不归玩家扳：镜在手里、心在就平伸（2026-12-22）。
 * 一夜是一整步：酉到寅一口气走完（11 秒，回拨 1.2 秒），夜里什么都扳不动。设计见 docs/levels/L8/DESIGN.md「机关清单」。
 * 走法和「只有面南、左臂平才照到匣」都在 logic.ts；那一条由 docs/levels/L8/logic.check.mjs 用几何核（月柱、镜面斜角、落点）。
 */
import { AIM as L8_AIM, L8_ARM, L8_FACE, L8_HOLD, L8_LIT, L8_START, L8_ZHAO_START, l8Goal, l8InColumn, l8Moves } from '../../src/game/level8/logic.ts';
export { L8_AIM, L8_ARM, L8_FACE, L8_HOLD, L8_LIT, L8_START, l8InColumn, l8Moves };
// zhao 的模型从心在起算（安心是单独的一步；G1 spec 复核 r1 1d）
const ye8 = { name: 'l8.ye', family: 'aim', start: [...L8_ZHAO_START], key: (s) => s.join(''), moves: l8Moves, goal: l8Goal };
Object.assign(MECHS, { ye8 });
