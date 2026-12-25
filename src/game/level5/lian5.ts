import * as THREE from 'three';
import { Pile, place, plate, ruyi, shell, slab, wrap, type Level, type P3 } from './craft5';
import { onFace, type Lac } from './lac5';
import { PATCH, type Face } from './paint5';
import { BAR, D, DRAWER, FOOT, GATE, R, RACK, SIDE, STAND, STRUT, TILT, TOP, TRAY, W, WALL, footAt, type V3 } from './size5';

/**
 * 奁身：不会动的那些。黑漆描金的四壁、线脚、壶门座脚、铜包角、铜合页，朱漆的里子和浅盘。
 * 会动的各在各的模块里：盖 gai5、门 men5、抽屉 ti5、两块侧板 ce5、镜架 jia5、矮圆座 zuo5。
 */

/** 一片描金的面，w × h，当中在原点，朝 +z。画按整幅贴上去（flip 左右翻） */
export function face(name: Face, w: number, h: number, o: { flip?: boolean; seg?: number } = {}): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, o.seg ?? 1, 1);
  const f = PATCH[name];
  return onFace(g, name, (i, p) => [((o.flip ? -p.getX(i) : p.getX(i)) / w + 0.5) * f.w, (p.getY(i) / h + 0.5) * f.h]);
}
export const Y90 = Math.PI / 2;

/** 奁身外廓的一层 */
export const level = (y: number, out = 0): Level => ({ w: W + out * 2, d: D + out * 2, r: R + out, y });

/** 壶门：两脚之间往上让出来的那道花边。l 长、h 高 */
function apron(l: number, h: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = l / 2;
  s.moveTo(-x, h);
  s.lineTo(-x, 0);
  s.lineTo(-x + 0.2, 0);
  const half = (d: 1 | -1) => {
    const X = (v: number) => -d * v;
    const pts: [number, number][][] = [
      [[x - 0.24, 0.02], [x - 0.22, 0.1], [x - 0.34, 0.12]],
      [[x - 0.46, 0.13], [x - 0.5, 0.07], [x - 0.6, 0.09]],
      [[x - 0.74, 0.12], [x - 0.8, 0.19], [x - 1.0, 0.185]],
    ];
    return { X, pts };
  };
  const L = half(1);
  for (const [a, b, c] of L.pts) s.bezierCurveTo(L.X(a[0]), a[1], L.X(b[0]), b[1], L.X(c[0]), c[1]);
  // 当中一个尖
  s.lineTo(-0.16, 0.185);
  s.quadraticCurveTo(-0.05, 0.185, 0, 0.125);
  s.quadraticCurveTo(0.05, 0.185, 0.16, 0.185);
  const P = half(-1);
  s.lineTo(P.X(x - 1.0), 0.185);
  s.bezierCurveTo(P.X(x - 0.8), 0.19, P.X(x - 0.74), 0.12, P.X(x - 0.6), 0.09);
  s.bezierCurveTo(P.X(x - 0.5), 0.07, P.X(x - 0.46), 0.13, P.X(x - 0.34), 0.12);
  s.bezierCurveTo(P.X(x - 0.22), 0.1, P.X(x - 0.24), 0.02, P.X(x - 0.2), 0);
  s.lineTo(x, 0);
  s.lineTo(x, h);
  s.closePath();
  return s;
}

/** 四只角各在哪儿、朝哪边（弧度，绕 y） */
export const CORNERS: [number, number, number][] = [
  [W / 2 - R, D / 2 - R, Math.PI / 4],
  [W / 2 - R, -D / 2 + R, (Math.PI * 3) / 4],
  [-W / 2 + R, -D / 2 + R, (-Math.PI * 3) / 4],
  [-W / 2 + R, D / 2 - R, -Math.PI / 4],
];

