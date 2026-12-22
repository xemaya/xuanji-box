import { SAVE_KEY, SAVE_VERSION, saveStore, type Ctx } from './game/ctx';

/**
 * 验收用的工具，只在 ?play 下装上（挂在 window.__xj 上）。三件事，对应三类漏检：
 *
 *   fixtures / load   存档夹具由「真的玩到那一步」自动录下来，不手写——手写的会漏 flag
 *   cost              每一步花了多少次点、多少次拖、拖了几屏、换了几次机位、点了几次提示
 *   click/drag/circle/sloppy   合成手势；sloppy 是一组「画歪了的」手势，测机关认不认
 *
 * 坐标一律是页面的 CSS 像素（截图像素 × innerWidth / 截图宽）。
 */

const FIX_KEY = 'xuanji-box-fixtures';

/** ?perf 只显示本机最近一秒的实际出帧，独立于验收脚本的时间加速。 */
export function showFrameRate(stage: Ctx['stage']) {
  const meter = document.createElement('div');
  meter.className = 'frame-rate';
  meter.setAttribute('aria-hidden', 'true');
  document.body.append(meter);
  let start = performance.now();
  let prev = start;
  let frames = stage.frames;
  let worst = 0;
  const reset = () => {
    start = prev = performance.now();
    frames = stage.frames;
    worst = 0;
  };
  document.addEventListener('visibilitychange', reset);
  const measure = () => {
    requestAnimationFrame(measure);
    if (stage.paused || document.hidden) return reset();
    const now = performance.now();
    worst = Math.max(worst, now - prev);
    prev = now;
    if (now - start < 1000) return;
    const fps = Math.round(1000 * (stage.frames - frames) / (now - start));
    meter.textContent = `${fps} FPS · 最慢 ${Math.round(worst)} ms · ${stage.sceneWidth}×${stage.sceneHeight}`;
    reset();
  };
  requestAnimationFrame(measure);
}

interface Snap {
  flags: Record<string, unknown>;
  items: string[];
}
interface Cost {
  step: string;
  clicks: number;
  drags: number;
  /** 拖过的总路程，以屏幕短边为 1 */
  screens: number;
  views: number;
  hints: number;
}

