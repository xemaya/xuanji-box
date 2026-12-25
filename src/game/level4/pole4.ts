import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import { drags, firm, tug, yank, type L4Env } from './env4';
import { canHitch, canTurn, hookWords, L4_FLAG, notYet } from './logic';

export interface Pole {
  /** 眼下放下来几成（人拖着的时候会先跟着手走一截） */
  readonly k: number;
  /** 在卡子里颤几下，隔一阵颤一回，给人看见 */
  beckon(times?: number): void;
  /** 等着人动手的时候，隔一阵颤一下 */
  update(dt: number): void;
}

/**
 * 牵杆：折在鼓车的前脸上，头上一只铜环。车尾的铜钩对正了，拖它、点它，它就落下去套住铜钩（go4 的 hitch），别的零件齐不齐都不拦。
 * 还缺着东西的时候，再拖、再点，它又提得起来；样样都好了，锤坠着劲，就提不动了。
 * 没对上的时候点它、拖它，凑近两车当中看一眼：环在这头，钩在那头，偏在哪边。
 */
export function setupPole(env: L4Env, on: { hitch: () => Promise<void>; unhook: () => Promise<void> }): Pole {
  const { ctx, drum, has, now } = env;
  const { hud, sfx } = ctx;
  let bar = has(L4_FLAG.gua) ? 1 : 0, clock = 0, beat = 0, left = 0, was = false;
  const set = (k: number) => drum.setBar((bar = k));
  const hung = () => has(L4_FLAG.gua);
  /** 放得下去、提得起来 */
  const free = () => (hung() ? !env.sealed() : canHitch(has, now));
  const say = (): string => {
    if (hung()) return '锤坠着，铜环紧紧绷在铜钩上，提不起来了。';
    if (!canTurn(has)) return '牵杆头上是一只铜环。对面那辆车的车尾有一只铜钩，朝着别处。';
    return `牵杆够不着铜钩。${hookWords(now.turn)}`;
  };
  const wag = () => {
    sfx.tick(0.8);
    sfx.knock4(0.3, 420);
    const at = hung() ? 1 : 0;
    void tween(0.45, (k) => set(at ? 1 - 0.02 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) : 0.09 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k)), ease.linear).then(() => set(at));
  };
  /** 对好了：放手让它落下去；挂着的：提起来 */
  const move = () => {
    if (env.busy.on || !free()) return;
    left = 0;
    const down = !hung();
    void env.act(down ? on.hitch : on.unhook).then(() => (bar = hung() ? 1 : 0));
  };
  const ring = new THREE.Vector3();
  // 从铜环往铜钩那边拉（或者往回提）：拉过一小截就自己走完；没拉够，松手弹回去
  const pull = (sign: 1 | -1) => {
    const at = sign > 0 ? 0 : 1;
    const y = yank({ px: 30, line: () => [drum.ringAt(ring), new THREE.Vector3(sign, -0.9 * sign, 0)], set: (k) => set(at + sign * k), go: move }, env);
    y.onDrag = ((f) => (d) => {
      f?.(d);
      if (Math.abs(bar - at) > 0.16 && !env.busy.on) set(at + sign * 0.16);
    })(y.onDrag);
    return y;
  };
  const down = pull(1), up = pull(-1);
  const stiff = tug(env, {
    line: () => [drum.barHit.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 0, 0)],
    set: (k) => set(hung() ? 1 - 0.03 * Math.abs(k) : 0.16 * Math.max(0, k)),
    why: say,
    sound: () => sfx.knock4(0.35, 420),
  });
  ctx.input.add(drum.barHit, firm(env, {
    name: '牵杆',
    views: ['yard4'],
    cursor: 'grab',
    ...drags(() => (!free() ? stiff : hung() ? up : down)),
    onClick: () => {
      if (free()) return move();
      if (env.at() !== 'gou4') void env.go('gou4');
      wag();
      hud.say(say(), 5);
    },
  }));
  return {
    get k() {
      return bar;
    },
    beckon(times = 3) {
      if (hung()) return;
      left = times;
      clock = 0;
    },
    update(dt) {
      // 正对着、样样都好：一直等着人。只是对正了，或者刚接上木手：颤几回就歇
      const wait4 = env.docked && !notYet(has, now);
      if (env.docked && !was) left = Math.max(left, 3);
      was = env.docked;
      if (hung() || (!wait4 && left <= 0) || env.busy.on || ctx.input.dragging) return void (clock = 0);
      const t0 = clock;
      clock += dt;
      const t = clock % 2.4;
      if (t0 === 0 || t < t0 % 2.4) {
        beat = t0 === 0 ? 1 : 0.55;
        if (t0 > 0) left--;
        if (wait4 || left > 0) sfx.knock4(0.22 * beat, 420);
      }
      set(t < 0.55 && (wait4 || left > 0) ? 0.05 * beat * Math.abs(Math.sin(t * 26)) * (1 - t / 0.55) : 0);
    },
  };
}
