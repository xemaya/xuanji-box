/**
 * 第五关《昭明》的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * 设计、诚实条件见 docs/levels/L5/DESIGN.md；自检 docs/levels/L5/logic.check.mjs；
 * 求解器模型 tools/solver/mechs.mjs 的 men5、bi5 从这里 import——求解器算的就是玩家玩的那一份。
 *
 * 南窗下的镜案，俯视格点：x 往东 0..7，y 往北 0..4（y = 0 贴着南窗）。
 * - 镜座 0 是窗下铜座（设计稿里叫承日座；游戏里不这么叫，诚实条件 5）：正午的日光只照在它上面。
 *   座上的镜子把光平送出去，朝向 0 北、1 东、3 西（2 = 回窗外，这一档没有：G1 设计评审 ⑥3）。
 * - 别的镜座是木镜台：镜子斜立着，朝向 0..3 依次是镜面朝 东北、东南、西南、西北；光打在镜面上拐九十度，打在镜背上就停住。
 * - 照壁在 (0, 4)，玉面朝东：光要往西走进去才落在玉上。
 * - 透光的镜子被光照到，就把背纹透进这束光（一朵「花」）；之后每再被一面镜子照一次，这朵花左右反一次（《墨经》「臨鑑而立，景到」）；
 *   花离开它的镜子以后走得越远越大（「景之小大，說在杝正遠近」）。
 * - 一个靶：要哪几朵花、各要走几格（D）。花正（反了双数次）、走的格数正好是 D，那一圈才满（诚实条件 4）。
 *
 * 状态 St：手里有的每面镜子一项 [镜座 或 -1（不在座上：在手里、或者还在抽屉里）, 朝向]。
 * 朝向跟着镜子走；两面座上的镜子对调时，各自照原来那面的朝向立着（朝向留在镜台上）。
 */

// =====================================================================
//  镜案
// =====================================================================

export const W = 8;
export const H = 5;
/** 镜座的格点；0 是窗下铜座 */
export const SEATS: readonly (readonly [number, number])[] = [
  [3, 0],
  [5, 0],
  [7, 0],
  [5, 4],
  [7, 4],
  [3, 4],
  [1, 0],
  [1, 4],
];
/** 设计稿里的名字（求解器、文档用） */
export const SEAT_NAMES = ['承日座', '中窗下', '东窗下', '案后', '东北角', '照壁前', '西窗下', '照壁侧'] as const;
/** 提示里说的名字（诚实条件 5：不叫「承日座」） */
export const SEAT_SAY = ['窗下的铜座', '中窗下的镜台', '东窗下的镜台', '案后的镜台', '东北角的镜台', '照壁前的镜台', '西窗下的镜台', '照壁侧的镜台'] as const;
/** 「…上的镜子」用的短说法：窗下铜座上的、东窗下镜台上的（不然一句里两个「的」） */
const on = (seat: number) => `${SEAT_SAY[seat].replace('的', '')}上的`;
export const SUN_SEAT = 0;
/** 窗下铜座的三档：北、东、西 */
export const SUN_FACES = [0, 1, 3] as const;
/** 照壁：格点、光要从哪个方向来（6 = 往西走） */
export const SCREEN = { x: 0, y: 4, from: 6 } as const;
export const DESK = { W, H, seats: SEATS, names: SEAT_NAMES, screen: SCREEN };

/** 八个方向（0 北，顺时针每 45°）：dx 往东、dy 往北 */
export const DX = [0, 1, 1, 1, 0, -1, -1, -1] as const;
export const DY = [1, 1, 0, -1, -1, -1, 0, 1] as const;

// =====================================================================
//  镜案在世界里（第八关夜里拿承日座、镜台当子正月光的假落点：import 这一份，不抄数）
// =====================================================================

