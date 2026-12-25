import * as THREE from 'three';
import type { ItemDef } from '../items';
import { canvasTex, type Mats } from '../mats';
import { bent, Pile, place, plate, ruyi, sheet, turnedGeometry, type P3 } from './craft5';
import { lacOf } from './lac5';
import { STRUT } from './size5';
import { loft } from '../level3/craft3';

/**
 * 奁上拆散了的五样零件，和第八关来取的玉鸟。藏着的、拿在手里的、装回去的是同一件：都从这里造，尺寸就是奁上的尺寸。
 */

/** 圆玉多大 */
export const YU = { r: 0.27, t: 0.085, bar: 0.2 };

/** 圆玉：青白玉的一枚圆饼，面上一圈卷云、当中一朵花心；背后横着一根铜条，两头各开一道槽 */
export function buildYu(m: Mats): THREE.Group {
  const { jade, gold, bronze } = lacOf(m);
  const g = new THREE.Group();
  const p = new Pile();
  const { r, t } = YU;
  p.add(jade, turnedGeometry([[0, 0], [r - 0.02, 0], [r, 0.02], [r, t - 0.03], [r - 0.02, t - 0.008], [r - 0.05, t], [r - 0.062, t - 0.014], [r - 0.078, t - 0.014], [r - 0.09, t], [0.1, t + 0.014], [0.088, t - 0.002], [0.07, t - 0.002], [0.055, t + 0.02], [0, t + 0.03]], 48).rotateX(Math.PI / 2));
  // 八朵小卷云，绕着花心
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pts: P3[] = Array.from({ length: 9 }, (_, k) => {
      const q = (k / 8) * 4.6;
      const d = 0.034 * (1 - k / 11);
      return [Math.cos(q) * d, Math.sin(q) * d, 0];
    });
    p.add(jade, bent(pts, 0.009, 16, 5), place([Math.cos(a) * 0.137, Math.sin(a) * 0.137, t + 0.006], [0, 0, a + 0.4]));
  }
  // 掐一圈金丝；背后的铜条
  p.hoop(gold, r - 0.004, 0.008, [0, 0, t * 0.42], 'z', 48, 6);
  p.block(bronze, [YU.bar * 2, 0.085, 0.045], [0, 0, -0.026], { c: 0.008 });
  for (const s of [-1, 1]) p.block(bronze, [0.05, 0.12, 0.05], [s * (YU.bar - 0.03), 0, -0.026], { c: 0.008 });
  p.nail(gold, 0.022, [0, 0, t + 0.026], 'z');
  // 边上嵌着一颗铜点：转了多少，看它走到哪儿
  p.hoop(bronze, 0.03, 0.007, [0, r - 0.05, t + 0.002], 'z', 24, 6);
  p.nail(gold, 0.026, [0, r - 0.05, t], 'z');
  p.build(g);
  g.add(rust(r, t));
  return g;
}
/** 玉上一片糖色的沁，从铜点那头往一边晕开：一圈纹样都一样，全靠它认得出方向 */
function rust(r: number, t: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d')!;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // 横着是绕圈，竖着是从边到心
  for (let i = 0; i < 230; i++) {
    const [u, v] = [rnd(), rnd() ** 1.5];
    const k = Math.sin(u * Math.PI) ** 0.8 * (1 - v * 0.75);
    const q = 9 + 20 * rnd();
    const a = x.createRadialGradient(u * 256, 128 - v * 118, 0, u * 256, 128 - v * 118, q);
    const tone = rnd() < 0.3 ? '74,26,10' : rnd() < 0.5 ? '150,72,22' : '116,46,16';
    a.addColorStop(0, `rgba(${tone},${0.62 * k})`);
    a.addColorStop(1, `rgba(${tone},0)`);
    x.fillStyle = a;
    x.fillRect(0, 0, 256, 128);
  }
  const line = [[0.1, t + 0.014], [r - 0.09, t], [r - 0.078, t - 0.014], [r - 0.062, t - 0.014], [r - 0.05, t], [r - 0.02, t - 0.008], [r, t - 0.03], [r, 0.02]].reverse().map(([a, b]) => new THREE.Vector2(a + 0.0015, b + 0.0015));
  const geo = new THREE.LatheGeometry(line, 40, Math.PI * 0.72, Math.PI * 0.86).rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, roughness: 0.42, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.receiveShadow = true;
  return m;
}

