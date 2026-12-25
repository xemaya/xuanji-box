/**
 * 第八关《尘封》（终章）的纯逻辑：没有 three、没有 DOM。场景（level8.ts 和 base8、seats8、trips8、show8）、
 * 求解器、自检（docs/levels/L8/logic.check.mjs）都从这里取数。设计见 docs/levels/L8/DESIGN.md「2026-12-24 修好它」。
 *
 * 匣底还有一层，六个空座。前六关的六件器物各交一件信物，嵌回去一件，匣子多活一截，正好带开下一座。
 * 三个座一开头就敞着，另外三个各由前头一件带开：
 *   火珠 → 灯亮到北面，铜莲张开 → 玉鸟
 *   齿轮 → 转着它让开滑板     → 金钉
 *   画片 → 拨到窗口，月色到正面 → 护心镜
 */

type Has = (flag: string) => boolean;

// =====================================================================
//  六件信物、六个座
// =====================================================================

/** 火珠、齿轮、画片、玉鸟、金钉、护心镜：也是物品栏里的 id */
export const PARTS = ['zhu8', 'chi8', 'yue8', 'niao8', 'ding8', 'jing8'] as const;
export type Part = (typeof PARTS)[number];
export const got = (p: Part) => `got_${p}`;
export const fixed = (p: Part) => `l8_on_${p}`;
/** 那件器物已经动过，信物递出来了 */
export const acted = (p: Part) => `l8_act_${p}`;

export interface Seat8 {
  /** 物品栏里的名字 */
  name: string;
  /** 哪一关的器物交出来的 */
  from: number;
  /** 器物的叫法、它的机位 */
  home: string;
  view: string;
  /** 座在哪个机位看得见 */
  seat: string;
  /** 空座的说法（悬停时显示） */
  gap: string;
  /** 空着手点它 */
  miss: string;
  /** 拿着这一件点错了座 */
  wrong: string;
}

/** l8_start、l8_feng、l8_finale 沿用旧名（main.ts、第一关都认）；其余是「修好它」这一版的新名 */
export const L8_FLAG = {
  start: 'l8_start',
  key: 'l8_key', // 钥匙转过了，匣子升起来了
  gear: 'l8_gear', // 齿轮转到头，滑板让开了
  moon: 'l8_moon', // 满月到了窗口，正面的盖子开了
  heart: 'l8_heart', // 木心还给铜人了
  lock: 'l8_lock', // 护心镜拧到头，镜托升起来了
  lens: 'l8_lens', // 透光镜放上去了
  star: 'l8_star', // 顶上的星和铜钉对上了
  show: 'l8_show', // 满屋一起动，看过一圈了
  feng: 'l8_feng', // 匣子合上了
  finale: 'l8_finale', // 点灯
} as const;

export const SEATS: Readonly<Record<Part, Seat8>> = {
  zhu8: {
    name: '火珠', from: 2, home: '浑仪', view: 'yi8', seat: 'zuo_e',
    gap: '空着的小圆窝', miss: '一圈小铜爪，围着一个圆窝，空着。', wrong: '火珠是圆的，这里放不住。',
  },
  chi8: {
    name: '齿轮', from: 4, home: '指南车', view: 'che8', seat: 'zuo_s',
    gap: '空着的圆轴', miss: '一根圆轴，空着。左右两只轮子挨不着。', wrong: '齿轮要套在轴上。这里没有轴。',
  },
  yue8: {
    name: '满月画片', from: 3, home: '水钟', view: 'xy8', seat: 'zuo_w',
    gap: '圆盘边上的缺口', miss: '圆盘上一圈月亮，缺了一片。', wrong: '画片是薄薄一片，这里没有缝能插。',
  },
  niao8: {
    name: '玉鸟', from: 5, home: '镜奁', view: 'jing8', seat: 'zuo_n',
    gap: '一只鸟的凹印', miss: '莲花心里一个浅浅的凹印，是一只鸟的样子，空着。', wrong: '玉鸟搁不下。它要的是一只鸟的凹印。',
  },
  ding8: {
    name: '金钉', from: 6, home: '钟架', view: 'zhong8', seat: 'zuo_s',
    gap: '小方眼', miss: '一个小方眼，空着。后头露着一只带刺的小铜筒。', wrong: '金钉的脚是方的，这里插不进去。',
  },
  jing8: {
    name: '护心镜', from: 7, home: '铜人', view: 'ren8', seat: 'zuo_s',
    gap: '空着的大圆座', miss: '一个大圆座，空着，边上两道卡口。', wrong: '护心镜太大，这里放不下。',
  },
};

