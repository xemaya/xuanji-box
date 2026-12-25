import type * as THREE from 'three';
import type { Rig } from '../../engine/rig';

/** 一组挡在镜头前面的东西：到了哪几个机位就整件收起来 */
export interface Veil {
  parts: () => THREE.Object3D[];
  views: string[];
  /** 机位对了，还得这个也成立 */
  when?: () => boolean;
}

/**
 * 近景里挡着路的外架、龙身：整件收起来，身上带的零件、投下的影子一起没有，不留淡影。
 * 收的是最上层的组：点区也跟着休眠，看不见的东西点不着。离开那几个机位就复原。
 */
export function setupVeils(rig: Rig, veils: Veil[]): { refresh(): void } {
  const gone = new Set<THREE.Object3D>();
  const refresh = () => {
    const want = new Set<THREE.Object3D>();
    for (const v of veils) if (v.views.includes(rig.current?.id) && (!v.when || v.when())) for (const p of v.parts()) want.add(p);
    // 本来就藏着的（还没装上的零件）不归这里管
    for (const p of gone)
      if (!want.has(p)) {
        p.visible = true;
        gone.delete(p);
      }
    for (const p of want)
      if (p.visible && !gone.has(p)) {
        p.visible = false;
        gone.add(p);
      }
  };
  rig.onChange.push(refresh);
  return { refresh };
}
