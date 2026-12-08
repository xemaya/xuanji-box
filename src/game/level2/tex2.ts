import * as THREE from 'three';

/**
 * 第二关自己的 AI 贴图（art/prompts.tsv 的 l2_*，art/process.py 转成 public/tex/l2_*.webp）。
 * 不进 mats.ts 的全局预载：浑仪在第一关只是暗处的摆设，贴图晚到一两秒看不出来。
 * 加载失败就不换——材质保留原来的程序化/通用铜贴图，游戏照样能玩。
 */
export type L2Tex = 'l2_shuifu' | 'l2_dragon' | 'l2_jiugong' | 'l2_plaque' | 'l2_band' | 'l2_jade';

const loader = new THREE.TextureLoader();
const cache = new Map<L2Tex, Promise<THREE.Texture | null>>();

function load(name: L2Tex): Promise<THREE.Texture | null> {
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
  offset?: [number, number];
  /** 同一张图兼作凹凸（AI 浮雕的明暗就是高低） */
  bump?: number;
  wrap?: THREE.Wrapping;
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

/**
 * 玉衡的玉：谷纹青玉（l2_jade）代替通用的大理石纹。
 * 贴图是浅青，压一点底色到深青；原来的法线、自发光图是大理石纹的，去掉，凹凸用谷纹自己。
 */
export function jadeL2(base: THREE.MeshPhysicalMaterial, repeat: [number, number]): THREE.MeshPhysicalMaterial {
  const m = base.clone();
  m.color = new THREE.Color(0.2, 0.48, 0.32);
  m.emissiveIntensity = 0.05;
  void load('l2_jade').then((t0) => {
    if (!t0) return;
    const t = t0.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.needsUpdate = true;
    const b = t.clone();
    b.colorSpace = THREE.NoColorSpace;
    b.needsUpdate = true;
    m.map = t;
    m.emissiveMap = t;
    m.normalMap = null;
    m.bumpMap = b;
    m.bumpScale = 1.2;
    m.needsUpdate = true;
  });
  return m;
}
