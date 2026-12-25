import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Relic, RelicHand } from '../ctx';
import { padBox, type L4Env } from './env4';
import type { Go } from './go4';
import { leftOver, LOOP_LEN, loopAt, ROUTE_LEN, routeAt, strikes, STROKE } from './logic';
import { LEFT } from './parts4';
import { toWorld } from './station4';

/**
 * 第四关交给第八关的信物：指南车停在窗下。把车推一把，后头的鼓响一声，车尾底箱的锁舌就跳开，
 * 红布上躺着修车时用剩的那只齿轮（玩家从轴上拿下来的那一只，小的、大的都可能）。
 * 满屋一起动的时候，两辆车连着绕小圈，鼓一路响，木人的手始终指着窗。平时不动，只在 l8_start 以后由第八关调。
 */
export function relic4(env: L4Env, p: { go: Go; lamp: (k: number) => void }): Relic {
  const { ctx, car, drum, yard } = env;
  const { sfx, stage } = ctx;
  const part = car.old.root;
  padBox(0.5, 0.5, 0.3, [0, 0, 0], part);
  const hit = padBox(1.4, 0.5, 0.5, [0, 0.65, -1.25], car.body);
  (hit.material as THREE.Material).side = THREE.DoubleSide;
  // 两辆车身上哪儿都推得动
  const push = [padBox(1.9, 2.6, 2.9, [0, 1.6, 0.2], car.body), padBox(1.9, 2.8, 2.2, [0, 1.6, 0], drum.root)];
  // 点区挂在本关的零件身上，先藏着，到了终章才露（trips8.ts）：不然拾取顺着父级找上来，会替本关的零件多占一块点得着的地方
  for (const o of [hit, ...push]) o.visible = false;
  const up = yard.socket.userData.up as number;
  /** 齿轮从箱底升起来，侧过脸朝着人 */
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, 0.85, 0));
  const rise = (k: number) => {
    const { at, turn } = car.spareAt[LEFT.g];
    // 停在红布的正上方。大的那只差不多和箱子一样宽，只抬起一半，不蹭着车帮
    const big = LEFT.g === 'da4';
    part.position.set(at.x + (0.24 - at.x) * k, at.y + (0.84 - at.y) * k, at.z + ((big ? -0.95 : -0.87) - at.z) * k);
    part.quaternion.slerpQuaternions(q0.setFromEuler(turn), q1, big ? 0.5 * k : k);
  };
  /** 箱里那只换成信物来管：两个样子叠在一处，只露一个 */
  const mine = () => {
    LEFT.g = leftOver(env.now);
    car.old.show(LEFT.g);
    for (const m of Object.values(car.spare)) m.visible = false;
  };

  /** 底箱开着没有。上路以前先合上 */
  let open = 0;
  let run = 0, speed = 0, want = 0, hits = 0, sock = 0;
  const pose = (d: number) => {
    // 走在小圈上：木人的手不跟着车转，一直指着窗
    const c = loopAt(d);
    p.go.travel(d, loopAt);
    void c;
  };
  stage.onUpdate((dt) => {
    if (!want && speed < 1e-3 && sock <= 0) return;
    const h = Math.min(dt, 1 / 20);
    // 先把手从铜口里让出来
    const to = want || run > 0 ? 1 : 0;
    if (sock !== to) {
      sock = THREE.MathUtils.clamp(sock + Math.sign(to - sock) * h * 1.6, 0, 1);
      yard.socket.position.y = up - 0.32 * (1 - ease.inOutSine(sock));
      if (to && sock < 1) return;
    }
    if (!want && !run) return;
    const left = LOOP_LEN - run;
    // 停的时候把这一圈走完，慢慢收住，正好停回窗下
    const v = want ? 1.35 : Math.min(1.35, 0.12 + left * 0.42);
    speed += (v - speed) * (1 - Math.exp(-h * (want ? 1.6 : 5)));
    run += speed * h;
    if (run >= LOOP_LEN) {
      if (!want) {
        run = speed = hits = 0;
        p.go.travel(ROUTE_LEN, routeAt);
        sfx.latch();
        return;
      }
      run -= LOOP_LEN;
      hits = strikes(run);
    }
    pose(run);
    const n = strikes(run);
    if (n !== hits) {
      hits = n;
      sfx.drum(n % 3 === 1 ? 0.35 : 0.12);
      drum.thump(n % 3 === 1 ? 0.9 : 0.5);
    }
  });

  return {
    id: 'chi8',
    view: { target: toWorld(4.6, 10.2, 0.78), yaw: -Math.PI / 2 - 0.49, pitch: 0.24, dist: 4.4 },
    near: { target: toWorld(4.9, 10.42, 0.36), yaw: -Math.PI / 2 + 0.1, pitch: 0.55, dist: 1.05 },
    hit,
    name: '车尾的底箱',
    part,
    settle(state) {
      car.setTongue(state ? 1 : 0);
      car.setBox(state ? 1 : 0);
      mine();
      open = state ? 1 : 0;
      car.chi.visible = false;
      part.visible = state === 1;
      part.scale.setScalar(1);
      rise(state ? 1 : 0);
    },
    hand(h: RelicHand) {
      const A = new THREE.Vector3(), B = new THREE.Vector3();
      const cam = stage.camera;
      /** 车推出去多远（格）；到 STROKE 鼓就响 */
      let d = 0, on = false, n = 0;
      const roll = (to: number) => {
        d = to;
        pose(d);
        yard.socket.position.y = up - 0.32 * (1 - ease.inOutSine(Math.min(1, d / (STROKE * 0.7))));
        if (strikes(d) === n) return;
        n = strikes(d);
        if (!n) return;
        sfx.drum(0.9);
        drum.thump(1);
      };
      /** 松手：车自己退回原处 */
      const back = (sec: number) => {
        const from = d;
        return tween(sec, (k) => roll(from * (1 - k)), ease.inOutSine);
      };
      /** 鼓响了：锁舌跳开，车退回原处 */
      const rung = async () => {
        sfx.latch();
        void tween(0.25, (k) => car.setTongue(k), ease.outBack);
        await wait(0.12);
        await back(0.4);
        h.right();
      };
      // 点在底箱上的，算点底箱：推车的点区把它整个罩在里头，得让开
      const probe = new THREE.Raycaster();
      const offBox = (ray: THREE.Ray) => {
        probe.ray.copy(ray);
        return !probe.intersectObject(hit).length;
      };
      for (const o of push)
        h.add(o, {
          name: '指南车',
          cursor: 'grab',
          visibleAt: offBox,
          onDragStart: () => {
            on = true;
            n = 0;
          },
          onDrag: (c) => {
            if (!on) return;
            // 手沿着车走的方向在屏幕上拖了多少，车就走多少
            const p0 = loopAt(0), p1 = loopAt(STROKE);
            A.copy(toWorld(p0.x, p0.y, 0.5)).project(cam);
            B.copy(toWorld(p1.x, p1.y, 0.5)).project(cam);
            const x = ((B.x - A.x) / 2) * innerWidth, y = ((A.y - B.y) / 2) * innerHeight;
            const l = Math.max(30, Math.hypot(x, y));
            roll(THREE.MathUtils.clamp(((c.totalDx * x + c.totalDy * y) / (Math.hypot(x, y) || 1) / l) * STROKE, 0, STROKE * 1.02));
            if (d < STROKE) return;
            on = false;
            h.answer(rung);
          },
          onDragEnd: (c) => {
            if (!on) return;
            on = false;
            if (c.click) return;
            h.answer(() => back(0.35), d > 0.02 ? undefined : '往前推，车才走。');
          },
          onClick: () =>
            h.answer(async () => {
              sfx.roll4(0.5);
              n = 0;
              await tween(0.55, (k) => roll(STROKE * 1.01 * k), ease.inOutSine);
              await rung();
            }),
        });
      // 直接去拽底箱：锁舌扣着
      const locked = () =>
        h.answer(async () => {
          sfx.deny();
          await tween(0.35, (k) => car.setBox(0.035 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k)), ease.linear);
          car.setBox(0);
        }, '锁舌扣着，拉不开。');
      h.add(hit, { name: '车尾的底箱', onDragStart: () => {}, onDragEnd: (c) => void (c.click || locked()), onClick: locked });
      return () => h.answer(async () => {
        sfx.knock4(0.5, 200);
        await wait(0.3);
      }, '车没动。车尾的底箱叫锁舌扣着。');
    },
    /** 锁舌已经跳开（鼓响的时候），底箱自己弹出来 */
    async act() {
      open = 1;
      mine();
      car.setTongue(1);
      part.visible = true;
      part.scale.setScalar(1);
      rise(0);
      sfx.slide(0.6, 0.7);
      await tween(0.8, (k) => car.setBox(k), ease.haul);
      sfx.knock4(0.6, 240);
      await wait(0.25);
      sfx.bell(784, 0.14, 0, 2.4);
      await tween(1.3, rise, ease.inOutSine);
    },
    play(on) {
      if (on && !run) speed = 0;
      if (on && open) {
        open = 0;
        part.visible = false;
        car.setTongue(0);
        void tween(0.7, (k) => car.setBox(1 - k), ease.inOutSine);
      }
      want = on ? 1 : 0;
    },
    lamp: p.lamp,
  };
}
