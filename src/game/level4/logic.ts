/**
 * 第四关《司南》的纯逻辑（2026-12-24 重做）。不碰 three.js，docs/levels/L4/logic.check.mjs 和求解器直接 import。
 *
 * 一句话：两辆小车各坏一半，缺的那一半都在对方身上。修好这辆，才够得到那辆的零件；最后抽掉木楔，它们自己走到窗下。
 *
 * 坐标：一格 = station4.ts 的 CELL。x 向东、y 向北；角度从正北起顺时针（弧度）。车的中心是两轮轴的中点，轮距 2、轮半径 1。
 */

const PI = Math.PI;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** 角收到 (-π, π] */
export const wrap = (a: number) => {
  const r = a % (PI * 2);
  return r > PI ? r - PI * 2 : r <= -PI ? r + PI * 2 : r;
};

// =====================================================================
//  存档
// =====================================================================

export const L4_FLAG = {
  start: 'l4_start',
  /** 指南车的后门打开了 */
  men: 'l4_men',
  /** 鼓车的尾箱弹开了 */
  wei: 'l4_wei',
  /** 右轮套回轴上了（销子插没插另算） */
  lun: 'l4_lun',
  /** 铜珠跳出碗，底箱落开了 */
  zhu: 'l4_zhu',
  /** 转过车，木人的手一直指着窗 */
  ren: 'l4_ren',
  /** 牵杆落下，挂住 */
  gua: 'l4_gua',
  finale: 'l4_finale',
} as const;

export const L4_SAVE = {
  /** 中间两只齿轮各在哪里 */
  chi: 'l4_chi',
  /** 木楔在哪里 */
  xie: 'l4_xie',
  /** 铜锤升到几成 */
  lift: 'l4_lift',
  /** 指南车在石盘上转了多少 */
  turn: 'l4_turn',
  /** 鼓车滚到了哪里 */
  gun: 'l4_gun',
  /** 右轮滚到轴头跟前了没有（套到底另有 l4_lun） */
  lunzi: 'l4_lunzi',
  /** 车辖插在眼口上、还没按到底 */
  kou: 'l4_kou',
} as const;

/** 四样要找的零件：鼓槌、车辖、中号齿轮、木手 */
export const PARTS = ['chui4', 'xia4', 'chi4', 'shou4'] as const;
export type Part = (typeof PARTS)[number];
/** 木楔来回用，不算装上就完的零件 */
export const XIE = 'xie4';
export const got = (p: string) => `got_${p}`;
export const fixed = (p: Part) => `l4_on_${p}`;
/** 空位的说法 */
export const GAP_NAME: Record<Part, string> = {
  chui4: '小木偶的空拳头',
  xia4: '轴头上的销眼',
  chi4: '木人的六角轴',
  shou4: '木人的袖口',
};

// =====================================================================
//  齿轮：随车轮转的主轮 → 中间两根轴 → 木人的轴
// =====================================================================

/** 小齿轮、中号齿轮、大齿轮 */
export type Gear = 'xiao4' | 'chi4' | 'da4';
export const GEARS: readonly Gear[] = ['xiao4', 'chi4', 'da4'];
/** 放中间的两只：开局都在轴上 */
export type Mid = 'xiao4' | 'da4';
export const MIDS: readonly Mid[] = ['xiao4', 'da4'];
export const TEETH: Record<Gear, number> = { xiao4: 12, chi4: 24, da4: 36 };
/** 主轮的齿数：固定在车里，车转多少它就转多少（两轮反着滚，轮距 2、轮半径 1，正好一比一） */
export const DRIVE = 24;
/** 三根能装齿轮的轴：中间两根、木人的（六角，只有中号齿轮套得上） */
export type Slot = 0 | 1 | 2;
export const MAN: Slot = 2;
export type Slots = [Gear | null, Gear | null, Gear | null];

/**
 * 车转 1 度，木人在屋子里偏几度（0 = 手不动，1 = 跟着车转）。
 * 齿轮一只咬一只，每多一只就反一次；快慢只看两头的齿数，中间的不影响。
 * 中间一只都没有，主轮够不着木人的齿轮；木人轴上没有齿轮，也传不过去：木人跟着车转。
 */
export function drift(s: Slots): number {
  const f = s[MAN];
  const mids = (s[0] ? 1 : 0) + (s[1] ? 1 : 0);
  if (!f || !mids) return 1;
  return 1 + (mids % 2 ? -1 : 1) * (DRIVE / TEETH[f]);
}
/** 主轮能带动木人 */
export const linked = (s: Slots) => !!s[MAN] && !!(s[0] || s[1]);
export const steady = (s: Slots) => Math.abs(drift(s)) < 1e-9;

