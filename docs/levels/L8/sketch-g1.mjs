#!/usr/bin/env node
/**
 * 第八关（终章）G1 的验算（2026-12-10）：机关模型是 tools/solver/mechs.mjs 的 ye8（G2 起从 src/game/level8/logic.ts import）。
 * 一夜是一整步：小样放水，酉到寅一口气走完，夜里什么都扳不动，走完回拨到酉。
 *
 *   node docs/levels/L8/sketch-g1.mjs
 *
 * G0 的 sketch 有一个漏洞：模型里小样能停在子时、停着摆铜人，可「姿势全扫」那条打法没用这一手（还是每摆一次拨一夜）。
 * 真玩家停在子时扳铜人，24 种姿势一眼一下就扫完了。G1 把「夜」改成整夜一口气走完、夜里扳不动，堵上这一手；
 * 下面的「姿势全扫」就是每摆一次走一夜的真价钱。
 *
 * 打法各打 3000 遍，看 B = max(12, 3×最少步数) 和 2B 以内碰没碰对；也记夜数（一夜 15 秒，回拨 2 秒）。
 */
import { analyze } from '../../../tools/solver/mech.mjs';
import { MECHS, L8_HOLD, L8_LIT, l8Moves } from '../../../tools/solver/mechs.mjs';

let seed = 20261210;
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

const m = MECHS.ye8;
const a = analyze(m);
const B = Math.max(12, 3 * a.minMoves);
const H = Object.fromEntries(L8_HOLD.map((h, i) => [h, i]));
const go = (s, label) => { const e = l8Moves(s).find(([l]) => l === label); return e ? e[1] : null; };

/** 打法：每一步给出下一手（label），预算用完或成了就停；返回 [成没成, 用了几夜] */
function play(next, budget) {
  let s = m.start, nights = 0;
  const mem = {};
  for (let k = 0; k < budget; k++) {
    const l = next(s, mem);
    const n = l && go(s, l);
    if (!n) continue;
    if (l === '夜') nights++;
    s = n;
    if (m.goal(s)) return [1, nights];
  }
  return [0, nights];
}

const plays = {
  乱拨: (s) => pick(l8Moves(s))[0],
  // 只把镜子挪到上一夜亮过的托上，挨个试；不碰铜人的心
  追月: (s, mem) => {
    const order = ['仪', '匣', '座', '镜台', '台'];
    mem.i ??= 0;
    if (s[0] === 0) return `放${order[mem.i++ % order.length]}`;
    if (mem.placed) { mem.placed = 0; return '取镜'; }
    mem.placed = 1;
    return '夜';
  },
  // 追月，每一夜有三成的机会改去摆弄铜人：心不在就安心，镜子放进它手里，随手扳 0–3 下
  追月又安心: (s, mem) => {
    const order = ['仪', '匣', '座', '镜台', '台'];
    mem.i ??= 0;
    mem.q ??= [];
    if (mem.q.length) return mem.q.shift();
    if (mem.placed) { mem.placed = 0; return s[0] ? '取镜' : '夜'; }
    mem.placed = 1;
    if (rnd() < 0.3) {
      const q = [];
      if (!s[1]) q.push('安心');
      if (s[0] !== H.人) { if (s[0]) q.push('取镜'); q.push('放人'); }
      const n = Math.floor(rnd() * 4);
      for (let j = 0; j < n; j++) q.push(pick(['左转', '右转', '抬', '放']));
      q.push('夜');
      mem.q = q;
      return mem.q.shift();
    }
    const q = [];
    if (s[0]) q.push('取镜');
    q.push(`放${order[mem.i++ % order.length]}`, '夜');
    mem.q = q;
    return mem.q.shift();
  },
  // 好奇：偏爱铜人、偏爱放水看结果
  好奇试探: (s) => {
    const ls = l8Moves(s).map(([l]) => l);
    const w = ls.map((l) => (l === '夜' ? 3 : l === '安心' || l === '放人' ? 3 : /转|抬|放$/.test(l) ? 2 : 1));
    let r = rnd() * w.reduce((x, y) => x + y, 0);
    for (let i = 0; i < ls.length; i++) { r -= w[i]; if (r < 0) return ls[i]; }
    return ls[0];
  },
  // 已经想到「镜给铜人、心给铜人」，姿势不想：从开局的样子起，每摆一个新样子走一夜，面向一格一格转、每个面向三种手臂都试
  姿势全扫: (s, mem) => {
    if (!s[1]) return '安心';
    if (s[0] !== H.人) return s[0] ? '取镜' : '放人';
    mem.q ??= [];
    if (mem.q.length) return mem.q.shift();
    mem.n ??= 0;
    const k = mem.n++;
    if (k === 0) return '夜';
    // 手臂 垂→平→举→(转一格、手臂留在举)→平→垂→…（蛇形，每次只动一下）
    const inFace = k % 3;
    mem.dir ??= 1;
    mem.turn ??= rnd() < 0.5 ? '左转' : '右转';
    if (inFace === 0) { mem.q = [mem.turn, '夜']; mem.dir = -mem.dir; return mem.q.shift(); }
    mem.q = [mem.dir > 0 ? '抬' : '放', '夜'];
    return mem.q.shift();
  },
  // 迎月：想到「镜给铜人、心给铜人」，再照「以鉴取明水于月」面朝月亮、把镜举起来；不中就把手臂放平再试
  迎月: (s, mem) => {
    if (!s[1]) return '安心';
    if (s[0] !== H.人) return s[0] ? '取镜' : '放人';
    if (s[2] !== 4) return s[2] < 4 || s[2] > 6 ? '右转' : '左转';
    mem.tried ??= 0;
    if (!mem.tried) { if (s[3] < 2) return '抬'; mem.tried = 1; return '夜'; }
    return s[3] > 1 ? '放' : '夜';
  },
};

function bfs() {
  const seen = new Map([[m.key(m.start), null]]);
  let q = [m.start];
  while (q.length) {
    const nq = [];
    for (const s of q) for (const [l, n] of l8Moves(s)) {
      const k = m.key(n);
      if (seen.has(k)) continue;
      seen.set(k, [m.key(s), l]);
      if (m.goal(n)) { const p = []; let c = k; while (seen.get(c)) { p.unshift(seen.get(c)[1]); c = seen.get(c)[0]; } return p; }
      nq.push(n);
    }
    q = nq;
  }
  return [];
}
console.log(`ye8：${a.states} 态，最少 ${a.minMoves} 下（${bfs().join(' ')}），乱拨精算 ${(a.fiddle * 100).toFixed(1)}%，死局 ${a.dead ?? 0}；B = ${B}`);
console.log(`亮的托：${Object.entries(L8_LIT).map(([k, v]) => `${k}@${v}`).join('、')}；铜人只在面南、左臂平伸时左手伸进子正的月柱`);
for (const [k, f] of Object.entries(plays)) {
  const row = [];
  for (const bud of [B, 2 * B, 200]) {
    let ok = 0, nights = 0, okN = 0;
    for (let q = 0; q < 3000; q++) { const [w, n] = play(f, bud); ok += w; if (w) { nights += n; okN++; } }
    row.push(`${bud === 200 ? '不限' : bud + ' 下以内'} ${(ok / 30).toFixed(0)}%${okN ? `（成的平均 ${(nights / okN).toFixed(1)} 夜）` : ''}`);
  }
  console.log(`${k.padEnd(6, '　')} ${row.join('；')}`);
}
