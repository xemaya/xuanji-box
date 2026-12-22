/**
 * 第三关《天枢》纯逻辑：没有 three、没有 DOM，场景（level3.ts 和各机关模块）、求解器（tools/solver/mechs.mjs）、
 * 自检（docs/levels/L3/logic.check.mjs）都从这里取数。设计见 docs/levels/L3/DESIGN.md「2026-12-22 全在机器上」。
 *
 * 三处机关，都只看机器本身，不用任何知识：
 *   一、水闸：两根横杆、两根竖杆互相穿插，交叉的地方必须有一根正好是缺口；
 *   二、三壶：接上弯管，两壶的水面拉平，会往上流；
 *   三、对时：两只轮子各有一处红的，各对着一根金针。
 */

// =====================================================================
//  一、水闸：联锁的四根杆
// =====================================================================

/** 每根杆停在哪一档：[上横杆, 下横杆, 左竖杆, 右竖杆（金头，连着闸板）]。0 = 开局，2 = 推到底 / 抬到顶 */
export type Bars = readonly [number, number, number, number];
export const BAR_TOP = 2;
/** 金头的那根：它到顶，闸板就提起来 */
export const GATE_BAR = 3;
export const BARS_START: Bars = [0, 0, 0, 0];

/** 缺口：CUT_H[横][竖] 是横杆停在 0、1、2 档时，交叉处是不是缺口（1 = 缺口）；CUT_V[竖][横] 同理 */
const CUT_H = [
  ['110', '001'],
  ['001', '110'],
] as const;
const CUT_V = [
  ['011', '101'],
  ['110', '101'],
] as const;

/** 杆 bar 停在 at 档时，和对面第 cross 根（0 / 1）交叉的地方是不是缺口。场景照它在杆身上开口 */
export function cutAt(bar: number, cross: number, at: number): boolean {
  return (bar < 2 ? CUT_H[bar][cross] : CUT_V[bar - 2][cross])[at] === '1';
}

/** 交叉点：[横杆 0/1, 竖杆 0/1] */
export type Cross = readonly [number, number];
export const CROSSES: readonly Cross[] = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
];

/** 两根都是实心的交叉点（合法的状态里一个也没有） */
export function clashes(b: readonly number[]): Cross[] {
  return CROSSES.filter(([h, v]) => !cutAt(h, v, b[h]) && !cutAt(2 + v, h, b[2 + v]));
}

/** 一根杆挪一档：过得去给 to；顶住了给 hit（在哪个交叉点）；到头了两样都没有 */
export function slideBar(b: Bars, bar: number, dir: 1 | -1): { to?: Bars; hit?: Cross } {
  const at = b[bar] + dir;
  if (at < 0 || at > BAR_TOP) return {};
  const t = b.slice();
  t[bar] = at;
  const hit = clashes(t)[0];
  return hit ? { hit } : { to: t as unknown as Bars };
}

/** 从眼下起，这根杆往两头各能滑到哪一档（中间不能有顶住的地方） */
export function barRange(b: Bars, bar: number): { lo: number; hi: number } {
  let lo = b[bar];
  let hi = b[bar];
  for (let t: Bars | undefined = b; (t = slideBar(t, bar, -1).to); ) lo = t[bar];
  for (let t: Bars | undefined = b; (t = slideBar(t, bar, 1).to); ) hi = t[bar];
  return { lo, hi };
}

/** 眼下互相顶住的交叉点：有一根再挪一档，那里就两边都是实心（透光镜照出来的就是它们） */
export function jams(b: Bars): Cross[] {
  const out = new Map<string, Cross>();
  for (let bar = 0; bar < 4; bar++)
    for (const d of [1, -1] as const) {
      const { hit } = slideBar(b, bar, d);
      if (hit) out.set(hit.join(), hit);
    }
  return [...out.values()];
}

export function gateOpen(b: readonly number[]): boolean {
  return b[GATE_BAR] === BAR_TOP;
}

