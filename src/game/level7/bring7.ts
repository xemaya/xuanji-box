import * as THREE from 'three';
import type { DragCtx, Interactable } from '../../engine/interact';
import { wait } from '../../engine/tween';
import type { L7Env } from './env7';
import { holding, type Organ, ORGAN_PART, type Part } from './logic';

/** 没正好点在空位上，差这么远（世界里的尺寸、屏上的像素，取宽的）也算是冲着它去的 */
const REACH = 0.4;
const REACH_PX = 30;

interface Spot {
  part: Part;
  hit: THREE.Object3D;
  /** 在哪个机位装 */
  view: () => string;
}

/**
 * 手里拿着零件，在远处点（或者放到）一处空位：先走近。拿的正是合那儿的一件，走到了接着就装上；
 * 不合，或者放得不是地方，走近了说一句，东西还在手里。
 */
export function setupBring(env: L7Env): void {
  const { ctx, fig, has, active, busy } = env;
  const { inv, rig, hud, input, stage } = ctx;
  const spots: Spot[] = [
    ...(Object.entries(ORGAN_PART) as [Organ, Part][]).map(([o, part]) => ({ part, hit: fig.slots[o].zone, view: () => 'xiong7' })),
    { part: 'chi7', hit: fig.socket, view: () => 'tou7' },
    { part: 'shan7', hit: fig.handZone, view: () => (holding(has) ? 'bei7' : 'shou7') },
  ];
  const organs = Object.values(ORGAN_PART);

  /** 手指最后松在画面里的哪儿（松在物品栏、按钮上的不算） */
  const up = { x: 0, y: 0, t: -Infinity };
  window.addEventListener('pointerup', (e) => {
    const here = document.elementFromPoint(e.clientX, e.clientY) === stage.canvas;
    Object.assign(up, { x: e.clientX, y: e.clientY, t: here ? performance.now() : -Infinity });
  }, true);

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const box = new THREE.Box3();
  const c = new THREE.Vector3();
  /** 那一点冲着哪处空位（装上了的也算，免得点在肝上、装到旁边去） */
  const aimed = (): Spot | null => {
    const cam = stage.camera;
    const r = stage.canvas.getBoundingClientRect();
    ndc.set(((up.x - r.left) / r.width) * 2 - 1, 1 - ((up.y - r.top) / r.height) * 2);
    ray.setFromCamera(ndc, cam);
    // 胸腹里的槽，绕到背后就看不见了
    const seen = spots.filter((s) => !organs.includes(s.part) || !env.behind());
    let best: Spot | null = null;
    let d = Infinity;
    for (const s of seen) {
      const h = ray.intersectObject(s.hit, true)[0];
      if (h && h.distance < d) [best, d] = [s, h.distance];
    }
    if (best) return best;
    const unit = r.height / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    d = 1;
    for (const s of seen) {
      box.setFromObject(s.hit).getCenter(c);
      const near = Math.max(REACH_PX, (REACH * unit) / c.distanceTo(cam.position));
      c.project(cam);
      const off = Math.hypot(((c.x - ndc.x) * r.width) / 2, ((c.y - ndc.y) * r.height) / 2) / near;
      if (off < d) [best, d] = [s, off];
    }
    return best;
  };

  let walking = false;
  const walk = async (s: Spot) => {
    walking = true;
    // 放过来的那一下，外头会说「再放一次」：这回不用
    queueMicrotask(() => hud.hush());
    while (rig.busy) await wait(0.03);
    if (rig.current.id !== s.view()) await rig.go(s.view(), 0.8);
    walking = false;
    if (inv.held === s.part && active() && !busy.on && !input.locked) (s.hit.userData.ia as Interactable).onClick?.({} as DragCtx);
  };
  /** 认准了是给哪一处的（扇子递到右臂上） */
  let sure: Part | undefined;
  rig.onChange.push((v) => {
    if (walking || !active() || busy.on || v.id === 'hall7' || performance.now() - up.t > 2600) return;
    const mine = spots.find((s) => s.part === inv.held);
    if (!mine) return;
    if (sure === mine.part || aimed() === mine) void walk(mine);
    else hud.say('凑近了。再往要放的地方放一次。', 3);
  });

  env.bring = (view, part) => {
    if (!inv.held) return false;
    sure = part;
    // 护心镜上没有装东西的地方，它挡着的是胸腹
    void rig.go(view === 'jing7' ? 'xiong7' : view);
    sure = undefined;
    return true;
  };
}
