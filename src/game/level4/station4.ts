import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, shadowed } from '../mats';
import { DISC, type Placed } from './logic';

/**
 * 第四关自己的一处位置：书斋南边、窗下一张矮榻（WORLD「书斋里有什么」）。
 * 车场、台、两辆小车都在榻面上，车的比例：logic.ts 的一格 = CELL 个世界单位。
 *
 * **手性**：WORLD 的约定（-X 东、+Z 南）从上往下看是镜像的——北朝上时东在左。前三关只用到「哪一面」，不碍事；
 * 这一关要分左右（左弯、右弯），镜像会把左右对调。所以本关 logic 的东映到世界 +X、
 * 北仍是 -Z（从上往下看不镜像），窗和晨光在正南。见 LOG「决定」2026-12-09 手性一条。
 *
 * logic 坐标 x 向东、y 向北 → 世界 X = ORIGIN.x + x·CELL，Z = ORIGIN.z - y·CELL。
 * 车头角 ang（0 北、顺时针）→ 车根节点的 rotation.y = π - ang（本地 +Z 朝前）；车身模型按「+X 是右」建，在 car4 里镜像一次。
 */
export const CELL = 0.4;
/** logic (0, 0) 落在世界哪里；y 是榻面高 */
export const ORIGIN = new THREE.Vector3(-19.4, -1.6, 16.2);
export const TOP = ORIGIN.y;
/** 小样的石座（须弥座 + 托板）高：榻面在 TOP 下面这么多 */
export const PLINTH_H = 0.62;

export const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(ORIGIN.x + x * CELL, TOP + h, ORIGIN.z - y * CELL);
/** 世界坐标 → logic 坐标（不取整） */
export const toLogic = (v: THREE.Vector3): [number, number] => [(v.x - ORIGIN.x) / CELL, (ORIGIN.z - v.z) / CELL];
export const yawOf = (ang: number) => Math.PI - ang;
export function place(o: THREE.Object3D, p: Placed): void {
  o.position.copy(toWorld(p.x, p.y));
  o.rotation.y = yawOf(p.ang);
}

/** 榻面的范围（场地坐标）：石座四周再留一圈，放两支烛 */
const FIELD = { x0: -10.5, x1: 10.5, y0: -20, y1: 16 };
/** 榻面比 TOP 低多少（石座 + 托板压在上面） */
const DROP = PLINTH_H + 0.12 - 0.1;

