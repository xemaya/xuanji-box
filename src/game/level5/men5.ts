import * as THREE from 'three';
import { angleAround } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait, wrapPi } from '../../engine/tween';
import type { G2 } from './brush5';
import { gold as ink } from './brush5';
import { Pile, place, plate, quatrefoil, ruyi } from './craft5';
import { faced } from './ce5';
import { addGap, padBox, type L5Env } from './env5';
import { drawDoorWith, onFace } from './lac5';
import { hingeLeaf } from './lian5';
import { fixed, L5_FLAG, L5_SAVE, readTurnOf } from './logic';
import { PATCH } from './paint5';
import { buildYu } from './parts5';
import { D, GATE } from './size5';

/**
 * 两扇镂空花板门。合缝当中一只圆窝，窝里两根断开的铜舌；圆玉背后的铜条把断舌接上，转半圈，两根舌头一起缩回去，门往外荡开。
 * 门扇的坐标：原点在合页一边的下角，x 往门缝，y 往上，z 朝外。右边那扇左右翻过来。
 */
const DW = GATE.x - 0.008;
const DH = GATE.y1 - GATE.y0 - 0.02;
const EYE = { r: 0.3, y: DH / 2 };
export const OPEN = 1.98;
/** 圆玉转到头，两根铜舌各往外退多少 */
const BACK = 0.34;

/** 花眼排在哪儿：[x, y, 半径] */
const HOLES: [number, number, number][] = [];
const DIAS: [number, number][] = [];
{
  const [nx, ny] = [8, 6];
  const [x0, x1, y0, y1] = [0.24, DW - 0.2, 0.2, DH - 0.2];
  const [dx, dy] = [(x1 - x0) / (nx - 1), (y1 - y0) / (ny - 1)];
  const clear = (x: number, y: number, r: number) => Math.hypot(x - DW, y - EYE.y) > EYE.r + 0.1 + r;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const [x, y] = [x0 + i * dx, y0 + j * dy];
      if (clear(x, y, 0.07)) HOLES.push([x, y, 0.082]);
      if (i < nx - 1 && j < ny - 1 && clear(x + dx / 2, y + dy / 2, 0.02)) DIAS.push([x + dx / 2, y + dy / 2]);
    }
}
/** 花眼四围描的金：花瓣边一圈，菱眼边一圈，圆窝外头两道 */
drawDoorWith((g: G2, w: number, h: number) => {
  g.save();
  g.scale(w / DW, h / DH);
  g.translate(0, DH);
  g.scale(1, -1);
  g.strokeStyle = ink();
  for (const [x, y, r] of HOLES) {
    g.lineWidth = 0.012;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      g.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.5 + 0.013, a - Math.PI / 2 + 0.16, a + Math.PI / 2 - 0.16);
    }
    g.closePath();
    g.stroke();
  }
  for (const [x, y] of DIAS) {
    g.lineWidth = 0.007;
    g.beginPath();
    for (const [a, b] of [[0.042, 0], [0, 0.042], [-0.042, 0], [0, -0.042]]) g.lineTo(x + a, y + b);
    g.closePath();
    g.stroke();
  }
  for (const [d, t] of [[0.085, 0.014], [0.108, 0.006]]) {
    g.lineWidth = t;
    g.beginPath();
    g.arc(DW, EYE.y, EYE.r + d, 0, Math.PI * 2);
    g.stroke();
  }
  g.lineWidth = 0.008;
  g.strokeRect(0.09, 0.09, DW - 0.18, DH - 0.18);
  g.restore();
});

export interface Men {
  /** 两扇门开多少，0..1。左右可以分开给 */
  set(l: number, r?: number): void;
}

