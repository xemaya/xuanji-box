import * as THREE from 'three';
import { horn, Pile, type P3 } from '../level3/craft3';
import type { Mats } from '../mats';
import { buildPearl } from './parts2';
import { LEVER } from './dragon2';

/**
 * 第四条龙手里那根铜轴：两头都是爪。里头那只扣着外环的座眼，外头那只空着、翘在半空，等一颗火珠把它压下来。
 * 坐标是那条龙自己的（+X 朝外）。
 */
export interface Lever {
  /** 0 攥死外环，1 松开（外头沉下来）。抖的时候给一点点小数 */
  set(k: number): void;
  /** 外头那只爪：0 平伸，1 收到胸前 */
  fold(k: number): void;
  /** 外爪往前递：0 平常，1 递到人跟前（信物） */
  offer(k: number): void;
  /** 外爪里珠子的位置（空物件） */
  palm: THREE.Group;
  pearl: THREE.Group;
  /** 外爪整只，点它 */
  claw: THREE.Group;
  root: THREE.Group;
}

const UP = new THREE.Vector3(0, 1, 0);

/** tip：里爪爪心该扣在哪儿；away：松开时它该往哪个方向走（都是龙的局部坐标） */
export function buildLever(m: Mats, bronze: THREE.MeshStandardMaterial, gold: THREE.MeshStandardMaterial, dragon: THREE.Group, tip: THREE.Vector3, away: THREE.Vector3): Lever {
  // 这条龙是左右翻过来的
  const pivot = new THREE.Vector3(LEVER[0], LEVER[1], -LEVER[2]);
  const root = new THREE.Group();
  root.position.copy(pivot);
  dragon.add(root);
  const inner = tip.clone().sub(pivot);
  const L = inner.length();
  const dir = inner.clone().normalize();
  const axis = new THREE.Vector3().crossVectors(dir, away).normalize();
  const swing = new THREE.Group();
  root.add(swing);

  // 杠身沿 +Y 做：+Y 指向里爪。面朝 away 的一侧是 +Z
  const beam = new THREE.Group();
  const z = away.clone().addScaledVector(dir, -away.dot(dir)).normalize();
  const x = new THREE.Vector3().crossVectors(dir, z);
  beam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, dir, z));
  swing.add(beam);
  const p = new Pile();
  const lead = 0.17; // 爪腕离爪心多远
  p.turned(bronze, [[0, -0.3], [0.034, -0.3], [0.036, -0.12], [0.05, -0.1], [0.05, 0.1], [0.036, 0.12], [0.03, L - lead - 0.05], [0.04, L - lead], [0, L - lead + 0.02]], [0, 0, 0], 'y', 18);
  for (const y of [-0.28, -0.13, -0.105, 0.105, 0.13, L - lead - 0.07]) p.hoop(gold, 0.041 + (Math.abs(y) < 0.12 ? 0.01 : 0), 0.0085, [0, y, 0], 'y', 22, 7);
  // 里爪：三趾从上头往下扣，一趾从对面抵住
  const wrist: P3 = [0, L - lead, 0];
  for (const [a, k] of [[-0.42, 1], [0, 1.12], [0.42, 1]] as const) {
    const s = Math.sin(a);
    p.add(bronze, horn([wrist, [s * 0.09, L - lead + 0.06 * k, 0.055], [s * 0.15, L - lead + 0.135 * k, 0.05], [s * 0.13, L - lead + 0.175 * k, 0.01]], (t) => 0.026 * (1 - 0.35 * t) + 0.005 * Math.sin(t * 9), 20, 9));
    p.add(gold, horn([[s * 0.13, L - lead + 0.17 * k, 0.018], [s * 0.115, L - lead + 0.186 * k, -0.02], [s * 0.08, L - lead + 0.178 * k, -0.055]], (t) => 0.0165 * (1 - t * 0.92), 12, 8));
  }
  p.add(bronze, horn([wrist, [0, L - lead + 0.03, -0.05], [0, L - lead + 0.075, -0.07]], (t) => 0.024 * (1 - 0.4 * t), 14, 8));
  p.add(gold, horn([[0, L - lead + 0.07, -0.069], [0, L - lead + 0.115, -0.062], [0, L - lead + 0.14, -0.04]], (t) => 0.015 * (1 - t * 0.92), 10, 8));
  p.build(beam);

  // 外爪：从杠身外头接出去，腕子能折。掌心一只浅窝，五趾张开朝上
  const claw = new THREE.Group();
  const out = dir.clone().multiplyScalar(-0.29);
  claw.position.copy(out);
  swing.add(claw);
  const q = new Pile();
  // 锁着时外爪朝外上方翘着；掌心朝上（世界的上）
  const reach = new THREE.Vector3(-dir.x, 0, -dir.z).normalize();
  const side = new THREE.Vector3().crossVectors(UP, reach);
  const at = (r: number, y: number, s = 0): P3 => {
    const v = reach.clone().multiplyScalar(r).addScaledVector(UP, y).addScaledVector(side, s);
    return [v.x, v.y, v.z];
  };
  const back = dir.clone().multiplyScalar(0.02);
  q.add(bronze, horn([[back.x, back.y, back.z], at(0.1, 0.03), at(0.2, 0.03), at(0.27, 0.05)], (t) => 0.036 + 0.012 * Math.sin(t * Math.PI), 20, 12));
  const HOLD = 0.33;
  const cy = 0.075;
  q.turned(bronze, [[0, -0.03], [0.05, -0.028], [0.082, -0.006], [0.086, 0.012], [0.078, 0.014], [0.04, -0.004], [0, -0.008]], at(HOLD, cy), 'y', 26);
  for (let i = 0; i < 5; i++) {
    const a = ((i + 0.5) / 5) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const on = (r: number, y: number): P3 => at(HOLD + c * r, cy + y, s * r);
    q.add(bronze, horn([on(0.05, -0.012), on(0.105, 0.012), on(0.132, 0.07), on(0.122, 0.118)], (t) => 0.024 * (1 - 0.35 * t) + 0.004 * Math.sin(t * 9), 18, 9));
    q.add(gold, horn([on(0.124, 0.11), on(0.112, 0.15), on(0.082, 0.176)], (t) => 0.0155 * (1 - t * 0.92), 12, 8));
  }
  q.build(claw);
  const palm = new THREE.Group();
  palm.position.set(...at(HOLD, cy + 0.092));
  claw.add(palm);
  const pearl = buildPearl(m);
  palm.add(pearl);

  // 松开时扳过去多少：里爪抬起四寸多
  const FULL = 0.56;
  const FOLD = new THREE.Quaternion().setFromAxisAngle(side, -2.05).multiply(new THREE.Quaternion().setFromAxisAngle(UP, 0.55));
  let k0 = 0;
  let f0 = 0;
  let o0 = 0;
  const OFFER = new THREE.Quaternion().setFromAxisAngle(UP, -0.5);
  const O = new THREE.Quaternion();
  const pose = () => {
    swing.quaternion.setFromAxisAngle(axis, FULL * k0);
    // 掌心一直朝上：腕子往回找平
    claw.quaternion.setFromAxisAngle(axis, -FULL * k0 * 0.82).slerp(FOLD, f0).premultiply(O.identity().slerp(OFFER, o0));
    claw.position.copy(out).addScaledVector(reach, 0.16 * o0).addScaledVector(UP, 0.05 * o0);
  };
  pose();
  return {
    set(k) {
      k0 = k;
      pose();
    },
    fold(k) {
      f0 = k;
      pose();
    },
    offer(k) {
      o0 = k;
      pose();
    },
    palm,
    pearl,
    claw,
    root,
  };
}
