/**
 * 第四关《司南》的纯逻辑（2026-12-21 重做）。不碰 three.js，docs/levels/L4/logic.check.mjs 和求解器直接 import。
 *
 * 一句话：一辆不听话的指南车，把它修到会自己走。
 *
 * 坐标：一格 = station4.ts 的 CELL。x 向东、y 向北；角度从正北起顺时针（弧度）。车的中心是两轮轴的中点，轮距 2、轮半径 1。
 */

// =====================================================================
//  存档
// =====================================================================

export const L4_FLAG = {
  start: 'l4_start',
  /** 木人修好了：左右都转过，手一直指着窗 */
  ren: 'l4_ren',
  /** 鼓车挂上过 */
  gua: 'l4_tow',
  /** 重锤摇到过顶 */
  shang: 'l4_top',
  finale: 'l4_finale',
} as const;

/** 这一关的全部进度都在这一条里（齿轮、木楔、挂没挂车、上没上劲、左右转过没有） */
export const L4_SAVE = { state: 'l4_state' } as const;

/** 齿轮的物品名就是它在 S4 里的名字；木楔也是物品 */
export const L4_ITEM = { g12: 'chi12', g24: 'chi24', g36a: 'chi36a', g36b: 'chi36b', xie: 'muxie' } as const;

// =====================================================================
//  齿轮：随车轮转的主轮 → 中间两根轴 → 木人的轴
// =====================================================================

export type Gear = 'chi12' | 'chi24' | 'chi36a' | 'chi36b';
export const GEARS: readonly Gear[] = ['chi12', 'chi24', 'chi36a', 'chi36b'];
export const TEETH: Record<Gear, number> = { chi12: 12, chi24: 24, chi36a: 36, chi36b: 36 };
/** 主轮的齿数：固定在车里，车转多少它就转多少（两轮反着滚，轮距 2、轮半径 1，正好一比一） */
export const DRIVE = 24;
/** 三根能装齿轮的轴：中间两根、木人的 */
export type Slot = 0 | 1 | 2;
export const MAN: Slot = 2;
export type Slots = [Gear | null, Gear | null, Gear | null];

/**
 * 车转 1 度，木人在屋子里偏几度（0 = 手不动，1 = 跟着车转）。
 * 齿轮一只咬一只，每多一只就反一次；快慢只看两头的齿数，中间的不影响。
 * 中间一只都没有，主轮够不着木人的齿轮；木人轴上没有齿轮，也传不过去：木人跟着车转。
 */
export function drift(s: Slots): number {
  const f = s[MAN];
  const mids = (s[0] ? 1 : 0) + (s[1] ? 1 : 0);
  if (!f || !mids) return 1;
  return 1 + (mids % 2 ? -1 : 1) * (DRIVE / TEETH[f]);
}
/** 主轮能带动木人 */
export const linked = (s: Slots) => !!s[MAN] && !!(s[0] || s[1]);
export const steady = (s: Slots) => Math.abs(drift(s)) < 1e-9;

/** 哪里不对，一句白话（试转、试车以后都用它）；对了返回空串 */
export function fault(s: Slots): string {
  if (steady(s)) return '';
  if (!s[MAN]) return '木人的轴上没有齿轮，只能跟着车转。';
  if (!s[0] && !s[1]) return '木人的齿轮没咬上东西，只能跟着车转。';
  if (drift(s) > 1) return '车往哪边转，木人也往哪边转，越偏越远。';
  if (drift(s) > 0) return '木人往回转得太慢，没跟上车。';
  return '木人往回转得太快，转过了头。';
}

// =====================================================================
//  一局的状态
// =====================================================================

