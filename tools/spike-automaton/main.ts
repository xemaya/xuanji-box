/**
 * 样机：第七关「机关铜人」能不能用程序化 three.js 画到第一关的水准。
 * 独立页，不进游戏、不存档、没有声音。只读 src/ 里的渲染器、材质和书斋，不改它们。
 *
 * window.shot(name)  → docs/art/shots/_spike-L7/<name>.webp（只在 npm run dev 下能存）
 * window.sp          → 调试：seek(t)、view(name)、play()、pose 参数
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Stage } from '../../src/engine/stage';
import { gearGeometry, makeMats, type Mats, type TexName } from '../../src/game/mats';
import type { Ctx } from '../../src/game/ctx';

// ---------------------------------------------------------------- 小工具

const PI = Math.PI;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeIO = (t: number) => {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const easeSine = (t: number) => 0.5 - 0.5 * Math.cos(PI * clamp01(t));
/** 有分量的动作：慢起、走过头一点点、轻顿回位 */
const heavy = (t: number) => {
  t = clamp01(t);
  const a = 0.84;
  if (t < a) return 1.028 * easeIO(t / a);
  const u = (t - a) / (1 - a);
  return 1.028 - 0.028 * (1 - Math.pow(1 - u, 3));
};
const seg = (T: number, t0: number, t1: number) => clamp01((T - t0) / (t1 - t0));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function shadowed<T extends THREE.Object3D>(o: T): T {
  o.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return o;
}

// ---------------------------------------------------------------- 几何拼装

/** 自己写法线、顶点色、分组的几何拼装器 */
class GB {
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

/** 曲面上的一个点：位置 + 法线（所在部件的局部坐标） */
interface SurfPt {
  p: THREE.Vector3;
  n: THREE.Vector3;
}
type SurfFn = (a: number, b: number, off?: number) => SurfPt;

interface ShellSpec {
  /** 截面 [半径, 高]，自下而上 */
  prof: [number, number][];
  phi0?: number;
  phi1?: number;
  /** 板厚 */
  t?: number;
  sx?: number;
  sz?: number;
  rows?: number;
  seg?: number;
  /** 边缘磨亮的程度（顶点色） */
  wear?: number;
  uvP?: number;
  /** 带状贴图：u 绕一圈重复这么多次，v 从下沿到上沿 0..1 */
  band?: number;
}

/**
 * 回转甲片：截面绕 Y 轴转一段角度（phi=0 朝 +Z，phi 增大转向 +X），再按椭圆压扁，
 * 有厚度、有包边。身上所有的甲片、护臂、胫甲、腹环都是它。
 */
class Shell {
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
  /** 截面在高 y 处的 [半径, 切线] */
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
    // 截面内的外法线 (dy, -dr)，再按椭圆的逆缩放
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
    // 每行的弧长（uv 的 v 和离边远近）
    const arc: number[] = [0];
    for (let i = 1; i < R; i++) arc.push(arc[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = arc[R - 1];
    const tans = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(R - 1, i + 1)];
      return b.clone().sub(a).normalize();
    });
    const rMax = Math.max(...pts.map((p) => p.x));
    const phis: number[] = [];
    for (let j = 0; j <= S; j++) phis.push(lerp(this.phi0, this.phi1, j / S));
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
      return V(r * this.sx * Math.sin(phis[j]), y, r * this.sz * Math.cos(phis[j]));
    };
    const outer: number[][] = [];
    const inner: number[][] = [];
    gb.group(0);
    for (let i = 0; i < R; i++) {
      outer.push([]);
      for (let j = 0; j <= S; j++) {
        const n = this.normal(tans[i], phis[j]);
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
        const n = this.normal(tans[i], phis[j]).negate();
        inner[i].push(gb.vert(pos(i, j, true), n, (phis[j] * rMax) / P, arc[i] / P, 0.7));
      }
    }
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < S; j++) gb.quad(inner[i][j], inner[i][j + 1], inner[i + 1][j + 1], inner[i + 1][j]);
    // 包边：上下两圈
    gb.group(0);
    const rim = 1 + wear * 1.1;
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
        const ph = phis[j];
        const n = V(Math.cos(ph) * this.sx, 0, -Math.sin(ph) * this.sz)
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

/** 沿曲面上的一串 (a,b) 点走一条细管：包边、错金线都用它 */
function curveOn(fn: SurfFn, knots: [number, number][], off: number): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(
    knots.map(([a, b]) => fn(a, b, off).p),
    false,
    'centripetal',
  );
}
function tube(curve: THREE.Curve<THREE.Vector3>, r: number, mat: THREE.Material, closed = false): THREE.Mesh {
  const len = curve.getLength();
  return shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, Math.ceil(len / 0.015)), r, 6, closed), mat));
}

// ---------------------------------------------------------------- 材质

interface FigMats {
  bz: THREE.MeshStandardMaterial;
  bzIn: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  goldDim: THREE.MeshStandardMaterial;
  jade: THREE.MeshPhysicalMaterial;
  boxwood: THREE.MeshPhysicalMaterial;
  wood: THREE.MeshPhysicalMaterial;
  relief: THREE.MeshStandardMaterial;
  /** 甲片上的錾花：铜色 + 云纹浮雕当凹凸（借第一关的云纹贴图试效果） */
  relief2: THREE.MeshStandardMaterial;
  /** 箍带：借第二关的铜带纹样 */
  band: THREE.MeshStandardMaterial;
  pair: THREE.Material[];
}

function figMats(m: Mats, bandTex: THREE.Texture): FigMats {
  const bmap = m.tex.bronze.clone();
  bmap.wrapS = bmap.wrapT = THREE.MirroredRepeatWrapping;
  bmap.needsUpdate = true;
  const bz = new THREE.MeshStandardMaterial({
    map: bmap,
    bumpMap: bmap,
    bumpScale: 0.6,
    color: new THREE.Color(1.18, 0.98, 0.72),
    metalness: 0.85,
    roughness: 0.42,
    // 人形是圆柱、球面，纯金属在点光下只剩一条高光：让它多反一点屋里的环境
    envMapIntensity: 1.8,
  });
  // 自建几何带顶点色（边缘磨亮、凹处发暗），用这一份
  const bzv = bz.clone();
  bzv.vertexColors = true;
  const bzIn = new THREE.MeshStandardMaterial({
    map: bmap,
    color: new THREE.Color(0.42, 0.34, 0.25),
    metalness: 1,
    roughness: 0.6,
    vertexColors: true,
  });
  const dark = new THREE.MeshStandardMaterial({ map: bmap, color: new THREE.Color(0.36, 0.29, 0.22), metalness: 0.9, roughness: 0.42, envMapIntensity: 1.6 });
  const gold = m.gold;
  const goldDim = new THREE.MeshStandardMaterial({ color: 0xc9944a, metalness: 1, roughness: 0.32 });
  const jade = m.jade.clone();
  jade.emissiveIntensity = 0.25;
  const wtex = m.tex.wood.clone();
  wtex.wrapS = wtex.wrapT = THREE.MirroredRepeatWrapping;
  wtex.repeat.set(0.5, 0.5);
  wtex.needsUpdate = true;
  const boxwood = new THREE.MeshPhysicalMaterial({
    map: wtex,
    color: new THREE.Color(2.2, 1.55, 0.75),
    roughness: 0.5,
    clearcoat: 0.4,
    clearcoatRoughness: 0.35,
  });
  const relief = new THREE.MeshStandardMaterial({
    map: m.tex.qinglong,
    bumpMap: m.tex.qinglong,
    bumpScale: 4,
    color: new THREE.Color(1.9, 1.75, 1.45),
    metalness: 0.9,
    roughness: 0.46,
  });
  const cloud = m.tex.carving.clone();
  cloud.wrapS = cloud.wrapT = THREE.RepeatWrapping;
  cloud.repeat.set(2.2, 2.2);
  cloud.needsUpdate = true;
  const relief2 = bzv.clone();
  relief2.bumpMap = cloud;
  relief2.bumpScale = 2.4;
  const bt = bandTex.clone();
  bt.wrapS = THREE.RepeatWrapping;
  bt.wrapT = THREE.ClampToEdgeWrapping;
  bt.needsUpdate = true;
  const band = new THREE.MeshStandardMaterial({ map: bt, bumpMap: bt, bumpScale: 2.5, color: new THREE.Color(1.35, 1.15, 0.85), metalness: 0.9, roughness: 0.42, vertexColors: true, envMapIntensity: 1.6 });
  return { bz, bzIn, dark, gold, goldDim, jade, boxwood, wood: m.wood, relief, relief2, band, pair: [bzv, bzIn] };
}

// ---------------------------------------------------------------- 错金经脉 + 穴位