type V3 = readonly [number, number, number];
const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const L5_CELL = 1.5;
const L5_BH = 2.4;
/** 画面上的镜台离格点往南北偏一点（防棋盘感，DESIGN 落位表）；station5.ts 的 NUDGE */
const L5_NUDGE = [0, 0.12, 0.18, -0.1, -0.16, 0, 0.14, 0] as const;
const l5X = (x: number) => (3.5 - x) * L5_CELL;
const l5Z = (y: number) => 27 - y * L5_CELL;
/** 正午的日（station5.ts 的 SUN_POS）：承日座的斜角是照它定的 */
const L5_SUN: V3 = [l5X(3) + 3, L5_BH + 13, l5Z(0) + 22];
/** 承日座把光平送出去的方向，按朝向 0 北、1 东、2（没有这一档）、3 西 */
const L5_SUN_OUT: readonly V3[] = [
  [0, 0, -1],
  [-1, 0, 0],
  [0, 0, 1],
  [1, 0, 0],
];
/** 镜面法线（世界，单位向量）：承日座 = 出光方向 − 入光方向；木镜台竖着朝四个斜角（station5.ts 的 pose()） */
function l5Normal(seat: number, f: number): V3 {
  const [x, y] = SEATS[seat];
  if (seat === SUN_SEAT) {
    const p: V3 = [l5X(x), L5_BH, l5Z(y) + L5_NUDGE[seat]];
    const din = unit([p[0] - L5_SUN[0], p[1] - L5_SUN[1], p[2] - L5_SUN[2]]);
    const o = L5_SUN_OUT[f];
    return unit([o[0] - din[0], o[1] - din[1], o[2] - din[2]]);
  }
  const k = [1, 3, 5, 7][f];
  return unit([-DX[k], 0, -DY[k]]);
}

/**
 * 第五关镜案的世界坐标（station5.ts 用同一套数；开发版建镜案时逐座核对，不合就报错）。
 * - 世界：X 往西为正（格点 x 往东 → X 变小），Z 往南为正（格点 y 往北 → Z 变小），Y 朝上；案面 Y = 0，镜心、光都在 Y = bh。
 * - seats[i]：base 是镜座落在案面上的点，mirror 是镜心；faces 是这一座能立的朝向；normal(f) 是朝向 f 时镜面法线、yaw 是转台转角（three 的 rotation.y）。
 * - end：本关结局以后镜案的样子（ctx.l5.show8() 照它摆）：承日座空着、朝东；素镜在中窗下（朝西北），昭明镜在案后（朝西南）；
 *   西窗下那只空镜台朝东南（第八关子夜拿它当假托：朝东北就镜背朝月），别的空镜台按朝向 0 立着。屏门开着，玉璧转了半格，抽屉半开。
 */
export const L5_DESK = {
  cell: L5_CELL,
  bh: L5_BH,
  /** 案面四边（世界）：w 西、e 东、n 北、s 南 */
  edge: { w: 6.35, e: -6.35, n: 18.4, s: 28.15 },
  sun: L5_SUN,
  /** 照壁：玉璧中心（玉面朝东，世界 −X） */
  jade: [l5X(SCREEN.x) - 0.2 - 0.09, L5_BH, l5Z(SCREEN.y)] as V3,
  seats: SEATS.map(([x, y], i) => {
    const X = l5X(x);
    const Z = l5Z(y) + L5_NUDGE[i];
    const faces: readonly number[] = i === SUN_SEAT ? SUN_FACES : [0, 1, 2, 3];
    return {
      i,
      name: SEAT_NAMES[i],
      say: SEAT_SAY[i],
      kind: i === SUN_SEAT ? ('sun' as const) : ('stand' as const),
      grid: [x, y] as const,
      base: [X, 0, Z] as V3,
      mirror: [X, L5_BH, Z] as V3,
      faces,
      normal: (f: number) => l5Normal(i, f),
      yaw: (f: number) => {
        const n = l5Normal(i, f);
        return Math.atan2(n[0], n[2]);
      },
    };
  }),
  sunOut: L5_SUN_OUT,
  end: {
    /** 每座的朝向（空座照这个立着） */
    faces: [1, 3, 0, 2, 0, 0, 1, 0] as readonly number[],
    /** 座上的镜子：素 = 师父那面不透光的铜镜，月 = 昭明镜；透光镜收走了（承日座空着） */
    mirrors: [
      { seat: 1, mirror: '素' as const },
      { seat: 3, mirror: '月' as const },
    ],
  },
} as const;

// =====================================================================
//  靶
// =====================================================================

/** 一面镜子透进光里的花：日 = 日光镜（玩家的透光镜），月 = 昭明镜；null = 师父那面不透光的铜镜（设计稿叫素镜） */
export type Pic = '日' | '月';
export type Mirror = Pic | null;
export type Seat = readonly [number, number];
export type St = readonly Seat[];

export interface Target {
  name: string;
  /** 这一段有哪几面镜子，各带什么花 */
  mirrors: readonly Mirror[];
  /** 要哪几朵花，各要走几格 */
  D: Partial<Record<Pic, number>>;
  start: St;
}

