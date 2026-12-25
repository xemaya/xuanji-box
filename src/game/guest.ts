import * as THREE from 'three';

/**
 * 客星：第二关玉衡指着的那一颗、第八关藻顶上多出来的那一颗，是同一颗，画法只有这一份。
 * 比别的星都大，暖一点，四道细芒，轻轻地闪。
 */
export interface GuestStar {
  root: THREE.Group;
  /** 亮起来多少（0..1，可以略微过头）；t 是场景时间 */
  set(born: number, t: number): void;
}

/** 一团软光 */
export function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.35)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 四道细芒：两长两短 */
function flareTexture(): THREE.CanvasTexture {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.globalCompositeOperation = 'lighter';
  g.translate(N / 2, N / 2);
  for (const [rot, len, w] of [[0, 0.5, 0.013], [Math.PI / 2, 0.5, 0.013], [Math.PI / 4, 0.24, 0.018], [-Math.PI / 4, 0.24, 0.018]]) {
    g.save();
    g.rotate(rot);
    g.scale(1, w / len);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, N * len);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, N * len, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** scale 整体大小；lift 贴着一面墙、一片顶的时候，往眼睛这边让多少，免得光晕被那一面切掉 */
export function buildGuestStar(halo = haloTexture(), scale = 1, lift = 0): GuestStar {
  const root = new THREE.Group();
  const flare = flareTexture();
  const spark = (map: THREE.Texture, color: THREE.Color, size: number) => {
    const m = new THREE.SpriteMaterial({ map, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    if (lift)
      m.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;', `gl_Position = projectionMatrix * mvPosition;
          vec4 nearer = projectionMatrix * vec4(mvPosition.xyz * (1.0 - ${lift.toFixed(2)} / length(mvPosition.xyz)), 1.0);
          gl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
      };
    const s = new THREE.Sprite(m);
    s.scale.setScalar(size * scale);
    s.renderOrder = 7;
    s.userData.size = size * scale;
    root.add(s);
    return s;
  };
  const core = spark(halo, new THREE.Color(1.0, 0.88, 0.66).multiplyScalar(4.5), 1.5);
  const ray = spark(flare, new THREE.Color(1.0, 0.86, 0.62).multiplyScalar(2.4), 6.2);
  const glow = spark(halo, new THREE.Color(1.0, 0.66, 0.34).multiplyScalar(0.9), 7.5);
  root.visible = false;
  return {
    root,
    set(born, t) {
      root.visible = born > 0.002;
      if (!root.visible) return;
      // 轻轻地闪：两个不成倍数的慢拍子叠在一起
      const tw = 1 + 0.1 * Math.sin(t * 1.9) + 0.06 * Math.sin(t * 5.3 + 1);
      core.material.opacity = Math.min(1, born * 1.4);
      ray.material.opacity = born * (0.55 + 0.3 * (tw - 1) * 6);
      glow.material.opacity = born * 0.34 * tw;
      core.scale.setScalar(core.userData.size * (0.4 + 0.6 * Math.min(1, born)) * tw);
      ray.scale.setScalar(ray.userData.size * (0.3 + 0.7 * born) * (0.6 + 0.4 * tw));
      glow.scale.setScalar(glow.userData.size * (0.5 + 0.5 * born));
      ray.material.rotation = 0.12 + Math.sin(t * 0.11) * 0.06;
    },
  };
}
