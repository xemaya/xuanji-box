import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box, canvasTex, hitMat } from '../mats';
import { PU, TUBE_H } from './logic';
import { envScale } from './tex6';

/**
 * 谱架（2026-12-22）：架脚右边一座黑漆立屏，屏上六道竖槽，长短就是要找的六根管；底座是一只抽屉，槽填满了自己弹开。
 * 钟一响，灰从槽底升到那根管的高度：一样高变成金色留下；高了冒出槽头、矮了够不着，散掉。
 *
 * 本地原点在底座地面中心，屏面朝 +Z。
 */
export const PU_W = 3.7;
const BASE_H = 1.15;
const BASE_D = 2.0;
/** 屏面往后仰一点，朝着镜头 */
const LEAN = 0.2;
const SLOT_X = (k: number) => -1.3 + k * 0.52;
const SLOT_Y0 = 0.42;
const SLOT_W = 0.24;
const PANEL_H = 3.15;

export interface Pu {
  root: THREE.Group;
  /** 抽屉里放磬的地方 */
  tray: THREE.Group;
  zones: { panel: THREE.Mesh; drawer: THREE.Mesh };
  lacquer: THREE.MeshStandardMaterial;
  /** 灰在第 k 道槽里升到第 lu 根管的高度；正好就留下变金，不然顿一下散掉。灰升到头时 resolve */
  rise(k: number, lu: number): Promise<void>;
  /** 眼下要填的是第几道（-1 都不亮） */
  ask(k: number): void;
  /** 直接摆好填了几道（读档） */
  fill(n: number): void;
  /** 六道一齐亮一下 */
  blaze(): void;
  /** 抽屉（0 关 … 1 开） */
  setDrawer(k: number): void;
  /** 后面的关里：金柱不再自己发光，跟着屋里的光暗下去 */
  calm(): void;
  update(dt: number): void;
}

/** 立屏的漆面：黑漆，朱漆细边，六道槽底下一条朱绘的地线，角上四朵小卷云 */
function panelCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.round((1024 * PANEL_H) / (PU_W - 0.3));
  const g = c.getContext('2d')!;
  g.fillStyle = '#120a08';
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 1200; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '64,42,30'},${0.05 + Math.random() * 0.06})`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 2 + Math.random() * 6, 6 + Math.random() * 40);
  }
  g.strokeStyle = '#7a2a18';
  g.lineWidth = 7;
  g.strokeRect(30, 30, c.width - 60, c.height - 60);
  g.lineWidth = 2.5;
  g.strokeRect(48, 48, c.width - 96, c.height - 96);
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    g.save();
    g.translate(sx > 0 ? 84 : c.width - 84, sy > 0 ? 84 : c.height - 84);
    g.scale(sx, sy);
    g.lineWidth = 5;
    g.beginPath();
    for (let t = 0; t <= 1; t += 0.03) {
      const a = Math.PI * 2.4 * t;
      const r = 26 * (1 - t * 0.85);
      const x = 6 + Math.cos(a) * r;
      const y = 6 + Math.sin(a) * r;
      if (t === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.moveTo(32, 6);
    g.quadraticCurveTo(70, -8, 92, 10);
    g.moveTo(6, 32);
    g.quadraticCurveTo(-8, 70, 10, 92);
    g.stroke();
    g.restore();
  }
  // 旧漆：朱色一块块淡掉
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(18,10,8,${0.2 + Math.random() * 0.45})`;
    g.beginPath();
    g.arc(Math.random() * c.width, Math.random() * c.height, 3 + Math.random() * 14, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/** 槽里的灰：顺着往上的细纹 */
function ashCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b8aea2';
  g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 900; i++) {
    const v = 120 + Math.random() * 130;
    g.fillStyle = `rgba(${v},${v * 0.96},${v * 0.9},0.4)`;
    g.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 1.5, 2 + Math.random() * 7);
  }
  return c;
}

