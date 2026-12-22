import { passage } from '../passage';
import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, FONT_KAI, hitMat, shadowed } from '../mats';
import type { Room } from '../room';
import { hintsL3, L3_FLAG, L3_SAVE, migrateL3, readBars, readPots, readSync } from './logic';
import type { L3Env } from './env3';
import { setupGate } from './gate3';
import { setupPots } from './pots3';
import { setupSync } from './sync3';
import { setupMuren } from './muren3';
import { setupFinale } from './finale3';
import { buildXiaoyang } from './xiaoyang';
import { buildL3Table, L3_TABLE, onTable } from './station3';

/**
 * 第三关《天枢》：条案上的水运仪象台小样（设计见 docs/levels/L3/DESIGN.md「2026-12-22 全在机器上」，纯逻辑在 ./logic.ts）。
 * 水闸（gate3）→ 三壶（pots3）→ 两只轮子（sync3）→ 抽竹签，自己走到天亮（finale3、muren3）。
 * 这一关不给物品：手里只有透光镜，师父的短笺就在案上读。
 */

/** 小样、短笺在第三关自己的条案上（station3.ts）；数是旧布局（书案右前角）的，onTable 整套平移过去 */
const XY_POS = onTable(6.35, 0, 2.55);
const XY_YAW = -0.32;
const SLIP_POS = onTable(2.6, 0, 4.4);
const SLIP_YAW = 0.22;
/** 这一关带进来的东西 */
const L3_KEEP = ['lens'];

const SLIP_NOTE = {
  title: '案上的短笺',
  body:
    '这架小样，仿的是一座靠水走的大钟。今夜满月当头，我让它停在了这一刻。\n' +
    '要它再走：先开最高处的水闸；再让最低那只壶的水停在红线上；最后，两只轮子红的地方，各对着自己的金针。\n' +
    '三处都拨顺了，抽掉那根系红穗的竹签。它会自己走到天亮。',
};

