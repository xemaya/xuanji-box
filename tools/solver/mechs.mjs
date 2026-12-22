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

// ------------------------------------------------------------------ 第四关《指南》（G1 第四轮，2026-12-09 恢复；G2 改成从 src/game/level4/logic.ts import）
/**
 * 入台：台（车场上车的比例的一件石器）。指南车要倒上台、车头（辕）向南，木人还得正指南。设计见 docs/levels/L4/DESIGN.md。
 * 车身：两个矩形——车厢（横向半宽 1.2，前后各 1.2）+ 辕（从车厢前沿往前 1.8，半宽 0.25），外扩 PAD。
 * 碰撞：转动每 1° 查一次、直行每 0.1 格查一次，矩形对方格用分离轴判重叠（离转心最远的点约 4.5，1° 挪约 0.08，
 *   两次采样之间最多漏查半步约 0.04 < PAD；第四轮 spec 复核用 0.05° / 0.01 细采样逐条比对过，结果一样）。
 * 车的中心（两轮轴中点）在整数格点上；轮距 2（两轮在中心左右各 1）。
 *   进 / 退：直走一格。
 *   折（原地折，燕肃法）：往一只轮下垫轫，绕这只轮转 90°——木人准。轫垫在沙上打滑：这只轮所在的格是沙地就折不了。
 *   弧：斜拖车辕，绕离中心 3 的点转 90°（内轮半径 = 轮距）——离合只量外轮，木人多转一个直角。按车转方向记账（顺 +1 / 逆 −1），
 *       所以两段车转方向相反的弧，木人的偏差正好抵消。都能倒着做。「复」回到台门口开局（木人正）。
 * 为什么用沙地（第四轮）：第四轮初稿靠台前山石挡原地折，spec 复核验算余量只有 0.03 格（真车身只折就挤进去了），
 *   约 1.7 万张同模板的图里没有一张稳的；两格大石的模板也扫不出来。改成「沙上垫不住轫」：能不能折是看得见的地面，不靠发丝几何。
 * 结构：车头要转半圈（北 → 南），木人的偏差等于弧的累计转向，所以半圈只能靠原地折，折只能在石板上（台门口一带、东边一条）；
 *   沙地上只能弧，要让弧正负相消。
 * 布局（随机扫的，临时脚本）：只用原地折到不了；只管车位 12 步（木人差两格，指北）；木人要正，最少 16 步，最短解 2 个
 *   （差在中间一格「退」放在弧前还是弧后）。728 态、乱拨 < 0.01%、没有死局。
 * 容差（第五轮 spec 复核验算）：PAD 0–0.22、车厢 ±10%、辕长 1.4–2.2 之内，最少 16 步、只折到不了都不变。
 *   PAD 取 0.09：PAD 0.06 时约 40 条弧离台场南沿只差 0.0055 格（辕尖扫过半径约 4.508），0.09 落在两组临界（0.08、0.106）之间。
 * 承重的不只是台墙：台场外沿（W、H 的边）也是墙——南、西沿往外挪约 0.56 格，只用原地折 10 步就进去了；去掉沙地规则，只折 8 步就进。
 *   G2 外沿要做成看得见的矮沿，撞上时和台墙一样亮。
 * G2 起模型搬进 src/game/level4/logic.ts（L4_DOCK、tryMove），这里 import；游戏整步先判碰撞再播动画；画面上的车身照含 PAD 的框画。
 */
import { DOCK_START, dockSolved, L4_DOCK, MOVES as L4_MOVES, tryMove as l4Try } from '../../src/game/level4/logic.ts';
export { L4_DOCK };
{
  // 模型在 src/game/level4/logic.ts（tryMove：连续扫掠、沙上垫不住轫）；这里只包成求解器要的样子，外加「复」回台门口
  const start = DOCK_START.slice();
  const dock4 = {
    name: 'l4.dock',
    family: 'vehicle',
    start,
    key: (s) => s.join(','),
    decode: (k) => k.split(',').map(Number),
    moves: (s) => {
      const out = [];
      for (const m of L4_MOVES) {
        const r = l4Try(L4_DOCK, s, m);
        if (r.ok) out.push([m, r.to.slice()]);
      }
      if (s.join() !== start.join()) out.push(['复', start.slice()]);
      return out;
    },
    goal: (s) => dockSolved(s),
  };
  Object.assign(MECHS, { dock4 });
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
import { FOCUS_START, adjustFocus, focused } from '../../src/game/level5/logic.ts';
const focus5 = {
  name: 'l5.focus', family: 'slide', start: FOCUS_START, key: s => s.join(''),
  // 点任意一格可直达，不能把一次拨动算作连续六步。
  moves: s => s.flatMap((from, i) => Array.from({ length: 7 }, (_, j) => j).filter(j => j !== from)
    .map(j => [`${i}→${j}`, adjustFocus(s, i, j)])),
  goal: focused,
};
Object.assign(MECHS, { men5, bi5, focus5 });

// ------------------------------------------------------------------ 第八关《尘封》（终章；G2 2026-12-10 起从 src/game/level8/logic.ts import）
/**
 * 以镜照之：透光镜放在哪个托上、铜人心在不在、铜人面朝哪（八方）、左臂（垂 / 平 / 举），然后让小样放水走一夜。
 * 一夜是一整步：酉到寅一口气走完（15 秒，回拨 2 秒），夜里什么都扳不动。设计见 docs/levels/L8/DESIGN.md「机关清单」。
 * 走法和「只有面南、左臂平才照到匣」都在 logic.ts；那一条由 docs/levels/L8/logic.check.mjs 用几何核（月柱、镜面斜角、落点）。
 */
import { AIM as L8_AIM, L8_ARM, L8_FACE, L8_HOLD, L8_LIT, L8_START, L8_ZHAO_START, l8Goal, l8InColumn, l8Moves } from '../../src/game/level8/logic.ts';
export { L8_AIM, L8_ARM, L8_FACE, L8_HOLD, L8_LIT, L8_START, l8InColumn, l8Moves };
// zhao 的模型从心在起算（安心是单独的一步；G1 spec 复核 r1 1d）
const ye8 = { name: 'l8.ye', family: 'aim', start: [...L8_ZHAO_START], key: (s) => s.join(''), moves: l8Moves, goal: l8Goal };
Object.assign(MECHS, { ye8 });
