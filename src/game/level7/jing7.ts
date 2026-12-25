import * as THREE from 'three';
import type { FigMats } from './figure7';
import { JING_N, type Jing } from './logic';
import { joined, pad, PI, shadowed, V } from './shell7';
import { l7Image, useL7Tex } from './tex7';

/**
 * 护心镜（2026-12-24 改成一只扁圆盒）：两根细链挂在项圈下，垂在五个槽的上方。
 * 盒面一条龙，切成一块圆心、两道活圈、一道死边；两圈转岔了，龙就断成几截。
 * 肺装上，盒心跟着气鼓起来，两圈松开；接成一条整龙，盒盖弹开，心在里头。
 */

export const JING_AT = V(0, 4.55, 0.415);
/** 圆心、里圈、外圈、死边的半径 */
const R = [0.052, 0.104, 0.152, 0.178] as const;
const Z = { base: 0.066, rim: 0.112, out: 0.118, in: 0.127, core: 0.134 };

export interface JingBox {
  root: THREE.Group;
  /** 盒盖（铰在它的左手边） */
  lid: THREE.Group;
  /** [外圈, 里圈] */
  rings: [THREE.Group, THREE.Group];
  hits: [THREE.Mesh, THREE.Mesh];
  /** 整只盒的点区 */
  hit: THREE.Mesh;
  /** 盒里放心的地方 */
  nest: THREE.Group;
  /** 两圈各转到第几格（可以是小数） */
  turn(j: Jing | readonly number[]): void;
  /** 盒心鼓起几成 */
  swell(k: number): void;
  /** 盒盖开几成 */
  open(k: number): void;
  /** 眼光照上去多亮 */
  bright(k: number): void;
}

/** 龙身在画布上的走向和粗细（照 `l7_long` 描的）：身子留亮，云纹和地子压暗，接口在哪儿一眼看得出 */
const BODY: [number, [number, number][]][] = [
  [92, [[505, 130], [495, 180], [445, 225], [395, 265], [385, 310], [430, 345], [500, 345], [560, 310], [600, 250], [650, 195], [710, 170], [770, 205], [795, 265], [785, 340], [740, 410], [660, 460], [560, 490], [450, 485], [350, 485], [280, 530], [262, 600], [275, 670], [340, 730], [430, 755], [530, 740], [620, 725], [690, 745], [695, 785], [650, 825], [600, 865], [605, 920], [660, 950], [725, 935]]],
  [64, [[725, 935], [790, 870], [830, 790], [880, 730], [945, 680], [965, 600], [930, 540], [880, 540], [850, 590]]],
  [84, [[215, 215], [300, 165], [390, 165]]],
  [60, [[390, 120], [480, 30]]],
  [56, [[205, 700], [185, 600], [95, 560], [90, 440], [90, 370]]],
  [50, [[820, 250], [925, 285], [925, 390]]],
];
function bodyMask(N: number): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.lineCap = g.lineJoin = 'round';
  // 一层层收窄着描，边上是软的
  for (const [out, a] of [[26, 0.3], [14, 0.4], [2, 1]] as const) {
    g.strokeStyle = `rgba(255,255,255,${a})`;
    for (const [w, pts] of BODY) {
      g.lineWidth = w + out;
      g.beginPath();
      pts.forEach(([x, y], i) => {
        const n = pts[i + 1];
        if (!i) g.moveTo(x, y);
        else if (n) g.quadraticCurveTo(x, y, (x + n[0]) / 2, (y + n[1]) / 2);
        else g.lineTo(x, y);
      });
      g.stroke();
    }
  }
  return g.getImageData(0, 0, N, N).data;
}

