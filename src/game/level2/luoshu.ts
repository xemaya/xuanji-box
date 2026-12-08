import * as THREE from 'three';
import type { Mats } from '../mats';
import { box, canvasTex, FONT_SEAL, lathe, shadowed } from '../mats';
import { LUOSHU_LINES } from './logic';
import { useL2Tex } from './tex2';

/**
 * 高几一角的九宫盘（照汝阴侯墓太乙九宫占盘的形制：方座、圆天盘）。只管造型和「把某个量摆到某个值」；
 * 谁能动、何时动，在 level2.ts。逻辑（换位、哪条线合十五）在 logic.ts。
 *
 *   紫檀方座，四角铜包角；铜天盘（AI 贴图：云纹外圈、素面心）；
 *   盘心九个浅槽，九块铜牌（AI 贴图：联珠边），牌面真几何的乳丁记数——数要数得准，不交给 AI；
 *   三横三竖两斜八条线，线的两头在槽外各有一道错金短划，合十五就亮，牌面上浮起一道金线；
 *   盘沿四方刻「纵横十五」（H12：不刻北斗、北辰、八方、十二辰）。
 *
 * 局部坐标：+Y 朝上；格子按行数，第 0 行在 -Z（离玩家远的一边），第 0 列在 -X。
 */

/** 格距 */
export const CELL = 0.36;
const TILE = 0.3;
const TILE_H = 0.05;
const DISC_R = 1.1;
const BASE = 2.3;
const BASE_H = 0.26;
const DISC_H = 0.07;
/** 盘面（槽底）的高度 */
export const FACE_Y = BASE_H + DISC_H;

/** 第 i 格的中心（局部），y 是牌放平时的高度 */
export function cellPos(i: number, out = new THREE.Vector3()): THREE.Vector3 {
  const r = Math.floor(i / 3);
  const c = i % 3;
  return out.set((c - 1) * CELL, FACE_Y + TILE_H / 2 - 0.012, (r - 1) * CELL);
}

/** 1–9 的乳丁排法：3×3 小格里取哪几格。一眼数得清，不靠连线 */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
  7: [0, 2, 3, 4, 5, 6, 8],
  8: [0, 1, 2, 3, 5, 6, 7, 8],
  9: [0, 1, 2, 3, 4, 5, 6, 7, 8],
};

export interface LuoshuBoard {
  root: THREE.Group;
  /** tiles[v - 1] 是刻着 v 的那块牌 */
  tiles: THREE.Group[];
  /** 罩住整面盘的点击区（凑近用） */
  zone: THREE.Mesh;
  /** 第 k 条线（LUOSHU_LINES 的下标）亮几分 */
  setLine(k: number, glow: number): void;
  /** 八线俱亮之后：盘沿金口和「纵横十五」四字一起亮起来（解开要一眼看得出，不只是多亮几条线） */
  setSolved(k: number): void;
  /** 盘面转一点（排对之后「咔」地松一下） */
  disc: THREE.Group;
}

