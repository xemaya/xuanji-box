export type Ease = (t: number) => number;

/** ease.haul 撞到头的时刻（占全程几成） */
export const HAUL_HIT = 0.84;

export const ease = {
  linear: (t: number) => t,
  in: (t: number) => t * t * t,
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outBounce: (t: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  // ---- 重东西的动法 ----
  /** 靠惯性走到头：过去一点点（2.5%），再晃回来停住。门、盖、转盘 */
  settle: (t: number) => (t >= 1 ? 1 : 1 - Math.exp(-10 * t) * (Math.cos(8.5 * t) + (10 / 8.5) * Math.sin(8.5 * t))),
  /** 落下去、磕一下、弹起一丝：闸板、插销、镇纸 */
  thud: (t: number) => {
    if (t < 0.7) return (t / 0.7) ** 2;
    const u = t < 0.9 ? (t - 0.7) / 0.2 : (t - 0.9) / 0.1;
    return 1 - (t < 0.9 ? 0.04 : 0.008) * 4 * u * (1 - u);
  },
  /** 锈住了的：先蹭动一丝，憋一下，才走得开。久没开过的抽屉、铜闩 */
  stiff: (t: number) => (t < 0.24 ? 0.035 * Math.sin((t / 0.24) * Math.PI * 0.5) : 0.035 + 0.965 * (1 - Math.cos(Math.PI * ((t - 0.24) / 0.76) ** 1.25)) * 0.5),
  /** stiff 走到头再晃一下：石门、抽屉、闸。到头那一刻在 HAUL_HIT 处，正好配一声响和 jolt */
  haul: (t: number): number => {
    if (t < HAUL_HIT) return ease.stiff(t / HAUL_HIT);
    const u = (t - HAUL_HIT) / (1 - HAUL_HIT);
    return 1 + 0.016 * Math.sin(u * Math.PI * 2) * (1 - u);
  },
};

interface Active {
  t: number;
  dur: number;
  fn: (k: number) => void;
  e: Ease;
  done: () => void;
}

const active: Active[] = [];

/** 逐帧补间。fn 收到的是缓动后的 0..1。 */
export function tween(dur: number, fn: (k: number) => void, e: Ease = ease.inOut): Promise<void> {
  return new Promise((resolve) => {
    if (dur <= 0) {
      fn(1);
      resolve();
      return;
    }
    fn(e(0));
    active.push({ t: 0, dur, fn, e, done: resolve });
  });
}

export function wait(dur: number): Promise<void> {
  return tween(dur, () => {}, ease.linear);
}

/** 到位的一震：镜头跟着轻轻一抖。只给分量重的机关用，amp 0.01–0.03 */
export function jolt(rig: { shake: number }, amp = 0.016, dur = 0.26): void {
  void tween(dur, (k) => (rig.shake = amp * (1 - k)), ease.out).then(() => (rig.shake = 0));
}

export function updateTweens(dt: number): void {
  for (let i = active.length - 1; i >= 0; i--) {
    const a = active[i];
    a.t += dt;
    const k = Math.min(1, a.t / a.dur);
    a.fn(a.e(k));
    if (k >= 1) {
      active.splice(i, 1);
      a.done();
    }
  }
}

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** 把角度差规整到 (-π, π] */
export const wrapPi = (a: number) => {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
};
