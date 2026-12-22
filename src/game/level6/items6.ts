import * as THREE from 'three';
import type { ItemDef } from '../items';
import { box, canvasTex, shadowed, type Mats } from '../mats';
import { buildQing, FONT_LI } from './bells6';
import { buildHuangzhong, HZ_LEN } from './huangzhong6';
import { L6_ITEM, SHENG_TEXT, SHU_TEXT } from './logic';

/** 黄钟管细看：包围盒往下垫到这么低（管子斜放时自己的包围盒下沿在 -1.0） */
const HZ_PAD = 1.97;

/** 谱牍两面的字（物品栏里翻开读；背面一页翻到就记 l6_back） */
export const PUDU_FRONT = `${SHU_TEXT.split(' · ').join('\n')}\n\n余音在背`;
export const PUDU_BACK = SHENG_TEXT.replace('。以磬为宫，', '\n\n以磬为宫，').split(' · ').join('\n');

/** 谱牍：一枚窄长的木牍，正面墨书一列 */
export function buildSlip(m: Mats): THREE.Group {
  const g = new THREE.Group();
  // 牍：放旧了的木片，发褐，顺纹细细的几道
  const gc = document.createElement('canvas');
  gc.width = 64;
  gc.height = 512;
  const gx = gc.getContext('2d')!;
  gx.fillStyle = '#8c6e46';
  gx.fillRect(0, 0, 64, 512);
  for (let i = 0; i < 46; i++) {
    gx.strokeStyle = `rgba(${Math.random() < 0.6 ? '90,64,36' : '220,196,150'},${0.12 + Math.random() * 0.18})`;
    gx.lineWidth = 0.6 + Math.random() * 1.4;
    const x0 = Math.random() * 64;
    gx.beginPath();
    gx.moveTo(x0, 0);
    gx.bezierCurveTo(x0 + (Math.random() - 0.5) * 8, 170, x0 + (Math.random() - 0.5) * 8, 340, x0 + (Math.random() - 0.5) * 6, 512);
    gx.stroke();
  }
  // 旧一点、黄一点（G5 美术第四轮：像一根新松木条、一把尺子）
  const wood = new THREE.MeshStandardMaterial({ map: canvasTex(gc), color: 0x8c785a, roughness: 0.8 });
  const slab = box(0.46, 0.05, 2.2, wood, 0.012);
  g.add(slab);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 640;
  const x = c.getContext('2d')!;
  // 汉简的隶书，手写：每个字墨色、大小、歪斜都差一点
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const brush = (ch: string, cx: number, cy: number, px: number) => {
    x.save();
    x.translate(cx + (Math.random() - 0.5) * 2, cy);
    x.rotate((Math.random() - 0.5) * 0.08);
    x.font = `${Math.round(px * (0.94 + Math.random() * 0.1))}px ${FONT_LI}`;
    // 墨吃进木头：先一层晕开的淡墨，再落笔（像墨书，不像印上去的）
    x.filter = 'blur(1.4px)';
    x.fillStyle = 'rgba(30,18,10,0.35)';
    x.fillText(ch, 0.6, 0.6);
    x.filter = 'none';
    x.fillStyle = `rgba(18,10,6,${0.72 + Math.random() * 0.2})`;
    x.fillText(ch, 0, 0);
    x.restore();
  };
  const cols = SHU_TEXT.split(' · ');
  let y = 34;
  for (const w of cols) {
    for (const ch of w) {
      brush(ch, 64, y, 40);
      y += 30;
    }
    y += 16;
  }
  [...'余音在背'].forEach((ch, i) => brush(ch, 98, 540 + i * 24, 24));
  const ink = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 2.1),
    new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  ink.rotation.x = -Math.PI / 2;
  ink.position.y = 0.026;
  g.add(ink);
  return shadowed(g);
}

export const ITEMS6: Record<string, ItemDef> = {
  [L6_ITEM.slip]: {
    id: L6_ITEM.slip,
    name: '谱牍',
    desc: '钟磬架旁小几上的一枚木牍。正面一行数（十二律之数，各律一数），像是师父记的曲谱。',
    build: (m) => {
      const s = buildSlip(m);
      s.rotation.set(Math.PI / 2, 0, 0.3);
      s.scale.setScalar(0.42);
      return s;
    },
  },
  // 黄钟管不进物品栏：结局时点案心那根管拿到眼前看，放下就回到案心
  [L6_ITEM.huangzhong]: {
    id: L6_ITEM.huangzhong,
    name: '黄钟管',
    desc: '师父的律管。九寸铜管，正面错金「黄钟」；侧面一行小字：「黄钟之管　长九寸　空围九分」。度、量、衡都从这一根起。',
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
    name: '特磬',
    desc: '一具曲尺形的玉磬，倨句处一个孔。股上阴刻一行小字。',
    build: (m) => {
      const q = buildQing(m).root;
      q.scale.setScalar(0.34);
      q.position.y = 0.2;
      return shadowed(q);
    },
  },
};