/** 哪里不对，一句白话（转过车以后用它）；对了返回空串 */
export function fault(s: Slots): string {
  if (steady(s)) return '';
  if (!s[MAN]) return '木人的轴上空着一段，他只能跟着车转。';
  if (!s[0] && !s[1]) return '木人的齿轮没咬上东西，他只能跟着车转。';
  return '车往哪边转，木人也往哪边转，还转得更多。';
}

// =====================================================================
//  眼下的样子
// =====================================================================

/** 木楔：垫在轴头底下、松在地上、手里、塞在鼓车轮前 */
export type Wedge = 'axle' | 'loose' | 'hand' | 'drum';
/** 中间的齿轮在哪：左边的轴、右边的轴、手里、底箱的红布上 */
export type MidAt = 0 | 1 | 'hand' | 'box';
export interface L4Now {
  mid: Record<Mid, MidAt>;
  wedge: Wedge;
  /** 铜锤升到几成，1 = 到顶、卡住 */
  lift: number;
  /** 指南车转了多少：0 = 开局朝北，右为正 */
  turn: number;
  /** 鼓车离挂车的地方多远（格），往前为正。手停在哪它就停在哪 */
  s: number;
  /** 右轮：靠在车旁、立在轴头跟前 */
  lunzi: 'lean' | 'near';
  /** 车辖插在眼口上，还没按到底 */
  kou: boolean;
}
/** 轮轴上那只凸轮有七个瓣：滚过半个瓣，木偶的胳膊从举着到落下 */
export const LOBES = 7;
/** 鼓车的轮半径 */
export const DRUM_R = 0.8;
export const STROKE = (PI * DRUM_R) / LOBES;
/** 开局鼓车停在挂车处后头这么远：正好一起一落，木偶的胳膊还是举着的。往前、往后都推得开 */
export const START_S = -2 * STROKE;
export const NOW0: L4Now = { mid: { xiao4: 0, da4: 1 }, wedge: 'axle', lift: 0, turn: 0, s: START_S, lunzi: 'lean', kou: false };
/** 通关时的样子（读通关档用） */
export const NOW1: L4Now = { mid: { xiao4: 'box', da4: 0 }, wedge: 'hand', lift: 0, turn: PI / 2, s: 0, lunzi: 'near', kou: false };
/** 没装进轴上的那一只，就是当年用剩的（第八关的信物） */
export const leftOver = (now: Pick<L4Now, 'mid'>): Mid => (typeof now.mid.da4 === 'string' && typeof now.mid.xiao4 === 'number' ? 'da4' : 'xiao4');

type Has = (flag: string) => boolean;

export function readNow(get: (k: string) => unknown): L4Now {
  const n: L4Now = { ...NOW0, mid: { ...NOW0.mid } };
  const m = get(L4_SAVE.chi) as Partial<Record<Mid, unknown>> | null | undefined;
  if (m && typeof m === 'object') {
    const ok = (v: unknown): v is MidAt => v === 0 || v === 1 || v === 'hand' || v === 'box';
    if (ok(m.xiao4) && ok(m.da4) && (m.xiao4 !== m.da4 || typeof m.xiao4 === 'string')) n.mid = { xiao4: m.xiao4, da4: m.da4 };
  }
  const w = get(L4_SAVE.xie);
  if (w === 'axle' || w === 'loose' || w === 'hand' || w === 'drum') n.wedge = w;
  const l = Number(get(L4_SAVE.lift) ?? 0);
  // 没有楔顶着，锤待不住
  n.lift = Number.isFinite(l) && n.wedge === 'drum' ? clamp(l, 0, 1) : 0;
  const t = Number(get(L4_SAVE.turn) ?? 0);
  const gua = get(L4_FLAG.gua) === true;
  n.turn = gua ? HITCH_TURN : Number.isFinite(t) ? wrap(t) : 0;
  const g = get(L4_SAVE.gun);
  // 轮前塞着楔、两辆车连着：鼓车一定在挂车的地方。旧档没有这一条，就在开局的地方
  n.s = n.wedge === 'drum' || gua ? 0 : typeof g === 'number' && Number.isFinite(g) ? clamp(g, -ROLL.back, foreAt(n.turn)) : START_S;
  // 旧档里车停在豁口外头、小门却还关着：挪回两处豁口当中，往哪头推都会经过
  if (get(L4_FLAG.wei) !== true && n.wedge !== 'drum' && !gua) n.s = clamp(n.s, NOTCHES[0] + 0.15, NOTCHES[1] - 0.15);
  if (get(L4_SAVE.lunzi) === 'near') n.lunzi = 'near';
  n.kou = get(L4_SAVE.kou) === true;
  return n;
}

export const slotsOf = (has: Has, now: Pick<L4Now, 'mid'>): Slots => {
  const out: Slots = [null, null, has(fixed('chi4')) ? 'chi4' : null];
  for (const g of MIDS) if (typeof now.mid[g] === 'number') out[now.mid[g] as 0 | 1] = g;
  return out;
};

