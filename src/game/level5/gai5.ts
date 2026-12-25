import * as THREE from 'three';
import { paramAlong, type DragCtx } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { buildLens } from '../items';
import { canvasTex, variant } from '../mats';
import { Pile, place, plate, ruyi, shell, slab, strap, type Level } from './craft5';
import { padBox, type L5Env } from './env5';
import { castMotif } from './flower5';
import { onFace, type Lac } from './lac5';
import { hingeLeaf, Y90 } from './lian5';
import { L5_FLAG } from './logic';
import { INNER, PATCH } from './paint5';
import { D, HINGE, LENS_K, LID, POOL, R, RING, TOP, W, WALL } from './size5';

/**
 * 盖子：盝顶，黑漆描金，盖顶一只圆池、四条铜带扣着盖沿；盖里朱漆，银片贴的花枝，当中一圈青白玉，圈里一块能转开的漆饼。
 * 盖自己的坐标：原点在合页，z 往前 0..D，y 往上；开着的时候绕 x 往后翻。
 */
export interface Gai {
  /** 合页 */
  pivot: THREE.Group;
  /** 掀到多少（弧度）。0 合严，LID.jar 顶着一条缝，LID.open 撑住 */
  set(a: number): void;
  now(): number;
  /** 四片花瓣翻开多少，0..1 */
  petals(k: number[]): void;
  /** 盖里那块漆饼：转 turn（0..1 是四分之一圈），再像表盖一样荡开 swing（0..1） */
  disc(turn: number, swing: number): void;
  /** 师父那张字条，点它读 */
  slip: THREE.Object3D;
  /** 圈里的光挂在这儿：花影、反光 */
  ring: THREE.Group;
  /** 玉圈和银片亮起来多少 */
  shine(k: number): void;
  pool: THREE.Object3D;
  /** 撑盖的铜条，挂在奁身上 */
  stay: THREE.Group;
}

const at = (out: number, y: number): Level => ({ w: W + out * 2, d: D + out * 2, r: Math.max(0.06, R + out * 0.55), y });

