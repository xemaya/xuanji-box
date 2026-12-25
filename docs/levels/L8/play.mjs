// 第八关整关的状态模型：自检用它走遍。场景里能做的事，这里一样一条。转的几样只分「没转到」和「转到了」，中间角度不影响能做什么。
import * as L from '../../../src/game/level8/logic.ts';

export const start = () => ({ f: [L.L8_FLAG.start] });
export const keyOf = (s) => [...s.f].sort().join();
export const has = (s) => (k) => s.f.includes(k);
export const now = (s) => L.readNow(has(s), (_k, d) => d);
export const done = (s) => has(s)(L.L8_FLAG.finale);

/** 眼下能做的每一件事：[名字, 做完以后] */
export function moves(s) {
  const h = has(s);
  const F = L.L8_FLAG;
  const out = [];
  const set = (name, k) => !h(k) && out.push([name, { f: [...s.f, k] }]);
  if (done(s)) return out;
  if (!h(F.key)) {
    set('转钥匙', F.key);
    return out;
  }
  for (const p of L.PARTS) {
    const { name, home } = L.SEATS[p];
    if (p === 'jing8' && !h(F.heart)) set('还木心', F.heart);
    else if (!h(L.acted(p))) set(`动${home}`, L.acted(p));
    else set(`拿${name}`, L.got(p));
    if (h(L.got(p)) && L.seatOpen(p, h)) set(`装${name}`, L.fixed(p));
  }
  if (h(L.fixed('chi8'))) set('转齿轮', F.gear);
  if (h(L.fixed('yue8'))) set('拨月亮', F.moon);
  if (h(L.fixed('jing8'))) set('拧护心镜', F.lock);
  if (L.whole(h) && h(F.lock)) {
    if (!h(F.lens)) set('放透光镜', F.lens);
    else if (!h(F.star)) set('转星图', F.star);
    else if (!h(F.feng)) set('落匣', F.feng);
    else set('点灯', F.finale);
  }
  return out;
}

/** 从开局走遍：每个状态、从哪儿来、能去哪儿 */
export function explore() {
  const s0 = start();
  const seen = new Map([[keyOf(s0), { s: s0, path: [], next: [] }]]);
  for (const node of seen.values())
    for (const [name, t] of moves(node.s)) {
      const k = keyOf(t);
      node.next.push(k);
      if (!seen.has(k)) seen.set(k, { s: t, path: [...node.path, name], next: [] });
    }
  return seen;
}