/** 指南车转得动：轮子上齐了，大轮的辐条里没有东西别着，后头没挂车 */
export const canTurn = (has: Has) => has(got('chui4')) && has(fixed('xia4')) && !has(L4_FLAG.gua);
/** 单推鼓车推得动：轮前没有楔，锤没吊着，也没和指南车连着 */
export const canRoll = (has: Has, now: L4Now) => now.wedge !== 'drum' && now.lift <= 0 && !has(L4_FLAG.gua);
/** 锤升到这么高，底下的木手就整只露出来了：露出来就拿得到 */
export const HAND_AT = 0.3;
export const handFree = (now: L4Now) => now.wedge === 'drum' && now.lift >= HAND_AT;

// =====================================================================
//  鼓车：滚多远，盘子、胳膊各在哪
// =====================================================================

/** 从挂车的地方算起：往前能推这么远，往后能推这么远（格）。推到哪停在哪。两头都是轮子真碰上了东西：后头是场边的石沿，前头是沟里的石坎 */
export const ROLL = { fore: 0.55, back: 1.98 } as const;
/** 沟里那道矮石坎：多高、多厚。手推着过不去，锤拽着的两辆车碾得过去 */
export const SILL = { h: 0.1, w: 0.12 } as const;
/** 石坎的后沿离挂车的地方多远：车推到头，轮子正好挨着它 */
export const SILL_AT = ROLL.fore + Math.sqrt(2 * DRUM_R * SILL.h - SILL.h * SILL.h);
/** 鼓车的轮轴在 x（离挂车处多远）时，轮子被石坎垫高多少 */
export function overSill(x: number): number {
  const d = Math.max(0, Math.abs(x - SILL_AT - SILL.w / 2) - SILL.w / 2);
  return d >= DRUM_R ? 0 : Math.max(0, Math.sqrt(DRUM_R * DRUM_R - d * d) - (DRUM_R - SILL.h));
}
/** 木偶的胳膊：1 举着，0 落在鼓面上 */
export function armAt(s: number): number {
  const p = Math.abs(s) / STROKE;
  const x = Math.abs(((p + 1) % 2) - 1); // 0 举着 … 1 落下
  return 1 - Math.pow(1 - Math.cos((x * PI) / 2), 0.8);
}
/** 滚到 s，一共落了几下 */
export const strikes = (s: number) => Math.floor((Math.abs(s) / STROKE + 1) / 2);
/** 铜圆盘：车往后滚一格转这么多；开局时豁口离横木这么远。往后推、往前推，豁口都会从横木跟前经过 */
export const DISC_RATE = 4;
export const DISC_GAP = 3;
/** 豁口离横木多远（弧度，-π 到 π）；0 = 正对着 */
export const discAt = (s: number) => wrap((START_S - s) * DISC_RATE - DISC_GAP);
/** 豁口的口子有多宽：离正对着这么近，横木的头就开始往里走了 */
export const NOTCH = 0.27;
/** 车停在哪，豁口正对着横木：后头一处、前头一处 */
export const NOTCHES: readonly [number, number] = [START_S - DISC_GAP / DISC_RATE, START_S + (PI * 2 - DISC_GAP) / DISC_RATE];
/** 从 a 滚到 b，先经过哪一处豁口。没经过就是 null */
export const passes = (a: number, b: number): number | null => {
  const on = NOTCHES.filter((n) => (n - a) * (n - b) <= 0);
  return on.length ? on.reduce((p, n) => (Math.abs(n - a) < Math.abs(p - a) ? n : p)) : null;
};
/** 横木往豁口里弹进去几成：盘边把它顶着是 0，掉到豁口底是 1。口子两边是斜的，盘接着转又把它顶出来 */
export const boltAt = (disc: number) => clamp((NOTCH - Math.abs(disc)) / (NOTCH - 0.08), 0, 1);
/** 摇锤溜车，最多窜出去这么远（格） */
export const SURGE = 0.62;

/** 指南车转到 turn 时，鼓车往前最多到哪：车辕扫过来，会顶着鼓车的前脸 */
export function foreAt(turn: number): number {
  let lim: number = ROLL.fore;
  const [sx, cy] = [Math.sin(turn), Math.cos(turn)];
  // 辕头那根横握把：两头和中间
  for (const w of [-0.42, 0, 0.42]) {
    const x = sx * 2.46 + cy * w, y = cy * 2.46 - sx * w;
    if (Math.abs(y) < 0.86) lim = Math.min(lim, DISC[0] + x - 0.05 - (PARK.x + 0.9));
  }
  return lim;
}

/** 摇到这么高，剩下的一点它自己跳上去：差一丝没到顶，看着也像到了 */
export const TOP_AT = 0.92;
/** 没有楔的时候，摇到这儿锤就拽着车溜出去 */
export const SLIP_AT = 0.5;
/** 没有楔：锤升到 k 时，停在 from 的车溜到了哪（前头到 lim 为止） */
export const creep = (k: number, from: number, lim: number) => {
  const to = Math.min(from + 0.3, lim - 0.15);
  return from + (to - from) * Math.pow(clamp(k / SLIP_AT, 0, 1), 1.6);
};
/** 溜出去以后滚回哪：原来的地方，太靠前就让出一截 */
export const homeAt = (from: number, lim: number) => Math.min(from, lim - 0.3);

