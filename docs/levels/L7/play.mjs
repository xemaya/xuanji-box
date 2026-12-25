// 第七关整关的状态模型：自检和求解器都用它。场景里能做的事，这里一样一条。
import * as L from '../../../src/game/level7/logic.ts';

export const start = () => ({ f: [L.L7_FLAG.start], jia: 0, jing: [...L.JING_START] });
export const keyOf = (s) => `${[...s.f].sort().join()}|${s.jia}|${s.jing.join()}`;
export const has = (s) => (k) => s.f.includes(k);
export const now = (s) => ({ jia: s.jia, jing: s.jing });
export const done = (s) => has(s)(L.L7_FLAG.finale);

/** 眼下能做的每一件事：[名字, 做完以后] */
export function moves(s) {
  const h = has(s);
  const F = L.L7_FLAG;
  const out = [];
  const set = (name, k, more = {}) => !h(k) && out.push([name, { ...s, ...more, f: [...s.f, k] }]);
  const on = (p) => h(L.fixed(p));
  const have = (p) => h(L.got(p)) && !on(p);
  if (done(s)) return out;
  if (h(F.wu)) {
    set('取木心', F.finale);
    return out;
  }
  // 装上最后一件，它自己舞到差一臂；那一臂由人举
  if (L.waiting(h)) {
    set('举臂', F.wu);
    return out;
  }
  const fix = (name, p) => have(p) && set(name, L.fixed(p));
  if (!h(F.qun)) set('拉玉环', F.qun);
  else set('拿肾', L.got('shen7'));
  fix('装肾', 'shen7');
  if (L.footUp(h)) set('拿扇', L.got('shan7'));
  fix('装扇', 'shan7');
  set('抽帽翅', L.got('chi7'));
  fix('插帽翅', 'chi7');
  if (on('chi7')) set('掀帽盖', F.mao);
  if (h(F.mao)) set('拿肝', L.got('gan7'));
  fix('装肝', 'gan7');
  if (s.jia < L.JIA_N) out.push([`掀甲${s.jia + 1}`, { ...s, jia: L.nextJia(s.jia) }]);
  else set('拿脾', L.got('pi7'));
  fix('装脾', 'pi7');
  if (on('pi7')) {
    if (h(L.got('chi7'))) set('敲背板', F.bei);
    else set('敲背板（勒着）', F.feng);
  }
  if (h(F.bei)) set('拿肺', L.got('fei7'));
  fix('装肺', 'fei7');
  if (on('fei7') && !h(F.he))
    for (const ring of [0, 1])
      for (let d = 1; d < L.JING_N; d++) {
        const jing = L.turnJing(s.jing, ring, d);
        out.push([`${ring ? '里' : '外'}圈${d}`, { ...s, jing: [...jing], f: L.jingDone(jing) ? [...s.f, F.he] : s.f }]);
      }
  if (h(F.he)) set('拿心', L.got('xin7'));
  fix('装心', 'xin7');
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
