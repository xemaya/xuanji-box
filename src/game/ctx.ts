import type * as THREE from 'three';
import type { Sfx } from '../engine/audio';
import type { Input, Interactable } from '../engine/interact';
import type { Rig } from '../engine/rig';
import type { Stage } from '../engine/stage';
import type { Hud } from '../ui/hud';
import type { Inventory } from './inventory';
import type { LensLayer, Mats } from './mats';
import type { Seals } from './box';
import type { Figure } from './level7/figure7';

// 匣体尺寸（单位随意，约等于分米）
export const W = 4.4;
export const H = 2.8;
export const D = 3.4;
export const FOOT = 0.42;
export const LID = 0.22;
export const INSET = 0.05;
export const YC = FOOT + H / 2;
export const YTOP = FOOT + H;
/** 各面可见面板的尺寸 */
export const FACE = {
  front: [4.0, 2.4],
  back: [4.0, 2.4],
  left: [3.0, 2.4],
  right: [3.0, 2.4],
  top: [4.0, 3.0],
} as const;

export type FaceId = keyof typeof FACE;
export const SEAL_ORDER: FaceId[] = ['left', 'right', 'back', 'front'];

export const SAVE_KEY = 'xuanji-box-save-v1';
// 标题页重游用本标签页独立的暂存。刷新仍能接着玩，回卷首时正篇的谜题和物品原封不动。
export let replay = typeof location !== 'undefined' && new URLSearchParams(location.search).has('replay');
export function enterReplay() { replay = true; }
export const saveStore = () => replay ? sessionStorage : localStorage;
const KEY = SAVE_KEY;
export function goHome() {
  const u = new URL(location.href);
  for (const key of ['play', 'replay', 'level']) u.searchParams.delete(key);
  location.replace(u);
}
/**
 * 存档格式版本。
 * 2：砍掉了原第四关《卧游》——老存档里它留下的 flag 与物品在读档时清掉。
 * 3：第三关《漏刻》重做成《水运》——旧漏刻的 flag、漏箭物品清掉；旧漏刻通关留下的 l3_finale 也清掉
 *    （新版的结局一定先有 l3_date），玩家从新第三关开局玩起，l3_start 保留。
 */
export const SAVE_VERSION = 3;
const CUT_L4 = /^l4_|^got_walker$/;
const OLD_L3 = /^l3_spout$|^l3_pin$|^l3_seg\d$|^got_seg\d$|^l3_t$/;

export class State {
  flags: Record<string, unknown> = {};
  items: string[] = [];

