import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, hitMat, shadowed } from '../mats';
import { BOARD, DRIVE, DRIVE_AT, type Gear, GEARS, layout, MAN_AT, MODULE, type P2, pitch, type Slot, type Slots, spin, TEETH } from './logic';
import { bronzeMat, lacquerMat } from './mat4';

/**
 * 第四关的齿轮和后门里那一面齿轮架。
 * 齿轮都是正面看的（XY 平面，厚度沿 Z），节圆半径 = 齿数 × logic.ts 的 MODULE，单位是车身本地的「格」。
 */

/** 正面看的齿轮（XY 平面，厚度沿 Z）：n 齿、齿根半径 r0、齿顶半径 r1、齿顶占一齿的 top */
export function spurGeometry(n: number, r0: number, r1: number, t: number, top = 0.32, hole = 0.02, arms = 0): THREE.BufferGeometry {
  const sh = new THREE.Shape();
  const step = (Math.PI * 2) / n;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = i * step;
    const flank = (step * (1 - top)) / 4;
    pts.push([r0, a - step / 2], [r0, a - (step * top) / 2 - flank], [r1, a - (step * top) / 2], [r1, a + (step * top) / 2], [r0, a + (step * top) / 2 + flank]);
  }
  pts.forEach(([r, a], i) => (i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r)));
  sh.closePath();
  if (hole > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, hole, 0, Math.PI * 2, true);
    sh.holes.push(h);
  }
  // 大一点的齿轮开窗，留几根辐：轻，也一眼看得出大小
  if (arms > 0) {
    const ro = r0 * 0.8, ri = r0 * 0.42;
    const web = r0 * 0.085;
    for (let i = 0; i < arms; i++) {
      const c = ((i + 0.5) / arms) * Math.PI * 2;
      const half = Math.PI / arms;
      const wo = half - web / ro, wi = half - web / ri;
      const h = new THREE.Path();
      h.absarc(0, 0, ro, c - wo, c + wo, false);
      h.absarc(0, 0, ri, c + wi, c - wi, true);
      h.closePath();
      sh.holes.push(h);
    }
  }
  // 轮缘、齿边一道倒角（铸件磨过的边，高光落在上面）
  const bv = Math.min(0.009, t * 0.22, (r1 - r0) * 0.16);
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelSize: bv, bevelThickness: bv, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -t / 2);
  return g;
}

const slotDark = new THREE.MeshStandardMaterial({ color: 0x1a120a, metalness: 0.6, roughness: 0.6 });
/**
 * 铸铜齿轮的颜色（乘在材质色上，材质要开 vertexColors）：齿根一圈暗绿褐的锈、齿尖磨亮；正反两面一点厚薄不匀。
 * 主 session 评审：原来的齿轮像一张平涂的黄铜片，比第一关的铜差一档。plane：齿轮所在平面（xy 正面看，xz 平放）
 */
