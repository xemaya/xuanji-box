import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** 第七关铜人的几何工具：回转甲片、沿面走的线、合批（从 figure7.ts 拆出来，figure7、limbs7 共用） */

export const PI = Math.PI;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeSine = (t: number) => 0.5 - 0.5 * Math.cos(PI * clamp01(t));
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function shadowed<T extends THREE.Object3D>(o: T): T {
  o.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return o;
}

// =====================================================================
//  几何拼装（样机原样）
// =====================================================================

/** 自己写法线、顶点色、分组的几何拼装器 */
export class GB {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  c: number[] = [];
  idx: number[] = [];
  private groups: { start: number; count: number; mat: number }[] = [];
  private gStart = 0;
  private gMat = 0;
  vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, col = 1): number {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.c.push(col, col, col);
    return this.p.length / 3 - 1;
  }
  private P(i: number) {
    return V(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]);
  }
  private N(i: number) {
    return V(this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2]);
  }
  /** 四边形；按顶点法线自动定绕向 */
  quad(a: number, b: number, c: number, d: number): void {
    const pa = this.P(a);
    const fn = this.P(b).sub(pa).cross(this.P(c).sub(pa));
    if (fn.lengthSq() < 1e-14) fn.copy(this.P(c).sub(pa).cross(this.P(d).sub(pa)));
    const want = this.N(a).add(this.N(b)).add(this.N(c)).add(this.N(d));
    if (fn.dot(want) >= 0) this.idx.push(a, b, c, a, c, d);
    else this.idx.push(a, c, b, a, d, c);
  }
  group(mat: number): void {
    const end = this.idx.length;
    if (end > this.gStart) this.groups.push({ start: this.gStart, count: end - this.gStart, mat: this.gMat });
    this.gStart = end;
    this.gMat = mat;
  }
  build(): THREE.BufferGeometry {
    this.group(0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.idx);
    for (const gr of this.groups) g.addGroup(gr.start, gr.count, gr.mat);
    return g;
  }
}

export interface SurfPt {
  p: THREE.Vector3;
  n: THREE.Vector3;
}
export type SurfFn = (a: number, b: number, off?: number) => SurfPt;

interface ShellSpec {
  /** 截面 [半径, 高]，自下而上 */
  prof: [number, number][];
  phi0?: number;
  phi1?: number;
  t?: number;
  sx?: number;
  sz?: number;
  rows?: number;
  seg?: number;
  wear?: number;
  uvP?: number;
  band?: number;
  /** 甲片断口的明暗，不写就照 wear 磨亮 */
  rim?: number;
  /** 一片叶子样的甲：第 k 成高处（0 下 … 1 上）收到多宽（0 … 1） */
  taper?: (k: number) => number;
}

