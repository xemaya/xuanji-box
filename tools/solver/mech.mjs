/**
 * 机关层求解：把一个机关写成「状态 + 走法 + 目标」，穷举它。
 *
 *   analyze({ name, start, moves, goal, key? }, { cap?, trials?, budget? })
 *     start        初始状态（任意可序列化的值）
 *     moves(s)     → [[label, nextState], ...]   玩家在 s 下能做的每一个动作
 *     goal(s)      → boolean
 *     key(s)       → string，状态去重用；默认 JSON.stringify
 *
 * 返回：
 *     states       能到达的状态数（「盲试」的空间）
 *     minMoves     最少几步做对；-1 = 做不对
 *     goals        有几个做对的状态（>1 说明答案不唯一）
 *     shortest     最短解有几条
 *     branching    平均每个状态有几种走法
 *     fiddle       乱拨 budget 步（默认 max(12, 3×最少步数)）碰巧做对的概率——「瞎拨能不能过」
 *     atStart      开局就是做对的（不允许）
 */

/** 固定种子的随机数，报告每次跑都一样 */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function analyze(m, opts = {}) {
  const key = m.key ?? ((s) => JSON.stringify(s));
  const cap = opts.cap ?? 3_000_000;
  const k0 = key(m.start);
  const dist = new Map([[k0, 0]]);
  const ways = new Map([[k0, 1]]);
  let frontier = [m.start];
  let edges = 0;
  let goals = 0;
  let minMoves = -1;
  let truncated = false;
  if (m.goal(m.start)) {
    goals = 1;
    minMoves = 0;
  }
  let d = 0;
  while (frontier.length) {
    const next = [];
    for (const s of frontier) {
      const ks = key(s);
      const w = ways.get(ks);
      for (const [, t] of m.moves(s)) {
        edges++;
        const kt = key(t);
        const dt = dist.get(kt);
        if (dt === undefined) {
          if (dist.size >= cap) {
            truncated = true;
            continue;
          }
          dist.set(kt, d + 1);
          ways.set(kt, w);
          next.push(t);
          if (m.goal(t)) {
            goals++;
            if (minMoves < 0) minMoves = d + 1;
          }
        } else if (dt === d + 1) {
          ways.set(kt, ways.get(kt) + w);
        }
      }
    }
    d++;
    frontier = next;
  }
  const states = dist.size;

  // 乱拨：每步在可走的动作里随机挑一个
  const trials = opts.trials ?? 3000;
  const budget = opts.budget ?? Math.max(12, 3 * Math.max(minMoves, 1));
  const r = rng(0x5eed);
  let hit = 0;
  if (minMoves >= 0) {
    for (let i = 0; i < trials; i++) {
      let s = m.start;
      for (let j = 0; j < budget; j++) {
        const mv = m.moves(s);
        if (!mv.length) break;
        s = mv[Math.floor(r() * mv.length)][1];
        if (m.goal(s)) {
          hit++;
          break;
        }
      }
    }
  }
  return {
    name: m.name,
    states,
    truncated,
    minMoves,
    goals,
    shortest: minMoves > 0 ? countShortest(m, key, dist, ways, minMoves) : minMoves === 0 ? 1 : 0,
    branching: +(edges / states).toFixed(2),
    fiddle: +(hit / trials).toFixed(4),
    budget,
    atStart: m.goal(m.start),
  };
}

/** 最短解条数：落在 minMoves 那一层的目标状态，各自的最短路径数相加（ways 已按层累计） */
function countShortest(m, key, dist, ways, minMoves) {
  let n = 0;
  for (const [k, dk] of dist) {
    if (dk !== minMoves) continue;
    const s = m.decode ? m.decode(k) : JSON.parse(k);
    if (m.goal(s)) n += ways.get(k);
  }
  return n;
}

/** 便利：n 个各自循环的拨轮（转轮锁、钥齿、三环……）。both=true 表示能往两个方向拨 */
export function wheels(name, sizes, start, target, both = true) {
  return {
    name,
    start,
    moves: (s) => {
      const out = [];
      s.forEach((v, i) => {
        const up = s.slice();
        up[i] = (v + 1) % sizes[i];
        out.push([`${i}+`, up]);
        if (both) {
          const dn = s.slice();
          dn[i] = (v - 1 + sizes[i]) % sizes[i];
          out.push([`${i}-`, dn]);
        }
      });
      return out;
    },
    goal: (s) => s.every((v, i) => v === target[i]),
  };
}
