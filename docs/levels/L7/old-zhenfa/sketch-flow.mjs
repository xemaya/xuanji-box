// 第七关新方向候选甲「走向」的组合空间验算（G0 草稿，2026-12-09；不是关卡代码）。
// 跑法：node docs/levels/L7/old-zhenfa/sketch-flow.mjs
// 规则：扎一针，气从针下顺经脉走向跑到这条线的尽头，一路经过的每个关节翻一下（二态，再扎一针翻回来，等于异或）。
// 走向（《灵枢·逆顺肥瘦》）：手三阴从脏走手，手三阳从手走头，足三阳从头走足，足三阴从足走腹。
// 造型（主 session 2026-12-09 样机之后定）：下身是一口铜袍，没有腿部关节；能动的在上身。
//   头（转）、护心镜（转）、腰（转）、袍（开合，可选）；两臂各：肩（抬）、肘（屈）、腕（翻）、指（张）。
//   足三阳从头经胸、腰走到袍；足三阴从袍底经腰走到胸。

function run(name, J, lines) {
  const bit = (n) => 1 << J.indexOf(n);
  const set = (ns) => ns.reduce((a, n) => a | bit(n), 0);
  // 一条线 = 关节按走向排好的数组；针可以扎在第 k 个关节之前（k = 0..len-1），翻 k 之后的全部
  const moves = [];
  for (const [ln, path] of lines) for (let k = 0; k < path.length; k++) moves.push([`${ln}·${path[k]}前`, set(path.slice(k))]);
  const uniq = [...new Map(moves.map((m) => [m[1], m])).values()];
  const N = 1 << J.length;
  const dist = new Int8Array(N).fill(-1); dist[0] = 0; const q = [0];
  for (let i = 0; i < q.length; i++) { const x = q[i]; for (const [, m] of uniq) { const y = x ^ m; if (dist[y] < 0) { dist[y] = dist[x] + 1; q.push(y); } } }
  const hist = {}; for (const d of dist) hist[d] = (hist[d] || 0) + 1;
  const singles = J.filter((j) => uniq.some(([, m]) => m === bit(j)));
  console.log(`\n== ${name}`);
  console.log(`关节 ${J.length} 个，姿态 ${N} 种，可达 ${q.length}；针位 ${moves.length} 处，不同的针效 ${uniq.length} 种`);
  console.log('一针只翻它一个的关节：', singles.join('、') || '无');
  console.log('从初始姿态到各姿态的最少针数：', hist);
  return { bit, set, uniq, dist };
}

function rand(uniq, tgt, steps = 40, T = 20000) {
  let hit = 0;
  for (let t = 0; t < T; t++) { let x = 0; for (let k = 0; k < steps; k++) { x ^= uniq[(Math.random() * uniq.length) | 0][1]; if (x === tgt) { hit++; break; } } }
  return (hit / T).toFixed(4);
}

// ---- 甲·上身（11 关节，无袍）
{
  const J = ['头', '护心镜', '腰', '左肩', '左肘', '左腕', '左指', '右肩', '右肘', '右腕', '右指'];
  const L = [];
  for (const s of ['左', '右']) {
    L.push([`${s}手三阴`, [s + '肩', s + '肘', s + '腕', s + '指']]); // 从胸走手
    L.push([`${s}手三阳`, [s + '指', s + '腕', s + '肘', s + '肩', '头']]); // 从手走头
  }
  L.push(['足三阳', ['头', '护心镜', '腰']]); // 从头走（足）：止于腰
  L.push(['足三阴', ['腰', '护心镜']]); // 从（足）走腹：起于腰
  const { set, uniq, dist } = run('甲·上身 11 关节（无袍）', J, L);
  // 偃师「捧其手则舞」：两肩抬、两肘屈、两腕翻（掌心向上）、两指张，头仰（领其颅）
  const peng = set(['左肩', '左肘', '左腕', '左指', '右肩', '右肘', '右腕', '右指']);
  const pengLing = peng | set(['头']);
  console.log('「捧其手」最少针数', dist[peng], '；乱扎 40 针碰对', rand(uniq, peng));
  console.log('「捧其手」+「领其颅」最少针数', dist[pengLing], '；乱扎 40 针碰对', rand(uniq, pengLing));
  const odd = set(['左肩', '左腕', '右肘', '右指', '护心镜']);
  console.log('一个不规则的姿态（左肩、左腕、右肘、右指、护心镜）最少针数', dist[odd], '；乱扎 40 针碰对', rand(uniq, odd));
}

