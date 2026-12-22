import type { Ctx } from '../game/ctx';

/** 机关旁的读数和细调。只在所属机位出现，藏进原来的 HUD，跟着过场、阅读、细看一起退出。 */
export function instrument(ctx: Ctx, id: string, active: () => boolean) {
  const panel = document.createElement('div');
  panel.className = 'instrument hidden ' + id;
  const label = document.createElement('output');
  panel.append(label);
  document.querySelector('.chrome')!.append(panel);
  const button = (text: string, act: () => void) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = text;
    b.onclick = () => {
      if (active() && !ctx.input.locked && !ctx.rig.busy && !ctx.inv.isExamining && !ctx.hud.noteOpen) act();
    };
    panel.append(b);
    return b;
  };
  let shown = false;
  let update: (() => void) | null = null;
  ctx.stage.onUpdate(() => {
    const on = !ctx.input.locked && !ctx.rig.busy && active();
    if (on !== shown) {
      panel.classList.toggle('hidden', !on);
      shown = on;
    }
    if (on) update?.();
  });
  return {
    panel,
    button,
    label,
    watch(f: () => void) {
      update = f;
    },
    show(text: string) {
      if (label.textContent !== text) label.textContent = text;
    },
  };
}
