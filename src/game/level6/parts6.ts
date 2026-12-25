import * as THREE from 'three';
import type { ItemDef } from '../items';
import { canvasTex, shadowed, variant, type Mats } from '../mats';
import { blockGeometry, horn, Pile, type P3 } from '../level3/craft3';
import { buildQing } from './bells6';
import { WHEEL_R } from './size6';
import { l6Image, softSpecular, useL6Tex } from './tex6';

/**
 * 五样零件：铜叶、玉磬、金钉、木槌、凹铜镜。藏着的、拿在手里的、装回去的是同一件：都从这里造，尺寸就是机器上的尺寸。
 */

const once = <T>(make: (m: Mats) => T) => {
  const seen = new WeakMap<Mats, T>();
  return (m: Mats): T => {
    if (!seen.has(m)) seen.set(m, make(m));
    return seen.get(m)!;
  };
};

/** 一块小料：棱都倒过角，纹路按实际大小铺 */
export const chip = (w: number, h: number, d: number, c = 0.01): THREE.BufferGeometry => blockGeometry([w, h, d], c, 1.7);

/** 这一关几样小件的料：槌头的皮、绳、叶子的熟铜 */
export const stuff = once((m) => {
  const leather = new THREE.MeshStandardMaterial({ color: 0x6d3a22, roughness: 0.82 });
  const silk = new THREE.MeshStandardMaterial({ color: 0x9a2418, roughness: 0.78 });
  // 熟铜片：比铸件亮一点、匀一点
  const sheet = variant(m.bronze, { color: new THREE.Color(1.12, 0.74, 0.44), roughness: 0.52 });
  sheet.userData.grain = m.bronze.userData.grain;
  softSpecular(sheet, 0.7);
  const rod = variant(m.wood, { color: new THREE.Color(0.86, 0.62, 0.46) });
  rod.userData.grain = m.wood.userData.grain;
  return { leather, silk, sheet, rod };
});

// =====================================================================
//  铜叶
// =====================================================================

/** 叶根离轮心多远 */
export const BLADE_IN = 1.02;
export const BLADE_L = WHEEL_R - BLADE_IN;

/** 一片叶子：根在原点，叶尖朝 +y，正面朝 +z；中间微微拱起，叶尖是一道弧 */
function leaf(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 0.03, 10, 14, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2;
    const v = p.getY(i) + 0.5;
    const w = 0.2 + 0.41 * v ** 0.85;
    const y = 0.1 + v * (BLADE_L - 0.1) - 0.13 * u * u * v;
    p.setXYZ(i, u * w, y, p.getZ(i) + 0.085 * (1 - u * u) * (0.3 + 0.7 * v) - 0.02);
  }
  g.computeVertexNormals();
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 0.55 + 0.5, p.getY(i) * 0.55);
  return g;
}

/** 把一片叶子的几堆料加进 p */
export function addBlade(p: Pile, m: Mats, at?: THREE.Matrix4): void {
  const s = stuff(m);
  const put = (mat: THREE.Material, g: THREE.BufferGeometry) => p.add(mat, g, at);
  put(s.sheet, leaf());
  // 叶脊一道、两边各两道斜筋，边上卷一道细边
  put(m.gold, horn([[0, 0.06, 0.05], [0, 0.7, 0.085], [0, BLADE_L - 0.1, 0.1]], (k) => 0.026 - 0.014 * k, 10, 6));
  for (const sx of [-1, 1]) {
    for (const [y, w] of [[0.55, 0.3], [1.05, 0.42]]) put(s.sheet, horn([[0, y, 0.078], [sx * w * 0.5, y + 0.16, 0.07], [sx * w, y + 0.26, 0.035]], (k) => 0.016 - 0.009 * k, 6, 5));
    const rim: P3[] = Array.from({ length: 9 }, (_, i) => {
      const v = i / 8;
      return [sx * (0.2 + 0.41 * v ** 0.85), 0.1 + v * (BLADE_L - 0.1) - 0.13 * v, -0.005];
    });
    put(s.sheet, horn(rim, () => 0.02, 16, 6));
  }
  put(s.sheet, horn(Array.from({ length: 9 }, (_, i): P3 => [(i / 4 - 1) * 0.61, BLADE_L - 0.13 * (i / 4 - 1) ** 2, 0.03 - 0.03 * (i / 4 - 1) ** 2]), () => 0.02, 16, 6));
  // 叶根：一片厚铜舌，两颗铆钉
  const tongue = chip(0.3, 0.34, 0.07, 0.014);
  put(m.bronzeDark, tongue.translate(0, 0.05, -0.02));
  for (const x of [-0.075, 0.075]) put(m.gold, new THREE.SphereGeometry(0.034, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(x, 0.05, 0.013));
}
export function buildYe(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  addBlade(p, m);
  p.build(g);
  return g;
}

// =====================================================================
//  金钉
// =====================================================================

/** 金钉：方脚在 -y，圆头在 +y，头底在原点 */
export function addDing(p: Pile, m: Mats, at?: THREE.Matrix4): void {
  const put = (g: THREE.BufferGeometry) => p.add(m.gold, g, at);
  put(new THREE.LatheGeometry([[0.03, -0.014], [0.088, -0.012], [0.104, 0.008], [0.098, 0.04], [0.066, 0.07], [0.026, 0.083], [0, 0.085]].map(([r, y]) => new THREE.Vector2(r, y)), 18));
  put(new THREE.CylinderGeometry(0.044, 0.042, 0.2, 14).translate(0, -0.1, 0));
}
export function buildDing(m: Mats, foot = 0.3): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  addDing(p, m);
  // 方脚：上粗下细，插进方眼
  const shank = new THREE.CylinderGeometry(0.052, 0.034, foot, 4).rotateY(Math.PI / 4).translate(0, -0.2 - foot / 2, 0).toNonIndexed();
  shank.computeVertexNormals();
  p.add(m.gold, shank);
  p.build(g);
  return g;
}

