import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { buildLens } from '../items';
import { chartOfSky, starmapCanvas } from '../level8/starmap';
import type { Sky } from '../sky';
import { box, canvasTex, disc, hitMat, lathe, shadowed, SUNLIT, variant } from '../mats';
import { lowSun } from '../study';
import { backdrop, brushes, deskProps, screenLeaves, screenOrnaments } from './decor5';
import { BAND, carveCanvas, flowerCanvas, K, specksCanvas } from './flower5';
import { DX, DY, L5_DESK, SCREEN, SEATS, SUN_SEAT, type Pic, type Trace } from './logic';
import { buildMasterMirror, MASTER_R } from './mirrors5';
import { envScale, useL5Tex } from './tex5';

/**
 * 第五关自己的一处位置：南窗下的镜案（WORLD「书斋里有什么」）。设计见 docs/levels/L5/DESIGN.md。
 *
 * 格点 → 世界：x 往东 0..7、y 往北 0..4，一格 1.5；世界 X = (3.5 − x) × 1.5（东是 −X），Z = 27 − y × 1.5（南是 +Z）。
 * 案面高 0，光在案面上方 BH 处平走（G3 定：2.4，玉璧的圆心也在这个高度）。照壁在格点 (0, 4)，玉面朝东。
 */
export const CELL = 1.5;
export const BH = 2.4;
export const gx = (x: number) => (3.5 - x) * CELL;
export const gz = (y: number) => 27 - y * CELL;
export const gw = (x: number, y: number, h = BH) => new THREE.Vector3(gx(x), h, gz(y));
/** 格点方向 → 世界方向（水平） */
export const wdir = (dx: number, dy: number) => new THREE.Vector3(-dx, 0, -dy).normalize();

/** 镜案四边（世界坐标）。北边比 G1 落位表多出一截：照壁比最北一排格点到案边的距离宽 */
export const EDGE = { w: 6.35, e: -6.35, n: 18.4, s: 28.15 };
/** 照壁的局部原点（玉面在它前面 0.09）；玉璧圆心 (SCREEN_X + JADE_FACE, BH, ZC) */
export const SCREEN_X = gx(SCREEN.x) - 0.2;
export const ZC = gz(SCREEN.y);
/** 玉璧半径、璧孔半径 */
export const JADE_R = K * 11 + 0.36;
const JADE_HOLE = 0.2;
/** 玉面、屏门小圆玉的面（照壁局部 x，朝东是 −x） */
export const JADE_FACE = -0.09;
const DOOR_FACE = -0.382;
/** 屏门小圆玉 */
const DOOR_JADE_R = K * 3 + 0.12;
/** 太阳：正午、冬至前后，日高三十来度，从南窗（+Z）落在窗下铜座上 */
const SUN_POS = new THREE.Vector3(gx(3) + 3, BH + 13, gz(0) + 22);

export interface Seat5 {
  /** 转台（随朝向转的那一层）和上面的镜托；镜子挂在 holder 上 */
  turn: THREE.Group;
  holder: THREE.Group;
  /** 点区：整座（兜底）、转台底座（拧） */
  hit: THREE.Mesh;
  base: THREE.Mesh;
  pos: THREE.Vector3;
}

export interface Station5 {
  root: THREE.Group;
  seats: Seat5[];
  /** 三面镜子的模型（透光镜、铜镜、昭明镜），挂到哪个座上由关卡摆 */
  lens: THREE.Group;
  tong: THREE.Group;
  zhao: THREE.Group;
  drawerMirror: THREE.Group;
  note: THREE.Mesh;
  /** 点区：整架照壁（近观）、抽屉里的昭明镜 */
  screenZone: THREE.Mesh;
  drawerHit: THREE.Mesh;
  /** 点区：照壁正面一整片（近观里点门、点玉，各回一句话；兜底，不挡别的） */
  faceHit: THREE.Mesh;
  /** 这条射线落在照壁正面的哪一样上：yu 屏门心的小圆玉、men 屏门、ti 没退出来的抽屉、bi 玉璧 */
  faceAt(ray: THREE.Ray): 'yu' | 'men' | 'ti' | 'bi' | null;
  /** 案上点得着的陈设：写了几行的纸、一摞书 */
  props: { paper: THREE.Object3D; books: THREE.Object3D };
  /** 一个座上的镜子朝 f 时转台的转角和镜子的俯仰 */
  pose(seat: number, f: number): { yaw: number; tilt: number };
  /** 把一面镜子摆上座（不带动画） */
  aim(seat: number, f: number, o: THREE.Object3D): void;
  /** 照这一束光画光柱、花、镜上的亮点 */
  showLight(r: Trace | null): void;
  /** 照壁两圈（和屏门小圈）的亮：0..1 */
  ringGlow(key: 'door' | Pic, v: number): void;
  /** 细点：0..1 */
  specks(v: number): void;
  /** 合璧那一刻璧心最亮：0..1 */
  peak(v: number): void;
  setDoors(k: number): void;
  setDrawer(k: number): void;
  /** 玉璧转半格（0..1）、璧孔里那一条退出来（0..1） */
  jadeTurn(k: number): void;
  /** 玉璧转开以后花淡下去（0..1） */
  dim(k: number): void;
  noteOut(k: number): void;
  /** 结局：两朵花分开（0..1）；光柱从末段往前一段段熄（0..1） */
  part(k: number): void;
  segFade(k: number): void;
  /** 刚放上镜台的那面镜子，镜缘亮一亮 */
  rimFlash(o: THREE.Object3D): void;
  /** 某个座闪一下（第三档提示） */
  flashSeat(i: number): void;
  /** 照壁近观淡掉的镜台：座上的光点（镜上亮点、空托亮点、镜背亮斑）一起关（G5 评审：淡出以后玉面上留一个小白点） */
  muteSeats(seats: ReadonlySet<number>): void;
  setOn(k: number): void;
  /** 0 午正 → 1 日影过午（光斑往东挪开） */
  setHour(t: number): void;
  update(dt: number, t: number): void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * 轴朝上的回转体。双面材质直接用（紫檀：贴图是后到的，不能像 mats 的 lathe 那样先克隆一份——克隆的那份等不到贴图，发白）；
 * 别的走 mats 的 lathe（它克隆成双面，轴朝 +Z，这里转回朝上）。
 */
function latheY(points: [number, number][], mat: THREE.Material, seg = 48): THREE.Mesh {
  if (mat.side === THREE.DoubleSide) return shadowed(new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat));
  const m = lathe(points, mat, seg);
  m.rotation.x = -Math.PI / 2;
  return m;
}

/**
 * 光柱的材质：加色。芯亮、边软，光里有慢慢流动的明暗（浮尘），不是一根匀实的白棍；
 * 离镜头很近的那一截自己淡掉（照壁近观里横在眼前的那段，原来糊住半张画）。
 */
