import * as THREE from 'three';
import { clamp, ease, lerp, tween, wait } from '../../engine/tween';
import { addGive, addPickup, type L7Env } from './env7';
import { got, JIA_N, L7_FLAG, L7_SAVE, liftJia, nextJia, readJia } from './logic';
import { V } from './shell7';

/** 甲片梢头离铰多远（甲片自己的坐标） */
const TIP = V(0, -0.45, 0.05);
/** 轮到掀的那片，梢头自己翘着多少 */
const PEEP = 0.1;

/**
 * 左臂的护臂：六片甲一片压着一片，绕着胳膊叠一圈。没被压着的那片梢头微微翘着，掀起来，咔一声立住，
 * 整圈护臂跟着转过一片，下一片到了眼前。四下掀完：后两下，边上那片让它带着一起翻开。
 * 被压着的掀不动，压着它的那片自己抖一下、亮一道边。全掀开了，脾嵌在里头。
 */
export function setupJia(env: L7Env) {
  const { ctx, fig, has, active, busy } = env;
  const { state, hud, sfx, input } = ctx;
  const { plates, turn } = fig.bracer;

  let up = 0;
  /** 每片眼下掀开几成；整圈转过了几片 */
  const at = plates.map(() => 0);
  const set = (i: number, v: number) => plates[i].set((at[i] = v));
  let ring = 0;
  const spin = (v: number) => turn((ring = v));
  const rest = (i: number) => (i < up ? 1 : i === up ? PEEP : 0);
  let moving = -1;
  const spring = (i: number, to: number, dur: number, e = ease.settle) => {
    const a = at[i];
    return tween(dur, (k) => set(i, lerp(a, to, k)), e);
  };
  const lift = async (i: number) => {
    up = nextJia(i);
    state.set(L7_SAVE.jia, up);
    moving = i;
    hud.hush();
    sfx.plate(i);
    let rise = spring(i, 1, 0.75);
    if (up > i + 1) {
      // 边上那片搭着它的边，慢半拍也翻开
      await wait(0.13);
      sfx.plate(i + 1);
      rise = spring(i + 1, 1, 0.75);
    }
    // 立住的那一下带着整圈往前转，下一片到了眼前，梢头跟着翘起来
    const face = Math.min(up, JIA_N - 1);
    await wait(0.22);
    sfx.gear(0.8);
    await tween(0.42 + 0.12 * (face - ring), ((a) => (k: number) => spin(lerp(a, face, k)))(ring), ease.outBack);
    sfx.tick(0.8);
    if (up < JIA_N) void spring(up, PEEP, 0.4);
    await rise;
    moving = -1;
    if (up === 1) hud.say('甲片弹起来，咔的一声立住了。护臂转过一片，露出下一片的梢头。', 4);
    else if (up === JIA_N) {
      sfx.bell(1174.7, 0.08, 0.1, 1.4);
      hud.say('六片甲像花瓣一样全立起来了，里头嵌着一弯木头。', 4.5);
    } else if (up > i + 1) hud.say('边上那片也跟着翻开了。', 2.6);
  };
  /** 被压着：它自己顶一下；压着它的那片抖着亮起边来，一片传一片，传到最上头 */
  const flash = async (i: number, big: boolean) => {
    const a = at[i];
    sfx.plate(i, big ? 0.45 : 0.25);
    await tween(big ? 0.6 : 0.3, (k) => {
      set(i, a + (big ? 0.12 : 0.07) * Math.abs(Math.sin(k * Math.PI * (big ? 3 : 1))) * (1 - 0.6 * k));
      plates[i].glow(Math.sin(Math.PI * Math.min(1, k * 1.15)));
    }, ease.linear);
    set(i, a);
    plates[i].glow(0);
  };
  const stuck = async (i: number, by: number) => {
    moving = i;
    sfx.tick(1);
    hud.say('掀不动，它的边压在底下。亮起边来的那片压着它。', 3.5);
    const a = at[i];
    await tween(0.14, (k) => set(i, lerp(a, 0.03, k) * (1 - k)), ease.linear);
    set(i, 0);
    for (let j = by; j > up; j--) {
      void flash(j, false);
      await wait(0.11);
    }
    await flash(up, true);
    moving = -1;
  };
  /** 掀开的压一下，弹回来 */
  const flap = async (i: number) => {
    moving = i;
    sfx.plate(i, 0.5);
    const a = at[i];
    if (a > 0.95) await tween(0.12, (k) => set(i, 1 - 0.16 * k), ease.out);
    await spring(i, 1, 0.45);
    moving = -1;
    hud.say('这片已经立住了。', 2.2);
  };

  let drag: { i: number; f: (dx: number, dy: number) => [number, number] } | null = null;
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  plates.forEach((p, i) =>
    input.add(p.hit, {
      name: '甲片',
      views: ['bi7'],
      cursor: 'grab',
      enabled: () => active() && !busy.on,
      onDragStart: () => {
        // 还在转、还在抖的时候，按住了也不接手（镜头也别跟着转）
        if (moving >= 0) return void (drag = null);
        // 梢头从扣着到立住，在屏上走哪个方向
        p.set(0);
        p.g.updateWorldMatrix(true, false);
        p.g.localToWorld(A.copy(TIP));
        p.set(0.7);
        p.g.updateWorldMatrix(true, false);
        p.g.localToWorld(B.copy(TIP));
        p.set(at[i]);
        drag = { i, f: env.along(A, B) };
      },
      onDrag: (d) => {
        if (drag?.i !== i) return;
        const [t, q] = drag.f(d.totalDx, d.totalDy);
        const r = liftJia(up, i);
        // 横着拖也算在往外掀，只是费劲一点
        if (r === 'ok') {
          set(i, clamp(PEEP + 0.7 * Math.max(t, 0.5 * q), PEEP * 0.4, 1.05));
          if (nextJia(i) > i + 1) set(i + 1, 0.75 * Math.max(0, at[i] - 0.2));
        }
        else if (r === 'done') set(i, 1 + 0.2 * Math.tanh(t));
        else set(i, 0.035 * Math.tanh(2 * Math.hypot(t, q)));
      },
      onDragEnd: (d) => {
        const h = drag;
        drag = null;
        if (d.click || h?.i !== i) return;
        const r = liftJia(up, i);
        if (r === 'done') return void flap(i);
        if (r !== 'ok') return void stuck(i, r.by);
        if (at[i] > 0.3 && !d.cancelled) return void lift(i);
        sfx.tick(0.8);
        void spring(i, PEEP, 0.35);
        if (nextJia(i) > i + 1) void spring(i + 1, 0, 0.35);
      },
      onClick: () => {
        if (moving >= 0) return;
        const r = liftJia(up, i);
        if (r === 'ok') void lift(i);
        else if (r === 'done') void flap(i);
        else void stuck(i, r.by);
      },
    }),
  );

  input.add(fig.bracer.guard, {
    name: '护臂', views: ['bi7'], cursor: 'default',
    enabled: () => active() && !busy.on,
    onClick: () => {
      if (moving >= 0) return;
      if (up >= JIA_N || has(got('pi7'))) return sfx.tick(0.5), hud.say('护臂在胳膊上轻轻一转，又停住了。', 2.6);
      hud.say('一片压着一片，扣得很紧。只有一片的梢头翘着。', 3.2);
      void flash(up, true);
    },
  });
  addGive(fig.bracer.guard, (x) => moving < 0 && turn(ring + 0.1 * x));

  addPickup(env, fig.stash['脾'], 'pi7', {
    views: ['bi7'], pad: 0.045, when: () => up === JIA_N && moving < 0,
    onPick: () => hud.say('一弯木头月牙，上下箍着金线。', 3),
  });

  return {
    /** 它的手活了：六片甲挨个啪啪扣上，整圈转回去 */
    async close(gap = 0.09) {
      const from = ring;
      if (from) void tween(0.2 + JIA_N * gap, (k) => spin(from * (1 - k)), ease.inOut);
      await Promise.all(plates.map(async (_, j) => {
        const i = JIA_N - 1 - j;
        if (at[i] < 0.5) return;
        await tween(0.01 + j * gap, () => {}, ease.linear);
        await tween(0.17, (k) => set(i, 1 - k), ease.in);
        sfx.plate(i, 0.6);
        await tween(0.12, (k) => set(i, 0.07 * Math.sin(Math.PI * k)), ease.linear);
        set(i, 0);
      }));
    },
    settle() {
      up = readJia(state.get(L7_SAVE.jia, 0), has);
      moving = -1;
      // 脾装上以后，护臂自己扣着
      const shut = has(env.part('pi7').fixed) || has(L7_FLAG.wu);
      plates.forEach((p, i) => (set(i, shut ? 0 : rest(i)), p.glow(0)));
      spin(shut ? 0 : Math.min(up, JIA_N - 1));
    },
    get up() {
      return up;
    },
  };
}