// =====================================================================
//  结尾：都修好了，转到背对鼓车，牵杆落下，挂住
// =====================================================================

/** 转到这儿（车头朝东、车尾朝鼓车），挂钩正对着牵杆 */
export const HITCH_TURN = PI / 2;
/** 差这么多以内就算对上了 */
export const HITCH_NEAR = (12 * PI) / 180;
/** 松了手，差这么多以内的，自己轻轻吸过去 */
export const HITCH_PULL = (22 * PI) / 180;
export const facingAway = (turn: number) => Math.abs(wrap(turn - HITCH_TURN)) < HITCH_NEAR;
/** 铜钩偏在哪边：站在两辆车的南边看，-1 偏在靠人这一侧，1 偏在里头那一侧，2 还朝着另一头 */
export function hookSide(turn: number): -1 | 0 | 1 | 2 {
  const e = wrap(turn - HITCH_TURN);
  return Math.abs(e) < HITCH_NEAR ? 0 : Math.abs(e) > (100 * PI) / 180 ? 2 : e < 0 ? -1 : 1;
}
/** 没对上的时候，一句话说清铜钩偏在哪边、该往哪儿转 */
export function hookWords(turn: number): string {
  const side = hookSide(turn), far = Math.abs(wrap(turn - HITCH_TURN)) > PI / 4;
  if (!side) return '铜钩正对着铜环。';
  if (side === 2) return '铜钩朝着另一头，车尾得往鼓车这边转过来。';
  return `铜钩偏在${side < 0 ? '靠人这一侧' : '靠石栏那一侧'}，${far ? '车尾还得往鼓车这边转过来一截。' : '车尾再往鼓车这边转过来一点。'}`;
}
/** 两辆车还缺什么才走得动。空串 = 都好了，只差挂上、抽楔 */
export function notYet(has: Has, now: L4Now): string {
  if (!steady(slotsOf(has, now))) return fault(slotsOf(has, now));
  if (!has(fixed('shou4'))) return '木人的袖口还空着，指不了路。';
  if (now.lift < 1) return '铜锤还没升到顶，车走不动。';
  return '';
}
export const ready = (has: Has, now: L4Now) => canTurn(has) && !notYet(has, now);
/** 车尾对着鼓车就挂得上，缺什么、锤在哪都不拦着 */
export const canHitch = (has: Has, now: L4Now) => canTurn(has) && facingAway(now.turn);
/** 挂着车，也样样都好了：门和底箱合上，只差抽木楔。还缺着东西的时候，牵杆提得起来 */
export const sealed = (has: Has, now: L4Now) => has(L4_FLAG.gua) && (has(L4_FLAG.finale) || !notYet(has, now));
/** 两辆车连着的时候摇锤，一起往前溜这么远（格） */
export const TOW_SLIP = 0.45;

// =====================================================================
//  旧档
// =====================================================================

/** 通关以后该有的全部记录 */
export const L4_ALL: Readonly<Record<string, unknown>> = {
  ...Object.fromEntries(Object.values(L4_FLAG).map((k) => [k, true])),
  ...Object.fromEntries(PARTS.flatMap((p) => [[got(p), true], [fixed(p), true]])),
  [got(XIE)]: true,
  [L4_SAVE.chi]: { ...NOW1.mid },
  [L4_SAVE.xie]: NOW1.wedge,
  [L4_SAVE.lift]: 0,
  [L4_SAVE.turn]: NOW1.turn,
};
const OLD_KEYS = ['l4_state', 'l4_tow', 'l4_top', 'l4_told_cabin'];
const OLD_ITEMS = ['chi12', 'chi24', 'chi36a', 'chi36b', 'muxie'];

/**
 * 旧档落到新关里：旧版的摆法这一版都没有了。通了关的算通关，补齐全部记录，后面的关照旧；
 * 做到一半的从这一关开头做起。没有旧东西就返回 null。
 */
export function migrateL4(flags: Readonly<Record<string, unknown>>, items: readonly string[]): { flags: Record<string, unknown>; items: string[] } | null {
  const done = !!flags[L4_FLAG.finale];
  const late = done && Object.keys(L4_ALL).some((k) => !(k in flags));
  const old = OLD_KEYS.some((k) => k in flags);
  if (!late && !old && !items.some((i) => OLD_ITEMS.includes(i))) return null;
  const f: Record<string, unknown> = { ...flags };
  for (const k of OLD_KEYS) delete f[k];
  if (old && !done) delete f[L4_FLAG.ren];
  if (done) Object.assign(f, L4_ALL);
  const mine: readonly string[] = [...PARTS, XIE, ...MIDS];
  return { flags: f, items: items.filter((i) => !OLD_ITEMS.includes(i) && !(done && mine.includes(i))) };
}