export function installDev(ctx: Ctx, run: (sec: number) => Promise<void>) {
  const { state, rig, stage, hud } = ctx;
  const cv = stage.canvas;

  // ---------- 存档夹具：每立一个新 flag，录一份当时的存档 ----------
  let fixtures: Record<string, Snap> = {};
  try {
    fixtures = JSON.parse(localStorage.getItem(FIX_KEY) ?? '{}');
  } catch {
    /* 坏了就重录 */
  }

  // ---------- 操作成本：两个新 flag 之间算一步 ----------
  const blank = () => ({ clicks: 0, drags: 0, px: 0, views: 0, hints: 0 });
  let cur = blank();
  const cost: Cost[] = [];
  let down: { x: number; y: number; len: number } | null = null;
  cv.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, len: 0 }), true);
  cv.addEventListener(
    'pointermove',
    (e) => {
      if (!down) return;
      down.len += Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down.x = e.clientX;
      down.y = e.clientY;
    },
    true,
  );
  cv.addEventListener(
    'pointerup',
    () => {
      if (!down) return;
      if (down.len > 6) {
        cur.drags++;
        cur.px += down.len;
      } else cur.clicks++;
      down = null;
    },
    true,
  );
  rig.onChange.push(() => cur.views++);
  const hint0 = hud.onHint;
  hud.onHint = () => {
    cur.hints++;
    return hint0 ? hint0() : [];
  };

  const set0 = state.set.bind(state);
  state.set = (k: string, v: unknown = true) => {
    const fresh = !state.flags[k];
    set0(k, v);
    if (!fresh) return;
    const { px, ...rest } = cur;
    cost.push({ step: k, ...rest, screens: +(px / Math.min(window.innerWidth, window.innerHeight)).toFixed(1) });
    cur = blank();
    // 等这一拍里跟着改的物品栏也落定了再录
    window.setTimeout(() => {
      fixtures[k] = JSON.parse(JSON.stringify({ v: SAVE_VERSION, flags: state.flags, items: state.items }));
      try {
        localStorage.setItem(FIX_KEY, JSON.stringify(fixtures));
      } catch {
        /* 存不下就只留在内存里 */
      }
    }, 0);
  };

  // ---------- 合成手势 ----------
  const fire = (type: string, x: number, y: number) => cv.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 9, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true }));
  let seed = 1;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  const click = async (x: number, y: number) => {
    fire('pointerdown', x, y);
    fire('pointerup', x, y);
    await run(0.2);
  };
  const drag = async (x0: number, y0: number, x1: number, y1: number, n = 24) => {
    fire('pointerdown', x0, y0);
    for (let i = 1; i <= n; i++) {
      fire('pointermove', x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
      if (i % 4 === 0) await run(0.03);
    }
    fire('pointerup', x1, y1);
    await run(0.3);
  };
  /**
   * 从 (x, y) 按下，绕 (x+offX, y+offY) 画圈。turns > 0 顺时针（屏幕上看）。
   * squash 把圈压扁（斜着看的旋钮），jitter 是每个采样点的抖动像素。
   */
  const circle = async (x: number, y: number, o: { r?: number; turns?: number; offX?: number; offY?: number; squash?: number; jitter?: number; samples?: number } = {}) => {
    const { r = 40, turns = 1, offX = 0, offY = 0, squash = 0.65, jitter = 1, samples = 60 } = o;
    const cx = x + offX;
    const cy = y + offY;
    const t0 = Math.atan2(y - cy, x - cx);
    fire('pointerdown', x, y);
    const n = Math.round(samples * Math.abs(turns));
    for (let i = 1; i <= n; i++) {
      const t = t0 + Math.sign(turns) * (i / samples) * Math.PI * 2;
      fire('pointermove', cx + r * Math.cos(t) + rnd() * 2 * jitter, cy + r * squash * Math.sin(t) + rnd() * 2 * jitter);
      if (i % 6 === 0) await run(0.02);
    }
    fire('pointerup', cx, cy);
    await run(0.3);
  };
  /**
   * 一组画歪了的圈：小圈、大圈、偏心、手抖，各顺逆一次，最后直线来回蹭。
   * read 读出被拧的那个量；返回每一种手势下它变了多少。
   * 合格：顺逆方向相反且每种都动了；蹭的那一行是 0。
   */
  const sloppy = async (x: number, y: number, read: () => number) => {
    const rows: { gesture: string; delta: number }[] = [];
    const cases: [string, Parameters<typeof circle>[2]][] = [
      ['小圈', { r: 14, jitter: 1 }],
      ['大圈', { r: 90, jitter: 1.5 }],
      ['偏心', { r: 50, offX: 50, offY: -35, jitter: 1.5 }],
      ['手抖', { r: 35, jitter: 3, samples: 90 }],
    ];
    for (const [name, o] of cases) {
      for (const dir of [1, -1]) {
        const before = read();
        await circle(x, y, { ...o, turns: 0.7 * dir });
        rows.push({ gesture: `${name} ${dir > 0 ? '顺' : '逆'}`, delta: read() - before });
      }
    }
    const before = read();
    fire('pointerdown', x, y);
    for (let k = 0; k < 6; k++) for (let i = 0; i < 20; i++) fire('pointermove', x + (k % 2 ? 60 - i * 3 : i * 3), y + rnd() * 2);
    fire('pointerup', x, y);
    await run(0.3);
    rows.push({ gesture: '直线来回蹭', delta: read() - before });
    return rows;
  };

  /**
   * 美术基准截图：把眼下这一帧缩成 1024 宽的 webp，存到 docs/art/shots/<set>/<name>.webp（只在 npm run dev 下有效）。
   * 截之前先 resize 到 1024×768（横）或 375×812（竖），免得构图和基准对不上。
   *
   * 只截得到 canvas：3D 画面，加上页面上别的可见 canvas（寻星盘这类）按原位叠上去。
   * HTML 叠层——窥管圆窗、准星、读数牌、字幕、物品栏——都不在图里。
   * 读数、准星长在 HUD 上的机关（第二关正极、量星），验收第 2、5 道要用浏览器整页截图（docs/ACCEPTANCE.md）。
   *
   * 截的那一帧一律按像素比 2 渲染、再缩到 1024 宽，和第一关基准的截法一致：调色那一层的颗粒是一个设备像素一颗，
   * 像素比 1 下截，暗部的高频噪声约是像素比 2 的 3 倍（第七关 G4 查明，LESSONS）。截完照屏幕原样放回。
   */
  const SHOT_PR = 2;
  const shot = async (set: string, name: string) => {
    await run(0.1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const { renderer, composer } = stage;
    const swap = renderer.getPixelRatio() !== SHOT_PR || stage.sceneWidth !== w * SHOT_PR;
    if (swap) {
      renderer.setPixelRatio(SHOT_PR);
      renderer.setSize(w, h, false);
      composer.setPixelRatio(SHOT_PR);
      composer.setSize(w, h);
    }
    const W = 1024;
    const H = Math.round((h / w) * W);
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const g = off.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    try {
      stage.step(1 / 60);
      g.drawImage(cv, 0, 0, W, H);
    } finally {
      if (swap) stage.resize();
    }
    const box = cv.getBoundingClientRect();
    const k = W / box.width;
    for (const c of document.querySelectorAll<HTMLCanvasElement>('canvas')) {
      if (c === cv || !c.width || !c.height) continue;
      const r = c.getBoundingClientRect();
      const st = getComputedStyle(c);
      if (!r.width || !r.height || st.visibility === 'hidden' || st.display === 'none' || c.closest('.hidden')) continue;
      g.globalAlpha = +st.opacity || 1;
      g.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k);
    }
    g.globalAlpha = 1;
    const blob = await new Promise<Blob | null>((r) => off.toBlob(r, 'image/webp', 0.9));
    if (!blob) return '截图失败';
    const res = await fetch(`/__shot?set=${encodeURIComponent(set)}&name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
    return res.ok ? await res.text() : `存盘失败 ${res.status}`;
  };

  return {
    shot,
    /** 已经录下的夹具（flag 名） */
    fixtures: () => Object.keys(fixtures),
    /** 跳到「刚立起某个 flag」时的真实存档 */
    load: (flag: string) => {
      if (!fixtures[flag]) return `没有录过 ${flag}；已有：${Object.keys(fixtures).join(' ')}`;
      saveStore().setItem(SAVE_KEY, JSON.stringify(fixtures[flag]));
      location.reload();
      return 'ok';
    },
    clearFixtures: () => {
      fixtures = {};
      localStorage.removeItem(FIX_KEY);
    },
    /** 每一步的操作成本；最后一行是还没走完的这一步 */
    cost: () => [...cost, { step: '（进行中）', clicks: cur.clicks, drags: cur.drags, screens: +(cur.px / Math.min(window.innerWidth, window.innerHeight)).toFixed(1), views: cur.views, hints: cur.hints }],
    click,
    drag,
    circle,
    sloppy,
  };
}
