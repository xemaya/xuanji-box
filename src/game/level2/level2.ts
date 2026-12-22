import { instrument } from '../../ui/instrument';
import { passage, closing, nextChapter } from '../passage';
import * as THREE from 'three';
import { twistTracker } from '../../engine/interact';
import { clamp, ease, tween, wait } from '../../engine/tween';
import { Stream } from '../../engine/water';
import { makePickup } from '../box';
import type { Ctx } from '../ctx';
import { beamMat } from '../finaleFx';
import { buildEwer, buildYuheng, EWER_TIP, ITEMS } from '../items';
import { canvasTex, lathe, shadowed, twistGlyph } from '../mats';
import type { Room } from '../room';
import { buildArmillary, SCREW_DIR } from './armillary';
import { hintsL2, isLevel as levelOf, L2_FLAG, L2_SAVE, litLines, LUOSHU_LINES, LUOSHU_START, luoshuSolved, RING_START, ringsValid, SCREW_NAME, SCREW_MAX, SCREW_START, sceneFromFlags, swapTiles, type Rings } from './logic';
import { buildLuoshu, tileRest } from './luoshu';
import { RING_VIEW, setupRings } from './rings2';

/**
 * 第二关《玉衡》：案旁的浑仪。
 *
 *   璇玑随第一关通关带在手上；想装回去，仪器却是歪的
 *   → 案角的水壶 → 往水趺的十字槽注水 → 拧四角的螺柱校平（一柱一标）
 *   ‖ 高几一角的九宫盘：铜牌换位排成洛书（纵横十五）→ 暗屉弹开：玉衡、观星簿残页
 *   → 璇玑归位 → 玉衡入位，三道环的锁退开
 *   → 月光穿环：三道环各缺一口，三口对齐，月光照进玉衡 → 终章（rings2.ts）
 *
 * 纯逻辑、存档键、提示在 logic.ts；设计见 docs/levels/L2/DESIGN.md「2026-12-22 月光穿环」。
 */

const D2R = Math.PI / 180;
const PHI_START = 13 * D2R;

/** 这一关用得着的东西。进关时，上一关用完的信笺之类都清出物品栏 */
const L2_ITEMS = ['lens', 'xuanji', 'ewer', 'yuheng', 'page'];

