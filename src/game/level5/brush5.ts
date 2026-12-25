/**
 * 描金的笔。只碰 canvas：一条有起收、有轻重的线，和用这样的线搭出来的山、水、松、亭、云、花。
 * 画布是给 lac5.ts 烘贴图用的「金的分布」，不是最后的颜色：红 = 黄金，绿 = 赤金，蓝 = 银；数值是金有多厚，
 * 中间的数烘出来是撒的金粉。黑 = 没有金，后画的山先涂黑，把后头的线盖住。
 * 坐标用器物上的实际尺寸（一单位 = 一分米），y 朝下。
 */
export type G2 = CanvasRenderingContext2D;
export type XY = readonly [number, number];

export const gold = (a = 1) => `rgba(255,0,0,${a})`;
export const rose = (a = 1) => `rgba(0,255,0,${a})`;
export const silver = (a = 1) => `rgba(0,0,255,${a})`;
export const BARE = '#000';

export type Rnd = (lo?: number, hi?: number) => number;
export function dice(seed: number): Rnd {
  let s = seed >>> 0;
  return (lo = 0, hi = 1) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return lo + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (hi - lo);
  };
}

/** 过这几个点的一条顺滑的线，每隔 step 一个点 */
export function smooth(p: readonly XY[], step = 0.012): XY[] {
  if (p.length < 3) {
    const [a, b] = [p[0], p[p.length - 1]];
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as XY);
  }
  const out: XY[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

/** 粗细沿途怎么变 */
export type Press = (k: number) => number;
/** 起笔重、行笔匀、收笔尖 */
export const nail: Press = (k) => (k < 0.12 ? 0.75 + 0.25 * Math.sin((k / 0.12) * Math.PI) + 0.25 * (1 - k / 0.12) : 1 - 0.85 * ((k - 0.12) / 0.88) ** 1.6);
/** 两头尖、当中粗 */
export const leafy: Press = (k) => Math.sin(Math.PI * Math.min(1, Math.max(0, k))) ** 0.7;
/** 铁线：匀，两头略收 */
export const wire: Press = (k) => Math.min(1, 0.45 + 6 * Math.min(k, 1 - k));

/** 一笔 */
export function line(g: G2, pts: readonly XY[], w: number, col: string, press: Press = nail): void {
  const p = smooth(pts);
  const n = p.length - 1;
  const L: XY[] = [];
  const R: XY[] = [];
  for (let i = 0; i <= n; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(n, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const h = (w / 2) * Math.max(0.12, press(i / n));
    const nx = (-(b[1] - a[1]) / l) * h;
    const ny = ((b[0] - a[0]) / l) * h;
    L.push([p[i][0] + nx, p[i][1] + ny]);
    R.unshift([p[i][0] - nx, p[i][1] - ny]);
  }
  g.fillStyle = col;
  g.beginPath();
  for (const [x, y] of [...L, ...R]) g.lineTo(x, y);
  g.closePath();
  g.fill();
}

export function blot(g: G2, pts: readonly XY[], col: string | CanvasGradient): void {
  g.fillStyle = col;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.closePath();
  g.fill();
}
export function dot(g: G2, x: number, y: number, r: number, col: string, flat = 1, rot = 0): void {
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(x, y, r, r * flat, rot, 0, Math.PI * 2);
  g.fill();
}

// =====================================================================
//  山石
// =====================================================================

interface Hill {
  x: number;
  base: number;
  w: number;
  h: number;
  /** 峰偏在哪儿（-0.5..0.5） */
  lean?: number;
  /** 线粗 */
  ink?: number;
  /** 皴几笔 */
  hatch?: number;
  /** 撒金多厚 */
  dust?: number;
  col?: (a?: number) => string;
}

/** 一座峰的外廓：左脚 → 峰顶 → 右脚。两边是一层层鼓出来的石棱，不是锯齿 */
function crag(o: Hill, r: Rnd): XY[] {
  const { x, base, w, h, lean = 0 } = o;
  const top: XY = [x + lean * w, base - h];
  const side = (dir: -1 | 1): XY[] => {
    const foot: XY = [x + (dir * w) / 2, base];
    const n = 4 + Math.round(h * 2.2);
    const out: XY[] = [];
    for (let i = 1; i < n; i++) {
      const k = i / n;
      // 从峰顶往脚下走：先陡后缓
      const px = top[0] + (foot[0] - top[0]) * (k ** 1.22 * 0.62 + k * 0.38);
      const py = top[1] + (foot[1] - top[1]) * (0.12 + 0.88 * k) ** 0.92;
      const bulge = (i % 2 ? 1 : -0.35) * w * 0.045 * (0.6 + r());
      out.push([px + dir * bulge, py - Math.abs(bulge) * 0.3 + r(-1, 1) * h * 0.012]);
    }
    return [...out, foot];
  };
  return [...side(-1).reverse(), [top[0] - w * 0.03, top[1] + h * 0.018], top, [top[0] + w * 0.035, top[1] + h * 0.026], ...side(1)];
}

/** 一座峰：涂黑、沿棱撒金、勾廓、顺着石势皴 */
export function peak(g: G2, o: Hill, r: Rnd): void {
  const col = o.col ?? gold;
  const out = smooth(crag(o, r));
  const { base, h, w, x } = o;
  blot(g, [...out, [x + w / 2, base + 0.02], [x - w / 2, base + 0.02]], BARE);
  const dust = o.dust ?? 0.5;
  g.save();
  g.beginPath();
  for (const [px, py] of out) g.lineTo(px, py);
  g.closePath();
  g.clip();
  // 棱上金厚，往里、往下渐渐化开
  for (let i = 0; i < 16; i++) {
    const wd = w * (0.02 + i * 0.026);
    g.strokeStyle = col(dust * 0.085);
    g.lineWidth = wd * 2;
    g.lineJoin = 'round';
    g.beginPath();
    for (const [px, py] of out) g.lineTo(px, py + wd * 0.18);
    g.stroke();
  }
  // 脚下留白：云气
  const fog = g.createLinearGradient(0, base - h * 0.34, 0, base);
  fog.addColorStop(0, 'rgba(0,0,0,0)');
  fog.addColorStop(1, 'rgba(0,0,0,0.96)');
  g.fillStyle = fog;
  g.fillRect(x - w, base - h * 0.34, w * 2, h * 0.36);
  // 皴：从棱上起，顺坡往下披
  const ink = o.ink ?? 0.014;
  const n = o.hatch ?? 12;
  const top = out.reduce((m, p) => (p[1] < m[1] ? p : m));
  for (let i = 0; i < n; i++) {
    const p = out[Math.round((0.12 + (0.76 * (i + r(0.2, 0.8))) / n) * (out.length - 1))];
    const dir = Math.sign(p[0] - top[0]) || 1;
    const len = h * r(0.16, 0.36) * (0.6 + 0.4 * (1 - (p[1] - top[1]) / h));
    const sx = p[0] - dir * w * 0.012;
    const sy = p[1] + h * 0.02;
    const run = dir * len * r(0.1, 0.42);
    for (let k = 0; k < 3; k++) {
      const d = k * w * 0.02;
      line(g, [[sx - dir * d, sy + d * 1.4], [sx - dir * d + run * 0.35, sy + d * 1.4 + len * 0.42], [sx - dir * d + run, sy + d * 1.4 + len * (1 - k * 0.22)]], ink * (0.72 - k * 0.14), col(0.95 - k * 0.12));
    }
  }
  g.restore();
  line(g, out, ink * 1.75, col(), (k) => 0.62 + 0.38 * Math.sin(k * 23 + x * 7) * Math.sin(k * 7) + 0.1);
  // 苔点：棱上三五成攒
  for (let i = 0; i < 5; i++) {
    const p = out[Math.round(r(0.2, 0.8) * (out.length - 1))];
    for (let k = 0; k < 4; k++) dot(g, p[0] + r(-1, 1) * 0.022, p[1] - 0.012 + r(-1, 1) * 0.012, ink * r(0.5, 0.95), col(), 0.7, r(0, 3));
  }
}

/** 一脉山：后头几座高的，前头几座矮的压着脚 */
export function range(g: G2, x0: number, x1: number, base: number, h: number, seed: number, o: Partial<Hill> = {}): void {
  const r = dice(seed);
  const n = Math.max(2, Math.round((x1 - x0) / (h * 0.62)));
  const list: Hill[] = [];
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const hh = h * (0.62 + 0.38 * Math.sin(k * Math.PI + r(-0.4, 0.4))) * r(0.82, 1.06);
    list.push({ x: x0 + (x1 - x0) * k + r(-0.1, 0.1) * h, base: base - r(0, 0.08) * h, w: hh * r(0.86, 1.16), h: hh, lean: r(-0.16, 0.16), ...o });
  }
  for (let i = 0; i < n + 1; i++) {
    const hh = h * r(0.24, 0.42);
    list.push({ x: x0 + ((x1 - x0) * i) / n + r(-0.08, 0.08) * h, base: base + 0.01, w: hh * r(1.5, 2.1), h: hh, lean: r(-0.2, 0.2), ...o, hatch: 8 });
  }
  list.sort((a, b) => a.base - b.base || b.h - a.h);
  for (const p of list) peak(g, p, r);
}

/** 远山：只有一道淡淡的廓和一抹金粉 */
export function far(g: G2, x0: number, x1: number, base: number, h: number, seed: number, col = rose): void {
  const r = dice(seed);
  const n = Math.max(4, Math.round((x1 - x0) / (h * 0.55)));
  const pts: XY[] = [];
  for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, base - h * (i % 2 ? r(0.62, 1) : r(0.18, 0.5)) * Math.sin((Math.PI * i) / n)]);
  const p = smooth(pts);
  const gr = g.createLinearGradient(0, base - h, 0, base);
  gr.addColorStop(0, col(0.5));
  gr.addColorStop(1, col(0));
  blot(g, [...p, [x1, base], [x0, base]], BARE);
  blot(g, [...p, [x1, base], [x0, base]], gr);
  line(g, p, 0.011, col(0.9), (k) => 0.5 + 0.5 * Math.sin(k * 19) ** 2);
}

