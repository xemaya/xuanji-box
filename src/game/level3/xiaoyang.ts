import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, FONT_KAI, FONT_SEAL, gearGeometry, lathe, shadowed, textCanvas, variant, type TextOpts } from '../mats';
import { wait } from '../../engine/tween';
import { fuse, Pile, place, stock } from './craft3';
import { POT_BASE, POT_CAP, POT_MARK, SYNC_S } from './logic';
import { PL, TX, TZ, W1, D1, H1, Y1, W2, D2, Y2B, H2, Y2, JI, WX, WY, WZ, WR, BUCKETS, U, B0, POT_X, POT_Z, POT_R, POT_FRONT, RULER_X, TANK, HOUSE, GATE_X } from './size3';
import { hourPicture } from './pictures3';
import { buildSlab, stoneMat, type Basin, type Slab } from './stone3';
import { useL3Tex } from './tex3';
import { buildWater, Pour, type PotWater } from './water3';
import { buildWheel } from './wheel3';
import { buildBoard, buildDragon, buildHouse, buildPots, buildStands, buildTank } from './works3';

/**
 * 水运仪象台小样（第三关主角器物）。苏颂、韩公廉《新仪象法要》的水运仪象台，师父在案角做的一具小样，
 * 留水路、枢轮天衡、天梯、木阁报时；浑仪、浑象砍掉，顶台空着（第八关的一处托）。
 *
 * 局部坐标：+Z 朝外（正面），+Y 朝上；单位和匣子一样（约等于分米）。
 *   左：木阁（两层 + 顶台），楹柱夹着敞开的阁门，门里是报时轮（十二幅小画）；
 *   右前：枢轮（36 斗）、天衡、龙口；枢轮轴后端一枚链轮，天梯（链）连到木阁的报时轮；
 *   右后：三级阶台上日、月、星三壶，朝前各开一条长窗；最高处天池，水闸的闸架挂在天池左边。
 *
 * 木作铜作的手法在 craft3.ts，枢轮 wheel3.ts，三壶、阶台、天池、闸架、龙头 works3.ts / dragon3.ts，石座面 stone3.ts，水 water3.ts。
 * 会动的机关各自一个模块：闸架上的四根杆 gate3.ts，渴乌和三壶 pots3.ts，扳手、链子、金针 sync3.ts，木人 muren3.ts。
 */

