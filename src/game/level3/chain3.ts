import * as THREE from 'three';
import { gearGeometry, type Mats } from '../mats';
import { Pile, place } from './craft3';
import { buildKou, dryStock } from './parts3';
import { CHAIN, WZ } from './size3';

const TAU = Math.PI * 2;
/** 一节多长 */
const PITCH = 0.05;
/** 断口在下面那一段，离小链轮那头多远（沿链子量）。红绳似的两头：这一头短，那一头长 */
const CUT = 0.5;

export interface Chain3 {
  root: THREE.Group;
  /** 接上的那一节（装上以后跟着链子一起走） */
  kou: THREE.Group;
  /** 0 = 断着，两头耷拉；1 = 接上，绷紧 */
  join(k: number): void;
  /** 水轮走了多少（弧度，顺着钟表的方向为正）：链子、小链轮跟着走。断着的时候不走 */
  run(a: number): void;
  /** 耷拉着的那一头（局部），点它装链扣 */
  end: THREE.Vector3;
}

/**
 * 两轮之间的链子。大链轮和水轮一根轴，半径是小链轮的三倍：水轮走十度，画轮走三十度。
 * 断着的时候，链子还搭在两只链轮上头，下面那一段没了，两头各自垂下来。
 */
export function buildChain(mats: Mats, parent: THREE.Group, wheel: THREE.Group, pile: Pile): Chain3 {
  const { ax, ay, bx, by, z, ra, rb } = CHAIN;
  const s = dryStock(mats);
  const root = new THREE.Group();
  root.position.z = z;
  parent.add(root);

  // ---- 两只链轮
  {
    const p = new Pile();
    p.add(s.cast, gearGeometry(42, ra - 0.018, 0.028, 0.026), place([0, 0, z - WZ]));
    p.add(s.hoop, new THREE.TorusGeometry(ra - 0.05, 0.011, 8, 48), place([0, 0, z - WZ + 0.016]));
    for (let i = 0; i < 6; i++) p.nail(mats.gold, 0.011, [Math.cos((i * TAU) / 6) * 0.115, Math.sin((i * TAU) / 6) * 0.115, z - WZ + 0.014], 'z');
    p.turned(s.hoop, [[0.03, -0.034], [0.062, -0.034], [0.062, 0.034], [0.03, 0.034]], [0, 0, z - WZ], 'z', 24);
    p.build(wheel);
  }
  const small = new THREE.Group();
  small.position.set(bx, by, 0);
  root.add(small);
  {
    const p = new Pile();
    p.add(s.cast, gearGeometry(14, rb - 0.014, 0.028, 0.03));
    p.turned(s.hoop, [[0, -0.04], [0.03, -0.04], [0.03, 0.04], [0, 0.04]], [0, 0, 0], 'z', 20);
    p.nail(mats.gold, 0.014, [0, 0, 0.04], 'z');
    p.nail(mats.gold, 0.0095, [0.034, 0, 0.018], 'z');
    p.build(small);
  }
  // 小链轮的轴，从木阁右壁那只铜托里伸出来
  pile.rod(s.hoop, 0.017, 0.2, [bx, by, z + 0.02], 'z', 12);

  // ---- 一圈链子的走法：上切线（大 → 小）、绕小轮、下切线（小 → 大）、绕大轮
  const A = new THREE.Vector2(ax, ay);
  const B = new THREE.Vector2(bx, by);
  const u = B.clone().sub(A);
  const d = u.length();
  u.divideScalar(d);
  const v = new THREE.Vector2(u.y, -u.x); // u 朝左，v 朝上
  const q = (ra - rb) / d;
  const h = Math.sqrt(1 - q * q);
  const nU = u.clone().multiplyScalar(q).addScaledVector(v, h);
  const nL = u.clone().multiplyScalar(q).addScaledVector(v, -h);
  const run = d * h; // 直段的长
  const aU = Math.atan2(nU.y, nU.x);
  const aL = Math.atan2(nL.y, nL.x);
  /** 小轮上转过的角：从 nU 逆着钟表走到 nL */
  const turnB = (((aL - aU) % TAU) + TAU) % TAU;
  const turnA = TAU - turnB;
  const LEN = run * 2 + turnB * rb + turnA * ra;
  const N = Math.round(LEN / PITCH / 2) * 2;
  const step = LEN / N;
  const on = (c: THREE.Vector2, r: number, a: number, out: THREE.Vector3) => out.set(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, 0);

  /** 接好的一圈，从上切线的大轮那头量起 */
  const loop = (at: number, out: THREE.Vector3): THREE.Vector3 => {
    let t = ((at % LEN) + LEN) % LEN;
    if (t < run) return out.set(A.x + nU.x * ra - v.x * 0 + (B.x + nU.x * rb - A.x - nU.x * ra) * (t / run), A.y + nU.y * ra + (B.y + nU.y * rb - A.y - nU.y * ra) * (t / run), 0);
    t -= run;
    if (t < turnB * rb) return on(B, rb, aU + t / rb, out);
    t -= turnB * rb;
    if (t < run) return out.set(B.x + nL.x * rb + (A.x + nL.x * ra - B.x - nL.x * rb) * (t / run), B.y + nL.y * rb + (A.y + nL.y * ra - B.y - nL.y * rb) * (t / run), 0);
    t -= run;
    return on(A, ra, aL + t / ra, out);
  };
  // 断着：上面那段照旧搭在两轮上，绕过各自的顶就直着垂下去
  const cutAt = run + turnB * rb + CUT;
  const downB = run + (Math.PI - aU) * rb; // 绕到小轮正左边
  const downA = -aU * ra; // 从上切线的头往回量，绕到大轮正右边
  const slack = (at: number, out: THREE.Vector3): THREE.Vector3 => {
    const t = at <= cutAt ? at : at - LEN;
    if (t > downB) return out.set(B.x - rb, B.y - (t - downB), 0.012 * Math.sin((t - downB) * 9));
    if (t < downA) return out.set(A.x + ra, A.y - (downA - t), 0.012 * Math.sin((downA - t) * 7));
    return loop(t, out);
  };

  const geo = new THREE.TorusGeometry(0.0255, 0.0078, 6, 14);
  geo.scale(1.35, 1, 1);
  const links = new THREE.InstancedMesh(geo, mats.iron, N - 1);
  links.castShadow = links.receiveShadow = true;
  links.frustumCulled = false;
  root.add(links);
  const kou = buildKou(mats);
  kou.visible = false;
  root.add(kou);

  /** 第几节正好在断口上 */
  const gap = Math.floor(cutAt / step);
  let tight = 0;
  let phase = 0;
  const m = new THREE.Matrix4();
  const one = new THREE.Vector3(1, 1, 1);
  const Q = new THREE.Quaternion();
  const roll = new THREE.Quaternion();
  const X = new THREE.Vector3(1, 0, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const p = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const spot = (at: number, out: THREE.Vector3) => {
    if (tight >= 1) return loop(at, out);
    slack(at, a);
    loop(at, b);
    return out.lerpVectors(a, b, tight);
  };
  const n1 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const pose = (i: number) => {
    const at = i * step + phase;
    spot(at, p);
    // 走向：看前后两点；断口两边不能跨过去看
    spot(i === gap - 1 && tight < 1 ? at : at + step * 0.5, n1);
    spot(i === gap + 1 && tight < 1 ? at : at - step * 0.5, n0);
    Q.setFromAxisAngle(Z, Math.atan2(n1.y - n0.y, n1.x - n0.x));
    return Q.multiply(roll.setFromAxisAngle(X, i % 2 ? Math.PI / 2 : 0));
  };
  const draw = () => {
    for (let i = 0; i < N; i++) {
      pose(i);
      if (i === gap) {
        kou.position.copy(p);
        kou.quaternion.copy(Q);
        continue;
      }
      links.setMatrixAt(i < gap ? i : i - 1, m.compose(p, Q, one));
    }
    links.instanceMatrix.needsUpdate = true;
  };
  draw();

  return {
    root,
    kou,
    join: (k) => {
      tight = k;
      draw();
    },
    run: (w) => {
      if (tight < 1) return;
      // 水轮顺着钟表转，上面那段往右走：沿链子的走法是倒着的
      phase = -w * ra;
      small.rotation.z = -w * (ra / rb);
      draw();
    },
    end: new THREE.Vector3(bx, by - 0.12, z),
  };
}
