import * as THREE from 'three';
import { forge, forgeDone } from '../engine/forge';
import { shadowRevision } from '../engine/lighting';
import { canvasTex, FONT_KAI } from './mats';

/**
 * 书斋的实景：四面书架、柱、窗、地砖都是真模型，光在搭的时候一次算进顶点颜色里，
 * 不占实时光源，整间屋子只有几次绘制。单位：1 ≈ 9 厘米，地面在 y = -9。
 */

const FLOOR = -9;
const TOP = 25;
const HALF = 45;

/** 固定的随机数：每次打开，书都摆在同一个地方 */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type RGB = [number, number, number];
/** 一个时辰的屋子：落地烛亮几成、底光、东南西三面窗各透进什么光 */
export interface Hour { lamp: number; desk: number; amb: RGB; e: RGB; s: RGB; w: RGB }
export const HOURS = {
  初夜: { lamp: 1, desk: 1, amb: [0.032, 0.026, 0.023], e: [0.2, 0.3, 0.56], s: [0.03, 0.045, 0.09], w: [0.02, 0.03, 0.06] },
  夜深: { lamp: 0.8, desk: 0.8, amb: [0.026, 0.023, 0.024], e: [0.14, 0.21, 0.4], s: [0.12, 0.18, 0.34], w: [0.02, 0.03, 0.06] },
  夜半: { lamp: 0.72, desk: 0.6, amb: [0.024, 0.022, 0.024], e: [0.05, 0.08, 0.16], s: [0.17, 0.25, 0.46], w: [0.04, 0.06, 0.12] },
  平旦: { lamp: 0.12, desk: 0.05, amb: [0.075, 0.062, 0.055], e: [1.05, 0.68, 0.42], s: [0.55, 0.42, 0.36], w: [0.16, 0.17, 0.2] },
  清晨: { lamp: 0.1, desk: 0.1, amb: [0.05, 0.044, 0.04], e: [0.85, 0.62, 0.42], s: [0.5, 0.42, 0.36], w: [0.12, 0.13, 0.16] },
  近午: { lamp: 0, desk: 0, amb: [0.06, 0.056, 0.05], e: [0.26, 0.27, 0.28], s: [0.95, 0.84, 0.66], w: [0.26, 0.27, 0.28] },
  午后: { lamp: 0, desk: 0, amb: [0.036, 0.031, 0.027], e: [0.14, 0.16, 0.2], s: [0.4, 0.35, 0.29], w: [0.95, 0.64, 0.36] },
  申时: { lamp: 0, desk: 0, amb: [0.045, 0.037, 0.032], e: [0.09, 0.11, 0.15], s: [0.24, 0.2, 0.18], w: [0.9, 0.5, 0.24] },
  日落: { lamp: 0, desk: 0, amb: [0.034, 0.026, 0.026], e: [0.05, 0.07, 0.12], s: [0.14, 0.1, 0.12], w: [0.75, 0.3, 0.13] },
  日暮: { lamp: 0, desk: 0, amb: [0.055, 0.062, 0.085], e: [0.3, 0.44, 0.8], s: [0.12, 0.17, 0.32], w: [0.13, 0.15, 0.27] },
} satisfies Record<string, Hour>;
export type HourName = keyof typeof HOURS;

/** 窗里那一轮月：贴着东墙或西墙的一个位置，k 是亮不亮。第八关的月跟着时辰走，直接改这里 */
/**
 * 照进屋里的真日头：把一盏带影子、带窗格的聚光灯交给 at，它的光斑、窗格影和器物的影子就落在书架、墙和方砖上
 * （这几样的明暗是预先算好的，平常不吃灯）。gain 是比灯本身弱多少：太阳底下主角是器物，不是书架。
 */
export const lowSun = { at: null as THREE.SpotLight | null, gain: 0.3 };
const SUN = {
  uSunM: { value: new THREE.Matrix4() },
  uSunMap: { value: null as THREE.Texture | null },
  uSunShade: { value: null as THREE.Texture | null },
  uSunC: { value: new THREE.Color(0, 0, 0) },
  uSunP: { value: new THREE.Vector3() },
};
/** 每次画之前对一下灯：灯灭了、藏起来了、影子还没画过，就当没有太阳 */
function trackSun(): void {
  const l = lowSun.at;
  const on = l && l.visible && l.intensity > 0.01 && l.shadow.map && l.map;
  if (!on) return void SUN.uSunC.value.setRGB(0, 0, 0);
  SUN.uSunM.value.copy(l.shadow.matrix);
  SUN.uSunMap.value = l.map;
  SUN.uSunShade.value = l.shadow.map!.texture;
  SUN.uSunC.value.copy(l.color).multiplyScalar((l.intensity * lowSun.gain) / Math.PI);
  l.getWorldPosition(SUN.uSunP.value);
}
const SUN_GLSL = `
#include <packing>
uniform mat4 uSunM; uniform sampler2D uSunMap, uSunShade; uniform vec3 uSunC, uSunP;
vec3 lowSun(vec3 w, vec3 n) {
  if (uSunC.r <= 0.0) return vec3(0.0);
  vec4 s = uSunM * vec4(w, 1.0);
  s.xyz /= s.w;
  if (s.w <= 0.0 || min(s.x, s.y) < 0.0 || max(s.x, s.y) > 1.0) return vec3(0.0);
  float nl = dot(n, normalize(uSunP - w));
  if (nl <= 0.0) return vec3(0.0);
  vec3 pane = textureLod(uSunMap, s.xy, 0.0).rgb;
  if (pane.g < 0.004) return vec3(0.0);
  vec2 px = 1.0 / vec2(textureSize(uSunShade, 0)), q = s.xy / px - 0.5, f = fract(q);
  vec2 o = (floor(q) + 0.5) * px;
  float z = s.z - 0.0006;
  vec4 d = step(vec4(z), vec4(
    unpackRGBAToDepth(textureLod(uSunShade, o, 0.0)), unpackRGBAToDepth(textureLod(uSunShade, o + vec2(px.x, 0.0), 0.0)),
    unpackRGBAToDepth(textureLod(uSunShade, o + vec2(0.0, px.y), 0.0)), unpackRGBAToDepth(textureLod(uSunShade, o + px, 0.0))));
  return uSunC * pane * nl * mix(mix(d.x, d.y, f.x), mix(d.z, d.w, f.x), f.y);
}`;

export const windowMoon = { at: { value: new THREE.Vector3(-45, 8.5, -14) }, k: { value: 1 } };
/** 东窗里那轮月平日的位置；第二关的月要正好平着照进浑仪的三道环（环面里、离环心 25.5 开外的那扇窗上） */
export const MOON_REST = new THREE.Vector3(-45, 8.5, -14);
export const MOON_L2 = new THREE.Vector3(-45, 11.14, -18);

interface Lamp { at: THREE.Vector3; color: THREE.Color; reach: number }

/** 屋里的几盏灯（落地烛架），加上书案那一团光和窗外的月 */
const LAMPS: [number, number, number, number][] = [
  // x, z, 灯高（离地）, 强弱
  [-23, -36, 12, 1.0],
  [15, -37.5, 10.5, 0.8],
  [33, -30, 12, 0.9],
  [37, 12, 11, 0.8],
  [-37, 30, 12, 0.7],
  [12, 38, 11, 0.8],
];

