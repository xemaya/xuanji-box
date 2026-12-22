import * as THREE from 'three';
import { joinSides } from './joinSides';
import { forgeDone } from '../engine/forge';
import { fromImage, gilt, oldBronze, zitan, type Surface } from './surfaces';
import { jadeTextures, tubeJadeTextures } from './jade';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const FONT_SEAL = '"Libian SC","Weibei SC","Kaiti SC","STKaiti","KaiTi",serif';
export const FONT_KAI = '"Kaiti SC","STKaiti","KaiTi","Songti SC",serif';

export type TexName = 'wood' | 'bronze' | 'table' | 'paper' | 'carving' | 'zhuque' | 'qinglong' | 'baihu' | 'xuanwu';

const FALLBACK: Record<TexName, string> = {
  wood: '#4a1f14',
  bronze: '#7d6238',
  table: '#1c120c',
  paper: '#d9c7a0',
  carving: '#43190f',
  zhuque: '#6b5632',
  qinglong: '#6b5632',
  baihu: '#6b5632',
  xuanwu: '#6b5632',
};

/**
 * 系统字体在 canvas 里是懒加载的：第一次用到时会先拿后备字体顶上。
 * 所以在画任何贴图之前先"预热"，等到目标字体真的画得出来再继续。
 */
export async function fontsReady(timeout = 1500): Promise<void> {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const sig = (font: string) => {
    g.clearRect(0, 0, 48, 48);
    g.font = `600 40px ${font}`;
    g.fillText('璇', 4, 38);
    const d = g.getImageData(0, 0, 48, 48).data;
    let h = 0;
    for (let i = 3; i < d.length; i += 4) h = (h * 31 + d[i]) | 0;
    return h;
  };
  const base = sig('sans-serif');
  const want = ['"Libian SC"', '"Kaiti SC"'];
  const t0 = performance.now();
  while (performance.now() - t0 < timeout) {
    if (want.every((f) => sig(`${f},sans-serif`) !== base)) return;
    await new Promise((r) => setTimeout(r, 60));
  }
}

