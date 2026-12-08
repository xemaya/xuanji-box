/**
 * 关卡层求解：读一份关卡 spec（docs/levels/<关>/spec.mjs），算依赖图、可解性和「思考量」。
 *
 * spec 的写法见 docs/levels/TEMPLATE/spec.mjs。这里只说判定口径：
 *
 *   fact 前缀：item:物品  know:玩家脑子里的信息  open:世界状态  goal 终点
 *
 *   每一步按下面的顺序归一类（只取第一个命中的）：
 *     pickup  act === 'take'（拿起来、捡走）
 *     guess   要某条 know 才知道怎么做，但不知道也试得出来：blind ≤ BRUTE，或 sweep（一路扫过去就看得见答案）
 *     told    要的 know 就写在这个地方（同一处给出、没用工具），或步骤自己标了 told
 *     aha     要的 know 来自别处、或要用贯穿工具才看得见，而且试不出来
 *     deduce  没有 know 门槛，但机关本身要想：minMoves ≥ 4、乱拨碰对的概率 ≤ 15%、状态 ≥ 20
 *     op      其余：照着做就行的操作
 *
 *   「思考步」= aha + deduce。这是一关值不值得玩的主指标。
 */
import { analyze } from './mech.mjs';
import { MECHS } from './mechs.mjs';

export const BRUTE = 12; // 盲试空间不超过这么多，就当作试得出来
const DEDUCE = { minMoves: 4, fiddle: 0.15, states: 20 };

const kind = (f) => (f === 'goal' ? 'goal' : f.split(':')[0]);

