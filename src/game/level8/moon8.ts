import * as THREE from 'three';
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
import { latticeCookie, loadL8, useL8Tex, zaojingCanvas } from './tex8';

/**
 * 第八关的光（DESIGN「月路」「结局」）：
 * - 月光：一盏带窗棂的冷聚光灯，一个时辰照一处（浑仪、书案、指南车、镜案、条案、西窗下的地），时辰交接时暗一下再挪；
 * - 月柱：子正从南面高处直落的一束，经过「面南、左臂平」那只左手，落在高座的空处，一圈窗棂花；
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
/** 月光聚光灯离落点多远（窗看不见，光照落点摆，方向照真天象） */
const MOON_D = 60;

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
  void loadL8('l8_yuechuang').then((t) => {
    if (!t) return;
    moon.map = t;
  });

  // 月光的光路：从窗那边斜进来的一道淡光（看得出光从哪来、落到哪）
  const pathMat = new THREE.MeshBasicMaterial({ color: MOON_COLOR, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const PATH_LEN = 26;
  const path = new THREE.Mesh(beamGeo(1, 1, PATH_LEN), pathMat);
  path.visible = false;
  root.add(path);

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
  pathMat.map = shaftTex;
  const colLen = colTop.distanceTo(colLand);
  const colMat = new THREE.MeshBasicMaterial({ map: shaftTex, color: MOON_COLOR, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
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
  const ceilMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.55, 0.5, 0.46), roughness: 0.92, metalness: 0 });
  {
    const t = new THREE.CanvasTexture(zaojingCanvas());
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(5, 5);
    ceilMat.map = t;
  }
  useL8Tex(ceilMat, 'l8_zaojing', { repeat: [4, 4], bump: 0.6 });
  const ceiling = new THREE.Mesh(new THREE.CircleGeometry(ROOM.wallR + 0.5, 72), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = ROOM.ceil;
  ceiling.receiveShadow = true;
  const room8 = new THREE.Group();
  room8.visible = false;
  room8.add(ceiling);
  root.add(room8);
  // 藻顶平时也要隐约看得见（屋子一直在）：一层很弱的暖色自发光，用同一张贴图，彩画的格子和团花在暗里留个影
  ceilMat.emissive.setRGB(0.32, 0.24, 0.17);
  ceilMat.emissiveIntensity = 0.08;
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
  // 地上两块：寅时月光落的西窗下、子正月柱落的高座边。书斋的地面是不受光的黑底，本关在落点铺一块旧砖地，只在第八关
  const floorMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.075, 0.062, 0.05), roughness: 0.95 });
  // 旧方砖（l8_zhuan）：月光落在地上时看得出砖缝和磨亮的砖面（美术评审 r1 第 2 条：光斑里的地面原来是平涂的灰）
  void loadL8('l8_zhuan').then((t0) => {
    if (!t0) return;
    const t = t0.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.needsUpdate = true;
    floorMat.map = t;
    const b = t.clone();
    b.colorSpace = THREE.NoColorSpace;
    b.needsUpdate = true;
    floorMat.bumpMap = b;
    floorMat.bumpScale = 0.5;
    floorMat.color.setRGB(0.2, 0.18, 0.16);
    floorMat.needsUpdate = true;
  });
  // G4（美术评审 r2 不挡第 2 条：砖只铺在光斑那一圈，圆边看得出、像一块圆地毯）：砖铺得比光斑大一圈，边在暗处淡出；
  // 看得见的圆只剩月光自己的那个圆
  for (const [px, pz, pr] of [
    [SPOT_AT[5].at[0], SPOT_AT[5].at[2], 12],
    [colLand.x, colLand.z, 6],
  ] as const) {
    const patch = new THREE.Mesh(new THREE.CircleGeometry(pr, 48), floorMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(px, ROOM.floor + 0.02, pz);
    patch.receiveShadow = true;
    room8.add(patch);
    // 边上淡出：叠一圈黑的渐变环，免得一块圆地硬生生地亮在黑底上
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(128, 128, 80, 128, 128, 128);
    r.addColorStop(0, 'rgba(2,2,1,0)');
    r.addColorStop(1, 'rgba(2,2,1,1)');
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
    const edge = new THREE.Mesh(
      new THREE.CircleGeometry(pr + 0.05, 48),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
    );
    edge.rotation.x = -Math.PI / 2;
    edge.position.copy(patch.position).y += 0.01;
    room8.add(edge);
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
        const R = ROOM.wallR - 0.3;
        p.set(Math.cos(a) * R, ROOM.ceil - (r - CEIL_R) * 1.15, Math.sin(a) * R);
        q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)));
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
  // 四壁全景（room.ts 的 walls：半径 46、高 36、中心 y 2、转 2.2、贴图横向四幅镜像）里每幅窗都画着同一轮月，高低一样，
  // 和「月一个时辰挪一处」打架（主 session G4 条件 1）。本关把画上的月压掉（level8 的 begin 调 room.moonDisc(false)），
  // 另叠一层：从同一张全景图取窗棂（亮的窗格受光、暗的窗棂不动），在该看得见的窗里画一轮月。
  // 四幅窗正对北、东、南、西（东窗 φ ≈ −92°，西窗 ≈ 88°；φ 照 x = sin φ、z = cos φ 量）；窗口高约 y 1.3–15.5，宽约 ±9.5°。
  // 真天象里月高过十五度就出了窗口：酉时在东窗里从窗台升起来，戌时升过窗顶看不见，子、丑都在头顶，寅时从西窗顶上落回来
  const WIN = { east: -1.609, west: 1.532, half: 0.165, y0: 1.3, y1: 15.5 };
  const winMoon = {
    phi: { value: WIN.east },
    y: { value: 3 },
    k: { value: 0 },
  };
  const winTex = ctx.mats.tex.room;
  const winMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: winTex }, uPhi: winMoon.phi, uY: winMoon.y, uK: winMoon.k },
    vertexShader: `varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D map; uniform float uPhi; uniform float uY; uniform float uK; varying vec3 vW;
const float PI2 = 6.28318530718;
void main() {
  float phi = atan(vW.x, vW.z);
  // 全景的 uv（和 room.ts 的 walls 一样：转 2.2、横向四幅镜像、竖向 repeat 0.94 + offset 0.06）
  float u = mod((phi - 2.2) / PI2, 1.0) * 4.0;
  float uf = mod(u, 2.0); uf = uf > 1.0 ? 2.0 - uf : uf;
  float v = (vW.y + 16.0) / 36.0 * 0.94 + 0.06;
  vec3 t = texture2D(map, vec2(uf, v)).rgb;
  float l = dot(t, vec3(0.2126, 0.7152, 0.0722));
  float pane = smoothstep(0.035, 0.11, l);
  float dphi = phi - uPhi; dphi = mod(dphi + 3.14159265, PI2) - 3.14159265;
  vec2 d = vec2(dphi * 46.0, vW.y - uY);
  float r = length(d);
  float disc = 1.0 - smoothstep(2.6, 3.0, r);
  float limb = 1.0 - 0.18 * (r / 3.0) * (r / 3.0);
  float glow = exp(-max(0.0, r - 2.6) * 0.55) * 0.35;
  vec3 c = vec3(0.78, 0.84, 0.95) * (disc * limb * 1.15 + glow) * pane * uK;
  gl_FragColor = vec4(c, 1.0);
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
  });
  const winMesh = new THREE.Mesh(new THREE.CylinderGeometry(45.9, 45.9, 36, 64, 1, true), winMat);
  winMesh.position.y = 2;
  winMesh.visible = false;
  // 挂在 room8 下：只在第八关显示（别关的书斋窗里照旧是画上的月）
  room8.add(winMesh);
  const setWindowMoon = (H: number) => {
    const m = moonAltAz(H);
    const d = moonDir(H);
    const phiM = Math.atan2(d[0], d[2]);
    const w = phiM < 0 ? WIN.east : WIN.west;
    let dp = phiM - w;
    dp = ((dp + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    winMoon.phi.value = w + THREE.MathUtils.clamp(dp * 0.5, -WIN.half * 0.55, WIN.half * 0.55);
    // 高度：月高 0° 在窗台上沿、30° 到窗顶（窗口照全景画的，不照真视角，宁可让它在窗里多走一点）
    const y = 3 + m.alt * (12.5 / 30);
    winMoon.y.value = y;
    const k = THREE.MathUtils.smoothstep(m.alt, -3, 1) * (1 - THREE.MathUtils.smoothstep(y, WIN.y1 - 3.2, WIN.y1 + 1.5));
    winMoon.k.value = k;
    winMesh.visible = k > 0.002;
  };
  setWindowMoon(NIGHT.from);

  const api: Moon8 = {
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
      moon.target.position.set(s.at[0], s.at[1], s.at[2]);
      moon.position.copy(moon.target.position).add(tmp.set(d[0], d[1], d[2]).multiplyScalar(MOON_D));
      moon.angle = Math.atan((s.r * 1.1) / MOON_D);
      // 月低的时候光斜着铺开、看着淡：低处加一点
      // 亥时落在第四关浅色的石台上，同样的光亮一倍多：压一点（G3 截图 p95 0.82）
      moon.intensity = 26 * Math.max(0, env) * (i === ZI ? 0.8 : i === 2 ? 0.42 : 1) * (1 + 0.9 * (1 - d[1]));
      // 走夜全程保留月光、月柱的灯位。改变灯的数量会让全屋材质在换时辰时重新编译。
      if (moon.intensity <= 0.01) moon.intensity = 0;
      // 光路：从落点往月那边退 PATH_LEN，粗细和光斑一样
      path.visible = moon.intensity > 0;
      if (path.visible) {
        const dir = tmp.set(d[0], d[1], d[2]).normalize();
        path.position.copy(moon.target.position).addScaledVector(dir, PATH_LEN / 2);
        path.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().negate());
        path.scale.set(s.r * 1.1, 1, s.r * 1.1);
        pathMat.opacity = 0.06 * Math.max(0, env);
      }
    },
    setColumn(k) {
      col.intensity = k > 0.001 ? 140 * k : 0;
      colMat.opacity = 0.1 * k * (0.6 + 0.4 * ashK);
      haloMat.opacity = 0.035 * k * (0.6 + 0.4 * ashK);
      colMesh.visible = k > 0.001;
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
      ceilMat.emissiveIntensity = 0.08 + 0.22 * k;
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
    },
    update(dt, t) {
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
      void dt;
    },
  };
  void room;
  return api;
}
