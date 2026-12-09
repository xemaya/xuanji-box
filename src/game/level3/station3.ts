import * as THREE from 'three';
import type { Ctx } from '../ctx';
import { box } from '../mats';

/**
 * 第三关自己的一处位置：书案西侧（+X；匣子的青龙面朝 -X 是东）一张条案，和第二关东侧的高几（armillary.ts 的 ARM_POS）左右对着。
 * 用户 2026-12-09：每一关一处单独的位置——小样原先摆在书案右前角，和第一关的匣子挤一张案，看着混。
 *
 * 小样、砚屏、钞本、补光、各机位、结局晨光原来都按书案右前角摆；整套平移 L3_SHIFT 过来，相对关系一点不变。
 */
export const L3_TABLE = new THREE.Vector3(20.5, 0, -1.5);
/** 旧布局里这一组东西的中心（书案右前角） */
const OLD_CENTRE = new THREE.Vector3(4.3, 0, 3.4);
export const L3_SHIFT = L3_TABLE.clone().sub(OLD_CENTRE);
/** 旧布局的世界坐标 → 条案上的世界坐标 */
export const onTable = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).add(L3_SHIFT);

/** 条案：案面高和书案一样（y = 0），腿落到地，两头翘头 */
export function buildL3Table(ctx: Ctx): THREE.Group {
  const { mats } = ctx;
  const W = 11.6;
  const D = 6.8;
  const g = new THREE.Group();
  g.position.copy(L3_TABLE);
  const tex = mats.tex.table.clone();
  tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
  tex.repeat.set(1.0, 0.6);
  tex.needsUpdate = true;
  const topMat = new THREE.MeshPhysicalMaterial({ map: tex, color: new THREE.Color(1.2, 0.92, 0.76), roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.45 });
  const top = box(W, 0.4, D, topMat, 0.05);
  top.position.y = -0.2;
  top.receiveShadow = true;
  g.add(top);
  // 翘头
  for (const sx of [-1, 1]) {
    const end = box(0.5, 0.22, D, topMat, 0.04);
    end.position.set(sx * (W / 2 - 0.25), 0.08, 0);
    g.add(end);
  }
  // 腿缩进案面，夹头榫的样子：腿 + 牙条
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = box(0.46, 9.0, 0.46, mats.woodDark, 0.04);
      leg.position.set(sx * (W / 2 - 0.9), -4.9, sz * (D / 2 - 0.5));
      g.add(leg);
    }
  for (const sz of [-1, 1]) {
    const apron = box(W - 1.4, 0.6, 0.14, mats.wood, 0.02);
    apron.position.set(0, -0.7, sz * (D / 2 - 0.5));
    g.add(apron);
  }
  for (const sx of [-1, 1]) {
    const apron = box(0.14, 0.6, D - 1.2, mats.wood, 0.02);
    apron.position.set(sx * (W / 2 - 0.9), -0.7, 0);
    g.add(apron);
    // 两腿之间一道横枨
    const rail = box(0.16, 0.2, D - 1.2, mats.woodDark, 0.02);
    rail.position.set(sx * (W / 2 - 0.9), -7.2, 0);
    g.add(rail);
  }
  ctx.stage.scene.add(g);
  return g;
}
