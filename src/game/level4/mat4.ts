import * as THREE from 'three';
import { useL4Tex } from './tex4';

/** 第四关的两种料：旧漆、铸铜 */

/** 赤质旧漆：AI 贴图（l4_lacquer）压暗、压旧；贴图没到之前是一块深赭红 */
/** plain：素一点的漆（栏杆、门柱用，别和车身一样花） */
export function lacquerMat(dark = 1, plain = false): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0.7 * dark, 0.56 * dark, 0.5 * dark),
    roughness: 0.5,
    clearcoat: 0.3,
    clearcoatRoughness: 0.5,
  });
  m.map = null;
  // 旧漆：朱漆磨穿处露出黑漆底、断纹（l4_oldlac）；兼作一点凹凸，断纹摸得出
  useL4Tex(m, plain ? 'l4_lacquer' : 'l4_oldlac', { repeat: [1, 1], bump: 0.004 });
  return m;
}

/** 铸铜（l4_bronze）：齿轮、轴套、包角 */
export function bronzeMat(k = 1): THREE.MeshStandardMaterial {
  // 本关屋里的环境光压得很低，铜要靠反射亮：环境反射加倍、表面磨亮一点（烛光下出高光）
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.0 * k, 0.8 * k, 0.55 * k), metalness: 0.95, roughness: 0.27, envMapIntensity: 2.4 });
  useL4Tex(m, 'l4_bronze', { repeat: [1, 1], bump: 0.006 });
  return m;
}

let elmMat: THREE.MeshStandardMaterial | null = null;
/**
 * 踩人搁物的那几块地板不上漆，露着老榆木（l4_yumu，一格贴图四块板）：w 是左右、l 是前后（格），板顺着前后铺。
 * 只有上头一层面，铺在原来的漆板上。
 */
export function elmFloor(w: number, l: number, shift = 0): THREE.Mesh {
  if (!elmMat) {
    elmMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.82, 0.68, 0.54), roughness: 0.78 });
    useL4Tex(elmMat, 'l4_yumu', { bump: 0.012 });
  }
  const g = new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.86 + shift, p.getZ(i) / 1.3 + shift * 0.7);
  const m = new THREE.Mesh(g, elmMat);
  m.receiveShadow = true;
  return m;
}
