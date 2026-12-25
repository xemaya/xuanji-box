// 第六关纯逻辑自检。仓库没有测试框架，直接跑：node docs/levels/L6/logic.check.mjs（npm test 也会跑）
const L = await import('../../../src/game/level6/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// ---- 一、钟、管、星的对应
{
  ok(L.BELL_FRONT.join() === '0,2,4,6,8,10', '六口钟正面，从大到小：第 1、3、5、7、9、11 高的管');
  const birds = [0, 1, 2, 3, 4, 5].map(L.bellSide);
  ok(birds.join() === '3,5,7,9,11,1' && new Set([...L.BELL_FRONT, ...birds]).size === 12, `六只小鸟：第 ${birds.map((b) => b + 1).join('、')} 高的管；十二声各占一根`);
  ok(L.QING_LU === 7 && L.bellSide(2) === 7, '玉磬那根管是从高往矮数第八根，第三口钟的小鸟也敲得响它（金钉埋在那里，小鸟是线索）');
  ok(L.TUBE_H.every((h, i) => !i || h < L.TUBE_H[i - 1]), '十二根管一根比一根矮');
  // 一声带起两管：钟自己那根，和星上的下一根
  const seq = L.BELL_FRONT.flatMap((lu) => [lu, L.STAR[(L.STAR.indexOf(lu) + 1) % 12]]);
  ok(seq.join() === L.STAR.join(), `六口钟从大到小各一下、一声带起两管，正好走完：${seq.map((x) => x + 1).join(' → ')}`);
  ok(L.STROKES.length === 11 && L.STROKES.every(([a, b]) => (b - a + 12) % 12 === 7) && !L.STROKES.some(([a, b]) => a === L.STAR[11] || b === L.STAR[0]), '十一笔，每笔跨得一样大；从最后一根回到头一根的那一笔没有');
}

// ---- 二、金钉、拨杆、曲子
{
  ok(L.TUNE.every(([b, r]) => b >= 0 && b < L.BEATS && r >= 0 && r < L.ROWS), `一圈 ${L.BEATS} 拍，${L.TUNE.length} 颗钉`);
  ok(new Set(L.TUNE.map((n) => n[1])).size === L.ROWS && L.TUNE.filter((n) => n[1] === L.JADE).length === 1, '七口都用上，玉磬那一行只有一颗钉');
  const last = L.TUNE.filter(([b]) => b >= L.STAR_BEAT);
  ok(last.map((n) => n[1]).join() === '0,1,2,3,4,5', '后半句：六口钟从大到小各一下');
  ok(L.PINS.every((p) => near(L.pinOff(p, L.beatAngle(p.beat)), 0)), '每颗钉都在自己那一拍碰到自己的杆');
  const rest = Math.min(...L.PINS.map((p) => Math.abs(L.pinOff(p, 0))));
  ok(rest > L.LIFT_W + L.SCRAPE, `开局、结局停的那个角度，没有一颗钉顶着杆（最近的还差 ${rest.toFixed(1)}°）`);
  let tight = 360;
  for (const a of L.PINS) for (const b of L.PINS) if (a !== b && a.row === b.row) tight = Math.min(tight, Math.abs(((a.at - b.at + 540) % 360) - 180));
  ok(tight > 2 * L.LIFT_W, `同一行的钉最近隔 ${tight.toFixed(1)}°，一颗放下了才轮到下一颗`);
  const door = Math.min(...L.PINS.map((p) => Math.abs(((p.at - L.DOOR_AT + 540) % 360) - 180)));
  ok(door > L.DOOR_HALF + 3, `小门那一块没有钉（最近的离门心 ${door.toFixed(1)}°，门半宽 ${L.DOOR_HALF}°）`);
  ok(!L.atFront(L.DOOR_AT, 0) && Math.abs(L.facing(L.DOOR_AT, 0)) > 100, '开局小门背着人');
  ok(L.atFront(L.HOLE.at, 0) && L.atFront(L.HOLE.at, L.SCRAPE), '开局方眼朝着人');
}

// ---- 三、理绳
{
  const seen = new Map([[L.HOOKS_START.join(), 0]]);
  for (const [k, d] of seen) {
    const h = k.split(',').map(Number);
    for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
      const t = L.swapHooks(h, a, b);
      if (t && !seen.has(t.join())) seen.set(t.join(), d + 1);
    }
  }
  ok(seen.get(L.HOOKS_DONE.join()) === 3, `够得着 ${seen.size} 种挂法，最少对调 ${seen.get(L.HOOKS_DONE.join())} 次`);
  let bad = 0;
  let most = 0;
  for (const k of seen.keys()) {
    let h = k.split(',').map(Number);
    const p = L.hooksPath(h);
    most = Math.max(most, p.length);
    for (const m of p) h = L.swapHooks(h, m.from, m.to) ?? h;
    if (!L.straight(h)) bad++;
  }
  ok(!bad, `从哪种挂法都理得顺，最多再对调 ${most} 次`);
  const r = L.freeRange(L.HOOKS_START);
  ok(r.lo < -10 && r.hi > 10 && !L.atFront(L.DOOR_AT, r.lo) && !L.atFront(L.DOOR_AT, r.hi), `绳没理：鼓身只在 ${r.lo.toFixed(0)}° … ${r.hi.toFixed(0)}° 之间推得动，顶住的是第 ${r.loRow + 1}、${r.hiRow + 1} 根杆；小门转不到前面`);
  ok(L.crossed(L.HOOKS_START).includes(r.hiRow) && L.crossed(L.HOOKS_START).includes(r.loRow), '顶住的那根杆上，挂的正是错绳');
  let stuck = 0;
  for (const k of seen.keys()) {
    const h = k.split(',').map(Number);
    const q = L.freeRange(h);
    if (L.straight(h) !== (q.hi === Infinity)) stuck++;
    for (const p of L.PINS) for (const t of [q.lo, q.hi]) if (Number.isFinite(t) && h[p.row] !== p.row && Math.abs(L.pinOff(p, t)) < 2) stuck++;
  }
  ok(!stuck, '绳直了的才放行，错的一定顶住');
}

