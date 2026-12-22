/**
 * 第三关《水运》各机关的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * tools/solver/mechs.mjs 从这里 import——求解器算的就是玩家玩的那一份。
 * 设计、诚实条件（七条）见 docs/levels/L3/DESIGN.md。
 *
 * 场景（level3.ts、xiaoyang.ts）从 G3 起用这里的数据和判定。
 */

// =====================================================================
//  八卦（先天次序）与重卦
// =====================================================================

/** 先天八卦次序（邵雍）：卦轮上的字就按这个次序刻，0 = 乾 */
export const BAGUA = ['乾', '兑', '离', '震', '巽', '坎', '艮', '坤'] as const;

/** 各卦之象，砚屏上题在卦名旁（乾天、兑泽……），重卦全名用象 */
export const XIANG = ['天', '泽', '火', '雷', '风', '水', '山', '地'] as const;

/**
 * 各卦三爻，自下而上（1 = 阳，0 = 阴）。只给砚屏画卦用（诚实条件 1、3：卦轮、卦牌都不画爻）。
 * 先天次序正好是「初爻阳阴阳阴……」的二进制倒序：乾 111、兑 110（下两阳上一阴）……
 */
export const TRIGRAM_LINES: readonly (readonly [number, number, number])[] = [
  [1, 1, 1], // 乾
  [1, 1, 0], // 兑
  [1, 0, 1], // 离
  [1, 0, 0], // 震
  [0, 1, 1], // 巽
  [0, 1, 0], // 坎
  [0, 0, 1], // 艮
  [0, 0, 0], // 坤
];

/** 上卦 upper、下卦 lower 合成的六爻，自下而上（砚屏首行：画卦自下而上，诚实条件 7） */
export function hexLines(upper: number, lower: number): number[] {
  return [...TRIGRAM_LINES[lower], ...TRIGRAM_LINES[upper]];
}

// =====================================================================
//  天池闸：上下两只卦轮，只刻卦名（诚实条件 1），按闸钮才验
// =====================================================================

/** 开局 [上轮, 下轮]：上离下坎（火水未济） */
export const GUA_START: readonly [number, number] = [2, 5];

/** 目标：上坤下震 = 地雷复 ䷗（《冬至吟》「一阳初动处」） */
export const GUA_TARGET: readonly [number, number] = [7, 3];

/** 拨一只卦轮一格（d = ±1），八格一圈 */
export function turnGua(g: readonly number[], wheel: 0 | 1, d: number): [number, number] {
  const t: [number, number] = [g[0], g[1]];
  t[wheel] = (((t[wheel] + d) % 8) + 8) % 8;
  return t;
}

/** 按闸钮：对了闸开；错了只是按不下去，不说差在哪只轮 */
export function guaOpens(g: readonly number[]): boolean {
  return g[0] === GUA_TARGET[0] && g[1] === GUA_TARGET[1];
}

// =====================================================================
//  平水：日、月、星三壶 + 渴乌（虹吸）
// =====================================================================

/** 三壶壶底的高（格），日、月、星三级阶台；三壶共用一把高度刻度（诚实条件 6） */
export const POT_BASE = [6, 3, 0] as const;
/** 三壶容量（格） */
export const POT_CAP = [6, 5, 4] as const;
/** 开局水量：日 3 · 月 5 · 星 4 */
export const POT_START = [3, 5, 4] as const;
/** 星壶（平水壶）的准线：水量正好 2 格，龙口才匀匀地滴 */
export const POT_MARK = 2;
/** 渴乌能挂的三对壶 */
export const POT_PAIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 2],
  [0, 2],
];
export const POT_NAME = ['日', '月', '星'] as const;

/** 水面高（壶底 + 水量），同一把刻度上读 */
export function potLevel(s: readonly number[], i: number): number {
  return POT_BASE[i] + s[i];
}

