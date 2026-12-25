import * as THREE from 'three';
import type { DragCtx, Interactable } from '../../engine/interact';
import { ease, jolt, tween, wait } from '../../engine/tween';
import { addGap, addRemark, alsoDrag, drags, firm, nearFirst, padBox, reach, sees, toScreen, tug, within, type Drag, type L4Env, type View4 } from './env4';
import { canTurn, fault, fixed, got, HITCH_NEAR, HITCH_PULL, HITCH_TURN, hookWords, L4_FLAG, notYet, slotsOf, steady, wrap } from './logic';

const HALF = Math.PI / 2;

export interface Turn {
  /** 松手以后还有一点惯性 */
  update(dt: number): void;
  readonly hover: boolean;
  readonly won: number;
  /** 点了一下车身：转得动就说怎么转，转不动就晃一下、说为什么 */
  tap(): void;
  /** 车尾吸正了，两头都亮着，等人放下牵杆 */
  readonly docked: boolean;
  /** 样样都好、也对正了：已经带人看过，等着放牵杆 */
  readonly called: boolean;
  /** 没人扳着，也不在滑 */
  readonly still: boolean;
  /** 走到两车当中，把车尾吸正 */
  dock(): Promise<void>;
  /** 读档：本来就吸正着 */
  settle(): void;
}

/**
 * 转指南车：按住车上哪儿都行，抓着的那一点跟着手指走，车在石盘上原地转。转不动的时候让一点点就顶住，说一句为什么。
 * 三根轴上都咬对了，车怎么转，木人的手都指着窗。都修好以后，一抓车镜头就到两车当中。车尾的铜钩离铜环越近，两头越亮；松手时差得不多，它自己轻轻吸正，牵杆就放得下来，这一样不等别的零件齐。
 */
