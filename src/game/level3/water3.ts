import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import { ripples, Stream, type Ripples } from '../../engine/water';
import { horn } from './craft3';
import { BUCKETS, B0, POT_R, POT_X, POT_Z, TANK, U, WR, WX, WY, WZ } from './size3';
import { POT_BASE } from './logic';

/** 小样里的水：三只壶、天池、斗里、池里的水面，和落下来的那几股。都不投影，水再怎么动也不用重画影子 */

/** 一片水面：细波、涟漪、贴着边的一道亮线，还能整个晃 */
export interface Pool {
  mesh: THREE.Mesh;
  rip: Ripples;
  /** 晃：xz 两个方向各斜多少 */
  tilt: THREE.Vector2;
}

/** up 都朝 y。rim：圆水面的半径，贴壁那一圈亮线；方的给 0 */
function pool(geo: THREE.BufferGeometry, size: number, rim: number, still: number, color: number, glow: number, tilt = new THREE.Vector2()): Pool {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.07,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.6,
    emissive: 0x2f8d9c,
    emissiveIntensity: glow,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTilt = { value: tilt };
    sh.uniforms.uRim = { value: rim };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uTilt; varying vec2 vPool;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.y += dot(uTilt, position.xz); vPool = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRim; varying vec2 vPool;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (uRim > 0.0) { float e = smoothstep(uRim - 0.017, uRim - 0.003, length(vPool)); totalEmissiveRadiance += vec3(0.32, 0.56, 0.6) * e; diffuseColor.a = mix(diffuseColor.a, 1.0, e); }`)
      // 斜着看过去，反光压过水色，也就不透了
      .replace('#include <opaque_fragment>', `  diffuseColor.a = clamp(diffuseColor.a + 0.6 * dot(outgoingLight - totalEmissiveRadiance, vec3(0.33)), 0.0, 1.0);
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => '小样水面';
  const rip = ripples(mat, { up: 'y', size, still });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  return { mesh, rip, tilt };
}

