import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fitGrain, variant, type Mats } from '../mats';

/**
 * 小样的木作和铜作：带斜棱的方料、弧形的轮辋、车出来的回转件、弯管、销钉。
 * 同一种料攒成一堆（Pile），最后并成一件交给显卡：榫头、铁箍、钉子加得再多，也只多出几个面。
 */
export type P3 = [number, number, number];
type Axis = 'x' | 'y' | 'z';

const AX: Axis[] = ['x', 'y', 'z'];
/** 每件料从木纹、铜面上不同的地方下刀 */
let cut = 0;

/** 攒面：每个面自己的法线，棱角是硬的 */
class Faces {
  private p: number[] = [];
  private n: number[] = [];
  private u: number[] = [];
  private w: number[] = [];

  /** 一个三角。out 是朝外的大概方向，绕反了自己翻过来 */
  tri(v: THREE.Vector3[], uv: [number, number][], wear: number, out: THREE.Vector3): void {
    const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).normalize();
    const order = n.dot(out) < 0 ? [0, 2, 1] : [0, 1, 2];
    if (n.dot(out) < 0) n.negate();
    for (const i of order) {
      this.p.push(v[i].x, v[i].y, v[i].z);
      this.n.push(n.x, n.y, n.z);
      this.u.push(uv[i][0], uv[i][1]);
      this.w.push(wear);
    }
  }

  quad(v: THREE.Vector3[], uv: [number, number][], wear: number, out: THREE.Vector3): void {
    this.tri([v[0], v[1], v[2]], [uv[0], uv[1], uv[2]], wear, out);
    this.tri([v[0], v[2], v[3]], [uv[0], uv[2], uv[3]], wear, out);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('aWear', new THREE.Float32BufferAttribute(this.w, 1));
    return g;
  }
}

/** 四十四个三角的方料：六个面、十二道斜棱、八个角。shape 可以把它捏成一头大一头小 */
export function blockGeometry(size: P3, c: number, period: number, shape?: (v: THREE.Vector3) => void): THREE.BufferGeometry {
  const h = size.map((s) => s / 2);
  c = Math.min(c, ...h.map((v) => v * 0.8));
  const long = size.indexOf(Math.max(...size));
  const du = (cut * 0.618) % 1;
  const dv = (cut * 0.381) % 1;
  cut++;
  const f = new Faces();
  const at = (full: number, s: number[]) => new THREE.Vector3(...(h.map((v, i) => s[i] * (i === full ? v : v - c)) as P3));
  const uvOf = (axis: number) => {
    const rest = [0, 1, 2].filter((k) => k !== axis);
    const along = rest.includes(long) ? long : size[rest[0]] >= size[rest[1]] ? rest[0] : rest[1];
    const across = rest[0] === along ? rest[1] : rest[0];
    return (v: THREE.Vector3): [number, number] => [v[AX[along]] / period + du, v[AX[across]] / period + dv + axis * 0.29];
  };
  const put = (v: THREE.Vector3[], axis: number, wear: number) => {
    const uv = v.map(uvOf(axis));
    const out = v.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(v.length);
    if (shape) v.forEach(shape);
    if (v.length === 4) f.quad(v, uv, wear, out);
    else f.tri(v, uv, wear, out);
  };
  for (let k = 0; k < 3; k++) {
    const [i, j] = [0, 1, 2].filter((q) => q !== k);
    for (const s of [-1, 1]) {
      const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const g = [0, 0, 0];
        g[k] = s;
        g[i] = a;
        g[j] = b;
        return at(k, g);
      });
      put(v, k, 0);
      // 沿 k 轴的四道棱
      const e = [0, 0, 0];
      for (const t of [-1, 1]) {
        e[i] = s;
        e[j] = t;
        const lo = [...e];
        const hi = [...e];
        lo[k] = -1;
        hi[k] = 1;
        put([at(i, lo), at(i, hi), at(j, hi), at(j, lo)], i, 1);
      }
    }
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-1, 1]) put([0, 1, 2].map((k) => at(k, [a, b, d])), 0, 1);
  return f.geometry();
}

