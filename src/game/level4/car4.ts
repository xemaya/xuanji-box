import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, hitMat, lathe, shadowed } from '../mats';
import { buildTrain, makeGear, polishedBronze, type Train } from './gears4';
import { MAN_Z, TOW } from './logic';
import { bronzeMat, lacquerMat } from './mat4';
import { CELL } from './station4';
import { useL4Tex } from './tex4';

export { bronzeMat, lacquerMat, makeGear, polishedBronze };

/**
 * 指南车（燕肃天圣五年之法的小样）。车的本地坐标以「格」计（root 缩放 CELL）：
 * 原点在两轮轴中点的地面上，+Z 朝车头，+X 朝车右。两轮在 ±1，轮半径 1。
 *
 * 车厢后板是两扇对开的门：打开就是一面齿轮架（gears4.ts），主轮跟着车轮转，中间两根轴，最上面木人的轴。
 * 右扇门里面的备件槽卡着一只 36 齿的大齿轮。车前是车辕，车后一根横把，都能抓着把车转过去。
 */

export const WHEEL_R = 1.0;
const AXLE_Y = WHEEL_R;
/** 轮毂外沿 */
const HALF_W = 1.2;
/** 车厢：横向半宽、前后半长、底、顶 */
const CAB = { hw: 0.78, hl: 1.12, y0: 0.45, y1: 2.05 };
const FRONT = 1.2;
/** 木仙人立在车顶上的高度（第八关的月光、窗下承口的高低都从它算，别挪） */
export const FIG_Y = 2.42;
/** 辕头（握把）在本地的位置 */
export const TIP = new THREE.Vector3(0, 1.5, 2.3);
/** 车尾横把（低一点，别挡着后门里的齿轮） */
export const TAIL = new THREE.Vector3(0, 0.38, -1.4);
/** 挂鼓车的铜钩 */
const HOOK_Y = 0.56;

export interface CarParts {
  root: THREE.Group;
  /** 车身（缩放 CELL 的那一层，左右镜像过） */
  body: THREE.Group;
  wheels: [THREE.Group, THREE.Group];
  /** 两只足轮的点区 */
  wheelHits: [THREE.Mesh, THREE.Mesh];
  /** 车厢后门两扇（左、右），铰在两边，往外对开 */
  doors: [THREE.Group, THREE.Group];
  doorHit: THREE.Mesh;
  doorRings: THREE.Mesh[];
  /** 右扇备件槽里那只大齿轮（拿走就藏） */
  spare: THREE.Object3D;
  spareHit: THREE.Mesh;
  /** 木仙人（绕竖轴转；本地 +Z 是引臂） */
  figure: THREE.Group;
  figureHit: THREE.Mesh;
  /** 抓着转车的地方：车辕、车尾横把 */
  grabs: THREE.Mesh[];
  /** 握把（悬停发亮） */
  grips: THREE.Mesh[];
  train: Train;
  /** 门开多大（0 关、1 开） */
  setDoors(k: number): void;
}

/** 一只足轮：漆过的榆木辐条、轮辋，铜毂、钉一圈铁钉（l4_wheel 贴在毂盖上） */
export function buildWheel(ctx: Ctx, side: -1 | 1): THREE.Group {
  const { mats } = ctx;
  const g = new THREE.Group();
  const rimMat = lacquerMat(0.42);
  const spokeMat = lacquerMat(0.85);
  // 轮辋：一圈方截面的圈（用扁圆环）
  const rim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R - 0.06, 0.07, 10, 64), rimMat);
  rim.rotation.y = Math.PI / 2;
  rim.scale.set(1, 1, 1.5);
  g.add(rim);
  // 铁箍
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R - 0.005, 0.03, 6, 72), mats.iron);
  tyre.rotation.y = Math.PI / 2;
  g.add(tyre);
  // 十八根辐：毂端粗、牙端细
  const N = 18;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.034, WHEEL_R - 0.2, 6), spokeMat);
    sp.position.set(0, Math.cos(a) * (WHEEL_R / 2 + 0.04), Math.sin(a) * (WHEEL_R / 2 + 0.04));
    sp.rotation.x = a;
    g.add(sp);
  }
  // 毂：一段木毂，外头套铜毂盖
  // 毂整只包铜，辐根上一圈铜钉
  const hubMat = bronzeMat(0.75);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.34, 20), hubMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  const nailGeo = new THREE.SphereGeometry(0.022, 8, 6);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.PI / N;
    for (const sx of [-1, 1]) {
      const n = new THREE.Mesh(nailGeo, hubMat);
      n.position.set(sx * 0.06, Math.cos(a) * 0.27, Math.sin(a) * 0.27);
      g.add(n);
    }
  }
  const capMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: 0.85, roughness: 0.42 });
  useL4Tex(capMat, 'l4_wheel', { bump: 0.02 });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.06, 28), [mats.bronze, capMat, mats.bronze]);
  cap.rotation.z = (-side * Math.PI) / 2;
  cap.position.x = side * 0.2;
  g.add(cap);
  // 车軎（轴头的铜套）+ 辖：伸到碰撞框的外沿
  const wei = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, HALF_W - 1 - 0.2 + 0.08, 12), mats.bronzeDark);
  wei.rotation.z = Math.PI / 2;
  wei.position.x = side * (0.23 + (HALF_W - 1 - 0.2) / 2);
  g.add(wei);
  return shadowed(g);
}

/** 木仙人的尺寸（仙人本地单位；整个仙人再放大 FIG_S）：引臂在肩高 ARM.y 平伸，指尖离轴 ARM.len */
export const FIG_S = 1.5;
export const ARM = { y: 0.8, len: 0.76 }; // 用户试玩后从 0.98 缩到 0.76：臂长合人身比例，不再像一幅挂着的幡

