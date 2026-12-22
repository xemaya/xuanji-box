import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, gearGeometry, hitMat, lathe, shadowed } from '../mats';
import { CAR, PAD } from './logic';
import { CELL } from './station4';
import { useL4Tex } from './tex4';

/**
 * 指南车（燕肃天圣五年之法的小样）。车的本地坐标以「格」计（root 缩放 CELL）：
 * 原点在两轮轴中点的地面上，+Z 朝车头（辕），+X 朝车右。两轮在 ±1，轮半径 1。
 *
 * 车厢里一整套（DESIGN「器物与位置」）：两只足轮各带一只立子轮（24 齿）；车厢前上两只小滑轮；
 * 左右小平轮（12 齿）挂在绳上、带铁坠子；中心大平轮（48 齿）、贯心轴，顶上木仙人。
 * 车厢后板是两扇对开的门（用户试玩第二批：原来从顶上揭盖，木仙人在顶上碍事；两侧被足轮挡着，只能从后面开）。
 * 左扇里面刻着「左折，右小平轮落；右折，左小平轮落」，右扇里面一道备件槽，卡着记里鼓车的三齿旋风轮。
 *
 * 外形照碰撞框（诚实条件 1）：轮毂外沿到 ±CAR.halfW，车厢前后到 ±1.2，辕头到 1.2 + 1.8。
 */

export const WHEEL_R = 1.0;
const AXLE_Y = WHEEL_R;
/** 车厢：横向半宽、前后半长、底、顶 */
const CAB = { hw: 0.78, hl: 1.12, y0: 0.55, y1: 2.05 };
/** 木仙人立在贯心轴顶上的高度 */
export const FIG_Y = 2.42;
/** 辕头（握把）在本地的位置 */
export const TIP = new THREE.Vector3(0, 1.62, CAR.front + CAR.shaftLen - 0.12);
/** 小平轮：平时吊起（不咬），转弯时外侧那只落下、咬上大平轮 */
const SW_X = 0.5;
const SW_HUNG_Y = 1.5;
const SW_HUNG_Z = 0.12;
const SW_UP = 0.13;

export interface CarParts {
  root: THREE.Group;
  /** 车身（缩放 CELL 的那一层） */
  body: THREE.Group;
  wheels: [THREE.Group, THREE.Group];
  /** 两只足轮的点击区（点了垫轫） */
  wheelHits: [THREE.Mesh, THREE.Mesh];
  /** 车厢后门两扇（左、右），铰在两边，往外对开 */
  doors: [THREE.Group, THREE.Group];
  doorHit: THREE.Mesh;
  /** 门上两只铜环（绳绞住以后微亮：看这里） */
  doorRings: THREE.Mesh[];
  /** 右扇备件槽里那只三齿轮（拿走就藏） */
  spare: THREE.Object3D;
  spareHit: THREE.Mesh;
  /** 后门近观里点足轮 = 往那边试折（左、右）；悬停时亮一只弯箭头 */
  testHits: [THREE.Mesh, THREE.Mesh];
  testSigns: [THREE.Sprite, THREE.Sprite];
  /** 木仙人（绕贯心轴转；本地 +Z 是引臂） */
  figure: THREE.Group;
  figureHit: THREE.Mesh;
  /** 铜辖（插在贯心轴顶的轴套上） */
  pin: THREE.Group;
  /** 辕头握把（拖它开车） */
  handle: THREE.Object3D;
  /** 整根辕的点区（和 handle 同一个拖法） */
  handleShaft: THREE.Object3D;
  /** 握把（悬停发亮） */
  grip: THREE.Mesh;
  /** 两只轫（左、右），平时挂在车厢两侧 */
  chocks: [THREE.Group, THREE.Group];
  /** 车撑：辕下一根撑木，平时收着 */
  stand: THREE.Group;
  standHit: THREE.Mesh;
  /** 车厢里：大平轮、立子轮（两只）、小平轮（两只）、绳（两根）、两只挂钩的点击区、绳交叉处的结 */
  inner: {
    big: THREE.Mesh;
    lizi: [THREE.Mesh, THREE.Mesh];
    small: [THREE.Group, THREE.Group];
    hookHits: [THREE.Mesh, THREE.Mesh];
    ropeHit: THREE.Mesh;
    cords: [THREE.Mesh, THREE.Mesh];
    hooks: [THREE.Vector3, THREE.Vector3];
    knot: THREE.Mesh;
  };
  /** 本地点 → 世界（车在哪就跟到哪） */
  at: { cabin: THREE.Vector3; figure: THREE.Vector3; tip: THREE.Vector3; inside: THREE.Vector3 };
}

/** 赤质旧漆：AI 贴图（l4_lacquer）压暗、压旧；贴图没到之前是一块深赭红 */
/** plain：素一点的漆（栏杆、门柱用，别和车身一样花） */
export function lacquerMat(dark = 1, plain = false): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0.7 * dark, 0.56 * dark, 0.5 * dark),
    roughness: 0.5,
    clearcoat: 0.3,
    clearcoatRoughness: 0.5,
  });
  m.map = null;
  // 旧漆：朱漆磨穿处露出黑漆底、断纹（l4_oldlac）；兼作一点凹凸，断纹摸得出
  useL4Tex(m, plain ? 'l4_lacquer' : 'l4_oldlac', { repeat: [1, 1], bump: 0.004 });
  return m;
}

/** 铸铜（l4_bronze）：齿轮、轴套、包角 */
export function bronzeMat(k = 1): THREE.MeshStandardMaterial {
  // 本关屋里的环境光压得很低，铜要靠反射亮：环境反射加倍、表面磨亮一点（烛光下出高光）
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.0 * k, 0.8 * k, 0.55 * k), metalness: 0.95, roughness: 0.27, envMapIntensity: 2.4 });
  useL4Tex(m, 'l4_bronze', { repeat: [1, 1], bump: 0.006 });
  return m;
}

/** 一圈齿轮：水平放（齿面朝上） */
function flatGear(teeth: number, r: number, t: number, mat: THREE.Material, hole = 0.04, rust = 0): THREE.Mesh {
  const g = gearGeometry(teeth, r, t, hole);
  // rust > 0：铸铜的齿根锈、齿尖亮（材质要开 vertexColors）。gearGeometry 的齿根、齿顶半径照它自己的算法
  if (rust > 0) {
    const add = Math.min(0.04, r * 0.22);
    patina(g, r - add * 1.1, r + add, 'xy', rust, teeth);
  }
  g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, mat);
}

