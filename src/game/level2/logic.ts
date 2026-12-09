/**
 * 第二关《玉衡》各机关的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * tools/solver/mechs.mjs 从这里 import——求解器算的就是玩家玩的那一份。
 * 设计、诚实条件（H1–H15）见 docs/levels/L2/DESIGN.md。
 *
 * level2.ts 从 G3 起用这里的存档键、flag、读档、提示和洛书、定时的逻辑；正极、量星的逻辑 G4 接上。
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
//  定时两环（方案 G）：外环十二律（月），内环十二辰（时）
// =====================================================================

/**
 * 外环十二律。第一关匣顶中环刻的是简称「黄 大 太 夹 姑 仲 蕤 林 夷 南 无 应」（src/game/puzzles/top.ts 的 GLYPHS），
 * 定时环上刻同一套字（H15），这里给全称，读数、提示用。下标 0 = 黄钟，是十一月（冬至所在）的律。
 */
export const LV = ['黄钟', '大吕', '太簇', '夹钟', '姑洗', '仲吕', '蕤宾', '林钟', '夷则', '南吕', '无射', '应钟'];
export const LV_SHORT = LV.map((n) => n[0]);

/** 内环十二辰。不刻「夜半」等时名（H15） */
export const CHEN = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

/** 开局 [外环, 内环]：林钟·巳——都不停在黄钟、子（H15） */
export const CLOCK_START: readonly [number, number] = [7, 5];

/** 目标：黄钟·子 = 冬至·夜半。交接契约：第二关结束时两环停在这里，第三关依赖它 */
export const CLOCK_TARGET: readonly [number, number] = [0, 0];

/** 推合两环（提交）：只有对了才推得拢（H6） */
export function clockCloses(lv: number, chen: number): boolean {
  return lv === CLOCK_TARGET[0] && chen === CLOCK_TARGET[1];
}

/** 读数牌只显示现值（H6），不显示目标 */
export function clockReading(lv: number, chen: number): string {
  return `${LV[lv]} · ${CHEN[chen]}`;
}

// =====================================================================
//  正极（方案 A）：天平时不动；摇柄一格转一个半时辰（45°，十二时辰一辰 30°）；三点定圆心
//  坐标：窥板上的切平面，单位是度，原点是真天极。
// =====================================================================

export type Pt = readonly [number, number];

/** 摇柄一格转的角度（一个半时辰 = 45°），转的时候遮光一下，不画连续星迹（H4） */
export const CRANK_STEP = Math.PI / 4;

/** 玉衡内孔视野的半径（度）：视野约 6°（H4） */
export const VIEW_RADIUS = 3;

/** 北辰离真天极的距离（度）：大于目测误差、小于「一格出视野」，三点分得开（H5；为可玩性定的尺度，见 DESIGN R5） */
export const BEICHEN_OFFSET = 2.5;

/** 「定极」认对的容差（度） */
export const POLE_TOL = 0.6;

/**
 * 摇「转仪」时，准星正对着的那颗亮星（离准星正中这么多度以内）会被窥管跟住：摇完窥管跟着它转过去，
 * 它原来的位置留在玉片上。试玩反馈：每摇一格都要自己再把北辰找回准星正中，没人说过这件事，看了提示也不会操作。
 * 要小于 BEICHEN_OFFSET：准星已经停在北辰绕着转的那个空处时，摇柄不能把它拽回北辰身上。
 */
export const FOLLOW_DEG = 1;

/**
 * 「定极」错了，准星这一带（离准星这么多度以内）玉片上的印不到 3 个时，多说一句印还太少（只说印，不给方向、不给距离）。
 * 要盖住北辰绕的整个圆（直径 2 × BEICHEN_OFFSET）：跟着北辰摇的人准星就停在圆上，圆窗里只看得见身后一个印，
 * 算小了会一直说「没几个印」，越摇越糊涂。
 */
export const POLE_MARK_RADIUS = 2 * VIEW_RADIUS;