export function patina(g: THREE.BufferGeometry, r0: number, r1: number, plane: 'xy' | 'xz' = 'xy', amt = 1, seed = 0): THREE.BufferGeometry {
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const rust = new THREE.Color(0.3, 0.31, 0.2);
  const tip = new THREE.Color(1.4, 1.26, 1.06);
  const c = new THREE.Color();
  const span = Math.max(1e-4, r1 - r0);
  let zMin = Infinity, zMax = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const d = plane === 'xy' ? pos.getZ(i) : pos.getY(i);
    zMin = Math.min(zMin, d);
    zMax = Math.max(zMax, d);
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = plane === 'xy' ? pos.getY(i) : pos.getZ(i);
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const t = (r - r0) / span;
    c.setRGB(1, 1, 1);
    // 齿根：r0 上下一窄条，深浅随角度起伏（不是一圈均匀的描边）
    const band = Math.max(0, 1 - Math.abs(t - 0.05) / 0.4) * (0.7 + 0.3 * Math.sin(a * 5 + seed) * Math.sin(a * 13 + seed * 2));
    if (band > 0) c.lerp(rust, Math.min(1, band) * 0.85 * amt);
    if (t > 0.62) c.lerp(tip, Math.min(1, (t - 0.62) / 0.38));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    // 面上厚薄不匀：只挪正反两面的点
    const d = plane === 'xy' ? pos.getZ(i) : pos.getY(i);
    const face = d > zMax - 1e-5 ? 1 : d < zMin + 1e-5 ? -1 : 0;
    if (face) {
      const dz = face * (zMax - zMin) * 0.07 * Math.sin(a * 3 + seed) * Math.cos(r * 40 + seed);
      if (plane === 'xy') pos.setZ(i, d + dz);
      else pos.setY(i, d + dz);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
/**
 * 铸铜齿轮正面的纹（挤出的齿轮正面 UV 就是本地 x、y）：砂眼斑点、齿根一圈暗绿褐的锈（深浅随角度变）、齿尖一圈亮、轮毂边一圈暗。
 * 返回的贴图已经按半径 R 摆好（repeat / offset），直接当 map 用
 */
function castTex(r0: number, r1: number, amt: number, seed: number): THREE.Texture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const R = r1 * 1.15;
  const px = (r: number) => (r / R) * (S / 2);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, S, S);
  let rnd = seed * 9301 + 49297;
  const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  // 砂眼、铸纹
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${60 + rand() * 40},${40 + rand() * 30},${20},${0.05 + rand() * 0.12})`;
    const s = 1 + rand() * 2.5;
    g.fillRect(rand() * S, rand() * S, s, s);
  }
  // 齿根锈：沿一圈画很多小团，浓淡不一
  for (let i = 0; i < 260; i++) {
    const a = rand() * Math.PI * 2;
    const r = px(r0 + (r1 - r0) * (rand() * 0.45 - 0.12));
    const k = (0.5 + 0.5 * Math.sin(a * 3 + seed)) * amt;
    g.fillStyle = `rgba(${96 + rand() * 24},${118 + rand() * 20},${80},${0.1 + 0.24 * k * rand()})`;
    g.beginPath();
    g.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 3 + rand() * 7 * Math.max(0.4, amt), 0, Math.PI * 2);
    g.fill();
  }
  // 轮毂边一圈暗（积灰）
  const hub = g.createRadialGradient(S / 2, S / 2, px(r0 * 0.3), S / 2, S / 2, px(r0 * 0.55));
  hub.addColorStop(0, 'rgba(40,28,14,0.35)');
  hub.addColorStop(1, 'rgba(40,28,14,0)');
  g.fillStyle = hub;
  g.fillRect(0, 0, S, S);
  const t = canvasTex(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / (2 * R), 1 / (2 * R));
  t.offset.set(0.5, 0.5);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
/** 给没铸纹的小件（轮毂、凸台）一层均匀的颜色属性，和齿轮共用一个开了 vertexColors 的材质 */
function tint(g: THREE.BufferGeometry, k = 1): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3).fill(k);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
/** 六角轴、圆轴各多粗（格） */
export const HEX_R = 0.052;
export const ROUND_R = 0.036;
/**
 * 正面看的铸铜齿轮（XY 平面）：齿根锈、齿尖亮、倒角、凸起的轮毂。mat 要开 vertexColors
 */
export type Bore = 'sq' | 'round' | 'hex';
export function castGear(n: number, r0: number, r1: number, t: number, top: number, mat: THREE.Material, slotMat: THREE.Material = slotDark, seed = 0, rust = 1, arms = 0, bore: Bore = 'sq'): THREE.Group {
  const g = new THREE.Group();
  const gm = (mat as THREE.MeshStandardMaterial).clone();
  gm.map = castTex(r0, r1, rust, seed + n);
  g.add(new THREE.Mesh(patina(spurGeometry(n, r0, r1, t, top, 0, arms), r0, r1, 'xy', rust, seed), gm));
  const hr = Math.max(bore === 'hex' ? HEX_R * 1.5 : bore === 'round' ? ROUND_R * 1.45 : 0, Math.min(0.09, Math.max(0.022, r0 * 0.42)));
  const hub = new THREE.Mesh(tint(new THREE.CylinderGeometry(hr, hr * 1.12, t * 2.1, 18), 1.12), mat);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  if (bore !== 'sq') {
    // 六角孔、圆孔：孔口一圈磨亮的铜边，形状离得远也认得出
    const seg = bore === 'hex' ? 6 : 24;
    const br = bore === 'hex' ? HEX_R : ROUND_R;
    const h = new THREE.Mesh(new THREE.CylinderGeometry(br, br, t * 2.16, seg).rotateX(Math.PI / 2), slotMat);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(br * 1.02, 0.0075, 6, seg), mat);
    tint(rim.geometry, 1.5);
    for (const z of [-1, 1]) {
      const m = z < 0 ? rim : rim.clone();
      m.position.z = z * t * 1.05;
      g.add(m);
    }
    g.add(h);
    return g;
  }
  // 轴孔（方榫）：暗的
  const hole = new THREE.Mesh(new THREE.BoxGeometry(hr * 0.62, hr * 0.62, t * 2.2), slotMat);
  g.add(hole);
  return g;
}

/** 能拆下来的齿轮：新磨的铜，和架子上的旧铸铜分得开 */
export function polishedBronze(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(0.8, 0.55, 0.26), metalness: 0.78, roughness: 0.56, envMapIntensity: 1.2, vertexColors: true });
}

export const GEAR_T = 0.075;
/** 一只能拆的齿轮（12、24、36 齿）。大的开窗：24 齿四根辐，36 齿六根辐 */
export function makeGear(teeth: number, mat: THREE.Material, seed = 0, bore: Bore = 'sq'): THREE.Group {
  const r = pitch(teeth);
  return castGear(teeth, r - MODULE * 1.15, r + MODULE * 0.9, GEAR_T, 0.34, mat, slotDark, teeth + seed, 0.45, teeth === 36 ? 6 : teeth === 24 ? 4 : teeth === 18 ? 3 : 0, bore);
}

// =====================================================================
//  后门里的齿轮架
// =====================================================================

/** 齿轮所在的平面、摇臂、架子（车身本地 z，车后为负） */
const Z = { gear: -0.86, arm: -0.74, frame: -0.66 };
export const GEAR_Z = Z.gear;

export interface Train {
  root: THREE.Group;
  /** 三根轴的点区，跟着轴走 */
  hits: [THREE.Mesh, THREE.Mesh, THREE.Mesh];
  driveHit: THREE.Mesh;
  /** 两根摇臂的点区；把第 i 根连着它那根轴一起拨开一点（弧度），0 = 回去 */
  armHits: [THREE.Mesh, THREE.Mesh];
  swayArm(i: 0 | 1, a: number): void;
  /** 换了齿轮：两根中间轴滑到新的咬合位置。k 从 0 到 1；k = 1 就是装好 */
  refit(to: Slots): (k: number) => void;
  /** 车转了 theta，木人相对车身多转了 rel */
  pose(theta: number, rel: number): void;
  /** 拨着晃一下主轮，咬着的跟着晃；0 = 回去 */
  nudge(a: number): void;
  /** 某根轴在哪（车身本地） */
  at(i: Slot): P2;
  /** 拖着的那只离开轴，跟着指针走；null = 放回去 */
  lift(g: Gear | null, p?: P2): void;
  /** 齿轮描一圈金边，0–1 */
  glow(k: number): void;
  /** 那一只的模型（装的动画、透光镜的影子用） */
  gear(g: Gear): THREE.Group;
}

/** 摇臂：一头套在 pivot 上，长孔里滑着一根轴 */
function buildArm(len: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const w = 0.052;
  const sh = new THREE.Shape();
  sh.absarc(0, 0, w * 1.5, Math.PI * 0.36, -Math.PI * 0.36 + Math.PI * 2, false);
  sh.lineTo(len, -w);
  sh.absarc(len, 0, w, -Math.PI / 2, Math.PI / 2, false);
  sh.closePath();
  const slot = new THREE.Path();
  slot.absarc(0.17, 0, 0.02, Math.PI / 2, -Math.PI / 2, false);
  slot.lineTo(len, -0.02);
  slot.absarc(len, 0, 0.02, -Math.PI / 2, Math.PI / 2, false);
  slot.closePath();
  sh.holes.push(slot);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 14 });
  geo.translate(0, 0, -0.015);
  g.add(new THREE.Mesh(geo, mat));
  return g;
}

export function buildTrain(ctx: Ctx): Train {
  const { mats } = ctx;
  const root = new THREE.Group();
  const dark = lacquerMat(0.42, true);
  const cast = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.32, 0.16), metalness: 1, roughness: 0.42, envMapIntensity: 1.3, vertexColors: true });
  const armMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.34, 0.24, 0.14), metalness: 0.9, roughness: 0.45, envMapIntensity: 1.2 });
  const iron = mats.iron;

  // ---- 架子：一圈木框，横竖两道枨子托着主轮和木人轴的轴座；中间空着，看得见后面的立轴
  const cx = (BOARD.x0 + BOARD.x1) / 2, cy = (BOARD.y0 + BOARD.y1) / 2;
  const W = BOARD.x1 - BOARD.x0, H = BOARD.y1 - BOARD.y0;
  const bar = (w: number, h: number, x: number, y: number, z = Z.frame) => {
    const m = box(w, h, 0.07, dark, 0.012);
    m.position.set(x, y, z);
    root.add(m);
  };
  bar(W, 0.07, cx, BOARD.y0 + 0.005);
  bar(W, 0.08, cx, BOARD.y1 - 0.02);
  bar(0.08, H, BOARD.x0 + 0.03, cy);
  bar(0.08, H, BOARD.x1 - 0.03, cy);
  bar(W, 0.1, cx, DRIVE_AT[1]);
  bar(0.1, BOARD.y1 - DRIVE_AT[1], MAN_AT[0], (BOARD.y1 + DRIVE_AT[1]) / 2);

  const boss = (p: P2, r: number, z0: number, z1: number, m: THREE.Material) => {
    const d = disc(r, Math.abs(z1 - z0), m, 28);
    d.position.set(p[0], p[1], (z0 + z1) / 2);
    root.add(d);
    return d;
  };
  boss(DRIVE_AT, 0.085, Z.frame, Z.arm, armMat);
  boss(MAN_AT, 0.085, Z.frame, Z.arm, armMat);

  // ---- 主轮：铸在车轮轴上的，拆不下来；轮心一只小车轮（和足轮一样的红漆辐条），看得出它是跟着车轮走的
  const drive = new THREE.Group();
  drive.position.set(DRIVE_AT[0], DRIVE_AT[1], Z.gear);
  {
    const r = pitch(DRIVE);
    const g = castGear(DRIVE, r - MODULE * 1.15, r + MODULE * 0.9, GEAR_T, 0.34, cast, slotDark, 3, 1, 0, 'round');
    drive.add(g);
    const lac = lacquerMat(1.1, true);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.66, 0.016, 8, 40), lac);
    rim.position.z = -GEAR_T / 2 - 0.008;
    drive.add(rim);
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, r * 1.3, 6), lac);
      s.rotation.z = (i / 9) * Math.PI;
      s.position.z = -GEAR_T / 2 - 0.008;
      drive.add(s);
    }
    // 轴头铆死：一片圆垫、一颗六角的大铆头，把轴心盖得严严实实（看着就不是能插东西的地方）
    const cap = disc(0.082, 0.05, bronzeMat(0.8), 28);
    cap.position.z = -GEAR_T / 2 - 0.028;
    drive.add(cap);
    const nut = disc(0.04, 0.03, bronzeMat(1.1), 20);
    nut.position.z = -GEAR_T / 2 - 0.064;
    drive.add(nut);
  }
  root.add(drive);
  // 主轮的轴往前伸到车轴上：车轴一只伞齿，竖着一小截轴
  const spurAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 10), iron);
  spurAxle.rotation.x = Math.PI / 2;
  spurAxle.position.set(DRIVE_AT[0], DRIVE_AT[1], Z.gear + 0.4);
  root.add(spurAxle);

  // ---- 木人的轴：横轴往前伸到车厢正中，一对伞齿把它变成竖轴，竖轴穿过车顶
  const manAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16 - Z.gear, 12), iron);
  manAxle.rotation.x = Math.PI / 2;
  manAxle.position.set(MAN_AT[0], MAN_AT[1], (Z.gear - 0.09 + 0.12) / 2 - 0.02);
  root.add(manAxle);
  const post = new THREE.Group();
  post.position.set(0, MAN_AT[1], 0.12);
  {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), bronzeMat(1.1));
    p.position.y = 0.31;
    post.add(p);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 0.07, 18), bronzeMat(0.9));
    crown.position.y = 0.1;
    post.add(crown);
  }
  root.add(post);
  // 轴头：中间两根是圆的，木人那根是六角的，一眼认得出哪只齿轮套得上哪根
  const studOf = (p: P2, hex = false) => {
    const g = new THREE.Group();
    g.position.set(p[0], p[1], 0);
    const shaft = disc(0.034, Math.abs(Z.gear - 0.06 - Z.arm), armMat, 18);
    shaft.position.z = (Z.arm + Z.gear - 0.06) / 2;
    g.add(shaft);
    const r = hex ? HEX_R * 0.94 : ROUND_R * 0.94;
    const tip = new THREE.Mesh(
      new THREE.LatheGeometry([[0, 0], [r, 0], [r, 0.115], [r * 0.8, 0.13], [0, 0.13]].map(([a, b]) => new THREE.Vector2(a, b)), hex ? 6 : 20).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(0.95, 0.66, 0.32), metalness: 1, roughness: 0.25, envMapIntensity: 1.8, flatShading: hex }),
    );
    tip.position.z = Z.gear + 0.035;
    g.add(tip);
    const col = disc(hex ? 0.085 : 0.062, 0.03, armMat, 22);
    col.position.z = Z.arm - 0.03;
    g.add(col);
    root.add(g);
    return g;
  };
  let lay = layout([null, null, null]);
  const studs = [studOf(lay.mid[0]), studOf(lay.mid[1]), studOf(MAN_AT, true)] as const;
  // 木人那根轴的轴座上围一道金圈，和车顶莲座是一样的金
  {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.009, 8, 40), new THREE.MeshStandardMaterial({ color: 0xb08a4c, metalness: 0.85, roughness: 0.34 }));
    ring.position.set(MAN_AT[0], MAN_AT[1], Z.arm - 0.02);
    root.add(ring);
  }

  // ---- 两根摇臂：甲套在主轮轴上，乙套在木人轴上；中间轴在臂上的长孔里滑
  const arms = [buildArm(0.62, armMat), buildArm(0.7, armMat)] as const;
  const pivots: P2[] = [DRIVE_AT, MAN_AT];
  arms.forEach((a, i) => {
    a.position.set(pivots[i][0], pivots[i][1], Z.arm + i * 0.012);
    root.add(a);
  });

  // ---- 能拆的齿轮：小、中、大各一只
  const mat = polishedBronze();
  const gears = {} as Record<Gear, THREE.Group>;
  GEARS.forEach((g, i) => {
    const m = makeGear(TEETH[g], mat, i, g === 'chi4' ? 'hex' : 'round');
    m.visible = false;
    root.add(m);
    gears[g] = m;
  });

  // ---- 点区
  const hits = [0, 1, 2].map(() => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.12, 24).rotateX(Math.PI / 2), hitMat());
    root.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh, THREE.Mesh];
  const driveHit = new THREE.Mesh(new THREE.CylinderGeometry(pitch(DRIVE), pitch(DRIVE), 0.1, 24).rotateX(Math.PI / 2), hitMat());
  driveHit.position.set(DRIVE_AT[0], DRIVE_AT[1], Z.gear);
  root.add(driveHit);
  // 两根摇臂：齿轮盖不住的那一截
  const armHits = arms.map((a, i) => {
    const l = i ? 0.7 : 0.62;
    const h = new THREE.Mesh(new THREE.BoxGeometry(l + 0.12, 0.15, 0.06), hitMat());
    h.position.set(l / 2, 0, 0);
    a.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];

  let slots: Slots = [null, null, null];
  let theta = 0, rel = 0;
  let lifted: Gear | null = null;
  let ang: [number, number, number] = [0, 0, 0];
  const cur: [P2, P2] = [[...lay.mid[0]], [...lay.mid[1]]];
  const seat = () => {
    for (const i of [0, 1] as const) {
      studs[i].position.set(cur[i][0], cur[i][1], 0);
      const p = pivots[i];
      arms[i].rotation.z = Math.atan2(cur[i][1] - p[1], cur[i][0] - p[0]);
    }
    for (const i of [0, 1, 2] as const) {
      const p = i === 2 ? MAN_AT : cur[i];
      const g = slots[i];
      hits[i].position.set(p[0], p[1], Z.gear - 0.02);
      const r = g && g !== lifted ? pitch(TEETH[g]) + 0.02 : 0.13;
      hits[i].scale.set(r, r, 1);
      studs[i].rotation.z = ang[i];
      if (g && g !== lifted) {
        gears[g].position.set(p[0], p[1], Z.gear);
        gears[g].rotation.z = ang[i];
      }
    }
  };
  const turn = () => {
    drive.rotation.z = theta;
    ang = spin(slots, theta, lay);
    post.rotation.y = rel;
    seat();
  };
  shadowed(root);
  // 描边只描咬在一起的那几只
  const edges = [drive, ...GEARS.map((g) => gears[g])].map((o) => goldEdge(o, 0.01));
  for (const h of [...hits, driveHit, ...armHits]) {
    h.castShadow = h.receiveShadow = false;
    (h.material as THREE.Material).side = THREE.DoubleSide;
  }
  turn();

  return {
    root,
    hits,
    driveHit,
    armHits,
    swayArm(i, a) {
      const [x, y] = cur[i], p = pivots[i], [c, s] = [Math.cos(a), Math.sin(a)];
      cur[i][0] = p[0] + (x - p[0]) * c - (y - p[1]) * s;
      cur[i][1] = p[1] + (x - p[0]) * s + (y - p[1]) * c;
      seat();
      [cur[i][0], cur[i][1]] = [x, y];
    },
    refit(to) {
      const from: [P2, P2] = [[...cur[0]], [...cur[1]]];
      const a0 = [...ang];
      slots = [...to];
      lay = layout(slots);
      const a1 = spin(slots, theta, lay);
      for (const g of GEARS) gears[g].visible = slots.includes(g);
      return (k) => {
        for (const i of [0, 1] as const) {
          cur[i][0] = from[i][0] + (lay.mid[i][0] - from[i][0]) * k;
          cur[i][1] = from[i][1] + (lay.mid[i][1] - from[i][1]) * k;
        }
        for (const i of [0, 1, 2] as const) {
          // 就近转到咬合：差几分之一齿，不会呼呼转一大圈
          const g = slots[i];
          const step = g ? (Math.PI * 2) / TEETH[g] : Math.PI * 2;
          let d = (a1[i] - a0[i]) % step;
          if (d > step / 2) d -= step;
          if (d < -step / 2) d += step;
          ang[i] = k >= 1 ? a1[i] : a1[i] - d * (1 - k);
        }
        seat();
      };
    },
    pose(t, r) {
      theta = t;
      rel = r;
      turn();
    },
    nudge(a) {
      drive.rotation.z = theta + a;
      ang = spin(slots, theta + a, lay);
      seat();
    },
    at: (i) => (i === 2 ? [...MAN_AT] : [...cur[i]]) as P2,
    lift(g, p) {
      if (lifted && lifted !== g) gears[lifted].scale.setScalar(1);
      lifted = g;
      if (g && p) {
        gears[g].visible = true;
        gears[g].position.set(p[0], p[1], Z.gear - 0.14);
        gears[g].scale.setScalar(1.04);
      }
      seat();
    },
    gear: (g) => gears[g],
    glow: (k) => edges.forEach((f) => f(k)),
  };
}

// =====================================================================
//  木楔：全关只有一块
// =====================================================================

/** 老榆木的一片：灰褐的底，细密的木纹，几道裂口、几个虫眼。画出来的，图标和实物同一张 */
let elm4: THREE.CanvasTexture | null = null;
function oldElm(): THREE.CanvasTexture {
  if (elm4) return elm4;
  const W = 512, H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  x.fillStyle = '#5b4634';
  x.fillRect(0, 0, W, H);
  // 一条条年轮：绕着一个结子弯过去
  const bend = (u: number, t: number) => u + 26 * Math.exp(-(((t - 300) / 90) ** 2)) * Math.sign(u - 210) * Math.exp(-(((u - 210) / 70) ** 2)) + 5 * Math.sin(t / 70 + u / 60);
  for (let i = 0; i < 230; i++) {
    const u = rnd() * (W + 40) - 20, deep = rnd() < 0.35;
    x.strokeStyle = deep ? `rgba(28,18,11,${0.25 + rnd() * 0.4})` : `rgba(${140 + rnd() * 30},${108 + rnd() * 24},${78 + rnd() * 16},${0.08 + rnd() * 0.2})`;
    x.lineWidth = deep ? 0.8 + rnd() * 1.8 : 0.8 + rnd() * 3;
    x.beginPath();
    for (let t = 0; t <= H; t += 16) t ? x.lineTo(bend(u, t), t) : x.moveTo(bend(u, 0), 0);
    x.stroke();
  }
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(20,12,7,${0.15 + rnd() * 0.35})`;
    x.fillRect(rnd() * W, rnd() * H, 0.8 + rnd(), 3 + rnd() * 14);
  }
  // 裂口、虫眼
  for (const [u, t, l] of [[92, 330, 170], [334, 392, 120], [448, 20, 140]] as const) {
    x.strokeStyle = 'rgba(10,6,4,.85)';
    x.lineWidth = 2.6;
    x.beginPath();
    x.moveTo(u, t);
    for (let k = 1; k <= 8; k++) x.lineTo(u + (rnd() - 0.5) * 7, t + (l * k) / 8);
    x.stroke();
  }
  x.fillStyle = 'rgba(10,6,4,.8)';
  for (let i = 0; i < 9; i++) {
    x.beginPath();
    x.arc(rnd() * W, rnd() * H, 1.6 + rnd() * 1.6, 0, 7);
    x.fill();
  }
  elm4 = canvasTex(c);
  elm4.wrapS = elm4.wrapT = THREE.RepeatWrapping;
  return elm4;
}

