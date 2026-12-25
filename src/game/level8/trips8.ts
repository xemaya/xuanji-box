import * as THREE from 'three';
import { ease, lerp, tween, updateTweens, wait } from '../../engine/tween';
import type { Relic, RelicHand } from '../ctx';
import { ITEMS } from '../items';
import { padMat } from '../repair';
import { L7_ITEM } from '../level7/logic';
import { Beacon, Orbit8, type Env8, type Trips8 } from './env8';
import { acted, got, L8_FLAG as F, PARTS, PICK, SEATS, type Part } from './logic';
import { glowTex } from './works8';

/** 六趟取信物：点空座，器物轻轻响一声；到跟前，用一次它那一关学会的一手，信物才出来，拿了就回匣子 */

/** 每件器物在书斋里点得着的范围：中心、大小。dust 是它在 dust8.ts 里排第几处；call 是它应的那一声 */
const HOUSE: Readonly<Record<Part, { at: [number, number, number]; size: [number, number, number]; dust: number }>> = {
  zhu8: { at: [-19.5, 2.6, -2], size: [7, 8, 7], dust: 0 },
  chi8: { at: [-18.2, -1, 13.8], size: [7, 5, 7], dust: 2 },
  yue8: { at: [22, 2, -2.4], size: [8.5, 8, 5], dust: 5 },
  niao8: { at: [0, 2.2, 23.4], size: [9, 6, 7], dust: 4 },
  ding8: { at: [0.3, -3, -30], size: [26, 13, 10], dust: 6 },
  jing8: { at: [24, 3, 18], size: [7, 11, 7], dust: 3 },
};
/** 那缕光绕着走的地方：器物自己的中心、三个方向的半径（比点得着的范围紧，贴着它的身子） */
const BODY: Readonly<Record<Part, [[number, number, number], [number, number, number]]>> = {
  zhu8: [[-19.5, 2.9, -2], [2.9, 2.6, 2.9]],
  chi8: [[-17.4, -0.5, 12.7], [2.7, 1.4, 2.7]],
  yue8: [[22.7, 2.5, -2.4], [3.1, 2.7, 2.7]],
  niao8: [[0, 2.2, 23.3], [3.6, 2.1, 2.7]],
  ding8: [[0.2, -3, -29], [6.5, 4.6, 4]],
  jing8: [[23.9, 3, 18.2], [2.1, 3.4, 1.9]],
};
/** 从总览望过去太暗的两件，留一点灯，看得出轮廓 */
const DIM: Partial<Record<Part, number>> = { chi8: 0.7, yue8: 0.55 };
/** 铜人解护心镜走得慢（它自己要八秒多），这儿替它快一些 */
const RUSH: Partial<Record<Part, number>> = { jing8: 1.2 };

