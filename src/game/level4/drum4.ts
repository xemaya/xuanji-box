import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, hitMat, shadowed } from '../mats';
import { bronzeMat, buildWheel, lacquerMat } from './car4';
import { castGear } from './gears4';
import { underShade } from './ground4';
import { bar as beam, Batch, cut, from, kit4, rivet, rod, turned } from './joinery4';
import { TOW } from './logic';
import { CELL } from './station4';

/**
 * 记里鼓车：这一关的「发条」。车架上一座敞着的锤井，摇右后的手柄把重锤吊到顶，锤往下坠就推着轮子走；
 * 顶上平台一面鼓、一个执槌的木人，车走一程敲一下。
 *
 * 本地坐标和指南车一样（+Z 朝前、+X 朝车右，单位是格）；挂钩在前面 TOW 处，轮距也是 ±1，压同一道辙。
 */
export const DRUM_R = 0.8;
/** 锤井：后面、右面敞开，重锤在 x = WX 上下 */
const WX = -0.2, WZ = -0.42;
const Y0 = 0.62, Y1 = 2.45;
const LO = 0.68, HI = 1.58;
/** 手柄轴 */
const CRANK = new THREE.Vector3(0.4, 1.8, -0.98);
const WINCH_Y = 2.24;

export interface DrumCart {
  root: THREE.Group;
  body: THREE.Group;
  wheels: [THREE.Group, THREE.Group];
  wheelHits: [THREE.Mesh, THREE.Mesh];
  /** 整车的兜底点区（点它挂车） */
  hit: THREE.Mesh;
  /** 手柄和它的点区 */
  crank: THREE.Group;
  crankHit: THREE.Mesh;
  /** 辕杆（前面，铰在车架上）：0 抬着、1 落在挂钩上 */
  setBar(k: number): void;
  barHit: THREE.Mesh;
  weight: THREE.Group;
  /** 重锤升到几成（0 井底、1 井顶），手柄、绞盘、绳子一起动 */
  setLift(k: number): void;
  beat(): void;
  update(dt: number): void;
}

