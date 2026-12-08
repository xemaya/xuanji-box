import * as THREE from 'three';

/**
 * 第三关自己的 AI 贴图（art/prompts.tsv 的 l3_*，art/process.py 转成 public/tex/l3_*.webp）。
 * 照第二关 tex2.ts：不进 mats.ts 的全局预载，小样在前两关只是案角的摆设，贴图晚到一两秒看不出来。
 * 加载失败就不换——材质保留原来的通用贴图，游戏照样能玩。
 */
export type L3Tex = 'l3_pillar' | 'l3_bucket' | 'l3_inkscreen' | 'l3_drum';

const loader = new THREE.TextureLoader();
const cache = new Map<L3Tex, Promise<THREE.Texture | null>>();

function load(name: L3Tex): Promise<THREE.Texture | null> {
  let p = cache.get(name);
  if (!p) {
    p = new Promise((resolve) =>
      loader.load(
        `./tex/${name}.webp`,
        (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 8;
          resolve(t);
        },
        undefined,
        () => resolve(null),
      ),
    );
    cache.set(name, p);
  }
  return p;
}

export interface TexUse {
  repeat?: [number, number];
  /** 同一张图兼作凹凸（AI 浮雕的明暗就是高低） */
  bump?: number;
  wrap?: THREE.Wrapping;
  rotation?: number;
}

/** 贴图到了就换上：map（可选兼作 bumpMap） */
export function useL3Tex(mat: THREE.MeshStandardMaterial, name: L3Tex, o: TexUse = {}): void {
  void load(name).then((t0) => {
    if (!t0) return;
    const t = t0.clone();
    t.wrapS = t.wrapT = o.wrap ?? THREE.RepeatWrapping;
    if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
    if (o.rotation) {
      t.center.set(0.5, 0.5);
      t.rotation = o.rotation;
    }
    t.needsUpdate = true;
    mat.map = t;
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
