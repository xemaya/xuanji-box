import * as THREE from 'three';
import type { Input } from '../../engine/interact';
import { freeRange, JADE, LIFT_W, liftOf, pinOff, PINS, SCRAPE, type Hooks } from './logic';
import { WALL_R } from './size6';

/**
 * 鼓身怎么转：按住往一边推，转角跟着手；钉子顶着杆的时候沉一点；松手靠惯性再走一截。
 * 走一度查一次钉子，转得再快也一颗不漏。
 *
 * 推不动有两种：叶轮歪着，叶子擦着炉沿，只晃得动几度，松手弹回来；绳绞着，钉子顶死在那根杆底下，停在那儿。
 * 曲子奏完以后它停在开头的角度，也只晃得动几度。
 */

export interface Spin {
  /** 现在转到几度（可以超过 360） */
  turn: number;
  /** 每秒几度 */
  speed: number;
  /** 自己转（结局、信物）：每秒几度；null 是交还给手 */
  auto: number | null;
  /** 自己转的时候停在哪一度；到了就停稳 */
  stopAt: number | null;
  set(turn: number): void;
  /** 自己转到 to 度，慢起慢停，路上的钉照样拨杆 */
  glide(to: number, dur: number): Promise<void>;
  /** 匀速转到 to 度停稳（奏曲子）。路上改 auto 就是换快慢 */
  play(rate: number, to: number): Promise<void>;
  update(dt: number): void;
  bind(input: Input, obj: THREE.Object3D, o: { name: string; views: string[]; enabled: () => boolean; onClick?: () => void }): void;
  /** 手正按着 */
  held: boolean;
}

export interface SpinHooks {
  wheel: () => boolean;
  /** 曲子奏完了，停在开头不走 */
  still: () => boolean;
  hooks: () => Hooks;
  /** 玉磬那一行有没有钉 */
  pin: () => boolean;
  /** 钉子把杆抬起几成 */
  lift: number[];
  /** 转到 turn 度 */
  move: (turn: number) => void;
  /** 钉子从第 k 根杆底下过去了 */
  drop: (k: number) => void;
  /** 叶子擦着炉沿：k 是擦得多重 */
  scrape: (k: number) => void;
  /** 顶死在第 row 根杆上 */
  jam: (row: number) => void;
  /** 手推过、又松开了。stuck：这一把根本没推动 */
  rest: (turn: number, stuck: boolean) => void;
}

/** 视线在鼓面上落在哪个方位（弧度，正南为 0、往右为正）。视线从鼓边上擦过去也算得出，接着往外数 */
function bearing(ray: THREE.Ray, at: THREE.Vector3): number {
  const ox = ray.origin.x - at.x;
  const oz = ray.origin.z - at.z;
  const { x: dx, z: dz } = ray.direction;
  const a = dx * dx + dz * dz;
  const b = ox * dx + oz * dz;
  const c = ox * ox + oz * oz - WALL_R * WALL_R;
  const d = b * b - a * c;
  const t = (-b - Math.sqrt(Math.max(0, d))) / a;
  const x = ox + dx * t;
  const z = oz + dz * t;
  const th = Math.atan2(x, z);
  return d >= 0 ? th : th + (Math.sign(x * dz - z * dx) || 1) * -(Math.hypot(x, z) / WALL_R - 1);
}

/** 按在案面、铜管上：手底下那一点绕着轴心走了多少（弧度）。快按到轴心上的，当成按在靠前一点的地方 */
function grip(at: THREE.Vector3, point: THREE.Vector3): (ray: THREE.Ray) => number {
  const y = point.y;
  const shift = Math.hypot(point.x - at.x, point.z - at.z) < 1.5 ? 1.9 : 0;
  let x = point.x - at.x;
  let z = point.z - at.z + shift;
  let sum = 0;
  return (ray) => {
    const t = (y - ray.origin.y) / ray.direction.y;
    if (!(t > 0) || t > 60) return sum;
    const nx = ray.origin.x + ray.direction.x * t - at.x;
    const nz = ray.origin.z + ray.direction.z * t - at.z + shift;
    sum += Math.atan2(nx * z - nz * x, Math.max(nx * x + nz * z, 0.6));
    [x, z] = [nx, nz];
    return sum;
  };
}

