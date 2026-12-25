import * as THREE from 'three';
import type { DragCtx, Interactable } from '../../engine/interact';
import { clamp, ease, tween } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { padMat, type L6Env } from './env6';

/**
 * 这一关的手感规矩（2026-12-24 二轮）：凡是能动的，点和拖都管用；按住能动的东西，镜头绝不跟着转；
 * 眼下动不了的，拖它让一步、松手弹回来，说一句为什么。每件东西的点、拖列在 docs/levels/L6/LOG.md「第二轮」。
 */

export const iaOf = (o: THREE.Object3D): Interactable => o.userData.ia as Interactable;

/** 拖了多远（0 … 1，越拖越沉，到不了 1） */
export const reachOf = (c: DragCtx, px = 90): number => 1 - Math.exp(-Math.hypot(c.totalDx, c.totalDy) / px);

/** 在远处点它，先走到跟前；站在 at 里的哪一处都算到了跟前。拖不受影响，远处一样拖得动 */
export function nearFirst(env: L6Env, o: THREE.Object3D, view: string, at: string[] = [view]): void {
  const ia = iaOf(o);
  const click = ia.onClick;
  ia.views = ['hall6'];
  ia.onClick = (c) => (at.includes(env.ctx.rig.current.id) ? click?.(c) : env.go(view));
}

/** 拖一下和点一下一样（拿零件、拨一下就走到头的东西） */
export function dragIsClick(o: THREE.Object3D): void {
  const ia = iaOf(o);
  ia.onDragEnd = (c) => void (!c.click && !c.cancelled && ia.onClick?.(c));
}

/** 和另一块点区一样大、摆在一处的一块 */
export function twin(hit: THREE.Object3D, grow = 1): THREE.Mesh {
  const src = hit as THREE.Mesh;
  const m = new THREE.Mesh(src.geometry, padMat());
  m.position.copy(src.position);
  m.quaternion.copy(src.quaternion);
  m.scale.copy(src.scale).multiplyScalar(grow);
  src.parent!.add(m);
  return m;
}

export interface Give {
  name: string;
  enabled: () => boolean;
  /** 让多少（0 … 1）；带着往哪边拖的 */
  set: (v: number, c?: DragCtx) => void;
  /** 为什么动不了 */
  why: () => void;
  /** 按住的时候响一下 */
  sound?: () => void;
  cursor?: string;
}

/** 眼下动不了的东西：拖它让一步，松手弹回来，说一句为什么；点它，自己晃一下，也说 */
export function giveOf(o: Give): Interactable {
  let v = 0;
  const back = (from: number) => void tween(0.34, (k) => o.set((v = from * (1 - k))), ease.settle);
  return {
    name: o.name,
    views: ['hall6'],
    cursor: o.cursor ?? 'grab',
    enabled: o.enabled,
    onDragStart: () => o.sound?.(),
    onDrag: (c) => o.set((v = reachOf(c)), c),
    onDragEnd: (c) => {
      if (v) back(v);
      if (!c.click && !c.cancelled) o.why();
    },
    onClick: () => {
      void tween(0.12, (k) => o.set((v = 0.6 * k)), ease.out).then(() => back(0.6));
      o.why();
    },
  };
}

/** 一处慢慢往目标靠的数 */
export const toward = (at: number, to: number, dt: number, rate: number): number => (Math.abs(to - at) < 1e-3 ? to : at + (to - at) * clamp(1 - Math.exp(-dt * rate), 0, 1));
