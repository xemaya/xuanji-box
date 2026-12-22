import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Mats } from '../mats';
import { arcGeometry, blockGeometry, Pile, soaked, stock, type Stock } from './craft3';
import { BUCKETS, PL, WR, WX, WY, WZ } from './size3';
import { useL3Tex } from './tex3';

/** 两片轮辋的半距 */
const RZ = 0.17;
/** 轮辋（木圈）内外半径 */
const R0 = 0.795;
const R1 = 0.888;
const TAU = Math.PI * 2;
/** 越靠外、越常泡水的地方越黑 */
const WHEEL_WET = `float wetAt(vec3 p) { float r = length(p.xy); return 0.92 * smoothstep(0.34, 0.86, r); }`;

/**
 * 枢轮：木毂铁箍，十二对辐条榫进两片轮辋，轮辋十二段拼成，拼缝上钉铁鱼尾；外头一圈 36 只水斗，首斗朱漆。
 * 整只轮子转在 wheel 这一组里；轮架、轴承放进小样的 pile（和别的木作一起并掉）。
 */
export function buildWheel(mats: Mats, frame: Pile, s: Stock): THREE.Group {
  const wheel = new THREE.Group();
  wheel.position.set(WX, WY, WZ);
  const w = stock(mats, 'wheel', WHEEL_WET);
  const p = new Pile();

  // ---- 毂：中间鼓、两头收的木毂，四道铁箍
  p.turned(w.timber, [[0, -0.23], [0.115, -0.23], [0.12, -0.225], [0.142, -0.12], [0.15, 0], [0.142, 0.12], [0.12, 0.225], [0.115, 0.23], [0, 0.23]], [0, 0, 0], 'z', 32);
  for (const z of [-0.205, -0.085, 0.085, 0.205]) {
    const r = Math.abs(z) > 0.1 ? 0.127 : 0.149;
    p.turned(w.hoop, [[r - 0.01, -0.015], [r + 0.005, -0.015], [r + 0.009, -0.011], [r + 0.009, 0.011], [r + 0.005, 0.015], [r - 0.01, 0.015]], [0, 0, z], 'z', 32);
  }
  for (const f of [1, -1]) {
    // 毂头的铜盖：一圈六颗钉
    const cap = ([[0.114, 0], [0.114, 0.012], [0.106, 0.02], [0.075, 0.022], [0.066, 0.042], [0.055, 0.047], [0, 0.047]] as [number, number][]).map(([r, y]): [number, number] => [r, y * f]);
    p.turned(w.cast, f > 0 ? cap : cap.reverse(), [0, 0, f * 0.228], 'z', 32);
    for (let i = 0; i < 6; i++) p.nail(s.gold, 0.0095, [Math.cos(i * 1.047 + 0.3) * 0.091, Math.sin(i * 1.047 + 0.3) * 0.091, f * 0.248], 'z', f);

    // ---- 辐条：毂上粗、辋上细，两头各一道铁箍
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      const len = 0.72;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const at = (r: number, z = f * RZ): [number, number, number] => [c * r, sn * r, z];
      p.block(w.timber, [len, 0.066, 0.05], at(0.12 + len / 2), {
        rot: [0, 0, a],
        c: 0.007,
        // 中段收一收，像车辐
        shape: (v) => {
          const k = v.x / len + 0.5;
          v.y *= 1 - 0.34 * k;
          v.z *= 1 - 0.14 * k;
        },
      });
      // 榫头穿过轮辋，外头露一截，横着钉一根销
      p.block(w.timber, [0.06, 0.034, 0.03], at(0.835, f * (RZ + 0.018)), { rot: [0, 0, a], c: 0.004 });
      p.block(w.hoop, [0.024, 0.056, 0.052], at(0.748), { rot: [0, 0, a], c: 0.003 });
      p.block(w.hoop, [0.026, 0.074, 0.058], at(0.19), { rot: [0, 0, a], c: 0.003 });
      p.nail(w.cast, 0.0085, at(0.748, f * (RZ + 0.026)), 'z', f);
      p.nail(w.cast, 0.0085, at(0.19, f * (RZ + 0.029)), 'z', f);

      // ---- 轮辋：一段一段的弧木，中间留一道看得见的缝
      const b0 = a - TAU / 24 + 0.004;
      const b1 = a + TAU / 24 - 0.004;
      const d = 0.028;
      const ch = 0.008;
      const z = f * RZ;
      p.add(w.timber, arcGeometry([[R0 + ch, z - d], [R1 - ch, z - d], [R1, z - d + ch], [R1, z + d - ch], [R1 - ch, z + d], [R0 + ch, z + d], [R0, z + d - ch], [R0, z - d + ch]], b0, b1, 6, 2.6));
      // 拼缝上一块铁鱼尾，两颗钉
      const j = a + TAU / 24;
      const jr = (R0 + R1) / 2;
      const jz = f * (RZ + d + 0.003);
      p.block(w.hoop, [0.036, 0.12, 0.008], [Math.cos(j) * jr, Math.sin(j) * jr, jz], {
        rot: [0, 0, j],
        c: 0.002,
        shape: (v) => (v.x *= 0.62 + 0.38 * Math.min(1, (Math.abs(v.y) / 0.05) ** 1.5)),
      });
      for (const t of [-0.042, 0.042]) p.nail(w.cast, 0.0085, [Math.cos(j + t / jr) * jr, Math.sin(j + t / jr) * jr, jz + f * 0.003], 'z', f);
    }
    // 中间一道铜圈，压在辐条面上，每根辐条钉一颗
    p.add(w.cast, arcGeometry([[0.412, f * (RZ + 0.02)], [0.448, f * (RZ + 0.02)], [0.452, f * (RZ + 0.026)], [0.446, f * (RZ + 0.034)], [0.414, f * (RZ + 0.034)], [0.408, f * (RZ + 0.026)]], 0, TAU, 72, 1.7));
    for (let i = 0; i < 12; i++) p.nail(s.gold, 0.0105, [Math.cos((i * TAU) / 12) * 0.43, Math.sin((i * TAU) / 12) * 0.43, f * (RZ + 0.034)], 'z', f);
    // 轮辋里外两道铜边：黑木圈靠它勾出轮廓
    p.hoop(mats.bronze, R0 + 0.004, 0.011, [0, 0, f * (RZ + 0.024)], 'z', 96, 7);
    p.hoop(mats.bronze, R1 + 0.002, 0.014, [0, 0, f * (RZ + 0.024)], 'z', 96, 7);
  }
  p.build(wheel);

  // ---- 水斗：上宽下窄的木斗，里头掏空，口上包一圈铜
  const bucketMat = soaked(new THREE.MeshStandardMaterial({ color: new THREE.Color(1.75, 1.55, 1.32), roughness: 0.55, metalness: 0.3 }), 'bucket', 'float wetAt(vec3 p) { return max(0.3 - p.y * 5.0, step(abs(p.x), 0.0605) * step(abs(p.z), 0.187)); }');
  useL3Tex(bucketMat, 'l3_bucket', { repeat: [0.5, 0.5], bump: 0.01 });
  // 首斗朱漆：木板和铁条照样看得见，暗处自己带一点光
  const lacquer = new THREE.MeshStandardMaterial({ color: new THREE.Color(4.2, 0.3, 0.17), roughness: 0.4, emissive: new THREE.Color(1.0, 0.035, 0.012), emissiveIntensity: 0.5 });
  useL3Tex(lacquer, 'l3_bucket', { repeat: [0.5, 0.5], bump: 0.01 });
  const D = RZ * 2 + 0.06;
  const outer = noTop(new THREE.BoxGeometry(0.152, 0.12, D));
  const inner = noTop(new THREE.BoxGeometry(0.12, 0.085, D - 0.028)).translate(0, 0.0175, 0);
  const i0 = inner.index!.array;
  for (let k = 0; k < i0.length; k += 3) [i0[k + 1], i0[k + 2]] = [i0[k + 2], i0[k + 1]];
  const n0 = inner.attributes.normal as THREE.BufferAttribute;
  for (let k = 0; k < n0.count; k++) n0.setXYZ(k, -n0.getX(k), -n0.getY(k), -n0.getZ(k));
  const bucketGeo = mergeGeometries([outer, inner])!;
  const lipGeo = mergeGeometries([
    ...[-1, 1].map((x) => blockGeometry([0.02, 0.016, D + 0.012], 0.004, 1.7).translate(x * 0.07, 0.058, 0)),
    ...[-1, 1].map((z) => blockGeometry([0.156, 0.016, 0.018], 0.004, 1.7).translate(0, 0.058, z * (D / 2 - 0.004))),
  ])!;
  for (const g of [bucketGeo, lipGeo]) {
    const q = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < q.count; k++) q.setX(k, q.getX(k) * (0.84 + 0.16 * (q.getY(k) / 0.12 + 0.5)));
    g.computeBoundingSphere();
  }
  const buckets = new THREE.InstancedMesh(bucketGeo, bucketMat, BUCKETS - 1);
  const first = new THREE.Mesh(bucketGeo, lacquer);
  const lips = new THREE.InstancedMesh(lipGeo, w.hoop, BUCKETS);
  const at = new THREE.Matrix4();
  const tint = new THREE.Color();
  for (let i = 0; i < BUCKETS; i++) {
    const a = (i * TAU) / BUCKETS;
    at.makeRotationZ(a - Math.PI / 2).setPosition(Math.cos(a) * (WR - 0.04), Math.sin(a) * (WR - 0.04), 0);
    if (i === 0) first.applyMatrix4(at);
    else {
      buckets.setMatrixAt(i - 1, at);
      // 三十六只不是一块木头锯出来的
      const v = 0.82 + 0.36 * ((i * 0.618) % 1);
      buckets.setColorAt(i - 1, tint.setRGB(v, v * (0.96 + 0.06 * ((i * 0.381) % 1)), v * 0.97));
    }
    lips.setMatrixAt(i, at);
  }
  for (const m of [buckets, first, lips]) {
    m.castShadow = m.receiveShadow = true;
    wheel.add(m);
  }

  buildFrame(frame, s);
  return wheel;
}

