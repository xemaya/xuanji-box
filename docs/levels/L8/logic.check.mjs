// 第八关纯逻辑自检（G2）。仓库没有测试框架，直接跑：node docs/levels/L8/logic.check.mjs
// 必查：答案唯一、开局不是答案、第三档提示真能解、诚实条件（几何）成立、读档不坏。编号对 DESIGN.md「诚实条件」。
import { analyze } from '../../../tools/solver/mech.mjs';
import { MECHS } from '../../../tools/solver/mechs.mjs';
import { readFileSync } from 'node:fs';
const L = await import('../../../src/game/level8/logic.ts');
const C = await import('../../../src/game/ctx.ts');
const L5 = await import('../../../src/game/level5/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const f1 = (v) => v.map((x) => x.toFixed(1)).join(', ');
const store = (o) => [(k) => !!o[k], (k, d) => o[k] ?? d];
const POSES = [];
for (let f = 0; f < 8; f++) for (let a = 0; a < 3; a++) POSES.push([f, a]);
const pn = (f, a) => L.L8_FACE[f] + L.L8_ARM[a];

// ---- 抄来的常量对得上源头
ok(Math.abs(L.BOX_TOP[1] - (C.YTOP + C.LID)) < 0.005, `匣顶高 ${L.BOX_TOP[1]} = ctx 的 YTOP + LID`);
// 客星画在 sky.ts 里（第二关终章玉衡指的那颗）；第八关的星图按同一个位置
const drawn = readFileSync(new URL('../../../src/game/sky.ts', import.meta.url), 'utf8').match(/east \* (\d+) \* GU\), (\d+) \* GU/);
ok(L.GUEST8.ru === +drawn[1] && L.GUEST8.quji === +drawn[2], '客星和天上画的是同一处：入角三度、去极百一度');
ok(JSON.stringify(L.L5_SEATS) === JSON.stringify(L5.SEATS), '第五关镜座格点照 level5/logic.ts 的 SEATS');
ok(L5.SUN_SEAT === 0 && JSON.stringify(L5.SUN_FACES) === '[0,1,3]', '承日座是 0 号座，三档北、东、西');
{
  // 游戏里摆镜用第五关导出的 L5_DESK；本文件那份抄的（node 直接跑，不能跨源文件 import）逐座、逐个朝向对上它
  const D = L5.L5_DESK;
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6;
  ok(D.seats.every((s, i) => near(s.mirror, L.l5Seat(i))), '八座镜心（带画面上的南北偏移）和 L5_DESK.seats[i].mirror 一致');
  ok([0, 1, 3].every((f, k) => near(D.seats[0].normal(f), L.sunSeatN(k))), '承日座北、东、西三档的镜面法线和 L5_DESK 一致');
  ok(D.seats.slice(1).every((s) => [0, 1, 2, 3].every((f) => near(s.normal(f), L.STAND_N[f]))), '七只木镜台四个朝向的镜面法线和 L5_DESK 一致');
  ok(JSON.stringify(D.end.faces) === JSON.stringify(L.L5_END_FACES) && [0, 1, 3][L.ZUO_K] === D.end.faces[0] && L.JINGTAI_K % 4 === D.end.faces[L.JINGTAI_SEAT],
    `镜子放上去照第五关结局以后座的朝向：承日座朝${['北', '东', '', '西'][D.end.faces[0]]}、${D.seats[L.JINGTAI_SEAT].name}朝${['东北', '东南', '西南', '西北'][D.end.faces[L.JINGTAI_SEAT]]}`);
  ok(D.end.mirrors.every((m) => m.seat !== 0 && m.seat !== L.JINGTAI_SEAT), `那两只座在第五关结局以后空着（第五关的镜子在${D.end.mirrors.map((m) => D.seats[m.seat].name).join('、')}）`);
  ok(D.edge.w === L.L5.edge.w && D.edge.e === L.L5.edge.e && D.edge.n === L.L5.edge.n && D.edge.s === L.L5.edge.s && near(D.sun, L.L5.sun), '案面四边、正午的日和 L5_DESK 一致');
}

