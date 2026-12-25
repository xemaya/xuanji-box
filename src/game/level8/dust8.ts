import * as THREE from 'three';

/**
 * 第八关的灰和醒（2026-12-22 画面）。这关叫《尘封》：前七关的器物都在，都落了灰。
 *
 * 不加灯、不加件：换关时把场上的材质统一补一段着色器，一处算四样东西——
 * - 灰：朝上的面积一层不匀的灰，发糙、不反光；手碰过的地方（WIPE）露出底色；匣子一直有人动，封匣以后才落灰；
 * - 勾边：四面窗透进来的冷光，擦着轮廓的那一圈。没照到月光的旧器物凭它认得出来；
 * - 醒：动过的那一处，从器物中心荡开一圈，金线亮一瞬、灰里泛一层银；过后这一处的勾边和底光比原来多留一档；
 * - 白的东西压一压：信纸、短笺在月光里不爆成一块白。
 * 着色器改动接在材质自己原有的改动后面，各关的文件一个字不用动。
 */

/** 会醒的几处：中心、多大。依次是浑仪、匣子、指南车、铜人、镜奁、水钟、钟架 */
const PLACES = [
  { at: [-19.5, 1.4, -2], r: 8.5 },
  { at: [0, 1.4, 0.4], r: 6.5 },
  { at: [-18.2, -1.4, 13.6], r: 7.5 },
  { at: [23, 2.4, 17], r: 9 },
  { at: [0, 1.2, 24], r: 10 },
  { at: [21.8, 1.6, -2], r: 8.5 },
  { at: [0, -3, -32], r: 13 },
] as const;
/** 漆屏背后那个铜人站在哪儿 */
const MAN = [23.9, 3.2, 18.2] as const;
/** 手碰过、露出底色的地方：中心和半径 */
const WIPE = [
  [0.6, 0.2, 2.6, 3.2],
  [3.7, 0, 2.2, 1.7],
  [20.9, 1.4, -0.6, 1.9],
  [24, 0.5, 18, 2.5],
  [-19.5, 0.2, 0.9, 1.7],
  [1.2, 0.4, 24.6, 1.6],
] as const;

const f8 = (v: number) => v.toFixed(3);
const v3 = ([x, y, z]: readonly [number, number, number]) => `vec3(${f8(x)}, ${f8(y)}, ${f8(z)})`;

/** 顶点里先算好：这一处窗光来多少、醒了几成。面再大也是缓缓变的，不必每个像素算一遍。位置都是定死的，直接写进代码，省得每样材质传一遍 */
const VERT_COMMON = `
uniform vec4 uWk8[${PLACES.length}];
varying vec4 vLt8;
uniform float uMn8;
varying float vMn8;
vec3 w8(vec3 P, vec3 N, vec3 at, vec3 c) {
  vec3 l = at - P;
  float k = inversesqrt(dot(l, l));
  return c * (max(0.0, dot(N, l) * k * 0.8 + 0.2) * min(1.6, 34.0 * k));
}`;
const VERT_BODY = `
{
  vec3 P8 = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix), N8 = normalize(transformedNormal) * mat3(viewMatrix);
  vLt8.rgb = w8(P8, N8, vec3(-43.0, 6.0, 0.0), vec3(0.58, 0.85, 1.55)) + w8(P8, N8, vec3(0.0, 6.0, 45.0), vec3(0.20, 0.27, 0.46)) + w8(P8, N8, vec3(45.0, 6.0, 0.0), vec3(0.24, 0.30, 0.50));
  float a8 = 0.0;
  vec3 q8;
${PLACES.map((q, i) => `  q8 = P8 - ${v3(q.at)}; a8 = max(a8, uWk8[${i}].x * clamp((${f8(q.r * q.r)} - dot(q8, q8)) * ${(1 / (q.r * q.r * 0.48)).toFixed(5)}, 0.0, 1.0));`).join('\n')}
  vLt8.a = a8;
  q8 = (P8 - ${v3(MAN)}) * vec3(1.0, 0.62, 1.0);
  vMn8 = uMn8 * clamp((7.0 - dot(q8, q8)) * 0.4, 0.0, 1.0);
}`;

const COMMON = `
uniform vec4 uWk8[${PLACES.length}];
uniform vec4 uDu8;
uniform vec3 uRm8;
varying vec4 vLt8;
varying float vMn8;
float d8 = 0.0;
float h8(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n8(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h8(i), h8(i + vec2(1, 0)), f.x), mix(h8(i + vec2(0, 1)), h8(i + vec2(1, 1)), f.x), f.y);
}`;

