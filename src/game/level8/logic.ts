/**
 * 第八关《尘封》（终章）的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * 设计、诚实条件见 docs/levels/L8/DESIGN.md；自检 docs/levels/L8/logic.check.mjs；
 * 求解器模型 tools/solver/mechs.mjs 的 ye8 从这里 import——求解器算的就是玩家玩的那一份。
 *
 * 坐标照全作：东 −X、西 +X、北 −Z、南 +Z、上 +Y；书案面、各张条案面 y = 0，地面 y = −9（room.ts）。
 * 方位角自北起、朝东为正（sky.ts 的 dir()）。别关器物的世界坐标照各关 station 抄来，旁边注明出处；logic.check 能核的都核。
 *
 * 这一关只有一个机关 ye8：镜子放在哪个托上 × 铜人的心在不在 × 铜人面向（八方），外加「照过匣没有」。
 * 左臂不归玩家扳（2026-12-22 简化）：心在、镜在左手里，它自己平伸托住；别的时候垂着（armOf）。St8 里那一位留着，旧存档照样读。
 * 一夜是一整步：放水以后小样从酉走到寅，一口气走完，夜里什么都扳不动（诚实条件 1）；照匣只在走夜时判（诚实条件 2）。
 * 例外（G5 冷玩 r3 以后，轻关）：镜在铜人手里时子正停住，当场扳铜人（`ziPauses`）。求解器的模型不变：停住时摆对，等于先摆对再走一夜。
 */

// =====================================================================
//  小向量（不用 three）
// =====================================================================

export type V3 = readonly [number, number, number];
const D2R = Math.PI / 180;
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** 光 d 打在法线为 n 的镜面上折出去的方向 */
export const reflect = (d: V3, n: V3): V3 => add(d, n, -2 * dot(d, n));
/** 两方向的夹角（度） */
export const angleDeg = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) / D2R;
/** 方位角 az（自北起、朝东为正）、高度角 alt（度）→ 朝那里的单位向量（同 sky.ts 的 dir()） */
export const azDir = (az: number, alt: number): V3 => [
  -Math.sin(az * D2R) * Math.cos(alt * D2R),
  Math.sin(alt * D2R),
  -Math.cos(az * D2R) * Math.cos(alt * D2R),
];

// =====================================================================
//  月：冬至前后的望月，汴梁
// =====================================================================

/** 汴梁的纬度、望月的赤纬（冬至前后，和日相对，约 +20°）。只为定方位，取整数就够 */
export const LAT = 34.8;
export const DEC = 20;
/** 时角 H（度；0 = 子正，月过子午；一个时辰 30°）→ 月的方位、高度（度） */
export function moonAltAz(H: number): { az: number; alt: number } {
  const p = LAT * D2R;
  const d = DEC * D2R;
  const h = H * D2R;
  const alt = Math.asin(Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(h));
  const az = Math.atan2(-Math.cos(d) * Math.sin(h), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.sin(p) * Math.cos(h));
  return { az: (az / D2R + 360) % 360, alt: alt / D2R };
}
/** 朝月的方向 */
export const moonDir = (H: number): V3 => {
  const m = moonAltAz(H);
  return azDir(m.az, m.alt);
};
/** 月光走的方向（从月往下） */
export const lightDir = (H: number): V3 => add([0, 0, 0], moonDir(H), -1);

// =====================================================================
//  一夜（小样放水）
// =====================================================================

export const HOURS = ['酉', '戌', '亥', '子', '丑', '寅'] as const;
export type Hour = (typeof HOURS)[number];
export const ZI = 3;
/** 第 i 个时辰正中的时角 */
export const hourMid = (i: number) => (i - ZI) * 30;
/**
 * 一夜的节奏（诚实条件 1）：酉初（时角 −105°）走到寅末（+75°），一个时辰 1.4 秒；子正停 2.6 秒；走完回拨到酉 1.2 秒。
 * 「转动要短，不加人为的等待」（G0 评审）。2026-12-22 又收短一截：落点已经画在屋里，一夜只是把它们点亮一遍，不靠它记。
 */
export const NIGHT = { from: -105, to: 75, perHour: 1.4, ziHold: 2.6, rewind: 1.2, fastHour: 0.8 } as const;
const RUN = ((NIGHT.to - NIGHT.from) / 30) * NIGHT.perHour;
/** 一夜从放水到走完（不含回拨）：11 秒 */
export const NIGHT_SEC = RUN + NIGHT.ziHold;
/** 连回拨一共多久 */
export const NIGHT_TOTAL = NIGHT_SEC + NIGHT.rewind;

export interface NightAt {
  /** 时角（度） */
  H: number;
  /** 第几个时辰（0 酉 … 5 寅） */
  hour: number;
  /** 正停在子正 */
  hold: boolean;
  /** 走完了（在回拨，或回拨完） */
  done: boolean;
}
/** 放水以后第 t 秒，小样走到哪 */
/**
 * 一夜里走到哪（第一夜照整夜走）。G5 第二次评审（轻关）以后，第二夜起：
 * - `fast`：酉到亥（H −105 → −15）一个时辰 0.8 秒；
 * - `endH`：子正停过、走到 endH 就算完（后面没有亮着的托就不干等；镜在小样顶台上走到丑末 45）。
 */
