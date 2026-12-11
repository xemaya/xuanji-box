#!/usr/bin/env node
/**
 * 第五关 G1 验算（2026-12-10）。机关模型在 tools/solver/mechs.mjs「第五关」一节（men5 屏门、bi5 合璧），这里只跑打法。
 *
 *   node --no-warnings docs/levels/L5/sketch-g1.mjs
 *
 * 1. 穷举两个机关（analyze）。
 * 2. 所有能把光送上照壁的摆法，按「光依次经过哪几面镜子、每朵花反几次走几格」列出来（census）。
 * 3. 不动脑的打法从开局各打 3000 遍，3 倍、6 倍最少步数以内碰对的比例：
 *    乱拨、跟着亮走、贪多对（第七关四轮复核那几类），接光（激光迷宫式），守镜承日（透光镜放回承日座就不再挪），
 *    照教学（屏门那一拍学到「透光镜放最后」，就一直这么放：透光镜在光路上时只许是最后一面）。
 * 4. 有条理的试法（WORKFLOW G1 自查表「先对一个、再对另一个」）：
 *    知路换镜：认得每一条能上照壁的路，不想，把镜子在路上的镜座间不重复地轮换；
 *    先对内圈再换：先找到一种让内圈对满的摆法，再把路上另外两面对调；不行就换一种让内圈对满的摆法；
 *    先对外圈再换：同上，先对外圈。
 */
import { analyze } from '../../../tools/solver/mech.mjs';
import { L5_BI, L5_DESK, L5_MEN, l5Done, l5Filled, l5Moves, l5Trace, MECHS } from '../../../tools/solver/mechs.mjs';

let seed = 20261210;
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

/** 分数：光上照壁 +1；每朵要的花上了照壁 +1；每朵对满 +1 */
function score(t, st) {
  const r = l5Trace(t.mirrors, st);
  if (!r.hit) return 0;
  return 1 + Object.keys(t.D).filter((k) => r.pics[k]).length + l5Filled(t, r).length;
}
const lensSeat = (st) => st[0][0];

const PLAYS = {
  乱拨: (t, B) => { let s = t.start; for (let k = 0; k < B; k++) { s = pick(l5Moves(t, s))[1]; if (l5Done(t, s)) return 1; } return 0; },
  跟着亮走: (t, B) => {
    let s = t.start;
    for (let k = 0; k < B; k++) {
      const c = score(t, s); const mv = l5Moves(t, s); const up = mv.filter(([, n]) => score(t, n) > c);
      s = pick(up.length ? up : mv)[1]; if (l5Done(t, s)) return 1;
    } return 0; },
  贪多对: (t, B) => {
    let s = t.start;
    for (let k = 0; k < B; k++) {
      const c = score(t, s); const mv = l5Moves(t, s); const sc = mv.map(([, n]) => score(t, n)); const b = Math.max(...sc);
      const keep = mv.filter((_, i) => sc[i] >= c);
      s = pick(b > c ? mv.filter((_, i) => sc[i] === b) : keep.length ? keep : mv)[1]; if (l5Done(t, s)) return 1;
    } return 0; },
  接光: (t, B) => {
    let s = t.start;
    for (let k = 0; k < B; k++) {
      const r = l5Trace(t.mirrors, s); const mv = l5Moves(t, s);
      let cand;
      if (!r.hit) { const hits = mv.filter(([, n]) => l5Trace(t.mirrors, n).hit); cand = hits.length ? hits : mv.filter(([, n]) => l5Trace(t.mirrors, n).cells > r.cells); }
      else { const c = score(t, s); cand = mv.filter(([, n]) => score(t, n) >= c && l5Trace(t.mirrors, n).hit); }
      s = pick(cand.length ? cand : mv)[1]; if (l5Done(t, s)) return 1;
    } return 0; },
  守镜承日: (t, B) => {
    let s = t.start;
    for (let k = 0; k < B; k++) {
      let mv = l5Moves(t, s);
      if (lensSeat(s) === 0) mv = mv.filter(([l]) => l !== '取0');
      else {
        const put = mv.filter(([l]) => l === '放0@0'); const free = mv.filter(([l]) => /^取[12]$/.test(l) && s[+l[1]][0] === 0);
        if (put.length) mv = put; else if (lensSeat(s) >= 0) mv = mv.filter(([l]) => l === '取0'); else if (free.length) mv = free;
      }
      s = pick(mv)[1]; if (l5Done(t, s)) return 1;
    } return 0; },
  照教学: (t, B) => {
    let s = t.start;
    const ok = (n) => { const r = l5Trace(t.mirrors, n); const i = r.path.indexOf(lensSeat(n)); return lensSeat(n) < 0 || i < 0 || i === r.path.length - 1; };
    for (let k = 0; k < B; k++) {
      const mv = l5Moves(t, s); const keep = mv.filter(([, n]) => ok(n));
      s = pick(keep.length ? keep : mv)[1]; if (l5Done(t, s)) return 1;
    } return 0; },
};

function shortest(t) {
  const K = (s) => JSON.stringify(s);
  const seen = new Map([[K(t.start), null]]); let q = [t.start];
  while (q.length) { const nq = []; for (const s of q) for (const [l, n] of l5Moves(t, s)) { const k = K(n); if (seen.has(k)) continue;
    seen.set(k, [K(s), l]); if (l5Done(t, n)) { const p = []; let c = k; while (seen.get(c)) { p.unshift(seen.get(c)[1]); c = seen.get(c)[0]; } return p; } nq.push(n); } q = nq; }
  return null;
}

