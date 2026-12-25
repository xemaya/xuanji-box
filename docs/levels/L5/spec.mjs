// 第五关《昭明》（2026-12-24 重做：修好它）。写法见 ../TEMPLATE/spec.mjs；机关模型在 tools/solver/mechs.mjs「第五关」。
// 上一版（八面镜子挪光斑）存成 spec-old-2026-12-22.mjs，它的机关模型已删，跑不了。
//
// 一句话：师父的镜奁没收好、卡住了。一层层打开，把折着的镜架立起来，托上透光镜；正午光一照，镜背的花影落进盖里，整只奁自己全开。
//
// 装零件一律标 told：空位和零件形状对得上，一眼认得，不算思考步。思考步是右侧板那道沟，和当中那只抽屉别着最下面那只。
// 口径：没有一处靠知识，也没有一处要抄线索。要知道的全在器物上看得见：空着的地方缺什么、谁顶着谁、闩还露着几截。
export default {
  id: 'L5',
  name: '昭明',
  status: 'build',
  minutes: '10–15',
  // 一件器物，绕着转；每处凑近看算一个地点
  places: { desk: '镜案', ding: '盖顶', zheng: '正面', you: '右侧', zuo: '左侧', pan: '浅盘和镜架', ying: '看光的地方', gai: '盖里' },
  tools: ['item:lens'],
  start: ['item:lens'],
  keep: ['item:lens'],
  systems: ['联锁', '光学', '修复'],
  links: [
    { from: 'L1', kind: '工具', what: '透光镜：镜背铸着一只飞鸟。这一关它先当钥匙（背面压进盖顶的窝），最后上镜架照日头' },
    { from: 'L4', kind: '悬念', what: '第四关结局的光照进书斋，日头往正午走' },
  ],
  knowledge: {
    空位: { how: '绕奁一圈看见的：盖顶圆窝、门缝里的断舌、左侧板空着的环座、没有钮的抽屉、镜架的榫窝和空槽', theme: '镜奁、撑架、荷叶托都是古物里有的' },
  },
  steps: [
    // 盖顶这条线
    { id: 'petals', at: 'ding', act: 'place', needs: ['item:lens'], told: true, gives: ['open:花瓣'], flag: 'l5_petals', say: '透光镜背面朝下压进盖顶的窝，正反一合，四片花瓣翻开' },
    { id: 'lid', at: 'ding', act: 'pull', needs: ['open:花瓣'], gives: ['open:盖'], flag: 'l5_lid', say: '掀盖' },
    { id: 'yu', at: 'pan', act: 'take', needs: ['open:盖'], gives: ['item:圆玉'], flag: 'got_yu5', say: '拿浅盘当中的圆玉' },
    { id: 'on-yu', at: 'zheng', act: 'place', needs: ['item:圆玉', 'know:空位'], told: true, consumes: ['item:圆玉'], gives: ['open:门钮'], flag: 'l5_on_yu5', say: '圆玉嵌进门缝的空窝，接上两根断舌' },
    { id: 'doors', at: 'zheng', act: 'turn', needs: ['open:门钮'], gives: ['open:门'], flag: 'l5_doors', say: '圆玉转半圈，两扇门往外荡开' },

    // 右侧板这条线。mechs.mjs zhu5：34 个格点，通路 18 格，六条短死路
    { id: 'look', at: 'desk', act: 'look', gives: ['know:空位'], say: '绕着看一圈：哪儿空着、哪儿卡着' },
    { id: 'right', at: 'you', act: 'slide', mech: 'zhu5', gives: ['open:右格'], flag: 'l5_right', say: '拖着铜珠走沟：闩短一截就是走对了，进了死路就退回岔口', pattern: '以果验因' },
    { id: 'huan', at: 'you', act: 'take', needs: ['open:右格'], gives: ['item:提环'], flag: 'got_huan5', say: '拿铜提环' },
    { id: 'on-huan', at: 'zuo', act: 'place', needs: ['item:提环', 'know:空位'], told: true, consumes: ['item:提环'], gives: ['open:双环'], flag: 'l5_on_huan5', say: '提环扣上左侧板空着的环座' },
    { id: 'left', at: 'zuo', act: 'pull', needs: ['open:双环'], gives: ['open:左格'], flag: 'l5_left', say: '两只环一起提，左侧板抽下来' },
    { id: 'niu', at: 'zuo', act: 'take', needs: ['open:左格'], gives: ['item:铜钮'], flag: 'got_niu5', say: '拿铜钮' },

    // 门里三只抽屉
    { id: 'upper', at: 'zheng', act: 'pull', needs: ['open:门'], gives: ['open:上屉'], flag: 'l5_upper', say: '拉开最上面那只' },
    { id: 'cheng', at: 'zheng', act: 'take', needs: ['open:上屉'], gives: ['item:撑杆'], flag: 'got_cheng5', say: '拿撑杆' },
    { id: 'on-niu', at: 'zheng', act: 'place', needs: ['item:铜钮', 'open:门', 'know:空位'], told: true, consumes: ['item:铜钮'], gives: ['open:中屉钮'], flag: 'l5_on_niu5', say: '铜钮插进当中那只抽屉的方眼' },
    { id: 'middle', at: 'zheng', act: 'pull', needs: ['open:中屉钮'], gives: ['open:挡条'], flag: 'l5_middle', say: '拉开当中那只：架在它耳朵上的挡条没了托，嗒地落下去', pattern: '联锁' },
    { id: 'lower', at: 'zheng', act: 'pull', needs: ['open:挡条'], gives: ['open:下屉'], flag: 'l5_lower', say: '最下面那只让开了' },
    { id: 'heye', at: 'zheng', act: 'take', needs: ['open:下屉'], gives: ['item:荷叶托'], flag: 'got_heye5', say: '拿荷叶托' },

    // 镜架：两条线在这里碰头
    { id: 'on-cheng', at: 'pan', act: 'place', needs: ['item:撑杆', 'open:盖'], told: true, consumes: ['item:撑杆'], gives: ['open:架'], flag: 'l5_on_cheng5', say: '撑杆插进榫窝，镜架翻起来立住' },
    { id: 'on-heye', at: 'pan', act: 'place', needs: ['item:荷叶托', 'open:盖'], told: true, consumes: ['item:荷叶托'], gives: ['open:托'], flag: 'l5_on_heye5', say: '荷叶托推进镜架下沿的槽，叶子展开' },
    { id: 'turn', at: 'desk', act: 'turn', needs: ['open:架', 'open:托'], sweep: true, gives: ['open:朝日'], say: '推着矮圆座转五格，一格一响，奁一层层合回去，脸朝着日头' },
    { id: 'put', at: 'pan', act: 'place', needs: ['open:托', 'item:lens'], told: true, gives: ['open:托镜'], say: '透光镜搁上荷叶托' },
    { id: 'tilt', at: 'ying', act: 'slide', needs: ['open:朝日', 'open:托镜'], sweep: true, gives: ['open:影'], say: '按着镜架往下拖，影子从房梁滑到竹帘、盖沿，滑进盖里的圆盘；拖过头会掉到盘下头，再拖回来' },
    { id: 'spin', at: 'ying', act: 'turn', needs: ['open:影'], sweep: true, gives: ['open:花影'], flag: 'l5_bloom', say: '影子里的鸟是倒着的：镜子在荷叶托上转，鸟跟着转，两只爪子踩上银枝就吸住，奁自己全开' },
    { id: 'note', at: 'gai', act: 'read', needs: ['open:花影'], gives: ['goal'], flag: 'l5_finale', say: '读盖子当中师父那一条，收回透光镜' },
  ],
};
