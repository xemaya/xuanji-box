#!/usr/bin/env node
/**
 * 第七关《流注》G1 验算：开局、舞姿、一息怎么传在 src/game/level7/logic.ts；求解器模型 tools/solver/mechs.mjs 的 liu7 从那里 import。
 *
 *   node docs/levels/L7/sketch-liu.mjs           # 1–5
 *   node docs/levels/L7/sketch-liu.mjs --scan    # 再加 6：全部开局 × 目标的扫描
 *
 * 1. 状态空间和最短解；
 * 2. 四轮下针复核找到的那几类「不动脑」打法（主 session 列的），从开局各打 3000 遍；
 * 2b. 乱按、见亮就收（G1 spec 复核补）：下面三段一齐亮了就停手、只扳头；
 * 2c. 好奇试探、摆住连吸（G1 设计评审补）：确定的脚本，数几条碰上；
 * 3. 先乱试、气已通以后才认真摆的人；
 * 4. 主 session 的条件（不加翘板）；
 * 5. 第三档提示从任何状态跟着走都做得对；
 * 6. 换开局、换舞姿能不能把 2b、2c 一起压下去（--scan）。
 */
import { analyze } from '../../../tools/solver/mech.mjs';
import { MECHS } from '../../../tools/solver/mechs.mjs';
import { PARTS as L7_PARTS, POSE_START, POSE_TARGET as L7_TARGET, breath as l7Breath } from '../../../src/game/level7/logic.ts';
const L7_START = POSE_START.slice(0, 4);

let seed = 7007; // mulberry32
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const randInt = (n) => Math.floor(rnd() * n);
const pct = (r) => Object.entries(r).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join('，');

const moves = (s) => {
  const o = [];
  if (s[0] < 2) o.push(['抬', s.map((x, i) => (i ? x : x + 1))]);
  if (s[0] > 0) o.push(['压', s.map((x, i) => (i ? x : x - 1))]);
  o.push(['息', l7Breath(s)]);
  return o;
};
const go = (s, l) => moves(s).find(([x]) => x === l)?.[1] ?? s; // 到头了扳不动 = 原地回弹