// ---- 四、整关走一遍（play.mjs）
{
  const { explore, done, has, now, keyOf } = await import('./play.mjs');
  const all = explore();
  const ends = [...all.values()].filter((n) => done(n.s)).sort((a, b) => a.path.length - b.path.length);
  ok(ends.length > 0, `整关 ${all.size} 个状态，走得到结局；最短 ${ends[0]?.path.length} 下：${ends[0]?.path.join('、')}`);
  const back = new Map([...all.keys()].map((k) => [k, []]));
  for (const [k, n] of all) for (const t of n.next) back.get(t).push(k);
  const good = new Set(ends.map((n) => keyOf(n.s)));
  for (const k of good) for (const p of back.get(k)) good.add(p);
  ok(good.size === all.size, `没有死局（${all.size - good.size}）`);
  let bare = 0;
  const thin = [];
  for (const n of all.values()) {
    if (done(n.s)) continue;
    const h = has(n.s);
    const tasks = L.openTasks(h, now(n.s));
    if (!tasks.length) bare++;
    // 三条线（哑钟到叶轮、兽头到金钉、理绳）里还有两条没做完，就至少有两处能动手
    const lines = [!h(L.fixed('ye6')), !h(L.fixed('ding6')), !L.straight(n.s.hooks)].filter(Boolean).length;
    if (lines >= 2 && tasks.length < 2) thin.push(n.path.join('、'));
    // 三条线都做完、槌还没装：还能一边拨钟一边找门
  }
  ok(!bare, `每一步都有提示（缺 ${bare}）`);
  ok(!thin.length, `三条线汇合以前，任何时候至少两处能动手${thin.length ? `，不够的：${thin.slice(0, 4).join(' ｜ ')}` : ''}`);
  const s0 = L.openTasks((k) => k === 'l6_start', { hooks: L.HOOKS_START, turn: 0, rang: 0, stand: 0 });
  ok(s0.map((t) => t.id).join() === 'cloth,horns,cords', `开局三处能动手：${s0.map((t) => t.id).join('、')}`);
}

