/**
 * 第一关各机关的纯逻辑：不碰 three、不碰 DOM。
 * 游戏里的机关文件和 tools/solver 都从这里取同一份数据——求解器算的就是玩家玩的那一份。
 * （新关卡照这个做：src/game/levelN/logic.ts）
 */

/** 青龙面四字转轮锁：每环六字，target 是正解所在格，start 是开局所在格。谜底「斗转星移」藏在师父的信里 */
export const LOCK_RINGS: { chars: string[]; target: number; start: number }[] = [
  { chars: ['日', '斗', '月', '风', '云', '天'], target: 1, start: 4 },
  { chars: ['行', '落', '归', '转', '起', '照'], target: 3, start: 0 },
  { chars: ['山', '河', '星', '花', '雪', '霜'], target: 2, start: 5 },
  { chars: ['明', '沉', '开', '去', '移', '来'], target: 4, start: 1 },
];

/** 朱雀面钥孔：钥齿的正解（0..3 四档）。只在透光镜下才能从锁里看到 */
export const KEY_TARGET = [2, 0, 3, 1];

/** 天盘三环开局各转了几格（每格 30°，点一下退一格）；三环都回到 0 就拼回北斗。都不超过六下 */
export const RING_START = [4, 6, 5];

/**
 * 哪几环亮着（内、中、外）。盘心、盘边各有一颗不动的星，亮从这两头来：
 * 内环对上盘心就亮，外环对上盘边就亮，中环要对上一条已经亮着的邻环。
 */
export function ringsLit(steps: readonly number[]): [boolean, boolean, boolean] {
  const [a, b, c] = steps.map((s) => s % 12 === 0);
  return [a, b && (a || c), c];
}

/** 相邻两环的线头碰上了，却都没连到不动的星：看着接上了，亮不起来 */
export function ringsFloat(steps: readonly number[]): boolean {
  const [a, b, c] = steps;
  return b !== 0 && (a === b || b === c);
}

// ---------------------------------------------------------------- 白虎面：轮系
// 模数 0.04：节圆半径 = 0.02 × 齿数
export const GEAR_DEF = {
  D: { n: 10, r: 0.2 }, // 主动轮（曲柄轴）
  O: { n: 15, r: 0.3 }, // 从动轮（连着门闩）
  L: { n: 20, r: 0.4 },
  M: { n: 15, r: 0.3 },
  S: { n: 10, r: 0.2 }, // 缺的那枚小齿轮
} as const;
export type GearId = keyof typeof GEAR_DEF;
export type PegId = 'A' | 'B' | 'C' | 'E' | 'P';

export const FIXED: Record<'D' | 'O', [number, number]> = { D: [-1.0, -0.57], O: [1.0, -0.27] };
export const PEGS: Record<PegId, [number, number]> = {
  A: [-0.436, -0.365],
  B: [0.108, -0.619],
  C: [0.403, -0.215],
  E: [-0.567, -0.82], // 岔路：能接上主动轮，却通不到头
  P: [-1.1, 0.05], // 闲桩：只用来暂放
};
const MESH_EPS = 0.016;

/** 开局：大轮、中轮摆成一条走不通的岔路，小齿轮还在物品栏。铜板右下角的复位钮也把轮系拨回这里 */
export const GEAR_START: Readonly<Record<'L' | 'M' | 'S', PegId | null>> = { L: 'B', M: 'E', S: null };

/**
 * 眼下这副摆法还接得通吗（不按复位钮、只靠挪轮子和补小齿轮）。
 * 接不通的就是死局：比如开局直接把小齿轮装上闲桩，三枚轮子就一步也挪不动了。
 */
export function trainSolvable(place: Partial<Record<'L' | 'M' | 'S', PegId | null>>): boolean {
  const start = { L: place.L ?? null, M: place.M ?? null, S: place.S ?? null };
  const key = (s: typeof start) => `${s.L},${s.M},${s.S}`;
  const seen = new Set([key(start)]);
  const queue = [start];
  while (queue.length) {
    const s = queue.shift()!;
    if (s.S && solveTrain(s).reaches) return true;
    for (const g of ['L', 'M', 'S'] as const) {
      if (g !== 'S' && s[g] === null) continue;
      for (const p of Object.keys(PEGS) as PegId[]) {
        if (s[g] === p) continue;
        const rest = { ...s, [g]: null };
        if (!fits(g, p, rest)) continue;
        const t = { ...s, [g]: p };
        if (!seen.has(key(t))) {
          seen.add(key(t));
          queue.push(t);
        }
      }
    }
  }
  return false;
}

