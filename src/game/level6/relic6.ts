import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Relic, RelicHand } from '../ctx';
import { padBox, type L6Env } from './env6';
import { PLAY_RATE } from './finale6';
import type { Lu } from './lu6';
import { buildDing } from './parts6';
import { QI_H, type Qi } from './qi6';
import type { Spin } from './spin6';
import type { Xin } from './xin6';

/** 金钉塞在最长的那根管口（黄钟）里；喷得动它的，是最大的那口钟 */
const HOLDS = 0;

/**
 * 第六关交给第八关的信物（docs/REBUILD-2026-12-24.md 第四节）：敲哪口钟，哪根管喷灰；有一根管口塞着一枚金钉，
 * 敲对那一口，钉子跟着灰蹦出来。满屋一起动的时候，这台钟接着奏它那一曲，灰照飞，一圈一圈地循环。
 * 平时不出声，只在 l8_start 以后由第八关调。
 */
export function relic6(env: L6Env, p: { xin: Xin; qi: Qi; lu: Lu; spin: Spin; bells: THREE.Object3D[][]; strike: (k: number) => void; lamp: (k: number) => void; view: Relic['view']; near: Relic['view'] }): Relic {
  const { sfx, mats } = env.ctx;
  const { xin, qi, lu, spin } = p;
  const part = buildDing(mats, 0.32);
  part.scale.setScalar(1.7);
  part.visible = false;
  qi.root.add(part);
  padBox(0.4, 0.5, 0.4, [0, -0.1, 0], part);
  const mouth = qi.mouths[HOLDS];
  const hit = padBox(0.7, 0.8, 0.7, [mouth.x, mouth.y + 0.05, mouth.z], qi.root);
  // 点区挂在本关的零件身上，先藏着，到了终章才露（trips8.ts）：不然拾取顺着父级找上来，会替本关的零件多占一块点得着的地方
  hit.visible = false;
  /** 蹦出来：往上一窜，翻个跟头，落在案面靠人这一边，斜斜地浮着 */
  const END = new THREE.Vector3(1.0, QI_H + 2.15, 2.3);
  const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0, 0.2)), q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, 0, -0.85));
  const flip = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  const leap = (k: number) => {
    part.position.lerpVectors(mouth, END, k);
    part.position.y += 1.5 * 4 * k * (1 - k) + 0.17 * (1 - k);
    part.quaternion.slerpQuaternions(q0, q1, k).multiply(flip.setFromAxisAngle(X, Math.PI * 2 * k));
  };
  let on = false;
  return {
    id: 'ding8',
    view: p.view,
    near: p.near,
    hit,
    name: '塞着东西的管口',
    part,
    settle: (state) => {
      xin.setLift(0);
      xin.sui.visible = false;
      part.visible = state < 2;
      leap(state === 1 ? 1 : 0);
      spin.auto = null;
      spin.stopAt = null;
      on = false;
      spin.set(0);
      lu.setFire(0);
    },
    hand(h: RelicHand) {
      p.bells.forEach((zones, k) => {
        const strike = () =>
          h.answer(async () => {
            p.strike(k);
            await wait(0.12);
            if (k === HOLDS) return h.right();
            // 塞着的那根管没有动静，喷灰的是别的一根
            await wait(0.3);
            env.ctx.hud.say('喷灰的是别的管。最长的那根没有动静。', 3);
          });
        for (const z of zones) {
          const pad = new THREE.Mesh((z as THREE.Mesh).geometry, (z as THREE.Mesh).material);
          z.add(pad);
          h.add(pad, { name: '编钟', onDragStart: () => {}, onDragEnd: (c) => void (c.click || strike()), onClick: strike });
        }
      });
      const stuck = () => h.answer(async () => {
        sfx.knock6(0.5);
        await tween(0.35, (k) => leap(0.006 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k)), ease.linear);
        leap(0);
      }, '一枚金钉塞在管口里，抠不出来。');
      h.add(hit, { name: '塞着东西的管口', onDragStart: () => {}, onDragEnd: (c) => void (c.click || stuck()), onClick: stuck });
      return () => h.answer(async () => {
        sfx.knock6(0.6);
        await wait(0.25);
      }, '铜案轻轻一震。最长的那根管，管口塞着东西。');
    },
    act: async () => {
      sfx.latch();
      await tween(1.25, leap, (t) => 1 - (1 - t) ** 1.7);
      sfx.bell(1567.98, 0.1, 0, 2.4);
      await wait(0.2);
    },
    play: (v) => {
      if (v === on) return;
      on = v;
      if (v) {
        spin.stopAt = null;
        spin.auto = PLAY_RATE;
        void tween(1.6, (k) => on && lu.setFire(0.75 * k));
      } else {
        // 走到开局的角度停住
        spin.stopAt = Math.ceil((spin.turn + 1) / 360) * 360;
        void tween(1.6, (k) => !on && lu.setFire(0.75 * (1 - k)));
      }
    },
    lamp: p.lamp,
  };
}
