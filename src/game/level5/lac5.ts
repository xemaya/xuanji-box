import * as THREE from 'three';
import { forge, forgeDone } from '../../engine/forge';
import { variant, type Mats } from '../mats';
import type { Ctx } from '../ctx';
import { loadChapterTexture } from '../chapterTextures';
import { ART5, INNER, PATCH, paintSheet, PPU, SHEET, type Art, type Face } from './paint5';
import type { G2 } from './brush5';

/**
 * 奁的几种料：黑漆、朱漆、描金（黑漆底上的一整张大图）、银平脱（盖里的朱漆地，也在那张图上）、青白玉。
 * 漆和玉在载入时烘在显卡上；描金要等 l5_* 那几幅画到了才画（paint5.ts），没到之前先是一层素黑漆。
 */
/** 断纹：漆面几十年下来裂的细纹。横着一道道的蛇腹断，夹几处冰裂 */
const CRACK = `
float cell(vec2 p, vec2 per, uint seed) {
  ivec2 i = ivec2(floor(p)), q = ivec2(per);
  vec2 f = fract(p);
  float a = 9.0, b = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 o = ivec2(x, y);
    vec2 c = vec2(o) + vec2(hash(i + o, q, seed), hash(i + o, q, seed + 7u)) - f;
    float d = dot(c, c);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(b) - sqrt(a);
}
float crack(vec2 p, vec2 per) {
  vec2 w = p + 0.22 * vec2(noise(p * 1.7, per * 2.0, 5u) - 0.5, noise(p * 1.7, per * 2.0, 6u) - 0.5);
  float belly = cell(w * vec2(1.0, 3.0), per * vec2(1.0, 3.0), 3u);
  float gate = smoothstep(0.44, 0.62, fbm(p * 0.5, max(per * 0.5, vec2(1.0)), 3, 9u));
  return (1.0 - smoothstep(0.012, 0.05, belly)) * gate;
}
`;
const MAIN = `
void main() {
  if (uOut == 0) { frag = vec4(toSrgb(C(uv)), 1.0); return; }
  if (uOut == 1) {
    vec2 e = 1.0 / uSize;
    vec3 n = normalize(vec3(-(H(uv + vec2(e.x, 0.0)) - H(uv - vec2(e.x, 0.0))) * uSize.x * RELIEF.x, -(H(uv + vec2(0.0, e.y)) - H(uv - vec2(0.0, e.y))) * uSize.y * RELIEF.y, 1.0));
    frag = vec4(n * 0.5 + 0.5, 1.0);
    return;
  }
  vec2 r = R(uv);
  frag = vec4(1.0, r.x, r.y, 1.0);
}`;

/** 黑漆：近黑的底透一点褐，手摸处发亮，断纹里积着灰 */
const BLACK = `${CRACK}
#define RELIEF vec2(0.0006)
float K(vec2 p) { return crack(p * 20.0, vec2(20.0)); }
float H(vec2 p) { return 0.25 * fbm(p * 7.0, vec2(7.0), 4, 21u) - 0.3 * K(p); }
vec3 C(vec2 p) {
  float m = fbm(p * 3.0, vec2(3.0), 4, 23u);
  vec3 c = mix(vec3(0.0075, 0.0052, 0.0045), vec3(0.021, 0.0115, 0.0078), smoothstep(0.4, 0.75, m));
  c = mix(c, vec3(0.06, 0.021, 0.012), 0.55 * smoothstep(0.66, 0.8, fbm(p * 6.0, vec2(6.0), 4, 27u)));
  return mix(c, vec3(0.036, 0.026, 0.018), 0.42 * K(p));
}
vec2 R(vec2 p) { return vec2(clamp(0.5 + (fbm(p * 5.0, vec2(5.0), 4, 31u) - 0.5) * 0.6 + 0.35 * K(p), 0.0, 1.0), 0.0); }`;

/** 朱漆：朱红里带刷痕，角落沉、当中亮 */
const RED = `${CRACK}
#define RELIEF vec2(0.0005)
float K(vec2 p) { return crack(p * 7.0 + 0.3, vec2(7.0)); }
float brushed(vec2 p) { return noise(vec2(p.x * 5.0, p.y * 90.0), vec2(5.0, 90.0), 41u); }
float H(vec2 p) { return 0.16 * brushed(p) + 0.2 * fbm(p * 8.0, vec2(8.0), 3, 43u) - 0.5 * K(p); }
vec3 C(vec2 p) {
  float m = fbm(p * vec2(3.0, 4.0), vec2(3.0, 4.0), 4, 47u);
  vec3 c = mix(vec3(0.115, 0.0098, 0.0058), vec3(0.235, 0.0245, 0.0115), smoothstep(0.32, 0.72, m)) * (0.86 + 0.28 * brushed(p));
  return mix(c, vec3(0.028, 0.006, 0.004), 0.75 * K(p));
}
vec2 R(vec2 p) { return vec2(clamp(0.52 + (fbm(p * 5.0, vec2(5.0), 4, 53u) - 0.5) * 0.6 + 0.3 * K(p), 0.0, 1.0), 0.0); }`;

