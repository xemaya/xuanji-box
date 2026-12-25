import * as THREE from 'three';
import { rayOnPlane } from '../../engine/interact';
import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { Pile, place, plate, ruyi, type P3 } from './craft5';
import { addGap, addPickup, addRemark, padBox, type L5Env } from './env5';
import { onFace, type Lac } from './lac5';
import { Y90 } from './lian5';
import { BEAD_END, beadHome, BEAD_START, boltIn, fixed, glide, got, inSpur, L5_FLAG, L5_SAVE, LANES, readBead, TRACK, type Pt } from './logic';
import { GROOVE, PATCH } from './paint5';
import { buildHuan, buildNiu, RING_W } from './parts5';
import { SIDE } from './size5';

/**
 * 两块侧板，后头各一层浅格。
 *   右：板上一道回纹沟，沟里一颗铜珠就是闩的柄。珠子拖过四处记号，露在板沿外头的两根闩尾各缩一截；拖到头，板子落下来。格里是提环。
 *   左：两只环座，只剩一只环，单拉一边板子歪着卡住。补上提环，两边一起提，板子往上一出槽，往外放平。格里是铜钮。
 * 板子的坐标：原点在下沿当中，x 往右（从外头看），y 往上，z 朝外。
 */
export interface Ce {
  /** 右、左侧板放平多少，0..1 */
  right(k: number): void;
  left(k: number): void;
  /** 沟里的珠子、左边板上那只环（闪一下高光用） */
  hands: { bead: THREE.Object3D; ring: THREE.Object3D };
  /** 读档、收尾要用：珠子到哪儿，闩尾就缩到哪儿 */
  bead(p: Pt): void;
}

const PW = SIDE.z * 2 - 0.02;
const PH = SIDE.y1 - SIDE.y0 - 0.015;

/** 挤出来的板：朝外的那一面贴描金，别的面归 rest。both：背面也贴 */
function faced(p: Pile, g: THREE.BufferGeometry, gild: THREE.Material, rest: THREE.Material, uv: (g: THREE.BufferGeometry) => THREE.BufferGeometry, m?: THREE.Matrix4, both = false): void {
  const f = g.index ? g.toNonIndexed() : g;
  const n = f.attributes.normal as THREE.BufferAttribute;
  const pick = (front: boolean) => {
    const out = new THREE.BufferGeometry();
    for (const [name, at] of Object.entries(f.attributes) as [string, THREE.BufferAttribute][]) {
      const v: number[] = [];
      for (let i = 0; i < at.count; i += 3) {
        if ((both ? Math.abs(n.getZ(i)) : n.getZ(i)) > 0.95 !== front) continue;
        for (let k = 0; k < 3 * at.itemSize; k++) v.push(at.array[i * at.itemSize + k]);
      }
      out.setAttribute(name, new THREE.Float32BufferAttribute(v, at.itemSize));
    }
    return out;
  };
  p.add(gild, uv(pick(true)), m);
  p.add(rest, pick(false), m);
}
export { faced };

/** 沟的外廓：沟是一棵树，沿着边走一圈就是一条闭合的线 */
function grooveOutline(): THREE.Path {
  const { u, w, x, y } = GROOVE;
  // 细格：每个格点、每段沟各占一格
  const nx = TRACK.w * 2 + 1;
  const ny = TRACK.h * 2 + 1;
  const on = new Set<number>();
  for (const [a, b] of LANES) for (const [i, j] of [[a[0] * 2, a[1] * 2], [a[0] + b[0], a[1] + b[1]], [b[0] * 2, b[1] * 2]]) on.add(j * nx + i);
  const is = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && on.has(j * nx + i);
  const X = (i: number) => -PW / 2 + x + Math.floor(i / 2) * u + (i % 2 ? w / 2 : -w / 2);
  const Y = (j: number) => y + Math.floor(j / 2) * u + (j % 2 ? w / 2 : -w / 2);
  // 每条边：沟在左手边
  const next = new Map<string, [number, number]>();
  const key = (i: number, j: number) => `${i},${j}`;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (!is(i, j)) continue;
      if (!is(i, j - 1)) next.set(key(i, j), [i + 1, j]);
      if (!is(i + 1, j)) next.set(key(i + 1, j), [i + 1, j + 1]);
      if (!is(i, j + 1)) next.set(key(i + 1, j + 1), [i, j + 1]);
      if (!is(i - 1, j)) next.set(key(i, j + 1), [i, j]);
    }
  const first = [...next.keys()][0];
  const pts: [number, number][] = [];
  let at = first;
  do {
    const [i, j] = at.split(',').map(Number);
    pts.push([X(i), Y(j)]);
    const n = next.get(at)!;
    at = key(...n);
  } while (at !== first && pts.length < 500);
  const path = new THREE.Path();
  pts.forEach(([a, b], i) => (i ? path.lineTo(a, b) : path.moveTo(a, b)));
  path.closePath();
  return path;
}
/** 沟里的格点 → 板子坐标 */
const spot = (p: Pt): [number, number] => [-PW / 2 + GROOVE.x + p[0] * GROOVE.u, GROOVE.y + p[1] * GROOVE.u];