/** 一张小图集：书根、布面、木、卷轴头。灰度，颜色在顶点上 */
function atlas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const r = rng(7);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 1024, 1024);
  // 左上：书根——一叶叶的纸边，隔几十叶一条书衣
  for (let k = 0; k < 4; k++) {
    const x0 = (k % 2) * 256, y0 = (k >> 1) * 256;
    g.fillStyle = '#e8e0d0';
    g.fillRect(x0, y0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      const v = 150 + r() * 90;
      g.fillStyle = `rgba(${v},${v * 0.94},${v * 0.82},${0.35 + r() * 0.4})`;
      g.fillRect(x0, y0 + y, 256, 1 + r());
    }
    for (let y = 0; y < 256; y += 42 + r() * 26) {
      g.fillStyle = '#4a4a52';
      g.fillRect(x0, y0 + y, 256, 5);
    }
    // 书根上横写的书名
    g.fillStyle = 'rgba(30,22,16,0.75)';
    g.font = `44px ${FONT_KAI}`;
    const words = ['灵台', '漏刻', '历象', '宫商', '考工', '甘石'];
    g.fillText(words[(k * 5 + 1) % 6], x0 + 24, y0 + 96);
    g.fillText(words[(k * 5 + 3) % 6], x0 + 140, y0 + 196);
  }
  // 右上：布面，织纹加一道书签
  g.fillStyle = '#d6d6d6';
  g.fillRect(512, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const v = 150 + r() * 100;
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    g.fillRect(512 + r() * 512, r() * 512, 1 + r() * 5, 1);
  }
  // 左下：木，顺着横向的纹
  for (let y = 512; y < 1024; y++) {
    const v = 165 + 70 * Math.sin(y * 0.09 + Math.sin(y * 0.021) * 4) * 0.4 + r() * 34;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, y, 512, 1);
  }
  // 右下：卷轴头——一圈圈的纸，中间一截木轴
  g.fillStyle = '#efe6d2';
  g.fillRect(512, 512, 512, 512);
  g.translate(768, 768);
  g.strokeStyle = 'rgba(70,52,34,0.55)';
  g.lineWidth = 3;
  g.beginPath();
  for (let a = 0; a < Math.PI * 2 * 14; a += 0.1) g.lineTo(Math.cos(a) * (70 + a * 2.05), Math.sin(a) * (70 + a * 2.05));
  g.stroke();
  g.fillStyle = '#5b3a26';
  g.beginPath();
  g.arc(0, 0, 66, 0, Math.PI * 2);
  g.fill();
  return c;
}
type Cell = 'page' | 'cloth' | 'wood' | 'end';

/** 往一个大网格里添面。本色、灯光、三面窗光分开存，时辰变了只改几个系数，不用重算 */
class Mason {
  private pos: number[] = [];
  private col: number[] = [];
  private lamp: number[] = [];
  private day: number[] = [];
  private uvs: number[] = [];
  private idx: number[] = [];
  constructor(private lamps: Lamp[]) {}

  light(p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color): THREE.Color {
    out.setRGB(0, 0, 0);
    const v = new THREE.Vector3();
    for (const l of this.lamps) {
      v.copy(l.at).sub(p);
      const d2 = v.lengthSq();
      const f = Math.max(0, 0.18 + 0.82 * (n.dot(v) / Math.sqrt(d2))) / (1 + d2 / (l.reach * l.reach));
      out.r += l.color.r * f;
      out.g += l.color.g * f;
      out.b += l.color.b * f;
    }
    return out;
  }

  /** 从东、南、西窗来的光各有几成。窗是一大片，衰减得慢 */
  private sky(p: THREE.Vector3, n: THREE.Vector3): RGB {
    const v = new THREE.Vector3();
    const one = (x: number, z: number) => {
      v.set(x, 6, z).sub(p);
      const d2 = v.lengthSq();
      return Math.max(0, 0.12 + 0.88 * (n.dot(v) / Math.sqrt(d2 + 1))) / (1 + d2 / 260);
    };
    return [0.6 * (one(-HALF + 3, -14) + one(-HALF + 3, 14)), one(0, HALF - 3), one(HALF - 3, 0)];
  }