function flat(color: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 8, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function loadTextures(onProgress?: (k: number) => void): Promise<Record<TexName, THREE.Texture>> {
  const loader = new THREE.TextureLoader();
  const names = Object.keys(FALLBACK) as TexName[];
  const out = {} as Record<TexName, THREE.Texture>;
  let done = 0;
  await Promise.all(
    names.map(
      (n) =>
        new Promise<void>((resolve) => {
          const fin = (t: THREE.Texture) => {
            t.colorSpace = THREE.SRGBColorSpace;
            t.anisotropy = 8;
            out[n] = t;
            onProgress?.(++done / names.length);
            resolve();
          };
          loader.load(`./tex/${n}.webp`, (t) => fin(n === 'bronze' ? joinSides(t) : t), undefined, () => fin(flat(FALLBACK[n])));
        }),
    ),
  );
  return out;
}

export interface Mats {
  tex: Record<TexName, THREE.Texture>;
  /** 案面的凹凸和光泽（颜色仍用 tex.table） */
  table: Surface | null;
  wood: THREE.MeshPhysicalMaterial;
  woodDark: THREE.MeshPhysicalMaterial;
  carved: THREE.MeshPhysicalMaterial;
  bronze: THREE.MeshStandardMaterial;
  bronzeDark: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  felt: THREE.MeshStandardMaterial;
  jade: THREE.MeshPhysicalMaterial;
  /** 玉衡（窥管）的碧玉 */
  jadeTube: THREE.MeshPhysicalMaterial;
  paper: THREE.MeshStandardMaterial;
}

export function makeMats(tex: Record<TexName, THREE.Texture>): Mats {
  const tile = (t: THREE.Texture, rx: number, ry: number) => {
    const c = t.clone();
    c.wrapS = c.wrapT = THREE.MirroredRepeatWrapping;
    c.repeat.set(rx, ry);
    c.needsUpdate = true;
    return c;
  };
  const carvingMap = tile(tex.carving, 1, 1);

  /** 挂上一套表面；显卡烘不出来就用原来的一张颜色图 */
  const dress = <M extends THREE.MeshStandardMaterial>(m: M, s: Surface | null, old: THREE.Texture | null, relief = 1): M => {
    m.map = s?.map ?? (old && tile(old, 1, 1));
    if (s) {
      m.normalMap = s.normalMap;
      m.normalScale.setScalar(relief);
      m.roughnessMap = s.orm;
      if (m.metalness > 0) m.metalnessMap = s.orm;
    }
    worn(m);
    return m;
  };
  const rosewood = zitan();
  const wood = dress(new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(1.15, 1.0, 0.95),
    roughness: 0.62,
    metalness: 0,
    clearcoat: 0.3,
    clearcoatRoughness: 0.34,
  }), rosewood, tex.wood);
  const woodDark = dress(wood.clone(), rosewood, tex.wood);
  woodDark.color = new THREE.Color(0.62, 0.54, 0.52);
  const carved = new THREE.MeshPhysicalMaterial({
    map: carvingMap,
    bumpMap: carvingMap,
    bumpScale: 2.2,
    color: new THREE.Color(0.6, 0.47, 0.43),
    roughness: 0.5,
    clearcoat: 0.4,
    clearcoatRoughness: 0.35,
  });
  const bronzeTint = new THREE.Color(1.5, 1.28, 0.95);
  const cast = oldBronze(bronzeTint);
  const bronze = dress(new THREE.MeshStandardMaterial({ color: bronzeTint, metalness: 1, roughness: 0.52 }), cast, tex.bronze);
  const bronzeDark = dress(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.42, 0.32), metalness: 1, roughness: 0.74 }), cast, tex.bronze);
  const gold = dress(new THREE.MeshStandardMaterial({ color: 0xe6b05a, metalness: 1, roughness: 0.4 }), gilt(), null, 0.6);
  const iron = new THREE.MeshStandardMaterial({ color: 0x15120f, metalness: 0.8, roughness: 0.6 });
  const felt = new THREE.MeshStandardMaterial({ color: 0x4b0d12, roughness: 1, metalness: 0 });
  const jt = jadeTextures();
  const jade = new THREE.MeshPhysicalMaterial({
    map: jt.map,
    normalMap: jt.normal,
    normalScale: new THREE.Vector2(1, 1),
    // 自发光也走同一张图：背光时透出来的是玉里的絮与刻线，而不是一片死白
    emissiveMap: jt.map,
    emissive: 0x3f8f66,
    emissiveIntensity: 0.1,
    color: 0xffffff,
    // 玉是蜡质的温润，不是玻璃的亮：压低镜面反射，否则环境光一照整块发白
    roughness: 0.5,
    metalness: 0,
    specularIntensity: 0.35,
    clearcoat: 0.12,
    clearcoatRoughness: 0.4,
  });
  const tt = tubeJadeTextures();
  const jadeTube = new THREE.MeshPhysicalMaterial({
    map: tt.map,
    normalMap: tt.normal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    emissiveMap: tt.map,
    emissive: 0x8fffc8,
    emissiveIntensity: 0.1,
    color: 0xffffff,
    roughness: 0.4,
    metalness: 0,
    specularIntensity: 0.45,
    clearcoat: 0.3,
    clearcoatRoughness: 0.3,
    flatShading: true,
  });
  const paper = new THREE.MeshStandardMaterial({ map: tex.paper, color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide });
  const img = tex.table.image as TexImageSource | undefined;
  const table = img && (img as HTMLImageElement).width > 8 ? fromImage(img) : null;
  forgeDone();
  for (const [m, period] of [[wood, 2.6], [woodDark, 2.6], [bronze, 1.7], [bronzeDark, 1.7], [gold, 1.1], [carved, 1.5]] as const) {
    SCALE.set(m, period);
    // 各关克隆出去的也认得：贴图没换掉的，照同样的尺寸走纹
    m.userData.grain = period;
    if (m.map) GRAINED.add(m.map);
  }
  return { tex, table, wood, woodDark, carved, bronze, bronzeDark, gold, iron, felt, jade, jadeTube, paper };
}

// ---------- 几何小工具 ----------

export function shadowed<T extends THREE.Object3D>(o: T, cast = true, receive = true): T {
  o.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
  return o;
}

