import * as THREE from 'three';
import { paramAlong } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { box, hitMat, lathe, shadowed } from '../mats';
import type { L3Env } from './env3';
import { BAR_NAME, BAR_TOP, barRange, clashes, CROSSES, cutAt, GATE_BAR, gateOpen, jams, L3_FLAG, L3_SAVE, POT_START, readBars, slideBar, type Bars, type Cross } from './logic';
import { GATE_X, HOUSE, TANK } from './xiaoyang';

/** 一档走多远，也是交叉处一个缺口的宽 */
export const STEP = 0.1;
/** 两根横杆、两根竖杆离闸架中心各多远 */
const GAP = 0.2;
const THICK = 0.082;
/** 杆身（鼓起来的那一层）前后的厚，缺口里只剩后面一条暗铁片 */
const DEPTH = 0.05;

/** 第 i 根杆：横杆沿 +X 推进去，竖杆沿 +Y 抬起来 */
const across = (i: number) => i < 2;
/** 杆在另一根轴上的位置：上横、下横 → y；左竖、右竖 → x */
const LINE = [GAP, -GAP, -GAP, GAP];
/** 对面第 0、1 根在这根杆轴上的位置 */
const MEET = (i: number) => (across(i) ? [-GAP, GAP] : [GAP, -GAP]);
/** 杆身两头（杆自己的坐标，0 档时和闸架中心对齐） */
const ENDS = [
  [-0.7, 0.3],
  [-0.7, 0.3],
  [-0.47, 0.56],
  [-0.47, 0.6],
];

/**
 * 一、水闸：两根横杆、两根竖杆互相穿插（logic.ts 的 Bars）。
 * 拖着滑；点一下走一档，走到头或顶住了，下一点就往回走。推不动：杆撞一下弹回来，互相顶住的交叉处闪一下。
 * 金头的竖杆连着天池的闸板，抬到顶，水就放下来。
 */