export function buildPu(ctx: Ctx): Pu {
  const { mats } = ctx;
  const root = new THREE.Group();
  const lac = new THREE.MeshPhysicalMaterial({ color: 0x2a130c, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.22 });
  const bronze = mats.bronze.clone();
  bronze.color = new THREE.Color(1.05, 0.88, 0.62);
  bronze.roughness = Math.min(1, mats.bronze.roughness + 0.08);

  // ---- 底座：一只抽屉的矮柜
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material = lac, r = 0.03) => {
    const b = box(w, h, d, m, r);
    b.position.set(x, y, z);
    root.add(b);
    return b;
  };
  wall(PU_W, 0.12, BASE_D, 0, BASE_H - 0.06, 0);
  wall(PU_W, 0.12, BASE_D, 0, 0.16, 0);
  for (const s of [-1, 1]) {
    wall(0.14, BASE_H - 0.2, BASE_D, s * (PU_W / 2 - 0.07), BASE_H / 2, 0);
    wall(0.34, 0.12, BASE_D + 0.16, s * (PU_W / 2 - 0.2), 0.06, 0, mats.bronzeDark, 0.04);
  }
  wall(PU_W - 0.2, BASE_H - 0.2, 0.1, 0, BASE_H / 2, -BASE_D / 2 + 0.05);

  const drawer = new THREE.Group();
  root.add(drawer);
  const dw = PU_W - 0.34;
  const dh = BASE_H - 0.42;
  {
    const front = box(dw, dh + 0.1, 0.12, lac, 0.03);
    front.position.set(0, BASE_H / 2 + 0.05, BASE_D / 2 - 0.05);
    drawer.add(front);
    const line = new THREE.MeshStandardMaterial({ color: 0x7a2a18, roughness: 0.6 });
    for (const sy of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(dw - 0.26, 0.022), line);
      l.position.set(0, BASE_H / 2 + 0.05 + sy * (dh / 2 - 0.08), BASE_D / 2 + 0.012);
      drawer.add(l);
    }
    // 拉手：一只铜环
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 10), bronze);
    boss.position.set(0, BASE_H / 2 + 0.14, BASE_D / 2 + 0.03);
    const pull = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.026, 10, 28), bronze);
    pull.position.set(0, BASE_H / 2 + 0.02, BASE_D / 2 + 0.07);
    pull.castShadow = boss.castShadow = true;
    drawer.add(boss, pull);
    const felt = new THREE.MeshStandardMaterial({ color: 0x4a1a12, roughness: 0.95 });
    const floor = box(dw - 0.04, 0.06, BASE_D - 0.3, felt);
    floor.position.set(0, 0.3, -0.05);
    drawer.add(floor);
    for (const s of [-1, 1]) {
      const side = box(0.06, dh - 0.1, BASE_D - 0.3, lac);
      side.position.set(s * (dw / 2 - 0.04), 0.3 + (dh - 0.1) / 2, -0.05);
      drawer.add(side);
    }
  }
  const tray = new THREE.Group();
  tray.position.set(0, 0.36, 0.08);
  drawer.add(tray);

  // ---- 立屏
  const panel = new THREE.Group();
  panel.position.set(0, BASE_H, -0.1);
  panel.rotation.x = -LEAN;
  root.add(panel);
  const pw = PU_W - 0.3;
  const faceMat = new THREE.MeshPhysicalMaterial({ map: canvasTex(panelCanvas()), roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const slab = box(pw + 0.02, PANEL_H, 0.16, lac, 0.03);
  slab.position.set(0, PANEL_H / 2, -0.09);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(pw, PANEL_H - 0.02), faceMat);
  face.position.set(0, PANEL_H / 2, 0.002);
  face.receiveShadow = true;
  panel.add(slab, face);
  // 两根边柱、一道顶梁，梁头两只小铜帽
  for (const s of [-1, 1]) {
    const post = box(0.2, PANEL_H + 0.18, 0.26, lac, 0.05);
    post.position.set((s * (pw + 0.16)) / 2, (PANEL_H + 0.18) / 2, -0.06);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 12), bronze);
    cap.position.set(post.position.x, PANEL_H + 0.3, -0.06);
    cap.castShadow = true;
    panel.add(post, cap);
  }
  const lintel = box(pw + 0.1, 0.16, 0.22, lac, 0.04);
  lintel.position.set(0, PANEL_H + 0.06, -0.06);
  panel.add(lintel);

  // 六道槽：暗的凹槽、铜的唇
  const pit = new THREE.MeshStandardMaterial({ color: 0x070403, roughness: 1 });
  const ashTex = canvasTex(ashCanvas());
  const slots = PU.map((lu, k) => {
    const h = TUBE_H[lu];
    const g = new THREE.Group();
    g.position.set(SLOT_X(k), SLOT_Y0, 0);
    panel.add(g);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(SLOT_W, h), pit);
    hole.position.set(0, h / 2, 0.008);
    g.add(hole);
    const lipMat = bronze.clone();
    for (const [w, l, x, y] of [
      [0.04, h + 0.08, -SLOT_W / 2 - 0.02, h / 2],
      [0.04, h + 0.08, SLOT_W / 2 + 0.02, h / 2],
      [SLOT_W + 0.08, 0.04, 0, -0.02],
      [SLOT_W + 0.08, 0.05, 0, h + 0.025],
    ]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.07), lipMat);
      lip.position.set(x, y, 0.03);
      lip.castShadow = true;
      g.add(lip);
    }
    // 灰柱：半圆柱，从槽底往上长
    const mat = new THREE.MeshStandardMaterial({ map: ashTex, color: 0xcfc5b8, roughness: 1, emissive: 0xffa040, emissiveIntensity: 0 });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(SLOT_W / 2 - 0.015, SLOT_W / 2 - 0.015, 1, 16, 1, false, -Math.PI / 2, Math.PI).translate(0, 0.5, 0), mat);
    col.position.z = 0.012;
    col.scale.set(1, 1e-3, 0.7);
    col.visible = false;
    g.add(col);
    // 眼下要填的那道：槽后面一层暖光，慢慢一明一暗
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(SLOT_W + 0.5, h + 0.5),
      new THREE.MeshBasicMaterial({ map: softTex(), color: 0xffa650, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    glow.position.set(0, h / 2, 0.01);
    glow.renderOrder = 3;
    glow.visible = false;
    g.add(glow);
    return { g, h, col, mat, lipMat, glow };
  });

  const panelZone = new THREE.Mesh(new THREE.BoxGeometry(pw, PANEL_H, 0.3), hitMat());
  panelZone.position.set(0, PANEL_H / 2, 0);
  panel.add(panelZone);
  const drawerZone = new THREE.Mesh(new THREE.BoxGeometry(dw, BASE_H, BASE_D), hitMat());
  drawerZone.position.set(0, BASE_H / 2 + 0.05, 0.02);
  drawer.add(drawerZone);
  for (const m of [lac, faceMat]) envHalf(root, m, m === lac ? 0.14 : 0.26);

  // ---- 状态
  let asked = -1;
  let clock = 0;
  /** 正在升的那一柱 */
  let run: { k: number; to: number; fit: boolean; t: number; done: (() => void) | null } | null = null;
  const hot = new Array(6).fill(0);
  const GOLD = new THREE.Color(0xffc56a);
  const ASH = new THREE.Color(0xcfc5b8);
  const RED = new THREE.Color(0x8a5a4c);
  const setCol = (k: number, h: number, gold: boolean) => {
    const s = slots[k];
    s.col.visible = h > 0;
    s.col.scale.y = Math.max(1e-3, h);
    s.mat.color.copy(gold ? GOLD : ASH);
    s.mat.emissiveIntensity = gold ? 0.32 : 0;
  };
  const settle = () => {
    if (!run) return;
    const r = run;
    run = null;
    r.done?.();
    setCol(r.k, r.fit ? slots[r.k].h : 0, r.fit);
  };
  const RISE = 0.5;
  const HOLD = 1.5;
  return {
    root,
    tray,
    zones: { panel: panelZone, drawer: drawerZone },
    lacquer: faceMat,
    rise(k, lu) {
      settle();
      return new Promise<void>((done) => {
        run = { k, to: TUBE_H[lu], fit: lu === PU[k], t: 0, done };
        setCol(k, 0.001, false);
      });
    },
    ask(k) {
      asked = k;
    },
    fill(n) {
      run = null;
      for (let k = 0; k < 6; k++) setCol(k, k < n ? slots[k].h : 0, k < n);
    },
    blaze() {
      hot.fill(1);
    },
    setDrawer(k) {
      drawer.position.z = 1.55 * k;
    },
    calm() {
      asked = -1;
      for (const s of slots) s.mat.emissiveIntensity = Math.min(s.mat.emissiveIntensity, 0.03);
    },
    update(dt) {
      clock += dt;
      if (run) {
        const r = run;
        r.t += dt;
        const s = slots[r.k];
        const k = Math.min(1, r.t / RISE);
        s.col.scale.y = Math.max(1e-3, r.to * (1 - (1 - k) ** 3));
        if (k >= 1 && r.done) {
          const f = r.done;
          r.done = null;
          if (r.fit) hot[r.k] = 1;
          f();
        }
        if (k >= 1) {
          if (r.fit) {
            setCol(r.k, s.h, true);
            run = null;
          } else {
            // 停一会儿给人比：冒出槽头或者差一截，然后往下塌
            const w = (r.t - RISE - HOLD) / 0.35;
            s.mat.color.lerpColors(ASH, RED, Math.min(1, (r.t - RISE) / 0.4));
            if (w > 0) s.col.scale.y = Math.max(1e-3, r.to * (1 - Math.min(1, w)));
            if (w >= 1) {
              setCol(r.k, 0, false);
              run = null;
            }
          }
        }
      }
      slots.forEach((s, k) => {
        hot[k] = Math.max(0, hot[k] - dt * 0.6);
        const gm = s.glow.material as THREE.MeshBasicMaterial;
        const want = Math.max(k === asked ? 0.3 + 0.14 * Math.sin(clock * 2.6) : 0, hot[k] * 0.9);
        gm.opacity += (want - gm.opacity) * (1 - Math.exp(-dt * 8));
        s.glow.visible = gm.opacity > 0.01;
      });
    },
  };
}

let soft: THREE.Texture | null = null;
/** 四边虚的一块光 */
function softTex(): THREE.Texture {
  if (soft) return soft;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.filter = 'blur(9px)';
  g.fillStyle = '#fff';
  g.fillRect(18, 18, 28, 92);
  return (soft = canvasTex(c));
}

function envHalf(root: THREE.Object3D, mat: THREE.Material, k: number): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material === mat) envScale(m, k);
  });
}
