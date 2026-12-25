import type * as THREE from 'three';
import type { RepairEnv } from '../repair';
import type { Lac } from './lac5';
import type { Station5 } from './station5';

export { addGap, addPickup, addRemark, addSlide, padBox, padMat, padOf } from '../repair';

/** 第五关各机关模块（ding5、ce5、ti5、men5、jia5、zuo5、finale5）共用的东西 */
export interface L5Env extends RepairEnv {
  /** 奁身（局部坐标原点在矮圆座顶面当中）。它挂在 spin 下头 */
  root: THREE.Group;
  /** 矮圆座上转的那一层 */
  spin: THREE.Group;
  lac: Lac;
  st: Station5;
  /** 奁的局部坐标 → 世界坐标 */
  W(v: THREE.Vector3): THREE.Vector3;
}
