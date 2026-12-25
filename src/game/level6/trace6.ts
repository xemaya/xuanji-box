import * as THREE from 'three';
import { rayOnPlane, type DragCtx } from '../../engine/interact';
import { clamp } from '../../engine/tween';
import { padMat, type L6Env } from './env6';
import { iaOf } from './hand6';
import { STAR, TUBE_H } from './logic';
import type { Qi } from './qi6';

/**
 * 灰星缺的那一笔，让人自己描：从缺口任一头的管脚往对面拖，灰光跟着手指走，走到一半左右散开、落下去，手再怎么拖也接不上。
 * 描得再快，光也是一截一截走过去的；松手的时候已经描过小半，它自己走完那一半再散。
 */

/** 光头一秒最多走几成 */
const RATE = 1.7;
/** 松手时描到这么多，就算描了一次 */
const ENOUGH = 0.3;

/** 站在这几处，算到了案面跟前 */
const NEAR = ['star6', 'an6', 'zou6'];

export function setupTrace(env: L6Env, p: { qi: Qi; when: () => boolean; soft: (lu: number, vol: number, dur: number) => void; broke: () => void }): (dt: number) => void {
  const { ctx } = env;
  const { sfx, hud, input } = ctx;
  const { qi } = p;
  const [A, B] = qi.gapEnds;
  const along = B.clone().sub(A);
  const len = along.length();
  along.normalize();
  /** 两头各是哪根管 */
  const tubes = [STAR[11], STAR[0]] as const;

  // 点区：缺口一条、两头管脚各一圈，连管身一起（管身比它自己的点区粗一点，按在管上拖也是描）
  const pad = new THREE.Group();
  qi.spin.add(pad);
  const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0): THREE.Object3D => {
    const m = new THREE.Mesh(g, padMat());
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    pad.add(m);
    return m;
  };
  const mid = A.clone().lerp(B, 0.5);
  put(new THREE.BoxGeometry(len, 0.16, 0.7), mid.x, qi.top + 0.08, mid.z, Math.atan2(-along.z, along.x));
  const shafts = [A, B].map((e, i) => {
    const foot = e.clone().addScaledVector(along, i ? 0.3 : -0.3);
    put(new THREE.CylinderGeometry(0.62, 0.62, 0.2, 16), foot.x, qi.top + 0.1, foot.z);
    const h = TUBE_H[tubes[i]] + 0.3;
    return put(new THREE.CylinderGeometry(0.39, 0.39, h, 12), foot.x, qi.top + h / 2, foot.z);
  });

  let mode: 'idle' | 'hold' | 'auto' | 'spent' = 'idle';
  let end: 0 | 1 = 0;
  /** 手指到了几成、光走到了几成、这一次走到几成散 */
  let want = 0;
  let k = 0;
  let stop = 0.5;
  let crumb = 0;
  /** 按下去的那一点 */
  const from = new THREE.Ray();
  const at = new THREE.Vector3();
  const org = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  /** 手指在缺口上的位置：0 是末一根管脚，1 是头一根 */
  const param = (c: DragCtx): number => {
    qi.spin.updateWorldMatrix(true, false);
    qi.spin.localToWorld(org.copy(A));
    if (!rayOnPlane(c.ray, org, up, at)) return end ? 1 : 0;
    qi.spin.worldToLocal(at);
    return clamp(at.clone().sub(A).dot(along) / len, 0, 1);
  };
  const start = (u: number) => {
    end = u > 0.5 ? 1 : 0;
    k = 0;
    want = 0;
    stop = 0.46 + Math.random() * 0.08;
    mode = 'hold';
    sfx.breath6(0.3);
    p.soft(tubes[end], 0.035, 1.4);
  };
  const quit = () => {
    if (mode === 'hold' || mode === 'auto') qi.traceOff(false);
    mode = 'idle';
  };

  input.add(pad, {
    name: '星上缺的一笔',
    views: ['hall6'],
    enabled: p.when,
    cursor: 'grab',
    onDrag: (c) => {
      const u = param(c);
      if (mode === 'auto') return;
      // 从哪头起，看按下去的那一点；按在当中，就近
      if (mode === 'idle') start(param({ ...c, ray: from }));
      want = end ? 1 - u : u;
      if (mode === 'spent' && ++crumb % 5 === 0) qi.emit(at.setY(qi.top + 0.03), 1, 0.2, true);
    },
    onDragStart: (c) => {
      from.copy(c.ray);
      if (mode !== 'auto') mode = 'idle';
    },
    onDragEnd: (c) => {
      if (c.click) return;
      if (mode === 'hold' && want >= ENOUGH && !c.cancelled) mode = 'auto';
      else if (mode !== 'auto') quit();
    },
    onClick: (c) => {
      // 点在管身上，照旧是碰一碰那根管；点在缺口、管脚上，光自己从那头走一次
      const i = shafts.indexOf(c.object);
      if (i >= 0) return iaOf(qi.zones.tubes[tubes[i]]).onClick?.(c);
      if (!NEAR.includes(ctx.rig.current.id)) return env.go('star6');
      if (mode !== 'idle') return;
      start(param(c));
      mode = 'auto';
    },
  });

  return (dt) => {
    if (mode !== 'hold' && mode !== 'auto') return;
    if (!p.when()) return quit();
    const goal = Math.min(mode === 'auto' ? 1 : want, stop);
    k += clamp(goal - k, -RATE * 1.6 * dt, RATE * (1 - 0.45 * (k / stop)) * dt);
    qi.trace(end, k);
    if (k < stop - 0.004) return;
    mode = mode === 'auto' ? 'idle' : 'spent';
    qi.traceOff(true);
    sfx.breath6(0.8);
    hud.say('描到一半，又散了。', 4);
    p.broke();
  };
}
