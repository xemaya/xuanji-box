import type { ItemDef } from '../items';
import { L5_ITEM } from './logic';
import { buildMasterMirror } from './mirrors5';

/**
 * 第五关拿在手里的东西：师父的两面镜子（从镜台上取下来、或从屏座抽屉里拿起来时才进物品栏）。
 * 名字照 logic.ts 的 mirrorName：铜镜、昭明镜。说明里不点「透不透光」，也不说该放哪（诚实条件 1、5）。
 */
export const ITEMS5: Record<string, ItemDef> = {
  [L5_ITEM.tong]: {
    id: L5_ITEM.tong,
    name: '铜镜',
    desc: '师父的一面铜镜，比你的透光镜大一圈。背上铸着内向连弧和一圈小字铭，镜面磨得能照见眉毛。',
    build: (m) => {
      const g = buildMasterMirror(m, false);
      g.rotation.y = Math.PI * 0.85;
      return g;
    },
  },
  [L5_ITEM.zhao]: {
    id: L5_ITEM.zhao,
    name: '昭明镜',
    desc: '屏座抽屉里的镜子，和师父那面铜镜一模一样大、一样的背，钮上系着一条朱色的绶。铭文起头四个字是「内清质以」。',
    build: (m) => {
      const g = buildMasterMirror(m, true);
      g.rotation.y = Math.PI * 0.85;
      return g;
    },
  },
};
