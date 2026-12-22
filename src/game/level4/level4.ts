import { drivePad } from './drivePad';
import { passage, closing, nextChapter } from '../passage';
import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { hitMat } from '../mats';
import type { Room } from '../room';
import { buildCar, buildDrumCart, lacquerMat, polishedBronze, setClutch, smallGear } from './car4';
import { Driver } from './drive4';
import {
  atDock,
  atPlate,
  type Cords,
  CORDS_START,
  DRUM_FIT_START,
  DRUM_RIGHT,
  type DrumFit,
  drumTest,
  fitGear,
  GEAR_OF,
  plateMiss,
  swapCords,
  turnTest,
  dockArrival,
  dockSolved,
  DOCK_START,
  DRUM_CART,
  figureDir,
  hintsL4,
  instruction,
  savedPose,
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
  XIANG24,
  XIAONAN,
} from './logic';
import { buildStation4, CELL, PLINTH_H, place, toLogic, toWorld, TOP } from './station4';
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
const DRIVE_VIEWS = ['yard4', 'dock4'];
const TURN_VIEWS = DRIVE_VIEWS;

export function hints4(ctx: Ctx): string[] {
  const hints = hintsL4(f => ctx.state.has(f));
  const dock = ctx.state.has(L4_FLAG.lu);
  if (!ctx.state.has(L4_FLAG.gua) || !ctx.state.has(L4_FLAG.pin) || !hints.length) return hints;
  const pose = savedPose(ctx.state.get(dock ? L4_SAVE.dock : L4_SAVE.yard, null), dock ? L4_DOCK : L4_YARD_HITCHED);
  if (pose) hints[2] = instruction(pose, dock);
  return hints;
}