/**
 * 楔的尖朝 -Z（塞进轮底），底面在 y = 0，单位是格。
 * 一块用了多少年的老榆木：边棱磨圆了、油得发黑，斜面上一道道轮子碾的印子，厚的一头叫锤子砸得卷了边、发了毛。
 * 厚头上钻了两个眼，穿一圈麻绳，抽它的时候拽这儿。
 */
export function makeWedge(): THREE.Group {
  const g = new THREE.Group();
  const L = 0.74, H = 0.46, W = 0.56;
  const hash = (a: number, b: number, c: number) => {
    const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const soft = (k: number) => k * k * (3 - 2 * k);
  /** 平滑的杂点，-1 到 1 */
  const noise = (x: number, y: number, z: number) => {
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [soft(x - i), soft(y - j), soft(z - k)];
    let s = 0;
    for (let n = 0; n < 8; n++) s += (n & 1 ? u : 1 - u) * (n & 2 ? v : 1 - v) * (n & 4 ? w : 1 - w) * hash(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2));
    return s * 2 - 1;
  };
  const step = (a: number, b: number, v: number) => soft(Math.min(1, Math.max(0, (v - a) / (b - a))));
  const geo = new THREE.BoxGeometry(2, 1, 1, 22, 16, 34);
  const P = geo.attributes.position, UV = geo.attributes.uv, F = geo.attributes.normal;
  const col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    // 靠棱的那一格收窄：棱是磨出来的一道，不是整块鼓起来
    const tight = (q: number, n: number, w: number) => (q <= 1 / n + 1e-6 ? q * n * w : q >= 1 - 1 / n - 1e-6 ? 1 - (1 - q) * n * w : w + ((q - 1 / n) / (1 - 2 / n)) * (1 - 2 * w));
    const u = tight((P.getX(i) + 1) / 2, 22, 0.03) * 2 - 1, v = tight(P.getY(i) + 0.5, 16, 0.04), t = tight(P.getZ(i) + 0.5, 34, 0.022);
    const top = 0.05 + (H - 0.05) * Math.min(1, t / 0.82);
    // 离最近的一条棱多远：五个面里第二近的那个
    const away = [(1 - Math.abs(u)) * W * 0.5, v * top, (1 - v) * top, t * L, (1 - t) * L].sort((a, b) => a - b)[1];
    // 厚的一头砸得往外翻
    const burr = step(0.88, 1, t) * (0.05 + 0.035 * noise(u * 3, v * 4, 3));
    let x = u * (W / 2) * (1 + burr), y = v * top * (1 + burr * 0.7), z = t * L;
    // 棱上磨掉一层，有的地方多有的地方少
    const worn = away < 1e-6 ? 0.012 + 0.012 * (0.5 + 0.5 * noise(u * 5, v * 5, t * 7)) : 0;
    x -= Math.sign(u) * worn;
    y += v < 0.5 ? worn : -worn;
    // 碾出来的坑洼、砸出来的凹陷（只看在哪儿，不看是哪个面：棱上两个面的点得合得上）
    if (v > 0.99) y += noise(u * 4 + 9, 5, t * 7) * 0.007;
    if (t > 0.99) z += 0.016 * noise(u * 5, v * 5, 1) - 0.016 * (1 - Math.max(Math.abs(u), Math.abs(v * 2 - 1)));
    P.setXYZ(i, x, Math.max(0, y), z);
    // 木纹顺着长走
    const across = Math.abs(F.getX(i)) > 0.5 ? v : (u + 1) / 2;
    if (Math.abs(F.getZ(i)) > 0.5) UV.setXY(i, 0.3 + 0.12 * across, 0.3 + 0.03 * v);
    else UV.setXY(i, across * (Math.abs(F.getX(i)) > 0.5 ? 0.8 : 1) + (F.getX(i) > 0.5 ? 0.37 : 0), t);
    // 颜色：底子、棱上的油黑、斜面上碾出来的亮印、砸白了的厚头
    const c = [0.56, 0.54, 0.5];
    const mix = (to: number[], k: number) => to.forEach((q, n) => (c[n] += (q - c[n]) * Math.min(1, Math.max(0, k))));
    mix([0.23, 0.2, 0.17], 0.75 * step(-0.35, 0.6, noise(u * 2.2, v * 2, t * 4)));
    if (F.getY(i) > 0.5 && t < 0.86) mix([1.15, 1.0, 0.86], step(0.75, 0.3, Math.abs(u + 0.1 * noise(t * 5, 1, 1))) * (0.3 + 0.5 * step(0.1, 0.7, noise(u * 13, 4, t * 1.6))));
    mix([0.05, 0.036, 0.028], step(0.66, 0.94, t) * 0.5);
    mix([0.016, 0.01, 0.007], step(0.105, 0.012, away + 0.05 * noise(u * 5, v * 5, t * 8)) * 0.95);
    if (F.getZ(i) > 0.5) mix([1.0, 0.82, 0.64], step(0.95, 0.4, Math.max(Math.abs(u), Math.abs(v * 2 - 1)) + 0.22 * noise(u * 4, v * 5, 7)) * (0.55 + 0.4 * noise(u * 9, v * 9, 2)));
    col.set(c, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // 同一处的点共用法线：棱是磨圆的，不是切出来的
  geo.computeVertexNormals();
  {
    const N = geo.attributes.normal;
    const at = new Map<string, number[]>();
    for (let i = 0; i < P.count; i++) {
      const k = [P.getX(i), P.getY(i), P.getZ(i)].map((q) => q.toFixed(4)).join();
      at.set(k, [...(at.get(k) ?? []), i]);
    }
    const n = new THREE.Vector3();
    for (const l of at.values()) {
      if (l.length < 2) continue;
      n.set(0, 0, 0);
      for (const i of l) n.add(new THREE.Vector3(N.getX(i), N.getY(i), N.getZ(i)));
      n.normalize();
      for (const i of l) N.setXYZ(i, n.x, n.y, n.z);
    }
  }
  const wood = new THREE.MeshStandardMaterial({ map: oldElm(), roughness: 0.62, vertexColors: true });
  wood.bumpMap = wood.map;
  wood.bumpScale = 0.9;
  g.add(new THREE.Mesh(geo, wood));
  // 麻绳：三股拧成一圈，从厚头的两个眼里穿过去
  const hemp = new THREE.MeshStandardMaterial({ color: 0x5e4c30, roughness: 0.96 });
  const loop = new THREE.Group();
  for (let s = 0; s < 3; s++) {
    const pts = Array.from({ length: 72 }, (_, i) => {
      const a = (i / 72) * Math.PI * 2, w = a * 9 + (s * Math.PI * 2) / 3;
      const r = 0.105 * (1 + 0.1 * Math.cos(a * 2)) + 0.0105 * Math.cos(w);
      return new THREE.Vector3(0.0105 * Math.sin(w) + 0.012 * Math.sin(a * 3), Math.sin(a) * r, Math.cos(a) * r);
    });
    loop.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 150, 0.0118, 5, true), hemp));
  }
  loop.position.set(0, H * 0.5, L + 0.055);
  loop.rotation.set(0.12, 0, 0.1);
  g.add(loop);
  const hole = new THREE.MeshStandardMaterial({ color: 0x120b07, roughness: 1 });
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.009, 6, 16), hole);
    h.position.set(0, H * 0.5 + s * 0.092, L - 0.004);
    g.add(h);
  }
  return shadowed(g);
}

