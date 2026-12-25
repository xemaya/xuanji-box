// 第二关整关的状态模型：自检和求解器都用它。场景里能做的事，这里一样一条；调平用「调平」一步代掉（四枚螺柱另有模型）。
import * as L from '../../../src/game/level2/logic.ts';

export const start = () => ({ f: [L.L2_FLAG.start, L.got('xuanji')], rings: L.RING_START });
/** 环转过几圈不算，只看朝哪儿、两段空程各走到哪儿 */
export const keyOf = (s) => `${[...s.f].sort().join()}|${((s.rings[0] % 24) + 24) % 24},${s.rings[1] - s.rings[0]},${s.rings[2] - s.rings[1]}`;
export const has = (s) => (k) => s.f.includes(k);
export const now = (s) => ({ screws: L.SCREW_START, rings: s.rings });
export const done = (s) => has(s)(L.L2_FLAG.rings);

/** 眼下能做的每一件事：[名字, 做完以后] */
export function moves(s) {
  const h = has(s);
  const F = L.L2_FLAG;
  const out = [];
  const set = (name, k, more = {}) => !h(k) && out.push([name, { ...s, ...more, f: [...s.f, k] }]);
  const on = (p) => h(L.fixed(p));
  const have = (p) => h(L.got(p)) && !on(p);
  if (done(s)) return out;
  if (have('xuanji')) set('装璇玑', L.fixed('xuanji'));
  if (!h(F.ewer)) set('拿水壶', F.ewer);
  else if (!h(F.water)) set('灌水', F.water);
  else set('调平', F.level);
  if (h(F.level)) set('拿曲柄', L.got('bing2'));
  if (have('bing2')) set('装曲柄', L.fixed('bing2'));
  set('拧青珠', F.jaw);
  if (h(F.jaw)) set('拿铜钩', L.got('gou2'));
  if (have('gou2')) set('铜钩钩银销', L.fixed('gou2'));
  if (on('gou2')) set('拔银销', F.pin);
  // 三口对齐而玉衡已经在位，就是结局：装玉衡那一下也算
  const end = (t, more = []) => {
    const f = [...s.f, ...more];
    const all = f.includes(L.fixed('heng2')) && f.includes(F.pin) && f.includes(L.fixed('zhu2'));
    return { rings: t, f: all && L.lightThrough(t) === 3 ? [...f, F.rings] : f };
  };
  if (on('bing2') && on('xuanji')) {
    for (const d of [1, -1]) {
      const { to, jam } = L.turnCrank(s.rings, d, L.holdOf(h));
      if (jam) continue;
      const pop = h(F.pin) && !h(F.tongue) && L.tongueFree(to) ? [F.tongue] : [];
      out.push([d > 0 ? '逆摇一格' : '顺摇一格', end(to, pop)]);
    }
    if (L.pearlOut(s.rings)) set('拿火珠', L.got('zhu2'));
  }
  if (have('zhu2')) set('火珠交给第四条龙', L.fixed('zhu2'));
  if (h(F.tongue)) set('抽玉衡', L.got('heng2'));
  if (have('heng2') && on('xuanji')) out.push(['装玉衡', end(s.rings, [L.fixed('heng2')])]);
  return out;
}

/** 从开局走遍：每个状态、从哪儿来、能去哪儿 */
export function explore() {
  const s0 = start();
  const seen = new Map([[keyOf(s0), { s: s0, from: null, name: '', deep: 0, next: [] }]]);
  for (const [key, node] of seen)
    for (const [name, t] of moves(node.s)) {
      const k = keyOf(t);
      node.next.push(k);
      if (!seen.has(k)) seen.set(k, { s: t, from: key, name, deep: node.deep + 1, next: [] });
    }
  return seen;
}

/** 走到这个状态的一条最短的路，连着摇的并成一笔 */
export function pathTo(all, key) {
  const out = [];
  for (let n = all.get(key); n?.from; n = all.get(n.from)) {
    const last = out[0];
    if (last && last[0] === n.name) last[1]++;
    else out.unshift([n.name, 1]);
  }
  return out.map(([a, c]) => (c > 1 ? `${a.replace('一格', '')}${c}格` : a));
}
