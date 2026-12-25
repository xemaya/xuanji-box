import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { useL4Tex } from './tex4';

/**
 * 第四关的木作：两辆车、栏杆、门架都用这里的零件拼。
 *
 * 一件木料 = 倒了棱的方料（bar）、车出来的圆件（turned）、锯出花边的薄板（cut）、弯成弧的轮牙（felloe）。
 * 每个顶点带着「离这件料的棱边多远」，着色器照它磨损：棱上露底木，外面一圈黑漆底，凹处积深色。
 * 同一种料的零件并成一个网格（Batch），零件再多也只是一次提交。
 */

/** 零件的几何：散数组，合批时才变成 BufferGeometry */
export interface Geo {
  p: number[];
  n: number[];
  uv: number[];
  /** 棱边：a 是料内坐标，h 是半尺寸；|h - |a|| 三个分量的中位数就是离最近一条棱的距离 */
  a: number[];
  h: number[];
  i: number[];
}
const blank = (): Geo => ({ p: [], n: [], uv: [], a: [], h: [], i: [] });

let cut0 = 0;
/** 每件料从漆面上不同的地方下刀 */
const nextCut = (): [number, number] => {
  cut0++;
  return [(cut0 * 0.618) % 1, (cut0 * 0.381) % 1];
};

export interface BarOpts {
  /** 倒棱多宽 */
  c?: number;
  /** 上头收多少（柱子收分、斗的斜面）：上端宽、深各乘这么多 */
  top?: [number, number];
  /** 贴图一张盖多大 */
  period?: number;
  /** 石料：贴图只取一整块石头里的一片，不带砖缝 */
  slab?: boolean;
}

/** 倒了棱的方料，居中。面平、棱圆：二十四个顶点，棱上的高光靠法线过渡 */
export function bar(w: number, h: number, d: number, o: BarOpts = {}): Geo {
  const g = blank();
  const H = [w / 2, h / 2, d / 2];
  const c = Math.min(o.c ?? 0.012, H[0] * 0.6, H[1] * 0.6, H[2] * 0.6);
  const long = H.indexOf(Math.max(...H));
  const period = o.period ?? 1;
  const [du, dv] = nextCut();
  const id = (sx: number, sy: number, sz: number, f: number) => ((sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0)) * 3 + f;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let f = 0; f < 3; f++) {
    const s = [sx, sy, sz];
    const q = [0, 1, 2].map((k) => s[k] * (H[k] - (k === f ? 0 : c)));
    const rest = [0, 1, 2].filter((k) => k !== f);
    const along = rest.includes(long) ? long : rest[0];
    const across = rest[0] === along ? rest[1] : rest[0];
    if (o.slab) {
      // 绕着长的那根轴一面接一面往下铺，像一整块石头四面凿出来的：相邻两面不照镜子，棱上也不拉花
      const [A, B] = [0, 1, 2].filter((k) => k !== long);
      const m = 0.4 / Math.max(H[long] * 2, (H[A] + H[B]) * 4);
      const t = f === long ? q[A] + H[A]
        : f === A ? (s[A] > 0 ? q[B] + H[B] : 2 * H[B] + 2 * H[A] + (H[B] - q[B]))
        : s[B] > 0 ? 2 * H[B] + (H[A] - q[A]) : 4 * H[B] + 2 * H[A] + (q[A] + H[A]);
      const l = f === long ? q[B] + H[B] : q[long] + H[long];
      g.uv.push(0.05 + l * m + (du > 0.5 ? 0.5 : 0), 0.05 + t * m + (dv > 0.5 ? 0.5 : 0));
    } else g.uv.push(q[along] / period + du, q[across] / period + dv + f * 0.29);
    g.a.push(q[0], q[1], q[2]);
    g.h.push(H[0], H[1], H[2]);
    if (o.top && sy > 0) {
      q[0] *= o.top[0];
      q[2] *= o.top[1];
    }
    g.p.push(q[0], q[1], q[2]);
    const n = [0, 0, 0];
    n[f] = s[f];
    g.n.push(n[0], n[1], n[2]);
  }
  const P = (v: number) => [g.p[v * 3], g.p[v * 3 + 1], g.p[v * 3 + 2]];
  const tri = (a: number, b: number, e: number) => {
    const [A, B, E] = [P(a), P(b), P(e)];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [E[0] - A[0], E[1] - A[1], E[2] - A[2]];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const out = [a, b, e].reduce((t, k) => t + g.n[k * 3] * nx + g.n[k * 3 + 1] * ny + g.n[k * 3 + 2] * nz, 0);
    if (out >= 0) g.i.push(a, b, e);
    else g.i.push(a, e, b);
  };
  const quad = (a: number, b: number, e: number, f: number) => {
    tri(a, b, e);
    tri(a, e, f);
  };
  const S = [-1, 1];
  for (const s of S) {
    quad(id(s, -1, -1, 0), id(s, 1, -1, 0), id(s, 1, 1, 0), id(s, -1, 1, 0));
    quad(id(-1, s, -1, 1), id(1, s, -1, 1), id(1, s, 1, 1), id(-1, s, 1, 1));
    quad(id(-1, -1, s, 2), id(1, -1, s, 2), id(1, 1, s, 2), id(-1, 1, s, 2));
    for (const t of S) {
      quad(id(-1, s, t, 1), id(1, s, t, 1), id(1, s, t, 2), id(-1, s, t, 2));
      quad(id(s, -1, t, 0), id(s, 1, t, 0), id(s, 1, t, 2), id(s, -1, t, 2));
      quad(id(s, t, -1, 0), id(s, t, 1, 0), id(s, t, 1, 1), id(s, t, -1, 1));
      for (const r of S) tri(id(s, t, r, 0), id(s, t, r, 1), id(s, t, r, 2));
    }
  }
  return g;
}

