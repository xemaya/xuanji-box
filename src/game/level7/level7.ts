import { nextChapter, passage } from '../passage';
import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { padMat } from '../repair';
import type { Room } from '../room';
import { setupArm } from './arm7';
import { setupBack } from './back7';
import { setupBring } from './bring7';
import { setupCap } from './cap7';
import { setupChest } from './chest7';
import { holdStill, type L7Env, NEAR } from './env7';
import { buildFigure } from './figure7';
import { angOf, setupFinale } from './finale7';
import { ITEMS7 } from './items7';
import { setupJia } from './jia7';
import { fixed, GAP_NAME, hintsL7, holding, homeL7, L7_FLAG, L7_ITEM, L7_SAVE, migrateL7, type Part, PARTS, POSE_TARGET, readJia, readJing, waiting, whole } from './logic';
import { setupMirror } from './mirror7';
import { setupMoves } from './moves7';
import { relic7 } from './relic7';
import { V } from './shell7';
import { setupSkirt } from './skirt7';
import { applySun, buildStation7, roomShadows, F, FACE_WINDOW, SCREEN, STAND_YAW, SUN_POWER } from './station7';
import { setupVoice } from './voice7';

/**
 * 第七关《机心》：书斋西南角、西窗下一具散了的机关铜人（设计见 docs/levels/L7/DESIGN.md「2026-12-24 修好它」，纯逻辑在 ./logic.ts）。
 * 胸膛敞着，五脏不见了；东西都藏在它自己身上，装回一件它多一样本事，再用那样本事够到下一件：
 *   玉环 → 裙门（skirt7）→ 肾 → 抬脚 → 扇 → 右手 ───────────────┐
 *   六片甲（jia7）→ 脾 → 手 ┬→ 背板（back7）→ 肺 → 护心镜（mirror7）→ 心 ┼→ 自己舞一段 → 取出木心 → 日落（finale7）
 *   后腰的铜条 ─────────────┴→ 帽翅、帽盖（cap7）→ 肝 → 眼睛 ─────┘
 */

/** 这一关带进来的东西 */
const L7_KEEP = ['lens', ...PARTS];
/** 本关的曝光（交接契约：谁开局谁设） */
const L7_EXPOSURE = 1.3;
/** 黄钟管那束光：开局压到管身微亮、光柱没了 */
const HZ_WEAK = 0.12;

export function hints7(ctx: Ctx): string[] {
  const has = (f: string) => ctx.state.has(f);
  return hintsL7(has, { jia: readJia(ctx.state.get(L7_SAVE.jia, 0), has), jing: readJing(ctx.state.get(L7_SAVE.jing, null), has) }, ctx.rig.current.id);
}

