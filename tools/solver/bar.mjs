/**
 * 新关卡的设计门槛。数字从第一关（基准）的实测值往下留一点余量定的：
 *   L1 实测：think 6 · thinkShare 0.5 · aha 4 · deduce 2 · depth 2 · cross 5 · returns 1 · width 2 ·
 *           toolReveals 2 · gestures 9 · culture 2 · guess 0
 * 跑 `node tools/solver/run.mjs L1` 可以复核。改门槛要在 docs/METHOD.md 里写明理由。
 */
export const BAR = [
  { key: 'problems', test: (r) => r.problems.length === 0, want: '0 个结构问题', why: '解不开、死物、永远做不了的步骤' },
  { key: 'think', test: (r) => r.think >= 5, want: '≥ 5', why: '要动脑的步数（aha + deduce）' },
  { key: 'thinkShare', test: (r) => r.thinkShare >= 0.4, want: '≥ 0.4', why: '除去拿东西，动脑的步骤占比' },
  { key: 'aha', test: (r) => r.aha >= 3, want: '≥ 3', why: '要把别处/镜下得来的线索带过来用、又试不出来的步骤' },
  { key: 'deduce', test: (r) => r.deduce >= 1, want: '≥ 1', why: '至少一个机关本身要推理（乱拨碰不对）' },
  { key: 'guess', test: (r) => r.guess === 0, want: '0', why: '有线索、但不看线索也试得出来——线索白写了' },
  { key: 'depth', test: (r) => r.depth >= 2, want: '≥ 2', why: '线索链：至少一条线索要靠另一条线索才读得出' },
  { key: 'cross', test: (r) => r.cross >= 4, want: '≥ 4', why: '东西或线索在一处拿到、在另一处用上' },
  { key: 'returns', test: (r) => r.returns.length >= 1, want: '≥ 1', why: '绕回去过的地方，发现新东西' },
  { key: 'width', test: (r) => r.width >= 2, want: '≥ 2', why: '同时有两件事可以挑着做，不是一条直线' },
  { key: 'toolReveals', test: (r) => r.toolReveals >= 2, want: '≥ 2', why: '贯穿工具揭示了至少两条新线索' },
  { key: 'gestures', test: (r) => r.gestures >= 6, want: '≥ 6', why: '手上的动作种类' },
  { key: 'culture', test: (r) => r.culture >= 2, want: '≥ 2', why: '解法本身依赖文化知识（不是贴标签）' },
];

export function checkBar(r) {
  return BAR.map((b) => ({ ...b, ok: b.test(r), got: Array.isArray(r[b.key]) ? r[b.key].length : r[b.key] }));
}
