import * as THREE from 'three';
import type { Ctx } from '../ctx';
import type { Room } from '../room';
import { windowMoon } from '../study';
import { buildDust8, Motes, Shaft, type Dust8 } from './dust8';
import { buildDome8, DOME_Y, type Dome8 } from './sky8';
import { latticeCookie, loadL8, useL8Tex, zaojingCanvas } from './tex8';
import { moonAltAz, moonDir, type Chart, type V3 } from './tian8';

/**
 * 第八关的光：
 * - 歇着的月光：一盏带窗棂的冷聚光灯，停在眼前这件器物上，把它从暗里带出来；换地方时先收掉、再在新处亮起；
 * - 终章：同一盏灯落到匣顶的镜子上，镜子把那一夜的星送上藻顶（星和钉在 sky8.ts）；
 * - 藻顶：本关自己加的一片顶（书斋平时没有顶）；
 * - 灰：匣子升起时从底盘上往下掉，合匣以后落回匣上。
 */
export interface Moon8 {
  /** 月光停在哪个机位的东西上（null = 收掉）；dim 压暗几成 */
  rest(view: string | null, dim?: number): void;
  /** 月光收成一束，落在匣顶的镜子上 0..1（at 是镜子的世界位置） */
  beam(k: number, at?: THREE.Vector3, haze?: number): void;
  /** 藻顶上的星：k 亮度，front 光爬到多远（离藻顶中心的半径）；from 是匣顶的镜子；haze 往上去的那束光看得见几成 */
  setCeiling(k: number, front: number, from?: THREE.Vector3, haze?: number): void;
  /** 月亮快过去了：光柱收窄、变暗。0 = 正照着，1 = 只剩细细一缕 */
  wane(k: number): void;
  /** 藻顶上的两张星图：钉和光点（sky8.ts） */
  dome: Dome8;
  /** 灰：k 0 = 没有，1 = 满屋浮着；settle 0..1 落到匣上 */
  setAsh(k: number, settle: number): void;
  /** 匣子升起来时从底盘上掉灰 */
  shed(): void;
  update(dt: number, t: number): void;
  /** 灰、勾边、「醒」（dust8.ts） */
  dust: Dust8;
  /** 本关才有的东西（藻顶）：第八关开了以后才显示 */
  room8: THREE.Group;
}

/** 匣顶的盘面（匣子落在案上的时候）；屋子的地和顶 */
const LID_Y = 3.44;