/**
 * 在 i、j 两壶之间挂渴乌：水从水面高的流向低的（不管壶底谁高——高处的壶水少时水会往上流），
 * 一格一格地流：两水面差不到两格（齐平，或只差一格——再挪一格就反过来了）、源壶空、或目标壶满就停。
 * 一格也流不动返回 null（渴乌挂上去没动静；是哪一类原因见 siphonBlock）。
 */
export function siphon(s: readonly number[], i: number, j: number): number[] | null {
  const t = s.slice();
  let a = i;
  let b = j;
  if (potLevel(t, a) < potLevel(t, b)) [a, b] = [j, i];
  let moved = 0;
  while (t[a] > 0 && t[b] < POT_CAP[b] && potLevel(t, a) - potLevel(t, b) >= 2) {
    t[a]--;
    t[b]++;
    moved++;
  }
  return moved ? t : null;
}

/**
 * 渴乌挂上去水不动，是哪一类原因（只给字幕说「为什么不动」用，不参与判定）：
 * level = 两边水面齐着或只差一格；empty = 水面高的那只是空壶；full = 要进水的那只已经满了。pot 是说的那只壶。
 * 会流就返回 null。
 */
export function siphonBlock(s: readonly number[], i: number, j: number): { why: 'level' | 'empty' | 'full'; pot: number; gap: number } | null {
  if (siphon(s, i, j)) return null;
  let a = i;
  let b = j;
  if (potLevel(s, a) < potLevel(s, b)) [a, b] = [j, i];
  const gap = potLevel(s, a) - potLevel(s, b);
  if (gap < 2) return { why: 'level', pot: a, gap };
  if (s[a] === 0) return { why: 'empty', pot: a, gap };
  return { why: 'full', pot: b, gap };
}

/** 泄星壶：整壶泄进退水壶；空的就没动静 */
export function drainStar(s: readonly number[]): number[] | null {
  return s[2] > 0 ? [s[0], s[1], 0] : null;
}

/** 「复原」：天池再放一次，三壶回到开局 */
export function resetPots(): number[] {
  return POT_START.slice();
}

export function potsSolved(s: readonly number[]): boolean {
  return s[2] === POT_MARK;
}

// =====================================================================
//  天梯对时（操作，不是思考步：DESIGN「思考步」表下）
// =====================================================================

/** 枢轮 36 斗，首斗（朱漆）要正对龙口 */
export const SYNC_K = 36;
/** 司辰机轮 12 辰，「子」要正对阁门 */
export const SYNC_S = 12;

/** [首斗还差几斗到龙口, 机轮还差几辰到子, 天梯挂着(1)/摘着(0), 枢权挂着(1)/摘着(0)] */
export type Sync = readonly [number, number, number, number];

/** 开局：首斗差 7 斗，机轮停在酉（差 3 辰），天梯、枢权都摘着 */
export const SYNC_START: Sync = [7, 3, 0, 0];

/**
 * 扳天关放一斗：挂着枢权，满斗压过权才落，走一斗；不挂权，斗半满就落，冲两斗。
 * 天梯挂着，机轮跟着走同样的辰数（小样一斗一辰）；摘着，机轮不动。两只轮子都只能往前走（天锁防倒转）。
 */
export function releaseOne(s: Sync): Sync {
  const [k, t, C, W] = s;
  const f = W ? 1 : 2;
  return [(k - f + SYNC_K) % SYNC_K, C ? (t - f + SYNC_S) % SYNC_S : t, C, W];
}

export function toggleLadder(s: Sync): Sync {
  return [s[0], s[1], 1 - s[2], s[3]];
}

export function toggleWeight(s: Sync): Sync {
  return [s[0], s[1], s[2], 1 - s[3]];
}

/** 对上了：首斗对龙口、机轮子对阁门，天梯、枢权都挂上（这样松开以后才走得准） */
export function syncSolved(s: Sync): boolean {
  return s[0] === 0 && s[1] === 0 && s[2] === 1 && s[3] === 1;
}

/** 机轮眼下对着阁门的是哪一辰（0 = 子）：差 t 辰到子，就是停在 (12 - t) % 12 */
export function wheelChen(s: Sync): number {
  return (SYNC_S - s[1]) % SYNC_S;
}

