import type { Ctx } from '../ctx';
import { instrument } from '../../ui/instrument';
import { TILE_POOL, XIAOXI_NAME, ZHI, ZHI_ALIAS, type Seats } from './logic';

/** 把阁门后的牌座和托盘按原顺序排开。窄屏也能同时读到十二个时辰。
 * 只提供同一批点区的另一种拿放方式，合门仍在实物上完成。 */
export function enlargeTray(
  ctx: Ctx,
  read: () => { seats: Seats | null; held: number | null },
  can: () => boolean,
  select: (tile: number) => void,
  place: (slot: number) => void,
) {
  const active = () => ctx.rig.current.id === 'men' && !!read().seats && can();
  const bar = instrument(ctx, 'tray-zoom', active);
  const card = document.createElement('div');
  card.className = 'tray-card';
  card.hidden = true;
  const head = document.createElement('p');
  const make = (name: string, keys: readonly number[], act: (id: number) => void) => {
    const row = document.createElement('div');
    row.setAttribute('aria-label', name);
    row.setAttribute('role', 'group');
    const buttons = keys.map((id) => {
      const b = document.createElement('button');
      b.onclick = () => {
        if (!active() || ctx.input.locked) return;
        act(id);
        paint();
      };
      row.append(b);
      return b;
    });
    card.append(row);
    return buttons;
  };
  let last = '';
  const paint = () => {
    const { held, seats } = read();
    if (!seats || card.hidden) return;
    const key = [held, ...seats].join('/');
    if (key === last) return;
    last = key;
    head.textContent =
      held !== null
        ? `手中 · ${XIAOXI_NAME[held]}　点上方牌座放下`
        : seats.every((v) => v !== null)
          ? '十二座已满。收起牌架，扣门闩试一试。'
          : '下方取牌，上方归座。已放的牌可挪动。';
    sockets.forEach((b, i) => {
      const tile = seats[i];
      b.innerHTML = `<small>${ZHI[i]} · ${ZHI_ALIAS[i]}</small>${tile === null ? '—' : XIAOXI_NAME[tile]}`;
      b.setAttribute('aria-pressed', String(tile !== null && tile === held));
    });
    pool.forEach((b, i) => {
      const tile = TILE_POOL[i];
      b.disabled = seats.includes(tile);
      b.textContent = b.disabled ? '·' : XIAOXI_NAME[tile];
      b.setAttribute('aria-pressed', String(!b.disabled && tile === held));
    });
  };
  const toggle = bar.button('放大牌架', () => {
    card.hidden = !card.hidden;
    toggle.textContent = card.hidden ? '放大牌架' : '收起牌架';
    paint();
  });
  const sockets = make(
    '时辰',
    ZHI.map((_, i) => i),
    place,
  );
  card.append(head);
  const pool = make('托盘', TILE_POOL, select);
  bar.panel.append(card);
  bar.watch(paint);
  ctx.rig.onChange.push(() => {
    card.hidden = true;
    toggle.textContent = '放大牌架';
  });
}
