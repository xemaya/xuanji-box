import * as THREE from 'three';
import { ease, jolt, lerp, tween, wait } from '../../engine/tween';
import { addGap, addRemark, type L7Env, NEAR } from './env7';
import { L7_FLAG, type Organ, ORGAN_PART } from './logic';
import { pad, V } from './shell7';
import type { Voice } from './voice7';

/** 走一遍金线要多久 */
const FLOW = 1.5;

/**
 * 胸腹里五个槽。装回一件，它当场多一样本事：
 * 肾 → 抬脚；脾 → 手；肝 → 眼；肺 → 气；心 → 嗓子和一身金线。
 */
export function setupChest(env: L7Env, voice: Voice, close: { plates: () => Promise<void>; cap: () => Promise<void> }) {
  const { ctx, fig, moves, has, on } = env;
  const { hud, sfx, rig } = ctx;

  // ---- 金线：心装上以后一直亮着，胸口那头亮、梢头暗 ----
  const lines = (k: number) => fig.segs.forEach((s) => (k > 0 ? s.set(s.len + 0.1, 0.16 * k, 1.1 * k, 0) : s.set(0, 0, 0, 0)));
  const flow = () =>
    tween(FLOW, (k) => fig.segs.forEach((s, i) => {
      const u = Math.min(1, Math.max(0, k * 3 - i));
      s.set(s.len * u + 0.1 * +(u > 0), 0.16 * u, 1.1, u < 1 ? 2 : 0);
    }), ease.linear);
  /** 木心亮着几成 */
  const heart = (k: number) => {
    fig.heartGlow.emissiveIntensity = 0.9 * k;
    fig.heartLight.intensity = 0.55 * k;
  };

  /** 从手里推进槽里，磕到底 */
  const seat = async (o: Organ) => {
    const g = fig.organs[o];
    const p = g.position.clone();
    g.visible = true;
    await tween(0.42, (k) => {
      g.position.set(p.x, p.y + 0.02 * (1 - k), p.z + 0.55 * (1 - k));
      g.rotation.z = 0.12 * (1 - k);
    }, ease.thud);
    sfx.latch();
    jolt(rig, 0.012, 0.22);
    const m = fig.slots[o].glow;
    void tween(0.9, (k) => (m.emissiveIntensity = 1.3 * (1 - k)), ease.out);
    await wait(0.35);
  };

  const WAKE: Record<Organ, () => Promise<void>> = {
    肾: async () => {
      await env.watch('jiao7', () => moves.liftFoot());
      hud.say('它的脚能动了。右脚抬了起来，脚底下压着一把扇子。', 5);
    },
    脾: async () => {
      await env.watch('shang7', async () => {
        void close.plates();
        await moves.wakeHands();
      });
      // 手往背后去，镜头跟着绕过去：勾住板边，停在那儿等人帮一把
      if (on('gan7')) moves.stareAt(V(-1.2, 4.7, -1.2));
      void rig.go('bei7', 1.5);
      await wait(0.4);
      if (on('shan7')) await moves.stowFan();
      await moves.hookBack();
      moves.stareAt(null);
      hud.say('它的手能动了。右手反到背后，勾住背板的边一拽，停在那儿不动了。', 5);
    },
    肝: async () => {
      await env.watch('tou7', async () => {
        // 头顶空着的碗先盖好，眼睛才亮
        await close.cap();
        await wait(0.3);
        sfx.lens(true);
        // 闪两下才亮稳
        for (const k of [0.5, 0, 0.8, 0.2]) {
          voice.see(k);
          await wait(0.09);
        }
        await tween(0.5, (k) => voice.see(lerp(0.2, 1, k)), ease.out);
        await voice.blink(2);
        moves.stareAt(V(2.4, 5.4, 2.6));
        await wait(0.75);
        moves.stareAt(V(-2.4, 5.4, 2.6));
        await wait(0.85);
        moves.stareAt(null);
        await wait(0.5);
      });
      moves.stareAt(fig.jing.root.position.clone().add(V(0, 0, 0.12)));
      await env.watch('xiong7', () => wait(0.7));
      moves.stareAt(null);
      hud.say(has(L7_FLAG.he) ? '它的眼睛能看了。它低头看了看自己胸口。' : '它的眼睛能看了。它低头看自己胸口，两道眼光落在护心镜上。', 5);
    },
    肺: async () => {
      // 头一口气：猛地吸满，憋住，再长长地吐
      sfx.breath7(true, 1.6);
      await tween(1.25, (k) => moves.setBreath(1.5 * k), ease.inOutSine);
      sfx.click(0.9);
      await wait(0.45);
      sfx.breath7(false, 1.6);
      await tween(1.5, (k) => moves.setBreath(1.5 * (1 - k)), ease.inOutSine);
      moves.breathe(true);
      hud.say('它喘上气了。护心镜跟着一鼓一收，镜面上的两圈松开了。', 5);
    },
    心: async () => {
      sfx.pluck(146.8, 0.24);
      void tween(1.2, heart, ease.out);
      await wait(0.4);
      await env.watch('shang7', flow);
      await env.watch('tou7', async () => {
        for (let i = 0; i < 3; i++) await voice.note(i, { base: 0.4 });
        voice.face(0);
      });
      hud.say('心一亮，金线从胸口走遍全身。它喉咙里哼出声来了。', 5);
    },
  };
  const MISS: Record<Organ, string> = {
    肾: '一对并排的小圆槽，是空的。',
    肝: '一头圆、一头尖的槽，是空的。',
    脾: '弯月样的一道长槽，是空的。',
    肺: '两瓣连在一起的槽，是空的。',
    心: '正中一个八角的槽，是空的。',
  };
  for (const o of Object.keys(ORGAN_PART) as Organ[])
    addGap(env, {
      part: ORGAN_PART[o], hit: fig.slots[o].zone, views: ['xiong7'], model: fig.organs[o], glow: o === '心' ? 0.12 : 0.5, miss: MISS[o],
      fit: async () => {
        hud.hush();
        await seat(o);
        await WAKE[o]();
        await env.after();
      },
    });

  // ---- 看着能动的几处：碰了都有动静 ----
  /** 装上了的脏器：嵌得很稳 */
  for (const o of Object.keys(ORGAN_PART) as Organ[]) {
    const z = fig.slots[o].zone;
    const g = fig.organs[o];
    addRemark(env, `木${o}`, ['xiong7'], pad(z.geometry, z.parent!, z.position), () => `木${o}嵌得很稳，抠不下来。`, {
      when: () => on(ORGAN_PART[o]), inside: true,
      sway: (x, y) => void (g.rotation.z = 0.1 * x + 0.04 * y),
    });
  }
  addRemark(env, '脸', [...NEAR, 'jing7'], fig.faceHit, () => (on('gan7') ? '它冲你眨了眨眼。' : '两只玉眼暗着，眨都不眨。'), {
    sound: () => {
      sfx.bell(660, 0.05, 0, 0.8);
      if (on('gan7')) void voice.blink(1);
    },
    sway: (x, y) => moves.tilt(0.07 * x, 0.06 * y),
    at: ['tou7', 'ding7'],
  });
  // 护心镜挂在两根细链上，碰一下就晃
  const { root: hung } = fig.jing;
  addRemark(env, '护心镜', NEAR, fig.jing.hit, () => (has(L7_FLAG.he) ? '护心镜敞着，在链子上轻轻地晃。' : '护心镜在链子上晃了两晃，镜面上的花纹是断开的。'), {
    sound: () => sfx.bell(988, 0.06, 0, 1.2),
    // 绕着链子挂着的那一头荡
    sway: (x, y) => {
      hung.rotation.set(-0.2 * y, 0.1 * x, 0.32 * x);
      hung.position.x = 0.2 * Math.sin(0.32 * x);
    },
    at: ['jing7'],
  });
  addRemark(env, '胸扇', ['xiong7'], fig.doorHit, () => '两扇胸扇大敞着，铰还是好的。里头不全，它不肯合上。', {
    sound: () => (sfx.creak7(0.25, 0.5), env.stir()),
    sway: (x, y) => fig.setDoors(1 - 0.08 * Math.min(1, Math.hypot(x, y) * 1.4)),
  });
  return {
    lines, heart,
    settle() {
      const done = has(L7_FLAG.xin);
      voice.see(on('gan7') && !done ? 1 : 0);
      voice.face(0);
      heart(on('xin7') && !done ? 1 : 0);
      lines(on('xin7') && !done ? 1 : 0);
      fig.organs['心'].visible = on('xin7') && !done;
    },
  };
}
