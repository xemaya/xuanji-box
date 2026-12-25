import * as THREE from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { horn, type P3 } from '../level3/craft3';

export { arcGeometry, blockGeometry, fuse, horn, Pile, place, turnedGeometry, type P3 } from '../level3/craft3';

/**
 * 漆作和铜作用的几样：圆角方框一层一层往上蒙（奁身、盝顶、线脚、座脚），铜片绕着圆角弯（包角），
 * 云头、海棠花眼的外形，直角弯的铜条。
 */

/** 圆角方框的一层：宽、深、圆角、高 */
export interface Level {
  w: number;
  d: number;
  r: number;
  y: number;
}

/** 一圈分八段：0 前、1 右前角、2 右、3 右后角、4 后、5 左后角、6 左、7 左前角 */
export type Seg = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export interface ShellOpt {
  /** 圆角分几份 */
  n?: number;
  /** 哪几段不要（开口） */
  skip?: (seg: Seg, row: number) => boolean;
  /** 里面朝外看：法线翻进来 */
  inside?: boolean;
  /** 贴图坐标：seg 哪一段、s 这一段里从左到右（从外头看）、row 第几层、t 这一层里从下到上、side 这一段多长、at 沿一圈走了多远 */
  uv?: (o: { seg: Seg; s: number; row: number; t: number; side: number; at: number; up: number }) => [number, number];
  /** 上下两层之间不留棱（弧面） */
  soft?: boolean;
  /** 只要哪几段 */
  only?: Seg[];
  /** 哪几层是磨亮的棱 */
  worn?: (row: number) => number;
}

interface Pt { x: number; z: number; tx: number; tz: number }
/** 一层上，第 seg 段、走到 s（0..1）的点和走向（从外头看从左到右） */
function onLoop({ w, d, r }: Level, seg: Seg, s: number): Pt {
  const [a, b] = [w / 2 - r, d / 2 - r];
  const corner = (cx: number, cz: number, from: number): Pt => {
    const q = from - (s * Math.PI) / 2;
    return { x: cx + Math.cos(q) * r, z: cz + Math.sin(q) * r, tx: Math.sin(q), tz: -Math.cos(q) };
  };
  switch (seg) {
    case 0: return { x: -a + 2 * a * s, z: d / 2, tx: 1, tz: 0 };
    case 1: return corner(a, b, Math.PI / 2);
    case 2: return { x: w / 2, z: b - 2 * b * s, tx: 0, tz: -1 };
    case 3: return corner(a, -b, 0);
    case 4: return { x: a - 2 * a * s, z: -d / 2, tx: -1, tz: 0 };
    case 5: return corner(-a, -b, -Math.PI / 2);
    case 6: return { x: -w / 2, z: -b + 2 * b * s, tx: 0, tz: 1 };
    default: return corner(-a, b, Math.PI);
  }
}
const segLen = ({ w, d, r }: Level, seg: Seg) => (seg % 2 ? (Math.PI / 2) * r : seg % 4 ? d - 2 * r : w - 2 * r);

