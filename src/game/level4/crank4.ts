import * as THREE from 'three';
import type { DragCtx } from '../../engine/interact';
import { clamp, ease, jolt, tween } from '../../engine/tween';
import { addPickup, alsoTake, drags, facing, firm, fromAfar, onSide, padBox, seen, tug, type L4Env, type View4 } from './env4';
import { fixed, got, HAND_AT, handFree, L4_FLAG, SLIP_AT, TOP_AT, XIE } from './logic';
import { CRANK, TURNS } from './drum4';
import type { Roll } from './roll4';
import type { WedgePart } from './wedge4';

const TAU = Math.PI * 2;

export interface Crank {
  /** 选中木楔点鼓车：塞到轮前。true = 这一下用掉了 */
  chock(): boolean;
  /** 点轮前的木楔：抽出来 */
  unchock(): void;
  setLift(k: number): void;
  readonly lift: number;
  /** 锤在绳子上轻轻晃一下，给人看见 */
  sway(): void;
  /** 自己松开摇柄（刷新、换关时） */
  update(dt: number): void;
}

/**
 * 摇锤：摇柄一摇锤就升，绳子也拽着车往前溜；轮前没有东西挡着，锤就存不住。塞上木楔，棘爪一齿一齿咬着，摇多少算多少。
 */