/** 哪几种材质按实际尺寸贴图：值是一张图盖多大一块 */
const SCALE = new Map<THREE.Material, number>();
const GRAINED = new Set<THREE.Texture>();
let cut = 0;

/**
 * 按实际尺寸铺贴图：木纹顺着料子的长边走，长枨不再拉成条、小件不再糊成一团；每件料从图上不同的地方下刀。
 * aWear 标出棱边：棱上磨得发亮，是用旧了的样子。
 */
function sawn(g: THREE.BufferGeometry, w: number, h: number, d: number, period: number): void {
  const size = [w, h, d];
  const long = size.indexOf(Math.max(w, h, d));
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const wear = new Float32Array(pos.count);
  const du = (cut * 0.618) % 1;
  const dv = (cut * 0.381) % 1;
  cut++;
  const n = new THREE.Vector3();
  const at = (v: number, k: number) => (k === 0 ? pos.getX(v) : k === 1 ? pos.getY(v) : pos.getZ(v));
  const step = g.index ? 1 : 3;
  for (let i = 0; i < pos.count; i += step) {
    n.set(0, 0, 0);
    for (let j = 0; j < step; j++) n.add(new THREE.Vector3(nor.getX(i + j), nor.getY(i + j), nor.getZ(i + j)));
    const a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const axis = a.indexOf(Math.max(...a));
    const rest = [0, 1, 2].filter((k) => k !== axis);
    const along = rest.includes(long) ? long : size[rest[0]] >= size[rest[1]] ? rest[0] : rest[1];
    const across = rest[0] === along ? rest[1] : rest[0];
    for (let j = 0; j < step; j++) {
      const v = i + j;
      uv.setXY(v, at(v, along) / period + du, at(v, across) / period + dv + axis * 0.29);
      const m = Math.max(Math.abs(nor.getX(v)), Math.abs(nor.getY(v)), Math.abs(nor.getZ(v)));
      wear[v] = Math.min(1, (1 - m) / 0.2);
    }
  }
  g.setAttribute('aWear', new THREE.BufferAttribute(wear, 1));
  g.userData.sawn = true;
}

/** 棱边磨损：木头露出浅一点的底色，铜磨得更亮。没有 aWear 的几何读到 0，不受影响 */
function worn(m: THREE.MeshStandardMaterial): void {
  const metal = m.metalness > 0;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWear;\nvarying float vWear;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = aWear;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWear;')
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  float rubbed = clamp(vWear, 0.0, 1.0);
#ifdef USE_ROUGHNESSMAP
  rubbed *= smoothstep(0.95, 0.45, texelRoughness.g);
#endif
  ${metal ? 'diffuseColor.rgb *= 1.0 + 0.55 * rubbed; roughnessFactor *= 1.0 - 0.35 * rubbed;' : 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 2.6 + vec3(0.02, 0.008, 0.004), 0.7 * rubbed);'}`,
      );
  };
  m.customProgramCacheKey = () => (metal ? 'worn-metal' : 'worn-wood');
}

/**
 * 各关有些木件、铜件没经过 box()，直接拿圆角方块搭的：纹路按整张图拉到每个面上，长料的木纹就糊成一片。
 * 换关时扫一遍，照实际尺寸重新走纹。换了自己贴图的、整件缩放过的不动。
 */
export function fitGrain(root: THREE.Object3D): void {
  const size = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const g = mesh.geometry;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (!mesh.isMesh || Array.isArray(m) || !m.userData.grain || !m.map || !GRAINED.has(m.map)) return;
    if (g.userData.sawn || !/^(Rounded)?BoxGeometry$/.test(g.type) && !(g instanceof THREE.BoxGeometry)) return;
    if (Math.abs(o.scale.x - 1) + Math.abs(o.scale.y - 1) + Math.abs(o.scale.z - 1) > 0.02) return;
    g.computeBoundingBox();
    g.boundingBox!.getSize(size);
    sawn(g, size.x, size.y, size.z, m.userData.grain);
  });
}

/** 日光直照下的紫檀底色：烛光里的那一份偏红，太阳一照发粉 */
export const SUNLIT = new THREE.Color(0.4, 0.36, 0.3);