const BODY = `
{
  // 全在相机坐标里算，要世界位置的地方（灰、荡开的光）再换
  float up8 = dot(nonPerturbedNormal, viewMatrix[1].xyz);
  vec3 E8 = normalize(vViewPosition);
  float lum8 = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
  // 白纸、白蜡在月光里不爆（有颜色的不动）
  float pale8 = smoothstep(0.5, 0.2, 1.0 - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)) / max(lum8, 0.01));
  diffuseColor.rgb *= mix(1.0, min(1.0, 0.30 / max(lum8, 0.01)), 0.92 * pale8 * (1.0 - metalnessFactor));

  vec3 P8 = vec3(0.0);
  if (uDu8.w > 0.0 || up8 > 0.35) P8 = (-vViewPosition - viewMatrix[3].xyz) * mat3(viewMatrix);

  // 正醒着的那几秒，一圈光从器物中心荡开
  float wave8 = 0.0;
  if (uDu8.w > 0.0) {
    float r8, s8;
${PLACES.map((q, i) => `    if (uWk8[${i}].z > 0.0) { r8 = distance(P8, ${v3(q.at)}); s8 = r8 - uWk8[${i}].y; wave8 += (1.0 - smoothstep(${f8(q.r * 0.72)}, ${f8(q.r)}, r8)) * uWk8[${i}].z * exp(-s8 * s8 * (s8 > 0.0 ? 2.2 : 0.22)); }`).join('\n')}
  }

  // 灰
  if (up8 > 0.35) {
    // 大片的浓淡用两道弯过的正弦，细的才用噪声
    vec2 p = P8.xz;
    float n = 0.31 + 0.155 * (sin(p.x * 1.7 + 2.1 * sin(p.y * 1.1 + 0.7)) + sin(p.y * 1.5 + 1.9 * sin(p.x * 0.9 + 2.3))) + 0.38 * n8(p * 3.6);
    float g = smoothstep(mix(0.35, 0.72, metalnessFactor), 0.95, up8) * mix(0.16, 1.0, smoothstep(0.3, 0.74, n));
    float near = 9.0;
    vec3 q;
${WIPE.map(([x, y, z, r]) => `    q = (P8 - ${v3([x, y, z])}) * ${f8(1 / r)}; near = min(near, dot(q, q));`).join('\n')}
    float clean = smoothstep(1.0, 0.3, near + (n - 0.5) * 1.3);
    // 匣子：一直有人动，只在合匣以后落灰。连底座升起来的那一截也算
    vec3 b = abs(P8 - vec3(0.0, 2.75, 0.0));
    float box = step(b.x, 2.9) * step(b.z, 2.6) * step(b.y, 2.72);
    g *= mix(uDu8.x * (1.0 - 0.8 * clean), uDu8.y * mix(0.3, 1.0, n), box);
    d8 = clamp(g * mix(1.0, 0.4, metalnessFactor) * (1.0 - 0.45 * min(1.0, wave8)), 0.0, 1.0);
    vec3 grey = vec3(0.098, 0.088, 0.077) * (0.6 + 0.8 * n);
    diffuseColor.rgb = mix(diffuseColor.rgb, grey, d8 * 0.38);
    roughnessFactor = mix(roughnessFactor, 0.96, d8 * mix(0.9, 0.3, metalnessFactor));
    normal = normalize(mix(normal, nonPerturbedNormal, d8 * 0.6));
  }

  // 窗光擦过轮廓。大平面斜着看也会整片泛亮：只有真在转弯的地方（棱、圆身）才算轮廓；远得只剩一条线的不描，免得一闪一闪
  float fr8 = 1.0 - max(dot(normalize(mix(nonPerturbedNormal, normal, 0.25)), E8), 0.0);
  fr8 *= fr8 * fr8;
  float bend8 = dot(fwidth(nonPerturbedNormal), vec3(1.0));
  fr8 *= mix(0.2, 1.0, smoothstep(0.004, 0.05, bend8) * (1.0 - 0.85 * smoothstep(0.3, 0.9, bend8)));
  vec3 tint8 = diffuseColor.rgb / (1.0 + 2.5 * lum8);
  vec3 edge8 = mix(vec3(0.24) + 0.5 * tint8, tint8 * 2.6 + 0.06, smoothstep(0.1, 0.6, metalnessFactor));
  vec3 add8 = vLt8.rgb * ((fr8 * mix(uRm8.x, uRm8.y, vLt8.a) * edge8
    // 从地砖、案面上返回来的一点底光；灰朝着亮处泛一层绒
    + (tint8 + 0.02) * 0.13) * uDu8.z + d8 * fr8 * 0.10);
  // 醒过的地方多留一档（铜件按自己的颜色压深一层，不然发粉白），金线一直带一点光；醒的那一下金线亮一瞬，灰里泛一层银
  if (vLt8.a + wave8 > 0.003) {
    float gold8 = metalnessFactor * smoothstep(0.02, 0.22, diffuseColor.r - diffuseColor.b * 0.8);
    float glint8 = max(0.0, dot(normal, normalize(E8 + mat3(viewMatrix) * vec3(0.18, 0.92, 0.34))));
    glint8 *= glint8 * glint8; glint8 *= glint8 * glint8;
    add8 += uDu8.z * vLt8.a * (vec3(0.52, 0.64, 0.92) * tint8 * mix(vec3(1.0), diffuseColor.rgb * diffuseColor.rgb * 0.7, metalnessFactor) * uRm8.z * (0.22 + 0.78 * max(0.0, dot(normal, mat3(viewMatrix) * vec3(-0.36, 0.86, 0.36)))) + diffuseColor.rgb * gold8 * glint8 * 0.5);
    add8 += wave8 * (diffuseColor.rgb * gold8 * vec3(1.15, 1.0, 0.86) * (0.35 + 3.0 * glint8) + vec3(0.55, 0.68, 0.95) * (d8 * 0.16 + fr8 * 0.22));
  }
  // 屏风背后的铜人：窗外的月光从它身后打过来，描出一道冷边，远远望过去看得出那儿站着一个人
  if (vMn8 > 0.003) {
    float e8 = 1.0 - max(dot(nonPerturbedNormal, E8), 0.0);
    float s8 = max(0.0, 0.3 + 0.7 * dot(nonPerturbedNormal, mat3(viewMatrix) * vec3(0.58, 0.52, -0.62)));
    // 平躺着朝天的面（他脚下那圈座）不算边
    s8 *= 1.0 - smoothstep(0.55, 0.9, up8);
    add8 += vMn8 * vec3(0.30, 0.44, 0.80) * (e8 * e8 * s8 * 1.5 + 0.05 * s8) * uDu8.z;
  }
  totalEmissiveRadiance += add8;
}`;

