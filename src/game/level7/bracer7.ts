import * as THREE from 'three';
import { variant } from '../mats';
import type { FigMats } from './figure7';
import { weld } from './limbs7';
import { JIA_N } from './logic';
import { joined, lerp, pad, PI, shadowed, Shell, V } from './shell7';

/**
 * 左前臂的护臂：六片甲绕着胳膊叠一圈，一片压着一片，最上面那片正对着看的人。
 * 每片的根在肘那一头，掀起来像花瓣一样往外翻，咔一声立住；掀开一片，整圈护臂转过一片，下一片又到了眼前。最后一片底下嵌着脾。
 */

/** 转过一片是多少角 */
const NEXT = 0.95;
/** 第 i 片（0 = 最上面）朝哪个方向（绕前臂的角：0 朝前、π/2 朝外、π 朝后） */
const JIA_AT = (i: number) => 0.92 - i * NEXT;
const STEP = 0.0098;
const TOP = -0.165;
const BOT = -0.615;
/** 掀开到头的角度 */
const OPEN = 1.22;

export interface Bracer {
  root: THREE.Group;
  plates: { g: THREE.Group; hit: THREE.Mesh; /** k：0 扣着 … 1 立住；可以略小于 0、大于 1（弹） */ set(k: number): void; /** 边上那道金线亮几成 */ glow(k: number): void }[];
  /** 整圈转过了几片：第 k 片到眼前 */
  turn(k: number): void;
  /** 嵌脾的窝 */
  nest: THREE.Group;
  /** 护臂外头一圈：只认背面，手点在两片中间也算点在胳膊上，不会穿过去 */
  guard: THREE.Mesh;
}

