/**
 * 第五关《昭明》纯逻辑：没有 three、没有 DOM，场景（level5.ts 和各机关模块）、求解器（tools/solver/mechs.mjs）、
 * 自检（docs/levels/L5/logic.check.mjs）都从这里取数。设计见 docs/levels/L5/DESIGN.md「2026-12-24 修好它」。
 *
 * 一只没收好、卡住了的黑漆描金镜奁，五样零件收在它自己肚子里。两条线，到镜架才汇合：
 *   盖顶（透光镜当钥匙）→ 掀盖 → 圆玉 → 两扇门 → 上屉 → 撑杆 ─────────────┐
 *   右侧板（珠子拖闩）→ 提环 → 左侧板 → 铜钮 →（门开了）中屉 → 下屉 → 荷叶托 ┴→ 镜架 → 转座、透光镜、三道齿
 * 要动脑的两处：右侧板上那道沟（岔口是死路），和当中那只抽屉别着最下面那只。
 */

// =====================================================================
//  一、右侧板：回纹沟里一颗铜珠，珠子就是闩柄
// =====================================================================

/** 沟里的一个点：[往右几格, 往上几格]。沟只在整格之间走横竖 */
export type Pt = readonly [number, number];
export const TRACK = { w: 7, h: 4 } as const;
/** 通路，从左边起，到右下角的头 */
export const MAIN: readonly Pt[] = [
  [0, 2], [0, 3], [0, 4], [1, 4], [2, 4], [3, 4], [3, 3], [3, 2], [3, 1], [4, 1],
  [5, 1], [5, 2], [5, 3], [6, 3], [7, 3], [7, 2], [7, 1], [7, 0], [6, 0],
];
/** 岔口：都是短死路。每条的头一个点在通路上 */
export const SPURS: readonly (readonly Pt[])[] = [
  [[0, 2], [0, 1], [0, 0], [1, 0]],
  [[3, 4], [4, 4], [5, 4]],
  [[3, 2], [2, 2], [1, 2], [1, 3], [2, 3]],
  [[3, 1], [3, 0], [4, 0], [5, 0]],
  [[5, 1], [6, 1]],
  [[7, 3], [7, 4], [6, 4]],
];
export const BEAD_START: Pt = MAIN[0];
export const BEAD_END: Pt = MAIN[MAIN.length - 1];
/** 珠子过了通路上的第几个点，闩尾就缩进一截（一共四截） */
export const BOLT_MARKS = [4, 9, 14, MAIN.length - 1] as const;

const key = (p: Pt) => `${p[0]},${p[1]}`;
const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-6;
/** 沟里每一段：[这头, 那头]，都是一格长 */
export const LANES: readonly (readonly [Pt, Pt])[] = [MAIN, ...SPURS].flatMap((line) => line.slice(1).map((p, i) => [line[i], p] as const));
/** 每个格点挂在通路的第几个点上（岔路里的点算它的岔口） */
const HANG = new Map<string, number>([
  ...SPURS.flatMap((line) => line.map((p) => [key(p), MAIN.findIndex((m) => same(m, line[0]))] as const)),
  ...MAIN.map((p, i) => [key(p), i] as const),
]);

