import { ease, jolt, tween, wait } from '../../engine/tween';
import { addGive, addPickup, addSlack, addSlide, type L7Env } from './env7';
import { got, holding, L7_FLAG } from './logic';
import { padMat } from '../repair';
import * as THREE from 'three';
import type { Interactable } from '../../engine/interact';
import { pad, V } from './shell7';

/** 铜条抽多远就整根出来了 */
const OUT = 1.02;

/**
 * 背后：后腰的带扣上横插着一根细铜条，把腰带别紧；抽出来，带子一松。
 * 铜条的两头从身侧探出来，正面也看得见：碰它，它晃一下，磕在带扣上响一声，人就绕到背后去看它。
 * 它身上别处一震，这根铜条也跟着磕一下。
 * 腰带一松，正面的裙门弹开一条缝，人也跟着从身侧绕到正面去。那条缝没开完以前，在背后扯腰带、扯裙甲，也是往正面引。
 * 背板从里头扣着，下沿还有一条长尾压在腰带底下。它的手活了以后，自己反手勾住板边，等人帮一把。
 */
export function setupBack(env: L7Env, skirt: { spring: () => Promise<void>; clap: () => Promise<void> }) {
  const { ctx, fig, moves, has, active, busy, on } = env;
  const { state, hud, sfx, inv, rig, input } = ctx;
  const { bar, belt, back } = fig;

  // ---- 铜条（帽翅） ----
  const x0 = bar.position.x;
  const pull = (v: number) => {
    bar.position.x = x0 - v;
    // 快脱出来的时候，梢头往下沉
    bar.rotation.z = 0.12 * Math.max(0, v / OUT - 0.6) * 2.5;
  };
  const hit = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.26, 0.2).translate(0.5, 0, 0), padMat());
  bar.add(hit);
  const barHere = () => active() && !busy.on && !has(got('chi7'));
  // 只要站在它背后，退远了也抽得动
  const barFree = () => barHere() && env.behind();
  addSlide(env, {
    hit, name: '铜条', views: ['hall7'],
    enabled: barFree,
    parent: bar.parent!, at: bar.position, dir: V(-1, 0, 0), max: OUT, set: pull, dur: 0.62, ease: ease.stiff,
    done: () => void loosen(),
  });
  const y0 = bar.position.y;
  addSlack(hit, barFree, (x, y) => (bar.position.y = y0 + 0.018 * y));
  // 一搭上手就有金属擦着带扣的一声，没抽到头松手也听得出它弹回去
  const grip = hit.userData.ia as Interactable;
  const start = grip.onDragStart;
  grip.onDragStart = (c) => {
    sfx.slide(0.1, 0.35);
    start?.(c);
  };
  // ---- 从正面碰它露出来的两头 ----
  /** 晃到哪：x、y 是 −1 … 1，往外（正面看是往左）抽得出一点，往里抵着 */
  const jog = (x: number, y: number) => {
    bar.position.x = x0 + 0.13 * Math.min(0.12, x);
    bar.rotation.z = 0.07 * y;
  };
  let shaking = false;
  const rattle = async (k = 1) => {
    if (shaking || !bar.visible) return;
    shaking = true;
    sfx.slide(0.12, 0.3 * k);
    void wait(0.16).then(() => (sfx.knock7(), sfx.clunk(0.4 * k)));
    await tween(0.6, (t) => {
      const a = k * Math.exp(-3.5 * t) * (1 - t);
      jog(-0.9 * a * Math.abs(Math.sin(t * 14)), 1.1 * a * Math.sin(t * 21));
    }, ease.linear);
    jog(0, 0);
    shaking = false;
  };
  env.stir = () => {
    if (barHere()) void wait(0.3).then(() => (barHere() ? rattle(0.7) : undefined));
  };
  /** 绕到背后去看它：碰的是哪一头，就从哪一侧绕，一路看得见它 */
  const around = async (egg: boolean) => {
    busy.on = true;
    await rattle();
    if (egg && rig.current.id !== 'ce7') {
      await rig.go('ce7', 1.0);
      void rattle(0.6);
      await wait(0.35);
    }
    await rig.go('houyao7', egg ? 1.0 : 1.6);
    busy.on = false;
    hud.say('一根细铜条横插在后腰的带扣上，把腰带别得紧紧的。', 4);
  };
  fig.barEnds.forEach((end, i) => {
    input.add(end, {
      name: '铜条的头', views: ['hall7'], cursor: 'grab', visibleAt: env.clear,
      enabled: () => barHere() && !env.behind(),
      onClick: () => void around(!i),
    });
    addGive(end, jog);
  });

  const loosen = async () => {
    state.set(got('chi7'));
    busy.on = true;
    sfx.slide(0.3, 0.8);
    // 出来的那根飞到手里
    const from = bar.position.clone();
    const to = from.clone().lerp(bar.parent!.worldToLocal(ctx.stage.camera.position.clone()), 0.35);
    void tween(0.45, (k) => {
      bar.position.lerpVectors(from, to, k);
      bar.scale.setScalar(1 - 0.8 * k);
    }, ease.in).then(() => {
      bar.visible = false;
      inv.add('chi7');
    });
    await wait(0.18);
    // 腰带一松，垮下来，带头甩两下
    sfx.strain(0.5);
    sfx.clunk(0.6);
    jolt(rig, 0.01, 0.2);
    const drop = tween(1.1, (k) => belt.set(k), ease.settle);
    if (waits()) void moves.slack();
    if (has(L7_FLAG.qun) || waits()) {
      if (!has(L7_FLAG.qun)) void skirt.spring();
      await drop;
      busy.on = false;
      return void hud.say('铜条一抽，腰带松了，往下一垮。', 3.5);
    }
    // 腰带不勒着了，正面的裙门自己弹出来：人从身侧绕过去看
    await wait(0.65);
    await toFront(skirt.spring);
    hud.say('腰带一松，正面的裙甲弹开了一条缝，红绸还牵着。', 4.5);
  };
  /** 从身侧绕到正面；走到身侧，裙门那儿响起来 */
  const toFront = async (door: () => Promise<void>) => {
    busy.on = true;
    if (env.behind() && rig.current.id !== 'ce7') await rig.go('ce7', 0.85);
    void door();
    await rig.go('yao7', 0.95);
    busy.on = false;
  };
  /** 腰带松了、裙门还只开着一条缝：后头没有要做的，该往正面去 */
  const frontNext = () => has(got('chi7')) && !has(L7_FLAG.qun) && !waits();

  // ---- 背板 ----
  let told = false;
  /** 它勾着背板的边，等人帮一把 */
  const waits = () => holding(has) && !has(L7_FLAG.bei);
  const shake = async (h: number) => {
    await tween(0.3, (k) => back.set(h * Math.abs(Math.sin(Math.PI * 2 * k)) * (1 - k)), ease.linear);
    back.set(0);
  };
  /** 帮它一把：腰带勒着，拽开一条宽缝又弹回去；松了，一口气拉到底 */
  const help = async () => {
    busy.on = true;
    const full = has(got('chi7'));
    if (on('gan7')) moves.stareAt(V(-1.2, 4.6, -1.4));
    if (!full) void tween(0.9, (k) => belt.set(0.12 * Math.abs(Math.sin(Math.PI * 2 * k)) * (1 - k)), ease.linear).then(() => belt.set(0));
    await moves.pullBack(full);
    moves.stareAt(null);
    if (full) {
      state.set(L7_FLAG.bei);
      hud.say('背板开了。它反着手拽住不放，里头挂着一副木肺。', 5);
    } else {
      state.set(L7_FLAG.feng);
      hud.say('拽开一条缝，又弹了回去。背板下沿的长舌，让腰带勒得死死的。', 4.5);
    }
    busy.on = false;
  };
  const knock = async () => {
    if (waits()) return void help();
    busy.on = true;
    sfx.knock7(!has(got('fei7')));
    await shake(0.012);
    busy.on = false;
    if (has(got('fei7'))) return hud.say('背板后头空了。', 2.5);
    hud.say(has(got('chi7')) ? '里头有东西晃了一下。背板从里面扣着，外头扳不开。' : '里头有东西晃了一下。背板从里面扣着，下沿的长舌还压在腰带底下。', 4);
  };
  input.add(back.hit, {
    name: '背板', views: ['bei7'],
    enabled: () => active() && !busy.on && !has(L7_FLAG.bei),
    onClick: () => void knock(),
  });
  // 拖背板：它拽着的时候跟着多开一点，没人拽的时候只磕一磕
  addGive(back.hit, (x, y) => {
    const v = Math.hypot(x, y);
    if (waits()) moves.tug(v);
    else back.set(0.008 * v);
  });
  // 勾着板边的那只手：点它、拖它，都是帮它一把。背板开了以后它拽着不放
  const arm = [pad(new THREE.SphereGeometry(0.3, 12, 8), fig.arms.R.hand, V(0, -0.17, 0)), pad(new THREE.CylinderGeometry(0.23, 0.2, 0.95, 10), fig.arms.R.fore, V(0, -0.42, 0)), pad(new THREE.CylinderGeometry(0.26, 0.24, 0.95, 10), fig.arms.R.hum, V(0, -0.5, 0))];
  for (const hit of arm) {
    input.add(hit, {
      name: '它的右手', views: ['bei7'],
      // 手里拿着扇子点它的手，是要递给它
      enabled: () => active() && !busy.on && holding(has) && ctx.inv.held !== 'shan7',
      onClick: () => {
        if (waits()) return void help();
        sfx.strain(0.4);
        hud.say('它拽得很稳，松不开手。', 2.6);
      },
    });
    addGive(hit, (x, y) => (waits() ? moves.tug(Math.hypot(x, y)) : moves.nudge('R', x, y)));
  }
  addPickup(env, fig.stash['肺'], 'fei7', {
    views: ['bei7'], pad: 0.06, when: () => has(L7_FLAG.bei) && !has(got('fei7')),
    onPick: () => {
      busy.on = true;
      void (async () => {
        await wait(0.6);
        await moves.closeBack();
        busy.on = false;
        hud.say(on('shan7') ? '它推上背板，顺手把扇子从领口抽了回来。' : '它把背板推上，手缩了回去。', 4);
      })();
    },
  });
  input.add(fig.beltHit, {
    name: '腰带', views: ['houyao7', 'yao7'], fallback: true,
    enabled: () => active() && !busy.on,
    onClick: () => {
      const o = has(got('chi7'));
      sfx.tick(0.6);
      void tween(0.5, (k) => belt.set(+o + 0.12 * Math.sin(Math.PI * 3 * k) * (1 - k)), ease.linear).then(() => belt.set(+o));
      if (!o) {
        // 腰带一动，别着它的铜条跟着磕一下，那一头在身侧直晃
        void rattle(0.8);
        return hud.say(env.behind() ? '腰带勒得很紧，带头让一根横插的铜条别着。' : '腰带勒得很紧。后头有什么跟着磕了一下，身侧露出来的那一头直晃。', 3.8);
      }
      if (env.behind() && frontNext()) return void toFront(skirt.clap).then(() => hud.say('腰带松垮垮的，一扯，正面的裙甲跟着一张一合。', 4));
      if (told) hud.say('腰带松垮垮地挂着。', 3.5);
      else ((told = true), hud.say('腰带松了，背板的长舌没东西压着了。', 3.5));
    },
  });
  addGive(fig.beltHit, (x, y) => belt.set(+has(got('chi7')) + 0.12 * (Math.abs(x) - y)));
  // 后头的裙甲：几片铆在一处，拽得颤，拽不开
  input.add(fig.tailHit, {
    name: '后裙甲', views: ['houyao7', 'bei7'], fallback: true, visibleAt: env.clear,
    enabled: () => active() && !busy.on && env.behind(),
    onClick: () => {
      sfx.knock7();
      void tween(0.5, (k) => fig.setRobe(0.05 * Math.abs(Math.sin(Math.PI * 3 * k)) * (1 - k)), ease.linear).then(() => fig.setRobe(0));
      if (frontNext()) return void toFront(skirt.clap).then(() => hud.say('后头几片铆在一处，拽不开。正面那一片跟着一张一合。', 4));
      env.stir();
      hud.say(has(got('chi7')) ? '后头几片裙甲铆在一处，拽不开。' : '后头几片裙甲铆在一处，拽不开。带扣上的铜条跟着磕了一下。', 3.5);
    },
  });
  addGive(fig.tailHit, (x, y) => fig.setRobe(0.07 * Math.min(1, Math.hypot(x, y))));

  return {
    settle() {
      const o = has(got('chi7'));
      bar.visible = !o;
      if (!o) pull(0);
      belt.set(o ? 1 : 0);
    },
  };
}