/** 车床件：轴向 +Y，轮廓 [半径, 高] 从下往上。折角处断开法线，凸的折角算一条棱 */
export function turned(prof: [number, number][], seg = 16, o: { period?: number; oval?: number } = {}): Geo {
  const g = blank();
  const N = prof.length;
  const period = o.period ?? 1;
  const [du, dv] = nextCut();
  const oval = o.oval ?? 1;
  const dir = (i: number): [number, number] => {
    const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1];
    const l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l]; // 朝外的法线（半径向、竖向）
  };
  // 每个折角拐多少：正的是凸棱
  const bend = prof.map((_, i) => {
    if (i === 0 || i === N - 1) return 0;
    const a = dir(i - 1), b = dir(i);
    return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
  });
  const crease = bend.map((b) => Math.abs(b) > 0.6);
  const edge = bend.map((b) => b > 0.6);
  let run = 0;
  for (let i = 0; i < N - 1; i++) {
    const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
    const L = Math.hypot(r1 - r0, y1 - y0);
    if (L < 1e-6) continue;
    const n0 = dir(i);
    const pick = (k: number): [number, number] => {
      if (k <= 0 || k >= N - 1 || crease[k]) return n0;
      const a = dir(k - 1), b = dir(k);
      const s: [number, number] = [a[0] + b[0], a[1] + b[1]];
      const l = Math.hypot(...s) || 1;
      return [s[0] / l, s[1] / l];
    };
    const na = pick(i), nb = pick(i + 1);
    const base = g.p.length / 3;
    for (let k = 0; k <= 2; k++) {
      const t = k / 2;
      const r = r0 + (r1 - r0) * t, y = y0 + (y1 - y0) * t;
      const nr = na[0] + (nb[0] - na[0]) * t, ny = na[1] + (nb[1] - na[1]) * t;
      const d = Math.min(edge[i] ? L * t : 0.05 + L * t, edge[i + 1] ? L * (1 - t) : 0.05 + L * (1 - t));
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const s = Math.sin(a), co = Math.cos(a);
        g.p.push(r * s * oval, y, r * co);
        const l = Math.hypot((nr * s) / oval, ny, nr * co) || 1;
        g.n.push((nr * s) / oval / l, ny / l, (nr * co) / l);
        g.uv.push((j / seg) * Math.max(1, Math.round((Math.max(r0, r1) * 6.28) / period)) + du, (run + L * t) / period + dv);
        g.a.push(0, 0, 0);
        g.h.push(0, d, 1e3);
      }
    }
    for (let k = 0; k < 2; k++) for (let j = 0; j < seg; j++) {
      const a = base + k * (seg + 1) + j, b = a + seg + 1;
      if ((k === 0 ? r0 : 1) > 1e-6) g.i.push(a, a + 1, b + 1);
      if ((k === 1 ? r1 : 1) > 1e-6) g.i.push(a, b + 1, b);
    }
    run += L;
  }
  return g;
}

