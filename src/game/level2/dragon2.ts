import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { add, ball, CAST, clamp01, Clay, cross, dot, egg, type Field, mix, type P3, Rods, SKIN, smax, smin, step, sub, unit } from './clay';

/**
 * 四条云龙，一次塑成：身子沿脊线扫出来（背上是鳞、腹面是一节节的腹甲、脊鳍连成一条），
 * 头、四肢、云座用距离场揉在一起再取面——是「一整件铸出来」的，不是零件插上去的。
 * 每个顶点记下这一处凹还是凸：凹处发黑发绿，凸处磨亮；角尖、眼、鳍沿留一点鎏金。
 *
 * 局部坐标：+X 朝外（仪器的对角线方向），+Y 朝上，原点在十字水趺顶面的正中。
 * 尾巴绕着云座盘一圈，身子拧着上去，头顶住地平环的底面，一只前爪从外面扣住环沿，另一只托着珠。
 *
 * 四条里有两条不一样：一条闭着嘴（同一只头，下颌能合上）；一条不托珠，那只前爪握着一根两头带爪的铜轴（four2.ts）。
 */

// ---------- 云座 ----------

/** 云座的正中 */
const M: P3 = [1.42, 0, 0];

interface Puff { c: P3; r: number; n: P3; s: P3; u: P3; turn: number }
/** 一层层云头，每朵朝外的一面卷着涡 */
const PUFFS: Puff[] = (() => {
  const out: Puff[] = [];
  const ring = (count: number, rad: number, y: number, r: number, a0: number, rise: number) => {
    for (let i = 0; i < count; i++) {
      const a = a0 + (i / count) * Math.PI * 2;
      const rr = rad * (1 + 0.05 * Math.sin(i * 2.7 + y * 9));
      const n = unit([Math.cos(a), rise, Math.sin(a)]);
      const s = unit([-Math.sin(a), 0, Math.cos(a)]);
      out.push({ c: [M[0] + Math.cos(a) * rr, y + 0.02 * Math.sin(i * 1.9), Math.sin(a) * rr], r: r * (1 + 0.1 * Math.sin(i * 3.1 + y * 5)), n, s, u: cross(s, n), turn: i % 2 ? 1 : -1 });
    }
  };
  ring(9, 0.37, -0.31, 0.165, 0.2, 0.35);
  ring(7, 0.29, -0.11, 0.15, 0.5, 0.45);
  ring(5, 0.17, 0.07, 0.13, 0.1, 0.8);
  // 朝里伸到十字角上的两朵：把云座和水趺连成一体
  for (const [x, y, r] of [[0.98, -0.2, 0.17], [0.8, -0.24, 0.14]] as const) out.push({ c: [x, y, 0], r, n: unit([-0.2, 1, 0]), s: [0, 0, 1], u: [1, 0, 0], turn: 1 });
  return out;
})();
const cloud: Field = (x, y, z) => {
  let d = Math.max(Math.hypot(x - M[0], z) - 0.36 + Math.max(0, y) * 0.9, y - 0.12);
  for (const q of PUFFS) {
    const px = x - q.c[0];
    const py = y - q.c[1];
    const pz = z - q.c[2];
    const l2 = px * px + py * py + pz * pz;
    const reach = d + 0.018 + q.r;
    if (reach < 0 || l2 > reach * reach) continue;
    const l = Math.sqrt(l2);
    let v = l - q.r;
    if (v < 0.06) {
      const a = px * q.s[0] + py * q.s[1] + pz * q.s[2];
      const b = px * q.u[0] + py * q.u[1] + pz * q.u[2];
      const w = px * q.n[0] + py * q.n[1] + pz * q.n[2];
      const rho = Math.hypot(a, b);
      const curl = 0.5 - 0.5 * Math.cos(Math.atan2(b, a) * q.turn + (rho / q.r) * 11);
      v += 0.03 * curl * curl * step(-0.1 * q.r, 0.35 * q.r, w) * step(0.1 * q.r, 0.3 * q.r, rho);
    }
    d = smin(d, v, 0.018);
  }
  return d;
};

// ---------- 脊线 ----------

/** 从尾梢到后脑 */
const SPINE: P3[] = [
  [1.12, 0.22, -0.4],
  [1.36, 0.12, -0.43],
  [1.68, 0.09, -0.28],
  [1.8, 0.1, 0.06],
  [1.68, 0.16, 0.36],
  [1.36, 0.3, 0.42],
  [1.12, 0.56, 0.18],
  [1.2, 0.9, -0.18],
  [1.58, 1.2, -0.3],
  [1.93, 1.54, -0.08],
  [2.11, 1.92, 0.17],
  [2.12, 2.26, 0.12],
  [2.03, 2.5, 0.02],
  [2.05, 2.62, 0],
];
const girth = (t: number) => {
  const K: [number, number][] = [[0, 0.018], [0.08, 0.048], [0.25, 0.09], [0.42, 0.128], [0.52, 0.16], [0.62, 0.138], [0.72, 0.162], [0.81, 0.196], [0.9, 0.142], [1, 0.125]];
  for (let i = 1; i < K.length; i++)
    if (t <= K[i][0]) {
      const k = (t - K[i - 1][0]) / (K[i][0] - K[i - 1][0]);
      return mix(K[i - 1][1], K[i][1], k * k * (3 - 2 * k));
    }
  return K[K.length - 1][1];
};

interface Rib { p: P3; t: P3; d: P3; b: P3; r: number; s: number }

function ribs(at: number[]): { rib(k: number): Rib; len: number } {
  const curve = new THREE.CatmullRomCurve3(SPINE.map((q) => new THREE.Vector3(...q)), false, 'centripetal');
  curve.arcLengthDivisions = 400;
  const len = curve.getLength();
  const v = new THREE.Vector3();
  const pt = (k: number): P3 => {
    curve.getPointAt(clamp01(k), v);
    return [v.x, v.y, v.z];
  };
  const raw = at.map((k) => {
    const p = pt(k);
    const t = unit(sub(pt(k + 0.004), pt(k - 0.004)));
    // 背朝哪边：盘着的一段朝外朝上，立起来以后朝仪器里面，肚腹就露在外头
    const w = step(1.15, 0.45, p[1]);
    const want: P3 = add([(p[0] - M[0]) * 2.4 * w, 0.75 * w + 0.35 * (1 - w), p[2] * 2.4 * w], [-1, 0, 0], 1 - w);
    return { p, t, want };
  });
  const list = raw.map((q, i) => {
    let w: P3 = [0, 0, 0];
    for (let j = -8; j <= 8; j++) w = add(w, unit(raw[Math.min(raw.length - 1, Math.max(0, i + j))].want));
    const d = unit(add(w, q.t, -dot(w, q.t)));
    return { p: q.p, t: q.t, d, b: cross(q.t, d), r: girth(at[i]), s: at[i] * len };
  });
  return { rib: (k) => list[k], len };
}

