/**
 * 第六关钟架的骨架：石台、铜座、漆柱、梁头。
 *
 * 样子照曾侯乙编钟架的路数：梁两头套铜套、铸成回首的兽头，柱脚坐在满铺蟠虺纹的铜座上，整架立在一道石台上。
 * 同一种料合成一个网格：原来座上每颗乳钉都是单独一次绘制，现在石、铜、漆、金各一次。
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { forge, forgeDone } from '../../engine/forge';
import { canvasTex, type Mats } from '../mats';
import { envScale } from './tex6';

/** 石台高。铜座从台面上起 */
export const DAIS = 0.34;

/** 蟠虺纹：一卷卷首尾相勾的小蛇。0 = 颜色（凸处磨亮、凹处积锈），1 = 高低 */
const PANHUI = `
void main() {
  vec2 p = uv * vec2(6.0, 4.0);
  p.x += mod(floor(p.y), 2.0) * 0.5;
  vec2 c = floor(p), q = fract(p) * 2.0 - 1.0;
  float s = mod(c.x + c.y, 2.0) < 0.5 ? 1.0 : -1.0;
  float r = length(q);
  float a = atan(q.y, q.x) * s;
  float coil = abs(fract(r * 1.55 - a / 6.2831853) - 0.5) * 2.0;
  float inside = smoothstep(1.06, 0.9, r);
  float boss = 1.0 - smoothstep(0.14, 0.34, length(abs(q) - 1.0));
  float h = mix(0.2 + 0.6 * boss, 0.12 + 0.72 * (1.0 - coil * coil), inside);
  h = max(h, 0.95 * (1.0 - smoothstep(0.12, 0.24, r)));
  float n = fbm(uv * vec2(12.0), vec2(12.0), 5, 3u), pit = noise(uv * vec2(140.0), vec2(140.0), 9u);
  h -= 0.1 * (n - 0.5) + 0.06 * pit;
  if (uOut == 1) { frag = vec4(vec3(h), 1.0); return; }
  float worn = smoothstep(0.42, 0.85, h + 0.35 * (n - 0.5));
  float green = smoothstep(0.52, 0.7, fbm(uv * vec2(5.0), vec2(5.0), 4, 21u));
  vec3 low = mix(vec3(0.23, 0.165, 0.095), vec3(0.2, 0.25, 0.18), green);
  vec3 top_ = mix(vec3(0.6, 0.44, 0.25), vec3(0.4, 0.4, 0.27), green * 0.55);
  frag = vec4(mix(low, top_, worn) * (0.86 + 0.28 * pit), 1.0);
}`;

/** 石：青灰，顺着一个方向的凿痕，缺口里发暗 */
const STONE = `
void main() {
  float n = fbm(uv * vec2(5.0), vec2(5.0), 6, 11u);
  float chisel = noise(vec2(uv.x * 60.0 + 2.0 * fbm(uv * vec2(6.0), vec2(6.0), 3, 5u), uv.y * 7.0), vec2(60.0, 7.0), 31u);
  float pit = smoothstep(0.68, 0.84, noise(uv * vec2(64.0), vec2(64.0), 17u));
  if (uOut == 1) { frag = vec4(vec3(0.5 + 0.3 * (n - 0.5) + 0.22 * (chisel - 0.5) - 0.3 * pit), 1.0); return; }
  float wet = smoothstep(0.5, 0.72, fbm(uv * vec2(3.0), vec2(3.0), 4, 41u));
  vec3 c = mix(vec3(0.27, 0.225, 0.175), vec3(0.17, 0.155, 0.125), wet);
  frag = vec4(c * (0.72 + 0.6 * n) * (0.88 + 0.24 * chisel) * (1.0 - 0.5 * pit), 1.0);
}`;

function pair(src: string, w: number, h: number): { map: THREE.Texture | null; bump: THREE.Texture | null } {
  const a = forge(w, h, src, 0), b = forge(w, h, src, 1);
  const t = (c: HTMLCanvasElement | null, color: boolean) => {
    if (!c) return null;
    const x = canvasTex(c);
    if (!color) x.colorSpace = THREE.NoColorSpace;
    x.wrapS = x.wrapT = THREE.RepeatWrapping;
    x.anisotropy = 8;
    return x;
  };
  return { map: t(a, true), bump: t(b, false) };
}

