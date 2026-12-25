import * as THREE from 'three';
import { horn, loft, Pile, place, type P3 } from '../level3/craft3';
import type { Mats } from '../mats';
import { envScale, softSpecular } from './tex6';

/**
 * 梁两头的兽：卷唇、暴眼、一对往后挑的角，张着口。铸铜，眼、牙、角根的轴是金的。
 * 自己的坐标：朝 +X，原点在梁头的下沿，梁心在 y = 0.31。左头那只整个铸死；右头那只的角扳得动，下巴落得下来。
 */

/** 右头那只兽：两只角、一张下巴，各自能动 */
export interface Shou {
  root: THREE.Group;
  /** 角：[近处那只、靠墙那只] */
  horns: [THREE.Group, THREE.Group];
  /** k 从 0 到 1 往外扳开 */
  setHorn(i: number, k: number): void;
  jaw: THREE.Group;
  /** 下巴落下来（0 … 1） */
  setJaw(k: number): void;
}

/** 两头的兽都把脸朝前转过来一点 */
export const TURN = 0.62;
export const HEAD_K = 1.16;
/** 角根的铜轴、下巴的轴 */
const HORN_AT: P3 = [0.66, 0.84, 0.21];
const JAW_AT: P3 = [0.4, 0.02, 0];

interface Cast {
  cast: THREE.Material;
  gold: THREE.Material;
}

/** 颅、吻、鬃：不动的那一大块 */
function addSkull(p: Pile, s: Cast, m: THREE.Matrix4): void {
  const put = (mat: THREE.Material, g: THREE.BufferGeometry, at?: THREE.Matrix4) => p.add(mat, g, at ? m.clone().multiply(at) : m);
  // 颈、颅、吻一气蒙出来：眉骨最高，鼻梁塌下去，鼻头又翘起来
  put(s.cast, loft([
    [-0.2, 0.31, 0.37, 0.36],
    [0.1, 0.36, 0.39, 0.36],
    [0.38, 0.45, 0.38, 0.37],
    [0.64, 0.53, 0.35, 0.38],
    [0.88, 0.52, 0.27, 0.33],
    [1.08, 0.47, 0.195, 0.27],
    [1.28, 0.46, 0.17, 0.25],
    [1.46, 0.52, 0.19, 0.265],
    [1.6, 0.56, 0.135, 0.2],
    [1.67, 0.565, 0.01, 0.015],
  ], 24, 5, 0.84));
  // 额上一道脊
  for (let i = 0; i < 6; i++) {
    const x = 0.98 - i * 0.17;
    const y = [0.745, 0.83, 0.86, 0.845, 0.815, 0.78][i];
    put(s.cast, horn([[x + 0.07, y - 0.03, 0], [x - 0.03, y + 0.08, 0], [x - 0.15, y + 0.11, 0]], (k) => 0.045 * (1 - k) + 0.004, 7, 7, 0.65));
  }
  for (const z of [1, -1]) {
    // 眼：金珠，外头一圈眶，上头压着眉
    put(s.gold, new THREE.SphereGeometry(0.085, 18, 12), place([0.9, 0.66, z * 0.27], [0, 0, 0], [1, 1, 0.85]));
    put(s.cast, new THREE.SphereGeometry(0.036, 10, 8), place([0.945, 0.672, z * 0.335]));
    put(s.cast, new THREE.TorusGeometry(0.1, 0.026, 8, 22), place([0.9, 0.66, z * 0.275], [0, z * 0.35, 0]));
    put(s.cast, horn([[1.14, 0.63, z * 0.17], [1.04, 0.76, z * 0.25], [0.86, 0.83, z * 0.31], [0.62, 0.81, z * 0.37], [0.42, 0.88, z * 0.42], [0.3, 0.82, z * 0.44]], (k) => 0.062 * Math.sin(Math.PI * Math.min(1, 0.2 + k * 0.8)) ** 0.7 + 0.004, 24, 9));
    // 鼻头一个卷；上唇翻边，嘴角往上卷
    put(s.cast, new THREE.TorusGeometry(0.066, 0.034, 9, 20), place([1.5, 0.66, z * 0.17], [0.5 * z, 0.5, 0]));
    put(s.cast, horn([[1.62, 0.47, z * 0.09], [1.46, 0.37, z * 0.235], [1.2, 0.3, z * 0.262], [0.94, 0.28, z * 0.31], [0.74, 0.32, z * 0.36], [0.66, 0.42, z * 0.385], [0.74, 0.49, z * 0.385]], (k) => 0.042 * (1 - 0.45 * k), 30, 8));
    // 牙：前头一颗长的，后头两颗短的
    for (const [x, y, len, r] of [[1.42, 0.35, 0.17, 0.036], [1.22, 0.29, 0.1, 0.028], [1.05, 0.27, 0.09, 0.026]] as const)
      put(s.gold, new THREE.ConeGeometry(r, len, 9), place([x, y - len / 2 + 0.02, z * 0.215], [Math.PI, 0, 0]));
    // 耳、腮后三绺卷鬃，压着颈
    put(s.cast, horn([[0.56, 0.68, z * 0.36], [0.36, 0.78, z * 0.5], [0.14, 0.76, z * 0.57]], (k) => 0.085 * Math.sin(Math.PI * (0.25 + 0.75 * k)) + 0.004, 10, 8, 0.5));
    const lock = (x: number, y: number, r: number) => {
      const pts: P3[] = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        const a = -0.5 + t * 6.4;
        const q = r * (1 - 0.72 * t);
        return [x - Math.cos(a) * q, y + Math.sin(a) * q, z * (0.365 + 0.05 * t)];
      });
      put(s.cast, horn(pts, (k) => 0.05 * (1 - 0.55 * k), 34, 8));
    };
    lock(0.3, 0.42, 0.2);
    lock(0.05, 0.2, 0.17);
    lock(-0.02, 0.58, 0.15);
  }
}

