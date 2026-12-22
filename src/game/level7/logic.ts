/**
 * 第七关《流注》的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * 设计、诚实条件见 docs/levels/L7/DESIGN.md；自检 docs/levels/L7/logic.check.mjs；求解器模型 tools/solver/mechs.mjs 的 liu7 从这里 import。
 *
 * 姿态 Pose = [头, 左臂, 右臂, 扇, 气]，前四位 0 低 1 平 2 高：
 *   头 = 幞头左脚的高低：0 左脚低、头歪向左；1 正；2 左脚高、头歪向右（左右都是铜人自己的左右）；
 *   臂 0 垂 1 平 2 举；扇（右手五片扇骨）0 合 1 半开 2 全开；
 *   气 = 气走到第几节：0 只在头里，1 到左臂，2 到右臂，3 到扇尖。只增不减（诚实条件 1）。
 */

// =====================================================================
//  顉其颐：姿态、一息、目标
// =====================================================================

export const PARTS = ['头', '左臂', '右臂', '扇'] as const;
export const PART_STATES = [
  ['歪向左', '正', '歪向右'],
  ['垂', '平', '举'],
  ['垂', '平', '举'],
  ['合', '半开', '全开'],
] as const;
/** 金线的节数：头→左臂、左臂→右臂、右臂→扇 */
export const SEGS = 3;

export type Pose = readonly [number, number, number, number, number];
/** 漆屏上的舞姿「侧首望扇」：头歪向右、左臂垂、右臂举、扇半开 */
export const POSE_TARGET: readonly number[] = [2, 0, 2, 1];

export type Move = '抬' | '压' | '息';
/** 合会时（还没醒）：头正、两臂垂、扇合，气只在头里 */
export const POSE_ASLEEP: Pose = [1, 0, 0, 0, 0];
/**
 * 醒来的示范（G5 冷玩三轮前，主 session 定）：它自己扳一下右展脚（头往右歪），吸一口气（气走一节，左臂接住头刚才的样子、举起来）。
 * 只教动词，不出字。示范前头正，离答案 8 下（第一手是吸）；示范完离答案 9 下、第一手是压——示范把它往远处摆，不白送解里的一步
 * （logic.check 验）。
 */
export const DEMO: readonly Move[] = ['抬', '息'];

/** 气这一息走到第几节（含）：开局第一息到左臂，以后每息多一节，三节以后全通 */
export const reach = (p: Pose) => Math.min(SEGS, p[4] + 1);

/**
 * 一息：气走到的每一节同时取它上面那一节吸气前的样子（诚实条件 1）。
 * 左臂取头（左脚低 → 垂，正 → 平，左脚高 → 举），右臂取左臂，扇取右臂（垂 → 合，平 → 半开，举 → 全开）。
 * 场景里是颈、左肩、右肩、右腕四个小展脚一齐往下抄一格，三节同时，不做成一节接一节的波。
 */
export function breath(p: Pose): Pose {
  const k = reach(p);
  const n = [...p] as [number, number, number, number, number];
  for (let j = 1; j <= k; j++) n[j] = p[j - 1];
  n[4] = k;
  return n;
}

/** 扳头：抬 = 左脚抬一格（头往右歪），压 = 左脚压一格（头往左歪）。到头了返回 null（展脚一顶回弹） */
export function tilt(p: Pose, m: '抬' | '压'): Pose | null {
  const h = p[0] + (m === '抬' ? 1 : -1);
  if (h < 0 || h > 2) return null;
  return [h, p[1], p[2], p[3], p[4]];
}

export function step(p: Pose, m: Move): Pose | null {
  return m === '息' ? breath(p) : tilt(p, m);
}

/**
 * 玩家接手时的开局＝示范做完：头歪向右、左臂举、右臂垂、扇合，气到左臂。头那片银亮着，第一手不是吸（G1 设计评审）。
 * 原来的开局 [2,0,0,0,0] 就是示范的第一手做完，它吸一口气正好到这里。
 */
export const POSE_START: Pose = DEMO.reduce<Pose>((p, m) => step(p, m)!, POSE_ASLEEP);

/** 求解器和提示共用：当前能做的几手 */
export function moves(p: Pose): [Move, Pose][] {
  const o: [Move, Pose][] = [];
  for (const m of ['抬', '压', '息'] as const) {
    const n = step(p, m);
    if (n) o.push([m, n]);
  }
  return o;
}

