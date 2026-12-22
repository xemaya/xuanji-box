import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Mats } from '../mats';
import { ITEMS7 } from './items7';
import { L7_ITEM, ORGANS, type Organ } from './logic';
import { envScale, l7Image, useL7Tex } from './tex7';

/**
 * 第七关的机关铜人（造型见 docs/levels/L7/DESIGN.md「造型」）。
 *
 * 几何拼装器、回转甲片、经线流光、胸腹甲片和箍带从样机 tools/spike-automaton/main.ts 复制改写
 * （样机是另一个代理的文件，只读）。照 G1 设计评审改了的：没有腿，下身一口八片铜袍；
 * 展脚幞头、宋代杖头傀儡式的圆脸；手是錾花铜板，右手一柄宽片铜扇；颈、左肩、右肩、右腕四个小展脚拨舌；
 * 一面护心镜当胸扇的扣；胸腔里是五个形状各异的脏腑槽，没有齿轮；所有自发光都是暖金。
 *
 * 坐标：铜人自己的局部空间，转座底面 y = 0、座面 y = 0.6，面朝 +Z，它自己的左手在 +X。
 */

const PI = Math.PI;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeSine = (t: number) => 0.5 - 0.5 * Math.cos(PI * clamp01(t));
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

// =====================================================================
//  几何拼装（样机原样）
// =====================================================================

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
  t?: number;
  sx?: number;
  sz?: number;
  rows?: number;
  seg?: number;
  wear?: number;
  uvP?: number;
  band?: number;
}

/** 回转甲片：截面绕 Y 轴转一段角度（phi=0 朝 +Z，phi 增大转向 +X），再按椭圆压扁，有厚度、有包边 */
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

function curveOn(fn: SurfFn, knots: [number, number][], off: number): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(
    knots.map(([a, b]) => fn(a, b, off).p),
    false,
    'centripetal',
  );
}
function tube(curve: THREE.Curve<THREE.Vector3>, r: number, mat: THREE.Material, closed = false): THREE.Mesh {
  const steps = curve instanceof THREE.LineCurve3 ? 1 : Math.max(8, Math.ceil(curve.getLength() / 0.015));
  return shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, steps, r, 6, closed), mat));
}

/** 铆钉和嵌线只随所在甲片运动。装配时按材质并成一件，铰链和拨舌各自保留。 */
function fuseTrim(group: THREE.Group, material: THREE.Material) {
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
function ringOn(sh: Shell, y: number, p0: number, p1: number, off: number, r: number, mat: THREE.Material, n = 48): THREE.Mesh {
  const pts: [number, number][] = [];
  for (let k = 0; k <= n; k++) pts.push([y, lerp(p0, p1, k / n)]);
  return tube(curveOn(sh.at, pts, off), r, mat);
}

// =====================================================================
//  材质
// =====================================================================

export interface FigMats {
  bz: THREE.MeshStandardMaterial;
  bzIn: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  goldDim: THREE.MeshStandardMaterial;
  /** 錾花甲片（AI 錾花铜当凹凸） */
  relief: THREE.MeshStandardMaterial;
  band: THREE.MeshStandardMaterial;
  pair: THREE.Material[];
  /** 铜面：和铜身同一张底，但纹样缩成细砂、凹凸压平（第三轮之后：脸上满是缠枝錾纹，像花纹皮肤；铜像的脸是磨光的） */
  facePair: THREE.Material[];
  reliefPair: THREE.Material[];
  bandPair: THREE.Material[];
  boxwood: THREE.MeshPhysicalMaterial;
  groove: THREE.MeshStandardMaterial;
  eye: THREE.MeshPhysicalMaterial;
  slot: THREE.MeshStandardMaterial;
  /** 黑漆：幞头、展脚、四个小展脚拨舌 */
  lacquer: THREE.MeshPhysicalMaterial;
  /** 铜骨：关节、颈环、手、扇、槽板、头球（几何体没有顶点色，材质不开 vertexColors） */
  bone: THREE.MeshStandardMaterial;
  boneRelief: THREE.MeshStandardMaterial;
  /** 扇面：薄铜折成褶，平着着色（一褶一面，明暗相间），两面都画 */
  leaf: THREE.MeshStandardMaterial;
  /** 护心镜的镜背（AI 铜镜背浮雕） */
  mirror: THREE.MeshStandardMaterial;
  /** 胸甲、背甲：鱼子地缠枝錾花（第三轮美术评审：胸甲要有母题的錾花，纹样尺度缩小） */
  chased: THREE.MeshStandardMaterial;
  /** 铜袍八片：每片一块纹样板（鹤、云、莲，边框如意角） */
  robe: THREE.MeshStandardMaterial;
  /** 胸扇上双龙拱镜的龙（黑底抠出来，贴花投在胸扇上） */
  dragon: THREE.MeshStandardMaterial;
  /** 脸面板的框、合页（箍带那份铜，不读顶点色） */
  trim: THREE.MeshStandardMaterial;
  /** 把手的青玉：全身只有能动的地方用它 */
  jade: THREE.MeshPhysicalMaterial;
  /** 小展脚的哑黑 */
  matte: THREE.MeshStandardMaterial;
  /** 玉环下的红穗 */
  silk: THREE.MeshStandardMaterial;
}

/**
 * 旧铜：凹处的铜绿（G3 第一轮美术评审要旧铜和绿锈；第三轮说成块的红褐、铜绿像迷彩，只留凹处）。
 * - 铜绿：錾纹凹处（贴图暗的地方），按物体空间噪声断断续续，不是金属、糙；
 * 用物体空间坐标，铜人转身、抬臂时锈跟着件走，不会在表面上流动。
 */
/**
 * 老铜的主次（G4 第 1 条，照第六关钟的做法）：贴图暗的大半压成暗褐橄榄的老铜，凹处更暗；
 * 只有贴图最亮的那一截（錾纹、浮雕凸起的地方）磨出金。lo…hi 是贴图线性亮度的门槛，gold 是磨出来的金有多足。
 */
export interface Tone {
  lo: number;
  hi: number;
  gold: number;
  /** 老铜底再乘多少（壳的里面、缝更暗） */
  base?: number;
}

function patina(mat: THREE.MeshStandardMaterial, k = 1, tone?: Tone): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPatina = { value: k };
    sh.uniforms.uTone = { value: new THREE.Vector3(tone?.lo ?? 0, tone?.hi ?? 1, tone ? tone.gold : -1) };
    sh.uniforms.uToneBase = { value: tone?.base ?? 1 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPat;
uniform float uPatina;
float patHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float patNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(patHash(i), patHash(i + vec3(1, 0, 0)), f.x), mix(patHash(i + vec3(0, 1, 0)), patHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(patHash(i + vec3(0, 0, 1)), patHash(i + vec3(1, 0, 1)), f.x), mix(patHash(i + vec3(0, 1, 1)), patHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float patK = 0.0;
uniform vec3 uTone;
uniform float uToneBase;
float toneHi = 0.0;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
#ifdef USE_MAP
if (uTone.z >= 0.0) {
  float tl = dot(sampledDiffuseColor.rgb, vec3(0.333));
  toneHi = smoothstep(uTone.x, uTone.y, tl);
  // 底：暗褐橄榄（贴图本身很橙，乘不出橄榄色，往一个定的老铜色上靠，留三成贴图自己的色相），凹处压到三成五
  float shade = 0.35 + 0.65 * smoothstep(0.0, uTone.x, tl);
  vec3 olive = mix(diffuseColor.rgb * 0.5, vec3(0.115, 0.078, 0.033), 0.7) * shade * uToneBase;
  // 凸：磨出来的金，带一点贴图自己的明暗
  vec3 gold = vec3(0.58, 0.38, 0.14) * (0.8 + 0.4 * clamp(tl / max(uTone.y, 0.01), 0.0, 1.5));
  diffuseColor.rgb = mix(olive, gold, toneHi * uTone.z);
}
#endif
{
  // 凹处按贴图自己的明暗认（錾纹槽底最暗的一成）。原来按乘过底色的颜色认，暗铜底色整片都在门槛上，锈成了大块
#ifdef USE_MAP
  float lum = dot(sampledDiffuseColor.rgb, vec3(0.333));
#else
  float lum = 0.5;
#endif
  float n2 = patNoise(vPat * 3.4 + 11.0) * 0.6 + patNoise(vPat * 9.0 + 5.0) * 0.4;
  // 第三轮美术评审：红褐、铜绿成块像迷彩——只留凹处的铜绿，大面不再起斑
  float crev = smoothstep(0.035, 0.015, lum);
#ifdef USE_COLOR
  // 面上的深凹处：眼窝、鼻翼、嘴角（maskGeo 的凹度顶点色 < 0.65）。壳的里面是 0.7，不算——肩甲、小臂的里面正对机位，锈上去又成了迷彩
  crev = max(crev, smoothstep(0.66, 0.45, vColor.r) * 0.8);
#endif
  float grn = clamp(crev * smoothstep(0.35, 0.6, n2), 0.0, 1.0) * uPatina;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.085, 0.065), grn * 0.65);
  patK = grn * 0.65;
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nif (uTone.z >= 0.0) roughnessFactor *= mix(1.3, 0.7, toneHi);\nroughnessFactor = mix(roughnessFactor, 0.9, patK);',
      )
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - 0.7 * patK;');
  };
  mat.customProgramCacheKey = () => 'l7patina2';
}

/**
 * 旧黑漆：颜色和凹凸两张画布（G4 第 2 条）。
 * - 底：近黑带一点褐，横向的刷痕明暗；
 * - 断纹：细的网状裂（老漆的「牛毛断」），凹下去、比漆面亮一点点；
 * - 磨损：几处软边的褐色底漆，面积很小。
 */
function lacquerMaps(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const N = 512;
  const col = document.createElement('canvas');
  const bum = document.createElement('canvas');
  col.width = col.height = bum.width = bum.height = N;
  const gc = col.getContext('2d')!;
  const gb = bum.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  gc.fillStyle = '#0e0a08';
  gc.fillRect(0, 0, N, N);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, N, N);
  // 刷痕：横向细长的明暗条
  for (let k = 0; k < 260; k++) {
    const y = rnd() * N;
    const x = rnd() * N;
    const w = 40 + rnd() * 160;
    const h = 1 + rnd() * 2.5;
    const a = 0.04 + rnd() * 0.06;
    const light = rnd() > 0.5;
    gc.fillStyle = light ? `rgba(40,30,22,${a})` : `rgba(0,0,0,${a * 1.5})`;
    gb.fillStyle = light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    for (const dx of [0, -N, N]) {
      gc.fillRect(x + dx, y, w, h);
      gb.fillRect(x + dx, y, w, h);
    }
  }
  // 磨损：软边的褐色底漆（只在颜色上，凹凸平）
  for (let k = 0; k < 9; k++) {
    const x = rnd() * N;
    const y = rnd() * N;
    const r = 8 + rnd() * 22;
    for (const dx of [0, -N, N])
      for (const dy of [0, -N, N]) {
        const gr = gc.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        gr.addColorStop(0, 'rgba(70,38,20,0.55)');
        gr.addColorStop(0.6, 'rgba(50,28,16,0.25)');
        gr.addColorStop(1, 'rgba(40,24,14,0)');
        gc.fillStyle = gr;
        gc.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
  }
  // 断纹：短折线连成的网
  gc.lineWidth = 0.8;
  gb.lineWidth = 1.2;
  gc.strokeStyle = 'rgba(52,40,30,0.5)';
  gb.strokeStyle = 'rgba(30,30,30,0.7)';
  for (let k = 0; k < 420; k++) {
    let x = rnd() * N;
    let y = rnd() * N;
    let a = rnd() * Math.PI * 2;
    gc.beginPath();
    gb.beginPath();
    gc.moveTo(x, y);
    gb.moveTo(x, y);
    const n = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      a += (rnd() - 0.5) * 1.6;
      x += Math.cos(a) * (4 + rnd() * 9);
      y += Math.sin(a) * (4 + rnd() * 9);
      gc.lineTo(x, y);
      gb.lineTo(x, y);
    }
    gc.stroke();
    gb.stroke();
  }
  const tc = new THREE.CanvasTexture(col);
  tc.colorSpace = THREE.SRGBColorSpace;
  const tb = new THREE.CanvasTexture(bum);
  tb.colorSpace = THREE.NoColorSpace;
  for (const t of [tc, tb]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.anisotropy = 8;
  }
  return [tc, tb];
}

