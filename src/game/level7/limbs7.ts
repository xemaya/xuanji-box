import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { FigMats } from './figure7';
import { curveOn, lerp, PI, ringOn, shadowed, Shell, type SurfPt, tube, V } from './shell7';

/**
 * 第七关铜人的两臂：披膊、臂、手、扇、籥（2026-12-22 重做，figure7.ts 只管装）。
 * - 披膊是四片活甲，绕肩轴叠着走：贴身那片搭在肩甲上，用两根皮带穿过带扣；贴臂那片跟着臂。抬手时几片收拢，垂手时铺开；
 * - 肩是一颗球嵌在胸甲旁的座圈里，肘是上臂的叉耳夹着前臂的轴头，一根销轴穿过；
 * - 手有五指、三节。右手握扇柄，左手握籥（「左手执籥，右手秉翟」，扇面錾的是翟羽）。第八关左手另有一副摊开的，托镜用。
 * 同一个会动的件里同材质的并成一件（weld），件数比重做前少。漆屏上的银片、金边照这里的网格烘（station7 的 bake），不用另改。
 */

// =====================================================================
//  合批
// =====================================================================

/** 把一堆件并进 into：同材质的一件。甲片的里面（bzIn）并进外面那份材质，顶点色压暗 */
export function weld(src: THREE.Object3D, into: THREE.Object3D, M: FigMats): void {
  interface Bin { p: number[]; n: number[]; uv: number[]; c: number[]; idx: number[] }
  const bins = new Map<THREE.Material, Bin>();
  src.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  src.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const { position: P, normal: N, uv: T, color: C } = g.attributes as Record<string, THREE.BufferAttribute | undefined>;
    nm.getNormalMatrix(mesh.matrixWorld);
    const total = g.index ? g.index.count : P!.count;
    const groups = mats.length > 1 ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const gr of groups) {
      let mat = mats[gr.materialIndex ?? 0];
      const dim = mat === M.bzIn ? 0.45 : 1;
      if (dim < 1) mat = mats[0];
      let b = bins.get(mat);
      if (!b) bins.set(mat, (b = { p: [], n: [], uv: [], c: [], idx: [] }));
      const at = new Map<number, number>();
      for (let k = gr.start; k < gr.start + gr.count; k++) {
        const i = g.index ? g.index.getX(k) : k;
        let j = at.get(i);
        if (j === undefined) {
          j = b.p.length / 3;
          at.set(i, j);
          v.fromBufferAttribute(P!, i).applyMatrix4(mesh.matrixWorld);
          b.p.push(v.x, v.y, v.z);
          v.fromBufferAttribute(N!, i).applyMatrix3(nm).normalize();
          b.n.push(v.x, v.y, v.z);
          b.uv.push(T ? T.getX(i) : 0, T ? T.getY(i) : 0);
          const c = (C ? C.getX(i) : 1) * dim;
          b.c.push(c, c, c);
        }
        b.idx.push(j);
      }
    }
  });
  for (const [mat, b] of bins) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    if ((mat as THREE.MeshStandardMaterial).vertexColors) g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
    g.setIndex(b.idx);
    const m = new THREE.Mesh(g, mat);
    m.userData.preciseBox = true;
    into.add(shadowed(m));
  }
}
const mk = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], p?: THREE.Vector3) => {
  const o = new THREE.Mesh(g, m);
  if (p) o.position.copy(p);
  return o;
};
/** 整件涂一个顶点色：小于一的是凹处，大于一点二的是磨亮的凸处 */
const tint = (g: THREE.BufferGeometry, k: number) => {
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(k), 3));
  return g;
};
const stud = (M: FigMats, at: SurfPt, r: number) => {
  const m = mk(new THREE.SphereGeometry(r, 10, 5, 0, PI * 2, 0, PI / 2), M.gold, at.p);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), at.n);
  m.scale.y = 0.7;
  return m;
};
/** 横着的圆柱（轴朝 x） */
const barX = (r: number, len: number, seg = 24) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(PI / 2);

// =====================================================================
//  扇：十三根骨、一整张折面、一根扇钉
// =====================================================================

export interface Fan {
  root: THREE.Group;
  /** 张开的角度（0 合 … π 全开） */
  set(spread: number): void;
}

