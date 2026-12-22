import { passage, nextChapter, closing } from '../passage';
import * as THREE from 'three';
import { ease, lerp, tween, wait } from '../../engine/tween';
import type { DragCtx } from '../../engine/interact';
import type { Ctx } from '../ctx';
import { hitMat } from '../mats';
import type { Room } from '../room';
import { LUSHU } from '../level6/logic';
import { ANG, buildFigure } from './figure7';
import {
  ALL_ORGANS,
  fanOff,
  hintsL7,
  joined,
  L7_FLAG,
  L7_ITEM,
  L7_SAVE,
  lit,
  moveText,
  nextMove,
  ORGAN_SAY,
  ORGAN_SEG,
  ORGANS,
  organBit,
  place,
  POSE_START,
  POSE_ASLEEP,
  DEMO,
  POSE_TARGET,
  sceneFromFlags,
  SEGS,
  SOLUTION,
  step,
  sung,
  type Move,
  type Organ,
  type Pose,
} from './logic';
import { applySun, buildStation7, F, FACE_WINDOW, SCREEN, STAND_YAW } from './station7';

/**
 * 第七关《流注》：书斋西南角、西窗下的机关铜人（设计见 docs/levels/L7/DESIGN.md，纯逻辑在 ./logic.ts）。
 *
 * G3 垂直切片：合会（五脏拖回胸腹）、顉其颐（扳头、吸气、四片银逐片亮、哼）做到成品；
 * 歌合律、捧其手、废其心是灰盒（钟磬相应、舞四拍、袍开、取心、日落都有，节奏和镜头 G4 再磨）。
 */

/** 这一关带进来的东西：只有透光镜 */
const L7_KEEP = ['lens'];
/**
 * 本关的曝光（交接契约：谁开局谁设）。第六关是 1.5；申时斜阳直射铜人和漆屏，1.5 下亮部（95%）0.82、整片超出第一关的范围，降到 1.3（G3 对照统计）
 */
const L7_EXPOSURE = 1.3;
/** 合会前转座朝着座前（朝南偏西一点，正对朱漆盘）；五件齐了转向西窗 */
const START_FACE = STAND_YAW;
/** 黄钟管那束光：开局压到管身微亮、光柱没了 */
const HZ_WEAK = 0.12;

const freqOf = (lu: number) => 523.25 * (81 / LUSHU[lu]);
/** 那句歌：第六关照着谱架敲出来的头一句（第几根管、是不是敲在小鸟上） */
const SONG: [number, boolean][] = [
  [0, false],
  [7, true],
  [2, false],
  [9, true],
  [4, false],
  [11, true],
];

export function hints7(ctx: Ctx): string[] {
  return hintsL7(
    (f) => ctx.state.has(f),
    <T>(k: string, d: T): T => ctx.state.get<T>(k, d),
  );
}

interface Ang {
  head: number;
  LA: number;
  RA: number;
  fan: number;
  levers: number[];
}
const angOf = (p: readonly number[]): Ang => ({
  head: ANG.head[p[0]],
  LA: ANG.arm[p[1]],
  RA: ANG.arm[p[2]],
  fan: ANG.fan[p[3]],
  levers: [ANG.lever[p[0]], ANG.lever[p[1]], ANG.lever[p[2]], ANG.lever[p[3]]],
});

