import * as THREE from 'three';
import { canvasTex, FONT_SEAL } from '../mats';
import type { Pic } from './logic';

/**
 * 花（镜背透在光里的纹样）和照壁上的阴刻铭文：都按同一套「铭带排法」画，所以花正、大小对的时候，
 * 光字正好落进刻槽；花反了，光字落在两个刻槽中间、字序逆着走（诚实条件 4，G1 设计评审 ⑤）。
 *
 * 尺寸：一朵花的铭带半径 = K × 离开它那面镜子走了几格。外圈刻在 K × 11，内圈 K × 5，屏门小圆玉 K × 3。
 */
export const K = 0.14;

/** 两面镜的铭。日光镜八个大字；昭明镜字小而密（G2 前对上博那一面定字句，DESIGN「文化原本」） */
export const INSCR: Record<Pic, string> = {
  日: '见日之光天下大明',
  月: '内清质以昭明光辉象夫日月心忽扬而愿忠然壅塞而不泄',
};

/**
 * 铭带的排法：起首记号在正上方，字从它往顺时针排（正着看镜背）。
 * 反过来的花：起首记号伸到正上方的另一边，和刻的那个背对背；字一个个都反了、字序逆着走。
 * （G3 原先让起首记号偏四分之一格，反的花整排错开半格。盲看的人把它读成「转歪了」，会去转镜子，
 *  不会想到「反了」。改成记号从正上方那一点往一边伸，反了就伸到另一边。）
 */
export function bandSlots(pic: Pic): { n: number; step: number; start: number; gap: number } {
  const { gap } = MARK[pic];
  const n = INSCR[pic].length + gap;
  const step = (Math.PI * 2) / n;
  // 画布角度：0 在右、顺时针为正（canvas 的 y 朝下）；最上面是 -π/2
  return { n, step, start: -Math.PI / 2, gap };
}

/**
 * 起首记号：占铭带正上方的几格空当（gap），记号从正上方那一点往顺时针那边伸出去，长 len × 铭带半径。
 * 花反过来，记号就伸到逆时针那边、落在空当的另一半：和刻的记号在正上方背对背，一个亮、一个暗，朝两边（诚实条件 4）。
 * 原先记号骑在正上方、两个叠成一团，原尺寸里分不出朝向，盲看的人还是读成「转歪了」（G3 第三次盲看）。
 * 主 session G3 定的尺寸线：交互机位原尺寸里不放大就分得出顺逆，记号不小于约 25 像素。
 * 外圈（日光镜，半径 0.14 × 11）空两格、记号长 0.6 r，约 40 像素；内圈（昭明镜，半径 0.14 × 5）太小，
 * 铭的正上方空出十格（实物昭明镜的铭也常有空当），新月长 0.8 r，约 25 像素。
 */
const MARK: Record<Pic, { gap: number; len: number }> = { 日: { gap: 2, len: 0.6 }, 月: { gap: 10, len: 0.8 } };

/** 字高（相对铭带半径）：日光镜字大，昭明镜字小 */
const CHAR_H: Record<Pic, number> = { 日: 0.26, 月: 0.19 };

/**
 * 起首记号：日光镜是一朵带尾的卷云（云头挨着正上方，尾巴顺着字序拖出去），
 * 昭明镜是一弯新月（月背挨着正上方，两角朝字序那边）。
 * 局部坐标：原点是正上方那一点，x 顺着字序（顺时针），y 朝圆心；记号整个在 x ≥ 0 这边，长 s。
 * line > 0：画成阴刻线（线宽 = line × s），刻在玉上、刻槽里亮的那一层用；0：实心，投出来的花用（光斑里一块亮，远看读得出朝向）。
 * r：铭带半径。卷云的尾巴顺着铭带的圆弯过去，不沿切线直着伸出铭带、压到璧缘那一圈乳丁上（G3 美术评审 r3 复核）。
 */
