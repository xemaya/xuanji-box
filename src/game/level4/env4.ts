import * as THREE from 'three';
import type { DragCtx, Interactable } from '../../engine/interact';
import { ease, tween } from '../../engine/tween';
import { padBox, type RepairEnv } from '../repair';
import type { CarParts } from './car4';
import type { DrumCart } from './drum4';
import type { L4Now, Placed } from './logic';
import type { Yard } from './yard4';

export { addGap, addPickup, addRemark, padBox, padMat, padOf } from '../repair';

/** 总览，和几处近处机位（都从总览凑近，彼此也能直接走） */
export type View4 = 'yard4' | 'men4' | 'lun4' | 'ren4' | 'gu4' | 'jing4' | 'wei4' | 'gou4' | 'zhu4';
export const ALL4: View4[] = ['yard4'];

/** 第四关各机关模块（cab4、wheel4、wedge4、roll4、crank4、turn4、go4）共用的东西 */
export interface L4Env extends RepairEnv {
  car: CarParts;
  drum: DrumCart;
  yard: Yard;
  /** 眼下的样子：齿轮、木楔、锤、车转了多少。改了以后调 save */
  now: L4Now;
  save(): void;
  /** 能动手：在玩、没有机关在演、镜头停着 */
  idle(): boolean;
  /** 演一段：别处先别接手；演完看看牵杆该不该落 */
  act(f: () => Promise<void>): Promise<void>;
  /** 指南车放在 p；从开局起一共转了 turned（右为正），两轮各滚了 roll */
  setCar(p: Placed, turned: number, roll: number): void;
  /** 在石盘上转到 t */
  setTurn(t: number): void;
  readonly turn: number;
  /** 木人从眼下的朝向慢慢转到这套齿轮该他指的方向 */
  easeMan(k: number): void;
  /** 鼓车放在 p，轮子一共滚了 roll */
  setDrum(p: Placed, roll: number): void;
  /** 两辆车连着，一起往前走了 d 格（摇锤溜车、松楔时窜一下） */
  tow(d: number): void;
  /** 挂上了，也样样都好了：门和箱子合着，只差抽木楔 */
  sealed(): boolean;
  /** 镜头自己走着、或者刚停稳：这时候点在零件上，多半是点岔了，不当真 */
  fresh(): boolean;
  /** 人正推着鼓车（松手以后还在滚的那一点也算） */
  rolling(): boolean;
  /** 这一推里车尾的小门也弹开了：顺路去看一眼（没弹开就什么也不做） */
  tail(): Promise<void>;
  /** 车撞上了东西：身子一顿、轮边腾起一点土、木头一响。dir 是它正往哪边走 */
  bump(dir: 1 | -1, k?: number): void;
  /** 走到近处机位（车能转、能推，机位跟着车算）。已经在那儿了，就跟着车挪正 */
  go(id: View4, dur?: number): Promise<void>;
  /** 事情发生的那一刻带一眼：走到 id，演完 f，再回到原来那儿（总览回到原来的角度） */
  peek(id: View4, f: () => Promise<void>, dur?: number): Promise<void>;
  /** 眼下在哪个机位 */
  at(): string;
  /** 鼓响了一声：手拍的、槌敲的。跟着动的都动完了才算完 */
  boom(from: 'hand' | 'stick'): Promise<void>;
  /** 都修好了、车尾也差不多对着鼓车了：吸正，等人放下牵杆 */
  check(): boolean;
  /** 吸正了，还没挂 */
  readonly docked: boolean;
  /** 按住车上任何一处往旁边拖，该怎么动：转指南车、推鼓车。各由 turn4、roll4 填上 */
  haul: { car: Drag; cart: Drag };
  /** 露在外头、离得远也拿得到的零件（fromAfar 登记）：门口、车尾的大点区挡在前头时先让给它们 */
  afar: { pad: THREE.Object3D; ia: Interactable; loose: boolean }[];
}

const _reach = new THREE.Raycaster();
/** 点的是一大片点区，可那底下正露着一样拿得到的零件：点中的就是它。周围没有别的东西好点的（loose），点在旁边一点也算，px 是可以差多少像素 */
export function reach(env: L4Env, d: DragCtx, px = 56): Interactable | null {
  if (!d.ray) return null;
  const open = env.afar.filter(({ ia }) => ia.enabled!() && ia.visibleAt!(d.ray, 0));
  if (!open.length) return null;
  for (const { pad } of open) pad.updateWorldMatrix(true, false);
  const { camera, canvas } = env.ctx.stage;
  // 隔着一个单位远的地方，一个像素有多宽
  const one = (2 * Math.tan((camera.fov * Math.PI) / 360)) / canvas.clientHeight;
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  for (let r = 0; r <= px; r += 14)
    for (let i = 0; i < (r ? 12 : 1); i++) {
      const a = (i / 12) * Math.PI * 2;
      _reach.ray.copy(d.ray);
      _reach.ray.direction.addScaledVector(right, Math.cos(a) * r * one).addScaledVector(up, Math.sin(a) * r * one).normalize();
      let best: Interactable | null = null, near = Infinity;
      for (const { pad, ia, loose } of open) {
        if (r && !loose) continue;
        const h = _reach.intersectObject(pad, false)[0];
        if (h && h.distance < near) [near, best] = [h.distance, ia];
      }
      if (best) return best;
    }
  return null;
}
/** 这一点上眼睛看见的是哪样东西（点区不算） */
export function sees(d: DragCtx, root: THREE.Object3D): THREE.Object3D | null {
  if (!d.ray) return null;
  _reach.ray.copy(d.ray);
  for (const h of _reach.intersectObject(root, true)) {
    const m = (h.object as THREE.Mesh).material as THREE.Material | undefined;
    if (!(h.object as THREE.Mesh).isMesh || !m || m.visible === false || m.opacity < 0.05) continue;
    let on = true;
    for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (!o.visible) on = false;
    if (on) return h.object;
  }
  return null;
}
export const within = (o: THREE.Object3D | null, root: THREE.Object3D): boolean => {
  for (; o; o = o.parent) if (o === root) return true;
  return false;
};

