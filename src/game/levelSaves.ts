import { SAVE_KEY, SAVE_VERSION, State } from './ctx';
import { CLOCK_TARGET, isLevel, L2_FLAG, L2_SAVE, luoshuSolved } from './level2/logic';
import { DATE_TARGET, GUA_TARGET, L3_FLAG, L3_SAVE, potsSolved, syncSolved, xiaoxiSolved } from './level3/logic';
import { BI, BI_ANSWER, done as l5Done, L5_FLAG, L5_SAVE, MEN } from './level5/logic';
import { L6_FLAG, L6_SAVE } from './level6/logic';
import { L7_FLAG, L7_ITEM } from './level7/logic';
import { KEY_TARGET, LOCK_RINGS, solveTrain, trace, type PegId } from './puzzles/logic';

/**
 * 测试用的选关（标题页的选关钮、地址参数 ?level=N）。
 *
 * 不手搓关中的状态：每一关都从「上一关刚通关」的存档进，再走游戏自己的进关路径
 * （第一关清档从开场走，第二关 ctx.startL2()，第三关 ctx.startL3()）。
 * 通关存档按真玩到通关时会有的 flag 写全——各机关读档只看 flag 落到解开的样子，
 * 转轮、齿轮、龟甲、钥齿、三环、螺柱、九宫、两环这些值照各关 logic.ts 的目标补上，
 * 免得跳进来看到「门开了、机关还乱着」，或龛里还摆着早该拿走的东西。
 */

export const LEVELS = [
  { n: 1, label: '第一关', name: '启椟' },
  { n: 2, label: '第二关', name: '玉衡' },
  { n: 3, label: '第三关', name: '天枢' },
  { n: 4, label: '第四关', name: '司南' },
  { n: 5, label: '第五关', name: '昭明' },
  { n: 6, label: '第六关', name: '律吕' },
  { n: 7, label: '第七关', name: '机心' },
  { n: 8, label: '第八关', name: '尘封' },
] as const;

/** ?level= 的值 → 关号；不认识的当没给 */
export function levelParam(v: string | null): number | null {
  const n = Number(v);
  return LEVELS.some((l) => l.n === n) ? n : null;
}

interface Save {
  flags: Record<string, unknown>;
  items: string[];
}

// 第一关的解（DEV 下在文件末尾对着 logic.ts 核一遍）
const GEARS: Record<'L' | 'M' | 'S', PegId> = { L: 'A', M: 'C', S: 'B' };
/** 龟甲七片的转数：一组通到尾的解，没走到的两片（西北、东南）留在开局的样子 */
const SHELL = [3, 4, 5, 5, 4, 5, 1];
const RINGS_ALIGNED = [0, 0, 0];
// 第二关的解
const SCREWS = [3, 4, 3, 4];
const LUOSHU = [4, 9, 2, 3, 5, 7, 8, 1, 6];

/** 第一关通关：匣顶终章摆着，玉璧已经放进天心；四张笺都还在物品栏，钥匙、曲柄、齿轮、玉璧都用掉了 */
const L1_DONE: Save = {
  flags: {
    got_letter: true,
    // 朱雀面：两根铜闩拨开、暗屉拉出，拿了透光镜和第二张笺
    bolt_0: true,
    bolt_1: true,
    drawer_open: true,
    got_lens: true,
    got_note2: true,
    // 青龙面
    lock_rings: LOCK_RINGS.map((r) => r.target),
    seal_left: true,
    got_crank: true,
    got_gear: true,
    // 白虎面
    gears: { ...GEARS },
    crank_in: true,
    seal_right: true,
    got_key: true,
    got_jadeA: true,
    // 玄武面
    shell_rot: [...SHELL],
    seal_back: true,
    got_jadeB: true,
    // 朱雀门
    keyTeeth: [...KEY_TARGET],
    seal_front: true,
    got_note3: true,
    // 匣顶
    got_jade: true,
    ring_steps: [...RINGS_ALIGNED],
    rings_top: true,
    finale: true,
  },
  items: ['letter', 'lens', 'note2', 'note3'],
};

/** 第二关通关：浑仪终章的星空摆着；进第二关时物品栏只留本关用得上的，通关时手里是透光镜和残页 */
const L2_DONE: Save = {
  flags: {
    ...L1_DONE.flags,
    [L2_FLAG.start]: true,
    got_xuanji: true,
    [L2_FLAG.ewer]: true,
    [L2_FLAG.water]: true,
    [L2_SAVE.screws]: [...SCREWS],
    [L2_FLAG.level]: true,
    [L2_SAVE.tiles]: [...LUOSHU],
    [L2_FLAG.luoshu]: true,
    [L2_FLAG.yuheng]: true,
    [L2_FLAG.page]: true,
    [L2_FLAG.doukou]: true,
    [L2_FLAG.core]: true,
    [L2_FLAG.tube]: true,
    [L2_FLAG.pole]: true,
    [L2_SAVE.lv]: CLOCK_TARGET[0],
    [L2_SAVE.chen]: CLOCK_TARGET[1],
    [L2_FLAG.time]: true,
    [L2_FLAG.found]: true,
    [L2_SAVE.crank]: 0,
    [L2_FLAG.finale]: true,
  },
  items: ['lens', 'page'],
};

// 第三关的解
const POTS = [6, 4, 2];
const SYNC = [0, 0, 1, 1] as const;
const SEATS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

