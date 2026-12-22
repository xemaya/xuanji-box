/**
 * 第六关《律吕》各机关的纯逻辑：不碰 three、不碰 DOM（照 src/game/puzzles/logic.ts）。
 * 设计、诚实条件见 docs/levels/L6/DESIGN.md；自检 docs/levels/L6/logic.check.mjs。
 *
 * 律用下标表示：0 黄钟 … 11 应钟（音高顺序 = 第一关匣顶中环那十二个字的顺序 = 十二辰顺序）。
 * 一个「声」只看它是哪一律（清大吕也算大吕：同声相应让大吕管飞）。
 */

// =====================================================================
//  十二律、律数
// =====================================================================

export const LU = ['黄钟', '大吕', '太簇', '夹钟', '姑洗', '仲吕', '蕤宾', '林钟', '夷则', '南吕', '无射', '应钟'] as const;
/** 简称：第一关匣顶中环、案沿内圈、钟的正鼓刻的就是这一个字 */
export const LU1 = ['黄', '大', '太', '夹', '姑', '仲', '蕤', '林', '夷', '南', '无', '应'] as const;
/** 十二辰：案沿外圈，排法照第二关定时两环（黄钟对子） */
export const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;

/** 隔八相生：连本律数起第八律，就是在圈上走七格 */
export const GEBA = 7;

/** 相生之序：从黄钟起隔八相生，至仲吕而极（结局十二管灰飞的次序） */
export const XIANGSHENG: readonly number[] = Array.from({ length: 12 }, (_, i) => (i * GEBA) % 12);

/**
 * 三分损益求十二律的律数（管长，以分计）。黄钟八十一；三分去一为下生、三分益一为上生，
 * 都在黄钟一律之内（大于黄钟之半）：下生出界就改上生（蕤宾以后重上生，《吕氏春秋·音律》）。
 */
export const LUSHU: readonly number[] = (() => {
  const len = new Array<number>(12).fill(0);
  let at = 0;
  let v = 81;
  len[at] = v;
  for (let i = 1; i < 12; i++) {
    const down = (v * 2) / 3;
    v = down > 81 / 2 ? down : (v * 4) / 3;
    at = (at + GEBA) % 12;
    len[at] = v;
  }
  return len;
})();

/** 律数 → 律（只认整数律数；对不上返回 -1） */
export const luOfShu = (n: number) => LUSHU.findIndex((x) => Math.abs(x - n) < 1e-9);

// =====================================================================
//  钟磬：六口甬钟（正鼓、侧鼓），一具特磬
// =====================================================================

/** 六口钟正鼓的律，从大到小（左到右）：黄 太 姑 蕤 夷 无 */
export const BELL_FRONT: readonly number[] = [0, 2, 4, 6, 8, 10];
/** 侧鼓比正鼓高小三度（三个半音）：夹 仲 林 南 应 清大吕 */
export const SIDE_UP = 3;
export const bellSide = (i: number) => (BELL_FRONT[i] + SIDE_UP) % 12;
/** 特磬：林钟 */
export const QING_LU = 7;

/** 发声处：z0–z5 正鼓、c0–c5 侧鼓、qing 特磬 */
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
/** 提示第三档、字幕里说一处发声的位置（不说律数，诚实条件 7） */
export function describeSrc(s: Src): string {
  if (s === 'qing') return '磬';
  const i = Number(s.slice(1));
  return `刻「${LU1[BELL_FRONT[i]]}」的钟${s[0] === 'z' ? '正面' : '侧面（小鸟）'}`;
}

// =====================================================================
//  两句谱
// =====================================================================

/** 谱牍正面：律数句（读作汉字，见 SHU_TEXT） */
export const SHU_NUMS: readonly number[] = [64, 54, 48, 54, 72, 81];
export const SHU_TEXT = '六十四 · 五十四 · 四十八 · 五十四 · 七十二 · 八十一';
/** 律数句 = 姑 林 南 林 太 黄 */
export const SHU_TARGET: readonly number[] = SHU_NUMS.map(luOfShu);
/** 提示第三档的奏法 */
export const SHU_SOLUTION: readonly Src[] = ['z2', 'c2', 'c3', 'c2', 'z1', 'z0'];

