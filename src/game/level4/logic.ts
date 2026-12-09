/**
 * 第四关《指南》各机关的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * tools/solver/mechs.mjs 从这里 import——求解器算的就是玩家玩的那一份。
 * 设计、诚实条件见 docs/levels/L4/DESIGN.md。
 *
 * 坐标：车的比例，一格 = 半个车宽。x 向东、y 向北（世界里 -X 是东、+Z 是南，level4.ts 负责换算）。
 * 车的中心（两轮轴中点）落在整数格点上；轮距 2（两轮在中心左右各 1）。
 */

// =====================================================================
//  车身与走法
// =====================================================================

/** 车身：车厢（横向半宽、轴后、轴前）+ 辕（从车厢前沿往前、半宽）。碰撞框再外扩 PAD */
export const CAR = { halfW: 1.2, back: 1.2, front: 1.2, shaftLen: 1.8, shaftHalfW: 0.25 } as const;
/** 碰撞外扩。画面上的车身照含 PAD 的框画（诚实条件 1） */
export const PAD = 0.09;
/** 弧的半径：内轮半径 = 轮距（2），转心离车中心 3 */
export const ARC_R = 3;
/** 原地折：绕内轮（离中心 1） */
export const PIVOT_R = 1;

/** 车头方向：0 北、1 东、2 南、3 西 */
export type Heading = 0 | 1 | 2 | 3;
/** [x, y, 车头, 木人偏差 e（四分之一圈，0 = 正；弧一次按车转方向 ±1）] */
export type Pose = readonly [number, number, number, number];

