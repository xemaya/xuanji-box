import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { forge, forgeDone } from '../../engine/forge';
import { box, canvasTex, FONT_SEAL, lathe, shadowed, type Mats } from '../mats';

/**
 * 第五关镜案的陈设和照壁、围屏的装饰：不碰光路，只为远景有书斋的密度（G3 美术评审 r1、r2：远景像展柜里的沙盘）。
 * 都摆在格点之外、或者在光的高度以下；坐标同 station5（东是 −X，南是 +Z，案面高 0）。
 */

function latheUp(points: [number, number][], mat: THREE.Material, seg = 32): THREE.Mesh {
  const m = lathe(points, mat, seg);
  m.rotation.x = -Math.PI / 2;
  return m;
}

/**
 * 案上照常摆着的东西：一摞线装书、一方砚和一锭墨、一张写了几行的纸压着镇纸、笔筒里几支笔、北沿一只小香炉。
 * 返回点得着的两样（纸、书）：关卡给它们各挂一句话（冷玩 2026-12-12：开局点纸、点书全无回应）
 */
export function deskProps(root: THREE.Object3D, mats: Mats, zitanEdge: THREE.Material): { paper: THREE.Object3D; books: THREE.Object3D } {
  // 藏青书衣（调色以后原来那色成了灰蓝，像几块灰盒子：G3 美术评审 r3 复核）
  const cloth = new THREE.MeshStandardMaterial({ color: 0x18244e, roughness: 0.85 });
  const pages = new THREE.MeshStandardMaterial({ color: 0xbfae88, roughness: 0.95 });
  const slipMat = new THREE.MeshStandardMaterial({ color: 0xe9e0c6, roughness: 0.9 });
  const thread = new THREE.MeshStandardMaterial({ color: 0xece4d0, roughness: 0.8 });

  // 线装书三册，摞着，略错开
  const books = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Group();
    const w = 1.3 - i * 0.04;
    const d = 0.92 - i * 0.03;
    // 线装书是软封面：书衣薄、书口露出一圈纸（原来封面厚、圆角，像笔记本：G3 美术评审 r3）
    const blk = box(w - 0.03, 0.1, d - 0.03, pages, 0.004);
    blk.position.y = 0.06;
    b.add(blk);
    for (const y of [0.006, 0.114]) {
      const cv = box(w, 0.007, d, cloth, 0.002);
      cv.position.y = y;
      b.add(cv);
    }
    // 订线从书脊绕到封面上：封面靠脊一侧四道短白线
    for (let k = 0; k < 4; k++) {
      const t = box(0.08, 0.003, 0.012, thread);
      t.position.set(w / 2 - 0.04, 0.119, -d / 2 + 0.12 + (k * (d - 0.24)) / 3);
      b.add(t);
    }
    // 书签：封面左上一条白签
    const slip = box(0.14, 0.004, 0.52, slipMat);
    slip.position.set(-w / 2 + 0.22, 0.122, -0.08);
    b.add(slip);
    // 订线：书脊一侧四道
    for (let k = 0; k < 4; k++) {
      const t = box(0.06, 0.125, 0.012, thread);
      t.position.set(w / 2 - 0.05, 0.06, -d / 2 + 0.12 + (k * (d - 0.24)) / 3);
      b.add(t);
    }
    b.position.set(i * 0.03, i * 0.125, -i * 0.04);
    b.rotation.y = [0, 0.06, -0.05][i];
    books.add(b);
  }
  books.position.set(-3.9, 0, 23.6);
  books.rotation.y = 0.35;
  root.add(shadowed(books));

  // 砚：一方端石，四边起一道砚边，砚堂是一片磨墨的平石，砚头一弯墨池（原来两个圆坑像托盘：G3 美术评审 r3）
  const stone = new THREE.MeshStandardMaterial({ color: 0x3a2e31, roughness: 0.55 });
  const face = new THREE.MeshStandardMaterial({ color: 0x2c2326, roughness: 0.35 });
  const inkPool = new THREE.MeshStandardMaterial({ color: 0x060607, roughness: 0.08 });
  const inkstone = new THREE.Group();
  const slab = box(0.95, 0.16, 1.35, stone, 0.03);
  slab.position.y = 0.08;
  inkstone.add(slab);
  for (const [w, d, x, z] of [
    [0.95, 0.08, 0, 0.635],
    [0.95, 0.08, 0, -0.635],
    [0.08, 1.35, 0.435, 0],
    [0.08, 1.35, -0.435, 0],
  ]) {
    const lip = box(w, 0.035, d, stone, 0.012);
    lip.position.set(x, 0.175, z);
    inkstone.add(lip);
  }
  const hall = box(0.78, 0.012, 0.86, face, 0.004);
  hall.position.set(0, 0.163, 0.17);
  inkstone.add(hall);
  // 墨池：砚头一弯半月
  const well = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.012, 28, 1, false, -Math.PI / 2, Math.PI), inkPool);
  well.scale.set(1, 1, 0.55);
  well.position.set(0, 0.166, -0.33);
  inkstone.add(well);
  const stick = box(0.15, 0.1, 0.62, new THREE.MeshStandardMaterial({ color: 0x141312, roughness: 0.4 }), 0.02);
  stick.position.set(0.68, 0.05, 0.05);
  stick.rotation.y = 0.25;
  inkstone.add(stick);
  const stickGold = box(0.08, 0.004, 0.34, mats.gold);
  stickGold.position.set(0, 0.052, 0);
  stick.add(stickGold);
  inkstone.position.set(2.3, 0, 23.8);
  inkstone.rotation.y = -0.22;
  root.add(shadowed(inkstone));

  // 一张写了几行的纸，压一根紫檀镇纸
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.05), new THREE.MeshStandardMaterial({ map: canvasTex(writing()), roughness: 0.95 }));
  sheet.rotation.x = -Math.PI / 2;
  sheet.rotation.z = 0.12;
  sheet.position.set(-0.6, 0.006, 24.4);
  sheet.receiveShadow = true;
  root.add(sheet);
  const weight = box(0.13, 0.09, 1.2, zitanEdge, 0.03);
  weight.position.set(-0.05, 0.05, 24.33);
  weight.rotation.y = 0.12;
  root.add(shadowed(weight));

  // 香炉：北沿，三足两耳的小铜炉
  const oldBronze = (mats.bronze as THREE.MeshStandardMaterial).clone();
  oldBronze.color.set(0x7f6a42);
  oldBronze.roughness = 0.5;
  const censer = new THREE.Group();
  const bowl = latheUp(
    [
      [0, 0.12],
      [0.24, 0.13],
      [0.36, 0.24],
      [0.38, 0.38],
      [0.33, 0.46],
      [0.35, 0.5],
      [0.3, 0.5],
      [0.29, 0.46],
      [0, 0.46],
    ],
    oldBronze,
  );
  censer.add(bowl);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.18, 8), oldBronze);
    leg.position.set(Math.cos(a) * 0.22, 0.09, Math.sin(a) * 0.22);
    censer.add(leg);
  }
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 6, 14, Math.PI), oldBronze);
    ear.position.set(s * 0.3, 0.5, 0);
    ear.rotation.y = Math.PI / 2;
    censer.add(ear);
  }
  const lid = latheUp(
    [
      [0, 0.5],
      [0.29, 0.5],
      [0.2, 0.6],
      [0.06, 0.66],
      [0.07, 0.72],
      [0, 0.76],
    ],
    oldBronze,
  );
  censer.add(lid);
  censer.position.set(-0.75, 0, 19.3);
  censer.scale.setScalar(1.6);
  root.add(shadowed(censer));
  return { paper: sheet, books };
}

