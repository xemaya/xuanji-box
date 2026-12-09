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
 * 车厢盖是左右两扇，往两边掀开（贯心轴从中缝穿过）。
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
/** 小平轮挂好时的位置、掉落时躺在底板上的位置 */
const SW_X = 0.5;
const SW_HUNG_Y = 1.5;
const SW_HUNG_Z = 0.12;

export interface CarParts {
  root: THREE.Group;
  /** 车身（缩放 CELL 的那一层） */
  body: THREE.Group;
  wheels: [THREE.Group, THREE.Group];
  /** 两只足轮的点击区（点了垫轫） */
  wheelHits: [THREE.Mesh, THREE.Mesh];
  /** 车厢盖两扇（左、右），绕外沿的铰转 */
  lids: [THREE.Group, THREE.Group];
  lidHit: THREE.Mesh;
  /** 车厢前板（铰在下沿，揭盖时放倒） */
  frontDoor: THREE.Group;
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
  /** 车厢里：大平轮、立子轮（两只）、小平轮（两只）、绳（两根）、坠子（两只）、小平轮点击区、绳点击区 */
  inner: {
    big: THREE.Mesh;
    lizi: [THREE.Mesh, THREE.Mesh];
    small: [THREE.Group, THREE.Group];
    smallHits: [THREE.Mesh, THREE.Mesh];
    cords: [THREE.Mesh, THREE.Mesh];
    cordHits: [THREE.Mesh, THREE.Mesh];
    hooks: [THREE.Vector3, THREE.Vector3];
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
function flatGear(teeth: number, r: number, t: number, mat: THREE.Material, hole = 0.04): THREE.Mesh {
  const g = gearGeometry(teeth, r, t, hole);
  g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, mat);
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
export const ARM = { y: 0.8, len: 0.98 };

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

/** 木仙人的脸：旧象牙色的漆木，细木纹，墨画眉眼、朱唇（画在头的前半，球面 u=0.25 是正前） */
/** 须纹：顺向的刻槽（凹凸用） */
function beardBump(): THREE.CanvasTexture {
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
  t.repeat.set(5, 2);
  return t;
}

function faceCanvas(): THREE.CanvasTexture {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  // 开脸：朱漆底上罩一层肉色漆（漆木俑的做法），磨处透出底下的朱
  bg.addColorStop(0, '#a8704e');
  bg.addColorStop(0.5, '#b7805a');
  bg.addColorStop(1, '#8e5238');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // 木纹：竖向细纹
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * W;
    g.strokeStyle = `rgba(${120 + Math.random() * 30},${40 + Math.random() * 20},28,${0.04 + Math.random() * 0.06})`;
    g.lineWidth = 0.6 + Math.random() * 1.2;
    g.beginPath();
    for (let y = 0; y <= H; y += 16) g.lineTo(x + Math.sin(y * 0.05 + i) * 3, y);
    g.stroke();
  }
  const cx = W * 0.25;
  // 面颊一点旧胭脂
  for (const sx of [-1, 1]) {
    const r = g.createRadialGradient(cx + sx * 36, 138, 2, cx + sx * 36, 138, 18);
    r.addColorStop(0, 'rgba(170,70,50,0.35)');
    r.addColorStop(1, 'rgba(170,70,50,0)');
    g.fillStyle = r;
    g.fillRect(cx + sx * 36 - 20, 118, 40, 40);
  }
  g.lineCap = 'round';
  for (const sx of [-1, 1]) {
    const ex = cx + sx * 30;
    // 眉：刻出的一道、墨描，尾上挑
    g.strokeStyle = 'rgba(25,16,10,0.92)';
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(ex - sx * 12, 99);
    g.quadraticCurveTo(ex, 90, ex + sx * 15, 94);
    g.stroke();
    // 眼：刻出来的细长凤眼——一道下凹的眼缝上墨（没有画上去的眼白），上睑一道深刻线、尾上挑，下睑一道浅刻
    g.fillStyle = 'rgba(22,12,8,0.95)';
    g.beginPath();
    g.moveTo(ex - sx * 12, 114);
    g.quadraticCurveTo(ex, 107, ex + sx * 13, 110);
    g.quadraticCurveTo(ex, 116, ex - sx * 12, 114);
    g.fill();
    g.strokeStyle = 'rgba(20,10,6,0.95)';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(ex - sx * 13, 113);
    g.quadraticCurveTo(ex, 103, ex + sx * 15, 108);
    g.stroke();
    g.lineWidth = 1.1;
    g.strokeStyle = 'rgba(70,30,18,0.6)';
    g.beginPath();
    g.moveTo(ex - sx * 10, 118);
    g.quadraticCurveTo(ex, 121, ex + sx * 11, 115);
    g.stroke();
    // 鼻翼两道刻线
    g.strokeStyle = 'rgba(70,42,24,0.6)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(cx + sx * 6, 126);
    g.quadraticCurveTo(cx + sx * 9, 140, cx + sx * 6, 146);
    g.stroke();
  }
  // 唇
  g.fillStyle = 'rgba(140,40,30,0.85)';
  g.beginPath();
  g.ellipse(cx, 164, 8, 2.6, 0, 0, Math.PI * 2);
  g.fill();
  return canvasTex(c);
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

/** 木仙人：莲座上一个戴冠长须的人，交领宽袖长袍，右臂平伸向前（本地 +Z）、食指指着 */
function buildFigure(ctx: Ctx): THREE.Group {
  const { mats } = ctx;
  const outer = new THREE.Group();
  const g = new THREE.Group();
  g.scale.setScalar(FIG_S);
  outer.add(g);
  // 袍：褪了色的朱漆彩绘木，镶金边；脸是旧象牙色的彩绘木
  const robe = new THREE.MeshPhysicalMaterial({ map: brocadeCanvas(), color: 0xffffff, roughness: 0.6, clearcoat: 0.35, clearcoatRoughness: 0.5, side: THREE.DoubleSide });
  const robeIn = new THREE.MeshStandardMaterial({ color: 0x1a0d09, roughness: 0.8, side: THREE.DoubleSide });
  // 漆木：旧象牙色上一层薄清漆
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xb27a56, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.45 });
  // 脸：漆木雕——眉眼、唇线是刻进去的（同一张图兼作凹凸，墨线处是刻槽），表面是磨旧的薄漆，不是亮面
  const faceTex = faceCanvas();
  const faceMat = new THREE.MeshPhysicalMaterial({ map: faceTex, bumpMap: faceTex, bumpScale: 2.6, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.45 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc59a4e, metalness: 0.85, roughness: 0.35 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0d0a08, roughness: 0.45 });
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };

  // 莲座：铜，两层莲瓣
  const seat = lathe(
    [
      [0, 0],
      [0.27, 0],
      [0.29, 0.03],
      [0.22, 0.06],
      [0.2, 0.1],
      [0, 0.1],
    ],
    mats.bronze,
    32,
  );
  seat.rotation.x = -Math.PI / 2;
  g.add(seat);
  const petalGeo = new THREE.SphereGeometry(0.06, 10, 6);
  petalGeo.scale(1, 0.55, 1.6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const p = new THREE.Mesh(petalGeo, mats.bronzeDark);
    p.position.set(Math.cos(a) * 0.22, 0.09, Math.sin(a) * 0.22);
    p.rotation.set(0, -a + Math.PI / 2, 0);
    p.rotateX(-0.55);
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
  // 下摆一圈金边
  const hem = add(new THREE.Mesh(new THREE.TorusGeometry(0.212, 0.012, 6, 40), gold), 0, 0.11, 0);
  hem.rotation.x = Math.PI / 2;
  hem.scale.set(1, 0.82, 1);
  // 腰带、垂下的绶带
  const belt = add(new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.02, 6, 28), gold), 0, 0.585, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.82, 1);
  for (const sx of [-1, 1]) {
    const sash = add(box(0.03, 0.34, 0.012, gold, 0.004), sx * 0.025, 0.42, 0.125);
    sash.rotation.set(-0.12, 0, sx * 0.05);
  }
  // 交领：左襟压右襟，两道金边在胸前斜交
  for (const sx of [-1, 1]) {
    const c = add(box(0.024, 0.2, 0.02, gold, 0.005), sx * 0.04, 0.74, 0.115);
    c.rotation.set(-0.35, 0, sx * 0.55);
  }
  // 脖子、头
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.06, 10), skin), 0, 0.89, 0);
  const headGeo = new THREE.SphereGeometry(0.075, 28, 22);
  {
    // 雕出来的脸型：脸面略平、颧骨、下巴收窄
    const pos = headGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ny = y / 0.075;
      if (z > 0) z *= 0.86 + 0.08 * Math.abs(x / 0.075);
      if (ny < -0.2) x *= 1 + (ny + 0.2) * 0.35;
      if (ny > -0.2 && ny < 0.2 && z > 0.02) x *= 1.04;
      pos.setXYZ(i, x, y, z);
    }
    headGeo.computeVertexNormals();
  }
  headGeo.scale(0.86, 1.16, 0.96); // 长脸，不是圆脸
  const head = add(new THREE.Mesh(headGeo, faceMat), 0, 0.98, 0.005);
  head.name = 'figHead';
  // 头发（后脑、两鬓）、发髻、冠、簪
  const hairGeo = new THREE.SphereGeometry(0.079, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hairGeo.rotateX(-0.9); // 发际线在额头上（不压住眉眼）
  add(new THREE.Mesh(hairGeo, black), 0, 0.99, -0.008);
  add(new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), black), 0, 1.075, -0.01);
  const guan = add(box(0.05, 0.06, 0.07, black, 0.01), 0, 1.1, -0.005);
  guan.rotation.x = 0.1;
  const zan = add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 6), gold), 0, 1.1, -0.005);
  zan.rotation.z = Math.PI / 2;
  // 脸：眉、眼、鼻、长须
  // 眉眼画在脸上（faceCanvas）；眉骨刻出一点起伏
  for (const sx of [-1, 1]) {
    const browRidge = add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 6), skin), sx * 0.026, 1.012, 0.056);
    browRidge.scale.set(1.3, 0.3, 0.55);
    // 上眼睑：刻出的一道弧棱
    const lid = add(new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0026, 5, 12, Math.PI), skin), sx * 0.025, 0.997, 0.064);
    lid.rotation.x = -0.35;
    // 耳：扁长的一片，耳垂厚
    const ear = add(new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), skin), sx * 0.066, 0.978, 0.0);
    ear.scale.set(0.45, 1.7, 0.9);
  }
  const nose = add(new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.03, 6), skin), 0, 0.978, 0.076);
  nose.rotation.x = Math.PI / 2 + 0.4;
  // 须：一整块雕出来的黑漆须——八字须两撇弯月、下巴一绺垂到胸前，刻着顺向的须纹
  {
    const hairMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0705, roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.5, bumpMap: beardBump(), bumpScale: 1.2 });
    const beard = new THREE.Shape();
    beard.moveTo(-0.021, 0);
    beard.bezierCurveTo(-0.024, -0.045, -0.012, -0.095, 0, -0.13);
    beard.bezierCurveTo(0.012, -0.095, 0.024, -0.045, 0.021, 0);
    beard.bezierCurveTo(0.01, 0.006, -0.01, 0.006, -0.021, 0);
    const bg = new THREE.ExtrudeGeometry(beard, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 3, curveSegments: 14 });
    const b = add(new THREE.Mesh(bg, hairMat), 0, 0.928, 0.052);
    b.rotation.x = -0.28; // 下端往前飘出一点，离开前胸
    for (const sx of [-1, 1]) {
      const mu = new THREE.Shape();
      mu.moveTo(0, 0);
      mu.bezierCurveTo(sx * 0.012, 0.006, sx * 0.03, 0.002, sx * 0.04, -0.016);
      mu.bezierCurveTo(sx * 0.028, -0.006, sx * 0.012, -0.004, 0, -0.005);
      mu.lineTo(0, 0);
      const mg = new THREE.ExtrudeGeometry(mu, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 2, curveSegments: 10 });
      const mm = add(new THREE.Mesh(mg, hairMat), 0, 0.955, 0.07);
      mm.scale.setScalar(1.25);
    }
  }
  void head;

  // 引臂：右肩平伸向前（本地 +Z），宽袖从肘垂下，袖口金边，伸出食指
  const arm = new THREE.Group();
  arm.position.set(0.14, ARM.y, 0);
  // 指尖落在轴线正前方：整条臂往里偏一点
  arm.rotation.y = -Math.atan2(0.14, ARM.len);
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), robe);
  arm.add(shoulder);
  // 臂：一段收口的袖筒，平伸
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.058, 0.64, 12), robe);
  upper.rotation.x = Math.PI / 2;
  upper.position.z = 0.32;
  arm.add(upper);
  // 宽袖：从小臂底下垂下来的一只大袖——半个扁椭球，袖底兜着、竖褶，袖口金边
  {
    const geo = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const a = Math.atan2(z, x);
      const depth = -y; // 0（臂下）..1（袖底）
      const fold = 1 + 0.18 * Math.sin(a * 9) * depth;
      pos.setXYZ(i, x * 0.075 * fold * (1 + 0.4 * depth), y * 0.33, z * 0.25 * fold + depth * depth * 0.06);
    }
    geo.computeVertexNormals();
    const bag = new THREE.Mesh(geo, robe);
    bag.position.set(0, -0.01, 0.42);
    arm.add(bag);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.01, 6, 20), gold);
    edge.position.z = 0.645;
    arm.add(edge);
    const cuffIn = new THREE.Mesh(new THREE.CircleGeometry(0.058, 16), robeIn);
    cuffIn.position.z = 0.642;
    arm.add(cuffIn);
  }
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.08, 10), skin);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.z = 0.68;
  arm.add(wrist);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), skin);
  hand.scale.set(0.85, 0.7, 1.3);
  hand.position.z = 0.75;
  arm.add(hand);
  const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.14, 8), skin);
  finger.rotation.x = Math.PI / 2;
  finger.position.set(0.004, 0.008, ARM.len - 0.11);
  finger.scale.set(1, 1, 1.25);
  arm.add(finger);
  g.add(arm);
  // 左臂：拢在宽袖里垂着
  const sleeve2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.46, 14, 1, true), robe);
  sleeve2.position.set(-0.165, 0.56, 0.02);
  sleeve2.rotation.z = -0.1;
  g.add(sleeve2);
  const sleeve2In = new THREE.Mesh(new THREE.CircleGeometry(0.105, 14), robeIn);
  sleeve2In.rotation.x = Math.PI / 2;
  sleeve2In.position.set(-0.188, 0.335, 0.02);
  g.add(sleeve2In);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.01, 6, 28), gold);
  rim2.rotation.x = Math.PI / 2;
  rim2.position.set(-0.188, 0.335, 0.02);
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
  const m = new THREE.Mesh(geo, ctx.mats.woodDark);
  g.add(m);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 6, 12), ctx.mats.iron);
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
    const h = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R + 0.1, WHEEL_R + 0.1, 0.5, 20), hitMat());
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
  // 后板钉死；前板是一扇门，铰在下沿，揭盖时一起往前放倒（从车头看得见滑轮、绳、小平轮）
  {
    const w = box(CAB.hw * 2 - wallT * 2, H, wallT, panelMat, 0.01);
    w.position.set(0, CAB.y0 + H / 2, -(CAB.hl - wallT / 2));
    cab.add(w);
  }
  const frontDoor = new THREE.Group();
  frontDoor.position.set(0, CAB.y0 + 0.06, CAB.hl);
  {
    const w = box(CAB.hw * 2 - wallT * 2 - 0.01, H - 0.06, wallT, panelMat, 0.01);
    w.position.set(0, (H - 0.06) / 2, -wallT / 2);
    frontDoor.add(w);
    // 门上一只铜环拉手、两片铰
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 8, 20), cornerMat);
    ring.position.set(0, H - 0.3, 0.012);
    frontDoor.add(ring);
    for (const sx of [-1, 1]) {
      const hg = box(0.16, 0.05, 0.02, cornerMat, 0.005);
      hg.position.set(sx * 0.42, 0.04, 0.008);
      frontDoor.add(hg);
    }
  }
  cab.add(frontDoor);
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
  const bushing = bronzeMat(0.8);
  // 立子轮：竖着，套在足轮轴上（车厢里 x = ±0.5），跟着足轮转
  const lizi = [-1, 1].map((sx) => {
    const g = gearGeometry(24, 0.42, 0.06, 0.06);
    g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, gearWood);
    m.position.set(sx * SW_X, AXLE_Y, 0);
    inner.add(m);
    return m;
  }) as unknown as [THREE.Mesh, THREE.Mesh];
  // 大平轮：48 齿，水平，贯心轴
  // G5：铸铜——不铺斑驳贴图（凑近看像刷金漆剥落的木板），磨亮的铜面靠反射出齿尖、轮缘的亮边
  const castMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.36, 0.15), metalness: 1, roughness: 0.36, envMapIntensity: 1.3 });
  const big = flatGear(48, 0.62, 0.07, castMat, 0.06);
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
  const pulleyY = CAB.y1 - 0.12;
  const pulleyZ = CAB.hl - 0.22;
  for (const [i, sx] of [
    [0, -1],
    [1, 1],
  ] as const) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 16), mats.bronze);
    p.rotation.z = Math.PI / 2;
    p.position.set(sx * SW_X, pulleyY, pulleyZ);
    inner.add(p);
    const bracket = box(0.04, 0.12, 0.06, mats.bronzeDark);
    bracket.position.set(sx * SW_X, pulleyY + 0.08, pulleyZ);
    inner.add(bracket);
    hooks[i].set(sx * SW_X, pulleyY - 0.08, pulleyZ);
  }
  // 小平轮：挂在绳上，下面吊铁坠子
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb59a6a, roughness: 0.95 });
  // 两只小平轮的材质各自一份（选中时各自发亮；铜的贴图异步到，不能先建再 clone）
  const small = [0, 1].map(() => {
    const g = new THREE.Group();
    // 小平轮比大平轮暗一档（旧铜），和大平轮分得开
    const gm = bronzeMat(0.62);
    const bm = bronzeMat(0.5);
    const im = mats.iron.clone();
    im.color.multiplyScalar(0.55);
    const w = flatGear(12, 0.2, 0.06, gm, 0.03);
    g.add(w);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.09, 14), bm);
    g.add(sh);
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8), im);
    spindle.position.y = 0.04;
    g.add(spindle);
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12), im);
    eye.position.y = 0.22;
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
  const smallHits = small.map((s) => {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), hitMat());
    s.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];
  // 绳：从滑轮垂下来（长短在 setCord 里改）
  const cords = [0, 1].map((i) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), ropeMat);
    c.position.copy(hooks[i]);
    inner.add(c);
    return c;
  }) as unknown as [THREE.Mesh, THREE.Mesh];
  const cordHits = [0, 1].map((i) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 8), hitMat());
    h.position.copy(hooks[i]).add(new THREE.Vector3(0, -0.35, 0));
    inner.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];

  // ---- 车厢盖：左右两扇，中缝让贯心轴穿过
  const lids = [-1, 1].map((sx) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx * CAB.hw, CAB.y1 + 0.06, 0);
    const lid = box(CAB.hw - 0.04, 0.06, CAB.hl * 2, panelMat, 0.015);
    lid.position.x = -sx * (CAB.hw / 2 + 0.02);
    pivot.add(lid);
    // 盖上一道铜边
    const edge = box(0.03, 0.07, CAB.hl * 2, mats.bronzeDark);
    edge.position.x = -sx * (CAB.hw - 0.04);
    pivot.add(edge);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mats.bronze);
    knob.position.set(-sx * (CAB.hw - 0.16), 0.05, CAB.hl - 0.25);
    pivot.add(knob);
    body.add(pivot);
    return shadowed(pivot);
  }) as [THREE.Group, THREE.Group];
  const lidHit = new THREE.Mesh(new THREE.BoxGeometry(CAB.hw * 2 + 0.2, 0.3, CAB.hl * 2 + 0.1), hitMat());
  lidHit.position.y = CAB.y1 + 0.1;
  body.add(lidHit);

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
  for (const h of [...wheelHits, lidHit, figureHit, handle, handleShaft, standHit, ...smallHits, ...cordHits]) {
    h.castShadow = h.receiveShadow = false;
    (h.material as THREE.Material).side = THREE.DoubleSide;
  }

  return {
    root,
    body,
    wheels,
    wheelHits,
    lids,
    lidHit,
    frontDoor,
    figure: figPivot,
    figureHit,
    pin,
    handle,
    handleShaft,
    grip,
    chocks,
    stand,
    standHit,
    inner: { big, lizi, small, smallHits, cords, cordHits, hooks },
    at: {
      cabin: new THREE.Vector3(0, CAB.y1, 0),
      figure: new THREE.Vector3(0, FIG_Y + 0.7, SW_HUNG_Z),
      tip: TIP.clone(),
      inside: new THREE.Vector3(0, SW_HUNG_Y - 0.2, 0.55),
    },
  };
}

