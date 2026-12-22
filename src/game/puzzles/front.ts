import * as THREE from 'three';
import { angleAround, paramAlong } from '../../engine/interact';
import { clamp, ease, HAUL_HIT, jolt, tween, wait, wrapPi } from '../../engine/tween';
import { addSubView, faceWorld, makeFacePanel, makePickup, makeSealDoor } from '../box';
import type { Ctx } from '../ctx';
import { buildKey, buildLens, ITEMS, toothLen } from '../items';
import { box, canvasTex, disc, FONT_SEAL, inlayText, lathe, shadowed } from '../mats';

import { KEY_TARGET } from './logic';

/**
 * 朱雀面（正面）：
 *  ① 拨开两枚铜闩、旋开屉钮 → 抽屉弹出，得透光镜
 *  ② 举镜看钥孔，照见锁内机括 → 调好星钥齿形 → 开锁，朱雀门启
 */
export function buildFront(ctx: Ctx): void {
  const { mats, state, sfx, hud, input } = ctx;
  const face = ctx.faces.front;
  const RY = 0.5;
  const R = 0.52;
  const DY = -0.82;

  makeFacePanel(ctx, 'front', [
    { kind: 'circle', x: 0, y: RY, r: R },
    { kind: 'rect', x: 0, y: DY, w: 2.4, h: 0.56 },
  ]);
  const door = makeSealDoor(ctx, 'front', 0, RY, R, 'zhuque');
  ctx.seals.vein('front', face, [
    [0, RY + R + 0.1],
    [0, 1.2],
  ]);

  // ---- 左侧铭牌 ----
  const plaque = box(0.5, 0.92, 0.04, mats.bronze, 0.015);
  plaque.position.set(-1.35, RY, 0.02);
  face.add(plaque);
  const t1 = inlayText('璇', 0.36, 0.36, { font: FONT_SEAL });
  t1.position.set(-1.35, RY + 0.2, 0.045);
  const t2 = inlayText('玑', 0.36, 0.36, { font: FONT_SEAL });
  t2.position.set(-1.35, RY - 0.2, 0.045);
  face.add(t1, t2);
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    for (const cx of [-1.35, 1.35]) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mats.gold);
      s.position.set(cx + sx * 0.2, RY + sy * 0.4, 0.04);
      face.add(s);
    }
  }

  // ================= ① 抽屉 =================
  const drawer = new THREE.Group();
  drawer.position.set(0, DY, 0);
  face.add(drawer);
  const front = box(2.37, 0.53, 0.1, mats.carved, 0.012);
  front.position.z = -0.02;
  drawer.add(front);
  const trim = box(2.39, 0.55, 0.03, mats.bronze, 0.01);
  trim.position.z = -0.045;
  drawer.add(trim);
  const tray = new THREE.Group();
  drawer.add(tray);
  const bottom = box(2.28, 0.04, 1.4, mats.woodDark);
  bottom.position.set(0, -0.24, -0.77);
  const feltPad = box(2.18, 0.01, 1.3, mats.felt);
  feltPad.position.set(0, -0.215, -0.77);
  tray.add(bottom, feltPad);
  for (const sx of [-1, 1]) {
    const side = box(0.045, 0.42, 1.4, mats.woodDark);
    side.position.set(sx * 1.14, -0.05, -0.77);
    tray.add(side);
  }
  const backW = box(2.28, 0.42, 0.045, mats.woodDark);
  backW.position.set(0, -0.05, -1.45);
  tray.add(backW);

  // 屉后的黑洞
  const cavMat = mats.iron.clone();
  cavMat.side = THREE.BackSide;
  const cavity = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.56, 1.5), cavMat);
  cavity.position.set(0, DY, -0.87);
  face.add(cavity);

  // 屉钮
  const knob = new THREE.Group();
  knob.position.set(0, 0, 0.03);
  drawer.add(knob);
  const kBase = lathe(
    [
      [0.0, 0],
      [0.2, 0],
      [0.19, 0.03],
      [0.13, 0.05],
      [0.11, 0.1],
      [0.0, 0.1],
    ],
    mats.bronze,
    40,
  );
  const kBar = box(0.36, 0.075, 0.06, mats.gold, 0.02);
  kBar.position.z = 0.12;
  knob.add(kBase, kBar);
  const kPlate = disc(0.24, 0.012, mats.bronzeDark, 40);
  kPlate.position.z = 0.034;
  drawer.add(kPlate);

  // 铜闩
  const bolts: { bar: THREE.Group; open: number; side: number }[] = [];
  for (const side of [-1, 1]) {
    for (const sx of [1.44, 1.8]) {
      const staple = box(0.07, 0.2, 0.09, mats.bronze, 0.015);
      staple.position.set(side * sx, DY, 0.045);
      face.add(staple);
    }
    const keeper = box(0.07, 0.2, 0.09, mats.bronze, 0.015);
    keeper.position.set(side * 1.06, 0, 0.075);
    drawer.add(keeper);
    const bar = new THREE.Group();
    const rod = box(0.56, 0.075, 0.055, mats.gold, 0.02);
    const grip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), mats.bronze);
    grip.position.set(side * 0.02, 0, 0.06);
    bar.add(shadowed(rod), shadowed(grip));
    bar.position.set(side * 1.3, DY, 0.065);
    face.add(bar);
    bolts.push({ bar, open: 0, side });
  }
  const setBolt = (b: (typeof bolts)[0], k: number) => {
    b.open = k;
    b.bar.position.x = b.side * (1.3 + 0.3 * k);
  };

  let drawerOpen = false;
  const openDrawer = async (instant = false) => {
    drawerOpen = true;
    knob.rotation.z = knob.rotation.z > 0.5 ? Math.PI / 2 : -Math.PI / 2;
    if (instant) {
      drawer.position.z = 1.28;
      return;
    }
    state.set('drawer_open');
    sfx.latch();
    await tween(0.3, (k) => (drawer.position.z = 0.08 * k), ease.out);
    await wait(0.15);
    sfx.slide(1.1, 1.2);
    void wait(1.2 * HAUL_HIT).then(() => {
      sfx.clunk(0.6);
      jolt(ctx.rig, 0.012);
    });
    await tween(1.2, (k) => (drawer.position.z = 0.08 + 1.2 * k), ease.haul);
    await ctx.rig.go('drawer');
  };

  bolts.forEach((b, i) => {
    const flag = `bolt_${i}`;
    if (state.has(flag)) setBolt(b, 1);
    let start = 0;
    let p0 = 0;
    const dir = new THREE.Vector3();
    const origin = new THREE.Vector3();
    input.add(b.bar, {
      views: ['front'],
      cursor: 'ew-resize',
      enabled: () => !drawerOpen,
      onDragStart: (c) => {
        origin.copy(faceWorld(ctx, 'front', 0, DY, 0.065));
        dir.copy(faceWorld(ctx, 'front', b.side, DY, 0.065)).sub(origin).normalize();
        p0 = paramAlong(c.ray, origin, dir);
        start = b.open;
      },
      onDrag: (c) => {
        const k = clamp(start + (paramAlong(c.ray, origin, dir) - p0) / 0.3, 0, 1);
        if ((k === 0 || k === 1) && b.open !== k) sfx.tick();
        setBolt(b, k);
      },
      onDragEnd: (c) => {
        // 单击交给 onClick 拨：这里再起一段回弹会盖住拨动的动画（铜闩先顿一下再跳）
        if (c.click) return;
        const to = c.cancelled ? Number(state.has(flag)) : Number(b.open > 0.5);
        const from = b.open;
        if (to !== (state.has(flag) ? 1 : 0)) sfx.click();
        state.set(flag, to === 1);
        void tween(0.12, (k) => setBolt(b, from + (to - from) * k), ease.out);
      },
      onClick: () => {
        // 单击也能拨：对触屏更友好
        const to = state.has(flag) ? 0 : 1;
        const from = b.open;
        state.set(flag, to === 1);
        sfx.slide(0.18);
        void tween(0.22, (k) => setBolt(b, from + (to - from) * k), ease.out).then(() => sfx.click());
      },
    });
  });

  {
    let last = 0;
    let warned = -1e9;
    const AX = new THREE.Vector3(0, 0, 1);
    const REF = new THREE.Vector3(1, 0, 0);
    const tryOpen = () => {
      if (drawerOpen) return;
      const free = bolts.every((b, i) => b.open > 0.9 || state.has('bolt_' + i));
      if (!free) {
        sfx.deny();
        void tween(0.3, (k) => (knob.rotation.z = Math.sin(k * Math.PI * 3) * 0.07 * (1 - k)));
        if (performance.now() - warned > 4000) {
          warned = performance.now();
          const blocked = bolts.filter(b => b.open < .9);
          hud.say(blocked.length === 2 ? '旋钮带不动暗屉，两侧的横闩跟着颤了一下。' : '还有一枚横闩没有拨开。');
          for (const { bar } of blocked) void tween(.4, k => bar.position.z = .065 + Math.sin(k * Math.PI * 4) * .025 * (1 - k));
        }
        return;
      }
      void tween(0.35, (k) => (knob.rotation.z = (-Math.PI / 2) * k), ease.settle).then(() => openDrawer());
      drawerOpen = true;
    };
    input.add(knob, {
      views: ['front'],
      cursor: 'grab',
      enabled: () => !drawerOpen,
      onDragStart: (c) => {
        last = angleAround(c.ray, knob, AX, REF) ?? 0;
      },
      onDrag: (c) => {
        const a = angleAround(c.ray, knob, AX, REF);
        if (a === null || drawerOpen) return;
        const d = wrapPi(a - last);
        last = a;
        const free = bolts.every((b, i) => b.open > 0.9 || state.has('bolt_' + i));
        const lim = free ? Math.PI / 2 : 0.1;
        const before = knob.rotation.z;
        knob.rotation.z = clamp(before + d, -lim, lim);
        if (!free && Math.abs(knob.rotation.z) >= lim && Math.abs(before) < lim) sfx.deny();
        if (free && Math.abs(knob.rotation.z) >= Math.PI / 2 - 0.06) void openDrawer();
      },
      onDragEnd: (c) => {
        if (drawerOpen || c.click) return;
        const from = knob.rotation.z;
        void tween(0.2, (k) => (knob.rotation.z = from * (1 - k)), ease.out);
      },
      onClick: tryOpen,
    });
  }

  // 屉中物
  const lens = buildLens(mats);
  lens.rotation.x = -Math.PI / 2;
  lens.scale.setScalar(0.85);
  lens.position.set(-0.5, -0.19, -0.7);
  tray.add(lens);
  // 只在暗屉机位能拿：退回朱雀面时屉板挡在前面，点屉板会隔着板把它们拿走、抢掉进暗屉
  const inDrawer = () => drawerOpen && ctx.rig.current.id === 'drawer';
  makePickup(ctx, lens, 'lens', {
    views: ['front'],
    enabled: inDrawer,
    onPick: () => {
      hud.setLens(true, false);
      hud.say('透光镜入手。读信时，也能按右下角的「镜」照一照。', 6);
    },
  });
  const note = ITEMS.note2.build(mats);
  note.rotation.set(-Math.PI / 2, 0, 0.25);
  note.position.set(0.55, -0.2, -0.72);
  tray.add(note);
  makePickup(ctx, note, 'note2', { views: ['front'], enabled: inDrawer, onPick: () => ctx.inv.click('note2') });

  // 抽屉机位：俯看拉出来的屉
  ctx.rig.add({
    id: 'drawer',
    parent: 'front',
    target: faceWorld(ctx, 'front', 0, DY - 0.15, 0.62),
    yaw: 0,
    pitch: 0.92,
    dist: 3.6,
    yawRange: 0.5,
    pitchMin: 0.5,
    pitchMax: 1.2,
    distMin: 2.2,
    label: '暗屉',
  });
  const dz = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.7, 1.4), new THREE.MeshBasicMaterial());
  dz.position.set(0, DY, 0.75);
  face.add(dz);
  input.addZone(dz, 'drawer', 'front', () => drawerOpen);

  // ================= ② 钥孔 =================
  const KX = 1.35;
  const esc = box(0.5, 0.92, 0.04, mats.bronze, 0.015);
  esc.position.set(KX, RY, 0.02);
  face.add(esc);
  const boss = lathe(
    [
      [0.0, 0],
      [0.19, 0],
      [0.17, 0.03],
      [0.12, 0.04],
      [0.0, 0.04],
    ],
    mats.gold,
    36,
  );
  boss.position.set(KX, RY + 0.05, 0.04);
  face.add(boss);
  const dark = new THREE.MeshBasicMaterial({ color: 0x020202 });
  const hole1 = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), dark);
  hole1.position.set(KX, RY + 0.08, 0.082);
  const hole2 = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.18), dark);
  hole2.position.set(KX, RY - 0.02, 0.082);
  face.add(hole1, hole2);

  // 镜下所见：锁内四根簧销 = 钥匙该有的齿形
  {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 420;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#fff';
    g.fillStyle = '#fff';
    g.lineCap = 'round';
    g.lineWidth = 5;
    // 锁膛轮廓
    g.strokeRect(150, 60, 420, 300);
    g.lineWidth = 2;
    g.setLineDash([6, 8]);
    for (let l = 0; l < 4; l++) {
      const y = 150 + toothLen(l) * 520;
      g.beginPath();
      g.moveTo(166, y);
      g.lineTo(554, y);
      g.stroke();
    }
    g.setLineDash([]);
    // 钥杆
    g.lineWidth = 16;
    g.beginPath();
    g.moveTo(128, 150);
    g.lineTo(540, 150);
    g.stroke();
    // 钥柄的环（在孔外一侧），好分清哪头是柄
    g.lineWidth = 12;
    g.beginPath();
    g.arc(92, 150, 34, 0, Math.PI * 2);
    g.stroke();
    // 齿
    KEY_TARGET.forEach((h, i) => {
      const x = 190 + i * 95;
      g.fillRect(x - 24, 150, 48, toothLen(h) * 520);
    });
    g.font = `44px ${FONT_SEAL}`;
    g.textAlign = 'center';
    g.fillText('机 括', 360, 46);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.62), ctx.lens.glowMat(canvasTex(c), 0x7fe6ff, 1.25));
    m.position.set(KX, RY - 0.02, 0.2);
    face.add(m);
    ctx.lens.add(m);
    // 镜下在齿形图后面垫一团暗影：正对着看时，铜钮的高光正压在第二、三齿和「机括」二字上，
    // 加色的冷光盖不过它（冷玩 #6）。随镜显隐，边缘虚掉，不成一块板；平时（不举镜）看不见
    const vc = document.createElement('canvas');
    vc.width = vc.height = 128;
    const vg = vc.getContext('2d')!;
    const gr = vg.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(2,6,10,1)');
    gr.addColorStop(0.62, 'rgba(2,6,10,1)');
    gr.addColorStop(1, 'rgba(2,6,10,0)');
    vg.fillStyle = gr;
    vg.fillRect(0, 0, 128, 128);
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: canvasTex(vc), transparent: true, opacity: 0, depthWrite: false }));
    veil.position.set(KX, RY + 0.06, 0.17);
    face.add(veil);
    ctx.lens.add(veil, 0.7);
    // lens.add 把它排到和冷光同一层；暗影要先画
    veil.renderOrder = 4;
  }

  addSubView(ctx, 'keyhole', 'front', [KX, RY, 0.05], 2.5, { zone: [KX, RY, 0.7, 1.1], label: '钥孔' });

  ctx.stage.onUpdate(() => {
    if (state.has('key_pattern') || state.has('seal_front') || ctx.rig.current?.id !== 'keyhole') return;
    if (ctx.rig.busy || ctx.lens.amount < .95 || ctx.inv.isExamining || hud.noteOpen) return;
    state.set('key_pattern');
    hud.say(ctx.inv.has('key') ? '四根簧销的长短记下了。在物品栏点两下星钥，拿到眼前，照着拨。' : '四根簧销的长短记下了。等有了钥匙，拿到眼前照着拨。', 5);
  });

  // 钥匙（插上后留在锁里）
  const keyPivot = new THREE.Group();
  keyPivot.position.set(KX, RY + 0.08, 0.9);
  keyPivot.visible = false;
  face.add(keyPivot);
  let keyModel: THREE.Object3D | null = null;
  const mountKey = () => {
    if (keyModel) keyPivot.remove(keyModel);
    keyModel = buildKey(mats, ctx.inv.keyTeeth);
    keyModel.rotation.y = Math.PI / 2;
    keyModel.scale.setScalar(0.9);
    keyPivot.add(keyModel);
    keyPivot.visible = true;
  };

  let busy = false;
  const unlock = async (instant = false) => {
    if (instant) {
      mountKey();
      keyPivot.position.z = 0.42;
      keyPivot.rotation.z = -Math.PI / 2;
      void door.open(true);
      ctx.seals.light('front', true);
      return;
    }
    state.set('seal_front');
    await ctx.rig.go('front');
    await door.open();
    ctx.seals.light('front');
    sfx.solve();
    hud.say('朱雀门开了。龛中还有一张笺。', 4);
  };

  input.add(esc, {
    views: ['front'],
    enabled: () => !state.has('seal_front') && !busy,
    onClick: async () => {
      // 手里没拿着星钥：点铜牌先凑近看（提示说的「单击钥孔凑近看」）；凑近之后再点才说话、插钥
      if (ctx.rig.current.id === 'front' && ctx.inv.held !== 'key') return void ctx.rig.go('keyhole');
      if (!ctx.inv.has('key')) {
        sfx.deny();
        hud.say(ctx.lensOn ? '镜中照见了锁里的机括——四根簧销，长短不一。' : '一个钥孔。还没有能配它的钥匙。');
        return;
      }
      if (!ctx.inv.use('key', true)) return;
      busy = true;
      input.locked = true;
      mountKey();
      const ok = ctx.inv.keyTeeth.every((h, i) => h === KEY_TARGET[i]);
      keyPivot.rotation.z = 0;
      sfx.slide(0.5);
      if (ok) {
        await tween(0.7, (k) => (keyPivot.position.z = 0.9 - 0.48 * k), ease.thud);
        sfx.click();
        await wait(0.25);
        sfx.latch();
        await tween(0.6, (k) => (keyPivot.rotation.z = (-Math.PI / 2) * k), ease.stiff);
        jolt(ctx.rig, 0.012);
        ctx.inv.remove('key');
        input.locked = false;
        busy = false;
        await unlock();
      } else {
        await tween(0.5, (k) => (keyPivot.position.z = 0.9 - 0.3 * k), ease.out);
        sfx.deny();
        await tween(0.5, (k) => (keyPivot.rotation.z = Math.sin(k * Math.PI * 4) * 0.12 * (1 - k)));
        await tween(0.4, (k) => (keyPivot.position.z = 0.6 + 0.3 * k), ease.in);
        keyPivot.visible = false;
        // 钥齿一次都没拨过：多半还不知道齿是活的、在哪儿拨（冷玩 #4：改齿的入口只有「再点一次」，没人教过）。
        // 只点出入口，不说齿形；拨过的人不用再听一遍
        const untouched = ctx.inv.keyTeeth.every((h) => h === 0);
        hud.say(
          untouched ? '钥齿与锁中机括不合，转不动。得先看清锁里的样子——这钥上的齿像是拨得动：在右侧再点它一下，拿到眼前看看。' : '钥齿与锁中机括不合，转不动。得先看清锁里的样子。',
          untouched ? 8 : 5,
        );
        input.locked = false;
        busy = false;
        // 手里拿着星钥时点铜牌就是插钥，凑不到钥孔跟前：试错之后把镜头带过去，举镜就能看锁
        if (ctx.rig.current.id === 'front') void ctx.rig.go('keyhole');
      }
    },
  });

  // 朱雀龛：最后一张笺
  const n3 = ITEMS.note3.build(mats);
  n3.rotation.set(-0.5, 0.2, 0.1);
  n3.scale.setScalar(0.62);
  n3.position.set(0, door.shelfY + 0.27, -0.5);
  // 龛灯就在头顶，白纸会被照得过曝，压暗一档
  n3.traverse((o) => {
    const me = o as THREE.Mesh;
    if (!me.isMesh) return;
    const m = (me.material as THREE.MeshStandardMaterial).clone();
    m.color.multiplyScalar(0.4);
    me.material = m;
  });
  door.niche.add(n3);
  makePickup(ctx, n3, 'note3', { views: ['front'], enabled: () => door.opened, onPick: () => ctx.inv.click('note3') });
  addSubView(ctx, 'frontNiche', 'front', [0, RY, -0.3], 2.6, { zone: [0, RY, R * 2, R * 2], enabled: () => door.opened, label: '朱雀龛' });

  // ---- 读档 ----
  if (state.has('drawer_open')) void openDrawer(true);
  if (state.has('seal_front')) void unlock(true);

  // ---- 第八关的把手（只在 l8_start 以后由第八关调；第一关自己不用，读档、手感都不动） ----
  // 镜子躺回屉里它原来的位置（拿走时飞向镜头、缩小、藏起来，这里摆回去）；暗屉推上 / 拉开
  const LENS_AT = lens.position.clone();
  const LENS_S = lens.scale.clone();
  const DRAWER_OUT = 1.28;
  ctx.l1Drawer = {
    pad: feltPad,
    at: faceWorld(ctx, 'front', 0, DY, 0.6),
    set: async (open, lensIn, instant = false) => {
      lens.position.copy(LENS_AT);
      lens.scale.copy(LENS_S);
      lens.visible = lensIn;
      const shut = (fraction: number) => {
        for (const bolt of bolts) setBolt(bolt, 1 - fraction);
        keyPivot.rotation.z = -Math.PI / 2 * (1 - fraction);
      };
      const to = open ? DRAWER_OUT : 0;
      const knobTo = open ? -Math.PI / 2 : 0;
      if (instant) {
        drawer.position.z = to;
        knob.rotation.z = knobTo;
        shut(open ? 0 : 1);
        return;
      }
      const z0 = drawer.position.z;
      const k0 = knob.rotation.z;
      sfx.slide(open ? 1.1 : 0.9, 1.4);
      await tween(1.4, (k) => (drawer.position.z = z0 + (to - z0) * k), ease.inOut);
      sfx.clunk(0.6);
      await tween(0.35, (k) => (knob.rotation.z = k0 + (knobTo - k0) * k), ease.inOut);
      await tween(.48, k => shut(open ? 1-k : k), ease.inOut);
      sfx.latch();
    },
  };
}
