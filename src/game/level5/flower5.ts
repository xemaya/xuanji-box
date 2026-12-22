import * as THREE from 'three';
import { canvasTex } from '../mats';
import type { Pic } from './logic';
import { drawMotif, motif } from './motif5';

/**
 * 光影（镜背透在光里的画）、照壁上的阴刻、镜背上铸的纹：画的都是 motif5.ts 那两幅（日 = 鸟，月 = 花枝），
 * 所以光影正、大小对的时候，正好落进刻槽；反了，头在另一边（诚实条件 4；2026-12-22 小改以前是两圈铭文）。
 *
 * 尺寸：一朵光影的铭带半径 = K × 离开它那面镜子走了几格。外圈刻在 K × 11，内圈 K × 5，屏门小圆玉 K × 3。
 */
export const K = 0.14;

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

/** 细点（第二关的客星「唯镜中可见」的伏笔）：一片聚不清的小点，只在合璧那几秒浮出来（诚实条件 6）。G3 是占位，终章定了星图再换 */
export function specksCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.filter = 'blur(2.5px)';
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 150;
    const x = 256 + Math.cos(a) * r + 30;
    const y = 256 + Math.sin(a) * r * 0.8 - 20;
    const big = rnd() < 0.12;
    g.fillStyle = `rgba(255,252,240,${big ? 0.9 : 0.35 + rnd() * 0.35})`;
    g.beginPath();
    g.arc(x, y, big ? 4.5 : 1.6 + rnd() * 1.6, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/**
 * 照壁上的刻纹：一张透明画布，减地的阴刻（整幅画凹下去一层，叠在玉面上）；同一张图换成亮色就是「光灌满刻槽」那一层。
 * rings：哪几圈、各在多大半径（单位：世界长度）；half：画布半宽对应的世界长度。
 */
export function carveCanvas(rings: { pic: Pic; r: number }[], half: number, glow: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = FS;
  const g = c.getContext('2d')!;
  g.translate(FS / 2, FS / 2);
  const px = FS / 2 / half;
  for (const { pic, r } of rings) {
    const R = r * px;
    if (glow) {
      const tint = pic === '日' ? '255,206,120' : '222,238,255';
      g.save();
      g.filter = 'blur(9px)';
      drawMotif(g, pic, R, { fill: `rgba(${tint},0.7)`, cut: false, rim: `rgba(${tint},0.5)`, rimW: 0.02 });
      g.restore();
      drawMotif(g, pic, R, { fill: `rgba(${tint},1)`, rim: `rgba(${tint},0.9)`, rimW: 0.014 });
    } else {
      // 刻槽：左上沿一道影、右下沿一道迎光的亮口，槽底比玉面暗
      const e = Math.max(1.2, R * 0.0075);
      for (const [d, col] of [
        [e, 'rgba(222,240,226,0.75)'],
        [-e, 'rgba(3,7,5,0.9)'],
      ] as const) {
        g.save();
        g.translate(d, d);
        drawMotif(g, pic, R, { fill: col, rim: col, rimW: 0.011 });
        g.restore();
      }
      drawMotif(g, pic, R, { fill: 'rgba(44,72,58,1)', rim: 'rgba(26,42,34,1)', rimW: 0.011 });
    }
  }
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
