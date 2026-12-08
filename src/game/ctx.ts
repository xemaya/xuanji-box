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
/** 存档格式版本。2：砍掉了原第四关《卧游》——老存档里它留下的 flag 与物品在读档时清掉 */
export const SAVE_VERSION = 2;
const CUT_L4 = /^l4_|^got_walker$/;

export class State {
  flags: Record<string, unknown> = {};
  items: string[] = [];

  load(): boolean {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      this.flags = d.flags ?? {};
      this.items = d.items ?? [];
      if ((d.v ?? 1) < 2) {
        for (const k of Object.keys(this.flags)) if (CUT_L4.test(k)) delete this.flags[k];
        this.items = this.items.filter((id: string) => id !== 'walker');
        this.save();
      }
      return Object.keys(this.flags).length > 0;
    } catch {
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
}