/** 从眼下起最少几下能开闸（一下 = 一根杆滑一次，可以连过两档）：[哪根, 滑到哪一档] */
export function gatePath(start: Bars): [number, number][] {
  const todo: [Bars, [number, number][]][] = [[start, []]];
  const seen = new Set([start.join()]);
  for (const [b, path] of todo) {
    if (gateOpen(b)) return path;
    for (let bar = 0; bar < 4; bar++) {
      const { lo, hi } = barRange(b, bar);
      for (let at = lo; at <= hi; at++) {
        const t = b.slice();
        t[bar] = at;
        if (seen.has(t.join())) continue;
        seen.add(t.join());
        todo.push([t as unknown as Bars, [...path, [bar, at]]]);
      }
    }
  }
  return [];
}

export const BAR_NAME = ['上面那根横杆', '下面那根横杆', '左边那根竖杆', '金头的竖杆'] as const;
const BAR_AT = [
  ['拉到头', '停在中间一档', '推到底'],
  ['放到底', '停在中间一档', '抬到顶'],
] as const;
/** 「下面那根横杆推到底」 */
export function slideText([bar, at]: readonly [number, number]): string {
  return BAR_NAME[bar] + BAR_AT[bar < 2 ? 0 : 1][at];
}

// =====================================================================
//  二、三壶 + 渴乌（一根弯铜管，虹吸）
// =====================================================================

/** 三壶壶底的高（格），日、月、星三级阶台；三壶共用一把高度刻度 */
export const POT_BASE = [6, 3, 0] as const;
/** 三壶容量（格） */
export const POT_CAP = [6, 5, 4] as const;
/** 开局水量：天池的水顺着铜管流进月壶，注满；日壶、星壶是空的 */
export const POT_START = [0, 5, 0] as const;
/** 星壶的红线：水量正好 2 格，龙口才匀匀地滴 */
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

/** 「升水」：退水壶里的水打回去，三壶回到开局 */
export function resetPots(): number[] {
  return POT_START.slice();
}

export function potsSolved(s: readonly number[]): boolean {
  return s[2] === POT_MARK;
}

/** 从当前三壶出发，先找不用升水的走法；水放得太空了才建议从头来。 */
export function waterPath(start: readonly number[]): string[] {
  const todo: [readonly number[], string[]][] = [[start, []]];
  const seen = new Set<string>();
  for (const [current, path] of todo) {
    const key = current.join();
    if (seen.has(key)) continue;
    seen.add(key);
    if (potsSolved(current)) return path;
    const drained = drainStar(current);
    if (drained) todo.push([drained, [...path, '放掉星壶的水']]);
    for (const [a, b] of POT_PAIRS) {
      const next = siphon(current, a, b);
      if (next) todo.push([next, [...path, `${POT_NAME[a]}接${POT_NAME[b]}`]]);
    }
  }
  if (start === POT_START) throw new Error('三壶开局无解');
  return ['摇右边的小轮从头来', ...waterPath(POT_START)];
}

// =====================================================================
//  三、对时（操作，不是思考步：DESIGN「要想的地方」）
// =====================================================================

/** 大水轮 36 只水斗，朱漆的那只要停在龙口的金针底下 */
export const SYNC_K = 36;
/** 报时轮 12 幅小画，朱漆框的那一幅（满月当头）要停在阁门的金针底下 */
export const SYNC_S = 12;

/** [红斗还差几格到针, 红框的画还差几格到针, 链子挂着(1) / 摘着(0)] */
export type Sync = readonly [number, number, number];

/** 开局：红斗差 7 格，报时轮差 3 格（停在日落那一幅），链子摘着 */
export const SYNC_START: Sync = [7, 3, 0];

/** 走一格：大水轮走一斗；链子挂着，报时轮跟着走一幅。两只轮子都只能往前走 */
export function releaseOne(s: Sync): Sync {
  const [k, t, C] = s;
  return [(k - 1 + SYNC_K) % SYNC_K, C ? (t - 1 + SYNC_S) % SYNC_S : t, C];
}

export function toggleLadder(s: Sync): Sync {
  return [s[0], s[1], 1 - s[2]];
}

