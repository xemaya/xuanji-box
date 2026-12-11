import * as THREE from 'three';
import { canvasTex, disc, lathe, shadowed, type Mats } from '../mats';
import { drawBand } from './flower5';
import { useL5Tex } from './tex5';

/** 师父两面镜子的半径（透光镜是第一关那一件，半径 0.43） */
export const MASTER_R = 0.6;

/**
 * 师父的镜子：铜镜和昭明镜从外面看一模一样（DESIGN「器物」：放进日光里才看出昭明镜也透光）。
 * 镜面朝 +Z（白铜，极亮），镜背朝 −Z：昭明镜背的锈色（AI 贴图 l5_zhaoming）、半球钮。
 * ribbon：钮上系一条绶（昭明镜从抽屉里出来就系着，挪过几轮也认得出哪面是哪面）。
 */
export function buildMasterMirror(m: Mats, ribbon: boolean): THREE.Group {
  const g = new THREE.Group();
  const R = MASTER_R;
  // 老铜：比案上新铜件暗、带点绿（G3 美术评审 r1：光滑的新铜环一眼是占位）；镜缘再做旧一档，不留新黄铜的亮光（主 session G3）
  const aged = (m.bronze as THREE.MeshStandardMaterial).clone();
  aged.color.set(0x5f5a44);
  aged.roughness = Math.max(aged.roughness, 0.7);
  aged.metalness = Math.min(aged.metalness, 0.45);
  // 镜缘单独一份：暗褐铜底上一层灰绿锈斑，细看的灯下也不发白（G4：原来一圈浅灰粉，像塑料圈）
  // 和锈过的镜背一样用不带高光的材质（细看那盏灯很强，标准材质的镜缘被照成一圈浅灰）
  const rimMat = new THREE.MeshLambertMaterial({ color: 0xb09c7c, map: patina() });
  // 镜缘：宽素缘，略高出镜背；镜面那一侧只留一道窄唇，镜面是下面那片微凸的白铜
  const rim = lathe(
    [
      [R - 0.1, -0.03],
      [R - 0.06, -0.07],
      [R, -0.06],
      [R + 0.01, 0],
      [R - 0.005, 0.032],
      [R - 0.03, 0.03],
    ],
    rimMat,
    64,
  );
  g.add(rim);
  // 镜体：往镜面那边让开，别和背面贴图挤在同一个深度上（挤着会闪，细看时整面发灰）
  const back0 = disc(R - 0.09, 0.05, aged, 48);
  back0.position.z = 0.012;
  g.add(back0);
  // 镜面：微凸的白铜（一片大球的球冠，中心高出镜缘一点）
  const SR = R * 8;
  const cap = Math.asin((R - 0.02) / SR);
  const face = new THREE.Mesh(new THREE.SphereGeometry(SR, 48, 6, 0, Math.PI * 2, 0, cap), new THREE.MeshStandardMaterial({ color: 0xdfe6e2, metalness: 1, roughness: 0.06 }));
  face.rotation.x = Math.PI / 2;
  face.position.z = 0.05 - SR;
  g.add(face);
  // 镜背：贴图（连弧、字、锈都在图上），兼作凹凸
  // 锈过的背：锈层不反光。用不带高光的材质（标准材质在细看的灯下会把整面锈照成一层灰白，贴图的绿锈全没了）
  const backMat = new THREE.MeshLambertMaterial({ color: 0xd8ccb0 });
  useL5Tex(backMat as unknown as THREE.MeshStandardMaterial, 'l5_zhaoming', { wrap: THREE.ClampToEdgeWrapping, bump: 0.0025 });
  const back = new THREE.Mesh(new THREE.CircleGeometry(R - 0.065, 64), backMat);
  back.rotation.y = Math.PI;
  back.position.z = -0.032;
  g.add(back);
  // 铭带：昭明镜的铭一圈（程序画，和映在墙上的那朵花同一套排法），压在贴图的柿蒂纹外面
  const insc = new THREE.Mesh(
    new THREE.CircleGeometry(R - 0.065, 64),
    new THREE.MeshLambertMaterial({ map: inscription(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  insc.rotation.y = Math.PI;
  insc.position.z = -0.034;
  g.add(insc);
  // 钮：半球，钮座一圈
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), aged);
  knob.rotation.x = -Math.PI / 2;
  knob.position.z = -0.03;
  knob.scale.y = 0.8;
  g.add(knob);
  // 钮座：和锈过的镜背一个颜色，不反光（原来一圈亮金环，G3 美术评审 r3）
  const seat = disc(0.13, 0.016, new THREE.MeshLambertMaterial({ color: 0x5c5a40 }), 32);
  seat.position.z = -0.038;
  g.add(seat);
  if (ribbon) g.add(buildRibbon());
  g.userData.ribbon = ribbon;
  return shadowed(g);
}

let patinaTex: THREE.Texture | null = null;
/** 老铜的锈斑：暗褐底、灰绿和土黄的斑，绕镜缘一圈（u 绕圈、v 沿剖面） */
function patina(): THREE.Texture {
  if (patinaTex) return patinaTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3e3424';
  g.fillRect(0, 0, 512, 64);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 512;
    const y = rnd() * 64;
    const r = 2 + rnd() * 9;
    const green = rnd() < 0.55;
    g.fillStyle = green ? `rgba(78,92,70,${0.14 + rnd() * 0.2})` : `rgba(96,78,48,${0.12 + rnd() * 0.18})`;
    g.beginPath();
    g.ellipse(x, y, r * 1.6, r * 0.7, 0, 0, Math.PI * 2);
    g.fill();
  }
  // 磨亮的一道：镜缘最高处手摸得多，露一点铜色
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0.42, 'rgba(150,118,72,0)');
  gr.addColorStop(0.55, 'rgba(130,100,60,0.3)');
  gr.addColorStop(0.68, 'rgba(150,118,72,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 64);
  patinaTex = canvasTex(c);
  patinaTex.wrapS = THREE.RepeatWrapping;
  patinaTex.repeat.set(3, 1);
  return patinaTex;
}

let inscTex: THREE.Texture | null = null;
/**
 * 镜背上面那一层：铭带（阴面一道暗字，左上错开一道浅色的边，铸出来的字有棱），
 * 和钮外的内向八连弧（AI 贴图那一圈是八根辐条，像车轮：G3 美术评审 r2）。
 * 连弧这一圈先用贴图里素地那一环的锈色盖住辐条（同一张图缩小几档、一环一环套进去，锈色连得上），再画起棱的连弧。
 */
function inscription(): THREE.Texture {
  if (inscTex) return inscTex;
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const H = S / 2;
  const band = () => {
    g.save();
    g.translate(H, H);
    const r = H * 0.765;
    g.save();
    g.translate(-2.5, -2.5);
    drawBand(g, '月', r, 'rgba(226,206,160,0.5)', 1.1, 0.5);
    g.restore();
    drawBand(g, '月', r, 'rgba(34,28,18,0.88)', 1.1, 0.5);
    g.restore();
  };
  band();
  inscTex = canvasTex(c);
  const tex = inscTex;
  const img = new Image();
  img.onload = () => {
    g.clearRect(0, 0, S, S);
    // 素地那一环在贴图半径 0.66–0.84 之间；缩小 s 倍落到 0.66s–0.84s，几档套满 0.24–0.63
    for (const [s, rot] of [
      [0.76, 0.7],
      [0.6, 2.1],
      [0.47, 3.9],
      [0.37, 5.2],
    ] as const) {
      g.save();
      g.beginPath();
      g.arc(H, H, H * Math.min(0.63, 0.84 * s), 0, Math.PI * 2);
      g.arc(H, H, H * Math.max(0.235, 0.66 * s), 0, Math.PI * 2, true);
      g.clip();
      g.translate(H, H);
      g.rotate(rot);
      g.scale(s, s);
      g.drawImage(img, -H, -H, S, S);
      g.restore();
    }
    g.save();
    g.translate(H, H);
    // 起棱的线：左上一道亮、右下一道暗，中间一道锈色
    const ridge = (path: () => void, w: number) => {
      for (const [dx, col, lw] of [
        [-2, 'rgba(206,186,136,0.55)', w],
        [2, 'rgba(16,13,8,0.75)', w],
        [0, 'rgba(96,98,72,0.95)', w * 0.7],
      ] as const) {
        g.save();
        g.translate(dx, dx);
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.lineCap = 'round';
        path();
        g.stroke();
        g.restore();
      }
    };
    // 钮座外一圈、连弧外一圈
    ridge(() => {
      g.beginPath();
      g.arc(0, 0, H * 0.25, 0, Math.PI * 2);
    }, 9);
    ridge(() => {
      g.beginPath();
      g.arc(0, 0, H * 0.62, 0, Math.PI * 2);
    }, 10);
    // 内向八连弧：八段弧首尾相接成一圈花边，弧背朝外、相接的尖朝里（原来八个半圆互相压着，读成一串相交的圆：G3 美术评审 r3）
    const n = 8;
    const hh = Math.PI / n;
    const d = H * 0.4;
    const rr = d * Math.sin(hh) * 1.3;
    // 相邻两圆靠里的那个交点：在两圆心的分角线上，离圆心 rho
    const rho = d * Math.cos(hh) - Math.sqrt(rr * rr - d * d * Math.sin(hh) * Math.sin(hh));
    ridge(() => {
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + hh;
        const cx = Math.cos(a) * d;
        const cy = Math.sin(a) * d;
        const t0 = Math.atan2(Math.sin(a - hh) * rho - cy, Math.cos(a - hh) * rho - cx);
        const t1 = Math.atan2(Math.sin(a + hh) * rho - cy, Math.cos(a + hh) * rho - cx);
        const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
        g.arc(cx, cy, rr, a - Math.abs(wrap(t0 - a)), a + Math.abs(wrap(t1 - a)), false);
      }
      g.closePath();
    }, 11);
    g.restore();
    band();
    tex.needsUpdate = true;
  };
  img.src = './tex/l5_zhaoming.webp';
  return tex;
}

