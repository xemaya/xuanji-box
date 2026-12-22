import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * 沿用 UnrealBloom 的阈值、五级模糊和混色。柔光单独交给调色器，
 * 省去最后写回全尺寸多重采样缓冲、再解析整幅 HDR 的开销。
 */
export class Bloom extends UnrealBloomPass {
  private quad = new FullScreenQuad();
  private x = new THREE.Vector2(1, 0);
  private y = new THREE.Vector2(0, 1);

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
