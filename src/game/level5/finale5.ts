import { clamp, ease, jolt, tween, wait } from '../../engine/tween';
import { closing, nextChapter } from '../passage';
import type { Ce } from './ce5';
import { padBox, type L5Env } from './env5';
import type { Gai } from './gai5';
import type { Jia } from './jia5';
import { L5_FLAG, L5_SAVE } from './logic';
import type { Men } from './men5';
import type { Ti } from './ti5';

/** 师父夹在盖子里的那一条。日头照的是他们手里这面镜子，月光照的是后头那只匣子 */
export const NOTE5 = {
  title: '盖里的字条',
  body: '「自非亭午夜分，不见曦月。」\n不到正午，见不着日头；\n不到半夜，见不着月亮。\n正午，拿日光照这面镜子。\n半夜，拿月光照那只匣子。\n忘了时辰，就听钟。',
  sign: '师记',
};

/** 全开的时候每只抽屉拉出多少：上短下长，像台阶 */
const STAIR = [0.34, 0.95, 1] as const;

export interface Fin {
  /** 花影落进玉圈：奁自己全开 */
  bloom(): Promise<void>;
  /** 一层层开合到 k（0 合着，1 全开）。信物的循环也用它 */
  open(k: number): void;
  /** 读档：开过了的样子 */
  opened(): void;
}

export function setupFinale(env: L5Env, o: { gai: Gai; men: Men; ti: Ti; ce: Ce; jia: Jia; carry: () => void }): Fin {
  const { ctx, has, active, busy, st } = env;
  const { input, state, sfx, hud, rig, inv } = ctx;
  const { gai, men, ti, ce, jia } = o;
  const F = L5_FLAG;

  /** 十来样动作各在哪一段走：先慢后快，后头的叠着前头的 */
  const seg = (k: number, a: number, b: number, e: (t: number) => number = ease.settle) => e(clamp((k - a) / (b - a), 0, 1));
  const open = (k: number) => {
    men.set(seg(k, 0, 0.34), seg(k, 0.05, 0.38));
    ti.set(0, STAIR[0] * seg(k, 0.3, 0.52, ease.outBack));
    ti.set(1, STAIR[1] * seg(k, 0.4, 0.61, ease.outBack));
    ti.set(2, STAIR[2] * seg(k, 0.49, 0.69, ease.outBack));
    ce.right(seg(k, 0.55, 0.78, ease.thud));
    ce.left(seg(k, 0.6, 0.82, ease.thud));
    // 荷叶往外一放，又收住
    const w = clamp((k - 0.68) / 0.24, 0, 1);
    jia.heye.open(1 - 0.32 * Math.sin(w * Math.PI));
  };
  const opened = () => {
    open(1);
    gai.disc(1, 1);
  };

  const bloom = async () => {
    if (has(F.bloom)) return;
    busy.on = true;
    input.locked = true;
    state.set(F.bloom);
    // 花影定在玉圈里：鸟落上枝头
    sfx.leaf(0, 1.3);
    sfx.bell(659.3, 0.16, 0, 3.2);
    sfx.bell(987.8, 0.1, 0.18, 3);
    void tween(3.2, (k) => st.setGlory(k), ease.inOutSine);
    // 先凑近看清楚：影子里的鸟、银片的枝，合成一幅
    void rig.go('gai5', 1.5);
    await wait(1.3);
    hud.say('镜背上的鸟透了出来，落在盖里那枝银花上。', 4.5);
    await wait(2.5);
    // 脚尖把铜舌压到底，簧放开；退开看它一层层全开
    sfx.latch();
    jolt(rig, 0.012, 0.2);
    void rig.go('quan5', 1.5);
    await wait(0.75);
    sfx.unwind(2.7);
    const hits: [number, () => void][] = [
      [0.3, () => sfx.board(0.6)], [0.46, () => sfx.clunk(0.4)], [0.56, () => sfx.clunk(0.5)], [0.65, () => sfx.clunk(0.65)],
      [0.72, () => (sfx.board(0.9), jolt(rig, 0.012, 0.2))], [0.77, () => (sfx.board(1), jolt(rig, 0.014, 0.22))], [0.84, () => sfx.leaf(3, 1)], [0.9, () => sfx.leaf(6, 1)],
    ];
    let i = 0;
    await tween(2.9, (k) => {
      open(k);
      while (i < hits.length && k >= hits[i][0]) hits[i++][1]();
    }, (t) => t ** 1.45);
    // 末了，盖里当中那块圆的自己转开
    sfx.slide(0.4, 0.5);
    await tween(0.55, (k) => gai.disc(k, 0), ease.inOut);
    sfx.latch();
    await tween(0.9, (k) => {
      gai.disc(1, k);
      jia.veil(1 - k);
    }, ease.settle);
    sfx.solve();
    await wait(0.9);
    await rig.go('gai5', 1.7);
    hud.say('盖子当中夹着一张字条。', 4);
    input.locked = false;
    busy.on = false;
  };

  const ending = async () => {
    if (busy.on) return;
    busy.on = true;
    input.locked = true;
    sfx.paper();
    await hud.showNote(NOTE5);
    // 读完：日头偏过去，花影散了，镜子还到手里
    await rig.go('quan5', 1.8);
    void tween(4.6, (k) => {
      st.setHour(0.9 * k);
      st.setGlory(1 - k);
      jia.shine(1 - clamp(k * 1.5, 0, 1));
    }, ease.inOutSine);
    await wait(2.4);
    sfx.pickup();
    const y = jia.lens.position.y;
    await tween(0.6, (k) => {
      jia.lens.position.y = y + 0.9 * k;
      jia.lens.scale.setScalar(1 - 0.6 * k);
    }, ease.in);
    jia.setLens(false);
    jia.lens.position.y = y;
    jia.lens.scale.setScalar(1);
    state.batch(() => {
      state.set(L5_SAVE.lens, false);
      state.set(F.finale);
      if (!inv.has('lens')) state.items.push('lens');
    });
    o.carry();
    await wait(1.5);
    hud.setChrome(false);
    sfx.finale();
    void rig.go('an5', 3.2);
    const pick = await closing(ctx, 5, '留在窗下');
    input.locked = false;
    busy.on = false;
    hud.setEnded(nextChapter(ctx, 6));
    if (pick === 'next') ctx.startL6?.();
  };
  const pad = padBox(1.5, 0.4, 1.6, [0, 0, 0], gai.slip);
  input.add(pad, {
    name: '师父的字条',
    views: ['gai5', 'quan5', 'an5'],
    cursor: 'pointer',
    enabled: () => active() && has(F.bloom) && !busy.on,
    // 凑近了看盖里的时候，抽一下也算拿；站在别处，拖着还是绕着看
    onDrag: (c) => {
      if (rig.current.id !== 'gai5') rig.orbit(c.dx, c.dy);
    },
    onDragEnd: (c) => {
      if (!c.click && rig.current.id === 'gai5' && Math.hypot(c.totalDx, c.totalDy) > 12) void ending();
    },
    onClick: () => void ending(),
  });
  return { bloom, open, opened };
}
