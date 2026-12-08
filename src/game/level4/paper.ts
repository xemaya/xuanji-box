import * as THREE from 'three';
import { canvasTex, FONT_KAI, FONT_SEAL } from '../mats';

/**
 * 《卧游册》的纸艺：全是运行时画在画布上的水墨剪纸。
 * 画的时候用「纸上的尺寸」（单位同场景），y 朝上，原点在左下角。
 */

export const PPU = 240;
export const PAPER = '#eadfc6';
const PAPER_LIGHT = '#f3ecd9';
export const VERMILION = '#b33a2b';
const ink = (a: number) => `rgba(34,40,52,${a})`;

type G = CanvasRenderingContext2D;

export function rnd(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** 一张按纸上尺寸建的画布；坐标已经翻成 y 朝上 */
export function sheet(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = Math.round(w * PPU);
  c.height = Math.round(h * PPU);
  const g = c.getContext('2d')!;
  g.setTransform(PPU, 0, 0, -PPU, 0, c.height);
  g.lineJoin = g.lineCap = 'round';
  return [c, g];
}

/** 在 y 朝上的坐标里写正着的字 */
export function label(g: G, text: string, x: number, y: number, size: number, color = ink(0.85), font = FONT_SEAL): void {
  g.save();
  g.translate(x, y);
  g.scale(1, -1);
  g.font = `600 ${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  [...text].forEach((ch, i) => g.fillText(ch, 0, i * size * 1.08));
  g.restore();
}

/** 朱印 */
export function seal(g: G, text: string, x: number, y: number, s: number): void {
  g.save();
  g.fillStyle = VERMILION;
  g.fillRect(x - s / 2, y - s / 2, s, s);
  g.restore();
  label(g, text, x, y - s * 0.02, s * 0.7, PAPER_LIGHT);
}

/** 纸的底色与纤维 */
function paperFill(g: G, w: number, h: number, seed: number, tone = PAPER): void {
  g.fillStyle = tone;
  g.fillRect(0, 0, w, h);
  const r = rnd(seed);
  for (let i = 0; i < w * h * 260; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(120,96,60,0.05)' : 'rgba(255,250,236,0.07)';
    const x = r() * w;
    const y = r() * h;
    g.fillRect(x, y, 0.004 + r() * 0.05, 0.004);
  }
}

/** 山脊：若干座峰叠出来的轮廓，返回高度函数 */
function ridge(peaks: [number, number, number][], base: number, seed: number): (x: number) => number {
  const r = rnd(seed);
  const ph = [r() * 6, r() * 6, r() * 6];
  return (x: number) => {
    let h = base;
    for (const [c, a, w] of peaks) h = Math.max(h, base + a * Math.pow(Math.max(0, 1 - Math.abs(x - c) / w), 1.35));
    return h + Math.sin(x * 9 + ph[0]) * 0.012 + Math.sin(x * 23 + ph[1]) * 0.008 + Math.sin(x * 4.1 + ph[2]) * 0.02;
  };
}

function ridgePath(f: (x: number) => number, x0: number, x1: number): Path2D {
  const p = new Path2D();
  p.moveTo(x0, 0);
  for (let x = x0; x <= x1 + 1e-6; x += 0.02) p.lineTo(x, f(x));
  p.lineTo(x1, 0);
  p.closePath();
  return p;
}

/** 剪纸：先留一圈纸边，再在轮廓里上墨。paint 里的东西会被裁在轮廓内 */
function cut(g: G, path: Path2D, paint: () => void, tone = PAPER): void {
  g.save();
  g.strokeStyle = g.fillStyle = tone;
  g.lineWidth = 0.035;
  g.stroke(path);
  g.fill(path);
  g.clip(path);
  paint();
  g.restore();
}

/** 山：上浓下淡，几道皴 */
function mountain(g: G, f: (x: number) => number, x0: number, x1: number, top: number, tone: number, seed: number): void {
  cut(g, ridgePath(f, x0, x1), () => {
    const gr = g.createLinearGradient(0, top, 0, 0);
    gr.addColorStop(0, ink(Math.min(1, tone * 1.25)));
    gr.addColorStop(0.55, ink(tone * 0.7));
    gr.addColorStop(1, ink(tone * 0.22));
    g.fillStyle = gr;
    g.fillRect(x0, 0, x1 - x0, top + 0.1);
    const r = rnd(seed);
    g.strokeStyle = ink(tone * 0.5);
    for (let i = 0; i < (x1 - x0) * 26; i++) {
      const x = x0 + r() * (x1 - x0);
      const y = f(x) - 0.02 - r() * 0.12;
      g.lineWidth = 0.006 + r() * 0.01;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + (r() - 0.5) * 0.1, y - 0.1, x + (r() - 0.5) * 0.16, y - 0.16 - r() * 0.2);
      g.stroke();
    }
  });
}

/** 一棵松：干 + 几层横枝。画在已有的墨色上 */
function pine(g: G, x: number, y: number, s: number, a = 0.8): void {
  g.strokeStyle = ink(a);
  g.lineWidth = 0.02 * s;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + 0.03 * s, y + 0.2 * s, x - 0.02 * s, y + 0.42 * s);
  g.stroke();
  for (let i = 0; i < 4; i++) {
    const yy = y + (0.16 + i * 0.085) * s;
    const w = (0.2 - i * 0.035) * s;
    g.lineWidth = 0.034 * s;
    g.beginPath();
    g.moveTo(x - w, yy - 0.01 * s);
    g.quadraticCurveTo(x, yy + 0.05 * s, x + w, yy - 0.015 * s);
    g.stroke();
  }
}

function blobPath(blobs: [number, number, number][], x0: number, x1: number, foot: number): Path2D {
  const p = new Path2D();
  for (const [x, y, r] of blobs) {
    p.moveTo(x + r, y);
    p.arc(x, y, r, 0, Math.PI * 2);
  }
  p.rect(x0, 0, x1 - x0, foot);
  return p;
}

/** 地面上的行路：一串墨点。pts 是 [x, z]（纸上坐标，z 朝读者） */
function trail(g: G, pts: [number, number][], D: number): void {
  g.fillStyle = ink(0.42);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / 0.085));
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      g.beginPath();
      g.ellipse(x + W2, D / 2 - z, 0.016, 0.011, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** 路口：一道插纸人的缝，缝前两枚朱红的脚印 */
function footing(g: G, x: number, z: number): void {
  const cx = x + W2;
  const y = PD / 2 - z;
  g.strokeStyle = ink(0.8);
  g.lineWidth = 0.014;
  g.beginPath();
  g.moveTo(cx - 0.14, y);
  g.lineTo(cx + 0.14, y);
  g.stroke();
  g.fillStyle = VERMILION;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(cx + s * 0.05, y - 0.06, 0.024, 0.042, 0, 0, Math.PI * 2);
    g.fill();
  }
}

/** 册页：摊开 5.2 × 2.0 */
export const PW = 2.6;
export const PD = 2.0;
const W2 = PW;

export interface SpreadArt {
  ground: HTMLCanvasElement;
  /** 立起来的几层：画布 + 宽、高、左下角在纸上的 x、所在的 z */
  layers: { c: HTMLCanvasElement; w: number; h: number; x: number; z: number }[];
}

function groundBase(seed: number, name: string, verse: string): [HTMLCanvasElement, G] {
  const [c, g] = sheet(PW * 2, PD);
  paperFill(g, PW * 2, PD, seed);
  // 版框
  g.strokeStyle = ink(0.32);
  g.lineWidth = 0.012;
  g.strokeRect(0.09, 0.09, PW * 2 - 0.18, PD - 0.18);
  // 中缝
  const gr = g.createLinearGradient(W2 - 0.14, 0, W2 + 0.14, 0);
  gr.addColorStop(0, 'rgba(60,44,24,0)');
  gr.addColorStop(0.5, 'rgba(60,44,24,0.3)');
  gr.addColorStop(1, 'rgba(60,44,24,0)');
  g.fillStyle = gr;
  g.fillRect(W2 - 0.14, 0, 0.28, PD);
  // 题名与题句：右页的近角竖排（远处都让立起来的山挡着）
  label(g, name, PW * 2 - 0.3, 0.44, 0.2);
  label(g, verse, PW * 2 - 0.52, 0.6, 0.074, ink(0.62), FONT_KAI);
  seal(g, '游', PW * 2 - 0.3, 0.2, 0.13);
  return [c, g];
}

/** 一、渡：两岸，一条河从中缝流过 */
export function artFerry(path: [number, number][]): SpreadArt {
  const [ground, g] = groundBase(11, '渡', '野渡无人舟自横');
  // 河
  const river = new Path2D();
  river.moveTo(W2 - 0.82, 0.09);
  river.bezierCurveTo(W2 - 1.0, 0.7, W2 - 0.6, 1.3, W2 - 0.78, PD - 0.09);
  river.lineTo(W2 + 0.86, PD - 0.09);
  river.bezierCurveTo(W2 + 0.62, 1.3, W2 + 1.0, 0.7, W2 + 0.8, 0.09);
  river.closePath();
  g.save();
  g.clip(river);
  g.fillStyle = 'rgba(78,118,140,0.5)';
  g.fillRect(0, 0, PW * 2, PD);
  const r = rnd(5);
  g.strokeStyle = ink(0.42);
  for (let i = 0; i < 90; i++) {
    const x = W2 - 0.9 + r() * 1.8;
    const y = 0.12 + r() * (PD - 0.24);
    const w = 0.08 + r() * 0.16;
    g.lineWidth = 0.007;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + w / 2, y + 0.022, x + w, y);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = ink(0.5);
  g.lineWidth = 0.014;
  g.stroke(river);
  // 两头的栈桥
  g.fillStyle = ink(0.55);
  for (const sx of [-1, 1]) g.fillRect(W2 + sx * 0.84 - 0.17, PD / 2 - path[1][1] - 0.035, 0.34, 0.07);
  trail(g, [path[0], path[1]], PD);
  trail(g, [path[2], path[3]], PD);
  footing(g, path[0][0], path[0][1]);

  const layers: SpreadArt['layers'] = [];
  {
    const [c, lg] = sheet(PW * 2, 1.45);
    mountain(lg, ridge([[0.9, 0.75, 1.1], [2.3, 1.1, 1.0], [3.5, 0.85, 0.9], [4.6, 1.2, 0.8]], 0.2, 3), 0, PW * 2, 1.4, 0.5, 7);
    layers.push({ c, w: PW * 2, h: 1.45, x: -PW, z: -0.86 });
  }
  {
    // 近岸的林子
    const [c, lg] = sheet(1.5, 0.95);
    const blobs: [number, number, number][] = [[0.3, 0.5, 0.26], [0.62, 0.62, 0.3], [0.98, 0.5, 0.27], [1.22, 0.36, 0.2], [0.14, 0.32, 0.16]];
    cut(lg, blobPath(blobs, 0.02, 1.46, 0.28), () => {
      lg.fillStyle = ink(0.4);
      lg.fillRect(0, 0, 1.5, 1);
      for (const [x, y, rr] of blobs) pine(lg, x, y - rr * 0.9, rr * 3.2, 0.78);
    });
    layers.push({ c, w: 1.5, h: 0.95, x: -2.5, z: -0.42 });
  }
  {
    // 对岸的坡，坡上一座亭
    const [c, lg] = sheet(1.6, 1.0);
    const f = ridge([[0.95, 0.55, 0.75]], 0.16, 9);
    const p = ridgePath(f, 0.02, 1.58);
    p.rect(0.86, 0.6, 0.3, 0.3);
    p.moveTo(0.74, 0.9);
    p.lineTo(1.01, 1.0);
    p.lineTo(1.28, 0.9);
    p.closePath();
    cut(lg, p, () => {
      const gr = lg.createLinearGradient(0, 0.75, 0, 0);
      gr.addColorStop(0, ink(0.6));
      gr.addColorStop(1, ink(0.1));
      lg.fillStyle = gr;
      lg.fillRect(0, 0, 1.6, 0.74);
      lg.fillStyle = ink(0.8);
      lg.fillRect(0.7, 0.86, 0.62, 0.16);
      lg.fillRect(0.88, 0.6, 0.035, 0.27);
      lg.fillRect(1.1, 0.6, 0.035, 0.27);
      pine(lg, 0.4, 0.25, 0.9);
      pine(lg, 1.36, 0.2, 0.75);
    });
    layers.push({ c, w: 1.6, h: 1.0, x: 0.95, z: -0.4 });
  }
  layers.push(reeds(-2.55, 0.86, 21));
  return { ground, layers };
}

/** 前景的一丛芦苇 */
function reeds(x: number, z: number, seed: number): SpreadArt['layers'][0] {
  const [c, g] = sheet(1.05, 0.42);
  const r = rnd(seed);
  const p = new Path2D();
  const blades: [number, number, number][] = [];
  for (let i = 0; i < 16; i++) {
    const bx = 0.06 + r() * 0.93;
    const h = 0.18 + r() * 0.22;
    const lean = (r() - 0.5) * 0.16;
    blades.push([bx, h, lean]);
    p.moveTo(bx - 0.02, 0);
    p.quadraticCurveTo(bx + lean * 0.4, h * 0.6, bx + lean, h);
    p.quadraticCurveTo(bx + lean * 0.4 + 0.02, h * 0.6, bx + 0.02, 0);
    p.closePath();
  }
  p.rect(0.03, 0, 0.99, 0.05);
  cut(g, p, () => {
    g.fillStyle = ink(0.5);
    g.fillRect(0, 0, 1.1, 0.5);
  });
  return { c, w: 1.05, h: 0.42, x, z };
}

/** 二、山：一道深涧（正在中缝上），涧那头云封着路 */
export function artMountain(path: [number, number][]): SpreadArt {
  const [ground, g] = groundBase(31, '山', '云深不知处');
  // 涧
  const gorge = new Path2D();
  gorge.moveTo(W2 - 0.44, 0.09);
  gorge.bezierCurveTo(W2 - 0.3, 0.6, W2 - 0.5, 1.3, W2 - 0.36, PD - 0.09);
  gorge.lineTo(W2 + 0.4, PD - 0.09);
  gorge.bezierCurveTo(W2 + 0.3, 1.3, W2 + 0.5, 0.6, W2 + 0.42, 0.09);
  gorge.closePath();
  g.save();
  g.clip(gorge);
  const gr = g.createLinearGradient(W2 - 0.5, 0, W2 + 0.5, 0);
  gr.addColorStop(0, ink(0.55));
  gr.addColorStop(0.5, ink(0.9));
  gr.addColorStop(1, ink(0.55));
  g.fillStyle = gr;
  g.fillRect(0, 0, PW * 2, PD);
  g.restore();
  // 两岸的石棱
  const r = rnd(8);
  g.strokeStyle = ink(0.5);
  g.lineWidth = 0.012;
  for (const sx of [-1, 1])
    for (let i = 0; i < 22; i++) {
      const y = 0.12 + r() * (PD - 0.24);
      const x = W2 + sx * (0.46 + r() * 0.05);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + sx * (0.05 + r() * 0.12), y + (r() - 0.5) * 0.06);
      g.stroke();
    }
  trail(g, [path[0], path[1]], PD);
  trail(g, path.slice(2), PD);

  const layers: SpreadArt['layers'] = [];
  {
    const [c, lg] = sheet(PW * 2, 1.75);
    mountain(lg, ridge([[0.7, 1.0, 0.9], [1.9, 1.35, 0.8], [3.2, 1.1, 0.7], [4.4, 1.5, 0.9]], 0.25, 13), 0, PW * 2, 1.7, 0.4, 17);
    layers.push({ c, w: PW * 2, h: 1.75, x: -PW, z: -0.9 });
  }
  {
    // 涧这头的一面崖
    const [c, lg] = sheet(1.9, 1.05);
    const f = ridge([[0.5, 0.7, 0.6], [1.35, 0.5, 0.55]], 0.14, 19);
    mountain(lg, f, 0.02, 1.88, 0.95, 0.62, 23);
    pine(lg, 0.5, 0.52, 0.9, 0.9);
    pine(lg, 1.2, 0.34, 0.8, 0.9);
    layers.push({ c, w: 1.9, h: 1.05, x: -2.55, z: -0.5 });
  }
  {
    // 涧那头的主峰，峰腰一座亭
    const [c, lg] = sheet(2.0, 1.5);
    const f = ridge([[1.05, 1.15, 0.85], [0.3, 0.5, 0.4]], 0.16, 29);
    mountain(lg, f, 0.02, 1.98, 1.4, 0.7, 37);
    // 山脚的亭：这一页的出口
    lg.fillStyle = PAPER_LIGHT;
    lg.fillRect(0.5, 0.02, 0.26, 0.22);
    lg.fillStyle = ink(0.9);
    lg.beginPath();
    lg.moveTo(0.4, 0.24);
    lg.lineTo(0.63, 0.38);
    lg.lineTo(0.86, 0.24);
    lg.closePath();
    lg.fill();
    lg.fillRect(0.5, 0.02, 0.03, 0.22);
    lg.fillRect(0.73, 0.02, 0.03, 0.22);
    pine(lg, 1.3, 0.45, 1.0, 0.9);
    pine(lg, 1.72, 0.3, 0.8, 0.9);
    layers.push({ c, w: 2.0, h: 1.5, x: 0.55, z: -0.72 });
  }
  layers.push(reeds(-2.5, 0.88, 41));
  return { ground, layers };
}

/** 一片云（贴在纸带上，会被拉走） */
export function artCloud(w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  const r = rnd(77);
  const blobs: [number, number, number][] = [];
  for (let i = 0; i < 9; i++) blobs.push([0.16 + (i / 8) * (w - 0.32), h * (0.34 + r() * 0.24), h * (0.2 + r() * 0.14)]);
  const p = blobPath(blobs, 0.04, w - 0.04, h * 0.3);
  cut(
    g,
    p,
    () => {
      g.fillStyle = 'rgba(120,130,150,0.12)';
      g.fillRect(0, 0, w, h * 0.3);
      g.strokeStyle = ink(0.38);
      g.lineWidth = 0.012;
      for (const [x, y, rr] of blobs) {
        g.beginPath();
        g.arc(x, y - rr * 0.25, rr * 0.55, Math.PI * 0.15, Math.PI * 1.05);
        g.stroke();
      }
    },
    PAPER_LIGHT,
  );
  return c;
}

/** 一块石梁（平躺在纸面上，随纸带滑） */
export function artBridge(w: number, d: number): HTMLCanvasElement {
  const [c, g] = sheet(w, d);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, d);
  g.fillStyle = ink(0.3);
  g.fillRect(0.02, 0.02, w - 0.04, d - 0.04);
  g.strokeStyle = ink(0.7);
  g.lineWidth = 0.012;
  for (let x = 0.12; x < w; x += 0.12) {
    g.beginPath();
    g.moveTo(x, 0.03);
    g.lineTo(x, d - 0.03);
    g.stroke();
  }
  g.strokeRect(0.02, 0.02, w - 0.04, d - 0.04);
  return c;
}

/** 三、台：左页一条山道、一道壕，右页是观星台 */
export function artTerrace(path: [number, number][]): SpreadArt {
  const [ground, g] = groundBase(51, '台', '手可摘星辰');
  // 壕
  g.fillStyle = ink(0.78);
  const moat = new Path2D();
  moat.moveTo(W2 + 0.02, 0.09);
  moat.bezierCurveTo(W2 + 0.2, 0.7, W2 + 0.0, 1.3, W2 + 0.12, PD - 0.09);
  moat.lineTo(W2 + 0.78, PD - 0.09);
  moat.bezierCurveTo(W2 + 0.66, 1.3, W2 + 0.86, 0.7, W2 + 0.7, 0.09);
  moat.closePath();
  g.fill(moat);
  trail(g, [path[0], path[1]], PD);
  trail(g, [path[2], path[3]], PD);
  // 台基前的一片铺地
  g.strokeStyle = ink(0.3);
  g.lineWidth = 0.008;
  for (let i = 0; i < 8; i++) g.strokeRect(W2 + 1.26 + (i % 4) * 0.31, 0.7 + Math.floor(i / 4) * 0.3, 0.29, 0.28);
  // 桥头的刻字
  label(g, '月出桥合', W2 + 1.07, PD / 2 - 0.05, 0.105, VERMILION);

  const layers: SpreadArt['layers'] = [];
  {
    // 远山只到半腰：上面是天
    const [c, lg] = sheet(PW * 2, 0.95);
    mountain(lg, ridge([[0.8, 0.5, 1.0], [2.2, 0.7, 0.9], [3.9, 0.55, 1.2]], 0.16, 53), 0, PW * 2, 0.9, 0.5, 57);
    layers.push({ c, w: PW * 2, h: 0.95, x: -PW, z: -0.8 });
  }
  {
    const [c, lg] = sheet(1.7, 0.9);
    const f = ridge([[0.6, 0.6, 0.7]], 0.14, 59);
    mountain(lg, f, 0.02, 1.68, 0.8, 0.62, 61);
    pine(lg, 0.55, 0.42, 1.0, 0.9);
    pine(lg, 1.2, 0.22, 0.8, 0.9);
    layers.push({ c, w: 1.7, h: 0.9, x: -2.55, z: -0.55 });
  }
  layers.push(reeds(-2.5, 0.88, 63));
  return { ground, layers };
}

/** 天幕：一整张立着的纸。颜色由材质去染（昼、霞、夜） */
export function artSky(w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  paperFill(g, w, h, 71, '#f1ead8');
  const gr = g.createLinearGradient(0, h, 0, 0);
  gr.addColorStop(0, 'rgba(70,96,140,0.38)');
  gr.addColorStop(1, 'rgba(70,96,140,0.04)');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  return c;
}

/** 夜里才显的星：北斗在左，角宿两星在右上；客星不画在这儿（它只在镜中） */
export const SKY_W = PW * 2;
export const SKY_H = 2.2;
export const DIPPER: [number, number][] = [
  [0.5, 1.8],
  [0.78, 1.88],
  [1.02, 1.82],
  [1.26, 1.74],
  [1.34, 1.52],
  [1.66, 1.48],
  [1.7, 1.7],
];
export const SPICA: [number, number][] = [
  [3.05, 1.94],
  [3.3, 1.66],
];
/** 客星：角宿两星里低的那一颗之南 */
export const GUEST: [number, number] = [3.42, 1.4];

export function artStars(w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  const r = rnd(91);
  for (let i = 0; i < 150; i++) {
    g.fillStyle = `rgba(255,250,230,${0.3 + r() * 0.6})`;
    g.beginPath();
    g.arc(r() * w, h * 0.42 + r() * h * 0.56, 0.006 + r() * 0.01, 0, Math.PI * 2);
    g.fill();
  }
  const star = (x: number, y: number, s: number) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, s);
    gr.addColorStop(0, 'rgba(255,252,236,1)');
    gr.addColorStop(0.3, 'rgba(255,244,200,0.7)');
    gr.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  };
  g.strokeStyle = 'rgba(255,244,210,0.5)';
  g.lineWidth = 0.008;
  for (const grp of [DIPPER, SPICA]) {
    g.beginPath();
    grp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    for (const [x, y] of grp) star(x, y, 0.05);
  }
  label(g, '北斗', 0.86, 1.6, 0.09, 'rgba(255,244,210,0.75)', FONT_KAI);
  label(g, '角', SPICA[0][0] - 0.16, SPICA[0][1], 0.09, 'rgba(255,244,210,0.75)', FONT_KAI);
  return c;
}

/** 观星台：收分的高台，台顶一圈栏、一架小仪；门洞留空（门是另一片纸） */
export const TOWER = { w: 1.6, h: 1.55, door: [0.22, 0.02, 0.3, 0.44] as [number, number, number, number], top: 1.02 };
export function artTower(): HTMLCanvasElement {
  const { w, h, door, top } = TOWER;
  const [c, g] = sheet(w, h);
  const p = new Path2D();
  p.moveTo(0.04, 0);
  p.lineTo(0.22, top - 0.08);
  p.lineTo(0.1, top - 0.08);
  p.lineTo(0.1, top);
  p.lineTo(w - 0.1, top);
  p.lineTo(w - 0.1, top - 0.08);
  p.lineTo(w - 0.22, top - 0.08);
  p.lineTo(w - 0.04, 0);
  p.closePath();
  // 栏
  p.rect(0.14, top, w - 0.28, 0.12);
  // 小仪：一根柱、三道环
  p.rect(w * 0.62 - 0.02, top + 0.1, 0.04, 0.12);
  p.moveTo(w * 0.62 + 0.17, top + 0.36);
  p.arc(w * 0.62, top + 0.36, 0.17, 0, Math.PI * 2);
  cut(g, p, () => {
    const gr = g.createLinearGradient(0, top, 0, 0);
    gr.addColorStop(0, ink(0.5));
    gr.addColorStop(1, ink(0.22));
    g.fillStyle = gr;
    g.fillRect(0, 0, w, top);
    // 砖缝
    g.strokeStyle = ink(0.42);
    g.lineWidth = 0.007;
    for (let y = 0.1; y < top - 0.1; y += 0.1) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
      for (let x = (Math.round(y * 10) % 2) * 0.1; x < w; x += 0.2) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + 0.1);
        g.stroke();
      }
    }
    // 台沿、栏杆
    g.fillStyle = ink(0.8);
    g.fillRect(0, top - 0.08, w, 0.08);
    g.fillStyle = PAPER;
    g.fillRect(0.14, top, w - 0.28, 0.12);
    g.strokeStyle = ink(0.8);
    g.lineWidth = 0.014;
    g.strokeRect(0.15, top + 0.005, w - 0.3, 0.105);
    for (let x = 0.26; x < w - 0.2; x += 0.12) {
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, top + 0.11);
      g.stroke();
    }
    // 小仪
    g.fillStyle = PAPER;
    g.beginPath();
    g.arc(w * 0.62, top + 0.36, 0.17, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = ink(0.8);
    g.fillRect(w * 0.62 - 0.02, top + 0.1, 0.04, 0.12);
    g.lineWidth = 0.016;
    g.beginPath();
    g.arc(w * 0.62, top + 0.36, 0.15, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.ellipse(w * 0.62, top + 0.36, 0.15, 0.05, 0.5, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.ellipse(w * 0.62, top + 0.36, 0.05, 0.15, 0.3, 0, Math.PI * 2);
    g.stroke();
    // 门洞与门楣
    const [dx, dy, dw, dh] = door;
    g.fillStyle = ink(0.92);
    g.beginPath();
    g.moveTo(dx, dy);
    g.lineTo(dx, dy + dh - dw / 2);
    g.arc(dx + dw / 2, dy + dh - dw / 2, dw / 2, Math.PI, 0, true);
    g.lineTo(dx + dw, dy);
    g.closePath();
    g.fill();
    g.fillStyle = PAPER_LIGHT;
    g.fillRect(dx - 0.14, dy + dh + 0.05, dw + 0.5, 0.15);
    g.strokeStyle = ink(0.7);
    g.lineWidth = 0.008;
    g.strokeRect(dx - 0.14, dy + dh + 0.05, dw + 0.5, 0.15);
  });
  // 门楣上的字要横着读
  g.save();
  g.translate(door[0] + door[2] / 2 + 0.11, door[1] + door[3] + 0.122);
  g.scale(1, -1);
  g.font = `600 0.105px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = VERMILION;
  g.fillText('日入而启', 0, 0.005);
  g.restore();
  return c;
}

/** 门扇 */
export function artDoor(w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  const p = new Path2D();
  p.moveTo(0, 0);
  p.lineTo(0, h - w / 2);
  p.arc(w / 2, h - w / 2, w / 2, Math.PI, 0, true);
  p.lineTo(w, 0);
  p.closePath();
  cut(g, p, () => {
    g.fillStyle = 'rgba(150,52,38,0.92)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(240,205,120,0.9)';
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 4; j++) {
        g.beginPath();
        g.arc(0.06 + i * ((w - 0.12) / 2), 0.06 + j * 0.085, 0.012, 0, Math.PI * 2);
        g.fill();
      }
    g.strokeStyle = ink(0.7);
    g.lineWidth = 0.01;
    g.beginPath();
    g.moveTo(w / 2, 0);
    g.lineTo(w / 2, h);
    g.stroke();
  });
  return c;
}

