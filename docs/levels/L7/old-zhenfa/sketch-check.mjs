// 第七关下针机关的验算（G1，2026-12-09，每条线两穴、领颅捧手两拍）。跑法：node docs/levels/L7/old-zhenfa/sketch-check.mjs
// 模型原在 tools/solver/mechs.mjs，针法撤掉以后挪到同目录 model.mjs（ge7 领颅、wu7 捧手）。
//   1. 两拍各自的状态空间（analyze）。
//   2. 领颅：解有哪几组，是不是非用「夹段」不可。
//   3. 捧手：解有哪几组；一条臂一条臂地想各有几种；「先把头颈补亮」会怎样。
//   4. 捧手：几种不懂规则、跟着亮走的玩法一轮 6 针摆对的比例（含镜像、先抬双肩、只看点亮几段、不碰亮着的）；固定第一针、换开局、轮着试抬臂组合的比例和轮数。
//   5. 第三档提示从随便哪个状态跟着走，是不是都能摆对。
import { analyze } from '../../../../tools/solver/mech.mjs';
import { MECHS, L7_POINTS, L7_FLIP, L7_JOINTS, L7_BEATS, L7_NEEDLES, L7_GE_DONE, l7Pose, l7Count, l7Idx, l7NextNeedle } from './model.mjs';

const show = (x) => L7_JOINTS.filter((_, i) => (x >> i) & 1).join('') || '（都对）';
const names = (u) => L7_POINTS.filter((_, i) => (u >> i) & 1).map((p) => p[0]).join('+');
const pc = l7Count;

console.log('1. 状态空间');
for (const k of ['ge7', 'wu7']) {
  const r = analyze(MECHS[k]);
  console.log(`  ${k}：${r.states} 态，最少 ${r.minMoves} 针，${r.goals} 个目标态，乱扎碰对 ${(r.fiddle * 100).toFixed(2)}%，死局 ${r.dead}`);
}

// 某一拍、从起点出发、能扎的穴里，所有摆得对的组合（不限针数）
function solutions(beat) {
  const B = L7_BEATS[beat];
  const free = L7_POINTS.map((_, i) => i).filter((i) => B.can(i) && !((B.start >> i) & 1));
  const out = [];
  for (let m = 0; m < 1 << free.length; m++) {
    let u = B.start;
    free.forEach((i, k) => { if ((m >> k) & 1) u |= 1 << i; });
    if (l7Pose(u) === B.goal) out.push(u & ~B.start);
  }
  return out;
}

console.log('\n2. 领颅（目标：侧首、颈伸，腰正）');
console.log('  解：', solutions('领颅').map((u) => `${names(u)}（${pc(u)} 针）`).join('、'));
console.log('  一针做得成吗：', L7_POINTS.some((p, i) => L7_BEATS.领颅.can(i) && L7_FLIP[i] === L7_BEATS.领颅.goal) ? '能' : '不能（颊车连腰一起翻，要天枢把腰翻回来）');

console.log('\n3. 捧手（目标：上半段不变；双臂高举，左臂伸直、提腕张指，右臂屈肘、张指）');
const sols = solutions('捧手');
console.log('  解（不限针数）：', sols.map((u) => `${names(u)}（${pc(u)} 针）`).join('、'));
for (const s of ['左', '右']) {
  const pts = ['侠白', '孔最', '商阳', '合谷'].map((n) => l7Idx(s + n));
  const arm = ['肩', '肘', '腕', '指'].reduce((a, j) => a | (1 << L7_JOINTS.indexOf(s + j)), 0);
  const ok = [];
  for (let m = 0; m < 16; m++) { let u = 0; pts.forEach((i, k) => { if ((m >> k) & 1) u |= 1 << i; }); if ((l7Pose(u) & arm) === (L7_BEATS.捧手.goal & arm)) ok.push(names(u)); }
  console.log(`  只看${s}臂四处、只用${s}臂四穴：`, ok.join('、'));
}
{
  const left = ['左商阳', '左侠白', '左孔最'].reduce((u, n) => u | (1 << l7Idx(n)), L7_GE_DONE);
  console.log('  左臂摆好以后头颈：', show((l7Pose(left) ^ L7_BEATS.捧手.goal) & 0b111), '暗着');
  const fixed = left | (1 << l7Idx('右颊车')) | (1 << l7Idx('右天枢'));
  console.log(`  这时用胃经把头颈补亮：已用 ${pc(fixed & ~L7_GE_DONE)} 针，右臂还要 2 针，共 ${pc(fixed & ~L7_GE_DONE) + 2} 针 > ${L7_NEEDLES - 2}；就算装得下，右臂的合谷又把头颈翻暗`);
  for (const pair of [['左商阳', '右商阳'], ['左合谷', '右合谷']]) {
    const u = pair.reduce((a, n) => a | (1 << l7Idx(n)), L7_GE_DONE);
    console.log(`  对称地抬双臂（${pair.join('+')}）以后还差：${show(l7Pose(u) ^ L7_BEATS.捧手.goal)}`);
  }
}

