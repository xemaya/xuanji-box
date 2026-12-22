/**
 * 第三关《天枢》纯逻辑：没有 three、没有 DOM，场景（level3.ts 和各机关模块）、求解器（tools/solver/mechs.mjs）、
 * 自检（docs/levels/L3/logic.check.mjs）都从这里取数。设计见 docs/levels/L3/DESIGN.md「2026-12-22 修好它」。
 *
 * 一架拆停了的水钟，六样零件收在它自己身上。三处要动脑的：
 *   一、侧门：四根闩互相别着，交叉的地方必须有一根正好是缺口；
 *   二、三只壶：一根弯管搬两处，让最低的壶涨满，把链扣浮上来；
 *   三、两只轮子：手推水轮，把要的那一处转到够得着的地方。
 */

// =====================================================================
//  一、木阁侧门：互相别着的四根闩
// =====================================================================

/** 每根闩停在哪一档：[上横闩, 下横闩, 左竖闩, 右竖闩（金头，脚插在门槛里）]。0 = 开局，2 = 推到底 / 抬到顶 */
export type Bars = readonly [number, number, number, number];
export const BAR_TOP = 2;
/** 金头的那根：它到顶，脚就离了门槛，门推得开 */
export const GATE_BAR = 3;
export const BARS_START: Bars = [0, 0, 0, 0];

/** 缺口：CUT_H[横][竖] 是横闩停在 0、1、2 档时，交叉处是不是缺口（1 = 缺口）；CUT_V[竖][横] 同理 */
const CUT_H = [
  ['110', '001'],
  ['001', '110'],
] as const;
const CUT_V = [
  ['011', '101'],
  ['110', '101'],
] as const;

/** 杆 bar 停在 at 档时，和对面第 cross 根（0 / 1）交叉的地方是不是缺口。场景照它在闩身上开口 */
export function cutAt(bar: number, cross: number, at: number): boolean {
  return (bar < 2 ? CUT_H[bar][cross] : CUT_V[bar - 2][cross])[at] === '1';
}

/** 交叉点：[横闩 0/1, 竖闩 0/1] */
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

/** 一根闩挪一档：过得去给 to；顶住了给 hit（在哪个交叉点）；到头了两样都没有 */
export function slideBar(b: Bars, bar: number, dir: 1 | -1): { to?: Bars; hit?: Cross } {
  const at = b[bar] + dir;
  if (at < 0 || at > BAR_TOP) return {};
  const t = b.slice();
  t[bar] = at;
  const hit = clashes(t)[0];
  return hit ? { hit } : { to: t as unknown as Bars };
}

/** 从眼下起，这根闩往两头各能滑到哪一档（中间不能有顶住的地方） */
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

/** 从眼下起最少几下能开门（一下 = 一根闩滑一次，可以连过两档）：[哪根, 滑到哪一档] */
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

export const BAR_NAME = ['上面那根横闩', '下面那根横闩', '左边那根竖闩', '金头的竖闩'] as const;
const BAR_AT = [
  ['拉到头', '停在中间一档', '推到底'],
  ['放到底', '停在中间一档', '抬到顶'],
] as const;
/** 「下面那根横闩推到底」 */
export function slideText([bar, at]: readonly [number, number]): string {
  return BAR_NAME[bar] + BAR_AT[bar < 2 ? 0 : 1][at];
}

// =====================================================================
//  二、三只壶：一根弯铜管，搬两处
// =====================================================================

/** 三壶壶底的高（格），高、中、低三级阶台 */
export const POT_BASE = [6, 3, 0] as const;
/** 三壶容量（格） */
export const POT_CAP = [5, 5, 4] as const;
/** 开局：只有最高的那只有水。低壶底下的木浮子上坐着铜链扣 */
export const POT_START = [5, 0, 0] as const;
export const POT_NAME = ['高壶', '中壶', '低壶'] as const;
/** 弯管搭在哪两只壶之间：0 = 高壶到中壶，1 = 中壶到低壶；-1 = 还没装 */
export type Site = -1 | 0 | 1;

/** 水面高（壶底 + 水量），三壶同一把尺 */
export function potLevel(s: readonly number[], i: number): number {
  return POT_BASE[i] + s[i];
}

