import * as THREE from 'three';
import { canvasTex } from '../mats';
import { QING_TILT } from './bells6';
import { STAR, STROKES, tubeAng, type Stroke } from './logic';

/**
 * 玉磬上那颗刻着的星亮起来：结局里镜头从案面抬起来，带到它。
 * 十一笔一片亮、缺的那一笔另一片，叠在玉面上（刻的星在 bells6 的 buildQing，位置、朝向取同一套数）。
 */
export interface JadeStar {
  root: THREE.Group;
  /** 十一笔亮几成、缺的那一笔亮几成 */
  light(eleven: number, gap: number): void;
}

const N = 512;
/** 贴图半幅合多少个星的半径 */
const SPAN = 1.35;

function lineTex(list: readonly Stroke[], frac: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  const R = N / 2 / SPAN;
  const pt = (i: number): [number, number] => [N / 2 - Math.sin(tubeAng(i) + QING_TILT) * R, N / 2 - Math.cos(tubeAng(i) + QING_TILT) * R];
  g.lineCap = 'round';
  g.globalCompositeOperation = 'lighter';
  for (const [w, blur, a] of [[26, 9, 0.3], [11, 3, 0.55], [5, 0.6, 1]]) {
    g.filter = `blur(${blur}px)`;
    g.strokeStyle = `rgba(255,255,255,${a})`;
    g.lineWidth = w;
    g.beginPath();
    for (const [i, j] of list) {
      const [x0, y0] = pt(i);
      const [x1, y1] = pt(j);
      g.moveTo(x0, y0);
      g.lineTo(x0 + (x1 - x0) * frac, y0 + (y1 - y0) * frac);
    }
    g.stroke();
  }
  return canvasTex(c);
}

export function buildJadeStar(star: { at: THREE.Vector3; r: number }): JadeStar {
  const root = new THREE.Group();
  root.position.copy(star.at);
  root.position.z += 0.012;
  const geo = new THREE.PlaneGeometry(star.r * SPAN * 2, star.r * SPAN * 2);
  const mk = (map: THREE.Texture, color: number) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    m.renderOrder = 6;
    m.visible = false;
    root.add(m);
    return m;
  };
  const eleven = mk(lineTex(STROKES, 1), 0xffb050);
  const gap = mk(lineTex([[STAR[11], STAR[0]]], 1), 0xffe2b0);
  const set = (m: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>, k: number) => {
    m.material.opacity = k;
    m.visible = k > 0.004;
  };
  return {
    root,
    light(a, b) {
      set(eleven, a);
      set(gap, b);
    },
  };
}
