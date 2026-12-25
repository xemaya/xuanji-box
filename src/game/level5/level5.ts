import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { nextChapter, passage } from '../passage';
import type { Room } from '../room';
import { setupCe } from './ce5';
import { addRemark, padBox, padMat, type L5Env } from './env5';
import { setupFinale } from './finale5';
import { buildGai, setupGai } from './gai5';
import { setupJia, type Jia } from './jia5';
import { lacquer } from './lac5';
import { buildLian } from './lian5';
import { aligned, lit, fixed, GAP_NAME, got, hintsL5, L5_FLAG, L5_SAVE, migrateL5, PARTS, rackReady, readBead, readSpin, readStep, TILT_N, TURN_N, type L5Now, type Part } from './logic';
import { setupMen } from './men5';
import { buildYu, ITEMS5 } from './parts5';
import { relic5 } from './relic5';
import { D, FACE_SUN, GATE, HOME, LID, RACK, RING, SEAT, TOP, TRAY, W } from './size5';
import { setupShan } from './shan5';
import { buildStation5 } from './station5';
import { setupTi } from './ti5';
import { setupYing } from './ying5';
import { setupZuo, type Zuo } from './zuo5';
import { addPickup } from './env5';

/**
 * 第五关《昭明》：南窗下的镜案上，一只没收好、卡住了的黑漆描金镜奁（设计见 docs/levels/L5/DESIGN.md「2026-12-24 修好它」，纯逻辑在 ./logic.ts）。
 * 五样零件都收在它自己身上，一层一层打开，一样一样装回去；镜架立起来以后把它转到脸朝日头，正午的光从镜子上折进盖里，它自己全开。
 *   透光镜 → 盖顶圆窝（gai5）→ 圆玉 → 两扇门（men5）→ 上屉 → 撑杆 ┐
 *   右侧板的珠子（ce5）→ 提环 → 左侧板（ce5）→ 铜钮 → 中屉 → 下屉（ti5）→ 荷叶托 ┴→ 镜架（jia5）→ 矮圆座（zuo5）→ 花影（finale5）
 */

/** 这一关带进来的东西 */
const L5_KEEP = ['lens', ...PARTS];
const nowOf = (ctx: Ctx): L5Now => {
  const get = (k: string) => ctx.state.get<unknown>(k, null);
  return {
    bead: readBead(get(L5_SAVE.bead), ctx.state.has(L5_FLAG.right)),
    turn: readStep(get(L5_SAVE.turn), TURN_N),
    tilt: readStep(get(L5_SAVE.tilt), TILT_N - 1),
    spin: readSpin(get(L5_SAVE.spin)),
    lens: ctx.state.has(L5_SAVE.lens),
  };
};
export const hints5 = (ctx: Ctx): string[] => hintsL5((f) => ctx.state.has(f), nowOf(ctx), ctx.rig.current.id);

