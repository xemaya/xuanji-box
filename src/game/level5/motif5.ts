import type { Pic } from './logic';

/**
 * 两面镜背上的画（2026-12-22 小改：铭文换成花鸟纹）。镜背、光影、玉上刻的都是这一份，所以花正、大小对的时候，光正好落进刻槽。
 *
 * 日（透光镜）= 一只长尾鸟落在枝头的样子，头在右上，两只爪子伸直了，长尾从左边垂下来兜一圈；月（昭明镜）= 一枝花，花头在右上，枝子绕回来。
 * 铜镜不透光，背上不是画，是一圈圈水纹（mirrors5.ts 的 rippleCast）。
 * 各只有一个「头」，不是一圈重复的小图案：转多少度也变不成反的，读不成「转歪了」。
 *
 * 坐标：极坐标 (θ, ρ)，θ 从正上方起、顺时针为正（度）；ρ = 1 是这幅画的铭带半径（世界长度 K × 走了几格）。
 */
type P3 = readonly [number, number, number];
export interface Motif {
  /** 实心的形 */
  solid: Path2D[];
  /** 形里面刻开的细线 [路径, 线宽] */
  cut: [Path2D, number][];
  /** 内外两道边线的半径：比大小用 */
  rims: readonly [number, number];
}

const D = Math.PI / 180;
const at = (th: number, r: number): [number, number] => [r * Math.sin(th * D), -r * Math.cos(th * D)];
const mix = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** 一条带子：中线过各点（θ, ρ, 半宽），两头照半宽收。给了 xy 就照直角坐标走 */
function ribbon(pts: readonly P3[], n = 14, xy?: readonly P3[]): Path2D {
  const line: [number, number, number][] = [];
  const src = xy ?? pts;
  for (let i = 0; i + 1 < src.length; i++) {
    const q = [src[Math.max(0, i - 1)], src[i], src[i + 1], src[Math.min(src.length - 1, i + 2)]];
    for (let k = i ? 1 : 0; k <= n; k++) {
      const v = [0, 1, 2].map((j) => mix(q[0][j], q[1][j], q[2][j], q[3][j], k / n));
      line.push([...(xy ? ([v[0], v[1]] as [number, number]) : at(v[0], v[1])), Math.max(0, v[2])]);
    }
  }
  const p = new Path2D();
  const side = (s: number, from: number, to: number, step: number) => {
    for (let i = from; i !== to; i += step) {
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(line.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      p.lineTo(line[i][0] + (s * line[i][2] * (b[1] - a[1])) / l, line[i][1] - (s * line[i][2] * (b[0] - a[0])) / l);
    }
  };
  side(1, 0, line.length, 1);
  side(-1, line.length - 1, -1, -1);
  p.closePath();
  return p;
}
const dot = (x: number, y: number, r: number) => {
  const p = new Path2D();
  p.arc(x, y, r, 0, Math.PI * 2);
  return p;
};
/** 一片尖叶（羽、叶）：从 a 到 b，弯 bend，最宽处半宽 w */
const leaf = (a: readonly [number, number], b: readonly [number, number], w: number, bend = 0): Path2D => {
  const [ax, ay] = at(...a);
  const [bx, by] = at(...b);
  const [dx, dy] = [bx - ax, by - ay];
  const l = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / l, dx / l];
  const c = (t: number, s: number): [number, number] => [ax + dx * t + nx * (bend * l + s * w), ay + dy * t + ny * (bend * l + s * w)];
  const p = new Path2D();
  p.moveTo(ax, ay);
  p.bezierCurveTo(...c(0.3, 1), ...c(0.7, 1), bx, by);
  p.bezierCurveTo(...c(0.7, -1), ...c(0.3, -1), ax, ay);
  p.closePath();
  return p;
};

/** 直角坐标的一条带子：[x, y, 半宽]，x 往右、y 往下，圆心在原点 */
const band = (pts: readonly P3[]): Path2D => ribbon([], 14, pts);

/** 鸟的两只爪子踩在哪儿（ρ 坐标，x 往右、y 往下）。盖里那根银枝照这个画（paint5.ts 的 perch） */
export const CLAWS: readonly (readonly [number, number])[] = [[0.03, -0.33], [0.27, -0.345]];

/**
 * 一只长尾的鸟，刚落到枝上：头朝右，胸挺着，翅还半张，两只脚伸直了踩下来；三根长翎从左边垂下去，绕着镜边兜一圈。
 * 当中空着给镜钮。
 */
