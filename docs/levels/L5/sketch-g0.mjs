#!/usr/bin/env node
/**
 * 第五关《透光镜》G0 候选的验算（2026-12-10）。
 *
 *   node docs/levels/L5/sketch-g0.mjs
 *
 * 每个候选先 analyze 穷举，再用第七关四轮复核找到的那几类「不动脑」打法各打 3000 遍（照 `docs/levels/L7/sketch-g0-jiguan.mjs`）：
 * 乱拨、跟着亮走、贪多对，外加光路这一类自己的：
 *   - 守镜承日：透光镜一放进日光里就不再挪；
 *   - 接光：只做让光多走几格、或让光落上照壁的那一下（玩激光迷宫的人最顺手的做法）；落上照壁以后，在光路上的镜座之间随手换镜。
 *
 * 光路的约定（俯视，格点）：
 *   - 方向 0 北 1 东北 2 东 3 东南 4 南 5 西南 6 西 7 西北；北是屋里（离南窗远），南是窗。
 *   - 「承日座」（第 0 个镜座）接正午从南窗斜射下来的日光，座上的镜子把光往东、西、北之一平送出去（朝南就送回窗外）。
 *   - 别的镜座：镜子斜立，镜面朝东北 / 东南 / 西南 / 西北之一；光打在镜面那一侧就拐九十度，打在镜背就挡住。
 *   - 镜子长得一模一样（沈括「余家有三鑑……文畫銘字無纖異者」）：透光的才「透」出花，不透的只送光。
 *   - 光一碰到透光的镜子就带上它的花；之后每再照一次（不管照它的是哪一面），这朵花就左右反一次（《墨经》「臨鑑而立，景到」）。
 *   - 镜子微凸（沈括「鑑小則凸」），花离开它以后走得越远越大（《墨经》「景之小大，說在杝正遠近」）：
 *     照壁上玉刻的那一圈字要这朵花正好走 D 格才对得满。
 */
import { analyze } from '../../../tools/solver/mech.mjs';

let seed = 20261210;
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const DX = [0, 1, 1, 1, 0, -1, -1, -1];
const DY = [1, 1, 0, -1, -1, -1, 0, 1];

// ------------------------------------------------------------------ 光路
/**
 * L：一张案。W × H 格；blocks 挡光；seats 镜座（第 0 个是承日座）；screen 照壁 {x, y, from}：光要沿 from 方向走进去才落在玉面上。
 * L.kinds[m]：第 m 面镜子带什么花（null = 不透光，只送光）；L.D[花]：这朵花要走几格。
 * 状态 st[m] = [座号 或 -1（不在座上）, 朝向 0..3]。
 * 返回 {hit 落没落上照壁, cells 光一共走了几格, pics: {花: {flips, len}}, onPath 光路上依次经过的座号}
 */