/** 这个座露出来了没有 */
export function seatOpen(p: Part, has: Has): boolean {
  if (!has(L8_FLAG.key)) return false;
  if (p === 'niao8') return has(fixed('zhu8'));
  if (p === 'ding8') return has(L8_FLAG.gear);
  if (p === 'jing8') return has(L8_FLAG.moon);
  return true;
}
export const missing = (has: Has): Part[] => PARTS.filter((p) => !has(fixed(p)));
export const whole = (has: Has): boolean => missing(has).length === 0;

// =====================================================================
//  装上以后还要动手的三件：转齿轮、拨月亮、拧护心镜
// =====================================================================

/** 玩家那只齿轮要转几圈，滑板才全让开。往哪边转都行：顺着钟表转记正数，滑板往右让；逆着转记负数，往左让 */
export const GEAR_TURNS = 1.25;
/** 画片装在盘子最底下，窗口在最上头：转半圈（度） */
export const MOON_START = 180;
/** 护心镜装上去是倒着的，拧半圈才正（度） */
export const LOCK_START = 180;
/** 快对准了轻轻吸住（度） */
export const SNAP = 12;

/** 把角度收进 (−180, 180] */
export const wrapDeg = (a: number) => {
  const r = (((a + 180) % 360) + 360) % 360 - 180;
  return r === -180 ? 180 : r;
};
/** 靠近 0 度时被吸过去：窗里头是 0，窗外照原样，边上连得上 */
export function pull(deg: number, snap = SNAP): number {
  const a = wrapDeg(deg);
  const d = Math.abs(a);
  if (d >= snap) return a;
  const k = d / snap;
  return a * k * k;
}
export const home0 = (deg: number, snap = SNAP) => Math.abs(wrapDeg(deg)) < snap;
/**
 * 透光镜刚放上去，顶上的星和铜钉错开多少（度）；差多少以内算对上。
 * 路过不算：手慢到每秒 SKY_SLOW 度以下、停住或者松开，才吸住。
 * 只会点的人，点一下转 SKY_STEP 度：比吸得住的那一段窄，不会从上头跨过去。
 */
export const SKY_START = 112;
export const SKY_SNAP = 8;
export const SKY_SLOW = 30;
export const SKY_STEP = 15;

/** 身上带着东西、却空着手点一处空位：头一回只说那儿长什么样，再点一次才说这一句（各关都一样，见 repair.ts 的 addGap） */
export const PICK = '要拿东西试，先在右侧点它，再点这里。';

export const L8_SAVE = {
  gear: 'l8_gear_at', // −GEAR_TURNS … GEAR_TURNS
  moon: 'l8_moon_at', // 度，0 = 满月正在窗口里
  lock: 'l8_lock_at', // 度，0 = 拧正了
  sky: 'l8_sky_at', // 度，0 = 光点全压在钉上
} as const;

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
type Get = <T>(k: string, d: T) => T;
export interface L8Now {
  gear: number;
  moon: number;
  lock: number;
  sky: number;
}
/** 存值读进来先验一遍；已经转到头的照 flag 摆 */
export function readNow(has: Has, get: Get): L8Now {
  const turned = num(get<unknown>(L8_SAVE.gear, 0), -GEAR_TURNS, GEAR_TURNS, 0);
  return {
    gear: has(L8_FLAG.gear) ? (turned < 0 ? -GEAR_TURNS : GEAR_TURNS) : has(fixed('chi8')) ? Math.max(-GEAR_TURNS * 0.96, Math.min(GEAR_TURNS * 0.96, turned)) : 0,
    moon: has(L8_FLAG.moon) ? 0 : has(fixed('yue8')) ? num(get<unknown>(L8_SAVE.moon, MOON_START), -180, 180, MOON_START) : MOON_START,
    lock: has(L8_FLAG.lock) ? 0 : has(fixed('jing8')) ? num(get<unknown>(L8_SAVE.lock, LOCK_START), -180, 180, LOCK_START) : LOCK_START,
    sky: has(L8_FLAG.star) ? 0 : num(get<unknown>(L8_SAVE.sky, SKY_START), -180, 180, SKY_START),
  };
}

// =====================================================================
//  存档
// =====================================================================

/** 通关以后这一关的全部记录 */
export const L8_ALL: Readonly<Record<string, unknown>> = {
  ...Object.fromEntries(Object.values(L8_FLAG).map((f) => [f, true])),
  ...Object.fromEntries(PARTS.flatMap((p) => [[acted(p), true], [got(p), true], [fixed(p), true]])),
  [L8_SAVE.gear]: GEAR_TURNS,
  [L8_SAVE.moon]: 0,
  [L8_SAVE.lock]: 0,
  [L8_SAVE.sky]: 0,
};
/** 第八关开局手里的东西 */
export const L8_ITEMS = ['lens', 'muxin'] as const;
/** 上一版（看月走夜、铜人托镜、铜盘对星）的记录 */
const OLD_KEYS = ['l8_xin', 'l8_plate', 'l8_zhao', 'l8_di', 'l8_pose', 'l8_nights', 'l8_map_angle', 'l8_identified', 'l8_choice'];