export type Where = Slot | 'hand' | 'door' | 'rack';
export type Wedge = 'car' | 'drum' | 'hand';
export interface S4 {
  /** 四只齿轮各在哪里 */
  gear: Record<Gear, Where>;
  /** 唯一一块木楔：指南车轮下、鼓车轮下、手里 */
  wedge: Wedge;
  /** 鼓车挂在指南车后面 */
  hitched: boolean;
  /** 重锤在顶上 */
  wound: boolean;
  /** 照现在这副齿轮，左、右各转过了没有 */
  left: boolean;
  right: boolean;
}

export const START: S4 = {
  gear: { chi24: 0, chi12: 2, chi36a: 'door', chi36b: 'rack' },
  wedge: 'car',
  hitched: false,
  wound: false,
  left: false,
  right: false,
};

/** 通关时的样子（读通关档用） */
export const SOLVED: S4 = {
  gear: { chi24: 2, chi12: 0, chi36a: 'door', chi36b: 'rack' },
  wedge: 'hand',
  hitched: true,
  wound: false,
  left: true,
  right: true,
};

export const slotsOf = (s: S4): Slots => {
  const out: Slots = [null, null, null];
  for (const g of GEARS) if (typeof s.gear[g] === 'number') out[s.gear[g] as Slot] = g;
  return out;
};
const clone = (s: S4): S4 => ({ ...s, gear: { ...s.gear } });
/** 轮子顶住了：楔塞在鼓车轮下；或者两辆车连着，塞在指南车轮下也一样 */
export const braced = (s: S4) => s.wedge === 'drum' || (s.wedge === 'car' && s.hitched);
/** 左右都转过、手没动过 */
export const repaired = (s: S4) => steady(slotsOf(s)) && s.left && s.right;
/** 车能在石盘上转 */
export const canTurn = (s: S4) => s.wedge !== 'car' && !s.hitched;

export type Act =
  | { do: 'take'; gear: Gear }
  | { do: 'put'; gear: Gear; slot: Slot }
  | { do: 'pull' }
  | { do: 'wedge'; at: 'car' | 'drum' }
  | { do: 'turn'; side: 'L' | 'R' }
  | { do: 'hitch' }
  | { do: 'unhitch' }
  | { do: 'wind' };

/** 做不了的原因 */
export type Why = 'blocked' | 'wedged' | 'hitched' | 'drumWedged' | 'loose' | 'wound' | 'noop';
export interface Result {
  s: S4;
  why?: Why;
  /** 抽掉木楔的后果：go 车自己走了；fall 锤落下来（没挂车） */
  then?: 'go' | 'fall';
}

export function act(s0: S4, a: Act): Result {
  const s = clone(s0);
  const no = (why: Why): Result => ({ s: s0, why });
  switch (a.do) {
    case 'take': {
      const at = s.gear[a.gear];
      if (at === 'hand') return no('noop');
      if (s.hitched && at !== 'rack') return no('blocked');
      s.gear[a.gear] = 'hand';
      if (typeof at === 'number') s.left = s.right = false;
      return { s };
    }
    case 'put': {
      if (s.hitched) return no('blocked');
      if (s.gear[a.gear] === a.slot) return no('noop');
      // 轴上原来那只换到手里
      const old = slotsOf(s)[a.slot];
      if (old) s.gear[old] = 'hand';
      s.gear[a.gear] = a.slot;
      s.left = s.right = false;
      return { s };
    }
    case 'pull':
      if (s.wedge === 'hand') return no('noop');
      {
        const held = braced(s);
        s.wedge = 'hand';
        if (s.wound && held) {
          s.wound = false;
          return { s, then: s.hitched ? 'go' : 'fall' };
        }
        return { s };
      }
    case 'wedge':
      if (s.wedge !== 'hand') return no('noop');
      s.wedge = a.at;
      return { s };
    case 'turn':
      if (s.hitched) return no('hitched');
      if (s.wedge === 'car') return no('wedged');
      if (a.side === 'L') s.left = true;
      else s.right = true;
      return { s };
    case 'hitch':
      if (s.hitched) return no('noop');
      if (s.wedge === 'drum') return no('drumWedged');
      s.hitched = true;
      return { s };
    case 'unhitch':
      if (!s.hitched) return no('noop');
      if (s.wound) return no('wound');
      if (s.wedge === 'drum') return no('drumWedged');
      s.hitched = false;
      return { s };
    case 'wind':
      if (s.wound) return no('noop');
      if (!braced(s)) return no('loose');
      s.wound = true;
      return { s };
  }
}

