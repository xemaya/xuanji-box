import * as THREE from 'three';
import { arcGeometry, horn, Pile } from '../level3/craft3';
import { dryStock } from '../level3/parts3';
import { shadowed, type Mats } from '../mats';
import { patina } from './clay';
import { gapLines } from './hoops2';
import { FINGER_AT, FINGER_HALF, PIN_AT, RING_N, stopArc, TONGUE_AT } from './logic';
import { useL2Tex } from './tex2';
import { BEV, GAP, polar, RAIL_R, RING_H, RING_R, RING_STEP, TRAY_Y, TUBE_L, TUBE_R } from './size2';

/**
 * 极轴上那一盘：承盘、三道缺口环、环上的拨齿和挡条、银销、承盘里的铜舌。只管造型，和「把某个量摆到某个值」。
 * 坐标是极轴架的：+Y 是极轴的北端，角度从 +Z 往 +X 量；环的缺口在自己的 +Z。
 */

export interface RingMats {
  bronze: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  gilt: THREE.MeshStandardMaterial;
  face: THREE.MeshStandardMaterial;
  faceGilt: THREE.MeshStandardMaterial;
  cast: THREE.MeshStandardMaterial;
}

export interface Rings2 {
  /** 三道环 [内, 中, 外]，绕 +Y 转 */
  rings: THREE.Group[];
  /** 好抓的一圈，看不见 */
  pads: THREE.Mesh[];
  /** 内环里头的空档，也算抓着内环（摇得动的时候才开） */
  wide: THREE.Mesh;
  /** 承盘按月光的方位摆正：铜舌要正好对着中环第 TONGUE_AT 格的缺口 */
  seatTray(beta: number): void;
  /** 铜舌露在盘边的那片铜叶 */
  leaf: THREE.Group;
  /** 缺口两侧包金的材质：对准月光的那一道单独亮起冷光 */
  cheeks: THREE.MeshStandardMaterial[];
  /** 内环里侧托玉衡的两只卡口：0 立着，1 翻开（终章玉衡要脱出去） */
  setEars(k: number): void;
  tray: THREE.Group;
  /** 铜舌：0 被中环压着，1 弹起来，扣玉衡的那头松开 */
  setTongue(k: number): void;
  /** 承盘底下玉衡的位置：原点是它插着不动的那一头，+Y 顺着管身朝另一头 */
  berth: THREE.Group;
  /** 银销（在中环上）：原点在销根 */
  pin: THREE.Group;
}

const arc = (profile: [number, number][], a0: number, a1: number, n: number, period = 1.7) => arcGeometry(profile, a0 - Math.PI / 2, a1 - Math.PI / 2, n, period).rotateX(-Math.PI / 2);
/** 方截面，四角削一刀 */
const bar = (r0: number, r1: number, y0: number, y1: number, c = 0.006): [number, number][] => [
  [r0 + c, y0], [r1 - c, y0], [r1, y0 + c], [r1, y1 - c], [r1 - c, y1], [r0 + c, y1], [r0, y1 - c], [r0, y0 + c],
];

/** 缺口半宽折成弧度 */
export const gapHalf = (k: number) => Math.asin(GAP[k] / ((RING_R[k][0] + RING_R[k][1]) / 2));

