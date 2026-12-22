import * as THREE from 'three';
import { forge } from '../engine/forge';

/**
 * 紫檀、旧铜、鎏金、案面四套表面。每套三张：颜色、法线、（粗糙度 + 金属度）。
 * 颜色之外的两张才是「像真东西」的来处：打蜡的木面有深浅不一的光，铜的凹处发乌、摸得到的地方发亮。
 */
export interface Surface {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  /** 绿 = 粗糙度，蓝 = 金属度（three 的约定），同一张图两处用 */
  orm: THREE.Texture;
}

/** 三个输出共用一段：H() 是高度，C() 是颜色（线性），R() 是 (粗糙度, 金属度) */
const MAIN = `
void main() {
  if (uOut == 0) { frag = vec4(toSrgb(C(uv)), 1.0); return; }
  if (uOut == 1) {
    vec2 e = 1.0 / uSize;
    float dx = H(uv + vec2(e.x, 0.0)) - H(uv - vec2(e.x, 0.0));
    float dy = H(uv + vec2(0.0, e.y)) - H(uv - vec2(0.0, e.y));
    vec3 n = normalize(vec3(-dx * uSize.x * RELIEF, -dy * uSize.y * RELIEF, 1.0));
    frag = vec4(n * 0.5 + 0.5, 1.0);
    return;
  }
  vec2 r = R(uv);
  frag = vec4(1.0, r.x, r.y, 1.0);
}`;

/** 紫檀：木纹顺着 u。深紫褐的底，细密的纤维，一道道深色的筋，满布短短的棕眼 */
const ZITAN = `
#define RELIEF 0.00017
float warpY(vec2 p) { return p.y + (fbm(p * vec2(2.0, 3.0), vec2(2.0, 3.0), 4, 11u) - 0.5) * 0.062 + (fbm(p * vec2(5.0, 4.0), vec2(5.0, 4.0), 2, 17u) - 0.5) * 0.01; }
float bands(vec2 p, float y) { return fbm(vec2(p.x * 1.0, y * 9.0), vec2(1.0, 9.0), 3, 23u); }
float veins(vec2 p, float y) { float n = fbm(vec2(p.x * 1.0, y * 38.0), vec2(1.0, 38.0), 3, 31u); return smoothstep(0.52, 0.72, n); }
float fibre(vec2 p, float y) { return noise(vec2(p.x * 9.0, y * 190.0), vec2(9.0, 190.0), 41u); }
float pores(vec2 p, float y) {
  float n = noise(vec2(p.x * 62.0, y * 640.0), vec2(62.0, 640.0), 53u);
  float gate = noise(vec2(p.x * 6.0, y * 22.0), vec2(6.0, 22.0), 59u);
  return smoothstep(0.66, 0.8, n + (gate - 0.5) * 0.18);
}
float H(vec2 p) { float y = warpY(p); return 0.35 * fibre(p, y) - 0.55 * pores(p, y); }
vec3 C(vec2 p) {
  float y = warpY(p);
  float b = bands(p, y);
  vec3 c = mix(vec3(0.036, 0.0128, 0.0112), vec3(0.102, 0.0345, 0.0225), smoothstep(0.28, 0.72, b));
  c = mix(c, vec3(0.155, 0.064, 0.035), 0.4 * smoothstep(0.6, 0.82, fbm(vec2(p.x * 2.0, y * 40.0), vec2(2.0, 40.0), 2, 61u)));
  c *= mix(1.0, 0.45, veins(p, y));
  c *= 0.8 + 0.4 * fibre(p, y);
  c *= 1.0 - 0.36 * pores(p, y);
  return c;
}
vec2 R(vec2 p) {
  float y = warpY(p);
  float wax = fbm(p * vec2(3.0, 4.0), vec2(3.0, 4.0), 4, 71u);
  return vec2(clamp(0.62 + (wax - 0.5) * 0.55 + 0.35 * pores(p, y) + 0.08 * fibre(p, y), 0.0, 1.0), 0.0);
}`;