// ---- 机关 ye8：求解器从 logic.ts 取
const m = MECHS.ye8;
ok(m.start.join() === L.L8_ZHAO_START.join() && L.L8_ZHAO_START[1] === 1 && m.moves(m.start).length === L.l8Moves(L.L8_ZHAO_START).length,
  '求解器模型从 logic.ts 取走法；zhao 的模型从心在起算（安心是单独一步，G1 spec 复核 r1 1d）');
const a = analyze(m);
ok(a.goals === 1 && a.shortest === 3, `答案唯一：目标态 ${a.goals} 个（面南、左臂平、镜在左手、心在）；最短 ${a.shortest} 条只是放镜和两次转座的先后不同`);
ok(a.minMoves === 4 && L.l8Path(L.L8_ZHAO_START).join(' ') === '放人 左转 左转 夜' && L.l8Path(L.L8_START).join(' ') === '放人 安心 左转 左转 夜',
  `最少 ${a.minMoves} 下：${L.l8Path(L.L8_ZHAO_START).join(' ')}（游戏开局连安心：${L.l8Path(L.L8_START).join(' ')}）`);
{
  // 左臂不归玩家扳（2026-12-22）：心在、镜在左手里就平伸，别的时候垂着；走法里没有抬、放、取心
  const go = (st, mv) => L.l8Moves(st).find(([l]) => l === mv)?.[1];
  const p1 = go([0, 1, 6, 0, 0], '放人');
  const p2 = go([6, 0, 6, 0, 0], '安心');
  const p3 = go([0, 0, 6, 0, 0], '放人');
  const p4 = go([6, 1, 6, 1, 0], '取镜');
  ok(p1?.join() === '6,1,6,1,0' && p2?.join() === '6,1,6,1,0' && p3?.join() === '6,0,6,0,0' && p4?.join() === '0,1,6,0,0',
    '托镜即平伸：心在时放进左手、镜在左手时安心，左臂自己平伸；心不在不动；取走镜就垂下');
  const names = new Set();
  for (let mm = 0; mm < L.L8_HOLD.length; mm++) for (let x = 0; x < 2; x++) for (let f = 0; f < 8; f++) for (const [l] of L.l8Moves([mm, x, f, L.armOf(mm, x), 0])) names.add(l);
  ok(!['抬', '放', '取心'].some((n) => names.has(n)), `走法只剩 ${names.size} 种：放镜、取镜、安心、左转、右转、放水`);
}
ok(a.dead === 0, '没有死局：镜随时取得回（诚实条件 5）');
ok(a.fiddle <= 0.03, `乱拨精算 ${(a.fiddle * 100).toFixed(1)}% ≤ 3%（轻关：思考步 0，这一条只核机关不至于一拨就中；左臂不用扳以后从 0.5% 到这里）`);
ok(!L.l8Goal(L.L8_START) && L.L8_START[1] === 0 && L.L8_FACE[L.L8_START[2]] === '西', '开局不是答案：心在玩家手里，铜人照第七关结局朝西');

// ---- 月路（DESIGN「月路」那张表）
{
  const want = [[73, 11], [89, 36], [111, 60], [180, 75], [249, 60], [271, 36]];
  const got = want.map((_, i) => L.moonAltAz(L.hourMid(i)));
  ok(got.every((g, i) => Math.abs(g.az - want[i][0]) < 1 && Math.abs(g.alt - want[i][1]) < 1), `月的方位、高度和 DESIGN 的表对得上：${got.map((g, i) => `${L.HOURS[i]} ${g.az.toFixed(0)}/${g.alt.toFixed(0)}`).join('、')}`);
  for (const [h, hour] of Object.entries(L.L8_LIT)) {
    const p = h === '匣' ? L.BOX_TOP : h === '仪' ? L.ARMILLARY : h === '台' ? L.XY_TOP : h === '座' ? L.l5Seat(0) : L.l5Seat(L.JINGTAI_SEAT);
    const lit = [0, 1, 2, 3, 4, 5].filter((i) => L.litAt(i, p)).map((i) => L.HOURS[i]);
    ok(lit.length === 1 && lit[0] === hour, `${h}只在${hour}时亮（模型的 L8_LIT 和摆出来的落点一致）`);
  }
  const stands = L.L5_SEATS.slice(1).map((_, i) => [0, 1, 2, 3, 4, 5].filter((j) => L.litAt(j, L.l5Seat(i + 1))).join());
  ok(stands.every((s) => s === String(L.ZI)), '七只木镜台都只在子时亮');
}

