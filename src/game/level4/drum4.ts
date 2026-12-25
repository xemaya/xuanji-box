import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, disc, shadowed } from '../mats';
import { padBox, padMat } from '../repair';
import { buildWheel } from './car4';
import { castGear, glowRing, lightRing, polishedBronze } from './gears4';
import { underShade } from './ground4';
import { bar as beam, Batch, cut, from, kit4, rivet, rod, turned, weld } from './joinery4';
import { armAt, boltAt, discAt, DRUM_R, LOBES, START_S, STROKE, TOW } from './logic';
import { bronzeMat, elmFloor, lacquerMat } from './mat4';
import { buildHand, buildPin, clothMat, cordMat, goldMat } from './parts4';
import { buildPuppet, FIST, SHOULDER, STRUCK, type Puppet4 } from './puppet4';
import { CELL } from './station4';
import { useL4Tex } from './tex4';

/**
 * 记里鼓车，两层。下层：车尾一只小箱，箱门上一根横木，横木的头压在一只带豁口的铜圆盘底下；上层：后半截是敞着的锤井，
 * 前半截架着绞盘，摇柄在车右。顶上一面斜着的鼓，一个举着胳膊的小木偶。
 *
 * 样样都连在轮子上：轮轴上的凸轮顶着一根立杆，立杆扳木偶的胳膊；车尾的铜圆盘也由轮轴带着转。
 * 本地坐标和指南车一样（+Z 朝前、+X 朝车右，单位是格）；挂钩在前面 TOW 处，轮距也是 ±1，压同一道辙。
 */
export { DRUM_R };

const HX = 0.66, ZB = -0.92, ZF = 0.9, ZM = (ZB + ZF) / 2, ZL = ZF - ZB;
/** 车架、上层的底、柱头、台面 */
const Y0 = 0.62, MID = 1.5, HEAD = 2.7, DY = 2.86;
/** 锤井中心（前后）；前后两间的隔断 */
const WZ = -0.42, ZP = 0.08;
/** 铜锤的底：落着、吊到顶 */
const LO = MID + 0.115, HI = LO + 0.47;
const PULLEY = { y: 2.5, z: WZ + 0.145, r: 0.1 };
export const CRANK = new THREE.Vector3(0.86, 2.06, 0.46);
const SPOOL_R = 0.085;
/** 摇柄从底摇到顶几圈 */
export const TURNS = 2;
/** 铜圆盘（和横木一样高）：比车身宽出一大截，站在车旁、车前也看得见它转 */
export const DISC_AT = new THREE.Vector3(0.62, 1.05, ZB - 0.085);
const DISC_R = 0.5;
/** 豁口：口子、底的半宽（弧度），底离盘心多远。两边是斜的，横木的头滑得进去，也顶得出来 */
const GATE = { rim: 0.34, floor: 0.2, r: 0.29 };
/** 横木往豁口里走这么深 */
const BOLT = 0.19;
/** 鼓：斜着架，后面那张皮朝上朝着木偶 */
const TIP_UP = (50 * Math.PI) / 180;
/** 木偶站在哪。他是个左撇子：举着的那只手在远处那一侧，不挡脸 */
const PUP = new THREE.Vector3(0.2, DY, -0.49);
const HANDX = PUP.x - SHOULDER.x;
/** 鼓绕着挨打的那一点往外偏这么多，画着的那张皮就朝外头露出来 */
const DRUM_YAW = 0.5;
const BALL = 0.057;
export const HAND_AT4 = new THREE.Vector3(0.045, MID + 0.055, WZ);

export interface DrumCart {
  root: THREE.Group;
  body: THREE.Group;
  wheels: [THREE.Group, THREE.Group];
  wheelHits: [THREE.Mesh, THREE.Mesh];
  /** 整辆车的兜底点区 */
  hit: THREE.Mesh;
  /** 从停的地方滚了 s 格：轮子、凸轮、立杆、胳膊、铜圆盘一起动（车身挪多远归外头管） */
  setRoll(s: number): void;
  /** 车尾的小门：0 关、1 开 */
  setTail(k: number): void;
  tail: THREE.Group;
  tailHit: THREE.Mesh;
  discHit: THREE.Mesh;
  /** 咬着铜圆盘的小齿轮 */
  pinionHit: THREE.Mesh;
  pin: THREE.Group;
  crank: THREE.Group;
  crankHit: THREE.Mesh;
  /** 棘爪跳一下 */
  pawl(k: number): void;
  /** 铜锤升到几成（0 井底、1 到顶）：锤、绳、绞盘、摇柄一起动 */
  setLift(k: number): void;
  weight: THREE.Group;
  weightHit: THREE.Mesh;
  hand: THREE.Group;
  puppet: Puppet4;
  fistHit: THREE.Mesh;
  drumHit: THREE.Mesh;
  /** 鼓皮颤一下 */
  thump(v: number): void;
  /** 牵杆（前面，铰在车架上）：0 折着、1 落在指南车的钩上 */
  setBar(k: number): void;
  barHit: THREE.Mesh;
  /** 牵杆头上的铜环亮几成 */
  ringGlow(k: number): void;
  /** 铜环眼下在世界里的哪儿 */
  ringAt(v: THREE.Vector3): THREE.Vector3;
  /** 木楔塞在哪（右轮前头） */
  chock: THREE.Vector3;
  update(dt: number): void;
}

/** 鼓皮：熟牛皮，中间敲得发亮发深，外头一圈朱红的旧云纹 */
function skinCanvas4(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S / 2);
  r.addColorStop(0, '#7d5c38');
  r.addColorStop(0.3, '#96734a');
  r.addColorStop(0.75, '#8a6841');
  r.addColorStop(1, '#4c341d');
  g.fillStyle = r;
  g.fillRect(0, 0, S, S);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '40,24,12' : '190,150,100'},${rnd() * 0.09})`;
    g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 5, 1 + rnd() * 1.5);
  }
  // 皮上的筋：几道斜斜的浅纹
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(60,38,20,${0.05 + rnd() * 0.1})`;
    g.lineWidth = 0.6 + rnd() * 1.6;
    g.beginPath();
    const x = rnd() * S, y = rnd() * S;
    g.moveTo(x, y);
    g.bezierCurveTo(x + 40, y + rnd() * 30 - 15, x + 80, y + rnd() * 50 - 25, x + 150, y + rnd() * 60 - 30);
    g.stroke();
  }
  // 朱红的两道边，边里一圈如意云
  g.strokeStyle = 'rgba(132,36,22,0.72)';
  g.lineWidth = 7;
  for (const q of [0.88, 0.62]) {
    g.beginPath();
    g.arc(S / 2, S / 2, (S / 2) * q, 0, Math.PI * 2);
    g.stroke();
  }
  g.lineWidth = 5;
  g.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate((i / 8) * Math.PI * 2);
    g.translate(0, -S * 0.375);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, 20);
      g.bezierCurveTo(s * 8, 2, s * 40, 6, s * 36, -14);
      g.bezierCurveTo(s * 32, -28, s * 12, -22, s * 16, -10);
      g.stroke();
    }
    g.restore();
  }
  // 敲旧了：中间磨掉一片
  const w = g.createRadialGradient(S / 2, S * 0.47, 6, S / 2, S * 0.47, 90);
  w.addColorStop(0, 'rgba(70,44,22,0.6)');
  w.addColorStop(1, 'rgba(70,44,22,0)');
  g.fillStyle = w;
  g.fillRect(0, 0, S, S);
  return canvasTex(c);
}