/**
 * 旧档落到新关里：旧版的走法这一版都没有了。通了关的算通关，补齐全部记录；停在半路的从这一关开头做起，镜子和木心还在手里。
 * 没有旧东西就返回 null。
 */
export function migrateL8(flags: Readonly<Record<string, unknown>>, items: readonly string[]): { flags: Record<string, unknown>; items: string[] } | null {
  if (!flags[L8_FLAG.start]) return null;
  // 看过满屋一起动、还没合匣的档：那时候没有「对上星」这一手，算对过了
  if (flags[L8_FLAG.show] && !flags[L8_FLAG.star] && !flags[L8_FLAG.finale]) return { flags: { ...flags, [L8_FLAG.star]: true, [L8_SAVE.sky]: 0 }, items: [...items] };
  const done = !!flags[L8_FLAG.finale];
  const old = OLD_KEYS.some((k) => k in flags);
  const late = done ? Object.keys(L8_ALL).some((k) => !(k in flags)) : !!flags[L8_FLAG.feng] && !flags[L8_FLAG.show];
  if (!old && !late) return null;
  const f: Record<string, unknown> = { ...flags };
  for (const k of [...OLD_KEYS, ...Object.keys(L8_ALL)]) delete f[k];
  f[L8_FLAG.start] = true;
  if (done) return { flags: { ...f, ...L8_ALL }, items: items.filter((i) => !(L8_ITEMS as readonly string[]).includes(i) && !(PARTS as readonly string[]).includes(i)) };
  return { flags: f, items: [...L8_ITEMS] };
}

// =====================================================================
//  眼下能动手的地方，和每一处的三档提示
// =====================================================================

export interface Task {
  id: string;
  /** 在哪个机位做。提示按玩家正看着的地方给 */
  at: string[];
  hint: [string, string, string];
  /** 站在这个机位（器物跟前）时，另换一套说法 */
  here?: [string, string, string];
}

/** 还没认出是谁家的（第二档）：说一件玩家在它身上做过、见过的事，不报名字 */
const WHO: Readonly<Record<Part, string>> = {
  zhu8: '想想哪一件器物肚里，滚着一颗珠子。',
  chi8: '想想哪一件器物，修好以后还多出一个零件。',
  yue8: '想想哪一件器物上，月亮一幅一幅地走。',
  niao8: '想想哪一件器物，掀开盖子，里头藏着一片荷叶。',
  ding8: '想想哪一件器物，一敲就喷灰。',
  jing8: '你手里那颗木心，是谁的？',
};
/** 已经站在它跟前：怎么让它把信物交出来 */
const HERE: Readonly<Record<Part, [string, string, string]>> = {
  zhu8: ['内环底下透着一点红光。', '珠子在环肚里，环上只有一道缺口。', '按住内环转，让缺口停在最底下，火珠就滚出来。'],
  chi8: ['车尾底箱的锁舌扣着。', '鼓一响，锁舌就跳；车一走，鼓就响。', '按住车，往前推一把。'],
  yue8: ['木人举着一块空牌，等着一幅画。', '匣底那圈月亮，缺的是哪一片？', '拨画轮，让满月停在指针底下。'],
  niao8: ['门和抽屉都合着，盖子没有锁。', '盖子掀得开。', '按住盖子往上拖，掀过一条缝它自己就开。'],
  ding8: ['一枚金钉塞在管口里。敲哪口钟，哪根管喷灰。', '塞着的是最长的那根管。管子越长，配的钟越大。', '敲最大的那口钟。'],
  jing8: ['铜人胸口空着一格。', '你手里有它的心。', '选中木心，点铜人胸口；它会解下护心镜递给你。'],
};
/** 装回去的一句（第三档） */
const PUT: Readonly<Record<Part, string>> = {
  zhu8: '选中火珠，点匣子东面的小圆窝，把它按进去。',
  chi8: '选中齿轮，点匣子正面左边那根空轴。',
  yue8: '选中满月画片，点匣子西面圆盘底下的缺口。',
  niao8: '选中玉鸟，点匣子北面的莲花心。',
  ding8: '选中金钉，点匣子正面右边的小方眼，把它按进去。',
  jing8: '选中护心镜，点匣子正面当中的大圆座。',
};
const SIDE: Readonly<Record<string, string>> = { zuo_e: '东面', zuo_s: '正面', zuo_w: '西面', zuo_n: '北面' };

