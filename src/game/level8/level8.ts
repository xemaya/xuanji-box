import { goHome } from '../ctx';
import { buildComparison } from './compare8';
import { mapHints, PLATE8, armOf } from './logic';
import { passage, closing } from '../passage';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ease, lerp, tween, wait } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { buildLens, ITEMS } from '../items';
import { canvasTex, FONT_KAI } from '../mats';
import { ANG } from '../level7/figure7';
import { L7_ITEM } from '../level7/logic';
import { SCREEN } from '../level7/station7';
import { DIPPER } from '../puzzles/top';
import type { Room } from '../room';
import {
  AIM,
  R_ARM_START,
  ziPauses,
  FACE_MARK,
  ARMILLARY,
  BOX_TOP,
  COLUMN,
  HOLD_SAY,
  HOURS,
  L8_FACE,
  L8_FLAG,
  L8_HOLD,
  L8_LIT,
  L8_SAVE,
  NIGHT,
  NIGHT_SEC,
  SAY,
  XY_TOP,
  ZI,
  castFixed,
  castHand,
  fakeSay,
  handAt,
  handMirrorN,
  hintsL8,
  l8InColumn,
  nightAt,
  type NightOpt,
  onPlate,
  restoreL8,
  savePose,
  zhaoHit,
  type St8,
  type V3,
  JINGTAI_K,
  JINGTAI_SEAT,
  ZUO_K,
} from './logic';
import { L5_DESK } from '../level5/logic';
import { buildMoon8, MARK_AT } from './moon8';
import { dressScreen } from './screen8';
import { chartOfSky } from './starmap';
import { useL8Tex } from './tex8';

/**
 * 第八关《尘封》（终章）。设计见 docs/levels/L8/DESIGN.md，纯逻辑在 logic.ts，光在 moon8.ts。
 *
 * 器物全是前几关的：铜人（第七关，ctx.l7.figure()）、小样（第三关，ctx.l3.run / chime）、匣子（第一关，ctx.l1.seal、ctx.l1Drawer）。
 * 这些把手都是别关「只加不改」挂上来的，只在 l8_start 立了以后用。
 *
 * 一夜（诚实条件 1）：放水以后小样从酉走到寅，11 秒一口气走完，夜里什么都扳不动；走完回拨到酉 1.2 秒。
 * 只有第一夜镜头跟着月光走；之后不抢镜头。照匣只在走夜的子正判（诚实条件 2）。
 * 月光要落的六处开局就印在屋里（moon8.ts 的 marks），一夜只是把它们点亮一遍；屏幕底下没有按钮，点水钟就放水（2026-12-22）。
 */

export function hints8(ctx: Ctx): string[] {
  if (ctx.state.has(PLATE8.pending) && !ctx.state.has(L8_FLAG.zhao)) return [...mapHints];
  return hintsL8(
    (f) => ctx.state.has(f),
    <T>(k: string, d: T): T => ctx.state.get<T>(k, d),
  );
}

/** 递镜时接师父的绝笔。开发版仍能用 ?line=1|2 切换早期文案。 */
const LINES: Record<string, string[]> = {
  '1': ['「星是客。人也是客。」'],
  '2': ['「光陰者，百代之過客也。」'],
  '3': ['铜人开口，竟是师父的语气。', '「那夜我只来得及记下一颗。往后的天，你替我看。」'],
};

/** 面向 f 时转座的角度（第七关的约定：局部 +Z 转到朝那边，ψ = 方位 + π） */
const yawOf = (f: number) => ((f * 45 + 180) * Math.PI) / 180;
const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
/** 镜子的镜面朝 +Z（items.ts 的 buildLens） */
const Z = new THREE.Vector3(0, 0, 1);