export function buildLevel7(ctx: Ctx, room: Room): void {
  const { state, input, hud, sfx, rig, stage, inv } = ctx;
  const has = (f: string) => state.has(f);
  const get = <T>(k: string, d: T): T => state.get<T>(k, d);
  const started = () => has(L7_FLAG.start);

  // =====================================================================
  //  器物
  // =====================================================================
  const st = buildStation7(ctx);
  const fig = buildFigure(ctx.mats);
  st.seat.add(fig.root);
  // 第七关开关之前整个角落不显示（第六关的机位看不到这里，可是省得多算一份阴影）
  st.root.visible = started();

  // 把手亮起来：玉自己透光，外面再罩一团柔光；护心镜外面是一圈
  const softSpot = (stops: [number, number][]) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    for (const [at, a] of stops) r.addColorStop(at, `rgba(255,255,255,${a})`);
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const soft = softSpot([[0, 0.95], [0.35, 0.42], [1, 0]]);
  /** 中间一点亮、边上散得快：余光、手光用，免得看成一只圆球 */
  const spark = softSpot([[0, 1], [0.12, 0.6], [0.3, 0.22], [0.6, 0.06], [1, 0]]);
  const glowBall = (size: number) => {
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0x9fe8bf, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    h.scale.setScalar(size);
    h.position.y = fig.pulls.L.ring.y;
    return h;
  };
  const glowRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.29, 0.022, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0x9fe8bf, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }),
  );
  const halos: Record<'L' | 'R' | '息', THREE.Mesh | THREE.Sprite> = { L: glowBall(0.7), R: glowBall(0.7), 息: glowRing };
  const jades = { L: fig.pulls.L.jade, R: fig.pulls.R.jade, 息: fig.knob };
  const JADE_BASE = fig.knob.emissiveIntensity;
  fig.pulls.L.root.add(halos.L);
  fig.pulls.R.root.add(halos.R);
  glowRing.position.z = 0.05;
  fig.mirror.add(glowRing);
  // 不被手臂挡：第三档指的那只玉环躲在举起的手臂后面时，光晕照样看得见（G5 冷玩：第三档指着右珠，右珠在扇臂后面）
  for (const h of Object.values(halos)) ((h.renderOrder = 8), (h.visible = false), (h.userData.noShadow = true));
  const lightUp = (k: keyof typeof halos, v: number) => {
    halos[k].visible = v > 0.01;
    (halos[k].material as THREE.Material).opacity = Math.min(1, v);
    jades[k].emissiveIntensity = JADE_BASE + 1.1 * Math.min(1.2, v);
  };
  const glow = (color: number, size: number, on: THREE.Object3D) => {
    const h = glowBall(size);
    h.material.color.setHex(color);
    if (color !== 0x9fe8bf) h.material.map = spark;
    h.position.set(0, 0, 0);
    h.renderOrder = 8;
    h.visible = false;
    h.userData.noShadow = true;
    on.add(h);
    return h;
  };
  const setGlow = (h: THREE.Sprite, v: number) => {
    h.visible = v > 0.01;
    h.material.opacity = Math.min(1, v);
  };
  /** 腰间玉环的光 */
  const sashGlow = glow(0x9fe8bf, 0.6, fig.sash.root);
  sashGlow.position.y = fig.sash.ring.y;
  /** 光带走过以后留在颈、左肩、右肩、右腕上的余光（1 → 0，一秒多），和每一处眼下多大 */
  const embers = [0, 1, 2, 3].map(() => glow(0xffa640, 0.8, fig.torso));
  const ember = [0, 0, 0, 0];
  // 叠在金胸甲上也看得出：比白还亮一截
  for (const h of embers) h.material.color.setRGB(2.2, 1.1, 0.32);
  /** 被点偏了、或者要引人看：颤一下、亮一下（1 → 0） */
  const jolt = { L: 0, R: 0, 腰: 0 };
  /** 指针停在哪只把手上 */
  let hoverAt: keyof typeof halos | null = null;
  /** 点了以后那一处闪一下（G5 冷玩：静音下点护心镜第三、四下「没有任何反馈」） */
  const flash = { L: 0, R: 0, 息: 0 };
  /** 示范时那一处的光一直亮着，扳完、吸完才放（G5 第三轮：原来只闪 0.7 秒，冷玩没看到珠亮，只看到头歪，当成自己点的） */
  const demoHold = { L: 0, R: 0, 息: 0 };
  /**
   * 玩家自己扳过展脚、按过护心镜没有（G5 第三轮）：没用过的那几处，流注时光晕一直轻轻地一呼一吸，用过一次就不再亮。
   * 只指地方。不存档：读档回来没用过的照样亮
   */
  const used = { tilt: false, breath: false };
  /** 合会完了亮一遍能动的地方（左环、右环、护心镜各闪一下，只这一回）；-1 = 没在亮 */
  let introT = -1;
  /** 放错槽口以后，对的那个槽口亮一阵 */
  let cueT = 0;
  // 捧手：举着的右手上一盏暖光
  const handLight = new THREE.PointLight(0xffb060, 0, 2.2, 2);
  handLight.position.set(0, -0.15, 0.2);
  fig.arms.R.hand.add(handLight);
  const handGlow = glow(0xffb45a, 1.7, fig.arms.R.hand);
  handGlow.position.set(0, -0.12, 0.05);
  // 唱、舞的时候脸上泛暖（G5 冷玩第二轮：面板脸在交互机位的距离上偏暗，唱的时候镜头又切走了，没人看见它的脸）。
  // 脸是磨光的铜，补一盏点光只多一块高光、照不亮；改成面板自己微微发暖，自发光走脸自己的贴图，錾纹还在
  const faceMat = fig.M.facePair[0] as THREE.MeshStandardMaterial;
  faceMat.emissive.setHex(0xffa860);
  if (faceMat.map) faceMat.emissiveMap = faceMat.map;
  faceMat.emissiveIntensity = 0;
  faceMat.needsUpdate = true;
  const faceLight = {
    get intensity() {
      return faceMat.emissiveIntensity;
    },
    set intensity(v: number) {
      faceMat.emissiveIntensity = v;
    },
  };
  /** 唱的近景里、唱着等捧手和舞的时候 */
  const FACE_FILL = 0.5;
  const FACE_SING = 0.25;

  // 五件脏器：盘里平躺着（心是立着的灯笼）、胸里贴着槽板
  const inTray = (o: Organ) => {
    const g = fig.organs[o];
    st.tray.add(g);
    g.position.copy(st.trayAt[o]);
    g.rotation.set(o === '心' ? 0 : -Math.PI / 2, 0, 0);
    if (o === '心') g.position.y = 0.23;
    g.scale.setScalar(1);
  };
  const inSlot = (o: Organ) => {
    const g = fig.organs[o];
    fig.torso.add(g);
    g.position.copy(fig.slots[o].at);
    if (o === '心') g.position.z = 0.03;
    g.rotation.set(0, 0, 0);
    g.scale.setScalar(1);
  };

  // =====================================================================
  //  机位
  // =====================================================================
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const yawF = (a: number, d: number) => V(Math.sin(a) * d, 0, Math.cos(a) * d);
  /** 入关：从南边偏西看过去，铜人和高座在前，漆屏在它左后方；窗光从它右后方来，铜人半背着光 */
  rig.add({ id: 'hall7', parent: null, target: V(22.5, 1.2, 16), yaw: 0.28, pitch: 0.2, dist: 19.5, yawRange: 0.45, pitchMin: 0.04, pitchMax: 0.6, distMin: 14, distMax: 20.5 });
  /**
   * 交互机位（诚实条件 5）：两只展脚、护心镜、两臂、举到头顶的扇、座前漆盘、身后漆屏上的影子和四片银同框。
   * 不正对它：正对着的话影子正好落在它自己身后；从光那边往南偏 50° 看，人和影子分开
   */
  rig.add({ id: 'ren7', parent: 'hall7', target: F.clone().add(V(-1.5, 3.5, -0.9)), yaw: 0.12, pitch: 0.17, dist: 14.6, yawRange: 0.3, pitchMin: 0.0, pitchMax: 0.45, distMin: 10, distMax: 16.5, label: '铜人' });
  /**
   * 交互机位分两段（G4 第 3 条；诚实条件 5 按阶段细化，不是放宽）：
   * - 合会以前（hehui）：照旧，座前漆盘入画——五脏要从盘里拿；
   * - 合会以后（liu，流注、捧手）：盘用完了，推近到上身占画宽约 0.40，四片银、影子、铜人同框。
   * 两段的基准是 16:9 的；画幅窄了（4:3、竖屏）照 REN_FIT 退远、往左让（影子落在铜人左边的屏上），
   * 表里的数是在页面里照 __l7.checkFrame、checkClicks 搜的。
   */
  const REN_STAGE = {
    // distMin 没跟着 G5 冷玩（「滚轮几乎放大不了」）推近：这两段的目标点在铜人和漆屏之间，推近了是往屏上凑，头先出画。
    // 展脚改成整只都点得动（见下面「扳展脚」），不靠推近
    hehui: { target: F.clone().add(V(-1.5, 3.5, -0.9)), yaw: 0.12, pitch: 0.17, dist: 14.6, distMin: 10, distMax: 16.5 },
    liu: { target: F.clone().add(V(-1.514, 4.096, -0.97)), yaw: 0.2, pitch: 0.12, dist: 11.983, distMin: 8.5, distMax: 14.6 },
  };
  type RenStage = keyof typeof REN_STAGE;
  /**
   * 画幅 → [画幅, 往左让多少（世界单位，沿镜头右方的反方向）, 退远多少, 偏航加多少, 俯仰加多少, 目标点抬高多少]；
   * 画幅从宽到窄排。让、退远在两行之间线性插；偏航、俯仰、抬高不插，取宽的那一行的
   * （竖屏不是横屏缩小：可以换偏航、俯仰）。G5 第三轮前在 0.745 画幅上把偏航 0～−0.06、俯仰 0～0.12 按格扫过：
   * 右珠露没露出来是一块一块的，两个好的角度中间插出来的常常是坏的（0.68、0.82 都插坏过）
   */
  const REN_FIT: Record<RenStage, number[][]> = {
    // 竖屏（375×812）：开局姿态的左臂出画——往铜人那边让、近一点
    hehui: [
      [16 / 9, 0, 0],
      [1, 0, 0],
      [0.462, -1.5, -1],
    ],
    // 4:3：举着右臂、扇平伸（0011）时扇的影子落在屏的最左头，原样画幅里整片出画；让 0.95、退 1.1 才进来。
    // 竖屏：同一个偏航退远、略俯（上身占画宽 0.30）。侧过 1.2 弧度（屏在左、铜人四分之三侧在右）上身能到 0.48，
    // 可是右臂和扇都举满（x022 三个姿态）时右珠躲在扇后面，诚实条件 11 不过，没用
    liu: [
      [16 / 9, 0, 0],
      [4 / 3, 0.95, 1.1],
      [1, 0.95, 6],
      [0.75, 0.95, 7],
      // 0.74 到 0.6：偏航 −0.06、俯 0.12。G5 第三轮前扇改成真扇骨、整张扇面以后，右臂举、扇全开（x022）时
      // 原来 0.6 那一行（偏航 −0.08、俯 0.05）扇面盖住右珠六成
      [0.74, 0.96, 7.2, -0.06, 0.12],
      [0.6, 1.08, 10.1, -0.06, 0.12],
      // 竖屏偏航 -0.08：右脚长了一成以后，头摆正、右臂举起、扇合着的三个姿态右珠还只露两成（G5，__l7.beadVis）
      [0.462, 1.2, 13, -0.08, 0.1],
    ],
  };
  const renParams = (seg: RenStage, aspect: number) => {
    const b = REN_STAGE[seg];
    const t = REN_FIT[seg];
    const at = (row: number[], j: number) => row[j] ?? 0;
    let f = [1, 2, 3, 4, 5].map((j) => at(t[t.length - 1], j));
    if (aspect >= t[0][0]) f = [1, 2, 3, 4, 5].map((j) => at(t[0], j));
    else
      for (let i = 0; i < t.length - 1; i++)
        if (aspect <= t[i][0] && aspect >= t[i + 1][0]) {
          const k = (t[i][0] - aspect) / (t[i][0] - t[i + 1][0]);
          const hold = k < 1 ? t[i] : t[i + 1];
          f = [1, 2, 3, 4, 5].map((j) => (j <= 2 ? lerp(at(t[i], j), at(t[i + 1], j), k) : at(hold, j)));
          break;
        }
    const [sh, dd, dyaw, dpitch, dy] = f;
    return {
      target: b.target.clone().add(V(-Math.cos(b.yaw) * sh, dy, Math.sin(b.yaw) * sh)),
      yaw: b.yaw + dyaw,
      pitch: b.pitch + dpitch,
      dist: b.dist + dd,
      distMin: b.distMin,
      distMax: b.distMax + dd,
    };
  };
  const renStageNow = (): RenStage => (has(L7_FLAG.hehui) ? 'liu' : 'hehui');
  /** 交互机位照眼下的阶段、画幅摆（合会一完成、读档、转屏时调） */
  const renStage = () => {
    const v = rig.views.get('ren7')!;
    const b = renParams(renStageNow(), stage.camera.aspect);
    v.target.copy(b.target);
    v.yaw = b.yaw;
    v.pitch = b.pitch;
    v.dist = b.dist;
    v.distMin = b.distMin;
    v.distMax = b.distMax;
    zoneFit(aspectNow(), v.dist);
    rig.refit(v);
    xiongFit();
  };
  window.addEventListener('resize', () => renStage());
  const aspectNow = () => window.innerWidth / Math.max(1, window.innerHeight);
  /** 两只玉环外面一圈：点偏了也有回应 */
  const nearZones = {} as { L: THREE.Mesh; R: THREE.Mesh };
  for (const k of ['L', 'R'] as const) {
    const z = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), new THREE.MeshBasicMaterial({ visible: false }));
    z.position.y = fig.pulls[k].ring.y;
    z.userData.noShadow = true;
    fig.pulls[k].root.add(z);
    nearZones[k] = z;
  }
  /** 交互机位里点的东西：展脚珠（两个点区）、护心镜、捧手。半径是建的时候的 */
  const ZONES: [THREE.Object3D, number][] = [
    [fig.beadZones.L, 0.2],
    [fig.beadZones.R, 0.2],
    [fig.beadRest.L, 0.2],
    [fig.beadRest.R, 0.2],
    [fig.pulls.L.zone, 0.26],
    [fig.pulls.R.zone, 0.26],
    // 环边：竖屏放到至少 44 像素半径
    [nearZones.L, 0.275],
    [nearZones.R, 0.275],
    [fig.sash.zone, 0.2],
    [fig.mirrorZone, 0.3],
    [fig.handZone, 0.34],
  ];
  /**
   * 竖屏：交互机位退远了，珠子在手机上只剩十来个像素——隐形的点区按屏上至少约 44 CSS 像素放大（ACCEPTANCE「可点目标」）。
   * 横屏不动。返回放大倍数（checkClicks 照同一个算）
   */
  const zoneFit = (aspect: number, dist: number) => {
    const fov = aspect < 1 ? 36 + (1 - aspect) * 34 : 36;
    const pxPerUnit = window.innerHeight / 2 / (dist * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
    for (const [z, r] of ZONES) z.scale.setScalar(aspect < 1 ? Math.max(1, 22 / (r * pxPerUnit)) : 1);
  };
  /**
   * 合会用近景（2026-12-22）：朱漆盘由铜杆托着升到腰前（st.liftTray），盘和敞开的胸腔同框（诚实条件 6），槽口比原来大一倍多。
   * 原来盘在座上、胸在上头，一个框里要装下两头，槽口只有三十来个像素，只能挨个试（冷玩 2026-12-12 D2）。
   */
  // 偏航 ±0.16（冷玩 2026-12-12 D8）：再往一边转，镜头正落在两道冷平行光打在漆盘上的反光方向里，盘沿糊成一片纯白
  const XIONG_YAW = 0.16;
  const XIONG = { wide: { y: 3.53, dist: 4.65 }, tall: { y: 3.75, dist: 6.4 } };
  const xiong7 = rig.add({ id: 'xiong7', parent: 'ren7', target: F.clone().add(yawF(STAND_YAW, 0.7)).setY(XIONG.wide.y), yaw: STAND_YAW + 0.03, pitch: 0.3, dist: XIONG.wide.dist, yawRange: XIONG_YAW, pitchMin: 0.12, pitchMax: 0.5, distMin: 3.5, distMax: 5.5, label: '胸腹' });
  /** 盘升了几成 */
  let liftK = 0;
  const xiongFit = () => {
    const portrait = aspectNow() < 1;
    const x = portrait ? XIONG.tall : XIONG.wide;
    xiong7.target.y = x.y;
    xiong7.dist = x.dist;
    xiong7.distMin = x.dist * 0.78;
    xiong7.distMax = x.dist * 1.22;
    for (const o of ORGANS) fig.slots[o].zone.scale.setScalar(portrait ? 1.15 : 1);
    rig.refit(xiong7);
    // 歌的近景：竖屏画面窄，退远、往它右边那只展脚那头挪一点，两颗珠都进画（375×812 下离边 78 像素以上）
    const gd = portrait ? 8.6 : 4.8;
    ge7.dist = ge7.distMin = ge7.distMax = gd;
    ge7.target.copy(GE_T).add(V(-Math.cos(ge7.yaw), 0, Math.sin(ge7.yaw)).multiplyScalar(portrait ? 0.35 : 0));
    rig.refit(ge7);
  };
  /** 盘里每件脏器的隐形抓取面：躺在盘里时，局部 Y 是盘的纵深、局部 Z 朝上。细长的那件（脾）照这个面拿，不必点得准 */
  const grabs = {} as Record<Organ, THREE.Mesh>;
  for (const o of ORGANS) {
    const b = new THREE.Box3().setFromObject(fig.organs[o]);
    const sz = b.getSize(new THREE.Vector3());
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.min(Math.max(sz.x + 0.06, 0.36), 0.46), 0.6, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
    m.position.z = o === '心' ? 0 : 0.12;
    if (o === '心') m.rotation.x = Math.PI / 2;
    fig.organs[o].add(m);
    grabs[o] = m;
  }
  /**
   * 歌（G5）：上半身四分之三侧，脸迎着斜阳，两只展脚、护心镜在画里。先在这里唱头两声，再切到北墙钟磬架听它们相应。
   * 冷玩第二轮：原来一唱就切到钟磬架，「完全没看到它唱的时候脸是什么样子」。竖屏退远（展脚要在画里），见 xiongFit
   */
  const GE_T = F.clone().add(V(0, 4.85, 0));
  const ge7 = rig.add({ id: 'ge7', parent: 'ren7', target: GE_T.clone(), yaw: FACE_WINDOW - 0.55, pitch: 0.06, dist: 4.8, yawRange: 0, pitchMin: 0.06, pitchMax: 0.06, distMin: 4.8, distMax: 4.8, orbit: false });
  /** 舞罢取心：胸扇又开，正对着胸口 */
  rig.add({ id: 'xin7', parent: 'ren7', target: F.clone().add(yawF(FACE_WINDOW, 0.3)).setY(4.35), yaw: FACE_WINDOW - 0.3, pitch: 0.04, dist: 5.8, yawRange: 0.35, pitchMin: -0.1, pitchMax: 0.5, distMin: 3.2, distMax: 8, label: '心' });
  // 终章：铜人右手伸向西窗（指南车上引臂的木人）。镜头站在窗这一侧：落日最后一道红光平平地打在它脸上、手上，
  // 影子长长地投在漆屏上（G3 两轮美术评审：结局停在交互机位等于没有演出；从侧面看，落日照的那一面看不见）。
  // 往下俯：书斋全景图（公用）的窗里画着一轮月亮，申时不该有，平视会入画
  const mo7 = rig.add({ id: 'mo7', parent: 'ren7', target: F.clone().add(V(0.4, 3.55, 0.3)), yaw: 0.25, pitch: 0.3, dist: 9.6, yawRange: 0.5, pitchMin: 0.2, pitchMax: 0.5, distMin: 5, distMax: 12, label: '西窗' });
  // 竖屏：伸向西窗的那只手出画——按画幅退远（横屏不动；375×812 退 3）
  const fitMo = () => {
    const a = window.innerWidth / Math.max(1, window.innerHeight);
    const k = Math.min(1, Math.max(0, (1 - a) / (1 - 0.462)));
    mo7.dist = 9.6 + 3 * k;
    mo7.distMax = 12 + 3 * k;
    rig.refit(mo7);
  };
  fitMo();
  window.addEventListener('resize', fitMo);
  /** 歌那一刻的演出镜头：北墙下的钟磬架（第六关） */
  rig.add({ id: 'song7', parent: 'ren7', target: V(0, -3.6, -33), yaw: 0.28, pitch: 0.12, dist: 27, yawRange: 0, pitchMin: 0.12, pitchMax: 0.12, distMin: 27, distMax: 27, orbit: false });

  // 点区：入关机位点铜人 → 交互机位；交互机位点盘、胸 → 合会近观（合会以后不用）
  const zoneFig = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 7.5, 16), hitMat());
  zoneFig.position.copy(F).add(V(0, 2.8, 0.6));
  st.root.add(zoneFig);
  input.addZone(zoneFig, 'ren7', 'hall7');
  const zoneChest = new THREE.Mesh(new THREE.BoxGeometry(3.0, 4.8, 3.2), hitMat());
  zoneChest.position.copy(F).add(yawF(STAND_YAW, 0.9)).setY(2.0);
  zoneChest.rotation.y = STAND_YAW;
  st.root.add(zoneChest);
  input.addZone(zoneChest, 'xiong7', 'ren7', () => !has(L7_FLAG.hehui));
  // 舞罢胸扇又开、等取心的时候：点胸口 → 心的近观。原来只有舞完那一下镜头自己推过去，从近观退出来、或者这时候读档（读档停在交互机位），
  // 就再也回不去，心点不到，卡死（2026-12-12 浏览器验证读档时撞到的）
  // 材质 visible:false、noShadow：它挂在铜人身上，不这样的话 checkClicks、checkFrame、影子都会把它当成铜人的一块（镜被它「挡」）
  const zoneHeart = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.0, 1.3), new THREE.MeshBasicMaterial({ visible: false }));
  zoneHeart.userData.noShadow = true;
  zoneHeart.position.set(0, 3.75, 0.2);
  fig.torso.add(zoneHeart);
  input.addZone(zoneHeart, 'xin7', 'ren7', () => has(L7_FLAG.wu) && !has(L7_FLAG.xin));

  // =====================================================================
  //  状态
  // =====================================================================
  let organs = 0;
  let pose: Pose = POSE_ASLEEP;
  /** 眼下摆出来的角度（动画每帧改它，fig.apply 照着摆） */
  let cur: Ang = angOf(POSE_ASLEEP);
  const show = () => fig.apply(cur);
  /** 过场（合会收尾、歌、舞、取心）：铜人不收别的操作 */
  let busy = false;
  /** 第三档提示打开过：之后每做完一手就指下一手，一路带到唱 */
  let guide = false;
  const sc = () => sceneFromFlags(has, get);
  const leading = () => started() && sc().leading && !busy;

  // ---- 金线 ----
  const segIdle = () => {
    const j = joined(organs);
    const dormant = has(L7_FLAG.xin);
    fig.segs.forEach((s, i) => {
      if (dormant || !j[i]) s.set(0, 0, 0, 0);
      else if (i < pose[4]) s.set(s.len + 0.1, 0.16, 1.1, 0);
      else s.set(0, 0.16, 0, 0);
    });
  };
  /** 接上的那一节微微亮一下 */
  const segJoin = (i: number) =>
    tween(0.9, (k) => fig.segs[i].set(fig.segs[i].len * k + 0.1, 0.16, 1.4 * (1 - k), 2 * (1 - k)), ease.out).then(segIdle);

  // ---- 银片：哪处对了哪片亮（诚实条件 2）；合会前屏上没有影子，全灭 ----
  const silverK = [0, 0, 0, 0];
  // 没对上的银片压暗、压哑（G4 第 4 条：交互机位里四片银一样亮、抢了「对上了」那片）；对上的才回到亮银、贴边金线
  const SIL_DIM = new THREE.Color(0x25272b);
  const SIL_ON = new THREE.Color(0x34373c);
  // 没对上的那片留一道冷的淡边（G5 冷玩第二轮：扇全开时影子把半开扇那片整片盖住，暗压暗，看不出「我的扇比目标大」，
  // 以为四片都对上了）。自发光不吃影子，淡边在影子里照样看得见；对上了才是暖金、亮
  const EDGE_OFF = new THREE.Color(0x8c97a6);
  const EDGE_ON = new THREE.Color(0xffb45a);
  // G5 第三轮：0.22 在 800×600 里看不出（扇全开盖住半开扇那片，冷玩以为对上了，放大才看见没描金）→ 0.45
  const EDGE_BASE = 0.45;
  const silverLit = (i: number, k: number, base: number) => {
    const m = st.silver[i];
    m.emissiveIntensity = base * (1 - k) + k * 1.6;
    m.emissive.copy(EDGE_OFF).lerp(EDGE_ON, k);
    m.color.copy(SIL_DIM).lerp(SIL_ON, k);
    m.roughness = 0.45 - 0.15 * k;
  };
  const silverGoal = () => (sc().facingWindow && !has(L7_FLAG.xin) ? lit(pose).map((b) => (b ? 1 : 0)) : [0, 0, 0, 0]);

  // ---- 玉眼 ----
  const setEyes = (k: number) => fig.eyes.forEach((e) => ((e.material as THREE.MeshStandardMaterial).emissiveIntensity = k));
  // 亮起来是暖金，不是一团白（两轮美术评审都说眼睛发白光；G4：自发光色压深到琥珀、强度 0.7 → 0.45，见 figure7 的玉眼）
  const EYE_ON = 0.45;

  // ---- 哼：亮几片哼那句歌的前几个音（诚实条件 13） ----
  const hum = (n: number, vol = 0.05, gap = 0.34) => {
    for (let i = 0; i < n; i++) sfx.bell(freqOf(SONG[i][0]) / 2, vol, i * gap, 0.9);
  };

  // =====================================================================
  //  合会：从盘里拿一件，拖进（或点进）对的槽口
  // =====================================================================
  let held: Organ | null = null;
  const holdAt = new THREE.Vector3();
  /**
   * 拿着的那一件停稳在 holdAt 了（冷玩 2026-12-12 D3：拎起来的脏器悬在腰带前一动不动，像已经装在腰上）：
   * 停稳以后轻轻上下浮着，看得出是拿在手里；飞过来、被顶回、拖着走的时候不浮。holdTk 认是不是最新的那一次拿起
   */
  let holdRest = false;
  let holdTk = 0;
  const swayQ = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const torsoQ = new THREE.Quaternion();
  const pickUp = (o: Organ) => {
    if (held && held !== o) putBack(held);
    held = o;
    holdRest = false;
    const tk = ++holdTk;
    const g = fig.organs[o];
    // 拎到胸前一点、竖起来，和槽口一个朝向：形状对得上对不上，一眼比得出
    fig.torso.getWorldQuaternion(torsoQ);
    const from = g.getWorldPosition(new THREE.Vector3());
    const q0 = g.getWorldQuaternion(new THREE.Quaternion());
    st.root.attach(g);
    // 停在盘和胸口之间、离身子远一点；停稳以后上下浮、左右微微转（每帧那一段），看得出是拿在手里，不是装在腰上
    holdAt.copy(fig.torso.localToWorld(V(fig.slots[o].at.x * 0.6, 3.42, 1.0)));
    sfx.pickup();
    void tween(0.35, (k) => {
      g.position.lerpVectors(from, holdAt, k);
      g.quaternion.slerpQuaternions(q0, torsoQ, k);
    }, ease.out).then(() => void (tk === holdTk && held === o && (holdRest = true)));
  };
  const putBack = (o: Organ) => {
    const g = fig.organs[o];
    if (held === o) (holdRest = false), holdTk++;
    held = held === o ? null : held;
    const from = g.getWorldPosition(new THREE.Vector3());
    inTray(o);
    const to = g.position.clone();
    st.tray.worldToLocal(from);
    void tween(0.3, (k) => g.position.lerpVectors(from, to, k), ease.out);
  };
  const tryPlace = async (o: Organ, slot: Organ) => {
    const next = place(organs, o, slot);
    const g = fig.organs[o];
    holdRest = false;
    const tk = ++holdTk;
    if (next === null) {
      // 放不进：槽口一顶，弹回手上；对的那个槽口亮一阵。说一句错在哪一类（形状），不说该放哪
      sfx.deny();
      hud.say('形状不对，放不进这个槽口。', 2.8);
      cueT = 1.4;
      const from = g.position.clone();
      const at = fig.torso.localToWorld(fig.slots[slot].at.clone().add(V(0, 0, 0.3)));
      await tween(0.14, (k) => g.position.lerpVectors(from, at, k), ease.out);
      await tween(0.24, (k) => g.position.lerpVectors(at, holdAt, k), ease.outBack);
      if (tk === holdTk && held === o) holdRest = true;
      return;
    }
    held = null;
    busy = true;
    const from = g.getWorldPosition(new THREE.Vector3());
    const q0 = g.getWorldQuaternion(new THREE.Quaternion());
    inSlot(o);
    const to = g.position.clone();
    fig.torso.worldToLocal(from);
    const q1 = new THREE.Quaternion();
    fig.torso.getWorldQuaternion(torsoQ);
    q0.premultiply(torsoQ.clone().invert());
    await tween(0.35, (k) => {
      g.position.lerpVectors(from, to, k);
      g.quaternion.slerpQuaternions(q0, q1, k);
    }, ease.inOut);
    sfx.latch();
    organs = next;
    state.set(L7_SAVE.organs, organs);
    // 装上的回应自己演，不挡手：马上能拿下一件（原来要等它演完，肝那一下约两秒点什么都没反应）
    replies.push(organBack(o));
    busy = false;
    if (organs !== ALL_ORGANS) return;
    busy = true;
    await Promise.all(replies);
    await hehui();
  };
  const replies: Promise<void>[] = [];
  /** 每装回一件，那件本事当场回来（DESIGN「合会」表） */
  const organBack = async (o: Organ) => {
    hud.say(ORGAN_SAY[o], o === '心' ? 3.6 : 2.6);
    const s = ORGAN_SEG[o];
    if (s >= 0) void segJoin(s);
    if (o === '肺') {
      // 胸扇一起一伏，长长出一口气（只这一回）
      sfx.slide(1.4, 0.5);
      await tween(1.6, (k) => {
        const b = Math.sin(Math.PI * k);
        fig.chest.scale.set(1 + 0.03 * b, 1 + 0.02 * b, 1 + 0.1 * b);
      }, ease.linear);
    } else if (o === '肝') {
      glanceT = 9;
      await tween(0.8, (k) => setEyes(EYE_ON * k), ease.out);
      await glance(-0.4);
    } else if (o === '心') {
      fig.heartGlow.emissiveIntensity = 0.7;
      fig.heartLight.intensity = 0.4;
      sfx.bell(freqOf(7) / 2, 0.06, 0, 2.6);
      await wait(0.6);
      ctx.l6?.qing(true);
      await wait(1.2);
    } else if (o === '脾') {
      const f0 = cur.fan;
      await tween(0.5, (k) => ((cur.fan = lerp(f0, ANG.fan[1], k)), show()), ease.out);
      await tween(0.6, (k) => ((cur.fan = lerp(ANG.fan[1], f0, k)), show()), ease.inOut);
    } else {
      // 肾：座下「咔」一格，身子一挺
      sfx.clunk();
      await tween(0.4, (k) => (fig.torso.position.y = 0.05 * Math.sin(Math.PI * k)), ease.out);
    }
  };
  /** 五件齐了：胸扇合上、护心镜扣上，整座转向西窗 */
  const hehui = async () => {
    busy = true;
    input.locked = true;
    state.set(L7_FLAG.hehui);
    state.set(L7_SAVE.pose, [...POSE_START]);
    await wait(0.4);
    sfx.slide(0.8, 0.6);
    await tween(0.9, (k) => fig.setDoors(1 - k), ease.inOut);
    sfx.latch();
    void tween(0.6, (k) => (flash.息 = 0.9 * Math.sin(Math.PI * k)), ease.linear);
    await wait(0.5);
    renStage();
    void rig.go('ren7', 2.4);
    sfx.rumble(2.6);
    await tween(2.8, (k) => (fig.turn.rotation.y = lerp(START_FACE, FACE_WINDOW, k)), ease.inOutSine);
    hud.say('它自己先做一遍。看它的帽翅，再看胸前的护心镜。', 7);
    await demo();
    input.locked = false;
    busy = false;
    hud.say('轮到你了。拉帽翅上的玉环，按胸前的护心镜，让影子和漆屏上的银纹合在一处。', 8);
    // 能扳的地方再亮一遍（G5 冷玩：护心镜、展脚看着像装饰，不知道哪儿能动）。只指地方，不说怎么动
    introT = 0;
  };
  /**
   * 醒来的示范（G5 冷玩两轮都要看第一档才知道「只扳得动展脚，护心镜是吸气」，主 session 定演一遍）：
   * 右展脚的珠亮、展脚被扳下去、头往右歪；护心镜亮、吸一口气，光顺金线走一节，左臂接住头刚才的样子。不出字。
   * 存档在合会那一下已经是示范做完的开局，中途读档不重演。示范不白送解里的一步：logic.check「醒来的示范」几项
   */
  const DEMO_GLOW = 1.8;
  const demo = async (lead = 1.2, q = 1) => {
    pose = POSE_ASLEEP;
    segIdle();
    // 机位、转身都停稳了再开始，前面空一拍：示范的头一下不和玩家刚才的点、拖挨着（G5 第三轮：冷玩把示范当成自己拖出来的）
    await wait(lead);
    for (const m of DEMO) {
      const key = m === '息' ? '息' : m === '抬' ? 'R' : 'L';
      const n = step(pose, m)!;
      const prev = pose;
      // 那一处先亮起来、亮着，再动；动完再亮一会儿才放：亮的地方和动的东西在同一段时间里
      await tween(0.45, (k) => (demoHold[key] = DEMO_GLOW * k), ease.out);
      await wait(0.35 * q);
      pose = n;
      if (key === '息') {
        await breathe(prev, n, 1.3);
        hum(lit(pose).filter(Boolean).length);
      } else {
        // 玉环自己被拽下去，头跟着歪
        await tween(0.3, (k) => (fig.pulls[key].tug = 0.13 * k), ease.out);
        await tiltTo(n[0]);
      }
      await wait(0.9 * q);
      flash[key] = DEMO_GLOW;
      demoHold[key] = 0;
      await wait(0.7 * q);
    }
    await wait(0.6 * q);
  };

  for (const o of ORGANS) {
    const g = fig.organs[o];
    const inTrayNow = () => !(organs & organBit(o)) && !has(L7_FLAG.hehui);
    input.add(g, {
      name: '盘里的' + o,
      views: ['xiong7', 'xin7'],
      enabled: () => started() && !busy && (inTrayNow() || (o === '心' && sc().singing && sc().chestOpen)),
      onClick: () => {
        if (o === '心' && organs & organBit('心')) return void takeHeart();
        if (held === o) putBack(o);
        else pickUp(o);
      },
      onDrag: (d) => {
        if (!inTrayNow()) return;
        holdRest = false;
        holdTk++;
        if (held !== o) {
          // 拖起来就是拿起来：不走补间，直接跟着指针
          if (held) putBack(held);
          held = o;
          fig.torso.getWorldQuaternion(torsoQ);
          st.root.attach(g);
          g.quaternion.copy(torsoQ);
          sfx.pickup();
        }
        const n = stage.camera.getWorldDirection(new THREE.Vector3()).negate();
        const p = new THREE.Vector3();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, fig.torso.localToWorld(V(0, 4.0, 0.5)));
        if (d.ray.intersectPlane(plane, p)) g.position.copy(p);
      },
      onDragEnd: (d) => {
        if (d.click || held !== o) return;
        if (d.cancelled) return putBack(o);
        // 落在哪个槽口上
        const rc = new THREE.Raycaster(d.ray.origin, d.ray.direction);
        const hit = rc.intersectObjects(ORGANS.map((s) => fig.slots[s].zone), false)[0];
        const slot = hit ? ORGANS.find((s) => fig.slots[s].zone === hit.object) : undefined;
        holdAt.copy(g.position);
        if (slot) void tryPlace(o, slot);
        else putBack(o);
      },
    });
    // 槽口：拿着一件时点槽口也行
    input.add(fig.slots[o].zone, {
      name: '槽口' + o,
      views: ['xiong7'],
      enabled: () => started() && !busy && held !== null && !(organs & organBit(o)),
      onClick: () => held && void tryPlace(held, o),
    });
  }
  // 拿着一件点到空处（背景、袍身、座、盘里的空地）：放回盘里，它自己飞回去就是回应，不另说话。
  // 共用的那一层（main.ts）只管物品栏里选中的东西，脏器不是物品栏的，轮不到它；点在胸腹上另有一句、不放下（下面）
  {
    const prevBg = input.onBackground;
    input.onBackground = () => {
      if (held && started() && !busy && !has('l8_start') && rig.current === xiong7) {
        sfx.tick();
        return putBack(held);
      }
      prevBg?.();
    };
  }
  // 拿着一件，点在胸腹上不是空槽口的地方（已经装上的槽口、槽板、肚子）：原来一点回应都没有（冷玩 2026-12-12 D2：
  // 拿着肺点正中、点腹部「都没有任何反馈」）。说一句、对的那个槽口亮一阵。兜底点区，不挡槽口；按住拖照旧是转镜头
  {
    const chestMiss = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.7, 0.9), new THREE.MeshBasicMaterial({ visible: false }));
    chestMiss.position.set(0, 3.75, 0.2);
    fig.torso.add(chestMiss);
    input.add(chestMiss, {
      views: ['xiong7'],
      fallback: true,
      enabled: () => started() && !busy && held !== null,
      onDrag: (d) => rig.orbit(d.dx, d.dy),
      onClick: (d) => {
        const rc = new THREE.Raycaster(d.ray.origin, d.ray.direction);
        const hit = rc.intersectObjects(ORGANS.map((s) => fig.slots[s].zone), false)[0];
        const slot = hit ? ORGANS.find((s) => fig.slots[s].zone === hit.object) : undefined;
        hud.say(slot && organs & organBit(slot) ? '这个槽口已经装上了。' : '要放进胸膛里的槽口。', 2.8);
        cueT = 1.4;
      },
    });
  }

  // =====================================================================
  //  顉其颐：扳头、吸气（排队）
  // =====================================================================
  /** 一项是一次动作：按一下护心镜，或者拉一次玉环（拖着拉能一次过两格） */
  const queue: Move[][] = [];
  let running = false;
  /** 每次动作之前的姿态，腰间的玉环一次退一个。不存档 */
  const past: Pose[] = [];
  const push = (...ms: Move[]) => {
    if (queue.length >= 4) return hud.say('它还没动完，稍等。', 2);
    queue.push(ms);
    if (!running) void pump();
  };
  const pump = async () => {
    running = true;
    while (queue.length) {
      await doMove(queue.shift()!);
      if (has(L7_FLAG.liu)) {
        queue.length = 0;
        break;
      }
    }
    running = false;
    if (guide && leading()) point();
    // 头一次有东西可退：腰间的玉环颤一下，说一句它管什么
    if (!sashTold && !fanTold && past.length && leading()) {
      sashTold = true;
      jolt.腰 = 1;
      if (!guide) hud.say('点腰间的玉环，能退回上一步。', 4.5);
    }
  };
  let sashTold = false;
  /** 这一手说了扇子的事：腰环那句让到下一手，不盖掉它 */
  let fanTold = false;
  const doMove = async (ms: Move[]) => {
    let n = pose;
    for (const m of ms) n = step(n, m) ?? n;
    if (n === pose) return bounce(ms[0] === '抬' ? 1 : -1);
    const prev = pose;
    const litBefore = lit(prev).filter(Boolean).length;
    past.push(prev);
    if (past.length > 32) past.shift();
    pose = n;
    state.set(L7_SAVE.pose, [...pose]);
    const breath = ms[0] === '息';
    // 后面还排着别的，就走快些
    if (breath) await breathe(prev, n, queue.length ? 0.65 : 1);
    else await tiltTo(n[0]);
    const litNow = lit(pose).filter(Boolean).length;
    if (sung(pose)) {
      state.set(L7_FLAG.liu);
      past.length = 0;
      await song();
    } else if (litNow !== litBefore || breath) hum(litNow);
    // 举扇的手已经对上、只差扇面：说一声差在哪一头（影子和银纹叠在一起，大一圈小一圈不好认）
    fanTold = breath && !queue.length && n[2] === POSE_TARGET[2] && !!fanOff(n) && !(prev[2] === n[2] && prev[3] === n[3]);
    if (fanTold) hud.say(`手举对了，${fanOff(n)}。`, 4);
  };
  /** 拉腰间的玉环：退回上一手。退一口气的时候光带倒着走，每一节把样子还给上面那一节 */
  const undo = async () => {
    if (!leading()) return;
    fig.sash.tug = 0.12;
    sfx.tick();
    if (running) return;
    const prev = past.pop();
    if (!prev) return void hud.say('点这只玉环，能退回上一步。现在还没有可退的。', 3.5);
    sashTold = true;
    const now = pose;
    running = true;
    pose = prev;
    state.set(L7_SAVE.pose, [...prev]);
    if (now[0] !== prev[0]) await tiltTo(prev[0]);
    else {
      const a0 = { ...cur, levers: [...cur.levers] };
      void wave(prev, now[4], 0.5, true);
      sfx.slide(0.4, 0.3);
      await tween(0.5, (k) => {
        fig.segs.forEach((s, i) => i < now[4] && s.set(s.len * (1 - k) + 0.05, 0.16, 1.1, 2.2));
        cur = blend(a0, angOf(prev), k);
        show();
      }, ease.inOut);
      segIdle();
    }
    running = false;
    if (queue.length) void pump();
    else if (guide && leading()) point();
  };
  const blend = (a: Ang, b: Ang, k: number): Ang => ({
    head: lerp(a.head, b.head, k),
    LA: lerp(a.LA, b.LA, k),
    RA: lerp(a.RA, b.RA, k),
    fan: lerp(a.fan, b.fan, k),
    levers: a.levers.map((v, i) => lerp(v, b.levers[i], k)),
  });
  /** 点它的脸：它自己再做一遍，做完回到原来的姿态（原来是屏幕底部的「重看示范」） */
  const again = async () => {
    if (running || busy || queue.length) return;
    const keep = pose;
    busy = input.locked = true;
    hud.say('它再做一遍给你看。', 3);
    const to = async (p: Pose) => {
      const a0 = { ...cur, levers: [...cur.levers] };
      await tween(0.5, (k) => ((cur = blend(a0, angOf(p), k)), show()), ease.inOut);
    };
    await to(POSE_ASLEEP);
    await demo(0.2, 0.5);
    await to(keep);
    pose = keep;
    segIdle();
    busy = input.locked = false;
    hud.say('回到刚才的样子，接着来。', 2.5);
  };
  /** 头慢慢歪过去；颈上的小展脚跟着头 */
  const tiltTo = async (h: number) => {
    const h0 = cur.head;
    const l0 = cur.levers[0];
    sfx.tick(0.8);
    await tween(0.38, (k) => {
      cur.head = lerp(h0, ANG.head[h], k);
      cur.levers[0] = lerp(l0, ANG.lever[h], k);
      show();
    }, ease.outBack);
  };
  /** 歪到头了再拉：一顶、回弹（它不肯） */
  const bounce = async (dir: number) => {
    sfx.deny();
    const h0 = cur.head;
    const h1 = ANG.head[pose[0]];
    await tween(0.32, (k) => {
      cur.head = lerp(h0, h1, k) + dir * 0.07 * Math.sin(Math.PI * k);
      show();
    }, ease.linear);
  };
  /**
   * 光带：一口气里往下传的「样子」。from 是吸气前的姿态，气走到 n 节就有 n 道，同时出发、同时到。
   * 每道是一根发光的短棍，斜度就是上面那一节的样子：第一道从左帽翅上脱下来，缩到左肩小展脚那么大；
   * 第二道横过胸前时绕着竖轴转半圈，外头高的到了右边还是外头高。back：退一手，倒着走
   */
  let waveId = 0;
  const wave = async (from: Pose, n: number, dur: number, back = false) => {
    const runs = fig.ghosts.slice(0, n).map((g, i) => ({ g, i, v: from[i], path: new THREE.CatmullRomCurve3(fig.ghostPath(i), false, 'centripetal') }));
    const id = ++waveId;
    for (const { g } of runs) (g.root.visible = true), g.root.scale.setScalar(1);
    // 出发的那几处先亮起来，光带走开以后慢慢暗
    for (const { i } of runs) ember[back ? i + 1 : i] = 1;
    await tween(dur, (t) => {
      if (id !== waveId) return;
      const k = ease.inOutSine(t);
      const u = back ? 1 - k : k;
      for (const { g, i, v, path } of runs) {
        path.getPoint(u, g.root.position);
        g.arm.rotation.z = i ? ANG.lever[v] : lerp(ANG.head[v], ANG.lever[v], u);
        g.side.rotation.y = i === 0 ? 0 : i === 1 ? -Math.PI * THREE.MathUtils.smoothstep(u, 0.25, 0.75) : -Math.PI;
        g.arm.scale.x = i ? 1 : lerp(2.1, 1, u);
        g.mat.opacity = 0.85 * Math.min(1, 6 * t);
      }
    }, ease.linear);
    if (id !== waveId) return;
    // 落下：停在接到的那一节上，带着它的斜度慢慢淡掉，关节处留一团余光；走得最远的那一处最亮（看得出这口气停在哪儿）
    for (const { i } of runs) ember[back ? i : i + 1] = !back && i === n - 1 ? 1.5 : 1;
    await tween(1.0, (k) => {
      if (id !== waveId) return;
      for (const { g } of runs) g.mat.opacity = 0.6 * (1 - k);
    }, ease.out);
    if (id === waveId) for (const r of runs) r.g.root.visible = false;
  };
  /**
   * 一口气，两拍。吸：护心镜陷下去、胸扇一鼓；呼：光带从帽翅、左肩、右肩同时往下滑一节，落下的一刻那几节一齐动。
   * 整口 1.1 秒（原来 0.8 秒，看不清传的是什么），q 是快慢：后面排着别的时候快些，示范慢些
   */
  const breathe = async (prev: Pose, next: Pose, q = 1) => {
    sfx.slide(0.24 * q, 0.35);
    await tween(0.22 * q, (k) => {
      fig.press(k);
      fig.chest.scale.set(1 + 0.03 * k, 1 + 0.02 * k, 1 + 0.09 * k);
    }, ease.inOutSine);
    const n = next[4];
    void wave(prev, n, 0.55 * q);
    await tween(0.55 * q, (t) => {
      const k = Math.min(1, t * 1.6);
      fig.press(1 - k);
      fig.chest.scale.set(1 + 0.03 * (1 - k), 1 + 0.02 * (1 - k), 1 + 0.09 * (1 - k));
      const f = ease.inOutSine(t);
      fig.segs.forEach((s, i) => {
        if (i < n) s.set(s.len * f * 1.08, 0.16, 1.1, 2.2);
      });
    }, ease.linear);
    sfx.click(0.9);
    const a0 = { ...cur, levers: [...cur.levers] };
    const a1 = angOf(next);
    // 接到的样子和原来一样的那一节：小展脚照样一弹、臂（扇）跟着一颤，再回原位——看得出气到了哪几节、只是没变样。
    // 没走到的不动
    const same = [false, next[1] === prev[1], next[2] === prev[2], next[3] === prev[3]];
    await tween(0.32, (t) => {
      const k = ease.outBack(t);
      const b = Math.sin(Math.PI * t);
      // 气走到的那几节同时到位
      if (n >= 1) (cur.LA = lerp(a0.LA, a1.LA, k) + (same[1] ? 0.07 * b : 0)), (cur.levers[1] = lerp(a0.levers[1], a1.levers[1], k) + (same[1] ? 0.26 * b : 0));
      if (n >= 2) (cur.RA = lerp(a0.RA, a1.RA, k) + (same[2] ? 0.07 * b : 0)), (cur.levers[2] = lerp(a0.levers[2], a1.levers[2], k) + (same[2] ? 0.26 * b : 0));
      if (n >= 3) (cur.fan = lerp(a0.fan, a1.fan, k) + (same[3] ? 0.1 * b : 0)), (cur.levers[3] = lerp(a0.levers[3], a1.levers[3], k) + (same[3] ? 0.26 * b : 0));
      show();
    }, ease.linear);
    segIdle();
  };

  const clickFoot = (m: Move, side: 'L' | 'R') => {
    if (has(L7_FLAG.liu)) return;
    if (!has(L7_FLAG.hehui)) return void hud.say('它的胸膛还空着。', 2.5);
    if (!leading()) return;
    flash[side] = 0.75;
    fig.pulls[side].tug = 0.13;
    used.tilt = true;
    push(m);
  };
  /**
   * 按住了没算成点：手抖了一点（不到 24 像素）照样算点；松手时这一下是不是点，由 interact 填 d.click
   * （捏合时第一指收尾不填，不算）
   */
  const SLOP = 24;
  const sloppyTap = (d: DragCtx) => !d.cancelled && d.click === false && Math.hypot(d.totalDx, d.totalDy) < SLOP;
  // 拉它右边那只（画面左边）是抬，左边那只是压（logic 的「抬」「压」指幞头左脚的高低）。
  // 点一下是拉一格；按住拖，头跟着手走，松手停在最近的一格，一次能过两格（原来拖多远都只走一格、松手才动，冷玩 D12）。
  // 每只五个点区：玉环、脚尖、杆，后两样各一个跟着瞥转的、一个停在摆正位置的
  /** 正拖着的那只：从哪一格拖起 */
  let hold: { side: 'L' | 'R'; from: number } | null = null;
  /** 往下拖多少像素算一格：帽翅尖实际要走的那段，照眼下的镜头折算 */
  const notchPx = () => {
    const cam = stage.camera;
    const perUnit = window.innerHeight / 2 / (rig.current.dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    return Math.max(36, 0.46 * perUnit);
  };
  for (const side of ['L', 'R'] as const) {
    const m: Move = side === 'R' ? '抬' : '压';
    const other: Move = side === 'R' ? '压' : '抬';
    const sgn = side === 'R' ? 1 : -1;
    for (const z of [fig.pulls[side].zone, fig.beadZones[side], fig.beadRest[side], fig.wingZones[side], fig.wingRest[side]])
      input.add(z, {
        name: side === 'R' ? '右帽翅' : '左帽翅',
        views: ['ren7'],
        enabled: () => started() && !busy,
        onHover: (on) => (hoverAt = on ? side : hoverAt === side ? null : hoverAt),
        onClick: () => clickFoot(m, side),
        onDrag: (d) => {
          if (!hold) {
            if (!leading() || running || queue.length) return;
            hold = { side, from: pose[0] };
          }
          const h = THREE.MathUtils.clamp(hold.from + (sgn * d.totalDy) / notchPx(), -0.2, 2.2);
          cur.head = (h - 1) * ANG.head[2];
          cur.levers[0] = (h - 1) * ANG.lever[2];
          show();
        },
        onDragEnd: (d) => {
          const h = hold;
          hold = null;
          if (d.click) return;
          const go = d.totalDy / notchPx();
          const n = d.cancelled ? 0 : Math.min(2, Math.max(Math.abs(go) > 0.35 ? 1 : 0, Math.round(Math.abs(go))));
          if (n) {
            used.tilt = true;
            flash[side] = 0.75;
            const mv = go > 0 ? m : other;
            push(...Array<Move>(h ? n : 1).fill(mv));
          } else if (sloppyTap(d)) clickFoot(m, side);
          else if (h) void tiltTo(h.from);
        },
      });
  }
  input.add(fig.sash.zone, {
    name: '腰间玉环',
    views: ['ren7'],
    enabled: () => leading(),
    onClick: () => void undo(),
    onDragEnd: (d) => void (!d.cancelled && d.click === false && (sloppyTap(d) || d.totalDy > 10) && undo()),
  });
  const pressMirror = () => {
    if (!has(L7_FLAG.hehui)) return void hud.say('它的胸膛还空着。', 2.5);
    if (!leading()) return;
    flash.息 = 0.75;
    used.breath = true;
    push('息');
  };
  input.add(fig.mirrorZone, {
    name: '护心镜',
    views: ['ren7'],
    enabled: () => started() && !busy && !has(L7_FLAG.liu),
    onHover: (on) => (hoverAt = on ? '息' : hoverAt === '息' ? null : hoverAt),
    onClick: pressMirror,
    onDragEnd: (d) => void (sloppyTap(d) && pressMirror()),
  });
  // 点它的脸：它再做一遍（冷玩 2026-12-12：29 个动作没进展的人点过下巴、手、臂、肩，都没人告诉他哪儿能动）。
  // 点手、臂、扇：直说能动的是哪两样，再把那三处依次亮一遍；按住拖照旧转镜头，松手说同一句。兜底点区，不挡帽翅和护心镜
  type Dud = '脸' | '手' | '扇' | '杆';
  const cant = (what: Dud) => {
    if (what === '脸') return void again();
    if (what === '杆') return void hud.say('这根小杆是身子里头带着走的，拨不动。', 3.5);
    if (what === '扇') return void hud.say(fanOff(pose) ? `和银纹比，${fanOff(pose)}。手扳不动它。` : '扇子张得正好。', 4);
    hud.say('手扳不动。能动的只有帽翅和胸前的护心镜。', 4.2);
    if (introT < 0) introT = 0.3;
  };
  const cantZone = (z: THREE.Object3D, what: Dud) =>
    input.add(z, {
      name: { 脸: '脸', 手: '手臂', 扇: '扇子', 杆: '小杆' }[what],
      views: ['ren7'],
      fallback: true,
      enabled: () => leading(),
      onClick: () => cant(what),
      onDrag: (d) => rig.orbit(d.dx, d.dy),
      onDragEnd: (d) => void (what !== '脸' && !d.cancelled && d.click === false && cant(what)),
    });
  const headZone = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  headZone.position.set(0, 0.3, 0.05);
  fig.look.add(headZone);
  cantZone(headZone, '脸');
  // 两臂、扇：够不着（诚实条件 3）；兜底点区，不挡展脚和护心镜
  for (const z of fig.limbZones) cantZone(z, z === fig.fanZone ? '扇' : '手');
  for (const lv of fig.levers) cantZone(lv.zone, '杆');
  // 点在玉环边上、没点中：环颤一下、亮一下，告诉人是它。也是兜底的点区，环本身、护心镜照样先接；正点着脸、小杆的不抢
  const ringAt = new THREE.Vector3();
  for (const side of ['L', 'R'] as const) {
    input.add(nearZones[side], {
      name: '环边',
      views: ['ren7'],
      fallback: true,
      enabled: () => leading(),
      visibleAt: (ray) => ray.distanceToPoint(headZone.getWorldPosition(ringAt)) > 0.3 && fig.levers.every((lv) => ray.distanceToPoint(lv.zone.localToWorld(ringAt.set(0.18, 0, 0))) > 0.14),
      onClick: () => {
        jolt[side] = 1;
        sfx.tick();
      },
      onDrag: (d) => rig.orbit(d.dx, d.dy),
    });
  }
  // 两只手（右手另有捧手的点区，那是唱了以后的事；这里的只在流注时有、又是兜底，不和它抢）
  for (const a of [fig.arms.L, fig.arms.R]) {
    const z = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    z.position.y = -0.15;
    a.hand.add(z);
    cantZone(z, '手');
  }

  /** 第三档：要拉的那只玉环、或者护心镜闪着 */
  let pointAt: keyof typeof halos | null = null;
  let pointT = 0;
  const point = () => {
    const m = nextMove(pose);
    pointAt = m === '息' ? '息' : m === '抬' ? 'R' : m === '压' ? 'L' : null;
    pointT = 0;
    if (m) hud.say(moveText(m), 5);
  };

  // =====================================================================
  //  歌合律（灰盒）：瞬目、钟磬一声声相应、回到铜人
  // =====================================================================
  /** 瞬目：两只玉眼一起（原来只眨一只，交互机位的距离上看不出来） */
  const wink = async () => {
    const sy = fig.eyes.map((e) => e.scale.y);
    await tween(0.24, (k) => fig.eyes.forEach((e, i) => (e.scale.y = sy[i] * (1 - 0.9 * Math.sin(Math.PI * k)))), ease.linear);
  };
  /** 唱一声：玉眼一亮、下巴一抬（顉其頤），脸上的光跟着一涨（G5） */
  // G5 第三轮：冷玩在 ge7 近景里看到了脸，可「眼睛始终是两道不动的细缝……嘴也没有动」，靠字幕才知道在唱。
  // 亮得更足、亮着的时间更长（一声里大半段都亮着，截哪一帧都看得到），下巴抬得更明显。嘴照旧不开（DESIGN 造型 3）
  const EYE_SING = 1.5;
  const voice = (base: number) =>
    void tween(0.72, (k) => {
      const b = Math.min(1, 1.6 * Math.sin(Math.PI * k));
      setEyes(EYE_ON + (EYE_SING - EYE_ON) * b);
      fig.look.rotation.x = -0.13 * Math.sin(Math.PI * k);
      faceLight.intensity = base * (1 + 0.35 * b);
    }, ease.linear);
  const note = (i: number) => {
    const [lu, side] = SONG[i];
    if (lu === 7) ctx.l6?.qing(i === SONG.length - 1);
    else ctx.l6?.strike(lu, side);
    sfx.bell(freqOf(lu) / 2, 0.05, 0.05, 1.2);
    if (i === 0) hud.say('它开口唱了。', 2);
    else if (i === 2) hud.say('是钟架上照着六道槽敲过的那一句。钟和磬，一声一声地应。', 4.5);
  };
  const song = async () => {
    busy = true;
    input.locked = true;
    pointAt = null;
    await wait(0.3);
    // 先看它：推到上半身，脸上的光起来，瞬一下目，开口唱头两声
    void tween(1.6, (k) => (faceLight.intensity = FACE_FILL * k), ease.inOut);
    await rig.go('ge7', 1.6);
    await wink();
    await wait(0.25);
    for (let i = 0; i < 2; i++) {
      note(i);
      voice(FACE_FILL);
      await wait(0.75);
    }
    // 再看钟磬架一声声相应
    await rig.go('song7', 1.8);
    for (let i = 2; i < SONG.length; i++) {
      note(i);
      voice(FACE_FILL);
      await wait(0.75);
    }
    await wait(0.6);
    void tween(2.0, (k) => (faceLight.intensity = lerp(FACE_FILL, FACE_SING, k)), ease.inOut);
    await rig.go('ren7', 2.0);
    input.locked = false;
    busy = false;
    hud.say('它在唱。举着扇子的那只手亮了。', 6);
  };

  // =====================================================================
  //  捧其手（按住往上托，诚实条件 14）、舞四拍（灰盒）
  // =====================================================================
  let lift = 0;
  input.add(fig.handZone, {
    name: '捧手',
    views: ['ren7'],
    enabled: () => started() && !busy && sc().handWaiting,
    onDragStart: () => (lift = 0),
    onDrag: (d) => {
      lift = Math.max(0, -d.totalDy);
      cur.RA = ANG.arm[2] + Math.min(0.12, lift / 600);
      show();
      if (lift > 60) void dance();
    },
    onDragEnd: () => {
      if (!busy) ((cur.RA = ANG.arm[2]), show());
    },
    onClick: () => hud.say('按住这只手，往上托。', 3),
  });
  const dance = async () => {
    if (busy) return;
    busy = true;
    input.locked = true;
    handLight.intensity = 0;
    hud.say('它接过去了。', 3);
    // 四拍：每拍头一歪，吸一口气，那一歪顺着金线传下去；钟磬一拍应一声
    let p: Pose = [...POSE_TARGET, SEGS] as unknown as Pose;
    const heads = [1, 0, 1, 2];
    for (let b = 0; b < 4; b++) {
      const t = tilt4(p, heads[b]);
      p = t;
      await tiltTo(p[0]);
      const n = step(p, '息')!;
      const [lu, side] = SONG[b + 1];
      ctx.l6?.strike(lu, side);
      voice(FACE_SING);
      await breathe(p, n, 0.8);
      p = n;
      if (b === 3) {
        sfx.slide(1.2, 0.8);
        await tween(0.8, (k) => fig.setRobe(k), ease.out);
        await tween(0.9, (k) => fig.setRobe(1 - k), ease.inOut);
      } else await wait(0.25);
    }
    // 回到舞姿，胸扇再开，心在正中亮着
    const a0 = { ...cur, levers: [...cur.levers] };
    const a1 = angOf(POSE_TARGET);
    await tween(0.7, (k) => {
      cur.head = lerp(a0.head, a1.head, k);
      cur.LA = lerp(a0.LA, a1.LA, k);
      cur.RA = lerp(a0.RA, a1.RA, k);
      cur.fan = lerp(a0.fan, a1.fan, k);
      cur.levers = a0.levers.map((v, i) => lerp(v, a1.levers[i], k));
      show();
    }, ease.inOut);
    ctx.l6?.qing(true);
    sfx.slide(1.4, 0.7);
    await tween(1.4, (k) => fig.setDoors(k), ease.inOut);
    await tween(0.8, (k) => {
      fig.heartGlow.emissiveIntensity = lerp(0.7, 3.2, k);
      fig.heartLight.intensity = lerp(0.4, 1.3, k);
    }, ease.out);
    state.set(L7_FLAG.wu);
    await rig.go('xin7', 1.8);
    input.locked = false;
    busy = false;
    hud.say('胸扇又开了。正中那颗心亮着。', 5);
  };
  /** 舞里头往某一档歪（不管能不能一步到：舞是演出） */
  const tilt4 = (p: Pose, h: number): Pose => [h, p[1], p[2], p[3], p[4]];

  // =====================================================================
  //  废其心（灰盒）：取出木心，歌断、眼暗、光退，转向西窗伸手，日落
  // =====================================================================
  /**
   * 结局等物品细看收起（冷玩 2026-12-12 D6）：木心一进物品栏，就有人马上拿到眼前看；原来结局照演，眼暗、转身、日落全在浮层后面，
   * 收起浮层时已经是结局画面，机位标签也在细看时换成了「西窗」。每一段开演前先等浮层收起。
   * 等的时候把输入放开（不然浮层里的物件转不动）：浮层开着，输入全归它；本关的东西有 busy 挡着
   */
  const settle = async () => {
    if (!inv.isExamining) return;
    input.locked = false;
    while (inv.isExamining) await wait(0.05);
    input.locked = true;
    // 收起的那一下浮层还要淡出四分之一秒
    await wait(0.3);
  };
  const takeHeart = async () => {
    if (busy || !sc().singing || !sc().chestOpen || !has(L7_FLAG.wu)) return;
    busy = true;
    input.locked = true;
    state.set(L7_FLAG.xin);
    if (ctx.lensOn) hud.onLens?.();
    fig.organs['心'].visible = false;
    fig.heartLight.intensity = 0;
    inv.add(L7_ITEM.xin);
    hud.say('木心一离开胸口，歌声就断了。', 3.4);
    void tween(0.9, (k) => (faceLight.intensity = FACE_SING * (1 - k)), ease.inOut);
    await wait(0.3);
    await settle();
    // 从取心到字卡 4 秒以内（2026-12-22 冷玩：原来眼、金线、胸扇、转身、日落一样样排着演，要 13 秒多，等的人以为没有下文，去点「退后」）：
    // 两只玉眼一起暗，金线上的光从扇尖一口气退回颈，胸扇同时合上
    sfx.slide(0.8, 0.6);
    await tween(0.8, (k) => {
      for (const e of fig.eyes) (e.material as THREE.MeshStandardMaterial).emissiveIntensity = EYE_ON * (1 - k);
      fig.segs.forEach((g, n) => {
        const u = THREE.MathUtils.clamp(k * SEGS - (SEGS - 1 - n), 0, 1);
        if (u < 1) g.set(g.len * (1 - u) + 0.1, 0.16 * (1 - u), 1.1, 0);
        else g.set(0, 0, 0, 0);
      });
      fig.setDoors(1 - k);
    }, ease.inOutSine);
    sfx.latch();
    await settle();
    // 慢慢转正对着西窗，伸出右手，停在那里（指南车上引臂的木人）；镜头绕到它侧面，窗外同时日落
    sfx.rumble(2.4);
    void rig.go('mo7', 2.5);
    const a0 = { ...cur, levers: [...cur.levers] };
    const sun = ctx.l6?.sun();
    await tween(2.5, (k) => {
      cur.head = lerp(a0.head, 0, k);
      cur.LA = lerp(a0.LA, ANG.arm[0], k);
      cur.RA = lerp(a0.RA, 0.25, k);
      cur.fan = lerp(a0.fan, 0, k);
      cur.levers = a0.levers.map((v) => lerp(v, 0, k));
      show();
      fig.arms.R.swing.rotation.x = -1.4 * k;
      if (!sun) return;
      applySun(sun, k);
      room.hour('日落', k);
    }, ease.inOutSine);
    await settle();
    state.set(L7_FLAG.finale);
    sfx.finale();
    const pick = await closing(ctx, 7, '留在西窗');
    hud.setEnded(nextChapter(ctx, 8));
    input.locked = false;
    busy = false;
    if (pick === 'next') await ctx.startL8?.();
  };

  // =====================================================================
  //  开关、读档
  // =====================================================================
  const carry = () => {
    const items = state.items.filter((i) => L7_KEEP.includes(i));
    if (has(L7_FLAG.xin)) items.push(L7_ITEM.xin);
    state.items = items;
    state.save();
    inv.drop();
    inv.refresh();
  };
  const begin = () => {
    ctx.l6?.dormant();
    // 申时：书斋其余地方沉暗，光只从西窗来（照第六关的午后，再暗、再暖一点）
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
    // 申时是白天：四壁全景图窗里画的那轮月亮压掉（主 session 加的把手；开局、读档都走这里）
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
    st.fill.intensity = 40;
    st.rim.intensity = 1.1;
    st.root.visible = true;
  };
  const restore = () => {
    // 第五件刚放进去、回应还没演完就关掉的存档：五件都在胸里，却还没立「合会」，再没有东西可放了。补上
    if (started() && get<number>(L7_SAVE.organs, 0) === ALL_ORGANS && !has(L7_FLAG.hehui)) {
      state.set(L7_FLAG.hehui);
      state.set(L7_SAVE.pose, [...POSE_START]);
    }
    const s = sc();
    renStage();
    organs = s.organs;
    pose = s.pose;
    held = null;
    holdRest = false;
    past.length = queue.length = 0;
    sashTold = false;
    hold = null;
    liftK = 0;
    st.liftTray(0);
    for (const o of ORGANS) (organs & organBit(o) ? inSlot : inTray)(o);
    fig.organs['心'].visible = s.heartIn;
    fig.turn.rotation.y = s.facingWindow ? FACE_WINDOW : START_FACE;
    fig.setDoors(s.chestOpen ? 1 : 0);
    fig.setRobe(0);
    fig.chest.scale.set(1, 1, 1);
    fig.torso.position.y = 0;
    cur = angOf(pose);
    fig.arms.R.swing.rotation.x = 0;
    if (s.dormant || has(L7_FLAG.xin)) {
      cur = { head: 0, LA: ANG.arm[0], RA: 0.25, fan: 0, levers: [0, 0, 0, 0] };
      fig.arms.R.swing.rotation.x = -1.4;
    }
    show();
    segIdle();
    const heart = organs & organBit('心') && s.heartIn;
    fig.heartGlow.emissiveIntensity = heart ? (has(L7_FLAG.wu) ? 3.2 : 0.7) : 0;
    fig.heartLight.intensity = heart ? (has(L7_FLAG.wu) ? 1.3 : 0.4) : 0;
    setEyes(organs & organBit('肝') && !has(L7_FLAG.xin) ? EYE_ON : 0);
    faceLight.intensity = s.singing ? FACE_SING : 0;
    fig.look.rotation.x = 0;
    const g = silverGoal();
    g.forEach((v, i) => ((silverK[i] = v), silverLit(i, v, s.facingWindow && s.heartIn ? EDGE_BASE : 0)));
    handLight.intensity = 0;
    pointAt = null;
  };

  ctx.startL7 = passage(ctx, 7, 'hall7', () => {
    begin();
    carry();
    restore();
  });

  ctx.l7 = {
    dormant() {
      busy = true;
      st.fill.intensity = 0;
      handLight.intensity = 0;
      st.fill.visible = handLight.visible = false;
      // 第八关里玉环不管事了：收起来，免得还有人去拉
      for (const p of [fig.pulls.L, fig.pulls.R, fig.sash]) {
        p.root.visible = false;
        if (p.hook) p.hook.visible = false;
      }
    },
    // 第八关的把手（只在 l8_start 以后由第八关用；第七关自己不用）：铜人和它站的那一角交给第八关摆
    figure: () => ({ fig, root: st.root, fill: st.fill, rim: st.rim }),
  };

  // =====================================================================
  //  每帧：银片明灭、眼瞥、第三档闪、等捧的手、透光镜
  // =====================================================================
  /** 从上一次碰它起歇了多久 */
  let idleT = 0;
  /** 玉环晃着的快慢，和上一帧挂点的角度 */
  const swing = new Map([fig.pulls.L, fig.pulls.R, fig.sash].map((p) => [p, { v: 0, h: 0 }]));
  let glanceT = 6;
  let humT = 0;
  let lensSaid = false;
  let lensWas = false;
  /**
   * 读档后头一帧，把铜人照本关的姿态再摆一遍（冷玩 2026-12-12 B1）。
   * 第八关排在本关后面建，建的时候为了量「左手托镜」的挂点，拿它自己的姿态（头正、两臂垂、扇合）调了一次 fig.apply，
   * 量完只把转座的朝向放回来（level8.ts「托镜」那一块）。本关 restore() 刚摆好的姿态就这样被盖掉：
   * 逻辑上的姿态、屏上的银片是存档里的，铜人和影子却是两臂垂着，再扳一格才跳回来。
   * 第八关开始以后铜人归它摆，这里不动
   */
  let reshow = false;
  /** 眼瞥的最大角：合会以前往右瞥、合会以后（朝西窗）往左瞥屏上的影子；checkClicks 照这两个角查 */
  const GLANCE = { start: 0.35, window: -0.5 };
  const glance = async (a: number) => {
    const y0 = fig.look.rotation.y;
    await tween(0.35, (k) => (fig.look.rotation.y = lerp(y0, a, k)), ease.out);
    await wait(0.7);
    await tween(0.5, (k) => (fig.look.rotation.y = lerp(a, 0, k)), ease.inOut);
  };
  const L7_VIEWS = ['hall7', 'ren7', 'xiong7', 'xin7'];
  /**
   * 竖屏的交互机位退到南墙那排书柜里去了（柜面 z ≈ 40.7，镜头 z 41.3 起）：柜子的隔板贴着镜头，整屏发黑。
   * 退近就装不下左臂和扇影，所以镜头不动，把近裁面推到柜子前面——镜头到柜面这一段除了柜子什么都没有
   */
  const SOUTH = 40.2;
  const NEAR = stage.camera.near;
  const look = new THREE.Vector3();
  const nearFit = () => {
    const cam = stage.camera;
    const over = cam.position.z - SOUTH;
    const near = over > 0 && cam.getWorldDirection(look).z < -0.6 ? Math.max(NEAR, over / -look.z) : NEAR;
    if (Math.abs(cam.near - near) < 1e-4) return;
    cam.near = near;
    cam.updateProjectionMatrix();
  };
  stage.onUpdate((dt, t) => {
    if (!started() || !st.root.visible) return;
    nearFit();
    if (reshow) {
      reshow = false;
      if (!has('l8_start')) show();
    }
    // 银片：对了那片亮（暖金），错了暗回银
    const g = silverGoal();
    const edge = sc().facingWindow && !has(L7_FLAG.xin) ? EDGE_BASE : 0;
    for (let i = 0; i < 4; i++) {
      silverK[i] += (g[i] - silverK[i]) * Math.min(1, dt * 5);
      silverLit(i, silverK[i], edge);
    }
    // 拿起一件，空着的槽口一起微亮：能往哪些地方放。哪件进哪个槽看形状；放错以后对的那个再亮一阵（诚实条件 6）
    cueT = Math.max(0, cueT - dt);
    for (const o of ORGANS)
      fig.slots[o].glow.emissiveIntensity = held && !(organs & organBit(o)) ? 0.16 + 0.06 * Math.sin(t * 3) + (held === o ? 1.4 * Math.min(1, cueT) : 0) : 0;
    // 拿在手上的那一件轻轻浮着、左右微微转（见 holdRest）
    if (held && holdRest) {
      const g = fig.organs[held];
      g.position.y = holdAt.y + 0.045 * Math.sin(t * 3);
      g.quaternion.copy(torsoQ).multiply(swayQ.setFromAxisAngle(UP, 0.2 * Math.sin(t * 1.7)));
    }
    // 近景里朱漆盘升到腰前；退出去、五件齐了就落回座上
    const up = !has(L7_FLAG.hehui) && rig.current === xiong7 ? 1 : 0;
    if (liftK !== up) {
      if (liftK === 1 - up) sfx.slide(0.8, 0.35);
      liftK = up ? Math.min(1, liftK + dt / 1.0) : Math.max(0, liftK - dt / 0.9);
      st.liftTray(ease.inOut(liftK));
      if (liftK === up) sfx.latch();
    }
    // 抓取面只在盘里、没拿起来时有（拿在胸前时会挡住后面的槽口）
    for (const o of ORGANS) grabs[o].visible = held !== o && fig.organs[o].parent === st.tray;
    // 第三档：打开过一次，就一路带下去
    if (!guide && hud.hintTiers >= 3 && leading()) {
      guide = true;
      if (!running) point();
    }
    pointT += dt;
    if (introT >= 0) introT = introT > 3.4 ? -1 : introT + dt;
    const INTRO = { L: 0.6, R: 1.3, 息: 2.0 };
    // 空闲时轻轻颤：没用过的把手歇三秒就挨个颤一下；三样都用过了，歇很久才催一次
    idleT = leading() && !running && !hold && introT < 0 ? idleT + dt : 0;
    const fresh = (['R', 'L', '息'] as const).filter((k) => (k === '息' ? !used.breath : !used.tilt));
    const calm = !fresh.length;
    const list = calm ? (['R', 'L', '息'] as const) : fresh;
    const since = idleT - (calm ? 16 : 3);
    const every = calm ? 5 : 1.5;
    const nth = Math.floor(since / every);
    const phase = since > 0 ? (since - nth * every) / 0.9 : 1;
    const shakeAt = phase < 1 ? list[nth % list.length] : null;
    const env = shakeAt ? Math.sin(Math.PI * phase) : 0;
    const buzz = env * Math.sin(t * 36);
    for (const k of ['L', 'R'] as const) {
      const p = fig.pulls[k];
      const goal = hold?.side === k ? 0.1 : 0;
      // 颤的是玉环，往下一沉一沉地、像有人在底下轻轻拽；帽翅不动——它一动，屏上的影子就得每帧重画（多八百次绘制）
      if (jolt[k] > 0) {
        p.tug = 0.08 * Math.sin(Math.PI * jolt[k]) + 0.02 * jolt[k] * Math.sin(t * 40);
        swing.get(p)!.v += jolt[k] * Math.sin(t * 40) * dt * 40;
        flash[k] = Math.max(flash[k], Math.min(1, jolt[k] * 1.6));
        jolt[k] = Math.max(0, jolt[k] - dt / 0.8);
      } else if (shakeAt === k) {
        p.tug = 0.045 * env + 0.02 * buzz;
        swing.get(p)!.v += buzz * dt * 26;
      } else if (demoHold[k] <= 0) p.tug += (goal - p.tug) * Math.min(1, dt * 7);
    }
    if (jolt.腰 > 0) {
      fig.sash.tug = 0.07 * Math.sin(Math.PI * jolt.腰) + 0.02 * jolt.腰 * Math.sin(t * 40);
      jolt.腰 = Math.max(0, jolt.腰 - dt / 1.6);
    } else fig.sash.tug += -fig.sash.tug * Math.min(1, dt * 7);
    setGlow(sashGlow, 0.9 * Math.min(1, jolt.腰 * 1.6));
    fig.sash.jade.emissiveIntensity = JADE_BASE + 1.1 * Math.min(1, jolt.腰 * 1.6);
    // 余光
    for (let i = 0; i < 4; i++) {
      if (!ember[i] && !embers[i].visible) continue;
      ember[i] = Math.max(0, ember[i] - dt / 1.1);
      embers[i].position.copy(fig.levers[i].root.position).setZ(fig.levers[i].root.position.z + 0.08);
      embers[i].scale.setScalar(0.7 + 0.3 * ember[i]);
      setGlow(embers[i], 0.85 * Math.min(1, ember[i]));
    }
    if (!running && !busy) fig.press(shakeAt === '息' ? 0.3 * env + 0.2 * buzz : 0);
    // 玉环是挂着的：头一歪它自己晃，慢慢停
    for (const [k, p] of [['L', fig.pulls.L], ['R', fig.pulls.R], [null, fig.sash]] as const) {
      const w = swing.get(p)!;
      const h = k ? fig.head.rotation.z + fig.feet[k].rotation.z : p.tug * 1.5;
      p.sway += 1.1 * (h - w.h);
      w.h = h;
      const step = Math.min(dt, 0.033);
      w.v += (-46 * p.sway - 2.2 * w.v) * step;
      p.sway = THREE.MathUtils.clamp(p.sway + w.v * step, -0.9, 0.9);
    }
    if (!has('l8_start')) fig.hang();
    for (const k of ['L', 'R', '息'] as const) {
      flash[k] = Math.max(demoHold[k], flash[k] - dt * 2.5);
      const x = introT < 0 ? -1 : (introT - INTRO[k]) / 0.9;
      const intro = x > 0 && x < 1 ? 0.65 * Math.sin(Math.PI * x) : 0;
      const pointing = pointAt === k && leading() && !running ? 0.35 + 0.35 * Math.sin(pointT * 5) : 0;
      // 还没用过的，一直留一点微光；颤的那一下更亮
      const idle = leading() && !running ? Math.max(fresh.includes(k) ? 0.12 : 0, shakeAt === k ? 0.6 * env : 0, hoverAt === k ? 0.4 : 0) : 0;
      lightUp(k, Math.max(pointing, flash[k], intro, idle));
    }
    // 玉眼隔一阵瞥一眼屏上的影子（它是活的：诚实条件 13）。解谜的时候不瞥：脸一转，玩家当成姿态变了，玉环也跟着挪地方（2026-12-22 冷玩）
    if (!leading() && organs & organBit('肝') && !has(L7_FLAG.xin) && !busy && !running) {
      glanceT -= dt;
      if (glanceT <= 0) {
        glanceT = 9 + Math.random() * 6;
        void glance(sc().facingWindow ? GLANCE.window : GLANCE.start);
      }
    }
    // 等捧：举着的右手亮着，扇微微颤
    if (sc().handWaiting && !busy) {
      const beat = 0.5 + 0.5 * Math.sin(t * 2.4);
      handLight.intensity = 2.2 + 1.6 * beat;
      setGlow(handGlow, 0.55 + 0.45 * beat);
      fig.arms.R.fan!.root.rotation.z = 0.03 * Math.sin(t * 17);
      humT -= dt;
      if (humT <= 0) {
        humT = 14;
        hum(SONG.length, 0.035, 0.42);
      }
    } else {
      fig.arms.R.fan!.root.rotation.z = 0;
      setGlow(handGlow, 0);
    }
    // 透光镜照铜人：金线一闪
    if (ctx.lensOn && !lensWas && L7_VIEWS.includes(rig.current?.id ?? '')) {
      if (!lensSaid) hud.say('镜子在这儿帮不上忙，先收着吧。', 4);
      lensSaid = true;
      fig.segs.forEach((s) => void tween(0.6, (k) => s.set(s.len * k, 0.16, 0.8 * (1 - k), 1.5 * (1 - k)), ease.out).then(segIdle));
    }
    lensWas = ctx.lensOn;
  });

  // =====================================================================
  //  漆屏上的银片：目标姿态朝西窗、从光那边投影（诚实条件 10）
  // =====================================================================
  {
    const vis = st.root.visible;
    st.root.visible = true;
    fig.turn.rotation.y = FACE_WINDOW;
    cur = angOf(POSE_TARGET);
    show();
    st.bake(fig);
    st.root.visible = vis;
  }

  restore();
  // 第八关开始以后，读档由第八关摆（灯、机位、铜人、物品栏、结局按钮都归它）
  const l8 = has('l8_start');
  if (started() && !l8) {
    // 第六关读档时摆出它的结局（结局按钮、机位）：第七关开始以后收掉
    hud.clearEnded();
    begin();
    carry();
    if (has(L7_FLAG.xin) && !has(L7_FLAG.finale)) state.set(L7_FLAG.finale);
    rig.snap(has(L7_FLAG.finale) ? 'mo7' : has(L7_FLAG.hehui) ? 'ren7' : 'hall7');
    // 后面建的关（第八关）会动铜人的姿态：头一帧再摆一遍（见 reshow）
    reshow = true;
  }
  if (has(L7_FLAG.finale) && !l8) {
    hud.setChrome(false);
    hud.setEnded(nextChapter(ctx, 8));
  }

  // 验收用的把手（只在开发版）
  if (import.meta.env.DEV) {
    // 美术关口要一张主角器物近观：只给截图用的机位（玩家的交互机位够得着展脚、镜，不需要再推近）
    rig.add({ id: 'jin7', parent: 'ren7', target: F.clone().add(V(0, 4.3, 0)), yaw: FACE_WINDOW - 0.8, pitch: 0.1, dist: 5.6, yawRange: 0.6, pitchMin: -0.2, pitchMax: 0.6, distMin: 3, distMax: 8 });
    // 一个机关撑满画面的近观（第二轮美术评审：缺一张像第一关 gears、lock 那样的）：护心镜、颈和肩上的拨舌、胸甲錾花，头不切；
    // 俯一点，窗（共用全景图里画着月亮）不入画
    // 头像近观（G3 美术 A/B：脸、幞头、脑后同框，侧过一点看得出脸是不是「面具贴在头上」）；按合会以后朝西窗的姿态取的
    rig.add({ id: 'tou7', parent: 'ren7', target: F.clone().add(V(-0.02, 5.29, 0.2)), yaw: FACE_WINDOW - 0.55, pitch: 0.08, dist: 2.2, yawRange: 0.8, pitchMin: -0.3, pitchMax: 0.6, distMin: 1.2, distMax: 4 });
    // 第三轮美术评审：头被切成一块下巴——退一步、低一点，幞头、展脚根、颈上拨舌、胸前双龙和护心镜同框
    rig.add({ id: 'jing7', parent: 'ren7', target: F.clone().add(V(0.15, 4.75, 0.1)), yaw: 0.4, pitch: 0.18, dist: 4.0, yawRange: 0.6, pitchMin: -0.2, pitchMax: 0.6, distMin: 1.5, distMax: 5 });
    /** 交互机位的相机（照 ren7 某一段的参数，画幅另给；不给段就是眼下的 ren7） */
    const renCam = (aspect: number, seg?: RenStage) => {
      const v = seg ? renParams(seg, aspect) : rig.views.get('ren7')!;
      const cam = stage.camera.clone();
      cam.aspect = aspect;
      // 和 stage.ts 转屏时一样：竖屏把纵向视角放宽
      cam.fov = aspect < 1 ? 36 + (1 - aspect) * 34 : 36;
      cam.updateProjectionMatrix();
      cam.position.copy(v.target).add(V(Math.sin(v.yaw) * Math.cos(v.pitch), Math.sin(v.pitch), Math.cos(v.yaw) * Math.cos(v.pitch)).multiplyScalar(v.dist));
      cam.lookAt(v.target);
      cam.updateMatrixWorld();
      return cam;
    };
    /** 漆屏上四片银：各自的四角，和银面上均匀取的 n 个点（世界坐标），从烘出来的遮罩里找 */
    let silverCache: { corners: THREE.Vector3[][]; samples: THREE.Vector3[][] } | null = null;
    const silverPts = () => {
      if (silverCache) return silverCache;
      const corners: THREE.Vector3[][] = [];
      const samples: THREE.Vector3[][] = [];
      st.screen.traverse((o) => {
        const m = o as THREE.Mesh;
        const k = m.isMesh ? st.silver.indexOf(m.material as THREE.MeshStandardMaterial) : -1;
        if (k < 0 || k > 3) return;
        const img = (m.material as THREE.MeshStandardMaterial).alphaMap?.image as CanvasImageSource & { width: number; height: number };
        if (!img) return;
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
        const on: [number, number][] = [];
        for (let y = 0; y < c.height; y += 2)
          for (let x = 0; x < c.width; x += 2)
            if (d[(y * c.width + x) * 4] > 128) {
              x0 = Math.min(x0, x);
              x1 = Math.max(x1, x);
              y0 = Math.min(y0, y);
              y1 = Math.max(y1, y);
              on.push([x, y]);
            }
        if (x1 < 0) return;
        const pg = m.geometry as THREE.PlaneGeometry;
        const P = (u: number, w: number) => V((u - 0.5) * pg.parameters.width, (0.5 - w) * pg.parameters.height, 0).applyMatrix4(m.matrixWorld);
        corners[k] = [P(x0 / c.width, y0 / c.height), P(x1 / c.width, y0 / c.height), P(x0 / c.width, y1 / c.height), P(x1 / c.width, y1 / c.height)];
        const n = 24;
        samples[k] = Array.from({ length: n }, (_, i) => {
          const [x, y] = on[Math.floor(((i + 0.5) / n) * on.length)];
          return P(x / c.width, y / c.height);
        });
      });
      if (corners.length === 4) silverCache = { corners, samples };
      return { corners, samples };
    };
    /**
     * 诚实条件 5 的自检，按阶段（G4 第 3 条）。返回不对的项（空数组＝对）；不给 seg 两段都查，项前标段名。
     * - 合会（hehui）：座前漆盘看得到（盘面中心在画里），铜人朝开局的方向、开局姿态下头、两臂、扇都在画里；
     * - 流注（liu）：81 个姿态下幞头两只展脚珠、护心镜、头、两臂、扇不出画（离画边留 3%），
     *   上身的影子（头、两臂、扇的网格顶点，每件取约 200 个，顺着斜阳投到漆屏的平面上；落到屏外的那截投在墙、地上，不算）
     *   每件出画的不超过一成半（和银片被挡同一个尺度：一件的影子大半在画里，看得出它落在哪），
     *   四片银都在画里、每片被铜人挡住的不超过一成半（每片取 24 个点，射线先打到铜人的算挡住）。
     * all = false 时流注段只看眼下这一个姿态（搜机位用）。
     */
    /** 上一次 checkFrame 量到的四片银各自最多被挡几成 */
    let lastHidden = [0, 0, 0, 0];
    /** 上一次 checkFrame 量到的每件影子出画最多几成、最远到哪 */
    let lastShadow: Record<string, { frac: number; x: number; y: number; pose: string }> = {};
    const checkFrame = (aspect = 16 / 9, all = true, seg?: RenStage): string[] => {
      if (!seg) return [...checkFrame(aspect, all, 'hehui').map((x) => `合会：${x}`), ...checkFrame(aspect, all, 'liu').map((x) => `流注：${x}`)];
      const cam = renCam(aspect, seg);
      const fails: string[] = [];
      const out = (p: THREE.Vector3) => {
        const n = p.clone().project(cam);
        return Math.abs(n.x) > 0.97 || Math.abs(n.y) > 0.97 || n.z > 1;
      };
      const box = new THREE.Box3();
      const corners = (b: THREE.Box3) => {
        const r: THREE.Vector3[] = [];
        for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) r.push(V(x, y, z));
        return r;
      };
      const PARTS = ['head', 'LA', 'RA', 'fan'] as const;
      const keep = { cur, turn: fig.turn.rotation.y, look: fig.look.rotation.y };
      const put = () => {
        cur = keep.cur;
        fig.turn.rotation.y = keep.turn;
        fig.look.rotation.y = keep.look;
        show();
      };
      // 头摆正（不在眼瞥里）：眼瞥时头转着，展脚珠跟着走，查出来的结果就看赶上了哪一刻
      fig.look.rotation.y = 0;
      if (seg === 'hehui') {
        // 漆盘看得到就行（盘面中心在画里；这个机位盘的前沿本来就压在画边上）
        const trayBox = new THREE.Box3().setFromObject(st.tray);
        if (out(trayBox.getCenter(V(0, 0, 0)).setY(trayBox.max.y))) fails.push('座前漆盘出画');
        fig.turn.rotation.y = START_FACE;
        cur = angOf(POSE_ASLEEP);
        show();
        fig.root.updateMatrixWorld(true);
        for (const part of PARTS) {
          box.makeEmpty();
          for (const m of fig.parts[part]) box.expandByObject(m, !!m.userData.preciseBox);
          if (corners(box).some(out)) fails.push(`${part} 出画`);
        }
        put();
        return fails;
      }
      const { corners: silC, samples: silS } = silverPts();
      silC.forEach((cs, k) => {
        if (cs.some(out)) fails.push(`第 ${k + 1} 片银出画`);
      });
      // 影子：从斜阳的光源过包围盒的角，打到漆屏（四片银所在的平面）上
      const sun = ctx.l6?.sun();
      let panel: THREE.Mesh | null = null;
      st.screen.traverse((o) => {
        const g = (o as THREE.Mesh).geometry as THREE.PlaneGeometry | undefined;
        if (g?.type === 'PlaneGeometry' && g.parameters.width === SCREEN.w && g.parameters.height === SCREEN.h) panel = o as THREE.Mesh;
      });
      const pm = panel as THREE.Mesh | null;
      if (!pm) fails.push('找不到漆屏的屏面');
      const toPanel = pm ? pm.matrixWorld.clone().invert() : new THREE.Matrix4();
      const plane = new THREE.Plane().setFromCoplanarPoints(silC[0][0], silC[0][1], silC[0][2]);
      const lp = sun ? sun.light.getWorldPosition(V(0, 0, 0)) : null;
      /** 影子落在屏面里就给落点，落在屏外（墙、地上）给 null */
      const onScreen = (p: THREE.Vector3) => {
        const q = lp ? new THREE.Ray(lp, p.clone().sub(lp).normalize()).intersectPlane(plane, V(0, 0, 0)) : null;
        if (!q) return null;
        const l = q.clone().applyMatrix4(toPanel);
        return Math.abs(l.x) <= SCREEN.w / 2 && Math.abs(l.y) <= SCREEN.h / 2 ? q : null;
      };
      if (!lp) fails.push('没有斜阳（ctx.l6.sun()），影子没查');
      /** 一件的网格顶点（世界坐标），每件取约 200 个 */
      const vertsOf = (part: (typeof PARTS)[number]) => {
        const r: THREE.Vector3[] = [];
        for (const o of fig.parts[part])
          o.traverse((x) => {
            const m = x as THREE.Mesh;
            if (!m.isMesh || !(m.material as THREE.Material).visible || m.userData.noShadow) return;
            const pos = m.geometry.getAttribute('position');
            const step = Math.max(1, Math.floor(pos.count / 60));
            for (let i = 0; i < pos.count; i += step) r.push(V(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrixWorld));
          });
        return r;
      };
      const meshes: THREE.Object3D[] = [];
      fig.root.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh && (mesh.material as THREE.Material).visible !== false && (mesh.material as THREE.Material).blending !== THREE.AdditiveBlending && !mesh.userData.noShadow) meshes.push(mesh);
      });
      const rc = new THREE.Raycaster();
      const hidden = (p: THREE.Vector3) => {
        rc.set(cam.position, p.clone().sub(cam.position).normalize());
        rc.far = cam.position.distanceTo(p) - 0.05;
        return rc.intersectObjects(meshes, false).some((x) => ((x.object as THREE.Mesh).material as THREE.Material).visible);
      };
      const worst = [0, 0, 0, 0];
      /** 每件影子：出画最多的那一成数，和最出格的那一点（NDC）、那个姿态 */
      const shadowWorst = Object.fromEntries(PARTS.map((p) => [p, { frac: 0, x: 0, y: 0, pose: '' }])) as Record<(typeof PARTS)[number], { frac: number; x: number; y: number; pose: string }>;
      fig.turn.rotation.y = FACE_WINDOW;
      for (let h = 0; h < 3; h++)
        for (let a = 0; a < 3; a++)
          for (let b = 0; b < 3; b++)
            for (let f = 0; f < 3; f++) {
              if (all) {
                cur = angOf([h, a, b, f]);
                show();
              } else if (h + a + b + f > 0) continue;
              fig.root.updateMatrixWorld(true);
              silS.forEach((ps, k) => {
                worst[k] = Math.max(worst[k], ps.filter(hidden).length / ps.length);
              });
              for (const part of PARTS) {
                box.makeEmpty();
                for (const m of fig.parts[part]) box.expandByObject(m, !!m.userData.preciseBox);
                if (corners(box).some(out)) fails.push(`${h}${a}${b}${f} ${part} 出画`);
                if (lp) {
                  const qs = vertsOf(part)
                    .map(onScreen)
                    .filter((q): q is THREE.Vector3 => !!q);
                  const bad = qs.filter(out);
                  const fr = qs.length ? bad.length / qs.length : 0;
                  const sw = shadowWorst[part];
                  if (fr > sw.frac) sw.frac = fr;
                  for (const q of bad) {
                    const n = q.project(cam);
                    if (Math.max(Math.abs(n.x), Math.abs(n.y)) > Math.max(Math.abs(sw.x), Math.abs(sw.y))) (sw.x = n.x), (sw.y = n.y), (sw.pose = `${h}${a}${b}${f}`);
                  }
                }
              }
              for (const o of [fig.beads.L, fig.beads.R, fig.mirror]) if (out(o.getWorldPosition(V(0, 0, 0)))) fails.push(`${h}${a}${b}${f} 展脚或镜出画`);
            }
      put();
      worst.forEach((w, k) => {
        if (w > 0.15) fails.push(`第 ${k + 1} 片银最多被铜人挡住 ${Math.round(w * 100)}%`);
      });
      for (const part of PARTS) {
        const sw = shadowWorst[part];
        if (sw.frac > 0.15) fails.push(`${part} 的影子最多 ${Math.round(sw.frac * 100)}% 出画（${sw.pose}，最远到 ${sw.x.toFixed(2)}, ${sw.y.toFixed(2)}）`);
      }
      lastHidden = worst;
      lastShadow = shadowWorst;
      return fails;
    };
    /** 铜人上身（头、两臂、扇、胸）在交互机位里占画宽多少（照现在的姿态） */
    const figWidth = (aspect = 4 / 3, seg: RenStage = 'liu') => {
      const cam = renCam(aspect, seg);
      fig.root.updateMatrixWorld(true);
      const box = new THREE.Box3();
      for (const part of ['head', 'LA', 'RA', 'fan'] as const) for (const m of fig.parts[part]) box.expandByObject(m, !!m.userData.preciseBox);
      box.expandByObject(fig.chest);
      let x0 = 1, x1 = -1;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const n = V(x, y, z).project(cam);
        x0 = Math.min(x0, n.x);
        x1 = Math.max(x1, n.x);
      }
      return (Math.min(1, x1) - Math.max(-1, x0)) / 2;
    };
    /**
     * 诚实条件 11 的自动检查：81 个姿态下两粒展脚珠、护心镜在交互机位里出没出画、有没有被挡（画幅默认 16:9，4:3 也要过）。
     * 两只玉环也查：在画里、露出六成以上、点环心先打到它自己。解谜时头不再瞥（2026-12-22），「瞥到最大角」那一遍去掉了。
     */
    /** 上一次 checkClicks：两只玉环露得最少的那个姿态 */
    let ringMin = { v: 1, at: '' };
    /** 上一次 checkClicks：81 个姿态里每粒珠露出来最少的几成 */
    let shownMin = { L: 1, R: 1 };
    /** 脚尖那片珠露出来几成：珠上 9 个点（中心、一圈 8 个），射线先打到珠自己的算露出来 */
    const beadShown = (cam: THREE.PerspectiveCamera, k: 'L' | 'R', meshes: THREE.Object3D[]) => {
      const bead = fig.beads[k];
      const rc = new THREE.Raycaster();
      let n = 0;
      const pts: [number, number][] = [[0, 0]];
      for (let i = 0; i < 8; i++) pts.push([0.065 * Math.cos((i * Math.PI) / 4), 0.05 * Math.sin((i * Math.PI) / 4)]);
      for (const [x, y] of pts) {
        const p = bead.localToWorld(new THREE.Vector3(x / 1.6, y / 1.25, 0));
        rc.set(cam.position, p.clone().sub(cam.position).normalize());
        const hit = rc.intersectObjects(meshes, false)[0];
        if (!hit || hit.object === bead || hit.distance >= cam.position.distanceTo(p) - 0.03) n++;
      }
      return n / pts.length;
    };
    /** 玉环露出来几成：环上 12 个点，射线先打到铜人身上别的东西就算挡住 */
    const ringShown = (cam: THREE.PerspectiveCamera, k: 'L' | 'R', meshes: THREE.Object3D[]) => {
      const { root, ring } = fig.pulls[k];
      const rc = new THREE.Raycaster();
      let n = 0;
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        const p = root.localToWorld(new THREE.Vector3(ring.r * Math.cos(a), ring.y + ring.r * Math.sin(a), 0));
        rc.set(cam.position, p.clone().sub(cam.position).normalize());
        const hit = rc.intersectObjects(meshes, false)[0];
        if (!hit || hit.distance >= cam.position.distanceTo(p)) n++;
      }
      return n / 12;
    };
    /** 27 种头、臂的姿态（扇三档里取最差的）里两只玉环各露出几成，从最差的排起 */
    const ringVis = (aspect = 16 / 9, drop = 0) => {
      const cam = renCam(aspect, 'liu');
      const keep = { cur, turn: fig.turn.rotation.y, look: fig.look.rotation.y };
      fig.turn.rotation.y = FACE_WINDOW;
      fig.look.rotation.y = 0;
      for (const p of [fig.pulls.L, fig.pulls.R]) (p.sway = 0), (p.tug = drop);
      const meshes = solid();
      const out: [string, number][] = [];
      for (const [h, a, b] of heads27) {
        const v = { L: 1, R: 1 };
        for (let f = 0; f < 3; f++) {
          cur = angOf([h, a, b, f]);
          show();
          fig.root.updateMatrixWorld(true);
          for (const k of ['L', 'R'] as const) v[k] = Math.min(v[k], ringShown(cam, k, meshes));
        }
        out.push([`${h}${a}${b}左`, +v.L.toFixed(2)], [`${h}${a}${b}右`, +v.R.toFixed(2)]);
      }
      cur = keep.cur;
      fig.turn.rotation.y = keep.turn;
      fig.look.rotation.y = keep.look;
      show();
      return out.sort((x, y) => x[1] - y[1]);
    };
    const heads27 = [0, 1, 2].flatMap((h) => [0, 1, 2].flatMap((a) => [0, 1, 2].map((b) => [h, a, b] as const)));
    /** 铜人身上看得见、挡得住东西的网格 */
    const solid = () => {
      const meshes: THREE.Object3D[] = [];
      fig.root.traverse((m) => {
        const mesh = m as THREE.Mesh;
        const mat = mesh.material as THREE.Material;
        if (mesh.isMesh && mat.visible !== false && !mesh.userData.noShadow && mat.blending !== THREE.AdditiveBlending) meshes.push(mesh);
      });
      return meshes;
    };
    /** 81 个姿态里每粒珠露出来最少的几成，和少于一半的姿态（搜展脚长短用；改了 fig.feet 的 scale.x 也照查） */
    const beadVis = (aspect = 16 / 9) => {
      const cam = renCam(aspect, 'liu');
      const keep = { cur, turn: fig.turn.rotation.y, look: fig.look.rotation.y };
      fig.turn.rotation.y = FACE_WINDOW;
      fig.look.rotation.y = 0;
      const meshes: THREE.Object3D[] = [];
      fig.root.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh && (mesh.material as THREE.Material).visible !== false && !mesh.userData.noShadow && (mesh.material as THREE.Material).blending !== THREE.AdditiveBlending) meshes.push(mesh);
      });
      const min = { L: 1, R: 1 };
      const low: string[] = [];
      for (let h = 0; h < 3; h++)
        for (let a = 0; a < 3; a++)
          for (let b = 0; b < 3; b++)
            for (let f = 0; f < 3; f++) {
              cur = angOf([h, a, b, f]);
              show();
              fig.root.updateMatrixWorld(true);
              for (const k of ['L', 'R'] as const) {
                const v = beadShown(cam, k, meshes);
                min[k] = Math.min(min[k], v);
                if (v < 0.5) low.push(`${h}${a}${b}${f}${k} ${v.toFixed(2)}`);
              }
            }
      cur = keep.cur;
      fig.turn.rotation.y = keep.turn;
      fig.look.rotation.y = keep.look;
      show();
      return { min, low };
    };
    const checkClicks = (aspect = 16 / 9) => {
      // 展脚、镜只在合会以后点得动：用流注那一段的机位
      const cam = renCam(aspect, 'liu');
      // 头摆正（不在眼瞥里）：眼瞥时头转着，展脚珠跟着走，查出来的结果就看赶上了哪一刻
      const keep = { cur, turn: fig.turn.rotation.y, look: fig.look.rotation.y };
      fig.turn.rotation.y = FACE_WINDOW;
      fig.look.rotation.y = 0;
      const meshes: THREE.Object3D[] = [];
      fig.root.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh && (mesh.material as THREE.Material).visible !== false && !mesh.userData.noShadow && (mesh.material as THREE.Material).blending !== THREE.AdditiveBlending) meshes.push(mesh);
      });
      const under = (o: THREE.Object3D, p: THREE.Object3D) => {
        for (let x: THREE.Object3D | null = o; x; x = x.parent) if (x === p) return true;
        return false;
      };
      const fails: string[] = [];
      const rc = new THREE.Raycaster();
      /** 交互机位里同时点得动的点区（捧手的点区只在唱完以后、那时珠子不响应） */
      const clickZones = [fig.beadZones.L, fig.beadZones.R, fig.beadRest.L, fig.beadRest.R, fig.wingZones.L, fig.wingZones.R, fig.wingRest.L, fig.wingRest.R, fig.pulls.L.zone, fig.pulls.R.zone, fig.sash.zone, fig.mirrorZone];
      const own = {
        左珠: [fig.beadZones.L, fig.beadRest.L, fig.wingZones.L, fig.wingRest.L, fig.pulls.L.zone],
        右珠: [fig.beadZones.R, fig.beadRest.R, fig.wingZones.R, fig.wingRest.R, fig.pulls.R.zone],
        镜: [fig.mirrorZone],
      } as Record<string, THREE.Object3D[]>;
      shownMin = { L: 1, R: 1 };
      // 点区照这个画幅放大（竖屏），查完放回眼下的
      zoneFit(aspect, renParams('liu', aspect).dist);
      ringMin = { v: 1, at: '' };
      for (const p of [fig.pulls.L, fig.pulls.R]) p.sway = p.tug = 0;
      for (let h = 0; h < 3; h++)
        for (let a = 0; a < 3; a++)
          for (let b = 0; b < 3; b++)
            for (let f = 0; f < 3; f++) {
              cur = angOf([h, a, b, f]);
              show();
              fig.root.updateMatrixWorld(true);
              for (const [name, tgt] of [
                ['左珠', fig.beads.L],
                ['右珠', fig.beads.R],
                ['镜', fig.mirror],
              ] as const) {
                const c = tgt.getWorldPosition(new THREE.Vector3());
                const ndc = c.clone().project(cam);
                if (Math.abs(ndc.x) > 0.95 || Math.abs(ndc.y) > 0.95) fails.push(`${h}${a}${b}${f} ${name} 出画`);
                rc.set(cam.position, c.clone().sub(cam.position).normalize());
                const hit = rc.intersectObjects(meshes, false).filter((x) => !(x.object as THREE.Mesh).material || ((x.object as THREE.Mesh).material as THREE.Material).visible)[0];
                if (hit && !under(hit.object, tgt) && hit.distance < cam.position.distanceTo(c) - 0.06) fails.push(`${h}${a}${b}${f} ${name} 被${hit.object.userData.part ?? '?'}挡`);
                // 点区不被别的点区盖住（竖屏放大以后要查）
                const z = rc.intersectObjects(clickZones, false)[0];
                if (!z || !own[name].includes(z.object)) fails.push(`${h}${a}${b}${f} ${name}的点区被别的点区盖住`);
              }
              // 珠子至少露出一半（G5 冷玩：右珠只从扇臂边上露出一线；上面那条射线只打珠心、又留了 0.06 的余量，扇臂贴着珠子挡住时查不出来）
              for (const [name, k] of [
                ['左珠', 'L'],
                ['右珠', 'R'],
              ] as const) {
                const v = beadShown(cam, k, meshes);
                shownMin[k] = Math.min(shownMin[k], v);
                if (v < 0.5) fails.push(`${h}${a}${b}${f} ${name}只露出 ${(v * 100).toFixed(0)}%`);
              }
              // 玉环：在画里、看得见大半、点环心先打到它自己的点区
              for (const [name, k] of [
                ['左珠', 'L'],
                ['右珠', 'R'],
              ] as const) {
                const { root, ring } = fig.pulls[k];
                const c = root.localToWorld(new THREE.Vector3(0, ring.y, 0));
                const ndc = c.clone().project(cam);
                const id = `${h}${a}${b}${f} ${k === 'L' ? '左环' : '右环'}`;
                if (Math.abs(ndc.x) > 0.97 || Math.abs(ndc.y) > 0.97) fails.push(`${id}出画`);
                rc.set(cam.position, c.clone().sub(cam.position).normalize());
                const first = rc.intersectObjects(clickZones, false)[0];
                if (!first || !own[name].includes(first.object)) fails.push(`${id}点不中`);
                const v = ringShown(cam, k, meshes);
                if (v < ringMin.v) ringMin = { v, at: id };
                if (v < 0.6) fails.push(`${id}只露出 ${(v * 100).toFixed(0)}%`);
              }
            }
      cur = keep.cur;
      fig.turn.rotation.y = keep.turn;
      fig.look.rotation.y = keep.look;
      show();
      zoneFit(aspectNow(), rig.views.get('ren7')!.dist);
      return fails;
    };
    /**
     * 读档自检（第六关交接契约）：读档时第六关的 begin 会把斜阳摆回未末、hz 摆回 1；第七关在 main.ts 里排在它后面建，
     * 读档时要自己再设一次斜阳、hz、曝光。办法：照第七关的意思再摆一遍，什么都没变才算对。返回不对的项（空数组＝对）。
     * 演出进行中（日落那 5 秒）不要调。
     */
    const checkLoad = () => {
      if (!started()) return ['第七关没开始'];
      const bad: string[] = [];
      // 铜人身上摆着的角度就是本关眼下的姿态（冷玩 2026-12-12 B1：读档后被后面建的关盖成两臂垂着）。过场、吸气中途不查
      if (!busy && !running && !has('l8_start')) {
        const on = [fig.head.rotation.z, fig.arms.L.swing.rotation.z, fig.arms.R.swing.rotation.z, ...fig.levers.map((lv) => lv.arm.rotation.z)];
        const want = [cur.head, cur.LA, cur.RA, ...cur.levers];
        const names = ['头', '左臂', '右臂', '颈上的小展脚', '左肩的小展脚', '右肩的小展脚', '右腕的小展脚'];
        on.forEach((v, i) => {
          if (Math.abs(v - want[i]) > 1e-3) bad.push(`铜人的${names[i]}摆的是 ${v.toFixed(2)}，照存档的姿态应为 ${want[i].toFixed(2)}`);
        });
      }
      if (Math.abs(stage.renderer.toneMappingExposure - L7_EXPOSURE) > 1e-6) bad.push(`曝光是 ${stage.renderer.toneMappingExposure}，应为 ${L7_EXPOSURE}`);
      if (room.moonShown()) bad.push('全景图窗里的月亮还亮着（申时、日落都该关掉）');
      const sun = ctx.l6?.sun();
      if (!sun) return [...bad, '没有 ctx.l6.sun()'];
      const snap = () => {
        const { light, shaft } = sun;
        const u = ((shaft.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.opacity.value as number;
        return [
          ...light.position.toArray(),
          ...light.target.position.toArray(),
          light.intensity,
          ...light.color.toArray(),
          light.angle,
          light.map ? light.map.id : -1,
          +light.visible,
          ...shaft.position.toArray(),
          ...shaft.scale.toArray(),
          ...shaft.quaternion.toArray(),
          u,
          +shaft.visible,
        ];
      };
      const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-4);
      const s0 = snap();
      applySun(sun, has(L7_FLAG.finale) ? 1 : 0);
      if (!same(s0, snap())) bad.push(has(L7_FLAG.finale) ? '斜阳不是第七关的日落' : '斜阳不是第七关的申时');
      const lights = () => {
        const v: number[] = [];
        stage.scene.traverse((o) => void ((o as THREE.Light).isLight && v.push((o as THREE.Light).intensity)));
        return v;
      };
      const l0 = lights();
      ctx.l6?.hz(HZ_WEAK);
      if (!same(l0, lights())) bad.push(`黄钟管那束光不是 ${HZ_WEAK}`);
      return bad;
    };
    (window as unknown as { __l7: unknown }).__l7 = {
      fig,
      st,
      checkClicks,
      checkFrame,
      figWidth,
      /** 交互机位两段的参数（搜机位用：改了它 checkFrame、checkClicks 就照新的查） */
      REN_STAGE,
      REN_FIT,
      silverPts,
      hiddenSilver: () => lastHidden,
      shadowOut: () => lastShadow,
      ringMin: () => ringMin,
      /** 上一次 checkClicks：每粒珠 81 个姿态里露出来最少的几成 */
      shownMin: () => shownMin,
      beadVis,
      ringVis,
      checkLoad,
      /** 书斋（自检的反例用：`__l7.room.moonDisc(true)` 以后 checkLoad 要报月亮） */
      room,
      get pose() {
        return pose;
      },
      push,
      SOLUTION,
      /** 一件东西在屏幕上的位置（合成手势点它用） */
      at: (o: THREE.Object3D) => {
        const p = o.getWorldPosition(new THREE.Vector3()).project(stage.camera);
        const r = stage.canvas.getBoundingClientRect();
        return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
      },
    };
  }
}
