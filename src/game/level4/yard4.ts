import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, hitMat, shadowed } from '../mats';
import { ARM, bronzeMat, FIG_S, FIG_Y, lacquerMat, makeGear, polishedBronze } from './car4';
import { fallenLeaves, floorMat } from './ground4';
import { bar, Batch, cut, type Geo, kit4, rivet, rod, turned } from './joinery4';
import { DISC, DOCK_GOAL, MAN_Z, PARK, type Placed, ROUTE_LEN, routeAt } from './logic';
import { CELL, PLINTH_H, toWorld, TOP } from './station4';
import { useL4Tex } from './tex4';

/**
 * 场地：一整块石须弥座。西南角是车棚（圆石盘、北栏、东边门框、工具架），石面上两道凹辙从石盘出门、
 * 左弯、缓弯、右弯，到东南窗下；窗下一根圭柱挑着石梁，梁头吊一只铜承口，等着木人的手。
 * 位置都照 logic.ts 的格摆。
 */

const U = CELL;
/** 西边踏跺对着哪一行 */
const STEP_Y = -7.2;
/** 石座在场地坐标里的范围 */
export const BASE = { x0: -7.5, x1: 7.5, y0: -17.6, y1: 14.3 } as const;

export interface Yard {
  root: THREE.Group;
  /** 承口（圭梁头吊下来的铜口），到位时落下 */
  socket: THREE.Group;
  /** 结局：晨光顺圭面亮起的一线（scale.y 0→1 从承口那头往窗那边长）、梁侧显出的刻字、承口一闪 */
  beamGlow: THREE.Mesh;
  inscription: THREE.Mesh;
  socketFlash: THREE.PointLight;
  /** 承口到位时的世界位置（引臂指尖） */
  tip: THREE.Vector3;
  /** 工具架上那只大齿轮、整块挂板的点区 */
  rackGear: THREE.Object3D;
  rackHit: THREE.Mesh;
  /** 石盘（可以踩上去转车的那一圈），亮一亮用 */
  discGlow: THREE.MeshBasicMaterial;
  /** 地上那道窗光：从石盘一直铺到窗那边 */
  sunbeam: THREE.MeshBasicMaterial;
}

/** 场地坐标的矩形 [x0, x1]×[y0, y1] → 世界里摆一块 */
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

/** 圭梁上那一线光的形状：横向柔边、越往前头越亮 */
function glowStrip(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 256; y++) {
    const v = Math.round(255 * (0.45 + 0.55 * (1 - y / 255)));
    const row = g.createLinearGradient(0, 0, 64, 0);
    row.addColorStop(0, 'rgba(0,0,0,1)');
    row.addColorStop(0.5, `rgb(${v},${v},${v})`);
    row.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = row;
    g.fillRect(0, y, 64, 1);
  }
  return canvasTex(c);
}

/** 地上窗光的晕：近石盘那头淡、近窗那头亮，边上虚（窗格是真的光照出来的，见 station4 的灯罩） */
function sunbeamTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 256; y++) {
    const v = Math.round(255 * Math.pow(y / 255, 1.2) * Math.min(1, (255 - y) / 14));
    const row = g.createLinearGradient(0, 0, 64, 0);
    row.addColorStop(0, '#000');
    row.addColorStop(0.35, `rgb(${v},${v},${v})`);
    row.addColorStop(0.65, `rgb(${v},${v},${v})`);
    row.addColorStop(1, '#000');
    g.fillStyle = row;
    g.fillRect(0, y, 64, 1);
  }
  return canvasTex(c);
}