export function buildLevel7(ctx: Ctx, room: Room): void {
  const { state, input, hud, rig, stage, inv } = ctx;

  // 旧版（2026-12-22 以前）的存档先换成这一版的
  const old = migrateL7(state.flags, state.items);
  if (old) {
    state.flags = old.flags;
    state.items = old.items;
    state.save();
  }
  const has = (f: string) => state.has(f);
  const on = (p: Part) => has(fixed(p));
  const started = () => has(L7_FLAG.start);
  /** 还在找、还在装：七样都装齐了，就只剩屏前那一臂和胸口那颗心（finale7） */
  const active = () => started() && !whole(has);

  // =====================================================================
  //  器物
  // =====================================================================
  const st = buildStation7(ctx);
  const fig = buildFigure(ctx.mats);
  st.seat.add(fig.root);
  // 第七关开关之前整个角落不显示（第六关的机位看不到这里，可是省得多算一份阴影）
  st.root.visible = started();

  // =====================================================================
  //  机位：绕着铜人转一整圈，点哪儿凑近哪儿
  // =====================================================================
  /** 铜人自己的坐标（正对着人站时）→ 世界坐标 */
  const W = (v: THREE.Vector3) => v.applyAxisAngle(V(0, 1, 0), STAND_YAW).add(F);
  const PI = Math.PI;
  const hall = rig.add({ id: 'hall7', parent: null, target: W(V(0, 3.12, 0)), yaw: STAND_YAW + 0.3, pitch: 0.09, dist: 12.4, yawRange: Infinity, pitchMin: -0.12, pitchMax: 0.75, distMin: 8, distMax: 15.2 });
  const near = (id: string, label: string, at: THREE.Vector3, yaw: number, pitch: number, dist: number, o: { yawRange?: number; pitchMin?: number; pitchMax?: number } = {}) =>
    rig.add({ id, parent: 'hall7', target: W(at), yaw: STAND_YAW + yaw, pitch, dist, yawRange: o.yawRange ?? 0.6, pitchMin: o.pitchMin ?? -0.2, pitchMax: o.pitchMax ?? 0.75, distMin: dist * 0.5, distMax: dist * 1.35, label });
  near('xiong7', '胸腹', V(0, 4.06, 0.1), 0, 0.06, 3.3);
  near('yao7', '裙前', V(0, 2.2, 0.45), -0.1, 0.1, 4.6);
  near('houyao7', '后腰', V(0, 3.05, -0.45), PI - 0.12, 0.2, 2.9);
  near('bei7', '背后', V(0.12, 3.95, -0.45), PI - 0.2, 0.12, 4.2, { yawRange: 0.7 });
  near('tou7', '头', V(0, 5.42, -0.05), -0.5, 0.26, 3.9, { yawRange: 1.3, pitchMax: 0.95 });
  near('ding7', '头顶', V(0, 5.62, -0.08), -0.95, 0.72, 2.9, { yawRange: 1.3, pitchMin: 0.35, pitchMax: 1.25 });
  // 护臂要绕着看：从身前转到身后
  near('bi7', '左臂', V(1.36, 3.3, 0.03), 1.02, 0.12, 1.75, { yawRange: 2.2 });
  near('shou7', '右手', V(-1.6, 2.72, 0.2), -0.42, 0.14, 2.7);
  // 身侧：正面碰了后腰铜条露出来的那一头，从这儿绕过去
  near('ce7', '身侧', V(-0.25, 3.0, -0.2), -PI / 2 - 0.1, 0.14, 4.4);
  near('jiao7', '脚下', V(-0.28, 0.98, 0.62), -0.25, 0.42, 2.9, { pitchMin: 0.08 });
  near('jing7', '护心镜', V(0, 4.55, 0.5), 0, 0.02, 0.9, { yawRange: 0.5 });
  // 看完镜子退一步，先退到胸腹
  rig.views.get('jing7')!.parent = 'xiong7';
  /** 看它两只手、一身金线 */
  near('shang7', '上身', V(0, 3.95, 0), 0.22, 0.08, 6.6);
  /** 舞罢取心：它朝着西窗，胸口又开着 */
  const own = (id: string, at: THREE.Vector3, yaw: number, pitch: number, dist: number, o: Partial<{ yawRange: number; pitchMin: number; pitchMax: number; label: string; orbit: boolean }> = {}) =>
    rig.add({ id, parent: 'hall7', target: at, yaw, pitch, dist, yawRange: 0.4, pitchMin: -0.1, pitchMax: 0.5, distMin: dist * 0.55, distMax: dist * 1.35, ...o });
  own('kou7', F.clone().add(V(Math.sin(FACE_WINDOW) * 0.2, 4.3, Math.cos(FACE_WINDOW) * 0.2)), FACE_WINDOW - 0.25, 0.04, 4.9, { label: '胸口' });
  /** 取了心，绕到它右后方，看它把扇子收进后领口：右手、后领、西窗都在画里 */
  own('ling7', F.clone().add(V(-Math.cos(FACE_WINDOW) * 0.55, 4.45, Math.sin(FACE_WINDOW) * 0.55)), FACE_WINDOW - 2.45, 0.13, 6.9, { label: '领口' });
  /** 看它舞：铜人在右、漆屏上的影子在左，都在画里 */
  own('wu7', F.clone().add(V(-4.6, 2.85, -3)), 0.5, 0.1, 18, { yawRange: 0.12, label: '舞' });
  // 终章：镜头站在窗这一侧，落日最后一道红光平平地打在它脸上、手上。往下俯：书斋全景图的窗里画着一轮月亮，平视会入画
  own('mo7', F.clone().add(V(0.9, 3.75, 0.2)), -0.44, 0.17, 9.2, { yawRange: 0.6, pitchMin: 0.08, label: '西窗' });

  const busy = { on: false };
  const moves = setupMoves(ctx, fig);
  const a2 = new THREE.Vector2();
  const px = new THREE.Vector3();
  const onScreen = (w: THREE.Vector3) => {
    px.copy(w).project(stage.camera);
    return new THREE.Vector2(px.x * window.innerWidth, -px.y * window.innerHeight).multiplyScalar(0.5);
  };
  let finale: ReturnType<typeof setupFinale> | null = null;
  /** 人站在它哪一面：1 正对着，-1 在背后 */
  const side = () => Math.cos(Math.atan2(stage.camera.position.x - F.x, stage.camera.position.z - F.z) - STAND_YAW);
  const sight = new THREE.Raycaster();
  const env: L7Env = {
    ctx, fig, moves, has, on, active, busy,
    part: (id) => ({ name: ITEMS7[id].name, gap: GAP_NAME[id as Part], fixed: fixed(id as Part) }),
    after: () => finale!.after(),
    async watch(view, act, dur = 1.1) {
      await rig.go(view, dur);
      await act();
    },
    along: (a, b) => {
      const p = onScreen(a);
      const d = onScreen(b).sub(p);
      // 正冲着人翻过来的，屏上只挪一点点：当它往上走六十个像素
      if (d.length() < 60) d.y < 20 ? d.setLength(Math.max(d.length(), 1)).add(a2.set(0, -60)).setLength(60) : d.setLength(60);
      const l2 = d.lengthSq();
      return (dx, dy) => [(dx * d.x + dy * d.y) / l2, Math.abs(dx * d.y - dy * d.x) / l2];
    },
    stir: () => {},
    behind: () => side() < 0.1,
    clear: (ray, far) => {
      sight.ray.copy(ray);
      sight.far = Math.max(0, far - 0.02);
      return !sight.intersectObjects(fig.solid, false).length;
    },
    bring: () => false,
  };

  // =====================================================================
  //  各处机关
  // =====================================================================
  const voice = setupVoice(ctx, fig);
  const skirt = setupSkirt(env);
  const jia = setupJia(env);
  const back = setupBack(env, skirt);
  const cap = setupCap(env);
  const mirror = setupMirror(env, voice);
  const chest = setupChest(env, voice, { plates: () => jia.close(0.12), cap: cap.close });
  setupArm(env, skirt.palm);
  setupBring(env);
  finale = setupFinale(env, room, st, {
    voice,
    // 手先动：六片甲啪啪扣上；裙门、帽盖、镜盒跟着，一声接一声
    shut: async () => {
      const slam = async (wait0: number, f: () => Promise<void>) => {
        await tween(wait0, () => {}, ease.linear);
        await f();
      };
      await Promise.all([
        jia.close(),
        slam(0.5, async () => {
          await tween(0.6, (k) => skirt.setSkirt(1 - k), ease.in);
          ctx.sfx.latch();
        }),
        slam(0.95, cap.close),
        slam(1.25, mirror.close),
      ]);
    },
  });

  holdStill(st.root, busy);

  // =====================================================================
  //  点哪儿凑近哪儿：每一处一块区，近处看得见别处的，直接走过去
  // =====================================================================
  const zone = (parent: THREE.Object3D, size: [number, number, number], at: THREE.Vector3) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), padMat());
    m.userData.noShadow = true;
    m.position.copy(at);
    parent.add(m);
    return m;
  };
  const T = fig.torso;
  // 身子是一圈薄盒子，不分前后的话，点肚子会点穿到后背去
  const front = () => side() > -0.1;
  const behind = env.behind;
  const ZONES: [string, THREE.Object3D, (() => boolean)?][] = [
    ['xiong7', zone(T, [1.5, 1.4, 0.5], V(0, 3.76, 0.12)), front],
    ['jing7', zone(T, [0.46, 0.46, 0.2], V(0, 4.55, 0.5)), front],
    ['yao7', zone(T, [1.7, 2.3, 0.9], V(0, 1.95, 0.42)), front],
    ['houyao7', zone(T, [1.4, 1.2, 0.5], V(0, 2.75, -0.4)), behind],
    ['bei7', zone(T, [1.4, 1.3, 0.5], V(0, 3.98, -0.38)), behind],
    ['tou7', zone(fig.head, [2.4, 1.5, 0.95], V(0, 0.6, -0.05))],
    ['bi7', zone(fig.arms.L.fore, [0.62, 1.0, 0.62], V(0, -0.42, 0))],
    ['shou7', zone(fig.arms.R.hand, [0.8, 1.0, 0.8], V(0, -0.15, 0)), () => !holding(has)],
    ['jiao7', zone(fig.turn, [2.1, 0.7, 1.4], V(0, 0.72, 0.5)), front],
  ];
  // 反手拽着背板的时候，点那只手也是往背后走
  ZONES.push(['bei7', zone(fig.arms.R.hand, [0.8, 1.0, 0.8], V(0, -0.15, 0)), () => holding(has)]);
  const close7 = [...NEAR, 'jing7'];
  for (const [view, mesh, when] of ZONES)
    for (const from of ['hall7', ...close7]) if (from !== view) input.addZone(mesh, view, from, () => active() && !busy.on && (!when || when()));
  input.addZone(zone(T, [1.7, 2.0, 1.3], V(0, 4.1, 0.2)), 'kou7', 'hall7', () => has(L7_FLAG.wu) && !has(L7_FLAG.xin));
  // 舞到差一臂停着的时候：退到总览，点它、点漆屏都回到屏前
  input.addZone(zone(T, [3.4, 5.4, 2.4], V(0, 3.4, 0)), 'wu7', 'hall7', () => waiting(has));
  input.addZone(zone(st.screen, [SCREEN.w, SCREEN.h, 0.2], V(0, 0, 0)), 'wu7', 'hall7', () => waiting(has));

  // 竖屏：横向视角只有横屏的三分之一，横着铺开的几处退远
  const TALL: Record<string, number> = { hall7: 0.94, xiong7: 1.75, yao7: 1.35, houyao7: 1.9, bei7: 1.5, tou7: 1.4, ding7: 1.5, shang7: 1.6, bi7: 1.25, shou7: 1.25, jiao7: 1.5, jing7: 1.7, kou7: 1.6, ce7: 1.4, ling7: 1.5, wu7: 1.75, mo7: 1.32 };
  const base = new Map(Object.keys(TALL).map((id) => [id, { ...rig.views.get(id)! }]));
  let tall: boolean | null = null;
  const fit = () => {
    const p = window.innerWidth / window.innerHeight < 0.85;
    if (p === tall) return;
    tall = p;
    for (const [id, k] of Object.entries(TALL)) {
      const v = rig.views.get(id)!;
      const b = base.get(id)!;
      v.dist = b.dist * (p ? k : 1);
      v.distMax = b.distMax! * (p ? k : 1);
      v.distMin = b.distMin! * (p ? Math.min(k, 1.2) : 1);
      rig.refit(v);
    }
    hall.pitch = p ? 0.14 : 0.09;
  };
  fit();
  window.addEventListener('resize', fit);

  // =====================================================================
  //  光：斜阳从西窗来；补光跟着看的人绕，绕到哪一侧，哪一侧就读得出来
  // =====================================================================
  const FILL = 46;
  const RIM = 1.1;
  const FILL_AT = F.clone().setY(4.6);
  let lampYaw = STAND_YAW + 0.3;
  const RIM_YAW = Math.atan2(-8, -12);
  let rimBack = 1;
  const aim = () => {
    st.fill.position.set(FILL_AT.x + Math.sin(lampYaw) * 6.2, 6.6, FILL_AT.z + Math.cos(lampYaw) * 6.2);
    // 冷边：正面看它从身后来（站定不动）。绕到背后，它让到铜人的身侧去、亮一些，肩、臂、裙的轮廓才勾得出来
    const back = THREE.MathUtils.smoothstep(-Math.cos(lampYaw + 0.55 - STAND_YAW), 0.1, 0.8);
    const a = RIM_YAW + 1.45 * back;
    st.rim.position.set(F.x + Math.sin(a) * 14.4, F.y + 10 - 3 * back, F.z + Math.cos(a) * 14.4);
    rimBack = 1 + 2.2 * back;
  };
  aim();
  /** 凑近了，光收一收，铜件不发白 */
  let close = 0;
  /** 斜阳此刻收到几成 */
  let glow = 1;

  // =====================================================================
  //  进关、读档
  // =====================================================================
  const carry = () => {
    state.items = state.items.filter((i) => L7_KEEP.includes(i) || (i === L7_ITEM.xin && has(L7_FLAG.xin)));
    if (has(L7_FLAG.xin) && !state.items.includes(L7_ITEM.xin)) state.items.push(L7_ITEM.xin);
    state.save();
    inv.drop();
    inv.refresh();
  };
  const quiet = roomShadows(stage.scene, st.root);
  const begin = () => {
    ctx.l6?.dormant();
    // 申时：书斋其余地方沉暗，光只从西窗来
    const m = room.mood;
    m.key = 0.14;
    m.fill = 0.2;
    m.hemi = 0.38;
    m.env = 0.4;
    m.moon = 0.02;
    m.candle = 0.2;
    m.dust = 1.5;
    m.wall.setRGB(1.12, 0.9, 0.72);
    room.applyMood();
    // 申时是白天：四壁全景图窗里画的那轮月亮压掉
    room.moonDisc(false);
    stage.grade.uniforms.uWarm.value = 0.35;
    stage.grade.uniforms.uVignette.value = 1;
    stage.grade.uniforms.uLensMask.value = 0;
    stage.renderer.toneMappingExposure = L7_EXPOSURE;
    // 斜阳只有一盏：接过第六关那盏，调到申时（结局以后是日落）
    const sun = ctx.l6?.sun();
    if (sun) applySun(sun, has(L7_FLAG.finale) ? 1 : 0);
    room.hour('日落', has(L7_FLAG.finale) ? 1 : 0);
    ctx.l6?.hz(HZ_WEAK);
    quiet(true);
    st.fill.intensity = FILL;
    st.rim.intensity = RIM;
    st.root.visible = true;
  };
  const restore = () => {
    // 心取出来了、日落还没演完：落到日落以后
    if (has(L7_FLAG.xin) && !has(L7_FLAG.finale)) state.set(L7_FLAG.finale);
    moves.settle();
    skirt.settle();
    jia.settle();
    back.settle();
    cap.settle();
    mirror.settle();
    chest.settle();
    finale!.settle();
    if (whole(has)) skirt.setSkirt(0);
  };

  ctx.startL7 = passage(ctx, 7, 'hall7', () => {
    begin();
    carry();
    restore();
  });

  ctx.l7 = {
    dormant() {
      busy.on = true;
      quiet(false);
      st.fill.intensity = 0;
      st.fill.visible = false;
      lampYaw = STAND_YAW + 0.3;
      aim();
      voice.see(0);
      voice.dark(true);
      moves.breathe(false);
      // 第八关里玉环不管事了：收起来，免得还有人去拉
      fig.sash.root.visible = fig.sash.silk.visible = false;
      // 收场时伸出去的手放下来，扇子还给它
      moves.free();
      fig.fanTo('hand');
      moves.grip(1);
    },
    // 第八关的把手（只在 l8_start 以后由第八关用；第七关自己不用）：铜人和它站的那一角交给第八关摆
    figure: () => ({ fig, root: st.root, fill: st.fill, rim: st.rim }),
  };

  // =====================================================================
  //  每帧
  // =====================================================================
  /**
   * 竖屏退远了，镜头会退进南墙那排书柜里（柜面 z ≈ 40.7）：柜子的隔板贴着镜头，整屏发黑。
   * 镜头不动，把近裁面推到柜子前面——镜头到柜面这一段除了柜子什么都没有
   */
  const SOUTH = 40.2;
  const CLIP = stage.camera.near;
  const dir = new THREE.Vector3();
  const nearFit = () => {
    const cam = stage.camera;
    const over = cam.position.z - SOUTH;
    const n = over > 0 && cam.getWorldDirection(dir).z < -0.6 ? Math.max(CLIP, over / -dir.z) : CLIP;
    if (Math.abs(cam.near - n) < 1e-4) return;
    cam.near = n;
    cam.updateProjectionMatrix();
  };
  /** 第八关排在本关后面建，建的时候拿铜人量过挂点：头一帧照本关的样子再摆一遍 */
  let again = true;
  let lensSaid = false;
  stage.onUpdate((dt) => {
    if (!started() || !st.root.visible || has('l8_start')) return;
    if (again) {
      again = false;
      restore();
    }
    nearFit();
    moves.update(dt);
    voice.follow(moves.seen);
    // 补光跟着人绕，慢半拍；差得不多就不动
    const cam = stage.camera.position;
    const want = Math.atan2(cam.x - F.x, cam.z - F.z) - 0.55;
    const off = Math.atan2(Math.sin(want - lampYaw), Math.cos(want - lampYaw));
    if (Math.abs(off) > 0.02) {
      lampYaw += off * (1 - Math.exp(-dt * 2.6));
      aim();
      if (!has(L7_FLAG.finale)) st.rim.intensity = RIM * rimBack;
    }
    // 背后没有斜阳，光不收
    const to = ['hall7', 'bei7', 'houyao7', 'ce7'].includes(rig.current.id) ? 0 : 1;
    if (Math.abs(to - close) > 1e-3 && !has(L7_FLAG.finale)) {
      close += (to - close) * (1 - Math.exp(-dt * 3.5));
      st.fill.intensity = FILL * (1 - 0.35 * close);
    }
    // 斜阳扫在金边上，凑近了会糊成一片白：近处把它收到四成（裙前正对着它，收到一成），退开、起舞时照旧
    const sun = has(L7_FLAG.finale) ? null : ctx.l6?.sun();
    const at = rig.current.id;
    const dim = at === 'kou7' && !has(L7_FLAG.xin) ? 0.35 : !close7.includes(at) ? 1 : at === 'yao7' ? 0.1 : 0.4;
    if (sun && Math.abs(dim - glow) > 1e-3) {
      glow += (dim - glow) * (1 - Math.exp(-dt * 3.5));
      sun.light.intensity = SUN_POWER * glow;
    }
    if (ctx.lensOn && !lensSaid && active()) {
      lensSaid = true;
      hud.say('镜里，空着的地方浮出一件件淡淡的影子。', 4);
    }
  });

  // =====================================================================
  //  漆屏上的银片：舞姿朝着西窗、从光那边投影，生成一次
  // =====================================================================
  {
    const vis = st.root.visible;
    st.root.visible = true;
    fig.turn.rotation.y = FACE_WINDOW;
    fig.apply(angOf(POSE_TARGET));
    fig.skirt.set(0);
    fig.setDoors(0);
    const wing = fig.feet.R.visible;
    const fan = fig.arms.R.fan!.root;
    const held = fan.visible;
    fig.feet.R.visible = fan.visible = true;
    st.bake(fig);
    fig.feet.R.visible = wing;
    fan.visible = held;
    st.root.visible = vis;
  }

  // 第八关开始以后，读档由第八关摆（灯、机位、铜人、物品栏、结局按钮都归它）
  const l8 = has('l8_start');
  if (started() && !l8) {
    // 第六关读档时摆出它的结局（结局按钮、机位）：第七关开始以后收掉
    hud.clearEnded();
    begin();
    carry();
    restore();
    rig.snap(has(L7_FLAG.finale) ? 'mo7' : homeL7(has));
  } else restore();
  if (has(L7_FLAG.finale) && !l8) {
    hud.setChrome(false);
    hud.setEnded(nextChapter(ctx, 8));
  }

  ctx.relics[7] = relic7(env, {
    voice,
    lines: chest.lines,
    heart: chest.heart,
    lamps: [[st.fill, FILL], [st.rim, RIM]],
    view: { target: W(V(0, 3.3, 0)), yaw: STAND_YAW + 0.25, pitch: 0.08, dist: 11 },
    near: { target: W(V(-0.1, 4.35, 0.6)), yaw: STAND_YAW + 0.1, pitch: 0.06, dist: 4.4 },
  });
}
