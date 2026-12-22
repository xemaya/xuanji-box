import { ease, tween, wait } from '../engine/tween';
import type { Ctx } from './ctx';
import { CHAPTERS, type Chapter } from './chapters';

type Next = Exclude<Chapter['n'], 1>;

/** 按钮在读档时可以早于对应机关创建，到真的按下时才取入口。 */
export function nextChapter(ctx: Ctx, n: Next) {
  const chapter = CHAPTERS[n - 1];
  return { label: `${chapter.label} · ${chapter.name} ›`, go: () => ctx[`startL${n}`]?.() };
}

export function closing(ctx: Ctx, n: Chapter['n'], stay: string) {
  const current = CHAPTERS[n - 1];
  const next = CHAPTERS.at(n);
  return ctx.hud.ending([...current.closing], {
    title: current.name,
    stay,
    next: next ? `${next.label} · ${next.name}` : undefined,
  });
}

/** 七次交接共用。收掉前一处的叠层和镜色，在暗场里切换灯光与机位。
 * 场景仍由各关接管。存档同一拍写入，刷新不会留下半份新物品栏。 */
export function passage(ctx: Ctx, n: Next, view: string, prepare: () => void, arrived?: () => void) {
  const { state, hud, rig, stage, input, inv } = ctx;
  const chapter = CHAPTERS[n - 1];
  return async () => {
    const key = `l${n}_start`;
    if (state.has(key) || input.locked || inv.isExamining || hud.noteOpen) return;
    input.locked = true;
    hud.clearEnded();
    hud.setChrome(false);
    hud.hush();
    inv.drop();
    if (ctx.lensOn) hud.onLens?.();
    const fade = stage.grade.uniforms.uFade;
    const from = fade.value;
    hud.markChapter(chapter);
    // 从卷首选关时还没出过图，直接在暗场中交接，免去上一章整套材质和投影的编译。
    if (stage.frames === 0) fade.value = 0;
    else await tween(0.85, (k) => (fade.value = from * (1 - k)), ease.inOutSine);
    state.batch(() => {
      state.set(key);
      ctx.prepareRoom(n);
      prepare();
      rig.snap(view);
    });
    hud.setLens(inv.has('lens'), false);
    await wait(0.45);
    await tween(1.15, (k) => (fade.value = k), ease.inOutSine);
    hud.setChrome(true);
    input.locked = false;
    hud.say(chapter.opening, 6);
    arrived?.();
  };
}