/**
 * 绶：一根深绛色的丝绦（圆的编绳，有斜纹），穿过钮孔打一个平结，两头从镜子下缘垂下来，绳头各一小束穗子。
 * （原来是平涂正红的宽带、打成蝴蝶结，全关最跳的一块颜色、像礼品：主 session G3）
 */
function buildRibbon(): THREE.Object3D {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const x = c.getContext('2d')!;
  x.fillStyle = '#5e2216';
  x.fillRect(0, 0, 64, 16);
  // 编绳的斜纹：一道亮一道暗
  for (let i = -16; i < 64; i += 6) {
    x.strokeStyle = 'rgba(150,72,48,0.55)';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(i, 16);
    x.lineTo(i + 8, 0);
    x.stroke();
    x.strokeStyle = 'rgba(20,6,4,0.5)';
    x.lineWidth = 1;
    x.beginPath();
    x.moveTo(i + 3, 16);
    x.lineTo(i + 11, 0);
    x.stroke();
  }
  const tex = canvasTex(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 1);
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  const plain = new THREE.MeshLambertMaterial({ color: 0x4e1c12 });
  const g = new THREE.Group();
  const cord = (pts: THREE.Vector3[], r: number) => {
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r, 7), mat);
    mesh.castShadow = true;
    g.add(mesh);
    return pts[pts.length - 1];
  };
  // 钮上一个平结：一小团，左右各压出一道
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), mat);
  knot.position.set(0, -0.02, -0.12);
  knot.scale.set(1.25, 0.85, 0.75);
  g.add(knot);
  // 两头沿镜背往下，过了镜缘垂下去，长短错开一点
  const ends = [
    cord([new THREE.Vector3(-0.03, -0.03, -0.12), new THREE.Vector3(-0.05, -0.25, -0.1), new THREE.Vector3(-0.08, -0.52, -0.09), new THREE.Vector3(-0.1, -0.74, -0.11), new THREE.Vector3(-0.11, -0.96, -0.12)], 0.016),
    cord([new THREE.Vector3(0.03, -0.03, -0.12), new THREE.Vector3(0.05, -0.24, -0.1), new THREE.Vector3(0.09, -0.5, -0.09), new THREE.Vector3(0.12, -0.7, -0.11), new THREE.Vector3(0.14, -0.88, -0.13)], 0.016),
  ];
  // 穗子：绳头一小束
  for (const e of ends) {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), plain);
    head.position.copy(e);
    g.add(head);
    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 10, 1, true), plain);
    tassel.position.copy(e).add(new THREE.Vector3(0, -0.09, 0));
    tassel.rotation.x = Math.PI;
    g.add(tassel);
  }
  return g;
}
