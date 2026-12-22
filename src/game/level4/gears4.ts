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
/**
 * 正面看的铸铜齿轮（XY 平面）：齿根锈、齿尖亮、倒角、凸起的轮毂和一道键槽。mat 要开 vertexColors
 */
export function castGear(n: number, r0: number, r1: number, t: number, top: number, mat: THREE.Material, slotMat: THREE.Material = slotDark, seed = 0, rust = 1, arms = 0): THREE.Group {
  const g = new THREE.Group();
  const gm = (mat as THREE.MeshStandardMaterial).clone();
  gm.map = castTex(r0, r1, rust, seed + n);
  g.add(new THREE.Mesh(patina(spurGeometry(n, r0, r1, t, top, 0, arms), r0, r1, 'xy', rust, seed), gm));
  const hr = Math.min(0.09, Math.max(0.022, r0 * 0.42));
  const hub = new THREE.Mesh(tint(new THREE.CylinderGeometry(hr, hr * 1.12, t * 2.1, 18), 1.12), mat);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  // 轴孔（方榫）和一道键槽：暗的
  const hole = new THREE.Mesh(new THREE.BoxGeometry(hr * 0.62, hr * 0.62, t * 2.2), slotMat);
  g.add(hole);
  const key = new THREE.Mesh(new THREE.BoxGeometry(hr * 0.22, hr * 0.5, t * 2.2), slotMat);
  key.position.y = hr * 0.5;
  g.add(key);
  return g;
}

/** 能拆下来的齿轮：新磨的铜，和架子上的旧铸铜分得开 */
export function polishedBronze(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86, 0.58, 0.26), metalness: 1, roughness: 0.3, envMapIntensity: 1.6, vertexColors: true });
}

