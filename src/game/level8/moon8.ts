import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ctx } from '../ctx';
import type { Room } from '../room';
import {
  BOX_TOP,
  CAR,
  COLUMN,
  ARMILLARY,
  L3_TABLE,
  NIGHT,
  PLATE,
  ROOM,
  ZI,
  moonDir,
  moonAltAz,
  type Chart,
  type Landing,
  type V3,
} from './logic';
import { starmapCanvas } from './starmap';
import { L5_DESK } from '../level5/logic';
import { windowMoon } from '../study';
import { buildDust8, Motes, Shaft, type Dust8 } from './dust8';
import { latticeCookie, loadL8, useL8Tex, zaojingCanvas } from './tex8';

/**
 * 第八关的光（DESIGN「月路」「结局」）：
 * - 月光：一盏带窗棂的冷聚光灯，一个时辰照一处（浑仪、书案、指南车、镜案、条案、西窗下的地），时辰交接时暗一下再挪；
 * - 月柱：子正从南面高处直落的一束，经过「面南、左臂平」那只左手，落在高座的空处，一圈窗棂花；
 * - 落点的印子（2026-12-22）：一夜里月光要落的六处，开局就淡淡印着窗影；子正那一道是一根淡银的柱，最清楚。走到哪一处，那处亮一下；
 * - 歇着的月光（2026-12-22）：不走夜的时候，同一盏月光停在眼前这件器物上，把它从暗里带出来（不加灯）；
 * - 假落点：镜子放在亮着的托上，那个时辰映出一片糊的星纹（大而淡，或太小）；
 * - 天盘：照对时星图铺在匣顶天盘上（翻过手性，见 logic.ts 的 onPlate），客星带一圈晕；
 * - 藻顶：本关自己加的一片顶；结局星点从匣上爬上藻顶、四壁（不翻手性：从下往上看）；
 * - 葭灰：子正候气案黄钟管灰飞，满屋浮在月光里，封匣时落在匣上。
 * 全是程序画的；l8_* 贴图到了就换（tex8.ts）。
 */
export interface Moon8 {
  /** 月光：时角 H（度），k 总亮度（0 = 收掉） */
  setMoon(H: number, k: number): void;
  /** 月柱 0..1 */
  setColumn(k: number): void;
  /** 落点的印子 0..1：ready 是「托镜的手伸进柱里了」，那根淡柱跟着亮一档 */
  setMarks(k: number, ready: number): void;
  /** 歇着的月光照哪个机位的东西（null = 收掉）；dim 压暗几成 */
  rest(view: string | null, dim?: number): void;
  /** 假落点：映在哪、多亮（null = 不映） */
  setFake(l: Landing | null, k: number): void;
  /** 天盘上的星图 0..1；beam 从手里斜下来的那束光 0..1 */
  setPlate(k: number, beam: number, from?: THREE.Vector3): void;
  /** 藻顶、四壁的星：k 亮度，front 光爬到多远（离藻顶中心的半径，世界单位）；from 是铜人手里的镜（往上那束光从它出来） */
  setCeiling(k: number, front: number, from?: THREE.Vector3): void;
  /** 藻顶本身（本关才有） */
  ceiling: THREE.Mesh;
  /** 葭灰：0 = 不在，1 = 飞起、浮在月光里；settle 0..1 落到匣上 */
  setAsh(k: number, settle: number): void;
  /** 走完结局以后的样子（读档） */
  update(dt: number, t: number): void;
  /** 灰、勾边、「醒」（dust8.ts） */
  dust: Dust8;
  /** 月光上一次送到第几个时辰那一处，过了几秒（没到过 = -1） */
  lastWake(hour: number): number;
  /** 天盘星图那块（近观截图、DEV 自检用） */
  plate: THREE.Mesh;
  /** 本关才有的东西（藻顶、西窗下那块地）：第八关开关以后才显示 */
  room8: THREE.Group;
}

