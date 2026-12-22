import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { tween, wait, wrapPi } from '../../engine/tween';
import type { Ctx } from '../ctx';
import { beamMat } from '../finaleFx';
import { canvasTex } from '../mats';
import { MOON_L2 } from '../study';
import { RING_R, RING_STEP, type Armillary } from './armillary';
import { L2_FLAG, L2_SAVE, lightThrough, ringsFacing, ringsValid, RING_START, turnRings, type Rings } from './logic';

/** 三环的机位 */
export const RING_VIEW = 'armilRings';

/** 月光停在哪儿：各道环的外壁；都穿过去就到玉衡的口上 */
const REACH = [RING_R[0][1] + 0.02, RING_R[1][1] + 0.02, RING_R[2][1] + 0.02, 1.47] as const;

const AXIS = new THREE.Vector3(0, 1, 0);
const REF = new THREE.Vector3(0, 0, 1);

/**
 * 月光穿环：东窗的月光平着射来，三道同心环各缺一口，三口对齐，光照进正中的玉衡。
 * 只有外环有把手；它的拨齿顶住中环的挡条，中环才走，中环对内环也一样（logic.ts 的 turnRings）。
 */
export function setupRings(ctx: Ctx, arm: Armillary, opts: { active(): boolean; solved(): Promise<void> }) {
  const { state, input, hud, sfx, rig, stage } = ctx;
  const C = arm.centre;
  const saved = state.get<number[] | null>(L2_SAVE.rings, null);
  let s: Rings = saved && ringsValid(saved) ? (saved as unknown as Rings) : RING_START;
  const open = () => state.has(L2_FLAG.rings) || state.has(L2_FLAG.finale);
  if (open()) s = [0, 0, 0];
  /** 眼前的转角：跟着 s 走，慢半拍，看得出是「咔」地落进格里 */
  const shown = [...s];
  const unlocked = () => opts.active() && state.has(L2_FLAG.tube) && !open();

  // ---------- 月光从哪儿来：窗里那轮月到环心，投到三环的平面上 ----------
  const toMoon = new THREE.Vector3();
  /** 光在极轴架里的方位角 */
  let beta = 0;
  const aimLight = () => {
    arm.axis.updateWorldMatrix(true, false);
    toMoon.copy(MOON_L2).sub(C).normalize();
    const q = arm.axis.getWorldQuaternion(new THREE.Quaternion()).invert();
    const v = toMoon.clone().applyQuaternion(q);
    beta = Math.atan2(v.x, v.z);
  };

  // ---------- 光 ----------
  const core = beamMat(new THREE.Color(0.72, 0.86, 1.15).multiplyScalar(1.3), 1.5, 0.12, 0.004);
  const haze = beamMat(new THREE.Color(0.4, 0.58, 0.95).multiplyScalar(0.55), 2.2, 0.4, 0.02);
  const beam = new THREE.Group();
  ctx.stage.scene.add(beam);
  const LEN = 30;
  for (const [r0, r1, m] of [[0.075, 0.16, core], [0.13, 0.42, haze]] as const) {
    // +Y 朝月亮那头；着色器在 v = 1 那头收淡，正好淡进窗里
    const g = new THREE.CylinderGeometry(r1, r0, LEN, 24, 1, true);
    g.translate(0, LEN / 2, 0);
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    mesh.userData.fx = true;
    beam.add(mesh);
  }
  // 照进环里的那一截：粗细不变，从外环外壁一直画到光停住的地方
  const inMat = beamMat(new THREE.Color(0.8, 0.94, 1.2).multiplyScalar(1.7), 1.1, 0.08, 0.001);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 20, 1, true).translate(0, 0.5, 0), inMat);
  inner.renderOrder = 6;
  inner.userData.fx = true;
  inner.frustumCulled = false;
  ctx.stage.scene.add(inner);
  // 光停住的地方：一粒亮斑
  const dot = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(214,232,255,0.7)');
    gr.addColorStop(0.6, 'rgba(140,180,255,0.16)');
    gr.addColorStop(1, 'rgba(120,160,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), color: new THREE.Color(1.3, 1.45, 1.8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  })();
  dot.renderOrder = 7;
  dot.userData.fx = true;
  ctx.stage.scene.add(dot);

  /** 光停在离环心多远：跟着穿过的环数滑过去 */
  let reach: number = REACH[lightThrough(s)];
  let shine = 0;
  /** 终章开头：光沿着玉衡一直照到环心 */
  let entering = false;

  // ---------- 镜下：光该走的整条路，和三个缺口发亮的边 ----------
  const lensMat = (c: HTMLCanvasElement, k = 1.6) => ctx.lens.glowMat(canvasTex(c), 0x8fe9ff, k);
  const guide = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 32;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 6, 12, 20, 8);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.16), lensMat(c));
    m.rotation.x = -Math.PI / 2;
    const holder = new THREE.Group();
    m.position.set(2.1, 0.2, 0);
    holder.add(m);
    arm.axis.add(holder);
    ctx.lens.add(m);
    return holder;
  })();
  arm.rings.forEach((ring, k) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#fff';
    g.lineWidth = 12;
    g.strokeRect(14, 14, 100, 100);
    const [r0, r1] = RING_R[k];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, r1 - r0 + 0.06), lensMat(c, 2));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.15, (r0 + r1) / 2);
    ring.add(m);
    ctx.lens.add(m);
  });

  // 外环外头三段带箭头的弧：告诉人这一道是转的。跟着外环一起转，转动过一次就不再显
  const turnMat = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d')!;
    g.translate(512, 512);
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 9;
    g.lineCap = 'round';
    const r = 470;
    for (let i = 0; i < 3; i++) {
      const a0 = (i / 3) * Math.PI * 2;
      const a1 = a0 + 0.62;
      g.beginPath();
      g.arc(0, 0, r, a0, a1);
      g.stroke();
      for (const [a, d] of [[a0, -1], [a1, 1]]) {
        g.save();
        g.rotate(a);
        g.translate(r, 0);
        g.beginPath();
        g.moveTo(-17, 0);
        g.lineTo(17, 0);
        g.lineTo(0, d * 32);
        g.closePath();
        g.fill();
        g.restore();
      }
    }
    const m = new THREE.MeshBasicMaterial({ map: canvasTex(c), color: 0xffd88a, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const half = (2.2 * 512) / r;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.12;
    mesh.renderOrder = 4;
    mesh.userData.fx = true;
    // 只是个示意，点它就是点它后面的东西
    mesh.raycast = () => {};
    arm.rings[0].add(mesh);
    return m;
  })();
  let turned = !!saved;
  /** 缺口正对月光的那一道，两侧包金亮起冷光 */
  const GOLD = new THREE.Color(0xffb44a);
  const MOON = new THREE.Color(0x9cc8ff);
  const lead = [0, 0, 0];

  const _up = new THREE.Vector3(0, 1, 0);
  const pose = () => {
    arm.rings.forEach((r, k) => (r.rotation.y = beta + shown[k] * RING_STEP));
    guide.rotation.y = beta - Math.PI / 2;
    beam.quaternion.setFromUnitVectors(_up, toMoon);
    beam.position.copy(C).addScaledVector(toMoon, REACH[0]);
    inner.quaternion.copy(beam.quaternion);
    inner.position.copy(C).addScaledVector(toMoon, reach);
    inner.scale.y = Math.max(0.001, REACH[0] - reach);
    inner.visible = reach < REACH[0] - 0.01;
    dot.position.copy(C).addScaledVector(toMoon, reach + 0.03);
  };
  aimLight();
  pose();

  // ---------- 转 ----------
  const jolt = () => {
    // 锁着、或推的是里面两道：环只颤一下
    const r = arm.rings;
    sfx.clunk(0.4);
    void tween(0.3, (k) => {
      const a = Math.sin(k * Math.PI * 3) * (1 - k) * 0.02;
      r.forEach((q, i) => (q.rotation.y = beta + shown[i] * RING_STEP + a));
    });
  };
  let toldInner = -1e9;
  const denyLocked = () => {
    jolt();
    hud.say(state.has(L2_FLAG.core) ? '三道环都锁着。环心的璇玑里还空着一个孔，少一支穿过去的管子。' : '三道环都锁着。它们正中空着一重，什么也没装。', 4.5);
  };
  let solving = false;
  /** 里面的环刚被送到位：这一格多吸住一会儿，手滑过了头不用重来 */
  let held = false;
  /** 往前推 n 格，一格一格走；带动了里面的，声音重一层 */
  const push = (n: number) => {
    const d = Math.sign(n);
    turned = true;
    for (let i = 0; i < Math.abs(n); i++) {
      const t = turnRings(s, d);
      const lit0 = lightThrough(s);
      if (t[1] !== s[1]) sfx.gear(t[2] !== s[2] ? 0.9 : 0.6);
      else sfx.tick();
      const met = ringsFacing(t).map((v, k) => v && !ringsFacing(s)[k]);
      s = t;
      const lit = lightThrough(s);
      if (lit > lit0) sfx.bell([784, 988, 1175][lit - 1], 0.12, 0, 2.4);
      else if (met[1] || met[2]) sfx.latch();
      held = met[1] || met[2];
      if (lit === 3) break;
    }
  };
  const settle = async () => {
    state.set(L2_SAVE.rings, [...s]);
    if (lightThrough(s) !== 3 || solving) return;
    solving = true;
    input.locked = true;
    state.set(L2_FLAG.rings);
    sfx.latch();
    await wait(0.7);
    await opts.solved();
  };
  let last = 0;
  let acc = 0;
  let base: Rings = s;
  let sent = 0;
  arm.rings.forEach((ring, k) => {
    input.add(ring, {
      views: [RING_VIEW],
      cursor: 'grab',
      enabled: () => opts.active() && !open(),
      onDragStart: (c) => {
        last = angleAround(c.ray, arm.rings[0], AXIS, REF) ?? 0;
        acc = 0;
        sent = 0;
        held = false;
        base = s;
        if (!unlocked()) denyLocked();
        else if (k > 0 && stage.time - toldInner > 6) {
          toldInner = stage.time;
          hud.say('里面两道没有把手，推不动。外环伸进来的红齿顶住它们，才带得着走。', 4.5);
          jolt();
        }
      },
      onDrag: (c) => {
        if (!unlocked() || k > 0 || solving) return;
        const a = angleAround(c.ray, arm.rings[0], AXIS, REF);
        if (a === null) return;
        acc += wrapPi(a - last);
        last = a;
        if (held && Math.abs(acc / RING_STEP - sent) < 1.4) return;
        const want = Math.round(acc / RING_STEP);
        if (want !== sent) {
          push(want - sent);
          sent = want;
          if (lightThrough(s) === 3) void settle();
        }
      },
      onDragEnd: () => {
        if (unlocked() && !solving && base !== s) void settle();
      },
      onClick: () => {
        if (unlocked() && k === 0) hud.say('按住外环，绕着圈拖。', 2.5);
      },
    });
  });

  // ---------- 进机位说一句 ----------
  let told = false;
  rig.onChange.push((v) => {
    if (v.id !== RING_VIEW || told || !unlocked()) return;
    told = true;
    hud.say('三道环，各缺一口。月光从东窗平着照过来，停在最外面那道环上。', 7);
  });
  const toldLit = [false, false, false];
  stage.onUpdate((dt, t) => {
    const e = 1 - Math.exp(-dt * 16);
    for (let i = 0; i < 3; i++) shown[i] += (s[i] - shown[i]) * e;
    const lit = lightThrough(s);
    // 缺口转到了跟前，光才跟着进去；一离开就断
    const there = shown.slice(0, lit).every((v, i) => Math.abs(v - s[i]) < 0.3);
    const to = entering ? 0.2 : REACH[there ? lit : 0];
    reach = to > reach ? to : reach + (to - reach) * (1 - Math.exp(-dt * 9));
    // 校平了、极轴抬到位，月光才正好平着落在环上
    const want = opts.active() && state.has(L2_FLAG.level) ? 1 : 0;
    shine += (want - shine) * Math.min(1, dt * 1.1);
    const near = rig.current.id === RING_VIEW ? 1 : 0.7;
    const br = 1 + 0.05 * Math.sin(t * 1.9);
    core.uniforms.uOpacity.value = 0.26 * shine * near * br;
    haze.uniforms.uOpacity.value = 0.42 * shine * br;
    inMat.uniforms.uOpacity.value = 0.95 * shine * br;
    core.uniforms.uTime.value = haze.uniforms.uTime.value = inMat.uniforms.uTime.value = t;
    (dot.material as THREE.SpriteMaterial).opacity = shine * (0.8 + 0.12 * Math.sin(t * 2.6));
    dot.scale.setScalar(rig.current.id === RING_VIEW ? 0.36 : 0.5);
    beam.visible = dot.visible = shine > 0.01;
    const face = ringsFacing(s);
    arm.cheeks.forEach((m, i) => {
      const on = shine > 0.5 && face[i] && Math.abs(shown[i] - s[i]) < 0.3 ? 1 : 0;
      lead[i] += (on - lead[i]) * Math.min(1, dt * 9);
      m.emissive.lerpColors(GOLD, MOON, lead[i]);
      m.emissiveIntensity = 0.55 + lead[i] * 2.6;
    });
    const cue = !turned && unlocked() && rig.current.id === RING_VIEW ? 0.42 + 0.16 * Math.sin(t * 2.4) : 0;
    turnMat.opacity += (cue - turnMat.opacity) * Math.min(1, dt * 6);
    pose();
    if (!beam.visible) inner.visible = false;
    if (lit > 0 && lit < 3 && !toldLit[lit] && unlocked()) {
      toldLit[lit] = true;
      hud.say(lit === 1 ? '月光穿过外环的缺口，停在中环上。' : '月光穿过了两道，停在最里面那道环上。', 3.5);
    }
  });

  return {
    /** 极轴动过之后，重新量一遍月光的方位 */
    aimLight,
    state: () => s,
    /** 指向月亮的方向（玉衡入位时朝着它） */
    toMoon,
    enter: () => {
      entering = true;
      inMat.depthTest = false;
    },
    /** 终章转夜时把穿环的光一下收掉 */
    off: () => {
      shine = 0;
      beam.visible = inner.visible = dot.visible = false;
    },
  };
}