/** 漆柱：黑漆地，两头朱绘蕉叶，中间一道云带 */
function postCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b0f0b';
  g.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(120,66,40,0.07)';
    g.fillRect(Math.random() * 512, Math.random() * 1024, 1.5, 8 + Math.random() * 60);
  }
  const red = '#a8321d', dim = '#6d2114', gold = '#b98a45';
  const line = (y: number, h: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(0, y, 512, h);
  };
  for (const up of [true, false]) {
    const y0 = up ? 990 : 34, s = up ? -1 : 1;
    line(y0 - 4, 8, gold);
    line(y0 + s * 14 - 5, 10, red);
    for (let k = 0; k < 8; k++) {
      const x = 32 + k * 64;
      for (const [hh, w, col] of [[190, 27, red], [150, 18, '#1b0f0b'], [132, 13, red], [88, 6, gold]] as [number, number, string][]) {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x - w, y0 + s * 24);
        g.quadraticCurveTo(x - w * 0.8, y0 + s * (24 + hh * 0.6), x, y0 + s * (24 + hh));
        g.quadraticCurveTo(x + w * 0.8, y0 + s * (24 + hh * 0.6), x + w, y0 + s * 24);
        g.fill();
      }
    }
  }
  // 中间：两道金线夹一圈卷云
  line(438, 5, gold);
  line(580, 5, gold);
  line(449, 9, dim);
  line(565, 9, dim);
  g.strokeStyle = red;
  g.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    const x = 64 + k * 128;
    for (const d of [-1, 1]) {
      g.lineWidth = 9;
      g.beginPath();
      for (let t = 0; t < 1; t += 0.03) {
        const a = t * 8.4, r = 30 * (1 - t) + 3;
        g.lineTo(x + d * 30 + d * Math.cos(a) * r, 512 + d * Math.sin(a) * r);
      }
      g.stroke();
    }
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(x - 60, 512);
    g.bezierCurveTo(x - 50, 470, x + 50, 554, x + 60, 512);
    g.stroke();
  }
  return c;
}

/** 挤出来的轮廓收口处会有零面积三角形，法线是零向量，着色器里一归一化就是 NaN，被泛光抹成黑块 */
function sound(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const N = g.attributes.normal;
  for (let i = 0; i < N.count; i++) if (!(N.getX(i) ** 2 + N.getY(i) ** 2 + N.getZ(i) ** 2 > 1e-12)) N.setXYZ(i, 0, 0, 1);
  return g;
}

