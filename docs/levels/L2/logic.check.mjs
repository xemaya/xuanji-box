// 第二关纯逻辑自检。仓库没有测试框架，直接跑：node docs/levels/L2/logic.check.mjs（npm test 也会跑）
const L = await import('../../../src/game/level2/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const F = L.L2_FLAG;

// ---- 一、螺柱
{
  ok(!L.isLevel(L.SCREW_START), '开局不平');
  ok(L.twistScrew([6, 0, 0, 0], 0, 1) === null && L.twistScrew(L.SCREW_START, 0, -1).join() === '4,2,2,4', '拧到头就停；一根只管自己');
  ok(L.isLevel(L.SCREWS_DONE), '通关以后是平的');
}

// ---- 二、三道环
{
  const s0 = L.RING_START;
  const lock = { mid: true, outer: true };
  ok(L.ringsValid(s0) && L.lightThrough(s0) === 0 && !L.pearlOut(s0) && !L.tongueFree(s0), `开局 ${s0.join('/')}：光一道没过，珠子藏着，铜舌压着`);
  const span = (s, hold) => [-99, 99].map((d) => L.turnCrank(s, d, hold));
  const [a, b] = span(s0, lock);
  ok(a.jam === 'mid' && b.jam === 'mid' && b.to[0] - a.to[0] === L.RING_FREE[0], `银销在：内环只能在 ${a.to[0]}…${b.to[0]} 之间摇，两头都顶住中环`);
  ok(a.to[0] < L.LOW_AT && L.LOW_AT < b.to[0] && Math.abs(s0[0] - L.LOW_AT) >= 4, `珠子在这一段里取得到（第 ${L.LOW_AT} 格，离开局 ${Math.abs(s0[0] - L.LOW_AT)} 格）`);
  const half = { mid: false, outer: true };
  const [c, d] = span(s0, half);
  ok(c.jam === 'outer' && d.jam === 'outer', `银销拔了、龙没松：中环在 ${c.to[1]}…${d.to[1]} 之间，两头都顶住外环`);
  ok(c.to[1] < L.TONGUE_AT && L.TONGUE_AT < d.to[1] && c.to[0] < L.LOW_AT && L.LOW_AT < d.to[0], '这时珠子、铜舌都还够得着');
  // 一格一格摇，和一把摇到底，停的地方一样；锁着的那道一动不动
  let s = s0;
  for (let i = 0; i < 40; i++) s = L.turnCrank(s, 1, half).to;
  ok(s.join() === d.to.join() && s[2] === s0[2], '一格一格摇和一把摇到底是一回事');
  ok(L.turnCrank(s0, 0.4, lock).to.join() === `${s0[0] + 0.4},${s0[1]},${s0[2]}`, '半格也算数，空程里只动内环');
  // 拨齿和空程是同一套数
  for (const k of [0, 1]) {
    const [p, q] = L.stopArc(k);
    const reach = [L.FINGER_AT[k] - L.RING_LO[k] - L.RING_FREE[k] - L.FINGER_HALF, L.FINGER_AT[k] - L.RING_LO[k] + L.FINGER_HALF];
    ok(Math.abs(reach[1] - p) < 1e-9 && Math.abs(reach[0] + L.RING_N - q) < 1e-9 && p > 0.6 && q < 23.4, `第 ${k + 1} 根挡条 ${p}…${q}，拨齿扫不进去，也不盖住缺口`);
  }
  // 三道都松了：哪一种停法都解得开，三笔以内
  let n = 0;
  let bad = 0;
  let worst = 0;
  let strokes = 0;
  for (let i = 0; i < L.RING_N; i++)
    for (let r = 0; r <= L.RING_FREE[0]; r++)
      for (let u = 0; u <= L.RING_FREE[1]; u++) {
        const m = i + L.RING_LO[0] + r;
        const path = L.crankPath([i, m, m + L.RING_LO[1] + u], L.FREE, (t) => L.lightThrough(t) === 3);
        n++;
        if (!path) bad++;
        else {
          worst = Math.max(worst, path.reduce((x, y) => x + Math.abs(y), 0));
          strokes = Math.max(strokes, path.length);
        }
      }
  ok(!bad && strokes <= 3, `${n} 种停法都穿得过去：最多 ${strokes} 笔、${worst} 格（${(worst / 24).toFixed(1)} 圈）`);
  // 反着做：先把内环对好，再去带中环、外环，内环就走开了
  const inner = L.turnCrank(s0, -s0[0]).to;
  ok(L.ringsFacing(inner)[0], '先对内环……');
  for (const g of [1, -1]) {
    let t = inner;
    while (!L.ringsFacing(t)[2] || t.join() === inner.join()) t = L.turnCrank(t, g).to;
    ok(!L.ringsFacing(t)[0], `……再${g > 0 ? '逆' : '顺'}着去带外环，内环的缺口走开了，走不通，但随时能重来`);
  }
}

// ---- 三、整关走一遍（play.mjs）
{
  const { explore, done, has, now, keyOf, pathTo } = await import('./play.mjs');
  const all = explore();
  const ends = [...all].filter(([, n]) => done(n.s)).sort((a, b) => a[1].deep - b[1].deep);
  ok(ends.length > 0, `整关 ${all.size} 个状态，走得到结局；最短的一条：${pathTo(all, ends[0][0]).join('、')}`);
  const back = new Map([...all.keys()].map((k) => [k, []]));
  for (const [k, n] of all) for (const t of n.next) back.get(t).push(k);
  const good = new Set(ends.map(([k]) => k));
  for (const k of good) for (const p of back.get(k)) good.add(p);
  ok(good.size === all.size, `没有死局（${all.size - good.size}）`);
  // 两条线（扶正它 → 曲柄 → 火珠 → 外环；青珠 → 铜钩 → 中环）都没做完的时候，至少两处能动手
  let bare = 0;
  const thin = [];
  for (const [k, n] of all) {
    if (done(n.s)) continue;
    const h = has(n.s);
    const tasks = L.openTasks(h, now(n.s));
    if (!tasks.length) bare++;
    if (tasks.length < 2 && !h(L.fixed('zhu2')) && !h(F.pin)) thin.push(pathTo(all, k).join('、'));
    if (tasks.some((t) => t.hint.some((x) => !x || /undefined|NaN/.test(x)))) bare++;
  }
  ok(!bare, `每一步都有提示（缺 ${bare}）`);
  ok(!thin.length, `两条线都没做完的时候，至少两处能动手${thin.length ? `，不够的：${thin.slice(0, 4).join(' ｜ ')}` : ''}`);
  // 照第三档一路做到底
  let s = all.get([...all.keys()][0]).s;
  ok(L.openTasks(has(s), now(s)).length >= 3, `开局 ${L.openTasks(has(s), now(s)).length} 处能动手`);
  ok(keyOf(s).startsWith('got_xuanji'), '璇玑随第一关带进来');
}

// ---- 四、存档
{
  const half = L.migrateL2({ l2_start: true, got_xuanji: true, got_ewer: true, l2_water: true, l2_level: true, l2_luoshu: true, got_yuheng: true, got_page: true, l2_core: true, l2_screws: [2, 4, 2, 4] }, ['lens', 'yuheng', 'page']);
  ok(half && half.items.join() === 'lens,xuanji' && half.flags.l2_start && !half.flags.l2_level && !half.flags.got_page && !half.flags.l2_screws, '旧版做到一半：从这一关开头做起，璇玑回到手里');
  const late = L.migrateL2({ l2_start: true, l2_finale: true, l2_rings: true, l2_tiles: [4], l3_start: true, got_page: true }, ['lens', 'page', 'guan3']);
  ok(late && L.PARTS.every((p) => late.flags[L.fixed(p)]) && late.flags.l3_start && !late.flags.l2_tiles && late.items.join() === 'lens,guan3', '旧版通了关：全部补齐，后面的关不动，残页清掉');
  const lit = L.migrateL2({ l2_start: true, l2_tube: true, l2_rings: true }, ['lens']);
  ok(lit && lit.flags.l2_finale, '旧版三口对齐以后关掉的，算走完了');
  ok(L.migrateL2(late.flags, late.items) === null && L.migrateL2(half.flags, half.items) === null && L.migrateL2({ l2_start: true, got_xuanji: true }, ['xuanji']) === null && L.migrateL2({ l1_x: true }, ['letter']) === null, '换过一次就不再换；新开局、第一关里不动');
  const h = (...f) => (k) => f.includes(k);
  ok(L.readRings([-7, -8, -16], h()).join() === '-7,-8,-16' && L.readRings([0, 0, 0], h()).join() === L.RING_START.join() && L.readRings([0, 0], h(F.pin)).join() === L.RING_START.join(), '坏的存值回到开局；锁着的环不许挪过');
  ok(L.readRings([5, 5, 0], h(F.pin, L.fixed('zhu2'))).join() === '5,5,0' && L.readRings(null, h(F.finale)).join() === '0,0,0', '松了的照存的摆；通了关三口对着月光');
  ok(L.readScrews([9, 1, 1, 1], false).join() === L.SCREW_START.join() && L.isLevel(L.readScrews([1, 2, 3, 4], true)), '调平了的一定是平的');
}
