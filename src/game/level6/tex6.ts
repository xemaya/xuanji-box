import * as THREE from 'three';

/**
 * 第六关自己的 AI 贴图（art/prompts.tsv 的 l6_*，art/process.py 转成 public/tex/l6_*.webp）。
 * 照第三关 tex3.ts：不进 mats.ts 的全局预载；第六关的东西开关之前不显示，贴图晚到一两秒看不出来。
 * 加载失败就不换——材质保留原来的通用贴图，游戏照样能玩。
 */
export type L6Tex = 'l6_bell' | 'l6_lacquer' | 'l6_qing';

/**
 * 一件东西单独调环境反射的强弱。three 里材质没设 envMap 时用场景的 environmentIntensity，
 * 材质自己的 envMapIntensity 不起作用（G5 第六轮查出：前几轮改的「环境反射 ×1.2」都没生效）。
 * 这里把场景的环境图挂到材质上，强度每帧跟着场景走（房间明暗会改场景的强度），再乘 k。
 */
export function envScale(mesh: THREE.Mesh, k: number): void {
  mesh.onBeforeRender = (_r, scene) => {
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (scene.environment && m.envMap !== scene.environment) {
      m.envMap = scene.environment;
      m.needsUpdate = true;
    }
    m.envMapIntensity = scene.environmentIntensity * k;
  };
}

const loader = new THREE.TextureLoader();
const cache = new Map<L6Tex, Promise<THREE.Texture | null>>();

function load(name: L6Tex): Promise<THREE.Texture | null> {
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
export function useL6Tex(mat: THREE.MeshStandardMaterial, name: L6Tex, o: TexUse = {}): void {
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
    // 自发光也走这张图的（磬：背光时透出玉里的絮），一起换
    if (mat.emissiveMap) mat.emissiveMap = t;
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
 * AI 漆面（l6_lacquer）调回黑漆朱绘：AI 出的金云纹占了大半，远看像金底织锦、比钟还抢眼（G5 美术第一轮）。
 * 金、赭往黑漆里压（留一点暗褐的影子），朱压成旧朱，地子压到漆黑。
 */
export function toneLacquer(src: CanvasImageSource, w = 1024, h = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, w, h);
  const im = g.getImageData(0, 0, w, h);
  const d = im.data;
  const K = [14, 8, 7];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255;
    const gg = d[i + 1] / 255;
    const red = Math.min(1, Math.max(0, (r - gg * 1.45) / 0.22));
    const gold = Math.min(1, Math.max(0, (gg - 0.16) / 0.3)) * (1 - red);
    for (let ch = 0; ch < 3; ch++) {
      let v = d[i + ch] * (1 - 0.86 * gold) + K[ch] * 0.86 * gold;
      v *= 1 - 0.4 * red;
      d[i + ch] = v;
    }
    // 偏蓝的地方（AI 画里的石青底）也压回黑漆：楚漆画是红黑黄三色（G5 美术第二轮）
    const blue = Math.min(1, Math.max(0, (d[i + 2] - d[i]) / 30)) * 0.8;
    for (let ch = 0; ch < 3; ch++) d[i + ch] = d[i + ch] * (1 - blue) + K[ch] * blue;
    const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    const dark = Math.min(1, Math.max(0, (0.12 - l) / 0.12)) * 0.5;
    for (let ch = 0; ch < 3; ch++) d[i + ch] = d[i + ch] * (1 - dark) + K[ch] * dark;
  }
  g.putImageData(im, 0, 0);
  return c;
}

/** 原图：要和别的东西合成在一张画布上的用（钟体：AI 浮雕放进鼓部，和铸纹凹凸合成一张） */
export function l6Image(name: L6Tex): Promise<CanvasImageSource | null> {
  return load(name).then((t) => (t ? (t.image as CanvasImageSource) : null));
}