/** 翟羽：一褶一根雉尾，羽干居中，羽枝斜出，近梢一只眼。颜色和凹凸同一张 */
function featherMap(): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#17110a';
  g.fillRect(0, 0, W, H);
  // 羽身：比底亮一点
  g.fillStyle = '#33271a';
  g.beginPath();
  g.moveTo(W * 0.5, 10);
  g.bezierCurveTo(W * 1.0, 60, W * 0.98, 300, W * 0.72, H);
  g.lineTo(W * 0.28, H);
  g.bezierCurveTo(W * 0.02, 300, 0, 60, W * 0.5, 10);
  g.fill();
  // 羽枝
  g.lineCap = 'round';
  for (let y = 40; y < H + 60; y += 15) {
    const w = W * 0.45 * Math.min(1, Math.pow(y / 130, 0.6));
    for (const s of [-1, 1]) {
      g.strokeStyle = y % 45 < 15 ? '#c9a060' : '#8d6c3c';
      g.lineWidth = y % 45 < 15 ? 4 : 2.6;
      g.beginPath();
      g.moveTo(W / 2, y);
      g.quadraticCurveTo(W / 2 + s * w * 0.55, y - 16, W / 2 + s * w, y - 46);
      g.stroke();
    }
  }
  // 眼
  const eye = (r: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(W / 2, 128, r * 0.78, r, 0, 0, PI * 2);
    g.fill();
  };
  eye(74, '#17110a');
  eye(66, '#d8ae68');
  eye(54, '#1a130b');
  eye(38, '#c39a58');
  eye(22, '#120c07');
  // 干
  g.strokeStyle = '#e6bd78';
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(W / 2, 200);
  g.lineTo(W / 2, H);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * 折扇：骨从扇钉放出去，两边的大骨宽、厚，黑漆嵌金；扇面从骨长五成半起到梢头，薄铜折成褶，两面、上下沿都有金边包着。
 * 合起来是一束，半开四分之一圆，全开半圆。骨、金线、扇面各是一件，张开时改顶点（重做前一根骨一件，共二十三件）。
 */