/**
 * 屏门（教学一拍）：透光镜 + 铜镜；屏门心的小圆玉刻一只小鸟，要日光镜的花正、走 3 格。
 * 开局：透光镜在窗下铜座上朝北（揭示那一下放上去的），铜镜立在东窗下。
 */
export const MEN: Target = { name: 'l5.men', mirrors: ['日', null], D: { 日: 3 }, start: [[0, 0], [2, 0]] };
/**
 * 璧（合璧）：透光镜 + 昭明镜 + 铜镜；外圈的鸟要日光镜的花走 11 格，内圈的花要昭明镜的花走 5 格，两朵都正。
 * 开局就是屏门开的那一刻：铜镜在窗下铜座上朝北、透光镜在照壁前，昭明镜在屏座的抽屉里。
 */
export const BI: Target = { name: 'l5.bi', mirrors: ['日', '月', null], D: { 日: 11, 月: 5 }, start: [[5, 2], [-1, 0], [0, 0]] };
/** 镜子的下标（两段通用：0 透光镜；屏门段 1 是铜镜；合璧段 1 是昭明镜、2 是铜镜） */
export const LENS = 0;

// =====================================================================
//  光
// =====================================================================

export type End =
  /** 落在照壁上（屏门或玉璧） */
  | 'screen'
  /** 落在围屏上（北、东、西），或从南边出了窗 */
  | 'wall'
  /** 打在镜背上停住 */
  | 'back'
  /** 照回窗下铜座 */
  | 'sun'
  /** 窗下铜座上没有镜子：日光只落在铜座上 */
  | 'none';

export interface Trace {
  /** 落没落上照壁（方向也对） */
  hit: boolean;
  /** 光从铜座出来一共走了几格 */
  cells: number;
  /** 光里的花：每朵反了几次、离开它的镜子走了几格 */
  pics: Partial<Record<Pic, { flips: number; len: number }>>;
  /** 光依次经过的镜座 */
  path: number[];
  /** 光走过的格点：铜座、每个拐弯的镜座、最后停住的那一格（出了案就是案外那一格） */
  pts: [number, number][];
  /** 停在哪 */
  end: End;
  /** 最后一段往哪走（DX/DY 的下标） */
  dir: number;
}

/** 一束光走一遍 */
export function trace(mirrors: readonly Mirror[], st: St, desk = DESK): Trace {
  const at = new Map<number, [number, number]>();
  st.forEach(([seat, f], m) => {
    if (seat >= 0) at.set(seat, [m, f]);
  });
  const pics: Trace['pics'] = {};
  const path: number[] = [];
  const pts: [number, number][] = [];
  const out = (hit: boolean, cells: number, end: End, dir: number): Trace => ({ hit, cells, pics, path, pts, end, dir });
  const s0 = desk.seats[0];
  pts.push([s0[0], s0[1]]);
  if (!at.has(0)) return out(false, 0, 'none', 0);
  const add = (m: number) => {
    for (const p of Object.values(pics)) p!.flips++;
    const k = mirrors[m];
    if (k) pics[k] = { flips: 0, len: 0 };
  };
  const [m0, f0] = at.get(0)!;
  let dir = [0, 2, 4, 6][f0];
  add(m0);
  path.push(0);
  let [x, y] = s0;
  let cells = 0;
  if (dir === 4) return out(false, 0, 'wall', dir);
  for (let k = 0; k < 80; k++) {
    x += DX[dir];
    y += DY[dir];
    cells++;
    for (const p of Object.values(pics)) p!.len++;
    if (x < 0 || y < 0 || x >= desk.W || y >= desk.H) {
      pts.push([x, y]);
      return out(false, cells, 'wall', dir);
    }
    if (x === desk.screen.x && y === desk.screen.y) {
      pts.push([x, y]);
      const hit = dir === desk.screen.from;
      return out(hit, cells, hit ? 'screen' : 'wall', dir);
    }
    const si = desk.seats.findIndex(([sx, sy]) => sx === x && sy === y);
    if (si === 0) {
      pts.push([x, y]);
      return out(false, cells, 'sun', dir);
    }
    if (si > 0 && at.has(si)) {
      const [m, f] = at.get(si)!;
      const n = [1, 3, 5, 7][f];
      pts.push([x, y]);
      // 打在镜背上
      if (DX[dir] * DX[n] + DY[dir] * DY[n] >= 0) return out(false, cells, 'back', dir);
      dir = (2 * n - dir + 4 + 16) % 8;
      path.push(si);
      add(m);
    }
  }
  return out(false, cells, 'wall', dir);
}

