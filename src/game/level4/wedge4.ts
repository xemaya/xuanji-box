import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import { ALL4, drags, firm, padBox, tug, yank, type L4Env } from './env4';
import { goldEdge, makeWedge } from './gears4';
import { DISC, L4_FLAG, XIE } from './logic';
import { CELL, toWorld } from './station4';

export interface WedgePart {
  root: THREE.Group;
  /** 按眼下的状态摆好 */
  settle(): void;
  /** 从轴头底下松开，滑到旁边地上 */
  loosen(): Promise<void>;
  /** 往旁边让一让：0 顶紧，1 让开 */
  aside(k: number): void;
  /** 塞到鼓车右轮前头 */
  chock(): Promise<void>;
  /** 从鼓车轮前抽出来，朝人这边飞走 */
  pull(): Promise<void>;
  /** 亮一亮 */
  glow(k: number): void;
}

/**
 * 木楔：全关只有一块。开局垫在指南车的轴头底下；右轮装好就松在地上；捡起来，塞到鼓车的右轮前头。
 */
export function setupWedge(env: L4Env, on: { drum: () => void }): WedgePart {
  const { ctx, car, drum, now, has } = env;
  const { input, hud, sfx, inv, state } = ctx;
  const root = makeWedge();
  const edge = goldEdge(root, 0.02);
  const hit = padBox(0.7, 0.62, 0.95, [0, 0.24, 0.4], root);
  (hit.material as THREE.Material).side = THREE.DoubleSide;
  /** 地上的一层：不跟着哪辆车走 */
  const ground = new THREE.Group();
  ground.scale.setScalar(CELL);
  ctx.stage.scene.add(ground);
  const LOOSE = { at: toWorld(DISC[0] + 1.92, DISC[1] - 0.95).divideScalar(CELL), yaw: 2.3 };
  const TIP_IN = 0.53;

  const inCar = (k: number) => {
    car.flat.add(root);
    root.position.set(TIP_IN + 0.34 * k, 0, -0.42 * k);
    root.rotation.set(0, Math.PI / 2 + 0.25 * k, 0);
    root.scale.setScalar(1.04);
  };
  const inDrum = (k: number) => {
    drum.body.add(root);
    root.position.copy(drum.chock).add(new THREE.Vector3(0, 0.34 * Math.sin(Math.min(1, k) * Math.PI * 0.5), 1.1 * k));
    root.rotation.set(0, 0, 0);
    root.scale.setScalar(0.92);
  };
  const onGround = () => {
    ground.add(root);
    root.position.copy(LOOSE.at);
    root.rotation.set(0, LOOSE.yaw, 0);
    root.scale.setScalar(1);
  };
  /** 轮子顶住了轴头，它就只是挨着 */
  const freed = () => has(L4_FLAG.lun) || now.lunzi === 'near';
  const settle = () => {
    root.visible = now.wedge !== 'hand';
    if (now.wedge === 'axle') inCar(freed() ? 1 : 0);
    else if (now.wedge === 'loose') onGround();
    else if (now.wedge === 'drum') inDrum(0);
  };

  const pinned = () => (freed() ? '轮子还没别牢，车身半边还靠着木楔，先别动它。' : '木楔垫在轴头底下，整辆车压在它身上，抽不出来。');
  const act = () => {
    if (now.wedge === 'drum') return on.drum();
    if (now.wedge === 'axle') {
      const x = root.position.x;
      sfx.deny();
      void tween(0.3, (k) => (root.position.x = x + 0.02 * Math.sin(k * Math.PI * 4) * (1 - k)), ease.linear);
      return hud.say(pinned(), 4);
    }
    now.wedge = 'hand';
    state.set(`got_${XIE}`);
    env.save();
    inv.add(XIE);
    const p0 = root.position.clone(), s0 = root.scale.x;
    const to = root.parent!.worldToLocal(ctx.stage.camera.position.clone()).lerp(p0, 0.6);
    void tween(0.45, (k) => {
      root.position.lerpVectors(p0, to, k);
      root.scale.setScalar(s0 * (1 - 0.85 * k));
    }, ease.in).then(() => (root.visible = now.wedge !== 'hand'));
  };
  /** 往外抽是哪个方向：楔的厚头那边 */
  const out = (): [THREE.Vector3, THREE.Vector3] => {
    const a = root.localToWorld(new THREE.Vector3(0, 0, 0)), b = root.localToWorld(new THREE.Vector3(0, 0, 1));
    return [b, b.clone().sub(a).normalize()];
  };
  let x0 = 0, out0 = 0;
  const wedged = tug(env, {
    line: out,
    set: (k) => {
      if (now.wedge === 'axle') root.position.x = x0 + 0.035 * Math.max(-0.2, k);
    },
    why: pinned,
    sound: () => sfx.knock4(0.35, 260),
  });
  /** 塞在轮前的：往外一拖就抽出来 */
  const slip = yank({
    px: 30,
    set: (k) => {
      if (now.wedge === 'drum') inDrum((out0 = 0.14 * k));
    },
    go: act,
  });
  const take = yank({ px: 14, go: act });
  input.add(hit, firm(env, {
    name: '木楔',
    views: ALL4,
    cursor: 'grab',
    enabled: () => root.visible,
    ...drags(() => {
      x0 = root.position.x;
      return now.wedge === 'axle' ? wedged : now.wedge === 'drum' ? slip : take;
    }),
    onClick: act,
  }));

  return {
    root,
    settle,
    aside: inCar,
    glow: edge,
    async loosen() {
      // 从车底下滑出来：先在车的坐标里退出去，再落到地上那一处
      const w0 = root.getWorldPosition(new THREE.Vector3()).divideScalar(CELL);
      const dir = car.flat.localToWorld(new THREE.Vector3(1, 0, 0)).sub(car.flat.localToWorld(new THREE.Vector3()));
      const yaw0 = Math.atan2(dir.x, dir.z);
      const turn = Math.atan2(Math.sin(LOOSE.yaw - yaw0), Math.cos(LOOSE.yaw - yaw0));
      onGround();
      sfx.slide(0.4, 0.6);
      await tween(0.7, (k) => {
        root.position.lerpVectors(w0, LOOSE.at, k);
        root.position.y += 0.16 * Math.sin(k * Math.PI);
        root.rotation.y = yaw0 + turn * k;
      }, ease.out);
      sfx.knock4(0.7, 300);
    },
    async chock() {
      root.visible = true;
      inDrum(1);
      await tween(0.42, (k) => inDrum(1 - k), ease.in);
      sfx.knock4(1, 260);
      sfx.clunk(0.5);
    },
    async pull() {
      root.visible = true;
      const a = out0;
      out0 = 0;
      sfx.slide(0.3, 1);
      await tween(0.4, (k) => inDrum(a + (1 - a) * k), ease.in);
      root.visible = false;
    },
  };
}
