/**
 * 镜奁各处的尺寸和位置（局部坐标，约等于分米；原点在矮圆座的顶面当中，+Z 是正面，+X 是正面看过去的右手边），
 * 和正午那道光怎么走。只有数，没有 three。
 */
import { TILT_HIT, TILT_N } from './logic';

export type V3 = [number, number, number];

// ---- 矮圆座：下头一圈定住的铜齿，上头一只转盘
export const SEAT = { r: 2.95, base: 0.2, top: 0.44 };
/** 奁摆在镜案当中：转座的轴心（世界） */
export const HOME: V3 = [0, 0, 23.3];

// ---- 奁身
export const W = 4.6;
export const D = 3.2;
export const R = 0.3;
export const FOOT = 0.32;
export const TOP = 2.42;
export const WALL = 0.14;
/** 门洞 */
export const GATE = { x: 1.84, y0: 0.46, y1: 1.86 };
/** 两侧板：下沿铰着，往外放平 */
export const SIDE = { z: 1.16, y0: 0.48, y1: 1.84, x: W / 2, deep: 0.44, down: 1.76 };
/** 浅盘的底 */
export const TRAY = 1.98;

// ---- 抽屉（从上往下）
export const DRAWERS = [1.61, 1.16, 0.71] as const;
export const DRAWER = { w: 3.18, h: 0.36, face: 1.3, back: -1.05, sunk: 0.3, out: [1.36, 0.86, 1.32] as const };
/** 挡条：立在抽屉左边。上耳架在中屉伸出来的铜耳上，下耳挡着下屉 */
export const BAR = { x: -1.735, z: 1.375, top: 1.72, ear: 1.3, lug: 0.71, drop: 0.24, arm: 0.42 };

// ---- 盖：铰在后沿。盖自己的坐标以合页为原点，z 往前，y 往上
export const HINGE: V3 = [0, TOP, -D / 2];
export const LID = { rim: 0.42, high: 0.94, inset: 0.62, deep: 0.62, jar: 0.045, open: 1.692 };
/** 盖顶圆池（盖坐标） */
export const POOL = { r: 0.6, z: D / 2, deep: 0.075 };
/** 盖里那圈青白玉（盖坐标：y 是盖里那一面，z 离合页多远） */
export const RING = { r0: 0.88, r1: 1.04, z: 1.66 };

// ---- 镜架：下沿铰在浅盘前头，抬起来镜面朝外。架子自己的坐标：原点在铰轴，z 往后是负
export const RACK = { y: 2.09, z: 0.62, w: 1.62, l: 1.62, lens: 0.8, lift: 0.115 };
/** 透光镜在这一关里放大多少（半径 0.43 → 0.58） */
export const LENS_K = 1.35;
/** 撑杆：上头的榫在架子边上离铰轴多远，杆多长，脚落在多高的齿条上 */
export const STRUT = { at: 1.12, len: 0.92, floor: 2.03, x: 0.9 };
/** 荷叶托（架子坐标） */
export const LOTUS = { z: -0.2 };

/** 太阳（世界）。和 logic.ts 的 L5_SUN 是同一个 */
export const SUN: V3 = [3.75, 15.4, 49];
/** 奁的脸朝着日头时转到多少 */
export const FACE_SUN = Math.atan2(SUN[0] - HOME[0], SUN[2] - HOME[2]);

// =====================================================================
//  正午那道光：日 → 镜 → 盖里（都在奁的左右对称面里算，坐标 [z, y]，局部）
// =====================================================================

const sunLocal: [number, number] = [Math.hypot(SUN[0] - HOME[0], SUN[2] - HOME[2]), SUN[1] - SEAT.top];
/** 镜架立到 a 时，镜心在哪儿 */
export const lensAt = (a: number): [number, number] => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  // 架子坐标里镜心在 (y = lift, z = −lens)；绕 x 转 a
  return [RACK.z + RACK.lift * s - RACK.lens * c, RACK.y + RACK.lift * c + RACK.lens * s];
};
/** 盖子撑开时，盖里那圈玉的正中 */
export const ringAt = (open = LID.open): [number, number] => {
  const [c, s] = [Math.cos(open), Math.sin(open)];
  return [HINGE[2] - LID.deep * s + RING.z * c, HINGE[1] + LID.deep * c + RING.z * s];
};
const toward = (a: [number, number], b: [number, number]): number => Math.atan2(b[1] - a[1], b[0] - a[0]);
/** 折回去的光往哪边走：从正南的地平线算起，过了天顶就是往北 */
export const beamOut = (a: number): number => 2 * (Math.PI / 2 - a) - toward(lensAt(a), sunLocal);
/** 镜架压到这个角度，折回去的光正好落满盖里的圆盘 */
export const LAST = (() => {
  let [lo, hi] = [0.02, 0.6];
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    // 架子越平，光越往北
    if (beamOut(m) > toward(lensAt(m), ringAt())) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
})();
/** 空架子立多高 */
export const STAND = 0.72;
/**
 * 镜子搁上去以后，撑杆脚能停的几道齿（架子立多少，弧度）。光从高往低：房梁 → 竹帘 → 盖沿 → 盖里 → 圆盘（HIT）→ 盘下沿。
 * 圆盘那一道左右都留得宽：松手离它最近就算进了盘。
 */
export const TILT = [0.3, 0.268, 0.235, 0.2, 0.165, LAST, 0.035, 0] as const;
if (TILT.length !== TILT_N || TILT[TILT_HIT] !== LAST) throw new Error('[l5] 镜架的齿和 logic.ts 对不上');

// ---- 盖子挡光：盖里那一面的坐标里（沿盖高），多高以上的光从盖沿上头过去
/** 盖坐标 (y 深, z 离合页) → 奁的局部 [z, y]，盖撑开着 */
export const onLid = (y: number, z: number): [number, number] => {
  const [c, s] = [Math.cos(LID.open), Math.sin(LID.open)];
  return [HINGE[2] - y * s + z * c, HINGE[1] + y * c + z * s];
};
/** 奁后头横着的梁和挂着的竹帘（局部，奁脸朝着日头时）：离奁心多远，帘子下沿、梁的下皮和上皮多高 */
export const BEAM = { z: -4.4, low: 7.2, y0: 9.25, y1: 10.5 };
/** 撑杆脚落在哪儿（局部 z） */
export const footAt = (a: number): number => {
  const y = RACK.y + STRUT.at * Math.sin(a);
  return RACK.z - STRUT.at * Math.cos(a) - Math.sqrt(Math.max(0, STRUT.len ** 2 - (y - STRUT.floor) ** 2));
};
