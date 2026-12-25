import * as THREE from 'three';
import { mergeGeometries as fuse } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, canvasTex, FONT_SEAL, type Mats } from '../mats';
import { padMat } from '../repair';
import { buildFrame } from './frame6';
import { STAR, tubeAng } from './logic';
import type { Shou } from './shou6';
import { envScale, l6Image, softSpecular, toneLacquer, useL6Tex } from './tex6';

/**
 * 钟磬架：黑漆朱绘的簨，两根青铜伏兽虡；挂六口甬钟（师父的编钟小样）和架端一只挂磬的空钩。
 * 甬钟：合瓦形（横截面是杏仁形）、于口上弧、钲部三十六枚、上有甬，甬上一道旋、旋上一个斡，钩子勾着斡挂起来。
 * 正鼓错金一朵涡纹；侧鼓铸一只小鸟纹（西周中期以后双音甬钟标第二音敲击点的做法）。整套钟上没有字。
 *
 * 坐标：架的本地原点在两虡之间的地面中点，+Z 朝外（朝书案、朝镜头），+X 往右（西）。
 */

/** 簨（横梁）中心高度（离地） */
const BEAM_Y = 8.8;
const BEAM_LEN = 17.4;
/** 六口钟挂在横梁上的 x，从左（大）到右（小） */
export const BELL_X = [-7.2, -5.05, -3.0, -1.05, 0.8, 2.55];
/** 架端挂磬的钩 */
export const HOOK_X = 5.9;
/** 钟体高（不含甬），从大到小 */
const HB = [2.4, 2.21, 2.03, 1.87, 1.72, 1.58];
/** 磬挂起来，鼓那头往下沉这么多（弧度）。磬上的星刻的时候先往回转这么多，挂起来才和案面上那颗一个朝向 */
export const QING_TILT = 0.12;
/** 钟往后仰一点（钟口朝前上），正鼓、侧鼓都对着镜头 */
const TILT = 0.16;

export interface Bell {
  /** 挂点（斡）处的转轴：钟晃就转它 */
  pivot: THREE.Group;
  /** 正鼓、侧鼓（左、右）三块点区 */
  zones: THREE.Mesh[];
  /** 钟身上半、甬两块点区：点了敲正鼓（G5 冷玩第二轮：点在钟的上半截没反应） */
  upper: THREE.Mesh[];
  /** 悬停描边（正鼓一块、侧鼓两块） */
  glows: THREE.Mesh[];
  /** 钟体高 */
  h: number;
  /** 钟身外壳 */
  shell: THREE.Mesh;
  /** 敲击点（本地，相对 pivot）：正鼓、左侧鼓、右侧鼓 */
  hitAt: THREE.Vector3[];
  /** 晃：振幅、相位、扭 */
  swing: { a: number; t: number; twist: number; side: number };
}

export interface Rack {
  root: THREE.Group;
  bells: Bell[];
  hook: THREE.Group;
  hookZone: THREE.Mesh;
  /** 磬挂上去的位置（本地） */
  qingAt: THREE.Group;
  /** 右头那只兽：角、下巴各自能动 */
  shou: Shou;
  /** 第 k 口钟的发声处（架子坐标）：正中、左小鸟、右小鸟 */
  hitAt(k: number): THREE.Vector3[];
  /** 磬的敲击点（架子坐标） */
  qingHit: THREE.Vector3;
  update(dt: number): void;
  /** 槌落在钟上的那一下：钟晃（侧鼓带一点扭） */
  swing(k: number, part?: number, amp?: number): void;
  /** 第 k 口（6 是玉磬）钟身亮一下：它自己奏的时候，看得见敲的是哪一口 */
  flare(k: number): void;
  /** 槌落在磬上 */
  swingQing(): void;
  /** 磬自己振起来（同声相应、玉振）：不落槌，磬身细细地颤、慢慢停 */
  hum(long?: boolean): void;
  /** 手拽着第 k 件往一边歪（0–5 钟、6 磬、7 空钩；左右、前后各 -1 … 1）。放手自己晃回来 */
  pull(k: number, x: number, z: number): void;
  letGo(k: number): void;
}

// ---------------------------------------------------------------------
//  甬钟几何
// ---------------------------------------------------------------------

/** 钟体半宽（铣间之半）、半厚（鼓间之半），v = 0 舞（顶）… 1 铣（口） */
const halfW = (h: number, v: number) => h * (0.29 + 0.095 * v);
const halfD = (h: number, v: number) => halfW(h, v) * 0.7;
const ARCH = 0.13;
/** 合瓦形：两铣尖、正面鼓起 */
function section(h: number, v: number, th: number): [number, number, number] {
  const a = halfW(h, v);
  const b = halfD(h, v);
  const s = Math.sin(th);
  const x = a * Math.cos(th);
  const z = b * s * (0.5 + 0.5 * Math.abs(s));
  const y = -v * h * (1 - ARCH * s * s);
  return [x, y, z];
}

function bellBodyGeometry(h: number): THREE.BufferGeometry {
  const NU = 72;
  const NV = 28;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= NV; j++) {
    const v = j / NV;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const [x, y, z] = section(h, v, u * Math.PI * 2);
      pos.push(x, y, z);
      uv.push(u, 1 - v);
    }
  }
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i;
      const b = a + NU + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 钟体表面上一点和它的外法线（th：π/2 正面中线） */
function onBell(h: number, v: number, th: number, lift = 0): { p: THREE.Vector3; n: THREE.Vector3 } {
  const e = 1e-3;
  const p = new THREE.Vector3(...section(h, v, th));
  const pu = new THREE.Vector3(...section(h, v, th + e)).sub(p);
  const pv = new THREE.Vector3(...section(h, v + e, th)).sub(p);
  const n = pu.clone().cross(pv).normalize();
  if (n.dot(new THREE.Vector3(p.x, 0, p.z)) < 0) n.negate();
  p.addScaledVector(n, lift);
  return { p, n };
}

/** 悬停描边：一片柔的加色光斑 */
function glowMat(color: number): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  r.addColorStop(0, 'rgba(255,255,255,0.9)');
  r.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: canvasTex(c), color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
}

/** 三排枚所在的高度（v） */
const MEI_ROWS = [0.1, 0.25, 0.4];
/** 钲两边的竖线、枚区外框（fx = cos th） */
const ZHENG_FX = 0.22;
const OUTER_FX = 0.72;
const FRAME_TOP = 0.03;
const FRAME_BOT = 0.5;

/** 枚：扁圆的乳钉，根部和钟面圆顺地接上，顶上微尖（一粒一粒地鼓出来，不是串起来的珠子） */
function meiGeometry(h: number): THREE.BufferGeometry {
  // 枚距约 0.047h（fx 每 0.15 一粒），枚径要明显小于枚距，一粒一粒分得开
  const r = h * 0.019;
  const hh = h * 0.03;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    // 钟形剖面：底下外撇、中段饱满、顶上收成一点
    const rad = r * (1 - t) ** 0.8 * (1 + 0.25 * (1 - t) ** 3);
    pts.push(new THREE.Vector2(Math.max(rad, 0.0001), hh * (1 - (1 - t) ** 1.6)));
  }
  pts.push(new THREE.Vector2(0, hh));
  return new THREE.LatheGeometry(pts, 16);
}

/**
 * 钟面上的铸线：沿钟面走的一条细带，抬起一点，有厚度（截面是个扁梯形），斜阳能在上面勾出亮边。
 * 两面各一套：钲框两竖、枚区外框两竖、上下两横、两边各两道篆带（每道是一对平行线）。
 */
function ribbonsGeometry(h: number): THREE.BufferGeometry {
  // 扁平的凸棱：宽一点、矮一点、顶面平（G5 美术第三轮：原来读成光滑的粉橙色圆管）
  const w = h * 0.013;
  const lift = h * 0.0062;
  const parts: THREE.BufferGeometry[] = [];
  const uOf = (th: number) => (((th / (Math.PI * 2)) % 1) + 1) % 1;
  const strip = (pts: { p: THREE.Vector3; n: THREE.Vector3 }[], side: THREE.Vector3[], uvs: [number, number][]) => {
    // 每个点出四个顶点：外左、顶左、顶右、外右（截面扁梯形）
    const pos: number[] = [];
    const idx: number[] = [];
    pts.forEach(({ p, n }, i) => {
      const sd = side[i];
      const b0 = p.clone().addScaledVector(sd, -w);
      const t0 = p.clone().addScaledVector(sd, -w * 0.78).addScaledVector(n, lift);
      const t1 = p.clone().addScaledVector(sd, w * 0.78).addScaledVector(n, lift);
      const b1 = p.clone().addScaledVector(sd, w);
      for (const v of [b0, t0, t1, b1]) pos.push(v.x, v.y, v.z);
      if (i > 0) {
        const a = (i - 1) * 4;
        const c = i * 4;
        for (let k = 0; k < 3; k++) idx.push(a + k, c + k, a + k + 1, c + k, c + k + 1, a + k + 1);
      }
    });
    // 和钟体同一套 UV：框条取它脚下那块钟面的铜色，和钟体是一次铸出来的一个颜色
    // （G5 美术第五轮：框条铺另一张图、横着拉开，读成橙黄的木纹）
    const uv: number[] = [];
    uvs.forEach(([u, v]) => {
      for (let k = 0; k < 4; k++) uv.push(u, v);
    });
    const g0 = new THREE.BufferGeometry();
    g0.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g0.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g0.setIndex(idx);
    parts.push(g0);
  };
  const N = 18;
  for (const face of [1, -1]) {
    const thOf = (fx: number) => (face > 0 ? Math.acos(fx) : -Math.acos(fx));
    // 竖线（v 从 FRAME_TOP 到 FRAME_BOT）
    for (const fx of [-OUTER_FX, -ZHENG_FX, ZHENG_FX, OUTER_FX]) {
      const th = thOf(fx);
      const vs = Array.from({ length: N + 1 }, (_, i) => FRAME_TOP + ((FRAME_BOT - FRAME_TOP) * i) / N);
      const pts = vs.map((v) => onBell(h, v, th));
      const side = pts.map(({ p, n }, i) => {
        const q = i < N ? pts[i + 1].p.clone().sub(p) : p.clone().sub(pts[i - 1].p);
        return n.clone().cross(q).normalize();
      });
      strip(
        pts,
        side,
        vs.map((v) => [uOf(th), 1 - v]),
      );
    }
    // 横线：上下两道跨满枚区；篆带在枚排之间、钲两侧
    const hline = (v: number, f0: number, f1: number) => {
      const ths = Array.from({ length: N + 1 }, (_, i) => thOf(f0 + ((f1 - f0) * i) / N));
      const pts = ths.map((th) => onBell(h, v, th));
      const side = pts.map(({ p, n }, i) => {
        const q = i < N ? pts[i + 1].p.clone().sub(p) : p.clone().sub(pts[i - 1].p);
        return n.clone().cross(q).normalize();
      });
      strip(
        pts,
        side,
        ths.map((th) => [uOf(th), 1 - v]),
      );
    };
    hline(FRAME_TOP, -OUTER_FX, OUTER_FX);
    hline(FRAME_BOT, -OUTER_FX, OUTER_FX);
    for (const v of [0.17, 0.33])
      for (const dv of [-0.022, 0.022]) {
        hline(v + dv, -OUTER_FX, -ZHENG_FX);
        hline(v + dv, ZHENG_FX, OUTER_FX);
      }
  }
  // 不共用顶点：顶面、斜面各自的法线，读成一道平顶的棱（共用顶点时法线一平均成了圆管）
  const merged = mergeGeometries(parts).toNonIndexed();
  merged.computeVertexNormals();
  return merged;
}

