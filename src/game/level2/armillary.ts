import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { buildJadeDisc } from '../items';
import { box, canvasTex, FONT_SEAL, fretCanvas, inlay, lathe, shadowed } from '../mats';

/**
 * 案旁高几上的浑仪。结构照着传世浑仪简化：
 *   水趺（十字底座，带水槽与四根螺柱）→ 四根云龙柱 → 六合仪（地平环 + 子午双环，固定）
 *   → 极轴上套着三辰仪（节气环、时辰环）→ 最里面是四游仪（璇玑）与玉衡（窥管）。
 * 本文件只管造型和「把某个量摆到某个值」；谁能动、何时动，在 level2.ts。
 *
 * 局部坐标：+Y 朝上，-Z 是仪器的「北」（北辰的方位）。这个世界里东在 -X、西在 +X（跟着匣子的青龙/白虎走）。
 */

export const ARM_POS = new THREE.Vector3(-19.5, 0, -2);
/** 球心离几面的高度 */
export const CY = 3.2;
const R_MERID = 2.3;
/** 四根螺柱的顺序：子（北）、酉、午（南）、卯——俯视顺时针 */
export const SCREW_NAME = ['子', '酉', '午', '卯'];
export const SCREW_DIR: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const ARM_LEN = 2.45;

/** 金针在极轴架里的方位角（自局部 +Z 起，向 +X 偏） */
export const POINTER_AT = Math.PI / 6;

export const JIEQI = ['冬至', '小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪'];
export const SHICHEN = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

/** 平环：躺在 XY 平面里、法线朝 Z 的扁环 */
function band(rIn: number, rOut: number, thick: number, mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const h = new THREE.Path();
  h.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 96 });
  g.translate(0, 0, -thick / 2);
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 2.4 + 0.5, uv.getY(k) / 2.4 + 0.5);
  return shadowed(new THREE.Mesh(g, mat));
}

/**
 * 绕圈排字的透明画布，覆盖 [-S, S]²。字头朝外。
 * 画布上方 = 贴图上方；角度 a 从贴图「下方」起顺着贴图逆时针量（配合环面朝 +Y 的摆法）。
 */
function ringCanvas(S: number, r: number, labels: string[], px: number, opts: { ticks?: [number, number, number]; color?: string; along?: boolean } = {}): HTMLCanvasElement {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const U = N / (2 * S);
  g.translate(N / 2, N / 2);
  g.fillStyle = g.strokeStyle = opts.color ?? '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${px}px ${FONT_SEAL}`;
  const n = labels.length;
  labels.forEach((t, i) => {
    if (!t) return;
    const a = (i / n) * Math.PI * 2;
    g.save();
    // 贴图下方 = 画布 +y。a=0 落在正下方，字头朝外（朝下）
    g.rotate(-a);
    g.translate(0, r * U);
    g.rotate(Math.PI);
    // along：几个字沿着环横排（窄环上两个字竖着排会挤出环面）
    if (opts.along) g.fillText(t, 0, 0);
    else [...t].forEach((ch, k) => g.fillText(ch, 0, (k - (t.length - 1) / 2) * px * -1.02));
    g.restore();
  });
  if (opts.ticks) {
    const [count, r0, r1] = opts.ticks;
    g.lineWidth = 2.5;
    for (let i = 0; i < count; i++) {
      // 刻线落在两个字之间
      const a = ((i + 0.5) / count) * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.sin(a) * r0 * U, Math.cos(a) * r0 * U);
      g.lineTo(Math.sin(a) * r1 * U, Math.cos(a) * r1 * U);
      g.stroke();
    }
  }
  return c;
}

