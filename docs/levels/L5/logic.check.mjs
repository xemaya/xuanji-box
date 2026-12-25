// 第五关纯逻辑自检。仓库没有测试框架，直接跑：node docs/levels/L5/logic.check.mjs（npm test 也会跑）
const L = await import('../../../src/game/level5/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};

// ---- 一、右侧板上的沟
{
  const nodes = [L.MAIN, ...L.SPURS.map((l) => l.slice(1))].flat().map(String);
  ok(new Set(nodes).size === nodes.length, `沟上 ${nodes.length} 个格点，没有两段压在一起`);
  ok(L.LANES.length === nodes.length - 1, '沟是一棵树：从左边到右下角的头，只有一条通路');
  ok(L.LANES.every(([a, b]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1), '每一段都是一格长的横竖');
  ok(L.LANES.flat().every(([x, y]) => x >= 0 && x <= L.TRACK.w && y >= 0 && y <= L.TRACK.h), '都在板子上');
  ok(L.SPURS.every((l) => l.length <= 5), `六条岔口都短：最长 ${Math.max(...L.SPURS.map((l) => l.length - 1))} 格`);
  ok(L.boltIn(L.BEAD_START) === 0 && L.boltIn(L.BEAD_END) === 4 && L.beadHome(L.BEAD_END), '开局闩全露着，珠子到头闩缩完四截');
  ok(L.boltIn([5, 4]) === L.boltIn([3, 4]) && L.boltIn([2, 3]) === L.boltIn([3, 2]), '拖进死路，闩不再缩');
  ok(L.inSpur([5, 4]) === 1 && L.inSpur([3, 3]) === -1, '认得出珠子在死路里');
  // 手指照着通路走一遍，珠子跟到头；手指直着穿过去，珠子不跳沟
  let p = L.BEAD_START;
  const line = L.route(L.BEAD_START, L.BEAD_END);
  ok(line.length === L.MAIN.length, `通路 ${L.routeLength(line)} 格`);
  for (let i = 1; i < line.length; i++) for (let k = 1; k <= 8; k++) p = L.glide(p, [line[i - 1][0] + ((line[i][0] - line[i - 1][0]) * k) / 8 + 0.18, line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * k) / 8 - 0.18]);
  ok(L.beadHome(L.glide(p, L.BEAD_END)), '手指偏着两成沿沟走，珠子一路跟到头');
  p = L.BEAD_START;
  for (let k = 1; k <= 60; k++) p = L.glide(p, [k * 0.1, 2 - k * 0.0333]);
  ok(!L.beadHome(p), `手指直着从左拖到右下角，珠子过不去（停在 ${p.map((v) => v.toFixed(1))}）`);
  // 从沟里随便哪一点，都走得到头；提示说得出往哪儿拖
  ok(L.LANES.flat().every((q) => L.route(q, L.BEAD_END).at(-1).join() === L.BEAD_END.join()), '从哪个格点都走得到头');
  ok(L.beadText(L.BEAD_START) === '上、右、下、右、上、右、下、左', `从开局起依次往：${L.beadText(L.BEAD_START)}`);
}

// ---- 二、整关走一遍（play.mjs）
{
  const { explore, done, has, now, keyOf } = await import('./play.mjs');
  const all = explore();
  const ends = [...all.values()].filter((n) => done(n.s)).sort((a, b) => a.path.length - b.path.length);
  ok(ends.length > 0, `整关 ${all.size} 个状态，走得到结局；最短 ${ends[0]?.path.length} 下：${ends[0]?.path.join('、')}`);
  // 倒着找：每个状态都还走得到结局
  const back = new Map([...all.keys()].map((k) => [k, []]));
  for (const [k, n] of all) for (const t of n.next) back.get(t).push(k);
  const good = new Set(ends.map((n) => keyOf(n.s)));
  for (const k of good) for (const p of back.get(k)) good.add(p);
  ok(good.size === all.size, `没有死局（${all.size - good.size}）`);
  let bare = 0;
  const thin = [];
  const F = L.L5_FLAG;
  let two = 0;
  for (const n of all.values()) {
    if (done(n.s)) continue;
    const h = has(n.s);
    const tasks = L.openTasks(h, now(n.s));
    if (!tasks.length) bare++;
    if (tasks.length >= 2) two++;
    // 一条线已经走到汇合的地方，剩下那条是直的；镜架立好以后，转座和搁镜子又是两处，最后一压只剩一处
    const lineA = h(L.fixed('cheng5'));
    const lineB = h(L.got('niu5'));
    if (tasks.length < 2 && !lineA && !lineB) thin.push(n.path.join('、'));
    if (L.rackReady(h) && !n.s.lens && n.s.turn < L.TURN_N && tasks.length < 2) thin.push(n.path.join('、'));
    if (h(F.doors) && lineB && !lineA && !h(F.middle) && tasks.length < 2) thin.push(n.path.join('、'));
  }
  ok(!bare, `每一步都有提示（缺 ${bare}）`);
  ok(!thin.length, `两条线都没走到头的时候，至少两处能动手（${two}/${all.size - ends.length} 个状态里不止一处）${thin.length ? `，不够的：${thin.slice(0, 4).join(' ｜ ')}` : ''}`);
  // 提示里不说行话
  const talk = [...all.values()].flatMap((n) => L.openTasks(has(n.s), now(n.s)).flatMap((t) => t.hint)).join('');
  ok(!/机位|flag|解法|谜题/.test(talk), '提示里没有行话');
}

// ---- 三、存档
{
  const m = L.migrateL5({ l5_start: true, l5_tou: true, l5_men_st: [[0, 1], [2, 0], [-1, 0]], got_lens: true }, ['l5_tongjing']);
  ok(m && m.flags.l5_start && m.flags.got_lens && !m.flags.l5_tou && !m.flags.l5_men_st && m.items.join() === 'lens', '旧版做到一半、透光镜搁在镜座上：从这一关开头做起，镜子还到手里');
  const d = L.migrateL5({ l5_start: true, l5_finale: true, l5_bi: true, l6_start: true }, ['lens', 'l5_zhaoming', 'qing']);
  ok(d && L.PARTS.every((p) => d.flags[L.fixed(p)]) && d.flags.l6_start && !d.flags.l5_bi && d.items.join() === 'lens,qing', '旧版通了关：全部补齐，后面的关不动');
  ok(L.migrateL5(d.flags, d.items) === null && L.migrateL5({ l5_start: true }, ['lens']) === null, '换过一次就不再换；新开局不动');
  // 只有三道齿的那一版
  const t = (tooth, more = {}) => L.migrateL5({ l5_start: true, l5_lid: true, l5_lens: true, l5_tooth: tooth, ...more }, ['lens']);
  ok([0, 1, 2].map((i) => t(i).flags.l5_tilt).join() === `0,2,${L.TILT_HIT}` && t(1).flags.l5_lid && !('l5_tooth' in t(1).flags) && !('l5_spin' in t(2).flags), '停在旧的第一、二、三道齿：做过的都在，影子分别在房梁、盖沿、圆盘，鸟还歪着，接着转');
  ok(t(2, { l5_bloom: true }).flags.l5_spin === 0 && t(2, { l5_bloom: true }).flags.l5_tilt === L.TILT_HIT, '旧版花影已经对上过的：算转正了');
  ok(L.migrateL5(t(1).flags, t(1).items) === null, '换过一次就不再换');
  ok(L.readSpin(725) === 5 && L.readSpin(-190) === 170 && L.readSpin('x') === L.SPIN_0, '歪着多少度，坏值回到开头');
  const teeth = [0.3, 0.268, 0.235, 0.2, 0.165, 0.099, 0.035, 0];
  let [far, back] = [0, 0];
  for (let a = -0.05; a < 0.35; a += 0.001) {
    far = Math.max(far, Math.abs(L.stick(teeth, a) - a));
    if (L.stick(teeth, a + 0.001) < L.stick(teeth, a) - 1e-9) back++;
  }
  ok(far < 0.02 && back === 0 && teeth.every((t, i) => Math.abs(L.stick(teeth, t) - t) < 1e-9 && L.toothAt(teeth, t) === i), `镜架的齿：拖到哪儿都跟手（离手最多 ${(far * 57.3).toFixed(1)} 度），拖出两头也不飞`);
  ok(L.readBead([0.5, 0.5], false).join() === '0,2' && L.readBead([3, 2.4], false).join() === '3,2.4' && L.readBead('x', false).join() === '0,2', '坏的存值回到开局');
  ok(L.readStep(9, 5) === 0 && L.readStep(3, 5) === 3 && L.readTurnOf('a') === 0 && L.readTurnOf(-0.4) === -0.4 && L.readTurnOf(-7) === 0, '格数、转角也验（圆玉反着转也存得住）');
}
