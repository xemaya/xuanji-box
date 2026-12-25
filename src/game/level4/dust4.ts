import * as THREE from 'three';

/** 轮子撞上东西时脚边腾起的一小团土：平时不画，腾起来的时候也只多一次绘制 */
export interface Dust {
  /** 从 at 往 dir 那边腾起来（世界坐标），k 是多大一团 */
  puff(at: THREE.Vector3[], dir: THREE.Vector3, k?: number): void;
  update(dt: number): void;
}

const N = 48, LIFE = 1.05;

export function buildDust(scene: THREE.Scene): Dust {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,.55)');
  r.addColorStop(0.45, 'rgba(255,255,255,.26)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(0.95, 0.72, 0.47), size: 0.1, transparent: true, opacity: 0, depthWrite: false });
  const m = new THREE.Points(geo, mat);
  m.frustumCulled = false;
  m.visible = false;
  m.renderOrder = 4;
  scene.add(m);
  let t = LIFE, big = 1;
  return {
    puff(at, dir, k = 1) {
      big = k;
      t = 0;
      m.visible = true;
      for (let i = 0; i < N; i++) {
        const p = at[i % at.length], a = Math.random() * Math.PI * 2, s = 0.06 + 0.24 * Math.random();
        pos.set([p.x + 0.06 * Math.cos(a), p.y + 0.02 + 0.03 * Math.random(), p.z + 0.09 * Math.sin(a)], i * 3);
        vel.set([dir.x * 0.2 * Math.random() + s * Math.cos(a), 0.08 + 0.24 * Math.random(), dir.z * 0.2 * Math.random() + s * Math.sin(a)], i * 3);
      }
      geo.attributes.position.needsUpdate = true;
    },
    update(dt) {
      if (!m.visible) return;
      t += dt;
      const k = t / LIFE;
      if (k >= 1) return void (m.visible = false);
      const drag = Math.exp(-dt * 3.2);
      for (let i = 0; i < N * 3; i++) {
        pos[i] += vel[i] * dt;
        vel[i] *= drag;
      }
      geo.attributes.position.needsUpdate = true;
      mat.size = (0.1 + 0.2 * Math.sqrt(k)) * (0.7 + 0.3 * big);
      mat.opacity = 0.78 * (0.5 + 0.5 * big) * Math.min(1, k * 12) * (1 - k) * (1 - k);
    },
  };
}
