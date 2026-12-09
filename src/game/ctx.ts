import type * as THREE from 'three';
import type { Sfx } from '../engine/audio';
import type { Input } from '../engine/interact';
import type { Rig } from '../engine/rig';
import type { Stage } from '../engine/stage';
import type { Hud } from '../ui/hud';
import type { Inventory } from './inventory';
import type { LensLayer, Mats } from './mats';
import type { Seals } from './box';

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
const KEY = SAVE_KEY;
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
      const raw = localStorage.getItem(KEY);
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

  save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: SAVE_VERSION, flags: this.flags, items: this.items }));
    } catch {
      /* 隐私模式下存不了就算了 */
    }
  }

  static hasSave(): boolean {
    try {
      const raw = localStorage.getItem(KEY);
      return !!raw && Object.keys(JSON.parse(raw).flags ?? {}).length > 0;
    } catch {
      return false;
    }
  }

  static clear(): void {
    try {
      localStorage.removeItem(KEY);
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
  /** 透光镜当前是否举着 */
  lensOn: boolean;
  /** 第一关留给第二关的把手：匣顶升起的小仪 */
  l1?: { arm: THREE.Object3D; dormant(taken: boolean): void };
  /** 进第二关（由第二关自己挂上来） */
  startL2?: () => void;
  /** 第二关留给第三关的把手：收起终章的星空，浑仪回到一件安静的陈设 */
  l2?: { dormant(): void };
  /** 进第三关 */
  startL3?: () => void;
  /** 第三关留给第四关的把手：小样回到一件安静的陈设 */
  l3?: { dormant(): void };
  startL4?: () => void;
  l4?: { dormant(): void };
}