/** 近处的坡石 */
export function rocks(g: G2, x0: number, x1: number, base: number, h: number, seed: number): void {
  const r = dice(seed);
  const n = Math.max(2, Math.round((x1 - x0) / (h * 0.9)));
  for (let i = 0; i < n; i++) {
    const hh = h * r(0.5, 1);
    peak(g, { x: x0 + ((x1 - x0) * (i + r(0.2, 0.8))) / n, base, w: hh * r(1.5, 2.3), h: hh, lean: r(-0.25, 0.25), hatch: 9, dust: 0.75, ink: 0.015 }, r);
  }
}

// =====================================================================
//  树
// =====================================================================

/** 一簇松针：半圆里撒开十几根，根根有尖 */
function needles(g: G2, x: number, y: number, s: number, a: number, r: Rnd, col: string): void {
  const n = 15;
  dot(g, x, y - s * 0.1, s * 0.62, 'rgba(0,0,0,0.75)', 0.6);
  for (let i = 0; i < n; i++) {
    const t = a + ((i / (n - 1)) * 2 - 1) * 1.45;
    const l = s * r(0.82, 1.05) * (0.78 + 0.22 * Math.cos(t - a));
    line(g, [[x, y], [x + Math.sin(t) * l * 0.55, y - Math.cos(t) * l * 0.5], [x + Math.sin(t) * l, y - Math.cos(t) * l * 0.86]], s * 0.085, col, (k) => 1 - 0.8 * k);
  }
}

