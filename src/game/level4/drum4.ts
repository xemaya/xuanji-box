import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, hitMat, shadowed } from '../mats';
import { bronzeMat, buildWheel, lacquerMat } from './car4';
import { castGear } from './gears4';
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
  const lac = lacquerMat(0.95);
  const dark = lacquerMat(0.5, true);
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
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 12), dark);
  axle.rotation.z = Math.PI / 2;
  put(axle, 0, DRUM_R, 0);
  const wheelHits = [-1, 1].map((sx) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(DRUM_R + 0.02, DRUM_R + 0.02, 0.34, 20), hitMat());
    h.rotation.z = Math.PI / 2;
    put(h, sx * 1.05, DRUM_R, 0);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];

  // ---- 车架：两根顺梁、前后横枋、底板；四根角柱托着顶上的平台
  const HX = 0.66, ZB = -0.86, ZF = 0.82;
  for (const sx of [-1, 1]) put(box(0.12, 0.14, ZF - ZB + 0.16, dark, 0.02), sx * HX, Y0 - 0.06, (ZF + ZB) / 2);
  for (const z of [ZB, 0.02, ZF]) put(box(HX * 2 + 0.1, 0.12, 0.12, dark, 0.02), 0, Y0 - 0.06, z);
  put(box(HX * 2, 0.05, ZF - ZB, lac, 0.01), 0, Y0 + 0.01, (ZF + ZB) / 2);
  for (const sx of [-1, 1])
    for (const z of [ZB, ZF]) {
      put(box(0.1, Y1 - Y0, 0.1, lac, 0.015), sx * HX, (Y0 + Y1) / 2, z);
      put(box(0.13, 0.1, 0.13, brass, 0.012), sx * HX, Y0 + 0.07, z);
      put(box(0.13, 0.08, 0.13, brass, 0.012), sx * HX, Y1 - 0.06, z);
    }
  // 前半截是漆箱（装着看不见的走轮），后半截是锤井：左面一块背板，后面、右面敞开
  const chest = box(HX * 2 - 0.04, 1.3, ZF - 0.04, lac, 0.02);
  put(chest, 0, Y0 + 0.67, ZF / 2);
  for (const sx of [-1, 1]) {
    const fr = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.018, 8, 36), brass);
    fr.rotation.y = Math.PI / 2;
    put(fr, sx * (HX - 0.01), Y0 + 0.7, ZF / 2 + 0.02);
    const boss = disc(0.1, 0.05, brass, 24);
    boss.rotation.y = Math.PI / 2;
    put(boss, sx * (HX - 0.01), Y0 + 0.7, ZF / 2 + 0.02);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const ray = box(0.02, 0.15, 0.03, brass, 0.004);
      ray.position.set(sx * (HX - 0.015), Y0 + 0.7 + Math.cos(a) * 0.18, ZF / 2 + 0.02 + Math.sin(a) * 0.18);
      ray.rotation.x = a;
      body.add(ray);
    }
  }
  put(box(0.05, Y1 - Y0 - 0.1, -ZB - 0.02, dark, 0.01), -HX + 0.02, (Y0 + Y1) / 2, ZB / 2);
  // 井里两根铜导杆，刻着尺：锤升到哪儿看得出来
  for (const dx of [-0.34, 0.34]) put(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, Y1 - Y0, 10), brass), WX + dx, (Y0 + Y1) / 2, WZ);

  // ---- 顶上平台、矮栏
  put(box(HX * 2 + 0.24, 0.08, ZF - ZB + 0.3, dark, 0.02), 0, Y1 + 0.02, (ZF + ZB) / 2);
  put(box(HX * 2 + 0.3, 0.035, ZF - ZB + 0.36, brass, 0.01), 0, Y1 - 0.03, (ZF + ZB) / 2);
  const DY = Y1 + 0.06;
  for (const sx of [-1, 1]) {
    put(box(0.04, 0.035, ZF - ZB + 0.16, lac, 0.008), sx * (HX + 0.05), DY + 0.2, (ZF + ZB) / 2);
    for (let i = 0; i < 6; i++) put(box(0.032, 0.2, 0.032, lac, 0.006), sx * (HX + 0.05), DY + 0.1, ZB - 0.06 + (i * (ZF - ZB + 0.12)) / 5);
  }
  for (const z of [ZB - 0.06, ZF + 0.06]) put(box(HX * 2 + 0.12, 0.035, 0.04, lac, 0.008), 0, DY + 0.2, z);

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
  put(box(0.09, 0.62, 0.09, dark, 0.012), CRANK.x, CRANK.y + 0.24, ZB + 0.04);
  put(box(1.2, 0.09, 0.09, dark, 0.012), 0, WINCH_Y + 0.09, ZB + 0.04);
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
    const prof: [number, number][] = [[0.32, -0.2], [0.37, -0.1], [0.385, 0], [0.37, 0.1], [0.32, 0.2]];
    const sh = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 36), lacquerMat(1.1));
    (sh.material as THREE.Material).side = THREE.DoubleSide;
    sh.rotation.x = Math.PI / 2;
    drumG.add(sh);
    for (const sz of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.CircleGeometry(0.325, 36), skin);
      f.position.z = sz * 0.2;
      if (sz < 0) f.rotation.y = Math.PI;
      drumG.add(f);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const n = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), brass);
        n.position.set(Math.cos(a) * 0.335, Math.sin(a) * 0.335, sz * 0.165);
        drumG.add(n);
      }
    }
    for (const sx of [-1, 1]) {
      const p = box(0.06, 0.62, 0.08, dark, 0.01);
      p.position.set(sx * 0.42, -0.2, 0);
      drumG.add(p);
    }
    const foot = box(0.98, 0.07, 0.34, dark, 0.012);
    foot.position.y = -0.47;
    drumG.add(foot);
  }
  // 执槌的木人站在鼓的左后方，侧身，右臂抡槌
  const drummer = new THREE.Group();
  drummer.position.set(-0.36, DY, -0.42);
  drummer.rotation.y = 0.75;
  body.add(drummer);
  const swingArm = new THREE.Group();
  {
    const robe = lacquerMat(0.75, true);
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
    const b = box(0.1, 0.08, BL - 0.06, dark, 0.02);
    b.position.z = (BL - 0.06) / 2;
    bar.add(b);
    const ferr = box(0.115, 0.095, 0.1, brass, 0.015);
    ferr.position.z = BL - 0.13;
    bar.add(ferr);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 10, 24), brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = BL;
    bar.add(ring);
  }
  const barHit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.95), hitMat());
  put(barHit, 0, Y0 + 0.05, TOW - 0.3);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.0, 2.0), hitMat());
  put(hit, 0, 1.55, 0);

  shadowed(body);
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
