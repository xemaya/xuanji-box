/**
 * 第二关《玉衡》各机关的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * tools/solver/mechs.mjs 从这里 import——求解器算的就是玩家玩的那一份。
 * 设计见 docs/levels/L2/DESIGN.md。
 * 当前版本：DESIGN「2026-12-22 月光穿环」。
 */

// =====================================================================
//  水趺：螺柱调平（旧版原样；每根螺柱只管自己那一头，是校准，不是推理）
// =====================================================================

/** 四根螺柱开局的高低（0..SCREW_MAX）；对位两根一样高就平了 */
export const SCREW_START = [5, 2, 2, 4];
export const SCREW_MAX = 6;

export function isLevel(h: readonly number[]): boolean {
  return h[0] === h[2] && h[1] === h[3];
}

/** 拧第 i 根螺柱 d 格；拧到头了返回 null */
export function twistScrew(h: readonly number[], i: number, d: number): number[] | null {
  const v = h[i] + d;
  if (v < 0 || v > SCREW_MAX) return null;
  const t = h.slice();
  t[i] = v;
  return t;
}

// =====================================================================
//  高几九宫盘：洛书（纵横十五，八个解都认）
// =====================================================================

/** 九格从左上起按行数；开局一二三 / 四五六 / 七八九 */
export const LUOSHU_START = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** 三横、三竖、两斜 */
export const LUOSHU_LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/** 提起第 i 格的铜牌放进第 j 格：两块换位 */
export function swapTiles(s: readonly number[], i: number, j: number): number[] {
  const t = s.slice();
  [t[i], t[j]] = [t[j], t[i]];
  return t;
}

/** 合十五的线（下标进 LUOSHU_LINES）：这几条线的错金亮 */
export function litLines(s: readonly number[]): number[] {
  const out: number[] = [];
  LUOSHU_LINES.forEach((l, k) => {
    if (s[l[0]] + s[l[1]] + s[l[2]] === 15) out.push(k);
  });
  return out;
}

export function luoshuSolved(s: readonly number[]): boolean {
  return litLines(s).length === LUOSHU_LINES.length;
}

// =====================================================================
//  月光穿环（2026-12-22）：三道同心环各缺一口；只有外环推得动，拨齿顶着挡条才带得动里面那道
//  角度一律用「格」记，不取模（转过几圈照实累计）；0 格 = 缺口正对月光。
// =====================================================================

/** 一圈几格（一格 15°），松手落在格上 */
export const RING_N = 24;
/** 外、中之间和中、内之间：拨齿从挡条这一头走到那一头的空程（格）。挡条占掉一圈里剩下的弧 */
export const RING_FREE: readonly [number, number] = [8, 8];
/** 里面那道比外面那道最少差几格（差到这儿，拨齿就顶住挡条的一头） */
export const RING_LO: readonly [number, number] = [-3, -3];
/** 三道环 [外, 中, 内] 的转角（格） */
export type Rings = readonly [number, number, number];
export const RING_START: Rings = [4, 7, 10];

/** 拨齿离自己那道环的缺口几格；半宽半格。挡条的两头由空程推出来（画模型用，和 turnRings 是同一套数） */
export const FINGER_AT = -2;
export const FINGER_HALF = 0.5;
/** 第 k 段挡条在它那道环上从第几格到第几格（k = 0 在中环，1 在内环） */
export function stopArc(k: 0 | 1): [number, number] {
  const a = FINGER_AT + FINGER_HALF - RING_LO[k];
  return [a, a + RING_N - RING_FREE[k] - 2 * FINGER_HALF];
}

const inPlay = (d: number, k: 0 | 1) => d >= RING_LO[k] && d <= RING_LO[k] + RING_FREE[k];
/** 三道环的相对位置在空程之内（存档校验用） */
export function ringsValid(s: readonly number[]): boolean {
  return s.length === 3 && s.every(Number.isInteger) && inPlay(s[1] - s[0], 0) && inPlay(s[2] - s[1], 1);
}

/** 外环推 d 格：顶着了，里面的就跟着走 */
export function turnRings(s: Rings, d: number): Rings {
  const t: [number, number, number] = [s[0] + d, s[1], s[2]];
  for (const k of [0, 1] as const) {
    const gap = t[k + 1] - t[k];
    if (gap < RING_LO[k]) t[k + 1] = t[k] + RING_LO[k];
    else if (gap > RING_LO[k] + RING_FREE[k]) t[k + 1] = t[k] + RING_LO[k] + RING_FREE[k];
  }
  return t;
}

