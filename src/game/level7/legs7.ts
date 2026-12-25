import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { FigMats } from './figure7';
import { weld } from './limbs7';
import { clamp01, joined, lerp, loft, pad, PI, type Rib, shadowed, Shell, ss, V } from './shell7';

/**
 * 铜人的腿脚、骨架、座面（2026-12-24 新做；原来下身是一口空的铜袍）。
 * 裙门开了看得见里头：一根脊柱、一道胯梁、两条腿，肾挂在胯梁上。
 * 肾装上，右脚从裙门里抬起来：膝先顶出去，脚跟着离地，脚尖翘着；底下的浅槽里躺着扇。
 */

/** 座面铜盘的面 */
export const DISC_Y = 0.645;
const HIP = V(0.15, 2.72, 0.02);
// 两节加起来只比站着时的胯踝长一点点：膝几乎打直，裙甲关着才不顶出来
const L1 = 0.98;
const L2 = 0.95;
const ANKLE = V(0.24, DISC_Y + 0.215, 0.46);
/** 抬起来的脚踝（右脚，x 往里收一点，好从裙门里出来） */
const LIFTED = V(0.185, 1.36, 0.8);

/** 扇躺的浅槽：从右后往左前斜着穿过右脚底下，两头露在脚外 */
export const BED = { a: V(-0.93, DISC_Y, 0.36), b: V(0.12, DISC_Y, 0.86), w: 0.17, deep: 0.085 };

export interface Legs {
  root: THREE.Group;
  /** 右脚抬几成；rock 是停在半空时轻轻晃的那一点 */
  set(k: number, rock?: number): void;
  /** 右脚的点区 */
  foot: THREE.Mesh;
  /** 胯梁上挂肾的钩子 */
  hook: THREE.Group;
}

const turned = (pts: [number, number, number?][], mat: THREE.Material, seg = 36) => {
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const col: number[] = [];
  for (let j = 0; j <= seg; j++) for (const [, , k] of pts) col.push(k ?? 1, k ?? 1, k ?? 1);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(g, mat);
};
const ring = (M: FigMats, r: number, t: number, y: number, z = 0) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 7, 32).rotateX(PI / 2), M.gold);
  m.position.set(0, y, z);
  return m;
};

/** 云头履：鞋身、黑漆厚底、翘起来的云头 */
function shoe(M: FigMats): THREE.Group {
  const g = new THREE.Group();
  const y = -0.215;
  const up: Rib[] = [
    { z: -0.185, w: 0.045, y0: y + 0.06, y1: -0.07 },
    { z: -0.165, w: 0.082, y0: y + 0.03, y1: -0.01 },
    { z: -0.09, w: 0.104, y0: y + 0.03, y1: 0.05 },
    { z: 0.02, w: 0.108, y0: y + 0.03, y1: 0.035 },
    { z: 0.12, w: 0.118, y0: y + 0.03, y1: -0.035 },
    { z: 0.22, w: 0.127, y0: y + 0.03, y1: -0.082 },
    { z: 0.31, w: 0.122, y0: y + 0.035, y1: -0.1 },
    { z: 0.375, w: 0.104, y0: y + 0.05, y1: -0.092 },
    { z: 0.42, w: 0.08, y0: y + 0.075, y1: -0.068 },
    { z: 0.45, w: 0.055, y0: y + 0.11, y1: -0.05 },
  ];
  g.add(new THREE.Mesh(loft(up), M.boneChased));
  const sole: Rib[] = up.map((r) => ({ z: r.z * 1.02, w: r.w + 0.009, y0: Math.max(y, r.y0 - 0.032), y1: r.y0 + 0.014 }));
  g.add(new THREE.Mesh(loft(sole, 28, 5), M.lacquer));
  // 底上一道金线、鞋口一圈金、鞋面两道金线拢到云头
  const edge = (s: number) => new THREE.CatmullRomCurve3(sole.map((r) => V(s * (r.w + 0.001), r.y1 - 0.004, r.z)));
  const tubes: THREE.BufferGeometry[] = [1, -1].map((s) => new THREE.TubeGeometry(edge(s), 40, 0.0055, 5));
  for (const s of [1, -1]) tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.094, -0.02, 0.05), V(s * 0.09, -0.055, 0.16), V(s * 0.05, -0.083, 0.27), V(s * 0.022, -0.086, 0.36), V(s * 0.016, -0.058, 0.43)]), 24, 0.0065, 6));
  g.add(new THREE.Mesh(joined(tubes), M.gold));
  // 云头：正中一枚往回卷的如意，两边各一个小卷
  const curl = (s: number, r: number, x: number, h: number, z: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 26; i++) {
      const a = -PI / 2 + (i / 26) * PI * 2.6;
      const q = r * (1 - 0.7 * (i / 26));
      pts.push(V(x + s * q * Math.cos(a), h + q * Math.sin(a), z));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, r * 0.26, 7);
  };
  const head = new THREE.Mesh(joined([curl(1, 0.05, 0.03, -0.055, 0.448), curl(-1, 0.05, -0.03, -0.055, 0.448), new THREE.SphereGeometry(0.026, 14, 10).translate(0, 0.006, 0.44)]), M.gold);
  head.rotation.x = 0;
  g.add(head);
  return g;
}

