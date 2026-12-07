import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { clamp, ease, tween, wait, wrapPi } from '../../engine/tween';
import { makePickup } from '../box';
import type { Ctx } from '../ctx';
import { beamMat } from '../finaleFx';
import { buildDropper, buildYuheng, ITEMS, YUHENG_TEXT } from '../items';
import { box, lathe, shadowed } from '../mats';
import type { Room } from '../room';
import { SKY_LAYER } from '../sky';
import { buildArmillary, POINTER_AT, SCREW_NAME } from './armillary';

/**
 * 第二关《玉衡》：案旁的浑仪。
 *
 *   取璇玑（匣顶）＋ 取砚滴（案头）
 *   → 注水 → 拧四根螺柱校平水趺 → 暗屉弹开：玉衡、观星簿残页
 *   → 璇玑归位 → 玉衡入位
 *   → 窥管里校极（北辰入准星）→ 定时（节气环、时辰环）→ 游衡寻星（镜中的客星）
 *   → 终章：那一夜的天转起来
 *
 * 谜面全在三处：残页（做法）、玉衡上的刻字（何时何处）、镜中的环与天（怎么对）。
 */

const D2R = Math.PI / 180;
/** 螺柱高度的范围与目标 */
const HMAX = 6;
const HGOAL = 3;
const SCREW_START = [6, 3, 0, 3];
const DATE_START = 9;
const HOUR_START = 5;
const DATE_STEP = (Math.PI * 2) / 24;
const HOUR_STEP = (Math.PI * 2) / 12;
/** 窥管的视野（度） */
const SIGHT_FOV = 26;
const PHI_START = 13 * D2R;

/** 校平：从当前状态到全平的最短拧法（广搜）。返回 [第几柱, 方向] 的序列 */
export function solveScrews(from: number[]): [number, number][] | null {
  const key = (h: number[]) => h.join('');
  const goal = key([HGOAL, HGOAL, HGOAL, HGOAL]);
  const prev = new Map<string, { p: string; m: [number, number] } | null>();
  prev.set(key(from), null);
  const queue: number[][] = [from];
  for (let qi = 0; qi < queue.length; qi++) {
    const h = queue[qi];
    const k = key(h);
    if (k === goal) {
      const out: [number, number][] = [];
      for (let c = k; prev.get(c); c = prev.get(c)!.p) out.unshift(prev.get(c)!.m);
      return out;
    }
    for (let i = 0; i < 4; i++)
      for (const d of [1, -1]) {
        const j = (i + 1) % 4;
        const n = [...h];
        n[i] += d;
        n[j] += d;
        if (n[i] < 0 || n[i] > HMAX || n[j] < 0 || n[j] > HMAX) continue;
        const nk = key(n);
        if (prev.has(nk)) continue;
        prev.set(nk, { p: k, m: [i, d] });
        queue.push(n);
      }
  }
  return null;
}

