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
  { name: '王良', az: 318, alt: 23, pts: [[-6, 2], [-3, -1.5], [0, 1], [3, -2], [6, 1.5]], links: [[0, 1, 2, 3, 4]] },
  { name: '室', az: 322, alt: 8, pts: [[0, 0], [8, 0.5], [8.5, 8], [0.5, 7.5]], links: [[0, 1, 2, 3, 0]] },
  { name: '危', az: 338, alt: 12, pts: [[-3, 0], [0, 3.5], [3.5, 0.5]], links: [[0, 1, 2]] },
  { name: '虚', az: 348, alt: 8, pts: [[0, 0], [0.4, 4.5]], links: [[0, 1]] },
  { name: '女', az: 357, alt: 14, pts: [[0, 0], [1.6, 1.8], [0, 3.6], [-1.6, 1.8]], links: [[0, 1, 2, 3, 0]] },
  { name: '牛', az: 8, alt: 9, pts: [[-2, 3], [2, 3], [0, 0], [0.3, -2.4], [-1.4, -4], [1.8, -4.2]], links: [[0, 1, 2, 0], [2, 3], [3, 4], [3, 5]] },
  { name: '斗', az: 22, alt: 12, pts: [[-4, 2], [-2, 0], [0.5, 0.5], [1, 3], [3.5, 4.5], [6, 4]], links: [[0, 1, 2, 3, 0], [3, 4, 5]] },
  { name: '织女', az: 345, alt: 25, pts: [[0, 0], [1.6, -2.2], [-1.2, -2.6]], links: [[0, 1, 2, 0]], size: 0.9 },
  { name: '河鼓', az: 330, alt: 16, pts: [[-2.4, 1.2], [0, 0], [2.4, -1.4]], links: [[0, 1, 2]], size: 0.85 },
  { name: '天津', az: 300, alt: 30, pts: [[-6, 0], [-3, 0.3], [0, 0], [3, -0.3], [6, 0], [0, 4], [0.3, 7], [0, -3.5], [-0.3, -6.5]], links: [[0, 1, 2, 3, 4], [6, 5, 2, 7, 8]] },
  { name: '勾陈', az: 48, alt: 38, pts: [[0, 0], [2.4, 1.6], [5, 1.8], [7.4, 0.6], [9.6, 2.4], [11.4, 0.4]], links: [[0, 1, 2, 3, 4, 5]] },
  { name: '紫微左垣', az: 36, alt: 44, pts: [[0, 0], [-2.6, 3], [-4, 6.6], [-4, 10.4], [-2.4, 13.6]], links: [[0, 1, 2, 3, 4]] },
  { name: '紫微右垣', az: 56, alt: 26, pts: [[0, 0], [3.4, -1.4], [7, -1.6], [10.4, -0.4], [13, 1.8]], links: [[0, 1, 2, 3, 4]] },
  // ---- 东天 · 青龙 ----
  { name: '角', az: 62, alt: 22, pts: [[0, 0], [0.6, 6.5]], links: [[0, 1]], size: 0.8 },
  { name: '亢', az: 71, alt: 14, pts: [[0, 0], [1.6, 2.6], [1.8, 5.4], [0.4, 7.8]], links: [[0, 1, 2, 3]] },
  { name: '氐', az: 80, alt: 22, pts: [[0, 0], [4, 2], [5, 7], [-1, 5]], links: [[0, 1, 2, 3, 0]] },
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

function label(text: string): THREE.Sprite {
  const c = document.createElement('canvas');
  const px = 56;
  c.width = Math.max(96, text.length * px + 40);
  c.height = 96;
  const g = c.getContext('2d')!;
  g.font = `${px}px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#cfe6ff';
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
}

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
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uPx: { value: 500 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime, uPx;
      varying vec3 vC;
      void main() {
        // 各闪各的：频率和相位都取自 aPhase
        float tw = 0.74 + 0.26 * sin(uTime * (0.7 + fract(aPhase) * 2.2) + aPhase * 6.2831);
        vC = color * tw;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.5, aSize * uPx / -mv.z);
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

  const dot = softDot();
  const parts: { line: THREE.LineBasicMaterial; pts: THREE.PointsMaterial; tag: THREE.SpriteMaterial | null; base: number }[] = [];
  const addFigure = (name: string | null, world: THREE.Vector3[], links: number[][], size = 0.6, color = 0xa9d4ff, base = 0.5) => {
    const seg: THREE.Vector3[] = [];
    for (const chain of links) for (let i = 0; i < chain.length - 1; i++) seg.push(world[chain[i]], world[chain[i + 1]]);
    const line = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, fog: false });
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), line));
    const c = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(2.4);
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
    parts.push({ line, pts, tag, base });
  };

  // 北斗与北辰：斗口两星（天璇→天枢）的连线延长出去，正指着北辰
  const dip: [number, number, number][] = [
    [-9, 12, -30],
    [-5.5, 9.4, -30.8],
    [-1.6, 10.2, -31.4],
    [-0.4, 13.2, -31.2],
    [3.6, 14.6, -30.6],
    [7.2, 16.6, -29.6],
    [11.4, 16.2, -28.4],
  ];
  const dipV = dip.map((p) => new THREE.Vector3(...p));
  addFigure('北斗', dipV, [[0, 1, 2, 3, 0], [3, 4, 5, 6]], 0.95, 0x9fd8ff, 0.8);
  const polaris = dipV[0].clone().add(dipV[0].clone().sub(dipV[1]).multiplyScalar(4.2));
  addFigure('北辰', [polaris], [], 1.5, 0xffe7b0, 0);
  const pointerMat = new THREE.LineDashedMaterial({ color: 0xffe7b0, transparent: true, opacity: 0, dashSize: 0.5, gapSize: 0.45, fog: false });
  const pointer = new THREE.Line(new THREE.BufferGeometry().setFromPoints([dipV[0], polaris]), pointerMat);
  pointer.computeLineDistances();
  group.add(pointer);

  for (const a of ASTERISMS) {
    const s = a.scale ?? 1;
    const ca = Math.cos(a.alt * D2R);
    addFigure(
      a.name,
      a.pts.map(([x, y]) => dir(a.az + (x * s) / ca, a.alt + y * s)),
      a.links,
      a.size ?? 0.55,
      a.color ?? 0xa9d4ff,
    );
  }

  return {
    group,
    set(k: number) {
      group.visible = k > 0.01;
      starMat.uniforms.uOpacity.value = k;
      // 星官一个接一个亮起来
      parts.forEach((p, i) => {
        const o = Math.min(1, Math.max(0, (k - 0.5 - i * 0.009) * 6));
        p.pts.opacity = o;
        p.line.opacity = o * p.base;
        if (p.tag) p.tag.opacity = o * 0.5;
      });
      pointerMat.opacity = Math.min(1, Math.max(0, (k - 0.7) * 5)) * 0.55;
    },
    update(dt: number, t: number, bufferHeight: number) {
      if (!group.visible) return;
      group.rotation.y += dt * 0.006;
      starMat.uniforms.uTime.value = t;
      starMat.uniforms.uPx.value = bufferHeight / 2;
    },
  };
}