/** 回转甲片：截面绕 Y 轴转一段角度（phi=0 朝 +Z，phi 增大转向 +X），再按椭圆压扁，有厚度、有包边 */
export class Shell {
  phi0: number;
  phi1: number;
  t: number;
  sx: number;
  sz: number;
  full: boolean;
  dense: THREE.Vector2[];
  constructor(public s: ShellSpec) {
    this.phi0 = s.phi0 ?? 0;
    this.phi1 = s.phi1 ?? PI * 2;
    this.full = this.phi1 - this.phi0 >= PI * 2 - 1e-4;
    this.t = s.t ?? 0.03;
    this.sx = s.sx ?? 1;
    this.sz = s.sz ?? 1;
    const curve = new THREE.SplineCurve(s.prof.map(([r, y]) => new THREE.Vector2(r, y)));
    this.dense = curve.getSpacedPoints(240);
  }
  private curvePts(n: number): THREE.Vector2[] {
    const curve = new THREE.SplineCurve(this.s.prof.map(([r, y]) => new THREE.Vector2(r, y)));
    return curve.getSpacedPoints(n - 1);
  }
  private prof(y: number): [number, THREE.Vector2] {
    const d = this.dense;
    let i = 0;
    for (; i < d.length - 2; i++) if ((d[i].y - y) * (d[i + 1].y - y) <= 0) break;
    const a = d[i];
    const b = d[i + 1];
    const k = Math.abs(b.y - a.y) < 1e-9 ? 0 : (y - a.y) / (b.y - a.y);
    const tan = b.clone().sub(a).normalize();
    return [lerp(a.x, b.x, clamp01(k)), tan];
  }
  private normal(tan: THREE.Vector2, phi: number): THREE.Vector3 {
    const nr = tan.y;
    const ny = -tan.x;
    return V((nr * Math.sin(phi)) / this.sx, ny, (nr * Math.cos(phi)) / this.sz).normalize();
  }
  at: SurfFn = (y, phi, off = 0) => {
    const [r, tan] = this.prof(y);
    const n = this.normal(tan, phi);
    const p = V(r * this.sx * Math.sin(phi), y, r * this.sz * Math.cos(phi)).addScaledVector(n, off);
    return { p, n };
  };
  geo(): THREE.BufferGeometry {
    const R = this.s.rows ?? 40;
    const S = this.s.seg ?? 64;
    const pts = this.curvePts(R);
    const P = this.s.uvP ?? 1.6;
    const wear = this.s.wear ?? 0.35;
    const t = this.t;
    const gb = new GB();
    const arc: number[] = [0];
    for (let i = 1; i < R; i++) arc.push(arc[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = arc[R - 1];
    const tans = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(R - 1, i + 1)];
      return b.clone().sub(a).normalize();
    });
    const rMax = Math.max(...pts.map((p) => p.x));
    const phis: number[] = [];
    for (let j = 0; j <= S; j++) phis.push(lerp(this.phi0, this.phi1, j / S));
    // 收窄的甲：每一行的角度往中间收
    const mid = (this.phi0 + this.phi1) / 2;
    const ph = (i: number, j: number) => (this.s.taper ? mid + (phis[j] - mid) * this.s.taper(i / (R - 1)) : phis[j]);
    const edgeCol = (i: number, j: number) => {
      let d = Math.min(arc[i], total - arc[i]);
      if (!this.full) d = Math.min(d, Math.min(phis[j] - this.phi0, this.phi1 - phis[j]) * pts[i].x);
      return 1 + wear * Math.exp(-d / 0.035);
    };
    const pos = (i: number, j: number, inner: boolean) => {
      const pr = pts[i];
      const tan = tans[i];
      const r = inner ? pr.x - t * tan.y : pr.x;
      const y = inner ? pr.y + t * tan.x : pr.y;
      return V(r * this.sx * Math.sin(ph(i, j)), y, r * this.sz * Math.cos(ph(i, j)));
    };
    const outer: number[][] = [];
    const inner: number[][] = [];
    gb.group(0);
    for (let i = 0; i < R; i++) {
      outer.push([]);
      for (let j = 0; j <= S; j++) {
        const n = this.normal(tans[i], ph(i, j));
        const u = this.s.band ? (j / S) * this.s.band : (phis[j] * rMax * (this.sx + this.sz)) / 2 / P;
        const v = this.s.band ? arc[i] / total : arc[i] / P;
        outer[i].push(gb.vert(pos(i, j, false), n, u, v, edgeCol(i, j)));
      }
    }
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < S; j++) gb.quad(outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i + 1][j]);
    gb.group(1);
    for (let i = 0; i < R; i++) {
      inner.push([]);
      for (let j = 0; j <= S; j++) {
        const n = this.normal(tans[i], ph(i, j)).negate();
        inner[i].push(gb.vert(pos(i, j, true), n, (phis[j] * rMax) / P, arc[i] / P, 0.7));
      }
    }
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < S; j++) gb.quad(inner[i][j], inner[i][j + 1], inner[i + 1][j + 1], inner[i + 1][j]);
    gb.group(0);
    const rim = this.s.rim ?? 1 + wear * 1.1;
    for (const [i, sgn] of [
      [0, -1],
      [R - 1, 1],
    ] as const) {
      const a: number[] = [];
      const b: number[] = [];
      for (let j = 0; j <= S; j++) {
        const tn = tans[i];
        const n = V(tn.x * Math.sin(phis[j]), tn.y, tn.x * Math.cos(phis[j])).multiplyScalar(sgn).normalize();
        a.push(gb.vert(pos(i, j, false), n, j / S, 0, rim));
        b.push(gb.vert(pos(i, j, true), n, j / S, 0.02, rim));
      }
      for (let j = 0; j < S; j++) gb.quad(a[j], a[j + 1], b[j + 1], b[j]);
    }
    if (!this.full) {
      for (const [j, sgn] of [
        [0, -1],
        [S, 1],
      ] as const) {
        const a: number[] = [];
        const b: number[] = [];
        const e = phis[j];
        const n = V(Math.cos(e) * this.sx, 0, -Math.sin(e) * this.sz)
          .multiplyScalar(sgn)
          .normalize();
        for (let i = 0; i < R; i++) {
          a.push(gb.vert(pos(i, j, false), n, arc[i] / P, 0, rim));
          b.push(gb.vert(pos(i, j, true), n, arc[i] / P, 0.02, rim));
        }
        for (let i = 0; i < R - 1; i++) gb.quad(a[i], a[i + 1], b[i + 1], b[i]);
      }
    }
    return gb.build();
  }
}

