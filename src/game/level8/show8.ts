import * as THREE from 'three';
import { angleAround, type DragCtx } from '../../engine/interact';
import { clamp, ease, jolt, tween, updateTweens, wait } from '../../engine/tween';
import { buildLens } from '../items';
import { padBox, padMat } from '../repair';
import { Beacon, type Env8, type Show8 } from './env8';
import { LUSHU } from '../level6/logic';
import { STAND_YAW } from '../level7/station7';
import { L8_FLAG as F, L8_SAVE, missing, PARTS, PICK, pull, readNow, SKY_SLOW, SKY_SNAP, SKY_START, SKY_STEP, whole, wrapDeg, type Part } from './logic';
import { DOME_Y } from './sky8';
import { glowTex } from './works8';

/** 每件在 dust8.ts 里排第几处 */
const DUST = { zhu8: 0, box: 1, chi8: 2, jing8: 3, niao8: 4, yue8: 5, ding8: 6 } as const;

/** 望得穿整间屋的三处，看的是哪儿（x、z、多大一圈） */
const LONG: Readonly<Record<string, readonly [number, number, number]>> = { yao8: [24, 18, 5], jing8: [0, 23.4, 7], ren8: [24, 18, 5] };
/** 在这三处，别的器物上画到屏幕上半径不足这么多像素的小件不画 */
const LOOSE = { box: 6.5, dark: 13 } as const;

/** 匣顶的镜托、满屋一起动、合匣 */

type P3 = [number, number, number];
/**
 * 镜头走一圈，六件每件停一眼：到跟前、看清它正在做的一件事，就走。
 * from、to 是停着看的那一小段眼睛从哪儿挪到哪儿，at 看着哪儿，over 是赶过来的半路上往哪边让（绕开、翻过挡路的东西）。
 */
const STOPS: readonly { p: Part; from: P3; to: P3; at: P3; over?: P3 }[] = [
  { p: 'ding8', from: [-2.6, 2.4, -12.6], to: [-0.6, 1.6, -13.6], at: [0.2, -3.4, -29.6] },
  { p: 'zhu8', from: [-11.6, 5.2, -8.6], to: [-12.6, 4.8, -6.6], at: [-19.5, 2.5, -2] },
  // 车在走：目光一半跟着它
  { p: 'chi8', from: [-14.6, 1.7, 7.6], to: [-13.7, 1.2, 9.0], at: [-18, -0.6, 12.2], over: [2.5, 0.5, 0] },
  { p: 'niao8', from: [-6.4, 5.4, 30.8], to: [-3.8, 5.2, 32], at: [0, 2.7, 23.3], over: [-3, 1, 0] },
  { p: 'jing8', from: [15.4, 4.4, 27], to: [17.6, 4.0, 28], at: [24, 3.4, 18] },
  // 漆屏挡在当中：从它上头翻过来
  { p: 'yue8', from: [17.6, 4.4, 7.4], to: [19.2, 3.8, 6.8], at: [22.4, 2.2, -2.3], over: [1, 5, 0] },
];
/** 头一段从抬头转下来，赶一趟，停着看，最后落回匣子跟前：各几秒 */
const PACE = { first: 1.6, go: 1.35, look: 1.8, land: 2.6 } as const;
/** 走一圈要多久（秒） */
export const TOUR = PACE.first + PACE.look * STOPS.length + PACE.go * (STOPS.length - 1) + PACE.land;
/** 到第几件跟前是第几秒 */
const arrive = (i: number) => PACE.first + i * (PACE.go + PACE.look);
/** 一拍多少秒：和钟架奏曲子的快慢一样（level6/finale6.ts），底下垫的音才对得上 */
const BEAT_T = 0.36;