/** 把一张 [-S,S]² 的画布平铺在朝 +Y 的面上 */
function flatDecal(c: HTMLCanvasElement, S: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * S, 2 * S), mat);
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** glow：字自己微微发亮，不靠反光也读得清（要人读的刻度用） */
function goldInlay(c: HTMLCanvasElement, glow = 0): THREE.MeshStandardMaterial {
  const map = canvasTex(c);
  const m = new THREE.MeshStandardMaterial({ map, color: 0xf0c874, metalness: 1, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  if (glow) {
    m.emissive = new THREE.Color(0xf2c56c);
    m.emissiveMap = map;
    m.emissiveIntensity = glow;
  }
  return m;
}

/** 沿曲线扫出一条粗细会变的圆管（龙身）。u 绕身一周，v 从尾到头 */
function sweep(curve: THREE.Curve<THREE.Vector3>, segs: number, radial: number, radius: (t: number) => number): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const P = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = radius(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const cx = Math.cos(a);
      const sx = Math.sin(a);
      const dx = N.x * cx + B.x * sx;
      const dy = N.y * cx + B.y * sx;
      const dz = N.z * cx + B.z * sx;
      pos.push(P.x + dx * r, P.y + dy * r, P.z + dz * r);
      nor.push(dx, dy, dz);
      uv.push(j / radial, t);
      if (i < segs && j < radial) {
        const p0 = i * (radial + 1) + j;
        const p1 = p0 + radial + 1;
        idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** 鳞：一排压一排的半圆瓦，亮处是鳞尖。当凹凸贴图用 */
function scaleTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a3a3a';
  g.fillRect(0, 0, W, H);
  const cols = 8;
  const rows = 8;
  const sw = W / cols;
  const sh = H / rows;
  // 画布上方 = 靠头的一端；从头往尾画，后画的压住先画的，鳞尖朝尾
  for (let j = -1; j <= rows; j++) {
    for (let i = -1; i <= cols; i++) {
      const cx = (i + (j % 2 ? 0.5 : 0)) * sw + sw / 2;
      const cy = j * sh;
      const gr = g.createRadialGradient(cx, cy + sh * 0.2, sw * 0.08, cx, cy + sh * 0.35, sw * 0.78);
      gr.addColorStop(0, '#9a9a9a');
      gr.addColorStop(0.75, '#e6e6e6');
      gr.addColorStop(0.92, '#ffffff');
      gr.addColorStop(1, '#1c1c1c');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(cx, cy + sh * 0.35, sw * 0.62, sh * 1.05, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 15);
  return t;
}

/** 龙首：朝 +X，头顶平着好托环 */
function dragonHead(skin: THREE.Material, gold: THREE.Material, at: THREE.Vector3): THREE.Group {
  const h = new THREE.Group();
  h.position.copy(at);
  const blob = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, mat = skin) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    h.add(m);
    return m;
  };
  blob(0.17, 1.15, 0.86, 0.95, 0, 0, 0); // 颅
  blob(0.12, 1.5, 0.72, 0.85, 0.24, -0.03, 0); // 吻
  blob(0.035, 1, 1, 1, 0.4, 0.025, 0.045); // 鼻
  blob(0.035, 1, 1, 1, 0.4, 0.025, -0.045);
  const jaw = blob(0.1, 1.6, 0.36, 0.8, 0.2, -0.13, 0); // 下颌，微张
  jaw.rotation.z = -0.22;
  for (const s of [-1, 1]) {
    blob(0.036, 1, 1, 1, 0.1, 0.075, s * 0.125, gold); // 目
    blob(0.05, 1.5, 0.5, 0.7, 0.08, 0.125, s * 0.11); // 眉棱
    // 角：贴着环底向后伸
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.42, 8), gold);
    horn.position.set(-0.2, 0.1, s * 0.1);
    horn.rotation.set(s * -0.25, 0, 1.45);
    h.add(horn);
    const tine = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.16, 6), gold);
    tine.position.set(-0.22, 0.06, s * 0.17);
    tine.rotation.set(s * -1.0, 0, 1.2);
    h.add(tine);
    // 须：从吻边飘出去的一缕
    const whisker = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([new THREE.Vector3(0.36, -0.03, s * 0.08), new THREE.Vector3(0.5, -0.02, s * 0.17), new THREE.Vector3(0.52, -0.14, s * 0.26), new THREE.Vector3(0.42, -0.24, s * 0.3)]),
        16,
        0.012,
        6,
      ),
      gold,
    );
    h.add(whisker);
    // 牙
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 6), gold);
    fang.position.set(0.33, -0.085, s * 0.06);
    fang.rotation.z = Math.PI;
    h.add(fang);
  }
  // 鬃：脑后一排
  for (let k = 0; k < 4; k++) {
    const mane = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 4), gold);
    mane.scale.set(1, 1, 0.3);
    mane.position.set(-0.16 - k * 0.035, -0.02 - k * 0.075, 0);
    mane.rotation.z = 1.9 + k * 0.12;
    h.add(mane);
  }
  return shadowed(h);
}

export interface Armillary {
  root: THREE.Group;
  /** 球心（世界坐标） */
  centre: THREE.Vector3;
  /** 仪器的「北」在世界里的偏航，用来摆机位 */
  yaw: number;
  screws: THREE.Group[];
  floats: THREE.Mesh[];
  drawer: THREE.Group;
  drawerBay: THREE.Group;
  eye: THREE.Object3D;
  coreZone: THREE.Mesh;
  dateRing: THREE.Group;
  hourRing: THREE.Group;
  jade: THREE.Object3D;
  base: THREE.Group;
  /** 四游仪（璇玑）整组、赤纬架（玉衡装在它上面，局部 +Y 就是衡所指）、玉衡、极轴架 */
  core: THREE.Group;
  dec: THREE.Group;
  tube: THREE.Group;
  axis: THREE.Group;
  tubeMat: THREE.MeshPhysicalMaterial;
  /** 四根螺柱的高度（0..6）→ 螺柱、浮标、水面、整体的歪斜 */
  /** rot：四个旋钮此刻的转角（拧到一半时带着余量）；不给就按格数摆 */
  setLevel(h: number[], wet: number, rot?: number[]): void;
  /** 罩住节气环、时辰环的一圈（当「凑近定时」的点击区） */
  timeZone: THREE.Mesh;
  /** 极轴出地的角度（弧度） */
  setPolar(phi: number): void;
  setDate(angle: number): void;
  setHour(angle: number): void;
  /** 四游仪：绕极轴的转角 alpha、玉衡离赤道的角度 delta */
  setAim(alpha: number, delta: number): void;
  showCore(on: boolean): void;
  showTube(on: boolean): void;
  setDrawer(k: number): void;
  /** 玉衡所指的方向（世界坐标，单位向量） */
  tubeDir(out: THREE.Vector3): THREE.Vector3;
  axisDir(out: THREE.Vector3): THREE.Vector3;
}

