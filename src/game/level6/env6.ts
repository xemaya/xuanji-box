import type { RepairEnv } from '../repair';
import type { Hooks } from './logic';

export { addGap, addPickup, addRemark, addSlide, padBox, padMat, padOf } from '../repair';

/** 第六关各机关模块共用的东西 */
export interface L6Env extends RepairEnv {
  /** 绳这会儿怎么挂着 */
  hooks: () => Hooks;
  /** 镜头推到近处（正在走就不管） */
  go: (view: string) => void;
}