/** 一株松。trunk 从根到梢的几个点；枝往两边伸，枝头一攒攒的针 */
export function pine(g: G2, trunk: XY[], s: number, seed: number): void {
  const r = dice(seed);
  const p = smooth(trunk, 0.02);
  const n = p.length - 1;
  const boughs: [XY, number, number][] = [];
  for (let i = 0; i < 7; i++) {
    const k = 0.34 + (i / 7) * 0.62;
    const at = p[Math.round(k * n)];
    const dir = i % 2 ? 1 : -1;
    boughs.push([at, dir, s * (1.5 - 1.05 * ((k - 0.34) / 0.62)) * r(0.8, 1.15)]);
  }
  const tufts: [number, number, number][] = [];
  for (const [at, dir, len] of boughs) {
    const end: XY = [at[0] + dir * len, at[1] - len * r(0.02, 0.24)];
    const mid: XY = [at[0] + dir * len * 0.5, at[1] - len * r(-0.02, 0.2)];
    line(g, [at, mid, end], s * 0.1, gold(), nail);
    for (let i = 0; i < 4; i++) {
      const k = 0.35 + i * 0.22;
      tufts.push([at[0] + dir * len * k, at[1] - len * 0.13 * k - s * 0.05 * (i % 2), s * r(0.36, 0.46)]);
    }
  }
  // 干：两道廓夹着黑，里头几片鳞
  line(g, trunk, s * 0.34, gold(), (k) => 1.05 - 0.75 * k);
  line(g, trunk, s * 0.24, BARE, (k) => 1.05 - 0.8 * k);
  for (let i = 2; i < n * 0.8; i += 3) {
    const [x, y] = p[i];
    const w = s * 0.09 * (1.05 - (0.75 * i) / n);
    line(g, [[x - w, y], [x, y + w * 0.7], [x + w, y - w * 0.1]], s * 0.022, gold(0.95), leafy);
  }
  tufts.push([p[n][0], p[n][1], s * 0.42], [p[n][0] - s * 0.3, p[n][1] + s * 0.16, s * 0.36], [p[n][0] + s * 0.28, p[n][1] + s * 0.12, s * 0.36]);
  tufts.sort((a, b) => a[1] - b[1]);
  tufts.forEach(([x, y, q], i) => needles(g, x, y, q, r(-0.12, 0.12), r, i % 4 === 3 ? rose() : gold()));
}

/** 杂树：几笔枝，一攒攒叶点 */
export function grove(g: G2, x: number, y: number, s: number, seed: number): void {
  const r = dice(seed);
  for (let i = 0; i < 3; i++) {
    const a = (i - 1) * 0.42 + r(-0.1, 0.1);
    const top: XY = [x + Math.sin(a) * s, y - Math.cos(a) * s * r(0.8, 1.1)];
    line(g, [[x + (i - 1) * s * 0.05, y], [(x + top[0]) / 2 + s * 0.04, (y + top[1]) / 2], top], s * 0.075, gold(), nail);
    for (let k = 0; k < 13; k++) {
      const q = r(0, 6.28);
      const d = s * 0.32 * Math.sqrt(r());
      dot(g, top[0] + Math.cos(q) * d * 1.25, top[1] + s * 0.08 + Math.sin(q) * d * 0.8, s * r(0.045, 0.08), k % 5 ? gold() : rose(), 0.62, q);
    }
  }
}