export function buildLian(lac: Lac): { root: THREE.Group } {
  const { black, red, gild, bronze, dark, gold } = lac;
  const root = new THREE.Group();
  root.name = '奁';
  const p = new Pile();

  // ---- 座脚：四只角圆着下来，当中壶门；上头一道覆肩
  p.add(black, shell([level(0, 0.05), level(FOOT, 0.05)], { only: [1, 3, 5, 7] }));
  const ap = 0.06;
  for (const [l, z, yaw] of [[W - R * 2, D / 2, 0], [W - R * 2, D / 2, Math.PI], [D - R * 2, W / 2, Y90], [D - R * 2, W / 2, -Y90]] as const) {
    const g = plate(apron(l + 0.02, FOOT), ap, { bevel: 0.01 });
    g.translate(0, 0, z + 0.05 - ap);
    p.add(black, g, place([0, 0, 0], [0, yaw, 0]));
  }
  p.add(black, shell([level(FOOT - 0.02, 0.05), level(FOOT, 0.085), level(FOOT + 0.035, 0.085), level(FOOT + 0.075, 0.03), level(FOOT + 0.1, 0.022), level(FOOT + 0.1, 0)], { worn: (r) => (r === 1 ? 1 : 0) }));
  p.add(gold, shell([level(FOOT + 0.078, 0.03), level(FOOT + 0.084, 0.036), level(FOOT + 0.092, 0.036), level(FOOT + 0.098, 0.028)], { soft: true }));

  // ---- 四壁
  const y0 = FOOT + 0.1;
  const y1 = TOP - 0.1;
  const H = y1 - y0;
  const cy = (y0 + y1) / 2;
  // 四只圆角：描金的角柱
  p.add(gild, onFaceShell());
  function onFaceShell(): THREE.BufferGeometry {
    const f = PATCH.post;
    const g = shell([level(y0), level(y1)], { only: [1, 3, 5, 7], uv: ({ s, t }) => [f.w * s, f.h * t] });
    const uv = g.attributes.uv as THREE.BufferAttribute;
    return onFace(g, 'post', (i) => [uv.getX(i), uv.getY(i)]);
  }
  // 后壁
  p.block(black, [W - R * 2, H, WALL], [0, cy, -D / 2 + WALL / 2 + 0.003], { c: 0.002 });
  p.add(gild, face('back', W - R * 2, H), place([0, cy, -D / 2], [0, Math.PI, 0]));
  // 前壁：上枋、两边的立梃、下槛
  const GH = GATE.y1 - GATE.y0;
  p.block(black, [W - R * 2, y1 - GATE.y1, WALL], [0, (y1 + GATE.y1) / 2, D / 2 - WALL / 2 - 0.002], { c: 0.01 });
  p.add(gild, face('rail', GATE.x * 2, y1 - GATE.y1 - 0.02), place([0, (y1 + GATE.y1) / 2 + 0.005, D / 2]));
  p.block(black, [W - R * 2, GATE.y0 - y0, WALL], [0, (y0 + GATE.y0) / 2, D / 2 - WALL / 2], { c: 0.01 });
  for (const s of [-1, 1]) p.block(black, [W / 2 - R - GATE.x + 0.04, GH + 0.02, WALL], [s * (GATE.x + (W / 2 - R - GATE.x) / 2 + 0.005), GATE.y0 + GH / 2, D / 2 - WALL / 2], { c: 0.008 });
  // 左右两壁
  const sh = SIDE.y1 - SIDE.y0;
  for (const s of [-1, 1]) {
    p.block(black, [WALL, y1 - SIDE.y1, D - R * 2], [s * (W / 2 - WALL / 2 - 0.002), (y1 + SIDE.y1) / 2, 0], { c: 0.01 });
    p.add(gild, face('sill', SIDE.z * 2 + 0.02, y1 - SIDE.y1 - 0.03), place([s * (W / 2), (y1 + SIDE.y1) / 2 + 0.005, 0], [0, s * Y90, 0]));
    p.block(black, [WALL, SIDE.y0 - y0, D - R * 2], [s * (W / 2 - WALL / 2), (y0 + SIDE.y0) / 2, 0], { c: 0.01 });
    for (const q of [-1, 1]) p.block(black, [WALL, sh + 0.02, D / 2 - R - SIDE.z + 0.04], [s * (W / 2 - WALL / 2), SIDE.y0 + sh / 2, q * (SIDE.z + (D / 2 - R - SIDE.z) / 2 + 0.005)], { c: 0.008 });
    // 板后头的浅格：朱漆，一层搁板
    const x0 = SIDE.x - SIDE.deep;
    const mid = s * (SIDE.x - SIDE.deep / 2 - 0.05);
    p.block(red, [0.04, sh + 0.08, SIDE.z * 2 + 0.08], [s * (x0 - 0.02), SIDE.y0 + sh / 2, 0]);
    for (const y of [SIDE.y0 - 0.02, SIDE.y1 + 0.02]) p.block(red, [SIDE.deep, 0.04, SIDE.z * 2 + 0.08], [mid, y, 0]);
    for (const q of [-1, 1]) p.block(red, [SIDE.deep, sh, 0.04], [mid, SIDE.y0 + sh / 2, q * (SIDE.z + 0.02)]);
    p.block(red, [SIDE.deep - 0.14, 0.045, SIDE.z * 2], [s * (x0 + (SIDE.deep - 0.14) / 2), SIDE.y0 + 0.62, 0], { c: 0.01 });
    p.block(gold, [0.008, 0.014, SIDE.z * 2], [s * (x0 + SIDE.deep - 0.137), SIDE.y0 + 0.62, 0], { c: 0.002 });
    // 下沿的合页筒：三截
    for (const z of [-0.78, 0, 0.78]) {
      p.rod(bronze, 0.032, 0.3, [s * (SIDE.x + 0.006), SIDE.y0 - 0.006, z], 'z', 12);
      p.nail(gold, 0.02, [s * (SIDE.x + 0.006), SIDE.y0 - 0.006, z + 0.15], 'z');
    }
  }

  // ---- 上口：一道覆莲线脚，口沿描金
  p.add(black, shell([level(y1, 0), level(y1, 0.018), level(y1 + 0.03, 0.03), level(y1 + 0.055, 0.045), level(TOP - 0.012, 0.045), level(TOP, 0.034), { w: W - WALL * 2 + 0.05, d: D - WALL * 2 + 0.05, r: R - WALL + 0.025, y: TOP }], { worn: (r) => (r === 4 ? 1 : 0) }));
  p.add(gold, shell([level(y1 + 0.002, 0.019), level(y1 + 0.008, 0.027), level(y1 + 0.017, 0.027), level(y1 + 0.023, 0.021)], { soft: true }));
  const inner = (y: number, k = 0): Level => ({ w: W - WALL * 2 + k * 2, d: D - WALL * 2 + k * 2, r: R - WALL + k, y });
  p.add(gold, shell([inner(TOP, 0.025), inner(TOP + 0.003, 0.012), inner(TOP - 0.004, 0)], { soft: true }));

  // ---- 浅盘：朱漆，四壁、底，两边隔开放妆具的窄格
  p.add(red, shell([inner(TRAY, -0.008), inner(TOP - 0.004, -0.008)], { inside: true, n: 8 }));
  p.add(red, slab(inner(TRAY)));
  for (const s of [-1, 1]) {
    p.block(red, [0.05, 0.2, D - WALL * 2 - 0.02], [s * 1.18, TRAY + 0.1, 0], { c: 0.012 });
    p.block(gold, [0.012, 0.008, D - WALL * 2 - 0.05], [s * 1.18, TRAY + 0.202, 0], { c: 0.002 });
  }
  // 镜架的轴座：两只铜耳
  for (const s of [-1, 1]) {
    p.block(bronze, [0.05, RACK.y - TRAY + 0.03, 0.11], [s * (RACK.w / 2 + 0.05), (TRAY + RACK.y) / 2, RACK.z], { c: 0.012 });
    p.rod(gold, 0.028, 0.075, [s * (RACK.w / 2 + 0.05), RACK.y, RACK.z], 'x', 16);
    p.block(bronze, [0.09, 0.016, 0.22], [s * (RACK.w / 2 + 0.05), TRAY + 0.008, RACK.z], { c: 0.005 });
    // 撑杆脚的齿条：一条铜，一排细齿，从立得最高一直排到放平
    const [a, b] = [footAt(STAND) + 0.12, footAt(TILT[TILT.length - 1]) - 0.05];
    p.block(bronze, [0.11, 0.035, a - b], [s * STRUT.x, TRAY + 0.018, (a + b) / 2], { c: 0.008 });
    const n = Math.floor((a - b - 0.06) / 0.042);
    for (let i = 0; i <= n; i++) p.block(bronze, [0.105, 0.036, 0.022], [s * STRUT.x, TRAY + 0.05, b + 0.03 + i * 0.042], { c: 0.004, shape: (v) => { v.z += v.y * 0.6; } });
    for (const z of [a - 0.03, b + 0.02]) p.nail(gold, 0.012, [s * STRUT.x, TRAY + 0.035, z], 'y');
  }
  // 圆玉的窝：一圈软垫
  p.turned(red, [[0.36, 0], [0.36, 0.03], [0.345, 0.045], [0.3, 0.045], [0.285, 0.02], [0, 0.012]], [0, TRAY + 0.001, 1.08], 'y', 40);
  p.hoop(gold, 0.324, 0.006, [0, TRAY + 0.047, 1.08], 'y', 40, 6);

  // ---- 门洞里：朱漆的橱，抽屉之间的搁板
  const back = DRAWER.back - 0.04;
  const deep = D / 2 - WALL - back;
  const cz = (D / 2 - WALL + back) / 2;
  for (const s of [-1, 1]) p.block(red, [0.05, GH + 0.2, deep], [s * (GATE.x + 0.028), GATE.y0 + GH / 2 - 0.03, cz]);
  p.block(red, [GATE.x * 2 + 0.06, 0.05, deep], [0, GATE.y1 + 0.028, cz]);
  p.block(red, [GATE.x * 2 + 0.06, 0.04, deep - 0.2], [0, GATE.y0 + 0.02, cz - 0.1]);
  p.block(dark, [GATE.x * 2 + 0.06, 0.04, 0.24], [0, GATE.y0 - 0.12, D / 2 - WALL - 0.12]);
  p.block(red, [GATE.x * 2 + 0.06, GH + 0.1, 0.04], [0, GATE.y0 + GH / 2, back]);
  for (const y of [1.385, 0.935]) {
    p.block(red, [DRAWER.w + 0.06, 0.04, deep - 0.28], [0, y, cz - 0.14], { c: 0.006 });
    p.block(gold, [DRAWER.w + 0.06, 0.012, 0.008], [0, y, cz - 0.14 + (deep - 0.28) / 2 + 0.002], { c: 0.002 });
  }
  // 抽屉两边的立档；左边那条开着竖槽，挡条在里头上下
  p.block(red, [0.2, GH, 0.09], [GATE.x - 0.13, GATE.y0 + GH / 2, 1.22], { c: 0.008 });
  p.block(red, [0.2, GH, 0.05], [-GATE.x + 0.13, GATE.y0 + GH / 2, 1.2], { c: 0.008 });
  for (const x of [BAR.x - 0.06, BAR.x + 0.06]) p.block(bronze, [0.022, GH - 0.08, 0.05], [x, GATE.y0 + GH / 2 + 0.03, BAR.z - 0.035], { c: 0.005 });
  for (const y of [GATE.y0 + 0.32, GATE.y1 - 0.14]) {
    p.block(bronze, [0.17, 0.035, 0.018], [BAR.x, y, BAR.z + 0.045], { c: 0.005 });
    for (const x of [-1, 1]) p.nail(gold, 0.011, [BAR.x + x * 0.065, y, BAR.z + 0.054], 'z');
  }

  // ---- 铜包角：上下八片如意头，绕着圆角
  const cap = (h: number, flip: boolean) => {
    const g = plate(ruyi(0.52, h, 0.82), 0.02, { bevel: 0.006, seg: 8 });
    if (flip) g.rotateZ(Math.PI);
    return wrap(g, R + 0.002);
  };
  for (const [x, z, a] of CORNERS) {
    p.add(bronze, cap(0.36, false), place([x, y0 + 0.002, z], [0, a, 0]));
    p.add(bronze, cap(0.36, true), place([x, y1 - 0.002, z], [0, a, 0]));
    for (const [y, q] of [[y0 + 0.09, 0.33], [y1 - 0.09, 0.33], [y0 + 0.23, 0], [y1 - 0.23, 0]] as const)
      for (const s of q ? [-1, 1] : [0]) {
        const b = a + s * q;
        p.ball(gold, 0.014, [x + Math.sin(b) * (R + 0.02), y, z + Math.cos(b) * (R + 0.02)]);
      }
    // 脚上套的铜靴
    p.add(bronze, wrap(plate(ruyi(0.56, 0.26, 0.9), 0.018, { bevel: 0.005, seg: 8 }), R + 0.052), place([x, 0.004, z], [0, a, 0]));
  }
  p.build(root);
  return { root };
}

/** 云头铜活页：一片贴在面上的如意头，根上一截筒。朝 +z，从 (0,0) 往 +x 长 */
export function hingeLeaf(p: Pile, mat: { bronze: THREE.Material; gold: THREE.Material }, at: P3 | V3, rot: P3, w = 0.34, h = 0.3): void {
  const g = plate(ruyi(h, w, 0.62), 0.018, { bevel: 0.005 });
  const m = place(at as P3, rot);
  p.add(mat.bronze, g, m.clone().multiply(place([0, 0, 0], [0, 0, -Math.PI / 2])));
  for (const [x, y] of [[0.055, 0.055], [0.055, -0.055], [w * 0.52, 0.085], [w * 0.52, -0.085], [w * 0.8, 0]]) p.add(mat.gold, new THREE.SphereGeometry(0.012, 8, 5), m.clone().multiply(place([x, y, 0.018], [0, 0, 0], [1, 1, 0.6])));
}
