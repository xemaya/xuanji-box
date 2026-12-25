import * as THREE from 'three';
import { LID, YTOP, type Ctx } from '../ctx';
import { canvasTex, variant, type Mats } from '../mats';
import { bent, Pile, place, plate, ruyi, sheet, type P3 } from '../level5/craft5';
import { buildNiao } from '../level5/parts5';
import { GEAR_T, makeGear } from '../level4/gears4';
import { mesh, type Mid, pitch, TEETH } from '../level4/logic';
import { facePlate, HX, HZ, PLATE_W, rect, round, YM, type Base8, type Side } from './base8';
import { GEAR_TURNS } from './logic';

/** 匣底会动的东西：东面的铜爪、正面左边的齿轮和滑板、当中的盖子、右边的小音筒，西面的月盘，北面的铜莲，匣顶的镜托 */

const TAU = Math.PI * 2;

// =====================================================================
//  一只能收能放的盖子（光圈）：一圈铜叶子绕着边上的轴转进来，把圆口遮住
// =====================================================================
export interface Iris {
  root: THREE.Group;
  /** 0 = 遮严，1 = 全开（叶子都收到圈后头） */
  set(k: number): void;
}
export function iris(R: number, n: number, mat: THREE.Material, edge: THREE.Material): Iris {
  const root = new THREE.Group();
  const [ri, ro] = [R + 0.012, R * 1.6];
  const rp = (ri + ro) / 2;
  const [a0, a1] = [-0.12, 1.95];
  const s = new THREE.Shape();
  s.absarc(-rp, 0, ro, a0, a1, false);
  s.absarc(-rp, 0, ri, a1, a0, true);
  s.closePath();
  const p = new Pile();
  p.add(mat, plate(s, 0.006, { bevel: 0.0015, seg: 28 }));
  // 叶子里侧一道金线，合着的时候看得出一瓣一瓣
  const pts: P3[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = a0 + ((a1 - a0) * i) / 14;
    pts.push([-rp + Math.cos(a) * (ri + 0.012), Math.sin(a) * (ri + 0.012), 0.0075]);
  }
  p.add(edge, bent(pts, 0.0032, 24, 5));
  const tmp = new THREE.Group();
  const parts = p.build(tmp).map((m) => {
    const im = new THREE.InstancedMesh(m.geometry, m.material, n);
    im.receiveShadow = true;
    root.add(im);
    return im;
  });
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const at = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const SHUT = 0.92;
  return {
    root,
    set(k) {
      root.visible = k < 0.999;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        at.set(Math.cos(a) * rp, Math.sin(a) * rp, i * 0.0026);
        q.setFromEuler(e.set(0, 0, a + SHUT * (1 - k)));
        m4.compose(at, q, one);
        for (const im of parts) im.setMatrixAt(i, m4);
      }
      for (const im of parts) im.instanceMatrix.needsUpdate = true;
    },
  };
}

export interface Works8 {
  /** 东：六只铜爪 0 张着 … 1 抱住 */
  claws(k: number): void;
  /** 正面左：玩家那只齿轮转了几圈（顺着钟表为正，−GEAR_TURNS … GEAR_TURNS）。往哪边转，滑板就往哪边让 */
  gears(turns: number): void;
  /** 眼下能抓着转的三只：轴在哪儿、多大、它自己转一圈玩家那只跟着转几圈 */
  cogs(): readonly { at: THREE.Object3D; r: number; per: number }[];
  /** 玩家手里那只是小的还是大的：换上配得上它的一套邻轮 */
  spare(g: Mid): void;
  /** 正面当中的盖子 0 遮严 … 1 全开 */
  cover(k: number): void;
  /** 护心镜四周的四根铜栓 0 缩着 … 1 顶住 */
  bolts(k: number): void;
  /** 正面右边的小音筒转了多少 */
  drum(a: number): void;
  /** 西：盘子的角度（度，0 = 缺口正在顶上的小窗里） */
  dial(deg: number): void;
  /** 满月在小窗里亮了几成 */
  moonlit(k: number): void;
  /** 银线：从西面的小窗绕过墙角，亮到正面当中 */
  thread(k: number): void;
  /** 北：铜莲 0 合着 … 1 张开 */
  lotus(k: number): void;
  /** 匣顶：天心 0 合着 … 1 张开；镜托 0 缩在里头 … 1 升到头；三只托爪 0 拢着 … 1 张开 */
  heart(k: number): void;
  rise(k: number): void;
  arms(k: number): void;
  /** 镜托里那节细杆升出来几成 */
  reach(k: number): void;
  /** 环上三只小把弹出来几成 */
  knobs(k: number): void;
  /** 环、镜子一起转过多少（弧度，从上往下看逆着钟表为正） */
  turn(a: number): void;
  cradle: THREE.Group;
  /** 各件信物装上去以后挂在哪 */
  mount: Record<'zhu8' | 'chi8' | 'yue8' | 'niao8' | 'ding8' | 'jing8' | 'lens', THREE.Group>;
  /** 会转的三件的轴（转的手势绕着它） */
  axle: { gear: THREE.Group; dial: THREE.Group; lock: THREE.Group };
  holder: THREE.Group;
}

/** 第四关剩下的那只齿轮，装在这儿节圆半径多大 */
export const SPARE_R: Readonly<Record<Mid, number>> = { xiao4: 0.13, da4: 0.265 };
/** 轴比齿轮的圆孔细一线（齿轮原尺寸） */
const ROD = 0.031;

