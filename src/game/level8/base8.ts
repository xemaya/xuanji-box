import * as THREE from 'three';
import { D, FOOT, W, type Ctx } from '../ctx';
import { variant, type Mats } from '../mats';
import { Pile, place, plate, type P3 } from '../level5/craft5';
import { useL8Tex } from './tex8';

/**
 * 匣底那一层（DESIGN「匣子升起来」）：平时缩在匣肚里，钥匙转半圈，它落到案上，匣子顺着四角的铜柱慢慢升起来。
 * 做工跟着第一关的匣子走：紫檀的脚线和压檐、铜包角、描金线；当中四面是错金的铜板，底下一圈海水纹。
 * 座子、齿轮、莲花这些会动的在 works8.ts，装到这里给的四个面上（面的局部坐标：+Z 朝外，X 往右，Y 从案面往上）。
 */

/** 匣子升多高 */
export const LIFT = 1.5;
/** 铜板所在的面，离中心多远 */
export const HX = 2.0;
export const HZ = 1.5;
/** 四角铜柱的中心，和匣脚对齐 */
const PX = W / 2 - 0.22;
const PZ = D / 2 - 0.22;
/** 铜板的下沿、上沿、正中 */
export const Y0 = 0.5;
export const Y1 = 1.5;
export const YM = 1.0;
/** 升起来以后，匣子的底盘压在这么高 */
const TOP = FOOT - 0.12 + LIFT;

export type Side = 'e' | 's' | 'w' | 'n';
/** 铜板多宽 */
export const PLATE_W: Record<Side, number> = { e: 2.64, w: 2.64, s: 3.64, n: 3.64 };

export interface Base8 {
  root: THREE.Group;
  faces: Record<Side, THREE.Group>;
  /** 匣子升到几成（0 = 落在案上，1 = 升到头），底座跟着露出来 */
  lift(k: number): void;
  /** 匣底落到多高了（works8 用它把凸出来的几件收进去） */
  onSole: (y: number) => void;
  /** 底座落到案上之前悬着多高（0 = 着案） */
  drop(k: number): void;
  /** 四角的铜柱转了多少 */
  spin(a: number): void;
  /** 错金纹：扫到多高（世界高度，扫过的地方亮一下）、平时留几成光 */
  gild(edge: number, keep: number): void;
  /** 灯亮了几盏（从东面当中往北数，一圈回来） */
  lamps(n: number): void;
  readonly lampCount: number;
  /** 做模型用的料 */
  jin: THREE.MeshStandardMaterial;
}

/** 错金的铜板：黑褐的铜底子，金线自己带一点光；一道光从下往上扫过去，线一条条亮起来 */
function gildMat(uni: Record<string, THREE.IUniform>): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86, 0.74, 0.6), metalness: 0.9, roughness: 0.42 });
  useL8Tex(m, 'l8_cuojin', { bump: 1.1, mirror: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHi;').replace('#include <project_vertex>', '#include <project_vertex>\nvHi = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHi;\nuniform vec2 uGild;').replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
#ifdef USE_MAP
  {
    float wire = smoothstep(0.16, 0.5, diffuseColor.r);
    float under = uGild.x - vHi;
    // 刚扫过的那一截最亮，往下慢慢退到平时的样子
    float hot = smoothstep(-0.03, 0.04, under) * exp(-max(0.0, under) * 1.9) * step(vHi, 3.0);
    totalEmissiveRadiance += diffuseColor.rgb * wire * (vec3(1.0, 0.72, 0.36) * hot * 9.0 * step(uGild.x, 2.6) + vec3(1.0, 0.8, 0.5) * uGild.y);
    roughnessFactor = mix(0.55, 0.3, wire);
  }
#endif`,
    );
  };
  m.customProgramCacheKey = () => '错金';
  return m;
}

/** 海水江崖的一道：紫檀浮雕，长条贴图横着接 */
function waveMat(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.25, 1.05, 0.95), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  useL8Tex(m, 'l8_haishui', { bump: 5 });
  return m;
}

