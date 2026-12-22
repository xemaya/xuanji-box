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
// （第二批：校南处南边的小书几删了，卷搁在棚门柱的小搁板上，不占车场的格）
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

/**
 * 离合（第二批）：两只小平轮都挂着，可辕端两根绳交叉了——左滑轮的绳拴在右小平轮上。
 * 一转弯，该落下的是外侧那只（后门左扇里刻：「左折，右小平轮落；右折，左小平轮落」）；交叉时落下的是里侧那只，
 * 大平轮不动、木仙人跟着车身转，绳在辕下绞紧，车弹回原位。点挂钩把两根绳的下头对调。
 */
export type Cords = 'X' | 'ok';
export const CORDS_START: Cords = 'X';
export const swapCords = (c: Cords): Cords => (c === 'X' ? 'ok' : 'X');
/** 往 dir 那边试折一下（dir：车往哪边折） */
export function turnTest(c: Cords, dir: 'L' | 'R'): { drops: 'L' | 'R'; inner: boolean; figureTurns: boolean; binds: boolean } {
  const outer = dir === 'L' ? 'R' : 'L';
  if (c === 'ok') return { drops: outer, inner: false, figureTurns: false, binds: false };
  return { drops: dir, inner: true, figureTurns: true, binds: true };
}

/**
 * 记里鼓车（第二批）：卢道隆之法。下平轮轴上该套三齿的旋风轮（粗齿，配中平轮），中平轮轴上该套十齿的小平轮（细齿，配上平轮）。
 * 两只都不在：旋风轮卡在指南车车厢后门右扇的备件槽里，十齿轮挂在棚北墙的工具架上。齿距同才咬得上。
 */
export type Gear = 3 | 10;
export interface DrumFit {
  /** 下平轮轴头 */
  xia: Gear | null;
  /** 中平轮轴头 */
  zhong: Gear | null;
}
export const DRUM_FIT_START: DrumFit = { xia: null, zhong: null };
export const DRUM_RIGHT: Readonly<DrumFit> = { xia: 3, zhong: 10 };
/** 把一只小轮套到一个轴头上：轴头上原来那只取下来（还给手里）；同一只轮从别的轴头挪过来 */
export function fitGear(f: DrumFit, axle: keyof DrumFit, g: Gear): { fit: DrumFit; off: Gear | null } {
  const t: DrumFit = { ...f };
  const other: keyof DrumFit = axle === 'xia' ? 'zhong' : 'xia';
  if (t[other] === g) t[other] = null;
  const off = t[axle];
  t[axle] = g;
  return { fit: t, off: off === g ? null : off };
}
/** 推鼓车一步：鼓响不响、为什么 */
export function drumTest(f: DrumFit): { beat: boolean; why: 'ok' | 'slip' | 'empty' } {
  if (f.xia === DRUM_RIGHT.xia && f.zhong === DRUM_RIGHT.zhong) return { beat: true, why: 'ok' };
  if (f.xia === null || f.zhong === null) return { beat: false, why: f.xia !== null && f.xia !== DRUM_RIGHT.xia ? 'slip' : 'empty' };
  return { beat: false, why: 'slip' };
}

// =====================================================================
//  开路的错法（第二批）：下撑没开时说清错在哪、怎么补
// =====================================================================

const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export const cnNum = (n: number) => CN[n] ?? String(n);

/**
 * 下撑没压开台门：石板在车的哪边几格、车头对不对、木人对不对；字幕至多两句（主 session 评审：不堆字）。
 * legs：这一程每一段直走的鼓数（折一次分一段）；arcs：这一程弧过几次
 */
export function plateMiss(s: Pose, legs: readonly number[], arcs: number): { onPlate: boolean; lines: string[] } {
  const dx = PLATE[0] - s[0];
  const dy = PLATE[1] - s[1];
  const on = dx === 0 && dy === 0;
  const fig = figureDir(s[2], s[3]);
  const lines: string[] = [];
  const legTxt = legs.filter((n) => n > 0).map((n) => cnNum(n) + '鼓').join('、');
  if (on && s[2] === PLATE[2]) {
    if (fig !== WU) {
      lines.push(`木仙人指着「${XIANG24[fig]}」，对不上门楣的「午」——路上弧过${arcs > 1 ? cnNum(arcs) + '次' : '一次'}。`);
      lines.push('点「悔一步」退回弧之前，或「回起点」重走，木人跟着回正。');
    }
    return { onPlate: true, lines };
  }
  if (on) {
    lines.push('车停在机括石板上，可车头不朝北——折了以后车头该朝北（仙人背辕）。');
    lines.push(legTxt ? `这一程敲了${legTxt}；试车记是四鼓、四鼓。` : '');
    return { onPlate: false, lines: lines.filter(Boolean) };
  }
  // 石板相对车：前后左右各几格
  const f = DIR[s[2]];
  const r = DIR[(s[2] + 1) % 4];
  const ahead = dx * f[0] + dy * f[1];
  const right = dx * r[0] + dy * r[1];
  const part: string[] = [];
  const n = (k: number) => (Math.abs(k) === 2 ? '两' : cnNum(Math.abs(k)));
  if (ahead) part.push(`${ahead > 0 ? '前' : '后'}边${n(ahead)}格`);
  if (right) part.push(`${right > 0 ? '右' : '左'}边${n(right)}格`);
  lines.push(`车撑落在石板地上，没压着机括——机括石板在车的${part.join('、')}。`);
  if (s[2] !== PLATE[2]) lines.push('折了以后车头该朝北（仙人背辕）。');
  else if (fig !== WU) lines.push(`路上弧过${arcs > 1 ? cnNum(arcs) + '次' : '一次'}，木仙人也偏了（指「${XIANG24[fig]}」）——点「悔一步」退回去。`);
  else if (legTxt) lines.push(`这一程敲了${legTxt}；试车记是四鼓、四鼓。`);
  return { onPlate: false, lines };
}