export function analyzeLevel(spec) {
  const problems = [];
  const warn = [];
  const steps = spec.steps.map((s) => ({ needs: [], gives: [], consumes: [], ...s }));
  const byId = new Map(steps.map((s) => [s.id, s]));
  if (byId.size !== steps.length) problems.push('步骤 id 有重复');
  const tools = new Set(spec.tools ?? []);
  const knowMeta = spec.knowledge ?? {};

  // ---- 机关穷举
  const mech = {};
  for (const s of steps) {
    if (!s.mech) continue;
    const m = MECHS[s.mech];
    if (!m) {
      problems.push(`${s.id}: 没有叫 ${s.mech} 的机关模型（tools/solver/mechs.mjs）`);
      continue;
    }
    mech[s.id] = analyze(m);
    if (mech[s.id].minMoves < 0) problems.push(`${s.id}: 机关 ${s.mech} 做不对`);
    if (mech[s.id].atStart) problems.push(`${s.id}: 机关 ${s.mech} 开局就是对的`);
  }

  // ---- 谁给出了哪个 fact
  const producers = new Map();
  for (const f of spec.start ?? []) producers.set(f, ['(开局)']);
  for (const s of steps) for (const f of s.gives) producers.set(f, [...(producers.get(f) ?? []), s.id]);
  for (const s of steps) for (const f of s.needs) if (!producers.has(f)) problems.push(`${s.id}: 需要的 ${f} 没有任何一步给出`);

  // ---- 正向推演：分层（第 n 层 = 前 n-1 层做完之后才做得了）
  const have = new Set(spec.start ?? []);
  const layer = new Map();
  const order = [];
  for (let L = 1; ; L++) {
    const ready = steps.filter((s) => !layer.has(s.id) && s.needs.every((f) => have.has(f)));
    if (!ready.length) break;
    for (const s of ready) {
      layer.set(s.id, L);
      order.push(s);
    }
    for (const s of ready) for (const f of s.gives) have.add(f);
  }
  const solvable = have.has('goal');
  if (!solvable) problems.push('走不到 goal');
  for (const s of steps) if (!layer.has(s.id)) problems.push(`${s.id}: 永远做不了（前置凑不齐）`);

  // ---- 死物：给出来却没人要
  const needed = new Set(steps.flatMap((s) => [...s.needs, ...s.consumes]));
  const keep = new Set(spec.keep ?? []);
  for (const [f] of producers) {
    if (f === 'goal' || needed.has(f) || keep.has(f)) continue;
    if (kind(f) === 'item') problems.push(`死物：${f} 拿到了却没有用处（真要留给下一关就写进 keep）`);
    else if (kind(f) === 'know') warn.push(`没用上的线索：${f}`);
  }

  // ---- 每一步归类
  const placeOf = (id) => byId.get(id)?.at;
  const usesTool = (s) => s.needs.some((f) => tools.has(f));
  const classify = (s) => {
    if (s.act === 'take') return 'pickup';
    const know = s.needs.filter((f) => kind(f) === 'know');
    const m = mech[s.id];
    const blind = s.blind ?? m?.states ?? Infinity;
    if (know.length) {
      if (s.sweep || blind <= BRUTE) return 'guess';
      if (s.told) return 'told';
      const far = know.some((f) =>
        (producers.get(f) ?? []).some((p) => {
          const src = byId.get(p);
          return !src || src.at !== s.at || usesTool(src);
        }),
      );
      return far ? 'aha' : 'told';
    }
    if (m && m.minMoves >= DEDUCE.minMoves && m.fiddle <= DEDUCE.fiddle && m.states >= DEDUCE.states && !s.told) return 'deduce';
    return 'op';
  };
  const cls = new Map(steps.map((s) => [s.id, classify(s)]));

  // ---- 线索链深度：一条 know 要靠前面几条 know 才拿得到
  const depthMemo = new Map();
  const knowDepth = (f, seen = new Set()) => {
    if (depthMemo.has(f)) return depthMemo.get(f);
    if (seen.has(f)) return 0;
    seen.add(f);
    let best = 0;
    for (const p of producers.get(f) ?? []) {
      const s = byId.get(p);
      if (!s) continue;
      for (const g of s.needs) if (kind(g) === 'know') best = Math.max(best, knowDepth(g, seen));
    }
    const d = best + 1;
    depthMemo.set(f, d);
    return d;
  };
  let depth = 0;
  for (const s of steps) for (const f of s.needs) if (kind(f) === 'know') depth = Math.max(depth, knowDepth(f));

  // ---- 关键路径：到 goal 最长的依赖链（步数）
  const cpMemo = new Map();
  const chain = (id) => {
    if (cpMemo.has(id)) return cpMemo.get(id);
    cpMemo.set(id, 1);
    const s = byId.get(id);
    let best = 0;
    for (const f of s.needs) for (const p of producers.get(f) ?? []) if (byId.has(p)) best = Math.max(best, chain(p));
    const n = best + (s.act === 'take' ? 0 : 1);
    cpMemo.set(id, n);
    return n;
  };
  const critical = Math.max(0, ...steps.filter((s) => s.gives.includes('goal')).map((s) => chain(s.id)));

  // ---- 跨地点的连线：东西或线索在一处拿到、在另一处用上
  let cross = 0;
  for (const s of steps) {
    if (!s.at || s.at === 'inv') continue;
    for (const f of s.needs) {
      if (kind(f) === 'open') continue;
      const from = (producers.get(f) ?? []).map(placeOf).filter((p) => p && p !== 'inv');
      if (from.length && from.every((p) => p !== s.at)) cross++;
    }
  }

  // ---- 绕回去：一个地方早就能去，它的某一步却要等别处的东西（那东西是在这之后才拿到的）
  const returns = [];
  const places = new Set(steps.map((s) => s.at).filter((p) => p && p !== 'inv'));
  for (const P of places) {
    const here = steps.filter((s) => s.at === P);
    const first = Math.min(...here.map((s) => layer.get(s.id) ?? Infinity));
    const back = here.filter((s) => {
      const L = layer.get(s.id) ?? Infinity;
      if (L <= first + 1) return false;
      return s.needs.some((f) => (producers.get(f) ?? []).some((p) => byId.has(p) && placeOf(p) !== P && placeOf(p) !== 'inv'));
    });
    if (back.length) returns.push(`${spec.places?.[P] ?? P}（${back.map((s) => s.id).join('、')}）`);
  }

  // ---- 并行度：同一层里有几件要动脑或动手的事可以挑着做
  const width = Math.max(
    0,
    ...[...new Set(layer.values())].map((L) => steps.filter((s) => layer.get(s.id) === L && cls.get(s.id) !== 'pickup').length),
  );

  // ---- 贯穿工具
  const toolSteps = steps.filter(usesTool);
  const toolReveals = new Set(toolSteps.flatMap((s) => s.gives.filter((f) => kind(f) === 'know')));

  // ---- 文化即解法：解法依赖带 culture 标注的知识
  const culture = steps.filter((s) => s.needs.some((f) => knowMeta[f.slice(5)]?.culture || knowMeta[f]?.culture));

  const count = (c) => [...cls.values()].filter((v) => v === c).length;
  const acts = new Set(steps.filter((s) => s.act !== 'take').map((s) => s.act));
  const work = steps.filter((s) => s.act !== 'take').length;
  const think = count('aha') + count('deduce');

  return {
    id: spec.id,
    name: spec.name,
    status: spec.status,
    solvable,
    problems,
    warn,
    steps: steps.length,
    work,
    pickup: count('pickup'),
    op: count('op'),
    told: count('told'),
    guess: count('guess'),
    aha: count('aha'),
    deduce: count('deduce'),
    think,
    thinkShare: work ? +(think / work).toFixed(2) : 0,
    depth,
    critical,
    cross,
    returns,
    width,
    toolUses: toolSteps.length,
    toolReveals: toolReveals.size,
    gestures: acts.size,
    culture: culture.length,
    minutes: spec.minutes,
    detail: steps.map((s) => ({ id: s.id, at: s.at, act: s.act, layer: layer.get(s.id), cls: cls.get(s.id), mech: mech[s.id], say: s.say })),
  };
}

