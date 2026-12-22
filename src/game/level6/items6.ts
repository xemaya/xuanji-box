import * as THREE from 'three';
import type { ItemDef } from '../items';
import { shadowed } from '../mats';
import { buildQing } from './bells6';
import { buildHuangzhong, HZ_LEN } from './huangzhong6';
import { L6_ITEM } from './logic';

/** 黄钟管细看：包围盒往下垫到这么低（管子斜放时自己的包围盒下沿在 -1.0） */
const HZ_PAD = 1.97;

export const ITEMS6: Record<string, ItemDef> = {
  // 黄钟管不进物品栏：结局时点案心那根管拿到眼前看，放下就回到案心
  [L6_ITEM.huangzhong]: {
    id: L6_ITEM.huangzhong,
    name: '黄钟管',
    desc: '师父定音用的铜管，和圆案上最高的那根一样长。管上刻着它的名字「黄钟」，还刻了长短粗细。古人的尺、斗、秤，都从这样一根管子量起。',
    build: (m) => {
      // 管的原点在管脚：套一层、挪到管的中段再转，拿到眼前时整根居中、在画面里大一点（原来偏在左上、一截出画——G5 美术第二轮）
      const t = buildHuangzhong(m);
      t.position.y = -HZ_LEN / 2;
      // 绕管轴转一点：「黄钟」、右前方两行铭文、左前方刻度都在眼前
      t.rotation.y = -0.25;
      const g = new THREE.Group();
      g.add(t);
      g.rotation.z = 0.5;
      // 管口朝眼前倾一点，看得见管里的孔（第四轮：律管是吹的，管口最该给人看）
      g.rotation.x = 0.45;
      // 一盏暖的补光，把奖励物捧出来（第四轮：全组最暗的一张，管子自己没被照亮）
      // 金属只在灯靠近视线时亮：灯放在管前方、偏镜头那一侧
      // 管身糙了以后（第五轮：上半截像抛光新黄铜）高光散开、整根暗了，灯提到 115；G5 关口本关曝光提到 1.5 以后「黄钟」两字炸白，回到 75
      // 下面垫了一截（见下）以后整根缩到原来的 0.78，灯离管子也跟着近了：强度按平方降，亮度和原来一样
      const fill = new THREE.PointLight(0xffdcb0, 46, 0, 2);
      fill.position.set(0.2, 0.3, 2.4);
      g.add(fill);
      // 细看时物件按包围盒居中，说明在画面下面三分之一：整根居中时管脚伸进说明、压着名字和头一行（2026-12-12 冷玩）。
      // 包围盒往下垫一个看不见的点：管子整体上移、略缩，管脚停在说明上沿
      const out = new THREE.Group();
      const pad = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -HZ_PAD, 0)]));
      pad.visible = false;
      out.add(g, pad);
      return out;
    },
  },
  [L6_ITEM.qing]: {
    id: L6_ITEM.qing,
    name: '玉磬',
    desc: '一块曲尺形的玉，弯角上有个孔，是挂起来敲的。玉面上用金线刻着一颗十二个尖的星，一笔连成；每一笔跨得一样大，只有最后一笔没有刻。',
    build: (m) => {
      const q = buildQing(m).root;
      q.scale.setScalar(0.34);
      q.position.y = 0.2;
      return shadowed(q);
    },
  },
};