/** 弧形的料：截面是 (半径, z) 的一圈点，沿圆弧从 a0 走到 a1，绕 z 轴。短边当成斜棱，磨亮 */
export function arcGeometry(profile: [number, number][], a0: number, a1: number, n: number, period: number): THREE.BufferGeometry {
  const f = new Faces();
  const du = (cut * 0.618) % 1;
  const dv = (cut * 0.381) % 1;
  cut++;
  const at = ([r, z]: [number, number], a: number) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
  const mid: [number, number] = [profile.reduce((s, p) => s + p[0], 0) / profile.length, profile.reduce((s, p) => s + p[1], 0) / profile.length];
  let run = 0;
  profile.forEach((p, i) => {
    const q = profile[(i + 1) % profile.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let k = 0; k < n; k++) {
      const b0 = a0 + ((a1 - a0) * k) / n;
      const b1 = a0 + ((a1 - a0) * (k + 1)) / n;
      const v = [at(p, b0), at(p, b1), at(q, b1), at(q, b0)];
      const c = at(mid, (b0 + b1) / 2);
      const out = v.reduce((s, x) => s.add(x), new THREE.Vector3()).divideScalar(4).sub(c);
      const u0 = (b0 * mid[0]) / period + du;
      const u1 = (b1 * mid[0]) / period + du;
      f.quad(v, [[u0, run / period + dv], [u1, run / period + dv], [u1, (run + len) / period + dv], [u0, (run + len) / period + dv]], len < 0.02 ? 1 : 0, out);
    }
    run += len;
  });
  for (const [a, s] of [[a0, -1], [a1, 1]]) {
    const c = at(mid, a);
    const out = new THREE.Vector3(-Math.sin(a) * s, Math.cos(a) * s, 0);
    profile.forEach((p, i) => f.tri([c, at(p, a), at(profile[(i + 1) % profile.length], a)], [[du, dv], [du + 0.02, dv], [du, dv + 0.02]], 0, out));
  }
  return f.geometry();
}

/** 车出来的件：截面 [半径, 高]，外面从下往上写。拐角处把点写两遍，棱就是硬的 */
export function turnedGeometry(pts: [number, number][], seg = 32, from = 0, len = Math.PI * 2, crisp = true): THREE.BufferGeometry {
  const v: THREE.Vector2[] = [];
  pts.forEach((p, i) => {
    v.push(new THREE.Vector2(...p));
    if (!crisp || !i || i === pts.length - 1) return;
    const a = Math.atan2(p[1] - pts[i - 1][1], p[0] - pts[i - 1][0]);
    const b = Math.atan2(pts[i + 1][1] - p[1], pts[i + 1][0] - p[0]);
    if (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > 0.6) v.push(new THREE.Vector2(...p));
  });
  return new THREE.LatheGeometry(v, seg, from, len);
}

/** 一头粗一头细的弯条：角、须、鬃、弯管。r 是沿途（0..1）的半径 */
export function horn(points: P3[] | THREE.Curve<THREE.Vector3>, r: (k: number) => number, seg = 16, rad = 7, flat = 1): THREE.BufferGeometry {
  const curve = Array.isArray(points) ? new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal') : points;
  const fr = curve.computeFrenetFrames(seg, false);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const at = new THREE.Vector3();
  const L = curve.getLength();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, at);
    const R = Math.max(1e-4, r(i / seg));
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * Math.PI * 2;
      const n = fr.normals[i];
      const b = fr.binormals[i];
      const c = Math.cos(a) * R;
      const s = Math.sin(a) * R * flat;
      pos.push(at.x + n.x * c + b.x * s, at.y + n.y * c + b.y * s, at.z + n.z * c + b.z * s);
      uv.push((i / seg) * L, (j / rad) * R * 6.28);
      if (i < seg && j < rad) {
        const q = i * (rad + 1) + j;
        idx.push(q, q + 1, q + rad + 2, q, q + rad + 2, q + rad + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return facing(g, curve);
}

/** 管面朝外：绕反了整个翻过来 */
function facing(g: THREE.BufferGeometry, curve: THREE.Curve<THREE.Vector3>): THREE.BufferGeometry {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const c = curve.getPointAt(0);
  const d = (p.getX(0) - c.x) * n.getX(0) + (p.getY(0) - c.y) * n.getY(0) + (p.getZ(0) - c.z) * n.getZ(0);
  if (d >= 0) return g;
  const i = g.index!.array;
  for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]];
  g.computeVertexNormals();
  return g;
}

