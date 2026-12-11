import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { hitMat } from '../mats';
import type { Room } from '../room';
import { bronzeMat, buildCar, buildDrumCart, lacquerMat, placeSmallWheel } from './car4';
import { Driver } from './drive4';
import {
  atDock,
  atPlate,
  dockArrival,
  dockSolved,
  DOCK_START,
  DRUM_CART,
  figureDir,
  HANG_START,
  type Hang,
  hangRight,
  hangSolved,
  hangWheel,
  hintsL4,
  isArc,
  isPivot,
  L4_DOCK,
  L4_FLAG,
  L4_ITEM,
  L4_SAVE,
  L4_YARD,
  L4_YARD_HITCHED,
  type Move,
  outOfShed,
  pinFits,
  PLATE,
  plateOpens,
  type Pose,
  SHED_START,
  WU,
  XIANG24,
  XIAONAN,
} from './logic';
import { buildStation4, PLINTH_H, place, toLogic, toWorld, TOP } from './station4';
import { buildYard, ROSE } from './yard4';

/**
 * 第四关《指南》：书斋东南角矮榻上的车场（设计见 docs/levels/L4/DESIGN.md，纯逻辑在 ./logic.ts）。
 *
 * G3 垂直切片：指南车本体（车厢揭开的齿轮、绳、坠子）、离合、出棚、入台做到成品；
 * 车场、台先灰盒（入台的碰撞、虚影、接触点、悔一步能玩）；校车、挂鼓车、开到台门、结局有形，G4 打磨。
 */

/** 这一关带进来的东西 */
const L4_KEEP = ['lens'];
/** 能拖车的机位 */
const DRIVE_VIEWS = ['yard4', 'car4', 'dock4', 'rose4'];

export function hints4(ctx: Ctx): string[] {
  return hintsL4((f) => ctx.state.has(f));
}