/** 一层一层的圆角方框之间蒙上面。levels 从下往上写（外面） */
export function shell(levels: Level[], o: ShellOpt = {}): THREE.BufferGeometry {
  const n = o.n ?? 6;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const wear: number[] = [];
  const idx: number[] = [];
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const N = new THREE.Vector3();
  const rowN = (row: number, seg: Seg, s: number): THREE.Vector3 => {
    const [p, q] = [onLoop(levels[row], seg, s), onLoop(levels[row + 1], seg, s)];
    A.set(p.tx, 0, p.tz);
    B.set(q.x - p.x, levels[row + 1].y - levels[row].y, q.z - p.z);
    return N.crossVectors(A, B).normalize().clone();
  };
  const segs = (o.only ?? [0, 1, 2, 3, 4, 5, 6, 7]) as Seg[];
  for (let row = 0; row + 1 < levels.length; row++) {
    let at = 0;
    const up = levels.slice(0, row + 1).reduce((s, l, i) => (i ? s + Math.hypot(l.y - levels[i - 1].y, (l.w - levels[i - 1].w) / 2) : 0), 0);
    const hh = Math.hypot(levels[row + 1].y - levels[row].y, (levels[row + 1].w - levels[row].w) / 2);
    for (let k = 0 as Seg; k < 8; k = (k + 1) as Seg) {
      const side = segLen(levels[row], k);
      if (!segs.includes(k) || o.skip?.(k, row)) {
        at += side;
        continue;
      }
      const m = k % 2 ? n : 1;
      const base = pos.length / 3;
      for (let i = 0; i <= m; i++) {
        for (const t of [0, 1]) {
          const p = onLoop(levels[row + t], k, i / m);
          const f = rowN(row, k, i / m);
          if (o.soft) {
            const other = row + (t ? 1 : -1);
            if (other >= 0 && other + 1 < levels.length) f.add(rowN(other, k, i / m)).normalize();
          }
          if (o.inside) f.negate();
          pos.push(p.x, levels[row + t].y, p.z);
          nor.push(f.x, f.y, f.z);
          uv.push(...(o.uv?.({ seg: k, s: i / m, row, t, side, at: at + (side * i) / m, up: up + hh * t }) ?? [(at + (side * i) / m) / 1.7, (up + hh * t) / 1.7]));
          wear.push(o.worn?.(row) ?? 0);
        }
        if (i < m) {
          const q = base + i * 2;
          if (o.inside) idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
          else idx.push(q, q + 2, q + 1, q + 2, q + 3, q + 1);
        }
      }
      at += side;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aWear', new THREE.Float32BufferAttribute(wear, 1));
  g.setIndex(idx);
  return g;
}

/** 圆角方框的一片平面（盖顶、浅盘底、转盘面这种），朝上；hole 是当中的圆孔 */
export function slab({ w, d, r, y }: Level, o: { down?: boolean; hole?: { r: number; x?: number; z?: number }; period?: number; seg?: number } = {}): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = 6;
  for (let k = 0 as Seg; k < 8; k = (k + 1) as Seg)
    for (let i = 0; i < (k % 2 ? n : 1); i++) {
      const p = onLoop({ w, d, r, y }, k, i / (k % 2 ? n : 1));
      if (!k && !i) s.moveTo(p.x, -p.z);
      else s.lineTo(p.x, -p.z);
    }
  s.closePath();
  if (o.hole) {
    const h = new THREE.Path();
    h.absarc(o.hole.x ?? 0, -(o.hole.z ?? 0), o.hole.r, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  const g = new THREE.ShapeGeometry(s, o.seg ?? 48);
  g.rotateX(-Math.PI / 2);
  if (o.down) {
    g.scale(1, -1, 1);
    const ix = g.index!.array;
    for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
    g.computeVertexNormals();
  }
  g.translate(0, y, 0);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = g.attributes.position;
  const k = o.period ?? 1.7;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / k + 0.3, p.getZ(i) / k + 0.2);
  return g;
}

/** 挤出来的铜片、漆板：形状在 XY 面里，厚 t，正面在 z = t；贴图照实际尺寸 */
export function plate(shape: THREE.Shape, t: number, o: { bevel?: number; seg?: number; period?: number; steps?: number } = {}): THREE.BufferGeometry {
  const b = o.bevel ?? 0.006;
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-3, t - b), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: o.seg ?? 10, bevelOffset: -b });
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const k = o.period ?? 1.7;
  const wear = new Float32Array(p.count);
  for (let i = 0; i < uv.count; i++) {
    const flat = Math.abs(n.getZ(i)) > 0.6;
    uv.setXY(i, (flat ? p.getX(i) : p.getX(i) + p.getZ(i)) / k + 0.13, (flat ? p.getY(i) : p.getY(i) + p.getZ(i)) / k + 0.41);
    const z = Math.abs(n.getZ(i));
    wear[i] = z > 0.15 && z < 0.95 ? 1 : 0;
  }
  g.setAttribute('aWear', new THREE.BufferAttribute(wear, 1));
  return g;
}

/** 如意云头：从 (0,0) 往 +y 长出来，宽 w 高 h。neck 是根部多宽 */
export function ruyi(w: number, h: number, neck = 0.34): THREE.Shape {
  const s = new THREE.Shape();
  const X = (v: number) => (v * w) / 2;
  const Y = (v: number) => v * h;
  s.moveTo(X(-neck), 0);
  s.lineTo(X(-neck), Y(0.16));
  s.bezierCurveTo(X(-neck), Y(0.3), X(-0.72), Y(0.2), X(-0.96), Y(0.36));
  s.bezierCurveTo(X(-1.12), Y(0.52), X(-0.86), Y(0.74), X(-0.6), Y(0.66));
  s.bezierCurveTo(X(-0.56), Y(0.84), X(-0.22), Y(0.86), X(0), Y(1));
  s.bezierCurveTo(X(0.22), Y(0.86), X(0.56), Y(0.84), X(0.6), Y(0.66));
  s.bezierCurveTo(X(0.86), Y(0.74), X(1.12), Y(0.52), X(0.96), Y(0.36));
  s.bezierCurveTo(X(0.72), Y(0.2), X(neck), Y(0.3), X(neck), Y(0.16));
  s.lineTo(X(neck), 0);
  s.closePath();
  return s;
}