/** 错金贴图一幅多宽。贴图左右两边接不上：从板子正中往两边镜像着铺，长的那两面正好一边一幅，哪儿都没有断口 */
const TILE = PLATE_W.s / 2;
/** 带洞的错金板：洞的形状由各面自己给 */
export function facePlate(side: Side, holes: THREE.Path[], mat: THREE.Material, seed: number): THREE.Mesh {
  const w = PLATE_W[side];
  const s = new THREE.Shape();
  s.moveTo(-w / 2, Y0);
  s.lineTo(w / 2, Y0);
  s.lineTo(w / 2, Y1);
  s.lineTo(-w / 2, Y1);
  s.closePath();
  s.holes.push(...holes);
  const g = plate(s, 0.07, { bevel: 0.008, seg: 28 });
  g.translate(0, 0, -0.07);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / TILE, (p.getY(i) + p.getZ(i)) / TILE + seed * 0.21);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
export const round = (x: number, y: number, r: number): THREE.Path => new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true);
export function rect(x: number, y: number, w: number, h: number, r = 0.03): THREE.Path {
  const p = new THREE.Path();
  const [a, b] = [w / 2, h / 2];
  p.moveTo(x - a + r, y - b);
  p.absarc(x - a + r, y - b + r, r, -Math.PI / 2, -Math.PI, true);
  p.absarc(x - a + r, y + b - r, r, Math.PI, Math.PI / 2, true);
  p.absarc(x + a - r, y + b - r, r, Math.PI / 2, 0, true);
  p.absarc(x + a - r, y - b + r, r, 0, -Math.PI / 2, true);
  p.closePath();
  return p;
}

