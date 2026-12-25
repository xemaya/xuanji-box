/**
 * 第六关《律吕》纯逻辑：没有 three、没有 DOM。场景（level6.ts 和各机关模块）、求解器（tools/solver/mechs.mjs）、
 * 自检（docs/levels/L6/logic.check.mjs）都从这里取数。设计见 docs/levels/L6/DESIGN.md「2026-12-24 修好它」。
 *
 * 一架自己会奏的钟，哑了。热气推叶轮，叶轮带鼓身，鼓身上的金钉拨杆，杆牵绳，绳动槌，槌敲钟，钟响管里飞灰。
 * 五样零件收在它自己身上，一样一样装回去；最后借西窗的日光把炉子点着，它自己奏完一曲。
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
export const TUBE_H: readonly number[] = Array.from({ length: 12 }, (_, i) => 1.8 * (1 - 0.0625 * i));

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
/** 第几口钟（从大到小，左到右）；6 是玉磬 */
export const voiceName = (k: number): string => (k === JADE ? '玉磬' : `第${NTH[k]}口钟`);

/** 每一笔跨过的管数：从一根走到第七根。顺着走七格 = 倒着走五格 */
export const STRIDE = 7;
/** 整颗星的次序：从最高那根起，每次跨同样多，十二根走遍；最后一根回不到第一根 */
export const STAR: readonly number[] = Array.from({ length: 12 }, (_, i) => (i * STRIDE) % 12);
/** 圆案上的一笔：从哪根管脚到哪根管脚 */
export type Stroke = readonly [number, number];
/** 灰星：十一笔（缺最后回到头的那一笔） */
export const STROKES: readonly Stroke[] = STAR.slice(1).map((b, i) => [STAR[i], b] as const);

// =====================================================================
//  一、鼓身、金钉、拨杆。角度一律用度
// =====================================================================

/** 七行钉、七根杆：0–5 是六口钟（从大到小），6 是玉磬 */
export const ROWS = 7;
export const JADE = 6;
/** 缺槌的那口钟 */
export const MUTE = 2;
/** 第 k 根拨杆压着鼓身的哪个方位：正北（背面）为 0，往东（左手边）为正。照着各口钟的位置排，绳才拉得直 */
export const LEVER: readonly number[] = [84, 60, 33, 13.5, -3.6, -20, -78];
/** 一拍转过几度；一圈三十二拍 */
export const BEAT = 11.25;
export const BEATS = 32;
/** 开局的角度离头一颗钉还有这么远，叫鼓身停在开局的时候没有一颗钉顶着杆 */
const LEAD = 0.9;
/** 钉子离杆还有几度就开始把它往上抬 */
export const LIFT_W = 4.6;
/** 绳没理顺的杆抬不动：钉子抬到这一成就顶死了 */
const JAM_AT = 0.38;
/** 叶轮歪着的时候，鼓身两边各推得动这么一点 */
export const SCRAPE = 3.4;

/** 它自己奏的那一曲：[第几拍, 第几行]。前半句绕着四口大钟走，到玉磬；后半句六口钟从大到小各一下 */
export const TUNE: readonly (readonly [number, number])[] = [
  [0, 0], [2, 2], [3, 3], [4, 2], [6, 1],
  [8, 2], [9, 3], [11, 6], [11, 0],
  [14, 3], [15, 2], [16, 1],
  [18, 0], [20, 1], [22, 2], [24, 3], [26, 4], [28, 5],
];
/** 从这一拍起，一声带起两管，灰连成星 */
export const STAR_BEAT = 18;

const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
/** 第 s 拍那颗钉碰到杆的时候，鼓身转了多少 */
export const beatAngle = (s: number) => (s + LEAD) * BEAT;