function rect(w: number, h: number, r = 0.03): THREE.Shape {
  const s = new THREE.Shape();
  const x = w / 2;
  s.moveTo(-x + r, 0);
  s.lineTo(x - r, 0);
  s.quadraticCurveTo(x, 0, x, r);
  s.lineTo(x, h - r);
  s.quadraticCurveTo(x, h, x - r, h);
  s.lineTo(-x + r, h);
  s.quadraticCurveTo(-x, h, -x, h - r);
  s.lineTo(-x, r);
  s.quadraticCurveTo(-x, 0, -x + r, 0);
  return s;
}

export function setupCe(env: L5Env): Ce {
  const { ctx, has, active, busy, root, lac } = env;
  const { input, state, sfx, hud, rig, stage, mats } = ctx;
  const { black, red, gild, bronze, dark, gold } = lac;
  const F = L5_FLAG;

  const side = (s: 1 | -1) => {
    const base = new THREE.Group();
    base.position.set(s * SIDE.x, SIDE.y0 + 0.006, 0);
    base.rotation.y = s * Y90;
    const fall = new THREE.Group();
    base.add(fall);
    root.add(base);
    return { base, fall };
  };
  const R = side(1);
  const L = side(-1);
  const uvOf = (name: 'left' | 'right') => (g: THREE.BufferGeometry) => onFace(g, name, (i, p) => [((p.getX(i) + PW / 2) / PW) * PATCH[name].w, (p.getY(i) / PH) * PATCH[name].h]);
  const T = 0.055;

  // =====================================================================
  //  右侧板
  // =====================================================================
  {
    const p = new Pile();
    const s = rect(PW, PH);
    s.holes.push(grooveOutline());
    faced(p, plate(s, T, { bevel: 0.007 }).translate(0, 0, -T + 0.004), gild, dark, uvOf('right'));
    p.add(black, plate(rect(PW, PH), 0.05, { bevel: 0.004 }), place([0, 0, -T - 0.05]));
    // 沟底：磨亮的铜；里面一层朱漆
    p.block(bronze, [GROOVE.u * 7.6, GROOVE.u * 4.6, 0.006], [spot([3.5, 0])[0], spot([0, 2])[1], -T + 0.004]);
    p.block(red, [PW - 0.04, PH - 0.04, 0.012], [0, PH / 2, -T - 0.054]);
    // 沟头、沟尾各一只小铜圈
    for (const [q, m] of [[BEAD_START, bronze], [BEAD_END, gold]] as const) p.hoop(m, 0.068, 0.009, [...spot(q), 0.004] as P3, 'z', 28, 6);
    // 闩盒：两边上角，闩尾从这里头伸出去
    for (const k of [-1, 1]) {
      p.block(bronze, [0.17, 0.5, 0.055], [k * 0.985, PH - 0.262, 0.022], { c: 0.014 });
      p.add(gold, plate(ruyi(0.11, 0.24, 0.3), 0.01, { bevel: 0.003 }), place([k * 0.985, PH - 0.4, 0.05]));
      for (const y of [0.06, 0.45]) for (const x of [-0.055, 0.055]) p.nail(gold, 0.012, [k * 0.985 + x, PH - y, 0.05], 'z');
    }
    p.build(R.fall);
    // 奁身上扣闩尾的鼻子
    const w = new Pile();
    for (const k of [-1, 1]) for (const y of [0.1, 0.375]) {
      w.block(bronze, [0.15, 0.045, 0.02], [k * 0.985, PH + y, 0.066], { c: 0.006 });
      for (const x of [-0.062, 0.062]) w.block(bronze, [0.026, 0.045, 0.07], [k * 0.985 + x, PH + y, 0.032], { c: 0.005 });
    }
    w.build(R.base);
  }
  /** 闩尾：露在外头四截，每截一道金箍 */
  const STEP = 0.112;
  const bolts = new THREE.Group();
  {
    const p = new Pile();
    for (const k of [-1, 1]) {
      p.block(bronze, [0.078, 0.94, 0.032], [k * 0.985, PH - 0.01, 0.026], { c: 0.007 });
      p.nail(gold, 0.03, [k * 0.985, PH + 0.46, 0.026], 'y');
      for (let i = 0; i < 4; i++) p.block(gold, [0.09, 0.024, 0.044], [k * 0.985, PH + 0.07 + i * STEP, 0.026], { c: 0.006 });
    }
    p.build(bolts);
    R.fall.add(bolts);
  }
  const bead = new THREE.Group();
  {
    const p = new Pile();
    p.ball(gold, 0.05, [0, 0, 0.012]);
    p.hoop(bronze, 0.05, 0.008, [0, 0, 0.004], 'z', 20, 6);
    p.rod(bronze, 0.026, 0.05, [0, 0, -0.02], 'z', 12);
    p.build(bead);
    R.fall.add(bead);
  }
  let at: Pt = readBead(state.get(L5_SAVE.bead, null), has(F.right));
  let tail = boltIn(at);
  let shown = tail;
  const setBead = (p: Pt) => {
    at = p;
    const [x, y] = spot(p);
    bead.position.set(x, y, 0);
  };
  const setTail = (v: number) => {
    shown = v;
    bolts.position.y = -v * STEP;
  };
  setBead(at);
  setTail(tail);
  const right = (k: number) => (R.fall.rotation.x = SIDE.down * k);
  right(has(F.right) ? 1 : 0);

  const drop = async () => {
    busy.on = true;
    held = false;
    state.set(L5_SAVE.bead, [...BEAD_END]);
    state.set(F.right);
    setBead(BEAD_END);
    await wait(0.3);
    sfx.latch();
    await wait(0.25);
    // 没了闩，板子自己往外倒，砸到头弹一下
    void wait(0.46).then(() => {
      sfx.board(1);
      jolt(rig, 0.016, 0.26);
    });
    await tween(0.66, right, ease.thud);
    await wait(0.15);
    busy.on = false;
    hud.say('闩全缩回去了，侧板自己落了下来。', 4);
  };

  padBox(0.24, 0.24, 0.16, [0, 0, 0.04], bead);
  let held = false;
  let told = false;
  let lastSpur = -1;
  const org = new THREE.Vector3();
  const nor = new THREE.Vector3();
  const q = new THREE.Vector3();
  const off: [number, number] = [0, 0];
  const grid = (ray: THREE.Ray): Pt | null => {
    R.fall.localToWorld(org.set(0, 0, 0.01));
    nor.set(0, 0, 1).transformDirection(R.fall.matrixWorld);
    if (!rayOnPlane(ray, org, nor, q)) return null;
    R.fall.worldToLocal(q);
    return [(q.x + PW / 2 - GROOVE.x) / GROOVE.u, (q.y - GROOVE.y) / GROOVE.u];
  };
  input.add(bead, {
    name: '沟里的铜珠',
    views: ['you5'],
    enabled: () => active() && !has(F.right) && !busy.on,
    onDragStart: (c) => {
      const g = grid(c.ray);
      held = !!g;
      if (g) [off[0], off[1]] = [at[0] - g[0], at[1] - g[1]];
    },
    onDrag: (c) => {
      if (!held || busy.on) return;
      const g = grid(c.ray);
      if (!g) return;
      const to: Pt = [g[0] + off[0], g[1] + off[1]];
      const from = at;
      let p = at;
      for (let i = 0; i < 4; i++) {
        const n = glide(p, to);
        if (Math.hypot(n[0] - p[0], n[1] - p[1]) < 1e-4) break;
        p = n;
      }
      if (Math.floor(p[0] + 0.5) !== Math.floor(from[0] + 0.5) || Math.floor(p[1] + 0.5) !== Math.floor(from[1] + 0.5)) sfx.roll5();
      setBead(p);
      const n = boltIn(p);
      if (n !== tail) {
        if (n > tail) sfx.wind(n, 0.7);
        else sfx.tick(0.8);
        if (n === 1 && n > tail && !told) {
          told = true;
          hud.say('板沿上的闩缩进去一截。', 3);
        }
        tail = n;
      }
      const spur = inSpur(p);
      if (spur !== lastSpur) {
        lastSpur = spur;
        if (spur >= 0) sfx.tick(0.4);
      }
      if (beadHome(p)) void drop();
    },
    onDragEnd: () => {
      if (!held) return;
      held = false;
      if (!has(F.right)) state.set(L5_SAVE.bead, [...at]);
    },
    onClick: () => {
      sfx.roll5();
      hud.say('铜珠能在沟里滑，和板沿外头那两根闩连着。按住它拖。', 4);
    },
  });
  stage.onUpdate((dt) => {
    if (Math.abs(shown - tail) > 1e-3) setTail(shown + (tail - shown) * (1 - Math.exp(-dt * 14)));
    else if (shown !== tail) setTail(tail);
  });
  input.add(padBox(PW, PH + 0.4, 0.06, [0, PH / 2 + 0.2, 0.0], R.fall), {
    name: '右侧的板子',
    views: ['you5'],
    fallback: true,
    enabled: () => active() && !busy.on && !has(F.right),
    onClick: () => {
      sfx.deny();
      hud.say('板子扳不开。上沿外头露着两根铜闩，扣在奁身上。', 4);
    },
  });

  // ---- 格里：提环挂在两只小钩上
  const shelf = 0.62 + 0.03;
  {
    const p = new Pile();
    for (const x of [-RING_W / 2, RING_W / 2]) {
      p.rod(bronze, 0.012, 0.12, [x, 1.12, -SIDE.deep + 0.06], 'z', 8);
      p.nail(gold, 0.02, [x, 1.12, -SIDE.deep + 0.12], 'z');
    }
    powder(p, lac, [-0.68, shelf, -0.27], 0.17, 0.17);
    powder(p, lac, [0.72, shelf, -0.26], 0.14, 0.24);
    powder(p, lac, [-0.45, 0.012, -0.24], 0.19, 0.24);
    // 一卷包妆具的绢
    p.turned(red, [[0, -0.42], [0.1, -0.42], [0.115, -0.39], [0.115, 0.39], [0.1, 0.42], [0, 0.42]], [0.42, 0.13, -0.24], 'x', 24);
    for (const x of [0.2, 0.64]) p.hoop(gold, 0.118, 0.008, [x, 0.13, -0.24], 'x', 24, 6);
    p.build(R.base);
  }
  const huan = buildHuan(mats);
  huan.position.set(0, 1.105, -SIDE.deep + 0.12);
  huan.rotation.x = 0.06;
  R.base.add(huan);
  addPickup(env, huan, 'huan5', { views: ['you5'], when: () => has(F.right) && !has(got('huan5')), pad: 0.08 });

  // =====================================================================
  //  左侧板
  // =====================================================================
  const EYE = 0.42;
  const EY = 0.98;
  {
    const p = new Pile();
    faced(p, plate(rect(PW, PH), T, { bevel: 0.007 }).translate(0, 0, -T + 0.004), gild, black, uvOf('left'));
    p.add(black, plate(rect(PW, PH), 0.05, { bevel: 0.004 }), place([0, 0, -T - 0.05]));
    p.block(red, [PW - 0.04, PH - 0.04, 0.012], [0, PH / 2, -T - 0.054]);
    // 环座：两只，各一片菱花底、两只眼
    for (const k of [-1, 1]) {
      for (let i = 0; i < 4; i++) p.add(bronze, plate(ruyi(0.2, 0.2, 0.3), 0.014, { bevel: 0.004 }), place([k * EYE, EY, 0.002], [0, 0, i * Y90]));
      for (const x of [-RING_W / 2 + 0.03, RING_W / 2 - 0.03]) {
        p.rod(bronze, 0.036, 0.03, [k * EYE + x, EY, 0.018], 'z', 16);
        p.hoop(bronze, 0.03, 0.013, [k * EYE + x, EY, 0.05], 'x', 18, 8);
      }
      p.nail(gold, 0.03, [k * EYE, EY, 0.016], 'z');
    }
    p.build(L.fall);
  }
  const rings = [1, -1].map((k) => {
    const h = new THREE.Group();
    h.position.set(k * EYE, EY, 0.052);
    L.fall.add(h);
    return h;
  });
  rings[0].add(buildHuan(mats));
  const mine = buildHuan(mats);
  rings[1].add(mine);

  let lift = 0;
  /** 0..1：头两成往上出槽，往后往外放平 */
  const left = (k: number) => {
    lift = k;
    const up = clamp(k / 0.2, 0, 1);
    const out = clamp((k - 0.2) / 0.8, 0, 1);
    L.fall.position.y = 0.085 * up * (1 - ease.inOutSine(clamp(out * 1.6, 0, 1)));
    L.fall.position.z = 0.03 * up * (1 - out);
    L.fall.rotation.x = SIDE.down * out;
    // 提着的环：往外撇
    for (const r of rings) r.rotation.x = -1.15 * up * (1 - out) - 0.16 * out;
  };
  /** 没提齐：板子是歪着卡住的 */
  const SKEW = 0.018;
  const skew = (k: number) => (L.fall.rotation.z = SKEW * k);
  left(has(F.left) ? 1 : 0);
  skew(has(fixed('huan5')) ? 0 : 1);

  let running = false;
  const open = async () => {
    running = busy.on = true;
    const from = lift;
    state.set(F.left);
    if (from < 0.2) {
      sfx.slide(0.25, 0.8);
      await tween(0.32, (k) => left(from + (0.2 - from) * k), ease.stiff);
      sfx.clunk(0.4);
      await wait(0.1);
    }
    const a = lift;
    void wait(0.72).then(() => {
      sfx.board(0.85);
      jolt(rig, 0.012, 0.22);
    });
    // 两只环吊着，慢慢放下去，不是砸下去
    await tween(0.95, (k) => left(a + (1 - a) * k), ease.settle);
    running = busy.on = false;
    hud.say('两边一起提，板子出了槽，往外放平了。', 4);
  };
  const jam = async (k: 1 | -1) => {
    running = true;
    sfx.deny();
    const to = SKEW * (k > 0 ? 2.6 : -1);
    const from = L.fall.rotation.z;
    await tween(0.42, (t) => {
      const w = Math.sin(t * Math.PI);
      L.fall.rotation.z = from + (to - from) * w;
      rings[0].rotation.x = -1.1 * w;
    }, ease.out);
    L.fall.rotation.z = from;
    rings[0].rotation.x = 0;
    running = false;
    hud.say('只提得起这一头。板子歪着，在槽里卡死了。另一头的环座空着。', 5);
  };
  const pullable = () => active() && !has(F.left) && !busy.on && !running;
  rings.forEach((r) => padBox(RING_W + 0.3, 0.5, 0.26, [0, -0.1, 0.02], r));
  for (const [i, r] of rings.entries())
    input.add(r, {
      name: '提环',
      views: ['zuo5'],
      cursor: 'ns-resize',
      enabled: () => pullable() && (i === 0 || has(fixed('huan5'))),
      onDrag: (c) => {
        if (!pullable()) return;
        if (!has(fixed('huan5'))) {
          if (Math.abs(c.totalDy) > 26) void jam(1);
          return;
        }
        // 往上提、往外拉都算：手走多远，板子走多少
        const v = clamp(Math.hypot(c.totalDx * 0.4, c.totalDy) / (window.innerHeight * 0.42), 0, 0.5);
        left(v);
        if (v > 0.34) void open();
      },
      onDragEnd: (c) => {
        if (!pullable() || c.click) return;
        const from = lift;
        if (from > 0.1) return void open();
        if (from) void tween(0.25, (k) => left(from * (1 - k)), ease.thud).then(() => sfx.tick(0.8));
      },
      onClick: () => {
        if (!pullable()) return;
        if (has(fixed('huan5'))) void open();
        else void jam(1);
      },
    });
  const seat = padBox(0.62, 0.62, 0.2, [-EYE, EY - 0.08, 0.05], L.fall);
  addGap(env, {
    part: 'huan5',
    hit: seat,
    views: ['zuo5'],
    model: mine,
    miss: '这边两只铜眼空着，少了一只提环。那一头的还在。',
    fit: async () => {
      mine.visible = true;
      sfx.clunk(0.35);
      await tween(0.4, (k) => {
        mine.position.set(0, 0.3 * (1 - k), 0.4 * (1 - k));
        rings[1].rotation.x = -1.3;
      }, ease.out);
      mine.position.set(0, 0, 0);
      sfx.latch();
      // 环落下来，荡两下；板子跟着正过来
      await Promise.all([
        tween(0.8, (k) => (rings[1].rotation.x = -1.3 * (1 - k) * Math.cos(k * 9)), ease.out),
        wait(0.24).then(() => tween(0.36, (k) => skew(1 - k), ease.outBack)),
      ]);
      sfx.board(0.4);
      hud.say('提环成了一对，歪着的板子正过来了。', 4);
    },
  });
  input.add(padBox(PW, PH, 0.06, [0, PH / 2, 0], L.fall), {
    name: '左侧的板子',
    views: ['zuo5'],
    fallback: true,
    enabled: () => active() && !busy.on && !has(F.left),
    onClick: () => {
      sfx.deny();
      hud.say(has(fixed('huan5')) ? '板子上没有别的着手处，就这一对提环。' : '板子歪着，扳不动。上头两只环座，只剩一只提环。', 4);
    },
  });

  // ---- 格里：铜钮搁在一只小垫上
  {
    const p = new Pile();
    p.turned(red, [[0.17, 0], [0.18, 0.02], [0.165, 0.045], [0.11, 0.05], [0.09, 0.03], [0, 0.026]], [0, shelf, -0.26], 'y', 32);
    p.hoop(gold, 0.142, 0.005, [0, shelf + 0.052, -0.26], 'y', 32, 6);
    powder(p, lac, [-0.66, shelf, -0.27], 0.15, 0.2);
    powder(p, lac, [0.6, 0.012, -0.24], 0.2, 0.2);
    comb(p, lac, [-0.42, 0.012, -0.22]);
    comb(p, lac, [0.66, shelf + 0.01, -0.26], 0.72);
    p.build(L.base);
  }
  const niu = buildNiu(mats);
  niu.position.set(0, shelf + 0.16, -0.24);
  niu.rotation.set(-0.75, 0.25, 0);
  L.base.add(niu);
  addPickup(env, niu, 'niu5', { views: ['zuo5'], when: () => has(F.left) && !has(got('niu5')), pad: 0.1 });

  addRemark(env, '格子里的妆具', ['you5'], padBox(PW, PH, 0.3, [0, PH / 2, -0.3], R.base), '几只粉盒，一只长匣，都盖得严严的。', () => has(F.right));
  addRemark(env, '格子里的妆具', ['zuo5'], padBox(PW, PH, 0.3, [0, PH / 2, -0.3], L.base), '粉盒和梳子，搁得整整齐齐。', () => has(F.left));

  return { right, left, hands: { bead, ring: rings[0] }, bead: (p) => (setBead(p), setTail((tail = boltIn(p)))) };
}