/** 圆棍，居中，轴向 +Y */
export const rod = (r: number, len: number, seg = 12, r1 = r): Geo => {
  const c = Math.min(r * 0.25, len * 0.2);
  return turned([[0, -len / 2], [r - c, -len / 2], [r, -len / 2 + c], [r1, len / 2 - c], [r1 - c, len / 2], [0, len / 2]], seg);
};

/** 圆头钉帽，朝 +Y */
export const rivet = (r: number): Geo => turned([[r, 0], [r * 0.82, r * 0.45], [r * 0.42, r * 0.72], [0, r * 0.78]], 7);

/** 现成的几何拿来合批；dist 是离棱多远（一整件同一个数，或按三角形的法线定） */
export function from(geo: THREE.BufferGeometry, dist: number | ((n: THREE.Vector3) => number) = 0.05, period = 1): Geo {
  const g = blank();
  const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv;
  const [du, dv] = nextCut();
  const n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    g.p.push(P.getX(i), P.getY(i), P.getZ(i));
    n.set(N.getX(i), N.getY(i), N.getZ(i));
    g.n.push(n.x, n.y, n.z);
    g.uv.push(U ? U.getX(i) / period + du : du, U ? U.getY(i) / period + dv : dv);
    g.a.push(0, 0, 0);
    g.h.push(0, typeof dist === 'number' ? dist : dist(n), 1e3);
  }
  if (geo.index) for (let i = 0; i < geo.index.count; i++) g.i.push(geo.index.getX(i));
  else for (let i = 0; i < P.count; i++) g.i.push(i);
  return g;
}

/** 锯出花边的薄板：shape 在 XY 面，厚度沿 Z，居中；四边倒一道小棱 */
export function cut(shape: THREE.Shape, depth: number, bevel = 0.005, curve = 6): Geo {
  const e = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: curve });
  e.translate(0, 0, -(depth - bevel * 2) / 2);
  return from(e, (n) => (Math.abs(n.z) > 0.05 && Math.abs(n.z) < 0.95 ? 0 : 0.03));
}

