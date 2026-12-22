import * as THREE from 'three';
import { FONT_SEAL } from './mats';

/**
 * 终章的夜空：会闪的星、一条银河、北斗与北辰、四象二十八宿里挑出来的一批星官。
 * 方位跟着匣子走：玄武在北（-Z），朱雀在南（+Z），青龙在东（-X），白虎在西（+X）。
 * 星官的形状是照着传统星图画的示意，不是精确星表。
 */

const R = 34;
const D2R = Math.PI / 180;

/** 方位角 az（自北起、向东为正）、高度角 alt → 天球上的点 */
function dir(az: number, alt: number): THREE.Vector3 {
  const a = az * D2R;
  const e = alt * D2R;
  return new THREE.Vector3(-Math.sin(a) * Math.cos(e) * R, Math.sin(e) * R + 0.5, -Math.cos(a) * Math.cos(e) * R);
}

interface Asterism {
  name: string;
  az: number;
  alt: number;
  /** 各星相对中心的偏移（度）：x 向东、y 向上 */
  pts: [number, number][];
  /** 连线：每条是一串星的下标 */
  links: number[][];
  size?: number;
  color?: number;
  scale?: number;
}

const ASTERISMS: Asterism[] = [
  // ---- 北天 · 玄武七宿与近旁的星官 ----
  { name: '王良', az: 286, alt: 40, pts: [[-6, 2], [-3, -1.5], [0, 1], [3, -2], [6, 1.5]], links: [[0, 1, 2, 3, 4]] },
  { name: '室', az: 322, alt: 8, pts: [[0, 0], [8, 0.5], [8.5, 8], [0.5, 7.5]], links: [[0, 1, 2, 3, 0]] },
  { name: '危', az: 338, alt: 12, pts: [[-3, 0], [0, 3.5], [3.5, 0.5]], links: [[0, 1, 2]] },
  { name: '虚', az: 348, alt: 8, pts: [[0, 0], [0.4, 4.5]], links: [[0, 1]] },
  { name: '女', az: 357, alt: 14, pts: [[0, 0], [1.6, 1.8], [0, 3.6], [-1.6, 1.8]], links: [[0, 1, 2, 3, 0]] },
  { name: '牛', az: 8, alt: 9, pts: [[-2, 3], [2, 3], [0, 0], [0.3, -2.4], [-1.4, -4], [1.8, -4.2]], links: [[0, 1, 2, 0], [2, 3], [3, 4], [3, 5]] },
  { name: '斗', az: 22, alt: 12, pts: [[-4, 2], [-2, 0], [0.5, 0.5], [1, 3], [3.5, 4.5], [6, 4]], links: [[0, 1, 2, 3, 0], [3, 4, 5]] },
  { name: '织女', az: 345, alt: 25, pts: [[0, 0], [1.6, -2.2], [-1.2, -2.6]], links: [[0, 1, 2, 0]], size: 0.9 },
  { name: '河鼓', az: 330, alt: 16, pts: [[-2.4, 1.2], [0, 0], [2.4, -1.4]], links: [[0, 1, 2]], size: 0.85 },
  { name: '天津', az: 262, alt: 44, pts: [[-6, 0], [-3, 0.3], [0, 0], [3, -0.3], [6, 0], [0, 4], [0.3, 7], [0, -3.5], [-0.3, -6.5]], links: [[0, 1, 2, 3, 4], [6, 5, 2, 7, 8]] },
  { name: '勾陈', az: 312, alt: 38, pts: [[0, 0], [-2.4, 1.6], [-5, 1.8], [-7.4, 0.6], [-9.6, 2.4], [-11.4, 0.4]], links: [[0, 1, 2, 3, 4, 5]] },
  { name: '紫微左垣', az: 324, alt: 44, pts: [[0, 0], [2.6, 3], [4, 6.6], [4, 10.4], [2.4, 13.6]], links: [[0, 1, 2, 3, 4]] },
  { name: '紫微右垣', az: 304, alt: 26, pts: [[0, 0], [-3.4, -1.4], [-7, -1.6], [-10.4, -0.4], [-13, 1.8]], links: [[0, 1, 2, 3, 4]] },
  // ---- 东天 · 青龙 ----
  { name: '大角', az: 43, alt: 17, pts: [[0, 0]], links: [], size: 1.25, color: 0xffb060 },
  { name: '角', az: 66, alt: 9, pts: [[0, 0], [0.6, 6.5]], links: [[0, 1]], size: 1.0, color: 0xcfe4ff },
  { name: '亢', az: 76, alt: 18, pts: [[0, 0], [1.6, 2.6], [1.8, 5.4], [0.4, 7.8]], links: [[0, 1, 2, 3]] },
  { name: '氐', az: 86, alt: 25, pts: [[0, 0], [4, 2], [5, 7], [-1, 5]], links: [[0, 1, 2, 3, 0]] },
  { name: '房', az: 92, alt: 13, pts: [[0, 0], [0.6, 3], [0.4, 6], [-0.6, 9]], links: [[0, 1, 2, 3]] },
  { name: '心', az: 100, alt: 20, pts: [[-2.6, 1.6], [0, 0], [2.8, -1.8]], links: [[0, 1, 2]], size: 0.95, color: 0xffb08a },
  { name: '尾', az: 110, alt: 12, pts: [[-3, 6], [-1, 3], [0, 0], [1.5, -3], [4, -4.5], [7, -4], [9, -2], [9.5, 0.5], [8, 2]], links: [[0, 1, 2, 3, 4, 5, 6, 7, 8]] },
  { name: '箕', az: 128, alt: 14, pts: [[0, 0], [4.5, -0.5], [6, 4], [-1.2, 4.6]], links: [[0, 1, 2, 3, 0]] },
  // ---- 南天 · 朱雀 ----
  { name: '井', az: 148, alt: 18, pts: [[0, 0], [0, 4], [0, 8], [0, 12], [4, 1], [4, 5], [4, 9], [4, 13]], links: [[0, 1, 2, 3], [4, 5, 6, 7], [1, 5], [2, 6]], scale: 0.8 },
  { name: '鬼', az: 162, alt: 14, pts: [[0, 0], [2.6, 0.2], [2.8, 2.8], [0.2, 2.6]], links: [[0, 1, 2, 3, 0]] },
  { name: '柳', az: 171, alt: 22, pts: [[0, 6], [1, 4], [1, 2], [0, 0], [2, -1.5], [4.5, -1.5], [6, 0], [6.5, 2]], links: [[0, 1, 2, 3, 4, 5, 6, 7]] },
  { name: '星', az: 185, alt: 14, pts: [[0, 8], [0, 5.5], [0, 3], [0, 0], [-2, -1.5], [2, -1.5], [0, -3.5]], links: [[0, 1, 2, 3], [3, 4, 6, 5, 3]] },
  { name: '张', az: 197, alt: 24, pts: [[-4, 0], [-1.5, 0], [1.5, 0], [4, 0], [0, 2.5], [0, -2.5]], links: [[0, 1, 2, 3], [1, 4, 2, 5, 1]] },
  { name: '翼', az: 211, alt: 15, pts: [[-6, 3], [-3.5, 1], [-1.5, 3.4], [0, 0], [1.5, 3.4], [3.5, 1], [6, 3], [0, -3]], links: [[0, 1, 2, 3, 4, 5, 6], [3, 7]] },
  { name: '轸', az: 226, alt: 22, pts: [[0, 0], [5, 1], [6, 6], [1, 4.5]], links: [[0, 1, 2, 3, 0]] },
  // ---- 西天 · 白虎 ----
  { name: '奎', az: 244, alt: 16, pts: [[0, 0], [3, -1.6], [6, -0.6], [7.4, 2.6], [5.6, 6], [2.4, 7], [-0.4, 5], [-1.2, 2.4]], links: [[0, 1, 2, 3, 4, 5, 6, 7, 0]], scale: 0.85 },
  { name: '娄', az: 257, alt: 26, pts: [[0, 0], [2.4, 1.6], [3.4, 4.4]], links: [[0, 1, 2]] },
  { name: '胃', az: 265, alt: 14, pts: [[0, 0], [3, 0.6], [1.2, 3]], links: [[0, 1, 2, 0]] },
  { name: '昴', az: 273, alt: 24, pts: [[0, 0], [1.2, 0.9], [2.4, 0.3], [3.2, 1.6], [1.8, 2.2], [0.6, 2], [2.6, 3]], links: [[0, 1, 2, 3, 4, 5, 0], [4, 6]], scale: 0.6, size: 0.42 },
  { name: '毕', az: 283, alt: 15, pts: [[-3, 6], [-1.5, 3], [0, 0], [1.5, 3], [3, 6], [0, -2.5], [0, -5]], links: [[0, 1, 2, 3, 4], [2, 5, 6]] },
  { name: '参', az: 299, alt: 15, pts: [[-4, 7], [4, 6.5], [-3.5, -7], [4.5, -6.5], [-1.6, -0.6], [0, 0], [1.6, 0.6], [0.6, -2.4], [0.9, -4]], links: [[0, 4, 2], [1, 6, 3], [4, 5, 6], [5, 7, 8]], scale: 0.9, size: 0.8 },
];

