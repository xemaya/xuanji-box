// 第六关纯逻辑自检（G2）。仓库没有测试框架，直接跑：node docs/levels/L6/logic.check.mjs
// G1 关口评审条件 1：诚实条件 4、林钟两处都算、提示第三档真能解、读档可见性——这几项必须在这里。
const L = await import('../../../src/game/level6/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const play = (lock, lus) => {
  const evs = [];
  for (const lu of lus) {
    const r = L.hear(lock, lu);
    lock = r.lock;
    evs.push(r.ev);
  }
  return { lock, evs };
};
const name = (arr) => arr.map((t) => L.LU1[t]).join('');

// ---- 律数（三分损益）
const near = (a, b) => Math.abs(a - b) < 1e-3;
ok(near(L.LUSHU[0], 81) && near(L.LUSHU[7], 54) && near(L.LUSHU[2], 72) && near(L.LUSHU[9], 48) && near(L.LUSHU[4], 64), '黄81 林54 太72 南48 姑64');
ok(near(L.LUSHU[11], 42.667) && near(L.LUSHU[6], 56.889) && near(L.LUSHU[1], 75.852) && near(L.LUSHU[5], 59.932), '应 蕤 大 仲 照《吕氏春秋》（蕤宾重上生）');
ok(L.LUSHU.every((v, i) => i === 0 || v < L.LUSHU[i - 1]), '律数随音高单调变小（律越高管越短）');
ok(L.XIANGSHENG.length === 12 && new Set(L.XIANGSHENG).size === 12 && L.XIANGSHENG[11] === 5, '隔八相生走遍十二律，至仲吕而极');
// 「隔八」的两种误读都会绕回黄钟（提示第二档「最后停在仲吕了吗」能用来自检）
const walk = (k) => { const s = [0]; for (let x = k % 12; x !== 0; x = (x + k) % 12) s.push(x); return s; };
ok(walk(8).length === 3 && walk(9).length === 4 && walk(7).length === 12, '走八格、走九格三四步绕回黄钟；只有走七格（连本律数第八）走遍十二律');

// ---- 钟磬
ok(name(L.BELL_FRONT) === '黄太姑蕤夷无', '正鼓六律');
ok(name([0, 1, 2, 3, 4, 5].map(L.bellSide)) === '夹仲林南应大', '侧鼓六吕（末一口是清大吕）');
ok(new Set(L.SRCS.filter((s) => s !== 'qing').map(L.toneOf)).size === 12, '六钟十二声，十二律全备');
ok(L.toneOf('qing') === 7, '磬是林钟');

// ---- 律数句
ok(name(L.SHU_TARGET) === '姑林南林太黄', '律数句 = 姑 林 南 林 太 黄');
ok(L.SHU_TARGET.every((t) => t >= 0), '谱上每个数都是一个律数');
ok(!L.SHU_TARGET.includes(-1) && [7, 9].every((t) => !L.BELL_FRONT.includes(t)), '林、南不在任何一口钟的正鼓上（只在侧鼓）');
{
  // 「数大钟大」：数按大小一一对上正鼓（81 72 64 54 48 → 第一到第五口），错
  const bySize = { 81: 0, 72: 2, 64: 4, 54: 6, 48: 8 };
  ok(name(L.SHU_NUMS.map((n) => bySize[n])) === '姑蕤夷蕤太黄' && L.SHU_NUMS.map((n) => bySize[n]).join() !== L.SHU_TARGET.join(), '「数大钟大」得 姑蕤夷蕤太黄，错');
  // 「等步长」：五个数从大到小，在圈上每次走同样几格，k = 1…11 一个都不中
  const desc = [81, 72, 64, 54, 48].map(L.luOfShu);
  let hit = 0;
  for (let k = 1; k < 12; k++) if ([0, 1, 2, 3, 4].every((j) => desc[j] === (j * k) % 12)) hit++;
  ok(hit === 0, '「每次走同样几格」k = 1…11 一个都不中');
}

// ---- 五声句
const ws = L.wushengLu(L.QING_LU);
ok(ws.宫 === 7 && ws.徵 === 2 && ws.商 === 9 && ws.羽 === 4 && ws.角 === 11, '以林钟为宫：徵太 商南 羽姑 角应');
ok(name(L.SHENG_TARGET) === '林太姑应南林', '五声句 = 林 太 姑 应 南 林');
ok(name(L.SHENG_SCORE.map((n) => L.wushengLu(0)[n])) === '黄林南姑太黄', '以黄钟为宫是另一句（宫会跟着磬动）');

