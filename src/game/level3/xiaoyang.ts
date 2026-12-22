import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, FONT_KAI, FONT_SEAL, hitMat, lathe, shadowed, textCanvas, type TextOpts } from '../mats';
import { BAGUA, POT_BASE, POT_CAP, POT_MARK, TILE_POOL, TRIGRAM_LINES, XIANG, XIAOXI_NAME, ZHI, ZHI_ALIAS } from './logic';
import { useL3Tex } from './tex3';

/**
 * 水运仪象台小样（第三关主角器物）。苏颂、韩公廉《新仪象法要》的水运仪象台，师父在案角做的一具小样，
 * 留水路、枢轮天衡、天梯、木阁报时两层；浑仪、浑象砍掉，顶台空着（第十关伏笔）。
 *
 * 局部坐标：+Z 朝外（正面），+Y 朝上；单位和匣子一样（约等于分米）。
 *   左：木阁（两层 + 顶台），楹柱夹着阁门，门里是司辰机轮；
 *   右前：枢轮（36 斗）、天衡、龙口；枢轮轴后端一枚链轮，天梯（链）连到木阁机轮；
 *   右后：三级阶台上日、月、星三壶，背板一把共用的高度刻度（诚实条件 6）；最高处天池，闸箱挂在天池正面。
 *
 * G3：小样整体、天池闸卦轮做到成品；三壶、对时、卦牌、时牌只有形，没有接机关（G4）。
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
// ---- 枢轮
export const WX = 0.95;
export const WY = PL + 1.3;
export const WZ = 0.22;
export const WR = 1.0;
export const BUCKETS = 36;
/**
 * 卦轮上卦名的排法：-1 = 窗里自上而下是先天次序（上邻是前一卦、下邻是后一卦，和竖着读字的方向一致）；
 * 1 = 旧排法（后一卦在上，窗里自上而下读出来是倒的——「卦轮往卦序的反方向转」就是这么来的，见 L3 reviews/coldplay-2026-12-12-fixes.md）。
 * level3.ts 的转角和点 / 拖的方向都跟着它走，改回旧排法只改这一个数。
 */
export const DRUM_READ: 1 | -1 = -1;
// ---- 三壶（一格的高）
export const U = 0.1;
export const B0 = 2.55; // 星壶壶底
export const POT_X = [2.12, 1.55, 0.98]; // 日、月、星
export const POT_Z = -0.92;
export const POT_R = 0.21;
// ---- 天池（正压在日壶上头）与闸箱（挂在天池左边，不挡池里）
export const TANK = { x: 2.14, z: -0.92, w: 0.74, d: 0.7, y0: 3.92, y1: 4.24 };
export const HOUSE = { x: 1.22, w: 0.86, y0: 3.62, y1: 4.5, z: -0.5 }; // z 是闸箱正面
const DRUM_R = 0.165;
const DRUM_L = 0.36;
const DRUM_Y = [4.22, 3.88]; // 上轮、下轮
const DRUM_X = 1.12;
const KNOB = { x: 1.5, y: 4.05 };