// =====================================================================
//  司辰卦牌：十二消息卦排进机轮的十二个牌座
// =====================================================================

export const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;

/** 牌座上和地支并刻的别名（「寅 · 平旦」），常显；不刻卦（诚实条件 3） */
export const ZHI_ALIAS = ['夜半', '鸡鸣', '平旦', '日出', '食时', '隅中', '日中', '日昳', '晡时', '日入', '黄昏', '人定'] as const;

/**
 * 十二消息卦，下标 = 该归的牌座（子复、丑临、寅泰……亥坤）。每项 [上卦, 下卦]（BAGUA 下标）。
 * 卦牌上只刻全名（XIAOXI_NAME），不刻爻画（诚实条件 3）。
 */
export const XIAOXI: readonly (readonly [number, number])[] = [
  [7, 3], // 子 地雷复
  [7, 1], // 丑 地泽临
  [7, 0], // 寅 地天泰
  [3, 0], // 卯 雷天大壮
  [1, 0], // 辰 泽天夬
  [0, 0], // 巳 乾为天
  [0, 4], // 午 天风姤
  [0, 6], // 未 天山遁
  [0, 7], // 申 天地否
  [4, 7], // 酉 风地观
  [6, 7], // 戌 山地剥
  [7, 7], // 亥 坤为地
];

export const XIAOXI_NAME = ['地雷复', '地泽临', '地天泰', '雷天大壮', '泽天夬', '乾为天', '天风姤', '天山遁', '天地否', '风地观', '山地剥', '坤为地'] as const;

/** 子 = 复：和天池闸的答案是同一卦（复在子，「一阳来复」） */
export const FU = 0;
/** 寅 = 泰：结局木人举起的那一块（诚实条件 4：xiaoxi 做完之前不露） */
export const TAI = 2;

/**
 * 卦牌在池底的散放次序（天池放水后取出、拿在手上的顺序）：不按长消排，也不让相邻两块恰好相邻。
 * 值是卦牌下标（XIAOXI 的下标）。
 */
export const TILE_POOL = [6, 1, 9, 4, 11, 2, 7, 0, 10, 3, 8, 5] as const;

/** seats[i] = 第 i 个牌座上放着的卦牌（XIAOXI 下标），空着是 null */
export type Seats = readonly (number | null)[];

export function emptySeats(): (number | null)[] {
  return Array(12).fill(null);
}

/** 把卦牌 tile 放进牌座 seat：那块牌原来若在别的座上就挪过来，座上原有的牌回到手里 */
export function placeTile(seats: Seats, tile: number, seat: number): (number | null)[] {
  const t = seats.slice();
  const was = t.indexOf(tile);
  if (was >= 0) t[was] = null;
  t[seat] = tile;
  return t;
}

/** 合阁门才验：十二块都在、各归其辰才合得上；错了只是合不上，不说哪块错（合门一次一验） */
export function xiaoxiSolved(seats: Seats): boolean {
  return seats.length === 12 && seats.every((v, i) => v === i);
}

// =====================================================================
//  顶层时牌：「是夜」的日柱、时干
// =====================================================================

export const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'] as const;

/** 六十甲子第 i 个（0 = 甲子） */
export function jiazi(i: number): string {
  return GAN[i % 10] + ZHI[i % 12];
}

/** 历日「十一月 癸酉朔」：癸酉是六十甲子第 9 */
export const SHUO_11 = 9;
/** 日录「十一月十五日」：朔后第十四日 */
export const DIARY_DAY = 15;

/** 开局 [日柱, 时干]：甲子、甲 */
export const DATE_START: readonly [number, number] = [0, 0];

/** 目标：丁亥日（癸酉 + 14 = 序 23）、庚子时（五鼠遁「丁壬庚子居」→ 庚，序 6） */
export const DATE_TARGET: readonly [number, number] = [(SHUO_11 + DIARY_DAY - 1) % 60, 6];