/** 漆屏四片银：哪处档位对了哪片亮，只看那一处（诚实条件 2）。亮几片，喉里就哼那句歌的前几个音（诚实条件 13） */
export const lit = (p: Pose): boolean[] => POSE_TARGET.map((v, i) => p[i] === v);
/** 四片全亮才歌（诚实条件 7） */
export const sung = (p: Pose) => lit(p).every(Boolean);

const key = (p: Pose) => p.join('');

/** 第三档提示：按当前姿态现算最短解的第一手；已经对了返回 null。场景里第三档打开以后每做完一手就再算一次，一路带到唱 */
export function nextMove(p: Pose): Move | null {
  if (sung(p)) return null;
  const seen = new Map<string, Move>([[key(p), '息']]);
  let q: [Pose, Move][] = moves(p).map(([m, n]) => [n, m]);
  for (const [n, m] of q) if (!seen.has(key(n))) seen.set(key(n), m);
  while (q.length) {
    const nq: [Pose, Move][] = [];
    for (const [x, first] of q) {
      if (sung(x)) return first;
      for (const [, n] of moves(x)) {
        if (seen.has(key(n))) continue;
        seen.set(key(n), first);
        nq.push([n, first]);
      }
    }
    q = nq;
  }
  return null;
}

/** 从开局照第三档一路做下去的那一条：压 息 抬 息 压 压 息 抬 抬（最短解只有这一条，logic.check 验） */
export const SOLUTION: readonly Move[] = (() => {
  const out: Move[] = [];
  let p = POSE_START;
  for (let m = nextMove(p); m; m = nextMove(p)) {
    out.push(m);
    p = step(p, m)!;
  }
  return out;
})();

/** 读档：存的姿态坏了（手改过、别的版本）就回开局 */
export function parsePose(v: unknown): Pose {
  if (!Array.isArray(v) || v.length !== 5) return POSE_START;
  if (!v.every((x) => Number.isInteger(x))) return POSE_START;
  if (v.slice(0, 4).some((x) => x < 0 || x > 2) || v[4] < 0 || v[4] > SEGS) return POSE_START;
  return [v[0], v[1], v[2], v[3], v[4]];
}

// =====================================================================
//  合会：五脏
// =====================================================================

export const ORGANS = ['肝', '心', '脾', '肺', '肾'] as const;
export type Organ = (typeof ORGANS)[number];
export const ALL_ORGANS = (1 << ORGANS.length) - 1;
export const organBit = (o: Organ) => 1 << ORGANS.indexOf(o);
/** 装回去接上哪一节金线（-1：不管金线）。肝接头→左臂，心接左臂→右臂，脾接右臂→扇 */
export const ORGAN_SEG: Record<Organ, number> = { 肝: 0, 心: 1, 脾: 2, 肺: -1, 肾: -1 };
/** 装回时的字幕：只说看得见、听得见的那一下（2026-12-22 改白话，原来是「肝回，目能视」这样五句） */
export const ORGAN_SAY: Record<Organ, string> = {
  肺: '它吸了一口长长的气。',
  肝: '它的眼睛亮了。',
  心: '它哼出了一个音。北墙下有什么跟着一响。',
  脾: '右手的扇子张了一下。',
  肾: '它站稳了。',
};
/** 扇子和银纹差在哪：张过头、还没张够；一样就是空的 */
export const fanOff = (p: Pose): string => (p[3] > POSE_TARGET[3] ? '扇子张过头了' : p[3] < POSE_TARGET[3] ? '扇子还没张够' : '');

/** 三节金线接没接上 */
export const joined = (organs: number): boolean[] =>
  Array.from({ length: SEGS }, (_, s) => ORGANS.some((o, i) => ORGAN_SEG[o] === s && organs & (1 << i)));
/** 放一件进去：槽形状各异，只收对的那件，次序随意（诚实条件 6）。返回新的掩码；放不进返回 null */
export function place(organs: number, o: Organ, slot: Organ): number | null {
  if (o !== slot || organs & organBit(o)) return null;
  return organs | organBit(o);
}

// =====================================================================
//  存档、读档、提示
// =====================================================================

export const L7_FLAG = {
  start: 'l7_start',
  /** 五脏齐了：胸扇合上、整座转向西窗 */
  hehui: 'l7_hehui',
  /** 影子对上舞姿，铜人歌了（spec 的 liu） */
  liu: 'l7_liu',
  /** 捧其手：托过了，舞过了，胸扇再开（spec 的 peng） */
  wu: 'l7_wu',
  /** 取出木心 */
  xin: 'l7_xin',
  /** 结局演完 */
  finale: 'l7_finale',
} as const;