/** 垂柳 */
export function willow(g: G2, x: number, y: number, s: number, seed: number): void {
  const r = dice(seed);
  const top: XY = [x + s * 0.18, y - s];
  line(g, [[x, y], [x + s * 0.02, y - s * 0.45], top], s * 0.12, gold(), (k) => 1 - 0.55 * k);
  line(g, [[x, y], [x + s * 0.02, y - s * 0.45], top], s * 0.06, BARE, (k) => 1 - 0.55 * k);
  for (let i = 0; i < 17; i++) {
    const a = -1.35 + (i / 16) * 2.7;
    const h: XY = [top[0] + Math.sin(a) * s * 0.42, top[1] - Math.cos(a) * s * 0.2 + s * 0.05];
    const drop = s * r(0.36, 0.74);
    line(g, [top, h, [h[0] + Math.sign(a) * s * 0.07, h[1] + drop * 0.5], [h[0] + Math.sign(a) * s * 0.05, h[1] + drop]], s * 0.018, gold(0.9), (k) => 1 - 0.6 * k);
    for (let k = 0; k < 7; k++) {
      const t = (k + 1) / 8;
      dot(g, h[0] + Math.sign(a) * s * 0.06 + r(-1, 1) * 0.008, h[1] + drop * t, s * 0.02, i % 4 ? gold() : rose(), 0.36, 1.2 * Math.sign(a));
    }
  }
}

// =====================================================================
//  屋、桥、船、水、云、鸟
// =====================================================================

/** 一间水榭：歇山顶，翘角，四柱，一道栏杆 */
export function pavilion(g: G2, x: number, y: number, s: number): void {
  const w = s * 0.62;
  const eave = y - s * 0.52;
  const top = y - s * 0.94;
  blot(g, [[x - w * 1.2, eave + s * 0.02], [x - w * 0.42, top], [x + w * 0.42, top], [x + w * 1.2, eave + s * 0.02], [x + w * 0.82, y], [x - w * 0.82, y]], BARE);
  const roof: XY[] = [[x - w * 1.26, eave - s * 0.08], [x - w * 0.95, eave - s * 0.05], [x - w * 0.62, top + s * 0.17], [x - w * 0.42, top]];
  const flip = (p: XY[]): XY[] => p.map(([a, b]) => [2 * x - a, b]);
  blot(g, [...smooth(roof), ...smooth(flip(roof)).reverse()], gold(0.42));
  for (let i = 1; i < 14; i++) {
    const k = i / 14;
    line(g, [[x - w * 0.42 + w * 0.84 * k, top + s * 0.02], [x - w * 1.02 + w * 2.04 * k, eave - s * 0.02]], s * 0.018, gold(), wire);
  }
  line(g, roof, s * 0.05, gold(), wire);
  line(g, flip(roof), s * 0.05, gold(), wire);
  line(g, [[x - w * 0.46, top], [x + w * 0.46, top]], s * 0.06, gold(), wire);
  line(g, [[x - w * 1.24, eave - s * 0.06], [x - w * 0.8, eave], [x, eave + s * 0.015], [x + w * 0.8, eave], [x + w * 1.24, eave - s * 0.06]], s * 0.045, gold(), wire);
  for (const k of [-0.8, -0.32, 0.32, 0.8]) line(g, [[x + w * k, eave], [x + w * k, y]], s * 0.038, gold(), wire);
  line(g, [[x - w * 0.8, eave + s * 0.09], [x + w * 0.8, eave + s * 0.09]], s * 0.022, gold(), wire);
  line(g, [[x - w * 1.0, y], [x + w * 1.0, y]], s * 0.055, gold(), wire);
  line(g, [[x - w * 0.8, y - s * 0.15], [x + w * 0.8, y - s * 0.15]], s * 0.024, gold(), wire);
  for (let i = 1; i < 10; i++) line(g, [[x - w * 0.8 + w * 0.16 * i, y - s * 0.15], [x - w * 0.8 + w * 0.16 * i, y]], s * 0.014, gold(), wire);
}

/** 平桥、拱桥 */
export function bridge(g: G2, x0: number, x1: number, y: number, h: number): void {
  const m = (x0 + x1) / 2;
  for (const d of [0, 0.045]) line(g, [[x0, y + d], [m, y - h + d], [x1, y + d]], 0.018, gold(), wire);
  for (let i = 1; i < 9; i++) {
    const k = i / 9;
    const yy = y - h * (1 - (2 * k - 1) ** 2);
    line(g, [[x0 + (x1 - x0) * k, yy], [x0 + (x1 - x0) * k, yy - 0.055]], 0.011, gold(), wire);
  }
  line(g, [[x0 + 0.03, y - 0.05], [m, y - h - 0.055], [x1 - 0.03, y - 0.05]], 0.01, gold(), wire);
}