/** 提环两只脚的间距 */
export const RING_W = 0.4;
/** 提环：扁铜弯的一只，两头往里折，折进环座的眼里。挂着：环脚在 (±RING_W/2, 0, 0)，环身往下垂 */
export function buildHuan(m: Mats): THREE.Group {
  const { bronze, gold } = lacOf(m);
  const g = new THREE.Group();
  const p = new Pile();
  const w = RING_W / 2;
  p.add(bronze, bent([[-w + 0.075, 0, 0], [-w, 0, 0], [-w - 0.05, -0.05, 0], [-w - 0.035, -0.17, 0.004], [-w + 0.05, -0.245, 0.006], [0, -0.262, 0.008], [w - 0.05, -0.245, 0.006], [w + 0.035, -0.17, 0.004], [w + 0.05, -0.05, 0], [w, 0, 0], [w - 0.075, 0, 0]], 0.022, 60, 10));
  for (const s of [-1, 1]) p.ball(gold, 0.032, [s * (w + 0.047), -0.075, 0], [1, 0.7, 1]);
  p.ball(bronze, 0.036, [0, -0.262, 0.008], [1.7, 0.85, 1]);
  p.build(g);
  return g;
}

/** 抽屉的钮：花瓣底托，鼓肚的钮，背后一只方脚。钮朝 +z，方脚伸进 −z */
export function buildNiu(m: Mats): THREE.Group {
  const { bronze, gold } = lacOf(m);
  const g = new THREE.Group();
  const p = new Pile();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.ball(bronze, 0.052, [Math.cos(a) * 0.055, Math.sin(a) * 0.055, 0.004], [1, 1, 0.3]);
  }
  p.turned(bronze, [[0, -0.1], [0.04, -0.1], [0.036, -0.075], [0.026, -0.05], [0.03, -0.028], [0.055, -0.008], [0.068, 0.02], [0.062, 0.046], [0.04, 0.062], [0, 0.068]], [0, 0, 0.1], 'z', 28);
  p.hoop(gold, 0.066, 0.007, [0, 0, 0.12], 'z', 28, 6);
  p.nail(gold, 0.02, [0, 0, 0.165], 'z');
  p.block(bronze, [0.06, 0.06, 0.12], [0, 0, -0.055], { c: 0.005 });
  p.build(g);
  return g;
}

/** 撑杆：上头一只扁圆榫（带销眼），下头分两爪的铜脚。榫在原点，杆往 −z 伸出去，长 STRUT.len */
export function buildCheng(m: Mats): THREE.Group {
  const { bronze, gold } = lacOf(m);
  const g = new THREE.Group();
  const p = new Pile();
  const L = STRUT.len;
  p.rod(bronze, 0.062, 0.05, [0, 0, 0], 'x', 24);
  p.rod(gold, 0.026, 0.066, [0, 0, 0], 'x', 14);
  // 竹节一样的杆
  p.turned(bronze, [[0.02, 0.05], [0.03, 0.07], [0.022, 0.1], [0.024, L * 0.34], [0.034, L * 0.36], [0.034, L * 0.385], [0.024, L * 0.405], [0.024, L * 0.66], [0.034, L * 0.68], [0.034, L * 0.705], [0.024, L * 0.725], [0.022, L - 0.11], [0.034, L - 0.09], [0.034, L - 0.06], [0, L - 0.05]], [0, 0, 0], 'y', 16);
  const rod = p;
  rod.block(bronze, [0.05, 0.075, 0.045], [0, L - 0.03, 0], { c: 0.006 });
  rod.block(gold, [0.054, 0.02, 0.05], [0, L - 0.062, 0], { c: 0.004 });
  const inner = new THREE.Group();
  p.build(inner);
  // 造的时候杆朝 +y，装上去朝 −z
  inner.rotation.x = -Math.PI / 2;
  g.add(inner);
  return g;
}

