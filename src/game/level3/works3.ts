import * as THREE from 'three';
import type { Mats } from '../mats';
import { addDragon, DRAGON_NECK } from './dragon3';
import { blockGeometry, horn, Pile, place, type P3, type Stock } from './craft3';
import { POT_BASE, POT_CAP } from './logic';
import { B0, GATE_X, HOUSE, PL, POT_FRONT, POT_R, POT_X, POT_Z, TANK, U, WR, WX, WY, WZ } from './size3';

/** 长窗的半角 */
export const HALF = 0.62;
/** 龙舌尖：偏在金针左边一点，一颗颗水落下来不被针挡着，也还在最顶上那只斗的斗口里 */
const TIP = new THREE.Vector3(WX - 0.045, WY + WR + 0.155, WZ);
const TAU = Math.PI * 2;

/** 一根方柱：铜靴、柱头，腰上几道铁箍，正面钉一颗 */
function post(p: Pile, s: Stock, x: number, z: number, y0: number, y1: number, w: number, bands: number[]): void {
  p.block(s.timber, [w, y1 - y0, w], [x, (y0 + y1) / 2, z], { c: 0.008 });
  p.block(s.cast, [w + 0.05, 0.022, w + 0.05], [x, y0 + 0.012, z], { c: 0.006 });
  p.block(s.cast, [w + 0.022, 0.05, w + 0.022], [x, y0 + 0.045, z], { c: 0.007 });
  for (const y of bands) {
    p.block(s.hoop, [w + 0.014, 0.028, w + 0.014], [x, y, z], { c: 0.004 });
    p.nail(s.cast, 0.0085, [x, y, z + w / 2 + 0.007], 'z');
  }
}

/** 一道穿枋，沿 x。两头的榫穿出柱外 out 那么长，柱面上一颗木销 */
function tie(p: Pile, s: Stock, x0: number, x1: number, y: number, z: number, h: number, d: number, out: number): void {
  p.block(s.timber, [x1 - x0 + out * 2, h, d], [(x0 + x1) / 2, y, z], { c: 0.006 });
  for (const [x, f] of [[x0, -1], [x1, 1]]) p.block(s.timber, [0.014, h + 0.034, d * 0.55], [x + f * (out * 0.55), y, z], { c: 0.003 });
}

