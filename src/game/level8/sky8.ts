import * as THREE from 'three';
import type { Stage } from '../../engine/stage';
import { buildGuestStar } from '../guest';
import { offNail, type Chart } from './tian8';

/**
 * 藻顶上的两张星图：
 * - 钉：横竖木条和格心上本来就嵌着的小铜钉，照师父那张旧图排的，平时暗着；
 * - 光：透光镜打上去的光点，跟着镜托的环转。压在钉上，那颗钉就亮；全压上了，还剩一颗光点底下没有钉。
 *
 * 冷热：光点离自己那颗钉越近，钉越暖。错开同样的角度，靠中心的差得少，所以是从当中一圈圈往外暖出来的；
 * 光点从钉上扫过去，那颗钉亮一下，过一会儿才暗，转得再快也看得见刚才扫过了什么。
 */
export interface Dome8 {
  root: THREE.Group;
  /** 光点多亮，铺开到多远（离藻顶中心的半径） */
  set(k: number, front: number): void;
  /** 光点错开多少（弧度，绕藻顶中心，从上往下看逆时针为正）。0 = 全对上 */
  turn(a: number): void;
  /** 刚才这一转里，一齐压在光点底下的钉最多有几颗 */
  lit(): number;
  /** 对上以后依次亮定的钉：前 n 颗。order 里头 7 颗是北斗 */
  pin(n: number): void;
  readonly count: number;
  /** 多出来的那颗：warm 光点变大变暖，born 长出四道细芒 */
  guest(warm: number, born: number): void;
  readonly guestAt: THREE.Vector3;
  /** 连线、别的星淡到几成 */
  hush(k: number): void;
  update(t: number): void;
}

/** 藻顶多高；星图放大多少倍（赤道圈的半径 ≈ 1.33 倍这个数） */
export const DOME_Y = 19;
export const DOME_S = 8;
const COLD = new THREE.Color(0.66, 0.83, 1.12);
const WARM = new THREE.Color(1.0, 0.72, 0.4);

