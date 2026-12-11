// 第七关新方向候选甲的 sweep 风险验算（G0 草稿，2026-12-09；不是关卡代码）。跑法：node docs/levels/L7/old-zhenfa/sketch-greedy.mjs
// 问题：影子能和轮廓逐个关节对照时，不懂走向的人每针挑「差的处数最少」的那一针（贪心），能不能摆对？
// 关节、针位同 sketch-flow.mjs 第三组（只在穴位下针）。
const J = ['头', '护心镜', '腰', '左肩', '左肘', '左腕', '左指', '右肩', '右肘', '右腕', '右指'];
const bit = (n) => 1 << J.indexOf(n);
const set = (ns) => ns.reduce((a, n) => a | bit(n), 0);
const mv = [];
for (const s of ['左', '右']) {
  const yin = [s + '肩', s + '肘', s + '腕', s + '指'];
  for (const k of [0, 1, 2]) mv.push(set(yin.slice(k)));
  const yang = [s + '指', s + '腕', s + '肘', s + '肩', '头'];
  for (const k of [0, 1, 2, 3]) mv.push(set(yang.slice(k)));
}
mv.push(set(['头', '护心镜', '腰']), set(['护心镜', '腰']), set(['腰']), set(['腰', '护心镜']));
const M = [...new Set(mv)];
const pc = (x) => { let c = 0; while (x) { c += x & 1; x >>= 1; } return c; };
// 贪心 + 平局随机；卡住（没有一针能让差处变少）时随机扎一针
function greedy(tgt, limit = 40) {
  let x = 0;
  for (let k = 0; k < limit; k++) {
    if (x === tgt) return k;
    const d0 = pc(x ^ tgt);
    let best = Infinity, cand = [];
    for (const m of M) { const d = pc((x ^ m) ^ tgt); if (d < best) { best = d; cand = [m]; } else if (d === best) cand.push(m); }
    const m = best < d0 ? cand[(Math.random() * cand.length) | 0] : M[(Math.random() * M.length) | 0];
    x ^= m;
  }
  return x === tgt ? limit : -1;
}
const N = 1 << J.length;
const dist = new Int8Array(N).fill(-1); dist[0] = 0; const q = [0];
for (let i = 0; i < q.length; i++) { const x = q[i]; for (const m of M) { const y = x ^ m; if (dist[y] < 0) { dist[y] = dist[x] + 1; q.push(y); } } }
for (const d of [4, 5, 6, 7, 8]) {
  const tg = []; for (let s = 0; s < N; s++) if (dist[s] === d) tg.push(s);
  let ok = 0, T = 0;
  for (const t of tg.slice(0, 200)) for (let r = 0; r < 20; r++) { T++; if (greedy(t) >= 0) ok++; }
  console.log(`最少 ${d} 针的目标 ${tg.length} 个：贪心 40 针内摆对 ${(ok / T * 100).toFixed(1)}%`);
}

// 补法一：针数有限（九针匣里只有 k 支，留针不拔，扎满了就得百会注水全部复位）
console.log('\n补法一：只有「最少针数」那么多支针，贪心能摆对的比例');
for (const extra of [0, 1]) for (const d of [4, 5, 6]) {
  const tg = []; for (let s = 0; s < N; s++) if (dist[s] === d) tg.push(s);
  let ok = 0, T = 0;
  for (const t of tg.slice(0, 300)) for (let r = 0; r < 20; r++) { T++; if (greedy(t, d + extra) >= 0) ok++; }
  console.log(`  最少 ${d} 针、给 ${d + extra} 支：贪心摆对 ${(ok / T * 100).toFixed(1)}%`);
}
// 补法二：先下针、后放气（每一针只亮它那条线，关节不动；拔百会放气，全身一起动）。
// 玩家看不到中途的姿态，只能在脑子里算；乱扎 k 针碰对的概率：
console.log('\n补法二：先下针后放气，乱扎「最少针数」那么多针、一次放气碰对的概率');
for (const d of [4, 5, 6]) {
  const tg = []; for (let s = 0; s < N; s++) if (dist[s] === d) tg.push(s);
  let ok = 0, T = 0;
  for (const t of tg.slice(0, 300)) for (let r = 0; r < 50; r++) { T++; let x = 0; for (let k = 0; k < d; k++) x ^= M[(Math.random() * M.length) | 0]; if (x === t) ok++; }
  console.log(`  最少 ${d} 针：${(ok / T * 100).toFixed(3)}%`);
}
