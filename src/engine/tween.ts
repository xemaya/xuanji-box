export type Ease = (t: number) => number;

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