function addJaw(p: Pile, s: Cast, m: THREE.Matrix4): void {
  const put = (mat: THREE.Material, g: THREE.BufferGeometry, at?: THREE.Matrix4) => p.add(mat, g, at ? m.clone().multiply(at) : m);
  put(s.cast, loft([
    [0.2, 0.05, 0.14, 0.28],
    [0.44, -0.02, 0.135, 0.29],
    [0.72, -0.035, 0.11, 0.26],
    [1.0, 0.0, 0.09, 0.225],
    [1.24, 0.045, 0.078, 0.185],
    [1.36, 0.075, 0.055, 0.12],
    [1.4, 0.085, 0.006, 0.01],
  ], 20, 4, 0.84));
  // 颔下三绺短髯
  for (const [x, l] of [[0.6, 0.3], [0.84, 0.26], [1.06, 0.19]]) put(s.cast, horn([[x, -0.1, 0], [x - 0.09, -0.24, 0], [x - 0.09 - l * 0.6, -0.26 - l * 0.5, 0]], (k) => 0.052 * (1 - k) + 0.004, 10, 7));
  for (const z of [1, -1]) {
    put(s.cast, horn([[1.36, 0.12, z * 0.07], [1.2, 0.12, z * 0.17], [0.95, 0.09, z * 0.215], [0.7, 0.08, z * 0.25]], (k) => 0.03 * (1 - 0.5 * k), 16, 7));
    for (const [x, len] of [[1.28, 0.13], [1.1, 0.08]]) put(s.gold, new THREE.ConeGeometry(0.028, len, 9), place([x, 0.12 + len / 2 - 0.01, z * 0.14]));
    // 下巴的轴
    put(s.gold, new THREE.CylinderGeometry(0.075, 0.075, 0.06, 18).rotateX(Math.PI / 2), place([JAW_AT[0], JAW_AT[1], z * 0.3]));
  }
}

