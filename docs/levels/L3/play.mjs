// 第三关整关的状态模型：自检和求解器都用它。场景里能做的事，这里一样一条；开门用「门开」一步代掉（四根闩另有模型）。
import * as L from '../../../src/game/level3/logic.ts';

export const start = () => ({ f: [L.L3_FLAG.start], pots: [...L.POT_START], site: -1, turn: [...L.TURN_START] });
export const keyOf = (s) => `${[...s.f].sort().join()}|${s.pots.join()}|${s.site}|${s.turn.join()}`;
export const has = (s) => (k) => s.f.includes(k);
export const now = (s) => ({ bars: L.BARS_START, water: s.pots, site: s.site, turn: s.turn });
export const done = (s) => has(s)(L.L3_FLAG.finale);

/** 眼下能做的每一件事：[名字, 做完以后] */
export function moves(s) {
  const h = has(s);
  const F = L.L3_FLAG;
  const out = [];
  const set = (name, k, more = {}) => !h(k) && out.push([name, { ...s, ...more, f: [...s.f, k] }]);
  const on = (p) => h(L.fixed(p));
  const have = (p) => h(L.got(p)) && !on(p);
  if (done(s)) return out;
  if (!h(F.cover)) set('推开挡板', F.cover);
  else if (!h(F.peg)) set('抽木栓', F.peg);
  else if (!h(F.drawer)) set('拉抽屉', F.drawer);
  else set('拿弯铜管', L.got('guan3'));
  if (!h(F.door)) set('侧门开', F.door);
  else set('拿红水斗', L.got('dou3'));
  // 弯管：第一次装、以后搬
  const flow = (site) => ({ site, pots: L.siphon(s.pots, site) ?? s.pots });
  if (have('guan3')) for (const site of [0, 1]) set(`装弯管${site}`, L.fixed('guan3'), flow(site));
  // 链扣拿走以后弯管就停在中壶、低壶之间，不用再搬
  if (on('guan3') && !h(L.got('kou3'))) out.push([`搬弯管${1 - s.site}`, { ...s, ...flow(1 - s.site) }]);
  if (on('guan3') && L.floatUp(s.pots)) set('拿链扣', L.got('kou3'));
  if (have('dou3')) set('装水斗', L.fixed('dou3'));
  if (have('kou3')) set('装链扣', L.fixed('kou3'));
  if (on('dou3')) {
    const to = new Set();
    for (let d = -17; d <= 18; d++) {
      const t = L.turnBy(s.turn, d, on('kou3'));
      const spot = `${L.headUp(t) && Math.abs(L.headOff(t)) < 1}${on('kou3') && L.holeLow(t)}${on('kou3') && L.dawnUp(t)}`;
      if (!d || !spot.includes('true') || to.has(spot)) continue;
      to.add(spot);
      const man = on('kou3') && on('pian3') && L.dawnUp(t) && !h(F.man) ? [F.man] : [];
      out.push([`转${d}`, { ...s, turn: [...t], f: [...s.f, ...man] }]);
    }
    if (L.headUp(s.turn)) set('拿龙头', L.got('long3'));
  }
  if (have('long3')) set('装龙头', L.fixed('long3'));
  if (on('dou3') && on('kou3') && L.holeLow(s.turn)) set('拿画片', L.got('pian3'));
  if (have('pian3')) set('补画片', L.fixed('pian3'));
  if (h(F.man)) set('拿闸柄', L.got('bing3'));
  if (have('bing3')) set('装闸柄', L.fixed('bing3'));
  if (on('bing3')) set('开闸', F.sluice);
  if (h(F.sluice) && !L.missing(h).length) set('抽竹签', F.finale);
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