export function setupCrank(env: L4Env, get: () => { roll: Roll; wedge: WedgePart; drive: () => Promise<void> }): Crank {
  const { ctx, drum, now, has } = env;
  const { input, hud, sfx, inv } = ctx;
  let lift = now.lift;
  let tooth = 0;
  const setLift = (k: number) => {
    lift = k;
    drum.setLift(k);
  };
  setLift(lift);
  const chocked = () => now.wedge === 'drum';

  // ---- 摇
  let held = false, last: number | null = null, still = 0, moved = 0;
  let told = 0, seenHand = false, backTold = false;
  const feed = (a: number) => {
    if (!held || env.busy.on) return;
    if (a < 0) {
      // 棘轮只认一个方向
      drum.pawl(clamp(-a * 6, 0, 1));
      moved = Math.min(0, moved) + a;
      // 塞没塞木楔都一样：反着摇，一把里头说一次
      if (!backTold && moved < -0.35) {
        backTold = true;
        sfx.tick(0.8);
        hud.say('棘爪卡住了，往这边摇不动，只能往另一边摇。', 3);
      }
      return;
    }
    moved = Math.max(0, moved) + a;
    const k = Math.min(1, lift + a / (TAU * TURNS));
    setLift(k);
    const n = Math.floor(k * TURNS * 14);
    if (n !== tooth) {
      tooth = n;
      sfx.pawl(0.8);
      void tween(0.1, (q) => drum.pawl(1 - q), ease.out);
    }
    if (chocked()) {
      now.lift = k;
      if (k >= TOP_AT) void top(k);
      else if (!seenHand && !has(got('shou4')) && handFree(now)) {
        seenHand = true;
        sfx.bell(1318.5, 0.07, 0, 1.6);
        glint = 1;
      }
      return;
    }
    if (k >= SLIP_AT || get().roll.nears(k)) return void slip();
    get().roll.lean(k);
  };
  /** 差一点就到顶：剩下的自己跳上去，两只耳朵顶住导杆上的铜箍，一声、一顿 */
  const top = (k: number) =>
    env.act(async () => {
      held = false;
      now.lift = 1;
      env.save();
      await tween(0.16, (q) => setLift(k + (1 - k) * q), ease.in);
      sfx.latch();
      sfx.clunk(0.9);
      sfx.bell(523.3, 0.06, 0.02, 1.4);
      jolt(ctx.rig, 0.008, 0.2);
      hud.say(has(L4_FLAG.gua) ? '「嗒」，铜锤顶住了铜箍，到顶了。' : '「嗒」，铜锤顶住了铜箍，到顶了。轮子前头塞着木楔，它就一直吊在上头。', 4.5);
      await tween(0.34, (q) => drum.setLift(1 - 0.022 * Math.abs(Math.sin(q * Math.PI * 2)) * (1 - q)), ease.linear);
      setLift(1);
    });
  /** 松了手，锤停在半道：说一声还没到顶 */
  let short = 0;
  const halfway = () => {
    if (now.lift < 0.12 || now.lift >= 1 || short > 2) return;
    // 木手刚露出来、还没拿：先让人看它
    if (short === 0 && !has(got('shou4')) && now.lift < 0.5) return;
    short++;
    hud.say('铜锤吊在半道上，离顶上那对铜箍还差一截。', 4);
  };
  const slip = () =>
    env.act(async () => {
      held = false;
      const k0 = lift;
      sfx.gear(1);
      // 车一溜出去就说，不等它滚回来。头一声鼓要响了：话留给鼓
      if (k0 >= 0.12 && !get().roll.loud) {
        told++;
        const two = has(L4_FLAG.gua) ? '两辆车一齐' : '车';
        if (told === 1) hud.say(`${two}往前一溜，铜锤又落了下去。`, 5);
        else if (told < 4) hud.say(`${two}又溜了。鼓车的轮子前头没有东西挡着，锤待不住。`, 4.5);
      }
      let hit = false;
      await get().roll.surge((k) => {
        const q = Math.min(1, k * 1.25);
        setLift(k0 * (1 - q * q));
        if (q >= 1 && !hit) {
          hit = true;
          sfx.clunk(1);
        }
      });
    });

  const ang = (d: DragCtx): number | null => {
    const p = onSide(d, drum.body, CRANK.x + 0.1);
    if (!p) return null;
    const y = p.y - CRANK.y, z = p.z - CRANK.z, r = Math.hypot(y, z);
    path = at ? Math.hypot(y - at[0], z - at[1]) : 0;
    at = [y, z];
    if (hub === null) hub = r < 0.2;
    return r < 0.06 ? null : Math.atan2(z, y);
  };
  /** 指头上一回在哪、这一下走了多远；是不是抓着轴心起的手 */
  let at: [number, number] | null = null, path = 0, hub: boolean | null = null;
  const right = new THREE.Vector3(1, 0, 0);
  const see = facing(env, drum.body, CRANK, right);
  /** 到顶了还摇：顶一下就回来 */
  const full = tug(env, {
    line: () => [drum.crankHit.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, -1, 0)],
    set: (k) => drum.setLift(1 - 0.006 * Math.abs(k)),
    why: () => '铜锤顶着上头的铜箍，摇不动了。',
    sound: () => sfx.pawl(1),
  });
  const wind = {
    onDragStart: (d: DragCtx) => {
      if (d.click) return;
      held = true;
      moved = still = 0;
      backTold = false;
      at = hub = null;
      last = ang(d);
    },
    onDrag: (d: DragCtx) => {
      if (!held) return;
      const a = ang(d);
      if (a !== null && last !== null) {
        const da = Math.atan2(Math.sin(a - last), Math.cos(a - last));
        // 抓着轴心起的手，画不出圈：拖多远就摇多远；真画起圈来，按圈算
        if (hub) feed(Math.max(path / 0.42, Math.abs(da) < 1.6 ? da : 0));
        else if (Math.abs(da) < 1.6) feed(da);
        still = -1;
      } else if (hub && path > 0) feed(path / 0.42);
      last = a;
    },
    onDragEnd: () => {
      if (!held) return;
      held = false;
      drum.pawl(0);
      if (chocked()) {
        env.save();
        halfway();
      } else if (lift > 0) void slip();
    },
  };
  input.add(drum.crankHit, firm(env, seen({
    name: '摇柄',
    views: ['yard4'],
    cursor: 'grab',
    ...drags(() => (lift >= 1 ? full : wind)),
    onClick: () => {
      if (env.at() !== 'jing4') return void env.go('jing4');
      if (lift >= 1) {
        sfx.tick();
        return hud.say('铜锤已经到顶了。', 2.6);
      }
      if (still < 0 || env.busy.on) return;
      // 点一下：摇小半圈
      void env.act(async () => {
        const k0 = lift;
        const to = Math.min(1, k0 + 0.16);
        held = true;
        await tween(0.5, (k) => {
          const was = env.busy.on;
          env.busy.on = false;
          feed((k0 + (to - k0) * k - lift) * TAU * TURNS);
          env.busy.on = was;
        }, ease.inOutSine);
        held = false;
        if (chocked()) return env.save();
        await slipNow();
      });
    },
  }, see)));
  const slipNow = async () => {
    if (lift > 0) await slip();
  };

  // ---- 锤、木手
  input.add(drum.weightHit, firm(env, seen({
    name: '铜锤',
    views: ['jing4'],
    cursor: 'grab',
    ...tug(env, {
      line: () => [drum.weightHit.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 1, 0)],
      set: (k) => drum.setLift(Math.max(0, lift + 0.012 * k)),
      why: () => (lift > 0 ? '铜锤吊在绳子上，绳子绕着摇柄的那根轴。' : '铜锤沉得很，手抬不动。绳子绕着摇柄的那根轴。'),
      sound: () => sfx.clunk(0.3),
    }),
    onClick: () => {
      sfx.clunk(0.3);
      hud.say(now.lift >= 1 ? '铜锤吊在顶上，两只耳朵顶着铜箍。' : now.lift > 0 ? '铜锤吊在半道上，离顶上那对铜箍还差一截。棘爪咬着，掉不下来。' : '铜锤沉得很，手抬不动。它吊在绳子上，绳子绕着摇柄的那根轴。', 4.5);
    },
  }, see)));
  addPickup(env, drum.hand, 'shou4', { views: ['jing4'], pad: 0.09, when: () => handFree(now) });
  alsoTake(drum.hand);
  fromAfar(env, drum.hand, '木手', 'jing4', () => handFree(now) && !has(got('shou4')), see);
  // 还压在锤底下的时候：点它、拖它，说的是锤
  const under = () => (now.lift > 0 ? '铜锤还压得低，底下的木手抽不出来。锤再升一点就行。' : '铜锤底下压着一只木手，抽不出来。');
  const pinned = padBox(0.42, 0.2, 0.36, [drum.hand.position.x, drum.hand.position.y + 0.05, drum.hand.position.z], drum.body);
  (pinned.material as THREE.Material).side = THREE.DoubleSide;
  input.add(pinned, firm(env, seen({
    name: '锤底下的木手',
    views: ['jing4'],
    cursor: 'grab',
    enabled: () => !has(got('shou4')) && !handFree(now),
    ...tug(env, { line: () => [pinned.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 0, 0)], set: () => undefined, why: under, sound: () => sfx.clunk(0.25) }),
    onClick: () => {
      sfx.clunk(0.25);
      hud.say(under(), 4);
    },
  }, see)));
  // 锤一升，底下露出一只小手：闪一下，往后隔一阵亮一亮，直到拿走
  const spark = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,236,200,1)');
    r.addColorStop(0.18, 'rgba(255,200,130,.55)');
    r.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(255,244,220,.95)';
    for (const [w, h] of [[60, 1.6], [1.6, 60]]) g.fillRect(32 - w / 2, 32 - h / 2, w, h);
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    m.position.copy(drum.hand.position).add(new THREE.Vector3(0.02, 0.23, -0.06));
    m.renderOrder = 7;
    m.visible = false;
    drum.body.add(m);
    return m;
  })();
  let glint = 0, beat = 0;

  // ---- 木楔塞在轮前、抽出来
  const chock = (): boolean => {
    if (inv.held !== XIE) return false;
    if (now.wedge !== 'hand' || now.lift > 0) return false;
    inv.use(XIE);
    void env.act(async () => {
      // 先把车推到挂车的地方，再塞
      await get().roll.to(0);
      now.wedge = 'drum';
      env.save();
      const at = env.at();
      await Promise.all([get().wedge.chock(), at === 'yard4' ? null : env.go(at as View4, 0.8)]);
      hud.say('木楔塞在轮子前头，车溜不动了。', 3.6);
    });
    return true;
  };
  const unchock = () => {
    if (env.sealed()) return void get().drive();
    void env.act(async () => {
      const k0 = lift;
      now.wedge = 'hand';
      now.lift = 0;
      env.save();
      await get().wedge.pull();
      inv.add(XIE, true);
      if (k0 <= 0.01) return hud.say('木楔抽出来了。', 2.6);
      sfx.gear(1);
      hud.say(!has(L4_FLAG.gua) ? '木楔一抽，车往前一窜，铜锤落了下来。' : has(fixed('shou4')) ? '木楔一抽，两辆车往前一窜，又退了回来，铜锤落了下来。' : '木楔一抽，两辆车往前一窜，没人指路，又退了回来。', 4.5);
      let hit = false;
      await get().roll.surge((k) => {
        const q = Math.min(1, k * 1.2);
        setLift(k0 * (1 - q * q));
        if (q >= 1 && !hit) {
          hit = true;
          sfx.clunk(1);
        }
      });
    });
  };
  return {
    chock,
    unchock,
    setLift,
    get lift() {
      return lift;
    },
    sway() {
      const k0 = lift;
      sfx.clunk(0.25);
      void tween(0.7, (q) => !held && drum.setLift(clamp(k0 + 0.03 * Math.sin(q * Math.PI * 4) * (1 - q), 0, 1)), ease.linear).then(() => !held && drum.setLift(lift));
    },
    update(dt) {
      // 木手露着、没拿走
      const bare = !has(got('shou4')) && lift >= HAND_AT;
      beat = bare ? beat + dt : 0;
      glint = Math.max(0, glint - dt * 1.1);
      const wink = bare ? Math.max(glint, 0.1 + 0.7 * Math.pow(Math.max(0, Math.sin(beat * 1.9)), 8)) : 0;
      spark.visible = wink > 0.01;
      spark.material.opacity = wink;
      spark.scale.setScalar(0.12 + 0.24 * wink);
      // 按住不动也接着摇
      if (!held || still < 0 || env.busy.on) return;
      still += dt;
      if (still > 0.35) feed((dt * TAU * TURNS) / 3.4);
    },
  };
}