console.log(`\n4. 捧手：一轮 ${L7_NEEDLES - 2} 针，几种玩法（都有逐段亮、悬停预览）`);
const B = L7_BEATS.捧手;
const MIRROR = (i) => { const n = L7_POINTS[i][0]; const m = n[0] === '左' ? '右' + n.slice(1) : n[0] === '右' ? '左' + n.slice(1) : null; return m ? l7Idx(m) : -1; };
const rnd = (a) => a[(Math.random() * a.length) | 0];
function play(st, first = null) {
  let u = B.start;
  const K = L7_NEEDLES;
  const dist = (x) => pc(x ^ B.goal);
  const armOnly = (x) => pc((x ^ B.goal) & ~0b111);
  const d = st.armOnly ? armOnly : dist;
  const opening = first === null ? [] : Array.isArray(first) ? first.map((n) => (typeof n === 'number' ? n : l7Idx(n))) : [first];
  let queue = [...opening];
  while (pc(u) < K) {
    const x = l7Pose(u);
    if (x === B.goal) return true;
    const free = L7_POINTS.map((_, i) => i).filter((i) => !((u >> i) & 1));
    let pick = null;
    while (queue.length && pick === null) { const q = queue.shift(); if (free.includes(q)) pick = q; }
    if (pick === null && st.la2) {
      for (const i of free) if ((x ^ L7_FLIP[i]) === B.goal) pick = i;
      if (pick === null) { let best = 99, c = []; for (const i of free) for (const j of free) if (j > i) { const v = dist(x ^ L7_FLIP[i] ^ L7_FLIP[j]); if (v < best) { best = v; c = [i]; } else if (v === best) c.push(i); } if (c.length) pick = rnd(c); }
    }
    if (pick === null && st.lightOnly) { // 只看能点亮几段，不管弄暗几段
      let best = 0, c = []; for (const i of free) { const v = pc(L7_FLIP[i] & (x ^ B.goal)); if (v > best) { best = v; c = [i]; } else if (v === best && v > 0) c.push(i); }
      if (c.length) pick = rnd(c);
    }
    if (pick === null && st.noTouch) { // 不碰亮着的段
      const c = free.filter((i) => !(L7_FLIP[i] & ~(x ^ B.goal)) && (L7_FLIP[i] & (x ^ B.goal)));
      if (c.length) pick = rnd(c);
    }
    if (pick === null && st.preview) {
      const d0 = d(x); let best = d0, c = [];
      for (const i of free) { const v = d(x ^ L7_FLIP[i]); if (v < best) { best = v; c = [i]; } else if (v === best && v < d0) c.push(i); }
      if (c.length && Math.random() >= (st.noise || 0)) pick = rnd(c);
    }
    if (pick === null && st.dark) { const at = free.filter((i) => L7_FLIP[i] & (x ^ B.goal)); if (at.length) pick = rnd(at); }
    if (pick === null && st.least) { let best = 99, c = []; for (const i of free) { const v = d(x ^ L7_FLIP[i]); if (v < best) { best = v; c = [i]; } else if (v === best) c.push(i); } pick = rnd(c); }
    if (pick === null) pick = rnd(free);
    u |= 1 << pick;
    if (st.mirror && MIRROR(pick) >= 0 && !((u >> MIRROR(pick)) & 1)) queue.push(MIRROR(pick));
  }
  return l7Pose(u) === B.goal;
}
const S = {
  乱扎: [{}],
  '能变好就扎，卡住扎暗处': [{ preview: 1, dark: 1 }],
  '能变好就扎，卡住扎变坏最少的': [{ preview: 1, least: 1 }],
  '能变好就扎，卡住乱扎': [{ preview: 1 }],
  '第二种带三成随手': [{ preview: 1, dark: 1, noise: 0.3 }],
  '只看两臂（当头颈已经定了），卡住扎暗处': [{ preview: 1, dark: 1, armOnly: 1 }],
  '只看能点亮几段，卡住扎变坏最少的': [{ lightOnly: 1, least: 1 }],
  '不碰亮着的，卡住扎暗处': [{ noTouch: 1, preview: 1, dark: 1 }],
  '镜像：扎一条臂的穴，另一条臂照扎同名穴': [{ preview: 1, least: 1, mirror: 1 }],
  '两商阳开局，之后能变好就扎、卡住扎变坏最少的': [{ preview: 1, least: 1 }, ['左商阳', '右商阳']],
  '两合谷开局，同上': [{ preview: 1, least: 1 }, ['左合谷', '右合谷']],
  '先抬双肩、两边同名随手，同上': [{ preview: 1, least: 1 }, () => rnd([['左商阳', '右商阳'], ['左合谷', '右合谷']])],
  '先抬双肩、两边各随手，同上': [{ preview: 1, least: 1 }, () => [rnd(['左商阳', '左合谷']), rnd(['右商阳', '右合谷'])]],
  '两针一组地想（看所有两针组合，参照）': [{ la2: 1 }],
};
const N = 20000;
for (const [n, [st, op]] of Object.entries(S)) { let ok = 0; for (let i = 0; i < N; i++) if (play(st, typeof op === 'function' ? op() : op ?? null)) ok++; console.log(`  ${n}：${(ok / N * 100).toFixed(1)}%`); }
const firsts = [];
for (let i = 0; i < L7_POINTS.length; i++) {
  if ((B.start >> i) & 1) continue;
  let ok = 0; for (let t = 0; t < 4000; t++) if (play({ preview: 1, dark: 1 }, i)) ok++;
  firsts.push(`${L7_POINTS[i][0]} ${(ok / 40).toFixed(0)}%`);
}
console.log('  固定第一针，再「能变好就扎、卡住扎暗处」：', firsts.join('，'));
{
  const pts = L7_POINTS.map((_, i) => i).filter((i) => !((B.start >> i) & 1));
  let ok = 0; for (let t = 0; t < N; t++) if (play({ preview: 1, dark: 1 }, rnd(pts))) ok++;
  console.log(`  每轮第一针随手、之后同上：一轮 ${(ok / N * 100).toFixed(1)}%`);
  const R = [];
  for (let t = 0; t < 5000; t++) { const ord = [...pts].sort(() => Math.random() - 0.5); let r = 0; while (!play({ preview: 1, dark: 1 }, ord[r % ord.length])) r++; R.push(r + 1); }
  R.sort((a, b) => a - b);
  console.log(`  一轮换一个开局轮着试（哪怕开局变坏也扎）：平均 ${(R.reduce((a, b) => a + b) / R.length).toFixed(1)} 轮，中位 ${R[R.length >> 1]}，九成在 ${R[(R.length * 0.9) | 0]} 轮以内`);
  const combos = [['左商阳', '右商阳'], ['左合谷', '右合谷'], ['左商阳', '右合谷'], ['左合谷', '右商阳']];
  for (const [label, order] of [['四种随机次序', () => [...combos].sort(() => Math.random() - 0.5)], ['先试对称的两种', () => [...combos.slice(0, 2).sort(() => Math.random() - 0.5), ...combos.slice(2).sort(() => Math.random() - 0.5)]]]) {
    const R2 = [];
    for (let t = 0; t < 5000; t++) { const ord = order(); let r = 0; while (!play({ preview: 1, least: 1 }, ord[r % 4]) && r < 400) r++; R2.push(r + 1); }
    console.log(`  有意把四种抬臂组合轮着试（${label}），之后跟着亮走：平均 ${(R2.reduce((a, b) => a + b) / R2.length).toFixed(1)} 轮`);
  }
}

