import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ItemDef } from '../items';
import { canvasTex, type Mats } from '../mats';
import { blockGeometry, Pile, place, soaked, stock, type Stock } from './craft3';
import { addDragon } from './dragon3';
import { hourPicture } from './pictures3';
import { PIC, POT_X } from './size3';
import { useL3Tex } from './tex3';
import { siphonGeometry, siphonLook, type SiphonLook } from './water3';

/**
 * 师父拆下来的六样零件。藏着的、拿在手里的、装回去的是同一件：都从这里造，尺寸就是机器上的尺寸。
 */

const once = <T>(make: (m: Mats) => T) => {
  const seen = new WeakMap<Mats, T>();
  return (m: Mats): T => {
    if (!seen.has(m)) seen.set(m, make(m));
    return seen.get(m)!;
  };
};

/** 没沾水的木、铜 */
export const dryStock: (m: Mats) => Stock = once((m) => stock(m, 'dry', 'float wetAt(vec3 p) { return 0.0; }'));

// =====================================================================
//  红水斗
// =====================================================================

/** 水斗的长（顺着轮轴） */
export const BUCKET_D = 0.4;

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

/** 上宽下窄的木斗，里头掏空；口上包一圈铜。口朝 +y */
export const bucketGeometry = (() => {
  let made: { body: THREE.BufferGeometry; lip: THREE.BufferGeometry } | null = null;
  return () => {
    if (made) return made;
    const D = BUCKET_D;
    const outer = noTop(new THREE.BoxGeometry(0.152, 0.12, D));
    const inner = noTop(new THREE.BoxGeometry(0.12, 0.085, D - 0.028)).translate(0, 0.0175, 0);
    const i0 = inner.index!.array;
    for (let k = 0; k < i0.length; k += 3) [i0[k + 1], i0[k + 2]] = [i0[k + 2], i0[k + 1]];
    const n0 = inner.attributes.normal as THREE.BufferAttribute;
    for (let k = 0; k < n0.count; k++) n0.setXYZ(k, -n0.getX(k), -n0.getY(k), -n0.getZ(k));
    const body = mergeGeometries([outer, inner])!;
    const lip = mergeGeometries([
      ...[-1, 1].map((x) => blockGeometry([0.02, 0.016, D + 0.012], 0.004, 1.7).translate(x * 0.07, 0.058, 0)),
      ...[-1, 1].map((z) => blockGeometry([0.156, 0.016, 0.018], 0.004, 1.7).translate(0, 0.058, z * (D / 2 - 0.004))),
    ])!;
    for (const g of [body, lip]) {
      const q = g.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < q.count; k++) q.setX(k, q.getX(k) * (0.84 + 0.16 * (q.getY(k) / 0.12 + 0.5)));
      g.computeBoundingSphere();
    }
    return (made = { body, lip });
  };
})();

/** 朱漆：木板和铁条照样看得见，暗处自己带一点光 */
export const lacquer = once(() => {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(2.5, 0.24, 0.14), roughness: 0.42, emissive: new THREE.Color(1.0, 0.045, 0.018), emissiveIntensity: 0.16 });
  useL3Tex(m, 'l3_bucket', { repeat: [0.5, 0.5], bump: 0.01 });
  return m;
});

export function buildDou(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const { body, lip } = bucketGeometry();
  const one = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const o = new THREE.Mesh(geo, mat);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  };
  one(body, lacquer(m));
  one(lip, dryStock(m).cast);
  return g;
}

/** 别的三十五只：木头本色，斗里和斗底常年湿着 */
export const bucketWood = once(() => {
  const m = soaked(new THREE.MeshStandardMaterial({ color: new THREE.Color(1.75, 1.55, 1.32), roughness: 0.55, metalness: 0.3 }), 'bucket', 'float wetAt(vec3 p) { return max(0.3 - p.y * 5.0, step(abs(p.x), 0.0605) * step(abs(p.z), 0.187)); }');
  useL3Tex(m, 'l3_bucket', { repeat: [0.5, 0.5], bump: 0.01 });
  return m;
});

// =====================================================================
//  弯铜管
// =====================================================================

/** 原点在高的那只壶的壶沿；高脚插到壶底，低脚伸进左边那只壶。两处的高低差正好一样，一根管两处都搭得上 */
export function pipeCurve(): THREE.CatmullRomCurve3 {
  const dx = POT_X[1] - POT_X[0];
  const v = (x: number, y: number) => new THREE.Vector3(x, y, 0);
  return new THREE.CatmullRomCurve3([v(0, -0.45), v(0, 0.0), v(dx * 0.2, 0.13), v(dx * 0.8, 0.13), v(dx, -0.02), v(dx, -0.755)], false, 'catmullrom', 0.2);
}