export function buildShow8(env: Env8): Show8 {
  const { ctx, works, base, moon, has, busy, room } = env;
  const { dome } = moon;
  const rad = THREE.MathUtils.degToRad;
  const { sfx, hud, inv, input, rig, stage, state } = ctx;
  const mirror = buildLens(ctx.mats);
  mirror.scale.setScalar(0.84);
  mirror.visible = false;
  works.mount.lens.add(mirror);

  let hurry = false;
  stage.canvas.addEventListener('pointerdown', () => (hurry = true));
  for (const e of ['pointerup', 'pointercancel'] as const) stage.canvas.addEventListener(e, () => (hurry = false));

  const mirrorAt = () => {
    works.mount.lens.updateWorldMatrix(true, false);
    return works.mount.lens.getWorldPosition(new THREE.Vector3());
  };
  /** 六件一起开、一起停。镜奁一开一合要十一秒，它什么时候起步看镜头走到哪儿（tour） */
  const run = (on: boolean) => PARTS.forEach((p) => p !== 'niao8' && env.relic(p)?.play(on));
  const man = ctx.l7!.figure!().fig.turn;
  /** 铜人转到正对着匣子 */
  const TO_BOX = Math.atan2(-24, -18) + Math.PI * 2;

  /** 月光落在镜上，星打到藻顶上。k 0 … 1 */
  let skyK = 0;
  /** 往上去的那束光：站在匣边抬头看的时候收淡，不挡着星 */
  let haze = 1;
  const sky = (k: number) => {
    skyK = k;
    moon.beam(clamp(k * 3, 0, 1), mirrorAt(), haze);
    const s = clamp((k - 0.25) / 0.75, 0, 1);
    moon.setCeiling(s > 0 ? Math.min(1, s * 4) : 0, 26 * s * s * (3 - 2 * s), mirrorAt(), haze);
  };
  /** 镜托的环、镜子、顶上的星，一起错开多少度 */
  let off = SKY_START;
  const face = (deg: number) => {
    off = deg;
    works.turn(rad(deg));
    dome.turn(rad(deg));
  };

  // 满屋都在动的时候，十来盏灯每一帧都去查谁动过、把影子全重画，一半的功夫就花在影子上。
  // 三帧里一帧管眼前那盏，一帧管别的（轮着来），一帧不管，差几帧看不出
  const sparse = { on: false };
  {
    const { scene, camera } = stage;
    const lamps: THREE.SpotLight[] = [];
    const before = scene.onBeforeRender;
    const p = new THREE.Vector3();
    let n = 0;
    let turn = 0;
    const far = (l: THREE.SpotLight) => l.target.getWorldPosition(p).distanceToSquared(camera.position);
    scene.onBeforeRender = function (this: THREE.Scene, ...a: Parameters<typeof before>) {
      if (!sparse.on || a[2] !== camera) return before.apply(this, a);
      if (!lamps.length) scene.traverse((o) => (o as THREE.SpotLight).isSpotLight && o.castShadow && lamps.push(o as THREE.SpotLight));
      const live = lamps.filter((l) => l.visible && l.intensity > 0);
      const now = n++ % 3 === 0 ? live.reduce((x, l) => (far(l) < far(x) ? l : x), live[0]) : n % 3 ? live[turn++ % live.length] : null;
      for (const l of live) l.visible = l === now;
      before.apply(this, a);
      for (const l of live) l.visible = true;
    };
  }

  // 屋子另一头那些铆钉、轴头，画在屏幕上不过几个像素，一件却要占一次绘制：这一关满屋都是器物，远了就先不画，近了再画
  {
    const small: { m: THREE.Mesh; r: number }[] = [];
    let at = 0;
    let was = false;
    const p = new THREE.Vector3();
    stage.onUpdate(() => {
      if (!env.root.visible) {
        if (was) for (const { m } of small) m.layers.enable(0);
        was = false;
        small.length = 0;
        return;
      }
      if (!was) {
        was = true;
        stage.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !m.frustumCulled || !m.layers.isEnabled(0)) return;
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          const r = m.geometry.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis();
          if (r > 0 && r < 0.45) small.push({ m, r });
        });
      }
      const cam = stage.camera;
      const id = rig.current.id;
      const full = (cam.projectionMatrix.elements[5] * stage.canvas.height) / 2;
      const k = full / (id === 'yao8' ? 5 : sparse.on || !/^(an8|xia8|zuo_)/.test(id) ? 3.6 : 2.6);
      // 这三处一眼望穿整间屋，背后别的器物全在画面里：看着的那件照旧，别的再小一点就不画
      const eye = sparse.on ? undefined : LONG[id.replace(/_n$/, '')];
      for (let n = Math.ceil(small.length / 8); n > 0; n--) {
        const { m, r } = small[at++ % small.length];
        const d = p.setFromMatrixPosition(m.matrixWorld).distanceTo(cam.position);
        // 匣子有月光照着，细处看得见，放宽得少些
        const cut = eye && Math.hypot(p.x - eye[0], p.z - eye[1]) > eye[2] ? full / (Math.hypot(p.x, p.z) < 5 ? LOOSE.box : LOOSE.dark) : k;
        if (r * cut > d) m.layers.enable(0);
        else m.layers.disable(0);
      }
    });
  }

  /** 垫在钟声底下的几声弦：钟架自己奏那一曲，这里四拍一下，一遍比一遍厚 */
  const under = (beat: number) => {
    if (beat % 4) return;
    const pass = Math.floor(beat / 20);
    const lu = [0, 7, 9, 7][(beat / 4) % 4];
    const f = (523.25 * 81) / LUSHU[lu];
    sfx.pluck(f / 4, 0.16 + 0.05 * pass);
    if (pass) sfx.pluck(f / 2, 0.08 * pass);
    if (pass > 1) sfx.bell(f / 4, 0.07, 0, 4);
    if (beat % 8 === 0) sfx.box8(f * 2, 0.4);
  };

  const tour = async () => {
    const cam = stage.camera;
    const [p0, d0, fov0] = [cam.position.clone(), cam.getWorldDirection(new THREE.Vector3()), cam.fov];
    const tall = innerWidth < innerHeight;
    const wide = tall ? 72 : 46;
    // 走完一圈正好落在 xing8 上，停下来不跳
    const v = rig.views.get('xing8')!;
    const land = new THREE.Vector3(Math.sin(v.yaw) * Math.cos(v.pitch), Math.sin(v.pitch), Math.cos(v.yaw) * Math.cos(v.pitch)).multiplyScalar(v.dist).add(v.target);
    const V = (a: P3) => new THREE.Vector3(...a);
    const stops = STOPS.map((o) => {
      const [from, to] = [V(o.from), V(o.to)];
      return { ...o, from, to, at: V(o.at), vel: to.clone().sub(from).divideScalar(PACE.look) };
    });
    const car = env.relic('chi8')!.part.parent!;
    const zero = new THREE.Vector3();
    const [eye, a, b] = [0, 0, 0].map(() => new THREE.Vector3());
    const S = THREE.MathUtils.smoothstep;
    /** 赶路的一段：两头接着停看时那一点慢慢挪的速度，不顿 */
    const hop = (x0: THREE.Vector3, v0: THREE.Vector3, x1: THREE.Vector3, v1: THREE.Vector3, sec: number, k: number, over?: P3) => {
      const [k2, k3] = [k * k, k * k * k];
      eye.copy(x0).multiplyScalar(2 * k3 - 3 * k2 + 1).addScaledVector(v0, (k3 - 2 * k2 + k) * sec).addScaledVector(x1, 3 * k2 - 2 * k3).addScaledVector(v1, (k3 - k2) * sec);
      if (over) eye.addScaledVector(a.set(...over), Math.sin(Math.PI * k) ** 2);
    };
    /** 目光从 a 转到 b：转着过去，不从眼睛边上擦过 */
    const turnTo = (k: number) => {
      a.normalize();
      b.normalize();
      const [ya, yb] = [Math.atan2(a.x, a.z), Math.atan2(b.x, b.z)];
      const y = ya + Math.atan2(Math.sin(yb - ya), Math.cos(yb - ya)) * k;
      const e = Math.asin(clamp(a.y, -1, 1)) * (1 - k) + Math.asin(clamp(b.y, -1, 1)) * k;
      return a.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e));
    };
    let t = 0;
    let beat = -1;
    let seen = -1;
    let lid = false;
    await new Promise<void>((resolve) => {
      rig.override = (c, dt) => {
        // 按住不放走得快
        t = Math.min(TOUR, t + dt * (hurry ? 3.2 : 1));
        const n = stops.length;
        const step = PACE.go + PACE.look;
        const i = t < PACE.first ? 0 : Math.min(n, Math.floor((t - PACE.first) / step + (PACE.go / step)));
        stops[2].at.copy(V(STOPS[2].at)).lerp(car.getWorldPosition(a), 0.6);
        const s = stops[Math.min(i, n - 1)];
        const q = stops[i - 1];
        const into = i < n ? arrive(i) : TOUR;
        const sec = i === 0 ? PACE.first : i < n ? PACE.go : PACE.land;
        const k = clamp(1 - (into - t) / sec, 0, 1);
        let fov = wide;
        if (i < n && t >= into) {
          // 停着看
          eye.copy(s.from).addScaledVector(s.vel, t - into);
          a.copy(s.at).sub(eye);
        } else {
          hop(q ? q.to : p0, q ? q.vel : zero, i < n ? s.from : land, i < n ? s.vel : zero, sec, k, i < n ? s.over : [0, 1.5, 0]);
          if (q) a.copy(q.at).sub(eye);
          else a.copy(d0);
          b.copy(i < n ? s.at : v.target).sub(eye);
          turnTo(i < n ? S(k, 0.05, 0.95) : S(k, 0, 1));
          if (i === 0) fov = fov0 + (wide - fov0) * S(k, 0, 1);
          else if (i === n) fov = wide + (fovOf('xing8') - wide) * S(k, 0, 1);
        }
        c.position.copy(eye);
        c.lookAt(b.copy(eye).add(a));
        c.fov = fov;
        c.updateProjectionMatrix();
        if (i < n && i > seen && k > 0.4) moon.dust.wake(DUST[stops[(seen = i)].p]);
        STOPS.forEach((o, j) => env.trips.lamp(o.p, 1 + 0.7 * (1 - S(Math.abs(t - arrive(j) - PACE.look / 2), PACE.look / 2, PACE.look / 2 + PACE.go))));
        // 镜奁：走到它跟前，盖子正往上掀
        if (!lid && t > arrive(3) - 0.9) {
          lid = true;
          env.relic('niao8')?.play(true);
        }
        // 铜人的转座跟着人慢慢转，最后转到正对着匣子
        const to = Math.atan2(c.position.x - 24, c.position.z - 18);
        const want = t > arrive(5) ? TO_BOX : to < -2 ? to + Math.PI * 2 : to;
        man.rotation.y += clamp(want - man.rotation.y, -1, 1) * dt * 1.8 * S(t, arrive(3), arrive(4) - 0.6);
        const m = Math.floor((t - 0.32) / BEAT_T);
        if (m > beat && m >= 0) under((beat = m));
        if (t >= TOUR) {
          rig.override = null;
          resolve();
        }
      };
    });
  };
  stage.onUpdate((dt) => {
    if (hurry && rig.override && touring) updateTweens(dt * 1.6);
  });
  let touring = false;

  const glow = (k: number) => {
    room.mood.key = 0.5 - 0.28 * k;
    room.mood.hemi = 1 + 1.4 * k;
    room.applyMood();
  };
  // ---------------------------------------------------------------- 各机位的视野：抬头看星要宽，停下来那一幅也比平时宽一点
  const FOV: Readonly<Record<string, [number, number]>> = { wang8: [74, 98], xing8: [48, 70] };
  const flat = () => (innerWidth < innerHeight ? 36 + (1 - innerWidth / innerHeight) * 34 : 36);
  const fovOf = (id: string) => FOV[id]?.[innerWidth < innerHeight ? 1 : 0] ?? flat();
  const setFov = (v: number) => {
    stage.camera.fov = v;
    stage.camera.updateProjectionMatrix();
  };
  stage.onUpdate((dt) => {
    if (!env.root.visible || rig.override) return;
    const want = fovOf(rig.current.id);
    const v = stage.camera.fov;
    if (Math.abs(v - want) > 0.01) setFov(Math.abs(v - want) < 0.3 ? want : v + (want - v) * (1 - Math.exp(-dt * 4)));
  });
  /** 直着过去：rig.go 绕着目标转，从低头看匣顶到仰头看藻顶会从匣子里穿过去 */
  const fly = async (id: string, dur: number) => {
    while (rig.busy) await wait(0.05);
    const v = rig.views.get(id)!;
    const cam = stage.camera;
    const [p0, q0, f0] = [cam.position.clone(), cam.quaternion.clone(), cam.fov];
    const cp = Math.cos(v.pitch);
    const p1 = new THREE.Vector3(Math.sin(v.yaw) * cp, Math.sin(v.pitch), Math.cos(v.yaw) * cp).multiplyScalar(v.dist).add(v.target);
    const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p1, v.target, cam.up));
    let k = 0;
    rig.override = (c) => {
      c.position.lerpVectors(p0, p1, k);
      c.quaternion.slerpQuaternions(q0, q1, k);
    };
    await tween(dur, (x) => {
      k = x;
      setFov(f0 + (fovOf(id) - f0) * x);
    }, ease.inOut);
    rig.override = null;
    rig.snap(id);
  };

  // ---------------------------------------------------------------- 最后一手：转镜托的环，把星对到铜钉上
  const seeking = () => env.live() && has(F.lens) && !has(F.star);
  const pivot = { ring: new THREE.Object3D(), dome: new THREE.Object3D() };
  works.holder.add(pivot.ring);
  pivot.dome.position.y = DOME_Y;
  env.root.add(pivot.dome);
  const ringPad = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.36, 24).rotateX(Math.PI / 2), padMat());
  works.cradle.add(ringPad);
  const domePad = new THREE.Mesh(new THREE.PlaneGeometry(93, 93).rotateX(Math.PI / 2), padMat());
  domePad.position.y = DOME_Y - 0.3;
  env.root.add(domePad);
  const [UP, EAST] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)];
  const angleOf = (c: DragCtx, by: 'ring' | 'dome') => (by === 'ring' ? angleAround(c.ray, pivot.ring, new THREE.Vector3(0, 0, 1), EAST) : angleAround(c.ray, pivot.dome, UP, EAST));
  /** 手转到了多少度（还没被吸住的那个数） */
  let hand = SKY_START;
  let last: number | null = null;
  let notch = 0;
  let litWas = 0;
  let chime = 0;
  let still = 0;
  /** 手有多快（度每秒）；在对得上的地方慢下来，吸住了几成 */
  let pace = 0;
  let moved = 0;
  let grip = 0;
  const swing = (deg: number, sec: number) =>
    tween(sec, (k) => last === null && face(off0 + deg * Math.sin(k * sec * 5.2) * Math.exp(-k * sec * 1.5) * (1 - k)), ease.linear);
  let off0 = SKY_START;
  const heard = () => {
    const n = Math.floor(hand / 6);
    if (n !== notch) sfx.pawl(0.5);
    notch = n;
    // 又有几颗钉一齐压在光底下：轻轻一声，压上的越多越高。压住三五颗也响
    const lit = dome.lit();
    if (lit > litWas + 2 && stage.time - chime > 0.09) {
      chime = stage.time;
      sfx.bell(440 * 2 ** (Math.round(4 * Math.log2(lit / 3)) / 12), 0.03 + 0.03 * Math.min(1, lit / 60), 0, 1.2);
      litWas = lit;
    } else if (lit < litWas) litWas = lit;
  };
  const keep = () => {
    hand = off;
    off0 = off;
    state.set(L8_SAVE.sky, off);
  };
  /** 手转多少天就转多少；在对得上的地方慢下来，才被吸过去 */
  const shown = () => wrapDeg(hand) + (pull(hand, SKY_SNAP) - wrapDeg(hand)) * grip;
  const turning = (by: 'ring' | 'dome') => ({
    onDragStart: (c: DragCtx) => {
      last = angleOf(c, by);
      hand = off;
      still = pace = moved = grip = 0;
    },
    onDrag: (c: DragCtx) => {
      const a = angleOf(c, by);
      if (a === null || last === null || !seeking()) return;
      const d = THREE.MathUtils.radToDeg(Math.atan2(Math.sin(a - last), Math.cos(a - last)));
      hand += d;
      moved += Math.abs(d);
      last = a;
      still = 0;
      face(shown());
      heard();
    },
    onDragEnd: (c: DragCtx) => {
      if (last === null) return;
      last = null;
      if (c.click) return;
      if (Math.abs(wrapDeg(hand)) < SKY_SNAP) return void match();
      keep();
    },
    // 点一下：点哪一边，就往哪一边转一小格
    onClick: (c: DragCtx) => {
      last = null;
      if (busy.on || !seeking()) return;
      const o = pivot[by].getWorldPosition(new THREE.Vector3()).project(stage.camera);
      const to = off + (c.point.clone().project(stage.camera).x > o.x ? SKY_STEP : -SKY_STEP);
      const from = off;
      still = 0;
      void env.play(async () => {
        sfx.pawl(0.7);
        await tween(0.35, (k) => {
          face(from + (to - from) * k);
          hand = off;
          heard();
        }, ease.inOut);
        keep();
      }).then(() => {
        if (Math.abs(wrapDeg(off)) < SKY_SNAP) void match();
      });
    },
  });
  for (const [by, mesh] of [['ring', ringPad], ['dome', domePad]] as const)
    input.add(mesh, { name: by === 'ring' ? '镜托的环' : '顶上的星', views: ['wang8'], cursor: 'grab', fallback: by === 'dome', enabled: () => rig.current.id === 'wang8' && seeking() && !busy.on, ...turning(by) });
  stage.onUpdate((dt) => {
    pivot.ring.position.z = works.cradle.position.z;
    if (last !== null && seeking() && dt > 0) {
      // 拖着：从对得上的地方扫过去不算，慢下来才吸住
      pace += (moved / dt - pace) * (1 - Math.exp(-dt / 0.08));
      moved = 0;
      const near = Math.abs(wrapDeg(hand)) < SKY_SNAP && pace < SKY_SLOW;
      grip = clamp(grip + (near ? dt / 0.22 : -dt / 0.12), 0, 1);
      face(shown());
      if (grip >= 1) {
        last = null;
        void match();
      }
    }
    if (!seeking() || busy.on || last !== null || rig.current.id !== 'wang8') return void (still = 0);
    // 半天没动手：环自己轻轻晃一下，顶上的星跟着晃
    still += dt;
    if (still < 9) return;
    still = 0;
    sfx.creak5(0.25, 0.4);
    void swing(5, 2.2);
  });

  let tapped = false;
  stage.canvas.addEventListener('pointerdown', () => (tapped = true));
  /** 等人点一下；到时候没点也走 */
  const tap = async (sec: number) => {
    tapped = false;
    for (let t = 0; t < sec && !tapped; t += 0.05) await wait(0.05);
  };
  /** 对上了：铜钉一颗接一颗亮，只剩一颗光点底下没有钉 */
  const match = async () => {
    if (has(F.star)) return;
    await env.play(async () => {
      state.batch(() => {
        state.set(F.star);
        state.set(L8_SAVE.sky, 0);
      });
      hud.hush();
      hud.setChrome(false);
      const from = wrapDeg(off);
      await tween(0.28, (k) => face(from * (1 - k)), ease.out);
      sfx.latch();
      sfx.clunk(0.4);
      await wait(0.25);
      const NOTE = [0, 2, 4, 7, 9, 12, 14];
      for (let i = 0; i < 7; i++) {
        dome.pin(i + 1);
        sfx.bell(392 * 2 ** (NOTE[i] / 12), 0.12, 0, 2.4);
        await wait(0.2);
      }
      let rung = 0;
      const RISE = [0, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
      await tween(2.6, (k) => {
        const n = 7 + Math.round((dome.count - 7) * k);
        dome.pin(n);
        const r = Math.floor(((n - 7) / (dome.count - 7)) * (RISE.length - 0.01));
        if (r > rung) sfx.bell(392 * 2 ** (RISE[(rung = r)] / 12), 0.06, 0, 1.8);
      }, ease.in);
      dome.pin(dome.count);
      await wait(0.2);
    });
    await alone();
  };
  /** 停两拍，让人自己看见；再点它，它就长成浑仪照见过的那一颗 */
  const alone = async () => {
    await env.play(async () => {
      hud.setChrome(false);
      await tween(1.9, (k) => dome.guest(k, 0), ease.inOutSine);
      hud.say('每一点光底下都有一颗钉，只有这一颗没有。', 5);
      await tap(3);
      hud.hush();
      sfx.bell(1046.5, 0.14, 0, 4);
      sfx.moon8();
      await tween(1.7, (k) => {
        dome.guest(1, k * (1 + 0.35 * Math.sin(Math.PI * k)));
        dome.hush(1 - 0.4 * k);
      }, ease.inOutSine);
      await wait(0.7);
    });
    await all();
  };

  /** 满屋一起动 */
  const all = async () => {
    await env.play(async () => {
      touring = true;
      hud.hush();
      hud.setChrome(false);
      inv.drop();
      void tween(2.5, glow);
      sparse.on = true;
      run(true);
      void tween(3, (k) => {
        haze = 0.25 + 0.75 * k;
        sky(1);
      });
      await tour();
      sfx.finale();
      rig.snap('xing8');
      touring = false;
      hud.setChrome(true);
      state.set(F.show);
      env.trips.rest(0.8);
    });
    void wait(2.6).then(waning);
  };
  /**
   * 停在那颗星跟前：想看多久都行。月亮快过去了——光柱慢慢收窄、变暗，剩细细一缕就不再暗下去；
   * 镜托隔一会儿自己往下沉一截，又弹回来，像等人按它。
   */
  const lingering = () => env.live() && has(F.show) && !has(F.feng) && !busy.on;
  let ebbing = false;
  let ebb = 0;
  /** 镜托这会儿沉下去几成（杆子缩回去的那一截） */
  let sunk = 0;
  const waning = () => {
    if (!lingering()) return;
    ebbing = true;
    beat = 0;
    hud.say('月亮快过去了。看够了，点一下匣子，它就合上。', 6);
  };
  const wink = new Beacon(glowTex(), 3, 0xbcd4ff);
  env.root.add(wink.mesh);
  let beat = 0;
  stage.onUpdate((dt, t) => {
    if (!env.root.visible) return;
    wink.on = false;
    if (lingering() && ebbing) {
      ebb = Math.min(1, ebb + dt / 22);
      moon.wane(ease.inOutSine(ebb));
      const was = beat;
      beat = (beat + dt) % 2.8;
      // 沉下去半秒多，停一下，弹回来
      const x = beat - 0.6;
      const p = x < 0 ? 0 : x < 0.6 ? ease.inOutSine(x / 0.6) : x < 0.8 ? 1 : x < 1.3 ? 1 - ease.outBack((x - 0.8) / 0.5) : 0;
      sunk = held ? 0 : 0.42 * p;
      works.reach(1 - sunk);
      if (!held && was < 0.6 && beat >= 0.6) sfx.creak5(0.14, 0.6);
      if (!held && was < 1.4 && beat >= 1.4) sfx.click(0.35);
      wink.on = x > 0 && x < 0.9;
      wink.mesh.position.copy(mirrorAt());
      sky(1);
    }
    wink.tick(dt, t);
  });

  /** 透光镜放上去：镜托再升一节，环上的小把弹出来，月光把星打到顶上——是歪的 */
  const lay = async () => {
    await env.play(async () => {
      inv.remove('lens');
      state.set(F.lens);
      state.set(L8_SAVE.sky, SKY_START);
      hud.setLens(false, false);
      hud.hush();
      mirror.visible = true;
      await env.cam('tian8', 0.8);
      await tween(0.6, (k) => {
        mirror.position.set(0, 0.1 * (1 - k), 0.7 * (1 - k));
        mirror.rotation.z = 0.8 * (1 - k);
      }, ease.out);
      sfx.lens(true);
      sfx.clunk(0.5);
      await tween(0.4, (k) => works.arms(1 - 0.22 * k), ease.outBack);
      sfx.latch();
      off0 = off = SKY_START;
      haze = 0.25;
      sfx.haul(0.6);
      await tween(1.0, (k) => works.reach(k), ease.haul);
      sfx.click(0.8);
      await tween(0.35, (k) => works.knobs(k), ease.outBack);
      sfx.moon8();
      const spread = tween(3.6, (k) => sky(k), ease.inOutSine);
      await wait(0.5);
      await fly('wang8', 1.7);
      sfx.creak5(0.5, 0.4);
      await swing(13, 2.6);
      await spread;
      face(SKY_START);
      keep();
      hud.setChrome(true);
    });
  };

  /** 把镜托按下去：一件件停下，匣子自己合上 */
  const feng = async () => {
    await env.play(async () => {
      hud.hush();
      sfx.click(1);
      state.set(F.feng);
      const down = (async () => {
        void tween(0.3, (k) => works.knobs(1 - k));
        const r0 = 1 - sunk;
        await tween(1.1, (k) => works.reach(r0 * (1 - k)), ease.haul);
        await tween(1.5, (k) => works.rise(1 - k), ease.haul);
      })();
      sfx.slide(1.6, 0.8);
      run(false);
      sparse.on = false;
      env.relic('niao8')?.play(false);
      const face = man.rotation.y;
      void tween(6, (k) => (man.rotation.y = face + (STAND_YAW - face) * k), ease.inOutSine);
      env.trips.rest(0);
      void tween(5, (k) => sky(1 - k), ease.inOutSine);
      void tween(3, (k) => glow(1 - k));
      await down;
      mirror.visible = false;
      sfx.creak5(0.7, 0.4);
      await tween(0.9, (k) => works.heart(1 - k), ease.inOutSine);
      sfx.clunk(0.6);
      await env.cam('sheng8', 1.6);
      hud.say('匣子自己往回落。', 4);
      // 灯从北往东一盏盏收回去，铜莲、盖子都合上，匣子落下来
      sfx.rise8(4.6);
      void tween(3.6, (k) => {
        base.lamps(base.lampCount * (1 - k));
        works.lotus(1 - clamp(k * 1.6, 0, 1));
        works.thread(1 - k);
        works.moonlit(1 - k);
      }, ease.linear);
      await tween(4.8, (k) => {
        base.lift(1 - k);
        base.spin(-(1 - k) * 3);
        base.gild(9, 0.12 * (1 - k));
      }, ease.haul);
      sfx.stomp(0.9);
      jolt(rig, 0.03, 0.4);
      base.root.visible = false;
      await wait(0.5);
      sfx.stone(1.4);
      await tween(3.0, (k) => ctx.seals.reseal(k), ease.inOutSine);
      ctx.seals.reseal(1);
      sfx.bell(196, 0.1, 0, 3);
      hud.say('四面圆门依次合拢。灰慢慢落回匣上。', 5);
      moon.setAsh(1, 0);
      void env.cam('xia8', 3.2);
      await tween(5.5, (k) => moon.setAsh(1, k), ease.inOutSine);
      env.trips.settle();
      env.night.settle();
    });
    if (!has(F.finale)) hud.say('屋里只剩月光。案头有一支没点的蜡烛。', 6);
  };

  // ---------------------------------------------------------------- 匣顶的点区
  const hit = padBox(1.4, 2.5, 1.4, [0, 0, 1.2], works.holder);
  hit.rotation.x = Math.PI / 2;
  let press = 0;
  let held = false;
  let bare = false;
  const top = (fromClick: boolean) => {
    if (busy.on) return;
    if (has(F.show)) {
      if (fromClick) void feng();
      return;
    }
    if (seeking()) return void env.play(() => fly('wang8', 1.2));
    if (rig.current.id === 'xia8') void env.cam('tian8', 0.9);
    if (!whole(has)) {
      const m = missing(has);
      sfx.deny();
      return hud.say(m.length === 1 ? `镜托的三只爪还拢着。匣底还空着一处。` : `镜托的三只爪还拢着。匣底还有${'零一二三四五六'[m.length]}处空着。`, 4);
    }
    if (inv.held === 'lens') return void lay();
    if (inv.held) {
      sfx.deny();
      return hud.say('三只爪张得开开的，等着托一样圆的、平的东西。', 3.5);
    }
    sfx.tick(0.6);
    hud.say(bare && inv.has('lens') ? PICK : '镜托空着，三只爪张着。', 4);
    bare = true;
  };
  // 停在星跟前的时候，点那颗星、点匣子都算，和点镜托一样
  {
    const star = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), padMat());
    star.position.copy(dome.guestAt);
    env.root.add(star);
    const chest = padBox(5, 6.4, 4.2, [0, 3.2, 0], env.root);
    for (const [m, name] of [[star, '那颗星'], [chest, '匣子']] as const)
      input.add(m, { name, views: ['xing8', 'xia8'], fallback: true, enabled: lingering, onClick: () => void feng() });
  }
  input.add(hit, {
    name: '镜托',
    views: ['xia8', 'xing8'],
    enabled: () => env.live() && has(F.lock) && !has(F.feng) && !busy.on && rig.current.id !== 'wang8',
    onDragStart: () => (held = has(F.show)),
    onDrag: (c) => {
      if (!held) return;
      press = clamp(c.totalDy / 130, 0, 1);
      works.rise(1 - 0.32 * press);
      if (press >= 0.8) {
        held = false;
        void feng();
      }
    },
    onDragEnd: (c) => {
      if (held && !c.click && press > 0) {
        const p0 = press;
        sfx.latch();
        void tween(0.35, (k) => !busy.on && works.rise(1 - 0.32 * p0 * (1 - k)), ease.outBack);
      }
      // 还没到按它的时候：拖它和点它一样，说一句
      if (!held && !has(F.show) && !busy.on && !c.click && !c.cancelled && Math.hypot(c.totalDx, c.totalDy) > 14) top(true);
      held = false;
      press = 0;
    },
    onClick: () => top(true),
  });

  return {
    async rise() {
      await env.cam('tian8', 1.5);
      sfx.creak5(0.8, 0.5);
      await tween(1.1, (k) => works.heart(k), ease.inOutSine);
      sfx.haul(0.9);
      await tween(2.0, (k) => works.rise(k), ease.haul);
      sfx.clunk(0.7);
      if (!whole(has)) {
        hud.say('匣顶升起一只空镜托，爪子还拢着。', 4);
        await wait(1.6);
        await env.cam('xia8', 1.4);
      }
    },
    async ready() {
      await wait(0.8);
      await env.cam('tian8', 1.6);
      sfx.haul(0.6);
      await tween(0.9, (k) => works.arms(k), ease.outBack);
      sfx.latch();
      hud.say('六处都满了。镜托张开三只爪，等着托一样东西。', 5);
    },
    settle() {
      const lock = has(F.lock);
      const shut = has(F.feng);
      rig.override = null;
      touring = false;
      ebbing = false;
      ebb = sunk = 0;
      moon.wane(0);
      works.heart(lock && !shut ? 1 : 0);
      works.rise(lock && !shut ? 1 : 0);
      works.arms(whole(has) && lock ? (has(F.lens) ? 0.78 : 1) : 0);
      const up = has(F.lens) && !shut;
      works.reach(up ? 1 : 0);
      works.knobs(up ? 1 : 0);
      face(up ? readNow(has, (k, d) => state.get(k, d)).sky : 0);
      hand = off0 = off;
      const matched = up && has(F.star);
      dome.pin(matched ? dome.count : 0);
      dome.guest(matched ? 1 : 0, matched && has(F.show) ? 1 : 0);
      dome.hush(matched && has(F.show) ? 0.6 : 1);
      mirror.visible = has(F.lens) && !shut;
      mirror.position.set(0, 0, 0);
      mirror.rotation.z = 0;
      const lit = has(F.show) && !shut;
      haze = lit ? 1 : 0.25;
      moon.setAsh(shut ? 1 : 0, shut ? 1 : 0);
      if (lit) {
        run(true);
        env.relic('niao8')?.play(true);
        env.trips.rest(0.8);
        man.rotation.y = TO_BOX;
        void wait(3).then(waning);
      }
      sparse.on = lit;
      glow(lit ? 1 : 0);
      base.lift(has(F.key) && !shut ? 1 : 0);
      // 匣子升好了再摆光：光柱从镜子上起
      if (up || skyK) sky(up ? 1 : 0);
      else {
        moon.beam(0);
        moon.setCeiling(0, 0);
      }
      base.gild(9, has(F.key) && !shut ? 0.12 : 0);
      if (!has(F.key) || shut) base.root.visible = false;
      if (shut) ctx.seals.reseal(1);
      // 星对上了、还没看满屋一起动就刷新：从只剩那一颗接着来
      if (matched && !has(F.show)) {
        dome.guest(0, 0);
        const go = (): unknown => (input.locked || busy.on ? setTimeout(go, 200) : void alone());
        setTimeout(go, 400);
      }
    },
  };
}