export function buildRings(mats: Mats, rm: RingMats, axis: THREE.Group): Rings2 {
  const stock = dryStock(mats);
  const trim = rm.gold.clone();
  trim.emissive = new THREE.Color(0xffb44a);
  trim.emissiveIntensity = 0.12;
  const cheeks = RING_R.map(() => {
    const m = trim.clone();
    m.emissiveIntensity = 0.55;
    return m;
  });
  const lacquer = (color: number, emissive: number) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2, emissive, emissiveIntensity: 0.5 });
  /** 拨齿：内环的朱红，中环的石青 */
  const teeth = [lacquer(0xb3261a, 0x7a120a), lacquer(0x1f63a8, 0x0b2f5e)];
  const giltLine = patina(rm.gilt.clone());
  const giltCast = rm.gilt.clone();
  const pit = new THREE.MeshStandardMaterial({ color: 0x0c0705, roughness: 0.95 });
  // 中环压暗：夹在两道亮环中间，三道一眼分得开
  const dark = rm.bronze.clone();
  dark.color.setRGB(0.3, 0.31, 0.33);
  const faceDark = rm.face.clone();
  faceDark.color.setRGB(0.3, 0.32, 0.35);
  faceDark.roughness = 0.62;
  const starMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.5, 1.28, 0.95), metalness: 0.92, roughness: 0.5 });
  useL2Tex(starMat, 'l2_huandai', { bump: 1.2 });
  /** 中环的挡条是乌银的，不和月光抢 */
  const silver = new THREE.MeshStandardMaterial({ color: 0x73706c, metalness: 0.9, roughness: 0.55, roughnessMap: rm.bronze.roughnessMap });
  const grip = (r: number, thick: number) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, thick, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
    return m;
  };

  const rings: THREE.Group[] = [];
  const pads: THREE.Mesh[] = [];
  /** 内环里头那一片空档：手落偏了一点，也算抓着内环 */
  const wide = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.5, 48, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  wide.material.visible = false;
  const ears: THREE.Group[] = [];

  // =====================================================================
  //  内环：空心的一道槽，上头罩着镂空的格子，看得见里头滚着东西
  // =====================================================================
  {
    const g = new THREE.Group();
    const [r0, r1] = RING_R[0];
    const h = RING_H[0];
    const hf = gapHalf(0);
    const full: [number, number] = [hf, Math.PI * 2 - hf];
    const p = new Pile();
    // 两壁、槽底
    p.add(rm.bronze, arc([[r0, -h], [r0 + 0.026, -h], [r0 + 0.026, h - 0.01], [r0, h - 0.01], [r0 - 0.006, h - 0.03], [r0 - 0.006, h * 0.3], [r0 + 0.006, h * 0.18], [r0 + 0.006, -h * 0.18], [r0 - 0.006, -h * 0.3], [r0 - 0.006, -h + 0.02]], ...full, 132));
    p.add(rm.bronze, arc([[r1 - 0.026, -h], [r1, -h], [r1 + 0.006, -h + 0.02], [r1 + 0.006, -h * 0.35], [r1 - 0.008, -h * 0.2], [r1 - 0.008, h * 0.2], [r1 + 0.006, h * 0.35], [r1 + 0.006, h - 0.03], [r1, h - 0.01], [r1 - 0.026, h - 0.01]], ...full, 132));
    const floor = new THREE.MeshStandardMaterial({ color: 0x1a0d07, roughness: 0.92, metalness: 0.1, emissive: 0x2a1206, emissiveIntensity: 0.35 });
    p.add(floor, arc(bar(r0 + 0.02, r1 - 0.02, -h, -h + 0.026, 0.003), 0, Math.PI * 2, 120));
    // 上口两道鎏金的沿，沿上各嵌一圈联珠
    const TOP = h + BEV;
    p.add(giltCast, arc(bar(r0 - 0.008, r0 + 0.042, h - 0.012, TOP, 0.007), ...full, 132));
    p.add(giltCast, arc(bar(r1 - 0.042, r1 + 0.008, h - 0.012, TOP, 0.007), ...full, 132));
    // 格子：一格一根细梁，梁心一枚小菱花
    for (let i = 1; i < RING_N; i++) {
      const a = i * RING_STEP;
      if (Math.abs(a - Math.PI) > Math.PI - hf - 0.03) continue;
      const at = polar((r0 + r1) / 2, a, h - 0.004);
      p.block(giltCast, [0.026, 0.02, r1 - r0 - 0.06], [at.x, at.y, at.z], { rot: [0, a, 0], c: 0.006 });
      p.block(rm.gold, [0.045, 0.022, 0.045], [at.x, at.y + 0.004, at.z], { rot: [0, a + Math.PI / 4, 0], c: 0.008 });
    }
    // 缺口：底下留着槽底，两沿各一道矮唇，珠子滚到这儿停得住
    for (const [a, b] of [[r0 + 0.0, r0 + 0.024], [r1 - 0.024, r1]] as const) p.add(giltCast, arc(bar(a, b, -h, -0.03, 0.006), -hf, hf, 14));
    // 三只叉座：里侧 ±X，夹住璇玑的横环
    for (const s of [-1, 1]) {
      p.block(rm.gold, [0.16, 0.16, 0.12], [s * (r0 - 0.06), 0, 0], { c: 0.02, shape: (v) => (v.y *= 1 - 0.28 * ((r0 - 0.0 - Math.abs(v.x + s * (r0 - 0.06))) / 0.16)) });
      for (const f of [-1, 1]) p.block(rm.gold, [0.13, 0.1, 0.026], [s * (r0 - 0.19), 0, f * 0.05], { c: 0.009 });
      for (const f of [-1, 1]) p.nail(giltCast, 0.017, [s * (r0 - 0.075), 0.078, f * 0.03], 'y');
    }
    p.build(g);
    // 缺口两侧的门框
    const frame = new Pile();
    for (const s of [-1, 1]) {
      const a = s * hf;
      for (const r of [r0 + 0.012, r1 - 0.012]) {
        const v = polar(r, a);
        frame.block(cheeks[0], [0.034, h * 2 + 0.03, 0.044], [v.x, 0, v.z], { rot: [0, a, 0], c: 0.008 });
      }
      const v = polar((r0 + r1) / 2, a);
      frame.block(cheeks[0], [0.036, 0.034, r1 - r0 + 0.03], [v.x, h + 0.002, v.z], { rot: [0, a, 0], c: 0.008 });
    }
    frame.build(g);
    // 卡口：里侧 ±Z 各一只，玉衡两头落进去
    for (const s of [-1, 1]) {
      const e = new THREE.Group();
      // 绕着槽壁的下沿往下翻
      e.position.set(0, -0.09, s * (r0 + 0.004));
      e.rotation.y = s < 0 ? Math.PI : 0;
      const q = new Pile();
      const zz = -0.045; // 往环心
      const R = TUBE_R + 0.03;
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI * (1.0 + i / 14);
        pts.push([Math.cos(a) * R, 0.09 + Math.sin(a) * R, zz]);
      }
      pts.unshift([-R - 0.012, 0.09 + 0.075, zz]);
      pts.push([R + 0.012, 0.09 + 0.075, zz]);
      q.add(rm.gold, horn(pts, () => 0.024, 40, 8, 1.6));
      for (const f of [-1, 1]) q.ball(rm.gold, 0.03, [f * (R + 0.013), 0.09 + 0.085, zz]);
      q.block(rm.gold, [0.09, 0.05, 0.09], [0, -0.012, -0.02], { c: 0.012 });
      q.rod(giltCast, 0.017, 0.15, [0, -0.012, 0.012], 'x', 12);
      q.build(e);
      g.add(e);
      ears.push(e);
    }
    const pad = grip((r0 + r1) / 2, 0.15);
    g.add(pad, wide);
    pads.push(pad);
    axis.add(g);
    rings.push(g);
  }

  // =====================================================================
  //  中环、外环
  // =====================================================================
  for (const k of [1, 2] as const) {
    const g = new THREE.Group();
    axis.add(g);
    const [r0, r1] = RING_R[k];
    const h = RING_H[k];
    const mid = (r0 + r1) / 2;
    const half = gapHalf(k);
    const face = k === 1 ? faceDark : rm.faceGilt;
    const wall = k === 1 ? dark : rm.gilt;
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, -Math.PI / 2 + half, Math.PI * 1.5 - half, false);
    s.absarc(0, 0, r0, Math.PI * 1.5 - half, -Math.PI / 2 + half, true);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: h * 2, bevelEnabled: true, bevelSize: BEV, bevelThickness: BEV, bevelSegments: 2, curveSegments: 120 });
    geo.translate(0, 0, -h);
    // 大面另做：挤出来的大面三角形跨得很开，极坐标贴图一插值就糊成一圈圈木纹。换成规整的环形网格
    geo.groups = geo.groups.filter((q) => q.materialIndex === 1);
    const top = h + BEV;
    const body = shadowed(new THREE.Mesh(geo, [face, wall]));
    const reps = Math.round((Math.PI * 2 * mid) / (4 * (r1 - r0)));
    const cg = new THREE.RingGeometry(r0, r1, 180, 2, -Math.PI / 2 + half, Math.PI * 2 - half * 2);
    const uv = cg.attributes.uv;
    for (let i = 0; i <= 2; i++) for (let j = 0; j <= 180; j++) uv.setXY(i * 181 + j, (j / 180) * reps, i / 2);
    const lid = shadowed(new THREE.Mesh(cg, face));
    lid.castShadow = false;
    lid.position.z = top + 0.001;
    body.add(lid);
    const lines = new THREE.Mesh(gapLines(r0, r1, top + 0.001, -Math.PI / 2 + half, Math.PI * 1.5 - half), k === 2 ? giltLine : rm.cast);
    lines.receiveShadow = true;
    body.add(lines);
    body.rotation.x = -Math.PI / 2;
    g.add(body);
    if (k === 2) {
      // 外壁一圈星宿：星钉连着刻线，从侧面、从南边看都是它
      const span = Math.PI * 2 - half * 2;
      const H = h * 2 - 0.006;
      const R = r1 + BEV + 0.0015;
      const star = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 150, 1, true, half, span), starMat);
      const suv = star.geometry.attributes.uv;
      const n = Math.round((R * span) / (H * 4));
      for (let i = 0; i < suv.count; i++) suv.setX(i, suv.getX(i) * n);
      star.receiveShadow = true;
      g.add(star);
    }
    // 缺口两侧包金
    const gate = new Pile();
    for (const sx of [-1, 1]) {
      const v = polar(mid, sx * (half + 0.008));
      gate.block(cheeks[k], [0.03, h * 2 + 0.05, r1 - r0 + 0.035], [v.x, 0, v.z], { rot: [0, sx * half, 0], c: 0.008 });
    }
    gate.build(g);
    // 挡条：立在环顶的一段弧，两头各一枚金柱
    const [a0, a1] = stopArc((k - 1) as 0 | 1).map((x) => x * RING_STEP);
    const R = RAIL_R[k];
    const p = new Pile();
    p.add(k === 1 ? silver : trim, arc(bar(R - 0.02, R + 0.02, top - 0.004, top + 0.088, 0.007), a0, a1, 72));
    for (const [a, sg] of [[a0, 1], [a1, -1]] as const) {
      const v = polar(R, a + (sg * 0.03) / R, top);
      p.turned(teeth[k - 1], [[0.04, 0], [0.04, 0.018], [0.03, 0.026], [0.03, 0.09], [0.036, 0.098], [0.034, 0.12], [0.018, 0.134], [0, 0.136]], [v.x, v.y, v.z], 'y', 18);
    }
    // 挡条上隔一段一枚铆钉
    for (let i = 1; i < 12; i++) {
      const v = polar(R, a0 + ((a1 - a0) * i) / 12, top + 0.086);
      p.ball(giltCast, 0.012, [v.x, v.y, v.z]);
    }
    if (k === 1) {
      // 银销穿过挡条正中：一只凸台，当中一个眼
      const v = polar(R, PIN_AT * RING_STEP, top + 0.045);
      p.turned(rm.gold, [[0.028, -0.045], [0.066, -0.045], [0.07, -0.036], [0.066, 0.052], [0.056, 0.064], [0.028, 0.064]], [v.x, v.y, v.z], 'y', 26);
    } else {
      // 龙爪扣着的一只座眼，在外沿上
      const v = polar(1.992, SEAT_REL * RING_STEP, top);
      p.hoop(rm.gold, 0.036, 0.013, [v.x, v.y + 0.006, v.z], 'y', 26);
      p.turned(pit, [[0.034, 0], [0.034, 0.004], [0, 0.004]], [v.x, v.y, v.z], 'y', 20);
    }
    p.build(g);
    const pad = grip(mid, 0.085);
    g.add(pad);
    pads.push(pad);
    rings.push(g);
  }

  // ---------- 拨齿：根座坐在自己那道环上，齿探到外面那道环的挡条跟前 ----------
  for (const k of [0, 1] as const) {
    const a = FINGER_AT[k] * RING_STEP;
    const R = RAIL_R[k + 1];
    const top = RING_H[k] + BEV;
    // 中环自己的根座只占外半边：内环的红齿要从它里侧扫过去
    const [s0, s1] = k ? [1.822, RING_R[1][1] - 0.004] : [RING_R[0][0] + 0.03, RING_R[0][1] - 0.01];
    const y = 0.052;
    const p = new Pile();
    const m = teeth[k];
    const put = (size: [number, number, number], r: number, yy: number, c: number) => {
      const v = polar(r, a, yy);
      p.block(m, size, [v.x, v.y, v.z], { rot: [0, a, 0], c });
    };
    put([k ? 0.17 : 0.2, 0.07, s1 - s0], (s0 + s1) / 2, top + 0.034, 0.012);
    put([0.11, 0.062, R - s0 - 0.03], (R + s0 + 0.03) / 2, RING_H[1] + BEV + y + 0.012, 0.012);
    put([2 * FINGER_HALF * RING_STEP * R - 0.02, 0.07, 0.05], R, RING_H[1] + BEV + y, 0.018);
    // 根座上两枚铜钉、当中一道金线
    for (const f of [-1, 1]) {
      const v = polar((s0 + s1) / 2, a + (f * 0.07) / R, top + 0.066);
      p.nail(rm.gold, k ? 0.013 : 0.02, [v.x, v.y, v.z], 'y');
    }
    p.build(rings[k]);
  }

  // =====================================================================
  //  银销
  // =====================================================================
  const pin = new THREE.Group();
  {
    const v = polar(RAIL_R[1], PIN_AT * RING_STEP, RING_H[1] + BEV + 0.11);
    pin.position.copy(v);
    pin.rotation.y = PIN_AT * RING_STEP;
    // 银白的：环上的红是「内环的齿顶中环的珠」，销子也红就混在一起了
    const copper = new THREE.MeshPhysicalMaterial({ color: 0xdfe6ee, metalness: 0.9, roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.2, emissive: 0x5b6b7c, emissiveIntensity: 0.4 });
    const p = new Pile();
    p.rod(copper, 0.026, 0.44, [0, -0.2, 0], 'y', 16);
    p.turned(copper, [[0, 0], [0.046, 0], [0.05, 0.008], [0.05, 0.028], [0.04, 0.036], [0.022, 0.044], [0.022, 0.06], [0, 0.062]], [0, 0, 0], 'y', 22);
    // 销头的眼：小小一只，指头伸不进去；朝外斜着，三环正面看过来就是一只圈，侧面也看得见里头是空的
    p.add(copper, new THREE.TorusGeometry(0.044, 0.0105, 10, 32).rotateX(-1.0).translate(0, 0.094, 0));
    p.build(pin);
    rings[1].add(pin);
  }

  // =====================================================================
  //  承盘、铜舌、玉衡卡着的地方
  // =====================================================================
  const tray = new THREE.Group();
  axis.add(tray);
  const trayMat = rm.bronze.clone();
  trayMat.color.multiplyScalar(0.5);
  trayMat.roughness = 0.82;
  /** 舌口的方位先按整 45° 摆；总装时照月光的方位校正（seatTray），托脚留在原处 */
  const T = Math.PI * 0.75;
  const feet = new THREE.Group();
  const berth = new THREE.Group();
  const rocker = new THREE.Group();
  const leaf = new THREE.Group();
  {
    const p = new Pile();
    const y0 = TRAY_Y - 0.025;
    const y1 = TRAY_Y + 0.025;
    // 盘面分两圈，当中一道槽让铜舌穿上来
    const inR = [1.42, 1.752] as const;
    const outR = [1.862, 2.08] as const;
    const slot = 0.05;
    p.add(trayMat, arc(bar(inR[0], inR[1], y0, y1, 0.006), 0, Math.PI * 2, 120));
    p.add(trayMat, arc(bar(outR[0], outR[1], y0, y1, 0.006), 0, Math.PI * 2, 120));
    p.add(trayMat, arc(bar(inR[1] - 0.004, outR[0] + 0.004, y0 + 0.004, y1 - 0.004, 0.002), slot, Math.PI * 2 - slot, 110));
    // 两道沿；底面三道起线、一圈钉，翻到底下看也不是一块光板
    for (const r of [1.42, 2.08]) p.hoop(rm.bronze, r, 0.02, [0, TRAY_Y + 0.008, 0], 'y', 110, 8);
    for (const r of [1.5, 1.64, 1.98]) p.hoop(rm.bronze, r, 0.009, [0, y0, 0], 'y', 110, 6);
    for (let i = 0; i < 24; i++) {
      const v = polar(1.57, (i + 0.5) * RING_STEP, y0);
      p.nail(rm.gold, 0.02, [v.x, v.y, v.z], 'y', -1);
    }
    // 盘沿下头的八只托脚，四只搭上子午环
    const q = new Pile();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const v = polar(1.86, a, y0 - 0.02);
      q.block(rm.bronze, [0.06, 0.05, 0.42], [v.x, v.y, v.z], { rot: [0, a, 0], c: 0.012 });
      if (i % 2 === 0) continue;
      const w = polar(2.14, a, TRAY_Y);
      q.block(rm.bronze, [0.05, 0.05, 0.24], [w.x, w.y, w.z], { rot: [0, a, 0], c: 0.01 });
    }
    q.build(feet);
    tray.add(feet);
    // 舌口镶一圈金
    for (const s of [-1, 1]) {
      const v = polar(1.807, s * (slot - 0.008), y1);
      p.block(rm.gold, [0.014, 0.016, 0.13], [v.x, v.y, v.z], { c: 0.003 });
    }
    const all = new THREE.Group();
    // 上头的角度是从舌口算起的（盘面的断口在 0），整个转到舌口的方位；托脚不跟
    p.build(all);
    tray.add(all);
  }
  // 舌口的方位：盘面断口在 +Z，转过去
  tray.rotation.y = T;
  {
    // 摇臂：外头一端立着铜舌，里头一端勾着玉衡的腰
    const q = new Pile();
    const piv = new THREE.Vector3(0, TRAY_Y - 0.075, 1.655);
    rocker.position.copy(piv);
    const at = (y: number, r: number): [number, number, number] => [0, y - piv.y, r - piv.z];
    // 舌：扁的，头上磨圆，亮
    q.add(rm.gold, horn([at(TRAY_Y - 0.075, 1.8), at(TRAY_Y - 0.02, 1.806), at(-0.13, 1.806), at(-0.116, 1.806)], (k) => 0.036 * (1 - Math.max(0, (k - 0.72) / 0.28) ** 2 * 0.82), 24, 12, 0.7));
    q.block(rm.gold, [0.05, 0.034, 0.2], at(TRAY_Y - 0.078, 1.72), { c: 0.008 });
    q.add(rm.gold, horn([at(TRAY_Y - 0.078, 1.66), at(TRAY_Y - 0.09, 1.585), at(TRAY_Y - 0.17, 1.56), at(TRAY_Y - 0.235, 1.52), at(TRAY_Y - 0.248, 1.455), at(TRAY_Y - 0.225, 1.4)], (k) => 0.025 - 0.009 * k, 30, 9));
    q.rod(stock.cast, 0.016, 0.17, [0, 0, 0], 'x', 14);
    for (const s of [-1, 1]) q.ball(rm.gold, 0.022, [s * 0.088, 0, 0]);
    q.build(rocker);
    const ears2 = new Pile();
    for (const s of [-1, 1]) ears2.block(rm.bronze, [0.022, 0.1, 0.07], [s * 0.062, TRAY_Y - 0.06, 1.655], { c: 0.008 });
    // 玉衡的插座：一头插着不动
    const bx = -TUBE_L + 0.12;
    const by = TRAY_Y - 0.14;
    ears2.hoop(rm.gold, TUBE_R + 0.026, 0.017, [bx, by, 1.45], 'x', 30);
    ears2.hoop(rm.bronze, TUBE_R + 0.024, 0.012, [bx - 0.05, by, 1.45], 'x', 28);
    ears2.block(rm.bronze, [0.09, 0.06, 0.07], [bx - 0.02, TRAY_Y - 0.045, 1.45], { c: 0.01 });
    ears2.build(tray);
    tray.add(rocker);
    // 铜舌露在盘边的那一头：一片铜叶，镶一粒绿，和底下的玉管一个颜色。舌头弹起来，它跟着翘
    const f = new Pile();
    const green = new THREE.MeshPhysicalMaterial({ color: 0x2f9a6a, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15, emissive: 0x1f8a58, emissiveIntensity: 0.9 });
    f.block(rm.gold, [0.2, 0.026, 0.27], [0, 0, 0.145], { c: 0.009, shape: (v) => (v.x *= 1.25 - 0.9 * Math.max(0, (v.z - 0.145) / 0.135) ** 2) });
    f.turned(rm.gold, [[0, 0], [0.074, 0], [0.074, 0.012], [0.062, 0.022], [0, 0.022]], [0, 0.011, 0.14], 'y', 26);
    f.ball(green, 0.057, [0, 0.032, 0.14], [1, 0.55, 1]);
    f.rod(stock.cast, 0.02, 0.24, [0, -0.012, 0], 'x', 14);
    f.build(leaf);
    leaf.position.set(0, TRAY_Y + 0.035, 2.075);
    tray.add(leaf);
    berth.position.set(-TUBE_L, by, 1.45);
    berth.rotation.z = -Math.PI / 2;
    tray.add(berth);
  }

  return {
    rings,
    pads,
    wide,
    cheeks,
    tray,
    berth,
    pin,
    setEars: (k) => ears.forEach((e) => (e.rotation.x = -1.75 * k)),
    // 舌尖抬起 .13，里头的钩子就往下让开
    setTongue: (k) => {
      rocker.rotation.x = -0.72 * k;
      leaf.rotation.x = -1.05 * k;
    },
    leaf,
    seatTray: (beta) => {
      tray.rotation.y = beta + TONGUE_AT * RING_STEP;
      feet.rotation.y = T - tray.rotation.y;
    },
  };
}

/** 龙爪扣着的座眼，离外环缺口几格（极轴架里正好在 165°） */
export const SEAT_REL = 7.83;