/** 沟里离 to 最近的点 */
function nearest(to: Pt, [a, b]: readonly [Pt, Pt]): Pt {
  const k = Math.min(1, Math.max(0, (to[0] - a[0]) * (b[0] - a[0]) + (to[1] - a[1]) * (b[1] - a[1])));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
const gap = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const laneOf = (p: Pt) => LANES.filter((l) => gap(p, nearest(p, l)) < 1e-4);

/** 沿着沟从 a 走到 b 的折线（沟是一棵树，只有一条路） */
export function route(a: Pt, b: Pt): Pt[] {
  if (laneOf(a).some((l) => gap(b, nearest(b, l)) < 1e-4)) return [a, b];
  const from = new Map<string, string | null>();
  const todo: Pt[] = [];
  for (const l of laneOf(a)) for (const p of l) if (!from.has(key(p))) (from.set(key(p), null), todo.push(p));
  const goal = laneOf(b);
  for (const p of todo) {
    if (goal.some((l) => l.some((q) => same(p, q)))) {
      const out: Pt[] = [b];
      for (let k: string | null | undefined = key(p); k; k = from.get(k)) out.unshift(k.split(',').map(Number) as unknown as Pt);
      return [a, ...out].filter((q, i, all) => !i || !same(q, all[i - 1]));
    }
    for (const [u, v] of LANES)
      for (const [s, t] of [[u, v], [v, u]] as const)
        if (same(s, p) && !from.has(key(t))) (from.set(key(t), key(p)), todo.push(t));
  }
  return [a];
}
export const routeLength = (line: readonly Pt[]) => line.slice(1).reduce((s, p, i) => s + gap(line[i], p), 0);

/** 手指在 to，珠子从 p 顺着沟跟过去。跨不过沟壁：绕得太远的不跟，等手指自己走回沟里 */
export function glide(p: Pt, to: Pt): Pt {
  let best = p;
  let score = gap(p, to) - 0.02;
  for (const l of LANES) {
    const q = nearest(to, l);
    const d = gap(q, to);
    if (d >= score || d > 0.9) continue;
    const far = routeLength(route(p, q));
    if (far > 2.4 || d + far * 0.12 >= score) continue;
    best = q;
    score = d + far * 0.12;
  }
  return best;
}

/** 珠子在通路上走到第几个点了（岔路里的算到岔口） */
export function beadWay(p: Pt): number {
  const l = laneOf(p)[0];
  if (!l) return 0;
  const [a, b] = l.map((q) => HANG.get(key(q))!);
  const onMain = l.every((q) => MAIN.some((m) => same(m, q))) && Math.abs(a - b) === 1;
  return onMain ? a + (b - a) * gap(l[0], p) : Math.min(a, b);
}
/** 闩尾缩进了几截（0..4） */
export const boltIn = (p: Pt) => BOLT_MARKS.filter((m) => beadWay(p) >= m - 0.02).length;
export const beadHome = (p: Pt) => gap(p, BEAD_END) < 0.05;
/** 珠子眼下在哪条死路里（没有就是 -1） */
export const inSpur = (p: Pt) => SPURS.findIndex((line) => gap(p, line[0]) > 0.3 && line.slice(1).some((q, i) => gap(p, nearest(p, [line[i], q])) < 1e-4));

// =====================================================================
//  二、收尾：矮圆座、镜架的倾斜、镜子的转
// =====================================================================

/** 矮圆座走几格，脸才朝着日头；一格几度 */
export const TURN_N = 5;
export const TURN_DEG = 24;
/** 每走一格，奁合回哪一层 */
export const FOLD = ['右侧板', '左侧板', '抽屉', '两扇门', ''] as const;
/** 镜架有几道齿（角度在 size5.ts 的 TILT）。第 TILT_HIT 道，折回去的光正好落满盖里的圆盘 */
export const TILT_N = 8;
export const TILT_HIT = 5;
/** 镜子搁上去时，影子里的鸟歪着多少度（顺时针）。转到 0，两只爪子踩在银枝上 */
export const SPIN_0 = 165;
/** 架子立到 a 时离哪道齿最近。teeth 从高往低排 */
export const toothAt = (teeth: readonly number[], a: number): number => teeth.reduce((b, t, i) => (Math.abs(t - a) < Math.abs(teeth[b] - a) ? i : b), 0);
/** 齿吸得多紧。松：影子和手差不多一样快，粘得紧了就时快时慢，不跟手 */
const GRIP = 0.15;
/** 齿是吸着的：越靠近一道，越往那道上粘。拖出两头去的照原样，不往外推算 */
export const stick = (teeth: readonly number[], a: number): number => {
  const j = teeth.findIndex((t) => a >= t);
  if (j <= 0) return a;
  const [hi, lo] = [teeth[j - 1], teeth[j]];
  const f = (hi - a) / (hi - lo);
  return hi - (hi - lo) * ((1 - GRIP) * f + GRIP * f * f * (3 - 2 * f));
};
/** 歪在这么多度以内，松手就吸正 */
export const SPIN_OK = 18;
export const wrapDeg = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
/** 光眼下落在哪儿 */
export type Spot = '房梁' | '竹帘' | '盖沿' | '盖里' | '盘沿' | '圆盘' | '盘下';
const SPOTS: readonly Spot[] = ['房梁', '竹帘', '盖沿', '盖里', '盘沿', '圆盘', '盘下', '盘下'];
export const spotAt = (tilt: number): Spot => SPOTS[tilt];

// =====================================================================
//  零件、存档
// =====================================================================

/** 五样零件，也是物品栏里的名字：圆玉、铜提环、铜钮、撑杆、荷叶托 */
export const PARTS = ['yu5', 'huan5', 'niu5', 'cheng5', 'heye5'] as const;
export type Part = (typeof PARTS)[number];
export const got = (p: Part) => `got_${p}`;
export const fixed = (p: Part) => `l5_on_${p}`;

/** 空位的说法（悬停、提示都用） */
export const GAP_NAME: Record<Part, string> = {
  yu5: '两扇门当中的空窝',
  huan5: '左侧板上空着的环座',
  niu5: '当中那只抽屉的方眼',
  cheng5: '镜架边上的空榫窝',
  heye5: '镜架下沿的空槽',
};

/** l5_start、l5_finale 沿用旧名（main.ts、第四关、第六关都认）；其余是「修好它」这一版的新名 */
export const L5_FLAG = {
  start: 'l5_start',
  petals: 'l5_petals', // 镜背合进盖顶的窝，四片铜花瓣翻开了
  lid: 'l5_lid', // 盖子掀开了
  doors: 'l5_doors', // 圆玉转过半圈，两扇门开了
  right: 'l5_right', // 珠子拖到头，右侧板落下来了
  left: 'l5_left', // 两只提环一提，左侧板抽下来了
  upper: 'l5_upper', // 上屉拉开了
  middle: 'l5_middle', // 中屉拉开了，挡条落了下去
  lower: 'l5_lower', // 下屉拉开了
  bloom: 'l5_bloom', // 花影落进盖里，奁自己全开了
  finale: 'l5_finale', // 读了那一条，收回透光镜
} as const;

export const L5_SAVE = {
  bead: 'l5_bead', // Pt
  jade: 'l5_jade', // 圆玉转过了几成（0..1，反着转是 0..-1）
  turn: 'l5_turn', // 矮圆座走了几格 0..TURN_N
  tilt: 'l5_tilt', // 镜架压在第几道齿 0..TILT_N-1
  spin: 'l5_spin', // 影子里的鸟歪着多少度，-180..180
  lens: 'l5_lens', // 透光镜搁在荷叶托上
} as const;

/** 通关以后这一关的全部记录 */
export const L5_ALL: Readonly<Record<string, unknown>> = {
  ...Object.fromEntries(Object.values(L5_FLAG).map((f) => [f, true])),
  ...Object.fromEntries(PARTS.flatMap((p) => [[got(p), true], [fixed(p), true]])),
  [L5_SAVE.bead]: [...BEAD_END],
  [L5_SAVE.jade]: 1,
  [L5_SAVE.turn]: TURN_N,
  [L5_SAVE.tilt]: TILT_HIT,
  [L5_SAVE.spin]: 0,
  [L5_SAVE.lens]: false,
};

/** 存值读进来先验一遍：摆不出来的样子，就从开局摆起 */
export function readBead(v: unknown, done: boolean): Pt {
  if (done) return BEAD_END;
  const p = Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(x)) ? (v as unknown as Pt) : null;
  const on = p && laneOf(p).length ? p : BEAD_START;
  return beadHome(on) ? BEAD_START : on;
}
export const readStep = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : 0);
export const readSpin = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? wrapDeg(v) : SPIN_0);
export const readTurnOf = (v: unknown) => (typeof v === 'number' && Math.abs(v) <= 1 ? v : 0);