/** 一只鸟的影子：把玉鸟从侧面压扁，画成一张图 */
function birdShade(m: Mats, w: number, h: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const bird = buildNiao(m);
  bird.updateMatrixWorld(true);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const parts: { mesh: THREE.Mesh; z: number }[] = [];
  bird.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) parts.push({ mesh, z: new THREE.Box3().setFromObject(mesh).max.z });
  });
  parts.sort((a, b) => a.z - b.z);
  const draw = (grow: number, fill: string, some = parts) => {
    g.fillStyle = g.strokeStyle = fill;
    g.lineWidth = grow;
    g.lineJoin = 'round';
    some.forEach(({ mesh }) => {
      const p = mesh.geometry.attributes.position;
      const ix = mesh.geometry.index;
      const n = ix ? ix.count : p.count;
      for (let i = 0; i < n; i += 3) {
        g.beginPath();
        v.forEach((q, j) => {
          q.fromBufferAttribute(p, ix ? ix.getX(i + j) : i + j).applyMatrix4(mesh.matrixWorld);
          g[j ? 'lineTo' : 'moveTo'](256 + (q.x / w) * 512, 256 - ((q.y - 0.18) / h) * 512);
        });
        g.closePath();
        g.fill();
        g.stroke();
      }
    });
  };
  draw(20, 'rgba(226,170,84,1)');
  draw(9, 'rgba(16,10,7,1)');
  // 里头再刻一层细线：翅、尾羽、眼、喙，光一圈轮廓认不出是鸟
  for (const p of parts) {
    draw(5, 'rgba(196,140,66,1)', [p]);
    draw(0.6, 'rgba(16,10,7,1)', [p]);
  }
  // 头抹干净，点一只眼；身上两道翅
  g.fillStyle = 'rgba(16,10,7,1)';
  g.beginPath();
  g.arc(342, 168, 37, 0, TAU);
  g.fill();
  g.fillStyle = g.strokeStyle = 'rgba(226,170,84,1)';
  g.beginPath();
  g.arc(364, 163, 6, 0, TAU);
  g.fill();
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(338, 232);
  g.bezierCurveTo(300, 296, 210, 300, 120, 283);
  g.moveTo(296, 248);
  g.bezierCurveTo(262, 276, 214, 282, 160, 276);
  g.stroke();
  return canvasTex(c);
}

