import * as THREE from 'three';

/**
 * 第八关自己的 AI 贴图（art/prompts.tsv 的 l8_*，art/process.py 转成 public/tex/l8_*.webp）。
 * 照第七关 tex7.ts：不进 mats.ts 的全局预载；第八关开关以后才用，晚到一两秒看不出来。
 * 加载失败就不换：先用程序画的那一张，游戏照样能玩。
 */
export type L8Tex = 'l8_zaojing' | 'l8_yuechuang' | 'l8_jin' | 'l8_zhutai' | 'l8_zhuan';

const loader = new THREE.TextureLoader();
const cache = new Map<L8Tex, Promise<THREE.Texture | null>>();

export function loadL8(name: L8Tex): Promise<THREE.Texture | null> {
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

/** 贴图到了就换上 map（可选兼作凹凸），repeat 照给的 */
export function useL8Tex(mat: THREE.MeshStandardMaterial, name: L8Tex, o: { repeat?: [number, number]; bump?: number } = {}): void {
  void loadL8(name).then((t0) => {
    if (!t0) return;
    const t = t0.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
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

/** 程序画的窗棂（菱花格）：月光聚光灯的 map 的底子，l8_yuechuang 到了就换 */
export function latticeCookie(n = 512, cells = 7): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, n, n);
  // 圆窗：外面全黑，里面亮，棂条压暗
  g.save();
  g.beginPath();
  g.arc(n / 2, n / 2, n * 0.46, 0, Math.PI * 2);
  g.clip();
  const grd = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n * 0.46);
  grd.addColorStop(0, '#fff');
  grd.addColorStop(0.85, '#eee');
  grd.addColorStop(1, '#888');
  g.fillStyle = grd;
  g.fillRect(0, 0, n, n);
  g.strokeStyle = '#000';
  g.lineWidth = n * 0.022;
  const step = n / cells;
  for (let i = -8; i <= 16; i++) {
    g.beginPath();
    g.moveTo(i * step, 0);
    g.lineTo(i * step + n, n);
    g.stroke();
    g.beginPath();
    g.moveTo(i * step, n);
    g.lineTo(i * step + n, 0);
    g.stroke();
  }
  g.lineWidth = n * 0.03;
  g.beginPath();
  g.arc(n / 2, n / 2, n * 0.45, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 程序画的藻顶：深色木格 + 一圈斗八，l8_zaojing 到了就换 */
export function zaojingCanvas(n = 1024): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a2a1c';
  g.fillRect(0, 0, n, n);
  const cell = n / 8;
  g.strokeStyle = '#1a120b';
  g.lineWidth = cell * 0.16;
  for (let i = 0; i <= 8; i++) {
    g.beginPath();
    g.moveTo(i * cell, 0);
    g.lineTo(i * cell, n);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i * cell);
    g.lineTo(n, i * cell);
    g.stroke();
  }
  // 每格里一朵褪了色的团花
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      const x = (i + 0.5) * cell;
      const y = (j + 0.5) * cell;
      g.fillStyle = (i + j) % 2 ? 'rgba(70,96,92,0.55)' : 'rgba(120,58,40,0.5)';
      g.beginPath();
      g.arc(x, y, cell * 0.26, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(190,150,90,0.35)';
      g.lineWidth = cell * 0.03;
      g.beginPath();
      g.arc(x, y, cell * 0.33, 0, Math.PI * 2);
      g.stroke();
    }
  return c;
}