export function curveOn(fn: SurfFn, knots: [number, number][], off: number): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(
    knots.map(([a, b]) => fn(a, b, off).p),
    false,
    'centripetal',
  );
}
export function tube(curve: THREE.Curve<THREE.Vector3>, r: number, mat: THREE.Material, closed = false): THREE.Mesh {
  const steps = curve instanceof THREE.LineCurve3 ? 1 : Math.max(8, Math.ceil(curve.getLength() / 0.015));
  return shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, steps, r, 6, closed), mat));
}

/** 铆钉和嵌线只随所在甲片运动。装配时按材质并成一件，铰链和拨舌各自保留。 */
export function fuseTrim(group: THREE.Group, material: THREE.Material) {
  const pieces = group.children.filter((o): o is THREE.Mesh =>
    o instanceof THREE.Mesh && o.material === material && !o.children.length && !!o.geometry.index);
  if (pieces.length < 2) return;
  const geometry = mergeGeometries(pieces.map(m => {
    m.updateMatrix();
    return m.geometry.clone().applyMatrix4(m.matrix);
  }));
  if (!geometry) return;
  group.remove(...pieces);
  const trim = new THREE.Mesh(geometry, material);
  trim.userData.preciseBox = true;
  group.add(trim);
}

/** 一圈（或一段）沿甲片走的线 */
export function ringOn(sh: Shell, y: number, p0: number, p1: number, off: number, r: number, mat: THREE.Material, n = 48): THREE.Mesh {
  const pts: [number, number][] = [];
  for (let k = 0; k <= n; k++) pts.push([y, lerp(p0, p1, k / n)]);
  return tube(curveOn(sh.at, pts, off), r, mat);
}

/** 几件几何并成一件（有索引的和没有的不能并，先都拆开） */
export function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(
    parts.map((g) => {
      const n = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
      n.clearGroups();
      return n;
    }),
  )!;
}

/** 一段一段的截面放样：每一截是 z 处的一圈（宽、上高、下高），超椭圆。鞋、绦带用 */
export interface Rib {
  z: number;
  /** 半宽 */
  w: number;
  /** 底、顶的高 */
  y0: number;
  y1: number;
  /** 往旁边偏多少 */
  x?: number;
}
export function loft(ribs: Rib[], seg = 28, pow = 2.6): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = ribs.length;
  const ring = (r: Rib) => {
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const x = Math.sign(c) * Math.pow(Math.abs(c), 2 / pow) * r.w + (r.x ?? 0);
      const y = (r.y0 + r.y1) / 2 + (Math.sign(s) * Math.pow(Math.abs(s), 2 / pow) * (r.y1 - r.y0)) / 2;
      pos.push(x, y, r.z);
      uv.push((j / seg) * 1.4, r.z * 1.6);
    }
  };
  ribs.forEach(ring);
  const S = seg + 1;
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * S + j;
      const b = a + S;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  // 两头封口
  for (const [i, flip] of [[0, true], [n - 1, false]] as const) {
    const r = ribs[i];
    pos.push(r.x ?? 0, (r.y0 + r.y1) / 2, r.z);
    uv.push(0.5, r.z);
    const c = pos.length / 3 - 1;
    for (let j = 0; j < seg; j++) flip ? idx.push(c, i * S + j + 1, i * S + j) : idx.push(c, i * S + j, i * S + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 剪影、点区：看不见、不投影 */
export function pad(geo: THREE.BufferGeometry, parent: THREE.Object3D, at?: THREE.Vector3): THREE.Mesh {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ visible: false }));
  if (at) m.position.copy(at);
  m.userData.noShadow = true;
  parent.add(m);
  return m;
}
