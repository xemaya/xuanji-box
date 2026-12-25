import * as THREE from 'three';
import { LEVER, tubeAng } from './logic';

/**
 * 这台机器的尺寸：鼓身、杆、绳、槌、炉子都从这里取数，彼此才接得上。
 * 坐标一律是鼓身的本地坐标：原点在鼓心正下方的地面，+Z 朝人，+X 往右（西）。架子上的点先换算过来（RACK_IN_QI）。
 */

/** 方位角（度，正北为 0、往左手边为正）→ 本地坐标 */
export const polar = (deg: number, r: number, y = 0): THREE.Vector3 => {
  const a = (deg * Math.PI) / 180;
  return new THREE.Vector3(-Math.sin(a) * r, y, -Math.cos(a) * r);
};

/** 鼓身：立面半径、上下沿 */
export const WALL_R = 3.5;
export const WALL_LO = 2.29;
export const WALL_HI = 4.25;
/** 七行钉的高：第一行在最上 */
export const rowY = (k: number): number => 3.99 - 0.245 * k;
/** 钉头伸到多远 */
export const PIN_R = 3.78;

/** 杆：里头那端、架在弯横木上的支点、外头那端 */
export const TIP_R = 3.98;
export const YOKE_R = 5.0;
export const TAIL_R = 6.3;
export const LEVER_Y = 4.79;
/** 钉子把里头那端顶起多高 */
export const LIFT = 0.21;
/** 对应杆转过的角 */
export const LIFT_ANG = LIFT / (YOKE_R - TIP_R);

/** 叶轮：轮心高、叶尖半径；炉口沿的高和半径 */
export const WHEEL_Y = 1.2;
export const WHEEL_R = 3.02;
export const STOVE_Y = 0.98;
export const STOVE_R = 1.72;
/** 叶轮少的那一片在哪个方位（鼓身坐标）：开局正对着人，从豁口里看得见炉子 */
export const NOTCH = 180 + 2;
/** 少一片叶子时往哪一头沉：左前方，看得见它压着炉沿 */
export const LOW = 118;
export const BLADES = 12;

/** 炉口（光要落的地方）、小铜架的槽：从远到近 */
export const MOUTH = new THREE.Vector3(0.05, 0.62, 1.42);
export const STAND_FAR = new THREE.Vector3(-3.7, 0, 4.9);
export const STAND_NEAR = new THREE.Vector3(-1.75, 0, 3.15);
export const STAND_Y = 0.98;

/** 架子立在鼓身后头多远 */
export const GAP_X = -0.4;
export const GAP_Z = -7.7;

/** 槌的转轴：在横梁前脸（架子坐标） */
export const HINGE_Y = 8.42;
export const HINGE_Z = 0.52;
/** 绳拴在槌杆上离转轴多远 */
export const CORD_AT = 1.35;
/** 杆抬到顶，槌往外扳开多少（弧度） */
export const COCK = 0.24;

/** 第 k 根杆的外头那端（绳钩），本地坐标 */
export const tail = (k: number): THREE.Vector3 => polar(LEVER[k], TAIL_R, LEVER_Y - 0.1);
/** 第 i 根管的方位角（度） */
export const tubeDeg = (i: number): number => (tubeAng(i) * 180) / Math.PI;