/** 拨一盘一格：日柱 60 格一圈，时干 10 格一圈 */
export function turnDate(d: readonly number[], dial: 0 | 1, step: number): [number, number] {
  const n = dial ? 10 : 60;
  const t: [number, number] = [d[0], d[1]];
  t[dial] = (((t[dial] + step) % n) + n) % n;
  return t;
}

/**
 * 按下时牌：分盘反馈（诚实条件 5）——对的那一盘松开，错的那一盘卡住；不显示差几格、往哪边。
 * 两盘都对（both）才开。
 */
export function dateCheck(d: readonly number[]): { day: boolean; stem: boolean; both: boolean } {
  const day = d[0] === DATE_TARGET[0];
  const stem = d[1] === DATE_TARGET[1];
  return { day, stem, both: day && stem };
}

/** 时牌读出来的字：「丁亥日 · 庚子时」（时支总是子：牌额「是夜」，夜半） */
export function dateReading(d: readonly number[]): string {
  return `${jiazi(d[0])}日 · ${GAN[d[1]]}子时`;
}

// =====================================================================
//  存档：flag 与存值的名字
// =====================================================================

/**
 * 第三关的 flag。l3_start、l3_finale 沿用旧版的名字（main.ts、第二关结局都认它们）；
 * 旧版漏刻的其他 flag（l3_spout、l3_pin、l3_seg*、got_seg*、l3_t）和旧漏刻通关留下的 l3_finale
 * 在 State.load 里按存档版本 3 清掉（ctx.ts），玩家从新第三关开局玩起。
 * spec.mjs 的 open:天池 → gua，open:平水 → pots，open:对时 → sync，open:卦轮 → xiaoxi，open:时牌 → date，goal → finale。
 */
export const L3_FLAG = {
  start: 'l3_start',
  book: 'got_chaoben', // 取了钞本
  diary: 'l3_diary', // 镜照日录（那一夜、开泰）
  calendar: 'l3_calendar', // 翻到历日十一月（照读；只给提示分档用）
  poem: 'l3_poem', // 镜照楹柱《冬至吟》
  gua: 'l3_gua', // 天池闸开
  tiles: 'got_guapai', // 取了池底卦牌
  pots: 'l3_pots', // 星壶到准线
  sync: 'l3_sync', // 对时：两轮对齐、梯权挂上
  xiaoxi: 'l3_xiaoxi', // 卦牌各归其辰、阁门合上
  date: 'l3_date', // 时牌按下
  finale: 'l3_finale', // 抽出止轮签，走到平旦
} as const;

/** 存值的键（都是新键，和旧版 l3_t 不冲突） */
export const L3_SAVE = {
  gua: 'l3_gua_at', // [上轮, 下轮]
  pots: 'l3_pots_at', // number[3]
  sync: 'l3_sync_at', // Sync
  seats: 'l3_seats', // (number | null)[12]
  date: 'l3_date_at', // [日柱, 时干]
} as const;

/** 物品 id（items.ts 在 G3 加） */
export const L3_ITEM = { book: 'chaoben', tiles: 'guapai' } as const;

type Has = (flag: string) => boolean;

// =====================================================================
//  读档恢复：场景各处该是什么样子
// =====================================================================

export interface L3Scene {
  gateOpen: boolean; // 天池闸开了；卦轮锁在复
  tilesVisible: boolean; // 池底卦牌看得见（诚实条件 2：闸开之前不可见）
  tilesInPool: boolean; // 卦牌还在池底没取
  dripping: boolean; // 星壶在准线，龙口在滴
  synced: boolean; // 两轮对齐、梯权挂上
  doorShut: boolean; // 阁门合上（卦牌已各归其辰）
  figureShown: boolean; // 木人、泰卦牌可以露出来（诚实条件 4）
  dateSet: boolean; // 时牌已报
  running: boolean; // 止轮签已抽，自己在走（结局）
}