export interface NightOpt {
  fast?: boolean;
  endH?: number;
}
export function nightAt(t: number, o: NightOpt = {}): NightAt {
  const toHai = 3 * (o.fast ? NIGHT.fastHour : NIGHT.perHour);
  const toZi = toHai + NIGHT.perHour / 2;
  let H: number;
  let hold = false;
  if (t < toHai) H = NIGHT.from + (t / toHai) * 90;
  else if (t < toZi) H = -15 + ((t - toHai) / NIGHT.perHour) * 30;
  else if (t < toZi + NIGHT.ziHold) {
    H = 0;
    hold = true;
  } else H = Math.min(NIGHT.to, ((t - toZi - NIGHT.ziHold) / NIGHT.perHour) * 30);
  const end = toZi + NIGHT.ziHold + (Math.max(0, Math.min(NIGHT.to, o.endH ?? NIGHT.to)) / 30) * NIGHT.perHour;
  const hour = Math.max(0, Math.min(HOURS.length - 1, Math.floor((H - NIGHT.from) / 30)));
  return { H, hour, hold, done: t >= end };
}

// =====================================================================
//  书斋里的器物（世界坐标，抄自各关；logic.check 核得到的都核）
// =====================================================================

/** 匣顶天盘的中心：ctx.ts 的 YTOP + LID */
export const BOX_TOP: V3 = [0, 3.44, 0];
/** 天盘盘面（top.ts 的 plateCanvas，4.0 × 3.0）：光落在这块里才算「落在匣上」 */
export const PLATE = { w: 4.0, d: 3.0 } as const;
/** 浑仪的球心（level2/armillary.ts 的 ARM_POS + CY） */
export const ARMILLARY: V3 = [-19.5, 3.2, -2];
/** 小样顶台正中空着的铜座（level3：XY_POS = onTable(6.35, 0, 2.55)，木阁 TX/TZ，顶台面 Y2 + 0.22 ≈ 3.54） */
export const XY_TOP: V3 = [21.35, 3.6, -2.25];
/** 第三关的条案（level3/station3.ts 的 L3_TABLE） */
export const L3_TABLE: V3 = [20.5, 0, -1.5];
/** 指南车停的地方：第四关结局车停在 DOCK_GOAL (5, 9)，世界 X = −19.4 + 5 × 0.4，Z = 16.2 − 9 × 0.4（level4/station4.ts 的 toWorld）；
 *  只被月光照到，不是托。G3 改：原来抄成 ORIGIN 一带，月光落在车前三米的空台上（美术评审 r1 第 3 条） */
export const CAR: V3 = [-17.4, -1.0, 12.6];
/** 第五关的镜案（level5/station5.ts：格点 → 世界 X = (3.5 − x) × 1.5，Z = 27 − y × 1.5；光走在案面上方 BH = 2.4） */
export const L5 = {
  cell: 1.5,
  bh: 2.4,
  edge: { w: 6.35, e: -6.35, n: 18.4, s: 28.15 },
  /** 正午的日（station5.ts 的 SUN_POS）：承日座的斜角是给它定的 */
  sun: [3.75, 15.4, 49] as V3,
} as const;
export const l5World = (x: number, y: number): V3 => [(3.5 - x) * L5.cell, L5.bh, 27 - y * L5.cell];
/**
 * 这里是抄的一份：本文件要能被 node 直接跑（logic.check.mjs），不能 import 别的源文件。
 * 游戏里摆镜用的是 level5/logic.ts 的 L5_DESK（第五关导出的那一份）；logic.check.mjs 逐座、逐个朝向核这份和 L5_DESK 对得上。
 */
/** 画面上的镜台离格点往南北偏一点（level5 的 L5_NUDGE） */
export const L5_NUDGE = [0, 0.12, 0.18, -0.1, -0.16, 0, 0.14, 0] as const;
/** 第 i 座的镜心（世界） */
export const l5Seat = (i: number): V3 => {
  const p = l5World(...(L5_SEATS[i] as [number, number]));
  return [p[0], p[1], p[2] + L5_NUDGE[i]];
};
/** 第五关的镜座（level5/logic.ts 的 SEATS；0 是承日座，其余是木镜台） */
export const L5_SEATS: readonly (readonly [number, number])[] = [
  [3, 0],
  [5, 0],
  [7, 0],
  [5, 4],
  [7, 4],
  [3, 4],
  [1, 0],
  [1, 4],
];
/** 承日座把正午的日光平送出去的三档：北、东、西（level5/logic.ts 的 SUN_FACES；station5.ts 的 pose()） */
export const SUN_OUT: readonly V3[] = [
  [0, 0, -1],
  [-1, 0, 0],
  [1, 0, 0],
];
/** 承日座第 k 档的镜面法线：出光方向 − 入光方向（station5.ts 的 pose()） */
export function sunSeatN(k: number): V3 {
  const din = norm(sub(l5Seat(0), L5.sun));
  return norm(sub(SUN_OUT[k], din));
}
/** 木镜台的镜子竖着、朝四个斜角（level5/logic.ts：朝向 0..3 = 东北、东南、西南、西北） */
export const STAND_N: readonly V3[] = [
  norm([-1, 0, -1]),
  norm([-1, 0, 1]),
  norm([1, 0, 1]),
  norm([1, 0, -1]),
];
/**
 * 第五关结局以后镜案怎么立着（L5_DESK.end.faces：承日座朝东，西窗下的镜台朝东南）。第八关的镜子放上去就照这个朝向，
 * ctx.l5.show8() 摆出来的座和镜子对得上（西窗下这只空座第五关照第八关的请求立成朝东南，2026-12-10）。ZUO_K 是 SUN_OUT 的下标（东 = 1），JINGTAI_K 照 castFixed 的编号：4 ×（座号 − 1）+ 朝向
 */