export function buildLevel5(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv, mats } = ctx;
  const F = L5_FLAG;

  // 旧版（2026-12-24 以前，八面镜子那一版）的存档先换成这一版的
  const old = migrateL5(state.flags, state.items);
  if (old) {
    state.flags = old.flags;
    state.items = old.items;
    state.save();
  }
  const has = (f: string) => state.has(f);
  const started = () => has(F.start);
  const over = () => has('l6_start');
  const active = () => started() && !has(F.finale);
  const now = () => nowOf(ctx);

  // =====================================================================
  //  器物
  // =====================================================================
  const st = buildStation5(ctx);
  const lac = lacquer(ctx);
  const base = new THREE.Group();
  base.position.set(...HOME);
  st.root.add(base);
  const spin = new THREE.Group();
  base.add(spin);
  const { root } = buildLian(lac);
  root.position.y = SEAT.top;
  spin.add(root);
  spin.rotation.y = FACE_SUN;
  const W5 = (v: THREE.Vector3) => root.localToWorld(v.clone());
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const env: L5Env = {
    ctx, has, active, busy: { on: false }, root, spin, lac, st, W: W5,
    part: (id) => ({ name: ITEMS5[id].name, gap: GAP_NAME[id as Part], fixed: fixed(id as Part) }),
  };
  const gai = buildGai(lac);
  root.add(gai.pivot, gai.stay);

  let jia: Jia;
  let zuo: Zuo;
  let bloom: () => Promise<void> = async () => {};
  const check = () => {
    if (active() && !has(F.bloom) && aligned(has, now())) void bloom();
  };
  setupGai(env, gai, { settle: (dur) => jia.settle(dur) });
  const ying = setupYing({ root, world: st.root, gai, lac, st });
  jia = setupJia(env, gai, ying, now, check, { idle: () => zuo.beckon() });
  const ce = setupCe(env);
  const men = setupMen(env, () => hud.say('两根铜舌一起缩了回去，门荡开了。里头三只抽屉。', 4.5));
  const ti = setupTi(env);
  // 圆玉：开局躺在盖子底下的浅盘里
  const yu = buildYu(mats);
  yu.position.set(0, TRAY + 0.075, 1.08);
  yu.rotation.set(-Math.PI / 2, 0, 0.5);
  root.add(yu);
  addPickup(env, yu, 'yu5', { views: ['pan5', 'ding5'], when: () => has(F.lid) && !has(got('yu5')), pad: 0.08 });

  // =====================================================================
  //  机位：绕着奁转一整圈，点哪儿凑近哪儿。奁转了，近处的机位跟着转
  // =====================================================================
  const AN = { target: V(HOME[0], 2.55, HOME[2]), yaw: -1.5, pitch: 0.3, dist: 12.6 };
  const an = rig.add({ id: 'an5', parent: null, target: AN.target.clone(), yaw: AN.yaw, pitch: AN.pitch, dist: AN.dist, yawRange: Infinity, pitchMin: 0.06, pitchMax: 1.2, distMin: 7, distMax: 18 });
  type Near = { id: string; at: THREE.Vector3; yaw: number };
  const nears: Near[] = [];
  const near = (id: string, label: string, at: THREE.Vector3, yaw: number, pitch: number, dist: number, o: { parent?: string; yawRange?: number; pitchMin?: number; pitchMax?: number } = {}) => {
    nears.push({ id, at, yaw });
    rig.add({ id, parent: o.parent ?? 'an5', target: W5(at), yaw: spin.rotation.y + yaw, pitch, dist, yawRange: o.yawRange ?? 0.6, pitchMin: o.pitchMin ?? 0.02, pitchMax: o.pitchMax ?? 0.9, distMin: dist * 0.5, distMax: dist * 1.3, label });
  };
  near('ding5', '盖顶', V(0, TOP + 0.72, 0.1), 0.25, 0.8, 6.6, { pitchMin: 0.3, pitchMax: 1.3 });
  near('zheng5', '两扇门', V(0, 1.24, D / 2), 0.12, 0.38, 6.6, { pitchMin: 0.02 });
  near('you5', '右侧的板子', V(W / 2, 1.12, 0), Math.PI / 2 - 0.12, 0.2, 5.0);
  near('zuo5', '左侧的板子', V(-W / 2, 1.12, 0), -Math.PI / 2 + 0.12, 0.2, 5.0);
  near('pan5', '浅盘和镜架', V(0, TRAY + 0.35, 0.1), 0.42, 0.62, 6.0, { yawRange: 0.9, pitchMin: 0.2, pitchMax: 1.25 });
  near('gai5', '盖子里面', V(0, 4.0, -2.2), 0.14, 0.04, 6.2, { yawRange: 0.6, pitchMin: -0.2, pitchMax: 0.7 });
  // 看光的地方：镜头站在哪儿跟着光走（ying5.ts 的 frame），这里只占个位
  near('ying5', '折回去的光', V(0, 3.1, -0.7), 0.1, 0.1, 9, { yawRange: 0.5, pitchMin: -0.6, pitchMax: 0.8 });
  // 结尾那一幕：盖里的花影和底下一层层打开的奁都在画面里
  near('quan5', '镜奁', V(0, 2.7, 0), 0.3, 0.16, 12, { yawRange: 0.7, pitchMin: 0 });
  const aim = () => {
    spin.updateWorldMatrix(true, true);
    for (const n of nears) {
      const v = rig.views.get(n.id)!;
      v.target.copy(W5(n.at));
      v.yaw = spin.rotation.y + n.yaw;
    }
    jia.look();
  };

  zuo = setupZuo(env, base, {
    men, ti, ce, aim,
    done: () => {
      if (now().lens) void rig.go('ying5', 1.6).then(() => tween(0.9, (k) => jia.shine(k), ease.inOutSine)).then(() => {
        if (!aligned(has, now())) hud.say(`日光照着镜子，又折了回去。${jia.say()}`, 5);
        check();
      });
      else void rig.go('pan5', 1.5);
    },
  });
  aim();

  // 侧面两块板子没有别的引子：退回总览，珠子、提环闪一下
  setupShan(env, [
    { on: ce.hands.bead, at: [0, 0, 0.09], when: () => !has(F.right) },
    { on: ce.hands.ring, at: [0.16, -0.1, 0.07], when: () => !has(F.left) && (has(F.right) || !has(got('huan5'))) },
  ]);

  // 窗口的光柱叫盖子或奁身挡住，就停在它们身上，别从后头穿出来
  {
    const box = new THREE.Box3();
    const ray = new THREE.Ray();
    const at = V(0, 0, 0);
    const inv = new THREE.Matrix4();
    const hits: [THREE.Object3D, THREE.Vector3, THREE.Vector3][] = [
      [gai.pool, V(-W / 2, 0, -D / 2), V(W / 2, LID.high - 0.1, D / 2)],
      [root, V(-W / 2, 0, -D / 2), V(W / 2, TRAY, D / 2)],
    ];
    st.stop((a, d, len) => {
      let best = len;
      for (const [o, lo, hi] of hits) {
        o.updateWorldMatrix(true, false);
        ray.origin.copy(a);
        ray.direction.copy(d);
        ray.applyMatrix4(inv.copy(o.matrixWorld).invert());
        if (ray.intersectBox(box.set(lo, hi), at)) best = Math.min(best, at.distanceTo(ray.origin));
      }
      return best;
    });
  }

  const fin = setupFinale(env, { gai, men, ti, ce, jia, carry: () => carry() });
  bloom = fin.bloom;

  // ---- 近处看得见的，不必退回全景再进
  const zone = (id: string, size: [number, number, number], at: [number, number, number], from: string[], when: () => boolean = () => true, parent: THREE.Object3D = root) => {
    for (const f of from) input.addZone(padBox(...size, at, parent), id, f, () => started() && !over() && when());
  };
  const lidUp = () => has(F.lid);
  const lightOn = () => lit(has, now()) && !has(F.bloom);
  zone('ding5', [W + 0.2, 1.05, D + 0.2], [0, 0.5, 0], ['an5', 'zheng5', 'you5', 'zuo5'], () => !lidUp(), gai.pool);
  zone('zheng5', [GATE.x * 2 + 0.6, 1.9, 0.3], [0, 1.2, D / 2 - 0.05], ['an5', 'ding5', 'pan5', 'you5', 'zuo5']);
  zone('you5', [0.3, 1.9, D - 0.3], [W / 2 - 0.05, 1.2, 0], ['an5', 'zheng5', 'ding5']);
  zone('zuo5', [0.3, 1.9, D - 0.3], [-W / 2 + 0.05, 1.2, 0], ['an5', 'zheng5', 'ding5']);
  zone('pan5', [W - 0.3, 0.4, D - 0.3], [0, TRAY + 0.3, 0], ['an5', 'zheng5', 'gai5', 'you5', 'zuo5'], lidUp);
  zone('gai5', [W - 0.4, 0.3, D - 0.4], [0, LID.deep, 0], ['an5', 'pan5', 'zheng5'], () => lidUp() && !lightOn(), gai.pool);
  // 光亮着的时候，点光、点盖子里头都去看光的地方；看清了枝和圆盘也从这儿进
  zone('ying5', [W + 0.4, 3.4, D + 0.6], [0, 4.0, -1.6], ['an5', 'pan5', 'zheng5'], lightOn);

  // ---- 看着能动、其实不归这儿修的几处
  addRemark(env, '盖里的银花', ['gai5'], padBox(W - 0.4, 0.1, D - 0.4, [0, LID.deep - 0.05, 0], gai.pool), () => (has(F.bloom) ? '银花枝上落着一只鸟，光一偏就散。' : '银片贴的一枝花。有一枝穿过青白玉圈，横在圆盘当中，枝上空着。'), lidUp);
  // 玉圈和圆盘看着像个转盘：点它、拧它，都有回应
  {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(RING.r1 + 0.05, RING.r1 + 0.05, 0.16, 40), padMat());
    pad.position.set(0, LID.deep - 0.06, RING.z - D / 2);
    gai.pool.add(pad);
    let y = 0;
    const stuck = () => {
      sfx.deny();
      hud.say('玉圈嵌死了，转不动。银枝从圈外一直穿进圆盘，本来就是一整根。', 4.5);
    };
    input.add(pad, {
      name: '青白玉圈',
      views: ['gai5'],
      cursor: 'pointer',
      enabled: () => active() && !env.busy.on && lidUp() && !has(F.bloom),
      onDragStart: () => (y = 0),
      onDrag: (c) => {
        if (y || Math.hypot(c.totalDx, c.totalDy) < 22) return;
        y = 1;
        stuck();
      },
      onDragEnd: () => {},
      onClick: stuck,
    });
  }
  addRemark(env, '铜包角', ['zheng5'], padBox(0.5, 1.9, 0.5, [-W / 2 + 0.1, 1.2, D / 2 - 0.1], root), '铜包角磨得发亮。漆没有磕坏，师父收得很仔细。');
  addRemark(env, '铜包角', ['zheng5'], padBox(0.5, 1.9, 0.5, [W / 2 - 0.1, 1.2, D / 2 - 0.1], root), '铜包角磨得发亮。漆没有磕坏，师父收得很仔细。');
  // 总览里登记的东西凑近了也点得着，从前头还会隔着奁点到后背：看的人真绕到背后才算
  const eye = V(0, 0, 0);
  const behind = () => root.worldToLocal(eye.copy(stage.camera.position)).z < -D / 2;
  addRemark(env, '后背的山水', ['an5'], padBox(W - 0.6, 1.8, 0.12, [0, 1.3, -D / 2 + 0.02], root), '后背描着一幅山水，山脚下有座小亭。这一面没有能动的地方。', () => rig.current.id === 'an5' && behind());
  for (const s of [-1, 1]) addRemark(env, '粉盒和梳子', ['pan5'], padBox(0.95, 0.26, D - 0.5, [s * 1.68, TRAY + 0.16, 0], root), '几样妆具，摆得整整齐齐。', lidUp);

  // =====================================================================
  //  灯：奁自己的补光，跟着看的人慢慢绕；背后一道冷光勾边。正午日头底下它们让一让
  // =====================================================================
  const LAMP = 190;
  const RIM = 27;
  const lampTo = V(HOME[0], 2.0, HOME[2]);
  const lamp = new THREE.SpotLight(0xffcf9a, 0, 24, 0.42, 0.85, 1.6);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.02;
  lamp.target.position.copy(lampTo);
  const rim = new THREE.SpotLight(0xa8c2ff, 0, 20, 0.5, 0.8, 1.6);
  rim.target.position.copy(lampTo);
  lamp.visible = rim.visible = false;
  stage.scene.add(lamp, lamp.target, rim, rim.target);
  /** 灯在看的人左边多远：偏得开，金银不对着人反光，起伏也看得出 */
  const ASIDE = 0.95;
  let lampYaw = AN.yaw - ASIDE;
  const place = () => {
    lamp.position.set(lampTo.x + Math.sin(lampYaw) * 9, 7.4, lampTo.z + Math.cos(lampYaw) * 9);
    const b = lampYaw + ASIDE + Math.PI - 0.7;
    rim.position.set(lampTo.x + Math.sin(b) * 8.4, 6.6, lampTo.z + Math.cos(b) * 8.4);
  };
  place();
  /** 退到远处看，灯提一点；结局里日光当家，灯退下去 */
  let wide = 1;
  let calm = 0;
  /** 俯看浅盘：冷光正好从朱漆底上反过来，发紫，收住 */
  let low = 0;
  /** 凑近盖顶：描金坡面正对着灯，灯退一退 */
  let top = 0;
  const light = () => {
    lamp.intensity = LAMP * (0.8 + (has(F.lid) ? 0.12 : 0.45) * wide) * (1 - 0.55 * calm) * (1 - 0.5 * st.noon()) * (1 - 0.45 * top);
    rim.intensity = RIM * (0.8 + 0.4 * wide) * (1 - 0.3 * calm) * (1 - 0.75 * low);
  };
  let following = false;
  let facing = 0;
  let noon = 0;
  stage.onUpdate((dt) => {
    if (!lamp.visible || over()) return;
    const v = rig.current.id;
    const k = 1 - Math.exp(-dt * 3);
    const [w, c] = [v === 'an5' || v === 'quan5' ? 1 : 0, has(F.bloom) || (v === 'gai5' && has(L5_SAVE.lens)) ? 1 : 0];
    const l = v === 'pan5' || v === 'ding5' ? 1 : v === 'zheng5' ? 0.8 : 0;
    if (started()) fitDesk();
    const t = v === 'ding5' && !has(F.lid) ? 1 : 0;
    const n = st.noon();
    if (Math.abs(w - wide) + Math.abs(c - calm) + Math.abs(l - low) + Math.abs(t - top) + Math.abs(n - noon) > 2e-3) {
      top += (t - top) * k;
      wide += (w - wide) * k;
      calm += (c - calm) * k;
      low += (l - low) * k;
      noon = n;
      light();
    }
    const cam = stage.camera.position;
    // 迎着南窗看，案面会把日光整片反过来：越迎着，窗光越弱
    const south = THREE.MathUtils.smoothstep(-(cam.z - lampTo.z) / Math.hypot(cam.x - lampTo.x, cam.z - lampTo.z), 0.2, 0.85);
    if (Math.abs(south - facing) > 0.01) st.setGlare((facing += (south - facing) * k));
    const want = Math.atan2(cam.x - lampTo.x, cam.z - lampTo.z) - ASIDE;
    const off = Math.atan2(Math.sin(want - lampYaw), Math.cos(want - lampYaw));
    if (Math.abs(off) > 0.45) following = true;
    if (!following) return;
    lampYaw += off * (1 - Math.exp(-dt * 2.4));
    if (Math.abs(off) < 0.02) following = false;
    place();
  });

  // ---- 竖屏装不下横着的奁：退远一点、抬高一点
  const WIDE: Record<string, number> = { ding5: 1.5, zheng5: 1.75, you5: 1.45, zuo5: 1.45, pan5: 1.6, gai5: 1.6, quan5: 1.5 };
  const baseOf = new Map<string, { dist: number; distMax: number }>();
  let fit = '';
  const fitDesk = () => {
    const p = window.innerWidth / window.innerHeight < 0.85;
    // 盖子没掀，站近些看；掀起来高了一截，再退开
    const up = has(F.lid);
    // 该推圆座了：再退一步、看低一点，圆座前沿整个露在字幕上头
    const push = up && rackReady(has) && now().turn < TURN_N;
    if (fit === (fit = `${p}${up}${push}`)) return;
    an.pitch = p ? 0.36 : AN.pitch;
    an.dist = p ? (up ? 17.5 : 16) : push ? 14.2 : up ? AN.dist : 11.2;
    an.target.y = push ? 2.15 : AN.target.y;
    an.distMax = p ? 25 : 18;
    for (const [id, k] of Object.entries(WIDE)) {
      const v = rig.views.get(id)!;
      if (!baseOf.has(id)) baseOf.set(id, { dist: v.dist, distMax: v.distMax! });
      const b = baseOf.get(id)!;
      v.dist = p ? b.dist * k : b.dist;
      v.distMax = p ? b.distMax * k : b.distMax;
    }
    jia.look();
    // 读档是先建关、后定机位的，这时候还没有「眼下的机位」
    if (rig.current) rig.refit(rig.current);
  };
  fitDesk();
  window.addEventListener('resize', fitDesk);

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    const onRack = has(L5_SAVE.lens);
    const items = state.items.filter((i) => L5_KEEP.includes(i) && !(i === 'lens' && onRack));
    if (!onRack && !items.includes('lens')) items.unshift('lens');
    state.items = items;
    hud.setLens(!onRack, false);
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    ctx.l4?.dormant();
    // 正午：书斋其余地方照旧压在阴影里，烛不点；光只从南窗来
    const m = room.mood;
    m.key = 0.12;
    m.fill = 0.1;
    m.hemi = 0.2;
    m.env = 0.3;
    m.moon = 0.02;
    m.candle = 0.12;
    m.dust = 1.6;
    m.wall.setRGB(1.06, 0.98, 0.88);
    room.applyMood();
    room.moonDisc(false);
    stage.grade.uniforms.uWarm.value = 0.15;
    stage.grade.uniforms.uVignette.value = 1;
    stage.grade.uniforms.uLensMask.value = 0;
    stage.renderer.toneMappingExposure = 1.35;
    st.setOn(1);
    lamp.visible = rim.visible = true;
    light();
    // 透光镜在这一关里是一件要拿在手上用的东西：点它就拿起来，再点一下才细看
    inv.readers.set('lens', () => {
      if (!active() || inv.held === 'lens') return inv.examine('lens');
      inv.held = 'lens';
      sfx.tick();
      inv.refresh();
    });
  };
  /** 照存档把每一件落到该在的样子 */
  const restore = () => {
    zuo.set(now().turn);
    zuo.fold();
    aim();
    jia.restore();
    if (has(F.bloom)) fin.opened();
    st.setGlory(has(F.bloom) && !has(F.finale) ? 1 : 0);
    if (has(F.finale)) st.setHour(0.9);
  };

  ctx.startL5 = passage(ctx, 5, 'an5', () => {
    begin();
    carry();
    restore();
  });

  let shown8 = false;
  const sleep = () => {
    env.busy.on = true;
    st.setOn(0);
    lamp.visible = rim.visible = false;
    lamp.intensity = rim.intensity = 0;
    jia.shine(0);
    inv.readers.delete('lens');
  };
  /** 合好了的样子：镜子已经收走，盖着盖，门、抽屉、侧板都合着 */
  const closed = () => {
    zuo.set(TURN_N);
    st.setHour(0.9);
    aim();
    relic.settle(0);
  };
  const relic = relic5(env, {
    gai, men, ti, ce, jia, fin,
    lamps: [[lamp, LAMP * 0.6], [rim, RIM * 0.6]],
    lampFor: (yaw) => {
      if (lampYaw === yaw - ASIDE) return;
      lampYaw = yaw - ASIDE;
      place();
    },
    view: { target: V(HOME[0], 2.5, HOME[2]), yaw: FACE_SUN + 0.35, pitch: 0.24, dist: 11.5 },
    near: { target: V(HOME[0], SEAT.top + RACK.y + 0.4, HOME[2] + RACK.z - 0.2), yaw: FACE_SUN + 0.2, pitch: 0.42, dist: 4.2 },
  });
  ctx.l5 = {
    dormant() {
      if (shown8) return;
      sleep();
    },
    // 第八关夜里：镜案和合好了的奁还在那儿，日光、窗格光、光柱都不亮，也不收输入
    show8() {
      sleep();
      shown8 = true;
      closed();
      st.root.visible = true;
    },
  };
  ctx.relics[5] = relic;

  if (started() && !over()) {
    hud.clearEnded();
    begin();
    carry();
    restore();
    if (has(F.finale)) {
      hud.setChrome(false);
      rig.snap('an5');
      hud.setEnded(nextChapter(ctx, 6));
    } else {
      // 花影正对上的时候关了页面：接着演
      void wait(1.2).then(check);
    }
  }

  stage.onUpdate(() => {
    if (over() && st.root.visible && !shown8) sleep();
  });
}