export function buildFan(M: FigMats, n = 13, L = 0.95): Fan {
  const root = new THREE.Group();
  const DZ = 0.0085;
  const zOf = (i: number) => (i - (n - 1) / 2) * DZ;
  const ribShape = (w0: number, wm: number, w1: number, len: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(-w0, -0.02);
    sh.bezierCurveTo(-w0 * 0.55, -0.1, -wm, -0.16, -wm, -0.3);
    sh.lineTo(-w1, -len);
    sh.quadraticCurveTo(0, -len - w1 * 0.8, w1, -len);
    sh.lineTo(wm, -0.3);
    sh.bezierCurveTo(wm, -0.16, w0 * 0.55, -0.1, w0, -0.02);
    sh.absarc(0, 0, w0, 0, PI, false);
    return sh;
  };
  const rib = new THREE.ExtrudeGeometry(ribShape(0.026, 0.017, 0.011, L * 0.95), { depth: 0.004, bevelEnabled: true, bevelThickness: 0.0018, bevelSize: 0.0018, bevelSegments: 1, curveSegments: 5 }).translate(0, 0, -0.002);
  const guard = new THREE.ExtrudeGeometry(ribShape(0.038, 0.03, 0.024, L), { depth: 0.011, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.0055);
  /** 跟着某一根骨转的件：i 是第几根 */
  const live = (mat: THREE.Material, list: [THREE.BufferGeometry, number][]) => {
    const p: number[] = [];
    const nn: number[] = [];
    const uv: number[] = [];
    const who: number[] = [];
    for (const [g0, i] of list) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      p.push(...g.attributes.position.array);
      nn.push(...g.attributes.normal.array);
      uv.push(...g.attributes.uv.array);
      for (let k = 0; k < g.attributes.position.count; k++) who.push(i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), L * 1.05);
    const m = new THREE.Mesh(g, mat);
    m.userData.preciseBox = true;
    root.add(m);
    return (spread: number) => {
      const P = g.attributes.position as THREE.BufferAttribute;
      const N = g.attributes.normal as THREE.BufferAttribute;
      for (let k = 0; k < who.length; k++) {
        const a = who[k] < 0 ? 0 : (spread * who[k]) / (n - 1);
        const c = Math.cos(a);
        const s = Math.sin(a);
        const z = who[k] < 0 ? 0 : zOf(who[k]);
        P.setXYZ(k, p[k * 3] * c - p[k * 3 + 1] * s, p[k * 3] * s + p[k * 3 + 1] * c, p[k * 3 + 2] + z);
        N.setXYZ(k, nn[k * 3] * c - nn[k * 3 + 1] * s, nn[k * 3] * s + nn[k * 3 + 1] * c, nn[k * 3 + 2]);
      }
      P.needsUpdate = N.needsUpdate = true;
    };
  };
  const sets: ((spread: number) => void)[] = [];
  sets.push(live(M.trim, Array.from({ length: n - 2 }, (_, i) => [rib, i + 1] as [THREE.BufferGeometry, number])));
  sets.push(live(M.lacquer, [[guard, 0], [guard, n - 1]]));
  // 金的：大骨外面一道嵌线、梢头一朵小如意、扇钉（两头圆帽、垫圈）
  const golds: [THREE.BufferGeometry, number][] = [];
  for (const [i, s] of [[0, -1], [n - 1, 1]] as const) {
    const z = s * 0.0095;
    const line = (pts: [number, number][], r = 0.0036) =>
      golds.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => V(x, y, z)), false, 'centripetal'), pts.length * 5, r, 5), i]);
    line([[0, -0.12], [0, -L + 0.2]]);
    for (const k of [-1, 1]) line([[0, -L + 0.19], [k * 0.012, -L + 0.165], [k * 0.017, -L + 0.12], [k * 0.007, -L + 0.095], [0, -L + 0.12]]);
    line([[0, -L + 0.08], [0, -L + 0.03]]);
    golds.push([new THREE.TorusGeometry(0.03, 0.004, 5, 22).translate(0, 0, z), i]);
  }
  const pin = n * DZ + 0.04;
  golds.push([new THREE.CylinderGeometry(0.015, 0.015, pin, 12).rotateX(PI / 2), -1]);
  for (const s of [-1, 1]) {
    golds.push([new THREE.SphereGeometry(0.026, 14, 6, 0, PI * 2, 0, PI / 2).scale(1, 0.6, 1).rotateX((s * PI) / 2).translate(0, 0, (s * pin) / 2), -1]);
  }
  sets.push(live(M.gold, golds));

  // 扇面：一根骨一道褶。前后两层，上下沿各一道金边（比面高出一线），外沿、里沿封口
  const cols = 2 * (n - 1) + 1;
  // 扇面从骨长五成半起（四成时全开举过头，竖屏 0.6 画幅里右珠只露四成多：骨间下半段要空着，珠从空里露出来）
  const RAD = [0.55 * L, 0.585 * L, 0.915 * L, 0.955 * L];
  const TH = 0.0055;
  /** 每一行：[半径, 前后偏多少, 贴图 v] */
  const rowsOf = (s: number) => [
    [RAD[1], s * TH, 0],
    [RAD[2], s * TH, 1],
  ];
  const rim: [number, number, number][] = [
    // 里沿：前 → 后
    [RAD[1], TH, 0], [RAD[1], TH + 0.003, 0], [RAD[0], TH + 0.003, 0], [RAD[0], -TH - 0.003, 0], [RAD[1], -TH - 0.003, 0], [RAD[1], -TH, 0],
    // 外沿
    [RAD[2], -TH, 0], [RAD[2], -TH - 0.003, 0], [RAD[3], -TH - 0.003, 0], [RAD[3], TH + 0.003, 0], [RAD[2], TH + 0.003, 0], [RAD[2], TH, 0],
  ];
  const rows = [...rowsOf(1), ...rowsOf(-1), ...rim] as [number, number, number][];
  const pos = new Float32Array(cols * rows.length * 3);
  const uvs = new Float32Array(cols * rows.length * 2);
  rows.forEach(([, , v], r) => {
    for (let c = 0; c < cols; c++) {
      uvs[(r * cols + c) * 2] = c / 2;
      uvs[(r * cols + c) * 2 + 1] = v;
    }
  });
  const index: number[] = [];
  const strip = (r: number, flip: boolean) => {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      if (flip) index.push(a, d, b, b, d, e);
      else index.push(a, b, d, b, e, d);
    }
  };
  const leafGeo = new THREE.BufferGeometry();
  strip(0, false);
  strip(2, true);
  leafGeo.addGroup(0, index.length, 0);
  const gs = index.length;
  for (let r = 4; r < 9; r++) strip(r, false);
  for (let r = 10; r < 15; r++) strip(r, false);
  leafGeo.addGroup(gs, index.length - gs, 1);
  leafGeo.setIndex(index);
  leafGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  leafGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  leafGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), L * 1.05);
  M.leaf.map = M.leaf.bumpMap = featherMap();
  const leaf = new THREE.Mesh(leafGeo, [M.leaf, M.gold]);
  leaf.userData.preciseBox = true;
  root.add(leaf);
  const setLeaf = (spread: number) => {
    // 褶深：全开最深，合起来收成一条
    const amp = 0.026 * Math.min(1, spread / 1.2);
    for (let c = 0; c < cols; c++) {
      const t = c / 2;
      const th = (spread * t) / (n - 1);
      const sn = Math.sin(th);
      const cs = Math.cos(th);
      rows.forEach(([R, dz], r) => {
        const q = (r * cols + c) * 3;
        pos[q] = R * sn;
        pos[q + 1] = -R * cs;
        pos[q + 2] = zOf(0) + t * DZ + (c % 2 ? amp * (R / RAD[3]) : 0) + dz * Math.min(1, spread / 0.4 + 0.2);
      });
    }
    leafGeo.attributes.position.needsUpdate = true;
    leafGeo.computeVertexNormals();
  };
  sets.push(setLeaf);
  const set = (spread: number) => sets.forEach((f) => f(spread));
  set(0);
  shadowed(root);
  return { root, set };
}

// =====================================================================
//  手：五指、三节
// =====================================================================