/** 照一份共用材质另配一份：磨亮的边角跟着过去（three 的 clone 不带着色器改动） */
export function variant<T extends THREE.Material>(mat: T, o: THREE.MeshPhysicalMaterialParameters): T {
  const m = mat.clone();
  m.setValues(o);
  m.onBeforeCompile = mat.onBeforeCompile;
  m.customProgramCacheKey = mat.customProgramCacheKey;
  return m;
}

export function box(w: number, h: number, d: number, mat: THREE.Material, r = 0): THREE.Mesh {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
  const period = SCALE.get(mat);
  if (period) sawn(g, w, h, d, period);
  return shadowed(new THREE.Mesh(g, mat));
}

/** 轴向 +Z 的圆柱（贴在面板上的圆件都用它） */
export function disc(r: number, depth: number, mat: THREE.Material, seg = 48): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r, r, depth, seg);
  g.rotateX(Math.PI / 2);
  return shadowed(new THREE.Mesh(g, mat));
}

/** 截面为 profile 的回转体，轴向 +Z：做门环、旋钮、钵形凹座 */
const doubled = new WeakMap<THREE.Material, THREE.Material>();
/** 回转体的面朝向取决于轮廓走向，干脆一律双面 */
function twoSided(mat: THREE.Material): THREE.Material {
  let d = doubled.get(mat);
  if (!d) {
    d = mat.clone();
    d.side = THREE.DoubleSide;
    d.onBeforeCompile = mat.onBeforeCompile;
    d.customProgramCacheKey = mat.customProgramCacheKey;
    doubled.set(mat, d);
  }
  return d;
}

export function lathe(points: [number, number][], mat: THREE.Material, seg = 64): THREE.Mesh {
  mat = twoSided(mat);
  const g = new THREE.LatheGeometry(
    points.map(([r, z]) => new THREE.Vector2(r, z)),
    seg,
  );
  g.rotateX(Math.PI / 2);
  return shadowed(new THREE.Mesh(g, mat));
}

/** 把 Extrude/Shape 几何的 UV 从"形状坐标"归一到贴图重复周期 */
export function normalizeUV(g: THREE.BufferGeometry, period: number, ox = 0, oy = 0): void {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - ox) / period, (uv.getY(i) - oy) / period);
  uv.needsUpdate = true;
}

export interface Hole {
  kind: 'circle' | 'rect';
  x: number;
  y: number;
  r?: number;
  w?: number;
  h?: number;
}

/** 带洞的面板，前表面在 z=0，向 -z 挤出 */
export function holedPanel(w: number, h: number, depth: number, holes: Hole[], mat: THREE.Material, uvPeriod = 2.4): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h / 2);
  s.lineTo(-w / 2, h / 2);
  s.closePath();
  for (const o of holes) {
    const p = new THREE.Path();
    if (o.kind === 'circle') {
      p.absarc(o.x, o.y, o.r!, 0, Math.PI * 2, true);
    } else {
      const hw = o.w! / 2;
      const hh = o.h! / 2;
      p.moveTo(o.x - hw, o.y - hh);
      p.lineTo(o.x - hw, o.y + hh);
      p.lineTo(o.x + hw, o.y + hh);
      p.lineTo(o.x + hw, o.y - hh);
      p.closePath();
    }
    s.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 48 });
  g.translate(0, 0, -depth);
  normalizeUV(g, uvPeriod, -w / 2, -h / 2);
  return shadowed(new THREE.Mesh(g, mat));
}

/** 渐开线就免了：梯形齿足够骗过眼睛，关键是齿数与节圆对得上 */
export function gearGeometry(teeth: number, pitchR: number, thickness: number, holeR = 0.05): THREE.BufferGeometry {
  const add = Math.min(0.04, pitchR * 0.22);
  const ro = pitchR + add;
  const ri = pitchR - add * 1.1;
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    // 一个齿：根-斜上-顶-斜下-根
    const pts: [number, number][] = [
      [ri, a - step * 0.5],
      [ri, a - step * 0.27],
      [ro, a - step * 0.13],
      [ro, a + step * 0.13],
      [ri, a + step * 0.27],
    ];
    pts.forEach(([r, t], j) => {
      const x = Math.cos(t) * r;
      const y = Math.sin(t) * r;
      if (i === 0 && j === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    });
  }
  s.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  s.holes.push(hole);
  // 减重孔，让它看起来像个正经齿轮
  if (pitchR > 0.22) {
    const n = pitchR > 0.34 ? 6 : 5;
    const rr = (ri + holeR) / 2 + 0.01;
    const hr = Math.min((ri - holeR) * 0.3, (Math.PI * rr) / n - 0.035);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.3;
      const p = new THREE.Path();
      p.absarc(Math.cos(a) * rr, Math.sin(a) * rr, hr, 0, Math.PI * 2, true);
      s.holes.push(p);
    }
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 20 });
  g.translate(0, 0, -thickness / 2);
  normalizeUV(g, 0.8, -0.4, -0.4);
  return g;
}

