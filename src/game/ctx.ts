import type * as THREE from 'three';
import type { Sfx } from '../engine/audio';
import type { Input } from '../engine/interact';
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

export interface Ctx {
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
    /** 第八关的把手（只在 l8_start 以后调）：天心合拢——三枚卡榫收回来压住玉璧，绿光熄掉 */
    seal?(instant?: boolean): Promise<void>;
  };
  /**
   * 第八关的把手（第一关朱雀面挂上来；只在 l8_start 以后调）：暗屉推上 / 拉开，镜子躺回屉里；
   * pad 是屉里那块衬（第八关换锦），at 是屉口的世界坐标
   */
  l1Drawer?: { set(open: boolean, lensIn: boolean, instant?: boolean): Promise<void>; pad: THREE.Mesh; at: THREE.Vector3 };
  /** 进第二关（由第二关自己挂上来） */
  startL2?: () => Promise<void>;
  /** 第二关留给第三关的把手：收起终章的星空，浑仪回到一件安静的陈设 */
  l2?: { dormant(): void };
  /** 进第三关 */
  startL3?: () => Promise<void>;
  /** 第三关留给第四关的把手：小样回到一件安静的陈设 */
  l3?: {
    dormant(): void;
    /** 第八关的把手（只在 l8_start 以后调）：小样从日落（酉时）往下走 k 个时辰（连续值，0 = 回到日落，3 = 子正） */
    run?(k: number): void;
    /** 第八关：报时木人把牌放下又举起（报一个时辰） */
    chime?(): Promise<void>;
    /** 第八关：水闸（放水的地方）的世界坐标 */
    gate?: THREE.Vector3;
  };
  startL4?: () => Promise<void>;
  /** night8：第八关夜里关掉第四关结局的金光（光带、斜阳和光路、暖补光）；只由第八关在 l8_start 以后调 */
  l4?: { dormant(): void; night8(): void };
  /** 进第五关；第五关留给后面的把手：镜案的日光熄掉（第五关看见 l6_start 也会自己睡下） */
  startL5?: () => Promise<void>;
  /** show8：第八关夜里把镜案摆成第五关结局以后的样子（光不亮、不收输入）；各座坐标见 level5/logic.ts 的 L5_DESK */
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