// ---- 一夜（诚实条件 1）
{
  const n = (t) => L.nightAt(t);
  ok(Math.abs(L.NIGHT_SEC - 11) < 1e-9 && L.NIGHT_TOTAL < 12.5, `一夜 ${L.NIGHT_SEC.toFixed(1)} 秒，连回拨 ${L.NIGHT_TOTAL.toFixed(1)} 秒（「转动要短」；2026-12-22 从 17 秒收到 12 秒）`);
  ok(n(0).hour === 0 && n(L.NIGHT_SEC - 0.01).hour === 5 && n(L.NIGHT_SEC + 1e-6).done, '从酉走到寅，走完才算完');
  const hold = [];
  for (let t = 0; t < L.NIGHT_SEC; t += 0.05) if (n(t).hold) hold.push(t);
  ok(Math.abs(hold.length * 0.05 - L.NIGHT.ziHold) < 0.11 && hold.every((t) => n(t).H === 0 && n(t).hour === L.ZI), `子正停 ${(hold.length * 0.05).toFixed(1)} 秒，停的时候正在子时`);
  let mono = true;
  for (let t = 0.05; t < L.NIGHT_SEC; t += 0.05) if (n(t).H < n(t - 0.05).H) mono = false;
  ok(mono, '时角只往前走，不回头（夜里扳不动、拨不回）');
  // 第二夜起（G5 第二次评审，轻关）：酉到亥走快，子正停过就回拨；镜在小样顶台上走到丑末（顶台只在丑时亮）
  const f0 = (t) => L.nightAt(t, { fast: true, endH: 0 });
  const f4 = (t) => L.nightAt(t, { fast: true, endH: 45 });
  const endAt = (f) => {
    let t = 0;
    while (!f(t).done && t < 30) t += 0.01;
    return t;
  };
  const e0 = endAt(f0);
  const e4 = endAt(f4);
  const h0 = [];
  for (let t = 0; t < e0; t += 0.05) if (f0(t).hold) h0.push(t);
  let m0 = true;
  for (let t = 0.05; t < e4; t += 0.05) if (f4(t).H < f4(t - 0.05).H) m0 = false;
  ok(Math.abs(e0 - 5.7) < 0.02 && Math.abs(h0.length * 0.05 - L.NIGHT.ziHold) < 0.11 && h0.every((t) => f0(t).hour === L.ZI) && f0(0.5).hour === 0 && f0(2).hour === 2,
    `没摆对的一夜 ${e0.toFixed(1)} 秒（连回拨 ${(e0 + L.NIGHT.rewind).toFixed(1)} 秒）：酉戌亥一个时辰 ${L.NIGHT.fastHour} 秒，子正照旧停 ${L.NIGHT.ziHold} 秒`);
  ok(m0 && Math.abs(e4 - 7.8) < 0.02 && f4(e4 - 0.05).hour === 4 && L.L8_LIT['台'] === '丑' && Object.entries(L.L8_LIT).every(([h, hr]) => h === '台' || L.HOURS.indexOf(hr) <= L.ZI),
    `镜在小样顶台上走到丑末（${e4.toFixed(1)} 秒）；别的托都在子时以前亮，子正以后不用干等`);
}

