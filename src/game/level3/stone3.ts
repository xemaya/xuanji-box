import * as THREE from 'three';
import { forge, forgeDone } from '../../engine/forge';
import { blockGeometry, type P3 } from './craft3';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * 小样的石座面：一整块青石，沿边一道阴线，水轮底下一方浅池，池边一道沟通到退水壶。
 * 水渍不是随便撒的：轮子甩到哪儿、壶座往哪儿滴，石头就在哪儿发黑，边上结一圈白碱。
 */
export interface Slab {
  /** 座面中心、长宽（局部） */
  x: number;
  z: number;
  w: number;
  d: number;
  /** 面高 */
  y: number;
}

/** 池子：水轮正底下 */
export interface Basin {
  x: number;
  z: number;
  w: number;
  d: number;
  /** 沟通到哪儿（退水壶） */
  to: [number, number];
}

const STONE = `
#define SW float(WIDTH)
#define SD float(DEPTH)
const vec4 BASIN = vec4(BX, BZ, BW, BD);
vec2 at(vec2 uv) { return vec2(uv.x * SW, (1.0 - uv.y) * SD); }
float nz(vec2 p, float f, uint s) { return fbm(p * f, vec2(4096.0), 4, s); }
float edge(vec2 p) { return min(min(p.x, SW - p.x), min(p.y, SD - p.y)); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
float basin(vec2 p) { vec2 q = abs(p - BASIN.xy) - BASIN.zw * 0.5; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
float gully(vec2 p) { return seg(p, vec2(TX, BZ), vec2(TX, TZ)); }
// 边上一道阴线，池子到退水壶一道沟
float groove(vec2 p) { return 1.0 - smoothstep(0.006, 0.014, abs(edge(p) - 0.13)); }
float trench(vec2 p) { return 1.0 - smoothstep(0.018, 0.032, gully(p) + 200.0 * step(basin(p), -0.02)); }
// 錾子打过的麻点，磨平了大半
float chisel(vec2 p) { return smoothstep(0.66, 0.8, noise(p * 34.0, vec2(4096.0), 7u)) * smoothstep(0.4, 0.6, nz(p, 2.2, 9u)); }
float chip(vec2 p) { return smoothstep(0.62, 0.72, nz(p, 5.0, 91u) + 0.35 * smoothstep(0.09, 0.0, edge(p))) ; }
float ringAt(vec2 p, vec2 c, float r, float w, uint s) { float l = length(p - c) + (nz(p, 3.0, s) - 0.5) * 0.1; return smoothstep(w, 0.0, abs(l - r)); }
/** 湿：0 干，1 常年泡着 */
float wet(vec2 p) {
  float n = nz(p, 1.7, 21u) - 0.5, m = nz(p, 6.0, 27u) - 0.5;
  float b = basin(p), w = 0.92 - 1.25 * max(b, 0.0);
  // 池沿高出来，干得快
  w -= 0.75 * smoothstep(0.0, 0.012, b) * (1.0 - smoothstep(0.05, 0.062, b));
  w = max(w, 0.95 - 4.5 * gully(p));
  w = max(w, 0.8 - 2.2 * length(p - vec2(TX, TZ)));
  w = max(w, 0.62 - 1.6 * abs(p.y - 0.62) - 0.5 * smoothstep(3.55, 4.3, p.x) - 1.4 * smoothstep(3.0, 2.5, p.x));
  return smoothstep(0.34, 0.62, w + n * 1.1 + m * 0.4);
}
float H(vec2 uv) {
  vec2 p = at(uv);
  return 0.35 * nz(p, 9.0, 31u) + 0.12 * nz(p, 60.0, 37u) - 0.2 * chisel(p) - 1.5 * groove(p) - 2.2 * trench(p) - 0.7 * chip(p);
}
vec3 C(vec2 uv) {
  vec2 p = at(uv);
  float big = nz(p, 1.1, 41u), fine = nz(p, 14.0, 43u);
  vec3 c = mix(vec3(0.046, 0.042, 0.037), vec3(0.118, 0.103, 0.084), smoothstep(0.3, 0.72, 0.6 * big + 0.4 * fine));
  // 石筋：几道浅色的细纹
  float vein = 1.0 - smoothstep(0.0, 0.018, abs(nz(p + 3.0 * nz(p, 0.8, 53u), 0.9, 47u) - 0.5));
  c = mix(c, vec3(0.2, 0.185, 0.16), 0.32 * vein * smoothstep(0.45, 0.6, nz(p, 1.4, 59u)));
  c *= 1.0 - 0.25 * chisel(p) - 0.55 * groove(p) - 0.5 * trench(p);
  c *= 0.86 + 0.28 * noise(p * 90.0, vec2(4096.0), 61u);
  c = mix(c, vec3(0.19, 0.17, 0.14), 0.5 * chip(p));
  float w = wet(p);
  c *= mix(1.0, 0.36, w);
  c = mix(c, vec3(0.03, 0.05, 0.032), 0.5 * w * smoothstep(0.5, 0.7, nz(p, 4.0, 67u)));
  // 水痕边上的白碱，和退水壶挪过的一圈印子
  float tide = w * (1.0 - w) * 4.0;
  c += vec3(0.075, 0.07, 0.058) * tide * tide * (0.4 + 1.2 * nz(p, 11.0, 71u));
  c += vec3(0.05, 0.046, 0.038) * (ringAt(p, vec2(TX + 0.05, TZ + 0.02), 0.31, 0.022, 73u) + 0.7 * ringAt(p, vec2(3.95, 2.3), 0.2, 0.016, 79u));
  return c;
}
vec2 R(vec2 uv) {
  vec2 p = at(uv);
  float w = wet(p);
  return vec2(clamp(mix(0.78 + 0.25 * (nz(p, 7.0, 83u) - 0.5), 0.3 + 0.45 * nz(p, 5.0, 89u), w), 0.06, 1.0), 0.0);
}
void main() {
  if (uOut == 0) { frag = vec4(toSrgb(C(uv)), 1.0); return; }
  if (uOut == 1) {
    vec2 e = 1.0 / uSize;
    float dx = (H(uv + vec2(e.x, 0.0)) - H(uv - vec2(e.x, 0.0))) * uSize.x / SW;
    float dy = (H(uv + vec2(0.0, e.y)) - H(uv - vec2(0.0, e.y))) * uSize.y / SD;
    frag = vec4(normalize(vec3(-dx * 0.006, -dy * 0.006, 1.0)) * 0.5 + 0.5, 1.0);
    return;
  }
  vec2 r = R(uv);
  frag = vec4(1.0, r.x, r.y, 1.0);
}`;

