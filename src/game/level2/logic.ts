/**
 * 第二关《玉衡》纯逻辑：没有 three、没有 DOM。场景（level2.ts 和各机关模块）、求解器（tools/solver/mechs.mjs）、
 * 自检（docs/levels/L2/logic.check.mjs）都从这里取数。设计见 docs/levels/L2/DESIGN.md「2026-12-24 修好它」。
 *
 * 一座歪着的浑仪，三道环锁得死死的，零件都收在它自己身上。要动手的几处：
 *   一、水趺：灌水，四枚螺柱调平；
 *   二、三道环：曲柄只带内环，内环的拨齿带中环，中环的拨齿带外环。先被银销和龙爪锁着，一道一道松开，最后让月光穿过去。
 */

// =====================================================================
//  一、水趺：螺柱调平（每根螺柱只管自己那一头，是校准，不是推理）
// =====================================================================

/** 四根螺柱开局的高低（0..SCREW_MAX）；对位两根一样高就平了 */
export const SCREW_START = [5, 2, 2, 4];
export const SCREW_MAX = 6;
/** 四根螺柱所在的方位字（和 armillary.ts 的 SCREW_DIR 同序） */
export const SCREW_NAME = ['子', '酉', '午', '卯'];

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
//  二、三道环：各缺一口，绕同一根极轴平转。曲柄直接带内环；拨齿顶着挡条，才带得动外面那道
//  角度一律用「格」记，不取模（转过几圈照实累计）；0 格 = 缺口正对月光；正数 = 迎着极轴看，逆着钟表走
// =====================================================================

/** 一圈几格（一格 15°），松手落在格上 */
export const RING_N = 24;
/** 三道环 [内, 中, 外] 的转角（格） */
export type Rings = readonly [number, number, number];
export const RING_NAME = ['内环', '中环', '外环'] as const;
/** 内环和中环、中环和外环之间：外面那道比里面那道最少差几格（差到这儿，拨齿就顶住挡条的一头） */
export const RING_LO: readonly [number, number] = [-3, -8];
/** 拨齿从挡条这一头走到那一头的空程（格）。挡条占掉一圈里剩下的弧 */
export const RING_FREE: readonly [number, number] = [8, 9];
/** 开局：银销把中环钉在 -8，第四条龙把外环攥在 -16 */
export const RING_START: Rings = [-12, -8, -16];
/** 内环的缺口转到最底下（珠子永远滚在那儿），是第几格 */
export const LOW_AT = -7;
/** 承盘上的铜舌顶着中环，中环的缺口转到第几格，它弹起来 */
export const TONGUE_AT = -10;

/** 拨齿离自己那道环的缺口几格：[内环的红齿, 中环的青齿]；半宽半格。挡条的两头由空程推出来（画模型用，和 turnCrank 是同一套数） */
export const FINGER_AT: readonly [number, number] = [2, -4];
export const FINGER_HALF = 0.5;
/** 第 k 段挡条在它那道环上从第几格到第几格（k = 0 在中环，1 在外环） */
export function stopArc(k: 0 | 1): [number, number] {
  const a = FINGER_AT[k] + FINGER_HALF - RING_LO[k];
  return [a, a + RING_N - RING_FREE[k] - 2 * FINGER_HALF];
}

/** 银销插在中环挡条的正中，离中环的缺口几格 */
export const PIN_AT = (stopArc(0)[0] + stopArc(0)[1]) / 2;

/** 谁还锁着：中环被银销钉着，外环被龙爪攥着 */
export interface Hold {
  mid: boolean;
  outer: boolean;
}
export const FREE: Hold = { mid: false, outer: false };

const inPlay = (d: number, k: 0 | 1) => d >= RING_LO[k] && d <= RING_LO[k] + RING_FREE[k];
/** 三道环的相对位置在空程之内（存档校验用） */
export function ringsValid(s: readonly number[]): boolean {
  return s.length === 3 && s.every(Number.isInteger) && inPlay(s[1] - s[0], 0) && inPlay(s[2] - s[1], 1);
}

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

/**
 * 摇曲柄 d 格（可以不是整数）：内环走 d，顶着了，外面的跟着走。
 * 带到锁着的那道就走不动了：停在顶住的地方，jam 说是谁锁着。
 */