/** 以前几版第五关的 flag、存值、物品（八面镜子挪光斑那一版） */
const OLD_KEYS = ['l5_tou', 'l5_men', 'l5_zhao', 'l5_bi', 'l5_note', 'l5_light', 'l5_focused', 'l5_focus', 'l5_men_st', 'l5_bi_st', 'got_l5_zhaoming', 'got_l5_tongjing'];
const OLD_ITEMS = ['l5_tongjing', 'l5_zhaoming'];
/** 头一版「修好它」只有三道齿：打在房梁上、从盖子上头过去、正好 */
const OLD_TOOTH = 'l5_tooth';
const TOOTH_TO_TILT = [0, 2, TILT_HIT] as const;

/**
 * 旧档落到新关里：旧版的机关这一版都没有了。通了关的算通关，补齐全部记录，后面的关照旧；
 * 做到一半的从这一关开头做起，搁在旧镜座上的透光镜还到手里。没有旧东西就返回 null。
 * 只有三道齿的那一版：别的都一样，架子放到差不多的齿上；花影已经对上过的，镜子算转正了，没对上过的，镜子照新的样子歪着。
 */
export function migrateL5(flags: Readonly<Record<string, unknown>>, items: readonly string[]): { flags: Record<string, unknown>; items: string[] } | null {
  const done = !!flags[L5_FLAG.finale];
  const late = done && Object.keys(L5_ALL).some((k) => !(k in flags));
  const teeth = OLD_TOOTH in flags;
  if (!late && !teeth && !OLD_KEYS.some((k) => k in flags) && !items.some((i) => OLD_ITEMS.includes(i))) return null;
  const f: Record<string, unknown> = { ...flags };
  for (const k of OLD_KEYS) delete f[k];
  if (teeth) {
    delete f[OLD_TOOTH];
    f[L5_SAVE.tilt] = flags[L5_FLAG.bloom] ? TILT_HIT : TOOTH_TO_TILT[readStep(flags[OLD_TOOTH], 2)];
    if (flags[L5_FLAG.bloom]) f[L5_SAVE.spin] = 0;
  }
  if (done) Object.assign(f, L5_ALL);
  const keep = items.filter((i) => !OLD_ITEMS.includes(i) && !(done && (PARTS as readonly string[]).includes(i)));
  if (flags[L5_FLAG.start] && !done && !keep.includes('lens')) keep.unshift('lens');
  return { flags: f, items: keep };
}

