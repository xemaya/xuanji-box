import {
  bamboo, blot, boat, bridge, cloud, corner, crane, dice, dot, far, frame, fret, geese, gold, grove, leafy, line, orchid, pavilion, peak, pine, plum, plumBranch, range, rocks, rose, scroll, silver, smooth,
  water, willow, wire, within, BARE, type G2, type XY,
} from './brush5';
import { TRACK, LANES, BOLT_MARKS, MAIN } from './logic';
import { CLAWS } from './motif5';

/**
 * 奁上的描金：每一面画什么、画在大图的哪一块。一面一幅，尺寸就是器物上那一面的尺寸（分米），画好拼在一张大图上，
 * 整只奁的描金只用一种材质。颜色、起伏、光泽由 lac5.ts 烘。
 */
export const PPU = 300;
export const SHEET = { w: 2048, h: 3072 };

export interface Patch {
  /** 在大图上的左上角（像素） */
  x: number;
  y: number;
  /** 多大（分米） */
  w: number;
  h: number;
}

/** 右侧板那道沟：格点间距、沟宽、左下角在板面上的位置（板面左下角为原点） */
export const GROOVE = { u: 0.226, w: 0.098, x: 0.37, y: 0.232 };

export type Face = 'back' | 'door' | 'left' | 'right' | 'rail' | 'ti0' | 'ti1' | 'ti2' | 'slope' | 'side' | 'top' | 'rim' | 'post' | 'inner' | 'sill' | 'plain';
const SIZE: Record<Face, [number, number]> = {
  back: [3.86, 1.98],
  door: [1.84, 1.38],
  post: [0.5, 1.98],
  left: [2.32, 1.36],
  right: [2.32, 1.36],
  rail: [3.66, 0.5],
  sill: [2.32, 0.42],
  ti0: [3.18, 0.36],
  ti1: [3.18, 0.36],
  ti2: [3.18, 0.36],
  side: [2.8, 0.74],
  slope: [4.2, 0.74],
  plain: [1.4, 0.74],
  top: [3.3, 1.9],
  rim: [2.7, 0.36],
  inner: [4.06, 2.7],
};

export const PATCH: Record<Face, Patch> = (() => {
  const out = {} as Record<Face, Patch>;
  const gap = 10;
  let x = gap;
  let y = gap;
  let tall = 0;
  for (const f of ['back', 'post', 'door', 'left', 'right', 'plain', 'inner', 'sill', 'top', 'side', 'rail', 'rim', 'slope', 'ti0', 'ti1', 'ti2'] as Face[]) {
    const [w, h] = SIZE[f];
    if (x + w * PPU + gap > SHEET.w) {
      x = gap;
      y += tall + gap;
      tall = 0;
    }
    out[f] = { x, y, w, h };
    x += w * PPU + gap;
    tall = Math.max(tall, h * PPU);
  }
  if (y + tall > SHEET.h) console.warn('[l5] 描金大图放不下', y + tall);
  return out;
})();

type Draw = (g: G2, w: number, h: number) => void;

/** 出图的几幅描金（art/prompts.tsv 的 l5_*）。没载到就用这里的笔画顶着 */
export const ART5 = ['l5_shanshui', 'l5_yebo', 'l5_yunhe', 'l5_chanzhi', 'l5_zhezhi', 'l5_yinpian'] as const;
export type Art = Partial<Record<(typeof ART5)[number], CanvasImageSource>>;

/**
 * 把一幅出图的描金印到这一面上：图里亮的地方就是金（或银），底色不要。金的厚薄、磨损、起伏照旧由 lac5.ts 烘。
 * [x, y, w, h] 是图上取哪一块（0..1，横着可以出界，接着绕回来）；m 是四围留多少边
 */
