// 第六关整关的状态模型：自检用它走遍。场景里能做的事，这里一样一条。
import * as L from '../../../src/game/level6/logic.ts';

const F = L.L6_FLAG;
export const start = () => ({ f: [F.start], hooks: [...L.HOOKS_START], rang: 0, stand: 0 });
export const keyOf = (s) => `${[...s.f].sort().join()}|${s.hooks.join('')}|${s.rang}|${s.stand}`;
export const has = (s) => (k) => s.f.includes(k);
export const now = (s) => ({ hooks: s.hooks, turn: 0, rang: s.rang, stand: s.stand });
export const done = (s) => has(s)(F.finale);

/** 眼下能做的每一件事：[名字, 做完以后] */
export function moves(s) {
  const h = has(s);
  const out = [];
  if (done(s)) return out;
  // 炉子着了：它自己奏完一曲，灰连成星，缺着一笔。描它一下（描不上），或者直接点案心的铜钮，铜钮就松开；再提
  if (h(F.fire) && !h(F.loose))
    return [
      ['描缺的那一笔', { ...s, f: [...s.f, F.loose] }],
      ['点案心的铜钮', { ...s, f: [...s.f, F.loose] }],
    ];
  if (h(F.fire)) return [['提案心的铜钮', { ...s, f: [...s.f, F.finale] }]];
  const set = (name, k, more = {}) => !h(k) && out.push([name, { ...s, ...more, f: [...s.f, k] }]);
  const on = (p) => h(L.fixed(p));
  const have = (p) => h(L.got(p)) && !on(p);
  const put = (p, name) => have(p) && set(name, L.fixed(p));
  // 哑钟
  if (!h(F.cloth)) set('拽红布', F.cloth);
  else set('拿铜叶', L.got('ye6'));
  put('ye6', '装铜叶');
  // 兽头
  set('扳近处的角', F.hornL);
  set('扳靠墙的角', F.hornR);
  if (h(F.hornL) && h(F.hornR)) set('拿玉磬', L.got('qing6'));
  put('qing6', '挂玉磬');
  if (on('qing6')) set('拿金钉', L.got('ding6'));
  put('ding6', '插金钉');
  // 理绳：七只钩两两对调
  for (let a = 0; a < L.ROWS; a++)
    for (let b = a + 1; b < L.ROWS; b++) {
      const t = L.swapHooks(s.hooks, a, b);
      if (t) out.push([`对调${a + 1}${b + 1}`, { ...s, hooks: t }]);
    }
  // 推鼓身：拨得响的，一口一口响过去；小门转到前面拉开
  for (const k of L.reachable(h, s.hooks)) if (!((s.rang >> k) & 1)) out.push([`拨响${L.voiceName(k)}`, { ...s, rang: s.rang | (1 << k) }]);
  if (L.doorCan(h, s.hooks)) set('拉小门', F.door);
  if (h(F.door)) set('拿木槌', L.got('chui6'));
  put('chui6', '装木槌');
  if (s.rang === L.ALL_RANG) set('拿凹铜镜', L.got('sui6'));
  put('sui6', '装凹铜镜');
  if (on('sui6')) out.push(['推小铜架，点着炉子', { ...s, stand: L.FOCUS, f: [...s.f, F.fire, F.star] }]);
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