export function hints3(ctx: Ctx): string[] {
  const has = (f: string) => ctx.state.has(f);
  return hintsL3(has, {
    bars: readBars(ctx.state.get(L3_SAVE.bars, null), has(L3_FLAG.gate)),
    water: readPots(ctx.state.get(L3_SAVE.pots, null), has(L3_FLAG.pots)),
    wheels: readSync(ctx.state.get(L3_SAVE.sync, null), has(L3_FLAG.sync)),
  });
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
  g.font = `500 43px ${FONT_KAI}`;
  g.textBaseline = 'top';
  const text = [...SLIP_NOTE.body.replace(/\n/g, '¶')];
  let x = 64;
  let y = 96;
  for (const ch of text) {
    if (ch === '¶' || x > c.width - 100) {
      x = 64;
      y += 60;
    }
    if (ch === '¶' || y > c.height - 80) continue;
    g.fillText(ch, x, y);
    x += 46;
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
  const hit = new THREE.Mesh(new THREE.BoxGeometry(W + 0.25, 0.3, H + 0.25), hitMat());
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
  // 条案左后角一支烛：暖烛冷月（ART），也让条案一眼看得出是另一处
  const candle3 = room.addCandle(L3_TABLE.x - 4.6, L3_TABLE.z - 2.3, 1.9, 26);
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

  // 小样自己的补光：主光照不到这张条案（ART：不压全场的光，给它一盏局部灯）。
  // 从左前方打过来，和案角那支烛一个方向：正面亮、右侧暗，一进来先看见它
  const lamp = new THREE.SpotLight(0xffc890, 0, 22, 0.36, 0.8, 1.6);
  lamp.position.copy(W(new THREE.Vector3(-2.6, 6.2, 8.2)));
  lamp.target.position.copy(W(new THREE.Vector3(0.4, 2.2, 0)));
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
  //  机位：条案 → 小样 → 水闸 / 三壶 / 两只轮子
  // =====================================================================
  const deskView = rig.add({ id: 'desk3', parent: null, target: onTable(4.1, 1.9, 2.4), yaw: 0.34, pitch: 0.36, dist: 15.5, yawRange: Infinity, pitchMin: 0.12, pitchMax: 1.2, distMin: 8.5, distMax: 19 });
  rig.add({ id: 'xy', parent: 'desk3', target: W(xy.at.whole), yaw: XY_YAW + 0.2, pitch: 0.2, dist: 10.4, yawRange: 0.8, pitchMin: 0.02, pitchMax: 0.8, distMin: 5, distMax: 12, label: '水运仪象台' });
  rig.add({ id: 'gate', parent: 'xy', target: W(xy.at.gate.clone().add(new THREE.Vector3(0.05, 0.12, 0))), yaw: XY_YAW + 0.03, pitch: 0.1, dist: 3.5, yawRange: 0.4, pitchMin: -0.15, pitchMax: 0.5, distMin: 2, distMax: 4.4, label: '水闸' });
  rig.add({ id: 'pots', parent: 'xy', target: W(xy.at.pots), yaw: XY_YAW + 0.02, pitch: 0.38, dist: 3.9, yawRange: 0.4, pitchMin: 0.2, pitchMax: 0.8, distMin: 2.2, distMax: 5, label: '三壶' });

  const env: L3Env = { ctx, xy, W, has, active, busy: { on: false } };

  // =====================================================================
  //  三处机关，一处接一处
  // =====================================================================
  const gate = setupGate(env, async () => {
    hud.say('闸开了。天池的水顺着铜管，流进中间的月壶。', 5);
    void rig.go('pots', 2);
    await gate.pour();
    sfx.solve();
    pots.show();
    hud.say('让最低那只星壶的水停在红线上，正好两格。左边的小龙头把星壶放空，右边的小摇轮从头来。', 8);
  });
  const pots = setupPots(env, async () => {
    hud.say('星壶的水停在红线上。', 3);
    await rig.go('esc', 2.4);
    hud.say('龙头滴水了。两只轮子上各有一处红的，要停在各自的金针底下。按住水轮顶上的金头扳手，它就往前走。', 8);
  });
  const sync = setupSync(env, () => {
    hud.say('两处红的都对着针，链子也挂着。横梁上那根系红穗的竹签，还别着它。', 6);
  });
  const muren = setupMuren(env);
  rig.add({ id: 'esc', parent: 'xy', target: W(sync.view), yaw: XY_YAW + 0.04, pitch: 0.12, dist: 6.2, yawRange: 0.5, pitchMin: -0.05, pitchMax: 0.8, distMin: 2.8, distMax: 7.5, label: '水轮与画轮' });
  rig.add({ id: 'muren', parent: 'xy', target: W(muren.at), yaw: XY_YAW + 0.1, pitch: 0.1, dist: 2.9, yawRange: 0.4 });
  const fin = setupFinale(env, room, { pin: sync.pin, pinHit: sync.pinHit, stepRun: sync.stepRun, setRun: sync.setRun, why: sync.why, raise: muren.raise, setRaised: muren.setRaised, lamps: [lamp, rim] });

  // 竖屏装不下横着的一张案：退远一点、抬高一点。小样上横向铺开的几个机位也退远（竖屏的横向视角只有横屏的三分之一）
  const WIDE: Record<string, number> = { xy: 1.3, gate: 1.35, pots: 1.5, esc: 1.6, muren: 1.2, dawn3: 1.4, dawnStay3: 1.4 };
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
  fitDesk();

  input.addZone(xy.zone, 'xy', 'desk3', started);
  input.addZone(xy.zoneGate, 'gate', 'xy', started);
  input.addZone(xy.zonePots, 'pots', 'xy', started);
  input.addZone(xy.zoneEsc, 'esc', 'xy', started);
  input.addZone(xy.zoneGe, 'esc', 'xy', started);

  // 闸开以前凑近三壶：壶是空的，点了说一句水在哪
  {
    const dry = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3, 0.6), hitMat());
    dry.position.copy(xy.zonePots.position);
    xy.root.add(dry);
    input.add(dry, {
      name: '空壶',
      views: ['pots'],
      fallback: true,
      enabled: () => active() && !has(L3_FLAG.gate) && !env.busy.on,
      onClick: () => hud.say('三只壶都是空的。水在最高处的天池里，闸还关着。', 4),
    });
  }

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
  const told = { gate: false, lens: false };
  rig.onChange.push((v) => {
    if (v.id !== 'gate' || !active() || has(L3_FLAG.gate) || told.gate) return;
    told.gate = true;
    hud.say('四根杆穿在一起，拖着能滑。右边那根金头竖杆连着水闸，抬到顶，闸就开。', 6);
  });
  stage.onUpdate((dt, t) => {
    xy.root.visible = has('l2_start') || started();
    table3.visible = candle3.visible = xy.root.visible;
    slip.root.visible = started();
    if (!started()) return;
    xy.update(dt, t);
    if (ctx.lensOn && !told.lens && rig.current.id === 'gate' && active() && !has(L3_FLAG.gate)) {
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
  const light = () => {
    lamp.intensity = LAMP * (1 + 0.95 * wide);
    rim.intensity = RIM * (1 + 1.3 * wide);
  };
  const begin = () => {
    lamp.visible = rim.visible = true;
    light();
  };
  stage.onUpdate((dt) => {
    if (!lamp.visible || !lamp.intensity || has(L3_FLAG.finale)) return;
    const to = rig.current.id === 'desk3' ? 1 : rig.current.id === 'xy' ? 0.45 : 0;
    if (Math.abs(to - wide) < 1e-3) return;
    wide += (to - wide) * (1 - Math.exp(-dt * 3.5));
    light();
  });

  ctx.startL3 = passage(ctx, 3, 'desk3', () => {
    ctx.l2?.dormant();
    begin();
    carry();
  }, () => {
    sfx.pluck(1318.5, 0.12, 0.2);
  });

  // 读档：只看 flag 落到该在的样子
  if (has(L3_FLAG.gate)) {
    gate.setOpen();
    xy.setTank(0);
    pots.show();
  }
  if (has(L3_FLAG.pots)) pots.drip(true);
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
    // 第八关的把手（只在 l8_start 以后由第八关调；第三关自己不用）：小样走一夜、报时、水闸在哪。
    // 第八关的一夜从酉时（日落）走起，报时轮就从日落那一幅走：走三格正好满月当头，是子正
    run: (k: number) => sync.setRun(9 + k),
    chime: () => muren.nod(),
    gate: xy.root.localToWorld(xy.at.gate.clone()),
  };
}
