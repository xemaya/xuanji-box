// 第四关《司南》（2026-12-21 重做）。写法见 ../TEMPLATE/spec.mjs；方案见 docs/OVERHAUL-2026-12-21.md 第六节，设计见 DESIGN.md。
// 旧版（二十四向、试车记、入台十六步）的 spec 存在 spec-old-2026-12-09.mjs。
//
// 一句话：一辆不听话的指南车，把它修到会自己走。最后一个动作是抽掉车轮下的木楔。
//
// 口径：用户 2026-12-21 定「可以难，但不能要玩家先懂什么；操作要简单易见」。所以没有一条线索靠文化知识，也没有要抄的数。
// 主谜 chi 按求解器口径是「可试出」：25 种装法 2 种对（每 12.5 种碰对一种），每试一次扳一下车就有回应。照实记 blind，不凑思考步。
// 它要想的东西是两件：方向（中间装几只）和快慢（木人轴上装多大的）；认不出规律也走得通，只是多试几次。
export default {
  id: 'L4',
  name: '司南',
  status: 'build',
  minutes: '8–12',
  places: { peng: '车场（车棚、石盘、鼓车，一个总览机位）', xiang: '指南车车厢（后门近观，看得见木人的手，也扳得动车）' },
  tools: ['item:lens'],
  start: ['item:lens'],
  keep: ['item:lens'],
  systems: ['指南'],
  links: [
    { from: 'L3', kind: '悬念', what: '第三关走到平旦、东南窗发白，窗下两辆小车的影子显出来；这一关就在那扇窗下，木人的手该指着的正是那扇窗' },
    { from: 'L1', kind: '知识', what: '第一关的轮系只问接不接得通；这一关齿轮一定接得通，问的是往哪边转、转多快' },
  ],
  knowledge: {
    手该指窗: { how: '开场一句「车怎么转，木人的手都该指着窗」；窗光落在地上，木人开局就指着它' },
    手在乱转: { how: '扳一下车辕当场看见：车转多少，手偏多少，往哪边偏' },
    反与快慢: { how: '车厢里看得见整串齿轮；换一次、扳一下，手偏的方向和多少跟着变' },
  },
  steps: [
    { id: 'chou', at: 'peng', act: 'pull', gives: ['item:木楔', 'open:石盘'], say: '抽掉指南车轮下的木楔：车能在圆石盘上转了' },
    { id: 'ban', at: 'peng', act: 'turn', needs: ['open:石盘', 'know:手该指窗'], told: true, gives: ['know:手在乱转'], say: '扳车辕：车转了，木人的手也跟着偏开' },
    { id: 'kan', at: 'peng', act: 'look', gives: ['know:手该指窗'], say: '窗光落在石盘旁，木人的手指着它' },
    { id: 'men', at: 'xiang', act: 'open', gives: ['open:车厢', 'know:反与快慢'], say: '打开车厢后门：随车轮转的大轮、两根中间轴、木人的轴，门上还插着一只大齿轮' },
    // 25 种装法、2 种对：blind = 25 / 2。装完扳一下车，手偏多少当场看见。
    // 求解器 chi4：73 态、最少 2 步、乱拨 12 步碰对约一半——按「minMoves ≥ 4 才算机关思考」这把尺子，它不算 deduce，照实记
    {
      id: 'chi', at: 'xiang', act: 'fit', needs: ['open:车厢', 'open:石盘', 'know:手在乱转', 'know:反与快慢'], mech: 'chi4', blind: 12,
      gives: ['open:木人'], say: '中号轮换到木人轴上，中间只留一只：左右扳车，手一直指着窗', pattern: '传动推理',
    },
    { id: 'gua', at: 'peng', act: 'hitch', needs: ['open:木人'], gives: ['open:连车'], say: '点一下鼓车，它滚到指南车后面挂上' },
    // 木楔只有一块：不塞就摇，车往前滚、锤又落回去，字幕说「轮子没有东西顶着」——当场演给玩家看，记 told
    { id: 'sai', at: 'peng', act: 'wedge', needs: ['item:木楔', 'open:连车'], consumes: ['item:木楔'], told: true, gives: ['open:顶住'], say: '把手里那块木楔塞到鼓车轮下' },
    { id: 'yao', at: 'peng', act: 'wind', needs: ['open:顶住'], gives: ['open:上劲'], say: '按住摇柄，重锤一路升到顶' },
    { id: 'fa', at: 'peng', act: 'release', needs: ['open:上劲'], gives: ['goal'], say: '抽掉木楔：车自己走，手一直指着窗，停在窗下，手落进铜口' },
  ],
};