/** 试车没成，车退回棚里：鼓车回原处，楔在手里，齿轮不动 */
export const returned = (s: S4): S4 => ({ ...clone(s), hitched: false, wound: false, wedge: 'hand' });

/** 存档 → 状态。认不出来的就从头开始，不让坏档卡死 */
export function readState(v: unknown): S4 {
  const d = v as Partial<S4> | null;
  const fresh = clone(START);
  if (!d || typeof d !== 'object' || !d.gear || typeof d.gear !== 'object') return fresh;
  const s = clone(START);
  const used = new Set<Slot>();
  for (const g of GEARS) {
    const w = (d.gear as Record<string, unknown>)[g];
    const ok = w === 0 || w === 1 || w === 2 || w === 'hand' || (w === 'door' && g === 'chi36a') || (w === 'rack' && g === 'chi36b');
    if (!ok) return fresh;
    if (typeof w === 'number') {
      if (used.has(w as Slot)) return fresh;
      used.add(w as Slot);
    }
    s.gear[g] = w as Where;
  }
  if (d.wedge !== 'car' && d.wedge !== 'drum' && d.wedge !== 'hand') return fresh;
  s.wedge = d.wedge;
  s.hitched = d.hitched === true;
  s.wound = d.wound === true && braced(s);
  s.left = d.left === true;
  s.right = d.right === true;
  return s;
}

/** 手里该有的东西（物品栏照它来） */
export const inHand = (s: S4): string[] => [...GEARS.filter((g) => s.gear[g] === 'hand'), ...(s.wedge === 'hand' ? [L4_ITEM.xie] : [])];

// =====================================================================
//  齿轮板上的摆法：主轮、木人轴固定，中间两根轴在板上滑到咬合
// =====================================================================

export type P2 = [number, number];
/** 一齿占多少半径（节圆半径 = 齿数 × 它），车身本地单位 */
export const MODULE = 0.0092;
export const pitch = (teeth: number) => teeth * MODULE;
/** 板的范围、主轮和木人轴的位置（车身本地：x 向车右，y 向上；从车后看 x 朝右） */
export const BOARD = { x0: -0.7, x1: 0.7, y0: 0.52, y1: 2.02 } as const;
export const DRIVE_AT: P2 = [-0.47, 1.31];
export const MAN_AT: P2 = [0, 1.68];
const AD = MODULE * 2;

/** 两圆的交点 */
function cross(c0: P2, r0: number, c1: P2, r1: number): P2[] {
  const dx = c1[0] - c0[0], dy = c1[1] - c0[1];
  const d = Math.hypot(dx, dy);
  if (d > r0 + r1 || d < Math.abs(r0 - r1)) return [];
  const a = (d * d + r0 * r0 - r1 * r1) / (2 * d);
  const h = Math.sqrt(Math.max(0, r0 * r0 - a * a));
  const mx = c0[0] + (a * dx) / d, my = c0[1] + (a * dy) / d;
  return [
    [mx + (h * dy) / d, my - (h * dx) / d],
    [mx - (h * dy) / d, my + (h * dx) / d],
  ];
}
const outside = ([x, y]: P2, r: number) => Math.max(0, BOARD.x0 - (x - r - AD), x + r + AD - BOARD.x1, BOARD.y0 - (y - r - AD), y + r + AD - BOARD.y1);
/** 空着的轴歇在哪：挑一处不被齿轮盖住的 */
const REST: P2[] = [
  [0.3, 1.12],
  [-0.1, 0.92],
  [0.5, 1.5],
  [0.52, 0.78],
  [-0.5, 0.78],
  [-0.12, 0.66],
  [0.55, 1.12],
];

