import { closing, nextChapter } from '../passage';
import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { ease, tween, wait, wrapPi } from '../../engine/tween';
import { addSubView } from '../box';
import { makeFinaleFx } from '../finaleFx';
import { INSET, YTOP, type Ctx } from '../ctx';
import { buildJadeDisc } from '../items';
import { box, canvasTex, FONT_KAI, FONT_SEAL, holedPanel, inlay, lathe, shadowed } from '../mats';
import type { Room } from '../room';
import { RING_START } from './logic';

const RING_R: [number, number][] = [
  [0.42, 0.66],
  [0.68, 0.92],
  [0.94, 1.18],
];
const START = RING_START;
const STEP = Math.PI / 6;
const S = 1.5; // 隐图画布覆盖 [-S, S]

const GLYPHS = [
  ['·', '∴', '·', '∵', '·', '∴', '·', '∵', '·', '∴', '·', '∵'],
  ['黄', '大', '太', '夹', '姑', '仲', '蕤', '林', '夷', '南', '无', '应'],
  ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'],
];
const GLYPH_OFFSET = [0, 5, 8];

// 透光镜下的星图（顶面局部坐标：x 向右，y 向匣后）
export const DIPPER: { p: [number, number]; name: string }[] = [
  { p: [0.475, 0.399], name: '天枢' },
  { p: [0.659, 0.553], name: '天璇' },
  { p: [0.84, 0.25], name: '天玑' },
  { p: [0.7, 0.13], name: '天权' },
  { p: [0.8, -0.22], name: '玉衡' },
  { p: [0.86, -0.58], name: '开阳' },
  { p: [0.74, -1.02], name: '摇光' },
];
export const DIPPER_LINES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [3, 4],
  [4, 5],
  [5, 6],
];
const EXTRA: [number, number][][] = [
  [
    [-0.36, -0.42],
    [-0.62, -0.6],
    [-0.75, -0.25],
    [-1.02, -0.38],
    [-1.3, -0.05],
  ],
  [
    [-0.2, 0.75],
    [-0.45, 0.95],
    [-0.15, 1.1],
    [0.2, 1.3],
  ],
];

function hiddenCanvases(): { full: HTMLCanvasElement; fixed: HTMLCanvasElement } {
  const N = 1024;
  const full = document.createElement('canvas');
  full.width = full.height = N;
  const g = full.getContext('2d')!;
  const X = (x: number) => (x / S + 1) * (N / 2);
  const Y = (y: number) => (1 - y / S) * (N / 2);
  g.strokeStyle = '#fff';
  g.fillStyle = '#fff';
  g.lineCap = 'round';
  const star = (x: number, y: number, r: number) => {
    const gr = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * 2.6);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.9)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(X(x), Y(y), r * 2.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
  };
  g.lineWidth = 5;
  for (const [a, b] of DIPPER_LINES) {
    g.beginPath();
    g.moveTo(X(DIPPER[a].p[0]), Y(DIPPER[a].p[1]));
    g.lineTo(X(DIPPER[b].p[0]), Y(DIPPER[b].p[1]));
    g.stroke();
  }
  // 斗口二星延长五倍，指向北辰
  g.setLineDash([4, 12]);
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(X(DIPPER[0].p[0]), Y(DIPPER[0].p[1]));
  g.lineTo(X(0.05), Y(0.042));
  g.stroke();
  g.setLineDash([]);
  g.font = `26px ${FONT_KAI}`;
  g.textAlign = 'left';
  for (const d of DIPPER) {
    star(d.p[0], d.p[1], 9);
    g.fillText(d.name, X(d.p[0]) + 16, Y(d.p[1]) - 8);
  }
  g.lineWidth = 3.5;
  for (const poly of EXTRA) {
    g.beginPath();
    poly.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    g.stroke();
    for (const [x, y] of poly) star(x, y, 6);
  }
  // 北辰
  star(0, 0, 13);
  g.lineWidth = 2;
  g.beginPath();
  g.arc(X(0), Y(0), 46, 0, Math.PI * 2);
  g.stroke();
  g.textAlign = 'center';
  g.font = `30px ${FONT_KAI}`;
  g.fillText('北辰', X(0), Y(-0.2));
  g.font = `34px ${FONT_KAI}`;
  g.fillText('连 星 成 斗　斗 指 北 辰', X(0), Y(-1.36));

  // 固定部分 = 整图挖掉三环所在的环带
  const fixed = document.createElement('canvas');
  fixed.width = fixed.height = N;
  const f = fixed.getContext('2d')!;
  f.drawImage(full, 0, 0);
  f.globalCompositeOperation = 'destination-out';
  f.beginPath();
  f.arc(N / 2, N / 2, (RING_R[2][1] / S) * (N / 2), 0, Math.PI * 2);
  f.arc(N / 2, N / 2, (RING_R[0][0] / S) * (N / 2), 0, Math.PI * 2, true);
  f.fill('evenodd');
  return { full, fixed };
}