// ---------- 塑一条龙 ----------

/** 头的原点和大小：头顶正好顶住地平环的底面 */
export const HEAD: P3 = [2.14, 2.62, 0];
export const HS = 1.36;
/** 托着的珠（珠子自己另做，这里只塑爪） */
export const PEARL: P3 = [2.5, 1.66, 0.4];
export const PEARL_R = 0.092;
/** 第四条龙握着的那根铜轴，轴心在哪儿 */
export const LEVER: P3 = [1.9, 1.6, 0.5];

/** 每个点归哪一块：身子、头、四肢 */
const BODY = 0;
const HEADS = 1;
const LIMB = 2;

/** 下颌绕着腮后这一点张合 */
const JAW: P3 = [HEAD[0] - 0.04 * HS, 0, 0];
/** 低头时，颈子从这一点往上弯 */
const NECK: P3 = [2.1, 2.08, 0];

/** 下颌：嘴缝以下、腮以前的都算，嘴角一带慢慢过渡。上唇边垂下来的须不算 */
function jawWeight(x: number, y: number, z: number, headY: number): number {
  const X = (x - HEAD[0]) / HS;
  const Y = (y - headY) / HS;
  const Z = Math.abs(z) / HS;
  if (X < -0.06 || Z > 0.125 || (Z > 0.1 && X > 0.12)) return 0;
  const seam = -0.088 - 0.055 * clamp01((X - 0.02) / 0.3);
  return step(-0.03, 0.09, X) * step(seam + 0.012, seam - 0.012, Y);
}