  load(): boolean {
    try {
      const raw = saveStore().getItem(KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      // 结构不对的存档（手改过、别的版本写坏了）当坏档：不让启动崩在空进度条上
      const flags = d && typeof d === 'object' ? d.flags : null;
      this.flags = flags && typeof flags === 'object' && !Array.isArray(flags) ? flags : {};
      this.items = Array.isArray(d?.items) ? d.items.filter((x: unknown): x is string => typeof x === 'string') : [];
      const v = typeof d?.v === 'number' ? d.v : 1;
      let dirty = false;
      if (v < 2) {
        for (const k of Object.keys(this.flags)) if (CUT_L4.test(k)) delete this.flags[k];
        this.items = this.items.filter((id) => id !== 'walker');
        dirty = true;
      }
      if (v < 3) {
        for (const k of Object.keys(this.flags)) if (OLD_L3.test(k)) delete this.flags[k];
        if (this.flags.l3_finale && !this.flags.l3_date) delete this.flags.l3_finale;
        this.items = this.items.filter((id) => id !== 'seg2' && id !== 'seg3');
        dirty = true;
      }
      // 第二关早期的「砚滴」就是现在的水壶（物品表里已经没有 dropper，main.ts 会把它当废物滤掉，所以要在这里先换）
      if (this.flags.got_dropper) {
        delete this.flags.got_dropper;
        this.flags.got_ewer = true;
        dirty = true;
      }
      if (this.items.includes('dropper')) {
        this.items = this.items.map((i) => (i === 'dropper' ? 'ewer' : i));
        dirty = true;
      }
      if (dirty) this.save();
      return Object.keys(this.flags).length > 0;
    } catch {
      this.flags = {};
      this.items = [];
      return false;
    }
  }

  private batching = false;
  saveFailed = false;

  /** 只用于同步操作。多个标记和物品的一次变更只写一份存档。 */
  batch(change: () => void): void {
    if (this.batching) return change();
    this.batching = true;
    try {
      change();
    } finally {
      this.batching = false;
    }
    this.save();
  }

  save(): void {
    if (this.batching) return;
    try {
      saveStore().setItem(KEY, JSON.stringify({ v: SAVE_VERSION, flags: this.flags, items: this.items }));
      this.saveFailed = false;
    } catch {
      this.saveFailed = true;
    }
  }

  static hasSave(): boolean {
    try {
      const raw = saveStore().getItem(KEY);
      return !!raw && Object.keys(JSON.parse(raw).flags ?? {}).length > 0;
    } catch {
      return false;
    }
  }

  static clear(): void {
    try {
      saveStore().removeItem(KEY);
    } catch {
      /* noop */
    }
  }

  has(k: string): boolean {
    return !!this.flags[k];
  }

  get<T>(k: string, def: T): T {
    return (this.flags[k] as T) ?? def;
  }

  set(k: string, v: unknown = true): void {
    this.flags[k] = v;
    this.save();
  }
}

/** 第八关递给「那一手」的把手 */
export interface RelicHand {
  /** 登记一处能动的：只在这件器物跟前、信物还没出来的时候收。点区要新建，先藏着（visible = false），到了终章由 trips8 露出来 */
  add(o: THREE.Object3D, it: Omit<Interactable, 'views'>): void;
  /** 做对了 */
  right(): void;
  /** 没做对、或者点了别处：器物照常应一下（该响的响、该晃的晃），演完以前别处不接手。say 只说看得见的 */
  answer(run?: () => Promise<void>, say?: string): void;
}

/**
 * 第八关的信物（docs/REBUILD-2026-12-24.md 第四节）：第二到第七关修好的器物，夜里再动一次，交出一个小件。
 * 各关在建场时挂到 ctx.relics[关号]，自己不用；第八关只在 l8_start 以后调。
 */
export interface Relic {
  /** 物品栏里的 id（zhu8、yue8、chi8、niao8、ding8、jing8）。物品定义也由这一关给，挂进 items.ts */
  id: string;
  /** 看这件器物的机位（世界坐标），第八关照它登记 */
  view: { target: THREE.Vector3; yaw: number; pitch: number; dist: number };
  /** 递出信物时凑近看的机位：全景里信物太小就给。镜头由第八关推 */
  near?: { target: THREE.Vector3; yaw: number; pitch: number; dist: number };
  /** 信物藏着的地方，到了跟前亮一下；没有 hand 的，点它就递出来。name 是悬停时的说法 */
  hit: THREE.Object3D;
  name: string;
  /** 那一手做对了：把信物递到面前（四秒以内），part 看得见、点得着。这一关平时的点区那时都关着 */
  act(): Promise<void>;
  /**
   * 取信物的那一手：玩家用一次这一关学会的动作（转内环、推车、拨画轮、掀盖、敲钟）。各关自己登记能动的地方；
   * 返回点在它身上别处时怎么应一下。不给的（铜人）就是点 hit。
   */
  hand?(h: RelicHand): () => void;
  /** 摆在器物上的信物。收进物品栏由第八关做 */
  part: THREE.Object3D;
  /** 读档：0 还没动过，1 动过、信物等着拿，2 拿走了 */
  settle(state: 0 | 1 | 2): void;
  /** 终章满屋一起动：on 起、一直循环；off 慢慢停住 */
  play(on: boolean): void;
  /** 夜里到它跟前时的局部灯，0 … 1。没有就不给 */
  lamp?(k: number): void;
}

export interface Ctx {
  /** 第二到第七关交给第八关的信物，键是关号 */
  relics: Partial<Record<number, Relic>>;
  stage: Stage;
  rig: Rig;
  input: Input;
  sfx: Sfx;
  hud: Hud;
  state: State;
  mats: Mats;
  lens: LensLayer;
  inv: Inventory;
  box: THREE.Group;
  faces: Record<FaceId, THREE.Group>;
  seals: Seals;
  /** 读档复原期间为 true：机关直接落到终态，不出声不演出 */
  restoring: boolean;
  /** 为当前章节在同一间书斋里装好下一关的器物。 */
  prepareRoom(current: number): void;
  /** 透光镜当前是否举着 */
  lensOn: boolean;
  /** 第一关留给第二关的把手：匣顶升起的小仪 */
  l1?: {
    arm: THREE.Object3D;
    dormant(taken: boolean): void;
  };
  /** 第八关的把手（第一关朱雀面挂上来；只在 l8_start 以后调）：暗屉推上 / 拉开，镜子躺回屉里；key 是锁孔里那把钥匙的转轴 */
  l1Drawer?: { set(open: boolean, lensIn: boolean, instant?: boolean): Promise<void>; key: THREE.Object3D };
  /** 进第二关（由第二关自己挂上来） */
  startL2?: () => Promise<void>;
  /** 第二关留给第三关的把手：收起终章的星空，浑仪回到一件安静的陈设 */
  l2?: { dormant(): void };
  /** 进第三关 */
  startL3?: () => Promise<void>;
  /** 第三关留给第四关的把手：小样回到一件安静的陈设 */
  l3?: {
    dormant(): void;
  };
  startL4?: () => Promise<void>;
  /** night8：第八关夜里关掉第四关结局的金光（光带、斜阳和光路、暖补光）；只由第八关在 l8_start 以后调 */
  l4?: { dormant(): void; night8(): void };
  /** 进第五关；第五关留给后面的把手：镜奁上的日光和补光熄掉（第五关看见 l6_start 也会自己睡下） */
  startL5?: () => Promise<void>;
  /** show8：第八关夜里，镜奁合好了摆在镜案上（光不亮、不收输入） */
  l5?: { dormant(): void; show8(): void };
  startL6?: () => Promise<void>;
  /** 第六关留给后面的把手：钟磬架、候气案休眠；strike 让一口钟（或磬）响一声、同律管口灰飞；puff 只让一管灰飞 */
  /**
   * 第六关：`strike(管序号, 小鸟?)` 钟或磬响一声；`puff(管序号)` 只飞灰（最高 0 … 最矮 11）；`qing(长?)` 挂着的玉磬自己嗡一声、第 7 根管飞灰；
   * `sun()` 交出西窗的斜阳（窗棂聚光灯 + 光柱），第七关接过去以后归它管；`hz(k)` 师父铜管那束光 0 … 1
   */
  l6?: {
    dormant(): void;
    strike(lu: number, side?: boolean): void;
    puff(lu: number): void;
    qing(long?: boolean): void;
    sun(): { light: THREE.SpotLight; shaft: THREE.Object3D };
    hz(k: number): void;
    /** 第八关夜里关掉第六关午后那几盏灯（天光、冷补光、kick、案灯、编钟补光；斜阳和光柱不碰）：只在 l8_start 以后由第八关调 */
    night8(): void;
  };
  /** 进第七关 */
  startL7?: () => Promise<void>;
  /** 第七关留给后面的把手：铜人朝西窗站着，不亮 */
  l7?: {
    dormant(): void;
    /** 第八关的把手（只在 l8_start 以后用）：铜人本身和它站的那一角（高座、漆屏、补光） */
    figure?(): { fig: Figure; root: THREE.Group; fill: THREE.Light; rim: THREE.Light };
  };
  /** 进第八关 */
  startL8?: () => Promise<void>;
  visit?: (n: number) => (() => void) | undefined;
}