export const L5_END_FACES = [1, 3, 0, 2, 0, 0, 1, 0] as const;
export const ZUO_K = 1;
export const JINGTAI_SEAT = 6;
export const JINGTAI_K = 4 * (JINGTAI_SEAT - 1) + L5_END_FACES[JINGTAI_SEAT];
/** 房间：没有顶，本关加一片藻顶；四壁是半径 46 的画布圆筒（room.ts） */
export const ROOM = { floor: -9, ceil: 19, wallR: 46 } as const;

// =====================================================================
//  铜人（第七关）：转座八方、左臂三档
// =====================================================================

/** 面向：自北起顺时针，每格 45°。开局照第七关结局朝西窗 */
export const L8_FACE = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'] as const;
export const L8_ARM = ['垂', '平', '举'] as const;
/**
 * 铜人的尺寸（level7/station7.ts 的 F、figure7.ts 的 SH 和臂长、ANG.arm）。
 * 臂是侧平举（rotation.z = 外展角：0 垂直向下，π/2 平，150° 举）。
 * 左臂在铜人自己的 +X 一侧：面南时，左手在它的 +X 那边（这个世界里叫西边）。G3 用 figure.handWorld 再核一次。
 */
export const FIG = {
  at: [24, 0, 18] as V3,
  shoulderLat: 0.78,
  // 量的是游戏里的铜人（DEV __l8.palm）：掌心托镜那一点，肩高 4.42、臂长 1.911，掌心比臂轴靠前 0.196
  shoulderY: 4.42,
  armLen: 1.911,
  palmFwd: 0.196,
  arm: [0.47, Math.PI / 2, (150 / 180) * Math.PI] as const,
} as const;
/** 面向 f 时的「前」「左」（水平单位向量） */
export function faceAxes(f: number): { fwd: V3; left: V3 } {
  const az = f * 45;
  const fwd = azDir(az, 0);
  // 铜人的局部 +Z 是前、+X 是左；绕 Y 转 ψ = az + π
  const psi = (az + 180) * D2R;
  const left: V3 = [Math.cos(psi), 0, -Math.sin(psi)];
  return { fwd, left };
}
/** 左手（托镜的掌心）在哪 */
export function handAt(f: number, a: number): V3 {
  const { fwd, left } = faceAxes(f);
  const al = FIG.arm[a];
  const sh = add(add(add(FIG.at, [0, FIG.shoulderY, 0]), left, FIG.shoulderLat), fwd, FIG.palmFwd);
  return add(add(sh, left, FIG.armLen * Math.sin(al)), [0, -FIG.armLen * Math.cos(al), 0]);
}
/** 要照对的那个姿势：面南、左臂平 */
export const AIM = { f: 4, a: 1 } as const;
/** 子正的月光 */
export const ZI_LIGHT = lightDir(0);
/** 月柱：子正从南面高处直落，正好经过「面南、左臂平」那只左手（落点是摆出来的，诚实条件 4） */
export const COLUMN = { at: handAt(AIM.f, AIM.a), dir: ZI_LIGHT, r: 0.45 } as const;
/** 一个点离月柱中轴多远 */
export function columnDist(p: V3): number {
  const w = sub(p, COLUMN.at);
  return len(add(w, COLUMN.dir, -dot(w, COLUMN.dir)));
}
export const inColumn = (p: V3) => columnDist(p) < COLUMN.r;
/**
 * 开局右手指着子正的落点（G1 设计评审 r1「最好的一处」，G5 第二次评审写成有意的设计）：
 * 铜人照第七关结局面西、朝西窗伸着右手，右臂外展 R_ARM_START；右手和扇最靠月柱的那一点是在游戏里量的
 * （`__l8.fig.arms.R.hand` 下所有网格的顶点，2026-12-10），离柱轴 0.43，月柱正好擦着扇梢落下。
 * 改开局的面向、右臂角，或者挪月柱，都要重量这一点（logic.check 守着）
 */
export const R_ARM_START = 0.25;
export const R_TIP_START: V3 = [26.45, 4.2, 18.5];

/** 局部坐标（+X 左、+Y 上、+Z 前）↔ 世界 */
function toWorld(f: number, v: V3): V3 {
  const { fwd, left } = faceAxes(f);
  return add(add(add([0, 0, 0], left, v[0]), [0, 1, 0], v[1]), fwd, v[2]);
}
function toLocal(f: number, v: V3): V3 {
  const { fwd, left } = faceAxes(f);
  return [dot(v, left), v[1], dot(v, fwd)];
}
/** 绕铜人自己的前后轴转（外展的方向：从 −Y 转向 +X） */
function rotFwd(v: V3, ang: number): V3 {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}
/**
 * 左手托镜的斜角：定在「面南、左臂平」时，子正直落的月光从镜里折回匣顶天盘的正中（G2 定）。
 * 镜子在掌心里不动，臂抬到别的档、转座转到别的面，镜面跟着手一起转。
 */
const N_AIM_WORLD = norm(sub(norm(sub(BOX_TOP, handAt(AIM.f, AIM.a))), ZI_LIGHT));
const N_HAND = rotFwd(toLocal(AIM.f, N_AIM_WORLD), -FIG.arm[AIM.a]);
/** 左手里那面镜子的法线 */
export const handMirrorN = (f: number, a: number): V3 => toWorld(f, rotFwd(N_HAND, FIG.arm[a]));