function bird(): Motif {
  const solid: Path2D[] = [];
  const cut: [Path2D, number][] = [];
  const P = (x: number, y: number): [number, number] => [Math.atan2(x, -y) / D, Math.hypot(x, y)];
  const quill = (a: readonly [number, number], b: readonly [number, number], w: number, bend: number) => leaf(P(...a), P(...b), w, bend);
  const nick = (pts: readonly (readonly [number, number])[], w: number) => cut.push([band(pts.map(([x, y]) => [x, y, 0.001] as const)), w]);
  // 尾：三根长翎，梢上各一只眼
  const tails: P3[][] = [
    [[-0.3, -0.7, 0.045], [-0.56, -0.66, 0.05], [-0.8, -0.42, 0.056], [-0.9, 0.0, 0.056], [-0.76, 0.46, 0.052], [-0.42, 0.78, 0.048], [0.02, 0.9, 0.042], [0.46, 0.76, 0.034], [0.76, 0.42, 0.022]],
    [[-0.3, -0.74, 0.03], [-0.62, -0.78, 0.036], [-0.92, -0.5, 0.044], [-1.045, -0.06, 0.044], [-0.96, 0.36, 0.034]],
    [[-0.28, -0.66, 0.03], [-0.52, -0.54, 0.036], [-0.69, -0.28, 0.042], [-0.72, 0.06, 0.04], [-0.6, 0.38, 0.03]],
  ];
  for (const t of tails) {
    solid.push(band(t));
    const [x1, y1] = t[t.length - 1];
    const [x0, y0] = t[t.length - 2];
    const l = Math.hypot(x1 - x0, y1 - y0);
    const e: [number, number] = [x1 + ((x1 - x0) / l) * 0.06, y1 + ((y1 - y0) / l) * 0.06];
    solid.push(dot(...e, 0.092));
    cut.push([dot(...e, 0.052), 0.022]);
    cut.push([band(t.map(([x, y]) => [x, y, 0.001] as const)), 0.012]);
  }
  // 两只脚：腿、朝前三趾、朝后一趾，趾尖往下弯，扣着枝子
  for (const [i, [x, y]] of CLAWS.entries()) {
    solid.push(band([[x + 0.035 - i * 0.02, y - 0.24, 0.05], [x + 0.012, y - 0.12, 0.027], [x, y, 0.024]]));
    for (const [dx, dy] of [[0.1, 0.05], [0.055, 0.082], [-0.075, 0.06]]) solid.push(band([[x, y - 0.012, 0.022], [x + dx * 0.72, y + dy * 0.2, 0.021], [x + dx, y + dy, 0.006]]));
  }
  // 半张着的翅：肩上往后上方掠开五片长羽，底下压三片短的
  const wing = (root: readonly [number, number], tips: readonly (readonly [number, number, number])[], bend: number) =>
    tips.forEach(([x, y, w], i) => {
      solid.push(quill(root, [x, y], w, bend));
      if (!i) return;
      const [px, py] = tips[i - 1];
      const m = [(x + px) / 2, (y + py) / 2];
      nick([[root[0] + (m[0] - root[0]) * 0.3, root[1] + (m[1] - root[1]) * 0.3], [root[0] + (m[0] - root[0]) * 0.65, root[1] + (m[1] - root[1]) * 0.65 - 0.012], [m[0], m[1]]], 0.016);
    });
  wing([0.27, -0.82], [[0.1, -1.14, 0.056], [-0.09, -1.14, 0.06], [-0.27, -1.1, 0.06], [-0.44, -1.03, 0.058], [-0.58, -0.93, 0.052]], -0.08);
  // 身子：尾根 → 背 → 胸 → 颈 → 头 → 喙
  solid.push(band([[-0.42, -0.69, 0.02], [-0.26, -0.7, 0.085], [-0.02, -0.69, 0.155], [0.2, -0.69, 0.175], [0.36, -0.745, 0.128], [0.445, -0.83, 0.086], [0.52, -0.895, 0.092], [0.595, -0.9, 0.064], [0.65, -0.878, 0.026], [0.735, -0.825, 0]]));
  // 收着的里翅，盖在身上：三片
  for (const [i, [x, y]] of ([[-0.3, -0.76], [-0.27, -0.68], [-0.2, -0.61]] as const).entries()) nick([[0.24 - i * 0.02, -0.7 + i * 0.035], [0.02 - i * 0.02, -0.66 + i * 0.035], [x + 0.06, y + 0.02]], 0.016);
  nick([[0.24, -0.79], [0.29, -0.7], [0.2, -0.6]], 0.018);
  // 冠羽三根，往后飘
  for (const [x, y, w] of [[0.31, -1.09, 0.024], [0.24, -1.02, 0.021], [0.4, -1.105, 0.021]] as const) solid.push(quill([0.53, -0.945], [x, y], w, 0.16));
  // 眼、颈圈
  cut.push([dot(0.56, -0.912, 0.011), 0.022]);
  nick([[0.34, -0.865], [0.41, -0.805], [0.48, -0.75]], 0.016);
  return { solid, cut, rims: [0.24, 1.17] };
}