/** 一只小粉盒：黑漆，盖上一道金边、一颗钮 */
export function powder(p: Pile, { black, gold, bronze }: Lac, [x, y, z]: P3, r: number, h: number): void {
  const m = h * 0.56;
  p.turned(black, [[0, 0], [r * 0.8, 0], [r * 0.86, 0.012], [r, 0.04], [r, m], [r * 1.03, m + 0.008], [r * 1.03, m + 0.03], [r * 0.98, h - 0.045], [r * 0.7, h - 0.008], [0, h]], [x, y, z], 'y', 32);
  p.hoop(gold, r * 1.02, 0.007, [x, y + m, z], 'y', 32, 6);
  p.hoop(gold, r * 0.66, 0.004, [x, y + h - 0.006, z], 'y', 28, 5);
  p.ball(bronze, 0.026, [x, y + h + 0.014, z]);
}

/** 一把半月梳 */
export function comb(p: Pile, { wood, gold }: Lac, [x, y, z]: P3, k = 1): void {
  const s = new THREE.Shape();
  s.absarc(0, 0, 0.26, 0.12, Math.PI - 0.12, false);
  s.lineTo(-0.25, 0.02);
  s.absarc(0, 0.02, 0.16, Math.PI - 0.1, 0.1, true);
  s.closePath();
  const m = place([x, y, z], [-0.5, 0, 0], [k, k, k]);
  p.add(wood, plate(s, 0.035, { bevel: 0.008 }), m);
  for (let i = 0; i < 19; i++) {
    const a = -0.225 + i * 0.025;
    const top = Math.sqrt(Math.max(0, 0.17 ** 2 - Math.min(0.165, Math.abs(a)) ** 2)) + 0.02;
    p.add(wood, new THREE.BoxGeometry(0.012, top, 0.018), m.clone().multiply(place([a, top / 2, 0.017])));
  }
  p.add(gold, new THREE.TorusGeometry(0.215, 0.006, 5, 24, 2.4), m.clone().multiply(place([0, 0, 0.036], [0, 0, 0.37])));
}
