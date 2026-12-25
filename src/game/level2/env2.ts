import * as THREE from 'three';
import { twistTracker, type DragCtx } from '../../engine/interact';
import { wrapPi } from '../../engine/tween';
import type { RepairEnv } from '../repair';
import type { Armillary } from './armillary';

export { addGap, addPickup, addRemark, padBox, padMat, padOf } from '../repair';

/** 第二关各机关模块（base2、shut2、turn2、tray2、finale2、relic2）共用的东西 */
export interface L2Env extends RepairEnv {
  arm: Armillary;
  /** 射线上离得多近有这几样东西（龙嘴、玉管）：离得比环心那两只大球近，大球就让开 */
  ahead: ((ray: THREE.Ray) => number)[];
  /** 盘子一震，闭嘴的那条龙下巴「嗒」地磕一下，牙缝里铜光一闪（shut2 给） */
  knock: () => void;
  /** 外头那几道架子跟着一抖（-1..1，停下来给 0。far2 给） */
  quake: (v: number) => void;
}

/** 迎着极轴看三环的机位 */
export const RING_VIEW = 'armilRings';
/** 凑到银销跟前 */
export const PIN_VIEW = 'armilPin';

/** 站得远、绕着整座浑仪转着看的两个机位：这儿的环、架子、螺柄也抓得着 */
export const isFar = (id: string): boolean => id === 'armil' || id === 'armilCore';

const _ray = new THREE.Ray();
const _m = new THREE.Matrix4();
const _hit = new THREE.Vector3();
/** 射线离这块点区多远；碰不着是 Infinity */
export function padAt(pad: THREE.Mesh, ray: THREE.Ray): number {
  const g = pad.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  pad.updateWorldMatrix(true, false);
  _ray.copy(ray).applyMatrix4(_m.copy(pad.matrixWorld).invert());
  if (!_ray.intersectBox(g.boundingBox!, _hit)) return Infinity;
  return _hit.applyMatrix4(pad.matrixWorld).distanceTo(ray.origin);
}

/** 射线走到这么远，前头是不是隔着一条龙 */
export function behindDragon(env: L2Env, ray: THREE.Ray, distance: number): boolean {
  const caster = new THREE.Raycaster(ray.origin, ray.direction, 0, distance - 0.02);
  // 龙嘴里那点铜光是片朝着镜头的小画片，量它要用到镜头
  caster.camera = env.ctx.stage.camera;
  return caster.intersectObjects(env.arm.dragons.all, true).some((h) => ((h.object as THREE.Mesh).material as THREE.Material).visible !== false);
}

/** 远处按下去的那一点隔着一条龙：那就是想转过去看，不是要抓它背后的东西 */
export const hidden = (env: L2Env, c: DragCtx): boolean => behindDragon(env, c.ray, c.ray.origin.distanceTo(c.point));

/** 远处点着一件东西：和点在空处一样，点哪儿凑近哪儿 */
export function walkTo(env: L2Env, c: DragCtx): boolean {
  const v = c.ray.at(1, new THREE.Vector3()).project(env.ctx.stage.camera);
  const r = env.ctx.stage.canvas.getBoundingClientRect();
  return env.ctx.input.approach(r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height);
}

/**
 * 拧东西的那只手：从按下起，一共拧过多少弧度（屏幕上顺时针为正）。
 * 两种量法一起记，取走得多的那个：绕着那件东西转过的角度，头一个像素就跟手；笔迹自己拐的弯，让画歪了、画在旁边的圈也算数。
 * 给了 swipe（一像素合多少弧度），左右横着拖也算拧：从它上沿抹过去和画圈同向，从当中或下沿抹过去，跟着朝人的那一面走。
 */
export function turnHand(cam: THREE.Camera, swipe = 0): { start(c: DragCtx, pivot: THREE.Object3D): void; feed(c: DragCtx): number } {
  const tw = twistTracker();
  const o = new THREE.Vector3();
  const p = new THREE.Vector3();
  let last: number | null = null;
  let about = 0;
  let bent = 0;
  /** 横着走了多少；这一笔还算不算直的；直着的时候多算进来的 */
  let line = 0;
  let side = -1;
  let straight = true;
  let bonus = 0;
  const angle = (c: DragCtx): number | null => {
    c.ray.at(1, p).project(cam);
    const x = (p.x - o.x) * window.innerWidth;
    const y = (o.y - p.y) * window.innerHeight;
    // 贴着轴心时方向没准，不量
    return Math.hypot(x, y) < 20 ? null : Math.atan2(y, x);
  };
  return {
    start(c, pivot) {
      pivot.getWorldPosition(o).project(cam);
      tw.reset();
      about = bent = line = bonus = 0;
      straight = true;
      last = angle(c);
      side = (o.y - c.ray.at(1, p).project(cam).y) * window.innerHeight < -40 ? 1 : -1;
    },
    feed(c) {
      bent += tw.feed(c.dx, c.dy);
      const a = angle(c);
      if (a !== null && last !== null) {
        const d = wrapPi(a - last);
        if (Math.abs(d) < 1.5) about += d;
      }
      last = a ?? last;
      const round = Math.abs(about) > Math.abs(bent) ? about : bent;
      if (!swipe) return round;
      line += c.dx * swipe * side;
      if (straight && Math.abs(bent) < 0.7) return Math.abs(line) > Math.abs(round) ? line : round;
      if (straight) {
        // 拐起弯来了：后头照画圈算，直着走的那一截不丢
        straight = false;
        bonus = Math.abs(line) > Math.abs(round) && Math.abs(line) > 0.8 ? line - round : 0;
      }
      return round + bonus;
    },
  };
}