/** 谱牍背面：五声句（宫 徵 羽 角 商 宫），以磬为宫 */
export const WUSHENG = ['宫', '商', '角', '徵', '羽'] as const;
/** 五声相生（磬股所刻）：宫生徵，徵生商，商生羽，羽生角——每生一次是一次隔八 */
export const SHENG_ORDER = ['宫', '徵', '商', '羽', '角'] as const;
export function wushengLu(gong: number): Record<(typeof WUSHENG)[number], number> {
  const out = {} as Record<(typeof WUSHENG)[number], number>;
  SHENG_ORDER.forEach((n, k) => (out[n] = (gong + k * GEBA) % 12));
  return out;
}
export const SHENG_SCORE = ['宫', '徵', '羽', '角', '商', '宫'] as const;
export const SHENG_TEXT = '宫 · 徵 · 羽 · 角 · 商 · 宫。以磬为宫，金声而玉振之。';
/** 五声句 = 林 太 姑 应 南 林 */
export const SHENG_TARGET: readonly number[] = SHENG_SCORE.map((n) => wushengLu(QING_LU)[n]);
/** 提示第三档的奏法（头一声林在钟侧，末一声在磬；两处都算，诚实条件：金声玉振不进判定） */
export const SHENG_SOLUTION: readonly Src[] = ['c2', 'z1', 'z2', 'c4', 'c3', 'qing'];

// =====================================================================
//  声锁（案心铜盖）
// =====================================================================

/**
 * 声锁只记两样：在听哪一句（phase），槽里落了哪几律（slots，回显给玩家看）。
 * 没有别的状态——不记「对了几声」（诚实条件 4：错的回话不论对了几声都一样）。
 */
export interface Lock {
  phase: 'shu' | 'sheng' | 'done';
  slots: readonly number[];
}
export const LOCK_START: Lock = { phase: 'shu', slots: [] };
export const SLOTS = 6;

export type LockEvent = 'fill' | 'wrong' | 'right';

/** 一声落进槽。满六才判：对了进下一句，错了槽清空 */
export function hear(l: Lock, lu: number): { lock: Lock; ev: LockEvent } {
  if (l.phase === 'done') return { lock: l, ev: 'fill' };
  const slots = [...l.slots, lu];
  if (slots.length < SLOTS) return { lock: { phase: l.phase, slots }, ev: 'fill' };
  const target = l.phase === 'shu' ? SHU_TARGET : SHENG_TARGET;
  const right = slots.every((v, i) => v === target[i]);
  if (!right) return { lock: { phase: l.phase, slots: [] }, ev: 'wrong' };
  return { lock: { phase: l.phase === 'shu' ? 'sheng' : 'done', slots: [] }, ev: 'right' };
}
/** 点铜盖：吹散槽里的灰，提前重来（不判） */
export const blow = (l: Lock): Lock => ({ phase: l.phase, slots: [] });

// =====================================================================
//  存档、读档、提示
// =====================================================================

export const L6_FLAG = {
  start: 'l6_start',
  /** 拿了谱牍 */
  slip: 'l6_slip',
  /** 翻过谱牍背面 */
  back: 'l6_back',
  /** 敲出过至少一个侧鼓 */
  side: 'l6_side',
  /** 律数句奏对，铜盖转开 */
  shu: 'l6_shu',
  /** 从案心拿了特磬 */
  qingGot: 'l6_qing_got',
  /** 特磬挂上了架 */
  qing: 'l6_qing',
  /** 五声句奏对 */
  sheng: 'l6_sheng',
  /** 结局演完 */
  finale: 'l6_finale',
} as const;

export const L6_SAVE = {
  /** 认出过的侧鼓（六位，悬停显示律名用） */
  sides: 'l6_sides',
  phrase: 'l6_phrase',
} as const;

export const L6_ITEM = { slip: 'pudu', qing: 'qing', huangzhong: 'huangzhong' } as const;

