import * as THREE from 'three';
import { Pile, place, turnedGeometry } from '../level3/craft3';
import { canvasTex, variant, type Mats } from '../mats';
import { padBox } from '../repair';
import { blurAt, FOCUS, spotAt } from './logic';
import { buildSui, SUI_R, chip } from './parts6';
import { LOW, MOUTH, polar, STAND_FAR, STAND_NEAR, STAND_Y, STOVE_R, STOVE_Y, WALL_LO } from './size6';
import { useL6Tex } from './tex6';

/**
 * 鼓身底下：托着鼓身的铜圈、小铜炉、炉前那条槽和槽里的小铜架、西窗斜下来的一道日光。
 * 光怎么走是真算的：日头来的方向和炉口的方向，镜子对半分；小铜架到炉口的远近，决定光斑缩到多小。
 */

/** 日头在哪个方向（和 station6 的斜阳同一个方向） */
export const TO_SUN = new THREE.Vector3(35.5, 14.4, 20).normalize();
/** 镜子到炉口多远，光正好缩成一点 */
const at0 = (s: number): THREE.Vector3 => STAND_FAR.clone().lerp(STAND_NEAR, s).setY(STAND_Y);
const FOCAL = at0(FOCUS).distanceTo(MOUTH);

export interface Lu {
  /** 小铜架（推着走的那一件）、圆圈的点区、整只架子的点区 */
  stand: THREE.Group;
  ringHit: THREE.Mesh;
  standHit: THREE.Mesh;
  /** 装上去的凹铜镜 */
  sui: THREE.Group;
  setStand(s: number): void;
  /** 日光折进炉口（0 … 1）；没装镜子时是 0 */
  setBeam(k: number): void;
  /** 炉火（0 … 1） */
  setFire(k: number): void;
  /** 炉沿上擦出一把火星 */
  spark(n?: number): void;
  /** 火绒上冒烟的地方 */
  tinder: THREE.Vector3;
  stoveHit: THREE.Mesh;
  /** 西窗那道光（关里关外一起开关） */
  setDay(k: number): void;
  update(dt: number): void;
}

const glowTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.45, 'rgba(255,255,255,0.72)');
    r.addColorStop(0.75, 'rgba(255,255,255,0.2)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    return (t = canvasTex(c));
  };
})();

/** 看得见的一道光：侧着看淡、顺着看亮，两头收 */
const beamMat = (color: number, fade: [number, number]): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, k: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 color; uniform float k; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ float f = abs(dot(normalize(vN), normalize(vV)));
        float a = k * f * f * smoothstep(0.0, ${fade[0].toFixed(2)}, vUv.y) * (1.0 - smoothstep(${(1 - fade[1]).toFixed(2)}, 1.0, vUv.y));
        gl_FragColor = vec4(color * a, a); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

/** 窗棂落在地上的那一小块亮 */
function patchCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.filter = 'blur(5px)';
  g.fillStyle = '#fff';
  g.fillRect(26, 34, 204, 188);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 1; i < 5; i++) g.fillRect(26 + i * 41 - 5, 20, 10, 220);
  g.fillRect(20, 118, 220, 11);
  return c;
}