/** 一根指头：节节是竹节样的铜管，节间一粒暗的球，末节圆头 */
function digit(M: FigMats, pts: THREE.Vector3[], r: number[], out: THREE.Object3D): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const d = pts[i + 1].clone().sub(pts[i]);
    const len = d.length();
    const [a, b] = [r[i], r[i + 1]];
    const last = i === pts.length - 2;
    const prof: [number, number, number][] = [
      [a * 0.7, 0.06, 0.4],
      [a * 0.98, 0.14, 1.35],
      [a * 1.02, 0.24, 1.5],
      [lerp(a, b, 0.5) * 0.9, 0.52, 1.05],
      ...((last
        ? [[b * 1.0, 0.8, 1.1], [b * 0.9, 1.0, 1.2], [b * 0.6, 1.16, 1.4], [0.0005, 1.24, 1.4]]
        : [[b * 1.0, 0.8, 1.3], [b * 0.94, 0.9, 1.3], [b * 0.68, 0.97, 0.4]]) as [number, number, number][]),
    ];
    const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y * len)), 12);
    const col: number[] = [];
    for (let j = 0; j <= 12; j++) for (const [, , k] of prof) col.push(k, k, k);
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = mk(g, M.limb, pts[i]);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    out.add(m);
    out.add(mk(tint(new THREE.SphereGeometry(a * 0.86, 12, 8), 0.62), M.limb, pts[i]));
  }
}

/**
 * 手。自己的坐标：腕在原点，指朝 −y，手背朝 +x，掌心朝 −x，拇指一侧朝 +z（垂着手、虎口朝前）。
 * fist：握着一根顺 z 走的柄（过 GRIP 那一点），k 是柄斜多少（虎口一侧往下）；open：摊开，指微微拢着。
 */
const GRIP = { x: -0.022, y: -0.212 };
function buildHand(M: FigMats, kind: 'fist' | 'open', k = 0): THREE.Group {
  const g = new THREE.Group();
  // 掌：一块厚的软边铜，手背上再盖一片錾花甲、金边
  const palm = mk(new RoundedBoxGeometry(0.082, 0.165, 0.164, 3, 0.034), M.limb, V(0.022, -0.112, -0.004));
  palm.rotation.x = -k * 0.5;
  g.add(palm);
  const back = mk(new RoundedBoxGeometry(0.02, 0.125, 0.118, 2, 0.009), M.limbChased, V(0.066, -0.1, -0.008));
  back.rotation.set(-k * 0.5, 0, 0.06);
  g.add(back);
  const edge = V(0.073, -0.1, 0);
  const loop = [[-0.055, -0.061], [-0.055, 0.045], [0.055, 0.039], [0.055, -0.054]].map(([y, z]) => V(edge.x + y * 0.06, edge.y + y - z * k * 0.5, z));
  g.add(tube(new THREE.CatmullRomCurve3(loop, true, 'catmullrom', 0.12), 0.0045, M.gold, true));
  // 腕：球、收束的一圈
  g.add(mk(tint(new THREE.SphereGeometry(0.068, 20, 12), 0.6), M.limb, V(0, -0.005, 0)));
  const cuff = mk(new THREE.CylinderGeometry(0.058, 0.064, 0.05, 24), M.limb, V(0.006, -0.05, 0));
  g.add(cuff);
  const wr = mk(new THREE.TorusGeometry(0.06, 0.008, 7, 28).rotateX(PI / 2), M.gold, V(0.004, -0.045, 0));
  g.add(wr);
  // 四指：食、中、无名、小
  const F: [number, number, number][] = [[0.066, 1, 0.0258], [0.0215, 1.06, 0.0265], [-0.0235, 1.0, 0.0255], [-0.0665, 0.87, 0.0225]];
  for (const [z, s, r] of F) {
    const dy = -z * Math.tan(k);
    if (kind === 'fist') {
      const c = V(GRIP.x, GRIP.y + dy, z);
      const at = (x: number, y: number, dz = 0) => V(c.x + x, c.y + y, z + dz);
      digit(M, [at(0.072, 0.042), at(0.062, -0.056 * s), at(-0.03, -0.072 * s), at(-0.071, 0.0)], [r * 1.05, r, r * 0.94, r * 0.84], g);
    } else {
      // 指尖一齐往上兜，托在镜背近沿
      const f = z * 0.35;
      digit(M, [V(0.045, -0.18, z), V(-0.031 * s, -0.18 - 0.076 * s, z + f * 0.4), V(-0.109 * s, -0.18 - 0.117 * s, z + f * 0.75), V(-0.178 * s, -0.18 - 0.125 * s, z + f)], [r * 1.05, r, r * 0.92, r * 0.8], g);
    }
    g.add(mk(tint(new THREE.SphereGeometry(r * 1.12, 14, 9), 1.5), M.limb, kind === 'fist' ? V(GRIP.x + 0.074, GRIP.y + 0.044 + dy, z) : V(0.047, -0.178, z)));
  }
  // 拇指
  if (kind === 'fist') digit(M, [V(0.005, -0.078, 0.05), V(-0.052, -0.132, 0.068), V(-0.106, -0.186, 0.056), V(-0.12, -0.216, 0.008)], [0.031, 0.0295, 0.0275, 0.0235], g);
  else digit(M, [V(0.005, -0.075, 0.088), V(-0.012, -0.125, 0.15), V(-0.028, -0.19, 0.188), V(-0.044, -0.25, 0.2)], [0.036, 0.034, 0.03, 0.025], g);
  return g;
}