/** 拧着六道棱的铜柱：转起来看得出 */
function twistedPost(r: number, h: number): THREE.BufferGeometry {
  const nu = 36;
  const nv = 40;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const a = (i / nu) * Math.PI * 2;
      const y = (j / nv) * h;
      const b = r + 0.02 * Math.abs(Math.cos(3 * (a + y * 2.6))) ** 0.8;
      pos.push(Math.cos(a) * b, y, Math.sin(a) * b);
      uv.push((i / nu) * 0.6, y / 1.7);
      if (j < nv && i < nu) {
        const q = j * (nu + 1) + i;
        idx.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildBase8(ctx: Ctx, parent: THREE.Group): Base8 {
  const M: Mats = ctx.mats;
  const root = new THREE.Group();
  root.name = '匣底';
  root.visible = false;
  parent.add(root);
  const uni = { uGild: { value: new THREE.Vector2(9, 0) } };
  const jin = gildMat(uni);

  // ---------------------------------------------------------------- 脚线、海水、压檐
  const p = new Pile();
  const wave = waveMat();
  // 长长的金线哑一点：太亮，斜光扫过去会爆成一条白
  const thin = variant(M.gold, { roughness: 0.92, color: new THREE.Color(0.36, 0.24, 0.1) });
  thin.userData.grain = M.gold.userData.grain;
  const ring = (mat: THREE.Material, x: number, z: number, y: number, h: number, t: number, c = 0.02) => {
    p.block(mat, [x * 2, h, t], [0, y, z - t / 2], { c });
    p.block(mat, [x * 2, h, t], [0, y, -z + t / 2], { c });
    p.block(mat, [t, h, z * 2 - t * 2], [x - t / 2, y, 0], { c });
    p.block(mat, [t, h, z * 2 - t * 2], [-x + t / 2, y, 0], { c });
  };
  // 匣脚占着四角：脚线、海水那一道只在两脚之间
  const between = (mat: THREE.Material, out: number, y: number, h: number, t: number, c = 0.02) => {
    const [x, z] = [HX + out, HZ + out];
    const [lx, lz] = [(PX - 0.225) * 2, (PZ - 0.225) * 2];
    for (const s of [-1, 1]) {
      p.block(mat, [lx, h, t], [0, y, s * (z - t / 2)], { c });
      p.block(mat, [t, h, lz], [s * (x - t / 2), y, 0], { c });
    }
  };
  between(M.woodDark, 0.1, 0.07, 0.12, 0.3);
  between(thin, 0.108, 0.142, 0.014, 0.3, 0.004);
  between(M.woodDark, 0.03, 0.17, 0.06, 0.24);
  between(M.woodDark, 0.045, 0.47, 0.06, 0.24, 0.016);
  between(thin, 0.052, 0.503, 0.012, 0.24, 0.004);
  // 压檐：两层木线夹一道铜槽，灯就嵌在槽里
  ring(M.woodDark, HX + 0.05, HZ + 0.05, 1.535, 0.07, 0.2, 0.018);
  ring(thin, HX + 0.058, HZ + 0.058, 1.575, 0.012, 0.2, 0.004);
  ring(M.bronzeDark, HX + 0.02, HZ + 0.02, 1.64, 0.13, 0.12, 0.01);
  ring(thin, HX + 0.07, HZ + 0.07, 1.708, 0.012, 0.2, 0.004);
  ring(M.woodDark, HX + 0.09, HZ + 0.09, 1.757, 0.086, 0.24, 0.022);
  // 肚里是暗的：洞里看过去不露天
  p.add(M.iron, new THREE.BoxGeometry(HX * 2 - 0.9, TOP - 0.2, HZ * 2 - 0.9), place([0, TOP / 2, 0]));
  for (const s of [-1, 1]) {
    p.add(M.iron, new THREE.BoxGeometry(PLATE_W.s, 0.03, 0.5), place([0, Y0 - 0.02, s * (HZ - 0.25)]));
    p.add(M.iron, new THREE.BoxGeometry(PLATE_W.s, 0.03, 0.5), place([0, Y1 + 0.02, s * (HZ - 0.25)]));
    p.add(M.iron, new THREE.BoxGeometry(0.5, 0.03, PLATE_W.e), place([s * (HX - 0.25), Y0 - 0.02, 0]));
    p.add(M.iron, new THREE.BoxGeometry(0.5, 0.03, PLATE_W.e), place([s * (HX - 0.25), Y1 + 0.02, 0]));
  }
  // 四角：柱头、柱础、铜包角
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const at = (y: number): P3 => [sx * PX, y, sz * PZ];
      p.turned(M.bronze, [[0, 0], [0.2, 0], [0.215, 0.02], [0.215, 0.05], [0.19, 0.07], [0.165, 0.1], [0.16, 0.13], [0, 0.13]], at(FOOT - 0.12), 'y', 32);
      p.hoop(M.gold, 0.168, 0.012, at(FOOT + 0.01), 'y', 32, 6);
      p.turned(M.bronze, [[0, 0], [0.15, 0], [0.16, 0.02], [0.17, 0.06], [0.2, 0.09], [0.205, 0.12], [0, 0.12]], at(1.4), 'y', 32);
      p.hoop(M.gold, 0.17, 0.011, at(1.405), 'y', 32, 6);
      p.block(M.bronze, [0.4, 0.27, 0.4], [sx * (PX - 0.055), 1.655, sz * (PZ - 0.055)], { c: 0.024 });
      for (const oy of [-0.07, 0.07])
        for (const o of [-0.08, 0.08]) {
          p.nail(M.gold, 0.022, [sx * (PX - 0.055 + o), 1.655 + oy, sz * (PZ + 0.145)], 'z', sz);
          p.nail(M.gold, 0.022, [sx * (PX + 0.145), 1.655 + oy, sz * (PZ - 0.055 + o)], 'x', sx);
        }
    }
  p.build(root);
  // 海水：四条，贴图横着接过去
  const strip = (w: number, seed: number) => {
    const g = new THREE.PlaneGeometry(w, 0.25);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 1.0 + seed, uv.getY(i));
    return new THREE.Mesh(g, wave);
  };

  // ---------------------------------------------------------------- 四个面
  const faces = {} as Record<Side, THREE.Group>;
  const at: Record<Side, [number, number, number]> = { s: [0, HZ, 0], n: [0, -HZ, Math.PI], w: [HX, 0, Math.PI / 2], e: [-HX, 0, -Math.PI / 2] };
  for (const [k, [x, z, ry]] of Object.entries(at) as [Side, [number, number, number]][]) {
    const f = (faces[k] = new THREE.Group());
    f.position.set(x, 0, z);
    f.rotation.y = ry;
    root.add(f);
    const m = strip((k === 's' || k === 'n' ? PX : PZ) * 2 - 0.45, k === 's' ? 0.1 : k === 'n' ? 0.45 : k === 'e' ? 0.7 : 0.25);
    m.position.set(0, 0.32, 0.062);
    m.receiveShadow = true;
    f.add(m);
  }

  // ---------------------------------------------------------------- 铜柱（会转）
  const post = twistedPost(0.115, TOP - FOOT + 0.14);
  const posts = new THREE.InstancedMesh(post, M.bronze, 4);
  posts.castShadow = posts.receiveShadow = true;
  const mtx = new THREE.Matrix4();
  const spin = (a: number) => {
    let i = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) posts.setMatrixAt(i++, mtx.makeRotationY(a * sx * sz).setPosition(sx * PX, FOOT - 0.13, sz * PZ));
    posts.instanceMatrix.needsUpdate = true;
  };
  spin(0);
  root.add(posts);

  // ---------------------------------------------------------------- 匣脚：原来长在匣子身上的四只，升的时候留在案上
  const feet: THREE.Object3D[] = [];
  for (const o of ctx.box.children)
    if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.type === 'LatheGeometry' && Math.abs(Math.abs(o.position.x) - PX) < 1e-3 && Math.abs(Math.abs(o.position.z) - PZ) < 1e-3) feet.push(o);

  // ---------------------------------------------------------------- 一圈小灯：从东面当中起，往北、往西、往南绕回来
  const spots: THREE.Vector3[] = [];
  {
    const [x, z] = [HX + 0.045, HZ + 0.045];
    // 东面 z：0 → −z；北面 x：−x → +x；西面 z：−z → +z；南面 x：+x → −x；东面 z：+z → 0
    const path: [number, number, number, number, number][] = [
      [-x, 0, -x, -PLATE_W.e / 2, 5],
      [-PLATE_W.n / 2, -z, PLATE_W.n / 2, -z, 14],
      [x, -PLATE_W.w / 2, x, PLATE_W.w / 2, 10],
      [PLATE_W.s / 2, z, -PLATE_W.s / 2, z, 14],
      [-x, PLATE_W.e / 2, -x, 0, 5],
    ];
    for (const [ax, az, bx, bz, n] of path) for (let i = 0; i < n; i++) spots.push(new THREE.Vector3(ax + ((bx - ax) * (i + 0.5)) / n, 1.64, az + ((bz - az) * (i + 0.5)) / n));
  }
  const cups = new THREE.InstancedMesh(new THREE.SphereGeometry(0.044, 12, 8), M.gold, spots.length);
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }), spots.length);
  spots.forEach((s, i) => {
    cups.setMatrixAt(i, mtx.makeScale(1, 1, 1).setPosition(s.x - Math.sign(s.x) * (Math.abs(s.x) > HX ? 0.03 : 0), s.y, s.z - Math.sign(s.z) * (Math.abs(s.z) > HZ ? 0.03 : 0)));
    beads.setMatrixAt(i, mtx.makeTranslation(s.x, s.y, s.z));
  });
  root.add(cups, beads);
  const cold = new THREE.Color(0.055, 0.045, 0.04);
  const hot = new THREE.Color(2.6, 1.35, 0.5);
  const c = new THREE.Color();
  let lit = -1;
  const lamps = (n: number) => {
    if (Math.abs(n - lit) < 1e-3) return;
    lit = n;
    for (let i = 0; i < spots.length; i++) beads.setColorAt(i, c.copy(cold).lerp(hot, THREE.MathUtils.clamp(n - i, 0, 1)));
    beads.instanceColor!.needsUpdate = true;
  };
  lamps(0);

  const out: Base8 = {
    root,
    faces,
    jin,
    onSole: () => {},
    lift(k) {
      out.onSole(FOOT - 0.12 + LIFT * k);
      ctx.box.position.y = LIFT * k;
      for (const f of feet) f.position.y = -LIFT * k;
      root.visible = k > 0.001 || root.position.y > 0.001;
    },
    drop(k) {
      root.position.y = 0.3 * k;
      root.visible = true;
    },
    spin,
    gild(edge, keep) {
      uni.uGild.value.set(edge, keep);
    },
    lamps,
    lampCount: spots.length,
  };
  return out;
}
