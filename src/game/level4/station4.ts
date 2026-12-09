import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, shadowed } from '../mats';
import type { Placed } from './logic';

/**
 * 第四关自己的一处位置：书斋南边、窗下一张矮榻（WORLD「书斋里有什么」）。
 * 车场、台、两辆小车都在榻面上，车的比例：logic.ts 的一格 = CELL 个世界单位。
 *
 * **手性**：WORLD 的约定（-X 东、+Z 南）从上往下看是镜像的——北朝上时东在左。前三关只用到「哪一面」，不碍事；
 * 这一关要分左右（右轮、右折、仙人在辕右），镜像会让车的右轮在玩家眼里成了左轮。所以本关 logic 的东映到世界 +X、
 * 北仍是 -Z（从上往下看不镜像），窗和晨光放在这套方位的东南。见 LOG「决定」2026-12-09 手性一条。
 *
 * logic 坐标 x 向东、y 向北 → 世界 X = ORIGIN.x + x·CELL，Z = ORIGIN.z - y·CELL。
 * 车头角 ang（0 北、顺时针）→ 车根节点的 rotation.y = π - ang（本地 +Z 朝前）；车身模型按「+X 是右」建，在 car4 里镜像一次。
 */
export const CELL = 0.4;
/** logic (0, 0) 落在世界哪里；y 是榻面高 */
export const ORIGIN = new THREE.Vector3(-19.4, -1.6, 16.2);
export const TOP = ORIGIN.y;
/** 小样的石座（须弥座 + 托板）高：榻面在 TOP 下面这么多 */
export const PLINTH_H = 0.62;

export const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(ORIGIN.x + x * CELL, TOP + h, ORIGIN.z - y * CELL);
/** 世界坐标 → logic 坐标（不取整） */
export const toLogic = (v: THREE.Vector3): [number, number] => [(v.x - ORIGIN.x) / CELL, (ORIGIN.z - v.z) / CELL];
export const yawOf = (ang: number) => Math.PI - ang;
export function place(o: THREE.Object3D, p: Placed): void {
  o.position.copy(toWorld(p.x, p.y));
  o.rotation.y = yawOf(p.ang);
}

/** 车场在榻面上占的范围（logic）：车场 x -4–12、y -14–-1，台场 x 0–9、y 0–11 */
const FIELD = { x0: -8, x1: 16, y0: -18, y1: 15 };
/** 榻面比 TOP 低多少（石座 + 托板压在上面） */
const DROP = PLINTH_H + 0.12 - 0.1;

/** 矮榻：黑漆榻面、四足内翻马蹄，榻面边一道细框 */
export function buildCouch(ctx: Ctx): THREE.Group {
  const { mats } = ctx;
  const g = new THREE.Group();
  const a = toWorld(FIELD.x0, FIELD.y0);
  const b = toWorld(FIELD.x1, FIELD.y1);
  const cx = (a.x + b.x) / 2;
  const cz = (a.z + b.z) / 2;
  const W = Math.abs(a.x - b.x);
  const D = Math.abs(a.z - b.z);
  const tex = mats.tex.table.clone();
  tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
  tex.repeat.set(0.7, 1.0);
  tex.needsUpdate = true;
  const topMat = new THREE.MeshPhysicalMaterial({ map: tex, color: new THREE.Color(0.55, 0.42, 0.36), roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  const top = box(W, 0.36, D, topMat, 0.05);
  // 榻面比 TOP 低 0.1：车场石板（厚 0.1）铺在上面，石板面才是 TOP
  top.position.set(cx, TOP - 0.28 - DROP, cz);
  g.add(top);
  const frameMat = mats.woodDark;
  for (const [w, d, x, z] of [
    [W + 0.2, 0.22, cx, cz - D / 2],
    [W + 0.2, 0.22, cx, cz + D / 2],
    [0.22, D, cx - W / 2, cz],
    [0.22, D, cx + W / 2, cz],
  ] as const) {
    const f = box(w, 0.5, d, frameMat, 0.04);
    f.position.set(x, TOP - 0.35 - DROP, z);
    g.add(f);
  }
  // 束腰、牙板
  const apron = box(W - 0.4, 0.7, D - 0.4, frameMat, 0.05);
  apron.position.set(cx, TOP - 0.75 - DROP, cz);
  g.add(apron);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = box(0.55, 6.6 - DROP, 0.55, frameMat, 0.06);
      leg.position.set(cx + sx * (W / 2 - 0.35), TOP - 4.1 - DROP / 2, cz + sz * (D / 2 - 0.35));
      g.add(leg);
      const hoof = box(0.75, 0.3, 0.75, frameMat, 0.08);
      hoof.position.set(cx + sx * (W / 2 - 0.3), TOP - 7.3, cz + sz * (D / 2 - 0.3));
      g.add(hoof);
    }
  return shadowed(g);
}

/** 窗棂的影子图（晨光的灯罩）：方格棂 */
function latticeCookie(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#000';
  // 方格棂：只照一小片，几道粗棂就够（不铺满全场）
  for (let i = 0; i <= 6; i++) {
    g.fillRect(i * 42 - 4, 0, 8, 256);
    g.fillRect(0, i * 42 - 4, 256, 8);
  }
  g.filter = 'blur(3px)';
  g.drawImage(c, 0, 0);
  g.filter = 'none';
  // 光斑边缘柔开
  const r = g.createRadialGradient(128, 128, 50, 128, 128, 128);
  r.addColorStop(0, 'rgba(0,0,0,0)');
  r.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  return canvasTex(c);
}

/** 窗棂纸面：发白的晨光，方格棂 */
function windowPaper(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 384);
  gr.addColorStop(0, '#f4e3c4');
  gr.addColorStop(1, '#d6b38a');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 384);
  g.fillStyle = '#1a100a';
  for (let i = 0; i <= 8; i++) g.fillRect(i * 32 - 3, 0, 6, 384);
  for (let i = 0; i <= 12; i++) g.fillRect(0, i * 32 - 3, 256, 6);
  g.fillRect(0, 0, 256, 14);
  g.fillRect(0, 370, 256, 14);
  g.fillRect(0, 0, 14, 384);
  g.fillRect(242, 0, 14, 384);
  return canvasTex(c);
}

