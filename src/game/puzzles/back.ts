import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import { addSubView, makeFacePanel, makePickup, makeSealDoor } from '../box';
import type { Ctx } from '../ctx';
import { buildJadeHalf } from '../items';
import { canvasTex, disc, lathe } from '../mats';

/**
 * 龟甲七片，尖顶六边形。边的编号 k 指向 k×60° 方向（0=东，逆时针）。
 * 0 号是中片，1..6 号是外圈、分别在中片的第 0..5 条边外。
 */
export const TILES: { channels: [number, number][]; start: number }[] = [
  { channels: [[1, 4]], start: 2 }, // 中
  { channels: [[4, 0]], start: 1 }, // 东
  { channels: [[3, 4], [0, 1]], start: 3 }, // 东北
  { channels: [[4, 0]], start: 5 }, // 西北
  { channels: [[3, 1]], start: 2 }, // 西（蛇从这片的西边入）
  { channels: [[1, 0], [3, 4]], start: 4 }, // 西南
  { channels: [[3, 1]], start: 1 }, // 东南
];
const SOURCE = { tile: 4, edge: 3 };
const SINK = { tile: 1, edge: 0 };

function neighbour(tile: number, edge: number): { tile: number; edge: number } | 'sink' | null {
  if (tile === 0) return { tile: edge + 1, edge: (edge + 3) % 6 };
  const k = tile - 1;
  if (edge === (k + 3) % 6) return { tile: 0, edge: k };
  if (edge === (k + 2) % 6) return { tile: ((k + 1) % 6) + 1, edge: (k + 5) % 6 };
  if (edge === (k + 4) % 6) return { tile: ((k + 5) % 6) + 1, edge: (k + 1) % 6 };
  if (tile === SINK.tile && edge === SINK.edge) return 'sink';
  return null;
}

/** 纯逻辑：给定七片各自的转数，返回通了电的片与是否到尾 */
export function trace(rot: number[]): { powered: Set<number>; done: boolean } {
  const powered = new Set<number>();
  let done = false;
  const seen = new Set<string>();
  const walk = (tile: number, inEdge: number) => {
    const key = `${tile}:${inEdge}`;
    if (seen.has(key)) return;
    seen.add(key);
    for (const [a, b] of TILES[tile].channels) {
      // 顺时针转 rot 步后，原来在 a 的端口到了 a - rot
      const ea = (((a - rot[tile]) % 6) + 6) % 6;
      const eb = (((b - rot[tile]) % 6) + 6) % 6;
      let out = -1;
      if (ea === inEdge) out = eb;
      else if (eb === inEdge) out = ea;
      if (out < 0) continue;
      powered.add(tile);
      const n = neighbour(tile, out);
      if (n === 'sink') done = true;
      else if (n) walk(n.tile, n.edge);
    }
  };
  walk(SOURCE.tile, SOURCE.edge);
  return { powered, done };
}

/**
 * 玄武面（背面）：龟蛇相缠。转动七片龟甲，把蛇纹从玄武门一路接到右侧的蛇睛。
 */
