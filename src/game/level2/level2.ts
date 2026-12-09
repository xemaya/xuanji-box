import * as THREE from 'three';
import { angleAround, twistTracker } from '../../engine/interact';
import { clamp, ease, tween, wait, wrapPi } from '../../engine/tween';
import { makePickup } from '../box';
import type { Ctx } from '../ctx';
import { beamMat } from '../finaleFx';
import { buildEwer, buildYuheng, EWER_TIP, ITEMS, YUHENG_READ } from '../items';
import { canvasTex, lathe, shadowed, twistGlyph, type Mats } from '../mats';
import { DIPPER, DIPPER_LINES } from '../puzzles/top';
import type { Room } from '../room';
import { SKY_LAYER } from '../sky';
import { COARSE } from '../../ui/hud';
import { buildArmillary, POINTER_AT, SCREW_DIR } from './armillary';
import { CHEN, CLOCK_START, CLOCK_TARGET, clockCloses, CRANK_STEP, hintsL2, isLevel as levelOf, L2_FLAG, L2_SAVE, litLines, LUOSHU_LINES, LUOSHU_START, luoshuSolved, LV, measureResult, poleSet, FOLLOW_DEG, POLE_MARK_RADIUS, SCREW_MAX, SCREW_START, sceneFromFlags, swapTiles, VIEW_RADIUS } from './logic';
import { buildLuoshu, tileRest } from './luoshu';

/**
 * 第二关《玉衡》：案旁的浑仪。
 *
 *   璇玑随第一关通关带在手上；想装回去，仪器却是歪的
 *   → 案角的水壶 → 往水趺的十字槽注水 → 拧四角的螺柱校平（一柱一标）
 *   ‖ 高几一角的九宫盘：铜牌换位排成洛书（纵横十五）→ 暗屉弹开：玉衡、观星簿残页
 *   → 镜照璇玑：斗形浮出 → 璇玑归位 → 玉衡入位
 *   → 窥管里正极 ‖ 定时（外环十二律、内环十二辰，推合，镜下读合符）→ 游衡量星 → 终章
 *
 * 纯逻辑、存档键、提示在 logic.ts；设计与诚实条件见 docs/levels/L2/DESIGN.md。
 * 正极：转仪留印、三点求心、定极；量星：始针、两枚刻度轮、记（G4）。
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
/** 窥管视野（度）：约 6°，离极 4° 以外的星摇一格就出视野（H4、logic.ts 的 VIEW_RADIUS） */
const SIGHT_FOV = 2 * 3;
const PHI_START = 13 * D2R;

/** 这一关用得着的东西。进关时，上一关用完的信笺之类都清出物品栏 */
const L2_ITEMS = ['lens', 'xuanji', 'ewer', 'yuheng', 'page'];

/** 天极方向（和玉片上的印子同一个坐标系），关卡建好之后才有 */
let poleDir: THREE.Vector3 | null = null;
const poleWorld = () => poleDir;