export function buildGai(lac: Lac): Gai {
  const { black, red, gild, bronze, gold, jade } = lac;
  const pivot = new THREE.Group();
  pivot.position.set(...HINGE);
  const body = new THREE.Group();
  body.position.z = D / 2;
  pivot.add(body);
  const p = new Pile();

  // ---- 盖沿：回纹一圈，上下线脚
  const rimAt = (y: number, out = 0): Level => ({ w: W + out * 2, d: D + out * 2, r: R + out, y });
  const pitch = PATCH.rim.w / 13;
  const units = (len: number) => Math.max(1, Math.round(len / pitch));
  for (const [seg, len] of [[0, W - R * 2], [1, R * Y90], [2, D - R * 2], [3, R * Y90], [4, W - R * 2], [5, R * Y90], [6, D - R * 2], [7, R * Y90]] as const) {
    // 一段回纹最多十三个，长边分两截
    const n = units(len);
    const parts = Math.ceil(n / 13);
    for (let i = 0; i < parts; i++) {
      const [a, b] = [Math.floor((n * i) / parts), Math.floor((n * (i + 1)) / parts)];
      const g = shell([rimAt(0.045), rimAt(LID.rim - 0.05)], { only: [seg], uv: ({ s, t }) => [s, t] });
      const uv = g.attributes.uv as THREE.BufferAttribute;
      if (parts > 1) {
        // 直边：按截裁开
        const pos = g.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) {
          const s = uv.getX(k) ? b / n : a / n;
          const horizontal = seg % 4 === 0;
          const half = len / 2;
          const v = (-half + len * s) * (seg === 0 || seg === 6 ? 1 : -1);
          if (horizontal) pos.setX(k, v);
          else pos.setZ(k, v);
        }
      }
      p.add(gild, onFace(g, 'rim', (k) => [uv.getX(k) * (b - a) * pitch, uv.getY(k) * PATCH.rim.h]));
    }
  }
  p.add(black, shell([{ ...rimAt(0), w: W - 0.24, d: D - 0.24, r: R - 0.12 }, rimAt(0, 0.008), rimAt(0.012, 0.022), rimAt(0.034, 0.022), rimAt(0.047, 0)], { worn: (r) => (r === 1 || r === 3 ? 1 : 0) }));
  p.add(black, shell([rimAt(LID.rim - 0.052, 0), rimAt(LID.rim - 0.036, 0.03), rimAt(LID.rim - 0.008, 0.036), rimAt(LID.rim + 0.012, 0.022), at(0, LID.rim + 0.03)], { worn: (r) => (r === 1 ? 1 : 0) }));
  p.add(gold, shell([rimAt(LID.rim - 0.03, 0.033), rimAt(LID.rim - 0.024, 0.041), rimAt(LID.rim - 0.016, 0.041), rimAt(LID.rim - 0.01, 0.034)], { soft: true }));

  // ---- 盝顶：四面坡，微微鼓着
  const slope: Level[] = [[0, LID.rim + 0.03], [-0.12, 0.585], [-0.29, 0.745], [-0.46, 0.85], [-LID.inset, 0.905]].map(([o, y]) => at(o, y));
  // 每段各用自己的一幅画
  const cut = (seg: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7) => shell(slope, { soft: true, only: [seg], uv: ({ s, t, row }) => [s, (row + t) / (slope.length - 1)] });
  for (const seg of [0, 1, 2, 3, 4, 5, 6, 7] as const) {
    const g = cut(seg);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const f = seg % 2 ? 'plain' : seg % 4 ? 'side' : 'slope';
    // 坡面往上收窄：画照实际的宽窄贴，不跟着挤
    const pos = g.attributes.position as THREE.BufferAttribute;
    p.add(gild, onFace(g, f, (i) => {
      if (seg % 2) return [uv.getX(i) * PATCH[f].w, uv.getY(i) * PATCH[f].h];
      const x = seg === 0 ? pos.getX(i) : seg === 4 ? -pos.getX(i) : seg === 2 ? -pos.getZ(i) : pos.getZ(i);
      return [PATCH[f].w / 2 + x, uv.getY(i) * PATCH[f].h];
    }));
  }
  const y1 = LID.high;
  p.add(black, shell([at(-LID.inset, 0.9), at(-LID.inset + 0.018, 0.912), at(-LID.inset + 0.018, y1 - 0.012), at(-LID.inset, y1)], { worn: () => 1 }));
  const flat = at(-LID.inset, y1);
  p.add(gild, onFace(slab(flat, { hole: { r: POOL.r + 0.05 }, seg: 64 }), 'top', (i, q) => [PATCH.top.w / 2 + q.getX(i), PATCH.top.h / 2 - q.getZ(i)]));

  // ---- 圆池：铜唇，直壁，底上刻着一只反的鸟
  p.turned(bronze, [[POOL.r + 0.085, 0.92], [POOL.r + 0.085, y1 + 0.022], [POOL.r + 0.07, y1 + 0.034], [POOL.r + 0.02, y1 + 0.034], [POOL.r, y1 + 0.02], [POOL.r, y1 - POOL.deep], [0, y1 - POOL.deep]], [0, 0, 0], 'y', 72);
  p.hoop(gold, POOL.r + 0.05, 0.009, [0, y1 + 0.035, 0], 'y', 72, 6);
  for (let i = 0; i < 24; i++) p.nail(gold, 0.01, [Math.cos((i / 24) * 6.283) * (POOL.r + 0.072), y1 + 0.033, Math.sin((i / 24) * 6.283) * (POOL.r + 0.072)], 'y');
  {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    g.translate(256, 256);
    // 反的：和镜背合上，一凸一凹
    g.scale(-1, 1);
    castMotif(g, '日', 256 * 0.83, 'rgba(34,21,10,0.9)', 'rgba(8,5,3,0.95)', 'rgba(222,170,92,0.9)');
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, metalness: 0.7, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
    m.scale.setScalar(0.385 * LENS_K * 2);
    m.position.y = y1 - POOL.deep + 0.002;
    m.receiveShadow = true;
    body.add(m);
  }

  // ---- 四条铜带：从池边顺坡下来，到盖沿。末端的花瓣另做，能翻
  const half = [D / 2, W / 2, D / 2, W / 2];
  const petals: { h: THREE.Group; sign: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const e = half[i];
    const lift = 0.008;
    const path: [number, number][] = [[y1 + lift, POOL.r + 0.08], [y1 + lift, e - LID.inset + 0.01], [0.85 + lift * 1.6, e - 0.46 + 0.012], [0.745 + lift * 1.6, e - 0.29 + 0.014], [0.585 + lift, e - 0.12 + 0.018], [LID.rim + 0.045, e + 0.02], [LID.rim - 0.006, e + 0.042]];
    const g = strap(path, (k) => 0.17 + 0.05 * Math.cos(k * Math.PI * 2) ** 2, 0.016);
    const m = place([0, 0, 0], [0, i * Y90, 0]);
    p.add(bronze, g, m);
    // 带上三颗钉、当中一道掐金
    for (const [y, z] of [[y1 + 0.02, e - LID.inset - 0.1], [0.8, e - 0.36], [0.66, e - 0.2]] as const) p.add(gold, new THREE.SphereGeometry(0.017, 10, 6), m.clone().multiply(place([0, y + 0.01, z + 0.01])));
    // 合页筒
    p.add(bronze, new THREE.CylinderGeometry(0.022, 0.022, 0.2, 12).rotateZ(Y90), m.clone().multiply(place([0, LID.rim - 0.02, e + 0.052])));
    // 花瓣：如意头，扣过盖沿、压在奁身的上口外头
    const turn = new THREE.Group();
    turn.rotation.y = i * Y90;
    const h = new THREE.Group();
    h.position.set(0, LID.rim - 0.02, e + 0.05);
    turn.add(h);
    body.add(turn);
    const q = new Pile();
    const L = LID.rim + 0.16;
    q.add(bronze, plate(ruyi(0.34, L, 0.5), 0.02, { bevel: 0.006 }), place([0, 0, 0.004], [0, 0, Math.PI]));
    q.add(bronze, plate(ruyi(0.17, L * 0.46, 0.4), 0.008, { bevel: 0.003 }), place([0, -L * 0.36, 0.024], [0, 0, Math.PI]));
    q.ball(bronze, 0.026, [0, -L * 0.86, 0.03], [1, 1, 0.7]);
    // 花瓣背后的钩：扣在奁身上口的线脚底下
    q.block(bronze, [0.1, 0.03, 0.05], [0, -L + 0.07, -0.012], { c: 0.006 });
    q.build(h);
    petals.push({ h, sign: 1 });
  }

  // ---- 盖里：四壁朱漆，顶上一块平板
  const inner = (y: number): Level => ({ w: W - 0.24, d: D - 0.24, r: R - 0.12, y });
  p.add(red, shell([inner(0), inner(LID.deep)], { inside: true, n: 8 }));
  p.add(gold, shell([inner(0.004), { ...inner(0.004), w: W - 0.262, d: D - 0.262 }, { ...inner(0.018), w: W - 0.262, d: D - 0.262 }, inner(0.018)], { inside: true }));
  p.add(red, slab(inner(LID.deep), { down: true, hole: { r: RING.r0 + 0.02, z: RING.z - D / 2 } }));
  {
    const f = PATCH.inner;
    const s = new THREE.Shape();
    const [hw, hh] = [f.w / 2, f.h / 2];
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh);
    s.lineTo(-hw, hh);
    s.closePath();
    const h = new THREE.Path();
    h.absarc(INNER.cx, INNER.cy, RING.r0 + 0.02, 0, Math.PI * 2, true);
    s.holes.push(h);
    // 画的上边朝着盖的前沿：掀开以后正好是上
    p.add(gild, onFace(new THREE.ShapeGeometry(s, 72), 'inner', (i, q) => [q.getX(i) + hw, q.getY(i) + hh]), place([0, LID.deep - 0.003, 0], [Y90, 0, 0]));
    // 玉圈后头的窝：放字条的地方
    // 从盖里往外看，看见的是这只窝的里壁和底：轮廓照这个次序走，面才朝里
    const r = RING.r0 + 0.02;
    p.turned(red, [[0, LID.deep + 0.12], [r - 0.03, LID.deep + 0.12], [r, LID.deep + 0.09], [r, LID.deep - 0.002]], [0, 0, RING.z - D / 2], 'y', 72);
    // 底板：一整块朱漆，四边比窝大，后头再也透不过去
    p.block(red, [r * 2 + 0.3, 0.04, r * 2 + 0.3], [0, LID.deep + 0.145, RING.z - D / 2], { c: 0.006 });
    for (const [q, t] of [[r - 0.1, 0.007], [r - 0.14, 0.004]]) p.hoop(gold, q, t, [0, LID.deep + 0.117, RING.z - D / 2], 'y', 72, 6);
  }
  // 一圈青白玉：八段，段和段之间一枚金卡子
  const RZ = RING.z - D / 2;
  const jadeOwn = variant(jade, {});
  const ringGeo = new Pile();
  ringGeo.turned(jadeOwn, [[RING.r0, 0], [RING.r0, -0.03], [RING.r0 + 0.018, -0.046], [RING.r1 - 0.018, -0.046], [RING.r1, -0.03], [RING.r1, 0]], [0, LID.deep, RZ], 'y', 96);
  const [ringMesh] = ringGeo.build(body);
  ringMesh.castShadow = false;
  // 卡子磨得哑：平平的一片对着灯，亮了会白成一块
  const clasp = variant(gold, { roughness: 0.66, metalness: 0.7 });
  clasp.color.multiplyScalar(0.62);
  for (const r of [RING.r0 - 0.004, RING.r1 + 0.006]) p.hoop(gold, r, 0.009, [0, LID.deep - 0.012, RZ], 'y', 96, 6);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    p.block(clasp, [RING.r1 - RING.r0 + 0.03, 0.02, 0.06], [(Math.cos(a) * (RING.r0 + RING.r1)) / 2, LID.deep - 0.043, RZ + (Math.sin(a) * (RING.r0 + RING.r1)) / 2], { rot: [0, -a, 0], c: 0.005 });
  }

  // ---- 圈里的漆饼：转四分之一圈，像表盖一样往一边荡开
  const discTurn = new THREE.Group();
  discTurn.position.set(0, LID.deep - 0.012, RZ);
  const swing = new THREE.Group();
  swing.position.x = -(RING.r0 - 0.03);
  const face = new THREE.Group();
  swing.add(face);
  const holder = new THREE.Group();
  holder.position.x = RING.r0 - 0.03;
  face.add(holder);
  discTurn.add(swing);
  body.add(discTurn);
  {
    const q = new Pile();
    const r = RING.r0 - 0.012;
    const f = PATCH.inner;
    q.add(gild, onFace(new THREE.CircleGeometry(r, 72), 'inner', (i, a) => [f.w / 2 + INNER.cx + a.getX(i), f.h / 2 + INNER.cy + a.getY(i)]), place([0, 0, 0], [Y90, 0, 0]));
    q.turned(black, [[r, 0], [r, 0.03], [r - 0.02, 0.04], [r - 0.05, 0.04]], [0, 0, 0], 'y', 72);
    // 背面：朱漆，一圈金线
    q.add(red, new THREE.CircleGeometry(r - 0.045, 72), place([0, 0.041, 0], [-Y90, 0, 0]));
    q.hoop(gold, r - 0.09, 0.006, [0, 0.042, 0], 'y', 72, 6);
    q.hoop(gold, r - 0.004, 0.006, [0, 0.002, 0], 'y', 72, 6);
    q.build(holder);
  }
  // 合页
  p.block(clasp, [0.05, 0.03, 0.16], [-(RING.r0 - 0.02), LID.deep - 0.01, RZ], { c: 0.006 });

  // ---- 字条：折着的一张竹纸，压在两道铜夹里
  const slip = new THREE.Group();
  slip.position.set(0, LID.deep + 0.1, RZ);
  {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 720;
    const g = c.getContext('2d')!;
    g.fillStyle = '#d9c69a';
    g.fillRect(0, 0, 512, 720);
    for (let i = 0; i < 240; i++) {
      g.fillStyle = `rgba(110,84,44,${0.02 + 0.05 * Math.abs(Math.sin(i * 3.1))})`;
      g.fillRect(0, i * 3, 512, 1.4);
    }
    // 五行小楷，竖排
    g.fillStyle = 'rgba(40,28,18,0.92)';
    g.font = '500 44px "Kaiti SC","STKaiti","KaiTi",serif';
    g.textAlign = 'center';
    ['自非亭午夜分不见曦月', '正午拿日光照这面镜子', '半夜拿月光照那只匣子', '忘了时辰就听钟'].forEach((l, i) => [...l].forEach((ch, k) => g.fillText(ch, 420 - i * 104, 104 + k * 58)));
    const q = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.15, 1, 8), new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.95, side: THREE.DoubleSide }));
    const pos = q.geometry.attributes.position as THREE.BufferAttribute;
    // 折过三折的纸，还有一点起伏
    for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.012 + 0.018 * Math.abs(Math.sin((pos.getY(i) / 1.15 + 0.5) * Math.PI * 4)));
    q.geometry.computeVertexNormals();
    q.rotation.x = Y90;
    q.receiveShadow = true;
    slip.add(q);
    for (const z of [-0.5, 0.5]) p.block(gold, [1.0, 0.018, 0.05], [0, LID.deep + 0.07, RZ + z], { c: 0.006 });
  }
  body.add(slip);

  // ---- 背后两副云头合页；前沿当中一只提手
  for (const x of [-1.25, 1.25]) {
    p.rod(bronze, 0.04, 0.4, [x, 0.0, -D / 2 - 0.03], 'x', 14);
    for (const s of [-1, 1]) p.nail(gold, 0.028, [x + s * 0.2, 0, -D / 2 - 0.03], 'x', s);
    hingeLeaf(p, lac, [x, 0.03, -D / 2 - 0.002], [0, Math.PI, Y90], 0.34, 0.36);
  }
  p.build(body);

  // ---- 两边撑盖的铜条：两截，中间一个肘
  const LINK = 0.77;
  const A = new THREE.Vector2(TOP - 0.1 - HINGE[1], -0.75 - HINGE[2]);
  const B = { y: 0.2, z: 0.9 };
  const arms = [-1, 1].map((s) => {
    const x = s * (W / 2 - WALL - 0.05);
    return [0, 1].map((k) => {
      const g = new THREE.Group();
      const q = new Pile();
      q.block(bronze, [0.018, 0.06, LINK + 0.05], [0, 0, LINK / 2], { c: 0.005 });
      q.rod(gold, 0.022, 0.05, [0, 0, 0], 'x', 12);
      if (k) q.rod(gold, 0.022, 0.05, [0, 0, LINK], 'x', 12);
      q.build(g);
      g.position.x = x + (k ? s * -0.02 : 0);
      return g;
    });
  });
  const stay = new THREE.Group();
  stay.position.set(...HINGE);
  for (const pair of arms) for (const g of pair) stay.add(g);

  let angle = 0;
  const set = (a: number) => {
    angle = a;
    pivot.rotation.x = -a;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const b = new THREE.Vector2(B.y * c + B.z * s, -B.y * s + B.z * c);
    const d = b.clone().sub(A);
    const len = Math.min(d.length(), LINK * 2 - 1e-4);
    const h = Math.sqrt(Math.max(0, LINK * LINK - (len / 2) ** 2));
    // 肘往前、往下折：盖合着的时候躺在浅盘的边上
    const n = new THREE.Vector2(-d.y, d.x).normalize();
    if (n.y < 0) n.negate();
    const e = A.clone().addScaledVector(d, 0.5).addScaledVector(n, h);
    for (const pair of arms)
      pair.forEach((g, k) => {
        const [from, to] = k ? [e, b] : [A, e];
        g.position.y = from.x;
        g.position.z = from.y;
        g.rotation.x = -Math.atan2(to.x - from.x, to.y - from.y);
      });
  };
  set(LID.jar);

  const ring = new THREE.Group();
  ring.position.set(0, LID.deep - 0.05, RZ);
  ring.rotation.x = Y90;
  body.add(ring);

  const api: Gai = {
    pivot,
    set,
    now: () => angle,
    petals: (k) => petals.forEach(({ h }, i) => (h.rotation.x = -2.5 * (k[i] ?? 0))),
    disc: (t, sw) => {
      discTurn.rotation.y = 0;
      holder.rotation.y = -t * Y90;
      face.rotation.z = 0;
      swing.rotation.z = -sw * 1.95;
    },
    slip,
    ring,
    shine: (k) => {
      jadeOwn.emissiveIntensity = 0.03 + 0.55 * k;
    },
    pool: body,
    stay,
  };
  return api;
}