export function buildBack(ctx: Ctx): void {
  const { mats, state, sfx, hud, input } = ctx;
  const face = ctx.faces.back;
  const RX = -1.1;
  const R = 0.55;
  const CX = 0.82;
  const HR = 0.33; // 外接圆半径
  const SP = HR * Math.sqrt(3); // 相邻片心距
  const AP = SP / 2; // 边心距

  makeFacePanel(ctx, 'back', [{ kind: 'circle', x: RX, y: 0, r: R }]);
  const door = makeSealDoor(ctx, 'back', RX, 0, R, 'xuanwu');
  ctx.seals.vein('back', face, [
    [RX, R + 0.1],
    [RX, 1.2],
  ]);

  // 龟甲底盘
  const base = disc(1.02, 0.03, mats.bronzeDark, 6);
  base.rotation.z = Math.PI / 6;
  base.position.set(CX, 0, 0.015);
  face.add(base);
  const rimRing = lathe(
    [
      [0.98, 0],
      [1.0, 0.045],
      [1.05, 0.045],
      [1.07, 0],
    ],
    mats.bronze,
    6,
  );
  rimRing.rotation.z = Math.PI / 6;
  rimRing.position.set(CX, 0, 0.03);
  face.add(rimRing);

  // 蛇纹：常亮的入口与待亮的出口
  const flowOn = new THREE.MeshStandardMaterial({ color: 0x5a4424, metalness: 1, roughness: 0.4, emissive: 0xff9a2a, emissiveIntensity: 1.1 });
  const flowOut = flowOn.clone();
  flowOut.emissiveIntensity = 0;
  const strip = (x0: number, x1: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), 0.05, 0.016), mat);
    m.position.set((x0 + x1) / 2, 0, 0.055);
    face.add(m);
  };
  const westEdge = CX - SP - AP;
  const eastEdge = CX + SP + AP;
  strip(RX + R + 0.1, westEdge, flowOn);
  strip(eastEdge, 1.82, flowOut);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), flowOut);
  eye.position.set(1.84, 0, 0.07);
  eye.scale.z = 0.6;
  const eyeRing = lathe(
    [
      [0.08, 0],
      [0.11, 0.03],
      [0.13, 0],
    ],
    mats.gold,
    24,
  );
  eyeRing.position.set(1.84, 0, 0.03);
  face.add(eye, eyeRing);

  // ---- 七片 ----
  const rot = state.get<number[]>('shell_rot', TILES.map((t) => t.start));
  if (!state.has('seal_back') && trace(rot).done) rot[0] = (rot[0] + 1) % 6;
  let solved = state.has('seal_back');
  const tiles: { g: THREE.Group; mat: THREE.MeshStandardMaterial }[] = [];

  const drawTile = (channels: [number, number][]) => {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    const half = S / 2;
    // 画布覆盖 [-HR, HR]，边心距对应的像素
    const ap = (AP / (HR - 0.02)) * half;
    g.lineCap = 'butt';
    for (const pass of [0, 1]) {
      g.strokeStyle = pass === 0 ? 'rgba(20,14,6,0.95)' : '#ffffff';
      g.lineWidth = pass === 0 ? 34 : 20;
      for (const [a, b] of channels) {
        const pa = [half + Math.cos((a * Math.PI) / 3) * ap * 1.04, half - Math.sin((a * Math.PI) / 3) * ap * 1.04];
        const pb = [half + Math.cos((b * Math.PI) / 3) * ap * 1.04, half - Math.sin((b * Math.PI) / 3) * ap * 1.04];
        g.beginPath();
        g.moveTo(pa[0], pa[1]);
        g.quadraticCurveTo(half, half, pb[0], pb[1]);
        g.stroke();
      }
    }
    return c;
  };

  const center = (i: number): [number, number] => {
    if (i === 0) return [CX, 0];
    const a = ((i - 1) * Math.PI) / 3;
    return [CX + Math.cos(a) * SP, Math.sin(a) * SP];
  };

  TILES.forEach((def, i) => {
    const g = new THREE.Group();
    const [x, y] = center(i);
    g.position.set(x, y, 0.05);
    face.add(g);
    const body = disc(HR - 0.012, 0.07, mats.bronze, 6);
    body.position.z = 0.035;
    g.add(body);
    // 甲片微微隆起的顶
    const cap = lathe(
      [
        [0, 0.03],
        [HR * 0.5, 0.024],
        [HR - 0.05, 0.0],
      ],
      mats.bronze,
      6,
    );
    cap.position.z = 0.07;
    g.add(cap);
    const tex = canvasTex(drawTile(def.channels));
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xd9a94e,
      metalness: 1,
      roughness: 0.3,
      emissiveMap: tex,
      emissive: 0xff9a2a,
      emissiveIntensity: 0,
      transparent: true,
      depthWrite: false,
    });
    // 纹样面：尖顶六边形，UV 取自位置所以转 30° 不影响贴图朝向
    const top = new THREE.Mesh(new THREE.CircleGeometry(HR - 0.02, 6, Math.PI / 6), mat);
    top.position.z = 0.102;
    top.renderOrder = 2;
    g.add(top);
    g.rotation.z = -rot[i] * (Math.PI / 3);
    tiles.push({ g, mat });

    let turning = false;
    input.add(g, {
      views: ['back'],
      enabled: () => !solved && !turning,
      onClick: () => {
        turning = true;
        const from = g.rotation.z;
        rot[i] = (rot[i] + 1) % 6;
        sfx.tick();
        void tween(0.22, (k) => {
          g.rotation.z = from - (Math.PI / 3) * k;
          g.position.z = 0.05 + Math.sin(k * Math.PI) * 0.03;
        }, ease.inOut).then(() => {
          turning = false;
          g.rotation.z = -rot[i] * (Math.PI / 3);
          sfx.click(0.8);
          state.set('shell_rot', [...rot]);
          refresh();
        });
      },
    });
  });

  let lastPowered = 0;
  const refresh = (quiet = false) => {
    const { powered, done } = trace(rot);
    tiles.forEach((t, i) => {
      const to = powered.has(i) ? 1.2 : 0;
      const from = t.mat.emissiveIntensity;
      if (from !== to) void tween(0.3, (k) => (t.mat.emissiveIntensity = from + (to - from) * k));
    });
    if (!quiet && powered.size > lastPowered) sfx.bell(660 + powered.size * 55, 0.04, 0, 0.8);
    lastPowered = powered.size;
    if (done && !solved) void solve();
  };

  const solve = async (instant = false) => {
    solved = true;
    if (instant) {
      flowOut.emissiveIntensity = 1.1;
      void door.open(true);
      ctx.seals.light('back', true);
      return;
    }
    state.set('seal_back');
    input.locked = true;
    await tween(0.8, (k) => (flowOut.emissiveIntensity = 1.1 * k + Math.sin(k * Math.PI) * 2));
    sfx.latch();
    await wait(0.4);
    await ctx.rig.go('back');
    await door.open();
    ctx.seals.light('back');
    sfx.solve();
    input.locked = false;
    hud.say('蛇首归位，玄武门开了。', 4);
  };

  addSubView(ctx, 'shell', 'back', [CX, 0, 0.1], 3.3, { zone: [CX, 0, 2.1, 2.1], label: '龟甲', enabled: () => !solved });

  // ---- 玄武龛：另一半玉珏 ----
  const jade = buildJadeHalf(mats, -1);
  jade.rotation.set(-0.25, -0.2, 0);
  jade.scale.setScalar(0.7);
  jade.position.set(0, door.shelfY + 0.3, -0.55);
  door.niche.add(jade);
  makePickup(ctx, jade, 'jadeB', { views: ['back'], enabled: () => door.opened });
  addSubView(ctx, 'backNiche', 'back', [RX, 0, -0.3], 2.7, { zone: [RX, 0, R * 2, R * 2], enabled: () => door.opened, label: '玄武龛' });

  refresh(true);
  if (state.has('seal_back')) void solve(true);
}
