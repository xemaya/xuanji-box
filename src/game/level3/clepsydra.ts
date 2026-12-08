import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { buildSegment, SEG_STEP, SEG_W } from '../items';
import { box, canvasTex, FONT_SEAL, hitMat, lathe, shadowed, twistGlyph } from '../mats';

/**
 * 铜壶滴漏：三级阶台上日、月、星三壶，一壶滴进一壶，最后落进受水壶；
 * 受水壶里的浮舟托着一尊铜人，水涨人升，手指着旁边那支漏箭上的时辰。
 *
 * 局部坐标：+Z 朝外（正面），三壶从右（+X，高）往左（-X，低）一级级降下去。
 */

export const HOURS = ['酉', '戌', '亥', '子', '丑', '寅', '卯'];
export const GENG = ['黄昏', '一更', '二更', '三更', '四更', '五更', '平旦'];
/** 漏箭一截一截的上限：只有头一截时走到「亥」，添上中截到「丑」，三截齐了到「卯」 */
export const SEG_TOP = [2, 4, 6];

const PL = 0.24; // 底座厚
const XV = -1.45; // 受水壶
const VH = 1.7;
const LID_Y = PL + VH;
/** 「酉」那一刻在箭上的高度 */
const Y0 = LID_Y + 0.32;
/** 铜人指着箭的那只手，比它脚下高多少 */
const HAND = 0.3;
/** 铜人歇着的时候（水还没接上）比「酉」低多少个时辰 */
export const REST_T = -0.38;
const XS = [-0.45, 0.4, 1.25]; // 星、月、日
const TOPS = [2.1, 2.6, 3.1];
const STEP_W = 0.84;
const STEP_D = 1.1;
const POT_R = 0.36;
const SPOUT_Y = 0.17;
/** 月壶的龙口被拨开的角度 */
export const SPOUT_ASIDE = 0.95;

export interface Clepsydra {
  root: THREE.Group;
  /** 月壶的龙口：绕壶身转，rotation.y = 0 是对着星壶 */
  spout: THREE.Group;
  spoutHit: THREE.Mesh;
  /** 锁着浮舟的铜销 */
  pin: THREE.Group;
  pinHit: THREE.Mesh;
  wheel: THREE.Group;
  wheelHit: THREE.Mesh;
  /** 轮上的转向弧 */
  wheelGlyph: THREE.MeshBasicMaterial;
  /** 整支漏箭的手感区（点刻度、装箭） */
  rulerHit: THREE.Mesh;
  /** 中截、末截（没装上时不显） */
  segs: THREE.Group[];
  /** 箭顶空着的榫头 */
  tenon: THREE.Mesh;
  plaque: THREE.Mesh;
  /** 总览里点了就凑近的范围 */
  zone: THREE.Mesh;
  /** 铜人、箭顶此刻的世界坐标 */
  figure: THREE.Group;
  /** t：时辰（0 = 酉 … 6 = 卯；负数 = 歇着） */
  setTime(t: number): void;
  /** 箭上某一刻的高度（局部） */
  markY(t: number): number;
  /** 箭上的局部高度 → 时辰 */
  hourAt(localY: number): number;
  /** 装上了几截（1..3） */
  setSegments(n: number): void;
  /** 某一截箭该在的位置（局部，尺底正中） */
  segPos(i: number): THREE.Vector3;
  /** 铜销拔出的程度 0..1 */
  setPin(k: number): void;
  /** 水路：dry = 还没开始滴；miss = 月壶的龙口歪着，水洒在座上；through = 一路进了受水壶。run = 走得多急 */
  setWater(mode: 'dry' | 'miss' | 'through', run?: number): void;
  update(dt: number, t: number): void;
}

