// 第三关《漏刻》重做前的版本（2026-12-08 之前上线的那一版）。留作对照：npm run solve -- L3/spec-old
export default {
  id: 'L3',
  name: '漏刻（旧版）',
  status: 'redo',
  minutes: '10–15',
  places: { clep: '漏刻', desk: '案面', box: '匣顶' },
  tools: ['item:lens'],
  start: ['item:lens'],
  keep: ['item:lens'],
  knowledge: {
    箭藏: { how: '铭牌：箭凡三截，月之所照，箭之所藏' },
    六站: { how: '透光镜下案面圈出月光一夜的六站' },
  },
  steps: [
    { id: 'spout', at: 'clep', act: 'tap', gives: ['open:spout'], say: '拨回月壶龙口（水洒在外面，一眼可见）' },
    { id: 'pin', at: 'clep', act: 'pull', gives: ['open:pin'], say: '抽铜销' },
    { id: 'run', at: 'clep', act: 'twist', needs: ['open:spout', 'open:pin'], gives: ['open:running'], say: '摇水轮走时辰' },
    { id: 'plaque', at: 'clep', act: 'look', needs: ['open:running'], gives: ['know:箭藏'], say: '箭到亥头，读铭牌' },
    { id: 'trail', at: 'desk', act: 'lens', needs: ['item:lens', 'open:running'], gives: ['know:六站'], say: '镜下看月光六站' },
    // 一路摇过去，月光在案上挪，停在哪件东西上一眼可见
    { id: 'aim2', at: 'clep', act: 'twist', needs: ['open:running', 'know:箭藏'], mech: 'hour3', sweep: true, gives: ['open:moonWeight'], say: '停在亥，月照镇尺' },
    { id: 'seg2', at: 'desk', act: 'take', needs: ['open:moonWeight'], gives: ['item:seg2'], say: '镇尺即中截' },
    { id: 'fit2', at: 'clep', act: 'use', needs: ['item:seg2'], consumes: ['item:seg2'], gives: ['open:seg2'], say: '接中截' },
    { id: 'aim3', at: 'clep', act: 'twist', needs: ['open:seg2', 'know:箭藏'], mech: 'hour3', sweep: true, gives: ['open:moonBox'], say: '停在子，月照匣顶' },
    { id: 'seg3', at: 'box', act: 'take', needs: ['open:moonBox'], gives: ['item:seg3'], say: '匣顶升起末截' },
    { id: 'fit3', at: 'clep', act: 'use', needs: ['item:seg3'], consumes: ['item:seg3'], gives: ['open:seg3'], say: '接末截' },
    { id: 'dawn', at: 'clep', act: 'twist', needs: ['open:seg3'], gives: ['goal'], say: '走到卯' },
  ],
};
