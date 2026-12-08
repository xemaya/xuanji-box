import * as THREE from 'three';
import { jadeTextures, tubeJadeTextures } from './jade';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const FONT_SEAL = '"Libian SC","Weibei SC","Kaiti SC","STKaiti","KaiTi",serif';
export const FONT_KAI = '"Kaiti SC","STKaiti","KaiTi","Songti SC",serif';

export type TexName = 'wood' | 'bronze' | 'table' | 'room' | 'paper' | 'carving' | 'zhuque' | 'qinglong' | 'baihu' | 'xuanwu';

const FALLBACK: Record<TexName, string> = {
  wood: '#4a1f14',
  bronze: '#7d6238',
  table: '#1c120c',
  room: '#0a0806',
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
          loader.load(`./tex/${n}.webp`, fin, undefined, () => fin(flat(FALLBACK[n])));
        }),
    ),
  );
  return out;
}

export interface Mats {
  tex: Record<TexName, THREE.Texture>;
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
  const woodMap = tile(tex.wood, 1, 1);
  const bronzeMap = tile(tex.bronze, 1, 1);
  const carvingMap = tile(tex.carving, 1, 1);

  const wood = new THREE.MeshPhysicalMaterial({
    map: woodMap,
    color: new THREE.Color(1.15, 1.0, 0.95),
    roughness: 0.46,
    metalness: 0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.28,
  });
  const woodDark = wood.clone();
  woodDark.color = new THREE.Color(0.55, 0.46, 0.44);
  const carved = new THREE.MeshPhysicalMaterial({
    map: carvingMap,
    bumpMap: carvingMap,
    bumpScale: 2.2,
    color: new THREE.Color(0.95, 0.85, 0.82),
    roughness: 0.5,
    clearcoat: 0.4,
    clearcoatRoughness: 0.35,
  });
  const bronze = new THREE.MeshStandardMaterial({
    map: bronzeMap,
    color: new THREE.Color(1.5, 1.28, 0.95),
    metalness: 1,
    roughness: 0.36,
  });
  const bronzeDark = new THREE.MeshStandardMaterial({
    map: bronzeMap,
    color: new THREE.Color(0.62, 0.52, 0.4),
    metalness: 1,
    roughness: 0.52,
  });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe6b860, metalness: 1, roughness: 0.24 });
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
  return { tex, wood, woodDark, carved, bronze, bronzeDark, gold, iron, felt, jade, jadeTube, paper };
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

export function box(w: number, h: number, d: number, mat: THREE.Material, r = 0): THREE.Mesh {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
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

/** 鎏金錾刻：透明底上的金色字/纹，浮在表面之上一丝 */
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