// =====================================================================
//  木槌
// =====================================================================

/** 槌：上端插进铜套（原点），槌头在下面这么远，打在 -z 那一面 */
export const MALLET_L = 0.92;
export const HEAD_HALF = 0.2;
export function addMallet(p: Pile, m: Mats): void {
  const s = stuff(m);
  p.turned(s.rod, [[0, -MALLET_L - 0.1], [0.04, -MALLET_L - 0.1], [0.05, -MALLET_L + 0.1], [0.04, -0.5], [0.046, -0.12], [0.036, -0.1], [0.036, 0.06], [0, 0.06]], [0, 0, 0], 'y', 14);
  // 槌头：横着的木鼓，两头包皮，皮口压一道铜钉圈
  p.turned(s.rod, [[0.1, -0.12], [0.135, -0.11], [0.142, 0], [0.135, 0.11], [0.1, 0.12]], [0, -MALLET_L, 0], 'z', 22);
  for (const d of [-1, 1]) {
    p.turned(s.leather, d < 0 ? [[0, -HEAD_HALF], [0.08, -HEAD_HALF + 0.008], [0.13, -HEAD_HALF + 0.05], [0.146, -0.1], [0.1, -0.09]] : [[0.1, 0.09], [0.146, 0.1], [0.13, HEAD_HALF - 0.05], [0.08, HEAD_HALF - 0.008], [0, HEAD_HALF]], [0, -MALLET_L, 0], 'z', 22);
    p.hoop(m.gold, 0.143, 0.011, [0, -MALLET_L, d * 0.095], 'z', 24, 6);
  }
}
export function buildChui(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  addMallet(p, m);
  p.build(g);
  return g;
}

// =====================================================================
//  凹铜镜（阳燧）
// =====================================================================

export const SUI_R = 0.42;

/** 镜背的花：一圈火焰卷，围着一只小兽钮 */
function suiBack(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 512, 512);
  g.translate(256, 256);
  g.strokeStyle = '#ffffff';
  g.lineCap = 'round';
  for (const [r, w] of [[236, 14], [206, 5], [92, 6]]) {
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  }
  for (let i = 0; i < 12; i++) {
    g.save();
    g.rotate((i / 12) * Math.PI * 2);
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(0, -108);
    g.bezierCurveTo(46, -122, 44, -170, 8, -196);
    g.bezierCurveTo(20, -166, 2, -150, -20, -148);
    g.stroke();
    g.restore();
  }
  return c;
}

