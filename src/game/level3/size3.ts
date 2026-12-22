/** 水钟各处的尺寸和位置（局部坐标，约等于分米）。+Z 朝外，+Y 朝上 */
export const PL = 0.3; // 座厚
// ---- 座子：正面一只长抽屉，右侧面一根木栓别着它
export const BASE = { x: 0.1, z: -0.1, w: 4.7, d: 2.9 };
export const DRAWER = { x: 1.12, y: 0.172, w: 1.24, h: 0.172, d: 0.72, z: BASE.z + BASE.d / 2 + 0.01, out: 0.6 };
/** 木栓横穿进座子右侧面，头露在 x 处 */
export const PEG = { x: BASE.x + BASE.w / 2, y: 0.172, z: 0.95 };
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
/** 左壁上的小门：中心 y、z，宽、高，里头的深。四根闩的架子按 k 缩过（men3.ts） */
export const DOOR = { x: TX - W1 / 2, y: 1.3, z: -0.02, w: 0.8, y0: 0.8, y1: 1.88, deep: 0.36, k: 0.8 };
/** 画轮的轴心（局部）：立在阁门里头，靠前，斜着看也不被楹柱挡 */
export const JI = { y: PL + 0.12 + 0.84, z: TZ + 0.42, k: 0.94 };
/** 十二幅画离轴心多远、多大（画轮自己的坐标） */
export const PIC = { r: 0.475, R: 0.1 };
// ---- 枢轮
export const WX = 0.95;
export const WY = PL + 1.3;
export const WZ = 0.22;
export const WR = 1.0;
export const BUCKETS = 36;
/** 链子：水轮后头一只大链轮，木阁右壁外一只小链轮。齿数三比一，水轮走一斗，画轮正好走一幅 */
export const CHAIN = { ax: WX, ay: WY, bx: TX + W1 / 2 + 0.25, by: JI.y, z: WZ - 0.45, ra: 0.225, rb: 0.075 };
// ---- 三壶（一格的高）
export const U = 0.1;
export const B0 = 2.75; // 低壶壶底：高过天衡的横梁，三壶的长窗从正面看不被它挡
export const POT_X = [2.12, 1.55, 0.98]; // 高、中、低
export const POT_Z = -0.92;
export const POT_R = 0.22;
/** 长窗所在的那个面（局部 z） */
export const POT_FRONT = POT_Z + POT_R;
/** 弯管插在壶心右边一点；低壶盖上另开一只圆口，浮子从那儿顶上来 */
export const PIPE = { dx: 0.115, z: POT_Z + 0.03 };
export const FLOAT = { dx: -0.062, z: POT_Z + 0.03, r: 0.098 };
// ---- 天池（正压在高壶上头）；闸板在天池正面左端，水从底下一根弯铜管流进中壶
export const TANK = { x: 2.14, z: -0.92, w: 0.74, d: 0.7, y0: 4.12, y1: 4.44 };
export const GATE_X = TANK.x - 0.3;
/** 辘轳：架在天池左沿上，轴朝前伸，绳子吊着闸板。x、y 是轴心，z 是方轴头的前端 */
export const WINCH = { x: GATE_X - 0.062, y: 4.88, z: -0.4, r: 0.062 };