function stamp(g: G2, img: CanvasImageSource, [x, y, sw, sh]: [number, number, number, number], w: number, h: number, o: { silver?: boolean; m?: number; gain?: number } = {}): void {
  const m = o.m ?? 0;
  const { width, height } = img as { width: number; height: number };
  const c = document.createElement('canvas');
  c.width = Math.round((w - m * 2) * PPU);
  c.height = Math.round((h - m * 2) * PPU);
  const q = c.getContext('2d')!;
  const [kx, ky] = [c.width / (sw * width), c.height / (sh * height)];
  q.filter = `brightness(${o.gain ?? 1.05}) contrast(1.35)`;
  q.imageSmoothingQuality = 'high';
  for (let i = Math.floor(x); i < x + sw; i++) q.drawImage(img, (i - x) * width * kx, -y * height * ky, width * kx, height * ky);
  q.filter = 'none';
  q.globalCompositeOperation = 'multiply';
  q.fillStyle = o.silver ? '#00f' : '#f00';
  q.fillRect(0, 0, c.width, c.height);
  g.save();
  g.globalCompositeOperation = 'lighten';
  g.drawImage(c, m, m, w - m * 2, h - m * 2);
  g.restore();
}
/** 有出图的用出图，没有用笔画 */
const withArt = (art: Art): Partial<Record<Face, Draw>> => {
  const out: Partial<Record<Face, Draw>> = {};
  const { l5_shanshui: hill, l5_yebo: night, l5_yunhe: sky, l5_chanzhi: vine, l5_zhezhi: twig, l5_yinpian: foil } = art;
  if (hill) out.back = (g, w, h) => {
    stamp(g, hill, [0, 0.2, 1, 0.535], w, h, { m: 0.06, gain: 1.35 });
    frame(g, w, h, 0.035, 0.018);
  };
  if (night) out.left = (g, w, h) => {
    stamp(g, night, [0.015, 0.03, 0.97, 0.95], w, h, { m: 0.055, gain: 1.35 });
    frame(g, w, h, 0.035, 0.016);
  };
  if (sky) {
    const band: (x: number, k: number) => Draw = (x, k) => (g, w, h) => {
      stamp(g, sky, [x, 0.02, k, 0.86], w, h, { m: 0.03, gain: 0.98 });
      line(g, [[0.02, h - 0.028], [w - 0.02, h - 0.028]], 0.016, gold(), () => 1);
      line(g, [[0.02, 0.028], [w - 0.02, 0.028]], 0.012, gold(), () => 1);
    };
    out.slope = band(-0.44, 1.2);
    out.side = band(-0.03, 0.8);
  }
  if (vine) {
    const strip: (k: number) => Draw = (k) => (g, w, h) => {
      stamp(g, vine, [0.13, 0.14, k, 0.72], w, h, { m: 0.05, gain: 1.4 });
      frame(g, w, h, 0.028, 0.013);
    };
    out.rail = strip(1.58);
    out.sill = strip(1.22);
  }
  if (twig) for (const [f, x, y] of [['ti0', 0, 0.02], ['ti1', 0.35, 0.3], ['ti2', 0.7, 0.54]] as const) out[f] = (g, w, h) => {
    stamp(g, twig, [x, y, 1, 0.44], w, h, { m: 0.03, gain: 1.35 });
    frame(g, w, h, 0.022, 0.011);
  };
  if (foil) out.inner = (g, w, h) => {
    const [cx, cy] = [w / 2 + INNER.cx, h / 2 - INNER.cy];
    const ring = (r: number, rule: CanvasFillRule, f: () => void) => {
      g.save();
      g.beginPath();
      if (rule === 'evenodd') g.rect(0, 0, w, h);
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.clip(rule);
      f();
      g.restore();
    };
    ring(INNER.r - 0.05, 'evenodd', () => stamp(g, foil, [0, 0, 1, 1], w, h, { silver: true, m: 0.02, gain: 0.98 }));
    // 圈外头的粗干分出一枝，穿过玉圈横过去：正午那只鸟就落在这根枝上
    perch(g, cx, cy, 'out');
    ring(INNER.r - 0.05, 'nonzero', () => perch(g, cx, cy, 'in'));
    g.strokeStyle = gold();
    g.lineWidth = 0.016;
    g.strokeRect(0.05, 0.05, w - 0.1, h - 0.1);
  };
  return out;
};