/** 还没装上的零件 */
export const missing = (has: Has): Part[] => PARTS.filter((p) => !has(fixed(p)));

// =====================================================================
//  齿轮板上的摆法：主轮、木人轴固定，中间两根轴在板上滑到咬合
// =====================================================================

export type P2 = [number, number];
/** 一齿占多少半径（节圆半径 = 齿数 × 它），车身本地单位 */
export const MODULE = 0.0092;
export const pitch = (teeth: number) => teeth * MODULE;
/** 板的范围、主轮和木人轴的位置（车身本地：x 向车右，y 向上；从车后看 x 朝右） */
export const BOARD = { x0: -0.7, x1: 0.7, y0: 0.9, y1: 2.02 } as const;
export const DRIVE_AT: P2 = [-0.47, 1.31];
export const MAN_AT: P2 = [0, 1.68];
const AD = MODULE * 2;

/** 两圆的交点 */
function cross(c0: P2, r0: number, c1: P2, r1: number): P2[] {
  const dx = c1[0] - c0[0], dy = c1[1] - c0[1];
  const d = Math.hypot(dx, dy);
  if (d > r0 + r1 || d < Math.abs(r0 - r1)) return [];
  const a = (d * d + r0 * r0 - r1 * r1) / (2 * d);
  const h = Math.sqrt(Math.max(0, r0 * r0 - a * a));
  const mx = c0[0] + (a * dx) / d, my = c0[1] + (a * dy) / d;
  return [
    [mx + (h * dy) / d, my - (h * dx) / d],
    [mx - (h * dy) / d, my + (h * dx) / d],
  ];
}
const outside = ([x, y]: P2, r: number) => Math.max(0, BOARD.x0 - (x - r - AD), x + r + AD - BOARD.x1, BOARD.y0 - (y - r - AD), y + r + AD - BOARD.y1);
/** 空着的轴歇在哪：挑一处不被齿轮盖住的 */
const REST: P2[] = [
  [0.3, 1.12],
  [0.5, 1.5],
  [-0.1, 1.06],
  [0.52, 1.1],
  [-0.5, 1.75],
  [0.52, 1.86],
];

export interface Layout {
  /** 中间两根轴的位置 */
  mid: [P2, P2];
}

const layoutMemo = new Map<string, Layout>();
/** 只看齿数 */
export function layout(s: Slots): Layout {
  const n = s.map((g) => (g ? TEETH[g] : 0)) as [number, number, number];
  const key = n.join();
  const hit = layoutMemo.get(key);
  if (hit) return hit;
  const rs = pitch(DRIVE);
  // 木人轴上空着时，当它装着一只中号的来摆：中间的齿轮照样咬着主轮
  const rf = pitch(n[2] || 24);
  const mid: [P2 | null, P2 | null] = [null, null];
  const one: 0 | 1 | null = n[0] && !n[1] ? 0 : n[1] && !n[0] ? 1 : null;
  if (one !== null) {
    const r = pitch(n[one]);
    const c = cross(DRIVE_AT, rs + r, MAN_AT, rf + r);
    mid[one] = c.reduce((a, b) => (outside(b, r) < outside(a, r) - 1e-6 ? b : a));
  } else if (n[0] && n[1]) {
    const [ra, rb] = [pitch(n[0]), pitch(n[1])];
    let best = Infinity;
    for (let k = 0; k < 720; k++) {
      const t = (k * Math.PI) / 360;
      const p: P2 = [DRIVE_AT[0] + (rs + ra) * Math.cos(t), DRIVE_AT[1] + (rs + ra) * Math.sin(t)];
      const bad1 = outside(p, ra) + Math.max(0, ra + rf + AD - Math.hypot(p[0] - MAN_AT[0], p[1] - MAN_AT[1]));
      if (bad1 >= best) continue;
      for (const q of cross(p, ra + rb, MAN_AT, rf + rb)) {
        const bad = bad1 + outside(q, rb) + Math.max(0, rb + rs + AD - Math.hypot(q[0] - DRIVE_AT[0], q[1] - DRIVE_AT[1]));
        if (bad < best) {
          best = bad;
          mid[0] = p;
          mid[1] = q;
        }
      }
    }
  }
  // 空轴
  const solid: [P2, number][] = [
    [DRIVE_AT, rs],
    [MAN_AT, n[2] ? rf : 0.08],
  ];
  for (const i of [0, 1] as const) if (mid[i]) solid.push([mid[i]!, pitch(n[i])]);
  for (const i of [0, 1] as const) {
    if (mid[i]) continue;
    const gap = (p: P2) => Math.min(...solid.map(([c, r]) => Math.hypot(p[0] - c[0], p[1] - c[1]) - r));
    const p = REST.find((q) => gap(q) > 0.12) ?? REST.reduce((a, b) => (gap(b) > gap(a) ? b : a));
    mid[i] = p;
    solid.push([p, 0.08]);
  }
  const out: Layout = { mid: [mid[0]!, mid[1]!] };
  layoutMemo.set(key, out);
  return out;
}