export interface Pin {
  row: number;
  beat: number;
  /** 钉在鼓身上的方位（鼓身自己的坐标，正北为 0） */
  at: number;
}
/** 鼓身转 θ 度，本来在 at 的点到了 at + θ */
export const PINS: readonly Pin[] = TUNE.map(([beat, row]) => ({ row, beat, at: wrap(LEVER[row] - beatAngle(beat)) }));
/** 缺的那一颗：玉磬那一行只有它 */
export const HOLE: Pin = PINS.find((p) => p.row === JADE)!;
/** 小门开在没有钉的一块上（开局朝着北墙，看不见） */
export const DOOR_AT = 34;
export const DOOR_HALF = 13;

/** 钉子离自己那根杆还差几度：负的是还没到，正的是过去了 */
export const pinOff = (p: Pin, turn: number): number => wrap(p.at + turn - LEVER[p.row]);
/** 一颗钉把杆抬起几成（0 … 1） */
export const liftOf = (off: number): number => Math.max(0, 1 - Math.abs(off) / LIFT_W);
/** 鼓身上的某个方位现在离正对玩家（正南）差几度 */
export const facing = (at: number, turn: number): number => wrap(at + turn - 180);
/** 够不够得着：转到了朝着人的这一边 */
export const REACH = 48;
export const atFront = (at: number, turn: number): boolean => Math.abs(facing(at, turn)) <= REACH;

// =====================================================================
//  二、理绳：杆尾七只小钩，各挂一根绳
// =====================================================================

/** hooks[k] = 第 k 根杆的钩上挂着通到哪口钟的绳。挂对了就是 hooks[k] === k */
export type Hooks = readonly number[];
/** 开局四根挂错了，绕成一圈：最少对调三次 */
export const HOOKS_START: Hooks = [0, 3, 1, 5, 4, 2, 6];
export const HOOKS_DONE: Hooks = [0, 1, 2, 3, 4, 5, 6];
export const straight = (h: Hooks): boolean => h.every((c, k) => c === k);
export const crossed = (h: Hooks): number[] => h.flatMap((c, k) => (c === k ? [] : [k]));
/** 把 a 钩上的绳挂到 b 钩上，b 上那根换过来。已经直了的绳绷紧着，不再动；动不了返回 null */
export function swapHooks(h: Hooks, a: number, b: number): Hooks | null {
  if (a === b || h[a] === a || h[b] === b) return null;
  const t = h.slice();
  [t[a], t[b]] = [t[b], t[a]];
  return t;
}
/** 从眼下起一次一次怎么对调：每次都把一根理直 */
export function hooksPath(h: Hooks): { cord: number; from: number; to: number }[] {
  const out: { cord: number; from: number; to: number }[] = [];
  let t = h.slice();
  for (let k = 0; k < t.length; k++)
    while (t[k] !== k) {
      const from = t.indexOf(k);
      out.push({ cord: k, from, to: k });
      t = swapHooks(t, from, k) as number[];
    }
  return out;
}

/** 绳没理顺时鼓身推得到哪儿：两头各停在头一颗顶住错杆的钉上。都直了就没有边 */
export function freeRange(h: Hooks): { lo: number; hi: number; loRow: number; hiRow: number } {
  const out = { lo: -Infinity, hi: Infinity, loRow: -1, hiRow: -1 };
  // 抬到 JAM_AT 的时候钉子还差几度
  const j = LIFT_W * (1 - JAM_AT);
  for (const p of PINS) {
    if (h[p.row] === p.row) continue;
    const d = -pinOff(p, 0); // 往前转多少度正好碰上
    const fwd = (d + 360) % 360;
    if (fwd - j < out.hi) [out.hi, out.hiRow] = [fwd - j, p.row];
    if (fwd - 360 + j > out.lo) [out.lo, out.loRow] = [fwd - 360 + j, p.row];
  }
  return out;
}

// =====================================================================
//  三、零件、存档
// =====================================================================