/** 后壁：一整幅山水。左边高崖松亭，当中江面、桥、船，右边一脉山，日头在云里 */
const back: Draw = (g, w, h) => {
  const sun: XY = [w * 0.6, h * 0.24];
  dot(g, sun[0], sun[1], 0.17, gold(0.85));
  dot(g, sun[0], sun[1], 0.145, BARE);
  dot(g, sun[0], sun[1], 0.125, gold(0.55));
  far(g, w * 0.02, w * 0.56, h * 0.53, h * 0.2, 14);
  far(g, w * 0.44, w * 1.02, h * 0.56, h * 0.27, 11);
  cloud(g, w * 0.64, h * 0.315, 0.12, 1);
  cloud(g, w * 0.49, h * 0.2, 0.1, -1);
  geese(g, w * 0.36, h * 0.16, 0.085, 4);
  range(g, w * 0.62, w * 1.04, h * 0.66, h * 0.46, 21, { hatch: 13 });
  water(g, 0.1, w - 0.1, h * 0.62, h * 0.94, 31, 0.9);
  range(g, w * 0.44, w * 0.63, h * 0.665, h * 0.17, 25, { hatch: 9 });
  bridge(g, w * 0.6, w * 0.76, h * 0.73, 0.11);
  willow(g, w * 0.585, h * 0.74, 0.32, 5);
  rocks(g, w * 0.53, w * 0.62, h * 0.775, 0.1, 6);
  rocks(g, w * 0.75, w * 1.03, h * 0.79, 0.2, 9);
  grove(g, w * 0.87, h * 0.68, 0.26, 12);
  grove(g, w * 0.94, h * 0.69, 0.2, 13);
  boat(g, w * 0.5, h * 0.845, 0.2, -1);
  boat(g, w * 0.7, h * 0.9, 0.14, 1);
  // 近景：左边一堵高崖，松从崖上探出来，崖脚一间水榭
  const r = dice(41);
  peak(g, { x: w * 0.02, base: h * 1.0, w: w * 0.34, h: h * 0.86, lean: 0.04, hatch: 16, ink: 0.017 }, r);
  peak(g, { x: w * 0.13, base: h * 1.02, w: w * 0.3, h: h * 0.6, lean: -0.06, hatch: 16, ink: 0.017 }, r);
  pine(g, [[w * 0.12, h * 0.47], [w * 0.165, h * 0.34], [w * 0.215, h * 0.27], [w * 0.285, h * 0.225]], 0.3, 3);
  rocks(g, -0.05, w * 0.36, h * 1.0, 0.24, 17);
  pavilion(g, w * 0.305, h * 0.875, 0.44);
  rocks(g, w * 0.25, w * 0.41, h * 0.985, 0.17, 18);
  grove(g, w * 0.225, h * 0.86, 0.24, 44);
  frame(g, w, h, 0.035, 0.018);
};

/** 左侧板：月夜归舟。两只环座钉在上半，画让开它们 */
const left: Draw = (g, w, h) => {
  dot(g, w * 0.5, h * 0.27, 0.13, silver(0.95));
  cloud(g, w * 0.55, h * 0.36, 0.1, 1);
  far(g, w * 0.02, w * 0.98, h * 0.6, h * 0.2, 71);
  water(g, 0.08, w - 0.08, h * 0.6, h * 0.95, 72, 0.9);
  range(g, w * 0.66, w * 1.05, h * 0.72, h * 0.3, 74, { hatch: 10 });
  boat(g, w * 0.55, h * 0.8, 0.2, -1);
  const r = dice(77);
  peak(g, { x: w * 0.03, base: h * 1.0, w: w * 0.42, h: h * 0.52, lean: 0.03, hatch: 13, ink: 0.016 }, r);
  rocks(g, -0.03, w * 0.42, h * 0.99, 0.2, 78);
  pavilion(g, w * 0.32, h * 0.9, 0.3);
  willow(g, w * 0.46, h * 0.9, 0.36, 79);
  rocks(g, w * 0.4, w * 0.54, h * 0.95, 0.1, 83);
  rocks(g, w * 0.78, w * 1.02, h * 0.99, 0.17, 80);
  grove(g, w * 0.88, h * 0.9, 0.2, 81);
  frame(g, w, h, 0.035, 0.016);
};

