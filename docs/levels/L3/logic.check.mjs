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

// ---- 一、水闸
{
  ok(!L.clashes(L.BARS_START).length && !L.gateOpen(L.BARS_START), '开局四根都在 0 档，没有顶住的，闸关着');
  const steps = (s) => [0, 1, 2, 3].flatMap((i) => [1, -1].map((d) => [`${i}${d}`, L.slideBar(s, i, d).to]));
  const all = bfs(L.BARS_START, steps, () => false);
  ok(all.n === 32, `够得着 ${all.n} 种摆法`);
  const path = L.gatePath(L.BARS_START);
  ok(path.length === 5, `最少 ${path.length} 下：${path.map(L.slideText).join(' → ')}`);
  let dead = 0;
  for (const k of [L.BARS_START.join()]) if (!L.gatePath(k.split(',').map(Number)).length) dead++;
  ok(dead === 0, '没有死局');
  // 先去抬闸杆：抬一档就顶住，还把下横别住了
  const up = L.slideBar(L.BARS_START, 3, 1).to;
  ok(up && L.slideBar(up, 3, 1).hit?.join() === '0,1', '闸杆抬一档，再抬被上面那根横杆顶住');
  ok(L.barRange(L.BARS_START, 1).hi === 2 && L.barRange(up, 1).hi < 2, '这时下面那根横杆也推不到底了，得先把闸杆放回去');
  ok(L.jams(L.BARS_START).length === 1 && L.jams(up).some((c) => c.join() === '0,1'), '透光镜照得出顶住的交叉处');
  ok(L.gateOpen(L.BARS_DONE) && !L.clashes(L.BARS_DONE).length, '解开以后的摆法站得住');
}

// ---- 二、三壶
{
  const next = (s) => [...L.POT_PAIRS.map(([a, b]) => [`${L.POT_NAME[a]}接${L.POT_NAME[b]}`, L.siphon(s, a, b)]), ['放', L.drainStar(s)]];
  const r = bfs(L.POT_START, next, L.potsSolved);
  ok(r.best?.length === 5, `最少 ${r.best?.length} 下：${r.best?.join(' → ')}`);
  // 「往上流」绕不开：不许水进更高的壶，就到不了
  const down = (s) => next(s).filter(([, t]) => t && !(t[0] > s[0]));
  ok(bfs(L.POT_START, down, L.potsSolved).best === null, '只往下倒到不了：一定要有一次往上流');
  ok(L.siphonBlock([0, 5, 0], 0, 1) === null, '日空、月满：会流（往上），不报原因');
  ok(L.siphonBlock([1, 4, 0], 0, 1)?.why === 'level' && L.siphonBlock([1, 4, 0], 0, 1).gap === 0, '日一月四：两边一样高，不动');
  ok(L.siphonBlock([0, 2, 2], 0, 2)?.why === 'empty', '日壶空、星壶低：源壶空');
  ok(L.siphonBlock([3, 5, 4], 1, 2)?.why === 'full', '星壶满：目标满');
  let same = true;
  for (let a = 0; a <= 6; a++)
    for (let b = 0; b <= 5; b++)
      for (let c = 0; c <= 4; c++)
        for (const [i, j] of L.POT_PAIRS) if ((L.siphon([a, b, c], i, j) === null) !== (L.siphonBlock([a, b, c], i, j) !== null)) same = false;
  ok(same, 'siphonBlock 和 siphon 处处一致');
}

// ---- 三、对时
{
  // 只按、不动链子，永远对不齐
  let hit = false;
  for (const hung of [0, 1]) {
    let s = [L.SYNC_START[0], L.SYNC_START[1], hung];
    for (let i = 0; i < 36 * 12; i++) {
      s = L.releaseOne(s);
      if (s[0] === 0 && s[1] === 0) hit = true;
    }
  }
  ok(!hit, '链子一直挂着或一直摘着，都对不齐');
  ok(L.syncPlan(L.SYNC_START).length === 5, '照看得见的记号走五下：' + L.syncPlan(L.SYNC_START).join(' → '));
  // 一下 = 按住一次（走几格都行）或扳一下立杆
  const holds = (s) => {
    const out = [['扳立杆', L.toggleLadder(s)]];
    for (let i = 1, t = s; i <= 36; i++) out.push([`按${i}格`, (t = L.releaseOne(t))]);
    return out;
  };
  const r = bfs(L.SYNC_START, holds, L.syncSolved);
  ok(r.best.length === 3, `数得准的人可以更省，${r.best.length} 下：${r.best.join(' → ')}`);
  ok(L.wheelScene(L.SYNC_START) === 9 && L.wheelScene(L.SYNC_DONE) === 0, '画轮开局停在日落，对好是满月当头');
}

// ---- 四、提示：三处各三档，跟着眼下的状态说；没有要查书的词
{
  const F = new Set();
  const has = (f) => F.has(f);
  let last = '';
  for (const f of [L.L3_FLAG.gate, L.L3_FLAG.pots, L.L3_FLAG.sync, L.L3_FLAG.finale]) {
    const h = L.hintsL3(has);
    ok(h.length === 3 && h.join() !== last, '提示随进度换：' + h[0].slice(0, 18));
    ok(!/[卦爻辰巳]|天衡|枢轮|渴乌|天池|机轮/.test(h.join()), '……说的是白话');
    last = h.join();
    F.add(f);
  }
  ok(L.hintsL3(has).length === 0, '结局无提示');
}

// ---- 五、旧存档
{
  const m = (flags, items = ['lens']) => L.migrateL3(flags, items);
  ok(m({ l3_start: true }) === null && m({}) === null, '刚进第三关、没到第三关的旧档不用动');
  const a = m({ l3_start: true, l3_gua: true, l3_gua_at: [7, 3], got_guapai: true, got_chaoben: true }, ['lens', 'chaoben', 'guapai']);
  ok(a.flags.l3_gate && !a.flags.l3_water && !('l3_gua' in a.flags) && a.items.join() === 'lens', '停在开闸以后的旧档：闸算开了，卦牌、钞本去掉');
  const b = m({ l3_start: true, l3_gua: true, l3_pots: true, l3_pots_at: [0, 3, 2], l3_sync: true, l3_date: true });
  ok(b.flags.l3_gate && b.flags.l3_water && b.flags.l3_match && !b.flags.l3_finale, '三处都解了、只差牌的旧档：直接去抽竹签');
  const c = m({ l3_start: true, l3_finale: true, l3_gua: true, l4_start: true, l4_ren: true });
  ok(c.flags.l3_match && c.flags.l4_ren && m(c.flags, c.items) === null, '通了关的旧档：三处补齐，后面的关不动；再读一遍不再改');
  ok(L.readBars([0, 9, 0, 0], false).join() === L.BARS_START.join() && L.readBars(undefined, true).join() === L.BARS_DONE.join(), '坏的闸杆存值回到开局 / 解开的样子');
  ok(L.readPots([3, 4, 2], false).join() === L.POT_START.join() && L.readPots(null, true)[2] === L.POT_MARK, '坏的水量存值同上');
  ok(L.readSync('x', false).join() === L.SYNC_START.join() && L.syncSolved(L.readSync(null, true)), '坏的轮位存值同上');
}