// ---------- 画布文字 / 纹样 ----------

export interface TextOpts {
  font?: string;
  color?: string;
  px?: number;
  w?: number;
  h?: number;
  weight?: string;
  rotate?: number;
  stroke?: string;
  bg?: string;
}

export function textCanvas(text: string, o: TextOpts = {}): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = o.w ?? 256;
  c.height = o.h ?? 256;
  const g = c.getContext('2d')!;
  if (o.bg) {
    g.fillStyle = o.bg;
    g.fillRect(0, 0, c.width, c.height);
  }
  g.translate(c.width / 2, c.height / 2);
  if (o.rotate) g.rotate(o.rotate);
  g.font = `${o.weight ?? '600'} ${o.px ?? Math.floor(c.height * 0.72)}px ${o.font ?? FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (o.stroke) {
    g.strokeStyle = o.stroke;
    g.lineWidth = (o.px ?? c.height * 0.72) * 0.06;
    g.strokeText(text, 0, 0);
  }
  g.fillStyle = o.color ?? '#ffffff';
  // 隶变体笔画偏细，同色描一圈让錾刻更厚重
  g.strokeStyle = g.fillStyle;
  g.lineWidth = (o.px ?? c.height * 0.72) * 0.035;
  g.lineJoin = 'round';
  g.strokeText(text, 0, (o.px ?? c.height * 0.72) * 0.04);
  g.fillText(text, 0, (o.px ?? c.height * 0.72) * 0.04);
  return c;
}

export function canvasTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 一圈带箭头的双弧：贴在旋钮、轮子上，告诉人这东西是转的 */
export function twistGlyph(): THREE.CanvasTexture {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.translate(N / 2, N / 2);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 9;
  g.lineCap = 'round';
  const r = 104;
  for (const a0 of [0.35, 0.35 + Math.PI]) {
    const a1 = a0 + 2.1;
    g.beginPath();
    g.arc(0, 0, r, a0, a1);
    g.stroke();
    for (const [a, sgn] of [
      [a0, -1],
      [a1, 1],
    ]) {
      g.save();
      g.rotate(a);
      g.translate(r, 0);
      g.beginPath();
      g.moveTo(-15, 0);
      g.lineTo(15, 0);
      g.lineTo(0, sgn * 26);
      g.closePath();
      g.fill();
      g.restore();
    }
  }
  return canvasTex(c);
}

/** 看不见、但点得着的材质：给小机关套一圈大一号的手感区 */
export const hitMat = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

/**
 * 錾出来的字：笔画外沿一圈凿口（暗、不反光），笔画里填金，沿边往下斜，迎光的一侧亮、背光的一侧暗。
 * ppu 是一个单位多少像素，凿口的宽窄按实际尺寸来，大字小字一样深。
 */
function engrave(m: THREE.MeshStandardMaterial, ppu: number): void {
  const rim = { value: 0.009 * ppu };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = rim;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform float uRim;\nfloat inkAt(vec2 p, float lod) { return textureLod(map, p, lod).a; }')
      .replace('#include <map_fragment>', `
  vec2 px = uRim / vec2(textureSize(map, 0));
  float body = texture2D(map, vMapUv).a;
  float wide = body;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    wide = max(wide, texture2D(map, vMapUv + vec2(cos(a), sin(a)) * px).a);
  }
  // 没有字的地方到此为止，后面的光照不必算
  if (wide < 0.004) discard;
  diffuseColor.rgb = mix(vec3(0.012, 0.006, 0.004), diffuseColor.rgb, body);
  diffuseColor.a *= max(body, wide * 0.82);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(0.95, roughnessFactor, body);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 0.72 * body;')
      .replace('#include <normal_fragment_maps>', `
  {
    float lod = max(0.0, log2(uRim * 0.7));
    // 凿口在屏幕上有几个像素宽：太细就不做斜面，免得小字只剩一圈亮边
    vec2 texel = fwidth(vMapUv) * vec2(textureSize(map, 0));
    float seen = smoothstep(0.8, 3.0, uRim / max(texel.x, texel.y));
    float h0 = inkAt(vMapUv, lod);
    float hx = inkAt(vMapUv + dFdx(vMapUv), lod) - h0, hy = inkAt(vMapUv + dFdy(vMapUv), lod) - h0;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1);
    // 字比面低：高度取负
    vec3 slope = sign(det) * (-hx * r1 - hy * r2) * 0.011 * seen;
    normal = normalize(abs(det) * normal - slope);
  }`);
  };
  m.customProgramCacheKey = () => 'engraved';
}

