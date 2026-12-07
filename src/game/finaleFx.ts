import * as THREE from 'three';
import { ease, tween, wait } from '../engine/tween';
import { JADE_NUBS, JADE_RI, JADE_RO } from './jade';

/**
 * 终章的光：天心射出的光柱、玉璧的光晕与光芒、璧影投在盘面上的透光斑、浮尘、成仪一刻的冲击环。
 * 全部是加色叠加，不产生阴影，开销很小。坐标系是匣顶面的局部系（+Z 朝天）。
 */

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform float uTime, uOpacity, uPow, uStreak, uFadeIn;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  void main() {
    // 越靠轮廓越淡：一根实心圆柱看上去就成了一团有体积的光
    float f = pow(abs(dot(normalize(vN), normalize(vV))), uPow);
    float y = vUv.y;
    // 端点处插值出来的 y 可能略大于 1：负数开方是 NaN，一个像素就能被泛光抹成一块黑
    float fade = smoothstep(0.0, uFadeIn, y) * pow(max(0.0, 1.0 - y), 1.5);
    // 绕轴取样用 cos/sin，接缝处才连得上
    float a = vUv.x * 6.2831853;
    vec3 p = vec3(cos(a) * 3.2, sin(a) * 3.2, y * 7.0 - uTime * 0.6);
    float s = noise(p) * 0.6 + noise(p * 2.7 + 9.0) * 0.4;
    float streak = mix(1.0, 0.25 + s * 1.5, uStreak);
    gl_FragColor = vec4(uColor, f * fade * streak * uOpacity);
  }