/** 掀掉方块的顶面 */
function noTop(g: THREE.BoxGeometry): THREE.BufferGeometry {
  const i = [...g.index!.array];
  i.splice(12, 6);
  const f = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) f.setAttribute(k, g.attributes[k]);
  f.setIndex(i);
  f.setAttribute('aWear', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count), 1));
  return f;
}

/** 轮架：前后两副人字架，脚穿铜靴，腰上一道穿枋；架顶托着轴承 */
function buildFrame(p: Pile, s: Stock): void {
  const SPAN = 0.42;
  const rise = WY - PL - 0.05;
  const lean = Math.atan2(SPAN, rise);
  const len = Math.hypot(SPAN, rise) + 0.04;
  for (const f of [1, -1]) {
    const z = WZ + f * (RZ + 0.17);
    for (const sx of [-1, 1]) {
      p.block(s.timber, [0.092, len, 0.078], [WX + (sx * SPAN) / 2, PL + 0.05 + rise / 2, z], { rot: [0, 0, sx * lean], c: 0.009, shape: (v) => (v.x *= 1.08 - 0.3 * (v.y / len + 0.5)) });
      // 铜靴：一层厚底，一层靴帮，两颗钉
      p.block(s.cast, [0.21, 0.03, 0.15], [WX + sx * (SPAN + 0.008), PL + 0.021, z], { c: 0.008 });
      p.block(s.cast, [0.132, 0.075, 0.108], [WX + sx * (SPAN - 0.012), PL + 0.066, z], { c: 0.012, rot: [0, 0, sx * lean * 0.5] });
      for (const dx of [-0.082, 0.082]) p.nail(s.gold, 0.0095, [WX + sx * (SPAN + 0.008) + dx, PL + 0.036, z + f * 0.045], 'y');
      // 腿上两道铁箍
      for (const k of [0.36, 0.83]) {
        p.block(s.hoop, [0.105 - 0.024 * k, 0.026, 0.09], [WX + sx * SPAN * (1 - k), PL + 0.05 + rise * k, z], { rot: [0, 0, sx * lean], c: 0.004 });
        p.nail(s.cast, 0.0085, [WX + sx * SPAN * (1 - k), PL + 0.05 + rise * k, z + f * 0.046], 'z', f);
      }
    }
    // 穿枋：榫头穿出腿外，竖着打一根楔
    const ty = PL + 0.36;
    const half = SPAN * (1 - (ty - PL - 0.05) / rise);
    p.block(s.timber, [half * 2 + 0.2, 0.062, 0.04], [WX, ty, z], { c: 0.006 });
    for (const sx of [-1, 1]) p.block(s.timber, [0.02, 0.105, 0.022], [WX + sx * (half + 0.066), ty + 0.006, z], { c: 0.004, shape: (v) => (v.x *= 1 + v.y * 4) });
    // 轴承：下托、上盖，两边螺帽，正中露着轴头
    p.block(s.cast, [0.25, 0.062, 0.13], [WX, WY - 0.045, z], { c: 0.01 });
    p.turned(s.cast, [[0.05, -0.062], [0.088, -0.062], [0.096, -0.054], [0.096, 0.054], [0.088, 0.062], [0.05, 0.062]], [WX, WY + 0.004, z], 'z', 28);
    for (const sx of [-1, 1]) {
      p.rod(s.hoop, 0.017, 0.05, [WX + sx * 0.108, WY + 0.0, z], 'y', 6);
      p.rod(s.gold, 0.0095, 0.024, [WX + sx * 0.108, WY + 0.032, z], 'y', 8);
    }
    if (f > 0) p.turned(s.gold, [[0.05, 0.062], [0.05, 0.072], [0.04, 0.08], [0.022, 0.082], [0.018, 0.094], [0, 0.097]], [WX, WY + 0.004, z], 'z', 24);
  }
  // 铁轴
  p.rod(s.hoop, 0.04, 0.95, [WX, WY, WZ - 0.2], 'z', 16);
}