/** coarse：格子放大几倍。1 是凑近看的，远机位用粗的——一个像素里塞好几个三角面，既费显卡又会闪 */
function sculpt(ringY: number, coarse = 1): { body: Clay; hold: Clay; lever: Clay } {
  const far = coarse > 1;
  const body = new Clay();
  let clay = body;
  const headAt: P3 = [HEAD[0], ringY - 0.152 * HS, HEAD[2]];

  // 身子
  const PLATE = 62;
  const Q = [0, 0.1, 0.4, 0.72, 0.96];
  const at: number[] = [];
  for (let i = 0; i < PLATE; i++) for (const q of Q) at.push((i + q) / PLATE);
  at.push(1);
  const { rib, len } = ribs(at);
  const BACK = 2.12;
  const vs: number[] = [0];
  for (let i = 1; i < at.length; i++) vs.push(vs[i - 1] + ((at[i] - at[i - 1]) * len) / (2 * BACK * Math.max(0.05, rib(i).r)));
  /** 身上一片壳：rows 取哪几道肋，around 取哪几个角（0 是脊背，±π 是肚腹） */
  const shell = (rows: number[], around: number[], kind: number) =>
    clay.net(
      (i, j) => {
        const q = rib(rows[i]);
        const a = around[j];
        const aa = Math.abs(a);
        const belly = kind === CAST ? step(BACK, 2.26, aa) : 0;
        let r = q.r * (1 + 0.07 * Math.max(0, Math.cos(a)) ** 6 - 0.13 * step(2.2, 3.1, Math.min(aa, Math.PI * 2 - aa)));
        r += q.r * belly * (0.035 + 0.1 * (1 - Q[rows[i] % 5]));
        if (kind === CAST && !belly) r *= 0.985;
        return add(add(q.p, q.d, Math.cos(a) * r), q.b, Math.sin(a) * r);
      },
      rows.length,
      around.length,
      {
        kind: () => kind,
        uv: kind === SKIN ? (i, j) => [around[j] / (2 * BACK) + 0.5, vs[rows[i]]] : undefined,
        open: (i, j) => {
          const a = around[j];
          const aa = Math.abs(a);
          const q = rib(rows[i]);
          const groove = kind === CAST ? (j === 0 || j === around.length - 1 ? 0 : [0.95, 1, 0.66, 0.42, 0.02][rows[i] % 5]) : mix(0.86, 0.45, step(0.7, 2, aa));
          const near = q.p[1] < 0.5 ? clamp01(cloud(q.p[0] + q.d[0] * Math.cos(a) * q.r, q.p[1] + (q.d[1] * Math.cos(a) + q.b[1] * Math.sin(a)) * q.r, q.p[2]) / 0.1 + 0.15) : 1;
          return groove * near;
        },
      },
    );
  const all = at.map((_, i) => i);
  // 背上的鳞靠贴图，肋可以疏；腹甲一节压一节，要密
  shell(all.filter((i) => i % 5 === 0 || (!far && i % 5 === 2)), [2.12, 1.85, 1.55, 1.2, 0.8, 0.42, 0.18].flatMap((a) => [-a]).concat([0, 0.18, 0.42, 0.8, 1.2, 1.55, 1.85, 2.12]), SKIN);
  shell(far ? all.filter((i) => i % 5 === 1 || i % 5 === 4) : all, [2.02, 2.26, 2.52, 2.86, 3.142, 3.423, 3.763, 4.023, 4.263], CAST);

  // 脊鳍：一条连着的鳍，一峰接一峰往尾巴倒
  const fin0 = 5;
  const skip = far ? 3 : 2;
  const finRows = Math.floor(((at.length - 1 - fin0) * 0.965) / skip);
  const spike = (i: number) => rib(fin0 + i * skip);
  const wave = (s: number) => {
    const q = ((s / 0.15) % 1 + 1) % 1;
    return q < 0.3 ? step(0, 0.3, q) : 1 - step(0.3, 1, q);
  };
  clay.net(
    (i, j) => {
      const q = spike(i);
      const k = i / finRows;
      const h = (0.034 + q.r * 0.62) * step(0, 0.05, k) * step(1, 0.96, k) * (0.6 + 0.4 * wave(q.s));
      const up = [0, 0.55, 1, 0.55, 0][j] * h;
      const side = [1, 0.34, 0, -0.34, -1][j] * (0.012 + 0.09 * q.r);
      const root = add(q.p, q.d, q.r * 1.02 + up);
      return add(add(root, q.b, side), q.t, -up * (0.5 + 0.5 * wave(q.s)));
    },
    finRows,
    5,
    { open: (i, j) => [0.05, 0.42, 1, 0.42, 0.05][j] * (0.3 + 0.7 * wave(spike(i).s)), gild: (i, j) => (j === 2 ? 0.6 * wave(spike(i).s) : 0) },
  );

  /** 身子当成一串粗细不同的段，给头和四肢接上去 */
  const trunk = (t0: number, t1: number): Field => {
    const seg = new Rods();
    for (let i = Math.floor(t0 * (at.length - 1)) + 4; i <= t1 * (at.length - 1); i += 4) seg.add(rib(i - 4).p, rib(i).p, rib(i - 4).r, rib(i).r, 0);
    return (x, y, z) => seg.join(x, y, z, 1);
  };

  /** 一缕：扁的，中间起棱，梢尖。鬃、须、尾梢、肘后的火焰都用它。face 是扁面朝哪边 */
  const lock = (path: P3[], w: number, face: P3, o: { gild?: number; thick?: number; n?: number; fat?: number } = {}) => {
    const c = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)));
    const n = Math.max(5, Math.round((o.n ?? 14) / coarse));
    const v = new THREE.Vector3();
    const row = Array.from({ length: n }, (_, i) => {
      const k = i / (n - 1);
      c.getPoint(k, v);
      const p: P3 = [v.x, v.y, v.z];
      c.getTangent(k, v);
      const t = unit([v.x, v.y, v.z]);
      const f = unit(add(face, t, -dot(face, t)));
      return { p, f, s: cross(t, f), w: w * (0.55 + 0.45 * step(0, 0.3, k)) * (1 - k ** (o.fat ?? 1.6)) + 0.002 };
    });
    const th = o.thick ?? 0.34;
    const S = far ? [[-1, 0], [0, 0.9], [1, 0], [0, -0.5]] : [[-1, 0], [-0.68, 0.72], [-0.36, 0.3], [0, 1], [0.36, 0.3], [0.68, 0.72], [1, 0], [0, -0.5]];
    const lit = far ? [0.3, 0.6, 0.3, 0.05] : [0.35, 0.68, 0.04, 0.76, 0.04, 0.68, 0.35, 0.05];
    const ridge = far ? 1 : 3;
    clay.net((i, j) => add(add(row[i].p, row[i].s, -S[j][0] * row[i].w), row[i].f, S[j][1] * row[i].w * th), n, S.length, {
      closed: true,
      uv: (i, j) => [0.31 + (i / n) * 0.05, 0.42 + j * 0.002],
      open: (i, j) => lit[j] * mix(0.2, 1, step(0, 0.4, i / n)),
      gild: (i, j) => (o.gild ?? 0) * (j === ridge ? 1 : 0.4) * step(0.3, 0.9, i / n),
    });
  };
  /** 圆的一根：角、须、爪 */
  const horn = (path: P3[], r0: number, r1: number, o: { n?: number; gild?(k: number): number; knots?: number; m?: number } = {}) => {
    const c = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)));
    const n = Math.max(3, Math.round((o.n ?? 16) / coarse));
    const m = far ? 5 : (o.m ?? 7);
    const fr = c.computeFrenetFrames(n - 1, false);
    const v = new THREE.Vector3();
    clay.net(
      (i, j) => {
        const k = i / (n - 1);
        c.getPointAt(k, v);
        const r = mix(r0, r1, k ** 0.8) * (1 + (o.knots ?? 0) * Math.sin(k * 26) * (1 - k));
        const a = (j / m) * Math.PI * 2;
        const N = fr.normals[i];
        const Bn = fr.binormals[i];
        return [v.x + (N.x * Math.cos(a) - Bn.x * Math.sin(a)) * r, v.y + (N.y * Math.cos(a) - Bn.y * Math.sin(a)) * r, v.z + (N.z * Math.cos(a) - Bn.z * Math.sin(a)) * r];
      },
      n,
      m,
      { closed: true, open: (i) => mix(0.3, 0.95, step(0, 0.4, i / n)) - (o.knots ? 0.25 * (0.5 - 0.5 * Math.sin((i / (n - 1)) * 26)) : 0), gild: (i) => o.gild?.(i / (n - 1)) ?? 0 },
    );
  };

  // ---------- 头 ----------
  body.part = HEADS;
  const neck = trunk(0.84, 1);
  const face = new Rods()
    // 一道隆起的吻背、两颊
    .add([0.05, 0.03, 0], [0.3, 0.012, 0], 0.074, 0.05, 0.045)
    .add([0.08, -0.02, 0.055], [0.3, -0.026, 0.036], 0.047, 0.04, 0.025)
    // 上唇外翻的一道，绕过吻端
    .add([0.02, -0.052, 0.098], [0.2, -0.04, 0.074], 0.02, 0.015, 0.012)
    .add([0.2, -0.04, 0.074], [0.315, -0.058, 0.05], 0.015, 0.019, 0.012)
    .add([0.315, -0.058, 0.05], [0.345, -0.052, 0], 0.019, 0.016, 0.012)
    // 唇上的筋，跟着嘴角走
    .add([0.27, 0.0, 0.07], [0.12, -0.012, 0.088], 0.008, 0.009, 0.007)
    // 鼻翼往后收的一道
    .add([0.29, 0.05, 0.05], [0.225, 0.052, 0.068], 0.018, 0.008, 0.012)
    // 颧
    .add([0.03, 0.005, 0.105], [0.13, -0.005, 0.082], 0.026, 0.016, 0.018);
  const brow = new Rods()
    // 眉弓压在眼上，眉梢往后挑；上眼皮盖住半只眼
    .add([0.155, 0.074, 0.046], [0.07, 0.108, 0.1], 0.022, 0.033, 0.01)
    .add([0.07, 0.108, 0.1], [-0.06, 0.128, 0.14], 0.033, 0.009, 0.01)
    .add([0.136, 0.064, 0.078], [0.085, 0.09, 0.132], 0.01, 0.014, 0.006)
    .add([0.085, 0.09, 0.132], [0.03, 0.07, 0.142], 0.014, 0.01, 0.006)
    // 眼下一道卧蚕，颧上两道褶
    .add([0.135, 0.026, 0.085], [0.045, 0.012, 0.128], 0.011, 0.014, 0.008)
    .add([0.14, -0.012, 0.085], [-0.03, -0.018, 0.142], 0.011, 0.012, 0.008)
    .add([0.04, -0.045, 0.125], [-0.09, -0.06, 0.145], 0.012, 0.01, 0.008);
  // 下颌张着，下巴翘起
  const jaw = new Rods()
    .add([-0.03, -0.115, 0.06], [0.2, -0.185, 0.032], 0.05, 0.03, 0.01)
    .add([0, -0.13, 0], [0.24, -0.185, 0], 0.045, 0.034, 0.03)
    .add([0.262, -0.172, 0], [0.264, -0.17, 0], 0.034, 0.034, 0.02)
    .add([0.02, -0.105, 0.088], [0.2, -0.162, 0.05], 0.012, 0.01, 0.008);
  const lip = new Rods().add([0.378, -0.005, 0], [0.352, -0.06, 0], 0.009, 0.009, 0);
  const mouth = new Rods().add([0.02, -0.085, 0], [0.4, -0.115, 0], 0.03, 0.05, 0);
  const skull: Field = (X, Y, Z0) => {
    const x = (X - headAt[0]) / HS;
    const y = (Y - headAt[1]) / HS;
    const z = Math.abs(Z0 - headAt[2]) / HS;
    // 颅、额、腮
    let d = egg(x, y, z, [-0.03, 0.01, 0], [0.145, 0.115, 0.115]);
    d = smin(d, ball(x, y, z, [0.03, 0.085, 0], 0.052), 0.05);
    d = face.join(x, y, z, d);
    d = smin(d, ball(x, y, z, [-0.035, -0.055, 0.082], 0.066), 0.03);
    if (x > 0.08 && d < 0.1) {
      // 鼻：中间一只圆鼻头，两翼往旁边开，鼻孔朝前外；人中一道；吻背上一节节的皱
      d = smin(d, egg(x, y, z, [0.328, 0.03, 0], [0.046, 0.044, 0.04]), 0.02);
      d = smin(d, egg(x, y, z, [0.314, 0.026, 0.05], [0.042, 0.03, 0.027]), 0.012);
      for (let k = 0; k < 4; k++) d = smin(d, egg(x, y, z, [0.115 + k * 0.045, 0.08 - k * 0.008, 0], [0.0155, 0.021, 0.05 - k * 0.004]), 0.006);
      d = smax(d, -egg(x, y, z, [0.352, 0.022, 0.055], [0.024, 0.015, 0.016]), 0.007);
      if (x > 0.33) d = smax(d, -lip.join(x, y, z, 0.3), 0.01);
    }
    // 眼窝先挖出来，眉眼再压上去
    if (d < 0.1) d = smax(d, -ball(x, y, z, [0.088, 0.056, 0.118], 0.043), 0.012);
    d = brow.join(x, y, z, d);
    d = smin(d, jaw.join(x, y, z, 1), 0.03);
    if (d < 0.1) d = smax(d, -mouth.join(x, y, z, 0.6), 0.012);
    return smin(d * HS, neck(X, Y, Z0), 0.06);
  };
  const inHead = (x: number, y: number, z: number): P3 => [headAt[0] + x * HS, headAt[1] + y * HS, headAt[2] + z * HS];
  clay.carve(skull, inHead(-0.24, -0.26, -0.2), inHead(0.42, 0.18, 0.2), 0.0155 * coarse, { keep: (x, y, z) => neck(x, y, z) > 0.006, reach: 0.045 });
  const bead = (c: P3, r: number, open: number, gild: number) =>
    clay.net(
      (i, j) => {
        const a = (i / 8) * Math.PI;
        const b = (j / 12) * Math.PI * 2;
        return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * Math.cos(b) * r, c[2] + Math.sin(a) * Math.sin(b) * r];
      },
      9,
      12,
      { closed: true, open: () => open, gild: () => gild },
    );
  for (const s of [-1, 1]) {
    const H = (x: number, y: number, z: number) => inHead(x, y, z * s);
    // 目：鎏金的珠、黑的瞳
    bead(H(0.086, 0.054, 0.1), 0.034 * HS, 1, 1);
    bead(H(0.1, 0.05, 0.1225), 0.0135 * HS, -0.4, 0);
    // 角：从额后起，先往后、再往两边掠开，梢微微上翘；中段两叉
    horn([H(-0.05, 0.075, 0.058), H(-0.15, 0.112, 0.098), H(-0.28, 0.1, 0.165), H(-0.37, 0.115, 0.25), H(-0.42, 0.17, 0.31)], 0.05, 0.011, { n: 20, knots: 0.14, gild: (k) => step(0.74, 0.95, k) });
    horn([H(-0.24, 0.1, 0.14), H(-0.33, 0.13, 0.15), H(-0.4, 0.175, 0.17)], 0.032, 0.008, { n: 12, knots: 0.08, gild: (k) => step(0.6, 0.95, k) });
    horn([H(-0.15, 0.112, 0.098), H(-0.16, 0.115, 0.155), H(-0.2, 0.125, 0.215)], 0.024, 0.006, { n: 9, gild: (k) => step(0.6, 0.95, k) });
    // 眉梢两缕
    lock([H(0.06, 0.12, 0.105), H(-0.02, 0.128, 0.155), H(-0.1, 0.12, 0.2), H(-0.17, 0.128, 0.225)], 0.026, [0, 1, 0.4 * s], { n: 9, gild: 0.35 });
    lock([H(0.05, 0.095, 0.125), H(-0.03, 0.085, 0.18), H(-0.1, 0.07, 0.215)], 0.022, [0, 1, 0.4 * s], { n: 8, gild: 0.2 });
    // 耳
    lock([H(-0.09, 0.05, 0.1), H(-0.15, 0.055, 0.165), H(-0.25, 0.09, 0.205)], 0.034, [0, 0.3, s], { n: 8, thick: 0.35 });
    // 须
    horn([H(0.3, 0.01, 0.075), H(0.35, 0.015, 0.14), H(0.3, -0.02, 0.23), H(0.2, -0.11, 0.27), H(0.13, -0.22, 0.25), H(0.15, -0.3, 0.22), H(0.2, -0.31, 0.2)], 0.0155, 0.005, { n: 22, m: 5, gild: () => 0.3 });
    // 牙：犬齿一长一短，后面一排小的
    horn([H(0.295, -0.06, 0.042), H(0.302, -0.105, 0.048), H(0.288, -0.145, 0.046)], 0.014, 0.002, { n: 5, m: 6, gild: () => 0.75 });
    horn([H(0.235, -0.165, 0.034), H(0.246, -0.125, 0.042), H(0.236, -0.085, 0.042)], 0.012, 0.002, { n: 5, m: 6, gild: () => 0.75 });
    for (let k = 0; k < 4; k++) horn([H(0.245 - k * 0.043, -0.066, 0.054 + k * 0.008), H(0.243 - k * 0.043, -0.098 + k * 0.003, 0.055 + k * 0.008)], 0.0095, 0.002, { n: 3, m: 5, gild: () => 0.6 });
    // 鬃：腮后、颈侧三层厚片，往后飘，梢往上勾
    const tuft = (x: number, y: number, z: number, l: number, drop: number, flare: number, w: number, curl = 1) =>
      lock(
        [
          H(x, y, z),
          H(x - l * 0.22, y - drop * 0.12, z + flare * 0.85),
          H(x - l * 0.5, y - drop * 0.62, z + flare),
          H(x - l * 0.78, y - drop * 0.86, z + flare * 0.72),
          H(x - l * (0.96 + 0.06 * curl), y - drop * (1.06 - 0.12 * curl), z + flare * 0.85),
          H(x - l * (1.12 + 0.02 * curl), y - drop * (1.04 - 0.4 * curl), z + flare * 1.05),
        ],
        w,
        [0.2, 0.3, s],
        { n: 12, thick: 0.46, fat: 1.9 },
      );
    // 后脑、颈背：贴着往下垂
    tuft(-0.13, 0.07, 0.03, 0.13, 0.34, 0.02, 0.04, 0.4);
    tuft(-0.14, 0.03, 0.055, 0.14, 0.42, 0.035, 0.042, 0.8);
    tuft(-0.12, -0.03, 0.075, 0.14, 0.44, 0.05, 0.042, 0.3);
    // 里层
    for (let k = 0; k < 5; k++) tuft(-0.1 + k * 0.012, 0.02 - k * 0.036, 0.09, 0.3 - k * 0.045, 0.14 + k * 0.05, 0.06, 0.036, 0.3 + 0.2 * (k % 2));
    // 外层：长短错开，梢往上勾
    for (let k = 0; k < 7; k++) tuft(-0.075 + k * 0.008, 0.045 - k * 0.029, 0.112 - Math.max(0, k - 4) * 0.012, (k % 2 ? 0.27 : 0.36) - k * 0.026, 0.0 + k * 0.045, 0.125 - k * 0.009, 0.034, k % 2 ? 0.6 : 1.1);
    // 颌下的须
    lock([H(0.16, -0.2, 0.03), H(0.12, -0.27, 0.05), H(0.03, -0.33, 0.055), H(-0.02, -0.32, 0.05)], 0.024, [0, -0.2, s], { n: 9 });
  }
  lock([inHead(0.24, -0.195, 0), inHead(0.23, -0.27, 0), inHead(0.15, -0.34, 0), inHead(0.1, -0.335, 0)], 0.028, [1, 0, 0.001], { n: 10 });
  // 舌：从喉里伸出来，梢上卷
  lock([inHead(0.03, -0.12, 0), inHead(0.16, -0.135, 0), inHead(0.29, -0.125, 0), inHead(0.36, -0.09, 0), inHead(0.355, -0.055, 0)], 0.03, [0.2, 1, 0], { n: 12, thick: 0.3, gild: 0.25, fat: 3 });

  // ---------- 四肢 ----------
  body.part = LIMB;
  interface Toe { path: [P3, P3, P3, P3]; claw: P3; via?: P3 }
  const limb = (bones: [P3, number][], palm: { c: P3; r: number }, toes: Toe[], host: Field, blaze: P3) => {
    const wrist = bones[bones.length - 1][0];
    const elbowAt = 2;
    const E = bones[elbowAt][0];
    // 肌肉：上臂、小臂各鼓两束，中间留一道沟；肘尖往外顶
    const up = unit(sub(E, bones[0][0]));
    const low = unit(sub(wrist, E));
    const N = unit(cross(up, low));
    const heel = unit(sub(up, low));
    const flesh = new Rods();
    for (let i = 1; i < bones.length; i++) flesh.add(bones[i - 1][0], bones[i][0], bones[i - 1][1] * 0.94, bones[i][1] * 0.94, i > 1 ? 0.03 : 0);
    const bulk = (a: P3, b: P3, ra: number, rb: number, k0: number, k1: number) => {
      const m = (k: number): P3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
      for (const s of [-1, 1]) flesh.add(add(m(k0), N, s * ra), add(m(k1), N, s * rb), ra * 0.98, rb * 0.9, 0.012);
    };
    bulk(bones[0][0], E, bones[1][1] * 0.52, bones[1][1] * 0.3, 0.3, 0.86);
    bulk(E, wrist, bones[3][1] * 0.58, bones[3][1] * 0.32, 0.14, 0.72);
    flesh.add(E, add(E, heel, bones[elbowAt][1] + 0.022), bones[elbowAt][1] * 0.7, 0.014, 0.02);
    const hand = new Rods().add(wrist, palm.c, bones[bones.length - 1][1], palm.r * 0.9, 0).add(palm.c, add(palm.c, [0, 0.001, 0]), palm.r, palm.r, 0.03);
    const fingers = toes.map((q) => ({
      c: q.path[1],
      r: Math.max(...q.path.map((p) => Math.hypot(...sub(p, q.path[1])))) + 0.04 + 0.014,
      f: new Rods()
        .add(q.path[0], q.path[1], 0.034, 0.026, 0)
        .add(q.path[1], add(q.path[1], [0, 0.001, 0]), 0.036, 0.036, 0.008)
        .add(q.path[1], q.path[2], 0.026, 0.023, 0.008)
        .add(q.path[2], add(q.path[2], [0, 0.001, 0]), 0.031, 0.031, 0.008)
        .add(q.path[2], q.path[3], 0.023, 0.021, 0.008),
    }));
    const paw = Math.max(...fingers.map((q) => Math.hypot(...sub(q.c, palm.c)) + q.r));
    const f: Field = (x, y, z) => {
      let d = flesh.join(x, y, z, 1);
      if (Math.hypot(x - palm.c[0], y - palm.c[1], z - palm.c[2]) - paw < d + 0.03) {
        let p = hand.join(x, y, z, 1);
        for (const q of fingers) if (Math.hypot(x - q.c[0], y - q.c[1], z - q.c[2]) - q.r < p) p = smin(p, q.f.join(x, y, z, 1), 0.014);
        d = smin(d, p, 0.025);
      }
      return smin(d, host(x, y, z), 0.055);
    };
    // 胳膊粗、细节靠鳞，用大格子；爪子用小格子。两块在腕上搭着一圈
    const arm: Field = (x, y, z) => smin(flesh.join(x, y, z, 1), host(x, y, z), 0.055);
    const box = (list: (readonly [P3, number])[]): [P3, P3] => [
      [0, 1, 2].map((k) => Math.min(...list.map(([p, r]) => p[k] - r)) - 0.04) as unknown as P3,
      [0, 1, 2].map((k) => Math.max(...list.map(([p, r]) => p[k] + r)) + 0.04) as unknown as P3,
    ];
    const cuff = palm.r + 0.014;
    const reachOf = (x: number, y: number, z: number) => Math.hypot(x - palm.c[0], y - palm.c[1], z - palm.c[2]);
    // 鳞一直长到腕上；UV 绕着骨头转，接缝朝里
    const span: number[] = [0];
    for (let i = 1; i < bones.length; i++) span.push(span[i - 1] + Math.hypot(...sub(bones[i][0], bones[i - 1][0])));
    const along = (x: number, y: number, z: number): [number, number] => {
      let best = 1e3;
      let u = 0;
      let sum = 0;
      let t = 0;
      for (let i = 1; i < bones.length; i++) {
        const a = bones[i - 1][0];
        const ax = sub(bones[i][0], a);
        const l2 = dot(ax, ax);
        const v: P3 = [x - a[0], y - a[1], z - a[2]];
        const raw = dot(v, ax) / l2;
        const k = clamp01(raw);
        const w = add(v, ax, -k);
        const far = Math.hypot(...w);
        const g = 1 / (far * far * far * far * far * far + 1e-12);
        sum += g;
        t += g * (span[i - 1] + THREE.MathUtils.clamp(raw, -0.6, 1.6) * Math.sqrt(l2));
        const l = far - mix(bones[i - 1][1], bones[i][1], k);
        if (l >= best) continue;
        best = l;
        const e = unit(ax);
        const h = unit(add(heel, e, -dot(heel, e)));
        u = Math.atan2(dot(w, cross(e, h)), dot(w, h)) / (Math.PI * 2);
      }
      t /= sum;
      return [t, u];
    };
    clay.carve(arm, ...box(bones.map((b) => [b[0], b[1]] as const)), 0.029 * Math.min(1.4, coarse), {
      keep: (x, y, z) => host(x, y, z) > 0.007 && reachOf(x, y, z) > cuff - 0.012,
      kind: () => SKIN,
      uv: (x, y, z) => {
        const [t, u] = along(x, y, z);
        return [u, -t / 0.5];
      },
      reach: 0.045,
    });
    const [lo, hi] = box([[palm.c, palm.r + 0.02] as const, ...toes.flatMap((q) => q.path.map((p) => [p, 0.036] as const))]);
    clay.carve(f, lo, hi, 0.0172 * Math.min(1.6, coarse), { keep: (x, y, z) => reachOf(x, y, z) < cuff + 0.006 || flesh.join(x, y, z, 1) > 0.004, reach: 0.045 });
    for (const q of toes) {
      const [, , b, c] = q.path;
      const m = q.via ?? add(add(c, unit(sub(c, b)), 0.03), sub(q.claw, c), 0.2);
      horn([c, m, q.claw], 0.0245, 0.002, { n: 10, m: 7, gild: (k) => step(0.5, 1, k) * 0.6 });
    }
    // 肘后一缕火焰
    const elbow = add(E, heel, bones[elbowAt][1] * 0.6);
    const back = unit(blaze);
    const sideways = unit(cross(back, [0.3, 1, 0.2]));
    for (const k of [-1, 0, 1]) lock([add(elbow, back, 0.02), add(add(elbow, back, 0.1), sideways, 0.03 * k), add(add(elbow, back, 0.21 - 0.04 * Math.abs(k)), sideways, 0.05 * k), add(add(add(elbow, back, 0.29 - 0.07 * Math.abs(k)), sideways, 0.065 * k), [0, 1, 0], 0.05)], 0.024, sideways, { n: 10 });
  };

  // 托环的前肢：上臂抬平，小臂竖直，掌贴住环底，四指从外沿翻上来扣住，一指在里侧撑着
  {
    const R = 2.375;
    const zc = -0.42;
    const e = unit([Math.sqrt(R * R - zc * zc), 0, zc]);
    const side: P3 = [-e[2], 0, e[0]];
    const palm = add([e[0] * R, ringY - 0.056, e[2] * R], e, -0.03);
    const go = (o: number, u: number, w: number): P3 => add(add(add(palm, e, o), [0, 1, 0], u), side, w);
    const toes: Toe[] = [-1.5, -0.5, 0.5, 1.5].map((k) => ({
      path: [go(0.03, -0.004, k * 0.036), go(0.128, -0.006 - 0.012 * Math.abs(k), k * 0.078), go(0.166, 0.05 - 0.012 * Math.abs(k), k * 0.108), go(0.162, 0.106 - 0.012 * Math.abs(k), k * 0.122)],
      via: go(0.138, 0.194, k * 0.13),
      claw: go(0.018, 0.208, k * 0.122),
    }));
    toes.push({ path: [go(-0.03, -0.01, 0.03), go(-0.075, -0.005, 0.075), go(-0.12, 0.012, 0.11), go(-0.155, 0.03, 0.13)], claw: go(-0.2, 0.05, 0.16) });
    limb(
      [
        [[2.03, 1.84, 0.06], 0.15],
        [[2.12, 1.96, -0.14], 0.122],
        [[2.24, 2.02, -0.36], 0.068],
        [[2.28, 2.19, -0.4], 0.082],
        [[2.3, 2.42, -0.42], 0.058],
        [add(palm, [0, -0.12, 0]), 0.045],
      ],
      { c: palm, r: 0.054 },
      toes,
      trunk(0.68, 0.94),
      [-0.4, -0.7, -0.45],
    );
  }
  // 托珠的前肢
  const hold = (clay = new Clay());
  clay.part = LIMB;
  {
    const wrist: P3 = [2.36, 1.52, 0.42];
    const ax = unit(sub(PEARL, wrist));
    const s1 = unit(cross(ax, [0, 1, 0.2]));
    const s2 = cross(ax, s1);
    const R = 0.104;
    const on = (th: number, ph: number, r: number): P3 => add(add(add(PEARL, ax, -Math.cos(th) * r), s1, Math.sin(th) * Math.cos(ph) * r), s2, Math.sin(th) * Math.sin(ph) * r);
    const toes: Toe[] = [0, 1, 2, 3, 4].map((k) => {
      const ph = (k / 5) * Math.PI * 2 + 0.3;
      return { path: [on(0.5, ph, R + 0.022), on(1.0, ph, R + 0.032), on(1.55, ph, R + 0.028), on(1.9, ph, R + 0.016)], via: on(2.3, ph, R + 0.022), claw: on(2.85, ph, R + 0.002) };
    });
    limb(
      [
        [[2.08, 1.84, 0.2], 0.155],
        [[2.08, 1.68, 0.34], 0.118],
        [[2.08, 1.5, 0.48], 0.066],
        [[2.18, 1.46, 0.47], 0.078],
        [[2.28, 1.48, 0.44], 0.056],
        [wrist, 0.043],
      ],
      { c: add(PEARL, ax, -R - 0.022), r: 0.042 },
      toes,
      trunk(0.64, 0.9),
      [-0.7, -0.3, 0.55],
    );
  }
  // 握着铜轴的前肢：肘往外撑，掌从底下托住轴，四指一指两边翻上来扣着
  const lever = (clay = new Clay());
  clay.part = LIMB;
  {
    const [vx, vy, vz] = LEVER;
    const palm: P3 = [vx + 0.03, vy - 0.13, vz];
    const R = 0.098;
    const on = (a: number, dz: number, r = R): P3 => [vx + Math.sin(a) * r, vy - Math.cos(a) * r, vz + dz];
    const toes: Toe[] = [[-1, -0.075], [-1, 0.0], [-1, 0.075], [1, -0.05], [1, 0.05]].map(([s, dz]) => ({
      path: [on(s * 0.5, dz * 0.8, R + 0.012), on(s * 1.1, dz, R + 0.022), on(s * 1.75, dz, R + 0.018), on(s * 2.15, dz, R + 0.008)],
      via: on(s * 2.5, dz, R + 0.014),
      claw: on(s * 3.0, dz, R - 0.004),
    }));
    limb(
      [
        [[2.08, 1.84, 0.2], 0.155],
        [[2.15, 1.7, 0.35], 0.118],
        [[2.24, 1.5, 0.48], 0.066],
        [[2.16, 1.43, 0.49], 0.078],
        [[2.06, 1.42, 0.5], 0.058],
        [[1.98, 1.44, 0.5], 0.046],
      ],
      { c: palm, r: 0.046 },
      toes,
      trunk(0.64, 0.9),
      [0.5, -0.5, 0.4],
    );
  }
  clay = body;
  // 两条后肢：胯在身子拐弯处，膝往外撑，爪踩进云头里
  for (const [hip, thigh, knee, shin, ankle, foot, fwd] of [
    [[1.19, 0.86, -0.12], [1.34, 0.9, -0.3], [1.56, 0.84, -0.44], [1.56, 0.68, -0.36], [1.48, 0.47, -0.22], [1.45, 0.3, -0.13], [0.95, 0, -0.12]],
    [[1.14, 0.66, 0.08], [1.24, 0.82, 0.26], [1.42, 0.86, 0.4], [1.46, 0.69, 0.34], [1.41, 0.47, 0.2], [1.4, 0.3, 0.13], [0.97, 0, 0.1]],
  ] as P3[][]) {
    // 落脚处贴着云面
    let y = foot[1];
    for (let k = 0; k < 6; k++) y -= cloud(foot[0], y, foot[2]) - 0.034;
    const c: P3 = [foot[0], y, foot[2]];
    const f = unit([fwd[0], 0, fwd[2]]);
    const s: P3 = [-f[2], 0, f[0]];
    const onCloud = (a: number, w: number, lift: number): P3 => {
      const x = c[0] + f[0] * a + s[0] * w;
      const z = c[2] + f[2] * a + s[2] * w;
      let h = y + 0.02;
      for (let k = 0; k < 6; k++) h -= THREE.MathUtils.clamp(cloud(x, h, z) - lift, -0.05, 0.05);
      return [x, Math.max(h, y - 0.16), z];
    };
    const toes: Toe[] = [-1.5, -0.5, 0.5, 1.5].map((k) => {
      const g = Math.abs(k) > 1 ? 0.8 : 1;
      return { path: [onCloud(0.03, k * 0.03, 0.034), onCloud(0.095 * g, k * 0.054, 0.056), onCloud(0.145 * g, k * 0.068, 0.04), onCloud(0.175 * g, k * 0.074, 0.024)], claw: onCloud(0.225 * g, k * 0.076, -0.014) };
    });
    toes.push({ path: [onCloud(-0.03, 0, 0.03), onCloud(-0.07, 0, 0.042), onCloud(-0.1, 0, 0.032), onCloud(-0.125, 0, 0.02)], claw: onCloud(-0.17, 0, -0.012) });
    limb(
      [
        [hip, 0.16],
        [thigh, 0.134],
        [knee, 0.074],
        [shin, 0.084],
        [ankle, 0.054],
        [add(c, [0, 0.055, 0]), 0.045],
      ],
      { c, r: 0.052 },
      toes,
      trunk(0.36, 0.66),
      [knee[0] - hip[0], 0.5, knee[2] - hip[2]],
    );
  }

  // 尾梢：一把火焰
  const tail = rib(0);
  const tip = add(tail.p, tail.t, 0.03);
  for (const [a, l] of [[-0.9, 0.2], [-0.42, 0.28], [0, 0.34], [0.42, 0.28], [0.9, 0.2]]) {
    const out = unit(add(add([-tail.t[0], -tail.t[1], -tail.t[2]], tail.d, Math.sin(a) * 1.1), [0, 1, 0], 0.35));
    lock([tip, add(tip, out, l * 0.4), add(add(tip, out, l * 0.8), [0, 1, 0], 0.03), add(add(tip, out, l), [0, 1, 0], 0.075)], 0.036, tail.b, { n: 11, gild: 0.4 });
  }

  // 云座：下面一截埋在案面里，仪器歪着的时候也不离地
  clay.carve(cloud, [0.62, -0.58, -0.6], [2.02, 0.3, 0.6], (far ? 0.042 : 0.0225), { keep: (_, y) => y > -0.43, reach: 0.055, dull: 0.84 });
  return { body, hold, lever };
}