/** 轮牙的一段：轴向 X，半径 r±hr、厚 ±hx，从角 a0 到 a1（0 在正上，往 +Z 转） */
export function felloe(r: number, hr: number, hx: number, a0: number, a1: number, steps: number, c = 0.014): Geo {
  const g = blank();
  const hs = ((a1 - a0) / 2) * r;
  const [du, dv] = nextCut();
  // 断面八个点，每个面自己的法线
  const faces: [number, number, number, number, number, number][] = [
    // x0, r0, x1, r1, nx, nr
    [-hx + c, hr, hx - c, hr, 0, 1],
    [hx, hr - c, hx, -hr + c, 1, 0],
    [hx - c, -hr, -hx + c, -hr, 0, -1],
    [-hx, -hr + c, -hx, hr - c, -1, 0],
  ];
  const ring = (a: number, t: number) => {
    const s = Math.sin(a), co = Math.cos(a);
    faces.forEach(([x0, q0, x1, q1, nx, nr]) => {
      for (const [x, q] of [[x0, q0], [x1, q1]]) {
        const R = r + q;
        g.p.push(x, R * co, R * s);
        g.n.push(nx, nr * co, nr * s);
        g.uv.push(t * hs * 2 + du, (nx ? q : x) + dv);
        g.a.push(x, q, (t - 0.5) * 2 * hs);
        g.h.push(hx, hr, hs);
      }
    });
  };
  const M = faces.length * 2;
  for (let k = 0; k <= steps; k++) ring(a0 + ((a1 - a0) * k) / steps, k / steps);
  for (let k = 0; k < steps; k++) for (let j = 0; j < M; j++) {
    const a = k * M + j, b = k * M + ((j + 1) % M);
    g.i.push(a, b + M, b, a, a + M, b + M);
  }
  // 两头的断面
  for (const [k, s] of [[0, -1], [steps, 1]] as const) {
    const base = g.p.length / 3;
    const a = k ? a1 : a0;
    for (let j = 0; j < M; j++) {
      const o = (k * M + j) * 3;
      g.p.push(g.p[o], g.p[o + 1], g.p[o + 2]);
      g.n.push(0, -Math.sin(a) * s, Math.cos(a) * s);
      g.uv.push(du, dv);
      g.a.push(g.a[o], g.a[o + 1], g.a[o + 2]);
      g.h.push(hx, hr, hs);
    }
    for (let j = 1; j < M - 1; j++) s > 0 ? g.i.push(base, base + j + 1, base + j) : g.i.push(base, base + j, base + j + 1);
  }
  return g;
}

/** 一件料的「用旧了」：wear 棱上磨多宽（负数：反过来，边上积深色；99：整块露木）；tone 漆深浅 */
export interface Age {
  wear?: number;
  tone?: number;
}

const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E4 = new THREE.Euler(), S4 = new THREE.Vector3(), V4 = new THREE.Vector3(), N4 = new THREE.Vector3(), NM = new THREE.Matrix3();
type V3 = readonly [number, number, number];
/** 转角，先后次序可以另给 */
type Turn = readonly [number, number, number, THREE.EulerOrder?];

/** 攒零件，按材质并成网格 */
export class Batch {
  private bins = new Map<THREE.Material, { p: number[]; n: number[]; uv: number[]; a: number[]; h: number[]; k: number[]; i: number[] }>();
  constructor(private parent: THREE.Object3D) {}
  put(mat: THREE.Material, g: Geo, at: V3 = [0, 0, 0], turn: Turn = [0, 0, 0], age: Age = {}, scale: number | V3 = 1): this {
    let b = this.bins.get(mat);
    if (!b) this.bins.set(mat, (b = { p: [], n: [], uv: [], a: [], h: [], k: [], i: [] }));
    M4.compose(V4.set(...at), Q4.setFromEuler(E4.set(turn[0], turn[1], turn[2], turn[3] ?? 'XYZ')), typeof scale === 'number' ? S4.setScalar(scale) : S4.set(...scale));
    NM.getNormalMatrix(M4);
    const base = b.p.length / 3;
    const cnt = g.p.length / 3;
    const wear = age.wear ?? 1, tone = age.tone ?? 1;
    for (let i = 0; i < cnt; i++) {
      V4.set(g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2]).applyMatrix4(M4);
      N4.set(g.n[i * 3], g.n[i * 3 + 1], g.n[i * 3 + 2]).applyMatrix3(NM).normalize();
      b.p.push(V4.x, V4.y, V4.z);
      b.n.push(N4.x, N4.y, N4.z);
      b.k.push(wear, tone);
    }
    for (const v of g.uv) b.uv.push(v);
    for (const v of g.a) b.a.push(v);
    for (const v of g.h) b.h.push(v);
    const flip = M4.determinant() < 0;
    for (let i = 0; i < g.i.length; i += 3) b.i.push(base + g.i[i], base + g.i[i + (flip ? 2 : 1)], base + g.i[i + (flip ? 1 : 2)]);
    return this;
  }
  /** 方料的简写 */
  bar(mat: THREE.Material, size: V3, at: V3, age: Age = {}, o: BarOpts = {}, turn: Turn = [0, 0, 0]): this {
    return this.put(mat, bar(size[0], size[1], size[2], o), at, turn, age);
  }
  flush(): Map<THREE.Material, THREE.Mesh> {
    const out = new Map<THREE.Material, THREE.Mesh>();
    for (const [mat, b] of this.bins) {
      const g = new THREE.BufferGeometry();
      const set = (name: string, v: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(v, n));
      set('position', b.p, 3);
      set('normal', b.n, 3);
      set('uv', b.uv, 2);
      if (mat.userData.aged) {
        set('aP', b.a, 3);
        set('aH', b.h, 3);
        set('aK', b.k, 2);
      }
      g.setIndex(b.i);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      this.parent.add(m);
      out.set(mat, m);
    }
    this.bins.clear();
    return out;
  }
}

