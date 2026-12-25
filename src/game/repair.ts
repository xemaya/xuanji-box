import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { paramAlong, type DragCtx } from '../engine/interact';
import { clamp, ease, tween } from '../engine/tween';
import { makePickup } from './box';
import type { Ctx } from './ctx';
import { hitMat } from './mats';

/**
 * 「修好它」的公用件（docs/REVIEW-2026-12-22.md 第二、七节）：空位、等着拿的零件、拖着滑的东西。
 * 第三关先做出来，第二、四到八关照用。规矩都在这里：空位先看得见，没零件时说缺什么，举镜看得见影子，装上当场有动静。
 */

/** 一样零件在字面上的三件事 */
export interface PartInfo {
  /** 物品栏里的名字 */
  name: string;
  /** 空位的说法（「水轮少一只斗」）。悬停时显示，也给提示用 */
  gap: string;
  /** 装上以后立的 flag */
  fixed: string;
}

export interface RepairEnv {
  ctx: Ctx;
  has(flag: string): boolean;
  /** 这一关在玩（开了局、没通关） */
  active(): boolean;
  /** 有机关在演动画：别处先别接手 */
  busy: { on: boolean };
  part(id: string): PartInfo;
}

export interface Gap {
  part: string;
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

/** 一件零件的影子：举着透光镜，空位上浮出它的样子 */
export function ghostOf(o: THREE.Object3D, mat: THREE.Material): THREE.Mesh {
  const list: THREE.BufferGeometry[] = [];
  o.updateWorldMatrix(true, true);
  const inv = o.matrixWorld.clone().invert();
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    list.push(g);
  });
  return new THREE.Mesh(mergeGeometries(list)!, mat);
}

/** 登记一处空位。没零件，说一句缺什么；带着没选中，提一句；选中了点它，装上 */
export function addGap(env: RepairEnv, { part, hit, views, model, ghost: own, glow = 0.42, miss, first, fit }: Gap): void {
  const { ctx, has, active, busy } = env;
  const { state, input, hud, sfx, inv, stage } = ctx;
  const info = env.part(part);
  const ghost = own ?? ghostOf(model, ctx.lens.glowMat(undefined, 0x58c8f0, glow));
  model.updateMatrix();
  ghost.applyMatrix4(model.matrix);
  const holder = new THREE.Group();
  holder.add(ghost);
  model.parent!.add(holder);
  ctx.lens.add(ghost, 1);
  model.visible = has(info.fixed);
  const want = () => active() && !has(info.fixed);
  let asked = false;
  stage.onUpdate((_dt, t) => {
    holder.visible = want();
    if (ctx.lensOn && holder.visible) (ghost.material as THREE.Material).opacity = ctx.lens.amount * (0.75 + 0.25 * Math.sin(t * 2.6));
  });
  input.add(hit, {
    name: info.gap,
    views,
    enabled: () => want() && !busy.on,
    onClick: (c) => {
      if (first?.()) return;
      if (!inv.has(part)) {
        asked = true;
        sfx.deny();
        return hud.say(miss, 4.5);
      }
      if (!inv.held) {
        sfx.tick(0.6);
        // 不报零件的名字：手里有合用的，是人自己比出来的。头一回只说缺口的样子，再点才教怎么拿
        if (!asked) {
          asked = true;
          return hud.say(miss, 4.5);
        }
        return hud.say('要拿东西试，先在右侧点它，再点这里。', 3.5);
      }
      if (!inv.use(part)) return;
      state.set(info.fixed);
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
export function addPickup(env: RepairEnv, obj: THREE.Object3D, part: string, o: { views: string[]; when: () => boolean; pad?: number; onPick?: () => void }): void {
  if (o.pad) padOf(obj, o.pad);
  makePickup(env.ctx, obj, part, { name: env.part(part).name, views: o.views, enabled: () => env.active() && !env.busy.on && o.when(), onPick: o.onPick });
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
export function addSlide(env: RepairEnv, o: Slide): void {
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

/** 看着能动、其实不归这一关修的几处：点了说一句，不叫人白点 */
export function addRemark(env: RepairEnv, name: string, views: string[], hit: THREE.Object3D, say: string | (() => string), when: () => boolean = () => true): void {
  env.ctx.input.add(hit, {
    name,
    views,
    fallback: true,
    enabled: () => env.active() && !env.busy.on && when(),
    onClick: () => {
      env.ctx.sfx.tick(0.5);
      env.ctx.hud.say(typeof say === 'string' ? say : say(), 4);
    },
  });
}