export interface Station4 {
  couch: THREE.Group;
  /** 晨光（窗棂透进来、低、东南） */
  sun: THREE.SpotLight;
  /** 冷一点的补光：清晨的天光 */
  sky: THREE.DirectionalLight;
  windowPane: THREE.Mesh;
  /** 0 = 灯都关（前三关里），1 = 第四关的清晨 */
  setDawn(k: number): void;
  /** 光斑落在哪、多大（世界坐标、半径） */
  aim(p: THREE.Vector3, r: number): void;
}

/** 窗在榻的东南方（这一关的方位：东是 +X），低 */
const SUN_FROM = new THREE.Vector3(ORIGIN.x + 14, TOP + 12, ORIGIN.z + 9);
const SUN_AT = toWorld(4, -2);

export function buildStation4(ctx: Ctx): Station4 {
  const { stage } = ctx;
  const scene = stage.scene;
  const couch = buildCouch(ctx);
  scene.add(couch);

  const sun = new THREE.SpotLight(0xffc896, 0, 0, 0.1, 0.6, 0);
  sun.position.copy(SUN_FROM);
  sun.target.position.copy(SUN_AT);
  sun.map = latticeCookie();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 40;
  scene.add(sun, sun.target);
  const sky = new THREE.DirectionalLight(0x9db4e0, 0);
  sky.position.set(ORIGIN.x + 6, TOP + 12, ORIGIN.z - 10);
  sky.target.position.copy(SUN_AT);
  scene.add(sky, sky.target);

  // 窗：一扇方格棂窗，纸面发白（在榻的东南、墙前）
  const paneMat = new THREE.MeshBasicMaterial({ map: windowPaper(), color: new THREE.Color(0, 0, 0), toneMapped: false, fog: false });
  const windowPane = new THREE.Mesh(new THREE.PlaneGeometry(7, 10.5), paneMat);
  const wp = SUN_FROM.clone().add(new THREE.Vector3(2.5, 0.5, 1.5));
  windowPane.position.copy(wp);
  windowPane.lookAt(SUN_AT.clone().setY(wp.y));
  scene.add(windowPane);

  return {
    couch,
    sun,
    sky,
    windowPane,
    aim(p: THREE.Vector3, r: number) {
      sun.target.position.copy(p);
      sun.angle = Math.atan(r / SUN_FROM.distanceTo(p));
    },
    setDawn(k: number) {
      sun.intensity = 9 * k;
      sky.intensity = 0.06 * k;
      paneMat.color.setScalar(0.85 * k);
      sun.visible = sky.visible = k > 0.01;
    },
  };
}
