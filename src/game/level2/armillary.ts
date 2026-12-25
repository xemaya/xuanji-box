import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { buildJadeDisc } from '../items';
import { fuse, Pile } from '../level3/craft3';
import { FONT_SEAL, type Mats } from '../mats';
import { MOON_L2 } from '../study';
import { patina } from './clay';
import { buildEyes, castDragons, FOURTH, PEARL, type Dragons } from './dragon2';
import { buildLever, type Lever } from './four2';
import { bridges, castHoops, type Hoop, inlaidTicks, sleeves } from './hoops2';
import { RING_START } from './logic';
import { buildRings, SEAT_REL, type Rings2 } from './rings2';
import { ARM_POS, BH, CUP_Y, CY, HEAD_Y, polar, R_MERID, RING_H, RING_STEP, BEV } from './size2';
import { buildStand, goldInlay, type Stand } from './stand2';
import { buildPearl } from './parts2';
import { useL2Tex } from './tex2';
import { buildTube } from './tube2';

/**
 * 案旁高几上的浑仪。结构照着传世浑仪简化：
 *   水趺（stand2.ts）→ 四根云龙柱（dragon2.ts，第四条握着一根杠杆 four2.ts）→ 六合仪（地平环 + 子午双环，固定）
 *   → 极轴上一只承盘托着三道缺口环（rings2.ts）→ 最里面断了一截的极轴，等着璇玑和玉衡。
 * 本文件只管造型和「把某个量摆到某个值」；谁能动、何时动，在各机关模块。
 */

export interface Armillary extends Rings2 {
  /** 这座仪器自己的一套材质：金、铜都比匣子上的哑 */
  mats: Mats;
  root: THREE.Group;
  /** 球心（世界坐标），调平之后的位置 */
  centre: THREE.Vector3;
  /** 仪器的「北」在世界里的偏航，用来摆机位 */
  yaw: number;
  stand: Stand;
  /** 水趺之上的一切；歪的就是它 */
  tilt: THREE.Group;
  sphere: THREE.Group;
  axis: THREE.Group;
  /** 极轴外头那一截：方头长在它上面，跟着曲柄转 */
  shaft: THREE.Group;
  /** 璇玑整组（里头有玉璧）、赤纬架（玉衡装在它上面，局部 +Y 就是衡所指）、玉衡 */
  core: THREE.Group;
  dec: THREE.Group;
  tube: THREE.Group;
  jade: THREE.Object3D;
  tubeMat: THREE.MeshPhysicalMaterial;
  dragons: Dragons;
  /** 龙眼：亮多少；第四条低头时跟着 */
  eyes: ReturnType<typeof buildEyes>;
  lever: Lever;
  /** 内环槽里滚着的那颗火珠 */
  pearl: THREE.Group;
  /** 罩住三道环的一圈、环心的一只球（点它们凑近看） */
  ringZone: THREE.Mesh;
  coreZone: THREE.Mesh;
  /** 赤道以上：玉衡绕极轴转 alpha、离赤道 delta */
  setAim(alpha: number, delta: number): void;
  /** 玉衡所指的方向（世界坐标，单位向量） */
  tubeDir(out: THREE.Vector3): THREE.Vector3;
}