/** 盒面：整条龙在一张方画布上，四块各取自己那一圈（UV 是平铺上去的） */
function face(): { tex: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const bump = new THREE.CanvasTexture(c);
  bump.colorSpace = THREE.NoColorSpace;
  bump.anisotropy = 8;
  const base = () => {
    g.fillStyle = '#3a2814';
    g.fillRect(0, 0, N, N);
    // 鱼子地
    for (let y = 0; y < 86; y++)
      for (let x = 0; x < 86; x++) {
        g.fillStyle = (x + y) % 2 ? '#4a3419' : '#2c1d0e';
        g.beginPath();
        g.arc((x + (y % 2 ? 0.5 : 0)) * 12, y * 12, 4.2, 0, PI * 2);
        g.fill();
      }
  };
  base();
  // 贴图没到以前：一条描金的弯龙，也认得出接没接上
  g.strokeStyle = '#d8a552';
  g.lineWidth = 74;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(560, 120);
  g.bezierCurveTo(250, 200, 250, 380, 520, 420);
  g.bezierCurveTo(800, 460, 800, 620, 520, 640);
  g.bezierCurveTo(250, 660, 260, 830, 560, 900);
  g.stroke();
  const done = () => ((tex.needsUpdate = true), (bump.needsUpdate = true));
  // 盘龙到了就换上：地子压暗、龙身提亮，断口在哪儿一眼看得出
  void l7Image('l7_long').then((im) => {
    if (!im) return;
    g.drawImage(im, 0, 0, N, N);
    const px = g.getImageData(0, 0, N, N);
    const d = px.data;
    const m = bodyMask(N);
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i] * 0.4 + d[i + 1] * 0.45 + d[i + 2] * 0.15) / 255;
      const k = THREE.MathUtils.smoothstep(l, 0.16, 0.5);
      const on = m[i + 3] / 255;
      const v = (0.3 * l + 1.1 * l * k) * on + 0.2 * l * (1 - on);
      d[i] = Math.min(255, v * 330 + 10);
      d[i + 1] = Math.min(255, v * 236 + 6);
      d[i + 2] = Math.min(255, v * 128 + 2);
    }
    g.putImageData(px, 0, 0);
    done();
  });
  return { tex, bump };
}

/** 一道圈：平面 UV；边上往下倒一点，圈和圈之间看得出是活的 */
function annulus(r0: number, r1: number, z: number, dome = 0.004): THREE.BufferGeometry {
  const b = 0.0035;
  const p: [number, number][] = r0 <= 0 ? [[0.0001, z + dome]] : [[r0 + 0.0012, z - 0.03], [r0 + 0.0012, z - b], [r0 + b, z]];
  for (let i = 1; i < 5; i++) {
    const k = i / 5;
    p.push([THREE.MathUtils.lerp(Math.max(r0, 0) + b, r1 - b, k), z + dome * Math.sin(PI * (r0 <= 0 ? 0.5 + k / 2 : k))]);
  }
  p.push([r1 - b, z], [r1 - 0.0012, z - b], [r1 - 0.0012, z - 0.03]);
  const g = new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 96).rotateX(PI / 2);
  const P = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) uv.setXY(i, 0.5 + P.getX(i) / (R[3] * 2.02), 0.5 + P.getY(i) / (R[3] * 2.02));
  // 法线朝外：正面朝 +z
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute;
  let s = 0;
  for (let i = 0; i < n.count; i++) s += n.getZ(i);
  if (s < 0) {
    const ix = g.index!;
    for (let i = 0; i < ix.count; i += 3) {
      const a = ix.getX(i);
      ix.setX(i, ix.getX(i + 1));
      ix.setX(i + 1, a);
    }
    g.computeVertexNormals();
  }
  return g;
}

