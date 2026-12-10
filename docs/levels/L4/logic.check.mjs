// 第四关纯逻辑自检（G2）。仓库没有测试框架，直接跑：node docs/levels/L4/logic.check.mjs
const L = await import('../../../src/game/level4/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const key = (s) => s.join(',');
/** BFS：返回到 goal 的最短步数（-1 到不了）和到过的态数 */
const bfs = (f, start, goal, allow = () => true, D = 30) => {
  const seen = new Set([key(start)]);
  let fr = [start];
  for (let d = 0; d <= D && fr.length; d++) {
    const nx = [];
    for (const s of fr) {
      if (goal(s)) return { d, n: seen.size };
      for (const m of L.MOVES) {
        if (!allow(m)) continue;
        const r = L.tryMove(f, s, m);
        if (r.ok && !seen.has(key(r.to))) {
          seen.add(key(r.to));
          nx.push(r.to);
        }
      }
    }
    fr = nx;
  }
  return { d: -1, n: seen.size };
};
const run = (f, s, moves) => {
  for (const m of moves) {
    const r = L.tryMove(f, s, m);
    if (!r.ok) return { s, fail: m, r };
    s = r.to;
  }
  return { s };
};

// ---- 入台
const D = L.L4_DOCK;
ok(!L.dockSolved(L.DOCK_START), '开局不是答案');
const best = bfs(D, L.DOCK_START, L.dockSolved);
ok(best.d === 16, `木人正入台最少 16 步（${best.d}）`);
const sol = run(D, L.DOCK_START, L.DOCK_SOLUTION);
ok(!sol.fail && L.dockSolved(sol.s), '提示第三档的走法真能入台');
ok(L.DOCK_SOLUTION.length === 16, '提示第三档是一条最短解');
ok(bfs(D, L.DOCK_START, L.atDock, (m) => !L.isArc(m)).d === -1, '只用原地折到不了');
const park = bfs(D, L.DOCK_START, L.atDock);
ok(park.d > 0 && park.d < best.d, `只管车位更短（${park.d} 步）`);
{
  // 只管车位的最短走法停进去，木人指北（承口三种反馈要分得开，诚实条件 7）
  const prev = new Map([[key(L.DOCK_START), null]]);
  let fr = [L.DOCK_START], hit = null;
  while (fr.length && !hit) {
    const nx = [];
    for (const s of fr) {
      if (L.atDock(s)) { hit = s; break; }
      for (const m of L.MOVES) {
        const r = L.tryMove(D, s, m);
        if (r.ok && !prev.has(key(r.to))) { prev.set(key(r.to), s); nx.push(r.to); }
      }
    }
    fr = nx;
  }
  ok(hit && L.dockArrival(hit) === 'wall', '只管车位最短：木人指北，引臂顶到台后墙');
}
ok(L.dockArrival([5, 9, 2, 1]) === 'edge' && L.dockArrival([5, 9, 2, 3]) === 'edge' && L.dockArrival([5, 9, 2, 0]) === 'in', '偏一格搭沿、正南落进承口');
// 承重的规则（诚实条件 1、3）
ok(bfs({ ...D, sand: null }, L.DOCK_START, L.atDock, (m) => !L.isArc(m)).d > 0, '去掉沙地规则，只折就进得去（沙地承重）');
ok(bfs({ ...D, y0: -1, H: 13 }, L.DOCK_START, L.dockSolved).d < best.d, '南沿外挪一格，入台变短（外沿承重）');
{
  const r = L.tryMove(D, [4, 4, 0, 0], '右折');
  ok(!r.ok && r.why === 'sand', '沙上垫轫：打滑（车不动），和撞墙分得开');
  const h = L.tryMove(D, L.DOCK_START, '左弧退');
  ok(!h.ok && h.why === 'hit' && (h.rim || h.cell), '撞墙：报出碰到的外沿或格（接触点要亮）');
}
// 稳不稳：外扩 0–0.15 结构不变
for (const pad of [0, 0.15]) {
  const t = (f, s, g, a = () => true) => {
    const seen = new Set([key(s)]);
    let fr = [s];
    for (let d = 0; d <= 30 && fr.length; d++) {
      const nx = [];
      for (const x of fr) {
        if (g(x)) return d;
        for (const m of L.MOVES) {
          if (!a(m)) continue;
          const r = L.tryMove(f, x, m, pad);
          if (r.ok && !seen.has(key(r.to))) { seen.add(key(r.to)); nx.push(r.to); }
        }
      }
      fr = nx;
    }
    return -1;
  };
  ok(t(D, L.DOCK_START, L.dockSolved) === 16 && t(D, L.DOCK_START, L.atDock, (m) => !L.isArc(m)) === -1, `外扩 ${pad}：最少 16 步、只折到不了`);
}

// ---- 车场：出棚、开到台门
const Y = L.L4_YARD;
ok(bfs(Y, L.SHED_START, L.outOfShed, (m) => !L.isArc(m)).d === -1, '棚里只用原地折、直走出不去');
{
  // 棚里到得了的车位、出得去的姿态：只有一弧落在校南处
  const seen = new Set([key(L.SHED_START)]);
  let fr = [L.SHED_START];
  const exits = new Set();
  while (fr.length) {
    const nx = [];
    for (const s of fr) {
      if (L.outOfShed(s)) { exits.add(key(s)); continue; }
      for (const m of L.MOVES) {
        const r = L.tryMove(Y, s, m);
        if (r.ok && !seen.has(key(r.to))) { seen.add(key(r.to)); nx.push(r.to); }
      }
    }
    fr = nx;
  }
  ok(exits.size === 1 && [...exits][0] === '2,-9,1,1', `出棚的姿态只有一个：校南处、车头向东、木人偏一格（${[...exits]}）`);
}
const out = run(Y, L.SHED_START, L.SHED_EXIT);
ok(!out.fail && out.s[0] === L.XIAONAN[0] && out.s[1] === L.XIAONAN[1] && out.s[2] === L.XIAONAN[2], '一弧出棚，落在校南处、车头向东');
ok(Math.abs(out.s[3]) === 1 || out.s[3] === 3, '出棚这一弧，木人多转了一个直角');
ok(L.figureDir(out.s[2], out.s[3]) !== L.WU && !L.pinFits(L.figureDir(out.s[2], out.s[3])), '出棚后木人不指午，辖插不进');
const calibrated = [L.XIAONAN[0], L.XIAONAN[1], L.XIAONAN[2], 0];
ok(L.pinFits(L.figureDir(calibrated[2], 0)), '校到午，辖插得进');
ok([...Array(24).keys()].filter(L.pinFits).length === 1, '辖孔只有一处对得上');
const lu = run(L.L4_YARD_HITCHED, calibrated, L.ROUTE);
ok(!lu.fail && L.plateOpens(lu.s), '照试车记开到台门前的石板，木人正，机括压得下');
ok(!L.plateOpens([...L.PLATE, 1]), '木人偏了（路上弧过），机括压不下');
ok(!L.plateOpens(calibrated), '没开到石板上压不下');
// 进了台场从台门口开局，木人正（诚实条件 5）
ok(L.DOCK_START[3] === 0 && L.DOCK_START[0] === L.PLATE[0], '台门口在机括石板正北，木人正');

// ---- 离合（第二批：绳交叉了，对调过来）
ok(L.CORDS_START === 'X', '开局两根绳交叉');
for (const d of ['L', 'R']) {
  const x = L.turnTest('X', d);
  ok(x.drops === d && x.inner && x.figureTurns && x.binds, `交叉时往${d}试折：里侧那只落、木人跟着车转、绳绞住`);
  const o = L.turnTest('ok', d);
  ok(o.drops !== d && !o.inner && !o.figureTurns && !o.binds, `对调后往${d}试折：外侧那只落、木人不动`);
}
ok(L.swapCords(L.swapCords('X')) === 'X' && L.swapCords('X') === 'ok', '点挂钩：两种状态来回');

// ---- 记里鼓车（第二批：两只小轮按齿距装上）
{
  const opts = [null, 3, 10];
  let beats = 0;
  for (const xia of opts)
    for (const zhong of opts) {
      if (xia !== null && xia === zhong) continue; // 一只轮只能套一处
      const r = L.drumTest({ xia, zhong });
      if (r.beat) beats++;
      const want = xia === 3 && zhong === 10 ? 'ok' : xia === null || zhong === null ? (xia === 10 ? 'slip' : 'empty') : 'slip';
      ok(r.why === want, `鼓车 下平轮轴${xia ?? '空'} 中平轮轴${zhong ?? '空'}：${r.why}`);
    }
  ok(beats === 1, '只有一种装法鼓响');
  let f = L.DRUM_FIT_START;
  let r = L.fitGear(f, 'xia', 10);
  ok(r.off === null && r.fit.xia === 10, '十齿轮套到下平轮轴头');
  r = L.fitGear(r.fit, 'xia', 3);
  ok(r.off === 10 && r.fit.xia === 3, '再套三齿轮：十齿轮取下来回到手里');
  r = L.fitGear(r.fit, 'zhong', 3);
  ok(r.fit.xia === null && r.fit.zhong === 3 && r.off === null, '同一只轮挪到另一个轴头');
}

// ---- 开路的错法（第二批：下撑没开时说清错在哪）
{
  const H = L.L4_YARD_HITCHED;
  const road = (moves) => {
    let s = calibrated, arcs = 0;
    const legs = [0];
    for (const m of moves) {
      const r = L.tryMove(H, s, m);
      if (!r.ok) break;
      s = r.to;
      if (L.isArc(m)) arcs++;
      if (L.isPivot(m)) legs.push(0);
      else legs[legs.length - 1]++;
    }
    return { s, ...L.plateMiss(s, legs, arcs) };
  };
  const has = (o, ...w) => w.every((x) => o.lines.join('').includes(x));
  const two = (o) => o.lines.length <= 2;
  let o = road(L.ROUTE);
  ok(o.onPlate && o.lines.length === 0, '正解：下撑无话（台门开）');
  o = road(['进', '进', '进', '进', '左弧', '进', '进', '进', '进']);
  ok(!o.onPlate && has(o, '左边两格', '悔一步', '酉') && two(o), '该折时弧了：石板在左边两格，木人指酉，悔一步：' + o.lines.join(''));
  o = road(['进', '进', '进', '左弧', '进', '进']);
  ok(!o.onPlate && has(o, '左边一格', '酉') && two(o), '弧得早一步：' + o.lines.join(''));
  o = road(['进', '进', '进', '左折', '进', '进', '进', '进']);
  ok(!o.onPlate && has(o, '右边一格', '三鼓、四鼓') && two(o), '少一鼓：' + o.lines.join(''));
  o = road(['进', '进', '进', '进', '进', '左折', '进', '进', '进', '进']);
  ok(!o.onPlate && has(o, '左边一格', '五鼓、四鼓') && two(o), '多一鼓：' + o.lines.join(''));
  o = road(['进', '进', '进', '进', '左折', '进', '进', '进']);
  ok(!o.onPlate && has(o, '前边一格', '四鼓、三鼓') && two(o), '北行少一鼓：' + o.lines.join(''));
  o = road(['进', '进', '进', '进', '右折']);
  ok(!o.onPlate && has(o, '车头该朝北') && two(o), '折反了：' + o.lines.join(''));
  // 到了石板、木人不对（弧了两次又回到石板）
  const wrong = L.plateMiss([...L.PLATE, 1], [4, 4], 1);
  ok(wrong.onPlate && has(wrong, '对不上门楣的「午」', '弧过一次', '悔一步') && wrong.lines.length === 2, '到了石板木人不对：' + wrong.lines.join(''));
}

// ---- 读档、提示
const F = new Set();
const has = (f) => F.has(f);
ok(L.sceneFromFlags(has).inShed && !L.sceneFromFlags(has).gateOpen && !L.sceneFromFlags(has).pinned, '开局：车在棚里，台门关，木人松着');
let last = '';
for (const f of ['l4_hang', 'l4_chu', 'l4_scroll', 'l4_mirror', 'l4_jiao', 'l4_pin', 'l4_gu', 'l4_gua', 'l4_lu']) {
  const hs = L.hintsL4(has);
  ok(hs.length > 0 && hs.join() !== last, '提示随进度换：' + hs[0].slice(0, 16));
  last = hs.join();
  F.add(f);
}
ok(L.sceneFromFlags(has).gateOpen && L.sceneFromFlags(has).pinned, '台门开以后：门开着，辖插着');
ok(L.hintsL4(has).length === 3, '入台三档提示');
F.add('l4_finale');
ok(L.hintsL4(has).length === 0, '结局无提示');