const NOISE = `
float l4h(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float l4n(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(l4h(i), l4h(i + vec3(1, 0, 0)), f.x), mix(l4h(i + vec3(0, 1, 0)), l4h(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(l4h(i + vec3(0, 0, 1)), l4h(i + vec3(1, 0, 1)), f.x), mix(l4h(i + vec3(0, 1, 1)), l4h(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

/** 三种料各自怎么旧：漆露木、铜磨亮、石崩角 */
const LOOK = {
  lacquer: `
#ifdef USE_MAP
  vec2 g4 = vMapUv * uFreq;
#else
  vec2 g4 = vQ.xy * uFreq;
#endif
  float s4 = l4n(vec3(g4.x * 1.3, g4.y * 6.0, vK.y * 9.0));
  float t4 = l4n(vec3(g4.x * 5.0, g4.y * 24.0, 3.0));
  float n4 = 0.7 * l4n(vQ * uFreq * 1.25) + 0.3 * s4;
  float w4 = uWear * max(vK.x, 0.0) * (0.12 + 1.9 * smoothstep(0.42, 0.85, n4) * (0.25 + 1.5 * s4 * s4));
  float j4 = e4 + (t4 - 0.5) * uWear * 0.7;
  float bare4 = 1.0 - smoothstep(w4 * 0.7, w4 + 1e-5, j4);
  float under4 = 1.0 - smoothstep(w4, w4 * 1.35 + uWear * 0.16, j4);
  float dirt4 = vK.x < 0.0 ? 1.0 - smoothstep(0.0, uWear * 5.5 * (0.5 + n4), e4) : 0.0;
  float up4 = smoothstep(0.75, 1.0, vUp);
  diffuseColor.rgb *= vK.y * mix(0.42, 1.2, n4);
  // 薄的地方透出底下的黑漆，顺着木纹一丝一丝
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.4, 0.42, 0.45), smoothstep(0.56, 0.8, s4 * 0.6 + n4 * 0.4 + (t4 - 0.5) * 0.25) * 0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.26, 0.22, 0.2), 0.9 * dirt4);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.008, 0.006), 0.85 * under4 * step(0.0, vK.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.052, 0.027, 0.014), vec3(0.19, 0.105, 0.052), t4) * (0.6 + 0.6 * n4), bare4);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.07, 0.054), up4 * (0.08 + 0.3 * n4));
  roughnessFactor = clamp(roughnessFactor + 0.2 * bare4 + 0.3 * dirt4 + 0.22 * up4 + (n4 - 0.5) * 0.3, 0.05, 1.0);`,
  metal: `
  float n4 = 0.6 * l4n(vQ * uFreq) + 0.4 * l4n(vQ * uFreq * 3.7 + 11.0);
  float w4 = uWear * abs(vK.x) * (0.5 + 1.3 * n4);
  float bare4 = 1.0 - smoothstep(w4 * 0.3, w4 + 1e-5, e4);
  float dirt4 = smoothstep(0.5, 0.78, n4) * (1.0 - bare4);
  diffuseColor.rgb *= vK.y * mix(0.62, 1.7, bare4);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.34, 0.38, 0.36), 0.7 * dirt4);
  roughnessFactor = clamp(roughnessFactor * mix(1.05, 0.66, bare4) + 0.22 * dirt4, 0.05, 1.0);`,
  stone: `
  float n4 = 0.6 * l4n(vQ * uFreq) + 0.4 * l4n(vQ * uFreq * 3.7 + 11.0);
  float w4 = uWear * max(vK.x, 0.0) * (0.3 + 2.4 * pow(smoothstep(0.4, 0.85, n4), 2.0));
  float bare4 = 1.0 - smoothstep(w4 * 0.5, w4 + 1e-5, e4);
  float dirt4 = smoothstep(0.52, 0.85, n4);
  diffuseColor.rgb *= vK.y * mix(0.66, 1.18, n4);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.55 + 0.01, bare4 * 0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.62, 0.42), dirt4 * 0.6);
  roughnessFactor = clamp(roughnessFactor + 0.1 * dirt4 - 0.1 * bare4, 0.05, 1.0);`,
};

/** 给材质加上「用旧了」。unit：一格多大（车是按格建的，场地按世界单位建） */
export function aged<M extends THREE.MeshStandardMaterial>(m: M, kind: keyof typeof LOOK, unit: number): M {
  const wear = { value: 0.0115 / unit };
  const freq = { value: 9 * unit };
  m.userData.aged = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWear = wear;
    sh.uniforms.uFreq = freq;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aP;\nattribute vec3 aH;\nattribute vec2 aK;\nvarying vec3 vP;\nvarying vec3 vH;\nvarying vec2 vK;\nvarying vec3 vQ;\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = aP; vH = aH; vK = aK; vQ = position; vUp = normal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uWear;\nuniform float uFreq;\nvarying vec3 vP;\nvarying vec3 vH;\nvarying vec2 vK;\nvarying vec3 vQ;\nvarying float vUp;${NOISE}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  vec3 d4 = vH - abs(vP);
  float e4 = max(min(d4.x, d4.y), min(max(d4.x, d4.y), d4.z));
${LOOK[kind]}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat *= 1.0 - max(bare4, dirt4);
#endif`);
  };
  m.customProgramCacheKey = () => 'l4-aged-' + kind;
  return m;
}

