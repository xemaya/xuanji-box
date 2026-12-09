// 已砍（2026-12-09，G1 关口评审不通过；用户定第四关回去做指南车，地动仪留作后面的灵感）。为什么见同目录 README.md。
// 第四关《地动》依赖图（G1，2026-12-09）。跑：npm run solve -- cut-L4-didong
// 设计见 DESIGN.md；诚实条件（每一步归类靠的前提）只以 DESIGN 为准，这里的注释是摘要。
// 机关：复位 reset4、承盘九州图 L4_MAP 都在 tools/solver/mechs.mjs 第四关一节（G2 改成 import）。
export default {
  id: 'cut-L4c',
  name: '地动（已砍）',
  status: 'cut',
  minutes: '20–25',
  places: {
    ta: '窗下矮榻（地动仪、承盘九州图）',
    desk: '书案（候簿、铜规、州郡躔次抄本）',
    armil: '浑仪（第二关，东侧高几）',
  },
  tools: ['item:lens'],
  start: ['item:lens'],
  keep: ['item:lens'],
  systems: ['分野', '二十八宿', '地动', '驿传'],
  links: [
    { from: 'L2', kind: '器物', what: '浑仪出力：分野推出的宿度，要把四游仪拨到赤道环上那一度，晨光才穿过环上的小孔，镜下见师父留的纹样' },
    { from: 'L3', kind: '悬念', what: '第三关走到天亮；这一关开局，师父的地动仪前几夜动过、没复位；晨光（第三关结局的窗光）是浑仪小孔透光的光源' },
    { from: 'L1', kind: '工具新用法', what: '透光镜照进樽身镂空的篆纹，看见里面的都柱、八道和樽内壁的刻字' },
  ],
  knowledge: {
    吐丸: { how: '东北那只蟾蜍口里含着一丸（直给方向）' },
    樽内: { how: '举透光镜斜照樽身镂空：都柱倒向东北、东北道滑块顶出、锁环落着；樽内壁刻「欲启尊盖，先求震所，以宿度志于仪」' },
    候簿: { how: '书案上的候簿：前页抄张衡验陇西；师父自记四条旧事（方向、几日、哪一等递、震在何郡）和这一次（东北、二日、急脚递、所候之地不写）' },
    郡: { how: '铜规张到图心—赵郡（急脚递一日），沿东北龙的视线往外步两步，落在平原', culture: '宋代驿传三等递，各有日行里数；计里画方' },
    躔次: { how: '书案上师父抄的《晋书·天文志·州郡躔次》：按宿的先后分组，每郡「入某宿几度」', culture: '星土分野' },
    纹: { how: '四游仪拨到危十一度，晨光穿过赤道环那一孔，镜下浮出一枚纹样（樽盖二十四纹之一）' },
  },
  steps: [
    { id: 'kan', at: 'ta', act: 'look', gives: ['know:吐丸'], say: '东北那只蟾蜍口里含着一丸；樽盖周密无际，盖沿一圈二十四纹，推不动' },
    { id: 'zhao', at: 'ta', act: 'reflect', needs: ['item:lens'], gives: ['know:樽内', 'open:樽内'], say: '镜照樽身镂空：都柱倒向东北；内壁刻「欲启尊盖，先求震所，以宿度志于仪」' },
    { id: 'hou', at: 'desk', act: 'read', gives: ['know:候簿'], say: '候簿：北·一日·急脚递·赵郡；西·一日·马递·河南；东南·一日·步递·陈留；南·二日·马递·汝南。这一次：东北，二日，急脚递' },
    { id: 'gui', at: 'desk', act: 'take', gives: ['item:铜规'], say: '书案上一把铜规（分规）' },
    { id: 'chao', at: 'desk', act: 'read', gives: ['know:躔次'], say: '师父抄的州郡躔次' },
    // 远近：东北扇面 14 枚郡钉、14 种宿度；量错递落在清河（昴毕）、东平（角亢氐）。不读候簿只知道东北，要逐枚查抄本、去浑仪拨、举镜——blind 14。
    {
      id: 'ding', at: 'ta', act: 'measure', needs: ['know:吐丸', 'know:候簿', 'item:铜规'], blind: 14,
      gives: ['know:郡'], say: '同是急脚递，一日的路就是图心到赵郡；铜规张到这一段，沿东北龙的视线步两步，落在平原', pattern: '以已知推未知',
    },
    // 宿度：查抄本、在标了宿名的赤道环上拨，照做（op，不计数）。要 樽内 那句才知道去浑仪。
    {
      id: 'fen', at: 'armil', act: 'aim', told: true, needs: ['know:郡', 'know:躔次', 'know:樽内', 'item:lens'],
      gives: ['know:纹'], say: '平原入危十一度；四游仪拨到危宿长线后第十一格，晨光穿过环上小孔，镜下浮出一枚纹样',
    },
    // 启盖：把盖沿二十四纹转到镜下那一枚对着东北龙。纹样是带过来的现成答案，照实 told（不计数）。不知道纹样，盲试 24、没有逐步反馈。
    { id: 'kai', at: 'ta', act: 'rotate', told: true, needs: ['know:纹'], blind: 24, gives: ['open:盖'], say: '盖沿转到那一纹对着东北龙，樽盖松开' },
    // 施关复位：reset4（837 态、最少 8 步、乱拨约 0.3%）。点子两个：先挡对面、先定柱再拔挡。
    { id: 'fu', at: 'ta', act: 'reset', needs: ['open:盖', 'open:樽内'], mech: 'reset4', gives: ['open:复位'], say: '提锁环、西南道插挡销、推回东北道滑块，插定柱销、拔挡销，落环、拔定柱' },
    { id: 'zhuang', at: 'ta', act: 'load', needs: ['open:复位'], gives: ['open:丸'], say: '铜丸装回东北龙口' },
    { id: 'zhong', at: 'ta', act: 'close', needs: ['open:丸'], gives: ['goal'], say: '合上樽盖，八龙衔丸' },
  ],
};