// ---- 朝向的字带参照物（G5 冷玩 r4 以后）：不说左右；北对小样、南对南窗、西对西窗（第七关结局它伸手指的那扇）
{
  const ang = (f, p) => {
    const fw = L.faceAxes(f).fwd;
    const dx = p[0] - L.FIG.at[0];
    const dz = p[2] - L.FIG.at[2];
    return (Math.acos((dx * fw[0] + dz * fw[2]) / Math.hypot(dx, dz)) * 180) / Math.PI;
  };
  const north = ang(0, L.XY_TOP);
  ok(L.FACE_MARK.length === 8 && L.FACE_MARK.every((m) => !/[左右]/.test(m)) && L.FACE_MARK[0].includes('水钟') && north < 10 && L.FACE_MARK[4].includes('南窗') && L.FACE_MARK[6].includes('西窗'),
    `八个朝向各带一样参照物、不说左右：面北${L.FACE_MARK[0]}（水钟离正北 ${north.toFixed(0)}°）、面南${L.FACE_MARK[4]}、面西${L.FACE_MARK[6]}`);
}

// ---- 子正停住（G5 冷玩 r3 以后，退路甲）
{
  const all = [];
  for (let m = 0; m < L.L8_HOLD.length; m++) for (let x = 0; x < 2; x++) for (let f = 0; f < 8; f++) all.push([m, x, f, L.armOf(m, x), 0]);
  const pause = all.filter((st) => L.ziPauses(st));
  ok(pause.length > 0 && pause.every((st) => L.L8_HOLD[st[0]] === '人') && all.filter((st) => L.L8_HOLD[st[0]] === '人').every((st) => L.ziPauses(st)),
    '子正只在镜在铜人手里时停住；镜在固定的托上照旧走完（假落点那几夜不变）');
  // 停着的时候只许扳铜人（转座、安心），不许放水：从每一种停住的摆法都扳得到「手在柱里」
  const POSE = new Set(['左转', '右转', '安心']);
  const reach = (st0) => {
    const seen = new Set([st0.join()]);
    const q = [st0];
    while (q.length) {
      const st = q.shift();
      if (st[1] === 1 && L.L8_HOLD[st[0]] === '人' && L.l8InColumn(st[2], st[3])) return true;
      for (const [mv, n] of L.l8Moves(st)) if (POSE.has(mv) && !seen.has(n.join())) (seen.add(n.join()), q.push(n));
    }
    return false;
  };
  ok(pause.every(reach), `停住的 ${pause.length} 种摆法，只扳铜人都摆得到手在柱里（心不在的先安心）；转座固定转向，一路点下去八方都走得到`);
}

// ---- 月柱和铜人（诚实条件 4）
{
  // 开局右手指着子正的落点（G1 设计评审 r1「最好的一处」，写成有意的设计）：面西、臂垂、右臂外展 0.25，扇梢离柱轴不到半臂；右手照旧不收镜子
  const d = L.columnDist(L.R_TIP_START);
  ok(L.L8_FACE[L.L8_START[2]] === '西' && L.L8_START[3] === 0 && L.R_ARM_START === 0.25 && d < L.FIG.armLen / 2 && L.SAY.rightHand.includes('扇'),
    `开局右手扇梢离月柱轴 ${d.toFixed(2)}（月柱擦着它落下）；右手：「${L.SAY.rightHand}」`);
  const inCol = POSES.filter(([f, a]) => L.inColumn(L.handAt(f, a)));
  ok(inCol.length === 1 && inCol[0][0] === L.AIM.f && inCol[0][1] === L.AIM.a, `月柱里只有一只手：${inCol.map(([f, a]) => pn(f, a)).join('、')}`);
  const others = POSES.filter(([f, a]) => !(f === L.AIM.f && a === L.AIM.a)).map(([f, a]) => [pn(f, a), L.columnDist(L.handAt(f, a))]);
  others.sort((x, y) => x[1] - y[1]);
  ok(others[0][1] > 2 * L.COLUMN.r, `别的 23 种姿势，手离月柱中轴最近的是${others[0][0]} ${others[0][1].toFixed(2)}（柱半径 ${L.COLUMN.r}），差得出来`);
  const hits = POSES.filter(([f, a]) => L.zhaoHit(f, a));
  ok(hits.length === 1 && L.l8InColumn(hits[0][0], hits[0][1]), `照到匣上的姿势只有${hits.map(([f, a]) => pn(f, a)).join('、')}：几何和模型的 l8InColumn 一致`);
  const c = L.castHand(L.AIM.f, L.AIM.a);
  const hand = L.handAt(L.AIM.f, L.AIM.a);
  const drop = (Math.atan2(hand[1] - L.BOX_TOP[1], Math.hypot(hand[0], hand[2])) * 180) / Math.PI;
  ok(c.land?.on === '匣' && Math.hypot(c.land.at[0], c.land.at[2]) < 0.05, `照对时光落在天盘正中（左手在 ${f1(hand)}，离匣 ${c.land?.dist.toFixed(1)}，往下斜 ${drop.toFixed(1)}°：掠射，DESIGN 风险 2）`);
  const miss = POSES.filter(([f, a]) => !(f === L.AIM.f && a === L.AIM.a)).map(([f, a]) => [pn(f, a), L.handMissDeg(f, a)]);
  miss.sort((x, y) => x[1] - y[1]);
  ok(miss[0][1] >= 20, `就算别的姿势的手被照到，折出去的光离匣子也差得远：最近的${miss[0][0]}差 ${miss[0][1].toFixed(0)}°`);
  ok(L.faceAxes(4).left[0] > 0.99, '面南时左手在 +X 一侧（这个世界叫西边；DESIGN 照这个写）');
  // 高座（第七关 station7）宽 4.6、中心 x = 24：左手伸出座沿（x > 26.3），柱一直落到地上（y = −9）
  const ground = L.add(hand, L.ZI_LIGHT, (-9 - hand[1]) / L.ZI_LIGHT[1]);
  console.log(`  月柱：从南面高处直落，经过 ${f1(hand)}，擦过高座西沿落到地上（y = −9）在 ${f1(ground)}`);
}

