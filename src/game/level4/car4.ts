import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, lathe, shadowed } from '../mats';
import { padBox, padMat } from '../repair';
import { buildTrain, glowRing, goldEdge, lightRing, makeGear, polishedBronze, type Train } from './gears4';
import { buildChi, buildHand, buildMallet, buildPin, buildSpare, clothMat, goldMat, MALLET } from './parts4';
import { MAN_Z, type Mid, TOW } from './logic';
import { underShade } from './ground4';
import { bar, Batch, cut, felloe, from, kit4, rivet, rod, turned, weld } from './joinery4';
import { bronzeMat, elmFloor, lacquerMat } from './mat4';
import { CELL } from './station4';
import { useL4Tex } from './tex4';

export { bronzeMat, lacquerMat, makeGear, polishedBronze };

/**
 * 指南车（燕肃天圣五年之法的小样）。车的本地坐标以「格」计（root 缩放 CELL）：
 * 原点在两轮轴中点的地面上，+Z 朝车头，+X 朝车右。两轮在 ±1，轮半径 1。
 *
 * 车厢后板分两截：上截两扇对开的门，里头是齿轮架（gears4.ts）和一只平放的大轮；下截一只扁箱，箱前挑着一只铜碗，
 * 碗里坐着一颗铜珠。右轮能卸：卸了的时候车身往右歪，轴头落在木楔上。木人的右手能拆。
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
export const TAIL = new THREE.Vector3(0, 0.37, -1.4);
/** 右轮卸掉时，车身往右歪多少：绕左轮着地处转，右轴头正好落在木楔上 */
export const TILT = 0.19;
/** 轴头上的销眼 */
export const PIN_AT = new THREE.Vector3(1.225, 1, 0);
/** 铜碗；珠子坐在碗里的高度 */
export const BOWL = new THREE.Vector3(-0.4, 0.6, -1.34);
export const BEAD_R = 0.075;
/** 平放的大轮 */
const BIG = { y: 0.85, z: -0.37, r: 0.67 };
/** 底箱拉出来多远 */
export const BOX_OUT = 0.42;
/** 挂鼓车的铜钩 */
const HOOK_Y = 0.56;

export interface CarParts {
  root: THREE.Group;
  /** 车身（缩放 CELL 的那一层，左右镜像过）；右轮卸着时跟着歪 */
  body: THREE.Group;
  /** 不跟着歪的一层：右轮、木楔、鼓槌掉下来的东西。坐标和 body 一样 */
  flat: THREE.Group;
  /** 左、右 */
  wheels: [THREE.Group, THREE.Group];
  wheelHits: [THREE.Mesh, THREE.Mesh];
  /** 右边的轴头（空销眼）的点区 */
  axleHit: THREE.Mesh;
  /** 右轮：k = 0 靠在车旁，1 套在轴上；lift 是中途离地 */
  setWheel(k: number, lift?: number): void;
  /** 车身歪多少：0 平，1 歪到木楔上 */
  setTilt(k: number): void;
  /** 插在右轴头上的车辖，和它插进去的动作（0 提在上头，1 到底） */
  pin: THREE.Group;
  setPin(k: number): void;
  /** 车厢后门两扇（左、右），铰在两边，往外对开 */
  doors: [THREE.Group, THREE.Group];
  doorHit: THREE.Mesh;
  /** 门开多大（0 关、1 开） */
  setDoors(k: number): void;
  /** 开着的两扇门板（左、右）各自的点区 */
  leafHits: [THREE.Mesh, THREE.Mesh];
  /** 平放的大轮，跟着车转；鼓槌别在它的辐条里 */
  big: THREE.Group;
  bigHit: THREE.Mesh;
  mallet: THREE.Group;
  /** 底箱：k = 0 关着，1 弹出来 */
  setBox(k: number): void;
  boxHit: THREE.Mesh;
  /** 箱里的中号齿轮 */
  chi: THREE.Group;
  /** 从轴上拿下来、搁在箱里红布上的那只，和它在箱里怎么躺 */
  spare: Record<Mid, THREE.Group>;
  spareAt: Record<Mid, { at: THREE.Vector3; turn: THREE.Euler }>;
  /** 用剩的那只：第八关从箱里拿走的就是它（换成哪一只的样子，show 说了算） */
  old: { root: THREE.Group; show(g: Mid): void };
  /** 碗里的铜珠：y 是离碗底多高 */
  bead: THREE.Mesh;
  beadHit: THREE.Mesh;
  /** 压着铜舌的那根杠杆：0 被珠子压着，1 翘起来 */
  setTongue(k: number): void;
  /** 木仙人（绕竖轴转；本地 +Z 是引臂） */
  figure: THREE.Group;
  figureHit: THREE.Mesh;
  /** 袖口里的木手 */
  hand: THREE.Group;
  cuffHit: THREE.Mesh;
  /** 抓着转车的地方：车辕、辕头、车尾横把、铜钩 */
  grabs: THREE.Mesh[];
  /** 铜钩四周放宽的一圈：只差对正的时候才用 */
  hookWide: THREE.Mesh;
  /** 铜钩亮几成；它眼下在世界里的哪儿 */
  hookGlow(k: number): void;
  hookAt(v: THREE.Vector3): THREE.Vector3;
  /** 木人身上亮几成 */
  glowMan(k: number): void;
  /** 握把（悬停发亮） */
  grips: THREE.Mesh[];
  train: Train;
}

/**
 * 一只足轮：毂、十八根辐、九段拼成的牙，外面一圈铁箍。
 * 辐两头粗、中段收细；牙的接缝上跨一片铜，两颗钉；毂两头套铜釭，辐根压一圈带钉的铜环。
 */
