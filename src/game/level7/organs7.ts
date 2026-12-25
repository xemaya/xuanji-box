import * as THREE from 'three';
import type { Organ } from './logic';
import { joined, PI, V } from './shell7';

/**
 * 五脏的形：槽、木件、物品栏里的都从这里取，形状对得上。木件是黄杨木雕的，鼓起来、分叶、错金；
 * 正面刻一个字，不认字也没关系，看形状就知道是哪个槽。
 */

type P2 = [number, number];
type SolidOrgan = Exclude<Organ, '心'>;

export function organShape(o: SolidOrgan): THREE.Shape {
  const s = new THREE.Shape();
  if (o === '肺') {
    // 两瓣，顶上一截气管连着
    s.moveTo(0, 0.1);
    s.bezierCurveTo(-0.04, 0.1, -0.06, 0.08, -0.1, 0.08);
    s.bezierCurveTo(-0.2, 0.08, -0.29, 0.02, -0.29, -0.04);
    s.bezierCurveTo(-0.29, -0.09, -0.22, -0.11, -0.15, -0.1);
    s.bezierCurveTo(-0.08, -0.09, -0.04, -0.05, 0, -0.03);
    s.bezierCurveTo(0.04, -0.05, 0.08, -0.09, 0.15, -0.1);
    s.bezierCurveTo(0.22, -0.11, 0.29, -0.09, 0.29, -0.04);
    s.bezierCurveTo(0.29, 0.02, 0.2, 0.08, 0.1, 0.08);
    s.bezierCurveTo(0.06, 0.08, 0.04, 0.1, 0, 0.1);
  } else if (o === '肝') {
    // 宽楔，一头圆大、一头收尖
    s.moveTo(-0.15, 0.06);
    s.bezierCurveTo(-0.05, 0.11, 0.08, 0.1, 0.14, 0.05);
    s.bezierCurveTo(0.17, 0.02, 0.15, -0.02, 0.11, -0.04);
    s.bezierCurveTo(0.03, -0.08, -0.08, -0.11, -0.13, -0.08);
    s.bezierCurveTo(-0.18, -0.05, -0.19, 0.03, -0.15, 0.06);
  } else if (o === '脾') {
    // 竖着的一弯长月
    s.moveTo(0.02, 0.14);
    s.bezierCurveTo(0.09, 0.11, 0.1, -0.08, 0.03, -0.14);
    s.bezierCurveTo(-0.01, -0.17, -0.06, -0.13, -0.03, -0.09);
    s.bezierCurveTo(0.01, -0.03, 0.0, 0.06, -0.04, 0.1);
    s.bezierCurveTo(-0.06, 0.13, -0.02, 0.16, 0.02, 0.14);
  } else {
    // 肾：一对并排的腰子，中间一道连着
    s.moveTo(-0.02, 0.0);
    s.bezierCurveTo(-0.03, 0.06, -0.08, 0.07, -0.12, 0.06);
    s.bezierCurveTo(-0.18, 0.04, -0.18, -0.05, -0.12, -0.065);
    s.bezierCurveTo(-0.07, -0.075, -0.03, -0.05, -0.02, -0.02);
    s.lineTo(0.02, -0.02);
    s.bezierCurveTo(0.03, -0.05, 0.07, -0.075, 0.12, -0.065);
    s.bezierCurveTo(0.18, -0.05, 0.18, 0.04, 0.12, 0.06);
    s.bezierCurveTo(0.08, 0.07, 0.03, 0.06, 0.02, 0.0);
    s.lineTo(-0.02, 0.0);
  }
  return s;
}

