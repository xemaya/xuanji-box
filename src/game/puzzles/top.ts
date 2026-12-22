import { closing, nextChapter } from '../passage';
import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { ease, jolt, tween, wait, wrapPi } from '../../engine/tween';
import { addSubView } from '../box';
import { makeFinaleFx } from '../finaleFx';
import { INSET, YTOP, type Ctx } from '../ctx';
import { buildJadeDisc } from '../items';
import { box, canvasTex, holedPanel, inlay, lathe, shadowed } from '../mats';
import type { Room } from '../room';
import { DIPPER, DIPPER_LINES, RING_R } from './dipper';
import { RING_START, ringsFloat, ringsLit } from './logic';

export { DIPPER, DIPPER_LINES } from './dipper';

const START = RING_START;
const STEP = Math.PI / 6;
const S = 1.5; // 星图画布覆盖 [-S, S]
const GOLD = 0xffab38;

/** 星图：七颗星、连线、斗口指向盘心的虚线。白色画，颜色由材质给 */
function starCanvas(): HTMLCanvasElement {
  const N = 1536;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const u = N / (2 * S);
  const X = (x: number) => (x + S) * u;
  const Y = (y: number) => (S - y) * u;
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineCap = 'round';
  const path = (w: number, alpha: number) => {
    g.lineWidth = w * u;
    g.globalAlpha = alpha;
    for (const [a, b] of DIPPER_LINES) {
      g.beginPath();
      g.moveTo(X(DIPPER[a].p[0]), Y(DIPPER[a].p[1]));
      g.lineTo(X(DIPPER[b].p[0]), Y(DIPPER[b].p[1]));
      g.stroke();
    }
    g.setLineDash([0.012 * u, 0.06 * u]);
    g.beginPath();
    g.moveTo(X(DIPPER[0].p[0]), Y(DIPPER[0].p[1]));
    g.lineTo(X(0.11), Y(0.092));
    g.stroke();
    g.setLineDash([]);
  };
  path(0.07, 0.16);
  path(0.026, 1);
  g.globalAlpha = 1;
  const star = (x: number, y: number, r: number) => {
    const gr = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * 2.4 * u);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.38, 'rgba(255,255,255,.95)');
    gr.addColorStop(0.5, 'rgba(255,255,255,.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(X(x), Y(y), r * 2.4 * u, 0, Math.PI * 2);
    g.fill();
  };
  DIPPER.forEach((d, i) => star(d.p[0], d.p[1], i === 6 ? 0.044 : 0.036));
  star(0, 0, 0.044);
  // 不动的那两颗，外面多一道圈
  g.lineWidth = 0.014 * u;
  for (const [x, y, r] of [[0, 0, 0.1], [...DIPPER[6].p, 0.07]]) {
    g.beginPath();
    g.arc(X(x), Y(y), r * u, 0, Math.PI * 2);
    g.stroke();
  }
  return c;
}

