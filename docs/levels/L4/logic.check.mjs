// 第四关纯逻辑自检。仓库没有测试框架，直接跑：node docs/levels/L4/logic.check.mjs（npm test 也会跑）
const L = await import('../../../src/game/level4/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// ---- 一、齿轮
{
  const all = [];
  for (const m of [null, 'chi4']) for (const a of [null, 'xiao4', 'da4']) for (const b of [null, 'xiao4', 'da4']) if (!a || a !== b) all.push([a, b, m]);
  const good = all.filter(L.steady);
  ok(all.length === 14 && good.length === 4 && good.every((s) => s[2] && !!s[0] !== !!s[1]), `${all.length} 种装法里 ${good.length} 种对：木人轴上是中号，中间只留一只，大小、先后随便`);
  ok(L.drift(['xiao4', 'da4', null]) === 1 && L.drift(['xiao4', 'da4', 'chi4']) === 2, '开局跟着车转；中号齿轮一装上，中间两只都在，转得加倍');
  // 每种装法：该咬的都咬着，不该碰的没碰上，都在板里
  let bad = [];
  for (const s of all) {
    const lay = L.layout(s);
    const c = [[L.DRIVE_AT, L.DRIVE], ...[0, 1].filter((i) => s[i]).map((i) => [lay.mid[i], L.TEETH[s[i]]]), [L.MAN_AT, 24]];
    for (let i = 1; i < c.length; i++) {
      const gap = Math.hypot(c[i][0][0] - c[i - 1][0][0], c[i][0][1] - c[i - 1][0][1]) - L.pitch(c[i][1]) - L.pitch(c[i - 1][1]);
      if (c.length > 2 && !near(gap, 0, 1e-3)) bad.push(`${s} 第 ${i} 对没咬上 ${gap.toFixed(3)}`);
    }
    for (const [p, n] of c) {
      const r = L.pitch(n);
      if (p[0] - r < L.BOARD.x0 - 0.03 || p[0] + r > L.BOARD.x1 + 0.03 || p[1] - r < L.BOARD.y0 - 0.12 || p[1] + r > L.BOARD.y1 + 0.03) bad.push(`${s} 出了板 ${p.map((v) => v.toFixed(2))}`);
    }
  }
  ok(!bad.length, `齿轮都咬得上、都在架子里${bad.length ? '：' + bad.slice(0, 4).join('；') : ''}`);
}

// ---- 二、鼓车：盘子、胳膊、鼓
{
  const [nb, nf] = L.NOTCHES;
  ok(L.NOTCHES.every((s) => near(L.discAt(s), 0)) && nb > -L.ROLL.back && nf < L.ROLL.fore && nb < L.START_S && nf > L.START_S && Math.abs(L.discAt(L.START_S)) > 2.5, `开局豁口朝外；往后推 ${(L.START_S - nb).toFixed(2)} 格、往前推 ${(nf - L.START_S).toFixed(2)} 格，豁口都转到横木跟前`);
  // 门还关着的时候，车停得到的每一处（旧档里存的任何数都算）× 往两头推到底 × 一步迈多大：都经过豁口，横木都弹得进去
  {
    const w = L.NOTCH / L.DISC_RATE;
    let runs = 0, miss = [];
    for (let raw = -2.2; raw <= 1.2; raw += 0.01) {
      const s0 = L.readNow((k) => ({ l4_gun: raw })[k]).s;
      if (L.passes(s0, -L.ROLL.back) === null || L.passes(s0, L.ROLL.fore) === null || Math.abs(L.discAt(s0)) < L.NOTCH) miss.push(`起点 ${s0.toFixed(2)}`);
      for (const end of [-L.ROLL.back, L.ROLL.fore]) for (const step of [0.002, 0.01, 0.03]) {
        runs++;
        let s = s0, hit = false;
        while (!hit && Math.abs(end - s) > 1e-9) {
          s += Math.sign(end - s) * Math.min(step, Math.abs(end - s));
          hit = Math.abs(L.discAt(s)) < L.NOTCH;
        }
        if (!hit) miss.push(`${s0.toFixed(2)} → ${end}，步子 ${step}`);
      }
    }
    ok(!miss.length && w > 0.03 * 2, `从任一起点往任一头推到底，都会经过豁口（${runs} 趟）${miss.length ? '，漏了：' + miss.slice(0, 3).join('；') : ''}`);
    ok(near(L.boltAt(0), 1) && L.boltAt(L.NOTCH) === 0 && L.boltAt(Math.PI) === 0, '豁口正对着，横木弹到底；离开了又被盘边顶出来');
  }
  ok(near(L.armAt(L.START_S), 1) && near(L.armAt(L.START_S - L.STROKE), 0) && near(L.armAt(L.START_S + L.STROKE), 0) && near(L.armAt(0), 1), '胳膊开局举着，往前往后滚一小段都落下，再滚一段又举起来；停在挂车处也举着');
  ok(L.START_S - L.STROKE > nb + 0.15 && L.START_S + L.STROKE < nf - 0.15, '往哪头推，都是先敲响鼓，再到豁口：两件事不挤在一起');
  const hits = (a, b) => {
    let n = 0;
    for (let i = 1; i <= 400; i++) if (L.strikes(a + ((b - a) * i) / 400) !== L.strikes(a + ((b - a) * (i - 1)) / 400)) n++;
    return n;
  };
  ok(hits(L.START_S, L.ROLL.fore) >= 1 && hits(L.START_S, -L.ROLL.back) >= 1, `从开局往前推到头，鼓响 ${hits(L.START_S, L.ROLL.fore)} 下；往后推到头，响 ${hits(L.START_S, -L.ROLL.back)} 下`);
  ok(!L.handFree({ ...L.NOW0, wedge: 'hand', lift: 1 }) && !L.handFree({ ...L.NOW0, wedge: 'drum', lift: 0.2 }) && L.handFree({ ...L.NOW0, wedge: 'drum', lift: 0.3 }), '木手露出来就拿得到；没有楔，锤停不住，拿不到');
  // 摇锤拽着车往前溜：停在哪儿摇都不会撞上前头那辆，溜完也回得来
  let far = 0, odd = 0;
  for (let t = -3.1; t <= 3.14; t += 0.1) for (let s = -L.ROLL.back; s <= L.foreAt(t) + 1e-9; s += 0.05) {
    if (L.creep(L.SLIP_AT, s, L.foreAt(t)) > L.foreAt(t) + 1e-9) far++;
    if (L.homeAt(s, L.foreAt(t)) > s + 1e-9) odd++;
  }
  ok(!far && !odd, '摇锤溜车，停在哪儿、指南车转到哪儿都不撞');
  // 推到头：后头两只轮子正好顶着场边的石沿；前头顶着沟里那道石坎，锤拽着车走的时候压得过去
  ok(L.overSill(L.ROLL.fore) < 0.02 && L.overSill(L.SILL_AT) > L.SILL.h * 0.8 && L.overSill(-L.ROLL.back) === 0, '手推到前头，轮子正好挨着石坎；压过去的时候车身抬一下');
  ok(L.foreAt(0) === L.ROLL.fore && L.foreAt(-Math.PI / 2) < L.ROLL.fore && L.foreAt(L.HITCH_TURN) >= 0 && L.foreAt(-Math.PI / 2) >= 0, `车辕扫过来时鼓车最多到 ${L.foreAt(-Math.PI / 2).toFixed(2)}，挂车的地方总到得了`);
}

// ---- 三、路
{
  const e = L.routeAt(L.ROUTE_LEN);
  ok(near(e.x, 5, 1e-6) && near(e.y, 9, 1e-6) && near(e.ang, Math.PI, 1e-6), '路的尽头还是窗下 (5, 9)、朝南（第八关的月光照着这儿）');
  const f = L.followAt(0);
  ok(near(f.x, L.PARK.x, 1e-3) && near(f.y, L.PARK.y, 1e-3) && near(f.ang, L.PARK.ang, 1e-3), '挂上的时候鼓车不用动');
  let worst = 0;
  for (let d = 0; d <= L.ROUTE_LEN; d += 0.1) {
    const a = L.followAt(d), h = L.hookAt(L.routeAt(d));
    worst = Math.max(worst, Math.abs(Math.hypot(a.x - h[0], a.y - h[1]) - L.TOW));
  }
  ok(worst < 1e-3, `一路上牵杆都够着挂钩（最多差 ${worst.toFixed(4)} 格）`);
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

  // 每个状态都有提示，照第三档做得动；两条线都没做完的时候，至少两处能动手
  const A = (h) => h(L.fixed('chi4')); // 后门这条线
  const B = (h) => h(L.fixed('shou4')); // 尾箱这条线
  let bare = 0, thin = [], open = 99;
  for (const n of all.values()) {
    if (done(n.s)) continue;
    const h = has(n.s);
    const tasks = L.openTasks(h, now(n.s));
    if (!tasks.length) bare++;
    if (!n.path.length) open = tasks.length;
    if (tasks.length < 2 && !A(h) && !B(h)) thin.push(n.path.join('、'));
  }
  ok(!bare, `每一步都有提示（缺 ${bare}）`);
  ok(open >= 3, `开局 ${open} 处能动手`);
  ok(!thin.length, `两条线都没做完的时候，至少两处能动手${thin.length ? `，不够的：${thin.slice(0, 4).join(' ｜ ')}` : ''}`);

  // 铜珠跳出来就不再回去；木楔任何时候都只有一块、不在鼓车轮前就能拿到手
  let lost = 0, stuck = 0, dup = 0;
  for (const n of all.values()) {
    const h = has(n.s);
    for (const k of n.next) if (h(L.L4_FLAG.zhu) && !has(all.get(k).s)(L.L4_FLAG.zhu)) lost++;
    if (n.s.now.lift > 0 && n.s.now.wedge !== 'drum') stuck++;
    if (n.s.now.wedge === 'drum' && n.s.now.s !== 0) dup++;
  }
  ok(!lost, '铜珠跳出碗就不再回来');
  ok(!stuck && !dup, '锤吊着的时候，轮前一定塞着楔；塞着楔的时候，车一定在挂车处');
  // 吸正了、还没挂：牵杆放得下来，车也还转得开；样样齐了、门箱合上以后，手里不会还捏着齿轮
  const dock = [...all.values()].filter((n) => !done(n.s) && !has(n.s)(L.L4_FLAG.gua) && L.canHitch(has(n.s), now(n.s)));
  ok(dock.length > 0 && dock.every((n) => now(n.s).turn === L.HITCH_TURN && n.next.some((k) => has(all.get(k).s)(L.L4_FLAG.gua)) && n.next.some((k) => !L.canHitch(has(all.get(k).s), now(all.get(k).s)) && !has(all.get(k).s)(L.L4_FLAG.gua))), `吸正以后停在那儿等人（${dock.length} 个状态）：牵杆放得下来，车也转得开`);
  const tied = [...all.values()].filter((n) => has(n.s)(L.L4_FLAG.gua) && !done(n.s));
  const shut = tied.filter((n) => L.sealed(has(n.s), now(n.s))), loose = tied.filter((n) => !L.sealed(has(n.s), now(n.s)));
  ok(shut.length > 0 && shut.every((n) => n.next.length === 1 && has(all.get(n.next[0]).s)(L.L4_FLAG.finale) && L.MIDS.every((g) => now(n.s).mid[g] !== 'hand')), `挂着又样样齐了（${shut.length} 个状态）：只剩抽木楔这一下，手里没有落下的齿轮`);
  ok(loose.length > 0 && loose.every((n) => n.next.some((k) => !has(all.get(k).s)(L.L4_FLAG.gua)) && !n.next.some((k) => done(all.get(k).s)) && now(n.s).s === 0 && now(n.s).turn === L.HITCH_TURN), `挂得早、还缺着东西（${loose.length} 个状态）：牵杆提得起来，这时候抽楔车不会走`);
  // 挂得早的，不用提起牵杆也补得齐：缺的那几件一直够得着
  const stay = new Set(shut.map((n) => keyOf(n.s)));
  for (const k of stay) for (const p of back.get(k)) if (has(all.get(p).s)(L.L4_FLAG.gua)) stay.add(p);
  ok(loose.every((n) => stay.has(keyOf(n.s))), '挂得早的，挂着就能把缺的补齐');
  // 锤在顶上、楔塞着，这时候铜珠还没出来：抽楔就行
  const jam = [...all.values()].filter((n) => n.s.now.lift === 1 && has(n.s)(L.fixed('chui4')) && !has(n.s)(L.L4_FLAG.zhu));
  ok(jam.length > 0 && jam.every((n) => n.next.some((k) => has(all.get(k).s)(L.L4_FLAG.zhu))), `锤在顶上要滚车（${jam.length} 个状态）：抽楔，锤落车滚，鼓照响，铜珠照样跳出来`);
  // 两条线谁先谁后都行：一条做到头再做另一条
  const first = (a, b) => [...all.values()].some((n) => a(has(n.s)) && !b(has(n.s)) && !has(n.s)(b === A ? L.L4_FLAG.men : L.L4_FLAG.wei));
  ok(first(B, A), '尾箱那条线可以一气做到底，后门还没开');
  ok(first(A, B), '后门那条线可以一气做到底，尾箱还关着');
}

// ---- 五、存档
{
  const m = L.migrateL4({ l4_start: true, l4_ren: true, l4_state: { wedge: 'car' }, l3_finale: true }, ['lens', 'chi24', 'muxie']);
  ok(m && m.flags.l4_start && m.flags.l3_finale && !m.flags.l4_ren && !('l4_state' in m.flags) && m.items.join() === 'lens', '旧版做到一半：从这一关开头做起，镜子还在');
  const d = L.migrateL4({ l4_start: true, l4_finale: true, l4_ren: true, l4_tow: true, l4_top: true, l5_start: true }, ['lens']);
  ok(d && L.PARTS.every((p) => d.flags[L.fixed(p)]) && d.flags.l5_start && !('l4_tow' in d.flags), '旧版通了关：全部补齐，后面的关不动');
  ok(L.migrateL4(d.flags, d.items) === null && L.migrateL4({ l4_start: true }, ['lens']) === null, '换过一次就不再换；新开局不动');
  const read = (o) => L.readNow((k) => o[k]);
  ok(read({}).wedge === 'axle' && read({ l4_xie: 'x', l4_lift: 3, l4_turn: 'a', l4_chi: { xiao4: 1, da4: 1 } }).mid.da4 === 1 && read({ l4_chi: { xiao4: 1, da4: 1 } }).mid.xiao4 === 0, '坏的存值回到开局');
  ok(read({}).s === L.START_S && read({ l4_gun: 'x' }).s === L.START_S && read({ l4_wei: true, l4_gun: 99 }).s === L.ROLL.fore && read({ l4_wei: true, l4_gun: -99 }).s === -L.ROLL.back && read({ l4_gun: 99 }).s < L.NOTCHES[1] && read({ l4_gun: -99 }).s > L.NOTCHES[0] && read({ l4_xie: 'drum', l4_gun: -1 }).s === 0 && read({ l4_gua: true, l4_gun: -1 }).s === 0, '鼓车停在哪：没有记录就在开局处，太远的收回来，小门没开就停在两处豁口当中，塞着楔、挂着车就一定在挂车处');
  ok(read({ l4_lunzi: 'x' }).lunzi === 'lean' && read({ l4_lunzi: 'near' }).lunzi === 'near' && read({ l4_kou: 1 }).kou === false && read({ l4_chi: { xiao4: 'box', da4: 0 } }).mid.xiao4 === 'box' && read({ l4_chi: { xiao4: 'hand', da4: 'hand' } }).mid.da4 === 'hand', '右轮、车辖、箱里的齿轮，存下来读得回');
  ok(L.leftOver({ mid: { xiao4: 0, da4: 'hand' } }) === 'da4' && L.leftOver({ mid: { xiao4: 'box', da4: 0 } }) === 'xiao4' && L.leftOver(L.NOW0) === 'xiao4', '用剩的是哪一只，跟着玩家走');
  ok(read({ l4_xie: 'hand', l4_lift: 1 }).lift === 0 && read({ l4_xie: 'drum', l4_lift: 1 }).lift === 1, '没有楔顶着，锤不会停在顶上');
}