  /** 四角一面（逆时针），uv 取图集里的一格；ao 是四角各自的明暗 */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, tint: THREE.Color, cell: Cell, rect: [number, number, number, number], ao: [number, number, number, number] = [1, 1, 1, 1], normal?: THREE.Vector3): void {
    const n = normal ?? b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    const i0 = this.pos.length / 3;
    const [ox, oy] = cell === 'page' ? [0, 0.5] : cell === 'cloth' ? [0.5, 0.5] : cell === 'wood' ? [0, 0] : [0.5, 0];
    const lit = new THREE.Color();
    const uv = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]];
    [a, b, c, d].forEach((p, k) => {
      this.pos.push(p.x, p.y, p.z);
      this.light(p, n, lit);
      this.col.push(tint.r * ao[k], tint.g * ao[k], tint.b * ao[k]);
      this.lamp.push(lit.r, lit.g, lit.b);
      this.day.push(...this.sky(p, n));
      this.uvs.push(ox + 0.004 + uv[k][0] * 0.492, oy + 0.004 + uv[k][1] * 0.492);
    });
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }

  mesh(map: THREE.Texture, look: Look): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLamp', new THREE.Float32BufferAttribute(this.lamp, 3));
    g.setAttribute('aDay', new THREE.Float32BufferAttribute(this.day, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.idx);
    const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, fog: false });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, look, SUN);
      // 书脊远看只有一两个像素宽：底色、受光、贴图坐标都在面内取样（centroid），不往面外推
      const inside = (code: string) =>
        (['uv_pars_vertex', 'uv_pars_fragment', 'color_pars_vertex', 'color_pars_fragment'] as const).reduce(
          (c, n) => c.replace(`#include <${n}>`, THREE.ShaderChunk[n].replace(/\bvarying\b/g, 'centroid varying')), code);
      sh.vertexShader = inside(sh.vertexShader)
        .replace('#include <common>', `#include <common>
attribute vec3 aLamp; attribute vec3 aDay; centroid varying vec3 vLit; varying vec3 vW;
uniform float uLamp; uniform vec3 uAmb, uEast, uSouth, uWest;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  vLit = uAmb + aLamp * uLamp + aDay.x * uEast + aDay.y * uSouth + aDay.z * uWest;
  vW = (modelMatrix * vec4(position, 1.0)).xyz;`);
      sh.fragmentShader = inside(sh.fragmentShader)
        .replace('#include <common>', `#include <common>\ncentroid varying vec3 vLit; varying vec3 vW;\n${SUN_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  // 多重采样会把插值推到面外：远处的书脊只有一两个像素宽，底色、受光会冲出范围，法线会算成零长，辉光一放大就闪一团白
  vec3 fc = cross(dFdx(vW), dFdy(vW));
  float fl = length(fc);
  vec3 fn = fl > 0.0 ? fc / fl : vec3(0.0, 1.0, 0.0);
  diffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0);
  diffuseColor.rgb *= clamp(vLit, 0.0, 4.0) + clamp(lowSun(vW, dot(fn, cameraPosition - vW) < 0.0 ? -fn : fn), 0.0, 8.0);`);
    };
    const o = new THREE.Mesh(g, m);
    o.onBeforeRender = trackSun;
    return o;
  }

  /**
   * 打磨过的方砖地。漫射照旧按顶点算；另加两样反光：每盏灯一团拖长的光，每面窗一片糊开的亮。
   * 一块砖略微斜一点点，倒影在砖缝处断开，才像一块块铺出来的。
   */
  floor(look: Look, lamps: Lamp[], wins: THREE.Vector3[], tone: { value: THREE.Color }): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aLamp', new THREE.Float32BufferAttribute(this.lamp, 3));
    g.setAttribute('aDay', new THREE.Float32BufferAttribute(this.day, 3));
    g.setIndex(this.idx);
    const src = forge(1024, 1024, TILE);
    forgeDone();
    const map = canvasTex(src ?? Object.assign(document.createElement('canvas'), { width: 4, height: 4 }));
    map.colorSpace = THREE.NoColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    const nl = lamps.length - 1, nw = wins.length;
    const m = new THREE.ShaderMaterial({
      uniforms: {
        ...look,
        ...SUN,
        uTone: tone,
        map: { value: map },
        uTint: { value: FLOOR_TINT },
        uLampAt: { value: lamps.slice(0, nl).map((l) => l.at) },
        uLampC: { value: lamps.slice(0, nl).map((l) => l.color) },
        uWinAt: { value: wins },
      },
      vertexShader: `attribute vec3 aLamp, aDay; varying vec3 vLit, vW;
uniform float uLamp; uniform vec3 uAmb, uEast, uSouth, uWest;
void main() {
  vLit = uAmb + aLamp * uLamp + aDay.x * uEast + aDay.y * uSouth + aDay.z * uWest;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: `varying vec3 vLit, vW;
${SUN_GLSL}
uniform sampler2D map; uniform float uLamp; uniform vec3 uTint, uTone, uEast, uSouth, uWest;
uniform vec3 uLampAt[${nl}]; uniform vec3 uLampC[${nl}]; uniform vec3 uWinAt[${nw}];
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 p = (vW.xz + ${HALF.toFixed(1)}) / 5.6;
  vec2 id = floor(p);
  float r1 = h2(id), r2 = h2(id + 7.3);
  vec2 uv = p * 0.5;
  vec3 t = texture2D(map, uv).rgb;
  // 高低换成法线；再加上整块砖自己的一点点歪
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float far = clamp(max(length(dx), length(dy)) * 260.0, 0.0, 1.0);
  const float E = 1.0 / 1024.0;
  vec2 g = vec2(textureGrad(map, uv + vec2(E, 0.0), dx, dy).b - t.b, textureGrad(map, uv + vec2(0.0, E), dx, dy).b - t.b);
  vec3 N = normalize(vec3(-g.x * mix(3.2, 0.4, far) + (r1 - 0.5) * 0.02, 1.0, -g.y * mix(3.2, 0.4, far) + (r2 - 0.5) * 0.02));
  vec3 V = normalize(cameraPosition - vW);
  float gloss = t.g;
  float fres = 0.075 + 0.925 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 c = uTint * (0.84 + 0.3 * r1) * (t.r * 2.0) * vLit;
  vec3 sun = lowSun(vW, N);
  c += uTint * (0.84 + 0.3 * r1) * (t.r * 2.0) * sun;
  vec3 spec = sun * 2.2 * pow(max(dot(N, normalize(V + normalize(uSunP - vW))), 0.0), 40.0) * gloss;
  for (int i = 0; i < ${nl}; i++) {
    vec3 d = uLampAt[i] - vW;
    float d2 = dot(d, d);
    vec3 H = normalize(V + d / sqrt(d2));
    float nh = max(dot(N, H), 0.0);
    spec += uLampC[i] * uLamp * (26.0 * pow(nh, 700.0) * gloss * gloss + 4.2 * pow(nh, 90.0) * (0.3 + 0.7 * gloss) + 0.5 * pow(nh, 14.0)) / (1.0 + d2 / 900.0);
  }
  vec3 R = reflect(-V, N);
  float soft = mix(5.5, 2.4, gloss);
  for (int i = 0; i < ${nw}; i++) {
    vec3 w = uWinAt[i];
    bool onX = abs(w.x) > abs(w.z);
    float dir = onX ? R.x * sign(w.x) : R.z * sign(w.z);
    if (dir < 0.02) continue;
    float k = (onX ? abs(w.x) - vW.x * sign(w.x) : abs(w.z) - vW.z * sign(w.z)) / dir;
    vec3 hit = vW + R * k;
    float u = abs(onX ? hit.z - w.z : hit.x - w.x) - 5.4;
    float v = abs(hit.y - 6.0) - 8.4;
    float s = soft * (0.35 + k * 0.03);
    float in_ = smoothstep(s, -s, u) * smoothstep(s, -s, v);
    spec += (onX ? (w.x < 0.0 ? uEast : uWest) : uSouth) * in_ * 2.6 * (0.25 + 0.75 * gloss);
  }
  gl_FragColor = vec4((c + spec * fres) * uTone, 1.0);
}`,
    });
    const o = new THREE.Mesh(g, m);
    o.name = '地';
    o.onBeforeRender = trackSun;
    return o;
  }
}

/** 砖面：红 = 深浅，绿 = 亮不亮（人走得多的地方磨亮），蓝 = 高低。2×2 四块不一样的砖 */
const TILE = `
float crackle(vec2 p, vec2 per, uint s) { float n = fbm(p * per, per, 5, s); return 1.0 - smoothstep(0.0, 0.009, abs(n - 0.5)); }
void main() {
  vec2 cell = floor(uv * 2.0), q = fract(uv * 2.0);
  uint s = uint(cell.x + cell.y * 2.0) * 97u + 5u;
  float cloud = fbm(uv * vec2(6.0), vec2(6.0), 5, s);
  float grit = noise(uv * vec2(180.0), vec2(180.0), 77u);
  float pit = smoothstep(0.7, 0.86, noise(uv * vec2(58.0), vec2(58.0), 41u));
  float crack = crackle(uv, vec2(3.0), s + 9u) * smoothstep(0.6, 0.68, fbm(uv * vec2(4.0), vec2(4.0), 2, s + 3u));
  vec2 e = min(q, 1.0 - q);
  float wob = 0.012 * (fbm(uv * vec2(24.0), vec2(24.0), 3, 19u) - 0.5);
  float edge = smoothstep(0.004, 0.022, min(e.x, e.y) + wob);
  float round_ = smoothstep(0.0, 0.06, min(e.x, e.y));
  float chip = smoothstep(0.05, 0.0, min(e.x, e.y)) * smoothstep(0.58, 0.72, fbm(uv * vec2(14.0), vec2(14.0), 3, 63u));
  float worn = smoothstep(0.3, 0.75, fbm(uv * vec2(3.0) + 0.37, vec2(3.0), 4, 29u));
  float tone_ = (0.55 + 0.6 * cloud + 0.1 * (grit - 0.5)) * (0.42 + 0.58 * edge) * (1.0 - 0.4 * crack) * (1.0 - 0.35 * pit);
  float gloss = (0.3 + 0.7 * worn) * edge * (1.0 - 0.8 * pit) * (1.0 - 0.7 * crack) * (1.0 - chip);
  float height = 0.25 + 0.6 * round_ * edge + 0.07 * cloud - 0.12 * pit - 0.1 * crack - 0.3 * chip;
  frag = vec4(tone_ * 0.5, gloss, height, 1.0);
}`;
const FLOOR_TINT = new THREE.Color(0.2, 0.17, 0.145);

type Look = Record<'uAmb' | 'uEast' | 'uSouth' | 'uWest', { value: THREE.Color }> & { uLamp: { value: number } };

/** 一面墙的坐标系：u 沿墙向右，v 向上，w 从墙面往屋里 */
class Wall {
  constructor(private m: Mason, private o: THREE.Vector3, private ux: THREE.Vector3, private nx: THREE.Vector3) {}
  at(u: number, v: number, w: number): THREE.Vector3 {
    return this.o.clone().addScaledVector(this.ux, u).addScaledVector(this.nx, w).setY(v);
  }
  /** 一块料：正面、上下、左右五面。ao：在架子深处的暗 */
  block(u0: number, u1: number, v0: number, v1: number, w0: number, w1: number, tint: THREE.Color, cell: Cell, ao = 1, front: Cell = cell, rect: [number, number, number, number] = [0, 0, 1, 1]): void {
    const P = (u: number, v: number, w: number) => this.at(u, v, w);
    const back = ao * 0.35;
    this.m.quad(P(u0, v0, w1), P(u1, v0, w1), P(u1, v1, w1), P(u0, v1, w1), tint, front, rect, [ao, ao, ao, ao]);
    const s: [number, number, number, number] = [0, 0, 1, Math.min(1, (w1 - w0) / 4)];
    this.m.quad(P(u0, v1, w1), P(u1, v1, w1), P(u1, v1, w0), P(u0, v1, w0), tint, cell, s, [ao, ao, back, back]);
    this.m.quad(P(u0, v0, w0), P(u1, v0, w0), P(u1, v0, w1), P(u0, v0, w1), tint, cell, s, [back, back, ao, ao]);
    this.m.quad(P(u0, v0, w0), P(u0, v0, w1), P(u0, v1, w1), P(u0, v1, w0), tint, cell, s, [back, ao, ao, back]);
    this.m.quad(P(u1, v0, w1), P(u1, v0, w0), P(u1, v1, w0), P(u1, v1, w1), tint, cell, s, [ao, back, back, ao]);
  }
  /** 横躺着、头朝外的一卷 */
  roll(u: number, v: number, w0: number, w1: number, r: number, tint: THREE.Color, ao: number): void {
    const N = 12;
    const ring = (k: number, w: number) => {
      const a = (k / N) * Math.PI * 2;
      return this.at(u + Math.cos(a) * r, v + Math.sin(a) * r, w);
    };
    for (let k = 0; k < N; k++) {
      this.m.quad(ring(k + 1, w0), ring(k + 1, w1), ring(k, w1), ring(k, w0), tint, 'cloth', [0, 0, 1, 0.2], [ao * 0.3, ao, ao, ao * 0.3]);
      const a = (k / N) * Math.PI * 2, b = ((k + 1) / N) * Math.PI * 2;
      const c = this.at(u, v, w1);
      this.m.quad(c, ring(k, w1), ring(k + 1, w1), c, tint, 'end', [0.5, 0.5, 0.5, 0.5], [ao, ao, ao, ao], this.nx);
      this.fixEnd(a, b);
    }
  }
  /** 轴头那几片三角的 uv 按圆心展开 */
  private fixEnd(a: number, b: number): void {
    const uvs = (this.m as unknown as { uvs: number[] }).uvs;
    const n = uvs.length;
    const put = (k: number, x: number, y: number) => {
      uvs[n - 8 + k * 2] = 0.504 + (0.5 + x * 0.47) * 0.492;
      uvs[n - 7 + k * 2] = 0.004 + (0.5 + y * 0.47) * 0.492;
    };
    put(0, 0, 0);
    put(1, Math.cos(a), Math.sin(a));
    put(2, Math.cos(b), Math.sin(b));
    put(3, 0, 0);
  }
}

const WOOD = new THREE.Color(0.16, 0.075, 0.045);
const PLASTER = new THREE.Color(0.3, 0.25, 0.2);
const COVERS = [[0.13, 0.17, 0.24], [0.1, 0.13, 0.2], [0.24, 0.17, 0.11], [0.3, 0.23, 0.14], [0.19, 0.09, 0.07], [0.16, 0.19, 0.16]].map((c) => new THREE.Color(...(c as [number, number, number])));
const PAPER = new THREE.Color(0.4, 0.3, 0.19);

/** 一架书：六层，摞着的函套、成堆的卷轴、几只匣子 */
function shelf(w: Wall, u0: number, u1: number, r: () => number): void {
  const depth = 4.4;
  const top = 17.5;
  const rows = 6;
  const step = (top - (FLOOR + 1.3)) / rows;
  for (const u of [u0, u1 - 0.6]) w.block(u, u + 0.6, FLOOR, top + 0.5, 0, depth + 0.15, WOOD, 'wood', 1);
  w.block(u0 - 0.25, u1 + 0.25, top + 0.3, top + 1.1, 0, depth + 0.45, WOOD, 'wood', 1);
  w.block(u0, u1, FLOOR, FLOOR + 1.2, 0, depth, WOOD, 'wood', 0.7);
  for (let k = 0; k < rows; k++) {
    const y = FLOOR + 1.2 + k * step;
    w.block(u0 + 0.5, u1 - 0.5, y, y + 0.32, 0, depth, WOOD, 'wood', 1);
    // 背板：深处的暗
    w.block(u0 + 0.5, u1 - 0.5, y + 0.3, y + step, 0, 0.1, WOOD, 'wood', 0.12);
    let u = u0 + 0.8;
    const room = step - 0.55;
    while (u < u1 - 1.4) {
      const kind = r();
      const base = y + 0.33;
      if (kind < 0.62) {
        // 平放的线装书：正面是书根
        const bw = Math.min(1.7 + r() * 0.9, u1 - 0.8 - u);
        let h = 0;
        const full = room * (0.35 + r() * 0.6);
        while (h < full) {
          const t = 0.3 + r() * 0.45;
          if (h + t > room) break;
          const j = (r() - 0.5) * 0.16;
          const f = depth - 0.35 - r() * 0.5;
          const cover = COVERS[Math.floor(r() * COVERS.length)];
          const ao = 0.62 + 0.38 * Math.min(1, (h + t) / room + 0.25);
          const s = r();
          const cell = Math.floor(s * 4);
          const rx = (cell % 2) * 0.5, ry = (cell >> 1) * 0.5 + r() * 0.2;
          if (r() < 0.42) w.block(u + j, u + j + bw, base + h + 0.045, base + h + t - 0.045, 0.6, f - 0.05, cover.clone().multiplyScalar(0.9 + r() * 0.5), 'cloth', ao);
          else w.block(u + j, u + j + bw, base + h + 0.045, base + h + t - 0.045, 0.6, f - 0.05, PAPER.clone().multiplyScalar(0.55 + r() * 0.6), 'cloth', ao, 'page', [rx, ry, rx + 0.5, ry + 0.28]);
          w.block(u + j - 0.03, u + j + bw + 0.03, base + h + t - 0.05, base + h + t, 0.6, f, cover, 'cloth', ao);
          w.block(u + j - 0.03, u + j + bw + 0.03, base + h, base + h + 0.05, 0.6, f, cover, 'cloth', ao * 0.7);
          // 垂下来的签条
          if (r() < 0.16) w.block(u + j + bw * 0.4, u + j + bw * 0.4 + 0.26, base + h - 0.5, base + h + t, f, f + 0.03, PAPER, 'cloth', 1);
          h += t;
        }
        u += bw + 0.18 + r() * 0.35;
      } else if (kind < 0.88) {
        // 一堆卷轴，三角码着
        const rad = 0.34 + r() * 0.12;
        const n = Math.min(5, Math.floor((u1 - 0.8 - u) / (rad * 2)));
        if (n < 1) break;
        const rowsN = 1 + Math.floor(r() * 3);
        for (let j = 0; j < Math.min(rowsN, n); j++)
          for (let i = 0; i < n - j; i++) {
            const v = base + rad + j * rad * 1.74;
            if (v + rad > base + room) continue;
            const f = depth - 0.3 - r() * 0.7;
            const tone = PAPER.clone().multiplyScalar(0.6 + r() * 0.45);
            w.roll(u + rad + i * rad * 2.02 + j * rad, v, 0.8, f, rad * (0.86 + r() * 0.14), tone, 0.62 + 0.3 * (j / 3));
          }
        u += n * rad * 2.02 + 0.3 + r() * 0.4;
      } else {
        // 小匣子
        const bw = Math.min(1.5 + r() * 1.1, u1 - 0.8 - u);
        const h = Math.min(room, 0.9 + r() * 0.9);
        w.block(u, u + bw, base, base + h, 0.8, depth - 0.6, COVERS[4], 'wood', 0.8);
        w.block(u - 0.05, u + bw + 0.05, base + h * 0.72, base + h * 0.78, 0.7, depth - 0.55, new THREE.Color(0.5, 0.33, 0.14), 'cloth', 0.9);
        u += bw + 0.3;
      }
      if (r() < 0.12) u += 0.8 + r() * 1.6;
    }
  }
}

/**
 * 糊纸的槛窗。纸有帘纹和纤维，一张张拼上去留着搭口；竹影分两层：贴近窗的清楚，远的糊成一片淡影。
 * 颜色跟着时辰，月亮另画。
 */
function windowPaper(): HTMLCanvasElement {
  const W = 512, H = 768;
  const make = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const c = make(W, H);
  const g = c.getContext('2d')!;
  const r = rng(5);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#f2f2f2');
  sky.addColorStop(0.6, '#cdcdcd');
  sky.addColorStop(1, '#939393');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // 帘纹、纤维
  for (let y = 0; y < H; y += 3) {
    g.fillStyle = `rgba(0,0,0,${0.015 + r() * 0.035})`;
    g.fillRect(0, y, W, 1);
  }
  g.lineWidth = 0.8;
  for (let i = 0; i < 900; i++) {
    const x = r() * W, y = r() * H, a = r() * Math.PI, l = 5 + r() * 18;
    g.strokeStyle = r() < 0.5 ? `rgba(255,255,255,${0.1 + r() * 0.16})` : `rgba(20,20,24,${0.05 + r() * 0.1})`;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 6, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 6, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  // 拼纸的搭口：两层纸叠在一起，暗一线
  for (const y of [196, 388, 580]) {
    g.fillStyle = 'rgba(16,16,20,0.16)';
    g.fillRect(0, y + (r() - 0.5) * 6, W, 9);
  }
  /** 一丛竹：竿有节，叶三五片一簇往下垂 */
  const bamboo = (b: CanvasRenderingContext2D, k: number, xs: number[], ink: string, thick: number, leaf: number) => {
    b.save();
    b.scale(k, k);
    b.strokeStyle = b.fillStyle = ink;
    b.lineCap = 'round';
    for (const x of xs) {
      const lean = (r() - 0.35) * 70, top = 20 + r() * 90;
      const at = (t: number): [number, number] => [x + lean * t * t, H + 20 - (H - top) * t];
      for (let i = 0; i < 9; i++) {
        const [x0, y0] = at(i / 9), [x1, y1] = at((i + 0.93) / 9);
        b.lineWidth = thick * (1 - i * 0.075);
        b.beginPath();
        b.moveTo(x0, y0);
        b.lineTo(x1, y1);
        b.stroke();
        if (i < 2) continue;
        // 节上生一枝，枝头一簇叶
        const s = i % 2 ? 1 : -1;
        const bx = x1 + s * (26 + r() * 44), by = y1 - 18 - r() * 34;
        b.lineWidth = thick * 0.26;
        b.beginPath();
        b.moveTo(x1, y1);
        b.quadraticCurveTo(x1 + s * 14, y1 - 26, bx, by);
        b.stroke();
        const n = 4 + Math.floor(r() * 4);
        for (let j = 0; j < n; j++) {
          const a = Math.PI / 2 - s * (0.15 + r() * 0.95), l = leaf * (0.7 + r() * 0.6), w = l * 0.085;
          b.save();
          b.translate(bx - s * j * 7, by + j * 3);
          b.rotate(a);
          b.beginPath();
          b.moveTo(0, 0);
          b.bezierCurveTo(l * 0.25, -w * 1.5, l * 0.6, -w, l, 0);
          b.bezierCurveTo(l * 0.6, w, l * 0.25, w * 1.5, 0, 0);
          b.fill();
          b.restore();
        }
      }
    }
    b.restore();
  };
  // 远的一层先画在小画布上再放大，自然就糊了
  const far = make(W / 10, H / 10);
  bamboo(far.getContext('2d')!, 0.1, [30, 190, 300, 460], 'rgba(10,10,14,0.5)', 9, 86);
  g.imageSmoothingQuality = 'high';
  g.drawImage(far, 0, 0, W, H);
  const near = make(W / 2, H / 2);
  bamboo(near.getContext('2d')!, 0.5, [88, 404], 'rgba(8,8,11,0.74)', 8, 78);
  g.drawImage(near, 0, 0, W, H);
  return c;
}

/** 窗棂的样子：月光照进来时投在案上的也是它 */
function lattice(size: number, lit: string, bar: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = bar;
  g.fillRect(0, 0, size, size);
  const n = 5, m = 6, pad = size * 0.13, t = size * 0.013;
  const w = (size - pad * 2) / n, h = (size - pad * 2) / m;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const v = 0.72 + 0.28 * Math.sin(i * 2.3 + j * 1.7);
      g.globalAlpha = v;
      g.fillStyle = lit;
      g.fillRect(pad + i * w + t, pad + j * h + t, w - t * 2, h - t * 2);
    }
  g.globalAlpha = 1;
  return c;
}

export interface Study {
  group: THREE.Group;
  /** 反射图。换时辰时就地重画，对象不换：各关有些材质自己留着一份引用 */
  env: THREE.Texture;
  /** 从 a 的时辰走到 b，k 0..1；tone 是再乘的一层调子（夜空升起时压黑） */
  set(a: HourName, b: HourName, k: number, tone: THREE.Color): void;
  flicker(t: number): void;
}

export function buildStudy(renderer: THREE.WebGLRenderer, flameTex: THREE.Texture): Study {
  const group = new THREE.Group();
  group.name = '书斋';
  const lamps: Lamp[] = LAMPS.map(([x, z, h, k]) => ({ at: new THREE.Vector3(x, FLOOR + h + 0.6, z), color: new THREE.Color(1.5 * k, 0.72 * k, 0.27 * k), reach: 7.5 }));
  // 书案上两支烛映到屋里的一团暖光
  lamps.push({ at: new THREE.Vector3(0, 4, 0), color: new THREE.Color(0.34, 0.17, 0.075), reach: 26 });
  const col = () => ({ value: new THREE.Color() });
  const look: Look = { uLamp: { value: 1 }, uAmb: col(), uEast: col(), uSouth: col(), uWest: col() };
  const m = new Mason(lamps);
  const r = rng(20261221);
  const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const north = new Wall(m, v3(-HALF, 0, -HALF), v3(1, 0, 0), v3(0, 0, 1));
  const south = new Wall(m, v3(HALF, 0, HALF), v3(-1, 0, 0), v3(0, 0, -1));
  const east = new Wall(m, v3(-HALF, 0, HALF), v3(0, 0, -1), v3(1, 0, 0));
  const west = new Wall(m, v3(HALF, 0, -HALF), v3(0, 0, 1), v3(-1, 0, 0));
  const L = HALF * 2;

  const panes: { wall: Wall; u: number; sky: { value: THREE.Color } }[] = [];
  for (const [w, wins] of [[north, []], [south, [45]], [east, [31, 59]], [west, [45]]] as [Wall, number[]][]) {
    // 墙面切成小块，光才有深浅
    const N = 18, M = 7;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < M; j++) {
        const a = (i / N) * L, b = ((i + 1) / N) * L;
        const y0 = FLOOR + (j / M) * (TOP - FLOOR), y1 = FLOOR + ((j + 1) / M) * (TOP - FLOOR);
        m.quad(w.at(a, y0, 0), w.at(b, y0, 0), w.at(b, y1, 0), w.at(a, y1, 0), PLASTER, 'cloth', [0, 0, 1, 1]);
      }
    // 墙脚、额枋
    w.block(0, L, FLOOR, FLOOR + 1.1, 0, 0.35, WOOD, 'wood', 0.8);
    for (let i = 0; i < 12; i++) w.block((i / 12) * L, ((i + 1) / 12) * L, 20.4, 22.4, 0, 1.5, WOOD, 'wood', 1);
    // 柱
    for (const u of [0.8, 15.6, 30, 45, 60, 74.4, 89.2]) {
      if (wins.some((k) => Math.abs(k - u) < 6)) continue;
      for (let j = 0; j < 8; j++) {
        const y0 = FLOOR + j * 3.9, y1 = y0 + 3.9;
        w.block(u - 0.85, u + 0.85, y0, Math.min(21, y1), 0, 1.7, new THREE.Color(0.085, 0.026, 0.019), 'cloth', 1);
      }
      w.block(u - 1.25, u + 1.25, FLOOR, FLOOR + 0.8, 0, 2.1, new THREE.Color(0.3, 0.28, 0.25), 'cloth', 1);
    }
    // 窗下：三扇裙板，框里嵌一块凹下去的心板；窗两边立抱框，上头一道横披
    for (const u of wins) {
      const W0 = u - 6.35, sill = -2.5;
      w.block(W0, W0 + 0.6, FLOOR, 15.6, 0, 0.9, WOOD, 'wood', 1);
      w.block(u + 5.75, u + 6.35, FLOOR, 15.6, 0, 0.9, WOOD, 'wood', 1);
      w.block(W0 - 0.2, u + 6.55, 15, 15.9, 0, 1.05, WOOD, 'wood', 1);
      w.block(W0 - 0.1, u + 6.45, sill - 0.5, sill, 0, 1.25, WOOD, 'wood', 1);
      w.block(W0, u + 6.35, FLOOR, FLOOR + 0.9, 0, 0.8, WOOD, 'wood', 0.8);
      for (let k = 0; k < 3; k++) {
        const a = u - 5.75 + k * 3.834, b = a + 3.834, lo = FLOOR + 0.9, hi = sill - 0.5;
        w.block(a, b, lo, hi, 0, 0.28, WOOD, 'wood', 0.55);
        for (const [x0, x1, v0, v1] of [[a, a + 0.42, lo, hi], [b - 0.42, b, lo, hi], [a + 0.42, b - 0.42, lo, lo + 0.42], [a + 0.42, b - 0.42, hi - 0.42, hi], [a + 0.42, b - 0.42, hi - 1.75, hi - 1.4]]) w.block(x0, x1, v0, v1, 0, 0.55, WOOD, 'wood', 1);
        w.block(a + 0.95, b - 0.95, lo + 0.95, hi - 2.3, 0, 0.42, WOOD, 'wood', 0.95);
      }
    }
    for (const u of wins) panes.push({ wall: w, u, sky: w === east ? look.uEast : w === south ? look.uSouth : look.uWest });
    // 柱间：有窗的留窗，其余是书架
    const bays: [number, number][] = [[2.2, 14.2], [17, 28.6], [31.4, 43.6], [46.4, 58.6], [61.4, 73], [75.8, 87.8]];
    for (const [a, b] of bays) {
      if (wins.some((k) => k > a - 7 && k < b + 7)) continue;
      shelf(w, a, b, r);
    }
  }
  const mesh = m.mesh(canvasTex(atlas()), look);
  group.add(mesh);
  const tone = { value: new THREE.Color(1, 1, 1) };
  // 地：打磨过的方砖，另成一块网格，照得出灯和窗
  const mf = new Mason(lamps);
  const F = 32;
  for (let i = 0; i < F; i++)
    for (let j = 0; j < F; j++) {
      const x0 = -HALF + (i / F) * L, x1 = -HALF + ((i + 1) / F) * L, z0 = -HALF + (j / F) * L, z1 = -HALF + ((j + 1) / F) * L;
      mf.quad(v3(x0, FLOOR, z1), v3(x1, FLOOR, z1), v3(x1, FLOOR, z0), v3(x0, FLOOR, z0), FLOOR_TINT, 'cloth', [0, 0, 1, 1]);
    }
  group.add(mf.floor(look, lamps, panes.map((p) => p.wall.at(p.u, 0, 0)), tone));

  // 窗：糊纸 + 木棂
  const paperTex = canvasTex(windowPaper());
  const paper = (sky: { value: THREE.Color }) => new THREE.ShaderMaterial({
    uniforms: { map: { value: paperTex }, sky, tone, moon: windowMoon.at, moonK: windowMoon.k },
    vertexShader: `varying vec2 vUv; varying vec3 vW;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    // 纸透光：颜色就是那面窗的天光，提亮一截；月在纸后晕开一圈，竹影照旧压在上面
    fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform sampler2D map; uniform vec3 sky, tone, moon; uniform float moonK;
void main() {
  float p = texture2D(map, vUv).r;
  float d = length(vW - moon);
  float disc = 1.0 - smoothstep(2.35, 2.75, d);
  float halo = exp(-max(0.0, d - 2.3) * 0.42) * 0.42;
  // 天光在窗纸上不是一块平色：中间透，四边被窗框和檐口压暗
  vec2 q = vUv - vec2(0.5, 0.56);
  float lit = 1.16 - 0.95 * dot(q * vec2(1.0, 0.9), q * vec2(1.0, 0.9));
  vec3 c = sky * 0.95 * p * lit + vec3(0.72, 0.84, 1.08) * (disc * 0.92 + halo) * moonK * smoothstep(0.05, 0.5, p);
  gl_FragColor = vec4(c * tone, 1.0);
}`,
  });
  const bars: THREE.Matrix4[] = [];
  const side: number[] = [];
  const Wn = 11.5, Hn = 17.5, y0 = -2.5;
  for (const { wall, u, sky } of panes) {
    const g = new THREE.PlaneGeometry(Wn, Hn);
    const p = new THREE.Mesh(g, paper(sky));
    const a = wall.at(u - Wn / 2, 0, 0), b = wall.at(u + Wn / 2, 0, 0);
    const dir = b.clone().sub(a).normalize();
    const basis = new THREE.Matrix4().makeBasis(dir, v3(0, 1, 0), dir.clone().cross(v3(0, 1, 0)));
    p.quaternion.setFromRotationMatrix(basis);
    p.position.copy(wall.at(u, y0 + Hn / 2, 0.12));
    group.add(p);
    const bar = (cu: number, cv: number, bw: number, bh: number, bd: number) => {
      const M4 = basis.clone();
      M4.scale(v3(bw, bh, bd));
      M4.setPosition(wall.at(u + cu, y0 + cv, 0.12 + bd / 2));
      bars.push(M4);
      side.push(sky === look.uEast ? 1 : 0, sky === look.uSouth ? 1 : 0, sky === look.uWest ? 1 : 0);
    };
    for (let i = 0; i <= 10; i++) bar(-Wn / 2 + (i / 10) * Wn, Hn / 2, i % 5 ? 0.16 : 0.5, Hn, i % 5 ? 0.2 : 0.55);
    for (let j = 0; j <= 12; j++) if (j % 12 === 0 || j === 3 || j === 9 || j % 2) bar(0, (j / 12) * Hn, Wn, j % 12 ? 0.16 : 0.6, j % 12 ? 0.18 : 0.6);
  }
  // 棂条朝着屋里的一面是暗的，四个侧面贴着窗纸，被纸透过来的光勾出一道边
  const barGeo = new THREE.BoxGeometry(1, 1, 1);
  barGeo.setAttribute('aSide', new THREE.InstancedBufferAttribute(new Float32Array(side), 3));
  const barMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.018, 0.011, 0.009), fog: false });
  barMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uEast: look.uEast, uSouth: look.uSouth, uWest: look.uWest, uTone: tone });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aSide; varying vec3 vRim; uniform vec3 uEast, uSouth, uWest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRim = (aSide.x * uEast + aSide.y * uSouth + aSide.z * uWest) * (1.0 - abs(normal.z)) * (0.5 - position.z) * 0.42;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRim; uniform vec3 uTone;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = (diffuseColor.rgb + vRim) * uTone;');
  };
  const barMesh = new THREE.InstancedMesh(barGeo, barMat, bars.length);
  bars.forEach((q, i) => barMesh.setMatrixAt(i, q));
  group.add(barMesh);

  // 落地烛架
  const flames: THREE.Sprite[] = [];
  const stand = new THREE.LatheGeometry([[0, 0], [1.1, 0], [1.15, 0.18], [0.4, 0.42], [0.13, 0.8], [0.13, 5], [0.26, 5.2], [0.13, 5.4], [0.12, 9.6], [0.7, 9.9], [0.75, 10.05], [0, 10.05]].map(([a, b]) => new THREE.Vector2(a, b / 10.05)), 16);
  // 越靠近火苗越亮：整根一样黑时，远看只剩半截蜡烛浮在空中（2026-12-22 冷玩）
  {
    const y = stand.attributes.position;
    const c = new Float32Array(y.count * 3);
    for (let i = 0; i < y.count; i++) {
      const k = 1 + 11 * Math.max(0, y.getY(i) - 0.45) ** 2 / 0.3;
      c.set([0.03 * k, 0.017 * k, 0.008 * k], i * 3);
    }
    stand.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  const metal = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const waxM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.85, 0.42), fog: false });
  // 烛灭了的时辰靠三面窗光看出圆柱：蜡一边亮一边暗，铜上再有一道窄高光。只有一个颜色时像贴了张灰纸（2026-12-24 冷玩）
  const round = (m: THREE.MeshBasicMaterial, albedo: string, gloss: number) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uEast: look.uEast, uSouth: look.uSouth, uWest: look.uWest, uAmb: look.uAmb, uTone: tone });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vN, vP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vN = normal; vP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vN, vP; uniform vec3 uEast, uSouth, uWest, uAmb, uTone;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
  vec3 s = vec3(max(0.0, -n.x), max(0.0, n.z), max(0.0, n.x));
  vec3 h = vec3(dot(n, normalize(v + vec3(-1.0, 0.0, 0.0))), dot(n, normalize(v + vec3(0.0, 0.0, 1.0))), dot(n, normalize(v + vec3(1.0, 0.0, 0.0))));
  h = pow(max(h, 0.0), vec3(26.0));
  vec3 day = (uEast * s.x + uSouth * s.y + uWest * s.z) * 0.38 + uAmb * (0.6 + 0.4 * n.y);
  diffuseColor.rgb += ${albedo} * uTone * (day + ${gloss.toFixed(2)} * (uEast * h.x + uSouth * h.y + uWest * h.z));`);
    };
  };
  round(waxM, 'vec3(0.62, 0.5, 0.35)', 0.12);
  round(metal, 'vec3(0.3, 0.17, 0.075)', 1.6);
  const stands = new THREE.InstancedMesh(stand, metal, LAMPS.length);
  const waxes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.24, 1.7, 10), waxM, LAMPS.length);
  LAMPS.forEach(([x, z, h, k], i) => {
    stands.setMatrixAt(i, new THREE.Matrix4().makeScale(1, h - 1.6, 1).setPosition(x, FLOOR, z));
    waxes.setMatrixAt(i, new THREE.Matrix4().setPosition(x, FLOOR + h - 0.8, z));
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, color: new THREE.Color(3.2, 2.6, 1.9).multiplyScalar(0.7 + 0.3 * k) }));
    f.scale.set(0.8, 1.7, 1);
    f.position.set(x, FLOOR + h + 0.75, z);
    flames.push(f);
    group.add(f);
  });
  group.add(stands, waxes);

  // 反射图：各时辰头一次用到才画，之后按比例调和进同一张
  const cache = new Map<HourName, THREE.WebGLRenderTarget>();
  const envOf = (h: HourName) => {
    if (!cache.has(h)) cache.set(h, studyEnv(renderer, HOURS[h]));
    return cache.get(h)!;
  };
  const first = studyEnv(renderer, HOURS.初夜);
  const mix = new THREE.ShaderMaterial({
    uniforms: { a: { value: null }, b: { value: null }, k: { value: 0 } },
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform sampler2D a, b; uniform float k; void main() { gl_FragColor = mix(texture2D(a, vUv), texture2D(b, vUv), k); }',
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mix);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene().add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let drawn = '初夜初夜0';
  const between = (a: RGB, b: RGB, k: number, out: THREE.Color) => out.setRGB(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);

  return {
    group,
    env: first.texture,
    set(a, b, k, t) {
      const A = HOURS[a], B = HOURS[b];
      const lamp = A.lamp + (B.lamp - A.lamp) * k;
      look.uLamp.value = lamp;
      between(A.amb, B.amb, k, look.uAmb.value);
      between(A.e, B.e, k, look.uEast.value);
      between(A.s, B.s, k, look.uSouth.value);
      between(A.w, B.w, k, look.uWest.value);
      (mesh.material as THREE.MeshBasicMaterial).color.copy(t);
      tone.value.copy(t);
      waxM.color.setRGB(1.5 * lamp, 0.85 * lamp, 0.42 * lamp);
      metal.color.setScalar(lamp);
      for (const f of flames) {
        f.visible = lamp > 0.03;
        (f.material as THREE.SpriteMaterial).opacity = Math.min(1, lamp * 1.6);
      }
      const key = `${a}${b}${k.toFixed(2)}`;
      if (key === drawn) return;
      drawn = key;
      mix.uniforms.a.value = envOf(a).texture;
      mix.uniforms.b.value = envOf(b).texture;
      mix.uniforms.k.value = k;
      const keep = renderer.getRenderTarget();
      renderer.setRenderTarget(first);
      renderer.render(quadScene, quadCam);
      renderer.setRenderTarget(keep);
    },
    flicker(t) {
      flames.forEach((f, i) => f.scale.setY(1.7 * (1 + 0.06 * Math.sin(t * 9 + i * 2.1) + 0.04 * Math.sin(t * 21 + i))));
    },
  };
}

