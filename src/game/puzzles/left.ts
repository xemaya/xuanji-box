import * as THREE from 'three';
import { ease, tween, wait } from '../../engine/tween';
import { addSubView, makeFacePanel, makePickup, makeSealDoor } from '../box';
import type { Ctx } from '../ctx';
import { buildCrank } from '../items';
import { box, canvasTex, gearGeometry, shadowed, textCanvas } from '../mats';

const RINGS: { chars: string[]; target: number; start: number }[] = [
  { chars: ['日', '斗', '月', '风', '云', '天'], target: 1, start: 4 },
  { chars: ['行', '落', '归', '转', '起', '照'], target: 3, start: 0 },
  { chars: ['山', '河', '星', '花', '雪', '霜'], target: 2, start: 5 },
  { chars: ['明', '沉', '开', '去', '移', '来'], target: 4, start: 1 },
];
const STEP = Math.PI / 3;

/**
 * 青龙面（左）：四字转轮锁。
 * 谜底藏在师父那封信里——举着透光镜重读，"斗""转""星""移"四字会亮。
 */
export function buildLeft(ctx: Ctx): void {
  const { mats, state, sfx, hud, input } = ctx;
  const face = ctx.faces.left;
  const RY = 0.52;
  const R = 0.5;
  const LY = -0.64;

  makeFacePanel(ctx, 'left', [{ kind: 'circle', x: 0, y: RY, r: R }]);
  const door = makeSealDoor(ctx, 'left', 0, RY, R, 'qinglong');
  ctx.seals.vein('left', face, [
    [0, RY + R + 0.1],
    [0, 1.2],
  ]);

  // ---- 锁体 ----
  const lock = new THREE.Group();
  lock.position.set(0, LY, 0);
  face.add(lock);
  const plate = box(2.3, 0.7, 0.04, mats.bronzeDark, 0.02);
  plate.position.z = 0.02;
  lock.add(plate);
  const rim = box(2.36, 0.76, 0.02, mats.bronze, 0.02);
  rim.position.z = 0.008;
  lock.add(rim);
  const AZ = 0.3;
  for (const sx of [-1, 1]) {
    const br = box(0.16, 0.56, 0.42, mats.bronze, 0.03);
    br.position.set(sx * 0.98, 0, 0.2);
    lock.add(br);
    // 读数线的小箭头
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.09, 4), mats.gold);
    arrow.rotation.z = sx * (Math.PI / 2);
    arrow.rotation.x = Math.PI / 4;
    arrow.position.set(sx * 0.86, 0, AZ + 0.2);
    lock.add(arrow);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 16), mats.iron);
  axle.rotation.z = Math.PI / 2;
  axle.position.z = AZ;
  lock.add(shadowed(axle));

  // 读数窗：两根细金条框住正对着人的那一排字
  for (const sy of [-1, 1]) {
    const bar = box(1.82, 0.016, 0.016, mats.gold);
    bar.position.set(0, sy * 0.122, AZ + 0.212);
    lock.add(bar);
  }

  const apothem = 0.2;
  const faceH = 2 * apothem * Math.tan(Math.PI / 6);
  const rings: { g: THREE.Group; step: number; def: (typeof RINGS)[0] }[] = [];
  const saved = state.get<number[]>('lock_rings', RINGS.map((r) => r.start));
  let solved = state.has('seal_left');

  RINGS.forEach((def, i) => {
    const g = new THREE.Group();
    g.position.set(-0.54 + i * 0.36, 0, AZ);
    lock.add(g);
    const coreGeo = new THREE.CylinderGeometry(apothem / Math.cos(Math.PI / 6) - 0.004, apothem / Math.cos(Math.PI / 6) - 0.004, 0.31, 6);
    coreGeo.rotateZ(Math.PI / 2);
    coreGeo.rotateX(Math.PI / 6);
    g.add(shadowed(new THREE.Mesh(coreGeo, mats.bronze)));
    for (const sx of [-1, 1]) {
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.02, 32), mats.gold);
      fl.rotation.z = Math.PI / 2;
      fl.position.x = sx * 0.165;
      g.add(shadowed(fl));
    }
    def.chars.forEach((ch, k) => {
      const c = textCanvas(ch, { w: 160, h: 128, px: 100, color: '#f3d088', bg: '#1d150c' });
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.29, faceH - 0.012),
        new THREE.MeshStandardMaterial({ map: canvasTex(c), metalness: 0.55, roughness: 0.45 }),
      );
      const phi = k * STEP;
      m.position.set(0, Math.sin(phi) * (apothem + 0.001), Math.cos(phi) * (apothem + 0.001));
      m.rotation.x = -phi;
      g.add(m);
    });
    const ring = { g, step: saved[i], def };
    g.rotation.x = ring.step * STEP;
    rings.push(ring);

    let acc = 0;
    let dragged = false;
    const settle = (to: number) => {
      const from = g.rotation.x;
      ring.step = ((to % 6) + 6) % 6;
      void tween(0.16, (k) => (g.rotation.x = from + (to * STEP - from) * k), ease.out).then(() => {
        g.rotation.x = ring.step * STEP;
        sfx.click(0.9);
        state.set(
          'lock_rings',
          rings.map((r) => r.step),
        );
        check();
      });
    };
    input.add(g, {
      views: ['left'],
      cursor: 'ns-resize',
      enabled: () => !solved,
      onDragStart: () => {
        acc = g.rotation.x;
        dragged = false;
      },
      onDrag: (c) => {
        dragged = true;
        const before = Math.round(acc / STEP);
        acc += c.dy * 0.014;
        g.rotation.x = acc;
        if (Math.round(acc / STEP) !== before) sfx.tick();
      },
      onDragEnd: () => {
        if (dragged) settle(Math.round(acc / STEP));
      },
      onClick: () => {
        sfx.tick();
        settle(ring.step + 1);
      },
    });
  });

  const check = () => {
    if (solved) return;
    if (rings.every((r) => r.step === r.def.target)) void solve();
  };

  const solve = async (instant = false) => {
    solved = true;
    if (instant) {
      rings.forEach((r) => (r.g.rotation.x = r.def.target * STEP));
      void door.open(true);
      ctx.seals.light('left', true);
      return;
    }
    state.set('seal_left');
    input.locked = true;
    await wait(0.3);
    sfx.latch();
    // 四轮齐齐一震
    await tween(0.5, (k) => rings.forEach((r) => (r.g.position.z = AZ + Math.sin(k * Math.PI) * 0.03)));
    await ctx.rig.go('left');
    await door.open();
    ctx.seals.light('left');
    sfx.solve();
    input.locked = false;
    hud.say('「斗转星移」——青龙门开了。', 4);
  };

  addSubView(ctx, 'lock', 'left', [0, LY, 0.25], 2.9, { zone: [0, LY, 2.4, 0.9], label: '四字锁', enabled: () => !solved });

  // ---- 青龙龛：曲柄 + 小齿轮 ----
  const crank = buildCrank(mats);
  crank.rotation.set(-Math.PI / 2, 0, 0.5);
  crank.position.set(-0.14, door.shelfY + 0.1, -0.5);
  crank.scale.setScalar(0.9);
  door.niche.add(crank);
  makePickup(ctx, crank, 'crank', { views: ['left'], enabled: () => door.opened });
  const gear = shadowed(new THREE.Mesh(gearGeometry(10, 0.2, 0.07), mats.gold));
  gear.rotation.x = -0.35;
  gear.position.set(0.2, door.shelfY + 0.22, -0.72);
  door.niche.add(gear);
  makePickup(ctx, gear, 'gear', { views: ['left'], enabled: () => door.opened });
  addSubView(ctx, 'leftNiche', 'left', [0, RY, -0.3], 2.6, { zone: [0, RY, R * 2, R * 2], enabled: () => door.opened, label: '青龙龛' });

  if (state.has('seal_left')) void solve(true);
}