export function buildTrips8(env: Env8): Trips8 {
  const { ctx, root, moon, has, busy } = env;
  const { input, inv, hud, sfx, rig, stage, state } = ctx;
  const lampK = Object.fromEntries(PARTS.map((p) => [p, 0])) as Record<Part, number>;
  /** 灯最暗也留一丝：灯的数目一变，满屋的材质都要重编，会顿一下 */
  const LOW = 0.011;
  const lamp = (p: Part, k: number) => {
    lampK[p] = k;
    env.relic(p)?.lamp?.(Math.max(LOW, k));
  };
  /** 谁家的灯该亮着：正站在它跟前，或者刚应过一声 */
  let calling: Part | null = null;
  let led = false;
  let idle = 0;
  const homeOf = (id: string) => PARTS.find((p) => id === SEATS[p].view || id === `${SEATS[p].view}_n`) ?? null;
  const beacon = new Beacon(glowTex(), 1);
  root.add(beacon.mesh);
  const orbit = new Orbit8(stage);
  root.add(orbit.points);
  const tmp = new THREE.Vector3();
  const boxOf = new Map<Part, { c: THREE.Vector3; r: number }>();

  /** 正在动的那件：别的都不接手 */
  let acting: Part | null = null;
  let taken: Part | null = null;
  let ready = false;
  let doing: Promise<void> = Promise.resolve();

  /**
   * 「一手」的点区挂在别关的零件身上。没到这一关就藏起来：拾取会顺着父级往上找，
   * 藏着才不会替那一关的环、车多占出一块点得着的地方。
   */
  const pads: THREE.Object3D[] = [];
  let padsOn = false;
  /** 镜头正替他转过去 */
  let looking = false;
  /** 替他转过去看过一回了：座和屋里的器物是一对，他已经知道 */
  let shown = false;
  let asks = 0;
  const CHEST = new THREE.Box3(new THREE.Vector3(-2.6, 0, -2.3), new THREE.Vector3(2.6, 5.4, 2.3));
  for (const p of PARTS) {
    const r = env.relic(p);
    if (!r) continue;
    const s = SEATS[p];
    rig.add({ id: s.view, parent: 'xia8', ...r.view, target: r.view.target.clone(), yawRange: 0.7, pitchMin: Math.max(-0.05, r.view.pitch - 0.3), pitchMax: r.view.pitch + 0.5, distMin: r.view.dist * 0.55, distMax: r.view.dist * 1.3, label: s.home });
    if (r.near) rig.add({ id: `${s.view}_n`, parent: 'xia8', ...r.near, target: r.near.target.clone(), yawRange: 0.4, label: s.home });
    const h = HOUSE[p];
    const zone = new THREE.Mesh(new THREE.BoxGeometry(...h.size), padMat());
    zone.position.set(...h.at);
    root.add(zone);
    // 镜头正替他转过去的那一两秒里点它：公用的「先记着、到了补上」只记可动的东西，不记这种走近的范围。
    // 这一小会儿另有一块可点的接着，隔着匣子的不算
    const early = new THREE.Mesh(zone.geometry, padMat());
    early.position.copy(zone.position);
    root.add(early);
    input.add(early, { name: `${s.home}（远处）`, views: ['an8', 'yao8'], fallback: true, enabled: () => looking, visibleAt: (ray) => !ray.intersectsBox(CHEST), onClick: () => void env.cam(s.view, 1.2) });
    for (const from of ['an8', 'yao8']) input.addZone(zone, s.view, from, () => env.live() && has(F.key) && !has(F.lens) && !busy.on);

    const at = () => {
      const id = rig.current.id;
      return id === s.view || id === `${s.view}_n`;
    };
    const on = () => env.live() && has(F.key) && !busy.on && at();
    const views = [s.view, `${s.view}_n`];
    /** 已经拿走了、或者还搁在那儿等着拿：不用再动手 */
    const past = () => {
      if (has(got(p))) {
        sfx.click(0.4);
        hud.say(`${s.name}已经拿走了。`, 2.4);
        return true;
      }
      if (has(acted(p))) void take(p, r);
      return has(acted(p));
    };
    /** 点在它身上哪儿都算：别的可动处都不接手时才轮到，拖着照样能绕着看 */
    const body = new THREE.Mesh(zone.geometry, padMat());
    body.position.copy(zone.position);
    root.add(body);
    let onBody: () => void;
    if (r.hand) {
      let after = false;
      const h: RelicHand = {
        add: (o, it) => {
          o.visible = false;
          pads.push(o);
          input.add(o, { ...it, views, enabled: () => on() && !has(acted(p)) && (it.enabled?.() ?? true) });
        },
        right: () => {
          // 还在应着：应完了接着往下走
          if (busy.on) after = true;
          else void move(p, r);
        },
        answer: (run, say) => {
          if (busy.on) return;
          if (say) hud.say(say, 3);
          void env.play(async () => run?.()).then(() => {
            if (!after) return;
            after = false;
            void move(p, r);
          });
        },
      };
      onBody = r.hand(h);
    } else {
      onBody = () => void (p === 'jing8' && !has(F.heart) ? heart(r) : move(p, r));
      input.add(r.hit, {
        name: r.name,
        views,
        enabled: on,
        onDragStart: () => {},
        onDragEnd: (c) => {
          // 拖它也算动它
          if (!c.click && !c.cancelled && Math.hypot(c.totalDx, c.totalDy) > 14) past() || onBody();
        },
        onClick: () => past() || onBody(),
      });
    }
    input.add(body, { name: `${s.home}（周身）`, views, enabled: on, fallback: true, onClick: () => past() || onBody() });
    input.add(r.part, {
      name: s.name,
      views,
      enabled: () => env.live() && at() && ((has(acted(p)) && !has(got(p)) && !busy.on) || (acting === p && ready && taken !== p)),
      onDragStart: () => {},
      onDragEnd: (c) => {
        if (!c.click && !c.cancelled && Math.hypot(c.totalDx, c.totalDy) > 14) void take(p, r);
      },
      onClick: () => void take(p, r),
    });
  }

  /** 那一手做对了，它把信物递出来 */
  const move = async (p: Part, r: Relic) => {
    if (busy.on) return;
    busy.on = true;
    acting = p;
    taken = null;
    ready = false;
    input.locked = true;
    hud.hush();
    moon.dust.wake(HOUSE[p].dust);
    if (!r.hand) sfx.click(0.7);
    doing = r.act();
    // 镜头跟着凑近，看它递出来的东西
    void wait(r.hand ? 0.35 : 1.2).then(() => r.near && env.cam(`${SEATS[p].view}_n`, r.hand ? 1.5 : 2.4));
    await doing;
    while (rig.busy) await wait(0.05);
    state.set(acted(p));
    ready = true;
    input.locked = false;
    hud.say(p === 'jing8' ? '它解下护心镜，递给你。' : `${SEATS[p].name}，拿走吧。`, 4);
    await doing;
    if (taken === p) return;
    acting = null;
    busy.on = false;
  };
  let bare = false;
  /** 木心还给铜人：放进去，胸门合上，它就醒了 */
  const heart = async (r: Relic) => {
    if (inv.held && inv.held !== L7_ITEM.xin) {
      sfx.deny();
      return hud.say('胸口空着一格，是心的形状。', 3);
    }
    if (!inv.held) {
      sfx.tick(0.6);
      const again = bare;
      bare = true;
      return hud.say(again ? PICK : '胸口空着一格，是心的形状。', 4);
    }
    const fig = ctx.l7!.figure!().fig;
    busy.on = true;
    input.locked = true;
    inv.remove(L7_ITEM.xin);
    state.set(F.heart);
    const o = fig.organs['心'];
    const home = o.position.clone();
    o.visible = true;
    sfx.slide(0.6, 0.5);
    await tween(0.7, (k) => o.position.set(home.x, lerp(home.y - 0.25, home.y, k), lerp(home.z + 1.1, home.z, k)), ease.out);
    o.position.copy(home);
    sfx.clunk(0.7);
    sfx.bell(392, 0.12, 0, 2.2);
    await wait(0.15);
    sfx.slide(0.7, 0.6);
    await tween(0.75, (k) => fig.setDoors(1 - k), ease.inOut);
    sfx.latch();
    busy.on = false;
    await move('jing8', r);
  };
  /** 拿走：飞进物品栏，镜头回到它的座 */
  const take = async (p: Part, r: Relic) => {
    if (has(got(p))) return;
    taken = p;
    busy.on = true;
    input.locked = true;
    // 第四关剩下的是哪一只，这时才定：座上的邻轮、物品栏的名字都照它来
    if (p === 'chi8') env.seats.fit();
    state.batch(() => {
      state.set(acted(p));
      state.set(got(p));
      inv.add(p);
    });
    r.part.visible = false;
    hud.say(`拿到「${ITEMS[p].name}」。`, 2.4);
    if (acting === p) acting = null;
    await wait(0.4);
    // 等镜头转开了，再把它收回平时的样子
    void Promise.all([doing, wait(1.3)]).then(() => {
      r.settle(2);
      lamp(p, 0);
    });
    await env.seats.home(p);
    input.locked = false;
    busy.on = false;
  };

  // ---------------------------------------------------------------- 空座是谁家的
  /** 刚点过哪个空座，多久了；那圈光被他看见多久了。应过的灯亮到他走到跟前 */
  let asked: { p: Part; t: number; nudged: boolean; seen: number } | null = null;
  /** 手停了多久 */
  let still = 0;
  for (const e of ['pointerdown', 'pointermove', 'wheel'] as const) stage.canvas.addEventListener(e, () => (still = 0), { passive: true });
  /** 它应一声：灯亮起来，一圈光沿着它走，一遍接一遍 */
  const answer = (p: Part, v = 1) => {
    calling = p;
    if (asked) asked.seen = 0;
    orbit.around(...BODY[p]);
    moon.dust.wake(HOUSE[p].dust);
    call(p, v);
  };
  /** 同一座点第二下：镜头转到它家那边，它再响一声。不报名字。不锁手，路上点的到了补上 */
  const look = async (p: Part) => {
    calling = p;
    if (asked) asked.nudged = true;
    looking = shown = true;
    if (p === 'jing8') await env.cam('yao8', 1.6, false);
    else {
      // 站到匣子这一头，让那件器物露在匣子旁边
      const [x, , z] = HOUSE[p].at;
      const v = rig.views.get('an8')!;
      const was = { pitch: v.pitch, dist: v.dist };
      // 竖屏窄，匣子旁边只剩一条边：站高、站远，让它从匣盖后头露出来
      const tall = innerWidth < innerHeight;
      if (tall) Object.assign(v, { pitch: 0.55, dist: 27 });
      v.yaw = Math.atan2(-x, -z) + (tall ? 0.25 : 0.42);
      await env.cam('an8', 1.5, false);
      Object.assign(v, was);
    }
    // 路上点的在下一帧补，等它补完
    await wait(0.15);
    looking = false;
    if (busy.on || rig.busy || !/^(an8|yao8)$/.test(rig.current.id)) return;
    answer(p);
    hud.say('那边响了一声，有光在绕着它走。', 4);
  };
  /** 眼下是不是还守着匣子、没往屋里去 */
  const atBox = () => {
    for (let v: string | null = rig.current.id; v; v = rig.views.get(v)?.parent ?? null) if (v === 'xia8') return homeOf(rig.current.id) === null;
    return false;
  };
  /** 一件都还没取过，也没替他看过：不知道座里的东西在屋里（2026-12-24 冷玩，在匣子跟前空转了五十多下） */
  const green = () => !shown && !PARTS.some((q) => has(acted(q)));
  const eye = new THREE.Vector3();
  stage.onUpdate((dt) => {
    if (env.root.visible) orbit.tick(dt);
    orbit.on = false;
    if (!asked || !env.live()) return;
    asked.t += dt;
    still += dt;
    const { p, t } = asked;
    if (has(acted(p)) || homeOf(rig.current.id) === p) {
      asked = null;
      if (calling === p) calling = null;
      return;
    }
    // 他望过去、看了几秒，光才停
    if (calling === p && !rig.busy && /^(an8|yao8)$/.test(rig.current.id)) {
      eye.set(...HOUSE[p].at).project(stage.camera);
      if (eye.z < 1 && Math.abs(eye.x) < 0.95 && Math.abs(eye.y) < 0.95) asked.seen += dt;
    }
    orbit.on = calling === p && asked.seen < 7.5;
    if (asked.nudged || t < 22 || still < 3 || busy.on || rig.busy || input.locked || inv.held) return;
    // 二十来秒还没动身：它再亮一次，说一声。镜头不动，看不看由他
    asked.nudged = true;
    if (!atBox()) return;
    if (green()) return void look(p);
    answer(p, 0.55);
    hud.say('书斋里响了一声，有光亮着。退后几步看看。', 4.5);
  });

  // ---------------------------------------------------------------- 灯、把手上的光
  let hurry = false;
  let rimK = 1;
  ctx.stage.canvas.addEventListener('pointerdown', () => (hurry = true));
  for (const e of ['pointerup', 'pointercancel'] as const) ctx.stage.canvas.addEventListener(e, () => (hurry = false));
  stage.onUpdate((dt, t) => {
    if (env.live() !== padsOn) {
      padsOn = env.live();
      for (const o of pads) o.visible = padsOn;
    }
    if (!env.live()) return;
    // 铜人站在漆屏背后：从远处望过去给它一道冷边；到了跟前、它家的灯亮着就不用了
    rimK += ((homeOf(rig.current.id) === 'jing8' ? 0.15 : rig.current.id === 'yao8' ? 0.8 : 1.4) * (1 - 0.5 * Math.min(1, lampK.jing8)) - rimK) * (1 - Math.exp(-dt * 3));
    moon.dust.man(rimK);
    // 按住不放，动作走快一点
    if (acting && !ready) updateTweens(dt * (RUSH[acting] ?? 0) + (hurry ? dt * 1.2 : 0));
    const here = homeOf(rig.current.id);
    if (!led)
      for (const p of PARTS) {
        const want = p === here ? 1 : p === calling ? 1.9 + 0.5 * Math.sin(t * 2.5) : Math.max(idle, /^(an8|yao8)$/.test(rig.current.id) ? (DIM[p] ?? 0) : 0);
        const k = lampK[p];
        if (k !== want) lamp(p, want > k ? Math.min(want, k + dt * 1.8) : Math.max(want, k - dt * 1.1));
      }
    const p = here;
    const r = p && env.relic(p);
    beacon.on = false;
    if (p && r && !busy.on && !rig.busy && !has(got(p))) {
      const o = has(acted(p)) ? r.part : r.hit;
      let b = boxOf.get(p);
      if (!b) {
        const q = new THREE.Box3().setFromObject(o);
        b = { c: q.getCenter(new THREE.Vector3()), r: Math.min(1.5, q.getSize(tmp).length() * 0.42) };
        boxOf.set(p, b);
      }
      beacon.on = true;
      beacon.mesh.position.copy(b.c);
      beacon.mesh.scale.setScalar(Math.max(0.5, b.r * 2));
    } else boxOf.clear();
    beacon.tick(dt, t);
  });

  // 竖屏窄：钟架往左让一点、退两步，最大的那口钟也在画面里
  const fit = () => {
    const r = env.relic('ding8');
    if (!r?.near) return;
    const tall = innerWidth < innerHeight;
    for (const [id, o, x, d] of [[SEATS.ding8.view, r.view, -2.5, 3], [`${SEATS.ding8.view}_n`, r.near, 1.1, 1.2]] as const) {
      const v = rig.views.get(id)!;
      v.target.x = o.target.x + (tall ? x : 0);
      v.dist = o.dist + (tall ? d : 0);
      v.distMin = v.dist * 0.55;
      v.distMax = v.dist * 1.3;
      rig.refit(v);
    }
  };
  fit();
  window.addEventListener('resize', fit);

  // 到了铜人跟前：木心自己到手上
  rig.onChange.push((v) => {
    if (!env.live() || v.id !== SEATS.jing8.view || has(F.heart) || !inv.has(L7_ITEM.xin)) return;
    inv.held = L7_ITEM.xin;
    inv.refresh();
    hud.say('铜人胸口空着一格，是心的形状。', 4);
  });

  return {
    lamp(p, k) {
      led = true;
      lamp(p, k);
    },
    rest(k) {
      led = false;
      idle = k;
    },
    async ask(p) {
      if (!env.relic(p)) return;
      // 同一座再点一次：转过去看
      if (asked?.p === p) return look(p);
      sfx.tick(0.5);
      hud.say(SEATS[p].miss, 4.5);
      asked = { p, t: 0, nudged: false, seen: 0 };
      const lead = ++asks > 1 && green();
      // 头一回点到第二个空座：话看完了，镜头替他转过去
      await wait(lead ? 1.6 : 0.7);
      if (busy.on || asked?.p !== p) return;
      if (lead && !rig.busy && !input.locked && !inv.held && atBox()) return look(p);
      answer(p, 0.55);
    },
    settle() {
      led = false;
      idle = 0;
      acting = null;
      asked = null;
      calling = null;
      for (const p of PARTS) {
        const r = env.relic(p);
        if (!r) continue;
        r.settle(has(got(p)) ? 2 : has(acted(p)) ? 1 : 0);
        lamp(p, 0);
      }
      if (!has(F.heart)) {
        const fig = ctx.l7!.figure!().fig;
        fig.organs['心'].visible = false;
        fig.setDoors(1);
      }
    },
  };

  /** 每件器物自己的一声 */
  function call(p: Part, v = 1) {
    if (p === 'zhu8') sfx.roll2(v, 0.8);
    else if (p === 'chi8') {
      sfx.drum(0.7 * v);
      void wait(0.22).then(() => sfx.drum(0.5 * v));
    } else if (p === 'yue8') sfx.bead(v, 4);
    else if (p === 'niao8') sfx.creak5(0.7 * v, 0.8);
    else if (p === 'ding8') sfx.bell(523.25, 0.14 * v, 0, 2.6);
    else sfx.haul(0.8 * v);
  }
}
