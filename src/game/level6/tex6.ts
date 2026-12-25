import * as THREE from 'three';
import { loadChapterTexture as load } from '../chapterTextures';

/**
 * 第六关自己的 AI 贴图（art/prompts.tsv 的 l6_*，art/process.py 转成 public/tex/l6_*.webp）。
 * 照第三关 tex3.ts：不进 mats.ts 的全局预载；第六关的东西开关之前不显示，贴图晚到一两秒看不出来。
 * 加载失败就不换——材质保留原来的通用贴图，游戏照样能玩。
 */
export type L6Tex = 'l6_bell' | 'l6_lacquer' | 'l6_qing' | 'l6_gushen' | 'l6_lu' | 'l6_yangsui';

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

/**
 * 一种材质上，把某一盏平行光的高光封顶（这盏灯的漫反射、别的灯、环境反射都不动）。
 * 用在平的漆面上：平行光照平面，镜头一转到反射方向，整面一起亮成灯的颜色（2026-12-12 冷玩：候气案面泛成一片灰蓝白）。
 * 平时这盏灯在这种面上的高光远在 cap 以下，画面不变；只有对着反射方向时被压住。
 * 认灯靠方向（片元着色器里拿不到灯的序号）；three 的着色器片段换了写法、对不上时不打补丁，画面照旧。
 */
export function capDirSpecular(mat: THREE.MeshStandardMaterial, light: THREE.DirectionalLight, cap: number): void {
  const dir = { value: new THREE.Vector3(0, 1, 0) };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  mat.onBeforeCompile = (sh) => {
    let chunk = THREE.ShaderChunk.lights_fragment_begin;
    const i = chunk.indexOf('NUM_DIR_LIGHTS > 0');
    const j = i < 0 ? -1 : chunk.indexOf(call, i);
    if (j < 0) return;
    // 灯不动：编译时量一次世界方向（和 three 自己算平行光方向同一个式子）
    dir.value.copy(light.getWorldPosition(a)).sub(light.target.getWorldPosition(b)).normalize();
    const capped = `{
      vec3 l6S0 = reflectedLight.directSpecular;
      #ifdef USE_CLEARCOAT
        vec3 l6C0 = clearcoatSpecularDirect;
      #endif
      ${call}
      if ( dot( directLight.direction, normalize( ( viewMatrix * vec4( l6CapDir, 0.0 ) ).xyz ) ) > 0.999 ) {
        vec3 l6d = reflectedLight.directSpecular - l6S0;
        reflectedLight.directSpecular = l6S0 + l6d * min( 1.0, l6Cap / max( max( l6d.r, l6d.g ), max( l6d.b, 1e-5 ) ) );
        #ifdef USE_CLEARCOAT
          vec3 l6c = clearcoatSpecularDirect - l6C0;
          clearcoatSpecularDirect = l6C0 + l6c * min( 1.0, l6Cap / max( max( l6c.r, l6c.g ), max( l6c.b, 1e-5 ) ) );
        #endif
      }
    }`;
    chunk = chunk.slice(0, j) + capped + chunk.slice(j + call.length);
    sh.uniforms.l6CapDir = dir;
    sh.uniforms.l6Cap = { value: cap };
    sh.fragmentShader = 'uniform vec3 l6CapDir;\nuniform float l6Cap;\n' + sh.fragmentShader.replace('#include <lights_fragment_begin>', chunk);
  };
  mat.customProgramCacheKey = () => 'l6-cap-dir-spec';
  mat.needsUpdate = true;
}

/**
 * 直射光的高光往下收（所有灯加起来）：过了 cap 的部分按对数加，颜色不变。
 * 斜阳很强，铜件正好把它反进镜头时会炸成一团白、带一大圈泛光；收过以后还是最亮的一处，只是不糊。
 */
export function softSpecular<T extends THREE.MeshStandardMaterial>(mat: T, cap: number): T {
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
  {
    float l6m = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
    if (l6m > ${cap.toFixed(3)}) reflectedLight.directSpecular *= ${cap.toFixed(3)} * (1.0 + 0.22 * log(l6m / ${cap.toFixed(3)})) / l6m;
#ifdef USE_CLEARCOAT
    float l6c = max(clearcoatSpecularDirect.r, max(clearcoatSpecularDirect.g, clearcoatSpecularDirect.b));
    if (l6c > ${cap.toFixed(3)}) clearcoatSpecularDirect *= ${cap.toFixed(3)} * (1.0 + 0.22 * log(l6c / ${cap.toFixed(3)})) / l6c;
#endif
  }`,
    );
  };
  mat.customProgramCacheKey = () => `${key}|收${cap}`;
  mat.needsUpdate = true;
  return mat;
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

