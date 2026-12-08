import * as THREE from 'three';
import { angleAround, twistTracker } from '../../engine/interact';
import { clamp, ease, tween, wait, wrapPi } from '../../engine/tween';
import { makePickup } from '../box';
import type { Ctx } from '../ctx';
import { beamMat } from '../finaleFx';
import { buildEwer, buildYuheng, EWER_TIP, ITEMS, YUHENG_TEXT } from '../items';
import { twistGlyph } from '../mats';
import type { Room } from '../room';
import { SKY_LAYER } from '../sky';
import { buildArmillary, JIEQI, POINTER_AT, SCREW_DIR, SCREW_NAME, SHICHEN } from './armillary';

/**
 * 第二关《玉衡》：案旁的浑仪。
 *
 *   璇玑随第一关通关带在手上；想装回去，仪器却是歪的
 *   → 案角的水壶 → 往水趺的十字槽注水 → 拧四角的螺柱校平（一柱一标）→ 暗屉弹开：玉衡、观星簿残页
 *   → 璇玑归位 → 玉衡入位
 *   → 窥管里校极（北辰入准星）→ 定时（正对两环的机位：拖环或点字，金针框有读数）→ 游衡寻星（寻星盘引路，镜中的客星）
 *   → 终章：那一夜的天转起来
 *
 * 谜面全在三处：残页（做法）、玉衡上的刻字（何时何处）、镜中的环与天（怎么对）。
 */

const D2R = Math.PI / 180;
/** 螺柱高度的范围。南北、东西两对各自等高就算平 */
const HMAX = 6;
const SCREW_START = [5, 2, 2, 4];
// 起手的节气在「冬至」这半圈上：黄道环从另外半圈的字上方斜过去
const DATE_START = 20;
const HOUR_START = 5;
const DATE_STEP = (Math.PI * 2) / 24;
const HOUR_STEP = (Math.PI * 2) / 12;
/** 窥管的视野（度） */
const SIGHT_FOV = 26;
const PHI_START = 13 * D2R;

/** 这一关用得着的东西。进关时，上一关用完的信笺之类都清出物品栏 */
const L2_ITEMS = ['lens', 'xuanji', 'ewer', 'yuheng', 'page'];

