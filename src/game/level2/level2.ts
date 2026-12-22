import { instrument } from '../../ui/instrument';
import { passage, closing, nextChapter } from '../passage';
import * as THREE from 'three';
import { angleAround, twistTracker } from '../../engine/interact';
import { clamp, ease, tween, wait, wrapPi } from '../../engine/tween';
import { makePickup } from '../box';
import type { Ctx } from '../ctx';
import { beamMat } from '../finaleFx';
import { buildEwer, buildYuheng, EWER_TIP, ITEMS, YUHENG_READ } from '../items';
import { canvasTex, FONT_SEAL, lathe, shadowed, twistGlyph, type Mats } from '../mats';
import { DIPPER, DIPPER_LINES } from '../puzzles/top';
import type { Room } from '../room';
import { SKY_LAYER } from '../sky';
import { buildArmillary, POINTER_AT, SCREW_DIR } from './armillary';
import { CHEN, CLOCK_START, CLOCK_TARGET, clockCloses, CRANK_STEP, hintsL2, isLevel as levelOf, L2_FLAG, L2_SAVE, litLines, LUOSHU_LINES, LUOSHU_START, luoshuSolved, LV, SCREW_NAME, SCREW_MAX, SCREW_START, sceneFromFlags, swapTiles } from './logic';
import { buildLuoshu, tileRest } from './luoshu';

/**
 * 第二关《玉衡》：案旁的浑仪。
 *
 *   璇玑随第一关通关带在手上；想装回去，仪器却是歪的
 *   → 案角的水壶 → 往水趺的十字槽注水 → 拧四角的螺柱校平（一柱一标）
 *   ‖ 高几一角的九宫盘：铜牌换位排成洛书（纵横十五）→ 暗屉弹开：玉衡、观星簿残页
 *   → 镜照璇玑：斗形浮出 → 璇玑归位 → 玉衡入位
 *   → 窥管里正极 ‖ 定时（外环十二律、内环十二辰，推合，镜下读合符）→ 按次序认星 → 终章
 *
 * 纯逻辑、存档键、提示在 logic.ts；设计与诚实条件见 docs/levels/L2/DESIGN.md。
 * 2026-12-20 用户定（DESIGN「2026-12-20 简化」）：正极改成在星盘上点北辰；
 * 量星不再落始针、拨刻度轮，改成照合符的次序认三颗星：大角 → 角宿 → 角宿之南的客星。
 */

const D2R = Math.PI / 180;
/** 两环都是十二格 */
const RING_STEP = (Math.PI * 2) / 12;
/**
 * 两环推合之前，窥管里是「今夜」的天：转角固定（两环转动不带天，H15）。推合之后换成黄钟·子那一夜（转角 0）。
 * 取旧版开局两环所在的那一夜，窥管里的天和旧版一样。
 */
const NOW_THETA = -Math.PI / 2;

/** 古式读数：101 → 百一，91 → 九十一，13 → 十三（和合符「去极百一度」同一种写法） */
function cnNum(n: number): string {
  const D = '〇一二三四五六七八九';
  if (n === 0) return '〇';
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const o = n % 10;
  let out = h ? (h === 1 ? '百' : D[h] + '百') : '';
  if (t) out += (t === 1 && !h ? '' : D[t]) + '十';
  if (o) out += D[o];
  return out;
}
/**
 * 窥管视野（度）。
 * 原来是 6°，那是给已删掉的「摇三格、留印、求三点圆心」定的（H4：离极 4° 的星摇一格就出视野）。
 * 2026-12-20 用户定：放到 12°。角宿那两颗星相距 6.5°，6° 的视野里永远只能看见一颗——
 * 「并排两颗白星」这个唯一的识别特征在仪器里根本不成立；顺带把「从大角拖到角宿要拖四屏」也减半。
 */
const SIGHT_FOV = 2 * 6;
const PHI_START = 13 * D2R;

/** 这一关用得着的东西。进关时，上一关用完的信笺之类都清出物品栏 */
const L2_ITEMS = ['lens', 'xuanji', 'ewer', 'yuheng', 'page'];

export function hints2(ctx: Ctx): string[] {
  const s = ctx.state;
  const has = (f: string) => s.has(f);
  return hintsL2(has, s.get<number[]>(L2_SAVE.screws, SCREW_START), ctx.rig.current.id);
}

/** 镜照璇玑：第一关拼出的斗形（和匣顶同一份星位，top.ts 的 DIPPER），斗口两星之间一道短线，不画延长线、不标名 */
function dipperGlow(mats: Mats, lensGlow: (t: THREE.Texture) => THREE.MeshBasicMaterial): THREE.Mesh {
  void mats;
  const N = 1024;
  const S = 1.5;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const X = (x: number) => (x / S + 1) * (N / 2);
  const Y = (y: number) => (1 - y / S) * (N / 2);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineCap = 'round';
  // 别的连线淡、细；斗口那一道又亮又粗，一眼分得出（G5 冷玩：字幕说有亮线，镜下找不着）
  g.lineWidth = 5;
  g.strokeStyle = 'rgba(255,255,255,0.4)';
  for (const [a, b] of DIPPER_LINES) {
    if (a + b === 1) continue; // 斗口那一段单独画
    g.beginPath();
    g.moveTo(X(DIPPER[a].p[0]), Y(DIPPER[a].p[1]));
    g.lineTo(X(DIPPER[b].p[0]), Y(DIPPER[b].p[1]));
    g.stroke();
  }
  // 斗口：两星之间一道更亮更粗的短线，两头略出一点（不延长到北辰）
  const [p0, p1] = [DIPPER[0].p, DIPPER[1].p];
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  g.lineWidth = 18;
  g.strokeStyle = '#fff';
  g.beginPath();
  // 两头各探出星光之外一点：看得出是一道线，又不指到北辰
  g.moveTo(X(p0[0] - dx * 0.4), Y(p0[1] - dy * 0.4));
  g.lineTo(X(p1[0] + dx * 0.4), Y(p1[1] + dy * 0.4));
  g.stroke();
  for (const d of DIPPER) {
    const r = 26;
    const gr = g.createRadialGradient(X(d.p[0]), Y(d.p[1]), 0, X(d.p[0]), Y(d.p[1]), r);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.85)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(X(d.p[0]), Y(d.p[1]), r, 0, Math.PI * 2);
    g.fill();
  }
  const m = lensGlow(canvasTex(c));
  m.depthTest = false;
  // 画布 [-1.5, 1.5]（北辰在正中）。比璇玑外环（半径 0.62）大一圈：斗口要落在玉璧之外，不被璧心的光吃掉
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), m);
  mesh.renderOrder = 9;
  mesh.name = 'doukou';
  return mesh;
}