// =====================================================================
//  月光走过哪里（摆出来的落点，方向照真天象）
// =====================================================================

export interface Spot {
  id: string;
  /** 第几个时辰 */
  hour: number;
  /** 圆：中心和半径（只看水平距离）。镜案那块是矩形，柱是斜的，另判 */
  at: V3;
  r: number;
  what: string;
}
/** 各时辰月光落下的地方（DESIGN「月路」）。子时另有一道月柱（COLUMN）和南窗下的镜案 */
export const SPOTS: readonly Spot[] = [
  { id: '仪', hour: 0, at: ARMILLARY, r: 1.8, what: '浑仪的环' },
  { id: '案', hour: 1, at: [0, 0, 0], r: 3.2, what: '书案和匣子' },
  { id: '车', hour: 2, at: CAR, r: 1.6, what: '指南车' },
  { id: '条案', hour: 4, at: L3_TABLE, r: 3.2, what: '小样的条案' },
  { id: '地', hour: 5, at: [32, -9, 3], r: 2.5, what: '西窗下的空地' },
];
const hdist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const onL5Desk = (p: V3) => p[0] <= L5.edge.w && p[0] >= L5.edge.e && p[2] >= L5.edge.n && p[2] <= L5.edge.s;
/** 第 hour 个时辰，p 这一点有没有月光 */
export function litAt(hour: number, p: V3): boolean {
  if (hour === ZI) return inColumn(p) || onL5Desk(p);
  return SPOTS.some((s) => s.hour === hour && hdist(s.at, p) <= s.r);
}

// =====================================================================
//  托和光：镜子放上去，亮的那个时辰把光折到哪
// =====================================================================

/** 托：手里（不在托上）、匣顶天心、浑仪的环、小样顶台、承日座、镜台、铜人左手 */
export const L8_HOLD = ['手', '匣', '仪', '台', '座', '镜台', '人'] as const;
export type HoldId = (typeof L8_HOLD)[number];
/** 每个托在哪个时辰亮（logic.check 用 litAt 核） */
export const L8_LIT: Readonly<Record<string, Hour>> = { 匣: '戌', 仪: '酉', 台: '丑', 座: '子', 镜台: '子' };

export type Surface = '匣' | '藻顶' | '壁' | '镜案' | '地';
export interface Landing {
  on: Surface;
  at: V3;
  /** 从镜子到落点多远：越远映出来越大、越淡 */
  dist: number;
}
/** 从 p 沿 r 走，先碰到什么 */
export function land(p: V3, r: V3): Landing {
  const hits: Landing[] = [];
  const plane = (y: number, on: Surface, ok: (q: V3) => boolean) => {
    if (Math.abs(r[1]) < 1e-9) return;
    const t = (y - p[1]) / r[1];
    if (t <= 1e-3) return;
    const q = add(p, r, t);
    if (ok(q)) hits.push({ on, at: q, dist: t });
  };
  plane(BOX_TOP[1], '匣', (q) => Math.abs(q[0] - BOX_TOP[0]) <= PLATE.w / 2 && Math.abs(q[2] - BOX_TOP[2]) <= PLATE.d / 2);
  plane(0, '镜案', onL5Desk);
  plane(ROOM.ceil, '藻顶', (q) => Math.hypot(q[0], q[2]) <= ROOM.wallR);
  plane(ROOM.floor, '地', (q) => Math.hypot(q[0], q[2]) <= ROOM.wallR);
  // 四壁：水平方向和半径 46 的圆筒求交
  const a = r[0] * r[0] + r[2] * r[2];
  if (a > 1e-9) {
    const b = 2 * (p[0] * r[0] + p[2] * r[2]);
    const c = p[0] * p[0] + p[2] * p[2] - ROOM.wallR * ROOM.wallR;
    const t = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
    const q = add(p, r, t);
    if (t > 1e-3 && q[1] >= ROOM.floor && q[1] <= ROOM.ceil) hits.push({ on: '壁', at: q, dist: t });
  }
  hits.sort((x, y) => x.dist - y.dist);
  return hits[0];
}

export interface Cast {
  /** 镜子在哪 */
  from: V3;
  /** 亮的那个时辰 */
  hour: number;
  /** null：光打在镜背上，不亮 */
  land: Landing | null;
}
/** 镜子放在固定的托上（不是铜人手里）：亮的那个时辰光折到哪。座、镜台有好几种摆法，k 选第几种 */
export function castFixed(h: Exclude<HoldId, '手' | '人'>, k = 0): Cast {
  const hour = HOURS.indexOf(L8_LIT[h]);
  const d = lightDir(hourMid(hour));
  let from: V3;
  let n: V3;
  if (h === '匣') [from, n] = [BOX_TOP, [0, 1, 0]];
  else if (h === '仪') [from, n] = [ARMILLARY, [0, 1, 0]];
  else if (h === '台') [from, n] = [XY_TOP, [0, 1, 0]];
  else if (h === '座') [from, n] = [l5Seat(0), sunSeatN(k % 3)];
  else {
    const seat = 1 + (Math.floor(k / 4) % 7);
    [from, n] = [l5Seat(seat), STAND_N[k % 4]];
  }
  if (dot(d, n) >= 0) return { from, hour, land: null };
  return { from, hour, land: land(from, reflect(d, n)) };
}
/** 座、镜台各有几种摆法（承日座三档；七只镜台 × 四个朝向） */
export const FIXED_KINDS: Readonly<Record<string, number>> = { 匣: 1, 仪: 1, 台: 1, 座: 3, 镜台: 28 };