export function buildGuan(m: Mats, look: SiphonLook = siphonLook(m.gold)): THREE.Mesh {
  const mesh = new THREE.Mesh(siphonGeometry(pipeCurve()), look.mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// =====================================================================
//  铜链扣
// =====================================================================

/** 一只带销子的长环，比别的链节大一圈。环立着，长的一头顺着 x */
export function buildKou(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  const ring = new THREE.TorusGeometry(0.032, 0.0098, 9, 26);
  ring.scale(1.4, 1, 1);
  p.add(m.gold, ring);
  p.rod(m.gold, 0.0075, 0.078, [0.012, 0, 0], 'y', 12);
  p.ball(m.gold, 0.0125, [0.012, 0.041, 0]);
  p.rod(dryStock(m).cast, 0.0125, 0.012, [0.012, -0.037, 0], 'y', 6);
  p.build(g);
  return g;
}

// =====================================================================
//  铜龙头
// =====================================================================

/** 龙头：颅心在原点，嘴朝 +x，颈根的法兰在左下 */
export function buildLong(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  addDragon(p, dryStock(m), new THREE.Matrix4());
  p.build(g);
  return g;
}

// =====================================================================
//  日出画片
// =====================================================================

/** 圆画片：铜边，外沿伸出一根小铜拨子，越过画轮的边。画朝 +z，+y 朝画轮外 */
export function buildPian(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  const R = PIC.R;
  const back = dryStock(m);
  p.turned(back.timber, [[0, -0.022], [R - 0.004, -0.022], [R, -0.018], [R, 0.022], [0, 0.022]], [0, 0, 0], 'z', 40);
  p.hoop(m.gold, R + 0.003, 0.0095, [0, 0, 0.026], 'z', 40);
  // 拨子：转到针下，顶起针后头那片铜舌
  p.block(m.gold, [0.034, 0.024, 0.042], [0, R + 0.004, 0.036], { c: 0.004 });
  p.block(m.gold, [0.022, 0.1, 0.013], [0, R + 0.05, 0.057], { c: 0.004 });
  p.ball(m.gold, 0.019, [0, R + 0.1, 0.057]);
  p.build(g);
  const tex = canvasTex(hourPicture(3));
  const face = new THREE.Mesh(new THREE.CircleGeometry(R, 40), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.55 }));
  face.position.z = 0.0235;
  g.add(face);
  return g;
}

// =====================================================================
//  闸柄
// =====================================================================

/** 曲柄：方套在原点（轴朝 z，朝 -z 套上去），臂往上，木握把朝 +z */
export const CRANK_R = 0.21;
export function buildBing(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const p = new Pile();
  const s = dryStock(m);
  p.turned(m.gold, [[0.028, -0.034], [0.05, -0.034], [0.056, -0.028], [0.056, 0.022], [0.048, 0.03], [0.028, 0.03]], [0, 0, 0], 'z', 28);
  // 方眼：套里嵌四片
  for (const f of [-1, 1]) {
    p.block(s.hoop, [0.014, 0.058, 0.058], [f * 0.029, 0, -0.002], { c: 0.002 });
    p.block(s.hoop, [0.058, 0.014, 0.058], [0, f * 0.029, -0.002], { c: 0.002 });
  }
  p.block(s.cast, [0.046, CRANK_R, 0.026], [0, CRANK_R / 2 + 0.02, 0.004], { c: 0.006, shape: (v) => (v.x *= 1.16 - 0.42 * (v.y / CRANK_R + 0.5)) });
  p.turned(m.gold, [[0, -0.02], [0.028, -0.02], [0.031, -0.014], [0.031, 0.014], [0.028, 0.02], [0, 0.02]], [0, CRANK_R + 0.012, 0.004], 'z', 20);
  p.turned(s.timber, [[0, 0.024], [0.02, 0.024], [0.03, 0.05], [0.033, 0.09], [0.029, 0.135], [0.021, 0.155], [0, 0.158]], [0, CRANK_R + 0.012, 0], 'z', 22);
  for (const z of [0.03, 0.15]) p.turned(m.gold, [[0.018, z - 0.006], [0.024, z - 0.006], [0.024, z + 0.006], [0.018, z + 0.006]], [0, CRANK_R + 0.012, 0], 'z', 20);
  p.build(g);
  return g;
}

/** 斜着摆进物品格、检视台 */
const tilt = (o: THREE.Object3D, x: number, y: number, z = 0): THREE.Object3D => {
  const g = new THREE.Group();
  o.rotation.set(x, y, z);
  g.add(o);
  return g;
};

export const ITEMS3: Record<string, ItemDef> = {
  guan3: { id: 'guan3', name: '弯铜管', desc: '一根弯铜管，两只脚一长一短。正面开着一道长缝，嵌着玻璃，看得见里头走不走水。', build: (m) => tilt(buildGuan(m), 0, 0.35) },
  dou3: { id: 'dou3', name: '红水斗', desc: '一只朱漆木斗，口上包着铜。水轮的轮圈上一圈都是这样的斗，就它是红的。', build: (m) => tilt(buildDou(m), 0.75, 0.7) },
  kou3: { id: 'kou3', name: '铜链扣', desc: '一只带销子的长铜环，抽出销子能打开，扣住两头的链子。', build: (m) => tilt(buildKou(m), 0.2, 0.5, 0.3) },
  long3: { id: 'long3', name: '铜龙头', desc: '嘴是空的，颈根一圈法兰。水从颈里进去，从舌尖上落下来。', build: (m) => tilt(buildLong(m), 0.1, -0.35) },
  pian3: { id: 'pian3', name: '日出画片', desc: '圆木片上画着一轮刚出山的太阳，天亮就是这一幅。边上伸着一根小铜拨子。', build: (m) => tilt(buildPian(m), 0.05, 0.4) },
  bing3: { id: 'bing3', name: '闸柄', desc: '一只铜曲柄，套口是方的，木握把磨得发亮。', build: (m) => tilt(buildBing(m), 0.1, 0.8, 0.5) },
};

/** 一件零件的影子：举着透光镜，空位上浮出它的样子 */
export function ghostOf(o: THREE.Object3D, mat: THREE.Material): THREE.Mesh {
  const list: THREE.BufferGeometry[] = [];
  o.updateWorldMatrix(true, true);
  const inv = o.matrixWorld.clone().invert();
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    list.push(g);
  });
  return new THREE.Mesh(mergeGeometries(list)!, mat);
}

export { place };
