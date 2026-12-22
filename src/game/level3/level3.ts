import { passage } from '../passage';
import * as THREE from 'three';
import { clamp, ease, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { box, canvasTex, FONT_SEAL, hitMat } from '../mats';
import type { Room } from '../room';
import { GUA_START, guaOpens, hintsL3, L3_FLAG, L3_ITEM, L3_SAVE, POT_START, SYNC_START, sceneFromFlags } from './logic';
import type { L3Env } from './env3';
import { setupPots } from './pots3';
import { setupSync } from './sync3';
import { setupXiaoxi } from './xiaoxi3';
import { setupDate } from './date3';
import { setupBook } from './book3';
import { setupFinale } from './finale3';
import { buildFuxiScreen, buildXiaoyang, columnCanvas, DRUM_READ, TANK } from './xiaoyang';
import { buildL3Table, L3_TABLE, onTable } from './station3';

/**
 * 第三关《水运》：案角的水运仪象台小样（设计见 docs/levels/L3/DESIGN.md，纯逻辑在 ./logic.ts）。
 *
 * G3 垂直切片：小样整体、天池闸卦轮（第一个机关）、镜照楹柱的《冬至吟》、案头「庖羲画卦」砚屏做到成品；
 * 平水、对时、卦牌、时牌、日录、结局只有形，G4 接上。
 */

/** 小样、砚屏、钞本在第三关自己的条案上（station3.ts）；数是旧布局（书案右前角）的，onTable 整套平移过去 */
const XY_POS = onTable(6.35, 0, 2.55);
const XY_YAW = -0.32;
const FUXI_POS = onTable(3.05, 0, 4.55);
const FUXI_YAW = 0.12;
const BOOK_POS = onTable(1.75, 0, 4.75);
/** 这一关带进来的东西 */
const L3_KEEP = ['lens'];

/** 楹柱上镜下才显的《冬至吟》：右柱上半首、左柱下半首（对联的读法，右起） */
const POEM_R = '冬至子之半天心无改移一阳初动处万物未生时';
const POEM_L = '玄酒味方淡大音声正希此言如不信更请问庖羲';
const POEM_NOTE = {
  title: '冬至吟',
  // 整首都是镜下才显的字：包成隐墨（⟦⟧），举着镜读是亮的。普通字在镜下是压暗的，以前整首诗反而最暗
  body: '⟦冬至子之半，天心无改移。⟧\n⟦一阳初动处，万物未生时。⟧\n⟦玄酒味方淡，大音声正希。⟧\n⟦此言如不信，更请问庖羲。⟧',
  sign: '邵雍',
};

export function hints3(ctx: Ctx): string[] {
  return hintsL3(f => ctx.state.has(f), ctx.rig.current.id, {
    water: ctx.state.get(L3_SAVE.pots, POT_START),
    wheels: ctx.state.get(L3_SAVE.sync, SYNC_START),
  });
}

function columnTex(text: string): THREE.CanvasTexture {
  const chars = [...text];
  const cell = 128;
  const c = document.createElement('canvas');
  c.width = cell;
  c.height = cell * chars.length;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.font = `600 ${cell * 0.8}px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  chars.forEach((ch, i) => g.fillText(ch, cell / 2, cell * (i + 0.52)));
  return canvasTex(c);
}

export function buildLevel3(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, mats, inv } = ctx;
  const scene = stage.scene;
  const has = (f: string) => state.has(f);
  const started = () => has(L3_FLAG.start);
  const active = () => started() && !has(L3_FLAG.finale);

  // =====================================================================
  //  器物
  // =====================================================================
  const table3 = buildL3Table(ctx);
  // 条案左后角一支烛：暖烛冷月（ART），也让条案一眼看得出是另一处
  const candle3 = room.addCandle(L3_TABLE.x - 4.6, L3_TABLE.z - 2.3, 1.9, 26);
  const xy = buildXiaoyang(ctx);
  xy.root.position.copy(XY_POS);
  xy.root.rotation.y = XY_YAW;
  scene.add(xy.root);
  xy.root.updateWorldMatrix(true, true);
  const W = (v: THREE.Vector3) => xy.root.localToWorld(v.clone());

  const fuxi = buildFuxiScreen(ctx);
  fuxi.root.position.copy(FUXI_POS);
  fuxi.root.rotation.y = FUXI_YAW;
  scene.add(fuxi.root);
  fuxi.root.updateWorldMatrix(true, true);

  // 钞本：一册线装书，靛蓝书衣、右边四眼钉线（书脊在右）、左上一条题签「历日钞」
  const book = new THREE.Group();
  {
    const W0 = 0.9, D0 = 1.25;
    // 书衣：布纹靛蓝，边角磨得发浅
    const clothC = document.createElement('canvas');
    clothC.width = clothC.height = 256;
    {
      const g = clothC.getContext('2d')!;
      g.fillStyle = '#1d2738';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 256; i += 2) {
        g.fillStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.03})`;
        g.fillRect(0, i, 256, 1);
        g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.05})`;
        g.fillRect(i, 0, 1, 256);
      }
      const r = g.createRadialGradient(128, 128, 60, 128, 128, 190);
      r.addColorStop(0, 'rgba(0,0,0,0)');
      r.addColorStop(1, 'rgba(120,130,150,0.22)');
      g.fillStyle = r;
      g.fillRect(0, 0, 256, 256);
    }
    const cloth = new THREE.MeshStandardMaterial({ map: canvasTex(clothC), roughness: 0.92 });
    const coverB = box(W0, 0.018, D0, cloth, 0.006);
    coverB.position.y = 0.009;
    const coverT = box(W0, 0.018, D0, cloth, 0.006);
    coverT.position.y = 0.111;
    book.add(coverB, coverT);
    // 书口：一叠竹纸，侧面一道道纸边
    const edgeC = document.createElement('canvas');
    edgeC.width = 64;
    edgeC.height = 128;
    {
      const g = edgeC.getContext('2d')!;
      g.fillStyle = '#d9c9a4';
      g.fillRect(0, 0, 64, 128);
      for (let y = 0; y < 128; y += 3) {
        g.fillStyle = `rgba(90,70,40,${0.12 + Math.random() * 0.15})`;
        g.fillRect(0, y, 64, 1);
      }
    }
    const edgeTex = canvasTex(edgeC);
    edgeTex.wrapS = edgeTex.wrapT = THREE.RepeatWrapping;
    const pages = box(W0 - 0.03, 0.084, D0 - 0.03, new THREE.MeshStandardMaterial({ map: edgeTex, roughness: 0.95 }), 0.003);
    pages.position.set(-0.012, 0.06, 0);
    book.add(pages);
    // 题签：白纸条，墨书「历日钞」
    const label = box(0.17, 0.003, 0.66, mats.paper);
    label.position.set(-0.3, 0.1215, -0.16);
    book.add(label);
    const title = new THREE.Mesh(
      new THREE.PlaneGeometry(0.12, 0.36),
      new THREE.MeshStandardMaterial({ map: canvasTex(columnCanvas('历日钞', 128, FONT_SEAL, '#222')), transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    title.rotation.x = -Math.PI / 2;
    title.position.set(-0.3, 0.1235, -0.16);
    book.add(title);
    // 四眼钉线：每一眼一道白丝线绕过书脊，外加上下两角的包角线
    const silk = new THREE.MeshStandardMaterial({ color: 0xe4dac4, roughness: 0.8 });
    const spineX = W0 / 2 - 0.07;
    for (const z of [-0.47, -0.16, 0.16, 0.47]) {
      const top = box(0.1, 0.004, 0.016, silk);
      top.position.set(spineX + 0.02, 0.1215, z);
      const bot = top.clone();
      bot.position.y = -0.001;
      const side = box(0.004, 0.124, 0.016, silk);
      side.position.set(W0 / 2 + 0.001, 0.06, z);
      book.add(top, bot, side);
    }
    for (const z of [-D0 / 2 + 0.03, D0 / 2 - 0.03]) {
      const t = box(0.006, 0.004, 0.06, silk);
      t.position.set(W0 / 2 - 0.01, 0.1215, z);
      book.add(t);
    }
    book.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = (o as THREE.Mesh).receiveShadow = true;
    });
  }
  book.position.copy(BOOK_POS);
  book.rotation.y = 0.35;
  scene.add(book);
  const bookHit = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 1.5), hitMat());
  bookHit.position.y = 0.2;
  book.add(bookHit);

  // 小样自己的补光：主光照不到案右角（ART：不压全场的光，给它一盏局部灯）
  const lamp = new THREE.SpotLight(0xffc890, 0, 22, 0.42, 0.7, 1.6);
  lamp.position.copy(W(new THREE.Vector3(1.5, 8.5, 6.5)));
  lamp.target.position.copy(W(new THREE.Vector3(0.3, 2.0, 0)));
  lamp.visible = false;
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.02;
  scene.add(lamp, lamp.target);
  // 天池那一角从背后打一道冷边（月光）
  const rim = new THREE.SpotLight(0x9fb8ff, 0, 16, 0.5, 0.8, 1.6);
  rim.visible = false;
  rim.position.copy(W(new THREE.Vector3(-1.5, 7.5, -5.5)));
  rim.target.position.copy(W(new THREE.Vector3(1.4, 3.6, -0.8)));
  scene.add(rim, rim.target);

  // =====================================================================
  //  机位
  // =====================================================================
  const deskView = rig.add({ id: 'desk3', parent: null, target: onTable(4.1, 1.9, 2.4), yaw: 0.34, pitch: 0.36, dist: 15.5, yawRange: Infinity, pitchMin: 0.12, pitchMax: 1.2, distMin: 8.5, distMax: 19 });
  rig.add({ id: 'xy', parent: 'desk3', target: W(xy.at.whole), yaw: XY_YAW + 0.2, pitch: 0.2, dist: 9.6, yawRange: 0.8, pitchMin: 0.02, pitchMax: 0.8, distMin: 5, distMax: 11, label: '水运仪象台' });
  rig.add({ id: 'water', parent: 'xy', target: W(xy.at.water), yaw: XY_YAW + 0.16, pitch: 0.52, dist: 4.9, yawRange: 0.6, pitchMin: 0.05, pitchMax: 0.9, distMin: 2.6, distMax: 6, label: '水路' });
  rig.add({ id: 'gate', parent: 'water', target: W(xy.at.gate), yaw: XY_YAW + 0.04, pitch: 0.06, dist: 2.3, yawRange: 0.45, pitchMin: -0.15, pitchMax: 0.5, distMin: 1.4, distMax: 3, label: '天池闸' });
  // 俯角 1.32：原来 0.88，池底靠外那一排四块牌被天池的前沿挡住，只数得出八块；1.12 还压着半排（冷玩 2026-12-12 #15，浏览器里看过）
  rig.add({ id: 'tianchi', parent: 'water', target: W(xy.at.tank).add(new THREE.Vector3(-0.25, 0.08, -0.05)), yaw: XY_YAW + 0.14, pitch: 1.32, dist: 2.4, yawRange: 0.5, pitchMin: 0.55, pitchMax: 1.3, distMin: 1.6, distMax: 3.2, label: '天池' });
  rig.add({ id: 'esc', parent: 'xy', target: W(xy.at.esc), yaw: XY_YAW + 0.22, pitch: 0.14, dist: 5.2, yawRange: 0.6, pitchMin: -0.05, pitchMax: 0.8, distMin: 2.8, distMax: 6.5, label: '枢轮天衡' });
  rig.add({ id: 'ge', parent: 'xy', target: W(xy.at.ge), yaw: XY_YAW + 0.02, pitch: 0.1, dist: 4.6, yawRange: 0.6, pitchMin: -0.05, pitchMax: 0.8, distMin: 2.4, distMax: 6, label: '木阁' });
  const fuxiAt = fuxi.root.localToWorld(fuxi.face.clone());
  rig.add({ id: 'fuxi', parent: 'desk3', target: fuxiAt, yaw: FUXI_YAW, pitch: 0.12, dist: 3.1, yawRange: 0.5, pitchMin: -0.05, pitchMax: 0.6, distMin: 2, distMax: 4.2, label: '庖羲画卦' });

  // 竖屏装不下横着的一张案：退远一点、抬高一点。小样上横向铺开的几个机位也退远（竖屏的横向视角只有横屏的三分之一）
  const WIDE: Record<string, number> = { xy: 1.3, water: 1.35, gate: 1.15, tianchi: 1.15, pots: 1.45, esc: 1.5, ge: 1.15, fuxi: 1.25 };
  const wideBase = new Map<string, { dist: number; distMax: number }>();
  let portrait: boolean | null = null;
  const fitDesk = () => {
    const p = window.innerWidth / window.innerHeight < 0.85;
    if (p === portrait) return;
    portrait = p;
    deskView.target.copy(onTable(p ? 5.2 : 4.1, p ? 1.6 : 1.9, 2.4));
    deskView.yaw = p ? 0.5 : 0.34;
    deskView.pitch = p ? 0.5 : 0.36;
    deskView.dist = p ? 19 : 15.5;
    deskView.distMax = p ? 23 : 19;
    for (const [id, k] of Object.entries(WIDE)) {
      const v = rig.views.get(id);
      if (!v) continue;
      if (!wideBase.has(id)) wideBase.set(id, { dist: v.dist, distMax: v.distMax ?? v.dist * 1.15 });
      const b = wideBase.get(id)!;
      v.dist = p ? b.dist * k : b.dist;
      v.distMax = p ? b.distMax * k : b.distMax;
    }
  };

  input.addZone(xy.zone, 'xy', 'desk3', started);
  input.addZone(xy.zoneWater, 'water', 'xy', started);
  input.addZone(xy.zoneEsc, 'esc', 'xy', started);
  input.addZone(xy.zoneGe, 'ge', 'xy', started);
  {
    const z = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 0.6), new THREE.MeshBasicMaterial());
    z.position.copy(xy.at.gate);
    xy.root.add(z);
    input.addZone(z, 'gate', 'water', started);
    const tz = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.9), new THREE.MeshBasicMaterial());
    tz.position.copy(xy.at.tank).add(new THREE.Vector3(0, 0.15, 0));
    xy.root.add(tz);
    input.addZone(tz, 'tianchi', 'water', () => started() && has(L3_FLAG.gua));
    const f = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.7, 0.8), new THREE.MeshBasicMaterial());
    f.position.set(0, 0.8, 0);
    fuxi.root.add(f);
    input.addZone(f, 'fuxi', 'desk3', started);
  }


  // =====================================================================
  //  一、天池闸：两只卦轮、闸钮
  // =====================================================================
  const gua = (state.get<number[]>(L3_SAVE.gua, [...GUA_START]) ?? [...GUA_START]).slice(0, 2);
  /** 每只卦轮转过的格数（不取模，好让动画一直往一个方向走） */
  const spin = [gua[0], gua[1]];
  const shown = [gua[0], gua[1]];
  let gateBusy = false;
  const told = { knob: 0, deny: 0, poem: false, lensHint: false };

  const turn = (i: 0 | 1, d: number) => {
    if (!active() || has(L3_FLAG.gua) || gateBusy) return;
    spin[i] += d;
    gua[i] = (((gua[i] + d) % 8) + 8) % 8;
    state.set(L3_SAVE.gua, gua.slice());
    sfx.tick(0.9);
  };
  xy.drumHits.forEach((hit, i) => {
    let acc = 0;
    input.add(hit, {
      views: ['gate'],
      cursor: 'ns-resize',
      enabled: () => active() && !has(L3_FLAG.gua) && !gateBusy,
      onDragStart: () => (acc = 0),
      onDrag: (c) => {
        // 往下拖：上面那一面转下来（DRUM_READ = -1 时上面是前一个卦名）
        acc += c.dy;
        while (acc > 34) {
          acc -= 34;
          turn(i as 0 | 1, DRUM_READ);
        }
        while (acc < -34) {
          acc += 34;
          turn(i as 0 | 1, -DRUM_READ);
        }
      },
      onClick: (c) => {
        // 点卦轮的上半：上面那一面转下来；点下半：下面那一面转上来
        const centre = xy.drums[i].getWorldPosition(new THREE.Vector3());
        turn(i as 0 | 1, c.point.y >= centre.y ? DRUM_READ : -DRUM_READ);
      },
    });
  });

  // 闸钮静止时的深度（它挂在闸箱 house 里，z 是相对闸箱的，不是 0）。按下、顶住都以它为准
  const knobZ = xy.knob.position.z;
  const openGate = async (instant = false) => {
    gateBusy = true;
    if (instant) {
      xy.knob.position.z = knobZ - 0.035;
      xy.setGate(1);
      xy.setTank(0);
      xy.setStream(0);
      xy.setPots(state.get<number[]>(L3_SAVE.pots, [...POT_START]));
      xy.tiles.visible = !has(L3_FLAG.tiles);
      gateBusy = false;
      return;
    }
    input.locked = true;
    // 钮按到底，「咔」——闸板提起
    await tween(0.18, (k) => (xy.knob.position.z = knobZ - 0.035 * k), ease.in);
    sfx.latch();
    state.set(L3_FLAG.gua);
    state.set(L3_SAVE.pots, [...POT_START]);
    // 按对了当场说一句：原来整段字幕要等水注满（五秒多）才出，中间只有画面（STATUS 已知问题）
    hud.say('「咔」——闸钮按到了底。上坤下震，地雷复。', 5);
    await wait(0.25);
    sfx.slide(0.8);
    await tween(0.8, (k) => xy.setGate(k), ease.inOut);
    // 水落下来：天池见底，三壶一级一级注满到开局的样子
    void rig.go('tianchi', 1.8);
    xy.setStream(1);
    sfx.rumble(3.2);
    for (let i = 0; i < 6; i++) sfx.pluck(620 + ((i * 173) % 300), 0.08, 0.3 + i * 0.45);
    const target = [...POT_START];
    // 牌从这会儿起就在池底：水面落下去才露出来（原来等水放完才突然冒出来）。闸开以前照旧看不见（诚实条件 2）
    xy.tiles.visible = true;
    await tween(
      3.4,
      (k) => {
        xy.setTank(1 - k);
        // 日壶先满，再往下溢：月、星各晚一点
        xy.setPots(target.map((v, i) => v * clamp(k * 1.6 - i * 0.3, 0, 1)));
      },
      ease.inOut,
    );
    xy.setTank(0);
    await tween(0.6, (k) => xy.setStream(1 - k));
    xy.tiles.visible = true;
    sfx.solve();
    await wait(0.4);
    input.locked = false;
    gateBusy = false;
    hud.say('闸板提起，天池的水哗地落下去，注进日、月、星三壶。池底露出十二块小牌。', 8);
  };

  input.add(xy.knobHit, {
    views: ['gate'],
    enabled: () => active() && !has(L3_FLAG.gua) && !gateBusy,
    onClick: () => {
      if (guaOpens(gua)) return void openGate();
      // 按不下去：钮下去半分就顶住，弹回来；不说差在哪只轮
      sfx.deny();
      void tween(0.32, (k) => (xy.knob.position.z = knobZ - 0.012 * Math.sin(k * Math.PI)));
      told.deny++;
      if (told.deny === 1) hud.say('闸钮按下去半分就顶住了。两只卦轮上的字，合起来不对。', 5);
      else if (stage.time - told.knob > 8) hud.say('闸钮顶住了。', 2.5);
      told.knob = stage.time;
    },
  });

  // 闸开以前点天池：回一句（原来点了没反应）。点区只罩天池靠外的大半边，不压到闸箱那边「天池闸」的凑近范围
  {
    const tankHit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.7), hitMat());
    tankHit.position.set(TANK.x + 0.14, (TANK.y0 + TANK.y1) / 2 + 0.02, TANK.z);
    xy.root.add(tankHit);
    input.add(tankHit, {
      views: ['water'],
      fallback: true,
      enabled: () => active() && !has(L3_FLAG.gua) && !gateBusy,
      onClick: () => hud.say('天池：满满一箱水。闸板锁着，一滴也下不去。', 4),
    });
  }

  // 池底卦牌：闸开之前看不见（诚实条件 2）
  input.add(xy.tilesHit, {
    views: ['water', 'tianchi'],
    enabled: () => active() && has(L3_FLAG.gua) && !has(L3_FLAG.tiles) && !gateBusy,
    onClick: () => {
      state.set(L3_FLAG.tiles);
      xy.tiles.visible = false;
      inv.add(L3_ITEM.tiles);
      sfx.pickup();
      hud.say('获得「卦牌」——十二块黄杨小牌，各刻一个卦名。', 5);
    },
  });

  // =====================================================================
  //  其余机关：各自一个模块
  // =====================================================================
  const env: L3Env = { ctx, xy, W, has, active, busy: { on: false } };
  const pots = setupPots(env);
  const sync = setupSync(env);
  const xiaoxi = setupXiaoxi(env);
  rig.add({ id: 'men', parent: 'ge', target: W(xiaoxi.view), yaw: XY_YAW + 0.02, pitch: 0.3, dist: 3.6, yawRange: 0.5, pitchMin: 0, pitchMax: 0.9, distMin: 1.6, distMax: 3.6, label: '司辰' });
  rig.add({ id: 'muren', parent: 'men', target: W(xiaoxi.figureAt), yaw: XY_YAW + 0.1, pitch: 0.14, dist: 1.7, yawRange: 0.4, label: '司辰' });
  const date = setupDate(env);
  rig.add({ id: 'shipai', parent: 'ge', target: W(date.view), yaw: XY_YAW + 0.02, pitch: 0.06, dist: 2.1, yawRange: 0.5, pitchMin: -0.2, pitchMax: 0.7, distMin: 1.3, distMax: 3, label: '时牌' });
  {
    const z = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.5), new THREE.MeshBasicMaterial());
    z.position.copy(date.view);
    xy.root.add(z);
    input.addZone(z, 'shipai', 'ge', started);
  }
  const book3 = setupBook(env);
  const fin = setupFinale(env, room, { pin: sync.pin, pinHit: sync.pinHit, stepRun: sync.stepRun, setRun: sync.setRun, why: sync.why, raise: xiaoxi.raise, setRaised: xiaoxi.setRaised, lamps: [lamp, rim] });
  for (const from of ['ge', 'esc']) {
    const z = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.4, 0.8), new THREE.MeshBasicMaterial()); // 窄过两根楹柱：楹柱自己要能点（镜照《冬至吟》）
    z.position.copy(xiaoxi.view).add(new THREE.Vector3(0, 0.15, -0.2));
    xy.root.add(z);
    input.addZone(z, 'men', from, started);
  }
  {
    // 对时要同时看见首斗对龙口、机轮对阁门：擒纵的机位改成从正面把木阁门口和枢轮一起框进来
    const v = rig.views.get('esc')!;
    v.target.copy(W(sync.view));
    v.yaw = XY_YAW + 0.04;
    v.pitch = 0.12;
    v.dist = 6.2;
    v.distMax = 7.5;
  }
  rig.add({ id: 'pots', parent: 'water', target: W(pots.view), yaw: XY_YAW + 0.04, pitch: 0.5, dist: 4.3, yawRange: 0.5, pitchMin: 0.05, pitchMax: 0.9, distMin: 2, distMax: 5, label: '平水' });
  // 机位都登记完了，再按横竖屏调一遍
  fitDesk();
  {
    const z = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 0.7), new THREE.MeshBasicMaterial());
    z.position.copy(pots.view);
    xy.root.add(z);
    input.addZone(z, 'pots', 'water', () => started() && has(L3_FLAG.gua));
  }

  // =====================================================================
  //  二、楹柱：镜下的《冬至吟》
  // =====================================================================
  const poemMeshes: THREE.Mesh[] = [];
  [POEM_L, POEM_R].forEach((text, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.086, 1.72), ctx.lens.glowMat(columnTex(text), 0xbfe8ff, 1.7));
    m.position.copy(xy.pillarFace[i]);
    xy.root.add(m);
    ctx.lens.add(m, 1);
    poemMeshes.push(m);
  });
  const readPoem = () => {
    if (!has(L3_FLAG.poem)) state.set(L3_FLAG.poem);
    void hud.showNote(POEM_NOTE);
  };
  for (const p of xy.pillars)
    input.add(p, {
      views: ['ge'],
      // 时牌机位里楹柱被屋檐挡着，射线却穿得过去：点屋檐会出楹柱的话、举镜时还弹出楹联
      enabled: () => active() && rig.current.id !== 'shipai',
      onClick: () => {
        if (ctx.lensOn) readPoem();
        else hud.say('一对楹柱，彩漆剥落得斑斑驳驳，只剩些云头莲瓣。', 4);
      },
    });

  // =====================================================================
  //  三、案头：砚屏（常显）、钞本
  // =====================================================================
  input.add(fuxi.hit, {
    views: ['fuxi'],
    enabled: active,
    onClick: () => {
      sfx.tick();
      if (!has('l3_lines')) state.set('l3_lines');
      hud.say('砚屏刻着「画卦自下而上」。整画为阳，断画为阴。重卦的名字，先上卦，后下卦。', 8);
    },
  });
  input.add(bookHit, {
    views: ['desk3'],
    enabled: () => active() && !has(L3_FLAG.book),
    onClick: () => {
      state.set(L3_FLAG.book);
      inv.add(L3_ITEM.book);
      sfx.paper();
      book.visible = false;
      hud.say('获得「钞本」——师父手抄的一册：前半历日，后半日录，末页几句歌诀。', 6);
    },
  });

  // =====================================================================
  //  每帧
  // =====================================================================
  const STEP = Math.PI / 4;
  stage.onUpdate((dt, t) => {
    xy.root.visible = has('l2_start') || started();
    table3.visible = candle3.visible = xy.root.visible;
    fuxi.root.visible = started();
    book.visible = started() && !has(L3_FLAG.book);
    if (!started()) return;
    xy.update(dt, t);
    pots.update(dt, t);
    book3.update();
    // 卦轮：跟到目标格，带一点回弹
    for (const i of [0, 1]) {
      const to = spin[i];
      const d = to - shown[i];
      shown[i] += d * (1 - Math.exp(-dt * 14));
      if (Math.abs(d) < 1e-4) shown[i] = to;
      xy.drums[i].rotation.x = DRUM_READ * shown[i] * STEP;
    }
    // 举着镜子看木阁：第一次说一句
    if (ctx.lensOn && !told.lensHint && (rig.current.id === 'ge' || rig.current.id === 'xy') && active()) {
      told.lensHint = true;
      sfx.bell(1046.5, 0.06, 0, 2);
      hud.say('镜里，两根楹柱上浮出一列一列的字。凑近木阁，点楹柱读。', 6);
    }
    if (rig.current !== deskView) fitDesk();
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    state.items = state.items.filter((i) => L3_KEEP.includes(i) || i === L3_ITEM.book || i === L3_ITEM.tiles);
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    lamp.visible = rim.visible = true;
    lamp.intensity = 120;
    rim.intensity = 60;
  };

  ctx.startL3 = passage(ctx, 3, 'desk3', () => {
    ctx.l2?.dormant();
    begin();
    carry();
  }, () => {
    sfx.pluck(1318.5, 0.12, 0.2);
  });

  // 读档：只看 flag 落到该在的样子
  const sc = sceneFromFlags(has);
  xy.drums.forEach((d, i) => (d.rotation.x = DRUM_READ * shown[i] * STEP));
  if (sc.gateOpen) void openGate(true);
  if (started() && !has('l4_start')) {
    begin();
    // 后面的关卡已经接手了物品栏，就别再按这一关的清单筛了（否则在第四关里刷新会把第四关的东西筛掉）
    carry();
  }
  // 第四关已经开始：第三关的结局不再摆出来（和第二关一样）
  if (has(L3_FLAG.finale) && !has('l4_start')) fin.restore();
  // 后面的关接手以后读档：结局的光和镜头不摆，小样本身落到走完以后的样子（原来签又插了回去、木人放下了牌，和不读档时不一样）
  else if (has(L3_FLAG.finale)) fin.settle();
  /** 第三关留给第四关的把手：小样成了一件安静的陈设，第三关的补光收掉（晨光留不留由第四关定） */
  ctx.l3 = {
    dormant() {
      lamp.visible = rim.visible = false;
      lamp.intensity = 0;
      rim.intensity = 0;
      fin.dormant();
      if (rig.override) rig.override = null;
    },
    // 第八关的把手（只在 l8_start 以后由第八关调；第三关自己不用）：小样走一夜、报时、水闸在哪
    run: (k: number) => sync.setRun(2 + k),
    chime: () => xiaoxi.nod(),
    gate: xy.root.localToWorld(xy.at.gate.clone()),
  };
}