// =====================================================================
//  荷叶托
// =====================================================================

const LEAVES = 8;
const LEAF_R = 0.335;
const LEAF_0 = 0.075;
/** 叶心离燕尾脚往外多远 */
const OUT = 0.1;
/**
 * 圆荷叶的一瓣（八分之一圈）：根在原点，往 +z 长，叶面朝 +y。
 * 当中一条主脉、两边各一条侧脉都从叶心放出去，近叶缘再分叉；叶缘一起一伏，往上兜，最外一线翻下来。
 */
function leafGeometry(): THREE.BufferGeometry {
  const half = (Math.PI / LEAVES) * 1.1;
  const ridge = (d: number, w: number) => Math.exp(-((d / w) ** 2));
  return sheet((u, v, o) => {
    const lobe = 1 - 0.09 * u ** 4 - 0.018 * Math.cos(u * Math.PI * 3);
    // 离叶心多远；瓣根在离叶心 LEAF_0 的地方
    const r = LEAF_0 * 0.8 + (LEAF_R * lobe - LEAF_0 * 0.8) * v;
    const q = u * half;
    const thick = 0.45 + 0.55 * (1 - v);
    const fork = Math.max(0, v - 0.52) * 0.52;
    const vein = 0.0125 * thick * ridge(u, 0.075)
      + 0.008 * thick * (ridge(Math.abs(u) - 0.52, 0.075) + (v > 0.52 ? ridge(Math.abs(u) - fork, 0.06) + 0.8 * ridge(Math.abs(Math.abs(u) - 0.52) - fork * 0.8, 0.06) : 0))
      + 0.0028 * Math.max(0, Math.cos((v * 9 + Math.abs(u) * 2.2) * Math.PI * 2)) ** 8 * v;
    const bowl = 0.13 * v ** 2.2 - 0.09 * Math.max(0, v - 0.84) ** 1.3;
    const wave = 0.026 * v ** 5 * Math.cos(u * Math.PI);
    o.set(Math.sin(q) * r, bowl + wave + vein - 0.012 * u * u * v, Math.cos(q) * r - LEAF_0);
  }, 26, 22, 0.011);
}

/**
 * 荷叶托：一块燕尾脚（推进镜架下沿的槽里），脚上一只莲蓬，莲蓬四周八瓣合成一张圆荷叶。
 * roll(a)：镜子转的时候，叶子和莲蓬跟着滚；兜着镜子的那一边始终立得高些。
 * open(0) 收拢成一只花苞，open(1) 一瓣瓣张开；靠镜子的几瓣（−z 那边）立得高些，兜住镜子的下沿。
 * 叶心朝 +y，燕尾脚沿 x 推进去。
 */
