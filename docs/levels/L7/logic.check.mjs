// 第七关纯逻辑自检。仓库没有测试框架，直接跑：node docs/levels/L7/logic.check.mjs（npm test 也会跑）
const L = await import('../../../src/game/level7/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};

// ---- 一、六片甲
{
  let up = 0;
  const log = [];
  while (up < L.JIA_N) {
    const can = Array.from({ length: L.JIA_N }, (_, i) => i).filter((i) => L.liftJia(up, i) === 'ok');
    if (can.length !== 1) break;
    log.push(can[0] + 1);
    up = L.nextJia(up);
  }
  ok(up === L.JIA_N && log.length === 4, `六片甲每次只有最上面那片掀得动，${log.length} 下全开：第 ${log.join('、')} 片，后两下各带一片`);
  ok(L.liftJia(0, 3).by === 2 && L.liftJia(2, 1) === 'done', '被压着的那片，跳起来的是紧压着它的那片；掀开过的不再管');
}

// ---- 二、护心镜两圈
{
  const seen = new Map([[L.JING_START.join(), []]]);
  let best = null;
  for (const [k, path] of seen) {
    const j = k.split(',').map(Number);
    if (L.jingDone(j)) {
      best ??= path;
      continue;
    }
    for (const r of [0, 1])
      for (let d = 1; d < L.JING_N; d++) {
        const t = L.turnJing(j, r, d).join();
        if (!seen.has(t)) seen.set(t, [...path, `${r ? '里' : '外'}${d}`]);
      }
  }
  ok(seen.size === L.JING_N ** 2, `两圈 ${seen.size} 种摆法都转得到`);
  ok(best?.length === 2, `最少 ${best?.length} 下接成一条龙：${best?.join(' → ')}`);
  const a = L.jingOff(L.JING_START[0]);
  const t = L.turnJing(L.JING_START, 0, a);
  ok(t[0] === 0 && t[1] !== 0 && L.jingDone(L.turnJing(t, 1, L.jingOff(t[1]))), `先对外圈（${a} 格）再对里圈（${L.jingOff(t[1])} 格）就成；里圈对准了再转外圈，又带歪了`);
  ok(Math.abs(a) >= 3 && Math.abs(L.jingOff(t[1])) >= 3, '两圈都歪得一眼看得出');
}

// ---- 三、舞
{
  const n = L.DANCE.map((b) => L.lit(b.pose).filter(Boolean).length);
  ok(n.at(-1) === 4 && n.slice(0, -1).every((k) => k < 4), `舞 ${L.DANCE.length} 拍，影子合上几处：${n.join('、')}，最后一拍整幅合住`);
  const d = L.DANCE.at(-2).pose.map((v, i) => v !== L.POSE_TARGET[i]);
  ok(L.DANCE.at(-2).pose === L.POSE_WAIT && d.join() === 'false,false,true,false', '它自己停在倒数第二拍，离描线只差拿扇的那条胳膊');
  ok(L.DANCE.slice(0, -1).every((b) => b.pose[2] < 2), '舞里拿扇的胳膊一次也没举过平，末了那一臂才要人来托');
  ok(!L.juDone(0) && !L.juDone(0.8) && L.juDone(0.9) && L.juDone(1.1) && !L.juDone(L.JU_MAX), '最后一臂：差一成多也算对上；垂着不算，举过头不算');
  ok(L.lit(L.POSE_REST).filter(Boolean).length < 4, '站着不动的样子合不上');
}

// ---- 四、整关走一遍（play.mjs）
{
  const { explore, done, has, now, keyOf } = await import('./play.mjs');
  const all = explore();
  const ends = [...all.values()].filter((n) => done(n.s));
  const best = ends.sort((a, b) => a.path.length - b.path.length)[0];
  ok(ends.length > 0, `整关 ${all.size} 个状态，走得到结局；最短 ${best.path.length} 下：${best.path.join('、')}`);
  // 倒着找：每个状态都还走得到结局
  const back = new Map([...all.keys()].map((k) => [k, []]));
  for (const [k, n] of all) for (const t of n.next) back.get(t).push(k);
  const good = new Set(ends.map((n) => keyOf(n.s)));
  for (const k of good) for (const p of back.get(k)) good.add(p);
  ok(good.size === all.size, `没有死局（${all.size - good.size}）`);
  // 三条线：脚下的扇、背后到心、帽子里的肝。还有两条没做完，就至少两处能动手
  let bare = 0;
  let mute = 0;
  const thin = [];
  let first = 99;
  for (const n of all.values()) {
    if (done(n.s)) continue;
    const h = has(n.s);
    const tasks = L.openTasks(h, now(n.s));
    if (!tasks.length) bare++;
    if (tasks.some((t) => t.hint.some((x) => !x || x.length > 90))) mute++;
    if (!n.path.length) first = tasks.length;
    const lines = ['shan7', 'xin7', 'gan7'].filter((p) => !h(L.fixed(p)));
    if (tasks.length < 2 && lines.length > 1) thin.push(n);
  }
  ok(first === 3, `开局 ${first} 处能动手`);
  ok(!bare && !mute, `每一步都有三档提示，都不超过九十个字（缺 ${bare}，太长 ${mute}）`);
  // 只有一种例外：扇已经在手，背板敲过、让腰带勒着，后腰还一直没动
  const odd = thin.filter((n) => !(has(n.s)(L.fixed('shan7')) && has(n.s)(L.L7_FLAG.feng) && !has(n.s)(L.got('chi7'))));
  ok(!odd.length, `还有两条线没做完的时候，至少两处能动手；例外 ${thin.length} 个状态，都是「背板敲过、只差后腰那根铜条」${odd.length ? `，别的不够：${odd.slice(0, 3).map((n) => n.path.join('、')).join(' ｜ ')}` : ''}`);
}

// ---- 五、存档
{
  const none = () => false;
  const m = L.migrateL7({ l7_start: true, l7_hehui: true, l7_wu: true, l7_pose: [1, 0, 0, 0, 0], l7_organs: 31 }, ['lens']);
  ok(m && m.flags.l7_start && !m.flags.l7_hehui && !m.flags.l7_wu && !('l7_pose' in m.flags) && m.items.join() === 'lens', '旧版做到一半：从这一关开头做起，镜子还在');
  const d = L.migrateL7({ l7_start: true, l7_hehui: true, l7_liu: true, l7_wu: true, l7_xin: true, l7_finale: true, l8_start: true }, ['lens', 'muxin']);
  ok(d && L.PARTS.every((p) => d.flags[L.fixed(p)]) && d.flags.l8_start && !d.flags.l7_liu && d.items.join() === 'lens,muxin', '旧版通了关：全部补齐，木心和后面的关不动');
  ok(L.migrateL7(d.flags, d.items) === null && L.migrateL7({ l7_start: true }, []) === null, '换过一次就不再换；新开局不动');
  ok(L.readJing([0, 0], none).join() === L.JING_START.join() && L.readJing([99, 0], none).join() === L.JING_START.join() && L.readJing([3, 3], none).join() === '3,3', '坏的存值回到开局');
  const full = (k) => k !== L.L7_FLAG.wu;
  ok(L.readJu(0.55, full) === 0.55 && L.readJu(0.95, full) === 0 && L.readJu('x', full) === 0 && L.readJu(0.3, () => true) === 1, '最后一臂举到一半，读回来还在那儿；坏值回到垂着；舞过的就是对上');
  ok(L.homeL7(none) === 'hall7' && L.homeL7(full) === 'wu7' && L.homeL7(() => true) === 'kou7', '装齐了没摆完的，读回来停在屏前');
  ok(L.readJia(9, none) === 0 && L.readJia(4, none) === 4 && L.readJia(0, (k) => k === L.got('pi7')) === L.JIA_N && [0, 1, 2, 3, 4, 5, 6].map((v) => L.readJia(v, none)).join() === '0,1,2,4,4,6,6', '甲片的存值也验一遍，上一版存的 3、5 片归到成对的那一格');
}