export const DIR: readonly (readonly [number, number])[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** 走法。名字只在求解器、提示第三档以外的地方用（UI 不出现账面名字，诚实条件 6） */
export const MOVES = ['进', '退', '右折', '左折', '右折退', '左折退', '右弧', '左弧', '右弧退', '左弧退'] as const;
export type Move = (typeof MOVES)[number];

interface MoveSpec {
  /** 直走：+1 进、-1 退；转：null */
  step: number | null;
  /** 转心在车身右侧多远（负数在左侧） */
  dist: number;
  /** 车头顺时针转 */
  cw: boolean;
  arc: boolean;
}
const SPEC: Record<Move, MoveSpec> = {
  进: { step: 1, dist: 0, cw: true, arc: false },
  退: { step: -1, dist: 0, cw: true, arc: false },
  // 前进右折：绕右轮顺时针；前进左折：绕左轮逆时针；倒车右打：绕右轮逆时针；倒车左打：绕左轮顺时针
  右折: { step: null, dist: PIVOT_R, cw: true, arc: false },
  左折: { step: null, dist: -PIVOT_R, cw: false, arc: false },
  右折退: { step: null, dist: PIVOT_R, cw: false, arc: false },
  左折退: { step: null, dist: -PIVOT_R, cw: true, arc: false },
  右弧: { step: null, dist: ARC_R, cw: true, arc: true },
  左弧: { step: null, dist: -ARC_R, cw: false, arc: true },
  右弧退: { step: null, dist: ARC_R, cw: false, arc: true },
  左弧退: { step: null, dist: -ARC_R, cw: true, arc: true },
};
export const isArc = (m: Move) => SPEC[m].arc;
export const isPivot = (m: Move) => SPEC[m].step === null && !SPEC[m].arc;
/** 原地折垫轫的那只轮：'R' 右、'L' 左；不是折就 null */
export const chockSide = (m: Move): 'L' | 'R' | null => (isPivot(m) ? (SPEC[m].dist > 0 ? 'R' : 'L') : null);
/** 往前走（进、前进的折和弧）还是往后 */
export const forward = (m: Move) => (SPEC[m].step ?? (SPEC[m].cw === SPEC[m].dist > 0 ? 1 : -1)) > 0;

const A = (h: number) => (h * Math.PI) / 2;

/** 走到一半的车：中心 (x, y)、车头角 ang（弧度，0 = 北，顺时针为正） */
export interface Placed {
  x: number;
  y: number;
  ang: number;
}

/** 第 t（0–1）处的车位。转的时候按角度均匀走 */
export function poseAt(s: Pose, m: Move, t: number): Placed {
  const [x, y, h] = s;
  const sp = SPEC[m];
  if (sp.step !== null) return { x: x + DIR[h][0] * sp.step * t, y: y + DIR[h][1] * sp.step * t, ang: A(h) };
  const r = [Math.cos(A(h)), -Math.sin(A(h))];
  const o = [x + r[0] * sp.dist, y + r[1] * sp.dist];
  const th = (sp.cw ? 1 : -1) * t * (Math.PI / 2);
  const dx = x - o[0];
  const dy = y - o[1];
  return { x: o[0] + dx * Math.cos(th) + dy * Math.sin(th), y: o[1] - dx * Math.sin(th) + dy * Math.cos(th), ang: A(h) + th };
}

/** 走完以后的车位（不查碰撞） */
export function endPose(s: Pose, m: Move): Pose {
  const sp = SPEC[m];
  const p = poseAt(s, m, 1);
  const dh = sp.step !== null ? 0 : sp.cw ? 1 : -1;
  return [Math.round(p.x), Math.round(p.y), (s[2] + dh + 4) % 4, sp.arc ? (s[3] + dh + 4) % 4 : s[3]];
}

/** 转心（垫轫的那只轮、或弧的圆心），直走没有 */
export function pivotPoint(s: Pose, m: Move): [number, number] | null {
  const sp = SPEC[m];
  if (sp.step !== null) return null;
  const r = [Math.cos(A(s[2])), -Math.sin(A(s[2]))];
  return [s[0] + r[0] * sp.dist, s[1] + r[1] * sp.dist];
}

/** 车身两块矩形（车厢、辕）的四角，含外扩 pad */
export function carRects(p: Placed, pad = PAD): [number, number][][] {
  const f = [Math.sin(p.ang), Math.cos(p.ang)];
  const r = [Math.cos(p.ang), -Math.sin(p.ang)];
  const mk = (b: number, fr: number, hw: number) => {
    const P = (u: number, v: number): [number, number] => [p.x + f[0] * u + r[0] * v, p.y + f[1] * u + r[1] * v];
    return [P(fr, -hw), P(fr, hw), P(-b, hw), P(-b, -hw)];
  };
  return [mk(CAR.back + pad, CAR.front + pad, CAR.halfW + pad), mk(-CAR.front, CAR.front + CAR.shaftLen + pad, CAR.shaftHalfW + pad)];
}

/** 辕头（拖车辕的把手）的位置 */
export function shaftTip(p: Placed): [number, number] {
  const L = CAR.front + CAR.shaftLen;
  return [p.x + Math.sin(p.ang) * L, p.y + Math.cos(p.ang) * L];
}

// =====================================================================
//  场地：方格墙、沙地、外沿
// =====================================================================

export interface Field {
  /** 西南角那一格的坐标 */
  x0: number;
  y0: number;
  /** 宽、高（格数）。外沿是墙 */
  W: number;
  H: number;
  /** 挡车的格（"x,y"） */
  block: readonly string[];
  /** 沙地：垫轫的那只轮落在这里就折不了 */
  sand?: { x: readonly [number, number]; y: readonly [number, number] } | null;
  /** 外沿上开着的口（只有这里不挡）：[x 下限, x 上限, y 下限, y 上限]，只给车场用 */
  gaps?: readonly (readonly [number, number, number, number])[];
}

/** 多边形和方格 [sx±0.5]×[sy±0.5] 重不重叠（分离轴） */
function overlapCell(poly: [number, number][], sx: number, sy: number): boolean {
  const sq: [number, number][] = [
    [sx - 0.5, sy - 0.5],
    [sx + 0.5, sy - 0.5],
    [sx + 0.5, sy + 0.5],
    [sx - 0.5, sy + 0.5],
  ];
  const axes: [number, number][] = [
    [1, 0],
    [0, 1],
  ];
  for (let i = 0; i < 4; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % 4];
    axes.push([a[1] - b[1], b[0] - a[0]]);
  }
  for (const ax of axes) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const q of poly) {
      const d = q[0] * ax[0] + q[1] * ax[1];
      a0 = Math.min(a0, d);
      a1 = Math.max(a1, d);
    }
    for (const q of sq) {
      const d = q[0] * ax[0] + q[1] * ax[1];
      b0 = Math.min(b0, d);
      b1 = Math.max(b1, d);
    }
    if (a1 <= b0 || b1 <= a0) return false;
  }
  return true;
}