type Has = (flag: string) => boolean;

/** 镜架立好了：撑杆、荷叶托都在 */
export const rackReady = (has: Has) => has(fixed('cheng5')) && has(fixed('heye5'));

// =====================================================================
//  眼下能动手的地方，和每一处的三档提示
// =====================================================================

export interface L5Now {
  bead: Pt;
  turn: number;
  tilt: number;
  spin: number;
  lens: boolean;
}

/** 日头照着镜子：折回去的光亮着 */
export const lit = (has: Has, now: L5Now) => rackReady(has) && now.lens && now.turn === TURN_N;
/** 光落满圆盘，鸟也转正了：两只爪子踩在枝上 */
export const aligned = (has: Has, now: L5Now) => lit(has, now) && now.tilt === TILT_HIT && Math.abs(wrapDeg(now.spin)) < 0.5;

export interface Task {
  id: string;
  /** 在哪个机位做。空物件的提示按玩家正看着的地方给 */
  at: string[];
  hint: [string, string, string];
}

/** 从眼下起，珠子往哪几个方向拖：「先往上，再往右……」 */
export function beadText(p: Pt): string {
  const line = route(p, BEAD_END);
  const dirs: string[] = [];
  line.slice(1).forEach((q, i) => {
    const [dx, dy] = [q[0] - line[i][0], q[1] - line[i][1]];
    const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '右' : '左') : dy > 0 ? '上' : '下';
    if (dirs[dirs.length - 1] !== d) dirs.push(d);
  });
  return dirs.join('、');
}