/** 正面看的齿轮（XY 平面，厚度沿 Z）：n 齿、齿根半径 r0、齿顶半径 r1、齿顶占一齿的 top */
export function spurGeometry(n: number, r0: number, r1: number, t: number, top = 0.32, hole = 0.02): THREE.BufferGeometry {
  const sh = new THREE.Shape();
  const step = (Math.PI * 2) / n;
  const pts: [number, number][] = [];
  if (n <= 4) {
    // 三齿的旋风轮：三只圆鼓鼓的大齿（像三瓣），齿间一道窄谷（主 session 评审：原来的梯形齿看着像一颗四角星）
    const N = n * 40;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      let ph = ((a + step / 2) % step) / step * 2 - 1; // 齿心 0，齿谷 ±1
      ph = Math.min(1, Math.abs(ph) / 0.86);
      pts.push([r0 + (r1 - r0) * Math.pow(Math.cos((ph * Math.PI) / 2), 0.55), a]);
    }
  } else
    for (let i = 0; i < n; i++) {
      const a = i * step;
      const flank = (step * (1 - top)) / 4;
      pts.push([r0, a - step / 2], [r0, a - step * top / 2 - flank], [r1, a - step * top / 2], [r1, a + step * top / 2], [r0, a + step * top / 2 + flank]);
    }
  pts.forEach(([r, a], i) => (i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r)));
  sh.closePath();
  if (hole > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, hole, 0, Math.PI * 2, true);
    sh.holes.push(h);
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
export function castGear(n: number, r0: number, r1: number, t: number, top: number, mat: THREE.Material, slotMat: THREE.Material = slotDark, seed = 0, rust = 1): THREE.Group {
  const g = new THREE.Group();
  const gm = (mat as THREE.MeshStandardMaterial).clone();
  gm.map = castTex(r0, r1, rust, seed + n);
  g.add(new THREE.Mesh(patina(spurGeometry(n, r0, r1, t, top, 0), r0, r1, 'xy', rust, seed), gm));
  const hr = Math.max(0.022, r0 * 0.36);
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

/**
 * 记里鼓车上缺的两只小轮（第二批）：三齿的旋风轮齿大得像三瓣；十齿的小平轮齿细密。一眼分得出粗细（主 session 评审）。
 * 本地 XY 平面、厚度沿 Z；放在车身（缩放 CELL 那一层）里用。
 */
/** 两只小轮的铜：新磨亮的（和箱里旧铸铜的大轮分得开，一眼看出哪只是补上去的） */
export function polishedBronze(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86, 0.58, 0.26), metalness: 1, roughness: 0.26, envMapIntensity: 1.6, vertexColors: true });
}

export const SMALL_GEAR = { 3: { r0: 0.045, r1: 0.125, top: 0.42 }, 10: { r0: 0.072, r1: 0.094, top: 0.36 } } as const;
export function smallGear(n: 3 | 10, mat: THREE.Material): THREE.Group {
  const d = SMALL_GEAR[n];
  // 新磨的小轮：锈淡一些（和箱里旧铸铜分得开），齿尖一样亮
  const g = castGear(n, d.r0, d.r1, 0.035, d.top, mat, slotDark, n, 0.45);
  g.userData.teeth = n;
  return g;
}

/** 一只足轮：漆过的榆木辐条、轮辋，铜毂、钉一圈铁钉（l4_wheel 贴在毂盖上） */
function buildWheel(ctx: Ctx, side: -1 | 1): THREE.Group {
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
  const wei = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, CAR.halfW - 1 - 0.2 + 0.08, 12), mats.bronzeDark);
  wei.rotation.z = Math.PI / 2;
  wei.position.x = side * (0.23 + (CAR.halfW - 1 - 0.2) / 2);
  g.add(wei);
  return shadowed(g);
}

/** 木仙人的尺寸（仙人本地单位；整个仙人再放大 FIG_S）：引臂在肩高 ARM.y 平伸，指尖离轴 ARM.len */
export const FIG_S = 1.5;
export const ARM = { y: 0.8, len: 0.76 }; // 用户试玩后从 0.98 缩到 0.76：臂长合人身比例，不再像一幅挂着的幡

