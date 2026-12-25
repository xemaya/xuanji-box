import * as THREE from 'three';
import type { DragCtx, Interactable } from '../../engine/interact';
import { clamp, ease, tween, wait } from '../../engine/tween';
import { addGap, alsoDrag, drags, facing, firm, nearFirst, onScreen, padBox, pulled, seen, toScreen, tug, type Drag, type L4Env, type View4 } from './env4';
import { DISC_AT } from './drum4';
import { canRoll, creep, discAt, DISC_RATE, fixed, foreAt, got, homeAt, L4_FLAG, PARK, ROLL, strikes, SURGE, TOW_SLIP, XIE } from './logic';
import { CELL } from './station4';

export interface Roll {
  /** 离挂车的地方多远（格），往前为正 */
  readonly s: number;
  /** 人正按着车身推：抓着的那一点贴着手，镜头先别跟 */
  readonly held: boolean;
  /** 人推着、或者松手以后还在滚 */
  readonly moving: boolean;
  put(s: number, speed?: number): void;
  /** 自己滚到 s 停下（塞木楔以前，靠到挂车的地方） */
  to(s: number): Promise<void>;
  /** 摇锤：从停着的地方被绳子拽着往前溜，锤升到 k 时溜了多少 */
  lean(k: number): void;
  /** 锤落下来，车往前窜一截，再滚回去 */
  surge(fall: (k: number) => void): Promise<void>;
  /** 锤再升到 k，车就要溜到敲响头一声鼓的地方了 */
  nears(k: number): boolean;
  /** 眼下锤一落，车窜出去会敲响头一声鼓 */
  readonly loud: boolean;
  /** 豁口在这一推里路过横木、门弹开了：带一眼 */
  showTail(pause?: number): Promise<void>;
  update(dt: number): void;
}

/**
 * 滚鼓车：按住车往旁边拖，手往屏幕哪边走，车就往哪边滚，贴着手；松手就停在那儿。
 * 一路上鼓响、小门弹开，手里都不松；真挡住它的只有两头的石头和指南车的车辕，撞上了车身一顿、腾起一点土。看铜珠、看小门，等松了手再去。
 * 轮子、凸轮、立杆、木偶的胳膊、车尾的铜圆盘一起动，手停它停。
 * 木偶手里有槌，胳膊落下来鼓就响；铜圆盘的豁口一从横木跟前经过，横木弹进去，尾箱就开了：哪头推、推多快、只是路过，都算。
 */
