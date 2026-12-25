// 第四关《司南》（2026-12-24 重做：修好它）。写法见 ../TEMPLATE/spec.mjs；机关模型在 tools/solver/mechs.mjs「第四关」，整关的状态模型在 play.mjs。
// 上一版存成 spec-old-2026-12-22.mjs（抽楔、试转、换齿轮、挂车），它的机关模型已删，跑不了。
//
// 一句话：两辆小车各坏一半，缺的那一半都在对方身上。修好这辆，才够得到那辆的零件；最后抽掉木楔，它们自己走到窗下。
//
// 装零件一律标 told：空位和零件形状对得上，一眼认得，不算思考步。
// 要想的有三处：盘子上的豁口跟着车轮走（滚车开门）、手抠不动的铜珠要靠鼓声震（借响取物）、锤升不住是因为轮前没挡头（那块楔在另一辆车上）。
// 口径：没有一处靠知识，也没有一处要抄线索；一样东西怎么动，动一下就看得见。
export default {
  id: 'L4',
  name: '司南',
  status: 'build',
  minutes: '10–15',
  // 两辆车当一件器物，绕着看；每处凑近看算一个地点
  places: {
    yard: '两辆车的总览', men: '指南车后门', wei: '鼓车尾箱', gu: '小木偶和鼓（底箱同框）', jing: '鼓车侧（摇柄、井筒）', lun: '指南车右轮', ren: '木人的袖口',
  },
  tools: ['item:lens'],
  start: ['item:lens'],
  keep: ['item:lens'],
  systems: ['指南', '修复'],
  links: [
    { from: 'L3', kind: '悬念', what: '第三关走到平旦、东南窗发白，窗下两辆小车的影子显出来；这一关就在那扇窗下，木人的手该指着的正是那扇窗' },
    { from: 'L1', kind: '知识', what: '第一关的轮系只问接不接得通；这一关齿轮一定接得通，问的是往哪边转' },
  ],
  knowledge: {
    空位: { how: '绕着两辆车看见的五处缺口：右轮卸在一边、小木偶举着空拳头、锤升不住、木人的轴空着一段、袖口里没有手' },
    豁口跟轮走: { how: '一推鼓车，车尾的铜圆盘当场跟着转，豁口离门上的横木近了或者远了' },
    响能震珠: { how: '拍一下鼓，指南车底下那颗铜珠当场在碗里跳一下、又落回去' },
    锤升不住: { how: '摇一下摇柄：锤升起来，车往前溜，锤又落回去；底下压着一只小木手' },
    手跟着乱转: { how: '转一转指南车，当场看见木人的手也跟着偏，偏多少、往哪边都看得见' },
  },
  steps: [
    { id: 'kan', at: 'yard', act: 'look', gives: ['know:空位'], say: '绕着两辆车看一圈' },

    // 后门这条线
    { id: 'men', at: 'men', act: 'open', gives: ['open:车厢'], flag: 'l4_men', say: '拉开指南车的后门：平放的大轮里别着一根鼓槌' },
    { id: 'chui', at: 'men', act: 'take', needs: ['open:车厢'], gives: ['item:鼓槌', 'open:大轮'], flag: 'got_chui4', say: '抽出鼓槌，大轮松了一下' },
    { id: 'on-chui', at: 'gu', act: 'place', needs: ['item:鼓槌', 'know:空位'], told: true, consumes: ['item:鼓槌'], gives: ['open:鼓响'], flag: 'l4_on_chui4', say: '鼓槌塞进小木偶的拳头' },
    { id: 'pai', at: 'gu', act: 'pat', gives: ['know:响能震珠'], say: '用手拍鼓：「噗」一声，铜珠在碗里跳一下又落回去' },
    { id: 'zhu', at: 'gu', act: 'roll', needs: ['open:鼓响', 'know:响能震珠'], blind: 3, gives: ['open:底箱'], flag: 'l4_zhu', say: '滚鼓车，「咚」，碗里的铜珠震得蹦出来，底箱弹开', pattern: '借响取物' },
    { id: 'chi', at: 'gu', act: 'take', needs: ['open:底箱'], gives: ['item:中号齿轮'], flag: 'got_chi4', say: '拿中号齿轮' },
    { id: 'on-chi', at: 'men', act: 'place', needs: ['item:中号齿轮', 'open:车厢', 'know:空位'], told: true, consumes: ['item:中号齿轮'], gives: ['open:木人轴'], flag: 'l4_on_chi4', say: '中号齿轮套上六角轴' },

    // 尾箱这条线
    { id: 'gun', at: 'wei', act: 'roll', gives: ['know:豁口跟轮走'], say: '推一下鼓车：铜圆盘跟着转' },
    // 往哪头推都行，豁口从横木跟前一经过，横木就弹进去：一路推过去就开，照实标 sweep
    { id: 'wei', at: 'wei', act: 'roll', needs: ['know:豁口跟轮走'], sweep: true, blind: 1, gives: ['open:尾箱'], flag: 'l4_wei', say: '推过去：豁口经过横木，横木「嗒」地弹进去，小门开了，车还跟着手走' },
    { id: 'xia', at: 'wei', act: 'take', needs: ['open:尾箱'], gives: ['item:车辖'], flag: 'got_xia4', say: '拿车辖' },
    { id: 'on-xia', at: 'lun', act: 'place', needs: ['item:车辖', 'know:空位'], told: true, consumes: ['item:车辖'], gives: ['open:右轮'], flag: 'l4_on_xia4', say: '右轮滚到轴头跟前，按住往里推到底；车辖插进眼口、按到底，垫轴的木楔松下来' },
    { id: 'xie', at: 'lun', act: 'take', needs: ['open:右轮'], gives: ['item:木楔'], flag: 'got_xie4', say: '捡起木楔' },
    { id: 'yao', at: 'jing', act: 'crank', gives: ['know:锤升不住'], say: '空摇一下：锤升、车溜、锤落，瞥见底下的木手' },
    { id: 'sai', at: 'jing', act: 'wedge', needs: ['item:木楔', 'know:锤升不住'], blind: 5, consumes: ['item:木楔'], gives: ['open:挡住'], say: '木楔塞在鼓车轮前', pattern: '跨地点搬运' },
    { id: 'ding', at: 'jing', act: 'crank', needs: ['open:挡住'], gives: ['open:锤到顶'], say: '摇到顶，「嗒」一声停住' },
    { id: 'shou', at: 'jing', act: 'take', needs: ['open:锤到顶'], gives: ['item:木手'], flag: 'got_shou4', say: '拿锤底下的木手' },
    { id: 'on-shou', at: 'ren', act: 'place', needs: ['item:木手', 'know:空位'], told: true, consumes: ['item:木手'], gives: ['open:手指'], flag: 'l4_on_shou4', say: '木手插进袖口' },

    // 两条线碰头
    { id: 'zhuan', at: 'yard', act: 'turn', needs: ['open:右轮', 'open:大轮', 'open:木人轴'], gives: ['know:手跟着乱转'], say: '转指南车：木人转得比车还多' },
    // mechs.mjs chi4：7 种摆法、4 种对，最少 1 下。照实记 blind 2，不算机关思考
    { id: 'mid', at: 'men', act: 'fit', needs: ['open:木人轴', 'know:手跟着乱转'], mech: 'chi4', blind: 2, gives: ['open:指得稳'], flag: 'l4_ren', say: '中间两只取下一只（落在底箱的红布上），再转车，手一直指着窗', pattern: '传动推理' },
    // 对正、挂车不等别的修好：转得动就挂得上，挂着也补得齐（见 DESIGN 第五轮）。这里按最顺的次序写
    { id: 'dui', at: 'yard', act: 'turn', needs: ['open:右轮', 'open:大轮'], gives: ['open:对正'], say: '拖着铜钩往铜环那边转，越近越亮，松手时差得不多就「嗒」一声吸正' },
    { id: 'gua', at: 'yard', act: 'pull', needs: ['open:对正'], gives: ['open:连车'], flag: 'l4_gua', say: '拉下牵杆，铜环套住铜钩；样样齐了，车门、底箱跟着合上，还缺着东西就说缺什么' },
    { id: 'fa', at: 'jing', act: 'release', needs: ['open:连车', 'open:指得稳', 'open:手指', 'open:锤到顶'], gives: ['goal'], flag: 'l4_finale', say: '抽掉木楔：锤往下落，两辆车自己沿着石辙走到东南窗下，手指落进铜口' },
  ],
};
