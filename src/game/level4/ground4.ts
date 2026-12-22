import * as THREE from 'three';
import { DISC, DOCK_GOAL, PARK, ROUTE_LEN, routeAt } from './logic';
import { CELL, toWorld, TOP } from './station4';
import { useL4Tex } from './tex4';

/**
 * 石面和石面上积的东西。
 * 石板用 l4_stone 一格一块铺小（一块约一格，比车轮小，看得出车是小样），每块随机取图、翻面、深浅不一；
 * 另有一张整场的底图管大处：车走的地方磨亮，墙脚、栏杆根、柱根发暗积土，角上返潮长苔。
 */
export interface Field {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** 红 = 明暗（128 不变），绿 = 泥和苔，蓝 = 磨亮 */
function macro(F: Field, spots: [number, number, number][], lines: [number, number, number, number][]): THREE.CanvasTexture {
  const PX = 34;
  const c = document.createElement('canvas');
  c.width = Math.round((F.x1 - F.x0) * PX);
  c.height = Math.round((F.y1 - F.y0) * PX);
  const g = c.getContext('2d')!;
  const X = (x: number) => (x - F.x0) * PX, Y = (y: number) => (F.y1 - y) * PX;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = 'rgb(118,0,0)';
  g.fillRect(0, 0, c.width, c.height);
  const blob = (x: number, y: number, r: number, col: string, a: number) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col.replace('A', String(a)));
    gr.addColorStop(1, col.replace('A', '0'));
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const DARK = 'rgba(0,0,0,A)', LIGHT = 'rgba(190,0,0,A)', SOIL = 'rgba(0,255,0,A)', WORN = 'rgba(0,0,255,A)';
  // 大片的深浅
  for (let i = 0; i < 90; i++) blob(rnd() * c.width, rnd() * c.height, 40 + rnd() * 120, rnd() < 0.5 ? DARK : LIGHT, 0.05 + rnd() * 0.14);
  g.globalCompositeOperation = 'lighter';
  // 磨亮：两道辙中间和两边、石盘四周
  g.filter = 'blur(14px)';
  g.strokeStyle = 'rgb(22,0,120)';
  g.lineWidth = 3.1 * PX;
  g.beginPath();
  for (let d = 0; d <= ROUTE_LEN; d += 0.2) {
    const p = routeAt(d);
    d ? g.lineTo(X(p.x), Y(p.y)) : g.moveTo(X(p.x), Y(p.y));
  }
  g.stroke();
  g.fillStyle = 'rgb(18,0,110)';
  for (const [x, y, r] of [[DISC[0], DISC[1], 2.7], [PARK.x, DISC[1], 2.1], [DOCK_GOAL[0], DOCK_GOAL[1], 2]] as const) {
    g.beginPath();
    g.arc(X(x), Y(y), r * PX, 0, 7);
    g.fill();
  }
  // 四边积土返潮
  g.filter = 'blur(10px)';
  g.strokeStyle = 'rgb(0,150,0)';
  g.lineWidth = 26;
  g.strokeRect(0, 0, c.width, c.height);
  g.filter = 'none';
  for (let i = 0; i < 150; i++) {
    const e = Math.floor(rnd() * 4), t = rnd(), d = Math.pow(rnd(), 2) * 90;
    blob(e < 2 ? (e ? c.width - d : d) : t * c.width, e < 2 ? t * c.height : e === 2 ? d : c.height - d, 10 + rnd() * 34, SOIL, 0.12 + rnd() * 0.3);
  }
  for (let i = 0; i < 60; i++) blob(rnd() * c.width, rnd() * c.height, 8 + rnd() * 26, SOIL, 0.06 + rnd() * 0.14);
  // 栏杆、柱子、架子根上：先积土，再压一层接触的暗
  for (const [x0, y0, x1, y1] of lines) {
    const L = Math.hypot(x1 - x0, y1 - y0);
    for (let t = 0; t < L; t += 0.35) blob(X(x0 + ((x1 - x0) * t) / L) + (rnd() - 0.5) * 16, Y(y0 + ((y1 - y0) * t) / L) + (rnd() - 0.5) * 16, 12 + rnd() * 16, SOIL, 0.12 + rnd() * 0.26);
  }
  g.globalCompositeOperation = 'source-over';
  g.filter = 'blur(7px)';
  g.strokeStyle = 'rgba(0,30,0,0.62)';
  g.lineWidth = 15;
  for (const [x0, y0, x1, y1] of lines) {
    g.beginPath();
    g.moveTo(X(x0), Y(y0));
    g.lineTo(X(x1), Y(y1));
    g.stroke();
  }
  g.lineWidth = 16;
  g.strokeRect(-2, -2, c.width + 4, c.height + 4);
  g.filter = 'none';
  for (const [x, y, r] of spots) blob(X(x), Y(y), r * PX, 'rgba(0,30,0,A)', 0.85);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

export function floorMat(F: Field, spots: [number, number, number][], lines: [number, number, number, number][]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.57, 0.45, 0.42), roughness: 0.86 });
  const W = (F.x1 - F.x0) * CELL, D = (F.y1 - F.y0) * CELL;
  useL4Tex(m, 'l4_stone', { repeat: [Math.round(W / 0.86), Math.round(D / 0.86)], bump: 0.012 });
  const a = toWorld(F.x0, F.y1);
  const macroMap = { value: macro(F, spots, lines) };
  const box4 = { value: new THREE.Vector4(a.x, a.z, W, D) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMacro = macroMap;
    sh.uniforms.uBox4 = box4;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uBox4;\nvarying vec2 vField;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvField = ((modelMatrix * vec4(position, 1.0)).xz - uBox4.xy) / uBox4.zw;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uMacro;
varying vec2 vField;
vec4 slab4(vec2 id) { vec4 p = fract(vec4(id.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); p += dot(p, p.wzxy + 33.33); return fract((p.xxyz + p.yzzw) * p.zywx); }
/** 一块石板取图上四块里的一块，横竖各翻或不翻 */
vec2 lay4(vec2 uv) {
  vec2 c = uv * 2.0, id = floor(c), f = c - id;
  vec4 h = slab4(id);
  f = mix(f, 1.0 - f, step(0.5, h.xy));
  return (f + floor(h.zw * 2.0)) * 0.5;
}`)
      .replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec2 gx4 = dFdx(vMapUv), gy4 = dFdy(vMapUv);
  diffuseColor *= textureGrad(map, lay4(vMapUv), gx4, gy4);
  vec4 s4 = slab4(floor(vMapUv * 2.0) + 19.0);
  diffuseColor.rgb *= mix(vec3(0.74, 0.75, 0.78), vec3(1.2, 1.15, 1.06), s4.x) * mix(vec3(1.0), vec3(1.08, 0.98, 0.9), step(0.72, s4.y));
#endif
  vec3 mac4 = texture2D(uMacro, vec2(vField.x, 1.0 - vField.y)).rgb;
  float lum4 = dot(diffuseColor.rgb, vec3(0.333));
  // 缝和坑里先积土：同样多的土，低处先满
  float soil4 = smoothstep(0.25, 0.85, mac4.g * (1.35 - 5.0 * lum4));
  diffuseColor.rgb *= pow(mac4.r * 2.0, 1.35);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.052, 0.046, 0.024) * (0.5 + mac4.r), soil4 * 0.82);
  diffuseColor.rgb *= 1.0 + 0.3 * mac4.b;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor - 0.3 * mac4.b + 0.1 * soil4, 0.1, 1.0);')
      .replace('#include <bumpmap_pars_fragment>', `
#ifdef USE_BUMPMAP
uniform sampler2D bumpMap;
uniform float bumpScale;
vec2 dHdxy_fwd() {
  vec2 dx = dFdx(vBumpMapUv), dy = dFdy(vBumpMapUv);
  float h = bumpScale * textureGrad(bumpMap, lay4(vBumpMapUv), dx, dy).x;
  return vec2(bumpScale * textureGrad(bumpMap, lay4(vBumpMapUv + dx), dx, dy).x - h, bumpScale * textureGrad(bumpMap, lay4(vBumpMapUv + dy), dx, dy).x - h);
}
vec3 perturbNormalArb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection) {
  vec3 vSigmaX = normalize(dFdx(surf_pos.xyz)), vSigmaY = normalize(dFdy(surf_pos.xyz));
  vec3 R1 = cross(vSigmaY, surf_norm), R2 = cross(surf_norm, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDirection;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
#endif`);
  };
  m.customProgramCacheKey = () => 'l4-floor';
  return m;
}

/** 窗外那丛竹子吹进来的落叶：积在墙脚、栏杆根，石盘和辙上不落 */
export function fallenLeaves(F: Field, lines: [number, number, number, number][]): THREE.Mesh {
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const p: number[] = [], col: number[] = [], idx: number[] = [];
  const clear = (x: number, y: number) => {
    if (Math.hypot(x - DISC[0], y - DISC[1]) < 2.2 || Math.hypot(x - PARK.x, y - DISC[1]) < 1.7) return false;
    for (let d = 0; d <= ROUTE_LEN; d += 0.4) {
      const q = routeAt(d);
      if (Math.hypot(x - q.x, y - q.y) < 1.5) return false;
    }
    return !(Math.abs(x - PARK.x) < 1.4 && y < PARK.y + 1.2 && y > DISC[1]);
  };
  const M = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const TONE = [[0.2, 0.125, 0.045], [0.26, 0.17, 0.06], [0.13, 0.075, 0.03], [0.15, 0.15, 0.055], [0.3, 0.21, 0.09]];
  const leaf = (x: number, y: number, h: number) => {
    const L = 0.075 + rnd() * rnd() * 0.13, W = L * (0.1 + rnd() * 0.05);
    const up = 0.1 + rnd() * 0.5;
    const w = toWorld(x, y);
    e.set((rnd() - 0.5) * 0.35, rnd() * 6.28, (rnd() - 0.5) * 0.5);
    M.compose(v.set(w.x, TOP + h + 0.004 + rnd() * 0.005, w.z), q.setFromEuler(e), new THREE.Vector3(1, 1, 1));
    const base = p.length / 3;
    const c = TONE[Math.floor(rnd() * TONE.length)], k = 0.7 + rnd() * 0.6;
    // 五道横断面，中脉凹下去，两头翘
    const S = [[-1, 0.05], [-0.55, 0.85], [0, 1], [0.55, 0.62], [1, 0.03]];
    for (const [t, ww] of S) for (const s of [-1, 0, 1]) {
      v.set(t * L, up * 0.012 * t * t + (s ? 0.35 * W * ww : 0), s * W * ww).applyMatrix4(M);
      p.push(v.x, v.y, v.z);
      const f = s ? 1 : 0.72;
      col.push(c[0] * k * f, c[1] * k * f, c[2] * k * f);
    }
    for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < 2; j++) {
      const a = base + i * 3 + j;
      idx.push(a, a + 1, a + 4, a, a + 4, a + 3);
    }
  };
  let n = 0;
  for (let k = 0; k < 1200 && n < 95; k++) {
    let x: number, y: number;
    const pick = rnd();
    if (pick < 0.45) {
      const l = lines[Math.floor(rnd() * lines.length)], t = rnd();
      x = l[0] + (l[2] - l[0]) * t + (rnd() - 0.5) * 0.9;
      y = l[1] + (l[3] - l[1]) * t + (rnd() - 0.5) * 0.9;
    } else if (pick < 0.88) {
      const s = Math.floor(rnd() * 4), d = 0.12 + Math.pow(rnd(), 2) * 1.6, t = rnd();
      x = s < 2 ? (s ? F.x1 - d : F.x0 + d) : F.x0 + t * (F.x1 - F.x0);
      y = s < 2 ? F.y0 + t * (F.y1 - F.y0) : s === 2 ? F.y0 + d : F.y1 - d;
    } else {
      x = F.x0 + rnd() * (F.x1 - F.x0);
      y = F.y0 + rnd() * (F.y1 - F.y0);
    }
    if (x < F.x0 + 0.1 || x > F.x1 - 0.1 || y < F.y0 + 0.1 || y > F.y1 - 0.1 || !clear(x, y)) continue;
    leaf(x, y, 0);
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }));
  m.name = 'leaves4';
  return m;
}

/** 车底下一团接触的暗：车是动的，跟着车走 */
export function underShade(w: number, l: number, a: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  g.filter = 'blur(15px)';
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(32, 32, 64, 64, 22);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ color: 0x050302, alphaMap: t, transparent: true, opacity: a, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 2;
  m.name = 'underShade4';
  return m;
}
