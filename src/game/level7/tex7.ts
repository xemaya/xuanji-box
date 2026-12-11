import * as THREE from 'three';

/**
 * 第七关自己的 AI 贴图（art/prompts.tsv 的 l7_*，art/process.py 转成 public/tex/l7_*.webp）。
 * 照第六关 tex6.ts：不进 mats.ts 的全局预载；第七关开关之前铜人不显示，贴图晚到一两秒看不出来。
 * 加载失败就不换——材质保留原来的通用贴图，游戏照样能玩。
 */
export type L7Tex = 'l7_bronze' | 'l7_boxwood' | 'l7_screen' | 'l7_tray' | 'l7_mirror' | 'l7_dragon' | 'l7_chanzhi' | 'l7_robe';

/**
 * 一件东西单独调环境反射的强弱（照 tex6.ts 的 envScale：three 里材质没挂 envMap 时只认场景的强度）。
 * 把场景的环境图挂到材质上，强度每帧跟着场景走，再乘 k。
 */
export function envScale(mesh: THREE.Mesh, k: number): void {
  const prev = mesh.onBeforeRender;
  mesh.onBeforeRender = (r, scene, cam, geo, mat, group) => {
    prev.call(mesh, r, scene, cam, geo, mat, group);
    const m = mat as THREE.MeshStandardMaterial;
    if (!m.isMeshStandardMaterial) return;
    if (scene.environment && m.envMap !== scene.environment) {
      m.envMap = scene.environment;
      m.needsUpdate = true;
    }
    m.envMapIntensity = scene.environmentIntensity * k;
  };
}

const loader = new THREE.TextureLoader();
const cache = new Map<L7Tex, Promise<THREE.Texture | null>>();

function load(name: L7Tex): Promise<THREE.Texture | null> {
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
  /** 只当凹凸用，颜色不换 */
  bumpOnly?: boolean;
  /** 同一张图兼作 alphaMap（黑底抠图：配材质的 alphaTest） */
  alpha?: boolean;
  /** 贴图到了才显示（材质先 visible = false：没有贴图时是一块方片） */
  show?: boolean;
}

/** 贴图到了就换上：map（可选兼作 bumpMap） */
export function useL7Tex(mat: THREE.MeshStandardMaterial, name: L7Tex, o: TexUse = {}): void {
  void load(name).then((t0) => {
    if (!t0) return;
    const t = t0.clone();
    t.wrapS = t.wrapT = o.wrap ?? THREE.MirroredRepeatWrapping;
    if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
    t.needsUpdate = true;
    if (!o.bumpOnly) mat.map = t;
    if (o.bump) {
      const b = t.clone();
      b.colorSpace = THREE.NoColorSpace;
      b.needsUpdate = true;
      mat.bumpMap = b;
      mat.bumpScale = o.bump;
    }
    if (o.alpha) {
      const a = t.clone();
      a.colorSpace = THREE.NoColorSpace;
      a.needsUpdate = true;
      mat.alphaMap = a;
    }
    if (o.show) mat.visible = true;
    mat.needsUpdate = true;
  });
}

/** 原图：要和别的东西合成在一张画布上的用（漆屏：AI 漆面 + 程序生成的银片） */
export function l7Image(name: L7Tex): Promise<CanvasImageSource | null> {
  return load(name).then((t) => (t ? (t.image as CanvasImageSource) : null));
}
