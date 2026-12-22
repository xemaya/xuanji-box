import type { L3Env } from './env3';
import { jiazi, L3_FLAG, L3_ITEM, SHUO_11 } from './logic';

const MONTH = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
const ZHONGQI = ['雨水', '春分', '谷雨', '小满', '夏至', '大暑', '处暑', '秋分', '霜降', '小雪', '冬至', '大寒'];
/** 月大三十、月小二十九：单月大、双月小（只为前后各月的朔日排得通，十一月癸酉朔是定的） */
const LEN = MONTH.map((_, i) => (i % 2 === 0 ? 30 : 29));

/** 各月朔日在六十甲子里的序：从十一月癸酉往前后推 */
function shuo(): number[] {
  const s = Array(12).fill(0);
  s[10] = SHUO_11;
  for (let m = 9; m >= 0; m--) s[m] = (((s[m + 1] - LEN[m]) % 60) + 60) % 60;
  s[11] = (s[10] + LEN[10]) % 60;
  return s;
}

const line = (m: number, sh: number[]) => `${MONTH[m]}　${jiazi(sh[m])}朔　中气${ZHONGQI[m]}`;

/** 钞本四页：历日上、下，日录，末页歌诀。日录冬至那一条是隐墨（⟦⟧：镜下才显） */
export function bookPages(): { label: string; title: string; body: string; sign?: string }[] {
  const sh = shuo();
  return [
    { label: '历日 · 上', title: '历 日', body: ['日以夜半为始。朔者，初一。', ...[0, 1, 2, 3, 4, 5].map((m) => line(m, sh))].join('\n') },
    { label: '历日 · 下', title: '历 日', body: ['朔者，初一。', ...[6, 7, 8, 9, 10, 11].map((m) => line(m, sh))].join('\n') },
    {
      label: '日录',
      title: '日 录',
      body: [
        '十月廿三　雪。换天梯链三节。',
        '十一月初二　枢轮试水，斗斗皆匀。',
        '十一月初九　削黄杨十二牌。',
        // 隐墨一行不超过竖排一列放得下的字数：以前「初|成」「开|泰」被拆到两列
        '⟦十一月十五日，冬至。⟧',
        '⟦是夜丁亥，时加庚子。⟧',
        '⟦夜半，小样初成，月轮当空。⟧',
        '⟦一阳来复，待其走到平旦，⟧',
        '⟦当见开泰。⟧',
        '十一月十八　风。',
      ].join('\n'),
    },
    {
      // 2026-12-21 用户定：十二消息卦的次序直接抄在钞本里，玩家认名字、对牌座，不再自己推长消
      label: '消息卦',
      title: '十二消息卦',
      // 竖排一列放不下四对，拆成六列（否则「大壮」会被折到下一列）
      body: [
        '一阳自下而生，一阴自上而消。',
        '子 复　丑 临',
        '寅 泰　卯 大壮',
        '辰 夬　巳 乾',
        '午 姤　未 遁',
        '申 否　酉 观',
        '戌 剥　亥 坤',
      ].join('\n'),
      sign: '自子至亥',
    },
    {
      label: '末页',
      title: '五 鼠 遁',
      body: ['一日一干支，六十日一周。', '甲乙丙丁戊己庚辛壬癸', '子丑寅卯辰巳午未申酉戌亥', '甲己还加甲，', '乙庚丙作初，', '丙辛从戊起，', '丁壬庚子居，', '戊癸何方发，', '壬子是真途。'].join('\n'),
      sign: '日干起子时',
    },
  ];
}

/**
 * 钞本：点物品栏里的钞本就翻开（几页、上面一排页签）。
 * 翻到「历日 · 下」记 calendar（照读）；举着透光镜看「日录」记 diary（那一夜、开泰）。
 */
export function setupBook(env: L3Env) {
  const { ctx, has, active } = env;
  const { state, hud, sfx, inv } = ctx;
  const pages = bookPages();
  let at = has(L3_FLAG.diary) ? 2 : 0;
  let open = -1;
  const show = (i: number) => {
    at = i;
    open = i;
    if (i === 1 && !has(L3_FLAG.calendar) && active()) state.set(L3_FLAG.calendar);
    const p = pages[i];
    return hud.showNote({ title: p.title, body: p.body, sign: p.sign }, { labels: pages.map((q) => q.label), at: i, go: (j) => void show(j) });
  };
  inv.readers.set(L3_ITEM.book, () => {
    sfx.paper();
    void show(at).then(() => (open = -1));
  });
  let told = false;
  return {
    update: () => {
      if (open !== 2 || !hud.noteOpen || !ctx.lensOn || !active()) return;
      if (!has(L3_FLAG.diary)) state.set(L3_FLAG.diary);
      if (!told) {
        told = true;
        sfx.bell(1046.5, 0.06, 0, 2);
      }
    },
  };
}
