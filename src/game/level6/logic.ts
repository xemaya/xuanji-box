/**
 * 第六关《律吕》各机关的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * 2026-12-22 重做成「钟、管、星」：设计见 docs/levels/L6/DESIGN.md 开头一节；自检 docs/levels/L6/logic.check.mjs。
 *
 * 十二根铜管用下标 0 … 11 表示：0 最高，11 最矮，从北边那根起绕案一圈（音高也照这个次序往上走）。
 * 屏幕上没有一处写律名、数字；下标只在代码里用。
 */

/** 十二律名，只给代码和文档对照用（0 黄钟 … 11 应钟），不上屏 */
export const LU = ['黄钟', '大吕', '太簇', '夹钟', '姑洗', '仲吕', '蕤宾', '林钟', '夷则', '南吕', '无射', '应钟'] as const;

/** 管长（音高用；第七关也用它）：黄钟八十一，三分损益 */
export const LUSHU: readonly number[] = (() => {
  const len = new Array<number>(12).fill(0);
  let at = 0;
  let v = 81;
  len[at] = v;
  for (let i = 1; i < 12; i++) {
    const down = (v * 2) / 3;
    v = down > 81 / 2 ? down : (v * 4) / 3;
    at = (at + 7) % 12;
    len[at] = v;
  }
  return len;
})();

/** 第 i 根管在案上的方位角：从正北往东数，错开半格，正面两根管之间露得出案心 */
export const tubeAng = (i: number) => ((i + 0.5) * Math.PI) / 6;

/** 圆案上管子露出案面的高（场景单位），一根比一根矮同样一截，肉眼比得出 */
export const TUBE_H: readonly number[] = Array.from({ length: 12 }, (_, i) => 2.05 * (1 - 0.0625 * i));

// =====================================================================
//  钟磬：六口甬钟（正面、两侧小鸟），一具玉磬
// =====================================================================

/** 六口钟正面的声，从大到小（左到右） */
export const BELL_FRONT: readonly number[] = [0, 2, 4, 6, 8, 10];
/** 小鸟那一声比正面高三格 */
export const SIDE_UP = 3;
export const bellSide = (i: number) => (BELL_FRONT[i] + SIDE_UP) % 12;
/** 玉磬 */
export const QING_LU = 7;

/** 发声处：z0–z5 正面、c0–c5 小鸟、qing 玉磬 */
export type Src = `z${0 | 1 | 2 | 3 | 4 | 5}` | `c${0 | 1 | 2 | 3 | 4 | 5}` | 'qing';
export const SRCS: readonly Src[] = [
  ...([0, 1, 2, 3, 4, 5] as const).map((i) => `z${i}` as Src),
  ...([0, 1, 2, 3, 4, 5] as const).map((i) => `c${i}` as Src),
  'qing',
];
export function toneOf(s: Src): number {
  if (s === 'qing') return QING_LU;
  const i = Number(s.slice(1));
  return s[0] === 'z' ? BELL_FRONT[i] : bellSide(i);
}
/** 哪口钟的哪一处让第 lu 根管飞灰（十二声各一处） */
export const srcOf = (lu: number): Src => SRCS.find((s) => s !== 'qing' && toneOf(s) === lu)!;

const NTH = ['一', '二', '三', '四', '五', '六'];
/** 提示里说一处发声的位置 */
export function describeSrc(s: Src): string {
  if (s === 'qing') return '玉磬';
  return `第${NTH[Number(s.slice(1))]}口${s[0] === 'z' ? '正面' : '小鸟'}`;
}

// =====================================================================
//  两句
// =====================================================================

/** 每一笔跨过的管数：从一根走到第七根。顺着走七格 = 倒着走五格 */
export const STRIDE = 7;
/** 整颗星的次序：从最高那根起，每次跨同样多，十二根走遍；最后一根回不到第一根 */
export const STAR: readonly number[] = Array.from({ length: 12 }, (_, i) => (i * STRIDE) % 12);
/** 第一句：谱架上六道槽（长短 = 这六根管） */
export const PU: readonly number[] = STAR.slice(0, 6);
/** 第二句：接着把星走完 */
export const REST: readonly number[] = STAR.slice(6);