/** 只看 flag 算出场景该落在的样子（读档时各处直接落过去，不播动画）；机关的半途状态另从 L3_SAVE 读 */
export function sceneFromFlags(has: Has): L3Scene {
  const xiaoxi = has(L3_FLAG.xiaoxi);
  return {
    gateOpen: has(L3_FLAG.gua),
    tilesVisible: has(L3_FLAG.gua),
    tilesInPool: has(L3_FLAG.gua) && !has(L3_FLAG.tiles),
    dripping: has(L3_FLAG.pots),
    synced: has(L3_FLAG.sync),
    doorShut: xiaoxi,
    figureShown: xiaoxi,
    dateSet: has(L3_FLAG.date),
    running: has(L3_FLAG.finale),
  };
}

// =====================================================================
//  提示：每一处三档
// =====================================================================

/**
 * 眼下该提示哪一处、三档各说什么。场景只负责把它显示出来（level3.ts 的 hints3 在 G3 改成调这里）。
 * 几处并行时，按「水路 → 擒纵 → 木阁」的次序提示第一处还没做的。
 * 措辞是 G2 的骨架，G3 冷玩之后再改；第三档给到答案为止，前两档只指方向（METHOD：提示只降摩擦）。
 * 前两档不替玩家做思考步：gua 不说「复」，xiaoxi 不说「长消」，date 不说「十四」。
 */
export function hintsL3(has: Has, view = '', current?: { water: readonly number[]; wheels: Sync }): string[] {
  if (has(L3_FLAG.finale)) return [];

  // 时牌可以独立推，牌架在开闸取牌后就能排。近观时优先回答玩家手上的事。
  const date = view === 'shipai' && !has(L3_FLAG.date);
  const tiles = view === 'men' && has(L3_FLAG.tiles) && !has(L3_FLAG.xiaoxi);
  const pots = ['pots','esc'].includes(view) && has(L3_FLAG.gua) && !has(L3_FLAG.pots);
  if ((date || tiles) && !has(L3_FLAG.book))
    return ['师父把这架小样的事记在钞本里。', '回到西侧条案，砚屏旁边有一本蓝皮的历日钞。'];

  if (!date && !has(L3_FLAG.gua)) {
    if (!has(L3_FLAG.poem))
      return [
        '小样停着：天池闸锁着，闸上两只卦轮。木阁的楹柱上像是什么都没刻——透光镜照过吗？',
        '举起透光镜，照木阁两边的楹柱。',
        '镜照楹柱，读出《冬至吟》，再看诗的最后一句让你去问谁。',
      ];
    return [
      '《冬至吟》说「一阳初动处」，末句「更请问庖羲」。案头那面砚屏画的就是庖羲八卦。',
      '画卦自下而上。「一阳初动」：六爻里只有哪一根是阳？把六爻拆成上下两个三爻卦，到砚屏上找它们的名字。',
      '上轮拨到「坤」，下轮拨到「震」——地雷复。按闸钮。',
    ];
  }

  if (!date && !pots && !has(L3_FLAG.tiles)) return ['天池的水落下去了，池底露出一些东西。取出来。'];

  if (!date && !tiles && !has(L3_FLAG.pots))
    return [
      '龙口不滴，因为星壶（最下面那只）的水面不在准线上——刻度上刻着数，准线在「二」。手边能用的：渴乌（接两只壶）、星壶左下的「泄」嘴、右边的「升水」轮（重来）。',
      '渴乌上刻着「通水则平」：接上两壶，两壶水面就拉平到同一把刻度上；高处那壶水少时，水会往上流。先在月壶里凑出正好两格，再想办法让它进到空的星壶。',
      `从当前水位起，按这个次序试。每次接两壶，等水停下再接下一对。
${waterPath(current?.water ?? POT_START).join(' → ')}`,
    ];

  if (!date && !tiles && !has(L3_FLAG.sync))
    return [
      '首斗（朱漆的那只）要对着龙口，机轮的「子」要对着阁门。两只轮子都只能往前走。',
      '天梯挂着，两只轮子一起走；摘了，只有枢轮走。不挂枢权，一放冲两斗。',
      `从眼前这一步起，${syncPlan(current?.wheels ?? SYNC_START).plan.join('，')}。按住天关可连放，过头可撤回这次试放。`,
    ];

  if (!date && !has(L3_FLAG.xiaoxi)) {
    if (!has(L3_FLAG.diary))
      return [
        '阁门前有只漆盘：拿着卦牌点它，牌就摆开了，再一块块放进机轮的十二个牌座。牌上只有卦名——师父的钞本里有没有被墨盖住的地方？',
        '举起透光镜，照钞本日录冬至那一条。',
        '日录说「一阳来复，待其走到平旦，当见开泰」。复在哪一辰，泰在哪一辰？',
      ];
    return [
      '钞本里有一页「十二消息卦」：子复、丑临、寅泰……照那一页把牌放进牌座。',
      '牌上只刻卦名，牌座上刻着地支和别名（寅 · 平旦）。名单和牌座一一对上；放错了拿起来重放。',
      '子复、丑临、寅泰、卯大壮、辰夬、巳乾、午姤、未遁、申否、酉观、戌剥、亥坤。扣上门槛上的门闩，合上阁门。',
    ];
  }

  if (!has(L3_FLAG.date)) {
    // 那一夜的日子是日录里的隐墨：司辰可以不走日录那条线解掉，这时翻开日录正文里找不到它
    const night = has(L3_FLAG.diary) ? '日录写了那一夜是几月几日。' : '那一夜是几月几日，写在日录冬至那一条被墨盖住的地方：像重读师父的信那样，举透光镜照一照钞本的日录。';
    if (!has(L3_FLAG.calendar))
      return [
        `顶层时牌刻着「是夜」：要报出那一夜的日子和时辰的干支。${night}`,
        '那一夜的日子，抄在师父的钞本里。翻开钞本翻到日录。',
        '日录镜下写着「是夜丁亥，时加庚子」。',
      ];
    return [
      has(L3_FLAG.diary) ? '日录把那一夜写全了：是夜丁亥，时加庚子。' : `日录里写着那一夜的日子。${night}`,
      '顶层时牌两块：日柱一盤、时干一盘。把翻板翻到日录写的字。',
      '日柱翻到「丁亥」，时干翻到「庚」。按右边的「报」钮。',
    ];
  }

  return ['三处都对上了。天衡上插着一根师父的止轮签（系红穗的竹签，在「枢轮天衡」那一处）——抽出来。'];
}