/** 齿轮 1（齿数 n1、转角 a1）咬齿轮 2（齿数 n2），2 在 1 的 phi 方向：2 该转到多少，齿正好落进齿谷 */
export function mesh(n1: number, a1: number, n2: number, phi: number): number {
  const p1 = ((phi - a1) * n1) / (Math.PI * 2);
  return phi + Math.PI - ((0.5 - p1) * Math.PI * 2) / n2;
}

/** 车转了 theta（顺时针为正），三根轴上的齿轮各转到多少（没连上的不转） */
export function spin(s: Slots, theta: number, lay = layout(s)): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  let at = DRIVE_AT, n = DRIVE, a = theta;
  for (const i of [0, 1, 2] as const) {
    const g = s[i];
    if (!g || (i === 2 && n === DRIVE && at === DRIVE_AT)) continue;
    const p = i === 2 ? MAN_AT : lay.mid[i];
    a = mesh(n, a, TEETH[g], Math.atan2(p[1] - at[1], p[0] - at[0]));
    out[i] = a;
    at = p;
    n = TEETH[g];
  }
  return out;
}

// =====================================================================
//  路：石盘 → 出棚 → 左弯 → 一道缓弯 → 右边大弯 → 窗下
// =====================================================================

export interface Placed {
  x: number;
  y: number;
  ang: number;
}
/** 圆石盘的中心；开局车头朝北，挂车时转到朝东 */
export const DISC: P2 = [-1.4, -10];
/** 两轮轴到挂钩：指南车往后、鼓车往前都是这么远。前后一样长，拐弯时后车才压着前车的辙走 */
export const TOW = 1.8;
/** 直路上两车中心相距 */
export const HITCH = TOW * 2;
/** 鼓车停的地方，朝东：正在指南车西边。挂车的时候它不用动 */
export const PARK: Placed = { x: DISC[0] - HITCH, y: DISC[1], ang: Math.PI / 2 };
/** 停车的地方：两轮轴中点 (5, 9)，朝南。第八关的月光照着这一处（level8/logic.ts 的 CAR），别挪 */
export const DOCK_GOAL = [5, 9, 2] as const;
/** 木人在车上的位置：离两轮轴中点往前 0.12 格 */
export const MAN_Z = 0.12;

type Seg = ['go', number] | ['bend', number, number];
/** go：直走多远；bend：转多少度（右为正）、半径 */
export const ROUTE: readonly Seg[] = [
  ['go', 2],
  ['bend', -90, 2.6],
  ['go', 3],
  ['bend', -60, 3.2],
  ['bend', 60, 3.2],
  ['go', 14.4 - 3.2 * Math.sqrt(3)],
  ['bend', 180, 2.5],
  ['go', 1],
];
const segLen = (g: Seg) => (g[0] === 'go' ? g[1] : (Math.abs(g[1]) * Math.PI * g[2]) / 180);
export const ROUTE_LEN = ROUTE.reduce((a, g) => a + segLen(g), 0);

function along(p: Placed, g: Seg, d: number): Placed {
  if (g[0] === 'go') return { x: p.x + Math.sin(p.ang) * d, y: p.y + Math.cos(p.ang) * d, ang: p.ang };
  const side = Math.sign(g[1]);
  const R = g[2];
  const cx = p.x + Math.cos(p.ang) * side * R;
  const cy = p.y - Math.sin(p.ang) * side * R;
  const a = p.ang + (side * d) / R;
  return { x: cx - Math.cos(a) * side * R, y: cy + Math.sin(a) * side * R, ang: a };
}
/** 从石盘起走了 d 格，车在哪、朝哪（d < 0：还在石盘后面那段直路上） */
export function routeAt(d: number): Placed {
  let p: Placed = { x: DISC[0], y: DISC[1], ang: Math.PI / 2 };
  if (d < 0) return along(p, ['go', 1], d);
  for (const g of ROUTE) {
    const L = segLen(g);
    if (d <= L) return along(p, g, d);
    p = along(p, g, L);
    d -= L;
  }
  return p;
}
/** 挂钩在哪 */
export const hookAt = (c: Placed): P2 => [c.x - Math.sin(c.ang) * TOW, c.y - Math.cos(c.ang) * TOW];
/** 鼓车跟在后面：轮轴中点压着同一条路，牵杆够着挂钩 */
export function followAt(d: number, path: (d: number) => Placed = routeAt): Placed {
  const [hx, hy] = hookAt(path(d));
  let lo = d - HITCH - 0.6, hi = d - TOW * 0.7;
  const gap = (t: number) => {
    const p = path(t);
    return Math.hypot(p.x - hx, p.y - hy) - TOW;
  };
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (gap(m) > 0) lo = m;
    else hi = m;
  }
  const p = path((lo + hi) / 2);
  return { x: p.x, y: p.y, ang: Math.atan2(hx - p.x, hy - p.y) };
}