/** 青白玉：蜡白里泛青，絮在里头 */
const JADE = `
#define RELIEF vec2(0.00025)
float H(vec2 p) { return fbm(p * 14.0, vec2(14.0), 3, 61u); }
vec3 C(vec2 p) {
  vec2 w = p + 0.1 * vec2(fbm(p * 3.0, vec2(3.0), 3, 63u), fbm(p * 3.0, vec2(3.0), 3, 65u));
  float a = fbm(w * 4.0, vec2(4.0), 5, 67u);
  vec3 c = mix(vec3(0.215, 0.30, 0.225), vec3(0.47, 0.53, 0.43), smoothstep(0.3, 0.7, a));
  c = mix(c, vec3(0.62, 0.65, 0.56), 0.5 * smoothstep(0.6, 0.76, fbm(w * 9.0, vec2(9.0), 4, 69u)));
  return mix(c, vec3(0.30, 0.17, 0.07), 0.55 * smoothstep(0.7, 0.8, fbm(p * 3.0 + 0.4, vec2(3.0), 4, 71u)));
}
vec2 R(vec2 p) { return vec2(clamp(0.5 + (fbm(p * 6.0, vec2(6.0), 4, 73u) - 0.5) * 0.4, 0.0, 1.0), 0.0); }`;

/** 描金：ink 的红绿蓝是黄金、赤金、银各有多厚。厚处是一片金，薄处是撒的金粉；磨掉的地方露出底下的朱红金胶 */
const GILD = (red: string, hole: string) => `${CRACK}
#define RELIEF vec2(0.00020, 0.00030)
const vec2 PX = vec2(${SHEET.w}.0, ${SHEET.h}.0);
vec3 inkAt(vec2 p) { return texture(ink, p).rgb; }
/** 磨损：成片的、和一道道蹭的 */
float rub(vec2 p) {
  float a = smoothstep(0.52, 0.74, fbm(p * vec2(9.0, 13.0), vec2(9.0, 13.0), 5, 81u));
  float b = smoothstep(0.74, 0.86, noise(p * vec2(60.0, 230.0), vec2(60.0, 230.0), 83u)) * smoothstep(0.45, 0.6, fbm(p * vec2(6.0, 9.0), vec2(6.0, 9.0), 3, 85u));
  return clamp(0.8 * a + b, 0.0, 1.0);
}
vec3 leaf(vec2 p) {
  vec3 k = inkAt(p);
  float g = hash(ivec2(floor(p * PX / 1.6)), ivec2(4096), 91u);
  vec3 dust = step(vec3(g), k * 0.86) * smoothstep(0.02, 0.2, k) * 0.92;
  vec3 solid = smoothstep(0.62, 0.9, k);
  float grain = noise(p * PX / 5.0, floor(PX / 5.0), 93u);
  float worn = rub(p) * (0.55 + 0.9 * grain);
  return max(solid, dust) * (1.0 - smoothstep(0.42, 0.85, worn));
}
float K(vec2 p) { return crack(p * PX / 62.0, floor(PX / 62.0)); }
float isRed(vec2 p) { vec2 q = p * PX; q.y = PX.y - q.y; vec4 b = ${red}; vec3 o = ${hole}; float r = step(b.x, q.x) * step(q.x, b.x + b.z) * step(b.y, q.y) * step(q.y, b.y + b.w); return r * step(o.z, length(q - o.xy)); }
float H(vec2 p) { vec3 k = inkAt(p); return 0.85 * max(k.r, max(k.g, k.b)) - 0.3 * K(p) + 0.14 * fbm(p * PX / 60.0, floor(PX / 60.0), 2, 95u); }
vec3 C(vec2 p) {
  float m = fbm(p * vec2(6.0, 9.0), vec2(6.0, 9.0), 4, 97u);
  vec3 blk = mix(vec3(0.0075, 0.0052, 0.0045), vec3(0.019, 0.0105, 0.0072), smoothstep(0.4, 0.75, m));
  vec3 rd = mix(vec3(0.105, 0.009, 0.0055), vec3(0.205, 0.0205, 0.0105), smoothstep(0.32, 0.72, m));
  float r = isRed(p);
  vec3 c = mix(blk, rd, r);
  c = mix(c, mix(vec3(0.036, 0.026, 0.018), vec3(0.028, 0.006, 0.004), r), mix(0.42, 0.7, r) * K(p));
  vec3 k = inkAt(p), l = leaf(p);
  // 金下头打的是朱红的金胶：磨了金，露一点红
  c = mix(c, vec3(0.088, 0.012, 0.006), 0.75 * smoothstep(0.5, 0.95, max(k.r, k.g)) * (1.0 - max(l.r, l.g)));
  // 画上的明暗：金薄的地方沉下去，羽毛、山石的皴线才看得出
  float tone = (0.78 + 0.4 * fbm(p * PX / 90.0, floor(PX / 90.0), 3, 99u)) * mix(0.2, 1.0, smoothstep(0.25, 0.97, max(k.r, max(k.g, k.b))));
  c = mix(c, vec3(0.88, 0.555, 0.20) * tone, l.r);
  c = mix(c, vec3(0.80, 0.315, 0.115) * tone, l.g);
  c = mix(c, vec3(0.56, 0.575, 0.57) * tone, l.b);
  return c;
}
vec2 R(vec2 p) {
  vec3 l = leaf(p);
  float g = max(l.r, max(l.g, l.b));
  float s = fbm(p * vec2(11.0, 16.0), vec2(11.0, 16.0), 4, 101u) - 0.5;
  return vec2(clamp(mix(0.42 + s * 0.5 + 0.35 * K(p), 0.44 + s * 0.4 + 0.1 * l.b, g), 0.0, 1.0), g);
}`;