console.log('\n5. 第三档提示');
for (const beat of ['领颅', '捧手']) {
  const b = L7_BEATS[beat];
  let fails = 0, worst = 0;
  for (let t = 0; t < 5000; t++) {
    let u = b.start;
    const m = (Math.random() * (L7_NEEDLES - pc(b.start) + 1)) | 0;
    for (let k = 0; k < m; k++) { const f = L7_POINTS.map((_, i) => i).filter((i) => b.can(i) && !((u >> i) & 1)); if (!f.length || pc(u) >= L7_NEEDLES) break; u |= 1 << f[(Math.random() * f.length) | 0]; }
    let steps = 0;
    while (l7Pose(u) !== b.goal && steps < 20) { const h = l7NextNeedle(beat, u); steps++; u = h === '百会' ? b.start : u | (1 << l7Idx(h)); }
    if (l7Pose(u) !== b.goal) fails++;
    worst = Math.max(worst, steps);
  }
  let u = b.start; const seq = [];
  while (l7Pose(u) !== b.goal) { const h = l7NextNeedle(beat, u); seq.push(h); u = h === '百会' ? b.start : u | (1 << l7Idx(h)); }
  console.log(`  ${beat}：随机状态跟着走没摆对 ${fails} 次，最多 ${worst} 手；从开头：${seq.join(' → ')}`);
}
