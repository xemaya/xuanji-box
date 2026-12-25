import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { ITEMS } from '../items';
import { canvasTex, lathe, shadowed } from '../mats';
import { passage } from '../passage';
import type { Room } from '../room';
import { buildArmillary } from './armillary';
import { setupBase } from './base2';
import { FOURTH, PEARL, SHUT } from './dragon2';
import { addRemark, padBox, PIN_VIEW, RING_VIEW, type L2Env } from './env2';
import { setupFar } from './far2';
import { setupFinale } from './finale2';
import { fixed, GAP_NAME, got, hintsL2, L2_FLAG as F, L2_SAVE, migrateL2, PARTS, PIN_AT, readRings, readScrews, type Part } from './logic';
import { setupMoon } from './moon2';
import { relic2 } from './relic2';
import { setupShut } from './shut2';
import { HEAD_Y, polar, PILLAR, RAIL_R, RING_H, RING_STEP, TRAY_Y } from './size2';
import { setupTray } from './tray2';
import { setupTurn } from './turn2';
import { setupVeils } from './veil2';

/**
 * 第二关《玉衡》：高几上一座歪着、锁死了的浑仪，零件都收在它自己身上（设计见 docs/levels/L2/DESIGN.md「2026-12-24 修好它」）。
 *
 *   水趺（base2）：水壶 → 注水 → 四根螺柱调平 → 铅坠落进金眼，柱门弹开 → 曲柄 ┐
 *   环心、轴头（turn2）：璇玑 → 曲柄 → 摇得动内环 → 滚在环里的火珠           ├→ 第四条龙松爪，外环活了
 *   闭嘴的龙（shut2）：拧青珠 → 铜钩 → 拔银销，中环活了 → 铜舌弹起（tray2）→ 玉衡 ┘
 *   → 三道环的缺口一道一道对上，月光照进玉衡（moon2）→ 那一夜的天（finale2）
 *
 * 本文件只做总装：灯、机位、各处的说明、进关和读档。
 */

/** 这一关用得着的东西。进关时，上一关用完的信笺之类都清出物品栏 */
const L2_KEEP = ['lens', 'ewer', ...PARTS];

export function hints2(ctx: Ctx): string[] {
  const { state } = ctx;
  const has = (f: string) => state.has(f);
  return hintsL2(has, { screws: readScrews(state.get(L2_SAVE.screws, null), has(F.level)), rings: readRings(state.get(L2_SAVE.rings, null), has) }, ctx.rig.current.id);
}

/** 案后角的一支烛：从后面把环、龙勾出暖色轮廓，终章夜里也留一点暖 */
function buildCandle(ctx: Ctx, parent: THREE.Group) {
  const root = new THREE.Group();
  root.position.set(2.3, 0, -2.3);
  parent.add(root);
  const stick = lathe([[0, 0], [0.26, 0], [0.28, 0.035], [0.13, 0.07], [0.06, 0.14], [0.05, 0.42], [0.1, 0.46], [0.05, 0.5], [0.05, 0.74], [0.2, 0.78], [0.21, 0.82], [0, 0.82]], ctx.mats.bronze, 32);
  stick.rotation.x = -Math.PI / 2;
  root.add(shadowed(stick));
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.7, emissive: 0xff9a4a, emissiveIntensity: 0.25 }));
  wax.position.y = 1.07;
  root.add(shadowed(wax));
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 86, 2, 32, 70, 58);
  gr.addColorStop(0, 'rgba(255,255,240,1)');
  gr.addColorStop(0.25, 'rgba(255,214,120,0.95)');
  gr.addColorStop(0.6, 'rgba(255,120,30,0.35)');
  gr.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.ellipse(32, 72, 20, 54, 0, 0, Math.PI * 2);
  g.fill();
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.2, 1.9, 1.5) }));
  flame.scale.set(0.2, 0.4, 1);
  flame.position.y = 1.48;
  root.add(flame);
  const light = new THREE.PointLight(0xff9a4a, 0, 9, 1.6);
  light.position.y = 1.5;
  root.add(light);
  return { flame, light };
}