/** 反射用的书斋：两团烛火、头顶一盏纱灯、三面窗、几道书架的暗影 */
function studyEnv(renderer: THREE.WebGLRenderer, hour: Hour): THREE.WebGLRenderTarget {
  const c = hour.desk;
  const by = (k: number, rgb: RGB): RGB => [rgb[0] * k, rgb[1] * k, rgb[2] * k];
  // 白天没有烛，屋里的底子由窗光托着
  const day = (1 - Math.max(c, hour.lamp)) * 0.5;
  const soft: RGB = [0, 1, 2].map((i) => (hour.e[i] + hour.s[i] + hour.w[i]) / 3) as RGB;
  const s = new THREE.Scene();
  const add = (geo: THREE.BufferGeometry, c: [number, number, number], p: [number, number, number], look = true) => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide }));
    mesh.position.set(...p);
    if (look) mesh.lookAt(0, 0, 0);
    s.add(mesh);
    return mesh;
  };
  const shell = new THREE.SphereGeometry(20, 32, 24);
  const pos = shell.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 20;
    const warm = Math.exp(-Math.pow((y + 0.12) * 2.4, 2));
    const w = warm * Math.max(c, 0.35);
    const d = (0.35 + 0.65 * warm) * day * 2;
    col.set([0.05 + 0.24 * w + soft[0] * d, 0.036 + 0.13 * w + soft[1] * d, 0.03 + 0.06 * w + soft[2] * d], i * 3);
  }
  shell.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(shell, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // 案面在下面托着一片暖
  const under = add(new THREE.CircleGeometry(16, 32), [0.16, 0.085, 0.05], [0, -5, 0], false);
  under.rotation.x = -Math.PI / 2;
  // 书架：一道亮一道暗，金属转起来才有东西可照
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    add(new THREE.PlaneGeometry(1.2, 9), i % 2 ? [0.015, 0.01, 0.008] : [0.34, 0.19, 0.09], [Math.sin(a) * 16, 2, Math.cos(a) * 16]);
  }
  if (c > 0.02) add(new THREE.SphereGeometry(0.9, 16, 12), by(c, [42, 21, 8]), [-9.5, 2.2, -4]);
  if (c > 0.02) add(new THREE.SphereGeometry(0.9, 16, 12), by(c, [36, 18, 7]), [10, 2.8, -5]);
  add(new THREE.PlaneGeometry(6, 6), [7.5, 5.4, 3.6], [4.5, 11, 7]);
  add(new THREE.PlaneGeometry(9, 5), [1.5, 0.95, 0.5], [-3, 5, 15]);
  add(new THREE.PlaneGeometry(2.2, 3.4), [8, 4.6, 2.1], [-7, 4, 13]);
  // 头顶一大片暗暖的承尘：俯看平放的金件，照见的是它
  const ceil = add(new THREE.CircleGeometry(15, 32), [0.62, 0.4, 0.22], [0, 13, 0], false);
  ceil.rotation.x = Math.PI / 2;
  for (const [rgb, at] of [[hour.e, [-11, 6, -9]], [hour.s, [-1, 7, 14]], [hour.w, [14, 6, 1]]] as [RGB, RGB][]) {
    const win = add(new THREE.PlaneGeometry(7, 9), by(11.5, rgb), at);
    for (let i = -2; i <= 2; i++) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 9), new THREE.MeshBasicMaterial({ color: 0x050505, side: THREE.DoubleSide }));
      b.position.set(i * 1.5, 0, 0.1);
      win.add(b);
    }
  }
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, 0.012);
  p.dispose();
  s.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      (o as THREE.Mesh).geometry.dispose();
      ((o as THREE.Mesh).material as THREE.Material).dispose();
    }
  });
  return t;
}