/** 弯管搭在第 site 处：水从水面高的流向低的，两边一样平、源壶空了、或那边满了就停。流不动返回 null */
export function siphon(s: readonly number[], site: 0 | 1): number[] | null {
  const t = s.slice();
  let [a, b] = [site as number, site + 1];
  if (potLevel(t, a) < potLevel(t, b)) [a, b] = [b, a];
  const q = Math.min(t[a], POT_CAP[b] - t[b], (potLevel(t, a) - potLevel(t, b)) / 2);
  if (q < 0.01) return null;
  t[a] -= q;
  t[b] += q;
  return t;
}

/** 低壶满了：浮子到了盖口，链扣够得着 */
export function floatUp(s: readonly number[]): boolean {
  return s[2] === POT_CAP[2];
}

/** 从眼下起，弯管依次搭哪几处，低壶才满（空数组 = 已经满了，null = 满不了） */
export function pipePath(start: readonly number[], at: Site): (0 | 1)[] | null {
  const todo: [readonly number[], Site, (0 | 1)[]][] = [[start, at, []]];
  const seen = new Set<string>();
  for (const [s, now, path] of todo) {
    if (floatUp(s)) return path;
    const key = `${s.join()}@${now}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const site of [0, 1] as const) if (site !== now) todo.push([siphon(s, site) ?? s, site, [...path, site]]);
  }
  return null;
}

// =====================================================================
//  三、水轮和画轮
// =====================================================================

/** 水轮一圈 36 只斗，画轮一圈 12 幅画。链子接上以后，水轮走一斗，画轮走一幅 */
export const WHEEL_N = 36;
export const PICS = 12;
/** 日出那一幅：第几幅（0 = 满月当头，往后一幅一个时辰）。它掉了，画轮上那儿是个窟窿 */
export const DAWN = 3;
/** 画轮走到第几幅对着针时，窟窿正在最底下：掉下来的画片就躺在那儿后头 */
export const HOLE_LOW = (DAWN + PICS / 2) % PICS;

/** [水轮走到第几斗, 画轮第几幅对着针] */
export type Turn = readonly [number, number];
/** 开局：缺斗的那个口子在顶上偏右一格，正好卡着天关的铜脚；画轮停在满月当头 */
export const TURN_START: Turn = [1, 0];
/** 龙头绑在轮子肚里，开局在最底下；转过半圈到最顶上 */
export const HEAD_TOP = TURN_START[0] + WHEEL_N / 2;

export const mod = (a: number, n: number) => ((a % n) + n) % n;

/** 手推水轮走 d 斗（正数顺着水流的方向）；chained = 链子接上了 */
export function turnBy(t: Turn, d: number, chained: boolean): Turn {
  return [mod(t[0] + d, WHEEL_N), chained ? mod(t[1] + d, PICS) : t[1]];
}

/** 龙头离最顶上还差几斗（带正负，往近的那头算） */
export function headOff(t: Turn): number {
  return mod(HEAD_TOP - t[0] + WHEEL_N / 2, WHEEL_N) - WHEEL_N / 2;
}
/** 转到轮架以上，手才伸得进去 */
export const HEAD_REACH = 5;
export function headUp(t: Turn): boolean {
  return Math.abs(headOff(t)) <= HEAD_REACH;
}
/** 窟窿正对着掉在后头的画片 */
export function holeLow(t: Turn): boolean {
  return t[1] === HOLE_LOW;
}
/** 日出那一幅正在金针底下 */
export function dawnUp(t: Turn): boolean {
  return t[1] === DAWN;
}

// =====================================================================
//  零件、存档
// =====================================================================

/** 六样零件，也是物品栏里的名字：弯铜管、红水斗、铜链扣、铜龙头、日出画片、闸柄 */
export const PARTS = ['guan3', 'dou3', 'kou3', 'long3', 'pian3', 'bing3'] as const;
export type Part = (typeof PARTS)[number];
export const got = (p: Part) => `got_${p}`;
export const fixed = (p: Part) => `l3_on_${p}`;

/** 还没装上的，空位在哪（竹签抽早了、短笺读完以后只说这个，不说零件在哪） */
export const GAP_NAME: Record<Part, string> = {
  guan3: '三只壶之间少一根弯管',
  dou3: '水轮少一只斗',
  kou3: '链子断着',
  long3: '水管还没有龙头',
  pian3: '画轮上少一幅画',
  bing3: '水箱的闸还没有柄',
};

/** l3_start、l3_finale、l3_slip 沿用旧名（main.ts、第二关结局、第四关都认前两个）；其余是「修好它」这一版的新名 */
export const L3_FLAG = {
  start: 'l3_start',
  note: 'l3_slip', // 读过案上的短笺
  tug: 'l3_tug', // 拉过抽屉，听见右侧面那根栓跳了一下
  cover: 'l3_cover', // 右侧面的挡板推开了
  peg: 'l3_peg', // 木栓抽掉了
  drawer: 'l3_drawer', // 抽屉拉开了
  door: 'l3_door', // 木阁侧门开了
  man: 'l3_man', // 木人转过身来了
  sluice: 'l3_sluice', // 闸摇开了，壶里蓄满了水
  finale: 'l3_finale', // 抽掉竹签，走到天亮
} as const;

export const L3_SAVE = {
  bars: 'l3_bolts', // Bars：侧门上的四根闩
  pots: 'l3_pots3', // number[3]
  site: 'l3_pipe', // Site
  turn: 'l3_turn', // Turn
} as const;

/** 解开以后各处停成的样子（通关存档、旧档补齐用） */
export const BARS_DONE: Bars = [2, 1, 2, 2];
export const POTS_DONE = [0, 5, 4] as const;
export const TURN_DONE: Turn = [DAWN, DAWN];
/** 通关以后这一关的全部记录 */
export const L3_ALL: Readonly<Record<string, unknown>> = {
  ...Object.fromEntries(Object.values(L3_FLAG).map((f) => [f, true])),
  ...Object.fromEntries(PARTS.flatMap((p) => [[got(p), true], [fixed(p), true]])),
  [L3_SAVE.bars]: [...BARS_DONE],
  [L3_SAVE.pots]: [...POTS_DONE],
  [L3_SAVE.site]: 1,
  [L3_SAVE.turn]: [...TURN_DONE],
};

const ints = (v: unknown, max: readonly number[]): number[] | null =>
  Array.isArray(v) && v.length === max.length && v.every((x, i) => Number.isInteger(x) && x >= 0 && x <= max[i]) ? v.slice() : null;

/** 存值读进来先验一遍：不是这一版的数、或者摆不出来的样子，就从开局摆起 */
export function readBars(v: unknown, done: boolean): Bars {
  const b = ints(v, [2, 2, 2, 2]) as Bars | null;
  if (done) return b && gateOpen(b) && !clashes(b).length ? b : BARS_DONE;
  return b && !gateOpen(b) && !clashes(b).length ? b : BARS_START;
}
export function readPots(v: unknown): number[] {
  // 一路上的水量都是半格的整数倍
  const p = Array.isArray(v) && v.length === 3 && v.every((x, i) => Number.isInteger(x * 2) && x >= 0 && x <= POT_CAP[i]) ? (v.slice() as number[]) : null;
  // 链扣还没拿到时，这么多水得灌得满低壶，不然就是坏档
  return p && pipePath(p, -1) ? p : POT_START.slice();
}
export function readTurn(v: unknown): Turn {
  return (ints(v, [WHEEL_N - 1, PICS - 1]) as Turn | null) ?? TURN_START;
}

/** 以前几版第三关的 flag、存值、物品（卦牌那一版、闸杆三壶对时那一版） */
const OLD_KEYS = [
  'got_chaoben', 'l3_diary', 'l3_calendar', 'l3_poem', 'l3_lines', 'l3_gua', 'got_guapai', 'l3_pots', 'l3_sync', 'l3_xiaoxi', 'l3_date',
  'l3_gua_at', 'l3_pots_at', 'l3_sync_at', 'l3_seats', 'l3_date_at',
  'l3_gate', 'l3_water', 'l3_match', 'l3_bars', 'l3_jars', 'l3_wheels',
];
const OLD_ITEMS = ['chaoben', 'guapai'];

/**
 * 旧档落到新关里：旧版的机关这一版都没有了。通了关的算通关，补齐全部记录，后面的关照旧；
 * 做到一半的从这一关开头做起（短笺读没读过留着）。没有旧东西就返回 null。
 */
export function migrateL3(flags: Readonly<Record<string, unknown>>, items: readonly string[]): { flags: Record<string, unknown>; items: string[] } | null {
  const done = !!flags[L3_FLAG.finale];
  const late = done && Object.keys(L3_ALL).some((k) => !(k in flags));
  if (!late && !OLD_KEYS.some((k) => k in flags) && !items.some((i) => OLD_ITEMS.includes(i))) return null;
  const f: Record<string, unknown> = { ...flags };
  for (const k of OLD_KEYS) delete f[k];
  if (done) Object.assign(f, L3_ALL);
  return { flags: f, items: items.filter((i) => !OLD_ITEMS.includes(i) && !(done && (PARTS as readonly string[]).includes(i))) };
}

type Has = (flag: string) => boolean;

/** 还没装上的零件 */
export function missing(has: Has): Part[] {
  return PARTS.filter((p) => !has(fixed(p)));
}

// =====================================================================
//  眼下能动手的地方，和每一处的三档提示
// =====================================================================

export interface L3Now {
  bars: Bars;
  water: readonly number[];
  site: Site;
  turn: Turn;
}

export interface Task {
  id: string;
  /** 在哪个机位做。空物件的提示按玩家正看着的地方给 */
  at: string[];
  hint: [string, string, string];
}

const SITE_NAME = ['高壶和中壶之间', '中壶和低壶之间'];
const way = (n: number) => `${n > 0 ? '顺着' : '逆着'}钟表的方向`;

/** 眼下做得了的事，照顺手的次序排。logic.check 拿它数「任何时候至少两处能动手」 */
export function openTasks(has: Has, now: L3Now): Task[] {
  const out: Task[] = [];
  const add = (id: string, at: string[], ...hint: [string, string, string]) => out.push({ id, at, hint });
  if (!has(L3_FLAG.start) || has(L3_FLAG.finale)) return out;
  const on = (p: Part) => has(fixed(p));
  const have = (p: Part) => has(got(p)) && !on(p);

  // ---- 收在机器外头的两处
  if (!has(L3_FLAG.drawer))
    add('drawer', ['chou', 'ce'],
      '座子正面有一只长抽屉，拉一下只动一丝。有东西别着它。',
      '拉抽屉的时候，座子的右侧面有个东西跟着跳。转到右侧去看。',
      has(L3_FLAG.peg) ? '木栓抽掉了，回到正面拉开抽屉。' : has(L3_FLAG.cover) ? '抽掉挡板后头的木栓，再回正面拉开抽屉。' : '座子右侧面：把铜挡板往后推，抽掉里头的木栓，再回正面拉开抽屉。',
    );
  if (!has(L3_FLAG.door)) {
    const { bars } = now;
    const up = barRange(bars, GATE_BAR).hi;
    const stuck = up < BAR_TOP ? slideBar([bars[0], bars[1], bars[2], up] as unknown as Bars, GATE_BAR, 1).hit : undefined;
    add('door', ['men'],
      '木阁左侧有扇小门，四根闩穿在一起。金头的那根抬到顶，门就开。',
      `两根闩交叉的地方，不能两根都是实心的，得有一根正好把缺口让在那儿。${
        stuck ? `金头的闩${up > bars[GATE_BAR] ? '抬一档就会' : '眼下'}被${BAR_NAME[stuck[0]]}顶住：先想办法让这根的缺口对过来。` : '金头的闩眼下能一直抬到顶。'
      }`,
      `从眼下起：${gatePath(bars).map(slideText).join('，')}。`,
    );
  } else if (!has(got('dou3'))) add('take-dou', ['men'], '侧门开了，里头有东西。', '红水斗在侧门里的搁板上。', '点侧门里的红水斗，拿起来。');
  if (has(L3_FLAG.drawer) && !has(got('guan3'))) add('take-guan', ['chou'], '抽屉开了，里头有东西。', '弯铜管躺在抽屉里。', '点抽屉里的弯铜管，拿起来。');

  // ---- 装回去
  if (have('guan3'))
    add('fix-guan', ['pots'], '三只壶的壶沿上有几处空着的铜鞍，原先搭着什么。', '弯铜管就搭在两只壶之间。水在最高的那只壶里。', '选中弯铜管，点高壶和中壶之间。');
  if (on('guan3') && !has(got('kou3'))) {
    const path = pipePath(now.water, now.site) ?? [];
    add('float', ['pots'],
      path.length ? (now.water[now.site] + now.water[now.site + 1] < 0.01 ? '弯管搭着的这两只壶里没有水。弯管提得起来，能换地方。' : '最低那只壶底下，木浮子上坐着个东西。壶口太小，手伸不进去，得让它自己上来。') : '浮子浮到壶口了。',
      path.length ? '水全从最高那只壶里来。弯管只有一根，每次只够相邻的两只壶：先接上头，再接下头，来回搬。' : '链扣就在低壶的壶口上。',
      path.length ? `从眼下起，弯管依次搭：${path.map((s) => SITE_NAME[s]).join('，')}。` : '点低壶壶口的铜链扣，拿起来。',
    );
  }
  if (have('dou3'))
    add('fix-dou', ['esc'], '水轮推不动：轮圈上少一只斗，横梁的铜脚掉进了那个口子。', '红水斗正好补上轮圈的口子。', '选中红水斗，点水轮顶上那个缺口。');
  if (on('dou3') && !has(got('long3'))) {
    const off = headOff(now.turn);
    add('head', ['esc'],
      headUp(now.turn) ? '水轮肚子里绑着的东西，已经转到上头来了。' : '水轮肚子里绑着一只铜龙头，压在底下，外头有轮架挡着。',
      headUp(now.turn) ? '铜龙头够得着了。' : '水轮能用手转了。把龙头转到上头来，就没有架子挡着了。',
      headUp(now.turn) ? '点水轮上半边的铜龙头，拿下来。' : `按住水轮的轮圈拖，${way(off)}转 ${Math.abs(off) > 12 ? '小半圈到半圈' : '一点'}，龙头到了轴的上头，再点它。`,
    );
  }
  if (have('long3'))
    add('fix-long', ['esc', 'pots'], '水轮顶上那根水管，末端光秃秃的，塞着一只木塞。', '那是龙头的位置：水从龙嘴里落进水斗。', '选中铜龙头，点水轮左上方那根水管的管口。');
  if (have('kou3'))
    add('fix-kou', ['esc', 'lian'], '水轮和木阁之间本来有一条链子，断了。', '链子断在木阁右边那只小齿轮旁边，从背后看得最清楚。', '选中铜链扣，点木阁和水轮之间垂下来的断链。');

  // ---- 两只轮子连起来以后
  if (on('dou3') && on('kou3') && !on('pian3')) {
    const d = mod(HOLE_LOW - now.turn[1] + PICS / 2, PICS) - PICS / 2;
    if (!has(got('pian3')))
      add('pian', ['esc'],
        '画轮上十二幅画少了一幅，剩个窟窿。少的那幅没有走远。',
        '画片掉在画轮后头，最底下。让窟窿转到那儿，就能伸手进去。',
        holeLow(now.turn) ? '窟窿正在最底下：点窟窿，把后头的画片取出来。' : `转水轮，画轮会跟着走。${way(d)}转 ${Math.abs(d)} 格，窟窿就到最底下，再点窟窿。`,
      );
    else add('fix-pian', ['esc'], '日出画片就是画轮上少的那一幅。', '它补在那个窟窿上。', '选中日出画片，点画轮上的窟窿。');
  }
  if (on('pian3') && !has(L3_FLAG.man)) {
    const d = mod(DAWN - now.turn[1] + PICS / 2, PICS) - PICS / 2;
    add('man', ['esc', 'muren'],
      '木人一直脸朝里站着。他不归手管，归画轮管。',
      '画片边上伸着一根小铜拨子，门楣的金针后头横着一片小铜舌。转到那儿，两样就碰上了。',
      `转水轮，把日出那幅画带到金针底下：${way(d || 1)}转 ${Math.abs(d) || 12} 格。`,
    );
  }
  if (has(L3_FLAG.man) && !has(got('bing3'))) add('take-bing', ['esc', 'muren'], '木人转过身来了，捧着东西。', '他的牌子上别着一只柄。', '点木人手里的闸柄，拿过来。');
  if (have('bing3')) add('fix-bing', ['gate'], '顶上水箱的左边有一副小辘轳，轴头是方的，空着。', '闸柄正好套上那个方轴头。', '选中闸柄，点水箱左边小辘轳的方轴头。');
  if (on('bing3') && !has(L3_FLAG.sluice)) add('sluice', ['gate'], '柄装上了，绳子吊着闸板。', '摇它，闸板就提起来。', '按住闸柄画圈，或者连着点几下，直到闸板提到顶。');
  if (has(L3_FLAG.sluice)) {
    if (on('long3')) add('pin', ['esc', 'pots'], '水蓄满了，都等在水管里。', '水管当腰插着一根系红穗的竹签。', '点那根系红穗的竹签，抽掉它。');
  }
  return out;
}

/** 提示：正看着的地方有事做，先说那一处；没有，就说眼下最前头的一件 */
export function hintsL3(has: Has, now: L3Now, view = ''): string[] {
  const tasks = openTasks(has, now);
  const t = tasks.find((o) => o.at.includes(view)) ?? tasks[0];
  return t ? [...t.hint] : [];
}