/** open：轴头从毂里穿出来（右轮，销子是另外一根）；不给就是装好了销子、封着头的 */
export function buildWheel(ctx: Ctx, side: -1 | 1, open = false): THREE.Group {
  const { mats } = ctx;
  const { lac, brass, iron } = kit4(ctx, CELL);
  const g = new THREE.Group();
  const b = new Batch(g);
  const X = Math.PI / 2;
  const N = 18, SEG = 9;
  // 牙：九段，段间留一线真的缝
  const RF = 0.905, HR = 0.055;
  for (let i = 0; i < SEG; i++) {
    const a0 = (i / SEG) * Math.PI * 2, a1 = ((i + 1) / SEG) * Math.PI * 2;
    b.put(lac, felloe(RF, HR, 0.07, a0 + 0.004, a1 - 0.004, 7), [0, 0, 0], [0, 0, 0], { wear: 1.2, tone: 0.5 + 0.08 * (i % 3) });
    // 接缝上的铜片
    for (const sx of [-1, 1]) {
      b.put(brass, bar(0.012, 0.05, 0.13, { c: 0.004 }), [sx * 0.071, RF * Math.cos(a0), RF * Math.sin(a0)], [a0, 0, 0], { tone: 0.75 });
      for (const t of [-0.045, 0.045]) b.put(brass, rivet(0.013), [sx * 0.077, RF * Math.cos(a0 + t / RF), RF * Math.sin(a0 + t / RF)], [0, 0, -sx * X], { tone: 1.1 });
    }
  }
  // 铁箍：一圈薄铁，外沿着地
  b.put(iron, felloe(0.98, 0.02, 0.058, 0, Math.PI, 26, 0.007));
  b.put(iron, felloe(0.98, 0.02, 0.058, Math.PI, Math.PI * 2, 26, 0.007));
  // 辐：入毂处宽，中段收细，入牙处又起一个肩
  const spoke = turned([[0.034, 0.16], [0.036, 0.28], [0.027, 0.4], [0.0195, 0.56], [0.021, 0.72], [0.029, 0.8], [0.031, 0.86]], 8, { oval: 0.78 });
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    b.put(lac, spoke, [0, 0, 0], [a, 0, 0], { wear: 1, tone: 0.9 + 0.12 * ((i * 7) % 5) / 4 });
  }
  // 毂：中间鼓、两头收的一段木；两头铜釭、辐根两面各一圈压环
  b.put(lac, turned([[0.13, -0.17], [0.16, -0.12], [0.2, -0.05], [0.2, 0.05], [0.16, 0.12], [0.13, 0.17]], 20), [0, 0, 0], [0, 0, X], { tone: 0.55 });
  for (const sx of [-1, 1]) {
    b.put(brass, turned([[0.172, 0.06], [0.262, 0.058], [0.266, 0.066], [0.258, 0.074], [0.19, 0.084], [0.172, 0.08]], 28), [0, 0, 0], [0, 0, -sx * X], { tone: 0.72 });
    b.put(brass, turned([[0.158, 0.125], [0.172, 0.13], [0.17, 0.172], [0.15, 0.18], [0.11, 0.18]], 24), [0, 0, 0], [0, 0, -sx * X], { tone: 0.9 });
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      b.put(brass, rivet(0.0145), [sx * 0.071, Math.cos(a) * 0.236, Math.sin(a) * 0.236], [0, 0, -sx * X], { tone: 1.15 });
    }
  }
  // 车軎（轴头的铜套）和穿过它的辖：伸到碰撞框的外沿
  const w0 = 0.2, w1 = HALF_W - 1 + 0.04;
  if (!open) {
    b.put(brass, turned([[0.095, w0], [0.09, w0 + 0.02], [0.078, w1 - 0.03], [0.084, w1 - 0.02], [0.08, w1], [0, w1 + 0.004]], 18), [0, 0, 0], [0, 0, -side * X], { tone: 0.8 });
    b.put(iron, bar(0.024, 0.2, 0.034, { c: 0.006 }), [side * (w1 - 0.012 - 0.03), 0, 0]);
  }
  b.flush();
  const capMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: 0.85, roughness: 0.42 });
  useL4Tex(capMat, 'l4_wheel', { bump: 0.02 });
  if (open) {
    // 毂口：一圈铜，中间是轴穿过去的圆孔
    const ring = new THREE.Mesh(new THREE.LatheGeometry([[0.074, 0.17], [0.13, 0.176], [0.14, 0.186], [0.13, 0.196], [0.074, 0.192], [0.07, 0.18], [0.07, -0.02]].map(([r, y]) => new THREE.Vector2(r, y)), 32), capMat);
    capMat.side = THREE.DoubleSide;
    ring.rotation.z = (-side * Math.PI) / 2;
    g.add(ring);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.072, 24), new THREE.MeshStandardMaterial({ color: 0x0b0705, roughness: 0.95, side: THREE.DoubleSide }));
    hole.rotation.y = (side * Math.PI) / 2;
    hole.position.x = side * 0.1;
    hole.name = 'bore4';
    g.add(hole);
  } else {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.152, 0.03, 28), [mats.bronze, capMat, mats.bronze]);
    cap.rotation.z = (-side * Math.PI) / 2;
    cap.position.x = side * 0.19;
    g.add(cap);
  }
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
export function hairBump(): THREE.CanvasTexture {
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
    g.strokeStyle = 'rgba(30,15,8,0.92)';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(X(sx * 0.07), Y(0.13));
    g.quadraticCurveTo(X(sx * 0.27), Y(0.27), X(sx * 0.5), Y(0.17));
    g.stroke();
    // 眼：垂下来的眼睑底下一道细长的眼缝（垂目），尾梢微微上挑
    g.strokeStyle = 'rgba(16,8,5,1)';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(X(sx * 0.15), Y(-0.005));
    g.quadraticCurveTo(X(sx * 0.3), Y(0.035), X(sx * 0.48), Y(0.036));
    g.stroke();
    // 眼缝当中一点睛
    g.fillStyle = 'rgba(12,6,4,1)';
    g.beginPath();
    g.ellipse(X(sx * 0.3), Y(0.004), 7.5, 6.5, 0, 0, Math.PI * 2);
    g.fill();
    // 上睑的刻线
    g.strokeStyle = 'rgba(60,34,18,0.7)';
    g.lineWidth = 2.8;
    g.beginPath();
    g.moveTo(X(sx * 0.17), Y(0.04));
    g.quadraticCurveTo(X(sx * 0.3), Y(0.095), X(sx * 0.45), Y(0.06));
    g.stroke();
  }
  // 口：小，嘴角微收，旧朱漆只剩一点
  g.fillStyle = 'rgba(158,46,32,0.85)';
  g.beginPath();
  g.ellipse(X(0), Y(-0.49), 0.1 * S / 2, 0.045 * S / 2, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(34,14,8,0.95)';
  g.lineWidth = 3.8;
  g.beginPath();
  g.moveTo(X(-0.115), Y(-0.475));
  g.quadraticCurveTo(X(0), Y(-0.51), X(0.115), Y(-0.475));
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
export function mendNormals(geo: THREE.BufferGeometry): void {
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
export function limb(parent: THREE.Object3D, pts: THREE.Vector3[], radii: number[], mat: THREE.Material): void {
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
export function pointingHand(mat: THREE.Material): THREE.Group {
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
function buildFigure(ctx: Ctx): { outer: THREE.Group; hand: THREE.Group; cuff: THREE.Group } {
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
  const goldMat2 = gold.clone();
  goldMat2.side = THREE.DoubleSide;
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
    robeGeometry(ROBE, 14, 0.07),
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
  // 绦带和交领都贴着袍面走：左襟压右襟，斜着掖进腰带；绦带从结上垂下来，跟着褶起伏
  const ribbon = (path: (t: number) => [number, number], w: number, off: number, n: number): THREE.Mesh => {
    const p: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [y, a] = path(t), [y2, a2] = path(Math.min(1, t + 0.02)), [y1, a1] = path(Math.max(0, t - 0.02));
      // 横过带子的方向：在（弧长、高）平面里转九十度
      const da = (a2 - a1) * 0.14, dy = y2 - y1, l = Math.hypot(da, dy) || 1;
      for (const [k, h] of [[-1, 0], [-0.8, 1], [0.8, 1], [1, 0]]) p.push(...robeAt(y - ((da / l) * w * k) / 2, a + ((dy / l) * w * k) / 2 / 0.14, off * (0.3 + 0.7 * h)));
      if (i) for (let k = 0; k < 3; k++) {
        const b = i * 4 + k;
        idx.push(b - 4, b, b + 1, b - 4, b + 1, b - 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, band2);
  };
  const band2 = gold.clone();
  band2.side = THREE.DoubleSide;
  for (const sx of [-1, 1]) {
    g.add(ribbon((t) => [0.578 - 0.3 * t, X0 + sx * (0.05 + 0.13 * t)], 0.03, 0.009, 18));
    g.add(ribbon((t) => [0.864 - 0.268 * t, X0 + sx * (1.0 - 1.42 * Math.pow(t, 0.8))], 0.026, sx > 0 ? 0.013 : 0.007, 22));
  }
  const knot = add(new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 9), gold), 0, 0.584, 0.122);
  knot.scale.set(1.3, 0.9, 0.6);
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
  // 袖口里：一截小臂，臂头一圈铜箍，正中一个圆榫眼。手没了的时候，就看见这个眼
  const cuff = new THREE.Group();
  cuff.position.set(0.002, -0.006, ARM.len - 0.172);
  arm.add(cuff);
  {
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.13, 16), skin);
    fore.rotation.x = Math.PI / 2;
    fore.position.z = -0.068;
    cuff.add(fore);
    const ring = new THREE.Mesh(new THREE.LatheGeometry([[0.0115, -0.004], [0.0115, 0.005], [0.0235, 0.005], [0.0255, 0], [0.0255, -0.016], [0.022, -0.018]].map(([r, y]) => new THREE.Vector2(r, y)), 24), goldMat2);
    ring.rotation.x = Math.PI / 2;
    cuff.add(ring);
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 18), new THREE.MeshBasicMaterial({ color: 0x050302 }));
    eye.position.z = 0.0015;
    cuff.add(eye);
  }
  const hand = buildHand();
  hand.scale.setScalar(1 / FIG_S);
  hand.rotation.z = 0.5;
  hand.position.set(0.004, -0.004, ARM.len - 0.163);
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
  shadowed(outer);
  weld(outer, [hand]);
  return { outer, hand, cuff };
}