/** 五样零件，也是物品栏里的名字：铜叶、玉磬、金钉、木槌、凹铜镜 */
export const PARTS = ['ye6', 'qing6', 'ding6', 'chui6', 'sui6'] as const;
export type Part = (typeof PARTS)[number];
export const got = (p: Part) => `got_${p}`;
export const fixed = (p: Part) => `l6_on_${p}`;
/** 空位的说法 */
export const GAP_NAME: Record<Part, string> = {
  ye6: '叶轮少一片铜叶',
  qing6: '架尾空着一只钩',
  ding6: '鼓身上空着一个方眼',
  chui6: '第三口钟前没有槌',
  sui6: '炉边的小铜架空着',
};

/** l6_start、l6_finale 沿用旧名（main.ts、第五关、第七关都认）；其余是「修好它」这一版的新名 */
export const L6_FLAG = {
  start: 'l6_start',
  cloth: 'l6_cloth', // 钟肚里的红布拽出来了
  hornL: 'l6_horn_l', // 兽的两只角扳开了（近处那只、靠墙那只）
  hornR: 'l6_horn_r',
  door: 'l6_door', // 鼓身的小门拉开了
  fire: 'l6_fire', // 炉子点着了（结局从这里起；演到一半关了页面，从头再演）
  star: 'l6_star', // 一曲奏完，灰星连成了，等人动案心的铜钮（在这儿关了页面，回来星还亮着）
  loose: 'l6_loose', // 缺的那一笔描过了，或者先点过铜钮：案心的铜钮松开，往上顶着一点
  finale: 'l6_finale', // 结局演完
} as const;

export const L6_SAVE = {
  hooks: 'l6_hooks', // Hooks
  turn: 'l6_turn', // 鼓身转到几度（-180 … 180）
  rang: 'l6_rang', // 鼓身拨响过哪几口（七位）
  stand: 'l6_stand', // 小铜架推到几成（0 … 1）
} as const;

/** 不进这一关的物品栏，只拿到眼前看 */
export const L6_ITEM = { huangzhong: 'huangzhong' } as const;
export const ALL_RANG = (1 << ROWS) - 1;
export const rangCount = (m: number): number => Array.from({ length: ROWS }, (_, k) => (m >> k) & 1).reduce((a, b) => a + b, 0);

/** 小铜架推到这一成，光正好缩成一点（开局在 0） */
export const FOCUS = 0.62;
export const FOCUS_TOL = 0.07;
/** 差得不到这么多，火绒先冒起烟来：越近烟越浓 */
export const SMOKE_TOL = 0.24;
/** 光斑多大：0 是一点 */
export const blurAt = (s: number): number => Math.min(1, Math.abs(s - FOCUS) / FOCUS);
/** 炉口上那片光画多大（半径，场景单位）。字幕和画面都照它 */
export const spotAt = (s: number): number => 0.05 + 0.56 * blurAt(s);
/** 差到这么多以内，光斑看着就是一个亮点 */
const DOT_TOL = 0.15;
/** 从远到近：一大片、一小片、快成一点、一点；推过了头：刚过、又散开 */
export const FOCUS_STEPS = ['far', 'mid', 'near', 'dot', 'past', 'over'] as const;
export type FocusStep = (typeof FOCUS_STEPS)[number];
export const focusStep = (s: number): FocusStep => {
  const off = Math.abs(s - FOCUS);
  if (off <= FOCUS_TOL) return 'dot';
  if (s > FOCUS) return off < DOT_TOL ? 'past' : 'over';
  return off < DOT_TOL ? 'near' : blurAt(s) < 0.6 ? 'mid' : 'far';
};
/** 每一段说的都是画面上这会儿的样子，不说「比刚才」：往哪边拉到这儿都对 */
export const FOCUS_SAY: Readonly<Record<FocusStep, string>> = {
  far: '光落在炉口上，一大片，淡淡的。',
  mid: '光斑有巴掌大，边上还是虚的。',
  near: '光缩成一个亮点，差一点点。火绒冒了几缕烟，还着不起来。',
  dot: '光缩成了一个白点。',
  past: '过了一点点，亮点又化开了一圈。',
  over: '过了头，光又散开了。',
};