/** 纯逻辑：给定各齿轮所在的桩，返回与主动轮连通的齿轮集合及其父链 */
export function solveTrain(place: Partial<Record<'L' | 'M' | 'S', PegId | null>>): { linked: Map<string, { parent: string; theta: number }>; reaches: boolean } {
  const nodes: { id: string; x: number; y: number; r: number }[] = [
    { id: 'D', x: FIXED.D[0], y: FIXED.D[1], r: GEAR_DEF.D.r },
    { id: 'O', x: FIXED.O[0], y: FIXED.O[1], r: GEAR_DEF.O.r },
  ];
  for (const g of ['L', 'M', 'S'] as const) {
    const p = place[g];
    if (p) nodes.push({ id: g, x: PEGS[p][0], y: PEGS[p][1], r: GEAR_DEF[g].r });
  }
  const linked = new Map<string, { parent: string; theta: number }>();
  const seen = new Set(['D']);
  const queue = ['D'];
  while (queue.length) {
    const head = queue.shift();
    const a = nodes.find((n) => n.id === head)!;
    for (const b of nodes) {
      if (seen.has(b.id)) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (Math.abs(d - (a.r + b.r)) < MESH_EPS) {
        seen.add(b.id);
        linked.set(b.id, { parent: a.id, theta: Math.atan2(b.y - a.y, b.x - a.x) });
        queue.push(b.id);
      }
    }
  }
  return { linked, reaches: seen.has('O') };
}

/** 这个齿轮放到这根桩上会不会和别的轮子打架 */
export function fits(g: 'L' | 'M' | 'S', peg: PegId, place: Partial<Record<'L' | 'M' | 'S', PegId | null>>): boolean {
  const [x, y] = PEGS[peg];
  const r = GEAR_DEF[g].r;
  const others: [number, number, number][] = [
    [FIXED.D[0], FIXED.D[1], GEAR_DEF.D.r],
    [FIXED.O[0], FIXED.O[1], GEAR_DEF.O.r],
  ];
  for (const o of ['L', 'M', 'S'] as const) {
    if (o === g) continue;
    const p = place[o];
    if (!p) continue;
    if (p === peg) return false;
    others.push([PEGS[p][0], PEGS[p][1], GEAR_DEF[o].r]);
  }
  return others.every(([ox, oy, or]) => Math.hypot(ox - x, oy - y) >= r + or - MESH_EPS);
}

// ---------------------------------------------------------------- 玄武面：龟甲
/**
 * 龟甲七片，尖顶六边形。边的编号 k 指向 k×60° 方向（0=东，逆时针）。
 * 0 号是中片，1..6 号是外圈、分别在中片的第 0..5 条边外。
 */
export const TILES: { channels: [number, number][]; start: number }[] = [
  { channels: [[1, 4]], start: 2 }, // 中
  { channels: [[4, 0]], start: 1 }, // 东
  { channels: [[3, 4], [0, 1]], start: 3 }, // 东北
  { channels: [[4, 0]], start: 5 }, // 西北
  { channels: [[3, 1]], start: 2 }, // 西（蛇从这片的西边入）
  { channels: [[1, 0], [3, 4]], start: 4 }, // 西南
  { channels: [[3, 1]], start: 1 }, // 东南
];
export const SOURCE = { tile: 4, edge: 3 };
export const SINK = { tile: 1, edge: 0 };

function neighbour(tile: number, edge: number): { tile: number; edge: number } | 'sink' | null {
  if (tile === 0) return { tile: edge + 1, edge: (edge + 3) % 6 };
  const k = tile - 1;
  if (edge === (k + 3) % 6) return { tile: 0, edge: k };
  if (edge === (k + 2) % 6) return { tile: ((k + 1) % 6) + 1, edge: (k + 5) % 6 };
  if (edge === (k + 4) % 6) return { tile: ((k + 5) % 6) + 1, edge: (k + 1) % 6 };
  if (tile === SINK.tile && edge === SINK.edge) return 'sink';
  return null;
}

/** 纯逻辑：给定七片各自的转数，返回通了电的片与是否到尾 */
export function trace(rot: number[]): { powered: Set<number>; lit: Set<string>; done: boolean } {
  const powered = new Set<number>();
  /** 「片:第几条纹」：有的片上刻了两条，只有接通的那条亮 */
  const lit = new Set<string>();
  let done = false;
  const seen = new Set<string>();
  const walk = (tile: number, inEdge: number) => {
    const key = `${tile}:${inEdge}`;
    if (seen.has(key)) return;
    seen.add(key);
    for (const [n, [a, b]] of TILES[tile].channels.entries()) {
      // 顺时针转 rot 步后，原来在 a 的端口到了 a - rot
      const ea = (((a - rot[tile]) % 6) + 6) % 6;
      const eb = (((b - rot[tile]) % 6) + 6) % 6;
      let out = -1;
      if (ea === inEdge) out = eb;
      else if (eb === inEdge) out = ea;
      if (out < 0) continue;
      powered.add(tile);
      lit.add(`${tile}:${n}`);
      const next = neighbour(tile, out);
      if (next === 'sink') done = true;
      else if (next) walk(next.tile, next.edge);
    }
  };
  walk(SOURCE.tile, SOURCE.edge);
  return { powered, lit, done };
}
