import * as THREE from 'three';
import { paramAlong } from '../../engine/interact';
import { clamp, ease, tween, wait } from '../../engine/tween';
import type { Relic, RelicHand } from '../ctx';
import type { Ce } from './ce5';
import { padBox, type L5Env } from './env5';
import type { Fin } from './finale5';
import type { Gai } from './gai5';
import type { Jia } from './jia5';
import type { Men } from './men5';
import { buildNiao } from './parts5';
import { D, HINGE, LID, W } from './size5';
import type { Ti } from './ti5';

/**
 * 第五关交给第八关的信物（docs/REBUILD-2026-12-24.md 第四节）：掀盖，荷叶托转过来，托着一只小玉鸟。
 * 平时不出声，只在 l8_start 以后由第八关调。
 */
export function relic5(
  env: L5Env,
  p: { gai: Gai; men: Men; ti: Ti; ce: Ce; jia: Jia; fin: Fin; lamps: [THREE.Light, number][]; lampFor: (yaw: number) => void; view: Relic['view']; near: Relic['view'] },
): Relic {
  const { ctx } = env;
  const { sfx, stage, mats } = ctx;
  const { gai, jia, fin } = p;
  const UP = new THREE.Vector3(0, 1, 0);
  const part = buildNiao(mats);
  part.scale.setScalar(0.9);
  // 栖在莲蓬上，脸朝荷叶敞着的那一边
  part.position.set(0, 0.155, 0.1);
  part.visible = false;
  padBox(0.7, 0.6, 0.6, [0, 0.22, 0], part);
  jia.heye.root.add(part);
  const hit = padBox(W + 0.4, 0.9, 1.0, [0, 0.3, -HINGE[2] - 0.1], gai.pool);
  // 点区挂在本关的零件身上，先藏着，到了终章才露（trips8.ts）：不然拾取顺着父级找上来，会替本关的零件多占一块点得着的地方
  hit.visible = false;

  const shutAll = () => {
    fin.open(0);
    gai.disc(0, 0);
    gai.petals([1, 1, 1, 1]);
  };
  /** 荷叶背过去收着：0；转过来张开：1 */
  const offer = (k: number) => {
    jia.spin(Math.PI * (1 - k));
    jia.heye.open(clamp(k * 1.25 - 0.25, 0, 1));
  };

  let at = 0;
  let want = 0;
  let speed = 0;
  let beat = 0;
  /** 一开一合一轮 11 秒：掀盖、一层层全开、停一停、再一层层合回去 */
  const LOOP = 11;
  const pose = (t: number) => {
    const up = t < 4.6 ? clamp(t / 4.6, 0, 1) : t < 6.2 ? 1 : clamp(1 - (t - 6.2) / 4.2, 0, 1);
    gai.set(LID.open * ease.inOutSine(clamp(up * 2.2, 0, 1)));
    fin.open(clamp((up - 0.3) / 0.7, 0, 1));
    // 荷叶跟着转过来张开，合的时候先收
    offer(clamp((up - 0.42) / 0.5, 0, 1));
    const d = clamp((up - 0.86) / 0.14, 0, 1);
    gai.disc(clamp(d * 2, 0, 1), clamp(d * 2 - 1, 0, 1));
  };
  stage.onUpdate((dt) => {
    if (!want && speed < 1e-3) return;
    speed += (want - speed) * (1 - Math.exp(-dt * 1.8));
    if (!want) {
      // 停在合着的样子：合到头就不再开
      speed = Math.max(speed, 0.35);
      if (at < 4.6 && at > 0.02) at = 6.2 + (1 - at / 4.6) * 4.2;
    }
    at += dt * speed;
    if (at >= LOOP - 0.6 && !want) {
      at = speed = 0;
      pose(0);
      return;
    }
    if (at >= LOOP) at -= LOOP;
    pose(at);
    const b = Math.floor(at * 1.5);
    if (b !== beat && want) sfx.tick(0.4);
    beat = b;
  });

  return {
    id: 'niao8',
    view: p.view,
    near: p.near,
    hit,
    name: '镜奁的盖子',
    part,
    settle: (s) => {
      shutAll();
      jia.set(0.02);
      gai.set(s ? LID.open : 0);
      offer(s ? 1 : 0);
      part.visible = s === 1;
    },
    hand(h: RelicHand) {
      const edge = new THREE.Vector3();
      let p0: number | null = null;
      /** 没掀到位：落回去，磕一声 */
      const fall = (from: number) =>
        h.answer(async () => {
          await tween(0.12 + from * 0.3, (k) => gai.set(from * (1 - k)), ease.in);
          sfx.clunk(0.5);
        });
      h.add(hit, {
        name: '镜奁的盖子',
        cursor: 'ns-resize',
        onDragStart: (c) => {
          gai.pool.localToWorld(edge.set(0, 0.2, D));
          p0 = paramAlong(c.ray, edge, UP);
        },
        onDrag: (c) => {
          if (p0 === null) return;
          const a = Math.asin(clamp((paramAlong(c.ray, edge, UP) - p0) / D, 0, 0.9));
          gai.set(a);
          if (a < 0.8) return;
          p0 = null;
          h.right();
        },
        onDragEnd: (c) => {
          if (p0 === null) return;
          p0 = null;
          if (c.click) return;
          // 掀过一条缝，它自己就往上走
          if (gai.now() > 0.26) h.right();
          else fall(gai.now());
        },
        onClick: () => h.right(),
      });
      return () =>
        h.answer(async () => {
          sfx.creak5(0.4, 0.4);
          await tween(0.14, (k) => gai.set(0.034 * k), ease.out);
          await tween(0.12, (k) => gai.set(0.034 * (1 - k)), ease.in);
          sfx.clunk(0.4);
        }, '门和抽屉都合着。盖子跳了一下。');
    },
    act: async () => {
      const from = gai.now();
      sfx.creak5(0.9);
      part.visible = true;
      void wait(0.95).then(() => sfx.clunk(0.9));
      void tween(1.2, (k) => gai.set(from + (LID.open - from) * k), ease.inOutSine);
      await wait(0.6);
      sfx.slide(0.7, 0.4);
      for (let i = 0; i < 5; i++) void wait(0.55 + i * 0.16).then(() => sfx.leaf(i));
      await tween(1.8, offer, ease.inOut);
      sfx.bell(1174.7, 0.16, 0, 3);
      sfx.bird8(1);
      await wait(0.2);
    },
    play: (on) => {
      if (on && !want) at = 0;
      want = on ? 1 : 0;
    },
    lamp: (k) => {
      // 灯站到看的人左前方：在背后的话，盖顶那一面正好把它反进眼里，白成一块
      if (k > 0.01) p.lampFor(p.view.yaw);
      for (const [l, full] of p.lamps) {
        l.visible = k > 0.01;
        l.intensity = full * k;
      }
    },
  };
}