export function buildHeye(m: Mats): { root: THREE.Group; open(k: number): void; roll(a: number): void } {
  const { bronze, gold } = lacOf(m);
  const root = new THREE.Group();
  const p = new Pile();
  // 燕尾：上窄下宽
  p.block(bronze, [0.46, 0.07, 0.13], [0, -0.035, 0], { c: 0.006, shape: (v) => { v.z *= v.y > -0.03 ? 0.72 : 1; } });
  p.block(bronze, [0.5, 0.03, 0.17], [0, 0.015, 0], { c: 0.006 });
  // 叶柄往外弯出来一截：镜子的下沿正好搁在叶子和槽当中
  p.block(bronze, [0.11, 0.045, 0.2], [0, 0.045, OUT / 2], { c: 0.012 });
  p.build(root);
  const whirl = new THREE.Group();
  whirl.position.z = OUT;
  root.add(whirl);
  const pod = new Pile();
  pod.turned(bronze, [[0.02, 0.03], [0.05, 0.03], [0.055, 0.06], [0.042, 0.09], [0.075, 0.125], [0.088, 0.15], [0.08, 0.165], [0, 0.17]], [0, 0, 0], 'y', 28);
  pod.hoop(gold, 0.083, 0.006, [0, 0.153, 0], 'y', 32, 6);
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = i ? 0.048 : 0;
    pod.nail(gold, 0.013, [Math.cos(a) * r, 0.168, Math.sin(a) * r], 'y');
  }
  pod.build(whirl);
  // 叶子是起了一层青锈的铜
  const skin = (bronze as THREE.MeshPhysicalMaterial).clone();
  skin.color.multiply(new THREE.Color(0.3, 0.5, 0.33));
  skin.roughness = Math.min(1, skin.roughness * 1.25);
  const leaf = leafGeometry();
  const hinges = Array.from({ length: LEAVES }, (_, i) => {
    const a = (i / LEAVES) * Math.PI * 2;
    const turn = new THREE.Group();
    turn.rotation.y = a;
    const h = new THREE.Group();
    const q = new THREE.Mesh(leaf, skin);
    q.castShadow = q.receiveShadow = true;
    h.add(q);
    turn.add(h);
    whirl.add(turn);
    return { h, a, odd: i % 2 };
  });
  let spread = 0;
  const open = (all: number) => {
    spread = all;
    hinges.forEach(({ h, a, odd }) => {
      // 靠镜子有几成（正对镜子 1，背着 0）
      const near = (1 - Math.cos(a + whirl.rotation.y)) / 2;
      // 从外沿那一瓣起，往镜子那边一瓣接一瓣
      const t = THREE.MathUtils.clamp((all - near * 0.45) / 0.55, 0, 1);
      h.position.set(0, 0.123 + 0.004 * odd, LEAF_0 * (0.35 + 0.65 * t));
      h.rotation.x = -(1.34 - 0.08 * odd) * (1 - t) - (0.02 + 0.3 * near ** 2) * t;
      h.scale.set(0.5 + 0.5 * t, 0.8 + 0.2 * t, 1);
    });
  };
  open(0);
  const roll = (a: number) => {
    whirl.rotation.y = a;
    open(spread);
  };
  return { root, open, roll };
}

// =====================================================================
//  玉鸟
// =====================================================================