/** 圆案上的一笔：从哪根管脚到哪根管脚 */
export type Stroke = readonly [number, number];
/** 结局后的灰星：十一笔（缺最后回到头的那一笔） */
export const STROKES: readonly Stroke[] = STAR.slice(1).map((b, i) => [STAR[i], b] as const);

/**
 * 正在进行的一句。phase = pu（照槽找管）/ star（接星）/ done。
 * pu：got 是填对了几道槽；star：laid 是这一句已经落下的笔（到哪根管），满六笔才看。
 */
export interface Tune {
  phase: 'pu' | 'star' | 'done';
  got: number;
  laid: readonly number[];
}
export const TUNE_START: Tune = { phase: 'pu', got: 0, laid: [] };

/** 照槽找管：这一声比眼下那道槽短、长还是正好 */
export type Fit = 'fit' | 'short' | 'long';
export const fitOf = (lu: number, want: number): Fit => (lu === want ? 'fit' : TUBE_H[lu] > TUBE_H[want] ? 'long' : 'short');

export type TuneEvent =
  /** 照槽：正好 / 太长 / 太短 */
  | { kind: 'fit'; slot: number; full: boolean }
  | { kind: 'long' | 'short'; slot: number }
  /** 接星：落下一笔；judge 时 keep 是留下几笔（6 = 接完了） */
  | { kind: 'stroke'; from: number; to: number; judge?: number }
  /** 同一根管连敲两下：没有笔可画 */
  | { kind: 'same' }
  | { kind: 'none' };

/** 上一笔停在哪根管 */
export const tailOf = (t: Tune): number => (t.phase === 'pu' ? (t.got ? PU[t.got - 1] : -1) : t.laid.length ? t.laid[t.laid.length - 1] : PU[5]);

/** 从头起有几笔是对的 */
export const goodPrefix = (laid: readonly number[]): number => {
  let k = 0;
  while (k < laid.length && laid[k] === REST[k]) k++;
  return k;
};

export function hear(t: Tune, lu: number): { tune: Tune; ev: TuneEvent } {
  if (t.phase === 'done') return { tune: t, ev: { kind: 'none' } };
  if (t.phase === 'pu') {
    const slot = t.got;
    const f = fitOf(lu, PU[slot]);
    if (f !== 'fit') return { tune: t, ev: { kind: f, slot } };
    const got = slot + 1;
    const full = got === PU.length;
    return { tune: full ? { phase: 'star', got, laid: [] } : { phase: 'pu', got, laid: [] }, ev: { kind: 'fit', slot, full } };
  }
  const from = tailOf(t);
  if (from === lu) return { tune: t, ev: { kind: 'same' } };
  const laid = [...t.laid, lu];
  if (laid.length < REST.length) return { tune: { ...t, laid }, ev: { kind: 'stroke', from, to: lu } };
  const keep = goodPrefix(laid);
  if (keep === REST.length) return { tune: { phase: 'done', got: 6, laid }, ev: { kind: 'stroke', from, to: lu, judge: keep } };
  return { tune: { ...t, laid: laid.slice(0, keep) }, ev: { kind: 'stroke', from, to: lu, judge: keep } };
}
/** 点案心的铜盖：扫掉最后一笔 */
export const sweep = (t: Tune): Tune => (t.phase === 'star' && t.laid.length ? { ...t, laid: t.laid.slice(0, -1) } : t);

/** 案面上现在该有哪几笔（读档、刷新用） */
export function strokesOf(t: Tune): Stroke[] {
  const out: Stroke[] = [];
  const n = t.phase === 'pu' ? t.got : 6;
  for (let i = 1; i < n; i++) out.push([PU[i - 1], PU[i]]);
  let at = PU[5];
  if (t.phase !== 'pu')
    for (const b of t.laid) {
      out.push([at, b]);
      at = b;
    }
  return out;
}

// =====================================================================
//  存档、读档、提示
// =====================================================================