/** 第三关通关：小样走到平旦、晨光照上案面；手里是透光镜和钞本（卦牌都归了座） */
const L3_DONE: Save = {
  flags: {
    ...L2_DONE.flags,
    [L3_FLAG.start]: true,
    [L3_FLAG.book]: true,
    [L3_FLAG.diary]: true,
    [L3_FLAG.calendar]: true,
    [L3_FLAG.poem]: true,
    [L3_SAVE.gua]: [...GUA_TARGET],
    [L3_FLAG.gua]: true,
    [L3_FLAG.tiles]: true,
    [L3_SAVE.pots]: [...POTS],
    [L3_FLAG.pots]: true,
    [L3_SAVE.sync]: [...SYNC],
    [L3_FLAG.sync]: true,
    [L3_SAVE.seats]: [...SEATS],
    [L3_FLAG.xiaoxi]: true,
    [L3_SAVE.date]: [...DATE_TARGET],
    [L3_FLAG.date]: true,
    [L3_FLAG.finale]: true,
  },
  items: ['lens', 'chaoben'],
};

/**
 * 第六关测试用：第五关还没做、第四关的通关存档还没写进这里，先用「第三关通关 + 第四关开过、通了」顶一下
 * （第四关读档按 l4_finale 摆它的终幕，第六关开关时 ctx.l4.dormant() 收掉）。第四、五关的通关存档写好以后换掉。
 */
const L4_DONE_STUB: Save = { flags: { ...L3_DONE.flags, l4_start: true, l4_finale: true }, items: ['lens'] };

/** 第五关通关：屏门开、合璧、读过师父那一条、收回透光镜；师父的两面镜子留在镜台上，手里只有透光镜（第六关测试用；第四关那段还是上面的替身） */
const L5_MEN_ST: [number, number][] = [
  [5, 2],
  [0, 0],
];
const L5_DONE: Save = {
  flags: {
    ...L4_DONE_STUB.flags,
    [L5_FLAG.start]: true,
    [L5_FLAG.tou]: true,
    [L5_SAVE.men]: L5_MEN_ST,
    [L5_FLAG.men]: true,
    [L5_FLAG.zhao]: true,
    [L5_SAVE.bi]: BI_ANSWER.map(([seat, f]) => [seat, f]),
    [L5_FLAG.bi]: true,
    [L5_FLAG.note]: true,
    [L5_FLAG.finale]: true,
  },
  items: ['lens'],
};

/**
 * 第六关通关：谱牍还回几上、特磬挂在架上、黄钟管立在案心；手里只有透光镜（第七关测试用）。
 * 从第五关通关展开（2026-12-10 主 session 定）：真玩家一路玩过来，存档里有第五关，师父那两面镜子还留在镜台上；原来从第四关替身展开，第六到八关的测试都没走过这条路。第四关那段还是上面的替身
 */
const L6_DONE: Save = {
  flags: {
    ...L5_DONE.flags,
    [L6_FLAG.start]: true,
    [L6_FLAG.slip]: true,
    [L6_FLAG.back]: true,
    [L6_FLAG.side]: true,
    [L6_SAVE.sides]: 63,
    [L6_FLAG.shu]: true,
    [L6_FLAG.qingGot]: true,
    [L6_FLAG.qing]: true,
    [L6_FLAG.sheng]: true,
    [L6_FLAG.finale]: true,
  },
  items: ['lens'],
};

/** 第七关通关：五脏合会、歌了、舞了、木心取出，铜人朝西窗伸着手、日落；手里是透光镜和木心（第八关测试用） */
const L7_DONE: Save = {
  flags: {
    ...L6_DONE.flags,
    [L7_FLAG.start]: true,
    [L7_FLAG.hehui]: true,
    [L7_FLAG.liu]: true,
    [L7_FLAG.wu]: true,
    [L7_FLAG.xin]: true,
    [L7_FLAG.finale]: true,
  },
  items: ['lens', L7_ITEM.xin],
};

/** 把存档写成「第 n 关开局前」：第一关清档，后面的关写上一关刚通关的存档 */
export function writeLevelSave(n: number): void {
  if (n <= 1) return State.clear();
  const s = n === 2 ? L1_DONE : n === 3 ? L2_DONE : n === 5 ? L4_DONE_STUB : n === 6 ? L5_DONE : n === 7 ? L6_DONE : n === 8 ? L7_DONE : L3_DONE;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: SAVE_VERSION, flags: s.flags, items: s.items }));
  } catch {
    /* 存不了就照旧读档 */
  }
}

// 谜题数据改了、这里的解没跟上：开发时就在控制台上叫出来
if (import.meta.env.DEV) {
  const bad = [
    !solveTrain(GEARS).reaches && '齿轮',
    !trace(SHELL).done && '龟甲',
    !isLevel(SCREWS) && '螺柱',
    !luoshuSolved(LUOSHU) && '九宫',
    !potsSolved(POTS) && '星壶',
    !syncSolved(SYNC) && '对时',
    !xiaoxiSolved(SEATS) && '卦牌',
    !l5Done(MEN, L5_MEN_ST) && '屏门',
    !l5Done(BI, BI_ANSWER) && '合璧',
  ].filter(Boolean);
  if (bad.length) console.error(`levelSaves：通关存档里的${bad.join('、')}不再是解，照 logic.ts 改`);
}
