import * as THREE from 'three';
import { paramAlong, type DragCtx } from '../../engine/interact';
import { clamp, ease, tween } from '../../engine/tween';
import { makePickup } from '../box';
import type { Ctx } from '../ctx';
import { hitMat } from '../mats';
import { fixed, GAP_NAME, type Part } from './logic';
import { ghostOf, ITEMS3 } from './parts3';
import type { Xiaoyang } from './xiaoyang';

/** 第三关各机关模块（chou3、men3、pots3、lun3、zha3、muren3、finale3）共用的东西 */
export interface L3Env {
  ctx: Ctx;
  xy: Xiaoyang;
  /** 水钟局部坐标 → 世界坐标 */
  W(v: THREE.Vector3): THREE.Vector3;
  has(flag: string): boolean;
  /** 第三关在玩（开了局、没通关） */
  active(): boolean;
  /** 有机关在演动画：别处先别接手 */
  busy: { on: boolean };
}

export interface Gap {
  part: Part;
  /** 点哪儿 */
  hit: THREE.Object3D;
  views: string[];
  /** 装上去以后的那一件，位置已经摆好、先藏着。举着透光镜时，空位上浮出它的影子 */
  model: THREE.Object3D;
  /** 影子自己做（画片这种，要看得见画的是什么）。不给就照 model 的样子 */
  ghost?: THREE.Mesh;
  /** 影子多亮。小件要亮一些才看得见 */
  glow?: number;
  /** 空位看上去怎样（没带零件时点它） */
  miss: string;
  /** 这一下另有用处：做了就返回 true */
  first?: () => boolean;
  /** 装上去的动静。flag 已经立了，物品已经用掉了 */
  fit: (c: DragCtx) => Promise<void>;
}

/** 登记一处空位。没零件，说一句缺什么；带着没选中，提一句；选中了点它，装上 */
export function addGap(env: L3Env, { part, hit, views, model, ghost: own, glow = 0.42, miss, first, fit }: Gap): void {
  const { ctx, has, active, busy } = env;
  const { state, input, hud, sfx, inv, stage } = ctx;
  const flag = fixed(part);
  const ghost = own ?? ghostOf(model, ctx.lens.glowMat(undefined, 0x58c8f0, glow));
  model.updateMatrix();
  ghost.applyMatrix4(model.matrix);
  const holder = new THREE.Group();
  holder.add(ghost);
  model.parent!.add(holder);
  ctx.lens.add(ghost, 1);
  model.visible = has(flag);
  const want = () => active() && !has(flag);
  stage.onUpdate((_dt, t) => {
    holder.visible = want();
    if (ctx.lensOn && holder.visible) (ghost.material as THREE.Material).opacity = ctx.lens.amount * (0.75 + 0.25 * Math.sin(t * 2.6));
  });
  input.add(hit, {
    name: GAP_NAME[part],
    views,
    enabled: () => want() && !busy.on,
    onClick: (c) => {
      if (first?.()) return;
      if (!inv.has(part)) {
        sfx.deny();
        return hud.say(miss, 4.5);
      }
      if (!inv.held) {
        sfx.tick(0.6);
        return hud.say(`先在右侧选中「${ITEMS3[part].name}」，再点这里。`, 3.5);
      }
      if (!inv.use(part)) return;
      state.set(flag);
      busy.on = true;
      void fit(c).finally(() => (busy.on = false));
    },
  });
}

/** 点区的材质：只给射线用，连一次绘制都不占 */
export const padMat = (): THREE.Material => {
  const m = hitMat();
  m.visible = false;
  return m;
};

/** 一块看不见的点区 */
export function padBox(w: number, h: number, d: number, at: [number, number, number], parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), padMat());
  m.position.set(...at);
  parent.add(m);
  return m;
}

/** 细长、镂空的零件不好点：按它自己的外廓补一块点区 */
export function padOf(obj: THREE.Object3D, grow = 0.05): void {
  const b = new THREE.Box3();
  const inv = new THREE.Matrix4();
  obj.updateWorldMatrix(true, true);
  inv.copy(obj.matrixWorld).invert();
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.computeBoundingBox();
    b.union(m.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)));
  });
  const c = b.getCenter(new THREE.Vector3());
  const s = b.getSize(new THREE.Vector3());
  padBox(s.x + grow * 2, s.y + grow * 2, s.z + grow * 2, [c.x, c.y, c.z], obj);
}

/** 一件零件在哪儿等着被拿走 */
export function addPickup(env: L3Env, obj: THREE.Object3D, part: Part, o: { views: string[]; when: () => boolean; pad?: number; onPick?: () => void }): void {
  if (o.pad) padOf(obj, o.pad);
  makePickup(env.ctx, obj, part, { name: ITEMS3[part].name, views: o.views, enabled: () => env.active() && !env.busy.on && o.when(), onPick: o.onPick });
}

export interface Slide {
  hit: THREE.Object3D;
  name: string;
  views: string[];
  enabled: () => boolean;
  /** 沿哪个方向走（parent 的局部坐标），最多走多远 */
  parent: THREE.Object3D;
  at: THREE.Vector3;
  dir: THREE.Vector3;
  max: number;
  set: (v: number) => void;
  /** 走到头 */
  done: () => void;
  cursor?: string;
  ease?: (t: number) => number;
  dur?: number;
}

/** 拖着滑的东西：拖过三成就自己走到头，不到就滑回去；点一下也走到头 */
export function addSlide(env: L3Env, o: Slide): void {
  const { input, rig } = env.ctx;
  let v = 0;
  let p0 = 0;
  let running = false;
  const org = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const go = async (to: number) => {
    running = true;
    const from = v;
    const full = to > 0;
    await tween((o.dur ?? 0.6) * (full ? 1 : 0.45), (k) => o.set((v = from + (to - from) * k)), full ? (o.ease ?? ease.stiff) : ease.out);
    running = false;
    if (full) o.done();
  };
  input.add(o.hit, {
    name: o.name,
    views: o.views,
    cursor: o.cursor ?? 'grab',
    enabled: () => o.enabled() && !running,
    onDragStart: (c) => {
      o.parent.updateWorldMatrix(true, false);
      o.parent.localToWorld(org.copy(o.at));
      dir.copy(o.dir).transformDirection(o.parent.matrixWorld);
      p0 = paramAlong(c.ray, org, dir) - v;
    },
    onDrag: (c) => {
      if (running || rig.busy) return;
      o.set((v = clamp(paramAlong(c.ray, org, dir) - p0, 0, o.max)));
      if (v >= o.max * 0.96) void go(o.max);
    },
    onDragEnd: (c) => {
      if (running || c.click) return;
      void go(v > o.max * 0.3 ? o.max : 0);
    },
    onClick: () => void go(o.max),
  });
}