/** 三只壶：铜件进 pile；玻璃、刻度另放。y0 是壶底 */
export function buildPots(mats: Mats, root: THREE.Object3D, p: Pile, s: Stock, wall: THREE.Material, tickMat: THREE.Material): void {
  const panes: THREE.BufferGeometry[] = [];
  const ticks = new Pile();
  POT_X.forEach((x, i) => {
    const y0 = B0 + POT_BASE[i] * U;
    const h = POT_CAP[i] * U;
    const at: P3 = [x, y0, POT_Z];
    const round = TAU - HALF * 2;
    const R = POT_R;
    // 壶身：长窗以外的一段，外壁鼓两道弦纹；里壁另一层，看得出铜有多厚
    p.turned(wall, [[R + 0.002, 0], [R + 0.002, 0.045], [R + 0.01, 0.052], [R + 0.01, 0.064], [R + 0.002, 0.071], [R - 0.002, h * 0.5], [R + 0.002, h - 0.085], [R + 0.01, h - 0.078], [R + 0.01, h - 0.066], [R + 0.002, h - 0.059], [R + 0.004, h]], at, 'y', 40, HALF, round);
    p.turned(wall, [[R - 0.016, h], [R - 0.016, 0]], at, 'y', 40, HALF, round);
    // 壶底一圈厚足，壶口一道翻卷的唇
    p.turned(wall, [[0, 0.002], [R - 0.014, 0.002]].reverse() as [number, number][], at, 'y', 40);
    p.turned(wall, [[R + 0.05, -0.03], [R + 0.056, -0.022], [R + 0.056, -0.008], [R + 0.046, 0.002], [R + 0.026, 0.006], [R + 0.014, 0.014], [R - 0.004, 0.016]], at, 'y', 56);
    p.turned(wall, [[R - 0.004, h - 0.012], [R + 0.016, h - 0.006], [R + 0.024, h + 0.008], [R + 0.042, h + 0.018], [R + 0.048, h + 0.03], [R + 0.042, h + 0.042], [R + 0.024, h + 0.046], [R + 0.004, h + 0.038], [R - 0.012, h + 0.024], [R - 0.018, h]], at, 'y', 56, 0, TAU);
    // 玻璃
    panes.push(new THREE.LatheGeometry([new THREE.Vector2(R - 0.004, 0), new THREE.Vector2(R - 0.004, h)], 20, -HALF, HALF * 2).translate(...at));
    for (const f of [-1, 1]) {
      const a = f * HALF;
      const sx = Math.sin(a) * (R + 0.004);
      const sz = Math.cos(a) * (R + 0.004);
      // 窗框：错金的立边，一格当中一颗小钉
      p.block(s.gold, [0.019, h - 0.004, 0.02], [x + sx, y0 + h / 2 + 0.002, POT_Z + sz], { rot: [0, a, 0], c: 0.004 });
      for (let k = 0; k < POT_CAP[i]; k++) p.nail(wall, 0.0048, [x + Math.sin(a) * (R + 0.013), y0 + (k + 0.5) * U, POT_Z + Math.cos(a) * (R + 0.013)], 'z');
      for (let k = 1; k < POT_CAP[i]; k++) {
        const from = f > 0 ? HALF - 0.2 : -HALF;
        ticks.add(tickMat, new THREE.LatheGeometry([new THREE.Vector2(R + 0.003, k * U - 0.0045), new THREE.Vector2(R + 0.003, k * U + 0.0045)], 4, from, 0.2).translate(...at));
      }
    }
    // 两只提环，挂在壶肩的铜鼻上
    for (const f of [-1, 1]) {
      const a = f * 1.72;
      const ex = x + Math.sin(a) * (R + 0.012);
      const ez = POT_Z + Math.cos(a) * (R + 0.012);
      p.block(wall, [0.03, 0.03, 0.026], [ex, y0 + h - 0.05, ez], { rot: [0, a, 0], c: 0.008 });
      p.add(wall, new THREE.TorusGeometry(0.03, 0.0062, 7, 20), place([ex + Math.sin(a) * 0.012, y0 + h - 0.083, ez + Math.cos(a) * 0.012], [0, a, 0.0]));
    }
  });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe4e4, roughness: 0.05, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }); // 分两遍画会让阴影缓存每帧都重画
  const pane = new Pile();
  for (const g of panes) pane.add(glass, g);
  // 玻璃在水前头，高光才压得住水色
  for (const m of pane.build(root)) m.renderOrder = 2;
  ticks.build(root);
}

/** 三级阶台：一只壶一座四腿架，前后左右都有穿枋；架顶一块厚板，板上一圈铜线脚 */
export function buildStands(p: Pile, s: Stock): void {
  POT_X.forEach((x, i) => {
    const top = B0 + POT_BASE[i] * U;
    const low = PL + 0.35;
    const high = top - 0.33;
    for (const sx of [-1, 1])
      for (const f of [-1, 1]) post(p, s, x + sx * 0.2, POT_Z + f * 0.22, PL, top - 0.075, 0.06, [low + 0.05, (low + high) / 2, high - 0.05]);
    for (const f of [-1, 1]) for (const y of [low, high]) tie(p, s, x - 0.2, x + 0.2, y, POT_Z + f * 0.22, 0.052, 0.034, 0.05);
    for (const sx of [-1, 1]) for (const y of [low - 0.07, high - 0.07]) p.block(s.timber, [0.032, 0.046, 0.52], [x + sx * 0.2, y, POT_Z], { c: 0.005 });
    // 板下四只托角
    for (const sx of [-1, 1]) p.block(s.timber, [0.036, 0.15, 0.036], [x + sx * 0.145, top - 0.125, POT_Z + 0.22], { rot: [0, 0, sx * 0.85], c: 0.005 });
    // 台面：厚木板、铜包边
    p.block(s.timber, [0.5, 0.05, 0.56], [x, top - 0.062, POT_Z], { c: 0.008 });
    p.block(s.hoop, [0.54, 0.034, 0.6], [x, top - 0.02, POT_Z], { c: 0.009 });
    for (const sx of [-1, 1]) for (const f of [-1, 1]) p.nail(s.gold, 0.011, [x + sx * 0.235, top - 0.003, POT_Z + f * 0.265], 'y');
  });
}