/** 从当前三壶出发，先找不用升水的走法。水放得太空了才建议复原。 */
export function waterPath(start: readonly number[]): string[] {
  const todo: [readonly number[], string[]][] = [[start, []]];
  const seen = new Set<string>();
  for (const [current, path] of todo) {
    const key = current.join();
    if (seen.has(key)) continue;
    seen.add(key);
    if (potsSolved(current)) return path;
    const drained = drainStar(current);
    if (drained) todo.push([drained, [...path, '泄星壶']]);
    for (const [a,b] of POT_PAIRS) {
      const next = siphon(current, a, b);
      if (next) todo.push([next, [...path, `${POT_NAME[a]}接${POT_NAME[b]}`]]);
    }
  }
  if (start === POT_START) throw new Error('平水开局无解');
  return ['摇升水轮', ...waterPath(POT_START)];
}

/** 枢权挂上后每斗一格。天梯可以在两种走法之间切换，先走需要独转的部分也成立。 */
export function syncPlan(s: Sync) {
  const together = s[1], alone = (s[0] - together + SYNC_K) % SYNC_K;
  const plan: string[] = [];
  if (!s[3]) plan.push('挂上枢权');
  const coupled = () => { if (together) plan.push(`天梯挂着放 ${together} 斗`); };
  const free = () => { if (alone) plan.push(`天梯摘开放 ${alone} 斗`); };
  if (s[2]) { coupled(); free(); }
  else { free(); coupled(); }
  if (s[2] ? alone : !together) plan.push('挂回天梯');
  return { together, alone, plan };
}