/** 袍子：车床外形 + 竖褶（越往下摆褶越深），褶数 pleats */
export function robeGeometry(prof: [number, number][], pleats: number, depth: number, seg = 72): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    prof.map(([r, y]) => new THREE.Vector2(r, y)),
    seg,
  );
  const pos = g.attributes.position as THREE.BufferAttribute;
  const y0 = prof[0][1];
  const y1 = prof[prof.length - 1][1];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const a = Math.atan2(z, x);
    const k = 1 - (y - y0) / (y1 - y0); // 下摆 1、领口 0
    const f = 1 + depth * k * k * Math.sin(a * pleats) + depth * 0.4 * k * Math.sin(a * pleats * 2 + 1.3);
    pos.setX(i, x * f);
    pos.setZ(i, z * f);
  }
  g.computeVertexNormals();
  return g;
}

const sm = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const gauss = (dx: number, dy: number, sx: number, sy: number): number => Math.exp(-(dx * dx) / (2 * sx * sx) - (dy * dy) / (2 * sy * sy));

/** 发纹：顺向的梳齿刻槽（凹凸用） */
function hairBump(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 128;
    g.strokeStyle = `rgba(0,0,0,${0.35 + Math.random() * 0.4})`;
    g.lineWidth = 1 + Math.random() * 1.5;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 4, 40, x - 4, 90, x + Math.random() * 6 - 3, 128);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 1);
  return t;
}

