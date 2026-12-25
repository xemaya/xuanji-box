import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ease, jolt, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { nextChapter, passage } from '../passage';
import type { Room } from '../room';
import { setupCab } from './cab4';
import type { DragCtx, Interactable } from '../../engine/interact';
import { buildCar, FIG_Y } from './car4';
import { setupCrank } from './crank4';
import { buildDrumCart } from './drum4';
import { buildDust } from './dust4';
import { ALL4, facing, type L4Env, type View4 } from './env4';
import { setupGo } from './go4';
import {
  canHitch, DISC, drift, fixed, GAP_NAME, got, hintsL4, L4_FLAG, L4_SAVE, leftOver, migrateL4, MIDS, notYet, overSill, PARK, type Part, PARTS, type Placed, readNow, ROUTE_LEN, sealed, slotsOf, steady, wrap, XIE,
} from './logic';
import { ITEMS4, LEFT } from './parts4';
import { relic4 } from './relic4';
import { setupPole } from './pole4';
import { setupRoll } from './roll4';
import { buildStation4, CELL, PLINTH_H, place, SUN_I, toWorld, TOP } from './station4';
import { setupTurn } from './turn4';
import { setupWedge } from './wedge4';
import { setupWheel } from './wheel4';
import { buildYard } from './yard4';

/**
 * 第四关《司南》：窗下两辆小车，各坏一半，缺的那一半都在对方身上（设计见 docs/levels/L4/DESIGN.md「2026-12-24 修好它」，
 * 纯逻辑在 ./logic.ts）。
 *   后门（cab4）→ 鼓槌 → 小木偶（roll4）→ 滚鼓车，咚 → 底箱（cab4）→ 中号齿轮 → 木人的轴 ─┐
 *   尾箱（roll4）→ 车辖 → 右轮（wheel4）→ 木楔（wedge4）→ 摇锤（crank4）→ 木手 → 袖口（turn4）─┴→ 转车、挂车 → 抽木楔 → 自己走（go4）
 */
const HALF = Math.PI / 2;
/** 总览从东南往西北看：指南车的右边、鼓车的右边都朝着人 */
const YAW = 0.5;

export function hints4(ctx: Ctx): string[] {
  return hintsL4((f) => ctx.state.has(f), readNow((k) => ctx.state.get(k, null)), ctx.rig.current.id);
}