export const L6_FLAG = {
  start: 'l6_start',
  /** 敲响过至少一只小鸟 */
  side: 'l6_side',
  /** 六道槽填满，抽屉弹开 */
  shu: 'l6_shu',
  /** 从抽屉里拿了玉磬 */
  qingGot: 'l6_qing_got',
  /** 玉磬挂上了架 */
  qing: 'l6_qing',
  /** 星接完了 */
  sheng: 'l6_sheng',
  /** 结局演完 */
  finale: 'l6_finale',
} as const;

export const L6_SAVE = {
  /** 敲响过的管（十二位）：点管子时亮出对应的钟 */
  heard: 'l6_heard',
  /** 正在进行的一句。旧版存在 l6_phrase 里，内容对不上，不读 */
  tune: 'l6_tune',
} as const;

export const L6_ITEM = { qing: 'qing', huangzhong: 'huangzhong' } as const;

type Has = (f: string) => boolean;

export interface L6Scene {
  /** 谱架的抽屉开着，磬躺在里面 */
  drawer: boolean;
  /** 磬挂在架端 */
  qingHung: boolean;
  /** 磬在物品栏里 */
  qingInHand: boolean;
  /** 师父的铜管立在案心 */
  huangzhongUp: boolean;
  phase: Tune['phase'];
  /** 敲钟这会儿记不记（磬还没挂上时不记，随便试） */
  listening: boolean;
}

export function sceneFromFlags(has: Has): L6Scene {
  const shu = has(L6_FLAG.shu);
  const got = has(L6_FLAG.qingGot);
  const done = has(L6_FLAG.sheng);
  // 旧档可能没挂磬就到了结局：一律挂着
  const hung = has(L6_FLAG.qing) || done;
  return {
    drawer: shu && !got && !done,
    qingHung: hung,
    qingInHand: got && !hung,
    huangzhongUp: done,
    phase: !shu ? 'pu' : !done ? 'star' : 'done',
    listening: !done && (!shu || hung),
  };
}

/** 读档：半句只认说得通的；对不上就从这一句的开头来 */
export function resumeTune(scene: L6Scene, value: unknown): Tune {
  if (scene.phase === 'done') return { phase: 'done', got: 6, laid: [...REST] };
  const v = value as Partial<Tune> | null;
  if (scene.phase === 'pu') {
    const g = v?.phase === 'pu' ? v.got : 0;
    return { phase: 'pu', got: Number.isInteger(g) && g! >= 0 && g! < 6 ? g! : 0, laid: [] };
  }
  const laid = v?.phase === 'star' ? v.laid : null;
  let at = PU[5];
  const ok =
    Array.isArray(laid) &&
    laid.length < REST.length &&
    laid.every((x) => {
      const good = Number.isInteger(x) && x >= 0 && x < 12 && x !== at;
      at = x;
      return good;
    });
  return { phase: 'star', got: 6, laid: ok ? [...(laid as number[])] : [] };
}

const play = (lus: readonly number[]) => lus.map((l) => describeSrc(srcOf(l))).join('、');
export const PU_HINT3 = `从左数，依次敲：${play(PU)}。`;
export const STAR_HINT3 = `从左数，依次敲：${play(REST)}。`;

export function hintsL6(has: Has): string[] {
  if (has(L6_FLAG.sheng)) return [];
  if (!has(L6_FLAG.shu))
    return [
      '敲一口钟，看圆案上哪根管飞灰。右边谱架上亮着的那道槽，要的就是一样高的管。',
      '六口钟的正面只有六声，还差六声。每口钟两边各有一只金色小鸟，敲它，飞灰的是另一根管。',
      PU_HINT3,
    ];
  if (!has(L6_FLAG.qingGot)) return ['谱架下面的抽屉弹开了。', '抽屉里是一块玉磬，拿起来。'];
  if (!has(L6_FLAG.qing)) return ['钟架尽头那只空钩，是挂什么的？', '先在物品栏里点玉磬，再点架尾的空钩。'];
  return [
    '玉磬上刻着整颗星，圆案上已经有一半。数一数：前面每一笔，都跨过了几根管？',
    '每一笔都往同一个方向走，起点和落点之间隔着四根管。照着走，剩下六根还没有灰线的管正好各碰一次。忘了哪口钟管哪根管，点一下管子，钟会亮；画错了，点案心的铜盖。',
    STAR_HINT3,
  ];
}