export function setupRoll(env: L4Env, chock: (d?: DragCtx) => boolean): Roll {
  const { ctx, drum, now, has } = env;
  const { state, hud, sfx, inv } = ctx;
  let s = now.s, v = 0, want = s, home = s;
  let mode: 'rest' | 'drag' | 'stop' | 'back' | 'shove' = 'rest';
  let grain = 0;
  let empty = false;
  let ring: Promise<void> = Promise.resolve();
  /** 头一声鼓还没敲过，槌已经在他手里 */
  const mute = () => has(fixed('chui4')) && !has(L4_FLAG.zhu);
  /** 从 a 走到 b，会不会敲响头一声鼓 */
  const rings = (a: number, b: number) => {
    if (!mute()) return false;
    for (let i = 1; i <= 40; i++) if (strikes(a + ((b - a) * i) / 40) !== strikes(a)) return true;
    return false;
  };
  /** 小门是路过的时候弹开的，还没带人去看 */
  let popped = false;
  /** 横木弹进豁口、绊了车一下：这么久以内车不动，手里觉得出「咯噔」 */
  let snag = 0;

  const strike = (speed: number) => {
    const vol = clamp(0.35 + speed * 0.28, 0.35, 1);
    if (!has(fixed('chui4'))) {
      empty = true;
      return sfx.tick(0.35);
    }
    const loud = mute();
    sfx.drum(loud ? 1 : vol);
    drum.thump(loud ? 2.4 : 0.6 + 0.6 * vol);
    // 滚回来又响一声，头一声那边还没看完：两边都等
    ring = Promise.all([ring, env.boom('stick')]).then(() => undefined);
  };
  const put = (x: number, speed = Math.abs(v)) => {
    const n = strikes(x) !== strikes(s);
    s = x;
    // 两辆车连着：一起走
    if (has(L4_FLAG.gua)) env.tow(x);
    else env.setDrum({ ...PARK, x: PARK.x + x }, x);
    if (n) strike(speed);
    const g = Math.floor(x / 0.17);
    if (g !== grain) {
      grain = g;
      sfx.roll4(clamp(0.12 + speed * 0.12, 0.12, 0.5));
    }
    // 手推、摇锤溜车、被顶着走：豁口只要从横木跟前经过，就弹开
    if (!has(L4_FLAG.wei) && Math.abs(discAt(x)) < 0.12) {
      popped = true;
      snag = 0.09;
      state.set(L4_FLAG.wei);
      sfx.latch();
      sfx.knock4(0.9, 620);
      void tween(0.7, (k) => drum.setTail(k), ease.outBack);
    }
  };
  const rest = () => {
    mode = 'rest';
    v = 0;
    want = s;
    now.s = s;
    env.save();
  };
  const told0 = '豁口转到跟前，横木弹了进去，小门开了。';
  /** 路过的时候弹开的：车停稳了，带一眼 */
  const showTail = async (pause = 0) => {
    if (!popped) return;
    popped = false;
    await wait(pause);
    // 本来就看着车尾：门是在眼前开的，说一句就行
    if (env.at() === 'wei4') return hud.say(told0, 5);
    await env.peek('wei4', async () => {
      hud.say(told0, 5);
      await wait(1.5);
    }, 0.8);
  };
  /** 手推着车从眼下走到 x：一小步一小步来，拖得再快，鼓和豁口也一处不漏 */
  const walk = (x: number) => {
    const a = s, n = Math.max(1, Math.ceil(Math.abs(x - a) / 0.03));
    for (let i = 1; i <= n && !snag; i++) put(a + ((x - a) * i) / n);
  };
  drum.setTail(has(L4_FLAG.wei) && !env.sealed() ? 1 : 0);

  /** 往前最多到哪：指南车的车辕朝着这边时要让开它；两辆车连着，一起只溜得出去一小截 */
  const fore = () => (has(L4_FLAG.gua) ? TOW_SLIP : foreAt(env.turn));

  // =====================================================================
  //  推
  // =====================================================================
  const org = new THREE.Vector3(), q = new THREE.Vector3();
  const east = new THREE.Vector3(1, 0, 0);
  let s0 = 0, tipped = 0;
  /** 这一把里顶上过的是哪一头；离开一截再顶上，再顿一下 */
  let against = 0, told = 0;
  let pushing = false;
  /** 推到头了：车身一顿、脚边腾起土。接着使劲，说一句是什么挡着 */
  const ends = (dir: number, over: number, speed: number) => {
    if (dir && dir !== against) {
      against = dir;
      env.bump(dir as 1 | -1, clamp(0.55 + speed * 0.12, 0.55, 1));
    }
    if (!dir) return void (Math.abs(s - (against > 0 ? fore() : -ROLL.back)) > 0.06 && (against = 0));
    if (told === dir || over < 16) return;
    told = dir;
    hud.say(dir < 0 ? '轮子顶着场边的石沿了，再往后推不动。' : fore() < ROLL.fore - 0.01 ? '指南车的车辕横在前头，鼓车过不去。' : '轮子顶着沟里那道石坎，手推不过去。', 3.6);
  };
  let g = new THREE.Vector2();
  /** 手比车多走了多少像素 */
  let over = 0;
  /** 抓着的那一点跟着车走到 w 时，在屏幕上走了多远（顺着它走的方向量） */
  const seenAt = (w: number, o: THREE.Vector2) => {
    const p = toScreen(env, q.copy(org).addScaledVector(east, (w - s0) * CELL)).sub(o);
    return p.dot(g) / g.length();
  };
  const push: Drag = {
    onDragStart: (d) => {
      if (d.click) return;
      org.copy(d.point);
      s0 = s;
      want = s;
      g = onScreen(env, org, east);
      mode = 'drag';
      told = against = 0;
      pushing = true;
    },
    onDrag: (d) => {
      if (mode !== 'drag') return;
      // 镜头转去看别的了：手里这一下到此为止
      if (ctx.rig.busy) return void ((mode = 'stop'), (want = s));
      const a = pulled(d, g);
      let lo: number = -ROLL.back, hi = fore();
      const [lo0, hi0] = [lo, hi];
      if (g.length() < 60) want = clamp(s0 + (a / 60) * 0.4, lo, hi); // 几乎正冲着镜头：看不出远近，按左右给个匀的
      else {
        // 屏幕上贴着手：找出车滚到哪，抓着的那一点正好在指头底下
        const o = toScreen(env, org);
        for (let i = 0; i < 18; i++) {
          const m = (lo + hi) / 2;
          if (seenAt(m, o) < a) lo = m;
          else hi = m;
        }
        want = (lo + hi) / 2;
        // 手还在往外走，车已经到头
        over = want < lo0 + 0.01 ? seenAt(lo0, o) - a : want > hi0 - 0.01 ? a - seenAt(hi0, o) : 0;
      }
    },
    onDragEnd: (d) => {
      pushing = false;
      if (mode !== 'drag') return;
      mode = 'stop';
      over = 0;
      if (!d.click && empty && tipped < 2) {
        tipped++;
        hud.say('车轮一转，小木偶的胳膊就一起一落。可他手里是空的，什么也没敲着。', 5);
      }
      empty = false;
      // 近处看着，车推到画面边上去了：镜头跟过去（车尾那儿一路跟着，不用）
      if (env.at() !== 'yard4' && env.at() !== 'wei4') {
        const x = toScreen(env, drum.root.position).x / ctx.stage.canvas.getBoundingClientRect().width;
        if (x < 0.2 || x > 0.8) void ring.then(() => wait(0.25)).then(() => {
          if (env.idle() && !ctx.input.dragging && env.at() !== 'yard4') void env.go(env.at() as View4, 0.9);
        });
      }
    },
  };

  // 抓着铜圆盘拖：抓着盘上哪一点，那一点跟着手指走，车跟着盘滚。每动一下从眼下的位置接着找，只往手指走的那一边去，不跳、不回头
  const grip = { r: 0, a: 0, s: 0 };
  const finger = new THREE.Vector2(), off = new THREE.Vector2(), by = new THREE.Vector2(), goal = new THREE.Vector2();
  const p0 = new THREE.Vector2(), p1 = new THREE.Vector2(), r0 = new THREE.Vector2(), r1 = new THREE.Vector2();
  const eye = new THREE.Vector3();
  /** 车滚到 w 时抓着的那一点落在屏幕哪儿。turnOnly：只算盘转的那一份（镜头跟着车走的时候，看见的就是这一份） */
  const spot = (w: number, turnOnly: boolean, out: THREE.Vector2) => {
    const a = grip.a - (w - grip.s) * DISC_RATE;
    drum.body.localToWorld(q.set(DISC_AT.x + Math.cos(a) * grip.r, DISC_AT.y + Math.sin(a) * grip.r, DISC_AT.z));
    if (!turnOnly) q.x += (w - s) * CELL;
    return out.copy(toScreen(env, q));
  };
  const rides = () => env.at() === 'wei4';
  const rebase = () => off.copy(spot(want, rides(), p0)).sub(finger);
  const dial: Drag = {
    onDragStart: (d) => {
      if (d.click) return;
      drum.root.updateWorldMatrix(true, true);
      const p = drum.body.worldToLocal(q.copy(d.point)).sub(DISC_AT);
      // 抓在盘心边上：同一个方位，当成抓在外头一点，手一抖不至于转半圈
      Object.assign(grip, { r: clamp(Math.hypot(p.x, p.y), 0.26, 0.5), a: Math.atan2(p.y, p.x), s });
      want = s;
      finger.set(0, 0);
      rebase();
      eye.copy(ctx.rig.target);
      mode = 'drag';
      told = against = 0;
    },
    onDrag: (d) => {
      if (mode !== 'drag') return;
      if (ctx.rig.busy) return void ((mode = 'stop'), (want = s));
      drum.root.updateWorldMatrix(true, true);
      if (eye.distanceToSquared(ctx.rig.target) > 1e-6) {
        eye.copy(ctx.rig.target);
        rebase();
      }
      by.set(d.totalDx - finger.x, d.totalDy - finger.y);
      finger.set(d.totalDx, d.totalDy);
      const moved = by.length();
      if (moved < 0.01) return;
      goal.copy(finger).add(off);
      const ride = rides(), lo = -ROLL.back, hi = fore();
      const far = (w: number, out: THREE.Vector2) => spot(w, ride, out).distanceToSquared(goal);
      // 屏幕上盘转一弧度那一点走多少像素；手走多少，它最多跟多少
      const { canvas, camera } = ctx.stage;
      const px = (grip.r * CELL * canvas.clientHeight) / 2 / Math.tan((camera.fov * Math.PI) / 360) / camera.position.distanceTo(drum.root.position);
      let left = (2.4 * moved) / Math.max(24, px) / DISC_RATE;
      const h = 0.003;
      let here = far(want, p0);
      const dir = far(Math.min(hi, want + h), p1) < here ? 1 : far(Math.max(lo, want - h), p1) < here ? -1 : 0;
      spot(want, false, r0);
      while (dir && left > 0) {
        const w = clamp(want + dir * Math.min(h, left), lo, hi);
        const e = far(w, p1);
        spot(w, false, r1);
        if (e >= here || w === want || (p1.x - p0.x) * by.x + (p1.y - p0.y) * by.y < 0 || (r1.x - r0.x) * by.x + (r1.y - r0.y) * by.y < 0) break;
        p0.copy(p1);
        r0.copy(r1);
        here = e;
        want = w;
        left -= h;
      }
      over = want <= lo || want >= hi ? Math.sqrt(here) - 14 : 0;
    },
    onDragEnd: (d) => {
      const was = mode;
      push.onDragEnd!(d);
      // 豁口差一点没转到：横木在边上蹭一下，说一声
      if (was === 'drag' && !d.click && !has(L4_FLAG.wei) && Math.abs(discAt(want)) < 0.7) {
        sfx.knock4(0.35, 520);
        hud.say('豁口快转到横木跟前了，还差一点。', 3.6);
      }
    },
  };
  const why = () => (now.wedge === 'drum' ? '轮子前头塞着木楔，推不动。' : '两辆车连着，单推这一辆推不动。');
  /** 推不动：让一点点就顶住 */
  const stuck = tug(env, {
    line: () => [drum.root.position, east],
    set: (k) => {
      const x = s + 0.045 * k;
      if (has(L4_FLAG.gua)) env.tow(x);
      else env.setDrum({ ...PARK, x: PARK.x + x }, x);
    },
    why,
    sound: () => sfx.knock4(0.4, 240),
  });
  env.haul.cart = drags(() => (canRoll(has, now) ? push : stuck));
  const spin = drags(() => (canRoll(has, now) ? dial : stuck));
  /** 车上的一处：拖它就是推车，点它各有各的话 */
  const roller = (hit: THREE.Object3D, o: Interactable) => ctx.input.add(hit, firm(env, { cursor: 'grab', ...env.haul.cart, ...o }));

  /** 点中的是哪一块，就去看哪一块 */
  const near = (d: DragCtx): View4 => {
    const p = drum.body.worldToLocal(d.point.clone());
    if (p.y > 2.75) return 'gu4';
    if (p.z < -0.62) return 'wei4';
    return p.z > 0.86 && p.y < 1.7 ? 'gou4' : 'jing4';
  };
  const tap = (d: DragCtx) => {
    if (chock(d)) return;
    const to = near(d);
    // 手里拿着鼓槌点他身上哪儿都算递给他
    if (to === 'gu4' && inv.held === 'chui4') return void (drum.fistHit.userData.ia as Interactable).onClick?.(d);
    if (env.at() !== to) return void env.go(to);
    sfx.tick(0.6);
    // 锤井这一片：说的是锤，不是轮子
    const p = drum.body.worldToLocal(d.point.clone());
    if (to === 'jing4' && p.y > 1.45 && p.z < 0.1 && !env.sealed()) return hud.say(well(), 4);
    hud.say(now.wedge === 'drum' ? '轮子前头塞着木楔。' : has(L4_FLAG.gua) ? why() : '车没有卡住，前后都滚得动。', 3);
  };
  const well = () =>
    has(got('shou4')) ? '锤井里吊着一只铜锤，绳子绕着摇柄的那根轴。' : now.lift > 0 ? '铜锤吊在半空，底下的红布上露着一只木手。' : '铜锤坐在井底，压着一只木手。绳子绕着摇柄的那根轴。';
  const low = padBox(1.75, 1.35, 2.2, [0, 0.76, 0], drum.body);
  (low.material as THREE.Material).side = THREE.DoubleSide;
  for (const h of drum.wheelHits) roller(h, { name: '鼓车的轮子', views: ['yard4'], fallback: true, onClick: tap });
  roller(low, { name: '鼓车的轮子', views: ['yard4'], fallback: true, onClick: tap });
  // 手里拿着木楔：轮子前头那一片地、那道沟都算，不用正好点在轮子上。从车停着的地方一直到塞楔的地方
  const ahead = padBox(4.1, 0.62, 2.5, [0, 0.12, drum.chock.z + 0.95], drum.body);
  (ahead.material as THREE.Material).side = THREE.DoubleSide;
  ctx.input.add(ahead, firm(env, { name: '鼓车轮前的地上', views: ['yard4'], cursor: 'pointer', fallback: true, enabled: () => inv.held === XIE && now.wedge === 'hand', ...env.haul.cart, onClick: (d) => void chock(d) }));
  roller(drum.hit, { name: '鼓车', views: ['yard4'], fallback: true, onClick: tap });
  roller(padBox(1.6, 1.4, 2.1, [0, 3.9, 0], drum.body), { name: '鼓车', views: ['yard4'], fallback: true, onClick: tap });

  // =====================================================================
  //  车尾：小门、铜圆盘
  // =====================================================================
  const back = new THREE.Vector3(0, 0, -1);
  const seeTail = facing(env, drum.body, new THREE.Vector3(0, 1, -0.95), back);
  const west = new THREE.Vector3(-1, 0, 0);
  const locked = '一根横木闩着门。横木的头顶着铜圆盘的边，退不开。';
  ctx.input.add(drum.tailHit, firm(env, seen({
    name: '尾箱的小门',
    views: ['yard4'],
    cursor: 'grab',
    enabled: () => !has(L4_FLAG.wei),
    ...tug(env, { line: () => [drum.tailHit.getWorldPosition(new THREE.Vector3()), west], set: (k) => drum.setTail(0.016 * Math.abs(k)), why: () => locked }),
    onClick: () => {
      if (env.at() !== 'wei4') return void env.go('wei4');
      sfx.deny();
      void tween(0.3, (k) => drum.setTail(0.016 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k)), ease.linear);
      hud.say(locked, 4);
    },
  }, seeTail)));
  roller(drum.discHit, {
    name: '铜圆盘',
    views: ['yard4'],
    ...spin,
    onClick: () => {
      if (env.at() !== 'wei4') return void env.go('wei4');
      sfx.tick();
      hud.say(has(L4_FLAG.wei) ? '铜圆盘连着车轮。盘边上有一个豁口。' : '横木的头顶着铜圆盘的边。盘边上有一个豁口。盘连着车轮，车一滚它就转。', 5);
    },
  });

  // 盘边上咬着的那只小齿轮：点它、拖它，都晃一下，说它连着什么
  const small = '小齿轮装在车轮的轴上，咬着铜圆盘。车轮转，圆盘才转。';
  ctx.input.add(drum.pinionHit, firm(env, seen({
    name: '车尾的小齿轮',
    views: ['yard4'],
    cursor: 'grab',
    ...tug(env, { line: () => [drum.pinionHit.getWorldPosition(new THREE.Vector3()), west], set: (k) => drum.setRoll(s + 0.02 * k), why: () => small, sound: () => sfx.gear(0.5) }),
    onClick: () => {
      if (env.at() !== 'wei4') return void env.go('wei4');
      sfx.gear(0.5);
      void tween(0.4, (k) => drum.setRoll(s + 0.02 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
      hud.say(small, 4);
    },
  }, seeTail)));

  // =====================================================================
  //  小木偶、鼓
  // =====================================================================
  const mallet = drum.puppet.mallet;
  addGap(env, {
    part: 'chui4',
    hit: drum.fistHit,
    views: ['gu4', 'yard4'],
    first: nearFirst(env, 'gu4', 'chui4', drum.fistHit),
    model: mallet,
    glow: 0.6,
    miss: '小木偶举着胳膊，拳头是空的，当中有一个圆眼。',
    fit: async () => {
      const at = mallet.position.clone();
      mallet.visible = true;
      await tween(0.5, (k) => mallet.position.set(at.x, at.y, at.z + 0.34 * (1 - k)), ease.thud);
      mallet.position.copy(at);
      sfx.knock4(1, 520);
      // 胳膊一沉，又举起来
      await tween(0.7, (k) => drum.puppet.setArm(1 - 0.2 * Math.sin(k * Math.PI)), ease.inOutSine);
      drum.setRoll(s);
      hud.say('小木偶攥住了鼓槌。', 3.5);
    },
  });
  alsoDrag(drum.fistHit, env.haul.cart);
  roller(drum.drumHit, {
    name: '鼓',
    views: ['yard4'],
    onClick: (d) => {
      if (env.at() === 'yard4' || env.at() !== 'gu4') return tap(d);
      if (inv.held === 'chui4') {
        sfx.tick(0.6);
        return hud.say('这根槌的柄，正合小木偶的拳头。', 3.6);
      }
      sfx.pat(1);
      drum.thump(0.45);
      void env.boom('hand');
    },
  });
  roller(padBox(0.42, 1.0, 0.4, [0, 0.5, 0], drum.puppet.root), {
    name: '小木偶',
    views: ['gu4'],
    onClick: () => {
      sfx.tick(0.5);
      hud.say(has(fixed('chui4')) ? '小木偶举着鼓槌。他的胳膊连着一根铜丝，铜丝连着车轮。' : '小木偶举着空拳头。他的胳膊连着一根铜丝，铜丝连着车轮。', 4.5);
    },
  });

  return {
    get s() {
      return s;
    },
    get held() {
      return pushing;
    },
    showTail,
    get moving() {
      return mode === 'drag' || mode === 'stop';
    },
    put,
    async to(x) {
      mode = 'rest';
      const a = s;
      const roll = async () => {
        if (Math.abs(x - a) > 1e-3) await tween(clamp(Math.abs(x - a) * 0.75, 0.25, 1.1), (k) => put(a + (x - a) * k, 0.4), ease.inOutSine);
        put(x, 0);
        rest();
        await ring; // 路上鼓响了：先看完铜珠那边
      };
      await (rings(a, x) ? env.peek('gu4', roll, 0.7) : roll());
      await showTail();
    },
    get loud() {
      const from = mode === 'back' ? home : s;
      return rings(s, Math.min(from + SURGE, fore()));
    },
    nears(k) {
      const from = mode === 'back' ? home : s;
      return rings(from, creep(Math.min(1, k + 0.03), from, fore()));
    },
    lean(k) {
      if (mode !== 'back') {
        home = s;
        mode = 'back';
      }
      put(creep(k, home, fore()), 0.4);
    },
    async surge(fall) {
      if (mode !== 'back') home = s;
      mode = 'rest';
      const lim = fore(), from = s, top = Math.min(home + SURGE, lim);
      const slow = rings(from, top);
      const run = async () => {
        sfx.stone(0.5);
        let last = from;
        // 头一声鼓：放慢一点，看得清车一溜、槌落下、鼓面一震
        await tween(slow ? 0.95 : 0.6, (k) => {
          fall(k);
          const x = from + (top - from) * k;
          put(x, Math.abs(x - last) * 30);
          last = x;
        }, ease.out);
        await wait(0.12);
        home = homeAt(home, lim);
        const a = s;
        // 绳子一松，车又滚了回去
        await tween(0.9, (k) => put(a + (home - a) * k, 0.3), ease.inOut);
        rest();
        await ring;
      };
      await (slow ? env.peek('gu4', run, 0.7) : run());
      await showTail();
    },
    update(dt) {
      const h = Math.min(dt, 1 / 30);
      if (mode === 'rest') {
        // 车辕扫过来，把它往后顶
        if (canRoll(has, now) && s > fore() + 0.004) {
          mode = 'shove';
          sfx.knock4(0.8, 260);
        }
        return;
      }
      if (mode === 'back') return; // 摇柄拽着
      if (mode === 'shove') want = Math.min(want, fore());
      // 横木绊了一下
      if (snag > 0) return void (snag = Math.max(0, snag - h));
      const x = s + (want - s) * (1 - Math.exp(-h * (mode === 'shove' ? 16 : 30)));
      const v0 = v;
      v = (x - s) / h;
      if (mode === 'drag') {
        const at = s < -ROLL.back + 0.012 ? -1 : s > fore() - 0.012 ? 1 : 0;
        ends(at && over > 0 ? at : 0, over, Math.max(Math.abs(v), Math.abs(v0)));
      }
      if (Math.abs(want - s) > 0.0015) return mode === 'shove' ? put(x) : walk(x);
      if (mode === 'drag') return;
      if (Math.abs(want - s) > 1e-6) walk(want);
      rest();
      // 松了手、车停稳了，再去看看小门；鼓响的那一声先看完
      if (popped) void env.act(async () => {
        await ring;
        await showTail();
      });
    },
  };
}