export function makeSpin(root: THREE.Object3D, h: SpinHooks): Spin {
  const at = new THREE.Vector3();
  let gone: (ray: THREE.Ray) => number = () => 0;
  let from = 0;
  let want = 0;
  let coast = 0;
  let wasJam = false;
  let trip: { from: number; to: number; t: number; dur: number; done: () => void } | null = null;
  let rub = 0;
  let arrived: (() => void) | null = null;
  /** 每颗钉刚过了杆：再转开这么远才重新顶得起来 */
  const over = PINS.map(() => false);
  const live = (i: number) => PINS[i].row !== JADE || h.pin();

  const lifts = (turn: number) => {
    h.lift.fill(0);
    PINS.forEach((p, i) => {
      if (!live(i)) return;
      const off = pinOff(p, turn);
      if (Math.abs(off) >= LIFT_W) over[i] = false;
      else if (!over[i]) h.lift[p.row] = Math.max(h.lift[p.row], liftOf(off));
    });
  };
  /** 走一小步（不超过一度） */
  const step = (d: number) => {
    const a = s.turn;
    const b = a + d;
    PINS.forEach((p, i) => {
      if (!live(i) || over[i]) return;
      const x = pinOff(p, a);
      const y = pinOff(p, b);
      if (Math.abs(x) < 20 && x !== y && ((x < 0 && y >= 0) || (x > 0 && y <= 0))) {
        over[i] = true;
        h.drop(p.row);
      }
    });
    s.turn = b;
  };
  const walk = (d: number) => {
    const n = Math.ceil(Math.abs(d));
    for (let i = 0; i < n; i++) step(d / n);
  };

  const s: Spin = {
    turn: 0,
    speed: 0,
    auto: null,
    stopAt: null,
    held: false,
    set(turn) {
      s.turn = turn;
      s.speed = coast = 0;
      over.fill(false);
      lifts(turn);
      h.move(turn);
    },
    play(rate, to) {
      s.auto = rate;
      s.stopAt = to;
      return new Promise((done) => (arrived = done));
    },
    glide(to, dur) {
      return new Promise((done) => (trip = { from: s.turn, to, t: 0, dur, done }));
    },
    update(dt) {
      if (dt <= 0) return;
      const before = s.turn;
      if (trip) {
        const q = trip;
        q.t = Math.min(1, q.t + dt / q.dur);
        const goal = q.from + (q.to - q.from) * (0.5 - 0.5 * Math.cos(q.t * Math.PI));
        if (goal !== s.turn) walk(goal - s.turn);
        if (q.t >= 1) {
          trip = null;
          q.done();
        }
      } else if (s.auto !== null) {
        let d = s.auto * dt;
        if (s.stopAt !== null && s.turn + d >= s.stopAt) {
          d = s.stopAt - s.turn;
          s.auto = 0;
          s.stopAt = null;
        }
        if (d) walk(d);
        if (!s.auto) {
          arrived?.();
          arrived = null;
        }
      } else if (h.still() || !h.wheel()) {
        // 叶子擦着、或者停住不走了：越推越沉，松手弹回来
        const goal = s.held ? SCRAPE * Math.tanh(want / 16) : 0;
        const k = s.held ? 16 : 9;
        s.turn += (goal - s.turn) * (1 - Math.exp(-dt * k));
        if (Math.abs(s.turn) < 0.01 && !s.held) s.turn = 0;
        if (!h.wheel()) rub += Math.abs(s.turn - before);
        if (rub > 0.55) {
          h.scrape(Math.min(1, Math.abs(s.turn - before) / (dt * 26)));
          rub = 0;
        }
      } else {
        const { lo, hi, loRow, hiRow } = freeRange(h.hooks());
        let d: number;
        if (s.held) {
          // 顶着杆的时候沉一点
          const load = Math.max(...h.lift);
          d = (from + want - s.turn) * (1 - Math.exp(-dt * (26 - 14 * load)));
          const max = 260 * dt;
          d = Math.max(-max, Math.min(max, d));
          coast += (d / dt - coast) * Math.min(1, dt * 12);
        } else {
          coast *= Math.exp(-dt * (1.9 + 1.2 * Math.max(...h.lift)));
          if (Math.abs(coast) < 1.2) coast = 0;
          d = coast * dt;
        }
        let jam = -1;
        if (s.turn + d > hi) [d, jam] = [hi - s.turn, hiRow];
        else if (s.turn + d < lo) [d, jam] = [lo - s.turn, loRow];
        if (d) walk(d);
        if (jam >= 0) {
          coast = 0;
          if (!wasJam) h.jam(jam);
        }
        // 从顶死的地方退开一点，才算又撞了一回
        wasJam = jam >= 0 || (wasJam && (hi - s.turn < 1.5 || s.turn - lo < 1.5));
      }
      s.speed = (s.turn - before) / dt;
      if (s.turn !== before) {
        lifts(s.turn);
        h.move(s.turn);
      }
    },
    bind(input, obj, o) {
      input.add(obj, {
        name: o.name,
        views: o.views,
        enabled: o.enabled,
        cursor: 'grab',
        onDragStart: (c) => {
          root.getWorldPosition(at);
          if (Math.hypot(c.point.x - at.x, c.point.z - at.z) < WALL_R - 0.3) gone = grip(at, c.point);
          else {
            const grab = bearing(c.ray, at);
            gone = (ray) => bearing(ray, at) - grab;
          }
          from = s.turn;
          want = 0;
          s.held = true;
          coast = 0;
          // 每按一回重新算：已经顶死了再推，也要再亮给人看一回
          wasJam = false;
        },
        onDrag: (c) => {
          if (!s.held) return;
          want = (gone(c.ray) * 180) / Math.PI;
          // 拖不动的时候，手走出去的那一截不攒着
          const r = h.wheel() ? freeRange(h.hooks()) : { lo: -Infinity, hi: Infinity };
          if (from + want > r.hi + 6) from = r.hi + 6 - want;
          if (from + want < r.lo - 6) from = r.lo - 6 - want;
        },
        onDragEnd: (c) => {
          if (!s.held) return;
          s.held = false;
          if (!c.click) h.rest(s.turn, h.still() || !h.wheel());
        },
        onClick: o.onClick,
      });
    },
  };
  return s;
}