export interface Kit {
  /** 旧朱漆的木 */
  lac: THREE.MeshPhysicalMaterial;
  /** 磨旧的铜件 */
  brass: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  /** 青瓦：同一张石纹，冷一点、深一点 */
  tile: THREE.MeshStandardMaterial;
}
const kits = new Map<number, Kit>();
/** 一套料；unit 同上。同一套全关共用，提交次数才省得下来 */
export function kit4(ctx: Ctx, unit: number): Kit {
  let k = kits.get(unit);
  if (k) return k;
  const lac = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.02, 0.92, 0.74), roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.42 });
  useL4Tex(lac, 'l4_lacquer', { bump: 0.004 });
  const brass = ctx.mats.bronze.clone();
  brass.color.setRGB(1.35, 1.02, 0.66);
  brass.envMapIntensity = 1.9;
  const iron = new THREE.MeshStandardMaterial({ color: 0x35302b, metalness: 0.75, roughness: 0.55, envMapIntensity: 1.5 });
  const stone = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.58, 0.43, 0.42), roughness: 0.9 });
  useL4Tex(stone, 'l4_stone', { bump: 0.01 });
  const tile = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.27, 0.31), roughness: 0.72 });
  useL4Tex(tile, 'l4_stone', { bump: 0.006 });
  k = { tile: aged(tile, 'stone', unit), lac: aged(lac, 'lacquer', unit), brass: aged(brass, 'metal', unit), iron, stone: aged(stone, 'stone', unit) };
  kits.set(unit, k);
  return k;
}

