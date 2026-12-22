// 第六关《律吕》（2026-12-22 重做：钟、管、星）。写法见 ../TEMPLATE/spec.mjs；设计见 DESIGN.md 开头一节。
// 上一版（律数、三分损益、五声）存成 spec-old-2026-12-22.mjs。
//
// 一句话：敲钟，圆案上十二根高矮不同的铜管里有一根飞灰。照谱架上六道槽的长短找出六声，灰在案面上连成半颗星；
//         抽屉里的玉磬刻着整颗星，照同样的步幅把它接完。
//
// 口径：用户 2026-12-21「可以难，但不能说有很多知识非要用户知道才能玩」。没有一个字、一个数要认；
// 钟和管的对应是看见的（敲了就飞灰），不算思考；要动脑的只有「每一笔跨得一样大，剩下的照着跨」。
export default {
  id: 'L6',
  name: '律吕',
  status: 'design',
  minutes: '8–14',
  // 三件器物同在一个机位里；圆案另有一个从上往下看的近观
  places: { rack: '钟磬架', qi: '圆案', pu: '谱架' },
  tools: ['item:lens'],
  start: ['item:lens'],
  // 交接契约：只交透光镜（第七关不要物品）。师父的铜管结局时立在案心，可以拿到眼前看，不进物品栏。
  keep: ['item:lens'],
  systems: ['编钟', '星形'],
  links: [
    { from: 'L5', kind: '悬念', what: '第五关的字条「若忘其时，试问黄钟」；结局管里的字条：「冬至那天夜半……最高的那根管，黄钟，自己飞起了灰」' },
    { from: 'L2', kind: '悬念', what: '师父星图上没有的那颗星：「我抬起头，看见一颗不认识的星。翻遍星图，没有它」；圆案上的星缺最后一笔' },
  ],
  knowledge: {
    钟管: { how: '敲一声，对应的那根管口喷灰；敲过的声，点那根管，管它的钟会亮', culture: '候气：律管里塞葭灰，气至则灰飞（《续汉书·律历志》）' },
    双音: { how: '每口钟两边各有一只金鸟，敲它飞灰的是另一根管', culture: '一钟双音：西周中期以后的甬钟，用侧鼓的小鸟纹标出第二个音' },
    槽: { how: '谱架上六道竖槽，长短不一；灰在槽里升到那根管的高度，一样高才留下' },
    整星: { how: '玉磬上错金刻着一颗十二个尖的星，缺最后一笔；圆案上已经有前五笔', culture: '隔八相生：从黄钟起每次隔同样的律数，走遍十二律而不能还原（《吕氏春秋·音律》《后汉书·律历志》）' },
  },
  steps: [
    { id: 'strike', at: 'rack', act: 'strike', gives: ['know:钟管'], say: '敲一口钟：圆案上一根管飞灰，灰在谱架亮着的槽里升起来' },
    { id: 'panel', at: 'pu', act: 'look', gives: ['know:槽'], say: '谱架上六道槽，长短不一，亮着的那道在等一样高的灰' },
    { id: 'side', at: 'rack', act: 'strike', gives: ['know:双音'], say: '敲小鸟：换了一根管飞灰' },
    // 照槽找管：一声一判，错了不罚，十二声里挨个敲也填得满。照实标 sweep：算操作，不算思考步
    { id: 'pu', at: 'rack', act: 'strike', needs: ['know:钟管', 'know:双音', 'know:槽'], sweep: true, gives: ['open:抽屉'], flag: 'l6_shu', say: '照六道槽的长短敲出六声（三声在小鸟上）：灰在案面上连成半颗星，抽屉弹开' },
    { id: 'qing', at: 'pu', act: 'take', needs: ['open:抽屉'], gives: ['item:qing', 'know:整星'], flag: 'l6_qing_got', say: '拿起玉磬：上面刻着整颗星' },
    { id: 'hang', at: 'rack', act: 'hang', needs: ['item:qing'], consumes: ['item:qing'], gives: ['open:qing'], flag: 'l6_qing', say: '挂到架尾的空钩上' },
    // 接星：blind = 剩下六根没碰过的管，对的前缀会留下，挨个试最多 6+5+4+3+2+1 = 21 句
    {
      id: 'star', at: 'rack', act: 'strike', needs: ['open:qing', 'know:整星', 'know:钟管', 'know:双音'], blind: 21,
      gives: ['goal'], pattern: '步幅', flag: 'l6_sheng',
      say: '看出每一笔跨过同样多的管子，照着再走六笔，把星接完',
    },
    // 结局是演出，不是一步：星缺最后一笔；案心的铜钮升起，是师父的铜管。演完置 flag l6_finale。
  ],
};