export function setupTurn(env: L4Env, on: { tapBody: (d: DragCtx) => void; tapBox: (d: DragCtx) => void; nudge: (after: 'shou') => void }): Turn {
  const { ctx, car, drum, yard, now, has } = env;
  const { state, input, hud, sfx, inv, rig, stage } = ctx;
  const Y = new THREE.Vector3(0, 1, 0);

  let want = 0, vel = 0, sum = 0, swept = 0;
  let mode: 'rest' | 'drag' | 'free' = 'rest';
  let tooth = 0;
  let docked = false, called = false;

  const put = (t: number) => {
    sum += Math.abs(t - env.turn);
    // 装对了以后一共扳过多少：分几次扳也算
    swept = steady(slotsOf(has, now)) ? swept + Math.abs(t - env.turn) : 0;
    env.setTurn(t);
    if (docked && Math.abs(wrap(t - HITCH_TURN)) > 0.03) docked = called = false;
    const n = Math.round(t / 0.13);
    if (n !== tooth) {
      tooth = n;
      sfx.gear(0.5);
    }
    if (!has(L4_FLAG.ren) && swept > Math.PI / 4) void cheer();
  };
  let won = 0;
  /** 木人认准了：亮的是木人和车厢里那组齿轮。地上的圆环只留给「对正了」 */
  const glow = (k: number) => {
    won = k;
    car.train.glow(k);
    car.glowMan(k);
  };
  const cheer = async () => {
    state.set(L4_FLAG.ren);
    sfx.bell(659.3, 0.16, 0, 3);
    sfx.bell(987.8, 0.12, 0.18, 3);
    sfx.solve();
    hud.say(has(fixed('shou4')) ? '车怎么转，木人的手都指着窗。' : '车怎么转，木人的胳膊都朝着窗。', 5);
    await tween(0.7, glow, ease.out);
    await wait(1.2);
    await tween(1.6, (k) => glow(1 - k), ease.inOutSine);
  };

  /** 转不动的时候：晃一下，说为什么 */
  const blocked = () => {
    if (has(L4_FLAG.gua)) return env.sealed() ? '两辆车连着，锤坠着劲，车转不了身了。' : '后头挂着鼓车，车转不了身。牵杆提起来才松得开。';
    if (!has(fixed('xia4'))) return has(L4_FLAG.lun) || now.lunzi === 'near' ? '右轮还没有别牢，不敢使劲。' : '车歪着，右边的轴头搁在木楔上，转不动。';
    if (!has(got('chui4'))) return '两只轮子都齐了，车还是转不动。车厢里头「咯」的一声，有东西别着。';
    return '';
  };
  const shake = async () => {
    const t0 = env.turn;
    sfx.deny();
    await tween(0.34, (k) => env.setTurn(t0 + 0.02 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
    env.setTurn(t0);
  };
  const tap = () => {
    const w = blocked();
    if (w) void shake();
    else sfx.tick(0.6);
    hud.say(w || '按住车，往左、往右拖，它就在石盘上转。', 3.6);
  };
  /** 都修好了，只差对正 */
  const ripe = () => canTurn(has) && !notYet(has, now);
  /** 近处看车厢的时候只转得动一点：转多了，人就看不见里头了 */
  let lo = -Infinity, hi = Infinity;

  // ---- 抓着的那一点：车转到哪个角度，它在屏幕上离手指最近。每动一下都按眼下的镜头重新算，从上一刻的角度接着找，不跳
  const arm = new THREE.Vector3(), q = new THREE.Vector3();
  let from = 0;
  const press = new THREE.Vector2(), finger = new THREE.Vector2(), off = new THREE.Vector2(), seenAt = new THREE.Vector2();
  /** 这一下是从对正的地方外头转进来的 */
  let armed = false;
  let led = false;
  /** 抓着的那一点在车转到 t 时落在屏幕哪儿 */
  const spot = (t: number, r: DOMRect, out: THREE.Vector2) => {
    q.copy(arm).applyAxisAngle(Y, from - t).add(car.root.position).project(stage.camera);
    return out.set(((q.x + 1) / 2) * r.width, ((1 - q.y) / 2) * r.height);
  };
  /** 镜头动过：手指还在原处，抓着的那一点就从它眼下在的地方接着跟 */
  const rebase = () => {
    spot(want, stage.canvas.getBoundingClientRect(), seenAt);
    off.copy(seenAt).sub(finger);
  };
  const p1 = new THREE.Vector2(), goal = new THREE.Vector2();
  /** by：手指这一下走了多少。只往手指走的那一边转，绕过了车边也不许往回带 */
  const by = new THREE.Vector2();
  const chase = () => {
    const moved = by.length();
    if (moved < 0.01) return;
    const r = stage.canvas.getBoundingClientRect();
    goal.copy(finger).add(off);
    const far = (t: number) => spot(t, r, p1).distanceToSquared(goal);
    // 这一点在屏幕上绕的圈有多大；手走多少，它最多跟多少
    const px = (Math.hypot(arm.x, arm.z) * r.height) / 2 / Math.tan((stage.camera.fov * Math.PI) / 360) / stage.camera.position.distanceTo(car.root.position);
    let left = (2.4 * moved) / Math.max(50, px);
    const h = 0.012;
    let here = far(want);
    const dir = far(Math.min(hi, want + h)) < here ? 1 : far(Math.max(lo, want - h)) < here ? -1 : 0;
    spot(want, r, seenAt);
    while (dir && left > 0) {
      const t = Math.max(lo, Math.min(hi, want + dir * Math.min(h, left)));
      const e = far(t);
      if (e >= here || t === want || (p1.x - seenAt.x) * by.x + (p1.y - seenAt.y) * by.y < 0) break;
      seenAt.copy(p1);
      here = e;
      want = t;
      left -= h;
    }
  };
  const grab = (d: DragCtx) => {
    if (d.click) return;
    from = want = env.turn;
    [lo, hi] = env.at() === 'men4' && !ripe() ? [from - 0.5, from + 0.5] : [-Infinity, Infinity];
    sum = 0;
    led = false;
    armed = Math.abs(wrap(from - HITCH_TURN)) > HITCH_NEAR;
    // 铜钩的点区比钩大：抓着的是钩，不是点区的外皮
    const at = d.object === car.grabs[3] || d.object === car.hookWide ? d.ray.closestPointToPoint(car.hookAt(q), arm) : arm.copy(d.point);
    press.copy(toScreen(env, at));
    arm.sub(car.root.position);
    finger.copy(press);
    // 抓在转轴边上：同一个方位，当成抓在车沿上，不然手一抖就转半圈
    const l = Math.hypot(arm.x, arm.z), least = 0.42;
    if (l < least) {
      if (l < 0.03) [arm.x, arm.z] = [stage.camera.position.x - car.root.position.x, stage.camera.position.z - car.root.position.z];
      const m = least / Math.hypot(arm.x, arm.z);
      arm.x *= m;
      arm.z *= m;
    }
    rebase();
    mode = 'drag';
  };
  const drag = (d: DragCtx) => {
    if (mode !== 'drag') return;
    by.copy(finger);
    finger.set(press.x + d.totalDx, press.y + d.totalDy);
    by.subVectors(finger, by);
    chase();
    // 只差对正了：镜头到两车当中去，钩和环都看得清
    if (!led && ripe() && env.at() !== 'gou4' && Math.hypot(d.totalDx, d.totalDy) > 8 && !rig.busy) {
      led = true;
      void env.go('gou4', 0.8);
    }
  };
  const done = (d: DragCtx) => {
    if (mode !== 'drag') return;
    mode = d.click ? 'rest' : 'free';
    // 松手只再滑一小截，停在差不多撒手的地方
    vel = d.click ? 0 : THREE.MathUtils.clamp(vel, -1.7, 1.7);
  };
  /** 停稳了：存下，看看说点什么 */
  const stop = () => {
    mode = 'rest';
    vel = 0;
    now.turn = wrap(env.turn);
    env.save();
    if (docked) return env.setTurn((now.turn = HITCH_TURN));
    if (env.check()) return;
    const steadyNow = steady(slotsOf(has, now));
    // 差得不多：就地吸正，镜头不动。还缺着东西也一样，挂得上
    if (Math.abs(wrap(now.turn - HITCH_TURN)) < 0.02) return void env.act(() => snug(steadyNow || sum < 0.6));
    // 近处看着的那一处跟着车转走了：镜头也跟过去
    const at = env.at();
    if (sum > 0.05 && (at === 'men4' || at === 'lun4')) void env.go(at, 0.6);
    const slots = slotsOf(has, now);
    if (sum > 0.6 && !steady(slots)) {
      const f = fault(slots);
      return hud.say(f, 4.5);
    }
    // 正忙着对钩：说清楚偏在哪边
    if (sum > 0.2 && (at === 'gou4' || ripe())) hud.say(hookWords(now.turn), 4);
  };

  // ---- 对钩：离得越近，铜环、铜钩越亮；吸正了，地上的圆环也亮
  let near = 0, floor = 0, clock = 0, flash = 0;
  const lights = (dt: number) => {
    clock += dt;
    const live = env.active() && canTurn(has); // 挂上以后 canTurn 就不成立了，光自己退下去
    const o = Math.abs(wrap(env.turn - HITCH_TURN));
    const at = live && ((mode !== 'rest' && (o < 0.7 || ripe())) || docked || env.at() === 'gou4');
    const breath = 0.5 + 0.5 * Math.sin(clock * 3.2);
    const k = !at ? 0 : docked ? 0.75 + 0.25 * breath : 0.1 + 0.9 * Math.pow(1 - THREE.MathUtils.clamp((o - 0.15) / 1.35, 0, 1), 1.6);
    near += (k - near) * (1 - Math.exp(-dt * 9));
    // 只差放牵杆：地上的圆环一直亮着等；还缺着别的，亮一下就退
    flash = Math.max(0, flash - dt / 2.6);
    floor += ((live && docked ? (ripe() ? 0.62 + 0.2 * breath : 0.7 * Math.min(1, flash * 2)) : 0) - floor) * (1 - Math.exp(-dt * 7));
    drum.ringGlow(near < 0.01 ? 0 : near);
    car.hookGlow(near < 0.01 ? 0 : near);
    yard.discGlow.opacity = floor < 0.01 ? 0 : floor;
  };
  /** 就地吸正：「嗒」一声，铜钩正对着铜环 */
  const snug = async (say: boolean) => {
    docked = true;
    mode = 'rest';
    const t0 = env.turn, by = wrap(HITCH_TURN - t0);
    if (Math.abs(by) > 1e-4) await tween(0.26, (k) => env.setTurn(t0 + by * k), ease.in);
    now.turn = HITCH_TURN;
    env.setTurn(HITCH_TURN);
    env.save();
    sfx.latch();
    sfx.knock4(0.9, 620);
    sfx.bell(784, 0.1, 0.05, 2);
    jolt(rig, 0.006, 0.18);
    docked = true;
    flash = 1;
    if (say) hud.say('「嗒」，车尾的铜钩正对着铜环。牵杆在卡子里颤了一下。', 5);
    else hud.say(fault(slotsOf(has, now)), 4.5);
  };
  /** 只差挂上了：镜头也过去 */
  const dock = async () => {
    const was = docked;
    docked = called = true;
    mode = 'rest';
    if (env.at() !== 'gou4') await env.go('gou4', 1.1);
    if (was) return hud.say('车尾的铜钩正对着铜环。牵杆在卡子里颤了一下。', 5);
    await snug(true);
  };

  let hover = false;
  const spinIt: Drag = { onDragStart: grab, onDrag: drag, onDragEnd: done };
  let t0 = 0;
  const jam = tug(env, {
    line: () => {
      // 从镜头里看，车右转时朝着人的那一面往左走
      const c = car.root.position, eye = ctx.stage.camera.position;
      const n = new THREE.Vector3(eye.x - c.x, 0, eye.z - c.z).normalize();
      return [c.clone().addScaledVector(n, 0.4), n.clone().applyAxisAngle(Y, -HALF)];
    },
    set: (k) => env.setTurn(t0 + 0.035 * k),
    why: blocked,
    sound: () => (sfx.deny(), sfx.knock4(0.3, 200)),
  });
  env.haul.car = drags(() => {
    if (canTurn(has)) return spinIt;
    t0 = env.turn;
    return jam;
  });
  const holder = { cursor: 'grab', ...env.haul.car, onHover: (on: boolean) => (hover = on) } as const;
  const VIEWS: View4[] = ['yard4'];
  /** 车尾这一片几块点区叠着：眼睛看见的是箱子就说箱子，是横把、铜钩就说横把、铜钩 */
  const tapTail = (d: DragCtx, bar: boolean) => {
    const o = sees(d, car.root);
    if (reach(env, d, 14) || within(o, car.boxHit.parent!)) return on.tapBox(d);
    if (ripe() && env.at() !== 'gou4') return void env.go('gou4');
    sfx.tick(0.6);
    if (canTurn(has) && !bar) return hud.say(`车尾伸着一只铜钩。${docked ? '它正对着铜环。' : hookWords(env.turn)}`, 4.5);
    if (canTurn(has)) return tap();
    hud.say(has(L4_FLAG.gua) ? '铜钩上套着铜环，两辆车连着。' : bar ? '车尾的横把。等两只轮子都装牢了，扳着它车就转得动。' : '车尾伸着一只铜钩，钩口朝上，空着。', 4);
  };
  for (const h of [...car.grabs, car.hookWide])
    input.add(h, firm(env, {
      ...holder,
      name: h === car.grabs[2] ? '车尾的横把' : h === car.grabs[3] || h === car.hookWide ? '车尾的铜钩' : '车辕',
      views: VIEWS,
      // 放宽的那一圈会挡着底箱：只差对正的时候才有
      enabled: () => h !== car.hookWide || (canTurn(has) && (ripe() || Math.abs(wrap(env.turn - HITCH_TURN)) < 0.7) && (env.at() === 'gou4' || env.at() === 'yard4')),
      onClick: h === car.grabs[0] || h === car.grabs[1] ? tap : (d) => tapTail(d, h === car.grabs[2]),
    }));
  // 抓车身哪里都能扳
  for (const [size, at, fallback] of [
    [[1.6, 1.2, 0.1], [0, 1.45, -1.24], false],
    [[1.54, 1.79, 2.34], [0, 1.35, 0], true],
  ] as [[number, number, number], [number, number, number], boolean][])
    input.add(padBox(...size, at, car.body), firm(env, {
      ...holder,
      name: fallback ? '指南车' : '车厢后门',
      views: VIEWS,
      fallback,
      // 门还关着的时候，后面这一块归门管；凑近看车厢里头的时候也让开
      enabled: () => env.at() !== 'men4' && (fallback || has(L4_FLAG.men)),
      onClick: (d) => {
        const part = fallback ? null : reach(env, d);
        if (part) return part.onClick!(d);
        on.tapBody(d);
      },
    }));
  // 凑近看车厢里头：抓着架子也扳得动
  input.add(padBox(1.56, 1.95, 0.06, [0, 1.42, -0.5], car.body), firm(env, {
    ...holder,
    name: '车厢',
    views: ['men4'],
    fallback: true,
    onClick: () => {
      sfx.tick(0.5);
      hud.say('架子钉在车厢里，齿轮都挂在它上头。', 3);
    },
  }));
  car.wheelHits.forEach((h, i) => {
    // 右轮的点区在 wheel4 里已经登记过「靠着的轮子」：装上以后才归这里
    const pad = i ? h.clone() : h;
    if (i) {
      const near = h.clone();
      car.wheels[1].add(pad, near);
      addRemark(env, '右轮', ['lun4'], near, '右轮装牢了，车辖别在轴头的眼里。', () => has(fixed('xia4')));
      alsoDrag(near, env.haul.car);
    }
    input.add(pad, firm(env, {
      ...holder,
      name: '指南车的轮子',
      views: VIEWS,
      fallback: true,
      onClick: () => {
        if (env.at() !== 'lun4') return void env.go('lun4');
        tap();
      },
    }));
  });

  // ---- 木人：近处拖他，抖一下，说他跟着什么走；远处转得动车的时候，抓着他也是转车
  let man0 = 0;
  const manTug = tug(env, {
    line: () => {
      const e = stage.camera.position, c = car.figure.getWorldPosition(new THREE.Vector3());
      return [c, new THREE.Vector3(e.z - c.z, 0, c.x - e.x).normalize()];
    },
    set: (k) => (car.figure.rotation.y = man0 + 0.07 * k),
    why: () => (steady(slotsOf(has, now)) ? '木人跟着脚底下那根轴走，手掰不动他。轴在车厢里，和齿轮连着。' : '木人跟着脚底下那根轴走，手掰不动他。'),
    sound: () => sfx.knock4(0.3, 700),
  });
  const manDrag = drags(() => {
    if (canTurn(has) && env.at() !== 'ren4') return env.haul.car;
    man0 = car.figure.rotation.y;
    return manTug;
  });
  const manWide = padBox(1.15, 1.6, 0.9, [0, 0.78, 0.12], car.figure);
  (manWide.material as THREE.Material).side = THREE.DoubleSide;
  input.add(manWide, firm(env, { name: '木人', views: ['ren4'], cursor: 'grab', fallback: true, ...manDrag, onClick: (d) => (car.figureHit.userData.ia as Interactable).onClick?.(d) }));
  input.add(car.figureHit, firm(env, {
    ...holder,
    ...manDrag,
    name: '木人',
    views: ['yard4'],
    fallback: true,
    enabled: () => env.at() !== 'men4',
    onClick: () => {
      if (inv.held === 'shou4') return void (car.cuffHit.userData.ia as Interactable).onClick?.({} as DragCtx);
      if (env.at() !== 'ren4') return void env.go('ren4');
      sfx.knock4(0.3, 700);
      const s = slotsOf(has, now);
      const arm = has(fixed('shou4')) ? '手' : '胳膊';
      hud.say(!has(fixed('xia4')) ? `木人跟着车歪着，${has(fixed('shou4')) ? '手直直地伸着。' : '胳膊直直地伸着，袖口里没有手。'}` : !has(fixed('chi4')) ? '木人立在车顶上，车往哪边转，他就跟着往哪边转。' : steady(s) ? `木人的${arm}指着窗。` : `木人的${arm}跟着车转，指不准。`, 4);
    },
  }));
  addGap(env, {
    part: 'shou4',
    hit: car.cuffHit,
    views: ['ren4', 'yard4'],
    first: nearFirst(env, 'ren4', 'shou4', car.cuffHit),
    model: car.hand,
    glow: 0.8,
    miss: '木人伸着胳膊，袖口里没有手，只有一圈铜箍、一个圆榫眼。',
    fit: async () => {
      const at = car.hand.position.clone();
      car.hand.visible = true;
      await tween(0.6, (k) => car.hand.position.set(at.x, at.y, at.z + 0.2 * (1 - k)), ease.thud);
      car.hand.position.copy(at);
      sfx.knock4(0.8, 760);
      sfx.tick(0.8);
      const z = car.hand.rotation.z;
      await tween(0.5, (k) => (car.hand.rotation.z = z + 0.1 * Math.sin(k * Math.PI * 2) * (1 - k)), ease.linear);
      car.hand.rotation.z = z;
      hud.say('木手接上了，食指伸着。', 3.5);
      await wait(1.3);
      on.nudge('shou');
    },
  });
  alsoDrag(car.cuffHit, manDrag);

  return {
    get hover() {
      return hover;
    },
    get won() {
      return won;
    },
    tap,
    get docked() {
      return docked && !has(L4_FLAG.gua);
    },
    get called() {
      return called;
    },
    get still() {
      return mode === 'rest';
    },
    dock,
    settle() {
      docked = true;
      called = ripe();
      now.turn = HITCH_TURN;
      env.setTurn(HITCH_TURN);
    },
    update(dt) {
      lights(dt);
      if (mode === 'rest') return;
      const h = Math.min(dt, 1 / 30);
      if (mode === 'drag') {
        // 手没动、镜头动了：车不跟着镜头转
        const p = spot(want, stage.canvas.getBoundingClientRect(), p1);
        if (p.distanceTo(seenAt) > 0.4) rebase();
        const t = env.turn + (want - env.turn) * (1 - Math.exp(-h * 22));
        vel = (t - env.turn) / h;
        if (Math.abs(t - env.turn) > 1e-5) put(t);
        // 车尾快对正了：轻轻一吸，不用对准，也不用松手
        const o = Math.abs(wrap(env.turn - HITCH_TURN));
        if (o > HITCH_NEAR + 0.03) armed = true;
        if (armed && ripe() && o < HITCH_NEAR - 0.005) stop();
        return;
      }
      // 都修好了：快到地方时轻轻吸过去
      const e = wrap(env.turn - HITCH_TURN);
      const pull = canTurn(has) && Math.abs(e) < HITCH_PULL && env.at() !== 'men4';
      if (pull) vel += (-26 * e - 8 * vel) * h;
      else vel *= Math.exp(-h * 5.5);
      put(env.turn + vel * h);
      if (Math.abs(vel) < 0.04 && (!pull || Math.abs(e) < 0.012)) stop();
    },
  };
}
