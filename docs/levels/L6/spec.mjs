// 第六关《律吕》（2026-12-24 重做：修好它）。写法见 ../TEMPLATE/spec.mjs；机关模型在 tools/solver/mechs.mjs「第六关」。
// 上两版存成 spec-old-2026-12-22.mjs（律数、五声）、spec-old-2026-12-24.mjs（钟、管、星），它们的逻辑已删，只作记录。
//
// 一句话：一架自己会奏的钟，哑了。热气推叶轮，叶轮带鼓身，鼓身上的金钉拨杆，杆牵绳，绳动槌，槌敲钟，钟响管里飞灰。
//         五样零件收在它自己身上，一样一样装回去；借西窗的日光把炉子点着，它自己奏完一曲。
//
// 装零件一律标 told：空位和零件形状对得上，一眼认得，不算思考步。思考步只有理绳。
// 口径：没有一处靠知识，也没有一处要抄线索。要知道的全在机器上看得见：谁牵着谁、谁顶着谁、哪儿空着。
export default {
  id: 'L6',
  name: '律吕',
  status: 'build',
  minutes: '10–15',
  // 一台机器，左右绕着看；每处凑近看算一个地点
  places: { kou: '大钟钟口', shou: '兽头', sheng: '拨杆和绳', gu: '鼓身', lu: '炉子和叶轮', an: '案面', gou: '架尾空钩' },
  tools: ['item:lens'],
  start: ['item:lens'],
  // 交接契约：只交透光镜。师父的铜管结局时立在案心，可以拿到眼前看，不进物品栏
  keep: ['item:lens'],
  systems: ['编钟', '走马灯', '修复'],
  links: [
    { from: 'L5', kind: '悬念', what: '第五关的字条「若忘其时，试问黄钟」；结局管里的字条：「冬至那天夜半……最高的那根管，黄钟，自己飞起了灰」' },
    { from: 'L2', kind: '悬念', what: '师父星图上没有的那颗星：灰连成的星缺最后一笔' },
    { from: 'L5', kind: '器物', what: '第五关拿日光照字，这一关拿日光点火：凹面的铜镜把光缩成一点' },
  ],
  knowledge: {
    空位: { how: '绕机器看一圈，五处空着：叶轮少一片叶、架尾空钩、第三口钟没有槌、最底下一行钉只有一个方眼、小铜架空着圆圈', theme: '走马灯：热气推叶轮（宋人已有）；阳燧取火（周代已有）；候气：气到灰飞' },
    该牵谁: { how: '每根杆的正后头是哪口钟，看得见；三根绳本来就是直的，做个样子' },
  },
  steps: [
    // 哑钟
    { id: 'cloth', at: 'kou', act: 'pull', gives: ['open:红布'], flag: 'l6_cloth', say: '最大的钟是闷的；拽住钟口垂着的红布往下拉' },
    { id: 'ye', at: 'kou', act: 'take', needs: ['open:红布'], gives: ['item:铜叶'], flag: 'got_ye6', say: '布里裹着一片铜叶' },
    { id: 'on-ye', at: 'lu', act: 'place', needs: ['item:铜叶', 'know:空位'], told: true, consumes: ['item:铜叶'], gives: ['open:叶轮'], flag: 'l6_on_ye6', say: '插进叶轮的豁口，叶轮摆平，不再擦炉沿' },
    { id: 'look', at: 'gu', act: 'look', gives: ['know:空位', 'know:该牵谁'], say: '推一下鼓身：哪儿空着、哪儿顶着，当场看得见' },

    // 兽头
    { id: 'horns', at: 'shou', act: 'pry', gives: ['open:兽嘴'], flag: 'l6_horn_r', say: '两只角都往外扳开，下巴落下来' },
    { id: 'qing', at: 'shou', act: 'take', needs: ['open:兽嘴'], gives: ['item:玉磬'], flag: 'got_qing6', say: '取出玉磬' },
    { id: 'on-qing', at: 'gou', act: 'hang', needs: ['item:玉磬', 'know:空位'], told: true, consumes: ['item:玉磬'], gives: ['open:灰'], flag: 'l6_on_qing6', say: '挂上空钩：磬自己一响，第八根管的灰全冲了出来' },
    { id: 'ding', at: 'an', act: 'take', needs: ['open:灰'], gives: ['item:金钉'], flag: 'got_ding6', say: '管口露出一枚金钉，抽出来' },
    { id: 'on-ding', at: 'gu', act: 'place', needs: ['item:金钉', 'know:空位'], told: true, consumes: ['item:金钉'], gives: ['open:七行钉'], flag: 'l6_on_ding6', say: '插进最底下一行的方眼' },

    // 理绳。mechs.mjs cords6：24 种挂法，最少对调 3 次
    { id: 'cords', at: 'sheng', act: 'swap', needs: ['know:该牵谁'], mech: 'cords6', gives: ['open:绳直'], pattern: '理线', say: '绳头挂在杆尾的小钩上：把绞着的四根一次一次对调，理到根根都直' },

    // 鼓身转得动了
    { id: 'door', at: 'gu', act: 'spin', needs: ['open:叶轮', 'open:绳直'], sweep: true, gives: ['open:小门'], flag: 'l6_door', say: '推着鼓身转半圈，背面的小门到了面前，拉开' },
    { id: 'chui', at: 'gu', act: 'take', needs: ['open:小门'], gives: ['item:木槌'], flag: 'got_chui6', say: '拿木槌' },
    { id: 'on-chui', at: 'sheng', act: 'place', needs: ['item:木槌', 'know:空位'], told: true, consumes: ['item:木槌'], gives: ['open:七支槌'], flag: 'l6_on_chui6', say: '装到第三口钟前的铜套里' },
    { id: 'ring', at: 'gu', act: 'spin', needs: ['open:叶轮', 'open:绳直', 'open:七支槌', 'open:七行钉'], sweep: true, gives: ['open:铜钮'], say: '转满一圈，七口都响过，案心的铜钮升到顶' },
    { id: 'sui', at: 'an', act: 'take', needs: ['open:铜钮'], gives: ['item:凹铜镜'], flag: 'got_sui6', say: '拿下铜钮底下托着的凹铜镜' },
    { id: 'on-sui', at: 'lu', act: 'place', needs: ['item:凹铜镜', 'know:空位'], told: true, consumes: ['item:凹铜镜'], gives: ['open:折光'], flag: 'l6_on_sui6', say: '装到小铜架上：炉口一片淡光' },
    { id: 'fire', at: 'lu', act: 'slide', needs: ['open:折光', 'open:叶轮'], sweep: true, gives: ['open:灰星'], flag: 'l6_fire', say: '推着小铜架，光缩成一个白点：冒烟、起火' },
    // 它自己奏完一曲，灰一笔一笔连成星，置 flag l6_star；星亮着，等人动手
    { id: 'trace', at: 'an', act: 'trace', needs: ['open:灰星'], told: true, gives: ['open:铜钮松'], flag: 'l6_loose', say: '缺的那一笔：从缺口一头的管脚往对面描，走到一半就散，接不上。描过一次（或直接点铜钮），案心的铜钮往上顶起一点' },
    { id: 'lift', at: 'an', act: 'pull', needs: ['open:铜钮松'], told: true, gives: ['goal'], flag: 'l6_finale', say: '提起案心松开的铜钮：师父的铜管跟着升起来，镜头经过玉磬，磬上的星缺着同一笔' },
  ],
};