export function buildLegs(M: FigMats): Legs {
  const root = new THREE.Group();
  // ---- 骨架：脊柱、胯梁、肋一样的几道圈，不动 ----
  {
    const s = new THREE.Group();
    s.add(turned([[0.0, DISC_Y], [0.17, DISC_Y], [0.17, DISC_Y + 0.03], [0.1, DISC_Y + 0.09], [0.055, DISC_Y + 0.16], [0.05, 1.5], [0.066, 1.54], [0.066, 1.6], [0.05, 1.64], [0.05, 2.5], [0.09, 2.6], [0.09, 2.84], [0.05, 2.92], [0.05, 3.55]], M.limb).translateZ(-0.16));
    for (const y of [0.74, 1.57, 2.62, 2.82]) s.add(ring(M, y > 2 ? 0.092 : y > 1 ? 0.069 : 0.115, 0.009, y, -0.16));
    // 胯梁：两头两只球座
    const bar = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.11, 0.12, 3, 0.03), M.boneChased);
    bar.position.set(0, 2.72, -0.1);
    s.add(bar);
    for (const x of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.014, 8, 32).rotateY(PI / 2), M.gold);
      cup.position.set(x * 0.225, 2.72, 0.0);
      s.add(cup);
    }
    // 里头的两道撑圈：袍片靠它撑着，朝前的那一段空着
    for (const [y, r] of [[1.62, 0.6], [2.42, 0.47]] as const) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 8, 56, PI * 1.55).rotateX(PI / 2).rotateY(PI * 1.275), M.goldDim);
      hoop.scale.z = 0.84;
      hoop.position.y = y;
      s.add(hoop);
      const spoke = new THREE.Mesh(new RoundedBoxGeometry(r * 2 - 0.04, 0.035, 0.03, 1, 0.008), M.goldDim);
      spoke.position.set(0, y, -0.16);
      s.add(spoke);
    }
    weld(s, root, M);
  }

  // ---- 两条腿 ----
  const mk = (side: 1 | -1) => {
    const thigh = new THREE.Group();
    const shin = new THREE.Group();
    const foot = new THREE.Group();
    {
      const s = new THREE.Group();
      s.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 16), M.limbChased));
      s.add(turned([[0.045, -0.06], [0.066, -0.1], [0.092, -0.2], [0.094, -0.34], [0.08, -0.52], [0.066, -0.7], [0.062, -0.82], [0.05, -0.9]], M.limbChased));
      for (const y of [-0.12, -0.5, -0.79]) s.add(ring(M, y === -0.12 ? 0.075 : y === -0.5 ? 0.083 : 0.065, 0.0085, y));
      weld(s, thigh, M);
    }
    {
      const s = new THREE.Group();
      // 膝：一根销轴、一只兽面样的膝盖
      const ax = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.15, 24).rotateZ(PI / 2), M.limbChased);
      s.add(ax);
      for (const x of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.SphereGeometry(0.042, 18, 8, 0, PI * 2, 0, PI / 2).scale(1, 0.6, 1).rotateZ((-x * PI) / 2), M.gold);
        c.position.x = x * 0.075;
        s.add(c);
      }
      const cap = new Shell({ prof: [[0.05, -0.12], [0.092, -0.07], [0.106, 0.0], [0.092, 0.07], [0.05, 0.115]], phi0: -1.15, phi1: 1.15, t: 0.016, rows: 16, seg: 20, wear: 0.7, uvP: 0.8 });
      s.add(new THREE.Mesh(cap.geo(), [M.limbChased, M.bzIn]));
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.02, 14, 8), M.gold);
      knob.position.set(0, 0, 0.104);
      s.add(knob);
      // 胫甲
      s.add(turned([[0.05, -0.08], [0.074, -0.13], [0.092, -0.24], [0.086, -0.4], [0.066, -0.62], [0.06, -0.8], [0.07, -0.88]], M.limbChased));
      for (const y of [-0.14, -0.6, -0.86]) s.add(ring(M, y === -0.14 ? 0.08 : y === -0.6 ? 0.07 : 0.071, 0.008, y));
      weld(s, shin, M);
    }
    {
      const s = new THREE.Group();
      s.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), M.boneChased));
      s.add(shoe(M));
      weld(s, foot, M);
    }
    root.add(thigh, shin, foot);
    thigh.position.copy(HIP).setX(side * HIP.x);
    const dn = V(0, -1, 0);
    const u = V();
    const d = V();
    const place = (ankle: THREE.Vector3, pitch: number) => {
      d.copy(ankle).sub(thigh.position);
      const r = Math.min(L1 + L2 - 1e-3, d.length());
      d.normalize();
      // 膝往前
      const p = V(0, 0, 1);
      p.addScaledVector(d, -p.dot(d)).normalize();
      const c = (L1 * L1 + r * r - L2 * L2) / (2 * L1 * r);
      u.copy(d).multiplyScalar(c).addScaledVector(p, Math.sqrt(Math.max(0, 1 - c * c)));
      thigh.quaternion.setFromUnitVectors(dn, u);
      shin.position.copy(thigh.position).addScaledVector(u, L1);
      shin.quaternion.setFromUnitVectors(dn, u.copy(ankle).sub(shin.position).normalize());
      foot.position.copy(ankle);
      foot.rotation.x = pitch;
    };
    const rest = ANKLE.clone().setX(side * ANKLE.x);
    place(rest, 0);
    return { foot, place, rest };
  };
  mk(1);
  const R = mk(-1);
  const up = LIFTED.clone().setX(-LIFTED.x);
  const at = V();
  const set = (k: number, rock = 0) => {
    // 先往上拔，再往前送：不是一条直线平移过去
    const y = lerp(R.rest.y, up.y, k);
    const z = lerp(R.rest.z, up.z, ss(0.15, 1, clamp01(k)));
    at.set(lerp(R.rest.x, up.x, clamp01(k * 1.6)), y + rock * 0.02, z);
    R.place(at, -0.34 * k + 0.16 * Math.sin(PI * clamp01(k)) + rock * 0.05);
  };
  const foot = pad(new THREE.BoxGeometry(0.42, 0.42, 0.86), R.foot, V(0, -0.05, 0.12));

  const hook = new THREE.Group();
  hook.position.set(0, 2.3, 0.24);
  hook.scale.setScalar(1.25);
  root.add(hook);
  {
    // 从胯梁垂下来的两根细链，肾就吊在上面
    const links: THREE.BufferGeometry[] = [];
    for (const x of [-0.1, 0.1])
      for (let i = 0; i < 7; i++) links.push(new THREE.TorusGeometry(0.019, 0.0055, 6, 14).scale(0.75, 1.15, 1).rotateY(i % 2 ? PI / 2 : 0).translate(x, 0.3 - i * 0.034, -0.05 + i * 0.006));
    hook.add(new THREE.Mesh(joined(links), M.gold));
  }
  return { root: shadowed(root), set, foot, hook };
}

