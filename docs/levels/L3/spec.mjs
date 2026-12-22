// 第三关《天枢》（2026-12-22 重做：修好它）。写法见 ../TEMPLATE/spec.mjs；机关模型在 tools/solver/mechs.mjs「第三关」。
// 上两版存成 spec-old-2026-12-21.mjs（卦轮、卦牌）、spec-old-2026-12-22.mjs（闸杆、三壶量水、对时），它们的机关模型已删，跑不了。
//
// 一句话：师父把水钟拆停了，六样零件都收在它自己身上。装回一样，它多活一截，正好够得到下一样；最后它自己走到天亮。
//
// 装零件一律标 told：空位和零件形状对得上，一眼认得，不算思考步。思考步只有侧门那四根闩。
// 口径：没有一处靠知识，也没有一处要抄线索。要知道的全在机器上看得见：空着的地方缺什么、水面在哪、谁顶着谁、谁带着谁转。
export default {
  id: 'L3',
  name: '天枢',
  status: 'design',
  minutes: '10–15',
  // 一架机器，绕着转；每处凑近看算一个地点
  places: {
    desk: '案面', chou: '座子正面', ce: '座子右侧', men: '木阁侧门', pots: '三只壶', esc: '水轮与画轮', lian: '背后的断链', gate: '顶上的水箱', muren: '木人',
  },
  tools: ['item:lens'],
  start: ['item:lens'],
  keep: ['item:lens'],
  systems: ['联锁', '水运', '修复'],
  links: [
    { from: 'L2', kind: '悬念', what: '第二关结局「第一滴水落进了枢轮的水斗」——之后就没有第二滴：水钟是拆停的；这一关把它修好' },
    { from: 'L1', kind: '工具', what: '透光镜照空位：缺的那件零件的影子浮出来（不照也认得）' },
  ],
  knowledge: {
    空位: { how: '绕机器一圈看见的六处缺口：轮圈少斗、三壶之间空鞍、断链、秃管口、画轮窟窿、辘轳方轴头；短笺说一样没丢，都在它自己身上', theme: '水运仪象台：水力推轮、擒纵、报时' },
  },
  steps: [
    { id: 'slip', at: 'desk', act: 'read', gives: ['know:空位'], flag: 'l3_slip', say: '读短笺：零件一样没丢，都收在它自己身上' },

    // 弯铜管：抽屉在正面，别着它的木栓在右侧面（拉一下，那边跳一下）
    { id: 'tug', at: 'chou', act: 'pull', flag: 'l3_tug', say: '拉抽屉，只动一丝；右侧面的栓跟着一跳' },
    { id: 'peg', at: 'ce', act: 'slide', gives: ['open:木栓'], flag: 'l3_peg', say: '推开挡板，抽掉木栓' },
    { id: 'drawer', at: 'chou', act: 'pull', needs: ['open:木栓'], gives: ['open:抽屉'], flag: 'l3_drawer', say: '回正面拉开抽屉' },
    { id: 'guan', at: 'chou', act: 'take', needs: ['open:抽屉'], gives: ['item:弯铜管'], flag: 'got_guan3', say: '拿弯铜管' },
    { id: 'on-guan', at: 'pots', act: 'place', needs: ['item:弯铜管', 'know:空位'], told: true, consumes: ['item:弯铜管'], gives: ['open:通水'], flag: 'l3_on_guan3', say: '弯管搭在高壶和中壶之间，水流过去' },
    // mechs.mjs float3：一根弯管搭两处，搭法只有两种，来回搬四下必满。照实标 sweep：想明白「浮子要水托」才会去搬，搬起来不用算
    { id: 'float', at: 'pots', act: 'siphon', needs: ['open:通水'], mech: 'float3', sweep: true, gives: ['open:浮子'], say: '来回搬弯管，低壶涨满，浮子把链扣托到壶口', pattern: '以水托物' },
    { id: 'kou', at: 'pots', act: 'take', needs: ['open:浮子'], gives: ['item:铜链扣'], flag: 'got_kou3', say: '拿链扣' },

    // 红水斗：木阁侧门。mechs.mjs gate3：32 态，最少 5 步。先抬金头的闩，抬一档就顶住，还把下面那根横闩也别住了，得先放回去
    {
      id: 'door', at: 'men', act: 'slide', mech: 'gate3', gives: ['open:侧门'], flag: 'l3_door',
      say: '从「金头的闩要抬到顶」倒着推谁挡着谁：下横推到底 → 左竖抬到顶 → 上横推到底 → 下横拉回 → 金头抬到顶', pattern: '联锁',
    },
    { id: 'dou', at: 'men', act: 'take', needs: ['open:侧门'], gives: ['item:红水斗'], flag: 'got_dou3', say: '拿红水斗' },
    { id: 'on-dou', at: 'esc', act: 'place', needs: ['item:红水斗', 'know:空位'], told: true, consumes: ['item:红水斗'], gives: ['open:水轮'], flag: 'l3_on_dou3', say: '补上轮圈的口子，横梁抬平，水轮能转' },
    // 龙头绑在轮肚里：转起来就看见它往上走
    { id: 'head', at: 'esc', act: 'turn', needs: ['open:水轮'], sweep: true, blind: 3, gives: ['item:铜龙头'], flag: 'got_long3', say: '转半圈，把龙头带到轮架上头，取下来' },
    { id: 'on-long', at: 'esc', act: 'place', needs: ['item:铜龙头', 'know:空位'], told: true, consumes: ['item:铜龙头'], gives: ['open:龙口'], flag: 'l3_on_long3', say: '装到水管末端：管里存的两滴水落下来，水轮自己走一格' },

    // 两条线在这里碰头
    { id: 'on-kou', at: 'lian', act: 'place', needs: ['item:铜链扣', 'know:空位'], told: true, consumes: ['item:铜链扣'], gives: ['open:链子'], flag: 'l3_on_kou3', say: '接上断链：转水轮，画轮跟着转' },
    // mechs.mjs wheel3：窟窿要转到最底下。路过就露出后头的画片，照实标 sweep
    { id: 'pian', at: 'esc', act: 'turn', needs: ['open:水轮', 'open:链子'], mech: 'wheel3', sweep: true, gives: ['item:日出画片'], flag: 'got_pian3', say: '把画轮的窟窿转到最底下，从窟窿里取出掉在后头的画片', pattern: '借孔取物' },
    { id: 'on-pian', at: 'esc', act: 'place', needs: ['item:日出画片'], consumes: ['item:日出画片'], gives: ['open:日出'], flag: 'l3_on_pian3', say: '画片补在这个窟窿上' },
    { id: 'man', at: 'esc', act: 'turn', needs: ['open:日出'], gives: ['open:木人'], flag: 'l3_man', say: '日出转到金针底下，木人转过身来' },
    { id: 'bing', at: 'muren', act: 'take', needs: ['open:木人'], gives: ['item:闸柄'], flag: 'got_bing3', say: '拿他手里的闸柄' },
    { id: 'on-bing', at: 'gate', act: 'place', needs: ['item:闸柄', 'know:空位'], told: true, consumes: ['item:闸柄'], gives: ['open:辘轳'], flag: 'l3_on_bing3', say: '闸柄套上辘轳的方轴头' },
    { id: 'sluice', at: 'gate', act: 'crank', needs: ['open:辘轳', 'open:通水'], gives: ['open:蓄水'], flag: 'l3_sluice', say: '摇起闸板，水灌满三壶' },
    { id: 'run', at: 'esc', act: 'pull', needs: ['open:蓄水', 'open:龙口'], gives: ['goal'], flag: 'l3_finale', say: '抽掉系红穗的竹签：水自己走完一天，木人举牌，天亮' },
  ],
};
