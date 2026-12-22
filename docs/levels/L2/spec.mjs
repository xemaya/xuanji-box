// 第二关《玉衡》。2026-12-22：寻星、定时、正极整段换成「月光穿环」（DESIGN 同日条；用户定：不考知识、操作简单）。
// 旧版（点星、定时两环）见 git 历史 ee06ef7；更旧的见 spec-old.mjs：npm run solve -- L2/spec-old
export default {
  id: 'L2',
  name: '玉衡',
  status: 'design',
  minutes: '15–20',
  places: { sphere: '浑仪正中', base: '水趺', table: '高几', rings: '三环' },
  // 镜在这一关是帮手：照三环，看得见月光该走的整条路和三个缺口。不照也解得开。
  tools: ['item:lens'],
  start: ['item:xuanji', 'item:lens'],
  keep: ['item:lens'],
  systems: ['洛书九宫'],
  links: [
    { from: 'L1', kind: '器物', what: '第一关升起的璇玑装回大浑仪空着的那一重，玉衡从它环心玉璧的孔里穿过去——「璇玑玉衡」合成一架仪' },
    { from: 'L1', kind: '悬念', what: '信里「为师平生所见，尽付于汝」——玉衡自己转过去，指住师父当年看见的那颗星，星图上没有它' },
  ],
  knowledge: {
    先校平: { how: '想装璇玑被挡：仪器歪着，旁白「歪的仪，装不正」' },
    注水取平: { how: '水趺槽沿刻字「注水取平」' },
    光过三口: { how: '残页白话写明三道环怎么动、月光要到哪儿；玉衡管身刻着「月过三环，光入玉衡」' },
  },
  steps: [
    // ---- 水趺：校平（旧版的降摩擦全保留：槽沿刻字、一根螺柱只管一读数、金线、拧的手势）
    { id: 'tryCore', at: 'sphere', act: 'use', needs: ['item:xuanji'], gives: ['know:先校平'], say: '想装璇玑，被挡：仪器歪着', flag: 'l2.tried' },
    { id: 'readBase', at: 'base', act: 'look', gives: ['know:注水取平'], say: '槽沿刻字' },
    { id: 'ewer', at: 'table', act: 'take', gives: ['item:ewer'], say: '高几上的水壶' },
    { id: 'pour', at: 'base', act: 'pour', needs: ['item:ewer', 'know:注水取平'], gives: ['open:water'], say: '注水入槽' },
    // 每枚浮标直接指出哪一头高，每根螺柱只管自己——这是校准，不是推理（LESSONS 6.4，不为凑数改回耦合）
    { id: 'level', at: 'base', act: 'twist', needs: ['open:water'], mech: 'screws', told: true, gives: ['open:level'], say: '拧螺柱调平' },

    // ---- 高几：一面九宫盘（汝阴侯墓太乙九宫占盘的形制）。圆盘嵌九块铜牌，方座里有暗屉。第五轮 F 的转盘算具已删。
    // 洛书：规则「纵横十五」刻在天盘沿，凑近时旁白用白话说清（哪条线三块加起来十五，哪条线就亮），摆法要想；没有线索门槛，是机关本身的推理。
    // 反馈：哪条线合十五，那条线的错金亮。开局一二三/四五六/七八九已亮四条过中宫的线（第一轮复核：贪心爬山 2000 次没解开；
    // 第四轮复核另一种爬法——卡住就随手换——50 次内解开约一半，G3 冷玩要看有没有人是爬出来的）。
    {
      id: 'luoshu', at: 'table', act: 'swap', mech: 'luoshu2', gives: ['open:drawer'],
      say: '提起铜牌换位，排成纵横十五；屉开', pattern: '数阵',
    },
    {
      id: 'drawer', at: 'table', act: 'take', needs: ['open:drawer'],
      gives: ['item:yuheng', 'know:光过三口'],
      say: '屉中玉衡（管身刻字）与观星簿残页', flag: 'l2.drawer',
    },

    // ---- 装仪
    { id: 'core', at: 'sphere', act: 'use', needs: ['item:xuanji', 'open:level', 'know:先校平'], gives: ['open:core'], say: '装回璇玑' },
    { id: 'tube', at: 'sphere', act: 'use', needs: ['item:yuheng', 'open:core'], gives: ['open:tube'], say: '玉衡穿过璇玑环心' },

    // ---- 月光穿环：想一步——先对好外环没用，要倒过来从最里面对起，每对好一道换个方向。
    // 顺手的做法（从外往里）一定失败，失败看得见：一去带里面的，外环的缺口就走开，光又断了。
    {
      id: 'moon', at: 'rings', act: 'turn', needs: ['open:tube', 'open:level', 'know:光过三口'], mech: 'moon2',
      gives: ['goal'], say: '抓着外环转：先把内环的缺口送到月光上，反过来送中环，再反过来送外环；三口对齐，光进玉衡', pattern: '联动', flag: 'l2.rings',
    },
  ],
};
