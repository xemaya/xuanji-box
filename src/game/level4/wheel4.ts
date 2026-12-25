import * as THREE from 'three';
import type { DragCtx, Interactable } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { addGap, addPickup, alsoDrag, alsoTake, drags, facing, firm, fromAfar, onScreen, padBox, pulled, tug, yank, type Drag, type L4Env } from './env4';
import { canTurn, fixed, got, L4_FLAG } from './logic';
import type { WedgePart } from './wedge4';

/** car.setWheel 的量：靠着 0、立在轴头跟前 0.6、推到底 1 */
const NEAR = 0.6;
/** 销子插进眼口就站得住，还露着这么多没按下去 */
const MOUTH = 0.14;

/**
 * 指南车的右轮，三步都自己动手：
 *   靠在车旁 —点或拖→ 滚到轴头跟前 —按住往里推→ 顺着轴滑到底「咔」 —插上车辖、按到底→ 别牢了
 * 手里还没有车辖的时候，轮子推到底也待不住，自己慢慢滑出来，靠回轴头跟前。
 */
export function setupWheel(env: L4Env, wedge: WedgePart): void {
  const { ctx, car, drum, now, has } = env;
  const { state, input, hud, sfx, inv, rig } = ctx;

  const on = () => has(L4_FLAG.lun);
  /** 推进去几成 */
  let p = on() ? 1 : 0;
  const slide = (k: number) => {
    p = k;
    car.setWheel(NEAR + (1 - NEAR) * k);
  };
  {
    const up = on() || now.lunzi === 'near';
    if (up) slide(p);
    else car.setWheel(0);
    car.setTilt(up ? 0 : 1);
  }

  // =====================================================================
  //  一、滚到轴头跟前
  // =====================================================================
  const rollUp = () =>
    env.act(async () => {
      sfx.stone(0.5);
      sfx.roll4(0.9);
      void tween(0.75, (k) => car.setTilt(1 - 1.06 * k), ease.inOut);
      await tween(0.95, (k) => car.setWheel(NEAR * k, 0.03 * Math.sin(k * Math.PI)), ease.inOutSine);
      sfx.knock4(0.8, 220);
      jolt(rig, 0.006, 0.18);
      void tween(0.35, (k) => wedge.aside(k), ease.out);
      await tween(0.25, (k) => car.setTilt(-0.06 * (1 - k)), ease.thud);
      now.lunzi = 'near';
      env.save();
      hud.say('轮子滚到跟前，把车身顶平了，可还没有套进轴里。', 4);
    });

  // =====================================================================
  //  二、往里推
  // =====================================================================
  const axis = (): [THREE.Vector3, THREE.Vector3] => {
    car.body.updateWorldMatrix(true, false);
    const a = car.body.localToWorld(new THREE.Vector3(1.6, 1, 0)), b = car.body.localToWorld(new THREE.Vector3(1, 1, 0));
    return [a, b.sub(a).normalize()];
  };
  let grain = 0;
  const rub = (k: number) => {
    const n = Math.floor(k * 9);
    if (n !== grain) {
      grain = n;
      sfx.tick(0.35);
    }
    slide(k);
  };
  /** 推到底了 */
  const seated = () =>
    env.act(async () => {
      slide(1);
      sfx.clunk(1);
      sfx.latch();
      jolt(rig, 0.012, 0.22);
      await tween(0.2, (k) => car.setTilt(0.05 * Math.sin(k * Math.PI)), ease.linear);
      car.setTilt(0);
      if (has(got('xia4'))) {
        state.set(L4_FLAG.lun);
        return hud.say('轮子到底了。轴头上露出一个扁眼，空着。', 4);
      }
      await wait(0.55);
      sfx.slide(1.3, 0.5);
      hud.say('没有东西别住，轮子又顺着轴滑出来了。轴头上有一个扁眼，空着。', 5.5);
      await tween(1.5, (k) => slide(1 - k), ease.inOutSine);
      sfx.knock4(0.5, 200);
    });
  let g = new THREE.Vector2(), p0 = 0, live = false;
  const push: Drag = {
    onDragStart: (d) => {
      live = !d.click;
      p0 = p;
      g = onScreen(env, ...axis());
    },
    onDrag: (d) => {
      if (!live) return;
      // 沉：手走得比轮子多
      rub(clamp(p0 + pulled(d, g) / 130, 0, 1));
      if (p >= 0.985) {
        live = false;
        void seated();
      }
    },
    onDragEnd: (d) => {
      if (!live || d.click) return;
      live = false;
      // 半道上松手：自己慢慢退出来
      const a = p;
      if (a > 0.02) void env.act(() => tween(0.3 + 0.7 * a, (k) => slide(a * (1 - k)), ease.inOutSine));
    },
  };
  /** 点一下：替你推到底 */
  const shove = () =>
    env.act(async () => {
      const a = p;
      sfx.slide(0.5, 0.6);
      await tween(0.75, (k) => slide(a + (1 - a) * k), ease.in);
      void seated();
    });
  const loose = tug(env, {
    line: axis,
    set: (k) => slide(1 - 0.09 * clamp(-k, 0, 1)),
    why: () => (now.kou ? '' : '轮子套在轴上了，往外一拉还会动。轴头上那个扁眼空着。'),
    sound: () => sfx.tick(0.6),
  });

  // =====================================================================
  //  三、车辖：插进眼口，按到底
  // =====================================================================
  car.setPin(MOUTH);
  let q = now.kou ? MOUTH : 0;
  const press = (k: number) => {
    q = k;
    car.setPin(k);
  };
  const place = () => {
    if (!inv.use('xia4')) return;
    void env.act(async () => {
      now.kou = true;
      env.save();
      car.pin.visible = true;
      await tween(0.45, (k) => press(-0.7 + (0.7 + MOUTH) * k), ease.in);
      sfx.pin(0.6);
      hud.say('车辖立在眼口上，露着一大截。', 3);
    });
  };
  const home = () =>
    env.act(async () => {
      press(1);
      now.kou = false;
      now.wedge = 'loose';
      state.set(fixed('xia4'));
      env.save();
      sfx.pin(1);
      sfx.latch();
      jolt(rig, 0.012, 0.22);
      await wait(0.15);
      await wedge.loosen();
      hud.say('右轮上牢了。垫在底下的木楔松了出来。', 5);
      if (canTurn(has)) {
        const t0 = env.turn;
        await tween(0.8, (k) => env.setTurn(t0 + 0.05 * Math.sin(k * Math.PI * 2) * (1 - k)), ease.linear);
        env.setTurn(t0);
      }
    });
  let q0 = 0, down = false, told = false;
  const sink: Drag = {
    onDragStart: (d) => {
      down = !d.click;
      told = false;
      q0 = q;
    },
    onDrag: (d) => {
      if (!down) return;
      if (!told && d.totalDy < 14 && Math.hypot(d.totalDx, d.totalDy) > 30) {
        // 往旁边、往上带：带不出来
        told = true;
        sfx.tick(0.6);
        hud.say('车辖立在眼口上，还露着一大截，没有到底。', 3.6);
      }
      const k = clamp(q0 + d.totalDy / 95, MOUTH, 1);
      if (Math.floor(k * 7) !== Math.floor(q * 7)) sfx.tick(0.5);
      press(k);
      if (k >= 0.985) {
        down = false;
        void home();
      }
    },
    onDragEnd: () => (down = false),
  };
  const pressDown = () =>
    env.act(async () => {
      const a = q;
      await tween(0.4, (k) => press(a + (1 - a) * k), ease.in);
      void home();
    });

  // =====================================================================
  //  点哪儿、拖哪儿
  // =====================================================================
  /** 点轮子、点轴头，都是接着做下一步 */
  const step = () => {
    if (env.at() !== 'lun4') void env.go('lun4');
    if (on()) return now.kou ? void pressDown() : void 0;
    if (inv.held === 'xia4') {
      sfx.tick(0.6);
      return hud.say('轮子还没套上去，销子插进去也别不住什么。', 3.6);
    }
    if (now.lunzi === 'near') void shove();
    else void rollUp();
  };
  const roll = yank({
    px: 34,
    go: () => {
      if (env.at() !== 'lun4') void env.go('lun4');
      void rollUp();
    },
  });
  const work = drags(() => (has(fixed('xia4')) ? env.haul.car : on() ? (now.kou ? sink : loose) : now.lunzi === 'near' ? push : roll));

  /** 总览里点了轴头：先凑近。手里拿着车辖、轮子也套好了，凑近就插上 */
  const fromYard = () => {
    if (env.at() === 'lun4') return false;
    void env.go('lun4').then(() => {
      if (inv.held === 'xia4' && on() && !now.kou && !input.locked && env.idle()) place();
    });
    return true;
  };
  addGap(env, {
    part: 'xia4',
    hit: car.axleHit,
    views: ['yard4'],
    model: car.pin,
    glow: 0.7,
    miss: '轴头上有一个扁扁的眼，上下穿通，空着。',
    first: () => {
      if (fromYard()) return true;
      if (on() && !now.kou) {
        if (inv.held !== 'xia4') return false;
        place();
        return true;
      }
      step();
      return true;
    },
    fit: async () => undefined, // 插、按都在上头自己做
  });
  alsoDrag(car.axleHit, work);
  car.pin.visible = has(fixed('xia4')) || now.kou;
  press(has(fixed('xia4')) ? 1 : MOUTH);

  // 靠着的、立在轴头跟前的、还没别牢的轮子
  input.add(car.wheelHits[1], firm(env, {
    name: '卸下来的轮子',
    views: ['yard4'],
    cursor: 'grab',
    enabled: () => !has(fixed('xia4')),
    ...work,
    onClick: (d: DragCtx) => {
      // 销子要点在轴头上，点轮子心也算
      if (on()) return (car.axleHit.userData.ia as Interactable).onClick?.(d);
      step();
    },
  }));
  // 插在眼口上的车辖
  const pinHit = padBox(0.34, 0.62, 0.34, [0, -0.02, 0], car.pin);
  (pinHit.material as THREE.Material).side = THREE.DoubleSide;
  input.add(pinHit, firm(env, {
    name: '眼口上的车辖',
    views: ['yard4'],
    cursor: 'grab',
    enabled: () => now.kou && !has(fixed('xia4')),
    ...sink,
    onClick: () => step(),
  }));

  addPickup(env, drum.pin, 'xia4', { views: ['wei4'], pad: 0.07, when: () => has(L4_FLAG.wei) });
  alsoTake(drum.pin);
  fromAfar(env, drum.pin, '车辖', 'wei4', () => has(L4_FLAG.wei) && !has(got('xia4')), facing(env, drum.body, new THREE.Vector3(0, 0.8, -0.95), new THREE.Vector3(0, 0, -1)));
}
