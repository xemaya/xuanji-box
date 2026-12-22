import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, FONT_KAI, FONT_SEAL, lathe, shadowed, textCanvas, type TextOpts } from '../mats';
import { POT_BASE, POT_CAP, POT_MARK, SYNC_S } from './logic';
import { hourPicture } from './pictures3';
import { useL3Tex } from './tex3';

/**
 * 水运仪象台小样（第三关主角器物）。苏颂、韩公廉《新仪象法要》的水运仪象台，师父在案角做的一具小样，
 * 留水路、枢轮天衡、天梯、木阁报时；浑仪、浑象砍掉，顶台空着（第八关的一处托）。
 *
 * 局部坐标：+Z 朝外（正面），+Y 朝上；单位和匣子一样（约等于分米）。
 *   左：木阁（两层 + 顶台），楹柱夹着敞开的阁门，门里是报时轮（十二幅小画）；
 *   右前：枢轮（36 斗）、天衡、龙口；枢轮轴后端一枚链轮，天梯（链）连到木阁的报时轮；
 *   右后：三级阶台上日、月、星三壶，朝前各开一条长窗；最高处天池，水闸的闸架挂在天池左边。
 *
 * 会动的机关各自一个模块：闸架上的四根杆 gate3.ts，渴乌和三壶 pots3.ts，扳手、链子、金针 sync3.ts，木人 muren3.ts。
 */

export const PL = 0.3; // 座厚
// ---- 木阁
export const TX = -1.2;
export const TZ = 0.1;
export const W1 = 1.5; // 一层宽
export const D1 = 1.4;
export const H1 = 1.9; // 一层高
export const Y1 = PL + H1;
export const W2 = 1.24;
export const D2 = 1.16;
export const Y2B = Y1 + 0.26; // 二层底
export const H2 = 0.86;
export const Y2 = Y2B + H2;
/** 画轮的轴心（局部）：立在阁门里头，靠前，斜着看也不被楹柱挡 */
export const JI = { y: PL + 0.12 + 0.84, z: TZ + 0.42, k: 0.94 };
// ---- 枢轮
export const WX = 0.95;
export const WY = PL + 1.3;
export const WZ = 0.22;
export const WR = 1.0;
export const BUCKETS = 36;
// ---- 三壶（一格的高）
export const U = 0.1;
export const B0 = 2.75; // 星壶壶底：高过天衡的横梁，三壶的长窗从正面看不被它挡
export const POT_X = [2.12, 1.55, 0.98]; // 日、月、星
export const POT_Z = -0.92;
export const POT_R = 0.22;
/** 长窗、立尺所在的那个面（局部 z） */
export const POT_FRONT = POT_Z + POT_R;
/** 共用的立尺立在星壶左边 */
export const RULER_X = 0.5;
// ---- 天池（正压在日壶上头）与水闸的闸架（挂在天池左边，不挡池里）
export const TANK = { x: 2.14, z: -0.92, w: 0.74, d: 0.7, y0: 4.12, y1: 4.44 };
/** 闸架：中心 x、y，外框边长；z 是正面。里头四根杆的摆法见 gate3.ts */
export const HOUSE = { x: 1.15, y: 4.6, w: 1.0, z: -0.7 };
/** 天池出水：闸板在天池正面左端，水从底下一根弯铜管流进月壶 */
export const GATE_X = TANK.x - 0.3;

export interface Xiaoyang {
  root: THREE.Group;
  /** 点了就凑近的范围：整具、三壶、水闸、两只轮子（水轮、木阁） */
  zone: THREE.Mesh;
  zonePots: THREE.Mesh;
  zoneGate: THREE.Mesh;
  zoneEsc: THREE.Mesh;
  zoneGe: THREE.Mesh;
  /** 机位要对准的几处（局部坐标） */
  at: { whole: THREE.Vector3; pots: THREE.Vector3; gate: THREE.Vector3 };
  /** 闸板（天池正面左端）：抬起多高 */
  setGate(dy: number): void;
  /** 天池里的水：1 满，0 放干 */
  setTank(k: number): void;
  /** 闸口那一道水：0..1 */
  setStream(k: number): void;
  /** 三壶水量（格，可带小数） */
  setPots(level: readonly number[]): void;
  /** 第 i 只壶眼下画着的水面高（局部 y） */
  surface(i: number): number;
  wheel: THREE.Group;
  jiLun: THREE.Group;
  /** 天衡（绕支点转）、天关（右头垂下，挡着水斗） */
  tianheng: THREE.Group;
  guan: THREE.Mesh;
  /** 天梯链：绕大水轮那头的链轮转，摘开时这一头垂下来 */
  chain: THREE.Group;
  /** 龙口出水处（局部） */
  mouth: THREE.Vector3;
  /** 退水壶口（局部） */
  sinkMouth: THREE.Vector3;
  update(dt: number, t: number): void;
}

// =====================================================================
//  材质与小工具
// =====================================================================

