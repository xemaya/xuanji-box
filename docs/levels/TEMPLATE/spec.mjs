// 关卡依赖图模板。复制到 docs/levels/L<n>/spec.mjs，在写任何代码之前填完，并跑通：
//   npm run solve -- L<n>
// 门槛（tools/solver/bar.mjs）全过，才进入下一道关口。看真实例子：../L1/spec.mjs。
//
// 写 spec 的纪律——这份东西只在写得诚实时才有用：
//   1. 一步 = 玩家一次有意图的动作（拿一样东西、拧好一个机关、把一件东西用到一处）。不要把一个机关拆成十步凑数。
//   2. 「线索」(know:) 只写玩家真的要知道才做得对的信息。屏幕上直接写着答案的，要么 told: true，要么让 know 由同一个地方给出。
//   3. blind：不看线索时要试多少种才能撞对。机关有模型就不用写（用模型的状态数）。
//      一路拨过去、答案自己显形的（光斑扫过、指针扫过），写 sweep: true。
//   4. 机关有状态空间的，一律在 tools/solver/mechs.mjs 写模型，数据 import 自 src/game/level<n>/logic.ts。
//   5. 交 G1 关口时，另派一个没看过设计的代理按 docs/WORKFLOW.md 的「spec 复核」提示词复核 told / sweep / blind 写得诚不诚实。
export default {
  id: 'L<n>',
  name: '关名',
  status: 'design', // design | build | shipped | redo | cut
  minutes: '15–25', // 预计时长：基准是第一关的 15–25 分钟
  // 地点：玩家需要「走过去」的地方（一个机位或一组机位）。'inv' 是物品栏，不算地点
  places: { a: '地点甲', b: '地点乙' },
  // 贯穿工具（第一关起就是透光镜）。needs 里带它的步骤算「用了工具」
  tools: ['item:lens'],
  // 开局就有的东西：上一关带过来的物品写在这里（见上一关 HANDOFF.md）
  start: ['item:lens'],
  // 拿到之后要留给下一关的东西（否则拿到不用会被报成死物）
  keep: ['item:lens'],
  // 线索的出处与文化背景。culture 写的是「解法依赖的那条文化知识」，不是装饰
  knowledge: {
    某线索: { how: '从哪里、怎么读出来', culture: '可选：它背后的文化知识' },
  },
  steps: [
    // id      唯一；at 地点或 'inv'；act 手势（take = 拿取，不计入「动作种类」）
    // needs   前置 fact；gives 给出的 fact；consumes 用掉的物品（只影响死物判定）
    // mech    机关模型名（tools/solver/mechs.mjs 里的 key）；blind / sweep / told 见上
    // flag    游戏里对应的存档 flag，冷走之后拿 __xj.cost() 的顺序和 spec 对一遍
    // say     一句话说这一步干什么
    { id: 'first', at: 'a', act: 'take', gives: ['item:x', 'know:某线索'], say: '……' },
    { id: 'second', at: 'b', act: 'turn', needs: ['know:某线索'], mech: 'someModel', gives: ['goal'], say: '……' },
  ],
};
