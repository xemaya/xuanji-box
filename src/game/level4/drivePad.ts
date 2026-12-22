import type { Ctx } from '../ctx';
import type { Driver } from './drive4';
import { L4_FLAG, roadDirection, type Move } from './logic';

/** 触屏没有悬停，试走把同一份车影和路障留在地上。只响应真实车辕当前可用的动作。 */
export function drivePad(ctx: Ctx, drv: Driver, bar: HTMLElement, count: () => number) {
  const { hud, rig, input, state } = ctx;
  const tray = document.createElement('div');
  tray.className = 'drive-pad';
  tray.hidden = true;
  const reading = document.createElement('output');
  const paths = document.createElement('div');
  const wheels = document.createElement('div');
  tray.append(reading, paths, wheels);
  let selected: Move | undefined;
  let poseKey = '';
  const clear = () => {
    if (selected) drv.tryPath(null);
    selected = undefined;
    for (const b of paths.querySelectorAll('button')) b.removeAttribute('aria-pressed');
  };
  const button = (parent: HTMLElement, label: string, act: (b: HTMLButtonElement) => void) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = label;
    b.onclick = () => {
      if (drv.busy || input.locked || rig.busy || hud.noteOpen || ctx.inv.isExamining) return;
      act(b);
    };
    parent.append(b);
    return b;
  };
  const toggle = button(bar, '试走', () => {
    tray.hidden = !tray.hidden;
    toggle.textContent = tray.hidden ? '试走' : '收起';
    clear();
    if (!tray.hidden) {
      hud.say('点一次看车影，再点一次走。左右以车辕朝向为准。', 4);
      render();
    }
  });
  bar.append(tray);
  const wheel = (side: 'L' | 'R') =>
    button(wheels, side === 'L' ? '垫左轮' : '垫右轮', () => {
      clear();
      drv.toggleChock(side);
      render();
    });
  const left = wheel('L'),
    right = wheel('R');
  function render() {
    const c = drv.chock;
    paths.replaceChildren();
    left.textContent = c === 'L' ? '撤左轫' : '垫左轮';
    right.textContent = c === 'R' ? '撤右轫' : '垫右轮';
    const moves: [Move, string][] = c
      ? c === 'L'
        ? [
            ['左折', '向前折'],
            ['左折退', '向后折'],
          ]
        : [
            ['右折', '向前折'],
            ['右折退', '向后折'],
          ]
      : [
          ['左弧', '左弧进'],
          ['进', '直进'],
          ['右弧', '右弧进'],
          ['左弧退', '左弧退'],
          ['退', '直退'],
          ['右弧退', '右弧退'],
        ];
    paths.classList.toggle('pivot', !!c);
    for (const [m, title] of moves) {
      const b = button(paths, title, (b) => {
        if (selected === m) {
          clear();
          drv.followPath(m);
          return;
        }
        clear();
        const blocked = drv.tryPath(m);
        if (blocked) return hud.say(blocked, 3.2);
        selected = m;
        b.setAttribute('aria-pressed', 'true');
        ctx.sfx.tick();
      });
      b.dataset.move = m;
    }
  }
  // 点实物、改姿态或离开时，旧的试走不能带到下一步。
  ctx.stage.canvas.addEventListener('pointerdown', clear);
  return (shown: boolean) => {
    if (!shown) {
      if (!tray.hidden) {
        clear();
        tray.hidden = true;
        toggle.textContent = '试走';
      }
      return;
    }
    if (tray.inert !== drv.busy) tray.inert = drv.busy;
    const key = drv.pose.join() + '/' + drv.chock;
    if (key !== poseKey) {
      poseKey = key;
      clear();
      if (!tray.hidden) render();
    }
    const text = roadDirection(drv.pose) + (state.has(L4_FLAG.lu) ? '' : `　鼓${count()}`);
    if (reading.textContent !== text) reading.textContent = text;
  };
}
