/** 小样各处的尺寸和位置（局部坐标，约等于分米）。+Z 朝外，+Y 朝上 */
export const PL = 0.3; // 座厚
// ---- 木阁
export const TX = -1.2;
export const TZ = 0.1;
export const W1 = 1.5; // 一层宽
export const D1 = 1.4;
export const H1 = 1.9; // 一层高
export const Y1 = PL + H1;
export const W2 = 1.24;
export const D2 = 1.16;
export const Y2B = Y1 + 0.26; // 二层底
export const H2 = 0.86;
export const Y2 = Y2B + H2;
/** 画轮的轴心（局部）：立在阁门里头，靠前，斜着看也不被楹柱挡 */
export const JI = { y: PL + 0.12 + 0.84, z: TZ + 0.42, k: 0.94 };
// ---- 枢轮
export const WX = 0.95;
export const WY = PL + 1.3;
export const WZ = 0.22;
export const WR = 1.0;
export const BUCKETS = 36;
// ---- 三壶（一格的高）
export const U = 0.1;
export const B0 = 2.75; // 星壶壶底：高过天衡的横梁，三壶的长窗从正面看不被它挡
export const POT_X = [2.12, 1.55, 0.98]; // 日、月、星
export const POT_Z = -0.92;
export const POT_R = 0.22;
/** 长窗、立尺所在的那个面（局部 z） */
export const POT_FRONT = POT_Z + POT_R;
/** 共用的立尺立在星壶左边 */
export const RULER_X = 0.5;
// ---- 天池（正压在日壶上头）与水闸的闸架（挂在天池左边，不挡池里）
export const TANK = { x: 2.14, z: -0.92, w: 0.74, d: 0.7, y0: 4.12, y1: 4.44 };
/** 闸架：中心 x、y，外框边长；z 是正面。里头四根杆的摆法见 gate3.ts */
export const HOUSE = { x: 1.15, y: 4.6, w: 1.0, z: -0.7 };
/** 天池出水：闸板在天池正面左端，水从底下一根弯铜管流进月壶 */
export const GATE_X = TANK.x - 0.3;
