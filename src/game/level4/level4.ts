import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ease, tween, wait } from '../../engine/tween';
import type { DragCtx } from '../../engine/interact';
import type { Ctx } from '../ctx';
import { closing, nextChapter, passage } from '../passage';
import type { Room } from '../room';
import { buildCar } from './car4';
import { buildDrumCart, DRUM_R } from './drum4';
import { GEAR_Z, makeWedge } from './gears4';
import {
  act,
  type Act,
  braced,
  DISC,
  drift,
  fault,
  followAt,
  type Gear,
  GEARS,
  hintsL4,
  inHand,
  L4_FLAG,
  L4_ITEM,
  L4_SAVE,
  MAN,
  PARK,
  type Placed,
  readState,
  repaired,
  returned,
  type Result,
  ROUTE_LEN,
  routeAt,
  type S4,
  type Slot,
  slotsOf,
  SOLVED,
  steady,
} from './logic';
import { buildStation4, CELL, PLINTH_H, place, SUN_I, toWorld, TOP } from './station4';
import { buildYard } from './yard4';

/**
 * 第四关《司南》：窗下矮榻上的车场（设计见 docs/levels/L4/DESIGN.md，纯逻辑在 ./logic.ts）。
 *
 * 把一辆不听话的指南车修到会自己走：
 *   抽掉轮下的木楔，扳车辕试转 → 后门里换齿轮，让木人的手不管车怎么转都指着窗 →
 *   挂上鼓车、塞好木楔、把重锤摇上去 → 再抽掉木楔，车自己走到窗下，手落进承口。
 *
 * 只有两个机位要玩家待：总览 yard4、齿轮近观 cabin4；车在路上和结局由镜头跟着。
 */

const L4_KEEP = ['lens'];
const VIEWS = ['yard4', 'cabin4'];
const HALF = Math.PI / 2;
/** 转过这么多才算「转过」（60°） */
const TURNED = Math.PI / 3;
/** 总览的朝向：从西边偏南往东看。窗在正南，木人的手横着指向画面右边 */
const YAW = -HALF + 0.42;

const stateOf = (ctx: Ctx): S4 => (ctx.state.has(L4_FLAG.finale) ? readState(SOLVED) : readState(ctx.state.get(L4_SAVE.state, null)));

export function hints4(ctx: Ctx): string[] {
  return hintsL4(stateOf(ctx), (f) => ctx.state.has(f));
}