export interface Dust8 {
  /** 把灰和勾边补到场上所有受光的材质上（换关时调一次） */
  cover(scene: THREE.Object3D): void;
  /** 第 i 处醒过来：一圈光从那儿荡开，过后多留一档 */
  wake(i: number): void;
  /** 第 i 处醒了几成 */
  level(i: number): number;
  /** 读档：醒过的直接摆成醒着 */
  awake(i: number): void;
  /** 刚醒的那一处：中心、多大、醒了几秒（飘灰用） */
  readonly rise: THREE.Vector4;
  age(): number;
  /** 烛点着了几成：冷光让一让 */
  warm(k: number): void;
  /** 匣子上落了几成灰 */
  seal(k: number): void;
  /** 屏风背后铜人的冷边几成 */
  man(k: number): void;
  tick(dt: number): void;
  /** 着色器里的几个量（调画面用） */
  readonly uni: Record<string, THREE.IUniform>;
}

export function buildDust8(): Dust8 {
  const wk = PLACES.map(() => new THREE.Vector4(0, 0, 0, 0));
  const uni = {
    /** x 醒了几成（留着不退）、y 那一圈荡到多远、z 多亮 */
    uWk8: { value: wk },
    /** x 满屋的灰、y 匣子上的灰、z 冷光几成（点了烛就让一让）、w 有没有哪一处正醒着 */
    uDu8: { value: new THREE.Vector4(0.78, 0.1, 1, 0) },
    /** x 没醒的勾边、y 醒了的勾边、z 醒了的底光 */
    uRm8: { value: new THREE.Vector3(1.35, 2.3, 2.2) },
    /** 铜人身上那道冷边几成（到它跟前就收掉大半） */
    uMn8: { value: 0 },
  };
  const done = new WeakSet<THREE.Material>();
  const since = PLACES.map(() => -1);
  const rise = new THREE.Vector4();
  let riseAge = 99;
  const patch = (m: THREE.MeshStandardMaterial) => {
    if (done.has(m) || !m.isMeshStandardMaterial || (m.transparent && (m.depthWrite || m.metalness < 0.85)) || m.userData.noDust) return;
    done.add(m);
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey.bind(m)();
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r);
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_COMMON}`).replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${COMMON}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${BODY}`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= 1.0 - d8;\n#endif');
    };
    m.customProgramCacheKey = () => `${key}|尘封`;
    m.needsUpdate = true;
  };
  return {
    uni,
    rise,
    age: () => riseAge,
    level: (i) => wk[i].x,
    cover(scene) {
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!(o as THREE.Mesh).isMesh || !m) return;
        for (const x of Array.isArray(m) ? m : [m]) patch(x as THREE.MeshStandardMaterial);
      });
    },
    wake(i) {
      const { at, r } = PLACES[i];
      since[i] = 0;
      rise.set(at[0], at[1], at[2], r);
      riseAge = 0;
    },
    awake(i) {
      wk[i].x = 1;
    },
    warm(k) {
      uni.uDu8.value.z = 1 - 0.6 * k;
    },
    seal(k) {
      uni.uDu8.value.y = 0.1 + 0.75 * k;
    },
    man(k) {
      uni.uMn8.value = k;
    },
    tick(dt) {
      riseAge += dt;
      uni.uDu8.value.w = since.some((s) => s >= 0) ? 1 : 0;
      since.forEach((s, i) => {
        if (s < 0) return;
        const a = (since[i] = s + dt);
        const w = wk[i];
        w.x = Math.max(w.x, THREE.MathUtils.smoothstep(a, 0.1, 1.6));
        // 一圈从中心荡开，1.5 秒走到边，亮得快、退得慢
        w.y = PLACES[i].r * Math.min(1.1, a / 1.5);
        w.z = Math.min(1, a / 0.15) * Math.exp(-Math.max(0, a - 0.3) * 1.35);
        if (a > 5) {
          w.z = 0;
          since[i] = -1;
        }
      });
    },
  };
}