/** 靶上哪几朵花对满了（正、大小对） */
export function filled(target: Target, r: Trace): Pic[] {
  return (Object.keys(target.D) as Pic[]).filter((k) => {
    const p = r.pics[k];
    return r.hit && !!p && p.flips % 2 === 0 && p.len === target.D[k];
  });
}
export const done = (target: Target, st: St) => filled(target, trace(target.mirrors, st)).length === Object.keys(target.D).length;

/**
 * 照壁上那一圈此刻什么样（诚实条件 4：三种错各有各的样子，不渐亮；这里只报事实，画面照着画，字幕照着说）。
 * - full：这一圈满了；
 * - pic：落在璧上、是这一圈的那朵花（没有就是 null）；
 * - others：落在璧上的别的花（认错镜：另一面镜子的花压在这一圈上）。
 */
export function ringState(target: Target, r: Trace) {
  const full = filled(target, r);
  return (Object.keys(target.D) as Pic[]).map((k) => ({
    key: k,
    D: target.D[k]!,
    full: full.includes(k),
    pic: r.hit && r.pics[k] ? { ...r.pics[k]!, flipped: r.pics[k]!.flips % 2 === 1 } : null,
  }));
}

// =====================================================================
//  走法
// =====================================================================

export type Move = string;

/** 转一格：d = 1 顺时针（俯看），-1 逆时针。窗下铜座只有北、东、西三档 */
export function turn(seat: number, f: number, d: number): number {
  if (seat !== SUN_SEAT) return (f + d + 4) % 4;
  const i = (SUN_FACES as readonly number[]).indexOf(f);
  return SUN_FACES[(Math.max(0, i) + d + 3) % 3];
}
/** 放上空座：保持取下前的朝向；落在铜座上没有的那一档（回窗外），就落到朝北 */
export const placeFace = (seat: number, f: number) => (seat === SUN_SEAT && f === 2 ? 0 : f);

/**
 * 走法（G1 设计评审 ⑥ 改过）：
 * - 座上的镜子往左、往右各转一格（右 = 俯看顺时针）；
 * - 取下；手里的镜子放上任何一个空座；
 * - 两面都在座上的镜子对调：各自照原来那面的朝向立着。
 * cw = 只要顺时针（第三档提示用：说「点一下转一格」就够，不用分左右）
 */
export function moves(target: Target, st: St, cw = false): [Move, St][] {
  const o: [Move, St][] = [];
  const used = new Set(st.filter(([s]) => s >= 0).map(([s]) => s));
  const n = SEATS.length;
  st.forEach(([seat, f], m) => {
    if (seat >= 0) {
      o.push([`右转${m}`, st.map((e, j) => (j === m ? ([seat, turn(seat, f, 1)] as const) : e))]);
      if (!cw) o.push([`左转${m}`, st.map((e, j) => (j === m ? ([seat, turn(seat, f, -1)] as const) : e))]);
      o.push([`取${m}`, st.map((e, j) => (j === m ? ([-1, f] as const) : e))]);
      st.forEach(([s2, f2], k) => {
        if (k > m && s2 >= 0) o.push([`换${m}${k}`, st.map((e, j) => (j === m ? ([s2, f2] as const) : j === k ? ([seat, f] as const) : e))]);
      });
    } else {
      for (let s = 0; s < n; s++) if (!used.has(s)) o.push([`放${m}@${s}`, st.map((e, j) => (j === m ? ([s, placeFace(s, f)] as const) : e))]);
    }
  });
  return o;
}

// 一面镜子的状态有 9 个位置（含手里）× 4 个方向。手里的方向也保留。
const RADIX = (SEATS.length + 1) * 4;
const key = (st: St) => st.reduce((n, [seat, f]) => n * RADIX + (seat + 1) * 4 + f, 0);

/**
 * 第三档提示用的走法：求解器那一套（只用顺时针转），再加「挪」——把案上一面镜子直接拖到空镜台上（游戏里拖过去就是一下）。
 * 求解器的走法表不加：它的态数、最少步数、乱拨率是 G1 定口径时的数，不跟着变。
 * 没有「挪」时，挪一面镜子要「取」「放」两手，最短解里会混进「先把铜座上的透光镜收回手里」这种绕路
 * （G5 冷玩第三轮：解开以前看到这一档，以为答案里透光镜不该在铜座上，又绕了二十来下）
 */