export interface Layout {
  /** 中间两根轴的位置 */
  mid: [P2, P2];
}

const layoutMemo = new Map<string, Layout>();
/** 只看齿数 */
export function layout(s: Slots): Layout {
  const n = s.map((g) => (g ? TEETH[g] : 0)) as [number, number, number];
  const key = n.join();
  const hit = layoutMemo.get(key);
  if (hit) return hit;
  const rs = pitch(DRIVE);
  // 木人轴上空着时，当它装着一只中号的来摆：中间的齿轮照样咬着主轮
  const rf = pitch(n[2] || 24);
  const mid: [P2 | null, P2 | null] = [null, null];
  const one: 0 | 1 | null = n[0] && !n[1] ? 0 : n[1] && !n[0] ? 1 : null;
  if (one !== null) {
    const r = pitch(n[one]);
    const c = cross(DRIVE_AT, rs + r, MAN_AT, rf + r);
    mid[one] = c.reduce((a, b) => (outside(b, r) < outside(a, r) - 1e-6 ? b : a));
  } else if (n[0] && n[1]) {
    const [ra, rb] = [pitch(n[0]), pitch(n[1])];
    let best = Infinity;
    for (let k = 0; k < 720; k++) {
      const t = (k * Math.PI) / 360;
      const p: P2 = [DRIVE_AT[0] + (rs + ra) * Math.cos(t), DRIVE_AT[1] + (rs + ra) * Math.sin(t)];
      const bad1 = outside(p, ra) + Math.max(0, ra + rf + AD - Math.hypot(p[0] - MAN_AT[0], p[1] - MAN_AT[1]));
      if (bad1 >= best) continue;
      for (const q of cross(p, ra + rb, MAN_AT, rf + rb)) {
        const bad = bad1 + outside(q, rb) + Math.max(0, rb + rs + AD - Math.hypot(q[0] - DRIVE_AT[0], q[1] - DRIVE_AT[1]));
        if (bad < best) {
          best = bad;
          mid[0] = p;
          mid[1] = q;
        }
      }
    }
  }
  // 空轴
  const solid: [P2, number][] = [
    [DRIVE_AT, rs],
    [MAN_AT, n[2] ? rf : 0.08],
  ];
  for (const i of [0, 1] as const) if (mid[i]) solid.push([mid[i]!, pitch(n[i])]);
  for (const i of [0, 1] as const) {
    if (mid[i]) continue;
    const gap = (p: P2) => Math.min(...solid.map(([c, r]) => Math.hypot(p[0] - c[0], p[1] - c[1]) - r));
    const p = REST.find((q) => gap(q) > 0.12) ?? REST.reduce((a, b) => (gap(b) > gap(a) ? b : a));
    mid[i] = p;
    solid.push([p, 0.08]);
  }
  const out: Layout = { mid: [mid[0]!, mid[1]!] };
  layoutMemo.set(key, out);
  return out;
}

/** 齿轮 1（齿数 n1、转角 a1）咬齿轮 2（齿数 n2），2 在 1 的 phi 方向：2 该转到多少，齿正好落进齿谷 */
export function mesh(n1: number, a1: number, n2: number, phi: number): number {
  const p1 = ((phi - a1) * n1) / (Math.PI * 2);
  return phi + Math.PI - ((0.5 - p1) * Math.PI * 2) / n2;
}

/** 车转了 theta（顺时针为正），三根轴上的齿轮各转到多少（没连上的不转） */
export function spin(s: Slots, theta: number, lay = layout(s)): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  let at = DRIVE_AT, n = DRIVE, a = theta;
  for (const i of [0, 1, 2] as const) {
    const g = s[i];
    if (!g || (i === 2 && n === DRIVE && at === DRIVE_AT)) continue;
    const p = i === 2 ? MAN_AT : lay.mid[i];
    a = mesh(n, a, TEETH[g], Math.atan2(p[1] - at[1], p[0] - at[0]));
    out[i] = a;
    at = p;
    n = TEETH[g];
  }
  return out;
}