function sprig(): Motif {
  const solid: Path2D[] = [];
  const cut: [Path2D, number][] = [];
  // 枝：从尾梢绕回来，接到花头底下
  solid.push(ribbon([[-236, 0.86, 0.02], [-205, 0.92, 0.032], [-165, 0.78, 0.04], [-120, 0.84, 0.042], [-75, 0.74, 0.044], [-35, 0.84, 0.046], [0, 0.8, 0.046], [28, 0.8, 0.05]]));
  // 花头：五瓣，瓣尖一个小缺口，芯上一圈蕊
  const [cx, cy] = at(46, 0.78);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2 + 46 * D;
    const [ux, uy] = [Math.cos(a), Math.sin(a)];
    const p = new Path2D();
    const q = (r: number, s: number): [number, number] => [cx + ux * r - uy * s, cy + uy * r + ux * s];
    p.moveTo(...q(0.05, 0));
    p.bezierCurveTo(...q(0.1, 0.24), ...q(0.36, 0.27), ...q(0.4, 0.07));
    p.lineTo(...q(0.365, 0));
    p.lineTo(...q(0.4, -0.07));
    p.bezierCurveTo(...q(0.36, -0.27), ...q(0.1, -0.24), ...q(0.05, 0));
    p.closePath();
    solid.push(p);
    // 瓣和瓣之间刻开一道
    const b = a + Math.PI / 5;
    const s = new Path2D();
    s.moveTo(cx + Math.cos(b) * 0.12, cy + Math.sin(b) * 0.12);
    s.lineTo(cx + Math.cos(b) * 0.36, cy + Math.sin(b) * 0.36);
    cut.push([s, 0.026]);
    const v = new Path2D();
    v.moveTo(...q(0.15, 0));
    v.lineTo(...q(0.27, 0));
    cut.push([v, 0.016]);
  }
  solid.push(dot(cx, cy, 0.1));
  cut.push([dot(cx, cy, 0.085), 0.026]);
  // 叶：都顺着枝子往花头那边指，一里一外
  for (const [a, ra, b, rb, w, bend] of [
    [-222, 0.9, -196, 1.16, 0.085, 0.1],
    [-196, 0.88, -168, 0.5, 0.09, -0.12],
    [-160, 0.78, -132, 1.16, 0.1, 0.12],
    [-128, 0.82, -94, 0.44, 0.1, -0.12],
    [-100, 0.8, -72, 1.17, 0.1, 0.12],
    [-66, 0.76, -30, 0.42, 0.1, -0.12],
    [-42, 0.82, -16, 1.18, 0.1, 0.12],
  ] as const) {
    solid.push(leaf([a, ra], [b, rb], w, bend));
    const mid = new Path2D();
    const m0 = at(a, ra);
    const m1 = at(b, rb);
    const [dx, dy] = [m1[0] - m0[0], m1[1] - m0[1]];
    mid.moveTo(m0[0] + dx * 0.2, m0[1] + dy * 0.2);
    mid.quadraticCurveTo(m0[0] + dx * 0.5 - dy * bend, m0[1] + dy * 0.5 + dx * bend, m0[0] + dx * 0.84, m0[1] + dy * 0.84);
    cut.push([mid, 0.016]);
  }
  // 枝梢一个小骨朵
  solid.push(leaf([-228, 0.86], [-252, 0.8], 0.085, 0));
  return { solid, cut, rims: [0.33, 1.27] };
}

const made: Partial<Record<Pic, Motif>> = {};
export const motif = (pic: Pic): Motif => (made[pic] ??= pic === '日' ? bird() : sprig());

/**
 * 在 g 上画一幅（圆心在原点，ρ = 1 是 r 像素）。fill：形的颜色；rim：两道边线的颜色（空就不画）；cut：里面的细线刻不刻开。
 * 先画在单独一层上再叠过去：几片羽、几瓣花互相压着，半透明的颜色不会一层层加深，细线也只刻开这幅画自己。
 */
export function drawMotif(g: CanvasRenderingContext2D, pic: Pic, r: number, o: { fill: string; rim?: string; rimW?: number; cut?: boolean; grow?: number }): void {
  const m = motif(pic);
  const c = document.createElement('canvas');
  c.width = g.canvas.width;
  c.height = g.canvas.height;
  const l = c.getContext('2d')!;
  l.setTransform(g.getTransform());
  l.scale(r, r);
  l.lineJoin = l.lineCap = 'round';
  l.fillStyle = l.strokeStyle = '#000';
  for (const p of m.solid) {
    l.fill(p);
    if (o.grow) {
      l.lineWidth = o.grow;
      l.stroke(p);
    }
  }
  if (o.cut !== false) {
    l.globalCompositeOperation = 'destination-out';
    for (const [p, w] of m.cut) {
      l.lineWidth = w;
      l.stroke(p);
    }
  }
  // 上色
  l.globalCompositeOperation = 'source-in';
  l.setTransform(1, 0, 0, 1, 0, 0);
  l.fillStyle = o.fill;
  l.fillRect(0, 0, c.width, c.height);
  l.globalCompositeOperation = 'source-over';
  if (o.rim) {
    l.setTransform(g.getTransform());
    l.strokeStyle = o.rim;
    l.lineWidth = (o.rimW ?? 0.014) * r;
    for (const k of m.rims) {
      l.beginPath();
      l.arc(0, 0, k * r, 0, Math.PI * 2);
      l.stroke();
    }
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(c, 0, 0);
  g.restore();
}