function trace(L, st) {
  const at = new Map();
  st.forEach(([seat, f], m) => { if (seat >= 0) at.set(seat, [m, f]); });
  if (!at.has(0)) return { hit: false, cells: 0, pics: {}, onPath: [] };
  const [m0, f0] = at.get(0);
  let dir = [0, 2, 4, 6][f0];
  const pics = {};
  const add = (m) => { for (const p of Object.values(pics)) p.flips++; const k = L.kinds[m]; if (k) pics[k] = { flips: 0, len: 0 }; };
  add(m0);
  const onPath = [0];
  if (dir === 4) return { hit: false, cells: 0, pics, onPath };
  let [x, y] = L.seats[0];
  let cells = 0;
  for (let k = 0; k < 80; k++) {
    x += DX[dir]; y += DY[dir]; cells++;
    for (const p of Object.values(pics)) p.len++;
    if (x < 0 || y < 0 || x >= L.W || y >= L.H || L.blocks.has(`${x},${y}`)) return { hit: false, cells, pics, onPath };
    if (x === L.screen.x && y === L.screen.y) return { hit: dir === L.screen.from, cells, pics, onPath };
    const si = L.seats.findIndex(([sx, sy]) => sx === x && sy === y);
    if (si === 0) return { hit: false, cells, pics, onPath };
    if (si > 0 && at.has(si)) {
      const [m, f] = at.get(si);
      const n = [1, 3, 5, 7][f];
      if (DX[dir] * DX[n] + DY[dir] * DY[n] >= 0) return { hit: false, cells, pics, onPath }; // 打在镜背上
      dir = (2 * n - dir + 4 + 16) % 8;
      onPath.push(si);
      add(m);
    }
  }
  return { hit: false, cells, pics, onPath };
}
const picOk = (L, r, k) => r.pics[k] && r.pics[k].flips % 2 === 0 && r.pics[k].len === L.D[k];
const isGoal = (L) => (st) => { const r = trace(L, st); return r.hit && Object.keys(L.D).every((k) => picOk(L, r, k)); };
/** 分数：落上照壁 +1；每朵花落上照壁 +1；每朵花正、大小对 +1 */
function score(L, st) {
  const r = trace(L, st);
  if (!r.hit) return 0;
  let s = 1;
  for (const k of Object.keys(L.D)) { if (r.pics[k]) s++; if (picOk(L, r, k)) s++; }
  return s;
}

function model(L, start) {
  // 不透光的几面一模一样，摆法去重时不分彼此
  const plain = L.kinds.map((k, m) => (k ? -1 : m)).filter((m) => m >= 0);
  const key = (st) => st.map((e, m) => (L.kinds[m] ? 'T' + m + ':' + e.join(',') : null)).filter(Boolean).join('|') + '|' + plain.map((m) => st[m].join(',')).sort().join('|');
  return {
    name: 'l5.' + L.name, start, key, goal: isGoal(L),
    moves: (st) => {
      const o = [];
      const used = new Set(st.filter(([s]) => s >= 0).map(([s]) => s));
      st.forEach(([seat, f], m) => {
        if (seat >= 0) {
          o.push(['转' + m, st.map((e, j) => (j === m ? [seat, (f + 1) % 4] : e))]);
          o.push(['取' + m, st.map((e, j) => (j === m ? [-1, f] : e))]);
        } else {
          for (let s = 0; s < L.seats.length; s++) if (!used.has(s)) o.push(['放' + m + '@' + s, st.map((e, j) => (j === m ? [s, f] : e))]);
        }
      });
      return o;
    },
  };
}

// ------------------------------------------------------------------ 不动脑的打法
const P = {
  乱拨: (m, L, B) => { let s = m.start; for (let k = 0; k < B; k++) { s = pick(m.moves(s))[1]; if (m.goal(s)) return 1; } return 0; },
  跟着亮走: (m, L, B) => { // 只做让分数升的；没有就乱拨
    let s = m.start;
    for (let k = 0; k < B; k++) {
      const c = score(L, s); const mv = m.moves(s); const up = mv.filter(([, n]) => score(L, n) > c);
      s = pick(up.length ? up : mv)[1]; if (m.goal(s)) return 1;
    } return 0; },
  贪多对: (m, L, B) => { // 挑分数最高的；不降的里随便挑，降了的不做（除非没得做）
    let s = m.start;
    for (let k = 0; k < B; k++) {
      const c = score(L, s); const mv = m.moves(s); const sc = mv.map(([, n]) => score(L, n)); const b = Math.max(...sc);
      const keep = mv.filter((_, i) => sc[i] >= c);
      s = pick(b > c ? mv.filter((_, i) => sc[i] === b) : keep.length ? keep : mv)[1]; if (m.goal(s)) return 1;
    } return 0; },
  守镜承日: (m, L, B) => { // 透光镜（镜子 0）一放进承日座就不再挪，别的乱拨
    let s = m.start;
    for (let k = 0; k < B; k++) {
      let mv = m.moves(s);
      if (s[0][0] === 0) mv = mv.filter(([l]) => l !== '取0');
      else { const put = mv.filter(([l]) => l === '放0@0'); if (put.length) mv = put; }
      s = pick(mv)[1]; if (m.goal(s)) return 1;
    } return 0; },
  接光: (m, L, B) => { // 光没上照壁：只做让光多走几格的；上了照壁：分数不降的里随手做（换镜、转镜），降了的不做
    let s = m.start;
    for (let k = 0; k < B; k++) {
      const r = trace(L, s); const mv = m.moves(s);
      let cand;
      if (!r.hit) {
        const hits = mv.filter(([, n]) => trace(L, n).hit);
        cand = hits.length ? hits : mv.filter(([, n]) => trace(L, n).cells > r.cells);
      } else {
        const c = score(L, s); cand = mv.filter(([, n]) => score(L, n) >= c && trace(L, n).hit);
      }
      s = pick(cand.length ? cand : mv)[1]; if (m.goal(s)) return 1;
    } return 0; },
};