/** 月光从东窗斜进来，把窗棂的影子投到案上 */
export function moonThroughWindow(): THREE.SpotLight {
  const l = new THREE.SpotLight(0x9db8ff, 0, 60, 0.3, 0.25, 0);
  l.position.set(-24, 19, -13);
  l.target.position.set(-1.6, 0, 0.6);
  l.castShadow = true;
  l.shadow.mapSize.set(1024, 1024);
  l.shadow.camera.near = 10;
  l.shadow.camera.far = 50;
  l.shadow.bias = -0.0004;
  l.shadow.normalBias = 0.03;
  l.shadow.radius = 3;
  const t = canvasTex(lattice(512, '#fff', '#000'));
  l.map = t;
  return l;
}

/**
 * 接触阴影：从台面往上看一眼，离台面越近的东西压得越黑，糊开以后垫在台面上。
 * 只有台上的东西动过才重画（跟着主光的阴影缓存走），平时不花时间。
 * room：铺在整间屋的地上，看所有实心的东西，进一关画一次。
 */
export class Contact {
  mesh: THREE.Mesh;
  private cam: THREE.OrthographicCamera;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private c: THREE.WebGLRenderTarget;
  private depth: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private base: [number, number];
  private seen = -1;
  private wait = 0;
  private tail = 0;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private w: number, private d: number, private room = false) {
    this.base = [w, d];
    const W = 1024, H = room ? 1024 : 768;
    const rt = (k: number) => new THREE.WebGLRenderTarget(W / k, Math.round(H / k), { depthBuffer: k === 1 });
    this.a = rt(1);
    this.b = rt(2);
    this.c = rt(2);
    const reach = room ? 10 : 1.4;
    this.cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0, reach * 1.05);
    this.cam.up.set(0, 0, 1);
    this.cam.position.set(0, 0.004, 0);
    this.cam.lookAt(0, 1, 0);
    this.cam.layers.set(29);
    this.depth = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { base: { value: 0 }, reach: { value: reach }, near: { value: room ? 0.7 : 0.16 }, bend: { value: room ? 1.6 : 3 } },
      vertexShader: `varying float vH; void main() {
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        p = modelMatrix * p; vH = p.y; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `varying float vH; uniform float base, reach, near, bend; void main() { float h = vH - base; float k = clamp(1.0 - h / reach, 0.0, 1.0); gl_FragColor = vec4(pow(k, bend), smoothstep(near, 0.0, h), 0.0, 1.0); }`,
    });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { src: { value: null }, dir: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      // 红：离案有一段的软影，糊得宽；绿：贴着案的一圈，糊得窄
      fragmentShader: `varying vec2 vUv; uniform sampler2D src; uniform vec2 dir;
        void main() { vec2 s = vec2(0.0); float w = 0.0;
          for (int i = -10; i <= 10; i++) { float x = float(i); float g = exp(-x * x / 40.0);
            s += g * vec2(texture2D(src, vUv + dir * x * 3.4).r, texture2D(src, vUv + dir * x * 0.55).g); w += g; }
          gl_FragColor = vec4(s / w, 0.0, 1.0); }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blur);
    quad.frustumCulled = false;
    this.quadScene.add(quad);
    const m = new THREE.ShaderMaterial({
      uniforms: { t: { value: this.c.texture }, k: { value: 1 } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float k;
        void main() { vec2 s = texture2D(t, vec2(vUv.x, 1.0 - vUv.y)).rg;
          gl_FragColor = vec4(0.012, 0.005, 0.004, k * (1.0 - (1.0 - 0.62 * min(1.0, s.r * 1.25)) * (1.0 - 0.6 * s.g))); }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.002;
    this.mesh.renderOrder = 1;
    this.mesh.name = '接触阴影';
  }

  /** 搬到另一张台面上：中心、台面高、宽、深 */
  place(x: number, y: number, z: number, w: number, d: number): void {
    this.w = w;
    this.d = d;
    this.cam.left = -w / 2;
    this.cam.right = w / 2;
    this.cam.top = d / 2;
    this.cam.bottom = -d / 2;
    this.cam.updateProjectionMatrix();
    this.cam.position.set(x, y + 0.004, z);
    this.cam.updateMatrixWorld();
    this.mesh.scale.set(w / this.base[0], d / this.base[1], 1);
    this.mesh.position.set(x, y + (this.room ? 0.012 : 0.002), z);
    this.depth.uniforms.base.value = y;
    this.seen = -1;
    this.tail = 0;
    this.wait = 0;
  }

  update(dt: number): void {
    this.wait -= dt;
    this.tail -= dt;
    if (this.room ? this.seen < 0 : shadowRevision() !== this.seen) {
      this.seen = shadowRevision();
      this.tail = 0.6;
    }
    // 东西在动时每秒重画几次，停下以后再补一次
    if (this.tail <= -1 || this.wait > 0) return;
    if (this.tail <= 0) this.tail = -2;
    this.wait = 0.2;
    this.bake();
  }

  bake(): void {
    const { renderer, scene } = this;
    const on: THREE.Object3D[] = [];
    const p = new THREE.Vector3();
    const c = this.cam.position;
    const look = (o: THREE.Object3D): void => {
      if (!o.visible || o.name === '书斋') return;
      for (const k of o.children) look(k);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || o === this.mesh) return;
      if (this.room) {
        const m = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material;
        if (m.transparent || m.blending === THREE.AdditiveBlending || (m as THREE.ShaderMaterial).isShaderMaterial || m.side === THREE.BackSide) return;
      } else if (!o.castShadow) return;
      p.setFromMatrixPosition(o.matrixWorld);
      if (Math.abs(p.x - c.x) > this.w || Math.abs(p.z - c.z) > this.d || p.y - c.y > (this.room ? 12 : 6) || p.y - c.y < -0.2) return;
      o.layers.enable(29);
      on.push(o);
    };
    look(scene);
    const keep = { target: renderer.getRenderTarget(), bg: scene.background, fog: scene.fog, over: scene.overrideMaterial, auto: renderer.shadowMap.autoUpdate, clear: new THREE.Color(), alpha: renderer.getClearAlpha() };
    renderer.getClearColor(keep.clear);
    scene.background = null;
    scene.fog = null;
    scene.overrideMaterial = this.depth;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(this.a);
    renderer.clear();
    renderer.render(scene, this.cam);
    scene.background = keep.bg;
    scene.fog = keep.fog;
    scene.overrideMaterial = keep.over;
    for (const o of on) o.layers.disable(29);
    // 糊开的宽窄按实际尺寸，不随台面大小变
    const px = (this.room ? 1 : 19 / this.w) / 1024;
    const asp = this.w / this.d;
    const pass = (src: THREE.WebGLRenderTarget, dst: THREE.WebGLRenderTarget, x: number, y: number) => {
      this.blur.uniforms.src.value = src.texture;
      this.blur.uniforms.dir.value.set(x, y);
      renderer.setRenderTarget(dst);
      renderer.render(this.quadScene, this.quadCam);
    };
    pass(this.a, this.b, px, 0);
    pass(this.b, this.c, 0, px * asp);
    renderer.shadowMap.autoUpdate = keep.auto;
    renderer.setClearColor(keep.clear, keep.alpha);
    renderer.setRenderTarget(keep.target);
  }
}
