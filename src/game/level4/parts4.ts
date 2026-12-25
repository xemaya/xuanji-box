import * as THREE from 'three';
import type { ItemDef } from '../items';
import { box, canvasTex, shadowed, type Mats } from '../mats';
import { FIG_S, pointingHand, skinCanvas } from './car4';
import { makeGear, makeWedge, polishedBronze } from './gears4';
import { type Mid, TEETH } from './logic';
import { bronzeMat, lacquerMat } from './mat4';

/**
 * 第四关的小零件：鼓槌、车辖、齿轮、木手、木楔，和用剩下、留给第八关的那只齿轮。
 * 一样东西只有一个造法：藏着的、拿在手里的、装上去的、第八关再见到的，都从这里来。单位是格（车身本地）。
 */

/** 小件共用的几种料，整关只做一份 */
const memo = new Map<string, THREE.Material>();
const once = <T extends THREE.Material>(k: string, make: () => T): T => {
  let m = memo.get(k) as T | undefined;
  if (!m) memo.set(k, (m = make()));
  return m;
};
export const clothMat = () =>
  once('cloth', () => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#8f2417';
    g.fillRect(0, 0, 128, 128);
    // 平纹布：经纬两向的细线，折痕处深一点
    for (let i = 0; i < 64; i++) {
      g.fillStyle = `rgba(${i % 2 ? '220,96,64' : '40,6,4'},0.2)`;
      g.fillRect(0, i * 2, 128, 1);
      g.fillRect(i * 2, 0, 1, 128);
    }
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = 'rgba(30,4,2,0.35)';
      g.lineWidth = 2 + (i % 3);
      g.beginPath();
      g.moveTo(i * 15, 0);
      g.bezierCurveTo(i * 15 + 8, 40, i * 15 - 8, 90, i * 15 + 5, 128);
      g.stroke();
    }
    const t = canvasTex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 2);
    return new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.6, roughness: 0.92 });
  });
export const cordMat = () => once('cord', () => new THREE.MeshStandardMaterial({ color: 0x9a7b4c, roughness: 0.95 }));
export const goldMat = () => once('gold', () => new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86, 0.6, 0.29), metalness: 1, roughness: 0.3, envMapIntensity: 1.6 }));
const handleMat = () => once('handle', () => lacquerMat(1.25, true));
const pinMat = () =>
  once('pin', () => {
    const m = bronzeMat(0.95);
    m.roughness = 0.42;
    m.envMapIntensity = 1.3;
    return m;
  });
export const skinMat = () => once('skin', () => new THREE.MeshPhysicalMaterial({ map: skinCanvas(), roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.55 }));

const lathe = (pts: [number, number][], mat: THREE.Material, seg = 20) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat);

/** 鼓槌：攥住的地方在原点，槌头朝 +Z，柄尾朝 -Z */
export const MALLET = { head: 0.36, tail: 0.28, r: 0.06 };
export function buildMallet(): THREE.Group {
  const g = new THREE.Group();
  const a = new THREE.Group();
  a.rotation.x = Math.PI / 2; // 车床件的 +Y 转到 +Z
  g.add(a);
  const { head, tail, r } = MALLET;
  // 柄：尾上一颗圆头，攥住的一段微鼓，往槌头收细
  a.add(lathe([[0, -tail], [0.017, -tail], [0.026, -tail + 0.012], [0.026, -tail + 0.028], [0.017, -tail + 0.042], [0.019, -0.08], [0.0205, 0], [0.018, 0.1], [0.014, head - r], [0, head - r]], handleMat(), 14));
  // 缠柄的麻绳、两头的铜箍
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.0205, 0.0055, 5, 16).rotateX(Math.PI / 2), cordMat());
    c.position.y = -0.19 + i * 0.0105;
    a.add(c);
  }
  for (const y of [-0.205, -0.092, head - r - 0.02]) a.add(lathe([[0.016, y - 0.008], [0.024, y - 0.006], [0.024, y + 0.006], [0.016, y + 0.008]], goldMat(), 16));
  // 槌头：红布包着，布在颈上扎紧，散开一圈
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 16), clothMat());
  ball.scale.set(1, 0.94, 1);
  ball.position.y = head;
  a.add(ball);
  const frill = new THREE.LatheGeometry([[0.016, 0], [0.034, -0.016], [0.044, -0.034]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
  const p = frill.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const ang = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + 0.16 * Math.sin(ang * 9) * Math.min(1, -p.getY(i) / 0.034);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  frill.computeVertexNormals();
  const fr = new THREE.Mesh(frill, once('cloth2', () => {
    const m = clothMat().clone();
    m.side = THREE.DoubleSide;
    return m;
  }));
  fr.position.y = head - r + 0.012;
  a.add(fr);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 18).rotateX(Math.PI / 2), cordMat());
    c.position.y = head - r + 0.004 + i * 0.009;
    a.add(c);
  }
  return shadowed(g);
}

