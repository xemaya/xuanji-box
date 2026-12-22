import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { clamp, ease, jolt, tween } from '../../engine/tween';
import { Pile } from './craft3';
import { addGap, padBox, type L3Env } from './env3';
import { fixed, L3_FLAG } from './logic';
import { buildBing, dryStock } from './parts3';
import { GATE_X, TANK, WINCH } from './size3';

const TAU = Math.PI * 2;
/** 摇多少闸板提到顶（绳子绕在 WINCH.r 的木轴上：正好提起这么高） */
const NEED = TAU * 0.78;
const RISE = NEED * WINCH.r;
/** 点一下摇多少 */
const CLICK = NEED / 5;

/** 顶上水箱的辘轳：木轴上绕着绳，吊着闸板；轴头是方的，缺一只柄。装上闸柄，摇起闸板，水就下来 */
export function setupZha(env: L3Env, opened: () => Promise<void>) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats, rig } = ctx;
  const root = xy.root;
  const s = dryStock(mats);
  const front = TANK.z + TANK.d / 2;
  const gateZ = front + 0.036;
  const roll = new THREE.Group();
  roll.position.set(WINCH.x, WINCH.y, 0);
  root.add(roll);
  const hemp = new THREE.MeshStandardMaterial({ color: 0xa98a58, roughness: 0.95 });
  {
    const p = new Pile();
    const z0 = TANK.z - TANK.d / 2 - 0.05;
    const mid = (z0 + front) / 2;
    p.rod(s.timber, WINCH.r - 0.012, front - z0, [0, 0, mid], 'z', 20);
    for (const z of [z0 + 0.13, front - 0.09]) p.hoop(s.hoop, WINCH.r - 0.008, 0.007, [0, 0, z], 'z', 28);
    // 伸到前头的一段：两片挡板夹着一匝匝的绳
    p.rod(s.timber, WINCH.r - 0.012, 0.16, [0, 0, front + 0.06], 'z', 20);
    for (const z of [front + 0.004, front + 0.092]) p.turned(s.cast, [[0.03, -0.007], [WINCH.r + 0.03, -0.007], [WINCH.r + 0.034, 0], [WINCH.r + 0.03, 0.007], [0.03, 0.007]], [0, 0, z], 'z', 32);
    for (let i = 0; i < 5; i++) p.hoop(hemp, WINCH.r - 0.004, 0.0075, [0, 0, front + 0.02 + i * 0.0145], 'z', 32, 6);
    // 方轴头：亮铜，四面磨平
    p.block(mats.gold, [0.05, 0.05, WINCH.z - front - 0.08], [0, 0, (WINCH.z + front + 0.1) / 2], { c: 0.007 });
    p.build(roll);
  }
  // 吊着闸板的绳子
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 1, 8).translate(0, -0.5, 0), hemp);
  rope.castShadow = true;
  rope.position.set(GATE_X, WINCH.y, gateZ);
  root.add(rope);
  const GATE_TOP = TANK.y0 + 0.13 + 0.16;
  const bing = buildBing(mats);
  bing.position.set(0, 0, WINCH.z - 0.03);
  bing.rotation.z = -0.9;
  roll.add(bing);

  let turned = 0;
  /** 往哪边摇：绳子朝哪边绕都是往上提，头一下往哪边就算哪边 */
  let way: 1 | -1 = 1;
  const set = (a: number) => {
    turned = a;
    roll.rotation.z = a * way;
    const dy = (a / NEED) * RISE;
    xy.setGate(dy);
    rope.scale.y = WINCH.y - GATE_TOP - dy;
  };
  set(has(L3_FLAG.sluice) ? NEED : 0);

  const socket = padBox(0.4, 0.4, 0.3, [WINCH.x, WINCH.y, WINCH.z - 0.04], root);
  addGap(env, {
    part: 'bing3',
    hit: socket,
    views: ['gate'],
    model: bing,
    miss: '一副小辘轳，绳子吊着水箱的闸板。轴头是方的，空着，光着手拧不动。',
    fit: async () => {
      const z = bing.position.z;
      bing.visible = true;
      await tween(0.5, (k) => (bing.position.z = z + 0.5 * (1 - k)), ease.thud);
      sfx.latch();
      // 绳子一紧，闸板跟着一颤
      await tween(0.45, (k) => xy.setGate(0.012 * Math.sin(k * Math.PI * 3) * (1 - k)), ease.linear);
      sfx.tick(0.6);
      hud.say('柄套牢了。闸板的绳子就绕在这根轴上。', 4);
    },
  });

  // ---- 摇
  const Z = new THREE.Vector3(0, 0, 1);
  const X = new THREE.Vector3(1, 0, 0);
  const can = () => active() && has(fixed('bing3')) && !has(L3_FLAG.sluice) && !busy.on;
  let last: number | null = null;
  let want = 0;
  let notch = 0;
  const feed = (a: number) => {
    want = clamp(want + a, 0, NEED);
    set(want);
    const n = Math.floor((want / NEED) * 14);
    if (n !== notch) {
      notch = n;
      sfx.gear(0.25);
    }
    if (want >= NEED) void open();
  };
  const open = async () => {
    if (has(L3_FLAG.sluice)) return;
    state.set(L3_FLAG.sluice);
    busy.on = true;
    last = null;
    sfx.latch();
    jolt(rig, 0.01, 0.22);
    await opened();
    busy.on = false;
  };
  const handle = padBox(0.62, 0.62, 0.26, [WINCH.x, WINCH.y, WINCH.z + 0.06], root);
  input.add(handle, {
    name: '辘轳的柄',
    views: ['gate'],
    cursor: 'grab',
    enabled: can,
    onDragStart: (c) => {
      last = angleAround(c.ray, roll, Z, X);
      want = turned;
    },
    onDrag: (c) => {
      const a = angleAround(c.ray, roll, Z, X);
      if (a === null || last === null || !can()) return;
      let d = a - last;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      last = a;
      if (want <= 0 && d) way = d > 0 ? 1 : -1;
      feed(d * way);
    },
    onDragEnd: () => (last = null),
    onClick: () => {
      const from = turned;
      const to = Math.min(NEED, from + CLICK);
      busy.on = true;
      void tween(0.42, (k) => set(from + (to - from) * k), ease.inOut).then(() => {
        busy.on = false;
        want = turned;
        sfx.gear(0.4);
        if (to >= NEED) void open();
      });
    },
  });

  return { setOpen: () => set(NEED) };
}
