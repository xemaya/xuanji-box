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
 *             「不知道」= 完全不懂文化知识的人；解法不许靠游戏外的知识（METHOD 四·2）
 *     told    要的 know 就写在这个地方（同一处给出、没用工具），或步骤自己标了 told
 *     aha     要的 know 来自别处、或要用贯穿工具才看得见，而且试不出来
 *     deduce  没有 know 门槛，但机关本身要想：minMoves ≥ 4、乱拨碰对的概率 ≤ 15%、状态 ≥ 20，
 *             而且没标 sweep（机关有逐步反馈、跟着亮走就通的，乱拨概率低也不算推理）
 *     op      其余：照着做就行的操作
 *
 *   「思考步」= aha + deduce。这是一关值不值得玩的主指标。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from './mech.mjs';
import { MECHS } from './mechs.mjs';

export const BRUTE = 12; // 盲试空间不超过这么多，就当作试得出来
const DEDUCE = { minMoves: 4, fiddle: 0.15, states: 20 };

const kind = (f) => (f === 'goal' ? 'goal' : f.split(':')[0]);

/**
 * 机关穷举的缓存。一次运行里同一个模型只算一次（总表、跨关对比会反复分析前几关）；
 * 跨运行存在 node_modules/.cache/xuanji-solver/，键是求解器和 src/game 下全部 .ts 的内容哈希——
 * 改了任何一个机关模型或游戏逻辑就全部重算，只改 spec 时直接读缓存。XJ_NOCACHE=1 关掉。
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '../../node_modules/.cache/xuanji-solver');
let srcHash = null;
const sourceHash = () => {
  if (srcHash) return srcHash;
  const h = createHash('sha1');
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(m?js|ts)$/.test(e.name)) h.update(p.slice(HERE.length)).update(readFileSync(p));
    }
  };
  walk(HERE);
  walk(join(HERE, '../../src/game'));
  return (srcHash = h.digest('hex').slice(0, 16));
};
const memo = new WeakMap();
const analyzeOnce = (name, m) => {
  if (memo.has(m)) return memo.get(m);
  let r;
  const file = join(CACHE, `${sourceHash()}-${name}.json`);
  const disk = !process.env.XJ_NOCACHE;
  if (disk && existsSync(file)) r = JSON.parse(readFileSync(file, 'utf8'));
  else {
    r = analyze(m);
    if (disk) {
      mkdirSync(CACHE, { recursive: true });
      for (const f of readdirSync(CACHE)) if (!f.startsWith(sourceHash())) rmSync(join(CACHE, f));
      writeFileSync(file, JSON.stringify(r));
    }
  }
  memo.set(m, r);
  return r;
};

/**
 * 「顺手就试得出来」的答案：玩家不看线索时最先会试的几种摆法。
 * 只认数组状态；命中了不改判定，只在报告里提醒，交复核之前自己先看一遍。
 */
function easyGuess(m, r) {
  const start = m.start;
  if (!Array.isArray(start) || !start.every(Number.isInteger)) return [];
  const out = [];
  for (const g of r.goalStates) {
    if (!Array.isArray(g) || g.length !== start.length) continue;
    const binary = start.every((v) => v === 0 || v === 1) && g.every((v) => v === 0 || v === 1);
    if (binary && g.length >= 3 && g.every((v, i) => v === 1 - start[i])) out.push('答案正好是开局全部翻一遍');
    if (binary && g.length >= 3 && g.every((v) => v === g[0])) out.push('答案是全开或全关');
    if (binary && g.length >= 4 && g.filter((v, i) => v !== start[i]).length === 1) out.push('答案离开局只差一个开关');
    if (g.length <= 2 && r.states >= 20 && g.some((v) => v !== 0 && v % 10 === 0)) out.push(`答案落在整十（${g.join('、')}），刻度上标着数的话，按整十试几下就中`);
  }
  return [...new Set(out)];
}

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
    mech[s.id] = analyzeOnce(s.mech, m);
    if (mech[s.id].minMoves < 0) problems.push(`${s.id}: 机关 ${s.mech} 做不对`);
    if (mech[s.id].atStart) problems.push(`${s.id}: 机关 ${s.mech} 开局就是对的`);
    if (mech[s.id].dead) problems.push(`${s.id}: 机关 ${s.mech} 有 ${mech[s.id].dead} 个死局（走得进去、回不到解，例如 ${JSON.stringify(mech[s.id].deadStates?.[0])}）：给玩家一条退路（复原、取下），或改掉机关`);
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
      // 开局带来的 know（跨关知识）算「来自别处」；但本关里也有地方给出它的，只看本关的来源（不让开局知识白白凑成 aha）
      const far = know.some((f) => {
        const all = producers.get(f) ?? [];
        const local = all.filter((p) => byId.has(p));
        return (local.length ? local : all).some((p) => {
          const src = byId.get(p);
          return !src || src.at !== s.at || usesTool(src);
        });
      });
      return far ? 'aha' : 'told';
    }
    // 有逐步反馈、跟着反馈走就做得对的（sweep），不算推理（L1 校准复核：龟甲甲片会亮）
    if (m && m.minMoves >= DEDUCE.minMoves && m.fiddle <= DEDUCE.fiddle && m.states >= DEDUCE.states && !s.told && !s.sweep) return 'deduce';
    return 'op';
  };
  const cls = new Map(steps.map((s) => [s.id, classify(s)]));
  for (const s of steps) {
    const c = cls.get(s.id);
    if (!mech[s.id] || (c !== 'aha' && c !== 'deduce')) continue;
    for (const w of easyGuess(MECHS[s.mech], mech[s.id])) warn.push(`疑似试得出来：${s.id}（${s.mech}）${w}。照实改 blind / 换开局，或在 DESIGN 里写明为什么玩家不会这么试`);
  }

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

  // ---- 要玩家自己带来的知识（标了 culture 的线索）：应当是 0
  const culture = steps.filter((s) => s.needs.some((f) => knowMeta[f.slice(5)]?.culture || knowMeta[f]?.culture));

  const count = (c) => [...cls.values()].filter((v) => v === c).length;
  // 手势只算手上的动作：拿取、看、读不算（spec 复核 L3 第二轮）
  const EYES = new Set(['take', 'look', 'read']);
  const acts = new Set(steps.filter((s) => !EYES.has(s.act)).map((s) => s.act));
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