/** Mermaid 流程图：按地点分组，线索虚线、物品实线 */
export function mermaid(spec) {
  const r = analyzeLevel(spec);
  const cls = new Map(r.detail.map((d) => [d.id, d.cls]));
  const lines = ['flowchart LR'];
  const places = { ...(spec.places ?? {}), inv: '物品栏' };
  const at = new Map();
  for (const s of spec.steps) at.set(s.at ?? 'inv', [...(at.get(s.at ?? 'inv') ?? []), s]);
  const label = (s) => `${s.id}${s.say ? '<br/>' + s.say : ''}`;
  for (const [p, ss] of at) {
    lines.push(`  subgraph ${p}["${places[p] ?? p}"]`);
    for (const s of ss) lines.push(`    ${s.id}["${label(s)}"]:::${cls.get(s.id)}`);
    lines.push('  end');
  }
  const producers = new Map();
  for (const s of spec.steps) for (const f of s.gives ?? []) producers.set(f, [...(producers.get(f) ?? []), s.id]);
  for (const s of spec.steps)
    for (const f of s.needs ?? [])
      for (const p of producers.get(f) ?? []) lines.push(`  ${p} ${kind(f) === 'know' ? '-.->' : '-->'}|${f.replace(/^\w+:/, '')}| ${s.id}`);
  lines.push(
    '  classDef aha fill:#f6d365,stroke:#b8860b',
    '  classDef deduce fill:#fbe3a1,stroke:#b8860b',
    '  classDef told fill:#ddd,stroke:#999',
    '  classDef guess fill:#f4b6b6,stroke:#b33',
    '  classDef op fill:#eee,stroke:#bbb',
    '  classDef pickup fill:#fff,stroke:#ccc,stroke-dasharray:3 3',
  );
  return lines.join('\n');
}