/** 壶身上的徽：一个字，贴在壶肚正面 */
function emblem(ch: string, size: number, glow = 0.55): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 9;
  g.beginPath();
  g.arc(128, 128, 112, 0, Math.PI * 2);
  g.stroke();
  g.font = `600 150px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 5;
  g.strokeText(ch, 128, 136);
  g.fillText(ch, 128, 136);
  const map = canvasTex(c);
  const m = new THREE.MeshStandardMaterial({ map, color: 0xf0c874, metalness: 1, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, emissive: new THREE.Color(0xf2c56c), emissiveMap: map, emissiveIntensity: glow });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
  mesh.renderOrder = 2;
  return mesh;
}

/** 竖排的錾字牌：cols 自右而左 */
function plaqueCanvas(cols: string[], w: number, h: number): HTMLCanvasElement {
  const ppu = 512;
  const c = document.createElement('canvas');
  c.width = Math.round(w * ppu);
  c.height = Math.round(h * ppu);
  const g = c.getContext('2d')!;
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.strokeRect(10, 10, c.width - 20, c.height - 20);
  const n = Math.max(...cols.map((s) => s.length));
  const cw = (c.width - 40) / cols.length;
  const chH = (c.height - 60) / n;
  const px = Math.min(cw, chH) * 0.86;
  g.font = `600 ${Math.round(px)}px ${FONT_SEAL}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 3;
  g.lineJoin = 'round';
  cols.forEach((col, i) => {
    const x = c.width - 20 - cw * (i + 0.5);
    [...col].forEach((ch, j) => {
      const y = 30 + chH * (j + 0.5) + px * 0.04;
      g.strokeText(ch, x, y);
      g.fillText(ch, x, y);
    });
  });
  return c;
}

function glowInlay(c: HTMLCanvasElement, w: number, h: number, glow: number): THREE.Mesh {
  const map = canvasTex(c);
  const m = new THREE.MeshStandardMaterial({ map, color: 0xf0c874, metalness: 1, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, emissive: new THREE.Color(0xf2c56c), emissiveMap: map, emissiveIntensity: glow });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.renderOrder = 2;
  return mesh;
}