// =====================================================================
//  描金边：说「成了」「在这儿」的时候，漆面、铜面原样不动，只在轮廓外头露出一道暖金
// =====================================================================

/** 给 o 描边。返回的函数给 0 到 1：0 不画。w 是边有多宽（o 自己的单位） */
export function goldEdge(o: THREE.Object3D, w = 0.014): (k: number) => void {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.2, 0.03), side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${w.toFixed(4)};`);
  };
  mat.customProgramCacheKey = () => `edge4${w}`;
  const rims: THREE.Mesh[] = [];
  const all: THREE.Mesh[] = [];
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    const own = m.material as THREE.Material | undefined;
    if (m.isMesh && own && !Array.isArray(own) && own.visible && !own.transparent) all.push(m);
  });
  for (const m of all) {
    const e = new THREE.Mesh(m.geometry, mat);
    e.castShadow = e.receiveShadow = e.visible = false;
    e.renderOrder = 4;
    e.raycast = () => undefined;
    m.add(e);
    rims.push(e);
  }
  let on = false;
  return (k) => {
    if (!on && k <= 0.01) return;
    on = k > 0.01;
    mat.opacity = Math.min(1, k);
    for (const e of rims) e.visible = on;
  };
}

// =====================================================================
//  牵杆头上的铜环、车尾的铜钩：两头对上之前，越近越亮
// =====================================================================

/** 套在铜环（铜钩）外头的一道金边：越近越粗。整道边都是实的，不罩半透明的晕（罩上了像铜环坏了） */
export function glowRing(r: number, tube: number, arc = Math.PI * 2): THREE.Mesh {
  const wide = { value: 0 };
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.3, 0.04), side: THREE.BackSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.wide = wide;
    s.vertexShader = `uniform float wide;\n${s.vertexShader}`.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * wide;');
  };
  mat.customProgramCacheKey = () => 'ring4';
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 36, arc), mat);
  m.castShadow = m.receiveShadow = m.visible = false;
  m.userData.wide = wide;
  return m;
}
export function lightRing(m: THREE.Mesh, k: number): void {
  m.visible = k > 0.01;
  (m.userData.wide as { value: number }).value = 0.026 * k;
}