/** 一道凹辙：沿 path 扫一个「棱—槽—棱」的断面，side 是离路中线多远 */
function rutGeometry(path: Placed[], side: number): { ridge: THREE.BufferGeometry; slot: THREE.BufferGeometry } {
  // 断面：横向（格）、高（格）
  const prof: [number, number][] = [[-0.25, 0], [-0.215, 0.05], [-0.15, 0.062], [-0.115, 0.004], [0.115, 0.004], [0.15, 0.062], [0.215, 0.05], [0.25, 0]];
  const sweep = (from: number, to: number) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    let run = 0;
    // 两头各半格慢慢收平，不露断口
    const len = path.reduce((a, p, i) => a + (i ? Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0);
    const n = to - from + 1;
    path.forEach((p, i) => {
      if (i) run += Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y);
      const nx = Math.cos(p.ang), ny = -Math.sin(p.ang);
      for (let k = from; k <= to; k++) {
        const [o, h] = prof[k];
        const e = Math.min(1, Math.min(run, len - run) / 0.5);
        const w = toWorld(p.x + nx * (side + o), p.y + ny * (side + o), (h - 0.004) * U * e * (2 - e) + 0.0016);
        pos.push(w.x, w.y, w.z);
        uv.push(run * 0.35, k * 0.12);
      }
      if (i) for (let k = 0; k < n - 1; k++) {
        const a = (i - 1) * n + k, b = a + 1, c = i * n + k, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  return { ridge: sweep(0, 7), slot: sweep(3, 4) };
}

export function buildYard(ctx: Ctx): Yard {
  const { stage } = ctx;
  const root = new THREE.Group();
  stage.scene.add(root);

  // ---- 材质：青石压暗、偏暖（清晨守第一关的暗调）；座身刻莲瓣
  const kit = kit4(ctx, 1);
  const { lac } = kit;
  const b = new Batch(root);
  const X = Math.PI / 2;
  const RAW = { wear: 99 };
  const FY = PARK.y + 1.75; // 北栏
  const GX = 1.35; // 门
  const [gy0, gy1] = [-12.4, -7.6];
  const guiX = DOCK_GOAL[0];
  const POST_Y = 3.5;
  /** 石面上有东西立着的地方：底下发暗、积土、挂住落叶 */
  const FOOT: [number, number, number, number][] = [[BASE.x0 + 0.5, FY, GX, FY], [GX, gy1, GX, FY]];
  const stone = floorMat(BASE, [[GX, gy0, 1.1], [GX, gy1, 1.1], [guiX, POST_Y, 1.5], [-1.5, FY - 0.35, 0.6], [0.8, FY - 0.35, 0.6]], FOOT);
  const stoneDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.22, 0.18), roughness: 0.9 });
  useL4Tex(stoneDark, 'l4_stone', { bump: 0.01 });
  stoneDark.userData.wuv = 1.4;
  const stoneLight = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.6, 0.44, 0.33), roughness: 0.8, side: THREE.DoubleSide });
  useL4Tex(stoneLight, 'l4_stone', { bump: 0.01 });
  const slotMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.075, 0.06, 0.05), roughness: 0.95, side: THREE.DoubleSide });
  useL4Tex(slotMat, 'l4_stone', { bump: 0.01 });
  const brass = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.66, 0.43, 0.2), metalness: 1, roughness: 0.32, envMapIntensity: 1.6 });
  const plinthM = (len: number, h: number) => {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.56, 0.5), roughness: 0.85 });
    useL4Tex(m, 'l4_plinth', { repeat: [Math.max(1, Math.round(len / (h * 4))), 1], bump: 0.02 });
    return m;
  };

  // ---- 石座：石面、压边、束腰一圈莲瓣，下面黑漆托板、四角铜包脚
  root.add(slab(BASE.x0, BASE.x1, BASE.y0, BASE.y1, 0.1, stone, -0.1));
  {
    const M = 0.6;
    const a = toWorld(BASE.x0 - M, BASE.y0 - M), e = toWorld(BASE.x1 + M, BASE.y1 + M);
    const W = Math.abs(a.x - e.x), Dd = Math.abs(a.z - e.z);
    const cx = (a.x + e.x) / 2, cz = (a.z + e.z) / 2;
    const cap = box(W, 0.1, Dd, stoneDark, 0.02);
    cap.position.set(cx, TOP - 0.105, cz);
    root.add(cap);
    // 石面四周一道阶条石：一块块拼的，高低差一点，棱角磕过；车场到这儿为止
    let k = 0;
    const edge = (x0: number, y0: number, x1: number, y1: number) => {
      const alongX = Math.abs(x1 - x0) > Math.abs(y1 - y0);
      const L = (alongX ? x1 - x0 : y1 - y0) * U;
      const n = Math.round(L / 0.78);
      for (let i = 0; i < n; i++) {
        k++;
        const t = (i + 0.5) / n;
        const p = toWorld(x0 + (x1 - x0) * t * (alongX ? 1 : 0) + (alongX ? 0 : 0.0), y0 + (alongX ? 0 : (y1 - y0) * t));
        const len = L / n - 0.007, hh = 0.078 + 0.008 * Math.sin(k * 2.7);
        b.bar(kit.stone, alongX ? [len, hh, 0.125] : [0.125, hh, len], [p.x, TOP - 0.012 + hh / 2, p.z], { tone: 0.92 + 0.16 * Math.sin(k * 5.1), wear: 1.5 }, { c: 0.01, slab: true });
      }
    };
    for (const y of [BASE.y0 - 0.15, BASE.y1 + 0.15]) edge(BASE.x0 - 0.3, y, BASE.x1 + 0.3, y);
    for (const x of [BASE.x0 - 0.15, BASE.x1 + 0.15]) edge(x, BASE.y0, x, BASE.y1);
    // 西边正对车棚一处踏跺：三级，两旁垂带
    const sx = toWorld(BASE.x0 - 0.3, 0).x - 0.02, sz = toWorld(0, STEP_Y).z;
    for (let i = 0; i < 3; i++) {
      const hh = PLINTH_H * (0.75 - i * 0.25);
      for (const j of [-1, 0, 1]) b.bar(kit.stone, [0.15, hh, 0.415], [sx - 0.075 - i * 0.14, TOP - PLINTH_H + hh / 2, sz + j * 0.42], { tone: 0.95 + 0.07 * j - 0.04 * i, wear: 2 }, { c: 0.012, slab: true });
    }
    for (const j of [-1, 1]) {
      const L = Math.hypot(0.46, PLINTH_H * 0.8);
      b.bar(kit.stone, [L, 0.09, 0.13], [sx - 0.21, TOP - PLINTH_H * 0.52, sz + j * 0.71], { tone: 0.9, wear: 1.6 }, { c: 0.014, slab: true }, [0, 0, Math.atan2(PLINTH_H * 0.8, 0.46)]);
    }
    const bands: [number, number, number, boolean][] = [
      [0.06, -0.185, 0.03, false],
      [PLINTH_H - 0.295, -0.215 - (PLINTH_H - 0.295) / 2, 0.07, true],
      [0.08, -PLINTH_H + 0.04, -0.02, false],
    ];
    for (const [h, y, inset, carved] of bands) {
      for (const [len, ox, oz, ry] of [
        [W - inset * 2, 0, Dd / 2 - inset, 0],
        [W - inset * 2, 0, -Dd / 2 + inset, Math.PI],
        [Dd - inset * 2, W / 2 - inset, 0, Math.PI / 2],
        [Dd - inset * 2, -W / 2 + inset, 0, -Math.PI / 2],
      ] as const) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(len, h), carved ? plinthM(len, h) : stoneDark);
        face.position.set(cx + ox, TOP + y, cz + oz);
        face.rotation.y = ry;
        root.add(face);
      }
      const core = box(W - inset * 2 - 0.01, h, Dd - inset * 2 - 0.01, stoneDark, 0);
      core.position.set(cx, TOP + y, cz);
      root.add(core);
    }
    const tray = box(W + 0.3, 0.12, Dd + 0.3, lacquerMat(0.45), 0.03);
    tray.position.set(cx, TOP - PLINTH_H - 0.05, cz);
    root.add(tray);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const c = box(0.34, 0.15, 0.34, bronzeMat(0.75), 0.02);
        c.position.set(cx + sx * (W / 2 + 0.02), TOP - PLINTH_H - 0.05, cz + sz * (Dd / 2 + 0.02));
        root.add(c);
      }
  }

  // ---- 圆石盘：车在上面原地转。盘面比地面亮一档，外圈嵌铜；车轮压着的一圈是凹槽
  const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, h: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    const w = toWorld(x, y);
    m.position.set(w.x, TOP + h, w.z);
    root.add(m);
    return m;
  };
  const turntable = (x: number, y: number, R: number, bright: THREE.Material) => {
    flat(new THREE.CircleGeometry(R * U, 72), bright, x, y, 0.0025);
    flat(new THREE.RingGeometry((R - 0.02) * U, (R + 0.07) * U, 72), brass, x, y, 0.0035);
    flat(new THREE.RingGeometry((R + 0.07) * U, (R + 0.16) * U, 72), slotMat, x, y, 0.003);
    flat(new THREE.RingGeometry(0.885 * U, 1.115 * U, 72), slotMat, x, y, 0.0045);
    for (const r of [0.86, 1.14]) flat(new THREE.RingGeometry((r - 0.025) * U, (r + 0.025) * U, 72), brass, x, y, 0.005);
  };
  const discM = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.47, 0.36), roughness: 0.7 });
  useL4Tex(discM, 'l4_stone', { bump: 0.01 });
  turntable(DISC[0], DISC[1], 1.72, discM);
  turntable(PARK.x, DISC[1], 1.22, discM);
  // 盘心一颗铜钉
  flat(new THREE.CircleGeometry(0.16 * U, 24), brass, DISC[0], DISC[1], 0.005);
  // 盘沿上一圈光：左右都转过、手没动的时候亮起来
  const discGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  flat(new THREE.RingGeometry(1.62 * U, 1.9 * U, 72), discGlow, DISC[0], DISC[1], 0.008).renderOrder = 4;

  // ---- 凹辙：两道低棱夹一道槽
  const addRuts = (path: Placed[]) => {
    for (const side of [-1, 1]) {
      const { ridge, slot } = rutGeometry(path, side);
      root.add(new THREE.Mesh(ridge, stoneLight), new THREE.Mesh(slot, slotMat));
    }
  };
  {
    const main: Placed[] = [];
    // 到停车处为止：前头两尺有一道铜挡
    for (let d = 1.75; d < ROUTE_LEN + 0.25; d += 0.08) main.push(d <= ROUTE_LEN ? routeAt(d) : { x: 5, y: 9 - (d - ROUTE_LEN), ang: Math.PI });
    addRuts(main);
    // 鼓车停的地方往南到小石盘
    const spur: Placed[] = [];
    for (let y = PARK.y + 0.4; y >= DISC[1] + 1.12; y -= 0.1) spur.push({ x: PARK.x, y, ang: Math.PI });
    addRuts(spur);
  }
  for (const sx of [-1, 1]) {
    const b = slab(DOCK_GOAL[0] + sx - 0.3, DOCK_GOAL[0] + sx + 0.3, 8.3, 8.55, 0.045, brass, 0, 0.01);
    root.add(b);
  }

  // ---- 地上的窗光
  const sunbeam = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.3), map: sunbeamTex(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  {
    const y0 = DISC[1] - 1.25, y1 = BASE.y0 + 0.02;
    const m = flat(new THREE.PlaneGeometry(4.4 * U, (y0 - y1) * U), sunbeam, DISC[0], (y0 + y1) / 2, 0.0065);
    m.renderOrder = 3;
  }

  // ---- 圭：窗下一根石柱，柱顶一道石梁往北伸，梁头吊着承口
  // 引臂指尖到位时的位置：车在 DOCK_GOAL 朝南、木人的手指着窗
  const tipY = DOCK_GOAL[1] - (MAN_Z + FIG_S * ARM.len);
  const tipH = (FIG_Y - 0.12 + FIG_S * ARM.y) * U;
  const BEAM_Y = tipH + 0.5;
  const END_Y = tipY + 0.45;
  {
    // 柱：两层方台，一段收上去的覆座，柱身微收，柱头铜帽；梁是一条整石，两头包铜
    const c = toWorld(guiX, POST_Y);
    const at = (h: number): [number, number, number] => [c.x, TOP + h, c.z];
    b.bar(kit.stone, [0.5, 0.075, 0.52], at(0.036), { tone: 0.8, wear: 2 }, { c: 0.014, slab: true });
    b.bar(kit.stone, [0.4, 0.06, 0.42], at(0.1), { tone: 0.92, wear: 1.6 }, { c: 0.012, slab: true });
    b.bar(kit.stone, [0.36, 0.16, 0.38], at(0.205), { tone: 1, wear: 1.3 }, { c: 0.02, slab: true, top: [0.8, 0.82] });
    b.bar(kit.brass, [0.285, 0.035, 0.31], at(0.3), { tone: 0.7 }, { c: 0.006 });
    b.bar(kit.stone, [0.262, BEAM_Y - 0.29, 0.286], at(0.31 + (BEAM_Y - 0.29) / 2), { tone: 1.02, wear: 1.8 }, { c: 0.02, slab: true, top: [0.9, 0.9] });
    b.bar(kit.brass, [0.3, 0.05, 0.33], at(BEAM_Y - 0.03), { tone: 0.75 }, { c: 0.01 });
    b.bar(kit.brass, [0.304, 0.08, 0.328], at(BEAM_Y + 0.24), { tone: 0.8 }, { c: 0.014, top: [0.86, 0.86] });
    const z0 = toWorld(guiX, POST_Y - 0.45).z, z1 = toWorld(guiX, END_Y).z;
    b.bar(kit.stone, [0.16, 0.2, Math.abs(z1 - z0)], [c.x, TOP + BEAM_Y + 0.1, (z0 + z1) / 2], { tone: 0.9, wear: 1.8 }, { c: 0.01, slab: true });
    for (const z of [z0 - 0.02, z1 + 0.02]) b.bar(kit.brass, [0.168, 0.196, 0.05], [c.x, TOP + BEAM_Y + 0.1, z], { tone: 0.8 }, { c: 0.008 });
  }
  const beamGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.46, 0.12).multiplyScalar(0.8), alphaMap: glowStrip(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  beamGlow.renderOrder = 5;
  {
    // 圭面：梁顶嵌一道铜尺，刻度一格一道
    const s0 = END_Y - 0.1, s1 = POST_Y + 0.42;
    const L = (s0 - s1) * U;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 1024;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, 64, 1024);
    g.fillStyle = '#fff';
    for (let i = 0; i <= 40; i++) {
      const w = i % 10 === 0 ? 56 : i % 5 === 0 ? 40 : 24;
      g.fillRect(32 - w / 2, (i / 40) * 1020, w, 4);
    }
    g.fillRect(4, 0, 4, 1024);
    g.fillRect(56, 0, 4, 1024);
    const ruler = new THREE.Mesh(
      new THREE.PlaneGeometry(0.11, L),
      new THREE.MeshStandardMaterial({ color: 0xd4a85a, metalness: 0.9, roughness: 0.3, alphaMap: canvasTex(c), transparent: true, depthWrite: false }),
    );
    ruler.rotation.x = -Math.PI / 2;
    const r0 = toWorld(guiX, (s0 + s1) / 2);
    ruler.position.set(r0.x, TOP + BEAM_Y + 0.202, r0.z);
    root.add(ruler);
    // 一线晨光：从承口那头往窗那边长
    const gGeo = new THREE.PlaneGeometry(0.22, L);
    gGeo.translate(0, L / 2, 0);
    beamGlow.geometry = gGeo;
    beamGlow.rotation.set(-Math.PI / 2, 0, Math.PI);
    const g0 = toWorld(guiX, s0);
    beamGlow.position.set(g0.x, TOP + BEAM_Y + 0.21, g0.z);
    beamGlow.scale.y = 0.001;
    root.add(beamGlow);
  }
  // 承口：一片铜吊板，下面横着一只铜套管，喇叭口朝北对着木人的手；车到位时才落到引臂的高度
  const socket = new THREE.Group();
  {
    const bm = bronzeMat(0.9);
    // 吊板：两根铜条夹一道穿了孔的铜片，销子钉牢
    const k = new Batch(socket);
    k.bar(kit.brass, [0.016, 0.86, 0.07], [0, 0.47, 0], { tone: 0.32, wear: 0.6 }, { c: 0.003 });
    for (const z of [-0.042, 0.042]) k.bar(kit.brass, [0.03, 0.86, 0.018], [0, 0.47, z], { tone: 0.5 }, { c: 0.004 });
    for (const y of [0.16, 0.3, 0.44, 0.58]) {
      k.bar(kit.brass, [0.028, 0.02, 0.1], [0, y, 0], { tone: 0.48 }, { c: 0.004 });
      for (const sx of [-1, 1]) k.put(kit.brass, rivet(0.008), [sx * 0.014, y, 0], [0, 0, -sx * X], { tone: 1.1 });
    }
    k.flush();
    const cloud = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 20), bm);
    cloud.rotation.y = Math.PI / 2;
    cloud.position.y = 0.1;
    socket.add(cloud);
    const prof: [number, number][] = [
      [0.0, -0.14], [0.045, -0.14], [0.05, -0.12], [0.04, -0.1], [0.042, -0.02], [0.056, 0.0], [0.042, 0.02],
      [0.046, 0.08], [0.07, 0.12], [0.1, 0.15], [0.104, 0.165], [0.088, 0.165], [0.06, 0.13], [0.03, 0.1],
    ];
    const sleeve = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24), bm);
    (sleeve.material as THREE.Material).side = THREE.DoubleSide;
    sleeve.rotation.x = -Math.PI / 2; // 轴朝 -Z（北）
    socket.add(sleeve);
    socket.add(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 6, 24), bronzeMat(1.1)));
  }
  const sp = toWorld(guiX, tipY - 0.05);
  // 收着的时候比到位高 0.32
  socket.position.set(sp.x, TOP + tipH + 0.32, sp.z);
  socket.userData.up = socket.position.y;
  root.add(socket);
  const socketFlash = new THREE.PointLight(0xffc070, 0, 1.6, 1.8);
  socketFlash.position.set(sp.x, TOP + tipH, sp.z);
  root.add(socketFlash);
  const tip = new THREE.Vector3(sp.x, TOP + tipH, sp.z);

  // 圭梁西侧面：结局时显出一行刻字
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
    const w = toWorld(guiX - 0.2, (POST_Y + 0.4 + END_Y) / 2);
    m.position.set(w.x - 0.004, TOP + BEAM_Y + 0.1, w.z);
    m.rotation.y = -Math.PI / 2;
    root.add(m);
    return m;
  })();

  // ---- 车棚：北边、东边一道单勾栏，东边开门，立一座带顶的门架
  // 望柱（莲苞头）之间：地栿、华板（镂海棠）、盆唇，上头几只瘿项托着寻杖
  const bud = turned([[0.024, 0], [0.036, 0.008], [0.036, 0.016], [0.022, 0.026], [0.024, 0.032], [0.042, 0.052], [0.044, 0.07], [0.032, 0.1], [0.012, 0.122], [0, 0.128]], 14);
  const waist = turned([[0.013, 0], [0.013, 0.012], [0.026, 0.045], [0.026, 0.058], [0.012, 0.08], [0.012, 0.088], [0.03, 0.104], [0.03, 0.116], [0, 0.116]], 10);
  const begonia = (cx: number, cy: number, rx: number, ry: number) => {
    // 海棠池：四瓣相接的长圆洞
    const p = new THREE.Path();
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const a = -(i / n) * Math.PI * 2;
      const k = 0.8 + 0.2 * Math.abs(Math.cos(a * 2)) ** 0.6;
      const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
      i ? p.lineTo(x, y) : p.moveTo(x, y);
    }
    return p;
  };
  const panels = new Map<string, Geo>();
  const pierced = (L: number, h: number) => {
    const key = L.toFixed(3);
    let g = panels.get(key);
    if (!g) {
      const s = new THREE.Shape();
      s.moveTo(-L / 2, -h / 2);
      s.lineTo(L / 2, -h / 2);
      s.lineTo(L / 2, h / 2);
      s.lineTo(-L / 2, h / 2);
      s.closePath();
      const n = Math.max(1, Math.round(L / 0.27));
      for (let i = 0; i < n; i++) s.holes.push(begonia(((i + 0.5) / n - 0.5) * L, 0, (L / n) * 0.37, h * 0.3));
      panels.set(key, (g = cut(s, 0.022, 0.005, 4)));
    }
    return g;
  };
  const fence = (x0: number, y0: number, x1: number, y1: number, ends: [boolean, boolean]) => {
    const A = toWorld(x0, y0), Z = toWorld(x1, y1);
    const L = A.distanceTo(Z), ry = Math.atan2(-(Z.z - A.z), Z.x - A.x);
    const at = (t: number, h: number): [number, number, number] => [A.x + ((Z.x - A.x) * t) / L, TOP + h, A.z + ((Z.z - A.z) * t) / L];
    const turn: [number, number, number] = [0, ry, 0];
    b.bar(kit.stone, [L + 0.1, 0.036, 0.14], at(L / 2, 0.014), { tone: 0.8, wear: 1.3 }, { c: 0.008, slab: true }, turn);
    const n = Math.max(1, Math.round(L / 0.92)), S = L / n;
    for (let i = 0; i <= n; i++) {
      if ((i === 0 && !ends[0]) || (i === n && !ends[1])) continue;
      b.bar(lac, [0.082, 0.5, 0.082], at(i * S, 0.28), { tone: 0.95, wear: 1.4 }, { c: 0.011 }, turn);
      b.bar(lac, [0.098, 0.02, 0.098], at(i * S, 0.52), { tone: 0.72, wear: 1.2 }, { c: 0.006 }, turn);
      b.put(kit.brass, bud, at(i * S, 0.53), [0, 0, 0], { tone: 0.95 });
      b.bar(kit.brass, [0.09, 0.05, 0.09], at(i * S, 0.062), { tone: 0.8 }, { c: 0.006 }, turn);
      // 地栿、盆唇的榫从望柱另一面穿出来
      for (const s of [-1, 1]) b.bar(lac, [0.024, 0.03, 0.012], [at(i * S, 0.288)[0] + Math.sin(ry) * s * 0.044, TOP + 0.288, at(i * S, 0)[2] + Math.cos(ry) * s * 0.044], RAW, { c: 0.003 }, turn);
    }
    const W = S - 0.082;
    for (let i = 0; i < n; i++) {
      const m = (i + 0.5) * S;
      b.bar(lac, [W, 0.05, 0.062], at(m, 0.063), { tone: 0.62, wear: 1.2 }, { c: 0.008 }, turn);
      b.put(lac, pierced(W, 0.178), at(m, 0.176), turn, { tone: 0.86, wear: 1.2 });
      b.bar(lac, [W, 0.034, 0.058], at(m, 0.286), { tone: 0.9, wear: 1.3 }, { c: 0.009 }, turn);
      for (const t of [-0.3, 0, 0.3]) b.put(lac, waist, at(m + t * W, 0.302), [0, 0, 0], { tone: 0.95, wear: 1.2 });
      b.put(lac, rod(0.022, W + 0.004, 10), at(m, 0.438), [0, ry, X], { tone: 1.05, wear: 1.5 });
    }
  };
  fence(BASE.x0 + 0.5, FY, GX, FY, [true, true]);
  fence(GX, FY, GX, gy1 + 0.36, [false, true]);

  // ---- 门架：两根圆柱（覆盆础、上收），小额枋、折柱花板、大额枋，坐斗挑檐，上面一道两坡瓦顶
  {
    const pz = [toWorld(GX, gy0).z, toWorld(GX, gy1).z];
    const px = toWorld(GX, 0).x, cz = (pz[0] + pz[1]) / 2, span = Math.abs(pz[0] - pz[1]);
    const que = (() => {
      // 雀替：三层卷瓣，往柱子那头越来越厚
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(0.36, 0);
      s.quadraticCurveTo(0.352, -0.036, 0.305, -0.034);
      s.quadraticCurveTo(0.292, -0.082, 0.22, -0.074);
      s.quadraticCurveTo(0.205, -0.128, 0.125, -0.118);
      s.quadraticCurveTo(0.105, -0.178, 0.045, -0.172);
      s.quadraticCurveTo(0.03, -0.2, 0, -0.205);
      s.closePath();
      s.holes.push(begonia(0.075, -0.075, 0.034, 0.03));
      return cut(s, 0.05, 0.006, 6);
    })();
    const fist = (() => {
      // 枋头：出柱以后砍成霸王拳
      const s = new THREE.Shape();
      s.moveTo(-0.02, 0.068);
      s.lineTo(0.1, 0.068);
      s.quadraticCurveTo(0.15, 0.06, 0.142, 0.026);
      s.quadraticCurveTo(0.118, 0.012, 0.124, -0.012);
      s.quadraticCurveTo(0.1, -0.022, 0.1, -0.044);
      s.quadraticCurveTo(0.075, -0.05, 0.066, -0.068);
      s.lineTo(-0.02, -0.068);
      s.closePath();
      return cut(s, 0.082, 0.007, 6);
    })();
    pz.forEach((z, i) => {
      const out = z > cz ? 1 : -1;
      void i;
      b.bar(kit.stone, [0.29, 0.07, 0.29], [px, TOP + 0.028, z], { tone: 0.82, wear: 1.8 }, { c: 0.014, slab: true });
      b.put(kit.stone, turned([[0.138, 0.06], [0.142, 0.07], [0.132, 0.1], [0.112, 0.122], [0.104, 0.126], [0.104, 0.142], [0, 0.142]], 28, { period: 9 }), [px, TOP, z], [0, 0, 0], { tone: 0.95, wear: 1.2 });
      b.put(lac, turned([[0.09, 0.14], [0.091, 0.5], [0.088, 1.0], [0.082, 1.45], [0.074, 1.86], [0.066, 1.93]], 24), [px, TOP, z], [0, 0, 0], { tone: 0.92 });
      for (const [y, r, h] of [[0.175, 0.095, 0.06], [1.585, 0.0845, 0.03]] as const) {
        b.put(kit.brass, turned([[r - 0.006, -h / 2], [r, -h / 2 + 0.004], [r, h / 2 - 0.004], [r - 0.006, h / 2]], 24), [px, TOP + y, z], [0, 0, 0], { tone: 0.85 });
        if (h > 0.05) for (let k = 0; k < 10; k++) b.put(kit.brass, rivet(0.007), [px + Math.sin(k * 0.6283) * r, TOP + y, z + Math.cos(k * 0.6283) * r], [X, k * 0.6283, 0], { tone: 1.2 });
      }
      b.put(lac, que, [px, TOP + 1.664, z - out * 0.074], [0, out * X, 0], { tone: 1.02, wear: 1.3 });
      b.put(lac, fist, [px, TOP + 1.858, z + out * 0.06], [0, -out * X, 0], { tone: 0.95, wear: 1.4 });
      b.put(lac, fist, [px, TOP + 1.704, z + out * 0.055], [0, -out * X, 0], { tone: 0.95, wear: 1.4 }, [0.72, 0.56, 0.8]);
    });
    b.bar(lac, [0.07, 0.076, span], [px, TOP + 1.704, cz], { tone: 0.95, wear: 1.3 });
    b.bar(lac, [0.1, 0.136, span], [px, TOP + 1.858, cz], { tone: 0.95, wear: 1.4 }, { c: 0.013 });
    // 两道枋之间：折柱隔成五格，格里嵌花板
    for (let i = 0; i < 5; i++) {
      const z = cz + (i - 2) * (span / 5);
      b.bar(lac, [0.024, 0.052, span / 5 - 0.05], [px, TOP + 1.766, z], { tone: 1.05, wear: 1 }, { c: 0.008 });
      if (i < 4) b.bar(kit.brass, [0.056, 0.05, 0.036], [px, TOP + 1.766, z + span / 10], { tone: 0.9 }, { c: 0.005 });
    }
    // 大额枋中段一条箍头铜、三颗门簪
    for (const s of [-1, 1]) b.bar(kit.brass, [0.106, 0.142, 0.026], [px, TOP + 1.858, cz + s * span * 0.33], { tone: 0.8 }, { c: 0.006 });
    for (const t of [-0.17, 0, 0.17]) for (const s of [-1, 1]) b.put(lac, turned([[0.03, 0], [0.033, 0.012], [0.026, 0.034], [0, 0.038]], 6), [px + s * 0.05, TOP + 1.858, cz + t * span], [0, 0, -s * X], { tone: 1.1, wear: 1.2 });
    const PL = span + 0.24;
    b.bar(lac, [0.17, 0.03, PL], [px, TOP + 1.941, cz], { tone: 0.72, wear: 1.5 }, { c: 0.008 });
    // 坐斗、横栱、升子，挑着两边的檐枋
    const N = 6;
    for (let i = 0; i <= N; i++) {
      const z = cz + (i / N - 0.5) * (PL - 0.1);
      b.bar(lac, [0.1, 0.028, 0.09], [px, TOP + 1.968, z], { tone: 0.85, wear: 1.2 }, { c: 0.007, top: [1.25, 1.25] });
      b.bar(lac, [0.4, 0.032, 0.042], [px, TOP + 1.996, z], { tone: 1.02, wear: 1.3 }, { c: 0.014 });
      for (const s of [-1, 1]) b.bar(lac, [0.05, 0.024, 0.054], [px + s * 0.17, TOP + 2.023, z], { tone: 0.85, wear: 1.2 }, { c: 0.006, top: [1.2, 1.2] });
    }
    for (const s of [-1, 1]) b.bar(lac, [0.045, 0.036, PL + 0.1], [px + s * 0.17, TOP + 2.051, cz], { tone: 0.9, wear: 1.2 });
    // 瓦顶：望板、檐口、筒瓦一垄垄，瓦当朝外；正脊两头起翘
    const RL = PL + 0.26, EX = 0.275, EY = 2.05, RY = 2.175;
    const slope = Math.atan2(RY - EY, EX), SL = Math.hypot(RY - EY, EX);
    const rows = Math.round(RL / 0.074);
    const tube = turned([[0, 0], [0.024, 0.001], [0.0275, 0.008], [0.0245, 0.014], [0.0245, SL * 0.33], [0.026, SL * 0.335], [0.0235, SL * 0.345], [0.0235, SL * 0.66], [0.026, SL * 0.665], [0.0235, SL * 0.675], [0.0235, SL]], 8);
    for (const s of [-1, 1]) {
      b.bar(lac, [SL, 0.018, RL - 0.04], [px + (s * EX) / 2, TOP + (EY + RY) / 2 + 0.006, cz], { tone: 0.6 }, { c: 0.004 }, [0, 0, -s * slope]);
      b.bar(kit.tile, [SL, 0.012, RL], [px + (s * EX) / 2 + s * 0.004, TOP + (EY + RY) / 2 + 0.021, cz], { tone: 0.75, wear: 0.4 }, { c: 0.004, slab: true }, [0, 0, -s * slope]);
      for (let i = 0; i < rows; i++) {
        const z = cz + ((i + 0.5) / rows - 0.5) * (RL - 0.03);
        b.put(kit.tile, tube, [px + s * (EX + 0.012), TOP + EY + 0.02, z], [0, 0, s * (X - slope)], { tone: (0.9 + 0.2 * (((i * 7) % 5) / 4)), wear: 0.7 });
      }
    }
    b.bar(kit.tile, [0.05, 0.07, RL - 0.04], [px, TOP + RY + 0.045, cz], { tone: 1, wear: 1 }, { c: 0.01, slab: true });
    b.put(kit.tile, rod(0.032, RL - 0.02, 12), [px, TOP + RY + 0.086, cz], [X, 0, 0], { tone: 1.1, wear: 1 });
    const wen = (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.07, -0.05);
      s.lineTo(0.05, -0.05);
      s.quadraticCurveTo(0.085, 0.0, 0.06, 0.06);
      s.quadraticCurveTo(0.052, 0.12, 0.0, 0.135);
      s.quadraticCurveTo(-0.035, 0.135, -0.036, 0.1);
      s.quadraticCurveTo(-0.01, 0.105, 0.0, 0.08);
      s.quadraticCurveTo(0.004, 0.05, -0.04, 0.045);
      s.closePath();
      return cut(s, 0.05, 0.008, 6);
    })();
    for (const s of [-1, 1]) b.put(kit.tile, wen, [px, TOP + RY + 0.06, cz + s * (RL / 2 - 0.05)], [0, -s * X, 0], { tone: 1.1, wear: 1.2 });
  }

  // ---- 工具架：北栏上一块挂板，挂着锉、小锤，和一只 36 齿的大齿轮
  const rackGear = makeGear(36, polishedBronze(), 9);
  const rackHit = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 0.2), hitMat());
  {
    const rack = new THREE.Group();
    const r = new Batch(rack);
    // 两根立柱插在栏杆里，顶上一道出头的横枋；挂板嵌在框里
    for (const sx of [-1, 1]) {
      r.bar(lac, [0.052, 1.02, 0.052], [sx * 0.5, 0.51, -0.01], { tone: 0.9, wear: 1.3 });
      r.bar(lac, [0.026, 0.03, 0.012], [sx * 0.5, 0.5, 0.02], RAW, { c: 0.003 });
      r.bar(kit.brass, [0.06, 0.04, 0.06], [sx * 0.5, 0.05, -0.01], { tone: 0.85 }, { c: 0.005 });
    }
    r.bar(lac, [1.14, 0.042, 0.07], [0, 1.0, -0.01], { tone: 0.9, wear: 1.5 });
    r.bar(lac, [0.95, 0.036, 0.05], [0, 0.5, -0.008], { tone: 0.85, wear: 1.3 });
    for (let i = 0; i < 4; i++) r.bar(lac, [0.95, 0.112, 0.02], [0, 0.574 + i * 0.1145, -0.004], { tone: 0.5 + 0.07 * (i % 2), wear: 0.7 }, { c: 0.004 });
    r.flush();
    const iron = ctx.mats.iron;
    const peg = (x: number, y: number, z = 0.05) => {
      const p = disc(0.012, 0.09, brass, 12);
      p.position.set(x, y, z);
      rack.add(p);
    };
    // 锉、小锤、一圈麻绳
    const file = box(0.022, 0.2, 0.01, iron, 0.003);
    file.position.set(-0.4, 0.68, 0.03);
    const fh = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.1, 10), lacquerMat(0.9, true));
    fh.position.set(-0.4, 0.83, 0.03);
    rack.add(file, fh);
    const hh = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.28, 8), lacquerMat(0.9, true));
    hh.position.set(-0.27, 0.7, 0.03);
    const hd = box(0.1, 0.036, 0.036, iron, 0.006);
    hd.position.set(-0.27, 0.85, 0.03);
    rack.add(hh, hd);
    const coil = new THREE.MeshStandardMaterial({ color: 0x8a6f48, roughness: 0.95 });
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.07 - i * 0.006, 0.009, 6, 28), coil);
      t.position.set(-0.09, 0.7, 0.03 + i * 0.012);
      rack.add(t);
    }
    peg(-0.09, 0.78);
    peg(0.24, 0.72);
    rackGear.scale.setScalar(CELL * 1.25);
    rackGear.position.set(0.24, 0.72, 0.055);
    rack.add(rackGear);
    // 挂着的印子：拿走了也看得出这里原来有一只
    const ghost = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.165, 40), new THREE.MeshStandardMaterial({ color: 0x0c0604, roughness: 0.95 }));
    ghost.position.set(0.24, 0.72, 0.02);
    rack.add(ghost);
    rackHit.position.set(0, 0.72, 0.04);
    rack.add(rackHit);
    const p = toWorld(-0.35, FY - 0.35);
    rack.position.set(p.x, TOP, p.z); // 正面朝南，朝着石盘
    root.add(rack);
  }

  b.flush();
  shadowed(root);
  {
    const l = fallenLeaves(BASE, FOOT);
    l.receiveShadow = true;
    root.add(l);
  }
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    if (mat instanceof THREE.MeshBasicMaterial) m.castShadow = m.receiveShadow = false;
    const u = mat.userData?.wuv as number | undefined;
    if (u && !(m.geometry instanceof THREE.PlaneGeometry)) worldUV(m, u);
  });
  return { root, socket, beamGlow, inscription, socketFlash, tip, rackGear, rackHit, discGlow, sunbeam };
}