`;

export function beamMat(color: THREE.Color, pow: number, streak: number, fadeIn: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uPow: { value: pow }, uStreak: { value: streak }, uFadeIn: { value: fadeIn }, uColor: { value: color } },
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function canvas(n: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return [c, c.getContext('2d')!];
}

function softDot(): THREE.CanvasTexture {
  const [c, g] = canvas(128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.14)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return tex(c);
}

/** 放射状的光芒：长短粗细不一的细三角 */
function rayTex(seed: number, count: number): THREE.CanvasTexture {
  const N = 512;
  const [c, g] = canvas(N);
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  g.translate(N / 2, N / 2);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const len = (0.35 + rnd() * 0.65) * (N / 2);
    const w = 0.012 + rnd() * 0.05;
    const al = 0.1 + rnd() * 0.35;
    const gr = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
    // 圆心留空：几十道光芒在中心叠起来会糊成一团白，把玉璧盖掉
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.1, 'rgba(255,255,255,0)');
    gr.addColorStop(0.2, `rgba(255,255,255,${al})`);
    gr.addColorStop(0.45, `rgba(255,255,255,${al * 0.45})`);
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a - w) * len, Math.sin(a - w) * len);
    g.lineTo(Math.cos(a + w) * len, Math.sin(a + w) * len);
    g.closePath();
    g.fill();
  }
  return tex(c);
}

/** 四芒的星闪 */
function glintTex(): THREE.CanvasTexture {
  const N = 256;
  const [c, g] = canvas(N);
  g.globalCompositeOperation = 'lighter';
  for (const [sx, sy] of [
    [1, 0.035],
    [0.035, 1],
  ]) {
    g.save();
    g.translate(N / 2, N / 2);
    g.scale(sx, sy);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, N / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, N / 2, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  return tex(c);
}

/** 璧影：孔里漏下一团亮，璧身滤成一圈青，每粒乳丁聚出一个小亮点 */
function causticTex(): THREE.CanvasTexture {
  const N = 1024;
  const [c, g] = canvas(N);
  const U = N / 2 / 1.0; // 画布半宽 = 1 个单位
  g.translate(N / 2, N / 2);
  g.globalCompositeOperation = 'lighter';
  // 外晕
  let gr = g.createRadialGradient(0, 0, JADE_RO * U, 0, 0, U);
  gr.addColorStop(0, 'rgba(90,255,180,0.34)');
  gr.addColorStop(0.25, 'rgba(70,220,160,0.12)');
  gr.addColorStop(1, 'rgba(40,160,120,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, U, 0, Math.PI * 2);
  g.arc(0, 0, JADE_RO * U, 0, Math.PI * 2, true);
  g.fill();
  // 璧缘一道亮边
  g.strokeStyle = 'rgba(190,255,225,0.5)';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(0, 0, JADE_RO * U + 3, 0, Math.PI * 2);
  g.stroke();
  // 璧身：暗青
  g.fillStyle = 'rgba(30,120,80,0.2)';
  g.beginPath();
  g.arc(0, 0, JADE_RO * U, 0, Math.PI * 2);
  g.arc(0, 0, JADE_RI * U, 0, Math.PI * 2, true);
  g.fill();
  for (const n of JADE_NUBS) {
    const x = n.x * U;
    const y = n.y * U;
    const r = 0.017 * U;
    gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(200,255,228,0.75)');
    gr.addColorStop(1, 'rgba(120,255,190,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // 孔光
  gr = g.createRadialGradient(0, 0, 0, 0, 0, JADE_RI * U * 1.25);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.7, 'rgba(200,255,230,0.8)');
  gr.addColorStop(1, 'rgba(120,255,190,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, JADE_RI * U * 1.25, 0, Math.PI * 2);
  g.fill();
  return tex(c);
}

export interface FinaleFx {
  /** rise: 浑仪升起的进度 0..1；glow: 光的强度 0..1 */
  set(rise: number, glow: number): void;
  update(dt: number, t: number): void;
  /** 成仪一刻向四周荡开的光环 */
  burst(): void;
}

export function makeFinaleFx(face: THREE.Object3D, arm: THREE.Object3D, jadeZ: number): FinaleFx {
  const root = new THREE.Group();
  root.visible = false;
  face.add(root);

  // ---- 光柱：一根细而亮的芯 + 一圈向上散开的雾 ----
  const H = 16;
  const coreMat = beamMat(new THREE.Color(0.66, 1.0, 0.84).multiplyScalar(1.25), 1.6, 0.3, 0.02);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.085, H, 40, 24, true), coreMat);
  const hazeMat = beamMat(new THREE.Color(0.3, 1.0, 0.68).multiplyScalar(0.9), 2.6, 0.9, 0.14);
  const haze = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.34, H, 56, 32, true), hazeMat);
  for (const b of [core, haze]) {
    b.rotation.x = Math.PI / 2;
    b.position.z = H / 2 + 0.08;
    b.renderOrder = 5;
    root.add(b);
  }

  // ---- 盘面上的璧影 ----
  const causticMat = new THREE.MeshBasicMaterial({ map: causticTex(), color: new THREE.Color(0.75, 1.0, 0.88).multiplyScalar(1.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const caustic = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), causticMat);
  caustic.position.z = 0.04;
  caustic.renderOrder = 2;
  root.add(caustic);

  // ---- 玉璧处的光晕、光芒、星闪（跟着浑仪一起升）----
  const glowRoot = new THREE.Group();
  glowRoot.position.z = jadeZ;
  glowRoot.visible = false;
  arm.add(glowRoot);
  const sprite = (map: THREE.Texture, color: THREE.Color, scale: number) => {
    const m = new THREE.SpriteMaterial({ map, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const s = new THREE.Sprite(m);
    s.scale.setScalar(scale);
    s.renderOrder = 6;
    glowRoot.add(s);
    return s;
  };
  const halo = sprite(softDot(), new THREE.Color(0.4, 1.0, 0.7).multiplyScalar(0.9), 3.0);
  const raysA = sprite(rayTex(7, 34), new THREE.Color(0.62, 1.0, 0.82).multiplyScalar(1.3), 5.2);
  const raysB = sprite(rayTex(91, 22), new THREE.Color(0.85, 1.0, 0.92).multiplyScalar(1.3), 3.6);
  const glint = sprite(glintTex(), new THREE.Color(0.85, 1, 0.92), 2.0);

  // ---- 光柱里上升的浮尘 ----
  const MN = 150;
  const mpos = new Float32Array(MN * 3);
  const mseed = new Float32Array(MN * 4);
  for (let i = 0; i < MN; i++) {
    mseed[i * 4] = Math.random() * Math.PI * 2; // 相位
    mseed[i * 4 + 1] = 0.08 + Math.pow(Math.random(), 1.6) * 0.75; // 半径
    mseed[i * 4 + 2] = Math.random() * 9; // 高度
    mseed[i * 4 + 3] = 0.25 + Math.random() * 0.6; // 速度
  }
  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute('position', new THREE.BufferAttribute(mpos, 3));
  const moteMat = new THREE.PointsMaterial({ map: softDot(), color: new THREE.Color(0.7, 1.0, 0.85).multiplyScalar(1.5), size: 0.085, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const motes = new THREE.Points(mgeo, moteMat);
  motes.frustumCulled = false;
  motes.renderOrder = 6;
  root.add(motes);

  // ---- 冲击环 ----
  const waves: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  for (let i = 0; i < 2; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.0, 0.82).multiplyScalar(1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.955, 1, 128), mat);
    mesh.visible = false;
    mesh.renderOrder = 6;
    face.add(mesh);
    waves.push({ mesh, mat });
  }

  let glow = 0;
  let rise = 0;
  return {
    set(r: number, g: number) {
      rise = r;
      glow = g;
      const on = g > 0.01;
      root.visible = on;
      glowRoot.visible = on;
      coreMat.uniforms.uOpacity.value = g * 0.7;
      hazeMat.uniforms.uOpacity.value = g * 0.2;
      // 璧离盘面越高，投下的影越大越淡
      caustic.scale.setScalar(0.82 * (1 + r * 1.5));
      causticMat.opacity = g * (0.9 - 0.45 * r);
      moteMat.opacity = g * 0.85;
    },
    update(dt: number, t: number) {
      if (glow <= 0.01) return;
      coreMat.uniforms.uTime.value = t;
      hazeMat.uniforms.uTime.value = t * 0.7;
      const flick = 0.9 + Math.sin(t * 2.3) * 0.06 + Math.sin(t * 5.9) * 0.04;
      (halo.material as THREE.SpriteMaterial).opacity = glow * 0.2 * flick;
      (raysA.material as THREE.SpriteMaterial).opacity = glow * rise * 0.42 * (0.8 + Math.sin(t * 0.9) * 0.2);
      (raysB.material as THREE.SpriteMaterial).opacity = glow * rise * 0.34 * (0.8 + Math.sin(t * 1.4 + 2) * 0.2);
      (glint.material as THREE.SpriteMaterial).opacity = glow * (0.12 + rise * 0.16) * flick;
      (raysA.material as THREE.SpriteMaterial).rotation = t * 0.035;
      (raysB.material as THREE.SpriteMaterial).rotation = -t * 0.055;
      caustic.rotation.z = t * 0.12;
      const top = 3 + rise * 6;
      for (let i = 0; i < MN; i++) {
        let h = mseed[i * 4 + 2] + dt * mseed[i * 4 + 3];
        if (h > top) h = 0.1;
        mseed[i * 4 + 2] = h;
        const a = mseed[i * 4] + h * 0.55 + t * 0.1;
        const rr = mseed[i * 4 + 1] * (0.5 + h * 0.11);
        mpos[i * 3] = Math.cos(a) * rr;
        mpos[i * 3 + 1] = Math.sin(a) * rr;
        mpos[i * 3 + 2] = h;
      }
      (mgeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    },
    burst() {
      waves.forEach((w, i) => {
        w.mesh.position.z = arm.position.z + jadeZ;
        w.mesh.visible = true;
        void wait(i * 0.42).then(() =>
          tween(
            2.8,
            (k) => {
              w.mesh.scale.setScalar(0.4 + k * 13);
              w.mat.opacity = 0.75 * (1 - k) * (1 - k);
            },
            ease.out,
          ).then(() => {
            w.mesh.visible = false;
          }),
        );
      });
    },
  };
}