/** 袍子：车床外形 + 竖褶（越往下摆褶越深），褶数 pleats */
function robeGeometry(prof: [number, number][], pleats: number, depth: number, seg = 72): THREE.BufferGeometry {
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

function skinCanvas(): THREE.CanvasTexture {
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
function faceCanvas(): THREE.CanvasTexture {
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
function headGeometry(): THREE.BufferGeometry {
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
function hairGeometry(): THREE.BufferGeometry {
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
  const robe = new THREE.MeshPhysicalMaterial({ map: brocadeCanvas(), color: 0xffffff, roughness: 0.6, clearcoat: 0.35, clearcoatRoughness: 0.5, side: THREE.DoubleSide });
  const robeFront = robe.clone();
  robeFront.side = THREE.FrontSide;
  const robeIn = new THREE.MeshStandardMaterial({ color: 0x1a0d09, roughness: 0.8, side: THREE.DoubleSide });
  const robeBack = new THREE.MeshStandardMaterial({ color: 0x3a1610, roughness: 0.85, side: THREE.BackSide });
  // 浅漆木：脸、手、耳、颈
  const skin = new THREE.MeshPhysicalMaterial({ map: skinCanvas(), roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.55 });
  const faceTex = faceCanvas();
  const faceMat = new THREE.MeshPhysicalMaterial({ map: faceTex, bumpMap: faceTex, bumpScale: 0.7, roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.55 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc59a4e, metalness: 0.85, roughness: 0.35 });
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

/** 轫：一块木楔 */
function buildChock(ctx: Ctx): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.22, 0);
  s.lineTo(0.22, 0);
  s.lineTo(0.22, 0.05);
  s.lineTo(-0.22, 0.24);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false });
  geo.translate(0, 0, -0.08);
  geo.rotateY(Math.PI / 2);
  // 材质各自一份：开路时轫要微微亮（第二批），别把别处的木头、铁一起点亮
  // 挤出体的 UV 是本地坐标（0.4 宽），只取到木纹贴图里浅色的一小块，加上清漆反光，远看是一块白板：UV 放大、颜色压暗、去掉清漆
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3.5, uv.getY(i) * 3.5);
  const wm = (ctx.mats.woodDark as THREE.MeshStandardMaterial).clone();
  wm.color.multiplyScalar(0.55);
  if ('clearcoat' in wm) (wm as THREE.MeshPhysicalMaterial).clearcoat = 0;
  const m = new THREE.Mesh(geo, wm);
  g.add(m);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 6, 12), (ctx.mats.iron as THREE.MeshStandardMaterial).clone());
  ring.position.set(0, 0.12, -0.16);
  g.add(ring);
  return shadowed(g);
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
  // 包角：磨亮的铜（G5：原来铺斑驳贴图，远看只是一条暗线；边棱要在烛光下出亮边）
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
    // 点区照轮子本身的大小（冷玩评测：想点车身，常点到轮子垫上了轫——原来比轮子大一圈、厚一倍多）
    const h = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R + 0.02, WHEEL_R + 0.02, 0.34, 20), hitMat());
    h.rotation.z = Math.PI / 2;
    h.position.set(sx * 1.05, AXLE_Y, 0);
    body.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];

  // ---- 车厢：底板、四壁（漆）、四角铜包角、两侧箱板（青龙、白虎）、前后云纹板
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
    // disc 的面朝 +Z：转到朝外
    med.rotation.set(0, (sx * Math.PI) / 2, 0);
    cab.add(med);
    // 箱板外一道细框
    const fr = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.018, 6, 40), mats.bronzeDark);
    fr.rotation.y = Math.PI / 2;
    fr.position.copy(med.position).setX(sx * (CAB.hw + 0.02));
    cab.add(fr);
  }
  // 前板钉死；后板是两扇对开的门，铰在两边（第二批：从后面开，顶上的木仙人、两侧的足轮都不挡）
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
    // 门外：一只铜环拉手（靠中缝）、两片铰（靠外沿）
    const ringMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.68, 0.43, 0.2), metalness: 1, roughness: 0.28, envMapIntensity: 1.7 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.016, 8, 20), ringMat);
    ring.position.set(-sx * (doorW - 0.13), doorH * 0.55, -wallT / 2 - 0.016);
    piv.add(ring);
    doorRings.push(ring);
    for (const y of [0.18, doorH - 0.18]) {
      const hg = box(0.16, 0.06, 0.02, cornerMat, 0.005);
      hg.position.set(-sx * 0.06, y, -wallT / 2 - 0.008);
      piv.add(hg);
    }
    cab.add(piv);
    return piv;
  }) as [THREE.Group, THREE.Group];
  // 左扇里面：浅刻填墨两行（燕肃之法「只量外侧那只轮」）。车身镜像过，字要再翻一次
  {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 640;
    const g = cv.getContext('2d')!;
    g.clearRect(0, 0, 256, 640);
    g.font = '600 54px "STKaiti","KaiTi","Kaiti SC",serif';
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const cols = ['左折右小平轮落', '右折左小平轮落'];
    cols.forEach((col, i) =>
      [...col].forEach((ch, k) => {
        const x = 182 - i * 108;
        const y = 34 + k * 80;
        g.fillStyle = 'rgba(255,228,190,0.28)';
        g.fillText(ch, x + 2, y + 2);
        g.fillStyle = 'rgba(22,12,6,0.9)';
        g.fillText(ch, x, y);
      }),
    );
    const t = canvasTex(cv);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 1.15),
      new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }),
    );
    m.scale.x = -1;
    m.position.set(doorW / 2, doorH / 2 + 0.04, wallT / 2 + 0.003);
    doors[0].add(m);
  }
  // 右扇里面：一道备件槽（一块木托、两只铜卡子），卡着一只三齿的粗齿小轮
  // 备件槽紧挨车厢里那盏灯：照新磨的铜（粗糙度 0.26）会烧成一团白（冷玩评测），这一只压哑一点
  const spareMat = polishedBronze();
  spareMat.roughness = 0.5;
  spareMat.envMapIntensity = 1.0;
  spareMat.color.multiplyScalar(0.72);
  const spare = smallGear(3, spareMat);
  const spareHit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), hitMat());
  {
    const holder = box(0.36, 0.3, 0.05, darkWood, 0.01);
    holder.position.set(-doorW / 2, doorH * 0.42, wallT / 2 + 0.025);
    doors[1].add(holder);
    for (const sy of [-1, 1]) {
      const clip = box(0.05, 0.03, 0.06, cornerMat, 0.005);
      clip.position.set(-doorW / 2, doorH * 0.42 + sy * 0.13, wallT / 2 + 0.06);
      doors[1].add(clip);
    }
    spare.position.set(-doorW / 2, doorH * 0.42, wallT / 2 + 0.07);
    spare.scale.setScalar(1.15);
    doors[1].add(spare);
    spareHit.position.copy(spare.position);
    doors[1].add(spareHit);
  }
  // 包角、上沿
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
  // 车顶：一整块钉死的顶板（第二批：不再从顶上揭），中间让贯心轴穿过
  for (const sx of [-1, 1]) {
    const top = box(CAB.hw - 0.06, 0.06, CAB.hl * 2 - 0.06, lac, 0.015);
    top.position.set(sx * (CAB.hw / 2 + 0.01), CAB.y1 + 0.03, 0);
    cab.add(top);
  }
  for (const sx of [-1, 1]) {
    const r = box(0.09, 0.06, CAB.hl * 2 + 0.06, darkWood, 0.01);
    r.position.set(sx * (CAB.hw - 0.03), CAB.y1 + 0.03, 0);
    cab.add(r);
  }
  // 前后踏板：车厢前后伸到碰撞框的 ±1.2
  for (const sz of [-1, 1]) {
    const step = box(CAB.hw * 2 - 0.1, 0.05, CAR.front - CAB.hl + 0.02, darkWood, 0.01);
    step.position.set(0, CAB.y0 + 0.02, sz * (CAB.hl + (CAR.front - CAB.hl) / 2));
    cab.add(step);
  }

  // ---- 车厢里
  const inner = new THREE.Group();
  cab.add(inner);
  // 齿轮：铸铜（l4_bronze），比车身亮，凑近看出得了高光
  const gearWood = bronzeMat(1);
  gearWood.vertexColors = true;
  const bushing = bronzeMat(0.8);
  // 立子轮：竖着，套在足轮轴上（车厢里 x = ±0.5），跟着足轮转
  const lizi = [-1, 1].map((sx) => {
    const g = patina(gearGeometry(24, 0.42, 0.06, 0.06), 0.42 - 0.04 * 1.1, 0.46, 'xy', 0.8, sx);
    g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, gearWood);
    m.position.set(sx * SW_X, AXLE_Y, 0);
    inner.add(m);
    return m;
  }) as unknown as [THREE.Mesh, THREE.Mesh];
  // 大平轮：48 齿，水平，贯心轴
  // G5：铸铜——不铺斑驳贴图（凑近看像刷金漆剥落的木板），磨亮的铜面靠反射出齿尖、轮缘的亮边
  const castMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.36, 0.15), metalness: 1, roughness: 0.36, envMapIntensity: 1.3 });
  const bigMat = castMat.clone();
  bigMat.vertexColors = true;
  const big = flatGear(48, 0.62, 0.07, bigMat, 0.06, 0.8);
  big.position.set(0, SW_HUNG_Y + 0.02, SW_HUNG_Z + 0);
  inner.add(big);
  // 大平轮：铸出来的齿根缘、内缘两道凸棱，四道铜辐（看得出它在转），轮毂铜套、一圈铆钉
  for (const [r, t] of [[0.55, 0.02], [0.2, 0.016]] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 72), castMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    big.add(ring);
  }
  for (let i = 0; i < 4; i++) {
    const sp = box(0.72, 0.03, 0.055, castMat, 0.012);
    sp.rotation.y = (i * Math.PI) / 4;
    sp.position.y = 0.045;
    big.add(sp);
  }
  {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.16, 20), bushing);
    big.add(hub);
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 8), mats.iron);
      r.position.set(Math.cos(a) * 0.5, 0.01, Math.sin(a) * 0.5);
      big.add(r);
    }
  }
  // 贯心轴的承：车厢底一道横木，木上一只铜轴承；大平轮上下各一只铜套
  {
    const beam = box(CAB.hw * 2 - 0.16, 0.1, 0.16, darkWood, 0.01);
    beam.position.set(0, CAB.y0 + 0.13, SW_HUNG_Z);
    inner.add(beam);
    const brg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.1, 16), bushing);
    brg.position.set(0, CAB.y0 + 0.22, SW_HUNG_Z);
    inner.add(brg);
    const low = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, SW_HUNG_Y - CAB.y0 - 0.2, 10), mats.bronzeDark);
    low.position.set(0, (SW_HUNG_Y + CAB.y0 + 0.2) / 2, SW_HUNG_Z);
    inner.add(low);
    // 立子轮的轴：横贯车厢，两头铜套
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 14), bushing);
      c.rotation.z = Math.PI / 2;
      c.position.set(sx * (SW_X + 0.08), AXLE_Y, 0);
      inner.add(c);
    }
  }
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, FIG_Y - SW_HUNG_Y + 0.06, 12), mats.bronzeDark);
  shaft.position.set(0, (FIG_Y + SW_HUNG_Y) / 2, SW_HUNG_Z);
  inner.add(shaft);
  // 前上两只小滑轮（辕端横木下）
  const hooks: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  // 第二批：滑轮挪到车顶下、两只小平轮的正上方略前（从后门看进去，绳交叉是一个看得清的「X」，对了是两根直垂的绳）
  const pulleyY = CAB.y1 - 0.1;
  const pulleyZ = SW_HUNG_Z + 0.3;
  for (const [i, sx] of [
    [0, -1],
    [1, 1],
  ] as const) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16), mats.bronze);
    p.rotation.z = Math.PI / 2;
    p.position.set(sx * (SW_X + 0.1), pulleyY, pulleyZ);
    inner.add(p);
    const bracket = box(0.04, 0.12, 0.06, mats.bronzeDark);
    bracket.position.set(sx * (SW_X + 0.1), pulleyY + 0.06, pulleyZ);
    inner.add(bracket);
    hooks[i].set(sx * (SW_X + 0.1), pulleyY - 0.07, pulleyZ);
  }
  // 小平轮：挂在绳上，下面吊铁坠子
  // 麻绳色（冷玩评测：原来近乎米白，车厢灯下像两根白硬棍）
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x5e4a2c, roughness: 1 });
  // 两只小平轮的材质各自一份（选中时各自发亮；铜的贴图异步到，不能先建再 clone）
  const small = [0, 1].map(() => {
    const g = new THREE.Group();
    // 小平轮比大平轮暗一档（旧铜），和大平轮分得开
    const gm = bronzeMat(0.62);
    gm.vertexColors = true;
    const bm = bronzeMat(0.5);
    const im = mats.iron.clone();
    im.color.multiplyScalar(0.55);
    const w = flatGear(12, 0.2, 0.06, gm, 0.03, 0.8);
    g.add(w);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.09, 14), bm);
    g.add(sh);
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8), im);
    spindle.position.y = -0.01;
    g.add(spindle);
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12), im);
    eye.position.y = 0.1;
    g.add(eye);
    // 铁坠子：从小平轮底下吊一根短链
    const bob = new THREE.Group();
    bob.position.y = -0.04;
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4), im);
    chain.position.y = -0.08;
    bob.add(chain);
    const wt = lathe(
      [
        [0, 0],
        [0.05, 0.02],
        [0.06, 0.08],
        [0.03, 0.12],
        [0, 0.12],
      ],
      im,
      16,
    );
    wt.rotation.x = -Math.PI / 2;
    wt.position.y = -0.3;
    bob.add(wt);
    g.add(bob);
    g.userData.bob = bob;
    inner.add(g);
    return shadowed(g);
  }) as [THREE.Group, THREE.Group];
  // 挂钩的点区：小平轮顶上那只铁环（点了两根绳的下头对调）
  const hookHits = small.map((w) => {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), hitMat());
    h.position.y = 0.06;
    w.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];
  // 绳：从滑轮垂下来拴到小平轮的铁环上（拴哪只在 setClutch 里定）
  const cords = [0, 1].map((i) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), ropeMat);
    c.position.copy(hooks[i]);
    inner.add(c);
    return c;
  }) as unknown as [THREE.Mesh, THREE.Mesh];
  // 绳的点区：两根绳整段 + 两只挂钩之间（冷玩代理：点绳没反应，只认挂钩那一小块）。下沿高过立子轮、试折的点区
  const ropeHit = new THREE.Mesh(new THREE.BoxGeometry((SW_X + 0.18) * 2, pulleyY + 0.06 - (SW_HUNG_Y + 0.08), 0.5), hitMat());
  ropeHit.position.set(0, (pulleyY + 0.06 + SW_HUNG_Y + 0.08) / 2, (pulleyZ + SW_HUNG_Z) / 2);
  inner.add(ropeHit);
  // 两根绳交叉处绞成的一个结（绳交叉时才有）
  const knot = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.022, 6, 12), ropeMat);
  inner.add(knot);

  // ---- 后门近观里的「试折」：点足轮，往那边试着折一下。悬停时轮上方亮一只弯箭头（主 session 评审：点轮 = 试折要找得到）
  // 点区：从车厢里那只立子轮一直到外面的足轮（后门近观里足轮在画边上，立子轮在画里）；只到大平轮下面，不挡挂钩
  const testHits = [-1, 1].map((sx) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.45, 2.0), hitMat());
    h.position.set(sx * 0.82, 0.74, 0);
    body.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];
  const testSigns = (['L', 'R'] as const).map((side) => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 160;
    const g = cv.getContext('2d')!;
    g.strokeStyle = 'rgba(255,226,170,0.95)';
    g.fillStyle = 'rgba(255,226,170,0.95)';
    g.lineWidth = 9;
    g.lineCap = 'round';
    // 一道弯箭头：往车的这一边弯（画面是从车后看，车左就是画面左）
    const dir = side === 'L' ? -1 : 1;
    g.beginPath();
    g.arc(128, 150, 80, Math.PI + 0.5, Math.PI * 2 - 0.5);
    g.stroke();
    const a = dir < 0 ? Math.PI + 0.5 : Math.PI * 2 - 0.5;
    const tx = 128 + Math.cos(a) * 80, ty = 150 + Math.sin(a) * 80;
    g.beginPath();
    g.moveTo(tx + dir * 6, ty - 22);
    g.lineTo(tx - dir * 4, ty + 14);
    g.lineTo(tx + dir * 26, ty + 4);
    g.closePath();
    g.fill();
    g.font = '600 40px "STKaiti","KaiTi","Kaiti SC",serif';
    g.textAlign = 'center';
    g.fillText('试折', 128, 118);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(cv), transparent: true, depthTest: false, opacity: 0 }));
    sp.renderOrder = 9;
    sp.scale.set(0.22, 0.1375, 1);
    // 挂在 root 下（车身镜像过，精灵别跟着翻）：车左（本地 -X）在 root 里是 +X
    const sx = side === 'L' ? -1 : 1;
    sp.position.set(-sx * 0.55 * CELL, 1.28 * CELL, -1.0 * CELL);
    sp.visible = false;
    root.add(sp);
    return sp;
  }) as unknown as [THREE.Sprite, THREE.Sprite];
  const doorHit = new THREE.Mesh(new THREE.BoxGeometry(CAB.hw * 2, H, 0.3), hitMat());
  doorHit.position.set(0, CAB.y0 + H / 2, -CAB.hl - 0.1);
  body.add(doorHit);

  // ---- 贯心轴顶：轴套、铜辖、木仙人
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 16), cornerMat);
  collar.position.set(0, CAB.y1 + 0.17, SW_HUNG_Z);
  body.add(collar);
  const pin = new THREE.Group();
  {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 8), mats.bronze);
    rod.rotation.z = Math.PI / 2;
    pin.add(rod);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), mats.bronze);
    head.position.x = 0.18;
    pin.add(head);
  }
  pin.position.set(0, CAB.y1 + 0.17, SW_HUNG_Z);
  body.add(pin);
  const figure = buildFigure(ctx);
  const figPivot = new THREE.Group();
  figPivot.name = 'figPivot';
  figPivot.position.set(0, FIG_Y - 0.12, SW_HUNG_Z);
  figPivot.add(figure);
  body.add(figPivot);
  const figureHit = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.45, 12), hitMat());
  figureHit.position.y = 0.8;
  figPivot.add(figureHit);

  // ---- 辕：一根从车厢底前伸、往上弯的独辕，铜辕头、横握把
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, CAB.y0 + 0.1, -CAB.hl + 0.1),
    new THREE.Vector3(0, CAB.y0 + 0.08, CAB.hl),
    new THREE.Vector3(0, CAB.y0 + 0.3, CAB.hl + 0.9),
    new THREE.Vector3(0, TIP.y - 0.12, TIP.z - 0.35),
    new THREE.Vector3(0, TIP.y, TIP.z),
  ]);
  const pole = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.085, 10, false), lacquerMat(0.8));
  body.add(pole);
  const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.16, 14), cornerMat);
  capT.rotation.x = Math.PI / 2;
  capT.position.copy(TIP).add(new THREE.Vector3(0, 0, 0.04));
  body.add(capT);
  // 握把自己一份材质：鼠标停上去发亮（看得出「这里能抓」）
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, (CAR.shaftHalfW + PAD) * 2 - 0.04, 10), lacquerMat(0.5));
  grip.rotation.z = Math.PI / 2;
  grip.position.copy(TIP).add(new THREE.Vector3(0, 0, 0.1));
  body.add(grip);
  // 抓辕的点区：辕头一个大球，整根辕一圈粗管（远机位里也好抓）
  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 10), hitMat());
  handle.position.copy(TIP);
  body.add(handle);
  const handleShaft = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.5, 8, false), hitMat());
  body.add(handleShaft);

  // ---- 轫：挂在车厢两侧前角
  const chocks = [-1, 1].map((sx) => {
    const c = buildChock(ctx);
    body.add(c);
    c.userData.home = new THREE.Vector3(sx * (CAB.hw + 0.06), CAB.y0 + 0.62, CAB.hl - 0.32);
    c.position.copy(c.userData.home);
    c.rotation.set(0, 0, (sx * Math.PI) / 2);
    c.userData.homeRot = c.rotation.clone();
    return c;
  }) as [THREE.Group, THREE.Group];

  // ---- 车撑：辕下一根撑木，铰在辕前段
  const stand = new THREE.Group();
  stand.position.set(0, CAB.y0 + 0.32, CAB.hl + 1.0);
  const prop = box(0.07, 0.75, 0.07, darkWood, 0.01);
  prop.position.y = -0.37;
  stand.add(prop);
  const foot = box(0.18, 0.04, 0.12, mats.bronzeDark, 0.01);
  foot.position.y = -0.75;
  stand.add(foot);
  stand.rotation.x = -1.25;
  body.add(stand);
  const standHit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.9), hitMat());
  standHit.position.set(0, CAB.y0 + 0.2, CAB.hl + 0.8);
  body.add(standHit);

  shadowed(cab);
  shadowed(body);
  // 点击区不投影；车身镜像过，射线检测要双面才点得中
  for (const h of [...wheelHits, doorHit, figureHit, handle, handleShaft, standHit, ...hookHits, ropeHit, ...testHits, spareHit]) {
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
    testHits,
    testSigns,
    figure: figPivot,
    figureHit,
    pin,
    handle,
    handleShaft,
    grip,
    chocks,
    stand,
    standHit,
    inner: { big, lizi, small, hookHits, ropeHit, cords, hooks, knot },
    at: {
      cabin: new THREE.Vector3(0, CAB.y1, 0),
      figure: new THREE.Vector3(0, FIG_Y + 0.7, SW_HUNG_Z),
      tip: TIP.clone(),
      inside: new THREE.Vector3(0, SW_HUNG_Y - 0.15, -0.3),
    },
  };
}