/** chain：身上挂着的带两根链子；拿在手里的不带 */
export function buildJing(M: FigMats, chain = true): JingBox {
  const root = new THREE.Group();
  root.position.copy(JING_AT);
  const { tex, bump } = face();
  const pic = new THREE.MeshStandardMaterial({ map: tex, bumpMap: bump, bumpScale: 2.4, metalness: 0.62, roughness: 0.5, emissive: 0xffb060, emissiveMap: tex, emissiveIntensity: 0 });
  const box = new THREE.Group();
  root.add(box);
  // ---- 盒底：厚边、两只挂耳、里头衬红绒 ----
  {
    const lathe = (pts: [number, number][], m: THREE.Material) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 72).rotateX(PI / 2), m);
    box.add(lathe([[0, 0], [0.15, 0], [0.172, 0.012], [0.183, 0.03], [0.183, 0.052], [0.176, Z.base], [0.158, Z.base], [0.152, 0.05], [0.15, 0.016], [0, 0.012]], M.boneChased));
    const lining = new THREE.Mesh(new THREE.CircleGeometry(0.149, 48), M.velvet);
    lining.position.z = 0.0185;
    box.add(lining);
    // 衬底上一道八角金框，正是心的形状
    const golds: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.1, 0.0045, 6, 8).rotateZ(PI / 8).translate(0, 0, 0.02), new THREE.TorusGeometry(0.084, 0.002, 6, 8).rotateZ(PI / 8).translate(0, 0, 0.02),
      ...Array.from({ length: 8 }, (_, i) => new THREE.SphereGeometry(0.0065, 10, 8).translate(Math.sin((i / 8) * PI * 2) * 0.122, Math.cos((i / 8) * PI * 2) * 0.122, 0.02)),
      new THREE.TorusGeometry(0.183, 0.006, 7, 72).translate(0, 0, 0.041), new THREE.TorusGeometry(0.155, 0.004, 6, 60).translate(0, 0, Z.base)];
    for (const s of [-1, 1]) {
      const a = s * 0.62;
      golds.push(new THREE.TorusGeometry(0.02, 0.006, 7, 20).translate(Math.sin(a) * 0.2, Math.cos(a) * 0.2, 0.034));
      golds.push(new THREE.CylinderGeometry(0.013, 0.013, 0.03, 12).rotateX(PI / 2).translate(Math.sin(a) * 0.184, Math.cos(a) * 0.184, 0.034));
      // 链：从项圈垂到挂耳
      const from = V(s * 0.165, 4.752 - JING_AT.y, 0.17 - JING_AT.z);
      const to = V(Math.sin(a) * 0.212, Math.cos(a) * 0.212, 0.034);
      const sag = from.clone().add(to).multiplyScalar(0.5).add(V(0, -0.012, 0.02));
      const c = new THREE.QuadraticBezierCurve3(from, sag, to);
      const n = 11;
      for (let i = 0; chain && i <= n; i++) {
        const p = c.getPoint(i / n);
        const t = c.getTangent(i / n);
        const l = new THREE.TorusGeometry(0.0125, 0.0036, 5, 12).scale(1, 1.4, 1).rotateY(i % 2 ? PI / 2 : 0);
        l.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), t));
        golds.push(l.translate(p.x, p.y, p.z));
      }
    }
    // 合页在它的左手边，搭扣在右手边
    for (const y of [-0.032, 0.032]) golds.push(new THREE.CylinderGeometry(0.0095, 0.0095, 0.045, 12).translate(0.187, y, Z.base));
    box.add(new THREE.Mesh(joined(golds), M.gold));
  }
  // ---- 盒盖 ----
  const lid = new THREE.Group();
  lid.position.set(0.187, 0, Z.base);
  box.add(lid);
  const lidIn = new THREE.Group();
  lidIn.position.copy(lid.position).negate();
  lid.add(lidIn);
  {
    const wall = new THREE.Mesh(
      new THREE.LatheGeometry([[0.154, Z.base], [0.184, Z.base], [0.187, Z.base + 0.014], [0.185, Z.rim - 0.012], [0.178, Z.rim], [0.17, Z.rim + 0.003], [0.157, Z.rim + 0.001], [0.154, Z.rim - 0.012], [0.154, Z.base]].map(([x, y]) => new THREE.Vector2(x, y)), 72).rotateX(PI / 2),
      M.boneChased,
    );
    lidIn.add(wall);
    // 盒盖里头是一面錾花的镜背：翻开了才看得见
    const inside = M.boneDark.clone();
    useL7Tex(inside, 'l7_mirror', { wrap: THREE.ClampToEdgeWrapping, bump: 1.8 });
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.155, 48).rotateY(PI), inside);
    back.position.z = Z.base + 0.006;
    lidIn.add(back);
    const golds: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.1875, 0.0055, 7, 72).translate(0, 0, Z.base + 0.012), new THREE.TorusGeometry(0.1705, 0.0038, 6, 72).translate(0, 0, Z.rim + 0.002)];
    golds.push(new THREE.CylinderGeometry(0.0095, 0.0095, 0.018, 12).translate(0.187, 0, Z.base));
    golds.push(new THREE.BoxGeometry(0.02, 0.034, 0.02).translate(-0.19, 0, Z.base + 0.004));
    // 死边上刻一圈短线，十二处长的正好是格
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * PI * 2;
      const long = i % 5 === 0;
      golds.push(new THREE.BoxGeometry(long ? 0.0032 : 0.0016, long ? 0.011 : 0.006, 0.002).translate(0, 0.1635, Z.rim + 0.0035).rotateZ(-a));
    }
    lidIn.add(new THREE.Mesh(joined(golds), M.gold));
  }
  const mkRing = (r0: number, r1: number, z: number, n: number) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(annulus(r0, r1, z), pic));
    // 圈的外沿一道金丝、一排齿：看得出是两道活圈、抠着转的
    const teeth: THREE.BufferGeometry[] = [new THREE.TorusGeometry(r1 - 0.0012, 0.0019, 6, 96).translate(0, 0, z + 0.0005)];
    for (let i = 0; i < n; i++) teeth.push(new THREE.BoxGeometry(0.0034, 0.005, 0.006).translate(0, r1 - 0.0032, z - 0.0005).rotateZ((i / n) * PI * 2));
    g.add(new THREE.Mesh(joined(teeth), M.gold));
    lidIn.add(g);
    return g;
  };
  const outer = mkRing(R[1], R[2], Z.out, 72);
  const inner = mkRing(R[0], R[1], Z.in, 48);
  const core = new THREE.Group();
  core.add(new THREE.Mesh(annulus(0, R[0], Z.core, 0.009), pic), new THREE.Mesh(new THREE.TorusGeometry(R[0] - 0.0012, 0.0019, 6, 64).translate(0, 0, Z.core), M.gold));
  lidIn.add(core);

  const hitRing = (r: number, z: number, parent: THREE.Object3D) => pad(new THREE.CylinderGeometry(r, r, 0.02, 40).rotateX(PI / 2), parent, V(0, 0, z));
  const hits: [THREE.Mesh, THREE.Mesh] = [hitRing(0.19, Z.out, lidIn), hitRing(R[1] + 0.003, Z.in + 0.012, lidIn)];
  const hit = pad(new THREE.CylinderGeometry(0.21, 0.21, 0.16, 28).rotateX(PI / 2), box, V(0, 0, 0.09));
  const nest = new THREE.Group();
  nest.position.set(0, 0, 0.085);
  box.add(nest);
  shadowed(root);
  const a = (PI * 2) / JING_N;
  return {
    root, lid, rings: [outer, inner], hits, hit, nest,
    turn: (j) => {
      // 正数顺着钟表
      outer.rotation.z = -j[0] * a;
      inner.rotation.z = -j[1] * a;
    },
    swell: (k) => {
      outer.position.z = 0.006 * k;
      inner.position.z = 0.014 * k;
      core.position.z = 0.024 * k;
    },
    open: (k) => {
      lid.rotation.y = 2.05 * k;
      // 心是压着簧装进去的：盖子一松，它自己顶出来
      const s = Math.min(1, k * 1.5);
      nest.visible = k > 0.02;
      nest.scale.setScalar(THREE.MathUtils.lerp(0.4, 1, s));
      nest.position.z = THREE.MathUtils.lerp(0.03, 0.085, s);
    },
    bright: (k) => {
      pic.color.setScalar(0.5 + 0.5 * k);
      pic.emissiveIntensity = 0.03 + 0.14 * k;
    },
  };
}