/** 旧铜：摸亮的黄铜底，凹处沉着褐色包浆，密密的黑麻点，零星几道划痕和一点铜绿 */
const BRONZE = `
#define RELIEF 0.00055
float grime(vec2 p) { return smoothstep(0.36, 0.7, 0.72 * fbm(p * 4.0, vec2(4.0), 5, 101u) + 0.28 * fbm(p * 23.0, vec2(23.0), 3, 103u)); }
float verd(vec2 p) { return smoothstep(0.7, 0.8, fbm(p * 9.0, vec2(9.0), 5, 113u)) * smoothstep(0.52, 0.7, fbm(p * 3.0, vec2(3.0), 3, 127u)); }
float specks(vec2 p) { return smoothstep(0.7, 0.88, noise(p * 74.0, vec2(74.0), 131u)) * smoothstep(0.42, 0.7, fbm(p * 6.0, vec2(6.0), 3, 133u)); }
float nick(vec2 p) {
  float a = smoothstep(0.86, 0.95, noise(vec2(p.x * 5.0, p.y * 260.0), vec2(5.0, 260.0), 151u)) * smoothstep(0.55, 0.7, noise(p * vec2(7.0, 11.0), vec2(7.0, 11.0), 153u));
  float b = smoothstep(0.86, 0.95, noise(vec2(p.x * 260.0, p.y * 6.0), vec2(260.0, 6.0), 157u)) * smoothstep(0.58, 0.72, noise(p * vec2(9.0, 5.0), vec2(9.0, 5.0), 159u));
  return max(a, b);
}
float H(vec2 p) { return 0.5 * fbm(p * 18.0, vec2(18.0), 4, 139u) + 0.16 * noise(p * 210.0, vec2(210.0), 141u) - 0.42 * specks(p) - 0.4 * nick(p) + 0.5 * verd(p); }
vec3 C(vec2 p) {
  float g = grime(p);
  vec3 c = mix(vec3(0.66, 0.43, 0.185), vec3(0.17, 0.095, 0.046), g * 0.9);
  c *= 0.84 + 0.32 * fbm(p * 60.0, vec2(60.0), 2, 143u);
  c *= 1.0 - 0.72 * specks(p);
  c = mix(c, vec3(0.7, 0.5, 0.26), 0.35 * nick(p));
  c = mix(c, vec3(0.055, 0.105, 0.075), 0.75 * verd(p));
  return c / TINT;
}
vec2 R(vec2 p) {
  float g = grime(p), v = verd(p);
  float smudge = fbm(p * vec2(6.0, 5.0), vec2(6.0, 5.0), 4, 149u);
  return vec2(clamp(0.74 + 0.3 * g + 0.3 * v + (smudge - 0.5) * 0.4 + 0.2 * specks(p) - 0.1 * nick(p), 0.0, 1.0), 1.0 - 0.7 * v - 0.25 * specks(p));
}`;

/** 鎏金：颜色不用图，只要手摸过的光泽和极浅的錾痕 */
const GILT = `
#define RELIEF 0.0005
float H(vec2 p) { return 0.7 * fbm(p * 16.0, vec2(16.0), 4, 201u) + 0.2 * noise(vec2(p.x * 6.0, p.y * 120.0), vec2(6.0, 120.0), 203u); }
float wear(vec2 p) { return smoothstep(0.55, 0.78, fbm(p * 5.0, vec2(5.0), 5, 211u)); }
vec3 C(vec2 p) { return mix(vec3(1.0), vec3(0.52, 0.34, 0.24), 0.75 * wear(p)) * (0.92 + 0.16 * fbm(p * 11.0, vec2(11.0), 3, 217u)); }
vec2 R(vec2 p) { return vec2(clamp(0.58 + (fbm(p * 6.0, vec2(6.0), 4, 223u) - 0.5) * 0.7 + 0.3 * wear(p), 0.0, 1.0), 1.0); }`;

/** 从一张现成的颜色图推出凹凸和光泽：暗的缝低下去、发涩，亮的面抹过油 */
const FROM_IMAGE = `
#define RELIEF 0.0016
float L(vec2 p, float lod) { return dot(toLinear(textureLod(src, p, lod).rgb), vec3(0.2126, 0.7152, 0.0722)); }
float H(vec2 p) { return sqrt(L(p, 0.0)) - 0.5 * sqrt(L(p, 5.0)); }
vec3 C(vec2 p) { return toLinear(texture(src, p).rgb); }
vec2 R(vec2 p) {
  float cav = clamp((sqrt(L(p, 5.0)) - sqrt(L(p, 0.0))) * 5.0, 0.0, 1.0);
  float oil = fbm(p * vec2(5.0, 4.0), vec2(5.0, 4.0), 4, 307u);
  return vec2(clamp(0.6 + (oil - 0.5) * 0.7 + 0.4 * cav, 0.0, 1.0), 0.0);
}`;

function tex(c: HTMLCanvasElement, srgb: boolean): THREE.Texture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function make(size: number, recipe: string, images: Record<string, TexImageSource> = {}): Surface | null {
  const maps = [0, 1, 2].map((k) => forge(size, size, recipe + MAIN, k, images));
  if (maps.some((m) => !m)) return null;
  return { map: tex(maps[0]!, true), normalMap: tex(maps[1]!, false), orm: tex(maps[2]!, false) };
}

export const zitan = () => make(1024, ZITAN);
/** tint：材质颜色乘在图上，先除掉。各关克隆的铜材质留着原来的乘色，换了自己的贴图也不变色 */
export const oldBronze = (tint: THREE.Color) =>
  make(1024, BRONZE.replace('TINT', `vec3(${[tint.r, tint.g, tint.b].map((v) => v.toFixed(3)).join(', ')})`));
export const gilt = () => make(512, GILT);
export const fromImage = (img: TexImageSource) => make(1024, FROM_IMAGE, { src: img });