/** 火：一片一片往上舔的火舌，中间白、边上橙 */
const flameMat = (): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, k: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying float vS; void main(){ vUv = uv; vec3 p = position; vS = p.x * 3.1 + p.z * 5.3 + normal.x * 7.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float t; uniform float k; varying vec2 vUv; varying float vS;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float y = vUv.y / max(0.05, k);
        float x = (vUv.x - 0.5) * 2.0;
        float w = n(vec2(vUv.x * 5.0 + vS, vUv.y * 3.4 - t * 2.6)) * 0.62 + n(vec2(vUv.x * 11.0 - vS, vUv.y * 7.0 - t * 4.4)) * 0.38;
        float body = (1.0 - y) * 1.25 - abs(x) * (0.55 + y * 0.8) + (w - 0.5) * 1.15 * (0.25 + y);
        float a = smoothstep(0.02, 0.5, body) * smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.8, abs(x));
        vec3 c = mix(vec3(1.0, 0.26, 0.05), vec3(1.0, 0.72, 0.3), smoothstep(0.25, 0.85, body));
        gl_FragColor = vec4(c * a * 1.25 * min(1.0, k * 2.0), a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

export function buildLu(mats: Mats, root: THREE.Group, wood: THREE.Material, camera: THREE.Camera): Lu {
  const p = new Pile();

  // =====================================================================
  //  托着鼓身的铜圈：四条弯腿，圈上一溜滚珠
  // =====================================================================
  const RR = 3.42;
  p.turned(mats.bronzeDark, [[RR - 0.12, -0.05], [RR + 0.1, -0.05], [RR + 0.12, -0.03], [RR + 0.12, 0.03], [RR + 0.1, 0.05], [RR - 0.12, 0.05], [RR - 0.12, -0.05]], [0, WALL_LO - 0.2, 0], 'y', 96);
  for (let i = 0; i < 36; i++) {
    const at = polar(i * 10 + 5, RR, WALL_LO - 0.1);
    p.add(mats.gold, new THREE.SphereGeometry(0.055, 8, 6), place([at.x, at.y, at.z]));
  }
  for (const d of [180 - 62, 180 + 62, 46, -46]) {
    const at = polar(d, 1);
    const pts = [[RR, WALL_LO - 0.24], [RR + 0.16, 1.18], [RR + 0.06, 0.72], [RR + 0.12, 0.3], [RR + 0.34, 0.1], [RR + 0.5, 0.07]].map(([r, y]) => new THREE.Vector3(at.x * r, y, at.z * r));
    const curve = new THREE.CatmullRomCurve3(pts);
    p.add(mats.bronze, new THREE.TubeGeometry(curve, 26, 0.1, 10));
    p.ball(mats.bronze, 0.15, [at.x * (RR + 0.5), 0.09, at.z * (RR + 0.5)], [1.3, 0.62, 1.3]);
    p.hoop(mats.gold, 0.108, 0.018, [at.x * (RR + 0.09), 1.05, at.z * (RR + 0.09)], 'y', 18, 6);
    p.ball(mats.gold, 0.06, [at.x * (RR + 0.24), 1.3, at.z * (RR + 0.24)]);
  }

  // =====================================================================
  //  小铜炉：三足、鼓腹、敞口，正面开着一扇小门，里头搁着火绒
  // =====================================================================
  {
    const R = STOVE_R;
    const H = STOVE_Y;
    // 正面留出炉口：腹身分成炉门以外的一整圈，和门上头、门底下两条
    const open = 0.32;
    const wallPts: [number, number][] = [[R - 0.42, 0.2], [R - 0.12, 0.28], [R + 0.02, 0.5], [R - 0.02, 0.72], [R - 0.16, 0.84], [R - 0.12, 0.9], [R + 0.02, H - 0.05], [R + 0.05, H], [R - 0.08, H], [R - 0.2, 0.84]];
    // 炉身：错金的远山和云（贴图 l6_lu，绕一圈五遍，只取底下有山的那一截）；到之前是素铜
    const pot = variant(mats.bronze, { color: new THREE.Color(1.1, 0.92, 0.7), roughness: 0.55 });
    useL6Tex(pot, 'l6_lu', { bump: 5 });
    const lathe = (pts: [number, number][], from: number, len: number) => {
      const g = turnedGeometry(pts, 56, from, len);
      const at = g.attributes.position;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, ((from + uv.getX(i) * len) / (Math.PI * 2)) * 5, (at.getY(i) - 0.2) / 2.16);
      p.add(pot, g);
    };
    // LatheGeometry 的 phi 从 +Z 起往 +X 走；炉口在 +Z 正中
    lathe(wallPts, open, Math.PI * 2 - open * 2);
    lathe([[R - 0.42, 0.2], [R - 0.18, 0.26], [R - 0.14, 0.33], [R - 0.2, 0.33]], -open, open * 2);
    lathe([[R - 0.1, 0.8], [R - 0.16, 0.84], [R - 0.12, 0.9], [R + 0.02, H - 0.05], [R + 0.05, H], [R - 0.08, H], [R - 0.2, 0.84]], -open, open * 2);
    // 里壁、炉底、灰
    p.turned(mats.iron, [[R - 0.2, 0.86], [R - 0.1, 0.7], [R - 0.08, 0.5], [R - 0.2, 0.32], [0, 0.26]], [0, 0, 0], 'y', 48, open, Math.PI * 2 - open * 2);
    p.turned(mats.iron, [[R - 0.12, 0.3], [0, 0.3]], [0, 0, 0], 'y', 40);
    p.hoop(mats.gold, R + 0.045, 0.02, [0, H - 0.01, 0], 'y', 72, 6);
    // 炉口一圈铜框、两扇开着的小门
    for (const sx of [-1, 1]) {
      const a = sx * open;
      const at: [number, number, number] = [Math.sin(a) * (R + 0.0), 0.56, Math.cos(a) * (R + 0.0)];
      p.add(mats.gold, chip(0.06, 0.5, 0.1), place(at, [0, a, 0]));
      const m = place(at, [0, a + sx * 1.9, 0]);
      p.add(mats.bronze, chip(0.5, 0.46, 0.045), m.clone().multiply(place([-sx * 0.27, 0, 0])));
      for (const x of [0.13, 0.27, 0.41]) p.add(mats.iron, chip(0.045, 0.28, 0.05), m.clone().multiply(place([-sx * x, 0.01, 0.002])));
      p.add(mats.gold, new THREE.SphereGeometry(0.035, 10, 8), m.clone().multiply(place([-sx * 0.47, 0, 0.04])));
    }
    // 三足
    for (let i = 0; i < 3; i++) {
      const at = polar(i * 120 + 60, R - 0.35);
      p.turned(mats.bronze, [[0, 0], [0.16, 0], [0.17, 0.05], [0.1, 0.12], [0.13, 0.24], [0.2, 0.34], [0, 0.36]], [at.x, 0, at.z], 'y', 16);
    }
    // 火绒：一团松松的草绒，几根细柴
    const tuft = new THREE.MeshStandardMaterial({ color: 0x8d7448, roughness: 1 });
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 0.3 * Math.sqrt(rnd());
      const g = new THREE.TorusGeometry(0.05 + rnd() * 0.11, 0.007, 4, 10, 2 + rnd() * 3);
      p.add(tuft, g, place([MOUTH.x + Math.cos(a) * r, 0.4 + rnd() * 0.2, MOUTH.z - 0.28 + Math.sin(a) * r * 0.7], [rnd() * 6, rnd() * 6, rnd() * 6]));
    }
    for (let i = 0; i < 7; i++) p.add(mats.woodDark, new THREE.CylinderGeometry(0.035, 0.045, 1.1 + rnd() * 0.4, 7), place([(rnd() - 0.5) * 0.7, 0.4 + rnd() * 0.12, 0.35 + (rnd() - 0.5) * 0.5], [Math.PI / 2 - 0.15 + rnd() * 0.3, rnd() * 3, 0]));
  }

  // =====================================================================
  //  炉前的槽：两道铜轨，中间一道木底
  // =====================================================================
  const run = STAND_NEAR.clone().sub(STAND_FAR);
  const len = run.length();
  const yaw = Math.atan2(run.x, run.z);
  {
    const mid = STAND_FAR.clone().lerp(STAND_NEAR, 0.5);
    const m = place([mid.x, 0, mid.z], [0, yaw, 0]);
    // 槽底是素木，不上漆：上了漆一侧光就泛蓝
    const bed = variant(mats.woodDark, { color: new THREE.Color(1.5, 1.2, 0.95), roughness: 0.92, clearcoat: 0 } as THREE.MeshPhysicalMaterialParameters);
    p.add(bed, chip(0.66, 0.07, len + 1.0), m.clone().multiply(place([0, 0.035, 0])));
    for (const x of [-0.29, 0.29]) p.add(mats.bronze, chip(0.07, 0.12, len + 1.0), m.clone().multiply(place([x, 0.09, 0])));
    for (const z of [-1, 1]) {
      p.add(mats.bronze, chip(0.66, 0.16, 0.08), m.clone().multiply(place([0, 0.08, (z * (len + 1.0)) / 2])));
      for (const x of [-0.29, 0.29]) p.add(mats.gold, new THREE.SphereGeometry(0.05, 10, 6), m.clone().multiply(place([x, 0.16, (z * (len + 1.0)) / 2])));
    }
  }
  p.build(root);

  // =====================================================================
  //  小铜架：槽里的底座、一根细柱、一只圆圈。圈的朝向对半分开日头和炉口
  // =====================================================================
  const stand = new THREE.Group();
  root.add(stand);
  const toMouth = MOUTH.clone().sub(at0(FOCUS)).normalize();
  const normal = TO_SUN.clone().add(toMouth).normalize();
  const cradle = new THREE.Group();
  cradle.position.y = STAND_Y;
  cradle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  stand.add(cradle);
  {
    const q = new Pile();
    q.add(mats.bronze, chip(0.46, 0.13, 0.62), place([0, 0.13, 0], [0, yaw, 0]));
    q.add(mats.gold, chip(0.5, 0.03, 0.66), place([0, 0.2, 0], [0, yaw, 0]));
    q.turned(mats.bronze, [[0, 0.2], [0.14, 0.2], [0.15, 0.24], [0.07, 0.32], [0.045, 0.4], [0.06, STAND_Y - SUI_R - 0.2], [0.09, STAND_Y - SUI_R - 0.13], [0.05, STAND_Y - SUI_R - 0.04], [0, STAND_Y - SUI_R - 0.04]], [0, 0, 0], 'y', 18);
    q.build(stand);
    const r = new Pile();
    r.hoop(mats.bronze, SUI_R + 0.05, 0.042, [0, 0, 0], 'z', 56, 9);
    r.hoop(mats.gold, SUI_R + 0.05, 0.014, [0, 0, 0.044], 'z', 56, 6);
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
      r.add(mats.gold, chip(0.05, 0.1, 0.1), place([Math.cos(a) * (SUI_R + 0.01), Math.sin(a) * (SUI_R + 0.01), 0.02], [0, 0, a - Math.PI / 2]));
    }
    r.build(cradle);
  }
  const sui = buildSui(mats);
  cradle.add(sui);
  const ringHit = padBox(1.15, 1.15, 0.5, [0, 0, 0], cradle);
  const standHit = padBox(1.1, 1.75, 1.1, [0, 0.8, 0], stand);

  // =====================================================================
  //  光：窗里斜下来的一道（一直在）、镜子折出去的一束（装上才有）
  // =====================================================================
  const day = new THREE.Group();
  root.add(day);
  const shaftMat = beamMat(0xffb060, [0.25, 0.5]);
  {
    const mid = STAND_FAR.clone().lerp(STAND_NEAR, 0.45);
    const L = 15;
    const g = new THREE.CylinderGeometry(1.25, 1.12, L, 24, 1, true);
    for (const k of [1, 0.62]) {
      const m = new THREE.Mesh(g, shaftMat);
      m.scale.set(k, 1, k);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), TO_SUN);
      m.position.copy(mid).addScaledVector(TO_SUN, L / 2 + 0.2);
      m.renderOrder = 6;
      day.add(m);
    }
    const patch = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: canvasTex(patchCanvas()), color: 0xffa95c, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    // 斜着落地，拉长了
    patch.scale.set(5.6, 1, 2.9);
    patch.rotation.y = Math.atan2(-TO_SUN.z, TO_SUN.x);
    patch.position.copy(mid).setY(0.02);
    patch.renderOrder = 2;
    day.add(patch);
    patch.name = 'patch';
  }
  const beam = new THREE.Group();
  root.add(beam);
  const coneMat = beamMat(0xffe0a8, [0.0, 0.0]);
  // 单位长的圆台，粗细每次现摆：镜面到炉口
  const cone = new THREE.Mesh(new THREE.BufferGeometry(), coneMat);
  cone.renderOrder = 7;
  cone.frustumCulled = false;
  beam.add(cone);
  const spot = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xffdca0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true }));
  spot.renderOrder = 8;
  beam.add(spot);
  // 镜面上映着的一小块日头：贴着镜面，不朝镜头转
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xffd28a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  glint.position.set(-0.07, 0.06, 0.05);
  glint.scale.setScalar(0.2);
  glint.renderOrder = 8;
  cradle.add(glint);
  // 光里的浮尘：每粒记着在光锥里的位置（沿着走几成、绕哪个角、离轴心几成）
  const MOTES = 90;
  const mote = Array.from({ length: MOTES }, () => ({ u: Math.random(), a: Math.random() * 6.28, r: Math.sqrt(Math.random()) * 0.94, v: 0.008 + Math.random() * 0.03, w: (Math.random() - 0.5) * 0.5 }));
  const motePos = new Float32Array(MOTES * 3);
  const moteGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(motePos, 3).setUsage(THREE.DynamicDrawUsage));
  const moteMat = new THREE.PointsMaterial({ map: glowTex(), color: 0xffd9a0, size: 0.045, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  motes.renderOrder = 8;
  beam.add(motes);
  let sNow = 0;
  let bNow = 0;
  const SEG = 20;
  const conePos = new Float32Array((SEG + 1) * 3 * 3);
  const coneNor = new Float32Array((SEG + 1) * 3 * 3);
  const coneUv = new Float32Array((SEG + 1) * 3 * 2);
  {
    const idx: number[] = [];
    for (let r = 0; r < 2; r++) for (let i = 0; i < SEG; i++) {
      const a = r * (SEG + 1) + i;
      idx.push(a, a + 1, a + SEG + 1, a + SEG + 1, a + 1, a + SEG + 2);
    }
    cone.geometry.setIndex(idx);
    cone.geometry.setAttribute('position', new THREE.BufferAttribute(conePos, 3));
    cone.geometry.setAttribute('normal', new THREE.BufferAttribute(coneNor, 3));
    cone.geometry.setAttribute('uv', new THREE.BufferAttribute(coneUv, 2));
  }
  /** 浮尘漂到哪儿了：照这一刻光锥的样子摆 */
  let drift = (_dt: number): void => {};
  const layBeam = () => {
    beam.visible = glint.visible = bNow > 0.003;
    if (!beam.visible) return;
    const from = at0(sNow);
    const dir = MOUTH.clone().sub(from);
    const D = dir.length();
    dir.normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, side);
    // 光从镜沿收到焦点，过了焦点又散开；落到炉口有多大，照 spotAt（字幕也照它）
    const w = spotAt(sNow);
    const rim = SUI_R - 0.06;
    const mid = D > FOCAL ? FOCAL : D * 0.5;
    const wide = (d: number) => (D > FOCAL ? (d < FOCAL ? rim + (0.045 - rim) * (d / FOCAL) : 0.045 + (w - 0.045) * ((d - FOCAL) / (D - FOCAL))) : rim + (w - rim) * (d / D));
    const rows = [0, mid, D];
    rows.forEach((d, r) => {
      const wd = wide(d);
      for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        const v = from.clone().addScaledVector(dir, d).addScaledVector(n, wd);
        const o = (r * (SEG + 1) + i) * 3;
        conePos.set([v.x, v.y, v.z], o);
        coneNor.set([n.x, n.y, n.z], o);
        coneUv.set([i / SEG, r / 2], (r * (SEG + 1) + i) * 2);
      }
    });
    for (const k of ['position', 'normal', 'uv']) cone.geometry.attributes[k].needsUpdate = true;
    coneMat.uniforms.k.value = 0.21 * bNow;
    // 光斑：越小越亮，缩成一点时炸白；大片的落在炉子外脸上，淡淡的
    spot.position.copy(MOUTH).addScaledVector(dir, -0.04 - 0.5 * blurAt(sNow));
    spot.scale.setScalar(w * 1.08 + 0.05);
    (spot.material as THREE.MeshBasicMaterial).opacity = bNow * Math.min(1, 0.2 + 0.011 / (w * w));
    glint.material.opacity = 0.4 * bNow;
    moteMat.opacity = 0.55 * bNow;
    const p1 = new THREE.Vector3();
    drift = (dt) => {
      mote.forEach((m, i) => {
        m.u = (m.u + m.v * dt) % 1;
        m.a += m.w * dt;
        const r = wide(m.u * D) * m.r;
        p1.copy(from).addScaledVector(dir, m.u * D).addScaledVector(side, Math.cos(m.a) * r).addScaledVector(up, Math.sin(m.a) * r);
        motePos.set([p1.x, p1.y, p1.z], i * 3);
      });
      moteGeo.attributes.position.needsUpdate = true;
    };
  };

  // =====================================================================
  //  火、火星
  // =====================================================================
  const fm = flameMat();
  const flames = new THREE.Group();
  root.add(flames);
  {
    const g = new THREE.PlaneGeometry(2.5, 1.15).translate(0, 0.575, 0);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(g, fm);
      m.rotation.y = (i * Math.PI) / 4 + 0.2;
      m.position.set(0, 0.4, 0.1);
      m.renderOrder = 6;
      flames.add(m);
    }
    // 炉口里那一小把
    const s2 = new THREE.PlaneGeometry(0.9, 0.62).translate(0, 0.31, 0);
    for (const a of [0, 1.2]) {
      const m = new THREE.Mesh(s2, fm);
      m.rotation.y = a;
      m.position.set(MOUTH.x, 0.42, MOUTH.z - 0.3);
      m.renderOrder = 6;
      flames.add(m);
    }
    flames.visible = false;
  }
  const EMBER = new THREE.Color(0xff8a3c);
  const fireLamp = new THREE.PointLight(EMBER, 0, 9, 2);
  const FIRE_AT = new THREE.Vector3(0, 1.05, 2.1);
  fireLamp.position.copy(FIRE_AT);
  root.add(fireLamp);
  let fire = 0;
  /** 炉子没着的时候，这盏灯当地上那片日光返上来的光：钻进鼓身底下，照亮叶轮的正面、豁口和小炉，开局就看得清是谁推谁 */
  const BOUNCE = new THREE.Vector3(-0.3, 1.95, 3.05);
  let day0 = 1;
  /** 火星迸出来的那一下，照亮炉沿 */
  let flash = 0;
  const SN = 140;
  const sp = { p: new Float32Array(SN * 3), v: new Float32Array(SN * 3), a: new Float32Array(SN) };
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp.p, 3));
  sg.setAttribute('alpha', new THREE.BufferAttribute(sp.a, 1));
  const sparks = new THREE.Points(
    sg,
    new THREE.ShaderMaterial({
      vertexShader: `attribute float alpha; varying float vA; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = (70.0 + 130.0 * alpha) / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = (1.0 - d) * vA; if (a < 0.01) discard; gl_FragColor = vec4(mix(vec3(1.0, 0.22, 0.02), vec3(1.0, 0.46, 0.1), a) * a * 2.4, a); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sparks.frustumCulled = false;
  sparks.visible = false;
  sparks.renderOrder = 9;
  root.add(sparks);
  let sn = 0;
  const toss = (at: THREE.Vector3, v: THREE.Vector3) => {
    const i = sn++ % SN;
    sp.p.set([at.x, at.y, at.z], i * 3);
    sp.v.set([v.x, v.y, v.z], i * 3);
    sp.a[i] = 1;
    sparks.visible = true;
  };
  /** 擦着的那一处 */
  const rub = polar(LOW, STOVE_R + 0.04, STOVE_Y + 0.03);
  const rubLamp = polar(LOW, STOVE_R + 0.7, STOVE_Y - 0.25);
  const stoveHit = padBox(3.6, 1.1, 1.6, [0, 0.55, 1.1], root);
  let t = 0;

  const api: Lu = {
    stand,
    ringHit,
    standHit,
    sui,
    tinder: MOUTH.clone().add(new THREE.Vector3(0, 0.02, -0.2)),
    stoveHit,
    setStand(v) {
      sNow = v;
      stand.position.copy(STAND_FAR).lerp(STAND_NEAR, v);
      layBeam();
    },
    setBeam(k) {
      bNow = k;
      layBeam();
    },
    setFire(k) {
      fire = k;
      flames.visible = k > 0.01;
      fm.uniforms.k.value = 0.72 * k;
    },
    spark(n = 14) {
      flash = 1;
      for (let i = 0; i < n; i++) {
        const out = rub.clone().setY(0).normalize();
        const q = 1.8 + Math.random() * 3.4;
        const side = (Math.random() - 0.5) * 1.6;
        toss(
          rub.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.2, -0.16, (Math.random() - 0.5) * 0.2)).addScaledVector(out, 0.35),
          new THREE.Vector3(out.x * q + out.z * side, 0.2 + Math.random() * 1.5, out.z * q - out.x * side),
        );
      }
    },
    setDay(k) {
      day0 = k;
      shaftMat.uniforms.k.value = 0.1 * k;
      (day.children[2] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.34 * k;
      day.visible = k > 0.01;
    },
    update(dt) {
      t += dt;
      flash = Math.max(0, flash - dt * 4.5);
      if (fire > 0.01) {
        fm.uniforms.t.value = t;
        fireLamp.position.copy(FIRE_AT);
        fireLamp.color.copy(EMBER);
        fireLamp.intensity = 36 * fire * (0.86 + 0.09 * Math.sin(t * 13) + 0.07 * Math.sin(t * 23 + 1));
        if (Math.random() < dt * 5 * fire) toss(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.9, 1 + Math.random() * 0.6), new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.2 + Math.random(), 0.4 + Math.random() * 0.5));
      } else {
        // 擦出火星的那一下，灯挪到擦着的地方亮一下，再退回去
        fireLamp.position.copy(BOUNCE).lerp(rubLamp, Math.sqrt(flash));
        fireLamp.color.setHex(0xffb070).lerp(EMBER, flash);
        fireLamp.intensity = 17 * day0 * (1 - flash) + 34 * flash;
      }
      if (sparks.visible) {
        let live = false;
        for (let i = 0; i < SN; i++) {
          if (sp.a[i] <= 0) continue;
          live = true;
          sp.v[i * 3 + 1] -= 4.2 * dt;
          for (let e = 0; e < 3; e++) sp.p[i * 3 + e] += sp.v[i * 3 + e] * dt;
          sp.a[i] = Math.max(0, sp.a[i] - dt * 1.7);
          if (sp.p[i * 3 + 1] < 0.02) sp.a[i] = 0;
        }
        sg.attributes.position.needsUpdate = true;
        sg.attributes.alpha.needsUpdate = true;
        sparks.visible = live;
      }
      if (beam.visible) {
        spot.quaternion.copy(camera.quaternion);
        drift(dt);
      }
    },
  };
  api.setStand(0);
  api.setBeam(0);
  return api;
}
