import * as THREE from 'three';
import { arcGeometry, Pile, place } from '../level3/craft3';
import { canvasTex, variant, type Mats } from '../mats';
import { padBox } from '../repair';
import { BEAT, BEATS, DOOR_AT, DOOR_HALF, HOLE, JADE, PINS, ROWS } from './logic';
import { addBlade, addDing, BLADE_IN, BLADE_L, buildChui, buildDing, buildYe, chip } from './parts6';
import { BLADES, LOW, NOTCH, PIN_R, polar, rowY, WALL_HI, WALL_LO, WALL_R, WHEEL_Y } from './size6';
import { QI_H } from './qi6';
import { envScale, l6Image, softSpecular, toneLacquer } from './tex6';

/**
 * 鼓身：圆案底下那一圈立面，七行金钉，背面一扇小门；底下吊着一只叶轮，和它一根轴、一起转。
 * 整件挂在 spin 里（圆案的案面、铜管也在里头），转的是 spin。
 */

const RAD = Math.PI / 180;

export interface Gu {
  /** 方眼上那颗钉（装上才看得见） */
  ding: THREE.Group;
  /** 方眼的点区 */
  holeHit: THREE.Mesh;
  /** 叶轮上那片叶（装上才看得见）、豁口的点区 */
  ye: THREE.Group;
  notchHit: THREE.Mesh;
  wheel: THREE.Group;
  /** 叶轮歪着（1）、摆平（0）；wob 是擦着炉沿时的一抖 */
  setSag(k: number, wob?: number): void;
  /** 小门开几成 */
  setDoor(k: number): void;
  doorHit: THREE.Mesh;
  /** 门上的铜环 */
  knobHit: THREE.Mesh;
  /** 叶轮豁口两边的断茬 */
  torn: THREE.Group;
  /** 门洞里头（门关着就不画） */
  niche: THREE.Group;
  /** 门里的木槌 */
  chui: THREE.Group;
  /** 鼓身整个立面的点区：按住就推 */
  wallHit: THREE.Mesh;
}

/** 立面上的画：每行钉的一道金线，每一拍一个空钉眼——这面鼓能钉许多曲子，眼下钉的是这一首 */
function rowsCanvas(): { color: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const W = 4096;
  const H = 512;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return c;
  };
  const color = mk();
  const bump = mk();
  const g = color.getContext('2d')!;
  const b = bump.getContext('2d')!;
  b.fillStyle = '#808080';
  b.fillRect(0, 0, W, H);
  const Y = (y: number) => (1 - (y - WALL_LO) / (WALL_HI - WALL_LO)) * H;
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < ROWS; k++) {
    const y = Y(rowY(k));
    for (const d of [-9, 9]) {
      // 错金的细线，年头久了断断续续
      for (let x = 0; x < W; x += 6) {
        g.globalAlpha = 0.34 + 0.4 * rnd();
        g.fillStyle = '#b98d4a';
        g.fillRect(x, y + d - 1, 6, 2);
      }
      b.fillStyle = '#5a5a5a';
      b.fillRect(0, y + d - 1.5, W, 3);
    }
    g.globalAlpha = 1;
    for (let i = 0; i < BEATS; i++) {
      const at = (((PINS.find((p) => p.row === k)!.at + i * BEAT) % 360) + 360) % 360;
      // 柱面贴图的 u：从正北（背面）起，往东数
      const x = (at / 360) * W;
      g.fillStyle = 'rgba(8,4,3,0.92)';
      g.fillRect(x - 5, y - 5.5, 10, 11);
      g.fillStyle = 'rgba(190,140,80,0.35)';
      g.fillRect(x - 6, y + 5, 12, 1.5);
      b.fillStyle = '#101010';
      b.fillRect(x - 5, y - 5.5, 10, 11);
    }
  }
  return { color, bump };
}