// =====================================================================
//  存档、读档、提示
// =====================================================================

export const L4_FLAG = {
  start: 'l4_start',
  /** 拿了棚门柱搁板上的卷（试车记 + 铜辖） */
  scroll: 'l4_scroll',
  /** 离合修好（绳对调、试折看见外侧落、木人不动） */
  hang: 'l4_hang',
  /** 记里鼓车修好（两只小轮按齿距装上、推一步鼓响） */
  gu: 'l4_gu',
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
  /** 离合两根绳：'X' 交叉、'ok' 对调好 */
  cords: 'l4_cords',
  /** 记里鼓车两只轴头上套的小轮 */
  drumFit: 'l4_drum_fit',
  /** 三齿轮还在指南车备件槽里 / 十齿轮还在工具架上（拿走了记 1） */
  took: 'l4_took',
  /** 车场里车的位置（出棚以后） */
  yard: 'l4_yard_at',
  /** 台上车的位置 */
  dock: 'l4_dock_at',
  /** 拔辖时木人指的二十四向 */
  dial: 'l4_dial',
} as const;

export const L4_ITEM = { scroll: 'shiche', xia: 'xia', g3: 'xuanfeng', g10: 'shichi' } as const;
/** 物品 id → 齿数 */
export const GEAR_OF: Record<string, Gear> = { xuanfeng: 3, shichi: 10 };

type Has = (f: string) => boolean;

export interface L4Scene {
  /** 卷还在搁板上 */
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
      '车棚里那辆独辕车，车厢后面是两扇对开的门。拉门上的铜环，看看车厢里的齿轮。',
      '车一转弯就顶住、弹回来：辕下两根绳交叉着——左边滑轮的绳拴在右边那只小平轮上。后门左扇里面刻着该怎样：「左折，右小平轮落」。',
      '点一只小平轮上的挂钩，两根绳对调过来；再点一只足轮往那边试折：外侧那只落下、木仙人不动，「咔」一声就修好了。',
    ];
  if (!has(L4_FLAG.chu))
    return [
      '车修好了，把它开出棚去。车四周地上亮着这一步能走的几条路，点一条车就照着走；点一只轮子垫上轫，路就换成绕那只轮原地折的两条。',
      '棚门窄：直着出不去，原地折车身会挪到门框上。看看哪一条弯的路是亮的。',
      '先看两只轮下有没有垫着轫（垫着就只有原地折的两条路，点轮子取下）。点往棚门那边弯出去的那条弧：车弧出棚门，停在门外刻着方位的石板上。留意木仙人——它跟着多转了一个直角。',
    ];
  if (!has(L4_FLAG.scroll))
    return ['棚门东柱的小搁板上搁着一卷书，点它展开。', '卷面是师父的试车记，轴头里还卡着一枚铜辖。'];
  if (!has(L4_FLAG.pin)) {
    if (!has(L4_FLAG.jiao) && has(L4_FLAG.mirror))
      return ['石板上浅刻的二十四向显出来了，「午」在正南。', '木仙人现在手拨得动：拨到「午」，辖孔对上了，会「咔」一声。'];
    if (!has(L4_FLAG.jiao))
      return [
        '试车记第一句：「校于午」。车停在棚外那片石板上，地上刻着东西，正面看不清。',
        '举起透光镜，凑近石板：镜子把低低的晨光斜掠过地面，浅刻的二十四向显出来。',
        '木仙人现在手拨得动：拨到「午」（正南），辖孔对上了，会「咔」一声。',
      ];
    return ['木人拨到「午」辖孔才对得上（「咔」一声，轴套侧面透亮）。对上了，就选着铜辖（物品栏）点木仙人，插进贯心轴。'];
  }
  if (!has(L4_FLAG.gu))
    return [
      '试车记：「挂鼓车」。棚里那辆两层的小车是记里鼓车——它下层箱的后板能放下来，看看里面。',
      '鼓车里两只轴头空着。一只三齿的粗齿轮卡在指南车车厢后门右扇里面的备件槽里，一只十齿的细齿轮挂在棚北墙的工具架上。',
      '齿距一样才咬得上：粗齿的三齿轮套在下平轮的轴头上（对着中平轮的粗齿），细齿的十齿轮套在中平轮的轴头上（对着上平轮的细齿）。点鼓车的足轮推一步，鼓响了就好了。',
    ];
  if (!has(L4_FLAG.gua)) return ['记里鼓车修好了。点它，挂到指南车后头。'];
  // 提示三档：前两档给方向（试车记怎么读、规律是什么），第三档才给具体走法（G5 评审：开路、入台都要看到最后一档，太陡）
  if (!has(L4_FLAG.lu))
    return [
      // 2026-12-21：起手车头本来就朝东，「仙人在辕右」不必换算——不再教它，只留路线本身（第一波：删掉不承重的读法）
      '试车记就是一条路线，一句一段：「仙人在辕右，鼓四」「右轮落，折，仙人背辕，鼓四」「止于台门，下撑」。鼓车一步敲一声，照卷面一段段走。',
      '「右轮落，折」就是车厢后门里刻的「左折，右小平轮落」：垫左轮，原地往左折，不是弧；折完车头朝北（仙人背对车辕）。路上弧过的话木仙人会偏，到台门前它要正对门楣的「午」。',
      '向东走四步（点四次往前的直路），点左轮垫轫、点往前折的那条（左折，不是弧），再向北走四步，停在台门前的石板上，点车撑。路上弧过的话木人会偏：点「悔一步」退回去，或「回起点」重走，木人跟着回正。',
    ];
  return [
    '目标：车倒进台口那道窄口，木仙人的手落进梁头的铜承口；落进去的时候它还得正指南（东边石板上刻着「南」）。台前一片沙，沙上垫不住轫，只能走直路和弧。',
    '弧一次，木仙人就偏一格；车头往另一边转的弧能把它拨回来——一左一右，偏的就相消了。车头要掉半圈，这半圈只能靠原地折，而折只能在石板上。',
    '先向北走四步，到东边那条石板上：垫右轮、点往后折的那条，再垫左轮、点往前折的那条，车头掉向南。往后退一步，点往西北倒过去的那条弧；再退两步，点往前弯回来的那条弧，然后一路退进台。',
  ];
}