function hintMoves(target: Target, st: St): [Move, St][] {
  const o = moves(target, st, true);
  const used = new Set(st.filter(([s]) => s >= 0).map(([s]) => s));
  st.forEach(([seat, f], m) => {
    if (seat < 0) return;
    for (let s = 0; s < SEATS.length; s++) if (!used.has(s)) o.push([`挪${m}@${s}`, st.map((e, j) => (j === m ? ([s, placeFace(s, f)] as const) : e))]);
  });
  return o;
}

/** 从唯一解反向找所有前态，每段只算一次。不能直接把正向边当作双向：
 * 第三档只用顺时针转，且面朝南的镜子移到铜座会自动改朝北。
 * 两段距离表合计约 47 KiB，不为每次打开提示重新搜索三万个摆法。 */
const distances = new WeakMap<Target, Uint8Array>();
function distanceTable(t: Target, goal: St) {
  const memo = distances.get(t);
  if (memo) return memo;
  const d = new Uint8Array(RADIX ** goal.length).fill(255);
  const queue: St[] = [goal];
  d[key(goal)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const st = queue[head];
    const cost = d[key(st)] + 1;
    const prev = (i: number, pos: Seat, j = -1) => {
      const back = st.slice();
      if (j !== -1) back[j] = st[i];
      back[i] = pos;
      const code = key(back);
      if (d[code] !== 255) return;
      d[code] = cost;
      queue.push(back);
    };
    st.forEach(([seat, f], i) => {
      if (seat >= 0) {
        prev(i, [seat, turn(seat, f, -1)]);
        for (let j = 0; j < i; j++) if (st[j][0] >= 0) prev(i, st[j], j);
        prev(i, [-1, f]);
        if (seat === SUN_SEAT && f === 0) prev(i, [-1, 2]);
      }
      for (let from = 0; from < SEATS.length; from++) {
        if (st.some(p => p[0] === from)) continue;
        // 从原座取下，或从原座直接移过来。
        if (from !== SUN_SEAT || f !== 2) prev(i, [from, f]);
        if (seat === SUN_SEAT && f === 0) prev(i, [from, 2]);
      }
    });
  }
  distances.set(t, d);
  return d;
}

/** 第三档提示：按当前摆法现算最短解的第一手，和还差几手；已经对了返回 [null, 0] */
export function nextMoveN(target: Target, st: St): [Move | null, number] {
  if (done(target, st)) return [null, 0];
  const ans = target.mirrors.length === 2 ? MEN_ANSWER : BI_ANSWER;
  const distances = distanceTable(target, ans);
  const depth = distances[key(st)];
  if (depth === 255) return [null, 0];
  // 同样短的几条路里，先挑不碰「已经在答案那只座上」的镜子的（第一层的次序决定挑哪条）
  const touches = (mv: Move) => {
    const m = Number(mv.match(/\d/)![0]);
    const ks = mv.startsWith('换') ? [m, Number(mv[2])] : [m];
    return ks.some((k) => st[k][0] >= 0 && st[k][0] === ans[k][0]) && !mv.startsWith('右转') ? 1 : 0;
  };
  const first = hintMoves(target, st).sort((a, b) => touches(a[0]) - touches(b[0]));
  const next = first.find(([, n]) => distances[key(n)] === depth - 1);
  return next ? [next[0], depth] : [null, 0];
}
export function nextMove(target: Target, st: St): Move | null {
  return nextMoveN(target, st)[0];
}

/** 照第三档一路做下去（只用顺时针转）：返回走法表 */
export function solution(target: Target, st: St = target.start): Move[] {
  const out: Move[] = [];
  let s = st;
  for (let m = nextMove(target, s); m && out.length < 60; m = nextMove(target, s)) {
    out.push(m);
    s = apply(target, s, m)!;
  }
  return out;
}

/** 做一手（不合法返回 null） */
export function apply(target: Target, st: St, mv: Move): St | null {
  const hit = hintMoves(target, st).find(([m]) => m === mv) ?? moves(target, st).find(([m]) => m === mv);
  return hit ? hit[1] : null;
}

/** 镜子在游戏里叫什么 */
export function mirrorName(target: Target, m: number): string {
  const k = target.mirrors[m];
  return k === '日' ? '透光镜' : k === '月' ? '昭明镜' : '铜镜';
}
/** 提示里带上认得出的样子：昭明镜系着红绳 */
const hintName = (target: Target, m: number) => (target.mirrors[m] === '月' ? '系红绳的昭明镜' : mirrorName(target, m));