/** 对上了：两处红的都对着针，链子挂着（这样松开以后两只轮子才一起走） */
export function syncSolved(s: Sync): boolean {
  return s[0] === 0 && s[1] === 0 && s[2] === 1;
}

/** 报时轮眼下对着针的是哪一幅（0 = 满月当头，往后一幅一个时辰） */
export function wheelScene(s: Sync): number {
  return (SYNC_S - s[1]) % SYNC_S;
}

/** 从眼前起，照看得见的记号一步步走（每次都停在「红的对着针」上）。最短的走法可以更省，见 logic.check */
export function syncPlan(s: Sync): string[] {
  const [k, t, C] = s;
  if (syncSolved(s)) return [];
  const out: string[] = [];
  if (t || k === 0) {
    if (!C) out.push('扳一下两轮中间的斜杆，挂上链子');
    if (t) out.push('按住水轮顶上的金头扳手，等红框的画走到针下就松手');
  }
  if ((k - t + SYNC_K) % SYNC_K) {
    if (t || C) out.push('扳一下斜杆，把链子摘开');
    out.push(`${t ? '再' : ''}按住${t ? '' : '水轮顶上的'}金头扳手，等红斗走到针下就松手`);
    out.push('最后把链子挂回去');
  }
  return out;
}

// =====================================================================
//  存档：flag 与存值的名字
// =====================================================================

/**
 * l3_start、l3_finale 沿用旧名（main.ts、第二关结局、第四关都认它们）；其余都是 2026-12-22 重做时换的新名，
 * 和旧版（卦、卦牌、时牌那一版）的 flag、存值一个也不重。旧档读进来先过一遍 migrateL3。
 */
export const L3_FLAG = {
  start: 'l3_start',
  note: 'l3_slip', // 读过案上的短笺
  gate: 'l3_gate', // 水闸开了
  pots: 'l3_water', // 星壶的水停在红线上
  sync: 'l3_match', // 两处红的都对着针，链子挂着
  finale: 'l3_finale', // 抽出竹签，走到天亮
} as const;

export const L3_SAVE = {
  bars: 'l3_bars', // Bars
  pots: 'l3_jars', // number[3]
  sync: 'l3_wheels', // Sync
} as const;

/** 解开以后各处停成的样子（通关存档、旧档补齐用） */
export const BARS_DONE: Bars = [2, 1, 2, 2];
export const POTS_DONE = [0, 0, 2] as const;
export const SYNC_DONE: Sync = [0, 0, 1];

const ints = (v: unknown, max: readonly number[]): number[] | null =>
  Array.isArray(v) && v.length === max.length && v.every((x, i) => Number.isInteger(x) && x >= 0 && x <= max[i]) ? v.slice() : null;

/** 存值读进来先验一遍：不是这一版的数、或者摆不出来的样子，就从开局摆起 */
export function readBars(v: unknown, done: boolean): Bars {
  const b = ints(v, [2, 2, 2, 2]) as Bars | null;
  if (done) return b && gateOpen(b) && !clashes(b).length ? b : BARS_DONE;
  return b && !gateOpen(b) && !clashes(b).length ? b : BARS_START;
}
export function readPots(v: unknown, done: boolean): number[] {
  const p = ints(v, POT_CAP);
  if (done) return p && potsSolved(p) ? p : POTS_DONE.slice();
  return p && !potsSolved(p) ? p : POT_START.slice();
}
export function readSync(v: unknown, done: boolean): Sync {
  if (done) return SYNC_DONE;
  const s = ints(v, [SYNC_K - 1, SYNC_S - 1, 1]) as Sync | null;
  return s && !syncSolved(s) ? s : SYNC_START;
}

/** 旧版第三关（2026-12-21 以前）的 flag、存值、物品 */
const OLD_KEYS = [
  'got_chaoben', 'l3_diary', 'l3_calendar', 'l3_poem', 'l3_lines', 'l3_gua', 'got_guapai', 'l3_pots', 'l3_sync', 'l3_xiaoxi', 'l3_date',
  'l3_gua_at', 'l3_pots_at', 'l3_sync_at', 'l3_seats', 'l3_date_at',
];
const OLD_ITEMS = ['chaoben', 'guapai'];