/** 点区只在看得见它正面的时候才算数：normal 是它在 frame 里朝外的方向 */
export function facing(env: L4Env, frame: THREE.Object3D, at: THREE.Vector3, normal: THREE.Vector3, least = 0.12): () => boolean {
  const p = new THREE.Vector3(), q = new THREE.Vector3(), c = new THREE.Vector3();
  return () => {
    frame.updateWorldMatrix(true, false);
    frame.localToWorld(p.copy(at));
    frame.localToWorld(q.copy(at).add(normal)).sub(p).normalize();
    return q.dot(c.copy(env.ctx.stage.camera.position).sub(p).normalize()) > least;
  };
}

/** 总览里点了一处缺口：先凑近；手里正拿着合用的那件，凑近了就直接装上 */
export const nearFirst = (env: L4Env, view: View4, part: string, hit: THREE.Object3D) => (): boolean => {
  if (env.at() !== 'yard4') return false;
  const { inv, input } = env.ctx;
  const ready = inv.held === part;
  void env.go(view).then(() => {
    if (ready && inv.held === part && !input.locked) (hit.userData.ia as Interactable).onClick?.({} as DragCtx);
  });
  return true;
};

/** 一处可操作物上再包一层「正面朝着人才算」 */
export const seen = (ia: Interactable, ok: () => boolean): Interactable => ({ ...ia, visibleAt: ok });

/** 指针在 body 的本地坐标里、x = X 那个平面上的哪里（摇柄用） */
export function onSide(d: DragCtx, body: THREE.Object3D, x: number): THREE.Vector3 | null {
  body.updateWorldMatrix(true, false);
  const o = body.localToWorld(new THREE.Vector3(x, 0, 0));
  const n = body.localToWorld(new THREE.Vector3(x + 1, 0, 0)).sub(o).normalize();
  const p = d.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), new THREE.Vector3());
  return p && body.worldToLocal(p);
}

// =====================================================================
//  按住拖：能动的跟着手走；眼下动不了的让一点点，松手弹回去，说一句为什么。按住能动的东西绝不转视角
// =====================================================================

export type Drag = Pick<Interactable, 'onDragStart' | 'onDrag' | 'onDragEnd'>;

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** 世界里一点落在屏幕哪儿（像素） */
export function toScreen(env: L4Env, p: THREE.Vector3): THREE.Vector2 {
  const { canvas, camera } = env.ctx.stage;
  const r = canvas.getBoundingClientRect();
  _a.copy(p).project(camera);
  return new THREE.Vector2(((_a.x + 1) / 2) * r.width, ((1 - _a.y) / 2) * r.height);
}
/** 世界里 at 这一点往 dir 走，屏幕上往哪边走、每一个世界单位走多少像素 */
export function onScreen(env: L4Env, at: THREE.Vector3, dir: THREE.Vector3): THREE.Vector2 {
  const h = 0.02 / Math.max(1e-6, dir.length());
  const p = toScreen(env, _b.copy(at).addScaledVector(dir, h));
  return p.sub(toScreen(env, _b.copy(at).addScaledVector(dir, -h))).multiplyScalar(1 / (2 * h));
}
/** 拖了多少，折到「往正的那边走了多少像素」。几乎正冲着镜头的，就按左右算 */
export function pulled(d: DragCtx, g: THREE.Vector2): number {
  const l = g.length();
  if (l < 24) return d.totalDx * (g.x < 0 ? -1 : 1);
  return (d.totalDx * g.x + d.totalDy * g.y) / l;
}

/** 拖的时候才定归谁管 */
export function drags(choose: (d: DragCtx) => Drag | null): Drag {
  let cur: Drag | null = null;
  return {
    onDragStart: (d) => {
      cur = choose(d);
      cur?.onDragStart?.(d);
    },
    onDrag: (d) => cur?.onDrag?.(d),
    onDragEnd: (d) => {
      cur?.onDragEnd?.(d);
      cur = null;
    },
  };
}

