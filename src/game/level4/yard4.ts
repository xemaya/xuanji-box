import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, shadowed } from '../mats';
import { L4_DOCK, PLATE, XIANG24, type Field } from './logic';
import { CELL, PLINTH_H, toWorld, TOP } from './station4';
import { useL4Tex } from './tex4';
import { ARM, bronzeMat, engraveCanvas, FIG_S, FIG_Y, lacquerMat } from './car4';

/**
 * 车场（车棚门框、石板地、校南处的二十四向、台门前的机括石板）与台（石座、矮沿、三面矮墙、沙、圭梁、台门）。
 * G3：灰盒为主（关口条件允许），但入台要能玩的东西——外沿、台墙、沙和石的分界、接触点、承口——都照 logic.ts 的格摆。
 */

const U = CELL;
/** 校南处的二十四向刻在门外这块石板上（logic 坐标），半径以格计 */
export const ROSE = { x: 4.5, y: -9, r: 2.2 };
/** 门楣「午」的高度（世界单位，榻面以上） */
const LINTEL_H = 1.75;
/** 小样座面在场地外沿以外再留几格 */
const RIM_W_OUT = 0.32 + 0.55;

export interface Yard {
  root: THREE.Group;
  /** 台门（机括压下以后沉下去） */
  gate: THREE.Group;
  /** 台的墙格：格 → 网格（撞上了亮一下） */
  cellMesh: Map<string, THREE.Mesh>;
  /** 外沿：方向 → 网格（两处场地各自一套） */
  rims: { yard: Record<'N' | 'E' | 'S' | 'W', THREE.Mesh[]>; dock: Record<'N' | 'E' | 'S' | 'W', THREE.Mesh[]> };
  /** 承口（圭梁头吊下来的铜口），到位时落下 */
  socket: THREE.Group;
  /** 浅刻的二十四向：正面隐约，镜下显 */
  rose: THREE.Mesh;
  roseGlow: THREE.Mesh;
  /** 门楣「午」 */
  wu: THREE.Mesh;
  /** 结局：晨光顺圭面亮起的一线（scale.y 0→1 从承口那头往北长）、台后墙上显出的刻字、承口一闪 */
  beamGlow: THREE.Mesh;
  inscription: THREE.Mesh;
  socketFlash: THREE.PointLight;
  /** 承口到位时的世界位置（引臂指尖） */
  tip: THREE.Vector3;
  /** 机括石板 */
  plate: THREE.Mesh;
  /** 轮下那一格的高亮（沙：暖黄，石：冷白） */
  cellMark: THREE.Mesh;
  /** 接触点 */
  hitMark: THREE.Mesh;
  /** 撞上的那一处亮起来；hold 秒内一直亮着（看得清是哪儿），过后才慢慢暗下去 */
  flashCell(key: string | null, rim?: { field: 'yard' | 'dock'; side: 'N' | 'E' | 'S' | 'W' } | null, hold?: number): void;
  /** 几处一起亮（垫了轫两头都折不过去） */
  flashMany(list: { key?: string | null; rim?: { field: 'yard' | 'dock'; side: 'N' | 'E' | 'S' | 'W' } | null }[], hold?: number): void;
  /** 收掉亮着的那一处（now：立刻灭，不等它暗下去） */
  flashOff(now?: boolean): void;
  /** 台门的门柱、门楣（一份材质）：入台时从南面看会横在车和路前面，关卡把它淡出 */
  gateMat: THREE.MeshStandardMaterial;
  update(dt: number): void;
  /** 车轮（0 左 1 右）走到这里：在沙上压辙 */
  rut(i: number, p: THREE.Vector3): void;
  /** 轮子离开（悔一步、换场）：下一次不连线 */
  rutBreak(): void;
}

/**
 * 沙：程序画的。每格 PX 像素，整片沙池一张图（不平铺，车辙能直接画上去）。
 * 颜色：暖灰、逐粒抖动、零星深浅砂粒；起伏：耙纹（不规则的波）+ 细粒噪点，兼作凹凸图。
 */