export function buildDrumCart(ctx: Ctx): DrumCart {
  const { mats } = ctx;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.set(-CELL, CELL, CELL);
  root.add(body);
  const kit = kit4(ctx, CELL);
  const { lac, brass } = kit;
  const still = new THREE.Group();
  body.add(still);
  const b = new Batch(still);
  const X = Math.PI / 2;
  const RAW = { wear: 99 };
  const iron = mats.iron;
  const gold = goldMat();
  const panelMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.05, 0.72, 0.56), roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  useL4Tex(panelMat, 'l4_panel', { bump: 0.035 });

  // ---- 足轮：和指南车一样的轮子，小一号
  const wheels = [-1, 1].map((sx) => {
    const w = buildWheel(ctx, sx as -1 | 1);
    w.scale.setScalar(DRUM_R);
    w.position.set(sx, DRUM_R, 0);
    body.add(w);
    return w;
  }) as [THREE.Group, THREE.Group];
  const wheelHits = wheels.map((w) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(1.03, 1.03, 0.34, 20).rotateZ(X), padMat());
    w.add(h);
    return h;
  }) as unknown as [THREE.Mesh, THREE.Mesh];
  const axle = new THREE.Group();
  axle.position.set(0, DRUM_R, 0);
  body.add(axle);
  {
    const d = new Batch(axle);
    d.put(lac, rod(0.06, 1.66, 12), [0, 0, 0], [0, 0, X], { tone: 0.5 });
    d.flush();
  }

  // ---- 车架：两根顺梁出头套铜，横枋的榫穿出来
  for (const sx of [-1, 1]) {
    b.bar(lac, [0.115, 0.13, ZL + 0.26], [sx * HX, Y0 - 0.06, ZM], { tone: 0.6, wear: 1.3 });
    for (const z of [ZB - 0.12, ZF + 0.12]) b.bar(brass, [0.13, 0.145, 0.055], [sx * HX, Y0 - 0.06, z], { tone: 0.85 }, { c: 0.01 });
    for (const z of [ZB, ZP, ZF]) b.bar(lac, [0.03, 0.055, 0.055], [sx * (HX + 0.062), Y0 - 0.06, z], RAW, { c: 0.006 });
    // 伏兔：顺梁和轴之间垫的一块，轴从里面穿过去
    b.bar(lac, [0.075, 0.34, 0.3], [sx * 0.7, 0.8, 0], { tone: 0.62 }, { c: 0.03, top: [1, 0.66] });
    b.put(brass, turned([[0.075, 0.73], [0.12, 0.73], [0.12, 0.752], [0.075, 0.752]], 20), [0, DRUM_R, 0], [0, 0, -sx * X], { tone: 0.8 });
  }
  for (const z of [ZB, ZP, ZF]) b.bar(lac, [HX * 2, 0.11, 0.1], [0, Y0 - 0.06, z], { tone: 0.62 });
  for (let i = 0; i < 5; i++) b.bar(lac, [0.24, 0.04, ZL], [(i - 2) * 0.244, Y0 + 0.012, ZM], { tone: 0.55 + 0.06 * (i % 2) }, { c: 0.006 });

  // ---- 六根柱：四角通到柱头，中间两根隔开锤井和绞盘
  const POST = 0.098;
  for (const sx of [-1, 1])
    for (const z of [ZB, ZP, ZF]) {
      const mid = z === ZP;
      b.bar(lac, [mid ? 0.08 : POST, HEAD - Y0, mid ? 0.08 : POST], [sx * HX, (Y0 + HEAD) / 2, z], { tone: 0.95, wear: 1.4 }, { c: 0.013 });
      if (mid) continue;
      const out = z < 0 ? -1 : 1;
      for (const [y, h] of [[Y0 + 0.08, 0.13], [MID - 0.03, 0.06], [HEAD - 0.2, 0.05]] as const) {
        b.bar(brass, [POST + 0.014, h, POST + 0.014], [sx * HX, y, z], { tone: 0.95 }, { c: 0.008 });
        for (const dy of h > 0.1 ? [-0.035, 0.035] : [0]) {
          b.put(brass, rivet(0.012), [sx * (HX + POST / 2 + 0.007), y + dy, z], [0, 0, -sx * X], { tone: 1.2 });
          b.put(brass, rivet(0.012), [sx * HX, y + dy, z + out * (POST / 2 + 0.007)], [out * X, 0, 0], { tone: 1.2 });
        }
      }
    }
  // ---- 下层的四壁：左右、前脸嵌板，后脸是尾箱
  const LH = MID - Y0;
  for (const sx of [-1, 1])
    for (const [z0, z1] of [[ZB, ZP], [ZP, ZF]] as const) {
      const c = (z0 + z1) / 2, L = z1 - z0 - 0.09;
      for (const [y, h] of [[Y0 + 0.075, 0.08], [MID - 0.03, 0.09]] as const) b.bar(lac, [0.065, h, L], [sx * (HX + 0.004), y, c], { tone: 0.92 });
      b.bar(lac, [0.026, LH - 0.1, L], [sx * (HX - 0.022), Y0 + LH / 2, c], { wear: -1, tone: 0.84 }, { c: 0.002 });
      b.bar(lac, [0.028, LH - 0.3, L - 0.14], [sx * (HX - 0.008), Y0 + LH / 2 + 0.02, c], { tone: 1.02, wear: 0.8 }, { c: 0.016 });
    }
  for (const [y, h] of [[Y0 + 0.075, 0.08], [MID - 0.03, 0.09]] as const) b.bar(lac, [HX * 2 - 0.08, h, 0.062], [0, y, ZF], { tone: 0.92 });
  b.bar(lac, [HX * 2 - 0.08, LH - 0.1, 0.026], [0, Y0 + LH / 2, ZF - 0.02], { wear: -1, tone: 0.8 }, { c: 0.002 });
  b.bar(lac, [0.06, LH - 0.16, 0.056], [0, Y0 + LH / 2, ZF], { tone: 0.92 });
  for (const sx of [-1, 1]) {
    const w = box(0.48, LH - 0.24, 0.02, panelMat, 0.002);
    w.position.set(sx * 0.32, Y0 + LH / 2 + 0.02, ZF - 0.004);
    still.add(w);
  }
  // 上层的底
  for (let i = 0; i < 6; i++) b.bar(lac, [HX * 2 - 0.06, 0.036, ZL / 6 - 0.006], [0, MID - 0.002, ZB + ((i + 0.5) * ZL) / 6], { tone: 0.62 + 0.07 * (i % 2), wear: 1.1 }, { c: 0.007 });
  for (const sx of [-1, 1]) b.bar(lac, [0.04, 0.035, ZL + 0.06], [sx * (HX + 0.045), MID + 0.012, ZM], { tone: 1, wear: 1.6 }, { c: 0.009 });

  {
    const f = elmFloor(HX * 2 - 0.07, ZL - 0.05, 0.13);
    f.position.set(0, MID + 0.0172, ZM);
    still.add(f);
  }

  // ---- 上层：左面满装竖板，挂一只铜车轮；前脸两扇雕花板夹一道直棂；后脸斜方格
  const UH = HEAD - 0.1 - MID;
  for (let i = 0; i < 8; i++) b.bar(lac, [0.03, UH - 0.02, ZL / 8 - 0.02], [-HX + 0.008, MID + UH / 2, ZB + ((i + 0.5) * ZL) / 8], { tone: 0.66 + 0.08 * (i % 2) }, { c: 0.007 });
  for (const y of [MID + 0.16, HEAD - 0.27]) b.bar(lac, [0.045, 0.06, ZL - 0.08], [-HX - 0.014, y, ZM], { tone: 0.85 });
  {
    const at = [-HX - 0.012, MID + UH / 2, ZM] as const;
    b.put(brass, turned([[0.285, 0], [0.33, 0], [0.327, 0.018], [0.308, 0.028], [0.288, 0.016]], 40), at, [0, 0, X], { tone: 0.85 });
    b.put(brass, turned([[0.1, 0], [0.1, 0.02], [0.082, 0.03], [0.05, 0.034], [0.03, 0.05], [0, 0.054]], 24), at, [0, 0, X], { tone: 0.95 });
    for (let i = 0; i < 8; i++) b.bar(brass, [0.018, 0.2, 0.028], [at[0] - 0.012, at[1] + Math.cos((i / 8) * 6.2832) * 0.195, at[2] + Math.sin((i / 8) * 6.2832) * 0.195], { tone: 0.9 }, { c: 0.005, top: [1, 0.5] }, [(i / 8) * 6.2832, 0, 0]);
  }
  for (const sx of [-1, 1]) {
    b.bar(lac, [0.05, UH, 0.06], [sx * 0.2, MID + UH / 2, ZF], { tone: 0.92 });
    b.bar(lac, [0.36, 0.06, 0.056], [sx * 0.42, MID + 0.045, ZF], { tone: 0.92 });
    const w = box(0.37, UH - 0.1, 0.022, panelMat, 0.002);
    w.position.set(sx * 0.418, MID + UH / 2 + 0.02, ZF - 0.01);
    still.add(w);
  }
  for (let i = 0; i < 5; i++) b.put(lac, rod(0.013, UH - 0.02, 8), [(i - 2) * 0.066, MID + UH / 2, ZF], [0, 0, 0], { tone: 1, wear: 1.4 });
  for (const y of [MID + 0.05, MID + UH * 0.5, HEAD - 0.16]) b.bar(lac, [0.36, 0.035, 0.036], [0, y, ZF], { tone: 0.95 }, { c: 0.007 });
  // 后脸：斜方格，透得过光，看得见锤的影子
  for (const y of [MID + 0.045, HEAD - 0.13]) b.bar(lac, [HX * 2 - 0.1, 0.06, 0.056], [0, y, ZB], { tone: 0.92 });
  {
    const W = HX * 2 - 0.1, H = UH - 0.12, S = 0.19;
    for (const s of [-1, 1])
      for (let i = -4; i <= 4; i++) {
        // 每根斜棂截在框里
        const x0 = i * S;
        const L = Math.SQRT2 * Math.min(H, W / 2 + H / 2 - Math.abs(x0));
        if (L < 0.12) continue;
        const cx = Math.abs(x0) > W / 2 - H / 2 ? Math.sign(x0) * (W / 2 - (W / 2 + H / 2 - Math.abs(x0)) / 2) : x0;
        b.bar(lac, [0.018, L - 0.01, 0.018], [cx, MID + 0.075 + H / 2 + (cx - x0) * -s, ZB + s * 0.007], { tone: 0.95, wear: 1.2 }, { c: 0.004 }, [0, 0, (s * Math.PI) / 4]);
      }
  }
  // 右面敞着：前一间一道横枨托着摇柄的轴，枨下一片矮栏
  b.bar(lac, [0.075, 0.1, ZF - ZP - 0.08], [HX, CRANK.y, (ZP + ZF) / 2], { tone: 0.92, wear: 1.3 });
  b.bar(lac, [0.045, 0.045, ZF - ZP - 0.08], [HX, MID + 0.24, (ZP + ZF) / 2], { tone: 0.95, wear: 1.4 });
  for (let i = 0; i < 5; i++) b.bar(lac, [0.03, 0.2, 0.03], [HX, MID + 0.13, ZP + 0.13 + i * 0.14], { tone: 1, wear: 1.2 }, { c: 0.006 });
  b.put(brass, turned([[0.036, -0.055], [0.085, -0.055], [0.09, -0.03], [0.09, 0.03], [0.085, 0.055], [0.036, 0.055]], 22), [HX + 0.01, CRANK.y, CRANK.z], [0, 0, -X], { tone: 0.9 });

  // ---- 柱头：额枋、雀替、坐斗、平坐
  for (const sx of [-1, 1]) {
    b.bar(lac, [0.075, 0.1, ZL + 0.2], [sx * HX, HEAD - 0.05, ZM], { tone: 0.95, wear: 1.3 });
    for (const z of [ZB - 0.115, ZF + 0.115]) b.bar(lac, [0.05, 0.07, 0.05], [sx * HX, HEAD - 0.05, z], { tone: 0.8, wear: 1.6 }, { c: 0.014 });
  }
  for (const z of [ZB, ZF]) b.bar(lac, [HX * 2 + 0.2, 0.1, 0.07], [0, HEAD - 0.05, z], { tone: 0.95, wear: 1.3 });
  {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.27, 0);
    s.quadraticCurveTo(0.26, -0.035, 0.215, -0.036);
    s.quadraticCurveTo(0.2, -0.075, 0.145, -0.07);
    s.quadraticCurveTo(0.125, -0.115, 0.07, -0.11);
    s.quadraticCurveTo(0.055, -0.155, 0, -0.16);
    s.closePath();
    const que = cut(s, 0.045, 0.007, 5);
    b.put(lac, que, [HX, HEAD - 0.1, ZB + 0.05], [0, -X, 0], { tone: 1.05, wear: 1.2 });
    b.put(lac, que, [HX, HEAD - 0.1, ZP - 0.04], [0, X, 0], { tone: 1.05, wear: 1.2 });
    b.put(lac, que, [HX, HEAD - 0.1, ZP + 0.04], [0, -X, 0], { tone: 1.05, wear: 1.2 });
    b.put(lac, que, [HX, HEAD - 0.1, ZF - 0.05], [0, X, 0], { tone: 1.05, wear: 1.2 });
    const dou = beam(0.12, 0.05, 0.12, { c: 0.009 }), sheng = beam(0.058, 0.032, 0.058, { c: 0.006 }), gong = beam(0.046, 0.036, 0.28, { c: 0.016 });
    const set = (x: number, z: number, al: boolean) => {
      b.put(lac, dou, [x, HEAD + 0.024, z], [Math.PI, 0, 0], { tone: 0.8, wear: 1.2 });
      b.put(lac, gong, [x, HEAD + 0.06, z], [0, al ? 0 : X, 0], { tone: 1, wear: 1.2 });
      for (const k of [-1, 0, 1]) b.put(lac, sheng, [x + (al ? 0 : k * 0.11), HEAD + 0.093, z + (al ? k * 0.11 : 0)], [0, 0, 0], { tone: 0.8, wear: 1.2 });
    };
    for (const sx of [-1, 1]) for (const z of [ZB + 0.12, -0.3, 0.28, ZF - 0.12]) set(sx * HX, z, true);
    for (const z of [ZB, ZF]) for (const x of [-0.3, 0.3]) set(x, z, false);
  }
  const PB = ZB - 0.06, PF = ZF + 0.12, PM = (PB + PF) / 2, PL = PF - PB, PX = HX + 0.1;
  b.bar(lac, [PX * 2, 0.03, PL - 0.04], [0, DY - 0.075, PM], { tone: 0.6 }, { c: 0.008 });
  for (let i = 0; i < 8; i++) b.bar(lac, [PX * 2, 0.04, PL / 8 - 0.006], [0, DY - 0.02, PB + (i + 0.5) * (PL / 8)], { tone: 0.74 + 0.09 * ((i * 5) % 3), wear: 0.8 }, { c: 0.008 });
  {
    const f = elmFloor(PX * 2 - 0.03, PL - 0.03, 0.55);
    f.position.set(0, DY + 0.0012, PM);
    still.add(f);
  }
  for (const sx of [-1, 1]) b.bar(lac, [0.045, 0.075, PL + 0.03], [sx * (PX + 0.01), DY - 0.038, PM], { tone: 0.95, wear: 1.5 });
  for (const z of [PB - 0.012, PF + 0.008]) b.bar(lac, [PX * 2 + 0.06, 0.075, 0.045], [0, DY - 0.038, z], { tone: 0.95, wear: 1.5 });
  for (const sx of [-1, 1]) for (const z of [PB, PF]) b.bar(brass, [0.1, 0.085, 0.1], [sx * (PX - 0.005), DY - 0.038, z], { tone: 0.95 }, { c: 0.008 });
  // ---- 台上一圈矮栏：四角望柱、一道寻杖，低得不挡木偶
  {
    const bud = turned([[0.017, 0], [0.026, 0.008], [0.017, 0.018], [0.03, 0.034], [0.026, 0.054], [0.008, 0.07], [0, 0.073]], 10);
    const z0 = PB + 0.05, z1 = PF - 0.05, x1 = PX - 0.045;
    const run = (ax: number, az: number, bx: number, bz: number, n: number) => {
      const ox = Math.abs(bx - ax) > Math.abs(bz - az);
      const L = ox ? Math.abs(bx - ax) : Math.abs(bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
      b.put(lac, rod(0.015, L, 8), [mx, DY + 0.12, mz], ox ? [0, 0, X] : [X, 0, 0], { tone: 1.05, wear: 1.6 });
      b.bar(lac, ox ? [L, 0.022, 0.03] : [0.03, 0.022, L], [mx, DY + 0.013, mz], { tone: 0.8 }, { c: 0.006 });
      for (let i = 1; i < n; i++) b.bar(lac, [0.02, 0.1, 0.02], [ax + ((bx - ax) * i) / n, DY + 0.066, az + ((bz - az) * i) / n], { tone: 1 }, { c: 0.005 });
    };
    for (const sx of [-1, 1]) run(sx * x1, z0, sx * x1, z1, 7);
    for (const z of [z0, z1]) run(-x1, z, x1, z, 6);
    for (const sx of [-1, 1]) for (const z of [z0, z1]) {
      b.bar(lac, [0.044, 0.16, 0.044], [sx * x1, DY + 0.08, z], { tone: 1, wear: 1.3 });
      b.put(brass, bud, [sx * x1, DY + 0.16, z], [0, 0, 0], { tone: 1 });
    }
  }

  // ---- 车尾：小门关着，一根朱漆横木闩着它；横木穿在两道铜箍里，簧推着它，头一直顶着铜圆盘的边。
  // 盘边一个豁口，转到横木跟前，横木往里一弹，尾巴离了门，门就开了
  const tail = new THREE.Group();
  const TW = 0.5;
  tail.position.set(-HX + 0.06, Y0 + 0.05, ZB - 0.02);
  body.add(tail);
  {
    const d = new Batch(tail);
    const TH = MID - 0.09 - (Y0 + 0.06);
    for (const [x, w] of [[0.032, 0.064], [TW - 0.032, 0.064]] as const) d.bar(lac, [w, TH, 0.045], [x, TH / 2 + 0.01, 0], { tone: 0.95, wear: 1.3 });
    for (const y of [0.045, TH - 0.025]) d.bar(lac, [TW - 0.1, 0.07, 0.04], [TW / 2, y, 0], { tone: 0.92 });
    d.bar(lac, [TW - 0.12, TH - 0.12, 0.018], [TW / 2, TH / 2 + 0.01, 0.004], { wear: -1, tone: 0.78 }, { c: 0.002 });
    d.bar(lac, [TW - 0.24, TH - 0.26, 0.026], [TW / 2, TH / 2 + 0.01, -0.006], { wear: 0.8, tone: 1.05 }, { c: 0.016 });
    // 横木的尾巴搭在门边：底下垫一块磨亮的铜
    d.bar(brass, [0.13, 0.13, 0.012], [TW - 0.085, DISC_AT.y - tail.position.y, -0.024], { tone: 0.8, wear: 1.6 }, { c: 0.004 });
    for (const y of [0.16, TH - 0.14]) {
      d.bar(brass, [0.16, 0.05, 0.012], [0.08, y, -0.024], { tone: 0.92 }, { c: 0.004 });
      for (const x of [0.05, 0.12]) d.put(brass, rivet(0.011), [x, y, -0.03], [-X, 0, 0], { tone: 1.2 });
      d.put(brass, rod(0.016, 0.075, 10), [-0.005, y, -0.026], [0, 0, 0], { tone: 1 });
    }
    d.flush();
    weld(tail);
  }
  const tailHit = padBox(TW + 0.06, 0.78, 0.12, [TW / 2, 0.38, -0.03], tail);
  const bolt = new THREE.Group();
  bolt.position.set(0, DISC_AT.y, DISC_AT.z);
  body.add(bolt);
  const COLLAR = 0.085, EYE = -0.03;
  const coil = (() => {
    // 簧：绕五圈，长短靠拉伸
    const pts = Array.from({ length: 81 }, (_, i) => new THREE.Vector3(i / 80, Math.cos((i / 8) * Math.PI) * 0.047, Math.sin((i / 8) * Math.PI) * 0.047));
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.0075, 6), brass);
    m.position.set(EYE + 0.012, 0, 0);
    bolt.add(m);
    return m;
  })();
  const slide = new THREE.Group();
  bolt.add(slide);
  {
    const d = new Batch(slide);
    d.bar(lac, [0.345, 0.06, 0.044], [-0.085, 0, 0], { tone: 1.9, wear: 1.7 }, { c: 0.008 });
    d.bar(brass, [0.05, 0.068, 0.05], [-0.25, 0, 0], { tone: 1.3 }, { c: 0.01 });
    d.put(brass, turned([[0, -0.012], [0.05, -0.012], [0.056, -0.006], [0.056, 0.006], [0.05, 0.012], [0, 0.012]], 22), [COLLAR, 0, 0], [0, 0, -X], { tone: 1.3 });
    d.put(brass, turned([[0, 0], [0.036, 0], [0.036, 0.012], [0.03, 0.024], [0.018, 0.032], [0, 0.035]], 20), [COLLAR, 0, 0], [0, 0, -X], { tone: 1.6, wear: 2 });
    d.flush();
    weld(slide);
  }
  // 两道铜箍，钉在门旁的立板上
  for (const x of [-0.085, EYE]) {
    b.bar(brass, [0.022, 0.17, 0.014], [x, DISC_AT.y, ZB - 0.031], { tone: 0.95 }, { c: 0.004 });
    for (const s of [-1, 1]) {
      b.bar(brass, [0.022, 0.014, 0.09], [x, DISC_AT.y + s * 0.042, ZB - 0.073], { tone: 1.1 }, { c: 0.004 });
      b.put(brass, rivet(0.01), [x, DISC_AT.y + s * 0.07, ZB - 0.038], [-X, 0, 0], { tone: 1.3 });
    }
    b.bar(brass, [0.022, 0.098, 0.014], [x, DISC_AT.y, ZB - 0.116], { tone: 1.2 }, { c: 0.004 });
  }
  // 箱里：红布上躺着车辖
  b.bar(lac, [HX * 2 - 0.2, 0.025, 0.5], [0, Y0 + 0.055, ZB + 0.29], { tone: 0.6 }, { c: 0.005 });
  b.bar(lac, [HX * 2 - 0.16, LH - 0.12, 0.026], [0, Y0 + LH / 2, ZB + 0.56], { wear: -1, tone: 0.5 }, { c: 0.002 });
  b.bar(lac, [0.255, LH - 0.12, 0.09], [0.034, Y0 + LH / 2, ZB + 0.02], { tone: 0.95, wear: 1.2 }, { c: 0.008 });
  // 尾箱右半边是死的：嵌一块板，铜圆盘就贴着它转
  b.bar(lac, [0.45, LH - 0.12, 0.026], [HX - 0.275, Y0 + LH / 2, ZB + 0.012], { wear: -1, tone: 0.8 }, { c: 0.002 });
  for (const y of [Y0 + 0.09, MID - 0.055]) b.bar(lac, [0.45, 0.075, 0.05], [HX - 0.275, y, ZB], { tone: 0.92 });
  // 红布：车尾的箱子里一块，锤底下一块，要找的东西都躺在红布上
  for (const [w, l, x, y, z] of [[0.62, 0.42, -0.24, Y0 + 0.075, ZB + 0.24], [0.4, 0.34, 0.09, MID + 0.026, WZ]] as const) {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(w, l, 20, 12).rotateX(-X), clothMat());
    const P = pad.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < P.count; i++) P.setY(i, 0.022 + 0.014 * Math.sin(P.getX(i) * 15 + P.getZ(i) * 8) * Math.cos(P.getZ(i) * 13));
    pad.geometry.computeVertexNormals();
    pad.position.set(x, y, z);
    pad.receiveShadow = true;
    still.add(pad);
  }
  const pin = buildPin();
  // 斜躺在红布上，头上那张兽脸朝着门口
  pin.scale.setScalar(1.45);
  pin.position.set(-0.46, Y0 + 0.2, ZB + 0.2);
  pin.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));
  pin.quaternion.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0.12, -0.1)));
  body.add(pin);

  // 铜圆盘：盘边细齿，一个深豁口；面上錾一圈轮纹。旁边一根轴上的小齿轮带着它
  const plate = new THREE.Group();
  plate.position.copy(DISC_AT);
  body.add(plate);
  {
    const s = new THREE.Shape();
    const N = 60, W = GATE.rim, IN = GATE.r;
    const pt = (r: number, a: number) => [Math.cos(a) * r, Math.sin(a) * r] as const;
    let first = true;
    const go = (r: number, a: number) => {
      const [x, y] = pt(r, a);
      first ? s.moveTo(x, y) : s.lineTo(x, y);
      first = false;
    };
    // 豁口朝 -X（横木那边）
    for (let i = 0; i < N; i++) {
      const a = Math.PI + W + ((i + 0.5) / N) * (Math.PI * 2 - W * 2);
      const st = (Math.PI * 2 - W * 2) / N;
      go(DISC_R - 0.017, a - st * 0.42);
      go(DISC_R, a - st * 0.18);
      go(DISC_R, a + st * 0.18);
      go(DISC_R - 0.017, a + st * 0.42);
    }
    go(IN + 0.012, Math.PI - GATE.floor);
    go(IN, Math.PI - GATE.floor * 0.8);
    go(IN, Math.PI + GATE.floor * 0.8);
    go(IN + 0.012, Math.PI + GATE.floor);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -0.01);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (DISC_R * 2.1) + 0.5, uv.getY(i) / (DISC_R * 2.1) + 0.5);
    const face = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.4, 1.12, 0.78), metalness: 0.92, roughness: 0.36, envMapIntensity: 1.9 });
    // 取贴图左下角干净的一块：铜绿斑大了像破洞
    useL4Tex(face, 'l4_bronze', { bump: 0.02, repeat: [0.41, 0.41], offset: [0.02, 0.02] });
    plate.add(new THREE.Mesh(geo, face));
    const d = new Batch(plate);
    d.put(brass, turned([[0, -0.03], [0.05, -0.03], [0.066, -0.016], [0.066, 0.02], [0.05, 0.034], [0.026, 0.05], [0, 0.052]], 26), [0, 0, 0], [-X, 0, 0], { tone: 1.1 });
    // 盘面：两道凸圈，外圈一排小钉
    for (const [r, w, gap] of [[0.255, 0.01, 0], [0.445, 0.008, W * 1.12]] as const) {
      const g = new THREE.TorusGeometry(r, w, 6, 60, Math.PI * 2 - gap * 2).rotateZ(Math.PI + gap);
      for (const z of [-0.014, 0.014]) d.put(brass, from(g, 0.05), [0, 0, z], [0, 0, 0], { tone: 1.2 });
    }
    // 两面都钉一圈大泡钉：转起来一闪一闪，侧着也看得出在动
    for (let i = 0; i < 14; i++) {
      const a = Math.PI + W * 1.3 + (i / 13) * (Math.PI * 2 - W * 2.6);
      for (const f of [-1, 1]) d.put(brass, rivet(0.022), [Math.cos(a) * 0.365, Math.sin(a) * 0.365, f * 0.014], [f * X, 0, 0], { tone: i % 2 ? 1.5 : 0.8 });
    }
    // 豁口的边上镶一圈亮铜，远看也认得出
    for (const s2 of [-1, 1]) {
      const [x0, y0] = pt(IN + 0.005, Math.PI + s2 * (GATE.floor + 0.02)), [x1, y1] = pt(DISC_R - 0.004, Math.PI + s2 * (W + 0.012));
      d.bar(brass, [Math.hypot(x1 - x0, y1 - y0), 0.016, 0.04], [(x0 + x1) / 2, (y0 + y1) / 2, 0], { tone: 1.7, wear: 2 }, { c: 0.004 }, [0, 0, Math.atan2(y1 - y0, x1 - x0)]);
    }
    d.bar(brass, [0.016, 0.11, 0.04], [-(IN - 0.006), 0, 0], { tone: 1.7, wear: 2 }, { c: 0.004 });
    d.flush();
  }
  const discHit = new THREE.Mesh(new THREE.CylinderGeometry(DISC_R + 0.03, DISC_R + 0.03, 0.1, 24).rotateX(X), padMat());
  discHit.position.copy(DISC_AT);
  body.add(discHit);
  b.put(iron, rod(0.024, 0.16, 12), [DISC_AT.x, DISC_AT.y, ZB - 0.02], [X, 0, 0]);
  const PR = 0.05;
  const pinion = new THREE.Group();
  // 小齿轮在盘底下朝里的一边，别伸到车轮那儿去
  const PA = -2.02;
  pinion.position.set(DISC_AT.x + (DISC_R + PR - 0.008) * Math.cos(PA), DISC_AT.y + (DISC_R + PR - 0.008) * Math.sin(PA), DISC_AT.z);
  body.add(pinion);
  pinion.add(castGear(9, PR - 0.014, PR + 0.012, 0.034, 0.34, polishedBronze(), undefined, 6, 0.4, 0));
  b.put(iron, rod(0.02, 0.95, 10), [pinion.position.x, pinion.position.y, ZB + 0.4], [X, 0, 0]);
  b.bar(brass, [0.07, 0.07, 0.05], [pinion.position.x, pinion.position.y, ZB - 0.02], { tone: 0.9 }, { c: 0.01 });

  // ---- 凸轮、立杆、横臂：轮子一滚，凸轮把立杆一顶，木偶的胳膊就落下来
  const RODX = 0.81;
  const lift7 = (s: number) => 0.085 * (1 - armAt(s));
  {
    const s = new THREE.Shape();
    const n = LOBES * 16;
    for (let i = 0; i <= n; i++) {
      // 0 在正上方；车往前滚，凸轮的上沿往前走
      const a = (i / n) * Math.PI * 2;
      const r = 0.12 + lift7(((a * DRUM_R) % (STROKE * 2)) as number);
      const x = Math.sin(a) * r, y = Math.cos(a) * r;
      i ? s.lineTo(x, y) : s.moveTo(x, y);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 1 }).translate(0, 0, -0.022).rotateY(X);
    const m = new THREE.Mesh(g, bronzeMat(1.05));
    m.position.x = RODX;
    axle.add(m);
  }
  const push = new THREE.Group();
  body.add(push);
  const TOPY = DY + 0.2;
  {
    const d = new Batch(push);
    const y0 = DRUM_R + 0.12;
    d.put(brass, turned([[0, 0], [0.018, 0.004], [0.026, 0.016], [0.026, 0.045], [0.014, 0.06], [0, 0.06]], 16), [RODX, y0, 0], [0, 0, 0], { tone: 1.2 });
    d.put(brass, rod(0.0115, TOPY - y0 - 0.04, 10), [RODX, (TOPY + y0) / 2 + 0.02, 0], [0, 0, 0], { tone: 1 });
    d.put(brass, turned([[0, -0.02], [0.018, -0.014], [0.022, 0], [0.018, 0.014], [0, 0.02]], 14), [RODX, TOPY, 0], [0, 0, 0], { tone: 1.3 });
    d.flush();
  }
  for (const y of [1.36, 2.2, DY - 0.04]) {
    b.bar(brass, [RODX - HX + 0.02, 0.03, 0.035], [(RODX + HX) / 2 - 0.01, y, 0], { tone: 0.9 }, { c: 0.006 });
    b.put(brass, turned([[0.013, -0.02], [0.026, -0.02], [0.026, 0.02], [0.013, 0.02]], 16), [RODX, y, 0], [0, 0, 0], { tone: 1 });
  }
  const rocker = new THREE.Group();
  const RZ = -0.31;
  // 立杆的拉丝在他左肩外头；横杆从脚后跟后面过
  const WX = PUP.x - 0.24;
  rocker.position.set(0, TOPY, RZ);
  body.add(rocker);
  {
    const d = new Batch(rocker);
    d.bar(brass, [0.018, 0.024, -RZ * 2 + 0.03], [RODX, 0, 0], { tone: 1.05 }, { c: 0.005 });
    d.put(brass, rod(0.011, RODX - WX, 10), [(RODX + WX) / 2, 0, RZ], [0, 0, X], { tone: 1 });
    d.put(brass, turned([[0, -0.016], [0.015, -0.01], [0.018, 0], [0.015, 0.01], [0, 0.016]], 12), [WX, 0, RZ], [0, 0, 0], { tone: 1.2 });
    d.flush();
  }
  b.bar(brass, [0.03, TOPY - DY + 0.03, 0.04], [RODX - 0.035, (TOPY + DY) / 2 - 0.02, RZ], { tone: 0.9 }, { c: 0.006 });
  const wire = new THREE.Group();
  wire.position.set(WX, TOPY, RZ * 2);
  body.add(wire);
  {
    const d = new Batch(wire);
    const L = SHOULDER.y - (TOPY - DY);
    const lean = PUP.z - RZ * 2;
    d.put(brass, rod(0.0065, Math.hypot(L, lean), 8), [0, L / 2, lean / 2], [Math.atan2(lean, L), 0, 0], { tone: 1.1 });
    d.flush();
  }

  // ---- 绞盘：绳从筒上斜着上去，翻过滑轮，兜住锤顶的小轮
  const spin4 = new THREE.Group();
  spin4.position.set(0, CRANK.y, CRANK.z);
  body.add(spin4);
  {
    const d = new Batch(spin4);
    d.put(iron, rod(0.032, 1.5, 14), [0.14, 0, 0], [0, 0, X]);
    d.put(lac, turned([[0, -0.2], [0.13, -0.2], [0.135, -0.19], [0.13, -0.165], [SPOOL_R - 0.012, -0.155], [SPOOL_R - 0.018, 0], [SPOOL_R - 0.012, 0.155], [0.13, 0.165], [0.135, 0.19], [0.13, 0.2], [0, 0.2]], 26), [0, 0, 0], [0, 0, X], { tone: 1.05, wear: 1.3 });
    d.flush();
    for (let i = 0; i < 7; i++) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(SPOOL_R - 0.004, 0.0145, 6, 24).rotateY(X), cordMat());
      c.position.x = -0.078 + i * 0.026;
      spin4.add(c);
    }
    // 棘轮：一圈斜齿
    const s = new THREE.Shape();
    const N = 14;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, a1 = ((i + 0.92) / N) * Math.PI * 2;
      // 局部 XY → 转到 YZ 面；齿往摇的方向斜
      const p0 = [Math.cos(a) * 0.118, Math.sin(a) * 0.118], p1 = [Math.cos(a1) * 0.155, Math.sin(a1) * 0.155];
      i ? s.lineTo(p0[0], p0[1]) : s.moveTo(p0[0], p0[1]);
      s.lineTo(p1[0], p1[1]);
    }
    s.closePath();
    const rg = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 1 }).translate(0, 0, -0.015);
    // XY → (Y, Z)：绕 Y 转 -90° 再绕 X 转
    rg.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
    const rm = new THREE.Mesh(rg, bronzeMat(1.1));
    rm.position.x = 0.765;
    spin4.add(rm);
  }
  const crank = new THREE.Group();
  crank.position.copy(CRANK);
  body.add(crank);
  {
    const d = new Batch(crank);
    d.put(brass, turned([[0, -0.03], [0.06, -0.03], [0.068, -0.02], [0.068, 0.03], [0.052, 0.045], [0.03, 0.052], [0, 0.055]], 24), [0, 0, 0], [0, 0, -X], { tone: 1 });
    d.bar(brass, [0.034, 0.33, 0.066], [0.008, 0.165, 0], { tone: 1.1 }, { c: 0.01, top: [1, 0.72] });
    d.put(brass, turned([[0, -0.028], [0.036, -0.026], [0.04, 0], [0.036, 0.02], [0, 0.024]], 20), [0.01, 0.31, 0], [0, 0, -X], { tone: 1.15 });
    d.flush();
    // 木把：车出来的一段，中间鼓，两头各一道铜箍
    const grip = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.03], [0.026, 0.03], [0.034, 0.06], [0.043, 0.13], [0.039, 0.2], [0.03, 0.235], [0.018, 0.25], [0, 0.252]].map(([r, y]) => new THREE.Vector2(r, y)), 24), lacquerMat(1.5, true));
    grip.rotation.z = -X;
    grip.position.set(0.01, 0.31, 0);
    crank.add(grip);
    for (const x of [0.052, 0.225]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(x > 0.1 ? 0.034 : 0.033, 0.006, 6, 24).rotateY(X), gold);
      r.position.set(0.01 + x, 0.31, 0);
      crank.add(r);
    }
    crank.userData.grip = grip.material;
  }
  const crankHit = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.3, 22).rotateZ(X), padMat());
  crankHit.position.copy(CRANK).add(new THREE.Vector3(0.12, 0, 0));
  body.add(crankHit);
  // 棘爪：铰在横枨上头，尖搭在齿上
  const claw = new THREE.Group();
  claw.position.set(0.765, CRANK.y + 0.235, CRANK.z - 0.13);
  body.add(claw);
  {
    const d = new Batch(claw);
    d.bar(brass, [0.026, 0.03, 0.165], [0, -0.022, 0.07], { tone: 1.25 }, { c: 0.006, top: [1, 1] }, [0.42, 0, 0]);
    d.put(brass, rod(0.018, 0.12, 12), [-0.03, 0, 0], [0, 0, X], { tone: 1 });
    d.flush();
  }

  // 滑轮：一对铜夹板吊在井口的梁上
  b.bar(lac, [HX * 2 - 0.08, 0.09, 0.09], [0, HEAD - 0.055, PULLEY.z], { tone: 0.85, wear: 1.2 });
  for (const sx of [-1, 1]) b.bar(brass, [0.014, 0.24, 0.07], [sx * 0.036, PULLEY.y + 0.045, PULLEY.z], { tone: 1 }, { c: 0.004 });
  b.put(brass, rod(0.014, 0.12, 10), [0, PULLEY.y, PULLEY.z], [0, 0, X], { tone: 1.2 });
  const sheave = new THREE.Group();
  sheave.position.set(0, PULLEY.y, PULLEY.z);
  body.add(sheave);
  {
    const d = new Batch(sheave);
    d.put(brass, turned([[0, -0.022], [0.112, -0.022], [0.112, -0.015], [0.092, 0], [0.112, 0.015], [0.112, 0.022], [0, 0.022]], 28), [0, 0, 0], [0, 0, X], { tone: 1.05 });
    for (let i = 0; i < 5; i++) d.put(iron, rod(0.014, 0.05, 8), [0, Math.cos(i * 1.2566) * 0.055, Math.sin(i * 1.2566) * 0.055], [0, 0, X]);
    d.flush();
  }

  // ---- 铜锤：覆莲座、鼓腹、两道箍，顶上一只小滑轮兜在绳里
  const weight = new THREE.Group();
  body.add(weight);
  {
    const d = new Batch(weight);
    d.put(brass, turned([[0, 0], [0.19, 0], [0.215, 0.012], [0.222, 0.035], [0.205, 0.05], [0.208, 0.062], [0.226, 0.09], [0.23, 0.13], [0.222, 0.175], [0.2, 0.21], [0.205, 0.218], [0.205, 0.232], [0.17, 0.25], [0.1, 0.27], [0.055, 0.285], [0.05, 0.31], [0, 0.312]], 40), [0, 0, 0], [0, 0, 0], { tone: 1.15, wear: 1.2 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      d.put(brass, turned([[0.002, 0], [0.024, 0.02], [0.02, 0.05], [0, 0.07]], 6, { oval: 1 }), [Math.sin(a) * 0.2, 0.045, Math.cos(a) * 0.2], [0.24, a, 0, 'YXZ'], { tone: 1.35 });
      if (i % 2) d.put(brass, rivet(0.013), [Math.sin(a) * 0.226, 0.14, Math.cos(a) * 0.226], [X, a, 0, 'YXZ'], { tone: 1.5 });
    }
    for (const sx of [-1, 1]) d.bar(brass, [0.012, 0.12, 0.05], [sx * 0.026, 0.355, 0], { tone: 1.1 }, { c: 0.004 });
    d.put(brass, turned([[0, -0.018], [0.05, -0.018], [0.05, -0.012], [0.038, 0], [0.05, 0.012], [0.05, 0.018], [0, 0.018]], 20), [0, 0.375, 0], [0, 0, X], { tone: 1.2 });
    d.flush();
  }
  weight.position.set(0, LO, WZ);
  const weightHit = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.42, 16), padMat());
  weightHit.position.y = 0.2;
  weight.add(weightHit);
  // 井底：两根垫木架着锤，中间空着一道，木手就躺在里头，手指露在外面
  for (const s of [-1, 1]) b.bar(lac, [0.44, 0.098, 0.075], [0, MID + 0.065, WZ + s * 0.2], { tone: 0.9, wear: 1.5 }, { c: 0.012 });
  b.bar(lac, [0.56, 0.014, 0.3], [0.02, MID + 0.022, WZ], { tone: 0.45 }, { c: 0.004 });
  for (const s of [-1, 1]) {
    b.put(brass, rod(0.0165, HEAD - 0.1 - MID, 12), [0, (MID + HEAD - 0.1) / 2, WZ + s * 0.3], [0, 0, 0], { tone: 1.05 });
    b.put(brass, turned([[0.017, 0], [0.04, 0], [0.036, 0.02], [0.022, 0.03], [0.017, 0.03]], 16), [0, MID + 0.016, WZ + s * 0.3], [0, 0, 0], { tone: 1 });
    // 到顶的地方一只铜箍：锤上去，耳朵正好顶住它；没到顶，当中空着一截
    b.put(brass, turned([[0.0165, 0], [0.046, 0], [0.052, 0.012], [0.052, 0.05], [0.044, 0.064], [0.0165, 0.064]], 18), [0, HI + 0.192, WZ + s * 0.3], [0, 0, 0], { tone: 1.7 });
    // 锤上抱着导杆的两只耳
    const ear = new Batch(weight);
    ear.bar(brass, [0.045, 0.05, 0.075], [0, 0.16, s * 0.262], { tone: 1 }, { c: 0.008 });
    ear.put(brass, turned([[0.02, -0.03], [0.034, -0.03], [0.034, 0.03], [0.02, 0.03]], 16), [0, 0.16, s * 0.3], [0, 0, 0], { tone: 1.1 });
    ear.flush();
  }
  weld(weight);
  weight.add(weightHit);
  const hand = buildHand();
  hand.position.copy(HAND_AT4);
  // 横躺着，食指侧过来给人看见
  hand.rotation.set(0, -2.7, 0, 'YXZ');
  hand.position.y += 0.022;
  hand.position.z += 0.075;
  body.add(hand);
  // 绳：两股垂下来，一股翻过滑轮斜着下到绞盘
  const ropes = [0, 1].map(() => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 1, 8), cordMat());
    body.add(m);
    return m;
  });
  {
    const dy = CRANK.y - PULLEY.y, dz = CRANK.z - PULLEY.z, L = Math.hypot(dy, dz);
    // 上侧的公切线
    const n = [dz / L, -dy / L];
    const p1 = new THREE.Vector3(0, PULLEY.y + n[0] * 0.1, PULLEY.z + n[1] * 0.1), p2 = new THREE.Vector3(0, CRANK.y + n[0] * SPOOL_R, CRANK.z + n[1] * SPOOL_R);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, p1.distanceTo(p2), 8), cordMat());
    m.position.copy(p1).add(p2).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
    still.add(m);
    const a1 = Math.atan2(n[1], n[0]);
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.0125, 8, 24, a1 + Math.PI / 2), cordMat());
    // 圆环在 XY，转到 (Z, Y) 面：从后边的切点绕过顶
    arc.geometry.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)));
    arc.position.set(0, PULLEY.y, PULLEY.z);
    still.add(arc);
    b.put(brass, turned([[0, 0], [0.02, 0], [0.024, 0.012], [0.012, 0.03], [0, 0.03]], 12), [0, HEAD - 0.13, WZ - 0.045], [0, 0, 0], { tone: 1 });
  }

  // ---- 台上：斜架着的鼓
  const n = new THREE.Vector3(Math.sin(DRUM_YAW) * Math.cos(TIP_UP), Math.sin(TIP_UP), -Math.cos(DRUM_YAW) * Math.cos(TIP_UP));
  const tipAng = STRUCK + Math.atan2(FIST.y, FIST.z + 0.36);
  const reach = Math.hypot(FIST.y, FIST.z + 0.36);
  const ball = new THREE.Vector3(HANDX, PUP.y + SHOULDER.y + Math.sin(tipAng) * reach, PUP.z + Math.cos(tipAng) * reach);
  const RD = 0.4, HL = 0.2;
  const drumG = new THREE.Group();
  drumG.position.copy(ball).addScaledVector(n, -BALL - HL);
  drumG.rotation.set(TIP_UP, -DRUM_YAW, 0, 'YXZ');
  body.add(drumG);
  const skinM = new THREE.MeshStandardMaterial({ map: skinCanvas4(), color: new THREE.Color(0.82, 0.76, 0.7), roughness: 0.62 });
  useL4Tex(skinM, 'l4_gumian', { bump: 0.006 });
  const skins: THREE.Mesh[] = [];
  {
    const d = new Batch(drumG);
    const prof = (r: number, z: number): [number, number] => [r, z];
    d.put(lac, turned([prof(RD * 0.86, -HL), prof(RD * 0.93, -HL + 0.045), prof(RD * 0.985, -0.08), prof(RD, 0), prof(RD * 0.985, 0.08), prof(RD * 0.93, HL - 0.045), prof(RD * 0.86, HL)], 44), [0, 0, 0], [X, 0, 0], { tone: 1.12 });
    for (const sz of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.CircleGeometry(RD * 0.865, 48), skinM);
      f.position.z = sz * (HL + 0.001);
      if (sz < 0) f.rotation.y = Math.PI;
      drumG.add(f);
      skins.push(f);
      // 皮边翻下来，两排钉
      d.put(brass, turned([[RD * 0.935, HL - 0.062], [RD * 0.958, HL - 0.06], [RD * 0.952, HL - 0.05], [RD * 0.93, HL - 0.046]], 40), [0, 0, 0], [sz * X, 0, 0], { tone: 0.8 });
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        d.put(brass, rivet(0.0165), [Math.cos(a) * RD * 0.895, Math.sin(a) * RD * 0.895, sz * (HL - 0.022)], [0, 0, a - X], { tone: 1.25 });
      }
    }
    // 鼓腰：四只兽面铜环
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.785;
      d.put(brass, turned([[0.05, 0], [0.05, 0.008], [0.036, 0.016], [0.02, 0.03], [0, 0.034]], 18), [Math.cos(a) * RD, Math.sin(a) * RD, 0], [0, 0, a - X], { tone: 1.1 });
      d.put(brass, from(new THREE.TorusGeometry(0.036, 0.0075, 7, 20), 0.05), [Math.cos(a) * (RD + 0.022), Math.sin(a) * (RD + 0.022), 0.016], [0.35, 0, a - X, 'ZXY'], { tone: 1.2 });
    }
    d.flush();
  }
  const drumHit = new THREE.Mesh(new THREE.CylinderGeometry(RD + 0.02, RD + 0.02, HL * 2 + 0.06, 24).rotateX(X), padMat());
  drumG.add(drumHit);
  // 鼓架：两根收分的立柱夹着鼓腰，柱头出云头；底下两只翘头的座，前后斜撑
  {
    const cy = drumG.position.y;
    const rack = new THREE.Group();
    rack.position.set(drumG.position.x, 0, drumG.position.z);
    rack.rotation.y = -DRUM_YAW;
    still.add(rack);
    const f = new Batch(rack);
    for (const sx of [-1, 1]) {
      const x = sx * (RD + 0.065);
      f.bar(lac, [0.055, cy - DY + 0.07, 0.09], [x, (cy + DY + 0.07) / 2, 0], { tone: 0.85, wear: 1.3 }, { top: [0.9, 0.8] });
      f.put(lac, rod(0.036, 0.055, 14), [x, cy + 0.085, 0], [0, 0, X], { tone: 0.9, wear: 1.3 });
      f.put(brass, turned([[0.024, 0], [0.036, 0.01], [0.022, 0.03], [0, 0.034]], 14), [x + sx * 0.026, cy, 0], [0, 0, -sx * X], { tone: 1.1 });
      f.bar(lac, [0.085, 0.05, 0.62], [x, DY + 0.026, 0], { tone: 0.75, wear: 1.3 }, { c: 0.014 });
      for (const s of [-1, 1]) f.bar(lac, [0.034, 0.36, 0.034], [x, DY + 0.17, s * 0.155], { tone: 0.9, wear: 1.2 }, { c: 0.007 }, [-s * 0.62, 0, 0]);
    }
    f.bar(lac, [RD * 2 + 0.12, 0.045, 0.06], [0, DY + 0.05, 0.22], { tone: 0.78 });
    f.flush();
  }

  // ---- 小木偶，脚下一块云头板
  const puppet = buildPuppet(ctx);
  puppet.root.position.copy(PUP);
  puppet.root.scale.x = -1;
  body.add(puppet.root);
  weldPuppet(puppet);
  b.put(brass, turned([[0, 0], [0.235, 0], [0.245, 0.012], [0.235, 0.028], [0, 0.03]], 36), [PUP.x, DY - 0.002, PUP.z], [0, 0, 0], { tone: 0.95 });
  const fistHit = padBox(0.3, 0.3, 0.3, [0, 0, 0], puppet.fist);

  // ---- 牵杆：铰在车架前头，竖着收在前脸上；末端一只铜环，落下来套在指南车车尾的钩上
  const pole = new THREE.Group();
  const PZ = ZF + 0.075, BL = TOW - PZ;
  pole.position.set(0, 0.6, PZ);
  body.add(pole);
  {
    const d = new Batch(pole);
    d.bar(lac, [0.095, 0.078, BL - 0.08], [0, 0, (BL - 0.08) / 2], { tone: 0.95, wear: 1.5 }, { c: 0.014 });
    d.put(brass, rod(0.03, 0.17, 14), [0, 0, 0], [0, 0, X], { tone: 1 });
    for (const [z, w] of [[0.12, 0.05], [BL * 0.5, 0.03], [BL - 0.15, 0.1]] as const) d.bar(brass, [0.11, 0.093, w], [0, 0, z], { tone: 1 }, { c: 0.01 });
    d.put(brass, from(new THREE.TorusGeometry(0.068, 0.021, 10, 26), 0.05), [0, 0, BL - 0.015], [X, 0, 0], { tone: 1.1 });
    d.flush();
  }
  for (const sx of [-1, 1]) b.bar(brass, [0.03, 0.1, 0.09], [sx * 0.068, 0.6, PZ - 0.03], { tone: 0.95 }, { c: 0.008 });
  // 收着的时候卡在前脸的铜卡子里
  for (const sx of [-1, 1]) b.bar(brass, [0.016, 0.05, 0.1], [sx * 0.062, 1.24, ZF + 0.06], { tone: 1.1 }, { c: 0.005 });
  const barHit = padBox(0.42, 0.42, BL + 0.2, [0, 0, BL / 2 + 0.05], pole);
  // 铜环上的一圈光：平时没有，车尾的铜钩转过来时才亮起来
  const ring = glowRing(0.068, 0.021);
  ring.position.set(0, 0, BL - 0.015);
  ring.rotation.x = X;
  pole.add(ring);

  const hit = padBox(1.6, 3.1, 2.1, [0, 1.95, 0], body);
  b.flush();
  weld(spin4);
  weld(still);
  shadowed(body);
  const shade = underShade(2.7, 2.9, 0.62);
  shade.position.y = 0.0068 / CELL;
  body.add(shade);
  const pinionHit = padBox(0.2, 0.2, 0.16, [pinion.position.x, pinion.position.y, pinion.position.z - 0.04], body);
  for (const h of [hit, barHit, crankHit, discHit, pinionHit, tailHit, weightHit, fistHit, drumHit, ...wheelHits]) {
    h.castShadow = h.receiveShadow = false;
    (h.material as THREE.Material).side = THREE.DoubleSide;
  }

  let shake = 0;
  let clock = 0;
  /** 横木进去几成：盘边让开多少就进多少；门开合的那一下，门边也把它挤开 */
  let gate = 0, door = 0;
  const seat = () => {
    const k = Math.max(gate, Math.min(1, Math.max(0, (door - 0.02) / 0.04)) * (1 - Math.min(1, Math.max(0, (door - 0.3) / 0.2))));
    slide.position.x = BOLT * k;
    coil.scale.x = COLLAR - EYE - 0.024 + BOLT * k;
  };
  const setLift = (k: number) => {
    const y = LO + (HI - LO) * k;
    weight.position.y = y;
    const from2 = y + 0.375;
    for (const [i, top] of [[0, HEAD - 0.12], [1, PULLEY.y]] as const) {
      const z = WZ + (i ? 0.045 : -0.045);
      ropes[i].position.set(0, (top + from2) / 2, z);
      ropes[i].scale.y = Math.max(0.01, top - from2);
    }
    const a = k * Math.PI * 2 * TURNS;
    crank.rotation.x = spin4.rotation.x = a + 0.5;
    sheave.rotation.x = -a * 0.85;
  };
  const setBar = (k: number) => {
    pole.rotation.x = -1.42 + 1.467 * k;
  };
  const setRoll = (s: number) => {
    const a = s / DRUM_R;
    wheels[0].rotation.x = wheels[1].rotation.x = axle.rotation.x = a;
    const k = armAt(s);
    puppet.setArm(k);
    push.position.y = lift7(s);
    rocker.rotation.x = Math.atan2(lift7(s), RZ);
    rocker.rotation.x = -Math.atan(lift7(s) / -RZ);
    wire.position.y = TOPY - lift7(s);
    // 开局豁口朝外（站在车旁看得见）；往前往后推，都会转到横木这边（-X）
    const o = discAt(s);
    plate.rotation.z = o;
    pinion.rotation.z = (o * -DISC_R) / PR;
    gate = boltAt(o);
    seat();
  };
  setLift(0);
  setBar(0);
  setRoll(START_S);
  return {
    root, body, wheels, wheelHits, hit,
    setRoll,
    setTail(k) {
      door = k;
      tail.rotation.y = 2.0 * k;
      seat();
    },
    tail, tailHit, discHit, pinionHit, pin,
    crank, crankHit,
    pawl: (k) => (claw.rotation.x = -0.16 * k),
    setLift, weight, weightHit, hand,
    puppet, fistHit, drumHit,
    thump: (v) => (shake = Math.max(shake, v)),
    setBar, barHit,
    ringGlow: (k) => lightRing(ring, k),
    ringAt: (v) => ring.getWorldPosition(v),
    chock: new THREE.Vector3(1.04, 0, 0.23),
    update(dt) {
      if (shake <= 0.001) return;
      clock += dt;
      shake *= Math.exp(-dt * 7);
      const w = Math.sin(clock * 90) * shake * 0.02;
      skins[0].position.z = -(HL + 0.001) + w;
      skins[1].position.z = HL + 0.001 + w;
      if (shake <= 0.001) {
        shake = 0;
        skins[0].position.z = -(HL + 0.001);
        skins[1].position.z = HL + 0.001;
      }
    },
  };
}

/** 小木偶不动的那些并起来，胳膊、拳头各自并 */
function weldPuppet(p: Puppet4): void {
  const arm = p.fist.parent!;
  weld(p.fist, [p.mallet]);
  weld(arm, [p.fist]);
  weld(p.root, [arm]);
}