/** 一瓣：轮廓往一根「脊」上收着鼓起来（截面是四分之一椭圆），背面是平的 */
function puff(outline: P2[], spine: P2[], h: number, back = 0.02, rows = 9): THREE.BufferGeometry {
  // 轮廓重新等距取点，朝逆时针
  const c = new THREE.CatmullRomCurve3(outline.map(([x, y]) => V(x, y, 0)), true, 'catmullrom', 0.5);
  const pts = c.getSpacedPoints(72).slice(0, -1).map((p) => [p.x, p.y] as P2);
  let area = 0;
  pts.forEach(([x, y], i) => {
    const [a, b] = pts[(i + 1) % pts.length];
    area += x * b - a * y;
  });
  if (area < 0) pts.reverse();
  const near = ([x, y]: P2): P2 => {
    let best: P2 = spine[0];
    let d = Infinity;
    for (let i = 0; i < spine.length - 1; i++) {
      const [ax, ay] = spine[i];
      const [bx, by] = spine[i + 1];
      const l = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l));
      const q: P2 = [ax + (bx - ax) * t, ay + (by - ay) * t];
      const e = (q[0] - x) ** 2 + (q[1] - y) ** 2;
      if (e < d) ((d = e), (best = q));
    }
    return best;
  };
  const N = pts.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const row = (k: number, z: number) => {
    for (let i = 0; i <= N; i++) {
      const p = pts[i % N];
      const q = near(p);
      const x = q[0] + (p[0] - q[0]) * k;
      const y = q[1] + (p[1] - q[1]) * k;
      pos.push(x, y, z);
      uv.push(x * 1.5 + 0.5, y * 1.5 + 0.5);
    }
  };
  row(0.9, -back);
  row(1, -back + 0.012);
  for (let j = 0; j <= rows; j++) {
    const a = (j / rows) * (PI / 2);
    row(Math.pow(Math.cos(a), 0.8), h * Math.sin(a));
  }
  const S = N + 1;
  for (let j = 0; j < rows + 2; j++)
    for (let i = 0; i < N; i++) {
      const a = j * S + i;
      const b = a + S;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 轮廓上 x 在某一侧的那一半（肺、肾是左右两瓣） */
const half = (o: SolidOrgan, s: 1 | -1, cut: number): P2[] =>
  organShape(o)
    .getPoints(14)
    .filter((p) => p.x * s > cut)
    .map((p) => [p.x, p.y]);
const whole = (o: SolidOrgan): P2[] => organShape(o).getPoints(14).map((p) => [p.x, p.y]);

const line = (pts: [number, number, number][], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), false, 'centripetal'), pts.length * 8, r, 6);
const ringAt = (x: number, y: number, z: number, R: number, r: number) => new THREE.TorusGeometry(R, r, 7, 24).translate(x, y, z);