export interface Xiaoyang {
  root: THREE.Group;
  /** 点了就凑近的范围：整具、水路、擒纵、木阁 */
  zone: THREE.Mesh;
  zoneWater: THREE.Mesh;
  zoneEsc: THREE.Mesh;
  zoneGe: THREE.Mesh;
  /** 机位要对准的几处（局部坐标） */
  at: { whole: THREE.Vector3; water: THREE.Vector3; gate: THREE.Vector3; tank: THREE.Vector3; esc: THREE.Vector3; ge: THREE.Vector3 };
  /** 天池闸：两只卦轮（rotation.x = 格 × π/4 时第「格」个卦名朝前） */
  drums: [THREE.Group, THREE.Group];
  drumHits: [THREE.Mesh, THREE.Mesh];
  knob: THREE.Group;
  knobHit: THREE.Mesh;
  /** 0 关着 … 1 提起来 */
  setGate(k: number): void;
  /** 天池里的水：1 满，0 放干 */
  setTank(k: number): void;
  /** 闸口那一道水：0..1 */
  setStream(k: number): void;
  /** 池底卦牌（闸开之前不可见：诚实条件 2） */
  tiles: THREE.Group;
  tilesHit: THREE.Mesh;
  /** 三壶水量（格，可带小数） */
  setPots(level: readonly number[]): void;
  pillars: THREE.Mesh[];
  /** 楹柱正面的位置（局部），镜下的《冬至吟》贴在这里 */
  pillarFace: THREE.Vector3[];
  wheel: THREE.Group;
  jiLun: THREE.Group;
  /** 天衡（绕支点转）、枢权（挂在右头）、权杆、天关（左头垂下） */
  tianheng: THREE.Group;
  weight: THREE.Object3D;
  wRod: THREE.Mesh;
  guan: THREE.Mesh;
  /** 天梯链 */
  chain: THREE.InstancedMesh;
  /** 龙口出水处（局部） */
  mouth: THREE.Vector3;
  /** 退水壶口（局部） */
  sinkMouth: THREE.Vector3;
  /** 时牌一层的正面 z（局部，木阁里） */
  shipaiZ: number;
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
//  砚屏：庖羲画卦（案头，常显）
// =====================================================================

/** 砚屏的字和爻：白色，叠在 AI 端石屏面上（刻字填金） */
function fuxiCanvas(): HTMLCanvasElement {
  const W = 1200;
  const H = 860;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = g.strokeStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `600 64px ${FONT_SEAL}`;
  g.fillText('庖 羲 画 卦', W / 2, 78);
  g.font = `600 50px ${FONT_KAI}`;
  g.fillText('画卦自下而上', W / 2, 148);
  // 两行四卦，先天次序：乾兑离震 / 巽坎艮坤
  const cw = 250;
  const x0 = W / 2 - cw * 1.5;
  BAGUA.forEach((name, i) => {
    const cx = x0 + (i % 4) * cw;
    const top = 210 + Math.floor(i / 4) * 330;
    // 三爻，自下而上：第 0 爻画在最下面
    const lw = 150;
    const lh = 24;
    const gap = 22;
    TRIGRAM_LINES[i].forEach((yang, k) => {
      const y = top + 2 * (lh + gap) - k * (lh + gap);
      if (yang) g.fillRect(cx - lw / 2, y, lw, lh);
      else {
        g.fillRect(cx - lw / 2, y, lw * 0.42, lh);
        g.fillRect(cx + lw / 2 - lw * 0.42, y, lw * 0.42, lh);
      }
    });
    g.font = `600 70px ${FONT_SEAL}`;
    g.fillText(name, cx - 34, top + 205);
    g.font = `600 46px ${FONT_KAI}`;
    g.fillText(XIANG[i], cx + 44, top + 210);
  });
  return c;
}

export function buildFuxiScreen(ctx: Ctx): { root: THREE.Group; hit: THREE.Mesh; face: THREE.Vector3 } {
  const { mats } = ctx;
  const root = new THREE.Group();
  const SW = 1.5;
  const SH = 1.08;
  // 屏框（AI 图里是银灰的雕框）压暖成旧铜色，石面的绿「眼」也淡下去
  const stoneMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.95, 0.74, 0.52), roughness: 0.38, metalness: 0.15 });
  useL3Tex(stoneMat, 'l3_inkscreen', { bump: 0.012, wrap: THREE.ClampToEdgeWrapping });
  const stone = box(SW, SH, 0.07, stoneMat, 0.01);
  // 正面才用整张图：其他面让它取边上的暗色就行
  stone.position.y = 0.42 + SH / 2;
  root.add(stone);
  // 刻字填金：比屏面的框小一圈
  const ins = new THREE.Mesh(new THREE.PlaneGeometry(SW * 0.76, SH * 0.74), glyphMat(fuxiCanvas(), 0xe2c27a, 0.55));
  ins.position.set(0, stone.position.y + 0.01, 0.036);
  ins.renderOrder = 2;
  root.add(ins);
  // 紫檀座：两只抱鼓站脚 + 横枨
  for (const sx of [-1, 1]) {
    const foot = box(0.18, 0.12, 0.62, mats.wood, 0.03);
    foot.position.set(sx * (SW / 2 - 0.18), 0.06, 0);
    root.add(foot);
    const post = box(0.1, 0.56, 0.12, mats.wood, 0.02);
    post.position.set(sx * (SW / 2 - 0.18), 0.38, 0);
    root.add(post);
    const drum = lathe(
      [
        [0, -0.04],
        [0.1, -0.04],
        [0.12, 0],
        [0.1, 0.04],
        [0, 0.04],
      ],
      mats.bronze,
      24,
    );
    drum.rotation.y = Math.PI / 2;
    drum.position.set(sx * (SW / 2 - 0.18), 0.22, 0.13);
    root.add(drum);
  }
  const rail = box(SW - 0.2, 0.08, 0.08, mats.wood, 0.02);
  rail.position.set(0, 0.36, 0);
  root.add(rail);
  const apron = box(SW - 0.28, 0.12, 0.05, mats.carved, 0.01);
  apron.position.set(0, 0.24, 0);
  root.add(apron);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(SW + 0.2, SH + 0.6, 0.5), hitMat());
  hit.position.y = (SH + 0.42) / 2;
  root.add(hit);
  return { root: shadowed(root), hit, face: new THREE.Vector3(0, stone.position.y, 0.04) };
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
  // 卦轮鼓身：素面亮铜（和门箱的雷纹分开，一眼看出窗里是一只会转的鼓）；雷纹只留在两头的鼓沿
  const drumMat = new THREE.MeshStandardMaterial({ map: mats.tex.bronze, color: new THREE.Color(1.15, 0.98, 0.72), metalness: 1, roughness: 0.3 });
  const bandMat = new THREE.MeshStandardMaterial({ map: mats.tex.bronze, color: new THREE.Color(1.2, 1.0, 0.75), metalness: 1, roughness: 0.4 });
  useL3Tex(bandMat, 'l3_drum', { repeat: [3, 0.25], bump: 0.02 });
  // 闸箱面板：同一张雷纹，压暗，好让窗里的卦轮跳出来
  const faceMat = new THREE.MeshStandardMaterial({ map: mats.tex.bronze, color: new THREE.Color(0.62, 0.5, 0.36), metalness: 1, roughness: 0.5 });
  useL3Tex(faceMat, 'l3_drum', { repeat: [0.45, 0.45], bump: 0.045 });
  const lacquer = new THREE.MeshPhysicalMaterial({ color: 0x7a1410, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  const tileMat = new THREE.MeshStandardMaterial({ color: 0x23201d, roughness: 0.62, metalness: 0.15 });
  const darkInside = new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 1 });
  const water = new THREE.MeshPhysicalMaterial({ color: 0x0d2026, roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.88 });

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
  // 正面：楹柱、额枋、门槛、两边槅扇
  const PX = 0.5;
  const PS = 0.17;
  const pillars: THREE.Mesh[] = [];
  const pillarFace: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) {
    const p = box(PS, H1, PS, pillarMat, 0.015);
    p.position.set(sx * PX, PL + 0.12 + H1 / 2, FZ + 0.02);
    ge.add(p);
    pillars.push(p);
    pillarFace.push(new THREE.Vector3(TX + sx * PX, PL + 0.12 + H1 / 2, TZ + FZ + 0.02 + PS / 2 + 0.004));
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
    // 外侧槅扇
    const fw = W1 / 2 - PX - PS / 2;
    const panel = box(fw, H1 - 0.3, 0.04, mats.woodDark, 0.005);
    panel.position.set(sx * (PX + PS / 2 + fw / 2), PL + 0.12 + (H1 - 0.3) / 2 + 0.1, FZ - 0.02);
    ge.add(panel);
    const lat = new THREE.Mesh(new THREE.PlaneGeometry(fw * 0.86, (H1 - 0.3) * 0.86), glyphMat(latticeCanvas(fw * 0.86, (H1 - 0.3) * 0.86), 0xd8ac5c, 0.32));
    lat.position.set(panel.position.x, panel.position.y, FZ + 0.002);
    ge.add(lat);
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

  // 司辰机轮：门里立着的一面轮，十二个牌座（地支 + 别名，常显；不刻卦：诚实条件 3）
  const jiLun = new THREE.Group();
  jiLun.position.set(0, PL + 0.12 + 0.82, 0.05);
  ge.add(jiLun);
  const jlDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.05, 48).rotateX(Math.PI / 2), mats.woodDark);
  jiLun.add(shadowed(jlDisc));
  const jlRim = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.02, 8, 64), mats.bronze);
  jlRim.position.z = 0.03;
  jiLun.add(jlRim);
  ZHI.forEach((z, i) => {
    // 子在正上方（对着阁门的那一格画在门里正中偏上，G4 接对时）
    const a = Math.PI / 2 - (i * Math.PI * 2) / 12;
    const seat = box(0.13, 0.2, 0.02, mats.bronzeDark, 0.005);
    seat.position.set(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.035);
    seat.rotation.z = a - Math.PI / 2;
    jiLun.add(seat);
    const txt = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.19), glyphMat(columnCanvas(z + ZHI_ALIAS[i].slice(0, 2), 96, FONT_KAI), 0xe9be68, 0.6));
    txt.position.set(seat.position.x, seat.position.y, 0.047);
    txt.rotation.z = seat.rotation.z;
    jiLun.add(txt);
  });
  const jlHub = box(0.16, 0.16, 0.08, mats.bronze, 0.03);
  jlHub.position.z = 0.05;
  jiLun.add(jlHub);
  // 机轮轴从木阁右壁伸出来，挂天梯的链轮
  const jlAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, W1 / 2 + 0.2, 12).rotateZ(Math.PI / 2), mats.iron);
  jlAxle.position.set(W1 / 4 + 0.1, 0, -0.05);
  jiLun.add(jlAxle);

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

  // 二层：时牌（牌额「是夜」，日柱、时干两块转板；G3 只有形）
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
  const eYe = glyph('是夜', 0.34, 0.12, { font: FONT_SEAL }, 0xe9be68, 0.8);
  eYe.position.set(0, Y2B + H2 - 0.17, D2 / 2 + 0.022);
  ge.add(eYe);
  // 顶台：二层檐上一圈栏杆，正中一只空着的铜座（浑仪砍了，第十关伏笔）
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
  const firstBucket = new THREE.Mesh(bucketGeo, lacquer);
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

  // ---- 天衡：一根横杆，枢权挂在右头，天关从左头垂下来挡斗；天锁扣在轮顶
  const tianheng = new THREE.Group();
  const POST_X = WX - WR - 0.01; // 支柱贴着枢轮左沿后头：再往左，枢权就藏进木阁里了
  const postH = WY + WR + 0.42;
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
  // 枢权（挂在右头）
  const wRod = box(0.015, 0.36, 0.015, mats.iron);
  wRod.position.set(-0.26, -0.18, 0);
  tianheng.add(wRod);
  const weight = lathe(
    [
      [0, 0],
      [0.07, 0],
      [0.09, 0.05],
      [0.08, 0.13],
      [0.04, 0.17],
      [0, 0.17],
    ],
    mats.bronze,
    24,
  );
  weight.rotation.x = Math.PI / 2;
  weight.position.set(-0.26, -0.36, 0);
  tianheng.add(weight);
  // 天关（左头垂下）：脚停在水斗外沿的上方挡斗，不伸进斗圈。
  // 原来杆长 0.5，脚离轮轴只有 0.94，整副插在水斗里（斗圈半径 0.90–1.02），扳手的金头陷在斗里看不见。
  // 现在脚离轮轴约 1.13，天衡点头（±0.05 弧度）时扳手的金头最低也在 1.03，碰不到斗。
  const GUAN_LEN = 0.3;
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

  let chain!: THREE.InstancedMesh;
  // ---- 天梯：枢轮轴后端的链轮 → 木阁机轮轴的链轮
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
    root.add(links);
    chain = links;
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
        const leg = box(0.06, top - PL, 0.06, mats.woodDark, 0.01);
        leg.position.set(x + sx * 0.2, PL + (top - PL) / 2, POT_Z + sz * 0.22);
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
  // 共用刻度：三壶后面一块背板，一格一道金线贯通三壶（诚实条件 6）；准线一道朱
  const topAll = B0 + (POT_BASE[0] + POT_CAP[0]) * U;
  const boardH = topAll - B0 + 0.16;
  const BX = (POT_X[0] + POT_X[2]) / 2;
  const board = box(1.72, boardH, 0.04, mats.woodDark, 0.01);
  board.position.set(BX, B0 - 0.04 + boardH / 2, POT_Z - 0.32);
  root.add(board);
  {
    const ppu = 600;
    const c = document.createElement('canvas');
    c.width = Math.round(1.62 * ppu);
    c.height = Math.round(boardH * ppu);
    const g = c.getContext('2d')!;
    const ny = (y: number) => c.height - (y - (B0 - 0.04)) * ppu;
    const n = POT_BASE[0] + POT_CAP[0];
    for (let k = 0; k <= n; k++) {
      g.fillStyle = '#fff';
      const y = ny(B0 + k * U);
      const big = k % 2 === 0;
      g.fillRect(0, y - (big ? 3 : 1.5), c.width, big ? 6 : 3);
    }
    // 格数：2026-12-21 用户定，把数字刻在刻度上（准线在第几格、各壶几格，不用数线也不用猜）
    g.fillStyle = '#fff';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `600 ${Math.round(0.062 * ppu)}px ${FONT_SEAL}`;
    const CN = ['〇', '二', '四', '六', '八', '十', '十二'];
    for (let k = 0; k <= n; k += 2) {
      g.fillText(CN[k / 2] ?? String(k), 12, ny(B0 + k * U) - Math.round(0.042 * ppu));
    }
    const tex = glyphMat(c, 0xb08a48, 0.28);
    const lines = new THREE.Mesh(new THREE.PlaneGeometry(1.62, boardH), tex);
    lines.position.set(BX, board.position.y, POT_Z - 0.297);
    root.add(lines);
    // 准线：星壶那一段，朱红
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.02), new THREE.MeshStandardMaterial({ color: 0xb0281c, emissive: 0x9a1c10, emissiveIntensity: 0.9, roughness: 0.5 }));
    mark.position.set(POT_X[2] + 0.04, B0 + POT_MARK * U, POT_Z - 0.294);
    root.add(mark);
  }
  // 三壶：铜壶，敞口；壶里一片水面
  const potWater: THREE.Mesh[] = [];
  const potFloat: THREE.Group[] = [];
  POT_X.forEach((x, i) => {
    const y0 = B0 + POT_BASE[i] * U;
    const h = POT_CAP[i] * U;
    const pot = lathe(
      [
        [0, 0],
        [POT_R - 0.02, 0],
        [POT_R, 0.02],
        [POT_R, h - 0.01],
        [POT_R + 0.025, h + 0.01],
        [POT_R + 0.01, h + 0.025],
        [POT_R - 0.012, h],
        [POT_R - 0.012, 0.012],
        [0, 0.012],
      ],
      mats.bronze,
      40,
    );
    pot.rotation.x = -Math.PI / 2;
    pot.position.set(x, y0, POT_Z);
    root.add(pot);
    // 壶身一道箍、壶名
    // 星壶的箍正好箍在准线的高度（两格），漆成朱红、旁边一个「准」：背板上的准线在平水机位里被壶身挡掉大半
    const isMark = i === 2;
    const hoopY = isMark ? y0 + POT_MARK * U : y0 + h * 0.5;
    const hoop = new THREE.Mesh(
      new THREE.TorusGeometry(POT_R + 0.004, isMark ? 0.012 : 0.01, 6, 40).rotateX(Math.PI / 2),
      isMark ? new THREE.MeshStandardMaterial({ color: 0xb0281c, emissive: 0x9a1c10, emissiveIntensity: 0.6, roughness: 0.45 }) : mats.gold,
    );
    hoop.position.set(x, hoopY, POT_Z);
    root.add(hoop);
    if (isMark) {
      const zhun = glyph('准', 0.09, 0.09, { font: FONT_SEAL }, 0xd0402c, 0.8);
      zhun.position.set(x + 0.11, hoopY - 0.06, POT_Z + Math.sqrt(POT_R * POT_R - 0.11 * 0.11) + 0.006);
      zhun.rotation.y = Math.asin(0.11 / POT_R);
      root.add(zhun);
    }
    const nm = glyph(['日', '月', '星'][i], 0.1, 0.1, { font: FONT_SEAL }, 0xe9be68, 0.8);
    // 壶名写在箍上方：星壶的下半截在平水机位里被天衡梁挡住
    nm.position.set(x, y0 + h * 0.74, POT_Z + POT_R + 0.004);
    root.add(nm);
    const w = new THREE.Mesh(new THREE.CircleGeometry(POT_R - 0.014, 32).rotateX(-Math.PI / 2), water);
    w.position.set(x, y0 + 0.01, POT_Z);
    w.visible = false;
    root.add(w);
    potWater.push(w);
    // 浮箭：水面上一枚浮子，一根细杆，杆头一只指针贴着背板的刻度
    const fl = new THREE.Group();
    fl.position.set(x, y0, POT_Z);
    const floater = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.025, 16), mats.woodDark);
    fl.add(floater);
    const rod = box(0.012, h + 0.12, 0.012, mats.bronze);
    rod.position.set(0, (h + 0.12) / 2, -0.1);
    fl.add(rod);
    const arm = box(0.012, 0.012, 0.2, mats.bronze);
    arm.position.set(0, h + 0.12, -0.19);
    fl.add(arm);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.06, 8).rotateX(-Math.PI / 2), mats.gold);
    tip.position.set(0, h + 0.12, -0.29);
    fl.add(tip);
    // 指针要指着水面高度：杆子比水面高 h+0.12，背板上的刻度也按这个错开画（下面 setPots 里对齐）
    root.add(fl);
    potFloat.push(fl);
  });
  // 指针就在水面高度：浮子伸一根横臂从壶右侧的竖缝出来，指针落在两壶之间的空当里，背后就是背板那一格刻线
  // （正面看得见，三壶的水面在同一把刻度上一眼可比：诚实条件 6）
  const slitMat = new THREE.MeshBasicMaterial({ color: 0x050302 });
  const pointerMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffbe55, emissiveIntensity: 1.3, metalness: 0.7, roughness: 0.3 });
  potFloat.forEach((fl, i) => {
    fl.children[1].visible = false;
    const arm = fl.children[2] as THREE.Mesh;
    const tip = fl.children[3];
    const to = new THREE.Vector3(POT_R + 0.075, 0, 0.001);
    const len = Math.hypot(to.x, to.z);
    arm.geometry.dispose();
    arm.geometry = new THREE.BoxGeometry(0.012, 0.012, len);
    arm.position.set(to.x / 2, 0, to.z / 2);
    arm.rotation.y = Math.atan2(to.x, to.z);
    tip.visible = false;
    // 指针：空当里一道发光的金横条，就是这只壶的水面线
    const bar = box(0.11, 0.016, 0.01, pointerMat);
    bar.position.set(to.x, 0, to.z);
    fl.add(bar);
    const slit = new THREE.Mesh(new THREE.PlaneGeometry(0.018, POT_CAP[i] * U - 0.02), slitMat);
    const a = 0;
    slit.position.set(POT_X[i] + Math.cos(a) * (POT_R + 0.002), B0 + POT_BASE[i] * U + (POT_CAP[i] * U) / 2, POT_Z + Math.sin(a) * (POT_R + 0.002));
    slit.rotation.y = Math.PI / 2 - a;
    root.add(slit);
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
  // 天池里的水、池底的卦牌
  const tankWater = new THREE.Mesh(new THREE.PlaneGeometry(tw - 0.08, td - 0.08).rotateX(-Math.PI / 2), water);
  tankWater.position.set(TANK.x, TANK.y1 - 0.06, TANK.z);
  root.add(tankWater);
  const tiles = new THREE.Group();
  tiles.position.set(TANK.x, TANK.y0 + 0.045, TANK.z);
  root.add(tiles);
  {
    // 黄杨小牌，墨书全名（只有名字，不画爻：诚实条件 3）；散放次序 TILE_POOL
    const tm = new THREE.MeshStandardMaterial({ color: 0x6e5028, roughness: 0.5 });
    for (let i = 0; i < 12; i++) {
      const t = box(0.13, 0.012, 0.19, tm, 0.004);
      const nm = new THREE.Mesh(
        new THREE.PlaneGeometry(0.06, 0.17),
        new THREE.MeshStandardMaterial({ map: canvasTex(columnCanvas(XIAOXI_NAME[TILE_POOL[i]], 96, FONT_KAI)), color: 0x24140a, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      );
      nm.rotation.x = -Math.PI / 2;
      nm.position.y = 0.0065;
      // 四个字的名字竖着写满；三个字的留一格
      if ([...XIAOXI_NAME[TILE_POOL[i]]].length === 3) nm.scale.y = 0.75;
      t.add(nm);
      t.position.set(((i % 4) - 1.5) * 0.155 + Math.sin(i * 7.1) * 0.015, 0.006 + (i % 3) * 0.002, (Math.floor(i / 4) - 1) * 0.2 + Math.cos(i * 3.3) * 0.015);
      t.rotation.y = Math.sin(i * 5.3) * 0.4;
      tiles.add(t);
    }
  }
  tiles.visible = false;
  const tilesHit = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.2, td), hitMat());
  tilesHit.position.set(TANK.x, TANK.y0 + 0.1, TANK.z);
  root.add(tilesHit);

  // ---- 闸箱：挂在天池正面，两只卦轮、闸钮、闸板
  const house = new THREE.Group();
  root.add(house);
  const HD = 0.14;
  const hh = HOUSE.y1 - HOUSE.y0;
  {
    // 背板 + 两侧 + 顶 + 底：正面是一块开了两扇窗的铜板
    const backP = box(HOUSE.w, hh, 0.04, strapMat, 0.01);
    backP.position.set(HOUSE.x, HOUSE.y0 + hh / 2, HOUSE.z - HD);
    house.add(backP);
    for (const sx of [-1, 1]) {
      const sideP = box(0.05, hh, HD, mats.wood, 0.01);
      sideP.position.set(HOUSE.x + (sx * (HOUSE.w - 0.05)) / 2, HOUSE.y0 + hh / 2, HOUSE.z - HD / 2);
      house.add(sideP);
    }
    for (const yy of [HOUSE.y0, HOUSE.y1]) {
      const tb = box(HOUSE.w + 0.06, 0.05, HD + 0.04, mats.bronze, 0.01);
      tb.position.set(HOUSE.x, yy, HOUSE.z - HD / 2);
      house.add(tb);
    }
    for (const sx of [-1, 1]) {
      const brace = box(0.05, 0.05, 0.62, mats.bronzeDark, 0.01);
      brace.position.set(HOUSE.x + sx * 0.3, HOUSE.y0 + 0.1, HOUSE.z - HD - 0.31);
      house.add(brace);
      const strut = box(0.05, HOUSE.y0 - B0 + 0.1, 0.05, mats.woodDark, 0.01);
      strut.position.set(HOUSE.x + sx * 0.3, B0 + (HOUSE.y0 - B0 + 0.1) / 2, HOUSE.z - HD - 0.6);
      house.add(strut);
    }
    // 正面窗框：每只卦轮前一扇窗，只露一个卦名
    const fz = HOUSE.z + 0.005;
    const winW = DRUM_L - 0.06;
    const winH = 0.25; // 露出上下两个邻面的一截：看得出是八棱的鼓在转
    const fr = new THREE.Shape();
    const fx0 = HOUSE.x - HOUSE.w / 2 + 0.05;
    const fx1 = HOUSE.x + HOUSE.w / 2 - 0.05;
    fr.moveTo(fx0, HOUSE.y0 + 0.025);
    fr.lineTo(fx1, HOUSE.y0 + 0.025);
    fr.lineTo(fx1, HOUSE.y1 - 0.025);
    fr.lineTo(fx0, HOUSE.y1 - 0.025);
    fr.closePath();
    for (const y of DRUM_Y) {
      const p = new THREE.Path();
      p.moveTo(DRUM_X - winW / 2, y - winH / 2);
      p.lineTo(DRUM_X - winW / 2, y + winH / 2);
      p.lineTo(DRUM_X + winW / 2, y + winH / 2);
      p.lineTo(DRUM_X + winW / 2, y - winH / 2);
      p.closePath();
      fr.holes.push(p);
    }
    // 闸钮的槽
    const slot = new THREE.Path();
    slot.absarc(KNOB.x, KNOB.y, 0.075, 0, Math.PI * 2, true);
    fr.holes.push(slot);
    const fg = new THREE.ExtrudeGeometry(fr, { depth: 0.025, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 32 });
    const uv = fg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.6, uv.getY(i) / 0.6);
    const face = new THREE.Mesh(fg, faceMat);
    face.position.z = fz;
    house.add(shadowed(face));
    // 窗沿一圈金线、左边刻「上」「下」
    for (const [k, y] of DRUM_Y.entries()) {
      for (const [w, h, dx, dy] of [
        [winW + 0.02, 0.012, 0, winH / 2 + 0.006],
        [winW + 0.02, 0.012, 0, -winH / 2 - 0.006],
        [0.012, winH, winW / 2 + 0.006, 0],
        [0.012, winH, -winW / 2 - 0.006, 0],
      ]) {
        const bar = box(w, h, 0.01, mats.gold);
        bar.position.set(DRUM_X + dx, y + dy, fz + 0.033);
        house.add(bar);
      }
      // 窗中线两侧的金指针：对着这一格的才算
      for (const sx of [-1, 1]) {
        const tri = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.04, 3).rotateZ((sx * Math.PI) / 2), mats.gold);
        tri.position.set(DRUM_X + sx * (winW / 2 + 0.03), y, fz + 0.036);
        house.add(tri);
      }
      const lab = glyph(k ? '下' : '上', 0.07, 0.07, { font: FONT_SEAL }, 0xe9be68, 0.7);
      lab.position.set(DRUM_X - winW / 2 - 0.1, y, fz + 0.033);
      house.add(lab);
    }
    // 闸箱额：「天池」
    const ttl = glyph('天池', 0.26, 0.09, { font: FONT_SEAL }, 0xe9be68, 0.9);
    ttl.position.set(HOUSE.x, HOUSE.y1 - 0.075, fz + 0.033);
    house.add(ttl);
    // 铆钉一圈
    const rivetGeo = new THREE.SphereGeometry(0.014, 8, 6);
    for (let i = 0; i < 9; i++)
      for (const yy of [HOUSE.y0 + 0.05, HOUSE.y1 - 0.05]) {
        const r = new THREE.Mesh(rivetGeo, mats.gold);
        r.position.set(fx0 + 0.04 + (i * (fx1 - fx0 - 0.08)) / 8, yy, fz + 0.03);
        house.add(r);
      }
  }
  // 两只卦轮：铜鼓形八棱转筒，每一面一个卦名（先天次序；只有字，不刻爻：诚实条件 1）
  const drums: THREE.Group[] = [];
  const drumHits: THREE.Mesh[] = [];
  const AP = DRUM_R * Math.cos(Math.PI / 8);
  DRUM_Y.forEach((y) => {
    const d = new THREE.Group();
    d.position.set(DRUM_X, y, HOUSE.z - 0.035 - AP);
    house.add(d);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(DRUM_R, DRUM_R, DRUM_L, 8, 1, false, -Math.PI / 8).rotateZ(Math.PI / 2), drumMat);
    d.add(shadowed(body));
    for (const sx of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(DRUM_R * 1.08, DRUM_R * 1.08, 0.05, 8, 1, false, -Math.PI / 8).rotateZ(Math.PI / 2), bandMat);
      rim.position.x = sx * (DRUM_L / 2 - 0.02);
      d.add(shadowed(rim));
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.05, 16).rotateZ(Math.PI / 2), mats.bronze);
      boss.position.x = sx * (DRUM_L / 2 + 0.03);
      d.add(boss);
    }
    BAGUA.forEach((name, k) => {
      const th = (DRUM_READ * k * Math.PI) / 4;
      // 楷书：隶书的「离」小了像「高」，卦名要一眼认得
      const g = glyph(name, 0.12, 0.12, { font: FONT_KAI, weight: '700' }, 0xf0cc80, 0.75);
      g.position.set(0, (AP + 0.002) * Math.sin(th), (AP + 0.002) * Math.cos(th));
      g.rotation.x = -th;
      d.add(g);
    });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(DRUM_L + 0.06, 0.2, 0.3), hitMat());
    hit.position.set(DRUM_X, y, HOUSE.z);
    house.add(hit);
    drums.push(d);
    drumHits.push(hit);
  });
  // 闸钮：一枚铜钮，按下去
  const knob = new THREE.Group();
  knob.position.set(KNOB.x, KNOB.y, HOUSE.z + 0.03);
  house.add(knob);
  {
    const k = lathe(
      [
        [0, 0],
        [0.06, 0],
        [0.065, 0.02],
        [0.05, 0.05],
        [0.03, 0.06],
        [0, 0.065],
      ],
      mats.bronze,
      32,
    );
    knob.add(k);
    const mark = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16), glyphMat(textCanvas('闸', { w: 128, h: 128 }), 0x2a1a0c, 0.0));
    mark.position.z = 0.066;
    knob.add(mark);
  }
  const knobHit = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), hitMat());
  knobHit.position.set(KNOB.x, KNOB.y, HOUSE.z + 0.05);
  house.add(knobHit);
  // 闸板与出水口：闸箱下沿，水从这里落进日壶
  // 闸板：天池正面下沿的一块铜板，闸开就提起来；拉杆连到闸箱
  const gate = box(0.24, 0.16, 0.025, strapMat, 0.005);
  const GATE_Y = TANK.y0 + 0.08;
  gate.position.set(TANK.x - 0.12, GATE_Y, TANK.z + td / 2 + 0.03);
  root.add(gate);
  const link = box(HOUSE.x + HOUSE.w / 2 - (TANK.x - 0.12) + 0.0, 0.02, 0.02, mats.bronze);
  link.scale.x = -1;
  link.position.set((HOUSE.x + HOUSE.w / 2 + TANK.x - 0.12) / 2, GATE_Y + 0.07, TANK.z + td / 2 + 0.05);
  root.add(link);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.12, 16), mats.bronze);
  spout.position.set(TANK.x - 0.12, TANK.y0 - 0.05, TANK.z + td / 2 - 0.08);
  root.add(shadowed(spout));
  // 一道水：出水口落进日壶
  const streamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.75, 0.85), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const s0 = new THREE.Vector3(TANK.x - 0.12, TANK.y0 - 0.11, TANK.z + td / 2 - 0.08);
  const s1 = new THREE.Vector3(POT_X[0], B0 + POT_BASE[0] * U + POT_CAP[0] * U * 0.5, POT_Z);
  const sLen = s0.distanceTo(s1);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, sLen, 10, 1, true), streamMat);
  stream.position.copy(s0).add(s1).multiplyScalar(0.5);
  stream.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(s0, s1).normalize());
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
  const zone = zbox(4.8, 4.7, 3.0, 0.1, 2.35, -0.1);
  const zoneWater = zbox(1.9, 2.1, 1.3, 1.55, 3.55, -0.75);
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
  // 加色的、刻字的不投影
  stream.castShadow = false;

  // =====================================================================
  //  状态
  // =====================================================================
  let gateK = 0;
  const setGate = (k: number) => {
    gateK = k;
    gate.position.y = GATE_Y + 0.13 * k;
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
      const y0 = B0 + POT_BASE[i] * U;
      potWater[i].visible = v > 0.02;
      potWater[i].position.y = y0 + 0.012 + v * U;
      potFloat[i].position.y = y0 + v * U;
    });
  };
  setPots([0, 0, 0]);
  setTank(1);

  const at = {
    whole: new THREE.Vector3(0.15, 2.2, 0),
    water: new THREE.Vector3(1.55, 3.5, -0.75),
    gate: new THREE.Vector3(HOUSE.x + 0.05, (HOUSE.y0 + HOUSE.y1) / 2, HOUSE.z),
    tank: new THREE.Vector3(TANK.x, TANK.y0 + 0.05, TANK.z),
    esc: new THREE.Vector3(WX + 0.15, WY + 0.15, WZ),
    ge: new THREE.Vector3(TX, PL + 1.3, TZ + 0.6),
  };

  let streamT = 0;
  const update = (dt: number) => {
    if (stream.visible) {
      streamT += dt;
      stream.scale.x = stream.scale.z = 1 + 0.12 * Math.sin(streamT * 23);
    }
    void gateK;
  };

  return {
    root,
    zone,
    zoneWater,
    zoneEsc,
    zoneGe,
    at,
    drums: drums as [THREE.Group, THREE.Group],
    drumHits: drumHits as [THREE.Mesh, THREE.Mesh],
    knob,
    knobHit,
    setGate,
    setTank,
    setStream,
    tiles,
    tilesHit,
    setPots,
    pillars,
    pillarFace,
    wheel,
    jiLun,
    tianheng,
    weight,
    wRod,
    guan,
    chain,
    mouth: new THREE.Vector3(WX, WY + WR + 0.01, WZ),
    sinkMouth: new THREE.Vector3(0.3, PL + 0.25, -0.95),
    shipaiZ: D2 / 2,
    update,
  };
}