const facing = (a: number) => ((a % RING_N) + RING_N) % RING_N === 0;
/** 月光连着穿过了几道环（从外往里数）；3 = 照进玉衡 */
export function lightThrough(s: Rings): 0 | 1 | 2 | 3 {
  if (!facing(s[0])) return 0;
  if (!facing(s[1])) return 1;
  return facing(s[2]) ? 3 : 2;
}
/** 各环的缺口正不正对月光 */
export function ringsFacing(s: Rings): [boolean, boolean, boolean] {
  return [facing(s[0]), facing(s[1]), facing(s[2])];
}
/** 离缺口正对月光还差几格，取近的一边（−11…12） */
export function ringOff(a: number): number {
  const m = ((a % RING_N) + RING_N) % RING_N;
  return m > RING_N / 2 ? m - RING_N : m;
}

// =====================================================================
//  存档：flag 与存值的名字
// =====================================================================

/** 第二关的 flag。旧版就有的名字照旧用：旧存档、第三关进关都认这些 */
export const L2_FLAG = {
  start: 'l2_start',
  tried: 'l2_tried', // 想装璇玑被挡过（知道要先校平）
  ewer: 'got_ewer',
  water: 'l2_water',
  level: 'l2_level',
  luoshu: 'l2_luoshu', // 九宫排对，屉开
  yuheng: 'got_yuheng',
  page: 'got_page',
  core: 'l2_core',
  tube: 'l2_tube', // 玉衡入位，三道环能转了
  rings: 'l2_rings', // 三口对齐，月光照进玉衡
  finale: 'l2_finale',
} as const;

/** 存值的键 */
export const L2_SAVE = {
  screws: 'l2_screws', // number[4]
  tiles: 'l2_tiles', // number[9]
  rings: 'l2_rings_at', // Rings
} as const;

type Has = (flag: string) => boolean;

// =====================================================================
//  读档恢复：场景各处该是什么样子
// =====================================================================

export interface L2Scene {
  wet: boolean; // 十字槽里有水
  level: boolean;
  drawerOpen: boolean;
  coreIn: boolean;
  tubeIn: boolean;
  ringsOpen: boolean; // 三口已对齐，环锁住
  finale: boolean;
}

/** 只看 flag 算出场景该落在的样子（读档时各处直接落过去，不播动画） */
export function sceneFromFlags(has: Has): L2Scene {
  return {
    wet: has(L2_FLAG.water),
    level: has(L2_FLAG.level),
    // 旧存档：旧版是校平后屉自己开，取过玉衡、残页的就当屉已开
    drawerOpen: has(L2_FLAG.luoshu) || has(L2_FLAG.yuheng) || has(L2_FLAG.page),
    coreIn: has(L2_FLAG.core),
    tubeIn: has(L2_FLAG.tube),
    ringsOpen: has(L2_FLAG.rings) || has(L2_FLAG.finale),
    finale: has(L2_FLAG.finale),
  };
}

// =====================================================================
//  提示：每一处三档（DESIGN「机关清单」）
// =====================================================================

/** 四根螺柱所在的方位字（和 armillary.ts 的 SCREW_NAME 同序；那边带 three，这里不 import） */
export const SCREW_NAME = ['子', '酉', '午', '卯'];

/**
 * 眼下该提示哪一处、三档各说什么。场景只负责把它显示出来（level2.ts 的 hints2 在 G3 改成调这里）。
 * 两件事并行时（校平和洛书），先提示还没做的那件里靠前的；都做了才往后走。
 * screws 传进来时，校平的第三档会照眼下的高低说具体拧哪根。
 * 第三档给到答案为止，前两档只指方向（METHOD：提示只降摩擦）。
 */