// =====================================================================
//  臂
// =====================================================================

export interface Arm {
  root: THREE.Group;
  /** 肩：rotation.z = 外展角（0 垂直向下，π/2 平，150° 举） */
  swing: THREE.Group;
  hum: THREE.Group;
  fore: THREE.Group;
  hand: THREE.Group;
  /** 手腕（右腕的小展脚跟着它） */
  wrist: THREE.Object3D;
  /** 右手的扇（左手没有：左手执籥） */
  fan?: Fan;
  /** 左手：托镜（摊开、籥收起来）还是执籥 */
  cradle(on: boolean): void;
  up: Shell;
  foreSh: Shell;
  /** 臂钏、袖口（错金线从它们上面跨过去） */
  clasp: Shell;
  cuff: Shell;
  /** 肩的座圈、带扣：钉在躯干上，归躯干的剪影 */
  seat: THREE.Group;
}
/** 左手比右手大一成多：右手大了会挡幞头右脚的玉环 */
const HAND_L = 1.14;
const SH = { x: 0.78, y: 4.42 };
/** 垂手、举手时肩的角（ANG.arm 的两头） */
const REST = 0.47;
const HIGH = (150 * PI) / 180;

export function buildArm(M: FigMats, side: 1 | -1): Arm {
  const root = new THREE.Group();
  root.scale.x = side;
  const swing = new THREE.Group();
  swing.position.set(SH.x, SH.y, 0);
  root.add(swing);
  const seat = new THREE.Group();
  seat.scale.x = side;

  // ---- 肩：座圈（不动）、球 ----
  {
    const s = new THREE.Group();
    s.position.set(SH.x, SH.y, 0);
    const cup = mk(new THREE.LatheGeometry([[0.16, 0.24], [0.205, 0.24], [0.222, 0.17], [0.212, 0.115], [0.19, 0.115]].map(([x, y]) => new THREE.Vector2(x, y)), 36), M.limb);
    cup.rotation.z = PI / 2;
    s.add(cup);
    const ring = mk(new THREE.TorusGeometry(0.215, 0.012, 8, 40), M.gold, V(-0.128, 0, 0));
    ring.rotation.y = PI / 2;
    s.add(ring);
    weld(s, seat, M);
  }

  // ---- 披膊：四片活甲绕肩轴走，外片压里片 ----
  const HZ = 0.262;
  const W = 0.72;
  const profOf = (R: number, h = HZ): [number, number][] => {
    const o: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const z = lerp(-h, h, i / 12);
      o.push([R * Math.pow(1 - Math.pow(Math.abs(z) / 0.318, 2.5), 1 / 2.5), z]);
    }
    return o;
  };
  // 皮带离肩轴多远、在前后哪两处
  const STRAP = 0.125;
  const strapR = 0.338 * Math.pow(1 - Math.pow(STRAP / 0.318, 2.5), 1 / 2.5) + 0.007;
  for (let i = 0; i < 4; i++) {
    const plate = new THREE.Group();
    plate.position.set(SH.x, SH.y, 0);
    const u = i / 3;
    // 贴身那片最外，贴臂那片最里：雨水顺着往下走的叠法
    const sh = new Shell({ prof: profOf(0.338 - i * 0.0165), phi0: -W / 2, phi1: W / 2, t: 0.014, rows: 26, seg: 14, wear: 0.6, uvP: 0.9 });
    const b = new THREE.Group();
    b.add(new THREE.Mesh(sh.geo(), [M.limbChased, M.bzIn]));
    // 朝臂的一沿卷边、一排钉；两头各一粒大的（绕轴的钉）
    const lip: [number, number][] = [];
    for (let j = 0; j <= 16; j++) lip.push([lerp(-HZ + 0.006, HZ - 0.006, j / 16), -W / 2 + 0.02]);
    b.add(tube(curveOn(sh.at, lip, 0.003), 0.0085, M.gold));
    for (let j = 0; j < 6; j++) b.add(stud(M, sh.at(lerp(-0.2, 0.2, j / 5), -W / 2 + 0.13, 0), 0.0105));
    if (i === 0) {
      // 错金云头
      for (const z of [-1, 1]) {
        const k: [number, number][] = [[0, -0.12], [0.03 * z, -0.17], [0.075 * z, -0.14], [0.085 * z, -0.04], [0.05 * z, 0.02], [0.03 * z, -0.04], [0.05 * z, -0.075]];
        b.add(tube(curveOn(sh.at, k, 0.001), 0.0042, M.gold));
      }
    }
    // Shell 绕 y，肩轴是 z：转过来以后 phi 就是从正下方往外数的角
    b.rotation.x = PI / 2;
    const wrap = new THREE.Group();
    wrap.add(b);
    weld(wrap, plate, M);
    // 几片的位置照肩的角算：挂在 updateMatrix 上，谁转了肩（本关、第八关、收场）都跟得上
    const base = THREE.Object3D.prototype.updateMatrix;
    plate.updateMatrix = function () {
      const r = swing.rotation;
      const k = (r.z - REST) / (HIGH - REST);
      const top = lerp(3.25, 3.77, k);
      this.rotation.set(r.x * lerp(0.15, 1, u), r.y * u, lerp(top, r.z + 1.13, u));
      base.call(this);
    };
    root.add(plate);
  }
  // 皮带、带扣：从肩甲上拉过来压着头一片，不动，抬手时甲片从带子底下滑过去
  // （皮带归躯干：原来跟着甲片走，抬手时缩进胸腔的那截在银片上烘出一小点）
  {
    const s = new THREE.Group();
    for (const z of [-STRAP, STRAP]) {
      const st = new THREE.BoxGeometry(1, 0.009, 0.058, 14, 1, 1);
      const P = st.attributes.position as THREE.BufferAttribute;
      for (let q = 0; q < P.count; q++) {
        const f = lerp(3.34, 4.24, P.getX(q) + 0.5);
        const r = strapR + P.getY(q);
        P.setXYZ(q, SH.x + r * Math.sin(f), SH.y - r * Math.cos(f), z + P.getZ(q));
      }
      st.computeVertexNormals();
      s.add(mk(st, M.lacquer));
      const n = V(Math.sin(3.42), -Math.cos(3.42), 0);
      s.add(stud(M, { p: V(SH.x, SH.y, z).addScaledVector(n, strapR + 0.003), n }, 0.014));
      const a = 4.12;
      const o = mk(new THREE.TorusGeometry(0.036, 0.0075, 6, 20), M.gold, V(SH.x + strapR * Math.sin(a), SH.y - strapR * Math.cos(a), z));
      o.quaternion.setFromUnitVectors(V(0, 0, 1), V(Math.cos(a), Math.sin(a), 0));
      s.add(o);
    }
    weld(s, seat, M);
  }

  // ---- 上臂 ----
  const upper = new THREE.Group();
  swing.add(upper);
  {
    const s = new THREE.Group();
    s.add(mk(tint(new THREE.SphereGeometry(0.2, 32, 20), 0.75), M.limb));
    // 臂上两片：接着活甲往下，喇叭口，跟着臂走
    const skirts: [number, number][][] = [
      [[0.232, -0.345], [0.224, -0.28], [0.203, -0.2]],
      [[0.243, -0.475], [0.236, -0.4], [0.216, -0.32]],
    ];
    const [p0, p1] = [PI / 2 - 1.42, PI / 2 + 1.42];
    skirts.forEach((prof) => {
      const sh = new Shell({ prof, phi0: p0, phi1: p1, t: 0.013, sz: 0.98, rows: 10, seg: 36, wear: 0.6, uvP: 0.9 });
      s.add(new THREE.Mesh(sh.geo(), [M.limbChased, M.bzIn]));
      const y = prof[0][1];
      s.add(ringOn(sh, y + 0.006, p0 + 0.02, p1 - 0.02, 0.003, 0.0085, M.gold, 28));
      for (let j = 0; j < 7; j++) s.add(stud(M, sh.at(y + 0.04, lerp(p0 + 0.2, p1 - 0.2, j / 6), 0), 0.0105));
    });
    weld(s, upper, M);
  }
  const hum = new THREE.Group();
  upper.add(hum);
  const up = new Shell({
    prof: [[0.114, -0.79], [0.117, -0.74], [0.128, -0.66], [0.153, -0.54], [0.187, -0.37], [0.186, -0.23], [0.165, -0.12]],
    t: 0.026, sz: 0.94, rows: 26, seg: 44, wear: 0.45, uvP: 1.2,
  });
  const cl = new Shell({ prof: [[0.151, -0.625], [0.158, -0.59], [0.166, -0.55], [0.176, -0.515]], t: 0.014, sz: 0.94, rows: 8, seg: 40, wear: 0.6, band: 3 });
  {
    const s = new THREE.Group();
    s.add(new THREE.Mesh(up.geo(), [M.limbChased, M.bzIn]));
    // 臂钏：一道宽箍、上下金边、一圈钉
    s.add(new THREE.Mesh(cl.geo(), [M.band, M.bzIn]));
    for (const y of [-0.622, -0.518]) s.add(ringOn(cl, y, 0, PI * 2, 0.002, 0.0095, M.gold, 40));
    for (let j = 0; j < 10; j++) s.add(stud(M, cl.at(-0.57, (j / 10) * PI * 2, 0), 0.012));
    // 下口的箍、封底
    s.add(ringOn(up, -0.782, 0, PI * 2, 0.002, 0.0095, M.gold, 40));
    s.add(mk(tint(new THREE.CylinderGeometry(0.108, 0.098, 0.03, 32), 0.55), M.limb, V(0, -0.79, 0)));
    // 叉耳：两片，夹着前臂的轴头
    const ear = new THREE.Shape();
    ear.moveTo(-0.078, 0.175);
    ear.lineTo(-0.082, 0);
    ear.absarc(0, 0, 0.082, PI, PI * 2, false);
    ear.lineTo(0.078, 0.175);
    ear.closePath();
    for (const x of [-1, 1]) {
      const e = new THREE.ExtrudeGeometry(ear, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2, curveSegments: 16 });
      e.translate(0, 0, -0.012).rotateY(PI / 2);
      s.add(mk(e, M.limb, V(x * 0.092, -0.95, 0)));
      const w = mk(new THREE.TorusGeometry(0.056, 0.0085, 7, 26).rotateY(PI / 2), M.gold, V(x * 0.111, -0.95, 0));
      s.add(w);
      const cap = mk(new THREE.SphereGeometry(0.042, 18, 8, 0, PI * 2, 0, PI / 2).scale(1, 0.7, 1).rotateZ((-x * PI) / 2), M.gold, V(x * 0.109, -0.95, 0));
      s.add(cap);
    }
    weld(s, hum, M);
  }

  // ---- 前臂 ----
  const elbow = new THREE.Group();
  elbow.position.y = -0.95;
  // 肘微屈，手在身前一点（剪影里手臂还是直的一条）
  elbow.rotation.x = -0.16;
  hum.add(elbow);
  const fore = new THREE.Group();
  elbow.add(fore);
  const foreSh = new Shell({
    prof: [[0.1, -0.7], [0.106, -0.62], [0.132, -0.5], [0.168, -0.33], [0.166, -0.24], [0.138, -0.165]],
    t: 0.024, sz: 0.94, rows: 24, seg: 44, wear: 0.45, uvP: 1.2,
  });
  const cu = new Shell({ prof: [[0.12, -0.75], [0.12, -0.71], [0.123, -0.65], [0.13, -0.58], [0.142, -0.53]], t: 0.014, sz: 0.94, rows: 14, seg: 40, wear: 0.6, band: 3 });
  {
    const s = new THREE.Group();
    // 轴头、颈
    s.add(mk(tint(barX(0.086, 0.148, 28), 0.95), M.limb));
    s.add(mk(tint(new THREE.CylinderGeometry(0.086, 0.13, 0.13, 24), 0.62), M.limb, V(0, -0.11, 0)));
    s.add(new THREE.Mesh(foreSh.geo(), [M.limbChased, M.bzIn]));
    s.add(ringOn(foreSh, -0.178, 0, PI * 2, 0.002, 0.01, M.gold, 40));
    // 肘盖：扣在肘后的一只碗，中间一粒钮
    const cop = new THREE.LatheGeometry([[0.0005, 0.15], [0.05, 0.142], [0.1, 0.108], [0.128, 0.05], [0.13, 0.03], [0.118, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
    const c = mk(cop, M.limb);
    c.rotation.x = -PI / 2;
    c.scale.set(0.56, 1, 1.12);
    s.add(c);
    const rim = mk(new THREE.TorusGeometry(0.129, 0.008, 6, 32), M.gold, V(0, 0, -0.036));
    rim.scale.set(0.56, 1.12, 1);
    s.add(rim);
    s.add(mk(new THREE.SphereGeometry(0.026, 14, 8).scale(1, 1, 0.7), M.gold, V(0, 0, -0.148)));
    // 袖口：筒状，往腕上放开，两道金箍、一圈钉
    s.add(new THREE.Mesh(cu.geo(), [M.band, M.bzIn]));
    for (const y of [-0.744, -0.538]) s.add(ringOn(cu, y, 0, PI * 2, 0.002, 0.0105, M.gold, 40));
    s.add(ringOn(cu, -0.69, 0, PI * 2, 0.001, 0.005, M.gold, 40));
    for (let j = 0; j < 9; j++) s.add(stud(M, cu.at(-0.605, (j / 9) * PI * 2 + 0.3, 0), 0.011));
    s.add(mk(tint(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 28), 0.5), M.limb, V(0, -0.735, 0)));
    // 前臂外侧两道错金的卷云
    for (const d of [-1, 1]) {
      const p0 = PI / 2 + 0.62;
      const k: [number, number][] = [[-0.5, p0 + d * 0.05], [-0.42, p0 + d * 0.34], [-0.33, p0 + d * 0.42], [-0.27, p0 + d * 0.26], [-0.3, p0 + d * 0.1], [-0.35, p0 + d * 0.16], [-0.34, p0 + d * 0.27]];
      s.add(tube(curveOn(foreSh.at, k, 0.001), 0.0045, M.gold));
    }
    weld(s, fore, M);
  }
  const wrist = new THREE.Object3D();
  wrist.position.y = -0.8;
  fore.add(wrist);

  // ---- 手 ----
  const hand = new THREE.Group();
  hand.position.y = -0.82;
  fore.add(hand);
  let fan: Fan | undefined;
  let cradle: Arm['cradle'] = () => {};
  if (side < 0) {
    // 右手：虎口朝前握着扇柄。柄穿过拳，后头接扇钉——扇在掌后让开一截，扇面微微前倾：
    // 举过头全开时让开幞头的右珠（G3 自动检查搜出来的位置，不动）
    const s = new THREE.Group();
    // 腕往后收一点：拳退到扇钉那边去，不挡幞头右脚的玉环
    const f = buildHand(M, 'fist', -0.26);
    f.rotation.x = 0.26;
    s.add(f);
    const a = V(GRIP.x, GRIP.y + 0.002, 0.052);
    const e = V(0, -0.24, -0.205);
    s.add(tube(new THREE.LineCurve3(a, V(-0.006, -0.234, -0.16)), 0.032, M.lacquer));
    const dir = e.clone().sub(a).normalize();
    const on = (t: number) => a.clone().lerp(e, t);
    for (const [t, r] of [[0.0, 0.034], [0.68, 0.0345]] as const) {
      const o = mk(new THREE.TorusGeometry(r, 0.0065, 6, 22), M.gold, on(t));
      o.quaternion.setFromUnitVectors(V(0, 0, 1), dir);
      s.add(o);
    }
    const knob = mk(new THREE.SphereGeometry(0.036, 18, 10).scale(1, 1, 0.7), M.gold, on(-0.02));
    s.add(knob);
    // 柄后的托座：一只金的喇叭口，接到扇钉
    const seat = mk(new THREE.CylinderGeometry(0.045, 0.034, 0.05, 20), M.gold, on(0.88));
    seat.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
    s.add(seat);
    weld(s, hand, M);
    fan = buildFan(M);
    fan.root.position.set(0, -0.24, -0.22);
    fan.root.rotation.x = -0.4;
    hand.add(fan.root);
  } else {
    // 左手：掌心朝前握着一支籥（三孔的短管）。第八关托镜时换成摊开的一副，掌心朝上，籥收起来
    const K = 0.3;
    const hold = new THREE.Group();
    const s = new THREE.Group();
    s.add(buildHand(M, 'fist', K));
    const pipe = new THREE.Group();
    pipe.position.set(GRIP.x, GRIP.y, 0);
    pipe.rotation.x = K;
    const [z0, z1] = [-0.34, 0.66];
    pipe.add(mk(new THREE.CylinderGeometry(0.0345, 0.0345, z1 - z0, 24).rotateX(PI / 2), M.boxwood, V(0, 0, (z0 + z1) / 2)));
    for (const [z, r, w] of [[z0, 0.041, 0.05], [z1, 0.041, 0.05], [0.2, 0.0385, 0.022], [-0.17, 0.0385, 0.022]] as const) {
      pipe.add(mk(new THREE.CylinderGeometry(r, r, w, 24).rotateX(PI / 2), M.gold, V(0, 0, z)));
      for (const d of [-1, 1]) pipe.add(mk(new THREE.TorusGeometry(r, 0.005, 6, 24), M.gold, V(0, 0, z + (d * w) / 2)));
    }
    for (const z of [z0 - 0.0255, z1 + 0.0255]) pipe.add(mk(new THREE.CylinderGeometry(0.028, 0.028, 0.002, 18).rotateX(PI / 2), M.groove, V(0, 0, z)));
    // 三孔朝前（左手转过来以后 −x 是前）
    for (const z of [0.32, 0.42, 0.52]) {
      const h = mk(new THREE.CylinderGeometry(0.0135, 0.0135, 0.004, 16).rotateZ(PI / 2), M.groove, V(-0.0335, 0, z));
      const r = mk(new THREE.TorusGeometry(0.0155, 0.003, 5, 18).rotateY(PI / 2), M.gold, V(-0.0325, 0, z));
      pipe.add(h, r);
    }
    s.add(pipe);
    s.rotation.y = PI / 2;
    s.scale.setScalar(HAND_L);
    const w = new THREE.Group();
    w.add(s);
    weld(w, hold, M);
    const open = new THREE.Group();
    const o = buildHand(M, 'open');
    o.rotation.set(0, PI, 0.15);
    o.scale.setScalar(HAND_L);
    const w2 = new THREE.Group();
    w2.add(o);
    weld(w2, open, M);
    open.visible = false;
    // 摊开的一副只在第八关露面：不进这一关的剪影、银片
    open.traverse((m) => void (m.userData.spare = true));
    hand.add(hold, open);
    cradle = (on) => {
      hold.visible = !on;
      open.visible = on;
    };
  }
  shadowed(root);
  return { root, swing, hum, fore, hand, wrist, fan, cradle, up, foreSh, clasp: cl, cuff: cu, seat };
}