/** 座面的铜盘：挖了一道躺扇的浅槽，盘面两圈金线、一圈回纹 */
export function buildDisc(M: FigMats): THREE.Group {
  const g = new THREE.Group();
  const dir = BED.b.clone().sub(BED.a);
  const len = dir.length();
  const yaw = Math.atan2(-dir.z, dir.x);
  const mid = BED.a.clone().add(BED.b).multiplyScalar(0.5);
  const slot = (w: number, l: number) => {
    // 盘面形状画在 XY 里，y = -z
    const p = new THREE.Path();
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const n = 10;
    const out: THREE.Vector2[] = [];
    const add = (x: number, y: number) => out.push(new THREE.Vector2(mid.x + x * c - y * s, -mid.z + x * s + y * c));
    for (let i = 0; i <= n; i++) {
      const a = -PI / 2 + (i / n) * PI;
      add(l / 2 - w / 2 + (Math.cos(a) * w) / 2, (Math.sin(a) * w) / 2);
    }
    for (let i = 0; i <= n; i++) {
      const a = PI / 2 + (i / n) * PI;
      add(-l / 2 + w / 2 + (Math.cos(a) * w) / 2, (Math.sin(a) * w) / 2);
    }
    p.setFromPoints(out);
    return p;
  };
  const sh = new THREE.Shape().absarc(0, 0, 1.135, 0, PI * 2, false);
  sh.holes.push(slot(BED.w, len));
  const top = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 72 });
  top.rotateX(-PI / 2).translate(0, DISC_Y - 0.082, 0);
  const plate = new THREE.Mesh(top, M.boneDark);
  g.add(plate);
  // 槽底：暗红的绒垫，槽口一圈金
  const bed = new THREE.Shape(slot(BED.w + 0.03, len + 0.03).getPoints());
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(bed).rotateX(-PI / 2).translate(0, DISC_Y - BED.deep + 0.008, 0), M.velvet);
  g.add(floor);
  const lip = slot(BED.w + 0.012, len + 0.012).getPoints().map((p) => V(p.x, DISC_Y + 0.001, -p.y));
  const golds: THREE.BufferGeometry[] = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip, true, 'centripetal'), 120, 0.0065, 6, true)];
  for (const r of [1.112, 1.046]) golds.push(new THREE.TorusGeometry(r, 0.0055, 6, 110).rotateX(PI / 2).translate(0, DISC_Y, 0));
  // 两圈金线中间的一圈小钉
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * PI * 2;
    golds.push(new THREE.SphereGeometry(0.0105, 8, 5, 0, PI * 2, 0, PI / 2).translate(Math.sin(a) * 1.079, DISC_Y, Math.cos(a) * 1.079));
  }
  g.add(new THREE.Mesh(joined(golds), M.gold));
  return shadowed(g);
}