/** 第三档那一手怎么说（场景里同时让那面镜子或那个座闪一下） */
export function moveText(target: Target, st: St, mv: Move): string {
  const m = Number(mv.match(/\d/)![0]);
  const name = hintName(target, m);
  const seat = st[m][0];
  if (mv.startsWith('右转')) return seat === SUN_SEAT ? `点一下${on(seat)}${name}，让它往下一个方向送光。` : `点一下${on(seat)}${name}，转一格。`;
  if (mv.startsWith('左转')) return `把${on(seat)}${name}往回拧一格。`;
  if (mv.startsWith('取')) return `把${on(seat)}${name}拿下来（按住它拖到案外），收回手里。`;
  if (mv.startsWith('挪')) return `把${on(seat)}${name}拖到${SEAT_SAY[Number(mv.split('@')[1])]}上。`;
  if (mv.startsWith('换')) {
    const k = Number(mv[2]);
    return `把${on(seat)}${name}拖到${SEAT_SAY[st[k][0]]}上，和那面${hintName(target, k)}对调。`;
  }
  const s = Number(mv.split('@')[1]);
  return `在物品栏选中${mirrorName(target, m)}，点${SEAT_SAY[s]}放上去。`;
}

/** 读档：存的摆法坏了（手改过、别的版本）就回这一段的开局 */
export function parseSt(target: Target, v: unknown): St {
  const n = target.mirrors.length;
  if (!Array.isArray(v) || v.length !== n) return target.start;
  const seats = new Set<number>();
  for (const e of v) {
    if (!Array.isArray(e) || e.length !== 2 || !e.every((x) => Number.isInteger(x))) return target.start;
    const [s, f] = e as number[];
    if (s < -1 || s >= SEATS.length || f < 0 || f > 3) return target.start;
    if (s === SUN_SEAT && f === 2) return target.start;
    if (s >= 0) {
      if (seats.has(s)) return target.start;
      seats.add(s);
    }
  }
  return (v as number[][]).map(([s, f]) => [s, f] as const);
}

// =====================================================================
//  存档、读档、提示
// =====================================================================

export const L5_FLAG = {
  start: 'l5_start',
  /** 透光镜放上窗下铜座，花透在围屏上（spec 的 tou） */
  tou: 'l5_tou',
  /** 屏门开了（spec 的 men） */
  men: 'l5_men',
  /** 从屏座抽屉里拿起昭明镜 */
  zhao: 'l5_zhao',
  /** 两圈都满：合璧（spec 的 bi） */
  bi: 'l5_bi',
  /** 读过璧孔里退出来的那一条 */
  note: 'l5_note',
  /** 收回透光镜，结局演完（spec 的 shou） */
  finale: 'l5_finale',
} as const;

export const L5_SAVE = {
  /** 屏门那一段的摆法 */
  men: 'l5_men_st',
  /** 合璧那一段的摆法 */
  bi: 'l5_bi_st',
} as const;

/** 物品栏里的师父的两面镜子（拿在手里时才在物品栏；交关时都留在镜台上，不带走） */
export const L5_ITEM = { tong: 'l5_tongjing', zhao: 'l5_zhaoming' } as const;
/** 交接：只带透光镜走（第六关 L6_KEEP = ['lens']） */
export const L5_KEEP = ['lens'];

/** 结局字卡和师父那一条 */
export const MASTER_NOTE = '「自非亭午夜分，不见曦月。」\n不到正午，见不着日头；\n不到半夜，见不着月亮。\n正午，拿日光照这块玉。\n半夜，拿月光照那只匣子。\n忘了时辰，就听钟。';

type Has = (f: string) => boolean;
type Get = <T>(k: string, def: T) => T;

export type Phase = 'pre' | 'men' | 'bi' | 'after' | 'done';

export interface L5Scene {
  phase: Phase;
  /** 这一段的靶（pre 时是屏门那一段，透光镜还在手里） */
  target: Target;
  st: St;
  /** 屏门开着；玉璧两圈露出来（诚实条件 7：屏门开以前不露） */
  doorOpen: boolean;
  /** 昭明镜还在屏座的抽屉里（抽屉退出来了，等人拿） */
  zhaoInDrawer: boolean;
  /** 合璧以后：玉璧转了半格、璧孔里那一条退出来了 */
  jadeTurned: boolean;
  /** 日影过了午（合璧后的结局演过了这一段）：光柱熄了 */
  pastNoon: boolean;
  /** 透光镜还在镜案上（不在物品栏） */
  lensOnDesk: boolean;
  /** 物品栏里该有的师父的镜子 */
  inHand: string[];
}