export function buildLevel2(ctx: Ctx, room: Room): void {
  const { state, input, rig, stage } = ctx;
  const sky = room.sky;
  const scene = stage.scene;
  const cam = stage.camera;

  // 旧版的存档先换成这一版的
  const old = migrateL2(state.flags, state.items);
  if (old) {
    state.flags = old.flags;
    state.items = old.items;
    state.save();
  }
  const has = (f: string) => state.has(f);
  const started = () => has(F.start);
  const active = () => started() && !has(F.finale);

  // 仪器的「北」对着北辰的方位；极轴抬多高，由北辰的高度定
  const north = Math.atan2(-sky.pole.x, -sky.pole.z);
  const PHI = Math.asin(sky.pole.y);
  const arm = buildArmillary(ctx, north, PHI);
  const C = arm.centre;

  // =====================================================================
  //  光
  // =====================================================================
  const lamp = new THREE.SpotLight(0xffd9ad, 0, 36, 0.44, 0.85, 1.6);
  const LAMP_R = Math.hypot(5.5, 7.5);
  const LAMP_YAW = Math.atan2(5.5, 7.5);
  let lampYaw = LAMP_YAW;
  /** 钻到承盘底下看的时候，灯也放低 */
  let lampLow = 0;
  const aimLamp = () => lamp.position.set(C.x + Math.sin(lampYaw) * LAMP_R, 13.5 - 11 * lampLow, C.z + Math.cos(lampYaw) * LAMP_R);
  aimLamp();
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
    const on = has('l3_start') ? 0 : started() ? 1 : 0.22;
    lamp.visible = rim.visible = on > 0;
    coreLight.visible = started() && on > 0;
    lamp.intensity = 300 * on * (1 - 0.8 * night);
    // 冷光打在红漆案面上会泛紫：压低、少一点蓝（暖边交给案后那支烛）
    rim.intensity = 18 * on * (1 + 0.6 * night);
  };
  const setNight0 = room.setNight;
  room.setNight = (k: number) => {
    setNight0(k);
    night = k;
    applyLamp();
  };
  applyLamp();
  const candle = buildCandle(ctx, arm.root);

  // =====================================================================
  //  机位：绕着浑仪转一整圈，点哪儿凑近哪儿
  // =====================================================================
  arm.root.updateWorldMatrix(true, true);
  const inRoot = (x: number, y: number, z: number) => arm.root.localToWorld(new THREE.Vector3(x, y, z));
  const inAxis = (v: THREE.Vector3) => arm.axis.localToWorld(v);
  const inDragon = (i: number, x: number, y: number, z: number) => arm.dragons.all[i].localToWorld(new THREE.Vector3(x, y, z));
  // 这一关不用回书案：浑仪就是根机位。从北边看过去：开着小门的立柱、闭嘴的龙、空着手的龙都在这一面
  const HOME = { yaw: 2.74, pitch: 0.3, dist: 13.6 };
  const overview = rig.add({ id: 'armil', parent: null, target: new THREE.Vector3(C.x, 2.15, C.z), yaw: HOME.yaw, pitch: HOME.pitch, dist: HOME.dist, yawRange: Infinity, pitchMin: 0.04, pitchMax: 1.25, distMin: 8, distMax: 17, label: '浑仪' });
  const near = (id: string, label: string, target: THREE.Vector3, yaw: number, pitch: number, dist: number, o: { parent?: string; yawRange?: number; pitchMin?: number; pitchMax?: number; distMin?: number; distMax?: number } = {}) =>
    rig.add({ id, parent: o.parent ?? 'armil', target, yaw, pitch, dist, yawRange: o.yawRange ?? 0.6, pitchMin: o.pitchMin ?? 0.02, pitchMax: o.pitchMax ?? 0.8, distMin: o.distMin ?? dist * 0.55, distMax: o.distMax ?? dist * 1.3, label });
  const NORTH = north + Math.PI;
  const footView = near('armilBase', '水趺', new THREE.Vector3(C.x, 0.5, C.z), NORTH, 0.46, 7.2, { yawRange: Infinity, pitchMin: 0.24, pitchMax: 0.7, distMin: 4.6, distMax: 8.4 });
  near('armilDoor', '立柱', inRoot(0, 0.72, -PILLAR.r), NORTH - 0.05, 0.24, 2.2, { parent: 'armilBase', yawRange: 0.08, pitchMin: 0.16, pitchMax: 0.34 });
  near('armilCore', '璇玑', C.clone(), NORTH + 0.34, 0.5, 7.2, { yawRange: Infinity, pitchMin: -0.2, pitchMax: 1.3, distMin: 4.2, distMax: 8.4 });
  // 三环：顺着极轴正对三道环，像看一面表盘
  const ringView = near(RING_VIEW, '三环', C.clone(), NORTH, PHI, 7.6, { parent: 'armilCore', yawRange: 0.1, pitchMin: PHI - 0.1, pitchMax: PHI + 0.1, distMin: 5, distMax: 9 });
  // 曲柄还没装：正对着看，轴头只剩一个小方点，看不出是截能套东西的榫头。站偏一点，让它斜着伸出来；装上曲柄再站正
  const poseRing = () => {
    const off = has(fixed('bing2')) ? 0 : 1;
    ringView.yaw = NORTH + 0.4 * off;
    ringView.pitch = PHI - 0.1 * off;
    ringView.pitchMin = ringView.pitch - 0.1;
    ringView.pitchMax = ringView.pitch + 0.1;
  };
  poseRing();
  rig.onChange.push((v) => v === ringView && poseRing());
  near('armilHead', '极轴的头', inAxis(new THREE.Vector3(0, HEAD_Y[1] - 0.05, 0)), NORTH + 0.62, 0.42, 2.9, { parent: RING_VIEW, yawRange: 0.7, pitchMin: 0.1, pitchMax: 0.9 });
  const pinAt = polar(RAIL_R[1], 0, RING_H[1] + 0.28);
  near('armilShut', '闭嘴的龙', inDragon(SHUT, 2.42, 2.22, 0.12), 0, 0.12, 3.05, { yawRange: 0.4, pitchMin: -0.05, pitchMax: 0.4 });
  near('armilMouth', '龙嘴', inDragon(SHUT, 2.42, 2.5, 0.05), 0, 0.08, 1.75, { parent: 'armilShut', yawRange: 0.12, pitchMin: 0, pitchMax: 0.25 });
  // 拽银销的时候带过去看的那一眼：抓着环的爪子、磕着的下巴都在一幅里
  near('armilBite', '闭嘴的龙', inDragon(SHUT, 2.42, 2.62, 0.02), 0, 0.06, 2.3, { parent: 'armilShut', yawRange: 0.12, pitchMin: 0, pitchMax: 0.25 });
  near('armilFour', '第四条龙', inDragon(FOURTH, 2.0, 2.05, -0.45), 0, 0.2, 3.6, { yawRange: 0.7, pitchMin: -0.1, pitchMax: 0.7 });
  /** 龙的机位：迎着它的脸，偏到托珠那只手一侧 */
  const facing = (id: string, i: number, off: number) => {
    const v = rig.views.get(id)!;
    const d = new THREE.Vector3(1, 0, 0).applyQuaternion(arm.dragons.all[i].getWorldQuaternion(new THREE.Quaternion()));
    v.yaw = Math.atan2(d.x, d.z) + off;
  };
  facing('armilShut', SHUT, 0.5);
  facing('armilMouth', SHUT, 0.88);
  facing('armilBite', SHUT, 0.55);
  facing('armilFour', FOURTH, 0.95);
  const trayAt = arm.berth.getWorldPosition(new THREE.Vector3()).lerp(arm.berth.localToWorld(new THREE.Vector3(0, 2.8, 0)), 0.5).add(new THREE.Vector3(0, 0.02, 0));
  near('armilTray', '承盘底下', trayAt, north + 1.5, -0.03, 4.5, { parent: RING_VIEW, yawRange: 0.3, pitchMin: -0.2, pitchMax: 0.2 });

  const env: L2Env = {
    ctx, has, active, arm, busy: { on: false }, ahead: [], knock: () => {}, quake: () => {},
    part: (id) => ({ name: ITEMS[id].name, gap: GAP_NAME[id as Part], fixed: fixed(id as Part) }),
  };

  // =====================================================================
  //  各处机关
  // =====================================================================
  setupFar(env);
  setupBase(env);
  setupShut(env);
  const turn = setupTurn(env);
  const tray = setupTray(env, turn);
  const moon = setupMoon(env, turn);
  const fin = setupFinale(env, room, { turn, moon, coreLight, tubes: [arm.tubeMat, tray.mat], applyLamp });
  turn.onLight = () => {
    env.busy.on = true;
    input.locked = true;
    state.set(F.rings);
    void (async () => {
      await new Promise((r) => setTimeout(r, 500));
      env.busy.on = false;
      await fin.run();
    })();
  };
  // 凑到银销跟前：从它侧面看，往外拔的方向才看得见
  pinAt.applyAxisAngle(new THREE.Vector3(0, 1, 0), arm.rings[1].rotation.y + PIN_AT * RING_STEP);
  near(PIN_VIEW, '银销', inAxis(pinAt), NORTH + 1.4, 0.36, 2.05, { parent: RING_VIEW, yawRange: 0.4, pitchMin: 0.1, pitchMax: 0.7 });

  // ---------- 凑近时挡在镜头前面的，整件收起来；退回去复原 ----------
  const THIN = [RING_VIEW, PIN_VIEW, 'armilHead'];
  const four = arm.dragons.all[FOURTH];
  const veils = setupVeils(rig, [
    // 正对三环：子午环正好压在环上，地平环又遮住下半圈，北边两条龙站在跟前
    { views: THIN, parts: () => [...arm.sphere.children.filter((o) => o !== arm.axis), arm.dragons.all[SHUT], ...four.children.filter((o) => o !== arm.lever.root)] },
    // 承盘底下：从侧面贴着盘沿看，铜舌、玉衡、中环的缺口都在一幅里。挡着的是外环、立着的子午环和近旁的龙
    { views: ['armilTray'], parts: () => [...arm.sphere.children.filter((o) => o !== arm.axis), arm.rings[2], ...arm.dragons.all.filter((_, i) => i !== SHUT)] },
    // 第四条龙手里那根铜轴：还扣着外环时留着，看得见是谁锁着它；松开以后就没它的事了
    { views: THIN, parts: () => [arm.lever.root], when: () => has(fixed('zhu2')) },
  ]);
  stage.onUpdate(() => veils.refresh());
  /** 这几处灯换个方位、也收一收：照惯常的左上方，水槽、龙爪后头的金边正好把灯照进镜头 */
  const SIDE: Record<string, number> = { armilFour: 0.75, armilMouth: 0.35, armilBite: 0.2, armilBase: 0.2 };
  let lampSoft = 1;

  // 竖屏的横向视角只有横屏的三分之一：横着铺开的几个机位都退远一点
  const WIDE: Record<string, number> = { armilDoor: 1.15, armilShut: 1.4, armilMouth: 1.2, armilBite: 1.2, armilFour: 1.35, armilTray: 1.35, armilHead: 1.2, armilPin: 1.15 };
  const base = new Map<string, number>();
  const fit = () => {
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * (window.innerWidth / window.innerHeight);
    const tall = window.innerWidth / window.innerHeight < 0.85;
    for (const [v, dist, width] of [[overview, HOME.dist, 3.35], [footView, 7.2, 3.1], [ringView, 7.6, 2.3]] as const) {
      v.dist = Math.max(dist, width / half);
      v.distMax = v.dist * 1.2;
      rig.refit(v);
    }
    for (const [id, k] of Object.entries(WIDE)) {
      const v = rig.views.get(id)!;
      if (!base.has(id)) base.set(id, v.dist);
      v.dist = base.get(id)! * (tall ? k : 1);
      v.distMax = v.dist * 1.3;
      rig.refit(v);
    }
  };
  fit();
  window.addEventListener('resize', fit);

  // ---------- 点哪儿凑近哪儿：每处一块看不见的区，远近都点得着 ----------
  const zone = (view: string, from: string[], mesh: THREE.Mesh, on: () => boolean = started) => {
    for (const f of from) input.addZone(mesh, view, f, on);
  };
  const inDragonBox = (i: number, size: [number, number, number], at: [number, number, number]) => padBox(...size, at, arm.dragons.all[i]);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.7, 20), new THREE.MeshBasicMaterial());
  foot.position.y = 0.25;
  arm.root.add(foot);
  zone('armilBase', ['armil', 'armilCore', 'armilDoor', 'armilShut', 'armilFour', 'armilTray'], foot);
  zone('armilDoor', ['armil', 'armilBase'], padBox(0.95, 1.35, 0.95, [0, 0.68, -0.12], arm.stand.pillar.root));
  zone('armilShut', ['armil', 'armilBase', 'armilCore', 'armilFour'], inDragonBox(SHUT, [1.5, 2.5, 1.3], [2.2, 1.75, 0.1]), active);
  zone('armilFour', ['armil', 'armilBase', 'armilCore', 'armilShut'], inDragonBox(FOURTH, [1.7, 2.5, 1.5], [2.05, 1.75, -0.15]), active);
  zone(RING_VIEW, ['armil', 'armilCore', 'armilBase', 'armilFour', 'armilShut', 'armilHead', 'armilTray'], arm.ringZone, active);
  zone('armilCore', ['armil', 'armilBase', 'armilTray'], arm.coreZone);
  const headZone = padBox(0.7, 1.0, 0.7, [0, HEAD_Y[1] - 0.2, 0], arm.axis);
  zone('armilHead', ['armil', 'armilCore', 'armilBase'], headZone, () => active() && !has(fixed('bing2')));
  zone('armilTray', ['armil', 'armilCore', 'armilBase'], padBox(3.0, 0.42, 0.7, [0, TRAY_Y - 0.25, 1.45], arm.tray), active);

  // ---------- 看着能动、其实不归这一关修的几处 ----------
  for (const i of [0, 1]) addRemark(env, '火珠', ['armil'], padBox(0.4, 0.4, 0.4, [PEARL[0], PEARL[1], PEARL[2] * (i ? -1 : 1)], arm.dragons.all[i]), '这条龙稳稳托着自己的火珠。', () => rig.current.id !== 'armil');

  // =====================================================================
  //  每帧
  // =====================================================================
  stage.onUpdate((dt, t) => {
    // 烛火摇曳
    const lit = started() && !has('l4_start');
    candle.light.visible = candle.flame.visible = lit;
    if (lit) {
      const fl = 0.86 + 0.08 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 13.1 + 1.7);
      candle.light.intensity = (7 + 28 * night) * fl;
      candle.flame.scale.set(0.2 * (0.95 + 0.05 * fl), 0.4 * fl, 1);
    }
    // 灯跟着看的人慢慢绕：绕到哪一侧，哪一侧就亮；总在看的人左上方
    if (!active() || !lamp.visible) return;
    const want = Math.atan2(cam.position.x - C.x, cam.position.z - C.z) + (SIDE[rig.current.id] ?? -0.62);
    const off = Math.atan2(Math.sin(want - lampYaw), Math.cos(want - lampYaw));
    const low = rig.current.id === 'armilTray' ? 1 : 0;
    if (Math.abs(off) > 0.05 || Math.abs(low - lampLow) > 0.01) {
      lampYaw += off * (1 - Math.exp(-dt * 1.8));
      lampLow += (low - lampLow) * (1 - Math.exp(-dt * 2.4));
      aimLamp();
    }
    // 顺着极轴正对三道环、低头看水趺那一头时，鎏金的大面全迎着灯：收一收
    // 钻到承盘底下时灯也低，横屏稍收；竖屏退得远，两根立着的铜环正好整条反光，收得更多
    const soft = THIN.includes(rig.current.id) || rig.current.id in SIDE ? 0.62 : low ? (window.innerWidth < window.innerHeight * 0.85 ? 0.42 : 0.66) : 1;
    lampSoft += (soft - lampSoft) * (1 - Math.exp(-dt * 3));
    lamp.intensity = 300 * lampSoft * (1 - 0.5 * lampLow);
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    if (!has(got('xuanji'))) {
      state.set(got('xuanji'));
      if (!state.items.includes('xuanji')) state.items.push('xuanji');
    }
    state.items = state.items.filter((i) => L2_KEEP.includes(i));
    state.save();
    ctx.inv.drop();
    ctx.inv.refresh();
  };
  const begin = () => {
    lampYaw = HOME.yaw - 0.62;
    aimLamp();
    applyLamp();
    sky.setCentre(C);
    fin.applyTheta();
  };
  ctx.l2 = {
    dormant() {
      lampYaw = LAMP_YAW;
      aimLamp();
      fin.dormant();
    },
  };
  const nightLamp = new THREE.SpotLight(0xffc890, 0, 22, 0.42, 0.8, 1.6);
  nightLamp.visible = false;
  nightLamp.position.set(C.x + Math.sin(HOME.yaw - 0.5) * 8, 7.5, C.z + Math.cos(HOME.yaw - 0.5) * 8);
  nightLamp.target.position.set(C.x, 2.2, C.z);
  scene.add(nightLamp, nightLamp.target);
  ctx.relics[2] = relic2(env, {
    turn,
    lamps: [[nightLamp, 95]],
    // 比环的脸再往上、往旁边让一让：地平环、子午环都不挡最底下那一处
    view: { target: inAxis(new THREE.Vector3(0, 0, -0.2)), yaw: NORTH - 0.38, pitch: 1.0, dist: 7.8 },
    near: { target: inAxis(new THREE.Vector3(0, 0.1, -1.55)), yaw: NORTH - 0.38, pitch: 1.02, dist: 4.2 },
  });

  ctx.startL2 = passage(ctx, 2, 'armil', () => {
    room.setNight(0);
    ctx.l1!.dormant(true);
    begin();
    carry();
  });

  if (started() && !has('l3_start')) {
    begin();
    // 后面的关卡已经接手了物品栏，就别再按这一关的清单筛了
    carry();
  }
  // 三口对齐之后、转夜之前关掉的，也直接落到终章的样子
  if ((has(F.finale) || has(F.rings)) && !has('l3_start')) void fin.run(true);
}
