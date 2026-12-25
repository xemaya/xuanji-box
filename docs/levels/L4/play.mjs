// 第四关整关的状态模型：自检和求解器都用它。场景里能做的事，这里一样一条。
import * as L from '../../../src/game/level4/logic.ts';

const F = L.L4_FLAG;
const XIE = L.got(L.XIE);
export const start = () => ({ f: [F.start], now: { ...L.NOW0, mid: { ...L.NOW0.mid } } });
export const keyOf = (s) => `${[...s.f].sort().join()}|${s.now.mid.xiao4}${s.now.mid.da4}|${s.now.wedge}|${s.now.lift}|${s.now.turn.toFixed(2)}|${s.now.s.toFixed(2)}|${s.now.lunzi}${s.now.kou}`;
export const has = (s) => (k) => s.f.includes(k);
export const now = (s) => s.now;
export const done = (s) => has(s)(F.finale);

/** 鼓车从 a 滚到 b，路上木偶的胳膊落下来过没有 */
const beats = (a, b) => {
  for (let i = 1; i <= 60; i++) if (L.strikes(a + ((b - a) * i) / 60) !== L.strikes(a + ((b - a) * (i - 1)) / 60)) return true;
  return false;
};
/** 每做完一件事都看一眼：差不多对着铜钩，车尾自己吸正（牵杆要人放下来）；挂着车又样样齐了，门、底箱合上，手里的齿轮滚回红布上 */
const settle = (s) => {
  const now = { ...s.now, turn: L.canHitch(has(s), s.now) ? L.HITCH_TURN : s.now.turn };
  if (!L.sealed(has(s), now) || done(s)) return { f: s.f, now };
  now.mid = Object.fromEntries(L.MIDS.map((g) => [g, now.mid[g] === 'hand' ? 'box' : now.mid[g]]));
  return { f: s.f.includes(F.ren) ? s.f : [...s.f, F.ren], now };
};

/** 眼下能做的每一件事：[名字, 做完以后] */
export function moves(s) {
  const h = has(s);
  const n = s.now;
  const out = [];
  if (done(s)) return out;
  const go = (name, flags = [], more = {}) => {
    const f = [...s.f, ...flags.filter((k) => !h(k))];
    out.push([name, settle({ f, now: { ...n, ...more } })]);
  };
  const set = (name, k, more) => !h(k) && go(name, [k], more);
  const on = (p) => h(L.fixed(p));
  const have = (p) => h(L.got(p)) && !on(p);
  const gua = h(F.gua);
  // 挂上了，样样都好：只剩抽木楔
  if (L.sealed(h, n)) {
    go('抽木楔，车走了', [F.finale], { wedge: 'hand', lift: 0 });
    return out;
  }
  // 指南车后门
  set('开后门', F.men);
  if (h(F.men)) set('抽鼓槌', L.got('chui4'));
  if (have('chui4')) set('鼓槌给小木偶', L.fixed('chui4'));
  // 鼓车：滚、摇、楔。槌在木偶手里，轮子一动鼓就响，铜珠就跳出来
  const beat = on('chui4') ? [F.zhu] : [];
  const rung = (to) => (beats(n.s, to) ? beat : []);
  const past = (to) => [...(L.passes(n.s, to) !== null ? [F.wei] : []), ...rung(to)];
  // 车尾对着鼓车：牵杆随时放得下来，缺什么都不拦；还缺着东西，也提得起来
  if (!gua && L.canHitch(h, n)) go('放下牵杆，挂住', [F.gua, ...past(0)], { s: 0 });
  if (gua) out.push(['提起牵杆，松开', settle({ f: s.f.filter((k) => k !== F.gua), now: n })]);
  if (L.canRoll(h, n)) {
    // 推到哪停在哪，一路跟着手，路过豁口横木就弹进去。哪头推都一样
    for (const [name, to] of [['往后推鼓车', -L.ROLL.back], ['往前推鼓车', L.foreAt(n.turn)]])
      if (Math.abs(to - n.s) > 0.01) go(name, past(to), { s: to });
  }
  if (n.wedge === 'drum') {
    if (n.lift < 1) go('摇锤到顶', [], { lift: 1 });
    if (n.lift < 1 && n.lift < L.HAND_AT) go('摇到一半', [], { lift: 0.7 });
    go(n.lift > 0 ? '抽楔，锤落车滚' : '抽楔', n.lift > 0 ? beat : [], { wedge: 'hand', lift: 0 });
  } else {
    // 空摇：车往前溜一截又回来，路过什么算什么。挂着车，两辆一起溜
    const top = gua ? L.TOW_SLIP : Math.min(n.s + L.SURGE, L.foreAt(n.turn));
    const got = past(top);
    if (n.lift <= 0 && got.some((f) => !h(f))) go(gua ? '空摇，两辆车溜一截' : '空摇，车溜一截', got, { s: gua ? 0 : L.homeAt(n.s, L.foreAt(n.turn)) });
  }
  if (n.wedge === 'hand') go('木楔塞轮前', past(0), { wedge: 'drum', s: 0 });
  if (n.wedge === 'loose') go('捡木楔', [XIE], { wedge: 'hand' });
  if (h(F.wei)) set('拿车辖', L.got('xia4'));
  // 右轮：滚到轴头跟前，往里推；没有销子又滑出来（状态不变），有销子就套上。车辖先插在眼口，再按到底，木楔松在地上
  if (!h(F.lun)) {
    if (n.lunzi === 'lean') go('右轮滚到轴头跟前', [], { lunzi: 'near' });
    else if (have('xia4')) go('右轮推到底', [F.lun]);
  } else if (have('xia4')) {
    if (!n.kou) go('车辖插进眼口', [], { kou: true });
    else go('车辖按到底', [L.fixed('xia4')], { kou: false, wedge: 'loose' });
  }
  // 木手
  if (L.handFree(n)) set('拿木手', L.got('shou4'));
  if (have('shou4')) set('装木手', L.fixed('shou4'));
  // 齿轮
  if (h(F.zhu)) set('拿中号齿轮', L.got('chi4'));
  if (have('chi4')) set('装中号齿轮', L.fixed('chi4'));
  // 离开轴的那只：底箱开着就落在红布上，没开就在手里
  const out1 = h(F.zhu) ? 'box' : 'hand';
  if (h(F.men))
    for (const g of L.MIDS) {
      if (typeof n.mid[g] === 'number') go(`取下${g}`, [], { mid: { ...n.mid, [g]: out1 } });
      else if (n.mid[g] === 'box') go(`从箱里拿${g}`, [], { mid: { ...n.mid, [g]: 'hand' } });
      else if (h(F.zhu)) go(`把${g}放回箱里`, [], { mid: { ...n.mid, [g]: 'box' } });
      if (n.mid[g] === 'box') continue;
      for (const k of [0, 1]) {
        if (n.mid[g] === k) continue;
        const mid = { ...n.mid, [g]: k };
        for (const o of L.MIDS) if (o !== g && mid[o] === k) mid[o] = out1;
        go(`${g}装到${k}`, [], { mid });
      }
    }
  // 转指南车：转到背对鼓车，或者转开
  if (L.canTurn(h)) {
    const away = L.facingAway(n.turn);
    const t = away ? 0 : L.HITCH_TURN;
    go(away ? '把车转开' : '转到背对鼓车', L.steady(L.slotsOf(h, n)) ? [F.ren] : [], { turn: t });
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
