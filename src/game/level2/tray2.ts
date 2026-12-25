import * as THREE from 'three';
import { paramAlong } from '../../engine/interact';
import { clamp, ease, tween, wait } from '../../engine/tween';
import { addRemark, padAt, padBox, RING_VIEW, type L2Env } from './env2';
import { got, L2_FLAG, offFrom, TONGUE_AT } from './logic';
import { buildTube } from './tube2';
import type { Turn } from './turn2';
import { TUBE_L } from './size2';

const VIEW = 'armilTray';

/**
 * 承盘底下：玉衡一头插在铜圈里，腰上被一片铜舌勾着，拽得动一点点，抽不出来。铜舌的另一头从盘面穿上来，被中环压着；
 * 中环的缺口转到它上头，它弹起来，玉衡垂下一头，这才抽得出来。
 */
export function setupTray(env: L2Env, turn: Turn) {
  const { ctx, has, active, busy, arm } = env;
  const { state, input, hud, sfx, rig, stage, mats, inv } = ctx;
  const freed = () => has(L2_FLAG.tongue);
  const taken = () => has(got('heng2'));

  const { root: tube, mat } = buildTube(mats);
  tube.position.y = TUBE_L;
  arm.berth.add(tube);
  tube.visible = !taken();
  const rest = arm.berth.rotation.z;
  const DROP = -0.3;
  let droop = freed() ? 1 : 0;
  let tongue = 0;
  /** 还勾着的时候硬拽：让出来的一点点（-1..1） */
  let give = 0;
  const pose = () => {
    arm.berth.rotation.z = rest + DROP * droop + 0.035 * give;
    arm.berth.rotation.x = 0.1 * droop;
  };
  pose();

  // 铜舌：中环的缺口在它上头，它就弹起来；中环再转过来，圆头又被压下去
  stage.onUpdate((dt) => {
    if (!has('l2_start')) return;
    const off = Math.abs(offFrom(turn.shown[1], TONGUE_AT));
    const want = off < 0.24 ? 1 : off > 0.5 ? 0 : 1 - (off - 0.24) / 0.26;
    const to = freed() ? want : 0;
    if (Math.abs(to - tongue) < 1e-3) return;
    tongue += (to - tongue) * (1 - Math.exp(-dt * (to > tongue ? 26 : 40)));
    arm.setTongue(tongue);
  });
  if (freed() && Math.abs(offFrom(turn.at()[1], TONGUE_AT)) < 0.01) arm.setTongue((tongue = 1));

  turn.onTongue = () => {
    busy.on = true;
    void (async () => {
      sfx.latch();
      sfx.click(1.2);
      await wait(0.55);
      await rig.go(VIEW, 1.3);
      // 没了铜舌勾着，玉衡一头「当」地垂下来，晃两晃
      await tween(0.34, (k) => {
        droop = k;
        pose();
      }, ease.in);
      sfx.bell(1046.5, 0.16, 0, 2.2);
      sfx.clunk(0.5);
      await tween(1.1, (k) => {
        droop = 1 - 0.28 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) ** 1.5;
        pose();
      });
      droop = 1;
      pose();
      busy.on = false;
      hud.say('铜舌弹开了，玉衡垂下一头来。', 4);
    })();
  };

  // ---------- 抽：往哪边拖都算。开头涩一下，出了铜圈就滑，跟着手走 ----------
  const pad = padBox(0.34, TUBE_L * 2 + 0.1, 0.34, [0, 0, 0], tube);
  const org = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const OUT = 0.7;
  let p0 = 0;
  /** 一个单位在屏幕上有多少像素 */
  let ppu = 200;
  /** 手要它到哪儿、它在哪儿 */
  let want = 0;
  let from = 0;
  let at = 0;
  let drawing = false;
  let done = false;
  let ring = 0;
  const take = async () => {
    done = true;
    drawing = false;
    sfx.click(0.9);
    sfx.bell(1318.5, 0.12, 0.05, 2.4);
    const a = tube.position.clone();
    const cam = arm.berth.worldToLocal(stage.camera.position.clone());
    state.set(got('heng2'));
    inv.add('heng2');
    await tween(0.6, (k) => {
      tube.position.lerpVectors(a, a.clone().lerp(cam, 0.4), k);
      tube.rotation.y = 2.2 * k;
      tube.scale.setScalar(1 - 0.8 * k);
    }, ease.in);
    tube.visible = false;
  };
  /** 铜舌还勾着：拽一下，管子让一点又弹回去，铜舌跟着一颤 */
  let tugging = false;
  const snagged = () => {
    const from = give || 1;
    sfx.clunk(0.4);
    sfx.tick(0.9);
    void tween(0.5, (k) => {
      if (tugging) return;
      give = from * Math.cos(k * Math.PI * 4) * (1 - k) ** 2;
      if (!freed()) arm.setTongue(0.1 * Math.abs(give));
      pose();
    });
    hud.say('玉管腰上叫一片铜舌勾着，抽不动。铜舌的另一头穿过承盘，在盘边露出一片镶绿的铜叶。', 5.5);
  };
  input.add(pad, {
    get name() {
      return freed() ? '玉衡' : '玉管';
    },
    views: [VIEW],
    cursor: 'grab',
    enabled: () => active() && !taken() && !busy.on && !done,
    onDragStart: (c) => {
      if (!freed()) return void (tugging = true);
      arm.berth.updateWorldMatrix(true, false);
      arm.berth.getWorldPosition(org);
      dir.set(0, 1, 0).transformDirection(arm.berth.matrixWorld);
      p0 = paramAlong(c.ray, org, dir);
      const cam = stage.camera;
      const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.position.distanceTo(c.point);
      ppu = window.innerHeight / 2 / half;
      from = at;
      drawing = true;
    },
    onDrag: (c) => {
      if (tugging) {
        give = Math.tanh((c.totalDx + c.totalDy) / 90);
        arm.setTongue(0.1 * Math.abs(give));
        return pose();
      }
      if (!drawing) return;
      // 顺着管子量的、手在屏幕上走开的，取大的那个：横着拖、竖着拖都抽得出来
      const s = Math.max(Math.abs(paramAlong(c.ray, org, dir) - p0), (1.2 * Math.hypot(c.totalDx, c.totalDy)) / ppu);
      const raw = clamp(from + s, 0, OUT * 1.3);
      // 头一小截插在铜圈里，涩
      want = raw < 0.2 ? raw * 0.45 : 0.09 + (raw - 0.2) * 1.1;
    },
    onDragEnd: (c) => {
      if (tugging) {
        tugging = false;
        if (!c.click) snagged();
        return;
      }
      if (!drawing) return;
      drawing = false;
      if (!c.click && at > 0.02 && !done) hud.say(at < 0.2 ? '上头还插在铜圈里。按住它，再拖远些。' : '快出来了，再拖一点。', 3);
    },
    onClick: () => (freed() ? hud.say('按住玉管，顺着它往下抽。', 3) : snagged()),
  });
  env.ahead.push((ray) => (taken() ? Infinity : padAt(pad, ray)));
  stage.onUpdate((dt) => {
    if (done || (!drawing && at < 1e-4)) return;
    // 松了手：还在铜圈里就滑回去，出来了就搁在那儿
    if (!drawing) want = at < 0.2 ? 0 : at;
    const was = at;
    at += (want - at) * (1 - Math.exp(-dt * (at < 0.12 ? 9 : 20)));
    tube.position.y = TUBE_L + at;
    const n = Math.floor(at / 0.07);
    if (n !== ring) {
      ring = n;
      if (Math.abs(at - was) > 1e-3) sfx.glide(at / OUT, 1);
    }
    if (at >= OUT * 0.96) void take();
  });

  // ---------- 还扣着的时候：说看得见的 ----------
  addRemark(env, '铜叶', [RING_VIEW], padBox(0.42, 0.3, 0.46, [0, 0.02, 0.14], arm.leaf), '盘边露着一片镶绿的铜叶，中环正压着它。叶子连着一根铜舌，穿到承盘背面去了。', () => !freed());
  return { mat };
}