// ---- 假落点（诚实条件 3）：哪个托都照不回匣子
{
  for (const h of ['匣', '仪', '台', '座', '镜台']) {
    const res = [];
    for (let k = 0; k < L.FIXED_KINDS[h]; k++) res.push(L.castFixed(h, k));
    const onBox = res.filter((r) => r.land?.on === '匣');
    const lit = res.filter((r) => r.land);
    const desc = [...new Set(lit.map((r) => `${r.land.on} 离镜 ${r.land.dist.toFixed(1)}`))].join('；');
    ok(onBox.length === 0, `${h}（${L.HOURS[res[0].hour]}时）照不到匣上：${lit.length}/${res.length} 种摆法亮，落在 ${desc || '—'}${res.length - lit.length ? `；${res.length - lit.length} 种打在镜背上不亮` : ''}`);
  }
  for (const [h, k] of [['座', L.ZUO_K], ['镜台', L.JINGTAI_K]]) {
    const r = L.castFixed(h, k);
    console.log(`  游戏里的${h}（照第五关结局的朝向）：${r.land ? `子时映到${r.land.on}，离镜 ${r.land.dist.toFixed(1)}，在 ${f1(r.land.at)}` : '镜背朝月，不亮'}`);
  }
  const self = L.castFixed('匣');
  ok(self.land && self.land.on !== '匣' && self.land.dist > 15, `镜子放在匣上：戌时的光被扔上${self.land?.on}（${f1(self.land?.at ?? [0, 0, 0])}），匣照不了自己`);
  const near = ['座', '镜台'].flatMap((h) => Array.from({ length: L.FIXED_KINDS[h] }, (_, k) => L.castFixed(h, k))).filter((r) => r.land);
  ok(near.every((r) => r.land.dist > 15 || r.land.dist < 5), '第五关那几处不是太远（又大又淡）就是太近（一个小亮点）：读不出星图（诚实条件 3、8）');
}