/**
 * 离合的样子：fix 0 = 两根绳交叉（左滑轮的绳拴右小平轮），1 = 对调好；中间是对调的那一下（绳头提起来绕过去）。
 * drop：两只小平轮各落下多少（0 吊着不咬，1 落下咬上大平轮）；sway：坠子晃（-1..1）。
 */
export function setClutch(p: CarParts, fix: number, drop: readonly [number, number], sway = 0): void {
  const { small, hooks, cords, knot } = p.inner;
  const eyes = small.map((s, i) => {
    const sx = i === 0 ? -1 : 1;
    s.position.set(sx * SW_X, SW_HUNG_Y + SW_UP * (1 - drop[i]), SW_HUNG_Z);
    s.rotation.set(0, 0, 0);
    (s.userData.bob as THREE.Group).rotation.set(0, 0, sway * 0.35 * (i === 0 ? 1 : -1));
    return s.position.clone().add(new THREE.Vector3(0, 0.1, 0));
  });
  const ends: THREE.Vector3[] = [];
  for (const k of [0, 1] as const) {
    const to = eyes[1 - k].clone().lerp(eyes[k], fix);
    to.y += 0.12 * Math.sin(Math.PI * fix);
    to.z -= 0.15 * Math.sin(Math.PI * fix) * (k === 0 ? 1 : -1);
    ends.push(to);
    const d = to.clone().sub(hooks[k]);
    const c = cords[k];
    c.scale.y = d.length();
    c.position.copy(hooks[k]).addScaledVector(d, 0.5);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize());
  }
  // 交叉处的结：两根绳的中点之间
  knot.visible = fix < 0.15;
  if (knot.visible) {
    const m0 = hooks[0].clone().add(ends[0]).multiplyScalar(0.5);
    const m1 = hooks[1].clone().add(ends[1]).multiplyScalar(0.5);
    knot.position.copy(m0).add(m1).multiplyScalar(0.5);
    knot.rotation.set(Math.PI / 2, 0, 0);
  }
}