/** 铜人左手托着镜，子正：手在月柱里才亮；亮了光折到哪 */
export function castHand(f: number, a: number): Cast {
  const from = handAt(f, a);
  if (!inColumn(from)) return { from, hour: ZI, land: null };
  const n = handMirrorN(f, a);
  if (dot(ZI_LIGHT, n) >= 0) return { from, hour: ZI, land: null };
  return { from, hour: ZI, land: land(from, reflect(ZI_LIGHT, n)) };
}
/** 假如手在月柱里，折出去的光离匣顶正中差几度（验「次好的姿势也差得远」） */
export function handMissDeg(f: number, a: number): number {
  const from = handAt(f, a);
  const r = reflect(ZI_LIGHT, handMirrorN(f, a));
  return angleDeg(r, sub(BOX_TOP, from));
}
/** 照对了：左手在月柱里，光落在匣顶天盘上 */
export const zhaoHit = (f: number, a: number) => castHand(f, a).land?.on === '匣';

// =====================================================================
//  机关 ye8（求解器模型从这里 import）
// =====================================================================

/** [镜在哪个托, 心在不在, 面向, 左臂, 照过匣没有] */
export type St8 = readonly [number, number, number, number, number];
export const L8_START: St8 = [0, 0, 6, 0, 0];
/**
 * 求解器给 `zhao` 用的开局：心已经在（安心是单独的一步 anxin，spec 里 zhao 要 open:铜人醒）。
 * G1 spec 复核 r1 1d：原来从心不在起算，把安心又数了一遍。游戏的开局照旧是 L8_START
 */
export const L8_ZHAO_START: St8 = [0, 1, L8_START[2], L8_START[3], 0];
export const l8InColumn = (f: number, a: number) => f === AIM.f && a === AIM.a;
export type Move8 = string;
/** 左臂在哪一档：心在、镜在左手里就平伸托住，别的时候垂着 */
export const armOf = (hold: number, heart: number) => (L8_HOLD[hold] === '人' && heart ? AIM.a : 0);
/**
 * 走法：镜子随时放上 / 取下（一次一个托）；木心安回去就不再取；心在时才转得动转座；
 * 「夜」放水走一整夜：只有镜在铜人左手、心在、面南、左臂平，子正才照到匣上（logic.check 用几何核 zhaoHit 只在这一个姿势成立）。
 * 照过匣以后这一段收尾，不再有走法。
 */
export function l8Moves(s: St8): [Move8, St8][] {
  const [m, x, f, a, z] = s;
  if (z) return [];
  const o: [Move8, St8][] = [];
  const at = (m1: number, x1: number, f1: number): St8 => [m1, x1, f1, armOf(m1, x1), 0];
  if (m === 0) for (let h = 1; h < L8_HOLD.length; h++) o.push([`放${L8_HOLD[h]}`, at(h, x, f)]);
  else o.push(['取镜', at(0, x, f)]);
  if (!x) o.push(['安心', at(m, 1, f)]);
  else o.push(['左转', at(m, x, (f + 7) % 8)], ['右转', at(m, x, (f + 1) % 8)]);
  o.push(['夜', L8_HOLD[m] === '人' && x && l8InColumn(f, a) ? [m, x, f, a, 1] : s]);
  return o;
}
export const l8Goal = (s: St8) => s[4] === 1;
const key = (s: St8) => s.join('');
/** 从 s 到照对的最短走法（BFS）。已经照对了就是空的 */
export function l8Path(s: St8): Move8[] {
  if (l8Goal(s)) return [];
  const prev = new Map<string, [string, Move8] | null>([[key(s), null]]);
  let q: St8[] = [s];
  while (q.length) {
    const nq: St8[] = [];
    for (const c of q)
      for (const [mv, n] of l8Moves(c)) {
        const k = key(n);
        if (prev.has(k)) continue;
        prev.set(k, [key(c), mv]);
        if (l8Goal(n)) {
          const path: Move8[] = [];
          let cur: string | undefined = k;
          while (cur && prev.get(cur)) {
            const [pk, pm]: [string, Move8] = prev.get(cur)!;
            path.unshift(pm);
            cur = pk;
          }
          return path;
        }
        nq.push(n);
      }
    q = nq;
  }
  return [];
}
export const nextMove = (s: St8): Move8 | null => l8Path(s)[0] ?? null;

// =====================================================================
//  存档、读档、提示、反馈的话
// =====================================================================

export const L8_FLAG = {
  /** 进了第八关：别关的把手只在它立了以后起作用 */
  start: 'l8_start',
  xin: 'l8_xin',
  zhao: 'l8_zhao',
  /** 镜子从铜人手里接回来了 */
  di: 'l8_di',
  feng: 'l8_feng',
  finale: 'l8_finale',
} as const;
export const L8_SAVE = {
  /** [镜在哪个托, 面向, 左臂]；心看 L8_FLAG.xin，照过看 L8_FLAG.zhao */
  pose: 'l8_pose',
  /** 走过几夜：第一夜镜头跟着月光走，之后不抢镜头 */
  nights: 'l8_nights',
} as const;
type Has = (k: string) => boolean;
type Get = <T>(k: string, d: T) => T;