/** 龙头，和从星壶壶底接过来的铜管 */
export function buildDragon(p: Pile, s: Stock): THREE.Vector3 {
  const K = 0.82;
  const DOWN = -0.18;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, DOWN)), new THREE.Vector3(K, K, K));
  const tip = new THREE.Vector3(0.212, -0.136, 0).applyMatrix4(m);
  m.setPosition(TIP.clone().sub(tip));
  const mouth = addDragon(p, s, m);
  const neck = DRAGON_NECK.clone().applyMatrix4(m);
  const back = DRAGON_NECK.clone().add(new THREE.Vector3(-0.07, -0.05, 0)).applyMatrix4(m);
  const pipe = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(POT_X[2], B0 - 0.03, POT_Z + 0.12),
      new THREE.Vector3(POT_X[2], B0 - 0.12, POT_Z + 0.2),
      new THREE.Vector3(POT_X[2] - 0.05, B0 - 0.14, POT_Z + 0.45),
      new THREE.Vector3(0.6, B0 - 0.12, WZ - 0.3),
      new THREE.Vector3(back.x - 0.02, back.y - 0.06, WZ - 0.12),
      back,
      neck,
    ],
    false,
    'centripetal',
  );
  p.add(s.cast, horn(pipe, () => 0.026, 60, 12));
  // 管上三道接箍
  for (const k of [0.17, 0.5, 0.8]) {
    const c = pipe.getPointAt(k);
    const t = pipe.getTangentAt(k);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), t);
    for (const [r, w, mat] of [[0.034, 0.05, s.hoop], [0.041, 0.016, s.cast]] as const)
      p.add(mat, new THREE.CylinderGeometry(r, r, w, 16).rotateX(Math.PI / 2), new THREE.Matrix4().compose(c, q, new THREE.Vector3(1, 1, 1)));
  }
  return mouth;
}