function glyphCanvas(i: number): HTMLCanvasElement {
  const N = 768;
  const [ri, ro] = RING_R[i];
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const sc = N / 2 / (ro - 0.01);
  g.translate(N / 2, N / 2);
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  const mid = ((ri + ro) / 2) * sc;
  g.lineWidth = 2;
  for (const rr of [ri + 0.035, ro - 0.035]) {
    g.beginPath();
    g.arc(0, 0, rr * sc, 0, Math.PI * 2);
    g.stroke();
  }
  g.font = `600 ${Math.round((ro - ri) * sc * 0.5)}px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.save();
    g.rotate(-a);
    // 刻度
    g.fillRect(-1.5, -(ro - 0.035) * sc, 3, 9);
    g.rotate(-STEP / 2);
    g.fillText(GLYPHS[i][(k + GLYPH_OFFSET[i]) % 12], 0, -mid);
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
  const pts: [number, number][] = [];
  for (let i = 0; i < 260; i++) {
    const x = (rnd() - 0.5) * 3.8;
    const y = (rnd() - 0.5) * 2.8;
    if (Math.hypot(x, y) < 1.34) continue;
    pts.push([x, y]);
    g.beginPath();
    g.arc(x * sc, y * sc, 1.5 + rnd() * 3.5, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 1.5;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    if (Math.hypot(ax - bx, ay - by) < 0.42 && rnd() < 0.8) {
      g.beginPath();
      g.moveTo(ax * sc, ay * sc);
      g.lineTo(bx * sc, by * sc);
      g.stroke();
    }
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
 * 天盘（顶面）：四象归位后三环解锁。举镜转环，把散落的星线拼回北斗；
 * 再把合好的玉璧放进天心——终章。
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
  const { full, fixed } = hiddenCanvases();
  const fullTex = canvasTex(full);
  const fixedPlane = new THREE.Mesh(new THREE.PlaneGeometry(S * 2, S * 2), ctx.lens.glowMat(canvasTex(fixed)));
  fixedPlane.position.z = 0.13;
  face.add(fixedPlane);
  ctx.lens.add(fixedPlane);

  const steps = state.get<number[]>('ring_steps', [...START]);
  let free = false;
  let aligned = state.has('rings_top');
  const rings: { tilt: THREE.Group; g: THREE.Group }[] = [];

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
    const gl = inlay(glyphCanvas(i), 1, 1);
    gl.geometry.dispose();
    gl.geometry = new THREE.RingGeometry(ri + 0.01, ro - 0.01, 96);
    gl.position.z = 0.098;
    g.add(gl);
    // 隐图：UV 直接取自位置，三环共用一张整图
    const hg = new THREE.RingGeometry(ri, ro, 96);
    const hp = hg.attributes.position;
    const hu = hg.attributes.uv;
    for (let k = 0; k < hp.count; k++) hu.setXY(k, hp.getX(k) / (2 * S) + 0.5, hp.getY(k) / (2 * S) + 0.5);
    const hid = new THREE.Mesh(hg, ctx.lens.glowMat(fullTex));
    hid.position.z = 0.13;
    g.add(hid);
    ctx.lens.add(hid);
    g.rotation.z = steps[i] * STEP;
    rings.push({ tilt, g });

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
        hud.say(`四象未明（${seals.count()}/4），天盘被四角的铜扣锁着，纹丝不动。`, 4.5);
      }
    };
    let revision = 0;
    const settle = (to: number) => {
      const rev = ++revision;
      steps[i] = ((to % 12) + 12) % 12;
      const from = g.rotation.z;
      const delta = wrapPi(to * STEP - from);
      void tween(.17, k => {
        if (revision === rev) g.rotation.z = from + delta * k;
      }, ease.out).then(() => {
        if (revision !== rev || aligned) return;
        g.rotation.z = steps[i] * STEP;
        sfx.click();
        state.set('ring_steps', [...steps]);
        if (steps.every(s => s === 0)) void align();
      });
    };
    input.add(g, {
      views: ['top'],
      cursor: 'grab',
      enabled: () => !aligned,
      onDragStart: (c) => {
        last = angleAround(c.ray, g, AX, REF) ?? 0;
        acc = g.rotation.z;
        dragged = false;
      },
      onDrag: (c) => {
        if (!free) return;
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
        if (dragged) settle(c.cancelled ? steps[i] : Math.round(acc / STEP));
      },
      // 天盘上点环进入近观。近观可沿圆弧拖，也可逐格点转。
      onClick: () => {
        if (!free) return;
        if (ctx.rig.current.id === 'top') return void ctx.rig.go('rings');
        settle(steps[i] - 1);
      },
    });
  });

  let toldRings = false;
  ctx.rig.onChange.push(v => {
    if (v.id !== 'rings' || toldRings || aligned || !free) return;
    toldRings = true;
    hud.say('点环转一格，也能沿环拖动。盘心与盘外的星迹不随环转。', 6);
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
    hud.say(follow ? '四象归位。天盘四角的铜扣退开了——三环可以转动。' : '四象归位。匣顶「咔」的一声：天盘四角的铜扣退开了，三环可以转动。', 6);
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
  // 三枚卡榫：星象对正之前，玉璧放不进去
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
  const setPins = (k: number) => {
    pins.forEach((p) => p.position.set(Math.cos(p.userData.a) * (0.29 + 0.07 * k), Math.sin(p.userData.a) * (0.29 + 0.07 * k), 0.1 - 0.02 * k));
    glowMat.emissiveIntensity = 1.3 * k;
  };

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

  const align = async (instant = false) => {
    aligned = true;
    rings.forEach((r) => (r.g.rotation.z = 0));
    if (instant) {
      setPins(1);
      return;
    }
    state.set('rings_top');
    input.locked = true;
    sfx.solve();
    await wait(0.5);
    sfx.latch();
    await tween(1.2, setPins, ease.inOut);
    input.locked = false;
    hud.say('星线连成了北斗，斗口直指天心——天心的卡榫松开了。', 6);
  };

  input.add(seat, {
    views: ['top'],
    enabled: () => !state.has('finale'),
    onClick: () => {
      if (!ctx.inv.has('jade')) {
        sfx.deny();
        hud.say(aligned ? '天心空着一圈环形的凹槽，像在等一件圆而有孔的东西。' : '天心有一圈环形凹槽，被三枚卡榫卡着。');
        return;
      }
      if (ctx.inv.held !== 'jade') {
        ctx.inv.use('jade');
        return;
      }
      if (!aligned) {
        sfx.deny();
        // 只说该往哪儿看，不说哪一环对了、还差几环（那样答案就试得出来了）
        hud.say(
          !free
            ? '玉璧放不进去——天心的卡榫还锁着。四象未明，天盘还转不动。'
            : ctx.lensOn
              ? '玉璧放不进去——天心的卡榫还锁着。星象未正：镜下星旁标着小字，凑近细看。'
              : '玉璧放不进去——天心的卡榫还锁着。星象未正：举起透光镜，看看三环上藏着什么。',
          6,
        );
        return;
      }
      ctx.inv.use('jade');
      void finale();
    },
  });

  addSubView(ctx, 'rings', 'top', [0, 0, 0], 4.3, { pitch: 1.36, zone: [0, 0, 2.6, 2.6], label: '三环', pitchMin: 0.95, pitchMax: 1.5 });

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
    await tween(0.5, (k) => (jade.position.z = 0.5 - 0.4 * k), ease.in);
    sfx.bell(293.66, 0.3, 0, 5);
    await tween(1.6, (k) => pose(0, k * 0.4));
    void ctx.rig.go('finale', 5);
    sfx.rumble(5);
    ctx.rig.shake = 0.035;
    void tween(6, (k) => room.setNight(k), ease.inOut);
    await tween(5, (k) => {
      pose(k, 0.4 + 0.6 * k);
      ctx.rig.shake = 0.035 * (1 - k);
    }, ease.inOut);
    ctx.rig.shake = 0;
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
  if (state.has('finale')) void finale(true);
}