/** 浅漆木：旧象牙色的一层薄漆罩在木上，竖向木纹透出来，磨处发深（脸、手、耳同一种） */
function paleWood(g: CanvasRenderingContext2D, W: number, H: number): void {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#a87e5a');
  bg.addColorStop(0.55, '#ae8460');
  bg.addColorStop(1, '#94694a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < W * 0.45; i++) {
    const x = Math.random() * W;
    g.strokeStyle = `rgba(${96 + Math.random() * 30},${58 + Math.random() * 16},${34 + Math.random() * 10},${0.05 + Math.random() * 0.09})`;
    g.lineWidth = 0.5 + Math.random() * 1.3;
    g.beginPath();
    for (let y = 0; y <= H; y += 12) g.lineTo(x + Math.sin(y * 0.03 + i) * 2.5, y);
    g.stroke();
  }
  // 漆面细裂、斑驳
  for (let i = 0; i < W * 0.25; i++) {
    g.fillStyle = `rgba(90,56,32,${Math.random() * 0.08})`;
    g.beginPath();
    g.ellipse(Math.random() * W, Math.random() * H, 1 + Math.random() * 6, 0.5 + Math.random() * 2, Math.random() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

export function skinCanvas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  paleWood(c.getContext('2d')!, 128, 128);
  return canvasTex(c);
}

/**
 * 木仙人的脸：宋人木雕的开脸——眉骨、下垂的上眼睑、直鼻梁、小口、下巴都雕在形体里（headGeometry），
 * 面上只是磨旧的浅漆、透出的木纹，和几道很淡的刻线上墨（眼缝、眉、口缝）。
 * 正面平投：u = 0.5 + x/2，v = 0.5 + y/2（单位球坐标）。
 */
export function faceCanvas(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  paleWood(g, S, S);
  const X = (x: number) => (0.5 + x / 2) * S;
  const Y = (y: number) => (0.5 - y / 2) * S;
  // 高处的漆磨薄，透出深一点的木（鼻梁、眉骨、颧、下巴）
  const wear = (x: number, y: number, r: number, a: number) => {
    const grd = g.createRadialGradient(X(x), Y(y), 1, X(x), Y(y), r);
    grd.addColorStop(0, `rgba(122,78,46,${a})`);
    grd.addColorStop(1, 'rgba(122,78,46,0)');
    g.fillStyle = grd;
    g.fillRect(X(x) - r, Y(y) - r, r * 2, r * 2);
  };
  wear(0, -0.22, 16, 0.32);
  wear(0, -0.78, 26, 0.22);
  for (const sx of [-1, 1]) {
    wear(sx * 0.3, 0.17, 30, 0.18);
    wear(sx * 0.42, -0.2, 34, 0.12);
  }
  g.lineCap = 'round';
  for (const sx of [-1, 1]) {
    // 眉：一道细长的刻线，从鼻根起，弯过眉骨
    g.strokeStyle = 'rgba(40,22,12,0.7)';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(X(sx * 0.07), Y(0.13));
    g.quadraticCurveTo(X(sx * 0.27), Y(0.27), X(sx * 0.5), Y(0.17));
    g.stroke();
    // 眼：垂下来的眼睑底下一道细长的眼缝（垂目），尾梢微微上挑
    g.strokeStyle = 'rgba(22,12,8,0.95)';
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(X(sx * 0.15), Y(-0.005));
    g.quadraticCurveTo(X(sx * 0.3), Y(0.035), X(sx * 0.46), Y(0.03));
    g.stroke();
    // 上睑的刻线（淡）
    g.strokeStyle = 'rgba(70,42,24,0.35)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(X(sx * 0.17), Y(0.04));
    g.quadraticCurveTo(X(sx * 0.3), Y(0.095), X(sx * 0.45), Y(0.06));
    g.stroke();
  }
  // 口：小，嘴角微收，旧朱漆只剩一点
  g.fillStyle = 'rgba(150,62,44,0.35)';
  g.beginPath();
  g.ellipse(X(0), Y(-0.49), 0.085 * S / 2, 0.035 * S / 2, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(40,20,12,0.75)';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(X(-0.09), Y(-0.485));
  g.quadraticCurveTo(X(0), Y(-0.505), X(0.09), Y(-0.485));
  g.stroke();
  return canvasTex(c);
}

/**
 * 头：单位球上雕出五官（只在前半），再收成长圆脸、收下颌。
 * 尺寸：半宽 0.06、半高 0.086（木仙人本地单位）。
 */
function sculptFace(x: number, y: number): number {
  const ax = Math.abs(x);
  let d = 0;
  d += 0.065 * gauss(ax - 0.28, y - 0.17, 0.2, 0.05); // 眉骨
  d -= 0.095 * gauss(ax - 0.3, y - 0.02, 0.15, 0.085); // 眼窝
  d += 0.065 * gauss(ax - 0.3, y - 0.04, 0.12, 0.038); // 垂下的上眼睑
  // 鼻：从鼻根直下，到鼻头最高
  if (y < 0.2 && y > -0.45) {
    const t = Math.min(1, (0.16 - y) / 0.46);
    const h = 0.035 + 0.17 * Math.pow(Math.max(0, t), 1.4);
    const w = 0.055 + 0.03 * Math.max(0, t);
    const cut = y < -0.3 ? Math.exp(-((y + 0.3) ** 2) / (2 * 0.04 ** 2)) : 1;
    d += h * Math.exp(-(x * x) / (2 * w * w)) * cut;
  }
  d += 0.04 * gauss(ax - 0.09, y + 0.3, 0.05, 0.04); // 鼻翼
  d += 0.035 * gauss(x, y + 0.45, 0.22, 0.12); // 口鼻一带微微前出
  d += 0.016 * gauss(x, y + 0.455, 0.1, 0.025); // 上唇
  d -= 0.02 * gauss(x, y + 0.49, 0.11, 0.012); // 口缝
  d += 0.018 * gauss(x, y + 0.53, 0.08, 0.025); // 下唇
  d -= 0.014 * gauss(x, y + 0.61, 0.1, 0.03); // 唇下浅窝
  d += 0.05 * gauss(x, y + 0.76, 0.15, 0.09); // 下巴
  d += 0.03 * gauss(ax - 0.42, y + 0.2, 0.15, 0.18); // 颊
  return d;
}
function shapeHead(x: number, y: number, z: number, s: number, out: THREE.Vector3): THREE.Vector3 {
  const jaw = y < 0 ? 1 - 0.22 * Math.pow(-y, 1.6) : 1 - 0.06 * y;
  return out.set(x * 0.8 * jaw * s, y * 1.15 * s, z * (z > 0 ? 0.9 : 0.95) * s);
}
/**
 * 球改出来的形（头、手）：两极那一圈点叠在一起，极点所在的三角形面积是零，computeVertexNormals 给它们的法线是零向量，
 * 着色器里归一化成 NaN，被泛光抹成一大块黑（2026-12-12 冷玩在第八关看到，查出木仙人头、手上各有两处）。
 * 零法线补成从形心朝外
 */
function mendNormals(geo: THREE.BufferGeometry): void {
  const N = geo.attributes.normal as THREE.BufferAttribute;
  const P = geo.attributes.position as THREE.BufferAttribute;
  geo.computeBoundingBox();
  const c = geo.boundingBox!.getCenter(new THREE.Vector3());
  const v = new THREE.Vector3();
  for (let i = 0; i < N.count; i++) {
    const x = N.getX(i), y = N.getY(i), z = N.getZ(i);
    if (x * x + y * y + z * z > 1e-12) continue;
    v.set(P.getX(i), P.getY(i), P.getZ(i)).sub(c);
    if (v.lengthSq() < 1e-12) v.set(0, 1, 0);
    v.normalize();
    N.setXYZ(i, v.x, v.y, v.z);
  }
}
export function headGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 80, 60);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + sculptFace(x, y) * sm(0.05, 0.55, z);
    shapeHead(x * k, y * k, z * k, 0.075, v);
    pos.setXYZ(i, v.x, v.y, v.z);
    uv.setXY(i, 0.5 + x / 2, 0.5 + y / 2);
  }
  geo.computeVertexNormals();
  mendNormals(geo);
  return geo;
}
/** 发：同一个头型放大一点，只盖发际线以上（前额高、两鬓压耳、后脑直到颈）；按方位角逐列铺到发际线，边是顺的 */
export function hairGeometry(): THREE.BufferGeometry {
  const NA = 72, NS = 24;
  const line = (zz: number) => (zz > 0 ? 0.42 - (1 - zz) * 0.5 : -0.08 + zz * 0.7);
  const p: number[] = [], uv: number[] = [], index: number[] = [];
  const v = new THREE.Vector3();
  for (let j = 0; j <= NA; j++) {
    const phi = (j / NA) * Math.PI * 2;
    const lat1 = Math.asin(Math.max(-0.95, Math.min(0.95, line(Math.cos(phi)))));
    for (let i = 0; i <= NS; i++) {
      const lat = Math.PI / 2 + (lat1 - Math.PI / 2) * (i / NS);
      const r = 1.045 - 0.012 * Math.pow(i / NS, 6); // 发际处薄一点，贴住额头
      shapeHead(Math.cos(lat) * Math.sin(phi) * r, Math.sin(lat) * r, Math.cos(lat) * Math.cos(phi) * r, 0.075, v);
      p.push(v.x, v.y, v.z);
      uv.push(j / NA, i / NS);
    }
  }
  for (let j = 0; j < NA; j++)
    for (let i = 0; i < NS; i++) {
      const a = j * (NS + 1) + i, b = a + NS + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 伸出去的那只袖子（本地 +Z 是臂的方向）：上沿裹着臂，下面整幅垂下来兜成一只大袖，
 * 越往袖口垂得越深，竖褶顺着垂下来，袖口一圈不平的口沿。返回袖面和口沿上的一圈点。
 */
function sleeveGeometry(len: number): { geo: THREE.BufferGeometry; rim: THREE.Vector3[]; band: THREE.BufferGeometry } {
  const NT = 44, NA = 56, z0 = -0.03;
  const P = (t: number, th: number): THREE.Vector3 => {
    const ra = 0.06 + (0.036 - 0.06) * t;
    const W = ra + 0.018 + 0.034 * sm(0.15, 1, t);
    const D = 0.03 + 0.19 * sm(0.3, 0.95, t); // 上臂贴身，从肘往下整幅垂
    const s = Math.sin(th), c = Math.cos(th);
    let x: number, y: number;
    let z = z0 + (len - z0) * t;
    if (c >= 0) {
      x = W * s;
      y = ra * c;
    } else {
      const k = -c;
      x = W * s * (1 - 0.42 * k);
      y = -D * Math.pow(k, 0.85);
      const fold = sm(0.3, 0.8, t) * Math.min(1, k * 1.6);
      x += 0.011 * Math.sin(th * 7 + t * 1.4) * fold;
      y += 0.012 * Math.sin(t * Math.PI * 3.2 + s * 2.4) * fold * k;
      z += 0.055 * Math.pow(t, 5) * k + 0.008 * Math.sin(th * 7) * Math.pow(t, 6) * k;
    }
    return new THREE.Vector3(x, y, z);
  };
  const p: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= NT; i++)
    for (let j = 0; j <= NA; j++) {
      const v = P(i / NT, (j / NA) * Math.PI * 2);
      p.push(v.x, v.y, v.z);
      uv.push((j / NA) * 3, (i / NT) * 2.2);
    }
  for (let i = 0; i < NT; i++)
    for (let j = 0; j < NA; j++) {
      const a = i * (NA + 1) + j, b = a + NA + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const rim: THREE.Vector3[] = [];
  for (let j = 0; j < 64; j++) rim.push(P(1, (j / 64) * Math.PI * 2));
  // 袖口的金缘（主 session 评审：原来是一根粗细均匀的金管，暗底上像一圈悬空的金线）：
  // 贴在袖口内外沿上的一条扁金带，宽窄随褶走、不匀
  const bp: number[] = [], bi: number[] = [];
  const NB = 96, RB = 3;
  for (let j = 0; j <= NB; j++) {
    const th = (j / NB) * Math.PI * 2;
    const bw = 0.035 + 0.018 * Math.sin(th * 3 + 0.7) + 0.009 * Math.sin(th * 7 + 2.1);
    for (let r = 0; r <= RB; r++) {
      const t = 1 - bw * (1 - r / RB) + 0.004 * (r / RB);
      const v = P(Math.min(1.004, t), th);
      bp.push(v.x * 1.012, v.y * 1.012, v.z);
    }
  }
  for (let j = 0; j < NB; j++)
    for (let r = 0; r < RB; r++) {
      const a = j * (RB + 1) + r, b = a + RB + 1;
      bi.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  band.setIndex(bi);
  band.computeVertexNormals();
  return { geo, rim, band };
}

/** 一节一节的手指：相邻两点之间一段圆头的柱，关节处略鼓（指节） */
function limb(parent: THREE.Object3D, pts: THREE.Vector3[], radii: number[], mat: THREE.Material): void {
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dir = b.clone().sub(a);
    const L = dir.length();
    const r = radii[i];
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, L - r * 0.4), 3, 9), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(up, dir.normalize());
    parent.add(m);
    if (i > 0 || pts.length === 2) {
      const k = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 9, 7), mat);
      k.position.copy(a);
      parent.add(k);
    }
  }
}