export function hints2(ctx: Ctx): string[] {
  const s = ctx.state;
  const has = (f: string) => s.has(f);
  // 玉片上的印子存的是世界方向；天极在世界里不动（天绕它转），离它 5° 以内的印子就是跟着北辰留的
  const pole = poleWorld();
  const marks = s.get<number[][]>(L2_SAVE.marks, []) || [];
  const near = pole ? marks.filter((m) => new THREE.Vector3(m[0], m[1], m[2]).angleTo(pole) < (5 * Math.PI) / 180).length : 0;
  return hintsL2(has, s.get<number[]>(L2_SAVE.screws, SCREW_START), near);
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
  poleDir = sky.pole.clone();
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
    const on = started() ? 1 : 0.22;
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
  const candleBase = () => (started() ? 22 * (1 + 0.6 * night) : 0);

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
  rig.add({ id: 'armil', parent: null, target: new THREE.Vector3(C.x, 1.75, C.z), yaw: 0.35, pitch: 0.32, dist: 12.4, yawRange: Infinity, pitchMin: 0.04, pitchMax: 1.25, distMin: 8, distMax: 13.5, label: '浑仪' });
  rig.add({ id: 'armilBase', parent: 'armil', target: new THREE.Vector3(C.x, 0.5, C.z), yaw: north, pitch: 0.42, dist: 7.2, yawRange: Infinity, pitchMin: 0.24, pitchMax: 0.6, distMin: 4.6, distMax: 8.2, label: '水趺' });
  rig.add({ id: 'armilCore', parent: 'armil', target: C.clone(), yaw: north + Math.PI, pitch: 0.5, dist: 7.2, yawRange: Infinity, pitchMin: -0.2, pitchMax: 1.3, distMin: 4.2, distMax: 8.2, label: '璇玑' });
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
  const timeView = rig.add({ id: 'armilTime', parent: 'armilCore', target: new THREE.Vector3(C.x, C.y + 0.5, C.z), yaw: north + Math.PI, pitch: PHI, dist: 7, yawRange: 0.16, distMin: 5.4, distMax: 7.8 });
  // 刻缝特写：推合之后点金针框凑近读缝。机位每次进之前按极轴现在的仰角重摆（seamView()）
  const seamCam = rig.add({ id: 'armilSeam', parent: 'armilTime', target: new THREE.Vector3(), yaw: north + Math.PI, pitch: PHI, dist: 2.7, yawRange: 0.2, distMin: 1.9, distMax: 3.3, label: '刻缝' });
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
      else hud.say('水顺着十字槽漫开，浮标漂了起来，各往高的一头滑去。水趺不平——按住槽头的螺柱，绕着它画圈来拧，把浮标请回金线上。', 7);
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
    input.add(sc, {
      views: ['armilBase'],
      cursor: 'grab',
      enabled: () => active() && !state.has('l2_level'),
      onDragStart: () => {
        tw.reset();
        grabbed = i;
      },
      onDrag: (c) => {
        if (state.has('l2_level')) {
          spin[i] = 0;
          return;
        }
        // 顺时针拧低
        spin[i] -= tw.feed(c.dx, c.dy);
        while (Math.abs(spin[i]) >= QUARTER) {
          const d = Math.sign(spin[i]);
          if (!turn(i, d)) {
            spin[i] = 0;
            break;
          }
          spin[i] -= d * QUARTER;
          if (state.has('l2_level')) break;
        }
      },
      onDragEnd: () => {
        grabbed = -1;
      },
      onClick: () => {
        grabbed = -1;
        // 螺柱的抓取面盖住了大半段槽：拿着水壶点槽，就是往槽里倒水（冷玩时点槽身没反应，只点中心才倒得进）
        if (!state.has('l2_water') && ctx.inv.held === 'ewer') {
          tryPour();
          return;
        }
        if (stage.time - toldGrab > 5) {
          toldGrab = stage.time;
          hud.say(state.has('l2_water') ? '按住螺柱，绕着它画圈来拧：顺时针拧低，逆时针拧高。' : '按住螺柱绕着画圈，能把它拧动。可槽里没有水，看不出平不平。', 4);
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

  input.add(arm.coreZone, {
    views: ['armilCore'],
    // 只在璇玑机位本身：定时子机位里它罩在两环前面，会抢走点环上的字
    enabled: () => active() && !state.has('l2_tube') && rig.current.id === 'armilCore',
    onClick: () => {
      if (!state.has('l2_core')) {
        if (!ctx.inv.has('xuanji')) {
          sfx.deny();
          hud.say('浑仪最里面的一重是空的：极轴上只剩两个枢座，像在等一件能转的东西。', 5);
          return;
        }
        if (!state.has('l2_level')) {
          sfx.deny();
          hud.say('整座仪器歪着，枢座也跟着歪，璇玑放不稳。得先把底座校平——底座的槽沿上刻着四个字：「注水取平」。', 7);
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
    },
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
    seamCam.pitch = phi;
    seamCam.yaw = north + Math.PI;
    void rig.go('armilSeam', 0.8);
  };

  // =====================================================================
  //  五、窥管：正极（转仪、留印、定极）与量星（始针、两枚刻度轮、记）
  //  视野约 6°（H4）。窥管里星无名、不画连线（H1–H3），寻星盘只有星点和亮圈（H1），
  //  摇柄转天时寻星盘不跟着转（H11）。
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

  // ---------- 赤道坐标（古度）：入宿度从「始」针那颗星往东量，去极度从真天极量 ----------
  const GU = Math.PI / 182.625;
  const kang = sky.figures.find((f) => f.name === '亢')!.stars[0];
  const jiaoL = bright.find((b) => b.jiao)!.d;
  const EAST = Math.sign(new THREE.Vector3().crossVectors(sky.pole, jiaoL).dot(kang.clone().sub(jiaoL))) || 1;
  // 「始」针默认停在轸宿上：不在角宿附近（H8）
  const defaultOrigin = `${sky.figures.findIndex((f) => f.name === '轸')}:0`;
  const savedDials = state.get<[string, number, number] | null>(L2_SAVE.dials, null);
  let originId = savedDials ? savedDials[0] : defaultOrigin;
  const originL = () => (bright.find((b) => b.id === originId) ?? bright[0]).d;
  /** 天球自身坐标里的方向 → 绕极的角（从 ref 起、朝东为正，0..2π） */
  const raFrom = (l: THREE.Vector3, ref: THREE.Vector3) => {
    const p = sky.pole;
    const a = l.clone().addScaledVector(p, -l.dot(p)).normalize();
    const b = ref.clone().addScaledVector(p, -ref.dot(p)).normalize();
    const ang = Math.atan2(new THREE.Vector3().crossVectors(b, a).dot(p), b.dot(a)) * EAST;
    return mod(ang, Math.PI * 2);
  };
  /** 准星的「入 × 度 · 去极 × 度」（古度）。按准星要去的方向算（准星还在缓动时，连拧刻度轮不丢格） */
  const _rd = new THREE.Vector3();
  const reading = () => {
    const l = dirOf(gsy, gsp, _rd).applyQuaternion(skyQ(_qi).invert());
    return { ru: raFrom(l, originL()) / GU, quji: sep(l, sky.pole) / GU };
  };
  /** 两枚刻度轮拧到 (ru, quji)：窥管跟着转过去 */
  const aimAt = (ru: number, quji: number) => {
    const p = sky.pole;
    const o = originL().clone().applyAxisAngle(p, EAST * ru * GU);
    const ax = new THREE.Vector3().crossVectors(p, o).normalize();
    const l = p.clone().applyAxisAngle(ax, quji * GU);
    const w = l.applyQuaternion(skyQ(_q));
    gsp = Math.asin(clamp(w.y, -1, 1));
    gsy = gsy + wrapPi(Math.atan2(-w.x, -w.z) - gsy);
  };

  // ---------- 玉片上的印子：摇柄前准星里那颗星的位置，留在窥管里不随天转 ----------
  const marks: THREE.Vector3[] = (state.get<number[][]>(L2_SAVE.marks, []) || []).map((m) => new THREE.Vector3(m[0], m[1], m[2]));
  const markTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#fff';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(32, 32, 22, 0, Math.PI * 2);
    g.stroke();
    // 只画空圈，不画圈心的点：带点的印子和「一颗星正待在自己的印里」分不出来，冷玩因此三次以为星没动
    return canvasTex(c);
  })();
  const markMat = new THREE.SpriteMaterial({ map: markTex, color: new THREE.Color(0.55, 1.1, 0.8), transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, fog: false });
  const markG = new THREE.Group();
  scene.add(markG);
  const MARK_MAX = 8;
  const drawMarks = () => {
    markG.clear();
    // 定过极，印子就收了
    if (state.has(L2_FLAG.pole)) return;
    for (const m of marks) {
      const s = new THREE.Sprite(markMat);
      s.position.copy(C).addScaledVector(m, 20);
      s.scale.setScalar(20 * Math.tan(0.28 * D2R));
      s.layers.set(SKY_LAYER);
      s.renderOrder = 12;
      markG.add(s);
    }
  };
  drawMarks();
  const saveMarks = () => state.set(L2_SAVE.marks, marks.map((m) => [m.x, m.y, m.z]));

  // ---------- 寻星盘：只有亮星点和「你在这里」（H1）。从天顶往下看，不以极为中心；不跟着摇柄转（H11） ----------
  const chart = hud.finder();
  const g2 = chart.getContext('2d')!;
  const fq = new THREE.Quaternion();
  const fv = new THREE.Vector3();
  const nx = -Math.sin(north);
  const nz = -Math.cos(north);
  const FR = 168;
  /** 盘沿离天顶多少（弧度）：小盘画整个天球；展开的大盘只画到地平下 30°，北斗大一半 */
  let span = Math.PI;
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
  const drawFinder = () => {
    g2.setTransform(2, 0, 0, 2, 0, 0);
    g2.clearRect(0, 0, 400, 400);
    g2.fillStyle = 'rgba(8, 10, 18, 0.86)';
    g2.beginPath();
    g2.arc(200, 200, 196, 0, Math.PI * 2);
    g2.fill();
    g2.strokeStyle = 'rgba(214, 170, 92, 0.75)';
    g2.lineWidth = 3;
    g2.stroke();
    g2.save();
    g2.beginPath();
    g2.arc(200, 200, FR + 8, 0, Math.PI * 2);
    g2.clip();
    chartQ(fq);
    for (const f of sky.figures) {
      // 北斗染成暖金：盘上要一眼认得出勺子（H3；不标名、不连线，认北辰还得靠斗口）
      g2.fillStyle = f.name === '北斗' ? '#ffd27a' : f.name === '大角' ? '#ffb060' : '#cfe0f0';
      // 北斗大一号：盘上要一眼认得出勺子（认北辰全靠它）
      const rad = f.name === '北斗' ? 3.0 : 1.7;
      for (const p of f.stars) {
        const [x, y] = plot(fv.copy(p).applyQuaternion(fq));
        g2.beginPath();
        g2.arc(x, y, rad, 0, Math.PI * 2);
        g2.fill();
      }
    }
    g2.restore();
    // 亮圈：窥管所指（圈的大小就是圆窗里看得到的那一片，放大三倍才看得见）
    const [ax, ay] = plot(aim);
    const fr = Math.max(7, ((SIGHT_FOV / 2) * D2R / span) * FR * 3);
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
  chart.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (!sighting || slewing || input.locked || state.has('l2_finale')) return;
    const b = chart.getBoundingClientRect();
    const u = ((e.clientX - b.left) / b.width) * 400 - 200;
    const v = ((e.clientY - b.top) / b.height) * 400 - 200;
    const r = Math.hypot(u, v);
    if (r > FR + 8 || r < 1e-3) return;
    const hx = (u * -nz - v * nx) / r;
    const hz = (u * nx - v * nz) / r;
    const alt = Math.PI / 2 - (Math.min(r, FR) / FR) * span;
    sfx.tick();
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
    setBigChart(false);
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
    span = on ? (2 * Math.PI) / 3 : Math.PI;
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
  const readout = document.createElement('div');
  readout.className = 'l2-read';
  bar.parentElement!.append(readout);
  /** 刻度轮：按住连拧 */
  const dial = (label: string, tip: string, fn: (d: number) => void) => {
    const w = document.createElement('span');
    w.className = 'l2-dial';
    w.title = tip;
    w.innerHTML = `<b>${label}</b>`;
    for (const d of [-1, 1]) {
      const b = document.createElement('button');
      b.textContent = d < 0 ? '−' : '+';
      let timer = 0;
      const stop = () => {
        clearInterval(timer);
        timer = 0;
      };
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (!sighting || input.locked || slewing) return;
        fn(d);
        stop();
        let n = 0;
        timer = window.setInterval(() => fn(d * (++n > 8 ? 5 : 1)), 140);
      });
      b.addEventListener('pointerup', stop);
      b.addEventListener('pointerleave', stop);
      w.append(b);
    }
    bar.append(w);
    return w;
  };

  const told = { crank: false, follow: false, free: false, time: false, measure: false };
  let cranking = false;
  const crankOnce = async () => {
    if (cranking) return;
    cranking = true;
    input.locked = true;
    // 摇之前准星里（视野之内）最靠近正中的那颗亮星，在玉片上留个印
    let marked = false;
    // 它就在准星正中（FOLLOW_DEG 以内）：摇完窥管跟着它走，不用每格都自己把它找回来（试玩反馈）。
    // 准星停在空处（比如北辰绕着转的那个圆心）时没有星在正中，不跟
    let follow: (typeof bright)[number] | null = null;
    if (!state.has(L2_FLAG.pole)) {
      const b = nearestBright(aim, VIEW_RADIUS);
      if (b) {
        const w = b.d.clone().applyQuaternion(skyQ(_q));
        marks.push(w);
        while (marks.length > MARK_MAX) marks.shift();
        saveMarks();
        marked = true;
        if (sep(w, dirOf(gsy, gsp, _g)) < FOLLOW_DEG * D2R) follow = b;
      }
    }
    sfx.gear();
    // 转的时候窥管遮光一下，不画连续星迹（H4）
    await fadeTo(0, 0.22);
    crank = (crank + 1) % 8;
    state.set(L2_SAVE.crank, crank);
    applyTheta();
    if (follow) {
      // 黑着的时候直接落到它的新位置上，不走缓动（亮起来时它已经在准星正中，印子在它原来的地方）
      const w = follow.d.clone().applyQuaternion(skyQ(_q));
      sy = gsy = gsy + wrapPi(Math.atan2(-w.x, -w.z) - gsy);
      sp = gsp = clamp(Math.asin(clamp(w.y, -1, 1)), -86 * D2R, 86 * D2R);
      // 每帧那段只在目标和现值有差时才摆准星；两个一起改了，要自己摆一次
      poseAim();
      state.set(L2_SAVE.aim, [gsy, gsp]);
    }
    drawMarks();
    await wait(0.18);
    sfx.clunk(0.4);
    await fadeTo(1, 0.25);
    input.locked = false;
    cranking = false;
    if (follow && !told.follow) {
      told.follow = told.crank = true;
      hud.say('转仪一格。窥管跟着准星正中那颗星转了过去；它原来的位置，在玉片上留了个印。', 6);
    } else if (marked && !told.crank) {
      told.crank = true;
      hud.say('转仪一格。方才准星里那颗星的位置，在玉片上留了个印。', 5);
    }
  };
  const setPole = async () => {
    if (state.has(L2_FLAG.pole)) return;
    if (!poleSet(toPlane(aim))) {
      sfx.deny();
      // 只说印够不够，不给方向、不给距离（H4）：玩家分得清是印还没攒够，还是圆心没点准
      const near = marks.filter((m) => sep(m, aim) < POLE_MARK_RADIUS * D2R).length;
      if (near < 3) hud.say('极未正。准星这一带，玉片上还没几个印。', 3.5);
      else hud.say('极未正。', 2.5);
      return;
    }
    input.locked = true;
    state.set(L2_FLAG.pole);
    sfx.latch();
    sfx.bell(440, 0.16, 0.1, 3.5);
    hud.setSight(true, true);
    // 准星吸到真天极上，极轴抬到这个仰角
    _g.copy(sky.pole);
    const y1 = Math.atan2(-_g.x, -_g.z);
    const p1 = Math.asin(clamp(_g.y, -1, 1));
    void slewTo(y1, p1, 0.5);
    gphi = PHI;
    drawMarks();
    refreshBar();
    introBar();
    await wait(1.4);
    hud.setSight(sighting, false);
    input.locked = false;
    if (state.has(L2_FLAG.time)) {
      hud.say('极轴咬住了。再摇转仪，天绕着准星转。销着玉衡的金销退了出去：它可以游动了。', 7);
      return;
    }
    // 不占 told.time：那是凑近两环时教「点金针框推合」的那一句，先定极的人也要听到（G5 冷玩第五轮：推合只在第三档提示里才知道）
    hud.say('极轴咬住了，玉衡可以游动了。可窥管里还是今夜的天：残页说，「次定其时」。', 6);
  };
  const setOrigin = () => {
    const b = nearestBright(aim, 0.6);
    if (!b) {
      sfx.deny();
      hud.say('准星里没有星。', 2.5);
      return;
    }
    originId = b.id;
    sfx.click(0.8);
    saveDials();
    hud.say('「始」针拨到了这颗星上。', 3);
  };
  const saveDials = () => {
    const r = reading();
    state.set(L2_SAVE.dials, [originId, r.ru, r.quji]);
  };
  const record = () => {
    const r = reading();
    const origin = bright.find((b) => b.id === originId);
    const res = measureResult(!!origin?.jiao, r.ru, r.quji, starAt(dirOf(gsy, gsp, new THREE.Vector3())));
    if (res === 'guest' && state.has(L2_FLAG.time)) {
      state.set(L2_FLAG.found);
      void finale();
      return;
    }
    sfx.deny();
    hud.say(res === 'charted' ? '此星图上有。' : '此处无星。从哪里起量的？', 3.5);
  };
  /** 准星此刻所指 → 窥板切平面上的点（度，原点是真天极）：logic.ts 的 poleSet 用 */
  const toPlane = (w: THREE.Vector3): [number, number] => {
    const l = w.clone().applyQuaternion(skyQ(_qi).invert());
    const d = sep(l, sky.pole) / D2R;
    const a = raFrom(l, jiaoL);
    return [d * Math.cos(a), d * Math.sin(a)];
  };
  const bBig = btn('星盘', '展开或收起寻星盘；点盘上哪儿，窥管就转到哪儿', () => setBigChart(!chart.classList.contains('big')));
  const bCrank = btn('转仪', '摇一格，天转一个半时辰；准星里那颗星的位置在玉片上留个印，准星正对着它时窥管跟着它走', () => void crankOnce());
  const bPole = btn('定极', '把极轴定在准星所指的地方', () => void setPole());
  const bOrigin = btn('定始', '把「始」针拨到准星里那颗星上：入宿度从它量起', setOrigin);
  const dRu = dial('赤道', '入宿度：从「始」针那颗星往东量，拧到哪儿窥管转到哪儿', (d) => {
    const r = reading();
    aimAt(mod(Math.round(r.ru) + d, 365), Math.round(r.quji));
    // 准星也存下：读档时准星只从 aim 恢复（以前拧完刷新，准星回到拧之前）
    state.set(L2_SAVE.aim, [gsy, gsp]);
    saveDials();
  });
  const dQuji = dial('去极', '去极度：从天极量起，拧到哪儿窥管转到哪儿', (d) => {
    const r = reading();
    aimAt(Math.round(r.ru), clamp(Math.round(r.quji) + d, 1, 181));
    state.set(L2_SAVE.aim, [gsy, gsp]);
    saveDials();
  });
  const bRecord = btn('记', '记下准星所指的这颗星', record);
  void bCrank;
  const refreshBar = () => {
    const pole = state.has(L2_FLAG.pole);
    bPole.style.display = pole ? 'none' : '';
    for (const e of [bOrigin, dRu, dQuji, bRecord]) e.style.display = pole ? '' : 'none';
    readout.style.display = pole ? '' : 'none';
  };
  refreshBar();
  /** 机钮第一次露面时挨个亮一下（触屏上没有悬停说明，至少看得出有哪几样、在哪儿） */
  const introduced = new Set<HTMLElement>();
  const introBar = () => {
    let i = 0;
    for (const e of [bBig, bCrank, bPole, bOrigin, dRu, dQuji, bRecord]) {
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
  const enterSight = async () => {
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
      _v.x += Math.sin(t * 0.7) * 0.0003;
      _v.y += Math.sin(t * 0.53 + 1) * 0.0003;
      c.lookAt(_g.copy(C).add(_v));
    };
    const perPx = () => (2 * Math.tan((SIGHT_FOV * D2R) / 2)) / Math.min(window.innerWidth, window.innerHeight);
    input.grab = {
      move: (dx, dy) => {
        if (slewing) return;
        gsy += (dx * perPx()) / Math.max(0.3, Math.cos(gsp));
        gsp = clamp(gsp + dy * perPx(), -86 * D2R, 86 * D2R);
      },
      end: () => state.set(L2_SAVE.aim, [gsy, gsp]),
    };
    hud.setSight(true);
    refreshBar();
    await fadeTo(1, 0.5);
    input.locked = false;
    if (!state.has('l2_pole')) {
      if (!told.free) hud.say(`拖动游衡；点角上的星盘，窥管就转过去，右边「星盘」能把它展开。「转仪」一格转一个半时辰，「定极」把极轴定在准星所指。${COARSE ? '' : '鼠标停在机钮上，看它管什么。'}`, 9);
      told.free = true;
    } else if (!state.has('l2_time')) {
      hud.say('窥管里还是今夜的天。玉衡所刻的那一夜还没定——退出去，点球上那两道刻着字的环。', 7);
    } else if (!state.has(L2_FLAG.found) && !told.measure) {
      // 量星这几样机钮只在这里第一次露面：讲清各管什么，不讲从哪颗星量、量几度
      told.measure = true;
      hud.say('「定始」把「始」针拨到准星里那颗星上；「赤道」「去极」两枚刻度轮从它量起，拧到哪儿窥管就转到哪儿；量到了，按「记」。', 9);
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
      reading: () => reading(),
      marks: () => marks.length,
      crank: () => crank,
      ring: async (lv: number, chen: number) => {
        await setRing('lv', lv);
        await setRing('chen', chen);
      },
      push: () => pushRings(),
    };
  }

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
    const pick = await hud.ending(['玉衡所指，是一颗不在任何星图上的星。', '师父在那年冬至的夜半，见过它一次。', '他把那一夜留在了仪里，等一个肯抬头的人。', '案角的小仪象台里，「嗒」——第一滴水落进了枢轮的水斗。'], { title: '玉 衡', stay: '留 在 这 一 夜', next: '第 三 关 · 水 运' });
    input.locked = false;
    hud.setEnded(nextLevel);
    // 直接进下一关就不再拉「留下来」的镜头：它和第三关开场的机位会互相抢
    if (pick === 'next') ctx.startL3?.();
    else void rig.go('armilStay', 3.5);
  };
  const nextLevel = { label: '第三关 · 水运 ›', go: () => ctx.startL3?.() };
  /** 第三关里浑仪的样子：终章的光收了，天不转了，书斋还是书斋 */
  ctx.l2 = {
    dormant() {
      glow = 0;
      wheeling = 0;
      applyGlow(0);
      sky.setGuest(0);
      sky.setFull(false);
      room.setNight(0);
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
    flame.visible = started();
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
      hud.say('镜下，璇玑的璧面上浮出一个斗形——第一关亲手拼出来的那一个。斗口两星之间，一道短短的亮线。', 7);
    }
    // 镜照璇玑
    if (doukouMesh) {
      if (!ctx.inv.isExamining) {
        doukouMesh = null;
        // 察看时底下压着说明，旁白等收起再说
        if (sawDoukou) hud.say('镜下，璇玑上浮出一个斗形——第一关亲手拼出来的那一个。斗口两星之间，一道短短的亮线。', 7);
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
      const to = !hintOn ? 0 : grabbed === i ? 0.95 : grabbed >= 0 ? 0.12 : 0.34 + 0.14 * Math.sin(t * 2.4);
      m.opacity += (to - m.opacity) * Math.min(1, dt * 8);
    });

    // 定时机位跟着极轴俯仰；金针读数
    if (rig.current !== timeView) {
      timeView.pitch = phi;
      // 竖屏窄：退远到两道环连同金针都装得进屏宽（视角按 stage.resize 的算法取，窥管里相机的视角是临时改过的）
      const asp = window.innerWidth / window.innerHeight;
      const fov = asp < 1 ? 36 + (1 - asp) * 34 : 36;
      timeView.dist = Math.max(7, 2.45 / (Math.tan((fov * D2R) / 2) * asp));
      timeView.distMax = timeView.dist * 1.12;
    }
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
      sky.setSight(true, lens, state.has(L2_FLAG.time), flare);
      if (flare > 0) sky.setGuest(flare * 1.6);
      // 读数：只显示现值（刻度轮上的度数），客星近了也不提示（H7）
      // 星盘点选转过去的路上不刷：中间值会误导（冷玩第六轮读到「入二百八度」），到了再刷
      if (state.has(L2_FLAG.pole) && !slewing && ++readTick % 4 === 0) {
        const r = reading();
        readout.textContent = `入 ${cnNum(Math.round(r.ru) % 365)} 度 · 去极 ${cnNum(Math.round(r.quji))} 度`;
      }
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

  ctx.startL2 = () => {
    if (started() || input.locked) return;
    input.locked = true;
    void (async () => {
      await fadeTo(0, 1.2);
      state.set('l2_start');
      hud.clearEnded();
      room.setNight(0);
      ctx.l1!.dormant(true);
      begin();
      carry();
      rig.snap('armil');
      await wait(0.5);
      await fadeTo(1, 1.6);
      input.locked = false;
      hud.say('星空散去，匣顶的璇玑落在你手里。案旁这座大浑仪，最里面一重正空着——只是整座仪器微微歪着。', 8);
    })();
  };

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
  if (started()) {
    begin();
    // 后面的关卡已经接手了物品栏，就别再按这一关的清单筛了（否则读档会把后面关卡手里的东西筛掉）
    if (!state.has('l3_start')) carry();
    // 旧存档可能停在「按新规则已经平了」的样子：直接算校平
    if (wet && isLevel() && !state.has('l2_level')) state.set('l2_level');
  }
  // 第三关已经开始：浑仪只是案旁一件安静的陈设
  if (state.has('l2_finale') && !state.has('l3_start')) void finale(true);
}