export const onSand = (f: Field, x: number, y: number) =>
  !!f.sand && x >= f.sand.x[0] && x <= f.sand.x[1] && y >= f.sand.y[0] && y <= f.sand.y[1];

const cellsCache = new WeakMap<Field, [number, number][]>();
const cellsOf = (f: Field) => {
  let c = cellsCache.get(f);
  if (!c) cellsCache.set(f, (c = f.block.map((k) => k.split(',').map(Number) as [number, number])));
  return c;
};

/** 一个姿态碰不碰：碰了给出碰到的东西（格、或外沿） */
export function collide(f: Field, p: Placed, pad = PAD): { cell?: [number, number]; rim?: 'N' | 'E' | 'S' | 'W'; at: [number, number] } | null {
  const lo = [f.x0 - 0.5, f.y0 - 0.5];
  const hi = [f.x0 + f.W - 0.5, f.y0 + f.H - 0.5];
  const inGap = (q: [number, number]) => (f.gaps ?? []).some((g) => q[0] >= g[0] && q[0] <= g[1] && q[1] >= g[2] && q[1] <= g[3]);
  for (const poly of carRects(p, pad)) {
    for (const q of poly) {
      if (inGap(q)) continue;
      if (q[0] < lo[0]) return { rim: 'W', at: q };
      if (q[0] > hi[0]) return { rim: 'E', at: q };
      if (q[1] < lo[1]) return { rim: 'S', at: q };
      if (q[1] > hi[1]) return { rim: 'N', at: q };
    }
    for (const c of cellsOf(f)) if (overlapCell(poly, c[0], c[1])) return { cell: c, at: [c[0], c[1]] };
  }
  return null;
}

export type Tried =
  | { ok: true; to: Pose }
  /** sand：垫轫的那只轮在沙上，轫打滑，车不动；hit：走到 t 处碰上了 */
  | { ok: false; why: 'sand'; wheel: [number, number] }
  | { ok: false; why: 'hit'; t: number; cell?: [number, number]; rim?: 'N' | 'E' | 'S' | 'W'; at: [number, number] };

/** 试走一步：转动每 1° 查一次、直行每 0.1 格查一次（连续扫掠，第四轮 spec 复核验过和细采样一致） */
export function tryMove(f: Field, s: Pose, m: Move, pad = PAD): Tried {
  if (isPivot(m)) {
    const w = pivotPoint(s, m)!;
    const wx = Math.round(w[0]);
    const wy = Math.round(w[1]);
    if (onSand(f, wx, wy)) return { ok: false, why: 'sand', wheel: [wx, wy] };
  }
  const n = SPEC[m].step !== null ? 10 : 90;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const c = collide(f, poseAt(s, m, t), pad);
    if (c) return { ok: false, why: 'hit', t: (i - 1) / n, ...c };
  }
  return { ok: true, to: endPose(s, m) };
}

// =====================================================================
//  台（入台，dock4）
// =====================================================================

/**
 * 台：车场上车的比例的一件石器。指南车要倒上台、辕向南，木人还得正指南。
 * 台前沙地 x 1–7、y 3–8；台场外沿是矮沿（承重：南、西沿外挪约半格，只用原地折 10 步就进去了）。
 * 布局、容差、为什么用沙地见 tools/solver/mechs.mjs「第四关《指南》」的注释和 DESIGN。
 */
