// 第一关《璇玑匣》的依赖图。这是质量基准：tools/solver/bar.mjs 的门槛从这一份算出来。
// 写法见 ../TEMPLATE/spec.mjs。机关的状态模型在 tools/solver/mechs.mjs，数据来自 src/game/puzzles/logic.ts。
//
// 2026-12-08 按诚实复核改过（reviews/calibration-spec-review.md，用户定「按第一关重定」）：
//   reread → told（镜下藏字自动发亮，怎么做信和镜铭都明写）；peek / teeth / keyhole 合成一步、told（齿形画在钥孔里）；
//   rings → sweep（隐图随环转，字摆正那一环就对了）；shell → sweep（接通的甲片会亮会响）；
//   两处 culture 拿掉也解得开，改成 theme（主题，不计入「文化即解法」）；systems 同理清空。
//   2026-12-22 天盘小改：三环同一条规则，接上就亮、就锁住；星名和无关星线去掉。
//   诚实地算，第一关是 2 个思考步（lock、gears）。它让人惊艳靠的是步数以外的东西，见 METHOD「第一关真正的长处」。
export default {
  id: 'L1',
  name: '启椟',
  status: 'shipped',
  minutes: '15–25',
  places: { desk: '案头', S: '朱雀面', E: '青龙面', W: '白虎面', N: '玄武面', T: '匣顶天盘' },
  tools: ['item:lens'],
  start: [],
  keep: ['item:lens', 'item:xuanji'],
  // 解法依赖的知识体系（跨关比较「知识」新旧用）
  systems: [], // 北斗、成语是主题，不是解法（复核：拿掉也解得开）
  // 第一关没有前作，不需要 links
  knowledge: {
    镜照: { how: '信末「汝得此匣，当以镜照之」' },
    镜铭: { how: '屉中短笺：持以观匣，隐者自现；字迹、暗纹、锁中机括皆不能遁' },
    斗转星移: { how: '透光镜下重读信，四字发亮', theme: '成语「斗转星移」；北斗、星移本身就是全关的主题' },
    齿形: { how: '透光镜下看钥孔，照出锁里四根簧销的长短' },
    连星成斗: { how: '朱雀笺画着三道环上接好的样子，盘心、盘边那两颗星不动', theme: '北斗七星的形状、斗口两星指向北辰' },
  },
  steps: [
    { id: 'letter', at: 'desk', act: 'take', gives: ['item:letter', 'know:镜照'], say: '读师父的信' },
    { id: 'drawer', at: 'S', act: 'slide+twist', gives: ['open:drawer'], say: '拨开两闩、拧旋钮' },
    { id: 'lens', at: 'S', act: 'take', needs: ['open:drawer'], gives: ['item:lens', 'know:镜铭'], say: '透光镜与短笺' },
    { id: 'reread', at: 'inv', act: 'look', needs: ['item:lens', 'item:letter', 'know:镜照', 'know:镜铭'], told: true, gives: ['know:斗转星移'], say: '镜下重读信', pattern: '隐字照现' },
    { id: 'lock', at: 'E', act: 'turn', needs: ['know:斗转星移'], mech: 'lock', gives: ['open:sealE'], say: '四字转轮锁', pattern: '跨地点搬运' },
    { id: 'nicheE', at: 'E', act: 'take', needs: ['open:sealE'], gives: ['item:crank', 'item:gearS'], say: '曲柄、小齿轮' },
    { id: 'gears', at: 'W', act: 'drag', needs: ['item:gearS'], mech: 'gears', gives: ['open:train'], say: '腾挪齿轮接通轮系', pattern: '传动推理' },
    { id: 'crank', at: 'W', act: 'crank', needs: ['open:train', 'item:crank'], consumes: ['item:crank'], gives: ['open:sealW'], say: '装曲柄摇开' },
    { id: 'nicheW', at: 'W', act: 'take', needs: ['open:sealW'], gives: ['item:key', 'item:jadeA'], say: '星钥、半块玉' },
    { id: 'shell', at: 'N', act: 'tap', mech: 'shell', sweep: true, gives: ['open:sealN'], say: '转龟甲接蛇纹（接通的甲片会亮，跟着亮走就通）', pattern: '路径接通' },
    { id: 'nicheN', at: 'N', act: 'take', needs: ['open:sealN'], gives: ['item:jadeB'], say: '另半块玉' },
    { id: 'peek', at: 'S', act: 'look', needs: ['item:lens', 'know:镜铭'], gives: ['know:齿形'], say: '镜下看钥孔：齿形就画在里面' },
    { id: 'teeth', at: 'S', act: 'tap', needs: ['item:key', 'know:齿形'], mech: 'key', told: true, consumes: ['item:key'], gives: ['open:sealS'], say: '照着钥孔里的齿形调钥、插钥', pattern: ['工具二用', '回访'] },
    { id: 'nicheS', at: 'S', act: 'take', needs: ['open:sealS'], gives: ['know:连星成斗'], say: '朱雀笺' },
    { id: 'jade', at: 'inv', act: 'combine', needs: ['item:jadeA', 'item:jadeB'], consumes: ['item:jadeA', 'item:jadeB'], gives: ['item:jade'], say: '两半合璧' },
    { id: 'rings', at: 'T', act: 'turn', needs: ['open:sealE', 'open:sealW', 'open:sealN', 'open:sealS', 'item:lens', 'know:连星成斗'], mech: 'rings', sweep: true, gives: ['open:heart'], say: '镜下转三环，从盘心、盘边两颗不动的星把线接起来（接上的一环变金、锁住）', pattern: '对位拼合' },
    { id: 'finale', at: 'T', act: 'place', needs: ['open:heart', 'item:jade'], consumes: ['item:jade'], gives: ['goal', 'item:xuanji'], say: '玉璧入天心' },
  ],
};
