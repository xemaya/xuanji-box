#!/usr/bin/env node
/**
 * 第七关第三次 G0（机关人，2026-12-09）的验算：每个候选先用 analyze 穷举，再用几种「不动脑」的打法各打几千遍，
 * 看能不能不想就过。打法照四轮下针复核找到的那几类写：跟着亮走、贪多对、从上往下逐处摆、从远端逐处摆、灌满再等、乱拨。
 *
 *   node docs/levels/L7/sketch-g0-jiguan.mjs
 *
 * 部位的值都是 0 低、1 平、2 高：头 俯/平/仰，臂 垂/平/举，扇 合/半/开。开局 头平、两臂垂、扇合。
 */
import { analyze } from '../../../tools/solver/mech.mjs';

let seed = 20261209; // mulberry32，和 mech.mjs 同一种
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const same = (a, b) => a.every((v, i) => v === b[i]);
const hits = (s, t) => s.reduce((c, v, i) => c + (v === t[i]), 0);
const START = [1, 0, 0, 0];
const PART = ['头', '左臂', '右臂', '扇'];

// ------------------------------------------------------------------ 模型
/** 甲 流注：只能摆头（仰/俯一格）；「息」= 拨一下肺，全身同时往下传一节（下家取上家刚才的样子，inv 是翘板、取反面） */
const flow = (links, target) => ({
  name: 'l7.flow', start: START, key: (s) => s.join(''), goal: (s) => same(s, target),
  moves: (s) => {
    const o = [];
    if (s[0] < 2) o.push(['仰', s.map((x, i) => (i ? x : x + 1))]);
    if (s[0] > 0) o.push(['俯', s.map((x, i) => (i ? x : x - 1))]);
    const n = s.slice();
    for (const [f, t, inv] of links) n[t] = inv ? 2 - s[f] : s[f];
    o.push(['息', n]);
    return o;
  },
});
/** 乙 接力：只能摆头；每个脏器一个拨扣，拨一下，那一个下家照上家现在的样子摆 */
const relay = (links, target) => ({
  name: 'l7.relay', start: START, key: (s) => s.join(''), goal: (s) => same(s, target),
  moves: (s) => {
    const o = [];
    if (s[0] < 2) o.push(['仰', s.map((x, i) => (i ? x : x + 1))]);
    if (s[0] > 0) o.push(['俯', s.map((x, i) => (i ? x : x - 1))]);
    for (const [name, f, t, inv] of links) o.push([name, s.map((x, i) => (i === t ? (inv ? 2 - s[f] : s[f]) : x))]);
    return o;
  },
});
/** 弃 定式：每个脏器把几处一下拨到定位（null = 不管），后拨的盖住先拨的 */
const stamp = (ops, target) => ({
  name: 'l7.stamp', start: START, key: (s) => s.join(''), goal: (s) => same(s, target),
  moves: (s) => ops.map((op, i) => ['脏' + i, s.map((x, j) => (op[j] === null ? x : op[j]))]),
});