/** 笔筒里的几支笔（笔头朝上） */
export function brushes(root: THREE.Object3D, at: THREE.Vector3, h: number): void {
  const bamboo = new THREE.MeshStandardMaterial({ color: 0xa98a58, roughness: 0.6 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x1b1612, roughness: 0.8 });
  const brass = new THREE.MeshStandardMaterial({ color: 0x8c7448, metalness: 0.8, roughness: 0.45 });
  const g = new THREE.Group();
  for (const [dx, dz, tx, tz, len] of [
    [0.08, 0.05, 0.12, 0.05, 1.9],
    [-0.1, 0.06, -0.16, 0.08, 1.75],
    [0.02, -0.11, 0.03, -0.17, 2.05],
    [-0.04, 0.0, -0.05, -0.02, 1.6],
  ]) {
    const b = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8), bamboo);
    stem.position.y = len / 2;
    b.add(stem);
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.08, 8), brass);
    ferrule.position.y = len + 0.04;
    b.add(ferrule);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 8), hair);
    tip.position.y = len + 0.19;
    b.add(tip);
    b.position.set(dx, h - 1.2, dz);
    b.rotation.set(tz, 0, -tx);
    g.add(b);
  }
  g.position.copy(at);
  root.add(shadowed(g));
}

/** 照壁的装饰：屏帽（云头）、立柱和横枨面上的错金线、屏心上角的角牙、立柱脚下的站牙。zb 局部坐标：正面朝 −x */
export function screenOrnaments(zb: THREE.Object3D, mats: Mats, zitanEdge: THREE.Material, SW: number, SH: number): void {
  const gold = mats.gold;
  // 屏帽：两头如意云头、中间拱起一道
  const W = SW - 0.3;
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0);
  s.lineTo(W / 2, 0);
  s.lineTo(W / 2, 0.16);
  s.bezierCurveTo(W / 2, 0.42, W / 2 - 0.42, 0.44, W / 2 - 0.38, 0.24);
  s.bezierCurveTo(W / 2 - 0.62, 0.3, W / 4, 0.36, 0, 0.52);
  s.bezierCurveTo(-W / 4, 0.36, -W / 2 + 0.62, 0.3, -W / 2 + 0.38, 0.24);
  s.bezierCurveTo(-W / 2 + 0.42, 0.44, -W / 2, 0.42, -W / 2, 0.16);
  s.closePath();
  const crestGeo = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 24 });
  crestGeo.translate(0, 0, -0.08);
  const crest = new THREE.Mesh(crestGeo, zitanEdge);
  crest.rotation.y = Math.PI / 2;
  crest.position.set(0.15, SH + 0.36, 0);
  zb.add(crest);
  // 屏帽面上一道错金线（顺着拱）
  const arc = new THREE.Mesh(new THREE.TorusGeometry(W * 0.62, 0.014, 4, 60, 0.62), gold);
  arc.rotation.y = Math.PI / 2;
  arc.rotation.x = 0;
  arc.position.set(0.04, SH + 0.36 + 0.3 - W * 0.62, 0);
  arc.rotation.z = Math.PI / 2 - 0.31;
  zb.add(arc);
  // 立柱、横枨正面的错金线
  for (const zs of [-1, 1]) {
    const line = box(0.012, SH - 0.5, 0.03, gold);
    line.position.set(0.025, SH / 2 + 0.3, (zs * SW) / 2);
    zb.add(line);
  }
  for (const y of [0.62, SH + 0.24]) {
    const line = box(0.012, 0.03, SW - 0.3, gold);
    line.position.set(0.015, y, 0);
    zb.add(line);
  }
  // 角牙：屏心上面两角的回纹牙子
  const cs = new THREE.Shape();
  cs.moveTo(0, 0);
  cs.lineTo(0.62, 0);
  cs.bezierCurveTo(0.5, -0.1, 0.24, -0.08, 0.18, -0.2);
  cs.bezierCurveTo(0.1, -0.3, 0.06, -0.5, 0, -0.62);
  cs.closePath();
  const cornerGeo = new THREE.ExtrudeGeometry(cs, { depth: 0.06, bevelEnabled: false, curveSegments: 12 });
  for (const zs of [-1, 1]) {
    const c = new THREE.Mesh(cornerGeo, zitanEdge);
    c.rotation.y = zs > 0 ? -Math.PI / 2 : Math.PI / 2;
    c.position.set(0.12, SH + 0.12, zs * (SW / 2 - 0.12));
    zb.add(c);
  }
  // 站牙：立柱脚下前后各一块，弧边
  const ss = new THREE.Shape();
  ss.moveTo(0, 0);
  ss.lineTo(0, 1.0);
  ss.bezierCurveTo(0.12, 0.7, 0.2, 0.36, 0.52, 0.26);
  ss.bezierCurveTo(0.6, 0.2, 0.58, 0.06, 0.56, 0);
  ss.closePath();
  const standGeo = new THREE.ExtrudeGeometry(ss, { depth: 0.1, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 12 });
  standGeo.translate(0, 0, -0.05);
  for (const zs of [-1, 1]) {
    for (const xs of [-1, 1]) {
      const st = new THREE.Mesh(standGeo, zitanEdge);
      st.scale.x = xs;
      st.rotation.y = Math.PI;
      st.position.set(0.15 - xs * 0.12, 0.5, (zs * SW) / 2);
      st.castShadow = true;
      zb.add(st);
    }
  }
}