/** 记里鼓车（卢道隆之法的小样）：两层，下层木人击鼓、上层木人击镯；下层背后一排八颗鼓钉 */
export interface DrumCart {
  root: THREE.Group;
  hit: THREE.Mesh;
  wheels: THREE.Group[];
  /** 鼓钉（亮几颗就是走了几步） */
  nails: THREE.Mesh[];
  drummer: THREE.Group;
  /** 下层箱后板（铰在下沿，往外放下） */
  panel: THREE.Group;
  panelHit: THREE.Mesh;
  /** 两只空轴头的点区：下平轮轴、中平轮轴 */
  pegHits: { xia: THREE.Mesh; zhong: THREE.Mesh };
  /** 推一步的点区（两只足轮、短辕） */
  pushHits: THREE.Mesh[];
  /** 近观的落点（车身本地） */
  inside: THREE.Vector3;
  body: THREE.Group;
  /** 两只轴头上套着什么 */
  showFit(f: { xia: 3 | 10 | null; zhong: 3 | 10 | null }): void;
  /** 下平轮转到 a：咬得上的跟着转，咬不上的不动（套着的那只跟着自己的轴转、在对面的齿上打滑） */
  spin(a: number, f: { xia: 3 | 10 | null; zhong: 3 | 10 | null }): void;
  setNails(n: number): void;
  beat(): void;
  /** 亮着几颗鼓钉（静音时字幕报数用） */
  count(): number;
  update(dt: number): void;
}