function shortest(m) {
  const seen = new Map([[m.key(m.start), null]]); let q = [m.start];
  while (q.length) { const nq = []; for (const s of q) for (const [l, n] of m.moves(s)) { const k = m.key(n); if (seen.has(k)) continue;
    seen.set(k, [m.key(s), l]); if (m.goal(n)) { const p = []; let c = k; while (seen.get(c)) { p.unshift(seen.get(c)[1]); c = seen.get(c)[0]; } return p; } nq.push(n); } q = nq; }
  return null;
}
function report(title, m, L, plays = P, trials = 3000) {
  const a = analyze(m); const B = Math.max(12, 3 * a.minMoves); const r1 = [], r2 = [];
  for (const [k, f] of Object.entries(plays)) {
    let o1 = 0, o2 = 0; for (let q = 0; q < trials; q++) { o1 += f(m, L, B); o2 += f(m, L, 2 * B); }
    r1.push(`${k} ${((o1 / trials) * 100).toFixed(1)}%`); r2.push(`${k} ${((o2 / trials) * 100).toFixed(1)}%`);
  }
  console.log(`\n${title}`);
  console.log(`  态 ${a.states}  最少 ${a.minMoves} 下  解 ${a.goals} 个、最短解 ${a.shortest} 条：${(shortest(m) ?? ['（无解）']).join(' ')}  乱拨精算 ${(a.fiddle * 100).toFixed(1)}%（${a.fiddleBy}）  死局 ${a.dead}`);
  console.log(`  ${B} 下以内：${r1.join('，')}`);
  console.log(`  ${2 * B} 下以内：${r2.join('，')}`);
  return a;
}

/** 所有能把光送上照壁的摆法，按「光路依次经过哪几面镜子、每朵花反几次走几格」归类 */
function census(L) {
  const n = L.kinds.length, S = L.seats.length;
  const rows = new Map();
  const rec = (m, st, used) => {
    if (m === n) {
      const r = trace(L, st);
      if (!r.hit) return;
      const at = new Map(st.map(([s], i) => [s, i]));
      const path = r.onPath.map((si) => `${L.names[si]}·${L.kinds[at.get(si)] ?? '素'}`).join(' → ');
      const pics = Object.keys(L.D).map((k) => (r.pics[k] ? `${k}反${r.pics[k].flips}走${r.pics[k].len}` : `${k}无`)).join(' ');
      const ok = isGoal(L)(st) ? '  ← 对' : '';
      const k = `${path} → 照壁：${pics}${ok}`;
      rows.set(k, (rows.get(k) ?? 0) + 1);
      return;
    }
    for (let s = -1; s < S; s++) {
      if (s >= 0 && used.has(s)) continue;
      for (let f = 0; f < (s < 0 ? 1 : 4); f++) { st[m] = [s, f]; if (s >= 0) used.add(s); rec(m + 1, st, used); if (s >= 0) used.delete(s); }
    }
  };
  rec(0, [], new Set());
  for (const [k, c] of [...rows].sort()) console.log(`    ${k}（${c}）`);
  // 知路换镜：已经认得每一条能上照壁的路，不想，只把三面镜子在路上的镜座间轮着换（每种摆法试一次、不重复）
  const N = rows.size, N3 = [...rows.keys()].filter((k) => k.split(' → ').length === 4).length;
  console.log(`  知路换镜：能上照壁的摆法 ${N} 种（三面镜子都在路上的 ${N3} 种）；不重复地盲试，平均 ${((N + 1) / 2).toFixed(1)} 次，12 次以内碰对 ${(Math.min(1, 12 / N) * 100).toFixed(0)}%；只试三镜的路：平均 ${((N3 + 1) / 2).toFixed(1)} 次，12 次以内 ${(Math.min(1, 12 / N3) * 100).toFixed(0)}%`);
}

