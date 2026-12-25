import * as THREE from 'three';
import { ease, lerp, tween, wait } from '../../engine/tween';
import type { L7Env } from './env7';
import { L7_FLAG, L7_ITEM } from './logic';
import { pad, V } from './shell7';

/** 牵着心的光丝几根：槽口八个角，一角一根 */
const N = 8;
/** 往外拉到头，离槽多远 */
const OUT = 0.62;
/** 拉到几成，丝开始断 */
const TAUT = 0.42;
/** 手指走多少像素算拉到头 */
const REACH = 160;
/** 横着最多偏出去多少 */
const SIDE = 0.26;
/** 没人碰的时候，自己往外探几成、几秒一回 */
const LEAN = 0.36;
const TEMPO = 2.9;
/** 断的次序：不挨着断 */
const ORDER = [2, 6, 0, 5, 3, 7, 1, 4];
/** 一根丝断时的一声：从歌里的低音往上，断一根高一点 */
const TONE = [146.8, 164.8, 196, 220, 246.9, 293.7, 329.6, 392];

/**
 * 取心：舞罢胸口又开，正中的木心一明一暗，牵着光丝往外探一探、又缩回去，像是递给人。捏住它往外拉，槽口八个角上各牵出一根光丝，越拉越细，绷到头一根一根地断，
 * 心里的光跟着暗下来；断完了，心才到手里。没断几根就松手，剩下的丝把它拽回去。点一下，也是这么慢慢地取出来。
 */