/** 读档：存的摆法坏了（手改过、别的版本）就回开局；照过匣以后镜在铜人手里、姿势停在照对的那一下 */
export function restoreL8(has: Has, get: Get): St8 {
  const x = has(L8_FLAG.xin) ? 1 : 0;
  if (has(L8_FLAG.zhao)) return [L8_HOLD.indexOf('人'), 1, AIM.f, AIM.a, 1];
  if (has(PLATE8.pending)) return [L8_HOLD.indexOf('人'), 1, AIM.f, AIM.a, 0];
  const v = get<unknown>(L8_SAVE.pose, null);
  if (!Array.isArray(v) || v.length !== 3 || !v.every((e) => Number.isInteger(e))) return [0, x, L8_START[2], L8_START[3], 0];
  const [m, f, a] = v as number[];
  if (m < 0 || m >= L8_HOLD.length || f < 0 || f > 7 || a < 0 || a > 2) return [0, x, L8_START[2], L8_START[3], 0];
  // 左臂照镜和心摆（旧存档里可能停在「举」）
  return [m, x, f, armOf(m, x), 0];
}
export const savePose = (s: St8): [number, number, number] => [s[0], s[2], s[3]];

/** 第三档提示里一手怎么说 */
export function moveText(mv: Move8, s: St8): string {
  if (mv === '安心') return '把木心安回铜人胸中。';
  if (mv === '取镜') return `把镜子从${HOLD_SAY[L8_HOLD[s[0]]]}取下来。`;
  if (mv === '放人') return '把镜子放进铜人的左手。';
  if (mv.startsWith('放') && mv.length > 1 && mv !== '放') return `把镜子放到${HOLD_SAY[mv.slice(1)]}。`;
  // 转座报终点，不报下一格（G5 冷玩 r3）；说看得见的东西，不说方位（2026-12-22）
  if (mv === '左转' || mv === '右转') return '左右拖铜人脚下的转座，让托镜的手伸进那道银光里。';
  if (mv === '夜') return '点水钟，放水走一夜。';
  return mv;
}
export const HOLD_SAY: Readonly<Record<string, string>> = {
  手: '手里',
  匣: '匣顶的天心上',
  仪: '浑仪的环上',
  台: '水钟顶上的铜座里',
  座: '南窗下的铜座上',
  镜台: '南窗下的镜台上',
  人: '铜人的左手里',
};

/**
 * 三档提示（DESIGN「提示」）。第一档讲「之」是匣；第二档讲子正那束月光落在没有托的地方、谁伸得出手（心还没安回就带一句心）；
 * 第三档从当前摆法算下一手。照过匣以后提示收尾那几下。
 */
export function hintsL8(has: Has, get: Get): string[] {
  if (has(L8_FLAG.feng)) return ['点亮案头的烛。'];
  if (has(L8_FLAG.di)) return ['回到匣前，选中透光镜，放回匣子前面敞着的暗屉里。'];
  if (has(L8_FLAG.zhao)) return ['铜人把镜子递过来了：接住它。'];
  const s = restoreL8(has, get);
  // 信回到了本关的案头（目标常显），第一档只留后半句（G5 第二次评审）；r3 以后补半句，和第二档「谁伸得出手？」接成一串
  // 冷玩 2026-12-12 #5：镜在小样顶台上时读到「镜子放在匣上」，和眼下对不上。照镜子眼下在哪说，意思不变（匣照不了自己、得有人替它举着）：
  // 镜在别的托上，先说它眼下搁在哪、光回不到匣上；已经在铜人手里，「得有人举着」做到了，只说还差月光落到镜上（朝哪、怎么摆留给第二、三档）
  const where = L8_HOLD[s[0]];
  const h1 =
    where === '人'
      ? '镜子有人替它举着了。月光得先落到镜上，才折得回匣上。'
      : where === '手' || where === '匣'
        ? '镜子放在匣上，照得到它自己吗？得有人在别处替它举着。'
        : `镜子搁在${HOLD_SAY[where]}，光回不到匣上；放到匣上，它又照不到自己。得有人在别处替它举着。`;
  // 落点开局就画在屋里（2026-12-22），第二档不用再叫人去看一夜
  const h2 = `屋里最亮的那道银光，落在铜人身旁的空处，那里没有东西可以搁镜子。谁的手伸得到？${s[1] ? '' : '它的心还在你手里。'}`;
  const mv = nextMove(s);
  return [h1, h2, mv ? moveText(mv, s) : '点水钟，放水走一夜。'];
}

/** 反馈的话（诚实条件 5、6） */
export const SAY = {
  noHeart: '它不动。胸口空着。',
  rightHand: '右手握着扇，腾不出来。',
  /** 镜还在玩家手里时点右手、扇子 */
  rightHandFree: '右手握着扇，腾不出来。左手还空着。',
  nightLocked: '水钟在走，等它停下来。',
  /** 第一夜走完：告诉人地上那几处印子是什么、还能再走 */
  firstNightDone: '那几处淡银色的窗影，就是月光今夜要落的地方。点水钟，它再走一夜。',
  /** 拿着镜点到放不住的器物（G5 冷玩 r3：托的点区小，点偏了没有回应） */
  noHold: '这里放不住镜子。',
  /** 子正停住（G5 冷玩 r3 以后，退路甲） */
  ziPause: '夜半，水钟停住了，月光还落着。左右拖铜人脚下的转座试试。',
  /** 还没放水就摆对了：手伸进那道淡银里，差的只是走一夜 */
  armed: '镜子接在那道淡光里了。月亮还没走到这儿：点水钟，让它走过来。',
  /** 书斋地上那圈印子（冷玩 2026-12-22：点了没反应） */
  mark: '一圈淡银的窗影：月光今夜会落到这里。',
  /** 读完信（2026-12-22）：本关要做成什么，用白话说明一次；交给谁、朝哪边不说 */
  goal: '「照之」，照的是这只匣。得让月光经过镜子，落到匣顶上。',
} as const;