/** 经脉金线：沿线有一道「已经通了」的前沿，前沿处一点白金色的光 */
function flowMaterial(u: Record<string, THREE.IUniform>): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xc8954a, metalness: 1, roughness: 0.3, emissive: 0xff9a2a, emissiveIntensity: 1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aS;\nvarying float vS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFront, uBase, uLit, uHead;\nvarying float vS;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float dS = uFront - vS;
        float lit = smoothstep(-0.004, 0.03, dS);
        float head = exp(-dS * dS * 90.0) * smoothstep(-0.12, 0.0, dS);
        totalEmissiveRadiance = emissive * (uBase + lit * uLit) + vec3(1.0, 0.82, 0.55) * head * uHead;`,
      );
  };
  m.customProgramCacheKey = () => 'xj-flow';
  return m;
}

interface Acu {
  s: number;
  mat: THREE.MeshStandardMaterial;
  name: string;
}

class Circuit {
  u = { uFront: { value: -1 }, uBase: { value: 0.12 }, uLit: { value: 5.5 }, uHead: { value: 0 } };
  mat: THREE.MeshStandardMaterial;
  s = 0;
  private lastEnd: THREE.Vector3 | null = null;
  pieces: { curve: THREE.CatmullRomCurve3; parent: THREE.Object3D; s0: number; len: number }[] = [];
  acus: Acu[] = [];
  constructor(
    public name: string,
    private M: FigMats,
    public radius = 0.0068,
  ) {
    this.mat = flowMaterial(this.u);
  }
  /** 一段线：parent 局部坐标下的一串点。段与段之间跨关节的空隙也计入弧长 */
  piece(parent: THREE.Object3D, pts: THREE.Vector3[], acuAt: { k: number; name: string; n: THREE.Vector3; size?: number }[] = []): void {
    parent.updateWorldMatrix(true, false);
    const w0 = pts[0].clone().applyMatrix4(parent.matrixWorld);
    if (this.lastEnd) this.s += w0.distanceTo(this.lastEnd);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const len = curve.getLength();
    const segs = Math.max(8, Math.ceil(len / 0.012));
    const g = new THREE.TubeGeometry(curve, segs, this.radius, 6, false);
    const aS = new Float32Array(g.attributes.position.count);
    for (let k = 0; k < aS.length; k++) aS[k] = this.s + (Math.floor(k / 7) / segs) * len;
    g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.receiveShadow = true;
    parent.add(mesh);
    // 穴位落在第 k 个结点上
    const lens = curve.getLengths(400);
    for (const a of acuAt) {
      const kk = Math.round((400 * a.k) / (pts.length - 1));
      this.acu(parent, pts[a.k], a.n, this.s + lens[kk], a.name, a.size);
    }
    this.pieces.push({ curve, parent, s0: this.s, len });
    this.s += len;
    this.lastEnd = pts[pts.length - 1].clone().applyMatrix4(parent.matrixWorld);
  }
  /** 曲面上取点走一段 */
  on(parent: THREE.Object3D, fn: SurfFn, knots: ([number, number] | [number, number, string] | [number, number, string, number])[], off = 0.004): void {
    const pts = knots.map(([a, b]) => fn(a, b, off).p);
    const acus = knots.flatMap((k, i) => (k[2] ? [{ k: i, name: k[2], n: fn(k[0], k[1]).n, size: k[3] }] : []));
    this.piece(parent, pts, acus);
  }
  /** 穴位：金圈托一粒玉 */
  acu(parent: THREE.Object3D, p: THREE.Vector3, n: THREE.Vector3, s: number, name: string, size = 0.026): void {
    const g = new THREE.Group();
    g.position.copy(p).addScaledVector(n, 0.002);
    g.quaternion.setFromUnitVectors(V(0, 0, 1), n.clone().normalize());
    const mat = new THREE.MeshStandardMaterial({ color: 0x2c6e55, roughness: 0.25, metalness: 0.1, emissive: 0x6dffc0, emissiveIntensity: 0.12 });
    const bead = new THREE.Mesh(new THREE.SphereGeometry(size, 18, 10), mat);
    bead.scale.set(1, 1, 0.6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 1.15, size * 0.28, 8, 24), this.M.gold);
    g.add(bead, ring);
    parent.add(shadowed(g));
    this.acus.push({ s, mat, name });
  }
  /** 弧长 s 处的世界坐标 */
  posAt(s: number, out: THREE.Vector3): THREE.Vector3 | null {
    for (const p of this.pieces) {
      if (s >= p.s0 && s <= p.s0 + p.len) {
        p.curve.getPointAt(clamp01((s - p.s0) / p.len), out);
        return out.applyMatrix4(p.parent.matrixWorld);
      }
    }
    return null;
  }
  set(front: number, head: number, base = 0.12): void {
    this.u.uFront.value = front;
    this.u.uHead.value = head;
    this.u.uBase.value = base;
    for (const a of this.acus) {
      const d = front - a.s;
      const flash = d >= -0.01 ? Math.exp(-Math.max(0, d) * 5) * 7 : 0;
      const on = d >= -0.01 ? 2.2 : 0;
      a.mat.emissiveIntensity = 0.12 + on + flash;
    }
  }
}

// ---------------------------------------------------------------- 关节件

/** 轴：一根横穿的短轴 + 两头的金帽（axis 是轴向） */
function axle(M: FigMats, r: number, len: number, axis: 'x' | 'y' | 'z', cap = true): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 28), M.dark);
  g.add(body);
  // 轴毂上两道箍
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.12, len * 0.12, 28), M.bz);
    band.position.y = s * len * 0.36;
    g.add(band);
    if (cap) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 20, 10, 0, PI * 2, 0, PI / 2), M.gold);
      c.scale.y = 0.5;
      c.position.y = (s * len) / 2;
      if (s < 0) c.rotation.x = PI;
      g.add(c);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.78, r * 0.1, 8, 28), M.gold);
      ring.rotation.x = PI / 2;
      ring.position.y = (s * len) / 2;
      g.add(ring);
    }
  }
  if (axis === 'x') g.rotation.z = PI / 2;
  if (axis === 'z') g.rotation.x = PI / 2;
  return shadowed(g);
}

function rivet(M: FigMats, at: SurfPt, r = 0.014): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6, 0, PI * 2, 0, PI / 2), M.gold);
  m.position.copy(at.p);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), at.n);
  m.scale.y = 0.7;
  m.castShadow = true;
  return m;
}

function shellMesh(sh: Shell, M: FigMats, kind: 'plain' | 'relief' | 'band' = 'plain'): THREE.Mesh {
  const pair = kind === 'relief' ? [M.relief2, M.bzIn] : kind === 'band' ? [M.band, M.bzIn] : M.pair;
  return shadowed(new THREE.Mesh(sh.geo(), pair));
}

/** 圆角块，沿 -Y 收窄（指节、拇指） */
function taperBox(w: number, h: number, d: number, r: number, tip: number): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 2, r);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = clamp01((p.getY(i) + h / 2) / h);
    const s = lerp(tip, 1, k);
    p.setX(i, p.getX(i) * s);
    p.setZ(i, p.getZ(i) * s);
  }
  return g;
}

// ---------------------------------------------------------------- 手

interface Hand {
  root: THREE.Group;
  fingers: THREE.Group[][];
  thumb: { root: THREE.Group; segs: THREE.Group[] };
  /** 0 = 自然垂着微屈，1 = 张开 */
  set(open: number, t: number): void;
}

/**
 * 手（手腕局部坐标）：手指朝 -Y，掌心朝 -X（朝身体），拇指在 +Z。
 * 掌是一块圆角铜块加一片弧形手背甲；四指共用一根指根横轴；每节指节一只铰筒，背上一粒金铆。
 */
function buildHand(M: FigMats): Hand {
  const root = new THREE.Group();
  const wb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 24, 16), M.dark);
  root.add(wb);
  const palm = new THREE.Mesh(taperBox(0.075, 0.27, 0.23, 0.03, 1.08), M.bz);
  palm.position.set(-0.015, -0.17, 0);
  root.add(palm);
  // 掌心一片暗铜垫
  const pad = new THREE.Mesh(new RoundedBoxGeometry(0.02, 0.2, 0.17, 2, 0.008), M.dark);
  pad.position.set(-0.05, -0.19, -0.005);
  root.add(pad);
  // 手背甲
  const back = new Shell({ prof: [[0.19, -0.05], [0.2, -0.17], [0.196, -0.3]], phi0: PI / 2 - 0.62, phi1: PI / 2 + 0.62, t: 0.014, sz: 1.15, rows: 14, seg: 24, wear: 0.6 });
  const bm = shellMesh(back, M, 'relief');
  bm.position.x = -0.165;
  root.add(bm);
  for (const y of [-0.06, -0.29]) {
    const q: [number, number][] = [];
    for (let k = 0; k <= 10; k++) q.push([y, lerp(PI / 2 - 0.6, PI / 2 + 0.6, k / 10)]);
    root.add(tube(curveOn(back.at, q, 0.002), 0.005, M.gold).translateX(-0.165));
  }
  // 手背中间一粒玉（合谷不在肺经上，这里只是钮）
  root.add(rivet(M, back.at(-0.17, PI / 2 + 0.25, 0), 0.012).translateX(-0.165));
  // 指根横轴
  const rod = axle(M, 0.022, 0.25, 'z');
  rod.position.set(-0.01, -0.315, 0);
  root.add(rod);

  const fingers: THREE.Group[][] = [];
  const zs = [0.084, 0.028, -0.028, -0.083];
  const sc = [1, 1.08, 1.02, 0.84];
  const L = [0.13, 0.09, 0.075];
  zs.forEach((z, fi) => {
    const segsG: THREE.Group[] = [];
    let parent: THREE.Object3D = root;
    let y0 = -0.315;
    for (let k = 0; k < 3; k++) {
      const len = L[k] * sc[fi];
      const g = new THREE.Group();
      g.position.set(k === 0 ? -0.01 : 0, y0, k === 0 ? z : 0);
      parent.add(g);
      const w = 0.047 - k * 0.004;
      const body = new THREE.Mesh(taperBox(0.05 - k * 0.004, len - 0.012, w, k === 2 ? 0.02 : 0.013, k === 2 ? 0.7 : 0.88), M.bz);
      body.position.y = -len / 2 - 0.004;
      g.add(body);
      if (k > 0) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, w * 1.06, 16), M.dark);
        barrel.rotation.x = PI / 2;
        g.add(barrel);
      }
      // 指背的金铆
      const rv = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 6), M.gold);
      rv.position.set(0.023 - k * 0.002, -0.016, 0);
      g.add(rv);
      if (k === 2) {
        const nail = new THREE.Mesh(new RoundedBoxGeometry(0.01, 0.03, w * 0.6, 2, 0.004), M.gold);
        nail.position.set(0.016, -len + 0.03, 0);
        g.add(nail);
      }
      segsG.push(g);
      parent = g;
      y0 = -len;
    }
    fingers.push(segsG);
  });

  // 拇指：根上一粒球铰，两节
  const tRoot = new THREE.Group();
  tRoot.position.set(-0.03, -0.1, 0.105);
  root.add(tRoot);
  const tball = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 12), M.dark);
  tRoot.add(tball);
  const tSegs: THREE.Group[] = [];
  {
    let parent: THREE.Object3D = tRoot;
    const TL = [0.12, 0.085, 0.075];
    let y0 = 0;
    for (let k = 0; k < 3; k++) {
      const g = new THREE.Group();
      g.position.y = y0;
      parent.add(g);
      const w = 0.054 - k * 0.005;
      const body = new THREE.Mesh(taperBox(0.054 - k * 0.004, TL[k] - 0.012, w, k === 2 ? 0.022 : 0.015, k === 2 ? 0.72 : 0.88), M.bz);
      body.position.y = -TL[k] / 2 - 0.004;
      g.add(body);
      if (k > 0) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, w * 1.06, 16), M.dark);
        barrel.rotation.x = PI / 2;
        g.add(barrel);
      }
      if (k === 2) {
        const nail = new THREE.Mesh(new RoundedBoxGeometry(0.01, 0.032, w * 0.6, 2, 0.004), M.gold);
        nail.position.set(0.018, -TL[k] + 0.032, 0);
        g.add(nail);
      }
      tSegs.push(g);
      parent = g;
      y0 = -TL[k];
    }
  }
  shadowed(root);

  const d0 = V(-0.3, -0.78, 0.55).normalize();
  const d1 = V(0.05, -0.45, 0.9).normalize();
  const c0 = V(-0.7, 0, -0.7).normalize();
  const basis = new THREE.Matrix4();
  const set = (open: number, t: number) => {
    // 四指：先后错开一点，食指先张
    const RELAX = [
      [0.16, 0.26, 0.22],
      [0.24, 0.38, 0.3],
      [0.32, 0.46, 0.36],
      [0.42, 0.55, 0.42],
    ];
    fingers.forEach((f, i) => {
      const k = clamp01(open * 1.25 - i * 0.08);
      const curl = RELAX[i].map((r, j) => lerp(r, -0.06 + j * 0.02, easeIO(k)));
      const spread = lerp([-0.03, 0, 0.03, 0.08][i], [-0.17, -0.05, 0.07, 0.19][i], easeIO(k));
      f[0].rotation.set(spread, 0, -curl[0]);
      f[1].rotation.z = -curl[1];
      f[2].rotation.z = -curl[2];
    });
    const tk = easeIO(clamp01(open * 1.2 - 0.1));
    const d = d0.clone().lerp(d1, tk).normalize();
    const Y = d.clone().negate();
    const X = c0.clone().sub(d.clone().multiplyScalar(c0.dot(d))).normalize().negate();
    const Z = X.clone().cross(Y);
    basis.makeBasis(X, Y, Z);
    tRoot.quaternion.setFromRotationMatrix(basis);
    tSegs[0].rotation.z = 0;
    tSegs[1].rotation.z = -lerp(0.32, 0.02, tk);
    tSegs[2].rotation.z = -lerp(0.3, -0.05, tk);
    void t;
  };
  set(0, 0);
  return { root, fingers, thumb: { root: tRoot, segs: tSegs }, set };
}

// ---------------------------------------------------------------- 面具

/**
 * 面具：一张贴在椭球上的高度场。fx∈[-W(fy),W(fy)]，fy∈[-1(下巴),1(额顶)]。
 * 眉骨压出一道硬棱，鼻梁一条直脊，眼窝里嵌玉，嘴是一道刻线加上下唇。
 */
const MK = { yc: 0.47, hh: 0.4, hw: 0.29 };
const MASK_W: [number, number][] = [
  [-1.0, 0.4],
  [-0.86, 0.6],
  [-0.62, 0.78],
  [-0.3, 0.88],
  [0.0, 0.97],
  [0.3, 1.0],
  [0.7, 0.88],
  [1.0, 0.66],
];
function maskHalfW(fy: number): number {
  for (let i = 0; i < MASK_W.length - 1; i++) {
    const [y0, w0] = MASK_W[i];
    const [y1, w1] = MASK_W[i + 1];
    if (fy <= y1) return lerp(w0, w1, easeSine((fy - y0) / (y1 - y0)));
  }
  return MASK_W[MASK_W.length - 1][1];
}
const g2 = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
/** 眼睛（玉）的上缘 */
const EYE = { x: 0.4, y: 0.1, w: 0.2, h: 0.055 };
function maskRelief(fx: number, fy: number): number {
  const ax = Math.abs(fx);
  let d = 0;
  // 眉骨：一道拱，下沿是硬棱
  const bt = clamp01((ax - 0.05) / 0.85);
  const browY = 0.3 + 0.075 * Math.sin(PI * Math.pow(bt, 0.8));
  const browW = ss(0.02, 0.12, ax) * (1 - ss(0.8, 0.97, ax));
  const dy = fy - browY;
  const brow = dy >= 0 ? Math.exp(-((dy / 0.2) ** 2)) : ss(-0.05, 0, dy);
  d += 0.05 * brow * browW;
  // 眼窝
  d -= 0.046 * g2(ax, fy, 0.4, 0.1, 0.27, 0.15);
  // 眼睑：杏仁形的开口，上睑一道棱
  const ex = (ax - EYE.x) / EYE.w;
  const inEye = Math.max(0, 1 - ex * ex);
  const lidTop = EYE.y + EYE.h * Math.sqrt(inEye) * (1 + 0.25 * ex);
  d += 0.014 * Math.exp(-(((fy - lidTop - 0.03) / 0.035) ** 2)) * ss(0, 0.2, inEye);
  const lidBot = EYE.y - EYE.h * 0.55 * Math.sqrt(inEye);
  d += 0.008 * Math.exp(-(((fy - lidBot + 0.025) / 0.03) ** 2)) * ss(0, 0.2, inEye);
  // 鼻：额心起一条直脊，到鼻尖最高
  const nt = clamp01((0.34 - fy) / 0.66);
  const nw = 0.05 + 0.11 * nt;
  const nh = 0.012 + 0.105 * Math.pow(nt, 1.5);
  const np = Math.max(0, 1 - ax / nw);
  d += nh * Math.pow(np, 0.85) * ss(-0.42, -0.3, fy) * ss(0.2, 0.36, 0.7 - fy + 0.0);
  d += 0.022 * g2(fx, fy, 0, -0.3, 0.09, 0.07);
  d += 0.02 * g2(ax, fy, 0.14, -0.31, 0.07, 0.06);
  // 颧
  d += 0.022 * g2(ax, fy, 0.55, -0.04, 0.24, 0.22);
  d -= 0.012 * g2(ax, fy, 0.5, -0.42, 0.2, 0.18);
  // 人中
  d -= 0.006 * Math.exp(-((fx / 0.035) ** 2)) * ss(-0.52, -0.46, fy) * (1 - ss(-0.4, -0.34, fy));
  // 嘴
  const my = -0.6;
  const mW = 1 - ss(0.2, 0.33, ax);
  const bow = 0.012 * Math.exp(-(((ax - 0.07) / 0.05) ** 2));
  d += 0.02 * Math.exp(-(((fy - (my + 0.055 + bow - 0.035 * (ax / 0.3) ** 2)) / 0.04) ** 2)) * mW;
  d += 0.024 * Math.exp(-(((fy - (my - 0.075)) / 0.05) ** 2)) * (1 - ss(0.14, 0.27, ax));
  d -= 0.026 * Math.exp(-(((fy - (my - 0.005 - 0.03 * (ax / 0.3) ** 2)) / 0.013) ** 2)) * mW;
  // 下巴
  d += 0.03 * g2(fx, fy, 0, -0.86, 0.3, 0.14);
  // 额顶后收、太阳穴微凹
  d -= 0.46 * Math.max(0, fy - 0.5) ** 2;
  d -= 0.012 * g2(ax, fy, 0.86, 0.35, 0.14, 0.25);
  return d;
}
function maskBaseZ(X: number, Y: number): number {
  const q = 1 - (X / 0.345) ** 2 - ((Y - 0.47) / 0.9) ** 2;
  return -0.03 + 0.31 * Math.sqrt(Math.max(0.02, q));
}
const maskPos = (fx: number, fy: number) => {
  const X = fx * MK.hw;
  const Y = MK.yc + fy * MK.hh;
  return V(X, Y, maskBaseZ(X, Y) + maskRelief(fx, fy));
};
const maskAt: SurfFn = (fx, fy, off = 0) => {
  const e = 0.004;
  const p = maskPos(fx, fy);
  const du = maskPos(fx + e, fy).sub(maskPos(fx - e, fy));
  const dv = maskPos(fx, fy + e).sub(maskPos(fx, fy - e));
  const n = du.cross(dv).normalize();
  return { p: p.addScaledVector(n, off), n };
};

function maskGeo(): THREE.BufferGeometry {
  const C = 110;
  const R = 130;
  const T = 0.026;
  const gb = new GB();
  const front: number[][] = [];
  const backI: number[][] = [];
  const fxy = (i: number, j: number): [number, number] => {
    const fy = -1 + (2 * i) / (R - 1);
    const u = -1 + (2 * j) / (C - 1);
    return [u * maskHalfW(fy), fy];
  };
  const cav = (fx: number, fy: number) => {
    const e = 0.045;
    const c = maskRelief(fx, fy);
    const a = (maskRelief(fx + e, fy) + maskRelief(fx - e, fy) + maskRelief(fx, fy + e) + maskRelief(fx, fy - e)) / 4;
    return c - a;
  };
  gb.group(0);
  for (let i = 0; i < R; i++) {
    front.push([]);
    for (let j = 0; j < C; j++) {
      const [fx, fy] = fxy(i, j);
      const s = maskAt(fx, fy);
      const edge = Math.min(j, C - 1 - j, i, R - 1 - i);
      const col = Math.min(1.6, Math.max(0.35, 1 + cav(fx, fy) * 110)) * (edge < 2 ? 1.3 : 1);
      front[i].push(gb.vert(s.p, s.n, (fx * MK.hw) / 0.7 + 0.5, (fy * MK.hh) / 0.7, col));
    }
  }
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) gb.quad(front[i][j], front[i][j + 1], front[i + 1][j + 1], front[i + 1][j]);
  gb.group(1);
  for (let i = 0; i < R; i++) {
    backI.push([]);
    for (let j = 0; j < C; j++) {
      const [fx, fy] = fxy(i, j);
      const s = maskAt(fx, fy);
      const X = fx * MK.hw;
      const Y = MK.yc + fy * MK.hh;
      const b = V(X, Y, maskBaseZ(X, Y) - T);
      backI[i].push(gb.vert(b, s.n.clone().negate(), 0, 0, 0.6));
    }
  }
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) gb.quad(backI[i][j], backI[i][j + 1], backI[i + 1][j + 1], backI[i + 1][j]);
  // 一圈包边
  gb.group(0);
  const ring: [number, number][] = [];
  for (let j = 0; j < C; j++) ring.push([0, j]);
  for (let i = 1; i < R; i++) ring.push([i, C - 1]);
  for (let j = C - 2; j >= 0; j--) ring.push([R - 1, j]);
  for (let i = R - 2; i > 0; i--) ring.push([i, 0]);
  ring.push([0, 0]);
  const cen = V(0, MK.yc, 0);
  const a: number[] = [];
  const b: number[] = [];
  for (const [i, j] of ring) {
    const pf = V(gb.p[front[i][j] * 3], gb.p[front[i][j] * 3 + 1], gb.p[front[i][j] * 3 + 2]);
    const pb = V(gb.p[backI[i][j] * 3], gb.p[backI[i][j] * 3 + 1], gb.p[backI[i][j] * 3 + 2]);
    const n = pf.clone().sub(cen).setZ(0).normalize();
    a.push(gb.vert(pf, n, 0, 0, 1.35));
    b.push(gb.vert(pb, n, 0, 0.02, 1.35));
  }
  for (let k = 0; k < a.length - 1; k++) gb.quad(a[k], a[k + 1], b[k + 1], b[k]);
  return gb.build();
}

// ---------------------------------------------------------------- 铜人

interface Arm {
  root: THREE.Group;
  swing: THREE.Group;
  abd: THREE.Group;
  /** 上臂绕自身转（披膊不跟着转） */
  hum: THREE.Group;
  elbow: THREE.Group;
  twist: THREE.Group;
  wrist: THREE.Group;
  upper: THREE.Group;
  fore: THREE.Group;
  hand: Hand;
  shell: { up: Shell; fore: Shell };
}

interface Leg {
  root: THREE.Group;
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
  thigh: Shell;
  shin: Shell;
  foot: THREE.Group;
}

const SH = { x: 0.78, y: 4.42 };
const HIP = { x: 0.3, y: 2.86 };
const CHEST: [number, number][] = [
  [0.46, 3.56],
  [0.56, 3.74],
  [0.625, 3.98],
  [0.64, 4.2],
  [0.605, 4.42],
  [0.49, 4.57],
  [0.3, 4.66],
];
const CHEST_SZ = 0.66;

function buildArm(M: FigMats, side: 1 | -1): Arm {
  const root = new THREE.Group();
  root.scale.x = side;
  const swing = new THREE.Group();
  swing.position.set(SH.x, SH.y, 0);
  root.add(swing);
  const abd = new THREE.Group();
  swing.add(abd);
  const upper = new THREE.Group();
  abd.add(upper);
  // 肩球（大半罩在披膊里）
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.19, 32, 20), M.dark);
  upper.add(ball);
  // 披膊：一片圆顶 + 两片叠甲，罩住肩球外侧，前缘留出一道让经脉走
  const pa0 = PI / 2 - 1.42;
  const pa1 = PI / 2 + 1.5;
  const paulG = new THREE.Group();
  paulG.position.set(0.02, 0.0, 0);
  paulG.rotation.z = 0.14;
  upper.add(paulG);
  const paul: [number, number][][] = [
    [
      [0.05, 0.29],
      [0.16, 0.27],
      [0.255, 0.19],
      [0.305, 0.07],
      [0.318, -0.04],
    ],
    [
      [0.302, -0.02],
      [0.312, -0.09],
      [0.31, -0.16],
    ],
    [
      [0.29, -0.13],
      [0.298, -0.2],
      [0.294, -0.27],
    ],
  ];
  paul.forEach((pr, i) => {
    const sh = new Shell({ prof: pr, phi0: pa0, phi1: pa1, t: 0.02, sz: 0.94, rows: i === 0 ? 26 : 12, seg: 48, wear: 0.55 });
    paulG.add(shellMesh(sh, M, 'relief'));
    const yb = pr[pr.length - 1][1] + 0.008;
    const pts: [number, number][] = [];
    for (let k = 0; k <= 24; k++) pts.push([yb, lerp(pa0 + 0.015, pa1 - 0.015, k / 24)]);
    paulG.add(tube(curveOn(sh.at, pts, 0.003), 0.0075, M.gold));
    if (i === 0) {
      // 圆顶上一圈铆钉、一道錾线
      for (let k = 0; k < 7; k++) paulG.add(rivet(M, sh.at(0.15, lerp(pa0 + 0.25, pa1 - 0.25, k / 6), 0), 0.012));
      const q: [number, number][] = [];
      for (let k = 0; k <= 24; k++) q.push([0.205, lerp(pa0 + 0.1, pa1 - 0.1, k / 24)]);
      paulG.add(tube(curveOn(sh.at, q, 0.002), 0.005, M.goldDim));
    }
  });
  // 上臂（装在 hum 上：上臂能绕自身转，披膊留在原处）
  const hum = new THREE.Group();
  upper.add(hum);
  const up = new Shell({
    prof: [
      [0.12, -0.86],
      [0.145, -0.64],
      [0.168, -0.4],
      [0.165, -0.14],
    ],
    t: 0.03,
    sz: 0.92,
    rows: 24,
    seg: 48,
  });
  hum.add(shellMesh(up, M));
  {
    const pts: [number, number][] = [];
    for (let k = 0; k <= 40; k++) pts.push([-0.82, (k / 40) * PI * 2]);
    hum.add(tube(curveOn(up.at, pts, 0.004), 0.011, M.gold));
  }
  // 肘
  const elbow = new THREE.Group();
  elbow.position.y = -0.95;
  hum.add(elbow);
  const fore = new THREE.Group();
  elbow.add(fore);
  const ehub = axle(M, 0.082, 0.27, 'x');
  fore.add(ehub);
  const cop = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 12, 0, PI * 2, 0, PI / 2.2), M.bz);
  cop.rotation.x = -PI / 2;
  cop.position.z = -0.05;
  cop.scale.set(0.95, 1.1, 0.75);
  fore.add(shadowed(cop));
  const fs = new Shell({
    prof: [
      [0.12, -0.1],
      [0.138, -0.28],
      [0.118, -0.55],
      [0.088, -0.75],
    ],
    t: 0.026,
    sz: 0.9,
    rows: 22,
    seg: 48,
  });
  fore.add(shellMesh(fs, M));
  // 护臂（外侧一片）
  const br = new Shell({
    prof: [
      [0.152, -0.22],
      [0.148, -0.45],
      [0.128, -0.68],
    ],
    phi0: PI / 2 - 1.0,
    phi1: PI / 2 + 1.3,
    t: 0.018,
    sz: 0.92,
    rows: 16,
    seg: 32,
    wear: 0.55,
  });
  fore.add(shellMesh(br, M, 'relief'));
  for (const y of [-0.215, -0.685]) {
    const pts: [number, number][] = [];
    for (let k = 0; k <= 16; k++) pts.push([y, lerp(PI / 2 - 0.98, PI / 2 + 1.28, k / 16)]);
    fore.add(tube(curveOn(br.at, pts, 0.003), 0.007, M.gold));
  }
  for (const y of [-0.3, -0.6]) fore.add(rivet(M, br.at(y, PI / 2 + 0.15, 0)));
  // 腕
  const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.02, 10, 32), M.gold);
  wristRing.rotation.x = PI / 2;
  wristRing.position.y = -0.76;
  fore.add(wristRing);
  const twist = new THREE.Group();
  twist.position.y = -0.82;
  fore.add(twist);
  const wrist = new THREE.Group();
  twist.add(wrist);
  const hand = buildHand(M);
  wrist.add(hand.root);
  shadowed(root);
  return { root, swing, abd, hum, elbow, twist, wrist, upper, fore, hand, shell: { up, fore: fs } };
}

function buildLeg(M: FigMats, side: 1 | -1): Leg {
  const root = new THREE.Group();
  root.scale.x = side;
  const hip = new THREE.Group();
  hip.position.set(HIP.x, HIP.y, 0);
  root.add(hip);
  hip.add(new THREE.Mesh(new THREE.SphereGeometry(0.19, 28, 18), M.dark));
  const thigh = new Shell({
    prof: [
      [0.14, -1.16],
      [0.18, -0.88],
      [0.24, -0.42],
      [0.245, -0.14],
    ],
    t: 0.03,
    sz: 0.95,
    rows: 26,
    seg: 52,
  });
  hip.add(shellMesh(thigh, M));
  // 腿甲（前片）
  const tp = new Shell({
    prof: [
      [0.268, -0.2],
      [0.265, -0.5],
      [0.21, -0.92],
    ],
    phi0: -1.05,
    phi1: 1.25,
    t: 0.02,
    sz: 0.95,
    rows: 18,
    seg: 36,
    wear: 0.5,
  });
  hip.add(shellMesh(tp, M, 'relief'));
  for (const y of [-0.195, -0.915]) {
    const pts: [number, number][] = [];
    for (let k = 0; k <= 16; k++) pts.push([y, lerp(-1.03, 1.23, k / 16)]);
    hip.add(tube(curveOn(tp.at, pts, 0.003), 0.008, M.gold));
  }
  const knee = new THREE.Group();
  knee.position.y = -1.27;
  hip.add(knee);
  knee.add(axle(M, 0.085, 0.3, 'x'));
  const kcap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 28, 14, 0, PI * 2, 0, PI / 2.1), M.bz);
  kcap.rotation.x = PI / 2;
  kcap.position.z = 0.03;
  kcap.scale.set(0.95, 1.2, 0.75);
  const krim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 8, 40), M.gold);
  krim.position.z = 0.03;
  krim.scale.set(0.95, 1.2, 1);
  knee.add(krim);
  knee.add(shadowed(kcap));
  const shin = new Shell({
    prof: [
      [0.1, -1.2],
      [0.118, -0.92],
      [0.172, -0.5],
      [0.16, -0.14],
    ],
    t: 0.028,
    sz: 1.0,
    rows: 24,
    seg: 48,
  });
  knee.add(shellMesh(shin, M));
  const gr = new Shell({
    prof: [
      [0.19, -0.2],
      [0.185, -0.55],
      [0.135, -1.05],
    ],
    phi0: -1.15,
    phi1: 1.3,
    t: 0.02,
    sz: 1.0,
    rows: 18,
    seg: 36,
    wear: 0.5,
  });
  knee.add(shellMesh(gr, M, 'relief'));
  for (const y of [-0.195, -1.045]) {
    const pts: [number, number][] = [];
    for (let k = 0; k <= 16; k++) pts.push([y, lerp(-1.13, 1.28, k / 16)]);
    knee.add(tube(curveOn(gr.at, pts, 0.003), 0.008, M.gold));
  }
  const ankle = new THREE.Group();
  ankle.position.y = -1.3;
  knee.add(ankle);
  ankle.add(axle(M, 0.06, 0.22, 'x'));
  const foot = new THREE.Group();
  ankle.add(foot);
  const sole = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.13, 0.36, 3, 0.04), M.bz);
  sole.position.set(0, -0.2, 0.05);
  foot.add(sole);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 12, 0, PI * 2, 0, PI / 2), M.bz);
  top.scale.set(0.95, 0.75, 1.5);
  top.position.set(0, -0.14, 0.06);
  foot.add(top);
  const toe = new THREE.Group();
  toe.position.set(0, -0.215, 0.23);
  foot.add(toe);
  const tb = new THREE.Mesh(new RoundedBoxGeometry(0.23, 0.1, 0.14, 3, 0.04), M.bz);
  tb.position.set(0, -0.0, 0.07);
  toe.add(tb);
  toe.add(axle(M, 0.03, 0.24, 'x', false));
  const tline = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.006, 0.006), M.gold);
  tline.position.set(0, 0.051, 0.07);
  toe.add(tline);
  shadowed(root);
  return { root, hip, knee, ankle, thigh, shin, foot };
}

interface Automaton {
  root: THREE.Group;
  arms: { L: Arm; R: Arm };
  legs: { L: Leg; R: Leg };
  head: THREE.Group;
  door: THREE.Group;
  needle: THREE.Group;
  needleAt: SurfPt;
  lung: Circuit;
  circuits: Circuit[];
  gears: { mesh: THREE.Object3D; ratio: number }[];
  innerLight: THREE.PointLight;
  heart: THREE.MeshStandardMaterial;
  eyes: THREE.MeshPhysicalMaterial;
}

function buildAutomaton(M: FigMats): Automaton {
  const root = new THREE.Group();
  const torso = new THREE.Group();
  root.add(torso);

  // ---- 胯 + 甲裙 ----
  const pelvis = new Shell({
    prof: [
      [0.36, 2.66],
      [0.47, 2.8],
      [0.5, 2.98],
      [0.45, 3.16],
    ],
    t: 0.03,
    sz: 0.74,
    rows: 22,
    seg: 64,
  });
  torso.add(shellMesh(pelvis, M));
  // 腰带：一圈宽金箍
  const belt = new Shell({
    prof: [
      [0.47, 3.08],
      [0.485, 3.13],
      [0.47, 3.2],
    ],
    t: 0.03,
    sz: 0.76,
    rows: 8,
    seg: 96,
    wear: 0.3,
    band: 7,
  });
  torso.add(shellMesh(belt, M, 'band'));
  for (const y of [3.085, 3.195]) {
    const pts: [number, number][] = [];
    for (let k = 0; k <= 64; k++) pts.push([y, (k / 64) * PI * 2]);
    torso.add(tube(curveOn(belt.at, pts, 0.002), 0.009, M.gold));
  }
  // 带扣
  {
    const plate = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.15, 0.04, 2, 0.015), M.gold);
    const at = belt.at(3.14, 0, 0.012);
    plate.position.copy(at.p);
    torso.add(plate);
  }
  // 甲裙：左右后三片
  for (const [p0, p1] of [
    [0.45, 1.85],
    [-1.85, -0.45],
    [2.0, 4.28],
  ]) {
    const sk = new Shell({
      prof: [
        [0.5, 3.08],
        [0.55, 2.88],
        [0.59, 2.66],
      ],
      phi0: p0,
      phi1: p1,
      t: 0.022,
      sz: 0.8,
      rows: 18,
      seg: 30,
      wear: 0.55,
    });
    torso.add(shellMesh(sk, M, 'relief'));
    const pts: [number, number][] = [];
    for (let k = 0; k <= 20; k++) pts.push([2.675, lerp(p0 + 0.02, p1 - 0.02, k / 20)]);
    torso.add(tube(curveOn(sk.at, pts, 0.003), 0.009, M.gold));
    // 甲片的横缝
    for (const y of [2.95, 2.8]) {
      const q: [number, number][] = [];
      for (let k = 0; k <= 20; k++) q.push([y, lerp(p0 + 0.02, p1 - 0.02, k / 20)]);
      torso.add(tube(curveOn(sk.at, q, 0.002), 0.005, M.goldDim));
    }
  }

  // ---- 腹：三道套环 ----
  const hoops: Shell[] = [];
  [
    [3.16, 3.36, 0.4],
    [3.31, 3.5, 0.42],
    [3.45, 3.64, 0.445],
  ].forEach(([y0, y1, r]) => {
    const h = new Shell({
      prof: [
        [r - 0.02, y0],
        [r + 0.012, y0 + 0.05],
        [r + 0.02, (y0 + y1) / 2 + 0.03],
        [r, y1],
      ],
      t: 0.026,
      sz: 0.72,
      rows: 14,
      seg: 96,
      wear: 0.3,
      band: 6,
    });
    hoops.push(h);
    torso.add(shellMesh(h, M, 'band'));
  });

  // ---- 胸：前两扇（中缝合口）+ 后半 ----
  const chest = (p0: number, p1: number, wear = 0.45) => new Shell({ prof: CHEST, phi0: p0, phi1: p1, t: 0.03, sz: CHEST_SZ, rows: 36, seg: 40, wear });
  const doorL = chest(0.012, PI / 2);
  const doorR = chest(-PI / 2, -0.012);
  const backH = chest(PI / 2, (PI * 3) / 2);
  const dl = new THREE.Group();
  torso.add(dl);
  dl.add(shellMesh(doorL, M));
  torso.add(shellMesh(backH, M, 'relief'));
  // 右扇装在合页上
  const hingeX = -0.64;
  const door = new THREE.Group();
  door.position.set(hingeX, 0, 0);
  torso.add(door);
  const dr = new THREE.Group();
  dr.position.set(-hingeX, 0, 0);
  door.add(dr);
  dr.add(shellMesh(doorR, M));
  // 合缝两边的金边（任脉）
  const ys: number[] = [];
  for (let k = 0; k <= 24; k++) ys.push(lerp(3.58, 4.62, k / 24));
  dl.add(tube(curveOn(doorL.at, ys.map((y) => [y, 0.03]), 0.003), 0.009, M.gold));
  dr.add(tube(curveOn(doorR.at, ys.map((y) => [y, -0.03]), 0.003), 0.009, M.gold));
  // 领口、下沿的金边
  for (const [sh, g, p0, p1] of [
    [doorL, dl, 0.02, PI / 2],
    [doorR, dr, -PI / 2, -0.02],
    [backH, torso, PI / 2, (PI * 3) / 2],
  ] as [Shell, THREE.Group, number, number][]) {
    for (const y of [3.575, 4.635]) {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 24; k++) pts.push([y, lerp(p0, p1, k / 24)]);
      g.add(tube(curveOn(sh.at, pts, 0.004), 0.01, M.gold));
    }
  }
  // 两侧合缝：左侧一列铆钉，右侧是合页
  for (const y of [3.75, 3.95, 4.15, 4.35]) torso.add(rivet(M, backH.at(y, PI / 2 + 0.05, 0), 0.016));
  for (const y of [3.82, 4.28]) {
    const k = axle(M, 0.03, 0.14, 'y', true);
    k.position.set(hingeX - 0.02, y, 0.0);
    torso.add(k);
  }
  // 护心镜：两面铜浮雕圆镜（明光甲的样子），乳中穴落在镜心
  const mirror = (sh: Shell, g: THREE.Group, phi: number) => {
    const at = sh.at(4.08, phi, 0.0);
    const m = new THREE.Group();
    m.position.copy(at.p);
    m.quaternion.setFromUnitVectors(V(0, 0, 1), at.n);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 48), M.relief);
    disc.rotation.x = PI / 2;
    disc.position.z = 0.012;
    const bez = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.016, 10, 56), M.gold);
    bez.position.z = 0.022;
    m.add(disc, bez);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), M.gold);
      s.position.set(Math.cos(a) * 0.23, Math.sin(a) * 0.23, 0.012);
      m.add(s);
    }
    g.add(shadowed(m));
    return m;
  };
  const mirL = mirror(doorL, dl, 0.62);
  const mirR = mirror(doorR, dr, -0.62);
  // 胸腔：内壁、底板、顶板、木心、齿轮、脊轴
  const cavity = new THREE.Group();
  torso.add(cavity);
  {
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 48), M.dark);
    floor.scale.z = CHEST_SZ;
    floor.position.y = 3.6;
    cavity.add(floor);
    const ceil = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 48), M.dark);
    ceil.scale.z = CHEST_SZ;
    ceil.position.y = 4.55;
    cavity.add(ceil);
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 16), M.dark);
    spine.position.set(0, 4.05, -0.26);
    cavity.add(spine);
    // 横梁通两肩
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 16), M.dark);
    beam.rotation.z = PI / 2;
    beam.position.set(0, 4.42, -0.14);
    cavity.add(beam);
  }
  const heartMat = new THREE.MeshStandardMaterial({ color: 0x2c6e55, roughness: 0.3, metalness: 0.1, emissive: 0x6dffc0, emissiveIntensity: 0.3 });
  const heart = new THREE.Group();
  heart.position.set(-0.24, 4.02, 0.02);
  cavity.add(heart);
  {
    const core = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0.0, -0.24],
          [0.08, -0.23],
          [0.11, -0.17],
          [0.095, -0.12],
          [0.13, -0.06],
          [0.145, 0.02],
          [0.12, 0.1],
          [0.135, 0.14],
          [0.09, 0.2],
          [0.06, 0.24],
          [0.0, 0.25],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        40,
      ),
      M.boxwood,
    );
    heart.add(core);
    for (const y of [-0.12, 0.1]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(y < 0 ? 0.097 : 0.122, 0.008, 8, 40), M.gold);
      band.rotation.x = PI / 2;
      band.position.y = y;
      heart.add(band);
    }
    const bi = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.025, 12, 32), heartMat);
    bi.position.set(0, 0.02, 0.15);
    heart.add(bi);
    const bez = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.008, 8, 32), M.gold);
    bez.position.set(0, 0.02, 0.145);
    heart.add(bez);
  }
  const gears: { mesh: THREE.Object3D; ratio: number }[] = [];
  const gearAt = (teeth: number, r: number, x: number, y: number, z: number, ratio: number, mat: THREE.Material, axis: 'z' | 'y' = 'z') => {
    const g = new THREE.Mesh(gearGeometry(teeth, r, 0.035, 0.03), mat);
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    if (axis === 'y') holder.rotation.x = PI / 2;
    holder.add(g);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 16), M.gold);
    hub.rotation.x = PI / 2;
    holder.add(hub);
    cavity.add(shadowed(holder));
    gears.push({ mesh: g, ratio });
  };
  // 右半边（开扇后看得见的那半）：木心居中，背后一枚大轮，上下咬着小轮；顶上一枚卧轮通向两肩的横梁
  gearAt(20, 0.22, -0.2, 4.12, -0.2, 1, M.bz);
  gearAt(11, 0.12, -0.47, 4.32, -0.13, -20 / 11, M.goldDim);
  gearAt(10, 0.11, -0.44, 3.8, -0.12, -2, M.goldDim);
  gearAt(9, 0.1, 0.0, 3.76, -0.13, -20 / 9, M.bz);
  gearAt(16, 0.17, -0.12, 4.47, -0.05, 1.3, M.bz, 'y');
  gearAt(12, 0.13, 0.28, 4.25, -0.12, -1.5, M.goldDim);
  {
    // 连杆：从卧轮拉到左肩
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.72, 10), M.gold);
    rod.position.set(0.22, 4.44, -0.05);
    rod.rotation.z = PI / 2 - 0.12;
    cavity.add(rod);
    // 木心的托架
    const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 8, 40, PI), M.dark);
    yoke.position.set(-0.24, 4.02, 0.02);
    yoke.rotation.z = PI;
    cavity.add(yoke);
  }
  const innerLight = new THREE.PointLight(0xffb070, 0, 1.6, 1.6);
  innerLight.position.set(-0.15, 4.1, 0.38);
  torso.add(innerLight);

  // ---- 颈 ----
  [
    [4.6, 0.25, 0.08],
    [4.68, 0.21, 0.08],
    [4.76, 0.185, 0.08],
  ].forEach(([y, r, h]) => {
    const n = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r, h, 40), M.bz);
    n.scale.z = 0.92;
    n.position.y = y;
    torso.add(shadowed(n));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, 0.009, 8, 40), M.gold);
    ring.rotation.x = PI / 2;
    ring.position.y = y + h / 2;
    ring.scale.y = 0.92;
    torso.add(ring);
  });

  // ---- 头 ----
  const head = new THREE.Group();
  head.position.y = 4.82;
  torso.add(head);
  const cran = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), M.bz);
  cran.scale.set(0.31, 0.47, 0.33);
  cran.position.set(0, 0.5, -0.08);
  // 错金眉：沿眉骨下沿一道金线
  for (const sgn of [-1, 1]) {
    const pts: [number, number][] = [];
    for (let k = 0; k <= 14; k++) {
      const ax = lerp(0.1, 0.8, k / 14);
      const bt = clamp01((ax - 0.05) / 0.85);
      pts.push([sgn * ax, 0.3 + 0.075 * Math.sin(PI * Math.pow(bt, 0.8)) - 0.004]);
    }
    head.add(tube(curveOn(maskAt, pts, 0.002), 0.0045, M.gold));
  }
  head.add(shadowed(cran));
  // 发丝：后脑一排錾线，从颈后梳上去收进发髻
  {
    const grooveMat = new THREE.MeshStandardMaterial({ color: 0x1c130b, metalness: 0.6, roughness: 0.7 });
    const C = V(0, 0.5, -0.08);
    const E = V(0.31, 0.47, 0.33);
    const on = (th: number, a: number, off: number) => {
      const dir = V(Math.sin(th) * Math.sin(a), Math.cos(th), Math.sin(th) * Math.cos(a));
      const p = V(C.x + E.x * dir.x, C.y + E.y * dir.y, C.z + E.z * dir.z);
      const n = V(dir.x / E.x, dir.y / E.y, dir.z / E.z).normalize();
      return p.addScaledVector(n, off);
    };
    // 一圈发丝收进发髻；面具上缘就是发际
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * PI * 2;
      const fr = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      const th1 = fr < 0.95 ? 0.66 : fr < 1.35 ? lerp(0.66, 2.2, (fr - 0.95) / 0.4) : 2.2;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 12; k++) pts.push(on(lerp(0.36, th1, k / 12), a, 0.0005));
      head.add(tube(new THREE.CatmullRomCurve3(pts), 0.004, grooveMat));
    }
  }
  const mask = shadowed(new THREE.Mesh(maskGeo(), M.pair));
  head.add(mask);
  // 眼：嵌玉
  const eyeMat = M.jade.clone();
  eyeMat.emissiveIntensity = 0.16;
  for (const s of [-1, 1]) {
    const fx = s * EYE.x;
    const at = maskAt(fx, EYE.y - 0.005, -0.006);
    const e = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), eyeMat);
    e.scale.set(EYE.w * MK.hw * 0.98, EYE.h * MK.hh * 1.25, 0.018);
    e.position.copy(at.p);
    e.quaternion.setFromUnitVectors(V(0, 0, 1), at.n);
    e.rotateZ(s * 0.1);
    head.add(e);
  }
  // 发髻 + 冠 + 簪
  {
    const bun = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0.0, 0.0],
          [0.12, 0.0],
          [0.14, 0.05],
          [0.13, 0.12],
          [0.08, 0.17],
          [0.0, 0.18],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        40,
      ),
      M.bz,
    );
    bun.position.set(0, 0.9, -0.12);
    head.add(shadowed(bun));
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.05, 40, 1, true), M.gold);
    crown.position.set(0, 0.94, -0.12);
    head.add(crown);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.5, 12), M.gold);
    pin.rotation.z = PI / 2;
    pin.position.set(0, 1.0, -0.12);
    head.add(pin);
    for (const s of [-1, 1]) {
      const j = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), M.jade);
      j.position.set(s * 0.25, 1.0, -0.12);
      head.add(j);
    }
  }
  // 耳：一只齿轮毂（转头时跟着转）
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(s * 0.3, 0.47, -0.07);
    eg.rotation.y = (s * PI) / 2;
    const gear = new THREE.Mesh(gearGeometry(16, 0.085, 0.03, 0.02), M.bz);
    eg.add(gear);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 20), M.gold);
    hub.rotation.x = PI / 2;
    hub.position.z = 0.015;
    eg.add(hub);
    head.add(shadowed(eg));
    ears.push(gear);
  }
  // 印堂一粒玉
  {
    const at = maskAt(0, 0.4, 0.0);
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 10), M.jade);
    g.scale.z = 0.6;
    g.position.copy(at.p);
    head.add(g);
  }

  // ---- 四肢 ----
  const L = buildArm(M, 1);
  const R = buildArm(M, -1);
  torso.add(L.root, R.root);
  const LL = buildLeg(M, 1);
  const LR = buildLeg(M, -1);
  LL.hip.rotation.y = 0.08;
  LR.hip.rotation.y = 0.08;
  root.add(LL.root, LR.root);

  // 针
  const needle = new THREE.Group();
  {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.62, 10), M.gold);
    shaft.rotation.x = PI / 2;
    shaft.position.z = 0.31 + 0.03;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.03, 10), M.gold);
    tip.rotation.x = -PI / 2;
    tip.position.z = 0.015;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 14), M.goldDim);
    handle.rotation.x = PI / 2;
    handle.position.z = 0.65 + 0.12;
    needle.add(shaft, tip, handle);
    // 针柄绕丝
    for (let i = 0; i < 14; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0035, 6, 16), M.gold);
      r.position.z = 0.67 + i * 0.015;
      needle.add(r);
    }
    const tail = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.005, 8, 20), M.gold);
    tail.rotation.y = PI / 2;
    tail.position.z = 0.91;
    needle.add(tail);
  }
  torso.add(shadowed(needle));

  // ---- 经脉 ----
  root.updateMatrixWorld(true);
  const circuits: Circuit[] = [];
  const lung = new Circuit('手太阴', M);
  {
    // 胸：中府 → 云门 → 肩前
    lung.on(dl, doorL.at, [
      [4.3, 1.02, '中府', 0.03],
      [4.4, 1.16, '云门'],
      [4.44, 1.36],
    ]);
    // 上臂前侧
    lung.on(L.hum, L.shell.up.at, [
      [-0.2, 0.06],
      [-0.4, 0.04, '天府'],
      [-0.56, 0.02, '侠白'],
      [-0.82, 0.0],
    ]);
    // 肘：尺泽（肘轴前面）
    lung.piece(L.fore, [V(0, 0.04, 0.126), V(0, -0.04, 0.128)], [{ k: 1, name: '尺泽', n: V(0, 0, 1) }]);
    // 前臂：桡侧（前、偏掌心）
    lung.on(L.fore, L.shell.fore.at, [
      [-0.13, -0.15],
      [-0.3, -0.28, '孔最'],
      [-0.55, -0.36, '列缺'],
      [-0.72, -0.4, '太渊'],
    ]);
    // 掌根 → 鱼际（拇指根）
    const h = L.hand;
    lung.piece(h.root, [V(-0.02, -0.03, 0.1), V(-0.024, -0.06, 0.119), V(-0.028, -0.082, 0.121)]);
    // 拇指三节（拇指的 +Z 面）
    const TL = [0.12, 0.085, 0.075];
    h.thumb.segs.forEach((sg, k) => {
      const x = 0.027 - k * 0.002;
      const pts = [V(x, -0.012, 0.012), V(x - 0.001, -TL[k] * 0.5, 0.012), V(x - 0.003, -TL[k] + (k === 2 ? 0.034 : 0.012), 0.012)];
      lung.piece(sg, pts, k === 0 ? [{ k: 1, name: '鱼际', n: V(1, 0, 0), size: 0.014 }] : k === 2 ? [{ k: 2, name: '少商', n: V(1, 0, 0.3).normalize(), size: 0.013 }] : []);
    });
  }
  circuits.push(lung);
  // 右臂的肺经（对称，不演）
  const lungR = new Circuit('手太阴右', M);
  lungR.on(dr, doorR.at, [
    [4.3, -1.02, '中府'],
    [4.4, -1.16],
    [4.44, -1.36],
  ]);
  lungR.on(R.hum, R.shell.up.at, [
    [-0.2, 0.06],
    [-0.4, 0.04, '天府'],
    [-0.82, 0.0],
  ]);
  lungR.on(R.fore, R.shell.fore.at, [
    [-0.13, -0.15],
    [-0.4, -0.3, '孔最'],
    [-0.72, -0.4, '太渊'],
  ]);
  circuits.push(lungR);
  // 足阳明：脸 → 足（左右两条）
  for (const s of [1, -1] as const) {
    const st = new Circuit(s > 0 ? '足阳明' : '足阳明右', M);
    const door = s > 0 ? dl : dr;
    const dsh = s > 0 ? doorL : doorR;
    // 脸上走侧缘：头维 → 下关 → 颊车 → 大迎（不从眼下直落，免得像泪痕）
    st.on(head, maskAt, [
      [s * 0.78, 0.78, '头维', 0.014],
      [s * 0.88, 0.45],
      [s * 0.9, 0.12, '下关', 0.014],
      [s * 0.84, -0.25],
      [s * 0.7, -0.55, '颊车', 0.014],
      [s * 0.5, -0.8],
      [s * 0.36, -0.93],
    ]);
    // 颈侧
    st.piece(torso, [V(s * 0.17, 4.84, 0.12), V(s * 0.2, 4.74, 0.14), V(s * 0.22, 4.64, 0.15)], [{ k: 1, name: '人迎', n: V(s * 0.6, 0, 0.8).normalize(), size: 0.016 }]);
    // 胸：缺盆 → 乳中（护心镜心）→ 乳根
    st.on(door, dsh.at, [
      [4.6, s * 0.52, '缺盆'],
      [4.45, s * 0.6],
      [4.31, s * 0.62],
    ]);
    {
      const at = (s > 0 ? mirL : mirR).position.clone();
      const n = V(0, 0, 1).applyQuaternion((s > 0 ? mirL : mirR).quaternion);
      st.piece(door, [at.clone().addScaledVector(n, 0.03).add(V(0, 0.1, 0)), at.clone().addScaledVector(n, 0.031), at.clone().addScaledVector(n, 0.03).add(V(0, -0.1, 0))], [{ k: 1, name: '乳中', n, size: 0.03 }]);
    }
    st.on(door, dsh.at, [
      [3.85, s * 0.62],
      [3.72, s * 0.58, '乳根'],
      [3.6, s * 0.55],
    ]);
    // 腹环
    hoops
      .slice()
      .reverse()
      .forEach((h, i) => {
        const y1 = [3.6, 3.46, 3.32][i];
        st.on(torso, h.at, [
          [y1, s * 0.5],
          [y1 - 0.06, s * 0.5, i === 1 ? '天枢' : ''],
          [y1 - 0.12, s * 0.5],
        ]);
      });
    st.on(torso, pelvis.at, [
      [3.0, s * 0.52],
      [2.9, s * 0.5, '气冲'],
      [2.8, s * 0.48],
    ]);
    const leg = s > 0 ? LL : LR;
    st.on(leg.hip, leg.thigh.at, [
      [-0.2, 0.3],
      [-0.35, 0.28, '髀关'],
      [-0.62, 0.25, '伏兔'],
      [-0.9, 0.3],
      [-1.12, 0.4],
    ]);
    st.piece(leg.knee, [V(0.07, 0.04, 0.135), V(0.075, -0.02, 0.14), V(0.08, -0.08, 0.13)], [{ k: 1, name: '犊鼻', n: V(0.4, 0, 1).normalize(), size: 0.02 }]);
    st.on(leg.knee, leg.shin.at, [
      [-0.2, 0.5],
      [-0.36, 0.48, '足三里'],
      [-0.6, 0.42, '条口'],
      [-0.85, 0.35, '丰隆'],
      [-1.15, 0.2],
    ]);
    st.piece(leg.foot, [V(0.02, -0.06, 0.1), V(0.02, -0.08, 0.17), V(0.03, -0.11, 0.22)], [{ k: 0, name: '解溪', n: V(0, 0.7, 0.7).normalize(), size: 0.018 }]);
    circuits.push(st);
  }
  // 中府的针位
  const needleAt = doorL.at(4.3, 1.02, 0);
  needle.position.copy(needleAt.p);
  needle.quaternion.setFromUnitVectors(V(0, 0, 1), needleAt.n);

  shadowed(root);
  // 线是自发光的，不投影
  for (const c of circuits) for (const p of c.pieces) p.parent.children.forEach((ch) => {
    if ((ch as THREE.Mesh).material === c.mat) ch.castShadow = false;
  });
  return { root, arms: { L, R }, legs: { L: LL, R: LR }, head, door, needle, needleAt, lung, circuits, gears, innerLight, heart: heartMat, eyes: eyeMat };
}

// ---------------------------------------------------------------- 座

function buildPedestal(m: Mats, M: FigMats): THREE.Group {
  const g = new THREE.Group();
  const prof: [number, number][] = [
    [0.0, 0.0],
    [1.28, 0.0],
    [1.32, 0.05],
    [1.22, 0.1],
    [1.12, 0.16],
    [1.04, 0.22],
    [1.04, 0.36],
    [1.14, 0.42],
    [1.24, 0.48],
    [1.25, 0.53],
    [1.18, 0.56],
    [0.0, 0.56],
  ];
  const body = new THREE.Mesh(
    new THREE.LatheGeometry(
      prof.map(([r, y]) => new THREE.Vector2(r, y)),
      96,
    ),
    m.wood,
  );
  g.add(body);
  // 束腰一圈浮雕
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.13, 96, 1, true), m.carved);
  band.position.y = 0.29;
  g.add(band);
  for (const [y, r] of [
    [0.05, 1.325],
    [0.505, 1.255],
    [0.225, 1.05],
    [0.355, 1.05],
  ]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 120), m.gold);
    t.rotation.x = PI / 2;
    t.position.y = y;
    g.add(t);
  }
  // 顶上一面铜盘
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.04, 0.04, 96), M.dark);
  plate.position.y = 0.58;
  g.add(plate);
  const pr = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.01, 8, 120), m.gold);
  pr.rotation.x = PI / 2;
  pr.position.y = 0.601;
  g.add(pr);
  return shadowed(g);
}

// ---------------------------------------------------------------- 场景

const SET = '_spike-L7';

async function loadTex(): Promise<Record<TexName, THREE.Texture>> {
  const names: TexName[] = ['wood', 'bronze', 'table', 'room', 'paper', 'carving', 'zhuque', 'qinglong', 'baihu', 'xuanwu'];
  const loader = new THREE.TextureLoader();
  const out = {} as Record<TexName, THREE.Texture>;
  await Promise.all(
    names.map(
      (n) =>
        new Promise<void>((res) => {
          loader.load(
            `/tex/${n}.webp`,
            (t) => {
              t.colorSpace = THREE.SRGBColorSpace;
              t.anisotropy = 8;
              out[n] = t;
              res();
            },
            undefined,
            () => {
              out[n] = new THREE.Texture();
              res();
            },
          );
        }),
    ),
  );
  return out;
}

function sparkTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,250,235,1)');
  gr.addColorStop(0.2, 'rgba(255,215,140,0.8)');
  gr.addColorStop(0.5, 'rgba(255,150,50,0.18)');
  gr.addColorStop(1, 'rgba(255,120,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface View {
  target: [number, number, number];
  yaw: number;
  pitch: number;
  dist: number;
  fov?: number;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const stage = new Stage(canvas);
  const tex = await loadTex();
  const mats = makeMats(tex);
  const bandTex = await new THREE.TextureLoader().loadAsync('/tex/l2_band.webp');
  bandTex.colorSpace = THREE.SRGBColorSpace;
  bandTex.anisotropy = 8;
  const M = figMats(mats, bandTex);

  // 书斋：直接用游戏的 buildRoom（只喂它要的几样）
  let roomOk = false;
  try {
    const { buildRoom } = await import('../../src/game/room');
    const stub = {
      stage,
      mats,
      rig: { add() {}, current: { id: 'none' } },
      state: { has: () => true, set() {}, get: (_k: string, d: unknown) => d },
      input: { add() {}, remove() {} },
      inv: { add() {} },
      sfx: { paper() {} },
      hud: { showNote: async () => {}, say() {} },
    } as unknown as Ctx;
    const room = buildRoom(stub);
    room.setNight(0);
    // 铜人左前方添一支矮烛：给腿和脸一个暖色的侧光（ART：可以给主角器物加一盏局部补光）
    room.addCandle(-2.7, 2.0, 1.4, 16);
    roomOk = true;
  } catch (e) {
    console.warn('书斋搭不起来，退回自摆的灯', e);
  }
  if (!roomOk) {
    const s = stage.scene;
    const key = new THREE.SpotLight(0xffd7a3, 420, 40, 0.5, 0.85, 1.7);
    key.position.set(4.5, 11, 6.5);
    key.target.position.set(0, 1.4, 0);
    key.castShadow = true;
    s.add(key, key.target);
    const moon = new THREE.DirectionalLight(0x7f9be8, 0.75);
    moon.position.set(-7, 6, -8);
    s.add(moon, new THREE.HemisphereLight(0x5a4a3a, 0x0c0806, 0.55));
    const c = new THREE.PointLight(0xff9a4a, 34, 18, 1.8);
    c.position.set(-5.6, 2.5, -2.4);
    s.add(c);
  }

  const ped = buildPedestal(mats, M);
  stage.scene.add(ped);
  const fig = buildAutomaton(M);
  fig.root.position.y = 0.6;
  stage.scene.add(fig.root);
  // 铜人边上补一支烛（第一关的匣子也是烛在左后方）
  const candleLight = new THREE.PointLight(0xff9a4a, 0, 9, 1.8);
  stage.scene.add(candleLight);

  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTexture(), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, color: new THREE.Color(3, 2.6, 2), toneMapped: false }));
  spark.scale.set(0.3, 0.3, 1);
  spark.visible = false;
  stage.scene.add(spark);

  // ---------------------------------------------------------- 姿势与时间线
  const { L, R } = fig.arms;
  const sEnd = fig.lung.s;
  const pose = {
    T: 0,
    playing: false,
    // 可以在控制台里覆盖
    over: {} as Record<string, number>,
  };
  const REST = { swing: -0.06, abd: 0.1, hum: 0, elbow: -0.3, twist: 0.12, wrist: 0.04 };
  const restArm = (a: Arm, k: number) => {
    a.swing.rotation.y = REST.swing;
    a.abd.rotation.z = REST.abd;
    a.hum.rotation.y = REST.hum;
    a.elbow.rotation.x = REST.elbow;
    a.twist.rotation.y = REST.twist;
    a.wrist.rotation.z = REST.wrist;
    a.hand.set(0, k);
  };
  const tl = {
    needleIn: [0.6, 1.9] as const,
    push: [1.9, 2.1] as const,
    flow: [2.1, 4.8] as const,
    raise: [5.0, 7.6] as const,
    open: [6.5, 7.9] as const,
    head: [5.3, 7.4] as const,
    latch: [8.4, 8.65] as const,
    door: [8.65, 10.6] as const,
    end: 11.5,
  };
  const wp = V();
  const apply = (T: number) => {
    const o = pose.over;
    restArm(R, 0);
    restArm(L, 0);
    // 针
    const nIn = easeIO(seg(T, ...tl.needleIn));
    const nPush = easeIO(seg(T, ...tl.push));
    const d = lerp(0.75, 0.02, nIn) - 0.06 * nPush;
    fig.needle.position.copy(fig.needleAt.p).addScaledVector(fig.needleAt.n, d);
    fig.needle.visible = T > 0.05 || o.needle === 1;
    // 光
    const fk = easeSine(seg(T, ...tl.flow));
    const front = T < tl.push[1] ? (nPush > 0.5 ? 0.02 : -1) : lerp(0.02, sEnd + 0.05, fk);
    const flowing = T > tl.flow[0] && T < tl.flow[1] + 0.2;
    fig.lung.set(front, flowing ? 6 : 0);
    if (flowing && fig.lung.posAt(Math.min(front, sEnd - 0.001), wp)) {
      spark.visible = true;
      spark.position.copy(wp);
      const pulse = 1 + 0.25 * Math.sin(T * 40);
      spark.scale.setScalar(0.32 * pulse);
    } else spark.visible = false;
    // 抬臂
    const rk = heavy(seg(T, ...tl.raise));
    // 上臂平举向外、略向前；肘向上屈，小臂竖起，掌心朝前张开
    L.swing.rotation.y = lerp(REST.swing, o.swing ?? -0.5, rk);
    L.abd.rotation.z = lerp(REST.abd, o.abd ?? 1.12, rk);
    L.hum.rotation.y = lerp(REST.hum, o.hum ?? 1.4, rk);
    L.elbow.rotation.x = lerp(REST.elbow, o.elbow ?? -1.3, rk);
    L.twist.rotation.y = lerp(REST.twist, o.twist ?? -0.35, rk);
    L.wrist.rotation.z = lerp(REST.wrist, o.wrist ?? 0.2, rk);
    L.hand.set(easeIO(seg(T, ...tl.open)), T);
    // 头转向抬起的手
    const hk = heavy(seg(T, ...tl.head));
    fig.head.rotation.y = lerp(0, o.headYaw ?? 0.42, hk);
    fig.head.rotation.x = lerp(0.05, o.headPitch ?? -0.04, hk);
    // 开胸
    const latch = Math.sin(PI * seg(T, ...tl.latch));
    const dk = heavy(seg(T, ...tl.door));
    fig.door.rotation.y = -(o.door ?? 1.95) * dk - 0.03 * latch;
    fig.innerLight.intensity = 2.2 * dk;
    fig.heart.emissiveIntensity = 0.2 + 1.1 * dk;
    const spin = 0.9 * rk + Math.max(0, T - tl.door[0]) * 0.8;
    for (const g of fig.gears) g.mesh.rotation.z = spin * g.ratio;
    // 眼：通了以后亮一点
    fig.eyes.emissiveIntensity = 0.16 + 1.0 * clamp01((front - sEnd) * 20) * (1 - 0.0);
  };

  // ---------------------------------------------------------- 机位
  const views: Record<string, View> = {
    full: { target: [0, 3.62, 0], yaw: 0.62, pitch: 0.2, dist: 10.6 },
    face: { target: [0.0, 5.9, 0.1], yaw: -0.38, pitch: 0.04, dist: 2.4 },
    hand: { target: [1.0, 2.95, 0.2], yaw: 0.25, pitch: -0.05, dist: 1.5 },
    handOpen: { target: [2.02, 5.45, 0.82], yaw: 0.28, pitch: 0.06, dist: 1.45 },
    xform: { target: [0.6, 4.85, 0.2], yaw: 0.55, pitch: 0.24, dist: 5.8 },
    chest: { target: [-0.22, 4.25, 0.1], yaw: -0.08, pitch: 0.1, dist: 2.9 },
    back: { target: [0, 3.55, 0], yaw: 2.6, pitch: 0.12, dist: 15.5 },
  };
  const cam = { target: V(0, 3.5, 0), yaw: 0.42, pitch: 0.12, dist: 15.5 };
  const placeCam = () => {
    const c = stage.camera;
    const cp = Math.cos(cam.pitch);
    c.position.set(cam.target.x + cam.dist * Math.sin(cam.yaw) * cp, cam.target.y + cam.dist * Math.sin(cam.pitch), cam.target.z + cam.dist * Math.cos(cam.yaw) * cp);
    c.lookAt(cam.target);
  };
  const view = (name: string) => {
    const v = views[name];
    if (!v) return `没有 ${name}：${Object.keys(views).join(' ')}`;
    cam.target.set(...v.target);
    cam.yaw = v.yaw;
    cam.pitch = v.pitch;
    cam.dist = v.dist;
    placeCam();
    return 'ok';
  };
  view('full');

  stage.onUpdate((dt) => {
    if (pose.playing) {
      pose.T += dt;
      if (pose.T > tl.end) pose.playing = false;
    }
    apply(pose.T);
    placeCam();
    fig.root.updateMatrixWorld(true);
  });

  // ---------------------------------------------------------- 手动环视
  let drag: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => (drag = { x: e.clientX, y: e.clientY }));
  window.addEventListener('pointerup', () => (drag = null));
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    cam.yaw -= (e.clientX - drag.x) * 0.006;
    cam.pitch = Math.max(-0.4, Math.min(1.3, cam.pitch + (e.clientY - drag.y) * 0.004));
    drag = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('wheel', (e) => {
    cam.dist = Math.max(0.8, Math.min(30, cam.dist * (1 + e.deltaY * 0.001)));
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      pose.T = 0;
      pose.playing = true;
    }
    const names = Object.keys(views);
    const i = Number(e.key) - 1;
    if (i >= 0 && i < names.length) view(names[i]);
  });

  // ---------------------------------------------------------- 截图
  const render = () => {
    apply(pose.T);
    placeCam();
    stage.step(1 / 60);
  };
  const shot = async (name: string): Promise<string> => {
    render();
    const cv = stage.renderer.domElement;
    const W = 1024;
    const H = Math.round((cv.height / cv.width) * W);
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    off.getContext('2d')!.drawImage(cv, 0, 0, W, H);
    const blob = await new Promise<Blob | null>((r) => off.toBlob(r, 'image/webp', 0.92));
    if (!blob) return '截图失败';
    const res = await fetch(`/__shot?set=${SET}&name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
    return res.ok ? await res.text() : `存盘失败 ${res.status}`;
  };
  const w = window as unknown as Record<string, unknown>;
  w.shot = shot;
  w.sp = {
    stage,
    fig,
    pose,
    tl,
    views,
    cam,
    view,
    sEnd,
    seek: (t: number) => {
      pose.playing = false;
      pose.T = t;
      render();
      return t;
    },
    play: () => {
      pose.T = 0;
      pose.playing = true;
    },
    render,
    candle: (x: number, y: number, z: number, i: number) => {
      candleLight.position.set(x, y, z);
      candleLight.intensity = i;
    },
    roomOk,
  };
  stage.start();
}

void boot();