export function hintsL2(has: Has, screws?: readonly number[], view = '', rings: Rings = RING_START): string[] {
  if (has(L2_FLAG.finale) || has(L2_FLAG.rings)) return [];

  const atBoard = view === 'armilBoard' && !has(L2_FLAG.luoshu) && !has(L2_FLAG.yuheng) && !has(L2_FLAG.page);
  const atDrawer = view === 'armilDrawer' && (!has(L2_FLAG.page) || !has(L2_FLAG.yuheng));
  if (!atBoard && !atDrawer && !has(L2_FLAG.level)) {
    if (!has(L2_FLAG.water))
      // 水壶可能早就拿在手上了：别再叫人去高几上拿
      return has(L2_FLAG.ewer)
        ? [
            '璇玑该装回浑仪正中，可整座仪器是歪的。它的底座叫「水趺」，十字槽的槽沿上刻着四个字。',
            '「注水取平」：槽里得有水，浮标漂起来，才看得出哪一头高。水壶已经在你手里了。',
            '在物品栏选中水壶，点浑仪底座的十字水槽。',
          ]
        : [
            '璇玑该装回浑仪正中，可整座仪器是歪的。它的底座叫「水趺」，十字槽的槽沿上刻着四个字。',
            '「注水取平」：槽里得有水，浮标漂起来，才看得出哪一头高。高几上就搁着一把水壶。',
            '拿起高几上的水壶，选中它，点浑仪底座的十字水槽。',
          ];
    const todo: string[] = [];
    if (screws) {
      for (const [a, b] of [
        [0, 2],
        [1, 3],
      ]) {
        const d = screws[a] - screws[b];
        if (!d) continue;
        const hi = d > 0 ? a : b;
        todo.push(`刻着「${SCREW_NAME[hi]}」的那一头高了 ${Math.abs(d)} 格，把那根螺柱拧低 ${Math.abs(d)} 格`);
      }
    }
    return [
      '十字槽四头各有一根螺柱、一枚浮标，槽沿靠螺柱处刻着子、酉、午、卯。要让四枚浮标都停在槽里的金线上。',
      // 「只管自己这一头」容易读成一根螺柱只动一枚浮标：其实一道槽两头的两枚是一起偏的，
      // 冷玩对着第三档数浮标，以为漏报了一头（2026-12-12）。第三档报的是该拧的那两根，不变
      '浮标总往高的一头跑：一道槽两头的两枚是一起偏的，高的那头拧下来，对面那枚也跟着回到金线上。两道槽互不牵连；金线亮了就是这一道平了。',
      todo.length ? `照眼下的样子：${todo.join('；')}。` : '对着浮标，把高的那头拧低。',
    ];
  }

  // 旧版第二关的存档没有 l2_luoshu（旧版校平后屉自己开）：暗屉里的东西已经拿了，就别再讲九宫盘
  if (!has(L2_FLAG.luoshu) && !has(L2_FLAG.yuheng) && !has(L2_FLAG.page))
    return [
      '高几上那面九宫盘，盘沿刻着「纵横十五」：横、竖、斜，每一条线三块铜牌加起来都要是十五。',
      '一到九加起来是四十五，三横各十五。中间那一块在四条线上——它该是几？它对面的两块加起来又是几？',
      '一在下，九在上；三在左，七在右；四在左上（挨着三），二在右上（挨着七）；八在左下，六在右下。',
    ];

  if (!has(L2_FLAG.yuheng) || !has(L2_FLAG.page)) {
    if (!has(L2_FLAG.page)) return [has(L2_FLAG.yuheng) ? '高几的暗屉里还剩一张残页，取出来读读。' : '高几的暗屉弹开了（九宫盘底下的销退了）。把里面的两样东西都取走。'];
    return ['高几的暗屉里还剩玉衡，取走它。'];
  }

  if (!has(L2_FLAG.core)) return ['选中璇玑，点浑仪正中空着的那一重。'];
  if (!has(L2_FLAG.tube)) return ['玉衡是一支中空的玉管，该从璇玑环心的玉璧里穿过去。选中它，点浑仪正中的璇玑。'];

  // 月光穿环：第一档讲怎么动，第二档讲先后，第三档照眼下的样子说这一笔往哪转、转到哪儿停
  const [, mid, inner] = ringsFacing(rings);
  const next = !inner
    ? '先管最里面那道：抓住外环一直往一个方向转，等它带着中环、中环再带着内环，把内环的缺口送到月光那一线上，停。'
    : !mid
      ? '最里面那道已经到位了。现在反着转外环，绕过去从另一头顶住中环，把中环的缺口送到月光那一线上，停。转过头碰动了内环，就得从头再来。'
      : '里面两道都到位了。再反过来转外环：在它碰到中环之前，把自己的缺口送到月光那一线上。';
  return [
    '三道环各缺一口。月光要连过三个缺口，才照得进正中的玉衡。只有外环推得动：它伸进来的红齿顶住中环上那段金条的一头，中环才跟着走；中环带内环也是这样。',
    '先对好外环没用：接着去带里面的，外环又走开了。倒过来，从最里面那道开始，最后才轮到外环。每对好一道，就换个方向转。',
    next,
  ];
}