/** 吊桥：一块木板 */
export function artPlank(w: number, d: number): HTMLCanvasElement {
  const [c, g] = sheet(w, d);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, d);
  g.fillStyle = 'rgba(120,84,48,0.6)';
  g.fillRect(0.015, 0.015, w - 0.03, d - 0.03);
  g.strokeStyle = ink(0.6);
  g.lineWidth = 0.008;
  for (let x = 0.09; x < w; x += 0.09) {
    g.beginPath();
    g.moveTo(x, 0.015);
    g.lineTo(x, d - 0.015);
    g.stroke();
  }
  g.strokeRect(0.015, 0.015, w - 0.03, d - 0.03);
  return c;
}

/** 天轮：日、霞、月、星四格，顺时针排 */
export const SKY_NAMES = ['日', '霞', '月', '星'];
export function artDial(R: number): HTMLCanvasElement {
  const [c, g] = sheet(R * 2, R * 2);
  g.translate(R, R);
  const fills = ['#f3e2a4', '#e9a877', '#3b4a72', '#1f2a4a'];
  for (let i = 0; i < 4; i++) {
    // 第 i 格的正中在「上方顺时针转 i×90°」的位置
    const mid = Math.PI / 2 - (i * Math.PI) / 2;
    g.fillStyle = fills[i];
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, R * 0.96, mid - Math.PI / 4, mid + Math.PI / 4);
    g.closePath();
    g.fill();
    g.save();
    g.rotate(mid - Math.PI / 2);
    const y = R * 0.6;
    if (i === 0) {
      g.fillStyle = '#c8442e';
      g.beginPath();
      g.arc(0, y, R * 0.17, 0, Math.PI * 2);
      g.fill();
    } else if (i === 1) {
      g.fillStyle = '#c8442e';
      g.beginPath();
      g.arc(0, y - R * 0.12, R * 0.17, 0, Math.PI);
      g.fill();
      g.fillStyle = 'rgba(60,40,50,0.7)';
      g.fillRect(-R * 0.3, y - R * 0.14, R * 0.6, R * 0.03);
    } else if (i === 2) {
      g.fillStyle = '#f4ecd0';
      g.beginPath();
      g.arc(0, y, R * 0.17, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = fills[2];
      g.beginPath();
      g.arc(R * 0.08, y + R * 0.03, R * 0.15, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = '#f4ecd0';
      const pts = [
        [-0.2, 0.1],
        [-0.1, 0.14],
        [0, 0.1],
        [0.08, 0.02],
        [0.2, 0.0],
        [0.24, -0.1],
        [0.1, -0.12],
      ];
      for (const [x, yy] of pts) {
        g.beginPath();
        g.arc(x * R, y + yy * R, R * 0.028, 0, Math.PI * 2);
        g.fill();
      }
    }
    label(g, SKY_NAMES[i], 0, R * 0.28, R * 0.2, i < 2 ? ink(0.8) : '#f4ecd0');
    g.restore();
  }
  g.strokeStyle = ink(0.75);
  g.lineWidth = R * 0.035;
  g.beginPath();
  g.arc(0, 0, R * 0.96, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = R * 0.02;
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a) * R * 0.96, Math.sin(a) * R * 0.96);
    g.stroke();
  }
  g.fillStyle = '#d9b45e';
  g.beginPath();
  g.arc(0, 0, R * 0.07, 0, Math.PI * 2);
  g.fill();
  return c;
}