export function setupMen(env: L5Env, opened: () => void): Men {
  const { ctx, has, active, busy, root, lac } = env;
  const { input, state, sfx, hud, rig, mats } = ctx;
  const { black, gild, bronze, gold, dark } = lac;
  const F = L5_FLAG;

  const doors = ([-1, 1] as const).map((s) => {
    const h = new THREE.Group();
    h.position.set(s * GATE.x, GATE.y0 + 0.01, D / 2 - 0.012);
    root.add(h);
    // 右扇的件照左扇造，位置左右翻：几何自己翻，不用负缩放
    const X = (x: number) => -s * x;
    const p = new Pile();
    const shape = new THREE.Shape();
    const n = 20;
    const pts: [number, number][] = [[0.004, 0], [DW, 0]];
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 - (Math.PI * i) / n;
      pts.push([DW + Math.cos(a) * EYE.r, EYE.y + Math.sin(a) * EYE.r]);
    }
    pts.push([DW, DH], [0.004, DH]);
    (s < 0 ? pts : [...pts].reverse()).forEach(([x, y], i) => (i ? shape.lineTo(X(x), y) : shape.moveTo(X(x), y)));
    shape.closePath();
    for (const [x, y, r] of HOLES) shape.holes.push(quatrefoil(X(x), y, r));
    for (const [x, y] of DIAS) {
      const q = new THREE.Path();
      [[0.026, 0], [0, 0.026], [-0.026, 0], [0, -0.026]].forEach(([a, b], i) => (i ? q.lineTo(X(x) + a, y + b) : q.moveTo(X(x) + a, y + b)));
      q.closePath();
      shape.holes.push(q);
    }
    // 花眼四围的金线，门背后照样描一遍：门开着的时候，看见的是背面
    faced(p, plate(shape, 0.075, { bevel: 0.006, seg: 5 }).translate(0, 0, -0.075), gild, black, (g) => onFace(g, 'door', (i, a) => [((s < 0 ? a.getX(i) : -a.getX(i)) / DW) * PATCH.door.w, (a.getY(i) / DH) * PATCH.door.h]), undefined, true);
    // 圆窝的铜口：两扇各半圈
    const lip = new THREE.Shape();
    const [r0, r1] = [EYE.r - 0.022, EYE.r + 0.058];
    const [a0, a1] = s < 0 ? [Math.PI / 2, Math.PI * 1.5] : [-Math.PI / 2, Math.PI / 2];
    lip.absarc(0, 0, r1, a0, a1, false);
    lip.absarc(0, 0, r0, a1, a0, true);
    lip.closePath();
    p.add(bronze, plate(lip, 0.03, { bevel: 0.007, seg: 32 }), place([X(DW), EYE.y, -0.006]));
    for (let i = 0; i < 6; i++) {
      const a = a0 + ((i + 0.5) / 6) * Math.PI;
      p.nail(gold, 0.013, [X(DW) + Math.cos(a) * (EYE.r + 0.018), EYE.y + Math.sin(a) * (EYE.r + 0.018), 0.024], 'z');
    }
    // 门缝的压条、四角的铜角叶
    for (const [y0, y1] of [[0.01, EYE.y - EYE.r - 0.05], [EYE.y + EYE.r + 0.05, DH - 0.01]]) p.block(bronze, [0.026, y1 - y0, 0.02], [X(DW - 0.015), (y0 + y1) / 2, 0.004], { c: 0.005 });
    for (const y of [0.02, DH - 0.02])
      for (const x of [0.02, DW - 0.045]) {
        // 角叶斜着朝门心
        const a = Math.atan2(y < 0.5 ? 1 : -1, X(x < 0.5 ? 1 : -1)) - Math.PI / 2;
        p.add(bronze, plate(ruyi(0.2, 0.2, 0.7), 0.012, { bevel: 0.004 }), place([X(x), y, 0.001], [0, 0, a]));
      }
    // 合页
    for (const y of [0.28, DH - 0.28]) {
      p.rod(bronze, 0.03, 0.26, [0, y, 0.008], 'y', 12);
      for (const q of [-1, 1]) p.nail(gold, 0.022, [0, y + q * 0.13, 0.008], 'y', q);
      hingeLeaf(p, lac, [X(0.02), y, 0.0], [0, 0, s < 0 ? 0 : Math.PI], 0.2, 0.2);
    }
    p.build(h);
    // 断了的铜舌：从门心伸进圆窝，断口参差
    const tongue = new THREE.Group();
    const t = new Pile();
    const bar = new THREE.Shape();
    const reach = EYE.r - 0.17;
    const teeth: [number, number][] = [[-0.1, -0.042], [reach - 0.02, -0.042], [reach + 0.012, -0.016], [reach - 0.016, 0.004], [reach + 0.02, 0.022], [reach - 0.01, 0.042], [-0.1, 0.042]];
    (s < 0 ? teeth : [...teeth].reverse()).forEach(([x, y], i) => {
      const px = X(DW - EYE.r + x);
      if (i) bar.lineTo(px, y);
      else bar.moveTo(px, y);
    });
    bar.closePath();
    t.add(bronze, plate(bar, 0.035, { bevel: 0.005 }), place([0, EYE.y, -0.06]));
    t.build(tongue);
    // 舌头的尾巴穿到门面上来，在一道明槽里走：圆玉转多少，它往外退多少
    const tail = new THREE.Group();
    const q = new Pile();
    const x0 = DW - EYE.r - 0.06;
    q.block(gold, [0.3, 0.05, 0.022], [X(x0 + 0.08), EYE.y, 0.022], { c: 0.005 });
    q.block(bronze, [0.05, 0.1, 0.036], [X(x0 - 0.08), EYE.y, 0.026], { c: 0.01 });
    q.ball(gold, 0.03, [X(x0 - 0.08), EYE.y, 0.05], [1, 1, 0.7]);
    q.build(tail);
    tongue.add(tail);
    h.add(tongue);
    // 明槽：一条乌铜底，两头各一道箍，槽边一格一格的刻度
    const rail = new Pile();
    const far = x0 - 0.08 - BACK - 0.05;
    rail.block(dark, [x0 + 0.02 - far, 0.13, 0.012], [X((x0 + 0.02 + far) / 2), EYE.y, 0.004], { c: 0.004 });
    for (const y of [-0.066, 0.066]) rail.block(bronze, [x0 + 0.02 - far, 0.016, 0.024], [X((x0 + 0.02 + far) / 2), EYE.y + y, 0.008], { c: 0.004 });
    rail.block(bronze, [0.022, 0.148, 0.026], [X(far), EYE.y, 0.008], { c: 0.004 });
    for (let i = 0; i <= 4; i++) for (const y of [-0.05, 0.05]) rail.block(gold, [0.008, 0.02, 0.006], [X(x0 - 0.08 - (BACK * i) / 4), EYE.y + y, 0.012]);
    rail.build(h);
    return { h, s, tongue };
  });
  // 窝底：一块乌铜，装在右扇背后，圆玉的轴就落在它当中
  {
    const p = new Pile();
    p.turned(dark, [[EYE.r + 0.03, -0.13], [EYE.r + 0.03, -0.075], [EYE.r - 0.004, -0.075], [EYE.r - 0.004, -0.105], [0.06, -0.105], [0.05, -0.095], [0, -0.095]], [-DW, EYE.y, 0], 'z', 48);
    p.build(doors[1].h);
  }
  const set = (l: number, r = l) => {
    doors[0].h.rotation.y = -OPEN * l;
    doors[1].h.rotation.y = OPEN * r;
  };
  set(has(F.doors) ? 1 : 0);

  // ---- 圆玉
  const knob = new THREE.Group();
  knob.position.set(-DW, EYE.y, 0);
  doors[1].h.add(knob);
  const yu = buildYu(mats);
  knob.add(yu);
  padBox(0.66, 0.66, 0.24, [0, 0, 0.04], knob);
  let turn = has(F.doors) ? 1 : readTurnOf(state.get(L5_SAVE.jade, 0));
  const setTurn = (k: number) => {
    turn = k;
    knob.rotation.z = -Math.PI * k;
    // 两根舌头跟着一点点往外退；往哪边转都一样
    for (const { tongue, s } of doors) tongue.position.x = s * BACK * Math.abs(k);
  };
  setTurn(turn);

  const swing = async () => {
    busy.on = true;
    state.set(L5_SAVE.jade, 1);
    state.set(F.doors);
    sfx.latch();
    await wait(0.28);
    // 先弹开一条缝，再荡出去，到头轻轻一晃
    await tween(0.22, (k) => set(0.045 * k), ease.out);
    sfx.creak5(0.7, 0.6);
    void wait(0.62).then(() => {
      sfx.board(0.55);
      jolt(rig, 0.008, 0.2);
    });
    await Promise.all([
      tween(1.15, (k) => (doors[0].h.rotation.y = -OPEN * (0.045 + 0.955 * k)), ease.settle),
      wait(0.12).then(() => tween(1.15, (k) => (doors[1].h.rotation.y = OPEN * (0.045 + 0.955 * k)), ease.settle)),
    ]);
    busy.on = false;
    opened();
  };
  let g0 = 0;
  let t0 = 0;
  let notch = 0;
  const canTurn = () => active() && has(fixed('yu5')) && !has(F.doors) && !busy.on;
  const Z = new THREE.Vector3(0, 0, 1);
  const Xa = new THREE.Vector3(1, 0, 0);
  const finish = (dur: number) => {
    const from = turn;
    const to = from < 0 ? -1 : 1;
    busy.on = true;
    void tween(dur * (1 - Math.abs(from)), (k) => {
      setTurn(from + (to - from) * k);
      const n = Math.floor(Math.abs(turn) * 6);
      if (n > notch) sfx.tick(0.9);
      notch = n;
    }, ease.inOutSine).then(swing);
  };
  input.add(knob, {
    name: '圆玉',
    views: ['zheng5'],
    enabled: canTurn,
    onDragStart: (c) => {
      g0 = angleAround(c.ray, knob, Z, Xa) ?? 0;
      t0 = turn;
    },
    onDrag: (c) => {
      if (!canTurn()) return;
      const a = angleAround(c.ray, knob, Z, Xa);
      if (a === null) return;
      // 顺着手转：转多少算多少
      t0 = clamp(t0 - wrapPi(a - g0) / Math.PI, -1, 1);
      g0 = a;
      setTurn(t0);
      const n = Math.floor(Math.abs(turn) * 6);
      if (n !== notch) sfx.tick(0.9);
      notch = n;
      if (Math.abs(turn) > 0.9) finish(0.6);
    },
    onDragEnd: (c) => {
      if (!canTurn() || c.click) return;
      // 差不多了，自己走完
      if (Math.abs(turn) > 0.68) return finish(0.7);
      state.set(L5_SAVE.jade, turn);
      if (Math.abs(turn) > 0.08) hud.say('两根铜舌跟着往外退了一截，还没退出门缝。', 3.5);
    },
    onClick: () => canTurn() && finish(0.9),
  });

  addGap(env, {
    part: 'yu5',
    hit: padBox(0.72, 0.72, 0.16, [-DW, EYE.y, 0.02], doors[1].h),
    views: ['zheng5'],
    model: yu,
    miss: '圆窝空着，里头两根铜舌从当中断开了，一左一右够不着。门就是它们扣着的。',
    fit: async () => {
      yu.visible = true;
      setTurn(0);
      await tween(0.5, (k) => {
        yu.position.z = 0.7 * (1 - k);
        yu.rotation.z = 0.5 * (1 - k);
      }, ease.inOut);
      sfx.latch();
      jolt(rig, 0.006, 0.16);
      sfx.bell(1318, 0.06, 0.06, 1.4);
      await wait(0.2);
      hud.say('铜条两头咔地卡住断舌，接上了。圆玉转得动。', 4.5);
    },
  });

  input.add(padBox(DW * 2, DH, 0.05, [0, DH / 2 + GATE.y0, D / 2 - 0.02], root), {
    name: '两扇花板门',
    views: ['zheng5'],
    fallback: true,
    enabled: () => active() && !busy.on && !has(F.doors),
    onClick: () => {
      sfx.deny();
      hud.say(has(fixed('yu5')) ? '门还扣着。圆玉接着两根铜舌，要转它。' : '门推不开。从花眼里看进去，里头三只抽屉，当中那只陷在后头。', 4.5);
    },
  });
  return { set };
}