// ---- 五、炉子和存档
{
  ok(L.blurAt(L.FOCUS) === 0 && L.blurAt(0) === 1 && L.blurAt(0.3) > L.blurAt(0.5) && L.blurAt(1) > L.blurAt(0.7), '小铜架往前推，光斑一路缩成一点，推过了又散开');
  {
    // 小铜架从头推到尾、再拉回来，每一处的字都和画面上那片光一样大
    const seen = [];
    const size = {};
    for (let i = 0; i <= 1000; i++) {
      const v = i / 1000;
      const st = L.focusStep(v);
      if (seen.at(-1) !== st) seen.push(st);
      (size[st] ??= []).push(L.spotAt(v));
    }
    const lo = (k) => Math.min(...size[k]);
    const hi = (k) => Math.max(...size[k]);
    ok(seen.join() === L.FOCUS_STEPS.join() && seen.every((k) => L.FOCUS_SAY[k]), `小铜架推一趟，说法依次是：${seen.map((k) => L.FOCUS_SAY[k].split(/[，。]/)[0]).join(' ｜ ')}`);
    ok(hi('dot') < lo('near') + 1e-9 && hi('near') <= lo('mid') && hi('mid') <= lo('far') && hi('dot') < lo('past') + 1e-9 && hi('past') <= lo('over'), '说得越小，画面上的光斑就越小，前后两头都是');
    ok(hi('near') < 0.2 && hi('past') < 0.2 && lo('far') > 0.38 && lo('mid') > hi('near') && lo('over') > hi('past'), `「一个亮点」最大 ${hi('near').toFixed(2)}，「一大片」最小 ${lo('far').toFixed(2)}`);
    ok(['near', 'dot'].every((k) => /点/.test(L.FOCUS_SAY[k])) && !['far', 'mid', 'over'].some((k) => /亮点|白点/.test(L.FOCUS_SAY[k])) && /散开/.test(L.FOCUS_SAY.over), '光还是一片的时候，字里不说「点」；只有推过了头才说「又散开」');
    ok(size.near.every((w) => w < L.spotAt(L.FOCUS - L.SMOKE_TOL)), '说「冒烟」的地方，火绒真在冒烟');
  }
  const m = L.migrateL6({ l6_start: true, l6_shu: true, l6_tune: { phase: 'star' }, l6_qing_got: true, l5_finale: true }, ['lens', 'qing']);
  ok(m && m.flags.l6_start && m.flags.l5_finale && !('l6_shu' in m.flags) && !('l6_tune' in m.flags) && m.items.join() === 'lens', '旧版做到一半：从这一关开头做起，镜子还在');
  const d = L.migrateL6({ l6_start: true, l6_sheng: true, l6_finale: true, l7_start: true }, ['lens', 'xin']);
  ok(d && L.PARTS.every((p) => d.flags[L.fixed(p)]) && d.flags.l7_start && !d.flags.l6_sheng && d.items.join() === 'lens,xin', '旧版通了关：全部补齐，后面的关不动');
  ok(L.migrateL6(d.flags, d.items) === null && L.migrateL6({ l6_start: true }, []) === null, '换过一次就不再换；新开局不动');
  ok(L.readHooks([6, 5, 4, 3, 2, 1, 0]).join() === L.HOOKS_START.join() && L.readHooks([0, 1, 3, 5, 4, 2, 6]).join() === '0,1,3,5,4,2,6' && L.readHooks('x').join() === L.HOOKS_START.join(), '坏的绳序回到开局');
  ok(L.readTurn(90, false, L.HOOKS_DONE) === 0 && L.readTurn(90, true, L.HOOKS_START) < 40 && L.readTurn(90, true, L.HOOKS_DONE) === 90 && L.readTurn(NaN, true, L.HOOKS_DONE) === 0, '鼓身的角度读回来，过不了的地方过不去');
}