export * from './size3';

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
  /** 开闸、断流：闸口 → 小铜斗 → 弯管 → 月壶 */
  pour(on: boolean): Promise<void>;
  /** 三壶水量（格，可带小数） */
  setPots(level: readonly number[]): void;
  /** 第 i 只壶眼下画着的水面高（局部 y） */
  surface(i: number): number;
  /** 三壶里的水：滴一滴、晃一下 */
  water: PotWater[];
  /** 轮顶那只斗：接着水没有，离停稳的那一格还差多少格 */
  bucket(on: boolean, k: number): void;
  /** 一滴落进轮顶的斗 */
  bucketDrop(): void;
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
  const tubMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.2, 1.08, 0.95), roughness: 0.5, metalness: 0.35 });
  useL3Tex(tubMat, 'l3_bucket', { repeat: [0.5, 0.5], bump: 0.01 });
  // 闸架的框：雷纹铜板，压暗，好让框里的四根杆跳出来
  const faceMat = new THREE.MeshStandardMaterial({ map: mats.tex.bronze, color: new THREE.Color(0.62, 0.5, 0.36), metalness: 1, roughness: 0.5 });
  useL3Tex(faceMat, 'l3_drum', { repeat: [1, 1], bump: 0.03 });
  // 「红的对着针」：红斗、红框、壶上的红线是同一种红，自己带一点光，暗处也认得
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc02a1c, emissive: 0xa82012, emissiveIntensity: 0.75, roughness: 0.42 });
  const tileMat = new THREE.MeshStandardMaterial({ color: 0x23201d, roughness: 0.62, metalness: 0.15 });
  const darkInside = new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 1 });
  const tickMat = new THREE.MeshStandardMaterial({ color: 0xe9be68, emissive: 0xd8a850, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.4 });
  // 三堆料：座上不动的（溅着水的地方发黑、长铜绿）、干爽处的、壶身
  const st = stock(
    mats,
    'root',
    `float wetAt(vec3 p) {
  float w = 0.95 * smoothstep(0.62, 0.0, p.y - 0.3) * smoothstep(1.7, 0.7, distance(p.xz, vec2(0.95, 0.0)));
  float top = p.x > 1.83 ? 3.35 : (p.x > 1.26 ? 3.05 : 2.75);
  float under = step(p.y, top) * step(p.z, -0.55) * step(0.66, p.x);
  w = max(w, 0.72 * under * smoothstep(0.75, 0.0, top - p.y));
  return max(w, 0.7 * step(p.x, 1.16) * step(0.3, p.x) * step(-0.75, p.z) * step(2.55, p.y) * smoothstep(2.86, 2.72, p.y));
}`,
  );
  const dry = stock(mats, 'dry', 'float wetAt(vec3 p) { return 0.0; }');
  const pile = new Pile();

  // =====================================================================
  //  座
  // =====================================================================
  const base = box(4.7, PL - 0.06, 2.9, mats.wood, 0.05);
  base.position.set(0.1, (PL - 0.06) / 2 + 0.06, -0.1);
  root.add(base);
  // 座面：一块青石，轮底一方浅池，沟通到退水壶
  const slab: Slab = { x: 0.1, z: -0.1, w: 4.72, d: 2.92, y: PL + 0.005 };
  const basin: Basin = { x: WX, z: WZ, w: 1.46, d: 0.46, to: [0.3, -0.95] };
  root.add(buildSlab(slab, basin, stoneMat(slab, basin)));
  // 石面底下压一道铜线脚
  pile.block(st.hoop, [4.78, 0.03, 2.98], [0.1, PL - 0.062, -0.1], { c: 0.008 });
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
  // 十二幅画拼在一张图上，一次画完。第 0 幅在正上方，往后一幅顺着排；轮子每走一格，后一幅转到针下
  {
    const PX = 256;
    const sheet = document.createElement('canvas');
    sheet.width = PX * 4;
    sheet.height = PX * 3;
    const g = sheet.getContext('2d')!;
    const pics = new Pile();
    const face = new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 0.42, roughness: 0.55 });
    const rings = new Pile();
    for (let i = 0; i < SYNC_S; i++) {
      const a = Math.PI / 2 - (i * Math.PI * 2) / SYNC_S;
      const [cx, cy] = [i % 4, Math.floor(i / 4)];
      g.drawImage(hourPicture(i), cx * PX, cy * PX);
      const geo = new THREE.CircleGeometry(0.1, 32);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (cx + 0.5 + (uv.getX(k) - 0.5) * 0.985) / 4, 1 - (cy + 0.5 - (uv.getY(k) - 0.5) * 0.985) / 3);
      const [x, y] = [Math.cos(a) * 0.475, Math.sin(a) * 0.475];
      pics.add(face, geo, place([x, y, 0.03], [0, 0, a - Math.PI / 2]));
      rings.hoop(i ? mats.bronze : redMat, i ? 0.103 : 0.108, i ? 0.008 : 0.02, [x, y, i ? 0.032 : 0.036], 'z', 36);
      // 两幅之间一颗小钉
      const m = a - Math.PI / SYNC_S;
      rings.nail(mats.gold, 0.0085, [Math.cos(m) * 0.475, Math.sin(m) * 0.475, 0.026], 'z');
    }
    face.map = face.emissiveMap = canvasTex(sheet);
    // 盘面错两道金线，正中一朵八瓣的铜花
    for (const r of [0.355, 0.342, 0.592]) rings.hoop(mats.gold, r, r > 0.35 && r < 0.4 ? 0.0045 : 0.0025, [0, 0, 0.026], 'z', 96, 6);
    rings.turned(mats.bronze, [[0.115, 0.024], [0.115, 0.034], [0.104, 0.04], [0.07, 0.042], [0.062, 0.06], [0.05, 0.072], [0.03, 0.078], [0, 0.08]], [0, 0, 0], 'z', 32);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      rings.ball(mats.bronze, 1, [Math.cos(a) * 0.133, Math.sin(a) * 0.133, 0.026], [0.046, 0.043, 0.012], [0, 0, a]);
      rings.nail(mats.gold, 0.008, [Math.cos(a + 0.39) * 0.09, Math.sin(a + 0.39) * 0.09, 0.041], 'z');
    }
    pics.build(jiLun);
    rings.build(jiLun);
  }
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
  const frame = box(W2 - 0.26, H2 - 0.16, 0.04, variant(dry.timber, { color: new THREE.Color(0.5, 0.5, 0.46), roughness: 0.9 }), 0.01);
  frame.position.set(0, Y2B + H2 / 2, D2 / 2 - 0.0);
  ge.add(frame);
  const st2Lat = new THREE.Mesh(new THREE.PlaneGeometry(W2 - 0.34, H2 - 0.24), glyphMat(latticeCanvas(W2 - 0.34, H2 - 0.24), 0xa88446, 0.2));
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
  const wheel = buildWheel(mats, pile, st);
  root.add(wheel);

  // ---- 天衡：一根横杆，天关从右头垂下来挡斗
  const tianheng = new THREE.Group();
  const POST_X = WX - WR - 0.01; // 支柱贴着枢轮左沿后头：再往左就贴上木阁了
  const postH = WY + WR + 0.24; // 横梁压低：三壶的长窗和壶座上的名牌从正面看，不被它挡着
  {
    const z = WZ - 0.34;
    pile.block(st.timber, [0.1, postH - PL - 0.06, 0.1], [POST_X, PL + (postH - PL - 0.06) / 2, z], { c: 0.01 });
    pile.block(st.cast, [0.18, 0.026, 0.18], [POST_X, PL + 0.018, z], { c: 0.007 });
    pile.block(st.cast, [0.13, 0.07, 0.13], [POST_X, PL + 0.062, z], { c: 0.01 });
    for (const y of [PL + 0.75, WY + 0.2, postH - 0.34]) {
      pile.block(st.hoop, [0.116, 0.03, 0.116], [POST_X, y, z], { c: 0.004 });
      pile.nail(st.cast, 0.0095, [POST_X, y, z + 0.058], 'z');
    }
    // 柱脚两根斜撑，榫进柱身
    for (const f of [-1, 1]) pile.block(st.timber, [0.05, 0.42, 0.045], [POST_X, PL + 0.18, z + f * 0.13], { rot: [-f * 0.62, 0, 0], c: 0.006 });
    // 柱头一只铜叉，夹着横梁的轴
    pile.block(st.cast, [0.122, 0.05, 0.122], [POST_X, postH - 0.082, z], { c: 0.008 });
    for (const f of [-1, 1]) pile.block(st.cast, [0.086, 0.13, 0.016], [POST_X, postH - 0.012, z + f * 0.053], { c: 0.006, shape: (v) => (v.x *= 0.8 - v.y * 2.4) });
  }
  tianheng.position.set(POST_X, postH, WZ - 0.34);
  root.add(tianheng);
  {
    // 横梁：支点处最厚，两头收细；三道铜箍，两头包铜，左头坠一只铜权
    const b = new Pile();
    const span = (x0: number, x1: number, h0: number, h1: number) =>
      b.block(dry.timber, [x1 - x0, 0.08, 0.066], [(x0 + x1) / 2, 0, 0], { c: 0.007, shape: (v) => (v.y *= (h0 + (h1 - h0) * (v.x / (x1 - x0) + 0.5)) / 0.08) });
    span(-0.325, 0, 0.056, 0.08);
    span(0, 1.425, 0.08, 0.05);
    for (const [x, h] of [[-0.31, 0.066], [-0.16, 0.08], [0.3, 0.084], [0.72, 0.076], [1.06, 0.07], [1.41, 0.062]]) b.block(x < -0.3 || x > 1.4 ? dry.cast : dry.hoop, [x < -0.3 || x > 1.4 ? 0.042 : 0.03, h, 0.078], [x, 0, 0], { c: 0.004 });
    b.turned(dry.cast, [[0, -0.075], [0.034, -0.075], [0.04, -0.07], [0.04, 0.07], [0.034, 0.075], [0.014, 0.078], [0, 0.086]], [0, 0, 0], 'z', 20);
    // 插竹签的铜鼻
    b.block(dry.cast, [0.066, 0.046, 0.05], [0.12, 0, 0.056], { c: 0.008 });
    // 铜权
    b.rod(dry.hoop, 0.005, 0.07, [-0.26, -0.06, 0], 'y', 6);
    b.turned(dry.cast, [[0, -0.19], [0.036, -0.19], [0.046, -0.178], [0.05, -0.15], [0.042, -0.122], [0.024, -0.106], [0.014, -0.1], [0.014, -0.09], [0, -0.088]], [-0.26, 0, 0], 'y', 24);
    b.build(tianheng);
  }
  // 天关（右头垂下）：脚停在水斗外沿的上方挡斗，不伸进斗圈。
  // 斗圈外沿 1.02，脚离轮轴约 1.09，天衡点头（±0.04 弧度）也碰不到斗；扳手的金头伸在轮面前头。
  const GUAN_LEN = 0.17;
  const guan = box(0.035, GUAN_LEN, 0.035, mats.bronze, 0.005);
  guan.position.set(WR + 0.19, -GUAN_LEN / 2, 0.22);
  tianheng.add(guan);
  const guanFoot = box(0.16, 0.035, 0.05, mats.bronze, 0.005);
  guanFoot.position.set(WR + 0.19, -GUAN_LEN, 0.22);
  tianheng.add(guanFoot);

  // ---- 龙口：星壶出水，悬在轮顶那只水斗上（dragon3.ts）
  const mouth = buildDragon(pile, st);

  // ---- 天梯：枢轮轴后端的链轮 → 木阁报时轮轴的链轮
  const chain = new THREE.Group();
  const sprA = new THREE.Vector3(WX, WY, WZ - 0.45);
  const sprB = new THREE.Vector3(TX + W1 / 2 + 0.25, jiLun.position.y, sprA.z);
  for (const p of [sprA, sprB]) {
    pile.add(dry.cast, gearGeometry(14, 0.118, 0.03, 0.03), place([p.x, p.y, p.z]));
    pile.turned(dry.hoop, [[0.03, -0.034], [0.052, -0.034], [0.052, 0.034], [0.03, 0.034]], [p.x, p.y, p.z], 'z', 20);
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
  buildStands(pile, st);
  // 三壶后面一块素背板（刻度不画在这儿：离壶太远，斜着看对不上水面）
  buildBoard(pile, st, (POT_X[0] + POT_X[2]) / 2, 1.72, (POT_BASE[0] + POT_CAP[0]) * U + 0.16);
  // 共用刻度：星壶左边一根立尺，和三只壶的长窗在同一个面上，一格一道，双数刻字；红线在二
  {
    const top = 12 * U;
    const w = 0.17;
    const ruler = box(w, top + 0.16, 0.03, mats.woodDark, 0.008);
    ruler.position.set(RULER_X, B0 + top / 2, POT_FRONT - 0.02);
    root.add(ruler);
    pile.block(st.timber, [0.055, B0 - PL - 0.02, 0.055], [RULER_X, PL + (B0 - PL) / 2, POT_FRONT - 0.035], { c: 0.007 });
    pile.block(st.cast, [0.11, 0.05, 0.11], [RULER_X, PL + 0.03, POT_FRONT - 0.035], { c: 0.008 });
    // 尺两头包铜
    for (const y of [B0 - 0.088, B0 + top + 0.088]) {
      pile.block(dry.cast, [w + 0.022, 0.034, 0.048], [RULER_X, y, POT_FRONT - 0.02], { c: 0.006 });
      pile.nail(mats.gold, 0.009, [RULER_X, y, POT_FRONT + 0.004], 'z');
    }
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
  const wall = variant(st.cast, { side: THREE.DoubleSide });
  wall.userData.grain = 1.7;
  buildPots(mats, root, pile, st, wall, tickMat);
  {
    // 星壶的红线：绕壶一道红箍，正好两格高
    const mark = new THREE.Mesh(new THREE.TorusGeometry(POT_R + 0.004, 0.0085, 8, 48).rotateX(Math.PI / 2), redMat);
    mark.position.set(POT_X[2], B0 + POT_MARK * U, POT_Z);
    root.add(mark);
  }
  POT_X.forEach((x, i) => {
    // 壶名刻在壶座正面的一块铜牌上
    const y = B0 + POT_BASE[i] * U - 0.1;
    const tx = i === 2 ? x + 0.14 : x; // 星壶正面当中有出水管，名牌让到右边
    pile.block(dry.hoop, [0.18, 0.125, 0.02], [tx, y, POT_Z + 0.305], { c: 0.005 });
    for (const f of [-1, 1]) pile.nail(mats.gold, 0.0055, [tx + f * 0.077, y, POT_Z + 0.315], 'z');
    const nm = glyph(['日', '月', '星'][i], 0.1, 0.1, { font: FONT_SEAL }, 0xe9be68, 0.95);
    nm.position.set(tx, y, POT_Z + 0.317);
    root.add(nm);
  });
  const shownPots = [0, 0, 0];
  // 退水壶：座右后角
  pile.turned(st.cast, [[0, 0], [0.17, 0], [0.18, 0.012], [0.165, 0.03], [0.205, 0.07], [0.238, 0.12], [0.232, 0.18], [0.2, 0.222], [0.196, 0.236], [0.222, 0.25], [0.22, 0.262], [0.19, 0.262], [0.176, 0.24], [0.19, 0.2], [0.2, 0.12], [0, 0.05]], [0.3, PL, -0.95], 'y', 36);
  for (const y of [0.09, 0.15]) pile.hoop(st.cast, y > 0.1 ? 0.238 : 0.224, 0.006, [0.3, PL + y, -0.95], 'y', 40, 6);

  // 天池、水闸的闸架。四根杆在 gate3.ts
  const spout = buildTank(pile, st, tubMat);
  buildHouse(pile, st, faceMat);

  // 闸板：天池正面左端的一块铜板，挡着一道出水口；金头的杆抬到顶，它才提过口子（抬一档还盖着）
  const GATE_Y = TANK.y0 + 0.13;
  const front = TANK.z + TANK.d / 2;
  const holeP = box(0.16, 0.05, 0.02, new THREE.MeshBasicMaterial({ color: 0x030506 }));
  holeP.position.set(GATE_X, TANK.y0 + 0.13, front + 0.014);
  root.add(holeP);
  const gate = new THREE.Group();
  gate.position.set(GATE_X, GATE_Y, front + 0.036);
  root.add(gate);
  {
    const b = new Pile();
    b.block(mats.bronze, [0.21, 0.24, 0.016], [0, 0, 0], { c: 0.004 });
    for (const f of [-1, 1]) {
      b.block(dry.hoop, [0.018, 0.25, 0.024], [f * 0.1, 0, 0], { c: 0.004 });
      b.block(dry.hoop, [0.22, 0.018, 0.024], [0, f * 0.116, 0], { c: 0.004 });
      for (const g of [-1, 1]) b.nail(mats.gold, 0.008, [f * 0.072, g * 0.088, 0.008], 'z');
    }
    // 正中一只衔环的钮
    b.nail(mats.gold, 0.026, [0, 0.03, 0.008], 'z');
    b.hoop(mats.gold, 0.034, 0.0055, [0, -0.004, 0.02], 'z', 28, 7);
    b.build(gate);
  }

  // 不动的都攒齐了，并成一种料一件；阁里的雕花、瓦、栏杆另并
  pile.build(root);
  fuse(jiLun);
  fuse(ge, [jiLun]);
  fuse(root, [ge, wheel, tianheng, chain, gate]);

  // =====================================================================
  //  水
  // =====================================================================
  const water = buildWater(root);
  // 闸口喷进小铜斗，再从弯管口落进月壶
  const sluice = new Pour(root, 0.026).along([spout.hole, spout.hole.clone().add(new THREE.Vector3(0, -0.02, 0.045)), spout.cup.clone().add(new THREE.Vector3(0, 0.06, 0)), spout.cup]);
  const MOON = 1;
  const fall = new Pour(root, 0.028).down(spout.mouth.clone().add(new THREE.Vector3(0, 0.01, 0)), () => water.pots[MOON].y(), () =>
    water.pots[MOON].drop(0.05 + (Math.random() - 0.5) * 0.03, 0.02 + (Math.random() - 0.5) * 0.03, 2.2),
  );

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

  // =====================================================================
  //  状态
  // =====================================================================
  const setGate = (dy: number) => {
    gate.position.y = GATE_Y + dy;
  };
  const setPots = (lv: readonly number[]) => {
    lv.forEach((v, i) => {
      shownPots[i] = v;
      water.pots[i].set(v);
    });
  };
  const pour = async (on: boolean) => {
    if (on) {
      void sluice.open(0.16);
      await wait(0.32);
      await fall.open(0.2);
    } else {
      void sluice.close(0.2);
      await wait(0.3);
      await fall.close(0.2);
      water.pots[MOON].slosh(0.05, 0.4);
    }
  };
  const surface = (i: number) => B0 + (POT_BASE[i] + shownPots[i]) * U;
  setPots([0, 0, 0]);
  water.tank(1);

  const at = {
    whole: new THREE.Vector3(0.15, 2.45, 0),
    pots: new THREE.Vector3((POT_X[0] + POT_X[2]) / 2 - 0.08, B0 + 0.55, POT_FRONT),
    gate: new THREE.Vector3(HOUSE.x, HOUSE.y, HOUSE.z),
  };

  const update = (dt: number, t: number) => {
    water.tick(dt, t);
    sluice.tick(t);
    fall.tick(t);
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
    setTank: water.tank,
    pour,
    water: water.pots,
    bucket: water.bucket,
    bucketDrop: water.bucketDrop,
    setPots,
    surface,
    wheel,
    jiLun,
    tianheng,
    guan,
    chain,
    mouth,
    sinkMouth: new THREE.Vector3(0.3, PL + 0.25, -0.95),
    update,
  };
}