// ---- 声锁：开局、整句判、诚实条件 4
ok(L.LOCK_START.phase === 'shu' && L.LOCK_START.slots.length === 0, '开局：听律数句，槽空着');
{
  const r = play(L.LOCK_START, L.SHU_SOLUTION.map(L.toneOf));
  ok(r.evs.join() === 'fill,fill,fill,fill,fill,right' && r.lock.phase === 'sheng' && r.lock.slots.length === 0, '提示第三档的律数句真能开盖（奏法 ' + L.SHU_SOLUTION.join(' ') + '）');
}
{
  // 诚实条件 4：奏对五声、错第六声，和奏错五声、错第六声——每一步的事件一样，判完以后状态完全一样
  const good5 = [...L.SHU_TARGET.slice(0, 5), 1]; // 第六声该是黄（0），奏成大吕（1）
  const bad5 = [3, 3, 3, 3, 3, 1];
  const a = play(L.LOCK_START, good5);
  const b = play(L.LOCK_START, bad5);
  ok(a.evs.join() === b.evs.join() && a.evs[5] === 'wrong', '对五错一和错五错一：每一声的回话一样，第六声都是「错」');
  ok(JSON.stringify(a.lock) === JSON.stringify(b.lock), '判完以后状态完全一样');
  // 判之前：除了槽里的律，状态里没有别的东西
  let x = L.LOCK_START, y = L.LOCK_START;
  let same = true;
  for (let i = 0; i < 5; i++) {
    x = L.hear(x, good5[i]).lock;
    y = L.hear(y, bad5[i]).lock;
    const strip = (l) => JSON.stringify({ ...l, slots: l.slots.length });
    if (strip(x) !== strip(y) || Object.keys(x).join() !== 'phase,slots') same = false;
  }
  ok(same, '判之前：两边只差槽里显示的律名，没有「对了几声」之类的状态');
  // 对五声里任何一声错，结果都一样
  const evs = new Set();
  for (let i = 0; i < 6; i++) {
    const s = [...L.SHU_TARGET];
    s[i] = (s[i] + 1) % 12;
    const r = play(L.LOCK_START, s);
    evs.add(r.evs.join() + JSON.stringify(r.lock));
  }
  ok(evs.size === 1, '错在第几声，回话都一样（不说错在哪一声）');
}
{
  // 整句唯一：随机一千句，只有目标那一句开
  let opened = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let n = 0; n < 1000; n++) {
    const s = Array.from({ length: 6 }, () => Math.floor(rnd() * 12));
    if (play(L.LOCK_START, s).lock.phase !== 'shu') opened++;
  }
  ok(opened === 0, '乱敲一千句不开');
  ok(play(L.LOCK_START, [...L.SHU_TARGET].reverse()).lock.phase === 'shu', '倒着奏不开');
}
{
  // 吹散：清槽，不判，不换句
  const half = play(L.LOCK_START, [4, 7, 9]).lock;
  const b = L.blow(half);
  ok(b.phase === 'shu' && b.slots.length === 0, '点铜盖吹散：槽空、不判');
  ok(play(b, L.SHU_TARGET).lock.phase === 'sheng', '吹散以后从头奏，照样开');
  // 先乱敲三声再奏整句：满六先判一次（错），再奏一句开——不用复位
  const r = play(L.LOCK_START, [1, 1, 1, 1, 1, 1, ...L.SHU_TARGET]);
  ok(r.lock.phase === 'sheng', '错一句以后接着奏对，照样开');
}
{
  // 五声句：林钟敲在钟侧和磬上都算（金声玉振不进判定）
  const s0 = { phase: 'sheng', slots: [] };
  const variants = [
    L.SHENG_SOLUTION,
    ['qing', 'z1', 'z2', 'c4', 'c3', 'qing'],
    ['c2', 'z1', 'z2', 'c4', 'c3', 'c2'],
    ['qing', 'z1', 'z2', 'c4', 'c3', 'c2'],
  ];
  ok(variants.every((v) => play(s0, v.map(L.toneOf)).lock.phase === 'done'), '五声句：首尾两个林，钟侧、磬上任意搭配都算');
  ok(play(s0, L.SHENG_SOLUTION.map(L.toneOf)).evs[5] === 'right', '提示第三档的五声句真能解');
  ok(play(s0, L.SHU_TARGET).lock.phase === 'sheng', '第二句的时候再奏律数句不算');
  ok(play(L.LOCK_START, L.SHENG_TARGET).lock.phase === 'shu', '第一句的时候奏五声句不算');
  const done = play(s0, L.SHENG_TARGET).lock;
  ok(play(done, [0, 0, 0, 0, 0, 0]).lock.phase === 'done', '结局以后不再判');
}