/** 右侧板：一道回纹沟占满当中，沿沟两边描一道细金；过了哪几处闩会缩，那儿嵌一粒金点 */
const right: Draw = (g, w, h) => {
  const { u, w: t, x, y } = GROOVE;
  const at = ([a, b]: readonly number[]): XY => [x + a * u, h - (y + b * u)];
  const lanes = (d: number, col: string) => {
    g.strokeStyle = col;
    g.lineWidth = d;
    g.lineCap = 'square';
    g.beginPath();
    for (const [a, b] of LANES) {
      const [p, q] = [at(a), at(b)];
      g.moveTo(...p);
      g.lineTo(...q);
    }
    g.stroke();
  };
  lanes(t + 0.052, gold());
  lanes(t + 0.024, BARE);
  // 板面四围：卷草，角上如意
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.rect(x - u * 0.5, h - (y + (TRACK.h + 0.5) * u), (TRACK.w + 1) * u, (TRACK.h + 1) * u);
  g.clip('evenodd');
  for (const [cx, cy, s, d] of [[0.17, 0.4, 0.075, 1], [0.17, 0.96, 0.075, 1], [w - 0.17, 0.4, 0.075, -1], [w - 0.17, 0.96, 0.075, -1]] as const) cloud(g, cx, cy, s, d);
  g.restore();
  // 过到这儿，闩缩一截：沟边一粒赤金点
  for (const m of BOLT_MARKS) {
    const [px, py] = at(MAIN[m]);
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [px + a * u * 0.5, py + b * u * 0.5]);
    const free = near.find(([a, b]) => LANES.every(([p, q]) => {
      const [P, Q] = [at(p), at(q)];
      return Math.hypot(a - (P[0] + Q[0]) / 2, b - (P[1] + Q[1]) / 2) > 0.02;
    }))!;
    plum(g, free[0], free[1], 0.026, 0.3, rose);
  }
  frame(g, w, h, 0.035, 0.016);
};

/** 门上口的宽枋：缠枝莲 */
const rail: Draw = (g, w, h) => {
  scroll(g, w - 0.3, h * 0.72, 0.15, h * 0.14, 6);
  frame(g, w, h, 0.028, 0.013);
};
const sill: Draw = (g, w, h) => {
  scroll(g, w - 0.2, h * 0.72, 0.1, h * 0.14, 4);
  frame(g, w, h, 0.028, 0.012);
};

/** 三只抽屉：梅、兰、竹 */
const ti0: Draw = (g, w, h) => {
  within(g, w, h, 0.055, () => {
    plumBranch(g, w * 0.03, w * 0.41, h * 0.72, h * 0.9, 5);
    plumBranch(g, w * 0.97, w * 0.6, h * 0.62, h * 0.8, 8);
  });
  frame(g, w, h, 0.022, 0.011);
};
const ti1: Draw = (g, w, h) => {
  within(g, w, h, 0.055, () => {
    orchid(g, w * 0.17, h * 0.93, h * 0.52, 5);
    orchid(g, w * 0.33, h * 0.95, h * 0.36, 6, -1);
    orchid(g, w * 0.82, h * 0.93, h * 0.52, 9, -1);
    orchid(g, w * 0.67, h * 0.95, h * 0.36, 7);
  });
  frame(g, w, h, 0.022, 0.011);
};
const ti2: Draw = (g, w, h) => {
  within(g, w, h, 0.055, () => {
    bamboo(g, w * 0.03, w * 0.4, h * 0.52, h * 0.8, 5);
    bamboo(g, w * 0.97, w * 0.6, h * 0.5, h * 0.8, 8);
  });
  frame(g, w, h, 0.022, 0.011);
};

/** 盖子的坡面：云鹤 */
const cranes = (n: number, seed: number): Draw => (g, w, h) => {
  const r = dice(seed);
  const m = n * 2 + 1;
  // 云带拖长，一朵接一朵；鹤在云缝里，都往当中飞
  for (let i = 0; i < m + 1; i++) {
    const k = i / m;
    const dir = k < 0.5 ? 1 : -1;
    cloud(g, w * (0.07 + 0.86 * k) + dir * 0.04, h * r(0.26, 0.36), h * 0.2, dir);
    cloud(g, w * (0.03 + 0.94 * k) - dir * 0.1, h * r(0.8, 0.88), h * 0.17, -dir, i % 2 ? rose : gold);
  }
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    crane(g, w * (n === 1 ? 0.5 : 0.2 + 0.6 * k), h * 0.66, h * 0.6, k <= 0.5 ? 1 : -1, r(-0.1, 0.12));
  }
  line(g, [[0.02, h - 0.028], [w - 0.02, h - 0.028]], 0.016, gold(), () => 1);
  line(g, [[0.02, 0.028], [w - 0.02, 0.028]], 0.012, gold(), () => 1);
};