/** 蒙皮：沿 XY 面里的一条脊，一节一节的椭圆截面 [x, y, 半高, 半宽]。龙头的颅、吻、下颌 */
export function loft(rings: [number, number, number, number][], seg = 16, fine = 4, square = 1): THREE.BufferGeometry {
  const spline = (k: number) => new THREE.CatmullRomCurve3(rings.map((r) => new THREE.Vector3(r[k], r[k + 1], 0)), false, 'catmullrom', 0.5);
  const spine = spline(0);
  const girth = spline(2);
  const n = (rings.length - 1) * fine;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const c = spine.getPoint(i / n);
    const t = spine.getTangent(i / n);
    const g = girth.getPoint(i / n);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const co = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** square;
      const si = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** square;
      const hh = Math.max(0, g.x) * si;
      pos.push(c.x - t.y * hh, c.y + t.x * hh, Math.max(0, g.y) * co);
      uv.push((i / n) * 0.5, (j / seg) * 0.4);
      if (i < n && j < seg) {
        const q = i * (seg + 1) + j;
        idx.push(q, q + seg + 2, q + 1, q, q + seg + 1, q + seg + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return facing(geo, new THREE.LineCurve3(spine.getPoint(0), spine.getPoint(0.02)));
}

const Q = new THREE.Quaternion();
const E = new THREE.Euler();
export const place = (at: P3 = [0, 0, 0], rot: P3 = [0, 0, 0], s: P3 = [1, 1, 1]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...at), Q.setFromEuler(E.set(...rot)).clone(), new THREE.Vector3(...s));
/** 把沿 y 的件转到沿哪根轴 */
const TURN: Record<Axis, P3> = { x: [0, 0, -Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };

/** 并之前把各种几何收拾成一个样：没有索引，都带磨损那一项 */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g;
  if (!f.attributes.aWear) f.setAttribute('aWear', new THREE.Float32BufferAttribute(new Float32Array(f.attributes.position.count), 1));
  for (const k of Object.keys(f.attributes)) if (!['position', 'normal', 'uv', 'aWear'].includes(k)) f.deleteAttribute(k);
  f.morphAttributes = {};
  return f;
}

export class Pile {
  private heaps = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(mat: THREE.Material, g: THREE.BufferGeometry, m?: THREE.Matrix4): this {
    const f = plain(g);
    if (m) f.applyMatrix4(m);
    if (!this.heaps.has(mat)) this.heaps.set(mat, []);
    this.heaps.get(mat)!.push(f);
    return this;
  }

  /** 方料 */
  block(mat: THREE.Material, size: P3, at: P3, o: { c?: number; rot?: P3; shape?: (v: THREE.Vector3) => void } = {}): this {
    return this.add(mat, blockGeometry(size, o.c ?? 0.006, mat.userData.grain ?? 1.7, o.shape), place(at, o.rot));
  }

  /** 圆棍：销、轴、管套。r1 不写就上下一样粗 */
  rod(mat: THREE.Material, r: number, len: number, at: P3, axis: Axis = 'y', seg = 10, r1 = r): this {
    const c = Math.min(0.004, len * 0.2, r * 0.3);
    return this.turned(mat, [[0, -len / 2], [r - c, -len / 2], [r, -len / 2 + c], [r1, len / 2 - c], [r1 - c, len / 2], [0, len / 2]], at, axis, seg);
  }

  turned(mat: THREE.Material, pts: [number, number][], at: P3, axis: Axis = 'y', seg = 32, from = 0, len = Math.PI * 2): this {
    const g = turnedGeometry(pts, seg, from, len);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const R = Math.max(...pts.map((p) => p[0]));
    const k = mat.userData.grain ?? 1.7;
    const off = (cut++ * 0.618) % 1;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 6.28 * R) / k + off, (uv.getY(i) * R * 2) / k + off);
    return this.add(mat, g, place(at, TURN[axis]));
  }

  /** 箍：环绕 axis */
  hoop(mat: THREE.Material, R: number, r: number, at: P3, axis: Axis = 'y', seg = 48, side = 8): this {
    const g = new THREE.TorusGeometry(R, r, side, seg);
    if (axis === 'y') g.rotateX(Math.PI / 2);
    if (axis === 'x') g.rotateY(Math.PI / 2);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3.7 * R, uv.getY(i) * 3.7 * r);
    return this.add(mat, g, place(at));
  }

  /** 圆头钉：半颗球，朝 axis 的正向（sign -1 朝反向） */
  nail(mat: THREE.Material, r: number, at: P3, axis: Axis = 'z', sign = 1): this {
    const rot: Record<Axis, P3> = { x: [0, 0, (-Math.PI / 2) * sign], y: [sign > 0 ? 0 : Math.PI, 0, 0], z: [(Math.PI / 2) * sign, 0, 0] };
    return this.add(mat, new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), place(at, rot[axis], [1, 0.7, 1]));
  }

  ball(mat: THREE.Material, r: number, at: P3, s: P3 = [1, 1, 1], rot: P3 = [0, 0, 0]): this {
    return this.add(mat, new THREE.SphereGeometry(r, 14, 10), place(at, rot, s));
  }

  /** 一种料一件。都投影、都收影 */
  build(parent: THREE.Object3D): THREE.Mesh[] {
    return [...this.heaps].map(([mat, list]) => {
      const m = new THREE.Mesh(mergeGeometries(list)!, mat);
      m.geometry.userData.sawn = true;
      m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    });
  }
}