/** 天池：木槽铁箍，四角包铜；四根高柱，两道穿枋。闸口底下一只小铜斗，接了水再从弯管走 */
export function buildTank(p: Pile, s: Stock, tub: THREE.Material): { mouth: THREE.Vector3; hole: THREE.Vector3; cup: THREE.Vector3 } {
  const { x, z, w, d, y0, y1 } = TANK;
  const h = y1 - y0;
  const front = z + d / 2;
  p.block(s.timber, [w, 0.04, d], [x, y0 + 0.02, z], { c: 0.006 });
  // 四面木板：贴图一面铺满，照原来的样子
  for (const [a, b, px, pz] of [[w, 0.044, x, front], [w, 0.044, x, z - d / 2], [0.044, d, x + w / 2, z], [0.044, d, x - w / 2, z]]) p.add(tub, new THREE.BoxGeometry(a, h, b), place([px, y0 + h / 2, pz]));
  // 沿口一圈压条，四角包铜
  for (const [a, b, px, pz] of [[w + 0.1, 0.07, x, front], [w + 0.1, 0.07, x, z - d / 2], [0.07, d + 0.1, x + w / 2, z], [0.07, d + 0.1, x - w / 2, z]]) p.block(s.cast, [a, 0.036, b], [px, y1, pz], { c: 0.01 });
  for (const sx of [-1, 1])
    for (const f of [-1, 1]) {
      const cx = x + (sx * w) / 2;
      const cz = z + (f * d) / 2;
      p.block(s.cast, [0.062, h - 0.03, 0.062], [cx, y0 + h / 2 - 0.01, cz], { c: 0.008 });
      for (const y of [y0 + 0.06, y0 + 0.24]) p.nail(s.gold, 0.0105, [cx, y, cz + f * 0.031], 'z', f);
      p.nail(s.gold, 0.014, [cx, y1 + 0.018, cz], 'y');
      const lx = x + (sx * (w - 0.1)) / 2;
      const lz = z + (f * (d + 0.1)) / 2;
      post(p, s, lx, lz, PL, y0, 0.07, [PL + 0.8, 2.05, y0 - 0.3]);
      p.block(s.timber, [0.13, 0.04, 0.13], [lx, y0 - 0.02, lz], { c: 0.008 });
    }
  // 前头那一面上半截空着：横枋会挡日壶的壶口
  for (const [f, y] of [[-1, PL + 0.72], [1, PL + 0.72], [-1, y0 - 0.22]]) tie(p, s, x - (w - 0.1) / 2, x + (w - 0.1) / 2, y, z + (f * (d + 0.1)) / 2, 0.058, 0.038, 0.062);
  for (const sx of [-1, 1]) for (const y of [PL + 0.64, y0 - 0.3]) p.block(s.timber, [0.038, 0.052, d + 0.26], [x + (sx * (w - 0.1)) / 2, y, z], { c: 0.006 });

  // 闸板的滑道：两根带槽的立铜
  for (const sx of [-1, 1]) {
    p.block(s.hoop, [0.03, 0.42, 0.05], [GATE_X + sx * 0.13, y0 + 0.2, front + 0.034], { c: 0.006 });
    for (const y of [y0 + 0.03, y0 + 0.37]) p.nail(s.gold, 0.0085, [GATE_X + sx * 0.13, y, front + 0.06], 'z');
  }
  // 接水的小铜斗：前沿低一点，看得见水落进去
  const cup = new THREE.Vector3(GATE_X, y0 - 0.026, front + 0.1);
  const cw = 0.18;
  const cd = 0.11;
  p.block(s.cast, [cw, 0.016, cd], [cup.x, cup.y - 0.03, cup.z], { c: 0.004 });
  p.block(s.cast, [cw, 0.062, 0.012], [cup.x, cup.y - 0.006, cup.z + cd / 2], { c: 0.004 });
  for (const sx of [-1, 1]) p.block(s.cast, [0.012, 0.085, cd + 0.012], [cup.x + (sx * cw) / 2, cup.y + 0.006, cup.z], { c: 0.004 });
  p.block(s.hoop, [cw - 0.02, 0.012, cd - 0.012], [cup.x, cup.y - 0.016, cup.z], { c: 0 });
  // 弯铜管：斗底 → 月壶口上，口上一圈金
  const mouth = new THREE.Vector3(POT_X[1] + 0.05, B0 + (POT_BASE[1] + POT_CAP[1]) * U + 0.13, POT_Z + 0.02);
  const pipe = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cup.x, cup.y - 0.03, cup.z),
    new THREE.Vector3(cup.x - 0.02, cup.y - 0.11, cup.z - 0.02),
    new THREE.Vector3((cup.x + mouth.x) / 2 - 0.02, (cup.y + mouth.y) / 2 - 0.05, (cup.z + mouth.z) / 2 + 0.02),
    new THREE.Vector3(mouth.x + 0.02, mouth.y + 0.08, mouth.z + 0.01),
    mouth,
  ]);
  p.add(s.cast, horn(pipe, (k) => 0.034 + 0.008 * Math.max(0, k * 12 - 11), 48, 14));
  p.hoop(s.gold, 0.041, 0.0085, [mouth.x, mouth.y, mouth.z], 'y', 28);
  for (const k of [0.16, 0.62]) {
    const c = pipe.getPointAt(k);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), pipe.getTangentAt(k));
    p.add(s.hoop, new THREE.CylinderGeometry(0.043, 0.043, 0.03, 18).rotateX(Math.PI / 2), new THREE.Matrix4().compose(c, q, new THREE.Vector3(1, 1, 1)));
  }
  return { mouth, hole: new THREE.Vector3(GATE_X, y0 + 0.125, front + 0.02), cup: new THREE.Vector3(cup.x, cup.y - 0.008, cup.z + 0.01) };
}

/** 雷纹的方料：料有多宽，就正好铺一行回纹（贴图上第二行） */
function fretBar(size: P3, along: 0 | 1): THREE.BufferGeometry {
  const g = blockGeometry(size, 0.01, 1);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const at = (i: number, k: number) => (k === 0 ? p.getX(i) : k === 1 ? p.getY(i) : p.getZ(i));
  for (let i = 0; i < uv.count; i++) {
    const across = Math.abs(n.getZ(i)) > 0.5 ? 1 - along : 2;
    uv.setXY(i, at(i, along) * 0.95, 0.8317 + (at(i, across) / size[across] + 0.5) * 0.0817);
  }
  return g;
}

