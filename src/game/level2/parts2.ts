import * as THREE from 'three';
import type { ItemDef } from '../items';
import { canvasTex, type Mats } from '../mats';
import { horn, Pile } from '../level3/craft3';
import { dryStock } from '../level3/parts3';
import { PEARL_R } from './dragon2';
import { CRANK_R } from './size2';
import { useL2Tex } from './tex2';
import { buildTube } from './tube2';

export { PEARL_R };

/** 第二关收在浑仪自己身上的几样零件。藏着的、拿在手里的、装回去的是同一件：都从这里造，尺寸就是仪器上的尺寸。 */

const once = <T>(make: (m: Mats) => T) => {
  const seen = new WeakMap<Mats, T>();
  return (m: Mats): T => {
    if (!seen.has(m)) seen.set(m, make(m));
    return seen.get(m)!;
  };
};

// =====================================================================
//  曲柄
// =====================================================================

/** 方套在原点（轴朝 +y，朝 -y 套上去），臂朝 +z，木握把朝 +y */
export function buildBing2(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  const s = dryStock(m);
  // 套：外头八棱、两道金箍，里头一只方眼
  p.turned(s.cast, [[0.062, -0.075], [0.098, -0.075], [0.106, -0.066], [0.106, 0.05], [0.098, 0.06], [0.062, 0.06]], [0, 0, 0], 'y', 8);
  for (const y of [-0.05, 0.036]) p.hoop(m.gold, 0.104, 0.011, [0, y, 0], 'y', 32);
  for (const f of [-1, 1]) {
    p.block(s.hoop, [0.02, 0.13, 0.116], [f * 0.064, -0.008, 0], { c: 0.003 });
    p.block(s.hoop, [0.116, 0.13, 0.02], [0, -0.008, f * 0.064], { c: 0.003 });
  }
  // 臂：根粗梢细，中间起一道脊，两头卷云
  p.block(s.cast, [0.082, 0.046, CRANK_R - 0.09], [0, 0.006, CRANK_R / 2 + 0.03], { c: 0.012, shape: (v) => (v.x *= 1.15 - 0.5 * ((v.z - 0.03) / CRANK_R)) });
  p.block(m.gold, [0.014, 0.014, CRANK_R - 0.17], [0, 0.032, CRANK_R / 2 + 0.03], { c: 0.004 });
  for (const f of [-1, 1]) p.add(s.cast, horn([[f * 0.05, 0.008, 0.11], [f * 0.088, 0.008, 0.15], [f * 0.09, 0.008, 0.2], [f * 0.062, 0.008, 0.205]], (k) => 0.017 * (1 - k * 0.6), 12, 7));
  // 握把：木的，磨得发亮，上下两道箍
  p.turned(m.gold, [[0, -0.03], [0.045, -0.03], [0.05, -0.022], [0.05, 0.026], [0.044, 0.034], [0, 0.034]], [0, 0.006, CRANK_R], 'y', 24);
  p.turned(s.timber, [[0, 0.036], [0.03, 0.036], [0.042, 0.07], [0.05, 0.13], [0.047, 0.19], [0.034, 0.225], [0.028, 0.23], [0, 0.232]], [0, 0, CRANK_R], 'y', 26);
  for (const y of [0.048, 0.226]) p.hoop(m.gold, 0.034, 0.008, [0, y, CRANK_R], 'y', 28);
  p.ball(m.gold, 0.026, [0, 0.246, CRANK_R], [1, 0.8, 1]);
  p.build(g);
  return g;
}

// =====================================================================
//  铜钩
// =====================================================================

/** 钩身顺着 y，钩尖在下头往上翘（朝 +x），上头一只圈，手指伸得进去 */
export const HOOK_L = 0.4;
export function buildGou2(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  const s = dryStock(m);
  const y0 = 0.055;
  p.add(m.gold, horn([[0, HOOK_L - 0.09, 0], [0, 0.2, 0], [0, y0 + 0.02, 0], [0.012, 0.018, 0], [0.05, 0, 0], [0.088, 0.02, 0], [0.098, 0.062, 0], [0.09, 0.094, 0]], (k) => (k < 0.7 ? 0.0165 : 0.0165 * (1 - ((k - 0.7) / 0.3) ** 1.6) + 0.002), 40, 10));
  // 钩身绞着一股粗铜丝
  const wire: [number, number, number][] = [];
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 9;
    wire.push([Math.cos(a) * 0.019, 0.1 + (i / 60) * 0.17, Math.sin(a) * 0.019]);
  }
  p.add(s.cast, horn(wire, () => 0.0062, 150, 5));
  for (const y of [0.09, 0.285]) p.hoop(s.cast, 0.019, 0.0085, [0, y, 0], 'y', 20);
  p.hoop(m.gold, 0.044, 0.0135, [0, HOOK_L - 0.044, 0], 'z', 32, 9);
  p.build(g);
  return g;
}