/** 天轮顶上的框：框住的那一格就是此刻的天 */
export function artDialFrame(w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  g.strokeStyle = VERMILION;
  g.lineWidth = 0.035;
  g.beginPath();
  g.moveTo(0.03, 0.02);
  g.lineTo(0.03, h - 0.03);
  g.lineTo(w - 0.03, h - 0.03);
  g.lineTo(w - 0.03, 0.02);
  g.stroke();
  return c;
}

/** 拉条露在页边外头的那一截：一个字、两个箭头 */
export function artTab(text: string, w: number, d: number): HTMLCanvasElement {
  const [c, g] = sheet(w, d);
  const p = new Path2D();
  p.roundRect(0.01, 0.01, w - 0.02, d - 0.02, 0.06);
  cut(
    g,
    p,
    () => {
      g.fillStyle = 'rgba(179,58,43,0.16)';
      g.fillRect(0, 0, w, d);
      g.strokeStyle = VERMILION;
      g.lineWidth = 0.014;
      g.strokeRect(0.035, 0.035, w - 0.07, d - 0.07);
      g.fillStyle = VERMILION;
      for (const s of [-1, 1]) {
        const x = w / 2 + s * w * 0.33;
        g.beginPath();
        g.moveTo(x + s * 0.07, d / 2);
        g.lineTo(x - s * 0.02, d / 2 + 0.06);
        g.lineTo(x - s * 0.02, d / 2 - 0.06);
        g.closePath();
        g.fill();
      }
    },
    PAPER_LIGHT,
  );
  label(g, text, w / 2, d / 2, 0.19, VERMILION);
  return c;
}