// =====================================================================
//  光路和浮尘
// =====================================================================

/** 斜进来的一道月光：一片始终朝着镜头的板，里面一缕缕窗棂分开的光，灰在里头慢慢翻 */
export class Shaft {
  readonly mesh: THREE.Mesh;
  readonly uni = {
    uA: { value: new THREE.Vector3() },
    uDir: { value: new THREE.Vector3(0, 1, 0) },
    uR: { value: 1 },
    uLen: { value: 26 },
    uK: { value: 0 },
    uT: { value: 0 },
    uC: { value: new THREE.Color(0.55, 0.68, 0.95) },
    uFoot: { value: new THREE.Vector2(1, 0.16) },
  };
  /** taper：落点那头收到几成宽；foot：落点那头要走多长才亮足 */
  constructor(taper = 1, foot = 0.16) {
    this.uni.uFoot.value.set(taper, foot);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uni,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        vertexShader: `uniform vec3 uA, uDir; uniform float uR, uLen; uniform vec2 uFoot; varying vec3 vQ; varying float vF, vY;
void main() {
  vec3 w = uA + uDir * (position.y * uLen);
  vec3 e = cameraPosition - w;
  vec3 s = cross(uDir, normalize(e));
  // 顺着光看过去时板子立不住：收掉
  vF = smoothstep(0.12, 0.45, length(s)) * smoothstep(1.0, 6.0, length(e));
  float wide = mix(uFoot.x, 1.0, position.y);
  w += normalize(s) * position.x * uR * wide;
  vY = w.y;
  // 上宽下窄：横着的位置要连宽窄一起送过去再除，不然两片三角拼出一道斜边
  vQ = vec3(position.x * wide, position.y, wide);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
        fragmentShader: `uniform float uK, uT, uLen, uR; uniform vec2 uFoot; uniform vec3 uC; varying vec3 vQ; varying float vF, vY;
float h(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float x = vQ.x / vQ.z, y = vQ.y;
  float body = pow(max(0.0, 1.0 - x * x), 1.6);
  float rays = 0.5 + 0.7 * smoothstep(0.2, 0.85, n(vec2(x * 5.5 + 3.0, 1.0)));
  float eddy = 0.62 + 0.76 * n(vec2(x * 1.6 * uR * 0.4 + uT * 0.05, y * uLen * 0.28 - uT * 0.09)) * (0.6 + 0.8 * n(vec2(x * uR * 1.3 - uT * 0.07, y * uLen * 0.9 + uT * 0.05)));
  // 到了藻顶就没了，不能穿出去，也不能齐齐断在顶上
  float along = smoothstep(0.0, uFoot.y, y) * (1.0 - smoothstep(0.35, 1.0, y) * step(0.99, uFoot.x)) * (1.0 - smoothstep(11.0, 18.6, vY) * mix(0.75, 1.0, step(0.99, uFoot.x)));
  gl_FragColor = vec4(uC * (uK * vF * body * rays * eddy * along), 1.0);
}`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    this.mesh.raycast = () => {};
    this.mesh.userData.fx = true;
  }
  /** 落点、往光来的方向、半径、亮度 */
  aim(at: THREE.Vector3, dir: THREE.Vector3, r: number, k: number): void {
    this.uni.uA.value.copy(at);
    this.uni.uDir.value.copy(dir).normalize();
    this.uni.uR.value = r;
    this.uni.uK.value = k;
    this.mesh.visible = k > 0.002;
  }
}

const MOTES = 170;
const RISING = 80;
/** 浮尘：一多半在光路里打转，其余的在刚醒的那件器物上飘起来。位置全在顶点着色器里算 */
export class Motes {
  readonly points: THREE.Points;
  private uni: Record<string, THREE.IUniform>;
  constructor(shaft: Shaft, dust: Dust8, private pixel: () => number) {
    const seed = new Float32Array((MOTES + RISING) * 3);
    const kind = new Float32Array(MOTES + RISING);
    let a = 9301;
    const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < seed.length; i++) seed[i] = rnd();
    for (let i = MOTES; i < kind.length; i++) kind[i] = 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    this.uni = { ...shaft.uni, uB: { value: dust.rise }, uAge: { value: 99 }, uPx: { value: 1000 }, uM: { value: 0 } };
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uni,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexShader: `attribute float aKind; uniform vec3 uA, uDir; uniform vec4 uB; uniform float uR, uLen, uT, uAge, uPx, uM; varying float vK;
void main() {
  vec3 s = position, w;
  float t = uT * (0.6 + 0.8 * s.x);
  if (aKind < 0.5) {
    float y = fract(s.y - t * 0.006);
    float a = s.x * 6.2832 + t * 0.05, r = sqrt(s.z) * uR * 0.92;
    vec3 u = normalize(cross(uDir, vec3(0.02, 1.0, 0.01))), v = cross(uDir, u);
    w = uA + uDir * (y * uLen * 0.6 + 0.3) + (u * cos(a) + v * sin(a)) * r;
    w += vec3(sin(t * 0.31 + s.z * 40.0), 0.6 * sin(t * 0.23 + s.y * 50.0), cos(t * 0.27 + s.x * 60.0)) * 0.22;
    // 穿过窗棂的影子时暗下去
    float g = sin(dot(w, u) * 5.0) * sin(dot(w, v) * 5.0);
    vK = uM * smoothstep(-0.35, 0.5, g) * smoothstep(0.0, 0.06, y) * smoothstep(1.0, 0.6, y);
  } else {
    float a = s.x * 6.2832 + uAge * (0.25 + 0.5 * s.y), r = sqrt(s.z) * uB.w * 0.32;
    float up = (1.0 - exp(-uAge * 0.55)) * (1.0 + 3.2 * s.y);
    w = uB.xyz + vec3(cos(a) * (r + up * 0.25), -0.6 + up + 0.8 * s.x, sin(a) * (r + up * 0.25));
    vK = 0.42 * smoothstep(0.0, 0.7, uAge) * (1.0 - smoothstep(2.2 + s.y * 1.5, 5.0, uAge));
  }
  vec4 m = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * m;
  float px = uPx * (0.018 + 0.03 * s.z * s.z) / -m.z;
  // 比一个像素还小的，画大一点、淡一点，免得一闪一闪像噪点
  vK *= min(1.0, px * px / 4.0) * smoothstep(1.2, 3.5, -m.z);
  gl_PointSize = clamp(px, 2.0, 9.0) + 1.0;
}`,
        fragmentShader: `varying float vK; uniform vec3 uC;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(uC * vK * pow(max(0.0, 1.0 - d), 1.4), 1.0);
}`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 5;
    this.points.raycast = () => {};
    this.points.userData.fx = true;
  }
  tick(age: number, k: number): void {
    this.uni.uAge.value = age;
    this.uni.uM.value = k;
    this.uni.uPx.value = this.pixel();
    this.points.visible = k > 0.003 || age < 5;
  }
}