export function buildClepsydra(ctx: Ctx): Clepsydra {
  const { mats } = ctx;
  const root = new THREE.Group();
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0c1a22, roughness: 0.06, metalness: 0.5, emissive: 0x16303a, emissiveIntensity: 0.35 });
  const streamMat = new THREE.MeshBasicMaterial({ color: 0xcdeef6, transparent: true, opacity: 0.62, depthWrite: false });
  const dropMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.15, 1.25), transparent: true, opacity: 0.9, depthWrite: false });

  // ---------- 底座 ----------
  const plinth = box(4.0, PL, 1.7, mats.woodDark, 0.03);
  plinth.position.set(-0.13, PL / 2, 0);
  root.add(plinth);
  const lip = box(4.06, 0.035, 1.76, mats.bronzeDark, 0.01);
  lip.position.set(-0.13, PL - 0.01, 0);
  root.add(lip);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const foot = box(0.3, 0.07, 0.3, mats.bronze, 0.02);
      foot.position.set(-0.13 + sx * 1.83, 0.035, sz * 0.68);
      root.add(foot);
    }

  // ---------- 阶台与三壶 ----------
  const names = ['星', '月', '日'];
  const spouts: THREE.Group[] = [];
  /** 各壶龙口滴水的落点高度（世界里往下落多长） */
  const pot = (i: number) => {
    const x = XS[i];
    const top = TOPS[i];
    const pillar = box(STEP_W, top - PL, STEP_D, mats.woodDark, 0.02);
    pillar.position.set(x, PL + (top - PL) / 2, 0);
    root.add(pillar);
    // 台沿一道铜边
    const edge = box(STEP_W + 0.03, 0.05, STEP_D + 0.03, mats.bronze, 0.012);
    edge.position.set(x, top - 0.02, 0);
    root.add(edge);
    const p = lathe(
      [
        [0, 0.02],
        [0.25, 0.02],
        [0.3, 0.05],
        [0.355, 0.2],
        [POT_R, 0.34],
        [0.33, 0.46],
        [0.345, 0.5],
        [0.31, 0.5],
        [0.3, 0.45],
        [0.32, 0.3],
        [0.27, 0.12],
        [0, 0.12],
      ],
      mats.bronze,
      40,
    );
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, top, 0);
    root.add(p);
    for (const by of [0.17, 0.41]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(by < 0.3 ? 0.347 : 0.343, 0.014, 8, 48), mats.gold);
      band.rotation.x = Math.PI / 2;
      band.position.set(x, top + by, 0);
      root.add(band);
    }
    const em = emblem(names[i], 0.2);
    em.position.set(x, top + 0.29, POT_R + 0.004);
    root.add(em);
    if (i === 2) {
      // 日壶是源头：盖着盖
      const lid = lathe(
        [
          [0.35, 0.5],
          [0.3, 0.55],
          [0.14, 0.6],
          [0.05, 0.61],
          [0.05, 0.66],
          [0.075, 0.68],
          [0, 0.71],
        ],
        mats.bronze,
        40,
      );
      lid.rotation.x = -Math.PI / 2;
      lid.position.set(x, top, 0);
      root.add(lid);
    } else {
      const w = new THREE.Mesh(new THREE.CircleGeometry(0.31, 32), waterMat);
      w.rotation.x = -Math.PI / 2;
      w.position.set(x, top + 0.37, 0);
      root.add(w);
    }
    // 龙口：从壶肚伸出去，探到下一只壶的上方
    const L = i === 0 ? XS[0] - (XV + 0.25) : XS[i] - XS[i - 1];
    const sp = new THREE.Group();
    sp.position.set(x, top + SPOUT_Y, 0);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.31, 0, 0), new THREE.Vector3(-0.47, 0.075, 0), new THREE.Vector3(-L + 0.2, 0.085, 0), new THREE.Vector3(-L + 0.035, 0.02, 0)]);
    const neck = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.034, 10), mats.gold);
    sp.add(neck);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 8, 20), mats.bronze);
    collar.rotation.y = Math.PI / 2;
    collar.position.set(-0.335, 0.005, 0);
    sp.add(collar);
    // 龙首：一粒扁头，两只角，嘴朝下
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), mats.gold);
    head.scale.set(1.25, 0.9, 0.95);
    head.position.set(-L + 0.01, 0.0, 0);
    sp.add(head);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.09, 12), mats.gold);
    snout.rotation.z = Math.PI;
    snout.position.set(-L, -0.065, 0);
    sp.add(snout);
    for (const sz of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.1, 6), mats.gold);
      horn.position.set(-L + 0.07, 0.07, sz * 0.03);
      horn.rotation.z = -0.9;
      sp.add(horn);
    }
    root.add(sp);
    spouts[i] = sp;
    return { L, tipY: top + SPOUT_Y - 0.11 };
  };
  const info = [pot(0), pot(1), pot(2)];
  const spout = spouts[1];
  // 月壶龙口的手感区：罩住整条龙颈
  const spoutHit = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.46, 0.42), hitMat());
  spoutHit.position.set(-0.6, 0.02, 0);
  spout.add(spoutHit);

  // 阶台正面：星台题名，月台装水轮，日台嵌铭牌
  const title = glowInlay(plaqueCanvas(['漏刻'], 0.34, 0.62), 0.34, 0.62, 0.45);
  title.position.set(XS[0], 1.18, STEP_D / 2 + 0.004);
  root.add(title);

  const plaqueBack = box(0.66, 0.98, 0.03, mats.bronzeDark, 0.012);
  plaqueBack.position.set(XS[2], 1.55, STEP_D / 2 + 0.012);
  root.add(plaqueBack);
  const plaque = glowInlay(plaqueCanvas(['箭凡三截', '月之所照', '箭之所藏'], 0.62, 0.94), 0.62, 0.94, 0.6);
  plaque.position.set(XS[2], 1.55, STEP_D / 2 + 0.03);
  root.add(plaque);

  // ---------- 水轮 ----------
  const wheel = new THREE.Group();
  const WR = 0.4;
  wheel.position.set(XS[1], 1.42, STEP_D / 2 + 0.11);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(WR, 0.032, 10, 56), mats.gold);
  wheel.add(rim);
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(WR * 0.62, 0.014, 8, 48), mats.bronze);
  wheel.add(rim2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = box(WR - 0.05, 0.03, 0.026, mats.bronze, 0.006);
    spoke.position.set(Math.cos(a) * (WR / 2 + 0.02), Math.sin(a) * (WR / 2 + 0.02), 0);
    spoke.rotation.z = a;
    wheel.add(spoke);
    // 轮缘的水斗
    const cup = box(0.1, 0.05, 0.085, mats.bronzeDark, 0.01);
    cup.position.set(Math.cos(a + 0.2) * (WR + 0.045), Math.sin(a + 0.2) * (WR + 0.045), -0.02);
    cup.rotation.z = a + 0.2 + 0.5;
    wheel.add(cup);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.09, 24), mats.gold);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  // 一枚握钮：这轮子是给手摇的
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), mats.gold);
  knob.position.set(WR * 0.62, 0, 0.07);
  wheel.add(knob);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 8), mats.bronze);
  stem.rotation.x = Math.PI / 2;
  stem.position.set(WR * 0.62, 0, 0.035);
  wheel.add(stem);
  root.add(wheel);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 16), mats.bronzeDark);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(XS[1], 1.42, STEP_D / 2 + 0.05);
  root.add(axle);
  const wheelHit = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.3, 20), hitMat());
  wheelHit.rotation.x = Math.PI / 2;
  wheelHit.position.set(XS[1], 1.42, STEP_D / 2 + 0.16);
  root.add(wheelHit);
  const wheelGlyph = new THREE.MeshBasicMaterial({ map: twistGlyph(), color: 0xffd88a, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const glyph = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 1.32), wheelGlyph);
  glyph.position.set(XS[1], 1.42, STEP_D / 2 + 0.2);
  glyph.renderOrder = 4;
  root.add(glyph);

  // ---------- 受水壶 ----------
  const vessel = lathe(
    [
      [0, 0],
      [0.36, 0],
      [0.44, 0.07],
      [0.465, 0.3],
      [0.455, 1.2],
      [0.43, 1.6],
      [0.47, 1.66],
      [0.47, VH],
      [0, VH],
    ],
    mats.bronze,
    48,
  );
  vessel.rotation.x = -Math.PI / 2;
  vessel.position.set(XV, PL, 0);
  root.add(vessel);
  for (const by of [0.42, 1.18]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.468, 0.02, 8, 56), mats.gold);
    band.rotation.x = Math.PI / 2;
    band.position.set(XV, PL + by, 0);
    root.add(band);
  }
  const vEm = emblem('受', 0.26, 0.45);
  vEm.position.set(XV, PL + 0.8, 0.468);
  root.add(vEm);
  // 壶盖上的漏斗：星壶的水从这儿进去
  const funnel = lathe(
    [
      [0.03, 0],
      [0.04, 0.02],
      [0.1, 0.09],
      [0.11, 0.09],
      [0.05, 0.0],
    ],
    mats.gold,
    24,
  );
  funnel.rotation.x = -Math.PI / 2;
  funnel.position.set(XV + 0.25, LID_Y, 0);
  root.add(funnel);

  // ---------- 漏箭 ----------
  const RX = XV - 0.26;
  const RZ = 0.13;
  const lens = [Y0 - LID_Y + 2.5 * SEG_STEP, 2 * SEG_STEP, 2 * SEG_STEP];
  const bottoms = [LID_Y, Y0 + 2.5 * SEG_STEP, Y0 + 4.5 * SEG_STEP];
  const seg0 = buildSegment(mats, ['酉', '戌', '亥'], Y0 - LID_Y, lens[0], { glow: 0.75 });
  seg0.position.set(RX, bottoms[0], RZ);
  root.add(seg0);
  const shoe = box(0.3, 0.05, 0.14, mats.gold, 0.012);
  shoe.position.set(RX, LID_Y + 0.02, RZ);
  root.add(shoe);
  const seg1 = buildSegment(mats, ['子', '丑'], SEG_STEP / 2, lens[1], { glow: 0.75 });
  seg1.position.set(RX, bottoms[1], RZ);
  const seg2 = buildSegment(mats, ['寅', '卯'], SEG_STEP / 2, lens[2], { glow: 0.75, finial: true });
  seg2.position.set(RX, bottoms[2], RZ);
  seg1.visible = seg2.visible = false;
  root.add(seg1, seg2);
  const tenon = box(0.07, 0.06, 0.022, mats.gold, 0.004);
  root.add(tenon);
  const rulerHit = new THREE.Mesh(new THREE.BoxGeometry(0.46, Y0 + 6.5 * SEG_STEP - LID_Y + 0.3, 0.3), hitMat());
  rulerHit.position.set(RX - 0.04, (LID_Y + Y0 + 6.5 * SEG_STEP + 0.3) / 2, RZ + 0.05);
  root.add(rulerHit);

  // ---------- 浮舟上的铜人 ----------
  const figure = new THREE.Group();
  figure.position.set(XV, LID_Y, 0);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 10), mats.gold);
  rod.position.y = -1.1 + 0.02;
  figure.add(rod);
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.035, 28), mats.gold);
  stand.position.y = 0.018;
  figure.add(stand);
  const body = new THREE.Group();
  body.scale.setScalar(1.36);
  figure.add(body);
  const robe = lathe(
    [
      [0, 0.035],
      [0.105, 0.035],
      [0.092, 0.1],
      [0.066, 0.2],
      [0.072, 0.245],
      [0.04, 0.275],
      [0, 0.28],
    ],
    mats.bronze,
    24,
  );
  robe.rotation.x = -Math.PI / 2;
  body.add(robe);
  const headF = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 12), mats.bronze);
  headF.position.y = 0.325;
  body.add(headF);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.05, 12), mats.bronzeDark);
  hat.position.y = 0.385;
  body.add(hat);
  // 指着箭的那只手：一根平伸的臂，尽头一枚金镞
  const arm = new THREE.Group();
  arm.position.set(0, HAND, 0);
  const dxA = RX - XV;
  const reach = Math.hypot(dxA + SEG_W / 2 + 0.04, RZ + 0.03);
  const fore = box(reach, 0.034, 0.034, mats.gold, 0.008);
  fore.position.x = -reach / 2;
  arm.add(fore);
  const point = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.11, 4), new THREE.MeshStandardMaterial({ color: 0xffd27a, metalness: 1, roughness: 0.25, emissive: 0xffb44a, emissiveIntensity: 0.9 }));
  point.rotation.z = Math.PI / 2;
  point.position.x = -reach - 0.03;
  arm.add(point);
  arm.rotation.y = -Math.atan2(RZ + 0.03, -(dxA + SEG_W / 2 + 0.04));
  figure.add(arm);
  // 手里抱着箭的一道金箍：它停在哪一刻，一眼看得见
  const claspMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, metalness: 1, roughness: 0.25, emissive: 0xffb44a, emissiveIntensity: 1.1 });
  const CW = SEG_W + 0.07;
  for (const [w, d, x, z] of [
    [CW, 0.022, 0, 0.045],
    [CW, 0.022, 0, -0.045],
    [0.022, 0.11, CW / 2, 0],
    [0.022, 0.11, -CW / 2, 0],
  ]) {
    const bar = box(w, 0.036, d, claspMat, 0.006);
    // 箍在字的下沿，别把它指着的那个字挡住
    bar.position.set(dxA + x, HAND - 0.088, RZ + z);
    figure.add(bar);
  }
  // 另一只手拢在身前
  const other = box(0.1, 0.024, 0.024, mats.bronze, 0.006);
  other.position.set(0.06, 0.26, 0.08);
  other.rotation.y = -0.9;
  figure.add(other);
  root.add(figure);
  // 壶盖（盖在浮舟上面，铜人从盖心的孔里升上来）
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.455, 0.455, 0.03, 48), mats.bronzeDark);
  lid.position.set(XV, LID_Y - 0.012, 0);
  root.add(lid);

  // ---------- 铜销 ----------
  // 横在铜人脚下的托盘上，两头穿在盖上的两只耳里；朝外的一头是个拉环
  const pin = new THREE.Group();
  const PIN_X = XV + 0.118;
  const PIN_Y = LID_Y + 0.062;
  const pinRod = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.62, 10), mats.gold);
  pinRod.rotation.x = Math.PI / 2;
  pin.add(pinRod);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 8, 24), mats.gold);
  ring.position.z = 0.36;
  pin.add(ring);
  pin.position.set(PIN_X, PIN_Y, 0.02);
  root.add(pin);
  for (const sz of [-1, 1]) {
    const lug = box(0.05, 0.1, 0.035, mats.bronze, 0.008);
    lug.position.set(PIN_X, LID_Y + 0.05, sz * 0.27);
    root.add(lug);
  }
  const pinHit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.5), hitMat());
  pinHit.position.set(0.04, 0.02, 0.3);
  pin.add(pinHit);

  // ---------- 水 ----------
  /** 一道水：细线 + 一粒往下落的水珠 */
  const makeStream = (parent: THREE.Object3D, at: THREE.Vector3, len: number) => {
    const g = new THREE.Group();
    g.position.copy(at);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.007, 1, 6), streamMat);
    line.geometry.translate(0, -0.5, 0);
    line.scale.y = len;
    g.add(line);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), dropMat);
    g.add(drop);
    parent.add(g);
    return { g, line, drop, len, phase: Math.random() };
  };
  const SURF = 0.37;
  // 日 → 月
  const sA = makeStream(spouts[2], new THREE.Vector3(-info[2].L, -0.11, 0), TOPS[2] + SPOUT_Y - 0.11 - (TOPS[1] + SURF));
  // 月 → 星（龙口摆正时）
  const sB = makeStream(spout, new THREE.Vector3(-info[1].L, -0.11, 0), TOPS[1] + SPOUT_Y - 0.11 - (TOPS[0] + SURF));
  // 月 → 底座（龙口拨开时：水从星台前面一路落到底座上）
  const sMiss = makeStream(spout, new THREE.Vector3(-info[1].L, -0.11, 0), TOPS[1] + SPOUT_Y - 0.11 - PL - 0.01);
  // 星 → 受水壶
  const sC = makeStream(spouts[0], new THREE.Vector3(-info[0].L, -0.11, 0), TOPS[0] + SPOUT_Y - 0.11 - (LID_Y + 0.05));
  // 底座上的一摊水
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.3, 28), new THREE.MeshStandardMaterial({ color: 0x05090c, roughness: 0.04, metalness: 0.7, transparent: true, opacity: 0.85 }));
  puddle.rotation.x = -Math.PI / 2;
  puddle.scale.set(1.25, 0.8, 1);
  puddle.position.set(XS[1] - info[1].L * Math.cos(SPOUT_ASIDE), PL + 0.012, info[1].L * Math.sin(SPOUT_ASIDE));
  root.add(puddle);
  const streams = [sA, sB, sMiss, sC];

  let run = 0;

  // ---------- 总览里的点选范围 ----------
  const zone = new THREE.Mesh(new THREE.BoxGeometry(4.1, 4.3, 1.9), new THREE.MeshBasicMaterial());
  zone.position.set(-0.13, 2.15, 0);
  root.add(zone);

  shadowed(root);
  for (const s of streams) s.g.traverse((o) => (o.castShadow = o.receiveShadow = false));
  [spoutHit, wheelHit, rulerHit, pinHit, glyph, zone].forEach((o) => (o.castShadow = o.receiveShadow = false));

  const api: Clepsydra = {
    root,
    spout,
    spoutHit,
    pin,
    pinHit,
    wheel,
    wheelHit,
    wheelGlyph,
    rulerHit,
    segs: [seg1, seg2],
    tenon,
    plaque,
    zone,
    figure,
    markY: (t) => Y0 + SEG_STEP * t,
    hourAt: (y) => (y - Y0) / SEG_STEP,
    segPos: (i) => new THREE.Vector3(RX, bottoms[i], RZ),
    setTime(t) {
      figure.position.y = Y0 + SEG_STEP * t - HAND;
      // 一个时辰，轮子转 0.8 圈；顺时针是往前
      wheel.rotation.z = -t * Math.PI * 2 * 0.8;
    },
    setSegments(n) {
      seg1.visible = n >= 2;
      seg2.visible = n >= 3;
      tenon.visible = n < 3;
      tenon.position.set(RX, bottoms[n - 1] + lens[n - 1] + 0.028, RZ);
    },
    setPin(k) {
      // 先往外抽，再垂下去挂在壶肩
      const a = Math.min(1, k * 2);
      const b = Math.max(0, k * 2 - 1);
      pin.position.set(PIN_X, PIN_Y - b * 0.42, 0.02 + a * 0.42 + b * 0.03);
      pin.rotation.x = b * (Math.PI / 2);
    },
    setWater(mode, r = 0) {
      run = r;
      sA.g.visible = mode !== 'dry';
      sB.g.visible = sC.g.visible = mode === 'through';
      sMiss.g.visible = puddle.visible = mode === 'miss';
    },
    update(dt, t) {
      // 水珠顺着水线往下落；走得急的时候落得密
      const rate = 0.9 + run * 2.6;
      for (const s of streams) {
        if (!s.g.visible) continue;
        s.phase = (s.phase + dt * rate * (s === sMiss ? 0.55 : 1)) % 1;
        const k = s.phase * s.phase;
        s.drop.position.y = -k * s.len;
        const sc = 0.7 + 0.5 * (1 - s.phase);
        s.drop.scale.set(sc, sc * 1.5, sc);
      }
      streamMat.opacity = 0.42 + 0.2 * Math.sin(t * 7.3) * 0.5 + run * 0.2;
    },
  };
  api.setTime(REST_T);
  api.setSegments(1);
  api.setPin(0);
  api.setWater('dry');
  return api;
}