// =====================================================================
//  路：石盘 → 出棚 → 左弯 → 一道缓弯 → 右边大弯 → 窗下
// =====================================================================

export interface Placed {
  x: number;
  y: number;
  ang: number;
}
/** 圆石盘的中心；车歇着时朝东 */
export const DISC: P2 = [-2.2, -10];
/** 两轮轴到挂钩：指南车往后、鼓车往前都是这么远。前后一样长，拐弯时后车才压着前车的辙走 */
export const TOW = 1.5;
/** 直路上两车中心相距 */
export const HITCH = TOW * 2;
/** 鼓车停的地方，朝南；推过来是往南走一段、在小石盘上转向东 */
export const PARK: Placed = { x: DISC[0] - HITCH, y: -5.6, ang: Math.PI };
/** 停车的地方：两轮轴中点 (5, 9)，朝南。第八关的月光照着这一处（level8/logic.ts 的 CAR），别挪 */
export const DOCK_GOAL = [5, 9, 2] as const;
/** 木人在车上的位置：离两轮轴中点往前 0.12 格 */
export const MAN_Z = 0.12;

type Seg = ['go', number] | ['bend', number, number];
/** go：直走多远；bend：转多少度（右为正）、半径 */
export const ROUTE: readonly Seg[] = [
  ['go', 2.8],
  ['bend', -90, 2.6],
  ['go', 3],
  ['bend', -60, 3.2],
  ['bend', 60, 3.2],
  ['go', 14.4 - 3.2 * Math.sqrt(3)],
  ['bend', 180, 2.5],
  ['go', 1],
];
const segLen = (g: Seg) => (g[0] === 'go' ? g[1] : (Math.abs(g[1]) * Math.PI * g[2]) / 180);
export const ROUTE_LEN = ROUTE.reduce((a, g) => a + segLen(g), 0);

function along(p: Placed, g: Seg, d: number): Placed {
  if (g[0] === 'go') return { x: p.x + Math.sin(p.ang) * d, y: p.y + Math.cos(p.ang) * d, ang: p.ang };
  const side = Math.sign(g[1]);
  const R = g[2];
  const cx = p.x + Math.cos(p.ang) * side * R;
  const cy = p.y - Math.sin(p.ang) * side * R;
  const a = p.ang + (side * d) / R;
  return { x: cx - Math.cos(a) * side * R, y: cy + Math.sin(a) * side * R, ang: a };
}
/** 从石盘起走了 d 格，车在哪、朝哪（d < 0：还在石盘后面那段直路上） */
export function routeAt(d: number): Placed {
  let p: Placed = { x: DISC[0], y: DISC[1], ang: Math.PI / 2 };
  if (d < 0) return along(p, ['go', 1], d);
  for (const g of ROUTE) {
    const L = segLen(g);
    if (d <= L) return along(p, g, d);
    p = along(p, g, L);
    d -= L;
  }
  return p;
}
/** 挂钩在哪 */
export const hookAt = (c: Placed): P2 => [c.x - Math.sin(c.ang) * TOW, c.y - Math.cos(c.ang) * TOW];
/** 鼓车跟在后面：轮轴中点压着同一条路，辕杆够着挂钩 */
export function followAt(d: number): Placed {
  const [hx, hy] = hookAt(routeAt(d));
  let lo = d - HITCH - 0.6, hi = d - TOW * 0.7;
  const gap = (t: number) => {
    const p = routeAt(t);
    return Math.hypot(p.x - hx, p.y - hy) - TOW;
  };
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (gap(m) > 0) lo = m;
    else hi = m;
  }
  const p = routeAt((lo + hi) / 2);
  return { x: p.x, y: p.y, ang: Math.atan2(hx - p.x, hy - p.y) };
}
/** 木人的手在屋子里指哪：起步时指着窗（正南），车一路转了多少，就按 drift 偏多少 */
export const handAt = (s: Slots, turned: number) => Math.PI + drift(s) * turned;