/** 一道题：从 start（五位，含气）起、目标 T。所有打法都从这里取 */
function puzzle(start, T) {
  const done = (s) => T.every((v, i) => s[i] === v);
  const hits = (s) => T.reduce((c, v, i) => c + (s[i] === v), 0);
  const lower = (s) => s[1] === T[1] && s[2] === T[2] && s[3] === T[3];
  const mech = { start, key: (s) => s.join(''), goal: done, moves };
  /** 见亮就收：每做一手看一眼，下三段亮了就只把头扳对 */
  const run = (B, plan) => {
    let s = start, k = 0;
    while (k < B) {
      if (lower(s)) { while (k < B && !done(s)) { s = go(s, s[0] < T[0] ? '抬' : '压'); k++; } return done(s) ? 1 : 0; }
      s = go(s, plan(s)); k++;
      if (done(s)) return 1;
    }
    return 0;
  };
  const toHead = (s, h) => Array(Math.abs(h - s[0])).fill(h > s[0] ? '抬' : '压');
  // ---- 2：主 session 列的几种
  const fixOrder = (which) => (B) => { let s = start; for (let k = 0; k < B; k++) { const j = which(s); const mv = moves(s).filter(([, n]) => Math.abs(n[j] - T[j]) < Math.abs(s[j] - T[j])); s = pick(mv.length ? mv : moves(s))[1]; if (done(s)) return 1; } return 0; };
  const pour = (order) => (B) => { let s = start, k = 0; const st = (l) => { s = go(s, l); k++; return done(s); };
    while (k < B) { for (const j of order) { let w = 0; while (s[j] !== T[j] && k < B && w < 6) { if (s[0] !== T[j] ? st(s[0] < T[j] ? '抬' : '压') : (w++, st('息'))) return 1; } }
      while (s[0] !== T[0] && k < B) if (st(s[0] < T[0] ? '抬' : '压')) return 1; } return 0; };
  const P = {
    乱拨: (B) => { let s = start; for (let k = 0; k < B; k++) { s = pick(moves(s))[1]; if (done(s)) return 1; } return 0; },
    贪多对: (B) => { let s = start, prev = ''; for (let k = 0; k < B; k++) { let mv = moves(s).filter(([, n]) => n.join() !== prev && n.join() !== s.join()); if (!mv.length) mv = moves(s);
        const sc = mv.map(([, n]) => hits(n)); const b = Math.max(...sc); prev = s.join(); s = pick(b > hits(s) ? mv.filter((_, i) => sc[i] === b) : mv)[1]; if (done(s)) return 1; } return 0; },
    跟着亮走: (B) => { let s = start; for (let k = 0; k < B; k++) { const mv = moves(s).filter(([, n]) => T.every((v, i) => n[i] === v || s[i] !== v) && hits(n) > hits(s)); s = pick(mv.length ? mv : moves(s))[1]; if (done(s)) return 1; } return 0; },
    从上往下: fixOrder((x) => T.findIndex((v, i) => x[i] !== v)),
    从远往近: fixOrder((x) => { for (let i = 3; i >= 0; i--) if (x[i] !== T[i]) return i; return -1; }),
    灌满远到近: pour([3, 2, 1]),
    灌满近到远: pour([1, 2, 3]),
  };
  // ---- 2b：乱按、见亮就收
  const M = {
    乱拨见亮就收: (B) => run(B, (s) => pick(moves(s))[0]),
    /** 随手点一只展脚的铜珠（到头了那只点不动，回弹），再吸一口 */
    点一下吸一口: (B) => { let q = []; return run(B, () => { if (!q.length) q = [rnd() < 0.5 ? '抬' : '压', '息']; return q.shift(); }); },
    随手扳0到2下再吸: (B) => { let q = []; return run(B, (s) => { if (!q.length) { q = Array(randInt(3)).fill('扳'); q.push('息'); } const x = q.shift(); return x === '息' ? '息' : pick(moves(s).map(([l]) => l).filter((l) => l !== '息')); }); },
    头随手摆到一档再吸: (B) => { let q = []; return run(B, (s) => { if (!q.length) { q = toHead(s, randInt(3)); q.push('息'); } return q.shift(); }); },
  };
  // ---- 2c：确定的脚本
  /** 好奇试探：开局先吸 b 口（0–3），再「去一边、吸；去另一边、吸；（回正、吸）」一直循环。4 × 2 × 2 = 16 条 */
  const curious = (B) => {
    const hit = [];
    for (let b = 0; b < 4; b++) for (const side of [1, -1]) for (const back of [false, true]) {
      const cyc = back ? [1 + side, 1 - side, 1] : [1 + side, 1 - side];
      let q = Array(b).fill('息'), ci = 0;
      if (run(B, (s) => { if (!q.length) { q = toHead(s, cyc[ci++ % cyc.length]); q.push('息'); } return q.shift(); }))
        hit.push(`先吸${b}口${side > 0 ? '先右' : '先左'}${back ? '回正' : ''}`);
    }
    return hit;
  };
  /** 摆住连吸：头按某个次序走三档，每档连吸 n 口（2、3）。6 × 2 = 12 条 */
  const hold = (B) => {
    const hit = [];
    for (const pm of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) for (const n of [2, 3]) {
      let q = [], ci = 0;
      if (run(B, (s) => { if (!q.length) { q = toHead(s, pm[ci++ % 3]); for (let i = 0; i < n; i++) q.push('息'); } return q.shift(); })) hit.push(`${pm.join('')}×${n}`);
    }
    return hit;
  };
  return { start, done, mech, P, M, curious, hold };
}
const rate = (f, B, n) => { let o = 0; for (let q = 0; q < n; q++) o += f(B); return o / n; };
const rates = (G, B, n) => Object.fromEntries(Object.entries(G).map(([k, f]) => [k, rate(f, B, n)]));

const T = L7_TARGET;
const START = [...L7_START, 0];
const z = puzzle(START, T);
const a = analyze(MECHS.liu7);
const B = Math.max(12, 3 * a.minMoves);
const ST = ['歪向左', '正', '歪向右'];