/** 四条龙的眼珠：平时是铸上去的金珠，亮起来（终章、信物）才显出这一层。turn 是低头的角度 */
export function buildEyes(ringY: number, d: Dragons): { set(k: number): void; bow(a: number): void } {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.22).multiplyScalar(1.7), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const headY = ringY - 0.152 * HS;
  const geo = mergeGeometries([1, -1].map((s) => new THREE.SphereGeometry(0.029 * HS, 14, 10).translate(HEAD[0] + 0.088 * HS, headY + 0.054 * HS, 0.102 * HS * s)))!;
  geo.translate(-NECK[0], -NECK[1], 0);
  const eyes = d.all.map((g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(NECK[0], NECK[1], 0);
    m.visible = false;
    m.userData.fx = true;
    m.raycast = () => {};
    g.add(m);
    return m;
  });
  return {
    set(k) {
      mat.opacity = k;
      for (const m of eyes) m.visible = k > 0.01;
    },
    bow: (a) => (eyes[FOURTH].rotation.z = -a),
  };
}

/** 镜头离仪器正中多远换成粗的一档：水趺、璇玑、三环三处近景用细的，浑仪全景和终章用粗的 */
const FAR = 10.4;

/** 会弯的两处：下颌合上多少、头低下多少（弧度）。顶点着色器里绕着关节转，投影也跟着 */
export interface Bend {
  jaw(a: number): void;
  bow(a: number): void;
}