/** 眼下做得了的事，照顺手的次序排。logic.check 拿它数「任何时候至少两处能动手」 */
export function openTasks(has: Has, now: L5Now): Task[] {
  const out: Task[] = [];
  const add = (id: string, at: string[], ...hint: [string, string, string]) => out.push({ id, at, hint });
  const F = L5_FLAG;
  if (!has(F.start) || has(F.finale)) return out;
  const on = (p: Part) => has(fixed(p));
  const have = (p: Part) => has(got(p)) && !on(p);
  if (has(F.bloom)) {
    add('note', ['gai5'], '盖子当中那块圆的转开了，里头有东西。', '师父留了一张字条，夹在盖子里。', '点盖子当中的那张字条。');
    return out;
  }

  // ---- 盖顶这条线
  if (!has(F.petals))
    add('petals', ['ding5'],
      '盖子顶上有个圆窝，四片铜花瓣从窝边伸下来，扣着盖沿。',
      '圆窝和你手里那面镜子一般大，窝底刻着一只反过来的鸟。',
      '选中透光镜，点盖顶的圆窝。',
    );
  else if (!has(F.lid)) add('lid', ['ding5', 'zheng5'], '四片花瓣都松开了，盖子还压着。', '盖子的合页在背后，从前沿掀。', '按住盖子的前沿往上拖。');
  else if (!has(got('yu5'))) add('take-yu', ['pan5'], '盖子底下是一只红漆浅盘，当中躺着东西。', '浅盘当中有一枚圆玉。', '点浅盘里的圆玉，拿起来。');
  if (have('yu5')) add('fix-yu', ['zheng5'], '两扇门合缝的地方有个圆窝，两根铜舌断在里头。', '圆玉背后的铜条，正好把两根断舌接上。', '选中圆玉，点两扇门当中的圆窝。');
  if (on('yu5') && !has(F.doors)) add('doors', ['zheng5'], '圆玉嵌上了，门还扣着。', '圆玉是个转钮。', '按住圆玉转半圈，或者点它一下。');

  // ---- 右侧板这条线
  if (!has(F.right)) {
    const spur = inSpur(now.bead) >= 0;
    add('right', ['you5'],
      '右侧的板子上有道沟，沟里一颗铜珠。板子上沿露着两根闩。',
      spur ? '这头是死路，退回岔口，换个方向。' : boltIn(now.bead) ? '珠子走对了，闩就短一截。看着上沿的闩拖。' : '珠子连着闩：拖着它顺沟走，闩会一截一截缩回去。',
      `按住铜珠顺着沟拖，从这儿起依次往${beadText(now.bead)}。`,
    );
  } else if (!has(got('huan5'))) add('take-huan', ['you5'], '右侧板落下来了，后头是个浅格。', '浅格里有一只铜提环。', '点浅格里的铜提环，拿起来。');
  if (have('huan5')) add('fix-huan', ['zuo5'], '左侧的板子上本该有两只提环，眼下只有一只。', '手里的提环和那一只是一对。', '选中铜提环，点左侧板上空着的环座。');
  if (on('huan5') && !has(F.left)) add('left', ['zuo5'], '左侧板上两只提环齐了。', '两只环一起提，板子就不歪了。', '按住提环往外拖，或者点它一下。');
  if (has(F.left) && !has(got('niu5'))) add('take-niu', ['zuo5'], '左侧板后头也有个浅格。', '浅格里有一只铜钮。', '点浅格里的铜钮，拿起来。');

  // ---- 门里三只抽屉
  if (has(F.doors)) {
    if (!has(F.upper)) add('upper', ['zheng5'], '门里三只抽屉，最上面那只钮还在。', '最上面那只没有东西别着。', '按住最上面那只抽屉的钮往外拉。');
    else if (!has(got('cheng5'))) add('take-cheng', ['zheng5'], '最上面的抽屉开了，里头有东西。', '抽屉里有一根带圆头的铜撑杆。', '点抽屉里的撑杆，拿起来。');
    if (!has(F.middle) && has(got('niu5')))
      add('middle', ['zheng5'],
        '当中那只抽屉陷在里头，没有钮，只有一个方眼。',
        on('niu5') ? '钮安上了。左边那根铜挡条，正架在这只抽屉的耳朵上。' : '铜钮的方脚正好插进方眼。',
        on('niu5') ? '按住当中那只抽屉的钮往外拉。' : '选中铜钮，点当中那只抽屉的方眼。',
      );
    if (has(F.middle) && !has(F.lower)) add('lower', ['zheng5'], '挡条落下去了，最下面那只抽屉让开了。', '最下面那只先前是让挡条别住的。', '当中那只要是还开着，先推回去；再按住最下面那只抽屉往外拉。');
    else if (has(F.lower) && !has(got('heye5'))) add('take-heye', ['zheng5'], '最下面的抽屉开了，里头有东西。', '抽屉里收着一只荷叶托。', '点抽屉里的荷叶托，拿起来。');
  }

  // ---- 镜架
  if (has(F.lid)) {
    if (have('cheng5')) add('fix-cheng', ['pan5'], '浅盘里那副镜架只有一边有撑杆，立不起来。', '缺的那边只剩一个榫窝。', '选中撑杆，点镜架边上空着的榫窝。');
    if (have('heye5')) add('fix-heye', ['pan5'], '镜架的下沿有一道空槽，两头窄、里头宽。', '荷叶托的脚正好推得进那道槽。', '选中荷叶托，点镜架下沿的空槽。');
  }

  // ---- 收尾
  if (rackReady(has)) {
    if (now.turn < TURN_N)
      add('turn', ['an5'],
        '镜架立好了，可它背着日头。',
        '奁底下的矮圆座推得动，一格一响。',
        `按住奁底下的矮圆座，往日头那边推，还差${'一二三四五'[TURN_N - now.turn - 1]}格。点它一下也走一格。`,
      );
    if (!now.lens) add('lens', ['pan5'], '镜架上空着，荷叶托张开了。', '荷叶托托得住你手里那面镜子。', '选中透光镜，点镜架上的荷叶托。');
    if (lit(has, now) && now.tilt !== TILT_HIT)
      add('tilt', ['ying5', 'pan5'],
        {
          房梁: '镜子把日光折了回去，一大团影子打在房梁上。',
          竹帘: '那团影子落到竹帘上了，还在盖子上头。',
          盖沿: '影子一半在盖沿外头，一半进了盖子。',
          盖里: '影子进了盖子，还在圆盘上头。',
          盘沿: '影子的下半边进了圆盘，还差一点。',
          圆盘: '',
          盘下: '影子溜到圆盘底下去了。',
        }[spotAt(now.tilt)],
        '镜架压低，影子往下走；抬高，影子往上走。盖里那只圆盘，和影子一般大。',
        now.tilt < TILT_HIT ? '按住镜架往下拖，让影子落满盖里的圆盘。一次拖不到，松开手再拖。' : '按住镜架往上抬一点，让影子回到圆盘里。',
      );
    if (lit(has, now) && now.tilt === TILT_HIT && !aligned(has, now))
      add('spin', ['ying5'],
        '影子里的鸟进了圆盘，可它歪着，爪子够不着那根银枝。',
        '镜子底下有荷叶托着，转得动。镜子一转，影子里的鸟也跟着转。',
        '按住镜子，绕着它的圆心拖，把鸟转到两只爪子朝下、踩在银枝上。',
      );
  }
  return out;
}

/** 提示：正看着的地方有事做，先说那一处；没有，就说眼下最前头的一件 */
export function hintsL5(has: Has, now: L5Now, view = ''): string[] {
  const tasks = openTasks(has, now);
  const t = tasks.find((o) => o.at.includes(view)) ?? tasks[0];
  return t ? [...t.hint] : [];
}

/** 镜背的画：日 = 飞鸟（透光镜），月 = 花枝。motif5.ts 画 */
export type Pic = '日' | '月';

/** 镜案案面四边（世界）：w 西、e 东、n 北、s 南 */
export const EDGE = { w: 6.35, e: -6.35, n: 18.4, s: 28.15 } as const;