/** 一层永远朝着眼睛的小光点。往眼睛这边让一点，不被藻顶切掉 */
function glints(n: number, stage: Stage): { points: THREE.Points; at: Float32Array; size: Float32Array; tint: Float32Array; touch(): void } {
  const geo = new THREE.BufferGeometry();
  const at = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const tint = new Float32Array(n * 3);
  const A = { position: new THREE.BufferAttribute(at, 3), aSize: new THREE.BufferAttribute(size, 1), aTint: new THREE.BufferAttribute(tint, 3) };
  for (const [k, v] of Object.entries(A)) geo.setAttribute(k, v);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: 500 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute vec3 aTint;
      uniform float uPx;
      varying vec3 vTint;
      void main() {
        vTint = aTint;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        vec4 nearer = projectionMatrix * vec4(mv.xyz * (1.0 - 0.9 / length(mv.xyz)), 1.0);
        gl_Position.z = nearer.z / nearer.w * gl_Position.w;
        gl_PointSize = max(2.0, aSize * uPx / -mv.z);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vTint;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float core = smoothstep(0.3, 0.08, r);
        float halo = 0.2 * pow(max(0.0, 1.0 - r), 2.2);
        gl_FragColor = vec4(vTint * (core + halo), 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 7;
  points.onBeforeRender = (_r, _s, cam) => (mat.uniforms.uPx.value = stage.sceneHeight / 2 * (cam as THREE.PerspectiveCamera).projectionMatrix.elements[5]);
  return { points, at, size, tint, touch: () => Object.values(A).forEach((a) => (a.needsUpdate = true)) };
}

export function buildDome8(chart: Chart, stage: Stage): Dome8 {
  const root = new THREE.Group();
  root.position.y = DOME_Y;
  const S = DOME_S;
  const stars = chart.stars.filter((s) => !s.guest);
  const old = chart.stars.map((s) => stars.indexOf(s));
  const N = stars.length;
  const xz = stars.map((s): [number, number] => [s.x * S, s.z * S]);
  const reach = xz.map(([x, z]) => Math.hypot(x, z));
  /** 大小不一：钉有多大，光点就有多大，两张图才认得出是同一幅。挤在一处的几颗画小些，不然叠成一大团 */
  const big = stars.map((s, i) => {
    const r = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
    const room = Math.min(...xz.map(([x, z], j) => (j === i ? 9 : Math.hypot(x - xz[i][0], z - xz[i][1]))));
    return (s.name === '北斗' ? 1.3 : 0.7 + 0.4 * r) * Math.min(1, 0.4 + room / 0.45);
  });

  // ---------------------------------------------------------------- 铜钉
  const nailMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.74, 0.5, 0.24), metalness: 0.75, roughness: 0.38, emissive: new THREE.Color(0.5, 0.32, 0.13), emissiveIntensity: 0.2 });
  const nails = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI), nailMat, N);
  {
    const m = new THREE.Matrix4();
    xz.forEach(([x, z], i) => nails.setMatrixAt(i, m.makeScale(0.125 * big[i], 0.085 * big[i], 0.125 * big[i]).setPosition(x, 0, z)));
  }
  nails.frustumCulled = false;
  root.add(nails);
  /** 钉头上映出来的光 */
  const gleam = glints(N, stage);
  xz.forEach(([x, z], i) => {
    gleam.at.set([x, -0.12, z], i * 3);
    gleam.size[i] = 0.62 * big[i];
  });
  root.add(gleam.points);

  // ---------------------------------------------------------------- 光点：绕中心整个转
  const wheel = new THREE.Group();
  root.add(wheel);
  const dots = glints(N + 1, stage);
  xz.forEach(([x, z], i) => {
    dots.at.set([x, -0.06, z], i * 3);
    dots.size[i] = 0.95 * big[i];
  });
  const G: [number, number] = [chart.guest.x * S, chart.guest.z * S];
  const gr = Math.hypot(...G);
  dots.at.set([G[0], -0.06, G[1]], N * 3);
  dots.size[N] = 1.3;
  wheel.add(dots.points);
  const star = buildGuestStar(undefined, 0.85, 1.6);
  star.root.position.set(G[0], -0.1, G[1]);
  wheel.add(star.root);

  // ---------------------------------------------------------------- 旧图的连线：两头的钉都亮定了才浮出来
  const pairs = chart.links.map(([a, b]) => [old[a], old[b]]).filter(([a, b]) => a >= 0 && b >= 0);
  const lineGeo = new THREE.BufferGeometry();
  const lp = new Float32Array(pairs.length * 6);
  const lc = new Float32Array(pairs.length * 6);
  pairs.forEach(([a, b], j) => lp.set([xz[a][0], -0.05, xz[a][1], xz[b][0], -0.05, xz[b][1]], j * 6));
  lineGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  lines.frustumCulled = false;
  lines.renderOrder = 7;
  root.add(lines);

  // ---------------------------------------------------------------- 亮定的先后：北斗七颗打头，再从中心一圈圈往外
  const order = [...Array(N).keys()].sort((a, b) => {
    const [da, db] = [stars[a].name === '北斗', stars[b].name === '北斗'];
    return da !== db ? (da ? -1 : 1) : da ? a - b : reach[a] - reach[b];
  });
  const rank = new Array<number>(N);
  order.forEach((i, n) => (rank[i] = n));

  let k = 0;
  let front = 0;
  let ang = 0;
  let pinned = 0;
  let warm = 0;
  let born = 0;
  let quiet = 1;
  let hits = 0;
  let stale = true;
  const on = new Float32Array(N);
  /** 扫过去留下的亮：慢慢才暗 */
  const trail = new Float32Array(N);
  /** 离自己那颗光点有多近 */
  const heat = new Float32Array(N);
  let fading = false;
  /** 每颗钉是什么时候亮定的：刚亮那一下闪得最亮 */
  const since = new Float32Array(N).fill(-9);
  let now = 0;
  let fresh = -9;
  const c = new THREE.Color();
  /** 从 from 转到 ang：一度一度地扫过去，转得快也不漏；正好路过全对上的那一处，一定算上 */
  const near = (from = ang) => {
    const d = Math.atan2(Math.sin(ang - from), Math.cos(ang - from));
    const steps = Math.min(16, Math.max(1, Math.ceil(Math.abs(d) / 0.0175)));
    const at = Array.from({ length: steps }, (_, i) => from + (d * (i + 1)) / steps);
    const e = Math.atan2(Math.sin(from), Math.cos(from));
    if (e * (e + d) < 0 && Math.abs(d) < 1.5) at.push(0);
    hits = 0;
    for (const x of at) {
      let n = 0;
      offNail(xz, x).forEach((far, i) => {
        on[i] = Math.exp(-((far / 0.17) ** 2));
        trail[i] = Math.max(trail[i], on[i]);
        if (on[i] > 0.5) n++;
      });
      hits = Math.max(hits, n);
    }
    if (at.length > steps) offNail(xz, ang).forEach((far, i) => (on[i] = Math.exp(-((far / 0.17) ** 2))));
    const s = 2 * Math.abs(Math.sin(ang / 2));
    for (let i = 0; i < N; i++) heat[i] = Math.max(0, 1 - (s * reach[i]) / 4.2) ** 1.3;
    fading = true;
  };
  near();
  const paint = () => {
    stale = false;
    const show = k > 0.002;
    gleam.points.visible = dots.points.visible = show;
    lines.visible = show && pinned > 0;
    // 对上以后铜钉映着月光，暖色退下去，满顶只剩那一颗是暖的
    nailMat.emissiveIntensity = 0.2 * (1 - 0.85 * Math.min(1, pinned / N));
    nailMat.color.setRGB(0.74, 0.5, 0.24).lerp(c.setRGB(0.42, 0.5, 0.6), Math.min(1, pinned / N));
    if (!show) return;
    for (let i = 0; i < N; i++) {
      const a = k * THREE.MathUtils.smoothstep(front - reach[i], -1.5, 2.5);
      const fix = rank[i] < pinned ? 1 : 0;
      // 开始一颗颗亮定以后，还没轮到的先暗下去，轮到谁谁跳出来
      const flash = fix ? Math.exp(-(now - since[i]) / 0.2) : 0;
      c.copy(COLD).multiplyScalar(a * (fix ? 0.6 + flash : pinned ? 0.32 : 0.95) * quiet);
      dots.tint.set([c.r, c.g, c.b], i * 3);
      const b = a * quiet * (fix ? 1.5 + 2.4 * flash : (pinned ? 0.25 : 1.5) * Math.max(on[i], trail[i]));
      const h = fix ? 0 : a * quiet * (pinned ? 0.3 : 1.7) * heat[i];
      gleam.size[i] = (0.62 + 0.55 * (fix ? 0 : heat[i])) * big[i];
      gleam.tint.set([0.8 * b + 1.1 * h, 0.93 * b + 0.58 * h, 1.12 * b + 0.16 * h], i * 3);
    }
    const a = k * THREE.MathUtils.smoothstep(front - gr, -1.5, 2.5);
    // 多出来的那颗：一直比别的亮一点；别的都压在钉上了，它慢慢变暖、变大。细芒长出来以后让给那颗星
    c.copy(COLD).multiplyScalar(1.25).lerp(WARM, warm).multiplyScalar(a * (1 + 1.6 * warm) * (1 - Math.min(1, born)));
    dots.tint.set([c.r, c.g, c.b], N * 3);
    dots.size[N] = 1.3 + 1.3 * warm;
    pairs.forEach(([p, q], j) => {
      const b = rank[p] < pinned && rank[q] < pinned ? 0.34 * k * quiet : 0;
      for (const o of [0, 3]) lc.set([0.62 * b, 0.8 * b, b], j * 6 + o);
    });
    lineGeo.attributes.color.needsUpdate = true;
    gleam.touch();
    dots.touch();
  };
  return {
    root,
    count: N,
    guestAt: new THREE.Vector3(G[0], DOME_Y - 0.1, G[1]),
    set(k1, f1) {
      if (k1 === k && f1 === front) return;
      k = k1;
      front = f1;
      stale = true;
    },
    turn(a) {
      if (a === ang) return;
      const from = ang;
      ang = a;
      wheel.rotation.y = a;
      near(from);
      stale = true;
    },
    lit: () => hits,
    pin(n) {
      if (n === pinned) return;
      for (let r = pinned; r < n; r++) since[order[r]] = n - pinned > 40 ? -9 : now;
      if (n > pinned) fresh = now;
      pinned = n;
      stale = true;
    },
    guest(w, b) {
      if (w === warm && b === born) return;
      warm = w;
      born = b;
      stale = true;
    },
    hush(q) {
      if (q === quiet) return;
      quiet = q;
      stale = true;
    },
    update(t) {
      if (fading) {
        const f = Math.exp(-Math.min(0.1, Math.max(0, t - now)) / 0.5);
        fading = false;
        for (let i = 0; i < N; i++) {
          trail[i] = Math.max(on[i], trail[i] * f);
          if (trail[i] - on[i] > 0.01) fading = true;
        }
        stale = true;
      }
      now = t;
      if (t - fresh < 1.2) stale = true;
      if (stale) paint();
      star.set(k > 0.002 ? born * Math.min(1, k) : 0, t);
    },
  };
}