/**
 * 旧档落到新关里：旧版解开过的那一处，新版里算解开（开过闸、停过准线、对过时）；
 * 卦牌、时牌、钞本没有对应的，去掉。通了关的旧档三处都算解开，后面的关照旧。没有旧东西就返回 null。
 */
export function migrateL3(flags: Readonly<Record<string, unknown>>, items: readonly string[]): { flags: Record<string, unknown>; items: string[] } | null {
  const done = !!flags.l3_finale;
  const late = done && !(flags[L3_FLAG.gate] && flags[L3_FLAG.pots] && flags[L3_FLAG.sync]);
  if (!late && !OLD_KEYS.some((k) => k in flags) && !items.some((i) => OLD_ITEMS.includes(i))) return null;
  const f: Record<string, unknown> = { ...flags };
  const sync = done || !!flags.l3_sync || !!flags[L3_FLAG.sync];
  const pots = sync || !!flags.l3_pots || !!flags[L3_FLAG.pots];
  const gate = pots || !!flags.l3_gua || !!flags[L3_FLAG.gate];
  for (const k of OLD_KEYS) delete f[k];
  if (gate) f[L3_FLAG.gate] = true;
  if (pots) f[L3_FLAG.pots] = true;
  if (sync) f[L3_FLAG.sync] = true;
  return { flags: f, items: items.filter((i) => !OLD_ITEMS.includes(i)) };
}

type Has = (flag: string) => boolean;

// =====================================================================
//  提示：每一处三档，照眼下的状态说
// =====================================================================

export interface L3Now {
  bars: Bars;
  water: readonly number[];
  wheels: Sync;
}

const NUM = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

export function hintsL3(has: Has, now: L3Now = { bars: BARS_START, water: POT_START, wheels: SYNC_START }): string[] {
  if (has(L3_FLAG.finale)) return [];

  if (!has(L3_FLAG.gate)) {
    const { bars } = now;
    const up = barRange(bars, GATE_BAR).hi;
    const stuck = up < BAR_TOP ? slideBar([bars[0], bars[1], bars[2], up] as unknown as Bars, GATE_BAR, 1).hit : undefined;
    return [
      '最高处有一道水闸，四根杆穿在一起。金头的那根竖杆抬到顶，水就放下来。',
      `两根杆交叉的地方，不能两根都是实心的，得有一根正好把缺口让在那儿。${
        stuck ? `金头的竖杆${up > bars[GATE_BAR] ? '抬一档就会' : '眼下'}被${BAR_NAME[stuck[0]]}顶住：先想办法让这根横杆的缺口对过来。` : '金头的竖杆眼下能一直抬到顶。'
      }`,
      `从眼下起：${gatePath(bars).map(slideText).join('，')}。`,
    ];
  }

  if (!has(L3_FLAG.pots)) {
    const lv = [0, 1, 2].map((i) => `${POT_NAME[i]}壶的水面在${NUM[potLevel(now.water, i)]}`);
    return [
      '龙头不滴水，因为最低的那只壶（星壶）水面不在红线上，红线在二。点一只壶，再点另一只，弯铜管就接在两壶之间。',
      `水从水面高的流向水面低的，流到一样高就停，壶放得高也拦不住。眼下${lv.join('，')}。要让最后一次流进星壶的正好是两格，先在上面两只壶里凑。`,
      `从眼下起，一对一对地接，等水停了再接下一对：${waterPath(now.water).join(' → ')}。`,
    ];
  }

  if (!has(L3_FLAG.sync))
    return [
      '两只轮子上各有一处红的：水轮上一只红斗，门里的画轮上一幅红框的画。让两处红的都停在自己的金针底下。',
      '链子挂着，两只轮子一起走；摘开，只有水轮走。先让画轮到位，再摘开链子单走水轮。都只能往前走，走过了就再绕一圈。',
      `从眼下起：${syncPlan(now.wheels).join('；')}。`,
    ];

  return ['两只轮子都对上了，还有东西别着它。', '看水轮左上方那根横梁。', '横梁上插着一根系红穗的竹签，把它抽出来。'];
}