export function sceneFromFlags(has: Has, get: Get): L5Scene {
  const tou = has(L5_FLAG.tou);
  const men = has(L5_FLAG.men);
  const bi = has(L5_FLAG.bi);
  const fin = has(L5_FLAG.finale);
  const phase: Phase = fin ? 'done' : bi ? 'after' : men ? 'bi' : tou ? 'men' : 'pre';
  const target = men ? BI : MEN;
  // 合璧以后摆法就定在答案上
  // 揭示以前（透光镜还没在铜座上透出花）也照存档摆：玩家可能先动了东窗下那面、或把透光镜放在别的座上
  const menSaved = get<unknown>(L5_SAVE.men, null);
  const st: St =
    phase === 'pre'
      ? menSaved
        ? parseSt(MEN, menSaved)
        : [[-1, 0], MEN.start[1]]
      : phase === 'men'
        ? parseSt(MEN, menSaved)
        : phase === 'bi'
          ? parseSt(BI, get<unknown>(L5_SAVE.bi, null))
          : BI_ANSWER;
  const zhaoInDrawer = men && !has(L5_FLAG.zhao) && !bi;
  const inHand: string[] = [];
  if ((phase === 'pre' || phase === 'men') && st[1][0] < 0) inHand.push(L5_ITEM.tong);
  if (phase === 'bi') {
    if (st[1][0] < 0 && !zhaoInDrawer) inHand.push(L5_ITEM.zhao);
    if (st[2][0] < 0) inHand.push(L5_ITEM.tong);
  }
  return {
    phase,
    target,
    st,
    doorOpen: men,
    zhaoInDrawer,
    jadeTurned: bi,
    pastNoon: bi && (has(L5_FLAG.note) || fin),
    lensOnDesk: phase !== 'done' && st[LENS][0] >= 0,
    inHand,
  };
}

export const MEN_ANSWER: St = [[5, 2], [0, 0]];
/** 合璧的答案（唯一，logic.check 验）：透光镜在铜座往东送，铜镜在中窗下，昭明镜在案后 */
export const BI_ANSWER: St = [
  [0, 1],
  [3, 2],
  [1, 3],
];

export function hintsL5(has: Has, get: Get): string[] {
  const sc = sceneFromFlags(has, get);
  if (sc.phase === 'done') return [];
  if (sc.phase === 'pre') {
    const lensSeat = sc.st[LENS][0];
    return [
      '南窗的日光正落在窗下那只铜座上，座上还空着。',
      lensSeat < 0
        ? '在物品栏选中透光镜，点窗下的铜座，把它放上去。'
        : lensSeat === SUN_SEAT
          ? '透光镜在铜座上，光却被一面镜背挡住了。点一下铜座上的透光镜，换个方向送光。'
          : `把${on(lensSeat)}透光镜按住，拖到窗下的铜座上。`,
    ];
  }
  if (sc.phase === 'after')
    return sc.pastNoon ? ['正午过了。点窗下铜座上的透光镜，收回来。'] : ['玉璧中间的孔里退出来一小卷纸，点开读读。'];
  const t = sc.target;
  const st = sc.st;
  const r = trace(t.mirrors, st);
  const [m, left] = nextMoveN(t, st);
  // 说还差几手：只给下一手，容易被当成最后一步（G5 冷玩第三轮把「收回透光镜」当成了收尾）
  const third = m ? `离摆好还差 ${left} 手。下一手：${moveText(t, st, m)}` : '';
  if (sc.phase === 'men') {
    const lensPic = r.pics['日'];
    const reversed = r.hit && !!lensPic && lensPic.flips % 2 === 1;
    return [
      '光够得着屏门吗？东窗下还立着一面镜子；镜子按住拖得动，放得到别的镜台上。照壁的门心嵌着一小块圆玉，刻的就是你镜背上那只鸟。',
      (reversed ? '门上的鸟飞反了。' : '光要落到屏门心的小圆玉上，鸟要朝得对、大小正好。') + '窗下那只铜座上，不一定非放你的镜子。',
      third,
    ];
  }
  const first = '玉上刻了两圈：外圈是透光镜背上的鸟，内圈是昭明镜背上的花。比一比，光影和刻的谁大。';
  return [
    sc.zhaoInDrawer ? `照壁脚下的抽屉开了，里面是一面镜子，先拿起来。${first}` : first,
    '光离开那面镜子以后，走得越远，影子越大。影子反了，再照一面镜子会怎样？',
    sc.zhaoInDrawer ? '点抽屉里的昭明镜，拿起来。' : third,
  ];
}