export const L7_SAVE = {
  /** 装回去的脏器（五位掩码，顺序同 ORGANS） */
  organs: 'l7_organs',
  /** 领颅时的姿态（含气走到第几节） */
  pose: 'l7_pose',
} as const;

export const L7_ITEM = { xin: 'muxin' } as const;

type Has = (f: string) => boolean;
type Get = <T>(k: string, def: T) => T;

export interface L7Scene {
  /** 装回去的脏器；其余还在座前朱漆盘里 */
  organs: number;
  /** 胸扇敞着（合会前、舞罢到取心之间） */
  chestOpen: boolean;
  /** 整座已经转向西窗，影子落在漆屏上 */
  facingWindow: boolean;
  /** 三节金线接没接上 */
  joined: boolean[];
  pose: Pose;
  /** 能不能领颅（扳头、吸气） */
  leading: boolean;
  /** 在唱（歌了以后到取心之前） */
  singing: boolean;
  /** 举着的右手亮着、等捧（按住往上托） */
  handWaiting: boolean;
  /** 木心还在胸里 */
  heartIn: boolean;
  /** 结局以后：朝西窗站着，不亮 */
  dormant: boolean;
}

export function sceneFromFlags(has: Has, get: Get): L7Scene {
  const hehui = has(L7_FLAG.hehui);
  const liu = has(L7_FLAG.liu);
  const wu = has(L7_FLAG.wu);
  const xin = has(L7_FLAG.xin);
  // 合会以后五件一定都在；合会前只认存下的掩码
  const organs = hehui ? ALL_ORGANS : get<number>(L7_SAVE.organs, 0) & ALL_ORGANS;
  // 歌了以后姿态就定在舞姿上（气全通）
  const pose: Pose = liu ? [...POSE_TARGET, SEGS] as unknown as Pose : hehui ? parsePose(get<unknown>(L7_SAVE.pose, null)) : POSE_ASLEEP;
  return {
    organs,
    chestOpen: !hehui || (wu && !xin),
    facingWindow: hehui,
    joined: joined(organs),
    pose,
    leading: hehui && !liu,
    singing: liu && !xin,
    handWaiting: liu && !wu,
    heartIn: !xin,
    dormant: has(L7_FLAG.finale),
  };
}

/** 第三档那一手怎么说。场景里同时让那只玉环或护心镜闪着 */
export function moveText(m: Move): string {
  if (m === '息') return '按胸前的护心镜，让它吸一口气。';
  return m === '抬'
    ? '拉它右边那只帽翅上的玉环（你看过去在左边），头往那边歪一格。'
    : '拉它左边那只帽翅上的玉环（你看过去在右边），头往那边歪一格。';
}

export function hintsL7(has: Has, get: Get): string[] {
  if (has(L7_FLAG.xin)) return [];
  if (has(L7_FLAG.wu)) return ['胸扇又开了，正中那颗木心亮着。', '把木心取出来。'];
  if (has(L7_FLAG.liu)) return ['它在唱，举着的右手亮着。', '按住它举着的右手，往上一托。'];
  if (!has(L7_FLAG.hehui))
    return [
      '座前的朱漆盘里有五件木刻的脏器，它的胸膛是空的。凑近胸口，盘子会升上来。',
      '拿起一件，放进形状一样的槽口里，先放哪件都行。放错了，对的那个槽口会亮一阵。',
    ];
  const p = parsePose(get<unknown>(L7_SAVE.pose, null));
  const m = nextMove(p);
  return [
    '让它的影子和漆屏上的银纹合在一处，它就会唱。能动的只有两样：拉帽翅上的玉环，头往那边歪；按胸前的护心镜，它吸一口气。' +
      (p[4] >= SEGS ? '乱了也不怕，吸三口气，全身就都换过一遍。' : '') +
      '腰间的玉环能退回上一手，点它的脸，它会再做一遍给你看。',
    '每吸一口气，头的样子传给左臂，左臂刚才的样子传给右臂，右臂刚才的样子传给扇子，几处一起动。扇子离头最远，它要的样子得最先从头上送下去，头最后摆。',
    m ? moveText(m) : '四片银纹都亮了。',
  ];
}