const SAND_PX = 128;
function sandField(cw: number, ch: number) {
  const W = cw * SAND_PX, H = ch * SAND_PX;
  const col = document.createElement('canvas');
  col.width = W;
  col.height = H;
  const hgt = document.createElement('canvas');
  hgt.width = W;
  hgt.height = H;
  const gc = col.getContext('2d')!;
  const gh = hgt.getContext('2d')!;
  const ci = gc.createImageData(W, H);
  const hi = gh.createImageData(W, H);
  // 一点低频的扰动（耙子手抖、沙被扫过）
  const wob = (x: number, y: number) => Math.sin(x * 0.011 + Math.sin(y * 0.006) * 2) * 9 + Math.sin(x * 0.031 + y * 0.004) * 3;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      // 耙纹沿东西走，一格三道上下、疏密不匀；有几片被扫乱了（纹淡）
      const ph = ((y + wob(x, y)) / SAND_PX) * (3.2 + 0.6 * Math.sin(x * 0.004 + 1.3)) * Math.PI * 2;
      const mess = 0.5 + 0.5 * Math.sin(x * 0.0071 + y * 0.0053) * Math.sin(x * 0.0029 - y * 0.0081 + 2);
      const groove = 0.5 + 0.5 * Math.cos(ph) * (0.35 + 0.65 * mess);
      const grain = Math.random();
      const mottle = Math.sin(x * 0.019 + Math.sin(y * 0.013) * 3) * Math.sin(y * 0.017 + x * 0.006) * 0.08;
      const h = 0.55 * groove + 0.45 * grain;
      const hv = Math.round(70 + h * 150);
      hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = hv;
      hi.data[i + 3] = 255;
      // 颜色：暖灰 + 逐粒抖动；槽底暗一点
      let k = 0.87 + 0.11 * groove + (grain - 0.5) * 0.26 + mottle;
      if (grain > 0.985) k += 0.25;
      else if (grain < 0.012) k -= 0.35;
      ci.data[i] = Math.min(255, 168 * k);
      ci.data[i + 1] = Math.min(255, 150 * k);
      ci.data[i + 2] = Math.min(255, 122 * k);
      ci.data[i + 3] = 255;
    }
  gc.putImageData(ci, 0, 0);
  gh.putImageData(hi, 0, 0);
  const map = canvasTex(col);
  const bump = new THREE.CanvasTexture(hgt);
  return { col, hgt, gc, gh, map, bump, W, H };
}