/** 矮榻：黑漆榻面、四足内翻马蹄，榻面边一道细框 */
export function buildCouch(ctx: Ctx): THREE.Group {
  const { mats } = ctx;
  const g = new THREE.Group();
  const a = toWorld(FIELD.x0, FIELD.y0);
  const b = toWorld(FIELD.x1, FIELD.y1);
  const cx = (a.x + b.x) / 2;
  const cz = (a.z + b.z) / 2;
  const W = Math.abs(a.x - b.x);
  const D = Math.abs(a.z - b.z);
  const tex = mats.tex.table.clone();
  tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
  tex.repeat.set(0.7, 1.0);
  tex.needsUpdate = true;
  const topMat = new THREE.MeshPhysicalMaterial({ map: tex, color: new THREE.Color(0.55, 0.42, 0.36), roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  const top = box(W, 0.36, D, topMat, 0.05);
  // 榻面比 TOP 低 0.1：车场石板（厚 0.1）铺在上面，石板面才是 TOP
  top.position.set(cx, TOP - 0.28 - DROP, cz);
  g.add(top);
  const frameMat = mats.woodDark;
  for (const [w, d, x, z] of [
    [W + 0.2, 0.22, cx, cz - D / 2],
    [W + 0.2, 0.22, cx, cz + D / 2],
    [0.22, D, cx - W / 2, cz],
    [0.22, D, cx + W / 2, cz],
  ] as const) {
    const f = box(w, 0.5, d, frameMat, 0.04);
    f.position.set(x, TOP - 0.35 - DROP, z);
    g.add(f);
  }
  // 束腰、牙板
  const apron = box(W - 0.4, 0.7, D - 0.4, frameMat, 0.05);
  apron.position.set(cx, TOP - 0.75 - DROP, cz);
  g.add(apron);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = box(0.55, 6.6 - DROP, 0.55, frameMat, 0.06);
      leg.position.set(cx + sx * (W / 2 - 0.35), TOP - 4.1 - DROP / 2, cz + sz * (D / 2 - 0.35));
      g.add(leg);
      const hoof = box(0.75, 0.3, 0.75, frameMat, 0.08);
      hoof.position.set(cx + sx * (W / 2 - 0.3), TOP - 7.3, cz + sz * (D / 2 - 0.3));
      g.add(hoof);
    }
  return shadowed(g);
}

/**
 * 晨光的灯罩：一扇直棂方格窗。画布上沿的光斜得低、落得远（离窗最远、棚子那头），下沿落在窗根。
 * 窗不是一个点：越远的格子影越虚，近处棂条清楚，到棚子边上只剩一片软光。窗外斜着一枝竹影。
 */
function latticeCookie(): THREE.CanvasTexture {
  const S = 512;
  const sharp = document.createElement('canvas');
  sharp.width = sharp.height = S;
  const q = sharp.getContext('2d')!;
  q.fillStyle = '#100f0e';
  q.fillRect(0, 0, S, S);
  for (let r = 0; r < 14; r++)
    for (let k = 0; k < 3; k++) {
      // 窗纸有新有旧，格与格亮得不一样
      const v = Math.round(255 * (0.8 + 0.2 * Math.abs(Math.sin(r * 5.3 + k * 2.1))));
      q.fillStyle = `rgb(${v},${v},${v})`;
      q.fillRect(203 + k * 36, 6 + r * 36, 31, 31);
    }
  // 竹影：一根斜枝，几簇叶
  q.lineCap = 'round';
  const leaf = (x: number, y: number, a: number, l: number) => {
    q.save();
    q.translate(x, y);
    q.rotate(a);
    q.beginPath();
    q.moveTo(0, 0);
    q.quadraticCurveTo(l * 0.4, -l * 0.12, l, 0);
    q.quadraticCurveTo(l * 0.4, l * 0.12, 0, 0);
    q.fill();
    q.restore();
  };
  q.strokeStyle = q.fillStyle = 'rgba(0,0,0,0.55)';
  q.lineWidth = 3;
  q.beginPath();
  q.moveTo(330, 500);
  q.quadraticCurveTo(270, 380, 215, 300);
  q.stroke();
  for (const [x, y, a] of [[300, 440, 2.6], [282, 408, 3.4], [262, 372, 2.4], [248, 350, 3.6], [232, 322, 2.7], [216, 300, 3.9], [240, 336, 4.6], [290, 424, 4.4]] as const)
    for (const d of [-0.32, 0, 0.3]) leaf(x, y, a + d, 40 + 14 * Math.sin(x + d * 9));
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const BAND = 16;
  for (let y = 0; y < S; y += BAND) {
    g.save();
    g.beginPath();
    g.rect(0, y, S, BAND);
    g.clip();
    g.filter = `blur(${(1.3 + 6.2 * Math.pow(1 - y / S, 1.5)).toFixed(2)}px)`;
    g.drawImage(sharp, 0, 0);
    g.restore();
  }
  const r = g.createRadialGradient(256, 256, 150, 256, 256, 256);
  r.addColorStop(0, 'rgba(0,0,0,0)');
  r.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = r;
  g.fillRect(0, 0, S, S);
  return canvasTex(c);
}

/** 光柱的断面：一格一道，道与道之间暗下去，上下两头虚 */
function beamTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 256);
  g.filter = 'blur(3px)';
  for (let r = 0; r < 9; r++) {
    const v = Math.round(255 * (0.55 + 0.45 * Math.sin(r * 2.3) ** 2));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(-8, 14 + r * 26, 80, 19);
  }
  g.filter = 'none';
  for (const [x0, x1, y0, y1] of [[0, 0, 0, 256], [0, 64, 0, 0]] as const) {
    const m = g.createLinearGradient(x0, y0, x1, y1);
    m.addColorStop(0, '#000');
    m.addColorStop(x1 ? 0.45 : 0.3, '#fff');
    m.addColorStop(x1 ? 0.7 : 0.7, '#fff');
    m.addColorStop(1, '#000');
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = m;
    g.fillRect(0, 0, 64, 256);
  }
  return canvasTex(c);
}