/** 凹面朝 +z；沿 r 是镜沿 */
export function buildSui(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  const R = SUI_R;
  const back = variant(m.bronze, { color: new THREE.Color(0.95, 0.76, 0.5) });
  const t = canvasTex(suiBack());
  t.colorSpace = THREE.NoColorSpace;
  // 背：微微鼓出来的一只浅碟
  const dish = new THREE.LatheGeometry([[0, -0.1], [0.12, -0.097], [0.26, -0.078], [R - 0.05, -0.036], [R, -0.012], [R, 0.022], [R - 0.012, 0.032], [R - 0.045, 0.032], [R - 0.052, 0.018]].map(([r, y]) => new THREE.Vector2(r, y)), 48).rotateX(Math.PI / 2);
  p.add(back, dish);
  p.ball(m.gold, 0.055, [0, 0, -0.115], [1.2, 0.9, 0.8]);
  p.hoop(m.gold, R - 0.024, 0.011, [0, 0, 0.034], 'z', 48, 6);
  p.build(g);
  const carved = new THREE.MeshStandardMaterial({ map: null, bumpMap: t, bumpScale: 3, color: 0x9a7340, metalness: 0.85, roughness: 0.5, side: THREE.BackSide });
  // 盘龙卧虎的浮雕（贴图 l6_yangsui）；到之前是程序画的卷草
  void l6Image('l6_yangsui').then((img) => img && carved.color.set(0xffdca8));
  useL6Tex(carved, 'l6_yangsui', { bump: 4 });
  const relief = new THREE.Mesh(new THREE.RingGeometry(0.02, R - 0.012, 40, 6), carved);
  {
    // 花贴着浅碟的弧面
    const q = relief.geometry.attributes.position;
    for (let i = 0; i < q.count; i++) q.setZ(i, -0.101 + 0.09 * (Math.hypot(q.getX(i), q.getY(i)) / R) ** 2 - 0.004);
    relief.geometry.computeVertexNormals();
    const uv = relief.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, q.getX(i) / (R * 2) + 0.5, q.getY(i) / (R * 2) + 0.5);
  }
  g.add(relief);
  // 面：磨亮的凹面。环境反射全靠它，另给一点自己的亮，暗处也认得出是镜
  const face = new THREE.Mesh(
    new THREE.LatheGeometry(Array.from({ length: 12 }, (_, i) => new THREE.Vector2((i / 11) * (R - 0.05), -0.062 + 0.078 * (i / 11) ** 2)), 48).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xffe2ad, metalness: 1, roughness: 0.16, emissive: 0x6b4a20, emissiveIntensity: 0.22, side: THREE.DoubleSide }),
  );
  face.name = '镜面';
  face.receiveShadow = true;
  g.add(face);
  return g;
}

/** 斜着摆进物品格、检视台 */
const tilt = (o: THREE.Object3D, x: number, y: number, z = 0): THREE.Object3D => {
  const g = new THREE.Group();
  o.rotation.set(x, y, z);
  g.add(o);
  return g;
};

export const PART_ITEMS6: Record<string, ItemDef> = {
  ye6: { id: 'ye6', name: '铜叶', desc: '一片扇形的薄铜叶，根上有两颗铆钉。叶尖磨得发亮，常年跟着什么东西转。', build: (m) => tilt(buildYe(m), -0.35, 0.4, 0.5) },
  qing6: {
    id: 'qing6',
    name: '玉磬',
    desc: '一块曲尺形的玉，弯角上有个孔，是挂起来敲的。玉面上用金线刻着一颗十二个尖的星，一笔连成，偏偏缺了最后一笔。',
    build: (m) => {
      const q = buildQing(m).root;
      q.scale.setScalar(0.34);
      q.position.y = 0.2;
      return shadowed(q);
    },
  },
  ding6: { id: 'ding6', name: '金钉', desc: '圆头，方脚。和鼓身上那一颗颗是一样的，头上磨得很亮。', build: (m) => tilt(buildDing(m), 0.5, 0, 0.6) },
  chui6: { id: 'chui6', name: '木槌', desc: '一支小木槌，槌头两面包着皮，柄的上端削细了，好插进套子里。', build: (m) => tilt(buildChui(m), 0.2, 0.7, 0.35) },
  sui6: { id: 'sui6', name: '凹铜镜', desc: '巴掌大的小铜镜，镜面是凹进去的，照人是倒的。对着日头，能把光聚成一点。古人用它引火，叫「阳燧」。', build: (m) => tilt(buildSui(m), -0.15, 0.45) },
  // 第八关的信物：夜里按一下案心的铜钮，它自己升起来，托着的那一枚
  ding8: { id: 'ding8', name: '金钉', desc: '圆头，方脚。那架钟里，就是它叫玉磬响的。', build: (m) => tilt(buildDing(m), 0.5, 0, 0.6) },
};