/** 跟着 aBend 弯。headY 是头的原点多高 */
function supple(headY: number): { bend: Bend; on: <T extends THREE.Material>(m: T, key: string) => T } {
  const uJaw = { value: 0 };
  const uBow = { value: 0 };
  const hinge = (p: P3, y: number) => `vec2(${p[0].toFixed(4)}, ${y.toFixed(4)})`;
  const turn = (v: string, about: string, a: string) => `{ float an = ${a}; float cs = cos(an), sn = sin(an); vec2 q = ${v}.xy - ${about}; ${v}.xy = ${about} + vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y); }`;
  const J = hinge(JAW, headY - 0.085 * HS);
  const N = hinge(NECK, NECK[1]);
  return {
    bend: { jaw: (a) => (uJaw.value = a), bow: (a) => (uBow.value = a) },
    on(m, key) {
      const before = m.onBeforeCompile;
      const k0 = m.customProgramCacheKey();
      m.onBeforeCompile = (sh, r) => {
        before.call(m, sh, r);
        Object.assign(sh.uniforms, { uJaw, uBow });
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec2 aBend; uniform float uJaw, uBow;')
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${turn('objectNormal', 'vec2(0.0)', 'uJaw * aBend.x')}\n${turn('objectNormal', 'vec2(0.0)', '-uBow * aBend.y')}`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>\n${turn('transformed', J, 'uJaw * aBend.x')}\n${turn('transformed', N, '-uBow * aBend.y')}`);
      };
      m.customProgramCacheKey = () => `${k0}|${key}`;
      return m;
    },
  };
}