function glyphTex(ch: string, color = '#fff'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.font = `600 200px "Kaiti SC","STKaiti","KaiTi",serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, 128, 140);
  return canvasTex(c);
}

/** logic 的矩形 [x0, x1]×[y0, y1]（格的边）→ 世界里摆一块 */
function slab(x0: number, x1: number, y0: number, y1: number, h: number, mat: THREE.Material, y = 0, r = 0.01): THREE.Mesh {
  const a = toWorld(x0, y0);
  const b = toWorld(x1, y1);
  const m = box(Math.abs(a.x - b.x), h, Math.abs(a.z - b.z), mat, r);
  m.position.set((a.x + b.x) / 2, TOP + y + h / 2, (a.z + b.z) / 2);
  return m;
}

/**
 * 按世界尺寸重铺 UV（盒子每个面原来都是 0–1，细长的栏杆、柱子会把整张贴图拉成一条素色）：
 * 照法线挑投影面，unit 米铺一张；按位置错开，相邻的件纹理不重样
 */
function worldUV(m: THREE.Mesh, unit: number): void {
  const g = m.geometry;
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  if (!uv || !n) return;
  const ox = m.position.x * 0.37 + m.position.y * 0.21, oz = m.position.z * 0.53;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) [u, v] = [p.getX(i), p.getZ(i)];
    else if (ax >= az) [u, v] = [p.getZ(i), p.getY(i)];
    else [u, v] = [p.getX(i), p.getY(i)];
    uv.setXY(i, (u + ox) / unit, (v + oz) / unit);
  }
  uv.needsUpdate = true;
}

/** 圭梁上那一线光的形状：横向柔边、沿梁越往前头（北、光刚爬到的地方）越亮 */
function glowStrip(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 256; y++) {
    const along = 0.45 + 0.55 * (1 - y / 255);
    const row = g.createLinearGradient(0, 0, 64, 0);
    row.addColorStop(0, 'rgba(0,0,0,1)');
    row.addColorStop(0.5, `rgb(${Math.round(255 * along)},${Math.round(255 * along)},${Math.round(255 * along)})`);
    row.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = row;
    g.fillRect(0, y, 64, 1);
  }
  return canvasTex(c);
}

/** 轮下那一格的标记：一圈细框亮、框里淡（alphaMap 只取绿通道，画成灰度） */
function cellFrameTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  // 框里几乎全透（浏览器里看：框里有 18% 时，隔着车身画出来还是一块白片）
  g.fillStyle = 'rgb(8,8,8)';
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgb(255,255,255)';
  g.lineWidth = 4;
  g.strokeRect(3, 3, 58, 58);
  return new THREE.CanvasTexture(c);
}

export function buildYard(ctx: Ctx, f: { yard: Field }): Yard {
  const { mats, stage } = ctx;
  const root = new THREE.Group();
  stage.scene.add(root);

  // ---- 材质：青石（AI 贴图 l4_stone 压暗去绿）、台座深一点、矮沿、沙
  // 青石压暗、偏暖一点（AI 图本身偏青绿、偏亮；清晨守第一关的暗调）
  const stone = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.42, 0.29, 0.22), roughness: 0.86 }); // G5：贴图本身偏青绿，乘暖一档（评审：一行偏橄榄灰）
  useL4Tex(stone, 'l4_stone', { repeat: [3, 3], bump: 0.01 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.22, 0.18), roughness: 0.9 });
  useL4Tex(stoneDark, 'l4_stone', { repeat: [1, 1], bump: 0.01 });
  stoneDark.userData.wuv = 1.4;
  // 须弥座侧面（l4_plinth：上下两层莲瓣、中间束腰），横向连续
  const plinthM = (len: number, h: number) => {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.56, 0.5), roughness: 0.85 });
    useL4Tex(m, 'l4_plinth', { repeat: [Math.max(1, Math.round(len / (h * 4))), 1], bump: 0.02 });
    return m;
  };
  // 矮沿、台墙撞上了要各自亮：每块一份材质（贴图到了各自换上）
  const rimM = () => {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.27, 0.24), roughness: 0.8 });
    useL4Tex(m, 'l4_stone', { repeat: [4, 0.3] });
    return m;
  };
  const rimMat = rimM();
  // 沙：AI 贴图 l4_sand（耙过的细沙），兼作凹凸；贴图没到之前用画出来的

  // ---- 车场石板（棚里也是石板）
  const Y = f.yard;
  const yx0 = Y.x0 - 0.5, yx1 = Y.x0 + Y.W - 0.5, yy0 = Y.y0 - 0.5, yy1 = Y.y0 + Y.H - 0.5;
  root.add(slab(yx0, yx1, yy0, yy1, 0.1, stone, -0.1));
  // ---- 小样的座：整片车场和台摆在一座石须弥座上，座下一块黑漆托板、四角铜包脚（像第三关条案上的仪象台小样）
  {
    const M = RIM_W_OUT;
    const bx0 = yx0 - M, bx1 = yx1 + M, by0 = yy0 - M, by1 = L4_DOCK.y0 + L4_DOCK.H - 0.5 + M;
    const a = toWorld(bx0, by0), b = toWorld(bx1, by1);
    const W = Math.abs(a.x - b.x), Dd = Math.abs(a.z - b.z);
    const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
    // 座面：场地外一圈深色压边石（场地以外、台场两侧的空处也是它）
    const cap = box(W, 0.1, Dd, stoneDark, 0.02);
    cap.position.set(cx, TOP - 0.105, cz);
    root.add(cap);
    // 上枭：比座面略收，下面一道束腰（刻莲瓣），再下枭、圭脚
    const bands: [number, number, number, THREE.Material | null][] = [
      [0.06, -0.185, 0.03, null],
      [PLINTH_H - 0.295, -0.215 - (PLINTH_H - 0.295) / 2, 0.07, null],
      [0.08, -PLINTH_H + 0.04, -0.02, null],
    ];
    for (const [h, y, inset] of bands) {
      for (const [len, along, ox, oz, ry] of [
        [W - inset * 2, 'x', 0, Dd / 2 - inset, 0],
        [W - inset * 2, 'x', 0, -Dd / 2 + inset, Math.PI],
        [Dd - inset * 2, 'z', W / 2 - inset, 0, Math.PI / 2],
        [Dd - inset * 2, 'z', -W / 2 + inset, 0, -Math.PI / 2],
      ] as const) {
        void along;
        const face = new THREE.Mesh(new THREE.PlaneGeometry(len, h), h > 0.2 ? plinthM(len, h) : stoneDark);
        face.position.set(cx + ox, TOP + y, cz + oz);
        face.rotation.y = ry;
        root.add(face);
      }
      const core = box(W - inset * 2 - 0.01, h, Dd - inset * 2 - 0.01, stoneDark, 0);
      core.position.set(cx, TOP + y, cz);
      root.add(core);
    }
    // 黑漆托板、铜包脚
    const tray = box(W + 0.3, 0.12, Dd + 0.3, lacquerMat(0.45), 0.03);
    tray.position.set(cx, TOP - PLINTH_H - 0.06 + 0.01, cz);
    root.add(tray);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const c = box(0.34, 0.15, 0.34, bronzeMat(0.75), 0.02);
        c.position.set(cx + sx * (W / 2 + 0.02), TOP - PLINTH_H - 0.05, cz + sz * (Dd / 2 + 0.02));
        root.add(c);
      }
  }
  // ---- 台：石座（比台场大一圈、低一点）、台面
  const D = L4_DOCK;
  const dx0 = D.x0 - 0.5, dx1 = D.x0 + D.W - 0.5, dy0 = D.y0 - 0.5, dy1 = D.y0 + D.H - 0.5;
  const sand = D.sand!;
  // 台场石面：四块围着沙池（沙池那里挖空）
  {
    const sx0 = sand.x[0] - 0.5, sx1 = sand.x[1] + 0.5, sy0 = sand.y[0] - 0.5, sy1 = sand.y[1] + 0.5;
    root.add(slab(dx0, dx1, dy0, sy0, 0.1, stone, -0.04));
    root.add(slab(dx0, dx1, sy1, dy1, 0.1, stone, -0.04));
    root.add(slab(dx0, sx0, sy0, sy1, 0.1, stone, -0.04));
    root.add(slab(sx1, dx1, sy0, sy1, 0.1, stone, -0.04));
    root.add(slab(sx0, sx1, sy0, sy1, 0.04, stoneDark, -0.04));
  }
  // 沙池：比石面低一指，四边一道抹了斜角的石沿（看得清沙和石的分界，诚实条件 3）
  // 沙面比石面低一截（石面 +0.06，沙面 0），一张程序画的沙图（颗粒 + 耙纹），面上有一点起伏；车压过留辙
  const sw = sand.x[1] - sand.x[0] + 1, sh = sand.y[1] - sand.y[0] + 1;
  const SF = sandField(sw, sh);
  const sandMat = new THREE.MeshStandardMaterial({ map: SF.map, bumpMap: SF.bump, bumpScale: 3, roughness: 0.97, color: new THREE.Color(0.5, 0.45, 0.4) }); // G5：压暗一档，铜要比沙亮
  {
    const geo = new THREE.PlaneGeometry(sw * U, sh * U, sw * 18, sh * 18);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, Math.sin(x * 3.1 + z * 1.3) * 0.004 + Math.sin(z * 7.7 + x * 0.8) * 0.003);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, sandMat);
    const c = toWorld((sand.x[0] + sand.x[1]) / 2, (sand.y[0] + sand.y[1]) / 2);
    m.position.set(c.x, TOP + 0.008, c.z);
    m.receiveShadow = true;
    root.add(m);
  }
  // 车辙：轮子走过沙面，在颜色图和凹凸图上各压一道
  const rutLast: (THREE.Vector3 | null)[] = [null, null];
  let rutDirty = 0;
  const sx0w = toWorld(sand.x[0] - 0.5, sand.y[1] + 0.5);
  const toPx = (p: THREE.Vector3) => [((p.x - sx0w.x) / U) * SAND_PX, ((p.z - sx0w.z) / U) * SAND_PX] as const;
  const rut = (i: number, p: THREE.Vector3) => {
    const last = rutLast[i];
    rutLast[i] = p.clone();
    if (!last || last.distanceTo(p) > U * 1.5) return;
    const [ax, ay] = toPx(last), [bx, by] = toPx(p);
    const inside = (x: number, y: number) => x > -10 && y > -10 && x < SF.W + 10 && y < SF.H + 10;
    if (!inside(ax, ay) && !inside(bx, by)) return;
    for (const [g, st, w] of [
      [SF.gh, 'rgba(40,40,40,0.5)', 14],
      [SF.gc, 'rgba(70,58,44,0.32)', 13],
    ] as const) {
      g.strokeStyle = st;
      g.lineWidth = w;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
    }
    rutDirty++;
  };
  // 池壁（沙面到石面之间的一圈暗边）、石沿
  const edgeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.42, 0.37, 0.31), roughness: 0.75 });
  useL4Tex(edgeMat, 'l4_stone', { repeat: [3, 0.2] });
  for (const [a, b, c, d] of [
    [sand.x[0] - 0.62, sand.x[1] + 0.62, sand.y[0] - 0.62, sand.y[0] - 0.47],
    [sand.x[0] - 0.62, sand.x[1] + 0.62, sand.y[1] + 0.47, sand.y[1] + 0.62],
    [sand.x[0] - 0.62, sand.x[0] - 0.47, sand.y[0] - 0.47, sand.y[1] + 0.47],
    [sand.x[1] + 0.47, sand.x[1] + 0.62, sand.y[0] - 0.47, sand.y[1] + 0.47],
  ] as const)
    root.add(slab(a, b, c, d, 0.045, edgeMat, 0.04, 0.012));

  // ---- 外沿：场地边界外侧一圈矮沿（承重，诚实条件 1）。车场北沿和台的南沿是同一道
  const RIM_H = 0.14;
  const RIM_W = 0.32;
  void RIM_W;
  const mkRims = (x0: number, x1: number, y0: number, y1: number, skipS?: [number, number]) => {
    const r: Record<'N' | 'E' | 'S' | 'W', THREE.Mesh[]> = { N: [], E: [], S: [], W: [] };
    r.N.push(slab(x0 - RIM_W, x1 + RIM_W, y1, y1 + RIM_W, RIM_H, rimM()));
    r.E.push(slab(x1, x1 + RIM_W, y0, y1, RIM_H, rimM()));
    r.W.push(slab(x0 - RIM_W, x0, y0, y1, RIM_H, rimM()));
    if (skipS) {
      r.S.push(slab(x0 - RIM_W, skipS[0], y0 - RIM_W, y0, RIM_H, rimM()));
      r.S.push(slab(skipS[1], x1 + RIM_W, y0 - RIM_W, y0, RIM_H, rimM()));
    } else r.S.push(slab(x0 - RIM_W, x1 + RIM_W, y0 - RIM_W, y0, RIM_H, rimM()));
    for (const k of ['N', 'E', 'S', 'W'] as const) r[k].forEach((m) => root.add(m));
    return r;
  };
  const GATE: [number, number] = [PLATE[0] - 1.45, PLATE[0] + 1.45];
  const dockRims = mkRims(dx0, dx1, dy0, dy1, GATE);
  // 车场北沿：台南沿以外的两段（台的南沿就是车场北沿的中段）
  const yardRims: Record<'N' | 'E' | 'S' | 'W', THREE.Mesh[]> = { N: [], E: [], S: [], W: [] };
  yardRims.S.push(slab(yx0 - RIM_W, yx1 + RIM_W, yy0 - RIM_W, yy0, RIM_H, rimM()));
  yardRims.E.push(slab(yx1, yx1 + RIM_W, yy0, yy1, RIM_H, rimM()));
  yardRims.W.push(slab(yx0 - RIM_W, yx0, yy0, yy1, RIM_H, rimM()));
  yardRims.N.push(slab(yx0 - RIM_W, dx0 - RIM_W, yy1, yy1 + RIM_W, RIM_H, rimM()));
  yardRims.N.push(slab(dx1 + RIM_W, yx1 + RIM_W, yy1, yy1 + RIM_W, RIM_H, rimM()));
  for (const k of ['N', 'E', 'S', 'W'] as const) yardRims[k].forEach((m) => root.add(m));
  yardRims.N.push(...dockRims.S);

  // ---- 台墙（三面矮墙，口朝南）
  const cellMesh = new Map<string, THREE.Mesh>();
  // 台墙：每格一块刻莲瓣的石（须弥座的样子，贴图按格错开、连成一道），墙头压一道出檐的压顶石
  const WALL_H = 0.52;
  const wallM = (i: number) => {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.6, 0.54, 0.48), roughness: 0.82 });
    useL4Tex(m, 'l4_plinth', { repeat: [0.31, 1], bump: 0.02, offset: [i * 0.31, 0] });
    return m;
  };
  D.block.forEach((k, i) => {
    const [x, y] = k.split(',').map(Number);
    const m = slab(x - 0.5, x + 0.5, y - 0.5, y + 0.5, WALL_H, wallM(i), 0.06, 0.004);
    root.add(m);
    cellMesh.set('dock:' + k, m);
  });
  // 压顶：西墙、东墙、后墙各一条，出檐
  for (const [x0, x1, y0, y1] of [
    [2.42, 3.58, 8.42, 11.58],
    [6.42, 7.58, 8.42, 11.58],
    [3.5, 6.5, 10.42, 11.58],
  ] as const)
    root.add(slab(x0, x1, y0, y1, 0.07, stoneDark, 0.06 + WALL_H, 0.015));
  // 台基：台墙底下一圈略宽的阶石
  for (const [x0, x1, y0, y1] of [
    [2.36, 3.64, 8.36, 11.64],
    [6.36, 7.64, 8.36, 11.64],
    [3.6, 6.4, 10.36, 11.64],
  ] as const)
    root.add(slab(x0, x1, y0, y1, 0.05, stoneDark, 0.05, 0.01));
  // 圭：后墙正中一根石柱，柱顶一道南伸的石梁（盖在台口上方，比木人高）
  const guiX = 5;
  const beamGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.46, 0.12).multiplyScalar(0.8), alphaMap: glowStrip(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  beamGlow.renderOrder = 5;
  // 引臂指尖到位时的位置（车在 DOCK_GOAL、木人指午）：车中心往南 0.12 + 臂长；高 = 仙人座 + 肩高
  const tipY = 9 - (0.12 + FIG_S * ARM.len);
  const tipH = (FIG_Y - 0.12 + FIG_S * ARM.y) * CELL;
  const BEAM_Y = tipH + 0.5;
  const colm = slab(guiX - 0.32, guiX + 0.32, 10.65, 11.35, BEAM_Y + 0.02 - 0.58, stoneDark, 0.58);
  root.add(colm);
  // 柱脚一段刻莲瓣的座，柱头一只铜帽
  root.add(slab(guiX - 0.42, guiX + 0.42, 10.55, 11.45, 0.4, plinthM(0.4, 0.4), 0.18, 0.01));
  {
    const capB = slab(guiX - 0.38, guiX + 0.38, 10.6, 11.4, 0.08, bronzeMat(0.8), BEAM_Y + 0.2, 0.01);
    root.add(capB);
  }
  // 梁压暗（深色石），晨光那一线加色才显得出来
  // G5：梁两侧刻一道莲瓣（l4_plinth），压暗一点；顶面嵌铜尺
  const beamMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.42, 0.36, 0.31), roughness: 0.7 });
  useL4Tex(beamMat, 'l4_plinth', { repeat: [2, 1], bump: 0.02 });
  const beam = slab(guiX - 0.2, guiX + 0.2, tipY - 0.45, 11.45, 0.2, beamMat, BEAM_Y);
  root.add(beam);
  // 圭面：梁顶嵌一道铜尺，刻度一格一道（圭表的圭）
  {
    const L = (11.3 - (tipY - 0.35)) * U;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 1024;
    const g2 = c.getContext('2d')!;
    g2.fillStyle = '#000';
    g2.fillRect(0, 0, 64, 1024);
    g2.fillStyle = '#fff';
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const yy = (i / n) * 1020 + 2;
      const w = i % 10 === 0 ? 56 : i % 5 === 0 ? 40 : 24;
      g2.fillRect(32 - w / 2, yy - 2, w, 4);
    }
    g2.fillRect(4, 0, 4, 1024);
    g2.fillRect(56, 0, 4, 1024);
    const tick = canvasTex(c);
    const ruler = new THREE.Mesh(
      new THREE.PlaneGeometry(0.11, L),
      new THREE.MeshStandardMaterial({ color: 0xd4a85a, metalness: 0.9, roughness: 0.3, alphaMap: tick, transparent: true, depthWrite: false }),
    );
    ruler.rotation.x = -Math.PI / 2;
    const r0 = toWorld(guiX, (tipY - 0.35 + 11.3) / 2);
    ruler.position.set(r0.x, TOP + BEAM_Y + 0.202, r0.z);
    root.add(ruler);
    // 一线晨光：从承口那头（南）往北长
    const gGeo = new THREE.PlaneGeometry(0.22, L);
    gGeo.translate(0, L / 2, 0);
    beamGlow.geometry = gGeo;
    beamGlow.rotation.x = -Math.PI / 2;
    const s0 = toWorld(guiX, tipY - 0.35);
    beamGlow.position.set(s0.x, TOP + BEAM_Y + 0.21, s0.z);
    beamGlow.scale.y = 0.001;
    root.add(beamGlow);
  }
  // 承口：梁头吊下来一只铜口，口朝北（对着木人的手）；车到位时才落到引臂的高度
  const socket = new THREE.Group();
  {
    // 一片铜吊板（顶上云头），下面横着一只铜套管，喇叭口朝北对着木人的手
    const bm = bronzeMat(0.9);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.86, 0.1), bronzeMat(0.6));
    plate.position.y = 0.47;
    socket.add(plate);
    const cloud = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 20), bm);
    cloud.rotation.y = Math.PI / 2;
    cloud.position.y = 0.1;
    socket.add(cloud);
    const prof: [number, number][] = [
      [0.0, -0.14], [0.045, -0.14], [0.05, -0.12], [0.04, -0.1], [0.042, -0.02], [0.056, 0.0], [0.042, 0.02],
      [0.046, 0.08], [0.07, 0.12], [0.1, 0.15], [0.104, 0.165], [0.088, 0.165], [0.06, 0.13], [0.03, 0.1],
    ];
    const sleeve = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24), bm);
    sleeve.material.side = THREE.DoubleSide;
    sleeve.rotation.x = -Math.PI / 2; // 轴朝 -Z（北）
    socket.add(sleeve);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 6, 24), bronzeMat(1.1));
    band.position.z = 0.0;
    socket.add(band);
  }
  const sp = toWorld(guiX, tipY - 0.05);
  // 收着的时候比到位高 0.32（level4 的 dropSocket 落 0.32）
  socket.position.set(sp.x, TOP + tipH + 0.32, sp.z);
  socket.userData.up = socket.position.y;
  root.add(socket);

  // 承口落定时一闪
  const socketFlash = new THREE.PointLight(0xffc070, 0, 1.6, 1.8);
  socketFlash.position.set(sp.x, TOP + tipH, sp.z);
  root.add(socketFlash);
  const tip = new THREE.Vector3(sp.x, TOP + tipH, sp.z);

  // 台后墙朝南的一面：结局时显出一行刻字（平时看不见）
  const inscription = (() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.font = `600 92px "Kaiti SC","STKaiti","KaiTi",serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('車行有偏　正之以午', 512, 70);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.14),
      new THREE.MeshBasicMaterial({ map: canvasTex(c), color: new THREE.Color(1.0, 0.74, 0.4).multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    // 刻在圭梁东侧面上（低机位从东南看得见，车不挡）
    const w = toWorld(guiX + 0.2, (tipY - 0.45 + 11.45) / 2);
    m.position.set(w.x + 0.004, TOP + BEAM_Y + 0.1, w.z);
    m.rotation.y = Math.PI / 2;
    root.add(m);
    return m;
  })();

  // ---- 台门：南沿开口，两根门柱、门楣（刻「午」），门板关着时立在开口上，机括压下就沉下去
  const gate = new THREE.Group();
  {
    const g0 = toWorld(GATE[0], dy0);
    const g1 = toWorld(GATE[1], dy0);
    const w = Math.abs(g0.x - g1.x);
    const leaf = box(w, 0.42, 0.1, lacquerMat(0.7), 0.02);
    leaf.position.y = 0.21;
    gate.add(leaf);
    // 门板上两道铜条
    for (const yy of [0.1, 0.32]) {
      const s = box(w, 0.035, 0.11, mats.bronzeDark);
      s.position.y = yy;
      gate.add(s);
    }
    gate.position.set((g0.x + g1.x) / 2, TOP, g0.z + 0.03);
  }
  root.add(gate);
  const postMat = lacquerMat(0.62);
  postMat.userData.wuv = 0.9; // 旧漆（磨穿处露黑），按世界尺寸铺
  // 一直走透明那一遍（不透明度 1 时看着一样）：入台时关卡要把它淡出，中途切 transparent 会重编着色器、卡一下
  postMat.transparent = true;
  for (const gx of GATE) {
    const p = toWorld(gx, dy0);
    const post = box(0.16, LINTEL_H + 0.1, 0.16, postMat, 0.02);
    post.position.set(p.x - Math.sign(gx - PLATE[0]) * 0.08, TOP + (LINTEL_H + 0.1) / 2, p.z + 0.04);
    root.add(post);
  }
  const lintel = (() => {
    const a = toWorld(GATE[0] - 0.4, dy0);
    const b = toWorld(GATE[1] + 0.4, dy0);
    const m = box(Math.abs(a.x - b.x), 0.22, 0.2, postMat, 0.02);
    m.position.set((a.x + b.x) / 2, TOP + LINTEL_H + 0.12, a.z + 0.04);
    return m;
  })();
  root.add(lintel);
  const wu = new THREE.Mesh(
    new THREE.PlaneGeometry(0.2, 0.2),
    new THREE.MeshStandardMaterial({ map: glyphTex('午', '#e0b866'), transparent: true, metalness: 0.6, roughness: 0.45, depthWrite: false }),
  );
  wu.position.copy(lintel.position).add(new THREE.Vector3(0, 0, 0.105));
  root.add(wu);

  // ---- 机括石板：台门前一块方石，四边铜框
  const plate = slab(PLATE[0] - 1.3, PLATE[0] + 1.3, PLATE[1] - 1.3, PLATE[1] + 1.3, 0.04, stoneDark, 0);
  root.add(plate);
  for (const [a, b, c, d] of [
    [-1.35, 1.35, -1.35, -1.25],
    [-1.35, 1.35, 1.25, 1.35],
    [-1.35, -1.25, -1.3, 1.3],
    [1.25, 1.35, -1.3, 1.3],
  ] as const)
    root.add(slab(PLATE[0] + a, PLATE[0] + b, PLATE[1] + c, PLATE[1] + d, 0.05, mats.bronzeDark, 0, 0));

  // ---- 车棚：矮栏、门框（无顶，好看进去）
  // 棚墙是挡车的格（诚实条件 1），做成矮栏：每格一段黑红旧漆的地栿（撞上了亮它），上面两根望柱，一道扶手连通
  const SILL_H = 0.14;
  const RAIL_H = 0.46;
  const railLac = lacquerMat(0.55, true);
  railLac.userData.wuv = 0.8;
  for (const k of Y.block) {
    const [x, y] = k.split(',').map(Number);
    if (x === -3 && y >= -12 && y <= -10) continue; // 鼓车占的三格
    const sill = lacquerMat(0.6, true);
    sill.userData.wuv = 0.8;
    const m = slab(x - 0.5, x + 0.5, y - 0.5, y + 0.5, SILL_H, sill, 0, 0.01);
    root.add(m);
    cellMesh.set('yard:' + k, m);
    for (const o of [-0.25, 0.25]) {
      const horiz = y === -6;
      const p = toWorld(x + (horiz ? o : 0), y + (horiz ? 0 : o));
      const post = box(0.05, RAIL_H - SILL_H, 0.05, railLac, 0.008);
      post.position.set(p.x, TOP + SILL_H + (RAIL_H - SILL_H) / 2, p.z);
      root.add(post);
    }
  }
  // 扶手：北栏、东栏、外沿两道（棚的西、南就是车场外沿，也立一道矮栏）
  for (const [x0, x1, y0, y1] of [
    [-4.5, 2.5, -6.08, -5.92],
    [1.92, 2.08, -14.5, -10.5],
    [yx0 - 0.24, yx0 - 0.08, yy0, -5.5],
    [yx0, 2.5, yy0 - 0.24, yy0 - 0.08],
  ] as const) {
    const r = slab(x0, x1, y0, y1, 0.05, railLac, RAIL_H, 0.01);
    root.add(r);
  }
  for (const [x0, x1, y0, y1] of [
    [yx0 - 0.28, yx0 - 0.04, yy0, -5.5],
    [yx0, 2.5, yy0 - 0.28, yy0 - 0.04],
  ] as const)
    root.add(slab(x0, x1, y0, y1, SILL_H, railLac, RIM_H - 0.02, 0.01));
  // 门框：乌头门的样子，两根漆柱、柱头铜帽，一道额枋（棚门朝东）
  const doorLac = lacquerMat(0.7, true);
  doorLac.userData.wuv = 1.0;
  for (const yy of [-10.5, -6.5]) {
    const p = toWorld(2, yy);
    // 门比车顶的木仙人高（车从门下开出去）
    const post = box(0.16, 1.95, 0.16, doorLac, 0.02);
    post.position.set(p.x, TOP + 0.975, p.z);
    root.add(post);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.14, 12), bronzeMat(0.8));
    cap.position.set(p.x, TOP + 2.02, p.z);
    root.add(cap);
  }
  {
    const a = toWorld(2, -10.75);
    const b = toWorld(2, -6.25);
    const m = box(0.14, 0.14, Math.abs(a.z - b.z), doorLac, 0.02);
    m.position.set(a.x, TOP + 1.86, (a.z + b.z) / 2);
    root.add(m);
  }

  // ---- 校南处：门外石板上浅刻二十四向。正面只看得出一圈浅痕；举镜才显出字（诚实条件：斜光）
  const roseC = engraveCanvas([...XIANG24]);
  const roseTex = canvasTex(roseC);
  const rp = toWorld(ROSE.x, ROSE.y);
  const R = ROSE.r * U;
  const rose = new THREE.Mesh(
    new THREE.CircleGeometry(R, 64),
    new THREE.MeshStandardMaterial({ map: roseTex, transparent: true, opacity: 0.1, color: 0x000000, depthWrite: false, roughness: 1 }),
  );
  rose.rotation.x = -Math.PI / 2;
  rose.position.set(rp.x, TOP + 0.004, rp.z);
  root.add(rose);
  const roseGlow = new THREE.Mesh(new THREE.CircleGeometry(R, 64), ctx.lens.glowMat(roseTex, 0xd8843a, 1.0));
  roseGlow.rotation.x = -Math.PI / 2;
  roseGlow.position.set(rp.x, TOP + 0.008, rp.z);
  ctx.lens.add(roseGlow, 1);
  root.add(roseGlow);

  // ---- 高亮：轮下那一格、接触点
  // 一圈细框、框里很淡（冷玩评测：原来整格平涂的一块半透明白片，像没做完的占位物，还被当成了轫本身）
  const cellMark = new THREE.Mesh(
    new THREE.PlaneGeometry(U * 0.96, U * 0.96),
    new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: cellFrameTex(), transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false }),
  );
  cellMark.rotation.x = -Math.PI / 2;
  cellMark.renderOrder = 4;
  root.add(cellMark);
  const hitMark = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff7a40, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  hitMark.renderOrder = 6;
  root.add(hitMark);

  shadowed(root);
  rose.castShadow = roseGlow.castShadow = cellMark.castShadow = hitMark.castShadow = false;

  let flash = 0;
  let flashHold = 0;
  let flashT = 0;
  let flashed: THREE.Mesh[] = [];
  const flashMany: Yard['flashMany'] = (list, hold = 0) => {
    for (const m of flashed) ((m.material as THREE.MeshStandardMaterial).emissive ?? new THREE.Color()).set(0);
    flashed = [];
    for (const { key, rim } of list) {
      if (key) {
        const m = cellMesh.get(key);
        if (m && !flashed.includes(m)) flashed.push(m);
      }
      if (rim) for (const m of (rim.field === 'yard' ? yardRims : dockRims)[rim.side]) if (!flashed.includes(m)) flashed.push(m);
    }
    flash = 1;
    flashHold = hold;
    flashT = 0;
  };
  // 栏杆、门柱、压顶、圭柱：按世界尺寸铺贴图（见 worldUV）
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    const u = m.isMesh ? ((m.material as THREE.Material).userData?.wuv as number | undefined) : undefined;
    if (u) worldUV(m, u);
  });
  return {
    root,
    gate,
    cellMesh,
    rims: { yard: yardRims, dock: dockRims },
    socket,
    rose,
    roseGlow,
    wu,
    beamGlow,
    inscription,
    socketFlash,
    tip,
    plate,
    cellMark,
    hitMark,
    flashCell: (key, rim, hold = 0) => flashMany([{ key, rim }], hold),
    flashMany,
    flashOff(now = false) {
      flashHold = 0;
      if (now) flash = 0;
    },
    gateMat: postMat,
    rut,
    rutBreak() {
      rutLast[0] = rutLast[1] = null;
    },
    update(dt: number) {
      if (rutDirty) {
        rutDirty = 0;
        SF.map.needsUpdate = true;
        SF.bump.needsUpdate = true;
      }
      // 先亮着不动（hold 秒），再暗下去；亮着的时候缓缓地一明一暗，远机位里也找得到（冷玩评测：一闪即逝，看不清是哪一处）
      if (flashHold > 0) flashHold -= dt;
      else flash = Math.max(0, flash - dt * 1.2);
      flashT += dt;
      const pulse = flash * (0.78 + 0.22 * Math.sin(flashT * 5.2));
      for (const m of flashed) {
        const mat = m.material as THREE.MeshStandardMaterial;
        // 浏览器里看：0.8 时整段矮沿、整块墙烧成一条白，压到暖橙
        mat.emissive?.setRGB(0.42 * pulse, 0.15 * pulse, 0.04 * pulse);
      }
      const hm = hitMark.material as THREE.MeshBasicMaterial;
      hm.opacity = Math.min(0.85, flash * 1.4);
      hitMark.scale.setScalar(1 + (1 - flash) * 0.8 + 0.12 * Math.sin(flashT * 5.2) * flash);
    },
  };
}