// ---- 合影。日、月两圈都照满时，璧心推出一面小铜盘：盘上七个孔、七点糊开的光。
// 盘边一圈铜环，环上一枚玉钮，转一个量：偏得越多，光影越大、越歪、越糊；转到位，七点落进七孔。
// （2026-12-22 小改：原来是三枚滑钮，各管一个方向的平移，三个一起动才改大小。）
export const FOCUS_MAX = 6;
export const FOCUS_START = 0;
export const FOCUS_TRUE = 4;
export const FOCUS_KEY = 'l5_focus';
export const FOCUS_LOCK = 'l5_focused';
/** 旧档存的是三枚滑钮的三个数：那时没合上的，从头转 */
export const readFocus = (v: unknown): number => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= FOCUS_MAX ? (v as number) : FOCUS_START);
export const adjustFocus = (stop: number): number => Math.max(0, Math.min(FOCUS_MAX, Math.round(stop)));
/** 光影此刻的样子：scale 大小、turn 歪多少（弧度）、blur 糊多少（0 清楚 … 1 最糊） */
export function focusImage(s: number) {
  // 越往外一档差得越少：起始那档收在「七点各挨着自己那个孔」的范围里，对得上号（冷玩 2026-12-22）；正解两边那两档照样看得出没合上
  const d = s - FOCUS_TRUE;
  const a = Math.abs(d);
  const g = Math.sign(d);
  return { scale: 1 - g * (0.085 * a - 0.00625 * a * a), turn: -g * (0.145 * a - 0.01375 * a * a), blur: Math.min(1, a / 3) };
}
export const focused = (s: number): boolean => Math.abs(s - FOCUS_TRUE) < 1e-6;
export function focusHints(s: number) {
  return [
    '铜盘上七个孔、七点光，是同一个形状。盘边的铜环转得动。',
    `拖着环上那枚玉钮转。眼下七点光${s < FOCUS_TRUE ? '比孔散得开，顺时针转，它们就收拢' : s > FOCUS_TRUE ? '比孔挤得紧，逆时针转，它们就散开' : '正落在孔里'}。`,
    '玉钮停在从左边数起的第五道刻痕上，七点光正好落进七个孔。',
  ];
}

// ---- 玉上眼下的样子，用白话说一遍（光每落到屏门、玉璧上一次说一句；近观里点玉璧再说一遍）。
// 只说屏上看得见的：大了小了、左右反没反。不说为什么（诚实条件 1）。
const PIC_SAY: Record<Pic, string> = { 日: '鸟影', 月: '花影' };
export function readImage(target: Target, r: Trace): string {
  if (!r.hit) return '';
  const door = target.mirrors.length === 2;
  const rings = ringState(target, r);
  const out: string[] = [];
  for (const { key: k, full, pic, D } of rings) {
    if (!pic) continue;
    if (full) out.push(door ? '小鸟亮了' : k === '日' ? '外圈的鸟亮了' : '内圈的花亮了');
    else {
      const size = pic.len > D ? '比刻的大' : pic.len < D ? '比刻的小' : '和刻的一样大';
      out.push(`${PIC_SAY[k]}${size}，${pic.flipped ? (pic.len === D ? '左右却是反的' : '左右也是反的') : '方向是对的'}`);
    }
  }
  if (!out.length) return '光落在上面，只有一团白，没有花样。';
  return out.join('；') + '。';
}

/**
 * 头一回没合上时说的：只说没合上、走近看看，不替玩家比（冷玩 2026-12-22：一没合上就念「大了、反了」，把该自己看的说完了）。
 * 同一处第二回起、或者自己去点玉，才说 readImage 那样细的。
 */
export function readMiss(target: Target, r: Trace): string {
  if (!r.hit) return '';
  const rings = ringState(target, r);
  if (!rings.some(({ pic }) => pic)) return readImage(target, r);
  if (target.mirrors.length === 2) return '影子落在屏门上，和门心刻的没合上。走近看看。';
  const lit = rings.find(({ full }) => full);
  if (lit) return lit.key === '日' ? '外圈的鸟亮了，内圈还没有。走近看看。' : '内圈的花亮了，外圈还没有。走近看看。';
  return '影子落在玉璧上，和刻的没合上。走近看看。';
}