/**
 * 把一组里不会各自动的零件按材质并起来。keep 是会动的、别处还要用的，整支跳过；
 * 透明的、只有一件的、成批画的不碰。
 */
export function fuse(root: THREE.Object3D, keep: THREE.Object3D[] = []): void {
  fitGrain(root);
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const heaps = new Map<string, THREE.Mesh[]>();
  const walk = (o: THREE.Object3D) => {
    if (keep.includes(o) || !o.visible) return;
    o.children.forEach(walk);
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || m.children.length) return;
    if (m.material.transparent || m.renderOrder) return;
    const key = `${m.material.uuid}${m.castShadow}${m.receiveShadow}`;
    heaps.set(key, [...(heaps.get(key) ?? []), m]);
  };
  root.children.forEach(walk);
  for (const list of heaps.values()) {
    if (list.length < 2) continue;
    const one = new THREE.Mesh(
      mergeGeometries(list.map((m) => plain(m.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))))!,
      list[0].material,
    );
    one.geometry.userData.sawn = true;
    one.castShadow = list[0].castShadow;
    one.receiveShadow = list[0].receiveShadow;
    for (const m of list) m.removeFromParent();
    root.add(one);
  }
}

/**
 * 泡过水的料。glsl 写 `float wetAt(vec3 p)`：这一堆自己的坐标里，哪儿常年湿着（0..1）。
 * 木头发黑发亮，水痕的边上结一道白碱；铜长一层铜绿，亮光也钝了。
 */
export function soaked<T extends THREE.MeshStandardMaterial>(mat: T, name: string, glsl: string, o: THREE.MeshPhysicalMaterialParameters = {}): T {
  const m = variant(mat, o);
  m.userData.grain = mat.userData.grain;
  const metal = m.metalness > 0.5;
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt;\n${glsl}`).replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
  {
#ifdef USE_ROUGHNESSMAP
    float mottle = texelRoughness.g - 0.62;
#else
    float mottle = dot(diffuseColor.rgb, vec3(0.6)) - 0.12;
#endif
    float wet = smoothstep(0.3, 0.72, wetAt(vAt) + mottle * 0.9);
    float tide = wet * (1.0 - wet) * 4.0;
    ${
      metal
        ? `diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.3, 0.42, 0.4) + vec3(0.004, 0.022, 0.016), 0.72 * wet);
    metalnessFactor *= 1.0 - 0.3 * wet; roughnessFactor = mix(roughnessFactor, 0.66, 0.6 * wet);`
        : `diffuseColor.rgb = diffuseColor.rgb * mix(1.0, 0.42, wet) + vec3(0.02, 0.018, 0.014) * tide * tide * 0.35;
    roughnessFactor = mix(roughnessFactor, 0.36, 0.7 * wet);`
    }
  }`,
    );
  };
  m.customProgramCacheKey = () => `${key}|湿${name}`;
  return m;
}

/** 小样上用的几种料 */
export interface Stock {
  /** 干爽的硬木 */
  timber: THREE.MeshPhysicalMaterial;
  /** 铸铜：壶座、箍、龙头 */
  cast: THREE.MeshStandardMaterial;
  /** 箍、角铁：发乌的铜 */
  hoop: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
}

export function stock(mats: Mats, name: string, glsl: string): Stock {
  const timber = soaked(mats.woodDark, name, glsl, { color: new THREE.Color(0.95, 1.12, 1.02) });
  const cast = soaked(mats.bronze, name, glsl);
  const hoop = soaked(mats.bronzeDark, name, glsl, { color: new THREE.Color(0.66, 0.56, 0.43), roughness: 0.66 });
  return { timber, cast, hoop, gold: mats.gold };
}