const beamTime = { value: 0 };
function beamMaterial(color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: color }, opacity: { value: 0 }, uT: beamTime },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vW; varying vec3 vA;
      void main(){ vUv = uv; vA = mat3(modelViewMatrix) * vec3(0.0, 1.0, 0.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 color; uniform float opacity; uniform float uT; varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying vec3 vW; varying vec3 vA;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        // 去掉顺着光柱的那一份视线：斜着看、顺着看，芯都一样亮
        vec3 ax = normalize(vA); vec3 v = vV - ax * dot(vV, ax);
        float f = abs(dot(normalize(vN), normalize(v)));
        float body = 0.5 * f * f * f + 0.42 * pow(f, 8.0);
        float ends = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
        float dust = 0.5 + 0.55 * n(vW * 1.5 + vec3(uT * 0.10, uT * 0.05, -uT * 0.07)) + 0.4 * n(vW * 5.0 + vec3(-uT * 0.12, uT * 0.16, uT * 0.05));
        float a = opacity * body * dust * ends * smoothstep(5.0, 11.0, length(vV));
        gl_FragColor = vec4(color * a, a); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

/** 光里浮着的尘：每粒挂在光路的某一段上（位置由 showLight 填），在顶点里慢慢飘 */
const MOTES = 220;
function moteCloud(): { points: THREE.Points; place(segs: { a: THREE.Vector3; b: THREE.Vector3; r0: number; r1: number; w: number }[]): void } {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MOTES * 3);
  const amp = new Float32Array(MOTES);
  const ph = new Float32Array(MOTES);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const dice = Array.from({ length: MOTES }, () => [rnd(), rnd(), rnd(), rnd()]);
  dice.forEach((d, i) => (ph[i] = d[3] * 100));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('amp', new THREE.BufferAttribute(amp, 1));
  geo.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uT: beamTime },
    vertexShader: `attribute float amp; attribute float ph; uniform float uT; varying float vA;
      void main(){ vec3 p = position + 0.09 * vec3(sin(uT * 0.31 + ph), sin(uT * 0.23 + ph * 1.7), cos(uT * 0.27 + ph * 2.3));
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = -mv.z; vA = amp * (0.55 + 0.45 * sin(uT * 1.1 + ph * 3.1)) * smoothstep(3.0, 7.0, d);
        gl_PointSize = clamp((14.0 + 16.0 * fract(ph * 0.37)) / d * projectionMatrix[1][1], 1.2, 5.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = vA * smoothstep(1.0, 0.1, r); gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a, a); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 7;
  const X = new THREE.Vector3();
  const Y = new THREE.Vector3();
  const D = new THREE.Vector3();
  return {
    points,
    place(segs) {
      const total = segs.reduce((n, s) => n + s.a.distanceTo(s.b), 0);
      points.visible = total > 0.01;
      if (!points.visible) return;
      let i = 0;
      segs.forEach((s, k) => {
        const n = k === segs.length - 1 ? MOTES - i : Math.round((MOTES * s.a.distanceTo(s.b)) / total);
        D.copy(s.b).sub(s.a).normalize();
        X.set(-D.z, 0, D.x);
        if (X.lengthSq() < 1e-4) X.set(1, 0, 0);
        X.normalize();
        Y.crossVectors(D, X);
        for (let j = 0; j < n && i < MOTES; j++, i++) {
          const [t, q, ang] = dice[i];
          const rad = (s.r0 + (s.r1 - s.r0) * t) * Math.sqrt(q) * 0.92;
          const p = s.a.clone().lerp(s.b, t).addScaledVector(X, Math.cos(ang * 6.283) * rad).addScaledVector(Y, Math.sin(ang * 6.283) * rad);
          p.toArray(pos, i * 3);
          amp[i] = s.w;
        }
      });
      for (; i < MOTES; i++) amp[i] = 0;
      geo.attributes.position.needsUpdate = geo.attributes.amp.needsUpdate = true;
    },
  };
}

/**
 * 花的材质：加色；只画半径 rMin..rMax（世界长度）那一环——落在玉璧上的一份只画璧面以内，
 * 溢出璧沿的那一圈另用一份画在后面的漆屏心上（照实：太大的花溢出璧沿、落到屏框上）。
 */
function flowerMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, opacity: { value: 0 }, color: { value: new THREE.Color(1, 0.94, 0.86) }, uHalf: { value: 1 }, rMin: { value: 0 }, rMax: { value: 1e6 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float opacity; uniform vec3 color; uniform float uHalf; uniform float rMin; uniform float rMax; varying vec2 vUv;
      void main(){ float r = length(vUv - 0.5) * 2.0 * uHalf; if (r < rMin || r > rMax) discard;
        vec4 t = texture2D(map, vUv); float a = t.a * opacity; gl_FragColor = vec4(color * t.rgb * a, a); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
}

/** 小光点（镜上的亮、镜背上停住的光斑） */
function glowSprite(size: number, color = 0xfff0d0): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  s.scale.setScalar(size);
  s.renderOrder = 8;
  return s;
}

/** 窗光的半张角：盖得住案面，也盖得住案西边那片地 */
const WIN_A = 0.5;
/**
 * 南窗的影子。正中那一块照旧落在案南边（位置、粗细都没动：镜花落不到那里）；
 * 往下的窗格照着案外的方砖地。中间隔一道宽横档：案上那一截和北屏的上半截仍在暗里，花才看得清。
 */
function windowCookie(from: THREE.Vector3, to: THREE.Vector3): THREE.Texture {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  // 真窗（南墙 z = 45，宽 11.5，窗台 −2.5）投到这盏灯的画面里
  const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(WIN_A * 2), 1, 1, 100);
  cam.position.copy(from);
  cam.lookAt(to);
  cam.updateMatrixWorld();
  const at = (x: number, y: number): [number, number] => {
    const v = new THREE.Vector3(x, y, 45).project(cam);
    return [((v.x + 1) / 2) * N, ((1 - v.y) / 2) * N];
  };
  const quad = (x0: number, x1: number, y0: number, y1: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) g.lineTo(...at(x, y));
    g.fill();
  };
  g.save();
  g.beginPath();
  g.rect(0, N * 0.665, N, N);
  g.clip();
  quad(-5.75, 5.75, -2.5, 15, '#fff');
  for (let i = 0; i <= 10; i++) quad(-5.75 + i * 1.15 - (i % 5 ? 0.1 : 0.24), -5.75 + i * 1.15 + (i % 5 ? 0.1 : 0.24), -2.5, 15, '#000');
  for (let y = -2.5; y < 15; y += 2.9) quad(-5.75, 5.75, y - 0.12, y + 0.12, '#000');
  g.restore();
  // 正中：原来半张角 0.21 的那一张，按张角缩进来
  const k = Math.tan(0.21) / Math.tan(WIN_A);
  g.save();
  g.translate((N * (1 - k)) / 2, (N * (1 - k)) / 2);
  g.scale((N * k) / 256, (N * k) / 256);
  g.fillStyle = '#fff';
  g.fillRect(20, 30, 216, 196);
  g.fillStyle = '#000';
  for (let i = 1; i <= 6; i++) g.fillRect(20 + i * 30.8 - 3, 28, 6, 200);
  g.fillRect(20, 98, 216, 7);
  g.fillRect(20, 162, 216, 7);
  g.restore();
  const out = document.createElement('canvas');
  out.width = out.height = N;
  const b = out.getContext('2d')!;
  b.filter = 'blur(4px)';
  b.drawImage(c, 0, 0);
  return canvasTex(out);
}

export function buildStation5(ctx: Ctx, starSky?: Pick<Sky, 'pole' | 'figures' | 'guest'>): Station5 {
  const { stage, mats } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  stage.scene.add(root);

  // =====================================================================
  //  镜案：紫檀，案面 12.7 × 9.75，四足、牙板、冰盘沿；案面高 0
  // =====================================================================
  // 紫檀用全作共用的那一份：原来自己的案面贴图太红，日光一照像漆
  const zitan = variant(mats.woodDark, { color: SUNLIT, clearcoat: 0.3, clearcoatRoughness: 0.45 });
  const noteMats = {
    paper: (() => {
      const m = (mats.paper as THREE.MeshStandardMaterial).clone();
      m.color.set(0xe6d6b0);
      m.side = THREE.DoubleSide;
      return m;
    })(),
    wood: new THREE.MeshLambertMaterial({ color: 0x2a1c14 }),
    cord: new THREE.MeshLambertMaterial({ color: 0x7a1a10 }),
  };
  const zitanEdge = variant(mats.woodDark, { color: SUNLIT, clearcoat: 0.25, clearcoatRoughness: 0.5, side: THREE.DoubleSide });
  const W = EDGE.w - EDGE.e;
  const D = EDGE.s - EDGE.n;
  const CZ = (EDGE.s + EDGE.n) / 2;
  const top = box(W, 0.42, D, zitan, 0.05);
  top.position.set(0, -0.21, CZ);
  top.castShadow = false;
  root.add(top);
  for (const [w, d, x, z] of [
    [W + 0.06, 0.16, 0, EDGE.s],
    [W + 0.06, 0.16, 0, EDGE.n],
    [0.16, D, EDGE.w, CZ],
    [0.16, D, EDGE.e, CZ],
  ] as const) {
    const m = box(w, 0.14, d, zitanEdge, 0.04);
    m.position.set(x, -0.5, z);
    root.add(m);
  }
  for (const [x, z] of [
    [EDGE.w - 0.45, EDGE.s - 0.45],
    [EDGE.w - 0.45, EDGE.n + 0.45],
    [EDGE.e + 0.45, EDGE.s - 0.45],
    [EDGE.e + 0.45, EDGE.n + 0.45],
  ]) {
    const leg = box(0.5, 8.6, 0.5, zitanEdge, 0.06);
    leg.position.set(x, -0.42 - 4.3, z);
    root.add(leg);
  }
  for (const [w, d, x, z] of [
    [W - 1, 0.1, 0, EDGE.s - 0.42],
    [W - 1, 0.1, 0, EDGE.n + 0.42],
    [0.1, D - 1, EDGE.w - 0.42, CZ],
    [0.1, D - 1, EDGE.e + 0.42, CZ],
  ] as const) {
    const apron = box(w, 0.9, d, zitanEdge, 0.03);
    apron.position.set(x, -0.95, z);
    root.add(apron);
  }
  // 案上照常摆着的东西（不在光路上、在格点之外）：书、砚、写了几行的纸、香炉，东北角一只笔筒（decor5.ts）
  let props: Station5['props'];
  {
    props = deskProps(root, mats, zitanEdge);
    const tube = latheY(
      [
        [0, 0],
        [0.42, 0],
        [0.44, 0.08],
        [0.4, 1.3],
        [0.43, 1.4],
        [0.36, 1.4],
        [0.36, 0.1],
        [0, 0.1],
      ],
      zitanEdge,
      28,
    );
    tube.position.set(-5.6, 0, 19.4);
    root.add(tube);
    brushes(root, tube.position, 1.4);
  }

  // =====================================================================
  //  围屏：北、东、西三面矮屏，黑漆断纹，细的紫檀框。东面那扇在镜头这边，做矮一截
  // =====================================================================
  // 黑漆：压暗、清漆层收一点（G3 美术评审 r1：原来那样读成烟色亚克力）
  const lacquer = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.72, 0.56, 0.45), roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3 });
  useL5Tex(lacquer, 'l5_ping', { repeat: [1, 1] });
  const screenPanel = (len: number, h: number, along: 'x' | 'z', face: 1 | -1) => {
    const g = new THREE.Group();
    const t = 0.1;
    const panel = box(along === 'x' ? len : t, h, along === 'x' ? t : len, lacquer, 0.02);
    panel.position.y = h / 2 + 0.12;
    g.add(panel);
    const rail = box(along === 'x' ? len + 0.12 : 0.16, 0.12, along === 'x' ? 0.16 : len + 0.12, zitanEdge, 0.03);
    rail.position.y = h + 0.18;
    g.add(rail);
    const foot = rail.clone();
    foot.position.y = 0.06;
    g.add(foot);
    for (const s of [-1, 1]) {
      const post = box(0.16, h + 0.3, 0.16, zitanEdge, 0.03);
      post.position.set(along === 'x' ? (s * (len + 0.04)) / 2 : 0, (h + 0.3) / 2, along === 'x' ? 0 : (s * (len + 0.04)) / 2);
      g.add(post);
    }
    // 分扇、扇心一圈错金细边：远景看得出是屏风，不是素板（G3 美术评审 r2）
    screenLeaves(g, mats, zitanEdge, len, h, along, face);
    return shadowed(g);
  };
  const NORTH_END = SCREEN_X - 1.05;
  const north = screenPanel(NORTH_END - EDGE.e, 3.4, 'x', 1);
  north.position.set((EDGE.e + NORTH_END) / 2, 0, EDGE.n + 0.08);
  const east = screenPanel(D - 0.4, 1.6, 'z', 1);
  east.position.set(EDGE.e + 0.08, 0, CZ);
  const WEST_FROM = ZC + 2.6;
  const west = screenPanel(EDGE.s - 0.2 - WEST_FROM, 3.4, 'z', -1);
  west.position.set(EDGE.w - 0.08, 0, (EDGE.s - 0.2 + WEST_FROM) / 2);
  root.add(north, east, west);
  // 照壁后面一架落地的高围屏：挡住远处的墙（交互机位上沿原来露出一角浅色的墙），远景有个底
  backdrop(root, mats, zitanEdge, lacquer, EDGE.w + 2.2, EDGE.n - 4, EDGE.s + 2);

  // =====================================================================
  //  照壁：座屏，屏心一块青白玉璧（两圈阴刻），屏门两扇掩着；屏座南半边一只抽屉
  // =====================================================================
  const zb = new THREE.Group();
  zb.position.set(SCREEN_X, 0, ZC);
  root.add(zb);
  const SW = 4.5;
  const SH = 5.1;
  // 屏座：一道厚底座、两头抱鼓墩
  const plinth = box(1.4, 0.5, SW + 0.3, zitanEdge, 0.05);
  plinth.position.set(0.15, 0.25, 0);
  zb.add(plinth);
  for (const s of [-1, 1]) {
    const dun = latheY(
      [
        [0, 0],
        [0.5, 0],
        [0.55, 0.1],
        [0.5, 0.32],
        [0.38, 0.5],
        [0, 0.53],
      ],
      zitanEdge,
      24,
    );
    dun.scale.set(1.3, 1, 0.55);
    dun.position.set(0.15, 0, (s * (SW + 0.55)) / 2);
    zb.add(dun);
  }
  // 屏框：立柱带铜帽，上下横枨；屏心黑漆
  for (const s of [-1, 1]) {
    const post = box(0.24, SH, 0.24, zitanEdge, 0.04);
    post.position.set(0.15, SH / 2 + 0.3, (s * SW) / 2);
    zb.add(post);
    const cap = latheY(
      [
        [0, 0],
        [0.16, 0],
        [0.18, 0.08],
        [0.1, 0.22],
        [0.04, 0.32],
        [0, 0.34],
      ],
      mats.bronze,
      20,
    );
    cap.position.set(0.15, SH + 0.3, (s * SW) / 2);
    zb.add(cap);
  }
  for (const y of [0.62, SH + 0.24]) {
    const rail = box(0.26, 0.24, SW + 0.2, zitanEdge, 0.04);
    rail.position.set(0.15, y, 0);
    zb.add(rail);
  }
  // 屏帽、错金线、角牙、站牙（G3 美术评审 r2：照壁是素板）
  screenOrnaments(zb, mats, zitanEdge, SW, SH);
  // 屏心的漆面（花溢出璧沿时落在这里）
  const FIELD_X = 0.18;
  const field = box(0.08, SH - 0.62, SW - 0.2, lacquer, 0.01);
  field.position.set(FIELD_X + 0.04, (SH - 0.62) / 2 + 0.74, 0);
  zb.add(field);
  // 玉璧：青白玉；乳丁照第一关玉璧的排法（一圈圈错半格），只排在璧缘
  // 再压一档（G3 美术评审 r3：受光的玉面还是一大片浅色；复核要近观玉面明度 0.35–0.4）
  // 玉面近观中位亮度压到 0.38（G4 目标 0.35–0.4；原来 0.49）：底色七成、sheen 和清漆层减半（sheen 在斜看时给整面蒙一层亮）
  const jadeMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.14, 0.196, 0.161), roughness: 0.42, clearcoat: 0.2, clearcoatRoughness: 0.32, sheen: 0.1, sheenColor: new THREE.Color(0.7, 0.85, 0.75) });
  useL5Tex(jadeMat, 'l5_bi', { repeat: [0.8, 0.8], bump: 0.003 });
  const jadeSpin = new THREE.Group();
  jadeSpin.position.set(0, BH, 0);
  jadeSpin.rotation.y = -Math.PI / 2; // 局部 +z 朝东（世界 −X）
  zb.add(jadeSpin);
  const jade = new THREE.Group();
  jadeSpin.add(jade);
  {
    const s = new THREE.Shape();
    s.absarc(0, 0, JADE_R, 0, Math.PI * 2, false);
    const h = new THREE.Path();
    h.absarc(0, 0, JADE_HOLE, 0, Math.PI * 2, true);
    s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 96 });
    g.translate(0, 0, -0.06);
    const uv = g.attributes.uv;
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / (JADE_R * 2) + 0.5, p.getY(k) / (JADE_R * 2) + 0.5);
    const m = new THREE.Mesh(g, jadeMat);
    m.castShadow = true;
    m.receiveShadow = true;
    jade.add(m);
    const nubGeo = new THREE.SphereGeometry(0.04, 10, 8);
    const nubs: THREE.Vector3[] = [];
    // 乳丁只留璧缘一圈：里面让给两圈刻纹（2026-12-22 小改）
    const rows = [JADE_R - 0.055];
    rows.forEach((r, j) => {
      const n = Math.round((2 * Math.PI * r) / 0.15);
      for (let i = 0; i < n; i++) {
        const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2;
        nubs.push(V(Math.cos(a) * r, Math.sin(a) * r, 0.09));
      }
    });
    const inst = new THREE.InstancedMesh(nubGeo, jadeMat, nubs.length);
    const mm = new THREE.Matrix4();
    nubs.forEach((v, i) => inst.setMatrixAt(i, mm.compose(v, new THREE.Quaternion(), V(1, 1, 0.45))));
    inst.castShadow = true;
    jade.add(inst);
  }
  const carveRings = [
    { pic: '日' as Pic, r: K * 11 },
    { pic: '月' as Pic, r: K * 5 },
  ];
  const carve = new THREE.Mesh(
    new THREE.PlaneGeometry(JADE_R * 2, JADE_R * 2),
    new THREE.MeshStandardMaterial({ map: canvasTex(carveCanvas(carveRings, JADE_R, false)), transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  carve.position.z = -JADE_FACE + 0.004;
  jade.add(carve);
  const glowMat = (rings: { pic: Pic; r: number }[], half: number) =>
    new THREE.MeshBasicMaterial({ map: canvasTex(carveCanvas(rings, half, true)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -6 });
  const glowSun = new THREE.Mesh(new THREE.PlaneGeometry(JADE_R * 2, JADE_R * 2), glowMat(carveRings.slice(0, 1), JADE_R));
  const glowMoon = new THREE.Mesh(new THREE.PlaneGeometry(JADE_R * 2, JADE_R * 2), glowMat(carveRings.slice(1), JADE_R));
  glowSun.position.z = glowMoon.position.z = -JADE_FACE + 0.008;
  glowSun.renderOrder = glowMoon.renderOrder = 12;
  jade.add(glowSun, glowMoon);
  // 璧孔里那一条（合璧以后转半格退出来）：卷起来的一小条纸
  // 一小卷：泛黄的纸卷、两头乌木小轴、中段一道朱绳打个结垂下来（G3 美术评审 r2：光秃秃的灰棍读不出是什么）
  const note = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.62, 18), noteMats.paper);
  note.rotation.x = Math.PI / 2;
  note.position.set(0, 0, -0.2);
  note.visible = false;
  jadeSpin.add(note);
  for (const y of [-0.33, 0.33]) {
    // 轴头：比纸卷粗一圈的乌木小轴，哑光（原来细、亮，轴头一圈高光）
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 16), noteMats.wood);
    cap.position.y = y;
    note.add(cap);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.07, 12), noteMats.wood);
    knob.position.y = y + Math.sign(y) * 0.07;
    note.add(knob);
  }
  // 卷边：纸卷外面再裹半圈稍大一点的纸（看得出是卷起来的）
  const lap = new THREE.Mesh(new THREE.CylinderGeometry(0.079, 0.079, 0.6, 18, 1, true, 0, Math.PI * 1.3), noteMats.paper);
  note.add(lap);
  // 朱绳：绕一圈，在下面打个结，两截绳头垂下来（纸卷的局部 +z 是世界的下方）
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.015, 6, 24), noteMats.cord);
  cord.rotation.x = Math.PI / 2;
  cord.position.y = 0.06;
  note.add(cord);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), noteMats.cord);
  knot.position.set(0, 0.06, 0.092);
  note.add(knot);
  for (const [dy, tilt, len] of [
    [-0.03, 0.3, 0.2],
    [0.035, -0.22, 0.16],
  ]) {
    const end = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.009, len, 6), noteMats.cord);
    // 圆柱轴（局部 y）转到 +z（朝下），再往两边撇开一点
    end.rotation.x = Math.PI / 2 + tilt;
    end.position.set(0, 0.06 + dy + Math.sin(tilt) * -len * 0.5, 0.1 + Math.cos(tilt) * len * 0.5);
    note.add(end);
  }
  const noteHit = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), hitMat());
  note.add(noteHit);

  // 屏门两扇：门心各嵌半块小圆玉（合起来是一只小鸟），向东开
  const LEAF_W = (SW - 0.3) / 2;
  const panelLacquer = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.62, 0.52, 0.44), roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3 });
  useL5Tex(panelLacquer, 'l5_ping', { repeat: [0.6, 1] });
  const doorBrass = (mats.bronze as THREE.MeshStandardMaterial).clone();
  doorBrass.color.set(0x8f7444);
  doorBrass.roughness = Math.max(doorBrass.roughness, 0.5);
  // 门上的错金线磨旧：原来那种亮金，正对着照壁前的灯，线上一颗刺眼的星
  const doorGold = (mats.gold as THREE.MeshStandardMaterial).clone();
  doorGold.roughness = Math.max(doorGold.roughness, 0.68);
  const jadeCut = new THREE.MeshLambertMaterial({ color: 0x10160f });
  const LEAF_X = DOOR_FACE + 0.122 + 0.05;
  const doorLeaf = (s: 1 | -1) => {
    const g = new THREE.Group();
    // 铰链在外侧：g 的原点就是铰链
    g.position.set(LEAF_X, BH, (s * (SW - 0.3)) / 2);
    const leaf = box(0.1, 4.64, LEAF_W, zitanEdge, 0.02);
    leaf.position.set(0, 0.48, (-s * LEAF_W) / 2);
    g.add(leaf);
    // 绦环板：门上下两块起线的框
    for (const [dy, hh] of [
      [1.75, 0.9],
      [-1.35, 0.7],
    ]) {
      for (const [w, h, oy, oz] of [
        [LEAF_W - 0.36, 0.05, hh / 2, 0],
        [LEAF_W - 0.36, 0.05, -hh / 2, 0],
        [0.05, hh, 0, (LEAF_W - 0.36) / 2],
        [0.05, hh, 0, -(LEAF_W - 0.36) / 2],
      ]) {
        const bar = box(0.04, h, w, zitanEdge, 0.01);
        bar.position.set(-0.065, dy + oy, (-s * LEAF_W) / 2 + oz);
        g.add(bar);
      }
      // 绦环板心里一道错金线
      for (const [w, h, oy, oz] of [
        [LEAF_W - 0.56, 0.018, hh / 2 - 0.1, 0],
        [LEAF_W - 0.56, 0.018, -hh / 2 + 0.1, 0],
        [0.018, hh - 0.2, 0, (LEAF_W - 0.56) / 2],
        [0.018, hh - 0.2, 0, -(LEAF_W - 0.56) / 2],
      ]) {
        const gl = box(0.006, h, w, doorGold);
        gl.position.set(-0.054, dy + oy, (-s * LEAF_W) / 2 + oz);
        g.add(gl);
      }
    }
    // 门框线脚：门扇四边一道起线的框（G3 美术评审 r3：屏门是素板）
    const cz = (-s * LEAF_W) / 2;
    for (const [w, h, oy, oz] of [
      [LEAF_W - 0.04, 0.09, 0.48 + 2.32 - 0.07, 0],
      [LEAF_W - 0.04, 0.09, 0.48 - 2.32 + 0.07, 0],
      [0.09, 4.5, 0.48, LEAF_W / 2 - 0.065],
      [0.09, 4.5, 0.48, -(LEAF_W / 2 - 0.065)],
    ]) {
      const fr = box(0.05, h, w, zitanEdge, 0.015);
      fr.position.set(-0.07, oy, cz + oz);
      g.add(fr);
    }
    // 门心：一块黑漆板（断纹看得出来：比屏心的漆提亮一点），错金边，半块小圆玉嵌在上面
    const PH = 2.05;
    const PY = 0.17;
    const pw = LEAF_W - 0.4;
    const pan = box(0.02, PH, pw, panelLacquer, 0.006);
    pan.position.set(-0.06, PY, cz);
    g.add(pan);
    for (const [w, h, oy, oz] of [
      [pw, 0.022, PH / 2 - 0.05, 0],
      [pw, 0.022, -PH / 2 + 0.05, 0],
      [0.022, PH - 0.1, 0, pw / 2 - 0.05],
      [0.022, PH - 0.1, 0, -(pw / 2 - 0.05)],
    ]) {
      const gl = box(0.006, h, w, doorGold);
      gl.position.set(-0.072, PY + oy, cz + oz);
      g.add(gl);
    }
    // 半块小圆玉：南扇是南半边（形状 +x，转过去朝 +z），北扇是北半边
    const half = new THREE.Shape();
    const a0 = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    half.absarc(0, 0, DOOR_JADE_R, a0, a0 + Math.PI, false);
    half.closePath();
    const hg = new THREE.ExtrudeGeometry(half, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 40 });
    const uv = hg.attributes.uv;
    const p = hg.attributes.position;
    for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / (DOOR_JADE_R * 2) + 0.5, p.getY(k) / (DOOR_JADE_R * 2) + 0.5);
    const hm = new THREE.Mesh(hg, [jadeMat, jadeCut] as THREE.Material[]);
    // rotation.y = −π/2：形状 +x → 世界 +z（南），挤出 +z → 世界 −x（东）
    // 门开了以后，两半对口的那个切面正朝着窗光，是一条发亮的浅绿竖边，像线索（冷玩 2026-12-22）：切面单独一份暗料
    const tris: [number[], number[]] = [[], []];
    for (let k = 0; k < p.count; k += 3) tris[[k, k + 1, k + 2].every((q) => p.getX(q) < 0.014) ? 1 : 0].push(k, k + 1, k + 2);
    hg.setIndex([...tris[0], ...tris[1]]);
    hg.clearGroups();
    hg.addGroup(0, tris[0].length, 0);
    hg.addGroup(tris[0].length, tris[1].length, 1);
    hm.rotation.y = -Math.PI / 2;
    hm.position.set(-0.05, 0, (-s * (SW - 0.3)) / 2);
    g.add(hm);
    return g;
  };
  const doors: [THREE.Group, THREE.Group] = [doorLeaf(1), doorLeaf(-1)];
  // 铜活（G3 美术评审 r3：照壁没有一件铜活）：两扇门对口处各一块面叶带一只吊牌，外侧各两副合页
  for (const [d, s] of [
    [doors[0], 1],
    [doors[1], -1],
  ] as const) {
    const zEdge = -s * LEAF_W;
    const plate = box(0.012, 0.56, 0.15, doorBrass, 0.004);
    plate.position.set(-0.105, -0.62, zEdge + s * 0.1);
    d.add(plate);
    for (const dy of [0.2, -0.2]) {
      const nail = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), doorBrass);
      nail.position.set(-0.112, -0.62 + dy, zEdge + s * 0.1);
      d.add(nail);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 6, 20), doorBrass);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(-0.122, -0.72, zEdge + s * 0.1);
    d.add(ring);
    for (const hy of [1.95, -1.6]) {
      const hinge = box(0.01, 0.2, 0.2, doorBrass, 0.003);
      hinge.position.set(-0.104, hy, -s * 0.09);
      d.add(hinge);
    }
  }
  zb.add(...doors);
  const doorCarve = new THREE.Mesh(
    new THREE.PlaneGeometry(DOOR_JADE_R * 2, DOOR_JADE_R * 2),
    new THREE.MeshStandardMaterial({ map: canvasTex(carveCanvas([{ pic: '日', r: K * 3 }], DOOR_JADE_R, false)), transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  doorCarve.rotation.y = -Math.PI / 2;
  doorCarve.position.set(DOOR_FACE - 0.004, BH, 0);
  const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_JADE_R * 2, DOOR_JADE_R * 2), glowMat([{ pic: '日', r: K * 3 }], DOOR_JADE_R));
  doorGlow.rotation.y = -Math.PI / 2;
  doorGlow.position.set(DOOR_FACE - 0.008, BH, 0);
  doorGlow.renderOrder = 12;
  zb.add(doorCarve, doorGlow);

  // 抽屉：屏座南半边，往东退出来；里面躺着昭明镜（背朝上，钮上系一条绶）
  const DRAWER_Z = 1.25;
  const drawer = new THREE.Group();
  drawer.position.set(0.1, 0.27, DRAWER_Z);
  zb.add(drawer);
  {
    const front = box(0.08, 0.34, 1.45, zitanEdge, 0.02);
    front.position.x = -0.66;
    drawer.add(front);
    const tray = box(1.3, 0.05, 1.35, zitanEdge, 0.01);
    tray.position.set(0, -0.13, 0);
    drawer.add(tray);
    for (const s of [-1, 1]) {
      const side = box(1.3, 0.24, 0.05, zitanEdge, 0.01);
      side.position.set(0, -0.02, (s * 1.35) / 2);
      drawer.add(side);
    }
    const pull = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 8, 16), mats.bronze);
    pull.position.set(-0.72, 0, 0);
    pull.rotation.y = Math.PI / 2;
    drawer.add(pull);
  }
  const drawerMirror = new THREE.Group();
  drawerMirror.position.set(-0.05, -0.04, 0);
  drawerMirror.rotation.x = Math.PI / 2;
  drawer.add(drawerMirror);
  const drawerHit = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 1.5), hitMat());
  drawerHit.position.set(-0.05, 0.1, 0);
  drawer.add(drawerHit);
  const screenZone = new THREE.Mesh(new THREE.BoxGeometry(1.6, SH + 0.6, SW + 0.6), hitMat());
  screenZone.position.set(-0.2, (SH + 0.6) / 2, 0);
  zb.add(screenZone);
  // 照壁正面一整片（屏门、屏座前脸；门开了就是玉璧）：近观里点它回一句话（冷玩 2026-12-12：屏门没开时点圆玉、门、抽屉环都没反应）
  const faceHit = new THREE.Mesh(new THREE.BoxGeometry(0.06, SH + 0.4, SW + 0.3), hitMat());
  faceHit.position.set(-0.64, (SH + 0.4) / 2, 0);
  zb.add(faceHit);
  const faceP = new THREE.Vector3();
  const faceAt = (ray: THREE.Ray): 'yu' | 'men' | 'ti' | 'bi' | null => {
    // 玉面朝东（−X）：射线要往西走才落得上
    const hitX = (x: number) => {
      if (ray.direction.x < 1e-6) return null;
      const t = (x - ray.origin.x) / ray.direction.x;
      return t > 0 ? ray.at(t, faceP) : null;
    };
    if (doorsOpen > 0.5) {
      const p = hitX(SCREEN_X + JADE_FACE);
      return p && Math.hypot(p.y - BH, p.z - ZC) < JADE_R ? 'bi' : null;
    }
    const p = hitX(SCREEN_X + DOOR_FACE);
    if (p) {
      if (Math.hypot(p.y - BH, p.z - ZC) < DOOR_JADE_R + 0.06) return 'yu';
      if (Math.abs(p.z - ZC) < (SW - 0.3) / 2 && Math.abs(p.y - (BH + 0.48)) < 2.32) return 'men';
    }
    const q = hitX(SCREEN_X - 0.6);
    return q && q.y > 0.05 && q.y < 0.5 && Math.abs(q.z - (ZC + DRAWER_Z)) < 0.75 ? 'ti' : null;
  };

  // =====================================================================
  //  窗下铜座（座 0）和七个镜台
  // =====================================================================
  const zuoBronze = mats.bronze.clone();
  useL5Tex(zuoBronze, 'l5_zuo', { repeat: [3, 1], bump: 0.01, wrap: THREE.RepeatWrapping });
  const seats: Seat5[] = [];
  /** 画面上的镜台离格点偏一点（防棋盘感，DESIGN 落位表）；只偏在南北向上 */
  const NUDGE = [0, 0.12, 0.18, -0.1, -0.16, 0, 0.14, 0];
  /** 镜台的铜活：哑光老铜（托钩、柱帽、钉头），不进泛光 */
  const standBronze = (mats.bronze as THREE.MeshStandardMaterial).clone();
  standBronze.color.set(0x7a6440);
  standBronze.roughness = Math.max(standBronze.roughness, 0.62);
  const mkSeat = (i: number) => {
    const [x, y] = SEATS[i];
    const pos = gw(x, y, 0).add(V(0, 0, NUDGE[i]));
    const g = new THREE.Group();
    g.position.copy(pos);
    root.add(g);
    const turn = new THREE.Group();
    g.add(turn);
    const holder = new THREE.Group();
    holder.position.y = BH;
    turn.add(holder);
    let baseR = 0.62;
    if (i === SUN_SEAT) {
      // 铜座：喇叭口的足、一道夔龙纹箍、托盘；叉从托盘里伸上来
      // 老铜：别是新黄铜的奖杯亮（G3 美术评审 r2）
      const oldBronze = (mats.bronze as THREE.MeshStandardMaterial).clone();
      // 喇叭口再哑一档（G3 美术评审 r3：喇叭口一圈亮金）
      oldBronze.color.set(0x84693f);
      oldBronze.roughness = Math.max(oldBronze.roughness, 0.6);
      const foot = latheY(
        [
          [0, 0],
          [0.9, 0],
          [0.92, 0.06],
          [0.66, 0.22],
          [0.42, 0.4],
          [0.34, 0.6],
          [0, 0.6],
        ],
        oldBronze,
        48,
      );
      g.add(foot);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.56, 48, 1, true), zuoBronze);
      drum.position.y = 0.88;
      drum.castShadow = true;
      g.add(drum);
      const cup = latheY(
        [
          [0, 1.14],
          [0.38, 1.14],
          [0.52, 1.24],
          [0.5, 1.32],
          [0, 1.32],
        ],
        oldBronze,
        48,
      );
      g.add(cup);
      // 卡位：托盘沿上三个小凸点（北、东、西）
      for (const [dx, dz] of [
        [0, -1],
        [-1, 0],
        [1, 0],
      ]) {
        // 哑光钉头（原来亮金小珠进泛光，G3 美术评审 r3）
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.025, 10), standBronze);
        pin.position.set(dx * 0.5, 1.335, dz * 0.5);
        g.add(pin);
      }
      // 叉：一根立柱顶着一道 U 形托，托从下面兜住镜缘、两头上到镜腰（转的就是这一层）
      // （原先两根短爪浮在立柱上方，和柱子断开：G3 美术评审 r2）
      const YOKE_R = 0.47;
      const stemH = BH - YOKE_R + 0.02 - 1.32;
      const stem = box(0.12, stemH, 0.12, oldBronze, 0.03);
      stem.position.y = 1.32 + stemH / 2;
      turn.add(stem);
      const yoke = new THREE.Mesh(new THREE.TorusGeometry(YOKE_R, 0.03, 8, 28, Math.PI * 0.84), mats.bronzeDark);
      yoke.position.y = BH;
      yoke.rotation.z = Math.PI * 1.08;
      turn.add(yoke);
      for (const sx of [-1, 1]) {
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), oldBronze);
        tip.position.set(sx * YOKE_R * Math.cos(Math.PI * 0.08), BH - YOKE_R * Math.sin(Math.PI * 0.08), 0); // 叉口朝上，两头在圆心下面（原来写成上面，两颗钮悬空）
        turn.add(tip);
      }
      baseR = 0.92;
    } else {
      // 七个镜台是一套（主 session G3 定：形制各异读成「从不同道具包里拿的」）：同一种紫檀座、紫檀立柱、老铜托钩。
      // 好认靠一套里的小差别：座的足（圆座、八方座、三足座）和柱头的铜帽（G1 设计评审 ④ 要的「别排成一盘棋」由南北微偏和足给）。
      const foot = (['', 'yuan', 'ba', 'san', 'yuan', 'ba', 'san', 'yuan'] as const)[i];
      if (foot === 'san') {
        // 三足座：圆盘下面三只如意足
        const disk = latheY(
          [
            [0, 0.08],
            [0.6, 0.08],
            [0.62, 0.12],
            [0.58, 0.2],
            [0, 0.2],
          ],
          zitanEdge,
          32,
        );
        g.add(disk);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
          const ft = latheY(
            [
              [0, 0],
              [0.09, 0],
              [0.07, 0.04],
              [0.05, 0.09],
              [0, 0.09],
            ],
            zitanEdge,
            10,
          );
          ft.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48);
          g.add(ft);
        }
      } else {
        // 圆座 / 八方座：同一道线脚，八方座只少分几刀
        const disk = latheY(
          [
            [0, 0],
            [0.62, 0],
            [0.64, 0.05],
            [0.6, 0.16],
            [0.56, 0.2],
            [0, 0.2],
          ],
          zitanEdge,
          foot === 'ba' ? 8 : 32,
        );
        if (foot === 'ba') disk.rotation.y = Math.PI / 8;
        g.add(disk);
      }
      // 卡位：座沿四颗哑光铜钉头（原来是亮金小圆珠，读成小灯泡：主 session G3）
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.02, 10), standBronze);
        pin.position.set(Math.cos(a) * 0.5, 0.21, Math.sin(a) * 0.5);
        g.add(pin);
      }
      const plate = disc(0.46, 0.06, zitanEdge, 32);
      plate.rotation.x = -Math.PI / 2;
      plate.position.y = 0.23;
      turn.add(plate);
      // 立柱：方紫檀，立在镜子后面，顶上一只老铜柱帽，帽上伸出托钩
      const postTop = BH - MASTER_R - 0.1;
      const post = box(0.11, postTop - 0.26, 0.11, zitanEdge, 0.02);
      post.position.set(0, 0.26 + (postTop - 0.26) / 2, -0.08);
      turn.add(post);
      const cap = latheY(
        [
          [0, 0],
          [0.09, 0],
          [0.1, 0.03],
          [0.07, 0.07],
          [0.08, 0.1],
          [0, 0.1],
        ],
        standBronze,
        12,
      );
      cap.position.set(0, postTop - 0.02, -0.08);
      turn.add(cap);
      // 托钩只兜住镜子下缘（两头不往上翘）：照壁前那只空着的时候，钩子不能竖到玉璧内圈上（G3 美术评审 r1，坏卡级）
      const hook = new THREE.Mesh(new THREE.TorusGeometry(MASTER_R + 0.03, 0.03, 8, 24, Math.PI * 0.4), standBronze);
      hook.position.set(0, BH, -0.06);
      hook.rotation.z = Math.PI * 1.3;
      turn.add(hook);
    }
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, BH + 1.0, 16), hitMat());
    hit.position.y = (BH + 1.0) / 2;
    g.add(hit);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(baseR + 0.18, baseR + 0.18, 0.55, 20), hitMat());
    base.position.y = 0.22;
    g.add(base);
    seats.push({ turn, holder, hit, base, pos: pos.clone() });
  };
  for (let i = 0; i < SEATS.length; i++) mkSeat(i);

  // 三面镜子：透光镜用第一关同一件模型；师父的两面一样大：铜镜红铜水纹，昭明镜绿锈花枝、钮上系绶
  const lens = new THREE.Group();
  lens.add(buildLens(mats));
  const tong = buildMasterMirror(mats, false);
  const zhao = buildMasterMirror(mats, true);
  for (const m of [lens, tong, zhao])
    m.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) envScale(o as THREE.Mesh, 1.4);
    });
  drawerMirror.add(buildMasterMirror(mats, true));
  // 镜缘上一道细亮边：镜子侧对着镜头时原来只剩一条黑线，看不出放上去没有（冷玩 2026-12-22）。平时淡淡一道，放上镜台那一下亮一亮。
  // 只在日光亮着的时候有（跟着 on 走）：第八关夜里借这张案子，不多出亮圈
  const rims = [
    [lens, 0.437, 0.012],
    [tong, MASTER_R + 0.012, -0.01],
    [zhao, MASTER_R + 0.012, -0.01],
  ].map(([o, r, z]) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(new THREE.TorusGeometry(r as number, 0.018, 6, 72), mat);
    m.position.z = z as number;
    (o as THREE.Group).add(m);
    return { o: o as THREE.Object3D, mat, v: 0 };
  });

  const rimAt = new THREE.Vector3();
  const pose = (seat: number, f: number) => {
    const s = seats[seat];
    if (seat === SUN_SEAT) {
      // 镜面法线 = 出光方向 − 入光方向（都取单位向量）
      const out = [V(0, 0, -1), V(-1, 0, 0), V(0, 0, 1), V(1, 0, 0)][f];
      const p = s.pos.clone().setY(BH);
      const din = p.sub(SUN_POS).normalize();
      const n = out.clone().sub(din).normalize();
      return { yaw: Math.atan2(n.x, n.z), tilt: Math.asin(THREE.MathUtils.clamp(n.y, -1, 1)) };
    }
    const k = [1, 3, 5, 7][f];
    const n = wdir(DX[k], DY[k]);
    return { yaw: Math.atan2(n.x, n.z), tilt: 0 };
  };
  const aim = (seat: number, f: number, o: THREE.Object3D) => {
    const s = seats[seat];
    s.holder.add(o);
    o.position.set(0, 0, 0);
    const p = pose(seat, f);
    s.turn.rotation.y = p.yaw;
    // 镜子在叉里俯仰：绕局部 x 仰起
    o.rotation.set(-p.tilt, 0, 0);
  };
  // 空座的转台照它最后一面镜子的朝向立着；开局按朝向 0 摆
  seats.forEach((s, i) => (s.turn.rotation.y = pose(i, 0).yaw));

  // =====================================================================
  //  日光：南窗一束正午直射，只落在窗下铜座上；一盏宽的弱光是窗格落在案南边的影
  // =====================================================================
  const sunAt = gw(3, 0, BH);
  const sun = new THREE.SpotLight(0xffdcaa, 0, 0, 0.05, 0.45, 0);
  sun.position.copy(SUN_POS);
  sun.target.position.copy(sunAt);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.camera.near = 8;
  sun.shadow.camera.far = 50;
  root.add(sun, sun.target);
  const windowLight = new THREE.SpotLight(0xffd29a, 0, 0, WIN_A, 0.08, 0);
  windowLight.position.copy(SUN_POS).add(V(0, 1, 2));
  windowLight.target.position.set(0.4, 0, 26.6);
  windowLight.map = windowCookie(windowLight.position, windowLight.target.position);
  windowLight.castShadow = true;
  windowLight.shadow.mapSize.set(2048, 2048);
  windowLight.shadow.bias = -0.0004;
  windowLight.shadow.normalBias = 0.03;
  windowLight.shadow.camera.near = 8;
  windowLight.shadow.camera.far = 60;
  root.add(windowLight, windowLight.target);
  // 案面晒着日头，红木反上来的一层暖光：只有竖着的、朝下的面接得到，案面自己不接。
  // 用半球光不用点光：点光在漆屏和错金线上各留一团橙色的亮斑，像屏后有盏灯
  const bounce = new THREE.HemisphereLight(0x000000, 0xffa877, 0);
  root.add(bounce);
  // 冷的天光：从北边高处来，给铜和玉一道冷边（第一关暖烛冷月在白天的替身）
  const sky = new THREE.DirectionalLight(0xa9bddb, 0);
  sky.position.set(-6, 16, 10);
  sky.target.position.set(0, 0, 23);
  root.add(sky, sky.target);
  // 照壁前一盏弱的暖光（光落在玉上反出来的那点亮）
  const jadeLamp = new THREE.PointLight(0xffe7c2, 0, 6, 2);
  // 抬高一点：原来正悬在照壁前那只矮座的莲瓣顶上
  jadeLamp.position.set(SCREEN_X - 1.4, BH + 1.1, ZC);
  root.add(jadeLamp);

  // 窗口进来的那道光柱（看得见浮尘）
  // 正午的日光偏暖（G3 美术评审 r1、主 session G3：光柱还是灰白）
  const shaftMat = beamMaterial(new THREE.Color(1.0, 0.72, 0.4));
  const shaft = new THREE.Group();
  for (const k of [1, 0.55]) {
    // 下端收细（0.55 → 0.4）：默认机位里这道光从西窗下那只镜台前面划过去，粗了像是落在它身上（2026-12-12 冷玩）
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.0 * k, 0.4 * k, 1, 20, 1, true), shaftMat);
    cone.renderOrder = 6;
    shaft.add(cone);
  }
  const shaftDir = SUN_POS.clone().sub(sunAt).normalize();
  const shaftLen = SUN_POS.distanceTo(sunAt) * 0.5;
  const placeShaft = (p: THREE.Vector3) => {
    // 下端一直伸到托叉上（原来离着 0.5，加上两头的淡出，看得见的那一截正好停在西窗下那只镜台的立柱上）
    shaft.position.copy(p).addScaledVector(shaftDir, shaftLen / 2 - 0.15);
    shaft.quaternion.setFromUnitVectors(V(0, 1, 0), shaftDir);
    shaft.scale.set(1, shaftLen, 1);
  };
  placeShaft(sunAt);
  root.add(shaft);
  // 铜座空着时托叉上的一团日光：让人一眼看出这道光落在铜座上、不是落在后面那只镜台上
  const sunPool = glowSprite(1.3, 0xffe2b0);
  sunPool.position.copy(sunAt).setY(BH - 0.15);
  sunPool.renderOrder = 7;
  root.add(sunPool);

  // =====================================================================
  //  镜子折出来的光柱、花、镜上的亮点
  // =====================================================================
  const segs: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  for (let i = 0; i < 6; i++) {
    const mat = beamMaterial(new THREE.Color(1.0, 0.77, 0.47));
    // 压在镜子、镜台前面画：光打到背朝镜头的镜子上时，这一段的末梢和亮点原来被镜子自己挡住，
    // 看着像光没到这面镜子（G5 冷玩第四轮「入射到镜子上的那段光柱常常不画出来」）。光柱都停在围屏、玉面、案沿上，前面没有别的东西要挡它
    mat.depthTest = false;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 18, 1, true), mat);
    mesh.renderOrder = 6;
    mesh.visible = false;
    root.add(mesh);
    segs.push({ mesh, mat });
  }
  const flowerTexs = {
    日: [canvasTex(flowerCanvas('日', false)), canvasTex(flowerCanvas('日', true))],
    月: [canvasTex(flowerCanvas('月', false)), canvasTex(flowerCanvas('月', true))],
    素: [canvasTex(flowerCanvas('素', false))],
  };
  const motes = moteCloud();
  root.add(motes.points);
  type FKey = '日' | '月' | '素';
  /** 每朵花两份：front 落在停住的那一面上（落在玉上时只画璧面以内），spill 是溢出璧沿、落在后面漆屏心上的那一圈 */
  const mkFlower = (order: number) => {
    const front = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flowerMaterial());
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flowerMaterial());
    front.renderOrder = spill.renderOrder = order;
    front.visible = spill.visible = false;
    root.add(front, spill);
    return { front, spill };
  };
  const flowers: Record<FKey, { front: THREE.Mesh; spill: THREE.Mesh }> = { 素: mkFlower(9), 月: mkFlower(10), 日: mkFlower(11) };
  const speckMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    // 细点：师父那一夜的星图（终章 level8/starmap.ts），糊掉、淡到「注意得到、说不出是什么」，客星和别的星一样（诚实条件 6）
    new THREE.MeshBasicMaterial({
      // 画小一号的图（256 像素）再拉大：点相对大一倍、少糊一点；颜色调过 1，加在浅色玉面上才浮得出来（G4：原来 512、糊 2.2，合璧那几秒在玉上看不见）
      map: canvasTex(starSky ? starmapCanvas(chartOfSky(starSky), { px: 256, scale: 56, guest: 'plain', lines: false, blur: 0.9, alpha: 1 }) : specksCanvas()),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -8 }),
  );
  (speckMesh.material as THREE.MeshBasicMaterial).color.setRGB(2.4, 2.2, 1.9);
  speckMesh.renderOrder = 13;
  speckMesh.visible = false;
  root.add(speckMesh);
  const glints = Array.from({ length: 5 }, () => {
    const s = glowSprite(0.75);
    // 同上：镜子背朝镜头时，光打在镜面上的那一点也看得见
    (s.material as THREE.SpriteMaterial).depthTest = false;
    root.add(s);
    return s;
  });
  // 光从空镜台的托上穿过去：铜托上亮一小点，看得出这只镜台在光路上
  // （G5 冷玩第三轮：铜座朝东的光看着像打到案前那只，没看出中间那只也在路上，一直没用它）
  const passGlints = Array.from({ length: 6 }, () => {
    const s = glowSprite(0.5);
    (s.material as THREE.SpriteMaterial).depthTest = false;
    root.add(s);
    return s;
  });
  /** 每个亮点现在落在哪只座上（-1 没用上），给 muteSeats 认 */
  const glintSeat = glints.map(() => -1);
  const passSeat = passGlints.map(() => -1);
  let backSeat = -1;
  // 光打在镜背（或铜座背面）上：贴在铜面上的一块软亮斑，不是悬空的白球（G3 美术评审 r3）
  const backSpot = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: glowSprite(1).material.map, color: 0xffcf8e, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4 }),
  );
  backSpot.scale.setScalar(0.75);
  backSpot.renderOrder = 8;
  root.add(backSpot);
  // 镜背背着镜头时那块亮斑看不见，光柱到镜子就断了，像没画完（冷玩 2026-12-12「光柱到镜面戛然而止」）：
  // 停住的那面镜子四周再漫出一圈软光，压在镜子前面画，从哪边看都看得出光是停在这儿的
  const backHalo = glowSprite(1.9, 0xffd9a0);
  (backHalo.material as THREE.SpriteMaterial).depthTest = false;
  root.add(backHalo);
  const flash = glowSprite(2.2, 0xfff2cc);
  root.add(flash);
  const endLamp = new THREE.PointLight(0xfff0d6, 0, 5, 2);
  root.add(endLamp);
  const peakSprite = glowSprite(1.4, 0xfffbe8);
  peakSprite.position.set(SCREEN_X + JADE_FACE - 0.05, BH, ZC);
  root.add(peakSprite);

  let on = 0;
  let hour = 0;
  let doorsOpen = 0;
  let partK = 0;
  let segK = 0;
  let dimK = 0;
  /** 细点浮出来的那几秒，鸟和花让开一点（0..1） */
  let veil = 0;
  const glowV = { door: 0, 日: 0, 月: 0 };
  let flashT = 0;
  let last: Trace | null = null;
  const beamR = (cells: number) => 0.2 + cells * K * 0.3;
  /** 某格点在画面上的位置：镜座按画面上的位置（偏过一点的），别的照格点 */
  const at = (x: number, y: number) => {
    const si = SEATS.findIndex(([sx, sy]) => sx === x && sy === y);
    return si >= 0 ? seats[si].pos.clone().setY(BH) : gw(x, y);
  };

  type Surf = 'jade' | 'door' | 'wall' | 'back' | 'sun' | 'out';
  /** 光停住的那一点（世界坐标）和那一面的法线（朝着来光） */
  const endPoint = (r: Trace): { p: THREE.Vector3; n: THREE.Vector3; surf: Surf } => {
    const [lx, ly] = r.pts[r.pts.length - 1];
    const d = wdir(DX[r.dir], DY[r.dir]);
    const back = d.clone().negate();
    if (r.end === 'screen') {
      const x = doorsOpen > 0.5 ? JADE_FACE - 0.006 : DOOR_FACE - 0.01;
      return { p: V(SCREEN_X + x, BH, ZC), n: V(-1, 0, 0), surf: doorsOpen > 0.5 ? 'jade' : 'door' };
    }
    if (r.end === 'back' || r.end === 'sun') return { p: at(lx, ly).addScaledVector(back, r.end === 'sun' ? 0.5 : 0.12), n: back, surf: r.end };
    // 照壁格子从侧面进去的：停在照壁框上
    if (lx === SCREEN.x && ly === SCREEN.y) return { p: gw(lx, ly).addScaledVector(back, 2.3), n: back, surf: 'wall' };
    // 出了案：落到围屏上（北、东、西），往南的出了窗
    const prev = r.pts[r.pts.length - 2];
    const from = at(prev[0], prev[1]);
    let t = 30;
    let surf: Surf = 'wall';
    if (d.z < -0.5) t = (from.z - (EDGE.n + 0.15)) / -d.z;
    else if (d.z > 0.5) {
      t = EDGE.s + 1.5 - from.z;
      surf = 'out';
    } else if (d.x < -0.5) t = (from.x - (EDGE.e + 0.15)) / -d.x;
    else if (d.x > 0.5) t = (EDGE.w - 0.15 - from.x) / d.x;
    return { p: from.clone().addScaledVector(d, t), n: back, surf };
  };

  const hideLight = () => {
    for (const s of segs) s.mesh.visible = false;
    for (const f of Object.values(flowers)) f.front.visible = f.spill.visible = false;
    for (const g of glints) (g.material as THREE.SpriteMaterial).opacity = 0;
    for (const g of passGlints) (g.material as THREE.SpriteMaterial).opacity = 0;
    (backSpot.material as THREE.MeshBasicMaterial).opacity = 0;
    (backHalo.material as THREE.SpriteMaterial).opacity = 0;
    (sunPool.material as THREE.SpriteMaterial).opacity = 0;
    glintSeat.fill(-1);
    passSeat.fill(-1);
    backSeat = -1;
    endLamp.intensity = 0;
    jadeLamp.intensity = 0;
    speckMesh.visible = false;
    placeMotes([]);
  };
  /** 浮尘：窗口那道光里总有；镜子折出来的几段，光亮着才有 */
  const placeMotes = (segsNow: { a: THREE.Vector3; b: THREE.Vector3; r0: number; r1: number; w: number }[]) => {
    const w = on * (1 - 0.7 * Math.max(0, hour));
    const p = sunAt.clone().add(V(-1.8 * hour, 0, 0));
    motes.place(w > 0.01 ? [{ a: p, b: p.clone().addScaledVector(shaftDir, shaftLen * 0.75), r0: 0.35, r1: 0.8, w: 0.5 * w }, ...segsNow] : []);
  };
  const showLight = (r: Trace | null) => {
    last = r;
    hideLight();
    const vis = on * (1 - Math.max(0, hour));
    // 铜座空着：日光停在托叉上（日影没挪正、或过了午，这团光跟着淡掉）
    if (!r || r.end === 'none') (sunPool.material as THREE.SpriteMaterial).opacity = 0.5 * on * THREE.MathUtils.clamp(1 - Math.abs(hour) * 2.5, 0, 1);
    if (!r || r.end === 'none' || vis < 0.01) return;
    const end = endPoint(r);
    const pts = r.pts.map(([x, y]) => at(x, y));
    pts[pts.length - 1] = end.p.clone();
    let cells = 0;
    const n = Math.min(pts.length - 1, segs.length);
    const dust: Parameters<typeof placeMotes>[0] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = a.distanceTo(b);
      const { mesh, mat } = segs[i];
      const r0 = beamR(cells);
      cells += len / CELL;
      const r1 = beamR(cells);
      mesh.geometry.dispose();
      mesh.geometry = new THREE.CylinderGeometry(r1, r0, 1, 18, 1, true);
      mesh.position.copy(a).lerp(b, 0.5);
      mesh.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
      mesh.scale.set(1, len, 1);
      mesh.visible = true;
      // 一段段熄：从末段往前
      const fade = THREE.MathUtils.clamp(segK * n - (n - 1 - i), 0, 1);
      // 光柱压着：浮尘里看得出一条路就够，别像激光（G3 美术评审 r1、G5 冷玩第一轮）
      mat.uniforms.opacity.value = 0.42 * vis * (1 - fade);
      dust.push({ a, b, r0, r1, w: 0.75 * vis * (1 - fade) });
    }
    placeMotes(dust);
    r.path.forEach((si, j) => {
      if (j >= glints.length) return;
      glints[j].position.copy(seats[si].pos).setY(BH);
      (glints[j].material as THREE.SpriteMaterial).opacity = 0.28 * vis;
      glintSeat[j] = si;
    });
    {
      let k = 0;
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const [x0, y0] = r.pts[i];
        const [x1, y1] = r.pts[i + 1];
        SEATS.forEach(([sx, sy], si) => {
          if (k >= passGlints.length || si === 0 || r.path.includes(si)) return;
          const onSeg =
            (sx === x0 && x0 === x1 && sy > Math.min(y0, y1) && sy < Math.max(y0, y1)) ||
            (sy === y0 && y0 === y1 && sx > Math.min(x0, x1) && sx < Math.max(x0, x1));
          if (!onSeg) return;
          passGlints[k].position.copy(seats[si].pos).setY(BH);
          (passGlints[k].material as THREE.SpriteMaterial).opacity = 0.2 * vis;
          passSeat[k] = si;
          k++;
        });
      }
    }
    if (end.surf === 'back' || end.surf === 'sun' || end.surf === 'out') {
      if (end.surf !== 'out') {
        // 镜背：贴着那面镜子的背（镜子斜立，背面不正对来光）；铜座背面照来光的方向贴
        const [lx, ly] = r.pts[r.pts.length - 1];
        const si = SEATS.findIndex(([x, y]) => x === lx && y === ly);
        const o = end.surf === 'back' && si >= 0 ? seats[si].holder.children[0] : undefined;
        backSeat = si;
        if (o) {
          const nb = V(0, 0, -1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
          backSpot.position.copy(o.getWorldPosition(V(0, 0, 0))).addScaledVector(nb, 0.085);
          backSpot.quaternion.setFromUnitVectors(V(0, 0, 1), nb);
        } else {
          backSpot.position.copy(end.p).addScaledVector(end.n, 0.03);
          backSpot.quaternion.setFromUnitVectors(V(0, 0, 1), end.n);
        }
        (backSpot.material as THREE.MeshBasicMaterial).opacity = 0.55 * vis;
        backHalo.position.copy(o ? o.getWorldPosition(V(0, 0, 0)) : end.p);
        // 跟着光柱一段段熄（结局）
        (backHalo.material as THREE.SpriteMaterial).opacity = 0.32 * vis * (1 - THREE.MathUtils.clamp(segK * n, 0, 1));
      }
      return;
    }
    // 花：落在停住的那一面上，朝着来光；大小 = K × 离开它的镜子走了几格（落在围屏上的照实按距离算）
    const extra = r.end === 'screen' ? 0 : cells - r.cells;
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), end.n);
    const onJade = end.surf === 'jade';
    const fieldP = V(SCREEN_X + FIELD_X - 0.004, BH, ZC);
    const place = (key: FKey, len: number, tex: THREE.Texture, op: number) => {
      const half = (K * len) / BAND;
      const f = flowers[key];
      // 两朵花分开（结局：光斑东移，日往南、月往北各让开一点）
      const shift = key === '日' ? partK * 0.9 : key === '月' ? -partK * 0.9 : 0;
      // 玉璧转开以后花淡尽：留三成会在每个刻字旁半格落一个字影（G3 美术评审 r3 复核）
      const fade = (1 - partK) * (1 - dimK) * (1 - 0.82 * veil);
      for (const [mesh, p, rMin, rMax] of [
        [f.front, end.p, 0, onJade ? JADE_R : 1e6],
        [f.spill, fieldP, onJade ? JADE_R : 1e6, 1e6],
      ] as const) {
        const m = mesh.material as THREE.ShaderMaterial;
        m.uniforms.map.value = tex;
        m.uniforms.opacity.value = op * vis * fade;
        m.uniforms.uHalf.value = half;
        m.uniforms.rMin.value = rMin;
        m.uniforms.rMax.value = rMax;
        mesh.position.copy(p).add(V(0, 0, shift));
        mesh.quaternion.copy(q);
        mesh.scale.set(half * 2, half * 2, 1);
        mesh.visible = rMin < half;
      }
    };
    place('素', Math.max(1.2, cells * 0.9), flowerTexs['素'][0], 0.12);
    for (const key of ['日', '月'] as const) {
      const p = r.pics[key];
      if (!p) continue;
      place(key, Math.max(0.6, p.len + extra), flowerTexs[key][p.flips % 2], 0.95);
    }
    endLamp.position.copy(end.p).addScaledVector(end.n, 1.0);
    // 屏门上的错金线正对着它，亮一点就是一颗刺眼的星
    endLamp.intensity = (end.surf === 'door' ? 0.7 : 2.5) * vis;
    // 玉璧转开、花淡下去以后，玉前那点反光也跟着收（不然璧孔那一卷的轴头上一圈高光，读成点着的烟头）
    if (r.end === 'screen') jadeLamp.intensity = (onJade ? 2.5 : 0.9) * vis * (1 - dimK);
  };

  const glows = { door: doorGlow, 日: glowSun, 月: glowMoon };
  // 灌满光的刻纹叠在光影上面：两层加起来别顶白
  const ringGlow = (key: 'door' | Pic, v: number) => {
    glowV[key] = v;
    (glows[key].material as THREE.MeshBasicMaterial).opacity = v * (key === '月' ? 0.3 : 0.45) * (1 - 0.8 * veil);
  };
  const specks = (v: number) => {
    if (veil !== v) {
      veil = v;
      showLight(last);
      ringGlow('日', glowV.日);
      ringGlow('月', glowV.月);
    }
    const f = flowers['日'].front;
    speckMesh.visible = v > 0.01 && f.visible;
    if (!speckMesh.visible) return;
    speckMesh.position.copy(f.position).add(V(-0.004, 0, 0));
    speckMesh.quaternion.copy(f.quaternion);
    speckMesh.scale.copy(f.scale).multiplyScalar(0.5);
    (speckMesh.material as THREE.MeshBasicMaterial).opacity = v * 0.9;
  };

  const apply = () => {
    const h = hour;
    const hh = Math.max(0, h);
    // 日影过午：光斑往东挪开，铜座上的光淡下去（开局 h < 0：日影从西边挪上铜座）
    const spot = sunAt.clone().add(V(-1.8 * h, 0, 0));
    // 过午：光斑挪出铜座，案上还留一块斜下去的暖光（不是关灯）
    sun.intensity = on * 30 * (1 - 0.6 * hh);
    sun.target.position.copy(spot);
    // 正午、反差大：案南边一汪窗格光要亮（G3 美术评审 r3：交互机位 p95 比第一关最暗的一张还低）
    windowLight.intensity = on * 34 * (1 - 0.22 * hh);
    windowLight.target.position.set(0.4 - 2.6 * h, 0, 26.6);
    sky.intensity = on * 1.6;
    shaftMat.uniforms.opacity.value = on * 0.4 * (1 - 0.7 * hh);
    placeShaft(spot);
    const vis = on > 0.01;
    bounce.intensity = on * 1.8 * (1 - 0.3 * hh);
    if (vis) {
      lowSun.at = windowLight;
      lowSun.gain = 0.3;
    }
    bounce.visible = vis;
    shaft.visible = sun.visible = windowLight.visible = sky.visible = jadeLamp.visible = endLamp.visible = vis;
    showLight(last);
  };

  const st: Station5 = {
    root,
    seats,
    lens,
    tong,
    zhao,
    drawerMirror,
    note,
    screenZone,
    drawerHit,
    faceHit,
    faceAt,
    props,
    pose,
    aim,
    showLight,
    ringGlow,
    specks,
    peak(v) {
      // 璧心泛光收着点（G3 美术评审 r2：原先过曝占比 2.4%，细点糊成一团读不出是点）
      (peakSprite.material as THREE.SpriteMaterial).opacity = v * 0.5 * on;
      jadeLamp.intensity = (2.5 + 5 * v) * on;
    },
    setDoors(k) {
      doorsOpen = k;
      // 屏门几乎折平（165°）：开到 90° 的话南扇正挡在交互机位和玉璧之间
      doors[0].rotation.y = k * 2.88;
      doors[1].rotation.y = -k * 2.88;
      (doorCarve.material as THREE.MeshStandardMaterial).opacity = 1 - Math.min(1, k * 4);
      doorGlow.visible = doorCarve.visible = k < 0.25;
      showLight(last);
    },
    setDrawer(k) {
      drawer.position.x = 0.1 - 1.05 * k;
    },
    jadeTurn(k) {
      jade.rotation.z = (-k * Math.PI) / 8;
    },
    dim(k) {
      dimK = k;
      showLight(last);
    },
    noteOut(k) {
      note.visible = k > 0.001;
      note.position.z = -0.2 + 0.62 * k;
    },
    part(k) {
      partK = k;
      showLight(last);
    },
    segFade(k) {
      segK = k;
      showLight(last);
    },
    rimFlash(o) {
      for (const r of rims) if (r.o === o) r.v = 1;
    },
    flashSeat(i) {
      flash.position.copy(seats[i].pos).setY(BH);
      flashT = 1.4;
    },
    muteSeats(mask) {
      glints.forEach((g, j) => (g.visible = !mask.has(glintSeat[j])));
      passGlints.forEach((g, k) => (g.visible = !mask.has(passSeat[k])));
      backSpot.visible = backHalo.visible = !mask.has(backSeat);
      sunPool.visible = !mask.has(SUN_SEAT);
    },
    setOn(k) {
      on = k;
      // 本关睡下以后每帧那段不再走：镜缘的亮边当场关掉（第八关夜里还要摆出这几面镜子）
      if (!k) for (const r of rims) r.mat.opacity = r.v = 0;
      root.visible = k > 0;
      apply();
    },
    setHour(t) {
      hour = t;
      apply();
    },
    update(dt, t) {
      // 光里的明暗和浮尘跟着走
      beamTime.value = t % 1000;
      // 镜上的光点按远近收小：照壁近观里近处那几点原来是一团团白雾球
      const cam = stage.camera.position;
      for (const [g, k] of [...glints.map((g) => [g, 0.75] as const), ...passGlints.map((g) => [g, 0.5] as const)]) g.scale.setScalar(k * THREE.MathUtils.clamp((g.position.distanceTo(cam) - 3) / 11, 0.22, 1));
      for (const r of rims) {
        r.v = Math.max(0, r.v - dt / 0.7);
        // 近观里镜子大，平时那道压得更淡，不然成一圈白边
        const far = THREE.MathUtils.clamp((r.o.getWorldPosition(rimAt).distanceTo(cam) - 5) / 7, 0, 1);
        r.mat.color.setRGB(1, 0.74, 0.44).multiplyScalar(1 + 2.2 * r.v);
        r.mat.opacity = on * (0.07 + 0.27 * far + (0.93 - 0.27 * far) * r.v);
      }
      if (flashT > 0) {
        flashT = Math.max(0, flashT - dt);
        (flash.material as THREE.SpriteMaterial).opacity = Math.sin((flashT / 1.4) * Math.PI) * 0.9;
      }
    },
  };
  // L5_DESK（logic.ts，第八关 import 的那一份）和这里的摆法逐座核对：哪天这边挪了座、改了斜角，开发版当场报出来
  if (import.meta.env.DEV) {
    root.updateMatrixWorld(true);
    const bad: string[] = [];
    const near = (a: readonly number[], b: readonly number[]) => a.every((v, k) => Math.abs(v - b[k]) < 1e-6);
    L5_DESK.seats.forEach((d, i) => {
      if (!near(d.base, seats[i].pos.toArray())) bad.push(`座 ${i} 的位置`);
      for (const f of d.faces) {
        const p = pose(i, f);
        if (Math.abs(d.yaw(f) - p.yaw) > 1e-6 || Math.abs(Math.asin(d.normal(f)[1]) - p.tilt) > 1e-6) bad.push(`座 ${i} 朝向 ${f}`);
      }
    });
    if (!near(L5_DESK.sun, SUN_POS.toArray())) bad.push('正午的日');
    if (!near(L5_DESK.jade, jadeSpin.getWorldPosition(V(0, 0, 0)).add(V(JADE_FACE, 0, 0)).toArray())) bad.push('玉璧');
    if (bad.length) console.error('[L5_DESK] 和 station5.ts 的摆法不合：' + bad.join('、'));
  }
  return st;
}