export function buildArmillary(ctx: Ctx, northYaw: number): Armillary {
  // 细环、细杆到处是弧面，哪儿都接得住灯：比匣子上的铜件再哑一些，否则满眼高光
  const bronze = ctx.mats.bronze.clone();
  bronze.roughness = 0.52;
  bronze.color = new THREE.Color(1.22, 1.03, 0.78);
  const gold = ctx.mats.gold.clone();
  gold.roughness = 0.4;
  const mats = { ...ctx.mats, bronze, gold };
  /** 时辰环：鎏金，和外面那道青铜的节气环一眼分得开 */
  const gilt = new THREE.MeshStandardMaterial({ map: bronze.map, color: new THREE.Color(1.5, 1.12, 0.52), metalness: 1, roughness: 0.46 });
  const root = new THREE.Group();
  root.position.copy(ARM_POS);
  root.rotation.y = northYaw;
  ctx.stage.scene.add(root);

  // ---------- 高几 ----------
  const TABLE = 6.6;
  const slab = box(TABLE, 0.3, TABLE, mats.woodDark, 0.04);
  slab.position.y = -0.15;
  root.add(slab);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = box(0.42, 9.2, 0.42, mats.woodDark, 0.03);
      leg.position.set(sx * (TABLE / 2 - 0.34), -4.9, sz * (TABLE / 2 - 0.34));
      root.add(leg);
    }
  // 牙板（南面留出暗屉的口）
  const apron = (w: number, x: number, z: number, ry: number) => {
    const a = box(w, 0.62, 0.14, mats.wood, 0.02);
    a.position.set(x, -0.61, z);
    a.rotation.y = ry;
    root.add(a);
  };
  const AZ = TABLE / 2 - 0.34;
  apron(TABLE - 1.1, 0, -AZ, 0);
  apron(TABLE - 1.1, -AZ, 0, Math.PI / 2);
  apron(TABLE - 1.1, AZ, 0, Math.PI / 2);
  const DW = 2.3;
  for (const sx of [-1, 1]) apron((TABLE - 1.1 - DW) / 2, sx * (DW / 2 + (TABLE - 1.1 - DW) / 4), AZ, 0);

  // 暗屉
  const drawerBay = new THREE.Group();
  drawerBay.position.set(0, -0.61, AZ);
  root.add(drawerBay);
  const drawer = new THREE.Group();
  drawerBay.add(drawer);
  const dFront = box(DW - 0.04, 0.58, 0.12, mats.wood, 0.02);
  const dFret = inlay(fretCanvas(DW - 0.2, 0.44), DW - 0.2, 0.44);
  dFret.position.z = 0.062;
  drawer.add(dFret);
  drawer.add(dFront);
  const dPull = lathe(
    [
      [0, 0],
      [0.1, 0],
      [0.12, 0.04],
      [0.06, 0.09],
      [0, 0.1],
    ],
    mats.gold,
    24,
  );
  dPull.position.z = 0.06;
  drawer.add(dPull);
  const dFloor = box(DW - 0.2, 0.05, 1.7, mats.woodDark);
  dFloor.position.set(0, -0.24, -0.9);
  drawer.add(dFloor);
  const dFelt = box(DW - 0.3, 0.02, 1.6, mats.felt);
  dFelt.position.set(0, -0.2, -0.9);
  drawer.add(dFelt);
  for (const sx of [-1, 1]) {
    const side = box(0.06, 0.4, 1.7, mats.woodDark);
    side.position.set(sx * (DW / 2 - 0.1), -0.06, -0.9);
    drawer.add(side);
  }

  // ---------- 水趺 ----------
  const base = new THREE.Group();
  root.add(base);
  const BH = 0.34;
  const beamNS = box(0.9, BH, 5.4, mats.bronze, 0.04);
  beamNS.position.y = BH / 2;
  const beamEW = box(5.4, BH, 0.9, mats.bronze, 0.04);
  beamEW.position.y = BH / 2;
  base.add(beamNS, beamEW);
  const boss = lathe(
    [
      [0, 0],
      [0.78, 0],
      [0.78, 0.06],
      [0.7, 0.12],
      [0.62, 0.12],
      [0.62, 0.02],
      [0.3, 0.02],
      [0.3, 0.2],
      [0, 0.2],
    ],
    mats.bronze,
    48,
  );
  boss.rotation.x = -Math.PI / 2;
  boss.position.y = BH;
  base.add(boss);
  // 水槽：槽底是暗的，两侧起棱
  const chanMat = new THREE.MeshStandardMaterial({ color: 0x0b0d0e, roughness: 0.9, metalness: 0.2 });
  // 水面不能太镜：顶灯的镜面反射一进泛光就是一团白，正好盖住浮标
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x1c3a40, roughness: 0.2, metalness: 0, specularIntensity: 0.35, transparent: true, opacity: 0, clearcoat: 0.25, clearcoatRoughness: 0.2 });
  const waters: THREE.Mesh[] = [];
  // 「注水取平」竖排一行，字头朝中柱（从外往里看是正的）
  const mottoCanvas = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 1024;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `190px ${FONT_SEAL}`;
    [...'注水取平'].forEach((ch, k) => g.fillText(ch, 128, 128 + k * 256));
    return c;
  })();
  const mottoMat = goldInlay(mottoCanvas);
  // 金线画在槽的外半段：浮标来回都在龙身遮不到的地方
  const MARK_Z = 0.3;
  const DRY_Z = [0.3, -0.24, 0.2, -0.3];
  const channel = (alongZ: boolean, sign: number) => {
    const g = new THREE.Group();
    const len = 1.62;
    const bed = box(0.26, 0.02, len, chanMat);
    bed.position.y = BH + 0.004;
    g.add(bed);
    for (const s of [-1, 1]) {
      const rail = box(0.045, 0.06, len + 0.05, mats.gold);
      rail.position.set(s * 0.155, BH + 0.03, 0);
      g.add(rail);
    }
    const cap = box(0.36, 0.06, 0.045, mats.gold);
    cap.position.set(0, BH + 0.03, len / 2 + 0.02);
    g.add(cap);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.26, len), waterMat);
    w.rotation.x = -Math.PI / 2;
    w.position.y = BH + 0.03;
    g.add(w);
    waters.push(w);
    // 槽中央的刻线：浮标停在它上面时亮起来
    const markMat = mats.gold.clone();
    markMat.emissive = new THREE.Color(0xffc45a);
    markMat.emissiveIntensity = 0;
    const mark = box(0.4, 0.014, 0.03, markMat);
    mark.position.set(0, BH + 0.064, MARK_Z);
    g.add(mark);
    g.userData.markMat = markMat;
    // 槽沿的铭文：这座仪器自己说它要什么
    const motto = flatDecal(mottoCanvas, 0.42, mottoMat);
    motto.scale.x = 0.25;
    motto.position.set(0.315, BH + 0.003, 0);
    g.add(motto);
    g.position.set(alongZ ? 0 : sign * 1.5, 0, alongZ ? sign * 1.5 : 0);
    // 槽的局部 +Z 一律朝外：浮标往高的一头跑，就是往 +Z 跑
    if (!alongZ) g.rotation.y = (sign * Math.PI) / 2;
    else if (sign < 0) g.rotation.y = Math.PI;
    base.add(g);
    return g;
  };
  // 顺序与螺柱一致：子、酉、午、卯
  const chans = SCREW_DIR.map(([dx, dz]) => channel(dx === 0, dx === 0 ? dz : dx));
  // 中池（绕着中柱的一圈）
  const pool = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.62, 48), waterMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = BH + 0.06;
  base.add(pool);
  waters.push(pool);
  // 浮标：朱漆小球，带一根金针
  const floatMat = new THREE.MeshPhysicalMaterial({ color: 0xa3211a, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 });
  const floats: THREE.Mesh[] = [];
  for (const ch of chans) {
    const f = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), floatMat));
    f.scale.y = 0.7;
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.16, 8), mats.gold);
    pin.position.y = 0.13;
    f.add(pin);
    f.position.y = BH + 0.05;
    ch.add(f);
    floats.push(f);
  }
  // 中柱上的水线刻环
  const waterMark = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.012, 8, 48), mats.gold);
  waterMark.rotation.x = Math.PI / 2;
  base.add(waterMark);

  // 螺柱
  const screws: THREE.Group[] = [];
  SCREW_DIR.forEach(([dx, dz]) => {
    const g = new THREE.Group();
    g.position.set(dx * ARM_LEN, BH, dz * ARM_LEN);
    const knob = new THREE.Group();
    // 丝杆挂在旋钮底下，跟着它升降：旋钮永远是最高的那一截，手绕着转的圆心就是眼睛看到的圆心
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 16), mats.iron);
    post.position.y = -0.38;
    knob.add(shadowed(post));
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.16, 8), mats.gold);
    knob.add(shadowed(body));
    for (let i = 0; i < 4; i++) {
      const lug = box(0.1, 0.1, 0.1, mats.bronze, 0.02);
      const a = (i / 4) * Math.PI * 2;
      lug.position.set(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25);
      lug.rotation.y = -a;
      knob.add(lug);
    }
    // 横把：一根穿过钮顶的短杆，两头带珠。一眼看得出这东西是「拧」的，转了多少也看得出
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.84, 10), mats.iron);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 0.12;
    knob.add(shadowed(bar));
    for (const sx of [-1, 1]) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), mats.gold);
      ball.position.set(sx * 0.42, 0.12, 0);
      knob.add(ball);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), mats.gold);
    hub.scale.y = 0.6;
    hub.position.y = 0.13;
    knob.add(hub);
    knob.position.y = 0.16;
    g.add(knob);
    g.userData.knob = knob;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.0, 12), new THREE.MeshBasicMaterial({ visible: false }));
    grip.position.y = 0.2;
    g.add(grip);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 16), mats.bronzeDark);
    foot.position.y = -BH + 0.02;
    g.add(foot);
    base.add(g);
    screws.push(g);
  });

  // ---------- 歪斜的支点：水趺之上的一切 ----------
  const tiltG = new THREE.Group();
  tiltG.position.y = BH;
  root.add(tiltG);

  // 中柱（鳌云柱）
  const column = lathe(
    [
      [0, 0],
      [0.3, 0],
      [0.26, 0.1],
      [0.16, 0.22],
      [0.14, 0.42],
      [0.22, 0.5],
      [0.3, 0.56],
      [0.22, 0.62],
      [0, 0.64],
    ],
    mats.bronze,
    32,
  );
  column.rotation.x = -Math.PI / 2;
  tiltG.add(column);

  // 四条云龙：尾巴盘在十字臂上，身子拧着往上，头顶着地平环、嘴探出环外
  const dragonMat = bronze.clone();
  dragonMat.map = bronze.map!.clone();
  dragonMat.map.repeat.set(1, 4);
  dragonMat.map.needsUpdate = true;
  dragonMat.bumpMap = scaleTexture();
  dragonMat.bumpScale = 1.6;
  dragonMat.roughness = 0.46;
  const RING_Y = CY - BH - 0.05; // 地平环的底面
  const UP = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const g = new THREE.Group();
    g.rotation.y = -a;
    const flip = i % 2 ? -1 : 1; // 相邻两条朝相反的方向拧
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.82, 0.12, -0.2 * flip),
      new THREE.Vector3(1.12, 0.07, 0.16 * flip),
      new THREE.Vector3(1.5, 0.42, 0.34 * flip),
      new THREE.Vector3(1.3, 1.02, -0.3 * flip),
      new THREE.Vector3(1.72, 1.62, 0.26 * flip),
      new THREE.Vector3(2.04, 2.16, -0.1 * flip),
      new THREE.Vector3(2.14, RING_Y - 0.22, 0),
    ]);
    const radius = (t: number) => 0.045 + 0.095 * THREE.MathUtils.smoothstep(t, 0, 0.3) - 0.02 * THREE.MathUtils.smoothstep(t, 0.75, 1);
    g.add(shadowed(new THREE.Mesh(sweep(curve, 96, 14, radius), dragonMat)));
    // 背鳍：沿着脊背密密的一排小齿，往尾巴那边倒，两头收小
    const P = new THREE.Vector3();
    const T = new THREE.Vector3();
    const O = new THREE.Vector3();
    const FINS = 34;
    for (let k = 0; k < FINS; k++) {
      const t = 0.06 + (k / (FINS - 1)) * 0.86;
      curve.getPointAt(t, P);
      curve.getTangentAt(t, T);
      O.set(P.x, 0, P.z).normalize().multiplyScalar(0.75).add(UP.clone().multiplyScalar(0.5));
      O.addScaledVector(T, -O.dot(T)).normalize();
      const out = O.clone();
      O.addScaledVector(T, -0.55).normalize();
      const size = 0.55 + 0.45 * Math.sin(Math.PI * (k / (FINS - 1)));
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), mats.gold);
      fin.quaternion.setFromUnitVectors(UP, O);
      // 鳍面顺着身子：把鳍的扁面转到与切线共面
      const tl = T.clone().applyQuaternion(fin.quaternion.clone().invert());
      fin.rotateY(-Math.atan2(tl.z, tl.x));
      fin.scale.set(size, size, 0.28 * size);
      fin.position.copy(P).addScaledVector(out, radius(t) + 0.03 * size);
      g.add(fin);
    }
    // 一对前肢：从身侧探出去，爪张着
    const legAt = curve.getPointAt(0.58, new THREE.Vector3());
    for (const sz of [-1, 1]) {
      const leg = new THREE.CatmullRomCurve3([
        legAt.clone(),
        legAt.clone().add(new THREE.Vector3(0.05, 0.05, sz * 0.2)),
        legAt.clone().add(new THREE.Vector3(0.17, -0.02, sz * 0.27)),
        legAt.clone().add(new THREE.Vector3(0.27, -0.1, sz * 0.25)),
      ]);
      const limb = new THREE.Mesh(sweep(leg, 20, 8, (t) => 0.062 - 0.024 * t), dragonMat);
      g.add(shadowed(limb));
      const wrist = leg.getPointAt(1);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), dragonMat);
      paw.position.copy(wrist);
      paw.scale.set(1.2, 0.8, 1.1);
      g.add(paw);
      for (let c = 0; c < 4; c++) {
        // 三趾朝前张开，一趾在后
        const back = c === 3;
        const dir = back ? new THREE.Vector3(-0.5, -0.8, 0) : new THREE.Vector3(0.75, -0.6, (c - 1) * 0.5);
        dir.normalize();
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.1, 6), mats.gold);
        claw.quaternion.setFromUnitVectors(UP, dir);
        claw.position.copy(wrist).addScaledVector(dir, 0.085);
        g.add(claw);
      }
    }
    g.add(dragonHead(dragonMat, mats.gold, new THREE.Vector3(2.2, RING_Y - 0.17, 0)));
    // 尾梢压着一朵云
    const cloud = lathe(
      [
        [0, 0],
        [0.3, 0],
        [0.33, 0.04],
        [0.24, 0.09],
        [0.12, 0.11],
        [0, 0.11],
      ],
      mats.bronzeDark,
      24,
    );
    cloud.rotation.x = -Math.PI / 2;
    cloud.position.set(0.98, 0, 0);
    cloud.scale.set(1.25, 1, 1);
    g.add(cloud);
    tiltG.add(g);
  }

  // ---------- 六合仪 ----------
  const sphere = new THREE.Group();
  sphere.position.y = CY - BH;
  tiltG.add(sphere);
  const horizon = band(2.08, 2.44, 0.1, mats.bronze);
  horizon.rotation.x = Math.PI / 2;
  sphere.add(horizon);
  // 地平环上的十二支
  const dirs = ['午', '未', '申', '酉', '戌', '亥', '子', '丑', '寅', '卯', '辰', '巳'];
  const hzC = ringCanvas(2.6, 2.26, dirs, 76, { ticks: [24, 2.11, 2.16] });
  const hz = flatDecal(hzC, 2.6, goldInlay(hzC));
  hz.position.y = 0.068;
  sphere.add(hz);
  for (const sx of [-1, 1]) {
    const m = band(2.14, R_MERID + 0.02, 0.055, mats.bronze);
    m.rotation.y = Math.PI / 2;
    m.position.x = sx * 0.075;
    sphere.add(m);
  }
  // 卯酉环（细一些，只为把球形撑起来）
  const pv = band(2.2, 2.3, 0.05, mats.bronzeDark);
  sphere.add(pv);

  // ---------- 极轴及其上的各环 ----------
  const axisG = new THREE.Group();
  sphere.add(axisG);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.36, 12), mats.bronzeDark);
  axisG.add(shadowed(rod));
  for (const sy of [-1, 1]) {
    const piv = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), mats.gold);
    piv.position.y = sy * 2.2;
    axisG.add(piv);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.34, 12), mats.bronze);
    collar.rotation.z = Math.PI / 2;
    collar.position.y = sy * 2.2;
    axisG.add(collar);
  }

  const S = 2.1;
  const lensDecal = (c: HTMLCanvasElement, y: number, parent: THREE.Object3D) => {
    const m = flatDecal(c, S, ctx.lens.glowMat(canvasTex(c), 0x8fe9ff, 2.0));
    m.position.y = y;
    parent.add(m);
    ctx.lens.add(m);
  };

  // 节气环：赤道面里一道宽环，外带一道斜出的黄道环和一道二分环
  const dateRing = new THREE.Group();
  axisG.add(dateRing);
  const dBand = band(1.78, 2.0, 0.07, mats.bronze);
  dBand.rotation.x = Math.PI / 2;
  dateRing.add(dBand);
  // 黄道环：冬至点在赤道以南。这一头压在环面底下，正对着两环看时，「冬至」前后的字不会被它盖住；
  // 收细一点，另外半圈压着字的地方也还读得出
  const ecl = band(1.85, 1.93, 0.04, mats.bronzeDark);
  ecl.rotation.x = Math.PI / 2 + 0.41;
  dateRing.add(ecl);
  // 二分环：过两极与春分、秋分，正好在黄道与赤道相交的地方把三道环铆在一起。
  // （不用二至环：它从「冬至」那一格正上方跨过去，对好的时候恰恰挡住金针框）
  const colure = band(1.83, 1.95, 0.045, mats.bronzeDark);
  dateRing.add(colure);
  const dC = ringCanvas(S, 1.89, [], 10, { ticks: [24, 1.81, 1.97] });
  const dTicks = flatDecal(dC, S, goldInlay(dC));
  dTicks.position.y = 0.05;
  dateRing.add(dTicks);
  const jq = ringCanvas(S, 1.89, JIEQI, 40, { along: true });
  const jqGold = flatDecal(jq, S, goldInlay(jq, 0.7));
  jqGold.position.y = 0.056;
  dateRing.add(jqGold);
  const jqM = flatDecal(jq, S, ctx.lens.glowMat(canvasTex(jq), 0x8fe9ff, 2.0));
  jqM.position.y = 0.062;
  dateRing.add(jqM);
  ctx.lens.add(jqM);

  // 时辰环
  const hourRing = new THREE.Group();
  axisG.add(hourRing);
  const hBand = band(1.5, 1.74, 0.07, gilt);
  hBand.rotation.x = Math.PI / 2;
  hourRing.add(hBand);
  const hC = ringCanvas(S, 1.62, [], 10, { ticks: [12, 1.52, 1.72] });
  const hTicks = flatDecal(hC, S, goldInlay(hC));
  hTicks.position.y = 0.05;
  hourRing.add(hTicks);
  const sc = ringCanvas(S, 1.62, SHICHEN, 84);
  const scGold = flatDecal(sc, S, goldInlay(sc, 0.7));
  scGold.position.y = 0.056;
  hourRing.add(scGold);
  lensDecal(sc, 0.062, hourRing);
  // 两道环各套一圈看不见的粗环，好抓
  for (const [ring, r] of [
    [dateRing, 1.89],
    [hourRing, 1.62],
  ] as [THREE.Group, number][]) {
    const grip = new THREE.Mesh(new THREE.TorusGeometry(r, 0.16, 8, 48), new THREE.MeshBasicMaterial({ visible: false }));
    grip.rotation.x = Math.PI / 2;
    ring.add(grip);
  }

  // 金针：跨在两道环上的指标。它不在子午圈里——那儿正好被子午双环挡住——
  // 而是偏开 POINTER_AT，由一段细弧连回子午环。
  // 要一眼找得到：一副框住两环各一格的金框，框外一枚朝里指的针、针尾一粒朱砂；全都微微自发光
  const pointer = new THREE.Group();
  const needleMat = mats.gold.clone();
  needleMat.emissive = new THREE.Color(0xffb44a);
  needleMat.emissiveIntensity = 0.6;
  const PY = 0.105;
  for (const sx of [-1, 1]) {
    const rail = box(0.024, 0.03, 0.62, needleMat);
    rail.position.set(sx * 0.225, PY, 1.75);
    pointer.add(rail);
  }
  for (const z of [1.45, 1.76, 2.05]) {
    const capBar = box(0.474, 0.03, 0.024, needleMat);
    capBar.position.set(0, PY, z);
    pointer.add(capBar);
  }
  const needle = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.4, 4), needleMat);
  needle.scale.z = 0.4;
  needle.rotation.x = -Math.PI / 2;
  needle.position.set(0, PY, 2.28);
  pointer.add(shadowed(needle));
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0xc02a1e, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0x7a1208, emissiveIntensity: 0.8 }));
  bead.position.set(0, PY, 2.52);
  pointer.add(bead);
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 4), needleMat);
  inner.scale.z = 0.4;
  inner.rotation.x = Math.PI / 2;
  inner.position.set(0, PY, 1.33);
  pointer.add(inner);
  pointer.rotation.y = POINTER_AT;
  axisG.add(pointer);
  {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * POINTER_AT;
      pts.push(new THREE.Vector3(Math.sin(a) * 2.07, 0.15, Math.cos(a) * 2.07));
    }
    axisG.add(shadowed(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.022, 8), mats.gold)));
    const post = box(0.05, 0.22, 0.05, mats.gold);
    post.position.set(0, 0.06, 2.07);
    axisG.add(post);
    const post2 = box(0.04, 0.1, 0.04, mats.gold);
    post2.position.set(Math.sin(POINTER_AT) * 2.07, 0.13, Math.cos(POINTER_AT) * 2.07);
    axisG.add(post2);
  }
  // 从球体那边点两道环，就凑到「定时」的机位去：一圈看不见的扁环
  // （连金针和针尾的朱砂珠也罩进去：那是最招眼的地方，人多半先点它）
  const timeZone = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.62, 8, 40), new THREE.MeshBasicMaterial());
  timeZone.rotation.x = Math.PI / 2;
  timeZone.scale.z = 0.35;
  axisG.add(timeZone);

  // ---------- 四游仪（璇玑）+ 玉衡 ----------
  const four = new THREE.Group();
  four.visible = false;
  axisG.add(four);
  const ringA = band(1.24, 1.36, 0.07, mats.bronze);
  four.add(ringA);
  const ringB = band(1.14, 1.24, 0.055, mats.bronze);
  ringB.rotation.y = Math.PI / 2;
  four.add(ringB);
  const decG = new THREE.Group();
  four.add(decG);
  const ringC = band(0.64, 0.74, 0.05, gilt);
  decG.add(ringC);
  const jade = buildJadeDisc(mats);
  jade.rotation.x = -Math.PI / 2;
  jade.scale.setScalar(1.25);
  decG.add(jade);
  for (const sx of [-1, 1]) {
    const gimbal = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8), mats.gold);
    gimbal.rotation.x = Math.PI / 2;
    gimbal.position.set(0, 0, sx * 0.94);
    decG.add(gimbal);
  }
  const tube = new THREE.Group();
  tube.visible = false;
  decG.add(tube);
  const TL = 2.9;
  const tubeMat = mats.jadeTube.clone();
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, TL, 8, 1, true), tubeMat);
  tube.add(shadowed(barrel));
  for (const sy of [-1, 1]) {
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 8, 1, true), mats.gold);
    ferrule.position.y = sy * (TL / 2 - 0.07);
    tube.add(ferrule);
  }
  // 目端：一只小小的金盏，镜子正好能扣上去
  const eye = lathe(
    [
      [0.08, 0],
      [0.2, 0.05],
      [0.22, 0.09],
      [0.19, 0.09],
      [0.09, 0.04],
    ],
    mats.gold,
    28,
  );
  eye.rotation.x = Math.PI / 2;
  eye.position.y = -TL / 2;
  tube.add(eye);
  const eyeGrip = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  eyeGrip.position.y = -TL / 2;
  tube.add(eyeGrip);

  // 点球心用的隐形靶
  const coreZone = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
  axisG.add(coreZone);

  root.updateWorldMatrix(true, true);
  const centre = sphere.getWorldPosition(new THREE.Vector3());

  const arm: Armillary = {
    root,
    centre,
    yaw: northYaw,
    screws,
    floats,
    drawer,
    drawerBay,
    eye,
    coreZone,
    timeZone,
    dateRing,
    hourRing,
    jade,
    base,
    core: four,
    dec: decG,
    tube,
    axis: axisG,
    tubeMat,
    setLevel(h, wet, rot) {
      screws.forEach((s, i) => {
        (s.userData.knob as THREE.Group).position.y = 0.1 + h[i] * 0.045;
        (s.userData.knob as THREE.Group).rotation.y = rot ? rot[i] : h[i] * (Math.PI / 2);
      });
      const ns = h[0] - h[2];
      const ew = h[1] - h[3];
      tiltG.rotation.x = ns * 0.016;
      tiltG.rotation.z = ew * 0.016;
      // 四槽各一枚浮标，像水准泡：自己这一头高就往槽头跑，对面高就往中柱退；没有水就沉在槽底
      const off = [ns, ew, -ns, -ew];
      floats.forEach((f, i) => {
        const dry = MARK_Z + DRY_Z[i];
        f.position.z = dry + (MARK_Z + THREE.MathUtils.clamp(off[i] * 0.07, -0.42, 0.42) - dry) * wet;
        f.position.y = BH + 0.02 + wet * 0.045;
        (chans[i].userData.markMat as THREE.MeshStandardMaterial).emissiveIntensity = wet > 0.95 && Math.abs(off[i]) < 0.3 ? 1.7 : 0;
      });
      waterMat.opacity = wet * 0.86;
      for (const w of waters) w.visible = wet > 0.01;
      pool.position.y = BH + 0.02 + wet * 0.09;
      waterMark.position.y = BH + 0.112;
    },
    setPolar(phi) {
      axisG.rotation.x = -(Math.PI / 2 - phi);
    },
    setDate(angle) {
      dateRing.rotation.y = angle;
    },
    setHour(angle) {
      hourRing.rotation.y = angle;
    },
    setAim(alpha, delta) {
      four.rotation.y = alpha;
      decG.rotation.z = delta - Math.PI / 2;
    },
    showCore(on) {
      four.visible = on;
    },
    showTube(on) {
      tube.visible = on;
    },
    setDrawer(k) {
      drawer.position.z = k * 1.5;
    },
    tubeDir(out) {
      root.updateWorldMatrix(true, true);
      return out.set(0, 1, 0).transformDirection(decG.matrixWorld);
    },
    axisDir(out) {
      root.updateWorldMatrix(true, true);
      return out.set(0, 1, 0).transformDirection(axisG.matrixWorld);
    },
  };
  return arm;
}
