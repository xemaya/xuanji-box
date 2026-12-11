/**
 * 师父那一夜的星图（DESIGN「星图」）：终章照到匣顶天盘上、爬上藻顶的那一片；第五关 G3 拿它做连弧圈里糊掉的细点。
 *
 * 星就是第二关那片天（sky.ts：星官、真天极、客星），在这里换成盖图：北极在中心，离中心照去极度等比，
 * 赤道落在第一关天盘那一圈二十八宿分度上（半径 1.33），角宿距星摆在 −X（青龙面），客星在角宿边、赤道圈外一点。
 * 算位置的纯函数在 logic.ts 的 chartFromDirs（logic.check 验）；这里只把 Sky 换成它要的样子，再画到画布上。
 *
 * 画布坐标：中心是天盘中心；画布 +x = 世界 +X，画布 +y = 世界 +Z（和 top.ts 的天盘画布同一个摆法）。
 * 天盘上用 plate: true（沿东西轴翻一次，和第一关刻的北斗、第二关抬头看的那片天同一个手性，见 logic.ts 的 onPlate）。
 */
import type { Sky } from '../sky';
import { CHART_MAX_QUJI, CHART_R_EQ, chartFromDirs, chartR, type Chart, type V3 } from './logic';

const t3 = (v: { x: number; y: number; z: number }): V3 => [v.x, v.y, v.z];

/** 从 sky.ts 那片天算出星图（游戏里 buildSky 之后调一次） */
export function chartOfSky(sky: Pick<Sky, 'pole' | 'figures' | 'guest'>, maxQuji = CHART_MAX_QUJI): Chart {
  return chartFromDirs(
    {
      pole: t3(sky.pole),
      figures: sky.figures.map((f) => ({ name: f.name, stars: f.stars.map(t3), links: f.links, color: f.color })),
      guest: t3(sky.guest),
    },
    maxQuji,
  );
}

export interface ChartDraw {
  /** 画布边长（像素） */
  px: number;
  /** 一个世界单位多少像素 */
  scale: number;
  /**
   * 客星怎么画：flare = 比别的星亮、带一圈晕（照匣那一下，「多出来的那一颗」）；
   * plain = 和别的星一样（第五关的细点：客星分不出来，第五关诚实条件 6）；none = 不画。
   */
  guest: 'flare' | 'plain' | 'none';
  /** 星官连线、二十八宿分界线和赤道圈 */
  lines: boolean;
  /**
   * 二十八宿分界线在这一段（世界单位的半径）断开：天盘上第一关刻的分度圈正好在这一段（r 1.30–1.36），
   * 线从盘心一路过来，落到刻好的那一格上接上，出了圈再接着往外：「一颗颗对上」看得出来
   */
  gap?: [number, number];
  /** 高斯糊（像素；第五关用） */
  blur?: number;
  /** 整体亮度 0..1 */
  alpha?: number;
  /** 照在天盘上（从上往下看）：沿东西轴翻一次（logic.ts 的 onPlate）。藻顶上不翻 */
  plate?: boolean;
}

/** 二十八宿分界线：从中心辐射出去，等分 28 份，一根正对 −X（角宿距星） */
export const LODGE_LINES = 28;