/** 海棠花眼：四瓣，半径 r */
export function quatrefoil(cx: number, cy: number, r: number): THREE.Path {
  const p = new THREE.Path();
  const k = r * 0.5;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    p.absarc(cx + Math.cos(a) * k, cy + Math.sin(a) * k, r * 0.5, a - Math.PI / 2 - 0.0001, a + Math.PI / 2, false);
  }
  p.closePath();
  return p;
}

/** 包角：一片铜（XY 面里，x 是沿着一圈走的距离，0 在角的正中）贴着奁的一只圆角弯过去。外面离轴心 r */
export function wrap(g: THREE.BufferGeometry, r: number, fine = 0.07): THREE.BufferGeometry {
  const f = new TessellateModifier(fine, 5).modify(g);
  const p = f.attributes.position as THREE.BufferAttribute;
  const half = (Math.PI / 4) * r;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const over = Math.abs(x) - half;
    const a = over > 0 ? (Math.sign(x) * Math.PI) / 4 : x / r;
    const e = over > 0 ? Math.sign(x) * over : 0;
    // 轴在原点，角的正中朝 +z
    p.setXYZ(i, Math.sin(a) * (r + z) + Math.cos(a) * e, y, Math.cos(a) * (r + z) - Math.sin(a) * e);
  }
  const w = f.attributes.aWear;
  f.computeVertexNormals();
  if (w) f.setAttribute('aWear', w);
  return f;
}

/** 弯好的铜条：扁的，宽 w 厚 t，顺着 yz 面里的一条折线（带小圆弯）走。面朝折线的左边 */
export function strap(path: [number, number][], w: number | ((k: number) => number), t: number, period = 1.7): THREE.BufferGeometry {
  const pts: [number, number][] = [];
  const bend = 0.05;
  path.forEach((p, i) => {
    if (!i || i === path.length - 1) return void pts.push(p);
    const [a, b] = [path[i - 1], path[i + 1]];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const k = Math.min(bend, la * 0.4, lb * 0.4);
    const q: [number, number] = [p[0] + ((a[0] - p[0]) / la) * k, p[1] + ((a[1] - p[1]) / la) * k];
    const r: [number, number] = [p[0] + ((b[0] - p[0]) / lb) * k, p[1] + ((b[1] - p[1]) / lb) * k];
    for (let j = 0; j <= 4; j++) {
      const u = j / 4;
      pts.push([q[0] * (1 - u) ** 2 + 2 * p[0] * u * (1 - u) + r[0] * u * u, q[1] * (1 - u) ** 2 + 2 * p[1] * u * (1 - u) + r[1] * u * u]);
    }
  });
  const pos: number[] = [];
  const uv: number[] = [];
  const wear: number[] = [];
  const total = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  let run = 0;
  const sec = pts.map((p, i) => {
    const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (i) run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    return { y: p[0], z: p[1], ny: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l, u: run, h: (typeof w === 'number' ? w : w(run / total)) / 2 };
  });
  const c = Math.min(0.008, t * 0.4);
  // 截面八个点：两面平、四条斜棱
  const ring = (s: (typeof sec)[number]): THREE.Vector3[] =>
    ([[-s.h, 0], [-s.h, t - c], [-s.h + c, t], [s.h - c, t], [s.h, t - c], [s.h, 0]] as const).map(([x, n]) => new THREE.Vector3(x, s.y + s.ny * n, s.z + s.nz * n));
  const tri = (v: THREE.Vector3[], q: [number, number][], m: number) => v.forEach((p, i) => (pos.push(p.x, p.y, p.z), uv.push(q[i][0] / period, q[i][1] / period), wear.push(m)));
  for (let i = 0; i + 1 < sec.length; i++) {
    const [a, b] = [ring(sec[i]), ring(sec[i + 1])];
    for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6;
      const m = j === 1 || j === 3 ? 1 : 0;
      const [u0, u1] = [sec[i].u, sec[i + 1].u];
      const [v0, v1] = [a[j].x, a[k].x + (Math.abs(a[k].x - a[j].x) < 1e-4 ? t : 0)];
      tri([a[j], b[j], b[k]], [[u0, v0], [u1, v0], [u1, v1]], m);
      tri([a[j], b[k], a[k]], [[u0, v0], [u1, v1], [u0, v1]], m);
    }
  }
  for (const [s, f] of [[sec[0], 1], [sec[sec.length - 1], -1]] as const) {
    const r = ring(s);
    for (let j = 1; j < 5; j++) tri(f > 0 ? [r[0], r[j], r[j + 1]] : [r[0], r[j + 1], r[j]], [[0, 0], [0.02, 0], [0, 0.02]], 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aWear', new THREE.Float32BufferAttribute(wear, 1));
  g.computeVertexNormals();
  return outward(g);
}

/** 封闭的件：整件的面都朝外（体积为负就全翻过来） */
export function outward(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g;
  const p = f.attributes.position as THREE.BufferAttribute;
  let v = 0;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2)));
  if (v >= 0) return f;
  for (const k of Object.keys(f.attributes)) {
    const at = f.attributes[k] as THREE.BufferAttribute;
    const n = at.itemSize;
    for (let i = 0; i < at.count; i += 3)
      for (let j = 0; j < n; j++) {
        const [x, y] = [at.array[(i + 1) * n + j], at.array[(i + 2) * n + j]];
        at.array[(i + 1) * n + j] = y;
        at.array[(i + 2) * n + j] = x;
      }
  }
  f.computeVertexNormals();
  return f;
}