export function buildLevel2(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, mats } = ctx;
  const sky = room.sky;
  const scene = stage.scene;
  const cam = stage.camera;
  const started = () => state.has('l2_start');
  const active = () => state.has('l2_start') && !state.has('l2_finale');

  // 仪器的「北」对着北辰的方位；极轴该抬多高，由北辰的高度定
  const north = Math.atan2(-sky.pole.x, -sky.pole.z);
  const PHI = Math.asin(sky.pole.y);
  const arm = buildArmillary(ctx, north);
  const C = arm.centre;

  // ---------- 光 ----------
  const lamp = new THREE.SpotLight(0xffd9ad, 0, 36, 0.44, 0.85, 1.6);
  lamp.position.set(C.x + 5.5, 13.5, C.z + 7.5);
  lamp.target.position.set(C.x, 1.8, C.z);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.03;
  lamp.shadow.camera.near = 5;
  lamp.shadow.camera.far = 30;
  const rim = new THREE.PointLight(0x8f9fcf, 0, 22, 1.6);
  rim.position.set(C.x - 5, 6.5, C.z - 6);
  const coreLight = new THREE.PointLight(0x9fe8ff, 0, 16, 1.5);
  coreLight.position.copy(C);
  scene.add(lamp, lamp.target, rim, coreLight);
  let night = 0;
  const applyLamp = () => {
    // 第一关里它只是暗处的一件摆设
    const on = state.has('l3_start') ? 0 : started() ? 1 : .22;
    lamp.visible = rim.visible = on > 0;
    coreLight.visible = started() && on > 0;
    lamp.intensity = 300 * on * (1 - 0.8 * night);
    // 冷光打在红漆案面上会泛紫：压低、少一点蓝（暖边交给案后那支烛）
    rim.intensity = 36 * on * (1 + 0.6 * night);
  };
  const setNight0 = room.setNight;
  room.setNight = (k: number) => {
    setNight0(k);
    night = k;
    applyLamp();
  };
  applyLamp();

  // ---------- 案后角的一支烛 ----------
  // 第一关每张图都有烛光在铜边上勾一道暖边；浑仪只靠顶灯和冷的月光，环是平的、案面发紫（G3 美术评审）。
  // 烛放在进关机位看过去的右后角：从后面把环、龙勾出暖色轮廓，终章夜里也留一点暖。
  const candleG = new THREE.Group();
  candleG.position.set(2.3, 0, -2.3);
  arm.root.add(candleG);
  const stick = lathe(
    [
      [0, 0],
      [0.26, 0],
      [0.28, 0.035],
      [0.13, 0.07],
      [0.06, 0.14],
      [0.05, 0.42],
      [0.1, 0.46],
      [0.05, 0.5],
      [0.05, 0.74],
      [0.2, 0.78],
      [0.21, 0.82],
      [0, 0.82],
    ],
    ctx.mats.bronze,
    32,
  );
  stick.rotation.x = -Math.PI / 2;
  candleG.add(shadowed(stick));
  const wax = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.07, 0.5, 16),
    new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.7, emissive: 0xff9a4a, emissiveIntensity: 0.25 }),
  );
  wax.position.y = 0.82 + 0.25;
  candleG.add(shadowed(wax));
  const flameC = document.createElement('canvas');
  flameC.width = 64;
  flameC.height = 128;
  {
    const g = flameC.getContext('2d')!;
    const gr = g.createRadialGradient(32, 86, 2, 32, 70, 58);
    gr.addColorStop(0, 'rgba(255,255,240,1)');
    gr.addColorStop(0.25, 'rgba(255,214,120,0.95)');
    gr.addColorStop(0.6, 'rgba(255,120,30,0.35)');
    gr.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(32, 72, 20, 54, 0, 0, Math.PI * 2);
    g.fill();
  }
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(flameC), blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.2, 1.9, 1.5) }));
  flame.scale.set(0.2, 0.4, 1);
  flame.position.y = 0.82 + 0.5 + 0.16;
  candleG.add(flame);
  const candleLight = new THREE.PointLight(0xff9a4a, 0, 9, 1.6);
  candleLight.position.y = 0.82 + 0.5 + 0.18;
  candleG.add(candleLight);
  const candleBase = () => (started() && !state.has('l4_start') ? 22 * (1 + 0.6 * night) : 0);

  // ---------- 浑仪案角的水壶 ----------
  // 旧存档里的砚滴就是它（换名在 State.load 里做，要赶在 main.ts 滤掉物品表里没有的物品之前）
  const ewer = buildEwer(mats);
  // 进关机位下的左手案角：空着的一块案面，不会被字幕压住；壶嘴朝着水趺
  ewer.position.set(-2.35, 0, 2.35);
  ewer.rotation.y = 0.55;
  arm.root.add(ewer);
  makePickup(ctx, ewer, 'ewer', { views: ['armil', 'armilBase', 'armilCore', 'armilDrawer', 'armilBoard'], enabled: started });
  // 倒水时悬在槽上的那一把（平时不显）
  const pourG = new THREE.Group();
  const pourer = buildEwer(mats);
  pourG.add(pourer);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.01, 1, 8), new THREE.MeshBasicMaterial({ color: 0xbfe9f2, transparent: true, opacity: 0.6, depthWrite: false }));
  stream.geometry.translate(0, -0.5, 0);
  pourG.add(stream);
  pourG.visible = false;
  arm.base.add(pourG);

  // ---------- 机位 ----------
  // 这一关不用回书案：浑仪就是根机位
  const overview = rig.add({ id: 'armil', parent: null, target: new THREE.Vector3(C.x, 1.75, C.z), yaw: 0.35, pitch: 0.34, dist: 14.3, yawRange: Infinity, pitchMin: 0.04, pitchMax: 1.25, distMin: 8, distMax: 17, label: '浑仪' });
  const footView = rig.add({ id: 'armilBase', parent: 'armil', target: new THREE.Vector3(C.x, 0.5, C.z), yaw: north, pitch: 0.42, dist: 7.2, yawRange: Infinity, pitchMin: 0.24, pitchMax: 0.6, distMin: 4.6, distMax: 8.2, label: '水趺' });
  rig.add({ id: 'armilCore', parent: 'armil', target: C.clone(), yaw: north + Math.PI, pitch: 0.5, dist: 7.2, yawRange: Infinity, pitchMin: -0.2, pitchMax: 1.3, distMin: 4.2, distMax: 8.2, label: '璇玑' });
  const fitStand = () => {
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
    for (const [v, dist, width] of [[overview, 14.3, 4.15], [footView, 7.2, 3.45]] as const) {
      v.dist = Math.max(dist, width / half);
      v.distMax = v.dist * 1.18;
      rig.refit(v);
    }
  };
  fitStand();
  window.addEventListener('resize', fitStand);
  const drawerAt = arm.drawerBay.getWorldPosition(new THREE.Vector3());
  rig.add({ id: 'armilDrawer', parent: 'armil', target: drawerAt.clone().add(new THREE.Vector3(Math.sin(north) * 0.9, -0.1, Math.cos(north) * 0.9)), yaw: north, pitch: 0.95, dist: 4.4, yawRange: 0.7, pitchMin: 0.55, pitchMax: 1.25, label: '暗屉' });
  // 九宫盘：高几一角，从玩家这一面俯看
  const board = buildLuoshu(mats);
  board.root.position.set(2.15, 0, 2.15);
  board.root.rotation.y = 0;
  arm.root.add(board.root);
  arm.root.updateWorldMatrix(true, true);
  const boardAt = board.root.localToWorld(new THREE.Vector3(0, 0.3, 0));
  rig.add({ id: 'armilBoard', parent: 'armil', target: boardAt, yaw: north, pitch: 1.0, dist: 3.6, yawRange: 0.6, pitchMin: 0.7, pitchMax: 1.35, distMin: 2.6, distMax: 4.6, label: '九宫盘' });
  // 定时：顺着极轴正对两道环，像看一面表盘。俯仰跟着极轴走（每帧更新）。
  // 不挂机位名：顶上那块地方留给金针读数；镜头略抬，把环让到读数下面
  const timeView = rig.add({ id: 'armilTime', parent: 'armilCore', target: new THREE.Vector3(C.x, C.y + 0.03, C.z), yaw: north + Math.PI, pitch: PHI, dist: 9.2, yawRange: 0.16, distMin: 7, distMax: 10.5 });
  // 正对两环时，六合仪的子午环正好挡住两格，地平环又遮住下半圈。
  // 进入这一个操作机位才淡去外架，退回时复原，不能改到共用的铜材质。
  const frameMats: { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; ghost: THREE.Material | THREE.Material[] }[] = [];
  const ghost = (m: THREE.Material) => {
    const copy = m.clone();
    copy.transparent = true;
    copy.opacity *= .1;
    copy.depthWrite = false;
    return copy;
  };
  for (const part of arm.axis.parent!.children) {
    if (part === arm.axis) continue;
    part.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const original = mesh.material;
      frameMats.push({ mesh, original, ghost: Array.isArray(original) ? original.map(ghost) : ghost(original) });
    });
  }
  rig.onChange.push(v => {
    for (const f of frameMats) f.mesh.material = v === timeView ? f.ghost : f.original;
  });
  const sizeRings = () => {
    const aspect = window.innerWidth / window.innerHeight;
    const fov = aspect < 1 ? 36 + (1 - aspect) * 34 : 36;
    timeView.dist = Math.max(9.2, 2.45 / (Math.tan(fov * D2R / 2) * aspect));
    timeView.distMax = timeView.dist * 1.12;
    rig.refit(timeView);
  };
  sizeRings();
  window.addEventListener('resize', sizeRings);
  // 刻缝特写：推合之后点金针框凑近读缝。机位每次进之前按极轴现在的仰角重摆（seamView()）
  const seamCam = rig.add({ id: 'armilSeam', parent: 'armilTime', target: new THREE.Vector3(), yaw: north + Math.PI, pitch: PHI, dist: 2.7, yawRange: 0.16, distMin: 1.9, distMax: 3.3, label: '刻缝' });
  /**
   * 刻缝机位比「正对环面」压低这么多（弧度）。定过极之后极轴抬到三十几度，顺着极轴正对着看时，
   * 六合仪的卯酉环正好横在金针框旁那一列合符的头两个字上（2026-12-12 冷玩：「去极百一度」的「去」被环沿挡住）；
   * 没定极时极轴只有十三度，卯酉环在画外，所以 G5 自测读得出。压低 0.24、俯仰只许在 [-0.2, +0.1] 里摆、偏航 ±0.16：
   * 三种极轴仰角（13°、25°、34.7°）、远近 1.9–3.3 扫过 375 个姿态，两列字都不被六合仪的环、金针框和它的细弧挡住
   * （只算了几何：从机位到每个字 25 个采样点连线，看先碰到什么；画面还要在浏览器里看）。
   */
  const SEAM_DIP = 0.24;
  rig.add({ id: 'sight', parent: 'armilCore', target: C.clone(), yaw: 0, pitch: 0, dist: 1.3, yawRange: 0.01, distMin: 1.3, distMax: 1.3, label: '窥管' });
  rig.add({ id: 'armilEnd0', parent: null, target: C.clone(), yaw: 0.2, pitch: 0.34, dist: 7, yawRange: Infinity });
  // 字幕机位：仪器让到画面上半，下半留给字；字幕收了再推近成可环视的常驻机位
  rig.add({ id: 'armilEnd', parent: null, target: new THREE.Vector3(C.x, 0.3, C.z), yaw: 0.3, pitch: 0.02, dist: 18, yawRange: Infinity });
  // 终章停留：浑仪撑满、桌腿裁出画外，案上那支烛留在画里当暖色的锚（G3 美术评审）
  rig.add({ id: 'armilStay', parent: null, target: new THREE.Vector3(C.x, 2.7, C.z), yaw: 0.3, pitch: 0.1, dist: 12, yawRange: Infinity, pitchMin: -0.06, pitchMax: 1.2, distMin: 8, distMax: 17 });

  const hidden = () => new THREE.MeshBasicMaterial();
  const zoneAll = (make: () => THREE.Mesh, view: string, from: string[], enabled: () => boolean = started) => {
    for (const f of from) input.addZone(make(), view, f, enabled);
  };
  zoneAll(
    () => {
      const z = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.9, 20), hidden());
      z.position.set(0, 0.4, 0);
      arm.root.add(z);
      return z;
    },
    'armilBase',
    ['armil', 'armilCore', 'armilDrawer', 'armilBoard'],
  );
  zoneAll(
    () => {
      const z = new THREE.Mesh(new THREE.SphereGeometry(2.45, 16, 12), hidden());
      z.position.set(0, C.y - arm.root.position.y, 0);
      arm.root.add(z);
      return z;
    },
    'armilCore',
    ['armil', 'armilBase', 'armilDrawer', 'armilBoard'],
  );
  zoneAll(
    () => {
      const z = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 2.4), hidden());
      z.position.set(0, 0, 0.7);
      arm.drawerBay.add(z);
      return z;
    },
    'armilDrawer',
    ['armil', 'armilBase', 'armilBoard'],
    () => drawerOpen(),
  );
  input.addZone(board.zone, 'armilBoard', 'armil', started);
  input.addZone(board.zone, 'armilBoard', 'armilBase', started);
  input.addZone(board.zone, 'armilBoard', 'armilDrawer', started);

  // 推合之后也进得去：合符要能读第二次（点金针框凑近刻缝）
  input.addZone(arm.timeZone, 'armilTime', 'armilCore', () => active());

  // 这一下点下去，眼睛看到的是 groups 里的哪一组：只认看得见的面，看不见的抓取面、点击区不算。
  // 螺柱的握把、球心的隐形靶都比器物本身大一圈，会接走落在别的器物上的点击（2026-12-12 冷玩：
  // 水趺近景里点九宫盘出螺柱的话；斜着看时点刻字环的近半圈被球心接走）。接到点击的先用它问一句
  const probe = new THREE.Raycaster();
  const shown = (o: THREE.Object3D) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m || o.userData.fx || (Array.isArray(m) ? m.every((x) => !x.visible) : !m.visible)) return false;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  const seenFirst = (r: THREE.Ray, groups: THREE.Object3D[]): THREE.Object3D | null => {
    probe.set(r.origin, r.direction);
    for (const hit of probe.intersectObjects(groups, true)) {
      if (!shown(hit.object)) continue;
      for (let p: THREE.Object3D | null = hit.object; p; p = p.parent) if (groups.includes(p)) return p;
    }
    return null;
  };
  /** 登记了可操作物、自己又不拧不转的大件：在它身上起手的拖动照旧环视，不然这一大块拖不动镜头 */
  const orbitDrag = (c: { dx: number; dy: number }) => {
    if (rig.current.orbit !== false) rig.orbit(c.dx, c.dy);
  };

  // 调色终道的整屏明暗，走游戏时钟
  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };

  // =====================================================================
  //  一、璇玑：上一关的奖励，进关就在手上；用完的信笺清掉
  // =====================================================================
  const carry = () => {
    if (!state.has('got_xuanji')) {
      state.set('got_xuanji');
      if (!state.has('l2_core') && !state.items.includes('xuanji')) state.items.push('xuanji');
    }
    state.items = state.items.filter((i) => L2_ITEMS.includes(i));
    state.save();
    ctx.inv.drop();
    ctx.inv.refresh();
  };

  // =====================================================================
  //  二、水趺：注水、校平
  // =====================================================================
  const h = [...state.get<number[]>(L2_SAVE.screws, SCREW_START)];
  // 旧版的 bug：校平之后，同一笔里多画的那一截还会接着拧，存档里四柱不等高、浑仪永远歪着。读档时扳回水平
  if (state.has('l2_level') && !levelOf(h)) {
    h[2] = h[0];
    h[3] = h[1];
    state.set(L2_SAVE.screws, [...h]);
  }
  const disp = [...h];
  let wet = state.has('l2_water') ? 1 : 0;
  const isLevel = () => levelOf(h);
  const DRY = '十字槽是干的，四枚朱漆浮标沉在槽底。槽沿刻着「注水取平」——案角上就搁着一把水壶。';

  /** 水壶悬到离镜头最近的那一道槽上，倾过去，水顺着槽漫开 */
  const pour = async () => {
    // 挑朝着镜头的那一臂
    const toCam = arm.base.worldToLocal(cam.position.clone()).setY(0).normalize();
    let best = 0;
    SCREW_DIR.forEach(([dx, dz], i) => {
      if (dx * toCam.x + dz * toCam.z > SCREW_DIR[best][0] * toCam.x + SCREW_DIR[best][1] * toCam.z) best = i;
    });
    const [dx, dz] = SCREW_DIR[best];
    pourG.position.set(dx * 2.55, 1.35, dz * 2.55);
    // 壶嘴（模型的 +X）朝中柱
    pourG.rotation.y = Math.atan2(dz, -dx);
    pourer.rotation.z = 0;
    stream.visible = false;
    pourG.visible = true;
    const TILT = 0.95;
    const tip = new THREE.Vector3();
    const place = (k: number) => {
      pourer.rotation.z = -TILT * k;
      tip.copy(EWER_TIP).applyAxisAngle(new THREE.Vector3(0, 0, 1), -TILT * k);
      stream.position.copy(tip);
    };
    await tween(0.35, (k) => pourG.scale.setScalar(0.4 + 0.6 * k), ease.out);
    await tween(0.6, place, ease.inOutSine);
    stream.visible = true;
    // 水柱从壶嘴落到槽里
    const drop = pourG.position.y + tip.y - 0.37;
    for (let i = 0; i < 6; i++) sfx.pluck(900 + ((i * 173) % 500), 0.12, i * 0.28);
    void tween(0.25, (k) => (stream.scale.y = Math.max(0.01, drop * k)));
    await tween(2.2, (k) => (wet = k), ease.inOutSine);
    await tween(0.2, (k) => (stream.scale.x = stream.scale.z = 1 - k));
    stream.visible = false;
    stream.scale.set(1, 1, 1);
    await tween(0.45, (k) => place(1 - k), ease.inOutSine);
    await tween(0.3, (k) => pourG.scale.setScalar(1 - 0.6 * k), ease.in);
    pourG.visible = false;
  };

  /** 拿着水壶点水趺：往十字槽里注水 */
  const tryPour = () => {
    if (!ctx.inv.has('ewer')) {
      sfx.deny();
      hud.say(DRY, 6);
      return;
    }
    if (!ctx.inv.use('ewer')) return;
    state.set('l2_water');
    input.locked = true;
    void pour().then(() => {
      input.locked = false;
      if (isLevel()) void level();
      else hud.say('浮标漂向高处。绕柱拧动或点柱细调，让四枚浮标都停在金线上。', 7);
    });
  };
  input.add(arm.base, {
    views: ['armilBase'],
    enabled: () => active() && !state.has('l2_water'),
    onClick: tryPour,
  });
  // 头一回凑近底座、槽还干着：把它要什么说出来
  let toldDry = false;
  rig.onChange.push((v) => {
    if (v.id !== 'armilBase' || toldDry || !active() || state.has('l2_water')) return;
    toldDry = true;
    hud.say(ctx.inv.has('ewer') ? '十字槽是干的，四枚朱漆浮标沉在槽底。槽沿刻着「注水取平」。' : DRY, 6);
  });

  let toldFloat = state.has('l2_level');
  let toldGrab = -1e9;
  /** 南北、东西两道里已经平了几道（平一道响一声） */
  const flat = () => (h[0] === h[2] ? 1 : 0) + (h[1] === h[3] ? 1 : 0);
  const turn = (i: number, d: number): boolean => {
    // 平了就锁住：同一笔里画过头的那一截不再算数
    if (state.has('l2_level')) return false;
    if (h[i] + d < 0 || h[i] + d > SCREW_MAX) {
      sfx.deny();
      hud.say('这一柱拧到头了。', 3);
      return false;
    }
    const before = flat();
    h[i] += d;
    sfx.gear(0.7);
    state.set(L2_SAVE.screws, [...h]);
    if (!state.has('l2_water')) return true;
    if (isLevel()) void level();
    else if (flat() > before) {
      sfx.bell(880, 0.1, 0, 2);
      hud.say('这一道平了：两头的浮标都停在金线上，金线亮了。还有一道。', 4);
    } else if (!toldFloat) {
      toldFloat = true;
      hud.say('浮标跟着动了。它总往高的一头跑——哪一枚贴着槽头，就把它旁边这根螺柱顺时针拧低。', 6);
    }
    return true;
  };
  // 拧：按住螺柱，绕着它画圈。不认圆心，只认笔迹拐了多少弯——
  // 圈画大画小、画歪、画在哪儿都算数。逆时针升，顺时针降，四分之一圈一格。
  const QUARTER = Math.PI / 2;
  /** 各柱不满一格的余转角（旋钮跟手用） */
  const spin = [0, 0, 0, 0];
  const rot = [0, 0, 0, 0];
  let grabbed = -1;
  let adjusting = -1;
  const adjust = instrument(ctx, 'screw-trim', () =>
    active() && rig.current.id === 'armilBase' && adjusting >= 0 && !state.has(L2_FLAG.level));
  adjust.watch(() => adjust.show(SCREW_NAME[adjusting] + '柱'));
  const fine = (d: number) => {
    if (grabbed >= 0) return;
    spin[adjusting] = 0;
    turn(adjusting, d);
  };
  adjust.button('↶ 升', () => fine(1));
  adjust.button('↷ 降', () => fine(-1));
  adjust.button('收起', () => { adjusting = -1; });
  rig.onChange.push(() => { adjusting = -1; });
  // 钮顶一圈带箭头的弧：告诉人这东西是转的；跟着旋钮一起转
  const twistTex = twistGlyph();
  const twistMats = arm.screws.map((sc) => {
    const m = new THREE.MeshBasicMaterial({ map: twistTex, color: 0xffd88a, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), m);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.2;
    ring.renderOrder = 4;
    (sc.userData.knob as THREE.Group).add(ring);
    return m;
  });
  arm.screws.forEach((sc, i) => {
    const tw = twistTracker();
    /** 这一笔拖了多长（像素）、有没有得到过回应（走了一格，或者「拧到头了」） */
    let path = 0;
    let answered = false;
    input.add(sc, {
      views: ['armilBase'],
      cursor: 'grab',
      enabled: () => active() && !state.has('l2_level'),
      onDragStart: () => {
        tw.reset();
        grabbed = i;
        path = 0;
        answered = false;
      },
      onDrag: (c) => {
        if (state.has('l2_level')) {
          spin[i] = 0;
          return;
        }
        path += Math.hypot(c.dx, c.dy);
        // 顺时针拧低
        spin[i] -= tw.feed(c.dx, c.dy);
        while (Math.abs(spin[i]) >= QUARTER) {
          const d = Math.sign(spin[i]);
          answered = true;
          if (!turn(i, d)) {
            spin[i] = 0;
            break;
          }
          spin[i] -= d * QUARTER;
          if (state.has('l2_level')) break;
        }
      },
      onDragEnd: (c) => {
        grabbed = -1;
        // 一笔拖完一格没走：说清是哪一类没拧上。以前只有单击才教拧法，直着拖、没拧够都是横杆不动也不出字，
        // 分不清是没按对地方还是没拧够（2026-12-12 冷玩）。拧法不变，只补这一句
        if (c.click || c.cancelled || answered || path < 24 || state.has('l2_level')) return;
        adjusting = i;
        toldGrab = stage.time;
        hud.say('螺柱未咬上。绕一圈能转四格，也可用「升」「降」细调。', 5);
      },
      onClick: (c) => {
        grabbed = -1;
        // 握把是比旋钮大一圈、高一截的看不见的圆柱，从有的方向看过去盖住九宫盘、水壶的一角：
        // 点在握把上、眼睛看到的却是盘或壶，就当点的是盘或壶（2026-12-12 冷玩：水趺近景里点铜盘下半出螺柱的话）
        const seen = seenFirst(c.ray, [arm.base, board.root, ewer]);
        if (seen === board.root) {
          void rig.go('armilBoard');
          return;
        }
        if (seen === ewer) {
          (ewer.userData.ia as { onClick?: (c: unknown) => void } | undefined)?.onClick?.(c);
          return;
        }
        // 螺柱的抓取面盖住了大半段槽：拿着水壶点槽，就是往槽里倒水（冷玩时点槽身没反应，只点中心才倒得进）
        if (!state.has('l2_water') && ctx.inv.held === 'ewer') {
          tryPour();
          return;
        }
        adjusting = i;
        if (stage.time - toldGrab > 5) {
          toldGrab = stage.time;
          hud.say(state.has('l2_water') ? '绕柱拧动，或点「升」「降」逐格细调。' : '按住螺柱画圈能拧动。槽里没有水，看不出平不平。', 4);
        }
      },
    });
  });

  // 暗屉里的两样东西
  const tubeItem = buildYuheng(mats);
  // 目端的金盏比旧版宽：缩一点、斜一点，别让它穿出屉的侧板（G3 美术复审）
  tubeItem.scale.setScalar(0.86);
  tubeItem.position.set(-0.1, -0.085, -0.6);
  tubeItem.rotation.y = 0.24;
  arm.drawer.add(tubeItem);
  const pageItem = ITEMS.page.build(mats);
  pageItem.scale.setScalar(1.25);
  pageItem.rotation.set(-Math.PI / 2, 0, 0.3);
  pageItem.position.set(0.3, -0.175, -1.15);
  arm.drawer.add(pageItem);
  const inDrawer = [tubeItem, pageItem];
  const drawerOpen = () => sceneFromFlags((f) => state.has(f)).drawerOpen;
  makePickup(ctx, tubeItem, 'yuheng', { views: ['armilDrawer'], enabled: drawerOpen });
  makePickup(ctx, pageItem, 'page', {
    views: ['armilDrawer'],
    enabled: drawerOpen,
    onPick: () => {
      sfx.paper();
      void hud.showNote(ITEMS.page.note!);
    },
  });
  for (const o of inDrawer) if (!drawerOpen()) o.userData.stowed = true;
  const showDrawerItems = () => {
    for (const o of inDrawer) {
      if (o.userData.stowed) {
        o.visible = !state.has(o === tubeItem ? 'got_yuheng' : 'got_page');
        o.userData.stowed = false;
      }
    }
  };
  for (const o of inDrawer) if (o.userData.stowed) o.visible = false;

  const level = async () => {
    if (state.has('l2_level')) return;
    state.set('l2_level');
    sfx.solve();
    await wait(0.6);
    hud.say(state.has(L2_FLAG.core) ? '水定了，仪正了。' : '水定了，仪正了。浑仪正中空着的那一重，枢座也跟着正了。', 6);
  };
  const openDrawer = async () => {
    showDrawerItems();
    await rig.go('armilDrawer', 1.5);
    sfx.latch();
    sfx.slide(0.8);
    await tween(0.9, (k) => arm.setDrawer(k), ease.out);
    sfx.clunk(0.7);
  };

  // =====================================================================
  //  二·五、高几九宫盘：洛书
  // =====================================================================
  const tiles = [...state.get<number[]>(L2_SAVE.tiles, LUOSHU_START)];
  /** 每块牌（按刻的数）此刻的位置、要去的位置；拿起来的那块抬高 */
  const tileAt = (v: number) => tiles.indexOf(v);
  let lifted = -1; // 拿起来的那一格
  let swapping = false;
  const lineGlow = LUOSHU_LINES.map(() => 0);
  const lineWant = () => {
    const lit = new Set(litLines(tiles));
    return LUOSHU_LINES.map((_, k) => (lit.has(k) ? 1 : 0));
  };
  let want = lineWant();
  const placeTiles = () => {
    board.tiles.forEach((t, k) => {
      tileRest(tileAt(k + 1), t.position);
      t.rotation.set(0, 0, 0);
    });
  };
  placeTiles();
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  let toldBoard = false;
  rig.onChange.push((v) => {
    if (v.id !== 'armilBoard' || toldBoard || !active() || state.has(L2_FLAG.luoshu)) return;
    toldBoard = true;
    hud.say('一面九宫盘：方座圆盘，九块铜牌嵌在浅槽里，牌上的乳丁从一数到九。盘沿四方各刻一字——「纵横十五」。', 8);
  });
  const lift = (cell: number, up: boolean) => {
    const t = board.tiles[tiles[cell] - 1];
    const y0 = t.position.y;
    const y1 = tileRest(cell, _a).y + (up ? 0.09 : 0);
    void tween(0.18, (k) => (t.position.y = y0 + (y1 - y0) * k), ease.out);
  };
  const swapCells = async (i: number, j: number) => {
    swapping = true;
    const ti = board.tiles[tiles[i] - 1];
    const tj = board.tiles[tiles[j] - 1];
    const before = litLines(tiles).length;
    tileRest(i, _a);
    tileRest(j, _b);
    const fromI = ti.position.clone();
    const fromJ = tj.position.clone();
    sfx.slide(0.35, 0.5);
    await tween(
      0.42,
      (k) => {
        // 拿起的那块从上面越过去，另一块贴着盘面滑过去
        ti.position.lerpVectors(fromI, _b, k);
        ti.position.y = THREE.MathUtils.lerp(fromI.y, _b.y, k) + Math.sin(Math.PI * k) * 0.12;
        tj.position.lerpVectors(fromJ, _a, k);
        tj.position.y = THREE.MathUtils.lerp(fromJ.y, _a.y, k) + Math.sin(Math.PI * k) * 0.02;
      },
      ease.inOutSine,
    );
    const nt = swapTiles(tiles, i, j);
    tiles.splice(0, 9, ...nt);
    state.set(L2_SAVE.tiles, [...tiles]);
    sfx.click(0.9);
    want = lineWant();
    const after = litLines(tiles).length;
    swapping = false;
    if (luoshuSolved(tiles)) {
      void solveBoard();
      return;
    }
    // 每多亮一条线，一声清响（亮线变少不出声：没有方向，只有结果）
    if (after > before) sfx.bell(1046.5, 0.08, 0.05, 1.6);
  };
  const solveBoard = async () => {
    if (state.has(L2_FLAG.luoshu)) return;
    state.set(L2_FLAG.luoshu);
    input.locked = true;
    sfx.bell(784, 0.12, 0.15, 3);
    sfx.bell(1174.7, 0.1, 0.4, 3);
    await wait(1.1);
    sfx.solve();
    // 天盘「咔」地松转一下：盘下的销退了，高几的暗屉跟着弹开
    sfx.latch();
    await tween(0.5, (k) => (board.disc.rotation.y = Math.sin(Math.PI * k) * 0.04), ease.inOutSine);
    await wait(0.3);
    await openDrawer();
    input.locked = false;
    hud.say('八线俱亮，纵横十五。天盘底下「嗒」的一声，高几的暗屉弹了出来。', 6);
  };
  board.tiles.forEach((t, k) => {
    input.add(t, {
      views: ['armilBoard'],
      enabled: () => active() && !state.has(L2_FLAG.luoshu) && !swapping,
      onClick: () => {
        const cell = tileAt(k + 1);
        if (lifted < 0) {
          lifted = cell;
          sfx.tick();
          lift(cell, true);
          return;
        }
        if (lifted === cell) {
          lifted = -1;
          sfx.tick(0.6);
          lift(cell, false);
          return;
        }
        const from = lifted;
        lifted = -1;
        void swapCells(from, cell);
      },
    });
  });
  // 九宫盘整件也接点击。凑近用的点击区是「谁的命中点近算谁」，而盘的点击区和水趺、球心那两只是叠着的：
  // 盘转到浑仪背后、侧后时，射线先穿过水趺那一圈，点盘进的是水趺；凑近之后牌不接点击的时候
  // （解开之后、两块牌换位的那半秒、点在牌与牌之间的盘面上），点击也穿到底下的水趺点击区，镜头跳走（2026-12-12 冷玩）。
  // 可操作物排在点击区前面：点在看得见的盘上，就只和盘有关
  const BOARD_FROM = ['armil', 'armilBase', 'armilCore', 'armilDrawer', 'armilBoard'];
  let toldSet = -1e9;
  input.add(board.root, {
    views: ['armil'],
    get cursor() {
      return rig.current.id === 'armilBoard' ? '' : 'zoom-in';
    },
    enabled: () => active() && BOARD_FROM.includes(rig.current.id),
    onDrag: orbitDrag,
    onClick: () => {
      if (rig.current.id !== 'armilBoard') {
        void rig.go('armilBoard');
        return;
      }
      if (state.has(L2_FLAG.luoshu)) {
        if (stage.time - toldSet > 5) {
          toldSet = stage.time;
          hud.say('八线俱亮，九块铜牌都咬定在槽里，提不起来了。', 4);
        }
        return;
      }
      // 点在盘面上（不是牌上）：手里提着的那块放回去
      if (lifted >= 0 && !swapping) {
        sfx.tick(0.6);
        lift(lifted, false);
        lifted = -1;
      }
    },
  });
  // 离开九宫盘时，拿起的牌放回原处
  rig.onChange.push((v) => {
    if (v.id === 'armilBoard' || lifted < 0) return;
    lift(lifted, false);
    lifted = -1;
  });

  // =====================================================================
  //  三、璇玑归位、玉衡入位
  // =====================================================================
  // 装进浑仪的璇玑在镜下也浮出同一个斗形：先装了璇玑、没在物品栏里照过它的人，线索不能就此断了（G5 冷玩卡在这里）。
  // 璧在这个机位里多半是侧着的，贴在璧面上看不出来：浮在璧心、正对镜头，画布正中就是璧心（玉衡穿过的那个孔）。
  // 只在凑近浑仪正中（armilCore）时出现，不在总览里飘一个大斗
  const coreDipper = dipperGlow(mats, (t) => ctx.lens.glowMat(t, 0x8fe9ff, 1.8));
  // 1.7 时整只勺子在这个机位里只有七十来像素，斗口那一道看不出（G5 冷玩）
  coreDipper.scale.setScalar(2.5);
  coreDipper.visible = false;
  scene.add(coreDipper);
  const _bi = new THREE.Vector3();
  const poseCoreDipper = () => {
    const k = ctx.lens.amount;
    const on = k > 0.01 && state.has(L2_FLAG.core) && rig.current.id === 'armilCore' && !sighting;
    coreDipper.visible = on;
    if (!on) return;
    (coreDipper.material as THREE.MeshBasicMaterial).opacity = k;
    arm.tube.parent!.getWorldPosition(_bi);
    coreDipper.position.copy(_bi);
    coreDipper.quaternion.copy(cam.quaternion);
  };
  // 想知道玩家有没有把玉衡拿到眼前看过那行字
  const examine0 = ctx.inv.examine.bind(ctx.inv);
  let doukouMesh: THREE.Mesh | null = null;
  let sawDoukou = false;
  ctx.inv.examine = (id: string) => {
    if (id === 'yuheng') state.set('seen_yuheng');
    // 镜照璇玑：拿到眼前的璇玑上多一层只在镜下显形的斗形（场景里那一件不加）
    if (id === 'xuanji' && active()) {
      const b0 = ITEMS.xuanji.build;
      ITEMS.xuanji.build = (m) => {
        const g = b0(m);
        doukouMesh = dipperGlow(m, (t) => ctx.lens.glowMat(t, 0x8fe9ff, 2.4));
        g.add(doukouMesh);
        return g;
      };
      try {
        examine0(id);
      } finally {
        ITEMS.xuanji.build = b0;
      }
      return;
    }
    examine0(id);
  };

  /** 点浑仪正中：装璇玑、穿玉衡，或者说清眼下缺什么 */
  const coreClick = () => {
    if (!state.has('l2_core')) {
      if (!ctx.inv.has('xuanji')) {
        sfx.deny();
        hud.say('浑仪最里面的一重是空的：极轴上只剩两个枢座，像在等一件能转的东西。', 5);
        return;
      }
      if (!state.has('l2_level')) {
        sfx.deny();
        // 照眼下的进度说：水已经注了，就别再只念「注水取平」（2026-12-12 冷玩）
        hud.say(
          state.has('l2_water')
            ? '整座仪器还歪着，枢座也跟着歪，璇玑放不稳。槽里有水了，浮标却还没回到金线上——底座四头的螺柱还得拧。'
            : '整座仪器歪着，枢座也跟着歪，璇玑放不稳。得先把底座校平——底座的槽沿上刻着四个字：「注水取平」。',
          7,
        );
        return;
      }
      if (ctx.inv.held && ctx.inv.held !== 'xuanji') {
        // 拿着玉衡来点：不只说「用不在这里」，说清缺的是哪一层（冷玩：以为玉衡就该先装）
        sfx.deny();
        hud.say(ctx.inv.held === 'yuheng' ? '最里面那一重还空着，玉衡没处可穿：得先有一件能转的东西坐进枢座。' : '浑仪最里面的一重是空的：极轴上只剩两个枢座，像在等一件能转的东西。', 5);
        return;
      }
      if (!ctx.inv.use('xuanji')) return;
      state.set('l2_core');
      arm.showCore(true);
      sfx.clunk();
      sfx.bell(587.33, 0.14, 0.15, 3);
      void tween(0.9, (k) => arm.core.scale.setScalar(0.35 + 0.65 * k), ease.outBack);
      hud.say('璇玑落进枢座，轻轻一拨就转——这才是它本来的位置。', 5);
      return;
    }
    if (!ctx.inv.has('yuheng')) {
      sfx.deny();
      hud.say('璧心的孔空着，还少一支穿过去的东西。', 4);
      return;
    }
    if (!ctx.inv.use('yuheng')) return;
    state.set('l2_tube');
    arm.showTube(true);
    sfx.slide(0.5);
    void tween(0.8, (k) => (arm.tube.position.y = -2.2 * (1 - k)), ease.out).then(() => sfx.click());
    hud.say(
      state.has('seen_yuheng')
        ? '玉衡穿过璧心，与极轴并在一处，被一枚金销销着。凑到下端的目盏上望一望。'
        : `玉衡穿过璧心。入位前你瞥见管身上刻着一行小字：「${YUHENG_READ}」。凑到目盏上望一望。`,
      7,
    );
  };
  input.add(arm.coreZone, {
    views: ['armilCore'],
    // 只在璇玑机位本身：定时子机位里它罩在两环前面，会抢走点环上的字
    enabled: () => active() && !state.has('l2_tube') && rig.current.id === 'armilCore',
    onClick: (c) => {
      // 隐形靶是个半径 1.3 的球。这个机位能绕着转，斜着看时两道环的近半圈正落在球的轮廓里，
      // 点环被它接走、回的是「璇玑放不稳」，只有点环的上半段才进得了两环的近景（2026-12-12 冷玩）。
      // 眼睛看到的是环或金针框，就当点的是环；看到的是璇玑（装上之后）或空处，才是点球心
      const seen = seenFirst(c.ray, [arm.dateRing, arm.hourRing, arm.pointer, arm.core]);
      if (seen && seen !== arm.core) {
        void rig.go('armilTime');
        return;
      }
      coreClick();
    },
  });
  // 凑近两环（定时机位）时上面那只靶是关着的：拿着璇玑、玉衡点环心没有任何回应，要退回上一级才装得上（2026-12-12 冷玩）。
  // 这里另放一只小一圈的靶，只在手里拿着这两样时开，而且只当兜底：射线上有环、有金针框，就让给它们（不抢点环上的字）
  const coreZoneTime = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
  arm.axis.add(coreZoneTime);
  input.add(coreZoneTime, {
    views: ['armilTime'],
    fallback: true,
    enabled: () => active() && !state.has('l2_tube') && rig.current.id === 'armilTime' && (ctx.inv.held === 'xuanji' || ctx.inv.held === 'yuheng'),
    onDrag: orbitDrag,
    onClick: coreClick,
  });

  // =====================================================================
  //  四、定时两环：外环十二律、内环十二辰；推合金针框才验（H6、H15）；推合后再点金针框凑近刻缝
  // =====================================================================
  // 旧版第二关的存档：有 l2_time（旧意思是拨到冬至子时）却没有两环的新键。两环既然已合，就摆在黄钟·子
  if (state.has(L2_FLAG.time) && state.get<number | null>(L2_SAVE.lv, null) === null && state.get<number | null>(L2_SAVE.chen, null) === null) {
    state.flags[L2_SAVE.lv] = CLOCK_TARGET[0];
    state.set(L2_SAVE.chen, CLOCK_TARGET[1]);
  }
  const steps = { lv: state.get<number>(L2_SAVE.lv, CLOCK_START[0]), chen: state.get<number>(L2_SAVE.chen, CLOCK_START[1]) };
  /** 两环转动不带天：推合之前是今夜，推合之后是黄钟·子那一夜 */
  const theta = () => (state.has(L2_FLAG.time) ? 0 : NOW_THETA);
  /** 终章之后，天自己转起来的那部分 */
  let wheel = 0;
  /** 转仪摇了几格（一格 45°，H4）：天绕真天极转，寻星盘不跟着转（H11） */
  let crank = state.get<number>(L2_SAVE.crank, 0);
  const applyTheta = () => sky.setTheta(theta() + crank * CRANK_STEP + wheel);
  const mod = (v: number, n: number) => ((v % n) + n) % n;
  /** 金针框里此刻是第几格 */
  const under = (ring: THREE.Group) => mod(Math.round((POINTER_AT - ring.rotation.y) / RING_STEP), 12);
  const ringOf = { lv: arm.dateRing, chen: arm.hourRing };
  /** 把第 s 格送到金针框里（走近的那一边） */
  const setRing = async (which: 'lv' | 'chen', s: number) => {
    const ring = ringOf[which];
    const from = ring.rotation.y;
    const d = wrapPi(POINTER_AT - s * RING_STEP - from);
    if (Math.abs(d) > 1e-3) {
      input.locked = true;
      let last = 0;
      await tween(
        clamp(Math.abs(d) * 0.45, 0.25, 0.9),
        (k) => {
          ring.rotation.y = from + d * k;
          const at = Math.round((d * k) / RING_STEP);
          if (at !== last) sfx.tick();
          last = at;
        },
        ease.inOutSine,
      );
      input.locked = false;
    }
    ring.rotation.y = POINTER_AT - s * RING_STEP;
    steps[which] = s;
    state.set(which === 'lv' ? L2_SAVE.lv : L2_SAVE.chen, s);
    sfx.click();
  };
  const ringDrag = (which: 'lv' | 'chen') => {
    const ring = ringOf[which];
    let last = 0;
    let acc = 0;
    let moved = false;
    const AX = new THREE.Vector3(0, 1, 0);
    const REF = new THREE.Vector3(0, 0, 1);
    input.add(ring, {
      views: ['armilTime'],
      cursor: 'grab',
      enabled: () => active() && !state.has(L2_FLAG.time),
      onDragStart: (c) => {
        last = angleAround(c.ray, ring, AX, REF) ?? 0;
        acc = ring.rotation.y;
        moved = false;
      },
      onDrag: (c) => {
        const a = angleAround(c.ray, ring, AX, REF);
        if (a === null) return;
        const before = Math.round((acc - POINTER_AT) / RING_STEP);
        acc += wrapPi(a - last);
        last = a;
        ring.rotation.y = acc;
        moved = true;
        if (Math.round((acc - POINTER_AT) / RING_STEP) !== before) sfx.tick();
      },
      onDragEnd: () => {
        if (moved) void setRing(which, under(ring));
      },
      // 点环上的哪个字，就把哪个字送到金针框里
      // 用命中点算角，不用视线和环面的交点：环是有高度的带子，斜着看时交点离字差一两格（冷玩：点外环的字常转错格）
      onClick: (c) => {
        const par = ring.parent!;
        par.updateWorldMatrix(true, false);
        const local = par.worldToLocal(c.point.clone()).sub(ring.position);
        // 和 angleAround 同一个量法：绕 AX（y），从 REF（z）量到 AX×REF（x）
        // 离环心太近的点（璧心、中间空白）不算点在环上：角度在那儿没意义
        if (Math.hypot(local.x, local.z) < 1.3) return;
        const a = Math.atan2(local.x, local.z);
        const s = mod(Math.round((a - ring.rotation.y) / RING_STEP), 12);
        // 点到的就是框里那个字：多半是想点金针框（框中间的点击板有三成多被环带先接住）
        if (s === under(ring)) return void framePress();
        void setRing(which, s);
      },
    });
  };
  ringDrag('lv');
  ringDrag('chen');
  const TIME_HOW = '两道环：外环刻着十二个字，里环刻着子、丑、寅……。转环，或者点环上的字，送进金针的框里；点金针框，把两环推合。';
  rig.onChange.push((v) => {
    if (v.id !== 'armilTime' || told.time || !active() || state.has(L2_FLAG.time)) return;
    told.time = true;
    hud.say(TIME_HOW, 8);
  });
  /** 推合两环：只有黄钟·子推得拢；对了「咔」一声、露出刻缝，别的什么都不说（H6） */
  let pushing = false;
  const pushRings = async () => {
    if (pushing || state.has(L2_FLAG.time)) return;
    pushing = true;
    input.locked = true;
    const p = arm.pointer;
    const z0 = p.position.y;
    if (clockCloses(steps.lv, steps.chen)) {
      await tween(0.18, (k) => (p.position.y = z0 - 0.025 * k), ease.in);
      state.set(L2_FLAG.time);
      sfx.latch();
      arm.seam.visible = true;
      applyTheta();
      input.locked = false;
      pushing = false;
      // 推合了就凑到刻缝跟前：不说话（H6），只把露出来的那道缝摆到眼前。
      // 冷玩第六轮在两环的远景里举镜读合符，「百」字被金针框和反光挡住
      await wait(0.5);
      if (rig.current.id === 'armilTime') seamView();
      return;
    }
    // 推不拢：顶一下，弹回来
    await tween(0.12, (k) => (p.position.y = z0 - 0.012 * k), ease.in);
    sfx.clunk(0.5);
    await tween(0.25, (k) => (p.position.y = z0 - 0.012 * (1 - k)), ease.outBack);
    p.position.y = z0;
    input.locked = false;
    pushing = false;
    // 金针框是顺着视线往里顶的，正对着看几乎看不出它动过；静音时这一下等于没有回应（2026-12-12 冷玩：点框无反应）。
    // 只说推不拢，不说哪一环不对（H6：不对推不拢；推合才验）
    hud.say('两环推不拢。', 2.5);
  };
  /** 点金针框：没合就推合，合了就凑近刻缝 */
  const framePress = () => {
    if (!state.has(L2_FLAG.time)) void pushRings();
    else seamView();
  };
  input.add(arm.pointer, {
    views: ['armilTime'],
    enabled: () => active(),
    onClick: framePress,
  });
  // 推合之后回到两环跟前：说一句怎么再读刻缝（只说怎么看，不说读出什么）
  let toldSeam = false;
  rig.onChange.push((v) => {
    if (v.id !== 'armilTime' || toldSeam || !active() || !state.has(L2_FLAG.time) || state.has(L2_FLAG.finale)) return;
    toldSeam = true;
    hud.say('两环已经推合。点金针框，凑近看相接处的刻缝。', 5);
  });
  /** 凑近刻缝：机位对准金针框下面那一段缝，顺着极轴看下去 */
  const seamView = () => {
    arm.seam.updateWorldMatrix(true, false);
    seamCam.target.copy(arm.seam.localToWorld(new THREE.Vector3(0, 0.07, 1.76)));
    seamCam.pitch = phi - SEAM_DIP;
    seamCam.pitchMin = seamCam.pitch - 0.2;
    seamCam.pitchMax = seamCam.pitch + 0.1;
    seamCam.yaw = north + Math.PI;
    void rig.go('armilSeam', 0.8);
  };

  // =====================================================================
  //  五、窥管：正极（星盘上点北辰）与认星（照合符的次序点大角、角宿、客星）
  //  2026-12-20 简化：视野 12°，不再有定极/转仪/定始/刻度轮/记。
  //  窥管里星无名、不画连线，只在星盘上标出这一关要认的四个名字（北斗、北辰、大角、角宿）。
  // =====================================================================
  let sighting = false;
  let phi = state.has('l2_pole') ? PHI : PHI_START;
  let gphi = phi;
  const savedAim = state.get<number[] | null>(L2_SAVE.aim, null);
  // 游衡时的朝向：sy 绕竖轴（0 = 朝 -Z），sp 俯仰。初始朝向离极很远（H13）
  let sy = savedAim ? savedAim[0] : north + 2.2;
  let sp = savedAim ? savedAim[1] : 24 * D2R;
  let gsy = sy;
  let gsp = sp;
  const aim = new THREE.Vector3();
  const dirOf = (yaw: number, pitch: number, out: THREE.Vector3) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const _q = new THREE.Quaternion();
  const _qi = new THREE.Quaternion();
  const _v = new THREE.Vector3();
  const _g = new THREE.Vector3();
  /** 把 aim 摆到模型上：极轴在 phi 的仰角上，玉衡相对极轴转到 aim */
  const poseAim = () => {
    arm.setPolar(phi);
    dirOf(sy, sp, aim);
    arm.axis.updateWorldMatrix(true, false);
    arm.axis.getWorldQuaternion(_q).invert();
    _v.copy(aim).applyQuaternion(_q);
    arm.setAim(Math.atan2(-_v.z, _v.x), Math.asin(clamp(_v.y, -1, 1)));
  };
  /** 天此刻相对「第一关终章那片天」转过的四元数（含摇柄） */
  const skyQ = (out: THREE.Quaternion) => out.setFromAxisAngle(sky.pole, theta() + crank * CRANK_STEP + wheel);
  /** 客星此刻的方向（世界） */
  const guestDir = (out: THREE.Vector3) => out.copy(sky.guest).applyQuaternion(skyQ(_q));
  const sep = (a: THREE.Vector3, b: THREE.Vector3) => Math.acos(clamp(a.dot(b), -1, 1));

  // ---------- 星表：星官里的亮星（可当「始」、可留印），镜下暗星 ----------
  const bright: { id: string; d: THREE.Vector3; jiao: boolean }[] = [];
  sky.figures.forEach((f, fi) => f.stars.forEach((d, si) => bright.push({ id: `${fi}:${si}`, d, jiao: f.name === '角' && si === 0 })));
  /** 离世界方向 w 最近的亮星（在 maxDeg 之内） */
  const nearestBright = (w: THREE.Vector3, maxDeg: number) => {
    skyQ(_q);
    let best: (typeof bright)[number] | null = null;
    let bd = maxDeg * D2R;
    for (const b of bright) {
      const a = sep(_v.copy(b.d).applyQuaternion(_q), w);
      if (a < bd) {
        bd = a;
        best = b;
      }
    }
    return best;
  };
  /** 准星里有没有星（亮星或镜下暗星；客星不算，它由度数判） */
  const starAt = (w: THREE.Vector3) => {
    if (nearestBright(w, 0.45)) return true;
    skyQ(_q);
    return sky.faint.some((d) => sep(_v.copy(d).applyQuaternion(_q), w) < 0.45 * D2R);
  };

  // ---------- 认星：合符给的是星名和先后，不再量度数、不再输坐标（2026-12-20 用户定） ----------
  /**
   * 已经认到第几颗：0 = 该认大角，1 = 该认角宿，2 = 该在镜下找角宿之南的客星。
   * 存在 l2_seq 里；旧存档量过星（l2_found）的直接算认完。
   */
  let seq = state.has(L2_FLAG.found) ? 2 : state.get<number>(L2_SAVE.seq, 0);
  /** 合符的次序（armillary.ts 刻缝里那两列字） */
  const SEQ_FIG = ['大角', '角'] as const;
  const _rd = new THREE.Vector3();

  // ---------- 定极对了：北辰在窥管里点亮一下 ----------
  // 第二次重做（用户定）：旧版「摇三格留印、求圆心」用户和冷玩都卡死，改成认出北辰、对准、定极，北辰点亮即成
  const glowMat = new THREE.SpriteMaterial({
    map: (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.18, 'rgba(255,236,190,0.9)');
      grd.addColorStop(0.5, 'rgba(255,200,120,0.25)');
      grd.addColorStop(1, 'rgba(255,190,110,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
      return canvasTex(c);
    })(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const beichenGlow = new THREE.Sprite(glowMat);
  beichenGlow.layers.set(SKY_LAYER);
  beichenGlow.renderOrder = 12;
  beichenGlow.visible = false;
  scene.add(beichenGlow);
  /** 北辰此刻（含摇柄）的世界方向 */
  const beichenNow = (out: THREE.Vector3) => out.copy(sky.beichen).applyQuaternion(skyQ(_q));
  const lightBeichen = async () => {
    beichenGlow.position.copy(C).addScaledVector(beichenNow(new THREE.Vector3()), 20);
    beichenGlow.visible = true;
    await tween(0.6, (k) => {
      glowMat.opacity = k;
      beichenGlow.scale.setScalar(20 * Math.tan((0.25 + 0.6 * k) * D2R));
    }, ease.out);
    await wait(1.6);
    // 摇柄一转北辰就挪开了，光不跟着走：亮一阵就收
    await tween(1.6, (k) => (glowMat.opacity = 1 - k));
    beichenGlow.visible = false;
  };

  // ---------- 寻星盘：只有亮星点和「你在这里」（H1）。从天顶往下看，不以极为中心；不跟着摇柄转（H11） ----------
  const chart = hud.finder();
  const g2 = chart.getContext('2d')!;
  const fq = new THREE.Quaternion();
  const fv = new THREE.Vector3();
  const nx = -Math.sin(north);
  const nz = -Math.cos(north);
  const FR = 168;
  /**
   * 盘沿离天顶多少（弧度）。
   * 2026-12-20：展开的大盘从 120° 收到 90°——只画地平以上，二十八宿不再挤进盘心那一圈。
   * 小盘仍是整个天球（概览用）。
   */
  let span = Math.PI;
  /** 这个星官的名字，眼下该不该标在盘上——线索先给名字，名字才出现 */
  const labelOn = (name: string | null) =>
    name === '北斗' ||
    (name === '北辰' && state.has(L2_FLAG.doukou)) ||
    ((name === '大角' || name === '角') && state.has(L2_FLAG.time));
  /** 盘上的天：定极之前不跟摇柄转（H11，不然一眼看出哪颗星不动）；定过极就没什么可藏的了，跟着转，点哪儿到哪儿（冷玩：定极后点盘落点对不上） */
  const chartQ = (out: THREE.Quaternion) => out.setFromAxisAngle(sky.pole, theta() + wheel + (state.has(L2_FLAG.pole) ? crank * CRANK_STEP : 0));
  const plot = (v: THREE.Vector3): [number, number, number] => {
    const alt = Math.asin(clamp(v.y, -1, 1));
    // 等距投影：天顶在盘心，天底在外沿（整个天球都画，仪里的天不分地平上下，H9）
    const rr = ((Math.PI / 2 - alt) / span) * FR;
    const hyp = Math.hypot(v.x, v.z) || 1;
    return [200 + (rr * (v.x * -nz + v.z * nx)) / hyp, 200 - (rr * (v.x * nx + v.z * nz)) / hyp, alt];
  };
  // 画布按 800 画、坐标照旧按 400 算：盘展开到圆窗那么大时不糊
  chart.width = chart.height = 800;
  // 北斗最后画：斗口几颗和旁边的白星挨着，白点盖在金点上勺子就缺口（2026-12-12 冷玩）
  const chartFigs = [...sky.figures].sort((a, b) => (a.name === '北斗' ? 1 : 0) - (b.name === '北斗' ? 1 : 0));
  const drawFinder = () => {
    g2.setTransform(2, 0, 0, 2, 0, 0);
    g2.clearRect(0, 0, 400, 400);
    // 展开的大盘底色压实一点：盘后面窥管里的星透上来，和盘上的星点混在一起（2026-12-12 冷玩）
    g2.fillStyle = chart.classList.contains('big') ? 'rgba(8, 10, 18, 0.96)' : 'rgba(8, 10, 18, 0.86)';
    g2.beginPath();
    g2.arc(200, 200, 196, 0, Math.PI * 2);
    g2.fill();
    g2.strokeStyle = 'rgba(214, 170, 92, 0.75)';
    g2.lineWidth = 3;
    g2.stroke();
    // 地平圈：展开时正好是盘沿（span = 90°），不另画；小盘上它在 FR/2
    if (chart.classList.contains('big') && span > Math.PI / 2 + 1e-6) {
      g2.save();
      g2.lineWidth = 1;
      g2.strokeStyle = '#cfb67f77';
      g2.setLineDash([3, 5]);
      g2.beginPath();
      g2.arc(200, 200, FR * Math.PI / (2 * span), 0, Math.PI * 2);
      g2.stroke();
      g2.restore();
    }
    g2.save();
    g2.beginPath();
    g2.arc(200, 200, FR + 8, 0, Math.PI * 2);
    g2.clip();
    chartQ(fq);
    for (const f of chartFigs) {
      // 北斗染成暖金：盘上要一眼认得出勺子（H3；不标名、不连线，认北辰还得靠斗口）
      g2.fillStyle = f.name === '北斗' ? '#ffd27a' : f.name === '北辰' ? '#ffe7b0' : f.name === '大角' ? '#ffb060' : '#cfe0f0';
      // 北斗大一号：盘上要一眼认得出勺子；北辰大一点：现在它是点一下就定极的目标
      const rad = f.name === '北斗' ? 3.0 : f.name === '北辰' ? 2.5 : 1.7;
      for (const p of f.stars) {
        const [x, y] = plot(fv.copy(p).applyQuaternion(fq));
        g2.beginPath();
        g2.arc(x, y, rad, 0, Math.PI * 2);
        g2.fill();
      }
    }
    g2.restore();
    // 星名：只标这一关要认的四颗（北斗、北辰、大角、角宿），且要线索先给名字才出现。
    // 2026-12-20 用户定：寻星改成「给星名、按次序点」，名字得看得见才点得中。
    if (chart.classList.contains('big')) {
      g2.font = `600 13px ${FONT_SEAL}`;
      g2.textAlign = 'center';
      g2.textBaseline = 'middle';
      for (const f of sky.figures) {
        if (!labelOn(f.name)) continue;
        const label = f.name === '角' ? '角宿' : f.name!;
        // 取星官最靠外的那颗当字的位置，再把字往外挪一点，不压星点
        let bx = 0;
        let by = 0;
        let br = -1;
        for (const p of f.stars) {
          const [x, y] = plot(fv.copy(p).applyQuaternion(fq));
          const q = Math.hypot(x - 200, y - 200);
          if (q > br) {
            br = q;
            bx = x;
            by = y;
          }
        }
        const k = (br + 15) / Math.max(1, br);
        let tx = 200 + (bx - 200) * k;
        let ty = 200 + (by - 200) * k;
        // 字不许跑到盘外：贴着盘沿的星，字收回来一点
        const tr = Math.hypot(tx - 200, ty - 200);
        if (tr > FR - 10) {
          tx = 200 + ((tx - 200) * (FR - 10)) / tr;
          ty = 200 + ((ty - 200) * (FR - 10)) / tr;
        }
        g2.lineWidth = 4;
        g2.strokeStyle = 'rgba(6, 8, 14, 0.92)';
        g2.strokeText(label, tx, ty);
        g2.fillStyle = f.name === '北斗' || f.name === '北辰' ? '#ffe0a0' : '#e2ecfa';
        g2.fillText(label, tx, ty);
      }
    }
    // 亮圈：窥管所指（圈的大小就是圆窗里看得到的那一片，放大三倍才看得见）
    const [ax, ay] = plot(aim);
    const fr = Math.max(7, ((SIGHT_FOV / 2) * D2R / span) * FR * 2);
    g2.strokeStyle = '#ffe08a';
    g2.shadowColor = 'rgba(255, 210, 120, 0.9)';
    g2.shadowBlur = 10;
    g2.lineWidth = 3;
    g2.beginPath();
    g2.arc(ax, ay, fr, 0, Math.PI * 2);
    g2.stroke();
    g2.shadowBlur = 0;
  };

  // 点寻星盘上的哪儿，窥管就转到哪儿：6° 的视野全靠拖要拖好几十屏
  let slewing = false;
  const slewTo = (y1: number, p1: number, sec = 0.9) => {
    const y0 = gsy;
    const p0 = gsp;
    const dy = wrapPi(y1 - y0);
    slewing = true;
    return tween(
      sec,
      (k) => {
        gsy = y0 + dy * k;
        gsp = p0 + (p1 - p0) * k;
      },
      ease.inOutSine,
    ).then(() => {
      slewing = false;
      state.set(L2_SAVE.aim, [gsy, gsp]);
      // 缓动中按下的机钮，转到了再办（冷玩：刚点完星盘就按「定极」，没反应也没字幕）
      const f = afterSlew;
      afterSlew = null;
      // 转的途中已经退出窥管了：排着的机钮作废（否则终章会在窥管外开始，圆窗一直盖在结局上）
      if (sighting) f?.();
    });
  };
  let afterSlew: (() => void) | null = null;
  /** 星盘上某点落在哪个星官上（9px 以内）：正极点北辰、寻星按次序认星都靠它 */
  const figureAt = (u: number, v: number): string | null => {
    chartQ(fq);
    let best: string | null = null;
    let bd = 9;
    for (const f of sky.figures) {
      if (!f.name) continue;
      for (const p of f.stars) {
        const [x, y] = plot(fv.copy(p).applyQuaternion(fq));
        const d = Math.hypot(x - 200 - u, y - 200 - v);
        if (d < bd) {
          bd = d;
          best = f.name;
        }
      }
    }
    return best;
  };
  chart.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (!sighting || slewing || input.locked || state.has('l2_finale')) return;
    const b = chart.getBoundingClientRect();
    const u = ((e.clientX - b.left) / b.width) * 400 - 200;
    const v = ((e.clientY - b.top) / b.height) * 400 - 200;
    const r = Math.hypot(u, v);
    if (r > FR + 8 || r < 1e-3) {
      // 点在盘沿外那一圈（没有星的地方）：以前什么也不做，展开的盘也不收，分不清是没点中还是不能点（2026-12-12 冷玩）。
      // 展开着就把盘收起来；窥管不动
      if (r > FR + 8 && chart.classList.contains('big')) {
        sfx.tick(0.6);
        setBigChart(false);
      }
      return;
    }
    const hx = (u * -nz - v * nx) / r;
    const hz = (u * nx - v * nz) / r;
    const alt = Math.PI / 2 - (Math.min(r, FR) / FR) * span;
    sfx.tick();
    // 正极：星盘上点北辰即成（2026-12-20 用户定，不再有「定极」按钮）
    const fig = figureAt(u, v);
    if (fig === '北辰' && !state.has(L2_FLAG.pole)) {
      if (!state.has(L2_FLAG.doukou)) {
        sfx.deny();
        hud.say('还不知道北辰在哪。残页说：问诸璇玑。', 4);
        return;
      }
      setBigChart(false);
      void setPoleNow();
      return;
    }
    // 认星：照合符的次序点大角、角宿。点错只说一句，仍旧转过去，让他看清那一颗是哪颗
    if (fig && state.has(L2_FLAG.time) && seq < 2) advance(fig);
    // 点在盘上某颗星的点子上，就对准那颗星此刻真正的位置：盘不跟着摇柄转（H11），摇过几格之后
    // 点盘上的北辰会落在它摇之前的地方，准星里一颗星也没有（G5 冷玩卡在这里）。只吸星，不吸空处
    chartQ(fq);
    let snap: (typeof bright)[number] | null = null;
    let bd = 7;
    for (const b of bright) {
      const [x, y] = plot(fv.copy(b.d).applyQuaternion(fq));
      const d = Math.hypot(x - 200 - u, y - 200 - v);
      if (d < bd) {
        bd = d;
        snap = b;
      }
    }
    // 亮星仍可选。盘缘空白不能把未定极的视线甩到地平以下。
    if (!snap && alt < 0 && !state.has(L2_FLAG.pole)) {
      hud.say('这里已在地平之下。点盘上的星，或拖动窥管。', 3);
      return;
    }
    // 认星没认完就把盘留着：大角和角宿要连着点；认完（或只是导航）再收
    if (!(state.has(L2_FLAG.time) && seq < 2)) setBigChart(false);
    if (snap) {
      const w = fv.copy(snap.d).applyQuaternion(skyQ(_q));
      void slewTo(Math.atan2(-w.x, -w.z), clamp(Math.asin(clamp(w.y, -1, 1)), -86 * D2R, 86 * D2R));
      return;
    }
    void slewTo(Math.atan2(-hx, -hz), clamp(alt, -86 * D2R, 86 * D2R));
  });
  /** 星盘展开到圆窗正中：角上的小盘把整个天球压进二百来像素，北斗只有指甲大，看不出斗口朝哪儿（G5 冷玩卡在这里） */
  const setBigChart = (on: boolean) => {
    chart.classList.toggle('big', on);
    // 展开只画地平以上（90°）：二十八宿从盘心那一圈摊到整个盘面
    span = on ? Math.PI / 2 : Math.PI;
    drawFinder();
    bBig.textContent = on ? '收盘' : '星盘';
  };

  // ---------- 窥管里的一排机钮 ----------
  const bar = document.createElement('div');
  bar.className = 'l2-bar';
  chart.parentElement!.append(bar);
  /** tip：鼠标停在机钮上时的用途说明（试玩反馈：看着提示也不知道这排机钮各管什么） */
  const btn = (label: string, tip: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.title = tip;
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!sighting || input.locked) return;
      if (slewing) {
        afterSlew = fn;
        return;
      }
      fn();
    });
    bar.append(b);
    return b;
  };
  const told = { free: false, time: false, measure: false };

  /**
   * 认星：合符给的是次序（先大角、次角宿）。点到对的就记下，点错只说一句、不罚。
   * 2026-12-20 用户定：不再落始针、不再拨刻度轮、不再输坐标。
   */
  const advance = (fig: string) => {
    if (!state.has(L2_FLAG.time) || seq >= 2) return;
    if (SEQ_FIG[seq] !== fig) {
      sfx.deny();
      hud.say(seq === 0 ? '不是这一颗。合符上先写的是「大角」。' : '不是这一颗。认过大角，接着是「角宿」。', 3.5);
      return;
    }
    seq += 1;
    state.set(L2_SAVE.seq, seq);
    sfx.latch();
    if (seq === 1) hud.say('认下了大角。顺着斗柄再往前，是一对白星：角宿。', 5);
    else hud.say('认下了角宿。角宿之南另有一颗——诸图不载，举镜往南看。', 7);
  };

  /** 正极：星盘上点北辰即成（2026-12-20 用户定，删掉「定极」按钮和摇柄留印） */
  const setPoleNow = async () => {
    if (state.has(L2_FLAG.pole)) return;
    input.locked = true;
    state.set(L2_FLAG.pole);
    sfx.latch();
    sfx.bell(440, 0.16, 0.1, 3.5);
    hud.setSight(true, true);
    void lightBeichen();
    // 准星吸到真天极上，极轴抬到这个仰角
    _g.copy(sky.pole);
    const y1 = Math.atan2(-_g.x, -_g.z);
    const p1 = Math.asin(clamp(_g.y, -1, 1));
    void slewTo(y1, p1, 0.5);
    gphi = PHI;
    refreshBar();
    introBar();
    await wait(1.4);
    hud.setSight(sighting, false);
    input.locked = false;
    // 不占 told.time：那是凑近两环时教「点金针框推合」的那一句，先定极的人也要听到
    hud.say(
      state.has(L2_FLAG.time)
        ? '北辰亮了一下，极轴随即偏开一点，咬在它身旁的空处：天其实绕着那里转。两环既合，举镜认星。'
        : '北辰亮了一下，极轴随即偏开一点，咬在它身旁的空处：天其实绕着那里转。可窥管里还是今夜的天：残页说，「次定其时」。',
      9,
    );
  };

  /**
   * 窥管里轻点一下 = 认准星里那颗星。
   * 只有最后一步（认过角宿、往南找客星）用得上：客星在镜下慢慢明暗，点到它就进终章。
   */
  const recognize = () => {
    if (!sighting || state.has(L2_FLAG.found)) return;
    if (!state.has(L2_FLAG.pole) || !state.has(L2_FLAG.time) || seq < 2) {
      hud.say(state.has(L2_FLAG.time) && seq < 2 ? '先在星盘上照合符认星：先大角，次角宿。' : '窥管里先定极、定时，再认星。', 4);
      return;
    }
    const w = dirOf(gsy, gsp, new THREE.Vector3());
    if (sep(w, guestDir(_g)) / D2R <= 3) {
      state.set(L2_FLAG.found);
      void finale();
      return;
    }
    sfx.deny();
    hud.say(starAt(w) ? '这颗不是。' : '准星里没有星。', 2.5);
  };

  const bBig = btn('星盘', '展开或收起寻星盘；点盘上哪儿，窥管就转到哪儿', () => setBigChart(!chart.classList.contains('big')));
  const refreshBar = () => {
    // 2026-12-20：定极、转仪、定始、赤道、去极、记这一排全删了，只剩星盘
    bBig.style.display = '';
  };
  refreshBar();
  /** 机钮第一次露面时亮一下（触屏上没有悬停说明，至少看得出它管什么） */
  const introduced = new Set<HTMLElement>();
  const introBar = () => {
    let i = 0;
    for (const e of [bBig]) {
      if (introduced.has(e) || e.style.display === 'none') continue;
      introduced.add(e);
      e.animate(
        [{ boxShadow: '0 0 0 0 rgba(255, 214, 140, 0)' }, { boxShadow: '0 0 16px 3px rgba(255, 214, 140, 0.85)' }, { boxShadow: '0 0 0 0 rgba(255, 214, 140, 0)' }],
        { duration: 650, delay: 400 + i++ * 300, easing: 'ease-in-out' },
      );
    }
  };

  /** 圆窗是按短边画的：竖屏时把纵向视角放大，让圆窗里看到的天和横屏一样宽 */
  const applySightFov = () => {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    cam.fov = (2 * Math.atan((Math.tan((SIGHT_FOV * D2R) / 2) * hgt) / Math.min(w, hgt))) / D2R;
    cam.updateProjectionMatrix();
  };
  // stage 自己的 resize 会把视角改回去；它先登记，所以这里后跑
  window.addEventListener('resize', () => {
    if (sighting) applySightFov();
  });
  // 点星的像素大小和视角无关（three 的 sizeAttenuation 只按距离），窄视野里不用跟着缩
  sky.setSightScale(1.7);
  /**
   * 第一次进窥管要编译星空那一层的着色器、传星的贴图：实测卡两帧、各近一秒，全黑约三秒（2026-12-09 试玩）。
   * 走到浑仪正中时先在一张小离屏图上按窥管的样子画一帧，把这笔账提前在空闲时付掉。
   * 离屏图要和 composer 的一样（HalfFloat）：着色器的变体跟着渲染目标走。
   */
  let warmed = false;
  const warmSight = () => {
    if (warmed) return;
    warmed = true;
    const run = () => {
      const r = stage.renderer;
      const rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, samples: stage.composer.readBuffer.samples });
      const c = cam.clone();
      c.layers.set(SKY_LAYER);
      c.position.copy(C);
      c.lookAt(_rd.copy(C).add(aim));
      const prev = r.getRenderTarget();
      r.setRenderTarget(rt);
      r.render(scene, c);
      r.setRenderTarget(prev);
      rt.dispose();
    };
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
    if (ric) ric(run);
    else setTimeout(run, 200);
  };
  rig.onChange.push((v) => {
    if (v.id === 'armilCore' && state.has(L2_FLAG.core)) warmSight();
  });
  const enterSight = async () => {
    warmSight();
    if (sighting || rig.busy || input.locked) return;
    input.locked = true;
    ctx.inv.drop();
    const v = rig.views.get('sight')!;
    v.pitch = Math.asin(clamp(-aim.y, -1, 1));
    v.yaw = Math.atan2(-aim.x, -aim.z);
    void rig.go('sight', 0.75);
    // 黑得快一点：机位往目盏里钻的那一段会穿过环（冷玩：进窥管时一片杂乱）
    await fadeTo(0, 0.35);
    await wait(0.2);
    sighting = true;
    applySightFov();
    cam.layers.set(SKY_LAYER);
    cam.up.set(0, 1, 0);
    rig.override = (c, _dt, t) => {
      c.position.copy(C);
      // 手持的一点点晃（视野窄，晃得要更小）
      _v.copy(aim);
      if (!rig.steady) _v.x += Math.sin(t * 0.7) * 0.0003;
      if (!rig.steady) _v.y += Math.sin(t * 0.53 + 1) * 0.0003;
      c.lookAt(_g.copy(C).add(_v));
    };
    const perPx = () => (2 * Math.tan((SIGHT_FOV * D2R) / 2)) / Math.min(window.innerWidth, window.innerHeight);
    input.grab = {
      move: (dx, dy) => {
        if (slewing) return;
        gsy += (dx * perPx()) / Math.max(0.3, Math.cos(gsp));
        gsp = clamp(gsp + dy * perPx(), -86 * D2R, 86 * D2R);
      },
      end: (click) => {
        state.set(L2_SAVE.aim, [gsy, gsp]);
        // 轻点一下（没有拖动）= 认准星里那颗星。2026-12-20 起，客星就靠这一下点中
        if (click) recognize();
      },
    };
    hud.setSight(true);
    refreshBar();
    // 认星这一步，第一次进来就把星盘展开：盘上才有星名
    if (state.has(L2_FLAG.time) && seq < 2) setBigChart(true);
    await fadeTo(1, 0.5);
    input.locked = false;
    if (!state.has('l2_pole')) {
      if (!told.free) {
        told.free = true;
        hud.say(
          state.has(L2_FLAG.doukou)
            ? '展开星盘，找出北辰，点它。残页说「先正其极：北辰何在，问诸璇玑」。'
            : '窥管里的星都没有名字。残页说「先正其极：北辰何在，问诸璇玑」——先凑近浑仪正中，举镜照一照璇玑。',
          9,
        );
      }
    } else if (!state.has('l2_time')) {
      hud.say('窥管里还是今夜的天。玉衡所刻的那一夜还没定——退出去，点球上那两道刻着字的环。', 7);
    } else if (!state.has(L2_FLAG.found) && !told.measure) {
      told.measure = true;
      hud.say(
        seq < 2
          ? '星盘上已经标出几个星名。照刻缝的次序，先点大角，再点角宿。'
          : '角宿之南，另有一颗。把它拖到准星正中，轻点一下。',
        9,
      );
    }
    introBar();
  };
  const leaveSight = () => {
    if (!sighting) return;
    sighting = false;
    afterSlew = null;
    setBigChart(false);
    rig.override = null;
    input.grab = null;
    cam.layers.set(0);
    stage.resize();
    hud.setSight(false);
    sky.setSight(false);
    // 让机位从目端退出来，而不是从上一次进来的地方
    rig.pitch = Math.asin(clamp(-aim.y, -1, 1));
    rig.yaw = Math.atan2(-aim.x, -aim.z);
    stage.grade.uniforms.uFade.value = 0;
    void fadeTo(1, 0.6);
  };
  rig.onChange.push((_v2, prev) => {
    if (prev?.id === 'sight') leaveSight();
  });

  // 验收用的探针（只在 dev 下挂到 window）：读窥管的状态、把准星摆到某颗星上
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__l2 = {
      enter: () => enterSight(),
      leave: () => rig.go('armil', 0.5),
      /** 把准星摆到世界方向 w（相对浑仪中心） */
      aimWorld: (x: number, y: number, z: number) => {
        _v.set(x, y, z).normalize();
        gsy = Math.atan2(-_v.x, -_v.z);
        gsp = Math.asin(clamp(_v.y, -1, 1));
      },
      /** 星表里某颗亮星此刻（含摇柄）的世界方向 */
      starNow: (id: string) => bright.find((b) => b.id === id)?.d.clone().applyQuaternion(skyQ(_q)),
      poleNow: () => sky.pole.clone().applyQuaternion(skyQ(_q)),
      guestNow: () => guestDir(new THREE.Vector3()),
      bright: () => bright.map((b) => ({ id: b.id, jiao: b.jiao })),
      aim: () => aim.clone(),
      seq: () => seq,
      retreat: () => recognize(),
      has: (f: string) => state.has(f),
      seam: () => seamView(),
      /** 星盘上某个星官第一颗星的屏幕坐标（验收脚本点盘用） */
      chartXY: (name: string) => {
        chartQ(fq);
        const f = sky.figures.find((q) => q.name === name);
        if (!f) return null;
        const [x, y] = plot(fv.copy(f.stars[0]).applyQuaternion(fq));
        const b = chart.getBoundingClientRect();
        return [b.left + (x / 400) * b.width, b.top + (y / 400) * b.height];
      },
      crank: () => crank,
      ring: async (lv: number, chen: number) => {
        await setRing('lv', lv);
        await setRing('chen', chen);
      },
      push: () => pushRings(),
    };
  }

  // 从刻字环退回到内重时，目盏可能在双环的背后。
  const scope = instrument(ctx, 'scope-entry', () =>
    active() && rig.current.id === 'armilCore' && state.has(L2_FLAG.tube) && !sighting);
  scope.button('望入玉衡', () => void enterSight());
  scope.button('看刻字环', () => void rig.go('armilTime'));

  // 点玉衡（或它的目盏）凑上去望
  // 定时、刻缝机位里不接：玉衡目端那颗看不见的抓取球会盖住辰环上的字，点字却进了窥管
  const notAtRings = () => rig.current.id !== 'armilTime' && rig.current.id !== 'armilSeam';
  input.add(arm.tube, {
    views: ['armil'],
    enabled: () => active() && state.has('l2_tube') && notAtRings(),
    onClick: () => void enterSight(),
  });
  input.add(arm.core, {
    views: ['armilCore'],
    enabled: () => active() && state.has('l2_tube') && notAtRings(),
    onClick: () => void enterSight(),
  });

  // =====================================================================
  //  六、终章
  // =====================================================================
  const jadeMat = mats.jade.clone();
  jadeMat.emissive = new THREE.Color(0x8fffc8);
  arm.jade.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).material = jadeMat;
  });
  const beamCore = beamMat(new THREE.Color(0.75, 1.0, 1.2).multiplyScalar(1.5), 1.6, 0.35, 0.02);
  const beamHaze = beamMat(new THREE.Color(0.35, 0.75, 1.0).multiplyScalar(0.6), 2.4, 0.75, 0.04);
  const BL = 46;
  {
    const g1 = new THREE.CylinderGeometry(0.018, 0.07, BL, 20, 1, true);
    g1.translate(0, BL / 2 + 1.45, 0);
    const g2 = new THREE.CylinderGeometry(0.1, 0.34, BL, 24, 1, true);
    g2.translate(0, BL / 2 + 1.45, 0);
    for (const [g, m] of [
      [g1, beamCore],
      [g2, beamHaze],
    ] as [THREE.BufferGeometry, THREE.ShaderMaterial][]) {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      // 终章才亮的光柱：平时看不见，seenFirst 不把它当成「看到的是璇玑」
      mesh.userData.fx = true;
      arm.dec.add(mesh);
    }
  }
  // 光从目盏漏出来的一小束
  const spill = beamMat(new THREE.Color(0.6, 1.0, 0.85).multiplyScalar(0.9), 1.8, 0.5, 0.02);
  {
    const g = new THREE.CylinderGeometry(0.4, 0.06, 3.4, 20, 1, true);
    g.rotateX(Math.PI);
    g.translate(0, -1.45 - 1.7, 0);
    const mesh = new THREE.Mesh(g, spill);
    mesh.renderOrder = 6;
    mesh.userData.fx = true;
    arm.dec.add(mesh);
  }
  const haloTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.18, 'rgba(255,255,255,0.35)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: new THREE.Color(0.5, 1.0, 0.85), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
  halo.position.copy(C);
  halo.scale.setScalar(7.5);
  halo.renderOrder = 7;
  scene.add(halo);
  // 绕着仪器浮动的光尘
  const MN = 160;
  const mpos = new Float32Array(MN * 3);
  const mseed = new Float32Array(MN * 3);
  for (let i = 0; i < MN; i++) {
    mseed[i * 3] = Math.random() * Math.PI * 2;
    mseed[i * 3 + 1] = 1.2 + Math.random() * 3.4;
    mseed[i * 3 + 2] = (Math.random() - 0.5) * 6;
  }
  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute('position', new THREE.BufferAttribute(mpos, 3));
  const motes = new THREE.Points(mgeo, new THREE.PointsMaterial({ map: haloTex, color: new THREE.Color(0.6, 1.0, 0.9).multiplyScalar(1.6), size: 0.13, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  motes.frustumCulled = false;
  scene.add(motes);

  let glow = 0;
  /** 天转起来的快慢（终章之后为 1） */
  let wheeling = 0;
  // 东边的星该往上走：试一小步，看客星是升还是落
  const wheelSign = (() => {
    const a = sky.guest.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(sky.pole, 0.01));
    return a.y > sky.guest.y ? 1 : -1;
  })();
  const WHEEL_RATE = 0.02;

  const applyGlow = (t: number) => {
    // 客星沉到地平线下时，光断了；它升起来，光又接上
    guestDir(_g);
    const up = wheeling > 0 ? THREE.MathUtils.smoothstep(_g.y, 0.015, 0.09) : 1;
    const k = glow * up;
    const pulse = 1 + Math.sin(t * 1.7) * 0.06;
    beamCore.uniforms.uOpacity.value = k * 0.95;
    beamHaze.uniforms.uOpacity.value = k * 0.4;
    spill.uniforms.uOpacity.value = k * 0.28;
    beamCore.uniforms.uTime.value = beamHaze.uniforms.uTime.value = spill.uniforms.uTime.value = t;
    halo.material.opacity = k * 0.55 * pulse;
    (motes.material as THREE.PointsMaterial).opacity = glow * 0.75;
    jadeMat.color.setScalar(1 - 0.9 * k);
    jadeMat.emissiveIntensity = 0.1 + k * 3.2;
    arm.tubeMat.emissiveIntensity = 0.1 + k * 2.2;
    coreLight.intensity = k * 34 * pulse;
    if (glow > 0) sky.setGuest(k);
  };

  const finale = async (instant = false) => {
    const goNight = () => {
      sky.setFull(true);
      hud.setChrome(false);
      // 屉推回去：终章画面里不留一个张着口的抽屉
      arm.setDrawer(0);
      // 正极时「转仪」摇过几格（至少三格）只是窥管里的事；终章的天是「黄钟·子」那一夜本身。
      // 不归零的话，摇过 3 格以上的人（大多数）看到的客星落在地平线下，天一转光柱就灭了
      if (crank) {
        crank = 0;
        state.set(L2_SAVE.crank, 0);
      }
      applyTheta();
    };
    if (instant) {
      goNight();
      glow = 1;
      wheeling = 1;
      room.setNight(1);
      rig.snap('armilStay');
      hud.setEnded(nextLevel);
      return;
    }
    state.set('l2_finale');
    input.locked = true;
    hud.hush();
    hud.setSight(true, true);
    sfx.bell(659.25, 0.2, 0, 4);
    sfx.bell(987.77, 0.12, 0.5, 4);
    // 窥管里：那粒星亮起来
    await tween(2.2, (k) => (flare = k), ease.in);
    await fadeTo(0, 0.7);
    flare = 0;
    if (sighting) {
      sighting = false;
      rig.override = null;
      input.grab = null;
      cam.layers.set(0);
      stage.resize();
      hud.setSight(false);
      sky.setSight(false);
    }
    if (ctx.lensOn) hud.onLens?.();
    goNight();
    rig.snap('armilEnd0');
    await wait(0.7);
    void fadeTo(1, 1.2);
    sfx.bell(293.66, 0.3, 0, 5);
    await tween(2.6, (k) => (glow = k * 0.5), ease.inOutSine);
    void rig.go('armilEnd', 8);
    sfx.rumble(5);
    void tween(6, (k) => room.setNight(k), ease.inOut);
    await tween(5, (k) => (glow = 0.5 + 0.5 * k), ease.inOut);
    sfx.finale();
    await tween(4, (k) => (wheeling = k), ease.in);
    await wait(2.5);
    sfx.pluck(1318.5, 0.25);
    const pick = await closing(ctx, 2, '留在这一夜');
    input.locked = false;
    hud.setEnded(nextLevel);
    // 直接进下一关就不再拉「留下来」的镜头：它和第三关开场的机位会互相抢
    if (pick === 'next') ctx.startL3?.();
    else void rig.go('armilStay', 3.5);
  };
  const nextLevel = nextChapter(ctx, 3);
  /** 第三关里浑仪的样子：终章的光收了，天不转了，书斋还是书斋 */
  ctx.l2 = {
    dormant() {
      glow = 0;
      wheeling = 0;
      applyGlow(0);
      sky.setGuest(0);
      sky.setFull(false);
      room.setNight(0);
      applyLamp();
      if (rig.override) rig.override = null;
    },
  };
  /** 窥管里客星的耀发（终章开头） */
  let flare = 0;
  /** 九宫盘解开后盘沿亮起的程度 */
  let solvedGlow = 0;

  // =====================================================================
  //  每帧
  // =====================================================================
  stage.onUpdate((dt, t) => {
    // 烛火摇曳
    const fl = 0.86 + 0.08 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 13.1 + 1.7);
    candleLight.intensity = candleBase() * fl;
    flame.scale.set(0.2 * (0.95 + 0.05 * fl), 0.4 * fl, 1);
    candleLight.visible = flame.visible = started() && !state.has('l4_start');
    // 螺柱、浮标、水面缓缓跟上
    const k = 1 - Math.exp(-dt * 7);
    let moving = false;
    for (let i = 0; i < 4; i++) {
      if (Math.abs(disp[i] - h[i]) > 1e-3) moving = true;
      disp[i] += (h[i] - disp[i]) * k;
    }
    // 旋钮跟手：整格的角度 + 手里还没拧满一格的余角；松手后余角弹回去
    let spinning = false;
    for (let i = 0; i < 4; i++) {
      if (grabbed !== i && spin[i]) spin[i] = Math.abs(spin[i]) < 0.01 ? 0 : spin[i] * Math.exp(-dt * 12);
      const r = disp[i] * QUARTER + spin[i];
      if (Math.abs(r - rot[i]) > 1e-4) spinning = true;
      rot[i] = r;
    }
    if (moving || spinning || wet < 1 || t < 0.5) arm.setLevel(disp, wet, rot);

    // 九宫盘：合十五的线慢慢亮起、熄灭；拿起的牌微微浮着
    for (let k = 0; k < lineGlow.length; k++) {
      const d = want[k] - lineGlow[k];
      if (Math.abs(d) > 1e-3) lineGlow[k] += d * Math.min(1, dt * 4);
      board.setLine(k, lineGlow[k] * (0.88 + 0.12 * Math.sin(t * 1.8 + k)));
    }
    const sv = state.has(L2_FLAG.luoshu) ? 1 : 0;
    if (Math.abs(sv - solvedGlow) > 1e-3) solvedGlow += (sv - solvedGlow) * Math.min(1, dt * 1.5);
    board.setSolved(solvedGlow * (0.9 + 0.1 * Math.sin(t * 1.3)));
    if (lifted >= 0 && !swapping) {
      const lt = board.tiles[tiles[lifted] - 1];
      lt.position.y = tileRest(lifted, _a).y + 0.09 + Math.sin(t * 3) * 0.008;
    }

    poseCoreDipper();
    // 镜照装好的璇玑：凑近浑仪正中举镜，也算看过斗形
    if (!doukouMesh && state.has(L2_FLAG.core) && !state.has(L2_FLAG.doukou) && rig.current.id === 'armilCore' && !rig.busy && ctx.lens.amount > 0.6) {
      state.set(L2_FLAG.doukou);
      sfx.bell(1318.5, 0.07, 0, 2);
      hud.say('匣顶那七颗星又出现了。斗口两星之间，多了一道亮线。', 7);
    }
    // 镜照璇玑
    if (doukouMesh) {
      if (!ctx.inv.isExamining) {
        doukouMesh = null;
        // 察看时底下压着说明，旁白等收起再说
        if (sawDoukou) hud.say('匣顶那七颗星又出现了。斗口两星之间，多了一道亮线。', 7);
        sawDoukou = false;
      } else {
        const lm = doukouMesh.material as THREE.MeshBasicMaterial;
        lm.opacity = ctx.lens.amount;
        doukouMesh.visible = ctx.lens.amount > 0.01;
        if (ctx.lens.amount > 0.6 && !state.has(L2_FLAG.doukou)) {
          state.set(L2_FLAG.doukou);
          sfx.bell(1318.5, 0.07, 0, 2);
          sawDoukou = true;
        }
      }
    }
    // 钮顶的转向弧：凑近底座、还没校平的时候才显；手里拧着的那一枚最亮
    const hintOn = rig.current.id === 'armilBase' && active() && !state.has('l2_level');
    twistMats.forEach((m, i) => {
      const to = !hintOn ? 0 : (grabbed >= 0 ? grabbed : adjusting) === i ? 1 : grabbed >= 0 || adjusting >= 0 ? 0.1 : 0.34 + 0.14 * Math.sin(t * 2.4);
      m.opacity += (to - m.opacity) * Math.min(1, dt * 8);
    });

    // 定时机位跟着极轴俯仰；金针读数
    if (rig.current !== timeView) timeView.pitch = phi;
    const dialOn = rig.current === timeView && started() && !rig.busy;
    if (dialOn) {
      hud.setDial({
        date: LV[under(arm.dateRing)],
        hour: CHEN[under(arm.hourRing)],
        ok: state.has(L2_FLAG.time),
        want: state.has(L2_FLAG.tube) || state.has('seen_yuheng') ? YUHENG_READ : undefined,
      });
    } else if (dialShown) hud.setDial(null);
    dialShown = dialOn;

    if (wheeling > 0) {
      wheel += dt * WHEEL_RATE * wheelSign * wheeling;
      applyTheta();
      // 时辰环跟着天走，璇玑追着那颗星
      arm.hourRing.rotation.y = POINTER_AT - steps.chen * RING_STEP + wheel;
      guestDir(_g);
      sp = gsp = Math.asin(clamp(_g.y, -1, 1));
      sy = gsy = Math.atan2(-_g.x, -_g.z);
      poseAim();
    } else {
      const ks = 1 - Math.exp(-dt * 14);
      if (Math.abs(gphi - phi) + Math.abs(gsy - sy) + Math.abs(gsp - sp) > 1e-6) {
        phi += (gphi - phi) * ks;
        sy += (gsy - sy) * ks;
        sp += (gsp - sp) * ks;
        poseAim();
      }
    }
    if (sighting) {
      if (++finderTick % 2 === 0) drawFinder();
      const lens = ctx.lens.amount;
      // 客星在镜下慢慢明暗：30 颗暗星里唯一会呼吸的一颗，眼睛能抓到（2026-12-20 用户定）
      const gp = state.has(L2_FLAG.time) && seq >= 2 && !state.has(L2_FLAG.found) ? 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.5)) : 1;
      sky.setSight(true, lens, state.has(L2_FLAG.time), flare, gp);
      if (flare > 0) sky.setGuest(flare * 1.6);
    }
    if (glow > 0) {
      applyGlow(t);
      const p = mgeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < MN; i++) {
        const a = mseed[i * 3] + t * (0.05 + (i % 7) * 0.012);
        const r = mseed[i * 3 + 1];
        const y = ((mseed[i * 3 + 2] + t * (0.08 + (i % 5) * 0.03) + 3) % 6) - 1.2;
        p.setXYZ(i, C.x + Math.cos(a) * r, C.y + y, C.z + Math.sin(a) * r);
      }
      p.needsUpdate = true;
    }
  });
  let dialShown = false;
  let finderTick = 0;
  let readTick = 0;

  // =====================================================================
  //  进关、读档
  // =====================================================================
  /** 第二关开始之后才成立的那些事 */
  const begin = () => {
    applyLamp();
    sky.setCentre(C);
    applyTheta();
  };

  ctx.startL2 = passage(ctx, 2, 'armil', () => {
    room.setNight(0);
    ctx.l1!.dormant(true);
    begin();
    carry();
  });

  // 读档：各处直接落到该在的样子
  const sc = sceneFromFlags((f) => state.has(f));
  arm.dateRing.rotation.y = POINTER_AT - steps.lv * RING_STEP;
  arm.hourRing.rotation.y = POINTER_AT - steps.chen * RING_STEP;
  arm.seam.visible = sc.ringsClosed;
  if (sc.ringsClosed) arm.pointer.position.y = -0.025;
  for (let i = 0; i < 4; i++) rot[i] = h[i] * QUARTER;
  arm.setLevel(h, wet, rot);
  arm.setDrawer(sc.drawerOpen ? 1 : 0);
  if (sc.drawerOpen) showDrawerItems();
  // 九宫盘：排对了的，八线直接亮着
  if (state.has(L2_FLAG.luoshu)) solvedGlow = 1;
  want = lineWant();
  want.forEach((w, k) => {
    lineGlow[k] = w;
    board.setLine(k, w);
  });
  arm.showCore(state.has('l2_core'));
  arm.showTube(state.has('l2_tube'));
  poseAim();
  if (started() && !state.has('l3_start')) {
    begin();
    // 后面的关卡已经接手了物品栏，就别再按这一关的清单筛了（否则读档会把后面关卡手里的东西筛掉）
    carry();
    // 旧存档可能停在「按新规则已经平了」的样子：直接算校平
    if (wet && isLevel() && !state.has('l2_level')) state.set('l2_level');
  }
  // 第三关已经开始：浑仪只是案旁一件安静的陈设
  if (state.has('l2_finale') && !state.has('l3_start')) void finale(true);
}
