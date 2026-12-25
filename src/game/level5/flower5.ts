import * as THREE from 'three';
import { canvasTex } from '../mats';
import type { Pic } from './logic';
import { drawMotif, motif } from './motif5';

/**
 * 光影（镜背透在光里的画）、镜背上铸的纹、盖顶圆池里刻的那只反鸟：画的都是 motif5.ts 那一份，所以对得上。
 * 镜背的花纹是八关统一的，别改它的样子。
 */

/** 光影的画布：ρ = 1 在画布半宽的 BAND 处（平面的半宽 = K × 格数 / BAND） */
export const BAND = 0.76;
const FS = 1024;

/** 光影的颜色：鸟偏金、花偏银白，两幅叠在一起也分得开 */
const TINT: Record<Pic, string> = { 日: '255,214,138', 月: '214,232,255' };

/**
 * 一朵光影：一团很淡的软光，里面亮出镜背的画，外加内外两道边线（比大小用）。
 * kind：日、月、素（铜镜：只有一团白光，沈括「唯此一樣光透」）。flipped：左右反。
 */
export function flowerCanvas(kind: Pic | '素', flipped: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = FS;
  const g = c.getContext('2d')!;
  const R = FS / 2;
  g.translate(R, R);
  if (flipped) g.scale(-1, 1);
  const tint = kind === '素' ? '255,226,180' : TINT[kind];
  // 光斑：画得淡，纹样才跳得出来（冷玩 2026-12-12：投影太淡——字和四周那团光只差一点）
  const edge = kind === '素' ? 0.98 : BAND * motif(kind).rims[1];
  const k = kind === '素' ? 1 : 0.3;
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * edge);
  gr.addColorStop(0, `rgba(${tint},${0.62 * k})`);
  gr.addColorStop(0.6, `rgba(${tint},${0.5 * k})`);
  gr.addColorStop(0.92, `rgba(${tint},${(kind === '素' ? 0.12 : 0.5) * k})`);
  gr.addColorStop(1, `rgba(${tint},0)`);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  if (kind === '素') return c;
  const r = R * BAND;
  // 光影的边是软的：先一层化开的，再一层清楚的
  g.save();
  g.filter = 'blur(7px)';
  drawMotif(g, kind, r, { fill: `rgba(${tint},0.5)`, cut: false });
  g.restore();
  g.save();
  g.filter = 'blur(1.2px)';
  drawMotif(g, kind, r, { fill: `rgba(${tint},1)`, rim: `rgba(${tint},0.75)`, rimW: 0.016 });
  g.restore();
  // 钮：正中一点亮
  const kn = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.09);
  kn.addColorStop(0, `rgba(${tint},0.9)`);
  kn.addColorStop(1, `rgba(${tint},0)`);
  g.fillStyle = kn;
  g.beginPath();
  g.arc(0, 0, R * 0.09, 0, Math.PI * 2);
  g.fill();
  return c;
}

/**
 * 镜背上铸的纹（凸起来的）：右下一道影、左上一道亮，纹面 face。r：ρ = 1 占画布半宽的几成。
 * 画在 g 上（圆心已经挪到原点），镜背的锈底由调用的人先画好。
 */
export function castMotif(g: CanvasRenderingContext2D, pic: Pic, r: number, face: string, light: string, dark: string): void {
  const e = Math.max(1.5, r * 0.011);
  for (const [d, col] of [
    [e, dark],
    [-e, light],
  ] as const) {
    g.save();
    g.translate(d, d);
    drawMotif(g, pic, r, { fill: col, rim: col, rimW: 0.018 });
    g.restore();
  }
  drawMotif(g, pic, r, { fill: face, rim: face, rimW: 0.018 });
}

let lensTex: THREE.Texture | null = null;
/** 透光镜背上那只鸟（items.ts 的 buildLens 贴在镜背上；哪一关拿出来细看都是它） */
export function lensBackTex(): THREE.Texture {
  if (lensTex) return lensTex;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.translate(256, 256);
  castMotif(g, '日', 256 * 0.83, 'rgba(214,172,96,1)', 'rgba(255,232,170,0.9)', 'rgba(26,16,6,0.9)');
  return (lensTex = canvasTex(c));
}