/** 一叶小舟，篷下坐着人 */
export function boat(g: G2, x: number, y: number, s: number, dir = 1): void {
  const X = (v: number) => x + v * s * dir;
  blot(g, smooth([[X(-0.6), y - s * 0.07], [X(-0.3), y + s * 0.07], [X(0.3), y + s * 0.07], [X(0.68), y - s * 0.12]]), BARE);
  line(g, [[X(-0.62), y - s * 0.09], [X(-0.32), y + s * 0.06], [X(0.3), y + s * 0.06], [X(0.7), y - s * 0.14]], s * 0.06, gold(), leafy);
  line(g, [[X(-0.56), y - s * 0.07], [X(0), y - s * 0.005], [X(0.62), y - s * 0.1]], s * 0.03, gold(), wire);
  blot(g, smooth([[X(-0.3), y - s * 0.02], [X(-0.24), y - s * 0.24], [X(0.08), y - s * 0.25], [X(0.16), y - s * 0.02]]), gold(0.6));
  line(g, [[X(-0.3), y - s * 0.02], [X(-0.24), y - s * 0.24], [X(0.08), y - s * 0.25], [X(0.16), y - s * 0.02]], s * 0.03, gold(), wire);
  // 船头一个撑篙的人
  line(g, [[X(0.36), y - s * 0.04], [X(0.35), y - s * 0.22], [X(0.38), y - s * 0.3]], s * 0.075, gold(), leafy);
  dot(g, X(0.385), y - s * 0.335, s * 0.034, gold());
  line(g, [[X(0.56), y - s * 0.62], [X(0.4), y - s * 0.2], [X(0.27), y + s * 0.2]], s * 0.018, gold(), wire);
}

/** 水：一段段平着的细波 */
export function water(g: G2, x0: number, x1: number, y0: number, y1: number, seed: number, dense = 1): void {
  const r = dice(seed);
  const rows = Math.max(2, Math.round((y1 - y0) / 0.034));
  for (let i = 0; i < rows; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / rows;
    const near = i / rows;
    let x = x0 + r(0, 0.4);
    while (x < x1 - 0.06) {
      const len = r(0.1, 0.34) * (0.7 + near);
      if (r() < 0.55 * dense) {
        const e = Math.min(x1, x + len);
        const m = (x + e) / 2;
        const a = 0.006 + 0.007 * near;
        line(g, [[x, y], [(x + m) / 2, y - a], [m, y], [(m + e) / 2, y + a * 0.7], [e, y]], 0.0085 + 0.004 * near, gold(0.55 + 0.35 * near), leafy);
      }
      x += len + r(0.04, 0.22);
    }
  }
}

/** 一朵如意云，后头拖一条尾巴。dir：云头朝哪边 */
export function cloud(g: G2, x: number, y: number, s: number, dir = 1, col = gold): void {
  const X = (v: number) => x + v * s * dir;
  const Y = (v: number) => y + v * s;
  const body: XY[] = [[X(-1.5), Y(0.1)], [X(-0.9), Y(0.02)], [X(-0.62), Y(-0.16)], [X(-0.5), Y(-0.42)], [X(-0.16), Y(-0.46)], [X(-0.02), Y(-0.66)], [X(0.32), Y(-0.62)], [X(0.42), Y(-0.36)], [X(0.72), Y(-0.34)], [X(0.8), Y(-0.04)], [X(0.52), Y(0.12)], [X(0), Y(0.14)], [X(-0.7), Y(0.16)]];
  blot(g, smooth([...body, body[0]]), BARE);
  blot(g, smooth([...body, body[0]]), col(0.2));
  const w = s * 0.075;
  // 三个卷
  const curl = (cx: number, cy: number, q: number, a0: number, turn: number) => {
    const p: XY[] = [];
    for (let i = 0; i <= 14; i++) {
      const k = i / 14;
      const a = a0 + turn * k;
      const d = q * (1 - 0.82 * k);
      p.push([X(cx + Math.cos(a) * d), Y(cy + Math.sin(a) * d)]);
    }
    return p;
  };
  line(g, [[X(-1.6), Y(0.1)], [X(-0.95), Y(0.03)], [X(-0.64), Y(-0.12)], ...curl(-0.3, -0.24, 0.27, Math.PI * 0.95, 5.6)], w, col(), (k) => 0.45 + 0.55 * Math.sin(Math.PI * k ** 0.7));
  line(g, curl(0.16, -0.36, 0.32, Math.PI * 1.05, 5.7), w, col(), (k) => 1 - 0.7 * k);
  line(g, curl(0.56, -0.12, 0.27, Math.PI * 1.35, 5.4), w, col(), (k) => 1 - 0.7 * k);
  line(g, [[X(0.66), Y(0.12)], [X(0.1), Y(0.12)], [X(-0.5), Y(0.17)], [X(-1.35), Y(0.24)]], w * 0.8, col(), nail);
  line(g, [[X(0.1), Y(0.02)], [X(-0.3), Y(0.07)], [X(-0.9), Y(0.13)]], w * 0.5, col(0.9), nail);
}