export const L4_DOCK: Field = {
  x0: 0,
  y0: 0,
  W: 10,
  H: 12,
  // 台：三面台墙，口朝南（台内 x 4–6、y 9–10）
  block: ['3,9', '3,10', '3,11', '7,9', '7,10', '7,11', '4,11', '5,11', '6,11'],
  sand: { x: [1, 7], y: [3, 8] },
};
/** 台门口：车头向北、木人正（车由台门开进来停在这里） */
export const DOCK_START: Pose = [7, 1, 0, 0];
/** 车厢倒进两堵台墙之间，辕向南伸出台口 */
export const DOCK_GOAL: readonly [number, number, number] = [5, 9, 2];

export const atDock = (s: Pose) => s[0] === DOCK_GOAL[0] && s[1] === DOCK_GOAL[1] && s[2] === DOCK_GOAL[2];
export const dockSolved = (s: Pose) => atDock(s) && s[3] === 0;

/** 到位以后木人引臂落在哪（诚实条件 7）：in 落进承口；edge 搭在承口沿上（偏一格）；wall 顶到台后墙（指北） */
export function dockArrival(s: Pose): 'in' | 'edge' | 'wall' | null {
  if (!atDock(s)) return null;
  return s[3] === 0 ? 'in' : s[3] === 2 ? 'wall' : 'edge';
}

/** 提示第三档：一条最短解（求解器 BFS 出的两条之一） */
export const DOCK_SOLUTION: readonly Move[] = ['进', '进', '进', '进', '右折退', '左折', '退', '右弧退', '退', '退', '右弧', '退', '退', '退', '退', '退'];

// =====================================================================
//  车场（出棚、开到台门）
// =====================================================================

/**
 * 车场：台南边的石板地，坐标和台连着（台场南沿就是车场北沿，y = -0.5）。车棚在西南角，门朝东。
 * 车在棚里车头向北；棚里西边停着记里鼓车，东边是门框：原地折哪边都转不开，只能弧出去（出棚）——
 * 一弧落在校南处，车头向东，木人跟着多转了一个直角（开局木人松着，指午）。
 * 试车记：「校于午，挂鼓车。仙人在辕右，鼓四。右轮落，折，仙人背辕，鼓四。止于台门，下撑。」
 */
const YARD_WALLS = [
  // 车棚北墙
  '-4,-6', '-3,-6', '-2,-6', '-1,-6', '0,-6', '1,-6', '2,-6',
  // 东墙：门洞在 y -10 到 -7 之间，门框以南一段
  '2,-14', '2,-13', '2,-12', '2,-11',
];
/** 校南处南边一只小书几（几上一卷书：试车记 + 铜辖）占的格：挡车，但不画成矮栏 */
export const SCROLL_CELLS = ['4,-13', '5,-13', '6,-13', '4,-14', '5,-14', '6,-14'];
YARD_WALLS.push(...SCROLL_CELLS);
/** 记里鼓车停在棚里的位置（车头向北，占南北三格；挂上指南车以前，它也挡车）。棚里一共只到得了 5 个车位，出口只有一弧 */
export const DRUM_CART: readonly [number, number] = [-3, -11];
const DRUM_CELLS = ['-3,-12', '-3,-11', '-3,-10'];
export const L4_YARD: Field = { x0: -4, y0: -14, W: 17, H: 14, block: [...YARD_WALLS, ...DRUM_CELLS], sand: null };
/** 鼓车挂走以后的车场 */
export const L4_YARD_HITCHED: Field = { x0: -4, y0: -14, W: 17, H: 14, block: YARD_WALLS, sand: null };
/** 车停在棚里：车头向北，木人指午 */
export const SHED_START: Pose = [-1, -12, 0, 0];
/** 校南处：出棚那一弧落在这里，车头向东（地上浅刻二十四向） */
export const XIAONAN: readonly [number, number, number] = [2, -9, 1];
/** 车整个出了棚门（车厢后沿过了门框） */
export const outOfShed = (s: Pose) => s[0] >= 2 || s[1] >= -5;
/** 台门前的机括石板：车头向北，停上去下撑 */
export const PLATE: readonly [number, number, number] = [7, -4, 0];
export const atPlate = (s: Pose) => s[0] === PLATE[0] && s[1] === PLATE[1] && s[2] === PLATE[2];
/** 车停在机括石板上、木人正，下撑才压得下（门楣刻「午」，诚实条件 11） */
export const plateOpens = (s: Pose) => atPlate(s) && s[3] === 0;
/** 出棚：一弧 */
export const SHED_EXIT: readonly Move[] = ['右弧'];
/** 试车记照走（从校南处）：东四步，左折，北四步 */
export const ROUTE: readonly Move[] = ['进', '进', '进', '进', '左折', '进', '进', '进', '进'];