/** 环面的花纹：内环连珠、中环卷云、外环回纹。每 30° 重复一次，转到哪儿都一样 */
function patternCanvas(i: number): HTMLCanvasElement {
  const N = 768;
  const [ri, ro] = RING_R[i];
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const sc = N / 2 / (ro - 0.01);
  g.translate(N / 2, N / 2);
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  const mid = ((ri + ro) / 2) * sc;
  const h = (ro - ri) * sc; // 环面宽
  g.lineWidth = 2;
  for (const rr of [ri + 0.035, ro - 0.035]) {
    g.beginPath();
    g.arc(0, 0, rr * sc, 0, Math.PI * 2);
    g.stroke();
  }
  const curl = (x: number, y: number, r: number, from: number, dir: number) => {
    g.beginPath();
    for (let k = 0; k <= 30; k++) {
      const a = from + (dir * k * Math.PI * 2.6) / 30;
      const q = r * (1 - (k / 30) * 0.82);
      const px = x + Math.cos(a) * q;
      const py = y + Math.sin(a) * q;
      if (k) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.stroke();
  };
  for (let k = 0; k < 12; k++) {
    g.save();
    g.rotate((-k / 12) * Math.PI * 2);
    g.fillRect(-1.5, -(ro - 0.035) * sc, 3, 9); // 一格一道刻度
    g.rotate(-STEP / 2);
    if (i === 0) {
      for (const a of [-1, 0, 1]) {
        g.save();
        g.rotate((a * STEP) / 3);
        g.beginPath();
        g.arc(0, -mid, h * (a ? 0.045 : 0.085), 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    } else if (i === 1) {
      g.lineWidth = 3.4;
      // 一笔两卷：左卷从下沿起笔，斜斜地收进右卷的上沿
      const w = mid * STEP * 0.22;
      const q = h * 0.21;
      curl(-w, -mid, q, Math.PI / 2, 1);
      curl(w, -mid, q, -Math.PI / 2, 1);
      g.beginPath();
      g.moveTo(-w, -mid + q);
      g.bezierCurveTo(-w * 0.1, -mid + q, w * 0.1, -mid - q, w, -mid - q);
      g.stroke();
    } else {
      g.lineWidth = 3.2;
      for (const a of [-1, 1]) {
        g.save();
        g.rotate((a * STEP) / 4);
        g.translate(0, -mid);
        const q = h * 0.17;
        g.beginPath();
        for (const [n, [x, y]] of ([[-1.25, 1], [-1.25, -1], [1, -1], [1, 0.62], [-0.5, 0.62], [-0.5, -0.28], [0.32, -0.28]] as [number, number][]).entries()) {
          if (n) g.lineTo(x * q, y * q);
          else g.moveTo(x * q, y * q);
        }
        g.stroke();
        g.restore();
      }
    }
    g.restore();
  }
  return c;
}

function plateCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 1200;
  const g = c.getContext('2d')!;
  const sc = 400;
  g.translate(800, 600);
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  // 伪随机的散星
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    const x = (rnd() - 0.5) * 3.8;
    const y = (rnd() - 0.5) * 2.8;
    if (Math.hypot(x, y) < 1.34) continue;
    g.beginPath();
    g.arc(x * sc, y * sc, 1.5 + rnd() * 3.5, 0, Math.PI * 2);
    g.fill();
  }
  // 二十八宿分度
  g.lineWidth = 2;
  for (const r of [1.3, 1.36]) {
    g.beginPath();
    g.arc(0, 0, r * sc, 0, Math.PI * 2);
    g.stroke();
  }
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    g.beginPath();
    g.moveTo(Math.cos(a) * 1.3 * sc, Math.sin(a) * 1.3 * sc);
    g.lineTo(Math.cos(a) * 1.36 * sc, Math.sin(a) * 1.36 * sc);
    g.stroke();
  }
  g.lineWidth = 3;
  g.strokeRect(-780, -580, 1560, 1160);
  return c;
}

/**
 * 天盘（顶面）：四面都开了，三环才转得动。举镜转环，把星线从盘心、盘边那两颗
 * 不动的星接起来：接上的一环亮成金色、锁住，玉槽的卡榫退开一枚。三环接完，放进玉璧——终章。
 */