/** 错金刻字：贴图兼作自发光，金色；glow 1.5 左右进泛光（ART：再高颜色就冲没了） */
export function glyphMat(c: HTMLCanvasElement, color = 0xe9be68, glow = 0.9): THREE.MeshStandardMaterial {
  const t = canvasTex(c);
  return new THREE.MeshStandardMaterial({
    map: t,
    emissiveMap: t,
    emissive: color,
    emissiveIntensity: glow,
    color,
    metalness: 0.9,
    roughness: 0.32,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

export function glyph(text: string, w: number, h: number, o: TextOpts = {}, color?: number, glow?: number): THREE.Mesh {
  const px = 256;
  const c = textCanvas(text, { w: Math.max(32, Math.round((px * w) / h)), h: px, ...o });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glyphMat(c, color, glow));
  m.renderOrder = 2;
  return m;
}

/** 竖写一列字（自上而下） */
export function columnCanvas(text: string, cell = 128, font = FONT_SEAL, color = '#fff'): HTMLCanvasElement {
  const chars = [...text];
  const c = document.createElement('canvas');
  c.width = cell;
  c.height = cell * chars.length;
  const g = c.getContext('2d')!;
  g.fillStyle = g.strokeStyle = color;
  g.font = `600 ${Math.round(cell * 0.78)}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = cell * 0.03;
  g.lineJoin = 'round';
  chars.forEach((ch, i) => {
    if (ch === ' ' || ch === '　') return;
    g.strokeText(ch, cell / 2, cell * (i + 0.53));
    g.fillText(ch, cell / 2, cell * (i + 0.53));
  });
  return c;
}

/** 槅扇：棂格（金线）透出里面的暗 */
export function latticeCanvas(w: number, h: number): HTMLCanvasElement {
  const ppu = 400;
  const c = document.createElement('canvas');
  c.width = Math.round(w * ppu);
  c.height = Math.round(h * ppu);
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.lineWidth = 7;
  g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.lineWidth = 4;
  const cols = 3;
  const rows = Math.round((cols * h) / w);
  for (let i = 1; i < cols; i++) {
    const x = (c.width * i) / cols;
    g.beginPath();
    g.moveTo(x, 8);
    g.lineTo(x, c.height - 8);
    g.stroke();
  }
  for (let j = 1; j < rows; j++) {
    const y = (c.height * j) / rows;
    g.beginPath();
    g.moveTo(8, y);
    g.lineTo(c.width - 8, y);
    g.stroke();
  }
  // 每格当中一个小方胜
  g.lineWidth = 3;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const cx = (c.width * (i + 0.5)) / cols;
      const cy = (c.height * (j + 0.5)) / rows;
      const r = Math.min(c.width / cols, c.height / rows) * 0.22;
      g.beginPath();
      g.moveTo(cx, cy - r);
      g.lineTo(cx + r, cy);
      g.lineTo(cx, cy + r);
      g.lineTo(cx - r, cy);
      g.closePath();
      g.stroke();
    }
  return c;
}

/** 檐上的瓦垄：四个坡面上一道道筒瓦（圆棍），从檐口铺到顶边 */
function tileRibs(w0: number, d0: number, w1: number, d1: number, h: number, mat: THREE.Material, pitch = 0.085): THREE.InstancedMesh {
  const geo = new THREE.CylinderGeometry(0.018, 0.018, 1, 6);
  const pos: [THREE.Vector3, THREE.Vector3][] = [];
  // 前后坡
  for (const sz of [-1, 1]) {
    const n = Math.floor(w0 / pitch);
    for (let i = 0; i <= n; i++) {
      const f = i / n - 0.5;
      pos.push([new THREE.Vector3(f * w0, 0.01, (sz * d0) / 2), new THREE.Vector3(f * w1, h, (sz * d1) / 2)]);
    }
  }
  // 两山
  for (const sx of [-1, 1]) {
    const n = Math.floor(d0 / pitch);
    for (let i = 1; i < n; i++) {
      const f = i / n - 0.5;
      pos.push([new THREE.Vector3((sx * w0) / 2, 0.01, f * d0), new THREE.Vector3((sx * w1) / 2, h, f * d1)]);
    }
  }
  const im = new THREE.InstancedMesh(geo, mat, pos.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  pos.forEach(([a, b], i) => {
    const d = new THREE.Vector3().subVectors(b, a);
    q.setFromUnitVectors(up, d.clone().normalize());
    m.compose(a.clone().add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.012, 0)), q, new THREE.Vector3(1, d.length(), 1));
    im.setMatrixAt(i, m);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

/** 四棱台（屋檐）：底宽 w0×d0，顶宽 w1×d1，高 h */
function frustum(w0: number, d0: number, w1: number, d1: number, h: number, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  const y0 = 0;
  const y1 = h;
  const v = [
    [-w0 / 2, y0, -d0 / 2],
    [w0 / 2, y0, -d0 / 2],
    [w0 / 2, y0, d0 / 2],
    [-w0 / 2, y0, d0 / 2],
    [-w1 / 2, y1, -d1 / 2],
    [w1 / 2, y1, -d1 / 2],
    [w1 / 2, y1, d1 / 2],
    [-w1 / 2, y1, d1 / 2],
  ];
  // 四个斜面 + 顶 + 底，各面独立顶点，好有硬边和各自的 UV
  const faces = [
    [3, 2, 6, 7],
    [2, 1, 5, 6],
    [1, 0, 4, 5],
    [0, 3, 7, 4],
    [7, 6, 5, 4],
    [0, 1, 2, 3],
  ];
  const pos: number[] = [];
  const uv: number[] = [];
  for (const f of faces) {
    const q = f.map((i) => v[i]);
    for (const idx of [0, 1, 2, 0, 2, 3]) pos.push(...q[idx]);
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return shadowed(new THREE.Mesh(g, mat));
}

// =====================================================================
//  小样
// =====================================================================

export function buildXiaoyang(ctx: Ctx): Xiaoyang {
  const { mats } = ctx;
  const root = new THREE.Group();

  // ---- 本关的材质（AI 贴图到了就换上）
  const pillarMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.15, 1.05, 1.0), roughness: 0.72, metalness: 0 });
  // AI 图是横着的一道道雕花彩漆带：竖柱上正好一节一节往上叠
  useL3Tex(pillarMat, 'l3_pillar', { repeat: [0.32, 1.1], bump: 0.025 });
  const beamMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.1, 1.0, 0.96), roughness: 0.7 });
  useL3Tex(beamMat, 'l3_pillar', { repeat: [2, 0.5], bump: 0.015 });
  const bucketMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.2, 1.08, 0.95), roughness: 0.5, metalness: 0.35 });
  useL3Tex(bucketMat, 'l3_bucket', { repeat: [0.5, 0.5], bump: 0.01 });
  const strapMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.1, 1.0, 0.92), roughness: 0.55, metalness: 0.4 });
  useL3Tex(strapMat, 'l3_bucket', { repeat: [1, 1], bump: 0.012 });
  // 闸架的框：雷纹铜板，压暗，好让框里的四根杆跳出来
  const faceMat = new THREE.MeshStandardMaterial({ map: mats.tex.bronze, color: new THREE.Color(0.62, 0.5, 0.36), metalness: 1, roughness: 0.5 });
  useL3Tex(faceMat, 'l3_drum', { repeat: [0.45, 0.45], bump: 0.045 });
  // 「红的对着针」：红斗、红框、壶上的红线是同一种红，自己带一点光，暗处也认得
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc02a1c, emissive: 0xa82012, emissiveIntensity: 0.75, roughness: 0.42 });
  const tileMat = new THREE.MeshStandardMaterial({ color: 0x23201d, roughness: 0.62, metalness: 0.15 });
  const darkInside = new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 1 });
  const tickMat = new THREE.MeshStandardMaterial({ color: 0xe9be68, emissive: 0xd8a850, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.4 });
  const water = new THREE.MeshPhysicalMaterial({ color: 0x0d2026, roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.88 });
  // 壶里的水：隔着长窗看，要在暗处认得出高低，自己带一点光
  const potBody = new THREE.MeshStandardMaterial({ color: 0x2c8796, emissive: 0x1b7284, emissiveIntensity: 0.55, roughness: 0.2, transparent: true, opacity: 0.82, depthWrite: false });
  const potSkin = new THREE.MeshStandardMaterial({ color: 0x5fb4c2, emissive: 0x57aebb, emissiveIntensity: 0.55, roughness: 0.2 });

  // =====================================================================
  //  座
  // =====================================================================
  const base = box(4.7, PL - 0.06, 2.9, mats.wood, 0.05);
  base.position.set(0.1, (PL - 0.06) / 2 + 0.06, -0.1);
  root.add(base);
  const band = box(4.76, 0.05, 2.96, mats.bronzeDark, 0.01);
  band.position.set(0.1, PL - 0.02, -0.1);
  root.add(band);
  const apronF = box(4.5, 0.16, 0.04, mats.carved, 0.01);
  apronF.position.set(0.1, 0.15, 1.36);
  root.add(apronF);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const foot = lathe(
        [
          [0, 0],
          [0.18, 0],
          [0.2, 0.03],
          [0.12, 0.08],
          [0.16, 0.12],
          [0, 0.12],
        ],
        mats.bronze,
        24,
      );
      foot.rotation.x = -Math.PI / 2;
      foot.position.set(0.1 + sx * 2.2, -0.0, -0.1 + sz * 1.3);
      root.add(foot);
      const corner = box(0.16, PL - 0.04, 0.16, mats.bronze, 0.01);
      corner.position.set(0.1 + sx * 2.32, (PL - 0.04) / 2 + 0.04, -0.1 + sz * 1.42);
      root.add(corner);
    }

  // =====================================================================
  //  木阁
  // =====================================================================
  const ge = new THREE.Group();
  ge.position.set(TX, 0, TZ);
  root.add(ge);
  const FZ = D1 / 2; // 一层正面
  // 台基
  const plat = box(W1 + 0.24, 0.12, D1 + 0.24, mats.bronzeDark, 0.02);
  plat.position.y = PL + 0.06;
  ge.add(plat);
  // 背板、侧板
  const back = box(W1, H1, 0.06, mats.carved, 0.01);
  back.position.set(0, PL + 0.12 + H1 / 2, -D1 / 2 + 0.03);
  ge.add(back);
  for (const sx of [-1, 1]) {
    const side = box(0.06, H1, D1, mats.wood, 0.01);
    side.position.set((sx * W1) / 2 - sx * 0.03, PL + 0.12 + H1 / 2, 0);
    ge.add(side);
    // 侧面一扇槅扇
    const lat = new THREE.Mesh(new THREE.PlaneGeometry(D1 * 0.6, H1 * 0.55), glyphMat(latticeCanvas(D1 * 0.6, H1 * 0.55), 0xcfa255, 0.25));
    lat.position.set((sx * W1) / 2 + sx * 0.004, PL + 0.12 + H1 * 0.55, 0);
    lat.rotation.y = (sx * Math.PI) / 2;
    ge.add(lat);
  }
  // 里面：暗
  const inner = box(W1 - 0.14, H1 - 0.02, D1 - 0.14, darkInside);
  inner.position.set(0, PL + 0.12 + H1 / 2, 0);
  (inner.material as THREE.Material).side = THREE.BackSide;
  ge.add(inner);
  // 正面：两根楹柱立在墙角，门敞到柱边，里头那只画轮整只看得见
  const PX = 0.67;
  const PS = 0.15;
  for (const sx of [-1, 1]) {
    const p = box(PS, H1, PS, pillarMat, 0.015);
    p.position.set(sx * PX, PL + 0.12 + H1 / 2, FZ + 0.02);
    ge.add(p);
    // 柱础、柱头
    const plinth = lathe(
      [
        [0, 0],
        [0.15, 0],
        [0.16, 0.03],
        [0.13, 0.08],
        [0, 0.08],
      ],
      mats.bronze,
      24,
    );
    plinth.rotation.x = -Math.PI / 2;
    plinth.position.set(sx * PX, PL + 0.12, FZ + 0.02);
    ge.add(plinth);
    const cap = box(PS + 0.06, 0.07, PS + 0.06, mats.bronze, 0.01);
    cap.position.set(sx * PX, PL + 0.12 + H1 - 0.04, FZ + 0.02);
    ge.add(cap);
  }
  const lintel = box(W1 + 0.1, 0.2, 0.14, beamMat, 0.01);
  lintel.position.set(0, PL + 0.12 + H1 - 0.1, FZ + 0.03);
  ge.add(lintel);
  const sill = box(PX * 2, 0.08, 0.1, mats.wood, 0.01);
  sill.position.set(0, PL + 0.16, FZ + 0.02);
  ge.add(sill);
  // 阁门上的匾：「司辰」
  const plaque = box(0.5, 0.17, 0.03, mats.woodDark, 0.01);
  plaque.position.set(0, PL + 0.12 + H1 - 0.1, FZ + 0.115);
  ge.add(plaque);
  const plaqueTxt = glyph('司辰', 0.42, 0.14, { font: FONT_SEAL }, 0xe9be68, 0.8);
  plaqueTxt.position.set(0, plaque.position.y, FZ + 0.132);
  ge.add(plaqueTxt);

  // 报时轮：门里立着的一面轮，一圈十二幅小画，月落日出。红框的那一幅是满月当头
  const jiLun = new THREE.Group();
  jiLun.position.set(0, JI.y, JI.z - TZ);
  jiLun.scale.setScalar(JI.k);
  ge.add(jiLun);
  const jlDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 48).rotateX(Math.PI / 2), mats.woodDark);
  jiLun.add(shadowed(jlDisc));
  const jlRim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.02, 8, 64), mats.bronze);
  jlRim.position.z = 0.03;
  jiLun.add(jlRim);
  for (let i = 0; i < SYNC_S; i++) {
    // 第 0 幅在正上方，往后一幅顺着排；轮子每走一格，后一幅转到针下
    const a = Math.PI / 2 - (i * Math.PI * 2) / SYNC_S;
    const tex = canvasTex(hourPicture(i));
    const pic = new THREE.Mesh(new THREE.CircleGeometry(0.1, 32), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.42, roughness: 0.7 }));
    pic.position.set(Math.cos(a) * 0.475, Math.sin(a) * 0.475, 0.03);
    pic.rotation.z = a - Math.PI / 2;
    jiLun.add(pic);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(i ? 0.103 : 0.108, i ? 0.007 : 0.02, 8, 36), i ? mats.bronze : redMat);
    ring.position.copy(pic.position);
    ring.position.z = i ? 0.032 : 0.036;
    jiLun.add(shadowed(ring));
  }
  const jlHub = box(0.16, 0.16, 0.08, mats.bronze, 0.03);
  jlHub.position.z = 0.05;
  jiLun.add(jlHub);
  // 木阁右壁伸出一只铜托，托着链子这一头的链轮
  const jlAxle = box(0.3, 0.07, 0.07, mats.bronzeDark, 0.01);
  jlAxle.position.set(W1 / 2 + 0.13, JI.y, WZ - 0.4 - TZ);
  ge.add(jlAxle);

  // 一层檐 + 斗拱
  const eave1 = frustum(W1 + 0.62, D1 + 0.62, W1 - 0.06, D1 - 0.06, 0.24, tileMat);
  eave1.position.y = Y1 + 0.12;
  ge.add(eave1);
  const ribs1 = tileRibs(W1 + 0.62, D1 + 0.62, W1 - 0.06, D1 - 0.06, 0.24, tileMat);
  ribs1.position.y = Y1 + 0.12;
  ge.add(ribs1);
  const eaveTrim = box(W1 + 0.66, 0.04, D1 + 0.66, mats.bronzeDark, 0.01);
  eaveTrim.position.y = Y1 + 0.12;
  ge.add(eaveTrim);
  for (let i = 0; i < 7; i++) {
    const x = -W1 / 2 + 0.06 + (i * (W1 - 0.12)) / 6;
    const dou = box(0.09, 0.06, 0.12, beamMat, 0.008);
    dou.position.set(x, Y1 + 0.06, FZ + 0.06);
    ge.add(dou);
    const gong = box(0.16, 0.035, 0.05, mats.wood, 0.005);
    gong.position.set(x, Y1 + 0.1, FZ + 0.1);
    ge.add(gong);
  }

  // 二层：一扇棂窗
  const st2 = box(W2, H2, D2, mats.wood, 0.02);
  st2.position.set(0, Y2B + H2 / 2, -0.02);
  ge.add(st2);
  for (const sx of [-1, 1]) {
    const col = box(0.1, H2, 0.1, pillarMat, 0.01);
    col.position.set((sx * W2) / 2, Y2B + H2 / 2, D2 / 2 - 0.02);
    ge.add(col);
  }
  const frame = box(W2 - 0.26, H2 - 0.16, 0.04, mats.bronzeDark, 0.01);
  frame.position.set(0, Y2B + H2 / 2, D2 / 2 - 0.0);
  ge.add(frame);
  const st2Lat = new THREE.Mesh(new THREE.PlaneGeometry(W2 - 0.34, H2 - 0.24), glyphMat(latticeCanvas(W2 - 0.34, H2 - 0.24), 0xd8ac5c, 0.4));
  st2Lat.position.set(0, Y2B + H2 / 2, D2 / 2 + 0.022);
  ge.add(st2Lat);
  // 顶台：二层檐上一圈栏杆，正中一只空着的铜座（浑仪砍了；第八关镜子的一处托）
  const eave2 = frustum(W2 + 0.5, D2 + 0.5, W2 + 0.06, D2 + 0.06, 0.16, tileMat);
  eave2.position.y = Y2;
  ge.add(eave2);
  const ribs2 = tileRibs(W2 + 0.5, D2 + 0.5, W2 + 0.06, D2 + 0.06, 0.16, tileMat, 0.08);
  ribs2.position.y = Y2;
  ge.add(ribs2);
  const deck = box(W2 + 0.18, 0.06, D2 + 0.18, mats.wood, 0.01);
  deck.position.y = Y2 + 0.19;
  ge.add(deck);
  const RY = Y2 + 0.22;
  const RH = 0.2;
  for (const [a, b] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    const post = box(0.04, RH, 0.04, mats.bronze, 0.005);
    post.position.set((a * (W2 + 0.1)) / 2, RY + RH / 2, (b * (D2 + 0.1)) / 2);
    ge.add(post);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), mats.bronze);
    knob.position.set(post.position.x, RY + RH + 0.02, post.position.z);
    ge.add(knob);
  }
  for (const [w, d, x, z] of [
    [W2 + 0.1, 0.025, 0, (D2 + 0.1) / 2],
    [W2 + 0.1, 0.025, 0, -(D2 + 0.1) / 2],
    [0.025, D2 + 0.1, (W2 + 0.1) / 2, 0],
    [0.025, D2 + 0.1, -(W2 + 0.1) / 2, 0],
  ]) {
    for (const yy of [RY + RH, RY + RH * 0.45]) {
      const r = box(w, 0.022, d, mats.bronze, 0.004);
      r.position.set(x, yy, z);
      ge.add(r);
    }
  }
  // 栏板上的小柱
  for (let i = 1; i < 8; i++) {
    const x = -(W2 + 0.1) / 2 + (i * (W2 + 0.1)) / 8;
    const bal = box(0.016, RH * 0.45, 0.016, mats.bronzeDark);
    bal.position.set(x, RY + RH * 0.22, (D2 + 0.1) / 2);
    ge.add(bal);
  }
  const mount = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 10, 48).rotateX(Math.PI / 2), mats.bronze);
  mount.position.y = RY + 0.05;
  ge.add(shadowed(mount));
  const mountFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.12, 16), mats.bronzeDark);
  mountFoot.position.y = RY + 0.06;
  ge.add(shadowed(mountFoot));

  // =====================================================================
  //  枢轮
  // =====================================================================
  const wheel = new THREE.Group();
  wheel.position.set(WX, WY, WZ);
  root.add(wheel);
  const RZ = 0.17; // 两片轮辋的半距
  const spokes = new THREE.InstancedMesh(new THREE.BoxGeometry(WR - 0.14, 0.045, 0.045), strapMat, 24);
  const partAt = new THREE.Matrix4();
  wheel.add(shadowed(spokes));
  for (const sz of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(WR - 0.12, 0.03, 10, 96), mats.bronze);
    rim.position.z = sz * RZ;
    wheel.add(shadowed(rim));
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(WR * 0.42, 0.022, 8, 64), mats.bronzeDark);
    rim2.position.z = sz * RZ;
    wheel.add(shadowed(rim2));
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      partAt.makeRotationZ(a).setPosition(Math.cos(a) * (WR - 0.14) * 0.5, Math.sin(a) * (WR - 0.14) * 0.5, sz * RZ);
      spokes.setMatrixAt(i + (sz > 0 ? 12 : 0), partAt);
    }
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, RZ * 2 + 0.12, 24).rotateX(Math.PI / 2), mats.bronze);
  wheel.add(shadowed(hub));
  for (const sz of [-1, 1]) {
    const boss = lathe(
      [
        [0, 0],
        [0.1, 0],
        [0.07, 0.06],
        [0, 0.08],
      ],
      mats.bronze,
      20,
    );
    boss.rotation.y = sz > 0 ? 0 : Math.PI;
    boss.position.z = sz * (RZ + 0.06);
    wheel.add(boss);
  }
  // 36 只水斗：铜包木，开口朝外；首斗朱漆
  const bucketGeo = new THREE.BoxGeometry(0.14, 0.12, RZ * 2 + 0.06);
  const lipGeo = new THREE.PlaneGeometry(0.11, RZ * 2).rotateX(-Math.PI / 2).translate(0, 0.0605, 0);
  const buckets = new THREE.InstancedMesh(bucketGeo, bucketMat, BUCKETS - 1);
  const lips = new THREE.InstancedMesh(lipGeo, darkInside, BUCKETS);
  const firstBucket = new THREE.Mesh(bucketGeo, redMat);
  wheel.add(shadowed(firstBucket), shadowed(buckets), lips);
  for (let i = 0; i < BUCKETS; i++) {
    const a = (i * Math.PI * 2) / BUCKETS;
    partAt.makeRotationZ(a - Math.PI / 2).setPosition(Math.cos(a) * (WR - 0.04), Math.sin(a) * (WR - 0.04), 0);
    if (i === 0) firstBucket.applyMatrix4(partAt);
    else buckets.setMatrixAt(i - 1, partAt);
    lips.setMatrixAt(i, partAt);
  }
  // 轴、轴后的链轮
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 12).rotateX(Math.PI / 2), mats.iron);
  axle.position.set(WX, WY, WZ - 0.2);
  root.add(axle);
  // 轮架：前后两副人字架
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const leg = box(0.08, WY - PL + 0.1, 0.08, mats.woodDark, 0.01);
      const len = Math.hypot(0.42, WY - PL);
      leg.scale.y = len / (WY - PL + 0.1);
      leg.position.set(WX + sx * 0.21, PL + (WY - PL) / 2, WZ + sz * (RZ + 0.17));
      leg.rotation.z = sx * Math.atan2(0.42, WY - PL);
      root.add(leg);
    }
    for (const sx of [-1, 1]) {
      const shoe = box(0.16, 0.08, 0.14, mats.bronzeDark, 0.01);
      shoe.position.set(WX + sx * 0.42, PL + 0.04, WZ + sz * (RZ + 0.17));
      root.add(shoe);
    }
    const bearing = box(0.2, 0.14, 0.12, mats.bronze, 0.02);
    bearing.position.set(WX, WY, WZ + sz * (RZ + 0.17));
    root.add(bearing);
  }

  // ---- 天衡：一根横杆，天关从右头垂下来挡斗
  const tianheng = new THREE.Group();
  const POST_X = WX - WR - 0.01; // 支柱贴着枢轮左沿后头：再往左就贴上木阁了
  const postH = WY + WR + 0.24; // 横梁压低：三壶的长窗和壶座上的名牌从正面看，不被它挡着
  const tpost = box(0.1, postH - PL, 0.1, mats.wood, 0.01);
  tpost.position.set(POST_X, PL + (postH - PL) / 2, WZ - 0.34);
  root.add(tpost);
  tianheng.position.set(POST_X, postH, WZ - 0.34);
  root.add(tianheng);
  const beam = box(1.75, 0.07, 0.07, strapMat, 0.01);
  beam.position.x = 0.55;
  tianheng.add(beam);
  const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 16).rotateX(Math.PI / 2), mats.bronze);
  tianheng.add(shadowed(pivot));
  // 天关（右头垂下）：脚停在水斗外沿的上方挡斗，不伸进斗圈。
  // 斗圈外沿 1.02，脚离轮轴约 1.09，天衡点头（±0.04 弧度）也碰不到斗；扳手的金头伸在轮面前头。
  const GUAN_LEN = 0.17;
  const guan = box(0.035, GUAN_LEN, 0.035, mats.bronze, 0.005);
  guan.position.set(WR + 0.19, -GUAN_LEN / 2, 0.22);
  tianheng.add(guan);
  const guanFoot = box(0.16, 0.035, 0.05, mats.bronze, 0.005);
  guanFoot.position.set(WR + 0.19, -GUAN_LEN, 0.22);
  tianheng.add(guanFoot);

  // ---- 龙口：平水壶出水，悬在轮顶偏左的水斗上，朝右下
  // 嘴尖正好在轮顶（x = WX）上方：冷玩时有人把首斗停在「龙头底下」，差了一格（原来嘴尖偏右 0.08，龙身又在左边）
  const LONG = new THREE.Vector3(WX - 0.4, WY + WR + 0.22, WZ);
  const dragon = new THREE.Group();
  dragon.position.copy(LONG);
  dragon.rotation.z = -0.45;
  root.add(dragon);
  {
    const neck = lathe(
      [
        [0.05, 0],
        [0.065, 0.1],
        [0.085, 0.2],
        [0.065, 0.28],
        [0, 0.3],
      ],
      mats.bronze,
      20,
    );
    neck.rotation.y = -Math.PI / 2; // 轴朝 -X：脖子在左，嘴朝右
    neck.position.x = 0.3;
    dragon.add(neck);
    const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 12).rotateZ(-Math.PI / 2), mats.bronze);
    jaw.position.set(0.37, -0.02, 0);
    dragon.add(shadowed(jaw));
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.12, 8), mats.gold);
      horn.position.set(0.06, 0.1, s * 0.035);
      horn.rotation.z = 0.9;
      dragon.add(horn);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), mats.gold);
      eye.position.set(0.18, 0.05, s * 0.05);
      dragon.add(eye);
      const whisker = box(0.12, 0.006, 0.006, mats.gold);
      whisker.position.set(0.36, -0.04, s * 0.05);
      whisker.rotation.z = -0.4;
      dragon.add(whisker);
    }
  }
  // 星壶壶底接出的水管，绕到龙颈后头
  {
    const a = new THREE.Vector3(POT_X[2], B0 + 0.04, POT_Z + POT_R);
    const b = new THREE.Vector3(LONG.x - 0.02, LONG.y + 0.02, WZ - 0.04);
    const mid = new THREE.Vector3(a.x, a.y - 0.05, (a.z + b.z) / 2);
    const curve = new THREE.CatmullRomCurve3([a, mid, b]);
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.028, 8, false), mats.bronzeDark);
    root.add(shadowed(pipe));
  }

  // ---- 天梯：枢轮轴后端的链轮 → 木阁报时轮轴的链轮
  const chain = new THREE.Group();
  const sprA = new THREE.Vector3(WX, WY, WZ - 0.45);
  const sprB = new THREE.Vector3(TX + W1 / 2 + 0.25, jiLun.position.y, sprA.z);
  for (const p of [sprA, sprB]) {
    const spr = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 18).rotateX(Math.PI / 2), mats.bronze);
    spr.position.copy(p);
    root.add(shadowed(spr));
  }
  {
    // 链：两条直段 + 两头半圈，一节一节
    const r = 0.14;
    const dir = new THREE.Vector3().subVectors(sprB, sprA);
    const L = dir.length();
    dir.normalize();
    const nrm = new THREE.Vector3(-dir.y, dir.x, 0);
    const pts: THREE.Vector3[] = [];
    const n = Math.round(L / 0.05);
    for (let i = 0; i <= n; i++) pts.push(sprA.clone().addScaledVector(dir, (L * i) / n).addScaledVector(nrm, r));
    for (let i = 1; i < 8; i++) {
      const a = Math.atan2(nrm.y, nrm.x) - (i * Math.PI) / 8;
      pts.push(sprB.clone().add(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)));
    }
    for (let i = n; i >= 0; i--) pts.push(sprA.clone().addScaledVector(dir, (L * i) / n).addScaledVector(nrm, -r));
    for (let i = 1; i < 8; i++) {
      const a = Math.atan2(-nrm.y, -nrm.x) - (i * Math.PI) / 8;
      pts.push(sprA.clone().add(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)));
    }
    const linkGeo = new THREE.TorusGeometry(0.026, 0.008, 6, 12);
    linkGeo.scale(1.35, 1, 1);
    const links = new THREE.InstancedMesh(linkGeo, mats.iron, pts.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    pts.forEach((p, i) => {
      const nx = pts[(i + 1) % pts.length];
      const ang = Math.atan2(nx.y - p.y, nx.x - p.x);
      e.set(i % 2 ? Math.PI / 2 : 0, 0, ang);
      // 先绕 X 转（相邻两节一横一竖），再沿链走向
      q.setFromEuler(new THREE.Euler(0, 0, ang)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(i % 2 ? Math.PI / 2 : 0, 0, 0)));
      m.compose(p, q, new THREE.Vector3(1, 1, 1));
      links.setMatrixAt(i, m);
    });
    links.castShadow = true;
    // 以大水轮那头的链轮为轴：摘开时整条链往下一垂，从报时轮的链轮上脱下来
    chain.position.copy(sprA);
    links.position.copy(sprA).negate();
    chain.add(links);
    root.add(chain);
  }

  // =====================================================================
  //  水路：三级阶台、三壶、共用刻度、天池、闸箱
  // =====================================================================
  // 阶台：每壶一根方墩，墩顶就是壶底
  POT_X.forEach((x, i) => {
    const top = B0 + POT_BASE[i] * U;
    // 四根立柱 + 两道横枨，不做实墩（实墩是一面红墙，挡掉阶台的层次）
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const leg = box(0.06, top - 0.02 - PL, 0.06, mats.woodDark, 0.01);
        leg.position.set(x + sx * 0.2, PL + (top - 0.02 - PL) / 2, POT_Z + sz * 0.22);
        root.add(leg);
        // 榫卯处的铜件：柱脚铜靴、柱头和两道横枨交接处一道铜箍
        const shoe = box(0.085, 0.05, 0.085, mats.bronze, 0.008);
        shoe.position.set(leg.position.x, PL + 0.025, leg.position.z);
        root.add(shoe);
        for (const yy of [PL + 0.35, top - 0.35, top - 0.07]) {
          const band = box(0.074, 0.03, 0.074, mats.bronzeDark, 0.005);
          band.position.set(leg.position.x, yy, leg.position.z);
          root.add(band);
        }
      }
    for (const yy of [PL + 0.35, top - 0.35]) {
      const rail = box(0.46, 0.05, 0.5, mats.woodDark, 0.01);
      rail.position.set(x, yy, POT_Z);
      rail.scale.set(1, 1, 0.12);
      rail.position.z = POT_Z + 0.22;
      root.add(rail);
    }
    const cap = box(0.54, 0.04, 0.6, mats.bronzeDark, 0.01);
    cap.position.set(x, top - 0.02, POT_Z);
    root.add(cap);
  });
  // 三壶后面一块素背板（刻度不画在这儿：离壶太远，斜着看对不上水面）
  const topAll = B0 + (POT_BASE[0] + POT_CAP[0]) * U;
  const boardH = topAll - B0 + 0.16;
  const BX = (POT_X[0] + POT_X[2]) / 2;
  const board = box(1.72, boardH, 0.04, mats.woodDark, 0.01);
  board.position.set(BX, B0 - 0.04 + boardH / 2, POT_Z - 0.32);
  root.add(board);
  // 共用刻度：星壶左边一根立尺，和三只壶的长窗在同一个面上，一格一道，双数刻字；红线在二
  {
    const top = 12 * U;
    const w = 0.17;
    const ruler = box(w, top + 0.16, 0.03, mats.woodDark, 0.008);
    ruler.position.set(RULER_X, B0 + top / 2, POT_FRONT - 0.02);
    root.add(ruler);
    const foot = box(0.05, B0 - PL, 0.05, mats.woodDark, 0.008);
    foot.position.set(RULER_X, PL + (B0 - PL) / 2, POT_FRONT - 0.03);
    root.add(foot);
    const ppu = 700;
    const c = document.createElement('canvas');
    c.width = Math.round(w * ppu);
    c.height = Math.round((top + 0.16) * ppu);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `600 ${Math.round(0.066 * ppu)}px ${FONT_KAI}`;
    const CN = ['〇', '二', '四', '六', '八', '十', '十二'];
    for (let k = 0; k <= 12; k++) {
      const y = c.height - (k * U + 0.08) * ppu;
      const long = k % 2 === 0;
      g.fillRect(c.width - (long ? 0.06 : 0.035) * ppu, y - 3, (long ? 0.06 : 0.035) * ppu, 6);
      if (long && k !== POT_MARK) g.fillText(CN[k / 2], k === 12 ? 1 : 0.03 * ppu, y);
    }
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, top + 0.16), glyphMat(c, 0xe9be68, 0.75));
    face.position.set(RULER_X, ruler.position.y, POT_FRONT - 0.004);
    root.add(face);
    const two = glyph('二', 0.08, 0.08, { font: FONT_KAI }, 0xe04a30, 1.2);
    two.position.set(RULER_X - 0.02, B0 + POT_MARK * U, POT_FRONT - 0.003);
    root.add(two);
    const line = box(0.06, 0.014, 0.008, redMat);
    line.position.set(RULER_X + w / 2 - 0.03, B0 + POT_MARK * U, POT_FRONT);
    root.add(line);
  }
  // 三壶：铜壶，敞口，朝前一条长窗，看得见里头的水面；窗沿一格一道金线
  const potWater: { body: THREE.Mesh; skin: THREE.Mesh }[] = [];
  const shownPots = [0, 0, 0];
  const HALF = 0.62; // 长窗的半角
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfd8d8, roughness: 0.08, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }); // 分两遍画会让阴影缓存每帧都重画
  const shell = mats.bronze.clone();
  shell.side = THREE.DoubleSide;
  shell.onBeforeCompile = mats.bronze.onBeforeCompile;
  shell.customProgramCacheKey = mats.bronze.customProgramCacheKey;
  /** 绕壶一圈里的一段（phi = 0 正对玩家） */
  const wallOf = (pts: [number, number][], from: number, len: number, mat: THREE.Material, seg = 36) =>
    new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, from, len), mat);
  const rail = POT_R + 0.003;
  POT_X.forEach((x, i) => {
    const y0 = B0 + POT_BASE[i] * U;
    const h = POT_CAP[i] * U;
    const pot = new THREE.Group();
    pot.position.set(x, y0, POT_Z);
    root.add(pot);
    // 壶身：除了长窗那一段，内外两层
    pot.add(
      wallOf([[POT_R, 0], [POT_R, h]], HALF, Math.PI * 2 - HALF * 2, shell),
      wallOf([[POT_R - 0.014, 0], [POT_R - 0.014, h]], HALF, Math.PI * 2 - HALF * 2, shell),
      wallOf([[0, -0.03], [POT_R + 0.02, -0.03], [POT_R + 0.02, -0.004], [0, -0.004]], 0, Math.PI * 2, shell, 48),
      wallOf([[POT_R - 0.014, h], [POT_R - 0.014, h + 0.03], [POT_R + 0.012, h + 0.034], [POT_R + 0.03, h + 0.016], [POT_R, h - 0.004]], 0, Math.PI * 2, shell, 48),
      wallOf([[POT_R - 0.004, 0], [POT_R - 0.004, h]], -HALF, HALF * 2, glass, 16),
    );
    // 窗沿两道金边，左右各一排刻度：一格一道
    for (const sx of [-1, 1]) {
      const edge = box(0.016, h, 0.016, mats.gold, 0.004);
      edge.position.set(Math.sin(sx * HALF) * rail, h / 2, Math.cos(HALF) * rail);
      pot.add(edge);
      for (let k = 1; k < POT_CAP[i]; k++) {
        const t = wallOf([[rail, k * U - 0.004], [rail, k * U + 0.004]], sx > 0 ? HALF - 0.2 : -HALF, 0.2, tickMat, 4);
        pot.add(t);
      }
    }
    // 星壶的红线：绕壶一道红箍，正好两格高
    if (i === 2) {
      const mark = new THREE.Mesh(new THREE.TorusGeometry(POT_R + 0.004, 0.0085, 8, 48).rotateX(Math.PI / 2), redMat);
      mark.position.y = POT_MARK * U;
      pot.add(mark);
    }
    // 壶名刻在壶座正面的一块铜牌上
    const tx = i === 2 ? x + 0.14 : x; // 星壶正面当中有出水管，名牌让到右边
    const tag = box(0.17, 0.12, 0.02, mats.bronzeDark, 0.006);
    tag.position.set(tx, y0 - 0.1, POT_Z + 0.305);
    root.add(tag);
    const nm = glyph(['日', '月', '星'][i], 0.1, 0.1, { font: FONT_SEAL }, 0xe9be68, 0.95);
    nm.position.set(tx, y0 - 0.1, POT_Z + 0.317);
    root.add(nm);
    // 水：一段圆柱（隔着窗看），顶上一片亮的水面
    const body = new THREE.Mesh(new THREE.CylinderGeometry(POT_R - 0.02, POT_R - 0.02, 1, 36, 1, true).translate(0, 0.5, 0), potBody);
    const skin = new THREE.Mesh(new THREE.CylinderGeometry(POT_R - 0.018, POT_R - 0.018, 0.008, 36), potSkin);
    body.renderOrder = 1;
    pot.add(body, skin);
    potWater.push({ body, skin });
  });
  // 退水壶：座右后角
  const sink = lathe(
    [
      [0, 0],
      [0.2, 0],
      [0.24, 0.12],
      [0.22, 0.24],
      [0.2, 0.25],
      [0, 0.25],
    ],
    mats.bronzeDark,
    32,
  );
  sink.rotation.x = -Math.PI / 2;
  sink.position.set(0.3, PL, -0.95);
  root.add(sink);

  // 天池：一只方铜槽，四根柱立在阶台后
  const tank = new THREE.Group();
  root.add(tank);
  const tw = TANK.w;
  const td = TANK.d;
  const th = TANK.y1 - TANK.y0;
  {
    const floor = box(tw, 0.04, td, strapMat, 0.01);
    floor.position.set(TANK.x, TANK.y0 + 0.02, TANK.z);
    tank.add(floor);
    for (const [w, d, x, z] of [
      [tw, 0.04, TANK.x, TANK.z + td / 2],
      [tw, 0.04, TANK.x, TANK.z - td / 2],
      [0.04, td, TANK.x + tw / 2, TANK.z],
      [0.04, td, TANK.x - tw / 2, TANK.z],
    ]) {
      const wall = box(w, th, d, bucketMat, 0.005);
      wall.position.set(x, TANK.y0 + th / 2, z);
      tank.add(wall);
    }
    // 沿口一圈压条，中间敞着（看得见池里）
    for (const [w, d, x, z] of [
      [tw + 0.08, 0.06, TANK.x, TANK.z + td / 2],
      [tw + 0.08, 0.06, TANK.x, TANK.z - td / 2],
      [0.06, td + 0.08, TANK.x + tw / 2, TANK.z],
      [0.06, td + 0.08, TANK.x - tw / 2, TANK.z],
    ]) {
      const lip = box(w, 0.035, d, mats.bronze, 0.008);
      lip.position.set(x, TANK.y1, z);
      tank.add(lip);
    }
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const col = box(0.07, TANK.y0 - PL, 0.07, mats.woodDark, 0.01);
      col.position.set(TANK.x + (sx * (tw - 0.1)) / 2, PL + (TANK.y0 - PL) / 2, TANK.z + (sz * (td + 0.1)) / 2);
      tank.add(col);
    }
  }
  // 天池里的水
  const tankWater = new THREE.Mesh(new THREE.PlaneGeometry(tw - 0.08, td - 0.08).rotateX(-Math.PI / 2), water);
  tankWater.position.set(TANK.x, TANK.y1 - 0.06, TANK.z);
  root.add(tankWater);
  // ---- 水闸的闸架：挂在天池左边。四根杆在 gate3.ts，这里是框、背板和撑脚
  {
    const { x, y, w, z } = HOUSE;
    const D = 0.12;
    const backing = new THREE.MeshStandardMaterial({ color: 0x16110d, roughness: 0.9 });
    const backP = box(w - 0.06, w - 0.06, 0.03, backing);
    backP.position.set(x, y, z - 0.075);
    root.add(backP);
    const skinP = box(w, w, 0.03, mats.woodDark, 0.01);
    skinP.position.set(x, y, z - 0.105);
    root.add(skinP);
    for (const sx of [-1, 1]) {
      const side = box(0.08, w, D, faceMat, 0.012);
      side.position.set(x + sx * (w / 2 - 0.04), y, z - 0.01);
      root.add(side);
      const tb = box(w + 0.06, 0.08, D + 0.02, faceMat, 0.012);
      tb.position.set(x, y + sx * (w / 2 - 0.04), z - 0.01);
      root.add(tb);
      // 内沿一圈金线
      const g1 = box(0.008, w - 0.16, 0.008, mats.gold);
      g1.position.set(x + sx * (w / 2 - 0.082), y, z + 0.05);
      const g2 = box(w - 0.16, 0.008, 0.008, mats.gold);
      g2.position.set(x, y + sx * (w / 2 - 0.082), z + 0.05);
      root.add(g1, g2);
      for (const sy of [-1, 1]) {
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 8), mats.gold);
        boss.position.set(x + sx * (w / 2 - 0.04), y + sy * (w / 2 - 0.04), z + 0.06);
        root.add(boss);
      }
      const y0 = y - w / 2;
      const brace = box(0.05, 0.05, 0.6, mats.bronzeDark, 0.01);
      brace.position.set(x + sx * 0.36, y0 + 0.06, z - 0.42);
      root.add(brace);
      const strut = box(0.05, y0 - B0 + 0.1, 0.05, mats.woodDark, 0.01);
      strut.position.set(x + sx * 0.36, B0 + (y0 - B0 + 0.1) / 2, z - 0.7);
      root.add(strut);
    }
  }
  // 闸板：天池正面左端的一块铜板，挡着一道出水口；金头的杆抬到顶，它才提过口子（抬一档还盖着）
  const GATE_Y = TANK.y0 + 0.13;
  const holeP = box(0.16, 0.05, 0.02, new THREE.MeshBasicMaterial({ color: 0x030506 }));
  holeP.position.set(GATE_X, TANK.y0 + 0.13, TANK.z + td / 2 + 0.014);
  root.add(holeP);
  const gate = box(0.22, 0.25, 0.024, mats.gold, 0.006);
  gate.position.set(GATE_X, GATE_Y, TANK.z + td / 2 + 0.036);
  root.add(gate);
  for (const sx of [-1, 1]) {
    const guide = box(0.03, 0.42, 0.05, mats.bronzeDark, 0.006);
    guide.position.set(GATE_X + sx * 0.13, TANK.y0 + 0.2, TANK.z + td / 2 + 0.034);
    root.add(guide);
  }
  // 出水的弯铜管：从天池底下斜着伸到月壶口上
  const mouthP = new THREE.Vector3(POT_X[1] + 0.05, B0 + (POT_BASE[1] + POT_CAP[1]) * U + 0.13, POT_Z + 0.02);
  {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(GATE_X - 0.02, TANK.y0 + 0.03, TANK.z + 0.24),
      new THREE.Vector3(GATE_X - 0.04, TANK.y0 - 0.1, TANK.z + 0.22),
      new THREE.Vector3((GATE_X + mouthP.x) / 2 - 0.02, (TANK.y0 + mouthP.y) / 2 - 0.02, TANK.z + 0.12),
      new THREE.Vector3(mouthP.x + 0.02, mouthP.y + 0.08, mouthP.z),
      mouthP,
    ]);
    root.add(shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.036, 12, false), mats.bronze)));
    const lipR = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.01, 8, 24).rotateX(Math.PI / 2), mats.gold);
    lipR.position.copy(mouthP);
    root.add(lipR);
  }
  // 一道水：管口落进月壶
  const streamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.75, 0.85), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const s1 = new THREE.Vector3(mouthP.x, B0 + POT_BASE[1] * U + 0.02, mouthP.z);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, mouthP.y - s1.y, 10, 1, true), streamMat);
  stream.position.copy(mouthP).add(s1).multiplyScalar(0.5);
  stream.visible = false;
  root.add(stream);

  // =====================================================================
  //  点了就凑近的范围
  // =====================================================================
  const zbox = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };
  const zone = zbox(4.8, 5.2, 3.0, 0.1, 2.6, -0.1);
  const zonePots = zbox(2.3, 1.3, 0.9, 1.5, B0 + 0.5, POT_Z);
  const zoneGate = zbox(1.9, 1.7, 0.6, HOUSE.x + 0.05, HOUSE.y + 0.15, HOUSE.z);
  const zoneEsc = zbox(2.6, 2.45, 1.0, WX + 0.1, WY + 0.05, WZ + 0.05);
  // 止轮签插在天衡上，高出上面这只盒子：对上了时以后红穗一明一暗地招人，在全景里点它却进不了「枢轮天衡」
  // （浏览器验证 2026-12-12）。只在签那一小块往上补一只盒子，不往右伸，免得抢了后面壶架的点击
  {
    const pinZone = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.95, 0.5), new THREE.MeshBasicMaterial());
    pinZone.position.set(0.06 - zoneEsc.position.x, 3.22 - zoneEsc.position.y, -0.05 - zoneEsc.position.z);
    zoneEsc.add(pinZone);
  }
  const zoneGe = zbox(W1 + 0.5, Y2 + 0.5, D1 + 0.4, TX, (Y2 + 0.5) / 2, TZ);

  shadowed(root);
  // 贴在面上的字、长窗的玻璃、刻度这类小片不投影：看不出来，水一动就要跟着重画
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.computeBoundingSphere();
    const mat = m.material as THREE.Material;
    if (mat.transparent || mat instanceof THREE.MeshBasicMaterial || m.geometry.boundingSphere!.radius < 0.035) m.castShadow = false;
  });
  // 加色的、刻字的不投影
  stream.castShadow = false;

  // =====================================================================
  //  状态
  // =====================================================================
  const setGate = (dy: number) => {
    gate.position.y = GATE_Y + dy;
  };
  const setTank = (k: number) => {
    tankWater.visible = k > 0.01;
    tankWater.position.y = TANK.y0 + 0.05 + (th - 0.11) * k;
  };
  const setStream = (k: number) => {
    stream.visible = k > 0.01;
    streamMat.opacity = 0.55 * k;
  };
  const setPots = (lv: readonly number[]) => {
    lv.forEach((v, i) => {
      shownPots[i] = v;
      const { body, skin } = potWater[i];
      body.visible = skin.visible = v > 0.02;
      body.scale.y = Math.max(0.001, v * U);
      skin.position.y = v * U;
    });
  };
  const surface = (i: number) => B0 + (POT_BASE[i] + shownPots[i]) * U;
  setPots([0, 0, 0]);
  setTank(1);

  const at = {
    whole: new THREE.Vector3(0.15, 2.45, 0),
    pots: new THREE.Vector3((POT_X[0] + POT_X[2]) / 2 - 0.08, B0 + 0.55, POT_FRONT),
    gate: new THREE.Vector3(HOUSE.x, HOUSE.y, HOUSE.z),
  };

  let streamT = 0;
  const update = (dt: number) => {
    if (stream.visible) {
      streamT += dt;
      stream.scale.x = stream.scale.z = 1 + 0.12 * Math.sin(streamT * 23);
    }
  };

  return {
    root,
    zone,
    zonePots,
    zoneGate,
    zoneEsc,
    zoneGe,
    at,
    setGate,
    setTank,
    setStream,
    setPots,
    surface,
    wheel,
    jiLun,
    tianheng,
    guan,
    chain,
    mouth: new THREE.Vector3(WX, WY + WR + 0.01, WZ),
    sinkMouth: new THREE.Vector3(0.3, PL + 0.25, -0.95),
    update,
  };
}