function figMats(m: Mats): FigMats {
  const bmap = m.tex.bronze.clone();
  bmap.wrapS = bmap.wrapT = THREE.MirroredRepeatWrapping;
  bmap.needsUpdate = true;
  // 旧铜：偏棕、暗，高光处才见金色（G3 第一版 1.12/0.94/0.7 在斜阳下整个像新镀的金玩具）
  // G3 第二轮美术评审：「整身一个亮橙铜色、发哑、没有利落的高光，像刷了铜漆的人台」——底色再压暗一档、糙度降下来，高光才利；箍带、金线留亮，层次是「暗褐铜 + 亮金线」
  const bz = new THREE.MeshStandardMaterial({ map: bmap, bumpMap: bmap, bumpScale: 0.6, color: new THREE.Color(0.56, 0.42, 0.3), metalness: 0.9, roughness: 0.36, vertexColors: true });
  // 壳的里面、袍片之间的缝：比老铜底再暗一档（G4 第 1 条：缝要更暗，件和件才分得开）
  const bzIn = new THREE.MeshStandardMaterial({ map: bmap, color: new THREE.Color(0.2, 0.16, 0.11), metalness: 1, roughness: 0.7, vertexColors: true });
  const dark = new THREE.MeshStandardMaterial({ map: bmap, color: new THREE.Color(0.4, 0.31, 0.22), metalness: 0.9, roughness: 0.45 });
  const gold = m.gold;
  const goldDim = new THREE.MeshStandardMaterial({ color: 0xc9944a, metalness: 1, roughness: 0.32 });
  const relief = bz.clone();
  relief.bumpScale = 2.2;
  const band = bz.clone();
  band.color = new THREE.Color(1.0, 0.8, 0.55);
  band.roughness = 0.3;
  band.bumpScale = 2.6;
  // 甲片、内壁、暗铜上锈；箍带是后来擦亮过的，锈少一半（亮的箍和锈的甲片一衬，才分得出层次）
  // 老铜的主次（G4 第 1 条）：l7_bronze 只当底纹，磨出金的只有最亮的几分；箍带边多一点
  const T_BASE: Tone = { lo: 0.3, hi: 0.42, gold: 0.55 };
  patina(bz, 1, T_BASE);
  patina(relief, 1, T_BASE);
  patina(bzIn, 1, { ...T_BASE, gold: 0, base: 0.5 });
  patina(dark, 1, { ...T_BASE, gold: 0.3, base: 0.8 });
  patina(band, 0.45, { lo: 0.24, hi: 0.36, gold: 0.9 });
  // AI 錾花铜（l7_bronze）到了就换上：甲片、箍带、手板上都是细密的云纹錾花
  useL7Tex(bz, 'l7_bronze', { repeat: [1.6, 1.6], bump: 0.5 });
  useL7Tex(relief, 'l7_bronze', { repeat: [1.1, 1.1], bump: 2.2 });
  useL7Tex(band, 'l7_bronze', { repeat: [3, 0.5], bump: 2.4 });
  useL7Tex(dark, 'l7_bronze', { repeat: [2, 2] });
  // 铜骨（关节箍、肘盖、手、颈环、扇、槽板、头球）：这些几何体没有顶点色，材质不能开 vertexColors——
  // 开了 three 读到的顶点色是 0，整件是黑的（G3 前三轮的颈环、手、头球都是这样黑着的）
  const bone = bz.clone();
  bone.vertexColors = false;
  const boneRelief = relief.clone();
  boneRelief.vertexColors = false;
  patina(bone, 1, T_BASE);
  patina(boneRelief, 1, T_BASE);
  useL7Tex(bone, 'l7_bronze', { repeat: [1.6, 1.6], bump: 0.5 });
  useL7Tex(boneRelief, 'l7_bronze', { repeat: [1.1, 1.1], bump: 2.2 });
  // 扇面（G5 补扇骨）：同一份铜，平着着色，褶的一面迎光一面背光
  const leaf = bz.clone();
  leaf.vertexColors = false;
  leaf.flatShading = true;
  leaf.side = THREE.DoubleSide;
  patina(leaf, 1, T_BASE);
  useL7Tex(leaf, 'l7_bronze', { repeat: [2.4, 1.2], bump: 0.4 });
  // 面板的框、合页：箍带那一份铜，不读顶点色（框是管子、合页是圆柱，没有顶点色）
  const trim = band.clone();
  trim.vertexColors = false;
  patina(trim, 0.45, { lo: 0.2, hi: 0.34, gold: 0.9 });
  useL7Tex(trim, 'l7_bronze', { repeat: [3, 0.5], bump: 1.2 });
  const wtex = m.tex.wood.clone();
  wtex.wrapS = wtex.wrapT = THREE.MirroredRepeatWrapping;
  wtex.needsUpdate = true;
  const boxwood = new THREE.MeshPhysicalMaterial({ map: wtex, color: new THREE.Color(2.0, 1.5, 0.75), roughness: 0.48, clearcoat: 0.45, clearcoatRoughness: 0.35 });
  useL7Tex(boxwood, 'l7_boxwood', { repeat: [2.2, 2.2], bump: 1.2 });
  // 黄杨木：AI 贴图偏橙，压淡、压暗一点（胸里有心灯照着，原来的颜色一照就白成一片）
  // 第二轮美术评审：脏器一片米色、像饼干——再压一档到包浆的暖黄
  boxwood.color.setRGB(0.46, 0.35, 0.23);
  // 斜阳是橙的，青玉照成土黄：底色往青里带，自己再透一点光
  const jade = m.jade.clone();
  jade.map = jade.emissiveMap = jade.normalMap = null;
  jade.color.setRGB(0.16, 0.4, 0.27);
  jade.emissive.setHex(0x3fae7c);
  jade.emissiveIntensity = 0.16;
  jade.roughness = 0.35;
  const matte = new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.92, metalness: 0 });
  const silk = new THREE.MeshStandardMaterial({ color: 0x8e1a14, roughness: 0.85, metalness: 0 });
  const groove = new THREE.MeshStandardMaterial({ color: 0x1a110a, metalness: 0.5, roughness: 0.75 });
  // 玉眼：白玉，亮起来是暖金（光色一律暖，DESIGN 造型 7）。
  // G3 第二轮美术评审：借用的青玉材质不亮时发青、亮了发白，像机器人的灯眼——换成自己的温白玉，亮色只有暖金
  // 底色要暗：斜阳正照着脸，浅的玉色不亮也是一对白眼
  // G4 第 2 条：还是读成一对白眼（第四轮美术评审：「两块发白的米色平片，像空眼洞」）——改暗玉嵌：近黑的墨绿，
  // 只留一点利落的高光（清漆糙度低、面积小），亮起来照旧只有暖金
  // 亮起来的色也压深：原来 0xff9a3c × 0.7 过了色调映射是一团奶白（醒着的时候一直亮着，评审看到的白眼就是它）
  const eye = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.018, 0.024, 0.017), roughness: 0.5, specularIntensity: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.08, emissive: 0xc8601a, emissiveIntensity: 0 });
  const slot = new THREE.MeshStandardMaterial({ color: 0x120b07, metalness: 0.3, roughness: 0.85, emissive: 0xffa040, emissiveIntensity: 0 });
  // 幞头是黑漆的（宋式直脚幞头：漆纱、黑；G3 第二轮美术评审：铜色细杆顶一颗珠，像触角）；拨舌和展脚一个模样，也是黑漆
  // G4 第 2 条：原来高光又宽又软，读成塑料壳——漆面要有起伏和磨损：一张画布当颜色和凹凸（刷痕、细断纹、几处磨出褐色底漆），
  // 底层哑一点，清漆高光收窄
  // （清漆糙度 0.1 时反出一块块窗格的亮方块，像釉面瓷；0.2 左右是收窄了的一道）
  const lacquer = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.72, specularIntensity: 0.25, clearcoat: 0.32, clearcoatRoughness: 0.2, envMapIntensity: 0.55 });
  {
    const [cmap, bmp] = lacquerMaps();
    for (const t of [cmap, bmp]) t.repeat.set(1.3, 1.3);
    lacquer.map = cmap;
    lacquer.bumpMap = bmp;
    lacquer.bumpScale = 2.2;
  }
  // 护心镜：AI 铜镜背浮雕（蟠龙戏珠、云纹带），颜色和凹凸同一张（第三轮美术评审：样机那面龙纹护心镜换成一圈钉，细节倒退）
  const mirror = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.4, 0.31, 0.22), metalness: 0.9, roughness: 0.4 });
  useL7Tex(mirror, 'l7_mirror', { bump: 3, wrap: THREE.ClampToEdgeWrapping });
  void l7Image('l7_mirror').then((im) => im && mirror.color.setRGB(0.95, 0.86, 0.74));
  // 主纹样（第三轮美术评审第 1 条：主角器物要有叫得出名字的纹样和主次，`l7_bronze` 只能当底纹）：
  // 胸前双龙拱着护心镜（镜是珠）；胸甲、背甲是鱼子地缠枝；袍八片各一块鹤纹板。两张底图套过和 l7_bronze 一样的暖铜色阶
  const chased = bz.clone();
  chased.color = new THREE.Color(0.84, 0.63, 0.45);
  chased.bumpScale = 1.6;
  patina(chased, 1, { lo: 0.2, hi: 0.42, gold: 0.85 });
  useL7Tex(chased, 'l7_chanzhi', { repeat: [2.2, 2.2], bump: 1.6 });
  const robe = bz.clone();
  robe.color = new THREE.Color(0.72, 0.55, 0.39);
  patina(robe, 1, { lo: 0.32, hi: 0.6, gold: 0.85 });
  useL7Tex(robe, 'l7_robe', { wrap: THREE.ClampToEdgeWrapping, bump: 2.4 });
  const dragon = new THREE.MeshStandardMaterial({
    // 比底纹亮一档、糙度低：龙身在鱼子地上跳出来（主次）
    color: new THREE.Color(1.3, 1.08, 0.8),
    metalness: 0.9,
    roughness: 0.3,
    alphaTest: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    visible: false,
  });
  useL7Tex(dragon, 'l7_dragon', { wrap: THREE.ClampToEdgeWrapping, bump: 3, alpha: true, show: true });
  const face = bz.clone();
  face.roughness = 0.3;
  patina(face, 1, { lo: 0.5, hi: 0.9, gold: 0 });
  useL7Tex(face, 'l7_bronze', { repeat: [5, 5], bump: 0.12 });
  return {
    bz, bzIn, dark, gold, goldDim, relief, band,
    pair: [bz, bzIn], facePair: [face, bzIn], reliefPair: [relief, bzIn], bandPair: [band, bzIn],
    boxwood, groove, eye, slot, lacquer,
    bone, boneRelief, leaf, mirror, chased, robe, dragon, trim, jade, matte, silk,
  };
}

/**
 * 胸扇上的龙：从胸扇面上沿法线投一块贴花（DecalGeometry），龙头朝护心镜（双龙拱镜，镜是珠）。
 * 要在胸扇网格挂上父节点之前算：那时它的 matrixWorld 还是单位阵，贴花的顶点就落在胸扇自己的坐标里。
 */
function dragonDecal(shell: THREE.Mesh, sh: Shell, s: 1 | -1, M: FigMats): THREE.Mesh {
  const { p, n } = sh.at(3.97, s * 0.68, 0);
  const o = new THREE.Object3D();
  o.position.copy(p);
  o.lookAt(p.clone().add(n));
  const geo = new DecalGeometry(shell, p, o.rotation, V(0.45, 0.79, 0.2));
  // 贴图里的龙头朝右：右扇（+X，看过去在右）翻过来，两条龙都朝中间
  if (s > 0) {
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  }
  return new THREE.Mesh(geo, M.dragon);
}

/**
 * 座沿的金字：束腰外面再套一圈薄筒，字形当 alphaMap，金。字从铜人正面（+Z）开始往左绕。
 * 《列子·汤问》：「巧夫顉其頤，則歌合律；捧其手，則舞應節。千變萬化，惟意所適。」
 */
function rimInscription(mats: Mats): THREE.Mesh {
  const text = '巧夫顉其頤則歌合律捧其手則舞應節千變萬化惟意所適';
  const W = 4096;
  const H = 96;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 86px 'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif`;
  // 一圈两遍，中间一朵小菱花隔开
  const chars = [...text, '◆', ...text, '◆'];
  const step = W / chars.length;
  chars.forEach((ch, i) => {
    const x = (i + 0.5) * step;
    if (ch === '◆') {
      g.beginPath();
      g.moveTo(x, H / 2 - 14);
      g.lineTo(x + 10, H / 2);
      g.lineTo(x, H / 2 + 14);
      g.lineTo(x - 10, H / 2);
      g.closePath();
      g.fill();
    } else g.fillText(ch, x, H / 2 + 3);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  const m = mats.gold.clone();
  m.alphaMap = t;
  m.alphaTest = 0.45;
  // 金字在束腰的暗处也要读得出：微微自发一点暖光
  m.emissive = new THREE.Color(0x6a4210);
  m.emissiveIntensity = 0.6;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.056, 1.056, 0.125, 192, 1, true), m);
  ring.position.y = 0.29;
  // 圆筒 UV 的 u=0 在 +Z 偏一点：转到正面开头
  ring.rotation.y = PI;
  return ring;
}

