import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { ease, tween, wait, wrapPi } from '../../engine/tween';
import type { Relic, RelicHand } from '../ctx';
import { padMat } from '../repair';
import { padBox, type L3Env } from './env3';
import { DAWN, PICS } from './logic';
import { buildPian } from './parts3';

/** 夜里从日落那一幅走起，走到满月（第 0 幅，也就是第 12 幅） */
const DUSK = DAWN + PICS / 2;

const STEP = (Math.PI * 2) / PICS;
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);

/**
 * 第三关交给第八关的信物（docs/REBUILD-2026-12-24.md 第四节）：木人举着一块空牌。拨画轮，满月转到指针底下，
 * 木人收牌再举起来，牌上多了一片满月，递给你。平时不出声，只在 l8_start 以后由第八关调。
 */
export function relic3(
  env: L3Env,
  p: {
    pin: THREE.Object3D;
    man: { armL: THREE.Object3D; armR: THREE.Object3D; placard: THREE.Group; face: THREE.Object3D };
    setRun: (c: number) => void;
    wet: (on: boolean) => void;
    jet: (on: boolean) => Promise<void>;
    drip: (n: number) => void;
    lamps: [THREE.Light, number][];
    view: Relic['view'];
    near: Relic['view'];
  },
): Relic {
  const { ctx, xy } = env;
  const { sfx, stage, mats } = ctx;
  const { pin, man } = p;
  const pin0 = pin.position.clone();
  /** 画轮正面整片都拨得动。挂在不转的地方，量角度的平面就不会跟着跑 */
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.04, 36).rotateX(Math.PI / 2), padMat());
  dial.position.copy(xy.jiLun.position).add(new THREE.Vector3(0, 0, 0.05));
  xy.jiLun.parent!.add(dial);
  const hit = padBox(0.2, 0.26, 0.06, [0, 0.02, 0], man.placard);
  // 点区挂在本关的零件身上，先藏着，到了终章才露（trips8.ts）：不然拾取顺着父级找上来，会替本关的零件多占一块点得着的地方
  dial.visible = hit.visible = false;
  const part = buildPian(mats, 0);
  part.scale.setScalar(0.5);
  part.position.set(0, 0.02, 0.022);
  part.visible = false;
  padBox(0.5, 0.5, 0.2, [0, 0, 0], part);
  man.placard.add(part);

  /** 牌的样子：k = 0 举着、画朝外；1 收在胸前、画朝里 */
  const tuck = (k: number) => {
    man.armL.rotation.x = man.armR.rotation.x = -2.9 + 2.0 * k;
    man.placard.position.y = 0.52 - 0.32 * k;
    man.placard.rotation.y = Math.PI * k;
  };
  const setPin = (k: number) => {
    pin.visible = k < 1;
    pin.position.set(pin0.x + 0.1 * k * k, pin0.y + 0.62 * k, pin0.z);
    pin.rotation.z = -0.6 * k;
  };

  /** 画轮停在第几幅 */
  let c = DUSK;
  let at = 0;
  let speed = 0;
  let want = 0;
  let beat = 0;
  // 满屋一起动：画轮一幅一幅走，走过一轮日月；停的时候慢慢收住，落在满月上
  stage.onUpdate((dt) => {
    if (!want && speed < 1e-3) return;
    speed += (want - speed) * (1 - Math.exp(-dt * 1.6));
    if (!want && speed < 0.12) {
      const goal = Math.ceil(at / PICS - 1e-3) * PICS;
      at = Math.min(goal, at + dt * 0.6);
      if (goal - at < 1e-3) speed = 0;
    } else at += dt * speed;
    p.setRun(PICS + (at % PICS));
    const b = Math.floor(at / 3);
    if (b !== beat && want) sfx.tick(0.5);
    beat = b;
  });

  return {
    id: 'yue8',
    view: p.view,
    near: p.near,
    hit,
    name: '木人的空牌',
    part,
    settle: (state) => {
      setPin(0);
      c = state ? PICS : DUSK;
      p.setRun(c);
      tuck(0);
      man.face.visible = false;
      part.visible = state === 1;
      p.wet(false);
      p.drip(0);
    },
    hand(h: RelicHand) {
      let last: number | null = null;
      let tick = 0;
      const angle = (ray: THREE.Ray) => angleAround(ray, dial, Z, X);
      const run = (to: number) => {
        c = to;
        p.setRun(c);
        const n = Math.round(c);
        if (n === tick) return;
        tick = n;
        sfx.tick(0.8);
      };
      /** 停在最近的一格：是满月就递出来，不是就收一收牌，还是空的 */
      const land = (to: number) =>
        h.answer(async () => {
          const from = c;
          await tween(0.12 + 0.13 * Math.min(6, Math.abs(to - from)), (k) => run(from + (to - from) * k), ease.inOut);
          run(to);
          if (((to % PICS) + PICS) % PICS === 0) return h.right();
          // 夜里那几幅都画着月亮，只有当头的一幅算数：不说清楚，就像拨对了它不理人（2026-12-24 冷玩）
          const n = ((to % PICS) + PICS) % PICS;
          ctx.hud.say(n >= PICS - 2 ? '月亮还没升到当中。木人晃了晃空牌。' : n <= 2 ? '月亮已经偏西了。木人晃了晃空牌。' : '这一幅里没有月亮。木人晃了晃空牌。', 3.5);
          sfx.creak2(0.2, 0.4);
          await tween(0.9, (k) => {
            tuck(0.3 * Math.sin(k * Math.PI));
            man.placard.rotation.z = 0.2 * Math.sin(k * Math.PI * 4) * (1 - k);
          }, ease.linear);
          man.placard.rotation.z = 0;
        });
      h.add(dial, {
        name: '画轮',
        cursor: 'grab',
        onDragStart: (q) => {
          last = angle(q.ray);
          tick = Math.round(c);
        },
        onDrag: (q) => {
          const a = angle(q.ray);
          if (last === null || a === null) return;
          run(c - wrapPi(a - last) / STEP);
          last = a;
        },
        onDragEnd: (q) => {
          last = null;
          if (!q.click) land(Math.round(c));
        },
        // 点哪一幅，哪一幅转到指针底下；点在当中，走一幅
        onClick: (q) => {
          const a = angle(q.ray);
          const at = dial.worldToLocal(q.point.clone());
          land(a === null || Math.hypot(at.x, at.y) < 0.3 ? Math.round(c) + 1 : Math.round(c - wrapPi(Math.PI / 2 - a) / STEP));
        },
      });
      const nod = () =>
        h.answer(async () => {
          sfx.bead(0.8, 3);
          await tween(0.8, (k) => tuck(0.25 * Math.sin(k * Math.PI)), ease.inOutSine);
        }, '木人举着一块空牌，等着一幅画。');
      h.add(hit, { name: '木人的空牌', onDragStart: () => {}, onDragEnd: (q) => void (q.click || nod()), onClick: nod });
      return nod;
    },
    act: async () => {
      sfx.latch();
      sfx.clunk(0.5);
      await wait(0.2);
      await tween(0.8, tuck, ease.inOut);
      part.visible = true;
      await wait(0.15);
      await tween(1.0, (k) => tuck(1 - k), ease.inOut);
      sfx.bell(293.66, 0.24, 0, 3);
    },
    play: (on) => {
      if (on && !want) at = 0;
      if (on) setPin(1);
      want = on ? 1.5 : 0;
      p.wet(on);
      void p.jet(on);
      p.drip(on ? Infinity : 0);
    },
    lamp: (k) => {
      for (const [l, full] of p.lamps) {
        l.visible = k > 0.01;
        l.intensity = full * k;
      }
    },
  };
}