/** 读档只接受落在车场里且车厢、辕均未穿墙的整格姿态。 */
export function savedPose(value: unknown, field: Field): Pose | null {
  if (!Array.isArray(value) || value.length !== 4 || !value.every(Number.isSafeInteger)) return null;
  const [x, y, h, e] = value;
  if (x < field.x0 || x >= field.x0 + field.W || y < field.y0 || y >= field.y0 + field.H || h < 0 || h > 3 || e < 0 || e > 3) return null;
  const pose: Pose = [x, y, h, e];
  return collide(field, poseAt(pose, '进', 0)) ? null : pose;
}

/** 提示最后一档从玩家当前的位置算。只列下一步，不以答案给路线着色。 */
export function routeFrom(pose: Pose, dock: boolean): Move[] | null {
  const field = dock ? L4_DOCK : L4_YARD_HITCHED;
  const solved = dock ? dockSolved : plateOpens;
  if (solved(pose)) return [];
  const fixed = dock ? DOCK_SOLUTION : ROUTE;
  let s: Pose = dock ? DOCK_START : [...XIAONAN, 0];
  for (let i = 0; i < fixed.length; i++) {
    if (s.join() === pose.join()) return fixed.slice(i);
    s = endPose(s, fixed[i]);
  }
  const seen = new Set([pose.join()]);
  const todo: [Pose, Move[]][] = [[pose, []]];
  for (let i = 0; i < todo.length; i++) {
    const [at, path] = todo[i];
    for (const move of MOVES) {
      const dest = endPose(at, move);
      if (seen.has(dest.join()) || !tryMove(field, at, move).ok) continue;
      seen.add(dest.join());
      const step = [...path, move];
      if (solved(dest)) return step;
      todo.push([dest, step]);
    }
  }
  return null;
}

export const roadDirection = (pose: Pose) => `车辕朝${'北东南西'[pose[2]]}　木人指${'北东南西'[figureDir(pose[2], pose[3]) / 6]}`;
export function instruction(pose: Pose, dock: boolean) {
  const path = routeFrom(pose, dock);
  if (!path) return '这里转不开了。可悔一步，或点两次「回起点」重走这一程。';
  const move = path[0];
  if (!move) return dock ? '车已到位。' : '已到台门，点车尾的车撑。';
  const side = chockSide(move);
  const count = path.findIndex(m => m !== move);
  const n = count < 0 ? path.length : count;
  const how = side ? `垫${side === 'L' ? '左' : '右'}轮，向${forward(move) ? '前' : '后'}折一次` :
    isArc(move) ? `撤下轫，沿${move[0]}弧${forward(move) ? '前进' : '后退'}` :
    `撤下轫，直${move}${cnNum(n)}步`;
  return `${roadDirection(pose)}。从这里${how}。可在「试走」里看车影，走完再看下一步。`;
}