export function buildBracer(M: FigMats): Bracer {
  const root = new THREE.Group();
  {
    // 里头的臂骨：一根细管、两道箍、脾窝的托
    const s = new THREE.Group();
    const core = new Shell({ prof: [[0.078, -0.7], [0.074, -0.6], [0.08, -0.4], [0.086, -0.26], [0.105, -0.17]], t: 0.012, rows: 14, seg: 30, wear: 0.2, uvP: 0.8 });
    s.add(new THREE.Mesh(core.geo(), [M.limb, M.bzIn]));
    for (const y of [-0.22, -0.64]) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(y < -0.5 ? 0.078 : 0.094, 0.009, 7, 30).rotateX(PI / 2), M.gold);
      r.position.y = y;
      s.add(r);
    }
    weld(s, root, M);
  }
  const ring = new THREE.Group();
  root.add(ring);
  const plates: Bracer['plates'] = [];
  for (let i = 0; i < JIA_N; i++) {
    const lift = (JIA_N - 1 - i) * STEP;
    const phi = JIA_AT(i);
    // 每片自己朝 +z 造，再整个转到位：铰在肘那一头的切线上
    const turn = new THREE.Group();
    turn.rotation.y = phi;
    ring.add(turn);
    const R0 = 0.106 + lift;
    const g = new THREE.Group();
    g.position.set(0, TOP - 0.012, R0 + 0.012);
    turn.add(g);
    const inner = new THREE.Group();
    inner.position.copy(g.position).negate();
    g.add(inner);
    const HALF = 0.64;
    const taper = (k: number) => (k < 0.34 ? Math.max(0.05, Math.sqrt(1 - (1 - k / 0.34) ** 2)) : lerp(1, 0.86, (k - 0.34) / 0.66));
    const sh = new Shell({
      prof: [[0.128 + lift, BOT], [0.142 + lift, BOT + 0.08], [0.153 + lift, -0.42], [0.152 + lift, -0.3], [0.13 + lift, -0.21], [R0, TOP]],
      phi0: -HALF, phi1: HALF, t: 0.008, rows: 34, seg: 20, wear: 0.65, uvP: 0.9, taper,
    });
    const b = new THREE.Group();
    b.add(new THREE.Mesh(sh.geo(), [M.limbChased, M.bzIn]));
    // 沿边一道金线，照收窄的轮廓走；正中一道脊线，梢头一粒捏手
    const yAt = (k: number) => lerp(BOT, TOP, k);
    const side = (s: number) => {
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 26; j++) {
        const k = j / 26;
        pts.push(sh.at(yAt(k), s * HALF * taper(k) * 0.965, 0.002).p);
      }
      return pts;
    };
    const golds: THREE.BufferGeometry[] = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...side(-1).reverse(), ...side(1)], false, 'centripetal'), 90, 0.0062, 6)];
    const mid: THREE.Vector3[] = [];
    for (let j = 0; j <= 12; j++) mid.push(sh.at(lerp(BOT + 0.1, TOP - 0.05, j / 12), 0, 0.001).p);
    golds.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mid), 24, 0.0042, 5));
    for (const s of [-1, 1]) {
      // 脊线两边各一枚卷云
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= 18; j++) {
        const a = (j / 18) * PI * 1.7;
        const q = 0.05 * (1 - 0.55 * (j / 18));
        pts.push(sh.at(-0.385 + q * Math.cos(a), s * (0.27 - (q * Math.sin(a)) / 0.15 / 1.4), 0.001).p);
      }
      golds.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 34, 0.0036, 5));
      golds.push(new THREE.SphereGeometry(0.0115, 10, 6).translate(...sh.at(TOP - 0.035, s * 0.36, 0.002).p.toArray()));
    }
    const tip = sh.at(BOT + 0.045, 0, 0);
    golds.push(new THREE.SphereGeometry(0.019, 14, 9).translate(tip.p.x, tip.p.y, tip.p.z + 0.012), new THREE.TorusGeometry(0.021, 0.0045, 6, 20).translate(tip.p.x, tip.p.y, tip.p.z + 0.004));
    // 铰：一根小销
    golds.push(new THREE.CylinderGeometry(0.0105, 0.0105, 0.105, 12).rotateZ(PI / 2).translate(0, TOP - 0.004, R0 + 0.008));
    // 每片的金边自己一份：掀不动的时候，亮的是压着它的那片
    const line = variant(M.gold as THREE.MeshStandardMaterial, { emissive: 0xffb050, emissiveIntensity: 0 });
    b.add(new THREE.Mesh(joined(golds), line));
    weld(b, inner, M);
    for (const m of inner.children) if ((m as THREE.Mesh).material === line) m.userData.thin = true;
    // 点区和甲片一个弯法、略宽一点：斜着看也是看见哪片点到哪片
    const over = new Shell({
      prof: [[0.146 + lift, BOT - 0.03], [0.166 + lift, -0.42], [0.164 + lift, -0.3], [0.126 + lift, TOP]],
      phi0: -HALF * 1.04, phi1: HALF * 1.04, t: 0.004, rows: 8, seg: 8, taper: (k) => Math.max(0.45, taper(k)),
    });
    const hit = pad(over.geo(), inner);
    plates.push({ g, hit, set: (k) => void (g.rotation.x = -OPEN * k), glow: (k) => void (line.emissiveIntensity = 1.5 * k) });
  }
  // 脾窝：在最后一片底下
  const nest = new THREE.Group();
  {
    const w = JIA_AT(JIA_N - 1);
    const turn = new THREE.Group();
    turn.rotation.y = w;
    ring.add(turn);
    nest.position.set(0, -0.405, 0.088);
    turn.add(nest);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.008, 7, 40).scale(0.62, 1.5, 1).translate(0.012, 0, -0.012), M.gold);
    const bed = new THREE.Mesh(new THREE.CircleGeometry(0.105, 36).scale(0.62, 1.5, 1).translate(0.012, 0, -0.014), M.velvet);
    nest.add(frame, bed);
  }
  const guard = pad(new THREE.CylinderGeometry(0.42, 0.34, 0.8, 12), root, V(0, -0.36, 0));
  (guard.material as THREE.Material).side = THREE.BackSide;
  shadowed(root);
  return { root, plates, turn: (k) => void (ring.rotation.y = NEXT * k), nest, guard };
}
