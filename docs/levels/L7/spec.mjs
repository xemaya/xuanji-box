// 第七关《机心》（2026-12-24 重做：修好它）。写法见 ../TEMPLATE/spec.mjs；规则在 src/game/level7/logic.ts，机关模型在 tools/solver/mechs.mjs「第七关」。
// 上一版（合会、流注、捧手、废心）存成 spec-old-2026-12-22.mjs，它的机关模型已删，跑不了。
//
// 一句话：铜人散了，胸膛敞着，五脏不见了；五脏都藏在它自己身上。装回一件它多一样本事，再用这样本事够到下一件；凑齐，它自己舞起来，舞到只差一臂停住，那一臂由人托上去。
//
// 装零件一律标 told：槽的形状和零件对得上，一眼认得，不算思考步。
// 口径：没有一处靠知识，也没有一处要抄线索。要知道的全在它身上看得见：哪个槽空着、谁压着谁、手差多远够不着、龙断在哪里。
export default {
  id: 'L7',
  name: '机心',
  status: 'build',
  minutes: '10–15',
  // 一具铜人，绕着转；每处凑近看算一个地点
  places: {
    xiong: '胸腹', yao: '裙前', houyao: '后腰', bei: '背后', tou: '幞头', bi: '左臂', shou: '右手', jiao: '脚下', jing: '护心镜', wu: '漆屏前',
  },
  tools: ['item:lens'],
  start: ['item:lens'],
  keep: ['item:lens', 'item:木心'],
  systems: ['修复', '叠压', '借力'],
  links: [
    { from: 'L6', kind: '器物', what: '它唱的是第六关照谱架敲出来的头一句，唱的时候北墙的钟磬自己应着响；斜阳也是第六关那一盏，结局时落下去' },
    { from: 'L3', kind: '悬念', what: '水钟上报时的木人、第四关引路的木人，都出自这尊铜人的样式' },
    { from: 'L1', kind: '工具', what: '透光镜照空位：缺的那件零件的影子浮出来（不照也认得）' },
  ],
  knowledge: {
    空位: { how: '绕着看见的七处空：胸腹里五个形状不同的槽、帽子右边的插孔、半握着的右手', theme: '《列子·汤问》偃师造倡：「废其心，则口不能言；废其肝，则目不能视；废其肾，则足不能步」' },
    勾着板边: { how: '脾装上，它反手够到背后，手指勾住背板的边一拽，板颤一下，缝里漏出光，停在那儿等', theme: '它的手是活的，只差有人搭一把' },
  },
  steps: [
    { id: 'look', at: 'xiong', act: 'read', gives: ['know:空位'], say: '胸扇敞着，五个槽都空着' },

    // 肾：玉环就挂在正面，拉一下裙门就开
    { id: 'qun', at: 'yao', act: 'pull', gives: ['open:裙门'], flag: 'l7_qun', say: '往下拉腰前的玉环，正面的裙甲像门一样弹开' },
    { id: 'shen', at: 'yao', act: 'take', needs: ['open:裙门'], gives: ['item:木肾'], flag: 'got_shen7', say: '拿挂在两腿中间的木肾' },
    { id: 'on-shen', at: 'xiong', act: 'place', needs: ['item:木肾', 'know:空位'], told: true, consumes: ['item:木肾'], gives: ['open:抬脚'], flag: 'l7_on_shen7', say: '装肾：它身子一挺，抬起右脚' },
    { id: 'shan', at: 'jiao', act: 'take', needs: ['open:抬脚'], gives: ['item:折扇'], flag: 'got_shan7', say: '脚底下的浅槽里躺着折扇；一拿走，脚咣地放下来' },
    { id: 'on-shan', at: 'shou', act: 'place', needs: ['item:折扇', 'know:空位'], told: true, consumes: ['item:折扇'], gives: ['open:持扇'], flag: 'l7_on_shan7', say: '扇递到右手里：唰地张开，扇两下' },

    // 脾：mechs.mjs jia7。只有一条掀法，点错的一下，压着它的那片自己翘起来亮一道边，照实标 sweep
    { id: 'jia', at: 'bi', act: 'lift', mech: 'jia7', sweep: true, gives: ['open:护臂'], flag: 'l7_jia', say: '最上面那片正对着人：掀开一片，整圈转过来一片，下一片自己微微翘起；四下掀完，后两下各带着边上那片', pattern: '叠压' },
    { id: 'pi', at: 'bi', act: 'take', needs: ['open:护臂'], gives: ['item:木脾'], flag: 'got_pi7', say: '拿嵌在里头的木脾' },
    { id: 'on-pi', at: 'xiong', act: 'place', needs: ['item:木脾', 'know:空位'], told: true, consumes: ['item:木脾'], gives: ['open:活手', 'know:勾着板边'], flag: 'l7_on_pi7', say: '装脾：十指张一下，六片甲自己扣上，右手反到背后勾住板边' },

    // 后腰的铜条：一物两用，抽出来腰带就松，插到帽子上是翅
    { id: 'chi', at: 'houyao', act: 'pull', gives: ['item:帽翅', 'open:松带'], flag: 'got_chi7', say: '抽掉后腰带扣上横插的铜条，腰带一松' },
    { id: 'on-chi', at: 'tou', act: 'place', needs: ['item:帽翅', 'know:空位'], told: true, consumes: ['item:帽翅'], gives: ['open:双翅'], flag: 'l7_on_chi7', say: '铜条原来是右边的帽翅：两翅一平，头正过来' },
    { id: 'mao', at: 'tou', act: 'lift', needs: ['open:双翅'], gives: ['open:帽盖'], flag: 'l7_mao', say: '捏住翅尖往上扳，帽盖掀开', pattern: '杠杆' },
    { id: 'gan', at: 'tou', act: 'take', needs: ['open:帽盖'], gives: ['item:木肝'], flag: 'got_gan7', say: '头顶小铜碗里拿木肝' },
    { id: 'on-gan', at: 'xiong', act: 'place', needs: ['item:木肝', 'know:空位'], told: true, consumes: ['item:木肝'], gives: ['open:开眼'], flag: 'l7_on_gan7', say: '装肝：玉眼亮出两道光，低头看自己胸口' },

    // 肺：手是它的，腰带得你先松
    { id: 'bei', at: 'bei', act: 'pull', needs: ['open:活手', 'know:勾着板边', 'open:松带'], gives: ['open:背板'], flag: 'l7_bei', say: '点或拖它勾着的手、背板都行，它接着拉开；腰带没松时只多开一条缝，又弹回去', pattern: '借力' },
    { id: 'fei', at: 'bei', act: 'take', needs: ['open:背板'], gives: ['item:木肺'], flag: 'got_fei7', say: '拿木肺；它自己把背板推上' },
    { id: 'on-fei', at: 'xiong', act: 'place', needs: ['item:木肺', 'know:空位'], told: true, consumes: ['item:木肺'], gives: ['open:喘气'], flag: 'l7_on_fei7', say: '装肺：胸口一起一伏，护心镜跟着一鼓一收，两圈松开' },

    // 心：mechs.mjs jing7。144 种摆法，最少 2 步：先外后里
    { id: 'jing', at: 'jing', act: 'dial', needs: ['open:喘气'], mech: 'jing7', gives: ['open:镜盒'], flag: 'l7_he', say: '外圈带着里圈走，里圈自己走：先对外圈再对里圈，盘龙接上，盒盖弹开', pattern: '同心圈' },
    { id: 'xin', at: 'jing', act: 'take', needs: ['open:镜盒'], gives: ['item:木心七'], flag: 'got_xin7', say: '拿护心镜里的木心' },
    { id: 'on-xin', at: 'xiong', act: 'place', needs: ['item:木心七', 'know:空位'], told: true, consumes: ['item:木心七'], gives: ['open:出声'], flag: 'l7_on_xin7', say: '装心：金线走遍全身，喉咙里哼出声来' },

    // 凑齐：它自己合上、转身、舞一段，舞到只差一臂停住
    { id: 'ju', at: 'wu', act: 'drag', needs: ['open:出声', 'open:开眼', 'open:持扇', 'open:喘气', 'open:活手', 'open:抬脚'], gives: ['open:合影'], flag: 'l7_wu', say: '托着拿扇的手往上举，屏上的影子跟着走，和描线合住，整圈亮起来', pattern: '影子' },
    { id: 'take', at: 'xiong', act: 'take', needs: ['open:合影'], gives: ['goal', 'item:木心'], flag: 'l7_finale', say: '舞罢胸口又开：取出木心，歌断了，它朝西窗伸出手，日落' },
  ],
};
