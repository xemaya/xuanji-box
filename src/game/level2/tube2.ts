import * as THREE from 'three';
import { Pile } from '../level3/craft3';
import { canvasTex, FONT_SEAL, shadowed, type Mats } from '../mats';
import { polar, TUBE_L, TUBE_R } from './size2';
import { useL2Tex } from './tex2';

/** 金片上刻的字：这支管子等的是什么 */
const TEXT = '月过三环光入玉衡';

/** 把 uv 的两个方向对调：贴图的长边顺着管子走。flip 把绕着管子的那个方向反过来（刻的字不能是反的） */
function along(g: THREE.BufferGeometry, flip = false): THREE.BufferGeometry {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, v, flip ? 1 - u : u);
  }
  return g;
}

/** 金片：两头如意，当中一行刻字 */
function plaque(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 76;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c8973f';
  g.fillRect(0, 0, c.width, c.height);
  // 磨过的铜金：几道顺着长边的细纹
  for (let i = 0; i < 60; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,226,150,0.10)' : 'rgba(80,42,10,0.10)';
    g.fillRect(((i * 397) % 1024) - 120, (i * 23) % 76, 260, 1 + (i % 2));
  }
  g.strokeStyle = '#4a2a0c';
  g.lineWidth = 3;
  g.strokeRect(7, 7, c.width - 14, c.height - 14);
  g.fillStyle = '#2c1405';
  g.font = `600 62px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...TEXT].forEach((ch, i) => g.fillText(ch, 110 + (i * (c.width - 220)) / (TEXT.length - 1), 40));
  return canvasTex(c);
}

/** 玉衡：空心玉管，管身浮雕一条螭龙，两端包金，背面嵌一条刻字的金片。藏在承盘底下的、拿在手里的、穿进玉璧的是同一支。+Y 顺着管身 */
export function buildTube(mats: Mats): { root: THREE.Group; mat: THREE.MeshPhysicalMaterial } {
  // 玉本身的颜色、起伏都在贴图里；到之前先是一支素玉
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.52, 0.66, 0.57), roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.35, emissive: 0x9fe8c4, emissiveIntensity: 0.07 });
  // 顺着管子两条，绕着管子两面：不管从哪边看，都是一整条螭龙；两面的接缝落在两侧，不在正面
  useL2Tex(mat, 'l2_yuheng', { bump: 3, glow: true, repeat: [2, 2], offset: [0, 0.5] });
  const { gold } = mats;
  const R = TUBE_R;
  const L = TUBE_L * 2 - 0.1;
  const root = new THREE.Group();
  root.add(shadowed(new THREE.Mesh(along(new THREE.CylinderGeometry(R, R, L, 28, 1, true)), mat)));
  // 从管口望进去：里壁也是玉
  root.add(new THREE.Mesh(new THREE.CylinderGeometry(R * 0.72, R * 0.72, L, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x23392c, roughness: 0.6, side: THREE.BackSide })));
  const p = new Pile();
  for (const s of [-1, 1]) {
    const y = (v: number) => s * (TUBE_L - v);
    const line = [[R * 0.7, 0], [R * 1.14, 0], [R * 1.22, 0.014], [R * 1.1, 0.03], [R * 1.1, 0.12], [R * 1.22, 0.134], [R * 1.14, 0.15], [R * 0.98, 0.152]].map(([r, h]) => [r, y(h)] as [number, number]);
    // 截面从下往上写，面才朝外
    p.turned(gold, s > 0 ? line.reverse() : line, [0, 0, 0], 'y', 30);
    for (let i = 0; i < 12; i++) {
      const v = polar(R * 1.12, (i / 12) * Math.PI * 2, y(0.075));
      p.ball(gold, 0.0085, [v.x, v.y, v.z]);
    }
    p.hoop(gold, R * 1.04, 0.008, [0, y(0.42), 0], 'y', 24);
  }
  p.build(root);
  const text = plaque();
  const HALF = 0.62;
  const strip = new THREE.Mesh(along(new THREE.CylinderGeometry(R * 1.045, R * 1.045, 1.7, 10, 1, true, Math.PI - HALF, HALF * 2), true), new THREE.MeshStandardMaterial({ map: text, metalness: 0.7, roughness: 0.5, emissiveMap: text, emissive: 0xffc268, emissiveIntensity: 0.08 }));
  root.add(strip);
  return { root, mat };
}