/**
 * 指着的手（本地：指向 +Z，手掌朝 -X，拇指朝上 +Y）：
 * 食指伸直，中指、无名指、小指半握（三节逐节弯向掌心），拇指压在中指的中节上；掌背四个指节。
 */
function pointingHand(mat: THREE.Material): THREE.Group {
  const h = new THREE.Group();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // 掌：圆角的扁块，往腕处收窄
  {
    const geo = new THREE.BoxGeometry(1, 1, 1, 6, 6, 8);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const hx = 0.012, hy = 0.025, hz = 0.04, r = 0.009;
    const c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const v = V(pos.getX(i) * 2 * hx, pos.getY(i) * 2 * hy, pos.getZ(i) * 2 * hz);
      c.set(Math.max(-hx + r, Math.min(hx - r, v.x)), Math.max(-hy + r, Math.min(hy - r, v.y)), Math.max(-hz + r, Math.min(hz - r, v.z)));
      v.sub(c).setLength(r).add(c);
      const taper = 0.82 + 0.18 * sm(-hz, hz * 0.4, v.z);
      v.y *= taper;
      // 掌背微拱
      v.x += 0.004 * (1 - (v.y / hy) ** 2) * (v.x > 0 ? 1 : 0.3);
      pos.setXYZ(i, v.x, v.y + 0.0, v.z + hz);
    }
    geo.computeVertexNormals();
    mendNormals(geo);
    h.add(new THREE.Mesh(geo, mat));
  }
  // 大鱼际
  const thenar = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), mat);
  thenar.scale.set(0.65, 0.75, 1.35);
  thenar.position.set(-0.009, 0.014, 0.026);
  h.add(thenar);
  // 食指：伸直，指尖微垂
  limb(h, [V(0.002, 0.017, 0.074), V(0.002, 0.0175, 0.112), V(0.0015, 0.017, 0.137), V(0.001, 0.0155, 0.156)], [0.0086, 0.0079, 0.0071], mat);
  // 半握的三指：近节弯 60°、中节再弯 80°、末节再弯 40°
  const curl = (y: number, z: number, s: number, r: number, bend: number) => {
    const a1 = (60 + bend) * (Math.PI / 180), a2 = (140 + bend) * (Math.PI / 180), a3 = (182 + bend) * (Math.PI / 180);
    const k = V(0.002, y, z);
    const p1 = k.clone().add(V(-Math.sin(a1), 0, Math.cos(a1)).multiplyScalar(0.032 * s));
    const p2 = p1.clone().add(V(-Math.sin(a2), 0, Math.cos(a2)).multiplyScalar(0.022 * s));
    const p3 = p2.clone().add(V(-Math.sin(a3), 0, Math.cos(a3)).multiplyScalar(0.016 * s));
    limb(h, [k, p1, p2, p3], [r, r * 0.93, r * 0.86], mat);
    // 掌背的指节
    const kn = new THREE.Mesh(new THREE.SphereGeometry(r * 1.15, 9, 7), mat);
    kn.position.copy(k);
    h.add(kn);
  };
  curl(0.0055, 0.076, 1, 0.0086, 0);
  curl(-0.0055, 0.074, 0.95, 0.0082, 6);
  curl(-0.0158, 0.069, 0.78, 0.0071, 12);
  {
    const kn = new THREE.Mesh(new THREE.SphereGeometry(0.0097, 9, 7), mat);
    kn.position.set(0.002, 0.017, 0.074);
    h.add(kn);
  }
  // 拇指：从掌根内侧起，往前压在中指中节上
  limb(h, [V(-0.006, 0.019, 0.012), V(-0.017, 0.027, 0.048), V(-0.027, 0.022, 0.071), V(-0.036, 0.014, 0.087)], [0.0098, 0.0092, 0.0086], mat);
  return h;
}