/** 眼下做得了的事，照顺手的次序排。logic.check 拿它数「任何时候至少两处能动手」 */
export function openTasks(has: Has, now: L8Now): Task[] {
  const F = L8_FLAG;
  const out: Task[] = [];
  const add = (id: string, at: string[], ...hint: [string, string, string]) => out.push({ id, at, hint });
  if (!has(F.start) || has(F.finale)) return out;
  if (!has(F.key)) {
    add('key', ['xia8', 'suo8'], '师父信末添了一行朱笔：匣底还有一层。', '钥匙还插在正面的锁上。', '按住正面锁上的钥匙，转半圈。');
    return out;
  }
  const have = (p: Part) => has(got(p)) && !has(fixed(p));

  // ---- 手里有的先装，装上了要转的接着转
  for (const p of PARTS)
    if (have(p) && seatOpen(p, has)) add(`fix-${p}`, [SEATS[p].seat], `手里的${SEATS[p].name}，匣底有一处正好放得下它。`, `在匣子的${SIDE[SEATS[p].seat]}：${SEATS[p].gap}。`, PUT[p]);
  if (has(fixed('chi8')) && !has(F.gear))
    add('gear', ['zuo_s'], '齿轮装上了，左右两只都跟着它走。', '转它，正面右边那块滑板就让开。', `按住哪一只齿轮都行，绕着它画圈，往哪边转都可以。当中那只还差${Math.abs(now.gear) < 0.5 ? '一圈' : '半圈'}上下。`);
  if (has(fixed('yue8')) && !has(F.moon))
    add('moon', ['zuo_w'], '圆盘顶上开着一扇小窗，露出来的月亮还不圆。', '把满月转到小窗里。', `按住圆盘，转${Math.abs(now.moon) > 120 ? '半圈' : '一小半圈'}，让满月停在最顶上的小窗里。`);
  if (has(fixed('jing8')) && !has(F.lock))
    add('lock', ['zuo_s'], '护心镜放进去了，还没咬住。', '镜边嵌着一颗亮珠，座顶上刻着一个缺口。', `按住护心镜，转${Math.abs(now.lock) > 120 ? '半圈' : '一小半圈'}，让亮珠落进顶上的缺口。`);

  // ---- 还没到手的：座露出来的在前
  const want = PARTS.filter((p) => !has(got(p)));
  for (const p of [...want.filter((q) => seatOpen(q, has)), ...want.filter((q) => !seatOpen(q, has))]) {
    const s = SEATS[p];
    const seen = seatOpen(p, has);
    if (has(acted(p))) add(`take-${p}`, [s.view], `${s.home}把东西递出来了。`, `是${s.name}。`, `点${s.name}，拿走。`);
    else {
      add(`act-${p}`, seen ? [s.seat, s.view] : [s.view], seen ? `${s.miss}屋里有一处会轻轻应一声。` : '屋里还有器物能再动一次。', WHO[p], `在书斋里点${s.home}，走到跟前。${HERE[p][2]}`);
      out[out.length - 1].here = HERE[p];
    }
  }

  // ---- 六件齐了
  if (whole(has) && has(F.lock)) {
    if (!has(F.lens)) add('lens', ['tian8', 'xia8'], '匣顶升起一只空镜托。', '你手里还有一面镜子。', '选中透光镜，点匣顶的镜托。');
    else if (!has(F.star))
      add('sky', ['wang8', 'tian8'], '光点和顶上的铜钉，像是同一幅图。', '它们错开了一个角度。镜托的环能转。', `按住镜托的环，${now.sky > 0 ? '逆' : '顺'}着钟表的方向转，让光点落到铜钉上。`);
    else if (!has(F.feng)) add('feng', ['xing8', 'tian8', 'xia8'], '想看多久都行。', '月亮快过去了，匣子该合上了。', '点顶上那颗星，或者点镜托、点匣子，它就往回落。');
    else add('deng', ['xia8'], '屋里只剩月光。', '案头有一支没点的蜡烛。', '点匣子旁边的蜡烛。');
  }
  return out;
}

/** 提示：正看着的地方有事做，先说那一处；没有，就说眼下最前头的一件 */
export function hintsL8(has: Has, now: L8Now, view = ''): string[] {
  const tasks = openTasks(has, now);
  const p = PARTS.find((o) => view === SEATS[o].view || view === `${SEATS[o].view}_n`);
  const at = p ? SEATS[p].view : view;
  const t = tasks.find((o) => o.at.includes(at)) ?? tasks[0];
  return t ? [...((p && t.id === `act-${p}` && t.here) || t.hint)] : [];
}