/** 翻页的纸签：露在右页边外头 */
export function artTurn(w: number, d: number): HTMLCanvasElement {
  const [c, g] = sheet(w, d);
  const p = new Path2D();
  p.roundRect(0.01, 0.01, w - 0.02, d - 0.02, 0.06);
  cut(
    g,
    p,
    () => {
      g.fillStyle = 'rgba(179,58,43,0.16)';
      g.fillRect(0, 0, w, d);
      g.fillStyle = VERMILION;
      for (const k of [0, 1]) {
        const x = w * 0.62 + k * 0.1;
        g.beginPath();
        g.moveTo(x + 0.08, d / 2);
        g.lineTo(x, d / 2 + 0.075);
        g.lineTo(x, d / 2 - 0.075);
        g.closePath();
        g.fill();
      }
    },
    PAPER_LIGHT,
  );
  label(g, '翻', w * 0.34, d / 2, 0.19, VERMILION);
  return c;
}

/** 行人：斗笠、长衫、一根杖。朱色的是你，墨色的是他 */
export function artFigure(color: string, staffLeft = false): HTMLCanvasElement {
  const w = 0.3;
  const h = 0.44;
  const [c, g] = sheet(w, h);
  const p = new Path2D();
  p.moveTo(0.06, 0);
  p.lineTo(0.105, 0.3);
  p.lineTo(0.195, 0.3);
  p.lineTo(0.24, 0);
  p.closePath();
  p.moveTo(0.03, 0.335);
  p.lineTo(0.15, 0.425);
  p.lineTo(0.27, 0.335);
  p.closePath();
  p.rect(0.12, 0.29, 0.06, 0.06);
  const sx = staffLeft ? 0.04 : 0.26;
  p.rect(sx - 0.012, 0, 0.024, 0.37);
  cut(g, p, () => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,240,215,0.85)';
    g.fillRect(0.125, 0.295, 0.05, 0.045);
    g.fillStyle = 'rgba(20,20,26,0.35)';
    g.fillRect(0.03, 0.335, 0.24, 0.012);
    g.fillRect(0.1, 0.17, 0.1, 0.014);
  });
  return c;
}