function softDot(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, 'rgba(255,255,255,0.8)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 客星：一粒亮核 + 四道细芒 */
function flare(): THREE.CanvasTexture {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.globalCompositeOperation = 'lighter';
  const core = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N * 0.2);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, N, N);
  for (const [rot, len] of [[0, 0.5], [Math.PI / 2, 0.5], [Math.PI / 4, 0.26], [-Math.PI / 4, 0.26]] as [number, number][]) {
    g.save();
    g.translate(N / 2, N / 2);
    g.rotate(rot);
    const gr = g.createLinearGradient(-N * len, 0, N * len, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.9)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.scale(1, 0.012);
    g.beginPath();
    g.arc(0, 0, N * len, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function label(text: string, color = '#cfe6ff'): THREE.Sprite {
  const c = document.createElement('canvas');
  const px = 56;
  c.width = Math.max(96, text.length * px + 40);
  c.height = 96;
  const g = c.getContext('2d')!;
  g.font = `${px}px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  const h = 1.25;
  s.scale.set((h * c.width) / c.height, h, 1);
  return s;
}

export interface Sky {
  group: THREE.Group;
  /** k: 0 = 书斋，1 = 星空全开 */
  set(k: number): void;
  update(dt: number, t: number, bufferHeight: number): void;
  /** 真天极（天球自身坐标系里的单位向量）——整片天绕它转。第二关：北辰离它 2.5°（DESIGN H5），第一关终章 theta=0 看不出差别 */
  pole: THREE.Vector3;
  /** 北辰（纽星）的方向：离真天极 2.5°，不在极上 */
  beichen: THREE.Vector3;
  /** 镜下才有的暗星（天球自身坐标系）：第二关量星时，挡「沿着去极百一度那一圈扫」（H7） */
  faint: THREE.Vector3[];
  /** 窥管里星点的缩放：视角越窄，星官的星画得越小（第二关窥管视野约 6°） */
  setSightScale(k: number): void;
  /** 角宿一、大角的方向（同上） */
  spica: THREE.Vector3;
  arcturus: THREE.Vector3;
  /** 绕极轴把整片天转过 theta。0 = 第一关终章的那片天。调用后不再自行漂移 */
  setTheta(theta: number): void;
  /**
   * 窥管模式：星全亮、带上地平线以下的星。第二关的诚实条件（DESIGN H1–H3、H7）：
   * 窥管里不画星名、连线、斗口延长线、引路弧；北辰、角宿和周围的星一样亮；镜下（lens 0..1）只多出一批暗星。
   * guestHere：客星在不在这片天里（定过时才在）；它在镜下和别的暗星画法一样。flare：终章开头客星耀发
   */
  /**
   * pulse：客星在镜下的明暗呼吸（1 = 不呼吸）。第二关寻星靠它把客星从暗星里认出来——
   * 只改明暗，不改位置、不改大小、不发光（2026-12-20 用户定）。
   */
  setSight(on: boolean, lens?: number, guestHere?: boolean, flare?: number, pulse?: number): void;
  /** 客星的方向（天球自身坐标系） */
  guest: THREE.Vector3;
  /** 客星在平常（非窥管）视角下的亮度，终章用 */
  setGuest(k: number): void;
  /** 把天球的球心挪到世界里的某一点（第二关：挪到浑仪的球心） */
  setCentre(p: THREE.Vector3): void;
  /** 平常视角也画上地平线以下的那一半星（整片天要转起来的时候用） */
  setFull(on: boolean): void;
  /** 所有星官（天球自身坐标系里的单位向量），给寻星盘画小图用 */
  figures: { name: string | null; stars: THREE.Vector3[]; links: number[][]; color: number }[];
}

/** 窥管视角只渲染这一层 */
export const SKY_LAYER = 1;

export function buildSky(): Sky {
  const group = new THREE.Group();
  group.visible = false;

  // ---- 背景星 + 银河 ----
  const SN = 2600;
  const MW = 2600;
  const total = SN + MW;
  const pos = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const size = new Float32Array(total);
  const phase = new Float32Array(total);
  for (let i = 0; i < SN; i++) {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    pos[i * 3] = Math.cos(a) * s * R;
    pos[i * 3 + 1] = Math.abs(u) * R * 0.9 + 0.5;
    pos[i * 3 + 2] = Math.sin(a) * s * R;
    const big = Math.pow(Math.random(), 4);
    const b = 0.4 + big * 2.2;
    const warm = Math.random();
    col[i * 3] = b * (0.8 + warm * 0.3);
    col[i * 3 + 1] = b * 0.92;
    col[i * 3 + 2] = b * (1.1 - warm * 0.3);
    size[i] = 0.16 + big * 0.42;
    phase[i] = Math.random() * 10;
  }
  // 银河：一条斜跨天顶的大圆，星点沿它高斯分布
  const n = new THREE.Vector3(0.62, 0.38, 0.69).normalize();
  const bu = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).normalize();
  const bv = new THREE.Vector3().crossVectors(n, bu).normalize();
  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.5;
  const v = new THREE.Vector3();
  for (let i = SN; i < total; i++) {
    do {
      const a = Math.random() * Math.PI * 2;
      v.copy(bu).multiplyScalar(Math.cos(a)).addScaledVector(bv, Math.sin(a)).addScaledVector(n, gauss() * 0.2).normalize();
    } while (v.y < 0.02);
    pos[i * 3] = v.x * R;
    pos[i * 3 + 1] = v.y * R + 0.5;
    pos[i * 3 + 2] = v.z * R;
    const b = 0.16 + Math.random() * 0.34;
    col[i * 3] = b * 0.85;
    col[i * 3 + 1] = b * 0.95;
    col[i * 3 + 2] = b * 1.15;
    size[i] = 0.1 + Math.random() * 0.12;
    phase[i] = Math.random() * 10;
  }
  const sgeo = new THREE.BufferGeometry();
  sgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  sgeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  sgeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uPx: { value: 500 }, uBoost: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime, uPx, uBoost;
      varying vec3 vC;
      void main() {
        // 各闪各的：频率和相位都取自 aPhase
        float tw = 0.74 + 0.26 * sin(uTime * (0.7 + fract(aPhase) * 2.2) + aPhase * 6.2831);
        vC = color * tw;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.5, aSize * uBoost * uPx / -mv.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vC;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(vC, a * uOpacity);
      }
    `,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(sgeo, starMat);
  stars.frustumCulled = false;
  group.add(stars);
  // 地平线以下的另一半天：平时不画（书案浮在虚空里才好看），只进窥管那一层
  const LN = 2400;
  const lpos = new Float32Array(LN * 3);
  const lcol = new Float32Array(LN * 3);
  const lsize = new Float32Array(LN);
  const lphase = new Float32Array(LN);
  for (let i = 0; i < LN; i++) {
    const u = Math.random();
    const a = Math.random() * Math.PI * 2;
    const sq = Math.sqrt(1 - u * u);
    lpos[i * 3] = Math.cos(a) * sq * R;
    lpos[i * 3 + 1] = -u * R * 0.9 + 0.5;
    lpos[i * 3 + 2] = Math.sin(a) * sq * R;
    const big = Math.pow(Math.random(), 4);
    const b = 0.4 + big * 2.0;
    lcol[i * 3] = b * 0.9;
    lcol[i * 3 + 1] = b * 0.92;
    lcol[i * 3 + 2] = b;
    lsize[i] = 0.16 + big * 0.4;
    lphase[i] = Math.random() * 10;
  }
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute('position', new THREE.BufferAttribute(lpos, 3));
  lgeo.setAttribute('color', new THREE.BufferAttribute(lcol, 3));
  lgeo.setAttribute('aSize', new THREE.BufferAttribute(lsize, 1));
  lgeo.setAttribute('aPhase', new THREE.BufferAttribute(lphase, 1));
  const lower = new THREE.Points(lgeo, starMat);
  lower.frustumCulled = false;
  lower.layers.set(SKY_LAYER);
  group.add(lower);

  const dot = softDot();
  const parts: { line: THREE.LineBasicMaterial; pts: THREE.PointsMaterial; tag: THREE.SpriteMaterial | null; base: number; size: number; sightSize: number; col: THREE.Color; sightCol: THREE.Color }[] = [];
  const figures: Sky['figures'] = [];
  const CC = new THREE.Vector3(0, 0.5, 0);
  const addFigure = (name: string | null, world: THREE.Vector3[], links: number[][], size = 0.6, color = 0xa9d4ff, base = 0.5) => {
    const seg: THREE.Vector3[] = [];
    for (const chain of links) for (let i = 0; i < chain.length - 1; i++) seg.push(world[chain[i]], world[chain[i + 1]]);
    const line = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, fog: false });
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), line));
    // 特意上了色的星（大角的橙、心宿的红）少掺些白，否则一提亮就看不出颜色
    const tinted = color !== 0xa9d4ff && color !== 0x9fd8ff;
    const c = new THREE.Color(color).lerp(new THREE.Color(0xffffff), tinted ? 0.12 : 0.5).multiplyScalar(tinted ? 1.9 : 2.4);
    const pts = new THREE.PointsMaterial({ size, color: c, map: dot, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    group.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(world), pts));
    let tag: THREE.SpriteMaterial | null = null;
    if (name) {
      const s = label(name);
      // 名字挂在星官下方
      const lo = world.reduce((a, b) => (b.y < a.y ? b : a));
      const cx = world.reduce((a, b) => a + b.x, 0) / world.length;
      const cz = world.reduce((a, b) => a + b.z, 0) / world.length;
      s.position.set(cx, lo.y - 1.5, cz);
      group.add(s);
      tag = s.material;
    }
    // 窥管里拉平（H3）：除了北斗（勺子要一眼认得出）都画成一般亮星；大角、心宿留着真实的颜色，北辰、角宿的暖黄冷蓝去掉
    const flat = name === '北辰' || name === '角';
    const sightSize = name === '北斗' ? size : Math.min(size, 0.58);
    const sightCol = flat ? new THREE.Color(0xa9d4ff).lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(2.4) : c.clone();
    parts.push({ line, pts, tag, base, size, sightSize, col: c.clone(), sightCol });
    figures.push({ name, stars: world.map((p) => p.clone().sub(CC).normalize()), links, color });
  };

  // 北斗与北辰：斗口两星（天璇→天枢）的连线延长出去，正指着北辰
  // 斗口在西（+X），斗柄甩向东：顺着柄的弧线引出去是大角、角宿
  const dip: [number, number, number][] = [
    [9, 12, -30],
    [5.5, 9.4, -30.8],
    [1.6, 10.2, -31.4],
    [0.4, 13.2, -31.2],
    [-3.6, 14.6, -30.6],
    [-7.2, 16.6, -29.6],
    [-11.4, 16.2, -28.4],
  ];
  const dipV = dip.map((p) => new THREE.Vector3(...p));
  addFigure('北斗', dipV, [[0, 1, 2, 3, 0], [3, 4, 5, 6]], 0.95, 0x9fd8ff, 0.8);
  const polaris = dipV[0].clone().add(dipV[0].clone().sub(dipV[1]).multiplyScalar(4.2));
  addFigure('北辰', [polaris], [], 1.5, 0xffe7b0, 0);
  // 真天极：离北辰 2.5°（第二关 DESIGN H5，logic.ts 的 BEICHEN_OFFSET）。整片天绕它转，不绕北辰
  const beichenDir = polaris.clone().sub(new THREE.Vector3(0, 0.5, 0)).normalize();
  const truePole = (() => {
    const ax = new THREE.Vector3().crossVectors(beichenDir, new THREE.Vector3(0, 1, 0)).normalize();
    return beichenDir.clone().applyAxisAngle(ax, 2.5 * D2R);
  })();
  // 背景星里离极 6° 以内的压暗：窥管内孔里只有北辰一颗亮星（H4）
  for (let i = 0; i < SN; i++) {
    v.set(pos[i * 3], pos[i * 3 + 1] - 0.5, pos[i * 3 + 2]).normalize();
    if (v.angleTo(truePole) < 6 * D2R) {
      col[i * 3] *= 0.22;
      col[i * 3 + 1] *= 0.22;
      col[i * 3 + 2] *= 0.22;
      size[i] = 0.12;
    }
  }
  sgeo.attributes.color.needsUpdate = true;
  sgeo.attributes.aSize.needsUpdate = true;
  /** 一个方向绕真天极的「经度」与离极的角：量星（入宿度、去极度）用 */
  const polarRot = (d: THREE.Vector3, ang: number) => d.clone().applyAxisAngle(truePole, ang);
  const toPolar = (d: THREE.Vector3, dist: number) => {
    // 沿过极的大圆把 d 挪到离极 dist（弧度）
    const ax = new THREE.Vector3().crossVectors(truePole, d).normalize();
    return truePole.clone().applyAxisAngle(ax, dist);
  };
  const GU = Math.PI / 182.625; // 一古度（周天 365.25 度）
  const pointerMat = new THREE.LineDashedMaterial({ color: 0xffe7b0, transparent: true, opacity: 0, dashSize: 0.5, gapSize: 0.45, fog: false });
  const pointer = new THREE.Line(new THREE.BufferGeometry().setFromPoints([dipV[0], polaris]), pointerMat);
  pointer.computeLineDistances();
  group.add(pointer);

  const named = new Map<string, THREE.Vector3[]>();
  const CCv = new THREE.Vector3(0, 0.5, 0);
  /** 整个星官绕 axis 转 ang（保持形状） */
  const turnFigure = (world: THREE.Vector3[], axis: THREE.Vector3, ang: number) => {
    for (const p of world) p.sub(CCv).applyAxisAngle(axis, ang).add(CCv);
  };
  for (const a of ASTERISMS) {
    const s = a.scale ?? 1;
    const ca = Math.cos(a.alt * D2R);
    const world = a.pts.map(([x, y]) => dir(a.az + (x * s) / ca, a.alt + y * s));
    if (a.name === '角') {
      // 按汉代画（H9）：石氏，角宿距星去极约九十一度
      const d = world[0].clone().sub(CCv).normalize();
      const ax = new THREE.Vector3().crossVectors(truePole, d).normalize();
      turnFigure(world, ax, 91 * GU - d.angleTo(truePole));
    }
    if (a.name === '勾陈') {
      // 勾陈一在汉代离天极约 12°：极区不留亮的诱饵星（H3）
      const near = world.reduce((m, p) => Math.min(m, p.clone().sub(CCv).normalize().angleTo(truePole)), Math.PI);
      if (near < 12 * D2R) {
        const c0 = world[0].clone().sub(CCv).normalize();
        const ax = new THREE.Vector3().crossVectors(truePole, c0).normalize();
        turnFigure(world, ax, 12 * D2R - near);
      }
    }
    named.set(a.name, world);
    addFigure(a.name, world, a.links, a.size ?? 0.55, a.color ?? 0xa9d4ff);
  }
  // ---- 客星：角宿之南，诸图不载。只在镜中可见 ----
  // 入角三度、去极百一度（logic.ts 的 GUEST）。「入」朝东：从角往亢的方向
  const jiaoDir = named.get('角')![0].clone().sub(CCv).normalize();
  const kangDir = named.get('亢')![0].clone().sub(CCv).normalize();
  const east = Math.sign(new THREE.Vector3().crossVectors(truePole, jiaoDir).dot(kangDir.clone().sub(jiaoDir))) || 1;
  const guestDirL = toPolar(polarRot(jiaoDir, east * 3 * GU), 101 * GU);
  const guestPos = guestDirL.clone().multiplyScalar(R).add(CCv);
  const guestMat = new THREE.SpriteMaterial({ map: flare(), color: new THREE.Color(0.75, 1.0, 1.25).multiplyScalar(2.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const guestStar = new THREE.Sprite(guestMat);
  guestStar.position.copy(guestPos);
  guestStar.scale.setScalar(1.25);
  group.add(guestStar);

  // ---- 镜下暗星（H7）：去极百一度一圈上 ≥ 30 颗，别处再撒一些；客星在镜下和它们一个画法 ----
  const faintDirs: THREE.Vector3[] = [];
  {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const far = (d: THREE.Vector3) => d.angleTo(guestDirL) > 1.6 * D2R && faintDirs.every((q) => q.angleTo(d) > 0.9 * D2R);
    let tries = 0;
    while (faintDirs.length < 72 && tries++ < 4000) {
      const d = toPolar(polarRot(jiaoDir, rnd() * Math.PI * 2), (99.6 + rnd() * 3) * GU);
      if (far(d)) faintDirs.push(d);
    }
    tries = 0;
    while (faintDirs.length < 140 && tries++ < 4000) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const d = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - u * u), u, Math.sin(a) * Math.sqrt(1 - u * u));
      if (d.angleTo(truePole) > 8 * D2R && far(d)) faintDirs.push(d);
    }
  }
  const faintMat = new THREE.PointsMaterial({ size: 0.32, color: new THREE.Color(0.75, 0.9, 1.15).multiplyScalar(1.6), map: dot, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const faintPts = new THREE.Points(new THREE.BufferGeometry().setFromPoints(faintDirs.map((d) => d.clone().multiplyScalar(R).add(CCv))), faintMat);
  group.add(faintPts);
  const guestFaintMat = faintMat.clone();
  const guestFaint = new THREE.Points(new THREE.BufferGeometry().setFromPoints([guestPos.clone()]), guestFaintMat);
  group.add(guestFaint);

  // ---- 引路的弧：斗柄 → 大角 → 角宿。镜中才有 ----
  const arcPts: THREE.Vector3[] = [];
  {
    const cc = new THREE.Vector3(0, 0.5, 0);
    const way = [dipV[4], dipV[5], dipV[6], named.get('大角')![0], named.get('角')![0]].map((p) => p.clone().sub(cc).normalize());
    const curve = new THREE.CatmullRomCurve3(way, false, 'centripetal');
    // 只画柄梢之后的那一段
    for (let i = 0; i <= 80; i++) arcPts.push(curve.getPoint(0.5 + (i / 80) * 0.5).normalize().multiplyScalar(R).add(cc));
  }
  const arcMat = new THREE.LineDashedMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, dashSize: 0.34, gapSize: 0.5, fog: false });
  const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(arcPts), arcMat);
  arc.computeLineDistances();
  group.add(arc);

  group.traverse((o) => o.layers.enable(SKY_LAYER));
  lower.layers.set(SKY_LAYER);

  // ---- 地平：一圈远山的剪影，只在窥管里看得见；它不跟着天转 ----
  const ground = new THREE.Group();
  {
    const SEG = 180;
    const RG = R * 0.96;
    const top: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      top.push(0.022 + 0.016 * Math.sin(a * 3 + 1.3) + 0.011 * Math.sin(a * 7 + 0.4) + 0.006 * Math.sin(a * 17 + 2.1) + 0.004 * Math.sin(a * 31));
    }
    top[SEG] = top[0];
    const v: number[] = [];
    const cgl: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const x = Math.cos(a) * RG;
      const z = Math.sin(a) * RG;
      v.push(x, top[i] * RG, z, x, -RG, z);
      // 山脊上一线微光，往下很快沉进黑里
      cgl.push(0.012, 0.018, 0.028, 0.0, 0.0, 0.0);
      if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    gg.setAttribute('color', new THREE.Float32BufferAttribute(cgl, 3));
    gg.setIndex(idx);
    const gm = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    gm.frustumCulled = false;
    gm.layers.set(SKY_LAYER);
    gm.renderOrder = -1;
    ground.add(gm);
    // 山脊之上一带极淡的天光：没有它，黑山贴着黑天，看不出哪儿是地平
    const hv: number[] = [];
    const hc: number[] = [];
    const hi: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const x = Math.cos(a) * RG * 0.995;
      const z = Math.sin(a) * RG * 0.995;
      hv.push(x, (top[i] - 0.004) * RG, z, x, (top[i] + 0.13) * RG, z);
      hc.push(0.05, 0.08, 0.13, 0, 0, 0);
      if (i < SEG) hi.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(hv, 3));
    hg.setAttribute('color', new THREE.Float32BufferAttribute(hc, 3));
    hg.setIndex(hi);
    const hm = new THREE.Mesh(hg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    hm.frustumCulled = false;
    hm.layers.set(SKY_LAYER);
    ground.add(hm);
  }
  // 山脊上一圈方位字：窥管里转来转去，得知道自己朝着哪边
  // 「北」跟着北辰的方位走；方位角增大的一边是东
  const northAz = Math.atan2(-polaris.x, -polaris.z) / D2R;
  const compass: THREE.SpriteMaterial[] = [];
  ['北', '东北', '东', '东南', '南', '西南', '西', '西北'].forEach((t, i) => {
    const sp = label(t, '#e9c98a');
    sp.position.copy(dir(northAz + i * 45, 5.2).sub(CC).multiplyScalar(0.94));
    sp.scale.multiplyScalar(i % 2 ? 0.7 : 1);
    sp.layers.set(SKY_LAYER);
    ground.add(sp);
    compass.push(sp.material);
  });
  ground.visible = false;

  let night = 0;
  let sight = false;
  let lens = 0;
  let guestHere = false;
  let guestFlare = 0;
  let guestNight = 0;
  let guestPulse = 1;
  let sightK = 1;
  let drift = true;
  const C0 = new THREE.Vector3(0, 0.5, 0);
  const origin = C0.clone();
  const poleDir = truePole.clone();
  const place = () => {
    // 让球心（局部的 C0）落在 origin 上，转动绕着球心而不是绕着组的原点
    group.position.copy(origin).sub(C0.clone().applyQuaternion(group.quaternion));
    ground.position.copy(origin);
  };
  const apply = () => {
    group.visible = sight || night > 0.01;
    starMat.uniforms.uOpacity.value = sight ? 1 : night;
    // 窥管里：背景星收一点，星官的星放大——不举镜也认得出北斗的勺子
    starMat.uniforms.uBoost.value = sight ? 1.3 : 1;
    parts.forEach((p, i) => {
      // 星官一个接一个亮起来
      const o = sight ? 1 : Math.min(1, Math.max(0, (night - 0.5 - i * 0.009) * 6));
      p.pts.opacity = o;
      // 窥管里：大小、颜色拉平（H3），不画连线、不写名字（H1、H2）
      p.pts.size = sight ? p.sightSize * 1.45 * sightK : p.size;
      p.pts.color.copy(sight ? p.sightCol : p.col);
      p.line.opacity = sight ? 0 : o * p.base;
      if (p.tag) p.tag.opacity = sight ? 0 : o * 0.5;
    });
    for (const m of compass) m.opacity = 0;
    pointerMat.opacity = sight ? 0 : Math.min(1, Math.max(0, (night - 0.7) * 5)) * 0.55;
    arcMat.opacity = 0;
    // 镜下暗星：只在窥管里、举镜才有；客星和它们一个画法，只在定过时的那片天里（H7）
    faintMat.opacity = sight ? lens : 0;
    faintMat.size = 0.32 * sightK;
    guestFaintMat.opacity = sight && guestHere ? lens * guestPulse : 0;
    // 客星比镜下暗星大一号：2026-12-20 用户定「慢慢明暗」，要一眼能在暗星里认出来
    guestFaintMat.size = faintMat.size * 1.8;
    guestMat.opacity = sight ? guestFlare : guestNight * night;
    // 仪里的天是整个天球，不画地平遮挡（H9）；山脊和方位字都不要了
    ground.visible = false;
  };

  const holder = new THREE.Group();
  holder.add(group, ground);
  return {
    group: holder,
    set(k: number) {
      night = k;
      apply();
    },
    pole: poleDir.clone(),
    beichen: beichenDir.clone(),
    faint: faintDirs.map((d) => d.clone()),
    setSightScale(k: number) {
      sightK = k;
      apply();
    },
    guest: guestPos.clone().sub(C0).normalize(),
    setGuest(k: number) {
      guestNight = k;
      guestStar.scale.setScalar(1.25 + k * 3.2);
      apply();
    },
    setCentre(p: THREE.Vector3) {
      origin.copy(p);
      place();
    },
    setFull(on: boolean) {
      if (on) lower.layers.enable(0);
      else lower.layers.set(SKY_LAYER);
    },
    figures,
    spica: named.get('角')![0].clone().sub(new THREE.Vector3(0, 0.5, 0)).normalize(),
    arcturus: named.get('大角')![0].clone().sub(new THREE.Vector3(0, 0.5, 0)).normalize(),
    setTheta(theta: number) {
      drift = false;
      group.quaternion.setFromAxisAngle(poleDir, theta);
      place();
    },
    setSight(on: boolean, l = 0, here = false, fl = 0, pulse = 1) {
      sight = on;
      lens = l;
      guestHere = here;
      guestFlare = fl;
      guestPulse = pulse;
      apply();
    },
    update(dt: number, t: number, bufferHeight: number) {
      if (!group.visible) return;
      guestStar.material.rotation = t * 0.05;
      if (drift) group.rotation.y += dt * 0.006;
      starMat.uniforms.uTime.value = t;
      starMat.uniforms.uPx.value = bufferHeight / 2;
    },
  };
}
