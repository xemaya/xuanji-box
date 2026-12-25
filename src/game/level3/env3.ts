import type * as THREE from 'three';
import type { RepairEnv } from '../repair';
import type { Xiaoyang } from './xiaoyang';

export { addGap, addPickup, addSlide, padBox, padMat, padOf } from '../repair';

/** 第三关各机关模块（chou3、men3、pots3、lun3、zha3、muren3、finale3）共用的东西 */
export interface L3Env extends RepairEnv {
  xy: Xiaoyang;
  /** 水钟局部坐标 → 世界坐标 */
  W(v: THREE.Vector3): THREE.Vector3;
}