// =====================================================================
//  珠子
// =====================================================================

/** 珠面上的火纹（青珠上是云纹）：几条往上卷的火舌，转起来看得出在转 */
function swirl(base: string, dark: string, mid: string, hot: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 90; i++) {
    const x = (i * 197) % 512;
    const y = (i * 89) % 256;
    const r = 18 + ((i * 31) % 40);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, dark);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.35;
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
  g.lineCap = 'round';
  // 四股火舌绕着珠子往上拧，梢头卷回来
  for (let k = -1; k < 5; k++)
    for (const [w, col] of [[34, mid], [18, hot], [5, '#fff3cf']] as const) {
      g.strokeStyle = col;
      g.lineWidth = w;
      const x = k * 128;
      g.beginPath();
      g.moveTo(x, 236);
      g.bezierCurveTo(x + 30, 190, x + 118, 170, x + 96, 104);
      g.bezierCurveTo(x + 84, 66, x + 30, 74, x + 44, 108);
      g.stroke();
      g.beginPath();
      g.moveTo(x + 86, 176);
      g.bezierCurveTo(x + 130, 150, x + 142, 92, x + 122, 44);
      g.lineWidth = w * 0.6;
      g.stroke();
    }
  return c;
}

const pearlMat = (tex: THREE.Texture, glow: number, k: number): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(glow), emissiveIntensity: k, roughness: 0.22, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.12 });
/** 火珠：赤金的火纹，暗处自己带一点光 */
export const fireMat = once(() => {
  const m = pearlMat(canvasTex(swirl('#5c1406', '#1e0402', '#c1430c', '#f29a2a')), 0xffa040, 0.55);
  // 琉璃里头裹着金红的火：贴图到了就换上，自己发的光也照它的明暗
  useL2Tex(m, 'l2_huozhu', { repeat: [2, 1], wrap: THREE.MirroredRepeatWrapping, glow: true });
  return m;
});
/** 青珠 */
export const cyanMat = once(() => pearlMat(canvasTex(swirl('#0b3a40', '#03161a', '#1f7f80', '#7fd9cb')), 0x7fe8e0, 0.4));

const pearlGeo = (() => {
  let g: THREE.BufferGeometry | null = null;
  return () => (g ??= new THREE.SphereGeometry(PEARL_R, 40, 28));
})();
/** 一颗珠：两极各一粒金钉 */
export function buildPearl(m: Mats, mat: THREE.Material = fireMat(m)): THREE.Group {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(pearlGeo(), mat);
  ball.castShadow = ball.receiveShadow = true;
  g.add(ball);
  return g;
}

/** 斜着摆进物品格、检视台 */
const tilt = (o: THREE.Object3D, x: number, y: number, z = 0): THREE.Object3D => {
  const g = new THREE.Group();
  o.rotation.set(x, y, z);
  g.add(o);
  return g;
};

/** 拿在手里的玉衡：比场上那支粗一点，转到螭龙那一面，小格子里才认得出是一支绿玉管 */
const buildHeng2 = (m: Mats): THREE.Object3D => {
  const { root, mat } = buildTube(m);
  mat.color.setRGB(0.3, 0.56, 0.4);
  mat.emissiveIntensity = 0.08;
  root.scale.set(1.55, 1, 1.55);
  root.rotation.y = 1.9;
  const g = new THREE.Group();
  g.add(root);
  return tilt(g, 0, 0.35 + Math.PI, Math.PI / 2);
};

export const ITEMS2: Record<string, ItemDef> = {
  bing2: { id: 'bing2', name: '曲柄', desc: '一只铜曲柄，套口里是方的，木握把磨得发亮。', build: (m) => tilt(buildBing2(m), 0.9, 0.5, 0.35) },
  gou2: { id: 'gou2', name: '铜钩', desc: '一只小铜钩，一头是尖的，一头是只圈，正好伸进一根手指。', build: (m) => tilt(buildGou2(m), 0.15, 0.5, -0.5) },
  zhu2: { id: 'zhu2', name: '火珠', desc: '一颗沉甸甸的珠子，珠面上烧着一圈火纹。和龙爪里托着的那几颗一模一样。', build: (m) => tilt(buildPearl(m), 0.3, 0.4) },
  heng2: { id: 'heng2', name: '玉衡', desc: '一支空心的玉管，管身盘着一条螭龙，两端包金，对着一头能从另一头望出去。管身上嵌着一条金片，刻着字。', build: buildHeng2, examine: { scale: 1.5 } },
  // 第八关的信物：第四条龙低下头，递出来的那一颗
  zhu8: { id: 'zhu8', name: '火珠', desc: '第四条龙托了一夜的那颗珠子。珠面上的火纹还温着。', build: (m) => tilt(buildPearl(m), 0.3, 0.4) },
};
