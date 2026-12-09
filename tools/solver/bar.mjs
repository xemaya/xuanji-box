/**
 * 新关卡的设计门槛：「不比第一关差」。数字是第一关**诚实标注后**的实测值（往下留一点余量）：
 *   L1 实测：think 2 · thinkShare 0.18 · aha 1 · deduce 1 · guess 1 · depth 2 · cross 5 · returns 1 · width 2 ·
 *           toolReveals 2 · gestures 7 · culture 0
 * 2026-12-08 重定（用户定「按第一关重定」）：原来的门槛（think ≥ 5、aha ≥ 3、guess 0、culture ≥ 2）
 * 是从第一关写得偏乐观的 spec 算的；同一把尺子诚实复核第一关只有 2 个思考步，见 docs/levels/L1/reviews/calibration-spec-review.md。
 * 唯一高于第一关的是 culture ≥ 1：文化即解法是本作的立意（METHOD 四·2），第一关在这一项上不及格，不拿它当下限。
 * 步数只是下限。第一关让人惊艳的手感反馈、工具揭示、器物与结局，在 G3 / G5 把关（METHOD「第一关真正的长处」）。
 * 2026-12-09 用户放宽：think 下限降到 1（复核后如实至少一个站得住的思考步），整张表改成参考——没过的项写明理由交关口评审，
 * 不单凭它叫停；不为凑数加哑锁（docs/METHOD.md 一·b）。
 * 跑 `npm run solve -- L1` 可以复核。改门槛要在 docs/METHOD.md 里写明理由。
 * 最后五条是跨关检查（METHOD 第六节），比的是编号更小、没砍掉的那几关。
 */
export const BAR = [
  { key: 'problems', test: (r) => r.problems.length === 0, want: '0 个结构问题', why: '解不开、死物、永远做不了的步骤' },
  { key: 'think', test: (r) => r.think >= 1, want: '≥ 1', why: '要动脑的步数（aha + deduce）；2026-12-09 放宽' },
  { key: 'thinkShare', test: (r) => r.thinkShare >= 0.15, want: '≥ 0.15', why: '除去拿东西，动脑的步骤占比' },
  { key: 'aha', test: (r) => r.aha >= 1, want: '≥ 1', why: '要把别处/镜下得来的线索带过来用、又试不出来的步骤' },
  { key: 'deduce', test: (r) => r.deduce >= 1, want: '≥ 1', why: '至少一个机关本身要推理（乱拨碰不对）' },
  { key: 'guess', test: (r) => r.guess <= 1, want: '≤ 1', why: '有线索、但不看线索也试得出来（第一关的三环就是一处：有反馈的扫法不算坏，但不能多）' },
  { key: 'depth', test: (r) => r.depth >= 2, want: '≥ 2', why: '线索链：至少一条线索要靠另一条线索才读得出' },
  { key: 'cross', test: (r) => r.cross >= 4, want: '≥ 4', why: '东西或线索在一处拿到、在另一处用上' },
  { key: 'returns', test: (r) => r.returns.length >= 1, want: '≥ 1', why: '绕回去过的地方，发现新东西' },
  { key: 'width', test: (r) => r.width >= 2, want: '≥ 2', why: '同时有两件事可以挑着做，不是一条直线' },
  { key: 'toolReveals', test: (r) => r.toolReveals >= 2, want: '≥ 2', why: '贯穿工具揭示了至少两条新线索' },
  { key: 'gestures', test: (r) => r.gestures >= 6, want: '≥ 6', why: '手上的动作种类' },
  { key: 'culture', test: (r) => r.culture >= 1, want: '≥ 1', why: '解法本身依赖文化知识（不是贴标签）' },
  // ---- 跨关：和前面几关有关联、又不雷同（novelty.mjs；第一关没有前面，自动过）
  { key: 'links', test: (r) => nv(r, (n) => n.links.length >= 1), got: (r) => nvGot(r, (n) => n.links.length), want: '≥ 1', why: '接上了前面哪一关的什么（器物当工具、跨关知识、工具新用法、悬念）' },
  { key: 'newActs', test: (r) => nv(r, (n) => n.acts.fresh.length >= 1), got: (r) => nvGot(r, (n) => n.acts.fresh.join('、') || 0), want: '≥ 1 种', why: '前面几关没用过的操作' },
  { key: 'newPattern', test: (r) => nv(r, (n) => n.patterns.fresh.length >= 1), got: (r) => nvGot(r, (n) => n.patterns.fresh.join('、') || 0), want: '≥ 1 种', why: '前面几关没用过的推理模式（思考步上的 pattern）' },
  { key: 'newSystem', test: (r) => nv(r, (n) => n.systems.fresh.length >= 1), got: (r) => nvGot(r, (n) => n.systems.fresh.join('、') || 0), want: '≥ 1 个', why: '前面几关没用过的知识体系（spec.systems）' },
  { key: 'overlap', test: (r) => nv(r, (n) => n.overlap <= 0.5), got: (r) => nvGot(r, (n) => n.overlap), want: '≤ 0.5', why: '操作、推理、知识、机关结构四样和前面重合的平均比例' },
];

const nv = (r, f) => !r.novelty || r.novelty.first || f(r.novelty);
const nvGot = (r, f) => (!r.novelty || r.novelty.first ? '首关' : f(r.novelty));

export function checkBar(r) {
  return BAR.map((b) => ({ ...b, ok: b.test(r), got: b.got ? b.got(r) : Array.isArray(r[b.key]) ? r[b.key].length : r[b.key] }));
}