/** 把星图画到一张透明画布上（白色加亮度，贴图时用加色混合） */
export function starmapCanvas(chart: Chart, o: ChartDraw): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = o.px;
  const g = c.getContext('2d')!;
  g.translate(o.px / 2, o.px / 2);
  g.globalAlpha = o.alpha ?? 1;
  if (o.blur) g.filter = `blur(${o.blur}px)`;
  const P = (x: number, z: number): [number, number] => [x * o.scale, (o.plate ? -z : z) * o.scale];
  const rgb = (hex: number, k: number) => {
    const r = (hex >> 16) & 255;
    const gg = (hex >> 8) & 255;
    const b = hex & 255;
    const w = (v: number) => Math.round(v + (255 - v) * k);
    return `rgb(${w(r)},${w(gg)},${w(b)})`;
  };
  // 天盘上那张是「铺在铜面上的光」（主 session G4 条件 2、美术评审 r1）：星点小而锐，连线、分界线淡，
  // 分界线冷色、往外渐淡，出了第一关的金环不远就收；靠月光的冷和铜面的暖分开，不画成天象馆投影那样的白亮团
  const bold = o.plate ? 1 : 0;
  if (o.lines) {
    g.strokeStyle = `rgba(200,225,255,${0.22 + 0.06 * bold})`;
    g.lineWidth = Math.max(1, o.px / 900) * (1 + 0.15 * bold);
    const rMax = (o.plate ? Math.min(chartR(CHART_MAX_QUJI), 1.75) : chartR(CHART_MAX_QUJI)) * o.scale;
    if (o.plate) {
      const fade = g.createRadialGradient(0, 0, 0.2 * o.scale, 0, 0, rMax);
      fade.addColorStop(0, 'rgba(176,206,250,0.34)');
      fade.addColorStop(0.7, 'rgba(176,206,250,0.2)');
      fade.addColorStop(1, 'rgba(176,206,250,0)');
      g.strokeStyle = fade;
    }
    const seg = o.gap
      ? [
          [0.12 * o.scale, o.gap[0] * o.scale],
          [o.gap[1] * o.scale, rMax],
        ]
      : [[0.12 * o.scale, rMax]];
    for (let k = 0; k < LODGE_LINES; k++) {
      const a = Math.PI + (k / LODGE_LINES) * Math.PI * 2;
      for (const [r0, r1] of seg) {
        g.beginPath();
        g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        g.stroke();
      }
    }
    g.save();
    // 天盘上分度圈那一段留给第一关的刻线：赤道圈画细、画淡
    if (o.gap) g.strokeStyle = 'rgba(200,225,255,0.3)';
    else g.lineWidth *= 1 + 0.6 * bold;
    g.beginPath();
    g.arc(0, 0, CHART_R_EQ * o.scale, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    g.strokeStyle = `rgba(200,225,255,${0.4 - 0.12 * bold})`;
    if (o.plate) g.lineWidth = Math.max(1, o.px / 900) * 0.9;
    for (const [a, b] of chart.links) {
      const [ax, ay] = P(chart.stars[a].x, chart.stars[a].z);
      const [bx, by] = P(chart.stars[b].x, chart.stars[b].z);
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
    }
  }
  const dotR = Math.max(1.2, o.px / 520) * (1 + 0.15 * bold);
  for (const s of chart.stars) {
    if (s.guest && o.guest !== 'plain') continue;
    const [x, y] = P(s.x, s.z);
    const big = s.name === '北斗' || s.name === '北辰' || s.name === '大角' || s.name === '心' ? 1.5 : 1;
    if (bold) {
      // 一圈很窄的光晕（星核的 1.8 倍），星核实、边清楚
      const R = dotR * big * 1.8;
      const glow = g.createRadialGradient(x, y, dotR * big * 0.6, x, y, R);
      glow.addColorStop(0, 'rgba(210,232,255,0.3)');
      glow.addColorStop(1, 'rgba(210,232,255,0)');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(x, y, R, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = s.guest ? rgb(0xa9d4ff, 0.5) : rgb(s.color, 0.55);
    g.beginPath();
    g.arc(x, y, dotR * big, 0, Math.PI * 2);
    g.fill();
    if (bold) {
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath();
      g.arc(x, y, dotR * big * 0.45, 0, Math.PI * 2);
      g.fill();
    }
  }
  if (o.guest === 'flare') {
    const [x, y] = P(chart.guest.x, chart.guest.z);
    // 天盘上晕放大到一眼找得到（G4），但晕往外很快变淡：亮的是星核，不是一个暖色圆片（大圆片在铜面上读成一颗铜珠）
    const R = dotR * (bold ? 12 : 7);
    const halo = g.createRadialGradient(x, y, 0, x, y, R);
    // 客星暖黄（美术评审 r1 不挡第 1 条）：别的星都是冷白，它压在第一关青龙面那条青色嵌线边上，同色就被抢掉；和子正藻顶上看到的那颗一样暖
    halo.addColorStop(0, 'rgba(255,246,214,1)');
    halo.addColorStop(bold ? 0.1 : 0.18, 'rgba(255,212,128,0.85)');
    if (bold) halo.addColorStop(0.32, 'rgba(255,196,110,0.22)');
    halo.addColorStop(1, 'rgba(255,180,80,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(x, y, R, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff6dc';
    g.beginPath();
    g.arc(x, y, dotR * 1.6, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}