/** 车辖：一根扁铜销，头上铸一只兽脸。销身朝 -Y，头在上 */
export const PIN = { len: 0.27, w: 0.036, d: 0.048 };
export function buildPin(): THREE.Group {
  const g = new THREE.Group();
  const m = pinMat();
  const s = new THREE.Shape();
  const { len, w, d } = PIN;
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, -len + 0.03);
  s.lineTo(w * 0.22, -len);
  s.lineTo(-w * 0.22, -len);
  s.lineTo(-w / 2, -len + 0.03);
  s.closePath();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: d - 0.008, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 2 }).translate(0, 0, -(d - 0.008) / 2), m);
  g.add(body);
  // 头：一块圆角的铜，正面（+X）起一张兽脸：眉、眼、鼻、两只角
  const block = box(0.07, 0.092, 0.104, m, 0.016);
  block.position.y = 0.042;
  g.add(block);
  const lit = goldMat();
  const dot = (x: number, y: number, z: number, r: number, sx = 0.6, sy = 1, sz = 1) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), lit);
    b.scale.set(sx, sy, sz);
    b.position.set(x, y, z);
    g.add(b);
  };
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      dot(sx * 0.036, 0.056, sz * 0.024, 0.0105);
      dot(sx * 0.034, 0.072, sz * 0.026, 0.014, 0.5, 0.45, 1.5);
    }
    dot(sx * 0.036, 0.034, 0, 0.0135, 0.8, 1.15, 0.8);
    dot(sx * 0.035, 0.012, 0, 0.012, 0.4, 0.5, 2.6);
  }
  for (const sz of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.05, 8), m);
    horn.position.set(0, 0.098, sz * 0.036);
    horn.rotation.x = sz * 0.55;
    g.add(horn);
  }
  // 尾上一个小孔，穿绳子的
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, w + 0.008, 10).rotateZ(Math.PI / 2), once('dark', () => new THREE.MeshStandardMaterial({ color: 0x140d08, roughness: 0.8 })));
  hole.position.y = -len + 0.045;
  g.add(hole);
  return shadowed(g);
}

/** 中号齿轮：六角孔。XY 平面正面看，和板上的同一只 */
export const buildChi = (): THREE.Group => shadowed(
  makeGear(
    24,
    once('chi', () => {
      // 箱子一弹开它就躺在窗光里，铜色压深，不然一团白
      const m = polishedBronze();
      m.color.multiplyScalar(0.5);
      m.roughness = 0.6;
      return m;
    }),
    1,
    'hex',
  ),
);

/**
 * 木手（格）：食指朝 +Z，手腕后头一截圆榫。大小就是木人身上那只
 */
export function buildHand(): THREE.Group {
  const g = new THREE.Group();
  const h = pointingHand(skinMat());
  h.scale.setScalar(FIG_S);
  g.add(h);
  const wrist = lathe([[0, -0.012], [0.03, -0.01], [0.031, 0.004], [0.026, 0.02], [0, 0.02]], skinMat(), 18);
  wrist.rotation.x = Math.PI / 2;
  wrist.scale.set(0.8, 1, 1);
  g.add(wrist);
  const ring = lathe([[0.024, -0.018], [0.033, -0.016], [0.033, -0.004], [0.024, -0.002]], goldMat(), 20);
  ring.rotation.x = Math.PI / 2;
  ring.scale.set(0.82, 1, 1);
  g.add(ring);
  const peg = lathe([[0, -0.085], [0.011, -0.085], [0.0145, -0.078], [0.0145, -0.01], [0, -0.01]], handleMat(), 14);
  peg.rotation.x = Math.PI / 2;
  g.add(peg);
  return shadowed(g);
}

