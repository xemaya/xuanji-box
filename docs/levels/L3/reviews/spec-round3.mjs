// 【存档，跑不了】第三轮（水运仪象台第一版）的 spec，复核见 round3.md。esc3 模型已从 mechs.mjs 删掉。
// 第三关（重做，G1 第三轮）：水运仪象台小样。漏刻两轮存档在 reviews/（spec-round1.mjs、spec-round2.mjs，跑不了）；旧版：npm run solve -- L3/spec-old
// 写法见 ../TEMPLATE/spec.mjs；机关模型在 tools/solver/mechs.mjs「第三关（重做，G1 第三轮）」（G1 先写常量，G2 改成从 src/game/level3/logic.ts import）。
//
// 一句话：冬至夜半，案角那具水运仪象台小样落下第一滴水就停了。玩家要放水、平水、拨正擒纵、排好司辰木人、报出「那一夜」的干支，
//         让它自己从夜半走到平旦——木人举起「平旦」，钟响。
//
// 口径（METHOD 四·2「常识也算解法」，2026-12-08 用户定）：玩家脑子里的常识（时辰别名、干支次序）写在 start 里；
// 复核判「试得出来」只假设完全不懂这套知识的人。机关自身的焦点（全翻、整十、中点、当场松开）照查，blind 的注释里写了。
export default {
  id: 'L3',
  name: '水运',
  status: 'design',
  minutes: '20–25',
  // 小样一座，三个近观机位：水路（天池闸、三壶、枢轮）、擒纵（天关、天锁、格叉、枢权）、木阁（司辰机轮、顶层时牌）
  places: { armil: '浑仪', desk: '案面', window: '窗棂', water: '小样·水路', esc: '小样·擒纵', ge: '小样·木阁' },
  tools: ['item:lens'],
  start: ['item:lens', 'know:时辰别名', 'know:干支'],
  keep: ['item:lens'],
  systems: ['水运', '时辰', '易卦', '干支', '朔望'],
  links: [
    { from: 'L2', kind: '知识', what: '「冬至·夜半」：第二关定下的那一刻；这一关是子时之始、日柱所在，也是《冬至吟》说的「子之半」' },
    { from: 'L2', kind: '器物', what: '浑仪两环还咬在「冬至·子」上：回头看它，就是「那一刻」的凭据' },
    { from: 'L2', kind: '悬念', what: '第二关结局「落下了第一滴水」——落进的是这具小样枢轮的第一只水斗；这一关让它接着走' },
    { from: 'L1', kind: '工具', what: '透光镜照出木阁楹上的《冬至吟》和司辰机轮上隐着的十二辰位' },
  ],
  knowledge: {
    时辰别名: {
      how: '玩家的常识：夜半、鸡鸣、平旦、日出、食时、隅中、日中、日昳、晡时、日入、黄昏、人定，按太阳一天的行程排',
      culture: '十二时辰的别名，子时称夜半、寅时称平旦、午时称日中',
    },
    干支: { how: '玩家的常识：六十甲子的次序（甲子、乙丑……）', culture: '干支纪日、纪时' },
    冬至夜半: { how: '回看浑仪：两环咬在「冬至·子」（第二关结局也说过）', culture: '夜半即子时' },
    辰位: { how: '镜照司辰机轮：十二个牌座上隐着十二辰（第一关隐图同一种墨）' },
    冬至吟: {
      how: '镜照木阁楹柱：邵雍《冬至吟》「冬至子之半，天心无改移。一阳初动处，万物未生时……此言如不信，更请问庖羲」',
      culture: '冬至一阳生，十二消息卦中子为复卦（初爻阳、上五阴）；「初」是自下而上第一爻；庖羲即伏羲，画八卦者',
    },
    朔: { how: '钞本里师父的历日，十二个月各记朔日干支；冬至在十一月：「十一月朔，癸酉」', culture: '冬至所在之月为十一月（子月）' },
    五鼠遁: {
      how: '钞本同页抄着五鼠遁歌诀「甲己还加甲，乙庚丙作初，丙辛从戊起，丁壬庚子居，戊癸何方发，壬子是真途」',
      culture: '由日干推子时之干：丁日、壬日的子时是庚子',
    },
    望: { how: '窗棂里的月亮正圆、正在中天（夜半中天的满月就是望）', culture: '月望在十五；历家日始夜半，这一个夜半就是望日之始' },
  },
  steps: [
    // ---- 开局并行
    { id: 'armilLook', at: 'armil', act: 'look', gives: ['know:冬至夜半'], say: '回看浑仪：冬至·子' },
    { id: 'book', at: 'desk', act: 'take', gives: ['item:钞本', 'know:五鼠遁'], say: '案上钞本：师父的历日十二个月，末页抄着五鼠遁歌诀' },
    // 历日十二个月各记一个朔日；要先知道那夜是冬至（在十一月），才找得到要的那一条。找到了就是照读，记 told
    { id: 'calendar', at: 'desk', act: 'read', needs: ['item:钞本', 'know:冬至夜半'], told: true, gives: ['know:朔'], say: '翻到十一月：「十一月朔，癸酉」' },
    { id: 'moon', at: 'window', act: 'look', gives: ['know:望'], say: '窗棂里一轮满月，正在中天' },
    { id: 'lensPoem', at: 'ge', act: 'lens', needs: ['item:lens'], gives: ['know:冬至吟'], say: '镜照木阁楹柱：《冬至吟》' },
    { id: 'lensWheel', at: 'ge', act: 'lens', needs: ['item:lens'], gives: ['know:辰位'], say: '镜照司辰机轮：十二牌座隐着子丑寅卯……' },

    // ---- 水路：放水、平水
    // 天池闸六爻，按闸钮才验（mechs.mjs gua3）。开局和复卦差 4 根、不是它的反面；不懂消息卦的人 64 种里没有可依的焦点。
    {
      id: 'gua', at: 'water', act: 'flip', needs: ['know:冬至吟'], mech: 'gua3',
      gives: ['open:天池'], say: '闸上六爻翻成复卦（一阳在下）：天池放水', pattern: '诗文转图',
    },
    // 三壶平水（mechs.mjs fluid3）：33 态、最少 8 步、要用一次「月→日」往上流；有复原，没有死局
    {
      id: 'pots', at: 'water', act: 'siphon', needs: ['open:天池'], mech: 'fluid3',
      gives: ['open:平水'], say: '挂渴乌、放星壶，平水壶停在准线：龙口匀匀地滴进水斗', pattern: '连通器',
    },

    // ---- 擒纵：手拨枢轮走到空斗对龙口，各件归位（mechs.mjs esc3）：160 态、最少 7 步
    {
      id: 'esc', at: 'esc', act: 'set', needs: ['open:平水'], mech: 'esc3',
      gives: ['open:擒纵'], say: '先咬天锁，借满斗的冲劲两格两格走，再托格叉、挂枢权', pattern: '副作用排序',
    },
    { id: 'chain', at: 'esc', act: 'hang', needs: ['open:擒纵'], gives: ['open:天梯'], say: '天梯链挂上枢轮轴和天柱' },

    // ---- 木阁：司辰木人。十二块名牌散在阁底，排进十二个牌座，合上阁门才验。
    // blind：不懂别名的人，十二块牌、十二个座，12! ≈ 4.8 亿；辰位不照出来，连从哪一座起都不知道。
    { id: 'chou', at: 'ge', act: 'take', gives: ['item:名牌'], say: '阁底散着十二块司辰名牌' },
    {
      id: 'names', at: 'ge', act: 'place', needs: ['item:名牌', 'know:时辰别名', 'know:辰位'], consumes: ['item:名牌'], blind: 479001600,
      gives: ['open:名轮'], say: '夜半归子、鸡鸣归丑、平旦归寅……十二名牌各归其辰', pattern: '序列',
    },

    // ---- 顶层时牌：报「那一夜」的干支。日柱 60 × 时干 10 = 600，按下才验（mechs.mjs date3）。
    // 癸酉朔 + 望（十五，朔后十四日）→ 丁亥；丁日子时 → 庚子。答案不是甲、不是整十；开局停在甲子、甲。
    {
      id: 'date', at: 'ge', act: 'turn', needs: ['know:朔', 'know:望', 'know:干支', 'know:五鼠遁', 'know:冬至夜半'], mech: 'date3',
      gives: ['open:时牌'], say: '日柱拨到丁亥、时干拨到庚：顶层时牌「丁亥日 · 庚子时」', pattern: '换算',
    },

    // ---- 走起来
    {
      id: 'run', at: 'esc', act: 'twist', needs: ['open:天梯', 'open:名轮', 'open:时牌'], gives: ['goal'],
      say: '松开天关：枢轮一斗一斗走，木人举夜半、鸡鸣……走到平旦，钟响，窗外发白',
    },
  ],
};