export function buildTop(ctx: Ctx, room: Room): void {
  const { mats, state, sfx, hud, input, seals } = ctx;
  const face = ctx.faces.top;

  // ---- 盘面 ----
  const plate = holedPanel(4.0, 3.0, 0.03, [], mats.bronzeDark);
  plate.position.z = 0.03;
  face.add(plate);
  const chart = inlay(plateCanvas(), 4.0, 3.0);
  chart.position.z = 0.033;
  face.add(chart);
  for (const sy of [-1, 1]) {
    const s = box(4.2, 0.1, 0.07, mats.woodDark, 0.015);
    s.position.set(0, sy * 1.55, 0.03);
    face.add(s);
  }
  for (const sx of [-1, 1]) {
    const s = box(0.1, 3.0, 0.07, mats.woodDark, 0.015);
    s.position.set(sx * 2.05, 0, 0.03);
    face.add(s);
  }
  const bezel = lathe(
    [
      [1.2, 0],
      [1.21, 0.05],
      [1.25, 0.05],
      [1.28, 0],
    ],
    mats.bronze,
    96,
  );
  bezel.position.z = 0.03;
  face.add(bezel);

  // ---- 四象指示与光脉 ----
  const studs: Record<string, { at: [number, number]; ch: string; path: [number, number][]; edge: [number, number][] }> = {
    front: { at: [0, -1.38], ch: '朱', path: [[0, -1.5], [0, -1.27]], edge: [[0, -1.8], [0, -1.6]] },
    back: { at: [0, 1.38], ch: '玄', path: [[1.1, 1.5], [1.1, 1.38], [0, 1.38], [0, 1.27]], edge: [[1.1, 1.8], [1.1, 1.6]] },
    left: { at: [-1.7, 0], ch: '青', path: [[-2.0, 0], [-1.27, 0]], edge: [[-2.3, 0], [-2.1, 0]] },
    right: { at: [1.7, 0], ch: '白', path: [[2.0, 0], [1.27, 0]], edge: [[2.3, 0], [2.1, 0]] },
  };
  for (const [f, d] of Object.entries(studs)) {
    seals.vein(f, face, d.path, 0.035, 0.034);
    seals.vein(f, face, d.edge, 0.035, 0.004);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075), seals.mat(f));
    gem.scale.z = 0.45;
    gem.position.set(d.at[0], d.at[1], 0.07);
    const ring = lathe(
      [
        [0.085, 0],
        [0.11, 0.035],
        [0.135, 0],
      ],
      mats.gold,
      24,
    );
    ring.position.set(d.at[0], d.at[1], 0.03);
    face.add(gem, ring);
  }
  // 面板上沿到匣盖边的那一小段（横枨 + 盖沿）
  const up: Record<string, number> = { front: 0, left: 0, right: 0, back: -1.1 };
  for (const [f, x] of Object.entries(up)) {
    const fg = ctx.faces[f as 'front'];
    seals.vein(f, fg, [[x, 1.2], [x, 1.4]], 0.035, INSET + 0.004);
    seals.vein(f, fg, [[x, 1.42], [x, 1.62]], 0.035, INSET + 0.104);
  }

  // ---- 三环 ----
  const arm = new THREE.Group(); // 终章时整体升起，化作浑仪
  face.add(arm);
  const starTex = canvasTex(starCanvas());
  /** 星图的一圈：UV 直接取自位置，各圈共用一张整图 */
  const band = (ri: number, ro: number) => {
    const geo = new THREE.RingGeometry(ri, ro, 96);
    const hp = geo.attributes.position;
    const hu = geo.attributes.uv;
    for (let k = 0; k < hp.count; k++) hu.setXY(k, hp.getX(k) / (2 * S) + 0.5, hp.getY(k) / (2 * S) + 0.5);
    return geo;
  };
  /** 接上的线是金色的，不举镜也看得见 */
  const litMat = () => {
    const m = ctx.lens.glowMat(starTex, GOLD, 1.9);
    m.forceSinglePass = true;
    return m;
  };
  /** 镜下的一段星线，和它接上以后的样子 */
  const strip = (parent: THREE.Object3D, ri: number, ro: number, still: boolean, z = 0.13) => {
    const geo = band(ri, ro);
    const pale = ctx.lens.glowMat(starTex, still ? GOLD : 0x86d8f2, still ? 1.9 : 1.35);
    pale.forceSinglePass = true;
    const base = pale.color.clone();
    const seen = new THREE.Mesh(geo, pale);
    seen.position.z = z;
    ctx.lens.add(seen);
    const lit = new THREE.Mesh(geo, litMat());
    lit.position.z = z;
    lit.renderOrder = 5;
    lit.visible = false;
    parent.add(seen, lit);
    return (k: number) => {
      lit.visible = k > 0.01;
      (lit.material as THREE.MeshBasicMaterial).opacity = k;
      pale.color.copy(base).multiplyScalar(1 - Math.min(1, k));
    };
  };
  // 不动的两处：盘心那颗星、盘边那颗星。镜下给盘面压一层暗：星线不被烛光的反光洗白，四面通上来的光脉也退到后面，不会当成线头
  const still = new THREE.Group();
  face.add(still);
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(3.98, 2.98), new THREE.MeshBasicMaterial({ color: 0x04080b, transparent: true, opacity: 0, depthWrite: false }));
  veil.position.z = 0.122;
  ctx.lens.add(veil, 0.62);
  veil.renderOrder = 4;
  still.add(veil);
  const heartStar = strip(still, 0.001, RING_R[0][0], true, 0.152); // 比盘心的铜钮高一点，不让它挡住
  const rimStar = strip(still, RING_R[2][1], 1.42, true);

  const steps = state.get<number[]>('ring_steps', [...START]);
  let free = false;
  let aligned = state.has('rings_top');
  const lit = [false, false, false];
  const rings: { tilt: THREE.Group; g: THREE.Group; glow: (k: number) => void }[] = [];

  RING_R.forEach(([ri, ro], i) => {
    const tilt = new THREE.Group();
    arm.add(tilt);
    const g = new THREE.Group();
    tilt.add(g);
    const sh = new THREE.Shape();
    sh.absarc(0, 0, ro, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, ri, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 72 });
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 2.4 + 0.5, uv.getY(k) / 2.4 + 0.5);
    const body = shadowed(new THREE.Mesh(geo, mats.bronze));
    body.position.z = 0.045;
    g.add(body);
    const gl = inlay(patternCanvas(i), 1, 1);
    gl.geometry.dispose();
    gl.geometry = new THREE.RingGeometry(ri + 0.01, ro - 0.01, 96);
    gl.position.z = 0.098;
    g.add(gl);
    const glow = strip(g, i ? ri - 0.01 : ri, ro + 0.01, false); // 连环缝一起盖上，线不断
    g.rotation.z = steps[i] * STEP;
    rings.push({ tilt, g, glow });

    let last = 0;
    let acc = 0;
    let dragged = false;
    let warned = -1e9;
    const AX = new THREE.Vector3(0, 0, 1);
    const REF = new THREE.Vector3(1, 0, 0);
    const refuse = () => {
      sfx.deny();
      const z = g.rotation.z;
      void tween(0.3, (k) => (g.rotation.z = z + Math.sin(k * Math.PI * 3) * 0.012 * (1 - k)));
      if (performance.now() - warned > 5000) {
        warned = performance.now();
        hud.say(`匣子四面才开了 ${seals.count()} 面。匣顶被四角的铜扣锁着，转不动。`, 4.5);
      }
    };
    let revision = 0;
    const settle = (to: number) => {
      const rev = ++revision;
      steps[i] = ((to % 12) + 12) % 12;
      const from = g.rotation.z;
      const delta = wrapPi(to * STEP - from);
      void tween(.24, k => {
        if (revision === rev) g.rotation.z = from + delta * k;
      }, ease.settle).then(() => {
        if (revision !== rev || aligned) return;
        g.rotation.z = steps[i] * STEP;
        sfx.click();
        state.set('ring_steps', [...steps]);
        join();
      });
    };
    input.add(g, {
      views: ['top'],
      cursor: 'grab',
      enabled: () => !aligned,
      onDragStart: (c) => {
        if (lit[i]) return;
        last = angleAround(c.ray, g, AX, REF) ?? 0;
        acc = g.rotation.z;
        dragged = false;
      },
      onDrag: (c) => {
        if (!free || lit[i]) return;
        const a = angleAround(c.ray, g, AX, REF);
        if (a === null) return;
        dragged = true;
        const before = Math.round(acc / STEP);
        acc += wrapPi(a - last);
        last = a;
        g.rotation.z = acc;
        if (Math.round(acc / STEP) !== before) sfx.tick();
      },
      onDragEnd: c => {
        if (!free) {
          if (!c.cancelled) refuse();
          return;
        }
        if (dragged && !lit[i]) settle(c.cancelled ? steps[i] : Math.round(acc / STEP));
      },
      // 天盘上点环进入近观。近观可沿圆弧拖，也可逐格点转。
      onClick: () => {
        if (!free) return;
        if (ctx.rig.current.id === 'top') return void ctx.rig.go('rings');
        if (lit[i]) return void hud.say('这一环已经接上，锁住了。', 2.6);
        settle(steps[i] - 1);
      },
    });
  });

  // 进近观、举镜各说一次：怎么转；从哪儿接
  let toldTurn = false;
  let toldStars = false;
  ctx.stage.onUpdate(() => {
    const at = ctx.rig.current.id;
    ctx.stage.grade.uniforms.uLensGold.value = still.visible && (at === 'rings' || at === 'top') ? 1 : 0;
    if (aligned || !free || (toldTurn && toldStars) || ctx.rig.current.id !== 'rings' || ctx.rig.busy || input.locked) return;
    if (ctx.lensOn ? toldStars : toldTurn) return;
    if (ctx.lensOn) {
      toldStars = true;
      hud.say(toldTurn ? '盘心、盘边两颗金星不动，星线从它们接起。' : '点一下转一格。盘心、盘边两颗金星不动，从它们接起。', 6);
    } else hud.say('点一下转一格，也能沿环拖。举起透光镜再看看。', 6);
    toldTurn = true;
  });

  // 四角铜扣
  const clamps: THREE.Mesh[] = [];
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const c = box(0.3, 0.12, 0.07, mats.gold, 0.02);
    c.position.set(Math.cos(a) * 1.16, Math.sin(a) * 1.16, 0.13);
    c.rotation.z = a;
    c.userData.a = a;
    face.add(c);
    clamps.push(c);
  }
  /** 四面龛里的东西：都取走了，才算这一面看完 */
  const NICHE = ['got_crank', 'got_gear', 'got_key', 'got_jadeA', 'got_jadeB', 'got_note3'];
  /** 机位往上找到它属于哪一面（总览自己就是总览） */
  const faceRoot = (id: string): string => {
    let v = ctx.rig.views.get(id);
    while (v?.parent && v.parent !== 'overview') v = ctx.rig.views.get(v.parent);
    return v?.id ?? id;
  };
  const release = async (instant: boolean) => {
    free = true;
    const set = (k: number) => clamps.forEach((c) => c.position.set(Math.cos(c.userData.a) * (1.16 + 0.2 * k), Math.sin(c.userData.a) * (1.16 + 0.2 * k), 0.13 - 0.05 * k));
    if (instant) {
      set(1);
      return;
    }
    await wait(2.6);
    // 最后开的那一面，龛里多半还有东西（朱雀龛的笺正是天盘的线索）：等取完、笺读完再把镜头带去天盘。
    // 玩家自己先离开了这一面，就不拽镜头，只让匣顶响一声
    const face = faceRoot(ctx.rig.current.id);
    while (!NICHE.every((f) => state.has(f)) && faceRoot(ctx.rig.current.id) === face) await wait(0.3);
    while (hud.noteOpen || ctx.inv.isExamining || input.locked || ctx.rig.busy) await wait(0.3);
    const follow = faceRoot(ctx.rig.current.id) === face;
    input.locked = true;
    if (follow) await ctx.rig.go('top', 1.6);
    sfx.latch();
    await tween(0.9, set, ease.inOut);
    sfx.clunk();
    input.locked = false;
    hud.say(follow ? '四面都开了。匣顶四角的铜扣退开，三道环可以转了。' : '四面都开了。匣顶「咔」的一声：四角的铜扣退开，三道环可以转了。', 6);
  };
  seals.onAll = (instant) => void release(instant);

  // ---- 天心 ----
  const core = new THREE.Group();
  face.add(core);
  const seat = lathe(
    [
      [0.0, 0.0],
      [0.4, 0.0],
      [0.4, 0.06],
      [0.36, 0.085],
      [0.345, 0.085],
      [0.345, 0.045],
      [0.1, 0.045],
      [0.1, 0.1],
      [0.07, 0.115],
      [0.0, 0.115],
    ],
    mats.bronze,
    64,
  );
  seat.position.z = 0.03;
  core.add(seat);
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x1b3a30, emissive: 0x6dffc0, emissiveIntensity: 0, roughness: 0.6 });
  const glowRing = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.34, 64), glowMat);
  glowRing.position.z = 0.077;
  core.add(glowRing);
  // 三枚卡榫，一环管一枚：全退开之前，玉璧放不进去
  const pins: THREE.Mesh[] = [];
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
    const p = box(0.09, 0.05, 0.05, mats.gold, 0.012);
    p.rotation.z = a;
    p.userData.a = a;
    p.position.set(Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0.1);
    core.add(p);
    pins.push(p);
  }
  const pinAt = [0, 0, 0];
  const setPin = (i: number, k: number) => {
    const p = pins[i];
    pinAt[i] = k;
    p.position.set(Math.cos(p.userData.a) * (0.29 + 0.07 * k), Math.sin(p.userData.a) * (0.29 + 0.07 * k), 0.1 - 0.02 * k);
    glowMat.emissiveIntensity = (0.75 * (pinAt[0] + pinAt[1] + pinAt[2])) / 3;
  };
  const setPins = (k: number) => pins.forEach((_, i) => setPin(i, k));

  const jade = buildJadeDisc(mats);
  jade.scale.setScalar(0.82);
  jade.position.z = 0.1;
  jade.visible = false;
  const jadeMat = mats.jade.clone();
  jadeMat.emissive = new THREE.Color(0x8fffc8);
  jade.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).material = jadeMat;
  });
  arm.add(jade);

  /** 第 i 环接上时，亮的不止它自己：内环带着盘心那颗，外环带着盘边那颗 */
  const glowRing3 = (i: number, k: number) => {
    rings[i].glow(k);
    if (i === 0) heartStar(k);
    if (i === 2) rimStar(k);
  };
  let toldFloat = false;
  /** 看看哪几环接上了：接上的变成金色、锁住，卡榫退开一枚 */
  const join = () => {
    const fresh = ringsLit(steps).flatMap((on, i) => (on && !lit[i] ? [i] : []));
    if (!fresh.length) {
      if (!toldFloat && ctx.lensOn && ringsFloat(steps)) {
        toldFloat = true;
        hud.say('这两段线头碰上了，可还没连到那两颗金星，亮不起来。', 5);
      }
      return;
    }
    fresh.forEach((i, n) => {
      lit[i] = true;
      const at = lit.filter(Boolean).length;
      sfx.latch();
      sfx.bell([392, 523.25, 659.25][at - 1], 0.16, 0.05 + n * 0.25, 2.4);
      void tween(0.9, (k) => {
        glowRing3(i, k * (1 + 0.8 * Math.sin(k * Math.PI)));
        setPin(i, k);
      }, ease.out);
    });
    if (lit.every(Boolean)) return void align();
    if (lit.filter(Boolean).length > 1) return void hud.say('又接上一环，还差最后一环。', 3.5);
    hud.say('线头接上了：这一环亮成金色，锁住了。盘心的卡榫也退开了一枚。', 5.5);
  };

  const align = async (instant = false) => {
    aligned = true;
    lit.fill(true);
    rings.forEach((r) => (r.g.rotation.z = 0));
    if (instant) {
      setPins(1);
      if (!state.has('finale')) rings.forEach((_, i) => glowRing3(i, 1));
      return;
    }
    state.set('rings_top');
    input.locked = true;
    await wait(1);
    sfx.solve();
    // 整把斗亮一下
    await tween(1.4, (k) => rings.forEach((_, i) => glowRing3(i, 1 + 0.9 * Math.sin(k * Math.PI))), ease.inOut);
    sfx.latch();
    input.locked = false;
    hud.say('星线接成了一把斗，斗口正指着盘心。三枚卡榫都退开了。', 6);
  };

  input.add(seat, {
    views: ['top'],
    enabled: () => !state.has('finale'),
    onClick: () => {
      if (!ctx.inv.has('jade')) {
        sfx.deny();
        hud.say(aligned ? '盘心空着一圈环形的凹槽，像在等一件圆而有孔的东西。' : `盘心有一圈环形的凹槽，${lit.some(Boolean) ? `还有${['', '一', '两'][3 - lit.filter(Boolean).length]}枚卡榫卡着` : '被三枚卡榫卡着'}。`);
        return;
      }
      if (ctx.inv.held !== 'jade') {
        ctx.inv.use('jade');
        return;
      }
      if (!aligned) {
        sfx.deny();
        hud.say(
          !free
            ? '玉璧放不进去：卡榫还锁着。匣子四面还没全开，环也转不动。'
            : ctx.lensOn
              ? '玉璧放不进去：卡榫还锁着。一环的星线接上，就退开一枚。'
              : '玉璧放不进去：卡榫还锁着。举起透光镜，看看三道环上藏着什么。',
          6,
        );
        return;
      }
      ctx.inv.use('jade');
      void finale();
    },
  });

  addSubView(ctx, 'rings', 'top', [0, -0.12, 0], 4.45, { pitch: 1.36, zone: [0, 0, 2.6, 2.6], label: '三环', pitchMin: 0.95, pitchMax: 1.5 });

  // ================= 终章 =================
  const fx = makeFinaleFx(face, arm, 0.1);
  const coreLight = new THREE.PointLight(0x9dffd6, 0, 16, 1.6);
  coreLight.position.z = 2;
  face.add(coreLight);

  const center = new THREE.Vector3(0, YTOP + 2.3, 0);
  ctx.rig.add({ id: 'finale', parent: null, target: center.clone().add(new THREE.Vector3(0, -0.9, 0)), yaw: 0.35, pitch: 0.1, dist: 13, yawRange: Infinity, pitchMin: -0.12, pitchMax: 1.2, distMin: 7, distMax: 16 });

  let tumbling = 0;
  const speeds: [number, number][] = [
    [0.5, 0.31],
    [-0.27, 0.42],
    [0.19, -0.23],
  ];
  ctx.stage.onUpdate((dt, t) => {
    if (tumbling <= 0) return;
    rings.forEach((r, i) => {
      r.tilt.rotation.x += dt * speeds[i][0] * tumbling;
      r.tilt.rotation.y += dt * speeds[i][1] * tumbling;
    });
    jade.rotation.y += dt * 0.6 * tumbling;
    jade.position.z = 0.1 + Math.sin(t * 0.8) * 0.05;
    coreLight.intensity = (26 + Math.sin(t * 2.1) * 4) * tumbling;
  });
  ctx.stage.onUpdate((dt, t) => fx.update(dt, t));

  const pose = (rise: number, glow: number) => {
    arm.position.z = rise * 2.3;
    // 玉只是被照透，不是自己变成灯泡：自发光压着，亮度交给光晕和光芒
    // 漫反射随之收掉——天心那盏灯离得太近，照上去就是一片白；
    // 留下的全是「从里面透出来」的光：絮、刻线、乳丁都还在。
    jadeMat.color.setScalar(1 - 0.94 * glow);
    jadeMat.emissiveIntensity = 0.1 + glow * 3.4;
    fx.set(rise, glow);
  };

  const finale = async (instant = false) => {
    jade.visible = true;
    setPins(1);
    if (instant) {
      still.visible = false;
      jade.rotation.x = Math.PI / 2;
      if (state.has('l2_start')) {
        // 第二关已经开始：小仪被带走了，书斋还是书斋
        dormant(true);
        return;
      }
      pose(1, 1);
      tumbling = 1;
      room.setNight(1);
      ctx.rig.snap('finale');
      hud.setEnded(nextLevel);
      return;
    }
    state.set('finale');
    input.locked = true;
    ctx.inv.drop();
    if (ctx.lensOn) hud.onLens?.();
    hud.setChrome(false);
    sfx.clunk();
    jade.position.z = 0.5;
    await tween(0.5, (k) => (jade.position.z = 0.5 - 0.4 * k), ease.thud);
    jolt(ctx.rig, 0.012);
    sfx.bell(293.66, 0.3, 0, 5);
    await tween(1.6, (k) => pose(0, k * 0.4));
    void ctx.rig.go('finale', 5);
    sfx.rumble(5);
    ctx.rig.shake = 0.035;
    void tween(6, (k) => room.setNight(k), ease.inOut);
    await tween(5, (k) => {
      rings.forEach((_, i) => glowRing3(i, Math.max(0, 1 - k * 2.5)));
      pose(k, 0.4 + 0.6 * k);
      ctx.rig.shake = 0.035 * (1 - k);
    }, ease.inOut);
    ctx.rig.shake = 0;
    still.visible = false;
    sfx.finale();
    fx.burst();
    void tween(2.5, (k) => (jade.rotation.x = (Math.PI / 2) * k), ease.inOut);
    await tween(4, (k) => (tumbling = k), ease.in);
    await wait(1.2);
    const pick = await closing(ctx, 1, '留在星空下');
    input.locked = false;
    hud.setEnded(nextLevel);
    if (pick === 'next') ctx.startL2?.();
  };

  const nextLevel = nextChapter(ctx, 2);
  /** 第二关里匣顶小仪的样子：停转、微光；取走之后整个不见 */
  const dormant = (taken: boolean) => {
    tumbling = 0;
    pose(1, taken ? 0 : 0.1);
    coreLight.intensity = taken ? 0 : 2.5;
    arm.visible = coreLight.visible = !taken;
  };
  /** 第八关的把手（只在 l8_start 以后由第八关调）：天心合拢——三枚卡榫收回来压住玉璧，绿光熄掉 */
  const seal = async (instant = false) => {
    const close = (k: number) => {
      ctx.seals.reseal(k);
      setPins(1 - k);
      clamps.forEach(c => {
        const a = c.userData.a, r = 1.36 - .2 * k;
        c.position.set(Math.cos(a) * r, Math.sin(a) * r, .08 + .05 * k);
      });
    };
    if (instant) return close(1);
    sfx.slide(0.8, 1.2);
    await tween(2.2, close, ease.inOutSine);
    sfx.clunk();
  };
  ctx.l1 = { arm, dormant, seal };

  // ---- 读档 ----
  if (aligned) void align(true);
  else
    ringsLit(steps).forEach((on, i) => {
      if (!on) return;
      lit[i] = true;
      glowRing3(i, 1);
      setPin(i, 1);
    });
  if (state.has('finale')) void finale(true);
}
