// 第二关《玉衡》重做前的版本（三轮试玩反馈修改之后上线的那一版）。留作对照：npm run solve -- L2/spec-old
export default {
  id: 'L2',
  name: '玉衡（旧版）',
  status: 'redo',
  minutes: '15–20',
  places: { sphere: '浑仪正中', base: '水趺', table: '高几', tube: '窥管', dial: '定时两环' },
  tools: ['item:lens'],
  start: ['item:xuanji', 'item:lens'],
  keep: ['item:lens'],
  systems: ['星官', '节气', '时辰', '北斗'],
  links: [
    { from: 'L1', kind: '器物', what: '第一关升起的璇玑，装回大浑仪空着的那一重' },
    { from: 'L1', kind: '工具', what: '透光镜换了用法：环上的字、天上的星名、只在镜中的客星' },
  ],
  knowledge: {
    先校平: { how: '想装璇玑被挡：仪器歪着' },
    注水取平: { how: '槽沿刻字 + 凑近旁白' },
    正极: { how: '残页：先正其极——衡与轴并，望北辰居中' },
    冬至子时: { how: '玉衡身上的刻字；定时机位的读数牌也直接写着目标' },
    循斗柄: { how: '残页：斗杓东指，循柄而下，先大角，后角宿；唯镜中可见', culture: '「顺着斗柄的弧线找大角、再找角宿」是真实的认星法' },
  },
  steps: [
    { id: 'tryCore', at: 'sphere', act: 'use', needs: ['item:xuanji'], gives: ['know:先校平'], say: '想装璇玑，被挡' },
    { id: 'readBase', at: 'base', act: 'look', gives: ['know:注水取平'], say: '槽沿的字' },
    { id: 'ewer', at: 'table', act: 'take', gives: ['item:ewer'], say: '水壶' },
    { id: 'pour', at: 'base', act: 'pour', needs: ['item:ewer', 'know:注水取平'], gives: ['open:water'], say: '注水' },
    // 每枚浮标直接指出哪一头高，每根螺柱只管自己——这是校准，不是推理
    { id: 'level', at: 'base', act: 'twist', needs: ['open:water'], mech: 'screws', told: true, gives: ['open:level'], say: '拧螺柱调平' },
    { id: 'drawer', at: 'table', act: 'take', needs: ['open:level'], gives: ['item:yuheng', 'know:正极', 'know:冬至子时', 'know:循斗柄'], say: '玉衡与残页' },
    { id: 'core', at: 'sphere', act: 'use', needs: ['item:xuanji', 'open:level', 'know:先校平'], gives: ['open:core'], say: '装璇玑' },
    { id: 'tube', at: 'sphere', act: 'use', needs: ['item:yuheng', 'open:core'], gives: ['open:tube'], say: '穿玉衡' },
    // 残页明说「望北辰居中」，镜下星名直接标着北辰
    { id: 'pole', at: 'tube', act: 'drag', needs: ['open:tube', 'item:lens', 'know:正极'], told: true, gives: ['open:pole'], say: '北辰入准星' },
    // 读数牌上同时写着现值和目标，点字直达
    { id: 'clock', at: 'dial', act: 'turn', needs: ['open:pole', 'know:冬至子时'], mech: 'clock2', told: true, gives: ['open:time'], say: '定冬至子时' },
    { id: 'seek', at: 'tube', act: 'drag', needs: ['open:time', 'item:lens', 'know:循斗柄', 'know:冬至子时'], gives: ['goal'], say: '循斗柄找角南客星', pattern: ['寻路', '工具二用'] },
  ],
};