/** 一只角：根上一只金轴，往后一挑，梢头回卷；身上一道一道的棱 */
function addHorn(p: Pile, s: Cast, m: THREE.Matrix4, z: number): void {
  const put = (mat: THREE.Material, g: THREE.BufferGeometry, at?: THREE.Matrix4) => p.add(mat, g, at ? m.clone().multiply(at) : m);
  const [x, y, w] = HORN_AT;
  const pts: P3[] = [[x, y, z * w], [x - 0.08, y + 0.24, z * (w + 0.02)], [x - 0.3, y + 0.4, z * (w + 0.05)], [x - 0.58, y + 0.44, z * (w + 0.08)], [x - 0.82, y + 0.56, z * (w + 0.1)], [x - 0.86, y + 0.74, z * (w + 0.1)]];
  put(s.cast, horn(pts, (k) => 0.098 * (1 - k) ** 0.72 + 0.008, 30, 12));
  const c = new THREE.CatmullRomCurve3(pts.map((v) => new THREE.Vector3(...v)));
  for (let i = 0; i < 6; i++) {
    const k = 0.13 + i * 0.1;
    const at = c.getPointAt(k);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), c.getTangentAt(k));
    put(s.cast, new THREE.TorusGeometry(0.098 * (1 - k) ** 0.72 + 0.008, 0.016, 7, 20), new THREE.Matrix4().compose(at, q, new THREE.Vector3(1, 1, 1)));
  }
  // 轴：横穿角根，两头圆帽，看得出这儿能转
  put(s.gold, new THREE.CylinderGeometry(0.07, 0.07, 0.32, 18).rotateZ(Math.PI / 2), place([x, y, z * w]));
  for (const d of [-1, 1]) put(s.gold, new THREE.SphereGeometry(0.095, 16, 10), place([x + d * 0.17, y, z * w], [0, 0, 0], [0.45, 1, 1]));
}

/** 两只兽都装到架子上。end 是梁头的 x，y0 是梁的下沿 */
export function buildShou(mats: Mats, root: THREE.Group, end: number, y0: number): Shou {
  const cast = mats.bronze.clone();
  cast.color.setRGB(0.5, 0.375, 0.24);
  cast.roughness = 0.66;
  const gold = mats.gold.clone();
  gold.color.multiplyScalar(0.72);
  gold.roughness = 0.5;
  softSpecular(cast, 1.1);
  softSpecular(gold, 1.1);
  const s: Cast = { cast, gold };
  const world = (sx: number) => new THREE.Matrix4().compose(new THREE.Vector3(sx * end, y0, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sx > 0 ? -TURN : Math.PI + TURN), new THREE.Vector3(HEAD_K, HEAD_K, HEAD_K));
  const fixed = new Pile();
  for (const sx of [-1, 1]) {
    addSkull(fixed, s, world(sx));
    // 接梁的铜项
    fixed.turned(cast, [[0, -0.12], [0.36, -0.12], [0.42, -0.06], [0.42, 0.7], [0.36, 0.76], [0, 0.76]], [sx * end, y0, 0], 'y', 28);
    for (const y of [0, 0.64]) fixed.hoop(gold, 0.425, 0.024, [sx * end, y0 + y, 0], 'y', 36, 7);
  }
  addJaw(fixed, s, world(-1));
  for (const z of [1, -1]) addHorn(fixed, s, world(-1), z);
  const env = (list: THREE.Mesh[]) => list.forEach((o) => o.material === cast && envScale(o, 1.5));
  env(fixed.build(root));

  const head = new THREE.Group();
  world(1).decompose(head.position, head.quaternion, head.scale);
  root.add(head);
  const moving = (at: P3, add: (p: Pile, m: THREE.Matrix4) => void): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(...at);
    const p = new Pile();
    add(p, place([-at[0], -at[1], -at[2]]));
    env(p.build(g));
    head.add(g);
    return g;
  };
  const horns = [1, -1].map((z) => moving([HORN_AT[0], HORN_AT[1], z * HORN_AT[2]], (p, m) => addHorn(p, s, m, z))) as [THREE.Group, THREE.Group];
  const jaw = moving(JAW_AT, (p, m) => addJaw(p, s, m));
  return {
    root: head,
    horns,
    setHorn: (i, k) => void (horns[i].rotation.x = (i ? -1 : 1) * 1.02 * k),
    jaw,
    setJaw: (k) => void (jaw.rotation.z = -0.5 * k),
  };
}
