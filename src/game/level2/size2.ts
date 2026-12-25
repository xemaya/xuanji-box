import * as THREE from 'three';
import { RING_N, type Rings } from './logic';

/**
 * 浑仪各处的尺寸和位置。仪器的局部坐标：+Y 朝上，-Z 是它的「北」（北辰的方位），东在 -X、西在 +X（跟着匣子的青龙、白虎走）。
 * 极轴架里：+Y 是极轴的北端，三道环绕着它平转；角度从 +Z（环面最高处）往 +X 量。
 */
export const ARM_POS = new THREE.Vector3(-19.5, 0, -2);
/** 球心离几面的高度 */
export const CY = 3.2;
/** 水趺的厚；歪斜的支点在它顶面正中 */
export const BH = 0.34;
/** 地平环、子午环的半径 */
export const R_MERID = 2.3;

/** 一格的弧度 */
export const RING_STEP = (Math.PI * 2) / RING_N;
/** 三道环 [内, 中, 外] 各自的内外半径。内环是空心的，里头滚得下一颗珠子 */
export const RING_R: readonly (readonly [number, number])[] = [
  [1.46, 1.7],
  [1.74, 1.87],
  [1.9, 2.04],
];
/** 环高（顺着极轴）的一半 */
export const RING_H = [0.12, 0.1, 0.1] as const;
/** 缺口半宽。内环的口子开得大，珠子漏得出来 */
export const GAP = [0.2, 0.155, 0.155] as const;
/** 倒角 */
export const BEV = 0.012;
/** 承盘的高（中面） */
export const TRAY_Y = -0.18;
/** 挡条立在环顶的哪一圈 */
export const RAIL_R = [0, 1.785, 1.955] as const;

/** 极轴断口：两只圆座离球心多远；轴头：方头从哪儿到哪儿 */
export const CUP_Y = 1.42;
export const HEAD_Y = [2.5, 2.76] as const;
/** 曲柄的臂长 */
export const CRANK_R = 0.42;

/** 玉衡的半长、半径 */
export const TUBE_L = 1.4;
export const TUBE_R = 0.075;

/** 绕极轴第 a 弧度、离轴 r、高 y 的一点（极轴架的局部坐标） */
export const polar = (r: number, a: number, y = 0): THREE.Vector3 => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);

/** 三道环此刻各转了多少格（画面用，可以带小数） */
export type Shown = [number, number, number];
export const shownOf = (s: Rings): Shown => [s[0], s[1], s[2]];

/** 四根螺柱的顺序：子（北）、酉（西）、午（南）、卯（东）——俯视顺时针 */
export const SCREW_DIR: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
export const ARM_LEN = 2.45;

/** 当中的立柱：腔子的半径，小圆门的中心高、半径。门朝北 */
export const PILLAR = { r: 0.32, y: 0.29, door: 0.185 };
/** 铅坠：线从哪儿垂下来（立柱坐标），多长；坠身多粗。坠尖底下的盘面上开着一只金眼 */
export const PLUMB = { y: 1.3, z: -0.5, len: 1.03, r: 0.055 };