export function hints2(ctx: Ctx): string[] {
  const s = ctx.state;
  if (s.has('l2_finale')) return [];
  if (!s.has('l2_water')) {
    if (!s.has('got_ewer'))
      return [
        '璇玑就在物品栏里，该装回浑仪正中——可整座仪器是歪的。它的底座叫「水趺」，十字槽的槽沿上刻着四个字。',
        '「注水取平」：槽里得有水，浮标漂起来，才看得出哪一头高。高几的案角上就搁着一把水壶。',
        '单击案角的水壶，把它拿走。',
      ];
    return ['在物品栏选中水壶，单击浑仪的底座凑近，再点十字水槽。'];
  }
  if (!s.has('l2_level')) {
    const h = s.get<number[]>('l2_screws', SCREW_START);
    const todo: string[] = [];
    for (const [a, b] of [
      [0, 2],
      [1, 3],
    ]) {
      const d = h[a] - h[b];
      if (!d) continue;
      const hi = d > 0 ? a : b;
      todo.push(`「${SCREW_NAME[hi]}」位这一头高了 ${Math.abs(d)} 格，把它的螺柱顺时针拧 ${Math.abs(d)} 格`);
    }
    return [
      '十字槽四头各有一根带横把的螺柱、一枚朱漆浮标。按住螺柱，绕着它画圈来拧：顺时针拧低，逆时针拧高。要让四枚浮标都停在槽里的金线上。',
      '浮标总往高的一头跑。哪一枚贴着槽头，就把它旁边那根螺柱顺时针拧低；每根螺柱只管自己这一头，互不牵连。金线亮了就是这一道平了。',
      todo.length ? `照眼下的样子（方位看地平环上的字；拧四分之一圈是一格）：${todo.join('；')}。` : '已经平了。',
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
      `残页说：次定其时。定到哪一天、哪一刻，「已刻于衡身」——玉衡上刻的是「${YUHENG_TEXT}」。`,
      '凑近浑仪的球体，点那两道刻着字的环，镜头会正对着它们：外环是二十四节气，内环是十二时辰。环上跨着一副金针框，框尾有一粒朱砂珠。',
      '拖着环转，或者直接点环上的字：让「冬至」和「子」都落进金针的框里。屏幕上方有读数。',
    ];
  return [
    '再凑到目盏上望，举着镜。残页说：斗杓东指，循柄而下，先大角，后角宿。',
    '屏幕一角的寻星盘上，亮圈是窥管此刻指着的地方。点盘上的「角宿」，窥管就转过去；也可以拖着走，让亮圈顺着虚线从北斗的柄梢、经橙色的大角到角宿。',
    '角宿两星里低的那一颗旁边，镜中有一粒带芒的青白小星，盘上没有它。把它请进准星，松手。',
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

  // ---------- 浑仪案角的水壶 ----------
  // 旧存档里的砚滴就是它
  if (state.has('got_dropper')) state.set('got_ewer');
  if (state.items.includes('dropper')) {
    state.items = state.items.map((i) => (i === 'dropper' ? 'ewer' : i));
    state.save();
  }
  const ewer = buildEwer(mats);
  // 进关机位下的左手案角：空着的一块案面，不会被字幕压住；壶嘴朝着水趺
  ewer.position.set(-2.35, 0, 2.35);
  ewer.rotation.y = 0.55;
  arm.root.add(ewer);
  makePickup(ctx, ewer, 'ewer', { views: ['armil', 'armilBase', 'armilCore', 'armilDrawer'], enabled: started });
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
  rig.add({ id: 'armil', parent: null, target: new THREE.Vector3(C.x, 2.2, C.z), yaw: 0.35, pitch: 0.3, dist: 11.5, yawRange: Infinity, pitchMin: 0.04, pitchMax: 1.25, distMin: 8, distMax: 13.5, label: '浑仪' });
  rig.add({ id: 'armilBase', parent: 'armil', target: new THREE.Vector3(C.x, 0.5, C.z), yaw: north, pitch: 0.42, dist: 7.2, yawRange: Infinity, pitchMin: 0.24, pitchMax: 0.6, distMin: 4.6, distMax: 8.2, label: '水趺' });
  rig.add({ id: 'armilCore', parent: 'armil', target: C.clone(), yaw: north + Math.PI, pitch: 0.5, dist: 7.2, yawRange: Infinity, pitchMin: -0.2, pitchMax: 1.3, distMin: 4.2, distMax: 8.2, label: '璇玑' });
  const drawerAt = arm.drawerBay.getWorldPosition(new THREE.Vector3());
  rig.add({ id: 'armilDrawer', parent: 'armil', target: drawerAt.clone().add(new THREE.Vector3(Math.sin(north) * 0.9, -0.1, Math.cos(north) * 0.9)), yaw: north, pitch: 0.95, dist: 4.4, yawRange: 0.7, pitchMin: 0.55, pitchMax: 1.25, label: '暗屉' });
  // 定时：顺着极轴正对两道环，像看一面表盘。俯仰跟着极轴走（每帧更新）。
  // 不挂机位名：顶上那块地方留给金针读数；镜头略抬，把环让到读数下面
  const timeView = rig.add({ id: 'armilTime', parent: 'armilCore', target: new THREE.Vector3(C.x, C.y + 0.5, C.z), yaw: north + Math.PI, pitch: PHI, dist: 7, yawRange: 0.16, distMin: 5.4, distMax: 7.8 });
  rig.add({ id: 'sight', parent: 'armilCore', target: C.clone(), yaw: 0, pitch: 0, dist: 1.3, yawRange: 0.01, distMin: 1.3, distMax: 1.3, label: '窥管' });
  rig.add({ id: 'armilEnd0', parent: null, target: C.clone(), yaw: 0.2, pitch: 0.34, dist: 7, yawRange: Infinity });
  // 字幕机位：仪器让到画面上半，下半留给字；字幕收了再推近成可环视的常驻机位
  rig.add({ id: 'armilEnd', parent: null, target: new THREE.Vector3(C.x, 0.3, C.z), yaw: 0.3, pitch: 0.02, dist: 18, yawRange: Infinity });
  rig.add({ id: 'armilStay', parent: null, target: new THREE.Vector3(C.x, 2.0, C.z), yaw: 0.3, pitch: 0.06, dist: 14.5, yawRange: Infinity, pitchMin: -0.06, pitchMax: 1.2, distMin: 8, distMax: 17 });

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

  input.addZone(arm.timeZone, 'armilTime', 'armilCore', () => active() && !state.has('l2_time'));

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
  const h = [...state.get<number[]>('l2_screws', SCREW_START)];
  const disp = [...h];
  let wet = state.has('l2_water') ? 1 : 0;
  const isLevel = () => h[0] === h[2] && h[1] === h[3];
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

  input.add(arm.base, {
    views: ['armilBase'],
    enabled: () => active() && !state.has('l2_water'),
    onClick: () => {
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
    },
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
    if (h[i] + d < 0 || h[i] + d > HMAX) {
      sfx.deny();
      hud.say('这一柱拧到头了。', 3);
      return false;
    }
    const before = flat();
    h[i] += d;
    sfx.gear(0.7);
    state.set('l2_screws', [...h]);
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
        if (stage.time - toldGrab > 5) {
          toldGrab = stage.time;
          hud.say(state.has('l2_water') ? '按住螺柱，绕着它画圈来拧：顺时针拧低，逆时针拧高。' : '按住螺柱绕着画圈，能把它拧动。可槽里没有水，看不出平不平。', 4);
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
          hud.say('整座仪器歪着，枢座也跟着歪，璇玑放不稳。得先把底座校平——底座的槽沿上刻着四个字：「注水取平」。', 7);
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
  const mod = (v: number, n: number) => ((v % n) + n) % n;
  /** 金针框里此刻是第几格 */
  const under = (ring: THREE.Group, step: number, n: number) => mod(Math.round((POINTER_AT - ring.rotation.y) / step), n);
  /** 把第 s 格送到金针框里（走近的那一边） */
  const setRing = async (ring: THREE.Group, which: 'date' | 'hour', step: number, n: number, s: number) => {
    const from = ring.rotation.y;
    const d = wrapPi(POINTER_AT - s * step - from);
    if (Math.abs(d) > 1e-3) {
      input.locked = true;
      let last = 0;
      await tween(
        clamp(Math.abs(d) * 0.45, 0.25, 0.9),
        (k) => {
          ring.rotation.y = from + d * k;
          const at = Math.round((d * k) / step);
          if (at !== last) sfx.tick();
          last = at;
          applyTheta();
        },
        ease.inOutSine,
      );
      input.locked = false;
    }
    ring.rotation.y = POINTER_AT - s * step;
    applyTheta();
    steps[which] = s;
    state.set(`l2_${which}`, s);
    sfx.click();
    if (steps.date === 0 && steps.hour === 0) void timeSet();
  };
  const ringDrag = (ring: THREE.Group, which: 'date' | 'hour', step: number, n: number) => {
    let last = 0;
    let acc = 0;
    let moved = false;
    const AX = new THREE.Vector3(0, 1, 0);
    const REF = new THREE.Vector3(0, 0, 1);
    input.add(ring, {
      views: ['armilTime'],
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
        if (moved) void setRing(ring, which, step, n, under(ring, step, n));
      },
      // 点环上的哪个字，就把哪个字送到金针框里
      onClick: (c) => {
        const a = angleAround(c.ray, ring, AX, REF);
        if (a === null) return;
        void setRing(ring, which, step, n, mod(Math.round((a - ring.rotation.y) / step), n));
      },
    });
  };
  ringDrag(arm.dateRing, 'date', DATE_STEP, 24);
  ringDrag(arm.hourRing, 'hour', HOUR_STEP, 12);
  const TIME_HOW = '金针框着两道环：外一道是二十四节气，里一道是十二时辰。拖着环转，或者直接点环上的字——把玉衡所刻的那一夜，送进金针的框里。';
  rig.onChange.push((v) => {
    if (v.id !== 'armilTime' || told.time || !active() || state.has('l2_time')) return;
    told.time = true;
    hud.say(TIME_HOW, 8);
  });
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
    hud.say('「冬至」与「子」同时落进金针的框里，两环一沉，咬住了。窥管里的天，换成了那一夜的天——再凑到玉衡的目盏上望一望。', 8);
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
  /** 客星进了准星多近算请到了 */
  const SNAP = 2.2 * D2R;

  // ---------- 寻星盘：窥管视角角上的一张小天图（横屏左下，竖屏左上） ----------
  // 从天顶往下看的整片天：北在上，亮圈是窥管此刻所指。客星不在盘上——「诸图不载」
  const chart = hud.finder();
  const g2 = chart.getContext('2d')!;
  const KEY = new Set(['北斗', '北辰', '大角', '角']);
  const fq = new THREE.Quaternion();
  const fv = new THREE.Vector3();
  const nx = -Math.sin(north);
  const nz = -Math.cos(north);
  const FR = 152;
  /** 天上的一个方向 → 盘上的点 */
  const plot = (v: THREE.Vector3): [number, number, number] => {
    const alt = Math.asin(clamp(v.y, -1, 1));
    const r = (1 - alt / (Math.PI / 2)) * FR;
    const hyp = Math.hypot(v.x, v.z) || 1;
    // 盘面的「上」是北；右手边是 (−nz, nx)
    return [200 + (r * (v.x * -nz + v.z * nx)) / hyp, 200 - (r * (v.x * nx + v.z * nz)) / hyp, alt];
  };
  const drawFinder = () => {
    g2.clearRect(0, 0, 400, 400);
    g2.fillStyle = 'rgba(8, 10, 18, 0.86)';
    g2.beginPath();
    g2.arc(200, 200, 196, 0, Math.PI * 2);
    g2.fill();
    g2.strokeStyle = 'rgba(214, 170, 92, 0.75)';
    g2.lineWidth = 3;
    g2.stroke();
    g2.lineWidth = 1.5;
    g2.strokeStyle = 'rgba(214, 170, 92, 0.4)';
    g2.beginPath();
    g2.arc(200, 200, FR, 0, Math.PI * 2);
    g2.stroke();
    g2.strokeStyle = 'rgba(214, 170, 92, 0.13)';
    for (const k of [1 / 3, 2 / 3]) {
      g2.beginPath();
      g2.arc(200, 200, FR * k, 0, Math.PI * 2);
      g2.stroke();
    }
    g2.font = '600 26px "Noto Serif SC", "Songti SC", serif';
    g2.textAlign = 'center';
    g2.textBaseline = 'middle';
    g2.fillStyle = 'rgba(233, 201, 138, 0.9)';
    g2.fillText('北', 200, 26);
    g2.fillText('南', 200, 376);
    g2.fillText('东', 26, 201);
    g2.fillText('西', 374, 201);

    g2.save();
    g2.beginPath();
    g2.arc(200, 200, FR + 1, 0, Math.PI * 2);
    g2.clip();
    fq.setFromAxisAngle(sky.pole, theta() + wheel);
    const at = new Map<string, [number, number, number][]>();
    for (const f of sky.figures) {
      const key = !!f.name && KEY.has(f.name);
      const pts = f.stars.map((p) => plot(fv.copy(p).applyQuaternion(fq)));
      if (f.name) at.set(f.name, pts);
      if (key) {
        g2.strokeStyle = 'rgba(170, 222, 255, 0.95)';
        g2.lineWidth = 3;
        for (const l of f.links) {
          g2.beginPath();
          l.forEach((i, j) => (j ? g2.lineTo(pts[i][0], pts[i][1]) : g2.moveTo(pts[i][0], pts[i][1])));
          g2.stroke();
        }
      }
      // 别的星官只留几粒淡淡的点：盘上要一眼找得到的只有北斗、北辰、大角、角宿
      g2.fillStyle = f.name === '大角' ? '#ffb060' : f.name === '北辰' ? '#ffe7b0' : key ? '#e2f3ff' : 'rgba(170, 205, 240, 0.32)';
      for (const [x, y] of pts) {
        g2.beginPath();
        g2.arc(x, y, key ? (f.stars.length === 1 ? 7 : 4.6) : 1.8, 0, Math.PI * 2);
        g2.fill();
      }
    }
    // 引路的虚线：柄梢 → 大角 → 角宿
    const dip = at.get('北斗');
    const arc = at.get('大角');
    const jiao = at.get('角');
    if (state.has('l2_time') && dip && arc && jiao) {
      g2.strokeStyle = 'rgba(255, 217, 160, 0.85)';
      g2.lineWidth = 2.6;
      g2.setLineDash([8, 8]);
      g2.beginPath();
      g2.moveTo(dip[6][0], dip[6][1]);
      g2.quadraticCurveTo(arc[0][0], arc[0][1], jiao[0][0], jiao[0][1]);
      g2.stroke();
      g2.setLineDash([]);
    }
    g2.restore();
    // 名字
    // 名字：写在星官朝盘心的一侧（盘沿留给方位字），描一道暗边压住底下的线
    // 盘在小屏上显示得小，字就画大一点
    const fs = Math.round(28 * clamp(250 / (chart.clientWidth || 250), 1, 1.2));
    g2.font = `600 ${fs}px "Noto Serif SC", "Songti SC", serif`;
    g2.lineWidth = 6;
    g2.strokeStyle = 'rgba(8, 10, 18, 0.9)';
    g2.fillStyle = '#f1dfb4';
    for (const name of KEY) {
      const pts = at.get(name);
      if (!pts || pts.every((q) => q[2] < 0)) continue;
      const cx = pts.reduce((a2, q) => a2 + q[0], 0) / pts.length;
      const cy = pts.reduce((a2, q) => a2 + q[1], 0) / pts.length;
      const d = Math.hypot(cx - 200, cy - 200) || 1;
      const off = name === '北斗' ? 52 : 34;
      // 北辰的名字写在外侧：里侧是北斗
      const sgn = name === '北辰' ? 1 : -1;
      const text = name === '角' ? '角宿' : name;
      const tx = clamp(cx + (sgn * (cx - 200) * off) / d, 64, 336);
      const ty = clamp(cy + (sgn * (cy - 200) * off) / d, 64, 336);
      g2.strokeText(text, tx, ty);
      g2.fillText(text, tx, ty);
    }
    // 亮圈：窥管所指（圈的大小就是圆窗里看得到的那一片）
    const [ax, ay] = plot(aim);
    const fr = (SIGHT_FOV / 2 / 90) * FR;
    g2.strokeStyle = '#ffe08a';
    g2.shadowColor = 'rgba(255, 210, 120, 0.9)';
    g2.shadowBlur = 10;
    g2.lineWidth = 3;
    g2.beginPath();
    g2.arc(ax, ay, fr, 0, Math.PI * 2);
    g2.stroke();
    g2.shadowBlur = 0;
    g2.fillStyle = '#ffe08a';
    g2.beginPath();
    g2.arc(ax, ay, 2.6, 0, Math.PI * 2);
    g2.fill();
  };

  // 点寻星盘上的哪儿，窥管就转到哪儿：从北辰到角宿隔着一百多度，全靠拖要拖好几屏
  let slewing = false;
  chart.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (!sighting || slewing || input.locked || !state.has('l2_pole') || state.has('l2_finale')) return;
    const b = chart.getBoundingClientRect();
    const u = ((e.clientX - b.left) / b.width) * 400 - 200;
    const v = ((e.clientY - b.top) / b.height) * 400 - 200;
    const r = Math.hypot(u, v);
    if (r > FR + 26 || r < 1e-3) return;
    // plot() 反过来：盘面右手边是 (−nz, nx)，上是北
    const hx = (u * -nz - v * nx) / r;
    const hz = (u * nx - v * nz) / r;
    const y0 = gsy;
    const p0 = gsp;
    const dy = wrapPi(Math.atan2(-hx, -hz) - y0);
    const p1 = clamp((1 - Math.min(r, FR) / FR) * (Math.PI / 2), 2 * D2R, 86 * D2R);
    slewing = true;
    sfx.tick();
    void tween(
      0.9,
      (k) => {
        gsy = y0 + dy * k;
        gsp = p0 + (p1 - p0) * k;
      },
      ease.inOutSine,
    ).then(() => {
      slewing = false;
      state.set('l2_aim', [gsy, gsp]);
    });
  });

  const told = { pole: false, free: false, lens: false, time: false };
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
        if (slewing) return;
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
    } else if (!state.has('l2_time')) {
      hud.say('窥管里还是今夜的天。玉衡所刻的那一夜还没定——退出去，点球上那两道刻着节气、时辰的环。', 7);
    } else if (!told.free) {
      hud.say(ctx.lensOn ? '拖动游衡。寻星盘上的亮圈是窥管所指，点盘面就转过去。' : '拖动游衡。寻星盘上的亮圈是窥管所指，点盘面就转过去。举起透光镜，星名与连线自现。', 7);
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
        void wait(1.4).then(async () => {
          hud.setSight(sighting, false);
          sy = gsy = north;
          sp = gsp = PHI;
          if (state.has('l2_time')) {
            input.locked = false;
            hud.say('北辰落进了准星——极轴咬住了。销着玉衡的金销退了出去：它可以游动了。', 7);
            return;
          }
          // 下一步是定时：直接把人带到两道环跟前
          told.time = true;
          hud.say('北辰落进了准星——极轴咬住了，玉衡可以游动了。可窥管里还是今夜的天：残页说，「次定其时」。', 6);
          await rig.go('armilTime', 1.6);
          input.locked = false;
          await wait(4);
          if (rig.current.id === 'armilTime' && !state.has('l2_time')) hud.say(TIME_HOW, 8);
        });
      }
      return;
    }
    state.set('l2_aim', [gsy, gsp]);
    if (state.has('l2_finale') || !guestSeen()) return;
    guestDir(_g);
    dirOf(gsy, gsp, _v);
    if (sep(_v, _g) < SNAP) {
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
    const pick = await hud.ending(['玉衡所指，是一颗不在任何星图上的星。', '师父在那年冬至的夜半，见过它一次。', '他把那一夜留在了仪里，等一个肯抬头的人。', '案角的漏壶里，「嗒」地落下了第一滴水。'], { title: '玉 衡', stay: '留 在 这 一 夜', next: '第 三 关 · 漏 刻' });
    void rig.go('armilStay', 3.5);
    input.locked = false;
    hud.setEnded(nextLevel);
    if (pick === 'next') ctx.startL3?.();
  };
  const nextLevel = { label: '第三关 · 漏刻 ›', go: () => ctx.startL3?.() };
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
    // 旋钮跟手：整格的角度 + 手里还没拧满一格的余角；松手后余角弹回去
    let spinning = false;
    for (let i = 0; i < 4; i++) {
      if (grabbed !== i && spin[i]) spin[i] = Math.abs(spin[i]) < 0.01 ? 0 : spin[i] * Math.exp(-dt * 12);
      const r = disp[i] * QUARTER + spin[i];
      if (Math.abs(r - rot[i]) > 1e-4) spinning = true;
      rot[i] = r;
    }
    if (moving || spinning || wet < 1 || t < 0.5) arm.setLevel(disp, wet, rot);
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
        date: JIEQI[under(arm.dateRing, DATE_STEP, 24)],
        hour: SHICHEN[under(arm.hourRing, HOUR_STEP, 12)],
        ok: state.has('l2_time'),
        want: state.has('l2_tube') || state.has('seen_yuheng') ? YUHENG_TEXT : undefined,
      });
    } else if (dialShown) hud.setDial(null);
    dialShown = dialOn;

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
      if (++finderTick % 2 === 0) drawFinder();
      const lens = ctx.lens.amount;
      const g = state.has('l2_time') ? lens : 0;
      sky.setSight(true, lens, Math.min(1, g + flare));
      if (flare > 0) sky.setGuest(flare * 1.6);
      if (state.has('l2_pole') && !input.locked) {
        guestDir(_g);
        const near = guestSeen() && sep(aim, _g) < SNAP;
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
  let dialShown = false;
  let finderTick = 0;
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
  arm.dateRing.rotation.y = POINTER_AT - steps.date * DATE_STEP;
  arm.hourRing.rotation.y = POINTER_AT - steps.hour * HOUR_STEP;
  if (state.has('l2_time')) arm.dateRing.position.y = arm.hourRing.position.y = -0.03;
  for (let i = 0; i < 4; i++) rot[i] = h[i] * QUARTER;
  arm.setLevel(h, wet, rot);
  arm.setDrawer(state.has('l2_level') ? 1 : 0);
  arm.showCore(state.has('l2_core'));
  arm.showTube(state.has('l2_tube'));
  poseAim();
  if (started()) {
    begin();
    // 后面的关卡已经接手了物品栏，就别再按这一关的清单筛了（否则读档会把后面关卡手里的东西筛掉）
    if (!state.has('l3_start')) carry();
    // 旧存档可能停在「按新规则已经平了」的样子：直接算校平
    if (wet && isLevel() && !state.has('l2_level')) {
      state.set('l2_level');
      showDrawerItems();
      arm.setDrawer(1);
    }
  }
  // 第三关已经开始：浑仪只是案旁一件安静的陈设
  if (state.has('l2_finale') && !state.has('l3_start')) void finale(true);
}
