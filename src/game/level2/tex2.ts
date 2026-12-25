import * as THREE from 'three';
import { loadChapterTexture as load } from '../chapterTextures';

/**
 * 第二关自己的 AI 贴图（art/prompts.tsv 的 l2_*，art/process.py 转成 public/tex/l2_*.webp）。
 * 浑仪在第一关就能看见，和匣子一起加载，避免首次转头时才传整套铜器贴图。
 * 加载失败就不换——材质保留原来的程序化/通用铜贴图，游戏照样能玩。
 */
const maps = ['l2_shuifu', 'l2_dragon', 'l2_band', 'l2_huandai', 'l2_yuheng', 'l2_huozhu'] as const;
export type L2Tex = (typeof maps)[number];

export function preloadArmillary() {
  for (const name of maps) void load(name);
}

export interface TexUse {
  repeat?: [number, number];
  offset?: [number, number];
  /** 同一张图兼作凹凸（AI 浮雕的明暗就是高低） */
  bump?: number;
  wrap?: THREE.Wrapping;
  /** 自己发的光也照这张图的明暗 */
  glow?: boolean;
}

/** 贴图到了就换上：map（可选兼作 bumpMap） */
export function useL2Tex(mat: THREE.MeshStandardMaterial, name: L2Tex, o: TexUse = {}): void {
  void load(name).then((t0) => {
    if (!t0) return;
    const t = t0.clone();
    t.wrapS = t.wrapT = o.wrap ?? THREE.RepeatWrapping;
    if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
    if (o.offset) t.offset.set(o.offset[0], o.offset[1]);
    t.needsUpdate = true;
    mat.map = t;
    if (o.glow) mat.emissiveMap = t;
    if (o.bump) {
      const b = t.clone();
      b.colorSpace = THREE.NoColorSpace;
      b.needsUpdate = true;
      mat.bumpMap = b;
      mat.bumpScale = o.bump;
    }
    mat.needsUpdate = true;
  });
}