/** 一只鹤：颈往前伸，翅张开 */
export function crane(g: G2, x: number, y: number, s: number, dir = 1, tilt = 0): void {
  g.save();
  g.translate(x, y);
  g.rotate(tilt * dir);
  g.scale(s * dir, s);
  const P = (p: XY[], w: number, col = gold(), press: Press = nail) => line(g, p, w, col, press);
  // 远翅往前上扬，近翅往后上扬：前缘一道，后头一根根翎，翎尖染赤金
  for (const far of [1, 0] as const) {
    const lead: XY[] = far ? [[0.1, -0.05], [0.3, -0.26], [0.36, -0.52], [0.3, -0.8]] : [[0.0, -0.04], [0.06, -0.36], [-0.1, -0.66], [-0.34, -0.86]];
    const L = smooth(lead, 0.02);
    for (let i = 2; i < 17; i++) {
      const k = i / 17;
      const a = L[Math.round(k * (L.length - 1))];
      const len = (far ? 0.34 : 0.46) - 0.2 * k;
      const t = far ? 2.7 + 0.9 * k : 2.55 + 0.95 * k;
      const end: XY = [a[0] + Math.cos(t) * len, a[1] + Math.sin(t) * len];
      P([a, [(a[0] + end[0]) / 2, (a[1] + end[1]) / 2 + 0.03], end], far ? 0.036 : 0.044, k > 0.6 ? rose() : gold(far ? 0.72 : 1), leafy);
    }
    P(lead, 0.05, gold(), wire);
  }
  blot(g, smooth([[0.16, -0.05], [0.02, -0.1], [-0.2, -0.05], [-0.3, 0.02], [-0.1, 0.07], [0.1, 0.05], [0.16, -0.05]]), gold());
  P([[0.12, -0.03], [0.3, -0.09], [0.42, -0.02], [0.56, -0.08]], 0.05, gold(), (k) => 1 - 0.45 * k);
  dot(g, 0.57, -0.085, 0.034, rose());
  P([[0.58, -0.085], [0.76, -0.06]], 0.024, gold(), nail);
  P([[-0.24, 0.02], [-0.5, 0.06], [-0.82, 0.04]], 0.018, gold(), wire);
  P([[-0.24, 0.035], [-0.5, 0.09], [-0.8, 0.1]], 0.018, gold(), wire);
  g.restore();
}

/** 一行雁 */
export function geese(g: G2, x: number, y: number, s: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const px = x + i * s * 1.5;
    const py = y + Math.abs(i - 1.4) * s * 0.55;
    line(g, [[px - s * 0.5, py - s * 0.2], [px - s * 0.18, py - s * 0.22], [px, py]], s * 0.13, gold(), leafy);
    line(g, [[px, py], [px + s * 0.2, py - s * 0.2], [px + s * 0.52, py - s * 0.12]], s * 0.13, gold(), leafy);
  }
}

// =====================================================================
//  花
// =====================================================================

/** 五瓣梅 */
export function plum(g: G2, x: number, y: number, s: number, rot: number, col = gold): void {
  for (let i = 0; i < 5; i++) {
    const a = rot + (i / 5) * Math.PI * 2;
    dot(g, x + Math.cos(a) * s * 0.56, y + Math.sin(a) * s * 0.56, s * 0.46, BARE);
    dot(g, x + Math.cos(a) * s * 0.56, y + Math.sin(a) * s * 0.56, s * 0.42, col(0.96));
    line(g, [[x, y], [x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.5]], s * 0.07, 'rgba(0,0,0,0.8)', nail);
  }
  dot(g, x, y, s * 0.17, BARE);
  dot(g, x, y, s * 0.1, rose());
}

/** 一枝梅：老干斜出，枝上有花有苞 */
export function plumBranch(g: G2, x0: number, x1: number, y0: number, h: number, seed: number, col = gold): void {
  const r = dice(seed);
  const d = Math.sign(x1 - x0);
  const len = Math.abs(x1 - x0);
  const main: XY[] = [];
  for (let i = 0; i <= 7; i++) main.push([x0 + (d * len * i) / 7, y0 - h * 0.5 * Math.sin((i / 7) * 2.6) + (i % 2 ? 1 : -1) * h * 0.09]);
  line(g, main, h * 0.17, col(), (k) => 1 - 0.8 * k);
  line(g, main, h * 0.07, BARE, (k) => (k < 0.5 ? 1 - 2 * k : 0));
  const p = smooth(main, 0.02);
  const at: [number, number, number][] = [];
  for (let i = 1; i < 13; i++) {
    const a = p[Math.round((i / 13) * (p.length - 1))];
    const up = i % 2 ? -1 : 1;
    const l = h * r(0.32, 0.62);
    const e: XY = [a[0] + d * l * r(0.5, 1), a[1] + up * l * r(0.5, 0.8)];
    line(g, [a, [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2 - up * l * 0.1], e], h * 0.05, col(), nail);
    at.push([e[0], e[1], h * r(0.1, 0.15)], [(a[0] + e[0]) / 2 + r(-1, 1) * h * 0.06, (a[1] + e[1]) / 2, h * r(0.05, 0.12)]);
  }
  for (const [x, y, s] of at) {
    if (s < h * 0.085) {
      dot(g, x, y, s * 0.75, col());
      dot(g, x - s * 0.3, y + s * 0.5, s * 0.34, rose());
    } else plum(g, x, y, s, r(0, 6), col);
  }
}