// ------------------------------------------------------------------ 乙 · 三鉴借光（一面透光镜 + 师父的两面不透光的）
// 南窗下一张长案（x 0..6，y 0..4），承日座在窗下正中；照壁是案西头一座小座屏，玉面朝东（光要往西走进去）。案心一只香几挡光。
const 乙 = {
  name: 'sanjian', W: 7, H: 5,
  kinds: ['日', null, null], D: { 日: 6 },
  seats: [[3, 0], [6, 0], [6, 3], [0, 0], [2, 3], [3, 2]],
  names: ['承日座', '东窗下', '东头', '西窗下', '照壁前', '案心'],
  blocks: new Set(['3,1', '1,1']),
  screen: { x: 0, y: 3, from: 6 },
};

// ------------------------------------------------------------------ 甲 · 日月合璧（透光镜「日光」+ 师父的「昭明」透光镜 + 一面不透光的）
// 照壁的玉璧上刻两圈：里圈日光镜铭，外圈昭明镜铭。两朵花要同一束光、都正、都对满。
// 南窗下一张长案（x 0..7，y 0..4），承日座在窗下；照壁在西北角，玉面朝东（光要往西走进去）。
// 四条路：承日座 → 照壁前 → 照壁（两面镜子，最近、最先看见）；
//         承日座 → 西窗下 → 照壁侧 → 照壁；承日座 → 中窗下 → 案后 → 照壁；承日座 → 东窗下 → 东北角 → 照壁。
const 甲 = {
  name: 'hebi', W: 8, H: 5,
  kinds: ['日', '月', null], D: { 日: 5, 月: 11 },
  seats: [[3, 0], [5, 0], [7, 0], [5, 4], [7, 4], [3, 4], [1, 0], [1, 4]],
  names: ['承日座', '中窗下', '东窗下', '案后', '东北角', '照壁前', '西窗下', '照壁侧'],
  blocks: new Set(),
  screen: { x: 0, y: 4, from: 6 },
};

const which = process.argv[2] ?? 'all';
if (which === 'all' || which === '乙') {
  console.log('乙 · 三鉴借光：透光镜要最后一照（之后反的次数是双数），而且花要离开它走够 6 格才和照壁上的玉刻一样大');
  census(乙);
  report('乙 · 开局：透光镜在手里，师父的两面摆在案边', model(乙, [[-1, 0], [-1, 0], [-1, 0]]), 乙);
  report('乙 · 揭示之后：透光镜在承日座、看过一次花', model(乙, [[0, 1], [-1, 0], [-1, 0]]), 乙);
}
if (which === 'all' || which === '甲') {
  console.log('\n甲 · 日月合璧：两面透光镜一束光，两朵花都要正、都要对满');
  census(甲);
  report('甲 · 开局：透光镜在手里，昭明镜、素镜摆在案边', model(甲, [[-1, 0], [-1, 0], [-1, 0]]), 甲, P, 1000);
}