/** 莲瓣：一片尖头、微翘的瓣 */
function petalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.06, 14, 8);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    z *= 1.6;
    y *= 0.4;
    const t = Math.max(0, z / 0.096);
    x *= 1 - 0.75 * t * t;
    y += 0.03 * t * t;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  mendNormals(geo);
  return geo;
}

/** 袍面：暗朱底、旧金的团花，磨处发暗 */
function brocadeCanvas(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5c1d13';
  g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n * 0.5;
    img.data[i + 2] += n * 0.4;
  }
  g.putImageData(img, 0, 0);
  const flower = (x: number, y: number, r: number) => {
    g.strokeStyle = 'rgba(196,150,78,0.75)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.32, r * 0.16, a, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = 'rgba(196,150,78,0.7)';
    g.beginPath();
    g.arc(x, y, r * 0.16, 0, Math.PI * 2);
    g.fill();
  };
  for (const [x, y] of [[64, 64], [192, 192], [192, -64], [-64, 192], [192, 320], [320, 64]])
    flower(x, y, 26);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(30,10,6,${Math.random() * 0.25})`;
    g.beginPath();
    g.ellipse(Math.random() * S, Math.random() * S, 4 + Math.random() * 20, 2 + Math.random() * 6, Math.random() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = canvasTex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/**
 * 木仙人：莲座上一尊漆木雕的官人——交领宽袖长袍，右臂平伸向前（本地 +Z）、食指指着。
 * 用户试玩：原来的手是「一个球加一根棍」、脸像娃娃 → 重雕：宋人木雕的开脸（垂目、直鼻、小口），
 * 大袖从臂下整幅垂下、有褶，手是真的手（食指伸、三指半握、拇指压着）。
 * 漆色分三样：袍朱、面手浅漆木、少量金边；莲座同一套（朱漆座、金瓣）。
 */
function buildFigure(ctx: Ctx): THREE.Group {
  void ctx;
  const outer = new THREE.Group();
  const g = new THREE.Group();
  g.scale.setScalar(FIG_S);
  outer.add(g);
  const robe = new THREE.MeshPhysicalMaterial({ map: brocadeCanvas(), color: 0xffffff, roughness: 0.82, clearcoat: 0.08, clearcoatRoughness: 0.7, side: THREE.DoubleSide });
  const robeFront = robe.clone();
  robeFront.side = THREE.FrontSide;
  const robeIn = new THREE.MeshStandardMaterial({ color: 0x1a0d09, roughness: 0.8, side: THREE.DoubleSide });
  const robeBack = new THREE.MeshStandardMaterial({ color: 0x3a1610, roughness: 0.85, side: THREE.BackSide });
  // 浅漆木：脸、手、耳、颈
  const skin = new THREE.MeshPhysicalMaterial({ map: skinCanvas(), roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.55 });
  const faceTex = faceCanvas();
  const faceMat = new THREE.MeshPhysicalMaterial({ map: faceTex, bumpMap: faceTex, bumpScale: 0.7, roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.55 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xa97f3e, metalness: 0.7, roughness: 0.62 });
  const gilt = new THREE.MeshStandardMaterial({ color: 0xb08a4c, metalness: 0.7, roughness: 0.42 });
  const lacSeat = new THREE.MeshPhysicalMaterial({ color: 0x4a1a12, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.45 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x0d0a08, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.5, bumpMap: hairBump(), bumpScale: 0.8, side: THREE.DoubleSide });
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };

  // 莲座：朱漆座，一圈金瓣
  const seat = lathe(
    [
      [0, 0],
      [0.27, 0],
      [0.29, 0.03],
      [0.22, 0.06],
      [0.2, 0.1],
      [0, 0.1],
    ],
    lacSeat,
    40,
  );
  seat.rotation.x = -Math.PI / 2;
  g.add(seat);
  const seatRim = add(new THREE.Mesh(new THREE.TorusGeometry(0.282, 0.008, 6, 48), gilt), 0, 0.03, 0);
  seatRim.rotation.x = Math.PI / 2;
  const petalGeo = petalGeometry();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const p = new THREE.Mesh(petalGeo, gilt);
    p.position.set(Math.cos(a) * 0.205, 0.07, Math.sin(a) * 0.205);
    p.rotation.set(0, -a + Math.PI / 2, 0);
    p.rotateX(-0.75);
    g.add(p);
  }

  // 袍身：下摆宽、腰收、肩圆，十四道竖褶
  const body = new THREE.Mesh(
    robeGeometry(
      [
        [0.215, 0.1],
        [0.2, 0.2],
        [0.165, 0.42],
        [0.135, 0.58],
        [0.15, 0.68],
        [0.165, 0.76],
        [0.15, 0.82],
        [0.085, 0.86],
        [0.05, 0.875],
      ],
      14,
      0.07,
    ),
    robe,
  );
  body.scale.set(1, 1, 0.82);
  g.add(body);
  const hem = add(new THREE.Mesh(new THREE.TorusGeometry(0.212, 0.01, 6, 40), gold), 0, 0.11, 0);
  hem.rotation.x = Math.PI / 2;
  hem.scale.set(1, 0.82, 1);
  const belt = add(new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.016, 6, 28), gold), 0, 0.585, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.82, 1);
  for (const sx of [-1, 1]) {
    const sash = add(box(0.028, 0.34, 0.01, gold, 0.004), sx * 0.025, 0.42, 0.125);
    sash.rotation.set(-0.12, 0, sx * 0.05);
  }
  // 交领：左襟压右襟
  for (const sx of [-1, 1]) {
    const c = add(box(0.022, 0.2, 0.018, gold, 0.005), sx * 0.04, 0.74, 0.115);
    c.rotation.set(-0.35, 0, sx * 0.55);
  }
  // 颈、头
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.06, 14), skin), 0, 0.885, 0);
  // 中单的白领：一道素色的圈压在交领里
  const under = add(new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.011, 6, 24), new THREE.MeshStandardMaterial({ color: 0xb9ab8e, roughness: 0.8 })), 0, 0.872, 0.004);
  under.rotation.x = Math.PI / 2;
  const headG = add(new THREE.Group(), 0, 0.968, 0.005);
  const head = new THREE.Mesh(headGeometry(), faceMat);
  head.name = 'figHead';
  headG.add(head);
  // 耳：扁长的一片、耳垂厚长，上半压在鬓发底下
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), skin);
    ear.scale.set(0.0055, 0.034, 0.014);
    ear.position.set(sx * 0.059, -0.02, -0.006);
    ear.rotation.set(0.12, sx * 0.3, 0);
    headG.add(ear);
  }
  // 发：黑漆、梳齿纹；头顶一个髻，戴小冠、横一根金簪
  headG.add(new THREE.Mesh(hairGeometry(), black));
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), black);
  bun.scale.set(1, 0.85, 1);
  bun.position.set(0, 0.092, -0.012);
  headG.add(bun);
  const crown = lathe(
    [
      [0, 0],
      [0.026, 0],
      [0.03, 0.006],
      [0.032, 0.022],
      [0.025, 0.036],
      [0.012, 0.04],
      [0, 0.04],
    ],
    black,
    24,
  );
  crown.rotation.x = -Math.PI / 2;
  crown.position.set(0, 0.088, -0.012);
  crown.scale.set(1, 1, 1.25);
  headG.add(crown);
  const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.0035, 5, 28), gold);
  crownBand.rotation.x = Math.PI / 2;
  crownBand.scale.set(1, 1.25, 1);
  crownBand.position.set(0, 0.093, -0.012);
  headG.add(crownBand);
  const zan = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 8), gold);
  zan.rotation.z = Math.PI / 2;
  zan.position.set(0, 0.11, -0.012);
  headG.add(zan);

  // 引臂：右肩平伸向前（本地 +Z），大袖整幅垂下，袖口露出一截小臂和指着的手
  const arm = new THREE.Group();
  arm.position.set(0.14, ARM.y, 0);
  // 指尖落在轴线正前方：整条臂往里偏一点
  arm.rotation.y = -Math.atan2(0.14, ARM.len);
  arm.add(new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 10), robeFront));
  {
    const { geo, band } = sleeveGeometry(ARM.len - 0.2);
    arm.add(new THREE.Mesh(geo, robeFront), new THREE.Mesh(geo, robeBack));
    const bandMat = (gold as THREE.MeshStandardMaterial).clone();
    bandMat.side = THREE.DoubleSide;
    bandMat.roughness = Math.max(0.42, bandMat.roughness);
    bandMat.polygonOffset = true;
    bandMat.polygonOffsetFactor = -1;
    arm.add(new THREE.Mesh(band, bandMat));
  }
  // 小臂、腕
  const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.021, 0.18, 12), skin);
  fore.rotation.x = Math.PI / 2;
  fore.scale.set(0.8, 1, 1);
  fore.position.set(0.002, -0.004, ARM.len - 0.24);
  arm.add(fore);
  const hand = pointingHand(skin);
  hand.rotation.z = 0.5;
  hand.position.set(0.006, -0.012, ARM.len - 0.163);
  arm.add(hand);
  g.add(arm);
  // 左臂：垂在身侧，手拢在大袖里（袖口朝下、褶垂着）
  const sleeve2 = new THREE.Mesh(
    robeGeometry(
      [
        [0.1, 0.33],
        [0.095, 0.42],
        [0.08, 0.56],
        [0.062, 0.7],
        [0.05, 0.78],
        [0.03, 0.8],
      ],
      9,
      0.12,
      40,
    ),
    robe,
  );
  sleeve2.position.y = -0.56;
  sleeve2.scale.set(1, 1, 0.8);
  const sleeve2P = add(new THREE.Group(), -0.165, 0.56, 0.02);
  sleeve2P.rotation.z = -0.1;
  sleeve2P.add(sleeve2);
  const sleeve2In = new THREE.Mesh(new THREE.CircleGeometry(0.095, 18), robeIn);
  sleeve2In.rotation.x = Math.PI / 2;
  sleeve2In.position.set(-0.193, 0.335, 0.02);
  sleeve2In.scale.set(1, 0.8, 1);
  g.add(sleeve2In);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.008, 6, 36), gold);
  rim2.rotation.x = Math.PI / 2;
  rim2.position.set(-0.193, 0.335, 0.02);
  rim2.scale.set(1, 0.8, 1);
  g.add(rim2);
  return shadowed(outer);
}

/** 车厢两箱：青龙（左）、白虎（右）——第一关匣子的两面同一套纹样 */
function sideMedallion(ctx: Ctx, tex: THREE.Texture): THREE.Mesh {
  const m = new THREE.MeshPhysicalMaterial({ map: tex, color: new THREE.Color(0.72, 0.56, 0.36), metalness: 0.55, roughness: 0.48, bumpMap: tex, bumpScale: 0.015 });
  return disc(0.42, 0.03, m, 40);
}

export function buildCar(ctx: Ctx): CarParts {
  const { mats } = ctx;
  const root = new THREE.Group();
  const body = new THREE.Group();
  // 模型按「+X 是车右」建；three.js 里朝 +Z 的东西右手在 -X，所以车身镜像一次（station4 的手性说明）
  body.scale.set(-CELL, CELL, CELL);
  root.add(body);

  const lac = lacquerMat();
  const panelMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.58, 0.44, 0.38), roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.6 });
  useL4Tex(panelMat, 'l4_panel', { bump: 0.012 });
  const darkWood = lacquerMat(0.5);
  // 包角：磨亮的铜，边棱要在烛光下出亮边
  const cornerMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.68, 0.43, 0.2), metalness: 1, roughness: 0.28, envMapIntensity: 1.7 });

  // ---- 足轮
  const wheels: [THREE.Group, THREE.Group] = [buildWheel(ctx, -1), buildWheel(ctx, 1)];
  wheels[0].position.set(-1, AXLE_Y, 0);
  wheels[1].position.set(1, AXLE_Y, 0);
  body.add(...wheels);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.1, 10), darkWood);
  axle.rotation.z = Math.PI / 2;
  axle.position.y = AXLE_Y;
  body.add(axle);
  const wheelHits = [-1, 1].map((sx) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R + 0.02, WHEEL_R + 0.02, 0.34, 20), hitMat());
    h.rotation.z = Math.PI / 2;
    h.position.set(sx * 1.05, AXLE_Y, 0);
    body.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];

  // ---- 车厢：底板、两侧箱板（青龙、白虎）、前板、四角铜包角
  const cab = new THREE.Group();
  body.add(cab);
  const floor = box(CAB.hw * 2, 0.08, CAB.hl * 2, darkWood, 0.02);
  floor.position.y = CAB.y0 + 0.04;
  cab.add(floor);
  const H = CAB.y1 - CAB.y0;
  const wallT = 0.07;
  for (const sx of [-1, 1]) {
    const w = box(wallT, H, CAB.hl * 2, lac, 0.015);
    w.position.set(sx * (CAB.hw - wallT / 2), CAB.y0 + H / 2, 0);
    cab.add(w);
    const med = sideMedallion(ctx, sx < 0 ? mats.tex.qinglong : mats.tex.baihu);
    med.position.set(sx * (CAB.hw + 0.005), CAB.y0 + H / 2 + 0.05, 0);
    med.rotation.set(0, (sx * Math.PI) / 2, 0);
    cab.add(med);
    const fr = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.018, 6, 40), mats.bronzeDark);
    fr.rotation.y = Math.PI / 2;
    fr.position.copy(med.position).setX(sx * (CAB.hw + 0.02));
    cab.add(fr);
  }
  {
    const w = box(CAB.hw * 2 - wallT * 2, H, wallT, panelMat, 0.01);
    w.position.set(0, CAB.y0 + H / 2, CAB.hl - wallT / 2);
    cab.add(w);
  }
  const doorW = CAB.hw - wallT - 0.005;
  const doorH = H - 0.08;
  const doorRings: THREE.Mesh[] = [];
  const doors = [-1, 1].map((sx) => {
    const piv = new THREE.Group();
    piv.position.set(sx * (CAB.hw - wallT), CAB.y0 + 0.04, -(CAB.hl - wallT / 2));
    const leaf = box(doorW, doorH, wallT, panelMat, 0.01);
    leaf.position.set((-sx * doorW) / 2, doorH / 2, 0);
    piv.add(leaf);
    const ringMat = cornerMat.clone();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.017, 10, 28), ringMat);
    ring.position.set(-sx * (doorW - 0.13), doorH * 0.55, -wallT / 2 - 0.02);
    piv.add(ring);
    doorRings.push(ring);
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), ringMat);
    nut.position.set(-sx * (doorW - 0.13), doorH * 0.55 + 0.075, -wallT / 2 - 0.012);
    piv.add(nut);
    for (const y of [0.18, doorH - 0.18]) {
      const hg = box(0.16, 0.06, 0.02, cornerMat, 0.005);
      hg.position.set(-sx * 0.06, y, -wallT / 2 - 0.008);
      piv.add(hg);
    }
    // 门里面：一圈压边，素漆
    const inner = box(doorW - 0.1, doorH - 0.1, 0.012, lacquerMat(0.5, true), 0.004);
    inner.position.set((-sx * doorW) / 2, doorH / 2, wallT / 2 + 0.004);
    piv.add(inner);
    cab.add(piv);
    return piv;
  }) as [THREE.Group, THREE.Group];
  // 右扇里面：备件槽。一块木托，三只铜卡子卡着一只 36 齿的大齿轮
  const spare = makeGear(36, polishedBronze(), 5);
  const spareHit = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.16, 20).rotateX(Math.PI / 2), hitMat());
  {
    const at = new THREE.Vector3(-doorW / 2, doorH * 0.52, wallT / 2 + 0.075);
    const peg = disc(0.045, 0.12, cornerMat, 16);
    peg.position.copy(at);
    doors[1].add(peg);
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
      const clip = box(0.09, 0.05, 0.1, cornerMat, 0.008);
      clip.position.set(at.x + Math.cos(a) * 0.372, at.y + Math.sin(a) * 0.372, at.z - 0.02);
      clip.rotation.z = a + Math.PI / 2;
      doors[1].add(clip);
    }
    // 卡过的印子：槽空了也看得出这里原来有一只
    const ghost = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.33, 40), new THREE.MeshStandardMaterial({ color: 0x0c0604, roughness: 0.95 }));
    ghost.position.set(at.x, at.y, wallT / 2 + 0.013);
    doors[1].add(ghost);
    spare.position.copy(at);
    doors[1].add(spare);
    spareHit.position.copy(at);
    doors[1].add(spareHit);
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const c = box(0.11, H + 0.04, 0.11, cornerMat, 0.012);
      c.position.set(sx * (CAB.hw - 0.03), CAB.y0 + H / 2, sz * (CAB.hl - 0.03));
      cab.add(c);
    }
  for (const sz of [-1, 1]) {
    const r = box(CAB.hw * 2 + 0.06, 0.06, 0.09, darkWood, 0.01);
    r.position.set(0, CAB.y1 + 0.03, sz * (CAB.hl - 0.03));
    cab.add(r);
  }
  for (const sx of [-1, 1]) {
    const top = box(CAB.hw - 0.06, 0.06, CAB.hl * 2 - 0.06, lac, 0.015);
    top.position.set(sx * (CAB.hw / 2 + 0.01), CAB.y1 + 0.03, 0);
    cab.add(top);
    const r = box(0.09, 0.06, CAB.hl * 2 + 0.06, darkWood, 0.01);
    r.position.set(sx * (CAB.hw - 0.03), CAB.y1 + 0.03, 0);
    cab.add(r);
  }
  for (const sz of [-1, 1]) {
    const step = box(CAB.hw * 2 - 0.1, 0.05, FRONT - CAB.hl + 0.02, darkWood, 0.01);
    step.position.set(0, CAB.y0 + 0.02, sz * (CAB.hl + (FRONT - CAB.hl) / 2));
    cab.add(step);
  }

  // ---- 后门里：齿轮架
  const train = buildTrain(ctx);
  cab.add(train.root);

  const doorHit = new THREE.Mesh(new THREE.BoxGeometry(CAB.hw * 2, H, 0.3), hitMat());
  doorHit.position.set(0, CAB.y0 + H / 2, -CAB.hl - 0.1);
  body.add(doorHit);

  // ---- 车顶：轴套、木仙人
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 20), cornerMat);
  collar.position.set(0, CAB.y1 + 0.17, MAN_Z);
  body.add(collar);
  const figure = buildFigure(ctx);
  const figPivot = new THREE.Group();
  figPivot.name = 'figPivot';
  figPivot.position.set(0, FIG_Y - 0.12, MAN_Z);
  figPivot.add(figure);
  body.add(figPivot);
  const figureHit = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.45, 12), hitMat());
  figureHit.position.y = 0.8;
  figPivot.add(figureHit);

  // ---- 车辕：一根从车厢底前伸、往上弯的独辕，铜辕头、横握把
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, CAB.y0 - 0.06, 0.2),
    new THREE.Vector3(0, CAB.y0 - 0.04, CAB.hl),
    new THREE.Vector3(0, CAB.y0 + 0.3, CAB.hl + 0.6),
    new THREE.Vector3(0, TIP.y - 0.12, TIP.z - 0.28),
    new THREE.Vector3(0, TIP.y, TIP.z),
  ]);
  const pole = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.085, 12, false), lacquerMat(0.8));
  body.add(pole);
  const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.16, 18), cornerMat);
  capT.rotation.x = Math.PI / 2;
  capT.position.copy(TIP).add(new THREE.Vector3(0, 0, 0.04));
  body.add(capT);
  const gripAt = (p: THREE.Vector3, w: number, r: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), lacquerMat(0.9, true));
    m.rotation.z = Math.PI / 2;
    m.position.copy(p);
    body.add(m);
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.25, 0.09, 16), cornerMat);
      c.rotation.z = Math.PI / 2;
      c.position.copy(p).add(new THREE.Vector3((sx * w) / 2, 0, 0));
      body.add(c);
    }
    return m;
  };
  const grips = [gripAt(TIP.clone().add(new THREE.Vector3(0, 0, 0.1)), 0.72, 0.05), gripAt(TAIL, 1.5, 0.055)];
  // 车尾横把：两只铜托从车厢底伸出来，中间一只挂鼓车的钩
  for (const sx of [-1, 1]) {
    const b = box(0.08, 0.07, 0.4, cornerMat, 0.012);
    b.position.set(sx * 0.5, TAIL.y + 0.04, TAIL.z + 0.17);
    b.rotation.x = -0.32;
    body.add(b);
  }
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.024, 10, 24, Math.PI * 1.5), cornerMat);
  hook.position.set(0, HOOK_Y, -TOW + 0.02);
  hook.rotation.set(0, Math.PI / 2, 0);
  body.add(hook);
  const neck = box(0.05, HOOK_Y - TAIL.y, 0.05, cornerMat, 0.01);
  neck.position.set(0, (HOOK_Y + TAIL.y) / 2 - 0.02, -TOW + 0.06);
  body.add(neck);
  // 抓的点区：辕一圈粗管、横把一条
  const poleHit = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.32, 8, false), hitMat());
  const tipHit = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 0.6), hitMat());
  tipHit.position.copy(TIP);
  const tailHit = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.34, 0.36), hitMat());
  tailHit.position.copy(TAIL).add(new THREE.Vector3(0, -0.05, -0.02));
  body.add(poleHit, tipHit, tailHit);

  shadowed(cab);
  shadowed(body);
  // 点击区不投影；车身镜像过，射线检测要双面才点得中
  for (const h of [...wheelHits, doorHit, figureHit, poleHit, tipHit, tailHit, spareHit, ...train.hits, train.driveHit]) {
    h.castShadow = h.receiveShadow = false;
    (h.material as THREE.Material).side = THREE.DoubleSide;
  }

  return {
    root,
    body,
    wheels,
    wheelHits,
    doors,
    doorHit,
    doorRings,
    spare,
    spareHit,
    figure: figPivot,
    figureHit,
    grabs: [poleHit, tipHit, tailHit],
    grips,
    train,
    setDoors(k) {
      // 往外开过直角，门里面朝着站在车后的人
      doors[0].rotation.y = 2.45 * k;
      doors[1].rotation.y = -2.45 * k;
    },
  };
}