/** 光柱和柱里的浮尘：顺着窗光斜下来，落点跟着灯走 */
function shafts(from: THREE.Vector3, to: THREE.Vector3): { root: THREE.Group; mat: THREE.MeshBasicMaterial; dust: THREE.ShaderMaterial } {
  const root = new THREE.Group();
  const dir = to.clone().sub(from), len = dir.length();
  dir.normalize();
  const up = new THREE.Vector3(1, 0, 0).cross(dir).normalize();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.74, 0.46), map: beamTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const p: number[] = [], uv: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3();
  const T0 = 0.5, T1 = 1.18, N = 10;
  for (const x of [0.34, 0.66]) {
    const base = p.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = T0 + ((T1 - T0) * i) / N;
      for (const s of [-1, 1]) {
        v.copy(dir).multiplyScalar((t - 1) * len).addScaledVector(up, s * 1.9 * t);
        p.push(v.x + x * t, v.y, v.z);
        uv.push(i / N, (s + 1) / 2);
      }
    }
    for (let i = 0; i < N; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = 6;
  root.add(m);
  // 浮尘：只在光柱里看得见；慢慢地飘，一闪一闪
  const NP = 220, q: number[] = [], h: number[] = [];
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < NP; i++) {
    const t = 0.72 + rnd() * 0.42;
    v.copy(dir).multiplyScalar((t - 1) * len).addScaledVector(up, (rnd() - 0.5) * 3 * t);
    q.push(v.x + (rnd() - 0.5) * 1.5 * t, v.y, v.z);
    h.push(rnd(), rnd());
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
  dg.setAttribute('aR', new THREE.Float32BufferAttribute(h, 2));
  const dust = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: { uT: { value: 0 }, uK: { value: 0 }, uPx: { value: 900 } },
    vertexShader: `attribute vec2 aR; uniform float uT, uPx; varying float vA;
void main() {
  vec3 p = position + 0.16 * vec3(sin(uT * 0.13 + aR.x * 40.0), sin(uT * 0.1 + aR.y * 40.0) - 0.4, cos(uT * 0.11 + aR.x * 70.0));
  vec4 m = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * m;
  gl_PointSize = clamp(uPx * (0.006 + 0.008 * aR.y * aR.y) / -m.z, 1.0, 9.0);
  vA = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uT * (0.3 + aR.x * 0.5) + aR.y * 60.0), 3.0);
}`,
    fragmentShader: `uniform float uK; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * uK * vA * smoothstep(1.0, 0.1, d), 1.0);
}`,
  });
  const pts = new THREE.Points(dg, dust);
  pts.renderOrder = 7;
  root.add(pts);
  root.position.copy(to);
  root.visible = false;
  return { root, mat, dust };
}

/** 窗棂纸面：发白的晨光，方格棂 */
function windowPaper(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 384);
  gr.addColorStop(0, '#f4e3c4');
  gr.addColorStop(1, '#d6b38a');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 384);
  g.fillStyle = '#1a100a';
  for (let i = 0; i <= 8; i++) g.fillRect(i * 32 - 3, 0, 6, 384);
  for (let i = 0; i <= 12; i++) g.fillRect(0, i * 32 - 3, 256, 6);
  g.fillRect(0, 0, 256, 14);
  g.fillRect(0, 370, 256, 14);
  g.fillRect(0, 0, 14, 384);
  g.fillRect(242, 0, 14, 384);
  return canvasTex(c);
}

