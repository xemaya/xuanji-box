import * as THREE from 'three';
import { clamp, ease, jolt, lerp, tween, wait } from '../../engine/tween';
import { ghostOf } from '../repair';
import { addGap, addGive, addPickup, addRemark, type L7Env } from './env7';
import { CAP_OPEN } from './figure7';
import { got, L7_FLAG } from './logic';
import { V } from './shell7';
import { STAND_YAW } from './station7';

/**
 * 幞头：右边缺一只翅，头就往左坠着。插上，两翅一平；捏住哪边的翅尖一扳，帽盖就掀开，
 * 头顶是一只小铜碗，肝搁在里头。肝装进胸口，帽盖自己合上，眼睛才亮。
 */
export function setupCap(env: L7Env) {
  const { ctx, fig, moves, has, active, busy, on } = env;
  const { state, hud, sfx, rig, input } = ctx;
  const { cap, feet, wingZones } = fig;

  // 翅上挂着一块看不见的点区，做影子时去掉，不然浮出来的是个方盒
  const bare = feet.R.clone();
  const pads: THREE.Object3D[] = [];
  bare.traverse((o) => o instanceof THREE.Mesh && !(o.material as THREE.Material).visible && pads.push(o));
  for (const o of pads) o.removeFromParent();
  addGap(env, {
    part: 'chi7', hit: fig.socket, views: ['tou7'], model: feet.R, ghost: ghostOf(bare, ctx.lens.glowMat(undefined, 0x58c8f0, 0.6)),
    miss: '帽子右边只有一个方插孔，左边那只长翅还在。',
    fit: async () => {
      hud.hush();
      feet.R.visible = true;
      const x = feet.R.position.x;
      await tween(0.5, (k) => (feet.R.position.x = x - 0.75 * (1 - k)), ease.thud);
      sfx.latch();
      jolt(rig, 0.01, 0.2);
      await wait(0.12);
      await moves.level();
      hud.say('两只翅一平，它的头正过来了。', 3.5);
    },
  });

  /** 帽盖眼下该敞着：掀开过，肝还没装回去 */
  const agape = () => has(L7_FLAG.mao) && !on('gan7');
  /** 合上以后不再掀了：翘一丝，又扣回去 */
  const shut = () => has(L7_FLAG.mao) && on('gan7');
  let k = 0;
  let side: 1 | -1 = -1;
  let running = false;
  const set = (v: number) => cap.set((k = v), side);
  const swing = async (to: number, dur: number) => {
    running = true;
    const a = k;
    await tween(dur, (t) => set(lerp(a, to, t)), ease.settle);
    running = false;
  };
  /** 从帽盖没挡着的那一边往碗里看 */
  const peek = () => void (rig.views.get('ding7')!.yaw = STAND_YAW + side * 0.95);
  const open = async () => {
    state.set(L7_FLAG.mao);
    busy.on = true;
    sfx.creak7(0.35, 0.6);
    // 碗口朝天：镜头跟着抬上去往里看
    peek();
    void rig.go('ding7', 1.1);
    await swing(1, 0.95);
    sfx.latch();
    busy.on = false;
    hud.say('帽盖掀开了。头顶是一只小铜碗，碗里搁着一块木头。', 4.5);
  };
  /** 只剩一只翅：一头翘起来，另一头没着落，又磕回去 */
  const half = async () => {
    running = true;
    sfx.tick(1);
    const a = k;
    await tween(0.25, (t) => set(lerp(a, 0.09, t)), ease.out);
    await tween(0.16, (t) => set(0.09 * (1 - t)), ease.in);
    sfx.clunk(0.45);
    running = false;
    hud.say('帽盖翘了一下，又磕了回去。那一头没有翅压着，吃不住劲。', 4.2);
  };
  /** 掀开以后再碰它 */
  const quiver = () => {
    sfx.tick(0.6);
    void tween(0.4, (t) => set(1 + 0.03 * Math.sin(Math.PI * 4 * t) * (1 - t)), ease.linear);
    hud.say('帽盖支着，翅尖颤了两颤。', 2.2);
  };
  /** 合上以后再碰它：翘起一丝，自己又扣紧 */
  const flick = async () => {
    running = true;
    sfx.tick(0.8);
    const a = k;
    await tween(0.2, (t) => set(lerp(a, 0.05, t)), ease.out);
    await tween(0.16, (t) => set(0.05 * (1 - t)), ease.in);
    sfx.clunk(0.35);
    running = false;
    hud.say('帽盖自己扣得好好的，两只翅颤了颤。', 2.6);
  };
  /** 翅尖在头里的位置（帽盖扣着的时候） */
  const TIP = V(1.15, 0.8, -0.35);
  const A = V(0, 0, 0);
  const B = V(0, 0, 0);
  let f: ((dx: number, dy: number) => [number, number]) | null = null;
  for (const n of ['L', 'R'] as const) {
    const s = n === 'L' ? 1 : -1;
    input.add(wingZones[n], {
      name: '帽翅',
      views: ['tou7', 'ding7'],
      cursor: 'grab',
      enabled: () => active() && !busy.on,
      onDragStart: () => {
        if (running) return void (f = null);
        fig.look.updateWorldMatrix(true, false);
        fig.look.localToWorld(A.copy(TIP).setX(s * TIP.x));
        const h = cap.hinge[n].position;
        const [x, y] = [s * TIP.x - h.x, TIP.y - h.y];
        const c = s * CAP_OPEN;
        fig.look.localToWorld(B.set(h.x + x * Math.cos(c) - y * Math.sin(c), h.y + x * Math.sin(c) + y * Math.cos(c), TIP.z));
        f = env.along(A, B);
      },
      onDrag: (d) => {
        if (!f) return;
        const [t, q] = f(d.totalDx, d.totalDy);
        // 掀开以后按一按，翅还是颤的
        if (agape()) return set(1 + 0.05 * Math.tanh(t));
        // 往上扳，帽盖朝这边掀；往下压，是撬对面那一边；横着推，也撬得动，只是费劲
        const v = Math.abs(t) + 0.45 * q;
        if (Math.abs(t) > 0.04) side = t > 0 ? s : -s as 1 | -1;
        set(on('chi7') && !shut() ? clamp(v, 0, 1) : 0.09 * Math.tanh(3 * v));
      },
      onDragEnd: (d) => {
        const h = f;
        f = null;
        if (d.click || !h) return;
        if (agape()) return void swing(1, 0.4).then(() => sfx.tick(0.6));
        if (shut()) return void flick();
        if (!on('chi7')) return void half();
        if (k > 0.28 && !d.cancelled) return void open();
        void swing(0, 0.4).then(() => sfx.tick(0.8));
        hud.say('帽盖翘起一条缝，又合上了。', 2.6);
      },
      onClick: () => {
        if (running) return;
        if (agape()) return quiver();
        side = s;
        if (shut()) return void flick();
        if (!on('chi7')) return void half();
        // 捏住翅尖抬一抬，帽盖就跟着掀起来
        running = true;
        sfx.gear(0.8);
        void tween(0.4, (t) => set(0.14 * t), ease.stiff).then(open);
      },
    });
  }

  // 帽盖本身：光溜溜的没处下手，推一下，翅跟着颤
  input.add(fig.capHit, {
    name: '帽盖', views: ['tou7', 'ding7'],
    enabled: () => active() && !busy.on,
    onClick: () => {
      if (running) return;
      if (agape()) return quiver();
      if (shut()) return void flick();
      running = true;
      sfx.tick(0.9);
      const both = on('chi7');
      side = -1;
      void tween(0.5, (t) => set((both ? 0.07 : 0.025) * Math.abs(Math.sin(Math.PI * 3 * t)) * (1 - t)), ease.linear).then(() => {
        set(0);
        running = false;
      });
      hud.say(both ? '帽盖动了一动，光溜溜的捏不住。两只翅跟着直颤。' : '帽盖扣得很紧，光溜溜的，没处下手。', 3.4);
    },
  });
  addGive(fig.capHit, (x, y) => {
    if (running) return;
    if (agape()) return set(1 - 0.05 * Math.min(1, Math.hypot(x, y)));
    side = x > 0 ? -1 : 1;
    set((on('chi7') ? 0.05 : 0.02) * Math.min(1, Math.hypot(x, y)));
  });
  // 肝拿走以后，碗空了
  addRemark(env, '头顶的碗', ['tou7', 'ding7'], fig.bowlHit, () => '小铜碗空了，碗底四只小爪还张着。', {
    when: () => agape() && has(got('gan7')),
    sound: () => sfx.bell(784, 0.08, 0, 1.6),
    sway: (x, y) => moves.tilt(0.05 * x, 0.04 * y),
  });
  // 空着的插孔
  addGive(fig.socket, (x, y) => moves.tilt(0.05 * x, 0.04 * y));

  addPickup(env, fig.stash['肝'], 'gan7', {
    views: ['tou7', 'ding7'], pad: 0.05, when: () => has(L7_FLAG.mao),
    onPick: () => hud.say('一块木肝，一头圆，一头尖。', 3),
  });

  return {
    async close() {
      if (k < 0.5) return;
      await tween(0.4, (t) => set(1 - t), ease.in);
      set(0);
      sfx.clunk(0.6);
    },
    settle: () => {
      side = -1;
      peek();
      set(agape() ? 1 : 0);
    },
  };
}