// =====================================================================
//  木人（二十四向）、离合
// =====================================================================

/** 二十四向，从子（正北）顺时针：子 癸 丑 艮 寅 甲 卯 乙 辰 巽 巳 丙 午 丁 未 坤 申 庚 酉 辛 戌 乾 亥 壬 */
export const XIANG24 = ['子', '癸', '丑', '艮', '寅', '甲', '卯', '乙', '辰', '巽', '巳', '丙', '午', '丁', '未', '坤', '申', '庚', '酉', '辛', '戌', '乾', '亥', '壬'] as const;
export const WU = 12;

/** 木人指的绝对方向（二十四向的格）：车头 h、木人偏差 e；偏差是逆着车转的方向转（外轮多走、大平轮多反转） */
export function figureDir(h: number, e: number): number {
  void h;
  return (((WU - e * 6) % 24) + 24) % 24;
}

/** 校车：拔了辖手拨木人，一次一格（二十四向）。辖孔按木人指绝对正南判（诚实条件 4） */
export const pinFits = (dir24: number) => dir24 === WU;

/** 离合：两只小平轮挂回绳上。0 = 没挂，'L' / 'R' = 挂在哪根绳上。挂对：左轮挂左绳、右轮挂右绳 */
export type Hang = readonly [0 | 'L' | 'R', 0 | 'L' | 'R'];
export const HANG_START: Hang = [0, 0];
export function hangWheel(h: Hang, wheel: 0 | 1, cord: 'L' | 'R'): [0 | 'L' | 'R', 0 | 'L' | 'R'] {
  const t: [0 | 'L' | 'R', 0 | 'L' | 'R'] = [h[0], h[1]];
  // 一根绳只挂一只：挂到别的轮占着的绳上，那只先掉下来
  const other = wheel === 0 ? 1 : 0;
  if (t[other] === cord) t[other] = 0;
  t[wheel] = cord;
  return t;
}
/** 挂对的那只：坠子垂正 */
export const hangRight = (h: Hang, wheel: 0 | 1) => h[wheel] === (wheel === 0 ? 'L' : 'R');
export const hangSolved = (h: Hang) => hangRight(h, 0) && hangRight(h, 1);

// =====================================================================
//  存档、读档、提示
// =====================================================================

export const L4_FLAG = {
  start: 'l4_start',
  /** 拿了校南处南边书几上的卷（试车记 + 铜辖） */
  scroll: 'l4_scroll',
  hang: 'l4_hang',
  chu: 'l4_chu',
  mirror: 'l4_mirror',
  jiao: 'l4_jiao',
  pin: 'l4_pin',
  gua: 'l4_gua',
  /** 台门开了（开到台门、下撑） */
  lu: 'l4_lu',
  finale: 'l4_finale',
} as const;

export const L4_SAVE = {
  hang: 'l4_hang_at',
  /** 车场里车的位置（出棚以后） */
  yard: 'l4_yard_at',
  /** 台上车的位置 */
  dock: 'l4_dock_at',
  /** 拔辖时木人指的二十四向 */
  dial: 'l4_dial',
} as const;

export const L4_ITEM = { scroll: 'shiche', xia: 'xia' } as const;

type Has = (f: string) => boolean;