/** 绕圈排字的透明画布，覆盖 [-S, S]²。字头朝外；角度从画布下方起逆时针量（配合环面朝 +Y 的摆法） */
function ringCanvas(S: number, r: number, labels: string[], px: number): HTMLCanvasElement {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.translate(N / 2, N / 2);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${px}px ${FONT_SEAL}`;
  labels.forEach((t, i) => {
    g.save();
    g.rotate((-i / labels.length) * Math.PI * 2);
    g.translate(0, (r * N) / (2 * S));
    g.rotate(Math.PI);
    g.fillText(t, 0, 0);
    g.restore();
  });
  return c;
}

/** 程序化的龙鳞：贴图没到之前顶着 */
function scaleTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6a6a6a';
  g.fillRect(0, 0, W, H);
  const cols = 7;
  const rows = 22;
  const sw = W / cols;
  const sh = H / rows;
  for (let j = -1; j <= rows; j++)
    for (let i = -1; i <= cols; i++) {
      const cx = (i + (j % 2 ? 0.5 : 0)) * sw + sw / 2;
      const cy = j * sh;
      const gr = g.createRadialGradient(cx, cy + sh * 0.2, sw * 0.08, cx, cy + sh * 0.35, sw * 0.78);
      gr.addColorStop(0, '#9a9a9a');
      gr.addColorStop(0.75, '#e6e6e6');
      gr.addColorStop(0.92, '#ffffff');
      gr.addColorStop(1, '#1c1c1c');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(cx, cy + sh * 0.35, sw * 0.62, sh * 1.05, 0, 0, Math.PI * 2);
      g.fill();
    }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

/** 车件的截面要从下往上写，面才朝外：倒着的翻过来 */
const rising = (line: number[][]): [number, number][] => (line[0][1] > line[line.length - 1][1] ? [...line].reverse() : line) as [number, number][];

/** phi：极轴出地的角度 */
export function buildArmillary(ctx: Ctx, northYaw: number, phi: number): Armillary {
  // 细环、细杆到处是弧面，哪儿都接得住灯：比匣子上的铜件再哑一些，否则满眼高光
  const bronze = ctx.mats.bronze.clone();
  bronze.onBeforeCompile = ctx.mats.bronze.onBeforeCompile;
  bronze.customProgramCacheKey = ctx.mats.bronze.customProgramCacheKey;
  bronze.roughness = 0.52;
  bronze.color = new THREE.Color(1.22, 1.03, 0.78);
  const gold = ctx.mats.gold.clone();
  gold.onBeforeCompile = ctx.mats.gold.onBeforeCompile;
  gold.customProgramCacheKey = ctx.mats.gold.customProgramCacheKey;
  gold.roughness = 0.4;
  const mats = { ...ctx.mats, bronze, gold };
  const gilt = new THREE.MeshStandardMaterial({ map: bronze.map, color: new THREE.Color(1.5, 1.12, 0.52), metalness: 1, roughness: 0.46 });
  // 环面：环带贴图（兼作凹凸），贴图没到之前就是原来的铜
  const face = bronze.clone();
  useL2Tex(face, 'l2_band', { bump: 0.5 });
  const faceGilt = gilt.clone();
  useL2Tex(faceGilt, 'l2_band', { bump: 0.5 });
  const cast = patina(bronze.clone());
  cast.roughness = 0.5;

  const root = new THREE.Group();
  root.position.copy(ARM_POS);
  root.rotation.y = northYaw;
  ctx.stage.scene.add(root);
  const tilt = new THREE.Group();
  tilt.position.y = BH;
  root.add(tilt);
  const stand = buildStand(mats, root, tilt);

  // ---------- 四条云龙 ----------
  const RING_Y = CY - BH - 0.062; // 地平环的底面
  const skin = patina(bronze.clone());
  skin.metalness = 0.85;
  skin.roughness = 0.58;
  skin.color.setRGB(1.25, 1.12, 0.84);
  skin.bumpMap = scaleTexture();
  skin.bumpScale = 1.6;
  useL2Tex(skin, 'l2_dragon', { bump: 1.4 });
  const dragonCast = patina(bronze.clone());
  dragonCast.roughness = 0.56;
  const dragons = castDragons(RING_Y, skin, dragonCast);
  tilt.add(...dragons.all);
  const eyes = buildEyes(RING_Y, dragons);
  // 南边两条托着的火珠（第二条左右相反）
  for (const i of [0, 1]) {
    const b = buildPearl(mats);
    b.position.set(PEARL[0], PEARL[1], PEARL[2] * (i ? -1 : 1));
    b.rotation.set(0.3, 0.6 + i, 0);
    dragons.all[i].add(b);
  }

  // ---------- 六合仪：固定的几道环并成两张网 ----------
  const sphere = new THREE.Group();
  sphere.position.y = CY - BH;
  tilt.add(sphere);
  const lie = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const upright = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  const horizon: Hoop = { rIn: 2.08, rOut: 2.44, thick: 0.1, at: lie, face: true, seg: 128 };
  const merid = [-1, 1].map((sx): Hoop => ({ rIn: 2.14, rOut: R_MERID + 0.02, thick: 0.055, at: new THREE.Matrix4().makeTranslation(sx * 0.075, 0, 0).multiply(upright), face: true }));
  const pv: Hoop = { rIn: 2.2, rOut: 2.3, thick: 0.05, at: new THREE.Matrix4(), face: false };
  const D = Math.PI / 180;
  sphere.add(
    ...castHoops([horizon, ...merid, pv], cast, face, [
      // 卡箍夹在两支之间，让开龙爪
      ...sleeves(horizon, [75, 165, 255, 345].map((v) => v * D)),
      ...bridges(R_MERID + 0.02, 0.118, upright, [62, 90, 118, 242, 298].map((v) => v * D)),
      ...inlaidTicks(horizon, 24, 2.108, 2.158, 7.5 * D, 0.007),
      ...inlaidTicks(horizon, 120, 2.112, 2.13, 1.5 * D, 0.003),
    ]),
  );
  const hzC = ringCanvas(2.6, 2.26, ['午', '未', '申', '酉', '戌', '亥', '子', '丑', '寅', '卯', '辰', '巳'], 76);
  const hz = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2).rotateX(-Math.PI / 2), goldInlay(hzC));
  hz.position.y = 0.068;
  sphere.add(hz);

  // ---------- 极轴：当中断了一截，两头各一只圆座 ----------
  const axis = new THREE.Group();
  axis.rotation.x = -(Math.PI / 2 - phi);
  sphere.add(axis);
  const poles = new THREE.Group();
  axis.add(poles);
  const shaft = new THREE.Group();
  axis.add(shaft);
  const fixedP = new Pile();
  const turnP = new Pile();
  /** 圆座：朝环心张着口，口里一只浅窝，沿上三道线、一圈小钉 */
  const cup = (q: Pile, s: number) => {
    const y = (v: number) => s * (CUP_Y + v);
    const line: [number, number][] = [[0, 0.055], [0.055, 0.055], [0.062, 0.0], [0.115, -0.004], [0.128, 0.012], [0.122, 0.04], [0.098, 0.052], [0.092, 0.072], [0.1, 0.084], [0.092, 0.1], [0.058, 0.118], [0.05, 0.16], [0.036, 0.172], [0.034, 0.2], [0, 0.2]];
    q.turned(gold, rising(line.map(([r, h]) => [r, y(h)])), [0, 0, 0], 'y', 34);
    for (let i = 0; i < 12; i++) {
      const v = polar(0.094, (i / 12) * Math.PI * 2, y(-0.004));
      q.ball(bronze, 0.0095, [v.x, v.y, v.z]);
    }
  };
  cup(turnP, 1);
  cup(fixedP, -1);
  // 两截轴。上头那截一直穿出子午环外，外头是一截方头
  turnP.rod(mats.bronzeDark, 0.034, HEAD_Y[0] - CUP_Y - 0.18, [0, (HEAD_Y[0] + CUP_Y + 0.18) / 2, 0], 'y', 16);
  fixedP.rod(mats.bronzeDark, 0.034, 2.2 - CUP_Y - 0.1, [0, -(2.2 + CUP_Y + 0.1) / 2, 0], 'y', 16);
  for (const h of [1.72, 1.98]) turnP.hoop(gold, 0.036, 0.011, [0, h, 0], 'y', 22);
  turnP.turned(gold, [[0.03, 2.36], [0.078, 2.37], [0.084, 2.385], [0.084, 2.42], [0.07, 2.44], [0.064, 2.47], [0.05, 2.5], [0.03, 2.5]], [0, 0, 0], 'y', 30);
  const hl = HEAD_Y[1] - HEAD_Y[0];
  turnP.block(gold, [0.094, hl, 0.094], [0, HEAD_Y[0] + hl / 2 - 0.01, 0], { c: 0.014 });
  for (const s of [-1, 1]) {
    // 子午环上的轴承：夹在两道环当中
    fixedP.turned(gold, [[0.036, -0.09], [0.1, -0.09], [0.112, -0.075], [0.112, 0.075], [0.1, 0.09], [0.036, 0.09]], [0, s * 2.23, 0], 'y', 30);
    fixedP.block(bronze, [0.24, 0.07, 0.13], [0, s * 2.23, 0], { c: 0.012 });
    if (s < 0) fixedP.ball(gold, 0.07, [0, -2.34, 0], [1, 0.8, 1]);
  }
  fixedP.build(poles);
  turnP.build(shaft);

  // ---------- 三道环 ----------
  const r2 = buildRings(mats, { bronze, gold, gilt, face, faceGilt, cast }, axis);
  const ringZone = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.45, 8, 40).rotateX(Math.PI / 2).scale(1, 0.35, 1), new THREE.MeshBasicMaterial());
  axis.add(ringZone);
  const coreZone = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), new THREE.MeshBasicMaterial());
  axis.add(coreZone);

  // ---------- 璇玑：极轴当中那一截。双环夹着玉衡转，一道横环落进内环的叉座 ----------
  const core = new THREE.Group();
  axis.add(core);
  core.add(
    ...castHoops(
      [
        ...[-1, 1].map((s): Hoop => ({ rIn: 1.25, rOut: 1.36, thick: 0.04, at: new THREE.Matrix4().makeTranslation(0, 0, s * 0.128), face: true })),
        { rIn: 1.14, rOut: 1.23, thick: 0.05, at: upright, face: true },
      ],
      cast,
      face,
      [90, 270, 30, 150, 210, 330].flatMap((v) => bridges(1.35, 0.15, new THREE.Matrix4(), [v * D])),
    ),
  );
  const coreP = new Pile();
  for (const s of [-1, 1]) {
    // 两极的短轴，落进圆座
    coreP.turned(gold, rising([[0, 0], [0.05, 0], [0.056, 0.01], [0.056, 0.05], [0.036, 0.06], [0.034, 0.13], [0.02, 0.142], [0, 0.144]].map(([r, h]) => [r, s * (1.355 + h)])), [0, 0, 0], 'y', 22);
    coreP.block(gold, [0.12, 0.05, 0.3], [0, s * 1.33, 0], { c: 0.012 });
  }
  coreP.build(core);
  const dec = new THREE.Group();
  core.add(dec);
  const giltCast = patina(gilt.clone());
  dec.add(...castHoops([{ rIn: 0.64, rOut: 0.74, thick: 0.05, at: new THREE.Matrix4(), face: false, seg: 96 }], giltCast, giltCast));
  const jade = buildJadeDisc(mats);
  jade.rotation.x = -Math.PI / 2;
  jade.scale.setScalar(1.25);
  dec.add(jade);
  fuse(jade as THREE.Group);
  const pivots = new Pile();
  for (const s of [-1, 1]) {
    pivots.rod(gold, 0.024, 0.36, [0, 0, s * 0.94], 'z', 12);
    pivots.ball(gold, 0.04, [0, 0, s * 0.77]);
  }
  pivots.build(dec);

  // ---------- 玉衡 ----------
  const { root: tube, mat: tubeMat } = buildTube(mats);
  dec.add(tube);

  // ---------- 第四条龙的杠杆 ----------
  const fourth = dragons.all[FOURTH];
  // 照调平以后的位置量：外环停在开局那一格，座眼在哪儿，里爪就扣到哪儿
  root.updateWorldMatrix(true, true);
  const beta = moonAngle(axis);
  r2.seatTray(beta);
  const seat = polar(1.985, beta + (RING_START[2] + SEAT_REL) * RING_STEP, RING_H[2] + BEV + 0.045);
  const inDragon = (v: THREE.Vector3) => fourth.worldToLocal(axis.localToWorld(v));
  const tip = inDragon(seat.clone());
  const away = inDragon(seat.clone().add(new THREE.Vector3(0, 1, 0))).sub(tip);
  // 离开环面的时候再往天上带一点
  away.addScaledVector(new THREE.Vector3(0, 1, 0), 0.35).normalize();
  const lever = buildLever(mats, bronze, gold, fourth, tip, away);

  // ---------- 滚在内环里的火珠 ----------
  const pearl = buildPearl(mats);
  axis.add(pearl);

  root.updateWorldMatrix(true, true);
  const centre = sphere.getWorldPosition(new THREE.Vector3());
  return {
    ...r2,
    mats,
    root,
    centre,
    yaw: northYaw,
    stand,
    tilt,
    sphere,
    axis,
    shaft,
    core,
    dec,
    tube,
    jade,
    tubeMat,
    dragons,
    eyes,
    lever,
    pearl,
    ringZone,
    coreZone,
    setAim(alpha, delta) {
      core.rotation.y = alpha;
      dec.rotation.z = delta - Math.PI / 2;
    },
    tubeDir(out) {
      root.updateWorldMatrix(true, true);
      return out.set(0, 1, 0).transformDirection(dec.matrixWorld);
    },
  };
}

/** 窗里那轮月到环心的方向，在极轴架里的方位角 */
function moonAngle(axis: THREE.Group): number {
  const v = moonDir(axis.getWorldPosition(new THREE.Vector3())).applyQuaternion(axis.getWorldQuaternion(new THREE.Quaternion()).invert());
  return Math.atan2(v.x, v.z);
}
export const moonDir = (from: THREE.Vector3) => MOON_L2.clone().sub(from).normalize();
