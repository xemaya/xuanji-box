// 第五关纯逻辑自检（G2）。仓库没有测试框架，直接跑：node --no-warnings docs/levels/L5/logic.check.mjs
// 必查：答案唯一、开局不是答案、第三档提示真能解、诚实条件在读档后也成立。编号对 DESIGN.md「诚实条件」。
import { analyze } from '../../../tools/solver/mech.mjs';
import { MECHS } from '../../../tools/solver/mechs.mjs';
const L = await import('../../../src/game/level5/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const store = (o) => [(k) => !!o[k], (k, d) => o[k] ?? d];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- 求解器和游戏是同一份
for (const [id, t] of [['men5', L.MEN], ['bi5', L.BI]]) {
  const m = MECHS[id];
  ok(same(m.start, t.start) && m.moves(m.start).length === L.moves(t, t.start).length, `求解器 ${id} 从 logic.ts 取开局和走法`);
}

// ---- 屏门（教学一拍）
const aMen = analyze(MECHS.men5);
ok(aMen.goals === 1 && aMen.minMoves === 5, `屏门：目标态 1 个、最少 5 下（${aMen.goals}、${aMen.minMoves}）`);
ok(aMen.dead === 0, '屏门：没有死局');
ok(!L.done(L.MEN, L.MEN.start), '屏门：开局不是答案');
{
  const r = L.trace(L.MEN.mirrors, L.MEN.start);
  ok(r.end === 'wall' && r.pics['日'] && r.pics['日'].flips === 0, '屏门开局：透光镜在铜座朝北，花正着透在北边围屏上（揭示那一下）');
}
// 屏门的答案就是合璧的开局（透光镜在照壁前、铜镜在铜座朝北）
const MEN_ANSWER = [[5, 2], [0, 0]];
ok(L.done(L.MEN, MEN_ANSWER), '屏门的答案：铜镜在铜座朝北，透光镜在照壁前最后一照');
ok(same([L.BI.start[0], L.BI.start[2]], MEN_ANSWER) && L.BI.start[1][0] === -1, '合璧的开局 = 屏门的答案 + 昭明镜还在抽屉里');
{
  // 能上照壁的摆法只有两种：一反一正（这一拍只教「透光镜放最后」，诚实条件 7）
  const rows = [];
  for (let a = -1; a < 8; a++) for (let fa = 0; fa < 4; fa++) for (let b = -1; b < 8; b++) for (let fb = 0; fb < 4; fb++) {
    if (a >= 0 && a === b) continue;
    if ((a === 0 && fa === 2) || (b === 0 && fb === 2)) continue;
    const r = L.trace(L.MEN.mirrors, [[a, fa], [b, fb]]);
    if (r.hit) rows.push(r.path.join('>') + (r.pics['日'] ? `:${r.pics['日'].flips}/${r.pics['日'].len}` : ''));
  }
  const uniq = [...new Set(rows)];
  ok(uniq.length === 2 && uniq.includes('0>5:1/7') && uniq.includes('0>5:0/3'), `屏门：上得了照壁的摆法只有两种（${uniq.join('，')}）`);
}

// ---- 合璧
const aBi = analyze(MECHS.bi5);
ok(aBi.goals === 1 && aBi.minMoves === 7, `合璧：目标态 1 个、最少 7 下（${aBi.goals}、${aBi.minMoves}）`);
ok(aBi.dead === 0, '合璧：没有死局');
ok(!L.done(L.BI, L.BI.start), '合璧：开局不是答案');
ok(L.done(L.BI, L.BI_ANSWER), '合璧的答案：透光镜在铜座往东，铜镜在中窗下，昭明镜在案后');
{
  const r = L.trace(L.BI.mirrors, L.BI_ANSWER);
  ok(same(r.path, [0, 1, 3]) && r.pics['日'].flips === 2 && r.pics['日'].len === 11 && r.pics['月'].flips === 0 && r.pics['月'].len === 5, '答案里日光镜的花反两次走 11，昭明镜的花正着走 5');
}
{
  // 照实记 sweep 的那条事实（G1 复核 r1）：只比大小也只剩答案一种
  const rows = new Map();
  const rec = (m, st, used) => {
    if (m === 3) {
      const r = L.trace(L.BI.mirrors, st);
      if (!r.hit) return;
      const k = r.path.map((s) => `${s}${st.findIndex((e) => e[0] === s)}`).join('>');
      rows.set(k, r);
      return;
    }
    for (let s = -1; s < 8; s++) {
      if (s >= 0 && used.has(s)) continue;
      for (let f = 0; f < (s < 0 ? 1 : 4); f++) {
        if (s === 0 && f === 2) continue;
        st[m] = [s, f];
        if (s >= 0) used.add(s);
        rec(m + 1, st, used);
        if (s >= 0) used.delete(s);
      }
    }
  };
  rec(0, [], new Set());
  const size = [...rows.values()].filter((r) => r.pics['日']?.len === 11 && r.pics['月']?.len === 5);
  ok(rows.size === 24 && size.length === 1, `合璧：上得了照壁的摆法 ${rows.size} 种，只看大小对得上的 ${size.length} 种（所以记 sweep，DESIGN「思考步」）`);
  // 诚实条件 4：每一圈只看自己那朵花，另一圈满没满不影响
  const outerOnly = [...rows.values()].filter((r) => L.filled(L.BI, r).join() === '日');
  const innerOnly = [...rows.values()].filter((r) => L.filled(L.BI, r).join() === '月');
  ok(outerOnly.length >= 1 && innerOnly.length >= 1, `两圈各自满：只满外圈的摆法 ${outerOnly.length} 种，只满内圈的 ${innerOnly.length} 种`);
}

// ---- 第三档提示：跟着走一定做对
const follow = (t, st, cap = 40) => {
  let s = st, c = 0;
  while (!L.done(t, s) && c < cap) {
    const m = L.nextMove(t, s);
    if (!m) return [false, c];
    s = L.apply(t, s, m);
    c++;
  }
  return [L.done(t, s), c];
};
const reach = (t, cap) => {
  const seen = new Map([[JSON.stringify(t.start), t.start]]);
  let q = [t.start];
  while (q.length && seen.size < cap) {
    const nq = [];
    for (const s of q) for (const [, n] of L.moves(t, s)) {
      const k = JSON.stringify(n);
      if (seen.has(k)) continue;
      seen.set(k, n);
      nq.push(n);
    }
    q = nq;
  }
  return [...seen.values()];
};
{
  const all = reach(L.MEN, 1e5);
  let bad = 0, worst = 0;
  for (const s of all) {
    const [d, c] = follow(L.MEN, s);
    if (!d) bad++;
    worst = Math.max(worst, c);
  }
  ok(all.length === 1104 && bad === 0, `屏门第三档：${all.length} 个摆法跟着走全部做对（最多 ${worst} 手）`);
}
{
  const all = reach(L.BI, 1e5);
  // 全量验证。每一步都是真的合法操作，剩余距离严格递减且只在完成时为零。
  let bad = 0, worst = 0;
  for (const s of all) {
    const [m, n] = L.nextMoveN(L.BI, s);
    const next = m && L.apply(L.BI, s, m);
    if (L.done(L.BI, s) ? (m !== null || n !== 0) : (!next || L.nextMoveN(L.BI, next)[1] !== n - 1)) bad++;
    worst = Math.max(worst, n);
  }
  ok(all.length === 31120 && !bad, `合璧第三档：${all.length} 个摆法全部逐步走向解，最多 ${worst} 手，失败 ${bad}`);
  const sol = L.solution(L.BI);
  ok(sol.length >= 7 && L.done(L.BI, sol.reduce((s, m) => L.apply(L.BI, s, m), L.BI.start)), `从开局照第三档：${sol.length} 手（${sol.join(' ')}）`);
}

// ---- 提示的字
{
  const [has, get] = store({ l5_start: true });
  const h = L.hintsL5(has, get);
  ok(h.length === 2 && h[1].includes('透光镜') && h[1].includes('铜座'), '开局：提示说把透光镜放上窗下的铜座');
  const [h2, g2] = store({ l5_start: true, l5_tou: true });
  const hm = L.hintsL5(h2, g2);
  ok(hm.length === 3 && hm[2] === `离摆好还差 ${L.nextMoveN(L.MEN, L.MEN.start)[1]} 手。下一手：${L.moveText(L.MEN, L.MEN.start, L.nextMove(L.MEN, L.MEN.start))}`, '屏门：第三档是从当前摆法现算的下一手，带还差几手');
  ok(hm[1].includes('不一定非放你的镜子'), '屏门第二档补了「铜座上不一定非放你的镜子」（G1 设计评审 ⑥）');
  const [h3, g3] = store({ l5_start: true, l5_tou: true, l5_men: true });
  const hb = L.hintsL5(h3, g3);
  ok(hb[0].includes('抽屉') && hb[2].includes('昭明镜'), '合璧：昭明镜还在抽屉里时，提示先叫人拿起来');
  const [h4, g4] = store({ l5_start: true, l5_tou: true, l5_men: true, l5_zhao: true, l5_bi_st: [[5, 2], [-1, 0], [0, 0]] });
  const hb2 = L.hintsL5(h4, g4);
  ok(hb2[2].endsWith(L.moveText(L.BI, L.BI.start, L.nextMove(L.BI, L.BI.start))) && hb2[2].startsWith('离摆好还差'), '合璧：拿起昭明镜以后第三档是现算的下一手');
  // G5 冷玩第三轮：透光镜已经在铜座上、别的镜子没摆对时，第三档不叫人先把透光镜收回手里
  {
    const ans = L.BI_ANSWER;
    let bad = 0, n = 0;
    for (const s of reach(L.BI, 3000)) {
      if (s[0][0] !== ans[0][0] || L.done(L.BI, s)) continue;
      n++;
      const mv = L.nextMove(L.BI, s);
      if (mv && (mv === '取0' || mv.startsWith('挪0'))) bad++;
    }
    ok(n > 0 && bad === 0, `合璧第三档：透光镜已在铜座上的 ${n} 个摆法，下一手都不叫人把它收回手里或挪走（对调照算最短解）`);
  }
  // 诚实条件 1、5：字幕、提示不写规矩，不叫「承日座」，不说日光镜配承日座
  const texts = [...h, ...hm, ...hb, ...hb2];
  for (const t of [L.MEN, L.BI]) for (const s of reach(t, 400)) { const mv = L.nextMove(t, s); if (mv) texts.push(L.moveText(t, s, mv)); }
  ok(texts.every((x) => !x.includes('承日') && !x.includes('日光镜')), '诚实条件 5：提示里没有「承日座」「日光镜」');
  ok(texts.every((x) => !/铭|字|《|臨/.test(x)), '提示不提铭文、不引古书（2026-12-22 小改：换成花鸟，不用认字）');
  ok(texts.every((x) => !/反一次|隔两面|反两次|双数/.test(x)), '诚实条件 1：提示里不写「多照一次就反一次」「隔两面复正」');
}

// ---- 读档：诚实条件在读档后也成立
{
  const sc0 = L.sceneFromFlags(...store({ l5_start: true }));
  ok(sc0.phase === 'pre' && !sc0.lensOnDesk && !sc0.doorOpen && !sc0.zhaoInDrawer, '开局：透光镜在手里，屏门关着，昭明镜不出现');
  const sc1 = L.sceneFromFlags(...store({ l5_start: true, l5_tou: true, l5_men_st: [[0, 0], [-1, 0]] }));
  ok(sc1.phase === 'men' && sc1.lensOnDesk && sc1.inHand.join() === L.L5_ITEM.tong && !sc1.doorOpen, '屏门：读档摆回存下的摆法（铜镜在手里就进物品栏），屏门关着、玉璧两圈不露（诚实条件 7）');
  const sc2 = L.sceneFromFlags(...store({ l5_start: true, l5_tou: true, l5_men: true }));
  ok(sc2.phase === 'bi' && sc2.doorOpen && sc2.zhaoInDrawer && same(sc2.st, L.BI.start) && sc2.inHand.length === 0, '屏门开了：合璧从开局摆，昭明镜在抽屉里（不在物品栏）');
  const sc3 = L.sceneFromFlags(...store({ l5_start: true, l5_tou: true, l5_men: true, l5_zhao: true, l5_bi_st: [[-1, 1], [-1, 0], [4, 3]] }));
  ok(!sc3.lensOnDesk && sc3.inHand.join() === L.L5_ITEM.zhao, '合璧：透光镜拿在手里时不在镜案上；拿起的昭明镜进物品栏');
  const sc4 = L.sceneFromFlags(...store({ l5_start: true, l5_tou: true, l5_men: true, l5_zhao: true, l5_bi: true }));
  ok(sc4.phase === 'after' && same(sc4.st, L.BI_ANSWER) && sc4.jadeTurned && !sc4.pastNoon && sc4.lensOnDesk, '合璧以后：摆法定在答案上，玉璧转过半格，透光镜还在铜座上等人收');
  const sc5 = L.sceneFromFlags(...store({ l5_start: true, l5_tou: true, l5_men: true, l5_zhao: true, l5_bi: true, l5_note: true, l5_finale: true }));
  ok(sc5.phase === 'done' && !sc5.lensOnDesk && sc5.inHand.length === 0 && sc5.pastNoon, '结局：透光镜收回物品栏，师父的两面留在镜台上');
  ok(same(L.parseSt(L.BI, [[0, 2], [-1, 0], [1, 0]]), L.BI.start) && same(L.parseSt(L.BI, [[1, 0], [1, 1], [-1, 0]]), L.BI.start) && same(L.parseSt(L.MEN, 'x'), L.MEN.start), '坏存档（铜座回窗外那一档、两面同座、乱写）回到这一段的开局');
}
ok(L.MASTER_NOTE.includes('自非亭午夜分') && L.MASTER_NOTE.includes('月光照那只匣子') && L.MASTER_NOTE.includes('听钟'), '璧中小条连到钟声和照匣，原文旁边有白话');

// ---- 玉上的样子用白话说出来（2026-12-22 小改）：和画面、判定说的是同一件事
{
  const say = (t, st) => L.readImage(t, L.trace(t.mirrors, st));
  ok(say(L.MEN, [[0, 0], [5, 2]]) === '鸟影比刻的大，左右也是反的。', '屏门：透光镜先照、铜镜后照——又大又反');
  ok(say(L.MEN, L.MEN_ANSWER) === '小鸟亮了。', '屏门的答案：小鸟亮了');
  ok(say(L.BI, [[0, 1], [1, 3], [3, 2]]) === '外圈的鸟亮了；花影比刻的大，左右也是反的。', '只满外圈：先亮外圈，另一圈差在哪说得出');
  ok(say(L.BI, [[1, 3], [3, 2], [0, 1]]) === '鸟影比刻的小，左右也是反的；内圈的花亮了。', '只满内圈：先亮内圈');
  ok(say(L.BI, L.BI_ANSWER) === '外圈的鸟亮了；内圈的花亮了。', '答案：两圈都亮');
  ok(say(L.BI, [[-1, 0], [-1, 0], [0, 0]]) === '', '光没落到玉上就不说');
  const miss = (t, st) => L.readMiss(t, L.trace(t.mirrors, st));
  ok(miss(L.MEN, [[0, 0], [5, 2]]) === '影子落在屏门上，和门心刻的没合上。走近看看。', '屏门头一回没合上：只说没合上');
  ok(miss(L.BI, [[0, 1], [1, 3], [3, 2]]) === '外圈的鸟亮了，内圈还没有。走近看看。', '玉璧头一回只满一圈：说哪圈亮了，不说另一圈差在哪');
  ok([L.MEN, L.BI].flatMap((t) => reach(t, 4000).map((s) => miss(t, s))).every((x) => !/大|小|反/.test(x)), '头一回没合上的话里不说大小、不说正反');
  const all = [L.MEN, L.BI].flatMap((t) => reach(t, 4000).map((s) => say(t, s)));
  ok(all.every((x) => !/次|因为|所以|应该|先|再/.test(x)), '诚实条件 1：只说看得见的，不说规矩、不说该放哪');
}

// ---- 给第八关的镜案坐标（L5_DESK）：结局以后的摆法就是合璧的答案收走透光镜；承日座的斜角真把正午的日送到各档
{
  const D = L.L5_DESK;
  const ans = L.BI_ANSWER;
  const lensAt = ans[L.LENS];
  const endOk =
    lensAt[0] === L.SUN_SEAT &&
    D.end.faces[L.SUN_SEAT] === lensAt[1] &&
    D.end.mirrors.length === ans.length - 1 &&
    D.end.mirrors.every(({ seat, mirror }) => {
      const m = L.BI.mirrors.findIndex((x) => (x ?? '素') === mirror);
      return m >= 0 && ans[m][0] === seat && D.end.faces[seat] === ans[m][1];
    });
  ok(endOk, 'L5_DESK.end：承日座空着、朝向同答案；素镜、昭明镜在答案的座上、朝向同答案');
  const p0 = D.seats[L.SUN_SEAT].mirror;
  const l = Math.hypot(p0[0] - D.sun[0], p0[1] - D.sun[1], p0[2] - D.sun[2]);
  const din = [0, 1, 2].map((k) => (p0[k] - D.sun[k]) / l);
  const refl = (n) => {
    const d = din[0] * n[0] + din[1] * n[1] + din[2] * n[2];
    return din.map((v, k) => v - 2 * d * n[k]);
  };
  ok(L.SUN_FACES.every((f) => refl(D.seats[L.SUN_SEAT].normal(f)).every((v, k) => Math.abs(v - D.sunOut[f][k]) < 1e-9)), 'L5_DESK：承日座各档的镜面法线把正午的日平送到北、东、西');
  ok(D.seats.length === L.SEATS.length && D.seats.every((s, i) => s.grid[0] === L.SEATS[i][0] && s.grid[1] === L.SEATS[i][1] && s.mirror[1] === D.bh), 'L5_DESK：八座和 SEATS 一一对上，镜心都在光的高度');
}