export const GEAR_T = 0.075;
/** 一只能拆的齿轮（12、24、36 齿）。大的开窗：24 齿四根辐，36 齿六根辐 */
export function makeGear(teeth: number, mat: THREE.Material, seed = 0): THREE.Group {
  const r = pitch(teeth);
  return castGear(teeth, r - MODULE * 1.15, r + MODULE * 0.9, GEAR_T, 0.34, mat, slotDark, teeth + seed, 0.45, teeth === 36 ? 6 : teeth === 24 ? 4 : 0);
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
  /** 换了齿轮：两根中间轴滑到新的咬合位置。k 从 0 到 1；k = 1 就是装好 */
  refit(to: Slots): (k: number) => void;
  /** 车转了 theta，木人相对车身多转了 rel */
  pose(theta: number, rel: number): void;
  /** 某根轴在哪（车身本地） */
  at(i: Slot): P2;
  /** 拖着的那只离开轴，跟着指针走；null = 放回去 */
  lift(g: Gear | null, p?: P2): void;
  /** 亮一亮某根轴上的齿轮，0–1 */
  glow(k: number): void;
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
  bar(W, 0.09, cx, BOARD.y0 + 0.02);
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
    const g = castGear(DRIVE, r - MODULE * 1.15, r + MODULE * 0.9, GEAR_T, 0.34, cast, slotDark, 3, 1, 0);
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
    const cap = disc(0.042, 0.05, bronzeMat(1), 20);
    cap.position.z = -GEAR_T / 2 - 0.02;
    drive.add(cap);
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
  // 轴头：方榫，空着时看得出这里少一只齿轮
  const studOf = (p: P2) => {
    const g = new THREE.Group();
    g.position.set(p[0], p[1], 0);
    const shaft = disc(0.034, Math.abs(Z.gear - 0.06 - Z.arm), armMat, 18);
    shaft.position.z = (Z.arm + Z.gear - 0.06) / 2;
    g.add(shaft);
    const sq = box(0.044, 0.044, 0.08, bronzeMat(1.15), 0.004);
    sq.position.z = Z.gear - 0.05;
    g.add(sq);
    const col = disc(0.062, 0.03, armMat, 22);
    col.position.z = Z.arm - 0.03;
    g.add(col);
    root.add(g);
    return g;
  };
  let lay = layout([null, null, null]);
  const studs = [studOf(lay.mid[0]), studOf(lay.mid[1]), studOf(MAN_AT)] as const;
  // 木人那根轴的轴座上围一圈金瓣，和车顶莲座是一样的
  {
    const petal = new THREE.MeshStandardMaterial({ color: 0xb08a4c, metalness: 0.8, roughness: 0.38 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), petal);
      m.scale.set(0.62, 1.2, 0.4);
      m.position.set(MAN_AT[0] + Math.cos(a) * 0.1, MAN_AT[1] + Math.sin(a) * 0.1, Z.arm - 0.012);
      m.rotation.z = a - Math.PI / 2;
      root.add(m);
    }
  }

  // ---- 两根摇臂：甲套在主轮轴上，乙套在木人轴上；中间轴在臂上的长孔里滑
  const arms = [buildArm(0.62, armMat), buildArm(0.7, armMat)] as const;
  const pivots: P2[] = [DRIVE_AT, MAN_AT];
  arms.forEach((a, i) => {
    a.position.set(pivots[i][0], pivots[i][1], Z.arm + i * 0.012);
    root.add(a);
  });

  // ---- 四只能拆的齿轮
  const mat = polishedBronze();
  const gears = {} as Record<Gear, THREE.Group>;
  GEARS.forEach((g, i) => {
    const m = makeGear(TEETH[g], mat, i);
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
  for (const h of [...hits, driveHit]) {
    h.castShadow = h.receiveShadow = false;
    (h.material as THREE.Material).side = THREE.DoubleSide;
  }
  turn();

  return {
    root,
    hits,
    driveHit,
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
    glow(k) {
      mat.emissive.setRGB(0.5 * k, 0.26 * k, 0.07 * k);
      cast.emissive.setRGB(0.4 * k, 0.2 * k, 0.05 * k);
    },
  };
}

// =====================================================================
//  木楔：全关只有一块
// =====================================================================

/** 楔的尖朝 -Z（塞进轮底），底面在 y = 0，单位是格 */
export function makeWedge(): THREE.Group {
  const g = new THREE.Group();
  const L = 0.74, H = 0.46, W = 0.56;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#c79a5e';
  x.fillRect(0, 0, 256, 128);
  // 木纹：顺长的细线，几道深的年轮
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 128;
    x.strokeStyle = `rgba(${Math.random() < 0.3 ? '70,38,14' : '150,100,48'},${0.12 + Math.random() * 0.3})`;
    x.lineWidth = 0.6 + Math.random() * 1.6;
    x.beginPath();
    x.moveTo(0, y);
    x.bezierCurveTo(80, y + Math.random() * 8 - 4, 170, y + Math.random() * 8 - 4, 256, y + Math.random() * 6 - 3);
    x.stroke();
  }
  const t = canvasTex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1.3, 1.3);
  const wood = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 1.2, roughness: 0.62, color: 0xffffff });
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.lineTo(L, 0);
  sh.lineTo(L, H * 0.9);
  sh.lineTo(L - 0.05, H);
  sh.lineTo(L - 0.14, H);
  sh.lineTo(0, 0.05);
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: W - 0.04, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.02, bevelSegments: 2 });
  geo.translate(0, 0.018, -(W - 0.04) / 2);
  geo.rotateY(-Math.PI / 2); // 尖在原点，厚的一头朝 +Z
  const b = new THREE.Mesh(geo, wood);
  g.add(b);
  // 厚头上穿一圈麻绳，抽它的时候拽这儿
  const rope = new THREE.MeshStandardMaterial({ color: 0x8c2f1c, roughness: 0.9 });
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 24), rope);
  loop.rotation.y = Math.PI / 2;
  loop.position.set(0, H * 0.52, L + 0.09);
  g.add(loop);
  g.userData.mat = wood;
  return shadowed(g);
}