/** 晨光多亮 */
export const SUN_I = 26;
/** 天光多亮：一路斜着来、分得出面的，一路满屋子漫的 */
const SKY_I = 0.5;
const HAZE_I = 0.85;

export interface Station4 {
  couch: THREE.Group;
  /** 晨光（窗棂透进来、低、正南） */
  sun: THREE.SpotLight;
  /** 清晨的天光：从窗那边高处漫进来，偏冷，照背着太阳的一面 */
  sky: THREE.DirectionalLight;
  /** 光柱和浮尘：k 多亮（0 收起），t 是秒 */
  air(k: number, t: number): void;
  windowPane: THREE.Mesh;
  /** 0 = 灯都关（前三关里），1 = 第四关的清晨 */
  setDawn(k: number): void;
  /** 光斑落在哪、多大（世界坐标、半径） */
  aim(p: THREE.Vector3, r: number): void;
}

/** 窗在正南，正对着石盘：木人的手指着它。低 */
const SUN_AT = toWorld(DISC[0], DISC[1] - 1);
const SUN_FROM = new THREE.Vector3(SUN_AT.x, TOP + 8.5, ORIGIN.z + 16.5);

export function buildStation4(ctx: Ctx): Station4 {
  const { stage } = ctx;
  const scene = stage.scene;
  const couch = buildCouch(ctx);
  scene.add(couch);

  const sun = new THREE.SpotLight(0xffcb98, 0, 0, 0.1, 0.25, 0);
  sun.position.copy(SUN_FROM);
  sun.target.position.copy(SUN_AT);
  sun.map = latticeCookie();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 40;
  scene.add(sun, sun.target);
  const sky = new THREE.DirectionalLight(0x9db4e0, 0);
  sky.position.set(ORIGIN.x - 11, TOP + 10, ORIGIN.z + 9);
  sky.target.position.copy(SUN_AT);
  scene.add(sky, sky.target);
  const haze = new THREE.HemisphereLight(0x8aa2cc, 0x140e0a, 0);
  haze.visible = false; // 只在本关亮，别的关不多算一盏灯
  scene.add(haze);
  const beams = shafts(SUN_FROM, SUN_AT);
  scene.add(beams.root);

  // 窗：一扇方格棂窗，纸面发白（正南、墙前）
  const paneMat = new THREE.MeshBasicMaterial({ map: windowPaper(), color: new THREE.Color(0, 0, 0), toneMapped: false, fog: false });
  const windowPane = new THREE.Mesh(new THREE.PlaneGeometry(7, 10.5), paneMat);
  const wp = SUN_FROM.clone().add(new THREE.Vector3(0, -1.5, 1.5));
  windowPane.position.copy(wp);
  windowPane.lookAt(SUN_AT.clone().setY(wp.y));
  scene.add(windowPane);

  return {
    couch,
    sun,
    sky,
    windowPane,
    aim(p: THREE.Vector3, r: number) {
      sun.target.position.copy(p);
      sun.angle = Math.atan(r / SUN_FROM.distanceTo(p));
    },
    air(k: number, t: number) {
      beams.root.visible = k > 0.005;
      beams.root.position.copy(sun.target.position);
      beams.mat.opacity = 0.038 * k;
      beams.dust.uniforms.uK.value = 0.55 * k;
      beams.dust.uniforms.uT.value = t;
    },
    setDawn(k: number) {
      sun.intensity = SUN_I * k;
      sky.intensity = SKY_I * k;
      haze.intensity = HAZE_I * k;
      paneMat.color.setScalar(0.85 * k);
      sun.visible = sky.visible = haze.visible = k > 0.01;
      if (k <= 0.01) beams.root.visible = false;
    },
  };
}