// ---- 1
const sol = [];
{
  const seen = new Map([[START.join(), null]]); let q = [START], found = null;
  while (q.length && !found) { const nq = []; for (const s of q) { for (const [l, n] of moves(s)) { const k = n.join(); if (seen.has(k)) continue; seen.set(k, [s.join(), l]); if (z.done(n)) { found = k; break; } nq.push(n); } if (found) break; } q = nq; }
  for (let c = found; seen.get(c); c = seen.get(c)[0]) sol.unshift(seen.get(c)[1]);
}
console.log('1. 状态空间');
console.log(`  ${a.states} 态（含气走到第几节；要盲试的是下三处 27 种组合）  最少 ${a.minMoves} 下  最短解 ${a.shortest} 条：${sol.join(' ')}  乱拨精算 ${(a.fiddle * 100).toFixed(1)}%（${a.fiddleBy}）  死局 ${a.dead}`);
console.log(`  部位 ${L7_PARTS.join('、')}；开局头${ST[START[0]]}；目标 ${T.join('')}（0 低 1 平 2 高）；求解器模型开局 ${MECHS.liu7.start.join('')}`);

// ---- 2
const r1 = rates(z.P, B, 3000), r2 = rates(z.P, 2 * B, 3000);
console.log('\n2. 主 session 列的打法，从开局各打 3000 遍');
console.log(`  ${B} 下以内：${pct(r1)}`);
console.log(`  ${2 * B} 下以内：${pct(r2)}`);

// ---- 2b
const m1 = rates(z.M, B, 20000), m2 = rates(z.M, 2 * B, 20000);
console.log('\n2b. 乱按、见亮就收（下三段一齐亮了就只扳头），从开局各打 20000 遍');
console.log(`  ${B} 下以内：${pct(m1)}`);
console.log(`  ${2 * B} 下以内：${pct(m2)}`);
{
  // 中位：同一条随机序列下，最少几下做成（二分），2001 条序列取中间
  const med = (f) => {
    const xs = [];
    for (let q = 0; q < 2001; q++) {
      const s0 = seed;
      const tryB = (b) => { seed = s0; return f(b); };
      if (!tryB(400)) xs.push(400);
      else { let lo = 0, hi = 400; while (lo < hi) { const mid = (lo + hi) >> 1; if (tryB(mid)) hi = mid; else lo = mid + 1; } xs.push(lo); }
      seed = s0; rnd();
    }
    xs.sort((x, y) => x - y);
    return xs[1000];
  };
  console.log(`  中位要几下：${Object.entries(z.M).map(([k, f]) => `${k} ${med(f)}`).join('，')}（400 = 400 下以内做不成）`);
}

// ---- 2c
const c1 = z.curious(B), c2 = z.curious(2 * B), h1 = z.hold(B), h2 = z.hold(2 * B);
console.log('\n2c. 确定的脚本（见亮就收）');
console.log(`  好奇试探 16 条：${B} 下碰上 ${c1.length} 条${c1.length ? '（' + c1.join('、') + '）' : ''}；${2 * B} 下 ${c2.length} 条`);
console.log(`  摆住连吸 12 条：${B} 下碰上 ${h1.length} 条${h1.length ? '（' + h1.join('、') + '）' : ''}；${2 * B} 下 ${h2.length} 条`);

// ---- 3
const acc = Object.fromEntries(Object.keys(z.P).map((k) => [k, 0])); let cnt = 0;
for (let h = 0; h < 3; h++) for (let l = 0; l < 3; l++) for (let r = 0; r < 3; r++) for (let f = 0; f < 3; f++) {
  const s0 = [h, l, r, f, 3]; if (z.done(s0)) continue; cnt++;
  const rr = rates(puzzle(s0, T).P, B, 300); for (const k in rr) acc[k] += rr[k];
}
for (const k in acc) acc[k] /= cnt;
console.log(`\n3. 先乱试、气已通以后：从 ${cnt} 个状态各打 300 遍，${B} 下以内平均（含只差一两处的状态）`);
console.log(`  ${pct(acc)}`);

// ---- 4
const naive = Math.max(...Object.entries(r1).filter(([k]) => k !== '乱拨').map(([, v]) => v));
console.log('\n4. 主 session 的条件（不加翘板）');
console.log(`  主 session 列的打法最高 ${(naive * 100).toFixed(0)}%（要 < 5%）${naive < 0.05 ? '✓' : '✗'}；乱拨精算 ${(a.fiddle * 100).toFixed(1)}%（要 ≤ 5%）${a.fiddle <= 0.05 ? '✓' : '✗'}；` +
  `思考步 deduce（最少 ≥ 4、乱拨 ≤ 15%、态 ≥ 20）${a.minMoves >= 4 && a.fiddle <= 0.15 && a.states >= 20 ? '✓' : '✗'}`);