export function buildLevel4(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  // 字幕按字数留够时间（G5 评审：字幕消失快）。只管第四关
  {
    const say0 = hud.say.bind(hud);
    hud.say = (text: string, dur?: number) => say0(text, active() ? Math.max(dur ?? 3.6, 1.5 + text.length * 0.16) : dur);
  }
  // 字幕一次只一条（主 session 评审）：要紧的那条在读完前不让报数、报朝向这类小字幕顶掉
  let holdUntil = 0;
  const sayHold = (text: string, dur: number) => {
    hud.say(text, dur);
    holdUntil = performance.now() + Math.max(dur, 1.5 + text.length * 0.16) * 800;
  };
  // 报数、报朝向的小字幕每条至少留 1.2 秒（主 session 评审：连点几步时「鼓二」「鼓三」一闪就被顶掉）：
  // 来得太快的先等着，等到了只出最新的那条
  let minorAt = 0;
  let minorTimer = 0;
  const sayMinor = (text: string, dur: number) => {
    if (performance.now() < holdUntil) return;
    window.clearTimeout(minorTimer);
    const left = minorAt + 1200 - performance.now();
    if (left > 0) {
      minorTimer = window.setTimeout(() => sayMinor(text, dur), left);
      return;
    }
    minorAt = performance.now();
    hud.say(text, dur);
  };
  const CN10 = '一二三四五六七八九十';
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
    // 榻西沿在 -8 格，原先这支烛悬在榻外。
    const p = toWorld(-6.65, 11.7);
    const g = room.addCandle(p.x, p.z, 1.1, 43);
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

  // 卷：搁在棚门南柱里侧的一只小搁板上，挨着指南车右侧，开局第一眼就在画里（第二批：原来在校南处南边的小书几上，离得远、要换机位）
  const SHELF = toWorld(1.62, -10.62, 0);
  let shelfScroll: THREE.Object3D | null = null;
  {
    const lac = lacquerMat(0.7, true);
    const shelf = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.3), lac);
    board.position.y = 0.62;
    shelf.add(board);
    // 两只托木
    for (const sz of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.03), lac);
      br.position.set(0.07, 0.55, sz * 0.11);
      br.rotation.z = 0.5;
      shelf.add(br);
    }
    shelf.position.set(SHELF.x, TOP, SHELF.z);
    shelf.traverse((o) => ((o as THREE.Mesh).castShadow = (o as THREE.Mesh).receiveShadow = true));
    scene.add(shelf);
    let src: THREE.Object3D | null = null;
    room.props.children.forEach((c) => {
      if (c instanceof THREE.Group && Math.abs(c.position.x - 6.6) < 0.01 && Math.abs(c.position.z - 0.9) < 0.01) src = c;
    });
    if (src) {
      const sc = (src as THREE.Object3D).clone();
      sc.scale.setScalar(0.17);
      sc.position.set(SHELF.x, TOP + 0.645 + 0.14 * 0.17, SHELF.z);
      sc.rotation.set(0, Math.PI / 2, 0);
      scene.add(sc);
      shelfScroll = sc;
    }
    stage.onUpdate(() => {
      shelf.visible = shown();
      if (shelfScroll) shelfScroll.visible = shown() && !has(L4_FLAG.scroll);
    });
  }
  // 工具架：棚北栏上一块挂板，挂着锉、小锤和一只十齿的细齿小轮（记里鼓车缺的小平轮）
  const RACK = toWorld(-1.6, -6.05, 0);
  const rackGear = smallGear(10, polishedBronze());
  // 点区是整块挂板（冷玩评测：点牌子本体没反应，非得点中那只小轮）
  const rackHit = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.36, 0.14), hitMat());
  {
    const lac = lacquerMat(0.45, true);
    const rack = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.025), lac);
    board.position.y = 0.62;
    rack.add(board);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.62, 0.03), lac);
      leg.position.set(sx * 0.29, 0.31, 0.02);
      rack.add(leg);
    }
    const iron = ctx.mats.iron;
    // 锉：一根细长铁条、木柄
    const file = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.17, 0.006), iron);
    file.position.set(-0.2, 0.6, -0.02);
    rack.add(file);
    const fh = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.06, 8), lac);
    fh.position.set(-0.2, 0.72, -0.02);
    rack.add(fh);
    // 小锤
    const hh = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), lacquerMat(0.8, true));
    hh.position.set(-0.08, 0.6, -0.02);
    rack.add(hh);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.022, 0.022), iron);
    hd.position.set(-0.08, 0.69, -0.02);
    rack.add(hd);
    // 一根铜钉，挂着十齿轮
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), ctx.mats.bronzeDark);
    peg.rotation.x = Math.PI / 2;
    peg.position.set(0.14, 0.66, -0.035);
    rack.add(peg);
    rackGear.scale.setScalar(CELL * 1.25);
    rackGear.position.set(0.14, 0.63, -0.03);
    rack.add(rackGear);
    rackHit.position.set(0, 0.62, -0.02);
    rack.add(rackHit);
    // 挂板朝南（车场里看得见的那面）
    rack.rotation.y = Math.PI;
    rack.position.set(RACK.x, TOP, RACK.z);
    rack.traverse((o) => {
      if (o !== rackHit) (o as THREE.Mesh).castShadow = (o as THREE.Mesh).receiveShadow = true;
    });
    scene.add(rack);
    stage.onUpdate(() => (rack.visible = shown()));
  }

  // =====================================================================
  //  机位
  // =====================================================================
  // 车场总机位（第二批：玩家主要待在这里；原来的车、校南处、车路几个机位并进来，镜头按阶段自己取景，见 autoFrame）
  const yardView = rig.add({ id: 'yard4', parent: null, target: toWorld(-0.6, -10.4, 0), yaw: 0.75, pitch: 0.5, dist: 4.5, orbit: false, yawRange: Infinity, pitchMin: 0.28, pitchMax: 1.25, distMin: 1.6, distMax: 19 });
  // 两处玩家点进去的近观：指南车车厢（后门对开）、记里鼓车（下层箱后板）
  const cabinView = rig.add({ id: 'cabin4', parent: 'yard4', target: new THREE.Vector3(), yaw: 0, pitch: 0.2, dist: 1.6, yawRange: 0.6, pitchMin: 0.0, pitchMax: 0.6, distMin: 0.9, distMax: 2.4, label: '指南车车厢' });
  const guView = rig.add({ id: 'gu4', parent: 'yard4', target: new THREE.Vector3(), yaw: 0, pitch: 0.2, dist: 0.62, yawRange: 0.5, pitchMin: 0.05, pitchMax: 0.8, distMin: 0.6, distMax: 1.5, label: '记里鼓车' });
  // 入台的规划机位：一个画面里看得见车、整片沙、东边石板、台口和外沿；不跟车（规划时画面要稳）
  rig.add({ id: 'dock4', parent: 'yard4', target: toWorld(4.6, 4.6, 0.1), yaw: 1.2, pitch: 0.86, dist: 8.8, orbit: false, yawRange: 1.2, pitchMin: 0.45, pitchMax: 1.4, distMin: 5.5, distMax: 11, label: '台' });
  // 进台场时看一眼台口和承口（从南边略高处看进窄口）
  rig.add({ id: 'mouth4', parent: 'dock4', target: yard.tip.clone().add(new THREE.Vector3(0, -0.15, 0.35)), yaw: 0.25, pitch: 0.42, dist: 2.6, orbit: false, yawRange: 0.4, pitchMin: 0.2, pitchMax: 0.8, distMin: 2, distMax: 3.5, label: '台口' });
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
  // 两处近观的落点跟着车、鼓车走（不在那个近观里时才挪：在里面时别和玩家的手抢）
  const syncClose = () => {
    if (rig.current !== cabinView) {
      car.root.updateWorldMatrix(true, true);
      cabinView.target.copy(car.body.localToWorld(car.at.inside.clone()));
      // 从车后、略偏右看进对开的后门：两扇门、交叉的绳、两只小平轮、大平轮都在画里，车顶的木仙人不挡
      cabinView.yaw = car.root.rotation.y + Math.PI + 0.1;
    }
    if (rig.current !== guView) {
      drum.root.updateWorldMatrix(true, true);
      guView.target.copy(drum.body.localToWorld(drum.inside.clone()));
      guView.yaw = drum.root.rotation.y + Math.PI + 0.12;
    }
  };
  // 车厢里一盏暗暖光：后门开了才亮
  const cabinLamp = new THREE.PointLight(0xffc890, 0, 1.8, 1.4);
  cabinLamp.position.set(0, 1.05 * 0.4, -0.95 * 0.4);
  car.root.add(cabinLamp);
  // 鼓车齿轮箱里一盏
  const guLamp = new THREE.PointLight(0xffc890, 0, 1.2, 1.6);
  guLamp.position.set(0.12, 1.15 * 0.4, -1.5 * 0.4);
  drum.root.add(guLamp);
  // 亮度为零的点光仍会参与全屋的材质计算。只在本章保留这四个灯位，
  // 开合车厢时只调亮度，避免拖动中途编译另一套着色器。
  const setLamps = (on: boolean) => {
    kicker.visible = cabinLamp.visible = guLamp.visible = yard.socketFlash.visible = on;
  };
  setLamps(false);

  // ---- 总机位自己取景（第二批：原来车、校南处、车路几个机位并成一个）。
  // 主 session 评审定的规矩：只在换阶段、一个动作做完时取一次景；玩家悬停、拖拽时不动；过渡不短于 0.8 秒、缓进缓出；
  // 玩家自己转过、滚过镜头，这一阶段就照玩家的，到下一阶段才接着取景
  const rigG = rig as unknown as { gYaw: number; gPitch: number; gDist: number };
  const inputH = input as unknown as { hovered: unknown; grab: unknown };
  let userCam = false;
  let autoCam = false;
  {
    const orbit0 = rig.orbit.bind(rig);
    const zoom0 = rig.zoom.bind(rig);
    rig.orbit = (dx: number, dy: number) => {
      if (!autoCam && active() && rig.current === yardView && !rig.busy) userCam = true;
      orbit0(dx, dy);
    };
    rig.zoom = (d: number) => {
      if (!autoCam && active() && rig.current === yardView && !rig.busy) userCam = true;
      return zoom0(d);
    };
  }
  type Phase = 'shed' | 'rose' | 'hitch' | 'road';
  const phase = (): Phase => (!has(L4_FLAG.chu) ? 'shed' : !has(L4_FLAG.pin) ? 'rose' : !has(L4_FLAG.gua) ? 'hitch' : 'road');
  const PHASE_CAM: Record<Phase, { yaw: number; pitch: number; min: number }> = {
    shed: { yaw: 0.14, pitch: 0.55, min: 2.6 },
    rose: { yaw: 1.0, pitch: 0.6, min: 2.2 },
    hitch: { yaw: 0.8, pitch: 0.62, min: 3 },
    road: { yaw: 0.9, pitch: 1.05, min: 4 },
  };
  /** 车身上几个点（本地，格）：四角、辕头、木仙人头顶 */
  const CAR_PTS = [[-1.2, 0, -1.2], [1.2, 0, -1.2], [-1.2, 0, 3], [1.2, 0, 3], [0, 3.6, 0.1]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const DRUM_PTS = [[-0.5, 0, -0.8], [0.5, 0, 1.6], [0, 2, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const subjects = (ph: Phase): THREE.Vector3[] => {
    car.root.updateWorldMatrix(true, true);
    drum.root.updateWorldMatrix(true, true);
    const pts = CAR_PTS.map((p) => car.body.localToWorld(p.clone()));
    const dp = DRUM_PTS.map((p) => drum.body.localToWorld(p.clone()));
    if (ph === 'shed') pts.push(...dp, SHELF.clone().setY(TOP + 0.7));
    // 十齿轮还挂在工具架上、鼓车没修好：工具架一直在画里（主 session 评审：车出棚后棚里那面墙看不见）
    if (!has(L4_FLAG.gu) && !has('l4_took10')) pts.push(RACK.clone().setY(TOP + 0.8), RACK.clone().setY(TOP + 0.2));
    if (ph === 'rose') {
      const rc = toWorld(ROSE.x, ROSE.y, 0);
      // 举镜时整圈二十四向入画；平时只要圈心
      const r = ctx.lensOn ? ROSE.r * CELL : 0.3;
      for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) pts.push(rc.clone().add(new THREE.Vector3(dx, 0, dz)));
    }
    if (ph === 'hitch') pts.push(...dp);
    if (ph === 'road') pts.push(...dp, toWorld(PLATE[0], PLATE[1], 0), yard.gate.getWorldPosition(new THREE.Vector3()).setY(TOP + 0.9));
    pts.push(...drv.framePoints());
    return pts;
  };
  // 右边那只转镜头的箭头原来钉在屏幕右边正中，物品栏有四件时正压在第四格上（冷玩评测）。
  // 现在挪到物品栏最后一格的下面（还在右边）；格子多到排到镜钮跟前了，就退到物品栏左边。物品栏是共用 HUD 的，这里只量它、不动它
  let arrowAt = { key: '', right: 14, top: -1, safe: 80 };
  let overlays: Element[] | null = null;
  function arrowSpot(): { right: number; top: number; safe: number } {
    const key = `${state.items.length}|${window.innerWidth}|${window.innerHeight}|${hud.chromeShown}`;
    if (key !== arrowAt.key) {
      const rects = [...document.querySelectorAll('.inv .slot')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      const w = stage.canvas.getBoundingClientRect();
      if (!rects.length) arrowAt = { key, right: 14, top: -1, safe: 80 };
      else {
        const invW = Math.round(w.right - Math.min(...rects.map((r) => r.left)));
        const top = Math.round(Math.max(w.top + w.height / 2 - 32, Math.max(...rects.map((r) => r.bottom)) + 14));
        // 下面要让开镜钮（右下角，约 104 px 高）
        if (top + 64 <= w.bottom - 118) arrowAt = { key, right: 14, top: top - Math.round(w.top), safe: Math.max(80, invW + 14) };
        else arrowAt = { key, right: invW + 10, top: -1, safe: invW + 76 };
      }
    }
    return arrowAt;
  }
  const fitCam = new THREE.PerspectiveCamera();
  const fitV = new THREE.Vector3();
  /** 一组点在 yaw、pitch 下放进安全框（让开两侧箭头、左下按钮）的最近距离 */
  function fitGoal(pts: THREE.Vector3[], yaw: number, pitch: number, minD: number): { target: THREE.Vector3; dist: number } {
    const bb = new THREE.Box3().setFromPoints(pts);
    const t = bb.getCenter(new THREE.Vector3());
    t.y = TOP + 0.3;
    const cam = rig.camera;
    fitCam.fov = cam.fov;
    fitCam.aspect = cam.aspect;
    fitCam.near = cam.near;
    fitCam.far = cam.far;
    fitCam.updateProjectionMatrix();
    const r = stage.canvas.getBoundingClientRect();
    // 右边让开物品栏和它左边那只转镜头的箭头
    const portrait = r.width < r.height;
    const mxL = -1 + (2 * (portrait ? 25 : 80)) / r.width;
    const mxR = 1 - (2 * (portrait ? 30 : arrowSpot().safe)) / r.width;
    const myB = -1 + (2 * 96) / r.height, myT = 1 - (2 * 76) / r.height;
    const fits = (d: number) => {
      const cp = Math.cos(pitch);
      fitCam.position.set(t.x + d * Math.sin(yaw) * cp, t.y + d * Math.sin(pitch), t.z + d * Math.cos(yaw) * cp);
      fitCam.lookAt(t);
      fitCam.updateMatrixWorld();
      return pts.every((p) => {
        fitV.copy(p).project(fitCam);
        return fitV.z < 1 && fitV.x > mxL && fitV.x < mxR && fitV.y > myB && fitV.y < myT;
      });
    };
    let lo = minD, hi = yardView.distMax!;
    if (fits(lo)) return { target: t, dist: lo };
    for (let i = 0; i < 18; i++) {
      const m = (lo + hi) / 2;
      if (fits(m)) hi = m;
      else lo = m;
    }
    return { target: t, dist: Math.min(yardView.distMax!, hi * 1.04) };
  }
  let phaseSeen = '';
  let frameWant = 0; // 0 不用；>0 要取景（数值是过渡秒数）
  let frameHover: unknown = null;
  let lensSeen = false;
  let anim: { k: number; dur: number; t0: THREE.Vector3; t1: THREE.Vector3; y0: number; y1: number; p0: number; p1: number; d0: number; d1: number } | null = null;
  /** 一个动作做完了：要是镜头还归自己管，取一次景 */
  const reframe = (dur = 0.9) => {
    frameWant = Math.max(frameWant, dur);
    frameHover = inputH.hovered;
  };
  function autoFrame(dt: number): void {
    if (yardFree && !rig.busy) {
      yardView.yawRange = Infinity;
      yardFree = false;
    }
    if (!active() || has(L4_FLAG.lu)) return;
    const ph = phase();
    const key = ph;
    // 只在总机位上认阶段变化：在近观里变的（插辖、修鼓车），退回来时由 onChange 那边一下落到新阶段的取景
    if (key !== phaseSeen && (phaseSeen === '' || (rig.current === yardView && !rig.busy))) {
      // 换阶段：玩家先前转过的镜头不再算数，这一下慢一点
      const first = phaseSeen === '';
      phaseSeen = key;
      userCam = false;
      frameWant = first ? 0.01 : 1.3;
      frameHover = inputH.hovered;
    }
    if (ctx.lensOn !== lensSeen) {
      lensSeen = ctx.lensOn;
      if (ph === 'rose') reframe(1.0);
    }
    if (anim) {
      if (userCam || rig.current !== yardView || rig.busy) anim = null;
      else {
        anim.k = Math.min(1, anim.k + dt / anim.dur);
        const e = ease.inOutSine(anim.k);
        autoCam = true;
        rig.target.lerpVectors(anim.t0, anim.t1, e);
        rigG.gYaw = rig.yaw = anim.y0 + (anim.y1 - anim.y0) * e;
        rigG.gPitch = rig.pitch = anim.p0 + (anim.p1 - anim.p0) * e;
        rigG.gDist = rig.dist = anim.d0 + (anim.d1 - anim.d0) * e;
        autoCam = false;
        if (anim.k >= 1) anim = null;
      }
    }
    if (!frameWant || userCam) {
      if (userCam) frameWant = 0;
      return;
    }
    // 悬停在别的东西上、拖着、转场、车在走：先等
    if (rig.current !== yardView || rig.busy || drv.busy || input.locked || inputH.grab) return;
    if (inputH.hovered && inputH.hovered !== frameHover) return;
    const dur = frameWant;
    frameWant = 0;
    const c = PHASE_CAM[ph];
    // 只有进关、读档那一下用这一阶段的朝向；以后自己取景只改远近、高低，朝向照玩家眼下的（主 session 评审：出棚、挂鼓车时镜头转向，玩家分不清车朝哪）
    const yaw = dur < 0.05 ? c.yaw : rig.yaw;
    const g = fitGoal(subjects(ph), yaw, c.pitch, c.min);
    yardView.target.copy(g.target);
    yardView.dist = g.dist;
    yardView.pitch = c.pitch;
    yardView.yaw = yaw;
    if (dur < 0.05) {
      // 进关、读档：直接落位
      rig.target.copy(g.target);
      rigG.gYaw = rig.yaw = c.yaw;
      rigG.gPitch = rig.pitch = c.pitch;
      rigG.gDist = rig.dist = g.dist;
      return;
    }
    const y0 = rig.yaw;
    anim = { k: 0, dur: Math.max(0.8, dur), t0: rig.target.clone(), t1: g.target, y0, y1: y0, p0: rig.pitch, p1: c.pitch, d0: rig.dist, d1: g.dist };
  }
  const fitCourt = () => {
    const v = rig.views.get('dock4')!;
    const half = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov / 2)) * stage.camera.aspect;
    v.dist = Math.max(8.8, 3.35 / half);
    v.distMax = v.dist * 1.35;
    rig.refit(v);
    if (!active() || has(L4_FLAG.lu)) return;
    userCam = false;
    frameWant = .01;
  };
  fitCourt();
  window.addEventListener('resize', fitCourt);
  // 从近观退回总机位：一下落到位，不再落位后又挪一次（冷玩代理：退出来朝向变了、又挪，看丢方向）。
  // 这一阶段没变 → 回到离开时玩家看的那个角度；离开期间换了阶段（插了辖、修好了鼓车）→ 直接落到新阶段的取景。
  // 总机位是自由环绕的（go 回来时保留近观的朝向），这一趟临时给它一个有限的 yawRange，让 go 转到要的朝向
  let leftYard: { target: THREE.Vector3; yaw: number; pitch: number; dist: number } | null = null;
  rig.onChange.push((v, prev) => {
    if (prev === yardView && v !== yardView) {
      leftYard = { target: rig.target.clone(), yaw: rigG.gYaw, pitch: rigG.gPitch, dist: rigG.gDist };
      anim = null;
      return;
    }
    // 只管 go() 的过渡（进关、读档用 snap 落位，那时 busy 是 false，交给 autoFrame 第一次取景）
    if (v !== yardView || !prev || prev === yardView || !active() || !rig.busy) return;
    if (has(L4_FLAG.lu)) {
      // 台门开了以后退回总机位：对着台场、绕着台转（冷玩评测：原来还停在开路那一程的取景上，绕车场中心转，车和台转到画边、出画）。
      // 朝向照眼下的，不转
      yardView.target.copy(toWorld(4.6, 3.8, 0.1));
      yardView.yaw = rig.yaw;
      yardView.pitch = 0.82;
      yardView.dist = 12.5;
      yardView.yawRange = 99;
      yardFree = true;
      frameWant = 0;
      return;
    }
    const ph = phase();
    let goal = leftYard;
    if (ph !== phaseSeen || !goal) {
      const c = PHASE_CAM[ph];
      const yaw = goal ? goal.yaw : c.yaw;
      const g = fitGoal(subjects(ph), yaw, c.pitch, c.min);
      goal = { target: g.target, yaw, pitch: c.pitch, dist: g.dist };
      phaseSeen = ph;
      userCam = false;
    }
    frameWant = 0;
    yardView.target.copy(goal.target);
    yardView.yaw = goal.yaw;
    yardView.pitch = goal.pitch;
    yardView.dist = goal.dist;
    yardView.yawRange = 99;
    yardFree = true;
  });
  let yardFree = false;

  // 进了台场以后，从总机位点台回规划机位
  {
    const zd = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.4, 5), new THREE.MeshBasicMaterial());
    zd.position.copy(toWorld(4.5, 6.5, 0.6));
    scene.add(zd);
    input.addZone(zd, 'dock4', 'yard4', () => active() && has(L4_FLAG.lu));
  }

  // =====================================================================
  //  开车
  // =====================================================================
  const field = () => (has(L4_FLAG.lu) ? L4_DOCK : has(L4_FLAG.gua) ? L4_YARD_HITCHED : L4_YARD);
  let doorsOpen = false;
  let panelOpen = false;
  let cords: Cords = has(L4_FLAG.hang) ? 'ok' : (state.get<Cords | null>(L4_SAVE.cords, null) ?? CORDS_START);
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
        // 台口近观只是看一眼（入台途中点台凑近）：在那儿不抓辕、不垫轫
        if (!active() || rig.current.id === 'mouth4') return 'off';
        if (doorsOpen) return '车厢后门还开着。先关上。';
        if (!has(L4_FLAG.chu)) return null;
        if (has(L4_FLAG.lu)) return null;
        if (!has(L4_FLAG.pin)) return '木仙人松着，车一动它就跟着晃。先把它校正、插上辖。';
        if (!has(L4_FLAG.gua)) return '车棚里还停着那辆两层的小车。车自己能走，可这一程没有鼓声，数不清走了几步。';
        return null;
      },
      onStep: (m, from, to) => onStep(m, from, to),
      // 绳还交叉着：一转弯就绞住、弹回（直走不受影响）
      say: (t, d) => sayHold(t, d),
      minor: (t, d) => sayMinor(t, d),
      quiet: (s) => atDock(s),
      veto: (m) => (!has(L4_FLAG.hang) && cords === 'X' && (isArc(m) || isPivot(m)) ? 'bind' : null),
      onVeto: () => {
        const first = !has('l4_bind');
        state.set('l4_bind');
        sayHold(
          first
            ? '车刚转了一点就顶住了，车厢里「咯」一声——像是绳子绞住了。木仙人跟着车身偏了出去。车厢后门上的铜环在亮。'
            : '又绞住了，车弹回原处。车厢后门打开看看。',
          first ? 9 : 4,
        );
      },
    },
    initialPose(),
  );

  stage.onUpdate(() => drv.update());

  function initialPose(): Pose {
    if (has(L4_FLAG.finale)) return [5, 9, 2, 0];
    if (has(L4_FLAG.lu)) return savedPose(state.get(L4_SAVE.dock, null), L4_DOCK) ?? DOCK_START;
    if (has(L4_FLAG.chu)) {
      const p = state.get<number[] | null>(L4_SAVE.yard, null);
      return savedPose(p, field()) ?? [...XIAONAN, has(L4_FLAG.pin) ? 0 : 1];
    }
    return SHED_START;
  }

  const told = { lens: false, lensEarly: false, arrival: 0 };
  /** 台门门框的不透明度（入台时从南面看就淡出） */
  let gateFade = 1;
  /** 每走一步前的鼓钉数：「悔一步」连鼓数一起退（G5 第五轮：悔一步不退鼓数） */
  const nailHist: number[] = [];
  /** 开路这一程：每段直走的鼓数（折一次分一段）、弧过几次；悔一步跟着退 */
  const road = (state.get<{ legs: number[]; arcs: number } | null>('l4_road', null) as { legs: number[]; arcs: number } | null) ?? { legs: [0], arcs: 0 };
  const saveRoad = () => state.set('l4_road', { legs: [...road.legs], arcs: road.arcs });
  const roadHist: { legs: number[]; arcs: number }[] = [];
  // 「车在哪」和「这段从哪开始」不能混用。存最近的 48 步，防止刷新之后连回起点都回不去。
  const saveTrail = () => {
    if (!has(L4_FLAG.gua)) return;
    const dock = has(L4_FLAG.lu);
    state.set(dock ? L4_SAVE.dock : L4_SAVE.yard, [...drv.pose]);
    state.set('l4_track', {
      dock, poses: drv.hist.slice(-48), nails: dock ? [] : nailHist.slice(-48),
      traces: dock ? [] : roadHist.slice(-48),
    });
  };
  const loadTrail = () => {
    const dock = has(L4_FLAG.lu);
    if (!has(L4_FLAG.gua) || has(L4_FLAG.finale)) return;
    drv.start = dock ? DOCK_START : [...XIAONAN, 0];
    if (!dock) drum.setNails(road.legs.at(-1) ?? 0);
    const rec = state.get<{ dock: boolean; poses: Pose[]; nails: number[]; traces: typeof roadHist } | null>('l4_track', null);
    if (!rec || rec.dock !== dock || !Array.isArray(rec.poses) || rec.poses.length > 48 || rec.poses.some(p => !savedPose(p, field()))) return;
    if (!dock) {
      if (!Array.isArray(rec.nails) || !Array.isArray(rec.traces) || rec.nails.length !== rec.poses.length || rec.traces.length !== rec.poses.length) return;
      if (!rec.nails.every(Number.isSafeInteger) || !rec.traces.every(t => Array.isArray(t?.legs) && t.legs.every(Number.isSafeInteger))) return;
      nailHist.push(...rec.nails);
      roadHist.push(...rec.traces);
    }
    drv.hist = rec.poses;
  };
  function onStep(m: Move, from: Pose, to: Pose): void {
    void from;
    reframe();
    if (!has(L4_FLAG.hang) && (isArc(m) || isPivot(m))) {
      // 绳对调了、没在后门那里试过，直接开出去：转弯时外侧那只落下，也就修好了
      state.set(L4_FLAG.hang);
    }
    if (!has(L4_FLAG.chu)) {
      if (outOfShed(to)) {
        state.set(L4_FLAG.chu);
        state.set(L4_SAVE.yard, [...to]);
        drv.start = to;
        drv.hist = [];
        sfx.bell(880, 0.08, 0.2, 2);
        hud.say('车弧出了棚门。车停了，木仙人却又跟着多转了一程——不再指着刚才那一向。', 8);
      }
      return;
    }
    if (!has(L4_FLAG.lu)) {
      nailHist.push(drum.count());
      roadHist.push({ legs: [...road.legs], arcs: road.arcs });
      state.set(L4_SAVE.yard, [...to]);
      // 记里鼓：直走一格一鼓、亮一颗鼓钉；折一次清零
      if (isPivot(m)) {
        drum.setNails(0);
        road.legs.push(0);
      } else {
        drum.beat();
        sfx.drum(0.7);
        road.legs[road.legs.length - 1]++;
      }
      if (isArc(m)) {
        sfx.clunk(0.5);
        road.arcs++;
      }
      saveRoad();
      saveTrail();
      // 车头朝向报一声（G5 第三轮：透视里看不出车头朝哪，两次判反）。只报朝向，「辕右」要自己对
      if (has(L4_FLAG.gua)) {
        const n = drum.count();
        const fig = XIANG24[figureDir(to[2], to[3])];
        // 开路这一段弧了：当下就说木人偏了、怎么补（第二批：用户弧了没折，到台门前下撑没反应、不知道错在哪）
        if (isArc(m) && road.arcs === 1)
          return void sayHold(`弧过去了：两只轮都在滚，木仙人跟着多转了一个直角（指「${fig}」）。试车记的「折」是垫一只轮原地折——要改就点「悔一步」。`, 9);
        // 东行第四鼓：把试车记的「右轮落，折」和后门刻字接上
        if (!isPivot(m) && n === 4 && road.legs.length === 1 && to[2] === 1 && !state.has('l4_told_fold')) {
          state.set('l4_told_fold');
          return void sayHold('鼓四。试车记：右轮落，折。', 5);
        }
        sayMinor(isPivot(m) ? `车头朝${'北东南西'[to[2]]}。折了一次，鼓钉清零。` : `车头朝${'北东南西'[to[2]]}。鼓${CN10[Math.min(n, 10) - 1] ?? n}。`, 2.5);
      }
      return;
    }
    // 台上
    saveTrail();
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
  //  车厢：后门对开；离合（两根绳交叉了，对调过来；点足轮试折）
  // =====================================================================
  let testing = false;
  const showClutch = (fix = cords === 'ok' ? 1 : 0, drop: readonly [number, number] = [0, 0], sway = 0) => setClutch(car, fix, drop, sway);
  showClutch();
  const setDoors = async (open: boolean, dur = 0.7) => {
    doorsOpen = open;
    void tween(dur, (k) => (cabinLamp.intensity = open ? 0.55 * k : 0.55 * (1 - k)));
    const a0 = car.doors.map((d) => d.rotation.y);
    await tween(dur, (k) => car.doors.forEach((d, i) => (d.rotation.y = a0[i] + ((open ? (i === 0 ? 2.1 : -2.1) : 0) - a0[i]) * k)), ease.inOutSine);
  };
  input.add(car.doorHit, {
    name: '车厢后门',
    views: ['yard4'],
    enabled: () => active() && !drv.busy && !doorsOpen && !has(L4_FLAG.lu),
    onClick: () => {
      sfx.slide(0.5, 0.7);
      void setDoors(true);
      syncClose();
      void rig.go('cabin4', 1.0);
      if (!state.has('l4_told_cabin')) {
        state.set('l4_told_cabin');
        sayHold(
          has(L4_FLAG.hang)
            ? '车厢后门对开：一整套齿轮。左扇门里刻着：「左折，右小平轮落；右折，左小平轮落。」'
            : '车厢后门对开：一整套齿轮。车辕下两根绳各拴一只小平轮——两根绳在中间交叉着。左扇门里刻着：「左折，右小平轮落；右折，左小平轮落。」',
          11,
        );
      }
    },
  });
  rig.onChange.push((v) => {
    // 离开车厢近观就把门关上（别让门开着去开车）
    if (doorsOpen && v !== cabinView) void setDoors(false, 0.4);
    for (const sg of car.testSigns) sg.visible = false;
  });
  // 绳绞住过以后，后门两只铜环慢慢亮一亮（看这里）
  stage.onUpdate(() => {
    const on = active() && has('l4_bind') && !has(L4_FLAG.hang) && !doorsOpen;
    const e = on ? 0.35 + 0.25 * Math.sin(glowT * 2.4) : 0;
    for (const r of car.doorRings) (r.material as THREE.MeshStandardMaterial).emissive.setRGB(e, e * 0.6, e * 0.2);
  });
  // 挂钩：点了两根绳的下头对调（提起、绕过、挂上，坠子晃一晃）
  [...car.inner.hookHits, car.inner.ropeHit].forEach((h) =>
    input.add(h, {
      views: ['cabin4'],
      enabled: () => active() && doorsOpen && !testing && !has(L4_FLAG.hang),
      onClick: async () => {
        testing = true;
        const from = cords === 'ok' ? 1 : 0;
        cords = swapCords(cords);
        state.set(L4_SAVE.cords, cords);
        const to = cords === 'ok' ? 1 : 0;
        sfx.slide(0.35, 0.4);
        await tween(0.7, (k) => showClutch(from + (to - from) * k, [0, 0], Math.sin(k * Math.PI)), ease.inOutSine);
        await tween(0.5, (k) => showClutch(to, [0, 0], -0.5 * Math.sin(k * Math.PI) * (1 - k)));
        showClutch();
        sfx.tick();
        testing = false;
        if (cords === 'ok') {
          sayHold('两根绳的下头对调过来了：左边的绳拴左边那只，右边的绳拴右边那只，不再交叉。点一只足轮，往那边试折一下看看。', 8);
          // 两只「试折」的弯箭头亮一下（点足轮 = 试折，要找得到）
          for (const sg of car.testSigns) sg.visible = true;
          void tween(1.8, (k) => car.testSigns.forEach((sg) => (sg.material.opacity = Math.sin(k * Math.PI) * 0.9))).then(() => car.testSigns.forEach((sg) => (sg.visible = false)));
        } else sayHold('又调回去了：两根绳在中间交叉着。', 4);
      },
    }),
  );
  // 足轮：悬停亮「试折」，点了往那边试着折一下
  car.testHits.forEach((h, i) =>
    input.add(h, {
      views: ['cabin4'],
      enabled: () => active() && doorsOpen && !testing,
      onHover: (on) => {
        const sg = car.testSigns[i];
        sg.visible = on;
        sg.material.opacity = on ? 0.9 : 0;
      },
      onClick: () => void testTurn(i === 0 ? 'L' : 'R'),
    }),
  );
  async function testTurn(dir: 'L' | 'R'): Promise<void> {
    if (testing) return;
    testing = true;
    input.locked = true;
    const r = turnTest(cords, dir);
    const fix = cords === 'ok' ? 1 : 0;
    const di = r.drops === 'L' ? 0 : 1;
    const dropAt = (k: number): [number, number] => (di === 0 ? [k, 0] : [0, k]);
    const p = drv.placed(drv.pose);
    const f0 = drv.figure;
    const sign = dir === 'L' ? -1 : 1;
    const amt = r.binds ? 0.13 : 0.3;
    // 镜头抬一点，木仙人入画：看得见它跟着车转、还是一动不动
    const camT0 = rig.target.clone();
    const camD0 = rigG.gDist;
    await tween(0.6, (k) => {
      const e = ease.inOutSine(k);
      rig.target.copy(camT0).add(new THREE.Vector3(0, 0.34 * e, 0));
      rigG.gDist = camD0 + 0.55 * e;
    });
    sfx.tick(0.6);
    // 1. 那只小平轮落下
    await tween(0.35, (k) => showClutch(fix, dropAt(k)), ease.in);
    sfx.clunk(0.5);
    // 2. 车往那边转一点：咬上的话大平轮倒着转、木仙人不动；交叉时木仙人跟着车身转，绳绞住
    if (!r.binds) sfx.gear(0.4);
    await tween(r.binds ? 0.35 : 0.6, (k) => {
      const a = sign * amt * ease.out(k);
      drv.render({ ...p, ang: p.ang + a }, r.figureTurns ? f0 + a : f0);
    });
    if (r.binds) {
      sfx.clunk(1);
      car.inner.knot.scale.setScalar(0.7);
      void tween(0.4, (k) => car.inner.knot.scale.setScalar(0.7 + 0.3 * k));
    }
    await wait(r.binds ? 0.2 : 0.45);
    // 3. 门框、鼓车挡着，本来也折不过去：弹回原处
    await tween(0.5, (k) => {
      const a = sign * amt * (1 - ease.inOutSine(k));
      drv.render({ ...p, ang: p.ang + a }, r.figureTurns ? f0 + a : f0);
    });
    drv.render(p, f0);
    await tween(0.35, (k) => showClutch(fix, dropAt(1 - k), 0.5 * (1 - k)), ease.out);
    showClutch();
    await tween(0.6, (k) => {
      const e = ease.inOutSine(k);
      rig.target.copy(camT0).add(new THREE.Vector3(0, 0.34 * (1 - e), 0));
      rigG.gDist = camD0 + 0.55 * (1 - e);
    });
    const side = dir === 'L' ? '左' : '右';
    const dropSide = r.drops === 'L' ? '左' : '右';
    if (r.binds) {
      sfx.deny();
      sayHold(`往${side}试折：落下的是${dropSide}边——里侧——那只，大平轮没动，木仙人跟着车身转了；两根绳在辕下绞住，车弹了回来。`, 9);
    } else {
      const first = !has(L4_FLAG.hang);
      if (first) {
        state.set(L4_FLAG.hang);
        sfx.latch();
        sfx.solve();
      }
      sayHold(`往${side}试折：落下的是${dropSide}边——外侧——那只，咬上大平轮倒着转，木仙人一动不动。和门上刻的一样。${first ? '离合修好了。' : ''}`, 9);
    }
    input.locked = false;
    testing = false;
  }
  // 右扇备件槽里那只三齿轮
  car.spare.visible = !state.has('l4_took3');
  input.add(car.spareHit, {
    name: '备件槽',
    views: ['cabin4'],
    enabled: () => active() && doorsOpen && !state.has('l4_took3'),
    onClick: () => {
      state.set('l4_took3');
      car.spare.visible = false;
      sfx.tick();
      inv.add(L4_ITEM.g3);
      sayHold('右扇门的备件槽里卡着一只小齿轮：只有三个齿，齿大得像三瓣。收起来了。', 6);
    },
  });
  // 棚北栏工具架上那只十齿轮
  rackGear.visible = !state.has('l4_took10');
  input.add(rackHit, {
    name: '工具架',
    views: ['yard4'],
    enabled: () => active() && !state.has('l4_took10'),
    onClick: () => {
      state.set('l4_took10');
      rackGear.visible = false;
      sfx.tick();
      inv.add(L4_ITEM.g10);
      sayHold('工具架上挂着一只小齿轮：十个齿，齿细细密密的。收起来了。', 6);
    },
  });

  // =====================================================================
  //  木仙人：校（拔了辖手拨，一次一格）、插辖、拔辖
  // =====================================================================
  const pinned = () => has(L4_FLAG.pin);
  car.pin.visible = pinned();
  drv.dial = !pinned() && has(L4_FLAG.chu) ? state.get<number | null>(L4_SAVE.dial, null) : null;
  let roseHint = 0;
  let roseTold = false;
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
    } else {
      // 头一回拨、还没举过镜：提一句车前地上有刻痕（冷玩评测：二十四向只在字幕里一格格报，画面上没处对照——
      // 其实刻在地上，要举镜才显，可关里没有一处引到它）。只说看得见的东西，不说举镜；连着拨的几下里这半句一直带着
      if (!has(L4_FLAG.mirror) && !roseTold) {
        roseTold = true; // 只记在这一次会话里，不往存档里添标记
        roseHint = performance.now() + 6000;
      }
      const tail = !has(L4_FLAG.mirror) && performance.now() < roseHint ? '车前头的石板上有一圈浅浅的刻痕，正面看不清。' : '';
      hud.say(`木仙人指着「${XIANG24[drv.dial]}」。${tail}`, tail ? 5 : 1.5);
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
  // 轴套一圈铜亮：手里有铜辖、木人还松着时，慢慢地亮一亮（G5 评审：铜辖用在哪约 30 个动作）
  const sleeve = new THREE.Mesh(
    new THREE.TorusGeometry(0.075, 0.018, 8, 24),
    // 轴套在莲座里侧，多数机位被莲瓣挡着：亮光画在最上层，哪一面看都透得出一点
    new THREE.MeshBasicMaterial({ color: 0xffb860, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false }),
  );
  sleeve.renderOrder = 7;
  sleeve.position.copy(car.pin.position).add(new THREE.Vector3(0.125, 0, 0));
  sleeve.rotation.y = Math.PI / 2;
  car.body.add(sleeve);
  // 承口：进了台场、还没落进去时，微微发亮（入台的目标）
  const socketGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  yard.socket.add(socketGlow);
  let glowT = 0;
  stage.onUpdate((dt) => {
    glowT += dt;
    const sm = sleeve.material as THREE.MeshBasicMaterial;
    sm.opacity = active() && !pinned() && has(L4_FLAG.chu) && inv.has(L4_ITEM.xia) ? 0.6 + 0.3 * Math.sin(glowT * 2.2) : 0;
    sleeve.visible = sm.opacity > 0;
    const gm = socketGlow.material as THREE.MeshBasicMaterial;
    gm.opacity = active() && has(L4_FLAG.lu) && !has(L4_FLAG.finale) ? 0.28 + 0.18 * Math.sin(glowT * 1.8) : 0;
    socketGlow.visible = gm.opacity > 0;
    // 转场时手里点不动：鼠标换成「稍候」，看得出不是没点上（G5 评审：转场时点击被吞）
    if (active() && rig.busy) stage.canvas.style.cursor = 'progress';
  });
  // 台场东边石板上刻一个「南」和朝南的箭纹：测景台本该刻方位；台里原来没有方位参照（G5 评审）
  {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const g = cv.getContext('2d')!;
    const carve = (dx: number, dy: number, col: string) => {
      g.fillStyle = col;
      g.strokeStyle = col;
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(128 + dx, 18 + dy);
      g.lineTo(128 + dx, 118 + dy);
      g.stroke();
      g.beginPath();
      g.moveTo(96 + dx, 92 + dy);
      g.lineTo(128 + dx, 132 + dy);
      g.lineTo(160 + dx, 92 + dy);
      g.closePath();
      g.fill();
      g.font = 'bold 96px "Songti SC", "STSong", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('南', 128 + dx, 196 + dy);
    };
    carve(3, 3, 'rgba(255,225,190,0.35)'); // 刻槽下沿的一线亮
    carve(0, 0, 'rgba(26,18,12,0.85)');
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(CELL * 1.7, CELL * 1.7),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    mark.rotation.x = -Math.PI / 2;
    mark.position.copy(toWorld(8.7, 5.5, 0.065));
    stage.scene.add(mark);
    stage.onUpdate(() => (mark.visible = active() && has(L4_FLAG.chu)));
  }
  let figDrag = 0;
  let dragBase = 0;
  let dragStepped = 0;
  input.add(car.figureHit, {
    name: '木仙人',
    views: ['yard4', 'dock4'],
    // 开路、入台时让给地上的路（G5 第六轮：直路的终点圈叠在木人身上，两次误点拔了辖、入台整段作废）
    get fallback() {
      return has(L4_FLAG.gua);
    },
    // 台口近观只是看一眼：在那儿点木仙人不拔辖（入台途中一拔，这一程就作废）
    enabled: () => active() && !drv.busy && !doorsOpen && rig.current.id !== 'mouth4',
    onDragStart: () => {
      figDrag = 0;
      dragStepped = 0;
      dragBase = drv.dial ?? figureDir(drv.pose[2], drv.pose[3]);
    },
    // 拖着连续转，过一档响一下；松手吸到最近一档（G5 评审：一格一格点，重校一次 18 下）
    onDrag: (d) => {
      if (pinned() || !has(L4_FLAG.chu)) return;
      figDrag += d.dx;
      const f = figDrag / 22;
      const n = Math.round(f);
      while (dragStepped !== n) {
        const s = n > dragStepped ? 1 : -1;
        dialStep(s);
        dragStepped += s;
      }
      drv.render(drv.placed(drv.pose), ((dragBase + f) * Math.PI) / 12);
    },
    onDragEnd: (d) => {
      if (!d.click) {
        if (!pinned() && has(L4_FLAG.chu)) drv.setPose(drv.pose, true);
        return;
      }
      if (inv.held === L4_ITEM.xia) return void insertPin();
      if (!has(L4_FLAG.chu)) return void hud.say('车顶立着一个木仙人，宽袖长袍，右臂平伸，指着前方。', 5);
      if (pinned()) return void pullPin();
      dialStep(1);
    },
  });
  input.add(car.pin, {
    views: ['yard4', 'dock4'],
    get fallback() {
      return has(L4_FLAG.gua);
    },
    enabled: () => active() && !drv.busy && pinned() && rig.current.id !== 'mouth4',
    onClick: () => pullPin(),
  });
  // 插辖的近镜：凑到轴套上看铜辖滑进去
  const pinView = rig.add({ id: 'pin4', parent: 'yard4', target: new THREE.Vector3(), yaw: 2.4, pitch: 0.06, dist: 0.95, yawRange: 0.3, pitchMin: 0, pitchMax: 0.8, distMin: 0.8, distMax: 1.6 });
  async function insertPin(): Promise<void> {
    const dir = drv.dial ?? figureDir(drv.pose[2], drv.pose[3]);
    if (!pinFits(dir)) {
      sfx.deny();
      return void hud.say(`木仙人指着「${XIANG24[dir]}」，辖孔没对上，插不进去。`, 4);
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
    await rig.go('yard4', 0.8);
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
    if (has(L4_FLAG.gua)) {
      const dir = XIANG24[figureDir(drv.pose[2], drv.pose[3])];
      sfx.tick();
      hud.say(`木仙人指「${dir}」。行车时铜辖锁住了，可悔一步，也可回到这一程的起点。`, 4);
      return;
    }
    state.set(L4_FLAG.pin, false);
    car.pin.visible = false;
    drv.dial = figureDir(drv.pose[2], drv.pose[3]);
    state.set(L4_SAVE.dial, drv.dial);
    inv.add(L4_ITEM.xia);
    hud.say(`拔出铜辖。木仙人松了，指着「${XIANG24[drv.dial]}」。`, 4);
  }

  // =====================================================================
  //  棚门柱搁板上的卷：试车记 + 铜辖（第二批：点了就在画面上展开，不换机位）
  // =====================================================================
  {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.36), hitMat());
    hit.position.copy(SHELF).setY(TOP + 0.7);
    scene.add(hit);
    input.add(hit, {
      name: '试车记',
      views: ['yard4'],
      enabled: () => active() && !has(L4_FLAG.scroll),
      onClick: () => {
        state.set(L4_FLAG.scroll);
        sfx.paper();
        if (shelfScroll) shelfScroll.visible = false;
        inv.add(L4_ITEM.scroll, true);
        inv.add(L4_ITEM.xia, true);
        inv.refresh(L4_ITEM.scroll);
        inv.examine(L4_ITEM.scroll);
        sayHold('搁板上那卷书展开来：是师父的笔迹——一页试车记。轴头里还滑出一枚小小的铜辖。', 7);
      },
    });
  }

  // =====================================================================
  //  斜光：举镜看校南处，二十四向显出来
  // =====================================================================
  stage.onUpdate((dt) => {
    const on = shown();
    st.couch.visible = yard.root.visible = car.root.visible = drum.root.visible = on;
    const lit = started() && !has('l5_start') && !has('l6_start');
    // 台场低角度时，西侧近烛会挡住转向的车辕。
    lamp4.visible = lit && rig.current.id !== 'dock4';
    lamp4w.visible = lit && rig.current.id !== 'dock4';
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
      // 开路时窗格光斑挪到车路西北、画外（用户试玩：车路俯视里光斑和路线混在一起）
      else if (has(L4_FLAG.gua)) st.aim(toWorld(-6, 4), 1.15);
      else st.aim(toWorld(ROSE.x, ROSE.y + 7), 1.15); // G5：窗格光斑挪到校南处北边（原来压在车下、是 rose 全图最亮的一片）
    }
    yard.update(dt);
    drum.update(dt);
    syncClose();
    // 正面看，浅刻只是一圈淡痕
    if (ctx.lensOn && active() && has(L4_FLAG.chu) && !told.lens && rig.current === yardView) {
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
    autoFrame(dt);
    updateButtons();
    // 入台时镜头转到台门南边：门柱、门楣正横在车和路前面（冷玩评测：从正南看起点，横梁把车身和车前的路挡住）。
    // 这时把门框淡出去（只在台、总机位这两个自己转镜头的机位；开门、台口、结局的过场照旧是实的）
    {
      const south = rig.camera.position.z - yard.gate.position.z;
      const k = Math.min(1, Math.max(0, south / 1.1));
      // 总览里只在车还在台门跟前（门正挡着车）时淡：车走远了，门留着认方位
      const on = active() && has(L4_FLAG.lu) && (rig.current.id === 'dock4' || (rig.current === yardView && drv.pose[1] <= 3));
      const want = on ? 1 - 0.84 * k * k * (3 - 2 * k) : 1;
      gateFade += (want - gateFade) * Math.min(1, dt * 6);
      if (Math.abs(want - gateFade) < 0.004) gateFade = want;
      yard.gateMat.opacity = gateFade;
      yard.gateMat.depthWrite = gateFade > 0.97;
      (yard.wu.material as THREE.MeshStandardMaterial).opacity = gateFade;
    }
    // 轫那一格的标记隔着车身画（depthTest 关着）：进了车厢、鼓车近观就别画，否则一块方斑盖在近观上
    yard.cellMark.visible = rig.current === yardView || rig.current.id === 'dock4';
    // 开路时轮下没垫轫：两只轫微微亮（「右轮落，折」要垫轫；入台里沙上垫不住，不亮）
    const ch = active() && has(L4_FLAG.gua) && !has(L4_FLAG.lu) && drv.chock === null && !drv.busy;
    const ce = ch ? 0.18 + 0.14 * Math.sin(glowT * 2.6) : 0;
    for (const c of car.chocks)
      c.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && m.emissive) m.emissive.setRGB(ce, ce * 0.62, ce * 0.25);
      });
  });

  // =====================================================================
  //  挂鼓车
  // =====================================================================
  // ---- 记里鼓车：下层箱后板放下，两只空轴头按齿距套上小轮，推一步试鼓（第二批）
  let fit: DrumFit = (state.get<DrumFit | null>(L4_SAVE.drumFit, null) as DrumFit | null) ?? { ...DRUM_FIT_START };
  if (has(L4_FLAG.gu)) fit = { ...DRUM_RIGHT };
  drum.showFit(fit);
  let guBusy = false;
  const setPanel = async (open: boolean, dur = 0.6) => {
    panelOpen = open;
    void tween(dur, (k) => (guLamp.intensity = open ? 0.16 * k : 0.16 * (1 - k)));
    const a0 = drum.panel.rotation.x;
    await tween(dur, (k) => (drum.panel.rotation.x = a0 + ((open ? -1.75 : 0) - a0) * k), ease.inOutSine);
  };
  rig.onChange.push((v) => {
    if (panelOpen && v !== guView) void setPanel(false, 0.4);
  });
  const openGu = () => {
    sfx.slide(0.4, 0.6);
    void setPanel(true);
    syncClose();
    void rig.go('gu4', 1.0);
    // 中平轮的轴头空着、十齿轮还没拿：说一句缺什么（主 session 评审：车出了棚，工具架就看不见了）
    const lack = fit.zhong === null && !inv.has(L4_ITEM.g10) && !has('l4_took10') ? '中平轮的轴头空着——缺一只细齿小轮。' : '';
    if (!state.has('l4_told_gu')) {
      state.set('l4_told_gu');
      sayHold('鼓车下层箱的后板放下来：里面一串齿轮，三只一层比一层靠外。两只轴头空着——一只挨着粗齿的轮，一只挨着细齿的轮。', 10);
      if (lack) void wait(Math.max(10, 1.5 + 60 * 0.16) * 0.8 + 0.2).then(() => rig.current.id === 'gu4' && !has(L4_FLAG.gu) && sayHold(lack, 5));
    } else if (lack) sayHold(lack, 5);
  };
  input.add(drum.hit, {
    name: '鼓车',
    views: ['yard4'],
    enabled: () => active() && !has(L4_FLAG.gua) && !drv.busy,
    onClick: async () => {
      if (!has(L4_FLAG.gu)) return openGu();
      if (!has(L4_FLAG.chu) || !has(L4_FLAG.pin)) return void sayHold('记里鼓车修好了：推一步，下层木人敲一声鼓。等指南车出了棚、木仙人校好插上辖，再把它挂上。', 7);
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
      drv.start = drv.pose;
      road.legs = [0];
      road.arcs = 0;
      saveRoad();
      input.locked = false;
      sayHold(`鼓车挂在指南车后头。车头朝${'北东南西'[drv.pose[2]]}。`, 4);
    },
  });
  // 空轴头：手里选着小轮点它就套上；套着的点了取下来
  (['xia', 'zhong'] as const).forEach((axle) =>
    input.add(drum.pegHits[axle], {
      views: ['gu4'],
      enabled: () => active() && panelOpen && !guBusy && !has(L4_FLAG.gu),
      onClick: () => {
        const held = inv.held;
        const g = held ? GEAR_OF[held] : undefined;
        if (held && !g) return void inv.use('__none__');
        if (g) {
          inv.use(held!);
          const r = fitGear(fit, axle, g);
          fit = r.fit;
          if (r.off) inv.add(r.off === 3 ? L4_ITEM.g3 : L4_ITEM.g10);
          state.set(L4_SAVE.drumFit, { ...fit });
          drum.showFit(fit);
          sfx.latch();
          const right = DRUM_RIGHT[axle] === g;
          const nb = axle === 'xia' ? '中平轮的粗齿' : '上平轮的细齿';
          // 两只都套对了：足轮亮起来，说一句「推一步试试」（主 session 评审：装好了不知道下一步）
          const done = fit.xia === DRUM_RIGHT.xia && fit.zhong === DRUM_RIGHT.zhong;
          return void sayHold(right ? `套上了，齿和${nb}严丝合缝地咬着。${done ? '推一步试试。' : ''}` : `套上了，可它的齿和${nb}粗细不一样——齿尖顶着齿尖，咬不进去。`, 5);
        }
        const cur = fit[axle];
        if (cur) {
          fit = { ...fit, [axle]: null };
          state.set(L4_SAVE.drumFit, { ...fit });
          drum.showFit(fit);
          sfx.tick();
          inv.add(cur === 3 ? L4_ITEM.g3 : L4_ITEM.g10);
          return void sayMinor('取下来了。', 2);
        }
        sfx.tick(0.4);
        const have = inv.has(L4_ITEM.g3) || inv.has(L4_ITEM.g10);
        sayHold(have ? '一只空轴头，方榫。在右边物品栏里选着一只小齿轮，再点它。' : '一只空轴头，方榫——原来套着的小轮不在了。', 5);
      },
    }),
  );
  // 推一步：点鼓车的足轮
  drum.pushHits.forEach((h) =>
    input.add(h, {
      views: ['gu4'],
      enabled: () => active() && panelOpen && !guBusy,
      onClick: async () => {
        guBusy = true;
        const r = drumTest(fit);
        sfx.slide(0.5, 0.4);
        const home = { ...DRUM_HOME };
        await tween(0.9, (k) => {
          const e = ease.inOutSine(k);
          place(drum.root, { x: home.x, y: home.y + 0.35 * Math.sin(e * Math.PI), ang: home.ang });
          drum.spin(e * 2.4, fit);
          for (const w of drum.wheels) w.rotation.x = Math.sin(e * Math.PI) * 0.9;
        });
        if (r.beat) {
          sfx.drum(0.9);
          drum.beat();
          void wait(1.6).then(() => drum.setNails(0));
          if (!has(L4_FLAG.gu)) {
            state.set(L4_FLAG.gu);
            sfx.solve();
          }
          sayHold(
            has(L4_FLAG.chu) && has(L4_FLAG.pin)
              ? '推了一步，下层木人「咚」地敲了一声鼓。鼓车好了，挂到指南车后头。'
              : '推了一步，下层木人「咚」地敲了一声鼓。鼓车好了——等指南车出了棚、插上辖，再挂到它后头。',
            6,
          );
        } else {
          sfx.clunk(0.5);
          const msg =
            fit.xia === null
              ? '下平轮转了，可它的轴头是空的，中平轮不动——鼓没响。'
              : fit.xia !== 3
                ? '下平轮转了，轴头上那只细齿轮在中平轮的粗齿上打滑，中平轮不动——鼓没响。'
                : fit.zhong === null
                  ? '中平轮转了，可它的轴头是空的，上平轮不动——击鼓的槌连在上平轮上，鼓没响。'
                  : '中平轮转了，轴头上那只粗齿轮卡在上平轮的细齿上打滑——鼓没响。';
          sayHold(msg, 7);
        }
        guBusy = false;
      },
    }),
  );

  // =====================================================================
  //  车撑：停在台门前的机括石板上下撑
  // =====================================================================
  input.add(car.standHit, {
    name: '车撑',
    views: ['yard4'],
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
      // 没压开：说清错在哪、怎么补（第二批）。至多两句
      const miss = has(L4_FLAG.gua) ? plateMiss(p, road.legs, road.arcs) : null;
      if (atPlate(p)) sfx.deny();
      if (miss && miss.lines.length) sayHold(miss.lines.join(''), 9);
      else if (atPlate(p)) sayHold(`车撑压在机括石板上，压不下去。门楣上刻着「午」，木仙人的引臂却指着「${XIANG24[figureDir(p[2], p[3])]}」，和它错开了。`, 7);
      else sayHold('车撑落在石板地上，什么也没压着。', 3);
      await tween(0.35, (k) => (car.stand.rotation.x = -1.25 * k), ease.inOutSine);
      input.locked = false;
    },
  });

  // 开门那一下：镜头退到车后，看着台门沉下去、车开进去
  rig.add({ id: 'gate4', parent: 'yard4', target: toWorld(PLATE[0], PLATE[1] + 2.6, 0.5), yaw: 0.35, pitch: 0.48, dist: 4.6, yawRange: 0.4, pitchMin: 0.3, pitchMax: 0.8, distMin: 3.5, distMax: 6 });
  async function gateOpen(): Promise<void> {
    toldGoal = true; // 这一趟自己会在台口说目标，读档那句就不用了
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
    saveTrail();
    await tween(1.0, (k) => (yard.gate.position.y = g0 - 0.44 * (1 - k)), ease.inOutSine);
    sfx.stone(0.8);
    hud.say('台门开了。车开进台场，门在车后合上。北边就是台：三面矮墙，口朝南，台前一片细沙。', 8);
    // 先在台口、承口上停一下：车要倒进这道窄口，木仙人的手要落进那只铜承口（G5 评审：入台的目标看不出来）
    input.locked = true;
    await rig.go('mouth4', 1.6);
    await wait(1.6);
    // 目标说全：落进去时木仙人还得指正南（冷玩评测：这半句原来只写在提示第一档里）。走法不说
    sayHold(GOAL_LINE, 9);
    toldGoal = true;
    await wait(4.2);
    await rig.go('dock4', 1.4);
    input.locked = false;
  }

  // 入台的目标（台口那一眼、再点台口近观、读档回来，说的都是这一句）
  const GOAL_LINE = '倒车入台，车辕朝南。木仙人的手也要指南，才能落入承口。';
  let toldGoal = false;
  // 入台途中想再看一眼台口：点台（台墙、圭梁）凑近，目标再说一遍
  {
    // 只盖台墙本身和梁头（承口）：台口里的地面不盖——那儿是倒车的路，点偏了不该把镜头带走
    const zones: THREE.Mesh[] = [];
    for (const [x, y, w, d] of [
      [3, 10, 1, 3], // 西墙
      [7, 10, 1, 3], // 东墙
      [5, 11, 3, 1], // 后墙
    ] as const) {
      const z = new THREE.Mesh(new THREE.BoxGeometry(w * CELL, 0.6, d * CELL), new THREE.MeshBasicMaterial());
      z.position.copy(toWorld(x, y, 0.36));
      zones.push(z);
    }
    {
      // 梁头、承口：从承口吊点往上、往北（梁身）一块
      const z = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, 1.3), new THREE.MeshBasicMaterial());
      z.position.copy(yard.tip).add(new THREE.Vector3(0, 0.25, -0.45));
      zones.push(z);
    }
    for (const z of zones) {
      scene.add(z);
      input.addZone(z, 'mouth4', 'dock4', () => active() && has(L4_FLAG.lu) && !has(L4_FLAG.finale));
    }
    rig.onChange.push((v, prev) => {
      if (v.id === 'mouth4' && prev?.id === 'dock4' && !input.locked && active()) sayHold(GOAL_LINE, 9);
    });
    // 读档回到台场（车回到台门口，这一程走过的不留）：目标说一遍
    stage.onUpdate(() => {
      if (toldGoal || !active() || !has(L4_FLAG.lu) || has(L4_FLAG.finale) || rig.current.id !== 'dock4' || rig.busy || input.locked || !hud.chromeShown) return;
      toldGoal = true;
      sayHold(GOAL_LINE, 7);
    });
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
  bar.hidden = true;
  const mk = (t: string, f: () => void) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = t;
    b.onclick = () => {
      if (!input.locked && !drv.busy && !rig.busy) f();
    };
    bar.append(b);
    return b;
  };
  const undoBtn = mk('悔一步', () => {
    const before = drv.hist.length;
    drv.undo();
    if (drv.hist.length < before && !has(L4_FLAG.lu) && nailHist.length) drum.setNails(nailHist.pop()!);
    if (drv.hist.length < before && !has(L4_FLAG.lu) && roadHist.length) {
      const r = roadHist.pop()!;
      road.legs = r.legs;
      road.arcs = r.arcs;
      saveRoad();
    }
    reframe();
    void dropSocket(-1);
    saveTrail();
  });
  let resetArm = -Infinity;
  mk('回起点', () => {
    // 点两下才回（第一下只说要回哪儿）；回了也能「悔一步」救回来
    const now = performance.now();
    if (now - resetArm > 12000) {
      resetArm = now;
      return void hud.say('再点一次「回起点」：车回到这一程的起点，走过的都不算（按错了还能「悔一步」）。', 4);
    }
    resetArm = -Infinity;
    if (!has(L4_FLAG.lu)) {
      nailHist.splice(0, nailHist.length, drum.count());
      roadHist.splice(0, roadHist.length, { legs: [...road.legs], arcs: road.arcs });
      road.legs = [0];
      road.arcs = 0;
      saveRoad();
    }
    drv.reset(true);
    saveTrail();
    reframe();
    void dropSocket(-1);
    if (has(L4_FLAG.lu)) return;
    state.set(L4_SAVE.yard, [...drv.pose]);
    drum.setNails(0);
  });
  bar.className = 'drive-bar';
  const updatePad = drivePad(ctx, drv, bar, () => drum.count());
  document.querySelector('.chrome')!.append(bar);
  // 车场机位左键不转镜头（留给点路、拖辕），转镜头用两侧的箭头或键盘 ← →（G5 评审）
  const driveTray = bar.querySelector<HTMLElement>('.drive-pad')!;
  const turnBar: HTMLButtonElement[] = [];
  const turn = (dir: number) => {
    const v = rig.current;
    const s = v.yawRange === Infinity ? 0.0055 : 0.0022;
    rig.orbit((dir * 0.45) / s, 0);
  };
  for (const [side, dir, t] of [['left', 1, '‹'], ['right', -1, '›']] as const) {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = t;
    b.title = dir > 0 ? '向左转（←）' : '向右转（→）';
    b.style.cssText = `position:absolute;${side}:14px;top:50%;transform:translateY(-50%);z-index:15;display:none;font-size:26px;width:44px;height:64px;padding:0;opacity:0.75`;
    b.onclick = () => {
      if (!input.locked) turn(dir);
    };
    document.querySelector('.chrome')!.append(b);
    turnBar.push(b);
  }
  window.addEventListener('keydown', (e) => {
    if (!active() || stage.paused || hud.noteOpen || inv.isExamining || input.locked || !TURN_VIEWS.includes(rig.current.id)) return;
    if (e.key === 'ArrowLeft') turn(1);
    else if (e.key === 'ArrowRight') turn(-1);
  });
  /** 路的终点圈在屏幕上的位置（像素） */
  function ringScreen(): [number, number][] {
    const r = stage.canvas.getBoundingClientRect();
    return drv.ringPoints().map((w) => {
      const v = w.clone().project(stage.camera);
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
    });
  }
  function updateButtons(): void {
    const show = active() && hud.chromeShown && DRIVE_VIEWS.includes(rig.current.id) && (has(L4_FLAG.lu) || (has(L4_FLAG.chu) && has(L4_FLAG.pin) && has(L4_FLAG.gua)));
    bar.hidden = !show;
    updatePad(show && !hud.noteOpen && !inv.isExamining && !input.locked);
    // 按钮固定在左下：路由 framePaths 框在安全框里，不再让按钮挪来挪去（用户试玩：挪到左上后被切掉、只剩「…点」）
    // 细看、信笺铺开时收起（浏览器里看：两只箭头浮在细看层上面）
    overlays ??= [...document.querySelectorAll('.examine, .note')];
    const turnOn = active() && hud.chromeShown && TURN_VIEWS.includes(rig.current.id) && !overlays.some((e) => !e.classList.contains('hidden'));
    // 路的终点圈落在两侧转镜头的按钮底下：那只按钮先让开（键盘 ← → 照用）
    const rings = turnOn ? ringScreen() : [];
    for (const b of turnBar) {
      b.style.display = turnOn ? 'block' : 'none';
      if (!turnOn) continue;
      if (b === turnBar[1]) {
        const sp = arrowSpot();
        b.style.right = `${sp.right}px`;
        b.style.top = sp.top < 0 ? '50%' : `${sp.top}px`;
        b.style.transform = sp.top < 0 ? 'translateY(-50%)' : 'none';
      }
      const r = b.getBoundingClientRect();
      const overPlan = b === turnBar[0] && !driveTray.hidden && r.bottom > driveTray.getBoundingClientRect().top;
      const hit = overPlan || rings.some(([x, y]) => x > r.left - 30 && x < r.right + 30 && y > r.top - 30 && y < r.bottom + 30);
      // 让开时不整只藏掉，淡成一个影子、点击穿过去（冷玩评测：箭头「转到头会消失」，以为转不动了）
      b.style.opacity = overPlan ? '0' : hit ? '0.22' : '0.75';
      b.style.pointerEvents = hit ? 'none' : '';
    }
    undoBtn.disabled = drv.hist.length === 0;
    undoBtn.style.opacity = drv.hist.length ? '1' : '0.45';
  }

  // =====================================================================
  //  结局（G3 有形：承口落下、鼓车重敲、台座的字）
  // =====================================================================
  async function finale(): Promise<void> {
    if (ctx.lensOn) hud.onLens?.();
    state.set(L4_FLAG.finale);
    window.clearTimeout(minorTimer);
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
    const pick = await closing(ctx, 4, '留在台前');
    input.locked = false;
    hud.setEnded(nextChapter(ctx, 5));
    if (pick === 'next') ctx.startL5?.();
  }

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    // 第二批加的两只小齿轮也要留着：读档时被滤掉，备件槽、工具架又已经空了，就再也修不好鼓车（自己走时重载页面发现）
    state.items = state.items.filter((i) => L4_KEEP.includes(i) || i === L4_ITEM.scroll || i === L4_ITEM.xia || i === L4_ITEM.g3 || i === L4_ITEM.g10);
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    setLamps(true);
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

  ctx.startL4 = passage(ctx, 4, 'yard4', () => {
    ctx.l3?.dormant();
    begin();
    carry();
  }, () => {
    sfx.pluck(880, 0.1, 0.2);
  });

  // 读档：只看 flag 落到该在的样子
  if (has(L4_FLAG.gua)) {
    drum.setNails(0);
    if (has(L4_FLAG.lu)) place(drum.root, DRUM_PARK);
  }
  drv.setPose(initialPose());
  loadTrail();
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
  const handedOff = has('l5_start') || has('l6_start');
  if (started() && !handedOff) {
    begin();
    carry();
  }
  if (has(L4_FLAG.finale) && !handedOff) {
    hud.setChrome(false);
    rig.snap('fin4w');
    hud.setEnded(nextChapter(ctx, 5));
  }
  // 近观（车厢、鼓车）挂在总机位底下，引擎会把总机位的点区也当成活的：鼓车整只的点区盖在轴头前面，近观里点什么都落到它上。
  // 所以只属于总机位的点区，到了近观一律不响应（冷玩代理在鼓车近观里点了六十下没反应）。
  {
    const CLOSE = ['cabin4', 'gu4'];
    stage.scene.traverse((o) => {
      const ia = o.userData.ia as { views?: string[]; enabled?: () => boolean } | undefined;
      if (!ia?.views?.includes('yard4') || ia.views.some((v) => CLOSE.includes(v))) return;
      const en = ia.enabled;
      ia.enabled = () => !CLOSE.includes(rig.current.id) && (en ? en() : true);
    });
  }
  // ---- 认不出的零件：悬停时亮一亮、旁边一个小名签（主 session 评审：冷玩代理认不出车撑，辖、轫同理）
  {
    const tag = document.createElement('div');
    tag.style.cssText =
      'position:fixed;z-index:30;pointer-events:none;display:none;padding:3px 9px;border-radius:3px;font-size:14px;letter-spacing:2px;' +
      'color:#f0dcb4;background:rgba(22,13,7,0.84);border:1px solid rgba(201,160,92,0.55);white-space:nowrap';
    document.body.appendChild(tag);
    window.addEventListener('pointermove', (e) => {
      tag.style.left = `${e.clientX + 16}px`;
      tag.style.top = `${e.clientY - 30}px`;
    });
    let lit: THREE.Object3D | null = null;
    // 亮法：给零件套一层同形的加色壳，只调壳的不透明度。不碰原来的材质（本关的贴图是异步到的，先复制材质会丢贴图，鼓车轮子成了白的）
    const shells = new Map<THREE.Object3D, THREE.MeshBasicMaterial>();
    const setGlow = (root: THREE.Object3D | null, e: number) => {
      if (!root) return;
      let sm = shells.get(root);
      if (!sm) {
        if (e <= 0) return;
        sm = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
        const meshes: THREE.Mesh[] = [];
        root.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || o.userData.shell) return;
          const mt = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
          if (!mt.visible || mt.colorWrite === false || (mt.transparent && mt.opacity === 0)) return;
          meshes.push(m);
        });
        for (const m of meshes) {
          const sh = new THREE.Mesh(m.geometry, sm);
          sh.userData.shell = true;
          sh.raycast = () => {};
          m.add(sh);
        }
        shells.set(root, sm);
      }
      sm.opacity = e;
    };
    const named = (hit: THREE.Object3D, name: string | (() => string), glow: () => THREE.Object3D | null) => {
      const ia = hit.userData.ia as { onHover?: (on: boolean) => void } | undefined;
      if (!ia) return;
      const h0 = ia.onHover;
      ia.onHover = (on: boolean) => {
        h0?.(on);
        tag.textContent = typeof name === 'string' ? name : name();
        tag.style.display = on ? 'block' : 'none';
        setGlow(lit, 0);
        lit = on ? glow() : null;
        setGlow(lit, 0.22);
      };
    };
    named(car.standHit, '车撑', () => car.stand);
    named(car.pin, '铜辖', () => car.pin);
    car.wheelHits.forEach((h, i) => named(h, () => (drv.chock === (i ? 'R' : 'L') ? '轫（再点撤掉）' : '轫：垫在这只轮下'), () => car.chocks[i]));
    rig.onChange.push(() => {
      tag.style.display = 'none';
      setGlow(lit, 0);
      lit = null;
    });
    // 鼓车的足轮：两只小轮都套对了等着推一步、修好了等着挂车时，慢慢亮
    stage.onUpdate(() => {
      const right = fit.xia === DRUM_RIGHT.xia && fit.zhong === DRUM_RIGHT.zhong;
      const on =
        active() &&
        ((rig.current.id === 'gu4' && panelOpen && right && !has(L4_FLAG.gu)) ||
          (rig.current === yardView && has(L4_FLAG.gu) && has(L4_FLAG.chu) && has(L4_FLAG.pin) && !has(L4_FLAG.gua)));
      const e = on ? 0.13 + 0.1 * Math.sin(glowT * 2.4) : 0;
      for (const w of drum.wheels) setGlow(w, e);
    });
  }
  // 验收用的把手（只在开发版）：冷玩代理、截图脚本拿得到车和开车的状态
  if (import.meta.env.DEV) (window as unknown as { __l4: unknown }).__l4 = { car, drv, yard, drum, st, kicker, kick };
  ctx.l4 = {
    dormant() {
      stage.grade.uniforms.uLensMask.value = 0;
      st.setDawn(0);
      setLamps(false);
      st.windowPane.visible = false;
      kick.i = 0;
      shaft.visible = false;
      yard.beamGlow.visible = false;
      bar.hidden = true;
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