export function hints2(ctx: Ctx): string[] {
  const s = ctx.state;
  if (s.has('l2_finale')) return [];
  if (!s.has('got_xuanji'))
    return ['案旁的浑仪，最里面一重是空的。匣顶升起的那座小仪，大小似乎正合适。', '单击书案上的匣子退回书案，再单击匣顶上悬着的那座小仪，把它取下来。'];
  if (!s.has('l2_water')) {
    if (!s.has('got_dropper'))
      return ['浑仪的底座叫「水趺」：十字槽里得有水，才看得出它平不平。书案上有盛水的东西。', '砚台旁伏着一只铜蟾，那是砚滴。在书案总览下单击砚台一带凑近，把它拿走。'];
    return ['在物品栏选中砚滴，单击浑仪的底座凑近，再点十字水槽。'];
  }
  if (!s.has('l2_level')) {
    const h = s.get<number[]>('l2_screws', SCREW_START);
    const path = solveScrews(h);
    const next = path && path.length ? path[0] : null;
    return [
      '水趺四角各有一根螺柱。按住它绕着圈拖：逆时针升，顺时针降。要让两枚朱漆浮标都停在槽中央的金线上，中池的水面齐着中柱上的金环。',
      '每拧一柱，顺时针方向的下一柱也跟着动同样多。浮标总往高的那一头跑。',
      next ? `照眼下的样子，下一步：把「${SCREW_NAME[next[0]]}」位（看地平环上的字）下面那根螺柱${next[1] > 0 ? '逆时针' : '顺时针'}拧一格。还差 ${path!.length} 格。` : '已经平了。',
    ];
  }
  if (!s.has('got_yuheng') || !s.has('got_page')) return ['高几的暗屉弹开了。单击暗屉凑近，把里面的两样东西都取走。'];
  if (!s.has('l2_core')) return ['在物品栏选中璇玑，单击浑仪的球体凑近，再点正中空着的地方。'];
  if (!s.has('l2_tube')) return ['玉衡是一支窥管，该从璧心穿过去。选中它，点浑仪正中的璇玑。'];
  if (!s.has('l2_pole'))
    return [
      '单击玉衡凑到目盏上望。残页说：先正其极——衡与轴并，望北辰居中。',
      '窥管里上下拖动，极轴跟着俯仰。举起透光镜能看见星名：把「北辰」请进正中的准星，再松手。',
      '北辰比眼下望出去的地方高得多：按住往下拖，天就往下走。镜中有一道虚线从北斗斗口指向它。',
    ];
  if (!s.has('l2_time'))
    return [
      '残页说：次定其时。定到哪一天、哪一刻，「已刻于衡身」。',
      `玉衡上刻的是「${YUHENG_TEXT}」。凑近浑仪的球体，举镜：外面那道宽环上是二十四节气，里面一道是十二时辰。`,
      '拖动两道环，让「冬至」和「子」都停在那枚金针下面。',
    ];
  return [
    '再凑到目盏上望，举着镜。残页说：斗杓东指，循柄而下，先大角，后角宿。',
    '从北斗的柄梢起，顺着镜中那道虚线弧拖过去：先经过橙色的大角，再往前是贴着远山的角宿。',
    '角宿两星里低的那一颗旁边，镜中有一粒带芒的青白小星，没有名字。把它请进准星，松手。',
  ];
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
  const rim = new THREE.PointLight(0x7f9be8, 0, 22, 1.6);
  rim.position.set(C.x - 5, 6.5, C.z - 6);
  const coreLight = new THREE.PointLight(0x9fe8ff, 0, 16, 1.5);
  coreLight.position.copy(C);
  scene.add(lamp, lamp.target, rim, coreLight);
  let night = 0;
  const applyLamp = () => {
    // 第一关里它只是暗处的一件摆设
    const on = started() ? 1 : 0.22;
    lamp.intensity = 300 * on * (1 - 0.8 * night);
    rim.intensity = 60 * on * (1 + 0.6 * night);
  };
  const setNight0 = room.setNight;
  room.setNight = (k: number) => {
    setNight0(k);
    night = k;
    applyLamp();
  };
  applyLamp();

  // ---------- 案上添的两样东西 ----------
  // 砚滴
  const dropper = buildDropper(mats);
  dropper.scale.setScalar(1.0);
  dropper.position.set(-4.85, 0, 4.3);
  dropper.rotation.y = 0.7;
  room.props.add(dropper);
  rig.add({ id: 'inkdesk', parent: 'overview', target: new THREE.Vector3(-4.1, 0.1, 4.0), yaw: -0.3, pitch: 0.95, dist: 4.8, yawRange: 0.5, pitchMin: 0.6, pitchMax: 1.25, label: '案头 · 砚' });
  {
    const z = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 1.8), new THREE.MeshBasicMaterial());
    z.position.set(-3.9, 0.3, 4.05);
    scene.add(z);
    input.addZone(z, 'inkdesk', 'overview', started);
  }
  makePickup(ctx, dropper, 'dropper', { views: ['inkdesk'], enabled: started });

  // 铜壶滴漏（下一关的东西，先摆在案角）
  const clock = new THREE.Group();
  {
    const pot = (r: number, h: number, y: number, x: number) => {
      const p = lathe(
        [
          [0, 0],
          [r * 0.8, 0],
          [r, h * 0.2],
          [r, h * 0.86],
          [r * 1.08, h * 0.9],
          [r * 1.08, h],
          [r * 0.9, h],
          [r * 0.9, h * 0.25],
          [0, h * 0.25],
        ],
        mats.bronze,
        32,
      );
      p.rotation.x = -Math.PI / 2;
      p.position.set(x, y, 0);
      clock.add(p);
      const band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, 0.018, 8, 40), mats.gold);
      band.rotation.x = Math.PI / 2;
      band.position.set(x, y + h * 0.55, 0);
      clock.add(band);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.2, 10), mats.gold);
      spout.rotation.z = Math.PI / 2 + 0.5;
      spout.position.set(x + r + 0.07, y + h * 0.2, 0);
      clock.add(spout);
    };
    // 三级阶台，一壶比一壶低
    for (let i = 0; i < 3; i++) {
      const st = box(0.74, 0.34 * (3 - i), 0.74, mats.woodDark, 0.02);
      st.position.set(-0.78 + i * 0.78, 0.17 * (3 - i), 0);
      clock.add(st);
      pot(0.27, 0.5, 0.34 * (3 - i), -0.78 + i * 0.78);
    }
    // 受水壶与漏箭
    pot(0.3, 0.62, 0, 1.62);
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.8, 8), mats.gold);
    arrow.position.set(1.62, 0.78, 0);
    clock.add(arrow);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 4), mats.gold);
    tip.position.set(1.62, 1.22, 0);
    clock.add(tip);
    clock.position.set(7.4, 0, 3.9);
    clock.rotation.y = -0.45;
    clock.scale.setScalar(0.92);
    room.props.add(shadowed(clock));
  }

  // ---------- 机位 ----------
  rig.add({ id: 'armil', parent: 'overview', target: new THREE.Vector3(C.x, 2.2, C.z), yaw: 0.35, pitch: 0.3, dist: 11.5, yawRange: Infinity, pitchMin: 0.04, pitchMax: 1.25, distMin: 8, distMax: 13.5, label: '浑仪' });
  rig.add({ id: 'armilBase', parent: 'armil', target: new THREE.Vector3(C.x, 0.5, C.z), yaw: north, pitch: 0.42, dist: 7.2, yawRange: Infinity, pitchMin: 0.24, pitchMax: 0.6, distMin: 4.6, distMax: 8.2, label: '水趺' });
  rig.add({ id: 'armilCore', parent: 'armil', target: C.clone(), yaw: north + Math.PI, pitch: 0.5, dist: 7.2, yawRange: Infinity, pitchMin: -0.2, pitchMax: 1.3, distMin: 4.2, distMax: 8.2, label: '璇玑' });
  const drawerAt = arm.drawerBay.getWorldPosition(new THREE.Vector3());
  rig.add({ id: 'armilDrawer', parent: 'armil', target: drawerAt.clone().add(new THREE.Vector3(Math.sin(north) * 0.9, -0.1, Math.cos(north) * 0.9)), yaw: north, pitch: 0.95, dist: 4.4, yawRange: 0.7, pitchMin: 0.55, pitchMax: 1.25, label: '暗屉' });
  rig.add({ id: 'sight', parent: 'armilCore', target: C.clone(), yaw: 0, pitch: 0, dist: 1.3, yawRange: 0.01, distMin: 1.3, distMax: 1.3, label: '窥管' });
  rig.add({ id: 'armilEnd0', parent: null, target: C.clone(), yaw: 0.2, pitch: 0.34, dist: 7, yawRange: Infinity });
  // 字幕机位：仪器让到画面上半，下半留给字；字幕收了再推近成可环视的常驻机位
  rig.add({ id: 'armilEnd', parent: null, target: new THREE.Vector3(C.x, 0.3, C.z), yaw: 0.3, pitch: 0.02, dist: 18, yawRange: Infinity });
  rig.add({ id: 'armilStay', parent: null, target: new THREE.Vector3(C.x, 2.0, C.z), yaw: 0.3, pitch: 0.06, dist: 14.5, yawRange: Infinity, pitchMin: -0.06, pitchMax: 1.2, distMin: 8, distMax: 17 });

  const hidden = () => new THREE.MeshBasicMaterial();
  const zoneAll = (make: () => THREE.Mesh, view: string, from: string[], enabled: () => boolean = started) => {
    for (const f of from) input.addZone(make(), view, f, enabled);
  };
  // 总览 ↔ 浑仪
  zoneAll(
    () => {
      const z = new THREE.Mesh(new THREE.BoxGeometry(6.4, 7, 6.4), hidden());
      z.position.set(0, 2.4, 0);
      arm.root.add(z);
      return z;
    },
    'armil',
    ['overview'],
  );
  zoneAll(
    () => {
      const z = new THREE.Mesh(new THREE.BoxGeometry(5.4, 5, 4.4), hidden());
      z.position.set(0, 2.2, 0);
      scene.add(z);
      return z;
    },
    'overview',
    ['armil'],
  );
  zoneAll(
    () => {
      const z = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.9, 20), hidden());
      z.position.set(0, 0.4, 0);
      arm.root.add(z);
      return z;
    },
    'armilBase',
    ['armil', 'armilCore', 'armilDrawer'],
  );
  zoneAll(
    () => {
      const z = new THREE.Mesh(new THREE.SphereGeometry(2.45, 16, 12), hidden());
      z.position.set(0, C.y - arm.root.position.y, 0);
      arm.root.add(z);
      return z;
    },
    'armilCore',
    ['armil', 'armilBase', 'armilDrawer'],
  );
  zoneAll(
    () => {
      const z = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 2.4), hidden());
      z.position.set(0, 0, 0.7);
      arm.drawerBay.add(z);
      return z;
    },
    'armilDrawer',
    ['armil', 'armilBase'],
    () => state.has('l2_level'),
  );

  // 调色终道的整屏明暗，走游戏时钟
  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };

  // =====================================================================
  //  一、取璇玑
  // =====================================================================
  const l1arm = ctx.l1!.arm;
  input.add(l1arm, {
    views: ['overview', 'top'],
    enabled: () => active() && !state.has('got_xuanji'),
    onClick: () => {
      state.set('got_xuanji');
      ctx.inv.add('xuanji');
      const z0 = l1arm.position.z;
      const s0 = l1arm.scale.x;
      void tween(
        0.6,
        (k) => {
          l1arm.position.z = z0 + k * 0.5;
          l1arm.scale.setScalar(s0 * (1 - k * 0.8));
        },
        ease.in,
      ).then(() => {
        l1arm.scale.setScalar(s0);
        l1arm.position.z = z0;
        ctx.l1!.dormant(true);
      });
      hud.say('三重环，一枚璧——古书管浑仪最里面的这一重叫「璇玑」。', 5);
    },
  });

  // =====================================================================
  //  二、水趺：注水、校平
  // =====================================================================
  const h = [...state.get<number[]>('l2_screws', SCREW_START)];
  const disp = [...h];
  let wet = state.has('l2_water') ? 1 : 0;
  const isLevel = () => h.every((v) => v === HGOAL);

  input.add(arm.base, {
    views: ['armilBase'],
    enabled: () => active() && !state.has('l2_water'),
    onClick: () => {
      if (!ctx.inv.has('dropper')) {
        sfx.deny();
        hud.say('十字槽是干的，两枚朱漆浮标沉在槽底。得有水，才看得出平不平。', 5);
        return;
      }
      if (!ctx.inv.use('dropper')) return;
      state.set('l2_water');
      input.locked = true;
      for (let i = 0; i < 6; i++) sfx.pluck(900 + ((i * 173) % 500), 0.12, 0.15 + i * 0.28);
      void tween(2.4, (k) => (wet = k), ease.inOutSine).then(() => {
        input.locked = false;
        if (isLevel()) void level();
        else hud.say('水沿着十字槽漫开，浮标漂了起来——有一枚一直滑到了槽头。水趺不平。', 6);
      });
    },
  });

  let toldLink = state.has('l2_level');
  let toldGrab = -1e9;
  const turn = (i: number, d: number): boolean => {
    const j = (i + 1) % 4;
    if (h[i] + d < 0 || h[i] + d > HMAX || h[j] + d < 0 || h[j] + d > HMAX) {
      sfx.deny();
      hud.say(h[i] + d < 0 || h[i] + d > HMAX ? '这一柱拧到头了。' : '拧不动——它顺时针方向的下一柱已经到头了。', 3);
      return false;
    }
    h[i] += d;
    h[j] += d;
    sfx.gear(0.7);
    state.set('l2_screws', [...h]);
    if (!toldLink) {
      toldLink = true;
      hud.say('这一柱一动，顺时针方向的下一柱也跟着动——底下有连杆。', 5);
    }
    if (isLevel() && state.has('l2_water')) void level();
    return true;
  };
  arm.screws.forEach((sc, i) => {
    let last = 0;
    let acc = 0;
    const AX = new THREE.Vector3(0, 1, 0);
    const REF = new THREE.Vector3(1, 0, 0);
    // 绕的是旋钮顶面那个高度的圆：视线压得低，按柱脚的高度算会差出半个身位
    const knob = sc.userData.knob as THREE.Object3D;
    input.add(sc, {
      views: ['armilBase'],
      cursor: 'grab',
      enabled: () => active() && !state.has('l2_level'),
      onDragStart: (c) => {
        last = angleAround(c.ray, knob, AX, REF) ?? 0;
        acc = 0;
      },
      onDrag: (c) => {
        const a = angleAround(c.ray, knob, AX, REF);
        if (a === null) return;
        acc += wrapPi(a - last);
        last = a;
        // 每拧过六分之一圈算一格
        while (Math.abs(acc) >= Math.PI / 3) {
          const d = Math.sign(acc);
          acc -= d * (Math.PI / 3);
          if (!turn(i, d)) {
            acc = 0;
            break;
          }
          if (state.has('l2_level')) break;
        }
      },
      onClick: () => {
        if (stage.time - toldGrab > 5) {
          toldGrab = stage.time;
          hud.say('按住螺柱，绕着它拖一圈：逆时针升，顺时针降。', 4);
        }
      },
    });
  });

  // 暗屉里的两样东西
  const tubeItem = buildYuheng(mats);
  tubeItem.position.set(-0.28, -0.085, -0.62);
  tubeItem.rotation.y = 0.16;
  arm.drawer.add(tubeItem);
  const pageItem = ITEMS.page.build(mats);
  pageItem.scale.setScalar(1.25);
  pageItem.rotation.set(-Math.PI / 2, 0, 0.3);
  pageItem.position.set(0.3, -0.175, -1.15);
  arm.drawer.add(pageItem);
  const inDrawer = [tubeItem, pageItem];
  const drawerOpen = () => state.has('l2_level');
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
    input.locked = true;
    sfx.solve();
    await wait(0.9);
    showDrawerItems();
    await rig.go('armilDrawer', 1.5);
    sfx.latch();
    sfx.slide(0.8);
    await tween(0.9, (k) => arm.setDrawer(k), ease.out);
    sfx.clunk(0.7);
    input.locked = false;
    hud.say('水定了，仪正了。中柱里「嗒」的一声——高几的暗屉弹了出来。', 6);
  };

  // =====================================================================
  //  三、璇玑归位、玉衡入位
  // =====================================================================
  // 想知道玩家有没有把玉衡拿到眼前看过那行字
  const examine0 = ctx.inv.examine.bind(ctx.inv);
  ctx.inv.examine = (id: string) => {
    if (id === 'yuheng') state.set('seen_yuheng');
    examine0(id);
  };

  input.add(arm.coreZone, {
    views: ['armilCore'],
    enabled: () => active() && !state.has('l2_tube'),
    onClick: () => {
      if (!state.has('l2_core')) {
        if (!ctx.inv.has('xuanji')) {
          sfx.deny();
          hud.say('浑仪最里面的一重是空的：极轴上只剩两个枢座，像在等一件能转的东西。', 5);
          return;
        }
        if (!state.has('l2_level')) {
          sfx.deny();
          hud.say('整座仪器歪着，枢座也跟着歪。璇玑装上去转不顺——得先把底下的水趺校平。', 6);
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
          : `玉衡穿过璧心。入位前你瞥见管身上刻着一行小字：「${YUHENG_TEXT}」。凑到目盏上望一望。`,
        7,
      );
    },
  });

  // =====================================================================
  //  四、三辰仪：节气环、时辰环
  // =====================================================================
  const steps = { date: state.get<number>('l2_date', DATE_START), hour: state.get<number>('l2_hour', HOUR_START) };
  // 两道环的转角都从金针所在的方位算起
  const theta = () => arm.dateRing.rotation.y + arm.hourRing.rotation.y - 2 * POINTER_AT;
  /** 终章之后，天自己转起来的那部分 */
  let wheel = 0;
  const applyTheta = () => sky.setTheta(theta() + wheel);
  const ringDrag = (ring: THREE.Group, which: 'date' | 'hour', step: number, n: number) => {
    let last = 0;
    let acc = 0;
    let moved = false;
    const AX = new THREE.Vector3(0, 1, 0);
    const REF = new THREE.Vector3(0, 0, 1);
    input.add(ring, {
      views: ['armilCore'],
      cursor: 'grab',
      enabled: () => active() && !state.has('l2_time'),
      onDragStart: (c) => {
        last = angleAround(c.ray, ring, AX, REF) ?? 0;
        acc = ring.rotation.y;
        moved = false;
      },
      onDrag: (c) => {
        const a = angleAround(c.ray, ring, AX, REF);
        if (a === null) return;
        const before = Math.round((acc - POINTER_AT) / step);
        acc += wrapPi(a - last);
        last = a;
        ring.rotation.y = acc;
        moved = true;
        if (Math.round((acc - POINTER_AT) / step) !== before) sfx.tick();
        applyTheta();
      },
      onDragEnd: () => {
        if (!moved) return;
        const to = Math.round((acc - POINTER_AT) / step);
        const from = ring.rotation.y;
        const s = (((-to % n) + n) % n) as number;
        steps[which] = s;
        state.set(`l2_${which}`, s);
        void tween(
          0.16,
          (k) => {
            ring.rotation.y = from + (POINTER_AT + to * step - from) * k;
            applyTheta();
          },
          ease.out,
        ).then(() => {
          ring.rotation.y = POINTER_AT - s * step;
          applyTheta();
          sfx.click();
          if (steps.date === 0 && steps.hour === 0) void timeSet();
        });
      },
    });
  };
  ringDrag(arm.dateRing, 'date', DATE_STEP, 24);
  ringDrag(arm.hourRing, 'hour', HOUR_STEP, 12);
  const timeSet = async () => {
    if (state.has('l2_time')) return;
    state.set('l2_time');
    input.locked = true;
    sfx.solve();
    await wait(0.4);
    sfx.latch();
    const y0 = arm.dateRing.position.y;
    await tween(0.5, (k) => {
      arm.dateRing.position.y = y0 - 0.03 * k;
      arm.hourRing.position.y = y0 - 0.03 * k;
    });
    input.locked = false;
    hud.say('「冬至」与「子」同时停在金针之下，两环一沉，咬住了。窥管里的天，换成了那一夜的天。', 7);
  };

  // =====================================================================
  //  五、窥管
  // =====================================================================
  let sighting = false;
  let phi = state.has('l2_pole') ? PHI : PHI_START;
  let gphi = phi;
  const savedAim = state.get<number[] | null>('l2_aim', null);
  // 游衡时的朝向：sy 绕竖轴（0 = 朝 -Z），sp 俯仰
  let sy = savedAim ? savedAim[0] : north;
  let sp = savedAim ? savedAim[1] : PHI;
  let gsy = sy;
  let gsp = sp;
  const aim = new THREE.Vector3();
  const dirOf = (yaw: number, pitch: number, out: THREE.Vector3) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const _q = new THREE.Quaternion();
  const _v = new THREE.Vector3();
  const _g = new THREE.Vector3();
  /** 把 aim 摆到模型上 */
  const poseAim = () => {
    arm.setPolar(phi);
    if (!state.has('l2_pole')) {
      dirOf(north, phi, aim);
      arm.setAim(0, Math.PI / 2);
      return;
    }
    dirOf(sy, sp, aim);
    arm.axis.updateWorldMatrix(true, false);
    arm.axis.getWorldQuaternion(_q).invert();
    _v.copy(aim).applyQuaternion(_q);
    arm.setAim(Math.atan2(-_v.z, _v.x), Math.asin(clamp(_v.y, -1, 1)));
  };
  /** 客星此刻的方向（世界） */
  const guestDir = (out: THREE.Vector3) => out.copy(sky.guest).applyQuaternion(_q.setFromAxisAngle(sky.pole, theta() + wheel));
  const guestSeen = () => state.has('l2_time') && ctx.lens.amount > 0.5;
  const sep = (a: THREE.Vector3, b: THREE.Vector3) => Math.acos(clamp(a.dot(b), -1, 1));

  const told = { pole: false, free: false, lens: false };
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
  const enterSight = async () => {
    if (sighting || rig.busy || input.locked) return;
    input.locked = true;
    ctx.inv.drop();
    const v = rig.views.get('sight')!;
    v.pitch = Math.asin(clamp(-aim.y, -1, 1));
    v.yaw = Math.atan2(-aim.x, -aim.z);
    void rig.go('sight', 0.75);
    await fadeTo(0, 0.6);
    await wait(0.2);
    sighting = true;
    applySightFov();
    cam.layers.set(SKY_LAYER);
    cam.up.set(0, 1, 0);
    rig.override = (c, _dt, t) => {
      c.position.copy(C);
      // 手持的一点点晃
      _v.copy(aim);
      _v.x += Math.sin(t * 0.7) * 0.0012;
      _v.y += Math.sin(t * 0.53 + 1) * 0.0012;
      c.lookAt(_g.copy(C).add(_v));
    };
    // 圆窗的直径跟着短边走，所以每像素对应的角度也按短边算
    const perPx = () => (2 * Math.tan((SIGHT_FOV * D2R) / 2)) / Math.min(window.innerWidth, window.innerHeight);
    input.grab = {
      move: (dx, dy) => {
        if (!state.has('l2_pole')) {
          gphi = clamp(gphi + dy * perPx(), 6 * D2R, 62 * D2R);
        } else {
          gsy += (dx * perPx()) / Math.max(0.3, Math.cos(gsp));
          gsp = clamp(gsp + dy * perPx(), -3 * D2R, 86 * D2R);
        }
      },
      end: () => release(),
    };
    hud.setSight(true);
    await fadeTo(1, 0.5);
    input.locked = false;
    if (!state.has('l2_pole')) {
      if (!told.pole) hud.say('衡与极轴并在一处：眼下望出去的，就是极轴所指。上下拖动，极轴跟着俯仰。', 6);
      told.pole = true;
    } else if (!told.free) {
      hud.say(ctx.lensOn ? '拖动游衡。镜中，星官的名字与连线自现。' : '拖动游衡。举起透光镜，星官的名字与连线自现。', 5);
      told.free = true;
    }
  };
  const leaveSight = () => {
    if (!sighting) return;
    sighting = false;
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

  /** 松手：看看准星里有没有请进该请的东西 */
  const release = () => {
    if (input.locked) return;
    if (!state.has('l2_pole')) {
      if (Math.abs(gphi - PHI) < 1.7 * D2R) {
        gphi = PHI;
        state.set('l2_pole');
        input.locked = true;
        sfx.latch();
        sfx.bell(440, 0.16, 0.1, 3.5);
        hud.setSight(true, true);
        void wait(1.4).then(() => {
          hud.setSight(sighting, false);
          sy = gsy = north;
          sp = gsp = PHI;
          input.locked = false;
          hud.say('北辰落进了准星——极轴咬住了。销着玉衡的金销退了出去：它可以游动了。', 7);
        });
      }
      return;
    }
    state.set('l2_aim', [gsy, gsp]);
    if (state.has('l2_finale') || !guestSeen()) return;
    guestDir(_g);
    dirOf(gsy, gsp, _v);
    if (sep(_v, _g) < 1.6 * D2R) {
      // 吸过去
      gsp = Math.asin(clamp(_g.y, -1, 1));
      gsy += wrapPi(Math.atan2(-_g.x, -_g.z) - gsy);
      void finale();
    }
  };

  // 点玉衡（或它的目盏）凑上去望
  input.add(arm.tube, {
    views: ['armil'],
    enabled: () => active() && state.has('l2_tube'),
    onClick: () => void enterSight(),
  });
  input.add(arm.core, {
    views: ['armilCore'],
    enabled: () => active() && state.has('l2_tube'),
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
    };
    if (instant) {
      goNight();
      glow = 1;
      wheeling = 1;
      room.setNight(1);
      rig.snap('armilStay');
      hud.setEnded();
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
    await hud.ending(['玉衡所指，是一颗不在任何星图上的星。', '师父在那年冬至的夜半，见过它一次。', '他把那一夜留在了仪里，等一个肯抬头的人。', '案角的漏壶里，「嗒」地落下了第一滴水。'], { title: '玉 衡', stay: '留 在 这 一 夜' });
    void rig.go('armilStay', 3.5);
    input.locked = false;
    hud.setEnded();
  };
  /** 窥管里客星的耀发（终章开头） */
  let flare = 0;

  // =====================================================================
  //  每帧
  // =====================================================================
  stage.onUpdate((dt, t) => {
    // 螺柱、浮标、水面缓缓跟上
    const k = 1 - Math.exp(-dt * 7);
    let moving = false;
    for (let i = 0; i < 4; i++) {
      if (Math.abs(disp[i] - h[i]) > 1e-3) moving = true;
      disp[i] += (h[i] - disp[i]) * k;
    }
    if (moving || wet < 1 || t < 0.5) arm.setLevel(disp, wet);

    if (wheeling > 0) {
      wheel += dt * WHEEL_RATE * wheelSign * wheeling;
      applyTheta();
      // 时辰环跟着天走，璇玑追着那颗星
      arm.hourRing.rotation.y = POINTER_AT - steps.hour * HOUR_STEP + wheel;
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
      const lens = ctx.lens.amount;
      const g = state.has('l2_time') ? lens : 0;
      sky.setSight(true, lens, Math.min(1, g + flare));
      if (flare > 0) sky.setGuest(flare * 1.6);
      if (state.has('l2_pole') && !input.locked) {
        guestDir(_g);
        const near = guestSeen() && sep(aim, _g) < 1.6 * D2R;
        hud.setSight(true, near);
        if (!told.lens && lens < 0.5 && told.free && t - toldAt > 14) {
          told.lens = true;
          hud.say('满天的星都没有名字。举起透光镜试试。', 5);
        }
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
  let toldAt = 0;
  rig.onChange.push((v) => {
    if (v.id === 'sight') toldAt = stage.time;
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

  ctx.startL2 = () => {
    if (started() || input.locked) return;
    input.locked = true;
    void (async () => {
      await fadeTo(0, 1.2);
      state.set('l2_start');
      hud.clearEnded();
      room.setNight(0);
      ctx.l1!.dormant(false);
      begin();
      ctx.inv.refresh();
      rig.snap('armil');
      await wait(0.5);
      await fadeTo(1, 1.6);
      input.locked = false;
      hud.say('星空散去，书斋还是书斋。案旁这座浑仪，你从前只当它是件摆设。', 7);
    })();
  };

  // 读档：各处直接落到该在的样子
  arm.dateRing.rotation.y = POINTER_AT - steps.date * DATE_STEP;
  arm.hourRing.rotation.y = POINTER_AT - steps.hour * HOUR_STEP;
  if (state.has('l2_time')) arm.dateRing.position.y = arm.hourRing.position.y = -0.03;
  arm.setLevel(h, wet);
  arm.setDrawer(state.has('l2_level') ? 1 : 0);
  arm.showCore(state.has('l2_core'));
  arm.showTube(state.has('l2_tube'));
  poseAim();
  if (started()) begin();
  if (state.has('l2_finale')) void finale(true);
}
