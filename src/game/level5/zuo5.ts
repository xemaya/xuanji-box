import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait, wrapPi } from '../../engine/tween';
import type { Ce } from './ce5';
import { Pile, place, plate, ruyi } from './craft5';
import { padMat, type L5Env } from './env5';
import { Y90 } from './lian5';
import { FOLD, L5_FLAG, L5_SAVE, rackReady, readStep, TURN_DEG, TURN_N } from './logic';
import type { Men } from './men5';
import { FACE_SUN, SEAT } from './size5';
import type { Ti } from './ti5';

/**
 * 奁底下的矮圆座：下头一圈定住的铜棘齿，上头黑漆描金的转盘。镜架没立起来，簧吃不上劲，推一下又晃回来；
 * 立起来以后一推一格，格格都紧一扣，奁跟着合回一层。只往一个方向走，五格，脸朝了日头。
 */
export interface Zuo {
  /** 走了几格（可以是小数） */
  set(t: number): void;
  turn(): number;
  /** 照走过的格数，把该合的合上（读档） */
  fold(): void;
  /** 镜架都齐了，圆座自己颤一颤，棘齿上过一道光：该转它了 */
  beckon(): void;
}
const STEP = (TURN_DEG * Math.PI) / 180;

export function buildZuo(env: Pick<L5Env, 'lac' | 'spin'>, base: THREE.Group): void {
  const { lac, spin } = env;
  const { black, bronze, gold, dark } = lac;
  // ---- 定住的一层：黑漆底盘，一圈铜棘齿
  const p = new Pile();
  p.turned(black, [[2.4, 0], [SEAT.r + 0.1, 0], [SEAT.r + 0.14, 0.02], [SEAT.r + 0.14, 0.07], [SEAT.r + 0.09, 0.1], [SEAT.r + 0.02, 0.115], [SEAT.r - 0.1, 0.12], [2.4, 0.12]], [0, 0, 0], 'y', 120);
  p.turned(gold, [[SEAT.r + 0.145, 0.036], [SEAT.r + 0.152, 0.042], [SEAT.r + 0.152, 0.05], [SEAT.r + 0.145, 0.056]], [0, 0, 0], 'y', 120);
  // 棘齿：一圈一百二十颗，斜着排。跟转盘的五格对得上（每格八颗）
  const saw = new THREE.Shape();
  const n = 120;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * Math.PI * 2, ((i + 0.86) / n) * Math.PI * 2];
    const [r0, r1] = [SEAT.r + 0.005, SEAT.r + 0.055];
    if (i) saw.lineTo(Math.cos(a) * r0, Math.sin(a) * r0);
    else saw.moveTo(r0, 0);
    saw.lineTo(Math.cos(b) * r1, Math.sin(b) * r1);
    saw.lineTo(Math.cos(b) * r0, Math.sin(b) * r0);
  }
  saw.closePath();
  const ring = new THREE.Path();
  ring.absarc(0, 0, 2.5, 0, Math.PI * 2, true);
  saw.holes.push(ring);
  p.add(bronze, plate(saw, 0.085, { bevel: 0.006, seg: 60 }), place([0, 0.115, 0], [-Y90, 0, 0]));
  // 日头那一边立着一只铜卡子，指着脸该朝的地方
  const a = FACE_SUN;
  const at = (r: number, y: number): [number, number, number] => [Math.sin(a) * r, y, Math.cos(a) * r];
  p.block(bronze, [0.2, 0.2, 0.07], at(SEAT.r + 0.13, 0.1), { rot: [0, a, 0], c: 0.014 });
  p.add(gold, plate(ruyi(0.16, 0.17, 0.4), 0.014, { bevel: 0.004 }), place(at(SEAT.r + 0.16, 0.05), [0, a, 0]));
  p.build(base);

  // ---- 转盘
  const q = new Pile();
  const R = SEAT.r;
  q.turned(black, [[R - 0.12, SEAT.base], [R - 0.02, SEAT.base + 0.005], [R, SEAT.base + 0.03], [R, SEAT.base + 0.06], [R - 0.03, SEAT.base + 0.08], [R - 0.045, SEAT.base + 0.13], [R - 0.03, SEAT.base + 0.18], [R - 0.05, SEAT.base + 0.215], [R - 0.09, SEAT.top], [0, SEAT.top]], [0, 0, 0], 'y', 120);
  for (const [r, y, t] of [[R + 0.002, SEAT.base + 0.045, 0.012], [R - 0.045, SEAT.base + 0.095, 0.006], [R - 0.045, SEAT.base + 0.165, 0.006]] as const) q.hoop(gold, r, t, [0, y, 0], 'y', 120, 6);
  // 盘面靠边两道金线，盘沿一圈莲瓣、一圈铜钉
  for (const [r, w] of [[R - 0.16, 0.012], [R - 0.21, 0.005]] as const) q.turned(gold, [[r + w, SEAT.top + 0.0025], [r - w, SEAT.top + 0.0025]], [0, 0, 0], 'y', 120);
  const m = 30;
  for (let i = 0; i < m; i++) {
    const b = (i / m) * Math.PI * 2;
    q.nail(gold, 0.02, [Math.sin(b) * (R - 0.044), SEAT.base + 0.13, Math.cos(b) * (R - 0.044)], 'z', 1);
  }
  // 四只扳手：推的时候手搭着的地方
  for (let i = 0; i < 4; i++) {
    const b = (i * Math.PI) / 2 + Math.PI / 4;
    const c: [number, number, number] = [Math.sin(b) * (R + 0.02), SEAT.base + 0.12, Math.cos(b) * (R + 0.02)];
    q.add(bronze, plate(ruyi(0.34, 0.24, 0.5), 0.03, { bevel: 0.008 }), place([c[0], SEAT.base + 0.02, c[2]], [0, b, 0]));
    q.rod(bronze, 0.03, 0.14, [Math.sin(b) * (R + 0.09), c[1], Math.cos(b) * (R + 0.09)], 'y', 12);
    q.nail(gold, 0.034, [Math.sin(b) * (R + 0.09), c[1] + 0.07, Math.cos(b) * (R + 0.09)], 'y');
  }
  q.add(dark, new THREE.CylinderGeometry(0.9, 0.9, 0.1, 40), place([0, SEAT.base - 0.06, 0]));
  q.build(spin);
}