// ---- 读档、提示
const F = new Set();
const has = (f) => F.has(f);
const sc = () => L.sceneFromFlags(has);
const steps = [
  [L.L6_FLAG.start, (s) => s.slipOnTable && !s.lidOpen && !s.qingInWell && !s.qingHung && !s.qingInHand && !s.huangzhongUp && s.phase === 'shu' && s.listening, '开局：谱牍在几上、盖合着、看不见磬和黄钟管，锁在听律数句'],
  [L.L6_FLAG.slip, (s) => !s.slipOnTable && !s.qingInWell, '拿了谱牍：几上空了，磬还看不见'],
  [L.L6_FLAG.side, (s) => !s.qingInWell && s.phase === 'shu', '敲过侧鼓：不改场景'],
  [L.L6_FLAG.shu, (s) => s.lidOpen && s.qingInWell && !s.listening && s.phase === 'sheng', '律数句对了：盖开、磬卧在案心，锁不听'],
  [L.L6_FLAG.qingGot, (s) => !s.lidOpen && !s.qingInWell && s.qingInHand && !s.listening, '拿了磬：未挂好前试钟不占槽'],
  [L.L6_FLAG.qing, (s) => s.qingHung && !s.qingInHand && s.listening, '挂好磬才开始记五声句'],
  [L.L6_FLAG.back, (s) => s.qingHung && !s.huangzhongUp, '翻过谱牍：不改场景'],
  [L.L6_FLAG.sheng, (s) => s.huangzhongUp && !s.listening && s.phase === 'done' && s.qingHung, '五声句对了：黄钟管立起，锁不听，磬还挂着'],
  [L.L6_FLAG.finale, (s) => s.slipOnTable && s.huangzhongUp && !s.qingInHand, '结局后：谱牍放回几上，物品栏里没有磬'],
];
let last = '';
for (const [f, test, msg] of steps) {
  F.add(f);
  ok(test(sc()), '读档 · ' + msg);
  const h = L.hintsL6(has);
  if (f !== L.L6_FLAG.sheng && f !== L.L6_FLAG.finale && f !== L.L6_FLAG.side) {
    ok(h.length > 0 && h.join() !== last, '提示随进度换：' + (h[0] ?? '').slice(0, 16));
    last = h.join();
  }
}
ok(L.hintsL6(has).length === 0, '结局无提示');
{
  // 提示第三档就是那一套奏法（字面对得上）
  F.clear();
  F.add(L.L6_FLAG.start).add(L.L6_FLAG.slip);
  const h = L.hintsL6(has);
  ok(h[2] === L.SHU_HINT3 && h[2].startsWith('姑 林 南 林 太 黄') && h[2].includes('刻「蕤」的钟侧面'), '律数句提示第三档：' + h[2]);
  // 诚实条件 7：提示前两档只报律名，不报律数（八十一是案沿原文，可以）
  const nums = ['七十二', '六十四', '五十四', '四十八', '72', '64', '54', '48'];
  ok(h.slice(0, 2).every((t) => nums.every((n) => !t.includes(n))), '律数句提示前两档不报律数');
  ok(!h[1].includes('小鸟') || !F.has(L.L6_FLAG.side), '没敲过侧鼓才提小鸟');
  for (const f of [L.L6_FLAG.shu, L.L6_FLAG.qingGot, L.L6_FLAG.qing, L.L6_FLAG.back]) F.add(f);
  const g = L.hintsL6(has);
  ok(g[2] === L.SHENG_HINT3 && g[2].startsWith('林 太 姑 应 南 林') && g[2].endsWith('磬。'), '五声句提示第三档：' + g[2]);
  ok(g.slice(0, 2).every((t) => !/林钟|太簇|姑洗|应钟|南吕/.test(t)), '五声句提示前两档不报各声是哪一律');
}
