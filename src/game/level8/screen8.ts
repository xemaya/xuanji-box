import * as THREE from 'three';
import { canvasTex } from '../mats';
import { SCREEN } from '../level7/station7';

/**
 * 漆屏在月下的样子（2026-12-22，DESIGN「2026-12-22 简化」第 7 条）。漆是黑的，月光照不亮它，夜里远看像一块黑板：
 * 正面（对着铜人）落一片淡淡的窗影和竹影，背面（对着书案）是一幅旧描金——山、水、一轮月。
 * 都是画好的一层，加色、不受光、不投影、不挡点击。
 */
export function dressScreen(parent: THREE.Group): THREE.Group {
  const root = new THREE.Group();
  const W = 900;
  const H = Math.round((W * SCREEN.h) / SCREEN.w);
  const make = (draw: (g: CanvasRenderingContext2D) => void, front: boolean, opacity: number) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    draw(c.getContext('2d')!);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN.w, SCREEN.h),
      new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    const side = front ? 1 : -1;
    m.position.copy(SCREEN.c).addScaledVector(SCREEN.n, front ? 0.03 : -0.15);
    m.rotation.y = Math.atan2(SCREEN.n.x * side, SCREEN.n.z * side);
    m.renderOrder = 2;
    m.userData.fx = true;
    m.raycast = () => {};
    root.add(m);
  };
  // 软边：四周淡出
  const vignette = (g: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number) => {
    g.globalCompositeOperation = 'destination-in';
    const v = g.createRadialGradient(cx, cy, r0, cx, cy, r1);
    v.addColorStop(0, 'rgba(0,0,0,1)');
    v.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
  };
  // ---- 正面：斜斜一片窗影，几竿竹
  make(
    (g) => {
      g.save();
      g.transform(1, 0.16, -0.22, 1, 150, 30);
      g.filter = 'blur(5px)';
      g.fillStyle = '#9db7e6';
      const cw = 118;
      const ch = 150;
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) g.fillRect(40 + i * cw, 40 + j * ch, cw - 13, ch - 13);
      g.restore();
      g.globalCompositeOperation = 'destination-out';
      g.filter = 'blur(3px)';
      g.strokeStyle = g.fillStyle = 'rgba(0,0,0,0.9)';
      for (const [x, lean] of [[210, 0.1], [330, -0.06], [640, 0.13]] as const) {
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(x, H);
        g.lineTo(x + lean * H, 0);
        g.stroke();
        for (let n = 0; n < 15; n++) {
          const y = 60 + ((n * 173) % 760);
          const a = (n % 2 ? 0.5 : 2.4) + Math.sin(n * 3.1 + x) * 0.5;
          g.save();
          g.translate(x + lean * (H - y), y);
          g.rotate(a);
          g.beginPath();
          g.ellipse(48, 0, 50, 7, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }
      g.filter = 'none';
      vignette(g, W * 0.52, H * 0.42, 120, 620);
    },
    true,
    0.1,
  );
  // ---- 背面：旧描金的山水
  make(
    (g) => {
      const gold = (a: number) => `rgba(206,158,84,${a})`;
      g.lineCap = g.lineJoin = 'round';
      const ridge = (y0: number, amp: number, seed: number, line: number, wash: number) => {
        const y = (x: number) =>
          y0 - amp * (0.55 * Math.abs(Math.sin(x * 0.0061 + seed)) ** 1.6 + 0.3 * Math.abs(Math.sin(x * 0.0147 + seed * 2.3)) + 0.12 * Math.sin(x * 0.041 + seed * 5) + 0.05 * Math.sin(x * 0.11 + seed));
        const trace = () => {
          g.beginPath();
          for (let x = 36; x <= W - 36; x += 4) g[x === 36 ? 'moveTo' : 'lineTo'](x, y(x));
        };
        trace();
        g.strokeStyle = gold(line);
        g.lineWidth = 3;
        g.stroke();
        g.lineTo(W - 36, y0 + 120);
        g.lineTo(36, y0 + 120);
        g.closePath();
        const w = g.createLinearGradient(0, y0 - amp, 0, y0 + 60);
        w.addColorStop(0, gold(wash));
        w.addColorStop(1, gold(0));
        g.fillStyle = w;
        g.fill();
        // 皴：顺着山势往下的短线
        g.lineWidth = 1.4;
        for (let i = 0; i < 90; i++) {
          const x = 44 + ((i * 379) % (W - 88));
          const y1 = y(x) + 8 + ((i * 53) % 40);
          g.strokeStyle = gold(line * 0.4);
          g.beginPath();
          g.moveTo(x, y1);
          g.quadraticCurveTo(x + 5, y1 + 16, x + (i % 2 ? 13 : -9), y1 + 30 + (i % 5) * 6);
          g.stroke();
        }
      };
      // 月：压金箔的一轮，外头一圈晕
      const mx = 640;
      const my = 210;
      const halo = g.createRadialGradient(mx, my, 40, mx, my, 250);
      halo.addColorStop(0, 'rgba(220,196,150,0.3)');
      halo.addColorStop(1, 'rgba(220,196,150,0)');
      g.fillStyle = halo;
      g.fillRect(0, 0, W, H);
      const disc = g.createRadialGradient(mx - 16, my - 16, 10, mx, my, 68);
      disc.addColorStop(0, 'rgba(240,214,160,0.75)');
      disc.addColorStop(1, 'rgba(206,162,92,0.55)');
      g.fillStyle = disc;
      g.beginPath();
      g.arc(mx, my, 66, 0, Math.PI * 2);
      g.fill();
      ridge(520, 210, 0.7, 0.35, 0.1);
      ridge(650, 190, 2.1, 0.5, 0.14);
      ridge(790, 150, 4.0, 0.7, 0.18);
      // 水纹
      g.lineWidth = 2;
      for (let i = 0; i < 26; i++) {
        const x = 60 + ((i * 271) % (W - 260));
        const y = 820 + ((i * 37) % 110);
        g.strokeStyle = gold(0.18 + (i % 4) * 0.06);
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + 40, y - 7, x + 90, y + 7, x + 140, y);
        g.stroke();
      }
      // 雁
      g.strokeStyle = gold(0.6);
      g.lineWidth = 3;
      for (const [x, y, k] of [[250, 190, 1], [312, 226, 0.8], [196, 244, 0.7]] as const) {
        g.beginPath();
        g.moveTo(x - 22 * k, y - 8 * k);
        g.quadraticCurveTo(x - 8 * k, y - 14 * k, x, y);
        g.quadraticCurveTo(x + 9 * k, y - 14 * k, x + 24 * k, y - 7 * k);
        g.stroke();
      }
      // 双线边框
      for (const [m, w, a] of [[20, 4, 0.5], [32, 1.6, 0.4]] as const) {
        g.lineWidth = w;
        g.strokeStyle = gold(a);
        g.strokeRect(m, m, W - m * 2, H - m * 2);
      }
      // 年头久了，金磨掉一些
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 260; i++) {
        const x = (i * 397) % W;
        const y = (i * 211) % H;
        const r = 8 + ((i * 31) % 46);
        const w = g.createRadialGradient(x, y, 0, x, y, r);
        w.addColorStop(0, 'rgba(0,0,0,0.4)');
        w.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = w;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      g.globalCompositeOperation = 'source-over';
    },
    false,
    0.42,
  );
  parent.add(root);
  return root;
}