export interface L4Scene {
  /** 卷还在书几上 */
  scrollOnDesk: boolean;
  /** 车还在棚里 */
  inShed: boolean;
  /** 台门开着（车已经开进台场） */
  gateOpen: boolean;
  /** 鼓车挂在指南车后头 */
  drumHitched: boolean;
  /** 辖插着（木人锁死） */
  pinned: boolean;
}

export function sceneFromFlags(has: Has): L4Scene {
  return {
    scrollOnDesk: !has(L4_FLAG.scroll),
    inShed: !has(L4_FLAG.chu),
    gateOpen: has(L4_FLAG.lu),
    drumHitched: has(L4_FLAG.gua),
    pinned: has(L4_FLAG.pin),
  };
}

export function hintsL4(has: Has): string[] {
  if (has(L4_FLAG.finale)) return [];
  if (!has(L4_FLAG.hang))
    return [
      '车棚里那辆独辕车，车厢上立着木仙人。车厢的盖子能揭开——里面有东西掉了。',
      '揭开车厢：两只小平轮掉在底板上，车辕下垂着两根绳。把它们挂回绳上。',
      '左边那只挂左边的绳，右边那只挂右边的绳：挂对了，铁坠子垂得正正的，「咔」一声。',
    ];
  if (!has(L4_FLAG.chu))
    return [
      '车修好了，把它开出棚去。拖车辕就能推着走；点一只轮子，往它底下垫上轫，再推辕，车就绕着那只轮子原地折。',
      '棚门窄：原地折，车身会挪到门框上。试试斜着拖车辕。',
      '把车辕往右前方斜着拖：车弧出棚门，停在门外刻着方位的石板上。留意木仙人——它跟着多转了一个直角。',
    ];
  if (!has(L4_FLAG.scroll))
    return ['校南处南边有一只小书几，几上搁着一卷书，拿来看看。', '卷面是师父的试车记，轴头里还卡着一枚铜辖。'];
  if (!has(L4_FLAG.pin)) {
    if (!has(L4_FLAG.jiao) && has(L4_FLAG.mirror))
      return ['石板上浅刻的二十四向显出来了，「午」在正南。', '木仙人现在手拨得动：拨到「午」，辖孔对上了，会「咔」一声。'];
    if (!has(L4_FLAG.jiao))
      return [
        '试车记第一句：「校于午」。车停在棚外那片石板上，地上刻着东西，正面看不清。',
        '举起透光镜，凑近石板：镜子把低低的晨光斜掠过地面，浅刻的二十四向显出来。',
        '木仙人现在手拨得动：拨到「午」（正南），辖孔对上了，会「咔」一声。',
      ];
    return ['木人指着正南了。把铜辖（物品栏）插进贯心轴，锁住它。'];
  }
  if (!has(L4_FLAG.gua)) return ['试车记：「挂鼓车」。车棚里还停着一辆两层的小车——记里鼓车。把它挂到指南车后头。'];
  if (!has(L4_FLAG.lu))
    return [
      '照试车记开：「仙人在辕右」是车头向东，木人指南、在车辕右手边。鼓车一步敲一声。',
      '「右轮落，折」说的是车厢里右边那只小平轮落下——车往左折：往左轮底下垫轫，再往前推。开到台门前那块石板上，下撑。',
      '向东推四步，点左轮垫轫往前推（左折），再向北推四步，停在台门前的石板上，点车撑。木人要正对门楣的「午」：路上弧过的话，回校南处拔辖重校。',
    ];
  return [
    '车要倒着上台：台口窄、辕长，车头向北进不去。台前一片沙，轫垫在沙上会打滑，那里只能弧。',
    '弧一次，木人就偏一格；车头往另一边转的弧能把它拨回来。可车头要转半圈，这半圈只能靠原地折——折只能在石板上。',
    '先向北推四步，到东边那条石板上：垫右轮往后推，再垫左轮往前推，车头掉向南。往后推一步，车辕往左前方斜拖着倒（弧），再退两步，车辕往右前方斜拖着进（弧回来），然后一路退进台。',
  ];
}