function mark(g: CanvasRenderingContext2D, pic: Pic, s: number, line = 0, r = Infinity): void {
  g.save();
  if (line > 0) {
    g.lineWidth = line * s;
    g.lineCap = 'round';
    g.lineJoin = 'round';
  }
  if (pic === '日') {
    // 铭带坐标（u 顺着铭带、v 朝圆心，单位 s）弯到铭带的圆上
    const P = (u: number, v: number): [number, number] => {
      if (!Number.isFinite(r)) return [u * s, v * s];
      const th = (u * s) / r;
      const rr = r - v * s;
      return [rr * Math.sin(th), r - rr * Math.cos(th)];
    };
    const path = (pts: [number, number][]) => {
      g.beginPath();
      pts.forEach(([u, v], k) => (k ? g.lineTo(...P(u, v)) : g.moveTo(...P(u, v))));
    };
    const quad = (a: [number, number], c: [number, number], b: [number, number], n = 16) =>
      Array.from({ length: n + 1 }, (_, k) => {
        const t = k / n;
        return [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1]] as [number, number];
      });
    const HX = 0.22;
    const HR = 0.16;
    if (line > 0) {
      // 一条线：从尾尖顺着铭带外沿回来，绕过云头外缘，往里卷一圈半（卷云纹），不是圆里套一个钩
      const spiral: [number, number][] = [];
      const T = 3 * Math.PI;
      for (let k = 0; k <= 48; k++) {
        const t = k / 48;
        const a = -Math.PI / 2 - t * T;
        const rho = HR * (1 - 0.72 * t);
        spiral.push([HX + Math.cos(a) * rho, Math.sin(a) * rho]);
      }
      path([...quad([1.0, 0.02], [0.6, -0.14], [HX, -HR]), ...spiral.slice(1)]);
      g.stroke();
      // 尾巴下沿一道短线：读得出是拖着的尾，不是一根棍
      path(quad([HX + HR * 0.75, HR * 0.6], [0.55, 0.12], [0.86, 0.06]));
      g.stroke();
    } else {
      // 实心：云头一团、尾巴收尖（投出来的花里一块亮）
      g.beginPath();
      g.arc(...P(HX, 0), HR * s, 0, Math.PI * 2);
      g.fill();
      path([...quad([HX, -HR], [0.64, -0.12], [1.0, 0.02]), ...quad([1.0, 0.02], [0.66, 0.1], [HX, HR])]);
      g.closePath();
      g.fill();
    }
  } else {
    // 两个圆相减：外圆圆心在 R、半径 R（月背在 x = 0），内圆往 +x 偏 d；径向压扁一点，别顶出铭带。
    // 月牙要细、口要开：小尺寸里和日光镜那朵实心的云头一眼分得开（G3 美术评审 r2：内圈两枚记号都像彗星）
    g.scale(1, 0.45);
    const R = s * 0.72;
    const d = s * 0.22;
    const ri = s * 0.7;
    const u = (R * R - ri * ri + d * d) / (2 * d);
    const phi = Math.acos(u / R);
    const psi = Math.acos((u - d) / ri);
    g.beginPath();
    g.arc(R, 0, R, phi, Math.PI * 2 - phi, false);
    g.arc(R + d, 0, ri, Math.PI * 2 - psi, psi, true);
    g.closePath();
    if (line > 0) {
      // 压扁的坐标里描边会跟着变扁：线宽按压扁的比例补回来
      g.lineWidth = (line * s) / 0.45;
      g.stroke();
    } else g.fill();
  }
  g.restore();
}

/**
 * 在 g 上画一圈铭带（圆心在原点、半径 r 像素）。字头朝外，顺时针读（正着看）。
 * style：fill 色；画花时是亮的光，画刻槽时是暗的阴线。markScale：记号缩放（镜背上铸的那一圈用小一点的，别压到镜缘上）。
 */