// ------------------------------------------------------------------ 不动脑的打法：B 下以内做对算过
const live = (m, s) => m.moves(s).filter(([, n]) => !same(n, s));
const P = {
  乱拨: (m, t, B) => { let s = m.start; for (let k = 0; k < B; k++) { s = pick(m.moves(s))[1]; if (m.goal(s)) return 1; } return 0; },
  贪多对: (m, t, B) => { // 挑做完对得最多的；没有更好的就随便换一下（不原路退回）
    let s = m.start, prev = '';
    for (let k = 0; k < B; k++) {
      let mv = live(m, s).filter(([, n]) => n.join() !== prev); if (!mv.length) mv = m.moves(s);
      const sc = mv.map(([, n]) => hits(n, t)); const b = Math.max(...sc);
      prev = s.join(); s = pick(b > hits(s, t) ? mv.filter((_, i) => sc[i] === b) : mv)[1]; if (m.goal(s)) return 1;
    } return 0; },
  跟着亮走: (m, t, B) => { // 只做「让一处由错变对、不把对的弄错」的；没有就乱拨
    let s = m.start;
    for (let k = 0; k < B; k++) {
      const mv = m.moves(s).filter(([, n]) => n.every((v, i) => v === t[i] || s[i] !== t[i]) && hits(n, t) > hits(s, t));
      s = pick(mv.length ? mv : m.moves(s))[1]; if (m.goal(s)) return 1;
    } return 0; },
  从上往下: (m, t, B) => fixOrder(m, t, B, (s) => t.findIndex((v, i) => s[i] !== v)),
  从远往近: (m, t, B) => fixOrder(m, t, B, (s) => { for (let i = t.length - 1; i >= 0; i--) if (s[i] !== t[i]) return i; return -1; }),
};
/** 逐处摆：挑一处错的，做一下能让它更近的；没有就乱拨 */
function fixOrder(m, t, B, which) {
  let s = m.start;
  for (let k = 0; k < B; k++) {
    const j = which(s);
    const mv = m.moves(s).filter(([, n]) => Math.abs(n[j] - t[j]) < Math.abs(s[j] - t[j]));
    s = pick(mv.length ? mv : m.moves(s))[1]; if (m.goal(s)) return 1;
  } return 0;
}
/** 流注专用：灌满再等——头摆成某处要的样子，一直呼吸到那处对了，再换下一处（远→近、近→远两种） */
const pour = (order) => (m, t, B) => {
  let s = m.start, k = 0;
  const step = (lab) => { s = m.moves(s).find(([l]) => l === lab)[1]; k++; return m.goal(s); };
  while (k < B) {
    for (const j of order(t.length)) {
      let w = 0;
      while (s[j] !== t[j] && k < B && w < 6) { if (s[0] !== t[j] ? step(s[0] < t[j] ? '仰' : '俯') : (w++, step('息'))) return 1; }
    }
    while (s[0] !== t[0] && k < B) if (step(s[0] < t[0] ? '仰' : '俯')) return 1;
  }
  return 0;
};
const P流注 = { ...P, 灌满远到近: pour((n) => [...Array(n - 1)].map((_, i) => n - 1 - i)), 灌满近到远: pour((n) => [...Array(n - 1)].map((_, i) => i + 1)) };
/** 补错处：挑一处错的，随便拨一个能把它直接拨对的（定式专用，四轮复核里「卡住扎暗处」那一类） */
const P定式 = { ...P, 补错处: (m, t, B) => {
  let s = m.start;
  for (let k = 0; k < B; k++) {
    const j = pick(t.map((v, i) => (s[i] !== v ? i : -1)).filter((i) => i >= 0));
    const mv = m.moves(s).filter(([, n]) => n[j] === t[j]);
    s = pick(mv.length ? mv : m.moves(s))[1]; if (m.goal(s)) return 1;
  } return 0; } };

// ------------------------------------------------------------------ 报告
function shortest(m) {
  const seen = new Map([[m.key(m.start), null]]); let q = [m.start];
  while (q.length) { const nq = []; for (const s of q) for (const [l, n] of m.moves(s)) { const k = m.key(n); if (seen.has(k)) continue;
    seen.set(k, [m.key(s), l]); if (m.goal(n)) { const p = []; let c = k; while (seen.get(c)) { p.unshift(seen.get(c)[1]); c = seen.get(c)[0]; } return p; } nq.push(n); } q = nq; }
  return null;
}
function report(title, m, target, plays) {
  const a = analyze(m); const B = Math.max(12, 3 * a.minMoves); const r1 = [], r2 = [];
  for (const [k, f] of Object.entries(plays)) {
    let o1 = 0, o2 = 0; for (let q = 0; q < 3000; q++) { o1 += f(m, target, B); o2 += f(m, target, 2 * B); }
    r1.push(`${k} ${(o1 / 30).toFixed(0)}%`); r2.push(`${k} ${(o2 / 30).toFixed(0)}%`);
  }
  console.log(`\n${title}`);
  console.log(`  目标 ${target.map((v, i) => PART[i] + '俯平仰垂平举合半开'[[0, 3, 3, 6][i] + v]).join(' ')}`);
  console.log(`  态 ${a.states}  最少 ${a.minMoves} 下  最短解 ${a.shortest} 条：${shortest(m).join(' ')}  乱拨精算 ${(a.fiddle * 100).toFixed(1)}%  死局 ${a.dead}`);
  console.log(`  ${B} 下以内：${r1.join('，')}`);
  console.log(`  ${2 * B} 下以内：${r2.join('，')}`);
}