export function hints2(ctx: Ctx): string[] {
  const s = ctx.state;
  const has = (f: string) => s.has(f);
  const rings = s.get<number[] | null>(L2_SAVE.rings, null);
  return hintsL2(has, s.get<number[]>(L2_SAVE.screws, SCREW_START), ctx.rig.current.id, rings && ringsValid(rings) ? (rings as unknown as Rings) : RING_START);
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
    rim.intensity = 18 * on * (1 + 0.6 * night);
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
  const stream = new Stream(0.02);
  pourG.add(stream.group);
  pourG.visible = false;
  arm.base.add(pourG);

  // ---------- 机位 ----------
  // 这一关不用回书案：浑仪就是根机位
  const overview = rig.add({ id: 'armil', parent: null, target: new THREE.Vector3(C.x, 1.75, C.z), yaw: 0.35, pitch: 0.34, dist: 14.3, yawRange: Infinity, pitchMin: 0.04, pitchMax: 1.25, distMin: 8, distMax: 17, label: '浑仪' });
  const footView = rig.add({ id: 'armilBase', parent: 'armil', target: new THREE.Vector3(C.x, 0.5, C.z), yaw: north, pitch: 0.42, dist: 7.2, yawRange: Infinity, pitchMin: 0.24, pitchMax: 0.6, distMin: 4.6, distMax: 8.2, label: '水趺' });
  // 偏开一点：正对着极轴时，子午环的双条正好挡在环心前面
  rig.add({ id: 'armilCore', parent: 'armil', target: C.clone(), yaw: north + Math.PI + 0.34, pitch: 0.5, dist: 7.2, yawRange: Infinity, pitchMin: -0.2, pitchMax: 1.3, distMin: 4.2, distMax: 8.2, label: '璇玑' });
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
  // 三环：顺着极轴正对三道环，像看一面表盘。俯仰跟着极轴走（每帧更新）
  const ringView = rig.add({ id: RING_VIEW, parent: 'armilCore', target: C.clone(), yaw: north + Math.PI, pitch: PHI, dist: 7.6, yawRange: 0.16, distMin: 6, distMax: 9, label: '三环' });
  // 正对三环时，六合仪的子午环正好压在环上，地平环又遮住下半圈。
  // 进入这一个操作机位才淡去外架，退回时复原，不能改到共用的铜材质。
  const frameMats: { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; ghost: THREE.Material | THREE.Material[] }[] = [];
  const ghost = (m: THREE.Material) => {
    const copy = m.clone();
    copy.transparent = true;
    // 新铸的环身棱多、反光也多，再淡一档
    copy.opacity *= m.vertexColors ? .014 : .035;
    copy.depthWrite = false;
    return copy;
  };
  // 靠镜头这边的两条龙，头和鬃正压在环的下半圈上，也一起淡
  const toCam = new THREE.Vector3(-sky.pole.x, 0, -sky.pole.z).negate();
  const nearDragons = arm.dragons.filter(d => new THREE.Vector3(1, 0, 0).applyQuaternion(d.getWorldQuaternion(new THREE.Quaternion())).dot(toCam) > 0);
  for (const part of [...arm.axis.parent!.children, ...nearDragons]) {
    if (part === arm.axis) continue;
    part.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const original = mesh.material;
      frameMats.push({ mesh, original, ghost: Array.isArray(original) ? original.map(ghost) : ghost(original) });
    });
  }
  rig.onChange.push(v => {
    for (const f of frameMats) f.mesh.material = v === ringView ? f.ghost : f.original;
  });
  const sizeRings = () => {
    const aspect = window.innerWidth / window.innerHeight;
    const fov = aspect < 1 ? 36 + (1 - aspect) * 34 : 36;
    ringView.dist = Math.max(7.6, 2.3 / (Math.tan(fov * D2R / 2) * aspect));
    ringView.distMax = ringView.dist * 1.15;
    rig.refit(ringView);
  };
  sizeRings();
  window.addEventListener('resize', sizeRings);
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

  input.addZone(arm.ringZone, RING_VIEW, 'armilCore', () => active());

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
    stream.head = stream.tail = 0;
    stream.tick(0);
    pourG.visible = true;
    const TILT = 0.95;
    const tip = new THREE.Vector3();
    const place = (k: number) => {
      pourer.rotation.z = -TILT * k;
      tip.copy(EWER_TIP).applyAxisAngle(new THREE.Vector3(0, 0, 1), -TILT * k);
    };
    await tween(0.35, (k) => pourG.scale.setScalar(0.4 + 0.6 * k), ease.out);
    await tween(0.6, place, ease.inOutSine);
    // 水从壶嘴带着一点往前的劲儿出来，弯一下，直落进槽里；头先到，槽里的水才开始涨
    const drop = pourG.position.y + tip.y - 0.37;
    stream.path([tip.clone(), tip.clone().add(new THREE.Vector3(0.05, -0.02, 0)), tip.clone().add(new THREE.Vector3(0.1, -0.16, 0)), tip.clone().add(new THREE.Vector3(0.12, -drop, 0))]);
    let now = 0;
    const run = (sec: number, fn: (k: number) => void, e?: (k: number) => number) => {
      const from = now;
      return tween(sec, (k) => {
        now = from + k * sec;
        stream.tick(now);
        fn(e ? e(k) : k);
      });
    };
    for (let i = 0; i < 6; i++) sfx.pluck(900 + ((i * 173) % 500), 0.12, i * 0.28);
    await run(0.22, (k) => (stream.head = k * k));
    stream.head = 1;
    arm.ripple.still(2.4);
    await run(2.0, (k) => (wet = k), ease.inOutSine);
    await run(0.2, (k) => (stream.tail = k * k));
    stream.tail = 1;
    stream.tick(now);
    void tween(3, (k) => arm.ripple.still(2.4 - 2.1 * k), ease.out);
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
      hud.say('浮标跟着动了。它总往高的一头跑：这一头高就拧低，低就拧高，让它停在金线上。', 6);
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
    hud.say('水定了，仪正了。', 3);
    // 仪一正，压在底下的重锤落到位，极轴自己抬起来；月光正好平着照在最外面那道环上
    sfx.gear(0.6);
    gphi = PHI;
    await wait(1.6);
    sfx.latch();
    await wait(1.0);
    hud.say(state.has(L2_FLAG.core) ? '极轴自己抬了起来。东窗的月光平着照过来，停在最外面那道环上。' : '极轴自己抬了起来。东窗的月光照在最外面那道环上，环的正中还空着一重。', 7);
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
    hud.say('九块铜牌，牌上的圆点从一数到九。点一块，再点另一块，两块就对调。盘沿刻着「纵横十五」：横、竖、斜，哪条线三块加起来是十五，哪条线就亮。', 9);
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
    hud.say('八条线全亮了。盘底「嗒」的一声，桌边弹出一只暗屉。', 6);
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
    // 玉衡一到位，三道环的锁舌退开
    void wait(1.1).then(() => {
      sfx.latch();
      hud.say('玉衡穿过璧心，一头正对着东窗。「嗒、嗒、嗒」，三道环的锁舌都退开了。', 6);
    });
  };
  const fitting = () => ctx.inv.held === 'xuanji' || ctx.inv.held === 'yuheng';
  // 在总览里拿着璇玑、玉衡点球心：凑过去就直接装，不用再点一下
  input.add(arm.coreZone, {
    views: ['armil'],
    enabled: () => active() && !state.has('l2_tube') && rig.current.id === 'armil' && fitting(),
    onDrag: orbitDrag,
    onClick: () => void rig.go('armilCore').then(() => {
      if (rig.current.id === 'armilCore') coreClick();
    }),
  });
  input.add(arm.coreZone, {
    views: ['armilCore'],
    // 只在璇玑机位本身：三环机位里它罩在环前面，会抢走环
    enabled: () => active() && !state.has('l2_tube') && rig.current.id === 'armilCore',
    onClick: (c) => {
      // 隐形靶是个球，斜着看时环的近半圈正落在它的轮廓里：眼睛看到的是环，就当点的是环
      // 手里拿着要装的东西，就是来装的，不往环那边带（2026-12-22 冷玩：点了三下才装上）
      const seen = fitting() ? null : seenFirst(c.ray, [...arm.rings, arm.core]);
      if (seen && seen !== arm.core) {
        void rig.go(RING_VIEW);
        return;
      }
      coreClick();
    },
  });
  // 凑近三环时上面那只靶是关着的：拿着璇玑、玉衡点环心没有任何回应，要退回上一级才装得上（2026-12-12 冷玩）。
  // 这里另放一只小一圈的靶，只在手里拿着这两样时开，而且只当兜底：射线上有环就让给环
  const coreZoneTime = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
  arm.axis.add(coreZoneTime);
  input.add(coreZoneTime, {
    views: [RING_VIEW],
    fallback: true,
    enabled: () => active() && !state.has('l2_tube') && rig.current.id === RING_VIEW && fitting(),
    onDrag: orbitDrag,
    onClick: coreClick,
  });

  // =====================================================================
  //  四、月光穿环
  // =====================================================================
  let phi = state.has(L2_FLAG.level) ? PHI : PHI_START;
  let gphi = phi;
  const aim = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _v = new THREE.Vector3();
  const _g = new THREE.Vector3();
  /** 把极轴抬到 phi，玉衡转到 aim 所指 */
  const poseAim = () => {
    arm.setPolar(phi);
    arm.axis.updateWorldMatrix(true, false);
    arm.axis.getWorldQuaternion(_q).invert();
    _v.copy(aim).applyQuaternion(_q);
    arm.setAim(Math.atan2(-_v.z, _v.x), Math.asin(clamp(_v.y, -1, 1)));
  };
  arm.setPolar(phi);
  const rings = setupRings(ctx, arm, { active, solved: () => finale() });
  aim.copy(rings.toMoon);
  poseAim();
  // 从正中点玉衡、璇玑，也凑到三环跟前
  for (const o of [arm.tube, arm.core])
    input.add(o, {
      views: ['armil'],
      enabled: () => active() && state.has(L2_FLAG.tube) && rig.current.id !== RING_VIEW,
      onClick: () => void rig.go(RING_VIEW),
    });

  // ---------- 天：终章里自己转 ----------
  let wheel = 0;
  const applyTheta = () => sky.setTheta(wheel);
  /** 客星此刻的方向（世界） */
  const guestDir = (out: THREE.Vector3) => out.copy(sky.guest).applyAxisAngle(sky.pole, wheel);

  // =====================================================================
  //  五、终章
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
      rings.off();
      applyTheta();
    };
    if (instant) {
      state.set(L2_FLAG.finale);
      goNight();
      glow = 1;
      wheeling = 1;
      room.setNight(1);
      rig.snap('armilStay');
      hud.setEnded(nextLevel);
      return;
    }
    input.locked = true;
    hud.hush();
    // 月光连过三口，照进玉衡：玉璧先亮，再漫开
    sfx.bell(659.25, 0.2, 0, 4);
    sfx.bell(987.77, 0.12, 0.5, 4);
    hud.say('月光连着穿过三道环，照进玉衡。', 4);
    if (rig.current.id !== RING_VIEW) void rig.go(RING_VIEW, 1.2);
    rings.enter();
    await tween(2.8, (k) => (lit = k), ease.in);
    state.set(L2_FLAG.finale);
    await fadeTo(0, 0.8);
    lit = 0;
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
  /** 月光照进玉衡，玉璧和管身亮起来（终章开头，还没转夜） */
  let lit = 0;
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

    // 钮顶的转向弧：水倒完、还没人拧过，才一明一暗地招呼一下；拧过一次就只留手里那一枚的，别的淡淡一圈
    const hintOn = rig.current.id === 'armilBase' && active() && !state.has('l2_level') && ((state.has('l2_water') && !pourG.visible) || grabbed >= 0 || adjusting >= 0);
    const fresh = SCREW_START.every((v, i) => h[i] === v);
    twistMats.forEach((m, i) => {
      const to = !hintOn ? 0 : (grabbed >= 0 ? grabbed : adjusting) === i ? 1 : grabbed >= 0 || adjusting >= 0 ? 0.08 : fresh ? 0.3 + 0.14 * Math.sin(t * 2.4) : 0.1;
      m.opacity += (to - m.opacity) * Math.min(1, dt * 8);
    });

    // 三环机位跟着极轴俯仰
    if (rig.current !== ringView) ringView.pitch = phi;

    if (wheeling > 0) {
      wheel += dt * WHEEL_RATE * wheelSign * wheeling;
      applyTheta();
      // 玉衡追着那颗星
      guestDir(aim);
      poseAim();
    } else {
      if (Math.abs(gphi - phi) > 1e-5) {
        phi += (gphi - phi) * (1 - Math.exp(-dt * 2.2));
        arm.setPolar(phi);
        rings.aimLight();
      }
      aim.copy(glow > 0 ? guestDir(_g) : rings.toMoon);
      poseAim();
    }
    // 月光照进玉衡：玉璧和管身先亮起来
    if (glow <= 0 && lit > 0) {
      jadeMat.emissiveIntensity = 0.1 + lit * 2.4;
      jadeMat.color.setScalar(1 - 0.7 * lit);
      arm.tubeMat.emissiveIntensity = 0.1 + lit * 2.6;
      coreLight.intensity = lit * 22;
      halo.material.opacity = lit * 0.35;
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
  // 三口对齐之后、转夜之前关掉的，也直接落到终章的样子
  if ((state.has(L2_FLAG.finale) || state.has(L2_FLAG.rings)) && !state.has('l3_start')) void finale(true);
}
