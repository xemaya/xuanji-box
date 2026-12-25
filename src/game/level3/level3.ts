import { passage } from '../passage';
import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { box, canvasTex, FONT_KAI, shadowed } from '../mats';
import type { Room } from '../room';
import { fixed, GAP_NAME, hintsL3, L3_FLAG, L3_SAVE, migrateL3, PARTS, readBars, readPots, readTurn, type Part, type Site } from './logic';
import { padBox, padMat, type L3Env } from './env3';
import { ITEMS3 } from './parts3';
import { setupChou } from './chou3';
import { setupLun } from './lun3';
import { setupMen } from './men3';
import { setupPots } from './pots3';
import { setupZha } from './zha3';
import { setupMuren } from './muren3';
import { setupFinale } from './finale3';
import { relic3 } from './relic3';
import { B0, CHAIN, DOOR, DRAWER, GATE_X, PEG, PL, POT_FRONT, POT_X, TANK, TX, TZ, WINCH, WX, WZ, Y2 } from './size3';
import { buildXiaoyang } from './xiaoyang';
import { buildL3Table, L3_TABLE, onTable } from './station3';

/**
 * 第三关《天枢》：条案上一具坏了的水钟（设计见 docs/levels/L3/DESIGN.md「2026-12-22 修好它」，纯逻辑在 ./logic.ts）。
 * 六样零件都收在它自己身上，一样一样找出来装回去，每装一样它活过来一截；最后抽掉系红穗的竹签，它自己走到天亮。
 *   抽屉（chou3）→ 弯铜管 → 三壶（pots3）→ 铜链扣 ┐
 *   侧门（men3） → 红水斗 → 水轮（lun3）→ 铜龙头   ┴→ 画轮（lun3）→ 日出画片 → 木人（muren3）→ 闸柄 → 水箱（zha3）→ 竹签（finale3）
 */

/** 水钟、短笺在第三关自己的条案上（station3.ts）；数是旧布局（书案右前角）的，onTable 整套平移过去 */
const XY_POS = onTable(6.35, 0, 2.55);
const XY_YAW = -0.32;
const SLIP_POS = onTable(3.1, 0, 4.7);
const SLIP_YAW = 0.16;
/** 这一关带进来的东西 */
const L3_KEEP = ['lens', ...PARTS];

const SLIP_NOTE = {
  title: '案上的短笺',
  body:
    '今夜满月当头，我让它停在了这一刻。\n' +
    '零件一样没丢，都收在它自己身上。一样一样装回去，最后抽掉那根系红穗的竹签。\n' +
    '它会自己走到天亮。',
};

export function hints3(ctx: Ctx): string[] {
  const has = (f: string) => ctx.state.has(f);
  const on = has(fixed('guan3'));
  return hintsL3(has, {
    bars: readBars(ctx.state.get(L3_SAVE.bars, null), has(L3_FLAG.door)),
    water: readPots(ctx.state.get(L3_SAVE.pots, null)),
    site: on ? (ctx.state.get(L3_SAVE.site, 0) as Site) : -1,
    turn: readTurn(ctx.state.get(L3_SAVE.turn, null)),
  }, ctx.rig.current.id);
}

