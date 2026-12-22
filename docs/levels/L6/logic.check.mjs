// 第六关纯逻辑自检（2026-12-22 重做版）。直接跑：node docs/levels/L6/logic.check.mjs
const L = await import('../../../src/game/level6/logic.ts');
const ok = (c, m) => {
  console.log((c ? '✓ ' : '✗ ') + m);
  if (!c) process.exitCode = 1;
};
const play = (t, lus) => {
  const evs = [];
  for (const lu of lus) {
    const r = L.hear(t, lu);
    t = r.tune;
    evs.push(r.ev);
  }
  return { t, evs };
};
const START = L.TUNE_START;

// ---- 管、钟
ok(L.TUBE_H.every((v, i) => !i || Math.abs(L.TUBE_H[i - 1] - v - (L.TUBE_H[0] - L.TUBE_H[1])) < 1e-9), '十二根管一根比一根矮，每次矮同样一截');
ok(L.TUBE_H[11] / L.TUBE_H[0] > 0.25 && L.TUBE_H[0] - L.TUBE_H[1] > 0.12, '最矮的也看得见，相邻两根比得出高低');
const tones = L.SRCS.filter((s) => s !== 'qing').map(L.toneOf);
ok(new Set(tones).size === 12, '六口钟十二处，一处一根管，不重不漏');
ok(Array.from({ length: 12 }, (_, i) => i).every((i) => L.toneOf(L.srcOf(i)) === i), '点管子能反查到钟');

// ---- 星
ok(new Set(L.STAR).size === 12 && L.STAR[0] === 0, '同样的步幅走遍十二根，每根一次');
ok(L.STROKES.length === 11 && L.STROKES.every(([a, b]) => (b - a + 12) % 12 === 7), '十一笔，每笔跨得一样多');
ok((L.STAR[0] - L.STAR[11] + 12) % 12 === 7, '缺的正是回到第一根的那一笔');
ok(L.PU.filter((l) => L.srcOf(l)[0] === 'c').length === 3 && L.REST.filter((l) => L.srcOf(l)[0] === 'c').length === 3, '每一句都有三声在小鸟上：只敲正面填不满');
{
  // 别的步幅画不出「每根碰一次」又接得上前半颗的星：乱想的规则骗不过去
  const alt = [];
  for (let k = 1; k < 12; k++) {
    const s = Array.from({ length: 6 }, (_, i) => (L.PU[5] + (i + 1) * k) % 12);
    if (k !== 7 && new Set([...L.PU, ...s]).size === 12) alt.push(k);
  }
  ok(alt.length === 0, '接下来六笔若换一种固定步幅，一定会撞上碰过的管：答案唯一');
}

// ---- 第一句：照槽找管
{
  const r = play(START, L.PU);
  ok(r.evs.every((e) => e.kind === 'fit') && r.evs[5].full && r.t.phase === 'star', '六声依次对上，进第二句');
  const w = L.hear(START, 5);
  ok(w.ev.kind === 'short' && w.tune === START, '矮了：说矮，进度不动');
  const m = play(START, [0, 7]).t;
  ok(L.hear(m, 1).ev.kind === 'long' && L.hear(m, 1).tune === m, '高了：说高，进度不动');
  ok(play(START, [10, 10, 10, 0, 3, 3, 7, 2, 9, 4, 0, 11]).t.phase === 'star', '中间敲错多少次都不罚');
}

// ---- 第二句：接星
const S0 = { phase: 'star', got: 6, laid: [] };
{
  const r = play(S0, L.REST);
  ok(r.t.phase === 'done' && r.evs[5].judge === 6, '六笔接对：星成');
  ok(L.tailOf(S0) === 11, '第一笔从第一句最后那根管出发');
  ok(L.hear(S0, 11).ev.kind === 'same', '原地再敲一下：没有笔，不算');
  const bad = play(S0, [6, 1, 8, 5, 10, 3]);
  ok(bad.evs.slice(0, 5).every((e) => e.judge === undefined) && bad.evs[5].judge === 3 && bad.t.laid.join() === '6,1,8', '六笔落完才看；错的那笔起散掉，前面对的留下');
  ok(L.sweep(play(S0, [6, 4]).t).laid.join() === '6', '点铜盖：扫掉最后一笔');
  ok(L.sweep(S0) === S0 && L.sweep(START) === START, '没有笔时扫不掉别的（第一句的灰线不动）');
}
{
  // 乱试的上限：每次把「还没碰过的管」挨个放在下一笔上，看留下几笔
  const rest = [...L.REST].sort((a, b) => a - b);
  let t = S0;
  let tries = 0;
  while (t.phase !== 'done' && tries < 99) {
    const k = t.laid.length;
    const free = rest.filter((x) => !t.laid.includes(x));
    let moved = false;
    for (const x of free) {
      if (t.phase === 'done' || t.laid.length > k) break;
      const others = free.filter((y) => y !== x);
      // 后面故意倒着填，免得碰巧
      t = play(t, [x, ...others.reverse()].slice(0, 6 - k)).t;
      tries++;
      moved = true;
    }
    if (!moved) break;
  }
  ok(t.phase === 'done' && tries <= 21, `挨个乱试也走得完，最多 21 句（这样试用了 ${tries} 句），没有死局`);
}

