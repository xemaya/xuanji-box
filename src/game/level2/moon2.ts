import * as THREE from 'three';
import { clamp } from '../../engine/tween';
import { beamMat } from '../finaleFx';
import { canvasTex } from '../mats';
import { RING_VIEW, type L2Env } from './env2';
import { L2_FLAG, lightThrough, ringsFacing } from './logic';
import { gapHalf } from './rings2';
import { BEV, RING_H, RING_R } from './size2';
import type { Turn } from './turn2';

/** 月光停在哪儿：各道环的外壁（从外往里）；都穿过去就到玉衡的口上 */
const REACH = [RING_R[2][1] + 0.02, RING_R[1][1] + 0.02, RING_R[0][1] + 0.02, 1.43] as const;

/**
 * 月光：东窗的月光平着射来，照在最外面那道环上；一道缺口对上，它就往里进一层。
 * 外头那一大段是从窗里斜下来的一束；进了环，光收得又细又亮，过一层换一档，停在哪道环上，哪儿就有一团亮斑。
 */
export function setupMoon(env: L2Env, turn: Turn) {
  const { ctx, has, active, arm } = env;
  const { hud, sfx, rig, stage } = ctx;
  const C = arm.centre;
  const scene = stage.scene;
  const { toMoon } = turn;

  // ---------- 外头那一束：一根芯，一层雾 ----------
  const core = beamMat(new THREE.Color(0.72, 0.86, 1.15).multiplyScalar(1.3), 1.5, 0.12, 0.004);
  const haze = beamMat(new THREE.Color(0.4, 0.58, 0.95).multiplyScalar(0.55), 2.2, 0.4, 0.02);
  const beam = new THREE.Group();
  scene.add(beam);
  const LEN = 30;
  for (const [r0, r1, m] of [[0.07, 0.16, core], [0.13, 0.42, haze]] as const) {
    // +Y 朝月亮那头；着色器在 v = 1 那头收淡，正好淡进窗里
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, LEN, 24, 1, true).translate(0, LEN / 2, 0), m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.userData.fx = true;
    beam.add(mesh);
  }

  // ---------- 进了环的三段：一段比一段细、亮，段与段在环壁上接一只光环 ----------
  const W = [0.074, 0.066, 0.056];
  const segs = [0, 1, 2].map((i) => {
    const mat = beamMat(new THREE.Color(0.78, 0.94, 1.22).multiplyScalar(1.5 + 0.55 * i), 1.1, 0.08, 0.001);
    const wrap = beamMat(new THREE.Color(0.42, 0.62, 1.0).multiplyScalar(0.7 + 0.25 * i), 2.0, 0.3, 0.004);
    const g = new THREE.Group();
    for (const [r, m] of [[W[i], mat], [W[i] * 2.1, wrap]] as const) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.1, r, 1, 20, 1, true).translate(0, 0.5, 0), m);
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
      mesh.userData.fx = true;
      g.add(mesh);
    }
    scene.add(g);
    return { g, mat, wrap };
  });

  const glowTex = (stops: [number, string][]) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, col] of stops) gr.addColorStop(k, col);
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return canvasTex(c);
  };
  const dotTex = glowTex([[0, 'rgba(255,255,255,1)'], [0.22, 'rgba(214,232,255,0.7)'], [0.55, 'rgba(140,180,255,0.16)'], [1, 'rgba(120,160,255,0)']]);
  const sprite = (k: number) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: new THREE.Color(1.3, 1.45, 1.8).multiplyScalar(k), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    m.renderOrder = 7;
    m.userData.fx = true;
    scene.add(m);
    return m;
  };
  /** 光停住的地方一团亮斑；穿过去的每道缺口里各一粒 */
  const dot = sprite(1);
  const gates = [0, 1, 2].map(() => sprite(0.75));
  // 照亮停住处的铜
  const spot = new THREE.PointLight(0x9fc4ff, 0, 1.5, 1.6);
  scene.add(spot);

  // ---------- 哪道环的缺口对着月光，月光就从缺口两边顺着环面漫过去，一整道都亮 ----------
  const runs = arm.rings.map((ring, k) => {
    const [r0, r1] = RING_R[k];
    const y = RING_H[k] + BEV + 0.006;
    const hf = gapHalf(k);
    const geo = new THREE.RingGeometry(r0 - 0.012, r1 + 0.012, 160, 1, -Math.PI / 2 + hf, Math.PI * 2 - hf * 2).rotateX(-Math.PI / 2);
    // 离缺口多远（弧度，两边都从 0 数到 π）、横着在哪儿
    const pos = geo.attributes.position;
    const far = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      far[i * 2] = Math.abs(Math.atan2(pos.getX(i), pos.getZ(i)));
      far[i * 2 + 1] = i < pos.count / 2 ? 0 : 1;
    }
    geo.setAttribute('aFar', new THREE.BufferAttribute(far, 2));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uFill: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(0.55, 0.78, 1.25) } },
      vertexShader: `attribute vec2 aFar; varying float vFar; varying float vSide;
        void main() { vFar = aFar.x; vSide = aFar.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float uFill, uTime; uniform vec3 uColor; varying float vFar, vSide;
        void main() {
          float e = uFill * 3.5;
          float body = smoothstep(e, e - 0.5, vFar) * step(0.001, uFill);
          float head = exp(-pow((vFar - e + 0.2) * 5.0, 2.0)) * (1.0 - smoothstep(0.8, 1.0, uFill));
          // 环面淡淡一层，内外两沿各一道亮线
          float s = abs(vSide * 2.0 - 1.0);
          float line = 0.3 + 1.1 * smoothstep(0.62, 0.9, s) * (1.0 - smoothstep(0.93, 1.0, s));
          float flow = 0.86 + 0.14 * sin(vFar * 9.0 - uTime * 2.2);
          gl_FragColor = vec4(uColor * (body * flow * (1.25 - 0.18 * vFar) + head * 1.6) * line, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.renderOrder = 5;
    m.userData.fx = true;
    m.raycast = () => {};
    m.visible = false;
    ring.add(m);
    return { m, mat, fill: 0 };
  });

  /** 光停在离环心多远：跟着穿过的环数滑过去 */
  let reach: number = REACH[lightThrough(turn.at())];
  let shine = 0;
  /** 终章开头：光沿着玉衡一直照到环心 */
  let entering = false;

  // ---------- 镜下：光该走的整条路，和三个缺口发亮的边 ----------
  const lensMat = (c: HTMLCanvasElement, k = 1.6) => ctx.lens.glowMat(canvasTex(c), 0x8fe9ff, k);
  const guide = new THREE.Group();
  {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 32;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 6, 12, 20, 8);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.16).rotateX(-Math.PI / 2), lensMat(c));
    m.position.set(2.1, 0.24, 0);
    guide.add(m);
    guide.rotation.y = turn.beta - Math.PI / 2;
    arm.axis.add(guide);
    ctx.lens.add(m);
  }
  arm.rings.forEach((ring, k) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#fff';
    g.lineWidth = 12;
    g.strokeRect(14, 14, 100, 100);
    const [r0, r1] = RING_R[k];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.44, r1 - r0 + 0.06).rotateX(-Math.PI / 2), lensMat(c, 2));
    m.position.set(0, 0.17, (r0 + r1) / 2);
    ring.add(m);
    ctx.lens.add(m);
  });

  /** 缺口正对月光的那一道，两侧包金亮起冷光 */
  const GOLD = new THREE.Color(0xffb44a);
  const MOON = new THREE.Color(0x9cc8ff);
  const lead = [0, 0, 0];
  const UP = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, toMoon);
  beam.quaternion.copy(q);
  beam.position.copy(C).addScaledVector(toMoon, REACH[0]);
  segs.forEach(({ g }) => g.quaternion.copy(q));
  gates.forEach((m, i) => m.position.copy(C).addScaledVector(toMoon, (RING_R[2 - i][0] + RING_R[2 - i][1]) / 2));
  const lay = () => {
    // 三段各管一道环：从这道环的外壁，到光停住的地方（或者下一道环的外壁）
    for (let i = 0; i < 3; i++) {
      const a = REACH[i];
      const b = Math.max(reach, i === 2 ? 0 : REACH[i + 1]);
      const len = a - b;
      const { g } = segs[i];
      g.visible = shine > 0.01 && len > 0.004;
      if (!g.visible) continue;
      g.position.copy(C).addScaledVector(toMoon, b);
      g.scale.y = len;
    }
    dot.position.copy(C).addScaledVector(toMoon, reach + 0.03);
    spot.position.copy(C).addScaledVector(toMoon, reach + 0.16);
  };

  let told = false;
  const toldLit = [false, false, false];
  let was = lightThrough(turn.at());
  stage.onUpdate((dt, t) => {
    const want = active() && has(L2_FLAG.level) ? 1 : 0;
    if (shine < 0.001 && !want) {
      shine = 0;
      beam.visible = dot.visible = spot.visible = false;
      segs.forEach(({ g }) => (g.visible = false));
      gates.forEach((g) => (g.visible = false));
      runs.forEach(({ m }) => (m.visible = false));
      return;
    }
    shine += (want - shine) * Math.min(1, dt * 1.1);
    // 缺口转到跟前才漏得过去：照眼前的转角算，差一点点就断
    const near = turn.shown.map((v) => (Math.abs(v - Math.round(v)) < 0.3 ? Math.round(v) : v)) as [number, number, number];
    const lit = lightThrough(near);
    if (lit > was && active()) sfx.bell([784, 988, 1175][lit - 1], 0.12, 0, 2.4);
    was = lit;
    const to = entering ? 0.2 : REACH[lit];
    reach = to > reach ? to : reach + (to - reach) * (1 - Math.exp(-dt * 9));
    const close = rig.current.id === RING_VIEW ? 1 : 0.7;
    const br = 1 + 0.05 * Math.sin(t * 1.9);
    core.uniforms.uOpacity.value = 0.28 * shine * close * br;
    haze.uniforms.uOpacity.value = 0.44 * shine * br;
    core.uniforms.uTime.value = haze.uniforms.uTime.value = t;
    segs.forEach(({ mat, wrap }) => {
      mat.uniforms.uOpacity.value = 0.95 * shine * br;
      wrap.uniforms.uOpacity.value = 0.5 * shine * br;
      mat.uniforms.uTime.value = wrap.uniforms.uTime.value = t;
    });
    beam.visible = dot.visible = spot.visible = true;
    dot.material.opacity = shine * (0.8 + 0.12 * Math.sin(t * 2.6));
    dot.scale.setScalar((close === 1 ? 0.34 : 0.5) * (1 + 0.16 * lit));
    spot.intensity = shine * (0.9 + 0.5 * lit);
    const face = ringsFacing(near);
    arm.cheeks.forEach((m, k) => {
      const on = shine > 0.5 && face[k] ? 1 : 0;
      lead[k] += (on - lead[k]) * Math.min(1, dt * 9);
      m.emissive.lerpColors(GOLD, MOON, lead[k]);
      m.emissiveIntensity = 0.55 + lead[k] * 2.6;
    });
    gates.forEach((g, i) => {
      const through = lit > i ? 1 : 0;
      g.material.opacity += (through * shine * 0.62 - g.material.opacity) * Math.min(1, dt * 7);
      g.visible = g.material.opacity > 0.01;
      g.scale.setScalar(0.3 + 0.03 * Math.sin(t * 2.2 + i * 1.7));
    });
    runs.forEach((r, k) => {
      // 从外往里数：外环先亮；断了，光一下缩回去
      const on = lit > 2 - k && shine > 0.4;
      r.fill = clamp(r.fill + (on ? dt / 1.25 : -dt / 0.3), 0, 1);
      r.m.visible = r.fill > 0;
      r.mat.uniforms.uFill.value = r.fill;
      r.mat.uniforms.uTime.value = t;
    });
    lay();
    if (!active() || rig.current.id !== RING_VIEW) return;
    if (!told && want && shine > 0.6) {
      told = true;
      if (!lit) hud.say('三道环，各缺一口。月光从东窗平着照过来，停在最外面那道环上。', 6);
    }
    if (lit > 0 && lit < 3 && !toldLit[lit]) {
      toldLit[lit] = true;
      hud.say(lit === 1 ? '月光穿过外环的缺口，停在中环上。' : '月光穿过了两道，停在内环上。', 3.5);
    }
  });

  return {
    enter: () => {
      entering = true;
      for (const { mat, wrap } of segs) mat.depthTest = wrap.depthTest = false;
    },
    /** 终章转夜时把穿环的光一下收掉 */
    off: () => {
      shine = 0;
      entering = false;
      beam.visible = dot.visible = spot.visible = false;
      segs.forEach(({ g }) => (g.visible = false));
      gates.forEach((g) => {
        g.visible = false;
        g.material.opacity = 0;
      });
      arm.cheeks.forEach((m) => {
        m.emissive.copy(GOLD);
        m.emissiveIntensity = 0.55;
      });
      lead.fill(0);
      runs.forEach((r) => (r.m.visible = !!(r.fill = 0)));
    },
  };
}
