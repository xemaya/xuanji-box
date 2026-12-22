import { CHAPTERS } from './chapters';
import { L4_FLAG, L4_SAVE, SOLVED } from './level4/logic';
import { SAVE_KEY, SAVE_VERSION, State, saveStore } from './ctx';
import { isLevel, L2_FLAG, L2_SAVE, luoshuSolved } from './level2/logic';
import { BARS_DONE, gateOpen, L3_FLAG, L3_SAVE, POTS_DONE, potsSolved, SYNC_DONE, syncSolved } from './level3/logic';
import { BI, BI_ANSWER, done as l5Done, L5_FLAG, L5_SAVE, MEN, MEN_ANSWER } from './level5/logic';
import { L6_FLAG, L6_SAVE } from './level6/logic';
import { L7_FLAG, L7_ITEM } from './level7/logic';
import { KEY_TARGET, LOCK_RINGS, solveTrain, trace, type PegId } from './puzzles/logic';

/**
 * 测试用的选关（标题页的选关钮、地址参数 ?level=N）。
 *
 * 不手搓关中的状态：每一关都从「上一关刚通关」的存档进，再走游戏自己的进关路径
 * （第一关清档从开场走，第二关 ctx.startL2()，第三关 ctx.startL3()）。
 * 通关存档按真玩到通关时会有的 flag 写全——各机关读档只看 flag 落到解开的样子，
 * 转轮、齿轮、龟甲、钥齿、三环、螺柱、九宫这些值照各关 logic.ts 的目标补上，
 * 免得跳进来看到「门开了、机关还乱着」，或龛里还摆着早该拿走的东西。
 */

export const LEVELS = CHAPTERS;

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
    [L2_FLAG.core]: true,
    [L2_FLAG.tube]: true,
    [L2_SAVE.rings]: [0, 0, 0],
    [L2_FLAG.rings]: true,
    [L2_FLAG.finale]: true,
  },
  items: ['lens', 'page'],
};

/** 第三关通关：小样走到日出、晨光照上案面；手里只有透光镜 */
const L3_DONE: Save = {
  flags: {
    ...L2_DONE.flags,
    [L3_FLAG.start]: true,
    [L3_FLAG.note]: true,
    [L3_SAVE.bars]: [...BARS_DONE],
    [L3_FLAG.gate]: true,
    [L3_SAVE.pots]: [...POTS_DONE],
    [L3_FLAG.pots]: true,
    [L3_SAVE.sync]: [...SYNC_DONE],
    [L3_FLAG.sync]: true,
    [L3_FLAG.finale]: true,
  },
  items: ['lens'],
};

/** 木人修好、鼓车挂上、车自己走到窗下；剩下的齿轮和木楔都留在车棚里。 */
const L4_DONE: Save = {
  flags: {
    ...L3_DONE.flags,
    ...Object.fromEntries(Object.values(L4_FLAG).map(k => [k, true])),
    [L4_SAVE.state]: { ...SOLVED, gear: { ...SOLVED.gear } },
  },
  items: ['lens'],
};

/** 第五关通关：屏门开、合璧、读过师父那一条、收回透光镜。 */
const L5_DONE: Save = {
  flags: {
    ...L4_DONE.flags,
    [L5_FLAG.start]: true,
    [L5_FLAG.tou]: true,
    [L5_SAVE.men]: MEN_ANSWER,
    [L5_FLAG.men]: true,
    [L5_FLAG.zhao]: true,
    [L5_SAVE.bi]: BI_ANSWER.map(([seat, f]) => [seat, f]),
    l5_light: true, l5_focused: true,
    [L5_FLAG.bi]: true,
    [L5_FLAG.note]: true,
    [L5_FLAG.finale]: true,
  },
  items: ['lens'],
};

/**
 * 第六关通关：玉磬挂在架上、师父的铜管立在案心；手里只有透光镜（第七关测试用）。
 * 从第五关通关展开（2026-12-10 主 session 定）：真玩家一路玩过来，存档里有第五关，师父那两面镜子还留在镜台上；原来从第四关替身展开，第六到八关的测试都没走过这条路。
 */
const L6_DONE: Save = {
  flags: {
    ...L5_DONE.flags,
    [L6_FLAG.start]: true,
    [L6_FLAG.side]: true,
    [L6_SAVE.heard]: 4095,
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
  const s = n === 2 ? L1_DONE : n === 3 ? L2_DONE : n === 5 ? L4_DONE : n === 6 ? L5_DONE : n === 7 ? L6_DONE : n === 8 ? L7_DONE : L3_DONE;
  try {
    saveStore().setItem(SAVE_KEY, JSON.stringify({ v: SAVE_VERSION, flags: s.flags, items: s.items }));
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
    !gateOpen(BARS_DONE) && '水闸',
    !potsSolved(POTS_DONE) && '星壶',
    !syncSolved(SYNC_DONE) && '对时',
    !l5Done(MEN, MEN_ANSWER) && '屏门',
    !l5Done(BI, BI_ANSWER) && '合璧',
  ].filter(Boolean);
  if (bad.length) console.error(`levelSaves：通关存档里的${bad.join('、')}不再是解，照 logic.ts 改`);
}