export function buildLevel4(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const scene = stage.scene;

  // 旧版（2026-12-23 以前）的存档先换成这一版的
  const old = migrateL4(state.flags, state.items);
  if (old) {
    state.flags = old.flags;
    state.items = old.items;
    state.save();
  }
  const has = (f: string) => state.has(f);
  const started = () => has(L4_FLAG.start);
  const active = () => started() && !has(L4_FLAG.finale);
  // 字幕按字数留够时间。只管第四关
  {
    const say0 = hud.say.bind(hud);
    hud.say = (text: string, dur?: number) => say0(text, active() ? Math.max(dur ?? 3.6, 1.5 + text.length * 0.16) : dur);
  }

  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // =====================================================================
  //  器物
  // =====================================================================
  const st = buildStation4(ctx);
  st.setDawn(0);
  const yard = buildYard(ctx);
  const car = buildCar(ctx);
  scene.add(car.root);
  const drum = buildDrumCart(ctx);
  scene.add(drum.root);

  // 榻上两支烛（夜里点的，天亮了还没灭）
  const candles = ([[-4.0, 15.6, 1.1, 43], [9.6, 15.4, 0.9, 13]] as const).map(([x, y, h, i]) => {
    const p = toWorld(x, y);
    const g = room.addCandle(p.x, p.z, h, i);
    g.position.y = TOP - PLINTH_H - 0.12;
    g.scale.setScalar(0.8);
    g.visible = false;
    return g;
  });
  // 主光：在镜头左上前方一盏暖灯（只照到眼前一小片），让主体有受光面和铜的亮边
  const KICK_I = 96;
  const kick = { i: KICK_I, at: new THREE.Vector3(-3, 3.5, -2.5) };
  const kicker = new THREE.PointLight(0xffe0ba, 0, 9, 2);
  scene.add(kicker);
  const kickOff = new THREE.Vector3();
  // 结局：窗外晨光收成一束，斜落到承口上（几层套着的锥：中间亮、边上虚）
  const shaft = (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgb(0,0,0)');
    gr.addColorStop(0.55, 'rgb(70,70,70)');
    gr.addColorStop(0.92, 'rgb(255,255,255)');
    gr.addColorStop(1, 'rgb(120,120,120)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 128);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.0, 0.5, 0.17), alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: false,
    });
    const m = new THREE.Group();
    // 十二层套着的锥并成一件：层多、每层淡，边上才是渐虚的，不是一圈圈的台阶
    const L = 12;
    const parts = Array.from({ length: L }, (_, i) => {
      const k = Math.pow((i + 1) / L, 0.9);
      return new THREE.CylinderGeometry(0.06 * k, 0.6 * k, 1, 28, 1, true);
    });
    mat.color.multiplyScalar(4.6 / L);
    const cone = new THREE.Mesh(mergeGeometries(parts), mat);
    cone.renderOrder = 6;
    m.add(cone);
    m.visible = false;
    scene.add(m);
    return m;
  })();
  const shaftMat = (shaft.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
  const aimShaft = (tip: THREE.Vector3, from: THREE.Vector3, len = 7) => {
    const dir = from.clone().sub(tip).normalize();
    shaft.position.copy(tip).addScaledVector(dir, len / 2);
    shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate()); // 细头朝落点
    shaft.scale.set(1, len, 1);
  };
  /** 跟着眼下看的那一处走的两盏小灯：指南车一盏、鼓车一盏（车的本地坐标，格；末一个数是多亮） */
  const CAB_AT: Record<string, [number, number, number, number]> = { yard4: [-0.9, 2.5, -3.2, 0.7], men4: [-1.5, 3.1, -3.6, 0.85], lun4: [-3.4, 1.7, 0.7, 1.6], ren4: [-1.6, 4.4, -2.2, 1.0], gu4: [-0.9, 2.5, -3.2, 0.5], zhu4: [-1.7, 2.6, -4.2, 0.5], gou4: [-0.9, 2.5, -3.2, 0.9] };
  const WELL_AT: Record<string, [number, number, number, number]> = { yard4: [-2.1, 2.5, 0.2, 1.7], jing4: [-2.3, 2.7, -1.2, 1.15], wei4: [-0.2, 2.3, -2.6, 1.1], gu4: [-2.3, 3.3, -1.0, 0.7], gou4: [-1.6, 1.9, 2.2, 0.8] };
  const follow = (l: THREE.PointLight, to: [number, number, number, number], root: THREE.Object3D | null, dt: number) => {
    const w = V(to[0], to[1], to[2]).multiplyScalar(CELL);
    // 看木人的时候，灯在看的人肩膀上头，脸和空袖口都照得到
    if (root && rig.current.id === 'ren4') w.copy(rig.current.target).lerp(ctx.stage.camera.position, 0.62).add(V(0, 0.22, 0));
    else if (root) root.localToWorld(w);
    const k = 1 - Math.exp(-dt * 4);
    l.position.lerp(w, l.intensity ? k : 1);
    return l.intensity + (to[3] - l.intensity) * k;
  };
  let nearK = 0;
  const cabinLamp = new THREE.PointLight(0xffc890, 0, 3.4, 1.4);
  scene.add(cabinLamp);
  const wellLamp = new THREE.PointLight(0xffc890, 0, 1.9, 1.6);
  wellLamp.position.set(-1.7 * CELL, 2.1 * CELL, -0.5 * CELL);
  drum.root.add(wellLamp);
  // 亮度为零的点光仍会参与全屋的材质计算：只在本章留着这几个灯位，开合时只调亮度
  const setLamps = (on: boolean) => {
    kicker.visible = cabinLamp.visible = wellLamp.visible = yard.socketFlash.visible = on;
  };
  setLamps(false);

  // =====================================================================
  //  各机关共用的把手
  // =====================================================================
  const now = readNow((k) => state.get(k, null));
  let turn = now.turn;
  LEFT.g = leftOver(now);
  let depth = 0;
  const busy = { on: false };
  /** 木人该指的方向（世界里的角，南 = π）。齿轮没装齐：歪着，跟着车走 */
  const manAt = (t: number) => (has(fixed('chi4')) ? Math.PI + drift(slotsOf(has, now)) * t : Math.PI + 0.75 + t);
  let manFrom = 0;
  const holding = (): string[] => [
    ...PARTS.filter((p) => has(got(p)) && !has(fixed(p)) && !(p === 'xia4' && now.kou)),
    ...(now.wedge === 'hand' && has(got(XIE)) ? [XIE] : []),
    ...MIDS.filter((g) => now.mid[g] === 'hand'),
  ];

  /** 眼下这个机位上，镜头慢慢偏到这个朝向 */
  const swing = async (yaw: number, dur: number) => {
    const v = rig.current, by = wrap(yaw - rig.yaw), per = v.yawRange === Infinity ? 0.0055 : 0.0022;
    let was = 0;
    await tween(dur, (k) => {
      if (rig.current !== v || rig.busy) return;
      rig.orbit((-by * (k - was)) / per, 0);
      was = k;
    }, ease.inOutSine);
  };

  let keep = false, peeks = 0, peeked = '';
  /** 镜头上一回自己走（不是人点过去的）是什么时候 */
  let clock = 0, drifted = -9;
  const dust = buildDust(scene);
  /** 近处两个机位之间直着走，路上要是从鼓车里头穿过去，就从它上头绕 */
  const over = async (id: string, dur: number) => {
    const v = rig.views.get(id);
    if (!v || rig.busy || rig.override) return rig.go(id, dur);
    const [t0, y0, p0, d0] = [rig.target.clone(), rig.yaw, rig.pitch, rig.dist];
    const y1 = v.yawRange === Infinity ? y0 : y0 + Math.atan2(Math.sin(v.yaw - y0), Math.cos(v.yaw - y0));
    const stand = (out: THREE.Vector3, t: THREE.Vector3, yaw: number, pitch: number, dist: number) =>
      out.set(t.x + dist * Math.sin(yaw) * Math.cos(pitch), t.y + dist * Math.sin(pitch), t.z + dist * Math.cos(yaw) * Math.cos(pitch));
    const c = drum.root.position, t = new THREE.Vector3(), p = new THREE.Vector3();
    let hit = false;
    for (let i = 1; i < 24 && !hit; i++) {
      const k = i / 24;
      stand(p, t.lerpVectors(t0, v.target, k), y0 + (y1 - y0) * k, p0 + (v.pitch - p0) * k, d0 + (v.dist - d0) * k);
      hit = Math.abs(p.x - c.x) < 1.6 * CELL && Math.abs(p.z - c.z) < 1.4 * CELL && p.y < TOP + 5.6 * CELL;
    }
    if (!hit) return rig.go(id, dur);
    const mine = (cam: THREE.PerspectiveCamera, _dt: number, time: number) => {
      const k = Math.abs(y1 - y0) > 0.05 ? (rig.yaw - y0) / (y1 - y0) : (rig.dist - d0) / (v.dist - d0 || 1);
      const up = Math.sin(Math.PI * THREE.MathUtils.clamp(k, 0, 1));
      cam.position.copy(stand(p, rig.target, rig.yaw, rig.pitch, rig.dist));
      cam.position.y = Math.max(cam.position.y, THREE.MathUtils.lerp(cam.position.y, TOP + 6.6 * CELL, up));
      // 和平时一样极轻地晃着，接得上
      cam.position.x += Math.sin(time * 0.31) * 0.012;
      cam.position.y += Math.sin(time * 0.23 + 1.3) * 0.01;
      cam.lookAt(rig.target);
    };
    rig.override = mine;
    await rig.go(id, dur * 1.15);
    if (rig.override === mine) rig.override = null;
  };
  const env: L4Env = {
    ctx, car, drum, yard, has, active, busy, now,
    part: (id) => ({ name: ITEMS4[id].name, gap: GAP_NAME[id as Part], fixed: fixed(id as Part) }),
    save() {
      state.batch(() => {
        state.set(L4_SAVE.chi, { ...now.mid });
        state.set(L4_SAVE.xie, now.wedge);
        state.set(L4_SAVE.lift, now.lift);
        state.set(L4_SAVE.turn, now.turn);
        state.set(L4_SAVE.gun, now.s);
        state.set(L4_SAVE.lunzi, now.lunzi);
        state.set(L4_SAVE.kou, now.kou);
      });
    },
    idle: () => active() && !busy.on,
    async act(f) {
      depth++;
      busy.on = true;
      try {
        await f();
      } finally {
        depth--;
        busy.on = depth > 0;
      }
      if (!depth) env.check();
    },
    setCar(p, turned, roll) {
      place(car.root, p);
      const man = manAt(turned) - p.ang;
      car.figure.rotation.y = man;
      car.train.pose(turned, man);
      car.big.rotation.y = turned;
      car.wheels[0].rotation.x = roll + turned;
      if (has(L4_FLAG.lun)) car.wheels[1].rotation.x = roll - turned;
    },
    setTurn(t) {
      turn = t;
      env.setCar({ x: DISC[0], y: DISC[1], ang: t }, t, 0);
    },
    get turn() {
      return turn;
    },
    easeMan(k) {
      if (k <= 0) manFrom = car.figure.rotation.y;
      car.figure.rotation.y = manFrom + wrap(manAt(turn) - turn - manFrom) * k;
    },
    setDrum(p, roll) {
      place(drum.root, p);
      // 沟里那道石坎：碾过去的时候轮子垫高一点
      if (Math.abs(p.y - PARK.y) < 0.02) drum.root.position.y += overSill(p.x - PARK.x) * CELL;
      drum.setRoll(roll);
    },
    tow: (d) => go.travel(d),
    rolling: () => roll.moving,
    tail: () => roll.showTail(0.8),
    sealed: () => sealed(has, now),
    fresh: () => rig.busy || clock - drifted < 0.4,
    bump(dir, k = 1) {
      const c = drum.root.position;
      sfx.knock4(0.9 * k, 170);
      sfx.clunk(0.35 * k);
      jolt(rig, 0.007 * k, 0.2);
      dust.puff([-1, 1].map((z) => V(c.x + dir * 0.32 * CELL, TOP + 0.02, c.z + z * CELL)), V(dir, 0, 0), k);
      void tween(0.42, (q) => (drum.body.rotation.x = dir * 0.02 * k * Math.sin(q * Math.PI * 3) * (1 - q) * (1 - q)), ease.linear).then(() => (drum.body.rotation.x = 0));
    },
    async go(id, dur = 1) {
      aim();
      if (rig.current.id !== id) return void (await over(id, dur));
      if (id === 'wei4') return; // 车尾：镜头一直跟着车
      // 已经在这儿：车转过、推过，镜头跟过去
      const v = rig.current, t0 = rig.target.clone(), t1 = v.target.clone();
      if (rig.busy) return;
      await Promise.all([
        swing(v.yaw, dur),
        tween(dur, (k) => {
          if (rig.current === v && !rig.busy) rig.target.lerpVectors(t0, t1, k);
        }, ease.inOutSine),
      ]);
    },
    async peek(id, f, dur = 0.8) {
      // 镜头正在走：等它走完
      for (let i = 0; i < 40 && rig.busy; i++) await wait(0.05);
      const back = rig.current.id as View4;
      keep = true; // 刚说的那句话跟着去、跟着回
      peeks++;
      await env.go(id, dur);
      peeked = env.at();
      await f();
      // 一眼里头又带一眼：到最后一处看完，直接回起头的地方
      if (--peeks) return;
      // 看到一半人自己按了退后：听他的，不再拽回去
      if (env.at() === peeked && peeked !== back) await env.go(back, Math.max(dur, 0.8));
      keep = false;
    },
    // 建场的时候镜头还没有落到哪个机位上
    at: () => (rig.current as { id: string } | undefined)?.id ?? 'yard4',
    boom: async (from) => (from === 'hand' ? cab.hop() : has(L4_FLAG.zhu) ? undefined : env.act(cab.out)),
    haul: { car: {}, cart: {} },
    afar: [],
    check() {
      if (busy.on || !active() || notYet(has, now)) return false;
      // 早就挂上了，最后一样才修好：车一紧，门和箱子合上
      if (has(L4_FLAG.gua)) {
        if (go.tight) return false;
        void env.act(go.tighten);
        return true;
      }
      if (!canHitch(has, now) || turning.called) return false;
      void env.act(turning.dock);
      return true;
    },
    get docked() {
      return turning.docked;
    },
  };

  // =====================================================================
  //  机位：两辆车当成一组，绕得了一整圈；点哪儿凑近哪儿，近处之间也走得通
  // =====================================================================
  // 每个机位的下沿都留出两行字幕的地方：车底、轮子、木楔不压在字幕底下
  const HOME = { target: toWorld(-3.5, -10.15, 0.63), yaw: YAW, pitch: 0.3, dist: 4.55 };
  const home = rig.add({
    id: 'yard4', parent: null, target: HOME.target.clone(), yaw: HOME.yaw, pitch: HOME.pitch, dist: HOME.dist,
    yawRange: Infinity, pitchMin: 0.05, pitchMax: 1.1, distMin: 2.4, distMax: 6.4,
  });
  /** 挂在指南车上的机位：frame 里的一点，看过去的方向随车转 */
  const near = (id: View4, label: string, yaw: number, pitch: number, dist: number, o: { yawRange?: number; pitchMin?: number; pitchMax?: number } = {}) =>
    rig.add({ id, parent: 'yard4', target: new THREE.Vector3(), yaw, pitch, dist, yawRange: o.yawRange ?? 0.6, pitchMin: o.pitchMin ?? 0, pitchMax: o.pitchMax ?? 0.8, distMin: dist * 0.5, distMax: dist * 1.3, label });
  const views = {
    men4: near('men4', '指南车的车厢', 0, 0.4, 1.95),
    lun4: near('lun4', '指南车的右轮', 0, 0.2, 2.1),
    ren4: near('ren4', '木人', 0, 0.12, 1.15),
    gu4: near('gu4', '鼓', 0.12, 0.25, 3.2),
    jing4: near('jing4', '鼓车的锤井', 0.0, 0.2, 2.42),
    wei4: near('wei4', '鼓车的车尾', -0.95, 0.18, 1.7, { yawRange: 0.3 }),
    // 从高一点的地方看下去：鼓车上的铜环、车尾的铜钩绕的那一圈、地上的圆环、轮前的木楔都在画面里
    gou4: near('gou4', '两辆车当中', 0, 0.5, 2.7, { pitchMin: 0.1, pitchMax: 0.95 }),
    zhu4: near('zhu4', '底箱', 0, 0.34, 1.08),
  };
  // 竖屏装不下横着的两辆车：退远；近处几个机位也退远一些
  const WIDE: Record<string, number> = { men4: 1.25, lun4: 1.3, ren4: 1.2, gu4: 1.75, jing4: 1.3, wei4: 1.3, gou4: 1.6, fin4: 1.4, fin4w: 1.14, yuan4: 1.35, yuan4b: 1.35 };
  let portrait: boolean | null = null;
  /** 车尾：推车的时候圆盘、横木、小门都在画面里；门开了、车辖还没拿，就凑近门里看 */
  const TAIL = { at: [-0.95, 1.05, 0.2], yaw: -0.95, pitch: 0.18, dist: 1.7 }, BOX = { at: [-0.7, 0.94, -0.2], yaw: -1.32, pitch: 0.34, dist: 1.12 };
  const inBox = () => drum.tail.rotation.y > 1 && !has(got('xia4'));
  let boxed: boolean | null = null;
  const tailShot = () => {
    const c = drum.root.position, v = views.wei4, o = inBox(), p = o ? BOX : TAIL;
    v.target.set(c.x + p.at[0] * CELL, TOP + p.at[1] * CELL, c.z + p.at[2] * CELL);
    if (o !== boxed || rig.current !== v) Object.assign(v, { yaw: p.yaw, pitch: p.pitch, dist: p.dist * (portrait ? WIDE.wei4 : 1) });
    if (o === boxed) return;
    boxed = o;
    if (rig.current !== v || rig.busy) return;
    // 就在这儿看着门开：慢慢推近，不跳
    const t = rig.target.clone();
    rig.recenter();
    rig.target.copy(t);
  };
  const aim = () => {
    car.root.updateMatrixWorld(true);
    drum.root.updateMatrixWorld(true);
    const at = (v: { target: THREE.Vector3 }, p: THREE.Vector3) => v.target.copy(p);
    at(views.men4, car.flat.localToWorld(V(0, 0.98, -1.0)));
    // 车尾朝着鼓车时，正后头是鼓车：往空着的那边让开，顺着打开的门扇看进去
    const e = Math.atan2(Math.sin(turn - HALF), Math.cos(turn - HALF));
    views.men4.yaw = -turn + (e > 0.02 ? -0.7 : 0.74) * THREE.MathUtils.smoothstep(1.15 - Math.abs(e), 0, 0.6);
    at(views.lun4, car.flat.localToWorld(V(1.1, 0.8, 0.3)));
    views.lun4.yaw = 0.78 - turn;
    at(views.zhu4, car.flat.localToWorld(V(-0.12, 0.56, -1.3)));
    views.zhu4.yaw = views.men4.yaw + (e > 0.02 ? -0.25 : 0.25);
    at(views.ren4, car.cuffHit.getWorldPosition(V(0, 0, 0)));
    const arm = car.figure.localToWorld(V(0, 0, 1)).sub(car.figure.localToWorld(V(0, 0, 0)));
    views.ren4.yaw = Math.atan2(arm.x, arm.z) + 0.72;
    // 鼓车推到哪，看它的机位就跟到哪
    const c = drum.root.position;
    // 鼓和铜碗要同框：看两辆车当中，离得开就退远一点
    const gap = (toWorld(DISC[0], 0).x - c.x) / CELL;
    at(views.gu4, V(c.x + (gap / 2 - 0.3) * CELL, TOP + 1.92 * CELL, c.z + 0.5 * CELL));
    views.gu4.dist = 3.2 * (portrait ? WIDE.gu4 : 1) * Math.min(1.3, Math.max(1, gap / 3.6));
    at(views.jing4, V(c.x + 0.1 * CELL, TOP + 1.3 * CELL, c.z + 0.6 * CELL));
    tailShot();
    at(views.gou4, V((c.x + 1.6 * CELL + toWorld(DISC[0] - 1.3, 0).x) / 2, TOP + 0.82 * CELL, c.z + 0.2 * CELL));
  };
  rig.add({ id: 'fin4', parent: null, target: yard.tip.clone().add(new THREE.Vector3(-0.02, 0.02, -0.28)), yaw: -HALF + 0.35, pitch: 0.16, dist: 1.75, yawRange: 0.5, pitchMin: 0.05, pitchMax: 0.8, distMin: 1, distMax: 3 });
  // 收尾的全景：两辆车停在另一扇窗下，来时的石辙弯弯绕绕留在旁边，辙那头是它们出发的石栏
  rig.add({ id: 'fin4w', parent: null, target: toWorld(4.25, 8, 1.3), yaw: -HALF - 0.93, pitch: 0.06, dist: 5.8, yawRange: 0.9, pitchMin: 0.02, pitchMax: 1.2, distMin: 3.5, distMax: 6.6 });
  // 开场的头一眼：顺着石辙看到那一头的石梁和空着的铜口，再回到眼前两辆坏车
  rig.add({ id: 'yuan4', parent: null, target: toWorld(1.6, -0.6, 1.25), yaw: -0.6, pitch: 0.16, dist: 6 });
  rig.add({ id: 'yuan4b', parent: null, target: toWorld(1.6, -0.6, 1.25), yaw: -0.6, pitch: 0.16, dist: 5.85 }); // 灯亮起来，在那儿停一口气，字幕出来了再走

  const wideBase = new Map<string, { dist: number; distMax: number }>();
  const fit = () => {
    const p = window.innerWidth / window.innerHeight < 0.85;
    if (p === portrait) return;
    portrait = p;
    home.dist = p ? 7.4 : HOME.dist;
    // 竖屏左右窄，歪着那辆连靠着的轮子要整个装下：看的中心往它那边让一点
    home.target.copy(HOME.target).add(V(p ? 0.24 : 0, 0, 0));
    home.distMax = p ? 9 : 6.4;
    for (const [id, k] of Object.entries(WIDE)) {
      const v = rig.views.get(id);
      if (!v) continue;
      if (!wideBase.has(id)) wideBase.set(id, { dist: v.dist, distMax: v.distMax ?? v.dist * 1.15 });
      const b = wideBase.get(id)!;
      v.dist = p ? b.dist * k : b.dist;
      v.distMax = p ? b.distMax * k : b.distMax;
    }
  };
  fit();
  window.addEventListener('resize', () => {
    fit();
    rig.refit(rig.current);
  });

  // =====================================================================
  //  各处机关
  // =====================================================================
  env.setDrum({ ...PARK, x: PARK.x + now.s }, now.s);
  const wedge = setupWedge(env, { drum: () => crank.unchock() });
  const cab = setupCab(env, (a) => nudge(a));
  setupWheel(env, wedge);
  const roll = setupRoll(env, (d) => (d ? crank.chock() : false));
  const crank = setupCrank(env, () => ({ roll, wedge, drive: () => go.drive() }));
  // ---- 指南车的车身：点哪一面，凑近哪一面
  const rear = facing(env, car.body, V(0, 1.2, -1.1), V(0, 0, -1), 0.3);
  const tapBody = (d: DragCtx) => {
    const p = car.body.worldToLocal(d.point.clone());
    if (p.y > FIG_Y - 0.3 && env.at() !== 'ren4') return void env.go('ren4');
    // 两辆车当中看过去，车尾是侧着的：点车尾那一头，也是去看车厢
    if (p.z < -0.6 && (rear() || env.at() === 'gou4')) return void cab.open();
    if (env.at() === 'lun4') return turning.tap();
    void env.go('lun4');
  };
  const turning = setupTurn(env, { tapBody, tapBox: (d) => cab.tapBox(d), nudge: (a) => nudge(a) });
  const go = setupGo(env, {
    bar: () => pole.k,
    room, st,
    near: () => (Math.abs(now.s) < 1e-6 ? Promise.resolve() : roll.to(0)),
    shut: async () => {
      await Promise.all([cab.shut(), tween(0.7, (k) => drum.setTail(1 - k), ease.inOut)]);
    },
    pullWedge: () => wedge.pull(),
    setLift: (k) => crank.setLift(k),
    beam: (k) => {
      shaftMat.opacity = 0.12 * k;
      kick.i = KICK_I * (1 - 0.65 * k);
    },
    finSun: () => {
      finSun = true;
      aimShaft(yard.tip, st.sun.position);
      shaft.visible = true;
    },
  });
  /** 装好一样，又没说接下来往哪儿看：还差着的那一处自己应一声，不说破 */
  const nudge = (after: 'chi' | 'shou') => {
    if (!active() || (!notYet(has, now) && (has(L4_FLAG.gua) || canHitch(has, now)))) return; // 镜头自己会过去
    sfx.knock4(0.45, 380);
    if (after === 'shou' && !steady(slotsOf(has, now))) {
      void tween(0.6, (k) => car.train.nudge(0.06 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
      return hud.say('脚底下的车厢里，齿轮「咯」地响了一声。', 4.5);
    }
    if (after === 'chi' && has(got('xia4')) && !has(fixed('xia4'))) return hud.say('车外头，卸下来的那只轮子「咯」地响了一声。', 4.5);
    if (after === 'chi' && has(got('shou4')) && !has(fixed('shou4'))) {
      const y = car.figure.rotation.y;
      void tween(0.8, (k) => (car.figure.rotation.y = y + 0.05 * Math.sin(k * Math.PI * 4) * (1 - k)), ease.linear);
      return hud.say('车顶上，木人的空袖口轻轻晃了一下。', 4.5);
    }
    if (has(fixed('shou4')) && (after === 'shou' || now.lift >= 1) && !has(L4_FLAG.gua)) {
      pole.beckon();
      return hud.say('鼓车前头，那根牵杆在卡子里颤了一下。', 4.5);
    }
    drum.thump(0.5);
    crank.sway();
    hud.say('鼓车那边「咯」地轻响了一声，铜锤在绳子上晃了晃。', 4.5);
  };
  const pole = setupPole(env, { hitch: () => go.hitch(), unhook: () => go.unhook() });
  wedge.settle();
  if (has(L4_FLAG.gua)) {
    drum.setBar(1);
    go.travel(0);
    turn = HALF;
  } else if (Math.abs(wrap(now.turn - HALF)) < 1e-6 && canHitch(has, now)) turning.settle(); // 吸正了还没挂：接着等人放牵杆
  else env.setTurn(now.turn);
  aim();

  // 总览：离开时是什么角度，退后就回到什么角度，东西还在原来的地方。
  // rig.go 回到「自由环绕」的机位时会留着近处的朝向，所以回来的这一路先当它是有朝向的，到了再放开
  const left = { yaw: YAW, pitch: HOME.pitch, dist: home.dist };
  let homing = false;
  const homed = () => {
    if (!homing || rig.busy) return;
    homing = false;
    Object.assign(home, { yaw: HOME.yaw, pitch: HOME.pitch, dist: portrait ? 7.4 : HOME.dist, yawRange: Infinity });
  };
  rig.onChange.push((v, prev) => {
    if (prev === home && v !== home) Object.assign(left, { yaw: rig.yaw, pitch: rig.pitch, dist: rig.dist });
    if (v !== home || !prev || !(prev.id in views)) return;
    homing = true;
    Object.assign(home, left, { yawRange: 99 });
  });

  /** 近处走近处：看得见旁边那一处就点得过去 */
  const zone = (parent: THREE.Object3D, size: [number, number, number], at: [number, number, number], to: View4, froms: View4[], ok: () => boolean = () => true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.position.set(...at);
    parent.add(m);
    for (const f of froms) input.addZone(m, `${to}`, f, () => env.idle() && ok());
  };
  rig.onChange.push((v) => {
    if (v.id !== 'yard4' && v.id in views && !keep) hud.hush?.();
  });
  zone(car.flat, [0.9, 2.1, 2.3], [1.15, 1.0, 0.4], 'lun4', ['yard4', 'men4', 'ren4', 'gu4'], () => !env.sealed());
  zone(car.body, [1.2, 1.2, 0.5], [0, 1.3, -1.05], 'men4', ['lun4', 'ren4', 'gu4'], () => !env.sealed() && has(L4_FLAG.men));
  zone(car.figure, [0.7, 1.5, 0.7], [0, 0.6, 0.1], 'ren4', ['men4', 'lun4', 'gu4']);
  zone(drum.body, [1.7, 1.3, 2.2], [0, 3.35, 0.1], 'gu4', ['men4', 'lun4', 'ren4']);
  zone(drum.body, [1.7, 2.6, 2.2], [0, 1.3, 0], 'jing4', ['men4', 'lun4', 'ren4']);
  // 看鼓车车尾的时候，后头指南车的轮子、车辕不跟它抢
  car.root.traverse((o) => {
    const ia = o.userData.ia as Interactable | undefined;
    if (!ia) return;
    const ok = ia.enabled;
    ia.enabled = () => env.at() !== 'wei4' && (ok?.() ?? true);
  });
  // =====================================================================
  //  每帧
  // =====================================================================
  let finSun = false;
  const shown = () => started() || has('l3_finale');
  let calm = 0;
  const fades = [1, 1];
  const hot = new THREE.Color();
  /** 镜头到主角的连线从石栏、门楼中间穿过去：淡掉 */
  const veil = (dt: number) => {
    const cam = stage.camera.position, t = rig.target;
    const cross = (a: number, b: number, at: number) => ((a - at) * (b - at) < 0 ? (at - a) / (b - a) : -1);
    const nz = toWorld(0, -3.85).z, ex = toWorld(1.35, 0).x;
    const kn = cross(cam.z, t.z, nz), ke = cross(cam.x, t.x, ex);
    const xn = cam.x + (t.x - cam.x) * kn, ze = cam.z + (t.z - cam.z) * ke;
    const hideN = kn >= 0 && xn > toWorld(-9.5, 0).x && xn < toWorld(3, 0).x;
    const hideE = ke >= 0 && ze > toWorld(0, -3.2).z && ze < toWorld(0, -19.5).z;
    [hideN, hideE].forEach((h, i) => (fades[i] += ((h ? 0 : 1) - fades[i]) * (1 - Math.exp(-dt * 6))));
    yard.fade(fades[0] > 0.995 ? 1 : fades[0], fades[1] > 0.995 ? 1 : fades[1]);
  };
  stage.onUpdate((dt: number) => {
    const on = shown();
    st.couch.visible = yard.root.visible = car.root.visible = drum.root.visible = on;
    for (const c of candles) c.visible = on && !has('l6_start');
    if (on) drum.update(dt);
    const lit = started() && !has('l5_start') && !has('l6_start');
    if (!lit) return;
    clock += dt;
    if (rig.busy && (busy.on || peeks)) drifted = clock;
    dust.update(dt);
    homed();
    // 看车尾的时候，镜头一路跟着鼓车
    // 人正推着车：镜头站住，让抓着的那一点贴着手走；松了手再跟过去
    if (rig.current === views.wei4 && !rig.busy && !roll.held) {
      tailShot();
      rig.target.lerp(views.wei4.target, 1 - Math.exp(-dt / 0.22));
    }
    roll.update(dt);
    crank.update(dt);
    turning.update(dt);
    cab.update(dt);
    pole.update(dt);
    // 车尾早就对着，最后一件才修好：缓一口气，镜头过去把它吸正
    calm = busy.on || rig.busy || input.dragging || !turning.still ? 0 : calm + dt;
    if (calm > 0.7) env.check();
    veil(dt);
    // 主光跟着镜头走
    const cp = stage.camera.position;
    const far = Math.max(1, (cp.distanceTo(rig.target) + 3) / 6.6);
    kickOff.copy(kick.at).applyQuaternion(stage.camera.quaternion);
    kicker.position.copy(cp).add(kickOff);
    kicker.distance = 9 * far;
    const inside = ({ men4: 0.85, zhu4: 0.7, jing4: 0.4, gu4: 0.35, wei4: 0.3, ren4: 0.5 } as Record<string, number>)[rig.current.id] ?? 0;
    nearK += (inside - nearK) * Math.min(1, dt * 4);
    kicker.intensity = kick.i * Math.pow(far, 0.4) * (1 - 0.72 * nearK);
    // 两盏小灯跟着看的人走：看哪一处，哪一处亮
    car.root.updateMatrixWorld();
    const lampAt = rig.current.id;
    cabinLamp.intensity = finSun ? 0 : follow(cabinLamp, CAB_AT[lampAt] ?? CAB_AT.yard4, car.root, dt);
    wellLamp.intensity = has(L4_FLAG.finale) ? 0.12 : follow(wellLamp, WELL_AT[lampAt] ?? WELL_AT.yard4, null, dt);
    // 窗光：跟着车
    if (!finSun) {
      const [x, y] = go.away ? go.sunOn : [DISC[0] - 1.6, DISC[1]];
      st.sun.target.position.lerp(toWorld(x, y - 1.6, 0), 1 - Math.exp(-dt * 3));
      st.sun.angle = Math.atan(3.7 / st.sun.position.distanceTo(st.sun.target.position));
      // 凑近看车厢，窗光让一让，铜件不至于晃眼
      if (!busy.on) st.sun.intensity += (SUN_I * (rig.current.id === 'men4' || rig.current.id === 'zhu4' ? 0.42 : rig.current.id === 'gu4' ? 0.7 : 1) - st.sun.intensity) * Math.min(1, dt * 4);
    }
    yard.sunbeam.opacity = finSun ? Math.max(0, yard.sunbeam.opacity - dt * 0.2) : 0.1 + 0.45 * turning.won;
    st.air(finSun ? 0 : 1 - 0.6 * nearK, clock);
    // 手停在车辕上时亮一点；只差抽楔的时候，木楔缓缓地亮
    const g = env.idle() && turning.hover ? 0.3 : 0;
    for (const m of car.grips) ((m as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.copy(hot.setRGB(0.6 * g, 0.24 * g, 0.07 * g));
    wedge.glow(env.idle() && env.sealed() ? 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(clock * 2.6)) : 0);
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const begin = () => {
    setLamps(true);
    st.setDawn(1);
    // 清晨：书斋还是暗的，烛低了，窗那一角亮
    const m = room.mood;
    m.key = 0.2;
    m.fill = 0.25;
    m.hemi = 0.3;
    m.env = 0.45;
    m.moon = 0.12;
    m.candle = 1.25;
    m.dust = 1.6;
    m.wall.setRGB(1.5, 1.45, 1.5);
    room.applyMood();
    stage.grade.uniforms.uWarm.value = 0.07;
    stage.grade.uniforms.uVignette.value = 0.8;
    stage.grade.uniforms.uLensMask.value = 1;
  };
  /** 物品栏按记录重摆：只留镜子和这一关眼下在手里的 */
  const carry = () => {
    state.items = ['lens', ...holding()].filter((i) => i !== 'lens' || state.items.includes('lens'));
    state.save();
    inv.drop();
    inv.refresh();
  };

  ctx.startL4 = passage(ctx, 4, 'yuan4', () => {
    ctx.l3?.dormant();
    begin();
    env.save();
    carry();
  }, () => {
    sfx.pluck(880, 0.1, 0.2);
    void rig.go('yuan4b', 0.8, false).then(() => rig.go('yard4', 2.6, false)).then(() => wait(1.4)).then(() => {
      if (rig.current.id === 'yard4' && !rig.busy && !env.busy.on && !has(L4_FLAG.men) && !has(L4_FLAG.zhu) && !hud.noteOpen) hud.say('一辆少了只轮子，歪着；一辆的木偶举着空拳头。', 5);
    });
  });

  const handedOff = has('l5_start') || has('l6_start');
  if (has(L4_FLAG.finale)) {
    // 通关以后读档：车停在窗下，手在承口里
    go.travel(ROUTE_LEN);
    drum.setBar(1);
    drum.setTail(0);
    wedge.root.visible = false;
    crank.setLift(0);
    cab.settle();
    yard.socket.position.y = (yard.socket.userData.up as number) - 0.32;
    yard.beamGlow.scale.y = 1;
    (yard.beamGlow.material as THREE.MeshBasicMaterial).opacity = 0.75;
    (yard.inscription.material as THREE.MeshBasicMaterial).opacity = 0.9;
    finSun = true;
    st.aim(yard.tip, 0);
    st.sun.angle = 0.035;
    st.sun.intensity = 18;
    kick.i = KICK_I * 0.35;
    aimShaft(yard.tip, st.sun.position);
    shaft.visible = true;
    shaftMat.opacity = 0.12;
  } else st.aim(toWorld(DISC[0] - 1.6, DISC[1] - 1.6), 3.7);
  if (started() && !handedOff) {
    begin();
    if (!has(L4_FLAG.finale)) carry();
    else st.sun.intensity = 18;
  }
  if (has(L4_FLAG.finale) && !handedOff) {
    hud.setChrome(false);
    rig.snap('fin4w');
    hud.setEnded(nextChapter(ctx, 5));
  }
  // 验收用的把手（只在开发版）
  if (import.meta.env.DEV) (window as unknown as { __l4: unknown }).__l4 = { car, yard, drum, st, kicker, kick, env, roll };
  ctx.l4 = {
    dormant() {
      stage.grade.uniforms.uLensMask.value = 0;
      st.setDawn(0);
      setLamps(false);
      st.windowPane.visible = false;
      kick.i = 0;
      shaft.visible = false;
      yard.beamGlow.visible = false;
      yard.sunbeam.opacity = 0;
      yard.fade(1, 1);
    },
    // 第八关夜里关掉本关结局留下的那道金光。只由第八关在 l8_start 以后调；本关的玩法、读档、结局都不走它
    night8() {
      yard.beamGlow.visible = false;
      (yard.beamGlow.material as THREE.MeshBasicMaterial).opacity = 0;
      yard.sunbeam.opacity = 0;
      shaft.visible = false;
      shaftMat.opacity = 0;
      st.sun.intensity = 0;
      st.sun.visible = false;
      kick.i = 0;
      kicker.intensity = 0;
    },
  };
  ctx.relics[4] = relic4(env, {
    go,
    lamp: (k) => {
      kicker.visible = k > 0.01;
      kicker.position.copy(toWorld(-1.2, 12.2, 2.4));
      kicker.distance = 9;
      kicker.intensity = 36 * k;
    },
  });
}
