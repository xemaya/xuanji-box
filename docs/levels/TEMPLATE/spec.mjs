// 关卡依赖图模板。复制到 docs/levels/L<n>/spec.mjs，在写任何代码之前填完，并跑通：
//   npm run solve -- L<n>
// 门槛（tools/solver/bar.mjs）全过，才进入下一道关口——包括最后五条跨关检查（有关联、不雷同）。
// 看真实例子：../L1/spec.mjs（首关）、../L2/spec.mjs（有 links）。
//
// 写 spec 的纪律——这份东西只在写得诚实时才有用：
//   1. 一步 = 玩家一次有意图的动作（拿一样东西、拧好一个机关、把一件东西用到一处）。不要把一个机关拆成十步凑数。
//   2. 「线索」(know:) 只写玩家真的要知道才做得对的信息。屏幕上直接写着答案的，要么 told: true，要么让 know 由同一个地方给出。
//   3. blind：不看线索时要试多少种才能撞对。机关有模型就不用写（用模型的状态数）。
//      一路拨过去、答案自己显形的（光斑扫过、指针扫过），写 sweep: true。
//      估 blind 时假设玩家完全不懂文化知识；解法不许靠游戏外的知识（METHOD 四·2）；但开关全翻、整十、刻字中点这些顺手试法要算进去。
//   4. 机关有状态空间的，一律在 tools/solver/mechs.mjs 写模型，数据 import 自 src/game/level<n>/logic.ts（G1 时先写常量）。
//      状态多到穷举不了（超过 300 万）的，写 blind，在注释里给出算式。
//      单维、当场验的机关，blind 写「顺手会试的焦点值（整十、中点、刻字）试完之后还剩几种」。
//   5b. 用工具「看一眼」就自动显形的步骤（举镜看信、看钥孔），线索是自己冒出来的，写 told 或不设 know 门槛，不算思考步。
//   5c. 地点 = 要换一个近观机位的地方。同一件器物的两个机位算两个地点，DESIGN 里注明。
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
  // 解法依赖的知识体系，用 METHOD 第六节「知识体系规范名」里的名字（同一体系换个写法会躲过跨关检查），跨关检查比「知识」的新旧
  systems: ['某知识体系'],
  // 接上了前面哪一关的什么，至少一条（METHOD 第六节）。kind：器物 / 知识 / 工具 / 悬念
  links: [{ from: 'L<n-1>', kind: '器物', what: '前面的哪件器物在这一关当了工具、怎么用' }],
  // 线索的出处。theme 写它背后的来历；culture 只标「玩家得自己带来的知识」，应当没有（METHOD 四·2）
  knowledge: {
    某线索: { how: '从哪里、怎么读出来', theme: '可选：它背后的来历' },
  },
  steps: [
    // id      唯一；at 地点或 'inv'；act 手势（take = 拿取，不计入「动作种类」）
    // needs   前置 fact；gives 给出的 fact；consumes 用掉的物品（只影响死物判定）
    // mech    机关模型名（tools/solver/mechs.mjs 里的 key）；blind / sweep / told 见上
    // flag    游戏里对应的存档 flag，冷走之后拿 __xj.cost() 的顺序和 spec 对一遍
    // pattern 思考步用的推理模式，取 METHOD 四·4 模式库里的名字；只标主模式（一个），跨关检查比「推理」的新旧
    // say     一句话说这一步干什么
    { id: 'first', at: 'a', act: 'take', gives: ['item:x', 'know:某线索'], say: '……' },
    { id: 'second', at: 'b', act: 'turn', needs: ['know:某线索'], mech: 'someModel', gives: ['goal'], say: '……', pattern: '跨地点搬运' },
  ],
};