// ---- 案面上的灰线
ok(L.strokesOf(START).length === 0 && L.strokesOf(play(START, L.PU.slice(0, 3)).t).length === 2, '填对两道槽起，案面上有第一笔');
ok(L.strokesOf(S0).length === 5 && L.strokesOf(play(S0, [6, 1]).t).length === 7, '第一句五笔，第二句接着画');
ok(JSON.stringify(L.strokesOf(play(S0, L.REST).t)) === JSON.stringify(L.STROKES), '画完就是磬上刻的那颗');

// ---- 读档
const F = new Set();
const has = (f) => F.has(f);
const sc = () => L.sceneFromFlags(has);
for (const [f, test, msg] of [
  [L.L6_FLAG.start, (s) => !s.drawer && !s.qingHung && !s.huangzhongUp && s.phase === 'pu' && s.listening, '开局：抽屉关着，听第一句'],
  [L.L6_FLAG.shu, (s) => s.drawer && !s.listening && s.phase === 'star', '槽满：抽屉开着，敲钟先不记'],
  [L.L6_FLAG.qingGot, (s) => !s.drawer && s.qingInHand && !s.listening, '拿了磬：还不记，随便试'],
  [L.L6_FLAG.qing, (s) => s.qingHung && !s.qingInHand && s.listening, '挂上磬：开始接星'],
  [L.L6_FLAG.sheng, (s) => s.huangzhongUp && s.qingHung && !s.listening && s.phase === 'done', '星成'],
]) {
  F.add(f);
  ok(test(sc()), '读档 · ' + msg);
  const h = L.hintsL6(has);
  ok(f === L.L6_FLAG.sheng ? h.length === 0 : h.length > 1, '提示 · ' + (h[0] ?? '没有'));
}
{
  const at = (...f) => L.sceneFromFlags((k) => f.includes(k));
  const pu = at('l6_start');
  const st = at('l6_start', 'l6_shu', 'l6_qing_got', 'l6_qing');
  ok(L.resumeTune(pu, { phase: 'pu', got: 3, laid: [] }).got === 3, '填到一半接着填');
  ok([null, {}, [], { phase: 'pu', got: 9 }, { phase: 'shu', slots: [4, 7] }, { phase: 'star', laid: [6] }].every((v) => L.resumeTune(pu, v).got === 0), '坏档、旧档：从第一道槽来');
  ok(L.resumeTune(st, { phase: 'star', got: 6, laid: [6, 1, 9] }).laid.join() === '6,1,9', '星画到一半接着画');
  ok([null, { phase: 'sheng', slots: [7] }, { phase: 'star', laid: [12] }, { phase: 'star', laid: [11] }, { phase: 'star', laid: [6, 1, 8, 3, 10, 5] }].every((v) => L.resumeTune(st, v).laid.length === 0), '坏档、旧档、满六笔的档：从第二句开头来');
  // 旧版的档：拿过谱牍、翻过背面的标记还在，不影响
  ok(at('l6_start', 'l6_slip', 'l6_back').phase === 'pu', '旧版的标记不碍事');
  ok(at('l6_start', 'l6_shu', 'l6_qing_got', 'l6_sheng').qingHung, '旧档没挂磬就通关：磬算挂着');
}

// ---- 提示和白话
{
  F.clear();
  F.add(L.L6_FLAG.start);
  const a = L.hintsL6(has);
  for (const f of [L.L6_FLAG.shu, L.L6_FLAG.qingGot, L.L6_FLAG.qing]) F.add(f);
  const b = L.hintsL6(has);
  const all = [...a, ...b].join('');
  ok(L.LU.every((n) => !all.includes(n)) && !/[宫商徵羽]|三分|隔八|相生/.test(all), '提示里没有律名、五声、口诀');
  ok(a[2] === L.PU_HINT3 && a[2].includes('第一口正面、第三口小鸟、第二口正面、第四口小鸟、第三口正面、第五口小鸟'), a[2]);
  ok(b[2] === L.STAR_HINT3 && b[2].includes('第四口正面、第六口小鸟、第五口正面、第一口小鸟、第六口正面、第二口小鸟'), b[2]);
}