/** 假落点落在哪，字幕里怎么叫 */
export const LAND_SAY: Readonly<Record<Surface, string>> = { 匣: '匣上', 藻顶: '屋顶上', 壁: '墙上', 镜案: '南窗下的镜案上', 地: '地上' };
/**
 * 镜在固定的托上、到它亮的时辰说的那一句（诚实条件 3：假落点看得见；小样顶台那面折上藻顶，小样机位看不到）。
 * 冷玩 2026-12-12 #2：原来只说「落在顶上的藻井」，读成做对了一半，空转了约四十个动作。
 * 补上两样：光没有回到匣上（目标在案头的信里：「当以镜照之」）；差的是哪一类东西——镜子搁在这儿转不了向（主 session：
 * 说出缺的是哪一类，不说让谁举）。镜就放在匣上的那一夜，说匣照不了自己（DESIGN 流程 3「匣上那一下最要紧」）。
 * 不说该交给谁、该朝哪、该在哪个时辰
 */
export function fakeSay(hold: string, on: Surface): string {
  const head = `镜子亮了一下：月光从镜里折出去，落在${LAND_SAY[on]}`;
  return hold === '匣' ? `${head}。匣上的镜子，照不到匣子自己。` : `${head}，没有回到匣上。镜子搁在这儿，转不了向。`;
}

/**
 * 「它面朝 X」后面带的参照物（G5 冷玩 r4 以后：r3、r4 都说朝向的字和画面对不上；镜像世界，不用左右）。
 * 照铜人（F）面朝那一方实际有什么挑的，在游戏里算过各件东西的方位角（2026-12-10）：
 * 北 小样 4°；东北 漆屏 10°（就在跟前）；东 指南车 2°；东南 镜案 31°（斜着）；南 南墙的窗（子正的月光从那边来）；西南 墙角；西 西窗（第七关结局它伸手指的那扇）；西北 西墙北头
 */
export const FACE_MARK: readonly string[] = ['正对着水钟', '对着漆屏', '对着指南车', '斜对着南窗下的镜案', '对着南窗', '对着墙角', '对着西窗', '对着西墙的北头'];

/**
 * 子正停住（G5 冷玩 r3 以后，主 session 走退路甲）：镜在铜人手里时，子正那一刻小样停住、镜头带到铜人机位，
 * 月柱留着，当场推转座、抬放左臂，手一进柱就照匣；离开铜人机位或点小样就接着走完这一夜。镜不在铜人手里时照旧不停（假落点那几夜不变）
 */
export const ziPauses = (s: St8) => L8_HOLD[s[0]] === '人';

// =====================================================================
//  星图（DESIGN「星图」；画法在 starmap.ts）
// =====================================================================

/** 天盘二十八宿分度圈的半径（top.ts：1.30 到 1.36 两道圈之间） */
export const CHART_R_EQ = 1.33;
/** 赤道的去极度（古度：周天 365.25 度的四分之一） */
export const QUJI_EQ = 365.25 / 4;
/** 一古度（弧度） */
export const GU = Math.PI / 182.625;
/** 客星（和 sky.ts 画的同一处）：入角三度、去极百一度 */
export const GUEST8 = { ru: 3, quji: 101 } as const;
/** 盖图式：离中心的远近照去极度等比 */
export const chartR = (quji: number) => (CHART_R_EQ * quji) / QUJI_EQ;
/** 星图画到去极多少度为止 */
export const CHART_MAX_QUJI = 115;