export function buildDrumCart(ctx: Ctx): DrumCart {
  const { mats } = ctx;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(CELL);
  root.add(body);
  const lac = lacquerMat(0.9);
  const darkWood = lacquerMat(0.5);
  const R = 0.62;
  const wheels = [-1, 1].map((sx) => {
    const w = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.04, 0.045, 8, 40), darkWood);
    rim.rotation.y = Math.PI / 2;
    w.add(rim);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, R - 0.1, 5), lac);
      sp.position.set(0, Math.cos(a) * (R / 2), Math.sin(a) * (R / 2));
      sp.rotation.x = a;
      w.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 12), bronzeMat(0.8));
    hub.rotation.z = Math.PI / 2;
    w.add(hub);
    w.position.set(sx * 0.48, R, 0);
    body.add(w);
    return w;
  });
  // 下层：漆箱。后半截是一格齿轮箱，后板铰在下沿能放下（第二批）；鼓钉一排钉在后板上方那道横枋上
  const BY0 = R - 0.1, BY1 = R + 0.4, BZ = -0.75, CZ = -0.33;
  const base = box(0.8, 0.5, 0.75 - CZ, lac, 0.03);
  base.position.set(0, R + 0.15, (0.75 + CZ) / 2);
  body.add(base);
  const inkWood = lacquerMat(0.32, true);
  for (const sx of [-1, 1]) {
    const w = box(0.03, 0.5, CZ - BZ, lac, 0.008);
    w.position.set(sx * 0.385, R + 0.15, (CZ + BZ) / 2);
    body.add(w);
  }
  {
    const bot = box(0.8, 0.03, CZ - BZ, darkWood, 0.006);
    bot.position.set(0, BY0 + 0.015, (CZ + BZ) / 2);
    body.add(bot);
    const top = box(0.8, 0.04, CZ - BZ, lac, 0.006);
    top.position.set(0, BY1 - 0.02, (CZ + BZ) / 2);
    body.add(top);
    const back = box(0.76, 0.46, 0.02, inkWood, 0.004);
    back.position.set(0, R + 0.15, CZ - 0.01);
    body.add(back);
  }
  const strip = box(0.8, 0.09, 0.03, lac, 0.008);
  strip.position.set(0, BY1 - 0.045, BZ - 0.005);
  body.add(strip);
  const nails: THREE.Mesh[] = [];
  const nailOff = new THREE.MeshStandardMaterial({ color: 0x3a2a16, metalness: 0.6, roughness: 0.5 });
  for (let i = 0; i < 8; i++) {
    const n = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), nailOff.clone());
    n.position.set(-0.3 + i * (0.6 / 7), BY1 - 0.045, BZ - 0.025);
    body.add(n);
    nails.push(n);
  }
  // 后板：铰在下沿，一只铜环
  const panel = new THREE.Group();
  panel.position.set(0, BY0, BZ);
  {
    const pb = box(0.76, BY1 - BY0 - 0.1, 0.03, lac, 0.008);
    pb.position.set(0, (BY1 - BY0 - 0.1) / 2, -0.015);
    panel.add(pb);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 8, 18), mats.bronze);
    ring.position.set(0, BY1 - BY0 - 0.17, -0.04);
    panel.add(ring);
    panel.userData.ring = ring;
  }
  body.add(panel);
  const panelHit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.3), hitMat());
  panelHit.position.set(0, R + 0.15, BZ - 0.1);
  body.add(panelHit);
  // 齿轮箱里：下平轮（粗齿，最里一层）、中平轮（粗齿，中间一层）、上平轮（细齿，最外一层）。
  // 下平轮、中平轮的轴头各伸出一截，空着：旋风轮套在下平轮轴头上、和中平轮咬；小平轮套在中平轮轴头上、和上平轮咬
  const YC = R + 0.12;
  const castMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.56, 0.35, 0.16), metalness: 1, roughness: 0.4, envMapIntensity: 1.4, vertexColors: true });
  const brightMat = polishedBronze();
  const backMat = castMat.clone();
  backMat.color.multiplyScalar(0.55);
  const L0 = CZ - 0.08, L1 = CZ - 0.17, L2 = CZ - 0.26;
  const XA = -0.225, XB = XA + (SMALL_GEAR[3].r0 + SMALL_GEAR[3].r1) / 2 + 0.16, XC = XB + (SMALL_GEAR[10].r0 + SMALL_GEAR[10].r1) / 2 + 0.141;
  const xiaPing = castGear(7, 0.1, 0.15, 0.03, 0.4, backMat, slotDark, 1);
  xiaPing.position.set(XA, YC, L0);
  const zhongPing = castGear(7, 0.13, 0.19, 0.03, 0.4, castMat, slotDark, 2);
  zhongPing.position.set(XB, YC, L1);
  const shangPing = castGear(22, 0.13, 0.152, 0.03, 0.36, castMat, slotDark, 3);
  shangPing.position.set(XC, YC, L2);
  body.add(xiaPing, zhongPing, shangPing);
  // 轴：从箱里那块板伸出来，下平轮、中平轮的轴伸到外一层（空轴头）
  const ironDark = mats.iron.clone();
  ironDark.color.multiplyScalar(0.7);
  const axle = (x: number, z0: number, z1: number, r = 0.018) => {
    const a = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.abs(z1 - z0), 10), ironDark);
    a.rotation.x = Math.PI / 2;
    a.position.set(x, YC, (z0 + z1) / 2);
    body.add(a);
    return a;
  };
  axle(XA, CZ, L1 - 0.03);
  axle(XB, CZ, L2 - 0.03);
  axle(XC, CZ, L2 - 0.015, 0.022);
  // 空轴头上一圈方榫（套轮的地方），点区
  const pegAt = { xia: new THREE.Vector3(XA, YC, L1), zhong: new THREE.Vector3(XB, YC, L2) };
  const pegHits = { xia: new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), hitMat()), zhong: new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), hitMat()) };
  const fitted = { xia: new THREE.Group(), zhong: new THREE.Group() };
  for (const k of ['xia', 'zhong'] as const) {
    const sq = box(0.03, 0.03, 0.05, brightMat, 0.004);
    sq.position.copy(pegAt[k]);
    body.add(sq);
    pegHits[k].position.copy(pegAt[k]);
    body.add(pegHits[k]);
    fitted[k].position.copy(pegAt[k]);
    for (const n of [3, 10] as const) {
      const gm = smallGear(n, brightMat);
      gm.visible = false;
      fitted[k].add(gm);
    }
    body.add(fitted[k]);
  }
  const pushHits = [-1, 1].map((sx) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.06, 0.3, 16), hitMat());
    h.rotation.z = Math.PI / 2;
    h.position.set(sx * 0.48, R, 0);
    body.add(h);
    return h;
  });
  // 鼓、击鼓木人
  // 鼓面：旧皮色，边上一圈铜钉（用户试玩：原来是一张浅米色的圆片，被柱子切成白色半月，像穿模）
  const skinCv = document.createElement('canvas');
  skinCv.width = skinCv.height = 128;
  {
    const g = skinCv.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    grd.addColorStop(0, '#8a6a46');
    grd.addColorStop(0.7, '#6e5134');
    grd.addColorStop(1, '#3e2b1a');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 300; i++) {
      g.fillStyle = `rgba(30,18,10,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1);
    }
  }
  const skinMat = new THREE.MeshStandardMaterial({ map: canvasTex(skinCv), roughness: 0.85 });
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 24), [lac, skinMat, skinMat]);
  drum.rotation.x = Math.PI / 2;
  drum.position.set(0, R + 0.66, 0.2);
  body.add(drum);
  for (const sz of [-1, 1])
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const n = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), mats.bronze);
      n.position.set(Math.cos(a) * 0.225, R + 0.66 + Math.sin(a) * 0.225, 0.2 + sz * 0.1);
      body.add(n);
    }
  const drummer = new THREE.Group();
  {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.3, 10), lacquerMat(0.7));
    torso.position.y = 0.15;
    drummer.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: 0xb58d68, roughness: 0.7 }));
    head.position.y = 0.35;
    drummer.add(head);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 6), darkWood);
    stick.position.set(0.08, 0.24, 0.1);
    stick.rotation.x = 1.1;
    drummer.add(stick);
  }
  drummer.position.set(0, R + 0.4, -0.15);
  body.add(drummer);
  // 上层：小亭、镯
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.55, 6), lac);
      post.position.set(sx * 0.32, R + 0.68, sz * 0.6);
      body.add(post);
    }
  const roof = box(0.86, 0.06, 1.5, darkWood, 0.02);
  roof.position.y = R + 0.98;
  body.add(roof);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.07, 16), mats.bronze);
  bell.position.set(0, R + 1.1, 0);
  body.add(bell);
  // 短辕：往前伸，挂到指南车车尾
  const shaft = box(0.08, 0.06, 1.1, darkWood, 0.01);
  shaft.position.set(0, R - 0.05, 1.2);
  body.add(shaft);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.8, 2.2), hitMat());
  hit.position.y = 0.9;
  body.add(hit);
  shadowed(body);
  for (const h of [hit, panelHit, pegHits.xia, pegHits.zhong, ...pushHits]) h.castShadow = h.receiveShadow = false;
  const shown = (k: 'xia' | 'zhong', f: { xia: 3 | 10 | null; zhong: 3 | 10 | null }) => {
    for (const c of fitted[k].children) c.visible = c.userData.teeth === f[k];
  };

  let lit = 0;
  let swing = 0;
  return {
    root,
    hit,
    wheels,
    nails,
    drummer,
    panel,
    panelHit,
    pegHits,
    pushHits,
    inside: new THREE.Vector3(0, YC, CZ - 0.2),
    body,
    showFit(f) {
      shown('xia', f);
      shown('zhong', f);
    },
    spin(a, f) {
      xiaPing.rotation.z = a;
      fitted.xia.rotation.z = a;
      // 旋风轮（三齿）咬中平轮：中平轮反着转，按齿数比慢下来
      const zOk = f.xia === 3;
      const az = zOk ? -a * (3 / 7) : 0;
      zhongPing.rotation.z = az;
      fitted.zhong.rotation.z = az;
      shangPing.rotation.z = zOk && f.zhong === 10 ? -az * (10 / 22) : 0;
    },
    setNails(n: number) {
      lit = n;
      nails.forEach((m, i) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        const on = i < Math.min(n, 8);
        mat.color.set(on ? 0xd8a850 : 0x3a2a16);
        mat.emissive.set(on ? 0x5a3608 : 0x000000);
      });
    },
    beat() {
      swing = 1;
      this.setNails(lit + 1);
    },
    count() {
      return lit;
    },
    update(dt: number) {
      swing = Math.max(0, swing - dt * 5);
      drummer.rotation.x = -0.35 * Math.sin(swing * Math.PI);
    },
  };
}

/** 车身外沿（含外扩）的轮廓：虚影用 */
/**
 * 预演虚影：车本身的半透明剪影（先只写深度、再上色，只看得见最外一层）+ 地上一圈发光的轮廓 + 引臂指向线。
 * 克隆的是整辆车（车身镜像、木人都在里头），去掉灯、点区。
 */
export function footprintGhost(car: CarParts): THREE.Group {
  const g = new THREE.Group();
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false });
  const tint = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.26, depthWrite: false, depthFunc: THREE.LessEqualDepth });
  const src = car.root.clone(true);
  src.position.set(0, 0, 0);
  src.rotation.set(0, 0, 0);
  const drop: THREE.Object3D[] = [];
  src.traverse((o) => {
    if ((o as THREE.Light).isLight) drop.push(o);
    const m = o as THREE.Mesh;
    if (!m.isMesh) {
      if ((o as THREE.LineSegments).isLine) drop.push(o);
      return;
    }
    const mat = m.material as THREE.Material;
    if (!o.visible || mat.colorWrite === false || mat.visible === false || (mat.transparent && (mat as THREE.MeshBasicMaterial).opacity === 0)) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  const fig = src.getObjectByName('figPivot');
  if (fig) fig.name = 'ghostFig';
  // 两遍：深度、上色
  const pass2 = src.clone(true);
  src.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.material = depth;
      m.renderOrder = 4;
      m.castShadow = m.receiveShadow = false;
    }
  });
  pass2.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.material = tint;
      m.renderOrder = 5;
      m.castShadow = m.receiveShadow = false;
    }
  });
  const fig2 = pass2.getObjectByName('ghostFig');
  if (fig2) fig2.name = 'ghostFig2';
  g.add(src, pass2);
  // 地上的轮廓（格单位）
  const cell = new THREE.Group();
  const edge = new THREE.LineBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.75, depthWrite: false });
  const hw = CAR.halfW + PAD;
  const sw = CAR.shaftHalfW + PAD;
  const b0 = -(CAR.back + PAD), f0 = CAR.front, f1 = CAR.front + CAR.shaftLen + PAD;
  const pts = [
    [-hw, b0], [hw, b0], [hw, f0 + PAD], [sw, f0 + PAD], [sw, f1], [-sw, f1], [-sw, f0 + PAD], [-hw, f0 + PAD], [-hw, b0],
  ].map(([x, z]) => new THREE.Vector3(x, 0.08, z));
  const loop = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), edge);
  loop.renderOrder = 6;
  cell.add(loop);
  // 引臂指向线（木人会指哪）
  const arrow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.1), new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.85, depthWrite: false }));
  arrow.position.set(0, 0, 0.55);
  const arm = new THREE.Group();
  arm.position.y = (FIG_Y - 0.12 + FIG_S * ARM.y) + 0.02;
  arm.add(arrow);
  arm.name = 'arm';
  cell.add(arm);
  cell.scale.setScalar(CELL);
  g.add(cell);
  return g;
}

/** 浅刻的字：给车场的二十四向、门楣「午」用 */
export function engraveCanvas(chars: string[], size = 1024, ring = true): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, size, size);
  g.translate(size / 2, size / 2);
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  if (ring) {
    g.lineWidth = size * 0.006;
    for (const r of [0.47, 0.36, 0.2]) {
      g.beginPath();
      g.arc(0, 0, r * size, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.font = `600 ${size * 0.065}px "Kaiti SC","STKaiti","KaiTi",serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  chars.forEach((ch, i) => {
    // 画布朝上是北、朝右是东（世界 +X）：顺时针排
    const a = (i / chars.length) * Math.PI * 2;
    g.save();
    g.rotate(a);
    g.fillText(ch, 0, -size * 0.415);
    g.beginPath();
    g.moveTo(0, -size * 0.36);
    g.lineTo(0, -size * (ch === '午' || ch === '子' ? 0.2 : 0.3));
    g.stroke();
    g.restore();
  });
  return c;
}

export { canvasTex };
