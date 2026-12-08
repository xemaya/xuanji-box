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
 *     fiddle       乱拨 budget 步（默认 max(12, 3×最少步数)）碰巧做对的概率——「瞎拨能不能过」。
 *                  状态图不大时（边数 ≤ EXACT_EDGES）按马尔可夫链精确算，否则 trials 次随机模拟；fiddleBy 说明用的哪种
 *     goalStates   前几个做对的状态（给 graph.mjs 查「顺手就试得出来」的答案）
 *     atStart      开局就是做对的（不允许）
 *     dead         死局数：走得进去、却再也回不到任何一个解的状态（玩家进去了就只能清档重来）。
 *                  状态图太大没留下来时为 null（没算，不是 0）；deadStates 是前几个死局的样子
 *
 *   opts.fiddle = false 跳过乱拨这一项——在脚本里扫一批参数、只看 states / minMoves 时用，快得多。
 */

const EXACT_EDGES = 4_000_000;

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

/** 能自己长的 Int32Array */
class IntList {
  constructor(n = 1024) {
    this.a = new Int32Array(n);
    this.n = 0;
  }
  push(v) {
    if (this.n === this.a.length) {
      const b = new Int32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = v;
  }
}

export function analyze(m, opts = {}) {
  const key = m.key ?? ((s) => JSON.stringify(s));
  const cap = opts.cap ?? 3_000_000;
  const wantFiddle = opts.fiddle !== false;

  // 广搜，顺手把状态图记下来（状态编号 = 发现的顺序）：精确算乱拨要用
  const index = new Map([[key(m.start), 0]]);
  const dist = [0];
  const ways = [1];
  const isGoal = [m.goal(m.start)];
  const goalStates = isGoal[0] ? [m.start] : [];
  let keepGraph = wantFiddle;
  let off = new IntList(); // off[i] .. off[i+1] 是状态 i 的出边
  let to = new IntList(1 << 14);
  let frontier = [[m.start, 0]];
  let edges = 0;
  let truncated = false;
  let d = 0;
  while (frontier.length) {
    const next = [];
    for (const [s, i] of frontier) {
      if (keepGraph) off.push(to.n); // 广搜按编号顺序出队，off 和编号对得上
      for (const [, t] of m.moves(s)) {
        edges++;
        const kt = key(t);
        let j = index.get(kt);
        if (j === undefined) {
          if (index.size >= cap) {
            truncated = true;
            keepGraph = false;
            continue;
          }
          j = index.size;
          index.set(kt, j);
          dist.push(d + 1);
          ways.push(ways[i]);
          const g = m.goal(t);
          isGoal.push(g);
          if (g && goalStates.length < 8) goalStates.push(t);
          next.push([t, j]);
        } else if (dist[j] === d + 1) {
          ways[j] += ways[i];
        }
        if (keepGraph) {
          to.push(j);
          if (to.n > EXACT_EDGES) keepGraph = false;
        }
      }
    }
    d++;
    frontier = next;
  }
  const states = index.size;
  if (keepGraph) off.push(to.n);
  else off = to = null;

  let goals = 0;
  let minMoves = -1;
  for (let i = 0; i < states; i++) if (isGoal[i]) {
    goals++;
    if (minMoves < 0 || dist[i] < minMoves) minMoves = dist[i];
  }
  let shortest = 0;
  for (let i = 0; i < states; i++) if (isGoal[i] && dist[i] === minMoves) shortest += ways[i];

  // 死局：从解出发沿反向边能走到的状态都「回得去」，剩下的就是死局。要整张状态图，图太大没留下时不算
  let dead = null;
  const deadStates = [];
  if (off) {
    const rOff = new Int32Array(states + 1);
    for (let e = 0; e < to.n; e++) rOff[to.a[e] + 1]++;
    for (let i = 0; i < states; i++) rOff[i + 1] += rOff[i];
    const rTo = new Int32Array(to.n);
    const fill = rOff.slice(0, states);
    for (let i = 0; i < states; i++) for (let e = off.a[i]; e < off.a[i + 1]; e++) rTo[fill[to.a[e]]++] = i;
    const back = new Uint8Array(states);
    const stack = [];
    for (let i = 0; i < states; i++) if (isGoal[i]) {
      back[i] = 1;
      stack.push(i);
    }
    while (stack.length) {
      const j = stack.pop();
      for (let e = rOff[j]; e < rOff[j + 1]; e++) {
        const i = rTo[e];
        if (!back[i]) {
          back[i] = 1;
          stack.push(i);
        }
      }
    }
    dead = 0;
    for (let i = 0; i < states; i++) if (!back[i]) dead++;
    if (dead && minMoves >= 0) {
      const decode = m.decode ?? ((k) => JSON.parse(k));
      for (const [k, i] of index) {
        if (back[i]) continue;
        deadStates.push(decode(k));
        if (deadStates.length >= 4) break;
      }
    }
  }

  // 乱拨：每步在可走的动作里等概率挑一个；碰到做对就停，无路可走也停
  const budget = opts.budget ?? Math.max(12, 3 * Math.max(minMoves, 1));
  let fiddle = null;
  let fiddleBy = 'skip';
  if (wantFiddle && minMoves >= 0) {
    if (off) {
      fiddleBy = 'exact';
      let p = new Float64Array(states);
      let q = new Float64Array(states);
      p[0] = 1;
      let hit = 0;
      for (let step = 0; step < budget; step++) {
        q.fill(0);
        for (let i = 0; i < states; i++) {
          const pi = p[i];
          if (!pi) continue;
          const lo = off.a[i];
          const hi = off.a[i + 1];
          if (hi === lo) continue;
          const w = pi / (hi - lo);
          for (let e = lo; e < hi; e++) {
            const j = to.a[e];
            if (isGoal[j]) hit += w;
            else q[j] += w;
          }
        }
        [p, q] = [q, p];
      }
      fiddle = hit;
    } else {
      fiddleBy = 'sample';
      const trials = opts.trials ?? 3000;
      const r = rng(0x5eed);
      let hit = 0;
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
      fiddle = hit / trials;
    }
  }
  return {
    name: m.name,
    states,
    truncated,
    minMoves,
    goals,
    shortest,
    branching: +(edges / states).toFixed(2),
    fiddle: fiddle === null ? null : +fiddle.toFixed(4),
    fiddleBy,
    budget,
    goalStates,
    atStart: isGoal[0],
    dead,
    deadStates,
  };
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