function shellMesh(sh: Shell, M: FigMats, kind: 'plain' | 'relief' | 'band' = 'plain'): THREE.Mesh {
  return shadowed(new THREE.Mesh(sh.geo(), kind === 'relief' ? M.reliefPair : kind === 'band' ? M.bandPair : M.pair));
}

function axle(M: FigMats, r: number, len: number, axis: 'x' | 'y' | 'z', cap = true): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 28), M.dark));
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.12, len * 0.12, 28), M.bone);
    band.position.y = s * len * 0.36;
    g.add(band);
    if (cap) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 20, 10, 0, PI * 2, 0, PI / 2), M.gold);
      c.scale.y = 0.5;
      c.position.y = (s * len) / 2;
      if (s < 0) c.rotation.x = PI;
      g.add(c);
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

// =====================================================================
//  错金线：三节（头→左臂、左臂→右臂、右臂→扇），每节一份材质，一息时三节同时流
// =====================================================================

function flowMaterial(u: Record<string, THREE.IUniform>): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xd4a050, metalness: 1, roughness: 0.28, emissive: 0xff9a2a, emissiveIntensity: 1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS;\nvarying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFront, uBase, uLit, uHead;\nvarying float vS;').replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
        float dS = uFront - vS;
        float lit = smoothstep(-0.004, 0.03, dS);
        float head = exp(-dS * dS * 60.0) * smoothstep(-0.16, 0.0, dS);
        totalEmissiveRadiance = emissive * (uBase + lit * uLit) + vec3(1.0, 0.8, 0.5) * head * uHead;`,
    );
  };
  m.customProgramCacheKey = () => 'xj-l7-flow';
  return m;
}

export class Seg {
  u = { uFront: { value: 0 }, uBase: { value: 0 }, uLit: { value: 0 }, uHead: { value: 0 } };
  mat: THREE.MeshStandardMaterial;
  len = 0;
  private lastEnd: THREE.Vector3 | null = null;
  meshes: THREE.Mesh[] = [];
  constructor(public radius = 0.011) {
    this.mat = flowMaterial(this.u);
  }
  piece(parent: THREE.Object3D, pts: THREE.Vector3[]): void {
    parent.updateWorldMatrix(true, false);
    const w0 = pts[0].clone().applyMatrix4(parent.matrixWorld);
    if (this.lastEnd) this.len += Math.min(0.3, w0.distanceTo(this.lastEnd));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const len = curve.getLength();
    const segs = Math.max(8, Math.ceil(len / 0.012));
    const g = new THREE.TubeGeometry(curve, segs, this.radius, 6, false);
    const aS = new Float32Array(g.attributes.position.count);
    for (let k = 0; k < aS.length; k++) aS[k] = this.len + (Math.floor(k / 7) / segs) * len;
    g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.receiveShadow = true;
    mesh.userData.noShadow = true;
    parent.add(mesh);
    this.meshes.push(mesh);
    this.len += len;
    this.lastEnd = pts[pts.length - 1].clone().applyMatrix4(parent.matrixWorld);
  }
  on(parent: THREE.Object3D, fn: SurfFn, knots: [number, number][], off = 0.006): void {
    this.piece(
      parent,
      knots.map(([a, b]) => fn(a, b, off).p),
    );
  }
  /** front：光走到哪（0 … len）；base：接上了的微亮；lit：走过的地方多亮；head：光头 */
  set(front: number, base: number, lit: number, head: number): void {
    this.u.uFront.value = front;
    this.u.uBase.value = base;
    this.u.uLit.value = lit;
    this.u.uHead.value = head;
  }
}

// =====================================================================
//  脸：宋代杖头傀儡式（圆润、闭口、眉眼是刻出来的），贴在椭球上的高度场
// =====================================================================

const MK = { yc: 0.47, hh: 0.4, hw: 0.3 };
const MASK_W: [number, number][] = [
  [-1.0, 0.52],
  [-0.86, 0.72],
  [-0.62, 0.88],
  [-0.3, 0.96],
  [0.0, 0.99],
  [0.3, 1.0],
  [0.7, 0.9],
  [1.0, 0.68],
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
/** 眼：细长的一道，眼尾微挑（傀儡头的眼） */
const EYE = { x: 0.38, y: 0.1, w: 0.2, h: 0.038 };
function maskRelief(fx: number, fy: number): number {
  const ax = Math.abs(fx);
  let d = 0;
  // 眉骨很缓（傀儡头不起硬棱）
  const bt = clamp01((ax - 0.05) / 0.85);
  const browY = 0.3 + 0.06 * Math.sin(PI * Math.pow(bt, 0.8));
  const browW = ss(0.02, 0.12, ax) * (1 - ss(0.8, 0.97, ax));
  const dy = fy - browY;
  d += 0.022 * (dy >= 0 ? Math.exp(-((dy / 0.22) ** 2)) : ss(-0.12, 0, dy)) * browW;
  // 眼窝浅
  d -= 0.022 * g2(ax, fy, 0.38, 0.1, 0.26, 0.14);
  // 眼睑：上睑一道浅棱
  const ex = (ax - EYE.x) / EYE.w;
  const inEye = Math.max(0, 1 - ex * ex);
  const lidTop = EYE.y + EYE.h * Math.sqrt(inEye) * (1 + 0.35 * ex);
  d += 0.01 * Math.exp(-(((fy - lidTop - 0.03) / 0.035) ** 2)) * ss(0, 0.2, inEye);
  // 鼻：短而圆
  const nt = clamp01((0.25 - fy) / 0.55);
  const nw = 0.06 + 0.1 * nt;
  const nh = 0.008 + 0.06 * Math.pow(nt, 1.6);
  const np = Math.max(0, 1 - ax / nw);
  d += nh * Math.pow(np, 0.8) * ss(-0.36, -0.26, fy) * ss(0.1, 0.3, 0.6 - fy);
  d += 0.02 * g2(fx, fy, 0, -0.27, 0.1, 0.08);
  // 脸颊饱满
  d += 0.04 * g2(ax, fy, 0.52, -0.22, 0.3, 0.32);
  // 嘴：小，闭着，上唇一道弓
  const my = -0.56;
  const mW = 1 - ss(0.1, 0.19, ax);
  const bow = 0.008 * Math.exp(-(((ax - 0.05) / 0.04) ** 2));
  d += 0.014 * Math.exp(-(((fy - (my + 0.045 + bow - 0.03 * (ax / 0.2) ** 2)) / 0.035) ** 2)) * mW;
  d += 0.018 * Math.exp(-(((fy - (my - 0.06)) / 0.045) ** 2)) * (1 - ss(0.08, 0.17, ax));
  d -= 0.016 * Math.exp(-(((fy - (my - 0.004 - 0.02 * (ax / 0.2) ** 2)) / 0.012) ** 2)) * mW;
  // 圆下巴、双下颏一点肉
  d += 0.03 * g2(fx, fy, 0, -0.82, 0.34, 0.16);
  // 额顶后收
  d -= 0.46 * Math.max(0, fy - 0.5) ** 2;
  return d;
}
function maskBaseZ(X: number, Y: number): number {
  const q = 1 - (X / 0.355) ** 2 - ((Y - 0.47) / 0.9) ** 2;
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
/**
 * 头：面具底面那只椭球（maskBaseZ）往两侧、脑后接着长成一颗头，面具嵌在里面——
 * G3 美术评审（第二、三轮）：原来是一颗小球前面贴一张脸，侧看面具边离头球一指宽，像面具。
 * - 面具那一块往里让一个面具厚，离面具边 0.03 以内再浮出来和面具齐平：脸的边上一道浅刻的界，不是一道台阶；
 * - 下巴往下收成颌，接到颈上；幞头底下的部分收在帽里，不穿帽。
 */
function headGeo(): THREE.BufferGeometry {
  const NY = 96;
  const NT = 144;
  const T = 0.026;
  const y0 = -0.05;
  const y1 = 0.95;
  const c = -0.03;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= NY; i++) {
    const Y = lerp(y0, y1, i / NY);
    const s = Math.sqrt(Math.max(0, 1 - ((Y - 0.47) / 0.9) ** 2));
    let a = 0.355 * s;
    let zf = c + 0.31 * s;
    let zb = c - 0.38 * Math.sqrt(Math.max(0.04, 1 - ((Y - 0.5) / 0.55) ** 2));
    // 颌：下巴底下往颈收（颈顶半径约 0.17）
    const tj = ss(y0, 0.1, Y);
    a = lerp(0.168, a, Math.pow(tj, 0.7));
    zf = lerp(0.15, zf, Math.pow(tj, 0.45));
    zb = lerp(-0.15, zb, Math.pow(tj, 0.6));
    // 幞头里：收在帽的里面
    let hA = 9;
    let hF = 9;
    let hB = -9;
    if (Y >= 0.66) {
      const e = Math.sqrt(Math.max(0, 1 - ((Y - 0.66) / 0.3) ** 2));
      hA = 0.333 * e;
      hF = -0.085 + 0.358 * e;
      hB = -0.085 - 0.358 * e;
    } else if (Y >= 0.5) {
      const k = ss(0.5, 0.54, Y);
      hA = lerp(9, 0.333, k);
      hF = lerp(9, 0.273, k);
      hB = lerp(-9, -0.443, k);
    }
    a = Math.max(0.002, Math.min(a, hA));
    zf = Math.max(c + 0.002, Math.min(zf, hF));
    zb = Math.min(c - 0.002, Math.max(zb, hB));
    const fy = (Y - MK.yc) / MK.hh;
    const hw = maskHalfW(Math.min(1, Math.max(-1, fy))) * MK.hw;
    const inY = ss(-1.08, -0.98, fy) * (1 - ss(0.98, 1.08, fy));
    for (let j = 0; j <= NT; j++) {
      const th = (j / NT) * PI * 2;
      const X = a * Math.sin(th);
      const ct = Math.cos(th);
      let z = ct >= 0 ? c + (zf - c) * ct : c + (c - zb) * ct;
      if (ct > 0 && inY > 0) {
        // 面具底下让出一个厚；边外 0.03 内浮回来
        const out = ss(hw - 0.004, hw + 0.03, Math.abs(X));
        z -= (T + 0.006) * (1 - out) * inY;
      }
      pos.push(X, Y, z);
      uv.push((j / NT) * 2.2, Y * 1.6);
    }
  }
  for (let i = 0; i < NY; i++)
    for (let j = 0; j < NT; j++) {
      const a0 = i * (NT + 1) + j;
      const b0 = a0 + NT + 1;
      idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function maskGeo(): THREE.BufferGeometry {
  const C = 90;
  const R = 110;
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
      // 边上不再提亮：原来面具边一圈亮线，正好把「贴上去的一张脸」描了出来
      const col = Math.min(1.5, Math.max(0.4, 1 + cav(fx, fy) * 110)) * (edge < 2 ? 1 : 1);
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
      backI[i].push(gb.vert(V(X, Y, maskBaseZ(X, Y) - T), s.n.clone().negate(), 0, 0, 0.6));
    }
  }
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) gb.quad(backI[i][j], backI[i][j + 1], backI[i + 1][j + 1], backI[i + 1][j]);
  return gb.build();
}

// =====================================================================
//  小展脚（拨舌）、幞头展脚
// =====================================================================

export interface Lever {
  /** 装在哪：颈、肩是躯干上的固定点；右腕那只每帧跟着手腕走，角度照躯干算（读数永远是绝对的下、平、上） */
  root: THREE.Group;
  arm: THREE.Group;
  zone: THREE.Mesh;
}
/** 一根平杆、杆头一片扁脚尖，和幞头展脚同一个模样。杆朝 +X；root.scale.x = -1 就朝 -X */
function lever(M: FigMats, len = 0.36): Lever {
  const root = new THREE.Group();
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 24), M.dark);
  boss.rotation.x = PI / 2;
  root.add(boss);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 8, 0, PI * 2, 0, PI / 2), M.gold);
  cap.rotation.x = PI / 2;
  cap.position.z = 0.025;
  root.add(cap);
  const arm = new THREE.Group();
  arm.position.z = 0.03;
  root.add(arm);
  // 杆头是一片扁的脚尖（和幞头展脚一个样），不是一粒圆珠：圆珠配细杆，评审说像大头针、触角。
  // 只是读数，不是把手：哑黑，脚尖收到比杆略宽一点（2026-12-22 冷玩：亮黑的球头像扳手，比玉环还像能动的）
  const tip = new THREE.SphereGeometry(0.03, 16, 10).scale(1.3, 1.05, 0.5).translate(len + 0.02, 0, 0);
  arm.add(new THREE.Mesh(joined([new RoundedBoxGeometry(len, 0.05, 0.016, 2, 0.007).translate(len / 2 + 0.02, 0, 0), tip]), M.matte));
  const edge = new THREE.Mesh(new RoundedBoxGeometry(len, 0.008, 0.018, 1, 0.003), M.gold);
  edge.position.set(len / 2 + 0.02, 0.019, 0);
  arm.add(edge);
  // 点它：说一声拨不动
  const zone = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, len, 4, 8).rotateZ(PI / 2).translate(len / 2, 0, 0), new THREE.MeshBasicMaterial({ visible: false }));
  zone.userData.noShadow = true;
  arm.add(zone);
  return { root: shadowed(root), arm, zone };
}

// =====================================================================
//  把手：玉环（帽翅两只、腰间一只）；光带：一口气里往下传的「样子」
// =====================================================================

/** 几件几何并成一件（有索引的和没有的不能并，先都拆开） */
function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
}

/** 全身只有把手是青玉：玉环、护心镜的镜钮。各一份材质，亮起来互不相干 */
export interface Pull {
  /** 挂点：装在帽翅尖、腰带上。转到竖直由 hang() 管 */
  root: THREE.Group;
  /** 往下拽多少（世界单位）、眼下晃到多少（弧度，屏幕平面里） */
  tug: number;
  sway: number;
  jade: THREE.MeshPhysicalMaterial;
  zone: THREE.Mesh;
  /** 环心在挂点下多少、环的半径（自检用） */
  ring: { y: number; r: number };
  /** 挂点停着时的高度 */
  rest: number;
  /** 从帽翅尖弯出来的金钩（腰间那只没有） */
  hook?: THREE.Mesh;
}
function pull(M: FigMats, tassel: number, r = 0.1): Pull {
  const root = new THREE.Group();
  const ringY = -0.06 - r;
  const gold = joined([
    // 挂钩、环下的箍
    new THREE.TorusGeometry(0.03, 0.009, 6, 16).translate(0, -0.03, 0),
    new THREE.CylinderGeometry(0.034, 0.04, 0.05, 16).translate(0, ringY - r - 0.035, 0),
  ]);
  root.add(new THREE.Mesh(gold, M.gold));
  const jade = M.jade.clone();
  root.add(new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.32, 14, 36).translate(0, ringY, 0), jade));
  // 穗：往下微微放宽，梢头收一点
  const top = ringY - r - 0.05;
  const silk = new THREE.LatheGeometry(
    ([
      [0.0, 0],
      [0.026, 0],
      [0.036, -0.35],
      [0.05, -0.85],
      [0.046, -1],
      [0.0, -1],
    ] as const).map(([x, y]) => new THREE.Vector2(x, top + y * tassel)),
    14,
  );
  root.add(new THREE.Mesh(silk, M.silk));
  const h = -top + tassel;
  const zone = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.17, r + 0.13, h + 0.1, 10), new THREE.MeshBasicMaterial({ visible: false }));
  zone.position.y = -h / 2;
  root.add(zone);
  // 不投影：屏上的影子、银片只认帽翅那根杆（环一直在晃，投下去影子的头尖就糊了）
  root.traverse((m) => (m.userData.noShadow = true));
  return { root, tug: 0, sway: 0, jade, zone, ring: { y: ringY, r }, rest: 0 };
}

/** 光带：一根发光的短棍，斜度就是那一节的样子；摆法见 level7 的 wave()。飞着的时候才可见 */
export interface Ghost {
  root: THREE.Group;
  /** 棍朝哪边（0 朝它的左，π 朝它的右） */
  side: THREE.Group;
  arm: THREE.Group;
  mat: THREE.MeshBasicMaterial;
}
function ghost(len = 0.42): Ghost {
  const root = new THREE.Group();
  const side = new THREE.Group();
  const arm = new THREE.Group();
  // 芯亮、外面一层淡的，两层套着看是一道光，不是一根棍
  const core = (r: number) => new THREE.CapsuleGeometry(r, len, 4, 10).rotateZ(PI / 2).translate(len / 2, 0, 0);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffa440, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  const m = new THREE.Mesh(joined([core(0.013), core(0.026), core(0.044)]), mat);
  m.renderOrder = 9;
  m.userData.noShadow = true;
  arm.add(m);
  side.add(arm);
  root.add(side);
  root.visible = false;
  return { root, side, arm, mat };
}

// =====================================================================
//  手、扇
// =====================================================================

export interface Fan {
  root: THREE.Group;
  blades: THREE.Object3D[];
  /** 张开的角度（0 合 … π 全开） */
  set(spread: number): void;
}
/**
 * 折扇：扇骨、扇钉、骨间扇面（G5 交付单第 5 栏，主 session 定补：原来是 11 片宽扇片叠压，近看是一叠铜片）。
 * 扇骨从扇钉放出去，两边的大骨宽、厚，黑漆嵌金线；扇面从骨长五成半起到梢头，薄铜折成褶，上下沿各一道金边，下面露骨。
 * 合起来是一束，半开四分之一圆，全开半圆。漆屏上的银片是照铜人自己的影子烘出来的（station7 的 bake），跟着这把扇走
 */
function buildFan(M: FigMats, n = 13, L = 0.95): Fan {
  const root = new THREE.Group();
  const blades: THREE.Object3D[] = [];
  const DZ = 0.0085;
  const zOf = (i: number) => (i - (n - 1) / 2) * DZ;
  // 骨：根部一个圆头套在扇钉上，往梢头收窄
  const ribShape = (w0: number, w1: number, len: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(-w0, -0.02);
    sh.lineTo(-w1, -len);
    sh.quadraticCurveTo(0, -len - w1 * 0.8, w1, -len);
    sh.lineTo(w0, -0.02);
    sh.absarc(0, 0, w0, 0, PI, false);
    return sh;
  };
  const ribGeo = new THREE.ExtrudeGeometry(ribShape(0.021, 0.011, L * 0.95), { depth: 0.005, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 8 });
  ribGeo.translate(0, 0, -0.0025);
  const guardGeo = new THREE.ExtrudeGeometry(ribShape(0.034, 0.022, L), { depth: 0.009, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1, curveSegments: 8 });
  guardGeo.translate(0, 0, -0.0045);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Group();
    const guard = i === 0 || i === n - 1;
    b.add(new THREE.Mesh(guard ? guardGeo : ribGeo, guard ? M.lacquer : M.bone));
    if (guard) {
      // 大骨外面嵌一道金线
      const zs = (i === 0 ? -1 : 1) * 0.0085;
      b.add(tube(new THREE.LineCurve3(V(0, -0.075, zs), V(0, -L + 0.045, zs)), 0.0042, M.gold));
    }
    b.position.z = zOf(i);
    root.add(b);
    blades.push(b);
  }
  // 扇钉：一根金轴穿过所有骨，两头圆帽、垫圈
  const pinLen = n * DZ + 0.03;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, pinLen, 14), M.gold);
  pin.rotation.x = PI / 2;
  root.add(pin);
  for (const sgn of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 8, 0, PI * 2, 0, PI / 2).scale(1, 0.5, 1), M.gold);
    cap.rotation.x = (sgn * PI) / 2;
    cap.position.z = (sgn * pinLen) / 2;
    root.add(cap);
    const washer = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.006, 6, 20), M.gold);
    washer.position.z = (sgn * (pinLen - 0.012)) / 2;
    root.add(washer);
  }
  // 扇面：一根骨一道褶。列：骨、褶、骨、褶……；行：下金边、面、上金边
  const cols = 2 * (n - 1) + 1;
  // 扇面从骨长五成半起（四成时全开举过头，竖屏 0.6 画幅里右珠只露四成多：原来宽扇片之间半径中段有楔形的空，珠从空里露出来）
  const RAD = [0.55 * L, 0.58 * L, 0.9 * L, 0.955 * L];
  const rows = RAD.length;
  const pos = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      uvs[(r * cols + c) * 2] = (c / (cols - 1)) * 3;
      uvs[(r * cols + c) * 2 + 1] = RAD[r] / L;
    }
  const index: number[] = [];
  const leafGeo = new THREE.BufferGeometry();
  for (let r = 0; r < rows - 1; r++) {
    const start = index.length;
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      index.push(a, d, b, b, d, e);
    }
    leafGeo.addGroup(start, index.length - start, r === 1 ? 0 : 1);
  }
  leafGeo.setIndex(index);
  leafGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  leafGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  leafGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), L * 1.05);
  const leafMesh = new THREE.Mesh(leafGeo, [M.leaf, M.gold]);
  // 扇面是一整张半圆，它自己的盒子转到世界里四个角远远支出去；checkFrame 照顶点查（level7 的 expandByObject）
  leafMesh.userData.preciseBox = true;
  root.add(leafMesh);
  const setLeaf = (spread: number) => {
    // 褶深：全开最深，合起来收成一条
    const amp = 0.024 * Math.min(1, spread / 1.2);
    for (let c = 0; c < cols; c++) {
      const t = c / 2;
      const th = (spread * t) / (n - 1);
      const sn = Math.sin(th);
      const cs = Math.cos(th);
      for (let r = 0; r < rows; r++) {
        const R = RAD[r];
        const q = (r * cols + c) * 3;
        pos[q] = R * sn;
        pos[q + 1] = -R * cs;
        pos[q + 2] = zOf(0) + t * DZ + (c % 2 ? amp * (R / RAD[rows - 1]) : 0);
      }
    }
    leafGeo.attributes.position.needsUpdate = true;
    leafGeo.computeVertexNormals();
    // 盒子跟着褶走（three 只在第一次用到时算一次，checkFrame 拿它查扇出没出画）
    leafGeo.computeBoundingBox();
  };
  setLeaf(0);
  shadowed(root);
  return {
    root,
    blades,
    set(spread: number) {
      blades.forEach((b, i) => (b.rotation.z = (spread * i) / (n - 1)));
      setLeaf(spread);
    },
  };
}

export interface Arm {
  root: THREE.Group;
  /** 肩：rotation.z = 外展角（0 垂直向下，π/2 平，150° 举） */
  swing: THREE.Group;
  hum: THREE.Group;
  fore: THREE.Group;
  hand: THREE.Group;
  /** 手腕（右腕的小展脚跟着它） */
  wrist: THREE.Object3D;
  fan: Fan;
  up: Shell;
  foreSh: Shell;
}
const SH = { x: 0.78, y: 4.42 };

function buildArm(M: FigMats, side: 1 | -1, fanBlades: number): Arm {
  const root = new THREE.Group();
  root.scale.x = side;
  const swing = new THREE.Group();
  swing.position.set(SH.x, SH.y, 0);
  root.add(swing);
  const upper = new THREE.Group();
  swing.add(upper);
  upper.add(new THREE.Mesh(new THREE.SphereGeometry(0.19, 32, 20), M.dark));
  // 披膊：一片圆顶 + 两片叠甲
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
    paulG.add(ringOn(sh, pr[pr.length - 1][1] + 0.008, pa0 + 0.015, pa1 - 0.015, 0.003, 0.0075, M.gold, 24));
    if (i === 0) for (let k = 0; k < 7; k++) paulG.add(rivet(M, sh.at(0.15, lerp(pa0 + 0.25, pa1 - 0.25, k / 6), 0), 0.012));
  });
  fuseTrim(paulG, M.gold);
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
  hum.add(ringOn(up, -0.82, 0, PI * 2, 0.004, 0.011, M.gold, 40));
  const elbow = new THREE.Group();
  elbow.position.y = -0.95;
  // 肘微屈，手在身前一点（剪影里手臂还是直的一条）
  elbow.rotation.x = -0.16;
  hum.add(elbow);
  const fore = new THREE.Group();
  elbow.add(fore);
  fore.add(axle(M, 0.082, 0.27, 'x'));
  const cop = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 12, 0, PI * 2, 0, PI / 2.2), M.bone);
  cop.rotation.x = -PI / 2;
  cop.position.z = -0.05;
  cop.scale.set(0.95, 1.1, 0.75);
  fore.add(shadowed(cop));
  const foreSh = new Shell({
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
  fore.add(shellMesh(foreSh, M));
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
  for (const y of [-0.215, -0.685]) fore.add(ringOn(br, y, PI / 2 - 0.98, PI / 2 + 1.28, 0.003, 0.007, M.gold, 16));
  for (const y of [-0.3, -0.6]) fore.add(rivet(M, br.at(y, PI / 2 + 0.15, 0)));
  const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.02, 10, 32), M.gold);
  wristRing.rotation.x = PI / 2;
  wristRing.position.y = -0.76;
  fore.add(wristRing);
  fuseTrim(fore, M.gold);
  const wrist = new THREE.Object3D();
  wrist.position.y = -0.8;
  fore.add(wrist);
  // 手：一块錾花铜板（不做五根圆筒手指），掌心朝前，握着扇轴
  const hand = new THREE.Group();
  hand.position.y = -0.82;
  fore.add(hand);
  const palm = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.26, 0.05, 3, 0.022), M.boneRelief);
  palm.position.set(0, -0.13, 0.01);
  hand.add(palm);
  const thumb = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.13, 0.05, 2, 0.02), M.bone);
  thumb.position.set(-0.1, -0.1, 0.03);
  thumb.rotation.z = -0.35;
  hand.add(thumb);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.06, 24), M.dark);
  cuff.position.y = -0.01;
  hand.add(cuff);
  // 扇装在手板下端、掌后让开一截，扇面微微前倾：举过头全开时让开幞头的右珠（G3 自动检查搜出来的，见幞头那段）
  const fan = buildFan(M, fanBlades);
  fan.root.position.set(0, -0.24, -0.22);
  fan.root.rotation.x = -0.4;
  hand.add(fan.root);
  // 掌后一截铜柄接到扇轴上
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.24, 14), M.gold);
  stem.rotation.x = PI / 2;
  stem.position.set(0, -0.24, -0.11);
  hand.add(stem);
  shadowed(root);
  return { root, swing, hum, fore, hand, wrist, fan, up, foreSh };
}

// =====================================================================
//  五脏（黄杨木）与胸腔里的槽
// =====================================================================

/** 槽在胸腔里的位置（躯干局部）与形状；心是灯笼木心，另做 */
const SLOT_AT: Record<Organ, [number, number]> = {
  肺: [0, 4.31],
  心: [0, 4.0],
  肝: [-0.27, 3.95],
  脾: [0.29, 3.95],
  肾: [0, 3.71],
};

function organShape(o: Organ): THREE.Shape {
  const s = new THREE.Shape();
  if (o === '肺') {
    // 两叶，顶上一截气管连着
    s.moveTo(0, 0.1);
    s.bezierCurveTo(-0.04, 0.1, -0.06, 0.08, -0.1, 0.08);
    s.bezierCurveTo(-0.2, 0.08, -0.29, 0.02, -0.29, -0.04);
    s.bezierCurveTo(-0.29, -0.09, -0.22, -0.11, -0.15, -0.1);
    s.bezierCurveTo(-0.08, -0.09, -0.04, -0.05, 0, -0.03);
    s.bezierCurveTo(0.04, -0.05, 0.08, -0.09, 0.15, -0.1);
    s.bezierCurveTo(0.22, -0.11, 0.29, -0.09, 0.29, -0.04);
    s.bezierCurveTo(0.29, 0.02, 0.2, 0.08, 0.1, 0.08);
    s.bezierCurveTo(0.06, 0.08, 0.04, 0.1, 0, 0.1);
  } else if (o === '肝') {
    // 宽楔，一头圆大、一头收尖
    s.moveTo(-0.15, 0.06);
    s.bezierCurveTo(-0.05, 0.11, 0.08, 0.1, 0.14, 0.05);
    s.bezierCurveTo(0.17, 0.02, 0.15, -0.02, 0.11, -0.04);
    s.bezierCurveTo(0.03, -0.08, -0.08, -0.11, -0.13, -0.08);
    s.bezierCurveTo(-0.18, -0.05, -0.19, 0.03, -0.15, 0.06);
  } else if (o === '脾') {
    // 竖着的一弯长月
    s.moveTo(0.02, 0.14);
    s.bezierCurveTo(0.09, 0.11, 0.1, -0.08, 0.03, -0.14);
    s.bezierCurveTo(-0.01, -0.17, -0.06, -0.13, -0.03, -0.09);
    s.bezierCurveTo(0.01, -0.03, 0.0, 0.06, -0.04, 0.1);
    s.bezierCurveTo(-0.06, 0.13, -0.02, 0.16, 0.02, 0.14);
  } else {
    // 肾：一对并排的腰子，中间一道连着
    s.moveTo(-0.02, 0.0);
    s.bezierCurveTo(-0.03, 0.06, -0.08, 0.07, -0.12, 0.06);
    s.bezierCurveTo(-0.18, 0.04, -0.18, -0.05, -0.12, -0.065);
    s.bezierCurveTo(-0.07, -0.075, -0.03, -0.05, -0.02, -0.02);
    s.lineTo(0.02, -0.02);
    s.bezierCurveTo(0.03, -0.05, 0.07, -0.075, 0.12, -0.065);
    s.bezierCurveTo(0.18, -0.05, 0.18, 0.04, 0.12, 0.06);
    s.bezierCurveTo(0.08, 0.07, 0.03, 0.06, 0.02, 0.0);
    s.lineTo(-0.02, 0.0);
  }
  return s;
}

/** 灯笼木心：黄杨木镂空，暖光从木纹和镂空里透出来 */
/**
 * 胸中的灯笼木心：和取出来以后拿在手里察看的是同一个模型（items7），缩到槽口大小；
 * 里面的木胎换成会亮的芯，光从八面菱花棂里透出来（G3 美术评审：原来是一只素面竖棂的小筒，和取出来的那件不是一个东西）。
 */
function heartLantern(mats: Mats): { root: THREE.Group; glow: THREE.MeshStandardMaterial } {
  const root = new THREE.Group();
  const model = ITEMS7[L7_ITEM.xin].build(mats);
  model.rotation.set(0, 0, 0);
  model.scale.setScalar(0.29);
  root.add(model);
  const glow = new THREE.MeshStandardMaterial({ color: 0x2a180c, roughness: 0.8, emissive: 0xffa040, emissiveIntensity: 0 });
  model.traverse((o) => {
    if (o.userData.heartCore) (o as THREE.Mesh).material = glow;
  });
  return { root: shadowed(root), glow };
}

/**
 * 脏器正面的刻线（G5 交付单第 5 栏，主 session 定补：原来是平片加一圈金边，像饼干）：阴刻填墨。
 * 形主要靠圆边（倒角加深），刻线只刻这一件自己的结构：肺的气管分两支，肝的分叶线。
 * 贴着轮廓刻一圈试过：像拿笔描了边，和字挤在一起，没用。字挪到刻线让开的地方。
 * 坐标和 organShape 同一套；都落在顶面（倒角让进去的那一圈以内）
 */
const ORGAN_CARVE: Record<Exclude<Organ, '心'>, { glyph: [number, number, number]; lines: [number, number][][]; inset: number }> = {
  肺: {
    glyph: [0.16, -0.035, 0.1],
    inset: 0.017,
    lines: [
      [[0, 0.062], [0, 0.028]],
      [[0, 0.028], [-0.04, 0.01], [-0.085, -0.02]],
      [[0, 0.028], [0.04, 0.01], [0.085, -0.02]],
    ],
  },
  肝: {
    glyph: [-0.06, 0.0, 0.11],
    inset: 0.017,
    lines: [[[0.02, 0.07], [0.042, 0.032], [0.055, -0.008], [0.088, -0.045]]],
  },
  脾: { glyph: [0.043, 0.0, 0.075], inset: 0.011, lines: [] },
  // 两只肾门各刻一弯试过：一对弧像一张脸的两只眼，没用；肾的形靠一对腰子和中间那道连着
  肾: { glyph: [-0.108, -0.005, 0.08], inset: 0.017, lines: [] },
};
/** 脏器正面的字：刻了填黑漆，一张透明画布当遮罩，贴在木面上 */
function organGlyph(o: Organ, mats: Mats): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.font = `bold 96px 'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(o, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  // 刻字填黑漆（第二轮美术评审：金字落在浅木上几乎看不清）
  void mats;
  const mat = new THREE.MeshStandardMaterial({ color: 0x140c07, roughness: 0.45, metalness: 0 });
  mat.alphaMap = t;
  mat.alphaTest = 0.5;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  const [gx, gy, s] = o === '心' ? [0, 0, 0.15] : ORGAN_CARVE[o].glyph;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), mat);
  m.position.set(gx, gy, 0.047);
  return m;
}