/** 小平轮的位置：挂在哪根绳上（0 没挂：躺在底板上） */
export function placeSmallWheel(p: CarParts, i: 0 | 1, on: 0 | 'L' | 'R'): void {
  const s = p.inner.small[i];
  const bob = s.userData.bob as THREE.Group;
  const sx = i === 0 ? -1 : 1;
  const cord = p.inner.cords;
  if (on === 0) {
    // 掉在底板上，斜躺着
    // 掉在底板前角（大平轮挡不住，从车头上方看得见）
    s.position.set(sx * 0.46, CAB.y0 + 0.16, CAB.hl - 0.36);
    s.rotation.set(0.25 * sx, 0.6, 0.35 * sx);
    bob.rotation.set(0, 0, 0);
  } else {
    const hi = on === 'L' ? 0 : 1;
    const right = hi === i;
    const hook = p.inner.hooks[hi];
    // 挂对了：正吊在滑轮下、和大平轮咬上；挂错了：斜在另一边的绳上，坠子歪着
    s.position.set(right ? sx * SW_X : hook.x * 0.6, SW_HUNG_Y + (right ? 0 : 0.12), right ? SW_HUNG_Z : SW_HUNG_Z + 0.2);
    s.rotation.set(right ? 0 : 0.35, 0, right ? 0 : 0.45 * (hook.x > 0 ? 1 : -1));
    bob.rotation.set(0, 0, right ? 0 : -0.6 * (hook.x > 0 ? 1 : -1));
  }
  // 绳先垂一段（没挂东西）
  for (const k of [0, 1] as const) {
    const hk = p.inner.hooks[k];
    const c = cord[k];
    c.position.copy(hk);
    c.scale.y = 0.45;
    c.position.y -= 0.225;
    c.rotation.set(0, 0, 0);
  }
  s.userData.on = on;
  // 有轮挂着的那根绳，拉到轮心
  for (const k of [0, 1] as const) {
    const hk = p.inner.hooks[k];
    const tag = k === 0 ? 'L' : 'R';
    const w = p.inner.small.find((x) => x.userData.on === tag);
    if (!w) continue;
    const to = w.position.clone().add(new THREE.Vector3(0, 0.22, 0));
    const d = to.clone().sub(hk);
    const c = cord[k];
    c.scale.y = d.length();
    c.position.copy(hk).addScaledVector(d, 0.5);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize());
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
  setNails(n: number): void;
  beat(): void;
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
  // 下层：漆箱，背面一排鼓钉
  const base = box(0.8, 0.5, 1.5, lac, 0.03);
  base.position.y = R + 0.15;
  body.add(base);
  const nails: THREE.Mesh[] = [];
  const nailOff = new THREE.MeshStandardMaterial({ color: 0x3a2a16, metalness: 0.6, roughness: 0.5 });
  for (let i = 0; i < 8; i++) {
    const n = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), nailOff.clone());
    n.position.set(-0.3 + i * (0.6 / 7), R + 0.25, -0.76);
    body.add(n);
    nails.push(n);
  }
  // 鼓、击鼓木人
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.2, 24), [lac, new THREE.MeshStandardMaterial({ color: 0xc9b089, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0xc9b089, roughness: 0.8 })]);
  drum.rotation.x = Math.PI / 2;
  drum.position.set(0, R + 0.66, 0.2);
  body.add(drum);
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
  hit.castShadow = hit.receiveShadow = false;

  let lit = 0;
  let swing = 0;
  return {
    root,
    hit,
    wheels,
    nails,
    drummer,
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