/** 一颗软圆点（浮着的灰） */
function dotTexture(n = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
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

/** 一团软灰 */
function puffTexture(n = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (let i = 0; i <= 8; i++) r.addColorStop(i / 8, `rgba(255,255,255,${(Math.exp(-((i / 8) ** 2) * 4.5) * (1 - i / 8)).toFixed(3)})`);
  g.fillStyle = r;
  g.fillRect(0, 0, n, n);
  return new THREE.CanvasTexture(c);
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

const MOON_COLOR = 0xc8dbff;
/** 每个机位月光照哪儿、照多大、从哪边来（时角，度；0 = 正南）、几成亮 */
const DESK = { at: [0, 0.8, 0.3] as V3, r: 5.2, H: -52, k: 0.62 };
const REST: Readonly<Record<string, { at: V3; r: number; H: number; k: number }>> = {
  an8: { at: [0, 0.8, 0.4], r: 5.6, H: -26, k: 0.62 },
  yao8: { at: [0, 0.8, 0.4], r: 5.6, H: -26, k: 0.62 },
  xia8: { ...DESK, k: 0.5 },
  suo8: { ...DESK, k: 0.4 },
  // 凑近看匣底：月光只留一点，铜板斜斜照着会爆白，看不清座
  zuo_e: { ...DESK, H: -30, k: 0.2 },
  zuo_s: { ...DESK, H: -50, k: 0.2 },
  zuo_w: { ...DESK, H: 24, k: 0.07 },
  zuo_n: { ...DESK, H: -80, k: 0.24 },
  jiao_en: { ...DESK, H: -60, k: 0.24 },
  jiao_ws: { ...DESK, H: -30, k: 0.24 },
  sheng8: { ...DESK, H: -40, k: 0.26 },
  tian8: { ...DESK, k: 0.4 },
  fin8: DESK,
  yi8: { at: [-19.5, 0.4, -2], r: 3.4, H: -90, k: 0.8 },
  // 照着水钟，让开案上那张短笺（白纸在月光里会爆成一块白）
  xy8: { at: [22.8, 1.2, -2.6], r: 3.5, H: 30, k: 0.6 },
  che8: { at: [-18, -1, 12.8], r: 2.6, H: -20, k: 0.34 },
  jing8: { at: [0, 0, 23.3], r: 6.5, H: 0, k: 0.34 },
  zhong8: { at: [0, -4.4, -28.6], r: 7.5, H: 0, k: 0.6 },
  ren8: { at: [24, 2.6, 18], r: 5.2, H: 38, k: 0.6 },
};
/** 月光聚光灯离落点多远（窗看不见，光照落点摆，方向照真天象） */
const MOON_D = 60;

export function buildMoon8(ctx: Ctx, room: Room, ceilChart: Chart, parent: THREE.Group): Moon8 {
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
  // ---------------------------------------------------------------- 光路、浮尘
  const dust8 = buildDust8();
  const shaft = new Shaft();
  const motes = new Motes(shaft, dust8, () => ctx.stage.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(ctx.stage.camera.fov / 2))));
  root.add(shaft.mesh, motes.points);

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
  ceiling.position.y = DOME_Y;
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
  // 镜子把星图往上送：藻顶真的受光，星点落在彩画上
  const upLight = new THREE.SpotLight(MOON_COLOR, 0, 0, 0.2, 0.8, 0);
  upLight.position.set(0, LID_Y + 2, 0);
  const upAim = new THREE.Vector3(0, DOME_Y, 0);
  upLight.target.position.copy(upAim);
  room8.add(upLight, upLight.target);
  // 往上去的那束光（灰飞着，看得见）：镜上窄、藻顶宽
  const up = new Shaft(0.035, 0.012);
  room8.add(up.mesh);

  const dome = buildDome8(ceilChart, ctx.stage);
  room8.add(dome.root);
  const dotTex = dotTexture();

  // ---------------------------------------------------------------- 灰
  // 浮着：绕着匣子和光柱慢慢转；落：飘下来落到匣顶、案面
  const AN = 300;
  const ashPos = new Float32Array(AN * 3);
  const ashHome = new Float32Array(AN * 3);
  const ashRest = new Float32Array(AN * 3);
  const ashSeed = new Float32Array(AN);
  for (let i = 0; i < AN; i++) {
    ashSeed[i] = Math.random() * 100;
    const near = i % 2 === 0;
    const [a, r] = [Math.random() * Math.PI * 2, Math.sqrt(Math.random()) * (near ? 3.4 : 9)];
    ashHome.set([Math.cos(a) * r, 2 + Math.random() * (near ? 7 : 10), Math.sin(a) * r], i * 3);
    const onBox = Math.random() < 0.6;
    const rx = (Math.random() - 0.5) * (onBox ? 4.2 : 11);
    const rz = (Math.random() - 0.5) * (onBox ? 3.2 : 8);
    ashRest.set([rx, Math.abs(rx) < 2.2 && Math.abs(rz) < 1.7 ? LID_Y + 0.05 : 0.04, rz], i * 3);
  }
  const ashGeo = new THREE.BufferGeometry();
  ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3));
  const ashMat = new THREE.PointsMaterial({ map: dotTex, color: 0xd8dce4, size: 0.07, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
  const ash = new THREE.Points(ashGeo, ashMat);
  ash.frustumCulled = false;
  ash.visible = false;
  root.add(ash);
  let ashSettle = 0;
  // 匣子升起来时底盘四边往下掉的灰：一粒粒落到案上，散开，淡掉
  const SN = 420;
  const shedPos = new Float32Array(SN * 3);
  const shedAt = new Float32Array(SN * 5); // x、z、起落的先后、往外飘多少、落得多快
  for (let i = 0; i < SN; i++) {
    const long = Math.random() < 0.58;
    const u = (Math.random() - 0.5) * 2;
    const s = Math.random() < 0.5 ? -1 : 1;
    shedAt.set([long ? u * 2.3 : s * 2.3, long ? s * 1.8 : u * 1.8, Math.random(), 0.1 + Math.random() * 0.35, 0.7 + Math.random() * 0.8], i * 5);
  }
  const shedGeo = new THREE.BufferGeometry();
  shedGeo.setAttribute('position', new THREE.BufferAttribute(shedPos, 3));
  const shedMat = new THREE.PointsMaterial({ map: puffTexture(), color: 0xd6c8b0, size: 0.1, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
  const fall = new THREE.Points(shedGeo, shedMat);
  fall.frustumCulled = false;
  fall.visible = false;
  root.add(fall);
  // 灰落到案上腾起来的那一小片：贴着案面往外滚，越滚越淡
  const PN = 46;
  const puffPos = new Float32Array(PN * 3);
  const puffAt = new Float32Array(PN * 4); // 从边上哪儿起（x、z）、先后、滚多快
  for (let i = 0; i < PN; i++) {
    const long = i % 5 < 3;
    const u = Math.random() * 2 - 1;
    const s = i % 2 ? 1 : -1;
    puffAt.set([long ? u * 2.2 : s * 2.2, long ? s * 1.7 : u * 1.7, Math.random(), 0.5 + Math.random() * 0.6], i * 4);
  }
  const puffGeo = new THREE.BufferGeometry();
  puffGeo.setAttribute('position', new THREE.BufferAttribute(puffPos, 3));
  const puffMat = new THREE.PointsMaterial({ map: puffTexture(), color: 0xa89a84, size: 1.5, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
  const puff = new THREE.Points(puffGeo, puffMat);
  puff.frustumCulled = false;
  puff.visible = false;
  root.add(puff);
  let shedT = 99;
  // 合匣以后落定的那层灰：匣顶一层薄薄的、不匀的灰，随灰落定慢慢浮上来，受烛光
  const dustMat = new THREE.MeshStandardMaterial({ color: 0xc9c2b6, map: dustTexture(4 / 3), transparent: true, opacity: 0, roughness: 1, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7 });
  const dust = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), dustMat);
  dust.rotation.x = -Math.PI / 2;
  dust.position.y = LID_Y + 0.042;
  dust.renderOrder = 7;
  dust.visible = false;
  root.add(dust);

  // ---------------------------------------------------------------- 接口
  const tmp = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  /** 窗里的月：书斋窗纸后面只有一轮（study.ts 的 windowMoon），本关挂在东窗里，跟着月光的方向挪一点 */
  const setWindowMoon = (H: number) => {
    const m = moonAltAz(H);
    const d = moonDir(H);
    const east = d[0] < 0;
    windowMoon.at.value.set(east ? -45 : 45, 3 + Math.min(m.alt, 24) * (12.5 / 30), east ? -13 : 0);
    windowMoon.k.value = 1;
  };
  let want: string | null = null;
  let resting: string | null = null;
  let restK = 0;
  let restDim = 1;
  let beamK = 0;
  let beamHaze = 1;
  let waned = 0;
  const beamAt = new THREE.Vector3(0, LID_Y, 0);
  let air = 0;
  /** 月光聚光灯摆到落点 at、半径 r、从 d 那边来，亮度 k；光路多粗、多亮另给 */
  const aim = (at: V3, r: number, d: V3, k: number, wide: number, trace: number) => {
    // 灯的位置一直占着，只调亮度：灯数一变，满屋的材质都要重编
    moon.intensity = k > 0.01 ? k : 0;
    air = moon.intensity ? trace * 1.4 : 0;
    if (!moon.intensity) return shaft.aim(moon.target.position, UP, 1, 0);
    moon.target.position.set(at[0], at[1], at[2]);
    moon.position.copy(moon.target.position).add(tmp.set(d[0], d[1], d[2]).multiplyScalar(MOON_D));
    moon.angle = Math.atan((r * 1.1) / MOON_D);
    shaft.aim(moon.target.position, tmp.set(d[0], d[1], d[2]), wide, trace);
  };
  const api: Moon8 = {
    dust: dust8,
    room8,
    dome,
    rest(view, dim = 1) {
      want = view && REST[view] ? view : null;
      restDim = dim;
    },
    beam(k, at, haze = 1) {
      beamK = k;
      beamHaze = haze;
      if (at) beamAt.copy(at);
    },
    wane(k) {
      waned = k;
    },
    setCeiling(k, front, from, haze = 1) {
      const on = k > 0.001;
      dome.set(on ? k : 0, front);
      // 光从镜上往藻顶爬：锥的半角跟着 front（星点亮到哪，光就照到哪）
      if (from) upLight.position.copy(from);
      const L = upLight.position.distanceTo(upAim);
      const spread = Math.max(1.5, front);
      upLight.angle = Math.min(1.2, Math.atan((spread * 1.15) / L));
      upLight.intensity = on ? 7 * k * (1 - 0.45 * waned) : 0;
      up.uni.uLen.value = L;
      up.aim(upLight.position, tmp.copy(upAim).sub(upLight.position), (1 + spread * 0.3) * (1 - 0.72 * waned), on ? 0.13 * k * haze * (1 - 0.5 * waned) : 0);
      ceilMat.emissiveIntensity = CEIL_DIM + 0.22 * k;
    },
    setAsh(k, settle) {
      ashSettle = settle;
      ash.visible = k > 0.001;
      ashMat.opacity = 0.5 * k;
      const d = THREE.MathUtils.smoothstep(settle, 0.25, 1);
      dust.visible = d > 0.001;
      dustMat.opacity = 0.5 * d;
      dust8.seal(d);
    },
    shed() {
      shedT = 0;
      fall.visible = puff.visible = true;
    },
    update(dt, t) {
      dust8.tick(dt);
      dome.update(t);
      shaft.uni.uT.value = up.uni.uT.value = t;
      if (beamK > 0.001) {
        // 终章：光从南面高处落下来，正落在匣顶的镜子上
        resting = null;
        restK = 0;
        aim([beamAt.x, beamAt.y, beamAt.z], 4.6, moonDir(0), 30 * beamK * (0.25 + 0.75 * beamHaze) * (1 - 0.6 * waned), 0.7 * (1 - 0.72 * waned), 0.24 * beamK * beamHaze * (1 - 0.5 * waned));
        setWindowMoon(-52);
      } else {
        // 换一处：先收掉，再在新的地方亮起来
        if (want !== resting) {
          restK = Math.max(0, restK - dt / 0.25);
          if (restK === 0) resting = want;
        } else if (want) restK = Math.min(1, restK + dt / 0.6);
        const o = resting && REST[resting];
        if (o) {
          const d = moonDir(o.H);
          const k = restK * restK * (3 - 2 * restK);
          // 点灯以后光路收掉，让给烛
          aim(o.at, o.r, d, 26 * k * o.k * restDim * (1 + 0.9 * (1 - d[1])), o.r * 0.66, restDim < 1 ? 0 : 0.085 * k);
          setWindowMoon(o.H);
        } else if (moon.intensity) aim([0, 0, 0], 1, [0, 1, 0], 0, 1, 0);
      }
      motes.tick(dust8.age(), moon.intensity > 0 ? 3.2 * air : 0);
      if (fall.visible) {
        shedT += dt;
        let alive = false;
        for (let i = 0; i < SN; i++) {
          const [x, z, late, out, fast] = shedAt.subarray(i * 5, i * 5 + 5);
          const a = shedT - 0.3 - late * 3.4;
          // 匣底眼下多高，灰就从多高落
          const from = ctx.box.position.y + 0.28;
          const y = a <= 0 ? -20 : Math.max(0.03, from - fast * a * a * 0.9);
          if (a < 4) alive = true;
          const k = a <= 0 ? 0 : 1 + out * Math.min(1, a * 0.5);
          shedPos[i * 3] = x * k + 0.03 * Math.sin(t * 2 + i);
          shedPos[i * 3 + 1] = a > 4 ? -20 : y;
          shedPos[i * 3 + 2] = z * k + 0.03 * Math.cos(t * 1.7 + i);
        }
        for (let i = 0; i < PN; i++) {
          const [x, z, late, fast] = puffAt.subarray(i * 4, i * 4 + 4);
          const a = Math.max(0, shedT - 0.5 - late * 2.6);
          const k = 1 + 0.42 * fast * (1 - Math.exp(-a * 0.9));
          puffPos.set([x * k, a > 0 ? 0.12 + 0.2 * fast * (1 - Math.exp(-a * 0.6)) : -20, z * k], i * 3);
        }
        puffGeo.attributes.position.needsUpdate = true;
        puffMat.opacity = 0.15 * THREE.MathUtils.smoothstep(shedT, 0.4, 2) * (1 - THREE.MathUtils.smoothstep(shedT, 3.4, 7));
        shedMat.opacity = 0.75 * (1 - THREE.MathUtils.smoothstep(shedT, 4, 7));
        shedGeo.attributes.position.needsUpdate = true;
        if (!alive) fall.visible = puff.visible = false;
      }
      if (!ash.visible) return;
      for (let i = 0; i < AN; i++) {
        const sd = ashSeed[i];
        let x = ashHome[i * 3] + Math.sin(t * 0.21 + sd) * 0.6;
        let y = ashHome[i * 3 + 1] + Math.sin(t * 0.17 + sd * 1.3) * 0.35;
        let z = ashHome[i * 3 + 2] + Math.cos(t * 0.19 + sd * 0.7) * 0.6;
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