/** 鎏金錾刻：透明底上的金色字/纹 */
export function inlay(c: HTMLCanvasElement, w: number, h: number, color = 0xe9be68): THREE.Mesh {
  const m = new THREE.MeshStandardMaterial({
    map: canvasTex(c),
    color,
    metalness: 1,
    roughness: 0.3,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  engrave(m, c.height / h);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.position.z = 0.003;
  mesh.renderOrder = 2;
  return mesh;
}

export function inlayText(text: string, w: number, h: number, o: TextOpts = {}): THREE.Mesh {
  const px = 256;
  return inlay(textCanvas(text, { w: Math.round((px * w) / h), h: px, ...o }), w, h);
}

/** 回纹边框 */
export function fretCanvas(w: number, h: number, ppu = 220): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w * ppu);
  c.height = Math.round(h * ppu);
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.lineWidth = 3;
  const m = 14;
  g.strokeRect(m, m, c.width - m * 2, c.height - m * 2);
  g.lineWidth = 1.5;
  g.strokeRect(m + 9, m + 9, c.width - (m + 9) * 2, c.height - (m + 9) * 2);
  // 四角回纹
  const key = (x: number, y: number, sx: number, sy: number) => {
    g.save();
    g.translate(x, y);
    g.scale(sx, sy);
    g.lineWidth = 3;
    g.beginPath();
    const u = 9;
    g.moveTo(0, u * 5);
    g.lineTo(0, 0);
    g.lineTo(u * 5, 0);
    g.moveTo(u * 5, u);
    g.lineTo(u, u);
    g.lineTo(u, u * 4);
    g.lineTo(u * 4, u * 4);
    g.lineTo(u * 4, u * 2);
    g.lineTo(u * 2, u * 2);
    g.lineTo(u * 2, u * 3);
    g.lineTo(u * 3, u * 3);
    g.stroke();
    g.restore();
  };
  const k = m + 22;
  key(k, k, 1, 1);
  key(c.width - k, k, -1, 1);
  key(k, c.height - k, 1, -1);
  key(c.width - k, c.height - k, -1, -1);
  return c;
}

/** 只在透光镜下显形的东西 */
export class LensLayer {
  private items: { mat: THREE.Material & { opacity: number }; base: number; obj: THREE.Object3D }[] = [];
  amount = 0;

  /** 用加色的冷光材质包一层 */
  glowMat(map?: THREE.Texture, color = 0x7fe6ff, intensity = 2.4): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({
      map,
      color: new THREE.Color(color).multiplyScalar(intensity),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    return m;
  }

  add(obj: THREE.Mesh, base = 1): THREE.Mesh {
    const mat = obj.material as THREE.Material & { opacity: number };
    this.items.push({ mat, base, obj });
    mat.opacity = this.amount * base;
    obj.visible = this.amount > 0.01;
    obj.renderOrder = 5;
    return obj;
  }

  set(k: number): void {
    this.amount = k;
    for (const it of this.items) {
      it.mat.opacity = k * it.base;
      it.obj.visible = k > 0.01;
    }
  }
}
