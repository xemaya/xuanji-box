// 第三关纯逻辑自检。仓库没有测试框架，直接跑：node docs/levels/L3/logic.check.mjs（npm test 也会跑）
const L = await import('../../../src/game/level3/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
/** 从 start 起宽搜：next(s) 给 [名字, 下一个] */
const bfs = (start, next, goal) => {
  const from = new Map([[start.join(), []]]);
  let best = null;
  for (const [k, path] of from) {
    const s = k.split(',').map(Number);
    if (goal(s)) {
      best ??= path;
      continue;
    }
    for (const [name, t] of next(s)) if (t && !from.has(t.join())) from.set(t.join(), [...path, name]);
  }
  return { n: from.size, best };
};

// ---- 一、侧门
{
  ok(!L.clashes(L.BARS_START).length && !L.gateOpen(L.BARS_START), '开局四根都在 0 档，没有顶住的，门关着');
  const steps = (s) => [0, 1, 2, 3].flatMap((i) => [1, -1].map((d) => [`${i}${d}`, L.slideBar(s, i, d).to]));
  const all = bfs(L.BARS_START, steps, () => false);
  ok(all.n === 32, `够得着 ${all.n} 种摆法`);
  const path = L.gatePath(L.BARS_START);
  ok(path.length === 5, `最少 ${path.length} 下：${path.map(L.slideText).join(' → ')}`);
  let dead = 0;
  for (const k of [L.BARS_START.join()]) if (!L.gatePath(k.split(',').map(Number)).length) dead++;
  ok(dead === 0, '没有死局');
  // 先去抬金头的闩：抬一档就顶住，还把下横别住了
  const up = L.slideBar(L.BARS_START, 3, 1).to;
  ok(up && L.slideBar(up, 3, 1).hit?.join() === '0,1', '金头的闩抬一档，再抬被上面那根横闩顶住');
  ok(L.barRange(L.BARS_START, 1).hi === 2 && L.barRange(up, 1).hi < 2, '这时下面那根横闩也推不到底了，得先把它放回去');
  ok(L.jams(L.BARS_START).length === 1 && L.jams(up).some((c) => c.join() === '0,1'), '透光镜照得出顶住的交叉处');
  ok(L.gateOpen(L.BARS_DONE) && !L.clashes(L.BARS_DONE).length, '解开以后的摆法站得住');
}

// ---- 二、三只壶
{
  ok(L.siphon(L.POT_START, 1) === null, '开局中壶空着：先搭中壶、低壶，水不动');
  const path = L.pipePath(L.POT_START, -1);
  ok(path.join() === '0,1,0,1', `弯管来回搬 ${path.length} 下，低壶满：${path.join(' → ')}`);
  let s = [...L.POT_START];
  const log = [s.join('/')];
  for (const k of path) log.push((s = L.siphon(s, k)).join('/'));
  ok(L.floatUp(s), `三壶一路：${log.join(' → ')}`);
}

// ---- 三、两只轮子
{
  const t = L.turnBy(L.TURN_START, 5, false);
  ok(t[0] === 6 && t[1] === 0, '链子断着，画轮不跟');
  ok(L.turnBy(L.TURN_START, -3, true).join() === '34,9' && L.holeLow(L.turnBy(L.TURN_START, -3, true)), '链子接上，逆着转三格，窟窿到最底下');
  ok(L.headOff(L.TURN_START) === -18 || L.headOff(L.TURN_START) === 18, '龙头开局在正底下，离顶上半圈');
  ok(!L.headUp(L.TURN_START) && L.headUp(L.turnBy(L.TURN_START, 13, false)) && L.headUp(L.turnBy(L.TURN_START, -13, false)), '两个方向各转十三格就够得着');
}

// ---- 四、整关走一遍（play.mjs）
{
  const { explore, done, has, now, keyOf } = await import('./play.mjs');
  const all = explore();
  const ends = [...all.values()].filter((n) => done(n.s));
  ok(ends.length > 0, `整关 ${all.size} 个状态，走得到结局；最短 ${Math.min(...ends.map((n) => n.path.length))} 下：${ends.sort((a, b) => a.path.length - b.path.length)[0].path.join('、')}`);
  // 倒着找：每个状态都还走得到结局
  const back = new Map([...all.keys()].map((k) => [k, []]));
  for (const [k, n] of all) for (const t of n.next) back.get(t).push(k);
  const good = new Set(ends.map((n) => keyOf(n.s)));
  for (const k of good) for (const p of back.get(k)) good.add(p);
  ok(good.size === all.size, `没有死局（${all.size - good.size}）`);
  // 每个状态都有提示；左右两条线都没做完的时候，至少两处能动手（先把一条做到底，剩下那条是直的，每步都短）
  let bare = 0;
  let thin = [];
  for (const n of all.values()) {
    if (done(n.s)) continue;
    const h = has(n.s);
    const tasks = L.openTasks(h, now(n.s));
    if (!tasks.length) bare++;
    if (tasks.length < 2 && !h(L.fixed('long3')) && !h(L.fixed('kou3'))) thin.push(n.path.join('、'));
  }
  ok(!bare, `每一步都有提示（缺 ${bare}）`);
  ok(!thin.length, `两条线都没做完的时候，至少两处能动手${thin.length ? `，不够的：${thin.slice(0, 4).join(' ｜ ')}` : ''}`);
}

// ---- 五、存档
{
  const flags = { l3_start: true, l3_gate: true, l3_bars: [2, 1, 2, 2], l3_slip: true };
  const m = L.migrateL3(flags, ['lens']);
  ok(m && m.flags.l3_start && m.flags.l3_slip && !m.flags.l3_gate && !m.flags.l3_bars && m.items.join() === 'lens', '旧版做到一半：从这一关开头做起，镜子还在');
  const d = L.migrateL3({ l3_start: true, l3_finale: true, l3_match: true, l4_start: true }, ['lens', 'x']);
  ok(d && L.PARTS.every((p) => d.flags[L.fixed(p)]) && d.flags.l4_start && !d.flags.l3_match, '旧版通了关：全部补齐，后面的关不动');
  ok(L.migrateL3(d.flags, d.items) === null && L.migrateL3({ l3_start: true }, []) === null, '换过一次就不再换；新开局不动');
  ok(L.readTurn([99, 0]).join() === L.TURN_START.join() && L.readPots([0, 0, 1]).join() === L.POT_START.join() && L.readPots([0, 1, 4]).join() === '0,1,4', '坏的存值回到开局');
}