console.log('1. 甲 流注（推荐）：只能领头；拨一下肺吸一口气，全身同时往下传一节');
report('甲 · 头→左臂→右臂(翘板，取反)→扇', flow([[0, 1], [1, 2, 1], [2, 3]], [0, 1, 0, 2]), [0, 1, 0, 2], P流注);
report('甲′ · 头→左臂→右臂→扇（不取反，备选）', flow([[0, 1], [1, 2], [2, 3]], [0, 1, 2, 0]), [0, 1, 2, 0], P流注);
report('甲 教的那一小拍 · 只装了肝：头→左臂', flow([[0, 1]], [1, 2, 0, 0]), [1, 2, 0, 0], P流注);

console.log('\n2. 乙 接力：只能领头；肝、肺、脾各一个拨扣，拨哪个，哪个下家照上家现在的样子摆');
report('乙 · 肝 头→左臂，肺 左臂→右臂(翘板)，脾 左臂→扇', relay([['肝', 0, 1], ['肺', 1, 2, 1], ['脾', 1, 3]], [0, 2, 1, 0]), [0, 2, 1, 0], P);

console.log('\n3. 丙 示教回放：捧手领头把舞一拍一拍摆给它，每拍「记」一下上一格发条；松手发条往回松，鼓倒着转');
{
  const T = [[2, 1, 0], [1, 2, 1], [0, 2, 2], [1, 0, 2]]; const K = 3; // 只穷举前三拍（四拍状态太多）；第四拍在 DESIGN 里加
  const m = { name: 'l7.teach', start: { p: [1, 0, 0], rec: [] }, key: (s) => s.p.join('') + '|' + s.rec.map((r) => r.join('')).join(','),
    goal: (s) => s.rec.length === K && s.rec.every((r, i) => same(r, T[K - 1 - i])),
    moves: (s) => { const o = [];
      for (let i = 0; i < 3; i++) for (const d of [-1, 1]) { const v = s.p[i] + d; if (v >= 0 && v <= 2) o.push(['摆', { p: s.p.map((x, j) => (j === i ? v : x)), rec: s.rec }]); }
      if (s.rec.length < K) o.push(['记', { p: s.p, rec: [...s.rec, s.p] }]); if (s.rec.length) o.push(['清', { p: s.p, rec: [] }]); return o; } };
  const a = analyze(m);
  console.log(`  三拍（头、左臂、右臂）：态 ${a.states}  最少 ${a.minMoves} 下  乱拨精算 ${(a.fiddle * 100).toFixed(1)}%  死局 ${a.dead}`);
  for (const k of [3, 4]) {
    const fwd = T.slice(0, k); const play = fwd.slice().reverse();
    console.log(`  ${k} 拍照屏正着教：放出来对上 ${play.filter((r, i) => same(r, fwd[i])).length}/${k} 扇；「错哪扇改哪扇」改完还是正着教，不动点`);
  }
}

console.log('\n4. 弃 定式：五个脏器各把两三处一下拨到定位，后拨的盖住先拨的（副作用排序）');
// 倒着剥造的：右臂举只有甲脏拨得出、它把左臂拨垂；左臂举只有乙脏、它把扇拨合；扇半只有丙脏、它把头拨仰；头俯只有丁脏。戊脏两臂平，岔路
report('弃 · 照「倒着剥」造的一例（甲→乙→丙→丁，戊是岔路）', stamp([[null, 0, 2, null], [null, 2, null, 0], [2, null, null, 1], [0, null, null, null], [null, 1, 1, null]], [0, 2, 2, 1]),
  [0, 2, 2, 1], P定式);
console.log('  （最后一拨总是处处对的，「补错处」迟早拨到它，局部修补必收敛——这一类不用）');