export function setupGate(env: L3Env, opened: () => Promise<void>) {
  const { ctx, xy, has, active, busy } = env;
  const { state, input, hud, sfx, mats, stage, rig } = ctx;

  let b: Bars = readBars(state.get(L3_SAVE.bars, null), has(L3_FLAG.gate));
  const can = () => active() && !has(L3_FLAG.gate) && !busy.on;

  // ---- 杆身
  const frame = new THREE.Group();
  frame.position.set(HOUSE.x, HOUSE.y, HOUSE.z - 0.02);
  xy.root.add(frame);
  const solid = [0, 1, 2, 3].map((i) => {
    const m = (i === GATE_BAR ? mats.gold : mats.bronze).clone();
    m.onBeforeCompile = mats.bronze.onBeforeCompile;
    m.customProgramCacheKey = mats.bronze.customProgramCacheKey;
    // 横杆偏黄、竖杆偏深：穿在一起也分得清哪一段是哪根
    if (i < 2) m.color.multiplyScalar(1.02);
    else if (i === 2) m.color.set(new THREE.Color(1.15, 0.74, 0.5));
    return m;
  });
  // 缺口里剩的那条薄片：每根杆用自己的颜色压暗，看得出缺口两边是同一根
  const web = solid.map((m) => {
    const w = m.clone();
    w.onBeforeCompile = mats.bronze.onBeforeCompile;
    w.customProgramCacheKey = mats.bronze.customProgramCacheKey;
    w.color.multiplyScalar(0.42);
    return w;
  });
  const lip = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xc08a3a, emissiveIntensity: 0.5, metalness: 0.7, roughness: 0.35 });
  const bars = [0, 1, 2, 3].map((i) => {
    const g = new THREE.Group();
    const h = across(i);
    const [e0, e1] = ENDS[i];
    const put = (m: THREE.Object3D, s: number, z: number) => {
      m.position.set(h ? s : 0, h ? 0 : s, z);
      g.add(m);
    };
    const bar = (a: number, z: number, len: number, w: number, d: number, mat: THREE.Material, r = 0.006) => put(box(h ? len : w, h ? w : len, d, mat, r), a + len / 2, z);
    // 缺口：每个交叉处三档，是缺口的那一档在杆身上挖掉一格；挨着的并成一条长口
    const cuts: [number, number][] = [];
    MEET(i).forEach((c, k) => {
      for (let at = 0; at <= BAR_TOP; at++) if (cutAt(i, k, at)) cuts.push([c - at * STEP - STEP / 2, c - at * STEP + STEP / 2]);
    });
    cuts.sort((p, q) => p[0] - q[0]);
    let from = e0;
    for (const [c0, c1] of cuts) {
      if (c0 - from > 0.004) bar(from, DEPTH / 2, c0 - from, THICK, DEPTH, solid[i]);
      // 缺口两边一道亮沿：一眼看出是挖下去的口子
      if (c0 - from > 0.004) bar(c0 - 0.007, DEPTH / 2 + 0.001, 0.007, THICK + 0.004, DEPTH, lip, 0);
      from = Math.max(from, c1);
      if (!cuts.some(([q]) => Math.abs(q - c1) < 0.004)) bar(c1, DEPTH / 2 + 0.001, 0.007, THICK + 0.004, DEPTH, lip, 0);
    }
    if (e1 - from > 0.004) bar(from, DEPTH / 2, e1 - from, THICK, DEPTH, solid[i]);
    // 缺口后头连着的一条薄铁片（横杆的在前、竖杆的在后，互不相碰）
    bar(e0, h ? -0.007 : -0.017, e1 - e0, THICK * 0.72, 0.008, web[i], 0);
    // 把手：横杆左头一只拉环，左竖杆一颗铜珠，闸杆一只大金头
    if (h) {
      const knob = lathe([[0, -0.045], [0.05, -0.045], [0.062, -0.02], [0.062, 0.02], [0.05, 0.045], [0, 0.045]], mats.bronze, 28);
      knob.rotation.y = Math.PI / 2;
      put(knob, e0 - 0.02, DEPTH / 2);
    } else {
      const r = i === GATE_BAR ? 0.082 : 0.055;
      const ball = shadowed(new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), i === GATE_BAR ? mats.gold : mats.bronze));
      put(ball, e1 + r * 0.7, DEPTH / 2);
      const neck = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.03, 20), mats.bronzeDark));
      put(neck, e1, DEPTH / 2);
    }
    if (h) g.position.y = LINE[i];
    else g.position.x = LINE[i];
    frame.add(g);
    return g;
  });
  // 闸杆头上伸一条臂到天池前面，臂头垂下一根拉杆吊着闸板
  {
    const y = ENDS[GATE_BAR][1] + 0.0;
    const x0 = 0;
    const x1 = GATE_X - HOUSE.x - LINE[GATE_BAR];
    const arm = box(x1 - x0 + 0.03, 0.034, 0.034, mats.bronze, 0.008);
    arm.position.set((x0 + x1) / 2, y - 0.03, DEPTH / 2);
    const plateTop = TANK.y0 + 0.24 - HOUSE.y;
    const rod = box(0.026, y - 0.03 - plateTop, 0.026, mats.bronze, 0.006);
    rod.position.set(x1, (y - 0.03 + plateTop) / 2, DEPTH / 2 - 0.01);
    bars[GATE_BAR].add(arm, rod);
  }

  // ---- 交叉处的闪光：顶住时亮一下；举着透光镜，眼下互相顶住的几处一直亮
  const ringTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,0.55)');
    r.addColorStop(0.5, 'rgba(255,255,255,0.25)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#fff';
    g.lineWidth = 7;
    g.strokeRect(34, 34, 60, 60);
    return new THREE.CanvasTexture(c);
  })();
  const spots = CROSSES.map(([h, v]) => {
    const at = new THREE.Vector3(LINE[2 + v], LINE[h], DEPTH + 0.012);
    const mat = new THREE.MeshBasicMaterial({ map: ringTex, color: new THREE.Color(2.2, 0.42, 0.16), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.27), mat);
    flash.position.copy(at);
    flash.visible = false;
    flash.renderOrder = 6;
    frame.add(flash);
    const seen = new THREE.Group();
    seen.position.copy(at);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.19), ctx.lens.glowMat(ringTex, 0x8fe8ff, 1.9));
    seen.add(glow);
    ctx.lens.add(glow, 1);
    frame.add(seen);
    return { h, v, mat, flash, seen, t: 0 };
  });
  const flashAt = ([h, v]: Cross) => {
    const s = spots.find((o) => o.h === h && o.v === v)!;
    s.t = 1;
  };

  // ---- 位置
  /** 画面上每根杆停在哪（档，可带小数）；bump 是撞上去弹回来的一点点 */
  const shown = b.map(Number);
  const bump = [0, 0, 0, 0];
  /** 松了手自己走的那一程：竖杆往下是落下去的，磕一下；别的推过去、微微晃一下停住 */
  const run: ({ from: number; to: number; t: number } | null)[] = [null, null, null, null];
  let held: { i: number; q: number } | null = null;
  const place = () => {
    bars.forEach((g, i) => {
      const s = (shown[i] + bump[i]) * STEP;
      if (across(i)) g.position.x = s;
      else g.position.y = s;
    });
    xy.setGate((shown[GATE_BAR] + bump[GATE_BAR]) * STEP);
    const j = has(L3_FLAG.gate) ? [] : jams(b);
    for (const s of spots) s.seen.visible = j.some(([h, v]) => h === s.h && v === s.v);
  };
  place();

  const told = { jam: 0, end: 0 };
  /** 推不动：弹一下，顶住的交叉处闪一下 */
  const blocked = (i: number, dir: 1 | -1, hit?: Cross) => {
    bump[i] = 0.16 * dir;
    sfx.deny();
    if (!hit) return;
    flashAt(hit);
    told.jam++;
    const other = BAR_NAME[i < 2 ? 2 + hit[1] : hit[0]];
    if (told.jam <= 2) hud.say(`顶住了。闪光的那个交叉处，这根和${other}都是实心的，得有一根把缺口对过来。`, 6);
    else hud.say(`被${other}顶住了。`, 2.2);
  };
  const commit = (t: Bars) => {
    b = t;
    state.set(L3_SAVE.bars, [...b]);
    sfx.clunk(0.45);
  };
  const settle = async () => {
    if (!gateOpen(b) || has(L3_FLAG.gate)) return;
    held = null;
    busy.on = true;
    input.locked = true;
    state.set(L3_FLAG.gate);
    await wait(0.3);
    await opened();
    input.locked = false;
    busy.on = false;
  };

  // ---- 点：走一档。走到头、顶住了，下一点往回
  const heading: (1 | -1)[] = [1, 1, 1, 1];
  const tap = (i: number) => {
    if (b[i] === 0) heading[i] = 1;
    if (b[i] === BAR_TOP) heading[i] = -1;
    const r = slideBar(b, i, heading[i]);
    if (r.to) {
      commit(r.to);
      void settle();
      return;
    }
    blocked(i, heading[i], r.hit);
    heading[i] = heading[i] === 1 ? -1 : 1;
  };

  bars.forEach((g, i) => {
    const h = across(i);
    const [e0, e1] = ENDS[i];
    const pad = h ? 0.09 : i === GATE_BAR ? 0.16 : 0.12;
    const len = e1 - e0 + pad;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(h ? len : 0.25, h ? 0.25 : len, 0.12), hitMat());
    const mid = h ? (e0 - pad + e1) / 2 : (e0 + e1 + pad) / 2;
    hit.position.set(h ? mid : 0, h ? 0 : mid, DEPTH / 2);
    g.add(hit);
    // 横杆露在左边的头、竖杆露在上边的头，抓的地方再大一圈
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.16), hitMat());
    grip.position.set(h ? e0 - 0.02 : 0, h ? 0 : e1 + 0.04, DEPTH / 2);
    g.add(grip);

    let q0 = 0;
    let p0 = 0;
    let range = { lo: 0, hi: 0 };
    let struck = 0;
    const dir = new THREE.Vector3();
    const org = new THREE.Vector3();
    input.add(g, {
      name: BAR_NAME[i],
      views: ['gate'],
      cursor: h ? 'ew-resize' : 'ns-resize',
      enabled: can,
      onDragStart: (c) => {
        dir.set(h ? 1 : 0, h ? 0 : 1, 0).transformDirection(frame.matrixWorld);
        frame.localToWorld(org.set(h ? 0 : LINE[i], h ? LINE[i] : 0, DEPTH));
        p0 = paramAlong(c.ray, org, dir);
        q0 = b[i];
        range = barRange(b, i);
        struck = 0;
      },
      onDrag: (c) => {
        if (!can()) return;
        const want = q0 + (paramAlong(c.ray, org, dir) - p0) / STEP;
        const q = clamp(want, range.lo - 0.1, range.hi + 0.1);
        held = { i, q };
        const at = clamp(Math.round(q), range.lo, range.hi);
        if (at !== b[i]) {
          const t = b.slice();
          t[i] = at;
          commit(t as unknown as Bars);
          if (gateOpen(b)) return void settle();
        }
        // 往前还想走、走不动：撞一下（同一头一次拖动只撞一回）
        const over = want > range.hi + 0.45 ? 1 : want < range.lo - 0.45 ? -1 : 0;
        if (over && over !== struck) {
          struck = over;
          const end = over > 0 ? range.hi : range.lo;
          const t = b.slice();
          t[i] = end;
          const { hit: x } = slideBar(t as unknown as Bars, i, over as 1 | -1);
          if (x) blocked(i, over as 1 | -1, x);
          else sfx.tick(0.5);
        }
        if (Math.abs(want - clamp(want, range.lo, range.hi)) < 0.2) struck = 0;
      },
      onDragEnd: () => (held = null),
      onClick: () => tap(i),
    });
  });

  // ---- 每帧：跟到该在的那一档
  stage.onUpdate((dt) => {
    let moving = false;
    for (let i = 0; i < 4; i++) {
      const mine = held?.i === i;
      const d = (mine ? held!.q : b[i]) - shown[i];
      if (d || bump[i]) moving = true;
      if (mine) {
        run[i] = null;
        shown[i] = Math.abs(d) < 1e-3 ? held!.q : shown[i] + d * (1 - Math.exp(-dt * 30));
      } else if (d || run[i]) {
        let r = run[i];
        if (!r || r.to !== b[i]) r = run[i] = { from: shown[i], to: b[i], t: 0 };
        const fall = !across(i) && r.to < r.from;
        r.t = Math.min(1, r.t + dt / (fall ? 0.26 : 0.46));
        shown[i] = r.from + (r.to - r.from) * (fall ? ease.thud : ease.settle)(r.t);
        moving = true;
        if (r.t >= 1) {
          shown[i] = r.to;
          run[i] = null;
        }
      }
      bump[i] = Math.abs(bump[i]) < 2e-3 ? 0 : bump[i] * Math.exp(-dt * 11);
    }
    if (moving) place();
    for (const s of spots) {
      if (s.t <= 0 && !s.flash.visible) continue;
      s.t = Math.max(0, s.t - dt / 3.2);
      s.flash.visible = s.t > 0;
      s.mat.opacity = Math.min(1, s.t * 3) * (0.72 + 0.28 * Math.sin(s.t * 40));
    }
    if (held && (rig.current.id !== 'gate' || input.locked)) held = null;
  });
  if (clashes(b).length) console.error('水闸：开局就顶着', b);

  return {
    /** 直接落到开着的样子（读档） */
    setOpen: () => {
      b = readBars(state.get(L3_SAVE.bars, null), true);
      b.forEach((v, i) => (shown[i] = v));
      place();
    },
    /** 天池的水放下来，注满月壶 */
    pour: async () => {
      sfx.latch();
      jolt(rig, 0.012, 0.24);
      sfx.rumble(3);
      for (let i = 0; i < 6; i++) sfx.pluck(620 + ((i * 173) % 300), 0.08, 0.3 + i * 0.45);
      await xy.pour(true);
      await tween(3.2, (k) => {
        xy.setTank(1 - 0.94 * k);
        xy.setPots(POT_START.map((v) => v * k));
      }, ease.inOut);
      xy.setTank(0);
      await xy.pour(false);
    },
  };
}