function tex(c: HTMLCanvasElement, srgb: boolean, tile: boolean): THREE.Texture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function bake(w: number, h: number, body: string, o: { half?: boolean; tile?: boolean; ink?: HTMLCanvasElement } = {}) {
  const k = o.half ? 0.5 : 1;
  const at = (out: number, q: number) => forge(w * q, h * q, body + MAIN, out, o.ink ? { ink: o.ink } : {});
  const [a, b, c] = [at(0, 1), at(1, k), at(2, k)];
  return a && b && c ? { map: tex(a, true, !!o.tile), normalMap: tex(b, false, !!o.tile), orm: tex(c, false, !!o.tile) } : null;
}

export interface Lac {
  /** 黑漆、朱漆：能磨出棱 */
  black: THREE.MeshPhysicalMaterial;
  red: THREE.MeshPhysicalMaterial;
  /** 描金的面 */
  gild: THREE.MeshPhysicalMaterial;
  /** 青白玉 */
  jade: THREE.MeshPhysicalMaterial;
  /** 铜件：旧铜、暗铜、鎏金，就是全作共用的那几份 */
  bronze: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  /** 紫檀：镜架 */
  wood: THREE.MeshPhysicalMaterial;
}

let made: Lac | null = null;
let doorEdges: ((g: G2, w: number, h: number) => void) | undefined;
/** 门心板的金边要照孔眼描：men5.ts 载入时先登记进来 */
export const drawDoorWith = (f: (g: G2, w: number, h: number) => void) => { doorEdges = f; };

export function lacquer(ctx: Ctx): Lac {
  return (made ??= makeLac(ctx.mats));
}
/** 物品栏里单看的零件也用这几种料；大图没画过就先画 */
export const lacOf = (m: Mats): Lac => (made ??= makeLac(m));