/** 所有能上照壁的摆法（只数光路上的镜子：路 + 每座放哪面），每种记下各圈满没满 */
function census(t) {
  const n = t.mirrors.length, S = L5_DESK.seats.length;
  const rows = new Map();
  const rec = (m, st, used) => {
    if (m === n) {
      const r = l5Trace(t.mirrors, st);
      if (!r.hit) return;
      const at = new Map(st.map(([s], i) => [s, i]));
      const path = r.path.map((si) => `${L5_DESK.names[si]}·${t.mirrors[at.get(si)] ?? '素'}`).join(' → ');
      if (rows.has(path)) return;
      const pics = Object.keys(t.D).map((k) => (r.pics[k] ? `${k}反${r.pics[k].flips}走${r.pics[k].len}` : `${k}无`)).join(' ');
      rows.set(path, { path, pics, filled: l5Filled(t, r), len: r.path.length, route: r.path.join(',') });
      return;
    }
    for (let s = -1; s < S; s++) {
      if (s >= 0 && used.has(s)) continue;
      for (let f = 0; f < (s < 0 ? 1 : 4); f++) { st[m] = [s, f]; if (s >= 0) used.add(s); rec(m + 1, st, used); if (s >= 0) used.delete(s); }
    }
  };
  rec(0, [], new Set());
  return [...rows.values()].sort((a, b) => a.path.localeCompare(b.path));
}

function report(title, t, trials = 3000) {
  const m = { men5: MECHS.men5, bi5: MECHS.bi5 }[t === L5_MEN ? 'men5' : 'bi5'];
  const a = analyze(m);
  const B = Math.max(12, 3 * a.minMoves);
  console.log(`\n${title}`);
  console.log(`  态 ${a.states}  最少 ${a.minMoves} 下  解 ${a.goals} 个、最短解 ${a.shortest} 条：${(shortest(t) ?? ['（无解）']).join(' ')}  乱拨精算 ${(a.fiddle * 100).toFixed(1)}%（${a.fiddleBy}）  死局 ${a.dead}`);
  for (const mul of [1, 2]) {
    const out = [];
    for (const [k, f] of Object.entries(PLAYS)) { let o = 0; for (let q = 0; q < trials; q++) o += f(t, mul * B); out.push(`${k} ${((o / trials) * 100).toFixed(1)}%`); }
    console.log(`  ${mul * B} 下以内：${out.join('，')}`);
  }
  const rows = census(t);
  const keys = Object.keys(t.D);
  console.log(`  能上照壁的摆法 ${rows.length} 种：`);
  for (const r of rows) console.log(`    ${r.path} → 照壁：${r.pics}${r.filled.length ? '  满：' + r.filled.join('、') : ''}${r.filled.length === keys.length ? '  ← 对' : ''}`);
  const N = rows.length, Nfull = rows.filter((r) => r.len === t.mirrors.length).length;
  console.log(`  知路换镜：${N} 种里不重复地盲试，平均 ${((N + 1) / 2).toFixed(1)} 次，12 次以内 ${(Math.min(1, 12 / N) * 100).toFixed(0)}%；只试镜子全在路上的 ${Nfull} 种：平均 ${((Nfull + 1) / 2).toFixed(1)} 次`);
  if (keys.length > 1) {
    for (const k of keys) {
      // 先对 k 那一圈：在「k 满了」的摆法里挑一种；同一条路上把另外两面对调再试一次；不行再挑下一种
      const first = rows.filter((r) => r.filled.includes(k));
      const routes = new Set(first.map((r) => r.route));
      // 每条路上：先碰到的那种 k 满的摆法算 1 次，对调另外两面算第 2 次（若对的摆法在这条路上）
      let tries = 0, n = 0;
      const order = [...routes];
      for (let i = 0; i < order.length; i++) {
        // 对的那条路排在第 i 位：前面每条路试 2 次（满一圈 + 对调），这条路试 1～2 次
        const before = order.slice(0, i).reduce((s, rt) => s + Math.min(2, first.filter((r) => r.route === rt).length + 1), 0);
        tries += before + 1.5; n++;
      }
      const good = rows.find((r) => r.filled.length === keys.length);
      const hasGood = good && routes.has(good.route);
      console.log(`  先对${k === '日' ? '外圈（日光）' : '内圈（昭明）'}再换：让这一圈满的摆法 ${first.length} 种、分在 ${routes.size} 条路上（${[...routes].map((rt) => rt.split(',').map((s) => L5_DESK.names[s]).join('→')).join('；')}）；`
        + `${hasGood ? `对的那条路在里面，路随机挑的话平均 ${(tries / n).toFixed(1)} 次碰对` : '对的那条路不在里面'}`);
    }
  }
  return a;
}

report('屏门（教学一拍）：透光镜 + 素镜，屏门小圆玉要日光镜的花正、走 3 格。开局透光镜在承日座朝北，素镜在东窗下', L5_MEN);
report('合璧：透光镜 + 昭明镜 + 素镜，外圈日光走 11、内圈昭明走 5，两朵都正。开局是屏门开的那一刻', L5_BI);