export function buildLuoshu(mats: Mats): LuoshuBoard {
  const root = new THREE.Group();

  // ---------- 方座 ----------
  const seat = box(BASE, BASE_H, BASE, mats.woodDark, 0.035);
  seat.position.y = BASE_H / 2;
  root.add(seat);
  // 四面嵌一条浅雕的云纹板
  for (let k = 0; k < 4; k++) {
    const p = box(BASE - 0.36, BASE_H - 0.1, 0.02, mats.carved, 0.006);
    const a = (k * Math.PI) / 2;
    p.position.set(Math.sin(a) * (BASE / 2 + 0.006), BASE_H / 2, Math.cos(a) * (BASE / 2 + 0.006));
    p.rotation.y = a;
    root.add(p);
  }
  // 四角铜包角
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(sx * (BASE / 2 - 0.08), 0, sz * (BASE / 2 - 0.08));
      const a = box(0.2, BASE_H + 0.012, 0.035, mats.bronze, 0.008);
      a.position.set(0, BASE_H / 2, sz * 0.1);
      const b = box(0.035, BASE_H + 0.012, 0.2, mats.bronze, 0.008);
      b.position.set(sx * 0.1, BASE_H / 2, 0);
      const top = box(0.2, 0.014, 0.2, mats.bronze, 0.005);
      top.position.y = BASE_H + 0.004;
      const nail = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), mats.gold);
      nail.position.set(sx * 0.03, BASE_H + 0.012, sz * 0.03);
      g.add(a, b, top, nail);
      root.add(g);
    }

  // ---------- 圆天盘 ----------
  const disc = new THREE.Group();
  disc.position.y = BASE_H;
  root.add(disc);
  const discMat = mats.bronze.clone();
  discMat.roughness = 0.42;
  useL2Tex(discMat, 'l2_jiugong', { bump: 1.4, wrap: THREE.ClampToEdgeWrapping });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(DISC_R, DISC_R + 0.02, DISC_H, 96), discMat);
  plate.position.y = DISC_H / 2;
  disc.add(shadowed(plate));
  // 盘沿一圈金口
  const lipMat = mats.gold.clone();
  lipMat.emissive = new THREE.Color(0xd08a20);
  lipMat.emissiveIntensity = 0;
  const lip = new THREE.Mesh(new THREE.TorusGeometry(DISC_R + 0.005, 0.014, 8, 96), lipMat);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = DISC_H;
  disc.add(lip);
  // 盘心的九宫底：一块下沉的暗铜方板，九个槽口
  const well = box(CELL * 3 + 0.05, 0.02, CELL * 3 + 0.05, mats.bronzeDark, 0.008);
  well.position.y = DISC_H - 0.006;
  disc.add(well);
  for (let i = 0; i < 9; i++) {
    const p = cellPos(i);
    const slot = box(TILE + 0.03, 0.006, TILE + 0.03, mats.iron, 0.004);
    slot.position.set(p.x, DISC_H + 0.004, p.z);
    disc.add(slot);
  }

  // 盘沿铭文「纵横十五」：四方各一字，字头朝外
  let rimMat!: THREE.MeshStandardMaterial;
  {
    const N = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    g.translate(N / 2, N / 2);
    g.fillStyle = g.strokeStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `104px ${FONT_SEAL}`;
    g.lineWidth = 3;
    const U = N / (2 * DISC_R);
    // 从玩家那一面（+Z，画布下方）起，顺时针读：纵、横、十、五
    [...'纵横十五'].forEach((ch, k) => {
      g.save();
      g.rotate((k * Math.PI) / 2);
      g.translate(0, 0.885 * DISC_R * U);
      g.rotate(Math.PI);
      g.strokeText(ch, 0, 0);
      g.fillText(ch, 0, 0);
      g.restore();
    });
    const mat = new THREE.MeshStandardMaterial({ map: canvasTex(c), color: 0xf0c874, metalness: 1, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    mat.emissive = new THREE.Color(0xf2c56c);
    mat.emissiveMap = mat.map;
    mat.emissiveIntensity = 0.25;
    rimMat = mat;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * DISC_R, 2 * DISC_R), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = DISC_H + 0.002;
    m.renderOrder = 2;
    disc.add(m);
  }

  // ---------- 八条线：两头的错金短划 + 亮时浮在牌面上的金线 ----------
  const lineMats: THREE.MeshStandardMaterial[] = [];
  const threads: THREE.MeshBasicMaterial[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  LUOSHU_LINES.forEach((l) => {
    cellPos(l[0], a);
    cellPos(l[2], b);
    const dir = b.clone().sub(a).setY(0).normalize();
    const diag = Math.abs(dir.x) > 0.1 && Math.abs(dir.z) > 0.1;
    // 未亮：暗金（和盘面分得开，但不抢眼）；亮：真金色 + 适度自发光。之前亮了是奶白，和未亮分不清
    const m = mats.gold.clone();
    m.userData.dim = m.color.clone().multiplyScalar(0.42);
    m.userData.lit = m.color.clone();
    m.color.copy(m.userData.dim);
    m.emissive = new THREE.Color(0xd08a20);
    m.emissiveIntensity = 0;
    lineMats.push(m);
    // 槽外两头各一道
    for (const [p, s] of [
      [a, -1],
      [b, 1],
    ] as [THREE.Vector3, number][]) {
      const from = diag ? 0.25 : 0.215;
      const len = diag ? 0.11 : 0.12;
      const bar = box(0.022, 0.01, len, m);
      bar.position.copy(p).addScaledVector(dir, s * (from + len / 2));
      bar.position.y = DISC_H + 0.004;
      bar.rotation.y = Math.atan2(dir.x, dir.z);
      disc.add(bar);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), m);
      dot.scale.y = 0.5;
      dot.position.copy(p).addScaledVector(dir, s * (from + len + 0.03));
      dot.position.y = DISC_H + 0.006;
      disc.add(dot);
    }
    // 金线：只走牌与牌之间的缝和槽外两段，不压牌面（压住了就数不清乳丁）
    const tm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.58, 0.14).multiplyScalar(1.75), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    threads.push(tm);
    const g = new THREE.Group();
    g.visible = false;
    const step = a.distanceTo(b) / 2; // 相邻两格中心的距离
    const hw = (diag ? Math.SQRT2 : 1) * (TILE / 2) + 0.012; // 牌沿（斜线过牌角）
    const ext = (diag ? 0.25 : 0.215) - 0.01; // 到槽外短划
    // 沿线从中心量：-step-ext … +step+ext，去掉三块牌盖住的段
    const cuts: [number, number][] = [
      [-step - ext, -step - hw],
      [-step + hw, -hw],
      [hw, step - hw],
      [step + hw, step + ext],
    ];
    const mid = a.clone().add(b).multiplyScalar(0.5);
    for (const [u0, u1] of cuts) {
      const len = u1 - u0;
      if (len <= 0.005) continue;
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(0.016, len), tm);
      seg.rotation.x = -Math.PI / 2;
      seg.rotation.z = Math.atan2(dir.x, dir.z);
      const u = (u0 + u1) / 2;
      seg.position.set(mid.x + dir.x * u, DISC_H + 0.008, mid.z + dir.z * u);
      seg.renderOrder = 6;
      g.add(seg);
    }
    disc.add(g);
    tm.userData.mesh = g;
  });

  // ---------- 铜牌 ----------
  const tileMat = mats.bronze.clone();
  tileMat.roughness = 0.4;
  // AI 图最外一圈是白底：往里收 3%，不然每块牌一圈白边像 UI 选框
  useL2Tex(tileMat, 'l2_plaque', { bump: 1.2, wrap: THREE.ClampToEdgeWrapping, repeat: [0.94, 0.94], offset: [0.03, 0.03] });
  const sideMat = mats.bronzeDark;
  const pipMat = mats.gold.clone();
  pipMat.roughness = 0.32;
  const tiles: THREE.Group[] = [];
  for (let v = 1; v <= 9; v++) {
    const t = new THREE.Group();
    // 顶面贴联珠边铜牌图，侧面暗铜
    const geo = new THREE.BoxGeometry(TILE, TILE_H, TILE);
    const body = new THREE.Mesh(geo, [sideMat, sideMat, tileMat, sideMat, sideMat, sideMat]);
    t.add(shadowed(body));
    const step = 0.068;
    for (const k of PIPS[v]) {
      const pip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), pipMat);
      pip.position.set(((k % 3) - 1) * step, TILE_H / 2, (Math.floor(k / 3) - 1) * step);
      t.add(shadowed(pip));
      // 乳丁底下一圈浅坑的暗边，压在牌面上读得清
      const ring = lathe(
        [
          [0.024, 0],
          [0.032, 0],
          [0.032, 0.002],
          [0.024, 0.002],
        ],
        sideMat,
        20,
      );
      ring.rotation.x = 0;
      ring.position.copy(pip.position);
      ring.position.y += 0.0005;
      ring.rotateX(-Math.PI / 2);
      t.add(ring);
    }
    t.userData.value = v;
    tiles.push(t);
    disc.add(t);
  }

  // 凑近用的点击区
  const zone = new THREE.Mesh(new THREE.BoxGeometry(BASE, 0.6, BASE), new THREE.MeshBasicMaterial({ visible: false }));
  zone.position.y = 0.3;
  root.add(zone);

  return {
    root,
    tiles,
    zone,
    disc,
    setSolved(k) {
      // 自发光色压深一点：白字底的贴图乘上高亮会发白，要的是金
      rimMat.emissive.setHex(0xf2c56c).lerp(new THREE.Color(0xc07818), k);
      rimMat.emissiveIntensity = 0.25 + 1.3 * k;
      lipMat.emissiveIntensity = 1.4 * k;
    },
    setLine(k, glow) {
      const m = lineMats[k];
      m.color.copy(m.userData.dim as THREE.Color).lerp(m.userData.lit as THREE.Color, glow);
      m.emissiveIntensity = 1.5 * glow;
      threads[k].opacity = glow * 0.85;
      (threads[k].userData.mesh as THREE.Object3D).visible = glow > 0.01;
    },
  };
}

/** 牌放在 disc 局部坐标里的位置（disc 抬在方座上，所以 y 减掉方座高） */
export function tileRest(i: number, out = new THREE.Vector3()): THREE.Vector3 {
  cellPos(i, out);
  out.y -= BASE_H;
  return out;
}