// ---- 第三档提示：从哪种摆法跟着走都照得对
{
  const all = [];
  for (let mm = 0; mm < L.L8_HOLD.length; mm++) for (let x = 0; x < 2; x++) for (let f = 0; f < 8; f++) all.push([mm, x, f, L.armOf(mm, x), 0]);
  let bad = 0;
  let worst = 0;
  for (const s0 of all) {
    let s = s0;
    let c = 0;
    while (!L.l8Goal(s) && c < 30) {
      const mv = L.nextMove(s);
      const n = L.l8Moves(s).find(([l]) => l === mv);
      if (!n) break;
      s = n[1];
      c++;
    }
    if (!L.l8Goal(s)) bad++;
    worst = Math.max(worst, c);
  }
  ok(bad === 0, `第三档从 ${all.length} 种摆法跟着走全部照对（最多 ${worst} 手）`);
  const [h0, g0] = store({});
  const H0 = L.hintsL8(h0, g0);
  ok(H0.length === 3 && H0[0] === '镜子放在匣上，照得到它自己吗？得有人在别处替它举着。' && H0[1].includes('最亮的那道银光') && H0[1].includes('谁的手伸得到') && H0[1].includes('心还在你手里') && H0[2] === '把镜子放进铜人的左手。',
    '开局三档：匣照不了自己、得有人替它举着（和第二档「谁的手伸得到？」接成一串，G5 冷玩 r3 以后）、下一手');
  const [h1, g1] = store({ l8_xin: true, l8_pose: [1, 6, 0] });
  const H1 = L.hintsL8(h1, g1);
  ok(!H1[1].includes('心还在') && H1[2].startsWith('把镜子从匣顶'), '心安回去以后第二档不再提心；镜在匣上时第三档先叫取下来');
  const [h2, g2] = store({ l8_xin: true, l8_pose: [6, 5, 1] });
  const [h2b, g2b] = store({ l8_xin: true, l8_pose: [6, 1, 1] });
  ok([L.hintsL8(h2, g2)[2], L.hintsL8(h2b, g2b)[2]].every((t) => t.includes('转座') && t.includes('手伸进那道银光里') && !/[东南西北]/.test(t)),
    '转座那一手第三档报终点，说看得见的东西（手伸进银光里），不说方位（2026-12-22）');
  const [h3, g3] = store({ l8_zhao: true });
  ok(L.hintsL8(h3, g3).length === 1, '照过匣以后提示只剩收尾那一下');
  // 冷玩 2026-12-12 #5：第一档照镜子眼下在哪说（镜在小样顶台上时读到「镜子放在匣上」，和眼下对不上）
  const first = (pose) => L.hintsL8(...store({ l8_xin: true, l8_pose: pose }))[0];
  const fixed = ['仪', '台', '座', '镜台'].map((h) => first([L.L8_HOLD.indexOf(h), 6, 0]));
  ok(first([0, 6, 0]) === H0[0] && first([L.L8_HOLD.indexOf('匣'), 6, 0]) === H0[0] &&
    fixed.every((t, i) => t.startsWith(`镜子搁在${L.HOLD_SAY[['仪', '台', '座', '镜台'][i]]}`) && t.includes('回不到匣上') && t.endsWith('得有人在别处替它举着。')),
    `第一档照镜子眼下在哪说：在手里、在匣上照旧；在别的托上先说它搁在哪（「${fixed[1]}」）`);
  const inHand = first([L.L8_HOLD.indexOf('人'), 6, 1]);
  ok(!inHand.includes('得有人') && inHand.includes('月光') && !/[左右]|南|转|臂|子正/.test(inHand) && [H0[0], ...fixed, inHand].every((t) => !/铜人|左手/.test(t)),
    `镜已在铜人手里时第一档不再说「得有人举着」，只说还差月光落到镜上；哪一种第一档都不点铜人、不说朝向：「${inHand}」`);
}

// ---- 白话（2026-12-22）：给人看的话里不出现要懂的词
{
  const texts = [...Object.values(L.SAY), ...Object.values(L.HOLD_SAY), ...L.FACE_MARK, ...L.mapHints];
  for (let mm = 0; mm < L.L8_HOLD.length; mm++) for (let x = 0; x < 2; x++) texts.push(...L.hintsL8(...store({ l8_xin: !!x, l8_pose: [mm, 6, 0] })));
  for (const o of [{ l8_zhao: 1 }, { l8_di: 1 }, { l8_feng: 1 }]) texts.push(...L.hintsL8(...store(o)));
  const bad = texts.filter((t) => /子正|时辰|[酉戌亥丑寅]|去极|入角|角宿|客星|仪象台|小样|黄钟|朱雀|藻井/.test(t));
  ok(bad.length === 0, `${texts.length} 句字幕、提示都是白话：没有时辰、星宿、律名${bad.length ? '；还有：' + bad.join(' / ') : ''}`);
}

