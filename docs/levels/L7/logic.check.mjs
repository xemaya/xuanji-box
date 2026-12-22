// 第七关纯逻辑自检（G2）。仓库没有测试框架，直接跑：node docs/levels/L7/logic.check.mjs
// 必查：答案唯一、开局不是答案、第三档提示真能解、诚实条件在读档后也成立。编号对 DESIGN.md「诚实条件」。
import { analyze } from '../../../tools/solver/mech.mjs';
import { MECHS } from '../../../tools/solver/mechs.mjs';
const L = await import('../../../src/game/level7/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const ALL = [];
for (let h = 0; h < 3; h++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let f = 0; f < 3; f++) for (let k = 0; k <= L.SEGS; k++) ALL.push([h, a, b, f, k]);
const store = (o) => [(k) => !!o[k], (k, d) => o[k] ?? d];

// ---- 领其颅：答案
const m = MECHS.liu7;
ok(m.start.join() === L.POSE_START.join() && m.moves(m.start).length === L.moves(L.POSE_START).length, '求解器模型从 logic.ts 取开局和走法');
const a = analyze(m);
ok(a.goals === 1 && a.shortest === 1, `目标态 1 个、最短解只有 1 条（${a.goals}、${a.shortest}）`);
ok(a.minMoves === 9 && L.SOLUTION.join(' ') === '压 息 抬 息 压 压 息 抬 抬', `最少 9 下：${L.SOLUTION.join(' ')}`);
ok(L.SOLUTION[0] !== '息', '开局不白送：唯一解的第一手不是开局就吸气（G1 设计评审）');
ok(a.dead === 0, '没有死局：任何姿态都还做得对');
ok(a.fiddle <= 0.05, `乱拨精算 ${(a.fiddle * 100).toFixed(1)}% ≤ 5%（主 session 不加翘板的条件）`);
ok(!L.sung(L.POSE_START) && L.lit(L.POSE_START).join() === 'true,false,false,false', '开局不是答案（示范做完：头那片亮着，左臂、右臂、扇不亮）');

// ---- 醒来的示范（G5 冷玩三轮前）：只教动词，不白送
{
  const after = L.DEMO.reduce((p, mv) => L.step(p, mv), L.POSE_ASLEEP);
  ok(after.join() === L.POSE_START.join() && L.POSE_ASLEEP[4] === 0, '示范从合会时的姿态（气只在头里）起，扳一下、吸一口，做完正好是开局');
  ok(L.DEMO.join() === '抬,息', '示范是一只展脚扳一下、一口气');
  const from = (start) => analyze({ ...m, start: [...start] });
  const a0 = from(L.POSE_ASLEEP);
  const mid = L.step(L.POSE_ASLEEP, L.DEMO[0]);
  const aMid = from(mid);
  ok(a.minMoves > a0.minMoves, `示范不白送：示范前离答案 ${a0.minMoves} 下，示范完 ${a.minMoves} 下（往远处摆）`);
  ok(aMid.minMoves === a.minMoves && L.nextMove(mid) !== '息', `示范那一口气不在解里：扳完那一刻最短解第一手是「${L.nextMove(mid)}」，吸完离答案还是 ${a.minMoves} 下`);
  ok(a.fiddle <= aMid.fiddle + 1e-9, `示范以后乱拨没变易：${(a.fiddle * 100).toFixed(2)}% ≤ 示范的那口气以前 ${(aMid.fiddle * 100).toFixed(2)}%`);
}
{
  let p = L.POSE_START;
  for (const mv of L.SOLUTION) p = L.step(p, mv);
  ok(L.sung(p), '照 SOLUTION 做完四片全亮');
}

// ---- 第三档提示
{
  let bad = 0, worst = 0;
  for (const s of ALL) {
    let p = s, c = 0;
    while (!L.sung(p) && c < 40) { p = L.step(p, L.nextMove(p)); c++; }
    if (!L.sung(p)) bad++;
    worst = Math.max(worst, c);
  }
  ok(bad === 0, `第三档从 ${ALL.length} 个姿态跟着走全部做对（最多 ${worst} 手）`);
  const [has, get] = store({ l7_hehui: true, l7_pose: [...L.POSE_START] });
  const h = L.hintsL7(has, get);
  ok(h.length === 3 && h[2] === L.moveText(L.SOLUTION[0]), '顉颐时提示三档，第三档是从当前姿态算的下一手');
  ok(/头的样子传给左臂.*左臂刚才的样子传给右臂.*右臂刚才的样子传给扇子/.test(h[1]) && h[1].includes('最先'), '第二档讲一口气怎么传、讲倒着排');
  ok(/帽翅/.test(h[0]) && /护心镜/.test(h[0]) && !h[0].includes('三口气'), '第一档说清能动的是哪两样；气没通时不说「三口气就都换过一遍」');
  const [has2, get2] = store({ l7_hehui: true, l7_pose: [0, 2, 2, 2, 3] });
  ok(L.hintsL7(has2, get2)[0].includes('三口气'), '气通了第一档加一句「三口气就都换过一遍」');
  ok(L.hintsL7(...store({ l7_hehui: true, l7_liu: true, l7_wu: true, l7_xin: true })).length === 0, '取了心以后没有提示');
  ok(L.hintsL7(...store({})).length > 0 && L.hintsL7(...store({ l7_hehui: true, l7_liu: true })).some((t) => t.includes('托')), '合会前、等捧手时都有提示（捧手是托）');
}

// ---- 字：白话。合会、提示里不靠五行、《列子》、机关行话（座沿的铭文不算，不当线索）
{
  const says = [...Object.values(L.ORGAN_SAY), ...['抬', '压', '息'].map(L.moveText)];
  for (const o of [{}, { l7_hehui: true, l7_pose: [...L.POSE_START] }, { l7_hehui: true, l7_pose: [0, 2, 2, 2, 3] }, { l7_hehui: true, l7_liu: true }, { l7_hehui: true, l7_liu: true, l7_wu: true }]) says.push(...L.hintsL7(...store(o)));
  const odd = says.filter((t) => /顉|颐|捧其手|废其心|目能视|口能言|足能步|四肢能举|气能行|平脱|展脚|幞头|领颅|小展脚|一息/.test(t));
  ok(odd.length === 0, `字幕、提示都是白话${odd.length ? '：' + odd[0] : ''}`);
  ok(L.hintsL7(...store({})).some((t) => t.includes('形状一样')), '合会的提示说的是看形状');
}

// ---- 扇子差在哪一头：和漆屏上的扇比
{
  const fan = (f) => L.fanOff([0, 0, 2, f, 3]);
  ok(fan(0).includes('还没张够') && fan(1) === '' && fan(2).includes('张过头'), '扇子说得出是张过头还是没张够；对上了不说');
}

// ---- 诚实条件 1：每一息只动气走到的那几节，取上家吸气前的样子；气只增不减
{
  let bad1 = 0, bad2 = 0;
  for (const s of ALL) {
    const n = L.breath(s);
    const k = L.reach(s);
    for (let j = 1; j < 4; j++) if (n[j] !== (j <= k ? s[j - 1] : s[j])) bad1++;
    if (n[0] !== s[0] || n[4] < s[4] || n[4] !== Math.min(L.SEGS, s[4] + 1)) bad2++;
  }
  ok(bad1 === 0, '一息：气到的每一节同时取上家吸气前的样子，没到的不动');
  ok(bad2 === 0, '一息不动头；气每息多走一节、三节以后不再退');
  const n1 = L.breath(L.tilt(L.POSE_ASLEEP, '抬'));
  ok(n1[1] === 2 && n1[2] === 0 && n1[3] === 0 && n1[4] === 1, '醒来示范的那口气只走到左臂（头歪向右 → 左臂一下举起来），右臂、扇不动');
  const n2 = L.breath(L.tilt(n1, '压'));
  ok(n2[1] === 1 && n2[2] === 2 && n2[3] === 0, '第二口气走到右臂：右臂取左臂刚才的「举」（不是现在的「平」），扇还不动');
}

// ---- 诚实条件 2：每段银线只看自己那一处
{
  let bad = 0;
  for (const s of ALL) for (let i = 0; i < 4; i++) {
    const t = s.slice(); t[i] = (t[i] + 1) % 3;
    const l0 = L.lit(s), l1 = L.lit(t);
    for (let j = 0; j < 4; j++) if (j !== i && l0[j] !== l1[j]) bad++;
  }
  ok(bad === 0, '四片银各看各的部位');
}

// ---- 诚实条件 3：扳头只动头
{
  let bad = 0, bump = 0;
  for (const s of ALL) for (const mv of ['抬', '压']) {
    const n = L.tilt(s, mv);
    if (!n) { bump++; continue; }
    for (let j = 1; j < 5; j++) if (n[j] !== s[j]) bad++;
    if (Math.abs(n[0] - s[0]) !== 1) bad++;
  }
  ok(bad === 0, '扳头只动头一格，别处不动');
  ok(bump === ALL.length / 3 * 2, '歪到头再扳不动（返回 null，场景里展脚一顶回弹）');
}

// ---- 合会（诚实条件 6）
{
  ok(L.joined(0).every((x) => !x) && L.joined(L.ALL_ORGANS).every(Boolean), '没装脏器金线全断，五件齐了三节全接');
  ok(L.joined(L.organBit('肝')).join() === 'true,false,false', '肝只接头到左臂那一节');
  let wrong = 0;
  for (const o of L.ORGANS) for (const s of L.ORGANS) if (o !== s && L.place(0, o, s) !== null) wrong++;
  ok(wrong === 0, '放错槽放不进');
  ok(L.place(L.organBit('肝'), '肝', '肝') === null, '同一件放不进两次');
  // 任意次序都能放满
  const perms = (arr) => (arr.length <= 1 ? [arr] : arr.flatMap((x, i) => perms([...arr.slice(0, i), ...arr.slice(i + 1)]).map((p) => [x, ...p])));
  ok(perms([...L.ORGANS]).every((ord) => ord.reduce((mask, o) => L.place(mask, o, o), 0) === L.ALL_ORGANS), '五件 120 种次序都能装满');
}

// ---- 读档
{
  const sc0 = L.sceneFromFlags(...store({}));
  ok(sc0.chestOpen && !sc0.facingWindow && !sc0.leading && sc0.heartIn && sc0.organs === 0, '新开局：胸扇敞着、五脏在盘里');
  const sc1 = L.sceneFromFlags(...store({ l7_organs: L.organBit('肝') | L.organBit('肺') }));
  ok(sc1.organs === 0b01001 && sc1.joined.join() === 'true,false,false' && sc1.chestOpen, '装了两件存档：两件在胸里、只接上一节');
  const sc2 = L.sceneFromFlags(...store({ l7_hehui: true, l7_organs: 3, l7_pose: [0, 2, 1, 0, 2] }));
  ok(sc2.organs === L.ALL_ORGANS && !sc2.chestOpen && sc2.facingWindow && sc2.leading && sc2.pose.join() === '0,2,1,0,2', '合会以后读档：胸扇合上、朝西窗、姿态和气照存档');
  // 冷玩 2026-12-12 B1：姿态摆到只差头（头正、左臂垂、右臂举、扇半开，气全通）时读档——
  // 读回来的就是这个姿态：银片亮后三片、还能领颅、再抬一格就唱（场景那一头的自检是开发版的 __l7.checkLoad()：铜人身上摆的角度和它一致）
  {
    const mid = [1, 0, 2, 1, L.SEGS];
    const sc = L.sceneFromFlags(...store({ l7_hehui: true, l7_organs: L.ALL_ORGANS, l7_pose: mid }));
    ok(sc.pose.join() === mid.join() && sc.leading && sc.facingWindow && !sc.singing, '只差头时读档：姿态照存档，一格不丢，还在领颅');
    ok(L.lit(sc.pose).join() === 'false,true,true,true' && !L.sung(sc.pose), '只差头时读档：银片亮左臂、右臂、扇三片，头那片不亮，还没唱');
    ok(L.nextMove(sc.pose) === '抬' && L.sung(L.step(sc.pose, '抬')), '只差头时读档：再抬一格就唱（读档不白送也不倒退）');
    let bad = 0;
    for (const s of ALL) if (L.sceneFromFlags(...store({ l7_hehui: true, l7_pose: s })).pose.join() !== s.join()) bad++;
    ok(bad === 0, `合会以后 ${ALL.length} 个姿态存了读回来都是原样`);
  }
  const bads = [null, 'x', [1, 0, 0], [3, 0, 0, 0, 0], [1, 0, 0, 0, 4], [1.5, 0, 0, 0, 0], [-1, 0, 0, 0, 0]];
  ok(bads.every((v) => L.sceneFromFlags(...store({ l7_hehui: true, l7_pose: v })).pose.join() === L.POSE_START.join()), '存坏了的姿态回开局');
  const sc3 = L.sceneFromFlags(...store({ l7_hehui: true, l7_liu: true, l7_pose: [0, 0, 0, 0, 0] }));
  ok(L.sung(sc3.pose) && !sc3.leading && sc3.singing && sc3.handWaiting, '歌了以后读档：姿态定在舞姿上、在唱、右手等捧（不看存的姿态）');
  const sc4 = L.sceneFromFlags(...store({ l7_hehui: true, l7_liu: true, l7_wu: true }));
  ok(sc4.chestOpen && sc4.heartIn && !sc4.handWaiting, '舞罢读档：胸扇开着、心在');
  const sc5 = L.sceneFromFlags(...store({ l7_hehui: true, l7_liu: true, l7_wu: true, l7_xin: true, l7_finale: true }));
  ok(!sc5.chestOpen && !sc5.heartIn && !sc5.singing && sc5.dormant, '结局以后读档：胸扇合上、心取走、不唱、休眠');
}
