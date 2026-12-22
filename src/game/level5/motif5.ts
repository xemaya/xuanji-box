import type { Pic } from './logic';

/**
 * 两面镜背上的画（2026-12-22 小改：铭文换成花鸟纹）。镜背、光影、玉上刻的都是这一份，所以花正、大小对的时候，光正好落进刻槽。
 *
 * 日（透光镜）= 一只飞鸟顺时针绕一圈，头在右上，长尾拖满一圈；月（昭明镜）= 一枝花，花头在右上，枝子绕回来。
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

/** 一条带子：中线过各点（θ, ρ, 半宽），两头照半宽收 */
function ribbon(pts: readonly P3[], n = 14): Path2D {
  const line: [number, number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const q = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    for (let k = i ? 1 : 0; k <= n; k++) {
      const v = [0, 1, 2].map((j) => mix(q[0][j], q[1][j], q[2][j], q[3][j], k / n));
      line.push([...at(v[0], v[1]), Math.max(0, v[2])]);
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

function bird(): Motif {
  const solid: Path2D[] = [];
  const cut: [Path2D, number][] = [];
  // 身子：尾根 → 胸 → 颈 → 头 → 喙
  solid.push(ribbon([[-22, 0.9, 0.03], [-6, 0.895, 0.08], [10, 0.885, 0.12], [23, 0.88, 0.105], [34, 0.905, 0.06], [41, 0.955, 0.052], [48, 0.985, 0.068], [54, 0.975, 0.042], [58, 0.96, 0.02], [63, 0.94, 0]]));
  // 冠羽三根，往后飘
  for (const [th, r, w] of [
    [30, 1.12, 0.02],
    [27, 1.07, 0.018],
    [37, 1.145, 0.018],
  ])
    solid.push(leaf([46.5, 1.03], [th, r], w, 0.14));
  // 上翅、下翅：几片长羽从肩上往后掠开，羽和羽之间刻开一道
  const wing = (root: readonly [number, number], tips: readonly (readonly [number, number, number])[], bend: number) => {
    for (const [i, [th, r, w]] of tips.entries()) {
      solid.push(leaf(root, [th, r], w, bend));
      if (i) {
        const q = tips[i - 1];
        const a = at(root[0] - 7, root[1]);
        const [bx, by] = [0, 1].map((k) => (at(th, r)[k] + at(q[0], q[1])[k]) / 2);
        const [dx, dy] = [bx - a[0], by - a[1]];
        const p = new Path2D();
        p.moveTo(a[0] + dx * 0.18, a[1] + dy * 0.18);
        p.quadraticCurveTo(a[0] + dx * 0.5 - dy * bend, a[1] + dy * 0.5 + dx * bend, bx, by);
        cut.push([p, 0.017]);
      }
    }
  };
  wing([28, 0.93], [[14, 1.14, 0.06], [0, 1.15, 0.062], [-14, 1.145, 0.06], [-28, 1.115, 0.056], [-41, 1.06, 0.05]], -0.1);
  wing([25, 0.84], [[6, 0.635, 0.052], [-10, 0.635, 0.054], [-26, 0.66, 0.052], [-40, 0.715, 0.046]], 0.1);
  // 尾：三根长翎，一根长、两根短，梢上各一只眼
  const tails: P3[][] = [
    [[-18, 0.9, 0.036], [-55, 0.89, 0.044], [-95, 0.865, 0.05], [-140, 0.91, 0.05], [-185, 0.865, 0.046], [-222, 0.905, 0.038], [-247, 0.885, 0.026]],
    [[-18, 0.93, 0.026], [-48, 1.0, 0.034], [-82, 1.045, 0.042], [-120, 1.01, 0.04], [-155, 1.05, 0.03]],
    [[-18, 0.87, 0.026], [-48, 0.78, 0.034], [-82, 0.72, 0.042], [-120, 0.76, 0.04], [-155, 0.715, 0.03]],
  ];
  for (const t of tails) {
    solid.push(ribbon(t));
    const [th, r] = t[t.length - 1];
    const e = at(th - 4, r);
    solid.push(dot(...e, 0.092));
    cut.push([dot(...e, 0.052), 0.022]);
    cut.push([ribbon(t.map(([a, b]) => [a, b, 0.001] as const)), 0.012]);
  }
  // 眼、颈上一道圈、翅根一道
  const eye = at(49.5, 1.0);
  cut.push([dot(...eye, 0.011), 0.022]);
  cut.push([ribbon([[32, 0.82, 0.001], [34.5, 0.905, 0.001], [33, 0.98, 0.001]]), 0.016]);
  return { solid, cut, rims: [0.61, 1.17] };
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