export function turnCrank(s: Rings, d: number, hold: Hold = FREE): { to: Rings; jam: '' | 'mid' | 'outer' } {
  // 从外往里：外环锁着，中环只能在这一段里；中环锁着，内环只能在这一段里
  const at = (v: number, k: 0 | 1): [number, number] => [v - RING_LO[k] - RING_FREE[k], v - RING_LO[k]];
  const midRange = hold.mid ? [s[1], s[1]] : hold.outer ? at(s[2], 1) : [-Infinity, Infinity];
  const lo = midRange[0] - RING_LO[0] - RING_FREE[0];
  const hi = midRange[1] - RING_LO[0];
  const x = clamp(s[0] + d, lo, hi);
  const y = clamp(s[1], x + RING_LO[0], x + RING_LO[0] + RING_FREE[0]);
  const z = clamp(s[2], y + RING_LO[1], y + RING_LO[1] + RING_FREE[1]);
  return { to: [x, y, z], jam: Math.abs(x - s[0] - d) > 1e-9 ? (hold.mid ? 'mid' : 'outer') : '' };
}

/** 离第 at 格还差几格，取近的一边（−11…12），带小数也行 */
export function offFrom(a: number, at = 0): number {
  const m = (((a - at) % RING_N) + RING_N) % RING_N;
  return m > RING_N / 2 ? m - RING_N : m;
}
const faces = (a: number, at = 0) => Math.abs(offFrom(a, at)) < 1e-6;
/** 三道环的缺口正不正对月光 */
export function ringsFacing(s: Rings): [boolean, boolean, boolean] {
  return [faces(s[0]), faces(s[1]), faces(s[2])];
}
/** 月光连着穿过了几道环（从外往里数）；3 = 照进玉衡 */
export function lightThrough(s: Rings): 0 | 1 | 2 | 3 {
  if (!faces(s[2])) return 0;
  if (!faces(s[1])) return 1;
  return faces(s[0]) ? 3 : 2;
}
/** 内环的缺口正在最底下：珠子露出来 */
export const pearlOut = (s: Rings): boolean => faces(s[0], LOW_AT);
/** 中环的缺口正在铜舌上头 */
export const tongueFree = (s: Rings): boolean => faces(s[1], TONGUE_AT);

/**
 * 从眼下起，最少摇几格能到 goal。返回一笔一笔的格数（正 = 逆着钟表，负 = 顺着），到不了返回 null。
 * 一圈 24 格、两段空程，状态不到两千两百个，直接宽搜。
 */
export function crankPath(s: Rings, hold: Hold, goal: (s: Rings) => boolean): number[] | null {
  const key = (r: Rings) => `${((r[0] % RING_N) + RING_N) % RING_N},${r[1] - r[0]},${r[2] - r[1]}`;
  const todo: [Rings, number[]][] = [[s, []]];
  const seen = new Set([key(s)]);
  for (const [r, path] of todo) {
    if (goal(r)) return path;
    for (const d of [1, -1]) {
      const { to, jam } = turnCrank(r, d, hold);
      if (jam || seen.has(key(to))) continue;
      seen.add(key(to));
      const last = path.length - 1;
      todo.push([to, last >= 0 && Math.sign(path[last]) === d ? [...path.slice(0, last), path[last] + d] : [...path, d]]);
    }
  }
  return null;
}

// =====================================================================
//  零件、存档
// =====================================================================

/** 五样零件，也是物品栏里的名字：璇玑（第一关带来）、曲柄、铜钩、火珠、玉衡 */
export const PARTS = ['xuanji', 'bing2', 'gou2', 'zhu2', 'heng2'] as const;
export type Part = (typeof PARTS)[number];
export const got = (p: Part) => `got_${p}`;
export const fixed = (p: Part) => `l2_on_${p}`;

/** 空位看上去怎样（悬停、提示用） */
export const GAP_NAME: Record<Part, string> = {
  xuanji: '内环当中空着一只圆座',
  bing2: '极轴外头露着一截方头',
  gou2: '银销头上有个小环',
  zhu2: '第四条龙手里空着',
  heng2: '内环上一对空卡口',
};

