import * as THREE from 'three';
import type { ItemDef } from '../items';
import { L5_ITEM } from './logic';
import { buildMasterMirror } from './mirrors5';

/** 镜背朝着看的人（外面一层的转角归物品栏和细看管） */
const backFirst = (o: THREE.Object3D) => {
  o.rotation.y = Math.PI * 0.85;
  return new THREE.Group().add(o);
};

/**
 * 第五关拿在手里的东西：师父的两面镜子（从镜台上取下来、或从屏座抽屉里拿起来时才进物品栏）。
 * 名字照 logic.ts 的 mirrorName：铜镜、昭明镜。铜镜的说明直说它不透光（冷玩 2026-12-22：两面镜背都是花，分不清谁能投影）；昭明镜的不点破，也不说该放哪（诚实条件 1、5）。
 * 朝向转在里面一层：小图标、细看都露出镜背，两面一眼分得开。
 */
export const ITEMS5: Record<string, ItemDef> = {
  [L5_ITEM.tong]: {
    id: L5_ITEM.tong,
    name: '铜镜',
    desc: '师父的一面红铜镜，比你的透光镜大一圈，背上是一圈圈水纹。它不透光，只会把照来的光折到别处。',
    build: (m) => backFirst(buildMasterMirror(m, false)),
  },
  [L5_ITEM.zhao]: {
    id: L5_ITEM.zhao,
    name: '昭明镜',
    desc: '抽屉里的镜子，背上铸着一枝花，和玉璧内圈刻的一样，钮上系一根红绳。名字取自古镜上的一句铭：「内清质以昭明」，里头干净，照出来才亮。',
    build: (m) => backFirst(buildMasterMirror(m, true)),
  },
};
