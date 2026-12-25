import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ripples, type Ripples } from '../../engine/water';
import { fuse, horn, Pile } from '../level3/craft3';
import { dryStock } from '../level3/parts3';
import { box, canvasTex, FONT_SEAL, shadowed, type Mats } from '../mats';
import { SCREW_NAME } from './logic';
import { ARM_LEN, BH, PILLAR, PLUMB, SCREW_DIR } from './size2';
import { useL2Tex } from './tex2';

/**
 * 浑仪底下的一截：高几、十字水趺（水槽、浮标、四枚螺柱）、当中的立柱和柱前的铅坠。
 * 只管造型和「把某个量摆到某个值」；谁能动、何时动，在 base2.ts。
 */

export interface Stand {
  base: THREE.Group;
  screws: THREE.Group[];
  /** 十字槽里的水面细波 */
  ripple: Ripples;
  /**
   * 四根螺柱的高度（0..6）→ 螺柱、浮标、水面、整体的歪斜。
   * rot：四个旋钮此刻的转角（拧到一半时带着余量）；不给就按格数摆
   */
  setLevel(h: readonly number[], wet: number, rot?: readonly number[]): void;
  /** 立柱：跟着上面一起歪 */
  pillar: {
    root: THREE.Group;
    /** 小圆门：绕着柱子转开，0 关 1 开 */
    setDoor(k: number): void;
    /** 门里头，曲柄立着的地方 */
    niche: THREE.Group;
    door: THREE.Mesh;
  };
  /** 铅坠：吊点在这一组的原点，绕着它摆 */
  plumb: THREE.Group;
  /** 铅坠往下沉多少：尖落进金眼里是 1 */
  setPlumb(k: number): void;
}

/** 整座仪器一格高低差歪多少（弧度）：开局一头高三格、一头高两格，一眼看得出歪 */
const LEAN = 0.026;