export function buildLevel4(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const scene = stage.scene;
  const has = (f: string) => state.has(f);
  const started = () => has(L4_FLAG.start);
  const active = () => started() && !has(L4_FLAG.finale);

  // =====================================================================
  //  器物
  // =====================================================================
  const st = buildStation4(ctx);
  st.setDawn(0);
  const yard = buildYard(ctx, { yard: L4_YARD });
  const car = buildCar(ctx);
  scene.add(car.root);
  const drum = buildDrumCart(ctx);
  scene.add(drum.root);
  const DRUM_HOME = { x: DRUM_CART[0], y: DRUM_CART[1], ang: 0 };
  /** 车进台以后鼓车解下来，停在台门外东边（结局的全景里看得见它） */
  const DRUM_PARK = { x: 10.2, y: -2.4, ang: -0.45 };
  /** 结局：台门再开，鼓车进来停在东边石板上、对着台击鼓 */
  const DRUM_FIN = { x: 8.55, y: 5.4, ang: -0.18 };
  place(drum.root, DRUM_HOME);
  // 榻上台边一支烛（夜里点的，天亮了还没灭，烧得只剩一截）：给台和车上的铜一点暖的局部光
  const lamp4 = (() => {
    const p = toWorld(14.4, 12.6);
    const g = room.addCandle(p.x, p.z, 0.9, 55);
    g.position.y = TOP - PLINTH_H - 0.12;
    g.scale.setScalar(0.8);
    g.visible = false;
    return g;
  })();
  // 台西边再一支（入台时沙、石、台口都要看得清；窗光只照台那一角）
  const lamp4w = (() => {
    const p = toWorld(-11.2, 7.5);
    const g = room.addCandle(p.x, p.z, 1.1, 75);
    g.position.y = TOP - PLINTH_H - 0.12;
    g.scale.setScalar(0.8);
    g.visible = false;
    return g;
  })();
  // 主光：在镜头左上前方一盏暖灯（只照到眼前一小片，衰减到 9 米），让主体有受光面和铜的亮边
  const KICK_I = 140;
  const kick = { i: KICK_I, at: new THREE.Vector3(-3, 3.5, -2.5) };
  const kicker = new THREE.PointLight(0xffd6a0, 0, 9, 2);
  stage.scene.add(kicker);
  const kickOff = new THREE.Vector3();
  // 结局：窗外晨光收成一束，斜落到圭梁头上（看得见的一道光柱：窗那头淡，落点那头亮、收窄）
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
    const t = new THREE.CanvasTexture(c);
    // 几层套着的锥：中间亮、边上虚（不是一根硬边的白锥）
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.5, 0.17), alphaMap: t, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: false });
    const m = new THREE.Group();
    for (const k of [1, 0.66, 0.4, 0.22]) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * k, 0.6 * k, 1, 32, 1, true), mat);
      cone.renderOrder = 6;
      m.add(cone);
    }
    m.visible = false;
    stage.scene.add(m);
    return m;
  })();
  const shaftMat = (shaft.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
  /** 光柱从窗的方向落到 tip，长 len 米 */
  const aimShaft = (tip: THREE.Vector3, from: THREE.Vector3, len = 7) => {
    const dir = from.clone().sub(tip).normalize();
    shaft.position.copy(tip).addScaledVector(dir, len / 2);
    shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate()); // 细头（+Y）朝落点
    shaft.scale.set(1, len, 1);
  };
  /** 结局接管窗光（不再按阶段摆） */
  let finSun = false;
  const shown = () => started() || has('l3_finale');

  // 校南处南边一只小书几，几上一卷书：卷面是师父的试车记，轴头里卡着一枚铜辖。
  // （原来放在屋里的书案上，离车场二十多米、总览里看不见，冷玩代理找不到——G5 第一轮挪到车场里，开局总览、校南处都看得见）
  const SCROLL_YAW = 0; // 小几顺着车场的格子摆，机位从南边看；卷朝机位摊开
  const SCROLL_S = 0.42;
  const scrollAt = toWorld(5, -13.4, 0);
  let deskScroll: THREE.Object3D | null = null;
  {
    const lac = lacquerMat(0.7, true);
    const ji = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.06, 0.84), lac);
    top.position.y = 0.3;
    ji.add(top);
    // 两头微翘的翘头
    for (const sx of [-1, 1]) {
      const q = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.84), lac);
      q.position.set(sx * 0.6, 0.35, 0);
      ji.add(q);
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.06), lac);
        leg.position.set(sx * 0.52, 0.14, sz * 0.34);
        ji.add(leg);
      }
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.82), lac);
      foot.position.set(sx * 0.52, 0.02, 0);
      ji.add(foot);
    }
    ji.position.copy(scrollAt);
    ji.rotation.y = SCROLL_YAW + Math.PI;
    ji.traverse((o) => ((o as THREE.Mesh).castShadow = (o as THREE.Mesh).receiveShadow = true));
    scene.add(ji);
    let src: THREE.Object3D | null = null;
    room.props.children.forEach((c) => {
      if (c instanceof THREE.Group && Math.abs(c.position.x - 6.6) < 0.01 && Math.abs(c.position.z - 0.9) < 0.01) src = c;
    });
    if (src) {
      const sc = (src as THREE.Object3D).clone();
      sc.scale.setScalar(SCROLL_S);
      // 卷搁在几的后半（朝机位摊开时，纸落在几面上）
      const back = new THREE.Vector3(Math.sin(SCROLL_YAW + Math.PI), 0, Math.cos(SCROLL_YAW + Math.PI)).multiplyScalar(0.24);
      sc.position.copy(scrollAt).add(back).add(new THREE.Vector3(0, 0.33 + 0.14 * SCROLL_S, 0));
      sc.rotation.set(0, SCROLL_YAW + Math.PI, 0);
      scene.add(sc);
      deskScroll = sc;
    }
    const showJi = () => {
      const on = started() || has('l3_finale');
      ji.visible = on;
      if (deskScroll && !has(L4_FLAG.scroll)) deskScroll.visible = on;
    };
    stage.onUpdate(showJi);
  }

  // =====================================================================
  //  机位
  // =====================================================================
  const centre = toWorld(4, -2, 0.3);
  // 总览：从东南低一点看，车棚和车在前、台在后（主角占得住画面，看得出是座上的小样）
  const yardView = rig.add({ id: 'yard4', parent: null, target: toWorld(3, -5.2, 0), yaw: 0.75, pitch: 0.5, dist: 4.5, yawRange: Infinity, pitchMin: 0.28, pitchMax: 1.15, distMin: 3.5, distMax: 19 });
  void centre;
  const carView = rig.add({ id: 'car4', parent: 'yard4', target: new THREE.Vector3(), yaw: 0.55, pitch: 0.42, dist: 3.6, yawRange: 2.6, pitchMin: 0.05, pitchMax: 1.3, distMin: 2.2, distMax: 6.5, label: '指南车' });
  const cabinView = rig.add({ id: 'cabin4', parent: 'car4', target: new THREE.Vector3(), yaw: 2.4, pitch: 0.78, dist: 1.75, yawRange: 1.2, pitchMin: 0.5, pitchMax: 1.5, distMin: 1.2, distMax: 3.2, label: '车厢' });
  const roseView = rig.add({ id: 'rose4', parent: 'yard4', target: toWorld(ROSE.x - 1.0, ROSE.y, 0.45), yaw: 1.05, pitch: 0.55, dist: 3.9, yawRange: 1.4, pitchMin: 0.45, pitchMax: 1.45, distMin: 2.2, distMax: 7, label: '校南处' });
  // 台：从东南压低了斜看（四分之三侧视），盯着车和台之间，跟着车走
  // 入台的规划机位：一个画面里看得见车、整片沙、东边石板、台口和外沿；不跟车（规划时画面要稳）。要凑近看车切「指南车」
  rig.add({ id: 'dock4', parent: 'yard4', target: toWorld(4.6, 4.6, 0.1), yaw: 1.2, pitch: 0.86, dist: 8.8, orbit: false, yawRange: 1.2, pitchMin: 0.45, pitchMax: 1.4, distMin: 5.5, distMax: 11, label: '台' });
  // 机位留出卷摊开后的整张纸和两头轴（铜辖从右头滑出来）
  rig.add({ id: 'desk4', parent: 'yard4', target: scrollAt.clone().add(new THREE.Vector3(Math.sin(SCROLL_YAW) * 0.05, 0.33, Math.cos(SCROLL_YAW) * 0.05)), yaw: SCROLL_YAW, pitch: 1.0, dist: 2.0, yawRange: 0.8, pitchMin: 0.3, pitchMax: 1.2, distMin: 1.4, distMax: 3.5, label: '书几' });
  // 结局两个机位：承口近观（从东侧平看引臂和承口）、台和鼓车的全景
  const finNear = rig.add({ id: 'fin4', parent: 'dock4', target: yard.tip.clone(), yaw: 0.55, pitch: 0.12, dist: 1.5, yawRange: 0.6, pitchMin: 0.05, pitchMax: 0.8, distMin: 1, distMax: 3, label: '承口' });
  void finNear;
  // 结局中段：从东北上方看圭梁顶面，晨光一束从左边斜进来落在承口上，梁上一线晨光往北爬
  {
    const t = toWorld(5, 9.4);
    t.y = yard.tip.y + 0.62;
    rig.add({ id: 'fin4b', parent: 'dock4', target: t, yaw: 2.5, pitch: 0.6, dist: 3.2, yawRange: 0.6, pitchMin: 0.2, pitchMax: 1.0, distMin: 1.5, distMax: 4.5, label: '圭' });
  }
  // 结局全景：鼓车在前、车在台上、梁侧刻字；从东南看（避开台门门柱）
  rig.add({ id: 'fin4w', parent: 'dock4', target: toWorld(5.75, 6.75, 0.67), yaw: 0.9, pitch: 0.32, dist: 4.8, yawRange: 1.2, pitchMin: 0.2, pitchMax: 1.2, distMin: 3.5, distMax: 11, label: '台' });
  let roseWide = 0;
  const followCar = (dt = 0) => {
    const p = car.root.position;
    // 在车的机位上开车：机位跟着车走（缓一点，不晃）
    const cur = rig.current.id;
    const k = cur === 'car4' ? 0.06 : cur === 'cabin4' ? 0 : 1;
    // 车还在棚里：机位往棚门那边偏一点，拖辕出棚时门外落点的预演虚影在画里
    const inShed = !has(L4_FLAG.chu);
    if (k > 0) carView.target.lerp(new THREE.Vector3(p.x + (inShed ? 0.5 : 0), TOP + 0.75, p.z - (inShed ? 0.5 : 0)), k);
    // 总览对着车：不在总览时直接对上；在总览里开车时缓缓跟（车在画面中间、占得住）
    const yt = new THREE.Vector3(p.x, TOP + 0.35, p.z);
    if (cur !== 'yard4') yardView.target.copy(yt);
    else {
      yardView.target.lerp(yt, 0.04);
      if (!rig.busy) rig.target.copy(yardView.target);
    }
    // 校南处：浅刻的那圈和车上的木仙人一起入画（拨木人时看得见它指着哪个字）
    // G5：平时车占画面三分之一以上；举起镜子时拉远，二十四向整圈和木人一起入画（拨木人对「午」要看得见）
    const wideGoal = ctx.lensOn ? 1 : 0;
    const roseMoving = Math.abs(roseWide - wideGoal) > 0.002;
    if (roseMoving) roseWide += (wideGoal - roseWide) * Math.min(1, dt * 3);
    if (cur !== 'rose4' || roseMoving) {
      const rc = toWorld(ROSE.x, ROSE.y, 0);
      const sep = Math.hypot(p.x - rc.x, p.z - rc.z);
      const near = sep < 5;
      const w = near ? 0.6 + (0.32 - 0.6) * roseWide : 0;
      roseView.target.set(rc.x + (p.x - rc.x) * w, TOP + 0.45 + 0.95 * w, rc.z + (p.z - rc.z) * w);
      roseView.dist = near ? 2.5 + sep * 0.1 + (1.1 + sep * 0.2) * roseWide : 3.6;
      if (cur === 'rose4' && !rig.busy) rig.refit(roseView);
    }
    // 入台时车在台门里：从车的东北看（南边是台门的门柱，会挡）
    // 出了棚：从车的西北看（东南是棚门的门柱）
    if (cur !== 'car4') {
      // 棚里：从东南看，辕露在车右边、门柱在辕右边，门外落点的虚影在画里（G5：原来 0.55 辕藏在车身后；1.3 门柱挡辕）
      carView.yaw = has(L4_FLAG.lu) ? 2.25 : has(L4_FLAG.chu) ? 2.4 : 0.95;
      carView.pitch = has(L4_FLAG.chu) && !has(L4_FLAG.lu) ? 0.6 : 0.42;
    }
    car.root.updateWorldMatrix(true, true);
    cabinView.target.copy(car.body.localToWorld(car.at.inside.clone()));
    // 从车头上方斜看进车厢：滑轮、绳、小平轮都在前半，离镜头近；木仙人在画面后头不挡
    cabinView.yaw = car.root.rotation.y + 0.12;
    // 镜头停在车的机位上时，跟着机位的目标走（rig 落位后用的是自己那份 target）
    if (!rig.busy && rig.current === carView) rig.target.copy(carView.target);
  };
  // 车厢里一盏暗暖光：盖子掀开才亮
  const cabinLamp = new THREE.PointLight(0xffc890, 0, 1.8, 1.4);
  cabinLamp.position.set(0, 3.2 * 0.4, 1.2 * 0.4);
  car.root.add(cabinLamp);

  // 凑近的区域
  {
    const z = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.6), new THREE.MeshBasicMaterial());
    z.position.y = 0.7;
    car.root.add(z);
    input.addZone(z, 'car4', 'yard4', active);
    const zr = new THREE.Mesh(new THREE.CylinderGeometry(ROSE.r * 0.4 + 0.3, ROSE.r * 0.4 + 0.3, 0.3, 20), new THREE.MeshBasicMaterial());
    zr.position.copy(toWorld(ROSE.x, ROSE.y, 0.1));
    scene.add(zr);
    input.addZone(zr, 'rose4', 'yard4', () => active() && has(L4_FLAG.chu));
    const zd = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.4, 5), new THREE.MeshBasicMaterial());
    zd.position.copy(toWorld(4.5, 6.5, 0.6));
    scene.add(zd);
    input.addZone(zd, 'dock4', 'yard4', () => active() && has(L4_FLAG.lu));
    const zs = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 1.1), new THREE.MeshBasicMaterial());
    zs.position.copy(scrollAt).add(new THREE.Vector3(0, 0.35, 0));
    zs.rotation.y = SCROLL_YAW;
    scene.add(zs);
    input.addZone(zs, 'desk4', 'yard4', () => active() && !has(L4_FLAG.scroll));
  }

  // =====================================================================
  //  开车
  // =====================================================================
  const field = () => (has(L4_FLAG.lu) ? L4_DOCK : has(L4_FLAG.gua) ? L4_YARD_HITCHED : L4_YARD);
  let lidOpen = false;
  const drv: Driver = new Driver(
    {
      ctx,
      car,
      yard,
      drum,
      views: DRIVE_VIEWS,
      field,
      fieldName: () => (has(L4_FLAG.lu) ? 'dock' : 'yard'),
      hitched: () => has(L4_FLAG.gua) && !has(L4_FLAG.lu),
      can: () => {
        if (!active()) return 'off';
        if (lidOpen) return '车厢盖还掀着。先盖上。';
        if (!has(L4_FLAG.hang)) return '一推，车厢里「咣啷」一声——像有什么东西掉在底板上。揭开车厢盖看看。';
        if (!has(L4_FLAG.chu)) return null;
        if (has(L4_FLAG.lu)) return null;
        if (!has(L4_FLAG.pin)) return '木仙人松着，车一动它就跟着晃。先把它校正、插上辖。';
        if (!has(L4_FLAG.gua)) return '车棚里还停着那辆两层的小车。车自己能走，可这一程没有鼓声，数不清走了几步。';
        return null;
      },
      onStep: (m, from, to) => onStep(m, from, to),
    },
    initialPose(),
  );

  function initialPose(): Pose {
    if (has(L4_FLAG.finale)) return [5, 9, 2, 0];
    if (has(L4_FLAG.lu)) return DOCK_START;
    if (has(L4_FLAG.chu)) {
      const p = state.get<number[] | null>(L4_SAVE.yard, null);
      return p && p.length === 4 ? (p as unknown as Pose) : [XIAONAN[0], XIAONAN[1], XIAONAN[2], 1];
    }
    return SHED_START;
  }

  const told = { lens: false, lensEarly: false, arrival: 0 };
  function onStep(m: Move, from: Pose, to: Pose): void {
    void from;
    if (!has(L4_FLAG.chu)) {
      if (outOfShed(to)) {
        state.set(L4_FLAG.chu);
        state.set(L4_SAVE.yard, [...to]);
        drv.start = to;
        drv.hist = [];
        sfx.bell(880, 0.08, 0.2, 2);
        hud.say('车画了个弧，出了棚门。车顶的木仙人跟着多转了一个直角——它本该一直指南，现在指着东。', 8);
      }
      return;
    }
    if (!has(L4_FLAG.lu)) {
      state.set(L4_SAVE.yard, [...to]);
      // 记里鼓：直走一格一鼓、亮一颗鼓钉；折一次清零
      if (isPivot(m)) drum.setNails(0);
      else {
        drum.beat();
        sfx.drum(0.7);
      }
      if (isArc(m)) sfx.clunk(0.5);
      return;
    }
    // 台上
    if (dockSolved(to)) return void finale();
    if (atDock(to)) {
      const a = dockArrival(to);
      sfx.stone(0.6);
      void dropSocket(a === 'edge' ? 0.55 : 0);
      if (a === 'wall') hud.say('车倒进了台口，辕伸出台外——可木仙人的引臂朝北，顶在台后墙上。', 7);
      else hud.say('车倒进了台口。梁头的承口落下来，搭在引臂边上——差了一个直角，落不进去。', 7);
      told.arrival++;
    } else void dropSocket(-1);
  }

  // =====================================================================
  //  车厢：揭盖、离合（两只小平轮挂回绳上）
  // =====================================================================
  let hang: Hang = (state.get<(0 | 'L' | 'R')[] | null>(L4_SAVE.hang, null) as Hang | null) ?? HANG_START;
  const showHang = () => {
    placeSmallWheel(car, 0, hang[0]);
    placeSmallWheel(car, 1, hang[1]);
  };
  showHang();
  const setLids = async (open: boolean, dur = 0.7) => {
    lidOpen = open;
    void tween(dur, (k) => (cabinLamp.intensity = open ? 1.0 * k : 1.0 * (1 - k)));
    const a0 = car.lids.map((l) => l.rotation.z);
    const d0 = car.frontDoor.rotation.x;
    await tween(
      dur,
      (k) => {
        car.lids.forEach((l, i) => (l.rotation.z = a0[i] + ((open ? (i === 0 ? 1 : -1) * 1.95 : 0) - a0[i]) * k));
        car.frontDoor.rotation.x = d0 + ((open ? 1.1 : 0) - d0) * k;
      },
      ease.inOutSine,
    );
  };
  const closeLids = () => {
    sfx.slide(0.4, 0.5);
    void setLids(false);
    if (rig.current.id === 'cabin4') rig.back();
  };
  // 盖子掀开以后，点区只剩两扇盖板本身（整块顶上的点区会挡住车厢里的东西）
  car.lids.forEach((l) => input.add(l, { views: ['car4', 'cabin4'], enabled: () => active() && lidOpen, onClick: closeLids }));
  input.add(car.lidHit, {
    views: ['car4', 'cabin4'],
    enabled: () => active() && !drv.busy && !lidOpen,
    onClick: () => {
      sfx.slide(0.5, 0.7);
      void setLids(true);
      followCar();
      void rig.go('cabin4', 1.0);
      if (!has(L4_FLAG.hang) && !state.has('l4_told_cabin')) {
        state.set('l4_told_cabin');
        hud.say('车厢里一整套齿轮：两只足轮各带一只竖着的齿轮，中间一只大平轮，贯心轴直通车顶的木仙人。两只小平轮掉在底板上，前头垂着两根绳。', 9);
      }
    },
  });
  rig.onChange.push((v) => {
    // 离开车厢近观就把盖子合上（别让盖子掀着去开车）
    if (lidOpen && v.id !== 'cabin4' && v.id !== 'car4') void setLids(false, 0.4);
  });
  let picked: 0 | 1 | null = null;
  const glowSmall = () =>
    car.inner.small.forEach((s, i) =>
      s.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && 'emissive' in m && m.emissive) m.emissive.setRGB(picked === i ? 0.25 : 0, picked === i ? 0.16 : 0, picked === i ? 0.05 : 0);
      }),
    );
  // 小平轮的材质在 car4 里就是各自一份（高亮不串）
  car.inner.smallHits.forEach((h, i) =>
    input.add(h, {
      views: ['cabin4'],
      enabled: () => active() && lidOpen && !has(L4_FLAG.hang),
      onClick: () => {
        picked = picked === i ? null : (i as 0 | 1);
        sfx.tick();
        glowSmall();
        if (picked !== null) hud.say(`拿起${i === 0 ? '左边' : '右边'}那只小平轮。点一根绳，把它挂上去。`, 4);
      },
    }),
  );
  car.inner.cordHits.forEach((h, k) =>
    input.add(h, {
      views: ['cabin4'],
      enabled: () => active() && lidOpen && !has(L4_FLAG.hang),
      onClick: () => {
        if (picked === null) {
          sfx.tick(0.4);
          hud.say('一根绳，末端一只铁钩，空着。', 3);
          return;
        }
        const w = picked;
        hang = hangWheel(hang, w, k === 0 ? 'L' : 'R');
        state.set(L4_SAVE.hang, [...hang]);
        picked = null;
        glowSmall();
        showHang();
        if (hangSolved(hang)) {
          sfx.latch();
          state.set(L4_FLAG.hang);
          sfx.solve();
          hud.say('两只小平轮都挂正了，铁坠子垂得正正的。车一转弯，外侧那只会落下来，咬上大平轮……', 7);
        } else if (hangRight(hang, w)) {
          sfx.latch();
          hud.say('「咔」——挂正了，坠子垂得笔直。', 3);
        } else {
          sfx.clunk(0.6);
          hud.say('挂上了，可小平轮斜着够不着大平轮，坠子也歪在一边。', 4);
        }
      },
    }),
  );

  // =====================================================================
  //  木仙人：校（拔了辖手拨，一次一格）、插辖、拔辖
  // =====================================================================
  const pinned = () => has(L4_FLAG.pin);
  car.pin.visible = pinned();
  drv.dial = !pinned() && has(L4_FLAG.chu) ? state.get<number | null>(L4_SAVE.dial, null) : null;
  const dialStep = (d: number) => {
    const cur = drv.dial ?? figureDir(drv.pose[2], drv.pose[3]);
    drv.dial = (((cur + d) % 24) + 24) % 24;
    state.set(L4_SAVE.dial, drv.dial);
    drv.setPose(drv.pose, true);
    sfx.tick();
    if (pinFits(drv.dial)) {
      sfx.latch();
      if (!has(L4_FLAG.jiao)) state.set(L4_FLAG.jiao);
      hud.say('「咔」——轴套上的辖孔对上了。', 3);
    }
  };
  // 辖孔对上时，轴套侧面那个孔透出一点亮（看得见「对上了」，不只是听见）
  const holeGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.03, 16),
    new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
  );
  holeGlow.position.copy(car.pin.position).add(new THREE.Vector3(0.125, 0, 0));
  holeGlow.rotation.y = Math.PI / 2;
  holeGlow.scale.setScalar(1);
  car.body.add(holeGlow);
  const holeHalo = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), holeGlow.material);
  holeGlow.add(holeHalo);
  let holeT = 0;
  stage.onUpdate((dt) => {
    const on = !pinned() && drv.dial !== null && pinFits(drv.dial);
    holeT += dt;
    (holeGlow.material as THREE.MeshBasicMaterial).opacity = on ? 0.55 + 0.35 * Math.sin(holeT * 4) : 0;
    holeGlow.visible = on;
  });
  let figDrag = 0;
  input.add(car.figureHit, {
    views: ['car4', 'yard4', 'rose4', 'dock4'],
    enabled: () => active() && !drv.busy && !lidOpen,
    onDragStart: () => (figDrag = 0),
    onDrag: (d) => {
      if (pinned() || !has(L4_FLAG.chu)) return;
      figDrag += d.dx;
      while (Math.abs(figDrag) > 26) {
        dialStep(figDrag > 0 ? 1 : -1);
        figDrag -= Math.sign(figDrag) * 26;
      }
    },
    onDragEnd: (d) => {
      if (!d.click) return;
      if (inv.held === L4_ITEM.xia) return void insertPin();
      if (!has(L4_FLAG.chu)) return void hud.say('车顶立着一个木仙人，宽袖长袍，右臂平伸，指着前方。', 5);
      if (pinned()) return void pullPin();
      dialStep(1);
    },
  });
  input.add(car.pin, {
    views: ['car4', 'yard4', 'rose4', 'dock4'],
    enabled: () => active() && !drv.busy && pinned(),
    onClick: () => pullPin(),
  });
  // 插辖的近镜：凑到轴套上看铜辖滑进去
  const pinView = rig.add({ id: 'pin4', parent: 'car4', target: new THREE.Vector3(), yaw: 2.4, pitch: 0.06, dist: 0.95, yawRange: 0.3, pitchMin: 0, pitchMax: 0.8, distMin: 0.8, distMax: 1.6 });
  async function insertPin(): Promise<void> {
    const dir = drv.dial ?? figureDir(drv.pose[2], drv.pose[3]);
    if (!pinFits(dir)) {
      sfx.deny();
      return void hud.say('辖孔没对上，插不进去。', 3);
    }
    if (!inv.use(L4_ITEM.xia)) return;
    input.locked = true;
    car.root.updateWorldMatrix(true, true);
    pinView.target.copy(car.body.localToWorld(car.pin.position.clone()));
    // 从销头那一侧斜看
    const side = car.body.localToWorld(car.pin.position.clone().add(new THREE.Vector3(1, 0, 0))).sub(pinView.target);
    pinView.yaw = Math.atan2(side.x, side.z) + 0.5;
    await rig.go('pin4', 0.9);
    const px = car.pin.position.x;
    car.pin.visible = true;
    sfx.slide(0.4, 0.3);
    await tween(0.55, (k) => (car.pin.position.x = px + 0.4 * (1 - k)), ease.out);
    state.set(L4_FLAG.pin);
    sfx.latch();
    await wait(0.9);
    await rig.go('car4', 0.8);
    input.locked = false;
    // 木人校到正南：偏差清零
    drv.dial = null;
    state.set(L4_SAVE.dial, null);
    const p = drv.pose;
    drv.setPose([p[0], p[1], p[2], 0]);
    drv.start = drv.pose;
    state.set(L4_SAVE.yard, [...drv.pose]);
    hud.say('铜辖插进贯心轴。木仙人锁死了，指着正南。', 5);
  }
  function pullPin(): void {
    if (has(L4_FLAG.lu)) {
      // 入台途中拔辖：车复回台门口（诚实条件 4）
      sfx.slide(0.4, 0.6);
      drv.reset();
      void dropSocket(-1);
      return void hud.say('一拔辖，木仙人就松了——这一程不作数。车回到台门口，辖又插上。', 6);
    }
    state.set(L4_FLAG.pin, false);
    car.pin.visible = false;
    drv.dial = figureDir(drv.pose[2], drv.pose[3]);
    state.set(L4_SAVE.dial, drv.dial);
    inv.add(L4_ITEM.xia);
    hud.say(`拔出铜辖。木仙人松了，指着「${XIANG24[drv.dial]}」。`, 4);
  }

  // =====================================================================
  //  书几上的卷：试车记 + 铜辖
  // =====================================================================
  {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.35, 0.5), hitMat());
    hit.position.copy(deskScroll ? (deskScroll as THREE.Object3D).position : scrollAt);
    hit.rotation.y = SCROLL_YAW;
    scene.add(hit);
    input.add(hit, {
      views: ['desk4'],
      enabled: () => active() && !has(L4_FLAG.scroll),
      onClick: async () => {
        input.locked = true;
        state.set(L4_FLAG.scroll);
        sfx.paper();
        await unrollScroll();
        hud.say('展开那卷书：卷面是师父的笔迹——一页试车记。轴头里还滑出一枚小小的铜辖。', 6);
        await wait(1.6);
        inv.add(L4_ITEM.scroll, true);
        inv.add(L4_ITEM.xia, true);
        inv.refresh(L4_ITEM.scroll);
        if (deskScroll) deskScroll.visible = false;
        input.locked = false;
        rig.back();
      },
    });
  }

  /** 卷在几上摊开：轴往前滚，纸露出师父的字；右轴头里滑出铜辖，落在几上 */
  async function unrollScroll(): Promise<void> {
    if (!deskScroll) return;
    deskScroll.visible = false;
    const g = new THREE.Group();
    g.position.copy(deskScroll.position);
    g.rotation.copy(deskScroll.rotation);
    g.scale.copy(deskScroll.scale);
    scene.add(g);
    const W = 2.1, L = 1.5;
    // 纸：竖行墨字（右起），纸色旧黄
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 732;
    const c2 = cv.getContext('2d')!;
    c2.fillStyle = '#d9c9a4';
    c2.fillRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < 2600; i++) {
      c2.fillStyle = `rgba(${120 + Math.random() * 40},${95 + Math.random() * 30},60,${Math.random() * 0.08})`;
      c2.fillRect(Math.random() * cv.width, Math.random() * cv.height, 2 + Math.random() * 30, 1 + Math.random() * 3);
    }
    c2.strokeStyle = 'rgba(140,40,30,0.35)';
    c2.lineWidth = 2;
    c2.strokeRect(40, 40, cv.width - 80, cv.height - 80);
    c2.fillStyle = 'rgba(28,18,10,0.88)';
    c2.font = '600 52px "STKaiti","KaiTi","Kaiti SC",serif';
    c2.textBaseline = 'top';
    const lines = ['平旦试车。', '校于午，挂鼓车。', '仙人在辕右，鼓四。', '右轮落，折，仙人背辕，鼓四。', '止于台门，下撑。'];
    lines.forEach((ln, i) => [...ln].forEach((ch, k) => c2.fillText(ch, cv.width - 150 - i * 120, 70 + k * 44, 50)));
    c2.fillStyle = 'rgba(160,30,24,0.75)';
    c2.fillRect(110, cv.height - 170, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    // 纸沿局部 -Z 摊开（朝着书案机位）
    const paperGeo = new THREE.PlaneGeometry(W, 1);
    paperGeo.rotateX(-Math.PI / 2);
    paperGeo.rotateY(Math.PI); // 从书案机位看字是正的
    paperGeo.translate(0, -0.13, -0.5);
    const paperMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
    const paper = new THREE.Mesh(paperGeo, paperMat);
    paper.scale.z = 0.001;
    g.add(paper);
    const roll = new THREE.Group();
    const rollMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.3, 24), (deskScroll.children[0] as THREE.Mesh).material);
    rollMesh.rotation.z = Math.PI / 2;
    roll.add(rollMesh);
    for (const sx of [-1, 1]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.2, 14), (deskScroll.children[1] as THREE.Mesh).material);
      knob.rotation.z = Math.PI / 2;
      knob.position.x = sx * 1.25;
      roll.add(knob);
    }
    g.add(roll);
    // 左端留一根细轴压着纸头
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 12), (deskScroll.children[1] as THREE.Mesh).material);
    rod.rotation.z = Math.PI / 2;
    rod.position.y = -0.1;
    g.add(rod);
    const pin = new THREE.Group();
    const bm = bronzeMat(1.1);
    const pr = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.32, 10), bm);
    pr.rotation.z = Math.PI / 2;
    pin.add(pr);
    const ph = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), bm);
    ph.position.x = -0.17;
    pin.add(ph);
    pin.scale.setScalar(1.8);
    pin.position.set(-1.2, 0, 0);
    pin.visible = false;
    g.add(pin);
    sfx.slide(1.0, 0.4);
    await tween(1.3, (k) => {
      const r = 0.14 - 0.05 * k;
      roll.scale.set(1, r / 0.14, r / 0.14);
      roll.position.set(0, -0.14 + r, -L * k);
      roll.rotation.x = -(L * k) / 0.12;
      paper.scale.z = Math.max(0.001, L * k);
    }, ease.inOutSine);
    pin.visible = true;
    sfx.tick(0.6);
    // 从右轴头（书案机位看是右手那头）滑出，落到案上
    await tween(0.35, (k) => pin.position.set(-1.2 - 0.2 * k, 0.02 * Math.sin(k * Math.PI), -L), ease.out);
    await tween(0.3, (k) => {
      pin.position.set(-1.4 + 0.08 * k, -0.1 * k * k, -L + 0.15 * k);
      pin.rotation.y = -0.4 * k;
    }, ease.in);
    // 落案后朝前滚一小段
    await tween(0.45, (k) => {
      pin.position.set(-1.32 + 0.06 * k, -0.1, -L + 0.15 + 0.3 * k); // 书几半宽约 1.49（几上的卷缩到 0.42）：铜辖落在纸上、往里滚，不出几面
      pin.rotation.x = k * 4;
    }, ease.out);
    sfx.latch();
    // 收进背囊后，案上这一组撤掉（存档恢复时不建）
    void wait(3.5).then(() => scene.remove(g));
  }

  // =====================================================================
  //  斜光：举镜看校南处，二十四向显出来
  // =====================================================================
  stage.onUpdate((dt) => {
    const on = shown();
    st.couch.visible = yard.root.visible = car.root.visible = drum.root.visible = on;
    lamp4.visible = lamp4w.visible = started();
    // 远机位（入台、总览）主体离得远：灯跟着放远、加亮，主体受光和近机位差不多
    const kd = Math.max(1, (rig.camera.position.distanceTo(rig.target) + 3) / 6.6);
    kicker.distance = 9 * kd;
    kicker.intensity = started() && on ? kick.i * Math.pow(kd, 0.4) : 0;
    if (!on) return;
    {
      const cam = rig.camera;
      kickOff.copy(kick.at).applyQuaternion(cam.quaternion);
      kicker.position.copy(cam.position).add(kickOff);
    }
    // 窗光只落一小片：入台时落在台后墙外（入台场地里一道窗格都不要，诚实条件 3），车场时落在校南处
    if (!finSun) {
      if (has(L4_FLAG.lu)) st.aim(toWorld(-1, 18.5), 0.6);
      else st.aim(toWorld(ROSE.x, ROSE.y + 7), 1.15); // G5：窗格光斑挪到校南处北边（原来压在车下、是 rose 全图最亮的一片）
    }
    yard.update(dt);
    drum.update(dt);
    if (rig.current.id !== 'cabin4') followCar(dt);
    // 正面看，浅刻只是一圈淡痕
    if (ctx.lensOn && active() && has(L4_FLAG.chu) && !told.lens && (rig.current.id === 'rose4' || rig.current.id === 'yard4' || rig.current.id === 'car4')) {
      told.lens = true;
      if (!has(L4_FLAG.mirror)) state.set(L4_FLAG.mirror);
      sfx.bell(1046.5, 0.06, 0, 2);
      hud.say('镜子把低低的晨光压下来，斜掠过地面：棚门外那块石板上，一圈浅刻的字显出影子——二十四向。', 7);
    }
    // 车还在棚里就举镜：镜子能用，只是这里照不出东西（冷玩代理第一次按镜以为没用）
    if (ctx.lensOn && active() && !has(L4_FLAG.chu) && !told.lensEarly) {
      told.lensEarly = true;
      hud.say('镜子举起来，棚里照不出什么。低低的晨光只落在棚门外的石板上。', 6);
    }
    updateButtons();
  });

  // =====================================================================
  //  挂鼓车
  // =====================================================================
  input.add(drum.hit, {
    views: ['yard4', 'car4'],
    enabled: () => active() && has(L4_FLAG.chu) && !has(L4_FLAG.gua) && !drv.busy,
    onClick: async () => {
      if (!has(L4_FLAG.pin)) return void hud.say('记里鼓车：下层木人击鼓，上层木人击镯。车走一步，鼓响一声。', 5);
      input.locked = true;
      sfx.slide(1.2, 0.6);
      const p = drv.placed(drv.pose);
      const to = { x: p.x - Math.sin(p.ang) * 3, y: p.y - Math.cos(p.ang) * 3, ang: p.ang };
      const via = { x: to.x - Math.sin(p.ang) * 2.5, y: to.y - Math.cos(p.ang) * 2.5, ang: (p.ang + DRUM_HOME.ang) / 2 };
      await tween(0.9, (k) => place(drum.root, { x: DRUM_HOME.x + (via.x - DRUM_HOME.x) * k, y: DRUM_HOME.y + (via.y - DRUM_HOME.y) * k, ang: DRUM_HOME.ang + (via.ang - DRUM_HOME.ang) * k }), ease.inOutSine);
      await tween(0.7, (k) => place(drum.root, { x: via.x + (to.x - via.x) * k, y: via.y + (to.y - via.y) * k, ang: via.ang + (to.ang - via.ang) * k }), ease.inOutSine);
      state.set(L4_FLAG.gua);
      sfx.clunk(0.8);
      drum.setNails(0);
      drv.setPose(drv.pose, true);
      input.locked = false;
      hud.say('鼓车挂在指南车后头。', 3);
    },
  });

  // =====================================================================
  //  车撑：停在台门前的机括石板上下撑
  // =====================================================================
  input.add(car.standHit, {
    views: ['yard4', 'car4'],
    enabled: () => active() && has(L4_FLAG.chu) && !has(L4_FLAG.lu) && !drv.busy,
    onClick: async () => {
      input.locked = true;
      sfx.slide(0.3, 0.5);
      await tween(0.35, (k) => (car.stand.rotation.x = -1.25 * (1 - k)), ease.out);
      sfx.stone(0.4);
      const p = drv.pose;
      if (plateOpens(p)) {
        await gateOpen();
        input.locked = false;
        return;
      }
      await wait(0.4);
      if (atPlate(p)) {
        sfx.deny();
        hud.say(`车撑压在机括石板上，压不下去。门楣上刻着「午」，木仙人的引臂却指着「${XIANG24[figureDir(p[2], p[3])]}」，和它错开了。`, 7);
      } else hud.say('车撑落在石板地上，什么也没压着。', 3);
      await tween(0.35, (k) => (car.stand.rotation.x = -1.25 * k), ease.inOutSine);
      input.locked = false;
    },
  });

  // 开门那一下：镜头退到车后，看着台门沉下去、车开进去
  rig.add({ id: 'gate4', parent: 'yard4', target: toWorld(PLATE[0], PLATE[1] + 2.6, 0.5), yaw: 0.35, pitch: 0.48, dist: 4.6, yawRange: 0.4, pitchMin: 0.3, pitchMax: 0.8, distMin: 3.5, distMax: 6 });
  async function gateOpen(): Promise<void> {
    await rig.go('gate4', 1.0);
    sfx.rumble(1.6);
    const g0 = yard.gate.position.y;
    await tween(1.2, (k) => (yard.gate.position.y = g0 - 0.44 * k), ease.inOutSine);
    state.set(L4_FLAG.lu);
    await tween(0.3, (k) => (car.stand.rotation.x = -1.25 * k));
    // 鼓车停在门外机括石板旁；车径直开进台场，门在车后合上（诚实条件 5）
    const [dx, dy] = toLogic(drum.root.position);
    const da = Math.PI - drum.root.rotation.y;
    void tween(2.0, (k) => place(drum.root, { x: dx + (DRUM_PARK.x - dx) * k, y: dy + (DRUM_PARK.y - dy) * k, ang: da + (DRUM_PARK.ang - da) * k }), ease.inOutSine);
    await drv.glide(drv.pose, DOCK_START, 2.2);
    drv.start = DOCK_START;
    drv.setPose(DOCK_START);
    await tween(1.0, (k) => (yard.gate.position.y = g0 - 0.44 * (1 - k)), ease.inOutSine);
    sfx.stone(0.8);
    hud.say('台门开了。车开进台场，门在车后合上。北边就是台：三面矮墙，口朝南，台前一片细沙。', 8);
    void rig.go('dock4', 1.6);
  }

  // 承口：车到位时从梁头落下（k = 0 落到引臂高、0.55 搭在边上、-1 收回）
  async function dropSocket(k: number): Promise<void> {
    const up = yard.socket.userData.up as number;
    const to = k < 0 ? up : up - 0.32 + 0.06 * k;
    const from = yard.socket.position.y;
    await tween(0.4, (t) => (yard.socket.position.y = from + (to - from) * t), ease.out);
  }

  // =====================================================================
  //  悔一步、复（只在开车时出现）
  // =====================================================================
  const bar = document.createElement('div');
  bar.style.cssText = 'position:absolute;left:22px;bottom:22px;display:none;gap:10px;z-index:15';
  const mk = (t: string, f: () => void) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = t;
    b.onclick = () => {
      if (!input.locked) f();
    };
    bar.append(b);
    return b;
  };
  const undoBtn = mk('悔一步', () => {
    drv.undo();
    void dropSocket(-1);
    if (!has(L4_FLAG.lu) && has(L4_FLAG.chu)) state.set(L4_SAVE.yard, [...drv.pose]);
  });
  mk('复', () => {
    drv.reset();
    void dropSocket(-1);
    if (has(L4_FLAG.lu)) return;
    state.set(L4_SAVE.yard, [...drv.pose]);
    drum.setNails(0);
  });
  document.body.append(bar);
  function updateButtons(): void {
    const show = active() && hud.chromeShown && DRIVE_VIEWS.includes(rig.current.id) && (has(L4_FLAG.lu) || (has(L4_FLAG.chu) && has(L4_FLAG.pin) && has(L4_FLAG.gua)));
    bar.style.display = show ? 'flex' : 'none';
    undoBtn.disabled = drv.hist.length === 0;
    undoBtn.style.opacity = drv.hist.length ? '1' : '0.45';
  }

  // =====================================================================
  //  结局（G3 有形：承口落下、鼓车重敲、台座的字）
  // =====================================================================
  async function finale(): Promise<void> {
    state.set(L4_FLAG.finale);
    input.locked = true;
    await wait(0.4);
    // 1. 镜头从西侧平看：木人、引臂、承口一个画面，晨光那一束从右上斜进来落在承口上（G5：原来贴脸 0.78，承口吹爆、看不出引臂落进去）
    {
      const hp = car.root.getObjectByName('figHead')!.getWorldPosition(new THREE.Vector3());
      finNear.target.copy(yard.tip).lerp(hp, 0.5);
      finNear.target.y += 0.05;
      finNear.dist = 1.65;
      finNear.yaw = -1.8;
      finNear.pitch = 0.28;
    }
    await rig.go('fin4', 1.6);
    await wait(0.3);
    await dropSocket(0);
    sfx.latch();
    void tween(0.9, (k) => (yard.socketFlash.intensity = 6 * (1 - k) * (1 - k)), ease.out);
    hud.say('「嗒」——引臂落进了承口。', 3);
    await wait(1.4);
    // 2. 世界变了：屋里暗下去，窗光收成一束、落到圭梁和承口上；圭梁上一线晨光从南往北爬
    finSun = true;
    const sunFrom = st.sun.target.position.clone();
    const ang0 = st.sun.angle;
    const m = room.mood;
    const m0 = { key: m.key, fill: m.fill, hemi: m.hemi, env: m.env };
    const gm = yard.beamGlow.material as THREE.MeshBasicMaterial;
    sfx.bell(659.3, 0.1, 0.4, 3);
    // 光柱先在近景里亮起来（落在承口上），再顺着圭梁看过去
    aimShaft(yard.tip, st.sun.position);
    shaft.visible = true;
    void wait(3.2).then(() => rig.go('fin4b', 2.4));
    void tween(4.2, (k) => {
      shaftMat.opacity = 0.12 * k;
      st.sun.target.position.lerpVectors(sunFrom, yard.tip, k);
      st.sun.angle = ang0 + (0.035 - ang0) * k;
      st.sun.intensity = 9 + 9 * k;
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
    await rig.go('fin4w', 2.6);
    // 3. 台门再沉下去，鼓车自己走进来，停在台东边的石板上；梁侧刻字显出来；鼓车重敲八下
    const gy = yard.gate.position.y;
    await tween(0.8, (k) => (yard.gate.position.y = gy - 0.44 * k), ease.inOutSine);
    sfx.stone(0.5);
    const [dx, dy] = toLogic(drum.root.position);
    const da = Math.PI - drum.root.rotation.y;
    const mid = { x: 7.2, y: -0.6, ang: 0 };
    await tween(1.4, (k) => place(drum.root, { x: dx + (mid.x - dx) * k, y: dy + (mid.y - dy) * k, ang: da + (mid.ang - da) * k }), ease.in);
    await tween(1.8, (k) => place(drum.root, { x: mid.x + (DRUM_FIN.x - mid.x) * k, y: mid.y + (DRUM_FIN.y - mid.y) * k, ang: mid.ang + (DRUM_FIN.ang - mid.ang) * k }), ease.out);
    void tween(2.8, (k) => ((yard.inscription.material as THREE.MeshBasicMaterial).opacity = k * 0.95), ease.inOutSine);
    for (let i = 0; i < 8; i++) {
      sfx.drum(0.5);
      drum.beat();
      await wait(0.42);
    }
    sfx.bell(1318.5, 0.18, 0, 4);
    await wait(1.6);
    hud.setChrome(false);
    sfx.finale();
    await hud.ending(['引臂落进圭梁头的承口，「嗒」一声。', '晨光收成一束，落在圭梁上，顺着刻度亮起一线。', '鼓车自己走进台来，重敲八下。圭梁侧面露出一行刻字：', '「车行有偏，正之以午。」', '「待日正午，再举吾镜。」'], { title: '司 南', stay: '留 在 这 个 清 晨' });
    input.locked = false;
    hud.setEnded();
  }

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    state.items = state.items.filter((i) => L4_KEEP.includes(i) || i === L4_ITEM.scroll || i === L4_ITEM.xia);
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    st.setDawn(1);
    // 清晨：书斋还是暗的，烛低了，窗那一角亮（第一关的暗调，晨光只照榻面）
    const m = room.mood;
    m.key = 0.2;
    m.fill = 0.25;
    m.hemi = 0.42;
    m.env = 0.45;
    m.moon = 0.12;
    m.candle = 1.25;
    m.dust = 1.6;
    m.wall.setRGB(1.15, 0.95, 0.78);
    room.applyMood();
    stage.grade.uniforms.uWarm.value = 0.25;
    stage.grade.uniforms.uVignette.value = 1;
    stage.grade.uniforms.uLensMask.value = 1;
  };
  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };

  ctx.startL4 = () => {
    if (started() || input.locked) return;
    input.locked = true;
    void (async () => {
      await fadeTo(0, 1.2);
      state.set(L4_FLAG.start);
      hud.clearEnded();
      hud.setChrome(true);
      ctx.l3?.dormant();
      begin();
      carry();
      rig.snap('yard4');
      await wait(0.5);
      await fadeTo(1, 1.6);
      input.locked = false;
      sfx.pluck(880, 0.1, 0.2);
      hud.say('天亮了。东南窗下那张矮榻上，一道小车棚的门框，里面停着两辆小车。门外一片石板地，北边一件石台。', 9);
    })();
  };

  // 读档：只看 flag 落到该在的样子
  if (has(L4_FLAG.scroll) && deskScroll) (deskScroll as THREE.Object3D).visible = false;
  if (has(L4_FLAG.gua)) {
    drum.setNails(0);
    if (has(L4_FLAG.lu)) place(drum.root, DRUM_PARK);
  }
  drv.setPose(initialPose());
  if (has(L4_FLAG.finale)) {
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
    place(drum.root, DRUM_FIN);
    yard.gate.position.y -= 0.44;
  }
  if (started()) {
    begin();
    carry();
  }
  if (has(L4_FLAG.finale)) {
    hud.setChrome(false);
    rig.snap('fin4w');
    hud.setEnded();
  }
  // 验收用的把手（只在开发版）：冷玩代理、截图脚本拿得到车和开车的状态
  if (import.meta.env.DEV) (window as unknown as { __l4: unknown }).__l4 = { car, drv, yard, drum, st, kicker, kick };
  ctx.l4 = {
    dormant() {
      stage.grade.uniforms.uLensMask.value = 0;
      st.setDawn(0);
      bar.style.display = 'none';
    },
    // 第八关夜里关掉本关结局留下的那道金光：圭表石梁上的光带、照指南车的斜阳和它的光路、跟镜头走的暖补光。
    // 只由第八关在 l8_start 以后调；本关的玩法、读档、结局都不走它（主 session 2026-12-10 准的，只加不改）。
    // kicker 每帧照 kick.i 重算，kick.i 归零以后每帧算出来也是 0；本关只在自己的结局动画和读档时改 kick.i，第八关里都不会再跑
    night8() {
      yard.beamGlow.visible = false;
      (yard.beamGlow.material as THREE.MeshBasicMaterial).opacity = 0;
      shaft.visible = false;
      shaftMat.opacity = 0;
      st.sun.intensity = 0;
      st.sun.visible = false;
      kick.i = 0;
      kicker.intensity = 0;
    },
  };
}