/** 天绕 centre 转 ang（弧度） */
export function rotateAbout(p: Pt, centre: Pt, ang: number): [number, number] {
  const dx = p[0] - centre[0];
  const dy = p[1] - centre[1];
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [centre[0] + dx * c - dy * s, centre[1] + dx * s + dy * c];
}

/** 摇 k 格之后，一颗星在窥板上的位置（天绕真天极转） */
export function afterCrank(star: Pt, k: number): [number, number] {
  return rotateAbout(star, [0, 0], k * CRANK_STEP);
}

/** 这颗星在不在准星为 aim 的内孔视野里 */
export function inView(star: Pt, aim: Pt): boolean {
  return Math.hypot(star[0] - aim[0], star[1] - aim[1]) <= VIEW_RADIUS;
}

/** 三点定圆心（玩家在玉片上点下的三个印子）；三点共线返回 null */
export function circumcentre(a: Pt, b: Pt, c: Pt): [number, number] | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a[0] * a[0] + a[1] * a[1];
  const b2 = b[0] * b[0] + b[1] * b[1];
  const c2 = c[0] * c[0] + c[1] * c[1];
  return [(a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d, (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d];
}

/** 按「定极」：准星离真天极够近才算对；错了只回「极未正」，不给方向、不给距离（H4） */
export function poleSet(aim: Pt): boolean {
  return Math.hypot(aim[0], aim[1]) <= POLE_TOL;
}

// =====================================================================
//  量星：以角为始，入宿度、去极度
// =====================================================================

/** 合符给的度数：入角三度、去极百一度（客星离角宿距星 ≥ 7°，H9） */
export const GUEST = { ru: 3, quji: 101 } as const;

/** 刻度轮拧到的度数认对的容差（度） */
export const MEASURE_TOL = 0.5;

/**
 * 按「记」：
 * - 'guest'：「始」针在角宿距星上，量到合符的度数——客星；
 * - 'empty'：量到的地方没有星——「此处无星。从哪里起量的？」（H8；始针不在角上，十有八九落在这里）；
 * - 'charted'：准星里是一颗图上有的星——「此星图上有」（H7）。
 * 准星里有没有星由场景判断（starAtAim），这里只管度数和起点。
 */
export function measureResult(originIsJiao: boolean, ru: number, quji: number, starAtAim: boolean): 'guest' | 'empty' | 'charted' {
  if (originIsJiao && Math.abs(ru - GUEST.ru) <= MEASURE_TOL && Math.abs(quji - GUEST.quji) <= MEASURE_TOL) return 'guest';
  return starAtAim ? 'charted' : 'empty';
}

// =====================================================================
//  存档：flag 与存值的名字
// =====================================================================

/**
 * 第二关的 flag。旧版就有的名字照旧用（旧存档、第三关进关都认这些）；新步骤的 flag 是新加的。
 * spec.mjs 里的 flag 名：l2.tried → tried，l2.drawer → drawer，l2.found → found。
 */
export const L2_FLAG = {
  start: 'l2_start',
  tried: 'l2_tried', // 想装璇玑被挡过（知道要先校平）
  ewer: 'got_ewer',
  water: 'l2_water',
  level: 'l2_level',
  luoshu: 'l2_luoshu', // 新：洛书排对，屉开（旧版是校平后屉自己开）
  yuheng: 'got_yuheng',
  page: 'got_page',
  doukou: 'l2_doukou', // 新：镜照过璇玑，看见斗口
  core: 'l2_core',
  tube: 'l2_tube',
  pole: 'l2_pole',
  time: 'l2_time',
  found: 'l2_found', // 新：量到客星，按了「记」
  finale: 'l2_finale',
} as const;

/**
 * 存值的键。定时两环、九宫盘用新键：旧版的 l2_date 是 24 格节气环，和十二律环对不上，不复用，免得旧存档读进来错位。
 */
export const L2_SAVE = {
  screws: 'l2_screws', // number[4]
  tiles: 'l2_tiles', // number[9]
  lv: 'l2_lv', // 外环格
  chen: 'l2_chen', // 内环格
  aim: 'l2_aim', // 准星（窥管朝向，场景自己的坐标）
  marks: 'l2_marks', // 玉片上的印子 Pt[]
  dials: 'l2_dials', // [始针所在星的 id, 入宿度, 去极度]
  crank: 'l2_crank', // 转仪摇过几格（0..7）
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
  poleSet: boolean; // 极轴已定：摇柄转天绕准星
  ringsClosed: boolean; // 两环已推合，停在黄钟·子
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
    poleSet: has(L2_FLAG.pole),
    ringsClosed: has(L2_FLAG.time),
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
 * 两件事并行时（校平和洛书、正极和定时），先提示还没做的那件里靠前的；都做了才往后走。
 * screws 传进来时，校平的第三档会照眼下的高低说具体拧哪根。
 * 措辞是 G2 的骨架，G3 冷玩之后再改；第三档给到答案为止，前两档只指方向（METHOD：提示只降摩擦）。
 */
/** poleMarks：玉片上离天极 5° 以内的印子有几个（跟上北辰了没有） */
export function hintsL2(has: Has, screws?: readonly number[], poleMarks = 0): string[] {
  if (has(L2_FLAG.finale) || has(L2_FLAG.found)) return [];

  if (!has(L2_FLAG.level)) {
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
      '浮标总往高的一头跑。每根螺柱只管自己这一头，互不牵连；金线亮了就是这一道平了。',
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
  if (!has(L2_FLAG.tube)) return ['玉衡是一支窥管，该从璇玑环心的玉璧里穿过去。选中它，点浑仪正中的璇玑。'];

  // 正极分两段：先认出北辰（G5 冷玩四档用完还认不出，最后一档要给到做法）；跟上北辰之后，再求它绕着转的那个空处
  if (!has(L2_FLAG.pole) && poleMarks === 0)
    return [
      '残页说「先正其极：北辰何在，问诸璇玑」。仪里的星都没有名字——凑近浑仪正中，举镜照一照璇玑。',
      '镜下璇玑上是北斗，斗口两星那道亮线朝着璧心；第一关的朱雀笺也说「斗口所指，北辰居中」。窥管里按「星盘」展开盘面，金色的七颗点就是北斗。',
      '星盘上找到北斗的勺子：勺口两颗星连起来，朝勺口外延长三倍多一点，那儿孤零零的一颗星就是北辰。点它，按「转仪」摇一格：窥管跟着它走，看它离开玉片上那个印有多远。',
    ];
  if (!has(L2_FLAG.pole))
    return [
      '「极在其不动处」：对着北辰摇了一格，它离开玉片上那个印了吗？',
      '北辰绕着一个空处转。准星对着北辰接着摇，窥管会一直跟着它，每摇一格玉片上多一个印。摇过三四格，往印子那边拖一拖，看它们排成什么样。',
      // 印子是北辰绕极转出来的：落在同一个圆上，三个印子只占一小段弧。极是这个圆的圆心，不是三个印子的正中（差约 2°，定不上）
      '三个印子都落在同一个圆上——北辰就绕着这个圆的圆心转。准星挪到这个圆心上（印子只占了一小段弧，圆心在弧弯进去的那一侧，比三个印子的正中还要再往里），按「定极」。',
    ];

  if (!has(L2_FLAG.time))
    return [
      `外环那十二个字，在第一关的匣顶见过。玉衡上刻着「昏，斗杓在子；是夜夜半」。`,
      '斗杓在子，是一年里哪个月？那个月配的是哪一个律？夜半又是哪个时辰？',
      '外环拨到「黄」（黄钟），内环拨到「子」，点金针框把两环推合；推合后会凑到相接处的刻缝，举镜看。',
    ];

  return [
    '残页说「而后游衡。太史公曰杓携龙角，宿以角始，星以度志」。两环推合后，刻缝里那两列字给了两个度数，可是从哪里量起？',
    '顺着斗柄的弯往外走，先是一颗橙红的星，再往前是角宿。「始」针要拨在角宿距星上。',
    '角宿是过了那颗橙红的星（大角）再往南的一对白星，去极九十一度的那颗是距星。「始」针拨在它上面，赤道轮拧三度，去极轮拧百一度，举镜，按「记」。',
  ];
}