/** 闸架：雷纹框四角包铜叶，框下两根撑脚 */
export function buildHouse(p: Pile, s: Stock, face: THREE.Material): void {
  const { x, y, w, z } = HOUSE;
  const D = 0.12;
  const backing = new THREE.MeshStandardMaterial({ color: 0x16110d, roughness: 0.9 });
  p.block(backing, [w - 0.06, w - 0.06, 0.03], [x, y, z - 0.075], { c: 0 });
  p.block(s.timber, [w, w, 0.03], [x, y, z - 0.105], { c: 0.008 });
  for (const f of [-1, 1]) {
    p.add(face, fretBar([0.08, w, D], 1), place([x + f * (w / 2 - 0.04), y, z - 0.01]));
    p.add(face, fretBar([w + 0.06, 0.08, D + 0.02], 0), place([x, y + f * (w / 2 - 0.04), z - 0.01]));
    // 内沿一圈金线
    p.block(s.gold, [0.008, w - 0.16, 0.008], [x + f * (w / 2 - 0.082), y, z + 0.05], { c: 0.002 });
    p.block(s.gold, [w - 0.16, 0.008, 0.008], [x, y + f * (w / 2 - 0.082), z + 0.05], { c: 0.002 });
    for (const g of [-1, 1]) {
      // 角上一片曲尺铜叶，三颗钉
      const cx = x + f * (w / 2 - 0.04);
      const cy = y + g * (w / 2 - 0.04);
      p.block(s.cast, [0.088, 0.09, 0.012], [cx, cy, z + 0.056], { c: 0.004 });
      p.block(s.cast, [0.11, 0.05, 0.01], [cx - f * 0.09, cy, z + 0.055], { c: 0.004, shape: (v) => (v.y *= 1 - 0.55 * Math.max(0, -f * v.x) / 0.055) });
      p.block(s.cast, [0.05, 0.11, 0.01], [cx, cy - g * 0.095, z + 0.052], { c: 0.004, shape: (v) => (v.x *= 1 - 0.55 * Math.max(0, -g * v.y) / 0.055) });
      p.nail(s.gold, 0.02, [cx, cy, z + 0.06], 'z');
      p.nail(s.gold, 0.008, [cx - f * 0.098, cy, z + 0.059], 'z');
      p.nail(s.gold, 0.008, [cx, cy - g * 0.1, z + 0.056], 'z');
    }
    const y0 = y - w / 2;
    p.block(s.hoop, [0.05, 0.05, 0.6], [x + f * 0.36, y0 + 0.06, z - 0.42], { c: 0.008 });
    p.block(s.timber, [0.055, y0 - B0 + 0.1, 0.055], [x + f * 0.36, B0 + (y0 - B0 + 0.1) / 2, z - 0.7], { c: 0.007 });
  }
}

/** 三壶后头的背板：两道穿带、四边压条，压条上钉一溜铜钉 */
export function buildBoard(p: Pile, s: Stock, x: number, w: number, h: number): void {
  const y = B0 - 0.04 + h / 2;
  const z = POT_Z - 0.32;
  // 五块板拼的，缝看得见
  const n = 5;
  for (let i = 0; i < n; i++) p.block(s.timber, [w - 0.04, h / n - 0.004, 0.03], [x, B0 - 0.04 + (h * (i + 0.5)) / n, z], { c: 0.005 });
  for (const f of [-1, 1]) {
    p.block(s.timber, [0.055, h + 0.05, 0.05], [x + (f * w) / 2, y, z + 0.006], { c: 0.007 });
    p.block(s.timber, [w + 0.12, 0.05, 0.05], [x, y + (f * h) / 2, z + 0.008], { c: 0.007 });
    for (const g of [-1, 1]) p.nail(s.cast, 0.012, [x + (f * w) / 2, y + (g * h) / 2, z + 0.033], 'z');
  }
}

export { POT_FRONT };
