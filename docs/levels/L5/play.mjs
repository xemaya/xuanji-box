// 第五关整关的状态模型：自检用它。场景里能做的事，这里一样一条；珠子拖到头用一步代掉（沟另有模型）。
import * as L from '../../../src/game/level5/logic.ts';

export const start = () => ({ f: [L.L5_FLAG.start], turn: 0, tilt: 0, spin: L.SPIN_0, lens: false });
export const keyOf = (s) => `${[...s.f].sort().join()}|${s.turn}|${s.tilt}|${s.spin}|${s.lens}`;
export const has = (s) => (k) => s.f.includes(k);
export const now = (s) => ({ bead: has(s)(L.L5_FLAG.right) ? L.BEAD_END : L.BEAD_START, turn: s.turn, tilt: s.tilt, spin: s.spin, lens: s.lens });
export const done = (s) => has(s)(L.L5_FLAG.finale);

/** 眼下能做的每一件事：[名字, 做完以后] */
export function moves(s) {
  const h = has(s);
  const F = L.L5_FLAG;
  const out = [];
  const set = (name, k) => !h(k) && out.push([name, { ...s, f: [...s.f, k] }]);
  const on = (p) => h(L.fixed(p));
  const have = (p) => h(L.got(p)) && !on(p);
  const take = (p, name) => set(`拿${name}`, L.got(p));
  const fit = (p, name) => have(p) && set(`装${name}`, L.fixed(p));
  if (done(s)) return out;
  // 花影落正，奁自己全开了：只剩读那一条
  if (h(F.bloom)) {
    set('读字条', F.finale);
    return out;
  }
  if (!h(F.petals)) set('镜背合进盖顶', F.petals);
  else if (!h(F.lid)) set('掀盖', F.lid);
  else take('yu5', '圆玉');
  fit('yu5', '圆玉');
  if (on('yu5')) set('转圆玉', F.doors);
  if (!h(F.right)) set('珠子拖到头', F.right);
  else take('huan5', '提环');
  fit('huan5', '提环');
  if (on('huan5')) set('提左侧板', F.left);
  if (h(F.left)) take('niu5', '铜钮');
  if (h(F.doors)) {
    set('拉上屉', F.upper);
    if (h(F.upper)) take('cheng5', '撑杆');
    fit('niu5', '铜钮');
    if (on('niu5')) set('拉中屉', F.middle);
    if (h(F.middle)) set('拉下屉', F.lower);
    if (h(F.lower)) take('heye5', '荷叶托');
  }
  if (h(F.lid)) {
    fit('cheng5', '撑杆');
    fit('heye5', '荷叶托');
  }
  if (L.rackReady(h)) {
    const go = (name, more) => {
      const t = { ...s, ...more };
      out.push([name, L.aligned(h, now(t)) ? { ...t, f: [...t.f, F.bloom] } : t]);
    };
    if (s.turn < L.TURN_N) go('转一格', { turn: s.turn + 1 });
    if (!s.lens) go('搁上镜子', { lens: true });
    // 光亮着才动得了镜架；影子进了圆盘，镜子才转得动鸟
    if (L.lit(h, now(s))) {
      if (s.tilt < L.TILT_N - 1) go('影子往下一道', { tilt: s.tilt + 1 });
      if (s.tilt > 0) go('影子往上一道', { tilt: s.tilt - 1 });
      if (s.tilt === L.TILT_HIT) go('把鸟转正', { spin: 0 });
    }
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
