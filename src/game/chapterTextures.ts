import * as THREE from 'three';

/** 只缓存各关实际请求过的贴图。缺图时沿用器物的底材。 */
const loader = new THREE.TextureLoader();
const cache = new Map<string, Promise<THREE.Texture | null>>();

export function loadChapterTexture(name: string): Promise<THREE.Texture | null> {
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

/**
 * 选关和续启会在同一帧搭起多件旧器物。等已请求的贴图挂好再预绘，
 * 避免先编译底材，转到旁边时又重编带贴图的版本。慢网下仍可先玩。
 */
export async function prepareChapterTextures(): Promise<void> {
  let timer = 0;
  try {
    await Promise.race([
      Promise.all(cache.values()),
      new Promise<void>(resolve => { timer = window.setTimeout(resolve, 1500); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