/** 一丛兰：长叶交错，两三朵花 */
export function orchid(g: G2, x: number, y: number, s: number, seed: number, dir = 1): void {
  const r = dice(seed);
  for (let i = 0; i < 11; i++) {
    const a = -1.25 + (i / 10) * 2.6 + r(-0.12, 0.12);
    const l = s * r(1.1, 2.3);
    line(g, [[x + r(-1, 1) * s * 0.06, y], [x + dir * Math.sin(a) * l * 0.5, y - Math.cos(a) * l * 0.42 - s * 0.2], [x + dir * Math.sin(a) * l, y - Math.cos(a) * l * 0.38 + (Math.abs(a) > 0.7 ? s * 0.12 : 0)]], s * 0.085, i % 4 === 1 ? rose() : gold(), leafy);
  }
  for (const [fx, fy] of [[0.55, -0.82], [-0.34, -0.7], [1.25, -0.66]] as const) {
    const X = x + dir * fx * s;
    const Y = y + fy * s;
    line(g, [[x, y], [x + (X - x) * 0.6, y + (Y - y) * 0.5], [X, Y]], s * 0.03, gold(), wire);
    for (const a of [-1.9, -0.9, 0.1, 1.0, 2.3]) line(g, [[X, Y], [X + Math.cos(a) * s * 0.13, Y + Math.sin(a) * s * 0.11], [X + Math.cos(a) * s * 0.27, Y + Math.sin(a) * s * 0.17]], s * 0.085, gold(), leafy);
    dot(g, X, Y, s * 0.045, rose());
  }
}

/** 几竿竹 */
export function bamboo(g: G2, x0: number, x1: number, y: number, h: number, seed: number): void {
  const r = dice(seed);
  const leaf = (x: number, y: number, a: number, l: number, c: string) => line(g, [[x, y], [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5], [x + Math.cos(a) * l, y + Math.sin(a) * l]], l * 0.2, c, (k) => Math.sin(Math.PI * (0.08 + 0.92 * k)) ** 0.8);
  // 横着的一枝，节节有叶
  const pts: XY[] = [];
  for (let i = 0; i <= 5; i++) pts.push([x0 + ((x1 - x0) * i) / 5, y + Math.sin(i * 1.1) * h * 0.12]);
  const p = smooth(pts, 0.02);
  for (let i = 0; i < 15; i++) {
    const a = p[Math.round((i / 15) * (p.length - 1))];
    const b = p[Math.round(((i + 1) / 15) * (p.length - 1))];
    const w = h * 0.09 * (1 - 0.6 * (i / 15));
    line(g, [a, [b[0] - (b[0] - a[0]) * 0.07, b[1]]], w, gold(), wire);
    if (i % 1 === 0) {
      const up = i % 2 ? -1 : 1;
      const s = Math.sign(x1 - x0);
      const e: XY = [b[0] + s * h * 0.14, b[1] + up * h * 0.13];
      line(g, [b, e], h * 0.028, gold(), nail);
      for (let k = 0; k < 4; k++) leaf(e[0], e[1], (s > 0 ? 0 : Math.PI) + up * s * (0.15 + k * 0.33) + r(-0.1, 0.1), h * r(0.2, 0.3), k === 2 ? rose() : gold());
    }
  }
}