const spline = (pts: [number, number][]) => new THREE.Shape(new THREE.SplineCurve([...pts, pts[0]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(pts.length * 5));
const slab = (s: THREE.Shape, half: number, bevel: number) =>
  sound(new THREE.ExtrudeGeometry(s, { depth: half * 2 - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, -half + bevel));

/** 梁头：一只张口、卷唇、独角后掠的兽头，朝 +X。原点在梁下沿 */
function beast(): { bronze: THREE.BufferGeometry[]; gold: THREE.BufferGeometry[] } {
  const head = slab(spline([[-0.1, -0.04], [0.36, -0.05], [0.62, -0.16], [0.98, -0.12], [1.26, 0.02], [1.3, 0.16], [1.06, 0.16], [0.84, 0.24], [0.98, 0.34], [1.3, 0.33], [1.56, 0.42], [1.68, 0.64], [1.56, 0.82], [1.4, 0.76], [1.42, 0.62], [1.26, 0.66], [1.1, 0.84], [0.86, 0.94], [0.6, 0.84], [0.3, 0.68], [-0.1, 0.66]]), 0.29, 0.07);
  const mane = slab(spline([[0.0, 0.3], [0.34, 0.34], [0.6, 0.5], [0.66, 0.72], [0.52, 0.86], [0.36, 0.78], [0.44, 0.62], [0.28, 0.5], [0.0, 0.52]]), 0.36, 0.06);
  const horn = slab(spline([[0.92, 0.84], [0.8, 1.06], [0.5, 1.2], [0.18, 1.18], [-0.04, 1.36], [0.1, 1.42], [0.24, 1.32], [0.56, 1.38], [0.92, 1.2], [1.08, 0.92]]), 0.09, 0.035);
  const jaw = slab(spline([[0.5, 0.0], [0.82, 0.02], [1.02, 0.1], [0.98, 0.0], [0.74, -0.08], [0.52, -0.08]]), 0.34, 0.04);
  const bronze = [head, mane, jaw];
  for (const z of [-0.17, 0.17]) bronze.push(horn.clone().rotateX(z * 0.5).translate(0, 0, z));
  const gold: THREE.BufferGeometry[] = [];
  for (const z of [-0.29, 0.29]) {
    bronze.push(new THREE.TorusGeometry(0.1, 0.03, 8, 20).translate(0.94, 0.62, z));
    gold.push(new THREE.SphereGeometry(0.075, 14, 10).scale(1, 1, 0.7).translate(0.94, 0.62, z));
    // 上下各两颗牙
    for (const [x, y, d] of [[1.12, 0.31, -1], [1.32, 0.33, -1], [1.0, 0.19, 1], [1.18, 0.17, 1]] as [number, number, number][])
      gold.push(new THREE.ConeGeometry(0.035, 0.1, 6).rotateX(d < 0 ? Math.PI : 0).translate(x, y + d * 0.04, z * 0.62));
  }
  return { bronze, gold };
}

/** 贴图按尺寸铺：挤出、方块的 UV 原来是 0…1 或原坐标，换成每单位几格 */
function lay(g: THREE.BufferGeometry, k = 0.45): THREE.BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const u = ax > ay && ax > az ? p.getZ(i) : p.getX(i), v = ay > ax && ay > az ? p.getZ(i) : p.getY(i);
    uv.set([u * k, v * k * 2], i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
const flat = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => {
  const f = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(f.attributes)) if (!['position', 'normal', 'uv'].includes(k)) f.deleteAttribute(k);
  return f;
}))!;
const block = (w: number, h: number, d: number, x: number, y: number, z = 0) => lay(new THREE.BoxGeometry(w, h, d).translate(x, y, z));

export function buildFrame(mats: Mats, beamLen: number, beamY: number): THREE.Group {
  const root = new THREE.Group();
  const pan = pair(PANHUI, 1024, 512), rock = pair(STONE, 512, 512);
  forgeDone();
  const bronze = mats.bronze.clone();
  Object.assign(bronze, { map: pan.map, bumpMap: pan.bump, bumpScale: 2.2, roughness: 0.46, metalness: 0.88, roughnessMap: null, metalnessMap: null, normalMap: null });
  bronze.color.setRGB(1, 0.94, 0.84);
  const postMap = canvasTex(postCanvas());
  postMap.anisotropy = 8;
  const lac = new THREE.MeshPhysicalMaterial({ map: postMap, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.35, envMapIntensity: 0.7 });
  const stone = new THREE.MeshStandardMaterial({ map: rock.map, bumpMap: rock.bump, bumpScale: 5, roughness: 0.86, metalness: 0 });

  const br: THREE.BufferGeometry[] = [], la: THREE.BufferGeometry[] = [], go: THREE.BufferGeometry[] = [], st: THREE.BufferGeometry[] = [], he: THREE.BufferGeometry[] = [];
  const b0 = beamY - 0.31, end = beamLen / 2;
  // ---- 石台：五块条石，前沿磨圆；石缝里落着影
  const W = [3.9, 4.3, 3.6, 4.1, 3.7];
  let x = -W.reduce((a, b) => a + b) / 2;
  W.forEach((w, i) => {
    const s = new THREE.Shape();
    const [hw, hd, r] = [w / 2 - 0.015, 1.62 - (i % 2) * 0.03, 0.05];
    s.moveTo(-hw + r, -hd).lineTo(hw - r, -hd).quadraticCurveTo(hw, -hd, hw, -hd + r).lineTo(hw, hd - r).quadraticCurveTo(hw, hd, hw - r, hd).lineTo(-hw + r, hd).quadraticCurveTo(-hw, hd, -hw, hd - r).lineTo(-hw, -hd + r).quadraticCurveTo(-hw, -hd, -hw + r, -hd);
    const g = new THREE.ExtrudeGeometry(s, { depth: DAIS - 0.06, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelOffset: -0.05, bevelSegments: 3, curveSegments: 3 });
    g.rotateX(-Math.PI / 2).translate(x + w / 2, 0, 0);
    st.push(lay(sound(g), 0.22).translate(0, (i % 3) * 0.008, 0));
    x += w;
  });

  const { bronze: bh, gold: gh } = beast();
  bh.forEach((g) => lay(g, 0.62));
  const prof = [[0, 0], [1.16, 0], [1.22, 0.05], [1.22, 0.14], [1.1, 0.2], [1.08, 0.24], [1.16, 0.34], [1.18, 0.46], [1.1, 0.6], [0.96, 0.7], [0.84, 0.74], [0.84, 0.8], [0.74, 0.84], [0.62, 0.92], [0.52, 1.02], [0.5, 1.12], [0.42, 1.16], [0, 1.16]].map(([r, y]) => new THREE.Vector2(r, y));
  for (const sx of [-1, 1]) {
    const px = sx * (end - 0.9);
    // 铜座
    const base = new THREE.LatheGeometry(prof, 48);
    const uv = base.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.6);
    br.push(base.translate(px, DAIS, 0));
    // 座肩上八条盘着的小蛇
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.26;
      const pts = Array.from({ length: 15 }, (_, i) => {
        const t = i / 14, w = t * 7.6, r = 0.06 + 0.17 * (1 - t);
        return new THREE.Vector3(Math.cos(w) * r, 0.02 + 0.1 * t + Math.sin(w) * r * 0.8, 0.02 + 0.05 * t);
      });
      const coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 26, 0.05, 7).rotateX(-0.75).translate(0, 0.7, 0.9).rotateY(a);
      br.push(lay(coil).translate(px, DAIS, 0));
    }
    // 柱：八棱，脚粗头细
    const y0 = DAIS + 1.1, h = b0 - 0.42 - y0;
    la.push(new THREE.CylinderGeometry(0.25, 0.3, h, 8).toNonIndexed().rotateY(Math.PI / 8).translate(px, y0 + h / 2, 0));
    // 箍、柱头的铜斗：下小上大，托着梁
    for (const [y, r] of [[y0 + 0.1, 0.35], [y0 + h - 0.08, 0.31]]) {
      br.push(lay(new THREE.CylinderGeometry(r, r, 0.2, 8).rotateY(Math.PI / 8).translate(px, y, 0)));
      for (const d of [-0.12, 0.12]) go.push(new THREE.TorusGeometry(r, 0.022, 6, 24).rotateX(Math.PI / 2).translate(px, y + d, 0));
    }
    br.push(lay(new THREE.CylinderGeometry(0.62, 0.42, 0.34, 4).rotateY(Math.PI / 4).translate(px, b0 - 0.21, 0)));
    br.push(block(1.0, 0.1, 0.82, px, b0 - 0.03));
    // 梁头的铜套和兽头
    br.push(block(0.95, 0.74, 0.74, sx * (end - 0.42), beamY));
    for (const d of [-0.9, 0.05]) for (const y of [-0.375, 0.375]) go.push(new THREE.BoxGeometry(0.05, 0.03, 0.78).translate(sx * (end + d), beamY + y, 0));
    for (const d of [-0.9, 0.05]) for (const z of [-0.38, 0.38]) go.push(new THREE.BoxGeometry(0.05, 0.76, 0.03).translate(sx * (end + d), beamY, z));
    const turn = (g: THREE.BufferGeometry) => (sx > 0 ? g.clone() : g.clone().rotateY(Math.PI)).translate(sx * end, b0, 0);
    he.push(...bh.map(turn));
    go.push(...gh.map(turn));
  }
  // 梁上下各一道金线
  for (const z of [-0.312, 0.312]) for (const y of [-0.24, 0.24]) go.push(new THREE.BoxGeometry(beamLen - 1.8, 0.022, 0.012).translate(0, beamY + y, z));

  // 兽头是素铜的：满铺花纹以后远看只剩一团碎点，认不出是头
  const plain = mats.bronze.clone();
  plain.color.setRGB(0.5, 0.37, 0.23);
  plain.roughness = 0.58;
  const add = (gs: THREE.BufferGeometry[], m: THREE.Material, env: number) => {
    const o = new THREE.Mesh(flat(gs), m);
    o.castShadow = o.receiveShadow = true;
    if (env) envScale(o, env);
    root.add(o);
  };
  add(st, stone, 0);
  add(br, bronze, 2.2);
  add(he, plain, 1.6);
  add(la, lac, 0);
  add(go, mats.gold, 0);
  return root;
}