/** 描金山水：六扇连成一幅。远山淡、近山浓，山脚化进雾里；金粉磨得断断续续 */
const SHANSHUI = `
float ridge(float x, float f, uint s) { return fbm(vec2(x * f, 0.37), vec2(64.0), 6, s); }
void main() {
  vec2 p = vec2(uv.x * 1.32, uv.y);
  float a = 0.0;
  for (int k = 0; k < 6; k++) {
    float t = float(k) / 5.0;
    uint s = uint(k) * 31u + 11u;
    float h = mix(0.74, 0.1, t) + mix(0.3, 0.2, t) * (ridge(p.x, mix(5.0, 3.2, t), s) - 0.5) * 2.0 + 0.05 * (ridge(p.x, 22.0, s + 5u) - 0.5);
    float d = h - p.y;
    if (d < -0.006) continue;
    float streak = fbm(vec2(p.x * 46.0 + d * 14.0, p.y * 9.0), vec2(256.0), 4, s + 9u);
    float line = exp(-d * d / 0.000018) * mix(0.35, 0.95, t);
    float wash = exp(-d * mix(11.0, 6.5, t)) * mix(0.2, 0.52, t) * smoothstep(0.3, 0.68, streak);
    float base = smoothstep(-0.004, 0.002, d);
    a = mix(a, max(line, wash), base);
    // 山头的松：一簇簇点
    float dots = smoothstep(0.62, 0.72, noise(vec2(p.x * 150.0, p.y * 120.0), vec2(1024.0), s + 3u)) * exp(-abs(d - 0.012) * 90.0) * smoothstep(0.5, 0.62, ridge(p.x, 9.0, s + 7u));
    a = max(a, dots * mix(0.3, 0.9, t));
  }
  float rub = smoothstep(0.2, 0.62, fbm(uv * vec2(22.0, 18.0), vec2(22.0, 18.0), 5, 77u)) * (0.75 + 0.25 * noise(uv * vec2(700.0, 540.0), vec2(700.0, 540.0), 5u));
  frag = vec4(vec3(1.0), a * rub);
}`;

