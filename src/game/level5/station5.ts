import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, SUNLIT, variant } from '../mats';
import { lowSun } from '../study';
import { EDGE } from './logic';
import { Pile } from './craft5';
import { HOME, SEAT, SUN } from './size5';

/**
 * 第五关自己的一处位置：南窗下的镜案（WORLD「书斋里有什么」），和正午那道日光。案面高 0，东是 −X，南窗在 +Z。
 * 2026-12-24：案上只剩一只镜奁（lian5.ts）；八个镜座、照壁、围屏撤了。
 */
const SUN_POS = new THREE.Vector3(...SUN);

export interface Station5 {
  root: THREE.Group;
  /** 日光多亮 */
  setOn(k: number): void;
  /** 日头走到哪儿：-1 早上（光还在案西边）→ 0 正午，照在奁上 → 1 过午，往东挪开 */
  setHour(t: number): void;
  /** 窗口那道光柱让什么东西挡住：给一个「从 a 往 d 走，最多 len，碰着东西是多远」的函数 */
  stop(fn: (a: THREE.Vector3, d: THREE.Vector3, len: number) => number): void;
  /** 正迎着南窗看有几成：窗格光让一让，不在案面上糊成一片 */
  setGlare(k: number): void;
  /** 结局那一幕：满屋子亮起来（0..1） */
  setGlory(k: number): void;
  hour(): number;
  /** 正午有几成（日头正好照着奁） */
  noon(): number;
  /** 镜子折出来的那道光：从 a 到 b，两头多粗，多亮。照在两样东西上就给两截（最多两截），没有就给 null */
  beam(o: { a: THREE.Vector3; b: THREE.Vector3; ra: number; rb: number; k: number }[] | null): void;
  /** 影子落脚的地方反出来的那点光（世界坐标） */
  glow: THREE.PointLight;
  /** 日光照在镜面上的那一点 */
  spark: THREE.Sprite;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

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

/** 小光点（镜上的亮、镜背上停住的光斑） */
export function glowSprite(size: number, color = 0xfff0d0): THREE.Sprite {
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

export function buildStation5(ctx: Ctx): Station5 {
  const { stage, mats } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  stage.scene.add(root);

  // =====================================================================
  //  镜案：紫檀，案面 12.7 × 9.75，四足、牙板、冰盘沿；案面高 0
  // =====================================================================
  const zitan = variant(mats.woodDark, { color: SUNLIT, clearcoat: 0.3, clearcoatRoughness: 0.45 });
  const zitanEdge = variant(mats.woodDark, { color: SUNLIT, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  const W = EDGE.w - EDGE.e;
  const D = EDGE.s - EDGE.n;
  const CZ = (EDGE.s + EDGE.n) / 2;
  const top = box(W, 0.42, D, zitan, 0.05);
  top.position.set(0, -0.21, CZ);
  top.castShadow = false;
  root.add(top);
  const legs = new Pile();
  for (const [w, d, x, z] of [[W + 0.06, 0.16, 0, EDGE.s], [W + 0.06, 0.16, 0, EDGE.n], [0.16, D, EDGE.w, CZ], [0.16, D, EDGE.e, CZ]] as const) legs.block(zitanEdge, [w, 0.14, d], [x, -0.5, z], { c: 0.04 });
  for (const x of [EDGE.w - 0.45, EDGE.e + 0.45]) for (const z of [EDGE.s - 0.45, EDGE.n + 0.45]) legs.block(zitanEdge, [0.5, 8.6, 0.5], [x, -4.72, z], { c: 0.05 });
  for (const [w, d, x, z] of [[W - 1, 0.1, 0, EDGE.s - 0.42], [W - 1, 0.1, 0, EDGE.n + 0.42], [0.1, D - 1, EDGE.w - 0.42, CZ], [0.1, D - 1, EDGE.e + 0.42, CZ]] as const) legs.block(zitanEdge, [w, 0.9, d], [x, -0.95, z], { c: 0.03 });
  legs.build(root);

  // =====================================================================
  //  日光：一束照在奁顶的镜子上；一盏宽的弱光是窗格落在案南边的影
  // =====================================================================
  /** 正午时光落在哪儿：奁当中、镜子那么高 */
  const AT = V(HOME[0] + 0.02, SEAT.top + 2.3, HOME[2] + 0.1);
  const sun = new THREE.SpotLight(0xffdcaa, 0, 0, 0.036, 0.55, 0);
  sun.position.copy(SUN_POS);
  sun.target.position.copy(AT);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.01;
  sun.shadow.camera.near = 14;
  sun.shadow.camera.far = 46;
  root.add(sun, sun.target);
  const windowLight = new THREE.SpotLight(0xffd29a, 0, 0, WIN_A, 0.08, 0);
  windowLight.position.copy(SUN_POS).add(V(0, 1, 2));
  windowLight.target.position.set(0.6, 0, 28.6);
  windowLight.map = windowCookie(windowLight.position, windowLight.target.position);
  windowLight.castShadow = true;
  windowLight.shadow.mapSize.set(2048, 2048);
  windowLight.shadow.bias = -0.0004;
  windowLight.shadow.normalBias = 0.03;
  windowLight.shadow.camera.near = 8;
  windowLight.shadow.camera.far = 60;
  root.add(windowLight, windowLight.target);
  // 案面晒着日头，红木反上来的一层暖光：只有竖着的、朝下的面接得到
  const bounce = new THREE.HemisphereLight(0x000000, 0xffa877, 0);
  root.add(bounce);
  // 冷的天光：给漆、铜和玉一道冷边（第一关暖烛冷月在白天的替身）
  const sky = new THREE.DirectionalLight(0xd8ccb6, 0);
  sky.position.set(-6, 16, 10);
  sky.target.position.set(0, 0, 23);
  root.add(sky, sky.target);

  // 窗口进来的那道光柱（看得见浮尘）
  const shaftMat = beamMaterial(new THREE.Color(1.0, 0.72, 0.4));
  const shaft = new THREE.Group();
  for (const k of [1, 0.55]) {
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.05 * k, 0.62 * k, 1, 24, 1, true), shaftMat);
    cone.renderOrder = 6;
    shaft.add(cone);
  }
  const shaftDir = SUN_POS.clone().sub(AT).normalize();
  const shaftLen = SUN_POS.distanceTo(AT) * 0.62;
  let blocker: Parameters<Station5['stop']>[0] = (_a, _d, len) => len;
  let cut = 0;
  let shaftX = NaN;
  /** 光柱的下头停在哪儿 */
  const foot = new THREE.Vector3();
  const placeShaft = (p: THREE.Vector3) => {
    // 照不着奁的时候，光柱一直落到案面上
    const low = Math.min(1, Math.abs(hour) * 2) * (p.y / shaftDir.y);
    // 半路上叫盖子、奁身挡住了，就停在那儿
    const top = p.clone().addScaledVector(shaftDir, shaftLen - 0.1);
    const full = shaftLen + low;
    const len = blocker(top, shaftDir.clone().negate(), full);
    if (Math.abs(len - cut) < 0.01 && shaft.position.x === shaftX) return;
    cut = len;
    shaft.position.copy(top).addScaledVector(shaftDir, -len / 2);
    shaftX = shaft.position.x;
    shaft.quaternion.setFromUnitVectors(V(0, 1, 0), shaftDir);
    shaft.scale.set(1, len, 1);
    // 浮尘也只在光里
    foot.copy(top).addScaledVector(shaftDir, -Math.min(len, shaftLen));
    dust();
  };
  root.add(shaft);

  // =====================================================================
  //  镜子折出来的光柱、花影、镜上的亮点
  // =====================================================================
  const outs = [0, 1].map(() => {
    const mat = beamMaterial(new THREE.Color(1.0, 0.8, 0.5));
    return {
      mat,
      cones: [1, 0.5].map((k) => {
        const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
        m.renderOrder = 6;
        m.visible = false;
        root.add(m);
        return { m, k };
      }),
    };
  });
  const motes = moteCloud();
  root.add(motes.points);
  const glow = new THREE.PointLight(0xffe2ae, 0, 7, 2);
  root.add(glow);
  const spark = glowSprite(1.1, 0xfff2d6);

  let on = 0;
  let hour = -1;
  let glare = 0;
  let glory = 0;
  type Beam = NonNullable<Parameters<Station5['beam']>[0]>;
  let last: Beam = [];
  const dust = () => {
    const w = on * (1 - 0.7 * Math.min(1, Math.abs(hour)));
    const p = foot.clone();
    motes.place(w > 0.01 ? [{ a: p, b: p.clone().addScaledVector(shaftDir, shaftLen * 0.8), r0: 0.55, r1: 0.95, w: 0.55 * w }, ...last.map((o) => ({ a: o.a, b: o.b, r0: o.ra, r1: o.rb, w: 0.9 * o.k }))] : []);
  };
  const beam = (list: Beam | null) => {
    const had = last.length;
    last = (list ?? []).filter((o) => o.k > 0.004);
    outs.forEach(({ mat, cones }, i) => {
      const o = last[i];
      mat.uniforms.opacity.value = o ? 1.05 * o.k : 0;
      for (const { m, k } of cones) {
        m.visible = !!o;
        if (!o) continue;
        m.geometry.dispose();
        m.geometry = new THREE.CylinderGeometry(o.rb * k, o.ra * k, o.a.distanceTo(o.b), 24, 1, true);
        m.position.copy(o.a).lerp(o.b, 0.5);
        m.quaternion.setFromUnitVectors(V(0, 1, 0), o.b.clone().sub(o.a).normalize());
      }
    });
    if (had || last.length) dust();
  };

  const apply = () => {
    const h = Math.abs(hour);
    const spot = AT.clone().add(V(-1.1 * hour, 0, 0));
    sun.intensity = on * 7 * (1 - 0.75 * Math.min(1, h));
    sun.target.position.copy(spot);
    windowLight.intensity = on * 15 * (1 - 0.3 * h) * (1 - 0.88 * glare);
    windowLight.target.position.set(0.6 - 5.2 * hour, 0, 28.6);
    sky.intensity = on * 0.32;
    shaftMat.uniforms.opacity.value = on * (0.42 - 0.24 * Math.min(1, h) + 0.22 * glory);
    placeShaft(spot);
    bounce.intensity = on * 1.5 * (1 - 0.3 * h) * (1 + 1.5 * glory);
    const vis = on > 0.01;
    if (vis) {
      lowSun.at = windowLight;
      lowSun.gain = 0.3;
    }
    bounce.visible = shaft.visible = sun.visible = windowLight.visible = sky.visible = vis;
    if (!vis) beam(null);
    dust();
  };
  stage.onUpdate((_dt, t) => {
    if (!on) return;
    beamTime.value = t % 1000;
    placeShaft(AT.clone().add(V(-1.1 * hour, 0, 0)));
  });

  return {
    root,
    glow,
    spark,
    beam,
    hour: () => hour,
    noon: () => on * Math.max(0, 1 - Math.abs(hour) * 1.4),
    setOn(k) {
      on = k;
      root.visible = k > 0;
      apply();
    },
    setGlory(k) {
      glory = k;
      apply();
    },
    setGlare(k) {
      glare = k;
      apply();
    },
    stop(fn) {
      blocker = fn;
    },
    setHour(t) {
      hour = t;
      apply();
    },
  };
}
