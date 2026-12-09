import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { updateTweens } from './tween';

/** 调色终道：暗角、颗粒、透光镜的青色镜像、终章压暗 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uLens: { value: 0 },
    uFade: { value: 1 },
    uVignette: { value: 1 },
    /** 晨光：整屏回暖、提亮（第三关天亮） */
    uWarm: { value: 0 },
    /** 透光镜只染镜心一圈（第四关：镜外保留晨光的暖色），0 = 整屏染（前三关） */
    uLensMask: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uLens, uFade, uVignette, uAspect, uWarm, uLensMask;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      vec2 ca = vec2(c.x * uAspect, c.y);
      float r = length(ca);
      // 镜面：边缘轻微桶形畸变 + 色散
      float k = uLens * 0.06 * r * r;
      vec2 uv = vUv + c * k;
      vec3 col;
      float ab = uLens * 0.0025 * (0.4 + r * 2.0);
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;

      // 透光镜：去饱和后染成冷青，亮部保留
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 cool = mix(vec3(l), col, 0.35) * vec3(0.42, 0.78, 0.95);
      float ripple = 0.5 + 0.5 * sin(r * 34.0 - uTime * 1.6);
      cool += vec3(0.0, 0.035, 0.05) * ripple * smoothstep(0.75, 0.25, r) * 0.35;
      float lm = mix(1.0, smoothstep(0.5, 0.3, r), uLensMask);
      col = mix(col, cool, uLens * mix(0.82, 0.45, uLensMask) * lm);
      // 镜缘的亮环
      float rim = smoothstep(0.62, 0.74, r) * smoothstep(0.92, 0.74, r);
      float rimL = mix(rim, smoothstep(0.27, 0.32, r) * smoothstep(0.42, 0.32, r), uLensMask);
      col += vec3(0.05, 0.22, 0.3) * rimL * uLens * mix(0.5, 0.18, uLensMask);

      // 晨光
      col = mix(col, col * vec3(1.5, 1.2, 0.86) + vec3(0.045, 0.028, 0.012), uWarm);

      // 暗角
      float v = smoothstep(1.02, 0.28, r * (1.0 + uLens * 0.18));
      col *= mix(1.0, v, 0.86 * uVignette);

      // 颗粒
      float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 91.7) - 0.5;
      col += g * 0.018;

      gl_FragColor = vec4(max(col, 0.0) * uFade, 1.0);
    }
  `,
};

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  /** 叠在主场景之上的"察看"层 */
  overlay = new THREE.Scene();
  overlayCamera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  grade: ShaderPass;
  time = 0;
  private updaters: ((dt: number, t: number) => void)[] = [];
  private last = performance.now();
  frames = 0;

  constructor(public canvas: HTMLCanvasElement) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.05, 200);
    this.overlayCamera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    this.overlayCamera.position.set(0, 0, 4);

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.42;
    this.overlay.environment = this.scene.environment;
    this.overlay.environmentIntensity = 0.9;
    this.scene.background = new THREE.Color(0x050403);
    this.scene.fog = new THREE.FogExp2(0x070504, 0.022);

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4, type: THREE.HalfFloatType });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const over = new RenderPass(this.overlay, this.overlayCamera);
    over.clear = false;
    over.clearDepth = true;
    this.composer.addPass(over);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.5, 0.7, 1.5);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.composer.setSize(w, h);
    for (const cam of [this.camera, this.overlayCamera]) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    // 竖屏时拉宽视角，免得匣子被裁
    this.camera.fov = w / h < 1 ? 36 + (1 - w / h) * 34 : 36;
    this.camera.updateProjectionMatrix();
    this.grade.uniforms.uAspect.value = w / h;
  }

  onUpdate(fn: (dt: number, t: number) => void): void {
    this.updaters.push(fn);
  }

  /** 单步推进，供主循环与无头调试共用 */
  step(dt: number): void {
    this.time += dt;
    updateTweens(dt);
    for (const u of this.updaters) u(dt, this.time);
    this.grade.uniforms.uTime.value = this.time;
    this.composer.render(dt);
    this.frames++;
  }

  start(): void {
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