// ---- 甲·上身 + 袍（12 关节）
{
  const J = ['头', '护心镜', '腰', '袍', '左肩', '左肘', '左腕', '左指', '右肩', '右肘', '右腕', '右指'];
  const L = [];
  for (const s of ['左', '右']) {
    L.push([`${s}手三阴`, [s + '肩', s + '肘', s + '腕', s + '指']]);
    L.push([`${s}手三阳`, [s + '指', s + '腕', s + '肘', s + '肩', '头']]);
  }
  L.push(['足三阳', ['头', '护心镜', '腰', '袍']]);
  L.push(['足三阴', ['袍', '腰', '护心镜']]);
  const { set, uniq, dist } = run('甲·上身 + 袍 12 关节', J, L);
  const peng = set(['左肩', '左肘', '左腕', '左指', '右肩', '右肘', '右腕', '右指', '头']);
  console.log('「捧其手」+「领其颅」最少针数', dist[peng], '；乱扎 40 针碰对', rand(uniq, peng));
}

// ---- 甲·针只能扎在穴位上（每条线少几处针位：手三阴腕指之间没有穴、手三阳肩颈之间没有穴），11 关节
{
  const J = ['头', '护心镜', '腰', '左肩', '左肘', '左腕', '左指', '右肩', '右肘', '右腕', '右指'];
  const bit = (n) => 1 << J.indexOf(n);
  const set = (ns) => ns.reduce((a, n) => a | bit(n), 0);
  const mv = [];
  for (const s of ['左', '右']) {
    const yin = [s + '肩', s + '肘', s + '腕', s + '指'];
    for (const k of [0, 1, 2]) mv.push(set(yin.slice(k))); // 中府、尺泽、太渊一带；腕指之间不设穴
    const yang = [s + '指', s + '腕', s + '肘', s + '肩', '头'];
    for (const k of [0, 1, 2, 3]) mv.push(set(yang.slice(k))); // 商阳、阳溪、曲池、肩髃一带；肩颈之间不设穴
  }
  mv.push(set(['头', '护心镜', '腰']), set(['护心镜', '腰']), set(['腰'])); // 足三阳
  mv.push(set(['腰', '护心镜'])); // 足三阴只在腰下一处
  const uniq = [...new Set(mv)].map((m) => ['', m]);
  const N = 1 << J.length;
  const dist = new Int8Array(N).fill(-1); dist[0] = 0; const q = [0];
  for (let i = 0; i < q.length; i++) { const x = q[i]; for (const [, m] of uniq) { const y = x ^ m; if (dist[y] < 0) { dist[y] = dist[x] + 1; q.push(y); } } }
  const hist = {}; for (const d of dist) if (d >= 0) hist[d] = (hist[d] || 0) + 1;
  const singles = J.filter((j) => uniq.some(([, m]) => m === bit(j)));
  console.log('\n== 甲·只在穴位下针（少几处针位）');
  console.log(`可达 ${q.length} / ${N}；针效 ${uniq.length} 种；一针只翻它一个的关节：${singles.join('、') || '无'}`);
  console.log('最少针数分布', hist);
  const peng = set(['左肩', '左肘', '左腕', '左指', '右肩', '右肘', '右腕', '右指', '头']);
  console.log('「捧其手」+「领其颅」最少针数', dist[peng], '；乱扎 40 针碰对', rand(uniq, peng));
}