/** 盖顶的窝、四片花瓣、掀盖 */
export function setupGai(env: L5Env, gai: Gai, o: { settle: (dur: number) => Promise<void> }): void {
  const { ctx, has, active, busy, root } = env;
  const { input, state, sfx, hud, inv, rig, mats } = ctx;
  const F = L5_FLAG;
  const open = has(F.lid);
  gai.petals(has(F.petals) ? [1, 1, 1, 1] : [0, 0, 0, 0]);
  gai.set(open ? LID.open : LID.jar);

  // 合进窝里的那面镜子：平时不在，合的时候才出来
  const lens = new THREE.Group();
  const own = buildLens(mats);
  // buildLens 的镜面朝 +z：转过来，镜背朝下、镜面朝上
  own.rotation.x = -Math.PI / 2;
  own.scale.setScalar(LENS_K);
  lens.add(own);
  lens.visible = false;
  gai.pool.add(lens);

  const hit = padBox(1.5, 0.3, 1.5, [0, LID.high + 0.02, 0], gai.pool);
  input.add(hit, {
    name: '盖顶的圆窝',
    views: ['ding5'],
    enabled: () => active() && !has(F.petals) && !busy.on,
    onClick: () => {
      if (inv.held !== 'lens') {
        sfx.tick(0.6);
        return hud.say(inv.held ? '尺寸不对。圆窝和一面镜子一般大。' : '一只浅浅的圆窝，窝底刻着一只反过来的鸟，和一面镜子一般大。', 4.5);
      }
      inv.use('lens', true);
      state.set(F.petals);
      void press();
    },
  });
  const press = async () => {
    busy.on = true;
    lens.visible = true;
    const y = LID.high - 0.02;
    await tween(0.75, (k) => {
      lens.position.y = y + 1.1 * (1 - k);
      lens.rotation.y = 0.9 * (1 - k);
    }, ease.inOut);
    sfx.clunk(0.5);
    // 往下一压，再一合
    await tween(0.34, (k) => (lens.position.y = y - 0.035 * k), ease.thud);
    sfx.latch();
    jolt(rig, 0.012, 0.2);
    await wait(0.22);
    // 花瓣一片接一片翻开，一片比一片高半声
    const k = [0, 0, 0, 0];
    const all = [0, 1, 2, 3].map(async (i) => {
      await wait(i * 0.2);
      sfx.pluck([523.3, 587.3, 659.3, 784][i], 0.1);
      await tween(0.6, (t) => {
        k[i] = t;
        gai.petals(k);
      }, ease.outBack);
      sfx.tick(0.8);
    });
    await Promise.all(all);
    await tween(0.6, (t) => {
      lens.position.y = y - 0.035 + 1.2 * t;
      lens.rotation.y = -0.7 * t;
      lens.scale.setScalar(1 - 0.5 * t);
    }, ease.in);
    lens.visible = false;
    lens.scale.setScalar(1);
    busy.on = false;
    inv.drop();
    inv.refresh();
    hud.say('镜背和窝底一凸一凹，正好合上。花瓣松开了，盖子掀得动了。', 5);
  };

  // ---- 掀盖：抓着前沿往上，手到哪儿盖到哪儿；过了一半自己走完，撑条拉直那一下一顿
  const grip = padBox(W + 0.3, 0.6, 0.7, [0, 0.2, D / 2 - 0.1], gai.pool);
  const edge = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let p0 = 0;
  let a0 = 0;
  let held = false;
  const settle = async (to: number) => {
    busy.on = true;
    const from = gai.now();
    if (to > LID.jar) {
      state.set(F.lid);
      sfx.creak5(0.9);
      const dur = 1.5 * (1 - from / to) + 0.35;
      void wait(dur * 0.8).then(() => {
        sfx.clunk(1);
        jolt(rig, 0.02, 0.3);
      });
      // 沉：越往上越快，撑条拉直，顿住，微微一晃
      await tween(dur, (k) => gai.set(from + (to - from) * k), (t) => (t < 0.8 ? 0.985 * ease.inOutSine(t / 0.8) : 0.985 + 0.015 * (1 + 1.6 * Math.sin(((t - 0.8) / 0.2) * Math.PI * 2) * (1 - (t - 0.8) / 0.2))));
      await o.settle(1.5);
      busy.on = false;
      hud.say('顶着盖子的镜架没了依靠，啪地倒下去。盘里还躺着一枚圆玉。', 5);
    } else {
      await tween(0.32, (k) => gai.set(from + (to - from) * k), ease.thud);
      sfx.clunk(0.6);
      jolt(rig, 0.008, 0.16);
      busy.on = false;
    }
  };
  const canLift = () => active() && has(F.petals) && !has(F.lid) && !busy.on;
  // 沿口里头的一线红：掀起一点才漏出来
  const leak = new THREE.Mesh(new THREE.BoxGeometry(W - 0.34, 0.34, D - 0.34), new THREE.ShaderMaterial({
    uniforms: { k: { value: 0 } },
    vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float k; varying float vY; void main(){ gl_FragColor = vec4(vec3(0.5, 0.045, 0.012) * k * smoothstep(0.17, -0.1, vY), 1.0); }',
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  leak.position.y = TOP + 0.1;
  leak.visible = false;
  root.add(leak);
  const lift = (a: number) => {
    gai.set(LID.jar + a);
    leak.visible = a > 1e-4;
    (leak.material as THREE.ShaderMaterial).uniforms.k.value = clamp(a / 0.04, 0, 1);
  };
  /** 花瓣还扣着：掀得起一线，手一松啪地合回去 */
  const HELD = '掀起一线就卡住了。四片铜花瓣从盖顶伸下来，扣着盖沿。';
  let gave = 0;
  let told = false;
  const strain = (up: number) => {
    lift((gave = 0.042 * Math.tanh(Math.max(0, up) / 70)));
    if (told || up < 14) return;
    told = true;
    sfx.creak5(0.35, 0.4);
    hud.say(HELD, 4.5);
  };
  const shut = async () => {
    const a = gave;
    gave = 0;
    if (a < 1e-3) return lift(0);
    busy.on = true;
    // 卡着的时候先颤两下
    await tween(0.22, (k) => lift(a * (1 + 0.25 * Math.sin(k * Math.PI * 4))), ease.linear);
    await tween(0.13, (k) => lift(a * (1 - k)), ease.in);
    sfx.clunk(0.5);
    jolt(rig, 0.006, 0.14);
    lift(0);
    busy.on = false;
  };
  /** 点一下：自己掀一掀 */
  const rattle = async () => {
    busy.on = true;
    sfx.deny();
    hud.say(HELD, 4.5);
    await tween(0.16, (k) => lift(0.036 * k), ease.out);
    gave = 0.036;
    await shut();
  };
  const drag = {
    onDragStart: (c: DragCtx) => {
      told = false;
      gave = 0;
      if (!canLift()) return;
      root.localToWorld(edge.set(0, TOP + 0.2, D / 2));
      p0 = paramAlong(c.ray, edge, up);
      a0 = gai.now();
      held = true;
    },
    onDrag: (c: DragCtx) => {
      if (!canLift()) {
        if (!has(F.petals) && !busy.on) strain(-c.totalDy);
        return;
      }
      if (!held) return;
      const y = Math.sin(a0) * D + paramAlong(c.ray, edge, up) - p0;
      const a = Math.asin(clamp(y / D, Math.sin(LID.jar), 0.9));
      gai.set(a);
      if (a > 0.85) {
        held = false;
        void settle(LID.open);
      }
    },
    onDragEnd: (c: DragCtx) => {
      if (!has(F.petals)) return c.click ? undefined : void shut();
      if (!held) return;
      held = false;
      if (c.click) return;
      void settle(gai.now() > 0.32 ? LID.open : LID.jar);
    },
  };
  input.add(grip, {
    name: '盖子的前沿',
    views: ['ding5', 'zheng5'],
    cursor: 'ns-resize',
    enabled: () => active() && !has(F.lid) && !busy.on && rig.current.id !== 'an5',
    ...drag,
    onClick: () => knock(),
  });
  const knock = () => {
    if (!has(F.petals)) return void rattle();
    if (canLift()) void settle(LID.open);
  };
  // 整只盖子哪儿都掀得：往上拖是掀，横着拖还是绕着看。站在总览点一下，照旧凑近
  let way: '' | 'lift' | 'turn' = '';
  const whole = (desk: boolean) => input.add(padBox(W + 0.2, 1.05, D + 0.2, [0, 0.5, 0], gai.pool), {
    name: desk ? '镜奁的盖子' : '盖子',
    views: [desk ? 'an5' : 'ding5'],
    fallback: !desk,
    cursor: 'grab',
    enabled: () => active() && !has(F.lid) && !busy.on && (rig.current.id === 'an5') === desk,
    onDragStart: (c) => {
      way = '';
      if (!c.click) drag.onDragStart(c);
    },
    onDrag: (c) => {
      way ||= c.totalDy < 0 && Math.abs(c.totalDy) > Math.abs(c.totalDx) ? 'lift' : 'turn';
      if (way === 'lift') drag.onDrag(c);
      else rig.orbit(c.dx, c.dy);
    },
    onDragEnd: (c) => {
      if (way === 'lift') return drag.onDragEnd(c);
      held = false;
    },
    onClick: () => (desk ? void rig.go('ding5') : knock()),
  });
  whole(true);
  whole(false);
}
