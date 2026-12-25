import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { updateTweens } from './tween';
import { cacheShadows, skipSpecks, skipUnlitFragments } from './lighting';
import { Resolution } from './resolution';
import { Bloom } from './bloom';

/** 调色终道：暗角、颗粒、透光镜的青色镜像、终章压暗 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tGlow: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uLens: { value: 0 },
    uFade: { value: 1 },
    uVignette: { value: 1 },
    /** 晨光：整屏回暖、提亮（第三关天亮） */
    uWarm: { value: 0 },
    /** 透光镜只染镜心一圈（第四关：镜外保留晨光的暖色），0 = 整屏染（前三关） */
    uLensMask: { value: 0 },
    /** 镜下留住亮金色（第一关天盘：接上的星线是金的，不能被抽成白的），0 = 不留 */
    uLensGold: { value: 0 },
    uAspect: { value: 1 },
    uLift: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tGlow;
    uniform float uTime, uLens, uFade, uVignette, uAspect, uWarm, uLensMask, uLensGold, uLift;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 sceneColor(vec2 uv) {
      vec4 glow = texture2D(tGlow, uv);
      return texture2D(tDiffuse, uv).rgb + glow.rgb * glow.a;
    }
    void main() {
      vec2 c = vUv - 0.5;
      vec2 ca = vec2(c.x * uAspect, c.y);
      float r = length(ca);
      // 镜面：边缘轻微桶形畸变 + 色散
      // 整幅按四角的放大量收回来：不然镜缘取到画面外，四边拉出一条条丝。interact.ts 的 setRay 照同一个式子算
      float k = uLens * 0.06 * r * r;
      float far = length(vec2(uAspect, 1.0)) * 0.5;
      float fit = 1.0 + uLens * (0.06 * far * far + 0.0025 * (0.4 + far * 2.0));
      vec2 uv = 0.5 + c * (1.0 + k) / fit;
      vec3 col = sceneColor(uv);
      if (uLens > 0.0) {
        float ab = uLens * 0.0025 * (0.4 + r * 2.0);
        col.r = sceneColor(uv + c * ab).r;
        col.b = sceneColor(uv - c * ab).b;
      }

      // 透光镜：去饱和后染成冷青，亮部保留
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 cool = mix(vec3(l), col, 0.35) * vec3(0.42, 0.78, 0.95);
      float ripple = 0.5 + 0.5 * sin(r * 34.0 - uTime * 1.6);
      cool += vec3(0.0, 0.035, 0.05) * ripple * smoothstep(0.75, 0.25, r) * 0.35;
      float lm = mix(1.0, smoothstep(0.5, 0.3, r), uLensMask);
      float gold = uLensGold * smoothstep(0.5, 0.75, (col.r - col.b) / max(col.r, 1e-3)) * smoothstep(0.35, 0.9, l);
      col = mix(col, cool, uLens * mix(0.82, 0.45, uLensMask) * lm * (1.0 - gold));
      // 镜缘的亮环
      float rim = smoothstep(0.62, 0.74, r) * smoothstep(0.92, 0.74, r);
      float rimL = mix(rim, smoothstep(0.27, 0.32, r) * smoothstep(0.42, 0.32, r), uLensMask);
      col += vec3(0.05, 0.22, 0.3) * rimL * uLens * mix(0.5, 0.18, uLensMask);

      // 晨光
      col = mix(col, col * vec3(1.5, 1.2, 0.86) + vec3(0.045, 0.028, 0.012), uWarm);

      // 暗角
      float v = smoothstep(1.02, 0.28, r * (1.0 + uLens * 0.18));
      col *= mix(1.0, v, 0.86 * uVignette);

      // 暗部辅助只抬中低亮度，保留纯黑和金属高光。
      col += uLift * min(col, vec3(0.16)) * (1.0 - smoothstep(0.1, 0.7, l));

      gl_FragColor = vec4(max(col, 0.0) * uFade, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // 颗粒：放在最后一步，只有一两个色阶，用来化开暗部的色带。
      // 原来加在色调映射之前，暗部被放大好几倍，看着像脏点。
      float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 91.7) - 0.5;
      gl_FragColor.rgb += g * 0.007 * uFade;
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
  private overlayPass: RenderPass;
  composer: EffectComposer;
  bloom: Bloom;
  grade: ShaderPass;
  time = 0;
  private updaters: ((dt: number, t: number) => void)[] = [];
  private last = performance.now();
  frames = 0;
  paused = false;
  interacting?: () => boolean;
  private warm: 'edges' | 'room' | null = null;
  afterUpdate?: (dt: number, t: number) => void;

  private quality = new Resolution();
  private qualityChanged = false;

  constructor(public canvas: HTMLCanvasElement) {
    skipUnlitFragments();
    skipSpecks();
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer = renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.05, 200);
    cacheShadows(this.scene, this.camera, canvas);
    this.overlayCamera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    this.overlayCamera.position.set(0, 0, 4);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const studio = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(studio, 0.03).texture;
    studio.dispose();
    pmrem.dispose();
    this.scene.environmentIntensity = 0.42;
    this.overlay.environment = this.scene.environment;
    this.overlay.environmentIntensity = 0.9;
    this.scene.background = new THREE.Color(0x050403);
    this.scene.fog = new THREE.FogExp2(0x070504, 0.022);

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.composer = new EffectComposer(renderer);
    // 后期只取颜色，察看层有自己的深度清除。
    this.composer.readBuffer.resolveDepthBuffer = false;
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const over = this.overlayPass = new RenderPass(this.overlay, this.overlayCamera);
    over.clear = false;
    over.clearDepth = true;
    this.composer.addPass(over);
    this.bloom = new Bloom(size, 0.5, 0.7, 1.5);
    this.composer.addPass(this.bloom);
    // 调色直接输出到屏幕，同一遍完成 ACES 和 sRGB。无需再交换两张全尺寸 HDR 图。
    this.grade = new ShaderPass(GradeShader);
    this.grade.needsSwap = false;
    this.composer.addPass(this.grade);

    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      const lost = document.createElement('dialog');
      lost.className = 'title-picker';
      const message = document.createElement('p');
      message.textContent = '图像暂时中断了。重新载入后将从最近的存档继续。';
      const restart = document.createElement('button');
      restart.className = 'btn';
      restart.textContent = '重新载入';
      restart.onclick = () => location.reload();
      lost.append(message, restart);
      document.body.append(lost);
      lost.showModal();
      canvas.addEventListener('webglcontextrestored', () => lost.remove(), { once:true });
    });
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private resizeBuffer(layout = false): void {
    this.qualityChanged = false;
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const low = document.body.classList.contains('economy');
    const ratio = this.quality.ratio(w, h, window.devicePixelRatio, low);
    // RenderPass、泛光、调色均不交换缓冲，只给真正画场景的那一张做多重采样。
    const rt = this.composer.readBuffer;
    const samples = this.quality.samples(low);
    if (rt.samples !== samples) {
      rt.samples = samples;
      rt.dispose();
    }
    // 改 canvas.width 会同步等显卡，还会清掉已显示的帧。只在窗口布局变化时
    // 重建输出画布，动态调节只改离屏场景，调色时一次放大到输出尺寸。
    if (layout) this.renderer.setDrawingBufferSize(w, h, this.quality.ratio(w, h, window.devicePixelRatio, false));
    else if (rt.width === w * ratio && rt.height === h * ratio) return;
    this.composer.setPixelRatio(ratio);
    if (layout) this.composer.setSize(w, h);
  }

  get sceneWidth(): number { return Math.floor(this.composer.readBuffer.width); }
  get sceneHeight(): number { return Math.floor(this.composer.readBuffer.height); }

  /** 行记打开期间保留原画面。下一帧再切画质，不触碰窥管等自定视野。 */
  refreshQuality(): void {
    this.quality.reset();
    this.qualityChanged = true;
  }

  resize(): void {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    this.quality.reset();
    this.resizeBuffer(true);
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

  /** 切关后等机位、灯位和矩阵都落定，才在暗场里预绘周边。 */
  warmRoom(whole = false): void {
    this.warm = whole ? 'room' : 'edges';
    this.quality.interrupt();
  }

  private warmEdges() {
    const { renderer, camera } = this;
    const wide = camera.clone();
    wide.clearViewOffset();
    wide.fov = Math.min(120, camera.fov + 58);
    // 走夜要绕遍书斋。俯看一遍，把身后的车场和镜案也算进来。
    if (this.warm === 'room') {
      wide.position.set(0, 65, 0);
      wide.up.set(0, 0, -1);
      wide.lookAt(0, 0, 0);
      wide.aspect = 1;
      wide.fov = 105;
    }
    wide.updateProjectionMatrix();
    const rt = new THREE.WebGLRenderTarget(96, 64, { type: THREE.HalfFloatType, samples: this.composer.readBuffer.samples });
    const prev = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(rt);
      renderer.render(this.scene, wide);
    } finally {
      renderer.setRenderTarget(prev);
      rt.dispose();
    }
  }

  /**
   * ?bg：帧率很低时（后台标签页、自动化测试几页同开）用不出图的子步把游戏时间补到和真实时间一样快。
   * 正常游玩也填补短促掉帧（最多 160ms），长中断和切回前台不会跳过一整段演出。
   */
  catchUp = false;

  /** 只推进时间、补间和更新器，不出图 */
  private tick(dt: number): void {
    this.time += dt;
    updateTweens(dt);
    for (const u of this.updaters) u(dt, this.time);
    this.afterUpdate?.(dt, this.time);
  }

  /** 单步推进，供主循环与无头调试共用 */
  step(dt: number): void {
    this.tick(dt);
    this.grade.uniforms.uTime.value = this.time;
    this.grade.uniforms.uLift.value = document.body.classList.contains('light') ? 0.78 : 0;
    this.grade.uniforms.tGlow.value = this.bloom.enabled ? this.bloom.renderTargetsHorizontal[0].texture : null;
    this.overlayPass.enabled = this.overlay.visible;
    this.composer.render(dt);
    if (this.warm) {
      this.warmEdges();
      this.warm = null;
    }
    this.frames++;
  }

  start(): void {
    const loop = () => {
      const now = performance.now();
      const real = (now - this.last) / 1000;
      const dt = Math.min(0.05, real);
      this.last = now;
      if (this.paused || (document.hidden && !this.catchUp)) {
        this.quality.interrupt();
        requestAnimationFrame(loop);
        return;
      }
      if (this.qualityChanged || (!this.catchUp && !this.warm && this.quality.sample(real, !!this.interacting?.()))) this.resizeBuffer();
      if (this.catchUp || real < 0.5) {
        // 一帧最多补 1 秒，切回前台时不至于一口气跑掉半分钟
        let rest = Math.min(this.catchUp ? 1 : 0.16, real) - dt;
        while (rest > 1e-4) {
          const d = Math.min(0.05, rest);
          this.tick(d);
          rest -= d;
        }
      }
      this.step(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
