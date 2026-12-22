import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { forge, forgeDone } from '../../engine/forge';
import { loadChapterTexture } from '../chapterTextures';
import type { Mats } from '../mats';
import { SCREEN } from '../level7/station7';

/**
 * 漆屏在月下的样子（2026-12-22 画面重做）。黑漆照不亮，好看在它照得见东西：
 * - 背面（对着书案）：推光黑漆，描金的平远山水，堆漆略高出漆面；四边两道金线夹一圈螺钿缠枝。金有浓淡、有磨断的地方，螺钿随着看的方向变色；
 *   漆面里照着一面窗，镜头一动窗影就跟着错开，看得出漆有厚度；
 * - 正面（对着铜人）：第七关那块漆面不动，叠一层窗和竹子的倒影，边上的螺钿跟着泛彩。
 * 两面都自己算光，不吃屋里的灯，也不进阴影；背面另有一副铜包角和压边（一次绘制）。
 */

const W = 1024;
const H = Math.round((W * SCREEN.h) / SCREEN.w);

type P = readonly [number, number];

/** 背面的画稿：红 = 金的浓淡，绿 = 螺钿，蓝 = 堆起来多高 */
function painting(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  let seed = 20261222;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = g.lineJoin = 'round';
  const gold = (a: number, up = a * 0.6) => `rgb(${Math.round(255 * Math.min(1, a))},0,${Math.round(255 * Math.min(1, up))})`;
  /** 一笔：有提按、有枯断 */
  const brush = (pts: readonly P[], w: number, a: number, dry = 0.12) => {
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const t = i / pts.length;
      run = run > 0 ? run - 1 : rnd() < dry * 0.2 ? 2 + Math.floor(rnd() * 4) : 0;
      if (run > 0) continue;
      g.strokeStyle = gold(a * (0.75 + 0.35 * rnd()));
      g.lineWidth = w * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.6) * (0.85 + 0.3 * rnd());
      g.beginPath();
      g.moveTo(...pts[i - 1]);
      g.lineTo(...pts[i]);
      g.stroke();
    }
  };
  // 画心在边框里
  const M = 104;
  g.save();
  g.beginPath();
  g.rect(M, M, W - M * 2, H - M * 2);
  g.clip();

  // 月：一轮压金箔，箔是一小方一小方贴的
  const mx = 676, my = 292, mr = 74;
  const halo = g.createRadialGradient(mx, my, mr, mx, my, 300);
  halo.addColorStop(0, gold(0.13, 0));
  halo.addColorStop(1, gold(0, 0));
  g.fillStyle = halo;
  g.beginPath();
  g.arc(mx, my, 300, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(mx, my, mr, 0, Math.PI * 2);
  g.clip();
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++) {
      g.fillStyle = gold(0.7 + 0.22 * rnd(), 0.5);
      g.fillRect(mx + i * 27 - 13, my + j * 27 - 13, 26.4, 26.4);
    }
  g.restore();

  /** 一层山：几座峰，峰顶金浓，往下化进雾里 */
  const range = (y0: number, peaks: readonly (readonly [number, number, number])[], line: number, wash: number, fade: number) => {
    const y = (x: number) => {
      let h = 0;
      for (const [px, ph, pw] of peaks) {
        const d = (x - px) / pw;
        // 一边陡一边缓
        const k = d < 0 ? Math.exp(-d * d * 1.7) : 1 / (1 + (d * 1.5) ** 2) - 0.08;
        h = Math.max(h, ph * k);
      }
      const n = Math.sin(x * 0.083 + y0) * 4 + Math.sin(x * 0.19 + y0 * 2) * 2.6 + Math.sin(x * 0.41 + y0 * 3) * 1.5;
      return y0 - h - n * Math.min(1, h / 60);
    };
    const crest: P[] = [];
    for (let x = M - 10; x <= W - M + 10; x += 4) crest.push([x, y(x)]);
    // 挖掉后面那层：近山压着远山
    g.globalCompositeOperation = 'source-over';
    for (let i = 1; i < crest.length; i++) {
      const [x, top] = crest[i];
      const w = g.createLinearGradient(0, top, 0, top + fade);
      w.addColorStop(0, gold(wash, wash * 0.3));
      w.addColorStop(0.35, gold(wash * 0.4, 0));
      w.addColorStop(1, 'rgb(0,0,0)');
      g.fillStyle = w;
      g.fillRect(x - 4.4, top, 5, fade + 6);
    }
    g.globalCompositeOperation = 'lighter';
    // 皴：顺着山势一组一组往下披
    for (let k = 0; k < 120; k++) {
      const x0 = M + rnd() * (W - M * 2);
      const top = y(x0);
      if (y0 - top < 34) continue;
      const dir = y(x0 + 8) > y(x0 - 8) ? 1 : -1;
      const len = 22 + rnd() * Math.min(110, (y0 - top) * 0.6);
      let x = x0, yy = top + 5 + rnd() * 16;
      const pts: P[] = [[x, yy]];
      for (let s = 0; s < 9; s++) {
        x += dir * (1.1 + rnd() * 2.6) * (s / 9 + 0.4);
        yy += len / 9;
        pts.push([x, yy]);
      }
      brush(pts, 1.9, line * (0.34 + 0.3 * rnd()), 0.5);
    }
    // 苔点
    for (let k = 0; k < 46; k++) {
      const x = M + rnd() * (W - M * 2);
      const top = y(x);
      if (y0 - top < 30) continue;
      g.fillStyle = gold(line * 0.85);
      g.beginPath();
      g.ellipse(x, top + 1 + rnd() * 7, 3.4, 1.8, 0.2, 0, Math.PI * 2);
      g.fill();
    }
    brush(crest, 4.6, line, 0.1);
    return y;
  };
  range(620, [[210, 210, 88], [330, 150, 70], [470, 96, 90], [830, 130, 100]], 0.4, 0.22, 170);
  range(742, [[130, 150, 80], [455, 236, 74], [556, 160, 56], [780, 206, 82], [890, 120, 70]], 0.62, 0.34, 190);
  const near = range(872, [[250, 190, 96], [360, 110, 60], [690, 96, 110], [900, 170, 90]], 0.92, 0.5, 170);

  // 松：斜出来的干，一层层的针
  const pine = (x: number, y: number, s: number) => {
    const trunk: P[] = [];
    for (let i = 0; i <= 14; i++) trunk.push([x + Math.sin(i * 0.5) * 5 * s + i * 2.2 * s, y - i * 8.5 * s]);
    brush(trunk, 6.5 * s, 0.95, 0.05);
    for (const [i, side, l] of [[6, -1, 40], [8, 1, 46], [10, -1, 34], [12, 1, 30], [14, -1, 26]] as const) {
      const [bx, by] = trunk[i];
      for (let k = 0; k < 5; k++) {
        const cx = bx + side * ((k + 1) / 5) * l * s;
        const cy = by - 3 * s + Math.sin(k) * 2;
        g.strokeStyle = gold(0.8, 0.45);
        g.lineWidth = 1.5;
        for (let q = 0; q < 9; q++) {
          const a = Math.PI + (q / 8) * Math.PI;
          g.beginPath();
          g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(a) * 12 * s, cy + Math.sin(a) * 10 * s);
          g.stroke();
        }
      }
    }
  };
  pine(300, near(300) + 20, 1.05);
  pine(352, near(352) + 12, 0.78);
  // 水边一座亭
  {
    const x = 660, y = 862;
    brush([[x - 40, y - 46], [x - 22, y - 56], [x, y - 78], [x + 22, y - 56], [x + 40, y - 46]], 5, 1, 0);
    brush([[x - 40, y - 46], [x + 40, y - 46]], 5, 0.9, 0);
    for (const dx of [-26, -9, 9, 26]) brush([[x + dx, y - 45], [x + dx, y - 22], [x + dx, y]], 4, 0.85, 0);
    brush([[x - 34, y], [x, y], [x + 34, y]], 4, 0.9, 0);
  }
  // 水：一组组细纹，近处长、远处短
  for (let i = 0; i < 74; i++) {
    const v = rnd();
    const y = 880 + v * 116;
    const l = 30 + v * 130 * (0.4 + rnd());
    const x = M + rnd() * (W - M * 2 - l);
    const pts: P[] = [];
    for (let k = 0; k <= 12; k++) pts.push([x + (k / 12) * l, y + Math.sin(k * 1.05 + i) * (1 + 2 * v)]);
    brush(pts, 1.6 + 1.2 * v, 0.3 + 0.3 * rnd(), 0.4);
  }
  // 舟
  brush([[486, 942], [500, 954], [540, 957], [580, 952], [602, 938]], 5.5, 0.95, 0);
  brush([[522, 952], [527, 930], [552, 926], [566, 934], [570, 950]], 3, 0.8, 0);
  // 雁
  for (const [x, y, k] of [[402, 236, 1], [456, 262, 0.8], [356, 280, 0.85], [318, 322, 0.7]] as const)
    brush([[x - 24 * k, y - 8 * k], [x - 12 * k, y - 13 * k], [x, y], [x + 11 * k, y - 14 * k], [x + 25 * k, y - 8 * k]], 3.6, 0.95, 0);
  g.restore();

  // 边框：金线、螺钿缠枝、金线
  for (const [m, w, a] of [[30, 5, 0.9], [92, 5, 0.9], [101, 1.8, 0.6]] as const) {
    g.lineWidth = w;
    g.strokeStyle = gold(a, 0.8);
    g.strokeRect(m, m, W - m * 2, H - m * 2);
  }
  const shell = (a: number) => `rgb(0,${Math.round(255 * a)},${Math.round(130 * a)})`;
  const flower = (x: number, y: number, s: number, turn: number) => {
    for (let i = 0; i < 6; i++) {
      const a = turn + (i / 6) * Math.PI * 2;
      // 一瓣一片，颜色各不一样（绿的深浅当相位用）
      g.fillStyle = shell(0.55 + 0.45 * rnd());
      g.beginPath();
      g.ellipse(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.44, s * 0.26, a, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = gold(0.9);
    g.beginPath();
    g.arc(x, y, s * 0.17, 0, Math.PI * 2);
    g.fill();
  };
  const leaf = (x: number, y: number, a: number, s: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = shell(0.4 + 0.6 * rnd());
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(s * 0.5, -s * 0.42, s, 0);
    g.quadraticCurveTo(s * 0.5, s * 0.42, 0, 0);
    g.fill();
    g.restore();
  };
  const mid = 61;
  const edges: [number, number, number, number, number][] = [
    [mid, mid, 1, 0, W - mid * 2],
    [W - mid, mid, 0, 1, H - mid * 2],
    [W - mid, H - mid, -1, 0, W - mid * 2],
    [mid, H - mid, 0, -1, H - mid * 2],
  ];
  for (const [x0, y0, ux, uy, L] of edges) {
    const n = 7;
    const at = (t: number, off: number): P => [x0 + ux * t - uy * off, y0 + uy * t + ux * off];
    const vine: P[] = [];
    for (let i = 0; i <= 160; i++) vine.push(at((i / 160) * L, 13 * Math.sin((i / 160) * n * Math.PI * 2)));
    brush(vine, 2.6, 0.75, 0);
    for (let i = 0; i < n; i++) {
      flower(...at((i / n) * L, 0), 24, rnd() * 3);
      for (const [f, s] of [[0.22, 1], [0.36, -1], [0.64, -1], [0.8, 1]] as const) {
        const [lx, ly] = at(((i + f) / n) * L, 9 * s);
        leaf(lx, ly, Math.atan2(uy, ux) + s * 0.9, 21);
        leaf(lx, ly, Math.atan2(uy, ux) - s * 0.7, 17);
      }
    }
  }
  return c;
}

/** 照在漆面里的那面窗：棂格、竹影、纸后一轮月 */
function windowPicture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const g = c.getContext('2d')!;
  const s = g.createRadialGradient(150, 130, 20, 128, 170, 260);
  s.addColorStop(0, '#e4ecff');
  s.addColorStop(0.35, '#9db4e2');
  s.addColorStop(1, '#40527e');
  g.fillStyle = s;
  g.fillRect(0, 0, 256, 384);
  g.strokeStyle = g.fillStyle = 'rgba(6,9,18,0.72)';
  g.lineCap = 'round';
  for (const [x, lean] of [[64, 0.1], [196, -0.07]] as const) {
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x, 384);
    g.lineTo(x + lean * 384, 0);
    g.stroke();
    for (let n = 0; n < 12; n++) {
      const y = 30 + ((n * 97) % 320);
      g.save();
      g.translate(x + lean * (384 - y), y);
      g.rotate((n % 2 ? 0.7 : 2.3) + Math.sin(n * 3.1 + x) * 0.45);
      g.beginPath();
      g.ellipse(24, 0, 25, 3.6, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  g.fillStyle = '#04050a';
  for (let i = 0; i <= 6; i++) g.fillRect((i / 6) * 256 - (i % 3 ? 3 : 7), 0, i % 3 ? 6 : 14, 384);
  for (const j of [0, 2, 3, 5, 6, 8]) g.fillRect(0, (j / 8) * 384 - 3, 256, j % 8 ? 6 : 12);
  return c;
}

const TO_NORMAL = `
float hgt(vec2 p) { return texture(art, p).b * 0.8 + 0.10 * fbm(p * 190.0, vec2(190.0), 3, 5u); }
void main() {
  vec3 a = texture(art, uv).rgb;
  // 年头：大片磨淡，细处一粒粒掉；金线凸出来，磨得更狠
  float rub = smoothstep(0.42, 0.74, fbm(uv * vec2(4.0, 4.0), vec2(4.0), 5, 11u));
  float chip = smoothstep(0.60, 0.70, fbm(uv * vec2(46.0), vec2(46.0), 4, 23u));
  float keep = (1.0 - 0.62 * rub) * (1.0 - 0.85 * chip * (0.35 + rub));
  if (uOut == 0) {
    // 断纹：老漆一丝一丝的细裂
    float n = fbm(uv * vec2(9.0, 26.0), vec2(9.0, 26.0), 4, 41u);
    float crack = (1.0 - smoothstep(0.0, 0.012, abs(n - 0.5))) * smoothstep(0.45, 0.7, fbm(uv * vec2(3.0), vec2(3.0), 3, 61u));
    // 洒金：极细的金屑
    float fleck = smoothstep(0.83, 0.9, noise(uv * vec2(240.0, 260.0), vec2(240.0, 260.0), 71u)) * smoothstep(0.35, 0.8, fbm(uv * vec2(5.0), vec2(5.0), 3, 81u));
    frag = vec4(clamp(a.r * keep + fleck * 0.35, 0.0, 1.0), a.g * (1.0 - 0.5 * chip), crack, 1.0);
  } else {
    vec2 e = 1.2 / uSize;
    vec2 d = vec2(hgt(uv + vec2(e.x, 0.0)) - hgt(uv - vec2(e.x, 0.0)), hgt(uv + vec2(0.0, e.y)) - hgt(uv - vec2(0.0, e.y)));
    float wave = fbm(uv * vec2(5.0), vec2(5.0), 2, 91u);
    frag = vec4(clamp(0.5 - d * 0.9, 0.0, 1.0), wave, 1.0);
  }
}`;

const VERT = `varying vec2 vUv; varying vec3 vW;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** 顺着反射方向走到一面设想的窗上，取那一点 */
const MIRROR = `
varying vec2 vUv; varying vec3 vW;
uniform sampler2D tWin; uniform vec3 uN, uX; uniform vec3 uWin; uniform vec2 uHalf;
vec4 windowIn(vec3 R, float soft) {
  float t = uWin.z / max(0.08, dot(R, uN));
  vec2 q = (vec2(dot(vW + R * t, uX), vW.y + R.y * t) - uWin.xy) / uHalf;
  vec2 e = smoothstep(vec2(1.0 + soft), vec2(1.0 - soft), abs(q));
  return vec4(texture2D(tWin, q * 0.5 + 0.5, soft * 9.0).rgb * e.x * e.y, exp(-dot(q, q) * 0.55));
}`;

export interface Screen8 {
  root: THREE.Group;
  /** glow：窗光多亮；warm：屋里的烛 0..1；wave：月光刚照醒它的那一下 0..1，front 是扫到哪儿 0..1；awake：醒过以后留的一档 */
  light(o: { glow?: number; warm?: number; wave?: number; front?: number; awake?: number }): void;
}

export function dressScreen(parent: THREE.Group, mats: Mats): Screen8 {
  const root = new THREE.Group();
  const src = painting();
  const bake = (out: number) => {
    const t = new THREE.CanvasTexture(forge(W, H, TO_NORMAL, out, { art: src }) ?? src);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const art = bake(0);
  const nor = bake(1);
  forgeDone();
  const win = new THREE.CanvasTexture(windowPicture());
  win.colorSpace = THREE.SRGBColorSpace;
  win.wrapS = win.wrapT = THREE.ClampToEdgeWrapping;
  const uL = { value: new THREE.Vector4(1, 0, 0, 0) };
  const uFront = { value: 0 };
  const back = SCREEN.n.clone().negate();
  const place = (m: THREE.Object3D, front: boolean, off: number) => {
    const side = front ? 1 : -1;
    m.position.copy(SCREEN.c).addScaledVector(SCREEN.n, off);
    m.rotation.y = Math.atan2(SCREEN.n.x * side, SCREEN.n.z * side);
    root.add(m);
  };
  const panel = (mat: THREE.ShaderMaterial, front: boolean, off: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), mat);
    place(m, front, off);
    m.userData.fx = true;
    m.raycast = () => {};
    return m;
  };

  // ---- 背面 ----
  panel(
    new THREE.ShaderMaterial({
      uniforms: {
        tArt: { value: art }, tNor: { value: nor }, tWin: { value: win }, uL, uFront,
        uN: { value: back }, uX: { value: SCREEN.r.clone().negate() },
        // 窗在反射里的位置：沿屏面横向、高、离屏多远（对着书斋机位调的）
        uWin: { value: new THREE.Vector3(-35, -4, 34) }, uHalf: { value: new THREE.Vector2(7.2, 10.5) },
      },
      vertexShader: VERT,
      fragmentShader: `${MIRROR}
uniform sampler2D tArt, tNor; uniform vec4 uL; uniform float uFront;
void main() {
  vec3 a = texture2D(tArt, vUv).rgb;
  vec3 nn = texture2D(tNor, vUv).rgb;
  vec2 d = (nn.rg - 0.5) * 2.0;
  vec3 V = normalize(cameraPosition - vW);
  float gold = a.r, shell = smoothstep(0.12, 0.4, a.g);
  // 推光漆极平，只有一点点波；堆起来的金才真有坡
  vec3 N = normalize(uN + uX * (d.x * 1.6 + (nn.b - 0.5) * 0.02) + vec3(0.0, 1.0, 0.0) * d.y * 1.6);
  vec3 R = reflect(-V, N);
  float fres = 0.045 + 0.955 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec4 w = windowIn(reflect(-V, normalize(uN + uX * (nn.b - 0.5) * 0.03)), 0.16);
  vec3 cool = vec3(0.34, 0.47, 0.78);
  // 漆：黑里透一点栗，照着窗
  vec3 c = vec3(0.0055, 0.0038, 0.0032) * (1.0 - 0.6 * a.b) + (w.rgb * 1.5 + cool * w.a * 0.10) * fres * uL.x * (1.0 - 0.35 * a.b);
  c += vec3(0.030, 0.013, 0.005) * fres * 6.0 * uL.y;
  // 金：照着整面窗的那一团亮，朝上的坡再亮一点；烛光里转暖
  float up = 0.5 + 0.5 * clamp(d.y * 4.0 + d.x * 2.0, -1.0, 1.0);
  float sheen = (0.13 + 0.42 * w.a) * uL.x * (0.6 + 0.8 * up) * (0.8 + 0.95 * uL.w);
  vec3 au = vec3(0.80, 0.52, 0.22);
  vec3 gc = au * (sheen * mix(vec3(1.0), cool * 1.9, 0.38) + vec3(1.0, 0.72, 0.42) * 0.20 * uL.y);
  // 醒：一道光从下往上扫过去
  float s = vUv.y * 0.8 + vUv.x * 0.2 - uFront * 1.3 + 0.1;
  float wave = uL.z * exp(-s * s * (s > 0.0 ? 160.0 : 9.0));
  gc += au * wave * 1.5;
  c = mix(c, gc, gold * gold * (3.0 - 2.0 * gold));
  // 螺钿：薄薄一片，颜色随着看的方向走
  float ph = a.g * 2.3 + dot(V, uX) * 2.6 + V.y * 1.7 + vUv.x * 1.3 + vUv.y * 0.9;
  vec3 ir = 0.55 + 0.45 * cos(6.2832 * (ph + vec3(0.0, 0.33, 0.62)));
  vec3 sc = mix(vec3(0.72, 0.78, 0.80), ir, 0.62) * ((0.05 + 0.24 * w.a) * uL.x * (1.0 + 0.5 * uL.w) + 0.10 * uL.y + wave * 0.7);
  c = mix(c, sc, shell * (1.0 - gold));
  // 下半截和两边落了灰，手擦不到的上沿也有一线
  float dust = smoothstep(0.30, 0.0, vUv.y) * 0.5 + 0.10;
  c += cool * dust * (0.4 + 0.6 * nn.b) * 0.010 * uL.x * (1.0 - gold);
  gl_FragColor = vec4(c, 1.0);
}`,
    }),
    false,
    -0.145,
  );

  // ---- 正面：叠在第七关的漆面和银片上，只加不盖 ----
  const border = { value: null as THREE.Texture | null };
  void loadChapterTexture('l7_screen').then((t) => (border.value = t));
  const mirror = panel(
    new THREE.ShaderMaterial({
      uniforms: {
        tWin: { value: win }, tEdge: border, uL,
        uN: { value: SCREEN.n }, uX: { value: SCREEN.r },
        uWin: { value: new THREE.Vector3(1.5, 3, 30) }, uHalf: { value: new THREE.Vector2(8.5, 13) },
      },
      vertexShader: VERT,
      fragmentShader: `${MIRROR}
uniform vec4 uL; uniform sampler2D tEdge;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(uN + uX * 0.0022 * sin(vUv.y * 9.0 + vUv.x * 4.0) + vec3(0.0, 0.0018 * sin(vUv.x * 11.0), 0.0));
  float fres = 0.05 + 0.95 * pow(1.0 - max(dot(uN, V), 0.0), 5.0);
  vec4 w = windowIn(reflect(-V, N), 0.09);
  vec3 c = w.rgb * fres * 1.35;
  vec3 e = texture2D(tEdge, vUv).rgb;
  float shell = smoothstep(0.35, 0.75, e.g);
  float ph = e.r * 1.6 + e.b * 1.1 + dot(V, uX) * 2.6 + vUv.x * 2.7 + vUv.y * 2.1;
  vec3 ir = 0.55 + 0.45 * cos(6.2832 * (ph + vec3(0.0, 0.33, 0.62)));
  c += shell * mix(vec3(0.62), ir, 0.42) * (0.05 + 0.12 * w.a) * (1.0 + 0.5 * uL.w);
  gl_FragColor = vec4(c * uL.x, 1.0);
}`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    true,
    0.03,
  );
  mirror.renderOrder = 2;

  // ---- 背面的铜活：四角包角、中间压边 ----
  const bits: THREE.BufferGeometry[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number) => bits.push(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.3).translate(x, y, z));
  const hw = SCREEN.w / 2, hh = SCREEN.h / 2;
  for (const sx of [-1, 1]) {
    add(0.07, SCREEN.h, 0.07, sx * (hw - 0.03), 0, 0.03);
    for (const sy of [-1, 1]) {
      add(1.15, 0.36, 0.05, sx * (hw - 0.2), sy * (hh + 0.17), 0.075);
      add(0.36, 1.15, 0.05, sx * (hw + 0.17), sy * (hh - 0.2), 0.076);
      for (const [x, y] of [[hw - 0.62, hh + 0.17], [hw + 0.17, hh + 0.17], [hw + 0.17, hh - 0.62]]) bits.push(new THREE.SphereGeometry(0.055, 10, 8).scale(1, 1, 0.6).translate(sx * x, sy * y, 0.105));
    }
  }
  for (const sy of [-1, 1]) add(SCREEN.w, 0.07, 0.07, 0, sy * (hh - 0.03), 0.03);
  const trim = new THREE.Mesh(mergeGeometries(bits.map((b) => (b.index ? b.toNonIndexed() : b)))!, mats.bronze);
  trim.raycast = () => {};
  place(trim, false, -0.14);

  parent.add(root);
  return {
    root,
    light(o) {
      const v = uL.value;
      if (o.glow !== undefined) v.x = o.glow;
      if (o.warm !== undefined) v.y = o.warm;
      if (o.wave !== undefined) v.z = o.wave;
      if (o.awake !== undefined) v.w = o.awake;
      if (o.front !== undefined) uFront.value = o.front;
    },
  };
}