/** 月盘的盘面：夜空底子、一圈金线，八处月相，最底下那处是个缺口（满月画片插在那儿） */
export const DIAL_R = 0.42;
export const MOON_AT = 0.275;
function dialCanvas(emit: boolean): HTMLCanvasElement {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const u = N / 2 / DIAL_R;
  g.translate(N / 2, N / 2);
  g.fillStyle = emit ? '#000' : '#0d1424';
  g.fillRect(-N / 2, -N / 2, N, N);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (!emit) {
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${90 + rnd() * 60},${100 + rnd() * 50},${130 + rnd() * 60},${0.02 + rnd() * 0.05})`;
      const r = (0.01 + rnd() * 0.05) * u;
      g.beginPath();
      g.arc((rnd() - 0.5) * N, (rnd() - 0.5) * N, r, 0, TAU);
      g.fill();
    }
  }
  const gold = emit ? '#5a3a12' : '#d9a24c';
  g.strokeStyle = gold;
  for (const [r, w] of [[0.405, 5], [0.392, 2], [0.158, 4], [0.147, 2]]) {
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, r * u, 0, TAU);
    g.stroke();
  }
  // 云头一圈
  g.lineWidth = 3;
  for (let i = 0; i < 24; i++) {
    g.save();
    g.rotate((i / 24) * TAU);
    g.beginPath();
    g.arc(0, -0.378 * u, 0.016 * u, Math.PI, TAU);
    g.stroke();
    g.restore();
  }
  for (let i = 0; i < 70; i++) {
    const [a, r] = [rnd() * TAU, 0.17 + rnd() * 0.19];
    g.fillStyle = emit ? 'rgba(120,130,150,0.9)' : '#e9e2c8';
    g.beginPath();
    g.arc(Math.cos(a) * r * u, Math.sin(a) * r * u, 1.6 + rnd() * 2, 0, TAU);
    g.fill();
  }
  // 月相：正对缺口的那一处是黑的，两边渐渐圆起来
  for (let i = 1; i < 8; i++) {
    // i = 0 是缺口（画布正上方，装的时候盘子转了半圈）
    const a = (i / 8) * TAU;
    const full = Math.abs(i - 4) / 4; // 0 黑 … 1 圆
    const [x, y, r] = [Math.sin(a) * MOON_AT * u, -Math.cos(a) * MOON_AT * u, 0.074 * u];
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = emit ? '#04060a' : '#070b16';
    g.beginPath();
    g.arc(0, 0, r * 1.16, 0, TAU);
    g.fill();
    g.strokeStyle = gold;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = emit ? '#8d8a78' : '#efe6c8';
    if (full > 0.01) {
      const side = i < 4 ? 1 : -1;
      g.beginPath();
      g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, side < 0);
      const b = 2 * full - 1;
      g.ellipse(0, 0, Math.abs(b) * r, r, 0, Math.PI / 2, -Math.PI / 2, (side > 0) === b < 0 ? true : false);
      g.fill();
    }
    g.restore();
  }
  // 当中一朵八瓣的花
  g.strokeStyle = gold;
  g.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate((i / 8) * TAU);
    g.beginPath();
    g.ellipse(0, -0.075 * u, 0.026 * u, 0.055 * u, 0, 0, TAU);
    g.stroke();
    g.restore();
  }
  return c;
}

export function buildWorks8(ctx: Ctx, base: Base8): Works8 {
  const M = ctx.mats;
  const { faces, jin } = base;
  const dark = M.bronzeDark;
  const silver = variant(M.bronze, { color: new THREE.Color(1.15, 1.2, 1.3), roughness: 0.42 });
  silver.userData.grain = M.bronze.userData.grain;
  const mount = {} as Works8['mount'];
  const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  /** 圆口外头的一道铜圈，嵌两道金线 */
  const bezel = (p: Pile, x: number, y: number, r: number, w = 0.06, t = 0.05) => {
    p.turned(M.bronze, [[r - 0.012, -0.05], [r - 0.012, t * 0.5], [r + w * 0.25, t], [r + w * 0.75, t], [r + w, t * 0.35], [r + w + 0.01, 0]], [x, y, 0], 'z', 64);
    p.hoop(M.gold, r + w * 0.5, 0.0065, [x, y, t], 'z', 64, 6);
    p.hoop(M.gold, r + w + 0.012, 0.006, [x, y, 0.004], 'z', 64, 6);
  };

  // =====================================================================
  //  东：小圆窝，六只铜爪，外头一圈火焰
  // =====================================================================
  const e = faces.e;
  e.add(facePlate('e', [round(0, YM, 0.2)], jin, 1));
  const p = new Pile();
  bezel(p, 0, YM, 0.2, 0.05, 0.04);
  p.turned(dark, [[0.0, -0.09], [0.08, -0.085], [0.15, -0.06], [0.2, -0.01], [0.2, 0.0]], [0, YM, 0], 'z', 40);
  p.hoop(M.gold, 0.11, 0.005, [0, YM, -0.072], 'z', 40, 6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const s = i % 2 ? 0.8 : 1;
    p.add(i % 2 ? M.bronze : M.gold, plate(ruyi(0.105 * s, 0.17 * s, 0.3), 0.014, { bevel: 0.004 }), place([-Math.sin(a) * 0.272, YM + Math.cos(a) * 0.272, 0.006], [0, 0, a]));
  }
  p.hoop(M.gold, 0.47, 0.008, [0, YM, 0.004], 'z', 72, 6);
  for (let i = 0; i < 24; i++) p.nail(M.gold, 0.013, [Math.cos((i / 24) * TAU) * 0.47, YM + Math.sin((i / 24) * TAU) * 0.47, 0.002]);
  p.build(e);
  const clawGeo = (() => {
    const q = new Pile();
    q.add(M.gold, bent([[0, 0, 0], [0, 0.03, 0.07], [0, 0.015, 0.14], [0, -0.05, 0.185]], 0.013, 14, 7));
    q.ball(M.gold, 0.017, [0, -0.055, 0.186]);
    q.ball(M.gold, 0.022, [0, 0, 0]);
    return q.build(new THREE.Group())[0].geometry;
  })();
  const clawMesh = new THREE.InstancedMesh(clawGeo, M.gold, 6);
  clawMesh.castShadow = clawMesh.receiveShadow = true;
  e.add(clawMesh);
  const m4 = new THREE.Matrix4();
  const m5 = new THREE.Matrix4();
  const claws = (k: number) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      m4.makeRotationZ(a).setPosition(-Math.sin(a) * 0.165, YM + Math.cos(a) * 0.165, -0.02);
      clawMesh.setMatrixAt(i, m4.multiply(m5.makeRotationX(-0.62 * (1 - k) + 0.06)));
    }
    clawMesh.instanceMatrix.needsUpdate = true;
  };
  mount.zhu8 = group(e, 0, YM, 0.05);

  // =====================================================================
  //  正面：左边齿轮、当中大圆座、右边方眼
  // =====================================================================
  const s = faces.s;
  const GX = -1.17;
  const EX = 1.17;
  s.add(facePlate('s', [rect(GX, YM, 1.14, 0.6, 0.29), rect(0.22, 1.432, 2.72, 0.052, 0.02), round(0, YM, 0.37), rect(EX, YM, 0.6, 0.62, 0.05)], jin, 2));
  const f = new Pile();
  // 轮窗、方眼窗的边：金线一圈
  const rim = variant(M.gold, { roughness: 0.6, color: new THREE.Color(0.62, 0.42, 0.18) });
  rim.userData.grain = M.gold.userData.grain;
  const frame = (w: number, h: number, r: number, x: number, t = 0.02) => {
    const out = new THREE.Shape();
    const [a, b] = [w / 2 + t, h / 2 + t];
    const R = r + t;
    out.absarc(a - R, b - R, R, 0, Math.PI / 2, false);
    out.absarc(-a + R, b - R, R, Math.PI / 2, Math.PI, false);
    out.absarc(-a + R, -b + R, R, Math.PI, Math.PI * 1.5, false);
    out.absarc(a - R, -b + R, R, Math.PI * 1.5, TAU, false);
    out.holes.push(rect(0, 0, w, h, r));
    f.add(rim, plate(out, 0.022, { bevel: 0.005, seg: 16 }), place([x, YM, -0.002]));
  };
  frame(1.14, 0.6, 0.29, GX);
  frame(0.6, 0.62, 0.05, EX);
  bezel(f, 0, YM, 0.37, 0.055, 0.05);
  // 轮窗后头的底板、三根轴
  f.block(dark, [1.3, 0.76, 0.04], [GX, YM, -0.27], { c: 0.01 });
  // 方眼窗后头：底板、音筒的两只架子、一排簧片、方眼
  f.block(dark, [0.72, 0.74, 0.04], [EX, YM, -0.36], { c: 0.01 });
  for (const x of [-0.25, 0.25]) f.block(M.bronze, [0.03, 0.2, 0.16], [EX + x, YM + 0.13, -0.25], { c: 0.008 });
  for (let i = 0; i < 9; i++) f.block(M.gold, [0.036, 0.1 + 0.008 * i, 0.012], [EX - 0.176 + i * 0.044, YM - 0.035 + 0.004 * i, -0.17], { c: 0.003 });
  f.block(M.bronze, [0.44, 0.05, 0.05], [EX, YM - 0.09, -0.175], { c: 0.01 });
  const eye = new THREE.Shape();
  eye.moveTo(-0.16, -0.075);
  eye.lineTo(0.16, -0.075);
  eye.lineTo(0.16, 0.075);
  eye.lineTo(-0.16, 0.075);
  eye.closePath();
  eye.holes.push(rect(0, 0, 0.1, 0.1, 0.008));
  f.add(M.gold, plate(eye, 0.05, { bevel: 0.008 }), place([EX, YM - 0.205, -0.17]));
  // 大圆座的窝：两道卡口、一圈回纹
  f.turned(dark, [[0, -0.2], [0.3, -0.2], [0.355, -0.17], [0.372, -0.05]], [0, YM, 0], 'z', 56);
  f.hoop(M.gold, 0.3, 0.007, [0, YM, -0.19], 'z', 56, 6);
  f.hoop(M.gold, 0.1, 0.007, [0, YM, -0.196], 'z', 32, 6);
  for (const d of [-1, 1]) f.block(M.gold, [0.06, 0.1, 0.03], [d * 0.335, YM, -0.12], { c: 0.008 });
  f.build(s);

  // 中间那只由玩家装：当年从指南车上拆下来的，十二齿、三十六齿都可能，孔是圆的。
  // 左右的邻轮各配一套，齿距跟着它走，只露用得上的那一套
  const wheel = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.6, 0.38, 0.17), metalness: 1, roughness: 0.42, vertexColors: true });
  mount.chi8 = group(s, GX, YM, -0.11);
  /** 一套：玩家那只的节圆、邻轮几个齿、推齿条的小轮几个齿 */
  const trains = Object.fromEntries(
    ([['xiao4', 24, 12], ['da4', 18, 19]] as const).map(([mid, n, np]) => {
      const root = group(s, GX, YM, -0.11);
      const n0 = TEETH[mid];
      const u = SPARE_R[mid] / n0; // 一个齿占多少节圆半径
      const far = u * (n0 + n);
      const cog = (teeth: number, x: number, y: number, seed: number) => {
        const h = group(root, x, y, 0);
        const g = makeGear(teeth, wheel, seed, 'round');
        g.scale.setScalar((u * teeth) / pitch(teeth));
        h.add(g);
        const q = new Pile();
        const k = (u * teeth) / pitch(teeth);
        const tip = GEAR_T * 1.08 * k + 0.012;
        q.rod(M.gold, ROD * k, 0.13 + tip, [0, 0, (tip - 0.13) / 2], 'z', 20);
        q.build(h);
        return h;
      };
      const side = [Math.PI, 0].map((phi) => ({ phi, h: cog(n, far * Math.cos(phi), 0, 7 + phi) }));
      // 小轮顶着上头的齿条，又和右边那只咬着
      const top = 0.42;
      const y = top - u * np;
      const reach = u * (n + np);
      const x = far - Math.sqrt(Math.max(0, reach * reach - y * y));
      const at = Math.atan2(y, x - far);
      const pin = cog(np, x, y, 3);
      // 空着的那根圆轴：正好穿过它的孔
      const q = new Pile();
      const r = ROD * (SPARE_R[mid] / pitch(n0));
      const tip = GEAR_T * 1.08 * (SPARE_R[mid] / pitch(n0)) + 0.008;
      q.rod(M.gold, r, 0.13 + tip, [0, 0, (tip - 0.13) / 2], 'z', 28);
      q.turned(M.gold, [[r, tip - 0.002], [r * 0.7, tip + 0.012], [0, tip + 0.012]], [0, 0, 0], 'z', 28);
      q.build(root);
      const turn = (a: number) => {
        for (const { phi, h } of side) h.rotation.z = mesh(n0, a, n, phi);
        pin.rotation.z = mesh(n, side[1].h.rotation.z, np, at);
      };
      const cogs = [{ at: mount.chi8 as THREE.Object3D, r: SPARE_R[mid], per: 1 }, ...side.map(({ h }) => ({ at: h as THREE.Object3D, r: u * n, per: -n / n0 }))];
      return [mid, { root, turn, cogs }];
    }),
  ) as Record<Mid, { root: THREE.Group; turn(a: number): void; cogs: { at: THREE.Object3D; r: number; per: number }[] }>;
  // 顶上那根齿条，左右各垂下一只拨爪：往右走，左边的爪推着三片滑板叠到右边；往左走，右边的爪推着它们叠到左边
  const rack = group(s, 0, 1.432, -0.05);
  {
    const q = new Pile();
    q.block(M.gold, [2.6, 0.03, 0.022], [0.17, 0.006, 0], { c: 0.004 });
    for (let i = 0; i < 52; i++) q.block(M.gold, [0.022, 0.018, 0.02], [-1.11 + i * 0.05, -0.014, 0], { c: 0.003 });
    for (const d of [-0.28, 0.28]) q.block(M.bronze, [0.05, 0.12, 0.03], [EX + d, -0.06, -0.012], { c: 0.006 });
    q.build(rack);
  }
  const LW = 0.212;
  const leafGeo = new Pile();
  {
    leafGeo.block(M.bronze, [LW, 0.66, 0.02], [0, 0, 0], { c: 0.005 });
    for (const x of [-0.052, 0, 0.052]) leafGeo.block(dark, [0.012, 0.56, 0.006], [x, 0, 0.009], { c: 0.002 });
    leafGeo.block(M.gold, [0.014, 0.64, 0.008], [-LW / 2 + 0.014, 0, 0.011], { c: 0.002 });
  }
  const proto = new THREE.Group();
  leafGeo.build(proto);
  const leaves = [0, 1, 2].map((i) => {
    const g = i ? proto.clone() : proto;
    const h = group(s, 0, YM, -0.085 - 0.024 * i);
    h.add(g);
    return h;
  });
  const NOTCH = 5;
  const gears = (turns: number) => {
    const a = -turns * TAU;
    mount.chi8.rotation.z = a;
    for (const t of Object.values(trains)) t.turn(a);
    // 一齿一齿地推：每四分之一圈走一档
    const u = Math.min(1, Math.abs(turns) / GEAR_TURNS) * NOTCH;
    const i = Math.min(NOTCH, Math.floor(u));
    const v = (i + (i < NOTCH ? THREE.MathUtils.smoothstep(u - i, 0.35, 0.9) : 0)) / NOTCH;
    const d = turns < 0 ? -1 : 1;
    rack.position.x = d * 0.46 * v;
    // 靠爪的那片打头，推着中间那片，再推着另一头那片
    const home = [EX - LW, EX, EX + LW];
    const lead = EX - d * LW + d * (LW + 0.42) * v;
    leaves.forEach((l, j) => (l.position.x = d * Math.max(d * home[j], d * lead)));
  };

  // 当中的盖子、四根铜栓
  const lid = iris(0.36, 10, silver, M.gold);
  lid.root.position.set(0, YM, -0.085);
  s.add(lid.root);
  mount.jing8 = group(s, 0, YM, -0.06);
  // 座顶上刻着的缺口：两瓣铜夹着一道口，口底填着朱砂。护心镜边上那颗亮珠转上来，正好落在里头
  {
    const q = new Pile();
    for (const d of [-1, 1]) {
      const a = d * 0.15;
      q.block(M.gold, [0.03, 0.1, 0.06], [Math.sin(a) * 0.4, Math.cos(a) * 0.4, 0], { c: 0.008, rot: [0, 0, -a + d * 0.2] });
      q.ball(M.gold, 0.024, [Math.sin(a * 1.12) * 0.355, Math.cos(a * 1.12) * 0.355, 0.012]);
    }
    const g = group(s, 0, YM, 0.012);
    q.build(g);
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.075, 0.012), new THREE.MeshStandardMaterial({ color: 0x7a1a10, emissive: 0xff3216, emissiveIntensity: 0.07, roughness: 0.6 }));
    red.position.set(0, 0.395, 0.004);
    g.add(red);
  }
  const bolt = new Pile();
  bolt.rod(M.gold, 0.02, 0.16, [0, 0.08, 0], 'y', 12);
  bolt.ball(M.gold, 0.032, [0, 0.0, 0]);
  const bp = bolt.build(new THREE.Group())[0];
  const boltMesh = new THREE.InstancedMesh(bp.geometry, M.gold, 4);
  boltMesh.castShadow = true;
  s.add(boltMesh);
  const bolts = (k: number) => {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const r = 0.47 - 0.14 * k;
      boltMesh.setMatrixAt(i, m4.makeRotationZ(a).setPosition(-Math.sin(a) * r, YM + Math.cos(a) * r, 0.055));
    }
    boltMesh.instanceMatrix.needsUpdate = true;
  };

  // 小音筒
  const drumG = group(s, EX, YM + 0.13, -0.25);
  {
    const q = new Pile();
    q.turned(M.bronze, [[0, -0.22], [0.105, -0.22], [0.112, -0.21], [0.112, 0.21], [0.105, 0.22], [0, 0.22]], [0, 0, 0], 'x', 40);
    for (const x of [-0.215, 0.215]) q.hoop(M.gold, 0.112, 0.008, [x, 0, 0], 'x', 40, 6);
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 44; i++) {
      const a = rnd() * TAU;
      const x = -0.176 + 0.044 * Math.floor(rnd() * 9);
      q.add(M.gold, new THREE.ConeGeometry(0.008, 0.026, 6), place([x, Math.cos(a) * 0.122, Math.sin(a) * 0.122], [a, 0, 0]));
    }
    q.build(drumG);
  }
  mount.ding8 = group(s, EX, YM - 0.205, -0.115);

  // =====================================================================
  //  西：月盘
  // =====================================================================
  const w = faces.w;
  w.add(facePlate('w', [round(0, YM, DIAL_R)], jin, 3));
  const q = new Pile();
  bezel(q, 0, YM, DIAL_R, 0.05, 0.05);
  q.turned(dark, [[0, -0.14], [DIAL_R + 0.05, -0.14], [DIAL_R + 0.05, -0.06]], [0, YM, 0], 'z', 56);
  // 顶上的小窗：一圈金框，两朵云托着，罩在盘面外头
  const top = YM + MOON_AT;
  q.turned(M.gold, [[0.1, 0.0], [0.1, 0.03], [0.108, 0.042], [0.122, 0.042], [0.132, 0.03], [0.132, 0.0]], [0, top, 0.02], 'z', 48);
  for (const d of [-1, 1]) q.add(M.gold, plate(ruyi(0.09, 0.12, 0.34), 0.014, { bevel: 0.004 }), place([d * 0.128, top + 0.02, 0.03], [0, 0, d * -1.25]));
  q.add(M.gold, plate(ruyi(0.1, 0.13, 0.34), 0.014, { bevel: 0.004 }), place([0, top + 0.122, 0.035], [0, 0, 0]));
  q.build(w);
  const dialG = group(w, 0, YM, -0.02);
  {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, DIAL_R - 0.014, 0, TAU, false);
    // 缺口：从盘沿一道槽进来，里头是圆的
    const hole = new THREE.Path();
    hole.absarc(0, MOON_AT, 0.092, 0, TAU, true);
    shape.holes.push(hole);
    const g = plate(shape, 0.03, { bevel: 0.004, seg: 40 });
    g.translate(0, 0, -0.03);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / DIAL_R / 2, 0.5 + pos.getY(i) / DIAL_R / 2);
    const mat = new THREE.MeshStandardMaterial({ map: canvasTex(dialCanvas(false)), emissiveMap: canvasTex(dialCanvas(true)), emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.4, metalness: 0.25 });
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    dialG.add(m);
    const r = new Pile();
    r.hoop(M.gold, 0.098, 0.006, [0, MOON_AT, 0.002], 'z', 32, 6);
    // 盘沿一圈滚花，看得出是拨着转的
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      r.block(M.gold, [0.012, 0.02, 0.016], [Math.sin(a) * (DIAL_R - 0.018), Math.cos(a) * (DIAL_R - 0.018), 0.004], { c: 0.003, rot: [0, 0, -a] });
    }
    r.turned(M.gold, [[0, 0.03], [0.02, 0.028], [0.04, 0.012], [0.042, 0]], [0, 0, 0], 'z', 24);
    r.build(dialG);
  }
  mount.yue8 = group(dialG, 0, MOON_AT, -0.012);
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xbcd4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  moonHalo.position.set(0, top, 0.16);
  moonHalo.scale.setScalar(0.95);
  moonHalo.visible = false;
  w.add(moonHalo);

  // =====================================================================
  //  银线：小窗 → 月盘左边绕下来 → 沿下沿过墙角 → 正面当中
  // =====================================================================
  const beads: { at: THREE.Vector3; rot: number; ry: number }[] = [];
  {
    const run = (fc: Side, pts: [number, number][]) => {
      const face = faces[fc];
      face.updateMatrix();
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[i + 1];
        const L = Math.hypot(bx - ax, by - ay);
        const n = Math.max(1, Math.round(L / 0.056));
        for (let j = 0; j < n; j++) {
          const k = (j + 0.5) / n;
          beads.push({ at: new THREE.Vector3(ax + (bx - ax) * k, ay + (by - ay) * k, 0.012).applyMatrix4(face.matrix), rot: Math.atan2(by - ay, bx - ax), ry: face.rotation.y });
        }
      }
    };
    const arc: [number, number][] = [];
    for (let i = 0; i <= 20; i++) {
      const a = Math.PI / 2 + (i / 20) * Math.PI * 0.94;
      arc.push([Math.cos(a) * 0.505, YM + Math.sin(a) * 0.505]);
    }
    // 弧最底下会压到铜板下沿，收在 0.545
    const low = 0.545;
    const down = arc.filter(([, y]) => y >= low + 0.02 && y <= 1.47);
    run('w', [...down, [down.at(-1)![0] - 0.02, low], [-PLATE_W.w / 2 + 0.05, low]]);
    run('s', [[PLATE_W.s / 2 - 0.05, low], [0.0, low], [0.0, 0.572]]);
  }
  const silk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.013, 0.012), new THREE.MeshBasicMaterial({ color: 0xffffff }), beads.length);
  {
    const eu = new THREE.Euler();
    const qu = new THREE.Quaternion();
    beads.forEach((b, i) => silk.setMatrixAt(i, m4.compose(b.at, qu.setFromEuler(eu.set(0, b.ry, b.rot, 'YXZ')), new THREE.Vector3(1, 1, 1))));
    base.root.add(silk);
  }
  const dim = new THREE.Color(0.1, 0.11, 0.13);
  const lit = new THREE.Color(1.5, 1.9, 2.6);
  const col = new THREE.Color();
  let threadK = -1;
  const thread = (k: number) => {
    if (k === threadK) return;
    threadK = k;
    const n = k * (beads.length + 4);
    for (let i = 0; i < beads.length; i++) silk.setColorAt(i, col.copy(dim).lerp(lit, THREE.MathUtils.clamp((n - i) / 4, 0, 1)));
    silk.instanceColor!.needsUpdate = true;
  };

  // =====================================================================
  //  北：铜莲，心里一只鸟的凹印
  // =====================================================================
  const no = faces.n;
  no.add(facePlate('n', [round(0, YM, 0.4)], jin, 4));
  {
    const r = new Pile();
    bezel(r, 0, YM, 0.4, 0.05, 0.045);
    r.turned(dark, [[0, -0.07], [0.36, -0.07], [0.4, -0.04]], [0, YM, 0], 'z', 56);
    // 莲子心一圈
    for (let i = 0; i < 28; i++) r.nail(M.gold, 0.012, [Math.cos((i / 28) * TAU) * 0.355, YM + Math.sin((i / 28) * TAU) * 0.355, -0.068]);
    r.build(no);
    const [bw, bh] = [0.78, 0.78];
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: birdShade(M, bw, bh), transparent: true, roughness: 0.6, metalness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.12, depthWrite: false }));
    (shade.material as THREE.MeshStandardMaterial).emissiveMap = (shade.material as THREE.MeshStandardMaterial).map;
    shade.position.set(0.05, YM, -0.064);
    no.add(shade);
  }
  mount.niao8 = group(no, 0.05, YM - 0.18, 0.02);
  const petal = (len: number, wid: number, mat: THREE.Material) => {
    const r = new Pile();
    // 瓣：根窄、肚宽、尖收得急；当中一道脊，两边往里兜，面上一道道细棱
    const half = (v: number) => wid * (0.34 + 0.66 * Math.sin(Math.PI * Math.min(1, v * 1.02) ** 0.8)) * (v > 0.62 ? Math.sqrt(Math.max(0.0004, 1 - ((v - 0.62) / 0.38) ** 2)) : 1);
    const lift = (u: number, v: number) => 0.075 * Math.sin(Math.PI * v * 0.86) + 0.07 * u * u * Math.sin(Math.PI * (0.15 + 0.7 * v)) + 0.0035 * Math.cos(u * 15) * Math.sin(Math.PI * v);
    r.add(mat, sheet((u, v, o) => o.set(u * half(v), v * len, lift(u, v)), 20, 16, 0.009));
    const line = (u: number, a: number, b: number, t: number) => {
      for (const s of [-1, 1]) {
        const pts: P3[] = [];
        for (let i = 0; i <= 10; i++) {
          const v = a + ((b - a) * i) / 10;
          pts.push([u * half(v), v * len, lift(u, v) + s * 0.0065]);
        }
        r.add(M.gold, bent(pts, t, 16, 5));
      }
    };
    line(0, 0.04, 0.97, 0.0042);
    for (const u of [-0.93, 0.93]) line(u, 0.04, 0.985, 0.0048);
    return r.build(new THREE.Group());
  };
  const gilt = variant(M.gold, { color: new THREE.Color(0.86, 0.5, 0.3), roughness: 0.42 });
  gilt.userData.grain = M.gold.userData.grain;
  const rings = [
    { n: 8, r: 0.395, off: 0, open: 1.62, z: 0.03, parts: petal(0.4, 0.158, gilt) },
    { n: 8, r: 0.4, off: Math.PI / 8, open: 2.12, z: 0.012, parts: petal(0.39, 0.15, gilt) },
  ].map((g) => ({ ...g, im: g.parts.map((m) => {
    const im = new THREE.InstancedMesh(m.geometry, m.material, g.n);
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;
    no.add(im);
    return im;
  }) }));
  const lotus = (k: number) => {
    for (const g of rings) {
      for (let i = 0; i < g.n; i++) {
        const a = (i / g.n) * TAU + g.off;
        // 花瓣的根在圈上，尖朝心；绕根往外翻。一瓣比一瓣晚一点
        const kk = THREE.MathUtils.clamp(k * 1.35 - (i / g.n) * 0.35, 0, 1);
        m4.makeRotationZ(a + Math.PI).setPosition(-Math.sin(a) * g.r, YM + Math.cos(a) * g.r, g.z);
        m4.multiply(m5.makeRotationX(0.12 + g.open * kk));
        for (const im of g.im) im.setMatrixAt(i, m4);
      }
      for (const im of g.im) im.instanceMatrix.needsUpdate = true;
    }
  };

  // =====================================================================
  //  匣顶：天心、镜托（跟着匣子升降）
  // =====================================================================
  const tian = group(ctx.box, 0, YTOP + LID + 0.002, 0);
  tian.rotation.x = -Math.PI / 2;
  {
    const r = new Pile();
    r.turned(M.bronze, [[0.4, -0.01], [0.4, 0.115], [0.415, 0.13], [0.455, 0.13], [0.475, 0.1], [0.49, 0]], [0, 0, 0], 'z', 64);
    r.hoop(M.gold, 0.436, 0.007, [0, 0, 0.13], 'z', 64, 6);
    r.add(M.iron, new THREE.CircleGeometry(0.41, 48), place([0, 0, 0.085]));
    r.build(tian);
  }
  const eyeLid = iris(0.38, 10, M.bronze, M.gold);
  eyeLid.root.position.z = 0.093;
  tian.add(eyeLid.root);
  const holder = group(tian, 0, 0, 0);
  {
    const r = new Pile();
    r.turned(M.bronze, [[0, 0], [0.16, 0], [0.165, 0.015], [0.12, 0.035], [0.05, 0.06], [0.036, 0.1], [0.036, 0.3], [0.06, 0.33], [0.036, 0.36], [0.034, 0.52], [0.07, 0.56], [0.085, 0.6], [0.05, 0.625], [0, 0.63]], [0, 0, 0], 'z', 40);
    for (const z of [0.33, 0.58]) r.hoop(M.gold, z < 0.5 ? 0.06 : 0.083, 0.007, [0, 0, z], 'z', 32, 6);
    r.build(holder);
  }
  const cradle = group(holder, 0, 0, 0.6);
  const armG = [0, 1, 2].map((i) => {
    const turn = group(cradle);
    turn.rotation.z = (i / 3) * TAU + Math.PI / 6;
    const hinge = group(turn, 0.07, 0, 0);
    const r = new Pile();
    r.add(M.gold, bent([[0, 0, 0], [0.13, 0, -0.02], [0.28, 0, 0.0], [0.375, 0, 0.05]], 0.016, 18, 8));
    r.add(M.gold, plate(ruyi(0.11, 0.12, 0.34), 0.02, { bevel: 0.005 }), place([0.36, 0, 0.03], [Math.PI / 2, Math.PI / 2, 0]));
    r.ball(M.gold, 0.026, [0, 0, 0]);
    r.build(hinge);
    return hinge;
  });
  mount.lens = group(cradle, 0, 0, 0.06);
  // 镜托里头还套着一节细杆：放上镜子才升出来
  {
    const r = new Pile();
    r.turned(M.gold, [[0.024, -1.2], [0.024, -0.09], [0.05, -0.06], [0.05, -0.02], [0, -0.02]], [0, 0, 0], 'z', 24);
    r.build(cradle);
  }
  // 环：滚花的外沿，三只小把平时缩在环里（环要从匣顶那只口里过得去），弹出来才好抓
  {
    const r = new Pile();
    r.turned(M.bronze, [[0.332, -0.075], [0.362, -0.075], [0.37, -0.067], [0.37, -0.013], [0.362, -0.005], [0.332, -0.005], [0.332, -0.075]], [0, 0, 0], 'z', 72);
    for (const z of [-0.075, -0.005]) r.hoop(M.gold, 0.35, 0.008, [0, 0, z], 'z', 64, 6);
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      r.add(M.gold, new THREE.BoxGeometry(0.012, 0.008, 0.05), place([Math.cos(a) * 0.37, Math.sin(a) * 0.37, -0.04], [0, 0, a]));
    }
    // 从底下看上来：三道辐把环和细杆连着
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + Math.PI / 2;
      r.add(M.gold, bent([[Math.cos(a) * 0.04, Math.sin(a) * 0.04, -0.045], [Math.cos(a) * 0.19, Math.sin(a) * 0.19, -0.062], [Math.cos(a) * 0.34, Math.sin(a) * 0.34, -0.04]], 0.013, 12, 8));
    }
    r.build(cradle);
  }
  const knobs = [0, 1, 2].map((i) => {
    const turn = group(cradle, 0, 0, -0.04);
    turn.rotation.z = (i / 3) * TAU + Math.PI / 2;
    const slide = group(turn);
    const r = new Pile();
    r.turned(M.gold, [[0, 0], [0.017, 0], [0.017, 0.1], [0.03, 0.115], [0.017, 0.13], [0.022, 0.15], [0.043, 0.19], [0.043, 0.215], [0.024, 0.245], [0, 0.25]], [0, 0, 0], 'x', 20);
    r.build(slide);
    return slide;
  });
  const DEEP = -0.72;
  const REACH = 1.12;
  holder.position.z = DEEP;

  // =====================================================================
  const api: Works8 = {
    claws,
    gears,
    cogs: () => Object.values(trains).find((t) => t.root.visible)!.cogs,
    spare: (g) => {
      for (const [k, t] of Object.entries(trains)) t.root.visible = k === g;
    },
    cover: lid.set,
    bolts,
    drum: (a) => (drumG.rotation.x = a),
    dial: (deg) => (dialG.rotation.z = (-deg * Math.PI) / 180),
    moonlit: (k) => {
      moonHalo.visible = k > 0.002;
      moonHalo.material.opacity = 0.5 * k;
    },
    thread,
    lotus,
    heart: eyeLid.set,
    rise: (k) => {
      holder.position.z = DEEP * (1 - k);
      holder.visible = k > 0.001;
    },
    reach: (k) => (cradle.position.z = 0.6 + REACH * k),
    knobs: (k) => knobs.forEach((o) => {
      o.position.x = 0.115 + 0.225 * k;
      o.visible = k > 0.001;
    }),
    turn: (a) => (cradle.rotation.z = a),
    cradle,
    arms: (k) => armG.forEach((a) => (a.rotation.y = -1.42 * (1 - k))),
    mount,
    axle: { gear: mount.chi8, dial: dialG, lock: mount.jing8 },
    holder,
  };
  claws(0);
  gears(0);
  api.spare('xiao4');
  lid.set(0);
  bolts(0);
  api.dial(180);
  thread(0);
  lotus(0);
  eyeLid.set(0);
  // 凸在匣壁外头的几件，匣底落到跟前先缩进铜板里，不然会从匣壁上穿出来。[哪一件, 顶多高, 缩多深]
  const proud: [THREE.Object3D, number, number][] = [
    [clawMesh, 1.22, 0.1],
    [mount.zhu8, 1.22, 0.1],
    [mount.jing8, 1.33, 0.07],
    [mount.ding8, 0.92, 0.15],
    ...rings.flatMap((g) => g.im.map((im): [THREE.Object3D, number, number] => [im, 1.44, 0.11])),
  ];
  const rest = proud.map(([o]) => o.position.z);
  base.onSole = (sole) => proud.forEach(([o, high, by], i) => (o.position.z = rest[i] - by * THREE.MathUtils.smoothstep(high + 0.24 - sole, 0, 0.22)));
  api.rise(0);
  api.arms(0);
  api.reach(0);
  api.knobs(0);
  void HX;
  void HZ;
  return api;
}

let glow: THREE.CanvasTexture | null = null;
/** 一团软光 */
export function glowTex(): THREE.CanvasTexture {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,0.9)');
  r.addColorStop(0.18, 'rgba(255,255,255,0.42)');
  r.addColorStop(0.5, 'rgba(255,255,255,0.1)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return (glow = canvasTex(c));
}