/** l2_start、l2_water、l2_level、l2_rings、l2_finale、got_ewer 沿用旧名；其余是「修好它」这一版的新名 */
export const L2_FLAG = {
  start: 'l2_start',
  ewer: 'got_ewer',
  water: 'l2_water', // 槽里灌了水
  level: 'l2_level', // 调平了，柱门自己弹开
  jaw: 'l2_jaw', // 闭嘴的那条龙张开了嘴
  pin: 'l2_pin', // 银销拔掉了
  tongue: 'l2_tongue', // 铜舌弹起来过，玉衡垂下了一头
  rings: 'l2_rings', // 三口对齐，月光照进玉衡
  finale: 'l2_finale',
} as const;

export const L2_SAVE = {
  screws: 'l2_screws', // number[4]
  rings: 'l2_rings3', // Rings：[内, 中, 外]（旧版的 l2_rings_at 是反着记的，另起一个名字）
} as const;

/** 通关以后停成的样子 */
export const SCREWS_DONE = [3, 3, 3, 3] as const;
export const RINGS_DONE: Rings = [0, 0, 0];
/** 通关以后这一关的全部记录（通关存档、旧档补齐用） */
export const L2_ALL: Readonly<Record<string, unknown>> = {
  ...Object.fromEntries(Object.values(L2_FLAG).map((f) => [f, true])),
  ...Object.fromEntries(PARTS.flatMap((p) => [[got(p), true], [fixed(p), true]])),
  [L2_SAVE.screws]: [...SCREWS_DONE],
  [L2_SAVE.rings]: [...RINGS_DONE],
};

type Has = (flag: string) => boolean;

/** 眼下谁还锁着 */
export function holdOf(has: Has): Hold {
  return { mid: !has(L2_FLAG.pin), outer: !has(fixed('zhu2')) };
}

/** 存值读进来先验一遍：不是这一版的数，就从开局摆起 */
export function readScrews(v: unknown, level: boolean): number[] {
  const h = Array.isArray(v) && v.length === 4 && v.every((x) => Number.isInteger(x) && x >= 0 && x <= SCREW_MAX) ? (v.slice() as number[]) : null;
  if (level) return h && isLevel(h) ? h : [...SCREWS_DONE];
  return h ?? [...SCREW_START];
}
export function readRings(v: unknown, has: Has): Rings {
  if (has(L2_FLAG.rings) || has(L2_FLAG.finale)) return RINGS_DONE;
  if (!Array.isArray(v) || !ringsValid(v)) return RING_START;
  const s = v as unknown as Rings;
  // 锁着的那道只能停在原处
  const hold = holdOf(has);
  if ((hold.mid && s[1] !== RING_START[1]) || (hold.outer && s[2] !== RING_START[2])) return RING_START;
  return s;
}

/** 以前几版第二关独有的 flag、存值、物品（九宫盘和暗屉那一版、更早的定时那一版） */
const OLD_KEYS = ['l2_tried', 'l2_luoshu', 'l2_tiles', 'got_yuheng', 'got_page', 'l2_core', 'l2_tube', 'l2_rings_at'];
const OLD_ITEMS = ['yuheng', 'page'];

/**
 * 旧档落到新关里：旧版的机关这一版换过了。通了关的算通关，补齐全部记录，后面的关照旧；
 * 做到一半的从这一关开头做起，璇玑回到手里，水壶回到案上。没有旧东西就返回 null。
 */
export function migrateL2(flags: Readonly<Record<string, unknown>>, items: readonly string[]): { flags: Record<string, unknown>; items: string[] } | null {
  const old = OLD_KEYS.some((k) => k in flags) || items.some((i) => OLD_ITEMS.includes(i));
  // 旧版对齐三口以后、转夜之前关掉的，也算走完了
  const done = !!flags[L2_FLAG.finale] || !!flags.l3_start || (old && !!flags[L2_FLAG.rings]);
  const late = done && Object.keys(L2_ALL).some((k) => !(k in flags));
  if (!old && !late) return null;
  const f: Record<string, unknown> = { ...flags };
  for (const k of OLD_KEYS) delete f[k];
  let left = items.filter((i) => !OLD_ITEMS.includes(i));
  if (done) {
    Object.assign(f, L2_ALL);
    left = left.filter((i) => i !== 'ewer' && !(PARTS as readonly string[]).includes(i));
  } else if (flags[L2_FLAG.start]) {
    for (const k of [L2_FLAG.ewer, L2_FLAG.water, L2_FLAG.level, L2_FLAG.rings, L2_SAVE.screws]) delete f[k];
    left = left.filter((i) => i !== 'ewer');
    if (f[got('xuanji')] && !left.includes('xuanji')) left.push('xuanji');
  }
  return { flags: f, items: left };
}