/** 合并几何（只要 position、uv、index） */
function mergeGeometries(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let off = 0;
  for (const g of gs) {
    const p = g.attributes.position.array as ArrayLike<number>;
    const u = g.attributes.uv.array as ArrayLike<number>;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    for (let i = 0; i < u.length; i++) uv.push(u[i]);
    const ix = g.index!.array as ArrayLike<number>;
    for (let i = 0; i < ix.length; i++) idx.push(ix[i] + off);
    off += p.length / 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------
//  钟体的铸纹：一张凹凸 + 一张铜色，按钟体 UV 对位
//  u 绕一圈（0.25 正面中线、0.75 背面中线），v 从舞（画布顶）到于口（画布底）。
//  正面看过去 u 往左增，画布上写字要左右翻过来。
// ---------------------------------------------------------------------

const SW = 2048;
const SH = 1024;
/** 钲的半宽、篆 / 枚区外沿（离面中线的 u） */
const DU_ZHENG = (Math.PI / 2 - Math.acos(ZHENG_FX)) / (Math.PI * 2);
const DU_OUTER = (Math.PI / 2 - Math.acos(OUTER_FX)) / (Math.PI * 2);
/** 侧鼓（鸟纹、敲击点）离面中线的 u */
const DU_SIDE = 0.82 / (Math.PI * 2);
const GU_V0 = 0.565;
const GU_V1 = 0.93;

/** 云雷纹：一格一个方回旋，相邻两格镜像 */
function leiwen(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, s: number): void {
  g.lineWidth = s * 0.11;
  g.lineCap = 'square';
  g.strokeStyle = 'rgb(196,196,196)';
  const st = s * 0.2;
  const r = s * 0.4;
  for (let j = 0, y = y0; y < y1; j++, y += s)
    for (let i = 0, x = x0; x < x1; i++, x += s) {
      g.save();
      g.translate(x + s / 2, y + s / 2);
      if ((i + j) % 2) g.scale(-1, 1);
      if (j % 2) g.rotate(Math.PI / 2);
      const dirs = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ];
      let px = -r;
      let py = -r;
      g.beginPath();
      g.moveTo(px, py);
      for (let k = 0; k < 7; k++) {
        const len = 2 * r - Math.floor((k + 1) / 2) * st;
        px += dirs[k % 4][0] * len;
        py += dirs[k % 4][1] * len;
        g.lineTo(px, py);
      }
      g.stroke();
      g.restore();
    }
}

/** 一只西周式的鸟纹（侧影：高冠、钩喙、圆眼、卷翅、垂尾），凸起；cx, cy 中心，s 大小，flip 朝向 */
function birdRelief(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, flip: number, style: string): void {
  g.save();
  g.translate(cx, cy);
  g.scale((flip * s) / 100, s / 100);
  g.fillStyle = style;
  g.strokeStyle = style;
  g.lineCap = g.lineJoin = 'round';
  // 身
  g.beginPath();
  g.moveTo(-34, 10);
  g.bezierCurveTo(-30, -18, 4, -26, 22, -12);
  g.bezierCurveTo(30, -4, 26, 18, 8, 24);
  g.bezierCurveTo(-10, 30, -30, 26, -34, 10);
  g.fill();
  // 头、颈
  g.beginPath();
  g.ellipse(26, -30, 13, 12, 0, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 13;
  g.beginPath();
  g.moveTo(16, -14);
  g.lineTo(24, -26);
  g.stroke();
  // 钩喙
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(36, -34);
  g.quadraticCurveTo(50, -34, 46, -22);
  g.stroke();
  // 高冠：往后卷
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(22, -41);
  g.bezierCurveTo(18, -64, -6, -62, -4, -48);
  g.bezierCurveTo(-3, -40, 8, -42, 6, -50);
  g.stroke();
  // 垂尾：往下、往后卷一圈
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(-30, 14);
  g.bezierCurveTo(-52, 22, -56, 48, -38, 52);
  g.bezierCurveTo(-26, 54, -24, 40, -34, 40);
  g.stroke();
  // 足
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(0, 26);
  g.lineTo(-2, 44);
  g.lineTo(10, 46);
  g.stroke();
  // 眼、翅上的卷纹：刻回去
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgb(90,90,90)';
  g.strokeStyle = 'rgb(90,90,90)';
  g.beginPath();
  g.arc(28, -31, 3.5, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(-4, 4, 12, -0.4, Math.PI * 1.5);
  g.stroke();
  g.beginPath();
  g.arc(-4, 4, 5, -0.4, Math.PI * 1.5);
  g.stroke();
  g.restore();
}

/**
 * 正鼓的错金涡纹：一颗圆心、五道顺着转的弧、外面一圈细边（青铜器上常见的圆涡纹），标出正面敲击的地方。
 * 金嵌进铜里，纹口一圈暗的嵌槽，金面微微鼓起（斜阳下笔画边上有亮有暗）；自己带一点光（只走笔画），在阴影里也认得出是金。
 */
function cuojinWhorl(size: number): THREE.Mesh {
  const N = 512;
  const paint = (g: CanvasRenderingContext2D, style: string, grow: number) => {
    g.save();
    g.translate(N / 2, N / 2);
    g.strokeStyle = g.fillStyle = style;
    g.lineCap = 'round';
    g.lineWidth = 13 + grow;
    g.beginPath();
    g.arc(0, 0, N * 0.4, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, N * 0.085 + grow / 2, 0, Math.PI * 2);
    g.fill();
    for (let k = 0; k < 5; k++) {
      g.rotate((Math.PI * 2) / 5);
      // 一道涡：头粗尾细，从外圈往圆心卷
      for (let i = 0; i < 26; i++) {
        const t = i / 25;
        const a = 1.5 * t;
        const r = N * (0.335 - 0.17 * t);
        g.beginPath();
        g.arc(Math.cos(a) * r, Math.sin(a) * r, N * (0.036 - 0.024 * t) + grow / 2, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  };
  const draw = (stroke: boolean) => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    if (stroke) paint(g, 'rgb(34,20,8)', 12);
    // 金，不要近白（G5 美术第四轮：是钟上最亮的东西，像发光标签）
    paint(g, stroke ? '#c99a4e' : '#fff', 0);
    return c;
  };
  const color = canvasTex(draw(true));
  const glow = canvasTex(draw(false));
  const relief = document.createElement('canvas');
  relief.width = relief.height = N;
  const rg = relief.getContext('2d')!;
  rg.fillStyle = '#000';
  rg.fillRect(0, 0, N, N);
  rg.filter = 'blur(5px)';
  rg.drawImage(draw(false), 0, 0);
  const bump = canvasTex(relief);
  bump.colorSpace = THREE.NoColorSpace;
  const m = new THREE.MeshStandardMaterial({
    map: color,
    bumpMap: bump,
    bumpScale: 2.5,
    emissive: 0x9a6a24,
    emissiveMap: glow,
    // 收一点：律名、金鸟、「黄钟」都在发光，偏游戏界面（G5 美术第二轮）；第三轮：钟磬架距离下钟像宫灯开了亮窗，再收。钟磬架机位里仍要读得出
    emissiveIntensity: 0.03,
    metalness: 1,
    // 本关曝光提上去以后（G5 关口：玩家机位只有第一关一半亮），钟脚那盏补光在字上打出几个纯白点：糙一点、暗一点
    roughness: 0.64,
    color: new THREE.Color(0.86, 0.86, 0.86),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * 错金细线鸟（西周甬钟侧鼓标第二音的那种鸟纹，瘦长、阴线）：长颈、钩喙、后卷的冠、一道翅、长尾下垂再上卷。
 * 坐标是 100 见方，cx, cy 中心，s 大小，flip 朝向（1 头朝右），lw 线宽（100 见方里的单位）
 */
function birdLine(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, flip: number, style: string, lw: number, eye?: string): void {
  g.save();
  g.translate(cx, cy);
  g.scale((flip * s) / 100, s / 100);
  g.strokeStyle = style;
  g.fillStyle = style;
  g.lineWidth = lw;
  g.lineCap = g.lineJoin = 'round';
  // 线有粗细：身、翅粗，冠、尾、足细（G5 美术第四轮：等宽单线像霓虹、矢量图标）
  const path = (f: () => void, w = 1) => {
    g.lineWidth = lw * w;
    g.beginPath();
    f();
    g.stroke();
  };
  // 头：一块实心的金片；钩喙
  g.beginPath();
  g.arc(24, -30, 6.5 + lw * 0.5, 0, Math.PI * 2);
  g.fill();
  path(() => {
    g.moveTo(30, -32);
    g.quadraticCurveTo(42, -32, 40, -22);
  }, 0.9);
  // 冠：往后上方卷一圈
  path(() => {
    g.moveTo(20, -36);
    g.bezierCurveTo(14, -52, -4, -50, -2, -40);
    g.bezierCurveTo(-1, -34, 7, -36, 5, -42);
  }, 0.6);
  // 颈、背、腹：一笔 S 形下来
  path(() => {
    g.moveTo(20, -24);
    g.bezierCurveTo(14, -10, 18, 2, 4, 8);
    g.bezierCurveTo(-8, 13, -22, 10, -30, 4);
  }, 1.9);
  // 翅：从肩往后掠、尾端内卷
  path(() => {
    g.moveTo(12, -8);
    g.bezierCurveTo(-4, -16, -22, -12, -28, -4);
    g.bezierCurveTo(-31, 1, -24, 3, -22, -2);
  }, 1.5);
  // 长尾：下垂再上卷
  path(() => {
    g.moveTo(-30, 4);
    g.bezierCurveTo(-46, 12, -50, 34, -38, 38);
    g.bezierCurveTo(-30, 40, -28, 30, -35, 29);
  }, 0.75);
  // 足
  path(() => {
    g.moveTo(0, 10);
    g.lineTo(-1, 24);
    g.lineTo(7, 26);
  }, 0.6);
  // 眼：金片上一点暗
  if (eye) {
    g.fillStyle = eye;
    g.beginPath();
    g.arc(25, -30, lw * 0.4, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/**
 * 侧鼓的错金小鸟：和正鼓涡纹同一种错金（金面、暗嵌槽、一点自发光），鸟头朝外。
 * 原来只是铸在钟面凹凸里的浮雕，冷玩代理在 800×600 下从头到尾没看见那只鸟（G5 第 7 道）：看不见的要改，想不到的留着。
 */
function cuojinBird(size: number, flip: number): THREE.Mesh {
  const N = 256;
  const draw = (mode: 'color' | 'glow' | 'relief') => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    if (mode === 'relief') {
      g.fillStyle = '#000';
      g.fillRect(0, 0, N, N);
      g.filter = 'blur(3px)';
    }
    if (mode === 'color') birdLine(g, N / 2, N / 2 + 6, N * 0.86, flip, 'rgba(30,18,8,0.85)', 9.5);
    birdLine(g, N / 2, N / 2 + 6, N * 0.86, flip, mode === 'color' ? '#b98c46' : '#fff', 6, mode === 'color' ? 'rgba(30,18,8,0.9)' : undefined);
    return c;
  };
  const bump = canvasTex(draw('relief'));
  bump.colorSpace = THREE.NoColorSpace;
  const m = new THREE.MeshStandardMaterial({
    map: canvasTex(draw('color')),
    bumpMap: bump,
    bumpScale: 2.5,
    emissive: 0x9a6a24,
    emissiveMap: canvasTex(draw('glow')),
    // 不自己发光：靠金的形认，不靠亮（发光像霓虹贴纸——G5 美术第二轮）
    emissiveIntensity: 0,
    // 金面糙一点：迎光那只原来起一圈泛光（G5 美术第三轮）
    metalness: 0.9,
    // 侧鼓斜对着斜阳，光面金会炸成一团光斑（G5 美术第一轮）
    roughness: 0.68,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
  mesh.renderOrder = 2;
  return mesh;
}

/** 钟体凹凸：灰 128 是钟面，亮的凸、暗的凹 */
function shellBumpCanvas(guImg: CanvasImageSource | null): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SW;
  c.height = SH;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect(0, 0, SW, SH);
  const X = (u: number) => u * SW;
  const Y = (v: number) => v * SH;
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  for (const cu of [0.25, 0.75]) {
    // ---- 鼓部：云雷纹地（AI 浮雕到了就换成它）
    const u0 = cu - DU_OUTER - 0.016;
    const u1 = cu + DU_OUTER + 0.016;
    g.save();
    g.beginPath();
    g.rect(X(u0), Y(GU_V0), X(u1) - X(u0), Y(GU_V1) - Y(GU_V0));
    g.clip();
    if (guImg) {
      g.filter = 'grayscale(1) contrast(1.3)';
      g.drawImage(guImg, X(u0), Y(GU_V0), X(u1) - X(u0), Y(GU_V1) - Y(GU_V0));
      g.filter = 'none';
    } else {
      g.fillStyle = 'rgb(100,100,100)';
      g.fillRect(X(u0), Y(GU_V0), X(u1) - X(u0), Y(GU_V1) - Y(GU_V0));
      leiwen(g, X(u0), Y(GU_V0), X(u1), Y(GU_V1), 30);
    }
    g.restore();
    g.strokeStyle = 'rgb(214,214,214)';
    g.lineWidth = 7;
    line(X(u0), Y(GU_V0), X(u1), Y(GU_V0));
    line(X(u0), Y(GU_V1), X(u1), Y(GU_V1));
    // 正鼓一块光面，错金律名嵌在上面
    g.fillStyle = 'rgb(150,150,150)';
    g.strokeStyle = 'rgb(214,214,214)';
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(X(cu - 0.07), Y(0.68), X(0.14), Y(0.235), 22);
    g.fill();
    g.stroke();
    // 侧鼓：两块圆光面，各铸一只鸟（朝外）
    for (const sx of [-1, 1]) {
      const bu = cu + sx * DU_SIDE;
      g.fillStyle = 'rgb(146,146,146)';
      g.beginPath();
      g.ellipse(X(bu), Y(0.8), 104, 102, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      // 画布左右是反的：u 大的那只（正面看在左边）朝左
      birdRelief(g, X(bu) + 4, Y(0.8) + 4, 150, sx, 'rgb(222,222,222)');
    }
    // ---- 篆：每道篆在一对铸线之间，钲两边，里面一路卷云
    for (const v of [0.17, 0.33])
      for (const sx of [-1, 1]) {
        const ua = cu + sx * DU_ZHENG;
        const ub = cu + sx * DU_OUTER;
        const xa = Math.min(X(ua), X(ub));
        const xb = Math.max(X(ua), X(ub));
        const ya = Y(v - 0.019);
        const yb = Y(v + 0.019);
        g.fillStyle = 'rgb(104,104,104)';
        g.fillRect(xa, ya, xb - xa, yb - ya);
        g.strokeStyle = 'rgb(196,196,196)';
        g.lineWidth = 3.2;
        const yc = (ya + yb) / 2;
        const rr = (yb - ya) * 0.3;
        for (let x = xa + rr * 1.6, k = 0; x < xb - rr; x += rr * 2.6, k++) {
          const up = k % 2 ? 1 : -1;
          g.beginPath();
          g.arc(x, yc + up * rr * 0.25, rr, 0, Math.PI * 1.6 * up, up < 0);
          g.stroke();
          g.beginPath();
          g.arc(x, yc + up * rr * 0.25, rr * 0.4, 0, Math.PI * 2);
          g.stroke();
        }
      }
    // ---- 钲：两行阴刻铭文（右行先读），金文的起头套语
    g.save();
    g.translate(X(cu), 0);
    g.scale(-1, 1);
    g.fillStyle = 'rgb(58,58,58)';
    g.font = `600 36px ${FONT_SEAL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const cols = ['惟正月初吉丁亥', '自作和钟永宝用'];
    cols.forEach((col, ci) => {
      const x = (ci === 0 ? 1 : -1) * 0.42 * X(DU_ZHENG);
      [...col].forEach((ch, k) => g.fillText(ch, x, Y(0.085) + k * 50));
    });
    g.restore();
  }
  return c;
}

/** 钟体铜色：底子是铜贴图，凹处压暗发褐，凸处磨出一点金 */
function shellColorCanvas(base: CanvasImageSource, bump: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SW;
  c.height = SH;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  // 铜贴图横着铺两遍（第二遍镜像，接缝对得上）
  g.drawImage(base, 0, 0, SW / 2, SH);
  g.save();
  g.translate(SW, 0);
  g.scale(-1, 1);
  g.drawImage(base, 0, 0, SW / 2, SH);
  g.restore();
  const col = g.getImageData(0, 0, SW, SH);
  const bm = bump.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, SW, SH).data;
  const d = col.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = (bm[i] - 128) / 128;
    // 底色压成暗褐、偏橄榄：老铜是暗的，只有凸起处磨出金（G5 美术第三、四轮：全身一个亮金色，像鎏金、新黄铜，远看像一排金灯笼）
    d[i] = d[i] * 0.6 + 12;
    d[i + 1] = d[i + 1] * 0.64 + 12;
    d[i + 2] = d[i + 2] * 0.56 + 6;
    if (k < 0) {
      // 凹处积黑垢（比原来深），最深的槽底泛一点绿锈（G5 美术第一轮：全关没有锈，只有亮金、暗金两档）
      const f = 1 + k * 0.92;
      d[i] = d[i] * f + 14 * -k;
      d[i + 1] = d[i + 1] * f + 8 * -k;
      d[i + 2] = d[i + 2] * f;
      const w = Math.min(1, Math.max(0, (-k - 0.3) * 1.8)) * 0.55;
      d[i] += (46 - d[i]) * w;
      d[i + 1] += (70 - d[i + 1]) * w;
      d[i + 2] += (54 - d[i + 2]) * w;
    } else if (k > 0.1) {
      const f = Math.min(1, (k - 0.1) * 0.75);
      d[i] += (212 - d[i]) * f;
      d[i + 1] += (170 - d[i + 1]) * f;
      d[i + 2] += (104 - d[i + 2]) * f;
    }
  }
  // 锈层有厚薄：几片低频的青灰锈斑，压在钟面上（G5 美术第二轮：颜色太匀，像做旧的黄铜）
  for (let y = 0; y < SH; y += 2)
    for (let x = 0; x < SW; x += 2) {
      // 于口（下沿）一圈发暗：常年挂着，下沿积灰、手摸不到（G5 美术第三轮：全身一个金黄色）
      const rim = Math.min(1, Math.max(0, (y / SH - 0.82) / 0.18)) * 0.45;
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const i = ((y + dy) * SW + x + dx) * 4;
        d[i] *= 1 - rim;
        d[i + 1] *= 1 - rim * 0.9;
        d[i + 2] *= 1 - rim * 0.8;
      }
      const w = qStep(0.5, 0.74, qFbm((x / SW) * 7 + 31.7, (y / SH) * 3.5 + 9.2)) * 0.5;
      if (w <= 0) continue;
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const i = ((y + dy) * SW + x + dx) * 4;
        d[i] += (52 - d[i]) * w;
        d[i + 1] += (82 - d[i + 1]) * w;
        d[i + 2] += (64 - d[i + 2]) * w;
      }
    }
  // 斑驳：铜面不是一层匀的颜色——深浅一块一块，几片发白的青绿锈壳，零星几点红褐（赤铜矿）
  // （G5 美术第五轮：框里的田是平涂的薄荷绿，像漆上去的）
  for (let y = 0; y < SH; y += 4)
    for (let x = 0; x < SW; x += 4) {
      const m = qFbm((x / SW) * 26 + 3.3, (y / SH) * 13 + 7.7, 3);
      const f = 0.8 + 0.4 * m;
      const crust = qStep(0.58, 0.7, qFbm((x / SW) * 44 + 11.1, (y / SH) * 22 + 5.5, 3)) * 0.4;
      const cup = qStep(0.68, 0.74, qFbm((x / SW) * 70 + 21.9, (y / SH) * 35 + 1.3, 2)) * 0.32;
      for (let dy = 0; dy < 4; dy++)
        for (let dx = 0; dx < 4; dx++) {
          const i = ((y + dy) * SW + x + dx) * 4;
          d[i] = d[i] * f + (104 - d[i] * f) * crust + (110 - d[i] * f) * cup;
          d[i + 1] = d[i + 1] * f + (126 - d[i + 1] * f) * crust + (56 - d[i + 1] * f) * cup;
          d[i + 2] = d[i + 2] * f + (98 - d[i + 2] * f) * crust + (38 - d[i + 2] * f) * cup;
        }
    }
  g.putImageData(col, 0, 0);
  // 框条脚下、枚根积一圈黑绿垢：凸起的东西根上擦不到（G5 美术第五轮：凹处不积黑，乳钉根部没有锈）
  g.save();
  g.lineCap = 'round';
  const X = (u: number) => u * SW;
  const Y = (v: number) => v * SH;
  for (const cu of [0.25, 0.75]) {
    const seg = (u0: number, v0: number, u1: number, v1: number) => {
      g.beginPath();
      g.moveTo(X(u0), Y(v0));
      g.lineTo(X(u1), Y(v1));
      g.stroke();
    };
    for (const [w, a, bl] of [
      [46, 0.34, 9],
      [30, 0.4, 3],
    ] as [number, number, number][]) {
      g.filter = `blur(${bl}px)`;
      g.strokeStyle = `rgba(20,26,16,${a})`;
      g.lineWidth = w;
      for (const du of [-DU_OUTER, -DU_ZHENG, DU_ZHENG, DU_OUTER]) seg(cu + du, FRAME_TOP, cu + du, FRAME_BOT);
      for (const v of [FRAME_TOP, FRAME_BOT]) seg(cu - DU_OUTER, v, cu + DU_OUTER, v);
      for (const v of [0.17, 0.33])
        for (const dv of [-0.022, 0.022])
          for (const sx of [-1, 1]) seg(cu + sx * DU_ZHENG, v + dv, cu + sx * DU_OUTER, v + dv);
    }
  }
  g.filter = 'none';
  for (const face of [1, -1])
    for (const row of MEI_ROWS)
      for (const fx of [-0.62, -0.47, -0.32, 0.32, 0.47, 0.62]) {
        const u = face > 0 ? Math.acos(fx) / (Math.PI * 2) : 1 - Math.acos(fx) / (Math.PI * 2);
        const x = X(u);
        const y = Y(row);
        const gr = g.createRadialGradient(x, y, 8, x, y, 42);
        gr.addColorStop(0, 'rgba(18,24,14,0.6)');
        gr.addColorStop(0.55, 'rgba(30,40,26,0.3)');
        gr.addColorStop(1, 'rgba(30,40,26,0)');
        g.fillStyle = gr;
        g.fillRect(x - 42, y - 42, 84, 84);
      }
  g.restore();
  return c;
}

/**
 * 枚（乳钉）：根上积着黑绿的锈垢，往上是暗橄榄的铜，顶尖磨出一点金褐——和钟面同一种老铜
 * （G5 美术第五轮：原来铺一张横拉的铜图，光滑、深褐、一层匀的高光，像巧克力豆）。Lathe 的 v：0 在根、1 在尖。
 */
function meiCanvas(): { color: HTMLCanvasElement; bump: HTMLCanvasElement } {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    return c;
  };
  const color = mk();
  const bump = mk();
  const g = color.getContext('2d')!;
  const gr = g.createLinearGradient(0, 128, 0, 0);
  gr.addColorStop(0, 'rgb(30,36,26)');
  gr.addColorStop(0.2, 'rgb(58,66,46)');
  gr.addColorStop(0.5, 'rgb(104,88,56)');
  gr.addColorStop(0.82, 'rgb(150,116,68)');
  gr.addColorStop(1, 'rgb(186,144,84)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 128);
  const b = bump.getContext('2d')!;
  b.fillStyle = 'rgb(128,128,128)';
  b.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 64;
    const y = 20 + Math.random() * 108;
    const r = 0.6 + Math.random() * 2.2;
    const k = Math.random();
    g.fillStyle = k < 0.45 ? `rgba(24,30,20,${0.2 + Math.random() * 0.3})` : k < 0.8 ? `rgba(96,124,96,${0.15 + Math.random() * 0.25})` : `rgba(150,118,72,${0.2 + Math.random() * 0.3})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    b.fillStyle = `rgb(${k < 0.45 ? 96 : 160},${k < 0.45 ? 96 : 160},${k < 0.45 ? 96 : 160})`;
    b.beginPath();
    b.arc(x, y, r, 0, Math.PI * 2);
    b.fill();
  }
  return { color, bump };
}

/** 一口钟的几份材质：钟体、框条、甬（连衡、旋、斡、舞）、枚——同一种老铜，按钟各有一点不同的锈色 */
export interface BellMats {
  shell: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  stem: THREE.MeshStandardMaterial;
  mei: THREE.MeshStandardMaterial;
}

function buildBell(mats: Mats, bm: BellMats, h: number): Bell {
  const pivot = new THREE.Group();
  const bell = new THREE.Group();
  pivot.add(bell);
  const shankLen = h * 0.5;
  // 甬、旋、斡：斡在 pivot 原点，钟体挂在下面
  // 甬、衡、旋、斡、舞用一份暗铜（G5 美术第四轮：分节的亮甬远看像灯笼顶）
  const stem = bm.stem;
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.07, h * 0.1, shankLen, 20), stem);
  shank.position.y = -shankLen / 2 - h * 0.05;
  const heng = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.085, h * 0.075, h * 0.05, 20), stem);
  heng.position.y = -h * 0.04;
  const xuan = new THREE.Mesh(new THREE.TorusGeometry(h * 0.095, h * 0.022, 8, 24), stem);
  xuan.rotation.x = Math.PI / 2;
  xuan.position.y = -h * 0.05 - shankLen * 0.62;
  const wo = new THREE.Mesh(new THREE.TorusGeometry(h * 0.05, h * 0.016, 8, 16), stem);
  wo.position.set(0, xuan.position.y + h * 0.02, -h * 0.13);
  const top = -h * 0.05 - shankLen;
  const B = new THREE.Group();
  B.position.y = top;
  bell.add(B);
  const shell = new THREE.Mesh(bellBodyGeometry(h), bm.shell);
  shell.castShadow = shell.receiveShadow = true;
  B.add(shell);
  // 舞：顶面
  const cap = new THREE.Mesh(
    new THREE.ShapeGeometry(
      (() => {
        const s = new THREE.Shape();
        for (let i = 0; i <= 48; i++) {
          const [x, , z] = section(h, 0, (i / 48) * Math.PI * 2);
          if (i === 0) s.moveTo(x, -z);
          else s.lineTo(x, -z);
        }
        return s;
      })(),
    ),
    stem,
  );
  cap.rotation.x = -Math.PI / 2;
  cap.position.y = top;
  // 甬、衡、旋、斡、舞同一份料，合成一件
  const stems = new THREE.Mesh(
    fuse([shank, heng, xuan, wo, cap].map((o) => {
      o.updateMatrix();
      return (o.geometry as THREE.BufferGeometry).toNonIndexed().applyMatrix4(o.matrix);
    }))!,
    stem,
  );
  stems.receiveShadow = true;
  bell.add(stems);
  // 钲部：中间一方钲、两边各三排枚、枚间两道篆带，外面一圈边框——都是铸出来的凸线
  const frame = ribbonsGeometry(h);
  const frameMesh = new THREE.Mesh(frame, bm.frame);
  frameMesh.castShadow = true;
  B.add(frameMesh);
  // 三十六枚：两面各十八，钲两边各三排三个；圆钝的乳钉，略朝前
  const mei = new THREE.InstancedMesh(meiGeometry(h), bm.mei, 36);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  let k = 0;
  for (const face of [1, -1])
    for (const row of MEI_ROWS)
      for (const fx of [-0.62, -0.47, -0.32, 0.32, 0.47, 0.62]) {
        const th = face > 0 ? Math.acos(fx) : -Math.acos(fx);
        const { p, n } = onBell(h, row, th, 0);
        const dir = n.clone().lerp(new THREE.Vector3(0, 0, face), 0.35).normalize();
        q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        m4.compose(p, q, new THREE.Vector3(1, 1, 1));
        mei.setMatrixAt(k++, m4);
      }
  mei.castShadow = true;
  B.add(mei);
  // 正鼓错金涡纹
  const zheng = onBell(h, 0.8, Math.PI / 2, 0.004);
  const glyph = cuojinWhorl(h * 0.24);
  glyph.position.copy(zheng.p);
  glyph.lookAt(zheng.p.clone().add(zheng.n));
  B.add(glyph);
  // 侧鼓：铸纹浮雕上再错一只金鸟（看得见），同时是敲击点
  const hitAt: THREE.Vector3[] = [zheng.p.clone()];
  for (const sx of [-1, 1]) {
    const side = onBell(h, 0.8, Math.PI / 2 - sx * 0.82, 0.004);
    hitAt.push(side.p.clone());
    const bird = cuojinBird(h * 0.27, sx);
    bird.position.copy(side.p);
    bird.lookAt(side.p.clone().add(side.n));
    B.add(bird);
  }
  // 点区：钟身下半，左、中、右三块（侧鼓、正鼓、侧鼓）
  const zones: THREE.Mesh[] = [];
  const glows: THREE.Mesh[] = [];
  const a1 = halfW(h, 1);
  const zy = -h * 0.72;
  const zh = h * 0.62;
  const parts: [number, number][] = [
    [0, a1 * 0.62],
    [-a1 * 0.69, a1 * 0.62],
    [a1 * 0.69, a1 * 0.62],
  ];
  parts.forEach(([cx, w], i) => {
    const z = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, zh, halfD(h, 1) * 2.4), padMat());
    z.position.set(cx, zy, 0);
    B.add(z);
    zones.push(z);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, zh * 1.1), glowMat(i === 0 ? 0xffc878 : 0x9fd4ff));
    gl.position.copy(hitAt[i]).add(new THREE.Vector3(0, h * 0.06, 0.06));
    gl.renderOrder = 7;
    gl.visible = false;
    B.add(gl);
    glows.push(gl);
  });
  // 钟身上半（舞到下面三块的上沿）和甬：点了也有回应，敲正鼓
  const upper: THREE.Mesh[] = [];
  const uTop = h * 0.02;
  const uBot = zy + zh / 2;
  const uBox = new THREE.Mesh(new THREE.BoxGeometry(halfW(h, 0.45) * 2 + 0.02, uTop - uBot, halfD(h, 0.45) * 2.4), padMat());
  uBox.position.set(0, (uTop + uBot) / 2, 0);
  B.add(uBox);
  const sBox = new THREE.Mesh(new THREE.BoxGeometry(h * 0.3, shankLen + h * 0.05, h * 0.3), padMat());
  sBox.position.y = shank.position.y;
  bell.add(sBox);
  upper.push(uBox, sBox);
  // 点区不投影（透明、不写色，但照样进阴影图）
  for (const z of [...zones, ...upper]) z.userData.noShadow = true;
  // hitAt 换到 pivot 本地
  for (const v of hitAt) v.y += top;
  bell.rotation.x = -TILT;
  for (const v of hitAt) v.applyAxisAngle(new THREE.Vector3(1, 0, 0), -TILT);
  pivot.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material !== undefined && !(o as THREE.Mesh).userData.noShadow) (o as THREE.Mesh).castShadow = true;
  });
  return { pivot, shell, zones, upper, glows, h, hitAt, swing: { a: 0, t: 0, twist: 0, side: 0 } };
}

// ---------------------------------------------------------------------
//  磬
// ---------------------------------------------------------------------

/** 横梁的漆面：黑漆地，上下各两道朱线，中间一路朱、赭两色的卷云凤纹，四方连续（横向能接上） */
function lacquerStripCanvas(): HTMLCanvasElement {
  const W = 4096;
  const H = 160;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#120907';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '70,46,32'},${0.05 + Math.random() * 0.07})`;
    g.fillRect(Math.random() * W, Math.random() * H, 3 + Math.random() * 40, 1 + Math.random() * 2);
  }
  g.strokeStyle = '#c8402a';
  g.lineWidth = 5;
  for (const y of [12, H - 12]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.lineWidth = 2;
  for (const y of [22, H - 22]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  // 卷云：一个单元 256 宽，一条 S 形主线两头各卷一圈，中间一笔赭色点睛
  const unit = 256;
  for (let x0 = 0; x0 < W; x0 += unit) {
    const cy = H / 2;
    g.strokeStyle = '#d04a2c';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x0 + 20, cy + 22);
    g.bezierCurveTo(x0 + 70, cy + 40, x0 + 90, cy - 40, x0 + 140, cy - 18);
    g.bezierCurveTo(x0 + 180, cy, x0 + 200, cy + 30, x0 + 236, cy + 10);
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.arc(x0 + 30, cy + 6, 16, Math.PI * 0.6, Math.PI * 2.2);
    g.stroke();
    g.beginPath();
    g.arc(x0 + 150, cy - 30, 12, Math.PI * 1.1, Math.PI * 2.7);
    g.stroke();
    g.strokeStyle = '#d6a050';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x0 + 96, cy + 4);
    g.quadraticCurveTo(x0 + 120, cy + 34, x0 + 170, cy + 26);
    g.stroke();
    g.fillStyle = '#d6a050';
    g.beginPath();
    g.arc(x0 + 206, cy - 24, 5, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/** 隶书：磬上、牍上的字。报隶是正经的汉隶，没有就退到隶变、楷 */
export const FONT_LI = `"Baoli SC",${FONT_SEAL}`;

function qHash(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
function qNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = qHash(xi, yi);
  const b = qHash(xi + 1, yi);
  const c = qHash(xi, yi + 1);
  const d = qHash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function qFbm(x: number, y: number, oct = 4): number {
  let s = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * qNoise(x * f, y * f);
    f *= 2;
    amp *= 0.5;
  }
  return s / (1 - 0.5 ** oct);
}
const qStep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * 青玉：和第一关的玉璧一路（深青到中青的大片起伏、几点浅絮），比玉璧偏青一点。
 * 绺是几道蜿蜒的细亮线，沁顺着绺渗进去（黄褐），不是一块块圆斑。逐像素算，和第一关 jade.ts 同一种做法。
 */
function qingCanvas(veins = true, qin = true): HTMLCanvasElement {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const img = g.createImageData(N, N);
  // 第一关天心那块玉是深青（约 #2a5a50）：底子往那儿靠，浅絮、绺都只比底子亮一点
  const deep = [16, 50, 44];
  const mid = [38, 88, 74];
  const pale = [70, 118, 100];
  const vein = [112, 156, 136];
  const rust = [110, 76, 42];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const px = x / N;
      const py = y / N;
      const a = qStep(0.3, 0.7, qFbm(px * 4.2 + 3.1, py * 4.2 + 8.4));
      const b = Math.pow(qFbm(px * 11 + 40.2, py * 11 + 2.7), 2.4) * 0.35;
      const rv = 1 - Math.abs(2 * qFbm(px * 3.2 + 11.3, py * 3.2 + 5.9, 5) - 1);
      const v = veins ? Math.pow(rv, 16) * 0.3 : 0;
      // 沁沿着绺走：绺附近、且在沁的那几片里
      const m = qin ? Math.pow(rv, 3) * qStep(0.46, 0.7, qFbm(px * 2.6 + 71, py * 2.6 + 13)) * 0.8 : 0;
      let r = deep[0] + (mid[0] - deep[0]) * a;
      let gg = deep[1] + (mid[1] - deep[1]) * a;
      let bb = deep[2] + (mid[2] - deep[2]) * a;
      r += (pale[0] - r) * b;
      gg += (pale[1] - gg) * b;
      bb += (pale[2] - bb) * b;
      r += (rust[0] - r) * m;
      gg += (rust[1] - gg) * m;
      bb += (rust[2] - bb) * m;
      r += (vein[0] - r) * v;
      gg += (vein[1] - gg) * v;
      bb += (vein[2] - bb) * v;
      const i = (y * N + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = gg;
      img.data[i + 2] = bb;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * AI 玉贴图（l6_qing）合进上面那张程序玉面：AI 出的是青白玉，太浅，斜阳一照整块发白；整张套色阶又成了一块平的蓝绿（G5 换贴图时查出）。
 * 所以大片的深浅起伏还用程序那层（去掉闪电似的绺），AI 图只给细的：云絮的明暗乘上去，偏黄褐的地方（沁）往锈色拉。
 */
function qingTone(src: CanvasImageSource, N: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, N, N);
  const ai = g.getImageData(0, 0, N, N).data;
  // 明暗用糊过一点的 AI 图：AI 图里的细刻纹、发丝划痕原样乘上去偏浅偏青，像塑料擦痕（G5 美术第一轮）
  g.filter = 'blur(2px)';
  g.drawImage(src, 0, 0, N, N);
  g.filter = 'none';
  const soft = g.getImageData(0, 0, N, N).data;
  g.drawImage(qingCanvas(false, false), 0, 0, N, N);
  const im = g.getImageData(0, 0, N, N);
  const d = im.data;
  const L = new Float32Array(N * N);
  const sample: number[] = [];
  for (let i = 0, j = 0; i < ai.length; i += 4, j++) {
    L[j] = (0.2126 * soft[i] + 0.7152 * soft[i + 1] + 0.0722 * soft[i + 2]) / 255;
    if (j % 37 === 0) sample.push(L[j]);
  }
  sample.sort((a, b) => a - b);
  const lo = sample[Math.floor(sample.length * 0.03)];
  const hi = sample[Math.floor(sample.length * 0.97)];
  const rust = [100, 70, 40];
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const t = Math.min(1.15, Math.max(-0.1, (L[j] - lo) / Math.max(0.03, hi - lo)));
    // 深浅拉开：整块太匀像一块塑料（G5 美术第二轮之后自查）
    const k = 0.62 + 0.4 * Math.min(1, t);
    // 沁：AI 图里红比绿高的像素（顺着它的裂纹走）
    // 第四轮：满面的云状沁浮在表面——AI 图里的沁只留一层淡的，重的沁从边上渗（qinFromEdge）
    const w = Math.min(1, Math.max(0, (ai[i] - ai[i + 1] + 4) / 36)) * 0.32;
    // 往第一关天心那种沉的青绿拉：蓝压下去、整体降饱和（G5 美术第二轮：薄荷绿、松石蓝，比天心亮两档艳一档）
    const r0 = d[i] * k;
    const g0 = d[i + 1] * k;
    const b0 = d[i + 2] * k * 0.72;
    const grey = (r0 + g0 + b0) / 3;
    const out = [grey + (r0 - grey) * 0.55, grey + (g0 - grey) * 0.55, grey + (b0 - grey) * 0.55];
    for (let ch = 0; ch < 3; ch++) d[i + ch] = out[ch] + (rust[ch] - out[ch]) * w;
  }
  g.putImageData(im, 0, 0);
  return c;
}

/** 磬的边：外形往里一圈渐淡的白（给自发光当薄边透光用） */
function edgeCanvas(shape: THREE.Shape, toPx: (p: THREE.Vector2) => THREE.Vector2, N: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const pts = shape.getPoints(64).map(toPx);
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  g.filter = 'blur(18px)';
  g.fillStyle = '#fff';
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.fill();
  g.filter = 'none';
  const im = g.getImageData(0, 0, N, N);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const m = d[i] / 255;
    const e = m > 0.04 ? Math.min(1, Math.max(0, (0.8 - m) / 0.5)) : 0;
    d[i] = d[i + 1] = d[i + 2] = e * 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}

/**
 * 沁从边上渗进去：沿磬的外形描一圈，往里渐淡、有深有浅的黄褐；再划两三道细绺，沁顺着绺走（G5 美术第二轮：沁不该是浮在面上的云团）。
 */
function qinFromEdge(c: HTMLCanvasElement, shape: THREE.Shape, toPx: (p: THREE.Vector2) => THREE.Vector2, N: number): void {
  const mask = document.createElement('canvas');
  mask.width = mask.height = N;
  const mg = mask.getContext('2d', { willReadFrequently: true })!;
  const pts = shape.getPoints(64).map(toPx);
  const fillShape = (g: CanvasRenderingContext2D) => {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.fill();
  };
  mg.fillStyle = '#000';
  mg.fillRect(0, 0, N, N);
  mg.filter = 'blur(26px)';
  mg.fillStyle = '#fff';
  fillShape(mg);
  const m = mg.getImageData(0, 0, N, N).data;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const im = g.getImageData(0, 0, N, N);
  const d = im.data;
  const QIN = [112, 78, 38];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const inner = m[i] / 255;
      // 边上（mask 半亮处）沁最重，往里两三厘米淡掉；沁的深浅随一层噪声
      const edge = Math.max(0, 1 - Math.abs(inner - 0.42) / 0.42);
      const n = qStep(0.38, 0.72, qFbm((x / N) * 9 + 5.3, (y / N) * 9 + 1.7));
      const w = Math.pow(edge, 1.4) * n * 0.75;
      for (let ch = 0; ch < 3; ch++) d[i + ch] += (QIN[ch] - d[i + ch]) * w;
    }
  g.putImageData(im, 0, 0);
  // 两三道细绺：暗的细线，旁边一圈沁晕
  g.save();
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.clip();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 3; k++) {
    const p0 = pts[Math.floor(rnd() * pts.length)];
    let x = p0.x;
    let y = p0.y;
    let ang = Math.atan2(N / 2 - y, N / 2 - x) + (rnd() - 0.5) * 0.8;
    const path: [number, number][] = [[x, y]];
    const len = 18 + Math.floor(rnd() * 22);
    for (let j = 0; j < len; j++) {
      ang += (rnd() - 0.5) * 0.5;
      x += Math.cos(ang) * 7;
      y += Math.sin(ang) * 7;
      path.push([x, y]);
    }
    const stroke = (style: string, wdt: number, blur: number) => {
      g.filter = blur ? `blur(${blur}px)` : 'none';
      g.strokeStyle = style;
      g.lineWidth = wdt;
      g.beginPath();
      path.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.stroke();
    };
    stroke('rgba(120,84,40,0.32)', 10, 5);
    stroke('rgba(40,30,18,0.3)', 1.6, 0.8);
  }
  g.restore();
  g.filter = 'none';
}

/**
 * 特磬：《考工记·磬氏》「倨句一矩有半，其博为一，股为二，鼓为三。参分其股博，去一以为鼓博；参分其鼓博，以其一为之厚」。
 * 顶边是两道直边在倨句处相交（135°），股短而宽、鼓长而窄，底边一道往上拱的弧，四边倒圆。
 * 倨孔两面对钻，孔口一圈喇叭口。股上错金刻一颗十二个尖的星，缺最后一笔：刻在正面那一层里，不是贴上去的。
 * 原点在倨孔，股朝左下、鼓朝右下。
 */
export function buildQing(mats: Mats): { root: THREE.Group; jade: THREE.MeshPhysicalMaterial; star: { at: THREE.Vector3; r: number } } {
  const ang = (135 * Math.PI) / 180;
  const guBo = 0.78;
  const gu = { len: guBo * 2, w: guBo };
  const gl = { len: guBo * 3 * 0.92, w: (guBo * 2) / 3 };
  // 考工记的厚是鼓博的三分之一；远看要读得出是一块石头不是一张纸，放厚一点
  // 薄一点：原来像一块厚肥皂（G5 美术第三轮）
  const thick = gl.w * 0.34;
  const dGu = new THREE.Vector2(-Math.sin(ang / 2), -Math.cos(ang / 2));
  const dGl = new THREE.Vector2(Math.sin(ang / 2), -Math.cos(ang / 2));
  // 两臂「往下」那一侧的法向（从顶边指进磬身）
  const nGu = new THREE.Vector2(-dGu.y, dGu.x);
  const nGl = new THREE.Vector2(dGl.y, -dGl.x);
  const O = new THREE.Vector2(0, 0.12);
  const a = O.clone().addScaledVector(dGu, gu.len);
  const b = O.clone().addScaledVector(dGl, gl.len);
  const a2 = a.clone().addScaledVector(nGu, gu.w);
  const b2 = b.clone().addScaledVector(nGl, gl.w);
  const s = new THREE.Shape();
  // 股端两个角手磨圆、端面微鼓（原来一刀平切，倒角成了一道斜平面，像切开的玻璃——G3 美术第四轮）
  const rc = 0.14;
  const aIn = a.clone().addScaledVector(dGu, -rc);
  const aEnd = a2.clone().addScaledVector(dGu, 0.04);
  const endMid = a.clone().add(aEnd).multiplyScalar(0.5).addScaledVector(dGu, 0.035);
  const toward = (p: THREE.Vector2, q: THREE.Vector2, d: number) => p.clone().addScaledVector(q.clone().sub(p).normalize(), d);
  s.moveTo(aIn.x, aIn.y);
  s.lineTo(O.x - 0.05, O.y - 0.012);
  s.quadraticCurveTo(O.x, O.y + 0.012, O.x + 0.05, O.y - 0.012);
  // 鼓端微斜（下角往外一点），两角也磨圆、端面微鼓（G5 美术第一轮：右端还是一刀平切）
  const bEnd = b2.clone().addScaledVector(dGl, 0.06);
  const bMid = b.clone().add(bEnd).multiplyScalar(0.5).addScaledVector(dGl, 0.03);
  const bIn = b.clone().addScaledVector(dGl, -rc);
  s.lineTo(bIn.x, bIn.y);
  const f0 = toward(b, bMid, rc);
  s.quadraticCurveTo(b.x, b.y, f0.x, f0.y);
  const f1 = toward(bEnd, bMid, rc);
  s.quadraticCurveTo(bMid.x, bMid.y, f1.x, f1.y);
  const bEndIn = bEnd.clone().addScaledVector(dGl, -rc);
  s.quadraticCurveTo(bEnd.x, bEnd.y, bEndIn.x, bEndIn.y);
  // 底边：一道往上拱的弧，从鼓下角到股下角
  const apex = new THREE.Vector2(0.06, O.y - 0.76);
  s.bezierCurveTo(b2.x - dGl.x * 0.9, b2.y - dGl.y * 0.9 + 0.05, apex.x + 0.55, apex.y - 0.02, apex.x, apex.y);
  const aEndIn = aEnd.clone().addScaledVector(dGu, -rc);
  s.bezierCurveTo(apex.x - 0.45, apex.y - 0.02, a2.x - dGu.x * 0.7, a2.y - dGu.y * 0.7 + 0.05, aEndIn.x, aEndIn.y);
  // 下角 → 端面（微鼓）→ 上角，两个角都是圆弧
  const e0 = toward(aEnd, endMid, rc);
  s.quadraticCurveTo(aEnd.x, aEnd.y, e0.x, e0.y);
  const e1 = toward(a, endMid, rc);
  s.quadraticCurveTo(endMid.x, endMid.y, e1.x, e1.y);
  s.quadraticCurveTo(a.x, a.y, aIn.x, aIn.y);
  const hole = new THREE.Path();
  hole.absarc(0, -0.12, 0.075, 0, Math.PI * 2, true);
  s.holes.push(hole);
  // 手磨的圆边：倒角大、段数多，边是圆的不是一道斜面
  // 倒角收小：大倒角加半透明的软边像注塑件、肥皂（G5 美术第二轮）
  const bevel = thick * 0.26;
  const geo = new THREE.ExtrudeGeometry(s, { depth: thick - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.95, bevelSegments: 4, curveSegments: 28 });
  geo.translate(0, 0, -(thick - bevel * 2) / 2);
  // UV 按形状外框归一（宽高等比，字不变形）
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  // 厚薄：股端薄、鼓端厚（磨磬调音就是磨薄磨厚），按 x 线性过渡
  {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getX(i) - bb.min.x) / (bb.max.x - bb.min.x);
      p.setZ(i, p.getZ(i) * (0.6 + 0.8 * t));
    }
    geo.computeVertexNormals();
  }
  const W = bb.max.x - bb.min.x;
  const H = bb.max.y - bb.min.y;
  const side = Math.max(W, H);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - bb.min.x) / side, (pos.getY(i) - bb.min.y) / side);
  // 正反两面分开：ExtrudeGeometry 的第 0 组是两层盖，先背面（z 小）后正面
  const caps = geo.groups[0];
  const half = caps.count / 2;
  geo.clearGroups();
  geo.addGroup(caps.start, half, 0);
  geo.addGroup(caps.start + half, half, 1);
  geo.addGroup(caps.start + caps.count, pos.count - caps.count, 0);

  // ---- 贴图：玉面 + 刻的星（圆案上那颗的小样：十二个点，十一笔，缺最后一笔）
  const base = qingCanvas();
  const N = 1024;
  const toPx = (p: THREE.Vector2) => new THREE.Vector2(((p.x - bb.min.x) / side) * N, (1 - (p.y - bb.min.y) / side) * N);
  // 星心在股上，靠外一点（靠里那头玉往上收，会切掉星的两只角）；星的上方朝挂起来以后的正上方，和从镜头看圆案同一个朝向（最高那根管在上，往左数）
  const heart = O.clone().addScaledVector(dGu, gu.len * 0.67).addScaledVector(nGu, gu.w * 0.5);
  const at = toPx(heart);
  const R = (gu.w * 0.4 * N) / side;
  const pt = (i: number) => [at.x - Math.sin(tubeAng(i) + QING_TILT) * R, at.y - Math.cos(tubeAng(i) + QING_TILT) * R] as const;
  const star = (g: CanvasRenderingContext2D, style: string, w: number, off = 0) => {
    g.save();
    g.translate(off, off);
    g.strokeStyle = g.fillStyle = style;
    g.lineWidth = w;
    g.lineCap = 'round';
    for (let k = 1; k < 12; k++) {
      const [x0, y0] = pt(STAR[k - 1]);
      const [x1, y1] = pt(STAR[k]);
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const [x, y] = pt(i);
      g.beginPath();
      g.arc(x, y, w * 1.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
  const face = document.createElement('canvas');
  face.width = face.height = N;
  const fg = face.getContext('2d')!;
  fg.drawImage(base, 0, 0, N, N);
  // 刻槽里填着金：先一道暗的槽口，再落金
  const incise = (g: CanvasRenderingContext2D) => {
    star(g, 'rgba(8,10,6,0.75)', 9, 0.6);
    star(g, '#e2b768', 4.5);
  };
  incise(fg);
  const bump = document.createElement('canvas');
  bump.width = bump.height = N;
  const bg = bump.getContext('2d')!;
  bg.fillStyle = '#fff';
  bg.fillRect(0, 0, N, N);
  bg.filter = 'blur(1px)';
  star(bg, '#000', 7);

  const mk = (map: THREE.Texture) => {
    const m = mats.jade.clone();
    m.map = map;
    m.emissiveMap = map;
    // 第一关玉璧的法线是谷纹，磬上没有谷纹
    m.normalMap = null;
    m.emissive = new THREE.Color(0x2a6a50);
    m.emissiveIntensity = 0.05;
    // 玉是蜡质的温润：底色深，一层柔的高光浮在上面（不是玻璃的亮点，也不是肥皂的哑）
    m.color = new THREE.Color(0.86, 0.9, 0.88);
    // 端面、倒角那道清亮的高光和一圈乳白的边，看着像亚克力（G5 美术第一轮）：清漆层薄一点、糙一点，少反环境光
    // 第四轮：没有玉的蜡状光泽——一层宽而柔的高光浮在表面（清漆层厚一点、糙一点）
    m.roughness = 0.46;
    m.specularIntensity = 0.4;
    m.clearcoat = 0.42;
    m.clearcoatRoughness = 0.4;
    m.envMapIntensity = 0.5;
    return m;
  };
  const back = mk(canvasTex(base));
  const front = mk(canvasTex(face));
  front.bumpMap = canvasTex(bump);
  front.bumpMap.colorSpace = THREE.NoColorSpace;
  // 凹凸只留一点（太深了斜光下一边亮一边暗，读成凸字）
  front.bumpScale = 0.6;
  // AI 贴图到了：套回深青色阶换玉面，正面照样刻星（凹凸不变）
  void l6Image('l6_qing').then((img) => {
    if (!img) return;
    const tone = qingTone(img, N);
    qinFromEdge(tone, s, toPx, N);
    const edgeGlow = canvasTex(edgeCanvas(s, toPx, N));
    const f = document.createElement('canvas');
    f.width = f.height = N;
    const g2 = f.getContext('2d')!;
    g2.drawImage(tone, 0, 0);
    incise(g2);
    const bt = canvasTex(tone);
    bt.colorSpace = THREE.NoColorSpace;
    for (const [m, c] of [
      [back, tone],
      [front, f],
    ] as [THREE.MeshPhysicalMaterial, HTMLCanvasElement][]) {
      m.map = canvasTex(c);
      // 薄边透一点光：自发光只给边上一圈，暖青（G5 美术第四轮：薄边一点不透光，像石膏、陶片）
      m.emissiveMap = edgeGlow;
      m.emissive.setRGB(0.62, 0.7, 0.42);
      m.emissiveIntensity = 0.1;
      // 拿到眼前那盏灯下别成薄荷绿：乘子压一档
      m.color.setRGB(0.7, 0.74, 0.7);
      m.needsUpdate = true;
    }
    // 背面和侧边带一点 AI 图里的细刻纹、云絮起伏
    back.bumpMap = bt;
    back.bumpScale = 0.25;
  });
  const mesh = new THREE.Mesh(geo, [back, front]);
  mesh.castShadow = mesh.receiveShadow = true;
  const root = new THREE.Group();
  root.add(mesh);
  // 倨孔两面的喇叭口
  for (const z of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 28), back);
    lip.position.set(0, -0.12, z * (thick / 2 - 0.012));
    root.add(lip);
  }
  return { root, jade: back, star: { at: new THREE.Vector3(heart.x, heart.y, thick * 0.5), r: gu.w * 0.4 } };
}