/** 一直摸得着；正有机关在演的时候按住也不转视角，只是不动。别处的 idle 不用再写 */
export function firm(env: L4Env, ia: Interactable): Interactable {
  let on = false;
  return {
    ...ia,
    enabled: () => env.active() && (ia.enabled?.() ?? true),
    onDragStart: (d) => {
      on = !env.busy.on;
      if (on) ia.onDragStart?.(d);
    },
    onDrag: (d) => on && ia.onDrag?.(d),
    onDragEnd: (d) => {
      if (on) ia.onDragEnd?.(d);
      on = false;
    },
    onClick: (d) => {
      if (!env.busy.on) ia.onClick?.(d);
    },
  };
}

export interface Tug {
  /** 往哪边算正：世界里的一点、一个方向 */
  line: () => [THREE.Vector3, THREE.Vector3];
  /** 让到几成，-1 到 1；0 = 原来的样子 */
  set: (k: number) => void;
  /** 为什么动不了。空串就不说 */
  why: () => string;
  sound?: () => void;
}
/** 卡着、锁着 */
export function tug(env: L4Env, o: Tug): Drag {
  let g = new THREE.Vector2(), k = 0, said = false, run = 0;
  return {
    onDragStart: (d) => {
      run++;
      k = 0;
      said = false;
      if (!d.click) g = onScreen(env, ...o.line());
    },
    onDrag: (d) => {
      const px = pulled(d, g) || 0;
      k = Math.tanh(px / 90);
      o.set(k);
      if (!said && Math.hypot(d.totalDx, d.totalDy) > 10) {
        said = true;
        (o.sound ?? (() => env.ctx.sfx.deny()))();
        const w = o.why();
        if (w) env.ctx.hud.say(w, 4);
      }
    },
    onDragEnd: () => {
      const k0 = k, me = ++run;
      if (!k0) return;
      void tween(0.42, (t) => {
        if (me === run) o.set(k0 * Math.cos(t * Math.PI * 2.5) * (1 - t) * (1 - t));
      }, ease.linear).then(() => me === run && o.set(0));
    },
  };
}

export interface Yank {
  /** 拉过这么多像素就自己做完 */
  px?: number;
  line?: () => [THREE.Vector3, THREE.Vector3];
  /** 没拉够以前跟着手走到几成 */
  set?: (k: number) => void;
  go: (d: DragCtx) => void;
}
/** 拉得动的：拉过一小段就自己走到头；没拉够，松手回去 */
export function yank(o: Yank, env?: L4Env): Drag {
  let g: THREE.Vector2 | null = null, k = 0, done = false;
  const px = o.px ?? 26;
  return {
    onDragStart: (d) => {
      done = false;
      k = 0;
      g = o.line && env && !d.click ? onScreen(env, ...o.line()) : null;
    },
    onDrag: (d) => {
      if (done) return;
      k = Math.min(1, Math.max(0, (g ? pulled(d, g) : Math.hypot(d.totalDx, d.totalDy)) / px));
      o.set?.(k);
      if (k >= 1) {
        done = true;
        o.go(d);
      }
    },
    onDragEnd: () => {
      const k0 = k;
      if (done || !k0 || !o.set) return;
      void tween(0.25, (t) => o.set!(k0 * (1 - t)), ease.out);
    },
  };
}

/** 给登记过的东西补上拖 */
export function alsoDrag(o: THREE.Object3D, drag: Drag, cursor = 'grab'): void {
  Object.assign(o.userData.ia as Interactable, drag, { cursor });
}
/** 露在外头的零件，离得远也点得着、拖得着（先于车身）：走近了再拿起来 */
export function fromAfar(env: L4Env, o: THREE.Object3D, name: string, view: View4, when: () => boolean, ok: () => boolean, loose = false, grow = 0.05): void {
  const b = new THREE.Box3(), inv = new THREE.Matrix4(), had = new Set(o.children);
  o.updateWorldMatrix(true, true);
  inv.copy(o.matrixWorld).invert();
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh || !had.size) return;
    m.geometry.computeBoundingBox();
    b.union(m.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)));
  });
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  const pad = padBox(s.x + grow * 2, s.y + grow * 2, s.z + grow * 2, [c.x, c.y, c.z], o);
  (pad.material as THREE.Material).side = THREE.DoubleSide;
  const come = () =>
    void env.go(view).then(() => {
      if (when() && env.idle()) (o.userData.ia as Interactable).onClick?.({} as DragCtx);
    });
  const ia = firm(env, seen({
    name,
    views: ['yard4'],
    cursor: 'pointer',
    enabled: () => when() && !(o.userData.ia as Interactable).views!.includes(env.at()),
    ...yank({ px: 12, go: come }),
    onClick: come,
  }, ok));
  env.afar.push({ pad, ia, loose });
  env.ctx.input.add(pad, ia);
}

/** 躺着等人拿的零件：拖它也拿得起来 */
export const alsoTake = (o: THREE.Object3D): void => {
  const ia = o.userData.ia as Interactable | undefined;
  if (ia?.onClick) alsoDrag(o, yank({ px: 14, go: (d) => ia.onClick!(d) }), 'pointer');
};
