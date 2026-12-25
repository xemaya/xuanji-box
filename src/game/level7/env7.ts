import type * as THREE from 'three';
import type { Interactable } from '../../engine/interact';
import { ease, tween } from '../../engine/tween';
import type { RepairEnv } from '../repair';
import type { Figure } from './figure7';
import type { Part } from './logic';
import type { Moves } from './moves7';

export { addGap, addPickup, addSlide } from '../repair';

/** 第七关各处机关（skirt7、jia7、back7、cap7、mirror7、chest7、arm7、finale7）共用的东西 */
export interface L7Env extends RepairEnv {
  fig: Figure;
  /** 它的动作 */
  moves: Moves;
  /** 零件装在身上了没有 */
  on(p: Part): boolean;
  /** 眼下七样零件都装齐了就起舞；没齐就什么也不做。每装完一件调一次 */
  after(): Promise<void>;
  /** 镜头过去看它动，动完了镜头停在 view；动的时候别处都不接手 */
  watch(view: string, act: () => Promise<void>, dur?: number): Promise<void>;
  /**
   * 一件东西在屏上从 a 挪到 b 是哪个方向、几个像素（世界坐标）：把手指的位移折成走了几成。
   * 头一个数顺着那个方向（往回是负的），第二个是横着偏出去多少
   */
  along(a: THREE.Vector3, b: THREE.Vector3): (dx: number, dy: number) => [number, number];
  /** 它身上哪儿一震，后腰那根铜条跟着磕一下（back7 接上） */
  stir(): void;
  /** 人站在它背后（或者正侧面往后一点） */
  behind(): boolean;
  /** 射线上走了 far 那么远以前，没让它的头、身子、裙子挡住。给 Interactable.visibleAt 用 */
  clear(ray: THREE.Ray, far: number): boolean;
  /** 手里拿着零件、离得还远：先走过去，合那儿的接着就装上（bring7 接上）。part：认准了是给哪一件的地方。走了返回 true */
  bring(view: string, part?: Part): boolean;
}

/** 拖出去越远越拽不动：几百个像素也只到 1 */
export const soft = (px: number, full = 120) => Math.tanh(px / full);

/**
 * 按得住的东西都有让步：往哪边拖，它就往哪边让一点，松手弹回去，镜头不跟着转。
 * move 收 −1 … 1 的横、竖（往上为正）。then：弹回去以后做什么，不给就当点了一下
 */
export function addGive(hit: THREE.Object3D, move: (x: number, y: number) => void, then?: () => void): void {
  const ia = hit.userData.ia as Interactable | undefined;
  // 读档时已经拿走的零件没有登记
  if (!ia) return;
  let x = 0;
  let y = 0;
  ia.onDragStart = () => void (x = y = 0);
  ia.onDrag = (c) => move((x = soft(c.totalDx)), (y = soft(-c.totalDy)));
  ia.onDragEnd = (c) => {
    if (c.click) return;
    const act = !c.cancelled;
    const [a, b] = [x, y];
    void tween(act ? 0.16 : 0.5, (k) => move(a * (1 - k), b * (1 - k)), act ? ease.out : ease.settle).then(() => {
      if (act && (!ia.enabled || ia.enabled())) then ? then() : ia.onClick?.(c);
    });
  };
}

/**
 * 它正动着的时候按上去：那一处照样接住，只是不动手。点区要是关着，手指会漏到后面去，把镜头带着转。
 * 没有拖法的（空着的槽）不管，按着它拖，本来就是转镜头。
 */
export function holdStill(root: THREE.Object3D, busy: { on: boolean }): void {
  root.traverse((o) => {
    const ia = o.userData.ia as Interactable | undefined;
    if (!ia?.enabled) return;
    const { enabled, onClick, onDragStart, onDrag, onDragEnd } = ia;
    let deaf = false;
    ia.onClick = onClick && ((c) => void (deaf || busy.on || onClick(c)));
    if (!onDrag) return;
    ia.enabled = () => {
      const on = busy.on;
      busy.on = false;
      const yes = enabled();
      busy.on = on;
      return yes;
    };
    ia.onDragStart = (c) => void ((deaf = busy.on) || onDragStart?.(c));
    ia.onDrag = (c) => void (deaf || onDrag(c));
    ia.onDragEnd = (c) => void (deaf || onDragEnd?.(c));
  });
}

/** 滑件（addSlide）只认顺着走的那一道；横着拖它，也让一点。enabled：它自己来回弹着的那一会儿也接住 */
export function addSlack(hit: THREE.Object3D, enabled: () => boolean, move: (x: number, y: number) => void): void {
  const ia = hit.userData.ia as Interactable;
  const { onDrag, onDragEnd } = ia;
  const free = ia.enabled!;
  const start = ia.onDragStart;
  const click = ia.onClick;
  let deaf = false;
  ia.enabled = enabled;
  ia.onDragStart = (c) => void ((deaf = !free()) || start?.(c));
  ia.onClick = (c) => void (deaf || click?.(c));
  ia.onDrag = (c) => {
    if (deaf) return;
    onDrag?.(c);
    move(soft(c.totalDx), soft(-c.totalDy));
  };
  ia.onDragEnd = (c) => {
    if (deaf) return;
    move(0, 0);
    onDragEnd?.(c);
  };
}

/** 正对着它、够得着它上半身和裙子的几处近处机位 */
export const NEAR = ['xiong7', 'yao7', 'houyao7', 'bei7', 'tou7', 'ding7', 'bi7', 'shou7', 'jiao7', 'shang7', 'ce7'];

export interface Remark {
  sway?: (x: number, y: number) => void;
  sound?: () => void;
  when?: () => boolean;
  /** 归哪个机位看：在别处点它，应一声，人也走过去 */
  at?: string[];
  /** 装在身子里头的（槽里的脏器）：不拿身子当挡板 */
  inside?: boolean;
}

/** 看着能动、其实不归这一关修的几处：点了、拖了都晃一晃，说一句 */
export function addRemark(env: L7Env, name: string, views: string[], hit: THREE.Object3D, say: () => string, o: Remark = {}): void {
  const { input, hud, sfx, rig } = env.ctx;
  const sway = o.sway ?? (() => {});
  const react = () => {
    (o.sound ?? (() => sfx.tick(0.6)))();
    void tween(0.7, (k) => sway(0.55 * Math.sin(k * 19) * (1 - k) ** 2, 0.3 * Math.sin(k * 13) * (1 - k) ** 2), ease.linear).then(() => sway(0, 0));
    hud.say(say(), 4);
  };
  input.add(hit, {
    name, views, fallback: true, visibleAt: o.inside ? undefined : env.clear,
    enabled: () => env.active() && !env.busy.on && (!o.when || o.when()),
    onClick: () => {
      const far = o.at && !o.at.includes(rig.current.id);
      if (far && env.bring(o.at![0])) return;
      react();
      if (far) void rig.go(o.at![0]);
    },
  });
  addGive(hit, sway, react);
}