export function stoneMat(s: Slab, b: Basin): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const left = s.x - s.w / 2;
  const back = s.z - s.d / 2;
  const def: Record<string, number> = { WIDTH: s.w, DEPTH: s.d, BX: b.x - left, BZ: b.z - back, BW: b.w, BD: b.d, TX: b.to[0] - left, TZ: b.to[1] - back };
  const body = Object.entries(def).map(([k, v]) => `#define ${k} ${v.toFixed(4)}`).join('\n') + STONE;
  const maps = [0, 1, 2].map((k) => forge(1536, 960, body, k));
  forgeDone();
  if (maps.some((m) => !m)) {
    mat.color.set(0x2c2823);
    mat.roughness = 0.7;
    return mat;
  }
  const [map, normal, orm] = maps.map((c, k) => {
    const t = new THREE.CanvasTexture(c!);
    t.colorSpace = k ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
  mat.map = map;
  mat.normalMap = normal;
  mat.roughnessMap = orm;
  return mat;
}

/** 座面和池沿并成一件，贴图一律按座面上的位置铺 */
export function buildSlab(s: Slab, b: Basin, mat: THREE.Material): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const top = blockGeometry([s.w, 0.06, s.d], 0.012, 1);
  top.translate(s.x, s.y - 0.03, s.z);
  parts.push(top);
  const K = 0.055;
  const kerbs: [P3, P3][] = [
    [[b.w + K * 2, 0.07, K], [b.x, s.y + 0.02, b.z - (b.d + K) / 2]],
    [[b.w + K * 2, 0.07, K], [b.x, s.y + 0.02, b.z + (b.d + K) / 2]],
    [[K, 0.07, b.d], [b.x - (b.w + K) / 2, s.y + 0.02, b.z]],
    [[K, 0.07, b.d], [b.x + (b.w + K) / 2, s.y + 0.02, b.z]],
  ];
  for (const [size, at] of kerbs) parts.push(blockGeometry(size, 0.012, 1).translate(...at));
  const g = mergeGeometries(parts)!;
  const p = g.attributes.position;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const nor = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    // 立着的面往里折着取图，不拉成条
    const down = Math.abs(p.getY(i) - s.y);
    uv.setXY(i, (p.getX(i) - s.x - Math.sign(Math.round(nor.getX(i))) * down) / s.w + 0.5, 0.5 - (p.getZ(i) - s.z - Math.sign(Math.round(nor.getZ(i))) * down) / s.d);
  }
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