/** 四条龙各是哪一种：0、1 在南边，托着火珠；2 在东北，闭着嘴，托的是青珠；3 在西北，握着那根铜轴 */
export const SHUT = 2;
export const FOURTH = 3;

export interface Dragons {
  all: THREE.Group[];
  /** 闭嘴的那条、第四条：各自的下颌和脖子 */
  bend: [Bend, Bend];
}

/**
 * 塑好四条龙。相邻两条左右相反，细、粗两档，样子相同的共用一份网。
 * ringY：地平环底面离十字水趺顶面多高。
 */
export function castDragons(ringY: number, skin: THREE.MeshStandardMaterial, cast: THREE.MeshStandardMaterial): Dragons {
  const headY = ringY - 0.152 * HS;
  const weigh = (x: number, y: number, z: number, part: number): [number, number] => {
    const bow = part === HEADS ? step(NECK[1] + 0.02, NECK[1] + 0.34, y) : part === BODY ? step(NECK[1] + 0.02, NECK[1] + 0.34, y) : 0;
    return [part === HEADS ? jawWeight(x, y, z, headY) : 0, bow];
  };
  const grade = [1, 1.9].map((coarse) => {
    const { body, hold, lever } = sculpt(ringY, coarse);
    const plain = new Clay().join(body).join(hold);
    const four = body.join(lever);
    const set = (c: Clay, m: boolean, soft: boolean) => [c.geometry(SKIN, m, soft ? weigh : undefined), c.geometry(CAST, m, soft ? weigh : undefined)] as const;
    return [set(plain, false, false), set(plain, true, false), set(plain, false, true), set(four, true, true)];
  });
  const soft = [supple(headY), supple(headY)];
  const all = [0, 1, 2, 3].map((i) => {
    const g = new THREE.Group();
    g.name = 'dragon' + i;
    g.rotation.y = -(Math.PI / 4 + (i * Math.PI) / 2);
    const s = i === SHUT ? soft[0] : i === FOURTH ? soft[1] : null;
    const wear = s ? [s.on(cloneSkin(skin), `龙${i}`), s.on(cloneSkin(cast), `龙${i}`)] : [skin, cast];
    const depth = s?.on(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), '弯');
    const lod = new THREE.LOD();
    grade.forEach((set, k) => {
      const level = new THREE.Group();
      set[i].forEach((geo, j) => {
        const m = new THREE.Mesh(geo, wear[j]);
        m.castShadow = m.receiveShadow = true;
        if (depth) m.customDepthMaterial = depth;
        level.add(m);
      });
      lod.addLevel(level, k * FAR, 0.04);
    });
    g.add(lod);
    return g;
  });
  // 只动了着色器里的数，投影那边不知道：挪一丝，让它重画
  const bend = soft.map((s, i): Bend => {
    const lod = all[i ? FOURTH : SHUT].children[0];
    const nudge = (f: (a: number) => void) => (a: number) => {
      f(a);
      lod.position.y = lod.position.y ? 0 : 1e-6;
    };
    return { jaw: nudge(s.bend.jaw), bow: nudge(s.bend.bow) };
  }) as [Bend, Bend];
  return { all, bend };
}

/** 贴图是后到的（useL2Tex），克隆出来的那份也要跟着换：到了再抄一遍 */
function cloneSkin(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const c = m.clone();
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  c.onBeforeRender = () => {
    if (c.map === m.map && c.bumpMap === m.bumpMap) return;
    c.map = m.map;
    c.bumpMap = m.bumpMap;
    c.bumpScale = m.bumpScale;
    c.needsUpdate = true;
  };
  return c;
}