export function buildDrumCart(ctx: Ctx): DrumCart {
  const { mats } = ctx;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.set(-CELL, CELL, CELL);
  root.add(body);
  const kit = kit4(ctx, CELL);
  const { lac } = kit;
  const b = new Batch(body);
  const X = Math.PI / 2;
  const RAW = { wear: 99 };
  const brass = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.68, 0.43, 0.2), metalness: 1, roughness: 0.28, envMapIntensity: 1.7 });
  const iron = mats.iron;
  const put = (m: THREE.Mesh, x: number, y: number, z: number, p: THREE.Object3D = body) => {
    m.position.set(x, y, z);
    p.add(m);
    return m;
  };

  // ---- 足轮：和指南车一样的轮子，小一号
  const wheels = [-1, 1].map((sx) => {
    const w = buildWheel(ctx, sx as -1 | 1);
    w.scale.setScalar(DRUM_R);
    w.position.set(sx, DRUM_R, 0);
    body.add(w);
    return w;
  }) as [THREE.Group, THREE.Group];
  b.put(lac, rod(0.06, 1.66, 12), [0, DRUM_R, 0], [0, 0, X], { tone: 0.5 });
  const wheelHits = [-1, 1].map((sx) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(DRUM_R + 0.02, DRUM_R + 0.02, 0.34, 20), hitMat());
    h.rotation.z = Math.PI / 2;
    put(h, sx * 1.05, DRUM_R, 0);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];

  // ---- 车架：两根顺梁出头套铜，三根横枋的榫穿出来；四根角柱，柱头上架枋、坐斗，托着顶上的平台
  const HX = 0.66, ZB = -0.86, ZF = 0.82;
  const ZM = (ZF + ZB) / 2, ZL = ZF - ZB;
  for (const sx of [-1, 1]) {
    b.bar(lac, [0.115, 0.13, ZL + 0.32], [sx * HX, Y0 - 0.06, ZM], { tone: 0.6, wear: 1.3 });
    for (const z of [ZB - 0.15, ZF + 0.15]) b.bar(kit.brass, [0.13, 0.145, 0.055], [sx * HX, Y0 - 0.06, z], { tone: 0.85 }, { c: 0.01 });
    for (const z of [ZB, 0.02, ZF]) b.bar(lac, [0.03, 0.055, 0.055], [sx * (HX + 0.062), Y0 - 0.06, z], RAW, { c: 0.006 });
    // 伏兔：顺梁和轴之间垫的一块，轴从里面穿过去
    b.bar(lac, [0.075, 0.34, 0.3], [sx * 0.7, 0.8, 0], { tone: 0.62 }, { c: 0.03, top: [1, 0.66] });
    b.put(kit.brass, turned([[0.075, 0.73], [0.12, 0.73], [0.12, 0.752], [0.075, 0.752]], 20), [0, DRUM_R, 0], [0, 0, -sx * X], { tone: 0.8 });
  }
  for (const z of [ZB, 0.02, ZF]) b.bar(lac, [HX * 2, 0.11, 0.1], [0, Y0 - 0.06, z], { tone: 0.62 });
  for (let i = 0; i < 5; i++) b.bar(lac, [0.24, 0.04, ZL], [(i - 2) * 0.244, Y0 + 0.012, ZM], { tone: 0.55 + 0.06 * (i % 2) }, { c: 0.006 });
  const POST = 0.098, HEAD = 2.3;
  for (const sx of [-1, 1])
    for (const z of [ZB, 0.02, ZF]) {
      const mid = z === 0.02;
      const top = mid ? 1.98 : HEAD;
      b.bar(lac, [mid ? 0.08 : POST, top - Y0, mid ? 0.08 : POST], [sx * HX, (Y0 + top) / 2, z], { tone: 0.95, wear: 1.4 }, { c: 0.013 });
      if (mid) continue;
      const out = z < 0 ? -1 : 1;
      for (const [y, h] of [[Y0 + 0.08, 0.13], [HEAD - 0.2, 0.05]] as const) {
        b.bar(kit.brass, [POST + 0.014, h, POST + 0.014], [sx * HX, y, z], { tone: 0.95 }, { c: 0.008 });
        for (const dy of h > 0.1 ? [-0.035, 0.035] : [0]) {
          b.put(kit.brass, rivet(0.012), [sx * (HX + POST / 2 + 0.007), y + dy, z], [0, 0, -sx * X], { tone: 1.2 });
          b.put(kit.brass, rivet(0.012), [sx * HX, y + dy, z + out * (POST / 2 + 0.007)], [out * X, 0, 0], { tone: 1.2 });
        }
      }
    }
  // 前半截是漆箱（装着看不见的走轮），后半截是锤井：左面一块背板，后面、右面敞开
  const CT = 1.93; // 箱顶
  const CZ = (0.02 + ZF) / 2, CL = ZF - 0.02;
  for (const sx of [-1, 1]) {
    for (const [y, h] of [[Y0 + 0.075, 0.08], [CT - 0.03, 0.07]] as const) b.bar(lac, [0.065, h, CL], [sx * (HX + 0.004), y, CZ], { tone: 0.92 });
    b.bar(lac, [0.026, 1.2, CL], [sx * (HX - 0.022), Y0 + 0.68, CZ], { wear: -1, tone: 0.86 }, { c: 0.002 });
    // 板心那只铜轮：毂、六根箭辐、一圈边，四角各补一片铜角花
    const at = [sx * (HX - 0.008), Y0 + 0.7, CZ + 0.01] as const;
    b.put(kit.brass, turned([[0.245, 0], [0.285, 0], [0.283, 0.018], [0.266, 0.026], [0.248, 0.016]], 36), at, [0, 0, -sx * X], { tone: 0.85 });
    b.put(kit.brass, turned([[0.1, 0], [0.1, 0.02], [0.082, 0.03], [0.05, 0.034], [0.03, 0.05], [0, 0.054]], 24), at, [0, 0, -sx * X], { tone: 0.95 });
    for (let i = 0; i < 6; i++) b.bar(kit.brass, [0.018, 0.15, 0.026], [sx * (HX + 0.003), Y0 + 0.7 + Math.cos((i / 6) * 6.2832) * 0.172, CZ + 0.01 + Math.sin((i / 6) * 6.2832) * 0.172], { tone: 0.9 }, { c: 0.005, top: [1, 0.55] }, [(i / 6) * 6.2832, 0, 0]);
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) b.bar(lac, [0.024, 0.13, 0.13], [sx * (HX - 0.008), Y0 + 0.68 + sy * 0.43, CZ + sz * 0.22], { tone: 1.02, wear: 0.8 }, { c: 0.02 }, [0.7854, 0, 0]);
  }
  // 箱的前后脸、箱盖
  for (const [z, s] of [[ZF, 1], [0.02, -1]] as const) {
    for (const [y, h] of [[Y0 + 0.075, 0.08], [CT - 0.03, 0.07]] as const) b.bar(lac, [HX * 2 - 0.08, h, 0.062], [0, y, z], { tone: 0.92 });
    b.bar(lac, [HX * 2 - 0.08, 1.2, 0.026], [0, Y0 + 0.68, z - s * 0.02], { wear: -1, tone: s > 0 ? 0.86 : 0.7 }, { c: 0.002 });
    if (s > 0) {
      b.bar(lac, [0.06, 1.14, 0.056], [0, Y0 + 0.68, z], { tone: 0.92 });
      for (const sx of [-1, 1]) b.bar(lac, [0.4, 0.9, 0.028], [sx * 0.312, Y0 + 0.68, z - 0.004], { tone: 1.02, wear: 0.8 }, { c: 0.016 });
    }
  }
  b.bar(lac, [HX * 2 + 0.15, 0.034, CL + 0.18], [0, CT + 0.02, CZ + 0.01], { tone: 0.95, wear: 1.5 }, { c: 0.012 });
  for (let i = 0; i < 5; i++) b.bar(lac, [0.236, 0.022, CL + 0.04], [(i - 2) * 0.24, CT + 0.042, CZ + 0.01], { tone: 0.8 + 0.08 * ((i * 3) % 2), wear: 0.8 }, { c: 0.007 });
  // 锤井左面：竖拼的四块板、一根穿带
  for (let i = 0; i < 4; i++) b.bar(lac, [0.034, 1.52, 0.198], [-HX + 0.012, Y0 + 0.82, ZB + 0.15 + i * 0.202], { tone: 0.62 + 0.07 * (i % 2) }, { c: 0.007 });
  b.bar(lac, [0.045, 0.06, 0.8], [-HX - 0.012, Y0 + 0.95, ZB / 2], { tone: 0.8 });
  // 井里两根铜导杆，刻着尺：锤升到哪儿看得出来
  for (const dx of [-0.34, 0.34]) b.put(kit.brass, rod(0.018, HEAD - Y0, 10), [WX + dx, (Y0 + HEAD) / 2, WZ], [0, 0, 0], { tone: 1 });

  // ---- 柱头：额枋、雀替、坐斗，再上一圈平坐枋
  for (const sx of [-1, 1]) {
    b.bar(lac, [0.075, 0.1, ZL + 0.2], [sx * HX, HEAD - 0.05, ZM], { tone: 0.95, wear: 1.3 });
    for (const z of [ZB - 0.115, ZF + 0.115]) b.bar(lac, [0.05, 0.07, 0.05], [sx * HX, HEAD - 0.05, z], { tone: 0.8, wear: 1.6 }, { c: 0.014 });
  }
  b.bar(lac, [HX * 2 + 0.2, 0.1, 0.07], [0, HEAD - 0.05, ZF], { tone: 0.95, wear: 1.3 });
  {
    // 雀替：往柱子那头厚，出头卷一朵云
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.27, 0);
    s.quadraticCurveTo(0.26, -0.035, 0.215, -0.036);
    s.quadraticCurveTo(0.2, -0.075, 0.145, -0.07);
    s.quadraticCurveTo(0.125, -0.115, 0.07, -0.11);
    s.quadraticCurveTo(0.055, -0.155, 0, -0.16);
    s.closePath();
    const que = cut(s, 0.05, 0.007, 5);
    for (const sx of [-1, 1]) {
      b.put(lac, que, [sx * HX, HEAD - 0.1, ZB + 0.05], [0, -X, 0], { tone: 1.05, wear: 1.2 });
      b.put(lac, que, [sx * HX, HEAD - 0.1, ZF - 0.05], [0, X, 0], { tone: 1.05, wear: 1.2 });
      b.put(lac, que, [sx * (HX - 0.05), HEAD - 0.1, ZF], [0, sx > 0 ? Math.PI : 0, 0], { tone: 1.05, wear: 1.2 });
    }
    // 一只坐斗、一道短栱、栱上三只小斗
    const dou = beam(0.13, 0.055, 0.13, { c: 0.009 }), sheng = beam(0.062, 0.036, 0.062, { c: 0.006 }), gong = beam(0.05, 0.04, 0.3, { c: 0.016 });
    const set = (x: number, z: number, along: boolean) => {
      const t = along ? 0 : X;
      b.put(lac, dou, [x, HEAD + 0.027, z], [Math.PI, 0, 0], { tone: 0.8, wear: 1.2 });
      b.put(lac, gong, [x, HEAD + 0.066, z], [0, t, 0], { tone: 1, wear: 1.2 });
      for (const k of [-1, 0, 1]) b.put(lac, sheng, [x + (along ? 0 : k * 0.12), HEAD + 0.102, z + (along ? k * 0.12 : 0)], [0, 0, 0], { tone: 0.8, wear: 1.2 });
    };
    for (const sx of [-1, 1]) for (const z of [ZB + 0.1, -0.3, 0.26, ZF - 0.02]) set(sx * HX, z, true);
    for (const x of [-0.28, 0.28]) set(x, ZF, false);
  }
  // 平台只铺到大齿轮前头：齿轮从台后面高出来
  const PB = ZB + 0.015, PF = ZF + 0.15, PM = (PB + PF) / 2, PL = PF - PB;
  b.bar(lac, [HX * 2 + 0.2, 0.03, PL - 0.04], [0, Y1 - 0.018, PM], { tone: 0.6 }, { c: 0.008 });
  for (let i = 0; i < 7; i++) b.bar(lac, [HX * 2 + 0.2, 0.04, PL / 7 - 0.006], [0, Y1 + 0.036, PB + (i + 0.5) * (PL / 7)], { tone: 0.74 + 0.09 * ((i * 5) % 3), wear: 0.8 }, { c: 0.008 });
  for (const sx of [-1, 1]) b.bar(lac, [0.045, 0.066, PL + 0.03], [sx * (HX + 0.122), Y1 + 0.022, PM], { tone: 0.95, wear: 1.5 });
  for (const z of [PB - 0.012, PF + 0.008]) b.bar(lac, [HX * 2 + 0.29, 0.066, 0.045], [0, Y1 + 0.022, z], { tone: 0.95, wear: 1.5 });
  for (const sx of [-1, 1]) for (const z of [PB, PF]) b.bar(kit.brass, [0.1, 0.075, 0.1], [sx * (HX + 0.105), Y1 + 0.022, z], { tone: 0.95 }, { c: 0.008 });
  const DY = Y1 + 0.06;
  // ---- 台上矮栏：望柱、寻杖，中间一道细枋，几根蜀柱
  {
    const bud = turned([[0.017, 0], [0.026, 0.008], [0.017, 0.018], [0.03, 0.034], [0.026, 0.054], [0.008, 0.07], [0, 0.073]], 10);
    const z0 = PB + 0.05, z1 = PF - 0.05, x1 = HX + 0.07;
    const run = (ax: number, az: number, bx: number, bz: number, n: number) => {
      const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
      const L = alongX ? Math.abs(bx - ax) : Math.abs(bz - az);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      b.put(lac, rod(0.017, L, 8), [mx, DY + 0.2, mz], alongX ? [0, 0, X] : [X, 0, 0], { tone: 1.05, wear: 1.6 });
      b.bar(lac, alongX ? [L, 0.022, 0.03] : [0.03, 0.022, L], [mx, DY + 0.11, mz], { tone: 0.95 }, { c: 0.005 });
      b.bar(lac, alongX ? [L, 0.03, 0.04] : [0.04, 0.03, L], [mx, DY + 0.013, mz], { tone: 0.8 }, { c: 0.006 });
      b.bar(lac, alongX ? [L, 0.075, 0.012] : [0.012, 0.075, L], [mx, DY + 0.065, mz], { tone: 0.8, wear: -0.6 }, { c: 0.002 });
      for (let i = 1; i < n; i++) b.bar(lac, [0.024, 0.18, 0.024], [ax + ((bx - ax) * i) / n, DY + 0.1, az + ((bz - az) * i) / n], { tone: 1 }, { c: 0.005 });
    };
    for (const sx of [-1, 1]) run(sx * x1, z0, sx * x1, z1, 5);
    for (const z of [z0, z1]) run(-x1, z, x1, z, 4);
    for (const sx of [-1, 1]) for (const z of [z0, z1]) {
      b.bar(lac, [0.05, 0.25, 0.05], [sx * x1, DY + 0.125, z], { tone: 1, wear: 1.3 });
      b.put(kit.brass, bud, [sx * x1, DY + 0.25, z], [0, 0, 0], { tone: 1 });
    }
  }

  // ---- 绞盘：横轴顺车（前后向），铜绳筒，后头一只大齿轮；手柄轴上一只小齿轮咬着它
  const winch = new THREE.Group();
  winch.position.set(WX, WINCH_Y, 0);
  body.add(winch);
  const winchShaft = disc(0.035, 0.9, iron, 14);
  winchShaft.position.z = WZ - 0.08;
  winch.add(winchShaft);
  const spool = disc(0.1, 0.34, lacquerMat(0.8, true), 24);
  spool.position.z = WZ;
  winch.add(spool);
  for (const dz of [-0.18, 0.18]) {
    const f = disc(0.135, 0.025, brass, 24);
    f.position.z = WZ + dz;
    winch.add(f);
  }
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xa88a5c, roughness: 0.95 });
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.018, 6, 24), ropeMat);
    c.position.z = WZ - 0.12 + i * 0.04;
    winch.add(c);
  }
  const gearMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.4, 0.19), metalness: 1, roughness: 0.36, envMapIntensity: 1.5, vertexColors: true });
  // 两轴相距定死：大轮 30 齿、小轮 12 齿
  const span = Math.hypot(CRANK.x - WX, CRANK.y - WINCH_Y);
  const mod = span / 42;
  const big = castGear(30, 30 * mod - mod * 1.15, 30 * mod + mod * 0.9, 0.06, 0.34, gearMat, undefined, 7, 0.6, 5);
  big.position.z = ZB - 0.04;
  winch.add(big);
  const crank = new THREE.Group();
  crank.position.set(CRANK.x, CRANK.y, 0);
  body.add(crank);
  const small = castGear(12, 12 * mod - mod * 1.15, 12 * mod + mod * 0.9, 0.06, 0.34, gearMat, undefined, 8, 0.6, 0);
  small.position.z = ZB - 0.04;
  crank.add(small);
  const cs = disc(0.036, 0.5, iron, 14);
  cs.position.z = ZB - 0.06;
  crank.add(cs);
  // 手柄：一根扁臂、一只红漆木把
  const arm = box(0.075, 0.46, 0.04, brass, 0.012);
  arm.position.set(0, 0.17, CRANK.z - 0.3);
  crank.add(arm);
  const hubM = disc(0.07, 0.09, brass, 20);
  hubM.position.z = CRANK.z - 0.29;
  crank.add(hubM);
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.22, 6, 16), lacquerMat(1.25, true));
  grip.rotation.x = Math.PI / 2;
  grip.position.set(0, 0.36, CRANK.z - 0.48);
  crank.add(grip);
  // 轴座：一块竖板托着两根轴
  b.bar(lac, [0.095, 0.62, 0.08], [CRANK.x, CRANK.y + 0.22, ZB + 0.045], { tone: 0.72, wear: 1.3 });
  b.bar(lac, [HX * 2 - 0.09, 0.1, 0.08], [0, HEAD - 0.05, ZB + 0.045], { tone: 0.92, wear: 1.3 });
  b.put(kit.brass, turned([[0.036, -0.045], [0.07, -0.045], [0.07, 0.045], [0.036, 0.045]], 16), [CRANK.x, CRANK.y, ZB + 0.045], [X, 0, 0], { tone: 0.85 });
  b.put(kit.brass, turned([[0.036, -0.045], [0.07, -0.045], [0.07, 0.045], [0.036, 0.045]], 16), [WX, WINCH_Y, ZB + 0.045], [X, 0, 0], { tone: 0.85 });
  const crankHit = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.5, 18).rotateX(Math.PI / 2), hitMat());
  put(crankHit, CRANK.x, CRANK.y, CRANK.z - 0.36);

  // ---- 重锤：一只铜铸的秤砣，顶上一个环
  const weight = new THREE.Group();
  const wm = bronzeMat(0.95);
  {
    const prof: [number, number][] = [
      [0, 0], [0.2, 0], [0.235, 0.03], [0.24, 0.1], [0.25, 0.12], [0.25, 0.17], [0.24, 0.19], [0.225, 0.34], [0.17, 0.43], [0.09, 0.47], [0.075, 0.5], [0, 0.5],
    ];
    const b = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 36), wm);
    (b.material as THREE.Material).side = THREE.DoubleSide;
    weight.add(b);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 20), brass);
    ring.position.y = 0.54;
    weight.add(ring);
  }
  weight.scale.setScalar(0.88);
  weight.position.set(WX, LO, WZ);
  body.add(weight);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8), ropeMat);
  body.add(rope);

  // ---- 平台上：一面立鼓、一个执槌的木人
  const skin = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    r.addColorStop(0, '#a58155');
    r.addColorStop(0.7, '#86653f');
    r.addColorStop(1, '#46301c');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 300; i++) {
      g.fillStyle = `rgba(30,18,10,${Math.random() * 0.12})`;
      g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1);
    }
    return new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.85 });
  })();
  const drumG = new THREE.Group();
  drumG.position.set(0.2, DY + 0.5, -0.1);
  body.add(drumG);
  {
    const d = new Batch(drumG);
    d.put(lac, turned([[0.318, -0.2], [0.35, -0.15], [0.372, -0.08], [0.38, 0], [0.372, 0.08], [0.35, 0.15], [0.318, 0.2]], 36), [0, 0, 0], [X, 0, 0], { tone: 1.05 });
    for (const sz of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.CircleGeometry(0.322, 36), skin);
      f.position.z = sz * 0.201;
      if (sz < 0) f.rotation.y = Math.PI;
      drumG.add(f);
      d.put(kit.brass, turned([[0.352, 0.128], [0.362, 0.13], [0.36, 0.142], [0.35, 0.146]], 36), [0, 0, 0], [sz * X, 0, 0], { tone: 0.8 });
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        d.put(kit.brass, rivet(0.017), [Math.cos(a) * 0.334, Math.sin(a) * 0.334, sz * 0.172], [0, 0, a - X], { tone: 1.15 });
      }
    }
    // 鼓架：两根收分的立柱，柱头出云头，铜轴把鼓挑在中间；底座两头翘起
    for (const sx of [-1, 1]) {
      d.bar(lac, [0.055, 0.5, 0.085], [sx * 0.425, -0.21, 0], { tone: 0.75, wear: 1.3 }, { top: [0.9, 0.8] });
      d.put(lac, rod(0.036, 0.055, 14), [sx * 0.425, 0.055, 0], [0, 0, X], { tone: 0.8, wear: 1.3 });
      d.put(kit.brass, turned([[0.024, 0], [0.034, 0.01], [0.022, 0.03], [0, 0.034]], 12), [sx * 0.45, 0.0, 0], [0, 0, -sx * X], { tone: 1 });
      d.bar(lac, [0.09, 0.05, 0.36], [sx * 0.425, -0.455, 0], { tone: 0.7, wear: 1.3 }, { c: 0.014 });
    }
    d.bar(lac, [0.8, 0.045, 0.07], [0, -0.44, 0], { tone: 0.75 });
    d.flush();
  }
  // 执槌的木人站在鼓的左后方，侧身，右臂抡槌
  const drummer = new THREE.Group();
  drummer.position.set(-0.36, DY, -0.42);
  drummer.rotation.y = 0.75;
  body.add(drummer);
  const swingArm = new THREE.Group();
  {
    const robe = lacquerMat(0.75, true);
    const dark = lacquerMat(0.5, true);
    const wood = new THREE.MeshStandardMaterial({ color: 0xb58d68, roughness: 0.65 });
    const prof: [number, number][] = [[0, 0], [0.15, 0], [0.155, 0.03], [0.12, 0.22], [0.1, 0.36], [0.115, 0.5], [0.09, 0.58], [0.04, 0.61], [0, 0.61]];
    const t = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24), robe);
    (t.material as THREE.Material).side = THREE.DoubleSide;
    drummer.add(t);
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.103, 0.016, 8, 24), brass);
    sash.rotation.x = Math.PI / 2;
    sash.position.y = 0.36;
    drummer.add(sash);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 16), wood);
    head.scale.set(0.9, 1.1, 0.95);
    head.position.y = 0.7;
    drummer.add(head);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.09, 16), dark);
    hat.position.y = 0.8;
    drummer.add(hat);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), dark);
    knob.position.y = 0.86;
    drummer.add(knob);
    swingArm.position.set(0.1, 0.53, 0.02);
    const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.2, 5, 10), robe);
    up.rotation.x = Math.PI / 2;
    up.position.z = 0.13;
    swingArm.add(up);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), wood);
    hand.position.z = 0.27;
    swingArm.add(hand);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 8), dark);
    stick.rotation.x = Math.PI / 2 - 0.5;
    stick.position.set(0, 0.06, 0.37);
    swingArm.add(stick);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), ropeMat);
    tip.position.set(0, 0.125, 0.48);
    swingArm.add(tip);
    drummer.add(swingArm);
    const left = up.clone();
    left.position.set(-0.1, 0.45, 0.09);
    left.rotation.x = 0.9;
    drummer.add(left);
  }

  // ---- 辕杆：铰在车架前头，末端一只铜环，落下来套在指南车车尾的钩上
  const bar = new THREE.Group();
  bar.position.set(0, Y0 - 0.02, ZF + 0.04);
  body.add(bar);
  const BL = TOW - (ZF + 0.04);
  {
    const d = new Batch(bar);
    d.bar(lac, [0.1, 0.08, BL - 0.06], [0, 0, (BL - 0.06) / 2], { tone: 0.75, wear: 1.4 }, { c: 0.014 });
    for (const z of [0.1, BL - 0.13]) d.bar(kit.brass, [0.115, 0.095, z > 0.2 ? 0.1 : 0.05], [0, 0, z], { tone: 0.95 }, { c: 0.01 });
    d.put(kit.brass, from(new THREE.TorusGeometry(0.07, 0.022, 10, 24), 0.05), [0, 0, BL], [X, 0, 0]);
    d.flush();
  }
  const barHit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.95), hitMat());
  put(barHit, 0, Y0 + 0.05, TOW - 0.3);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.0, 2.0), hitMat());
  put(hit, 0, 1.55, 0);

  b.flush();
  shadowed(body);
  const shade = underShade(2.7, 2.9, 0.62);
  shade.position.y = 0.0068 / CELL;
  body.add(shade);
  for (const h of [hit, barHit, crankHit, ...wheelHits]) {
    h.castShadow = h.receiveShadow = false;
    (h.material as THREE.Material).side = THREE.DoubleSide;
  }

  let swing = 0;
  const setLift = (k: number) => {
    const y = LO + (HI - LO) * k;
    weight.position.y = y;
    const top = WINCH_Y - 0.08, bot = y + 0.52;
    rope.position.set(WX, (top + bot) / 2, WZ);
    rope.scale.y = Math.max(0.01, top - bot);
    const a = k * Math.PI * 1.7;
    winch.rotation.z = a;
    // 小轮咬大轮：反着转，按齿数比快上去；相位让齿落在谷里
    crank.rotation.z = -a * (30 / 12) + 0.32;
  };
  const setBar = (k: number) => {
    bar.rotation.x = -0.75 * (1 - k);
  };
  setLift(0);
  setBar(0);
  return {
    root,
    body,
    wheels,
    wheelHits,
    hit,
    crank,
    crankHit,
    setBar,
    barHit,
    weight,
    setLift,
    beat() {
      swing = 1;
    },
    update(dt) {
      swing = Math.max(0, swing - dt * 3.6);
      // 先扬起，再落槌
      const k = swing > 0 ? Math.sin((1 - swing) * Math.PI) : 0;
      swingArm.rotation.x = -0.25 - 0.6 * k + (swing > 0.82 ? 0.35 : 0);
    },
  };
}