/** 一张画布平铺在朝 +Y 的面上 */
function flatDecal(c: HTMLCanvasElement, S: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * S, 2 * S), mat);
  m.rotation.x = -Math.PI / 2;
  return m;
}
/** 嵌金的字。glow：字自己微微发亮，不靠反光也读得清 */
export function goldInlay(c: HTMLCanvasElement, glow = 0): THREE.MeshStandardMaterial {
  const map = canvasTex(c);
  const m = new THREE.MeshStandardMaterial({ map, color: 0xf0c874, metalness: 1, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  if (glow) {
    m.emissive = new THREE.Color(0xf2c56c);
    m.emissiveMap = map;
    m.emissiveIntensity = glow;
  }
  return m;
}
function seal(text: string, w: number, h: number, px: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${px}px ${FONT_SEAL}`;
  const n = text.length;
  [...text].forEach((ch, k) => g.fillText(ch, w / 2, (h * (k + 0.5)) / n + px * 0.02));
  return c;
}

// =====================================================================
//  高几
// =====================================================================
const TABLE = 6.6;

function buildTable(mats: Mats, root: THREE.Group): void {
  // 案面：清漆反的是冷的月光，红木会泛紫。漆薄一点、底色偏红褐，回到第一关那种深红木
  const topMat = mats.woodDark.clone();
  topMat.color = new THREE.Color(0.6, 0.41, 0.29);
  topMat.clearcoat = 0.22;
  topMat.clearcoatRoughness = 0.5;
  const g = new THREE.Group();
  root.add(g);
  const slab = box(TABLE, 0.3, TABLE, topMat, 0.04);
  slab.position.y = -0.15;
  g.add(slab);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = box(0.42, 9.2, 0.42, mats.woodDark, 0.03);
      leg.position.set(sx * (TABLE / 2 - 0.34), -4.9, sz * (TABLE / 2 - 0.34));
      g.add(leg);
    }
  const AZ = TABLE / 2 - 0.34;
  for (let i = 0; i < 4; i++) {
    const a = box(TABLE - 1.1, 0.62, 0.14, mats.wood, 0.02);
    a.rotation.y = (i * Math.PI) / 2;
    a.position.set(Math.sin(a.rotation.y) * AZ, -0.61, Math.cos(a.rotation.y) * AZ);
    g.add(a);
  }
  fuse(g);
}

// =====================================================================
//  水趺、立柱、铅坠
// =====================================================================
export function buildStand(mats: Mats, root: THREE.Group, tilt: THREE.Group): Stand {
  buildTable(mats, root);
  const stock = dryStock(mats);

  const base = new THREE.Group();
  root.add(base);
  const still = new THREE.Group();
  base.add(still);
  // 十字臂面上铸云水纹（l2_shuifu：水趺，取「水」）
  const waveNS = mats.bronze.clone();
  const waveEW = mats.bronze.clone();
  useL2Tex(waveNS, 'l2_shuifu', { repeat: [0.5, 3], bump: 2.2 });
  useL2Tex(waveEW, 'l2_shuifu', { repeat: [3, 0.5], bump: 2.2 });
  const beamNS = box(0.9, BH, 5.4, waveNS, 0.04);
  beamNS.position.y = BH / 2;
  const beamEW = box(5.4, BH, 0.9, waveEW, 0.04);
  beamEW.position.y = BH / 2;
  still.add(beamNS, beamEW);
  const solid = new Pile();
  // 当中一只圆盘，托着立柱；盘面上一圈圈起线，北边开着一只小金眼：铅坠垂正了，尖正好落进去，按动里头的门扣
  solid.turned(mats.bronze, [[0, 0], [0.74, 0], [0.76, 0.015], [0.74, 0.045], [0.7, 0.05], [0.69, 0.034], [0.62, 0.034], [0.61, 0.046], [0.59, 0.046], [0.58, 0.034], [0, 0.034]], [0, BH, 0], 'y', 64);
  const dotZ = PLUMB.z;
  solid.hoop(mats.gold, 0.075, 0.0075, [0, BH + 0.036, dotZ], 'y', 40, 6);
  solid.hoop(mats.gold, 0.036, 0.007, [0, BH + 0.036, dotZ], 'y', 28, 6);
  solid.turned(new THREE.MeshStandardMaterial({ color: 0x050302, roughness: 1 }), [[0.034, 0], [0.034, 0.003], [0, 0.003]], [0, BH + 0.035, dotZ], 'y', 24);
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) solid.block(mats.gold, [x ? 0.05 : 0.008, 0.006, z ? 0.05 : 0.008], [x * 0.1, BH + 0.036, dotZ + z * 0.1], { c: 0.002 });

  // ---------- 水槽 ----------
  const chanMat = new THREE.MeshStandardMaterial({ color: 0x0b0d0e, roughness: 0.9, metalness: 0.2 });
  // 水面不能太镜：顶灯的镜面反射一进泛光就是一团白，正好盖住浮标
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x1c3a40, roughness: 0.2, metalness: 0, specularIntensity: 0.35, transparent: true, opacity: 0, clearcoat: 0.25, clearcoatRoughness: 0.2 });
  const ripple = ripples(waterMat, { up: 'y', size: 1.1, still: 0.3 });
  const LEN = 1.62;
  /** 金线画在槽的外半段：浮标来回都在龙身遮不到的地方 */
  const MARK_Z = 0.3;
  const DRY_Z = [0.3, -0.24, 0.2, -0.3];
  const mottoMat = goldInlay(seal('注水取平', 256, 1024, 190), 0.25);
  const water: THREE.BufferGeometry[] = [];
  const floatMat = new THREE.MeshPhysicalMaterial({ color: 0xa3211a, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0x5a0c06, emissiveIntensity: 0.5 });
  const mottos: THREE.BufferGeometry[] = [];
  const chans = SCREW_DIR.map(([dx, dz], i) => {
    // 槽的局部 +Z 一律朝外：浮标往高的一头跑，就是往 +Z 跑
    const g = new THREE.Group();
    g.position.set(dx * 1.5, 0, dz * 1.5);
    g.rotation.y = Math.atan2(dx, dz);
    base.add(g);
    g.updateMatrix();
    const put = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => geo.translate(x, y, z).applyMatrix4(g.matrix);
    const rot: [number, number, number] = [0, g.rotation.y, 0];
    const at = (x: number, y: number, z: number): [number, number, number] => {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(g.matrix);
      return [v.x, v.y, v.z];
    };
    solid.block(chanMat, [0.27, 0.02, LEN], at(0, BH + 0.004, 0), { rot, c: 0.002 });
    for (const s of [-1, 1]) solid.block(mats.gold, [0.045, 0.06, LEN + 0.05], at(s * 0.155, BH + 0.03, 0), { rot, c: 0.008 });
    for (const s of [-1, 1]) solid.block(mats.gold, [0.36, 0.06, 0.045], at(0, BH + 0.03, s * (LEN / 2 + 0.02)), { rot, c: 0.008 });
    water.push(put(new THREE.PlaneGeometry(0.27, LEN).rotateX(-Math.PI / 2), 0, BH + 0.032, 0));
    // 槽中央的刻线：浮标停在它上面时亮起来
    const markMat = mats.gold.clone();
    markMat.emissive = new THREE.Color(0xffc45a);
    markMat.emissiveIntensity = 0;
    const mark = box(0.4, 0.014, 0.03, markMat);
    mark.position.set(0, BH + 0.064, MARK_Z);
    g.add(mark);
    // 槽沿的铭文「注水取平」竖排一行；靠螺柱处一个方位字，提示按它点名
    mottos.push(put(new THREE.PlaneGeometry(0.21, 0.84).rotateX(-Math.PI / 2), 0.315, BH + 0.003, 0));
    const dc = seal(SCREW_NAME[i], 256, 256, 200);
    const dir = flatDecal(dc, 0.13, goldInlay(dc, 0.6));
    dir.position.set(-0.315, BH + 0.003, 0.42);
    g.add(dir);
    // 浮标：朱漆小球，带一根金针
    const f = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), floatMat));
    f.scale.y = 0.7;
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.16, 8), mats.gold);
    pin.position.y = 0.13;
    f.add(pin);
    g.add(f);
    return { mark: markMat, float: f };
  });
  solid.build(still);
  fuse(still);
  base.add(new THREE.Mesh(mergeGeometries(mottos)!, mottoMat));
  const pond = new THREE.Mesh(mergeGeometries(water)!, waterMat);
  pond.onBeforeRender = () => ripple.tick(performance.now() / 1000);
  base.add(pond);
  // ---------- 螺柱 ----------
  const screws = SCREW_DIR.map(([dx, dz]) => {
    const g = new THREE.Group();
    g.position.set(dx * ARM_LEN, BH, dz * ARM_LEN);
    // 丝杆挂在旋钮底下，跟着它升降：旋钮永远是最高的那一截，手绕着转的圆心就是眼睛看到的圆心
    const knob = new THREE.Group();
    const p = new Pile();
    p.rod(mats.iron, 0.07, 0.7, [0, -0.38, 0], 'y', 16);
    p.turned(mats.gold, [[0, -0.08], [0.21, -0.08], [0.22, -0.066], [0.2, 0.066], [0.19, 0.08], [0, 0.08]], [0, 0, 0], 'y', 8);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      p.block(mats.bronze, [0.1, 0.1, 0.1], [Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25], { rot: [0, -a, 0], c: 0.018 });
    }
    // 横把：一根穿过钮顶的短杆，两头带珠。一眼看得出是「拧」的，转了多少也看得出
    p.rod(mats.iron, 0.032, 0.84, [0, 0.12, 0], 'x', 12);
    for (const s of [-1, 1]) p.ball(mats.gold, 0.06, [s * 0.42, 0.12, 0]);
    p.ball(mats.gold, 0.075, [0, 0.13, 0], [1, 0.6, 1]);
    p.build(knob);
    knob.position.y = 0.16;
    g.add(knob);
    g.userData.knob = knob;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.0, 12), new THREE.MeshBasicMaterial({ visible: false }));
    grip.position.y = 0.2;
    g.add(grip);
    base.add(g);
    return g;
  });

  // =====================================================================
  //  立柱：一截空心的铜柱，朝北一扇小圆门。门是一片弯的铜板，嵌在柱壁里头，绕着柱子转开
  // =====================================================================
  const pillar = new THREE.Group();
  tilt.add(pillar);
  const shell = new THREE.Group();
  pillar.add(shell);
  const R = PILLAR.r;
  const Y = PILLAR.y;
  const p = new Pile();
  const bent = (x: number, y: number, r: number) => new THREE.Vector3(Math.sin(x / R) * r, y, -Math.cos(x / R) * r);
  // 柱脚、柱头：一层层线脚，柱头托着子午环
  p.turned(mats.bronze, [[R - 0.03, 0], [0.45, 0], [0.45, 0.022], [0.43, 0.034], [0.4, 0.036], [0.385, 0.05], [0.37, 0.07], [R + 0.012, 0.076], [R - 0.03, 0.076]], [0, 0, 0], 'y', 56);
  p.turned(mats.bronze, [[0, 0.496], [R + 0.01, 0.496], [R + 0.03, 0.506], [R + 0.055, 0.522], [R + 0.06, 0.54], [R + 0.045, 0.555], [0.2, 0.562], [0, 0.562]], [0, 0, 0], 'y', 56);
  for (const y of [0.088, 0.484]) p.hoop(mats.gold, R + 0.008, 0.011, [0, y, 0], 'y', 64);
  // 柱身：背后大半圈是车出来的，朝门的一面照着圆门的边走，圆口才是利落的
  const HALF = 0.92; // 门脸这一面的半宽（弧度）
  p.turned(mats.bronze, [[R, 0.07], [R, 0.5]], [0, 0, 0], 'y', 40, Math.PI + HALF, Math.PI * 2 - HALF * 2);
  {
    const D = PILLAR.door;
    const cols = 72;
    const rows = 7;
    const W = HALF * R;
    const pos: number[] = [];
    const uv: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        const a = (j / cols) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const top = 0.5 - Y;
        const low = Y - 0.07;
        const far = Math.min(Math.abs(c) < 1e-6 ? 9 : W / Math.abs(c), Math.abs(s) < 1e-6 ? 9 : (s > 0 ? top : low) / Math.abs(s));
        const d = D + (far - D) * (i / rows);
        const v = bent(c * d, Y + s * d, R);
        pos.push(v.x, v.y, v.z);
        nor.push(v.x / R, 0, v.z / R);
        uv.push((c * d) / 1.7, (Y + s * d) / 1.7);
        if (i < rows && j < cols) {
          const q = i * (cols + 1) + j;
          idx.push(q, q + cols + 1, q + 1, q + 1, q + cols + 1, q + cols + 2);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    // 面朝外
    const [a, b, c] = [idx[0], idx[1], idx[2]].map((k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]));
    if (b.sub(a).cross(c.sub(a)).dot(a) < 0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    g.setIndex(idx);
    p.add(mats.bronze, g);
    // 门框：一圈起线，外头八枚钉
    const ring = (r: number, out: number, thick: number, mat: THREE.Material) => {
      const pts = Array.from({ length: 49 }, (_, i) => bent(Math.cos((i / 48) * Math.PI * 2) * r, Y + Math.sin((i / 48) * Math.PI * 2) * r, R + out));
      p.add(mat, horn(new THREE.CatmullRomCurve3(pts, true), () => thick, 96, 8));
    };
    ring(D + 0.004, 0.004, 0.016, mats.gold);
    ring(D + 0.028, 0.0, 0.008, mats.bronze);
    for (let i = 0; i < 10; i++) {
      const a = ((i + 0.5) / 10) * Math.PI * 2;
      if (Math.abs(Math.sin(a)) > 0.98) continue;
      const v = bent(Math.cos(a) * (D + 0.05), Y + Math.sin(a) * (D + 0.05), R);
      if (v.y < 0.1 || v.y > 0.475) continue;
      p.ball(mats.gold, 0.0095, [v.x, v.y, v.z]);
    }
  }
  // 两侧的壁柱，压住前后两片的接缝；背后也各一道
  for (const a of [HALF, -HALF, Math.PI - 0.7, Math.PI + 0.7]) {
    p.block(mats.bronze, [0.05, 0.42, 0.03], [Math.sin(a) * (R + 0.006), 0.285, -Math.cos(a) * (R + 0.006)], { rot: [0, -a, 0], c: 0.008 });
    p.block(mats.gold, [0.012, 0.36, 0.012], [Math.sin(a) * (R + 0.023), 0.285, -Math.cos(a) * (R + 0.023)], { rot: [0, -a, 0], c: 0.003 });
  }
  // 鹅颈：从柱头北边探出去，穿过子午双环当中的缝，梢头挑着铅坠的线
  p.add(mats.gold, horn([[0, 0.47, -R + 0.01], [0, 0.49, -R - 0.05], [0, 0.6, -R - 0.045], [0, 0.95, -0.33], [0, 1.24, -0.34], [0, PLUMB.y + 0.045, -0.4], [0, PLUMB.y + 0.035, -0.47], [0, PLUMB.y, PLUMB.z], [0, PLUMB.y - 0.018, -0.487]], (k) => 0.021 - 0.011 * k, 60, 9));
  p.hoop(stock.cast, 0.022, 0.009, [0, 0.62, -R - 0.043], 'y', 18);
  p.hoop(stock.cast, 0.021, 0.008, [0, 0.93, -0.333], 'y', 18);
  p.build(shell);

  // 柱里的腔子：衬着旧红绒，自己带一点光，看得清里头有什么
  const lining = new THREE.MeshStandardMaterial({ color: 0x2a0b08, roughness: 0.95, side: THREE.BackSide, emissive: 0x2c0d05, emissiveIntensity: 0.4 });
  const hollow = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.035, R - 0.035, 0.42, 40, 1, false), lining);
  hollow.position.y = 0.285;
  pillar.add(hollow);
  const niche = new THREE.Group();
  niche.position.set(0, Y, 0);
  pillar.add(niche);

  // 门扇：弯的圆板，面上错金一朵团云
  const doorG = new THREE.Group();
  pillar.add(doorG);
  const doorParts = new Pile();
  {
    const D = PILLAR.door + 0.012;
    const r = R - 0.016;
    const n = 12;
    const cols = 48;
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= cols; j++) {
        const a = (j / cols) * Math.PI * 2;
        const d = (i / n) * D;
        const v = bent(Math.cos(a) * d, Y + Math.sin(a) * d, r);
        pos.push(v.x, v.y, v.z);
        nor.push(v.x / r, 0, v.z / r);
        uv.push(Math.cos(a) * d * 1.2 + 0.4, Math.sin(a) * d * 1.2 + 0.7);
        if (i < n && j < cols) {
          const q = i * (cols + 1) + j;
          idx.push(q, q + 1, q + cols + 1, q + 1, q + cols + 2, q + cols + 1);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const two = mats.bronze.clone();
    two.onBeforeCompile = mats.bronze.onBeforeCompile;
    two.customProgramCacheKey = mats.bronze.customProgramCacheKey;
    two.side = THREE.DoubleSide;
    doorParts.add(two, g);
    const cloud = (cx: number, cy: number, r0: number, dir: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 26; i++) {
        const a = dir * (i / 26) * Math.PI * 3.2;
        const q = r0 * (1 - (i / 26) * 0.8);
        pts.push(bent(cx + Math.cos(a) * q, Y + cy + Math.sin(a) * q, r + 0.004));
      }
      doorParts.add(mats.gold, horn(new THREE.CatmullRomCurve3(pts), () => 0.0062, 60, 6));
    };
    cloud(-0.072, 0.05, 0.056, 1);
    cloud(0.072, 0.05, 0.056, -1);
    cloud(0, 0.095, 0.036, 1);
    for (const f of [-1, 1]) cloud(f * 0.075, -0.075, 0.04, -f);
    // 当中贴着门板一朵六瓣花，花心垂一只扁环：是拉手，不是轴
    const face = -(r + 0.006);
    for (let i = 0; i < 6; i++)
      doorParts.add(mats.gold, new THREE.SphereGeometry(0.021, 14, 8).scale(0.66, 1.1, 0.24).translate(0, 0.027, 0).rotateZ((i / 6) * Math.PI * 2).translate(0, Y, face));
    doorParts.ball(mats.gold, 0.012, [0, Y, face - 0.003], [1, 1, 0.6]);
    doorParts.add(mats.gold, new THREE.TorusGeometry(0.036, 0.0075, 8, 36).scale(1, 1, 0.55).rotateX(0.05).translate(0, Y - 0.038, face - 0.008));
  }
  doorParts.build(doorG);

  // ---------- 铅坠 ----------
  const plumb = new THREE.Group();
  plumb.position.set(0, PLUMB.y - 0.02, PLUMB.z);
  tilt.add(plumb);
  {
    const q = new Pile();
    const L = PLUMB.len;
    const cord = new THREE.MeshStandardMaterial({ color: 0x9a2318, roughness: 0.8, emissive: 0x4a0c06, emissiveIntensity: 0.6 });
    q.rod(cord, 0.0065, L, [0, -L / 2, 0], 'y', 6);
    q.ball(cord, 0.015, [0, -L + 0.01, 0]);
    const lead = new THREE.MeshStandardMaterial({ color: 0x6d7176, metalness: 0.85, roughness: 0.42 });
    const r = PLUMB.r;
    q.turned(mats.gold, [[0, 0], [0.032, 0], [0.02, 0.006], [0.016, 0.02], [0, 0.02]], [0, -L, 0], 'y', 20);
    q.turned(lead, [[0, -0.2], [0.006, -0.196], [r * 0.52, -0.105], [r * 0.92, -0.058], [r, -0.036], [r * 0.9, -0.012], [r * 0.6, 0], [0, 0]], [0, -L, 0], 'y', 28);
    q.hoop(mats.gold, r * 0.99, 0.006, [0, -L - 0.036, 0], 'y', 28);
    q.ball(mats.gold, 0.0085, [0, -L - 0.198, 0]);
    q.build(plumb);
  }

  return {
    base,
    screws,
    ripple,
    pillar: { root: pillar, setDoor: (k) => (doorG.rotation.y = 1.42 * k), niche, door: hollow },
    plumb,
    setPlumb: (k) => (plumb.position.y = PLUMB.y - 0.02 - 0.034 * k),
    setLevel(h, wet, rot) {
      screws.forEach((s, i) => {
        const k = s.userData.knob as THREE.Group;
        k.position.y = 0.1 + h[i] * 0.045;
        k.rotation.y = rot ? rot[i] : h[i] * (Math.PI / 2);
      });
      const ns = h[0] - h[2];
      const ew = h[1] - h[3];
      tilt.rotation.x = ns * LEAN;
      tilt.rotation.z = ew * LEAN;
      // 四槽各一枚浮标，像水准泡：自己这一头高就往槽头跑，对面高就往中柱退；没有水就沉在槽底
      const off = [ns, ew, -ns, -ew];
      chans.forEach(({ float: f, mark }, i) => {
        const dry = MARK_Z + DRY_Z[i];
        f.position.z = dry + (MARK_Z + THREE.MathUtils.clamp(off[i] * 0.07, -0.42, 0.42) - dry) * wet;
        f.position.y = BH + 0.02 + wet * 0.045;
        mark.emissiveIntensity = wet > 0.95 && Math.abs(off[i]) < 0.3 ? 1.7 : 0;
      });
      waterMat.opacity = wet * 0.86;
      pond.visible = wet > 0.01;
    },
  };
}

