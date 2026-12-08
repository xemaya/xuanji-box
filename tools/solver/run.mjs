#!/usr/bin/env node
/**
 * 关卡求解器。
 *
 *   node tools/solver/run.mjs                 所有关卡的对照表
 *   node tools/solver/run.mjs L4              一关的详细报告 + 对门槛逐条判定（不过线退出码 1）
 *   node tools/solver/run.mjs L4 --mermaid    输出依赖图（Mermaid），贴进 DESIGN.md
 *   node tools/solver/run.mjs L4 --json       机器可读
 *   node tools/solver/run.mjs L3/spec-old     读关卡目录里的另一份 spec（重做时和旧版对照）
 *
 * 关卡名就是 docs/levels/ 下的目录名。
 */
import { readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { analyzeLevel, mermaid } from './graph.mjs';
import { checkBar } from './bar.mjs';
import { levelNo, novelty } from './novelty.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../docs/levels');
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const names = args.filter((a) => !a.startsWith('--'));

const load = async (name) => {
  // 「L3」读 docs/levels/L3/spec.mjs；「L3/spec-old」读同目录下的 spec-old.mjs（重做时新旧对照用）
  const p = name.includes('/') ? join(ROOT, `${name}.mjs`) : join(ROOT, name, 'spec.mjs');
  if (!existsSync(p)) throw new Error(`没有 ${p}`);
  return (await import(pathToFileURL(p).href)).default;
};

/** 所有关卡（TEMPLATE 除外）的 spec */
const allDirs = () =>
  readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'TEMPLATE' && existsSync(join(ROOT, d.name, 'spec.mjs')))
    .map((d) => d.name);

/** 分析一关，并和编号比它小、没砍掉的关卡做跨关比较 */
const analyzeWithPrior = async (spec) => {
  const r = analyzeLevel(spec);
  const prior = [];
  for (const d of allDirs()) {
    const p = await load(d);
    if (p.id === spec.id || p.status === 'cut' || !(levelNo(p) < levelNo(spec))) continue;
    prior.push({ spec: p, detail: analyzeLevel(p).detail });
  }
  prior.sort((a, b) => levelNo(a.spec) - levelNo(b.spec));
  r.novelty = novelty(spec, r.detail, prior);
  return r;
};

const CLS = { aha: '★ 思考·线索', deduce: '★ 思考·机关', told: '直给', guess: '可试出', op: '操作', pickup: '拿取' };

if (!names.length) {
  const rows = [];
  for (const d of allDirs()) rows.push(await analyzeWithPrior(await load(d)));
  rows.sort((a, b) => levelNo(a) - levelNo(b));
  for (const r of rows) r.overlap = r.novelty.first ? '-' : r.novelty.overlap;
  const keys = ['think', 'thinkShare', 'aha', 'deduce', 'guess', 'told', 'op', 'depth', 'cross', 'returns', 'width', 'toolReveals', 'gestures', 'culture', 'overlap'];
  const head = ['关卡', '状态', ...keys, '门槛'];
  const body = rows.map((r) => {
    const bar = checkBar(r);
    const miss = bar.filter((b) => !b.ok).length;
    return [`${r.id} ${r.name}`, r.status, ...keys.map((k) => (Array.isArray(r[k]) ? r[k].length : r[k])), miss ? `差 ${miss} 项` : '过'];
  });
  // 中文字占两格
  const vw = (x) => [...String(x)].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? 2 : 1), 0);
  const w = head.map((h, i) => Math.max(...[h, ...body.map((b) => b[i])].map(vw)));
  const line = (cells) => cells.map((c, i) => String(c) + ' '.repeat(w[i] - vw(c))).join('  ');
  console.log(line(head));
  for (const b of body) console.log(line(b));
  console.log('\n思考步 think = aha（要带别处/镜下的线索来、试不出来）+ deduce（机关本身要推理）。口径见 tools/solver/graph.mjs 开头。');
  console.log('overlap = 和前面几关的重合度（操作、推理、知识、机关结构四样的平均），口径见 tools/solver/novelty.mjs 开头。');
  process.exit(0);
}

let fail = false;
for (const name of names) {
  const spec = await load(name);
  if (flags.has('--mermaid')) {
    console.log(mermaid(spec));
    continue;
  }
  const r = await analyzeWithPrior(spec);
  const bar = checkBar(r);
  if (flags.has('--json')) {
    console.log(JSON.stringify({ ...r, bar: bar.map(({ key, ok, got, want }) => ({ key, ok, got, want })) }, null, 2));
    if (bar.some((b) => !b.ok)) fail = true;
    continue;
  }
  console.log(`\n== ${r.id} ${r.name}（${r.status ?? ''}，预计 ${r.minutes ?? '?'} 分钟）`);
  console.log(`可解：${r.solvable ? '是' : '否'}　步骤 ${r.steps}（拿取 ${r.pickup}）　关键路径 ${r.critical} 步`);
  for (const p of r.problems) console.log(`  ✗ ${p}`);
  for (const p of r.warn) console.log(`  ! ${p}`);
  console.log('\n步骤（第几层 · 类别 · 机关穷举）');
  for (const d of r.detail.sort((a, b) => (a.layer ?? 99) - (b.layer ?? 99))) {
    const m = d.mech ? `  [${d.mech.states} 态 · 最少 ${d.mech.minMoves} 步 · ${d.mech.goals} 个解 · 乱拨 ${d.mech.budget} 步碰对 ${(d.mech.fiddle * 100).toFixed(1)}%${d.mech.dead ? ` · 死局 ${d.mech.dead}` : d.mech.dead === null ? ' · 死局没算' : ''}]` : '';
    console.log(`  ${String(d.layer ?? '-').padStart(2)}  ${CLS[d.cls].padEnd(6)}  ${d.id.padEnd(10)} ${d.say ?? ''}${m}`);
  }
  console.log('\n门槛（tools/solver/bar.mjs，从第一关定的）');
  for (const b of bar) console.log(`  ${b.ok ? '✓' : '✗'} ${b.key.padEnd(12)} ${String(b.got).padEnd(5)} 要 ${b.want.padEnd(10)} ${b.why}`);
  if (r.returns.length) console.log(`\n绕回去：${r.returns.join('；')}`);
  const n = r.novelty;
  if (n.first) console.log('\n跨关：第一关，没有可比的前作。');
  else {
    console.log(`\n跨关（对 ${n.against.join('、')}，总重合度 ${n.overlap}）`);
    const row = (name, x) => console.log(`  ${name}  新：${x.fresh.join('、') || '—'}　｜　重复：${x.seen.join('、') || '—'}　（重合 ${x.overlap}）`);
    row('操作', n.acts);
    row('推理', n.patterns);
    row('知识', n.systems);
    row('机关', n.families);
    console.log(`  关联  ${n.links.length ? n.links.map((l) => `${l.from ?? ''} ${l.kind ?? ''}：${l.what}`).join('；') : '—'}`);
    for (const w of n.warn) console.log(`  ! ${w}`);
  }
  if (bar.some((b) => !b.ok)) fail = true;
}
process.exit(fail ? 1 : 0);