const X0 = Math.PI / 2;
/** 袍身的轮廓（下摆到领口），十四道褶 */
const ROBE: [number, number][] = [[0.215, 0.1], [0.2, 0.2], [0.165, 0.42], [0.135, 0.58], [0.15, 0.68], [0.165, 0.76], [0.15, 0.82], [0.085, 0.86], [0.05, 0.875]];
/** 袍面上的一点：高 y、方位 a（正面 = 90°），离面 off。和 robeGeometry 同一个算法 */
function robeAt(y: number, a: number, off: number): [number, number, number] {
  let i = 1;
  while (i < ROBE.length - 1 && ROBE[i][1] < y) i++;
  const [r0, y0] = ROBE[i - 1], [r1, y1] = ROBE[i];
  const r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  const k = 1 - (y - ROBE[0][1]) / (ROBE[ROBE.length - 1][1] - ROBE[0][1]);
  const f = 1 + 0.07 * k * k * Math.sin(a * 14) + 0.07 * 0.4 * k * Math.sin(a * 28 + 1.3);
  return [Math.cos(a) * (r * f + off), y, Math.sin(a) * (r * f + off) * 0.82];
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
  const flat = new THREE.Group();
  flat.scale.copy(body.scale);
  root.add(flat);

  const kit = kit4(ctx, CELL);
  const { lac, brass } = kit;
  const X = Math.PI / 2;
  // 雕花板：门扇、前板。四边由木框压着
  const panelMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.05, 0.72, 0.56), roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  useL4Tex(panelMat, 'l4_panel', { bump: 0.035 });

  // ---- 足轮
  const wheels: [THREE.Group, THREE.Group] = [buildWheel(ctx, -1), buildWheel(ctx, 1, true)];
  wheels[0].position.set(-1, AXLE_Y, 0);
  body.add(wheels[0]);
  flat.add(wheels[1]);
  const wheelHits = wheels.map((w) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R + 0.03, WHEEL_R + 0.03, 0.3, 20).rotateZ(Math.PI / 2), padMat());
    w.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];

  // ---- 车厢：车轸（底框）上立四根角柱，柱间穿枋，枋里嵌板；榫头穿出来，角上包铜
  const cab = new THREE.Group();
  body.add(cab);
  const b = new Batch(cab);
  const H = CAB.y1 - CAB.y0;
  const wallT = 0.07;
  const PX = 0.745, PZ = 1.085, PW = 0.115; // 角柱
  const RAW = { wear: 99 };
  b.put(lac, rod(0.06, 1.66, 12), [0, AXLE_Y, 0], [0, 0, X], { tone: 0.5 });
  // 右边的轴头：铜套着，头上一个扁的销眼，上下穿通
  {
    const at = (x0: number, x1: number, r: number, m: THREE.Material, tone = 0.95) => b.put(m, turned([[0, x0], [r - 0.004, x0], [r, x0 + 0.004], [r, x1 - 0.006], [r - 0.006, x1], [0, x1]], 26), [0, AXLE_Y, 0], [0, 0, -X], { tone });
    at(0.8, 1.19, 0.064, brass, 0.85);
    at(1.19, 1.28, 0.0705, brass, 1.15);
    at(0.86, 0.9, 0.088, brass, 0.8);
    const dark = new THREE.MeshBasicMaterial({ color: 0x040302 });
    for (const s of [-1, 1]) {
      const eye = box(0.042, 0.004, 0.056, dark, 0.0018);
      eye.position.set(PIN_AT.x, AXLE_Y + s * 0.0695, 0);
      cab.add(eye);
      const lip = new THREE.Mesh(new THREE.RingGeometry(0.031, 0.043, 4, 1, Math.PI / 4).rotateX(-X), goldMat());
      lip.scale.set(1, 1, 1.24);
      lip.position.set(PIN_AT.x, AXLE_Y + s * 0.0716, 0);
      if (s < 0) lip.rotation.x = Math.PI;
      cab.add(lip);
    }
  }
  // 车轸：两根顺梁、两根横梁，顺梁出头，头上套铜
  for (const sx of [-1, 1]) {
    b.bar(lac, [0.115, 0.13, 2.44], [sx * PX, 0.425, 0], { tone: 0.6, wear: 1.3 });
    for (const sz of [-1, 1]) {
      b.bar(brass, [0.13, 0.145, 0.06], [sx * PX, 0.425, sz * 1.2], { tone: 0.85 }, { c: 0.01 });
      // 横梁的榫头从顺梁外面露出来
      b.bar(lac, [0.03, 0.06, 0.055], [sx * (PX + 0.062), 0.425, sz * PZ], RAW, { c: 0.006 });
    }
  }
  for (const sz of [-1, 1]) b.bar(lac, [1.4, 0.12, 0.1], [0, 0.42, sz * PZ], { tone: 0.62 });
  b.bar(lac, [1.4, 0.09, 0.09], [0, 0.42, 0], { tone: 0.5 });
  // 底板：五块顺铺
  for (let i = 0; i < 5; i++) b.bar(lac, [0.292, 0.03, 2.06], [(i - 2) * 0.296, 0.814, 0.03], { tone: 0.55 + 0.05 * (i % 2) }, { c: 0.006 });
  {
    const f = elmFloor(1.46, 2.04, 0.3);
    f.position.set(0, 0.8302, 0.03);
    cab.add(f);
  }
  // 角柱
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      b.bar(lac, [PW, 1.56, PW], [sx * PX, 1.26, sz * PZ], { tone: 0.95, wear: 1.4 }, { c: 0.014 });
      // 上下铜包角、腰里一道铜箍，露出来的两面钉钉
      for (const [y, h] of [[0.575, 0.15], [1.225, 0.05], [1.955, 0.15]] as const) {
        b.bar(brass, [PW + 0.014, h, PW + 0.014], [sx * PX, y, sz * PZ], { tone: 0.95 }, { c: 0.008 });
        const hs = h > 0.1 ? [-0.042, 0.042] : [0];
        for (const dy of hs) {
          b.put(brass, rivet(0.013), [sx * PX, y + dy, sz * (PZ + PW / 2 + 0.007)], [sz * X, 0, 0], { tone: 1.2 });
          b.put(brass, rivet(0.013), [sx * (PX + PW / 2 + 0.007), y + dy, sz * PZ], [0, 0, -sx * X], { tone: 1.2 });
        }
      }
      // 腰枋的榫头：穿过角柱，露在前后面上
      b.bar(lac, [0.036, 0.05, 0.03], [sx * PX, 1.8, sz * (PZ + PW / 2 + 0.004)], RAW, { c: 0.005 });
      b.bar(lac, [0.03, 0.05, 0.036], [sx * (PX + PW / 2 + 0.004), 0.7, sz * PZ], RAW, { c: 0.005 });
    }
  for (const sx of [-1, 1]) {
    const x = sx * 0.752;
    // 三道枋、两根间柱
    b.bar(lac, [0.07, 0.09, 2.06], [x, 0.605, 0], { tone: 0.92 });
    b.bar(lac, [0.07, 0.06, 2.06], [x, 1.8, 0], { tone: 0.92 });
    b.bar(lac, [0.08, 0.1, 2.06], [x, 1.985, 0], { tone: 0.92 });
    for (const sz of [-1, 1]) b.bar(lac, [0.062, 1.13, 0.062], [x, 1.21, sz * 0.5], { tone: 0.92 });
    // 板：比框低一层，边上积着深色；两头的板心再起一块
    b.bar(lac, [0.026, 1.14, 0.95], [sx * 0.728, 1.21, 0], { wear: -1, tone: 0.86 }, { c: 0.002 });
    for (const sz of [-1, 1]) {
      b.bar(lac, [0.026, 1.14, 0.51], [sx * 0.728, 1.21, sz * 0.78], { wear: -1, tone: 0.8 }, { c: 0.002 });
      b.bar(lac, [0.03, 0.93, 0.32], [sx * 0.74, 1.21, sz * 0.78], { wear: 0.8, tone: 1.02 }, { c: 0.016 });
    }
    b.bar(lac, [0.026, 0.12, 2.06], [sx * 0.728, 1.882, 0], { wear: -0.8, tone: 0.75 }, { c: 0.002 });
    for (const z of [-0.74, 0, 0.74]) b.bar(lac, [0.026, 0.045, z ? 0.42 : 0.78], [sx * 0.74, 1.882, z], { wear: 0.7, tone: 1.05 }, { c: 0.01 });
    // 车帮两头：板心嵌一块雕花（和门扇同一块料），四角铜包角，上下两道枋上一排铜泡钉
    for (const sz of [-1, 1]) {
      const carve = new THREE.PlaneGeometry(0.235, 0.82);
      const uv = carve.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 0.5 + (uv.getX(i) - 0.5) * 0.44);
      const leaf = new THREE.Mesh(carve, panelMat);
      leaf.position.set(sx * 0.7565, 1.21, sz * 0.78);
      leaf.rotation.y = (sx * Math.PI) / 2;
      cab.add(leaf);
      for (const [w, h, y, z] of [[0.262, 0.012, 1.21 + 0.418, 0], [0.262, 0.012, 1.21 - 0.418, 0], [0.012, 0.848, 1.21, 0.125], [0.012, 0.848, 1.21, -0.125]] as const)
        b.bar(brass, [0.012, h, w], [sx * 0.7575, y, sz * 0.78 + z], { tone: 0.75 }, { c: 0.003 });
      for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
        const y = 1.21 + dy * 0.527, z = sz * 0.78 + dz * 0.213;
        b.bar(brass, [0.012, 0.03, 0.11], [sx * 0.745, y, z - dz * 0.03], { tone: 1 }, { c: 0.004 });
        b.bar(brass, [0.012, 0.11, 0.03], [sx * 0.745, y - dy * 0.03, z], { tone: 1 }, { c: 0.004 });
        b.put(brass, rivet(0.0105), [sx * 0.7515, y, z], [0, 0, -sx * X], { tone: 1.3 });
      }
    }
    for (const y of [0.605, 1.8]) for (let i = -4; i <= 4; i++) b.put(brass, rivet(0.0155), [sx * 0.787, y, i * 0.225], [0, 0, -sx * X], { tone: 1.15 });
    // 轴座：轴从这块料里穿出去，外面一圈铜
    b.bar(lac, [0.05, 0.3, 0.36], [sx * 0.79, AXLE_Y, 0], { tone: 0.6 }, { c: 0.02 });
    b.put(brass, turned([[0.1, 0.8], [0.15, 0.8], [0.15, 0.826], [0.1, 0.826]], 22), [0, AXLE_Y, 0], [0, 0, -sx * X], { tone: 0.8 });
    const med = sideMedallion(ctx, sx < 0 ? mats.tex.qinglong : mats.tex.baihu);
    med.position.set(sx * 0.755, CAB.y0 + H / 2 + 0.05, 0);
    med.rotation.set(0, (sx * Math.PI) / 2, 0);
    cab.add(med);
    b.put(brass, turned([[0.415, 0], [0.45, 0], [0.446, 0.02], [0.43, 0.026], [0.415, 0.018]], 40), [sx * 0.748, CAB.y0 + H / 2 + 0.05, 0], [0, 0, -sx * X], { tone: 0.6 });
  }
  // 前脸：雕花板嵌在枋里；后脸只有上槛，门占满
  {
    b.bar(lac, [1.39, 0.09, 0.075], [0, 0.605, 1.09], { tone: 0.92 });
    b.bar(lac, [1.39, 0.06, 0.075], [0, 1.8, 1.09], { tone: 0.92 });
    b.bar(lac, [1.39, 0.1, 0.08], [0, 1.985, 1.09], { tone: 0.92 });
    b.bar(lac, [1.39, 0.12, 0.026], [0, 1.882, 1.075], { wear: -0.8, tone: 0.75 }, { c: 0.002 });
    for (const x of [-0.44, 0, 0.44]) b.bar(lac, [0.36, 0.045, 0.026], [x, 1.882, 1.087], { wear: 0.7, tone: 1.05 }, { c: 0.01 });
    const w = box(1.39, 1.13, 0.03, panelMat, 0.002);
    w.position.set(0, 1.21, 1.07);
    cab.add(w);
    b.bar(lac, [1.4, 1.46, 0.02], [0, 1.26, 1.03], { wear: -1, tone: 0.55 }, { c: 0.002 });
    b.bar(lac, [1.4, 0.03, 0.09], [0, 2.026, -1.085], { tone: 0.85 }, { c: 0.008 });
    // 后脸的腰枋：上头两扇门，下头一只扁箱
    b.bar(lac, [1.39, 0.046, 0.105], [0, 0.837, -1.085], { tone: 0.95, wear: 1.5 }, { c: 0.01 });
  }
  const doorW = CAB.hw - wallT - 0.005;
  const DOOR_Y = 0.865;
  const doorH = CAB.y1 - 0.045 - DOOR_Y;
  const doors = [-1, 1].map((sx) => {
    const piv = new THREE.Group();
    piv.position.set(sx * (CAB.hw - wallT), DOOR_Y, -(CAB.hl - wallT / 2));
    const d = new Batch(piv);
    const mid = (-sx * doorW) / 2;
    // 门框：两根边梃、四根抹头；上截雕花板，腰里一条，下截素板起心
    d.bar(lac, [0.07, doorH, wallT], [-sx * 0.036, doorH / 2, 0], { tone: 0.95, wear: 1.2 });
    d.bar(lac, [0.105, doorH, wallT], [-sx * (doorW - 0.054), doorH / 2, 0], { tone: 0.95, wear: 1.2 });
    const IW = doorW - 0.17, ix = -sx * (0.07 + IW / 2);
    for (const [y, h] of [[0.045, 0.09], [0.255, 0.055], [doorH - 0.045, 0.09]] as const)
      d.bar(lac, [IW + 0.02, h, wallT - 0.008], [ix, y, 0], { tone: 0.92 });
    d.bar(lac, [IW, 0.15, 0.02], [ix, 0.158, -0.008], { wear: -1, tone: 0.8 }, { c: 0.002 });
    d.bar(lac, [IW - 0.13, 0.062, 0.026], [ix, 0.158, -0.016], { wear: 0.8, tone: 1.05 }, { c: 0.012 });
    const leaf = box(IW + 0.004, doorH - 0.365, 0.024, panelMat, 0.002);
    leaf.position.set(ix, 0.28 + (doorH - 0.365) / 2, -0.012);
    piv.add(leaf);
    // 门里面：一块衬板，上下两根穿带
    d.bar(lac, [doorW - 0.03, doorH - 0.03, 0.012], [mid, doorH / 2, wallT / 2 + 0.003], { wear: -0.7, tone: 0.62 }, { c: 0.002 });
    for (const y of [0.17, doorH - 0.17]) d.bar(lac, [doorW - 0.09, 0.055, 0.026], [mid, y, wallT / 2 + 0.018], { tone: 0.75 });
    // 拉环：铜座一只，环套在鼻子上
    const rx = -sx * (doorW - 0.06), ry = doorH * 0.55;
    const ringMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.68, 0.43, 0.2), metalness: 1, roughness: 0.28, envMapIntensity: 1.7 });
    d.put(brass, turned([[0.056, 0], [0.056, 0.008], [0.044, 0.016], [0.03, 0.017], [0.022, 0.03], [0, 0.036]], 20), [rx, ry + 0.06, -wallT / 2], [-X, 0, 0], { tone: 0.95 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.0125, 10, 28), ringMat);
    ring.position.set(rx, ry, -wallT / 2 - 0.022);
    piv.add(ring);
    // 合页：尖头的叶子两颗钉，轴筒三节
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, -0.032);
    leafShape.lineTo(0.12, -0.032);
    leafShape.quadraticCurveTo(0.17, -0.03, 0.2, 0);
    leafShape.quadraticCurveTo(0.17, 0.03, 0.12, 0.032);
    leafShape.lineTo(0, 0.032);
    leafShape.closePath();
    const strap = cut(leafShape, 0.014, 0.004, 4);
    for (const y of [0.2, doorH - 0.2]) {
      d.put(brass, strap, [-sx * 0.004, y, -wallT / 2 - 0.006], [0, sx > 0 ? Math.PI : 0, 0], { tone: 0.9 });
      for (const t of [0.05, 0.12]) d.put(brass, rivet(0.012), [-sx * t, y, -wallT / 2 - 0.012], [-X, 0, 0], { tone: 1.2 });
      for (const dy of [-0.026, 0, 0.026]) d.put(brass, rod(0.017, 0.024, 10), [sx * 0.004, y + dy, -wallT / 2 - 0.02], [0, 0, 0], { tone: 1 });
      b.bar(brass, [0.07, 0.056, 0.012], [sx * (CAB.hw - wallT + 0.045), DOOR_Y + y, -(PZ + PW / 2 + 0.004)], { tone: 0.9 }, { c: 0.004 });
      b.put(brass, rivet(0.012), [sx * (CAB.hw - wallT + 0.055), DOOR_Y + y, -(PZ + PW / 2 + 0.01)], [-X, 0, 0], { tone: 1.2 });
    }
    d.flush();
    cab.add(piv);
    return piv;
  }) as [THREE.Group, THREE.Group];
  // ---- 平放的大轮：竖轴，跟着两只足轮转。鼓槌斜着别在它的辐条里，把整辆车都别住了
  const big = new THREE.Group();
  big.position.set(0, BIG.y, BIG.z);
  cab.add(big);
  {
    const d = new Batch(big);
    const SEG = 8;
    for (let i = 0; i < SEG; i++) {
      const a0 = (i / SEG) * Math.PI * 2, a1 = ((i + 1) / SEG) * Math.PI * 2;
      d.put(lac, felloe(BIG.r - 0.028, 0.026, 0.018, a0 + 0.006, a1 - 0.006, 7, 0.007), [0, 0, 0], [0, 0, X], { tone: 0.8 + 0.1 * (i % 2), wear: 1.2 });
    }
    // 轮边一圈立着的铜齿
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      d.bar(brass, [0.022, 0.02, 0.034], [Math.sin(a) * (BIG.r - 0.028), 0.022, Math.cos(a) * (BIG.r - 0.028)], { tone: 1.25 }, { c: 0.005 }, [0, a, 0]);
    }
    const spoke = turned([[0.017, 0.08], [0.013, 0.2], [0.012, 0.5], [0.017, BIG.r - 0.05]], 8);
    for (let i = 0; i < 12; i++) d.put(lac, spoke, [0, 0, 0], [0, ((i + 0.5) / 12) * Math.PI * 2, -X, 'YZX'], { tone: 1 });
    d.put(brass, turned([[0, -0.03], [0.1, -0.03], [0.108, -0.012], [0.108, 0.018], [0.085, 0.034], [0.05, 0.05], [0, 0.05]], 24), [0, 0, 0], [0, 0, 0], { tone: 0.95 });
    d.flush();
  }
  const bigHit = padBox(1.3, 0.12, 0.42, [0, BIG.y + 0.02, -0.86], cab);
  // 鼓槌：柄尾插进辐条之间，顶住了底板，槌头歪歪地靠在齿轮前头
  const mallet = buildMallet();
  {
    const foot = new THREE.Vector3(0.24, 0.832, -0.9), up = new THREE.Vector3(-0.56, 0.82, -0.09).normalize();
    mallet.position.copy(foot).addScaledVector(up, MALLET.tail);
    mallet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
    cab.add(mallet);
  }

  // ---- 底箱：一只扁抽屉。里头铺着红布，躺着中号齿轮；从轴上拿下来的那只也搁在这儿
  const box4 = new THREE.Group();
  body.add(box4);
  const BW = 1.26, BD = 0.98, BF = -1.135;
  const chi = buildChi();
  const spare = { xiao4: buildSpare('xiao4'), da4: buildSpare('da4') };
  const old = { root: new THREE.Group(), show: (g: Mid) => old.root.children.forEach((c, i) => (c.visible = (i === 0) === (g === 'xiao4'))) };
  old.root.add(buildSpare('xiao4'), buildSpare('da4'));
  const spareAt: CarParts['spareAt'] = {
    xiao4: { at: new THREE.Vector3(0.4, 0.685, -0.93), turn: new THREE.Euler(0.82, 0.25, 0.1, 'YXZ') },
    da4: { at: new THREE.Vector3(0.2, 0.64, -0.73), turn: new THREE.Euler(-1.655, 0, 0.2, 'YXZ') },
  };
  const lid = new THREE.Group();
  {
    const d = new Batch(box4);
    const y0 = 0.492, y1 = 0.808, ym = (y0 + y1) / 2;
    // 面板：边框起一道，板心鼓起来，两头铜包角；右边一只拉环
    d.bar(lac, [BW + 0.12, y1 - y0, 0.034], [0, ym, BF], { tone: 0.9, wear: 1.4 }, { c: 0.01 });
    d.bar(lac, [BW - 0.06, 0.2, 0.02], [0, ym, BF - 0.021], { wear: -1, tone: 0.72 }, { c: 0.003 });
    d.bar(lac, [BW - 0.18, 0.125, 0.026], [0, ym, BF - 0.026], { wear: 0.9, tone: 1.08 }, { c: 0.014 });
    for (const sx of [-1, 1]) for (const [y, h] of [[y0 + 0.03, 0.056], [y1 - 0.03, 0.056]] as const) {
      d.bar(brass, [0.1, h, 0.014], [sx * (BW / 2 + 0.008), y, BF - 0.016], { tone: 0.95 }, { c: 0.004 });
      d.put(brass, rivet(0.011), [sx * (BW / 2 + 0.024), y, BF - 0.022], [-X, 0, 0], { tone: 1.2 });
    }
    d.put(brass, turned([[0.05, 0], [0.05, 0.007], [0.038, 0.014], [0.02, 0.018], [0.016, 0.03], [0, 0.034]], 20), [0.24, ym + 0.03, BF - 0.036], [-X, 0, 0], { tone: 0.95 });
    const ring = from(new THREE.TorusGeometry(0.045, 0.0095, 8, 26), 0.05);
    d.put(brass, ring, [0.24, ym - 0.012, BF - 0.058], [0.12, 0, 0], { tone: 1.1 });
    // 箱身
    d.bar(lac, [BW, 0.02, BD], [0, y0 + 0.012, BF + BD / 2], { tone: 0.6 }, { c: 0.004 });
    for (const sx of [-1, 1]) d.bar(lac, [0.026, 0.25, BD], [sx * (BW / 2 - 0.012), y0 + 0.13, BF + BD / 2], { tone: 0.72, wear: 1.3 }, { c: 0.006 });
    d.bar(lac, [BW, 0.25, 0.026], [0, y0 + 0.13, BF + BD], { tone: 0.7 }, { c: 0.006 });
    d.bar(lac, [BW - 0.04, 0.12, 0.018], [0, y0 + 0.07, BF + 0.5], { tone: 0.65 }, { c: 0.004 });
    d.flush();
    // 隔板前头垫一块薄板，上头铺着红布
    const LD = 0.45;
    lid.position.set(0, y0 + 0.078, BF + 0.485);
    box4.add(lid);
    const l = new Batch(lid);
    l.bar(lac, [BW - 0.06, 0.014, LD], [0, -0.012, -LD / 2], { tone: 0.95, wear: 1.3 }, { c: 0.004 });
    l.flush();
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(BW - 0.075, LD - 0.012, 30, 12).rotateX(-X), clothMat());
    const P = pad.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i);
      P.setY(i, 0.01 * Math.sin(x * 14 + z * 6) * Math.cos(z * 17) + 0.012);
    }
    pad.geometry.computeVertexNormals();
    pad.position.set(0, 0, -LD / 2);
    pad.receiveShadow = true;
    lid.add(pad);
    // 一边搁在布上，一边斜靠着箱帮，齿和六角的孔都看得见
    chi.position.set(-0.2, y0 + 0.19, BF + 0.24);
    chi.rotation.set(0.82, -0.2, 0.12, 'YXZ');
    box4.add(chi);
    for (const g of ['xiao4', 'da4'] as const) {
      const m = spare[g];
      m.position.copy(spareAt[g].at);
      m.rotation.copy(spareAt[g].turn);
      m.visible = false;
      box4.add(m);
    }
    old.root.visible = false;
    old.show('xiao4');
    box4.add(old.root);
  }
  const boxHit = padBox(BW + 0.16, 0.36, 0.22, [0, 0.65, BF - 0.02], box4);

  // ---- 铜碗、铜珠：一根短杠杆从腰枋底下挑出来，外头是碗，里头是压着箱面的铜舌
  const tongue = new THREE.Group();
  tongue.position.set(BOWL.x, 0.775, -1.17);
  body.add(tongue);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(BEAD_R, 32, 24), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.0, 0.72, 0.34), metalness: 1, roughness: 0.32, envMapIntensity: 1.2 }));
  {
    const d = new Batch(tongue);
    const by = BOWL.y - 0.775, bz = BOWL.z + 1.17;
    // 碗：外壁一圈莲瓣棱，碗口翻边，底下一只圈足
    d.put(brass, turned([[0.03, -0.075], [0.05, -0.075], [0.05, -0.06], [0.036, -0.052], [0.066, -0.036], [0.1, 0.0], [0.122, 0.045], [0.134, 0.052], [0.134, 0.06], [0.12, 0.062], [0.108, 0.05], [0.086, 0.008], [0.05, -0.022], [0, -0.03]], 30), [0, by, bz], [0, 0, 0], { tone: 1.1 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      d.put(brass, turned([[0.004, 0], [0.012, 0.03], [0.009, 0.07], [0, 0.085]], 6), [Math.sin(a) * 0.062, by - 0.04, bz + Math.cos(a) * 0.062], [0.62, a, 0, 'YXZ'], { tone: 1.25 });
    }
    // 碗托、弯臂、转轴，和压着箱面的那片铜舌
    d.bar(brass, [0.03, 0.02, 0.17], [0, 0.012, -0.09], { tone: 1 }, { c: 0.005 });
    d.bar(brass, [0.03, 0.2, 0.02], [0, -0.075, bz + 0.128], { tone: 1 }, { c: 0.005 }, [0.05, 0, 0]);
    d.bar(brass, [0.03, 0.018, 0.09], [0, by - 0.066, bz + 0.08], { tone: 1 }, { c: 0.005 });
    d.put(brass, rod(0.016, 0.17, 14), [0, 0.012, 0.0], [0, 0, X], { tone: 1.1 });
    for (const sx of [-1, 1]) d.bar(brass, [0.02, 0.06, 0.05], [sx * 0.05, 0.02, 0.008], { tone: 0.85 }, { c: 0.006 });
    d.bar(brass, [0.06, 0.1, 0.016], [0, -0.05, 0.012], { tone: 1.3 }, { c: 0.005, top: [0.7, 1] });
    d.flush();
    bead.position.set(0, by - 0.03 + BEAD_R, bz);
    bead.userData.rest = bead.position.clone();
    tongue.add(bead);
  }
  const beadHit = padBox(0.34, 0.34, 0.32, [0, BOWL.y - 0.745, BOWL.z + 1.17], tongue);
  // ---- 车顶：两层挑出来的檐口，中间六块板；四角铜护角
  b.bar(lac, [1.66, 0.036, 2.32], [0, 2.058, 0], { tone: 0.6 }, { c: 0.012 });
  for (const sx of [-1, 1]) b.bar(lac, [0.11, 0.04, 2.44], [sx * 0.815, 2.094, 0], { tone: 0.95, wear: 1.5 }, { c: 0.013 });
  for (const sz of [-1, 1]) b.bar(lac, [1.52, 0.04, 0.11], [0, 2.094, sz * 1.165], { tone: 0.95, wear: 1.5 }, { c: 0.013 });
  for (let i = 0; i < 6; i++) b.bar(lac, [0.248, 0.03, 2.215], [(i - 2.5) * 0.2525, 2.09, 0], { tone: 0.78 + 0.09 * ((i * 5) % 3), wear: 0.8 }, { c: 0.009 });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      b.bar(brass, [0.23, 0.01, 0.06], [sx * 0.76, 2.116, sz * 1.19], { tone: 0.95 }, { c: 0.004 });
      b.bar(brass, [0.06, 0.01, 0.23], [sx * 0.843, 2.116, sz * 1.108], { tone: 0.95 }, { c: 0.004 });
      b.bar(brass, [0.012, 0.05, 0.2], [sx * 0.872, 2.094, sz * 1.125], { tone: 0.95 }, { c: 0.004 });
      b.bar(brass, [0.2, 0.05, 0.012], [sx * 0.775, 2.094, sz * 1.222], { tone: 0.95 }, { c: 0.004 });
      for (const [x, z] of [[0.69, 1.19], [0.843, 1.19], [0.843, 1.04]] as const) b.put(brass, rivet(0.013), [sx * x, 2.12, sz * z], [0, 0, 0], { tone: 1.2 });
    }

  // ---- 后门里：齿轮架
  const train = buildTrain(ctx);
  cab.add(train.root);

  const doorHit = padBox(CAB.hw * 2, doorH + 0.02, 0.16, [0, DOOR_Y + doorH / 2, -CAB.hl - 0.02], body);

  const leafHits = doors.map((piv, i) => padBox(doorW, doorH, 0.08, [((i ? -1 : 1) * doorW) / 2, doorH / 2, 0], piv)) as [THREE.Mesh, THREE.Mesh];

  // ---- 车顶：轴套、木仙人
  b.put(brass, turned([[0.19, 0], [0.19, 0.012], [0.155, 0.02], [0.125, 0.03], [0.112, 0.06], [0.116, 0.075], [0.112, 0.09], [0.1, 0.13], [0.118, 0.15], [0.118, 0.19], [0, 0.19]], 28), [0, 2.106, MAN_Z]);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    b.put(brass, rivet(0.012), [Math.sin(a) * 0.17, 2.118, MAN_Z + Math.cos(a) * 0.17], [0, 0, 0], { tone: 1.2 });
  }
  const { outer: figure, hand, cuff } = buildFigure(ctx);
  const figPivot = new THREE.Group();
  figPivot.name = 'figPivot';
  figPivot.position.set(0, FIG_Y - 0.12, MAN_Z);
  figPivot.add(figure);
  body.add(figPivot);
  const figureHit = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.45, 12), padMat());
  figureHit.position.y = 0.8;
  figPivot.add(figureHit);
  const cuffHit = padBox(0.2, 0.2, 0.3, [0, 0, 0.04], cuff);

  // ---- 车辕：一根从车厢底前伸、往上弯的独辕，铜辕头、横握把
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, CAB.y0 - 0.06, 0.2),
    new THREE.Vector3(0, CAB.y0 - 0.04, CAB.hl),
    new THREE.Vector3(0, CAB.y0 + 0.3, CAB.hl + 0.6),
    new THREE.Vector3(0, TIP.y - 0.12, TIP.z - 0.28),
    new THREE.Vector3(0, TIP.y, TIP.z),
  ]);
  // 辕身：往辕头收细，几道铜箍；根上一块当兔，铜带连着横梁兜住
  {
    const t = new THREE.TubeGeometry(curve, 48, 1, 12, false);
    const P = t.attributes.position as THREE.BufferAttribute;
    const c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= 48; i++) {
      curve.getPointAt(i / 48, c);
      const r = 0.096 - 0.032 * (i / 48);
      for (let j = 0; j <= 12; j++) {
        const k = i * 13 + j;
        v.fromBufferAttribute(P, k).sub(c).multiplyScalar(r).add(c);
        P.setXYZ(k, v.x, v.y, v.z);
      }
    }
    const g = from(t, 0.045);
    for (let i = 0; i < g.uv.length; i += 2) [g.uv[i], g.uv[i + 1]] = [g.uv[i] * 2.4, g.uv[i + 1] * 0.5];
    b.put(lac, g, [0, 0, 0], [0, 0, 0], { tone: 0.9, wear: 1.2 });
    const Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const k of [0.5, 0.72, 0.9]) {
      const r = 0.096 - 0.032 * k + 0.006;
      curve.getPointAt(k, c);
      e.setFromQuaternion(q.setFromUnitVectors(Y, curve.getTangentAt(k, v)));
      b.put(brass, turned([[r - 0.01, -0.03], [r, -0.028], [r + 0.004, 0], [r, 0.028], [r - 0.01, 0.03]], 16), [c.x, c.y, c.z], [e.x, e.y, e.z], { tone: 0.95 });
    }
    b.bar(lac, [0.3, 0.1, 0.24], [0, 0.4, 0.93], { tone: 0.55 }, { c: 0.02 });
    b.bar(brass, [0.24, 0.022, 0.05], [0, 0.5, 1.165], { tone: 0.95 }, { c: 0.006 });
    for (const sx of [-1, 1]) {
      b.bar(brass, [0.022, 0.15, 0.05], [sx * 0.115, 0.43, 1.165], { tone: 0.95 }, { c: 0.006 });
      b.put(brass, rivet(0.014), [sx * 0.127, 0.44, 1.165], [0, 0, -sx * X], { tone: 1.2 });
    }
    b.put(brass, turned([[0.066, -0.06], [0.082, -0.055], [0.086, -0.03], [0.078, -0.01], [0.09, 0.03], [0.1, 0.09], [0.094, 0.115], [0, 0.125]], 20), [TIP.x, TIP.y, TIP.z], [X, 0, 0], { tone: 1 });
  }
  const gripAt = (p: THREE.Vector3, w: number, r: number, square = false) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), lacquerMat(0.9, true));
    m.rotation.z = Math.PI / 2;
    m.position.copy(p);
    body.add(m);
    // 车尾那根两头是方的：铜箍一道、方头一块、当中一颗平钉（和地上那颗铜珠不能长得一样）
    if (square) for (const sx of [-1, 1]) {
      const x = p.x + (sx * w) / 2;
      b.bar(brass, [0.022, r * 2.9, r * 2.9], [x - sx * 0.055, p.y, p.z], { tone: 0.8 }, { c: 0.005 });
      b.bar(lac, [0.075, r * 2.3, r * 2.3], [x - sx * 0.012, p.y, p.z], { tone: 1.1, wear: 1.5 }, { c: 0.01 });
      b.bar(brass, [0.016, r * 2.5, r * 2.5], [x + sx * 0.03, p.y, p.z], { tone: 0.9 }, { c: 0.005 });
      b.bar(brass, [0.012, r * 1.1, r * 1.1], [x + sx * 0.042, p.y, p.z], { tone: 1.15 }, { c: 0.004 }, [X / 2, 0, 0]);
    }
    else for (const sx of [-1, 1])
      b.put(brass, turned([[r * 0.9, -0.05], [r * 1.22, -0.046], [r * 1.26, 0.01], [r * 1.12, 0.03], [r * 0.6, 0.05], [0, 0.054]], 16), [p.x + (sx * w) / 2, p.y, p.z], [0, 0, -sx * X], { tone: 1 });
    return m;
  };
  const grips = [gripAt(TIP.clone().add(new THREE.Vector3(0, 0, 0.1)), 0.72, 0.05), gripAt(TAIL, 1.26, 0.05, true)];
  // 车尾横把：两只木臂从横梁底伸出来，臂头用铜带抱住横把；中间一只挂鼓车的钩
  for (const sx of [-1, 1]) {
    b.bar(lac, [0.075, 0.07, 0.36], [sx * 0.5, TAIL.y + 0.02, TAIL.z + 0.19], { tone: 0.7, wear: 1.3 });
    b.put(brass, turned([[0.062, -0.045], [0.072, -0.04], [0.072, 0.04], [0.062, 0.045]], 16), [sx * 0.5, TAIL.y, TAIL.z], [0, 0, X], { tone: 0.95 });
    b.bar(brass, [0.09, 0.085, 0.045], [sx * 0.5, TAIL.y + 0.02, TAIL.z + 0.12], { tone: 0.95 }, { c: 0.008 });
    b.bar(brass, [0.09, 0.09, 0.045], [sx * 0.5, TAIL.y + 0.02, TAIL.z + 0.3], { tone: 0.95 }, { c: 0.008 });
  }
  b.put(brass, from(new THREE.TorusGeometry(0.075, 0.024, 10, 24, Math.PI * 1.5), 0.05), [0, HOOK_Y, -TOW + 0.02], [0, X, 0]);
  const hookGlow = glowRing(0.075, 0.024, Math.PI * 1.5);
  hookGlow.position.set(0, HOOK_Y, -TOW + 0.02);
  hookGlow.rotation.y = X;
  body.add(hookGlow);
  b.bar(brass, [0.05, HOOK_Y - TAIL.y + 0.02, 0.05], [0, (HOOK_Y + TAIL.y) / 2 - 0.02, -TOW + 0.06], {}, { c: 0.01 });
  // 挂钩的臂：从横把中间伸出去，两道铜箍
  b.bar(lac, [0.07, 0.06, TOW + TAIL.z - 0.04], [0, TAIL.y - 0.005, (TAIL.z - TOW + 0.06) / 2], { tone: 0.8, wear: 1.4 }, { c: 0.012 });
  b.bar(brass, [0.085, 0.075, 0.07], [0, TAIL.y - 0.005, -TOW + 0.07], { tone: 1 }, { c: 0.01 });
  b.put(brass, turned([[0.06, -0.06], [0.072, -0.055], [0.072, 0.055], [0.06, 0.06]], 16), [0, TAIL.y, TAIL.z], [0, 0, X], { tone: 0.95 });
  b.flush();
  const shade = underShade(2.9, 3.3, 0.62);
  shade.position.y = 0.0068 / CELL;
  // 抓的点区：辕一圈粗管、横把一条
  const poleHit = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.26, 8, false), padMat());
  const tipHit = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.5, 0.5), padMat());
  tipHit.position.copy(TIP);
  const tailHit = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.32, 0.42), padMat());
  tailHit.position.copy(TAIL).add(new THREE.Vector3(0, -0.09, -0.06));
  // 铜钩和挑着它的那根臂；只差对正的时候，四周再放宽一圈
  const hookHit = padBox(0.34, 0.5, 0.5, [0, 0.42, -TOW + 0.06], body);
  const hookWide = padBox(0.8, 0.66, 0.8, [0, 0.38, -TOW + 0.02], body);
  body.add(poleHit, tipHit, tailHit);

  // ---- 右轴头上的车辖
  const pin = buildPin();
  pin.position.copy(PIN_AT);
  pin.visible = false;
  body.add(pin);
  // 靠在车旁的右轮后头，点轴头一样算
  const axleHit = padBox(0.42, 0.42, 0.42, [1.13, 1, 0], body);

  shadowed(cab);
  shadowed(body);
  shadowed(flat);
  flat.add(shade);
  // 点击区不投影；车身镜像过，射线检测要双面才点得中
  for (const h of [...wheelHits, axleHit, doorHit, figureHit, cuffHit, poleHit, tipHit, tailHit, hookHit, hookWide, bigHit, boxHit, beadHit, ...leafHits, ...train.hits, train.driveHit, ...train.armHits]) {
    h.castShadow = h.receiveShadow = false;
    (h.material as THREE.Material).side = THREE.DoubleSide;
  }

  // ---- 右轮：靠在车旁 → 立起来 → 套上轴
  const LEAN = { at: new THREE.Vector3(1.5, 0.95, 1.2), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.78, 0.38, -0.5).normalize()) };
  // 立在轴头跟前：轴头刚好含在毂口里
  const OUT = new THREE.Vector3(1.47, AXLE_Y, 0);
  const HOME = new THREE.Vector3(1, AXLE_Y, 0);
  const Q1 = new THREE.Quaternion();
  const setWheel = (k: number, lift = 0) => {
    const w = wheels[1];
    if (k >= 1) {
      w.position.copy(HOME);
      w.quaternion.copy(Q1);
      w.position.y += lift;
      return;
    }
    // 前六成：滚到轴头对面立正；后四成：往里推
    const a = Math.min(1, k / 0.6), b2 = Math.max(0, (k - 0.6) / 0.4);
    const e = a * a * (3 - 2 * a);
    w.position.lerpVectors(LEAN.at, OUT, e).lerp(HOME, b2);
    w.quaternion.slerpQuaternions(LEAN.q, Q1, e);
    w.position.y += lift;
  };
  const setTilt = (k: number) => {
    const a = TILT * k;
    body.rotation.z = a;
    // 绕左轮着地的那一点转（root 里在 +X 一格处）
    body.position.set(CELL * (1 - Math.cos(a)), -CELL * Math.sin(a), 0);
  };
  const setPin = (k: number) => {
    // 销头坐在轴上：头底离轴心 0.075
    pin.position.set(PIN_AT.x, PIN_AT.y + 0.078 + 0.34 * (1 - k), 0);
  };
  const setTongue = (k: number) => {
    tongue.rotation.x = 0.36 * k;
  };
  const setBox = (k: number) => {
    box4.position.z = -BOX_OUT * k;
    // 箱子关着，里头的齿轮躺平：斜靠着会顶穿车厢的底板
    const up = THREE.MathUtils.smoothstep(k, 0.45, 1);
    chi.rotation.x = 1.53 - 0.71 * up;
    chi.position.y = 0.612 + 0.07 * up;
  };
  weld(cab, [train.root, big, mallet, ...doors]);

  return {
    root,
    body,
    flat,
    wheels,
    wheelHits,
    axleHit,
    setWheel,
    setTilt,
    pin,
    setPin,
    doors,
    doorHit,
    leafHits,
    setDoors(k) {
      // 往外开过直角，门里面朝着站在车后的人
      doors[0].rotation.y = 2.45 * k;
      doors[1].rotation.y = -2.45 * k;
    },
    big,
    bigHit,
    mallet,
    setBox,
    boxHit,
    chi,
    old,
    spare,
    spareAt,
    bead,
    beadHit,
    setTongue,
    figure: figPivot,
    figureHit,
    hand,
    cuffHit,
    grabs: [poleHit, tipHit, tailHit, hookHit],
    hookWide,
    hookGlow: (k) => lightRing(hookGlow, k),
    hookAt: (v) => hookGlow.getWorldPosition(v),
    glowMan: goldEdge(figure, 0.012),
    grips,
    train,
  };
}