/** 一圈柱面的一段：方位角 d0…d1（度），u 从 0 到 1 对着整圈 */
function shell(r: number, y0: number, y1: number, d0: number, d1: number, whole = true, inward = false): THREE.BufferGeometry {
  const n = Math.max(2, Math.ceil((d1 - d0) / 4));
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const d = d0 + ((d1 - d0) * i) / n;
    const v = polar(d, 1);
    for (const [j, y] of [y0, y1].entries()) {
      pos.push(v.x * r, y, v.z * r);
      nor.push(inward ? -v.x : v.x, 0, inward ? -v.z : v.z);
      uv.push(whole ? d / 360 : (d * RAD * r) / 2.6, whole ? (y - WALL_LO) / (WALL_HI - WALL_LO) : y / 2.6);
      if (i < n && j === 0) {
        const a = i * 2;
        // 方位角增大是逆时针（从上往下看），朝外的面这样绕
        if (inward) idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** 钉在鼓身上：脚朝里，头朝外 */
const pinAt = (deg: number, y: number): THREE.Matrix4 => {
  const out = polar(deg, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
  return new THREE.Matrix4().compose(polar(deg, PIN_R - 0.07, y), q, new THREE.Vector3(1, 1, 1));
};

/** 撕豁了的一道叶边：里头一条直的，外头参差不齐。side 是豁口在它的哪一边 */
function tornEdge(side: number): THREE.BufferGeometry {
  const n = 22;
  // 叶子自己的 +x 朝方位角小的那边
  const sx = -side;
  const pos: number[] = [];
  const idx: number[] = [];
  let seed = side > 0 ? 7 : 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i <= n; i++) {
    const v = 0.12 + (0.86 * i) / n;
    const w = 0.2 + 0.41 * v ** 0.85;
    const y = 0.1 + v * (BLADE_L - 0.1) - 0.13 * v;
    const out = i % 2 ? 0.02 + 0.03 * rnd() : 0.05 + 0.075 * rnd();
    pos.push(sx * (w - 0.075), y, 0.034, sx * (w + out), y + 0.03 * (rnd() - 0.5), 0.012 + 0.03 * (rnd() - 0.5));
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 2, i * 2 + 3, i * 2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 === 0 ? [pos[i] * 0.5, pos[i + 1] * 0.5] : [])), 2));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

export function buildGu(mats: Mats, spin: THREE.Group, wood: THREE.MeshPhysicalMaterial, dark: THREE.MeshPhysicalMaterial): Gu {
  // =====================================================================
  //  立面：留出小门那一块
  // =====================================================================
  const [dl, dr] = [DOOR_AT - DOOR_HALF, DOOR_AT + DOOR_HALF];
  const [d0, d1] = [WALL_LO + 0.2, WALL_HI - 0.18];
  // 黑漆底、朱绘的鸟和云（贴图 l6_gushen，绕一圈三遍；到之前是素黑漆）。金线和方眼另叠一层
  const lacquer = new THREE.MeshPhysicalMaterial({ color: 0x2a1712, roughness: 0.46, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.32 });
  void l6Image('l6_gushen').then((img) => {
    if (!img) return;
    const t = canvasTex(toneLacquer(img));
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.x = 3;
    t.anisotropy = 8;
    lacquer.map = t;
    lacquer.color.set(0xffffff);
    lacquer.needsUpdate = true;
  });
  const wall = new THREE.Mesh(shell(WALL_R, WALL_LO, WALL_HI, dr, dl + 360), lacquer);
  wall.castShadow = wall.receiveShadow = true;
  envScale(wall, 0.62);
  spin.add(wall);
  const c = rowsCanvas();
  const map = canvasTex(c.color);
  const bump = canvasTex(c.bump);
  bump.colorSpace = THREE.NoColorSpace;
  for (const t of [map, bump]) {
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  const rows = new THREE.Mesh(
    shell(WALL_R + 0.004, WALL_LO, WALL_HI, dr, dl + 360),
    new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 3, metalness: 0.75, roughness: 0.42, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  rows.receiveShadow = true;
  rows.renderOrder = 1;
  spin.add(rows);
  const p = new Pile();
  // 门上门下两条、门框、上下两道铜箍、鼓身的里壁和底沿
  p.add(wood, shell(WALL_R, WALL_LO, d0, dl, dr, false));
  p.add(wood, shell(WALL_R, d1, WALL_HI, dl, dr, false));
  p.add(dark, shell(WALL_R - 0.12, WALL_LO, WALL_HI, 0, 360, false, true));
  {
    const ringY = (y: number, r0: number, r1: number, h: number, m: THREE.Material) =>
      p.turned(m, [[r0, -h / 2], [r1 - 0.02, -h / 2], [r1, -h / 2 + 0.02], [r1, h / 2 - 0.02], [r1 - 0.02, h / 2], [r0, h / 2], [r0, -h / 2]], [0, y, 0], 'y', 96);
    ringY(WALL_LO, WALL_R - 0.16, WALL_R + 0.07, 0.14, mats.bronzeDark);
    ringY(WALL_HI + 0.0, WALL_R - 0.1, WALL_R + 0.06, 0.1, mats.bronzeDark);
    for (const y of [WALL_LO + 0.09, WALL_HI - 0.07]) p.hoop(mats.gold, WALL_R + 0.03, 0.016, [0, y, 0], 'y', 96, 6);
    // 案沿上下两道细金线
    for (const y of [QI_H - 0.075, QI_H - 0.255]) p.hoop(mats.gold, 3.6, 0.011, [0, y, 0], 'y', 96, 5);
    for (let i = 0; i < 24; i++) {
      const at = polar(i * 15 + 7, WALL_R + 0.07, WALL_LO);
      p.add(mats.gold, new THREE.SphereGeometry(0.036, 8, 6), place([at.x, at.y, at.z]));
    }
  }
  // 门框
  for (const d of [dl, dr]) {
    const at = polar(d, WALL_R + 0.012, (d0 + d1) / 2);
    p.add(mats.bronze, chip(0.07, d1 - d0 + 0.1, 0.07), place([at.x, at.y, at.z], [0, (d + 180) * RAD, 0]));
  }
  for (const y of [d0, d1]) p.add(mats.bronze, arcGeometry([[WALL_R - 0.03, -0.035], [WALL_R + 0.045, -0.035], [WALL_R + 0.045, 0.035], [WALL_R - 0.03, 0.035]], (dl + 90) * RAD, (dr + 90) * RAD, 8, 1.7).rotateX(-Math.PI / 2), place([0, y, 0]));

  // =====================================================================
  //  金钉。缺的那一颗单做
  // =====================================================================
  for (const pin of PINS) if (pin.row !== JADE) addDing(p, mats, pinAt(pin.at, rowY(pin.row)));
  // 每行钉露在外头一样：缺的那一处是一只镶了铜边的空方眼
  const holeM = pinAt(HOLE.at, rowY(JADE));
  {
    const at = polar(HOLE.at, WALL_R + 0.012, rowY(JADE));
    const rot: [number, number, number] = [0, (HOLE.at + 180) * RAD, 0];
    const m = place([at.x, at.y, at.z], rot);
    for (const [x, y, w, h] of [[0, 0.075, 0.2, 0.05], [0, -0.075, 0.2, 0.05], [0.075, 0, 0.05, 0.1], [-0.075, 0, 0.05, 0.1]]) p.add(mats.bronze, chip(w, h, 0.05), m.clone().multiply(place([x, y, 0.01])));
    p.add(mats.iron, new THREE.PlaneGeometry(0.11, 0.11), m.clone().multiply(place([0, 0, 0.002])));
  }
  const ding = buildDing(mats, 0.18);
  ding.applyMatrix4(holeM);
  spin.add(ding);
  const holeHit = padBox(0.66, 0.56, 0.5, [0, 0, 0], spin);
  holeHit.position.copy(polar(HOLE.at, WALL_R + 0.12, rowY(JADE)));
  holeHit.rotation.y = (HOLE.at + 180) * RAD;

  // =====================================================================
  //  小门：朝左手边的合页开。里头一格，搁着木槌
  // =====================================================================
  const hinge = new THREE.Group();
  const hingeAt = polar(dr, WALL_R + 0.02);
  hinge.position.copy(hingeAt);
  const hingeOut = polar(dr, 1);
  spin.add(hinge);
  {
    const q = new Pile();
    const back = new THREE.Matrix4().makeTranslation(-hingeAt.x, 0, -hingeAt.z);
    const [a, b] = [dl + 0.7, dr - 0.7];
    q.add(wood, shell(WALL_R + 0.02, d0 + 0.04, d1 - 0.04, a, b, false), back);
    q.add(dark, shell(WALL_R - 0.05, d0 + 0.04, d1 - 0.04, a, b, false, true), back);
    // 门心：一圈金线，四角包铜，当中一只铜环
    const mid = polar(DOOR_AT, WALL_R + 0.03, (d0 + d1) / 2);
    const face = back.clone().multiply(place([mid.x, mid.y, mid.z], [0, (DOOR_AT + 180) * RAD, 0]));
    const [hw, hh] = [WALL_R * Math.sin(DOOR_HALF * RAD) - 0.2, (d1 - d0) / 2 - 0.16];
    for (const sx of [-1, 1]) {
      q.add(mats.gold, chip(0.018, hh * 2, 0.02), face.clone().multiply(place([sx * hw, 0, -0.035])));
      q.add(mats.gold, chip(hw * 2, 0.018, 0.02), face.clone().multiply(place([0, sx * hh, 0.0])));
      for (const sy of [-1, 1]) q.add(mats.bronze, chip(0.2, 0.2, 0.03), face.clone().multiply(place([sx * (hw + 0.06), sy * (hh + 0.05), -0.05])));
      q.add(mats.bronze, new THREE.CylinderGeometry(0.045, 0.045, 0.34, 10), place([0, (d0 + d1) / 2 + sx * 0.42, 0]));
    }
    q.add(mats.bronze, new THREE.CylinderGeometry(0.13, 0.15, 0.05, 20).rotateX(Math.PI / 2), face.clone().multiply(place([-0.28, 0.02, 0.0])));
    q.add(mats.gold, new THREE.TorusGeometry(0.13, 0.024, 8, 24), face.clone().multiply(place([-0.28, -0.1, 0.05], [0.18, 0, 0])));
    q.build(hinge);
  }
  // 门洞里
  const niche = new THREE.Group();
  /** 搁槌的托板：门一开，它往外送一截，槌露到门外头 */
  const tray = new THREE.Group();
  niche.add(tray);
  {
    const mid = polar(DOOR_AT, WALL_R, 0);
    niche.position.set(mid.x, 0, mid.z);
    niche.rotation.y = (DOOR_AT + 180) * RAD;
    const q = new Pile();
    const [w, h, dp] = [WALL_R * Math.sin(DOOR_HALF * RAD) * 2 - 0.04, d1 - d0, 0.62];
    const y = (d0 + d1) / 2;
    q.add(dark, chip(w, 0.05, dp), place([0, d0 + 0.02, -dp / 2 - 0.12]));
    q.add(dark, chip(w, 0.05, dp), place([0, d1 - 0.02, -dp / 2 - 0.12]));
    for (const sx of [-1, 1]) q.add(dark, chip(0.05, h, dp), place([(sx * w) / 2, y, -dp / 2 - 0.12]));
    q.add(dark, chip(w, h, 0.05), place([0, y, -dp - 0.12]));
    q.build(niche);
    // 托板、搁槌的两只小木托
    const s = new Pile();
    s.add(dark, chip(w - 0.14, 0.035, 0.5), place([0, d0 + 0.065, -0.4]));
    s.add(mats.gold, chip(w - 0.14, 0.02, 0.012), place([0, d0 + 0.072, -0.148]));
    for (const x of [-0.32, 0.34]) s.block(dark, [0.09, 0.2, 0.3], [x, d0 + 0.14, -0.42], { c: 0.01 });
    s.build(tray);
    spin.add(niche);
  }
  const chui = buildChui(mats);
  chui.position.set(0.46, d0 + 0.42, -0.42);
  // 槌躺着：柄朝右、头朝左
  chui.rotation.set(0.1, 0, -Math.PI / 2 + 0.05);
  tray.add(chui);
  // 点区往外伸到鼓壁外头：鼓身的点区是一整圈，不伸出来就挡在它前面
  padBox(0.62, 1.35, 1.3, [0, -0.4, 0.55], chui);
  const doorHit = padBox(WALL_R * Math.sin(DOOR_HALF * RAD) * 2, d1 - d0 + 0.1, 0.3, [0, (d0 + d1) / 2, 0.02], spin);
  doorHit.position.set(niche.position.x, (d0 + d1) / 2, niche.position.z);
  doorHit.rotation.y = niche.rotation.y;
  const knobHit = padBox(0.8, 0.85, 0.5, [0, 0, 0], spin);
  knobHit.position.set(-0.28, (d0 + d1) / 2 - 0.08, 0.3).applyEuler(niche.rotation).add(new THREE.Vector3(niche.position.x, 0, niche.position.z));
  knobHit.rotation.y = niche.rotation.y;

  // =====================================================================
  //  底下的叶轮：轴从鼓心垂下来
  // =====================================================================
  const wheel = new THREE.Group();
  wheel.position.y = WHEEL_Y;
  spin.add(wheel);
  /** 第 i 片叶：叶尖朝外，斜着二十八度迎风 */
  const bladeM = (deg: number): THREE.Matrix4 => {
    const out = polar(deg, 1);
    const right = new THREE.Vector3(0, 1, 0).cross(out).normalize();
    const flat = new THREE.Matrix4().makeBasis(right, out, new THREE.Vector3().crossVectors(right, out));
    return flat.multiply(new THREE.Matrix4().makeRotationY(-0.42)).setPosition(polar(deg, BLADE_IN));
  };
  /** 豁口两边的断茬：铜叶装上以后由它的边压住 */
  const torn = new THREE.Group();
  wheel.add(torn);
  {
    const q = new Pile();
    const t = new Pile();
    for (let i = 1; i < BLADES; i++) addBlade(q, mats, bladeM(NOTCH + (i * 360) / BLADES));
    // 轮毂：一只铜盘，边上十二道卡叶子的槽，当中铜轴一直通到鼓底
    q.turned(mats.bronzeDark, [[0, -0.12], [0.34, -0.12], [0.4, -0.08], [0.98, -0.06], [1.08, -0.03], [1.08, 0.05], [1.0, 0.08], [0.5, 0.1], [0.36, 0.16], [0.2, 0.24], [0.16, 0.34], [0.13, 0.9], [0, 0.9]], [0, 0, 0], 'y', 48);
    q.hoop(mats.gold, 1.085, 0.022, [0, 0.01, 0], 'y', 60, 6);
    q.hoop(mats.gold, 0.42, 0.016, [0, 0.115, 0], 'y', 36, 6);
    for (let i = 0; i < BLADES; i++) {
      const at = polar(NOTCH + (i * 360) / BLADES, 1.0, 0.06);
      q.add(mats.bronze, chip(0.36, 0.09, 0.2), place([at.x, at.y, at.z], [0, (NOTCH + (i * 360) / BLADES + 180) * RAD, 0]));
    }
    // 缺的那一片是硬扯掉的：两边叶子的边撕豁了，轮毂上那道槽空着，断茬都露着新铜
    const fresh = variant(mats.bronze, { color: new THREE.Color(1.9, 0.82, 0.4), roughness: 0.34 });
    fresh.emissive = new THREE.Color(0x8a3210);
    fresh.emissiveIntensity = 0.55;
    softSpecular(fresh, 1.2);
    for (const side of [-1, 1]) t.add(fresh, tornEdge(side), bladeM(NOTCH + (side * 360) / BLADES));
    {
      const m = bladeM(NOTCH);
      t.add(fresh, chip(0.34, 0.3, 0.05), m.clone().multiply(place([0, 0.06, 0])));
      for (const x of [-0.075, 0.075]) t.add(mats.iron, new THREE.CircleGeometry(0.03, 10), m.clone().multiply(place([x, 0.06, 0.027])));
    }
    // 叶轮外沿三道细箍不做：少一片就要看得见一个豁口
    q.build(wheel);
    t.build(torn);
  }
  const ye = buildYe(mats);
  ye.applyMatrix4(bladeM(NOTCH));
  wheel.add(ye);
  const notchHit = padBox(1.7, 0.95, 2.3, [0, 0, 0], wheel);
  notchHit.position.copy(polar(NOTCH, 2.1));
  notchHit.rotation.y = (NOTCH + 180) * RAD;

  // 鼓身的四根撑：从立面伸到轴上，底下看得见
  for (let i = 0; i < 4; i++) {
    const d = i * 90 + 45;
    const m = new THREE.Matrix4().makeRotationY((d + 90) * RAD);
    p.add(dark, chip(WALL_R - 0.1, 0.16, 0.2), m.clone().multiply(place([(WALL_R - 0.1) / 2, WALL_LO + 0.16, 0])));
  }
  p.build(spin);

  const wallHit = new THREE.Mesh(new THREE.CylinderGeometry(WALL_R + 0.12, WALL_R + 0.12, WALL_HI - WALL_LO + 0.2, 40), (holeHit.material as THREE.Material));
  wallHit.position.y = (WALL_HI + WALL_LO) / 2;
  spin.add(wallHit);

  return {
    ding,
    holeHit,
    ye,
    notchHit,
    wheel,
    doorHit,
    knobHit,
    torn,
    niche,
    chui,
    wallHit,
    setSag(k, wob = 0) {
      // 少了一片，轮子往一边沉，沉下去的那几片正压着炉沿
      const d = (LOW + 180) * RAD;
      const a = 0.122 * k + wob;
      // 绕水平轴转：让豁口那一头往上
      wheel.quaternion.setFromAxisAngle(new THREE.Vector3(Math.cos(d), 0, -Math.sin(d)), a);
    },
    setDoor(k) {
      // 开到底翻到旁边去，不挡里头；合页带着门往外让一点，门板不碰旁边那颗钉。搁槌的托板跟着送出来一截
      hinge.rotation.y = 2.68 * k;
      hinge.position.copy(hingeAt).addScaledVector(hingeOut, 0.13 * k);
      tray.position.z = 0.5 * k;
    },
  };
}