/** 缠枝莲：一条波浪的藤，波谷里开花，两边卷叶 */
export function scroll(g: G2, w: number, h: number, x0: number, y0: number, n: number, col = gold): void {
  const step = w / n;
  const A = h * 0.24;
  const wave = (k: number): XY => [x0 + k * w, y0 + h / 2 + Math.sin(k * n * Math.PI) * A];
  line(g, Array.from({ length: n * 6 + 1 }, (_, i) => wave(i / (n * 6))), h * 0.05, col(), () => 1);
  const leaf = (x: number, y: number, a: number, l: number, hook: number) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const q = (u: number, v: number): XY => [x + (u * c - v * s) * l, y + (u * s + v * c) * l];
    blot(g, smooth([q(0, 0), q(0.35, -0.24 * hook), q(0.75, -0.2 * hook), q(1, 0.16 * hook), q(0.68, 0.06 * hook), q(0.36, 0.1 * hook), q(0, 0)]), col());
    line(g, [q(0.1, 0), q(0.5, -0.07 * hook), q(0.86, 0)], l * 0.05, BARE, nail);
  };
  for (let i = 0; i < n; i++) {
    const cx = x0 + (i + 0.5) * step;
    const up = i % 2 ? 1 : -1;
    const cy = y0 + h / 2 - up * -A * 0.42;
    const s = h * 0.27;
    // 莲：三层瓣
    for (const [m, q, c] of [[7, 1, col], [5, 0.72, rose], [3, 0.42, col]] as const)
      for (let k = 0; k < m; k++) {
        const a = -Math.PI / 2 + ((k / (m - 1)) * 2 - 1) * (1.95 - 0.35 * (1 - q)) + (up > 0 ? 0 : Math.PI);
        const l = s * (0.72 + 0.5 * q);
        const tip: XY = [cx + Math.cos(a) * l, cy + Math.sin(a) * l];
        const nx = -Math.sin(a) * s * 0.2;
        const ny = Math.cos(a) * s * 0.2;
        const petal = smooth([[cx, cy], [cx + Math.cos(a) * l * 0.55 + nx, cy + Math.sin(a) * l * 0.55 + ny], tip, [cx + Math.cos(a) * l * 0.55 - nx, cy + Math.sin(a) * l * 0.55 - ny], [cx, cy]]);
        blot(g, petal.map(([x, y]) => [x + (x - cx) * 0.06, y + (y - cy) * 0.06] as XY), BARE);
        blot(g, petal, c(0.95));
      }
    dot(g, cx, cy, s * 0.16, BARE);
    dot(g, cx, cy, s * 0.1, col());
    const e = wave((i + 0.08) / n);
    const f = wave((i + 0.92) / n);
    for (const m of [-1, 1]) {
      const t = wave((i + 0.5 + m * 0.23) / n);
      const c: XY = [t[0] - m * step * 0.02, t[1] + up * h * 0.2];
      line(g, [t, [t[0] + m * step * 0.05, t[1] + up * h * 0.13], [c[0] + m * step * 0.03, c[1] + up * h * 0.05], [c[0] - m * step * 0.035, c[1] + up * h * 0.03], [c[0] - m * step * 0.02, c[1] - up * h * 0.03]], h * 0.034, col(), nail);
      dot(g, c[0] - m * step * 0.012, c[1] - up * h * 0.012, h * 0.028, rose());
    }
    leaf(e[0], e[1], up * -0.9, h * 0.32, up);
    leaf(f[0], f[1], Math.PI + up * 0.9, h * 0.32, -up);
    leaf(e[0] + step * 0.05, e[1], up * 1.25, h * 0.24, -up);
    leaf(f[0] - step * 0.05, f[1], Math.PI - up * 1.25, h * 0.24, up);
  }
}

/** 回纹：一方一方的「回」连成一条 */
export function fret(g: G2, x: number, y: number, len: number, h: number, w: number, col = gold): void {
  const n = Math.max(1, Math.round(len / (h * 1.12)));
  const s = len / n;
  g.strokeStyle = col();
  g.lineWidth = w;
  g.lineJoin = 'miter';
  g.lineCap = 'butt';
  for (let i = 0; i < n; i++) {
    const X = (k: number) => x + i * s + k * s;
    const Y = (k: number) => y + k * h;
    g.beginPath();
    g.moveTo(X(0), Y(1));
    g.lineTo(X(0.1), Y(1));
    g.lineTo(X(0.1), Y(0.06));
    g.lineTo(X(0.88), Y(0.06));
    g.lineTo(X(0.88), Y(0.76));
    g.lineTo(X(0.32), Y(0.76));
    g.lineTo(X(0.32), Y(0.32));
    g.lineTo(X(0.66), Y(0.32));
    g.lineTo(X(0.66), Y(0.54));
    g.lineTo(X(0.5), Y(0.54));
    g.moveTo(X(0.1), Y(1));
    g.lineTo(X(1), Y(1));
    g.stroke();
  }
}

/** 一道框：外粗里细两条线，四角一个卷 */
export function frame(g: G2, w: number, h: number, m: number, t: number): void {
  g.strokeStyle = gold();
  g.lineWidth = t;
  g.strokeRect(m, m, w - m * 2, h - m * 2);
  g.lineWidth = t * 0.42;
  const k = m + t * 2.4;
  g.strokeRect(k, k, w - k * 2, h - k * 2);
}

/** 画只画在框里头 */
export function within(g: G2, w: number, h: number, m: number, draw: () => void): void {
  g.save();
  g.beginPath();
  g.rect(m, m, w - m * 2, h - m * 2);
  g.clip();
  draw();
  g.restore();
}

/** 角上的如意头 */
export function corner(g: G2, x: number, y: number, s: number, sx: number, sy: number): void {
  g.save();
  g.translate(x, y);
  g.scale(s * sx, s * sy);
  line(g, [[0, 1.3], [0.04, 0.85], [0.3, 0.72], [0.5, 0.86], [0.42, 1.04], [0.28, 0.98]], 0.1, gold(), nail);
  line(g, [[1.3, 0], [0.85, 0.04], [0.72, 0.3], [0.86, 0.5], [1.04, 0.42], [0.98, 0.28]], 0.1, gold(), nail);
  line(g, [[0.08, 0.08], [0.34, 0.34], [0.52, 0.52]], 0.12, gold(), nail);
  dot(g, 0.56, 0.56, 0.1, rose());
  g.restore();
}