export function buildLevel8(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const has = (f: string) => state.has(f);
  const get = <T>(k: string, d: T): T => state.get<T>(k, d);
  const started = () => has(L8_FLAG.start);
  const handle = ctx.l7?.figure?.();
  if (!handle) return;
  const { fig } = handle;
  const scene = stage.scene;
  const root = new THREE.Group();
  root.name = 'level8';
  root.visible = false;
  scene.add(root);

  // =====================================================================
  //  星图、光
  // =====================================================================
  const chart = chartOfSky(room.sky);
  const ceilChart = chartOfSky(room.sky, 180);
  const moon = buildMoon8(ctx, room, chart, ceilChart, root);
  stage.onUpdate((dt, t) => { if (root.visible) moon.update(dt, t); });

  // =====================================================================
  //  机位
  // =====================================================================
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const F = v3([24, 0, 18]);
  /**
   * 入关：从东边高处往西看整间书斋——匣子在前，小样在左后，铜人在右后（自由环绕）。
   * 视角只有 36°、书斋半径 46：一个机位装不下全部，镜案、指南车转过去看
   */
  // 书斋：开局第一眼。匣子占画宽四成（ART 二：远景 ≥1/3），背后是浑仪、小样和亮着烛的书架；第七关的漆屏挪出画面（美术评审 r1 第 5 条）。拉远到 36 看全屋
  // 书斋：匣子居中，左上条案上的小样，右边铜人那扇漆屏（铜人在屏后），三处一屏看全（G5 冷玩 r1：找不到铜人、找不到小样）。
  // 偏航给有限的 ±π：拖起来比无限环绕慢一半多（无限环绕一像素 0.0055 弧度，拖 200 像素转 63°，r1 说「一拖跳得太大」），退回来总是这一屏
  rig.add({ id: 'an8', parent: null, target: V(8, 2, 4), yaw: -1.3, pitch: 0.34, dist: 26, yawRange: Math.PI, pitchMin: 0.25, pitchMax: 1.1, distMin: 14, distMax: 36, label: '书斋' });
  // 竖屏（G5 第 5 道）：画幅窄，照横屏那样摆，小样在左边沿外、漆屏只露半扇；退远到 34、目标往西挪，三处还在一屏里（匣子小一些）
  // 2026-12-22（冷玩）：原来从正东看，师父的信被匣子挡住，玩家去点水钟旁那张纸。转到东南：匣、信、水钟、地上的窗影、漆屏一屏看全
  const an8Fit = () => {
    const v = rig.views.get('an8');
    if (!v) return;
    const portrait = window.innerWidth < window.innerHeight;
    v.target.copy(portrait ? V(3.5, 2, 2) : V(8, 2, 4));
    v.dist = portrait ? 34 : 26;
    v.distMax = portrait ? 44 : 36;
    rig.refit(v);
  };
  an8Fit();
  window.addEventListener('resize', an8Fit);
  // 书斋机位转不到西南角两架屏风的背后（冷玩 2026-12-12 #3：横拖几下整屏一片黑，只剩右边一条缝）。
  // 那一角立着两样高东西：第五关镜案旁的六扇屏风（x 8.3–9、z 14.4–30.2、顶高 7.8）和第七关的漆屏。镜头绕匣子转的那一圈（远近 21、
  // 俯角 0.3 时半径 20、高 8.2）正从它们中间穿过去：偏航 0.24–0.6 镜头在屏风里面或紧贴它的背面（浏览器里量的：0.31 时左边六成半是黑的，
  // 只剩右边一条看得见书案），0.65–1.07 贴在漆屏的黑漆背板跟前。r2 加过「碰漆屏就把镜头往里收」，只管漆屏、管不到屏风，还慢一帧。
  // 往里收的办法对屏风不好使（它顺着视线立着，收到看不见它要一路扎到匣子跟前），所以直接不让转进去：偏航到 −0.1（镜头在匣子正南、
  // 镜案上方）为止，再往西南拖不动——另一头本来就停在 −4.94（和 1.34 是同一个方向，镜头在小样和铜人之间），砍掉的是两头之间这 82°。
  // 这一扇里没有只有从这儿才看得见的东西：小样、漆屏、浑仪、镜案、指南车都在别的方向上看得到。共用的 rig 只认对称的偏航范围，本关自己挡
  const AN8_YAW_MAX = -0.1;
  {
    const goal = rig as unknown as { gYaw: number };
    stage.onUpdate(() => {
      if (rig.busy || rig.current?.id !== 'an8') return;
      if (goal.gYaw > AN8_YAW_MAX) goal.gYaw = AN8_YAW_MAX;
    });
  }
  /** 铜人：转座、胸口、左臂、左手同框；面南时左手在 +X 一侧，从东南看过去 */
  // 结局（点烛以后）：比操作机位低、近，从匣子东南边看过去，烛在左前方、匣居中，匣顶的灰和前脸的暖光都在一个画面里
  // （美术评审 r1 第 4 条：结局和操作机位分开；G4 往左挪一点，右边沿那卷纸不再切半截进来，r2 不挡第 4 条）。铜人站在匣子西南三十米外，和匣子正面同框只能从它身后远远地看，匣子太小：不带进来（DESIGN 结局 6 写明）
  rig.add({ id: 'fin8', parent: 'an8', target: V(-0.9, 2.0, 0.6), yaw: -0.55, pitch: 0.32, dist: 9.6, yawRange: 0.3, pitchMin: 0.1, pitchMax: 0.6, distMin: 7, distMax: 13, label: '书案' });
  // 结局字卡铺上来时用的那一镜（冷玩 2026-12-12 #11）：和 fin8 同一个方向，目标压到案面以下、退远四成。
  // 字卡排满以后（三行字、「尘 封」、按钮）第一行顶在画面 48% 的地方（1280×800 下量的 y 385），匣子要整个让到那以上：
  // 这一镜匣顶贴着画面上沿、匣脚在 45% 上下，烛在匣子左前。头一版（目标 y 0.3、远近 10.8）匣脚落到 58%，前两行字还压在匣座和匣脚上。
  // 只在点灯以后的字卡那一段用；读档停在结局以后（没有字）照旧是 fin8
  rig.add({ id: 'fin8k', parent: null, target: V(-0.9, -0.25, 0.6), yaw: -0.55, pitch: 0.32, dist: 14.9, yawRange: 0.2, pitchMin: 0.2, pitchMax: 0.45 });
  rig.add({ id: 'ren8', parent: 'an8', target: F.clone().add(V(0.9, 3.1, 0.2)), yaw: 0.42, pitch: 0.16, dist: 11.5, yawRange: 0.8, pitchMin: -0.05, pitchMax: 0.7, distMin: 6, distMax: 14, label: '铜人' });
  rig.add({ id: 'xia8', parent: 'an8', target: V(0, 2.4, 1.2), yaw: 0.2, pitch: 0.55, dist: 9.5, yawRange: 0.9, pitchMin: 0.2, pitchMax: 1.2, distMin: 5, distMax: 12, label: '匣' });
  // 竖屏（G5 评审，主 session 定）：封匣以后那句话指烛，竖屏里案头那支烛在左边沿外。目标往烛那边挪、退远一点，烛和匣都在画里
  const xia8Fit = () => {
    const v = rig.views.get('xia8');
    if (!v) return;
    const portrait = window.innerWidth < window.innerHeight;
    v.target.copy(portrait ? V(-1.1, 2.2, 1.3) : V(0, 2.4, 1.2));
    v.yaw = portrait ? 0 : 0.2;
    v.dist = portrait ? 14.5 : 9.5;
    v.distMax = portrait ? 18 : 12;
    rig.refit(v);
  };
  xia8Fit();
  window.addEventListener('resize', xia8Fit);
  rig.add({ id: 'xy8', parent: 'an8', target: V(20.8, 2.2, -1.8), yaw: 0.45, pitch: 0.3, dist: 10.5, yawRange: 0.8, pitchMin: 0.05, pitchMax: 0.9, distMin: 6, distMax: 14, label: '水钟' });
  rig.add({ id: 'yi8', parent: 'an8', target: V(-19.5, 2.6, -2), yaw: -0.35, pitch: 0.3, dist: 11, yawRange: 0.8, pitchMin: 0.05, pitchMax: 1.0, distMin: 6, distMax: 14, label: '浑仪' });
  // 镜案：从北往南、低一点看能放镜子的两座：承日座是主角（画面右中），西窗下的镜台在左手边，子时月光从南面迎着镜头落下来。
  // 第五关的总览机位在这里不能用：第五关的窗光一灭，那个角度半个画面是黑的。
  // G4（美术评审 r1）：原来退得远，三件小器物一字排开、没有主角，前景的照壁和框子被画框切进来；现在凑近压低，前景只剩案面
  rig.add({ id: 'jing8', parent: 'an8', target: V(1.9, 1.7, 27.1), yaw: 3.05, pitch: 0.26, dist: 6.6, yawRange: 0.6, pitchMin: 0.12, pitchMax: 0.9, distMin: 5.2, distMax: 12, label: '镜案' });
  // 第一夜跟着月光走的机位（一个时辰一个）
  const YE = [
    { target: v3(ARMILLARY), yaw: -0.55, pitch: 0.28, dist: 16 },
    { target: V(0, 1.6, 0.4), yaw: 0.35, pitch: 0.5, dist: 14 },
    // 亥：指南车和落在车旁的窗棂月影，凑近到车占画宽四分之一（美术评审 r1 第 3 条）
    { target: V(-17.4, -0.2, 13.2), yaw: -0.5, pitch: 0.42, dist: 5.2 },
    // 子：铜人和它左手边那道月柱（漆屏在它东北，从南偏东看过去屏在身后当底）
    { target: V(24.8, 5, 17.6), yaw: 0.25, pitch: 0.22, dist: 14 },
    { target: V(20.5, 1.2, -1.5), yaw: 0.6, pitch: 0.42, dist: 15 },
    // 寅：西窗下地上的窗棂月影，退远一点把条案腿、案上的烛和书架带进来（美术评审 r1 第 2 条）
    { target: V(31, -6, 2), yaw: -0.5, pitch: 0.45, dist: 19 },
  ];
  YE.forEach((y, i) => rig.add({ id: `ye8_${i}`, parent: null, ...y, yawRange: 0.2, pitchMin: -0.2, pitchMax: 1.2 }));
  /** 子正以后仰视：从匣子边低低往上看，铜人举着的手在画面一角 */
  // 仰视：从铜人西南边的低处往东北上方看：铜人（右下）、月柱、藻顶上的星，左边远处是角宿和客星
  rig.add({ id: 'zi8', parent: null, target: V(10.3, 14.7, 11.6), yaw: 0.925, pitch: -0.436, dist: 30, yawRange: 0.3, pitchMin: -0.8, pitchMax: 0.2 });
  /** 照匣那一下：看着天盘 */
  rig.add({ id: 'pan8', parent: null, target: V(0.3, 3.4, 0.2), yaw: 0.55, pitch: 0.95, dist: 6.2, yawRange: 0.3, pitchMin: 0.6, pitchMax: 1.3 });

  // 全景里点哪处凑近哪处
  const zone = (view: string, at: THREE.Vector3, size: THREE.Vector3) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial());
    m.position.copy(at);
    root.add(m);
    input.addZone(m, view, 'an8', () => started());
  };
  zone('ren8', F.clone().add(V(0.5, 3, 0)), V(5, 7, 5));
  {
    // 书斋里看过去铜人在漆屏后面：整扇屏也通铜人（G5 冷玩 r1「看不出屏风点得进去」）
    // 往下多盖 7：屏心下面那条锦纹裙板和屏脚也算（竖屏里点在裙板上没反应，G5 第 5 道）
    const m = new THREE.Mesh(new THREE.BoxGeometry(SCREEN.w, SCREEN.h + 7, 1), new THREE.MeshBasicMaterial());
    m.position.copy(SCREEN.c).add(V(0, -3.5, 0));
    m.rotation.y = Math.atan2(SCREEN.n.x, SCREEN.n.z);
    root.add(m);
    input.addZone(m, 'ren8', 'an8', () => started());
  }
  {
    // 书斋地毯上那圈窗影：点了告诉人它是什么（别处的印子在器物的机位里，点了照旧走近）
    const at = MARK_AT[MARK_AT.length - 1];
    const m = new THREE.Mesh(new THREE.CylinderGeometry(at.r, at.r, 0.1, 24), new THREE.MeshBasicMaterial({ visible: false }));
    m.position.set(...at.at);
    root.add(m);
    input.add(m, { name: '地上的窗影', views: ['an8'], enabled: () => started() && !busy && !has(L8_FLAG.zhao), onClick: () => hud.say(SAY.mark, 4) });
  }
  zone('xia8', V(0, 1.6, 0.6), V(5.2, 3.6, 4.6));
  zone('xy8', V(20.8, 2.5, -1.8), V(6, 5.5, 5));
  zone('yi8', V(-19.5, 2.8, -2), V(6, 6, 6));
  zone('jing8', V(0, 1.4, 23.3), V(13, 3, 10));

  // =====================================================================
  //  状态
  // =====================================================================
  /** [镜在哪个托, 心在不在, 面向, 左臂, 照过匣没有] */
  let s: St8 = restoreL8(has, get);
  const setS = (i: number, v: number) => {
    s = s.map((e, j) => (j === i ? v : e)) as unknown as St8;
    state.set(L8_SAVE.pose, savePose(s));
  };
  /** 走夜中：什么都扳不动 */
  let night = false;
  /** 过场（演出）中 */
  let busy = false;
  const lock = () => {
    // 子正停住的时候扳得动（G5 冷玩 r3 以后，退路甲）
    if (night && !ziPause) {
      sfx.deny();
      hud.say(SAY.nightLocked, 2.6);
      return true;
    }
    return busy;
  };

  // =====================================================================
  //  铜人
  // =====================================================================
  const cur = { head: 0, LA: ANG.arm[0], RA: R_ARM_START, fan: 0, levers: [0, 0, 0, 0] };
  const show = () => fig.apply(cur);
  const heart = fig.organs['心'];
  const EYE_ON = 0.45;
  const setHeart = (k: number) => {
    heart.visible = k > 0.001;
    if (heart.parent !== fig.torso) fig.torso.add(heart);
    heart.position.copy(fig.slots['心'].at);
    heart.position.z = 0.03;
    heart.rotation.set(0, 0, 0);
    heart.scale.setScalar(1);
    fig.heartGlow.emissiveIntensity = 0.9 * k;
    fig.heartLight.intensity = 0.55 * k;
    fig.eyes.forEach((e) => ((e.material as THREE.MeshStandardMaterial).emissiveIntensity = EYE_ON * k));
  };
  /**
   * 右臂：开局朝西窗伸着、扇梢指着子正的落点（R_TIP_START）；镜在左手、心在的时候收回胸前握扇（G5 冷玩 r3：两臂平伸像个假人）。
   * rk 0 伸着、1 收着；照过匣以后不再变
   */
  let rk = 0;
  const applyR = () => {
    const k = rk * rk * (3 - 2 * rk);
    const R = fig.arms.R;
    R.swing.rotation.x = lerp(-1.4, -0.3, k);
    R.hum.rotation.y = -1.1 * k;
    R.fore.rotation.x = -1.75 * k;
    cur.RA = lerp(R_ARM_START, 0.15, k);
  };
  /** 摆到 s 的姿势（读档、开局） */
  const poseFig = () => {
    fig.turn.rotation.y = yawOf(s[2]);
    cur.LA = ANG.arm[s[3]];
    cur.head = 0;
    fig.look.rotation.set(0, 0, 0);
    fig.arms.L.swing.rotation.x = 0;
    // 这一关左手一直摊着等镜子（第七关手里那支籥收起来了）
    fig.arms.L.cradle(true);
    rk = ziPauses(s) && s[1] ? 1 : 0;
    applyR();
    show();
    setHeart(s[1]);
    fig.setDoors(s[1] ? 0 : 1);
  };

  // 右臂跟着镜和心收放（0.7 秒）
  stage.onUpdate((dt) => {
    if (!started() || has(L8_FLAG.zhao)) return;
    const want = ziPauses(s) && s[1] ? 1 : 0;
    if (rk === want) return;
    rk = want > rk ? Math.min(1, rk + dt / 0.7) : Math.max(0, rk - dt / 0.7);
    applyR();
    show();
  });

  // ---- 托镜：手里那面镜子的挂法在「面南、左臂平」时定（掌心朝上托着，镜面照 logic.ts 的 handMirrorN） ----
  const mirror = buildLens(ctx.mats);
  mirror.visible = false;
  root.add(mirror);
  const handMount = new THREE.Group();
  fig.arms.L.hand.add(handMount);
  /** 掌心（手的局部）：G3 在页面里量的，托镜的那一点 */
  const PALM = V(0, -0.16, 0.04);
  /**
   * 临时把铜人摆成「面向 f、左臂 a 档」量一样东西，量完原样放回。只动量左手用得着的三个关节（转座、左肩外展、左臂前摆），
   * 不调整套 fig.apply：这一段建场景时就跑，不管第八关开没开始；原来拿本关自己的 cur（头正、两臂垂、扇合）调了两次 show()，
   * 把第七关读档刚摆好的姿态盖掉了（第七关冷玩 2026-12-12 B1：读档后铜人、影子两臂垂着，漆屏的银片却是存档里的）
   */
  const withPose = <T>(f: number, a: number, measure: () => T): T => {
    const L = fig.arms.L.swing.rotation;
    const y0 = fig.turn.rotation.y;
    const z0 = L.z;
    const x0 = L.x;
    fig.turn.rotation.y = yawOf(f);
    L.z = ANG.arm[a];
    L.x = 0;
    fig.root.updateWorldMatrix(true, true);
    const out = measure();
    fig.turn.rotation.y = y0;
    L.z = z0;
    L.x = x0;
    fig.root.updateWorldMatrix(true, true);
    return out;
  };
  withPose(AIM.f, AIM.a, () => {
    const hw = fig.arms.L.hand.matrixWorld.clone();
    const palm = PALM.clone().applyMatrix4(hw);
    const n = v3(handMirrorN(AIM.f, AIM.a));
    const want = new THREE.Matrix4().compose(palm, new THREE.Quaternion().setFromUnitVectors(Z, n), V(1, 1, 1));
    const local = hw.clone().invert().multiply(want);
    local.decompose(handMount.position, handMount.quaternion, handMount.scale);
  });

  /**
   * 各个托上镜子摆在哪、镜面朝哪（世界）。座、镜台用第五关导出的 L5_DESK（不抄数），朝向照它结局以后立着的样子（ctx.l5.show8() 摆的），
   * 和 castFixed 用的 ZUO_K、JINGTAI_K 是同一种摆法（logic.check.mjs 核）
   */
  const zuo = L5_DESK.seats[0];
  const jingtai = L5_DESK.seats[JINGTAI_SEAT];
  const HOLD_AT: Record<string, { at: THREE.Vector3; n: THREE.Vector3 }> = {
    匣: { at: v3(BOX_TOP).add(V(0, 0.17, 0)), n: V(0, 1, 0) },
    仪: { at: v3(ARMILLARY), n: V(0, 1, 0) },
    台: { at: v3(XY_TOP).add(V(0, 0.06, 0)), n: V(0, 1, 0) },
    座: { at: v3(zuo.mirror), n: v3(zuo.normal(L5_DESK.end.faces[0])) },
    镜台: { at: v3(jingtai.mirror), n: v3(jingtai.normal(L5_DESK.end.faces[JINGTAI_SEAT])) },
  };
  const placeMirror = () => {
    const h = L8_HOLD[s[0]];
    if (h === '手') {
      mirror.visible = false;
      return;
    }
    mirror.visible = true;
    if (h === '人') {
      handMount.add(mirror);
      mirror.position.set(0, 0, 0);
      mirror.quaternion.identity();
    } else {
      root.add(mirror);
      const p = HOLD_AT[h];
      mirror.position.copy(p.at);
      mirror.quaternion.setFromUnitVectors(Z, p.n);
    }
    // 第五关的座、镜台是照透光镜原大做的托（第五关的 lens 不缩放），放上去用原大才兜得住；别处缩一点免得压过器物
    mirror.scale.setScalar(h === '座' || h === '镜台' ? 1 : 0.85);
  };
  const lensGone = () => {
    if (ctx.lensOn) hud.onLens?.();
    inv.remove('lens');
    hud.setLens(false, false);
  };
  const lensBack = () => {
    inv.add('lens', true);
    hud.setLens(true, false);
  };
  /**
   * 先拿在手上，再用（冷玩 2026-12-12 #1）：原来镜、心只要在物品栏里，点到托、胸口就自己用掉——
   * 点小样想放水，镜子自己上了顶台（一条岔路）；点胸口想凑近看，心自己装了回去。玩家没做选择，是游戏替他走的。
   * 现在照全作的规矩（inventory.ts 的 use()）：物品栏里点它拿在手上，再点地方；没拿着就点，说「先在右侧选中要用的物件。」。
   * 透光镜别的关单击是细看，本关和第五关一样先「拿在手上」、再点一次才细看（下面的 lensReader）。
   * 六处托一个规矩（只让假托要选、真托不要，等于把答案标出来）。收尾的抽屉不改：那时字幕已经指着它，手里也只剩镜。
   * 从托上取回来的镜直接拿在手上（换一处放不用再点物品栏）；拿着镜照样取得出心。
   * 主 session 2026-12-12 定：两样都留 true。浏览器里走通过一遍，比原来多点两下（拿心一下、拿镜一下）
   */
  const PICK_FIRST: Record<'lens' | 'xin', boolean> = { lens: true, xin: true };
  /** 物品栏里点透光镜：本关里第一下是拿在手上，拿着再点才细看。在 begin() 里登记（见那里的说明） */
  const lensReader = () => {
    if (!PICK_FIRST.lens || !started() || inv.held === 'lens') return inv.examine('lens');
    inv.held = 'lens';
    sfx.tick();
    inv.refresh();
  };
  /** 镜是不是正拿在手上（不要求先拿的话，在物品栏里就算） */
  const lensInHand = () => (PICK_FIRST.lens ? inv.held === 'lens' : inv.has('lens'));

  // ---- 点区 ----
  const hit = () => new THREE.MeshBasicMaterial({ visible: false });
  /** 托：点了放镜 / 取镜 */
  const clickHold = (h: number) => {
    if (!started() || lock() || has(L8_FLAG.zhao)) return;
    const name = L8_HOLD[h];
    if (s[0] === h) {
      setS(0, 0);
      placeMirror();
      lensBack();
      // 从托上取回来的镜就拿在手上（字幕说的就是「拿回手里」）：换一处放不用再回物品栏点一次。
      // 浏览器验证 2026-12-12：不这样的话每换一处托多点一下，试三处就多三下
      if (PICK_FIRST.lens) {
        inv.held = 'lens';
        inv.refresh();
      }
      sfx.pickup();
      hud.say('镜子拿回手里了。', 2.4);
      if (s[3] !== armOf(s[0], s[1])) void armTo(armOf(s[0], s[1]));
      return;
    }
    if (s[0] !== 0) {
      sfx.deny();
      hud.say(`镜子在${HOLD_SAY[L8_HOLD[s[0]]]}。`, 3);
      return;
    }
    if (!inv.has('lens')) return;
    // 没拿着镜就点托：inv.use 自己说「先在右侧选中要用的物件。」（手上拿着木心就说它用不在这里）
    if (PICK_FIRST.lens && !inv.use('lens', true)) return;
    lensGone();
    setS(0, h);
    placeMirror();
    sfx.clunk(0.7);
    // 托镜即平伸（G5 第二次评审）：心在的话，接过镜它自己把左臂平伸托住；取走就垂下来，不用玩家扳（2026-12-22）
    const lift = name === '人' && s[1] === 1 && s[3] !== AIM.a;
    hud.say(name === '人' ? (lift ? '镜子放进铜人的左手：它把左臂平伸出来，托住了。' : '镜子放进铜人的左手：它托住了。') : `镜子放到${HOLD_SAY[name]}。${putSaid++ < 2 ? '点水钟，看月光走到这里会怎样。' : ''}`, 4.5);
    if (lift) void armTo(AIM.a);
  };
  let putSaid = 0;
  /** 托的点区盖住整件托（G5 冷玩 r3：原来是镜子落点上一个小球，点偏了没有回应） */
  const holdHit = (h: string, view: string, geo: THREE.BufferGeometry, off: THREE.Vector3) => {
    const m = new THREE.Mesh(geo, hit());
    m.position.copy(HOLD_AT[h].at).add(off);
    root.add(m);
    const idx = L8_HOLD.indexOf(h as never);
    input.add(m, {
      views: [view],
      enabled: () => started() && !has(L8_FLAG.zhao),
      onClick: () => {
        // 小样顶台长在小样身上：手上没拿着镜、镜也不在这儿的时候，点它和点小样别处一样是放水
        // （冷玩 2026-12-12 #4：字幕说「点小样，它再走一夜」，点塔身却是放镜、取镜）
        if (h === '台' && PICK_FIRST.lens && s[0] !== idx && !lensInHand()) return water();
        clickHold(idx);
      },
    });
  };
  holdHit('匣', 'xia8', new THREE.BoxGeometry(3.0, 0.7, 3.0), V(0, -0.25, 0));
  holdHit('仪', 'yi8', new THREE.SphereGeometry(2.2, 16, 10), V(0, -0.3, 0));
  holdHit('台', 'xy8', new THREE.BoxGeometry(1.8, 1.0, 1.8), V(0, -0.3, 0));
  holdHit('座', 'jing8', new THREE.CylinderGeometry(1.1, 1.1, 1.6, 16), V(0, -0.45, 0));
  holdHit('镜台', 'jing8', new THREE.CylinderGeometry(1.1, 1.1, 1.6, 16), V(0, -0.45, 0));
  // 拿着镜点到放不住的器物，说一句，镜还在手上（好接着试下一处）；点到空处照共用的规矩放下（main.ts：「××」收回去了）。
  // 屋子是封着的，哪儿都点得到墙和地，所以「器物」按远近分：点中的那一点离这个机位看的东西在下面这个半径以内才算，
  // 再远的墙、书架、窗算空处——不然拿上镜以后就再也放不下（浏览器验证 2026-12-12：原来 40 以内有东西就算，等于处处都是器物）
  const HOLD_NEAR: Record<string, number> = { xia8: 8, yi8: 8, xy8: 8, jing8: 6, ren8: 12 };
  const bgRay = new THREE.Raycaster();
  const prevBg = input.onBackground;
  input.onBackground = () => {
    // 冷玩 2026-12-12 #1 以后：镜拿在手上才算；手上没东西、拿着别的，照旧交给前一层
    const near = HOLD_NEAR[rig.current.id];
    const mine = started() && !has(L8_FLAG.zhao) && !night && !busy && s[0] === 0 && inv.has('lens') && lensInHand() && near !== undefined;
    if (!mine) return prevBg?.();
    const ray = (input as unknown as { ray: THREE.Raycaster }).ray;
    bgRay.set(ray.ray.origin, ray.ray.direction);
    bgRay.far = 60;
    // 场景里有精灵（浮尘、光晕），射线要带相机（不带的话 three 在 Sprite.raycast 里抛错，这一下点击就没有任何回应）
    bgRay.camera = stage.camera;
    // 只认实心的东西：浮尘（Points）、光晕（Sprite）不算
    const first = bgRay.intersectObject(stage.scene, true).find((x) => {
      const m = x.object as THREE.Mesh;
      const mat = m.material as THREE.Material | undefined;
      if (!m.isMesh || !mat || mat.visible === false || mat.transparent) return false;
      for (let p: THREE.Object3D | null = x.object; p; p = p.parent) if (!p.visible) return false;
      return true;
    });
    if (!first || first.point.distanceTo(rig.current.target) > near) return prevBg?.();
    // 拿着镜点铜人身上哪儿，都是交给它：右手和扇子腾不出来，别处一律放进左手（冷玩 2026-12-22：扇子、右手、左手挨个试了三下）
    if (rig.current.id === 'ren8') {
      let on = false;
      let right = false;
      for (let p: THREE.Object3D | null = first.object; p; p = p.parent) {
        if (p === fig.arms.R.swing) right = true;
        if (p === fig.root) on = true;
      }
      if (on && !right) return clickPalm();
      if (right) return void (sfx.deny(), hud.say(SAY.rightHandFree, 3.5));
    }
    sfx.deny();
    hud.say(SAY.noHold, 2.6);
  };

  // 左手（托镜）
  function clickPalm() {
    if (has(L8_FLAG.zhao)) return void takeBack();
    clickHold(L8_HOLD.indexOf('人'));
  }
  const palmHit = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), hit());
  handMount.add(palmHit);
  input.add(palmHit, {
    name: '左手',
    views: ['ren8'],
    enabled: () => started() && !has(L8_FLAG.di),
    onClick: clickPalm,
  });
  // 右手：握着扇
  const rHit = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), hit());
  fig.arms.R.hand.add(rHit);
  input.add(rHit, {
    views: ['ren8'],
    enabled: () => started() && !has(L8_FLAG.zhao),
    onClick: () => {
      if (lock()) return;
      sfx.deny();
      hud.say(s[0] === 0 && inv.has('lens') ? SAY.rightHandFree : SAY.rightHand, 3);
    },
  });

  // 胸口：心安回 / 取出
  const chestHit = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), hit());
  chestHit.position.copy(fig.slots['心'].at);
  fig.torso.add(chestHit);
  const heartIn = async () => {
    busy = true;
    inv.remove(L7_ITEM.xin);
    setS(1, 1);
    state.set(L8_FLAG.xin);
    sfx.clunk(0.8);
    await tween(0.8, (k) => setHeart(k), ease.inOut);
    sfx.bell(392, 0.12, 0, 2.2);
    sfx.slide(0.8, 0.7);
    await tween(1.0, (k) => fig.setDoors(1 - k), ease.inOut);
    sfx.latch();
    hud.say('心回来了。菱花棂里透出光，玉眼亮了。', 4);
    // 镜已经在左手里：心一回来，它把托镜的左臂平伸出来（托镜即平伸）
    if (L8_HOLD[s[0]] === '人' && s[3] !== AIM.a) await armTo(AIM.a);
    busy = false;
  };
  /** 心安回去就不再取（2026-12-22：原来点胸口会把它又掏出来）。再点，玉眼和菱花棂里的光跳一下 */
  const heartBeat = async () => {
    busy = true;
    sfx.pluck(196, 0.12, 0);
    await tween(0.7, (k) => {
      const b = 1 + 1.6 * Math.sin(Math.PI * k);
      fig.heartGlow.emissiveIntensity = 0.9 * b;
      fig.heartLight.intensity = 0.55 * b;
      fig.eyes.forEach((e) => ((e.material as THREE.MeshStandardMaterial).emissiveIntensity = EYE_ON * b));
    });
    setHeart(1);
    busy = false;
  };
  input.add(chestHit, {
    name: '胸口',
    views: ['ren8'],
    enabled: () => started() && !has(L8_FLAG.zhao),
    onClick: () => {
      if (lock()) return;
      // 拿着镜点胸口，也是要把镜交给它
      if (s[1] && s[0] === 0 && inv.has('lens') && lensInHand()) return clickPalm();
      if (s[1]) void heartBeat();
      // 木心也先拿在手上再安（没拿着：inv.use 说「先在右侧选中要用的物件。」）
      else if (inv.has(L7_ITEM.xin) && (!PICK_FIRST.xin || inv.use(L7_ITEM.xin, true))) void heartIn();
    },
  });

  // 转座：按住左右拖，跟着手转，过一格响一下；点一下转一格，点哪边往哪边（2026-12-22，原来拖一次只转一格）
  const seatHit = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 1.5, 24), hit());
  seatHit.position.set(0, 0.55, 0);
  fig.root.add(seatHit);
  const OCT = Math.PI / 4;
  /** 拖多少像素转一格：约等于座沿在屏幕上走过的路，窄屏上短一些 */
  const seatPx = () => Math.min(96, Math.max(56, innerWidth * 0.15));
  let seatSide = 1;
  let seatFrom: number | null = null;
  /** 转过一次，左右箭头就不再显 */
  let seatKnown = has(L8_FLAG.zhao);
  const refuse = () => {
    if (lock()) return true;
    if (s[1]) return false;
    sfx.deny();
    hud.say(SAY.noHeart, 2.6);
    return true;
  };
  /** 转到 yaw 停住，吸到最近的一格 */
  const seatStop = async (dur: number) => {
    busy = true;
    const y0 = fig.turn.rotation.y;
    const f = s[2];
    const y1 = yawOf(f) + Math.round((y0 - yawOf(f)) / (Math.PI * 2)) * Math.PI * 2;
    await tween(dur, (k) => (fig.turn.rotation.y = lerp(y0, y1, k)), ease.inOut);
    fig.turn.rotation.y = yawOf(f);
    sfx.clunk(0.5);
    busy = false;
    if (!ready()) hud.say(`它面朝${L8_FACE[f]}，${FACE_MARK[f]}。`, 3.5);
    else if (!night) hud.say(SAY.armed, 6);
  };
  /** 托镜的手伸进那道银光里了：心在、镜在左手、朝对 */
  const ready = () => ziPauses(s) && !!s[1] && l8InColumn(s[2], s[3]);
  input.add(seatHit, {
    name: '转座',
    views: ['ren8'],
    enabled: () => started() && !has(L8_FLAG.zhao),
    cursor: 'ew-resize',
    onClick: (d) => {
      if (refuse()) return;
      // 点在座的正中一带（左右分不清）就照上一次的方向转（G5 冷玩 r2：「同一个地方点，方向会反过来」）
      const off = d.point.clone().sub(F).dot(V(1, 0, 0).applyQuaternion(stage.camera.quaternion));
      seatSide = off > 0.3 ? 1 : off < -0.3 ? -1 : seatSide;
      seatKnown = true;
      busy = true;
      const y0 = fig.turn.rotation.y;
      sfx.gear(0.8);
      setS(2, (s[2] + seatSide + 8) % 8);
      void tween(0.4, (k) => (fig.turn.rotation.y = y0 + seatSide * OCT * k), ease.inOut).then(() => seatStop(0.05));
    },
    onDragStart: () => {
      seatFrom = refuse() ? null : fig.turn.rotation.y;
      if (seatFrom === null) return;
      // 拖着的时候不判照没照对：停稳了再说
      busy = true;
      sfx.gear(0.6);
    },
    // 近边往屏幕右边走 = 绕 +Y 转正角 = 面向加一格
    onDrag: (d) => {
      if (seatFrom === null) return;
      const y = seatFrom + (d.totalDx / seatPx()) * OCT;
      fig.turn.rotation.y = y;
      const f = ((Math.round((y - yawOf(0)) / OCT) % 8) + 8) % 8;
      if (f === s[2]) return;
      setS(2, f);
      sfx.tick();
      sfx.gear(0.4);
    },
    onDragEnd: (d) => {
      if (seatFrom === null) return;
      seatFrom = null;
      if (d.click) return void (busy = false);
      seatKnown = true;
      if (Math.abs(d.totalDx) > 4) seatSide = d.totalDx > 0 ? 1 : -1;
      void seatStop(0.22);
    },
  });
  // 座沿前头一道带左右箭头的弧，朝着镜头：看得出这座是左右转的
  const seatCue = (() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(70, 64);
    g.lineTo(196, 64);
    g.moveTo(316, 64);
    g.lineTo(442, 64);
    g.stroke();
    for (const [x, d] of [[62, -1], [450, 1]]) {
      g.beginPath();
      g.moveTo(x, 34);
      g.lineTo(x, 94);
      g.lineTo(x + d * 44, 64);
      g.closePath();
      g.fill();
    }
    const arc = 1.7;
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(1.62, 1.62, 0.62, 40, 1, true, -arc / 2, arc),
      new THREE.MeshBasicMaterial({ map: canvasTex(c), color: 0xffd88a, transparent: true, opacity: 0, depthWrite: false, fog: false }),
    );
    m.position.y = 0.42;
    m.renderOrder = 4;
    m.userData.fx = true;
    m.raycast = () => {};
    fig.root.add(m);
    return m;
  })();
  stage.onUpdate((dt, t) => {
    const m = seatCue.material;
    // 镜在它手里了才显：这时候才轮到转它
    const on = started() && !seatKnown && !!s[1] && ziPauses(s) && rig.current.id === 'ren8' && (!night || ziPause);
    m.opacity += ((on ? 0.55 + 0.2 * Math.sin(t * 2.4) : 0) - m.opacity) * Math.min(1, dt * 6);
    seatCue.visible = m.opacity > 0.01;
    if (seatCue.visible) seatCue.rotation.y = Math.atan2(stage.camera.position.x - F.x, stage.camera.position.z - F.z);
  });

  // 左臂：点它和点左手一样（放镜、取镜、接镜）。平伸、垂下是它自己的事（2026-12-22：不再一档一档扳）
  const armHit = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.7, 12), hit());
  armHit.position.set(0, -0.95, 0);
  fig.arms.L.swing.add(armHit);
  /** 左臂摆到 a1 档 */
  async function armTo(a1: number) {
    busy = true;
    setS(3, a1);
    const from = cur.LA;
    sfx.slide(0.5, 0.5);
    await tween(0.7, (k) => {
      cur.LA = lerp(from, ANG.arm[a1], k);
      show();
    }, ease.inOut);
    sfx.click();
    busy = false;
    if (ready() && !night) hud.say(SAY.armed, 6);
  }
  input.add(armHit, { views: ['ren8'], enabled: () => started() && !has(L8_FLAG.di), onClick: clickPalm });

  // =====================================================================
  //  小样放水：走一夜
  // =====================================================================
  const gateAt = ctx.l3?.gate?.clone() ?? V(19.6, 2.2, -0.5);
  const gateHit = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), hit());
  gateHit.position.copy(gateAt);
  root.add(gateHit);
  let nightT = -1;
  let lastHour = -1;
  let fakeSaid = false;
  let firstNight = false;
  /** 这一夜怎么走：第一夜照整夜走（教月路、每个时辰一句）；第二夜起酉到亥走快、子正停过就回拨（镜在小样顶台上走到丑末） */
  let nightOpt: NightOpt = {};
  /** 回拨从哪儿拨回来 */
  let lastH: number = NIGHT.from;
  let lastCol = 0;
  let backView = 'an8';
  /** 子正停住（`ziPauses`）：停在哪一刻、这一夜停过没有、镜头到过铜人机位没有 */
  let ziPause = false;
  let pausedTonight = false;
  let pauseT = 0;
  let pauseSeen = false;
  /** 接着走完这一夜：跳过子正剩下的停顿，照常回拨 */
  const resumeNight = () => {
    if (!ziPause) return;
    ziPause = false;
    nightT = pauseT + NIGHT.ziHold;
    if (firstNight) input.locked = true;
  };
  /**
   * 第一夜的镜头：浑仪、匣子、铜人、水钟四处停。亥时光在指南车上，镜头正好往铜人那边去；寅时光出西窗，镜头正好回来
   * （2026-12-22：原来六处各停两秒，走完要十八秒）
   */
  const yeCam = (i: number) => {
    if (i === 3) return;
    if (i === 5) return void rig.go(yeHome(), 1.3);
    void rig.go(`ye8_${i === 2 ? 3 : i}`, i === 2 ? 1.5 : 1.0);
  };
  const yeHome = () => (backView === 'xy8' || backView === 'ren8' ? backView : 'an8');
  /** 第一夜里点一下屏幕，走快些 */
  let hurry = false;
  stage.renderer.domElement.addEventListener('pointerdown', () => {
    if (night && firstNight) hurry = true;
  });
  /**
   * 第一夜的话（G5 评审，主 session 定：没有话就只是一段过场）。2026-12-22 从六句减到两句，不报时辰：
   * 落点都画着，要看清的只有夜半那一道
   */
  const YE_SAY: Record<number, [string, number]> = {
    0: ['月亮从东窗进来，先照着浑仪。', 2.6],
    3: ['夜半，月亮升到最高。一道光直直落在铜人身旁。', 4.5],
  };
  const startNight = () => {
    if (!started() || night || busy || has(L8_FLAG.zhao) || rig.busy || hud.noteOpen || inv.isExamining) return;
    if (ctx.lensOn) hud.onLens?.();
    inv.drop();
    night = true;
    // 歇着的那片月光先收掉，再从东窗走起
    nightT = -1;
    void wait(0.3).then(() => {
      if (night && nightT < 0) nightT = 0;
    });
    hurry = false;
    lastHour = -1;
    fakeSaid = false;
    ziPause = false;
    pausedTonight = false;
    firstNight = get<number>(L8_SAVE.nights, 0) === 0;
    // G5 第二次评审（轻关）：没摆对的一夜别让人干等尾巴
    nightOpt = firstNight ? {} : { fast: true, endH: L8_HOLD[s[0]] === '台' ? 45 : 0 };
    lastH = NIGHT.from;
    lastCol = 0;
    backView = rig.current.id;
    sfx.pluck(1318.5, 0.12, 0);
    sfx.slide(1.2, 0.6);
    // 第一夜一开始就是酉时那句，这句让给它
    if (!firstNight) hud.say('水闸开了，这一夜从头走起。', 2.6);
    if (firstNight) input.locked = true;
  };
  /** 点小样（字幕里叫它水钟：第三关的信就这么叫）：放水走一夜（子正停着的时候是接着走） */
  function water() {
    if (ziPause) return resumeNight();
    if (lock()) return;
    startNight();
  }
  input.add(gateHit, {
    views: ['xy8'],
    enabled: () => started() && !has(L8_FLAG.zhao),
    onClick: water,
  });
  // 整座小样都认放水（G5 冷玩 r1：点水轮、拨杆没反应，只有顶上水箱那一小处点得开）。兜底点区：顶台的铜座照旧优先
  const xyHit = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.8, 4.4), hit());
  xyHit.position.set(22.7, 2.4, -2.4);
  root.add(xyHit);
  input.add(xyHit, {
    name: '水钟',
    // 铜人机位背景里也看得见小样：在那儿点它也放水，人留在铜人这边看（G5 冷玩 r2：每试一种摆法都要退后、进小样、开闸、再回来）
    views: ['xy8', 'ren8'],
    fallback: true,
    enabled: () => started() && !has(L8_FLAG.zhao),
    onClick: water,
  });
  // =====================================================================
  //  案头师父的信（G5 第二次评审，设计评审的坏卡「开局没有目标」，主 session 定）
  //  第一关拿走以后案上就空了，整关的目标「当以镜照之」只剩提示里有。本关摆回原处：点开读全文，末句朱笔；读完照旧压在案上，随时再点
  // =====================================================================
  const LETTER = ITEMS.letter.note!;
  const LAST = '汝得此匣，当以镜照之——\n目之所见未必真，\n镜之所映未必虚。';
  const letterNote = {
    title: LETTER.title,
    sign: LETTER.sign,
    body: LETTER.body.replace(LAST, LAST.split('\n').map((l) => `<span style="color:#8a2a18">${l}</span>`).join('\n')),
  };
  const letterMesh = (() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 720;
    const g = c.getContext('2d')!;
    const img = ctx.mats.paper.map?.image as HTMLImageElement | undefined;
    if (img && img.width > 8) g.drawImage(img, 0, 0, c.width, c.height);
    else {
      g.fillStyle = '#d9c7a0';
      g.fillRect(0, 0, c.width, c.height);
    }
    g.fillStyle = 'rgba(30,18,10,0.82)';
    g.font = `34px ${FONT_KAI}`;
    g.textAlign = 'center';
    // 和第一关案上那封一样的竖排行气（room.ts），末行朱笔
    const lines = ['吾徒亲启', '为师一生所学尽藏此匣', '匣有四面各镇一象', '四象归位璇玑自开', '夜观北斗方知寒暑流转', '仰察列星始觉岁月推移', '当以镜照之'];
    lines.forEach((ln, i) => {
      if (i === lines.length - 1) g.fillStyle = 'rgba(138,42,24,0.9)';
      const x = c.width - 70 - i * 62;
      [...ln].forEach((ch, j) => g.fillText(ch, x, 110 + j * 44));
    });
    // 纸压暗一些：本关戌时的月光正落在案头，照第一关的白纸会爆成一块白（G5 r3 以后重截 ye-xu 时看出来的）
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4), new THREE.MeshStandardMaterial({ map: canvasTex(c), color: new THREE.Color(0.4, 0.38, 0.35), roughness: 1 }));
    m.rotation.set(-Math.PI / 2, 0, -0.28);
    m.position.set(3.64, 0.012, 2.1);
    m.receiveShadow = true;
    return m;
  })();
  root.add(letterMesh);
  let letterRead = false;
  // 入夜后把师信摆回铜镇尺下。
  stage.onUpdate(() => {
    letterMesh.visible = started();
  });
  input.add(letterMesh, {
    name: '师父的信',
    views: ['an8', 'xia8'],
    enabled: () => started(),
    onClick: () => {
      if (busy) return;
      const first = !letterRead;
      letterRead = true;
      sfx.paper();
      // 本关要做成什么，读完信说一次（2026-12-22：原来只在提示里有）
      void hud.showNote(letterNote).then(() => {
        if (first && !night && !has(L8_FLAG.zhao)) hud.say(SAY.goal, 6);
      });
    },
  });

  // 在书斋、匣前举镜：镜下是第一关刻在匣上的旧字（「连星成斗，斗指北辰」），冷玩 r1 当成了本关的谜面。说一句，只说一次
  let lensSaid = false;
  stage.onUpdate(() => {
    if (lensSaid || !started() || has(L8_FLAG.zhao) || ctx.lens.amount < 0.7) return;
    const id = rig.current.id;
    if (id !== 'an8' && id !== 'xia8') return;
    lensSaid = true;
    // r2 读成了「镜子没别的用处」：后半句只指今夜，不指地方
    hud.say('镜下还是那几行旧字。今夜，镜子怕是要拿来送光的。', 5);
  });
  /** 这一夜里镜子映到哪（固定的托） */
  const fixedCast = () => {
    const h = L8_HOLD[s[0]];
    if (h === '手' || h === '人') return null;
    return castFixed(h, h === '座' ? ZUO_K : h === '镜台' ? JINGTAI_K : 0);
  };
  const endNight = async () => {
    // 回拨到酉，月光收掉
    const n = get<number>(L8_SAVE.nights, 0) + 1;
    state.set(L8_SAVE.nights, n);
    sfx.slide(NIGHT.rewind, 0.5);
    // 从走到的那一刻拨回去（第二夜起子正停过就回拨，不一定走到寅）
    const H0 = lastH;
    const u0 = (H0 - NIGHT.from) / 30;
    const c0 = lastCol;
    await tween(NIGHT.rewind, (k) => {
      ctx.l3?.run?.(u0 * (1 - k));
      moon.setMoon(H0, 1 - k);
      moon.setColumn(c0 * (1 - k));
    }, ease.inOut);
    moon.setColumn(0);
    moon.setMoon(NIGHT.from, 0);
    moon.setFake(null, 0);
    night = false;
    nightT = -1;
    if (firstNight) {
      if (rig.current.id !== yeHome() || rig.busy) await rig.go(yeHome(), 0.8);
      input.locked = false;
      hud.say(SAY.firstNightDone, 6);
    }
  };
  // 只有玩家放水才走夜，读信、摆镜、拿心和续玩时都不倒数抢镜。
  const stations: Record<number, string> = { 1:'xia8', 2:'yi8', 3:'xy8', 5:'jing8', 7:'ren8', 8:'an8' };
  ctx.visit = n => {
    const view = stations[n];
    if (!view || !started() || busy || night || input.locked || rig.busy || !hud.chromeShown || rig.current.id === view) return;
    return () => {
      input.locked = true;
      void fadeTo(0, .4).then(async () => {
        rig.snap(view);
        await fadeTo(1, .45);
        input.locked = false;
      });
    };
  };
  stage.onUpdate((dt) => {
    if (!night || nightT < 0) return;
    if (ziPause) {
      // 停着：等玩家扳完那一下再判；手进了柱就照匣，镜拿走了或离开铜人机位就接着走
      if (busy) return;
      const here = rig.current.id === 'ren8';
      if (here && !rig.busy) pauseSeen = true;
      // 第一夜的过场镜头还在动的时候带不过去：等它停了再带
      if (!pauseSeen && !here && !rig.busy) void rig.go('ren8', 1.2);
      if (ziPauses(s) && s[1] && zhaoHit(s[2], s[3])) {
        ziPause = false;
        night = false;
        nightT = -1;
        void zhao();
      } else if (!ziPauses(s) || (pauseSeen && !here && !rig.busy)) resumeNight();
      return;
    }
    nightT += dt * (hurry ? 3 : 1);
    const n = nightAt(nightT, nightOpt);
    if (n.done) {
      nightT = -1;
      void endNight();
      return;
    }
    const u = (n.H - NIGHT.from) / 30;
    lastH = n.H;
    ctx.l3?.run?.(u);
    moon.setMoon(n.H, 1);
    if (n.hour !== lastHour) {
      lastHour = n.hour;
      void ctx.l3?.chime?.();
      sfx.bell(n.hour === ZI ? 523.25 : 659.25, 0.05, 0, 1.6);
      if (firstNight) {
        yeCam(n.hour);
        if (YE_SAY[n.hour]) hud.say(...YE_SAY[n.hour]);
      }
    }
    // 月柱：子时那两秒加停的三秒，淡进淡出
    const zi = n.hour === ZI ? Math.min(1, (u - ZI) / 0.15, (ZI + 1 - u) / 0.15) : 0;
    lastCol = n.hold ? 1 : Math.max(0, zi);
    moon.setColumn(lastCol);
    // 镜子在亮着的托上：那个时辰映出一片糊的星纹（诚实条件 3）
    const c = fixedCast();
    const h = L8_HOLD[s[0]];
    if (c && HOURS.indexOf(L8_LIT[h]) === n.hour && c.land) {
      const f = u - n.hour;
      moon.setFake(c.land, n.hold ? 1 : Math.max(0, Math.min(1, f / 0.15, (1 - f) / 0.15)));
      // 说一句落在哪（G5 冷玩 r2：镜放在小样顶台上走了一夜「什么也没发生」——光折上了藻顶，小样机位看不到上面）
      // 冷玩 2026-12-12 #2：只说「落在顶上的藻井」读成做对了一半，空转了四十个动作。补上差的是哪一样——光没回到匣上
      // （目标本来就在案头的信里：「当以镜照之」）；不说该交给谁、该怎么摆。文字在 logic.ts 的 fakeSay，自检核
      if (!fakeSaid && (n.hold || f > 0.2)) {
        fakeSaid = true;
        hud.say(fakeSay(h, c.land.on), 7);
      }
    } else moon.setFake(null, 0);
    // 照匣只在子正判（诚实条件 2）
    if (n.hold && h === '人' && s[1] && zhaoHit(s[2], s[3])) {
      night = false;
      nightT = -1;
      void zhao();
    } else if (n.hold && ziPauses(s) && !pausedTonight) {
      // 子正停住（G5 冷玩 r3 以后，退路甲）：镜在铜人手里没接着，小样停在这一刻，镜头带到铜人机位，当场扳
      pausedTonight = true;
      ziPause = true;
      pauseT = nightT;
      pauseSeen = false;
      input.locked = false;
      if (rig.current.id !== 'ren8') void rig.go('ren8', 1.2);
      hud.say(SAY.ziPause, 7);
    }
  });

  // =====================================================================
  //  子正一幕（DESIGN「结局」1–4）
  // =====================================================================
  const handWorld = () => mirror.getWorldPosition(new THREE.Vector3());
  const comparison = buildComparison(ctx, root, () => void projectSky());
  const zhao = async (resume = false) => {
    busy = true;
    input.locked = true;
    state.set(PLATE8.pending);
    hud.setChrome(false);
    if (resume) {
      moon.setMoon(0,1);
      moon.setColumn(1);
      ctx.l3?.run?.(3.5);
      moon.setAsh(1, 0);
      moon.setPlate(1,0,handWorld());
      moon.plate.visible = false;
      rig.snap('pan8');
      if (has('l8_identified')) return projectSky();
      return comparison();
    }
    // 子正：小样报子，北墙黄钟应声，候气案黄钟管灰飞；灰让月柱、那束光现了形
    void ctx.l3?.chime?.();
    ctx.l6?.strike(0);
    ctx.l6?.puff(0);
    moon.setColumn(1);
    void tween(5, (k) => moon.setAsh(k, 0), ease.inOut);
    void rig.go('pan8', 2.2);
    await wait(0.6);
    sfx.bell(261.63, 0.18, 0, 5);
    await tween(2.6, (k) => {
      moon.setPlate(k, k, handWorld());
      moon.plate.visible = false;
    }, ease.inOut);
    moon.setPlate(1, 0, handWorld());
    moon.plate.visible = false;
    await comparison();
  };

  const projectSky = async () => {
    input.locked = busy = true;
    hud.setChrome(false);
    setS(4, 1);
    state.set(L8_FLAG.zhao);
    moon.setPlate(1, 1, handWorld());
    await rig.go('pan8', 1.3);
    hud.say('师父短笺上写过：今夜满月当头。他封匣的那一夜，也是满月。', 5);
    await wait(4);
    // 仰视：铜人仰起头，把镜慢慢举高；光从匣上爬过书案、爬上藻顶和四壁
    void rig.go('zi8', 3.5);
    sfx.rumble(4);
    void tween(4.5, (k) => {
      fig.look.rotation.x = -0.55 * k;
      cur.LA = lerp(ANG.arm[AIM.a], ANG.arm[2] - 0.15, k);
      show();
      moon.setPlate(1 - k, 1 - k, handWorld());
    }, ease.inOutSine);
    await tween(7, (k) => moon.setCeiling(Math.min(1, k * 2), 4 + 62 * k, handWorld()), ease.inOut);
    hud.say('日光里看不清的细点，原来是他留在镜背上的星图。', 4.5);
    await wait(4.8);
    hud.say('月亮过了南窗。星光一点点收拢，退回匣上。', 5);
    // 月过南窗：月柱斜开，星光一点点退回匣上，淡去
    void tween(3, (k) => {
      moon.setColumn(1 - k);
      moon.setMoon(0, 1 - k);
    }, ease.inOut);
    await tween(4.5, (k) => moon.setCeiling(1 - k, 66 * (1 - k), handWorld()), ease.inOut);
    moon.setCeiling(0, 0);
    // 递镜：放下手，转向玩家，把镜递过来，开口
    await rig.go('ren8', 2.5);
    await giveBack();
    input.locked = false;
    busy = false;
    hud.setChrome(true);
  };
  /** 递镜的姿势：转过来正对铜人那个机位（玩家），左手往前伸、托着镜；握扇的右手垂下来一点 */
  const GIVE_YAW = (() => {
    const v = rig.views.get('ren8')!;
    const cam = v.target.clone().add(V(Math.sin(v.yaw) * Math.cos(v.pitch), 0, Math.cos(v.yaw) * Math.cos(v.pitch)).multiplyScalar(v.dist));
    // 局部 +Z 是前：rotation.y = atan2(dx, dz)；正对镜头再往右偏一点，往前伸的左手落在画面中间（美术评审 r1：原来朝侧面平伸，读不出「递」）
    return Math.atan2(cam.x - F.x, cam.z - F.z) + 0.1;
  })();
  // 递镜那一下的光：一盏暖的小聚光从镜头这边打在铜人胸前和伸出来的手上，跟着递的动作亮起来、接镜以后退掉（美术评审 r1：这一刻要有光的变化）
  const giveLight = new THREE.SpotLight(0xffc890, 0, 16, 0.32, 0.9, 1.4);
  root.add(giveLight, giveLight.target);
  const setGiveLight = (k: number) => {
    const v = rig.views.get('ren8')!;
    giveLight.position.copy(v.target).add(V(Math.sin(v.yaw) * 7, 4, Math.cos(v.yaw) * 7));
    giveLight.target.position.copy(F).add(V(0, 3.4, 0));
    giveLight.intensity = k > 0.001 ? 26 * k : 0;
  };
  const wrapTo = (from: number, to: number) => to + Math.round((from - to) / (2 * Math.PI)) * 2 * Math.PI;
  const giveBack = async (instant = false) => {
    const y0 = fig.turn.rotation.y;
    const y1 = wrapTo(y0, GIVE_YAW);
    const la0 = cur.LA;
    const look0 = fig.look.rotation.x;
    const rx0 = fig.arms.R.swing.rotation.x;
    const step = (k: number) => {
      fig.turn.rotation.y = lerp(y0, y1, k);
      // 手往前伸到胸腹前、朝着镜头，镜托在掌上递过来（不往侧面张）
      cur.LA = lerp(la0, 0.15, k);
      fig.arms.L.swing.rotation.x = -1.35 * k;
      fig.arms.R.swing.rotation.x = lerp(rx0, -0.5, k);
      fig.look.rotation.x = lerp(look0, 0.12, k);
      show();
      setGiveLight(k);
    };
    if (instant) return step(1);
    sfx.rumble(2.5);
    await tween(3, step, ease.inOutSine);
    const line = LINES[(import.meta.env.DEV && new URLSearchParams(location.search).get('line')) || '3'] ?? LINES['3'];
    for (const l of line) {
      hud.say(l, 6);
      await wait(5);
    }
    hud.say('它把镜子递过来了。', 4);
  };
  /** 接镜（di） */
  const takeBack = async () => {
    if (busy || has(L8_FLAG.di)) return;
    busy = true;
    // 先把镜子交回手里、再记 flag：夹具在 flag 那一刻录，原来录下的是「接过了、镜还在铜人手里、物品栏没有镜」，读回来是哑锁（G5 读档查出来的）
    setS(0, 0);
    mirror.visible = false;
    lensBack();
    state.set(L8_FLAG.di);
    sfx.pickup();
    const la0 = cur.LA;
    const x0 = fig.arms.L.swing.rotation.x;
    await tween(1.6, (k) => {
      setGiveLight(1 - k);
      cur.LA = lerp(la0, ANG.arm[0], k);
      fig.arms.L.swing.rotation.x = lerp(x0, 0, k);
      show();
    }, ease.inOut);
    hud.say('镜子收好了。匣子前面，当初藏它的那只暗屉还开着。', 5);
    busy = false;
  };

  // =====================================================================
  //  封匣、点灯、结局
  // =====================================================================
  const drawer = ctx.l1Drawer;
  const drawerHit = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 1.6), hit());
  if (drawer) drawerHit.position.copy(drawer.at);
  root.add(drawerHit);
  const feng = async () => {
    busy = true;
    input.locked = true;
    lensGone();
    state.set(L8_FLAG.feng);
    await drawer?.set(false, true);
    await wait(0.3);
    await ctx.l1?.seal?.();
    sfx.bell(196, 0.1, 0, 3);
    hud.say('四面铜门依次合拢。夜半飞起来的灰，落回了匣上。', 6);
    await tween(6, (k) => moon.setAsh(1, k), ease.inOut);
    input.locked = false;
    busy = false;
    // 指一下最后那一步（G5 冷玩 r2：封了匣不知道还差什么，乱点了 17 下）。点灯是操作步，直给
    if (!has(L8_FLAG.finale)) hud.say('屋里只剩月光。点一支蜡烛吧。', 5);
  };
  input.add(drawerHit, {
    name: '暗屉',
    views: ['xia8'],
    enabled: () => started() && has(L8_FLAG.di) && !has(L8_FLAG.feng),
    onClick: () => {
      if (busy) return;
      if (!inv.has('lens')) return;
      if (!lensInHand()) return hud.say('暗屉里留着一道镜子压出来的圆痕。选中透光镜，放回原处。', 5);
      void feng();
    },
  });
  // 案头的烛（本关自己的一支铜烛台，l8_zhutai）：开局灭着，封匣以后点
  let candle: THREE.Group | null = null;
  const candleHit = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 2.8, 12), hit());
  root.add(candleHit);
  const CANDLE = V(-3.3, 0, 1.4);
  candleHit.position.copy(CANDLE).add(V(0, 1.4, 0));
  // 烛焰的光晕（美术评审 r1 第 4 条）：书斋那几支烛的火苗亮过泛光阈值，这支离结局机位近，泛光的截断核在火苗四周显出一个方块。
  // 本关这支：火苗压到阈值以下，另叠一张圆的软光晕；再给匣子靠烛那一侧一盏暖的局部补光（ART 四·4），点烛以后匣面看得出暖色渐变
  const haloTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,214,150,0.9)');
    r.addColorStop(0.18, 'rgba(255,170,90,0.42)');
    r.addColorStop(0.5, 'rgba(255,130,50,0.1)');
    r.addColorStop(1, 'rgba(255,110,40,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  halo.scale.setScalar(1.5);
  const warm = new THREE.SpotLight(0xffa860, 0, 14, 0.75, 0.9, 1.6);
  warm.target.position.set(0.2, 1.6, 0.8);
  root.add(warm, warm.target);
  /**
   * 结局那支烛的火苗（美术评审 r2 不挡第 5 条：方块没了，可火苗没有形状，读成烛头整个在发光）：画一个水滴，
   * 外焰橙、内芯白黄、底下一点蓝，尖朝上；画布 1:2，和书斋的火苗精灵同一个摆法（底在下五分之一处，压在烛芯上）
   */
  const tearTex = () => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d')!;
    const drop = (sx: number, sy: number) => {
      g.save();
      g.translate(32, 100);
      g.scale(sx, sy);
      g.translate(-32, -100);
      g.beginPath();
      g.moveTo(32, 14);
      g.bezierCurveTo(38, 40, 46, 66, 45, 90);
      g.arc(32, 92, 13, 0, Math.PI);
      g.bezierCurveTo(18, 66, 26, 40, 32, 14);
      g.closePath();
      g.restore();
    };
    g.filter = 'blur(3px)';
    let gr = g.createLinearGradient(0, 14, 0, 106);
    gr.addColorStop(0, 'rgba(255,110,30,0)');
    gr.addColorStop(0.35, 'rgba(255,140,45,0.7)');
    gr.addColorStop(1, 'rgba(255,175,80,0.95)');
    g.fillStyle = gr;
    drop(1, 1);
    g.fill();
    g.filter = 'blur(2px)';
    gr = g.createLinearGradient(0, 40, 0, 104);
    gr.addColorStop(0, 'rgba(255,230,160,0.5)');
    gr.addColorStop(0.5, 'rgba(255,246,215,0.9)');
    gr.addColorStop(1, 'rgba(255,240,200,0.75)');
    g.fillStyle = gr;
    drop(0.42, 0.55);
    g.fill();
    g.filter = 'blur(2px)';
    g.fillStyle = 'rgba(110,150,255,0.55)';
    g.beginPath();
    g.ellipse(32, 103, 7, 4, 0, 0, Math.PI * 2);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const makeCandle = () => {
    if (candle) return;
    candle = room.addCandle(CANDLE.x, CANDLE.z, 1.25, 30);
    const stick = candle.children[0] as THREE.Mesh;
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.36, 0.26, 0.16), metalness: 0.85, roughness: 0.42 });
    useL8Tex(m, 'l8_zhutai', { repeat: [1, 2], bump: 0.4 });
    stick.material = m;
    const flame = candle.children.find((o) => (o as THREE.Sprite).isSprite) as THREE.Sprite | undefined;
    if (flame) {
      flame.material = flame.material.clone();
      flame.material.color.setRGB(1.4, 1.18, 0.9);
      flame.material.map = tearTex();
      // 烛光就在蜡头上面一点：蜡压暗一档，烛头不糊成一团白，火苗的形状才读得出
      const wax = candle.children.find((o) => (o as THREE.Mesh).geometry?.type === 'CylinderGeometry') as THREE.Mesh | undefined;
      if (wax) (wax.material as THREE.MeshStandardMaterial).color.setRGB(0.5, 0.45, 0.37);
      flame.add(halo);
      halo.scale.set(1.5 / flame.scale.x, 1.5 / flame.scale.y, 1);
    }
    // 补光从烛那边、略靠镜头一侧打向匣子的东南角
    warm.position.set(CANDLE.x + 0.4, 2.6, CANDLE.z + 1.0);
  };
  const lacquer = dressScreen(root, ctx.mats);
  let readyK = 0;
  stage.onUpdate((dt) => {
    if (!started()) return;
    const zi = has(L8_FLAG.zhao) || has(PLATE8.pending);
    readyK += ((ready() ? 1 : 0) - readyK) * Math.min(1, dt * 4);
    moon.setMarks(zi ? 0 : 1, readyK < 0.01 ? 0 : readyK);
    moon.rest(night ? null : rig.current.id, has(L8_FLAG.finale) ? 0.4 : 1);
    // 夜半那道光落下来的时候，铜人跟着亮一点
    handle.fill.intensity = 16 + 44 * lastCol;
  });
  let trayDimmed = false;
  let silverDimmed = false;
  /** 漆屏的银片：第七关每一帧都按它的状态重设颜色（level7 的 silverLit），本关每一帧在它后面再压一遍 */
  const silverMats: { mat: THREE.MeshStandardMaterial; env: number }[] = [];
  stage.onUpdate(() => {
    if (!started()) return;
    for (const { mat, env } of silverMats) {
      mat.color.setRGB(0.012, 0.013, 0.015);
      mat.roughness = 0.62;
      mat.envMapIntensity = env * 0.35;
    }
  });
  /**
   * 蜡烛（美术评审 r1 不挡第 6 条、r2 第 3 条）：案上的蜡原来是光秃秃的白圆柱，没点的那几支在月光下烛头发白、像点着了没火苗。
   * 本关给每支蜡加烛芯、顶上一小汪凹下去的旧蜡、几道蜡泪；没点的蜡收掉那层暖色自发光（书斋的 room.ts 给每支蜡都留着）。
   * 认蜡用 room.ts 里那根蜡的尺寸（半径 0.1 / 0.11、高 0.8），不改共用文件
   */
  const dressed: THREE.Mesh[] = [];
  const dressCandles = () => {
    if (dressed.length) return;
    stage.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const gp = (m.geometry as THREE.CylinderGeometry | undefined)?.parameters;
      if (m.isMesh && gp && m.geometry.type === 'CylinderGeometry' && gp.radiusTop === 0.1 && gp.radiusBottom === 0.11 && gp.height === 0.8) dressed.push(m);
    });
    const wickMat = new THREE.MeshStandardMaterial({ color: 0x17110c, roughness: 1 });
    const poolMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.45, 0.37), roughness: 0.95 });
    dressed.forEach((w, n) => {
      const wax = w.material as THREE.MeshStandardMaterial;
      wax.roughness = 0.82;
      // 没点的蜡在月光里会爆成一截白（案上那两支离镜头近）
      wax.color.multiplyScalar(0.55);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.006, 16), poolMat);
      pool.position.y = 0.398;
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.009, 0.1, 6), wickMat);
      wick.position.set(0.004, 0.445, 0);
      wick.rotation.z = 0.25;
      w.add(pool, wick);
      const drips: [number, number][] = [
        [0.7 + n, 0.17],
        [2.6 + n, 0.3],
        [4.5 + n, 0.11],
      ];
      // 三道蜡泪并成一件，十来支蜡省下六七十次绘制
      const runs = drips.flatMap(([a, len]) => [
        new THREE.CapsuleGeometry(0.016, len, 3, 6).translate(Math.cos(a) * 0.101, 0.4 - len / 2 - 0.012, Math.sin(a) * 0.101),
        new THREE.SphereGeometry(0.028, 8, 6).scale(1, 0.55, 1).translate(Math.cos(a) * 0.088, 0.398, Math.sin(a) * 0.088),
      ]);
      w.add(new THREE.Mesh(mergeGeometries(runs)!, wax));
    });
  };
  stage.onUpdate(() => {
    for (const w of dressed) {
      const lit = w.parent?.children.some((o) => (o as THREE.Sprite).isSprite && o.visible);
      (w.material as THREE.MeshStandardMaterial).emissiveIntensity = lit ? 0.1 : 0;
    }
  });
  /**
   * 镜子在锦衬上压出来的印子（DESIGN 第 5 步「锦衬里上还有它的印子」）：绒面压下去的一片，暗一点、边软，
   * 中间是镜钮压的小坑。位置、大小照第一关镜子躺在屉里的样子（front.ts：屉里 (−0.5, ·, −0.7)，镜半径 0.43 × 0.85）
   */
  const imprint = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, 'rgba(10,2,2,0.62)');
    grd.addColorStop(0.07, 'rgba(10,2,2,0.5)');
    grd.addColorStop(0.16, 'rgba(10,2,2,0.26)');
    grd.addColorStop(0.72, 'rgba(10,2,2,0.22)');
    grd.addColorStop(0.9, 'rgba(10,2,2,0.08)');
    grd.addColorStop(1, 'rgba(10,2,2,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.43 * 0.85 * 2.1, 0.43 * 0.85 * 2.1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    m.rotation.x = -Math.PI / 2;
    // 锦衬是屉里 (0, −0.215, −0.77) 一块 0.01 厚的板：换到它的局部坐标
    m.position.set(-0.5, 0.0055, -0.7 + 0.77);
    return m;
  };
  const screenMoon = new THREE.SpotLight(0xa8c0ee, 0, 30, 0.36, 0.8, 1.2);
  screenMoon.position.copy(SCREEN.c).addScaledVector(SCREEN.n, 13).add(V(0, 7, 0)).addScaledVector(SCREEN.r, -4);
  // 打在屏心偏上：屏脚下第七关的高座不跟着发紫；漆面黑、斜着看反光少，要这么亮才看得出螺钿边和银片舞姿（G4 在 ren8、ye8_3 两个机位试的）
  screenMoon.target.position.copy(SCREEN.c).add(V(0, 1.2, 0));
  screenMoon.visible = false;
  root.add(screenMoon, screenMoon.target);
  // 夜里匣子身上的一处暖光（美术评审 r1 第 5 条、不挡第 2 条：第一关的规矩是暖烛为主）：案头的烛要留到结局才点，
  // 这盏是从东北书架那几支还亮着的烛的方向来的局部暖补光（ART 四·4），很弱，只擦亮匣子东北两面和铜件；点烛以后让给案头那支
  const farWarm = new THREE.SpotLight(0xffb070, 0, 34, 0.32, 1, 1.3);
  farWarm.position.set(-8, 7.5, -7);
  farWarm.target.position.set(0, 1.6, 0);
  farWarm.visible = false;
  root.add(farWarm, farWarm.target);
  stage.onUpdate(() => {
    if (!candle) return;
    const k = room.mood.candle;
    // 书斋把烛光放在蜡头上面 0.2：一臂远的结局机位里，蜡头被照成一团白、盖住火苗（r2 不挡第 5 条）。本关这支的光提到火苗上方
    const cw = candle.children.find((o) => (o as THREE.Mesh).geometry?.type === 'CylinderGeometry');
    const cl = candle.children.find((o) => (o as THREE.PointLight).isPointLight);
    if (cw && cl) cl.position.y = cw.position.y + 0.4 * cw.scale.y + 0.75;
    farWarm.visible = started();
    farWarm.intensity = 30 * (1 - 0.7 * k);
    screenMoon.visible = started();
    screenMoon.intensity = 60;
    moon.dust.warm(k);
    // 寅时月从西窗斜进来，正照着漆屏：金线从下往上亮一遍
    const w = moon.lastWake(5);
    lacquer.light({ warm: k, awake: moon.dust.level(3), wave: w < 0 ? 0 : Math.min(1, w / 0.2) * Math.exp(-Math.max(0, w - 1.2) * 1.2), front: Math.min(1.2, w / 1.6) });
    (halo.material as THREE.SpriteMaterial).opacity = 0.3 * k;
    const f = halo.parent as THREE.Sprite | null;
    if (f) halo.scale.set(1.5 / Math.max(0.01, f.scale.x), 1.5 / Math.max(0.01, f.scale.y), 1);
    warm.intensity = k > 0.01 ? 20 * k : 0;
  });
  const deng = async () => {
    busy = true;
    input.locked = true;
    state.set(L8_FLAG.finale);
    sfx.pluck(880, 0.08, 0);
    void rig.go('fin8', 3.2);
    await tween(2.2, (k) => {
      room.mood.candle = k;
      room.applyMood();
    }, ease.out);
    hud.setChrome(false);
    await wait(2.5);
    // 冷玩 2026-12-12 #11：结局的字从画面底往上排，三行加「尘 封」加按钮占到下半屏，原来的 fin8 匣子居中，字压在匣子的铜牌、抽屉和匣脚上。
    // 字卡出来的同时镜头慢慢低下去、退一点，匣子和烛升到上半屏，字落在匣脚以下的暗处（共用的 .ending 版式不动）
    void rig.go('fin8k', 6);
    await closing(ctx, 8, '掩卷');
    // 烛光淡出，最后一张只有「璇 玑 匣」（DESIGN「结局」8）：只回标题页
    await fadeTo(0, 2.5);
    await hud.ending([], { title: '璇玑匣', stay: '回到卷首' });
    goHome();
  };
  const lightUp = () => {
    if (busy) return;
    void deng();
  };
  let deskCandles = false;
  input.add(candleHit, {
    name: '案头的烛',
    views: ['xia8', 'an8'],
    enabled: () => started() && has(L8_FLAG.feng) && !has(L8_FLAG.finale),
    onClick: lightUp,
  });

  // =====================================================================
  //  开关、读档
  // =====================================================================
  const fadeTo = (v: number, dur: number) => {
    const u = stage.grade.uniforms.uFade;
    const from = u.value as number;
    return tween(dur, (k) => (u.value = from + (v - from) * k), ease.inOutSine);
  };
  /**
   * 走夜时画面上闪一帧的大黑块（冷玩 r2、r3、r5、2026-12-12 #8 都报过，浏览器验证 2026-12-12 逐帧推出来了：铜人机位、
   * 镜在左手，约十来帧出一次，一块 540×540 的纯黑矩形）。根子不在本关：第六关钟架两头的卷首（bells6.ts 的 beamEndGeometry）
   * 是 ExtrudeGeometry 挤出来的，倒角里有 26 个面积为零的三角形，three 给它们算出来的法线是 (0,0,0)。着色器里 normalize(0)
   * 得 NaN；这些三角形是没有面积的细缝，平时一个像素也盖不到，镜头的呼吸让它偶尔扫到 4 倍抗锯齿的某个采样点——
   * 一个 NaN 像素进了泛光，被最粗那一级模糊抹成一整块。本关夜里屋子暗、泛光吃得重、铜人机位又正对着北墙的钟架，所以总在这儿报。
   * 这里只是兜底：把全场景 ExtrudeGeometry 上零长的法线补成随便一个单位向量（面积为零的面，朝哪都一样；补完连推 114 帧没有再出）。
   * 根子该在第六关改（见 docs/levels/L8/reviews/coldplay-2026-12-12-fixes.md「需要主 session 改的」），改了以后这一段可以删
   */
  let mended = false;
  const mendNormals = () => {
    if (mended) return;
    mended = true;
    const seen = new Set<unknown>();
    stage.scene.traverse((o) => {
      const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      const N = geo?.attributes?.normal;
      if (!(o as THREE.Mesh).isMesh || geo?.type !== 'ExtrudeGeometry' || !N || seen.has(N)) return;
      seen.add(N);
      let n = 0;
      for (let i = 0; i < N.count; i++) {
        const x = N.getX(i);
        const y = N.getY(i);
        const z = N.getZ(i);
        if (!(x * x + y * y + z * z > 1e-12)) {
          N.setXYZ(i, 0, 0, 1);
          n++;
        }
      }
      if (n) N.needsUpdate = true;
    });
  };
  /** 夜里的书斋（全局状态本关自己设：第七关 HANDOFF） */
  const begin = () => {
    root.visible = true;
    mendNormals();
    ctx.l6?.dormant();
    ctx.l6?.night8();
    // 第四关结局的金光到夜里还亮着，亥时那一镜读成探照灯：第四关加的把手（主 session 2026-12-10 准的，只加不改）
    ctx.l4?.night8();
    ctx.l7?.dormant();
    // 第五关的镜案摆回来（结局以后的样子，光都不亮、不收输入）：第五关 session 加的把手，没加好就跳过（主 session 2026-12-10 定）
    (ctx.l5 as { show8?: () => void } | undefined)?.show8?.();
    // 透光镜「先拿在手上」的那一下在这里登记，不在建场景时：上面第五关的 show8() 会把物品栏里透光镜的点法清回默认
    // （它自己的 dormant() 里 readers.delete），建场景时登记的那一份到这儿已经没了（浏览器验证 2026-12-12 查出来的：点镜直接进了细看）
    inv.readers.set('lens', lensReader);
    const sun = ctx.l6?.sun();
    if (sun) {
      sun.light.intensity = 0;
      sun.light.visible = false;
      sun.shaft.visible = false;
    }
    ctx.l6?.hz(0);
    const m = room.mood;
    // 2026-12-22 提亮一档：屋里的轮廓看得见，暗处还是暗的
    m.key = 0.5;
    m.fill = 0.9;
    m.hemi = 0.95;
    m.env = 0.8;
    m.moon = 1.5;
    m.candle = has(L8_FLAG.finale) ? 1 : 0;
    m.burn = 0;
    // 浮尘压到三成半：书斋机位远，烛光收了以后一粒粒冷白，冷玩 r1 当成了画面噪点
    m.dust = 0.35;
    m.wall.setRGB(0.78, 0.84, 1.0);
    room.setNight(0);
    room.applyMood();
    // 全景窗里画的那轮月压掉，换成 moon8 里跟着时辰走的那轮（主 session G4 条件 1）
    room.moonDisc(false);
    stage.grade.uniforms.uWarm.value = 0.12;
    stage.grade.uniforms.uVignette.value = 1;
    stage.grade.uniforms.uLensMask.value = 0;
    stage.renderer.toneMappingExposure = 1.05;
    handle.root.visible = true;
    // 铜人脸上、胸前的一点暖光，背后一道冷边（第七关自己的两盏，不加灯）
    handle.fill.intensity = 16;
    handle.rim.intensity = 1.6;
    // 铜人那一角（美术评审 r1）：座前空朱漆盘的金沿夜里发白、像个选中框，本关换成压暗的旧金；漆屏夜里一整块黑，给一层很淡的月光
    if (!trayDimmed) {
      trayDimmed = true;
      const dull = (ctx.mats.gold as THREE.MeshStandardMaterial).clone();
      dull.color.multiplyScalar(0.25);
      dull.roughness = 0.8;
      handle.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material === ctx.mats.gold && m.parent && m.parent.children.length === 9 && Math.abs(m.parent.position.z - 1.38) < 0.01) m.material = dull;
      });
    }
    // 漆屏上平脱的舞姿压暗（G5 冷玩 r4：持扇剪影太显眼，一直当成主谜题；第七关的东西，本关不抢戏）
    if (!silverDimmed) {
      silverDimmed = true;
      // 第七关的把手里没有银片，照它的做法认：屏心大小的平面、alphaTest 0.5 的金属（第七关 station7 那五片）
      handle.root.traverse((o) => {
        const m = o as THREE.Mesh;
        const mat = m.material as THREE.MeshStandardMaterial;
        const geo = m.geometry as THREE.PlaneGeometry | undefined;
        if (!m.isMesh || !mat?.isMeshStandardMaterial || (mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial || mat.alphaTest !== 0.5) return;
        if (geo?.type !== 'PlaneGeometry' || geo.parameters.width !== SCREEN.w) return;
        silverMats.push({ mat, env: mat.envMapIntensity });
      });
    }
    moon.room8.visible = true;
    makeCandle();
    dressCandles();
    moon.dust.cover(stage.scene);
    if (get<number>(L8_SAVE.nights, 0) > 0 || has(L8_FLAG.zhao) || has(PLATE8.pending)) moon.dust.awake();
    // 冷玩 2026-12-12 #7：字幕说「案头那支烛还没点」，匣子近景里看得见两支没点的烛（本关这支，和书斋原有、站在匣后的那支），
    // 只有本关这支点得着，点另一支没有任何回应。书案上的烛都认：点哪支都是点灯（烛光本来就是一起亮的，room.mood.candle）
    if (!deskCandles) {
      deskCandles = true;
      for (const w of dressed) {
        const g = w.parent;
        if (!g || g === candle || Math.hypot(g.position.x, g.position.z) > 9) continue;
        const top = w.position.y + 1.0;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, top, 12), hit());
        m.position.y = top / 2;
        g.add(m);
        input.add(m, { views: ['xia8', 'an8'], enabled: () => started() && has(L8_FLAG.feng) && !has(L8_FLAG.finale), onClick: lightUp });
      }
    }
    // 屉里的锦衬（第一关的毡换成锦，只在第八关）
    if (drawer && !(drawer.pad.material as THREE.Material).userData.l8) {
      // G4（美术评审 r1 不挡第 5 条）：纹样放大到团花读得出（原来 2×1.2 次，糊成红毛毡）；红压暗、压饱和，不比紫檀抢眼
      const jin = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.44, 0.2, 0.16), roughness: 0.85 });
      jin.userData.l8 = true;
      useL8Tex(jin, 'l8_jin', { repeat: [0.8, 0.48] });
      drawer.pad.material = jin;
      // 原来那个边缘清楚的同心圆是屉里别的东西投下来的影子（像靶心）：锦衬在本关不收影子
      drawer.pad.receiveShadow = false;
      drawer.pad.add(imprint());
    }
  };
  /** 物品栏：透光镜（不在托上、没封匣时）、木心（没安回时） */
  const carry = () => {
    const items: string[] = [];
    if (s[0] === 0 && !has(L8_FLAG.feng)) items.unshift('lens');
    if (!s[1]) items.push(L7_ITEM.xin);
    state.items = items;
    state.save();
    inv.drop();
    inv.refresh();
    hud.setLens(items.includes('lens'), false);
  };
  /** 照 flag 摆好（开局、读档） */
  const restore = () => {
    s = restoreL8(has, get);
    // 接过镜以后镜一定在手里（旧夹具、旧存档里可能记成还在铜人手里，读回来接不了、封不了匣）
    if (has(L8_FLAG.di) && s[0] !== 0) setS(0, 0);
    poseFig();
    placeMirror();
    moon.setMoon(NIGHT.from, 0);
    moon.setColumn(0);
    moon.setFake(null, 0);
    moon.setPlate(0, 0);
    moon.setCeiling(0, 0);
    ctx.l3?.run?.(0);
    if (has(L8_FLAG.zhao)) {
      // 照过了：铜人转向你、托着镜递过来（接过以后放下手）；葭灰浮在月光里，封匣以后落在匣上
      if (!has(L8_FLAG.di)) void giveBack(true);
      else {
        // 接过镜以后：还朝着你，左手放下（和 takeBack 收尾的姿势一样）
        // 冷玩 2026-12-12 #12（读档前后铜人胸前不一样）：照匣那一刻右臂是收在胸前斜握着扇的（rk = 1），递镜、接镜都不再动它；
        // 读档时镜已经回到手里，poseFig 按「镜不在铜人手里」把右臂放回了伸直（rk = 0），胸前那把扇不见了。这里照没读档时的样子收回来
        rk = 1;
        applyR();
        fig.turn.rotation.y = GIVE_YAW;
        cur.LA = ANG.arm[0];
        fig.arms.L.swing.rotation.x = 0;
        fig.arms.R.swing.rotation.x = -0.5;
        fig.look.rotation.x = 0.12;
        show();
        mirror.visible = false;
      }
      moon.setAsh(1, has(L8_FLAG.feng) ? 1 : 0);
    } else moon.setAsh(0, 0);
    drawer?.set(!has(L8_FLAG.feng), has(L8_FLAG.feng), true);
    if (has(L8_FLAG.feng)) void ctx.l1?.seal?.(true);
  };

  ctx.startL8 = passage(ctx, 8, 'an8', () => {
    begin();
    restore();
    carry();
  }, () => {
    void wait(8).then(() => {
      if (!letterRead && !night && !hud.noteOpen && !inv.isExamining && !get(L8_SAVE.nights, 0) && rig.current.id === 'an8') hud.say('师父的信还压在案头。对面那座水钟也停着，点它就能放水。', 6);
    });
  });

  if (started()) {
    hud.clearEnded();
    begin();
    restore();
    carry();
    rig.snap(has(L8_FLAG.finale) ? 'fin8' : has(L8_FLAG.zhao) && !has(L8_FLAG.feng) ? (has(L8_FLAG.di) ? 'xia8' : 'ren8') : 'an8');
    if (has(L8_FLAG.finale)) {
      hud.setChrome(false);
      hud.setEnded();
    }
    if (has(PLATE8.pending) && !has(L8_FLAG.zhao)) {
      // 旧版 l8_zhao 代表已看过满室星光。新版仅在光到盘面、尚未留印时复原辨星。
      const resume = () => {
        if (input.locked) return window.setTimeout(resume, 150);
        void zhao(true);
      };
      window.setTimeout(resume, 0);
    }
  }

  // =====================================================================
  //  验收用的把手（只在开发版）
  // =====================================================================
  if (import.meta.env.DEV) {
    /** 天盘上星图的手性和第一关刻的北斗一致（主 session 2026-12-10：宿序绕向要一致） */
    const crossS = (a: [number, number], b: [number, number], c: [number, number]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const bd = chart.stars.filter((x) => x.name === '北斗').map((x) => {
      const [px, pz] = onPlate(x);
      return [px, -pz] as [number, number];
    });
    const l1 = DIPPER.map((d) => d.p);
    const ok = bd.length === 7 && Math.sign(crossS(bd[0], bd[1], bd[6])) === Math.sign(crossS(l1[0], l1[1], l1[6]));
    if (!ok) console.error('第八关：天盘上的星图和第一关刻的北斗手性不一致');
    (window as unknown as { __l8: unknown }).__l8 = {
      moon,
      chart,
      fig,
      // 这两个量手位的把手也走 withPose：不调 show()，第八关没开始时调它们也不盖第七关的姿态
      handOk: () => {
        const { palm, hand } = withPose(AIM.f, AIM.a, () => ({
          palm: handMount.getWorldPosition(new THREE.Vector3()),
          hand: fig.arms.L.hand.getWorldPosition(new THREE.Vector3()),
        }));
        return { palm: palm.toArray(), hand: hand.toArray(), logic: handAt(AIM.f, AIM.a), column: COLUMN.at, inColumn: castHand(AIM.f, AIM.a).land?.on };
      },
      /** 某个姿势下掌心（托镜那一点）在哪：核 logic.ts 的 handAt */
      palm: (f: number, a: number) => {
        const { p, n } = withPose(f, a, () => ({
          p: handMount.getWorldPosition(new THREE.Vector3()),
          n: Z.clone().applyQuaternion(handMount.getWorldQuaternion(new THREE.Quaternion())),
        }));
        return { p: p.toArray().map((v) => +v.toFixed(3)), logic: handAt(f, a).map((v) => +v.toFixed(3)), n: n.toArray().map((v) => +v.toFixed(3)), nLogic: handMirrorN(f, a).map((v) => +v.toFixed(3)) };
      },
      chirality: ok,
      state: () => ({ s: [...s], night, nightT, busy, view: rig.current.id }),
      /** 摆成某个状态（验收用）：[镜, 心, 面, 臂] */
      set: (m: number, x: number, f: number, a: number) => {
        state.set(L8_SAVE.pose, [m, f, a]);
        if (x) state.set(L8_FLAG.xin);
        else state.flags[L8_FLAG.xin] = false;
        restore();
        carry();
      },
      night: startNight,
      inColumn: (f: number, a: number) => l8InColumn(f, a),
      zhao: () => void zhao(),
      di: () => void takeBack(),
      feng: () => void feng(),
      deng: () => void deng(),
      NIGHT_SEC,
      faces: L8_FACE,
    };
  }
}