/** 短笺：一张竹纸，几行小楷，压着一条铜镇纸 */
function buildSlip(ctx: Ctx): { root: THREE.Group; hit: THREE.Mesh } {
  const { mats } = ctx;
  const root = new THREE.Group();
  const W = 1.3;
  const H = 0.92;
  const c = document.createElement('canvas');
  c.width = 1040;
  c.height = 736;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e6d6b0';
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(110,84,44,${0.02 + 0.04 * Math.abs(Math.sin(i * 3.1))})`;
    g.fillRect(0, (i / 260) * c.height, c.width, 1.4);
  }
  g.fillStyle = '#2a2018';
  g.font = `500 50px ${FONT_KAI}`;
  g.textBaseline = 'top';
  const text = [...SLIP_NOTE.body.replace(/\n/g, '¶')];
  let x = 64;
  let y = 130;
  for (const ch of text) {
    if (ch === '¶' || x > c.width - 106) {
      x = 64;
      y += ch === '¶' ? 92 : 72;
    }
    if (ch === '¶' || y > c.height - 80) continue;
    g.fillText(ch, x, y);
    x += 54;
  }
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(W, H, 8, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.95, side: THREE.DoubleSide }));
  // 右下角微微翘起来
  const pos = paper.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / W + 0.5;
    const v = pos.getZ(i) / H + 0.5;
    pos.setY(i, 0.008 + 0.07 * Math.max(0, u + v - 1.45) ** 2 * 6);
  }
  paper.geometry.computeVertexNormals();
  root.add(shadowed(paper));
  const rule = box(1.02, 0.05, 0.1, mats.bronze, 0.014);
  rule.position.set(-0.04, 0.035, -H / 2 + 0.07);
  root.add(rule);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 12), mats.gold);
  knob.position.set(-0.04, 0.075, -H / 2 + 0.07);
  root.add(shadowed(knob));
  const hit = new THREE.Mesh(new THREE.BoxGeometry(W + 0.25, 0.3, H + 0.25), padMat());
  hit.position.y = 0.12;
  root.add(hit);
  return { root, hit };
}

export function buildLevel3(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const scene = stage.scene;

  // 旧版（2026-12-21 以前）的存档先换成这一版的
  const old = migrateL3(state.flags, state.items);
  if (old) {
    state.flags = old.flags;
    state.items = old.items;
    state.save();
  }
  const has = (f: string) => state.has(f);
  const started = () => has(L3_FLAG.start);
  const active = () => started() && !has(L3_FLAG.finale);

  // =====================================================================
  //  器物
  // =====================================================================
  const table3 = buildL3Table(ctx);
  // 木阁左后一支烛，离座子一拃远：暖烛冷月（ART）。水钟要绕着看，烛贴着后案沿，正面、左右两侧、背面看过去都不挡
  const candle3 = room.addCandle(L3_TABLE.x - 0.66, L3_TABLE.z - 2.9, 1.25, 14);
  const xy = buildXiaoyang(ctx);
  xy.root.position.copy(XY_POS);
  xy.root.rotation.y = XY_YAW;
  scene.add(xy.root);
  xy.root.updateWorldMatrix(true, true);
  const W = (v: THREE.Vector3) => xy.root.localToWorld(v.clone());

  const slip = buildSlip(ctx);
  slip.root.position.copy(SLIP_POS);
  slip.root.rotation.y = SLIP_YAW;
  scene.add(slip.root);

  // 水钟自己的补光：主光照不到这张条案（ART：不压全场的光，给它一盏局部灯）。
  // 灯跟着看的人慢慢绕：绕到哪一侧，哪一侧就亮；总在看的人左上方，铜木都有侧影
  const lamp = new THREE.SpotLight(0xffc890, 0, 22, 0.36, 0.8, 1.6);
  const LAMP_TO = W(new THREE.Vector3(0.3, 2.0, 0));
  const LAMP_R = 8.7;
  let lampYaw = XY_YAW - 0.34;
  const aim = () => lamp.position.set(LAMP_TO.x + Math.sin(lampYaw) * LAMP_R, 6.2, LAMP_TO.z + Math.cos(lampYaw) * LAMP_R);
  aim();
  lamp.target.position.copy(LAMP_TO);
  lamp.visible = false;
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.02;
  scene.add(lamp, lamp.target);
  // 右后方一道月光，勾出天池、阶台和水斗的边
  const rim = new THREE.SpotLight(0x9fb8ff, 0, 16, 0.5, 0.8, 1.6);
  rim.visible = false;
  rim.position.copy(W(new THREE.Vector3(5.5, 5.2, -5)));
  rim.target.position.copy(W(new THREE.Vector3(0.9, 2.6, -0.2)));
  scene.add(rim, rim.target);

  // =====================================================================
  //  机位：绕着水钟转一整圈，点哪儿凑近哪儿
  // =====================================================================
  const DESK = { target: onTable(5.75, 1.95, 2.75), yaw: XY_YAW + 0.42, pitch: 0.27, dist: 11.2 };
  const deskView = rig.add({ id: 'desk3', parent: null, target: DESK.target.clone(), yaw: DESK.yaw, pitch: DESK.pitch, dist: DESK.dist, yawRange: Infinity, pitchMin: 0.08, pitchMax: 1.15, distMin: 7, distMax: 16.5 });
  const near = (id: string, label: string, at: THREE.Vector3, yaw: number, pitch: number, dist: number, o: { parent?: string; yawRange?: number; pitchMin?: number; pitchMax?: number } = {}) =>
    rig.add({ id, parent: o.parent ?? 'desk3', target: W(at), yaw: XY_YAW + yaw, pitch, dist, yawRange: o.yawRange ?? 0.6, pitchMin: o.pitchMin ?? 0.02, pitchMax: o.pitchMax ?? 0.8, distMin: dist * 0.5, distMax: dist * 1.3, label });
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  near('chou', '长抽屉', V(DRAWER.x, 0.24, DRAWER.z + 0.12), 0.12, 0.5, 2.7, { pitchMin: 0.12 });
  near('ce', '座子右侧', V(PEG.x + 0.1, 0.24, 0.86), Math.PI / 2 - 0.1, 0.3, 2.5, { pitchMin: 0.1 });
  near('men', '木阁侧门', V(DOOR.x, 1.3, DOOR.z + 0.04), -1.3, 0.1, 3.4, { yawRange: 0.5 });
  near('pots', '三只壶', V((POT_X[0] + POT_X[2]) / 2 - 0.06, B0 + 0.55, POT_FRONT), 0.02, 0.36, 4.2, { yawRange: 0.5, pitchMin: 0.12 });
  near('gate', '顶上的水箱', V(GATE_X + 0.02, 4.6, WINCH.z - 0.1), -0.22, 0.14, 2.9, { yawRange: 0.5, pitchMin: -0.15 });
  near('lian', '断链', V(0.42, 1.25, CHAIN.z), Math.PI + 0.61, 0.2, 3.1, { yawRange: 0.2, pitchMax: 0.5 });

  const env: L3Env = {
    ctx, xy, W, has, active, busy: { on: false },
    part: (id) => ({ name: ITEMS3[id].name, gap: GAP_NAME[id as Part], fixed: fixed(id as Part) }),
  };

  // =====================================================================
  //  各处机关和空位
  // =====================================================================
  setupChou(env);
  setupMen(env);
  const pots = setupPots(env);
  const muren = setupMuren(env);
  const lun = setupLun(env, {
    dragon: async () => {
      pots.drip(2);
      await wait(1.9);
    },
    dawn: async () => {
      await rig.go('muren', 1.1);
      await muren.turn();
      hud.say('木人转过身来了。他捧着的牌子上，别着一只柄。', 5);
    },
  });
  const zha = setupZha(env, async () => {
    hud.say('水箱的闸提起来了。', 3);
    void tween(3.2, (k) => xy.setTank(1 - 0.4 * k), ease.inOutSine);
    await wait(0.3);
    void rig.go('pots', 1.6);
    await pots.run(true);
    sfx.solve();
    hud.say(has(fixed('long3')) ? '水一路灌了下来，都等在水管里。水管当腰还别着。' : '水一路灌了下来，都等在水管里。水管的末端还没有龙头。', 6);
  });
  near('esc', '水轮与画轮', lun.view, 0.05, 0.12, 6.0, { yawRange: 0.6, pitchMin: -0.05 });
  near('muren', '木人', muren.at, 0.1, 0.1, 2.9, { parent: 'esc', yawRange: 0.4 });
  const fin = setupFinale(env, room, { jet: pots.jet, drip: pots.drip, at: lun.at, days: lun.days, setRun: lun.setRun, wet: lun.wet, raise: muren.raise, setRaised: muren.setRaised, lamps: [lamp, rim] });

  // 竖屏装不下横着的一张案：退远一点、抬高一点。水钟上横向铺开的几个机位也退远（竖屏的横向视角只有横屏的三分之一）
  const WIDE: Record<string, number> = { chou: 1.35, ce: 1.2, men: 1.15, gate: 1.3, pots: 1.5, lian: 1.4, esc: 1.6, muren: 1.2, dawn3: 1.4, dawnStay3: 1.4 };
  const wideBase = new Map<string, { dist: number; distMax: number }>();
  let portrait: boolean | null = null;
  const fitDesk = () => {
    const p = window.innerWidth / window.innerHeight < 0.85;
    if (p === portrait) return;
    portrait = p;
    deskView.pitch = p ? 0.34 : DESK.pitch;
    deskView.dist = p ? 16.5 : DESK.dist;
    deskView.distMax = p ? 22 : 16.5;
    for (const [id, k] of Object.entries(WIDE)) {
      const v = rig.views.get(id);
      if (!v) continue;
      if (!wideBase.has(id)) wideBase.set(id, { dist: v.dist, distMax: v.distMax ?? v.dist * 1.15 });
      const b = wideBase.get(id)!;
      v.dist = p ? b.dist * k : b.dist;
      v.distMax = p ? b.distMax * k : b.distMax;
    }
  };
  fitDesk();

  // 看着能动、其实不归这一关修的几处：点了说一句，不叫人白点
  const remark = (name: string, views: string[], size: [number, number, number], at: [number, number, number], say: string) =>
    input.add(padBox(...size, at, xy.root), {
      name,
      views,
      fallback: true,
      enabled: () => active() && !env.busy.on,
      onClick: () => {
        sfx.tick(0.5);
        hud.say(say, 4);
      },
    });
  remark('空铜座', ['desk3'], [0.6, 0.14, 0.6], [TX, Y2 + 0.26, TZ], '顶台上嵌着一圈铜座，空着。水钟走不走，跟它不相干。');
  remark('石池', ['esc', 'lian'], [1.4, 0.06, 0.42], [WX, 0.33, WZ], '石池接着水斗里倒下来的水。眼下是干的。');
  remark('铜盆', ['lian'], [0.5, 0.34, 0.5], [0.6, PL + 0.14, -0.98], '低壶满了，多出来的水顺着管子退到这只盆里。');
  remark('水箱的闸板', ['gate'], [0.26, 0.3, 0.12], [GATE_X, TANK.y0 + 0.13, TANK.z + TANK.d / 2 + 0.05], '闸板嵌在槽里，手提不动。它吊在绳子上，绳子绕着上头那副小辘轳。');

  for (const id of ['chou', 'ce', 'men', 'pots', 'gate', 'esc', 'lian'] as const) input.addZone(xy.zones[id], id, 'desk3', started);
  input.addZone(xy.zones.muren, 'muren', 'desk3', started);
  // 近处看得见的那几处，不必退回全景再进
  for (const [to, from] of [['pots', 'esc'], ['muren', 'esc'], ['gate', 'pots'], ['esc', 'pots']] as const) input.addZone(xy.zones[to], to, from, started);

  // 案上的短笺：点了就读，不收进物品栏
  input.add(slip.hit, {
    name: '短笺',
    views: ['desk3', 'xy8'],
    enabled: () => active() || (has('l8_start') && !has('l8_feng')),
    onClick: () => {
      // 第八关：水钟旁还压着它，只念和今夜有关的那一句（全文是第三关的拨法，再念会带偏）
      if (has('l8_start')) {
        sfx.paper();
        return void hud.say('师父的短笺：「今夜满月当头，我让它停在了这一刻。」', 5);
      }
      if (!has(L3_FLAG.note)) state.set(L3_FLAG.note);
      sfx.paper();
      void hud.showNote(SLIP_NOTE);
    },
  });

  // =====================================================================
  //  每帧
  // =====================================================================
  const told = { men: false, lens: false };
  rig.onChange.push((v) => {
    if (v.id !== 'men' || !active() || has(L3_FLAG.door) || told.men) return;
    told.men = true;
    hud.say('四根闩穿在一起，拖着能滑。金头的那根插在门槛里，把门别死了。', 6);
  });
  stage.onUpdate((dt, t) => {
    xy.root.visible = has('l2_start') || started();
    table3.visible = candle3.visible = xy.root.visible;
    slip.root.visible = started();
    if (!started()) return;
    xy.update(dt, t);
    if (ctx.lensOn && !told.lens && rig.current.id === 'men' && active() && !has(L3_FLAG.door)) {
      told.lens = true;
      hud.say('镜里，眼下互相顶住的那几处交叉亮着。', 4);
    }
    if (rig.current !== deskView) fitDesk();
  });

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    state.items = state.items.filter((i) => L3_KEEP.includes(i));
    state.save();
    inv.drop();
    inv.refresh();
  };
  // 退到远处看，灯提起来，先看见机器；凑近了收回去，铜件不发白。结局另有天光，那时不动
  const LAMP = 168;
  const RIM = 46;
  let wide = 0;
  let following = false;
  /** 正迎着那道月光看，铜件和木板的边会糊成一片白：越迎着，它越弱 */
  let against = 0;
  const RIM_YAW = Math.atan2(rim.position.x - LAMP_TO.x, rim.position.z - LAMP_TO.z);
  const light = () => {
    lamp.intensity = LAMP * (1 + 0.95 * wide);
    rim.intensity = RIM * (1 + 1.3 * wide) * (1 - 0.8 * against);
  };
  const begin = () => {
    lamp.visible = rim.visible = true;
    light();
  };
  stage.onUpdate((dt) => {
    if (!lamp.visible || !lamp.intensity || has(L3_FLAG.finale)) return;
    const to = rig.current.id === 'desk3' ? 1 : 0;
    if (Math.abs(to - wide) > 1e-3) {
      wide += (to - wide) * (1 - Math.exp(-dt * 3.5));
      light();
    }
    // 灯跟着人绕，慢半拍；差得不多就不动，投影也不用重算
    const cam = stage.camera.position;
    const facing = THREE.MathUtils.smoothstep(-Math.cos(Math.atan2(cam.x - LAMP_TO.x, cam.z - LAMP_TO.z) - RIM_YAW), 0.35, 0.95);
    if (Math.abs(facing - against) > 0.01) {
      against = facing;
      light();
    }
    const want = Math.atan2(cam.x - LAMP_TO.x, cam.z - LAMP_TO.z) - 0.5;
    const off = Math.atan2(Math.sin(want - lampYaw), Math.cos(want - lampYaw));
    if (Math.abs(off) > 0.5) following = true;
    if (!following) return;
    lampYaw += off * (1 - Math.exp(-dt * 2.4));
    if (Math.abs(off) < 0.02) following = false;
    aim();
  });

  ctx.startL3 = passage(ctx, 3, 'desk3', () => {
    ctx.l2?.dormant();
    begin();
    carry();
  }, () => {
    sfx.pluck(1318.5, 0.12, 0.2);
  });

  // 读档：只看 flag 落到该在的样子
  if (has(L3_FLAG.sluice)) {
    zha.setOpen();
    xy.setTank(0.6);
    pots.tidy();
    // 后面的关接手以后，水就不流了
    if (!has('l4_start')) void pots.run(true, true);
  }
  if (started() && !has('l4_start')) {
    begin();
    // 后面的关卡已经接手了物品栏，就别再按这一关的清单筛了（否则在第四关里刷新会把第四关的东西筛掉）
    carry();
  }
  // 第四关已经开始：第三关的结局不再摆出来（和第二关一样）
  if (has(L3_FLAG.finale) && !has('l4_start')) fin.restore();
  // 后面的关接手以后读档：结局的光和镜头不摆，水钟本身落到走完以后的样子（原来签又插了回去、木人放下了牌，和不读档时不一样）
  else if (has(L3_FLAG.finale)) fin.settle();
  /** 第三关留给第四关的把手：水钟成了一件安静的陈设，第三关的补光收掉（晨光留不留由第四关定） */
  ctx.l3 = {
    dormant() {
      lamp.visible = rim.visible = false;
      lamp.intensity = 0;
      rim.intensity = 0;
      fin.dormant();
      void pots.run(false);
      if (rig.override) rig.override = null;
    },
  };
  ctx.relics[3] = relic3(env, {
    pin: fin.pin,
    man: muren.figure,
    setRun: lun.setRun,
    wet: lun.wet,
    jet: pots.jet,
    drip: pots.drip,
    lamps: [[lamp, LAMP * 1.2], [rim, RIM * 1.4]],
    view: { target: W(muren.at.clone().add(V(0.12, 0.16, 0))), yaw: XY_YAW + 0.12, pitch: 0.12, dist: 3.9 },
    near: { target: W(muren.at), yaw: XY_YAW + 0.1, pitch: 0.1, dist: 2.7 },
  });
}