/** 第八关里两辆车连着绕的小圈：从窗下出发，绕一圈正好又停回窗下（末一段和 ROUTE 的末一段重合） */
export const LOOP: readonly Seg[] = [['go', 1], ['bend', 180, 2.5], ['go', 2], ['bend', 180, 2.5], ['go', 1]];
export const LOOP_LEN = LOOP.reduce((a, g) => a + segLen(g), 0);
/** 绕小圈走了 d 格（d 可以是负的，也可以绕很多圈） */
export function loopAt(d: number): Placed {
  let n = d - Math.floor(d / LOOP_LEN) * LOOP_LEN;
  let p: Placed = { x: DOCK_GOAL[0], y: DOCK_GOAL[1], ang: PI };
  const turns = Math.floor(d / LOOP_LEN) * PI * 2;
  for (const g of LOOP) {
    const L = segLen(g);
    if (n <= L) {
      p = along(p, g, n);
      break;
    }
    p = along(p, g, L);
    n -= L;
  }
  return { ...p, ang: p.ang + turns };
}

// =====================================================================
//  眼下能动手的地方，和每一处的三档提示
// =====================================================================

export interface Task {
  id: string;
  /** 在哪个机位做。空物件的提示按玩家正看着的地方给 */
  at: string[];
  hint: [string, string, string];
}

