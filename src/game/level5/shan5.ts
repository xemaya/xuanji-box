import * as THREE from 'three';
import { ease, tween } from '../../engine/tween';
import { canvasTex } from '../mats';
import { glowSprite } from './station5';
import type { L5Env } from './env5';

/** 一点高光：当中一粒亮，横竖两道细芒 */
function star(): THREE.Sprite {
  const s = glowSprite(1, 0xffe6b4);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.translate(64, 64);
  for (const [a, l, w] of [[0, 62, 5], [Math.PI / 2, 62, 5], [Math.PI / 4, 26, 4], [-Math.PI / 4, 26, 4]]) {
    g.save();
    g.rotate(a);
    g.scale(1, w / l);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, l);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.5)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.beginPath();
    g.arc(0, 0, l, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  (s.material as THREE.SpriteMaterial).map?.dispose();
  (s.material as THREE.SpriteMaterial).map = canvasTex(c);
  // 贴着板面的一点亮，斜着看也不该让板子切掉半边；朝不朝着人另外判（flash）
  s.material.depthTest = false;
  s.renderOrder = 12;
  s.visible = false;
  return s;
}

/** 退回总览、停下来以后，还没动过的着手处轮着闪一下：背着人的那一面不闪。不加字幕 */
export function setupShan(env: L5Env, list: { on: THREE.Object3D; at: [number, number, number]; when: () => boolean }[]): void {
  const { rig, stage } = env.ctx;
  const spots = list.map((o) => {
    const s = star();
    s.position.set(...o.at);
    o.on.add(s);
    return { ...o, s };
  });
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  const flash = (s: THREE.Sprite) => {
    // 那一面背着人，就不闪
    s.getWorldPosition(p);
    n.set(0, 0, 1).transformDirection(s.parent!.matrixWorld);
    if (n.dot(p.sub(stage.camera.position).normalize()) > -0.08) return;
    const m = s.material as THREE.SpriteMaterial;
    s.visible = true;
    void tween(1.15, (k) => {
      const v = Math.sin(k * Math.PI);
      m.opacity = v * v;
      m.rotation = 0.5 * k;
      s.scale.setScalar(0.3 + 0.55 * v);
    }, ease.linear).then(() => (s.visible = false));
  };
  let t = 0;
  let next = 0.5;
  stage.onUpdate((dt) => {
    if (rig.current?.id !== 'an5' || rig.busy || env.busy.on || !env.active()) return void ([t, next] = [0, 0.5]);
    t += dt;
    if (t < next) return;
    next = t + 9;
    spots.filter((o) => o.when()).forEach((o, i) => window.setTimeout(() => rig.current.id === 'an5' && flash(o.s), i * 420));
  });
}
