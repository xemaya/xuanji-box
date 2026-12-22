import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { blotch, clamp01, tone } from './clay';

/**
 * 浑仪的铜环，照铸件的样子做厚薄：两沿起线，外壁和内壁各走一道凹槽，云纹与素地之间压一道细棱；
 * 接头处套一只卡箍、铆四枚钉；刻度是嵌进槽里的金条。大面仍然用 l2_band 贴图。
 *
 * 环躺在 XY 平面、法线朝 Z，尺寸口径和 armillary.ts 的 band() 一样：外形不超出原来那只扁环的倒角。
 */

const PERIOD = 1.7;
/** 云纹带占环宽的多少（和 l2_band 那张图上的压线对齐） */
const SCROLL = 0.37;

type Pt = readonly [r: number, z: number, open: number];

class Lathe {
  p: number[] = [];
  n: number[] = [];
  t: number[] = [];
  c: number[] = [];
  idx: number[] = [];

  /** 一段折线绕 Z 轴转一圈（或 a0..a1 一段弧）；每一小段各用各的法线，棱才是利的 */
  turn(line: Pt[], seg: number, a0 = 0, a1 = Math.PI * 2, lead = 0): void {
    for (let k = 1; k < line.length; k++) {
      const [r0, z0, o0] = line[k - 1];
      const [r1, z1, o1] = line[k];
      const l = Math.hypot(r1 - r0, z1 - z0) || 1;
      const nr = (z0 - z1) / l;
      const nz = (r1 - r0) / l;
      const first = this.p.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg;
        const cs = Math.cos(a);
        const sn = Math.sin(a);
        for (const [r, z, o] of [[r0, z0, o0], [r1, z1, o1]] as const) {
          this.p.push(cs * r, sn * r, z);
          this.n.push(cs * nr, sn * nr, nz);
          this.t.push((a * r0) / PERIOD, (lead + z + r * Math.abs(nz)) / PERIOD);
          this.c.push(...tone(clamp01(o + 0.13 * blotch(cs * r * 1.6, sn * r * 1.6, z * 3 + k))));
        }
        if (i < seg) {
          const b = first + i * 2;
          this.idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
    }
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/** 顺时针走一圈的截面：从外壁上沿起，绕过底面、内壁，回到上面。line 的左手边是实心 */
function hoopWall(rIn: number, rOut: number, thick: number, seg: number): THREE.BufferGeometry {
  const t = thick / 2 + 0.012;
  const R = rOut + 0.012;
  const q = rIn - 0.012;
  const w = rOut - rIn;
  const lip = Math.min(0.03, w * 0.1);
  const bead = Math.min(0.011, w * 0.05 + 0.003);
  const cut = Math.min(0.02, w * 0.09);
  const L = new Lathe();
  // 外壁：上下两道线，中间一道凹槽；够厚的环槽底再起一条脊
  const rib: Pt[] = thick > 0.08 ? [[R - cut, -t * 0.24, 0.08], [R - cut * 0.3, -t * 0.12, 0.98], [R - cut * 0.3, t * 0.12, 0.98], [R - cut, t * 0.24, 0.08]] : [];
  const outer: Pt[] = [[R - 0.006, -t - bead, 1], [R, -t + 0.004, 1], [R, -t * 0.62, 0.95], [R - cut, -t * 0.5, 0.06], ...rib, [R - cut, t * 0.5, 0.06], [R, t * 0.62, 0.95], [R, t - 0.004, 1], [R - 0.006, t + bead, 1]];
  L.turn(outer.map(([r, z, o]) => [r, z, o] as Pt).reverse().map(([r, z, o]) => [r, z, o] as Pt), seg);
  // 内壁：一道更深的槽
  const dip = cut * 1.2;
  L.turn([[q + 0.005, -t - bead * 0.7, 1], [q, -t + 0.004, 0.95], [q, -t * 0.5, 0.8], [q + dip, -t * 0.34, 0.04], [q + dip, t * 0.34, 0.04], [q, t * 0.5, 0.8], [q, t - 0.004, 0.95], [q + 0.005, t + bead * 0.7, 1]], seg);
  // 两个大面上的起线：外沿、内沿、云纹和素地之间
  for (const s of [1, -1]) {
    const face = (line: Pt[]) => L.turn((s > 0 ? line : [...line].reverse()).map(([r, z, o]) => [r, z * s, o] as Pt), seg);
    face([[rOut - lip - 0.006, t, 0.05], [rOut - lip, t + bead, 1], [R - 0.006, t + bead, 1]]);
    face([[q + 0.005, t + bead * 0.7, 1], [rIn + lip * 0.55, t + bead * 0.7, 1], [rIn + lip * 0.55 + 0.005, t, 0.05]]);
    if (w > 0.12) {
      const m = rOut - w * SCROLL;
      face([[m - 0.007, t, 0.05], [m - 0.003, t + bead * 0.6, 0.95], [m + 0.003, t + bead * 0.6, 0.95], [m + 0.007, t, 0.05]]);
    }
  }
  return L.done();
}

/** 贴图的大面：规整的环形网格，u 绕一圈若干段，v 从内沿到外沿 */
function hoopFaces(rIn: number, rOut: number, thick: number, seg: number): THREE.BufferGeometry[] {
  const n = Math.max(3, Math.round((Math.PI * (rIn + rOut)) / (4 * (rOut - rIn))));
  return [1, -1].map((s) => {
    const g = new THREE.RingGeometry(rIn, rOut, seg, 1);
    const uv = g.attributes.uv;
    for (let i = 0; i <= 1; i++) for (let j = 0; j <= seg; j++) uv.setXY(i * (seg + 1) + j, (j / seg) * n, i);
    if (s < 0) g.rotateY(Math.PI);
    g.translate(0, 0, s * (thick / 2 + 0.012));
    return g;
  });
}

/** 给现成的几何体染上一档旧铜 */
function tint(g: THREE.BufferGeometry, open: number, gild = 0): THREE.BufferGeometry {
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.set(tone(clamp01(open + 0.1 * blotch(p.getX(i) * 3, p.getY(i) * 3, p.getZ(i) * 3)), gild), i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!g.index) g.setIndex([...Array(p.count).keys()]);
  return g;
}
const slab = (w: number, h: number, d: number, r: number, open: number, gild = 0) => tint(new RoundedBoxGeometry(w, h, d, 2, r), open, gild);
/** 一枚铆钉：黑的一圈缝、磨亮的半圆头。头朝 +Z */
function rivet(x: number, y: number, z: number, r: number): THREE.BufferGeometry[] {
  const pit = tint(new THREE.CylinderGeometry(r * 1.45, r * 1.45, 0.003, 14).rotateX(Math.PI / 2), 0);
  const cap = tint(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.75), 1);
  return [pit, cap].map((g) => g.translate(x, y, z));
}

/** 卡箍：套在环上的一截套筒，两端起箍、面上四枚铆钉。局部 +X 是环的外面，+Y 顺着环走 */
function sleeve(rIn: number, rOut: number, thick: number): THREE.BufferGeometry[] {
  const mid = (rIn + rOut) / 2;
  const w = rOut - rIn + 0.05;
  const h = thick + 0.062;
  const out: THREE.BufferGeometry[] = [slab(w, 0.19, h, 0.008, 0.62).translate(mid, 0, 0)];
  for (const s of [-1, 1]) {
    out.push(slab(w + 0.018, 0.03, h + 0.018, 0.007, 0.98).translate(mid, s * 0.088, 0));
    out.push(slab(w + 0.006, 0.008, h + 0.006, 0.002, 0).translate(mid, s * 0.068, 0));
    for (const k of [-1, 1]) {
      out.push(...rivet(mid + k * (rOut - rIn) * 0.3, s * 0.034, h / 2, 0.016));
      out.push(...rivet(mid + k * (rOut - rIn) * 0.3, s * 0.034, h / 2, 0.016).map((g) => g.rotateY(Math.PI).translate(mid * 2, 0, 0)));
    }
    out.push(...rivet(0, s * 0.034, 0, 0.014).map((g) => g.rotateY(Math.PI / 2).translate(mid + w / 2, 0, 0)));
  }
  return out;
}

/** 子午双环之间的连板：骑在两道环的外沿上，两头各两枚铆钉 */
function bridge(r: number, half: number): THREE.BufferGeometry[] {
  const out = [slab(0.034, 0.17, half * 2 + 0.03, 0.008, 0.66).translate(r + 0.012, 0, 0), slab(0.05, 0.036, half * 2 + 0.044, 0.008, 1).translate(r + 0.012, 0, 0)];
  for (const s of [-1, 1]) for (const k of [-1, 1]) out.push(...rivet(0, 0, 0, 0.015).map((g) => g.rotateY(Math.PI / 2).translate(r + 0.029, s * 0.053, k * (half - 0.028))));
  return out;
}

export interface Hoop {
  rIn: number;
  rOut: number;
  thick: number;
  /** 从「躺在 XY」摆到它的位置 */
  at: THREE.Matrix4;
  /** 有没有贴图大面；没有就用素铜盖上 */
  face: boolean;
  seg?: number;
}

/**
 * 把一组固定在一起的环并成两张网：素铜的（环身、卡箍、铆钉）和带云纹的大面。
 * extra：另外要并进素铜那张网的零件。
 */
export function castHoops(hoops: Hoop[], cast: THREE.Material, face: THREE.Material, extra: THREE.BufferGeometry[] = []): THREE.Mesh[] {
  const walls: THREE.BufferGeometry[] = [];
  const faces: THREE.BufferGeometry[] = [];
  for (const h of hoops) {
    const seg = h.seg ?? 96;
    walls.push(hoopWall(h.rIn, h.rOut, h.thick, seg).applyMatrix4(h.at));
    for (const f of hoopFaces(h.rIn, h.rOut, h.thick, seg)) (h.face ? faces : walls).push((h.face ? f : tint(f, 0.5)).applyMatrix4(h.at));
  }
  const mk = (list: THREE.BufferGeometry[], m: THREE.Material) => {
    const mesh = new THREE.Mesh(mergeGeometries(list), m);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  return [mk([...walls, ...extra], cast), ...(faces.length ? [mk(faces, face)] : [])];
}

/** 地平环上的卡箍，angles 是绕环的角度 */
export const sleeves = (h: Hoop, angles: number[]) => angles.flatMap((a) => sleeve(h.rIn, h.rOut, h.thick).map((g) => g.rotateZ(a).applyMatrix4(h.at)));
/** 双环的连板：at 是两环正中那道环的位置，half 是正中到外侧面的距离 */
export const bridges = (r: number, half: number, at: THREE.Matrix4, angles: number[]) => angles.flatMap((a) => bridge(r, half).map((g) => g.rotateZ(a).applyMatrix4(at)));
/** 嵌进环面的刻度：一道黑的窄槽里卧一根金条，上下两面都有 */
export function inlaidTicks(h: Hoop, count: number, r0: number, r1: number, at0: number, wide: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const z = h.thick / 2 + 0.012;
  for (let i = 0; i < count; i++) {
    const a = at0 + (i / count) * Math.PI * 2;
    for (const s of [1, -1])
      for (const [w, l, y, open, gild] of [[wide * 2, r1 - r0 + wide, 0.0012, 0, 0], [wide, r1 - r0, 0.0026, 1, 1]] as const) {
        const g = new THREE.PlaneGeometry(l, w);
        if (s < 0) g.rotateY(Math.PI);
        out.push(tint(g.translate((r0 + r1) / 2, 0, s * (z + y)), open, gild).rotateZ(a).applyMatrix4(h.at));
      }
  }
  return out;
}

/** 缺口环顶面的两道起线：矮于拨齿的底，从缺口一侧走到另一侧。躺在 XY，法线 +Z */
export function gapLines(r0: number, r1: number, top: number, a0: number, a1: number): THREE.BufferGeometry {
  const L = new Lathe();
  for (const r of [r0 + 0.008, r1 - 0.008])
    L.turn([[r - 0.008, top, 0.4], [r - 0.006, top + 0.0085, 0.8], [r + 0.006, top + 0.0085, 0.8], [r + 0.008, top, 0.4]], 160, a0, a1);
  return L.done();
}
