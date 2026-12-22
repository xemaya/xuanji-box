import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * 五级模糊的宽度（标准差，单位是各级自己的像素）。
 * UnrealBloom 原来的核只算到 1 倍标准差就截断，边上的权重还有 0.7 左右，横竖各切一刀，烛光的光晕就成了方块。
 * 这里量出它各级实际的宽度照用（光晕大小不变），但一直算到 3 倍标准差，两头落到 0，光晕是圆的。
 */
const SIGMA = [1.36, 2.45, 3.53, 4.62, 5.7];

/** 高斯核：相邻两个像素并成一次双线性采样，采样次数和原来差不多 */
function gaussBlur(sigma: number, invSize: THREE.Vector2): THREE.ShaderMaterial {
  const g = (i: number) => Math.exp((-0.5 * i * i) / (sigma * sigma));
  const pairs = Math.ceil((sigma * 3) / 2);
  const tap: THREE.Vector2[] = [];
  let sum = g(0);
  for (let k = 0; k < pairs; k++) {
    const a = 2 * k + 1;
    const w = g(a) + g(a + 1);
    tap.push(new THREE.Vector2(a + g(a + 1) / w, w));
    sum += 2 * w;
  }
  for (const t of tap) t.y /= sum;
  return new THREE.ShaderMaterial({
    defines: { TAPS: pairs },
    uniforms: {
      colorTexture: { value: null },
      invSize: { value: invSize },
      direction: { value: new THREE.Vector2(1, 0) },
      center: { value: 1 / sum },
      // x 偏移（像素），y 权重
      tap: { value: tap },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D colorTexture;
      uniform vec2 invSize, direction;
      uniform float center;
      uniform vec2 tap[TAPS];
      void main() {
        vec3 c = texture2D(colorTexture, vUv).rgb * center;
        for (int i = 0; i < TAPS; i++) {
          vec2 d = direction * invSize * tap[i].x;
          c += (texture2D(colorTexture, vUv + d).rgb + texture2D(colorTexture, vUv - d).rgb) * tap[i].y;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

/**
 * 沿用 UnrealBloom 的阈值、五级缩小和混色，只换模糊核。柔光单独交给调色器，
 * 省去最后写回全尺寸多重采样缓冲、再解析整幅 HDR 的开销。
 */
export class Bloom extends UnrealBloomPass {
  private quad = new FullScreenQuad();
  private x = new THREE.Vector2(1, 0);
  private y = new THREE.Vector2(0, 1);

  constructor(size: THREE.Vector2, strength: number, radius: number, threshold: number) {
    super(size, strength, radius, threshold);
    // invSize 沿用原来那只向量：setSize 直接改它的值
    this.separableBlurMaterials = this.separableBlurMaterials.map((old, i) => {
      const m = gaussBlur(SIGMA[i], old.uniforms.invSize.value as THREE.Vector2);
      old.dispose();
      return m;
    });
  }

  override setSize(w: number, h: number) {
    super.setSize(Math.ceil(w * 0.7), Math.ceil(h * 0.7));
    this.renderTargetBright.depthBuffer = false;
    for (const target of [...this.renderTargetsHorizontal, ...this.renderTargetsVertical]) target.depthBuffer = false;
  }

  private draw(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, material: THREE.ShaderMaterial) {
    this.quad.material = material;
    r.setRenderTarget(target);
    this.quad.render(r);
  }

  override render(r: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const high = this.materialHighPassFilter;
    high.uniforms.tDiffuse.value = read.texture;
    high.uniforms.luminosityThreshold.value = this.threshold;
    this.draw(r, this.renderTargetBright, high);
    let source = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const blur = this.separableBlurMaterials[i];
      blur.uniforms.colorTexture.value = source.texture;
      blur.uniforms.direction.value = this.x;
      this.draw(r, this.renderTargetsHorizontal[i], blur);
      blur.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture;
      blur.uniforms.direction.value = this.y;
      source = this.renderTargetsVertical[i];
      this.draw(r, source, blur);
    }
    this.compositeMaterial.uniforms.bloomStrength.value = this.strength;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    this.draw(r, this.renderTargetsHorizontal[0], this.compositeMaterial);
  }
}
