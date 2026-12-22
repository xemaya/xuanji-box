/**
 * 匣顶天盘上的北斗：星位、连线、三环的分界，和朱雀笺上画的那幅图。不碰 three。
 * 天盘（top.ts）、朱雀笺（items.ts）、第八关的辨星都用这一份。
 */

/** 三环的内外半径（顶面局部单位） */
export const RING_R: [number, number][] = [
  [0.42, 0.66],
  [0.68, 0.92],
  [0.94, 1.18],
];

// 顶面局部坐标：x 向右，y 向匣后
export const DIPPER: { p: [number, number]; name: string }[] = [
  { p: [0.475, 0.399], name: '天枢' },
  { p: [0.659, 0.553], name: '天璇' },
  { p: [0.84, 0.25], name: '天玑' },
  { p: [0.7, 0.13], name: '天权' },
  { p: [0.8, -0.22], name: '玉衡' },
  { p: [0.86, -0.58], name: '开阳' },
  { p: [0.74, -1.02], name: '摇光' },
];
export const DIPPER_LINES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [3, 4],
  [4, 5],
  [5, 6],
];

/** 一颗星在第几道环上：0 内、1 中、2 外；-1 盘心（不动），3 盘边（不动） */
export function ringOf([x, y]: readonly [number, number]): number {
  const r = Math.hypot(x, y);
  if (r < RING_R[0][0]) return -1;
  if (r > RING_R[2][1]) return 3;
  return RING_R.findIndex(([a, b]) => r > a && r < b);
}

/** 线穿过半径 r 的圆处的方位（度）。环与环就在这些地方对接 */
export function crossings(r: number): number[] {
  const out: number[] = [];
  const segs: [readonly [number, number], readonly [number, number]][] = [[[0, 0], DIPPER[0].p], ...DIPPER_LINES.map(([a, b]) => [DIPPER[a].p, DIPPER[b].p] as [[number, number], [number, number]])];
  for (const [a, b] of segs) {
    const N = 400;
    const at = (t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i < N; i++) {
      const p = at(i / N);
      const q = at((i + 1) / N);
      if ((Math.hypot(p[0], p[1]) - r) * (Math.hypot(q[0], q[1]) - r) < 0) out.push((Math.atan2(q[1], q[0]) * 180) / Math.PI);
    }
  }
  return out;
}

/** 朱雀笺上的图：三道环，星线接好的样子。盘心、盘边那两颗（不动的）点成朱砂 */
export function dipperSvg(): string {
  const S = 1.42;
  const X = (x: number) => x.toFixed(3);
  const Y = (y: number) => (-y).toFixed(3);
  const rim = [RING_R[0][0], 0.67, 0.93, RING_R[2][1], 1.32];
  const circles = rim.map((r, i) => `<circle r="${r}" stroke-width="${i === 4 ? 0.022 : 0.01}" opacity="${i === 4 ? 0.7 : 0.42}"/>`).join('');
  // 能转的三道环涂深一层，和盘心、盘边分开
  const bands = RING_R.map(([a, b], i) => `<circle r="${((a + b) / 2).toFixed(3)}" stroke-width="${(b - a - 0.02).toFixed(3)}" opacity="${[0.2, 0.13, 0.2][i]}"/>`).join('');
  const line = (a: readonly number[], b: readonly number[], extra = '') => `<line x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(b[0])}" y2="${Y(b[1])}"${extra}/>`;
  const lines = DIPPER_LINES.map(([a, b]) => line(DIPPER[a].p, DIPPER[b].p)).join('');
  const dot = ([x, y]: readonly number[], r: number, c = 'currentColor') => `<circle cx="${X(x)}" cy="${Y(y)}" r="${r}" fill="${c}" stroke="none"/>`;
  const still = ([x, y]: readonly number[]) => `${dot([x, y], 0.052, 'var(--still)')}<circle cx="${X(x)}" cy="${Y(y)}" r="0.1" stroke="var(--still)" stroke-width="0.018"/>`;
  return `<svg class="note-pic" viewBox="${-S} ${-S} ${S * 2} ${S * 2}" role="img" aria-label="三道环上的星线接成一把斗，斗口指着盘心的星，斗柄的末一颗在盘边" fill="none" stroke="currentColor" stroke-linecap="round">${bands}${circles}<g stroke-width="0.034">${lines}${line([0.1, 0.084], DIPPER[0].p, ' stroke-dasharray="0.035 0.075"')}</g>${DIPPER.slice(0, 6)
    .map((d) => dot(d.p, 0.05))
    .join('')}${still([0, 0])}${still(DIPPER[6].p)}</svg>`;
}
