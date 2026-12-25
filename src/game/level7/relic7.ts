import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import type { Relic } from '../ctx';
import { ANG } from './figure7';
import type { L7Env } from './env7';
import { angOf } from './finale7';
import { ITEMS7 } from './items7';
import { DANCE } from './logic';
import { pad, V } from './shell7';
import { STAND_YAW } from './station7';
import type { Voice } from './voice7';

/**
 * 第七关交给第八关的信物（docs/REBUILD-2026-12-24.md 第四节）：木心已经放回胸口，铜人醒过来，
 * 认了认人，抬手解下护心镜，递到你面前。平时不出声，只在 l8_start 以后由第八关调。
 */
export function relic7(
  env: L7Env,
  p: {
    voice: Voice;
    lines: (k: number) => void;
    heart: (k: number) => void;
    lamps: [THREE.Light, number][];
    view: Relic['view'];
    near: Relic['view'];
  },
): Relic {
  const { ctx, fig, moves } = env;
  const { sfx, stage } = ctx;
  const { voice } = p;
  const { cur } = moves;
  const chain = fig.jing.root;

  const part = new THREE.Group();
  const model = ITEMS7.jing8.build(ctx.mats);
  model.rotation.set(0.12, 0.4, 0);
  part.add(model);
  pad(new THREE.SphereGeometry(0.3, 12, 8), part);
  part.visible = false;
  fig.torso.add(part);
  const hit = pad(new THREE.BoxGeometry(1.5, 1.5, 0.9), fig.torso, V(0, 4.1, 0.25));

  /** 手递到哪；镜在手里的位置（躯干局部） */
  const GIVE = moves.key(-0.42, 4.02, 1.32, -0.9, -0.5, -0.2);
  const HOLD = V(0.06, 0.1, 0.13);
  const CHEST = moves.key(chain.position.x - 0.1, chain.position.y - 0.05, chain.position.z + 0.12, -0.9, -0.35, 0.1);

  let playing = false;
  let live = false;
  let loop = 0;
  stage.onUpdate((dt) => {
    if (live && ctx.state.has('l8_start')) {
      moves.update(dt);
      voice.follow(moves.seen);
    }
  });

  /** 一具合好了的铜人：0 睡着，1 醒着 */
  const awake = (k: number) => {
    voice.see(k);
    voice.dimBeam(0.5);
    p.heart(k);
    p.lines(k);
    fig.look.rotation.set(0.4 * (1 - k), 0, 0);
  };
  const dance = async (me: number) => {
    let i = 0;
    while (playing && me === loop) {
      const { pose } = DANCE[i % DANCE.length];
      if (pose[3] !== DANCE[(i + DANCE.length - 1) % DANCE.length].pose[3]) sfx.fan(pose[3] > 0, 0.5);
      void voice.note(i, { base: 0.3, vol: 0.06 });
      await moves.to(angOf(pose), 0.62, ease.outBack);
      await wait(0.33);
      i++;
    }
    if (me !== loop) return;
    voice.face(0);
    await moves.to({ head: 0, LA: ANG.arm[0], RA: ANG.arm[0], fan: 0 }, 1.4, ease.inOut);
  };

  return {
    id: 'jing8',
    view: p.view,
    near: p.near,
    hit,
    name: '胸口的木心',
    part,
    settle(state) {
      loop++;
      playing = false;
      moves.settle();
      Object.assign(cur, { head: 0, LA: ANG.arm[0], RA: ANG.arm[0], fan: 0 });
      moves.show();
      moves.head(!!state);
      moves.breathe(!!state);
      live = !!state;
      fig.turn.rotation.y = STAND_YAW;
      fig.setDoors(0);
      fig.setRobe(0);
      fig.skirt.set(0);
      fig.belt.set(0);
      fig.cap.set(0);
      fig.jing.open(0);
      fig.jing.turn([0, 0]);
      for (const pl of fig.bracer.plates) pl.set(0);
      fig.bracer.turn(0);
      fig.organs['心'].visible = true;
      awake(state ? 1 : 0);
      chain.visible = !state;
      part.visible = state === 1;
      part.scale.setScalar(1);
      if (state === 1) {
        moves.put(GIVE.at, GIVE.pole);
        part.position.copy(GIVE.at).add(HOLD);
        fig.fanTo('collar');
        moves.grip(0.55);
      } else {
        moves.free();
        fig.fanTo('hand');
        moves.grip(1);
      }
    },
    async act() {
      // 醒：金线从胸口走开，眼睛闪两下，头慢慢抬起来，吸一口气
      sfx.pluck(146.8, 0.22);
      p.heart(1);
      await tween(1.3, (k) => p.lines(k), ease.out);
      sfx.lens(true);
      for (const k of [0.5, 0, 0.9]) {
        voice.see(k);
        await wait(0.1);
      }
      sfx.haul(0.7);
      await tween(0.9, awake, ease.settle);
      live = true;
      moves.head(true);
      moves.breathe(true);
      await voice.blink(2);
      await moves.hop(0.02);
      // 扇子插到领口，腾出手，伸到胸前，把镜解下来
      await moves.stowFan();
      await moves.sweep([moves.key(-0.95, 4.1, 0.75, -0.9, -0.3, -0.2), CHEST], 0.95, ease.inOut);
      sfx.fingers(0.8);
      await moves.gripTo(0.55, 0.25);
      sfx.latch();
      chain.visible = false;
      part.visible = true;
      part.position.copy(chain.position).setZ(chain.position.z + 0.06);
      await wait(0.25);
      const p0 = part.position.clone();
      const p1 = GIVE.at.clone().add(HOLD);
      sfx.haul(0.6);
      void tween(1.1, (k) => part.position.lerpVectors(p0, p1, k), ease.inOut);
      await moves.sweep([GIVE], 1.1, ease.inOut);
      sfx.bell(587.3, 0.14, 0, 2.6);
      void moves.nod(0.22, 0.7);
      for (let i = 0; i < 2; i++) await voice.note(i, { base: 0.25, vol: 0.07, chin: false });
      voice.face(0);
    },
    play(on) {
      if (on === playing) return;
      playing = on;
      if (!on) return;
      live = true;
      void dance(++loop);
    },
    lamp(k) {
      for (const [l, full] of p.lamps) {
        l.visible = k > 0.01;
        l.intensity = full * k;
      }
    },
  };
}