/** 眼下做得了的事，照顺手的次序排。logic.check 拿它数「任何时候至少两处能动手」 */
export function openTasks(has: Has, now: L4Now): Task[] {
  const out: Task[] = [];
  const add = (id: string, at: string[], ...hint: [string, string, string]) => out.push({ id, at, hint });
  if (!has(L4_FLAG.start) || has(L4_FLAG.finale)) return out;
  if (sealed(has, now)) {
    add('go', ['yard4', 'jing4'], '两辆车连好了，锤也吊在顶上。', '只差轮子前头那块木楔还顶着。', '点鼓车轮前的木楔，把它抽掉。');
    return out;
  }
  const on = (p: Part) => has(fixed(p));
  const have = (p: Part) => has(got(p)) && !on(p);
  const slots = slotsOf(has, now);
  const chocked = now.wedge === 'drum';
  /** 要滚鼓车，可轮前塞着楔：先说怎么腾开 */
  const freed = (chocked ? '先点鼓车轮前的木楔，把它抽出来（锤会落下来，不要紧），再' : '') + (has(L4_FLAG.gua) ? '点牵杆，把两辆车松开，再' : '');

  // ---- 指南车后门、鼓槌、小木偶
  if (!has(L4_FLAG.men)) add('men', ['men4'], '指南车的车厢后头有两扇门。', '门上有一对铜环，拉得开。', '点指南车后头的两扇门，把它打开。');
  else if (!has(got('chui4'))) add('take-chui', ['men4'], '车厢里平放着一只大轮，辐条里别着一样东西。', '一根包着红布头的木槌插在大轮的辐条里，把整辆车都别住了。', '点大轮辐条里的鼓槌，把它抽出来。');
  else if (!on('chui4')) add('fix-chui', ['gu4'], '鼓边的小木偶举着拳头，手里是空的。', '鼓槌正好攥在他手里。', '在右侧选中鼓槌，点小木偶举着的拳头。');
  else if (!has(L4_FLAG.zhu))
    add('zhu', ['gu4', 'men4'],
      '指南车后门底下有一只扁箱，一颗铜珠坐在碗里，压着箱子的铜舌。手抠不动它。',
      '拍一下鼓，铜珠就在碗里跳一下。拍得不够响。小木偶手里有槌了。',
      `${freed}按住鼓车往前后推，让小木偶把鼓敲响。`);

  // ---- 鼓车尾箱、车辖、右轮、木楔
  if (!has(L4_FLAG.wei))
    add('wei', ['wei4'],
      '鼓车后头有一扇小门，一根横木闩着它，横木的头顶着一只铜圆盘的边。',
      '铜圆盘跟着车轮转，盘边上有一个豁口。豁口转到跟前，横木就弹进去了。',
      `${freed}按住鼓车，往前往后推都行，推远一点。`);
  else if (!has(got('xia4'))) add('take-xia', ['wei4'], '鼓车的尾箱开了，里头有东西。', '一根铜销子躺在尾箱里。', '转到鼓车后头，点尾箱里的车辖，拿起来。');
  else if (!on('xia4'))
    add('fix-xia', ['lun4'],
      now.kou ? '车辖立在眼口上，还没到底。' : '指南车的右轮卸在一边，轴头上有一个空眼。',
      now.kou ? '往下按，按到底才别得住轮子。' : has(L4_FLAG.lun) ? '轮子套上了，还差一样东西别住它。' : '轮子推得上去，要有一根销子别住，才不会滑下来。',
      now.kou ? '按住车辖往下拖，按到底。' : has(L4_FLAG.lun) ? '在右侧选中车辖，点指南车右边的轴头。' : now.lunzi === 'near' ? '按住轮子，往车那边推，推到底；再选中车辖，点轴头上的眼。' : '点靠在车旁的轮子，它就滚到轴头跟前；按住再往里推到底，然后选中车辖，点轴头上的眼。');
  if (now.wedge === 'loose') add('take-xie', ['lun4', 'yard4'], '右轮装好了，垫轴的木楔松在地上。', '这块木楔别处还用得着。', '点指南车右轮旁边地上的木楔，捡起来。');

  // ---- 铜锤、木手
  if (!has(got('shou4'))) {
    if (chocked)
      add('shou', ['jing4'],
        handFree(now) ? '铜锤升上去了，底下露出一只小木手。' : '轮前塞着木楔，车溜不动了。',
        handFree(now) ? '那只木手现在够得着。' : '再摇摇柄，锤升上去就不会掉下来。',
        handFree(now) ? '点铜锤底下的木手，拿起来。' : '按住鼓车侧面的摇柄画圈，一直摇到铜锤升到顶。');
    else
      add('shou', ['jing4'],
        '摇一下鼓车侧面的摇柄，看看铜锤底下压着什么。',
        '锤一升，车就往前溜，锤又落回来。轮子前头缺一样挡着的东西。',
        now.wedge === 'hand' ? '在右侧选中木楔，点鼓车右边的轮子，塞在轮前，再摇摇柄。' : '指南车的轴头底下垫着一块木楔。先把右轮装回去，木楔就空出来了，拿来塞在鼓车的轮前。');
  } else if (!on('shou4')) add('fix-shou', ['ren4', 'yard4'], '木人伸着胳膊，袖子里没有手。', '那只小木手就是他的。', '在右侧选中木手，点木人的袖口。');

  // ---- 中号齿轮、木人的轴
  if (has(L4_FLAG.zhu) && !has(got('chi4'))) add('take-chi', ['gu4', 'men4'], '铜珠滚走了，指南车后门底下的扁箱弹开了。', '扁箱里躺着一只齿轮。', '点扁箱里的中号齿轮，拿起来。');
  else if (have('chi4')) add('fix-chi', ['men4'], '车厢里最上面那根轴空着一段，两边的齿轮都够不着。', '那根轴是六角的，只有中号齿轮的孔也是六角。', '在右侧选中中号齿轮，点车厢里最上面那根六角轴。');
  if (on('chi4') && !steady(slots)) {
    const both = !!slots[0] && !!slots[1];
    add('mid', ['men4'],
      '转一转指南车，看木人的胳膊：车怎么转，他都该指着窗。',
      '齿轮一只咬一只，每多一只，转的方向就反一次。木人要和车反着转，手才不动。',
      both ? '中间只该有一只：点中间的随便哪一只，把它取下来' + (has(L4_FLAG.gua) ? '。' : '，再转车看看。') : '中间一只都没有，传不过去：从底箱里拿一只齿轮，选中它，点中间的空轴。');
  }

  // ---- 都齐了
  if (!missing(has).length && steady(slots)) {
    if (now.lift < 1)
      add('wind', ['jing4', 'yard4'],
        '木人修好了。要让车走，还得把铜锤吊到顶。',
        chocked ? '轮前塞着木楔，摇上去就不会掉。' : '轮子前头没有东西挡着，锤待不住。',
        chocked ? '按住鼓车侧面的摇柄画圈，一直摇到顶。' : '在右侧选中木楔，点鼓车右边的轮子，塞在轮前；再摇摇柄，一直摇到顶。');
    else
      facingAway(now.turn)
        ? add('hitch', ['yard4', 'gou4'],
            '铜钩对准了，牵杆还竖在鼓车的前脸上。',
            '牵杆头上的铜环，正好套得住铜钩。',
            '按住牵杆往铜钩那边拉，或者点它一下。')
        : add('align', ['yard4', 'gou4'],
            '两辆车都修好了，还没连上。',
            '鼓车前头折着一根牵杆，头上一只铜环；指南车的车尾有一只铜钩。',
            '按住指南车车尾的铜钩，往铜环那边拖，拖到车尾正对着鼓车。');
  }
  return out;
}

/** 提示三档：正看着哪儿就先说哪儿的 */
export function hintsL4(has: Has, now: L4Now, view = ''): string[] {
  const tasks = openTasks(has, now);
  const t = tasks.find((o) => o.at.includes(view)) ?? tasks[0];
  return t ? [...t.hint] : [];
}