// ---------------------------------------------------------------------
//  架
// ---------------------------------------------------------------------

export function buildRack(mats: Mats): Rack {
  const root = new THREE.Group();
  // 钟铜：暖褐金带锈（拉回第一关的铜色，不做绿锈）
  const body = mats.bronze.clone();
  // 甬、篆框、枚：原来乘子过 1、又光，迎光面亮得像发光管、框条泛奶白（G5 美术第一轮）
  body.color = new THREE.Color(0.8, 0.66, 0.48);
  body.roughness = 0.55;
  useL6Tex(body, 'l6_bell', { repeat: [2, 1], bump: 0.6 });
  // 钟体：铸纹凹凸 + 合成的铜色，按 UV 对位（六口钟同一套，按钟高缩放）。AI 浮雕到了放进鼓部重合成
  const shellMat = body.clone();
  shellMat.side = THREE.DoubleSide;
  // 合成的铜色比原贴图亮（凸处磨金），整体往暖褐压一点，别成了新黄铜
  shellMat.color = new THREE.Color(0.78, 0.62, 0.43);
  // 斜阳正打在钟上，铜面太光会在钲上炸出一团白：糙一点，高光散开
  shellMat.roughness = 0.54;
  shellMat.color = new THREE.Color(0.74, 0.64, 0.5);
  // 每口钟一份：钟体、框条、甬、枚同一种老铜（框条、甬取钟面那张图，枚一张根暗尖亮的小图），
  // 六口钟锈色各差一点（G5 美术第五轮、主 session：一口钟读成几种材料拼的；六口钟一个颜色）。
  // 环境反射提一档：玩家机位里编钟要是最亮的东西（主 session：候气案比编钟抢）——只提钟，不把整屋打亮
  const BELL_TINT: [number, number, number][] = [
    [0.74, 0.64, 0.5],
    [0.66, 0.64, 0.5],
    [0.77, 0.6, 0.44],
    [0.68, 0.63, 0.55],
    [0.73, 0.66, 0.46],
    [0.66, 0.58, 0.46],
  ];
  // 环境反射（envScale 每帧按场景强度乘）：铜钟在暗室里只靠斜阳一盏，环境光提一倍
  const BELL_ENV = 4;
  const meiC = meiCanvas();
  const meiMap = canvasTex(meiC.color);
  const meiBump = canvasTex(meiC.bump);
  meiBump.colorSpace = THREE.NoColorSpace;
  // 甬、舞取钟体侧面一块素面（框外、鼓上）：同一张图、同一层锈
  const sideTex = (t: THREE.Texture) => {
    const c = t.clone();
    c.repeat.set(0.09, 0.45);
    c.offset.set(0.012, 0.55);
    c.needsUpdate = true;
    return c;
  };
  const bellMats: BellMats[] = BELL_TINT.map(([r, g, b], i) => {
    const shell = shellMat.clone();
    shell.color = new THREE.Color(r, g, b);
    shell.roughness = 0.52 + (i % 3) * 0.03;
    const frame = shellMat.clone();
    frame.side = THREE.FrontSide;
    // 凸棱：同一块铜，磨得多一点
    frame.color = new THREE.Color(r * 1.14, g * 1.08, b);
    frame.roughness = 0.48;
    const stem = shellMat.clone();
    stem.side = THREE.FrontSide;
    stem.color = new THREE.Color(r * 0.94, g * 0.94, b * 0.94);
    stem.roughness = 0.58;
    const mei = body.clone();
    mei.map = meiMap;
    mei.bumpMap = meiBump;
    mei.bumpScale = 0.5;
    mei.color = new THREE.Color(r * 1.05, g * 1.05, b * 1.05);
    mei.roughness = 0.6;
    for (const m of [shell, frame, stem, mei]) softSpecular(m, 1.5);
    return { shell, frame, stem, mei };
  });
  const paintShell = (gu: CanvasImageSource | null, base: CanvasImageSource) => {
    const bump = shellBumpCanvas(gu);
    const bt = canvasTex(bump);
    bt.colorSpace = THREE.NoColorSpace;
    bt.anisotropy = 8;
    shellMat.bumpMap = bt;
    shellMat.bumpScale = 1.6;
    const ct = canvasTex(shellColorCanvas(base, bump));
    ct.anisotropy = 8;
    shellMat.map = ct;
    shellMat.needsUpdate = true;
    const st = sideTex(ct);
    const sb = sideTex(bt);
    for (const bm of bellMats) {
      bm.shell.map = bm.frame.map = ct;
      bm.shell.bumpMap = bm.frame.bumpMap = bt;
      bm.shell.bumpScale = 1.6;
      bm.frame.bumpScale = 0.8;
      bm.stem.map = st;
      bm.stem.bumpMap = sb;
      bm.stem.bumpScale = 1.0;
      for (const m of [bm.shell, bm.frame, bm.stem]) m.needsUpdate = true;
    }
  };
  const bronzeImg = mats.bronze.map?.image as CanvasImageSource | undefined;
  if (bronzeImg) paintShell(null, bronzeImg);
  // AI 浮雕只进鼓部（凹凸，再由凹凸压出锈暗、磨金）；铜色底照旧用通用铜——AI 图的满面云纹铺上去，钲面的铭文就淹了（G5 换贴图时查出）
  void l6Image('l6_bell').then((img) => img && paintShell(img, bronzeImg ?? img));
  const postMat = mats.bronzeDark.clone();
  // 簨：黑漆朱绘
  // 颜色交给贴图（黑漆地、朱绘）：材质色是乘子，原来 0x1a0d0a 把朱绘整条压成了死黑
  const lac = softSpecular(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.9, 0.86, 0.84), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 }), 0.5);
  // AI 漆面调回黑漆朱绘再铺（直接铺是金底织锦，比钟抢眼——G5 美术第一轮）
  void l6Image('l6_lacquer').then((img) => {
    if (!img) return;
    const t = canvasTex(toneLacquer(img));
    // 镜像着铺：同一只凤一模一样排七八遍太显（G5 美术第二轮）
    t.wrapS = THREE.MirroredRepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(7, 1);
    lac.map = t;
    lac.color.setRGB(0.8, 0.76, 0.74);
    lac.needsUpdate = true;
  });

  // 横梁：黑漆朱绘（AI 贴图 l6_lacquer 到之前先用程序画的一条）
  lac.map = canvasTex(lacquerStripCanvas());
  const beam = box(BEAM_LEN, 0.62, 0.62, lac, 0.06);
  beam.position.set(0, BEAM_Y, 0);
  root.add(beam);
  const frame = buildFrame(mats, BEAM_LEN, BEAM_Y);
  root.add(frame.root);

  // 钩：铜钩从梁上垂下，勾着钟的斡
  const hookGeo = new THREE.TorusGeometry(0.16, 0.035, 8, 20, Math.PI * 1.4);
  const still: THREE.BufferGeometry[] = [];
  const mkHook = (x: number, fixed = true) => {
    const g = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8), postMat);
    rod.position.y = -0.27;
    const hk = new THREE.Mesh(hookGeo, postMat);
    hk.position.y = -0.62;
    hk.rotation.y = Math.PI / 2;
    g.add(rod, hk);
    g.position.set(x, BEAM_Y - 0.31, 0);
    if (fixed) {
      g.updateMatrixWorld(true);
      for (const o of [rod, hk]) still.push(o.geometry.clone().applyMatrix4(o.matrixWorld));
    } else root.add(g);
    return g;
  };
  const bells: Bell[] = [];
  BELL_X.forEach((x, i) => {
    mkHook(x);
    const b = buildBell(mats, bellMats[i], HB[i]);
    const mine = new Set<THREE.Material>(Object.values(bellMats[i]));
    b.pivot.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && mine.has((o as THREE.Mesh).material as THREE.Material)) envScale(o as THREE.Mesh, BELL_ENV);
    });
    b.pivot.position.set(x, BEAM_Y - 0.31 - 0.66, 0.0);
    root.add(b.pivot);
    bells.push(b);
  });
  {
    const o = new THREE.Mesh(fuse(still)!, postMat);
    o.castShadow = o.receiveShadow = true;
    root.add(o);
  }
  const hook = mkHook(HOOK_X, false);
  // 架端这只空钩是个线索（「架端那只空钩是挂什么的？」）：钩口正对镜头、大一号、亮一点的铜，远看认得出是钩
  {
    const hk = hook.children[1] as THREE.Mesh;
    hk.rotation.y = 0;
    hk.scale.setScalar(1.3);
    const m = (postMat as THREE.MeshStandardMaterial).clone();
    m.color = new THREE.Color(1.1, 0.86, 0.56);
    m.roughness = 0.32;
    m.emissive = new THREE.Color(0x3a2410);
    m.emissiveIntensity = 0.5;
    hk.material = m;
  }
  const hookZone = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.4, 1.2), padMat());
  hookZone.position.set(HOOK_X + 0.2, BEAM_Y - 2.3, 0);
  root.add(hookZone);
  // 磬用一根丝绳挂在钩下：绳长让磬身和钟身一样高（倨孔在钩下约 0.9）
  const QING_DROP = 1.0;
  const qingAt = new THREE.Group();
  qingAt.position.set(HOOK_X, BEAM_Y - 0.31 - 0.66 - QING_DROP, 0);
  root.add(qingAt);
  {
    const silk = new THREE.MeshStandardMaterial({ color: 0x5a1c14, roughness: 0.75 });
    const cord = new THREE.Group();
    cord.name = 'cord';
    // 绳一直系到钩杆下端：挂上以后 C 形钩收掉（level6 里切），剪影不再是「钩 + 曲尺」的衣架
    const top = QING_DROP + 0.66 - 0.545;
    const len = top + 0.02;
    for (const dz of [-0.03, 0.03]) {
      const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 6), silk);
      strand.position.set(0, top - len / 2, dz);
      cord.add(strand);
    }
    // 绳圈穿过倨孔
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 6, 18), silk);
    loop.rotation.y = Math.PI / 2;
    loop.position.y = -0.02;
    cord.add(loop);
    // 钩上的结
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), silk);
    knot.position.y = top;
    cord.add(knot);
    cord.visible = false;
    qingAt.add(cord);
  }

  /** 磬：a 晃的幅度，t 时间，f 颤的快慢（敲是晃，自振是颤） */
  const qs = { a: 0, t: 0, f: 5, decay: 1.4 };
  /** 敲着的那一口亮一下：照它自己的外壳再罩一层光。头一回敲到才做 */
  const halos = new Map<number, { k: number; mat: THREE.ShaderMaterial; skins: THREE.Mesh[] }>();
  const haloOf = (k: number) => {
    let h = halos.get(k);
    if (h) return h;
    const mat = new THREE.ShaderMaterial({
      uniforms: { k: { value: 0 }, tint: { value: new THREE.Color(k < 6 ? 0xffb85c : 0x7fb890) } },
      vertexShader: 'varying float vF; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float k; uniform vec3 tint; varying float vF; void main(){ gl_FragColor = vec4(tint * k * (2.0 + 3.0 * vF * vF), 1.0); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    const src: THREE.Mesh[] = [];
    if (k < 6) src.push(bells[k].shell);
    else
      qingAt.traverse((o) => {
        const m = o as THREE.Mesh;
        const q = m.material as THREE.Material;
        if (m.isMesh && q.visible && !q.transparent && m.parent?.name !== 'cord') src.push(m);
      });
    const skins = src.map((m) => {
      const skin = new THREE.Mesh(m.geometry, mat);
      skin.renderOrder = 6;
      m.add(skin);
      return skin;
    });
    // 身后透出一圈光：正面看，亮的是钟的轮廓外头
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: mat.uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float k; uniform vec3 tint; varying vec2 vUv; void main(){ float r = max(0.0, 1.0 - length(vUv)); gl_FragColor = vec4(tint * k * 1.1 * r * r, 1.0); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    back.renderOrder = 5;
    if (k < 6) {
      const b = bells[k];
      back.position.set(0, -b.h * 0.5, -b.h * 0.34);
      back.scale.set(b.h * 2.1, b.h * 2.3, 1);
      b.shell.add(back);
    } else {
      back.position.set(0.3, -0.75, -0.3);
      back.scale.set(4.2, 2.4, 1);
      qingAt.add(back);
    }
    skins.push(back);
    halos.set(k, (h = { k: 0, mat, skins }));
    return h;
  };
  /** 手拽歪的那一份：和槌敲出来的晃动加在一起 */
  const leans = [...bells.map((b) => b.pivot), qingAt, hook].map((g) => ({ g, x: 0, z: 0, t: 0, held: false, on: false }));
  return {
    root,
    bells,
    hook,
    hookZone,
    qingAt,
    shou: frame.shou,
    hitAt: (k) => bells[k].hitAt.map((v) => v.clone().add(bells[k].pivot.position)),
    qingHit: new THREE.Vector3(HOOK_X + 0.95, BEAM_Y - 0.97 - QING_DROP - 0.86, 0.14),
    swing(k, part = 0, amp = 1) {
      const b = bells[k];
      b.swing.a = Math.min(Math.max(0.09, 0.055 * amp), Math.abs(b.swing.a) * 0.5 * Math.exp(-b.swing.t * 1.6) + 0.055 * amp);
      // 敲得重，左右也跟着晃（正面看过去，前后晃是看不出来的）
      b.swing.side = amp > 1 ? 0.045 * amp * (k % 2 ? -1 : 1) : 0;
      b.swing.t = 0;
      b.swing.twist = part ? (part === 1 ? -0.06 : 0.06) * amp : 0;
    },
    swingQing() {
      Object.assign(qs, { a: 0.06, t: 0, f: 5.2, decay: 1.4 });
    },
    hum(long = false) {
      Object.assign(qs, { a: long ? 0.022 : 0.014, t: 0, f: 31, decay: long ? 0.45 : 0.9 });
    },
    pull(k, x, z) {
      Object.assign(leans[k], { x: 0.13 * x, z: -0.1 * z, t: 0, held: true, on: true });
    },
    letGo(k) {
      leans[k].held = false;
    },
    flare(k) {
      haloOf(k).k = 1;
    },
    update(dt) {
      halos.forEach((h) => {
        h.k = Math.max(0, h.k - dt * 1.5);
        h.mat.uniforms.k.value = h.k * h.k;
        for (const m of h.skins) m.visible = h.k > 0;
      });
      if (qs.a > 1e-4) {
        qs.t += dt;
        const e = Math.exp(-qs.t * qs.decay);
        qingAt.rotation.x = qs.a * e * Math.sin(qs.t * qs.f);
        if (e < 0.01) {
          qs.a = 0;
          qingAt.rotation.x = 0;
        }
      }
      for (const b of bells) {
        if (b.swing.a < 1e-4) continue;
        b.swing.t += dt;
        const e = Math.exp(-b.swing.t * 1.6);
        b.pivot.rotation.x = b.swing.a * e * Math.sin(b.swing.t * 6.2);
        b.pivot.rotation.y = b.swing.twist * e * Math.sin(b.swing.t * 9.1);
        if (b.swing.side) b.pivot.rotation.z = b.swing.side * e * Math.sin(b.swing.t * 6.2);
        if (e < 0.01) {
          b.swing.a = 0;
          if (b.swing.side) b.swing.side = b.pivot.rotation.z = 0;
        }
      }
      leans.forEach((l, k) => {
        if (!l.on) return;
        if (!l.held) l.t += dt;
        const e = Math.exp(-l.t * 1.9);
        const w = e * Math.cos(l.t * 6.2);
        l.g.rotation.z = l.x * w;
        // 前后那一份：槌敲出来的晃动已经写进 rotation.x 了，加在它上头；没在晃的从零算起
        const own = k < 6 ? (bells[k].swing.a < 1e-4 ? 0 : l.g.rotation.x) : k === 6 && qs.a > 1e-4 ? l.g.rotation.x : 0;
        l.g.rotation.x = own + l.z * w;
        if (e < 0.01) {
          l.on = false;
          l.g.rotation.z = 0;
        }
      });
    },
  };
}