export function setupHeart(env: L7Env, taken: () => Promise<void>) {
  const { ctx, fig, has, busy } = env;
  const { state, input, sfx, inv, stage } = ctx;
  const heart = fig.organs['心'];
  const home = heart.position.clone();
  const cam = V(0, 0, 0);

  // ---- 光丝：一根是一截一米长的细管，拉多长就伸多长 ----
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.86, 0.24), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const silk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0042, 0.0042, 1, 6, 1, true).translate(0, 0.5, 0), mat, N);
  silk.userData.noShadow = true;
  silk.frustumCulled = false;
  silk.visible = false;
  fig.torso.add(silk);
  const corner = Array.from({ length: N }, (_, i) => {
    const a = ((i + 0.5) / N) * Math.PI * 2;
    return V(Math.sin(a), Math.cos(a), 0);
  });
  /** 断了几成：0 连着 … 1 缩回槽口不见了 */
  const gone = new Array<number>(N).fill(0);
  let broken = 0;
  let pull = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const a = V(0, 0, 0);
  const b = V(0, 0, 0);
  const s = V(0, 0, 0);
  const UP = V(0, 1, 0);
  const lay = () => {
    silk.visible = pull > 0.01 || broken > 0;
    if (!silk.visible) return;
    corner.forEach((c, i) => {
      a.copy(fig.slots['心'].at).addScaledVector(c, 0.125);
      b.copy(heart.position).addScaledVector(c, 0.062).sub(a);
      const l = b.length() * (1 - gone[i]);
      q.setFromUnitVectors(UP, b.normalize());
      const w = l < 1e-3 ? 0 : 1.25 / (1 + 3.4 * pull);
      m.compose(a, q, s.set(w, Math.max(l, 1e-3), w));
      silk.setMatrixAt(i, m);
    });
    silk.instanceMatrix.needsUpdate = true;
    mat.opacity = Math.min(1, pull * 8);
  };
  const dim = () => {
    const k = 1 - broken / N;
    fig.heartGlow.emissiveIntensity = lerp(0.35, 3.2, k);
    fig.heartLight.intensity = 1.3 * k;
  };
  const snap = () => {
    const i = ORDER[broken];
    sfx.pluck(TONE[broken], 0.2);
    broken++;
    dim();
    void tween(0.16, (k) => {
      if (broken) gone[i] = k;
      lay();
    }, ease.out);
  };
  /** 心出来几成、横着偏多少（躯干局部） */
  const at = (k: number, x = 0, y = 0) => {
    pull = k;
    heart.position.set(home.x + x, home.y + y, home.z + OUT * k);
    heart.rotation.z = 0.5 * x;
    lay();
    // 绷紧了，一根接一根地断
    while (broken < N && k > TAUT + ((1 - TAUT) * (broken + 0.6)) / N) snap();
  };

  let pulling = false;
  /** 剩下的丝也断了，心飞到手里 */
  const free = async () => {
    pulling = true;
    busy.on = true;
    input.locked = true;
    while (broken < N) {
      snap();
      await wait(0.07);
    }
    await wait(0.18);
    state.set(L7_FLAG.xin);
    const from = heart.position.clone();
    const to = heart.parent!.worldToLocal(cam.copy(stage.camera.position)).sub(from).multiplyScalar(0.4).add(from);
    await tween(0.42, (k) => {
      heart.position.lerpVectors(from, to, k);
      heart.scale.setScalar(1 - 0.85 * k);
    }, ease.in);
    heart.visible = false;
    settle();
    inv.add(L7_ITEM.xin);
    pulling = false;
    await taken();
  };
  const back = async () => {
    pulling = true;
    const [k0, x0, y0] = [pull, heart.position.x - home.x, heart.position.y - home.y];
    sfx.strain(0.35);
    const n = broken;
    broken = 0;
    gone.fill(0);
    await tween(0.45, (k) => {
      const t = 1 - k;
      pull = Math.max(0, k0 * t);
      heart.position.set(home.x + x0 * t, home.y + y0 * t, home.z + OUT * k0 * t);
      heart.rotation.z = 0.5 * x0 * t;
      lay();
    }, ease.settle);
    settle();
    dim();
    sfx.latch();
    if (n) ctx.hud.say('光丝还牵着，心又缩了回去。再往外拉一些。', 2.6);
    pulling = false;
  };
  const settle = () => {
    broken = 0;
    gone.fill(0);
    pull = 0;
    heart.position.copy(home);
    heart.rotation.z = 0;
    heart.scale.setScalar(1);
    lay();
  };

  const ready = () => has(L7_FLAG.wu) && !has(L7_FLAG.xin) && !busy.on;
  /** 离上一回探出来过了多久 */
  let t = 0;
  stage.onUpdate((dt) => {
    if (!ready() || pulling || on || input.locked || has('l8_start')) return void (t = 0);
    t += dt;
    // 探出来慢，停一停，缩回去快一些
    const u = (t % TEMPO) / TEMPO;
    const k = u < 0.45 ? ease.inOutSine(u / 0.45) : u < 0.58 ? 1 : u < 0.88 ? 1 - ease.inOutSine((u - 0.58) / 0.3) : 0;
    // 往人这边探，稍稍偏下：八根光丝才露得出来
    at(LEAN * k, 0.05 * k, -0.08 * k);
    fig.heartGlow.emissiveIntensity = lerp(0.8, 3.8, k);
    fig.heartLight.intensity = lerp(0.35, 1.5, k);
  });
  // 在胸口里探进探出，影子落不到外头
  heart.traverse((o) => (o.castShadow = false));

  const hit = pad(new THREE.SphereGeometry(0.24, 14, 10), heart, V(0, 0, 0.05));
  const right = V(0, 0, 0);
  const up = V(0, 0, 0);
  let on = false;
  let held = 0;
  input.add(hit, {
    name: '木心', views: ['kou7'], cursor: 'grab',
    enabled: ready,
    onDragStart: () => {
      on = !pulling;
      held = pull;
      if (on) sfx.strain(0.3);
    },
    onDrag: (c) => {
      if (!on || pulling) return;
      const px = Math.hypot(c.totalDx, c.totalDy);
      // 往哪边拽都是往外拉；横着的那一点，跟着手走
      const { matrixWorld, position, fov } = stage.camera;
      m.copy(heart.parent!.matrixWorld).invert();
      right.setFromMatrixColumn(matrixWorld, 0).transformDirection(m);
      up.setFromMatrixColumn(matrixWorld, 1).transformDirection(m);
      const unit = (2 * position.distanceTo(c.point) * Math.tan(THREE.MathUtils.degToRad(fov / 2))) / window.innerHeight;
      const w = SIDE * Math.tanh((px * unit) / SIDE);
      // 正往外探着的时候捏住的，从探出来的地方接着拉
      const u = px ? [(c.totalDx / px) * w, (-c.totalDy / px) * w] : [0, 0];
      at(Math.min(1, Math.max(held, px / REACH)), right.x * u[0] + up.x * u[1], right.y * u[0] + up.y * u[1]);
      if (broken === N) void free();
    },
    onDragEnd: (c) => {
      if (!on || pulling) return;
      on = false;
      if (c.click) return;
      if (broken >= N / 2 && !c.cancelled) void free();
      else void back();
    },
    onClick: () => {
      if (pulling) return;
      pulling = true;
      sfx.strain(0.5);
      const from = pull;
      void tween(2.1, (k) => at(lerp(from, 1, k), 0, 0.03 * Math.sin(k * 5)), ease.inOutSine).then(free);
    },
  });
  return { settle };
}