// =====================================================================
//  提示：照眼下的状态给三档，第三档说到能照做
// =====================================================================

export function hintsL4(s: S4, done: (flag: string) => boolean): string[] {
  if (done(L4_FLAG.finale)) return [];
  const slots = slotsOf(s);
  const fixed = steady(slots);
  if (s.wound && !s.hitched)
    return [
      '重锤升上去了，可是鼓车还没和指南车连上。',
      '鼓车轮子下面塞着木楔，推不过去。',
      '点木楔把它抽掉（锤会落下来，不要紧），点鼓车让它挂到指南车后面，再塞好木楔重新摇一次。',
    ];
  if (s.wound)
    return ['重锤吊到顶了，车已经憋着劲。', '只差轮子下面那块木楔还顶着。', '点一下轮子下面的木楔，把它抽掉，车就自己走。'];
  if (!s.hitched && !fixed) {
    if (s.wedge === 'car')
      return ['这辆车能在圆石盘上左右转，可现在转不动。', '看看车右边的轮子下面。', '点轮子下面的木楔，把它抽掉；再按住车辕左右拖，看木人的手还指不指着窗。'];
    const has24 = slots[MAN] === 'chi24';
    const both = !!slots[0] && !!slots[1];
    return [
      '按住车辕左右拖，看木人的手：车怎么转，他都该指着窗。毛病在车厢里，后门打得开。',
      '左边那只轮连着车轮，最上面那根轴连着木人。中间每多一只齿轮，木人转的方向就反一次；转得快还是慢，只看左边那只和木人轴上那只的大小。',
      has24
        ? both
          ? '木人轴上的齿轮装对了。中间只该有一只：点一下，把多出来的那只取下来，再左右各转一次车。'
          : '木人轴上的齿轮装对了。中间再装一只，随便哪只都行；然后左右各转一次车。'
        : '最上面木人那根轴，要装和左边那只一样大的齿轮（开局它装在中间）。中间只留一只，最小的就行。装好以后左右各转一次车。',
    ];
  }
  if (!s.hitched && fixed && !(s.left && s.right) && !done(L4_FLAG.ren)) {
    if (s.wedge === 'car') return ['齿轮装好了，转一转车试试。', '轮子下面塞着木楔，车转不动。', '点轮子下面的木楔抽掉它，再按住车辕，往左、往右各拖一次。'];
    return ['齿轮装好了，转一转车试试。', '往左、往右都要转到。', '按住车辕（或者车后面的横把），往左拖到头，再往右拖到头，看木人的手动不动。'];
  }
  if (!s.hitched) {
    if (s.wedge === 'drum') return ['车修好了，还缺一股劲。旁边的鼓车里吊着一只重锤。', '鼓车要先挂到指南车后面，可它轮子下面塞着木楔，滚不动。', '点鼓车轮子下面的木楔，把它抽掉；再点鼓车，它就滚过来挂上。'];
    return ['车修好了，还缺一股劲。旁边的鼓车里吊着一只重锤。', '鼓车要先挂到指南车后面，才推得动它。', '点一下鼓车，它就滚到指南车后面挂上。'];
  }
  if (!braced(s))
    return ['把重锤摇上去，车才有劲。按住鼓车旁边的摇柄试试。', '轮子没有东西顶着，一摇车就往前跑，锤又落下来。手里那块木楔正好能顶住轮子。', '在右边选中木楔，点鼓车右边的轮子，把它塞进去；再按住摇柄，一直摇到锤升到顶。'];
  return ['轮子顶住了，把重锤摇上去。', '摇柄在鼓车右边，按住别松。', '按住摇柄，一直到重锤升到顶、「嗒」一声卡住。'];
}