/** 每件：木的、金的、刻线，和字刻在哪 [x, y, z, 大小] */
function organParts(o: SolidOrgan): { wood: THREE.BufferGeometry; gold: THREE.BufferGeometry; cut: THREE.BufferGeometry; glyph: [number, number, number, number] } {
  if (o === '肺') {
    const wood = [1, -1].map((s) => puff(half(o, s as 1 | -1, 0.012), [[s * 0.06, 0.03], [s * 0.13, 0.0], [s * 0.215, -0.035]], 0.06));
    wood.push(new THREE.CylinderGeometry(0.026, 0.03, 0.1, 16).translate(0, 0.055, 0.02));
    return {
      wood: joined(wood),
      // 气管三道箍、往两瓣分的叉
      gold: joined([...[0.022, 0.052, 0.084].map((y) => new THREE.TorusGeometry(0.029, 0.006, 6, 20).rotateX(PI / 2).translate(0, y, 0.02)), ...[1, -1].map((s) => line([[0, 0.02, 0.05], [s * 0.045, 0.016, 0.062], [s * 0.1, -0.006, 0.066]], 0.0055))]),
      cut: joined([1, -1].flatMap((s) => [line([[s * 0.13, 0.02, 0.058], [s * 0.19, -0.002, 0.056], [s * 0.245, -0.03, 0.04]], 0.0032), line([[s * 0.09, -0.02, 0.058], [s * 0.15, -0.052, 0.05], [s * 0.21, -0.066, 0.036]], 0.0032)])),
      glyph: [0, -0.012, 0.052, 0.05],
    };
  }
  if (o === '肝') {
    // 大叶压着小叶，底下一粒胆
    return {
      wood: joined([puff(whole(o), [[-0.09, -0.012], [0.0, 0.01], [0.09, 0.02]], 0.062), puff([[-0.02, 0.05], [0.07, 0.062], [0.118, 0.03], [0.09, -0.012], [0.02, -0.03], [-0.03, 0.0]], [[0.0, 0.014], [0.07, 0.024]], 0.082, 0)]),
      gold: joined([line([[-0.036, 0.0, 0.066], [0.02, -0.034, 0.05], [0.094, -0.012, 0.05], [0.124, 0.03, 0.028]], 0.0048), new THREE.SphereGeometry(0.02, 14, 10).scale(0.8, 1.25, 0.8).translate(0.045, -0.052, 0.04)]),
      cut: joined([line([[-0.15, 0.03, 0.04], [-0.11, 0.05, 0.05], [-0.05, 0.058, 0.05]], 0.003), line([[-0.14, -0.05, 0.036], [-0.09, -0.066, 0.036], [-0.03, -0.062, 0.03]], 0.003)]),
      glyph: [-0.085, -0.008, 0.064, 0.075],
    };
  }
  if (o === '脾') {
    return {
      wood: puff(whole(o), [[0.0, 0.115], [0.038, 0.05], [0.042, -0.03], [0.012, -0.105]], 0.056),
      gold: joined([line([[-0.02, 0.125, 0.034], [0.0, 0.1, 0.058], [0.038, 0.1, 0.05], [0.058, 0.112, 0.024]], 0.0048), line([[-0.028, -0.104, 0.028], [0.0, -0.092, 0.056], [0.036, -0.1, 0.05], [0.052, -0.106, 0.022]], 0.0048)]),
      cut: joined([[0.062, 0.03], [0.069, -0.05]].map(([x, y]) => line([[x - 0.012, y + 0.028, 0.05], [x + 0.006, y, 0.038], [x - 0.008, y - 0.028, 0.044]], 0.003))),
      glyph: [0.034, 0.008, 0.057, 0.062],
    };
  }
  return {
    wood: joined([1, -1].map((s) => puff(half('肾', s as 1 | -1, 0.021), [[s * 0.1, 0.022], [s * 0.112, -0.022]], 0.062))),
    gold: joined([line([[-0.05, 0.0, 0.03], [-0.025, -0.008, 0.044], [0.025, -0.008, 0.044], [0.05, 0.0, 0.03]], 0.0085), ringAt(0, -0.008, 0.044, 0.018, 0.006)]),
    cut: joined([1, -1].map((s) => line([[s * 0.055, 0.034, 0.034], [s * 0.072, 0.0, 0.05], [s * 0.06, -0.04, 0.036]], 0.0032))),
    glyph: [-0.112, 0.0, 0.063, 0.062],
  };
}

const INK = new THREE.MeshStandardMaterial({ color: 0x2a180c, roughness: 0.9, metalness: 0 });
function glyphMesh(o: SolidOrgan, [x, y, z, s]: [number, number, number, number]): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.font = `bold 96px 'Kaiti SC', 'STKaiti', 'KaiTi', 'Songti SC', serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(o, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  // 刻字填墨
  const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshStandardMaterial({ color: 0x140c07, roughness: 0.45, alphaMap: t, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.set(x, y, z + 0.0015);
  return m;
}

/** 造一件（四件木的；心是灯笼，见 items7）。正面朝 +Z，背面贴着槽板 */
export function buildOrgan(o: SolidOrgan, wood: THREE.Material, gold: THREE.Material): THREE.Group {
  const p = organParts(o);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(p.wood, wood), new THREE.Mesh(p.gold, gold), new THREE.Mesh(p.cut, INK), glyphMesh(o, p.glyph));
  g.traverse((m) => (m.castShadow = m.receiveShadow = true));
  // 刻的线、填的字贴着木头，影子里看不出来
  for (const m of g.children.slice(2)) m.userData.thin = true;
  return g;
}