/** 书签：一条朱笺，顶上剪着那个行人 */
export function artBookmark(w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  g.fillStyle = VERMILION;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(245,225,170,0.8)';
  g.lineWidth = 0.008;
  g.strokeRect(0.02, 0.02, w - 0.04, h - 0.04);
  label(g, '卧游', w / 2, h * 0.52, w * 0.42, 'rgba(250,232,190,0.92)');
  return c;
}

/** 封面的题签 */
export function artTitle(w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  paperFill(g, w, h, 5, '#efe6cf');
  g.strokeStyle = ink(0.6);
  g.lineWidth = 0.012;
  g.strokeRect(0.03, 0.03, w - 0.06, h - 0.06);
  label(g, '卧游册', w / 2, h - 0.24, 0.2);
  return c;
}

/** 封面的布纹 */
export function artCover(w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  g.fillStyle = '#3d2622';
  g.fillRect(0, 0, w, h);
  const r = rnd(3);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    g.fillRect(r() * w, r() * h, 0.03, 0.004);
  }
  return c;
}

/** 镜中才显的批注 */
export function artNote(cols: string[], w: number, h: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  // 竖排，自右向左
  cols.forEach((t, i) => label(g, t, w - 0.1 - i * 0.16, h - 0.09, 0.105, '#ffffff', FONT_KAI));
  return c;
}