/** 一只小玉鸟，栖在一小截铜枝上，回着头。高约 0.42 */
export function buildNiao(m: Mats): THREE.Group {
  const { jade, bronze, gold } = lacOf(m);
  const g = new THREE.Group();
  const p = new Pile();
  // 身子到尾：一条脊蒙过去
  p.add(jade, loft([[0.17, 0.2, 0.012, 0.012], [0.15, 0.185, 0.055, 0.05], [0.09, 0.165, 0.086, 0.074], [0.0, 0.15, 0.096, 0.084], [-0.09, 0.142, 0.072, 0.066], [-0.17, 0.138, 0.036, 0.046], [-0.28, 0.13, 0.016, 0.04], [-0.38, 0.115, 0.008, 0.026]], 18, 5));
  // 头：回着，看着自己的背
  const head = new THREE.Matrix4().makeRotationY(0.5).setPosition(0.13, 0.3, 0.012);
  const h = new Pile();
  h.add(jade, new THREE.SphereGeometry(0.062, 20, 14), place([0, 0, 0], [0, 0, 0], [1.08, 0.95, 0.92]));
  h.add(jade, new THREE.ConeGeometry(0.02, 0.06, 10), place([0.078, -0.008, 0], [0, 0, -Math.PI / 2 - 0.1]));
  for (const s of [-1, 1]) h.add(gold, new THREE.SphereGeometry(0.0085, 8, 6), place([0.03, 0.016, s * 0.052]));
  const hg = new THREE.Group();
  h.build(hg);
  hg.applyMatrix4(head);
  g.add(hg);
  p.add(jade, loft([[0.1, 0.19, 0.06, 0.055], [0.125, 0.245, 0.044, 0.044], [0.132, 0.295, 0.042, 0.044]], 14, 4));
  // 冠羽、收着的翅、尾上的长翎
  for (const [a, l] of [[2.5, 0.085], [2.2, 0.07], [2.85, 0.07]] as const) p.add(jade, sheet((u, v, o) => o.set(0.11 + Math.cos(a) * l * v - u * 0.008 * Math.sin(Math.PI * v), 0.345 + Math.sin(a) * l * v + 0.02 * v, u * 0.012 * Math.sin(Math.PI * v)), 4, 6, 0.008));
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const y = 0.205 - i * 0.026;
      p.add(jade, sheet((u, v, o) => {
        const w = 0.034 * Math.sin(Math.PI * (0.12 + 0.86 * v)) ** 0.7;
        o.set(0.09 - 0.012 * i - (0.23 + 0.02 * i) * v, y - 0.028 * v + u * w, s * (0.074 + 0.018 * Math.sin(Math.PI * v) - 0.045 * v ** 2 + 0.004 * i));
      }, 6, 10, 0.013));
    }
  for (const k of [-1, 0, 1]) p.add(jade, sheet((u, v, o) => o.set(-0.2 - 0.27 * v, 0.142 - 0.02 * v + 0.06 * v * v - Math.abs(k) * 0.012, k * (0.02 + 0.06 * v) + u * 0.022 * Math.sin(Math.PI * (0.2 + 0.75 * v))), 6, 10, 0.01));
  // 铜枝
  p.add(bronze, bent([[-0.17, 0.035, 0.06], [-0.05, 0.05, 0.01], [0.07, 0.045, -0.01], [0.2, 0.07, -0.07]], 0.017, 20, 7));
  for (const s of [-1, 1]) p.add(gold, bent([[0.02, 0.09, s * 0.03], [0.02, 0.062, s * 0.034], [0.045, 0.058, s * 0.02]], 0.007, 10, 5));
  p.add(bronze, plate(ruyi(0.09, 0.1, 0.12), 0.012), place([0.19, 0.066, -0.066], [-0.6, 0.4, -0.7]));
  p.build(g);
  return g;
}

const tilt = (o: THREE.Object3D, x: number, y: number, z = 0): THREE.Object3D => {
  o.rotation.set(x, y, z);
  return new THREE.Group().add(o);
};

export const ITEMS5: Record<string, ItemDef> = {
  yu5: { id: 'yu5', name: '圆玉', desc: '一枚青白玉的圆钮，面上一圈卷云。背后横着一根铜条，两头都开着槽，像是要接上什么。', build: (m) => tilt(buildYu(m), -0.25, 0.5) },
  huan5: { id: 'huan5', name: '铜提环', desc: '一只扁铜弯的提环，两头往里折。磨得发亮，用过很多年。', build: (m) => tilt(buildHuan(m), 0, 0.45) },
  niu5: { id: 'niu5', name: '铜钮', desc: '一只抽屉上的铜钮，托着六瓣小花。背后的脚是方的。', build: (m) => tilt(buildNiu(m), 0.3, 0.75) },
  cheng5: { id: 'cheng5', name: '撑杆', desc: '一根竹节样的铜杆。一头是圆榫，一头是方脚。', examine: { scale: 1.25 }, build: (m) => tilt(buildCheng(m), 0.5, 1.0) },
  heye5: {
    id: 'heye5',
    name: '荷叶托',
    desc: '八片铜荷叶收拢着，叶脉一根根凸起来。底下的脚上窄下宽，要顺着槽推进去。',
    build: (m) => {
      const h = buildHeye(m);
      h.open(0.35);
      return tilt(h.root, 0.15, 0.4);
    },
  },
  niao8: { id: 'niao8', name: '玉鸟', desc: '一只青白玉的小鸟，栖在铜枝上。镜奁里的荷叶托着它。', build: (m) => tilt(buildNiao(m), 0.12, -0.5) },
};