export interface Slot {
  /** 放进去时脏器落的位置（躯干局部） */
  at: THREE.Vector3;
  glow: THREE.MeshStandardMaterial;
  zone: THREE.Mesh;
}

// =====================================================================
//  铜人
// =====================================================================

export interface Pose4 {
  head: number;
  LA: number;
  RA: number;
  fan: number;
}
/** 各档的角度 */
export const ANG = {
  /** 头：0 左脚低（往自己左歪）、1 正、2 左脚高（往自己右歪） */
  head: [-0.36, 0, 0.36],
  /** 臂外展：垂离袍约 27°、平、举约 150° */
  arm: [0.47, PI / 2, (150 / 180) * PI],
  fan: [0, PI / 2, PI],
  lever: [-0.56, 0, 0.56],
};

export interface Figure {
  root: THREE.Group;
  /** 转座以上（含转座）整座绕 Y 转 */
  turn: THREE.Group;
  torso: THREE.Group;
  /** 头的歪（rotation.z） */
  head: THREE.Group;
  /** 头的瞥（rotation.y），装在 head 里 */
  look: THREE.Group;
  arms: { L: Arm; R: Arm };
  /** 颈、左肩、右肩、右腕 */
  levers: Lever[];
  segs: Seg[];
  doors: { L: THREE.Group; R: THREE.Group };
  /** 一息时鼓一下的胸（两扇胸扇 + 护心镜） */
  chest: THREE.Group;
  mirror: THREE.Group;
  mirrorZone: THREE.Mesh;
  /** 幞头两只展脚：L 是铜人自己的左（带金线、读数看它） */
  feet: { L: THREE.Group; R: THREE.Group };
  beads: { L: THREE.Mesh; R: THREE.Mesh };
  beadZones: { L: THREE.Mesh; R: THREE.Mesh };
  /**
   * 展脚珠的第二个点区：挂在头上（跟着歪）、不跟着瞥转，停在头摆正时珠的位置（G4 第 5 条）。
   * 眼瞥那一秒半里珠子转走、可能落到手臂后面，点它原来的地方照样算；点转走了的珠子也算（beadZones 跟着转）
   */
  beadRest: { L: THREE.Mesh; R: THREE.Mesh };
  /**
   * 整只展脚的点区（头的轮廓外那一截到脚尖）：点展脚哪儿都算扳这只（G5 冷玩：原来只认脚尖那一小团，
   * 点在露出来的展脚杆上没反应；举起的右臂挡住右珠时，露出来的只有杆）。wingRest 同 beadRest：挂在头上、不跟着瞥转
   */
  wingZones: { L: THREE.Mesh; R: THREE.Mesh };
  wingRest: { L: THREE.Mesh; R: THREE.Mesh };
  /** 把手：帽翅尖上垂的两只玉环，腰带上挂的一只（退回上一手）。挂着、不投影 */
  pulls: { L: Pull; R: Pull };
  sash: Pull;
  /** 护心镜的玉钮 */
  knob: THREE.MeshPhysicalMaterial;
  /** 三只玉环照眼下的头姿、各自的 sway、tug 摆正（apply 里也调；只改了 sway 的时候单调它） */
  hang(): void;
  /** 护心镜按下去多少 0 … 1 */
  press(k: number): void;
  /** 三道光带：帽翅→左肩、左肩→右肩、右肩→右腕 */
  ghosts: Ghost[];
  /** 三道光带走的路（躯干局部）。第三条照右臂眼下的姿势现取 */
  ghostPath(i: number): THREE.Vector3[];
  /** 点了说「手扳不动」的手臂、扇的点区 */
  limbZones: THREE.Mesh[];
  /** 其中扇子的那一个 */
  fanZone: THREE.Mesh;
  /** 举着的右手（捧手） */
  handZone: THREE.Mesh;
  slots: Record<Organ, Slot>;
  organs: Record<Organ, THREE.Group>;
  heartGlow: THREE.MeshStandardMaterial;
  heartLight: THREE.PointLight;
  /** 玉眼：[左, 右]（铜人自己的左右） */
  eyes: THREE.Mesh[];
  /** 铜袍八片（演出时开合）：每片的铰链组 */
  robe: { g: THREE.Group; axis: THREE.Vector3 }[];
  /** 剪影用：每个部位的网格 */
  parts: Record<'head' | 'LA' | 'RA' | 'fan' | 'body', THREE.Mesh[]>;
  /** 照角度摆（连续值，动画每帧调） */
  apply(a: { head: number; LA: number; RA: number; fan: number; levers: number[] }): void;
  /** 胸扇开合 0 … 1 */
  setDoors(k: number): void;
  /** 铜袍八片开合 0 … 1 */
  setRobe(k: number): void;
  M: FigMats;
}