/** 修指南车用剩的那只齿轮：从轴上拿下来，搁在底箱的红布上。小的、大的都可能是它，和架子上的同一只 */
export const buildSpare = (g: Mid): THREE.Group => shadowed(makeGear(TEETH[g], once('spare', () => {
  const m = polishedBronze();
  m.color.multiplyScalar(0.62);
  return m;
}), g === 'da4' ? 2 : 0, 'round'));
/** 这一局剩下的是哪一只（level4 填）：第八关的信物照它做 */
export const LEFT: { g: Mid } = { g: 'xiao4' };

/** 木楔只有一块：垫在轴头底下、松在地上、塞在鼓车轮前，都是它 */
export interface Wedge4 {
  root: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  hit: THREE.Mesh;
}

/** 斜着摆进物品格、检视台 */
const show = (o: THREE.Object3D, k: number, x: number, y: number, z = 0): THREE.Object3D => {
  const g = new THREE.Group();
  o.rotation.set(x, y, z);
  o.scale.setScalar(k);
  g.add(o);
  return g;
};

export const ITEMS4: Record<string, ItemDef> = {
  chui4: { id: 'chui4', name: '鼓槌', desc: '一根硬木槌，头上包着红布，柄上缠的麻绳磨得发亮。', build: () => show(buildMallet(), 1.4, 0.5, 0.95) },
  xia4: { id: 'xia4', name: '车辖', desc: '一根扁铜销，头上铸着一张小兽脸。插在车轴的眼里，轮子就掉不下来。', build: () => show(buildPin(), 2.4, 0.15, 0.75, 0.35) },
  chi4: { id: 'chi4', name: '中号齿轮', desc: '铜齿轮，二十四个齿。中间的孔是六角的。', build: () => show(makeGear(24, once('polished', polishedBronze), 4, 'hex'), 1.9, 0.2, -0.12) },
  shou4: { id: 'shou4', name: '木手', desc: '一只小木手，食指伸着，手腕后头一截圆榫。', build: () => show(buildHand(), 3, 0.25, 0.9, -0.2) },
  xie4: {
    id: 'xie4', name: '木楔', desc: '一块硬木，一头薄一头厚，厚的那头穿着一圈麻绳。',
    build: () => {
      const w = makeWedge();
      // 小图只有指甲盖大，底色又深：旧木头提亮成黄灰，棱上的油黑褪淡，麻绳是干草色，斜面和绳圈才看得清
      w.traverse((o) => {
        const e = o as THREE.Mesh, m = e.material as THREE.MeshStandardMaterial | undefined;
        if (!m) return;
        m.roughness = 1;
        m.envMapIntensity = 0.25;
        if (!m.map) return void (m.color.r > 0.02 && m.color.set(0xa58a58));
        m.color.setRGB(3.2, 3.35, 2.75);
        const c = e.geometry.attributes.color;
        for (let i = 0; i < c.count; i++) c.setXYZ(i, 0.13 + 0.87 * c.getX(i), 0.127 + 0.873 * c.getY(i), 0.115 + 0.885 * c.getZ(i));
      });
      w.position.set(0, -0.23, -0.4);
      const g = new THREE.Group();
      g.add(w);
      return show(g, 1.35, 0.4, -2.02, 0);
    },
  },
  xiao4: { id: 'xiao4', name: '小齿轮', desc: '铜齿轮，十二个齿。中间的孔是圆的。', build: () => show(makeGear(12, once('polished', polishedBronze), 0, 'round'), 2.8, 0.2, -0.12) },
  da4: { id: 'da4', name: '大齿轮', desc: '铜齿轮，三十六个齿。中间的孔是圆的。', build: () => show(makeGear(36, once('polished', polishedBronze), 2, 'round'), 1.4, 0.2, -0.12) },
  chi8: { id: 'chi8', name: '用剩的齿轮', desc: '一只铜齿轮，中间的孔是圆的。修指南车时用剩下的那只，一直收在车底的箱子里。', build: () => show(buildSpare(LEFT.g), LEFT.g === 'da4' ? 1.4 : 2.8, 0.2, -0.12) },
};

/** 物品栏图标要的料（占个形参，和别关的 build(m) 一致） */
export type { Mats };