type Has = (f: string) => boolean;

export interface L6Scene {
  /** 谱牍在小几上（没拿，或者结局放回去了） */
  slipOnTable: boolean;
  /** 铜盖转开着（律数句对了、磬还没拿走） */
  lidOpen: boolean;
  /** 磬卧在案心里（只有铜盖开着才看得见） */
  qingInWell: boolean;
  /** 磬挂在架端 */
  qingHung: boolean;
  /** 磬在物品栏里 */
  qingInHand: boolean;
  /** 黄钟管立在案心 */
  huangzhongUp: boolean;
  /** 声锁在听哪一句 */
  phase: Lock['phase'];
  /** 声锁这会儿听不听（铜盖开着、结局后都不听） */
  listening: boolean;
}

export function sceneFromFlags(has: Has): L6Scene {
  const shu = has(L6_FLAG.shu);
  const got = has(L6_FLAG.qingGot);
  const done = has(L6_FLAG.sheng);
  // 旧档可能用同律的钟声奏完了五声句，磬仍在手里。结局要让磬应声。
  const hung = has(L6_FLAG.qing) || done;
  const lidOpen = shu && !got;
  return {
    slipOnTable: !has(L6_FLAG.slip) || has(L6_FLAG.finale),
    lidOpen,
    qingInWell: lidOpen,
    qingHung: hung,
    qingInHand: got && !hung,
    huangzhongUp: done,
    phase: !shu ? 'shu' : !done ? 'sheng' : 'done',
    listening: !done && (!shu || hung),
  };
}

const playHint = (sol: readonly Src[], target: readonly number[]) =>
  `${target.map((t) => LU1[t]).join(' ')}：${sol.map(describeSrc).join('、')}。`;
export const SHU_HINT3 = playHint(SHU_SOLUTION, SHU_TARGET);
export const SHENG_HINT3 = playHint(SHENG_SOLUTION, SHENG_TARGET);

export function hintsL6(has: Has): string[] {
  if (has(L6_FLAG.sheng)) return [];
  if (!has(L6_FLAG.slip))
    return ['架旁的小几上搁着一枚木牍，拿起来看看。', '木牍正面一行数，像是师父记的曲谱。'];
  if (!has(L6_FLAG.shu))
    return [
      '谱上的数，案沿哪一句里也有数？六口钟两面各有一声：正鼓一声，侧鼓（小鸟纹）还有一声。敲一口，看哪根管口飞灰、案沿哪个字亮。',
      '案沿说黄钟之数八十一，又写「去一取三分之二，益一取三分之四」「本律算第一个」。照这两句把数算下去，再在案沿那一圈上数出律名；最后停在仲吕了吗？',
      SHU_HINT3,
    ];
  if (!has(L6_FLAG.qingGot)) return ['铜盖转开了，案心里卧着什么。', '一具玉磬，拿起来。'];
  if (!has(L6_FLAG.qing))
    return ['架端那只空钩是挂什么的？', '把磬挂上空钩，敲一下，看它是哪一律。', '在物品栏里点一下磬，再点架端的空钩，把它挂上；敲一下：林钟管灰飞。'];
  if (!has(L6_FLAG.back)) return ['谱牍正面末尾那行小字：「余音在背」。', '把谱牍翻过来看。'];
  return [
    '以磬为宫：磬是哪一律？',
    '磬股上那句是五声怎么生的，生法和案沿说的一样（隔八），从宫数起：宫生徵，徵生商……',
    SHENG_HINT3,
  ];
}

/** 演奏到一半只存已听见的律名。不能把一整句越过判定，也不能把前句带到下一句。 */
export function resumePhrase(scene: L6Scene, value: unknown): Lock {
  const slots = (value as Lock | null)?.slots;
  const valid = scene.listening && scene.phase === (value as Lock | null)?.phase &&
    Array.isArray(slots) && slots.length < SLOTS && slots.every(lu => Number.isInteger(lu) && lu >= 0 && lu < LU.length);
  return { phase: scene.phase, slots: valid ? [...slots] : [] };
}
