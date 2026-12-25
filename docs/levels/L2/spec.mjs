// 第二关《玉衡》（2026-12-24 重做：修好它）。写法见 ../TEMPLATE/spec.mjs；机关模型在 tools/solver/mechs.mjs「第二关」。
// 上几版存成 spec-old.mjs、spec-old-2026-12-22.mjs（九宫盘、暗屉、推外环穿月光），后一份的机关模型已删，跑不了。
//
// 一句话：浑仪歪着，三道环锁死，零件都收在它自己身上。扶正它，一道环一道环地修活；最后月光穿过三环，它自己转出那一夜的天。
//
// 装零件一律标 told：空位和零件形状对得上，一眼认得，不算思考步。
// 口径：没有一处靠知识，也没有一处要抄线索。谁锁着谁、谁带着谁、珠子在哪，一摇就看见。
export default {
  id: 'L2',
  name: '玉衡',
  status: 'build',
  minutes: '10–15',
  // 一件器物，绕着转；每处凑近看算一个地点
  places: {
    table: '高几', base: '水趺', door: '立柱小门', core: '环心', head: '北边轴头', rings: '三环', shut: '闭嘴的龙', four: '第四条龙', tray: '承盘底下',
  },
  tools: ['item:lens'],
  start: ['item:xuanji', 'item:lens'],
  keep: ['item:lens'],
  systems: ['校平', '联锁', '修复'],
  links: [
    { from: 'L1', kind: '器物', what: '第一关升起的璇玑，正是极轴断掉的那一截；玉衡再穿过它环心的玉璧——「璇玑玉衡」合成一架仪' },
    { from: 'L1', kind: '工具', what: '透光镜照空位：缺的那件零件的影子浮出来（不照也认得）' },
    { from: 'L1', kind: '悬念', what: '信里「为师平生所见，尽付于汝」——玉衡自己转过去，指住师父当年看见的那颗星，星图上没有它' },
  ],
  knowledge: {
    空位: { how: '绕浑仪一圈看见的六处：环心断着、轴头光着、一条龙手里空着、银销头上的小环、内环的空卡口、干的水槽', theme: '浑仪：水趺取平、六合仪、三辰仪、四游仪' },
    注水取平: { how: '水趺槽沿刻字「注水取平」，四枚浮标沉在槽底' },
  },
  steps: [
    { id: 'look', at: 'table', act: 'look', gives: ['know:空位'], say: '绕着看一圈：它歪着，三道环推不动，好几处空着' },
    { id: 'on-xuanji', at: 'core', act: 'place', needs: ['item:xuanji', 'know:空位'], told: true, consumes: ['item:xuanji'], gives: ['open:环心'], flag: 'l2_on_xuanji', say: '璇玑接上断掉的那截极轴，内环一松，荡两下停住' },

    // 扶正它。每根螺柱只管自己那一头：是校准，不是推理
    { id: 'ewer', at: 'table', act: 'take', gives: ['item:ewer'], flag: 'got_ewer', say: '案角的水壶' },
    { id: 'pour', at: 'base', act: 'pour', needs: ['item:ewer'], consumes: ['item:ewer'], gives: ['open:水', 'know:注水取平'], flag: 'l2_water', say: '灌水，浮标浮起来' },
    { id: 'level', at: 'base', act: 'twist', needs: ['open:水', 'know:注水取平'], mech: 'screws', told: true, gives: ['open:柱门'], flag: 'l2_level', say: '拧螺柱调平：铅坠离开门扣，小圆门自己弹开，月光落到外环上' },
    { id: 'bing', at: 'door', act: 'take', needs: ['open:柱门'], gives: ['item:曲柄'], flag: 'got_bing2', say: '拿曲柄' },
    { id: 'on-bing', at: 'head', act: 'place', needs: ['item:曲柄', 'know:空位'], told: true, consumes: ['item:曲柄'], gives: ['open:曲柄'], flag: 'l2_on_bing2', say: '曲柄套上轴头：摇得动内环了，里头有东西骨碌碌滚' },
    // 珠子在内环肚里，永远在最低处：想明白要转的是缺口，不是珠子。mechs.mjs pearl2
    { id: 'zhu', at: 'rings', act: 'crank', needs: ['open:曲柄', 'open:环心'], mech: 'pearl2', gives: ['item:火珠'], flag: 'got_zhu2', say: '把内环的缺口摇到最底下，珠子露出来', pattern: '借孔取物' },
    { id: 'on-zhu', at: 'four', act: 'place', needs: ['item:火珠', 'know:空位'], told: true, consumes: ['item:火珠'], gives: ['open:外环'], flag: 'l2_on_zhu2', say: '火珠压沉这一头，那头的爪子翘起来，松开外环' },

    // 闭嘴的那条龙
    { id: 'jaw', at: 'shut', act: 'twist', gives: ['open:龙嘴'], flag: 'l2_jaw', say: '拧它托着的青珠，龙须一翘，嘴张开' },
    { id: 'gou', at: 'shut', act: 'take', needs: ['open:龙嘴'], gives: ['item:铜钩'], flag: 'got_gou2', say: '取铜钩' },
    { id: 'on-gou', at: 'rings', act: 'place', needs: ['item:铜钩', 'know:空位'], told: true, consumes: ['item:铜钩'], gives: ['open:钩住'], flag: 'l2_on_gou2', say: '钩住银销的小环' },
    { id: 'pin', at: 'rings', act: 'pull', needs: ['open:钩住'], gives: ['open:中环'], flag: 'l2_pin', say: '拔出银销，中环落下来晃几晃' },

    // 两条线在这里碰头。mechs.mjs tongue2
    { id: 'tongue', at: 'rings', act: 'crank', needs: ['open:曲柄', 'open:环心', 'open:中环'], mech: 'tongue2', gives: ['open:铜舌'], flag: 'l2_tongue', say: '摇内环，顶着中环走，把中环的缺口送到铜舌上头，铜舌弹起来', pattern: '联动' },
    { id: 'heng', at: 'tray', act: 'slide', needs: ['open:铜舌'], gives: ['item:玉衡'], flag: 'got_heng2', say: '从承盘底下抽出玉衡' },
    { id: 'on-heng', at: 'core', act: 'place', needs: ['item:玉衡', 'open:环心', 'know:空位'], told: true, consumes: ['item:玉衡'], gives: ['open:玉衡'], flag: 'l2_on_heng2', say: '玉衡穿过璇玑，两头落进内环的卡口' },

    // 月光穿环：想一步——先对里面的没用，要从最外面那道对起，每对好一道就往回摇。mechs.mjs moon2
    { id: 'moon', at: 'rings', act: 'crank', needs: ['open:玉衡', 'open:外环', 'open:中环', 'open:柱门'], mech: 'moon2', gives: ['goal'], flag: 'l2_rings', say: '先把外环的缺口送进月光里，退回来对中环，最后对内环：光一道一道往里进，照进玉衡', pattern: '联动' },
  ],
};