export function buildFigure(mats: Mats): Figure {
  const M = figMats(mats);
  const root = new THREE.Group();
  const turn = new THREE.Group();
  root.add(turn);
  const torso = new THREE.Group();
  turn.add(torso);

  // ---- 转座：紫檀，束腰一圈雕花，顶上一面铜盘；座沿嵌金字 ----
  {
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
    g.add(
      new THREE.Mesh(
        new THREE.LatheGeometry(
          prof.map(([r, y]) => new THREE.Vector2(r, y)),
          96,
        ),
        mats.wood,
      ),
    );
    // 束腰一圈黑漆地，上面嵌金字（原来是雕花木，金字压在花上读不出来）
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.13, 96, 1, true), M.lacquer);
    band.position.y = 0.29;
    g.add(band);
    for (const [y, r] of [
      [0.05, 1.325],
      [0.505, 1.255],
      [0.225, 1.05],
      [0.355, 1.05],
    ]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 120), mats.gold);
      t.rotation.x = PI / 2;
      t.position.y = y;
      g.add(t);
    }
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.04, 0.04, 96), M.dark);
    plate.position.y = 0.58;
    g.add(plate);
    // 座沿嵌金字（DESIGN「铭文铸在座沿」；第三轮美术评审：画面里找不到）：束腰一圈，《列子·汤问》偃师那一段
    g.add(rimInscription(mats));
    turn.add(shadowed(g));
  }

  // ---- 铜袍：八片喇叭形，从垂着的手下方才往外张；每片顶上一道铰（演出时像花一样张开） ----
  const ROBE: [number, number][] = [
    [1.04, 0.62],
    [0.98, 0.84],
    [0.86, 1.22],
    [0.72, 1.7],
    [0.6, 2.2],
    [0.52, 2.62],
    [0.485, 3.04],
  ];
  const robe: { g: THREE.Group; axis: THREE.Vector3 }[] = [];
  for (let i = 0; i < 8; i++) {
    const c = (i / 8) * PI * 2;
    // band: 1：每片的 UV 是整张纹样板（横跨一片、竖贯袍长）
    const sh = new Shell({ prof: ROBE, phi0: c - PI / 8 + 0.008, phi1: c + PI / 8 - 0.008, t: 0.03, sz: 0.84, rows: 30, seg: 14, wear: 0.5, band: 1 });
    const top = sh.at(2.98, c, 0).p;
    const g = new THREE.Group();
    g.position.copy(top);
    const inner = new THREE.Group();
    inner.position.copy(top).negate();
    g.add(inner);
    inner.add(shadowed(new THREE.Mesh(sh.geo(), [M.robe, M.bzIn])));
    inner.add(ringOn(sh, 0.66, c - PI / 8 + 0.02, c + PI / 8 - 0.02, 0.004, 0.012, M.gold, 12));
    inner.add(ringOn(sh, 2.9, c - PI / 8 + 0.02, c + PI / 8 - 0.02, 0.004, 0.008, M.goldDim, 12));
    for (const s of [-1, 1]) {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 12; k++) pts.push([lerp(0.68, 2.92, k / 12), c + s * (PI / 8 - 0.03)]);
      inner.add(tube(curveOn(sh.at, pts, 0.004), 0.006, M.goldDim));
    }
    for (let k = 0; k < 3; k++) inner.add(rivet(M, sh.at(2.82, c + (k - 1) * 0.22, 0), 0.016));
    // 袍片上铸出来的三道纹带（錾花铜、上下各一道金线）和下摆一圈翻边：素面的喇叭像一条裙子（G3 第一版）
    for (const [y0, y1] of [
      [0.66, 0.8],
      [1.42, 1.56],
      [2.3, 2.42],
    ]) {
      const prof: [number, number][] = [];
      for (let k = 0; k <= 4; k++) {
        const y = lerp(y0, y1, k / 4);
        prof.push([sh.at(y, c, 0).p.distanceTo(V(0, y, 0)) / Math.hypot(Math.sin(c), 0.84 * Math.cos(c)) + 0.018 * Math.sin((Math.PI * k) / 4) + 0.008, y]);
      }
      const b = new Shell({ prof, phi0: c - PI / 8 + 0.01, phi1: c + PI / 8 - 0.01, t: 0.02, sz: 0.84, rows: 6, seg: 14, wear: 0.6, band: 2 });
      inner.add(shellMesh(b, M, 'band'));
      for (const y of [y0 + 0.004, y1 - 0.004]) inner.add(ringOn(b, y, c - PI / 8 + 0.02, c + PI / 8 - 0.02, 0.003, 0.006, M.gold, 10));
    }
    // 袍片下摆中间一枚云头
    {
      const at = sh.at(1.02, c, 0.008);
      const cl = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 24, PI * 1.6), M.goldDim);
      cl.position.copy(at.p);
      cl.quaternion.setFromUnitVectors(V(0, 0, 1), at.n);
      inner.add(cl);
    }
    fuseTrim(inner, M.gold);
    fuseTrim(inner, M.goldDim);
    torso.add(g);
    robe.push({ g, axis: V(Math.cos(c), 0, -Math.sin(c)) });
  }

  // ---- 腰带 + 腹：三道套环 ----
  const belt = new Shell({
    prof: [
      [0.47, 3.0],
      [0.49, 3.07],
      [0.475, 3.15],
    ],
    t: 0.03,
    sz: 0.78,
    rows: 8,
    seg: 96,
    wear: 0.3,
    band: 7,
  });
  torso.add(shellMesh(belt, M, 'band'));
  for (const y of [3.005, 3.145]) torso.add(ringOn(belt, y, 0, PI * 2, 0.002, 0.009, M.gold, 64));
  {
    const plate = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.15, 0.04, 2, 0.015), M.gold);
    plate.position.copy(belt.at(3.075, 0, 0.014).p);
    torso.add(plate);
  }
  [
    [3.14, 3.34, 0.4],
    [3.29, 3.48, 0.42],
    [3.43, 3.62, 0.445],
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
    torso.add(shellMesh(h, M, 'band'));
  });

  // ---- 胸：前两扇胸扇（3.56 … 4.4，能开）、上面一道固定的肩甲（金线横过它）、后半 ----
  const CHEST_LO: [number, number][] = [
    [0.46, 3.56],
    [0.56, 3.74],
    [0.625, 3.98],
    [0.64, 4.2],
    [0.612, 4.4],
  ];
  const CHEST: [number, number][] = [
    [0.46, 3.56],
    [0.56, 3.74],
    [0.625, 3.98],
    [0.64, 4.2],
    [0.605, 4.42],
    [0.49, 4.57],
    [0.3, 4.66],
  ];
  const CHEST_HI: [number, number][] = [
    [0.614, 4.38],
    [0.58, 4.48],
    [0.49, 4.57],
    [0.3, 4.66],
  ];
  const CSZ = 0.66;
  const backH = new Shell({ prof: CHEST, phi0: PI / 2, phi1: (PI * 3) / 2, t: 0.03, sz: CSZ, rows: 36, seg: 40, wear: 0.45 });
  torso.add(shadowed(new THREE.Mesh(backH.geo(), [M.chased, M.bzIn])));
  const yoke = new Shell({ prof: CHEST_HI, phi0: -PI / 2, phi1: PI / 2, t: 0.03, sz: CSZ, rows: 16, seg: 48, wear: 0.5 });
  torso.add(shellMesh(yoke, M, 'band'));
  torso.add(ringOn(yoke, 4.395, -PI / 2, PI / 2, 0.004, 0.011, M.gold, 40));
  torso.add(ringOn(backH, 4.64, PI / 2, (PI * 3) / 2, 0.004, 0.01, M.gold, 24));
  torso.add(ringOn(yoke, 4.64, -PI / 2, PI / 2, 0.004, 0.01, M.gold, 24));
  // 胸：一组「鼓」（一息时胸扇一鼓）；两扇各装在自己的铰上
  const chest = new THREE.Group();
  chest.position.set(0, 4.0, 0);
  torso.add(chest);
  const chestIn = new THREE.Group();
  chestIn.position.set(0, -4.0, 0);
  chest.add(chestIn);
  const hingeX = 0.6;
  const mkDoor = (s: 1 | -1) => {
    const sh = new Shell({ prof: CHEST_LO, phi0: s > 0 ? 0.012 : -PI / 2, phi1: s > 0 ? PI / 2 : -0.012, t: 0.03, sz: CSZ, rows: 30, seg: 32, wear: 0.45 });
    const door = new THREE.Group();
    door.position.set(s * hingeX, 0, 0);
    chestIn.add(door);
    const d = new THREE.Group();
    d.position.set(-s * hingeX, 0, 0);
    door.add(d);
    const shell = new THREE.Mesh(sh.geo(), [M.chased, M.bzIn]);
    const dragon = dragonDecal(shell, sh, s, M);
    d.add(shadowed(shell), dragon);
    // 合缝的金边、下沿的金边
    const ys: number[] = [];
    for (let k = 0; k <= 20; k++) ys.push(lerp(3.58, 4.38, k / 20));
    d.add(tube(curveOn(sh.at, ys.map((y) => [y, s * 0.03] as [number, number]), 0.003), 0.009, M.gold));
    d.add(ringOn(sh, 3.575, s > 0 ? 0.02 : -PI / 2, s > 0 ? PI / 2 : -0.02, 0.004, 0.01, M.gold, 24));
    // 胸扇上的錾花：一朵团花，几粒铆钉
    for (const y of [3.72, 4.25]) d.add(rivet(M, sh.at(y, s * 1.2, 0), 0.016));
    return { door, d, sh };
  };
  const DL = mkDoor(1);
  const DR = mkDoor(-1);
  for (const y of [3.82, 4.22])
    for (const s of [-1, 1]) {
      const k = axle(M, 0.028, 0.12, 'y', true);
      k.position.set(s * (hingeX + 0.02), y, 0.0);
      torso.add(k);
    }
  // 护心镜：胸扇的扣，按它吸气。装在左扇上、压住合缝
  const mirror = new THREE.Group();
  // 按钮的样子（2026-12-22）：镜子高出胸甲一截，套在一圈铜箍里，按下去陷进箍里。镜钮是玉的
  const plunger = new THREE.Group();
  const PROUD = 0.06;
  const knob = M.jade.clone();
  {
    const at = DL.sh.at(4.02, 0.0, 0.0);
    mirror.position.copy(at.p).add(V(0, 0, 0.012));
    // 镜背：AI 铜镜背浮雕贴在朝外的那一面（圆柱的顶面 UV 正好是一整张圆）；镜钮还是那粒金的
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 56), [M.dark, M.mirror, M.dark]);
    disc.rotation.x = PI / 2;
    const bez = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.018, 10, 56), mats.gold);
    bez.position.z = 0.014;
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.078, 28, 14, 0, PI * 2, 0, PI / 2), knob);
    boss.rotation.x = PI / 2;
    boss.scale.y = 0.7;
    boss.position.z = 0.012;
    // 原来镜面一圈十六粒连珠：浮雕自己有云纹带，拿掉
    plunger.add(disc, bez, boss);
    plunger.position.z = PROUD;
    const collar = new THREE.Mesh(
      new THREE.LatheGeometry([[0.236, -0.03], [0.275, -0.03], [0.278, 0.03], [0.262, 0.046], [0.24, 0.046], [0.236, -0.03]].map(([x, y]) => new THREE.Vector2(x, y)), 56),
      M.dark,
    );
    collar.rotation.x = PI / 2;
    mirror.add(plunger, collar);
    DL.d.add(shadowed(mirror));
  }
  const mirrorZone = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 24), new THREE.MeshBasicMaterial({ visible: false }));
  mirrorZone.rotation.x = PI / 2;
  mirror.add(mirrorZone);

  // ---- 胸腔：内壁、槽板、五个槽 ----
  const slots = {} as Record<Organ, Slot>;
  const organs = {} as Record<Organ, THREE.Group>;
  {
    const cav = new THREE.Group();
    torso.add(cav);
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.02, 48), M.dark);
    floor.scale.z = CSZ;
    floor.position.y = 3.58;
    cav.add(floor);
    // 槽板：錾花铜衬板，槽是挖下去的暗形，边上一道金；三排之间两道金隔板，像一只格架
    // （G3 第一版是素面暗铜：五个空槽在暗板上一衬，肺两叶、心、肾一对，看上去是一张脸）
    const board = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.86, 0.04, 2, 0.02), M.boneRelief);
    board.position.set(0, 4.0, -0.13);
    cav.add(shadowed(board));
    for (const y of [4.155, 3.835]) {
      const shelf = new THREE.Mesh(new RoundedBoxGeometry(0.98, 0.028, 0.07, 2, 0.01), mats.gold);
      shelf.position.set(0, y, -0.09);
      cav.add(shadowed(shelf));
    }
    for (const x of [-0.47, 0.47]) {
      const post = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.84, 0.07, 2, 0.01), mats.gold);
      post.position.set(x, 4.0, -0.09);
      cav.add(post);
    }
    const slotGeo = (o: Organ) => {
      if (o === '心') return new THREE.CircleGeometry(0.135, 32);
      return new THREE.ShapeGeometry(organShape(o), 16);
    };
    const outline = (o: Organ): THREE.Vector3[] => {
      if (o === '心') {
        const p: THREE.Vector3[] = [];
        for (let k = 0; k <= 32; k++) p.push(V(Math.cos((k / 32) * PI * 2) * 0.14, Math.sin((k / 32) * PI * 2) * 0.14, 0));
        return p;
      }
      return organShape(o)
        .getPoints(24)
        .map((q) => V(q.x * 1.06, q.y * 1.06, 0));
    };
    for (const o of ORGANS) {
      const [x, y] = SLOT_AT[o];
      const glow = M.slot.clone();
      const m = new THREE.Mesh(slotGeo(o), glow);
      m.scale.setScalar(1.08);
      m.position.set(x, y, -0.108);
      cav.add(m);
      // 槽口描一道暗金细线（第二轮美术评审：亮金粗边像儿童的形状配对玩具）
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline(o), true), 64, 0.0055, 5, true), M.goldDim);
      line.position.set(x, y, -0.106);
      cav.add(line);
      const zone = new THREE.Mesh(new THREE.BoxGeometry(o === '肺' ? 0.62 : 0.3, o === '脾' ? 0.32 : 0.24, 0.12), new THREE.MeshBasicMaterial({ visible: false }));
      zone.position.set(x, y, -0.05);
      cav.add(zone);
      slots[o] = { at: V(x, y, -0.07), glow, zone };
    }
  }
  // 五件脏器（先造好，摆在哪由关卡定）
  const hl = heartLantern(mats);
  /** 刻线里的墨：深褐、哑（纯黑的线像笔画上去的） */
  const incise = new THREE.MeshStandardMaterial({ color: 0x3a2312, roughness: 0.9, metalness: 0 });
  for (const o of ORGANS) {
    if (o === '心') {
      organs[o] = hl.root;
      continue;
    }
    const g = new THREE.Group();
    const carve = ORGAN_CARVE[o];
    // 圆边（G5）：倒角加深成四分之一圆、五段，往里让 inset，外沿和原来一样大（原来 0.018 的小倒角，顶面是一整块平的）
    const BS = 0.018 + carve.inset;
    const geo = new THREE.ExtrudeGeometry(organShape(o), { depth: 0.02, bevelEnabled: true, bevelThickness: 0.035, bevelSize: BS, bevelOffset: -carve.inset, bevelSegments: 5, curveSegments: 18 });
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.4 + 0.5, uv.getY(i) * 1.4 + 0.5);
    geo.translate(0, 0, -0.01);
    geo.computeVertexNormals();
    g.add(shadowed(new THREE.Mesh(geo, M.boxwood)));
    // 阴刻填墨（原来顶面正中一圈粗金边，第五栏「像饼干」）
    const Z = 0.0447;
    for (const line of carve.lines) {
      const pts = line.map(([x, y]) => V(x, y, Z));
      const curve = pts.length > 2 ? new THREE.CatmullRomCurve3(pts) : new THREE.LineCurve3(pts[0], pts[1]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.003, 4, false), incise));
    }
    g.add(organGlyph(o, mats));
    organs[o] = g;
  }
  const heartLight = new THREE.PointLight(0xffa050, 0, 2.2, 1.8);
  heartLight.position.set(0, 4.0, 0.3);
  torso.add(heartLight);

  // ---- 颈 ----
  [
    [4.6, 0.25, 0.08],
    [4.68, 0.21, 0.08],
    [4.76, 0.185, 0.08],
  ].forEach(([y, r, h]) => {
    const n = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r, h, 40), M.bone);
    n.scale.z = 0.92;
    n.position.y = y;
    torso.add(shadowed(n));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, 0.009, 8, 40), mats.gold);
    ring.rotation.x = PI / 2;
    ring.position.y = y + h / 2;
    ring.scale.y = 0.92;
    torso.add(ring);
  });

  // ---- 头：歪（z）里面套一个瞥（y） ----
  const head = new THREE.Group();
  head.position.y = 4.82;
  torso.add(head);
  const look = new THREE.Group();
  head.add(look);
  look.add(shadowed(new THREE.Mesh(headGeo(), M.bone)));
  // 耳：长垂的傀儡耳，贴在颊后（侧看认得出是一颗头）
  for (const sx of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(sx * 0.362, 0.4, -0.08);
    ear.rotation.y = sx * 0.35;
    const lobe = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), M.bone);
    lobe.scale.set(0.034, 0.13, 0.068);
    ear.add(lobe);
    const hole = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), M.groove);
    hole.scale.set(0.012, 0.06, 0.03);
    hole.position.set(sx * 0.026, 0.025, 0.006);
    ear.add(hole);
    look.add(shadowed(ear));
  }
  look.add(shadowed(new THREE.Mesh(maskGeo(), M.facePair)));
  // 面板（G4 第 2 条）：程序化的脸到头了，就把「面具棱」做成器物语言——脸是一块装上去的铜面板，
  // 边上一道凸起的框、一圈铆钉，两鬓各一副合页（面板可以开，偃师「废其心」的那种机关）
  {
    const inset = 0.03;
    const loop: THREE.Vector3[] = [];
    const N = 160;
    const edgeAt = (t: number, k: number): [number, number] => {
      // 超椭圆沿参数域的边走（参数域是方的，面具的宽度由 maskHalfW 给）
      const c = Math.cos(t);
      const sn = Math.sin(t);
      const u = Math.sign(c) * Math.pow(Math.abs(c), 0.3);
      const fy = Math.sign(sn) * Math.pow(Math.abs(sn), 0.3) * (1 - k);
      return [u * (1 - k) * maskHalfW(fy), fy];
    };
    for (let i = 0; i < N; i++) {
      const [fx, fy] = edgeAt((i / N) * PI * 2, inset);
      loop.push(maskAt(fx, fy, 0.002).p);
    }
    look.add(tube(new THREE.CatmullRomCurve3(loop, true, 'centripetal'), 0.0085, M.trim, true));
    // 铆钉：框里面一圈，顶上那段藏在幞头里不放
    const rivet = new THREE.SphereGeometry(1, 12, 8, 0, PI * 2, 0, PI / 2);
    const R = 34;
    for (let i = 0; i < R; i++) {
      const t = (i / R) * PI * 2 + 0.05;
      const [fx, fy] = edgeAt(t, inset + 0.07);
      if (fy > 0.62) continue;
      const at = maskAt(fx, fy, 0.0);
      const r = new THREE.Mesh(rivet, M.goldDim);
      r.scale.set(0.0085, 0.006, 0.0085);
      r.position.copy(at.p);
      r.quaternion.setFromUnitVectors(V(0, 1, 0), at.n);
      look.add(r);
    }
    // 合页：两鬓各两节，竖着贴在面板边上
    for (const sx of [1, -1])
      for (const fy of [0.42, -0.02]) {
        const at = maskAt(sx * maskHalfW(fy) * 0.99, fy, 0.006);
        const kn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.075, 12), M.trim);
        kn.position.copy(at.p);
        const tan = maskAt(sx * maskHalfW(fy + 0.02) * 0.99, fy + 0.02, 0.006).p.sub(at.p).normalize();
        kn.quaternion.setFromUnitVectors(V(0, 1, 0), tan);
        look.add(shadowed(kn));
        const leaf = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.065, 0.006, 1, 0.002), M.trim);
        const inner = maskAt(sx * maskHalfW(fy) * 0.9, fy, 0.004);
        leaf.position.copy(inner.p);
        leaf.lookAt(inner.p.clone().add(inner.n));
        look.add(shadowed(leaf));
        for (const dy of [-0.018, 0.018]) {
          const pin = new THREE.Mesh(rivet, M.goldDim);
          pin.scale.set(0.006, 0.004, 0.006);
          pin.position.copy(inner.p).addScaledVector(inner.n, 0.003).add(V(0, dy, 0));
          pin.quaternion.setFromUnitVectors(V(0, 1, 0), inner.n);
          look.add(pin);
        }
      }
  }
  fuseTrim(look, M.goldDim);
  // 眉、眼线：刻出来的（暗槽），不描金
  for (const sgn of [-1, 1]) {
    const brow: [number, number][] = [];
    for (let k = 0; k <= 14; k++) {
      const ax = lerp(0.1, 0.78, k / 14);
      const bt = clamp01((ax - 0.05) / 0.85);
      brow.push([sgn * ax, 0.33 + 0.06 * Math.sin(PI * Math.pow(bt, 0.8))]);
    }
    look.add(tube(curveOn(maskAt, brow, 0.0), 0.0055, M.groove));
    const lid: [number, number][] = [];
    for (let k = 0; k <= 12; k++) {
      const ex = lerp(-1, 1, k / 12);
      lid.push([sgn * (EYE.x + ex * EYE.w), EYE.y + EYE.h * Math.sqrt(Math.max(0, 1 - ex * ex)) * (1 + 0.35 * ex) + 0.004]);
    }
    look.add(tube(curveOn(maskAt, lid, 0.0), 0.0045, M.groove));
  }
  // 玉眼（各一份材质：废心时一盏一盏暗下去；瞬目是一只眼）
  const eyes: THREE.Mesh[] = [];
  for (const s of [1, -1]) {
    const at = maskAt(s * EYE.x, EYE.y - 0.004, -0.004);
    const e = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), M.eye.clone());
    eyes.push(e);
    e.scale.set(EYE.w * MK.hw * 0.96, EYE.h * MK.hh * 1.3, 0.016);
    e.position.copy(at.p);
    e.quaternion.setFromUnitVectors(V(0, 0, 1), at.n);
    e.rotateZ(s * 0.12);
    look.add(e);
  }
  // 嘴：一道刻线
  {
    const m: [number, number][] = [];
    for (let k = 0; k <= 8; k++) {
      const ax = lerp(-0.17, 0.17, k / 8);
      m.push([ax, -0.56 - 0.004 - 0.02 * (ax / 0.2) ** 2]);
    }
    look.add(tube(curveOn(maskAt, m, 0.0), 0.004, M.groove));
  }
  // 展脚幞头：脑后一座「山」，帽檐一道金，两只长脚从脑后平伸，脚尖一粒铜珠
  const feet = {} as { L: THREE.Group; R: THREE.Group };
  const beads = {} as { L: THREE.Mesh; R: THREE.Mesh };
  const beadZones = {} as { L: THREE.Mesh; R: THREE.Mesh };
  const beadRest = {} as { L: THREE.Mesh; R: THREE.Mesh };
  const wingZones = {} as { L: THREE.Mesh; R: THREE.Mesh };
  const wingRest = {} as { L: THREE.Mesh; R: THREE.Mesh };
  const pulls = {} as { L: Pull; R: Pull };
  {
    const capMat = M.lacquer;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, PI * 2, 0, PI / 2), capMat);
    dome.scale.set(0.345, 0.32, 0.37);
    dome.position.set(0, 0.66, -0.085);
    look.add(dome);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.34, 0.12, 48, 1, true), capMat);
    skirt.scale.z = 0.37 / 0.345;
    skirt.position.set(0, 0.6, -0.085);
    look.add(skirt);
    // 帽檐的金只绕脑后半圈：整圈的话从正面看是一道横过眉眼的金箍（两轮美术评审）
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.014, 8, 48, PI * 1.2), mats.gold);
    rim.rotation.x = PI / 2;
    rim.rotation.z = PI * 0.9;
    rim.scale.y = 0.37 / 0.345;
    rim.position.set(0, 0.545, -0.085);
    look.add(rim);
    // 后山：方的（圆角大了像一个发髻）
    const hill = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.3, 0.24, 3, 0.04), capMat);
    hill.position.set(0, 0.95, -0.22);
    look.add(hill);
    const hillBand = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.03, 0.28, 2, 0.012), mats.gold);
    hillBand.position.set(0, 0.83, -0.2);
    look.add(hillBand);
    for (const [k, s] of [
      ['L', 1],
      ['R', -1],
    ] as const) {
      // 展脚从脑后平伸。位置、长短和扇的让位是照诚实条件 11 的自动检查（__l7.checkClicks）在页面里搜出来的：
      // 81 个姿态下两颗铜珠、护心镜从交互机位都不被手臂、扇挡住（G3：原来 z -0.32、高 0.74，头左歪且右臂举起时右珠落在右臂后面）
      const f = new THREE.Group();
      f.position.set(s * 0.22, 0.8, -0.35);
      f.scale.x = s;
      look.add(f);
      // 右脚长一成（G5 冷玩：头摆正、右臂举起的 9 个姿态里，右珠整颗躲在举起的扇臂后面，冷玩卡在最后一手）。
      // 搜过：两只一起长，左珠在头左歪、左臂举起时躲到左臂后面；动机位的偏航，4:3 下两颗都会被挡。
      // 交互机位里左脚朝里、看着本来就短一截，长短差看不出来（__l7.beadVis：81 个姿态里两颗珠都至少露出一半）
      const L = k === 'R' ? 1.05 : 0.95;
      // 展脚是一条扁的漆铜片，往梢头微微放宽（宋代直脚幞头）；梢头一片扁圆的金脚尖，就是扳的地方
      const sh = new THREE.Shape();
      sh.moveTo(0, -0.028);
      sh.lineTo(L, -0.04);
      sh.lineTo(L, 0.04);
      sh.lineTo(0, 0.028);
      sh.closePath();
      const bar = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }), capMat);
      bar.position.z = -0.008;
      f.add(bar);
      const edge = new THREE.Mesh(new RoundedBoxGeometry(L - 0.04, 0.008, 0.026, 1, 0.003), mats.gold);
      edge.position.set(L / 2, 0.03, 0);
      f.add(edge);
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.058, 24, 14), M.goldDim);
      bead.scale.set(1.6, 1.25, 0.4);
      // 珠心位置不动（L + 0.03）：诚实条件 11 的自动检查是按这个位置搜出来的
      bead.position.x = L + 0.03;
      f.add(bead);
      const zone = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
      zone.position.copy(bead.position);
      f.add(zone);
      // 环不直接挂在脚尖上，用一根弯金钩挑出去：直挂的话，头左歪、同一侧手臂举着的几种姿态里环躲在手臂后面，只露四成。
      // 位置是照 __l7.ringVis 在页面里搜的：27 种头、臂的姿态里两只环都看得见大半（数在 LOG 2026-12-22）
      const at = k === 'R' ? V(L + 0.29, 0.09, 0.2) : V(L - 0.25, 0.02, 0.12);
      const p = (pulls[k] = pull(M, 0.3));
      p.root.position.copy(at);
      p.rest = at.y;
      const from = k === 'R' ? V(L + 0.05, 0, 0) : V(L - 0.25, 0, 0.01);
      const bend = k === 'R' ? [V(L + 0.17, 0.0, 0.06), V(L + 0.26, 0.05, 0.16)] : [V(L - 0.25, 0.035, 0.06)];
      p.hook = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, ...bend, at.clone()]), 20, 0.013, 8), M.gold);
      p.hook.userData.noShadow = true;
      f.add(p.root, p.hook);
      feet[k] = f;
      beads[k] = bead;
      beadZones[k] = zone;
      // 瞥的时候不跟着转的那一个：look 这时还没转（单位阵），f 的局部变换直接套上去就是头里的位置
      const rest = zone.clone();
      f.updateMatrix();
      rest.applyMatrix4(f.matrix);
      head.add(rest);
      beadRest[k] = rest;
      // 杆：从头的轮廓外（f 里 0.2，头里那一截不算，免得点脸也歪头）到脚尖
      const wing = new THREE.Mesh(new THREE.BoxGeometry(L + 0.03 - 0.2, 0.22, 0.16), new THREE.MeshBasicMaterial({ visible: false }));
      wing.position.x = 0.2 + (L + 0.03 - 0.2) / 2;
      f.add(wing);
      wingZones[k] = wing;
      const wRest = wing.clone();
      wRest.applyMatrix4(f.matrix);
      head.add(wRest);
      wingRest[k] = wRest;
    }
  }

  // ---- 四肢 ----
  const L = buildArm(M, 1, 5);
  const R = buildArm(M, -1, 13);
  torso.add(L.root, R.root);
  // 左手是一柄合着的扇，一直不开（左手不在金线上）
  L.fan.set(0);

  // ---- 小展脚 ×4 ----
  const levers: Lever[] = [];
  {
    const neck = lever(M, 0.3);
    neck.root.position.set(0.12, 4.68, 0.2);
    torso.add(neck.root);
    const la = lever(M);
    la.root.position.set(0.56, 4.66, 0.3);
    torso.add(la.root);
    const ra = lever(M);
    ra.root.position.set(-0.56, 4.66, 0.3);
    ra.root.scale.x = -1;
    torso.add(ra.root);
    const wr = lever(M, 0.32);
    wr.root.scale.x = -1;
    torso.add(wr.root);
    levers.push(neck, la, ra, wr);
  }

  // ---- 腰带右前方挂的玉环：拉一下退回上一手。交互机位从它右前方看过来，手臂垂着、举着都挡不住这里 ----
  const sash = pull(M, 0.2, 0.085);
  {
    const at = belt.at(3.06, -0.62, 0.13);
    sash.root.position.copy(at.p);
    torso.add(sash.root);
  }

  // ---- 光带三道 ----
  const ghosts = [ghost(), ghost(), ghost()];
  for (const g of ghosts) torso.add(g.root);

  // ---- 点区：手臂、扇（点了说「手扳不动」）、举着的右手（捧） ----
  const hit = () => new THREE.MeshBasicMaterial({ visible: false });
  const limbZones: THREE.Mesh[] = [];
  for (const a of [L, R]) {
    const z1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.95, 10), hit());
    z1.position.y = -0.48;
    a.hum.add(z1);
    const z2 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.85, 10), hit());
    z2.position.y = -0.42;
    a.fore.add(z2);
    limbZones.push(z1, z2);
  }
  const fanZone = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 24, 1, false, -PI / 2, PI), hit());
  fanZone.rotation.x = PI / 2;
  R.fan.root.add(fanZone);
  limbZones.push(fanZone);
  const handZone = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), hit());
  handZone.position.y = -0.15;
  R.hand.add(handZone);

  // ---- 错金线三节 ----
  root.updateMatrixWorld(true);
  const segs = [new Seg(), new Seg(), new Seg()];
  {
    // 第一节：幞头左脚根 → 头左侧 → 颈 → 颈上的小展脚 → 左肩的小展脚
    const C = V(0, 0.5, -0.08);
    const E = V(0.318, 0.475, 0.335);
    const cranPt = (th: number, a: number) => {
      const dir = V(Math.sin(th) * Math.sin(a), Math.cos(th), Math.sin(th) * Math.cos(a));
      return V(C.x + E.x * dir.x, C.y + E.y * dir.y, C.z + E.z * dir.z);
    };
    segs[0].piece(look, [V(0.22, 0.8, -0.33), cranPt(1.25, 1.95), cranPt(1.6, 1.6), cranPt(1.95, 1.2), cranPt(2.35, 0.75), V(0.12, 0.03, 0.12)]);
    segs[0].piece(torso, [V(0.15, 4.78, 0.15), V(0.14, 4.72, 0.19), V(0.12, 4.68, 0.22)]);
    segs[0].piece(torso, [V(0.16, 4.66, 0.24), V(0.3, 4.63, 0.28), V(0.45, 4.64, 0.31), V(0.56, 4.66, 0.33)]);
    // 第二节：左肩 → 横过肩甲 → 右肩
    segs[1].on(torso, yoke.at, [
      [4.6, 1.2],
      [4.5, 0.85],
      [4.45, 0.4],
      [4.44, 0.0],
      [4.45, -0.4],
      [4.5, -0.85],
      [4.6, -1.2],
    ]);
    // 第三节：右肩 → 右臂外侧 → 腕 → 手板 → 扇轴（R 的局部是镜像的：外侧 phi = π/2）
    segs[2].piece(R.hum, [V(0.13, -0.05, 0.12), V(0.17, -0.2, 0.06)]);
    segs[2].on(R.hum, R.up.at, [
      [-0.3, PI / 2 - 0.25],
      [-0.55, PI / 2 - 0.15],
      [-0.84, PI / 2 - 0.1],
    ]);
    segs[2].on(R.fore, R.foreSh.at, [
      [-0.12, PI / 2 - 0.5],
      [-0.4, PI / 2 - 0.4],
      [-0.72, PI / 2 - 0.3],
    ]);
    segs[2].piece(R.hand, [V(0.06, -0.02, 0.06), V(0.05, -0.12, 0.04), V(0.0, -0.24, -0.02)]);
  }

  // ---- 剪影用的部位标记 ----
  const parts: Figure['parts'] = { head: [], LA: [], RA: [], fan: [], body: [] };
  const tag = (o: THREE.Object3D, k: keyof Figure['parts']) =>
    o.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.userData.part = k;
    });
  tag(root, 'body');
  tag(head, 'head');
  tag(L.root, 'LA');
  tag(R.root, 'RA');
  tag(R.fan.root, 'fan');
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material;
    if (mat && !Array.isArray(mat) && (mat as THREE.MeshBasicMaterial).visible === false) return;
    if (mesh.userData.noShadow) return;
    parts[mesh.userData.part as keyof Figure['parts']].push(mesh);
  });

  shadowed(root);
  // 线、点区不投影
  for (const s of segs) for (const m of s.meshes) m.castShadow = false;
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (mesh.isMesh && (mesh.userData.noShadow || (mesh.material as THREE.MeshBasicMaterial).visible === false)) mesh.castShadow = mesh.receiveShadow = false;
  });
  // 护心镜按下去、弹回来都在胸甲的影子里：不投影，省得一按就重画整张影子
  plunger.traverse((m) => (m.castShadow = false));
  // 铜人是圆柱、球面：纯金属在点光下只剩一条高光，多反一点屋里的环境
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (mesh.isMesh && !mesh.userData.noShadow) envScale(mesh, 1.5);
  });

  const hangOne = (p: Pull, s: number, tilt: number) => {
    // 挂点在歪着的头上、右边那只还是镜像的：先把头歪的那点角度转回来，再加上晃
    p.root.rotation.z = s * (p.sway - tilt);
    p.root.position.y = p.rest - p.tug;
  };
  sash.rest = sash.root.position.y;
  const hang = () => {
    hangOne(pulls.L, 1, head.rotation.z + feet.L.rotation.z);
    hangOne(pulls.R, -1, head.rotation.z + feet.R.rotation.z);
    hangOne(sash, 1, 0);
  };
  const toTorso = (o: THREE.Object3D, p: THREE.Vector3) => torso.worldToLocal(o.localToWorld(p));
  const ghostPath = (i: number): THREE.Vector3[] => {
    torso.updateWorldMatrix(true, true);
    const [, la, ra, wr] = levers.map((lv) => lv.root.position.clone());
    if (i === 0) return [toTorso(feet.L, V(0.12, 0, 0.05)), V(0.42, 5.0, 0.25), la];
    if (i === 1) return [la, V(0.32, 4.5, 0.46), V(0, 4.42, 0.56), V(-0.32, 4.5, 0.46), ra];
    return [ra, toTorso(R.hum, V(0.16, -0.35, 0.2)), toTorso(R.fore, V(0.1, -0.1, 0.2)), toTorso(R.fore, V(0.08, -0.5, 0.18)), wr];
  };

  const wristW = new THREE.Vector3();
  const apply: Figure['apply'] = (a) => {
    head.rotation.z = a.head;
    L.swing.rotation.z = a.LA;
    R.swing.rotation.z = a.RA;
    R.fan.set(a.fan);
    levers.forEach((lv, i) => (lv.arm.rotation.z = a.levers[i]));
    // 右腕的小展脚：跟着手腕的位置走，角度照躯干算
    torso.updateWorldMatrix(true, true);
    R.wrist.getWorldPosition(wristW);
    torso.worldToLocal(wristW);
    levers[3].root.position.copy(wristW).add(V(-0.1, 0.0, 0.14));
    hang();
  };

  return {
    root,
    turn,
    torso,
    head,
    look,
    arms: { L, R },
    levers,
    segs,
    doors: { L: DL.door, R: DR.door },
    chest,
    mirror,
    mirrorZone,
    feet,
    beads,
    beadZones,
    beadRest,
    wingZones,
    wingRest,
    pulls,
    sash,
    knob,
    hang,
    press: (k: number) => void (plunger.position.z = PROUD - 0.052 * k),
    ghosts,
    ghostPath,
    limbZones,
    fanZone,
    handZone,
    slots,
    organs,
    heartGlow: hl.glow,
    heartLight,
    eyes,
    robe,
    parts,
    apply,
    setDoors(k: number) {
      const a = 1.85 * k;
      DL.door.rotation.y = a;
      DR.door.rotation.y = -a;
    },
    setRobe(k: number) {
      for (const r of robe) r.g.quaternion.setFromAxisAngle(r.axis, -0.55 * k);
    },
    M,
  };
}