/** 盖顶：圆池外头一圈云肩，四角飞着蝠云 */
const top: Draw = (g, w, h) => {
  const [cx, cy] = [w / 2, h / 2];
  for (const [r, t] of [[0.73, 0.02], [0.765, 0.009]] as const) {
    g.strokeStyle = gold();
    g.lineWidth = t;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  for (const [x, y, s, d] of [
    [0.5, 0.46, 0.25, 1], [w - 0.5, 0.46, 0.25, -1], [0.5, h - 0.2, 0.25, 1], [w - 0.5, h - 0.2, 0.25, -1],
    [0.44, 1.0, 0.18, 1], [w - 0.44, 1.0, 0.18, -1],
  ] as const) cloud(g, x, y, s, d);
  frame(g, w, h, 0.03, 0.014);
};

/** 盖沿：一圈回纹 */
const rim: Draw = (g, w, h) => {
  fret(g, 0, h * 0.24, w, h * 0.5, 0.013);
  for (const [y, t] of [[0.07, 0.014], [0.15, 0.006], [0.84, 0.006], [0.93, 0.014]] as const) line(g, [[0, h * y], [w, h * y]], t, gold(), () => 1);
};

/** 角柱：一串垂下来的花 */
const post: Draw = (g, w, h) => {
  line(g, [[w / 2, 0.1], [w / 2 + 0.03, h * 0.3], [w / 2 - 0.03, h * 0.62], [w / 2, h * 0.84]], 0.016, gold(), nail0);
  for (let i = 0; i < 6; i++) {
    const y = 0.2 + i * 0.27;
    const s = i % 2 ? 1 : -1;
    for (const k of [-1, 1]) line(g, [[w / 2, y], [w / 2 + k * 0.08, y + 0.03], [w / 2 + k * 0.15, y + (k === s ? 0.13 : 0.02)]], 0.036, gold(), leafy);
    plum(g, w / 2 + s * 0.03, y + 0.13, 0.055 - i * 0.004, i, i % 3 === 2 ? rose : gold);
  }
};
const nail0 = (k: number) => 1 - 0.6 * k;

/** 门心板的金边由 men5.ts 照孔眼来描，这里先留空，只画四围一道线 */
const door: Draw = (g, w, h) => frame(g, w, h, 0.03, 0.016);

/**
 * 盖里：朱漆地上一枝银片花（平脱），从左下斜斜穿过当中那圈玉，到右上角开满。
 * 玉圈里头是黑漆的圆，枝子从里头过去，留着一个空的落脚处：正午，镜背那只鸟就落在这儿。
 */
export const INNER = { ring: 0.86, r: 1.04, cx: 0, cy: 0.06 };
const inner: Draw = (g, w, h) => {
  const col = silver;
  const cx = w / 2 + INNER.cx;
  const cy = h / 2 - INNER.cy;
  const main: XY[] = [[0.14, h - 0.2], [0.62, h - 0.66], [1.0, h - 0.76], [cx - 0.62, cy + 0.34], [cx - 0.1, cy + 0.5], [cx + 0.42, cy + 0.36], [cx + 0.86, cy - 0.12], [w - 0.7, cy - 0.38], [w - 0.24, 0.42]];
  line(g, main, 0.115, col(), (k) => (1 - 0.6 * k) * (1 + 0.16 * Math.sin(k * 31) * Math.sin(k * 13)));
  const p = smooth(main, 0.02);
  const r = dice(19);
  const leaf = (x: number, y: number, a: number, l: number) => {
    const q = (u: number, v: number): XY => [x + (Math.cos(a) * u - Math.sin(a) * v) * l, y + (Math.sin(a) * u + Math.cos(a) * v) * l];
    blot(g, smooth([q(0, 0), q(0.3, -0.2), q(0.7, -0.17), q(1, 0), q(0.7, 0.15), q(0.3, 0.18), q(0, 0)]), col());
    line(g, [q(0.06, 0), q(0.9, 0)], l * 0.035, BARE, nail0);
    for (const k of [0.3, 0.5, 0.7]) for (const s of [-1, 1]) line(g, [q(k - 0.1, 0), q(k + 0.03, s * 0.1)], l * 0.02, BARE, nail0);
  };
  const bloom = (x: number, y: number, s: number, rot: number) => {
    for (const [m, q] of [[8, 1], [6, 0.62]] as const)
      for (let i = 0; i < m; i++) {
        const a = rot + ((i + (q < 1 ? 0.5 : 0)) / m) * Math.PI * 2;
        const [c, d] = [Math.cos(a), Math.sin(a)];
        const P = (u: number, v: number): XY => [x + (c * u - d * v) * s * q, y + (d * u + c * v) * s * q];
        const petal = smooth([P(0.12, 0), P(0.5, -0.34), P(0.9, -0.22), P(0.82, 0), P(0.9, 0.22), P(0.5, 0.34), P(0.12, 0)]);
        blot(g, petal.map(([X, Y]) => [x + (X - x) * 1.07, y + (Y - y) * 1.07] as XY), BARE);
        blot(g, petal, col());
        for (const v of [-0.12, 0, 0.12]) line(g, [P(0.3, v * 0.7), P(0.72, v)], s * 0.028, BARE, nail0);
      }
    dot(g, x, y, s * 0.24, BARE);
    dot(g, x, y, s * 0.18, gold());
    for (let i = 0; i < 9; i++) dot(g, x + Math.cos(i * 0.698) * s * 0.13, y + Math.sin(i * 0.698) * s * 0.13, s * 0.03, BARE);
  };
  const inside = ([x, y]: XY, m = 0) => Math.hypot(x - cx, y - cy) < INNER.r + m;
  // 老干上的节疤、断枝
  for (const k of [0.1, 0.2, 0.8]) {
    const a = p[Math.round(k * (p.length - 1))];
    dot(g, a[0], a[1], 0.05, col());
    dot(g, a[0] + 0.004, a[1] + 0.004, 0.026, BARE, 0.7, 0.6);
    dot(g, a[0] + 0.004, a[1] + 0.004, 0.012, col());
  }
  line(g, main.map(([x, y]) => [x, y + 0.012] as XY), 0.014, 'rgba(0,0,0,0.7)', (k) => 0.4 + 0.6 * Math.sin(k * 40) ** 2);
  const spots: [number, number, number][] = [];
  const n = 26;
  for (let i = 1; i < n; i++) {
    const k = i / n;
    const a = p[Math.round(k * (p.length - 1))];
    const b = p[Math.min(p.length - 1, Math.round(k * (p.length - 1)) + 2)];
    const dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const side = i % 2 ? -1 : 1;
    // 玉圈里头枝子上只挂几片小叶，当中空着
    if (inside(a, 0.06)) {
      if (Math.abs(a[0] - cx) > 0.36) leaf(a[0], a[1], dir + side * 0.9, 0.19);
      continue;
    }
    const l = r(0.3, 0.72);
    const t = dir + side * r(0.7, 1.15);
    const e: XY = [a[0] + Math.cos(t) * l, a[1] + Math.sin(t) * l];
    if (e[0] < 0.2 || e[0] > w - 0.2 || e[1] < 0.2 || e[1] > h - 0.18 || inside(e, 0.14)) {
      leaf(a[0], a[1], dir + side * 0.8, 0.2);
      continue;
    }
    line(g, [a, [a[0] + (e[0] - a[0]) * 0.5 + Math.cos(dir) * 0.05, a[1] + (e[1] - a[1]) * 0.5 + 0.02], e], 0.036, col(), nail0);
    leaf(a[0] + (e[0] - a[0]) * 0.42, a[1] + (e[1] - a[1]) * 0.42, t + 0.7, 0.21);
    leaf(a[0] + (e[0] - a[0]) * 0.62, a[1] + (e[1] - a[1]) * 0.62, t - 0.7, 0.19);
    spots.push([e[0], e[1], t]);
  }
  spots.forEach(([x, y, t], i) => {
    for (const s of [-0.9, 0, 0.9]) leaf(x, y, t + s, 0.24);
    if (i % 4 !== 3) bloom(x, y, [0.27, 0.17, 0.21, 0][i % 4], i);
    else dot(g, x, y, 0.045, gold());
  });
  // 三只蝶，散在空处
  for (const [x, y, s, a] of [[0.5, 0.62, 0.17, 0.5], [w - 0.56, h - 0.62, 0.17, -2.4], [w - 1.0, h - 0.34, 0.11, -1.6]] as const) {
    const q = (u: number, v: number): XY => [x + (Math.cos(a) * u - Math.sin(a) * v) * s, y + (Math.sin(a) * u + Math.cos(a) * v) * s];
    for (const m of [-1, 1]) {
      blot(g, smooth([q(0.1, 0), q(0.5, m * 0.35), q(0.42, m * 0.95), q(-0.1, m * 0.8), q(-0.08, m * 0.1)]), col());
      blot(g, smooth([q(-0.1, m * 0.05), q(-0.2, m * 0.55), q(-0.66, m * 0.62), q(-0.7, m * 0.25), q(-0.2, 0)]), col());
      dot(g, ...q(0.22, m * 0.55), s * 0.11, BARE);
      line(g, [q(0.4, 0), q(0.8, m * 0.12), q(0.95, m * 0.4)], s * 0.05, col(), wire);
    }
    line(g, [q(0.42, 0), q(-0.55, 0)], s * 0.16, col(), leafy);
  }
  g.strokeStyle = gold();
  g.lineWidth = 0.016;
  g.strokeRect(0.07, 0.07, w - 0.14, h - 0.14);
  for (const [x, y, a, b] of [[0.12, 0.12, 1, 1], [w - 0.12, 0.12, -1, 1], [0.12, h - 0.12, 1, -1], [w - 0.12, h - 0.12, -1, -1]] as const) corner(g, x, y, 0.13, a, b);
  // 圈里头的枝子和出图的那一版是同一根
  g.save();
  g.beginPath();
  g.arc(cx, cy, INNER.r, 0, Math.PI * 2);
  g.clip();
  dot(g, cx, cy, INNER.r, BARE);
  perch(g, cx, cy, 'in');
  g.restore();
  perch(g, cx, cy, 'out');
};

/** 光影里 ρ = 1 在盖里多长（分米）：花影那幅画照这个大小落进玉圈 */
export const SHADOW = 0.74;

/**
 * 玉圈里头那根枝子：从左边粗干上分出来，穿过玉圈，拱到当中，再从右边出去，接上右边那簇叶。
 * 枝背正好在鸟爪底下（motif5.ts 的 CLAWS）。part 分两回画：out 是玉圈外头接枝的两截，in 是圈里头。
 */
const claw = CLAWS.map(([x, y]) => [x * SHADOW, y * SHADOW] as const);
const BOUGH: XY[] = [[-1.3, 0.52], [-1.17, 0.26], [-0.94, 0.06], [-0.62, -0.08], [-0.3, -0.17], [claw[0][0], claw[0][1] + 0.05], [claw[1][0], claw[1][1] + 0.052], [0.5, -0.2], [0.8, -0.1], [1.02, -0.05], [1.26, 0.02]];
function perch(g: G2, cx: number, cy: number, part: 'in' | 'out'): void {
  const at = (x: number, y: number): XY => [cx + x, cy + y];
  const col = silver;
  line(g, BOUGH.map(([x, y]) => at(x, y)), 0.118, col(), (k) => (1 - 0.5 * k) * (1 + 0.2 * Math.sin(k * 37) * Math.sin(k * 13)));
  line(g, BOUGH.map(([x, y]) => at(x, y + 0.012)), 0.01, 'rgba(0,0,0,0.6)', (k) => 0.3 + 0.7 * Math.sin(k * 34) ** 2);
  if (part === 'out') return;
  const leaf = (x: number, y: number, a: number, l: number) => {
    const q = (u: number, v: number): XY => at(x + (Math.cos(a) * u - Math.sin(a) * v) * l, y + (Math.sin(a) * u + Math.cos(a) * v) * l);
    blot(g, smooth([q(0, 0), q(0.3, -0.2), q(0.7, -0.17), q(1, 0), q(0.7, 0.15), q(0.3, 0.18), q(0, 0)]), col());
    line(g, [q(0.06, 0), q(0.9, 0)], l * 0.035, BARE, nail0);
    for (const k of [0.3, 0.5, 0.7]) for (const s of [-1, 1]) line(g, [q(k - 0.1, 0), q(k + 0.03, s * 0.1)], l * 0.02, BARE, nail0);
  };
  const bloom = (x: number, y: number, s: number, rot: number) => {
    for (let i = 0; i < 5; i++) {
      const a = rot + (i / 5) * Math.PI * 2;
      const q = (u: number, v: number): XY => at(x + (Math.cos(a) * u - Math.sin(a) * v) * s, y + (Math.sin(a) * u + Math.cos(a) * v) * s);
      const petal = [q(0.1, 0), q(0.45, -0.38), q(0.88, -0.3), q(0.96, 0), q(0.88, 0.3), q(0.45, 0.38), q(0.1, 0)];
      blot(g, smooth(petal.map(([X, Y]) => [cx + x + (X - cx - x) * 1.08, cy + y + (Y - cy - y) * 1.08] as XY)), BARE);
      blot(g, smooth(petal), col());
      for (const v of [-0.16, 0, 0.16]) line(g, [q(0.28, v * 0.6), q(0.74, v)], s * 0.026, BARE, nail0);
    }
    for (let i = 0; i < 9; i++) dot(g, cx + x + Math.cos(i * 0.698) * s * 0.22, cy + y + Math.sin(i * 0.698) * s * 0.22, s * 0.045, BARE);
    dot(g, cx + x, cy + y, s * 0.12, gold());
  };
  // 枝上的节疤、断杈
  for (const [x, y, r] of [[-0.76, -0.03, 0.05], [-0.18, -0.19, 0.042], [0.62, -0.16, 0.034]] as const) {
    dot(g, cx + x, cy + y, r, col());
    dot(g, cx + x + 0.004, cy + y + 0.004, r * 0.5, BARE, 0.7, 0.6);
    dot(g, cx + x + 0.004, cy + y + 0.004, r * 0.22, col());
  }
  line(g, [at(-0.7, -0.06), at(-0.64, -0.17), at(-0.66, -0.25)], 0.05, col(), nail0);
  leaf(-0.655, -0.22, -1.2, 0.17);
  line(g, [at(0.72, -0.12), at(0.75, -0.24)], 0.04, col(), nail0);
  leaf(0.75, -0.22, -1.9, 0.15);
  // 右边垂下来一小枝，两朵花；左边一根短杈，一朵
  line(g, [at(0.46, -0.2), at(0.56, 0.0), at(0.52, 0.2), at(0.42, 0.36)], 0.036, col(), nail0);
  line(g, [at(-0.5, -0.12), at(-0.42, 0.06), at(-0.44, 0.2)], 0.034, col(), nail0);
  leaf(0.56, -0.02, 0.5, 0.2);
  leaf(0.55, 0.12, 2.5, 0.19);
  leaf(0.44, 0.34, 0.9, 0.17);
  leaf(0.44, 0.34, 2.4, 0.16);
  leaf(-0.44, 0.02, 0.4, 0.18);
  leaf(-0.44, 0.18, 2.1, 0.17);
  bloom(0.42, 0.42, 0.13, 0.4);
  bloom(0.62, 0.14, 0.1, 1.1);
  bloom(-0.42, 0.24, 0.11, 0.9);
}

const DRAW: Record<Face, Draw> = { back, door, left, right, rail, sill, ti0, ti1, ti2, side: cranes(1, 6), slope: cranes(2, 3), plain: () => {}, top, rim, post, inner };

/** 把每一面都画到大图上。more：门心板这种要等孔眼排好了才画得了的 */
export function paintSheet(more: Partial<Record<Face, Draw>> = {}, art: Art = {}): HTMLCanvasElement {
  const draw = { ...DRAW, ...withArt(art) };
  const c = document.createElement('canvas');
  c.width = SHEET.w;
  c.height = SHEET.h;
  const g = c.getContext('2d')!;
  g.fillStyle = BARE;
  g.fillRect(0, 0, c.width, c.height);
  for (const f of Object.keys(PATCH) as Face[]) {
    const p = PATCH[f];
    g.save();
    g.translate(p.x, p.y);
    g.scale(PPU, PPU);
    g.beginPath();
    g.rect(0, 0, p.w, p.h);
    g.clip();
    draw[f](g, p.w, p.h);
    more[f]?.(g, p.w, p.h);
    g.restore();
  }
  return c;
}