export function drawBand(g: CanvasRenderingContext2D, pic: Pic, r: number, style: string, weight = 1, markScale = 1, markStyle = style, markLine = 0): void {
  const { step, start, gap } = bandSlots(pic);
  const text = INCHARS(pic);
  const h = r * CHAR_H[pic];
  const ms = r * MARK[pic].len * markScale;
  g.save();
  g.fillStyle = style;
  g.strokeStyle = style;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${Math.round(h)}px ${FONT_SEAL}`;
  for (let i = -1; i < text.length; i++) {
    // i = -1 是起首记号（正上方，占 gap 格的正中）；字从空当后面接着排
    const a = i < 0 ? start : start + (gap / 2 + 0.5 + i) * step;
    g.save();
    g.translate(Math.cos(a) * r, Math.sin(a) * r);
    g.rotate(a + Math.PI / 2);
    if (i < 0) {
      g.fillStyle = markStyle;
      g.strokeStyle = markStyle;
      mark(g, pic, ms, markLine, r);
      g.fillStyle = style;
      g.strokeStyle = style;
    }
    else {
      g.lineWidth = h * 0.05 * weight;
      g.fillText(text[i], 0, 0);
      if (weight > 1) g.strokeText(text[i], 0, 0);
    }
    g.restore();
  }
  g.restore();
}
const INCHARS = (pic: Pic) => [...INSCR[pic]];

/** 花的画布：铭带在画布半宽的 BAND 处（平面的半宽 = K × 格数 / BAND） */
export const BAND = 0.78;
const FS = 1024;

/**
 * 一朵花：一团软的亮光，里面亮出镜背的纹（连弧、钮、铭带、外缘）。透光镜实物的投影就是这样：边缘软、中间略亮。
 * kind：日（日光镜）、月（昭明镜）、素（铜镜：只有一团白光，沈括「唯此一樣光透」）。flipped：左右反。
 */
export function flowerCanvas(kind: Pic | '素', flipped: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = FS;
  const g = c.getContext('2d')!;
  const R = FS / 2;
  g.translate(R, R);
  if (flipped) g.scale(-1, 1);
  // 光斑：一团软边的暖光，中间略亮（纹样是光斑里的明暗，不是黑底上的线稿：G3 美术评审 r1–r3）
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.98);
  gr.addColorStop(0, 'rgba(255,228,176,0.62)');
  gr.addColorStop(0.55, 'rgba(255,218,160,0.5)');
  gr.addColorStop(0.82, 'rgba(255,206,146,0.3)');
  gr.addColorStop(0.95, 'rgba(255,200,140,0.08)');
  gr.addColorStop(1, 'rgba(255,200,140,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  if (kind === '素') return c;
  const band = R * BAND;
  // 镜背上凸起的纹（外缘、铭带两道线、连弧）在光斑里是一道暗、紧贴一道亮（透光镜实物的投影：纹是光里的明暗）
  const rims = [0.95, BAND + CHAR_H[kind] * 0.75 * BAND, BAND - CHAR_H[kind] * 0.75 * BAND];
  const arcs = kind === '日' ? 8 : 12;
  const ra = R * (kind === '日' ? 0.46 : 0.5);
  const lines = () => {
    for (const k of rims) {
      g.beginPath();
      g.arc(0, 0, R * k, 0, Math.PI * 2);
      g.stroke();
    }
    for (let i = 0; i < arcs; i++) {
      const a = (i / arcs) * Math.PI * 2;
      const half = Math.PI / arcs;
      g.beginPath();
      g.arc(Math.cos(a) * ra * 0.82, Math.sin(a) * ra * 0.82, ra * Math.sin(half) * 1.05, a - Math.PI / 2, a + Math.PI / 2);
      g.stroke();
    }
  };
  g.save();
  g.filter = 'blur(4px)';
  g.globalCompositeOperation = 'destination-out';
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = R * 0.036;
  lines();
  g.restore();
  g.save();
  g.filter = 'blur(1.5px)';
  g.strokeStyle = 'rgba(255,240,206,0.75)';
  g.lineWidth = R * 0.011;
  g.translate(-R * 0.012, -R * 0.012);
  lines();
  g.restore();
  // 字和起首记号：光里亮出来的字，要认得出，只糊一点
  g.filter = 'blur(1.5px)';
  const line = 'rgba(255,240,206,0.95)';
  g.strokeStyle = line;
  g.fillStyle = line;
  // 钮：一点最亮
  const kn = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.12);
  kn.addColorStop(0, 'rgba(255,255,248,1)');
  kn.addColorStop(1, 'rgba(255,250,236,0)');
  g.fillStyle = kn;
  g.beginPath();
  g.arc(0, 0, R * 0.12, 0, Math.PI * 2);
  g.fill();
  // 字的四周先压暗一圈，亮字从暗槽里透出来（光斑亮了以后字还要跳得出来）
  g.save();
  g.filter = 'blur(5px)';
  g.globalCompositeOperation = 'destination-out';
  drawBand(g, kind, band, 'rgba(0,0,0,0.55)', 2.4, 1, 'rgba(0,0,0,0.4)');
  g.restore();
  drawBand(g, kind, band, line, 1.4, 1, 'rgba(255,236,196,0.8)');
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
 * 照壁上的刻字：一张透明画布，阴刻的字是暗的细线（叠在玉面上），同一张图换成亮色就是「光从刻槽里亮」那一层。
 * rings：哪几圈、各在多大半径（单位：世界长度）；half：画布半宽对应的世界长度。
 */
export function carveCanvas(rings: { pic: Pic; r: number }[], half: number, glow: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = FS;
  const g = c.getContext('2d')!;
  g.translate(FS / 2, FS / 2);
  const px = FS / 2 / half;
  for (const { pic, r } of rings) {
    if (glow) {
      g.shadowColor = 'rgba(255,236,180,0.9)';
      g.shadowBlur = 10;
      // 刻槽里亮起来是暖金色（G3 美术评审 r3）；记号是阴刻线，亮的也只是那几道线
      // 正解态的记号收小收暗一点（G3 美术评审 r3：两枚发光记号太抢）
      drawBand(g, pic, r * px, 'rgba(255,222,150,1)', 1.2, 1, 'rgba(255,214,140,0.55)', 0.05);
    } else {
      // 阴线的刻槽：上沿一道影、槽底暗、下沿一道亮口（玉面的倒角迎着光）。G3 美术评审 r3：刻字是平涂的灰褐
      g.save();
      g.translate(1.6, 1.6);
      g.globalAlpha = 0.55;
      drawBand(g, pic, r * px, 'rgba(236,246,236,1)', 1.1, 1, 'rgba(236,246,236,1)', 0.06);
      g.restore();
      g.save();
      g.translate(-1.2, -1.2);
      g.globalAlpha = 0.5;
      drawBand(g, pic, r * px, 'rgba(6,10,8,1)', 1.2, 1, 'rgba(6,10,8,1)', 0.065);
      g.restore();
      drawBand(g, pic, r * px, 'rgba(20,28,24,0.82)', 1.05, 1, 'rgba(20,28,24,0.85)', 0.055);
    }
  }
  return c;
}

export const flowerTex = (kind: Pic | '素', flipped: boolean) => canvasTex(flowerCanvas(kind, flipped));
export const texOf = (c: HTMLCanvasElement): THREE.Texture => canvasTex(c);