/** 通关以后这一关的全部记录 */
export const L6_ALL: Readonly<Record<string, unknown>> = {
  ...Object.fromEntries(Object.values(L6_FLAG).map((f) => [f, true])),
  ...Object.fromEntries(PARTS.flatMap((p) => [[got(p), true], [fixed(p), true]])),
  [L6_SAVE.hooks]: [...HOOKS_DONE],
  [L6_SAVE.turn]: 0,
  [L6_SAVE.rang]: ALL_RANG,
  [L6_SAVE.stand]: FOCUS,
};

/** 存值读进来先验一遍：不是这一版的数、或者摆不出来的样子，就从开局摆起 */
export function readHooks(v: unknown): Hooks {
  const ok = Array.isArray(v) && v.length === ROWS && [...v].sort((a, b) => a - b).every((x, i) => x === i);
  // 开局就直着的三根一直是直的
  return ok && HOOKS_START.every((c, k) => c !== k || (v as number[])[k] === k) ? (v as number[]).slice() : HOOKS_START.slice();
}
export function readTurn(v: unknown, wheel: boolean, h: Hooks): number {
  if (!wheel || typeof v !== 'number' || !Number.isFinite(v)) return 0;
  const { lo, hi } = freeRange(h);
  return Math.min(hi, Math.max(lo, wrap(v)));
}
export const readRang = (v: unknown): number => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= ALL_RANG ? (v as number) : 0);
export const readStand = (v: unknown): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : 0);

/** 以前几版第六关的 flag、存值、物品 */
const OLD_KEYS = ['l6_side', 'l6_shu', 'l6_qing_got', 'l6_qing', 'l6_sheng', 'l6_heard', 'l6_tune', 'l6_slip', 'l6_back', 'l6_sides', 'l6_phrase', 'l6_lid', 'l6_note'];
const OLD_ITEMS = ['qing'];

/**
 * 旧档落到新关里：旧版的机关这一版都没有了。通了关的算通关，补齐全部记录，后面的关照旧；
 * 做到一半的从这一关开头做起。没有旧东西就返回 null。
 */
export function migrateL6(flags: Readonly<Record<string, unknown>>, items: readonly string[]): { flags: Record<string, unknown>; items: string[] } | null {
  const done = !!flags[L6_FLAG.finale];
  const late = done && Object.keys(L6_ALL).some((k) => !(k in flags));
  if (!late && !OLD_KEYS.some((k) => k in flags) && !items.some((i) => OLD_ITEMS.includes(i))) return null;
  const f: Record<string, unknown> = { ...flags };
  for (const k of OLD_KEYS) delete f[k];
  if (done) Object.assign(f, L6_ALL);
  return { flags: f, items: items.filter((i) => !OLD_ITEMS.includes(i) && !(done && (PARTS as readonly string[]).includes(i))) };
}

type Has = (flag: string) => boolean;

export const missing = (has: Has): Part[] => PARTS.filter((p) => !has(fixed(p)));

/** 第 k 行的钉转过去，槌落不落得下来：要有钉、有槌（磬），绳要直 */
export const sounds = (has: Has, h: Hooks, k: number): boolean =>
  has(fixed('ye6')) && h[k] === k && (k !== MUTE || has(fixed('chui6'))) && (k !== JADE || (has(fixed('qing6')) && has(fixed('ding6'))));

/** 眼下转鼓身拨得响哪几口 */
export function reachable(has: Has, h: Hooks): number[] {
  const { lo, hi } = freeRange(h);
  const free = hi === Infinity;
  return Array.from({ length: ROWS }, (_, k) => k).filter(
    (k) => sounds(has, h, k) && PINS.some((p) => p.row === k && (free || [-pinOff(p, 0), 360 - pinOff(p, 0), -360 - pinOff(p, 0)].some((d) => d > lo && d < hi))),
  );
}
/** 小门转不转得到前面来 */
export const doorCan = (has: Has, h: Hooks): boolean => has(fixed('ye6')) && straight(h);

