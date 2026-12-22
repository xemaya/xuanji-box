import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, hitMat, shadowed } from '../mats';
import { ARM, bronzeMat, FIG_S, FIG_Y, lacquerMat, makeGear, polishedBronze } from './car4';
import { DISC, DOCK_GOAL, MAN_Z, PARK, type Placed, ROUTE_LEN, routeAt } from './logic';
import { CELL, PLINTH_H, toWorld, TOP } from './station4';
import { useL4Tex } from './tex4';

/**
 * 场地：一整块石须弥座。西南角是车棚（圆石盘、北栏、东边门框、工具架），石面上两道凹辙从石盘出门、
 * 左弯、缓弯、右弯，到东南窗下；窗下一根圭柱挑着石梁，梁头吊一只铜承口，等着木人的手。
 * 位置都照 logic.ts 的格摆。
 */

const U = CELL;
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
    const n = to - from + 1;
    path.forEach((p, i) => {
      if (i) run += Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y);
      const nx = Math.cos(p.ang), ny = -Math.sin(p.ang);
      for (let k = from; k <= to; k++) {
        const [o, h] = prof[k];
        const w = toWorld(p.x + nx * (side + o), p.y + ny * (side + o), h * U);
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
  const stone = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.42, 0.29, 0.22), roughness: 0.86 });
  useL4Tex(stone, 'l4_stone', { repeat: [3, 4], bump: 0.01 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.22, 0.18), roughness: 0.9 });
  useL4Tex(stoneDark, 'l4_stone', { bump: 0.01 });
  stoneDark.userData.wuv = 1.4;
  const stoneLight = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.6, 0.44, 0.33), roughness: 0.8, side: THREE.DoubleSide });
  useL4Tex(stoneLight, 'l4_stone', { bump: 0.01 });
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x120b07, roughness: 0.95, side: THREE.DoubleSide });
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
    const a = toWorld(BASE.x0 - M, BASE.y0 - M), b = toWorld(BASE.x1 + M, BASE.y1 + M);
    const W = Math.abs(a.x - b.x), Dd = Math.abs(a.z - b.z);
    const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
    const cap = box(W, 0.1, Dd, stoneDark, 0.02);
    cap.position.set(cx, TOP - 0.105, cz);
    root.add(cap);
    // 石面四周一道矮沿：车场的边，看得出到这儿为止
    for (const [x0, x1, y0, y1] of [
      [BASE.x0 - 0.3, BASE.x1 + 0.3, BASE.y1, BASE.y1 + 0.3],
      [BASE.x0 - 0.3, BASE.x1 + 0.3, BASE.y0 - 0.3, BASE.y0],
      [BASE.x0 - 0.3, BASE.x0, BASE.y0, BASE.y1],
      [BASE.x1, BASE.x1 + 0.3, BASE.y0, BASE.y1],
    ] as const)
      root.add(slab(x0, x1, y0, y1, 0.07, stoneDark, -0.01, 0.015));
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
  const guiX = DOCK_GOAL[0];
  // 引臂指尖到位时的位置：车在 DOCK_GOAL 朝南、木人的手指着窗
  const tipY = DOCK_GOAL[1] - (MAN_Z + FIG_S * ARM.len);
  const tipH = (FIG_Y - 0.12 + FIG_S * ARM.y) * U;
  const BEAM_Y = tipH + 0.5;
  const POST_Y = 3.5;
  const END_Y = tipY + 0.45;
  root.add(slab(guiX - 0.32, guiX + 0.32, POST_Y - 0.35, POST_Y + 0.35, BEAM_Y + 0.02 - 0.3, stoneDark, 0.3));
  root.add(slab(guiX - 0.62, guiX + 0.62, POST_Y - 0.65, POST_Y + 0.65, 0.09, stoneDark, 0, 0.015));
  root.add(slab(guiX - 0.44, guiX + 0.44, POST_Y - 0.47, POST_Y + 0.47, 0.32, plinthM(0.36, 0.32), 0.08, 0.01));
  root.add(slab(guiX - 0.38, guiX + 0.38, POST_Y - 0.41, POST_Y + 0.41, 0.08, bronzeMat(0.8), BEAM_Y + 0.2, 0.01));
  const beamMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.42, 0.36, 0.31), roughness: 0.7 });
  useL4Tex(beamMat, 'l4_plinth', { repeat: [2, 1], bump: 0.02 });
  root.add(slab(guiX - 0.2, guiX + 0.2, POST_Y - 0.45, END_Y, 0.2, beamMat, BEAM_Y));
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
    const plate = box(0.025, 0.86, 0.1, bronzeMat(0.6));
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

  // ---- 车棚：北边一道矮栏，东边一座门框，车从门下开出去
  const rail = lacquerMat(0.6, true);
  rail.userData.wuv = 0.8;
  const FY = PARK.y + 1.75; // 北栏
  const GX = 1.35; // 门
  const [gy0, gy1] = [-12.4, -7.6];
  const fence = (x0: number, x1: number, y0: number, y1: number) => {
    const horiz = Math.abs(x1 - x0) > Math.abs(y1 - y0);
    const w = 0.09;
    const at = (p: number, q: number, h: number, y: number, r = w) =>
      horiz ? slab(p, q, y0 - r, y0 + r, h, rail, y) : slab(x0 - r, x0 + r, p, q, h, rail, y);
    const [s, e] = horiz ? [x0, x1] : [y0, y1];
    root.add(at(s, e, 0.07, 0, 0.13), at(s, e, 0.05, 0.42));
    root.add(at(s, e, 0.03, 0.22, 0.05));
    const n = Math.max(1, Math.round((e - s) / 0.85));
    for (let i = 0; i <= n; i++) {
      const t = s + ((e - s) * i) / n;
      const big = i % 3 === 0;
      const r = big ? 0.09 : 0.05;
      root.add(horiz ? slab(t - r, t + r, y0 - r, y0 + r, big ? 0.52 : 0.4, rail, 0.05) : slab(x0 - r, x0 + r, t - r, t + r, big ? 0.52 : 0.4, rail, 0.05));
      if (big) {
        const p = horiz ? toWorld(t, y0) : toWorld(x0, t);
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), brass);
        k.position.set(p.x, TOP + 0.6, p.z);
        root.add(k);
      }
    }
  };
  fence(BASE.x0 + 0.5, GX, FY, FY);
  fence(GX, GX, gy1, FY);
  const doorLac = lacquerMat(0.75, true);
  doorLac.userData.wuv = 1.0;
  for (const yy of [gy0, gy1]) {
    const p = toWorld(GX, yy);
    const post = box(0.17, 1.98, 0.17, doorLac, 0.02);
    post.position.set(p.x, TOP + 0.99, p.z);
    root.add(post);
    root.add(slab(GX - 0.36, GX + 0.36, yy - 0.36, yy + 0.36, 0.14, stoneDark, 0, 0.02));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 0.14, 16), bronzeMat(0.8));
    cap.position.set(p.x, TOP + 2.05, p.z);
    root.add(cap);
  }
  {
    const a = toWorld(GX, gy0 - 0.5), b = toWorld(GX, gy1 + 0.5);
    for (const [h, y] of [[0.14, 1.86], [0.07, 1.68]] as const) {
      const m = box(0.13, h, Math.abs(a.z - b.z), doorLac, 0.02);
      m.position.set(a.x, TOP + y, (a.z + b.z) / 2);
      root.add(m);
    }
    for (let i = 1; i < 5; i++) {
      const m = box(0.06, 0.12, 0.06, brass, 0.01);
      m.position.set(a.x, TOP + 1.75, a.z + ((b.z - a.z) * i) / 5);
      root.add(m);
    }
  }

  // ---- 工具架：北栏上一块挂板，挂着锉、小锤，和一只 36 齿的大齿轮
  const rackGear = makeGear(36, polishedBronze(), 9);
  const rackHit = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 0.2), hitMat());
  {
    const rack = new THREE.Group();
    const wood = lacquerMat(0.5, true);
    const board = box(0.98, 0.46, 0.035, wood, 0.01);
    board.position.y = 0.72;
    rack.add(board);
    for (const y of [0.5, 0.94]) {
      const b = box(1.04, 0.035, 0.06, wood, 0.008);
      b.position.set(0, y, 0);
      rack.add(b);
    }
    for (const sx of [-1, 1]) {
      const leg = box(0.05, 1.0, 0.05, wood, 0.008);
      leg.position.set(sx * 0.47, 0.5, -0.02);
      rack.add(leg);
    }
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

  shadowed(root);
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
