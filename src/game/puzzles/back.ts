import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import { addSubView, makeFacePanel, makePickup, makeSealDoor } from '../box';
import type { Ctx } from '../ctx';
import { buildJadeHalf } from '../items';
import { canvasTex, disc, lathe } from '../mats';
import { TILES, trace } from './logic';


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
  const tiles: { g: THREE.Group; lines: THREE.MeshStandardMaterial[] }[] = [];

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
    // 一条纹一张面：刻了两条的片，只亮接通的那条
    const lines = def.channels.map((ch, n) => {
      const tex = canvasTex(drawTile([ch]));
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
      top.position.z = 0.102 + n * 0.0015;
      top.renderOrder = 2;
      g.add(top);
      return mat;
    });
    g.rotation.z = -rot[i] * (Math.PI / 3);
    tiles.push({ g, lines });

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
    const { powered, lit, done } = trace(rot);
    tiles.forEach((t, i) => {
      t.lines.forEach((mat, n) => {
        const to = lit.has(`${i}:${n}`) ? 1.2 : 0;
        const from = mat.emissiveIntensity;
        if (from !== to) void tween(0.3, (k) => (mat.emissiveIntensity = from + (to - from) * k));
      });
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
    hud.say('金线接通了，玄武门开了。', 4);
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