/** 隔着长窗看进去的水体：近水面亮、越深越暗，光纹在里头晃；水线一道白 */
function column(tilt: THREE.Vector2) {
  const uni = { uLevel: { value: 0 }, uWtime: { value: 0 }, uStir: { value: 0 }, uTilt: { value: tilt } };
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.3, transparent: true, depthWrite: false });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLevel; uniform vec2 uTilt; varying vec3 vCol;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vCol = vec3(atan(position.x, position.z), position.y, uLevel);
  if (position.y > 0.5) transformed.y += dot(uTilt, position.xz) / max(uLevel, 0.001);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWtime, uStir; varying vec3 vCol;')
      .replace('#include <opaque_fragment>', `  {
    float deep = (1.0 - vCol.y) * vCol.z, a = vCol.x;
    float lit = 0.5 + 0.9 * min(1.0, dot(outgoingLight, vec3(0.5)));
    float face = abs(dot(normalize(vNormal), normalize(vViewPosition)));
    vec3 c = mix(vec3(0.06, 0.3, 0.335), vec3(0.006, 0.055, 0.075), 1.0 - exp(-deep * 5.0));
    // 水面的波把光聚成一条条，落在水里慢慢游
    float w1 = sin(a * 7.0 + uWtime * 0.9 + 2.6 * sin(deep * 17.0 + a * 3.0 - uWtime * 1.3));
    float w2 = sin(deep * 31.0 - uWtime * 0.7 + 2.2 * sin(a * 6.0 + uWtime * 1.1) + 2.0);
    float net = pow(1.0 - abs(w1 * 0.5 + w2 * 0.5), 3.0) * (0.55 + 0.45 * sin(a * 5.0 + uWtime * 0.5) * sin(deep * 13.0 - uWtime * 0.8));
    c += vec3(0.05, 0.17, 0.18) * net * (0.45 + 1.3 * uStir) * exp(-deep * 6.5);
    c *= mix(0.42, 1.0, smoothstep(0.55, 0.95, face)) * lit;
    // 水线：玻璃上一道亮，底下压一道暗
    float line = smoothstep(0.0115, 0.0055, deep), under = smoothstep(0.03, 0.012, deep) - line;
    c = mix(c * (1.0 - 0.35 * under), vec3(0.62, 0.98, 1.0) * (0.55 + 0.5 * lit), line * 0.92);
    outgoingLight = c;
    diffuseColor.a = max(line, 0.78 + 0.16 * (1.0 - exp(-deep * 7.0)));
  }
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => '小样水体';
  return { mat, uni };
}

/** 一只壶里的水 */
export interface PotWater {
  /** 水量（格，可带小数） */
  set(v: number): void;
  /** 水面高（小样的局部 y） */
  y(): number;
  /** 水面上滴一滴（离壶心的偏移） */
  drop(x: number, z: number, amp: number): void;
  /** 撞一下，水面晃起来，自己停。朝哪边（弧度） */
  slosh(amp: number, dir: number): void;
}

export interface Water3 {
  pots: PotWater[];
  /** 天池：1 满，0 放干 */
  tank(k: number): void;
  tankDrop(x: number, z: number, amp: number): void;
  /** 轮顶那只斗里的水：k 是水轮离停稳的那一格还差多少格（-0.5..0.5） */
  bucket(on: boolean, k: number): void;
  /** 一滴落进轮顶的斗 */
  bucketDrop(): void;
  tick(dt: number, t: number): void;
}

const RI = POT_R - 0.019;

export function buildWater(root: THREE.Object3D): Water3 {
  const pots = POT_X.map((x, i): PotWater & { tick(dt: number, t: number): void } => {
    const y0 = B0 + POT_BASE[i] * U;
    const g = new THREE.Group();
    g.position.set(x, y0, POT_Z);
    root.add(g);
    const tilt = new THREE.Vector2();
    const { mat, uni } = column(tilt);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(RI, RI, 1, 40, 1, true).translate(0, 0.5, 0), mat);
    const skin = pool(new THREE.CircleGeometry(RI + 0.002, 48).rotateX(-Math.PI / 2), 0.42, RI, 0.42, 0x0d4652, 0.3, tilt);
    body.renderOrder = 1;
    g.add(body, skin.mesh);
    let level = 0;
    let sway = 0;
    let phase = 0;
    let dir = 0;
    let stir = 0;
    return {
      set: (v) => {
        stir = Math.min(1, stir + Math.abs(v - level) * 1.4);
        level = v;
        body.visible = skin.mesh.visible = v > 0.02;
        body.scale.y = Math.max(0.001, v * U);
        uni.uLevel.value = v * U;
        skin.mesh.position.y = v * U;
      },
      y: () => y0 + level * U,
      drop: (dx, dz, amp) => skin.rip.drop(dx, dz, amp),
      slosh: (amp, d) => {
        sway = Math.max(sway, amp);
        dir = d;
        phase = 0;
      },
      tick: (dt, t) => {
        if (!body.visible) return;
        skin.rip.tick(t);
        uni.uWtime.value = t;
        stir *= Math.exp(-dt * 0.9);
        uni.uStir.value = stir;
        if (sway < 2e-4) return void tilt.set(0, 0);
        phase += dt * 10.5;
        sway *= Math.exp(-dt * 1.5);
        tilt.set(Math.cos(dir), Math.sin(dir)).multiplyScalar(sway * Math.sin(phase));
      },
    };
  });

  const tw = TANK.w - 0.05;
  const td = TANK.d - 0.05;
  const th = TANK.y1 - TANK.y0;
  const tankPool = pool(new THREE.PlaneGeometry(tw, td).rotateX(-Math.PI / 2), 0.7, 0, 0.5, 0x0d3f4a, 0.2);
  tankPool.mesh.position.set(TANK.x, TANK.y1 - 0.06, TANK.z);
  root.add(tankPool.mesh);

  // 轮顶那只斗里的水：跟着轮子转半格，换一只斗又从浅的接起
  const top = new THREE.Group();
  top.position.set(WX, WY, WZ);
  root.add(top);
  const inBucket = pool(new THREE.PlaneGeometry(0.118, 0.36).rotateX(-Math.PI / 2), 0.2, 0, 0.5, 0x0d4652, 0.4);
  top.add(inBucket.mesh);
  top.visible = false;
  let fill = 0.7;
  let side = 0;
  let last = 0;
  // 轮底石池里薄薄一层
  const film = pool(new THREE.PlaneGeometry(1.44, 0.44).rotateX(-Math.PI / 2), 0.6, 0, 0.5, 0x05161b, 0.02);
  film.mesh.position.set(WX, 0.325, WZ);
  film.mesh.visible = false;
  root.add(film.mesh);
  let nextFilm = 0;

  return {
    pots,
    tank: (k) => {
      tankPool.mesh.visible = k > 0.01;
      tankPool.mesh.position.y = TANK.y0 + 0.05 + (th - 0.11) * k;
    },
    tankDrop: (x, z, amp) => tankPool.rip.drop(x - TANK.x, z - TANK.z, amp),
    bucket: (on, k) => {
      top.visible = film.mesh.visible = on;
      if (!on) return;
      const s = Math.sign(k);
      // 接满了才沉：离开格位的那一刻，斗里是满的
      if (s && !last) fill = 1;
      last = k;
      // 过了半格，换成下一只：空的
      if (s && side && s !== side && Math.abs(k) > 0.2) fill = 0.12;
      if (s) side = s;
      top.rotation.z = (k * Math.PI * 2) / BUCKETS;
    },
    bucketDrop: () => {
      fill = Math.min(1, fill + 0.3);
      inBucket.rip.drop(-0.045, 0, 1.6);
    },
    tick: (dt, t) => {
      for (const p of pots) p.tick(dt, t);
      if (tankPool.mesh.visible) tankPool.rip.tick(t);
      if (!top.visible) return;
      inBucket.rip.tick(t);
      film.rip.tick(t);
      inBucket.mesh.position.y += (WR - 0.052 + 0.055 * fill - inBucket.mesh.position.y) * (1 - Math.exp(-dt * 9));
      if (t > nextFilm) {
        nextFilm = t + 0.7 + Math.random() * 1.1;
        film.rip.drop((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.3, 1.5);
      }
    },
  };
}

/**
 * 一股落进某处的水。落点跟着水面走：壶里的水涨上来，水柱就短下去；落点上一圈圈涟漪，不停地起。
 */
export class Pour {
  private s: Stream;
  private len = 1;
  private live = false;
  private next = 0;
  private from = new THREE.Vector3();
  private to = () => 0;
  private hit: (() => void) | null = null;

  constructor(root: THREE.Object3D, r: number, glow = 1.5) {
    this.s = new Stream(r, glow);
    root.add(this.s.group);
  }

  /** 从 from 直着往下；floor 说眼下的落点有多高，hit 是落点上起的动静 */
  down(from: THREE.Vector3, floor: () => number, hit: (() => void) | null = null): this {
    this.from.copy(from);
    this.to = floor;
    this.hit = hit;
    this.len = Math.max(0.04, from.y - floor());
    this.s.path([new THREE.Vector3(), new THREE.Vector3(0, -this.len, 0)]);
    this.s.group.position.copy(from);
    this.s.group.scale.y = 1;
    return this;
  }

  /** 沿一条弯路走，落点不动 */
  along(points: THREE.Vector3[], hit: (() => void) | null = null): this {
    this.from.copy(points[0]);
    this.to = () => this.from.y - this.len;
    this.hit = hit;
    this.len = 1;
    this.s.path(points.map((p) => p.clone().sub(points[0])));
    this.s.group.position.copy(points[0]);
    this.s.group.scale.y = 1;
    return this;
  }

  async open(dur = 0.2): Promise<void> {
    this.s.tail = 0;
    this.live = true;
    await tween(dur, (k) => (this.s.head = k), ease.in);
  }

  /** 断流：尾巴落下去 */
  async close(dur = 0.24): Promise<void> {
    this.s.head = 1;
    await tween(dur, (k) => (this.s.tail = k), ease.in);
    this.live = false;
    this.s.head = this.s.tail = 0;
  }

  tick(t: number): void {
    this.s.tick(t);
    if (!this.live) return;
    this.s.group.scale.y = Math.max(0.02, (this.from.y - this.to()) / this.len);
    if (this.s.head >= 1 && this.s.tail < 0.9 && t > this.next) {
      this.next = t + 0.16;
      this.hit?.();
    }
  }
}

// =====================================================================
//  渴乌：正面开一道长缝，嵌着玻璃，看得见水在管子里走
// =====================================================================

export interface SiphonLook {
  mat: THREE.MeshStandardMaterial;
  /** 水头、水尾走到哪儿（0..1，沿水流的方向）；dir -1 是从曲线的尾巴往头上流 */
  flow: { head: number; tail: number; dir: 1 | -1 };
  tick(t: number): void;
}

export function siphonLook(gold: THREE.MeshStandardMaterial): SiphonLook {
  const mat = gold.clone();
  // 细长一根，太亮就成了一支灯管
  mat.roughness = 0.62;
  mat.color.multiplyScalar(0.8);
  const flow = { head: 0, tail: 0, dir: 1 as 1 | -1 };
  const uni = { uFlow: { value: new THREE.Vector3(0, 0, 1) }, uFt: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlong; varying vec2 vSlot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSlot = vec2(aAlong, normal.z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uFlow; uniform float uFt; varying vec2 vSlot;\nfloat slotAt() { return smoothstep(0.8, 0.86, vSlot.y) * smoothstep(0.035, 0.05, vSlot.x) * smoothstep(0.965, 0.95, vSlot.x); }')
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  float slot = slotAt();
  float wetTo = uFlow.z > 0.0 ? vSlot.x : 1.0 - vSlot.x;
  float full = slot * step(wetTo, uFlow.x) * step(uFlow.y, wetTo);
  diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.6 * smoothstep(0.66, 0.78, vSlot.y) * (1.0 - slot)), vec3(0.015, 0.014, 0.012), slot);
  metalnessFactor *= 1.0 - slot; roughnessFactor = mix(roughnessFactor, 0.12, slot);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    float run = wetTo * 34.0 - uFt * 15.0;
    float streak = 0.55 + 0.3 * sin(run) + 0.25 * sin(run * 0.43 + 1.0);
    totalEmissiveRadiance += full * vec3(0.2, 0.72, 0.78) * streak * (0.75 + 0.6 * smoothstep(0.9, 1.0, vSlot.y));
  }`);
  };
  mat.customProgramCacheKey = () => '渴乌';
  return {
    mat,
    flow,
    tick: (t) => {
      uni.uFlow.value.set(flow.head, flow.tail, flow.dir);
      uni.uFt.value = t;
    },
  };
}

/** 弯铜管：两头各翻一道唇 */
export function siphonGeometry(curve: THREE.Curve<THREE.Vector3>): THREE.BufferGeometry {
  const L = curve.getLength();
  const lip = 0.022 / L;
  const g = horn(curve, (k) => 0.0235 + 0.0075 * Math.max(0, 1 - Math.min(k, 1 - k) / lip) ** 0.5, 110, 14);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(Array.from({ length: uv.count }, (_, i) => uv.getX(i) / L), 1));
  return g;
}