/** 照壁后面一架高的黑漆围屏（落地，六扇折着）：挡住远处的墙，远景有个底 */
export function backdrop(root: THREE.Object3D, mats: Mats, zitanEdge: THREE.Material, lacquer: THREE.Material, x: number, z0: number, z1: number): void {
  const n = 6;
  const floor = -8.6;
  const H = 16.4;
  const lw = (z1 - z0) / n;
  const g = new THREE.Group();
  const leaves: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const leaf = new THREE.Group();
    const panel = box(0.12, H - 0.5, lw - 0.16, lacquer, 0.02);
    panel.position.y = H / 2;
    leaf.add(panel);
    for (const zs of [-1, 1]) {
      const stile = box(0.18, H, 0.12, zitanEdge, 0.03);
      stile.position.set(0, H / 2, (zs * (lw - 0.08)) / 2);
      leaf.add(stile);
    }
    for (const y of [0.15, H - 0.15, H * 0.22]) {
      const rail = box(0.18, 0.14, lw - 0.1, zitanEdge, 0.03);
      rail.position.y = y;
      leaf.add(rail);
    }
    // 扇心一圈错金线（朝案那一面）
    const inset = 0.22;
    const y0 = H * 0.22 + 0.3;
    const y1 = H - 0.45;
    for (const [w, h, yy, zz] of [
      [0.03, y1 - y0, (y0 + y1) / 2, -(lw / 2 - inset)],
      [0.03, y1 - y0, (y0 + y1) / 2, lw / 2 - inset],
      [lw - inset * 2, 0.03, y0, 0],
      [lw - inset * 2, 0.03, y1, 0],
    ]) {
      const l = box(0.01, h, w, mats.gold);
      l.position.set(-0.07, yy, zz);
      leaf.add(l);
    }
    // 折着放：一扇朝东偏、一扇朝西偏
    const a = i % 2 === 0 ? 0.14 : -0.14;
    leaf.rotation.y = a;
    leaf.position.set(x + (i % 2 === 0 ? 0 : 0.18), floor, z0 + lw * (i + 0.5));
    g.add(leaf);
    // 朝案那一面的画：一扇取六分之一
    leaf.updateMatrix();
    const w = lw - inset * 2 - 0.12;
    const p = new THREE.PlaneGeometry(w, y1 - y0 - 0.12).rotateY(-Math.PI / 2).translate(-0.067, (y0 + y1) / 2, 0).applyMatrix4(leaf.matrix);
    const uv = p.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + inset / lw + uv.getX(k) * (w / lw)) / n);
    leaves.push(p);
  }
  root.add(shadowed(g, true, true));
  const ink = forge(2048, 1536, SHANSHUI);
  forgeDone();
  if (ink) {
    const map = canvasTex(ink);
    map.anisotropy = 8;
    const paint = new THREE.Mesh(mergeGeometries(leaves)!, new THREE.MeshStandardMaterial({ map, color: 0xe8b768, metalness: 0.25, roughness: 0.55, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    root.add(paint);
  }
}

/** 围屏一扇里的错金细边和扇间立梃。along：屏沿哪个方向伸；face：朝案那一面在 +1 还是 −1 */
export function screenLeaves(g: THREE.Object3D, mats: Mats, zitanEdge: THREE.Material, len: number, h: number, along: 'x' | 'z', face: 1 | -1): void {
  const n = Math.max(1, Math.round(len / 2.4));
  const lw = len / n;
  const at = (u: number, y: number, off: number) => (along === 'x' ? new THREE.Vector3(u, y, off) : new THREE.Vector3(off, y, u));
  const dims = (alongLen: number, hh: number, across: number) => (along === 'x' ? [alongLen, hh, across] : [across, hh, alongLen]) as [number, number, number];
  for (let i = 1; i < n; i++) {
    const u = -len / 2 + i * lw;
    const st = box(...dims(0.1, h, 0.15), zitanEdge, 0.02);
    st.position.copy(at(u, h / 2 + 0.12, 0));
    g.add(st);
  }
  const inset = 0.2;
  const off = face * 0.058;
  for (let i = 0; i < n; i++) {
    const c = -len / 2 + (i + 0.5) * lw;
    const y0 = 0.12 + inset;
    const y1 = 0.12 + h - inset;
    for (const [aw, hh, u, y] of [
      [lw - inset * 2, 0.025, c, y0],
      [lw - inset * 2, 0.025, c, y1],
      [0.025, y1 - y0, c - lw / 2 + inset, (y0 + y1) / 2],
      [0.025, y1 - y0, c + lw / 2 - inset, (y0 + y1) / 2],
    ]) {
      const l = box(...dims(aw, hh, 0.008), mats.gold);
      l.position.copy(at(u, y, off));
      g.add(l);
    }
  }
}

/** 纸上写的几行（行书，淡墨） */
function writing(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 538;
  const g = c.getContext('2d')!;
  // 纸压暗一些：它落在窗格那一汪光里，原来白得发亮
  g.fillStyle = '#8c7a58';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(30,22,16,0.85)';
  g.font = `52px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  const cols = ['迎光视之', '背纹尽透', '于壁分明', '日中'];
  cols.forEach((t, i) => {
    const x = c.width - 120 - i * 120;
    [...t].forEach((ch, k) => g.fillText(ch, x, 60 + k * 100));
  });
  return c;
}