export function setupZuo(env: L5Env, base: THREE.Group, o: { men: Men; ti: Ti; ce: Ce; aim: () => void; done: () => void }): Zuo {
  const { ctx, has, active, busy, spin } = env;
  const { input, state, sfx, hud, rig, stage } = ctx;
  const { men, ti, ce } = o;
  const F = L5_FLAG;
  buildZuo(env, base);

  let at = readStep(state.get(L5_SAVE.turn, 0), TURN_N);
  let steps = at;
  const set = (t: number) => {
    at = t;
    spin.rotation.y = FACE_SUN - (TURN_N - t) * STEP;
    env.st.setHour(-1 + clamp(t, 0, TURN_N) / TURN_N);
  };
  /** 第 n 格合上的那一层 */
  const shut = async (n: number) => {
    const now = [ti.now(0), ti.now(1), ti.now(2)];
    const run = (dur: number, f: (k: number) => void, end: () => void) => tween(dur, f, ease.thud).then(end);
    if (n === 1 && has(F.right)) await run(0.5, (k) => ce.right(1 - k), () => sfx.board(0.6));
    if (n === 2 && has(F.left)) await run(0.5, (k) => ce.left(1 - k), () => sfx.board(0.5));
    if (n === 3) {
      if (now.some((v) => v > 0)) await run(0.45, (k) => ([0, 1, 2] as const).forEach((i) => ti.set(i, Math.max(0, now[i]) * (1 - k))), () => sfx.board(0.4));
    }
    if (n === 4 && has(F.doors)) await run(0.55, (k) => men.set(1 - k), () => sfx.latch());
  };
  const fold = () => {
    if (at >= 1) ce.right(0);
    if (at >= 2) ce.left(0);
    if (at >= 3) for (const i of [0, 1, 2] as const) ti.set(i, 0);
    if (at >= 4) men.set(0);
  };

  /** 走到第 n 格：簧紧一扣，合回一层 */
  let walking = false;
  const notch = (n: number) => {
    steps = n;
    state.set(L5_SAVE.turn, n);
    sfx.wind(n - 1);
    jolt(rig, 0.006 + 0.0015 * n, 0.16);
    void shut(n);
    const what = FOLD[n - 1];
    if (n < TURN_N) hud.say(n === 1 ? `咔，紧了一扣。${what}自己合了回去。` : `又紧一扣，${what}合上了。`, 3);
  };
  const arrive = async () => {
    busy.on = true;
    await wait(0.5);
    busy.on = false;
    o.aim();
    hud.say('脸朝着日头了。里头的簧绷得满满的。', 4);
    o.done();
  };
  const step = async (to: number) => {
    walking = true;
    const from = at;
    // 先顶着棘齿，再一下子滑过去
    await tween(0.18 + 0.3 * (to - from), (k) => set(from + (to - from) * k), ease.stiff);
    set(to);
    notch(to);
    walking = false;
    o.aim();
    if (to === TURN_N) void arrive();
  };
  const back = async () => {
    walking = true;
    const from = at;
    await tween(0.3, (k) => set(from + (steps - from) * k), ease.thud);
    sfx.gear(0.6);
    walking = false;
  };
  const slack = async () => {
    walking = true;
    sfx.gear(0.5);
    const from = at;
    await tween(0.24, (k) => set(from + (0.2 - from) * k), ease.out);
    await tween(0.75, (k) => set(0.2 * Math.cos(k * Math.PI * 2.5) * (1 - k)), ease.linear);
    set(0);
    sfx.clunk(0.4);
    walking = false;
    hud.say(!has(F.lid) ? '圆座推得动，手一松又晃了回来，里头像是空转。' : '圆座推了又晃回来。盘里的镜架没立好，簧吃不上劲。', 4.5);
  };

  // =====================================================================
  //  手势：推着转，点一下走一格，按住接着走
  // =====================================================================
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(SEAT.r + 0.32, SEAT.r + 0.32, 0.5, 40, 1), padMat());
  pad.position.y = 0.2;
  base.add(pad);
  const Y = new THREE.Vector3(0, 1, 0);
  const X = new THREE.Vector3(1, 0, 0);
  /** 只在总览里推；凑近了别的机关要紧 */
  const far = () => rig.current.id === 'an5';
  const free = () => active() && !busy.on && !walking && at < TURN_N && !has(F.bloom);
  let g0 = 0;
  let v = 0;
  let pressing = false;
  let still = 0;
  // 奁身挡着的那一半盘子点不着：从镜头到点上，中间隔着奁
  const boxAt = new THREE.Box3(new THREE.Vector3(-2.3, 0.02, -1.6), new THREE.Vector3(2.3, 3.4, 1.6));
  const inv = new THREE.Matrix4();
  const lray = new THREE.Ray();
  const tmp = new THREE.Vector3();
  const clear = (ray: THREE.Ray, dist: number) => {
    lray.copy(ray).applyMatrix4(inv.copy(env.root.matrixWorld).invert());
    const h = lray.intersectBox(boxAt, tmp);
    return !h || h.distanceTo(lray.origin) > dist - 0.02;
  };
  // 镜架没立好的时候只认点：在它上头拖，照样是绕着看
  const idle = pad.clone();
  base.add(idle);
  input.add(idle, {
    name: '奁底下的矮圆座',
    views: ['an5'],
    visibleAt: clear,
    enabled: () => far() && free() && !rackReady(has),
    onClick: () => void slack(),
  });
  input.add(pad, {
    name: '奁底下的矮圆座',
    views: ['an5'],
    visibleAt: clear,
    enabled: () => far() && active() && !busy.on && at < TURN_N && !has(F.bloom) && rackReady(has),
    onDragStart: (c) => {
      g0 = angleAround(c.ray, base, Y, X) ?? 0;
      v = at;
      pressing = true;
      still = 0;
    },
    onDrag: (c) => {
      if (Math.hypot(c.totalDx, c.totalDy) > 6) pressing = false;
      if (!free()) return void (g0 = angleAround(c.ray, base, Y, X) ?? g0);
      const a = angleAround(c.ray, base, Y, X);
      if (a === null) return;
      v += wrapPi(a - g0) / STEP;
      g0 = a;
      v = clamp(v, steps - 0.1, TURN_N);
      set(v);
      if (v >= steps + 0.8) {
        const to = steps + 1;
        void step(to).then(() => (v = to));
      }
    },
    onDragEnd: (c) => {
      pressing = false;
      if (c.click || walking || busy.on) return;
      if (at > steps + 0.35) void step(steps + 1);
      else if (at !== steps) void back();
    },
    onClick: () => {
      if (free()) void step(steps + 1);
    },
  });
  stage.onUpdate((dt) => {
    if (!pressing) return;
    still += dt;
    if (still < 0.5 || !free()) return;
    still = 0.2;
    void step(steps + 1).then(() => (v = steps));
  });

  // =====================================================================
  //  引子：镜架都齐了，圆座自己颤一颤，沿着棘齿上过一道光
  // =====================================================================
  const sheen = new THREE.ShaderMaterial({
    uniforms: { at: { value: 0 }, k: { value: 0 } },
    vertexShader: 'varying float vA; void main(){ vA = atan(position.x, position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float at, k; varying float vA;
      void main(){ float d = vA - at; d = atan(sin(d), cos(d)); float g = exp(-d * d * 14.0); gl_FragColor = vec4(vec3(1.0, 0.8, 0.46) * g * k, 1.0); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const band = new THREE.Group();
  band.add(
    new THREE.Mesh(new THREE.CylinderGeometry(SEAT.r + 0.062, SEAT.r + 0.062, 0.1, 120, 1, true).translate(0, 0.155, 0), sheen),
    new THREE.Mesh(new THREE.RingGeometry(SEAT.r - 0.185, SEAT.r - 0.135, 120).rotateX(-Y90).translate(0, SEAT.top + 0.012, 0), sheen),
  );
  band.visible = false;
  base.add(band);
  let calling = false;
  const beckon = () => {
    if (calling || walking || pressing || at !== steps || at >= TURN_N) return;
    calling = true;
    band.visible = true;
    sfx.gear(0.35);
    // 颤着的时候要是推走了一格，就不管它了
    const was = at;
    const y = spin.rotation.y;
    const cam = Math.atan2(stage.camera.position.x - base.position.x, stage.camera.position.z - base.position.z);
    void tween(1.5, (k) => {
      sheen.uniforms.at.value = cam - 2 + 4 * k;
      sheen.uniforms.k.value = 0.75 * Math.sin(k * Math.PI);
      if (!walking && !pressing && at === was) spin.rotation.y = y + 0.011 * Math.sin(k * 40) * Math.exp(-k * 7);
    }, ease.linear).then(() => {
      band.visible = false;
      calling = false;
      if (!walking && !pressing && at === was) spin.rotation.y = y;
    });
  };
  let t = 0;
  let next = 0.5;
  stage.onUpdate((dt) => {
    if (!far() || rig.busy || !free() || !rackReady(has)) return void ([t, next] = [0, 0.5]);
    t += dt;
    if (t < next) return;
    next = t + 8;
    beckon();
  });

  set(at);
  return { set, turn: () => steps, fold, beckon };
}
