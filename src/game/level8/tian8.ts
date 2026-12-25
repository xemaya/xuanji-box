/**
 * 第八关《尘封》天上的两样东西：满月从哪边来，师父那一夜的星图怎么摊平。不碰 three、不碰 DOM，自检在 docs/levels/L8/logic.check.mjs。
 * 坐标照全作：东 −X、西 +X、北 −Z、南 +Z、上 +Y；书案面 y = 0，地面 y = −9。方位角自北起、朝东为正（sky.ts 的 dir()）。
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
/** 方位角 az（自北起、朝东为正）、高度角 alt（度）→ 朝那里的单位向量（同 sky.ts 的 dir()） */
export const azDir = (az: number, alt: number): V3 => [
  -Math.sin(az * D2R) * Math.cos(alt * D2R),
  Math.sin(alt * D2R),
  -Math.cos(az * D2R) * Math.cos(alt * D2R),
];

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

// =====================================================================
//  师父那一夜的星图（画法在 moon8.ts）
// =====================================================================

/** 赤道圈画多大（藻顶上再整个放大） */
export const CHART_R_EQ = 1.33;
/** 赤道的去极度（古度：周天 365.25 度的四分之一） */
export const QUJI_EQ = 365.25 / 4;
/** 一古度（弧度） */
export const GU = Math.PI / 182.625;
/** 客星（和 sky.ts 画的同一处）：入角三度、去极百一度 */
export const GUEST8 = { ru: 3, quji: 101 } as const;
/** 盖图式：离中心的远近照去极度等比 */
export const chartR = (quji: number) => (CHART_R_EQ * quji) / QUJI_EQ;
/** 星图画到去极多少度为止：再往南，摊平了也落不到藻顶上看得见的地方 */
export const CHART_MAX_QUJI = 150;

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
 * 盖图：把第二关那片天（sky.ts）摊平（DESIGN「星图」）。
 * 北极在中心，离中心照去极度等比（赤道落在分度圈上）；方位照「把天极转到天顶、整片天往下压平」：
 * 终章照到藻顶上、从下往上看的就是它。角宿距星摆在 −X（青龙面）。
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


/**
 * 光点整个转过 a（弧度）以后，每颗钉离最近的光点多远。at 是钉的位置，光点和钉是同一幅图（客星那一颗不在里头）。
 * 转的方向照 three 的 rotation.y：从上往下看，逆着钟表为正。
 */
export function offNail(at: readonly (readonly [number, number])[], a: number): number[] {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const lit = at.map(([x, z]): [number, number] => [x * c + z * s, z * c - x * s]);
  return at.map(([x, z]) => {
    let best = Infinity;
    for (const [u, v] of lit) {
      const d = (u - x) * (u - x) + (v - z) * (v - z);
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  });
}

/** 从 sky.ts 那片天算出星图（建场景时调一次） */
interface Dir3 {
  x: number;
  y: number;
  z: number;
}
const t3 = (v: Dir3): V3 => [v.x, v.y, v.z];
export function chartOfSky(sky: { pole: Dir3; guest: Dir3; figures: readonly { name: string | null; stars: readonly Dir3[]; links: readonly (readonly number[])[]; color: number }[] }): Chart {
  return chartFromDirs({
    pole: t3(sky.pole),
    figures: sky.figures.map((f) => ({ name: f.name, stars: f.stars.map(t3), links: f.links, color: f.color })),
    guest: t3(sky.guest),
  });
}
