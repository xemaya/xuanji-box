import * as THREE from 'three';
import type { Mats } from '../mats';
import { stuff } from './parts6';

/**
 * 塞在大钟肚里的红布：钟口垂着一角。往下拽，一截一截出来；拽到头，整卷掉下来，搭在底下的铜座上，里头裹着的铜叶跟着落下来。
 * 一张网格摆两种样子：垂着的一条、摊开搭着的一片，中间按比例混。坐标是架子的本地坐标。
 */

const NU = 22;
const NV = 26;

export interface Bu {
  mesh: THREE.Mesh;
  /** 拽出来多少（0 … 1） */
  setPull(k: number): void;
  /** 从钟口落到铜座上（0 … 1） */
  setFall(k: number): void;
}

/** mouth 是钟口正中（架子坐标），base 是铜座的脚下中心 */
export function buildBu(mats: Mats, mouth: THREE.Vector3, base: THREE.Vector3): Bu {
  const g = new THREE.PlaneGeometry(1, 1, NU, NV);
  const mat = stuff(mats).silk.clone();
  mat.side = THREE.DoubleSide;
  // 斜阳正照着它：底色要深，照亮了才还是红的
  mat.color.set(0x6e120c);
  mat.roughness = 0.95;
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const pos = g.attributes.position as THREE.BufferAttribute;
  let pull = 0;
  let fall = 0;

  /** 垂着：上宽下尖的一条，竖着几道褶 */
  const hang = (u: number, v: number, out: THREE.Vector3) => {
    const len = 0.95 + 1.25 * pull;
    const s = u * 2 - 1;
    // v = 0 是底下那只角
    const w = 0.09 + (0.42 + 0.2 * pull) * Math.min(1, v * 1.25) ** 0.8;
    const fold = Math.sin(s * 7.5 + v * 1.4) * (0.05 + 0.09 * v);
    out.set(mouth.x + s * w + 0.05 * Math.sin(v * 3), mouth.y - len * (1 - v) + 0.22 - 0.12 * Math.abs(s) * (1 - v), mouth.z + 0.16 + fold + 0.1 * (1 - s * s) * v);
  };
  /** 摊着：搭在铜座肩上，前头垂到石台沿 */
  const lie = (u: number, v: number, out: THREE.Vector3) => {
    const a = (u - 0.5) * 2.25 + 0.1;
    // 从柱脚往外：肩、腹、台面
    const path: [number, number][] = [[0.36, 1.47], [0.55, 1.38], [0.85, 1.1], [1.13, 0.94], [1.21, 0.72], [1.24, 0.5], [1.42, 0.37], [1.72, 0.365]];
    const t = (1 - v) * (path.length - 1) * (0.86 + 0.14 * Math.sin(u * 9));
    const i = Math.min(path.length - 2, Math.floor(t));
    const f = t - i;
    const r = path[i][0] + (path[i + 1][0] - path[i][0]) * f;
    const y = path[i][1] + (path[i + 1][1] - path[i][1]) * f;
    const wrinkle = 0.045 * Math.sin(u * 21 + v * 5) * Math.sin(v * 9 + u * 4) + 0.035 * Math.sin(u * 13 - v * 7);
    out.set(base.x + Math.sin(a) * (r + 0.1 + wrinkle), y + 0.09 + Math.abs(wrinkle) * 0.9, base.z + Math.cos(a) * (r + 0.1 + wrinkle));
  };
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const lay = () => {
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const v = 1 - j / NV;
        hang(u, v, A);
        if (fall > 0) {
          lie(u, v, B);
          // 底下的先到，上头的后到
          const k = Math.min(1, Math.max(0, fall * 1.5 - v * 0.5));
          A.lerp(B, k * k * (3 - 2 * k));
        }
        pos.setXYZ(j * (NU + 1) + i, A.x, A.y, A.z);
      }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  };
  lay();
  return {
    mesh,
    setPull(k) {
      pull = k;
      lay();
    },
    setFall(k) {
      fall = k;
      lay();
    },
  };
}