// =====================================================================
//  眼下能动手的地方，和每一处的三档提示
// =====================================================================

export interface L6Now {
  hooks: Hooks;
  turn: number;
  rang: number;
  stand: number;
}

export interface Task {
  id: string;
  /** 在哪个机位做。提示先说正看着的地方 */
  at: string[];
  hint: [string, string, string];
}

/** 把鼓身上某一处转到面前，往哪边推近 */
const wayTo = (at: number, turn: number): string => {
  const d = -facing(at, turn);
  return `按住鼓身往${d > 0 ? '右' : '左'}推${Math.abs(d) > 100 ? '小半圈' : '一截'}`;
};
const list = (ks: number[]): string => ks.map(voiceName).join('、');

export function openTasks(has: Has, now: L6Now): Task[] {
  const out: Task[] = [];
  const add = (id: string, at: string[], ...hint: [string, string, string]) => out.push({ id, at, hint });
  if (!has(L6_FLAG.start) || has(L6_FLAG.finale)) return out;
  if (has(L6_FLAG.fire)) {
    if (has(L6_FLAG.star) && !has(L6_FLAG.loose)) add('trace', ['star6', 'an6'], '灰连成了一颗星，还缺着一笔。', '缺口两头各是一根铜管。灰一次次从这头往那头探，走到一半就散。', '按住缺口一头的管脚，往对面那根管描过去。');
    else if (has(L6_FLAG.star)) add('lift', ['star6', 'an6'], '缺的那一笔接不上。案心倒有了动静。', '案心那颗铜钮松开了，往上顶着一点。', '点案心的铜钮，或者按住它往上提。');
    return out;
  }
  const on = (p: Part) => has(fixed(p));
  const have = (p: Part) => has(got(p)) && !on(p);

  // ---- 哑钟、铜叶、叶轮
  if (!has(L6_FLAG.cloth))
    add('cloth', ['kou6'], '最左边那口大钟，敲起来是闷的。', '钟口底下垂着一角红布：肚里塞着东西。', '凑近最大的那口钟，拽住钟口的红布往下拉。');
  else if (!has(got('ye6'))) add('take-ye', ['kou6'], '红布里裹着东西。', '一片铜叶落在大钟底下的石台上。', '点红布上的铜叶，拿起来。');
  if (have('ye6')) add('fix-ye', ['lu6'], '鼓身底下那只叶轮歪着，擦着炉沿。', '叶轮一圈铜叶少了一片，豁口朝外。', '选中铜叶，点叶轮的豁口。');

  // ---- 兽头、玉磬、金钉
  if (!has(L6_FLAG.hornL) || !has(L6_FLAG.hornR)) {
    const one = has(L6_FLAG.hornL) || has(L6_FLAG.hornR);
    add('horns', ['shou6'],
      one ? '兽嘴松了一点，还咬着。' : '架子右头那只兽，嘴里咬着一块玉。',
      '硬抽抽不出来，得叫它松口。它头上那两只角，根上都有铜轴。',
      one ? '把另一只角也往外扳开。' : '两只角都往外扳开，下巴就落下来。',
    );
  } else if (!has(got('qing6'))) add('take-qing', ['shou6'], '兽嘴张开了。', '玉磬搁在它的下巴上。', '点兽嘴里的玉磬，拿出来。');
  if (have('qing6')) add('fix-qing', ['gou6'], '架子右边有一只空钩。', '玉磬弯角上那个孔，正好套在钩上。', '选中玉磬，点架子右边的空钩。');
  if (on('qing6') && !has(got('ding6')))
    add('take-ding', ['an6'], '玉磬一响，有一根管的灰全冲了出来。', '从最高的那根往矮数，第八根。管口露着一点金。', '点第八根管口的金钉，抽出来。');
  if (have('ding6'))
    add('fix-ding', ['gu6'], '鼓身上每一行都有钉，最底下那行只有一个空方眼。', '金钉的脚是方的，正好插进那个方眼。',
      atFront(HOLE.at, now.turn) ? '选中金钉，点鼓身最底下那行的方眼。' : `${wayTo(HOLE.at, now.turn)}，把方眼转到面前，再选中金钉点它。`,
    );

  // ---- 理绳
  if (!straight(now.hooks)) {
    const path = hooksPath(now.hooks);
    const p = path[0];
    add('cords', ['sheng6'], '杆和槌之间的红绳，有几根互相绞着。', '每根杆该牵着它正后头那口钟的槌。绳头挂在杆尾的小钩上，能挪。',
      `把${voiceName(p.cord)}的绳头，从第${NTH[p.from]}根杆挪到第${NTH[p.to]}根杆的钩上。${path.length > 1 ? `一共还差 ${path.length} 次。` : ''}`,
    );
  }

  // ---- 小门、木槌
  if (doorCan(has, now.hooks) && !has(L6_FLAG.door))
    add('door', ['gu6'], '鼓身转得动了。背面还没有看过。', '背面有一扇小门，转到面前来就拉得开。', atFront(DOOR_AT, now.turn) ? '小门就在面前：拉门上的铜环。' : `${wayTo(DOOR_AT, now.turn)}，小门就到了面前，拉它的铜环。`);
  if (has(L6_FLAG.door) && !has(got('chui6')))
    add('take-chui', ['gu6'], '鼓身的小门里有东西。', '里头搁着一支木槌。', atFront(DOOR_AT, now.turn) ? '点小门里的木槌，拿出来。' : `${wayTo(DOOR_AT, now.turn)}，小门回到面前，再点里头的木槌。`);
  if (have('chui6')) add('fix-chui', ['sheng6'], '六口钟前头，有一口没有槌。', '第三口钟前只剩一截绳和一个空的铜套。', '选中木槌，点第三口钟前头的铜套。');

  // ---- 转满七声
  const can = reachable(has, now.hooks).filter((k) => !((now.rang >> k) & 1));
  if (can.length) {
    const left = Array.from({ length: ROWS }, (_, k) => k).filter((k) => !((now.rang >> k) & 1));
    add('ring', ['gu6', 'an6'], '鼓身每拨响一口钟，案心的铜钮就升一截。', `还没有被它拨响过的：${list(left)}。`, '按住鼓身，一直往一边推，叫钉子从每根杆底下过一遍。');
  }
  if (now.rang === ALL_RANG && !has(got('sui6'))) add('take-sui', ['an6'], '案心的铜钮升到了顶。', '铜钮底下托着一面小铜镜。', '点案心升起来的那面小铜镜，拿下来。');

  // ---- 炉子
  if (have('sui6')) add('fix-sui', ['lu6'], '炉子左前方有一只小铜架，圆圈空着。', '凹面的铜镜对着日头，能把光聚成一点。', '选中凹铜镜，点小铜架上的空圈。');
  if (on('sui6')) add('fire', ['lu6'], '日光落在铜镜上，折进炉口，是一大片淡光。', '小铜架坐在一条槽里，推得动。近一点、远一点，光斑的大小不一样。', '按住小铜架，慢慢往炉口推，推到光缩成一个白点。');
  return out;
}

/** 提示：正看着的地方有事做，先说那一处；没有，就说眼下最前头的一件 */
export function hintsL6(has: Has, now: L6Now, view = ''): string[] {
  const tasks = openTasks(has, now);
  const t = tasks.find((o) => o.at.includes(view)) ?? tasks[0];
  return t ? [...t.hint] : [];
}
