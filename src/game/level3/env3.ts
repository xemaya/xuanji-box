import type * as THREE from 'three';
import type { Ctx } from '../ctx';
import type { Xiaoyang } from './xiaoyang';

/** 第三关各机关模块（pots3、sync3、xiaoxi3、date3、book3、finale3）共用的东西 */
export interface L3Env {
  ctx: Ctx;
  xy: Xiaoyang;
  /** 小样局部坐标 → 世界坐标 */
  W(v: THREE.Vector3): THREE.Vector3;
  has(flag: string): boolean;
  /** 第三关在玩（开了局、没通关） */
  active(): boolean;
  /** 有机关在演动画：别处先别接手 */
  busy: { on: boolean };
}