function makeLac(m: Mats): Lac {
  const black0 = bake(1024, 1024, BLACK, { tile: true });
  const red0 = bake(1024, 1024, RED, { tile: true, half: true });
  const jade0 = bake(512, 512, JADE, { tile: true });
  const p = PATCH.inner;
  const f = (v: number) => v.toFixed(1);
  const red = `vec4(${f(p.x)}, ${f(p.y)}, ${f(p.w * PPU)}, ${f(p.h * PPU)})`;
  const hole = `vec3(${f(p.x + (p.w / 2 + INNER.cx) * PPU)}, ${f(p.y + (p.h / 2 - INNER.cy) * PPU)}, ${f(((INNER.ring + INNER.r) / 2) * PPU)})`;
  forgeDone();
  // 描金大图先占好位置，底色是黑漆；画到齐了一次烘好、抄进去
  const blank = (w: number, h: number, fill: string) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
    return c;
  };
  const gild0 = { map: tex(blank(SHEET.w, SHEET.h, '#120d0b'), true, false), normalMap: tex(blank(SHEET.w / 2, SHEET.h / 2, '#8080ff'), false, false), orm: tex(blank(SHEET.w / 2, SHEET.h / 2, '#ff7a00'), false, false) };
  const into = (t: THREE.Texture, c: CanvasImageSource, over?: string) => {
    const k = t.image as HTMLCanvasElement;
    const g = k.getContext('2d')!;
    g.drawImage(c, 0, 0, k.width, k.height);
    if (over) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = over;
      g.fillRect(0, 0, k.width, k.height);
      g.globalCompositeOperation = 'source-over';
    }
    t.needsUpdate = true;
  };
  // 一张没下载到，描金先用笔画的那一版；隔一会儿再要两回，要到了重烘
  const art: Art = {};
  const paint = () => {
    const done = bake(SHEET.w, SHEET.h, GILD(red, hole), { half: true, ink: paintSheet({ door: doorEdges }, art) });
    forgeDone();
    if (done) for (const k of ['map', 'normalMap', 'orm'] as const) into(gild0[k], done[k].image as HTMLCanvasElement);
  };
  const again = async (name: string): Promise<THREE.Texture | null> => {
    for (const s of [2, 8]) {
      await new Promise((r) => setTimeout(r, s * 1000));
      const t = await new THREE.TextureLoader().loadAsync(`./tex/${name}.webp`).catch(() => null);
      if (t) return t;
    }
    return null;
  };
  void Promise.all(ART5.map((n) => loadChapterTexture(n))).then(async (list) => {
    const keep = (t: THREE.Texture | null, n: (typeof ART5)[number]) => { if (t) art[n] = t.image as CanvasImageSource; };
    ART5.forEach((n, i) => keep(list[i], n));
    paint();
    const lost = ART5.filter((_, i) => !list[i]);
    if (!lost.length) return;
    const more = await Promise.all(lost.map(again));
    if (!more.some(Boolean)) return;
    lost.forEach((n, i) => keep(more[i], n));
    paint();
  });
  void loadChapterTexture('l5_zhuli').then((t) => t ?? again('l5_zhuli')).then((t) => t && red0 && into(red0.map, t.image as CanvasImageSource, '#b9a7a0'));
  // 从共用的紫檀克隆：棱上磨亮的那段着色器跟着过来
  const skin = (s: ReturnType<typeof bake>, period: number, o: THREE.MeshPhysicalMaterialParameters) => {
    const k = variant(m.woodDark, { map: s?.map ?? null, normalMap: s?.normalMap ?? null, roughnessMap: s?.orm ?? null, metalnessMap: null, color: 0xffffff, roughness: 1, ...o });
    k.normalScale = new THREE.Vector2(0.8, 0.8);
    k.userData.grain = period;
    return k;
  };
  const black = skin(black0, 1.9, { roughness: 0.78, clearcoat: 0.6, clearcoatRoughness: 0.28 });
  const redM = skin(red0, 1.6, { roughness: 0.85, clearcoat: 0.45, clearcoatRoughness: 0.32 });
  const gild = new THREE.MeshPhysicalMaterial({
    map: gild0.map, normalMap: gild0.normalMap, roughnessMap: gild0.orm, metalnessMap: gild0.orm,
    color: 0xffffff, roughness: 1, metalness: 1, clearcoat: 0.45, clearcoatRoughness: 0.3, normalScale: new THREE.Vector2(0.9, 0.9),
  });
  const jade = new THREE.MeshPhysicalMaterial({ map: jade0?.map ?? null, normalMap: jade0?.normalMap ?? null, roughnessMap: jade0?.orm ?? null, color: 0xd6e0cf, roughness: 0.75, metalness: 0, specularIntensity: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.25, emissive: 0x9fc8a8, emissiveMap: jade0?.map ?? null, emissiveIntensity: 0.03 });
  jade.userData.grain = 1.1;
  return { black, red: redM, gild, jade, bronze: m.bronze, dark: m.bronzeDark, gold: m.gold, wood: m.woodDark };
}

/** 把一件平着的几何贴到描金大图的某一面上。uv 用这一面自己的坐标（分米，左下角为原点） */
export function onFace(g: THREE.BufferGeometry, face: Face, at: (i: number, p: THREE.BufferAttribute) => [number, number]): THREE.BufferGeometry {
  const f = PATCH[face];
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const inset = 1.5 / PPU;
  for (let i = 0; i < pos.count; i++) {
    const [x, y] = at(i, pos);
    const X = Math.min(f.w - inset, Math.max(inset, x));
    const Y = Math.min(f.h - inset, Math.max(inset, y));
    uv[i * 2] = (f.x + X * PPU) / SHEET.w;
    uv[i * 2 + 1] = 1 - (f.y + (f.h - Y) * PPU) / SHEET.h;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