export function buildLevel4(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const scene = stage.scene;
  const has = (f: string) => state.has(f);
  const started = () => has(L4_FLAG.start);
  const active = () => started() && !has(L4_FLAG.finale);
  // 字幕按字数留够时间。只管第四关
  {
    const say0 = hud.say.bind(hud);
    hud.say = (text: string, dur?: number) => say0(text, active() ? Math.max(dur ?? 3.6, 1.5 + text.length * 0.16) : dur);
  }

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
  // 木楔两处各摆一块模型，只亮在的那一块
  const wedges = { car: makeWedge(), drum: makeWedge() };
  for (const w of [wedges.car, wedges.drum]) (w.userData.mat as THREE.MeshStandardMaterial).color.setRGB(0.5, 0.45, 0.4);
  wedges.car.position.set(1.12, 0, 0.34);
  car.body.add(wedges.car);
  wedges.drum.position.set(1.12, 0, 0.24);
  drum.body.add(wedges.drum);
  const wedgeHits = (['car', 'drum'] as const).map((k) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.72, 1.05), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    h.position.set(0.04, 0.3, 0.42);
    wedges[k].add(h);
    return h;
  });

  // 榻上两支烛（夜里点的，天亮了还没灭）
  const candles = ([[-9.1, 9.5, 1.1, 43], [9.6, 15.4, 0.9, 13]] as const).map(([x, y, h, i]) => {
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
  /** 车厢里看齿轮的灯；门开着的近观里主光压低，免得门上那只齿轮烧白 */
  const CABIN_I = 1.5;
  let cabinK = 0;
  let nearK = 0;
  const cabinLamp = new THREE.PointLight(0xffc890, 0, 3.4, 1.4);
  cabinLamp.position.copy(toWorld(DISC[0] - 4.9, DISC[1] + 0.6, 1.5 * CELL)); // 不跟着车转，扳车时才不会晃到木人背上
  scene.add(cabinLamp);
  const wellLamp = new THREE.PointLight(0xffc890, 0, 1.8, 1.6);
  wellLamp.position.set(-0.75 * CELL, 1.5 * CELL, -1.7 * CELL);
  drum.root.add(wellLamp);
  // 亮度为零的点光仍会参与全屋的材质计算：只在本章留着这几个灯位，开合时只调亮度
  const setLamps = (on: boolean) => {
    kicker.visible = cabinLamp.visible = wellLamp.visible = yard.socketFlash.visible = on;
  };
  setLamps(false);

  // =====================================================================
  //  状态 → 样子
  // =====================================================================
  let s = stateOf(ctx);
  /** 正在演一段动画：别的操作先等等 */
  let busy = false;
  /** 车在石盘上转了多少（右为正） */
  let theta = 0;
  let lift = s.wound ? 1 : 0;
  let doorsOpen = false;

  const save = () => {
    state.batch(() => {
      state.set(L4_SAVE.state, { ...s, gear: { ...s.gear } });
      const mine = inHand(s);
      const keep = state.items.filter((i) => L4_KEEP.includes(i) || mine.includes(i));
      state.items = [...keep, ...mine.filter((i) => !keep.includes(i))];
    });
    if (inv.held && !state.items.includes(inv.held)) inv.held = null;
  };
  /** 走一步逻辑；能走就存下 */
  const go = (a: Act): Result => {
    const r = act(s, a);
    if (!r.why) {
      s = r.s;
      save();
    }
    return r;
  };
  const hold = (id: string | null) => {
    inv.held = id;
    inv.refresh(id ?? undefined);
  };

  /** 车在 p，从出发起一共转了 turned（右为正），两轮各滚了 roll */
  const setCar = (p: Placed, turned: number, roll: number) => {
    place(car.root, p);
    const d = drift(slotsOf(s));
    car.figure.rotation.y = HALF + (d - 1) * turned;
    car.train.pose(turned, (d - 1) * turned);
    car.wheels[0].rotation.x = roll + turned;
    car.wheels[1].rotation.x = roll - turned;
  };
  const setDrum = (p: Placed, roll: number, turned = 0) => {
    place(drum.root, p);
    drum.wheels[0].rotation.x = (roll + turned) / DRUM_R;
    drum.wheels[1].rotation.x = (roll - turned) / DRUM_R;
  };
  const HOME: Placed = { x: DISC[0], y: DISC[1], ang: HALF };
  const setTheta = (t: number) => {
    theta = t;
    setCar({ ...HOME, ang: HALF + t }, t, 0);
  };
  const setLift = (k: number) => {
    lift = k;
    drum.setLift(k);
  };
  const dress = () => {
    const slots = slotsOf(s);
    car.train.refit(slots)(1);
    car.spare.visible = s.gear.chi36a === 'door';
    yard.rackGear.visible = s.gear.chi36b === 'rack';
    wedges.car.visible = s.wedge === 'car';
    wedges.drum.visible = s.wedge === 'drum';
    drum.setBar(s.hitched ? 1 : 0);
    setLift(s.wound ? 1 : 0);
  };
  const settle = () => {
    dress();
    setTheta(0);
    setDrum(s.hitched ? followAt(0) : PARK, 0);
  };
  settle();

  // =====================================================================
  //  机位
  // =====================================================================
  rig.add({
    id: 'yard4', parent: null, target: toWorld(-2.6, -9.3, 0.7), yaw: YAW, pitch: 0.36, dist: 5.7,
    yawRange: 0.5, pitchMin: 0.14, pitchMax: 0.85, distMin: 3, distMax: 8.5,
  });
  rig.add({
    id: 'cabin4', parent: 'yard4', target: toWorld(DISC[0] - 0.86, DISC[1], 1.8 * CELL), yaw: -HALF + 0.06, pitch: 0.13, dist: 2.8,
    yawRange: 0.5, pitchMin: 0.0, pitchMax: 0.6, distMin: 1.3, distMax: 3.4,
  });
  rig.add({ id: 'fin4', parent: null, target: yard.tip.clone().add(new THREE.Vector3(-0.02, 0.02, -0.28)), yaw: -HALF + 0.35, pitch: 0.16, dist: 1.75, yawRange: 0.5, pitchMin: 0.05, pitchMax: 0.8, distMin: 1, distMax: 3 });
  {
    const t = yard.tip.clone().add(new THREE.Vector3(0, 0.3, 0.55));
    rig.add({ id: 'fin4b', parent: null, target: t, yaw: -2.35, pitch: 0.5, dist: 3.3, yawRange: 0.6, pitchMin: 0.2, pitchMax: 1.0, distMin: 1.5, distMax: 4.5 });
  }
  rig.add({ id: 'fin4w', parent: null, target: toWorld(3.9, 8.4, 0.78), yaw: -HALF + 0.3, pitch: 0.2, dist: 4.9, yawRange: 1.2, pitchMin: 0.1, pitchMax: 1.2, distMin: 3.5, distMax: 9 });

  // =====================================================================
  //  门
  // =====================================================================
  const setDoors = (open: boolean, dur = 0.7) => {
    if (doorsOpen === open) return Promise.resolve();
    doorsOpen = open;
    return tween(dur, (k) => {
      const v = open ? k : 1 - k;
      car.setDoors(v);
      cabinLamp.intensity = CABIN_I * v;
      cabinK = v;
    }, ease.inOutSine);
  };
  /** 近观里，只属于总览的点区一律不响 */
  const wide = () => active() && !busy && rig.current.id === 'yard4';
  const near = () => active() && !busy && rig.current.id === 'cabin4';

  input.add(car.doorHit, {
    name: '车厢后门',
    views: ['yard4'],
    enabled: () => wide() && !s.hitched,
    onClick: () => {
      if (!doorsOpen) sfx.slide(0.5, 0.7);
      void setDoors(true);
      void rig.go('cabin4', 1.0);
      if (!has('l4_told_cabin')) {
        state.set('l4_told_cabin');
        hud.say('画着车轮的那只跟着车转；最上面那根轴，连着木人。', 7);
      }
    },
  });

  // =====================================================================
  //  扳车
  // =====================================================================
  let turnGen = 0;
  let from = 0;
  let pull: THREE.Vector2 | null = null;
  let perRad = 180;
  let lastTooth = 0;
  let told: 'L' | 'R' | null = null;
  const screen = (p: THREE.Vector3) => {
    const r = stage.canvas.getBoundingClientRect();
    const v = p.clone().project(stage.camera);
    return new THREE.Vector2(((v.x + 1) / 2) * r.width, ((1 - v.y) / 2) * r.height);
  };
  const nudge = async () => {
    busy = true;
    sfx.deny();
    await tween(0.34, (k) => setTheta(0.028 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
    setTheta(0);
    busy = false;
  };
  const cheer = async () => {
    state.set(L4_FLAG.ren);
    sfx.bell(659.3, 0.16, 0, 3);
    sfx.bell(987.8, 0.12, 0.18, 3);
    sfx.solve();
    hud.say('车怎么转，木人的手都指着窗。', 5);
    await tween(0.7, (k) => glowAll(k), ease.out);
    await wait(1.2);
    await tween(1.6, (k) => glowAll(1 - k), ease.inOutSine);
  };
  let won = 0;
  const glowAll = (k: number) => {
    won = k;
    car.train.glow(k * 0.8);
    yard.discGlow.opacity = 0.9 * k;
  };
  /** 转到了哪一边 */
  const reach = (side: 'L' | 'R') => {
    if (side === 'L' ? s.left : s.right) return;
    const was = repaired(s);
    go({ do: 'turn', side });
    if (!was && repaired(s)) void cheer();
  };
  const letGo = async () => {
    const gen = ++turnGen;
    const t0 = theta;
    const slots = slotsOf(s);
    if (Math.abs(t0) > 0.5) {
      if (!steady(slots)) hud.say(fault(slots), 4.5);
      else if (!repaired(s)) hud.say(s.left ? '这回手没有动。再往右转转看。' : s.right ? '这回手没有动。再往左转转看。' : '再转大一点看看。', 4);
    }
    told = null;
    // 松手慢慢回正
    await tween(0.35 + Math.abs(t0) * 0.75, (k) => {
      if (gen === turnGen) turnTo(t0 * (1 - k));
    }, ease.inOutSine);
  };
  const turnTo = (t: number) => {
    setTheta(t);
    const tooth = Math.round(t / 0.13);
    if (tooth !== lastTooth) {
      lastTooth = tooth;
      sfx.gear(0.55);
    }
  };
  const grabbed = (d: DragCtx) => {
    turnGen++;
    from = theta;
    pull = null;
    if (s.hitched) {
      hud.say('后面挂着鼓车，车转不了身。', 3.5);
      return;
    }
    if (s.wedge === 'car') {
      void nudge();
      hud.say('转不动。右边的轮子下面塞着一块木楔。', 3.6);
      return;
    }
    // 屏幕上往哪边拖算右转：看抓着的这一点朝哪边走
    const c = car.root.position;
    const p = d.point.clone();
    const turnedBy = (a: number) => p.clone().sub(c).applyAxisAngle(new THREE.Vector3(0, 1, 0), -a).add(c);
    const v = screen(turnedBy(0.06)).sub(screen(turnedBy(-0.06)));
    perRad = THREE.MathUtils.clamp(v.length() / 0.12, 95, 140);
    pull = v.normalize();
    // 抓得太靠近转轴、或者正好朝着镜头走：就按左右拖
    if (v.lengthSq() < 0.5 || Math.abs(pull.x) < 0.35) pull.set(Math.sign(pull.x) || 1, 0);
  };
  const dragging = (d: DragCtx) => {
    if (!pull) return;
    const a = THREE.MathUtils.clamp(from + (d.totalDx * pull.x + d.totalDy * pull.y) / perRad, -HALF, HALF);
    turnTo(a);
    if (Math.abs(a) >= TURNED) {
      const side = a < 0 ? 'L' : 'R';
      if (told !== side) {
        told = side;
        reach(side);
      }
    }
  };
  let grabHover = false;
  for (const h of car.grabs)
    input.add(h, {
      name: '车辕',
      views: VIEWS,
      enabled: () => active() && !busy,
      cursor: 'grab',
      onHover: (on) => (grabHover = on),
      onDragStart: grabbed,
      onDrag: dragging,
      onDragEnd: (d) => {
        if (pull) {
          pull = null;
          if (d.click && Math.abs(theta) < 0.05) hud.say('按住它，往左、往右拖。', 3);
          void letGo();
        }
      },
    });

  // =====================================================================
  //  齿轮
  // =====================================================================
  const refit = async () => {
    busy = true;
    const slots = slotsOf(s);
    car.spare.visible = s.gear.chi36a === 'door';
    yard.rackGear.visible = s.gear.chi36b === 'rack';
    const step = car.train.refit(slots);
    const t0 = theta;
    await tween(0.5, (k) => {
      step(k);
      if (t0) setTheta(t0 * (1 - k));
    }, ease.inOut);
    step(1);
    setTheta(0);
    if (slots.some(Boolean)) sfx.gear(1);
    busy = false;
  };
  const putGear = (g: Gear, slot: Slot) => {
    turnGen++;
    const old = slotsOf(s)[slot];
    const r = go({ do: 'put', gear: g, slot });
    if (r.why) return;
    sfx.clunk(0.7);
    hold(old && old !== g ? old : null);
    void refit();
  };
  const takeGear = (g: Gear) => {
    turnGen++;
    if (go({ do: 'take', gear: g }).why) return;
    sfx.pickup();
    hold(g);
    void refit();
  };
  const heldGear = (): Gear | null => (GEARS as readonly string[]).includes(inv.held ?? '') ? (inv.held as Gear) : null;
  let carrying: Gear | null = null;
  const boardPoint = (d: DragCtx): [number, number] | null => {
    // 指针落在齿轮平面上的哪儿（车身本地）
    car.body.updateWorldMatrix(true, false);
    const o = car.body.localToWorld(new THREE.Vector3(0, 0, GEAR_Z - 0.14));
    const n = car.body.localToWorld(new THREE.Vector3(0, 0, GEAR_Z - 1.14)).sub(o).normalize();
    const p = d.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), new THREE.Vector3());
    if (!p) return null;
    car.body.worldToLocal(p);
    return [p.x, p.y];
  };
  car.train.hits.forEach((h, i) => {
    const slot = i as Slot;
    input.add(h, {
      name: slot === MAN ? '木人的轴' : '中间的轴',
      views: ['cabin4'],
      enabled: near,
      cursor: 'pointer',
      onDragStart: () => {
        carrying = slotsOf(s)[slot];
      },
      onDrag: (d) => {
        if (!carrying) return;
        const p = boardPoint(d);
        if (p) car.train.lift(carrying, p);
      },
      onDragEnd: (d) => {
        const g = carrying;
        carrying = null;
        car.train.lift(null);
        if (!g || d.click || d.cancelled) return;
        const p = boardPoint(d);
        // 松在哪根轴附近就套上哪根；松在外头就取下来拿着
        let best: Slot | null = null, bd = 0.34;
        if (p)
          for (const k of [0, 1, 2] as const) {
            const q = car.train.at(k);
            const l = Math.hypot(p[0] - q[0], p[1] - q[1]);
            if (l < bd) [best, bd] = [k, l];
          }
        if (best === null) takeGear(g);
        else if (best !== slot) putGear(g, best);
        else void refit();
      },
      onClick: () => {
        const g = heldGear();
        if (g) return putGear(g, slot);
        const there = slotsOf(s)[slot];
        if (there) return takeGear(there);
        sfx.tick();
        hud.say(inHand(s).some((x) => x !== L4_ITEM.xie) ? '这根轴空着。先在右边选中一只齿轮，再点它。' : '这根轴空着。', 3);
      },
    });
  });
  input.add(car.train.driveHit, {
    name: '车轮的齿轮',
    views: ['cabin4'],
    enabled: near,
    cursor: 'pointer',
    onClick: () => {
      sfx.tick();
      hud.say('这只铸死在车轮的轴上，拆不下来。车转多少，它就转多少。', 4);
    },
  });
  input.add(car.spareHit, {
    name: '门里的齿轮',
    views: ['cabin4'],
    enabled: () => near() && s.gear.chi36a === 'door',
    onClick: () => takeGear('chi36a'),
  });
  input.add(yard.rackHit, {
    name: '工具架',
    views: ['yard4'],
    enabled: () => wide() && s.gear.chi36b === 'rack',
    onClick: () => takeGear('chi36b'),
  });
  input.add(car.figureHit, {
    name: '木人',
    views: VIEWS,
    enabled: () => active() && !busy,
    onClick: () => {
      sfx.tick();
      hud.say('木人伸着手，指着窗。', 3);
    },
  });

  // =====================================================================
  //  木楔
  // =====================================================================
  const slideWedge = (w: THREE.Group, out: boolean) => {
    const x0 = 1.12;
    w.visible = true;
    return tween(0.36, (k) => {
      const v = out ? k : 1 - k;
      w.position.x = x0 + 0.9 * v;
      w.position.y = 0.12 * Math.sin(v * Math.PI);
    }, out ? ease.in : ease.out).then(() => {
      if (out) w.visible = false;
      w.position.set(x0, 0, w.position.z);
    });
  };
  const pullWedge = async (at: 'car' | 'drum') => {
    if (busy || s.wedge !== at) return;
    const r = act(s, { do: 'pull' });
    if (r.why) return;
    busy = true;
    sfx.slide(0.3, 1);
    if (r.then === 'go') {
      s = r.s;
      await slideWedge(wedges[at], true);
      sfx.clunk(1);
      await drive();
      return;
    }
    s = r.s;
    save();
    await slideWedge(wedges[at], true);
    inv.refresh(L4_ITEM.xie);
    if (r.then === 'fall') {
      await lurch(1);
      hud.say('锤落了下来，鼓车往前窜了一截，又滑了回来。它还没有挂上指南车。', 5);
    } else {
      sfx.pickup();
      if (lift > 0) await dropWeight();
      hud.say('木楔抽出来了。', 2.6);
    }
    busy = false;
  };
  const putWedge = async (at: 'car' | 'drum') => {
    if (busy) return;
    if (s.wedge === at) return void pullWedge(at);
    if (s.wedge !== 'hand') {
      hud.say('这只轮子下面空着。木楔塞在另一辆车的轮子下面。', 3.6);
      return;
    }
    if (!inv.use(L4_ITEM.xie, true)) return;
    busy = true;
    turnGen++;
    setTheta(0);
    go({ do: 'wedge', at });
    inv.refresh();
    await slideWedge(wedges[at], false);
    sfx.clunk(0.8);
    hud.say('木楔塞紧了，轮子滚不动了。', 3);
    busy = false;
  };
  (['car', 'drum'] as const).forEach((k, i) => {
    input.add(wedgeHits[i], { name: '木楔', views: ['yard4'], enabled: () => wide() && s.wedge === k, onClick: () => void pullWedge(k) });
  });
  for (const h of car.wheelHits) input.add(h, { name: '指南车的轮子', views: ['yard4'], enabled: wide, onClick: () => void putWedge('car') });
  for (const h of drum.wheelHits) input.add(h, { name: '鼓车的轮子', views: ['yard4'], enabled: wide, onClick: () => void putWedge('drum') });

  // =====================================================================
  //  鼓车：挂上、解开、摇锤
  // =====================================================================
  /** 停车处 → 小石盘 → 转向东；k 从 0 到 1 */
  const spur = (k: number): [Placed, number, number] => {
    const L = PARK.y - DISC[1];
    const cut = 0.68;
    const go1 = ease.inOutSine(Math.min(1, k / cut));
    const t = ease.inOutSine(Math.max(0, (k - cut) / (1 - cut)));
    return [{ x: PARK.x, y: PARK.y - L * go1, ang: Math.PI - HALF * t }, L * go1, -HALF * t];
  };
  const hitch = async () => {
    const r = act(s, { do: 'hitch' });
    if (r.why === 'drumWedged') {
      sfx.deny();
      hud.say('推不动，它轮子下面塞着木楔。', 3.4);
      return;
    }
    if (r.why) return;
    busy = true;
    turnGen++;
    setTheta(0);
    s = r.s;
    save();
    if (doorsOpen) void setDoors(false, 0.5);
    sfx.stone(1.4);
    await tween(2.1, (k) => setDrum(...spur(k)), ease.linear);
    await tween(0.4, (k) => drum.setBar(k), ease.in);
    sfx.latch();
    state.set(L4_FLAG.gua);
    hud.say('「嗒」，鼓车挂在了指南车后面。', 3);
    busy = false;
  };
  const unhitch = async () => {
    const r = act(s, { do: 'unhitch' });
    if (r.why === 'wound') return void hud.say('重锤还吊着，车憋着劲，解不开。', 3.4);
    if (r.why === 'drumWedged') return void hud.say('鼓车轮子下面塞着木楔，推不开。', 3.4);
    if (r.why) return;
    busy = true;
    s = r.s;
    save();
    sfx.click(1);
    await tween(0.35, (k) => drum.setBar(1 - k), ease.out);
    sfx.stone(1.2);
    await tween(1.8, (k) => setDrum(...spur(1 - k)), ease.linear);
    hud.say('鼓车解开，推回了原处。', 3);
    busy = false;
  };
  const drumClick = () => {
    if (inv.held === L4_ITEM.xie) return void putWedge('drum');
    if (s.hitched) return void hud.say('鼓车挂好了。要解开它，点两辆车中间的那根杆。', 3.6);
    void hitch();
  };
  input.add(drum.hit, { name: '鼓车', views: ['yard4'], enabled: wide, fallback: true, onClick: drumClick });
  input.add(drum.barHit, { name: '鼓车的杆', views: ['yard4'], enabled: wide, onClick: () => void (s.hitched ? unhitch() : drumClick()) });

  /** 两辆车（或者单一辆鼓车）往前窜 d 格 */
  const roll = (d: number) => {
    if (s.hitched) {
      setCar(routeAt(d), 0, d);
      setDrum(followAt(d), d);
    } else setDrum({ ...PARK, y: PARK.y - d }, d);
  };
  const dropWeight = async () => {
    const l0 = lift;
    if (l0 <= 0) return;
    await tween(0.16 + 0.3 * l0, (k) => setLift(l0 * (1 - k)), ease.in);
    sfx.clunk(1);
  };
  /** 锤落下来，推着车往前窜一截；然后滑回原处 */
  const lurch = async (reach: number) => {
    const l0 = lift;
    sfx.stone(0.5);
    await tween(0.55, (k) => {
      setLift(l0 * (1 - k));
      roll(reach * k);
    }, ease.out);
    sfx.clunk(1);
    drum.beat();
    sfx.drum(0.4);
    await wait(0.35);
    await tween(0.8, (k) => roll(reach * (1 - k)), ease.inOutSine);
  };
  let winding = false;
  /** 没顶住轮子：摇起来的这点劲 */
  let slack = 0;
  const slip = async () => {
    winding = false;
    busy = true;
    const l0 = lift, r0 = slack * 0.8;
    slack = 0;
    await tween(0.35, (k) => {
      setLift(l0 * (1 - k));
      roll(r0 * (1 - k));
    }, ease.in);
    sfx.clunk(1);
    hud.say('轮子没有东西顶着：锤刚吊起来，车就往前滚，锤又落了回去。', 5);
    busy = false;
  };
  let windTick = 0;
  input.add(drum.crankHit, {
    name: '摇柄',
    views: ['yard4'],
    enabled: wide,
    cursor: 'grab',
    onDragStart: () => {
      if (s.wound) return void hud.say('重锤已经到顶了。', 2.6);
      winding = true;
    },
    onDrag: () => {},
    onDragEnd: () => {
      if (!winding) return;
      winding = false;
      if (!braced(s)) void slip();
      else if (lift < 1) {
        sfx.tick();
        hud.say('按住摇柄别松，一直摇到顶。', 3);
      }
    },
  });
  const wind = (dt: number) => {
    if (!winding || busy) return;
    if ((windTick += dt) > 0.16) {
      windTick = 0;
      sfx.gear(0.8);
    }
    if (braced(s)) {
      setLift(Math.min(1, lift + dt / 3));
      if (lift >= 1) {
        winding = false;
        go({ do: 'wind' });
        state.set(L4_FLAG.shang);
        sfx.latch();
        hud.say(s.hitched ? '「嗒」，重锤到顶了。车憋着劲，只差轮子下面那块木楔。' : '「嗒」，重锤到顶了。可是鼓车还没有挂上指南车。', 5);
      }
    } else {
      slack = Math.min(1, slack + dt / 0.9);
      setLift(0.24 * slack);
      roll(0.8 * slack);
      if (slack >= 1) void slip();
    }
  };

  // =====================================================================
  //  车自己走
  // =====================================================================
  /** 镜头跟车：直接写机位的四个数，收尾时 rig.go 能从这儿接着走 */
  interface Pose { t: THREE.Vector3; yaw: number; pitch: number; dist: number }
  const cam: Pose = { t: new THREE.Vector3(), yaw: 0, pitch: 0, dist: 0 };
  const film = () => {
    cam.t.copy(rig.target);
    [cam.yaw, cam.pitch, cam.dist] = [rig.yaw, rig.pitch, rig.dist];
    rig.override = (c) => {
      const cp = Math.cos(cam.pitch);
      c.position.set(cam.t.x + cam.dist * Math.sin(cam.yaw) * cp, cam.t.y + cam.dist * Math.sin(cam.pitch), cam.t.z + cam.dist * Math.cos(cam.yaw) * cp);
      c.lookAt(cam.t);
      rig.target.copy(cam.t);
      [rig.yaw, rig.pitch, rig.dist] = [cam.yaw, cam.pitch, cam.dist];
    };
  };
  const sm = (a: number, b: number, x: number) => ease.inOutSine(THREE.MathUtils.clamp((x - a) / (b - a), 0, 1));
  /** 走到 d 时镜头该在哪 */
  const follow = (d: number): Pose => {
    const c = routeAt(d), f = followAt(d);
    const k = sm(ROUTE_LEN - 9, ROUTE_LEN - 1, d);
    const t = toWorld(c.x * 0.68 + f.x * 0.32, c.y * 0.68 + f.y * 0.32, 0.74 + 0.1 * k);
    return { t, yaw: YAW + 0.02 * k, pitch: 0.4 - 0.12 * k, dist: 5.3 - 0.4 * k };
  };
  const start = { t: new THREE.Vector3(), yaw: 0, pitch: 0, dist: 0 };
  const filmTo = (p: Pose, k: number) => {
    cam.t.lerpVectors(start.t, p.t, k);
    cam.yaw = start.yaw + (p.yaw - start.yaw) * k;
    cam.pitch = start.pitch + (p.pitch - start.pitch) * k;
    cam.dist = start.dist + (p.dist - start.dist) * k;
  };
  const mark = () => {
    start.t.copy(cam.t);
    [start.yaw, start.pitch, start.dist] = [cam.yaw, cam.pitch, cam.dist];
  };
  let sunOn = DISC as readonly [number, number];
  const travel = (d: number) => {
    const p = routeAt(d);
    setCar(p, p.ang - HALF, d);
    const f = followAt(d);
    setDrum(f, d, f.ang - HALF);
    sunOn = [p.x, p.y];
  };
  /** 存档还停在抽楔之前（pullWedge 没有 save）：路上刷新页面，回到「只差抽掉木楔」那一步 */
  async function drive(): Promise<void> {
    busy = true;
    input.locked = true;
    inv.drop();
    const ok = steady(slotsOf(s));
    film();
    mark();
    const T = ok ? 18 : 13;
    let beat = 0;
    let tooth = 0;
    sfx.stone(1.2);
    hud.say('木楔一抽，重锤往下坠，车自己走了。', 3.6);
    await tween(T, (u) => {
      // 起步、收尾慢，中间匀着走
      const e = 0.09;
      const v = 1 / (1 - e);
      const k = u < e ? (v * u * u) / (2 * e) : u > 1 - e ? 1 - (v * (1 - u) * (1 - u)) / (2 * e) : v * (u - e / 2);
      const d = ROUTE_LEN * k;
      travel(d);
      setLift(1 - k);
      filmTo(follow(d), sm(0, 0.14, u));
      const b = Math.floor(k * 8 + 0.02);
      if (b > beat) {
        beat = b;
        drum.beat();
        void wait(0.2).then(() => sfx.drum(0.55));
      }
      const g = Math.floor(d / 0.5);
      if (g !== tooth) {
        tooth = g;
        sfx.gear(0.3);
      }
    }, ease.linear);
    sfx.clunk(0.8);
    if (ok) {
      s = readState(SOLVED);
      await finale();
      return;
    }
    // 没修好：手对不上承口，车顺着辙滑回棚里
    const why = fault(slotsOf(s));
    mark();
    const look: Pose = { t: yard.tip.clone().add(new THREE.Vector3(-0.1, -0.12, -0.5)), yaw: YAW, pitch: 0.26, dist: 2.9 };
    await tween(1.3, (k) => filmTo(look, k), ease.inOutSine);
    sfx.deny();
    hud.say('手没有对上铜口。' + why, 5.5);
    await wait(3.6);
    s = returned(s);
    save();
    mark();
    sfx.stone(1.4);
    await tween(4.6, (u) => {
      const k = ease.inOutSine(u);
      const d = ROUTE_LEN * (1 - k);
      travel(d);
      filmTo(follow(d), sm(0, 0.25, u));
    }, ease.linear);
    settleSoft();
    mark();
    const y = rig.views.get('yard4')!;
    await Promise.all([
      tween(1.2, (k) => filmTo({ t: y.target, yaw: y.yaw, pitch: y.pitch, dist: y.dist }, k), ease.inOutSine),
      (async () => {
        await tween(0.3, (k) => drum.setBar(1 - k), ease.out);
        await tween(1.5, (k) => setDrum(...spur(1 - k)), ease.linear);
      })(),
    ]);
    rig.override = null;
    rig.snap('yard4');
    inv.refresh(L4_ITEM.xie);
    hud.say('车退回了棚里。齿轮还得改。', 4.5);
    input.locked = false;
    busy = false;
  }
  const settleSoft = () => {
    setTheta(0);
    setLift(0);
    sunOn = DISC;
  };

  // =====================================================================
  //  结局：手落进承口，晨光照过来
  // =====================================================================
  let finSun = false;
  async function finale(): Promise<void> {
    if (ctx.lensOn) hud.onLens?.();
    state.batch(() => {
      state.set(L4_FLAG.finale);
      state.set(L4_FLAG.ren);
      state.set(L4_SAVE.state, { ...s, gear: { ...s.gear } });
      state.items = state.items.filter((i) => L4_KEEP.includes(i));
    });
    inv.held = null;
    inv.refresh();
    await wait(0.3);
    rig.override = null;
    // 1. 平看木人、引臂、承口
    await rig.go('fin4', 1.5);
    await wait(0.2);
    const up = yard.socket.userData.up as number;
    await tween(0.7, (k) => (yard.socket.position.y = up - 0.32 * k), ease.in);
    sfx.latch();
    void tween(0.9, (k) => (yard.socketFlash.intensity = 6 * (1 - k) * (1 - k)), ease.out);
    hud.say('「嗒」，木人的手落进了铜口。', 3);
    await wait(1.4);
    // 2. 屋里暗下去，窗光收成一束，落在承口上；圭梁上一线晨光往窗那头爬
    finSun = true;
    const sunFrom = st.sun.target.position.clone();
    const ang0 = st.sun.angle;
    const m = room.mood;
    const m0 = { key: m.key, fill: m.fill, hemi: m.hemi, env: m.env };
    const gm = yard.beamGlow.material as THREE.MeshBasicMaterial;
    sfx.bell(659.3, 0.1, 0.4, 3);
    aimShaft(yard.tip, st.sun.position);
    shaft.visible = true;
    void wait(3.2).then(() => rig.go('fin4b', 2.4));
    void tween(4.2, (k) => {
      shaftMat.opacity = 0.12 * k;
      st.sun.target.position.lerpVectors(sunFrom, yard.tip, k);
      st.sun.angle = ang0 + (0.035 - ang0) * k;
      st.sun.intensity = SUN_I + (18 - SUN_I) * k;
      m.key = m0.key * (1 - 0.6 * k);
      m.fill = m0.fill * (1 - 0.6 * k);
      m.hemi = m0.hemi * (1 - 0.55 * k);
      m.env = m0.env * (1 - 0.5 * k);
      kick.i = KICK_I * (1 - 0.65 * k);
      room.applyMood();
    }, ease.inOutSine);
    await wait(4.0);
    await tween(2.8, (k) => {
      yard.beamGlow.scale.y = Math.max(0.001, k);
      gm.opacity = 0.75;
    }, ease.inOutSine);
    await wait(0.8);
    // 3. 全景：梁侧刻字显出来，鼓敲八下
    await rig.go('fin4w', 2.6);
    void tween(2.8, (k) => ((yard.inscription.material as THREE.MeshBasicMaterial).opacity = k * 0.95), ease.inOutSine);
    hud.say('抽掉轮下的木楔，车就上路。古人把动身叫「发轫」。', 5);
    for (let i = 0; i < 8; i++) {
      drum.beat();
      await wait(0.2);
      sfx.drum(0.5);
      await wait(0.26);
    }
    sfx.bell(1318.5, 0.18, 0, 4);
    await wait(2.2);
    hud.setChrome(false);
    sfx.finale();
    busy = false;
    const pick = await closing(ctx, 4, '留在台前');
    input.locked = false;
    hud.setEnded(nextChapter(ctx, 5));
    if (pick === 'next') ctx.startL5?.();
  }

  // =====================================================================
  //  每帧
  // =====================================================================
  const shown = () => started() || has('l3_finale');
  let clock = 0;
  const hot = new THREE.Color();
  stage.onUpdate((dt: number) => {
    const on = shown();
    st.couch.visible = yard.root.visible = car.root.visible = drum.root.visible = on;
    for (const c of candles) c.visible = on && !has('l6_start');
    const lit = started() && !has('l5_start') && !has('l6_start');
    if (!lit) return;
    clock += dt;
    drum.update(dt);
    wind(dt);
    // 主光跟着镜头走
    const cp = stage.camera.position;
    const far = Math.max(1, (cp.distanceTo(rig.target) + 3) / 6.6);
    kickOff.copy(kick.at).applyQuaternion(stage.camera.quaternion);
    kicker.position.copy(cp).add(kickOff);
    kicker.distance = 9 * far;
    nearK += ((rig.current.id === 'cabin4' ? cabinK : 0) - nearK) * Math.min(1, dt * 4);
    kicker.intensity = kick.i * Math.pow(far, 0.4) * (1 - 0.72 * nearK);
    // 车尾那盏灯平时留一点：斜着擦过门扇，雕花和框才分得出层次
    cabinLamp.intensity = finSun ? 0 : CABIN_I * Math.max(cabinK, 0.42);
    // 窗光：跟着车
    if (!finSun) {
      const p = toWorld(sunOn[0], sunOn[1] - 1.6, 0);
      st.sun.target.position.lerp(p, 1 - Math.exp(-dt * 3));
      st.sun.angle = Math.atan(3.3 / st.sun.position.distanceTo(st.sun.target.position));
    }
    yard.sunbeam.opacity = finSun ? Math.max(0, yard.sunbeam.opacity - dt * 0.2) : 0.1 + 0.45 * won;
    st.air(finSun ? 0 : 1 - 0.6 * nearK, clock);
    // 能抓的地方缓缓地亮：木楔、没转过车时的把手、上好劲以后的木楔
    const pulse = 0.5 + 0.5 * Math.sin(clock * 2.6);
    const idle = active() && !busy;
    const g = !idle || s.hitched ? 0 : grabHover ? 0.3 : s.wedge !== 'car' && !s.left && !s.right ? 0.04 + 0.12 * pulse : 0;
    for (const m of car.grips) ((m as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.copy(hot.setRGB(0.6 * g, 0.24 * g, 0.07 * g));
    const w = idle && s.wound && s.hitched ? 0.12 + 0.2 * pulse : 0.03;
    for (const k of ['car', 'drum'] as const) (wedges[k].userData.mat as THREE.MeshStandardMaterial).emissive.setRGB(0.6 * w, 0.32 * w, 0.12 * w);
    wellLamp.intensity = has(L4_FLAG.finale) ? 0.12 : 0.4;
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
  const carry = () => {
    save();
    inv.drop();
    inv.refresh();
  };

  ctx.startL4 = passage(ctx, 4, 'yard4', () => {
    ctx.l3?.dormant();
    begin();
    carry();
  }, () => {
    sfx.pluck(880, 0.1, 0.2);
    hud.say('窗下停着师父的指南车。照说车怎么转，车上木人的手都该指着窗。', 7);
  });

  const handedOff = has('l5_start') || has('l6_start');
  if (has(L4_FLAG.finale)) {
    // 通关以后读档：车停在窗下，手在承口里
    travel(ROUTE_LEN);
    drum.setBar(1);
    wedges.car.visible = wedges.drum.visible = false;
    setLift(0);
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
  } else st.aim(toWorld(DISC[0], DISC[1] - 1.6), 3.3);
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
  if (import.meta.env.DEV) (window as unknown as { __l4: unknown }).__l4 = { car, yard, drum, st, kicker, kick, get s() { return s; } };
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
}