/** 圆铜丝弯的件：环、提手、钩 */
export const bent = (pts: P3[], r: number, seg = 24, rad = 8): THREE.BufferGeometry => horn(pts, () => r, seg, rad);

/** 一片叶子一样的薄片：格点 (u: -1..1 横着, v: 0..1 从根到梢) → 位置。两面都看得见，厚 t */
export function sheet(at: (u: number, v: number, out: THREE.Vector3) => void, nu: number, nv: number, t: number, period = 1.7): THREE.BufferGeometry {
  const P: THREE.Vector3[][] = [];
  const N: THREE.Vector3[][] = [];
  const e = 1e-3;
  const [a, b, c, d] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let j = 0; j <= nv; j++) {
    P.push([]);
    N.push([]);
    for (let i = 0; i <= nu; i++) {
      const [u, v] = [(i / nu) * 2 - 1, j / nv];
      const p = new THREE.Vector3();
      at(u, v, p);
      at(Math.max(-1, u - e), v, a);
      at(Math.min(1, u + e), v, b);
      at(u, Math.max(0, v - e), c);
      at(u, Math.min(1, v + e), d);
      const n = b.sub(a).cross(d.sub(c));
      if (n.lengthSq() < 1e-16) n.set(0, 0, 1);
      P[j].push(p);
      N[j].push(n.normalize().clone());
    }
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const wear: number[] = [];
  const put = (j: number, i: number, s: number, m: number, flat?: THREE.Vector3) => {
    const [p, n] = [P[j][i], N[j][i]];
    pos.push(p.x + (n.x * t * s) / 2, p.y + (n.y * t * s) / 2, p.z + (n.z * t * s) / 2);
    const q = flat ?? n;
    nor.push(q.x * (flat ? 1 : s), q.y * (flat ? 1 : s), q.z * (flat ? 1 : s));
    uv.push((i / nu) * 0.4 + 0.2, (j / nv) * 0.5 + 0.1 * period);
    wear.push(m);
  };
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      for (const s of [1, -1]) {
        const q = s > 0 ? [[j, i], [j, i + 1], [j + 1, i + 1], [j, i], [j + 1, i + 1], [j + 1, i]] : [[j, i], [j + 1, i + 1], [j, i + 1], [j, i], [j + 1, i], [j + 1, i + 1]];
        for (const [y, x] of q) put(y, x, s, 0);
      }
    }
  // 边：两面之间补一圈
  const rim: [number, number][] = [];
  for (let i = 0; i <= nu; i++) rim.push([0, i]);
  for (let j = 1; j <= nv; j++) rim.push([j, nu]);
  for (let i = nu - 1; i >= 0; i--) rim.push([nv, i]);
  for (let j = nv - 1; j >= 0; j--) rim.push([j, 0]);
  for (let k = 0; k + 1 < rim.length; k++) {
    const [p, q] = [rim[k], rim[k + 1]];
    const dir = a.subVectors(P[q[0]][q[1]], P[p[0]][p[1]]);
    if (dir.lengthSq() < 1e-12) continue;
    const out = dir.clone().cross(N[p[0]][p[1]]).normalize();
    for (const [r, s] of [[p, 1], [p, -1], [q, 1], [q, 1], [p, -1], [q, -1]] as const) put(r[0], r[1], s, 1, out);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aWear', new THREE.Float32BufferAttribute(wear, 1));
  return g;
}