export interface ChartIn {
  /** 真天极（天球自身坐标里的单位向量：sky.ts 的 pole） */
  pole: V3;
  /** 星官（sky.ts 的 figures：每颗星是天球自身坐标里的单位向量） */
  figures: readonly { name: string | null; stars: readonly V3[]; links: readonly (readonly number[])[]; color: number }[];
  /** 客星（sky.ts 的 guest） */
  guest: V3;
}
export interface ChartStar {
  /**
   * 「天往下压平」的位置（世界单位，相对中心）：x 朝 +X，z 朝 +Z。照在藻顶上、从下往上看，和玩家抬头看见的那片天同一个手性。
   * 照在天盘上（从上往下看）要沿东西轴翻一次，见 onPlate。
   */
  x: number;
  z: number;
  /** 去极度、入角度（古度；入角度从角宿距星往东量，0..365.25） */
  quji: number;
  ru: number;
  name: string | null;
  color: number;
  guest?: boolean;
}
export interface Chart {
  stars: ChartStar[];
  /** 连线：stars 里的下标 */
  links: [number, number][];
  jiao: ChartStar;
  guest: ChartStar;
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/**
 * 星落在天盘上的位置（世界 x, z，相对匣顶正中）：沿东西轴翻一次。
 * 第一关天盘上刻的北斗（top.ts 的 DIPPER）是照「抬头看天」的手性刻的：从上往下看天盘，和抬头看天一样。
 * 压平的天从上往下看是反的，所以翻；翻过以后角→亢的绕向和三环上子→丑的绕向相反（辰序和宿序本来就反着走）。
 * DEV 下 level8.ts 拿 DIPPER 核一次手性（主 session 2026-12-10 要的：宿序绕向要和天盘一致）。
 */
export const onPlate = (s: { x: number; z: number }): [number, number] => [s.x, -s.z];
/**
 * 盖图：把第二关那片天（sky.ts）摊平（DESIGN「星图」）。
 * 北极在中心，离中心照去极度等比（赤道落在分度圈上）；方位照「把天极转到天顶、整片天往下压平」：
 * 结局照到藻顶上（从下往上看）就用这一套；照到天盘上用 onPlate 翻过的那一套。角宿距星都摆在 −X（青龙面）。
 */
export function chartFromDirs(inp: ChartIn, maxQuji = CHART_MAX_QUJI): Chart {
  const p = norm(inp.pole);
  const horiz = (s: V3) => norm(add(s, p, -dot(s, p)));
  const jiaoFig = inp.figures.find((f) => f.name === '角');
  const kangFig = inp.figures.find((f) => f.name === '亢');
  if (!jiaoFig || !kangFig) throw new Error('星图要角宿、亢宿');
  const jiaoH = horiz(norm(jiaoFig.stars[0]));
  const u = add([0, 0, 0], jiaoH, -1);
  const w = cross(u, p);
  // 入宿度朝东：从角往亢那边
  const east = Math.sign(dot(cross(p, jiaoFig.stars[0]), sub(kangFig.stars[0], jiaoFig.stars[0]))) || 1;
  const star = (s0: V3, name: string | null, color: number, guest = false): ChartStar => {
    const s = norm(s0);
    const quji = Math.acos(Math.max(-1, Math.min(1, dot(s, p)))) / GU;
    const h = horiz(s);
    const ang = Math.atan2(dot(cross(jiaoH, h), p), dot(jiaoH, h)) * east;
    const ru = (((ang / GU) % 365.25) + 365.25) % 365.25;
    const r = chartR(quji);
    return { x: r * dot(h, u), z: r * dot(h, w), quji, ru, name, color, guest };
  };
  const stars: ChartStar[] = [];
  const links: [number, number][] = [];
  const found: { jiao?: ChartStar } = {};
  for (const f of inp.figures) {
    const idx = f.stars.map((s, i) => {
      const c = star(s, f.name, f.color);
      if (f.name === '角' && i === 0) found.jiao = c;
      if (c.quji > maxQuji) return -1;
      stars.push(c);
      return stars.length - 1;
    });
    for (const chain of f.links)
      for (let i = 0; i < chain.length - 1; i++) {
        const a = idx[chain[i]];
        const b = idx[chain[i + 1]];
        if (a >= 0 && b >= 0) links.push([a, b]);
      }
  }
  const guest = star(inp.guest, null, 0xbfe6ff, true);
  stars.push(guest);
  return { stars, links, jiao: found.jiao!, guest };
}

// =====================================================================
//  辨星（2026-12-22 重做）：旧铜盘上七个金孔，月光投下七颗亮星
// =====================================================================
/**
 * 铜盘转了多少，存的单位是「一周分 12」（旧版一格一格转，存整数；现在连着转，存小数，旧存档照样读）。0 就是对上。
 * `choice` 是旧版选过哪颗星，不再用。
 */
export const PLATE8 = { pending: 'l8_plate', rotation: 'l8_map_angle', divisions: 12, initial: 4, snap: 0.3 } as const;
/** 收到 (−6, 6] */
export const mapTurn = (angle: number) => {
  const n = PLATE8.divisions;
  const v = ((angle % n) + n) % n;
  return v > n / 2 ? v - n : v;
};
export const mapAngle = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? mapTurn(v) : PLATE8.initial);
/** 离对上差不到一成格（9°）：吸住 */
export const mapHit = (angle: number) => Math.abs(mapTurn(angle)) <= PLATE8.snap + 1e-9;
/** 越近越亮：差两格半（75°）以外是 0，对上是 1 */
export const mapNear = (angle: number) => Math.max(0, 1 - Math.abs(mapTurn(angle)) / 2.5) ** 1.5;
/**
 * 盘上七颗星和多出来的那一颗摆在哪（盘面坐标，x 右 y 上）。七颗照匣顶刻的那副北斗（puzzles/dipper.ts 的 DIPPER），
 * 缩一点、转到斗柄朝左；客星顺着斗柄再往外一颗的地方，和结局藻顶上的位置一个方向。
 */
export const MAP8 = { scale: 0.92, turn: -115 * D2R, guest: [0.3, -1.36] } as const;
export function mapStars(dipper: readonly (readonly [number, number])[]) {
  const c = Math.cos(MAP8.turn) * MAP8.scale;
  const n = Math.sin(MAP8.turn) * MAP8.scale;
  const put = ([x, y]: readonly [number, number]): [number, number] => [x * c - y * n, x * n + y * c];
  return { seven: dipper.map(put), guest: put(MAP8.guest) };
}
export const mapHints = [
  '铜盘上有七个金孔，月光里有七颗亮星。看看它们连起来的样子。',
  '按住铜盘绕着圈拖，让金孔去接月光里的星。越近越亮。',
  '七颗都接住以后，盘上还会多亮起一颗。点它。',
];
