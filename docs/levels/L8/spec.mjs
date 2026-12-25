// 第八关《尘封》（终章，2026-12-24 重做：修好它）。写法见 ../TEMPLATE/spec.mjs；规则在 src/game/level8/logic.ts，机关模型在 tools/solver/mechs.mjs「第八关」，整关走遍在 play.mjs。
// 上一版（看月走一夜、铜人托镜、铜盘对星）存成 spec-old-2026-12-22.mjs，它的机关模型已删，跑不了。
//
// 一句话：匣底还有一层，空着六个座。前六关的六件器物各肯再动一次，交出一件信物；嵌回去一件，匣子多活一截，带开下一座；六件齐了，把顶上歪着的星转正，满屋一起动。
//
// 终章是重逢，也是一场小考（2026-12-24 第二轮）：空座只说缺口长什么样，是哪件器物要自己认；到了跟前，用一次它那一关学会的一手，信物才出来；
// 最后把满天的星转到铜钉上，自己看出哪一颗底下没有钉。
// 没有一处靠知识，没有一处要抄线索。认不出来也不会卡住：同一座再点一次，镜头转过去；手法不对，器物照常应一下。
/** 取信物：先认出是哪件器物（缺口的样子就是线索），再用一次它那一关的手法。试别的不坏事，所以照实写 blind 是六件里挑一件 */
const trip = (id, at, act, name, flag, how) => [
  { id: `act-${id}`, at, act, needs: ['know:还有一层', `know:缺${name}`], blind: 6, gives: [`open:${name}`], flag: `l8_act_${flag}`, say: how, pattern: '看形认物' },
  { id: `take-${id}`, at, act: 'take', needs: [`open:${name}`], gives: [`item:${name}`], flag: `got_${flag}`, say: `拿${name}，镜头带着回到匣子跟前` },
];
export default {
  id: 'L8',
  name: '尘封',
  status: 'build',
  minutes: '10–15',
  places: {
    xia: '匣', nan: '匣底正面', dong: '匣底东面', xi: '匣底西面', bei: '匣底北面', ding: '匣顶',
    hunyi: '浑仪', shuizhong: '水钟', che: '指南车', lian: '镜奁', zhong: '钟架', ren: '铜人',
  },
  tools: ['item:lens'],
  start: ['item:lens', 'item:木心'],
  keep: [],
  systems: ['修复', '重逢'],
  links: [
    { from: 'L1', kind: '器物', what: '还是那只匣子、那把钥匙；底座从它长出来，做工一样' },
    { from: 'L2', kind: '器物', what: '浑仪的龙交出火珠；藻顶上最亮的那颗客星，就是第二关星图里没有的那一颗' },
    { from: 'L3', kind: '器物', what: '水钟的木人举出满月画片' },
    { from: 'L4', kind: '器物', what: '指南车车尾底箱里那只用剩的齿轮' },
    { from: 'L5', kind: '器物', what: '镜奁里的玉鸟' },
    { from: 'L6', kind: '器物', what: '钟架升起金钉；满屋一起动的时候，奏的是第六关那一曲' },
    { from: 'L7', kind: '器物', what: '木心还给铜人，它解下护心镜递过来' },
    { from: 'L1', kind: '工具', what: '透光镜最后一次用：放上匣顶，月光穿过它，把满天的星照上藻顶' },
  ],
  knowledge: {
    还有一层: { how: '师父信末那行朱笔：匣底还有一层，物各归位，匣自合' },
    缺用剩的齿轮: { how: '匣底正面一根空着的圆轴，左右两只轮子挨不着' },
    缺满月画片: { how: '西面圆盘上一圈月亮，最底下缺一片；是满的那一片' },
    缺火珠: { how: '东面一圈小铜爪围着一个圆窝' },
    缺玉鸟: { how: '北面莲花心里一个鸟形的凹印（火珠嵌回去，莲花才开）' },
    缺金钉: { how: '正面右边滑板后头一个小方眼，后头露着带刺的铜筒' },
    钉和光点: { how: '抬头看：藻顶本来就嵌着铜钉，月光打上去的星和它们是同一幅图，错开一个角度' },
  },
  steps: [
    { id: 'xin', at: 'xia', act: 'read', gives: ['know:还有一层'], say: '案头的信，末行朱笔这时才看得清' },
    { id: 'yao', at: 'xia', act: 'turn', told: true, needs: ['know:还有一层'], gives: ['open:底座', 'know:缺用剩的齿轮', 'know:缺满月画片', 'know:缺火珠'], flag: 'l8_key', say: '拧锁上的钥匙：匣脚伸长，匣子升起来，露出六个空座' },

    // 正面左：用剩的齿轮。套上轴，按着推到底，再转一圈多，右边的滑板让开
    ...trip('chi', 'che', 'push', '用剩的齿轮', 'chi8', '把车往前推一把：鼓一响，锁舌跳开，底箱弹出来'),
    { id: 'on-chi', at: 'nan', act: 'push', needs: ['open:底座', 'item:用剩的齿轮'], told: true, consumes: ['item:用剩的齿轮'], gives: ['open:轮系'], flag: 'l8_on_chi8', say: '齿轮套上空轴，按着推到底，三只咬上' },
    { id: 'gear', at: 'nan', act: 'turn', needs: ['open:轮系'], sweep: true, gives: ['open:方眼', 'know:缺金钉'], flag: 'l8_gear', say: '顺着转一圈多，右边那块滑板跟着让开' },

    // 西面：满月画片。插进缺口，盘子转半圈，满月停进小窗，银线绕过墙角带开正面大圆座
    ...trip('yue', 'shuizhong', 'dial', '满月画片', 'yue8', '拨画轮，让满月停在指针底下：木人把那一片举到牌上'),
    { id: 'on-yue', at: 'xi', act: 'push', needs: ['open:底座', 'item:满月画片'], told: true, consumes: ['item:满月画片'], gives: ['open:月盘'], flag: 'l8_on_yue8', say: '画片从底下插进缺口' },
    { id: 'moon', at: 'xi', act: 'dial', needs: ['open:月盘'], mech: 'pan8', sweep: true, gives: ['open:大圆座'], flag: 'l8_moon', say: '满月转到最顶上的小窗里：月光顺着银线绕到正面，大圆座的盖子开了' },

    // 东面：火珠。按进圆窝，铜钉灯一盏盏走到北面，铜莲花开
    ...trip('zhu', 'hunyi', 'turn', '火珠', 'zhu8', '转内环，缺口转到最底下，火珠滚出来'),
    { id: 'on-zhu', at: 'dong', act: 'push', needs: ['open:底座', 'item:火珠'], told: true, consumes: ['item:火珠'], gives: ['open:铜莲', 'know:缺玉鸟'], flag: 'l8_on_zhu8', say: '火珠按进圆窝：一圈灯绕着匣底走到北面，铜莲花开了' },

    // 北面：玉鸟
    ...trip('niao', 'lian', 'lift', '玉鸟', 'niao8', '掀开盖子，玉鸟卧在镜架上'),
    { id: 'on-niao', at: 'bei', act: 'push', needs: ['open:铜莲', 'item:玉鸟'], told: true, consumes: ['item:玉鸟'], gives: ['open:鸟叫'], flag: 'l8_on_niao8', say: '玉鸟卧进凹印，叫了一声' },

    // 正面右：金钉
    ...trip('ding', 'zhong', 'knock', '金钉', 'ding8', '敲最大的那口钟：黄钟管喷灰，塞在管口的金钉蹦出来'),
    { id: 'on-ding', at: 'nan', act: 'push', needs: ['open:方眼', 'item:金钉'], told: true, consumes: ['item:金钉'], gives: ['open:音筒'], flag: 'l8_on_ding8', say: '金钉按进方眼：带刺的小铜筒转起来，弹的是钟架那一曲' },

    // 正面当中：护心镜。先还心
    { id: 'heart', at: 'ren', act: 'place', needs: ['item:木心', 'know:还有一层'], told: true, consumes: ['item:木心'], gives: ['open:有心'], flag: 'l8_heart', say: '木心还给铜人' },
    { id: 'act-jing', at: 'ren', act: 'give', needs: ['open:有心'], told: true, gives: ['open:护心镜'], flag: 'l8_act_jing8', say: '它自己解下护心镜，递过来' },
    { id: 'take-jing', at: 'ren', act: 'take', needs: ['open:护心镜'], gives: ['item:护心镜'], flag: 'got_jing8', say: '拿护心镜' },
    { id: 'on-jing', at: 'nan', act: 'push', needs: ['open:大圆座', 'item:护心镜'], told: true, consumes: ['item:护心镜'], gives: ['open:倒龙'], flag: 'l8_on_jing8', say: '护心镜放进大圆座，镜边的亮珠朝着底下' },
    { id: 'lock', at: 'nan', act: 'twist', needs: ['open:倒龙'], sweep: true, gives: ['open:镜托'], flag: 'l8_lock', say: '拧半圈，亮珠落进座顶的缺口，四根铜栓咬住；匣顶张开，升起一只镜托' },

    // 六件齐了：镜子、把星转正、满屋一起动、合匣、点灯
    { id: 'lens', at: 'ding', act: 'place', needs: ['open:镜托', 'open:鸟叫', 'open:音筒', 'open:铜莲', 'open:轮系', 'item:lens'], told: true, consumes: ['item:lens'], gives: ['open:星图', 'know:钉和光点'], flag: 'l8_lens', say: '透光镜放上镜托：月光把星打上藻顶，和铜钉错开一百一十二度' },
    { id: 'sky', at: 'ding', act: 'spin', needs: ['open:星图', 'know:钉和光点'], mech: 'xing8', sweep: true, gives: ['open:满屋'], flag: 'l8_star', say: '转镜托的环，光点落到铜钉上：全都压着钉，只剩一颗底下没有。它亮起来，六件器物一起动' },
    { id: 'feng', at: 'ding', act: 'press', needs: ['open:满屋'], told: true, gives: ['open:合匣'], flag: 'l8_feng', say: '月亮快过去了，点那颗星、镜托或匣子：匣子落回去，四面圆门合上' },
    { id: 'deng', at: 'xia', act: 'light', needs: ['open:合匣'], told: true, gives: ['goal'], flag: 'l8_finale', say: '点案头那支蜡烛' },
  ],
};