// ---- 5
{
  const key = (s) => s.join('');
  const nextMove = (s0) => {
    if (z.done(s0)) return null;
    const seen = new Set([key(s0)]); let q = moves(s0).map(([m, n]) => [n, m]); for (const [n] of q) seen.add(key(n));
    while (q.length) { const nq = []; for (const [x, first] of q) { if (z.done(x)) return first; for (const [, n] of moves(x)) { if (seen.has(key(n))) continue; seen.add(key(n)); nq.push([n, first]); } } q = nq; }
    return null;
  };
  let worst = 0, bad = 0;
  for (let h = 0; h < 3; h++) for (let l = 0; l < 3; l++) for (let r = 0; r < 3; r++) for (let f = 0; f < 3; f++) for (let k = 0; k < 4; k++) {
    let s = [h, l, r, f, k], c = 0; while (!z.done(s) && c < 40) { s = go(s, nextMove(s)); c++; } if (!z.done(s)) bad++; worst = Math.max(worst, c);
  }
  console.log(`\n5. 第三档提示（按最短解现算下一手）：从 324 个状态跟着走，${bad ? bad + ' 个走不到' : '全部做对'}，最多 ${worst} 手`);
}

// ---- 6
if (process.argv.includes('--scan')) {
  console.log('\n6. 全部开局头 × 目标（最少 6–9 下、解唯一、主 session 列的打法 < 5%、乱拨精算 ≤ 5%）：三族自然打法里最坏的那一族');
  const rows = [];
  for (let h0 = 0; h0 < 3; h0++) for (let h = 0; h < 3; h++) for (let l = 0; l < 3; l++) for (let r = 0; r < 3; r++) for (let f = 0; f < 3; f++) {
    const TT = [h, l, r, f]; if (TT.join('') === `${h0}000`) continue;
    const p = puzzle([h0, 0, 0, 0, 0], TT); const an = analyze(p.mech);
    if (!an.minMoves || an.minMoves < 6 || an.minMoves > 9 || an.shortest !== 1 || an.fiddle > 0.05) continue;
    const BB = Math.max(12, 3 * an.minMoves);
    const st = rates(Object.fromEntries(Object.entries(p.P).filter(([k]) => k !== '乱拨')), BB, 300);
    if (Math.max(...Object.values(st)) >= 0.05) continue;
    const cu = p.curious(BB).length / 16, ho = p.hold(BB).length / 12, tap = rate(p.M.点一下吸一口, BB, 2000);
    rows.push({ h0, T: TT.join(''), min: an.minMoves, cu, ho, tap, worst: Math.max(cu, ho, tap) });
  }
  rows.sort((p, q) => p.worst - q.worst || p.cu - q.cu);
  console.log(`  合格的 ${rows.length} 组里，最坏一族最低是 ${(rows[0].worst * 100).toFixed(0)}%；三族都是 0 的 ${rows.filter((r) => r.worst === 0).length} 组`);
  for (const r of rows.slice(0, 6)) console.log(`  开局头${ST[r.h0]} 目标 ${r.T} 最少 ${r.min}：好奇 ${Math.round(r.cu * 16)}/16，摆住 ${Math.round(r.ho * 12)}/12，点一下吸一口 ${(r.tap * 100).toFixed(0)}%`);
  const me = rows.find((r) => r.h0 === START[0] && r.T === T.join(''));
  console.log(`  本稿（开局头${ST[START[0]]}、目标 ${T.join('')}）：${me ? `好奇 ${Math.round(me.cu * 16)}/16，摆住 ${Math.round(me.ho * 12)}/12，点一下吸一口 ${(me.tap * 100).toFixed(0)}%` : '不在合格表里'}`);
  const old = puzzle([1, 0, 0, 0, 0], T);
  console.log(`  对照 G1 初稿（开局头正、同一舞姿，24 下）：好奇 ${old.curious(24).length}/16，摆住 ${old.hold(24).length}/12，点一下吸一口 ${(rate(old.M.点一下吸一口, 24, 2000) * 100).toFixed(0)}%`);
}