/** 另配一套能淡掉的料：绕到前面挡镜头的石栏、门楼用。k = 1 实、0 看不见 */
export function fadeKit(ctx: Ctx, unit: number): Kit & { fade(k: number): void } {
  const base = kit4(ctx, unit);
  const look = { lac: 'lacquer', brass: 'metal', stone: 'stone', tile: 'stone' } as const;
  const twin = (m: THREE.Material) => {
    const c = m.clone();
    c.transparent = true;
    return c as THREE.MeshStandardMaterial;
  };
  const own = (k: keyof typeof look) => aged(twin(base[k]), look[k], unit);
  const out = { lac: own('lac'), brass: own('brass'), stone: own('stone'), tile: own('tile'), iron: twin(base.iron) } as unknown as Kit;
  // 贴图晚到，克隆的时候还没有：跟着原来那份换上
  const pairs = (Object.keys(out) as (keyof Kit)[]).map((k) => [out[k], base[k]] as unknown as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial]);
  return Object.assign(out, {
    fade(k: number) {
      for (const [m, src] of pairs) {
        if (m.map !== src.map || m.bumpMap !== src.bumpMap) {
          m.map = src.map;
          m.bumpMap = src.bumpMap;
          m.bumpScale = src.bumpScale;
          m.needsUpdate = true;
        }
        m.opacity = k;
        m.depthWrite = k > 0.5;
      }
    },
  });
}

/**
 * 一组里不会各自动的小件按材质并成一件，省提交次数。keep 是会动的、别处还要用的，整支跳过。
 * 透明的、藏着的、排了先后的不碰。
 */
export function weld(root: THREE.Object3D, keep: THREE.Object3D[] = []): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const heaps = new Map<string, THREE.Mesh[]>();
  const walk = (o: THREE.Object3D) => {
    if (keep.includes(o) || !o.visible) return;
    o.children.forEach(walk);
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || m.children.length || m.renderOrder) return;
    if (m.material.transparent || !m.material.visible) return;
    const key = m.material.uuid + m.castShadow + m.receiveShadow;
    heaps.set(key, [...(heaps.get(key) ?? []), m]);
  };
  root.children.forEach(walk);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), M = new THREE.Matrix4();
  for (const list of heaps.values()) {
    if (list.length < 2) continue;
    const names = Object.keys(list[0].geometry.attributes).filter((k) => list.every((m) => m.geometry.attributes[k]));
    const data: Record<string, number[]> = Object.fromEntries(names.map((k) => [k, []]));
    const idx: number[] = [];
    let base = 0;
    for (const m of list) {
      const g = m.geometry;
      M.multiplyMatrices(inv, m.matrixWorld);
      nm.getNormalMatrix(M);
      const n = g.attributes.position.count;
      for (const k of names) {
        const a = g.attributes[k];
        for (let i = 0; i < n; i++) {
          if (k === 'position' || k === 'normal') {
            v.fromBufferAttribute(a as THREE.BufferAttribute, i);
            if (k === 'position') v.applyMatrix4(M);
            else v.applyMatrix3(nm).normalize();
            data[k].push(v.x, v.y, v.z);
          } else for (let c = 0; c < a.itemSize; c++) data[k].push(a.getComponent(i, c));
        }
      }
      const flip = M.determinant() < 0;
      const count = g.index ? g.index.count : n;
      for (let i = 0; i < count; i += 3) {
        const t = [0, flip ? 2 : 1, flip ? 1 : 2].map((d) => (g.index ? g.index.getX(i + d) : i + d));
        idx.push(base + t[0], base + t[1], base + t[2]);
      }
      base += n;
    }
    const g = new THREE.BufferGeometry();
    for (const k of names) g.setAttribute(k, new THREE.Float32BufferAttribute(data[k], list[0].geometry.attributes[k].itemSize));
    g.setIndex(idx);
    const one = new THREE.Mesh(g, list[0].material);
    one.castShadow = list[0].castShadow;
    one.receiveShadow = list[0].receiveShadow;
    for (const m of list) m.removeFromParent();
    root.add(one);
  }
}