/** 渡船：俯看的一叶舟，船尾一顶篷 */
export function artBoat(w: number, d: number): HTMLCanvasElement {
  const [c, g] = sheet(w, d);
  const p = new Path2D();
  p.moveTo(0.02, d / 2);
  p.quadraticCurveTo(w * 0.2, d - 0.02, w * 0.5, d - 0.02);
  p.quadraticCurveTo(w * 0.8, d - 0.02, w - 0.02, d / 2);
  p.quadraticCurveTo(w * 0.8, 0.02, w * 0.5, 0.02);
  p.quadraticCurveTo(w * 0.2, 0.02, 0.02, d / 2);
  p.closePath();
  cut(g, p, () => {
    g.fillStyle = 'rgba(120,84,48,0.62)';
    g.fillRect(0, 0, w, d);
    g.strokeStyle = ink(0.6);
    g.lineWidth = 0.008;
    for (let x = 0.1; x < w; x += 0.08) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, d);
      g.stroke();
    }
    g.fillStyle = ink(0.72);
    g.fillRect(w * 0.6, d * 0.2, w * 0.2, d * 0.6);
  });
  return c;
}

/** 一粒星的光晕 */
export function artGlow(px = 128): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  const m = px / 2;
  const gr = g.createRadialGradient(m, m, 0, m, m, m);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.12, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, px, px);
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = px * 0.012;
  g.beginPath();
  g.moveTo(m, px * 0.06);
  g.lineTo(m, px * 0.94);
  g.moveTo(px * 0.06, m);
  g.lineTo(px * 0.94, m);
  g.stroke();
  return c;
}

// ---------- 把画布变成纸片 ----------

/** 立着的剪纸：原点在底边正中（好绕着底边折起来） */
export function standee(c: HTMLCanvasElement, w: number, h: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h / 2, 0);
  const map = canvasTex(c);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.92, metalness: 0 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** 平躺在纸面上的一片 */
export function flat(c: HTMLCanvasElement, w: number, d: number, alpha = false): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.92, metalness: 0, alphaTest: alpha ? 0.5 : 0, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  m.castShadow = alpha;
  return m;
}