// ---- 假落点的那句话（冷玩 2026-12-12 #2）：说得出差在哪一样（光没回到匣上），不说该交给谁
{
  const says = ['匣', '仪', '台'].map((h) => [h, L.fakeSay(h, L.castFixed(h).land.on)]);
  says.push(['座', L.fakeSay('座', L.castFixed('座', L.ZUO_K).land.on)], ['镜台', L.fakeSay('镜台', L.castFixed('镜台', L.JINGTAI_K).land.on)]);
  ok(says.every(([h, t]) => t.startsWith('镜子亮了一下：月光从镜里折出去，落在') && (h === '匣' ? t.includes('照不到匣子自己') : t.includes('没有回到匣上。') && t.endsWith('转不了向。'))),
    `五处假落点各一句，都说光没回到匣上、镜子在这儿转不了向（匣上那句说照不到自己）：${says.map(([h, t]) => `${h}「${t}」`).join(' ')}`);
  ok(says.every(([, t]) => !/铜人|手|举|托|子正|面朝|[左右]/.test(t)), '假落点那句不说该交给谁、该朝哪、哪个时辰');
}

// ---- 读档
{
  const r = (o) => L.restoreL8(...store(o));
  ok(r({}).join() === L.L8_START.join(), '空档 = 开局');
  ok(r({ l8_pose: [9, 1, 1] }).join() === L.L8_START.join() && r({ l8_pose: 'x' }).join() === L.L8_START.join(), '坏档回开局');
  ok(r({ l8_xin: true, l8_pose: [6, 3, 2] }).join() === '6,1,3,1,0' && r({ l8_xin: true, l8_pose: [0, 3, 2] }).join() === '0,1,3,0,0' && r({ l8_pose: [6, 3, 1] }).join() === '6,0,3,0,0',
    '旧存档照样读：托、面向原样；左臂照镜和心重摆（旧档停在「举」也回到平伸或垂下）');
  ok(r({ l8_zhao: true }).join() === `6,1,${L.AIM.f},${L.AIM.a},1`, '照过匣：镜在铜人手里，姿势停在照对的那一下');
  ok(L.savePose([6, 1, 3, 2, 0]).join() === '6,3,2', '存的是 [托, 面向, 左臂]');
}