// =====================================================================
//  眼下能动手的地方，和每一处的三档提示
// =====================================================================

export interface L2Now {
  screws: readonly number[];
  rings: Rings;
}

export interface Task {
  id: string;
  /** 在哪个机位做。空物件的提示按玩家正看着的地方给 */
  at: string[];
  hint: [string, string, string];
}

const way = (n: number) => `${n > 0 ? '逆着' : '顺着'}钟表的方向`;
const amount = (n: number) => (Math.abs(n) > 20 ? '将近一圈' : Math.abs(n) > 13 ? '大半圈' : Math.abs(n) > 9 ? '半圈上下' : Math.abs(n) > 4 ? '小半圈' : '一点点');
/** 「逆着钟表的方向摇小半圈，再顺着钟表的方向摇一点点」 */
const crankText = (path: readonly number[] | null) => (path?.length ? path.map((n) => `${way(n)}摇${amount(n)}`).join('，再') : '就停在这儿');

/** 眼下做得了的事，照顺手的次序排。logic.check 拿它数「任何时候至少两处能动手」 */
export function openTasks(has: Has, now: L2Now): Task[] {
  const out: Task[] = [];
  const add = (id: string, at: string[], ...hint: [string, string, string]) => out.push({ id, at, hint });
  if (!has(L2_FLAG.start) || has(L2_FLAG.finale) || has(L2_FLAG.rings)) return out;
  const on = (p: Part) => has(fixed(p));
  const have = (p: Part) => has(got(p)) && !on(p);
  const hold = holdOf(has);
  const crank = on('bing2') && on('xuanji');

  // ---- 手里的璇玑
  if (!on('xuanji'))
    add('core', ['armilCore', 'armilRings'],
      '三道环的正中空着：极轴在那儿断了一截，两头各留着一只圆座。',
      '璇玑两极各有一根短轴，正好落进那两只圆座里。它就在你手上。',
      '选中璇玑，点三道环正中的空处。',
    );

  // ---- 扶正它
  if (!has(L2_FLAG.water))
    add('water', ['armilBase', 'armilDoor'],
      '整座浑仪是歪的。底下的十字槽干着，四枚红浮标沉在槽底。',
      `槽沿刻着「注水取平」：有了水，浮标漂起来，才看得出哪一头高。${has(L2_FLAG.ewer) ? '水壶已经在你手里了。' : '案角上就搁着一把水壶。'}`,
      `${has(L2_FLAG.ewer) ? '' : '拿起案角上的水壶，'}选中水壶，点底座的十字槽。`,
    );
  else if (!has(L2_FLAG.level)) {
    const { screws } = now;
    const todo: string[] = [];
    for (const [a, b] of [[0, 2], [1, 3]]) {
      const d = screws[a] - screws[b];
      if (d) todo.push(`刻着「${SCREW_NAME[d > 0 ? a : b]}」的那一头高了 ${Math.abs(d)} 格，把那根螺柱拧低 ${Math.abs(d)} 格`);
    }
    add('level', ['armilBase', 'armilDoor'],
      '十字槽四头各有一根螺柱、一枚浮标。要让四枚浮标都停在槽里的金线上。',
      '浮标总往高的一头跑。一道槽两头的两枚一起偏，高的那头拧下来，两枚都回到金线上。两道槽互不牵连。',
      todo.length ? `照眼下的样子：${todo.join('；')}。` : '对着浮标，把高的那头拧低。',
    );
  } else if (!has(got('bing2')))
    add('take-bing', ['armilDoor', 'armilBase'], '当中那根立柱上，有一扇小圆门开了。', '柱子里头立着一只曲柄。', '点立柱里的曲柄，拿出来。');
  if (have('bing2'))
    add('fix-bing', ['armilHead', 'armilRings'], '极轴穿出环外，头上是一截方的，光秃秃的。', '曲柄上的方孔，正好套那截方头。', '选中曲柄，点极轴外头那截方头。');

  // ---- 闭嘴的那条龙
  if (!has(L2_FLAG.jaw))
    add('jaw', ['armilShut', 'armilMouth'],
      '拽一拽中环上的银销：有一条闭着嘴的龙，下巴会跟着磕一下。它牙缝里露着一截铜钩的尖，托的珠子也是青的。',
      '碰一碰那颗青珠：珠子一颤，龙的下巴跟着松一条缝。',
      '按住青珠画圈，或者横着拖，一直拧到它张开嘴。',
    );
  else if (!has(got('gou2'))) add('take-gou', ['armilShut', 'armilMouth'], '龙嘴张开了，里头含着东西。', '它舌头上搁着一只铜钩。', '点龙嘴里的铜钩，拿出来。');
  if (have('gou2'))
    add('fix-gou', ['armilRings', 'armilPin', 'armilCore'], '中环上插着一根银销，把它钉死在承盘上。销头上有个小环，手指伸不进去。', '铜钩的尖，伸得进那个小环。', '选中铜钩，点中环上那根银销。');
  if (on('gou2') && !has(L2_FLAG.pin)) add('pin', ['armilRings', 'armilPin'], '铜钩已经钩住了银销。', '往外拔。', '按住铜钩往外拖，一直拖到银销脱出来。');

  // ---- 摇
  if (crank && !has(got('zhu2'))) {
    const path = crankPath(now.rings, hold, pearlOut);
    add('pearl', ['armilRings', 'armilHead'],
      path?.length ? '内环是空心的，里头有颗珠子，总往最低的地方滚。' : '珠子从内环的缺口里露出来了。',
      path?.length ? '内环上有个大缺口。珠子永远在最底下，让缺口转到那儿去。' : '缺口正在最底下，珠子就停在缺口里。',
      path?.length ? `${crankText(path)}，内环的缺口就到了最底下，珠子露出来，点它。` : '点内环缺口里的珠子，拿起来。',
    );
  }
  if (have('zhu2'))
    add('fix-zhu', ['armilFour'], '四条龙，三条手里有珠子。剩下那条抬着一只空爪。', '它那根铜轴两头都是爪：这头空着翘起来，那头就死死攥着外环。', '选中火珠，点那只空着的爪子。');
  if (crank && has(L2_FLAG.pin) && !has(L2_FLAG.tongue)) {
    const path = crankPath(now.rings, hold, tongueFree);
    add('tongue', ['armilRings', 'armilTray'],
      '玉衡卡在承盘底下，一片铜舌扣着它。',
      '铜舌从承盘里穿上来，被中环压着，只在盘边露出一片镶绿的铜叶。中环的缺口要是正对着那片铜叶，就压不住了。',
      `${crankText(path)}，中环的缺口就对上了那片镶绿的铜叶。`,
    );
  }
  if (has(L2_FLAG.tongue) && !has(got('heng2'))) add('heng', ['armilTray'], '玉衡垂下一头来了。', '它从承盘底下能抽出来。', '转到承盘底下，按住玉衡，顺着管子拖。');
  if (have('heng2'))
    add('fix-heng', ['armilRings', 'armilCore'], '玉衡是一支空心的玉管，两头都通着。', '内环里侧一上一下对着两只空卡口，正好卡住它的两头。', '选中玉衡，点内环当中的璇玑。');

  // ---- 月光穿环
  if (crank && on('heng2') && !hold.mid && !hold.outer) {
    const path = crankPath(now.rings, FREE, (s) => lightThrough(s) === 3) ?? [];
    const first = path.length ? turnCrank(now.rings, path[0]).to : now.rings;
    const was = ringsFacing(now.rings);
    const hit = ringsFacing(first).map((v, i) => v && (!was[i] || first[i] !== now.rings[i]));
    const who = RING_NAME[hit[2] ? 2 : hit[1] ? 1 : 0];
    add('moon', ['armilRings'],
      '三道环各缺一口。月光要连过三个缺口，才照得进玉衡。',
      '曲柄只带内环，内环带中环，中环带外环。先对里面的没用：接着去带外面的，里面又走开了。从最外面那道对起，每对好一道，就往回摇。',
      path.length ? `${way(path[0])}摇，一直摇到${who}的缺口正对着月光，停。` : '三个缺口都对上了。',
    );
  }
  return out;
}

/** 提示：正看着的地方有事做，先说那一处；没有，就说眼下最前头的一件 */
export function hintsL2(has: Has, now: L2Now, view = ''): string[] {
  const tasks = openTasks(has, now);
  const t = tasks.find((o) => o.at.includes(view)) ?? tasks[0];
  return t ? [...t.hint] : [];
}