const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
/** 一颗软圆点（星、晕） */
function dotTexture(n = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  // 小而尖的芯 + 一圈很淡的晕：像星，不像一颗颗珠子
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.07, 'rgba(255,255,255,0.95)');
  r.addColorStop(0.16, 'rgba(255,255,255,0.4)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.08)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, n, n);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 匣顶的灰：透明底上撒细灰点，几团淡淡的积灰，四边略厚（灰往边角积） */
function dustTexture(aspect: number, n = 1024): THREE.CanvasTexture {
  // 匣顶的薄灰（美术评审 r1 第 4 条）：细而软的灰，四边和四角厚，几团积灰；不要均匀的亮麻点（那样读成磨砂玻璃、花岗岩）
  const c = document.createElement('canvas');
  c.width = n;
  c.height = Math.round(n / aspect);
  const g = c.getContext('2d')!;
  const W = c.width;
  const H = c.height;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // 底：很淡的一层，用许多大的软团叠出不匀的厚薄
  for (let i = 0; i < 60; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = (0.05 + rnd() * 0.16) * W;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,255,255,${0.04 + rnd() * 0.07})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  // 四边厚：灰积在边上、压条脚下
  const band = (x0: number, y0: number, x1: number, y1: number, a: number) => {
    const e = g.createLinearGradient(x0, y0, x1, y1);
    e.addColorStop(0, `rgba(255,255,255,${a})`);
    e.addColorStop(0.35, `rgba(255,255,255,${a * 0.35})`);
    e.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = e;
    g.fillRect(0, 0, W, H);
  };
  band(0, 0, W * 0.2, 0, 0.42);
  band(W, 0, W * 0.8, 0, 0.42);
  band(0, 0, 0, H * 0.22, 0.42);
  band(0, H, 0, H * 0.78, 0.42);
  // 四角更厚
  for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
    const gr = g.createRadialGradient(x, y, 0, x, y, W * 0.22);
    gr.addColorStop(0, 'rgba(255,255,255,0.4)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  // 几团积灰：边缘不规则（几个小团挤在一起）
  for (let k = 0; k < 6; k++) {
    const cx = (0.12 + rnd() * 0.76) * W;
    const cy = (0.12 + rnd() * 0.76) * H;
    for (let i = 0; i < 9; i++) {
      const x = cx + (rnd() - 0.5) * W * 0.08;
      const y = cy + (rnd() - 0.5) * W * 0.06;
      const r = (0.012 + rnd() * 0.03) * W;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(255,255,255,${0.18 + rnd() * 0.16})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }
  }
  // 细颗粒：另起一张画布画，糊一点再合上去，软而不闪
  const gc = document.createElement('canvas');
  gc.width = W;
  gc.height = H;
  const gg = gc.getContext('2d')!;
  for (let i = 0; i < 60000; i++) {
    gg.fillStyle = `rgba(255,255,255,${0.04 + rnd() * 0.1})`;
    gg.fillRect(rnd() * W, rnd() * H, 1, 1);
  }
  g.filter = 'blur(0.7px)';
  g.drawImage(gc, 0, 0);
  g.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 柱、束：沿长度从亮到暗的竖条，两侧也收一点（加色） */
function shaftTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const v = g.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, 'rgba(255,255,255,0)');
  v.addColorStop(0.2, 'rgba(255,255,255,0.55)');
  v.addColorStop(0.85, 'rgba(255,255,255,0.9)');
  v.addColorStop(1, 'rgba(255,255,255,0.6)');
  g.fillStyle = v;
  g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = 'destination-in';
  const h = g.createLinearGradient(0, 0, 64, 0);
  // 横过来是一道高斯：边上软掉，看不出是一块板
  for (let i = 0; i <= 10; i++) {
    const x = i / 10;
    h.addColorStop(x, `rgba(0,0,0,${Math.exp(-(((x - 0.5) / 0.22) ** 2)).toFixed(3)})`);
  }
  g.fillStyle = h;
  g.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * 一道光：两片十字交叉的梯形面（沿 Y，顶在 +Y、底在 −Y，上宽 2·rTop、下宽 2·rBot、长 len），贴 shaftTexture。
 * 比圆筒好：圆筒加色以后像一根玻璃管，侧着看又像一块板
 */
function beamGeo(rTop: number, rBot: number, len: number, planes = 2): THREE.BufferGeometry {
  const h = len / 2;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let axis = 0; axis < planes; axis++) {
    const b = pos.length / 3;
    const th = (axis / planes) * Math.PI;
    const P = (w: number, y: number) => pos.push(w * Math.cos(th), y, w * Math.sin(th));
    P(-rBot, -h);
    P(rBot, -h);
    P(rTop, h);
    P(-rTop, h);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const MOON_COLOR = 0xc8dbff;
/** 各时辰月光落在哪、照多大（logic.ts 的 SPOTS；子时是镜案那一片，月柱另算） */
const SPOT_AT: { at: V3; r: number }[] = [
  // 浑仪的环是铜的，冷光照在铜环上几乎看不出：落点压低到浑仪的几面上，环和几面一起亮
  { at: [ARMILLARY[0], 0.4, ARMILLARY[2]], r: 3.0 },
  { at: [0, 0, 0.4], r: 4.2 },
  { at: CAR, r: 2.4 },
  { at: [(L5_DESK.edge.w + L5_DESK.edge.e) / 2, 0, (L5_DESK.edge.n + L5_DESK.edge.s) / 2], r: 6.5 },
  { at: L3_TABLE, r: 3.8 },
  { at: [32, -9, 3], r: 3.2 },
];
/** 落点的印子：贴在哪个面上（世界高度）、画多大。比真的光斑小一圈，不伸出案沿、车台 */
export const MARK_AT: readonly { at: V3; r: number }[] = [
  { at: [ARMILLARY[0], 0.02, ARMILLARY[2]], r: 3.0 },
  { at: [0, 0.02, 0.4], r: 4.2 },
  { at: [-18.4, -1.58, 13.4], r: 2.1 },
  { at: [0, 0.02, 23.3], r: 4.6 },
  { at: [L3_TABLE[0], 0.02, L3_TABLE[2]], r: 3.2 },
  { at: [32, -8.94, 3], r: 3.2 },
];
/** 印子平时多亮；走到那一处时再加多少 */
const MARK_K = 0.11;
const MARK_FLASH = 0.3;
/** 那根淡柱平时是真月柱的几成；手伸进去以后几成 */
const GHOST = 0.42;
const GHOST_READY = 0.8;
/**
 * 歇着的月光：每个机位照哪儿、照多大、从哪边来（照第几个时辰的月）、几成亮。
 * 铜人那一处从西南高处斜照：脸、胸口、托镜的手亮着，影子落在身后的漆屏上（和第七关斜阳的摆法一样）
 */
const DESK = { at: [0, 0, 0.4] as V3, r: 4.8, H: -60, k: 0.62 };
const REST: Readonly<Record<string, { at: V3; r: number; H: number; k: number }>> = {
  // 书斋机位朝西看，月从正东来就是顺光、匣子发平：往南偏一点、高一点
  an8: { at: [0, 0, 0.4], r: 5.2, H: -26, k: 0.6 },
  xia8: DESK,
  fin8: DESK,
  fin8k: DESK,
  yi8: { at: [ARMILLARY[0], 0.4, ARMILLARY[2]], r: 3.4, H: -90, k: 0.8 },
  // 照着水钟，让开案上那张短笺（白纸在月光里会爆成一块白）
  xy8: { at: [22.8, 1.2, -2.6], r: 3.5, H: 30, k: 0.6 },
  jing8: { at: [0, 0, 23.3], r: 6.5, H: 0, k: 0.62 },
  ren8: { at: [24, 2.6, 18], r: 5.2, H: 38, k: 0.6 },
};
/** 月光聚光灯离落点多远（窗看不见，光照落点摆，方向照真天象） */
const MOON_D = 60;
const UP3: V3 = [0, 1, 0];

export function buildMoon8(ctx: Ctx, room: Room, chart: Chart, ceilChart: Chart, parent: THREE.Group): Moon8 {
  const root = new THREE.Group();
  root.name = 'l8-moon';
  parent.add(root);

  // ---------------------------------------------------------------- 月光
  const cookie = latticeCookie();
  const moon = new THREE.SpotLight(MOON_COLOR, 0, 0, 0.05, 0.45, 0);
  moon.map = cookie;
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.03;
  moon.shadow.camera.near = 20;
  moon.shadow.camera.far = 120;
  root.add(moon, moon.target);
  // ---------------------------------------------------------------- 落点的印子
  // 平贴在案面、车台、地上的窗影，加色、不受光、不投影、不挡点击
  // 边化开：贴图里的圆是一刀切齐的，直接贴上去像一块垫子
  const softEdge = (mat: THREE.MeshBasicMaterial) => {
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { float mr = length(vMapUv - 0.5) * 2.0; diffuseColor.a *= (1.0 - smoothstep(0.42, 0.98, mr)) * 1.12; }`);
    };
    mat.customProgramCacheKey = () => '月印';
    return mat;
  };
  const marks = MARK_AT.map(({ at, r }) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(r * 2, r * 2),
      softEdge(new THREE.MeshBasicMaterial({ map: cookie, color: MOON_COLOR, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, fog: false })),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(at[0], at[1], at[2]);
    m.renderOrder = 3;
    m.visible = false;
    m.raycast = () => {};
    m.userData.fx = true;
    root.add(m);
    return m;
  });
  const flash = marks.map(() => 0);
  const since = marks.map(() => -1);
  let marksK = 0;
  let ready = 0;
  void loadL8('l8_yuechuang').then((t) => {
    if (!t) return;
    moon.map = t;
    for (const m of marks) m.material.map = t;
  });

  // 月光的光路：从窗那边斜进来的一道淡光（看得出光从哪来、落到哪），灰在里头飘
  const dust8 = buildDust8();
  const shaft = new Shaft();
  const motes = new Motes(shaft, dust8, () => ctx.stage.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(ctx.stage.camera.fov / 2))));
  root.add(shaft.mesh, motes.points);

  // ---------------------------------------------------------------- 月柱
  const colDir = v3(COLUMN.dir).normalize();
  const colAt = v3(COLUMN.at);
  // 高座（第七关 station7：宽 4.6，到 x ≈ 26.35）托不住它：左手伸出座外，柱擦着座沿一直落到地上。往上延到藻顶
  const colLand = colAt.clone().addScaledVector(colDir, (ROOM.floor - colAt.y) / colDir.y);
  const colTop = colLand.clone().addScaledVector(colDir, -(ROOM.ceil - 0.2 - colLand.y) / -colDir.y);
  const col = new THREE.SpotLight(MOON_COLOR, 0, 0, Math.atan((COLUMN.r * 1.6) / 62), 0.3, 0);
  // 柱细：窗棂格放粗（一圈只有三四格），落在地上才认得出是窗棂花
  col.map = latticeCookie(256, 3);
  col.castShadow = true;
  col.shadow.mapSize.set(512, 512);
  col.shadow.camera.near = 30;
  col.shadow.camera.far = 90;
  col.position.copy(colLand).addScaledVector(colDir, -62);
  col.target.position.copy(colLand);
  root.add(col, col.target);
  const shaftTex = shaftTexture();
  const colLen = colTop.distanceTo(colLand);
  // 淡柱开局就在：透明的双面材质要一遍画完，否则 three 每帧改它的版本号，阴影缓存就每帧重画（docs/levels/L3/LOG.md）
  const colMat = new THREE.MeshBasicMaterial({ map: shaftTex, color: MOON_COLOR, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  // G4（美术评审 r1 不挡第 7 条：太细、边太硬，像一根灯管）：芯放粗、四片交叉（从哪个方向看都是一团，不是一张板），
  // 外面再套一圈更宽更淡的晕，看得出是一柱有体积的光
  const colMesh = new THREE.Mesh(beamGeo(COLUMN.r * 1.6, COLUMN.r * 1.75, colLen, 4), colMat);
  colMesh.position.copy(colTop).add(colLand).multiplyScalar(0.5);
  colMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), colDir);
  colMesh.visible = false;
  const haloMat = colMat.clone();
  const colHalo = new THREE.Mesh(beamGeo(COLUMN.r * 3.6, COLUMN.r * 3.9, colLen, 4), haloMat);
  colMesh.add(colHalo);
  root.add(colMesh);

  // ---------------------------------------------------------------- 假落点
  // 糊的星纹：客星和别的星一样、没有连线，再糊一道，读不出星图（诚实条件 3）；外面一圈软边（圆镜映出来的圆斑）
  const fakeCanvas = (() => {
    const px = 512;
    // 星图那张画布的 context 上留着 blur 滤镜：另起一张画布合成，免得后面的填充也被糊掉
    const stars = starmapCanvas(chart, { px, scale: px / 4.2, guest: 'plain', lines: false, blur: 3.5 });
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d')!;
    // 圆斑本身：一层淡淡的月白
    const b = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    b.addColorStop(0, 'rgba(150,175,210,0.35)');
    b.addColorStop(0.8, 'rgba(150,175,210,0.22)');
    b.addColorStop(1, 'rgba(150,175,210,0)');
    g.fillStyle = b;
    g.fillRect(0, 0, px, px);
    // 糊的星纹叠上去
    g.globalCompositeOperation = 'lighter';
    g.drawImage(stars, 0, 0);
    // 外面一圈软边（圆镜映出来的圆斑）
    g.globalCompositeOperation = 'destination-in';
    const r = g.createRadialGradient(px / 2, px / 2, px * 0.1, px / 2, px / 2, px / 2);
    r.addColorStop(0, 'rgba(0,0,0,1)');
    r.addColorStop(0.75, 'rgba(0,0,0,0.9)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, px, px);
    return c;
  })();
  const fakeTex = new THREE.CanvasTexture(fakeCanvas);
  fakeTex.colorSpace = THREE.SRGBColorSpace;
  const fakeMat = new THREE.MeshBasicMaterial({ map: fakeTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false });
  const fake = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fakeMat);
  fake.visible = false;
  root.add(fake);

  // ---------------------------------------------------------------- 天盘
  // 天盘 4.0 × 3.0：星图画满一张 4 × 4 的方画布，截中间 4 × 3（盘外的星不画）
  const PX = 400;
  const plateCanvas = (() => {
    const full = starmapCanvas(chart, { px: 4 * PX, scale: PX, guest: 'flare', lines: true, plate: true, gap: [1.3, 1.36] });
    const c = document.createElement('canvas');
    c.width = PLATE.w * PX;
    c.height = PLATE.d * PX;
    c.getContext('2d')!.drawImage(full, 0, ((4 - PLATE.d) / 2) * PX, c.width, c.height, 0, 0, c.width, c.height);
    return c;
  })();
  const plateTex = new THREE.CanvasTexture(plateCanvas);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  plateTex.anisotropy = 8;
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, fog: false });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(PLATE.w, PLATE.d), plateMat);
  plate.rotation.x = -Math.PI / 2;
  // 天盘铜面实际在 y ≈ 3.471（第一关的刻纹那层透明片在 3.474），BOX_TOP 是逻辑上的盘心：贴图要浮在刻纹片上面
  const PLATE_Y = BOX_TOP[1] + 0.04;
  plate.position.set(BOX_TOP[0], PLATE_Y, BOX_TOP[2]);
  plate.renderOrder = 6;
  plate.visible = false;
  root.add(plate);
  // 盘面压暗一层（亮铜面上加色的星认不出来）：像是镜里那片天把盘罩进了夜里，星才显出来
  const veilMat = new THREE.MeshBasicMaterial({ color: 0x05070c, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, fog: false });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(PLATE.w, PLATE.d), veilMat);
  veil.rotation.x = -Math.PI / 2;
  veil.position.set(BOX_TOP[0], PLATE_Y - 0.003, BOX_TOP[2]);
  veil.renderOrder = 5;
  veil.visible = false;
  root.add(veil);
  // 封匣以后落定的那层灰（关名「尘封」就是这一下）：匣顶一层薄薄的、不匀的灰，随灰落定慢慢浮上来，受烛光
  const dustMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b6, map: dustTexture(PLATE.w / PLATE.d), transparent: true, opacity: 0, roughness: 1, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7 });
  const dust = new THREE.Mesh(new THREE.PlaneGeometry(PLATE.w, PLATE.d), dustMat);
  dust.rotation.x = -Math.PI / 2;
  dust.position.set(BOX_TOP[0], PLATE_Y + 0.002, BOX_TOP[2]);
  dust.renderOrder = 7;
  dust.visible = false;
  root.add(dust);
  // 盘上一层冷光（光真的落在盘上：盘面、三环、玉璧都亮一点）
  const plateLight = new THREE.SpotLight(MOON_COLOR, 0, 0, Math.atan(1.6 / 8), 0.6, 0);
  plateLight.position.set(BOX_TOP[0], BOX_TOP[1] + 8, BOX_TOP[2]);
  plateLight.target.position.set(BOX_TOP[0], BOX_TOP[1], BOX_TOP[2]);
  root.add(plateLight, plateLight.target);
  // 从手里斜下来的那束光（掠射：铺在天盘上，DESIGN 风险 2）
  const beamMat = new THREE.MeshBasicMaterial({ map: shaftTex, color: MOON_COLOR, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(beamGeo(0.4, 1.7, 1), beamMat);
  beam.visible = false;
  root.add(beam);
  const plateC = v3(BOX_TOP);

  // ---------------------------------------------------------------- 藻顶
  const CEIL_DIM = 0.2;
  const ceilMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.55, 0.5, 0.46), roughness: 0.92, metalness: 0 });
  {
    const t = new THREE.CanvasTexture(zaojingCanvas());
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(5, 5);
    ceilMat.map = t;
  }
  useL8Tex(ceilMat, 'l8_zaojing', { repeat: [4, 4], bump: 0.6 });
  // 屋子是方的（study.ts），藻顶也铺成方的，四角不漏
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(93, 93), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = ROOM.ceil;
  ceiling.receiveShadow = true;
  const room8 = new THREE.Group();
  room8.visible = false;
  room8.add(ceiling);
  root.add(room8);
  // 藻顶平时也要隐约看得见（屋子一直在）：一层很弱的暖色自发光，用同一张贴图，彩画的格子和团花在暗里留个影
  ceilMat.emissive.setRGB(0.32, 0.24, 0.17);
  ceilMat.emissiveIntensity = CEIL_DIM;
  void loadL8('l8_zaojing').then((t0) => {
    if (!t0) return;
    const t = t0.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 4);
    t.needsUpdate = true;
    ceilMat.emissiveMap = t;
    ceilMat.needsUpdate = true;
  });
  // 子正仰视：铜人把镜举高，镜把星图往上送，藻顶、四壁真的受光，星点落在彩画上（美术评审 r1 第 1 条）
  const upLight = new THREE.SpotLight(MOON_COLOR, 0, 0, 0.2, 0.8, 0);
  upLight.position.set(BOX_TOP[0], BOX_TOP[1] + 0.4, BOX_TOP[2]);
  const upAim = new THREE.Vector3(BOX_TOP[0], ROOM.ceil, BOX_TOP[2]);
  upLight.target.position.copy(upAim);
  room8.add(upLight, upLight.target);
  // 往上去的那束光（灰飞着，看得见）：镜上窄、藻顶宽
  const upMat = new THREE.MeshBasicMaterial({ map: shaftTex, color: MOON_COLOR, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const upBeam = new THREE.Mesh(beamGeo(1, 0.04, 1), upMat);
  upBeam.visible = false;
  room8.add(upBeam);
  // 地上两处：寅时月光落的西窗下、子正月柱落的高座边。书斋的方砖地自己算光，不收实时的灯；这里在原来的砖面上叠一层只收灯光的，
  // 用的是同一张砖面图、同一套砖缝（study.ts 的「地」），灯照不到的地方什么也不加，看不出边
  const tiles = ((ctx.stage.scene.getObjectByName('地') as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined)?.uniforms.map?.value as THREE.Texture | undefined;
  if (tiles) {
    const floorMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.12, 0.11, 0.104), roughness: 0.6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    floorMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTiles = { value: tiles };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uTiles;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  vec2 tp = ((transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz)).xz + 45.0) / 11.2;
  vec3 tl = texture2D(uTiles, tp).rgb;
  diffuseColor.rgb *= tl.r * 2.0;
  roughnessFactor = mix(0.8, 0.46, tl.g);`)
        // 满屋的底光和平行光砖面自己已经算过
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/NUM_DIR_LIGHTS/g, '0').replace(/NUM_HEMI_LIGHTS/g, '0'))
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n  reflectedLight.indirectDiffuse = reflectedLight.indirectSpecular = vec3(0.0);');
    };
    floorMat.customProgramCacheKey = () => '月下砖';
    const spots = ([
      [SPOT_AT[5].at[0], SPOT_AT[5].at[2], 5.5],
      [colLand.x, colLand.z, 3],
    ] as const).map(([px, pz, pr]) => new THREE.CircleGeometry(pr, 40).rotateX(-Math.PI / 2).translate(px, ROOM.floor + 0.02, pz));
    const patch = new THREE.Mesh(mergeGeometries(spots)!, floorMat);
    patch.receiveShadow = true;
    patch.raycast = () => {};
    patch.userData.fx = true;
    room8.add(patch);
  }

  // ---------------------------------------------------------------- 藻顶、四壁的星
  // 不翻手性（从下往上看）。星图放大 S 倍铺在藻顶上，出了藻顶的那一圈折下四壁（去极大的南天星落在墙上）
  const S = 20;
  const CEIL_R = 43.5;
  const dotTex = dotTexture();
  const starGeo = new THREE.PlaneGeometry(1, 1);
  const starMat = new THREE.MeshBasicMaterial({ map: dotTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const stars = ceilChart.stars;
  const inst = new THREE.InstancedMesh(starGeo, starMat, stars.length);
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const base: THREE.Color[] = [];
  const reach: number[] = [];
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const down = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
    stars.forEach((s, i) => {
      const x = s.x * S;
      const z = s.z * S;
      const r = Math.hypot(x, z);
      const big = s.guest ? 2.6 : s.name === '北斗' || s.name === '北辰' || s.name === '大角' || s.name === '心' ? 1.5 : 1;
      if (r <= CEIL_R) {
        p.set(x, ROOM.ceil - 0.05, z);
        q.copy(down);
      } else {
        const a = Math.atan2(z, x);
        const c = Math.cos(a), n = Math.sin(a);
        const flat = Math.max(Math.abs(c), Math.abs(n));
        // 方屋子的墙面，书架往里凸 4.9：贴着架子前沿
        const R = 39.9 / flat;
        p.set(c * R, ROOM.ceil - (r - CEIL_R) * 1.15, n * R);
        q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), Math.abs(c) === flat ? new THREE.Vector3(-Math.sign(c), 0, 0) : new THREE.Vector3(0, 0, -Math.sign(n)));
      }
      // 亮暗不一：按下标散一点（不是真星等，免得一片一样大的珠子）
      const mag = 0.75 + 0.5 * ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
      sc.setScalar(0.72 * big * mag);
      m.compose(p, q, sc);
      inst.setMatrixAt(i, m);
      const c = new THREE.Color(s.guest ? 0xe8f6ff : s.color).lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(s.guest ? 2.4 : 1.0);
      base.push(c);
      reach.push(r);
      inst.setColorAt(i, new THREE.Color(0, 0, 0));
    });
  }
  inst.frustumCulled = false;
  inst.visible = false;
  inst.renderOrder = 7;
  root.add(inst);
  // 客星的一圈晕
  const guestHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: dotTex, color: 0xbfe6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  {
    const g = ceilChart.guest;
    guestHalo.position.set(g.x * S, ROOM.ceil - 0.06, g.z * S);
    guestHalo.rotation.x = Math.PI / 2;
    guestHalo.scale.setScalar(5);
  }
  guestHalo.visible = false;
  root.add(guestHalo);
  // 星官连线（只画两头都在藻顶上的）
  const linePts: number[] = [];
  const lineReach: number[] = [];
  for (const [a, b] of ceilChart.links) {
    const A = stars[a];
    const B = stars[b];
    const ra = Math.hypot(A.x, A.z) * S;
    const rb = Math.hypot(B.x, B.z) * S;
    if (ra > CEIL_R || rb > CEIL_R) continue;
    linePts.push(A.x * S, ROOM.ceil - 0.07, A.z * S, B.x * S, ROOM.ceil - 0.07, B.z * S);
    lineReach.push(Math.max(ra, rb));
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
  const lineCol = new Float32Array(linePts.length);
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  lines.visible = false;
  root.add(lines);

  // ---------------------------------------------------------------- 葭灰
  const AN = 360;
  const ashFrom = new THREE.Vector3(0.4, -4.5, -27.4);
  const ashPos = new Float32Array(AN * 3);
  const ashHome = new Float32Array(AN * 3);
  const ashRest = new Float32Array(AN * 3);
  const ashSeed = new Float32Array(AN);
  for (let i = 0; i < AN; i++) {
    ashSeed[i] = Math.random() * 100;
    // 浮在哪：书案上方、月柱和那束光一路（一半在匣子和铜人之间那条光路上）
    const onBeam = i % 2 === 0;
    const u = Math.random();
    const hx = onBeam ? 26.7 * u + (Math.random() - 0.5) * 2.4 : (Math.random() - 0.5) * 18;
    const hz = onBeam ? 18 * u + (Math.random() - 0.5) * 2.4 : (Math.random() - 0.5) * 14;
    const hy = onBeam ? 3.6 + 1.1 * u + (Math.random() - 0.3) * 1.6 : 1 + Math.random() * 9;
    ashHome.set([hx, hy, hz], i * 3);
    // 落在哪：匣顶和书案上（多半落在匣子一带）
    const onBox = Math.random() < 0.55;
    const rx = onBox ? (Math.random() - 0.5) * 4.2 : (Math.random() - 0.5) * 12;
    const rz = onBox ? (Math.random() - 0.5) * 3.2 : (Math.random() - 0.5) * 8;
    const ry = onBox && Math.abs(rx) < 2.1 && Math.abs(rz) < 1.6 ? BOX_TOP[1] + 0.05 : 0.27;
    ashRest.set([rx, ry, rz], i * 3);
  }
  const ashGeo = new THREE.BufferGeometry();
  ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3));
  // 灰是一粒粒圆的软点（PointsMaterial 默认画方块）：和藻顶的星同一张圆点
  const ashMat = new THREE.PointsMaterial({ map: dotTex, color: 0xd8dce4, size: 0.07, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
  const ash = new THREE.Points(ashGeo, ashMat);
  ash.frustumCulled = false;
  ash.visible = false;
  root.add(ash);
  let ashK = 0;
  let ashSettle = 0;

  // ---------------------------------------------------------------- 接口
  const tmp = new THREE.Vector3();
  // ---------------------------------------------------------------- 窗里的月
  // 书斋窗纸后面只有一轮月（study.ts 的 windowMoon），本关每个时辰挪它：
  // 酉时在东墙北边那扇窗里从窗台升起来，戌时升过窗顶看不见，子、丑都在头顶，寅时从西窗顶上落回来。
  // 窗口高 y −2.5…15，宽约 11.5；东窗心在 z = −14，西窗心在 z = 0。
  // 宁可让它在窗里多走一点，不照真视角；高处按月高淡出
  const WIN = { top: 15.5 };
  const setWindowMoon = (H: number) => {
    const m = moonAltAz(H);
    const d = moonDir(H);
    const east = d[0] < 0;
    const y = 3 + m.alt * (12.5 / 30);
    // 方位每偏一度，窗里挪一点，出不了窗框
    const drift = THREE.MathUtils.clamp((east ? -1 : 1) * Math.atan2(d[2], Math.abs(d[0])) * 6, -3, 3);
    // 本关没开始时月归前三关管
    if (!room8.visible) return;
    windowMoon.at.value.set(east ? -45 : 45, y, east ? -14 + drift : drift);
    windowMoon.k.value = THREE.MathUtils.smoothstep(m.alt, -3, 1) * (1 - THREE.MathUtils.smoothstep(y, WIN.top - 3.2, WIN.top + 1.5));
  };
  /** 走夜的月光眼下多亮（0 = 没在走，灯归「歇着的月光」管） */
  let live = 0;
  let column = 0;
  let want: string | null = null;
  let resting: string | null = null;
  let restK = 0;
  let restDim = 1;
  let lastI = -1;
  /** 月光聚光灯摆到落点 at、半径 r、从 d 那边来，亮度 k；光路粗细和光斑一样 */
  const UP = new THREE.Vector3(0, 1, 0);
  const colUp = colDir.clone().negate();
  let air = 0;
  const aim = (at: V3, r: number, d: V3, k: number, trace: number) => {
    moon.intensity = k > 0.01 ? k : 0;
    if (!moon.intensity) return shaft.aim(moon.target.position, UP, 1, 0);
    moon.target.position.set(at[0], at[1], at[2]);
    moon.position.copy(moon.target.position).add(tmp.set(d[0], d[1], d[2]).multiplyScalar(MOON_D));
    moon.angle = Math.atan((r * 1.1) / MOON_D);
    shaft.aim(moon.target.position, tmp.set(d[0], d[1], d[2]), r * 0.95, trace);
    air = trace;
  };
  const drawColumn = () => {
    const g = marksK * (GHOST + (GHOST_READY - GHOST) * ready);
    const k = Math.max(column, g);
    colMat.opacity = 0.1 * k * (0.6 + 0.4 * ashK);
    haloMat.opacity = 0.035 * k * (0.6 + 0.4 * ashK);
    colMesh.visible = k > 0.001;
  };
  const api: Moon8 = {
    dust: dust8,
    lastWake: (h) => since[h],
    ceiling,
    plate,
    room8,
    setMoon(H, k) {
      setWindowMoon(H);
      const u = (H - NIGHT.from) / 30;
      const i = Math.max(0, Math.min(5, Math.floor(u)));
      const f = u - i;
      // 一个时辰里：前一成亮起来，后一成暗下去（交接时暗一下再挪，不像探照灯扫过去）
      const env = k <= 0 ? 0 : Math.min(1, Math.min(f / 0.12, (1 - f) / 0.12, 1)) * k;
      const s = SPOT_AT[i];
      const d = moonDir(H);
      live = k;
      if (k <= 0) {
        lastI = -1;
        if (resting === null) aim(s.at, s.r, d, 0, 0);
        return;
      }
      resting = null;
      restK = 0;
      if (i !== lastI) {
        flash[(lastI = i)] = 1;
        dust8.wake(i);
        since[i] = 0;
      }
      // 月低的时候光斜着铺开、看着淡：低处加一点
      // 亥时落在第四关浅色的石台上，同样的光亮一倍多：压一点（G3 截图 p95 0.82）
      // 走夜全程保留月光、月柱的灯位。改变灯的数量会让全屋材质在换时辰时重新编译。
      aim(s.at, s.r, d, 26 * Math.max(0, env) * (i === ZI ? 0.8 : i === 2 ? 0.42 : 1) * (1 + 0.9 * (1 - d[1])), 0.17 * Math.max(0, env));
    },
    setColumn(k) {
      col.intensity = k > 0.001 ? 140 * k : 0;
      column = k;
      drawColumn();
    },
    setMarks(k, on) {
      if (k === marksK && on === ready) return;
      marksK = k;
      ready = on;
      drawColumn();
    },
    rest(view, dim = 1) {
      want = view && REST[view] ? view : null;
      restDim = dim;
    },
    setFake(l, k) {
      if (!l || k <= 0.001) {
        fake.visible = false;
        return;
      }
      fake.visible = true;
      const n =
        l.on === '藻顶' ? new THREE.Vector3(0, -1, 0) : l.on === '壁' ? new THREE.Vector3(-l.at[0], 0, -l.at[2]).normalize() : new THREE.Vector3(0, 1, 0);
      fake.position.set(l.at[0], l.at[1], l.at[2]).addScaledVector(n, 0.03);
      fake.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      // 越远越大越淡；太近就只是一个小亮点
      const size = 0.25 + 0.13 * l.dist;
      fake.scale.setScalar(size);
      fakeMat.opacity = k * Math.min(1, 6 / Math.max(6, l.dist)) * 0.95;
    },
    setPlate(k, b, from) {
      plateMat.opacity = k;
      plate.visible = k > 0.001;
      veilMat.opacity = 0.5 * k;
      veil.visible = plate.visible;
      plateLight.intensity = 9 * k;
      beam.visible = b > 0.001 && !!from;
      if (from && beam.visible) {
        const L = from.distanceTo(plateC);
        beam.scale.set(1, L, 1);
        beam.position.copy(from).add(plateC).multiplyScalar(0.5);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tmp.copy(plateC).sub(from).normalize());
        beamMat.opacity = 0.16 * b * (0.55 + 0.45 * ashK);
      }
    },
    setCeiling(k, front, from) {
      const on = k > 0.001;
      inst.visible = on;
      lines.visible = on;
      guestHalo.visible = on;
      // 光从镜上往藻顶爬：锥的半角跟着 front（星点亮到哪，光就照到哪）
      if (from) upLight.position.copy(from);
      const L = upLight.position.distanceTo(upAim);
      const spread = Math.max(1.5, Math.min(front, CEIL_R + 6));
      upLight.angle = Math.min(1.35, Math.atan(spread / L));
      upLight.intensity = on ? 7 * k : 0;
      upBeam.visible = on;
      upBeam.position.copy(upLight.position).add(upAim).multiplyScalar(0.5);
      upBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tmp.copy(upAim).sub(upLight.position).normalize());
      upBeam.scale.set(spread * 0.16, L, spread * 0.16);
      upMat.opacity = 0.05 * k * (0.5 + 0.5 * ashK);
      ceilMat.emissiveIntensity = CEIL_DIM + 0.22 * k;
      if (!on) return;
      const c = new THREE.Color();
      for (let i = 0; i < stars.length; i++) {
        const a = THREE.MathUtils.smoothstep(front - reach[i], -2, 4);
        inst.setColorAt(i, c.copy(base[i]).multiplyScalar(k * a));
      }
      inst.instanceColor!.needsUpdate = true;
      for (let j = 0; j < lineReach.length; j++) {
        const a = 0.16 * k * THREE.MathUtils.smoothstep(front - lineReach[j], 0, 6);
        lineCol.set([a * 0.75, a * 0.85, a], j * 6);
        lineCol.set([a * 0.75, a * 0.85, a], j * 6 + 3);
      }
      lineGeo.attributes.color.needsUpdate = true;
      const g = ceilChart.guest;
      const ga = THREE.MathUtils.smoothstep(front - Math.hypot(g.x, g.z) * S, -2, 4);
      (guestHalo.material as THREE.MeshBasicMaterial).opacity = 0.55 * k * ga;
    },
    setAsh(k, settle) {
      ashK = k;
      ashSettle = settle;
      ash.visible = k > 0.001;
      ashMat.opacity = 0.5 * k;
      const d = THREE.MathUtils.smoothstep(settle, 0.25, 1);
      dust.visible = d > 0.001;
      dustMat.opacity = 0.5 * d;
      dust8.seal(d);
    },
    update(dt, t) {
      dust8.tick(dt);
      shaft.uni.uT.value = t;
      if (live <= 0) {
        // 换一处：先收掉，再在新的地方亮起来
        if (want !== resting) {
          restK = Math.max(0, restK - dt / 0.3);
          if (restK === 0) resting = want;
        } else if (want) restK = Math.min(1, restK + dt / 0.7);
        const o = resting && REST[resting];
        if (o) {
          const d = moonDir(o.H);
          const k = restK * restK * (3 - 2 * restK) * o.k * restDim;
          aim(o.at, o.r, d, 26 * k * (1 + 0.9 * (1 - d[1])), 0);
          // 书斋、匣、浑仪、镜案、水钟：光是从哪儿斜进来的看得见。点灯以后收掉，让给烛
          const near = restDim < 1 ? 0 : o.k > 0 ? k / o.k : 0;
          if (resting === 'ren8') {
            // 铜人那边已经有一根要紧的光柱：不另画光路，灰只在那根柱里飘
            shaft.aim(colLand, colUp, 0.9, 0);
            air = 0.14 * near;
          } else {
            shaft.aim(moon.target.position, tmp.set(d[0], d[1], d[2]), o.r * 0.66, 0.085 * near);
            air = 0.12 * near;
          }
        } else if (moon.intensity) aim(DESK.at, 1, UP3, 0, 0);
      }
      marks.forEach((m, i) => {
        flash[i] = Math.max(0, flash[i] - dt / 2.2);
        if (since[i] >= 0 && (since[i] += dt) > 8) since[i] = -1;
        // 真的光落在上面时，印子让开
        const here = moon.intensity > 0 && Math.hypot(moon.target.position.x - m.position.x, moon.target.position.z - m.position.z) < 1.5;
        const o = marksK * (here ? 0 : MARK_K + MARK_FLASH * flash[i]);
        m.material.opacity += (o - m.material.opacity) * Math.min(1, dt * 5);
        m.visible = m.material.opacity > 0.004;
      });
      motes.tick(dust8.age(), moon.intensity > 0 ? 3.2 * air : 0);
      if (!ash.visible) return;
      for (let i = 0; i < AN; i++) {
        const sd = ashSeed[i];
        // 飞起来：从候气案往书斋中间飘（前 30% 的 k）；浮着：绕自己的家打转；落：往下落到匣顶、案面
        const rise = THREE.MathUtils.smoothstep(ashK, 0, 0.35 + (sd % 1) * 0.4);
        const hx = ashHome[i * 3] + Math.sin(t * 0.21 + sd) * 0.6;
        const hy = ashHome[i * 3 + 1] + Math.sin(t * 0.17 + sd * 1.3) * 0.35;
        const hz = ashHome[i * 3 + 2] + Math.cos(t * 0.19 + sd * 0.7) * 0.6;
        let x = ashFrom.x + (hx - ashFrom.x) * rise;
        let y = ashFrom.y + (hy - ashFrom.y) * rise;
        let z = ashFrom.z + (hz - ashFrom.z) * rise;
        if (ashSettle > 0) {
          const s = THREE.MathUtils.smoothstep(ashSettle, (sd % 1) * 0.5, 0.5 + (sd % 1) * 0.5);
          x += (ashRest[i * 3] - x) * s;
          y += (ashRest[i * 3 + 1] - y) * s;
          z += (ashRest[i * 3 + 2] - z) * s;
        }
        ashPos[i * 3] = x;
        ashPos[i * 3 + 1] = y;
        ashPos[i * 3 + 2] = z;
      }
      ashGeo.attributes.position.needsUpdate = true;
    },
  };
  void room;
  return api;
}