// ---- 星图（DESIGN「星图」）：拿一片假天验 chartFromDirs
{
  const norm = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  };
  const rot = (v, ax, ang) => {
    const [x, y, z] = ax;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const d = v[0] * x + v[1] * y + v[2] * z;
    const cr = [y * v[2] - z * v[1], z * v[0] - x * v[2], x * v[1] - y * v[0]];
    return v.map((vi, i) => vi * c + cr[i] * s + ax[i] * d * (1 - c));
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const pole = norm([0.31, 0.57, -0.76]);
  const atPolar = (ref, quji) => rot(pole, norm(cross(pole, ref)), quji * L.GU);
  const jiao = atPolar(norm([-0.9, 0.1, 0.2]), 91);
  const kang = atPolar(rot(jiao, pole, 11 * L.GU), 89);
  const east = Math.sign(cross(pole, jiao).reduce((s, v, i) => s + v * (kang[i] - jiao[i]), 0)) || 1;
  // 和 sky.ts 一样放客星：绕真天极往东转 3 古度，再沿过极的大圆挪到去极 101 度
  const guest = atPolar(rot(jiao, pole, east * 3 * L.GU), 101);
  const far = atPolar(rot(jiao, pole, 1.2), 140);
  const ch = L.chartFromDirs({
    pole,
    figures: [
      { name: '角', stars: [jiao, atPolar(rot(jiao, pole, 0.02), 97)], links: [[0, 1]], color: 0xcfe4ff },
      { name: '亢', stars: [kang], links: [], color: 0xa9d4ff },
      { name: '远', stars: [far], links: [], color: 0xa9d4ff },
    ],
    guest,
  });
  const rj = Math.hypot(ch.jiao.x, ch.jiao.z);
  ok(rj > 1.3 && rj < 1.36 && ch.jiao.x < -1.29 && Math.abs(ch.jiao.z) < 1e-6, `角宿距星（去极九十一度）在天盘分度圈上、正对 −X（青龙面）：r = ${rj.toFixed(3)}`);
  const rg = Math.hypot(ch.guest.x, ch.guest.z);
  const ang = (Math.atan2(ch.guest.z, -ch.guest.x) * 180) / Math.PI;
  ok(Math.abs(ch.guest.quji - 101) < 0.01 && Math.abs(ch.guest.ru - 3) < 0.01, `客星换回来是入角 ${ch.guest.ru.toFixed(2)} 度、去极 ${ch.guest.quji.toFixed(2)} 度`);
  ok(Math.abs(rg - L.chartR(101)) < 1e-6 && rg > 1.36, `客星在赤道圈外一点：r = ${rg.toFixed(3)}（分度圈 1.30–1.36）`);
  const k = ch.stars.find((s) => s.name === '亢');
  const kAng = (Math.atan2(k.z, -k.x) * 180) / Math.PI;
  ok(Math.abs(Math.abs(ang) - (3 * 180) / 182.625) < 0.01 && Math.sign(ang) === Math.sign(kAng), `客星离角宿那根分界线 ${Math.abs(ang).toFixed(2)}°（三古度），和亢在同一边`);
  ok(!ch.stars.some((s) => s.name === '远') && ch.links.length === 1, `去极过 ${L.CHART_MAX_QUJI} 度的星不画，连线跟着星走`);
}

// ---- 辨星（2026-12-22 重做）：七个金孔、七颗星，只有一个角度对得上；多出来的那颗离哪个孔都远
{
  const src = readFileSync(new URL('../../../src/game/puzzles/top.ts', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('export const DIPPER:'), src.indexOf('export const DIPPER_LINES'));
  const dipper = [...block.matchAll(/p: \[(-?[\d.]+), (-?[\d.]+)\]/g)].map((x) => [+x[1], +x[2]]);
  const { seven, guest } = L.mapStars(dipper);
  ok(dipper.length === 7 && seven.length === 7, '七颗照匣顶刻的那副北斗（puzzles/top.ts 的 DIPPER）');
  const rot = ([x, y], t) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
  // 转到 deg 度时，几个孔里有星（孔半径 0.08）
  const caught = (deg) => seven.filter((p) => seven.some((q) => {
    const h = rot(q, (deg * Math.PI) / 180);
    return Math.hypot(h[0] - p[0], h[1] - p[1]) < 0.08;
  })).length;
  let most = 0;
  for (let d = 15; d <= 345; d++) most = Math.max(most, caught(d));
  ok(caught(0) === 7 && most <= 3, `只有一个角度七颗都进孔：偏开 15° 以上，最多碰巧进 ${most} 颗`);
  const gap = Math.min(...seven.map((p) => Math.hypot(p[0] - guest[0], p[1] - guest[1])));
  ok(gap > 0.4 && Math.hypot(...guest) < 1.4, `多出来的那颗离最近的孔 ${gap.toFixed(2)}（孔半径 0.08），在盘面里`);
  ok(L.mapAngle(4) === 4 && L.mapAngle(11) === -1 && L.mapAngle(0) === 0 && L.mapAngle('x') === L.PLATE8.initial && !L.mapHit(L.PLATE8.initial),
    '旧存档的十二格整数照样读：11 格就是差一格，0 是已经对上；开局不是答案');
  ok(L.mapHit(0.3) && !L.mapHit(0.31) && L.mapNear(0) === 1 && L.mapNear(4) === 0 && L.mapNear(1) > L.mapNear(2), '差九度以内吸住；越近越亮');
  ok(L.mapHints.length === 3, '辨星三档提示：看形状、怎么拖、点多出来的那颗');
}
